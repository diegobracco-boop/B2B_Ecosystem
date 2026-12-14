// "Capturas semanales" del Daily B2B Tracker (2026-12-14): 5 PNG que se suben a Drive, en una subcarpeta por fecha (AAAA-MM-DD, hora
// de Argentina) de la carpeta CARPETA_DRIVE. Se dispara con el botón "📸 Capturas semanales" del Tracker (public/daily-tracker-capturas.js,
// solo el equipo B2B) y, si está el secreto CAPTURAS_AUTO, solo una vez por semana (p.ej. "1 08:00" = lunes 8:00).
//
// - Un Chromium headless (capturas-browser.js) abre el Tracker y el Flow de esta misma app en http://127.0.0.1:PORT con el header de
//   identidad (TRUSTED_IDENTITY_HEADER) y saca captura de cada slide tal como se ve (filtros por defecto: Organic YES, sin COI Brasil,
//   mes en curso). La subida a Drive (capturas-drive.js) usa el token de clasp de "Actualizar reales" (DRIVE_*).
// - Una corrida por vez, y nunca a la vez que "Actualizar reales" (las dos usan mucha memoria): `ocupado()` lo pregunta.
// - Si una captura falla, las demás se suben igual y la corrida queda en error con el detalle.
// - Secretos (APP_SECRETS): DRIVE_CLIENT_ID / DRIVE_CLIENT_SECRET / DRIVE_REFRESH_TOKEN (los de reales), CAPTURAS_AUTO (opcional),
//   CAPTURAS_USER_EMAIL (opcional: identidad de la automática), CAPTURAS_FOLDER_ID (opcional: otra carpeta), CAPTURAS_MIN_MEMORY_MB
//   (opcional, 0 = no chequear). La ruta de Chromium: CHROMIUM_PATH (la pone el Dockerfile).
const fs = require('fs');
const { containerMemoryMb } = require('./reales-job');

// Sin carpeta fija: el token de Drive (scope drive.file) solo ve lo que creó la app, así que la carpeta raíz "Capturas semanales B2B"
// la crea el job la primera vez (en el Drive de la cuenta del token) y la comparte con EQUIPO_B2B. CAPTURAS_FOLDER_ID la pisa.
const CARPETA_DRIVE = '';
const CARPETA_RAIZ = 'Capturas semanales B2B';
const TZ_DEFAULT = 'America/Argentina/Buenos_Aires';
const TIMEOUT_MS = 20 * 60 * 1000;
// Chromium con el Tracker y el Daily cargados (los datos del Daily pesan decenas de MB de JSON). Estimado, no medido: se puede pisar con
// CAPTURAS_MIN_MEMORY_MB.
const MIN_MEMORY_MB = 1536;
const SIDECAR_MB = 128;
const VENTANA_MIN = 120;              // si a la hora estaba ocupado (o falló), se reintenta hasta 2 h después
const MAX_AUTO_DIA = 3;               // lanzamientos automáticos por día
const ENTRE_INTENTOS_MS = 15 * 60 * 1000;
// Identidad de la automática si no está CAPTURAS_USER_EMAIL: el Daily lo abre cualquier mail @despegar.com (no hace falta una persona).
const USUARIO_AUTO = 'capturas-automaticas@despegar.com';

// Las 5 capturas, en orden. `slide` = title de SLIDE_ORDER en Daily_Dashboard/tracker.html; `deck` = entrada de FLOW_DECK en
// Daily_Dashboard/dashboard.html (el Flow en Ownia, ?flowdeck=1).
const CAPTURAS = [
  { fuente: 'tracker', slide: 'Status KRs H2 · HTML' },
  { fuente: 'tracker', slide: 'Net Revenue — RI · HTML' },
  { fuente: 'tracker', slide: 'FVM — RI · HTML' },
  { fuente: 'tracker', slide: 'Tablas RI · HTML' },
  { fuente: 'flow', deck: { kind: 'weekly', lob: 'B2B', view: 'GD', ch: 'Agencias afiliadas' }, titulo: 'Weekly Summary B2B · HTML (GD)' },
];

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const diaEn = (d, tz) => new Date(d).toLocaleDateString('sv-SE', { timeZone: tz });   // AAAA-MM-DD
const minEn = (d, tz) => {
  const [h, m] = new Date(d).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(':');
  return Number(h) * 60 + Number(m);
};
const dowEn = (d, tz) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Date(d).toLocaleDateString('en-US', { timeZone: tz, weekday: 'short' }));

