// "Actualizar reales" (botón de la portada, 2026-10-30, Tiago): corre en el servidor de Ownia el mismo
// Daily_Dashboard/daily_sync.py que antes lanzaba el Task Scheduler de una PC (auto_update_reales.ps1):
// Datalake → JSON → Drive (lo siguen leyendo las landings de Apps Script) + Ownia (doble escritura de
// ownia_publish.py, que publica en este mismo servidor por /ingest). Así la actualización no depende de
// ninguna PC prendida.
//
// - Una corrida por vez; el estado y las últimas líneas de la salida quedan en memoria para la portada
//   (y cada línea va al log de la app). Un redeploy en medio corta la corrida: se vuelve a tocar el botón.
// - Credenciales, todas de APP_SECRETS (manage_app_secrets de Ownia, nunca en el repo):
//     DATALAKE_USER / DATALAKE_PASSWORD   usuario del Datalake (Trino por HTTPS, sin ODBC)
//     DRIVE_CLIENT_ID / DRIVE_CLIENT_SECRET   cliente OAuth de clasp (el mismo en los dos tokens de abajo)
//     DRIVE_REFRESH_TOKEN                 refresh_token de ~/.clasprc.json (sube a Drive, como en la PC)
//     DRIVE_READ_REFRESH_TOKEN            refresh_token de credenciales/drive_token.<usuario>.json (drive.readonly:
//                                         lee los canónicos para flow_oc; opcional)
//     REALES_PASSWORD                     la contraseña que pide el botón
//   Van sueltos y no como un JSON entero: manage_app_secrets convierte en objeto un valor que parece JSON y lo
//   rechaza. Con ellos se arman ~/.clasprc.json y el token de lectura en una carpeta temporal propia de la
//   corrida (HOME del proceso), que se borra al terminar; el pipeline renueva el access token solo (vence en 1970).
// - Los .py los copia scripts/sync-to-ownia-repo.js a pipelines/ (mismas rutas que en el monorepo).
// - Dos corridas (2026-11-09, Diego), con la misma contraseña y una sola a la vez (las dos usan varios GB):
//     daily       Daily_Dashboard/daily_sync.py: Daily, OKR, FVM Negativo, Pipeline Hunting
//     managerial  P&L_Managerial/actuals_gestional_upload.py: P&L Managerial mensual + semanal, del mismo grano
//                 diario. Sin los XLSX del Forecast (no están en el servidor) reusa el Forecast del último JSON.
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_LINES = 300;
const TIMEOUT_MS = 45 * 60 * 1000;   // en la PC tarda ~7 min
const REQUIRED = ['DATALAKE_USER', 'DATALAKE_PASSWORD', 'DRIVE_CLIENT_ID', 'DRIVE_CLIENT_SECRET', 'DRIVE_REFRESH_TOKEN', 'REALES_PASSWORD'];
const SECRET_KEYS = ['DATALAKE_PASSWORD', 'DRIVE_CLIENT_SECRET', 'DRIVE_REFRESH_TOKEN', 'DRIVE_READ_REFRESH_TOKEN', 'REALES_PASSWORD'];
// Contraseña equivocada: hasta 5 intentos cada 15 minutos por usuario.
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
// Consultas al Datalake de una corrida completa (líneas "OK <consulta>: N filas" de daily_sync.py; 32 el
// 2026-10-30). Solo sirve para la barra de avance: si cambia, la barra se queda en 80 % un rato o salta.
const EXPECTED_QUERIES = 32;   // +1 desde el 2026-11-04 (Pipeline Hunting): la barra llega al 80 % una consulta antes, no importa
// Memoria mínima del contenedor para lanzar la corrida: daily_sync.py llega a ~2,7 GB (medido el 2026-10-30) y corre al
// lado de la app. Con menos, el sistema lo mata a mitad de camino (o peor, a Node). El tamaño por defecto de una app
// JavaScript en Ownia es 1 GB: hace falta que un admin de Ownia la agrande (manage_app resize, p.ej. 1024 / 4096).
// Se puede pisar con el secreto REALES_MIN_MEMORY_MB (0 = no chequear). Se compara contra lo que queda LIBRE: la memoria
// de la tarea menos lo que ya usa la app (Node con los datos de los tableros cargados) y un margen para Caddy; con 4 GB
// totales el proceso murió por memoria a mitad de las consultas (2026-10-30, 14:47 UTC).
const MIN_MEMORY_MB = 3072;
const SIDECAR_MB = 128;   // Caddy y el sistema

// Barra de avance a partir de la salida de daily_sync.py: las consultas llevan hasta el 80 %; después,
// las etapas fijas del script. Nunca retrocede.
const STAGES = [
  [/^--- Agregando ---/, 82, 'Armando los archivos'],
  [/^--- OC B2B2C/, 85, 'Armando los archivos'],
  [/^--- Subiendo a Google Drive ---/, 88, 'Publicando en Drive y Ownia'],
  [/^--- Partners API/, 96, 'Últimos ajustes (Partners API y OKR)'],
  [/^--- Pipeline B2B2C/, 97, 'Últimos ajustes (Pipeline Hunting y OKR)'],
  [/^--- OKR Producto B2B2C/, 98, 'Tablero de KRs Producto B2B2C'],
  [/^OK Completado/, 100, 'Listo'],
];
// P&L Managerial (actuals_gestional_upload.py): 16 consultas (reales y LY por día, tipo de producto, cartera, budget y run rate).
const MANAGERIAL_QUERIES = 16;
const MANAGERIAL_STAGES = [
  [/^--- Forecast/, 80, 'Tomando el Forecast'],
  [/^--- Post-procesando ---/, 82, 'Armando el mensual'],
  [/^--- Subiendo a Google Drive ---/, 88, 'Publicando el mensual en Drive y Ownia'],
  [/^--- Semanal ---/, 94, 'Armando y publicando el semanal'],
  [/^OK Completado/, 100, 'Listo'],
];

// Las corridas que lanza el botón. `script` es relativo a pipelines/; `dataFile`, el JSON del almacén que dice
// "Datos al" en la ventana.
const JOBS = {
  daily: { label: 'Reales del Daily', script: ['Daily_Dashboard', 'daily_sync.py'], expected: EXPECTED_QUERIES, stages: STAGES,
    dataFile: 'daily_b2b2c_data.json' },
  managerial: { label: 'P&L Managerial', script: ['P&L_Managerial', 'actuals_gestional_upload.py'], expected: MANAGERIAL_QUERIES,
    stages: MANAGERIAL_STAGES, dataFile: '_actuals_gestional.json' },
};

function newProgress(kind = 'daily') {
  const job = JOBS[kind] || JOBS.daily;
  return { pct: 0, stage: 'Arrancando', queries: 0, expected: job.expected, stages: job.stages, uploads: 0, floor: 0, waiting: false, warnings: [] };
}
// Avisos de daily_sync.py que no cortan la corrida (p.ej. "WARN Ownia: no se pudo publicar…", "AVISO: NO se sube…"):
// se muestran aunque termine bien. Los reintentos de una consulta ("WARN <consulta> intento N") no cuentan.
const WARN_RE = /^\s*(\*\*\*\s*)?(WARN|AVISO)\b/;
const RETRY_RE = /^\s*WARN .+ intento \d+ fallo/;
function advance(p, line) {
  if (WARN_RE.test(line) && !RETRY_RE.test(line) && p.warnings.length < 20) p.warnings.push(line.trim());
  if (/^\s+> .+ \.\.\.$/.test(line) && p.floor === 0) p.stage = 'Consultando el Datalake';
  if (/^\s+OK .+: [\d.,]+ filas en /.test(line)) { p.queries += 1; p.waiting = false; }
  if (/^\s+WAIT .*cola del Datalake llena/.test(line)) p.waiting = true;
  if (/^\s+(OK Drive:|DRY RUN:)/.test(line)) p.uploads += 1;
  for (const [re, floor, stage] of (p.stages || STAGES)) if (re.test(line) && floor > p.floor) { p.floor = floor; p.stage = stage; }
  const q = 2 + 78 * Math.min(p.queries, p.expected) / p.expected;
  const f = p.floor + (p.floor === 88 ? Math.min(p.uploads, 5) * 1.6 : 0);
  p.pct = Math.max(p.pct, Math.round(Math.max(p.floor === 0 ? q : Math.max(q, f), f)));
  if (p.floor === 0 && p.queries) p.stage = `Consultando el Datalake (${Math.min(p.queries, p.expected)} de ${p.expected})`;
  if (p.waiting && p.floor === 0) p.stage = 'Datalake ocupado: esperando turno';
  return p;
}