/** "D HH:MM" (D = día de la semana, 0 o 7 = domingo, 1 = lunes … 6 = sábado) → { dow, min }; null si no es válido. */
function parseAuto(v) {
  const m = /^\s*([0-7])\s+(\d{1,2}):(\d{2})\s*$/.exec(String(v || ''));
  if (!m || Number(m[2]) > 23 || Number(m[3]) > 59) return null;
  return { dow: Number(m[1]) % 7, min: Number(m[2]) * 60 + Number(m[3]) };
}
const describirAuto = (a) => a ? `${DIAS[a.dow]} ${String(Math.floor(a.min / 60)).padStart(2, '0')}:${String(a.min % 60).padStart(2, '0')}` : null;

/** ¿`t` cae en la ventana de la automática (el día de la semana configurado, desde la hora y hasta VENTANA_MIN después)? → { dia, delta } o null. */
function enVentana(t, auto, tz = TZ_DEFAULT) {
  if (!auto || dowEn(t, tz) !== auto.dow) return null;
  const delta = minEn(t, tz) - auto.min;
  return delta >= 0 && delta < VENTANA_MIN ? { dia: diaEn(t, tz), delta } : null;
}

const tituloDe = (c) => c.titulo || c.slide;
/** Nombre del PNG: número de orden + título sin acentos ni símbolos ("01_Status_KRs_H2_HTML.png"). */
function nombreArchivo(i, titulo) {
  const slug = String(titulo).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `${String(i + 1).padStart(2, '0')}_${slug}.png`;
}
/** Subcarpeta de la corrida: la fecha de Argentina del momento en que arranca. */
const nombreCarpeta = (d, tz = TZ_DEFAULT) => diaEn(d, tz);

/**
 * @param {object} cfg  config de la app (secrets, PORT, BASE_PATH, TRUSTED_IDENTITY_HEADER, TIME_ZONE)
 * @param {object} opts { log, now, capturar, subir, ocupado, memoryMb, appRssMb, graceMs, chromiumPath } (capturar/subir/now/... se pisan en los tests)
 */