// Memoria disponible para la corrida: el límite del contenedor (cgroup v2 o v1) si tiene uno; si no, la de la máquina.
// En Fargate el contenedor no tiene límite propio ("max", visto 2026-10-30) y la máquina es del tamaño de la tarea.
// En Windows (desarrollo local) no se chequea: null.
function containerMemoryMb() {
  for (const f of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    try {
      const v = fs.readFileSync(f, 'utf8').trim();
      if (/^\d+$/.test(v) && Number(v) < 2 ** 50) return Math.round(Number(v) / 2 ** 20);
    } catch (e) { /* no existe en este sistema */ }
  }
  return process.platform === 'linux' ? Math.round(os.totalmem() / 2 ** 20) : null;
}

function resolvePipelinesDir(appRoot) {
  if (process.env.PIPELINES_DIR) return path.resolve(process.env.PIPELINES_DIR);
  const bundled = path.join(appRoot, 'pipelines');   // repo de Ownia
  if (fs.existsSync(bundled)) return bundled;
  return path.resolve(appRoot, '..');                // monorepo
}

const secrets_ = (cfg) => cfg.secrets || {};

function sameSecret(a, b) {
  const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

/**
 * @param {object} cfg  config de la app (secrets, PORT, INGEST_TOKEN, APP_ROOT, TIME_ZONE)
 * @param {object} opts { log, spawn, python, pipelinesDir, now, dataUpdatedAt, ocupado } — spawn/python/pipelinesDir/now se pisan en los tests;
 * dataUpdatedAt(nombreJson) = fecha de ese JSON en el almacén (para saber si ya corrió hoy tras un reinicio)
 */
function createRealesJob(cfg, opts = {}) {
  const log = opts.log || (() => {});
  const now = opts.now || (() => new Date());   // reloj: se pisa en los tests (startedAt/finishedAt y la automática)
  const spawnFn = opts.spawn || spawn;
  const python = opts.python || process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const pipelinesDir = opts.pipelinesDir || resolvePipelinesDir(cfg.APP_ROOT);
  const memoryMb = opts.memoryMb !== undefined ? opts.memoryMb : containerMemoryMb();   // null = no se sabe (p.ej. en local)
  const minMemoryMb = secrets_(cfg).REALES_MIN_MEMORY_MB !== undefined ? Number(secrets_(cfg).REALES_MIN_MEMORY_MB) : MIN_MEMORY_MB;
  const scriptOf = (kind) => path.join(pipelinesDir, ...JOBS[kind].script);
  const secrets = cfg.secrets || {};
  const run = { state: 'idle', kind: null, startedAt: null, finishedAt: null, by: null, exitCode: null, lines: [], progress: newProgress() };
  let ultimaAuto = null;   // { dia, motivo, dailyExit, managerialExit } de la última automática lanzada: que un daily fallido no quede tapado por el managerial
  const fails = new Map();   // email -> [timestamps]
  // Un traceback puede traer una credencial: los valores de los secretos (y lo que siga a Bearer / password= /
  // refresh_token) se tachan antes de guardar la línea o mandarla al log.
  const secretValues = SECRET_KEYS.map((k) => secrets[k]).concat(cfg.INGEST_TOKEN)
    .filter((v) => typeof v === 'string' && v.length >= 6);
  const redact = (line) => secretValues.reduce((s, v) => s.split(v).join('***'), line)
    .replace(/(Bearer\s+|(?:password|pwd|refresh_token|access_token|client_secret)["']?\s*[=:]\s*["']?)[^\s"',;&]+/gi, '$1***');

  // Carpetas de corridas que quedaron de un proceso anterior que murió sin limpiar (tienen tokens).
  if (opts.barrerTmp !== false) try {
    for (const d of fs.readdirSync(os.tmpdir())) if (/^reales-/.test(d)) fs.rmSync(path.join(os.tmpdir(), d), { recursive: true, force: true });
  } catch (e) { /* sin permisos sobre tmp: nada que barrer */ }

  function missing(kind = 'daily') {
    const out = REQUIRED.filter((k) => !secrets[k]);
    if (!cfg.INGEST_TOKEN) out.push('INGEST_TOKEN');
    if (!fs.existsSync(scriptOf(kind))) out.push(`pipelines/${JOBS[kind].script.join('/')}`);
    return out;
  }

  // Memoria libre para la corrida: la de la tarea menos lo que usa la app (y un margen para Caddy). null si no se sabe.
  function freeMemoryMb() {
    if (memoryMb === null) return null;
    const appMb = opts.appRssMb !== undefined ? opts.appRssMb : Math.round(process.memoryUsage().rss / 2 ** 20);
    return { total: memoryMb, app: appMb, free: memoryMb - appMb - SIDECAR_MB };
  }

  // null si alcanza la memoria (o no se puede saber); si no, el texto del motivo.
  function memoryProblem() {
    const m = freeMemoryMb();
    if (!minMemoryMb || !m || m.free >= minMemoryMb) return null;
    const fmt = (n) => n.toLocaleString('es-AR');
    return `El servidor de Ownia tiene ${fmt(m.total)} MB de memoria; la app ya usa ${fmt(m.app)} MB y quedan ${fmt(Math.max(m.free, 0))} MB, ` +
      `pero la actualización necesita unos ${fmt(minMemoryMb)} MB libres. Hay que pedirle a un admin de Ownia que agrande la app ` +
      'b2b-ecosystem (1 vCPU / 8 GB). Mientras tanto, se sigue corriendo desde una PC.';
  }

  function push(text) {
    for (const raw of String(text).split(/\r?\n/)) {
      if (!raw.trim()) continue;
      const line = redact(raw);
      run.lines.push(line);
      advance(run.progress, line);
      log({ level: 'info', msg: 'reales', line });
    }
    if (run.lines.length > MAX_LINES) run.lines.splice(0, run.lines.length - MAX_LINES);
  }

  // Un 'data' de stdout puede cortar una línea a la mitad: se junta hasta el salto de línea.
  function lineReader() {
    let rest = '';
    return {
      data(chunk) {
        const parts = (rest + chunk).split(/\r?\n/);
        rest = parts.pop();
        if (parts.length) push(parts.join('\n'));
      },
      end() { if (rest) push(rest); rest = ''; },
    };
  }

  function status() {
    const { pct, stage, warnings } = run.progress;
    return {
      state: run.state, kind: run.kind, kindLabel: run.kind ? JOBS[run.kind].label : null,
      startedAt: run.startedAt, finishedAt: run.finishedAt, by: run.by, exitCode: run.exitCode,
      progress: { pct, stage }, warnings: warnings.slice(), lines: run.lines.slice(-40), configured: missing().length === 0,
      jobs: Object.fromEntries(Object.keys(JOBS).map((k) => [k, { configured: missing(k).length === 0 }])),
      blocked: memoryProblem(),
      ultimaAuto: ultimaAuto ? { ...ultimaAuto } : null,
    };
  }

  function tooManyFails(email) {
    const now = Date.now();
    const recent = (fails.get(email) || []).filter((t) => now - t < FAIL_WINDOW_MS);
    fails.set(email, recent);
    return recent.length >= MAX_FAILS;
  }

  /** Arranca una corrida (kind: 'daily' | 'managerial'). Devuelve { ok, status } o { ok: false, code, error }. */
  function start(email, password, kind = 'daily') {
    if (!Object.prototype.hasOwnProperty.call(JOBS, kind)) return { ok: false, code: 400, error: 'Actualización desconocida.' };
    if (tooManyFails(email)) return { ok: false, code: 429, error: 'Demasiados intentos con la contraseña equivocada. Probá de nuevo en 15 minutos.' };
    if (!secrets.REALES_PASSWORD || !sameSecret(password || '', secrets.REALES_PASSWORD)) {
      if (secrets.REALES_PASSWORD) fails.get(email).push(Date.now());
      log({ level: 'warn', msg: 'reales: contraseña equivocada', by: email });
      return { ok: false, code: 403, error: 'Contraseña incorrecta.' };
    }
    return launch(email, kind);
  }

  /** Lanza la corrida ya autorizada (el botón tras validar la contraseña, o la automática). onDone(code) al terminar. */
  function launch(email, kind, onDone) {
    const faltan = missing(kind);
    if (faltan.length) return { ok: false, code: 503, error: `Falta configurar en Ownia: ${faltan.join(', ')}` };
    if (run.state === 'running') return { ok: false, code: 409, error: `Ya hay una actualización corriendo (${JOBS[run.kind].label}, la lanzó ${run.by}). Las dos no pueden correr a la vez.` };
    // Otra tarea pesada del servidor (las capturas semanales, capturas-job.js): 409, la automática reintenta.
    const otro = opts.ocupado ? opts.ocupado() : null;
    if (otro) return { ok: false, code: 409, error: `${otro}. Probá cuando termine.` };
    const memo = memoryProblem();
    if (memo) {
      log({ level: 'warn', msg: 'reales: no arranca por memoria', memoryMb, minMemoryMb, by: email });
      return { ok: false, code: 503, error: memo };
    }

    // HOME propio de la corrida: ahí van los tokens de Drive (el pipeline busca ~/.clasprc.json).
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'reales-'));
    const client = { client_id: secrets.DRIVE_CLIENT_ID, client_secret: secrets.DRIVE_CLIENT_SECRET };
    const clasp = { tokens: { default: { access_token: '', refresh_token: secrets.DRIVE_REFRESH_TOKEN, ...client, expiry_date: 0, token_type: 'Bearer' } } };
    fs.writeFileSync(path.join(home, '.clasprc.json'), JSON.stringify(clasp), { mode: 0o600 });
    const env = {
      PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
      HOME: home,
      LANG: 'C.UTF-8',
      TZ: cfg.TIME_ZONE || process.env.TZ || 'America/Argentina/Buenos_Aires',
      PYTHONUNBUFFERED: '1',
      PYTHONIOENCODING: 'utf-8',
      PYTHONDONTWRITEBYTECODE: '1',
      // daily_sync.py lee USER / PASSWORD (las mismas variables de credenciales/.env.<usuario>).
      USER: secrets.DATALAKE_USER,
      PASSWORD: secrets.DATALAKE_PASSWORD,
      USERNAME: 'ownia',
      DATALAKE_HOST: secrets.DATALAKE_HOST || 'datalake.despegar.com',
      // Doble escritura: ownia_publish.py sube a este mismo servidor (http solo a 127.0.0.1).
      OWNIA_URL: `http://127.0.0.1:${cfg.PORT}`,
      OWNIA_INGEST_TOKEN: cfg.INGEST_TOKEN,
      // 4 consultas a la vez y no 6 como en la PC: la cola de Trino del usuario es chica (QUERY_QUEUE_FULL en la primera
      // corrida desde Ownia, 2026-10-30). daily_sync.py además espera y reintenta si la cola se llena igual.
      DAILY_FETCH_WORKERS: secrets.DAILY_FETCH_WORKERS || '4',
    };
    if (secrets.DRIVE_READ_REFRESH_TOKEN) {
      env.DRIVE_READ_TOKEN_FILE = path.join(home, 'drive_read_token.json');
      const read = { refresh_token: secrets.DRIVE_READ_REFRESH_TOKEN, ...client, token_uri: 'https://oauth2.googleapis.com/token',
        scopes: ['https://www.googleapis.com/auth/drive.readonly'] };
      fs.writeFileSync(env.DRIVE_READ_TOKEN_FILE, JSON.stringify(read), { mode: 0o600 });
    }

    Object.assign(run, { state: 'running', kind, startedAt: now().toISOString(), finishedAt: null, by: email, exitCode: null, lines: [], progress: newProgress(kind) });
    log({ level: 'info', msg: 'reales: arranca la actualización', kind, by: email });
    const m = freeMemoryMb();
    if (m) push(`Memoria: ${m.total.toLocaleString('es-AR')} MB en total, la app usa ${m.app.toLocaleString('es-AR')} MB, quedan ${m.free.toLocaleString('es-AR')} MB`);
    let done = false;
    let timer = null;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fs.rmSync(home, { recursive: true, force: true });
      Object.assign(run, { state: code === 0 ? 'ok' : 'error', finishedAt: now().toISOString(), exitCode: code });
      log({ level: code === 0 ? 'info' : 'error', msg: 'reales: terminó la actualización', kind, exitCode: code, by: email });
      if (onDone) { try { onDone(code); } catch (e) { log({ level: 'error', msg: 'reales: onDone falló', error: String(e) }); } }
    };
    let child;
    try {
      const script = scriptOf(kind);
      child = spawnFn(python, [script], { cwd: path.dirname(script), env, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      push(`No se pudo lanzar ${python}: ${e.message}`);
      finish(-1);
      return { ok: true, status: status() };
    }
    timer = setTimeout(() => { push(`Cortado: pasaron ${TIMEOUT_MS / 60000} minutos sin terminar.`); child.kill('SIGKILL'); }, TIMEOUT_MS);
    if (typeof timer.unref === 'function') timer.unref();   // el corte no mantiene vivo el proceso (tests, apagado)
    const out = lineReader();
    const err = lineReader();
    // utf8 en el stream: un carácter de varios bytes cortado entre dos 'data' no se rompe.
    for (const s of [child.stdout, child.stderr]) if (typeof s.setEncoding === 'function') s.setEncoding('utf8');
    child.stdout.on('data', (d) => out.data(d));
    child.stderr.on('data', (d) => err.data(d));
    child.on('error', (e) => { push(`No se pudo lanzar ${python}: ${e.message}`); finish(-1); });
    child.on('close', (code, signal) => {
      out.end();
      err.end();
      // SIGKILL sin que lo pidamos = casi siempre el contenedor se quedó sin memoria.
      if (code === null) push(`El proceso se cortó (señal ${signal || 'desconocida'})${signal === 'SIGKILL' ? ': posible falta de memoria del contenedor' : ''}.`);
      finish(code === null ? -1 : code);
    });
    return { ok: true, status: status() };
  }

  // ---- Actualización automática diaria (2026-12-02, portado de Dashboard_Managerial_B2B) ----
  // Sin REALES_AUTO_HORA no se programa nada. La corrida automática hace `daily` y, cuando termina (bien o mal),
  // `managerial`: en serie, con el mismo lock que el botón (nunca dos a la vez). Queda como "automatico" en `by`.
  // Reglas: nunca antes de la hora configurada (ni al entrar); no en los primeros 5 min de vida del proceso (rolling deploy);
  // no si el almacén todavía no cargó (no se sabe si hoy ya corrió); máximo 2 lanzamientos por día y 15 min entre intentos
  // (las fallidas no cuentan como "ya corrió", así que se reintentan). La ventana de revisarHora (2 h) se corta a medianoche:
  // con una hora >= 22:00 dura menos de 2 h; el resto del día lo cubre alEntrar.
  const tzAuto = cfg.TIME_ZONE || 'America/Argentina/Buenos_Aires';
  const diaAr = (d) => new Date(d).toLocaleDateString('sv-SE', { timeZone: tzAuto });
  const minAr = (d) => { const [h, m] = new Date(d).toLocaleTimeString('en-GB', { timeZone: tzAuto, hour: '2-digit', minute: '2-digit' }).split(':'); return Number(h) * 60 + Number(m); };
  const cfgVal = (k) => String(secrets[k] || process.env[k] || '').trim();
  const horaAuto = () => { const m = /^(\d{1,2}):(\d{2})$/.exec(cfgVal('REALES_AUTO_HORA')); return m && Number(m[1]) <= 23 && Number(m[2]) <= 59 ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const VENTANA_MIN = 120;   // si a la hora justa había otra corrida en curso, se reintenta hasta 2 h después (o hasta medianoche)
  const MAX_AUTO_DIA = 2;   // lanzamientos automáticos por día (un pipeline roto no se relanza en cada visita)
  const ENTRE_INTENTOS_MS = 15 * 60 * 1000;
  const MANAGERIAL_REINTENTOS = 3;   // si el managerial encadenado se rechaza (503 memoria / 409 lock), 3 reintentos...
  const MANAGERIAL_REINTENTO_MS = 60 * 1000;   // ...cada 60 s
  const graceMs = opts.graceMs !== undefined ? opts.graceMs : 5 * 60 * 1000;   // arranque / rolling deploy: la instancia vieja puede estar corriendo
  const setTimer = opts.setTimeout || setTimeout;
  const creadoMs = now().getTime();
  let intentos = { dia: null, n: 0, ultimoMs: 0 };   // en memoria, por día (Argentina)
  let avisoOcupado = null;
  const enGracia = () => now().getTime() - creadoMs < graceMs;

  // Fecha de los JSON principales de cada corrida en el almacén: persiste entre reinicios (el job no tiene historial propio).
  // null = no se sabe (el almacén todavía no cargó: dataUpdatedAt devuelve undefined); [] = se sabe y no hay nada.
  function datosAt() {
    if (!opts.dataUpdatedAt) return [];
    const out = [];
    for (const k of ['daily', 'managerial']) {
      const v = opts.dataUpdatedAt(JOBS[k].dataFile);
      if (v === undefined) return null;
      const ms = v ? new Date(v).getTime() : NaN;
      if (Number.isFinite(ms)) out.push(ms);
    }
    return out;
  }
  // ¿Hubo una corrida hoy (desde el minuto `desdeMin`, hora de Argentina)? true / false / null (no se sabe).
  // Cuenta la de esta ejecución solo si terminó bien o sigue en curso (una fallida no es "ya corrió"), o lo que diga el almacén.
  function corridaHoy(hoy, desdeMin = 0) {
    if (run.startedAt && (run.state === 'ok' || run.state === 'running') && diaAr(run.startedAt) === hoy && minAr(run.startedAt) >= desdeMin) return true;
    const d = datosAt();
    if (d === null) return null;
    // Los dos JSON (daily y managerial) de hoy: si uno solo se publicó, la serie se reintenta (con el tope por día).
    return d.length === 2 && d.every((t) => diaAr(t) === hoy && minAr(t) >= desdeMin);
  }
  function puedeIntentar(dia, t) {
    if (intentos.dia !== dia) intentos = { dia, n: 0, ultimoMs: 0 };
    return intentos.n < MAX_AUTO_DIA && t.getTime() - intentos.ultimoMs >= ENTRE_INTENTOS_MS;
  }

  // El managerial que sigue al daily: si el lock o la memoria lo rechazan (503 / 409), reintenta cada 60 s hasta 3 veces.
  function lanzarManagerial(auto, reintento) {
    const m = launch('automatico', 'managerial', (code) => { auto.managerialExit = code; });
    if (m.ok) return;
    log({ level: 'warn', msg: 'reales: el managerial automático no arrancó', error: m.error, reintento });
    if ((m.code === 503 || m.code === 409) && reintento < MANAGERIAL_REINTENTOS) {
      const tm = setTimer(() => lanzarManagerial(auto, reintento + 1), MANAGERIAL_REINTENTO_MS);
      if (tm && typeof tm.unref === 'function') tm.unref();
    }
  }

  // daily → (termine como termine) managerial, en el mismo instante en que se libera el lock. Devuelve el resultado del daily.
  function lanzarAuto(motivo, dia, t) {
    intentos.ultimoMs = t.getTime();   // cuenta como intento aunque lo rechacen: no se insiste antes de 15 min
    const auto = { dia, motivo, dailyExit: null, managerialExit: null };
    const r = launch('automatico', 'daily', (code) => {
      auto.dailyExit = code;
      log({ level: 'info', msg: 'reales: automática, sigue el managerial', motivo, dailyExitCode: code });
      lanzarManagerial(auto, 0);
    });
    if (r.ok) { intentos.n += 1; ultimaAuto = auto; }
    log({ level: r.ok ? 'info' : 'warn', msg: r.ok ? `reales: actualización automática (${motivo})` : 'reales: la actualización automática no arrancó', error: r.error, intento: intentos.n });
    return r;
  }

  /** Visita a la portada (equipo B2B): recuperación si ya pasó la hora de hoy y no corrió nada desde entonces. Solo con REALES_AUTO_HORA; REALES_AUTO_ENTRADA=no la apaga. */
  function alEntrar() {
    const objetivo = horaAuto();
    if (objetivo === null || cfgVal('REALES_AUTO_ENTRADA').toLowerCase() === 'no') return;   // sin REALES_AUTO_HORA, nada
    if (enGracia() || run.state === 'running') return;
    const t = now();
    if (minAr(t) < objetivo) return;   // antes de la hora no se adelanta nada: la dispara el reloj a la hora
    const dia = diaAr(t);
    const ya = corridaHoy(dia, objetivo);
    if (ya === null || ya) return;   // null: almacén sin cargar, no se sabe si hoy ya corrió
    if (!puedeIntentar(dia, t)) return;
    lanzarAuto('primera visita del dia', dia, t);
  }

  // Un tick del reloj: a la hora configurada (o hasta VENTANA_MIN después, si estaba ocupado o falló) lanza, con tope por día.
  function revisarHora() {
    const objetivo = horaAuto();
    if (objetivo === null || enGracia()) return;
    const t = now();
    const dia = diaAr(t);
    const delta = minAr(t) - objetivo;
    if (delta < 0 || delta >= VENTANA_MIN) return;
    const ya = corridaHoy(dia, objetivo);   // ya corrió desde la hora (p.ej. reinicio a mitad de la corrida)
    if (ya === null || ya) return;
    if (run.state === 'running') {   // hay una manual en curso: no se pisa; se reintenta en el próximo tick
      if (avisoOcupado !== dia) { avisoOcupado = dia; log({ level: 'warn', msg: 'reales: hora de la automática pero hay otra corrida en curso; se reintenta', dia }); }
      return;
    }
    if (!puedeIntentar(dia, t)) return;
    lanzarAuto('hora programada', dia, t);
  }

  /** Programa la actualización diaria (secreto REALES_AUTO_HORA = "HH:MM", hora de Argentina). Devuelve el timer o null. */
  function programar() {
    const hora = cfgVal('REALES_AUTO_HORA');
    if (horaAuto() === null) {
      if (hora) log({ level: 'warn', msg: 'reales: REALES_AUTO_HORA inválida (usar HH:MM), no se programa', hora });
      return null;
    }
    log({ level: 'info', msg: 'reales: actualización diaria programada', hora, tz: tzAuto });
    const timer = setInterval(revisarHora, 30 * 1000);
    timer.unref();
    return timer;
  }

  return { start, status, missing, programar, alEntrar, revisarHora };
}

module.exports = { createRealesJob, resolvePipelinesDir, newProgress, advance, containerMemoryMb, EXPECTED_QUERIES, MANAGERIAL_QUERIES, JOBS };