function createCapturasJob(cfg, opts = {}) {
  const log = opts.log || (() => {});
  const now = opts.now || (() => new Date());
  const secrets = cfg.secrets || {};
  const tz = cfg.TIME_ZONE || TZ_DEFAULT;
  const cfgVal = (k) => String(secrets[k] || process.env[k] || '').trim();
  const chromiumPath = opts.chromiumPath || cfgVal('CHROMIUM_PATH') || '/usr/bin/chromium';
  const capturar = opts.capturar || ((o) => require('./capturas-browser').capturar(o));   // lazy: playwright-core solo cuando se usa
  const subir = opts.subir || ((o) => require('./capturas-drive').subirCapturas(o));
  const memoryMb = opts.memoryMb !== undefined ? opts.memoryMb : containerMemoryMb();
  const minMemoryMb = cfgVal('CAPTURAS_MIN_MEMORY_MB') !== '' ? Number(cfgVal('CAPTURAS_MIN_MEMORY_MB')) : MIN_MEMORY_MB;
  const carpetaPadre = cfgVal('CAPTURAS_FOLDER_ID') || CARPETA_DRIVE || null;
  const graceMs = opts.graceMs !== undefined ? opts.graceMs : 5 * 60 * 1000;   // arranque / rolling deploy
  const creadoMs = now().getTime();
  const run = { state: 'idle', by: null, auto: false, startedAt: null, finishedAt: null, paso: '', hechas: 0, total: CAPTURAS.length,
    carpeta: null, carpetaUrl: null, error: null, fallidas: [] };
  let ultimaOk = null;   // { dia, min } de la última corrida que salió bien
  let intentos = { dia: null, n: 0, ultimoMs: 0 };

  function missing() {
    const out = ['DRIVE_CLIENT_ID', 'DRIVE_CLIENT_SECRET', 'DRIVE_REFRESH_TOKEN'].filter((k) => !secrets[k]);
    if (!cfg.TRUSTED_IDENTITY_HEADER) out.push('TRUSTED_IDENTITY_HEADER');
    if (!opts.capturar && !fs.existsSync(chromiumPath)) out.push(`Chromium (${chromiumPath})`);
    return out;
  }
  function memoryProblem() {
    if (memoryMb === null || !minMemoryMb) return null;
    const app = opts.appRssMb !== undefined ? opts.appRssMb : Math.round(process.memoryUsage().rss / 2 ** 20);
    const free = memoryMb - app - SIDECAR_MB;
    return free >= minMemoryMb ? null
      : `Quedan ${Math.max(free, 0).toLocaleString('es-AR')} MB libres en el servidor y las capturas necesitan unos ${minMemoryMb.toLocaleString('es-AR')} MB.`;
  }
  const running = () => run.state === 'running';

  function status() {
    const auto = parseAuto(cfgVal('CAPTURAS_AUTO'));
    return {
      state: run.state, by: run.by, auto: run.auto, startedAt: run.startedAt, finishedAt: run.finishedAt, paso: run.paso,
      hechas: run.hechas, total: run.total, carpeta: run.carpeta, carpetaUrl: run.carpetaUrl, error: run.error, fallidas: run.fallidas.slice(),
      configured: missing().length === 0, faltan: missing(), blocked: memoryProblem(), programada: describirAuto(auto),
    };
  }

  /** Arranca una corrida (botón o automática). Devuelve { ok, status } o { ok: false, code, error }; la corrida sigue en segundo plano. */
  function start(email, { auto = false } = {}) {
    const faltan = missing();
    if (faltan.length) return { ok: false, code: 503, error: `Falta configurar en Ownia: ${faltan.join(', ')}` };
    if (running()) return { ok: false, code: 409, error: `Ya se están sacando las capturas (las pidió ${run.by}).` };
    const otro = opts.ocupado ? opts.ocupado() : null;
    if (otro) return { ok: false, code: 409, error: `${otro}: las capturas no corren a la vez. Probá cuando termine.` };
    const memo = memoryProblem();
    if (memo) return { ok: false, code: 503, error: memo };

    const t0 = now();
    const carpeta = nombreCarpeta(t0, tz);
    const usuario = auto ? (cfgVal('CAPTURAS_USER_EMAIL') || USUARIO_AUTO) : email;
    Object.assign(run, { state: 'running', by: auto ? 'automatico' : email, auto, startedAt: t0.toISOString(), finishedAt: null, paso: 'Abriendo el navegador',
      hechas: 0, carpeta, carpetaUrl: null, error: null, fallidas: [] });
    log({ level: 'info', msg: 'capturas: arranca', by: run.by, carpeta });
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    if (typeof timer.unref === 'function') timer.unref();
    const paso = (p) => { run.paso = p; log({ level: 'info', msg: 'capturas', paso: p }); };

    (async () => {
      try {
        const res = await capturar({
          baseUrl: `http://127.0.0.1:${cfg.PORT}${cfg.BASE_PATH || ''}`, header: cfg.TRUSTED_IDENTITY_HEADER, email: usuario, chromiumPath, tz,
          capturas: CAPTURAS, signal: ctl.signal, log,
          onPaso: paso, onCaptura: () => { run.hechas += 1; },
        });
        if (ctl.signal.aborted) throw new Error(`Cortado: pasaron ${TIMEOUT_MS / 60000} minutos sin terminar.`);
        const archivos = [];
        res.forEach((r, i) => {
          const nombre = nombreArchivo(i, tituloDe(CAPTURAS[i]));
          if (r && r.png) archivos.push({ nombre, data: r.png });
          else run.fallidas.push({ nombre, error: (r && r.error) || 'sin imagen' });
        });
        if (!archivos.length) throw new Error('No salió ninguna captura: ' + run.fallidas.map((f) => f.error).join(' · '));
        paso('Subiendo a Drive');
        const up = await subir({ secrets, carpetaPadre, raiz: CARPETA_RAIZ, compartir: require('./modules').EQUIPO_B2B, nombreCarpeta: carpeta, archivos });
        run.carpetaUrl = up.carpetaUrl;
        if (run.fallidas.length) throw new Error(`Faltaron ${run.fallidas.length} de ${CAPTURAS.length}: ` + run.fallidas.map((f) => `${f.nombre} (${f.error})`).join(' · '));
        Object.assign(run, { state: 'ok', paso: 'Listo' });
        ultimaOk = { dia: diaEn(t0, tz), min: minEn(t0, tz) };
      } catch (e) {
        Object.assign(run, { state: 'error', error: (e && e.message) || String(e) });
      } finally {
        clearTimeout(timer);
        run.finishedAt = now().toISOString();
        log({ level: run.state === 'ok' ? 'info' : 'error', msg: 'capturas: terminó', state: run.state, error: run.error, carpeta: run.carpetaUrl, by: run.by });
      }
    })();
    return { ok: true, status: status() };
  }

  // ---- Automática semanal (CAPTURAS_AUTO = "D HH:MM", hora de Argentina) ----
  // Un tick cada 30 s: el día configurado, desde la hora y hasta 2 h después, si todavía no salió bien una corrida desde la hora (manual o
  // automática). Si la rechazan (reales corriendo, memoria) o falla, reintenta cada 15 min, hasta 3 lanzamientos por día. Nunca en los
  // primeros 5 min de vida del proceso (rolling deploy). Un reinicio en la ventana después de una corrida buena la repite: pisa los mismos
  // archivos en la misma carpeta (capturas-drive.js reemplaza por nombre), no duplica.
  function revisarHora() {
    const auto = parseAuto(cfgVal('CAPTURAS_AUTO'));
    if (!auto || now().getTime() - creadoMs < graceMs) return null;
    const t = now();
    const v = enVentana(t, auto, tz);
    if (!v || running()) return null;
    if (ultimaOk && ultimaOk.dia === v.dia && ultimaOk.min >= auto.min) return null;
    if (intentos.dia !== v.dia) intentos = { dia: v.dia, n: 0, ultimoMs: 0 };
    if (intentos.n >= MAX_AUTO_DIA || t.getTime() - intentos.ultimoMs < ENTRE_INTENTOS_MS) return null;
    intentos.ultimoMs = t.getTime();
    const r = start(null, { auto: true });
    if (r.ok) intentos.n += 1;
    log({ level: r.ok ? 'info' : 'warn', msg: r.ok ? 'capturas: automática' : 'capturas: la automática no arrancó', error: r.error, intento: intentos.n });
    return r;
  }

  /** Programa la automática si está CAPTURAS_AUTO. Devuelve el timer o null. */
  function programar() {
    const v = cfgVal('CAPTURAS_AUTO');
    const auto = parseAuto(v);
    if (!auto) {
      if (v) log({ level: 'warn', msg: 'capturas: CAPTURAS_AUTO inválida (usar "D HH:MM", p.ej. "1 08:00" = lunes 8:00), no se programa', valor: v });
      return null;
    }
    log({ level: 'info', msg: 'capturas: automática programada', cuando: describirAuto(auto), tz });
    const timer = setInterval(revisarHora, 30 * 1000);
    timer.unref();
    return timer;
  }

  return { start, status, missing, running, revisarHora, programar };
}

module.exports = { createCapturasJob, parseAuto, describirAuto, enVentana, nombreArchivo, nombreCarpeta, tituloDe, CAPTURAS, CARPETA_DRIVE };
