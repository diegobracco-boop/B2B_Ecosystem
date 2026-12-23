// Servidor HTTP de la app b2b-ecosystem en Ownia (sin dependencias externas).
//
//   GET  <base>/                     portada con los módulos
//   GET  <base>/health               health check (lo usa el ALB vía Caddy)
//   GET  <base>/whoami               diagnóstico de identidad (qué headers de auth llegan)
//   GET  <base>/<modulo>[/...]       doGet(e) del módulo GAS
//   POST <base>/api/<modulo>/<fn>    google.script.run.<fn>(...args)
//   GET  <base>/_gas/client.js       shim de google.script.run
//   GET  <base>/_gas/nav.js          navegación de Ownia en las landings (Home, sin portada propia)
//   GET  <base>/ingest/files         metadata de los archivos espejados (Bearer INGEST_TOKEN)
//   PUT  <base>/ingest/files/<id>    sube/reemplaza un archivo espejado de Drive (ídem)
//   GET  <base>/ingest/canon/<serie> P&L contable del consolidador (Bearer INGEST_TOKEN o CANON_READ_TOKEN, solo lectura)
//   GET  <base>/notes/<modulo>/<scope>  notas editables de una landing (solo Ownia, ver notes-store.js)
//   POST <base>/notes/<modulo>/<scope>  guarda una nota: { field, text }
//   GET  <base>/resumen-semanal      resumen de la última semana (botón de la portada, mismos permisos que el Daily)
//   GET  <base>/api/acciones-comerciales  calendario de acciones comerciales B2B2C (Drive) para el Resumen semanal
//   GET  <base>/reales               estado de "Actualizar reales" (solo el equipo B2B, ver reales-job.js)
//   POST <base>/reales               lanza la actualización: { password, kind: 'daily' | 'managerial' }
//   GET  <base>/capturas             estado de las capturas semanales del Tracker (solo el equipo B2B, ver capturas-job.js)
//   POST <base>/capturas             saca las 5 capturas y las sube a Drive (botón "📸 Capturas semanales" del Tracker)
//   GET  <base>/consolidador/<consulta>  lee compartido.app_b2b_ecosystem a demanda: versiones | resumen (solo el equipo B2B, ver consolidador.js)
//   GET  <base>/_portal/ask.js       buscador de la portada (filter-aliases.js + portal-ask.js)
//   POST <base>/preguntas            registra una pregunta del buscador (ver portal-ask-data.js)
//   GET  <base>/preguntas[?mes=AAAA-MM][&formato=json]  las preguntas del mes (solo el equipo B2B)
//   GET  <base>/uso[?dia=AAAA-MM-DD | ?desde=…&hasta=…]  uso de la app por usuario y página/función (solo el equipo B2B, ver usage-log.js)
const config = require('./config');
const mapsAsset = require('./maps-asset');

// Antes de cualquier Date: el proceso corre en la zona de los proyectos GAS (ver config.js).
process.env.TZ = config.TIME_ZONE;

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { promisify } = require('util');
const zlib = require('zlib');

const gunzip = promisify(zlib.gunzip);
const gzip = promisify(zlib.gzip);

// Respuestas grandes (el Daily manda ~65 MB de JSON) viajan con gzip si el navegador lo acepta.
// La compresión corre en el threadpool de libuv: no frena a las otras requests.
const GZIP_MIN_BYTES = 4 * 1024;   // comprimir 30 KB lleva ~1 ms; con 32 KB quedaban afuera FVM y OKR (2026-10-30)
const { MODULES, EQUIPO_B2B } = require('./modules');
const { GasProject } = require('./gas-runtime');
const { renderOutput } = require('./render');
const { escapeHtml } = require('./gas-template');
const { indexPage, agentsPage, questionsPage } = require('./index-page');
const { resumenSemanalPage } = require('./resumen-semanal-page');
const { pipelineHuntingPage } = require('./pipeline-hunting-page');
const { trackerPage } = require('./b2b2c-tracker-page');
const { trackerApi } = require('./b2b2c-tracker');
const { B2B2C_TRACKER, EMBUDO_B2B, HTML_WORLD, FIXED_COST } = require('./modules');
const htmlWorld = require('./html-world');
const { htmlWorldApi, ocVenta } = require('./html-world-data');
const { consultarComisiones, cargarJson: cargarHtmlWorldJson } = require('./html-world-comisiones');
const { consultarComisionesPq } = require('./html-world-comisiones-pq');
const { armarVentaPq } = require('./html-world-venta-pq');
const parquetStore = require('./parquet-store');
const { onePagerSemanal, cargar: cargarOnePagerDaily } = require('./html-world-onepager');
const { semanal: semanalHtmlWorld, cargarJson: cargarJsonSemanal } = require('./html-world-semanal');
const { crearOrganic } = require('./html-world-bases');
const { embudoPage } = require('./embudo-b2b-page');
const { embudoApi, loadData: loadEmbudo, pagosSemanal } = require('./embudo-b2b');
const { fixedCostPage, sinAccesoPage } = require('./fixed-cost-page');
const { fixedCostApi, fuenteLocal: fixedCostFuenteLocal } = require('./fixed-cost');
const { resolveIdentity, describeAuthHeaders } = require('./identity');
const { createFileStore, isValidId } = require('./file-store');
const { ingestAllowlist, loadManifest } = require('./drive-manifest');
const { createNotesStore } = require('./notes-store');
const { ApiCache } = require('./api-cache');
const { createRealesJob } = require('./reales-job');
const { createCapturasJob } = require('./capturas-job');
const { createRealtime } = require('./realtime-data');
const { createConsolidador } = require('./consolidador');
const { driveDimensiones } = require('./pnl-drive-dimensiones');
const { buildCanonicals, comparar: compararCanonicos } = require('./pnl-consolidador');
const { createPnlFuente } = require('./pnl-fuente');
const { FX_FILE_ID, fxParaOrganic, fxDesdeConso, fxDesdeXlsx, compararFx, vocabulario } = require('./pnl-fx');
const { createSlidesJobs } = require('./gslides-export');
const { createResumenAgent } = require('./resumen-agent');
const { createAcciones } = require('./acciones-comerciales');
const { modelFromStore } = require('./pipeline-slide');
const { partnersFrom, createQuestionLog } = require('./portal-ask-data');
const { createUsageLog } = require('./usage-log');

const MAX_BODY = 5 * 1024 * 1024; // google.script.run acepta payloads grandes (p.ej. capturas)
const MAX_SLIDES_BODY = 40 * 1024 * 1024; // "Enviar a Google Slides" del Tracker: ~11 capturas JPEG en base64
const MAX_INGEST = 100 * 1024 * 1024; // los JSON canónicos pesan hasta ~15 MB

function log(obj) {
  console.log(JSON.stringify({ ts: new Date().toISOString(), ...obj }));
}

// Editores de un scope de notas (`noteEditors` del módulo): clave exacta o prefijo con '*' al final. null = sin lista (edita quien abre el módulo).
function noteEditorsFor(mod, scope) {
  const ne = mod.noteEditors;
  if (!ne) return null;
  if (ne[scope]) return ne[scope];
  const k = Object.keys(ne).find((x) => x.endsWith('*') && scope.startsWith(x.slice(0, -1)));
  return k ? ne[k] : null;
}

function createApp(opts = {}) {
  const cfg = { ...config, ...opts };
  const modules = opts.modules || MODULES;
  const findModule = (slug) => modules.find((m) => m.slug === slug && m.ownia) || null;
  const projects = new Map(); // slug -> GasProject | Error
  const apiCache = opts.apiCache !== undefined ? opts.apiCache : new ApiCache();   // respuestas de las funciones `cacheFns` (ver api-cache.js)
  const fileStore = opts.fileStore !== undefined ? opts.fileStore : createFileStore(cfg, log);
  const notesStore = opts.notesStore !== undefined ? opts.notesStore : createNotesStore(cfg);
  // "Actualizar reales" de la portada: solo el equipo B2B (y con contraseña). Ver reales-job.js.
  const slidesJobs = createSlidesJobs();
  const acciones = createAcciones({ secrets: () => cfg.secrets, fetchFn: opts.fetchFn });   // calendario de acciones comerciales de B2B2C (Resumen semanal)
  // Agente del Resumen semanal ("Preguntale a Claude"): contesta con getResumenSemanal del Daily. Ver resumen-agent.js.
  const resumenAgent = opts.resumenAgent !== undefined ? opts.resumenAgent : createResumenAgent({
    secrets: () => cfg.secrets, fetchFn: opts.fetchFn, log,
    fetchData: async (p) => { const d = findModule('daily'); return getProject(d).call('getResumenSemanal', JSON.stringify([p]), { user: {}, userAgent: 'resumen-agent', moduleUrl: '' }); },
  });
  // "Capturas semanales" del Tracker (capturas-job.js): nunca a la vez que "Actualizar reales" (las dos usan mucha memoria).
  let capturas = null;
  const reales = opts.reales !== undefined ? opts.reales : createRealesJob(cfg, {
    log,
    ocupado: () => (capturas && capturas.running() ? 'Se están sacando las capturas semanales del Tracker' : null),
    // Para la automática: cuándo se publicó por última vez cada JSON de reales (persiste entre reinicios; el job no guarda historial).
    // undefined = no se sabe (almacén sin cargar todavía tras un reinicio): el job no lanza nada hasta que cargue.
    dataUpdatedAt: (name) => {
      if (!fileStore || !fileStore.lastRefresh) return undefined;
      const f = fileStore.listMeta().find((x) => x.name === name);
      return f ? f.updatedAt : null;
    },
  });
  // Solapa "Real Time" del Daily: horas de hoy vs el promedio de las 4 semanas anteriores, directo del Datalake (realtime-data.js).
  const realtime = opts.realtime !== undefined ? opts.realtime : createRealtime(cfg, { fetchFn: opts.trinoFetchFn, log });
  capturas = opts.capturas !== undefined ? opts.capturas : createCapturasJob(cfg, {
    log,
    ocupado: () => (reales && reales.status().state === 'running' ? 'Hay una actualización de reales corriendo' : null),
  });
  const realesUsers = (opts.realesUsers || EQUIPO_B2B).map((x) => x.toLowerCase());
  const mayRunReales = (identity) => !!reales && !!identity.email && realesUsers.includes(String(identity.email).toLowerCase());
  // Preguntas del buscador de la portada: las registra cualquiera; las lee solo el equipo B2B (misma lista que "Actualizar reales").
  const questionLog = opts.questionLog !== undefined ? opts.questionLog : createQuestionLog(notesStore, log);
  const isTeam = (identity) => !!identity.email && realesUsers.includes(String(identity.email).toLowerCase());
  // Uso de la app (páginas y funciones por usuario y día) para pensar mejoras; lo lee solo el equipo B2B. Ver usage-log.js.
  const usageLog = opts.usageLog !== undefined ? opts.usageLog : createUsageLog(notesStore, { log });
  // Lectura a demanda del consolidador del P&L (compartido.app_b2b_ecosystem). Ver consolidador.js.
  const consolidador = opts.consolidador !== undefined ? opts.consolidador : createConsolidador(cfg, { log });
  // P&L Accounting desde el consolidador (módulos con `fuente: 'consolidador'`, ver pnl-fuente.js). Si conso publica una versión nueva,
  // se invalidan esos módulos y sus caches como cuando cambia un archivo de Drive.
  const modulosConso = modules.filter((m) => m.ownia && m.fuente === 'consolidador');
  const pnlFuente = opts.pnlFuente !== undefined ? opts.pnlFuente
    : (modulosConso.length && consolidador ? createPnlFuente(cfg, { consolidador, log, onChange: () => { for (const m of modulosConso) { projects.delete(m.slug); if (apiCache) apiCache.dropModule(m.slug); } } }) : null);
  // Datos nuevos → se recargan los módulos. En GAS cada ejecución arranca con los globales
  // limpios; acá el contexto vive entre requests, y varios módulos memorizan el JSON en una
  // variable global (p.ej. _gestionalJsonCache_): sin esto seguirían sirviendo la versión vieja.
  // Solo se recargan los módulos que leen algún archivo cambiado: recargar pierde su caché en
  // memoria, y el mirror sube archivos del Daily varias veces por día que el Hub no lee.
  const manifest = opts.manifest || loadManifest();
  const readsFile = (slug, id) => {
    const spec = manifest.modules[slug];
    if (!spec) return true; // sin entrada en el manifest: conservador
    if ((spec.files && id in spec.files) || (spec.sheets && id in spec.sheets)) return true;
    const f = fileStore.get(id);
    if (!f) return true; // borrado: sin metadata para saber de qué carpeta era
    const names = (spec.folders || {})[f.meta.folderId];
    return !!names && names.includes(f.meta.name);
  };
  if (fileStore) {
    fileStore.onChange((ids) => {
      for (const slug of [...projects.keys()]) {
        if (ids.some((id) => readsFile(slug, id))) { projects.delete(slug); if (apiCache) apiCache.dropModule(slug); }
      }
    });
  }
  // Qué se puede subir por /ingest: solo los archivos del manifest de los módulos servidos acá.
  const allowed = ingestAllowlist(modules, manifest);
  const clientJs = fs.readFileSync(path.join(cfg.APP_ROOT, 'public', 'gas-client.js'), 'utf8');
  const clientVersion = crypto.createHash('sha1').update(clientJs).digest('hex').slice(0, 10);
  const navJs = fs.readFileSync(path.join(cfg.APP_ROOT, 'public', 'ownia-nav.js'), 'utf8');
  const navVersion = crypto.createHash('sha1').update(navJs).digest('hex').slice(0, 10);
  // Buscador de la portada: usa el mismo diccionario de filtros que la barra "Filtrar…" del P&L Dashboard.
  const askJs = ['filter-aliases.js', 'portal-ask.js'].map((f) => fs.readFileSync(path.join(cfg.APP_ROOT, 'public', f), 'utf8')).join('\n');
  const askVersion = crypto.createHash('sha1').update(askJs).digest('hex').slice(0, 10);
  // Layout propio de Ownia para un módulo (`layout` en modules.js: un archivo de public/ o una lista,
  // que se cargan en ese orden): cambia la presentación sin tocar el HTML de GAS. Se sirve en
  // /_gas/layout/<archivo>.
  const layouts = new Map();
  const layoutFiles = (m) => (m.ownia && m.layout ? [].concat(m.layout) : []);
  for (const m of modules) {
    for (const file of layoutFiles(m)) {
      if (!/^[\w-]+\.js$/.test(file)) throw new Error(`layout inválido en ${m.slug}: ${file}`);
      const js = fs.readFileSync(path.join(cfg.APP_ROOT, 'public', file), 'utf8');
      layouts.set(file, { js, version: crypto.createHash('sha1').update(js).digest('hex').slice(0, 10) });
    }
  }
  // Links del header a otra landing (por deployment ID de GAS): el Hub → menú de Ownia; los
  // módulos ya servidos acá → su versión de Ownia (ver public/ownia-nav.js).
  const homeUrl = `${cfg.BASE_PATH}/`;
  const navLinks = {};
  for (const m of modules) {
    const id = /\/s\/([\w-]+)\/exec/.exec(m.gasUrl || '');
    if (!id) continue;
    if (m.slug === 'hub') navLinks[id[1]] = homeUrl;
    else if (m.ownia) navLinks[id[1]] = `${cfg.BASE_PATH}/${m.slug}`;
  }
  const navLinksAttr = escapeHtml(JSON.stringify(navLinks));
  const startedAt = new Date().toISOString();

  function getProject(mod) {
    if (!projects.has(mod.slug)) {
      try {
        projects.set(mod.slug, new GasProject(mod, { gasRoot: cfg.GAS_ROOT, secrets: cfg.secrets, log, timeoutMs: cfg.CALL_TIMEOUT_MS, fileStore, pnlCanon: mod.fuente === 'consolidador' && pnlFuente ? pnlFuente.canon : null }));
        log({ level: 'info', msg: 'módulo cargado', module: mod.slug });
      } catch (e) {
        log({ level: 'error', msg: 'no se pudo cargar el módulo', module: mod.slug, error: e.stack || String(e) });
        projects.set(mod.slug, e);
      }
    }
    const p = projects.get(mod.slug);
    if (p instanceof Error) throw p;
    return p;
  }

  // Precarga de los módulos migrados: un error de carga se ve en los logs al arrancar.
  function warmUp() {
    // El primer armado desde la tabla tarda unos 10 s: se adelanta al arrancar (si falla, se reintenta en el primer pedido).
    if (pnlFuente) pnlFuente.listo().catch(() => {});
    for (const m of modules.filter((x) => x.ownia)) {
      try { getProject(m); } catch (e) { /* ya logueado */ }
    }
  }

  function send(res, status, headers, body) {
    res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
    res.end(body);
  }

  function unauthorized(res) {
    return sendJson(res, 401, { error: 'Se requiere un usuario de Despegar identificado (@despegar.com, @decolar.com, @hoteldo.com, @bestday.com o @viajesfalabella.com)', name: 'NoAutorizado' });
  }

  // Un módulo con datos sin identidad confiable no se sirve (ver modules.js).
  const needsIdentity = (mod) => mod.requiresIdentity !== false;

  // allowedUsers: lista cerrada de cuentas (p.ej. módulos en validación). Sin lista, alcanza
  // con cualquier usuario identificado (@despegar.com, @decolar.com, @hoteldo.com, @bestday.com, @viajesfalabella.com: identity.js).
  // Lo que el código GAS no tiene en memoria lo pide tirando un error con el prefijo NECESITA_CONSO: y el pedido en JSON
  // (gas-extras/pnl-accounting-historico.js, LY-2 / LY-3). Acá se carga (pnl-fuente.js, cargar) y se vuelve a llamar; como mucho 3 veces.
  const NECESITA_CONSO = 'NECESITA_CONSO:';
  async function llamarConConso(project, mod, fn, args, reqCtx) {
    for (let i = 0; ; i++) {
      try { return project.call(fn, JSON.stringify(args), reqCtx); } catch (e) {
        const m = String((e && e.message) || '');
        const at = m.indexOf(NECESITA_CONSO);
        if (at < 0 || i >= 3 || mod.fuente !== 'consolidador' || !pnlFuente) throw e;
        let pedido;
        try { pedido = JSON.parse(m.slice(at + NECESITA_CONSO.length).trim().split('\n')[0]); } catch (e2) { throw e; }
        await pnlFuente.cargar(pedido);
      }
    }
  }

  function mayOpen(mod, identity) {
    if (needsIdentity(mod) && !identity.email) return false;
    if (!Array.isArray(mod.allowedUsers)) return true;
    return mod.allowedUsers.map((x) => x.toLowerCase()).includes(String(identity.email).toLowerCase());
  }

  function forbidden(res) {
    return sendJson(res, 403, { error: 'Este módulo está en validación y solo lo puede abrir el equipo B2B', name: 'Forbidden' });
  }

  function sendJson(res, status, obj) {
    send(res, status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(obj));
  }

  // JS propios (cliente, nav, buscador, layouts): siempre se piden con ?v=<hash del contenido>, así que con el hash
  // correcto son inmutables (un deploy que los cambia cambia la URL). Se comprimen una vez y se guardan.
  const assetGz = new Map();
  function sendAsset(req, res, url, version, js) {
    const cc = url.searchParams.get('v') === version ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
    const headers = { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': cc, Vary: 'Accept-Encoding' };
    if (!/\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) return send(res, 200, headers, js);
    if (!assetGz.has(js)) assetGz.set(js, zlib.gzipSync(Buffer.from(js, 'utf8'), { level: 9 }));
    return send(res, 200, { ...headers, 'Content-Encoding': 'gzip' }, assetGz.get(js));
  }

  async function sendCompressible(req, res, status, headers, body) {
    const accepts = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
    if (!accepts || typeof body !== 'string' || body.length < GZIP_MIN_BYTES) return send(res, status, headers, body);
    const zipped = await gzip(Buffer.from(body, 'utf8'), { level: 4 });
    return send(res, status, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }, zipped);
  }

  function readBody(req, max = MAX_BODY, raw = false) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > max) {
          req.removeAllListeners('data');
          req.resume(); // descarta el resto sin acumularlo; el 413 sale por el catch
          reject(Object.assign(new Error('payload demasiado grande'), { status: 413, name: 'PayloadTooLarge' }));
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve(raw ? buf : buf.toString('utf8'));
      });
      req.on('error', reject);
    });
  }

  function publicOrigin(req) {
    let host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
    if (!/^[A-Za-z0-9.-]+(:\d+)?$/.test(host)) host = 'localhost'; // nada raro en ScriptApp.getUrl()
    // Detrás de Ownia siempre es https (Caddy/ALB); en local, http.
    const proto = req.headers['x-forwarded-proto'] || (/^localhost|^127\./.test(host) ? 'http' : 'https');
    return `${String(proto).split(',')[0] === 'http' ? 'http' : 'https'}://${host}`;
  }

  // Caddy puede reenviar la ruta con o sin el prefijo /<appname>: se aceptan las dos.
  function stripBase(pathname) {
    const base = cfg.BASE_PATH;
    if (base && (pathname === base || pathname.startsWith(base + '/'))) return pathname.slice(base.length) || '/';
    return pathname;
  }

  function gasEvent(url, pathInfo) {
    const parameter = {};
    const parameters = {};
    for (const [k, v] of url.searchParams) {
      if (!(k in parameter)) parameter[k] = v;
      (parameters[k] = parameters[k] || []).push(v);
    }
    return { parameter, parameters, queryString: url.search.replace(/^\?/, ''), pathInfo, contextPath: '', contentLength: -1 };
  }

  // Comparación en tiempo constante (sobre hashes, así el largo tampoco se filtra).
  // `tokens`: los aceptados en esa ruta. Por defecto solo INGEST_TOKEN (lee y escribe el almacén); /ingest/canon acepta
  // además CANON_READ_TOKEN (solo lectura del P&L contable, para otros proyectos: con ese token no se puede escribir nada).
  function tokenOk(req, tokens = [cfg.INGEST_TOKEN]) {
    const m = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
    if (!m) return false;
    const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
    const dado = h(m[1].trim());
    return tokens.filter(Boolean).reduce((ok, t) => crypto.timingSafeEqual(dado, h(t)) || ok, false);
  }

  // Ruta del espejo de Drive. Metadata en headers: X-File-Name, X-Folder-Id (opcional),
  // X-Updated-At (modifiedTime de Drive, ISO) y Content-Type; cuerpo = contenido, opcionalmente
  // con Content-Encoding: gzip.
  async function handleIngest(req, res, route) {
    // Sin token configurado o sin almacén, la ruta no existe.
    if (!cfg.INGEST_TOKEN || !fileStore) return sendJson(res, 404, { error: 'No encontrado' });
    if (!tokenOk(req)) return sendJson(res, 401, { error: 'Token inválido', name: 'NoAutorizado' });
    if (route === '/ingest/files') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      return sendJson(res, 200, { files: fileStore.listMeta(), lastRefresh: fileStore.lastRefresh });
    }
    const id = route.slice('/ingest/files/'.length);
    if (!isValidId(id)) return sendJson(res, 400, { error: 'id inválido' });
    if (req.method !== 'PUT') return sendJson(res, 405, { error: 'Método no permitido' });
    let name;
    try {
      name = decodeURIComponent(String(req.headers['x-file-name'] || id));
    } catch (e) {
      return sendJson(res, 400, { error: 'X-File-Name mal codificado' });
    }
    const folderId = req.headers['x-folder-id'] || null;
    // Con el token no alcanza: el archivo tiene que estar en el manifest (un token filtrado no
    // puede pisar otro id ni inventar uno).
    if (!allowed.files.has(id) && !(folderId && allowed.folders.has(`${folderId}/${name}`))) {
      return sendJson(res, 403, { error: `El archivo ${id} (${name}) no está en server/drive-manifest.json para un módulo servido en Ownia` });
    }
    const updatedAt = Date.parse(String(req.headers['x-updated-at'] || ''));
    if (updatedAt > Date.now() + 86400000) return sendJson(res, 400, { error: 'X-Updated-At en el futuro' });
    try {
      let body = await readBody(req, MAX_INGEST, true);
      const enc = String(req.headers['content-encoding'] || '').toLowerCase();
      if (enc === 'gzip') body = await gunzip(body, { maxOutputLength: MAX_INGEST * 4 });
      else if (enc && enc !== 'identity') return sendJson(res, 415, { error: `Content-Encoding ${enc} no soportado` });
      const meta = await fileStore.put({
        id,
        name,
        folderId,
        mimeType: String(req.headers['content-type'] || 'application/octet-stream').split(';')[0].trim(),
        updatedAt,
      }, body);
      const by = resolveIdentity(req.headers, cfg.TRUSTED_IDENTITY_HEADER).email || null;
      log({ level: 'info', msg: 'archivo espejado', id, name: meta.name, size: meta.size, updatedAt: new Date(meta.updatedAt).toISOString(), by });
      return sendJson(res, 200, { file: meta });
    } catch (e) {
      const status = e.status || (e.code === 'Z_DATA_ERROR' ? 400 : 500);
      if (status >= 500) log({ level: 'error', msg: 'ingest falló', id, error: e.stack || String(e) });
      return sendJson(res, status, { error: e.message || String(e) });
    }
  }

  // Series canónicas para los scripts Python (okr_builder, organic_builder, fca_builder, flow_oc, okr_sync): lo que antes bajaban de Drive por
  // ID, ahora sale del consolidador (pnl-fuente.js), en el mismo formato. GET /ingest/canon/<ac|bl|bg|rr|fc|fbtb|lrr|ly>, con el mismo token que
  // /ingest/files o con CANON_READ_TOKEN (solo lectura: para otros proyectos que necesitan el mismo número contable que el P&L Accounting).
  // Si no hay datos responde 503 con el motivo: los scripts NO caen a Drive en silencio.
  const CANON_KEYS = ['ac', 'bl', 'bg', 'rr', 'fc', 'fbtb', 'lrr', 'ly', 'fy25', 'fy24', 'fy23'];   // fy23-25: histórico, se arma al pedirlo (sin producto)
  async function handleCanon(req, res, route) {
    const tokensCanon = [cfg.INGEST_TOKEN, cfg.CANON_READ_TOKEN].filter(Boolean);
    if (!tokensCanon.length || !pnlFuente || !pnlFuente.serie) return sendJson(res, 404, { error: 'No encontrado' });
    if (!tokenOk(req, tokensCanon)) return sendJson(res, 401, { error: 'Token inválido', name: 'NoAutorizado' });
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
    const key = route.slice('/ingest/canon/'.length);
    if (!CANON_KEYS.includes(key)) return sendJson(res, 400, { error: `Serie inválida: ${CANON_KEYS.join(', ')}` });
    try {
      await pnlFuente.listo();
      if (/^fy\d\d$/.test(key) && pnlFuente.historicoHub) await pnlFuente.historicoHub();
      const j = pnlFuente.serie(key);
      if (!j) return sendJson(res, 503, { error: `El consolidador no armó la serie "${key}"${pnlFuente.estado().hub.error ? `: ${pnlFuente.estado().hub.error}` : ''}` });
      const body = Buffer.from(JSON.stringify(j), 'utf8');
      const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
      if (/\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) return send(res, 200, { ...headers, 'Content-Encoding': 'gzip' }, zlib.gzipSync(body, { level: 6 }));
      return send(res, 200, headers, body);
    } catch (e) {
      return sendJson(res, e.status || 500, { error: e.message || String(e) });
    }
  }

  async function handle(req, res) {
    const t0 = Date.now();
    let cacheState;   // 'hit' | 'miss' en las funciones cacheadas de /api
    let usoArgs = null;   // args de google.script.run, para registrar los filtros elegidos (usage-log.js)
    const url = new URL(req.url, 'http://local');
    let route;
    try {
      route = stripBase(decodeURIComponent(url.pathname));
    } catch (e) {
      return sendJson(res, 400, { error: 'URL inválida' });
    }
    const identity = resolveIdentity(req.headers, cfg.TRUSTED_IDENTITY_HEADER);
    res.on('finish', () => {
      if (route === '/health') return; // el ALB pega cada pocos segundos
      log({ level: 'info', method: req.method, path: route, status: res.statusCode, ms: Date.now() - t0, user: identity.email || null, ...(cacheState ? { cache: cacheState } : {}) });
      if (usageLog) { try { usageLog.registrar({ method: req.method, route, status: res.statusCode, ms: Date.now() - t0, user: identity.email, args: usoArgs }); } catch (e) { /* el uso nunca rompe un pedido */ } }
    });

    if (route === '/health' || route === '/healthz') {
      // Siempre 200 (si no, el ALB mataría la instancia por un problema de datos), pero informa
      // si el almacén cargó: una instancia sin datos se ve acá.
      const data = fileStore
        ? { files: fileStore.files.size, lastRefresh: fileStore.lastRefresh, error: fileStore.lastError }
        : null;
      return sendJson(res, 200, { status: 'ok', startedAt, data });
    }
    // Antes del chequeo de identidad: lo usa un script (el espejo), no una persona.
    if (route === '/ingest/files' || route.startsWith('/ingest/files/')) return handleIngest(req, res, route);
    if (route.startsWith('/ingest/canon/')) return handleCanon(req, res, route);
    if (cfg.REQUIRE_IDENTITY && !identity.email) return unauthorized(res);
    if (route === '/whoami') {
      return sendJson(res, 200, {
        email: identity.email || null,
        source: identity.source,
        trustedHeader: cfg.TRUSTED_IDENTITY_HEADER || null,
        authHeaders: describeAuthHeaders(req.headers),
      });
    }
    if (route === '/_gas/client.js') {
      return sendAsset(req, res, url, clientVersion, clientJs);
    }
    if (route === '/_gas/nav.js') {
      return sendAsset(req, res, url, navVersion, navJs);
    }
    if (route === '/_gas/maps.js') {
      return sendAsset(req, res, url, mapsAsset.version, mapsAsset.js);   // menú de mapas de Despegar en todas las páginas
    }
    if (route === '/_portal/ask.js') {
      return sendAsset(req, res, url, askVersion, askJs);
    }
    // Recursos de public/weekly/ (portada, logos) para el flow "Weekly B2B-MAY" del Tracker (public/daily-tracker-weekly.js)
    if (route === '/_gas/weekly/pipeline.json') {   // modelo de la slide "B2B2C Pipeline" (server/pipeline-slide.js)
      try { return send(res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(modelFromStore(fileStore, undefined, log))); }
      catch (e) { return sendJson(res, 500, { error: 'No se pudo armar el pipeline: ' + e.message }); }
    }
    if (route.startsWith('/_gas/weekly/')) {
      const name = route.slice('/_gas/weekly/'.length);
      const ext = /^[\w-]+\.(png|jpg)$/.exec(name);
      const file = ext && path.join(cfg.APP_ROOT, 'public', 'weekly', name);
      if (!file || !fs.existsSync(file)) return sendJson(res, 404, { error: 'No encontrado' });
      return send(res, 200, { 'Content-Type': ext[1] === 'png' ? 'image/png' : 'image/jpeg', 'Cache-Control': 'public, max-age=86400' }, fs.readFileSync(file));
    }
    if (route.startsWith('/_gas/layout/')) {
      const l = layouts.get(route.slice('/_gas/layout/'.length));
      if (!l) return sendJson(res, 404, { error: 'No encontrado' });
      return sendAsset(req, res, url, l.version, l.js);
    }
    if (route === '/' || route === '') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      const ask = {
        js: `${cfg.BASE_PATH}/_portal/ask.js?v=${askVersion}`,
        partners: partnersFrom(fileStore),
        logUrl: `${cfg.BASE_PATH}/preguntas`,
        questionsUrl: isTeam(identity) ? `${cfg.BASE_PATH}/preguntas` : null,
      };
      // Visita de alguien del equipo B2B (el que puede usar el botón): recupera la automática si ya pasó la hora de hoy y no corrió (REALES_AUTO_ENTRADA=no lo apaga).
      if (mayRunReales(identity)) { try { reales.alEntrar(); } catch (e) { log({ level: 'warn', msg: 'reales: alEntrar falló', error: String(e) }); } }
      return sendCompressible(req, res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, indexPage({ modules, basePath: cfg.BASE_PATH, canOpen: (m) => mayOpen(m, identity), reales: mayRunReales(identity), ask }));
    }

    if (route === '/uso') {
      if (!identity.email) return unauthorized(res);
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      if (!isTeam(identity)) return sendJson(res, 403, { error: 'Solo el equipo B2B puede ver el uso', name: 'Forbidden' });
      if (!usageLog) return sendJson(res, 404, { error: 'No encontrado' });
      try {
        const desde = url.searchParams.get('desde'), hasta = url.searchParams.get('hasta');
        if (desde || hasta) return sendJson(res, 200, await usageLog.leerRango(desde || hasta, hasta || desde));
        const dia = url.searchParams.get('dia') || usageLog.hoy();
        return sendJson(res, 200, { dias: [{ dia, usuarios: await usageLog.leerDia(dia) }] });
      } catch (e) {
        const status = e.status || 500;
        if (status >= 500) log({ level: 'error', msg: 'uso: lectura falló', error: e.stack || String(e) });
        return sendJson(res, status, { error: e.message || String(e) });
      }
    }

    if (route === '/preguntas') {
      if (!identity.email) return unauthorized(res);
      if (req.method === 'GET') {
        if (!isTeam(identity)) return sendJson(res, 403, { error: 'Solo el equipo B2B puede ver las preguntas', name: 'Forbidden' });
        const mes = url.searchParams.get('mes') || new Date().toISOString().slice(0, 7);
        try {
          const rows = await questionLog.month(mes);
          if (url.searchParams.get('formato') === 'json') return sendJson(res, 200, { mes, preguntas: rows });
          return send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, questionsPage({ basePath: cfg.BASE_PATH, mes, rows }));
        } catch (e) {
          const status = e.status || 500;
          if (status >= 500) log({ level: 'error', msg: 'preguntas: lectura falló', error: e.stack || String(e) });
          return sendJson(res, status, { error: e.message || String(e) });
        }
      }
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Método no permitido' });
      // Mismo anti-CSRF que /api y /notes: JSON + header custom + same-origin.
      const ctype = String(req.headers['content-type'] || '');
      const site = req.headers['sec-fetch-site'];
      if (!/^application\/json\s*(;|$)/i.test(ctype) || req.headers['x-requested-with'] !== 'google.script.run' || (site && site !== 'same-origin')) {
        return sendJson(res, 403, { error: 'Llamada rechazada', name: 'Forbidden' });
      }
      try {
        const body = JSON.parse(await readBody(req, 16 * 1024));
        return sendJson(res, 200, { id: await questionLog.add(body, identity.email) });
      } catch (e) {
        const status = e.status || (e instanceof SyntaxError ? 400 : 500);
        if (status >= 500) log({ level: 'error', msg: 'preguntas: registro falló', error: e.stack || String(e) });
        return sendJson(res, status, { error: e.message || String(e) });
      }
    }

    if (route === '/realtime/data') {
      if (!identity.email) return unauthorized(res);
      const dmod = findModule('daily');
      if (!dmod || !mayOpen(dmod, identity)) return forbidden(res);
      // Abierto a todos los que pueden abrir el Daily (2026-12-15).
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      if (!realtime) return sendJson(res, 404, { error: 'No encontrado' });
      try {
        return await sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(await realtime.get({ force: url.searchParams.get('refresh') === '1', off: url.searchParams.get('off'), day: url.searchParams.get('day') })));
      } catch (e) {
        const status = e.status || 502;
        log({ level: 'error', msg: 'realtime falló', error: e.message || String(e) });
        return sendJson(res, status, { error: e.message || 'No se pudo consultar el Datalake' });
      }
    }

    if (route === '/reales') {
      if (!identity.email) return unauthorized(res);
      if (!mayRunReales(identity)) return sendJson(res, 403, { error: 'Solo el equipo B2B puede actualizar los reales', name: 'Forbidden' });
      // Fecha de los datos que ve Ownia: la del JSON principal de cada corrida en el almacén (Daily y P&L Managerial).
      const metas = fileStore ? fileStore.listMeta() : [];
      const updatedAt = (name) => { const f = metas.find((x) => x.name === name); return f ? new Date(f.updatedAt).toISOString() : null; };
      const dataUpdatedAt = updatedAt('daily_b2b2c_data.json');
      const managerialUpdatedAt = updatedAt('_actuals_gestional.json');
      if (req.method === 'GET') return sendJson(res, 200, { ...reales.status(), dataUpdatedAt, managerialUpdatedAt });
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Método no permitido' });
      // Mismo anti-CSRF que /api y /notes: JSON + header custom + same-origin.
      const ctype = String(req.headers['content-type'] || '');
      const site = req.headers['sec-fetch-site'];
      if (!/^application\/json\s*(;|$)/i.test(ctype) || req.headers['x-requested-with'] !== 'google.script.run' || (site && site !== 'same-origin')) {
        return sendJson(res, 403, { error: 'Llamada rechazada', name: 'Forbidden' });
      }
      let body;
      try { body = JSON.parse(await readBody(req, 4 * 1024)); } catch (e) {
        if (e.status) return sendJson(res, e.status, { error: e.message });
        return sendJson(res, 400, { error: 'JSON inválido' });
      }
      const kind = body.kind === undefined ? 'daily' : String(body.kind);
      const r = reales.start(identity.email, typeof body.password === 'string' ? body.password : '', kind);
      if (!r.ok) return sendJson(res, r.code, { error: r.error });
      return sendJson(res, 202, { ...r.status, dataUpdatedAt, managerialUpdatedAt });
    }

    // Capturas semanales del Tracker (botón "📸 Capturas semanales", public/daily-tracker-capturas.js): solo el equipo B2B. GET = estado
    // (el botón solo aparece si responde 200); POST = lanzar. Ver capturas-job.js.
    if (route === '/capturas') {
      if (!identity.email) return unauthorized(res);
      if (!isTeam(identity) || !capturas) return sendJson(res, 403, { error: 'Solo el equipo B2B puede sacar las capturas semanales', name: 'Forbidden' });
      if (req.method === 'GET') return sendJson(res, 200, capturas.status());
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Método no permitido' });
      const ctype = String(req.headers['content-type'] || '');
      const site = req.headers['sec-fetch-site'];
      if (!/^application\/json\s*(;|$)/i.test(ctype) || req.headers['x-requested-with'] !== 'google.script.run' || (site && site !== 'same-origin')) {
        return sendJson(res, 403, { error: 'Llamada rechazada', name: 'Forbidden' });
      }
      const r = capturas.start(identity.email);
      if (!r.ok) return sendJson(res, r.code, { error: r.error });
      return sendJson(res, 202, r.status);
    }

    // Evolutivo histórico del Hub (2026-12-21): consulta SUMADA a la tabla del consolidador (cualquier año, versión y medida del pedido),
    // leída al pedirla y guardada acotada en pnl-fuente.js (historia). Mismos permisos que el Hub. GET ?agrupar=year,mes&filtros={json}
    // o GET /pnl-historia/opciones (años, versiones y escenarios que trae la tabla).
    if (route === '/pnl-historia' || route === '/pnl-historia/opciones') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      if (!identity.email) return unauthorized(res);
      const hubMod = findModule('hub');
      if (!hubMod || !mayOpen(hubMod, identity)) return forbidden(res);
      if (!pnlFuente || !consolidador) return sendJson(res, 404, { error: 'No encontrado' });
      try {
        if (route === '/pnl-historia/opciones') {
          const d = await pnlFuente.historia({ agrupar: ['year', 'version', 'scenario'], filtros: { 'linea_p&l_-_nivel_3': 'Gross Bookings' } });
          const uniq = (c) => [...new Set(d.rows.map((r) => r[c]))].sort();
          return sendJson(res, 200, { years: uniq('year'), versiones: uniq('version'), escenarios: uniq('scenario'), versionTabla: d.version });
        }
        const agrupar = String(url.searchParams.get('agrupar') || '').split(',').map((x) => x.trim()).filter(Boolean);
        let filtros = {};
        try { filtros = JSON.parse(url.searchParams.get('filtros') || '{}'); } catch (e) { return sendJson(res, 400, { error: 'filtros: JSON inválido' }); }
        if (!filtros || typeof filtros !== 'object' || Array.isArray(filtros)) return sendJson(res, 400, { error: 'filtros: tiene que ser un objeto' });
        const d = await pnlFuente.historia({ agrupar, filtros });
        return sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(d));
      } catch (e) {
        if ((e.status || 500) >= 500) log({ level: 'error', msg: 'pnl-historia', error: e.message });
        return sendJson(res, e.status || 500, { error: e.message || String(e) });
      }
    }

    // Consolidador del P&L: GET solo lectura, solo el equipo B2B. /versiones dice si la tabla está publicada; /resumen
    // devuelve valor sumado por país y mes (el resto de la lectura se va sumando cuando una pantalla la use).
    if (route.startsWith('/consolidador/')) {
      if (!identity.email) return unauthorized(res);
      if (!isTeam(identity)) return sendJson(res, 403, { error: 'Solo el equipo B2B puede leer el consolidador', name: 'Forbidden' });
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      if (!consolidador) return sendJson(res, 404, { error: 'No encontrado' });
      // Diagnóstico del lado Drive (para mapear contra la tabla): ver pnl-drive-dimensiones.js
      if (route === '/consolidador/drive') return sendJson(res, 200, driveDimensiones(fileStore));
      if (route === '/consolidador/estado') {
        const mu = process.memoryUsage();   // para vigilar la memoria: la copia con fuente consolidador suma sus propios datos
        return sendJson(res, 200, { ...(pnlFuente ? pnlFuente.estado() : { listo: false, motivo: 'ningún módulo usa el consolidador' }),
          memoriaMb: { rss: Math.round(mu.rss / 2 ** 20), heapUsado: Math.round(mu.heapUsed / 2 ** 20), externa: Math.round(mu.external / 2 ** 20) } });
      }
      // Arma los canónicos desde la tabla y los compara con los de Drive (pnl-consolidador.js). ?ultimoCerrado=AAAA-MM-01&rrDesde=AAAA-MM-01&lrrHasta=AAAA-MM-01
      if (route === '/consolidador/comparar') {
        const c = await consolidador.leer('cubo', pnlFuente ? { years: [pnlFuente.anios.fy, pnlFuente.anios.ly] } : undefined);
        if (!c.ok) return sendJson(res, c.code, { error: c.error });
        const q = (n) => (/^\d{4}-\d{2}-01$/.test(url.searchParams.get(n) || '') ? url.searchParams.get(n) : undefined);
        const { canon, sinMapear } = buildCanonicals(c.data, { ultimoCerrado: q('ultimoCerrado'), rrDesde: q('rrDesde'), lrrHasta: q('lrrHasta') });
        return sendJson(res, 200, { versionTabla: c.data.version, filasCubo: c.data.rows.length, sinMapear, comparacion: compararCanonicos(canon, fileStore) });
      }
      // Tipos de cambio del consolidador (compartido.fx_b2b_ecosystem_397) contra tc_plana_flat.xlsx, en el formato de readFxTable_ (pnl-fx.js).
      if (route === '/consolidador/fx-comparar') {
        const r = await consolidador.leer('fx');
        if (!r.ok) return sendJson(res, r.code, { error: r.error });
        const f = fileStore && fileStore.get(FX_FILE_ID);
        if (!f) return sendJson(res, 503, { error: 'tc_plana_flat.xlsx no está en el almacén' });
        const conso = fxDesdeConso(r.data.rows);
        const drive = fxDesdeXlsx(f.buf);
        return sendJson(res, 200, { dataset: r.data.dataset, versionTabla: r.data.version, vocabulario: vocabulario(r.data.rows),
          sinMapear: conso.sinMapear, duplicadas: conso.duplicadas.slice(0, 30), comparacion: compararFx(conso.fx, drive),
          // lo que usa de verdad el organic (fxParaOrganic: ACT hasta el último cerrado, RR después, LRR después de lrrHasta, sin España)
          organic: pnlFuente ? compararFx(fxParaOrganic(r.data.rows, { ultimoCerrado: pnlFuente.ultimoCerrado, lrrHasta: pnlFuente.lrrHasta }).fx, drive, { top: 200 }) : null });
      }
      // El run rate (RR FY27, nov a mar, B2B y B2B2C) tal como lo deja la tabla, en Excel (consolidador_leer.py rr_excel, 2026-11-23)
      if (route === '/consolidador/rr-excel') {
        const r = await consolidador.leer('rr_excel');
        if (!r.ok) return sendJson(res, r.code, { error: r.error });
        const buf = Buffer.from(r.data.xlsx_b64, 'base64');
        res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${String(r.data.archivo).replace(/[^\w.\-]/g, '_')}"`, 'Content-Length': buf.length, 'Cache-Control': 'no-store' });
        return res.end(buf);
      }
      const consulta = route.slice('/consolidador/'.length);
      // los cubos son la tabla entera (o casi): los usan /comparar y pnl-fuente por dentro, no se sirven por acá
      if (consulta === 'cubo' || consulta === 'cubo_mgr' || consulta === 'cubo_hub' || consulta === 'rr_excel' || consulta === 'historia') return sendJson(res, 404, { error: 'Consulta desconocida' });
      const r = await consolidador.leer(consulta);
      if (!r.ok) return sendJson(res, r.code, { error: r.error });
      return sendJson(res, 200, r.data);
    }

    // "Resumen semanal" (botón de la portada): la página arma todo con getResumenSemanal del Daily → mismos permisos que el Daily.
    if (route === '/resumen-semanal') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      const daily = findModule('daily');
      if (!daily) return sendJson(res, 404, { error: 'No encontrado' });
      if (needsIdentity(daily) && !identity.email) return unauthorized(res);
      if (!mayOpen(daily, identity)) return forbidden(res);
      return sendCompressible(req, res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, resumenSemanalPage({ basePath: cfg.BASE_PATH }));
    }
    // "Exportar a Slides" del Resumen semanal: el navegador manda el .pptx (base64) y el Apps Script del Daily lo convierte a Google Slides
    // en el Drive de la cuenta del web app (acción importPptxToSlides). Trabajo en segundo plano: POST arranca, GET ?job= consulta.
    if (route === '/api/resumen-semanal/slides') {
      const daily = findModule('daily');
      if (!daily) return sendJson(res, 404, { error: 'No encontrado' });
      if (needsIdentity(daily) && !identity.email) return unauthorized(res);
      if (!mayOpen(daily, identity)) return forbidden(res);
      if (req.method === 'GET') return sendJson(res, 200, slidesJobs.status(new URL(req.url, 'http://x').searchParams.get('job'), identity.email));
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Método no permitido' });
      if (!/^application\/json\s*(;|$)/i.test(String(req.headers['content-type'] || '')) || req.headers['x-requested-with'] !== 'resumen-semanal' || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return sendJson(res, 403, { error: 'Llamada rechazada' });
      let body;
      try { body = JSON.parse(await readBody(req, MAX_SLIDES_BODY) || '{}'); } catch (e) { if (e.status === 413) throw e; return sendJson(res, 400, { error: 'JSON inválido' }); }
      if (typeof body.pptx !== 'string' || body.pptx.length < 100) return sendJson(res, 400, { error: 'No se recibió el deck para exportar.' });
      let job;
      try { job = slidesJobs.start({ user: identity.email, secrets: cfg.secrets, gasUrl: daily.gasUrl, action: 'importPptxToSlides', payload: { pptx: body.pptx, name: String(body.name || 'Resumen semanal - Ecosistema B2B').slice(0, 150) }, fetchFn: opts.fetchFn }); } catch (e) { return sendJson(res, 409, { error: e.message }); }
      log({ level: 'info', route, user: identity.email || '' });
      return sendJson(res, 200, { started: true, jobId: job });
    }
    // "Preguntale a Claude" del Resumen semanal: consola de preguntas en lenguaje natural. Mismos permisos y anti-CSRF que el resto.
    if (route === '/api/resumen-semanal/ask') {
      const daily = findModule('daily');
      if (!daily) return sendJson(res, 404, { error: 'No encontrado' });
      if (needsIdentity(daily) && !identity.email) return unauthorized(res);
      if (!mayOpen(daily, identity)) return forbidden(res);
      if (req.method === 'GET') {
        const q = new URL(req.url, 'http://x').searchParams;
        if (!q.get('request_id')) return sendJson(res, 200, { enabled: !!resumenAgent && resumenAgent.enabled() });
        // Respuesta de Toqan (polling): el navegador pregunta cada pocos segundos hasta que termina
        if (!resumenAgent || !resumenAgent.poll) return sendJson(res, 503, { error: 'El agente no está disponible.' });
        try { return sendJson(res, 200, await resumenAgent.poll({ conversationId: q.get('conversation_id'), requestId: q.get('request_id') })); } catch (e) {
          if (!e.status || e.status >= 500) log({ level: 'error', route, error: e.stack || String(e) });
          return sendJson(res, e.status || 500, { error: e.message || String(e) });
        }
      }
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Método no permitido' });
      if (!/^application\/json\s*(;|$)/i.test(String(req.headers['content-type'] || '')) || req.headers['x-requested-with'] !== 'resumen-semanal' || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return sendJson(res, 403, { error: 'Llamada rechazada' });
      if (!resumenAgent) return sendJson(res, 503, { error: 'El agente no está disponible.' });
      let body;
      try { body = JSON.parse(await readBody(req, 64 * 1024) || '{}'); } catch (e) { if (e.status === 413) throw e; return sendJson(res, 400, { error: 'JSON inválido' }); }
      try {
        const toqan = resumenAgent.provider && resumenAgent.provider() === 'toqan';
        const out = toqan
          ? await resumenAgent.start({ question: body.question, conversationId: body.conversationId, refresh: body.refresh === true, context: body.context, user: identity.email || '' })
          : await resumenAgent.ask({ messages: body.messages, context: body.context, user: identity.email || '' });
        return sendJson(res, 200, out);
      } catch (e) {
        if (!e.status || e.status >= 500) log({ level: 'error', route, error: e.stack || String(e) });
        return sendJson(res, e.status || 500, { error: e.message || String(e) });
      }
    }
    // Acciones comerciales de B2B2C (calendario de Marketing en Drive) para "Para mirar" del Resumen semanal: mismos permisos que el Daily.
    if (route === '/api/acciones-comerciales') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      const daily = findModule('daily');
      if (!daily) return sendJson(res, 404, { error: 'No encontrado' });
      if (needsIdentity(daily) && !identity.email) return unauthorized(res);
      if (!mayOpen(daily, identity)) return forbidden(res);
      return sendJson(res, 200, await acciones.get());
    }

    // "Pipeline Hunting": todos los deals del pipeline B2B2C (server/pipeline-slide.js). Mismos permisos que el Daily.
    if (route === '/pipeline-hunting') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      const daily = findModule('daily');
      if (!daily) return sendJson(res, 404, { error: 'No encontrado' });
      if (needsIdentity(daily) && !identity.email) return unauthorized(res);
      if (!mayOpen(daily, identity)) return forbidden(res);
      let model;
      try { model = modelFromStore(fileStore, undefined, log); } catch (e) { return sendJson(res, 500, { error: 'No se pudo armar el pipeline: ' + e.message }); }
      return sendCompressible(req, res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, pipelineHuntingPage({ basePath: cfg.BASE_PATH, model }));
    }

    // "B2B2C Tracker": funnel de tráfico + resultados de las WLs (server/b2b2c-tracker.js). Abierto a @despegar.com (WIP); si B2B2C_TRACKER trae allowedUsers (modules.js), solo esos.
    if (route === '/b2b2c-tracker' || route === '/b2b2c-tracker/data') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      if (!identity.email) return unauthorized(res);
      if (!mayOpen(B2B2C_TRACKER, identity)) return sendJson(res, 403, { error: 'El B2B2C Tracker todavía está en revisión', name: 'Forbidden' });
      if (route === '/b2b2c-tracker') {
        // 2026-12-03: el Tracker se mudó a su propia app (despegar/b2b2c-tracker). La página redirige allá, con la misma query
        // (?view=&gran=&k=…), así los links viejos siguen andando. /b2b2c-tracker/data queda acá mientras tanto.
        const target = cfg.B2B2C_TRACKER_URL || process.env.B2B2C_TRACKER_URL || 'https://b2b2c-tracker.ownia.app/';
        if (target !== 'local') return send(res, 302, { Location: target + url.search, 'Cache-Control': 'no-store' }, '');
        return sendCompressible(req, res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, trackerPage({ basePath: cfg.BASE_PATH }));
      }
      let out;
      try { out = trackerApi(fileStore, url.searchParams); } catch (e) {
        log({ level: 'error', msg: 'b2b2c-tracker', error: e.message });
        return sendJson(res, 500, { error: 'No se pudo armar el tracker: ' + e.message });
      }
      return sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(out));
    }

    // "HTML WORLD": tablero del canal HTML (html-world/, build en public/html-world). Abierto a @despegar.com (WIP); si HTML_WORLD trae allowedUsers (modules.js), solo esos.
    // /html-world = página; /html-world/data = data del ecosystem (server/html-world-data.js); /html-world/toqan-api/* = proxy de Toqan con la key del servidor.
    if (route === '/html-world' || route.startsWith('/html-world/') || route === '/__toqan_status') {
      if (!identity.email) return unauthorized(res);
      if (!mayOpen(HTML_WORLD, identity)) return sendJson(res, 403, { error: 'HTML WORLD todavía está en revisión', name: 'Forbidden' });
      const sub = route.startsWith('/html-world') ? route.slice('/html-world'.length).replace(/^\//, '') : route.slice(1);
      // La key sale de los secrets de la app (igual que el Resumen semanal: cfg.secrets.TOQAN_API_KEY); process.env solo como fallback local
      const secretsNow = (typeof cfg.secrets === 'function' ? cfg.secrets() : cfg.secrets) || {};
      const toqanKey = String(secretsNow.TOQAN_API_KEY || process.env.TOQAN_API_KEY || '').trim();
      if (sub === '__toqan_status') return sendJson(res, 200, { serverKey: Boolean(toqanKey) });
      if (sub.startsWith('toqan-api/')) {
        // Allowlist de endpoints, métodos, X-Requested-With, rate limit y timeout: ver server/html-world.js (toqanProxy)
        return htmlWorld.toqanProxy(req, res, sub.slice('toqan-api/'.length), url.search, toqanKey, readBody, identity.email || '');
      }
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      if (sub === 'comisiones') {
        // Cruce comisión × país × producto × componente de carrito × agencia (html_world.json → agencias_prod)
        try {
          const p = url.searchParams;
          const filtros = { pais: p.get('pais'), producto: p.get('producto'), componente: p.get('componente'), agencia: p.get('agencia'), viaje: p.get('viaje'), kam: p.get('kam'), q: p.get('q') };
          // Parquet (DuckDB) si está disponible y publicado; si no, el html_world.json de siempre
          let out = null;
          if (parquetStore.disponible().ok) {
            try { out = await consultarComisionesPq(fileStore, filtros); } catch (e) { log({ level: 'warn', msg: 'html-world comisiones: Parquet falló, uso JSON', error: e.message }); }
          }
          if (!out) out = consultarComisiones(cargarHtmlWorldJson(fileStore), filtros);
          return sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(out));
        } catch (e) {
          log({ level: 'error', msg: 'html-world comisiones', error: e.message });
          return sendJson(res, 500, { error: 'No se pudo armar Comisiones: ' + e.message });
        }
      }
      if (sub === 'venta') {
        // Venta filtrada por viaje (Nac | Int) desde los hv_*.parquet (server/html-world-venta-pq.js): mismo objeto que `venta` de /data. Sin Parquet no hay
        // fallback posible (html_venta.json no tiene viaje): 503 con el motivo y el cliente muestra el error. venta_mtd.oc = el último de /data (contable, sin viaje).
        const viaje = url.searchParams.get('viaje');
        if (viaje && viaje !== 'Nac' && viaje !== 'Int') return sendJson(res, 400, { error: 'viaje debe ser Nac o Int' });
        const d = parquetStore.disponible();
        if (!d.ok) return sendJson(res, 503, { error: 'Venta por viaje no disponible: ' + d.motivo });
        try {
          const v = await armarVentaPq(fileStore, { viaje });
          if (!v) return sendJson(res, 404, { error: 'Venta por viaje no disponible: faltan los hv_*.parquet en el almacén (html_world_sync.py --venta --parquet-dir --upload)' });
          const out = { ...v, venta_mtd: { ...v.venta_mtd, oc: ocVenta() } };
          return sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(out));
        } catch (e) {
          log({ level: 'error', msg: 'html-world venta (Parquet)', error: e.message });
          return sendJson(res, 503, { error: 'No se pudo armar Venta por viaje: ' + e.message });
        }
      }
      if (sub === 'semanal') {
        // Pestaña Semanal: tabla de KPIs semanal / mensual del canal HTML + highlights (misma data diaria del One Pager)
        try {
          const p = url.searchParams;
          const prep = cargarOnePagerDaily(fileStore);
          // Organic por default (organic=0 → nominal): TC del consolidador; sin él, el tc_plana_flat.xlsx del almacén
          let org = null;
          if (p.get('organic') !== '0') {
            try {
              let fxc = null;
              if (pnlFuente) { await pnlFuente.listo(); fxc = typeof pnlFuente.canon === 'function' ? pnlFuente.canon() : null; }
              if (!(fxc && fxc.fx)) { const ff = fileStore.get(FX_FILE_ID); fxc = ff ? { fx: fxDesdeXlsx(ff.buf) } : null; }
              org = crearOrganic(fxc && fxc.fx);
            } catch (e) { log({ level: 'warn', msg: 'html-world semanal: sin TC para organic', error: e.message }); }
          }
          const out = prep ? semanalHtmlWorld(prep, { base: p.get('base'), pais: p.get('pais'), modo: p.get('modo'), periodos: p.get('periodos'), organic: p.get('organic') !== '0', org }, { semanal: cargarJsonSemanal(fileStore, 'semanal_html.json'), recurrencia: cargarJsonSemanal(fileStore, 'recurrencia_b2b.json') })
            : { disponible: false, motivo: 'falta daily_b2b_data.json en el almacén (lo sube "Actualizar reales")' };
          return sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(out));
        } catch (e) {
          log({ level: 'error', msg: 'html-world semanal', error: e.message });
          return sendJson(res, 500, { error: 'No se pudo armar la pestaña Semanal: ' + e.message });
        }
      }
      if (sub === 'onepager-semanal') {
        // One Pager semanal: gestión del canal HTML por semana ISO vs LY (daily_b2b_data.json → b2b_gd / b2b_ri), sin data contable
        try {
          const p = url.searchParams;
          const prep = cargarOnePagerDaily(fileStore);
          const out = prep ? onePagerSemanal(prep, { base: p.get('base'), pais: p.get('pais'), producto: p.get('producto'), viaje: p.get('viaje'), semanas: p.get('semanas') })
            : { disponible: false, motivo: 'falta daily_b2b_data.json en el almacén (lo sube "Actualizar reales")' };
          // Medios de pago de las últimas 5 semanas (embudo_b2b.json, semana de venta); sin viaje ni producto: el archivo no los abre por semana
          if (out.disponible) {
            const ult6 = out.semanas.slice(-5).map((w) => w.desde);
            const PAISES_EMB = { 'México': ['Mexico', 'México'], 'Perú': ['Peru', 'Perú'], Otros: ['Other Countries', 'Ecuador', 'Uruguay', 'Paraguay'], 'OPS+RG': ['RG'] };
            const pf = p.get('pais'); const lista = !pf || pf === 'Total' ? null : (PAISES_EMB[pf] || [pf]);
            try { out.pagos = pagosSemanal(loadEmbudo(fileStore), { semanas: ult6, paises: lista }); }
            catch (e) { out.pagos = { disponible: false, motivo: e.message }; }
          }
          return sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(out));
        } catch (e) {
          log({ level: 'error', msg: 'html-world onepager-semanal', error: e.message });
          return sendJson(res, 500, { error: 'No se pudo armar el One Pager semanal: ' + e.message });
        }
      }
      if (sub === 'data') {
        let out;
        try { out = await htmlWorldApi(fileStore, url.searchParams, { log, pnlFuente }); } catch (e) {
          log({ level: 'error', msg: 'html-world', error: e.message });
          return sendJson(res, 500, { error: 'No se pudo armar HTML WORLD: ' + e.message });
        }
        return sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(out));
      }
      if (sub === '') {
        const html = htmlWorld.indexHtml(cfg.APP_ROOT, cfg.BASE_PATH);
        if (!html) return sendJson(res, 503, { error: 'HTML WORLD no está compilado (npm run build:html-world)' });
        return sendCompressible(req, res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, html);
      }
      const a = htmlWorld.asset(cfg.APP_ROOT, sub);
      if (!a) return sendJson(res, 404, { error: 'No encontrado' });
      return send(res, a.status, a.headers, a.body);
    }

    // "Cosechas B2B": vendido → cancelado / pendiente → reconocido, GD vs RI (server/embudo-b2b.js). Abierto a todos; si EMBUDO_B2B tiene allowedUsers (modules.js), solo esas cuentas.
    if (route === '/cosechas-b2b' || route === '/cosechas-b2b/data') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      if (!identity.email) return unauthorized(res);
      if (!mayOpen(EMBUDO_B2B, identity)) return sendJson(res, 403, { error: 'Cosechas B2B todavía está en revisión', name: 'Forbidden' });
      if (route === '/cosechas-b2b') {
        return sendCompressible(req, res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, embudoPage({ basePath: cfg.BASE_PATH }));
      }
      let out;
      try { out = embudoApi(fileStore, url.searchParams); } catch (e) {
        log({ level: 'error', msg: 'embudo-b2b', error: e.message });
        return sendJson(res, 500, { error: 'No se pudo armar Cosechas B2B: ' + e.message });
      }
      return sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(out));
    }

    // "Fixed Cost": costos fijos de B2B y B2B2C (server/fixed-cost.js + fixed-cost-page.js). Solo FIXED_COST.allowedUsers (modules.js): al resto,
    // "No tenés acceso a esta sección" (la página) o 403 (los datos), sin un solo número.
    if (route === '/fixed-cost' || route === '/fixed-cost/data') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      if (!identity.email) return unauthorized(res);
      if (!mayOpen(FIXED_COST, identity)) {
        log({ level: 'warn', msg: 'fixed-cost: sin acceso', by: identity.email });
        if (route === '/fixed-cost') return send(res, 403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, sinAccesoPage({ basePath: cfg.BASE_PATH }));
        return sendJson(res, 403, { error: 'No tenés acceso a esta sección', name: 'Forbidden' });
      }
      if (route === '/fixed-cost') {
        return sendCompressible(req, res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, fixedCostPage({ basePath: cfg.BASE_PATH }));
      }
      // En la PC (dev-local.js) no hay consolidador: FIXED_COST_CANON_DIR = carpeta con bl / ly / bg.json bajados de /ingest/canon.
      const fuente = process.env.FIXED_COST_CANON_DIR ? fixedCostFuenteLocal(process.env.FIXED_COST_CANON_DIR) : pnlFuente;
      let out;
      try { out = await fixedCostApi(fileStore, fuente); } catch (e) {
        log({ level: 'error', msg: 'fixed-cost', error: e.message });
        return sendJson(res, e.status || 500, { error: 'No se pudo armar Fixed Cost: ' + e.message });
      }
      return sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(out));
    }

    if (route === '/agentes') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Método no permitido' });
      return send(res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, agentsPage({ basePath: cfg.BASE_PATH }));
    }

    const parts = route.split('/').filter(Boolean);

    // GET|POST /notes/<modulo>/<scope> — notas editables (mismos permisos que el módulo).
    if (parts[0] === 'notes') {
      const mod = findModule(parts[1]);
      if (!notesStore || !mod || parts.length !== 3) return sendJson(res, 404, { error: 'No encontrado' });
      if (!identity.email) return unauthorized(res);
      if (!mayOpen(mod, identity)) return forbidden(res);
      try {
        // Scopes con editores propios (`noteEditors` en modules.js): lo puede leer el que abre el módulo, pero escribir solo esa lista.
        // La clave puede ser el scope exacto o un prefijo terminado en '*' ('slides-*' = todos los meses del Flow mensual).
        const editors = noteEditorsFor(mod, parts[2]);
        const canEdit = !editors || editors.map((x) => x.toLowerCase()).includes(String(identity.email).toLowerCase());
        if (req.method === 'GET') return sendJson(res, 200, { notes: await notesStore.get(mod.slug, parts[2]), canEdit });
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Método no permitido' });
        if (!canEdit) return sendJson(res, 403, { error: 'No tenés permiso para editar esto' });
        // Mismo anti-CSRF que /api: JSON + header custom + same-origin.
        const ctype = String(req.headers['content-type'] || '');
        const site = req.headers['sec-fetch-site'];
        if (!/^application\/json\s*(;|$)/i.test(ctype) || req.headers['x-requested-with'] !== 'google.script.run' || (site && site !== 'same-origin')) {
          return sendJson(res, 403, { error: 'Llamada rechazada', name: 'Forbidden' });
        }
        let body;
        try { body = JSON.parse(await readBody(req, 64 * 1024)); } catch (e) {
          if (e.status) throw e;
          return sendJson(res, 400, { error: 'JSON inválido' });
        }
        const note = await notesStore.put(mod.slug, parts[2], String(body.field || ''), body.text, identity.email);
        log({ level: 'info', msg: 'nota guardada', module: mod.slug, scope: parts[2], field: body.field, by: identity.email });
        return sendJson(res, 200, { note });
      } catch (e) {
        const status = e.status || 500;
        if (status >= 500) log({ level: 'error', msg: 'notas falló', module: parts[1], error: e.stack || String(e) });
        return sendJson(res, status, { error: e.message || String(e) });
      }
    }

    // POST /api/<modulo>/<fn>  — google.script.run
    if (parts[0] === 'api') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Método no permitido' });
      const mod = findModule(parts[1]);
      if (!mod || parts.length !== 3) return sendJson(res, 404, { error: 'Módulo no encontrado' });
      if (needsIdentity(mod) && !identity.email) return unauthorized(res);
      if (!mayOpen(mod, identity)) return forbidden(res);
      // Anti-CSRF: un <form> cross-site no puede mandar headers custom ni Content-Type JSON
      // sin preflight; el navegador marca Sec-Fetch-Site. (Otras apps de Ownia comparten el
      // origen ownia.despegar.io: eso no lo cubre — ver CONTEXT.md.)
      const ctype = String(req.headers['content-type'] || '');
      const site = req.headers['sec-fetch-site'];
      if (!/^application\/json\s*(;|$)/i.test(ctype) || req.headers['x-requested-with'] !== 'google.script.run' || (site && site !== 'same-origin')) {
        return sendJson(res, 403, { error: 'Llamada rechazada', name: 'Forbidden' });
      }
      let project;
      try { project = getProject(mod); } catch (e) { return sendJson(res, 500, { error: 'El módulo no pudo cargarse', name: 'LoadError' }); }
      try {
        const SLIDES_ACTIONS = { exportToGoogleSlides: 'exportTrackerSlides', exportWeeklyToGoogleSlides: 'exportWeeklySlides' };   // fn del Tracker -> acción del doPost de Apps Script
        const slidesAction = mod.slug === 'daily' ? SLIDES_ACTIONS[parts[2]] : undefined;
        const isSlidesExport = !!slidesAction;
        const raw = await readBody(req, isSlidesExport ? MAX_SLIDES_BODY : MAX_BODY);
        let body;
        try {
          body = raw ? JSON.parse(raw) : {};
        } catch (e) {
          return sendJson(res, 400, { error: 'JSON inválido', name: 'BadRequest' });
        }
        const args = Array.isArray(body.args) ? body.args : [];
        usoArgs = args;   // el registro de uso guarda solo los filtros cortos (ver usage-log.js, resumenFiltros)
        // "Enviar a Google Slides" del Tracker: Ownia no tiene SlidesApp, lo hace el Apps Script del Daily (server/gslides-export.js).
        // Es un trabajo en segundo plano (el edge corta a los ~60 s): se arranca y el Tracker consulta el estado.
        if (isSlidesExport) {
          const slides = args[0] && args[0].slides;
          if (!Array.isArray(slides) || !slides.length) return sendJson(res, 400, { error: 'No se recibió ninguna slide para exportar.', name: 'BadRequest' });
          let jobId;
          try { jobId = slidesJobs.start({ user: identity.email, secrets: cfg.secrets, gasUrl: mod.gasUrl, slides, action: slidesAction, fetchFn: opts.fetchFn }); } catch (e) { return sendJson(res, 409, { error: e.message, name: 'Busy' }); }
          log({ level: 'info', module: mod.slug, fn: parts[2], user: identity.email || '', slides: slides.length });
          return sendJson(res, 200, { result: { started: true, jobId } });
        }
        if (mod.slug === 'daily' && parts[2] === 'exportToGoogleSlidesStatus') return sendJson(res, 200, { result: slidesJobs.status(args[0], identity.email) });
        // Módulos con `fuente: 'consolidador'`: esperar a que los canónicos estén armados (si no se pudo, 503 con el motivo: no hay respaldo en Drive).
        if (mod.fuente === 'consolidador' && pnlFuente) await pnlFuente.listo();
        const reqCtx = { user: identity, userAgent: req.headers['user-agent'] || '', moduleUrl: `${publicOrigin(req)}${cfg.BASE_PATH}/${mod.slug}` };
        // Funciones que devuelven lo mismo para todos mientras no cambien los datos (`cacheFns` del módulo): se calcula una vez y se reparte
        // el gzip ya armado. La clave lleva el día para que no dependan de un cambio de fecha sin datos nuevos.
        if (apiCache && Array.isArray(mod.cacheFns) && mod.cacheFns.includes(parts[2])) {
          const key = `${mod.slug}|${parts[2]}|${JSON.stringify(args)}|${new Date().toISOString().slice(0, 10)}`;
          let ent = apiCache.get(key);
          cacheState = ent ? 'hit' : 'miss';
          if (!ent) {
            // Varias funciones GAS devuelven el error como { success: false } en vez de tirarlo: eso no se guarda (se reintenta).
            const flags = { noStore: false };
            ent = apiCache.set(key, mod.slug, (async () => {
              const result = await llamarConConso(project, mod, parts[2], args, reqCtx);
              if (result && result.success === false) flags.noStore = true;
              return gzip(Buffer.from(JSON.stringify({ result: result === undefined ? null : result }), 'utf8'), { level: 4 });
            })());
            ent.flags = flags;
          }
          const gz = await ent.promise;
          if (ent.flags && ent.flags.noStore) apiCache.delete(key, ent);
          const hdrs = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
          if (/\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) return send(res, 200, { ...hdrs, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }, gz);
          return send(res, 200, hdrs, (await gunzip(gz)).toString('utf8'));
        }
        const result = await llamarConConso(project, mod, parts[2], args, reqCtx);
        // Como en GAS: undefined viaja como null.
        return await sendCompressible(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
          JSON.stringify({ result: result === undefined ? null : result }));
      } catch (e) {
        const status = e.status || 500;
        if (status >= 500) log({ level: 'error', module: mod.slug, fn: parts[2], error: e.stack || String(e) });
        return sendJson(res, status, { error: e.message || String(e), name: e.name || 'Error' });
      }
    }

    // GET /<modulo>[/pathInfo]  — doGet(e)
    const mod = findModule(parts[0]);
    if (!mod) return sendJson(res, 404, { error: 'No encontrado' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Método no permitido' });
    if (needsIdentity(mod) && !identity.email) return unauthorized(res);
    if (!mayOpen(mod, identity)) return forbidden(res);
    try {
      const project = getProject(mod);
      const reqCtx = { user: identity, userAgent: req.headers['user-agent'] || '', moduleUrl: `${publicOrigin(req)}${cfg.BASE_PATH}/${mod.slug}` };
      const output = project.doGet(gasEvent(url, parts.slice(1).join('/')), reqCtx);
      // data-equipo="1" en las capas de Ownia: la persona es del equipo B2B (hoy lo usa la solapa Real Time del Daily, en desarrollo,
      // para mostrar su botón; el permiso de verdad lo controla /realtime/data).
      const equipoAttr = isTeam(identity) ? ' data-equipo="1"' : '';
      const clientScriptTag = `<script src="${cfg.BASE_PATH}/_gas/client.js?v=${clientVersion}" data-api="${cfg.BASE_PATH}/api/${mod.slug}"></script>\n` +
        `<script src="${cfg.BASE_PATH}/_gas/nav.js?v=${navVersion}" data-home="${escapeHtml(homeUrl)}" data-links="${navLinksAttr}"` +
        (mod.startView ? ` data-start-view="${escapeHtml(mod.startView)}"` : '') + '></script>' + '\n' + mapsAsset.tag(cfg.BASE_PATH) +
        layoutFiles(mod).map((file) =>
          `\n<script src="${cfg.BASE_PATH}/_gas/layout/${file}?v=${layouts.get(file).version}" data-home="${escapeHtml(homeUrl)}" data-links="${navLinksAttr}"${equipoAttr}></script>`
        ).join('');
      const out = renderOutput(output, { clientScriptTag });
      if (req.method === 'HEAD') return send(res, out.status, out.headers, '');
      return await sendCompressible(req, res, out.status, out.headers, out.body);
    } catch (e) {
      log({ level: 'error', module: mod.slug, msg: 'doGet falló', error: e.stack || String(e) });
      return send(res, 500, { 'Content-Type': 'text/plain; charset=utf-8' }, `Error al abrir ${mod.title}: ${e.message}`);
    }
  }

  const handler = (req, res) => {
    handle(req, res).catch((e) => {
      log({ level: 'error', msg: 'error no controlado', error: e.stack || String(e) });
      if (!res.headersSent) sendJson(res, 500, { error: 'Error interno' });
      else res.end();
    });
  };
  // Carga inicial del almacén + polling (las subidas llegan a una sola instancia).
  async function startData() {
    if (!fileStore) return;
    try {
      await fileStore.refresh();
    } catch (e) {
      log({ level: 'error', msg: 'file-store: carga inicial falló', error: e.stack || String(e) });
      fileStore.retryUntilLoaded();   // no esperar al polling de 60 s con el almacén vacío
    }
    fileStore.startPolling(cfg.FILE_STORE_POLL_MS);
  }

  return { handler, warmUp, startData, fileStore, usageLog, reales, capturas };
}

if (require.main === module) {
  const app = createApp();
  // Al apagar (deploy nuevo): se escribe el uso pendiente antes de salir (hasta 5 s).
  process.once('SIGTERM', () => {
    const fin = () => process.exit(0);
    setTimeout(fin, 5000).unref();
    (app.usageLog ? app.usageLog.flush() : Promise.resolve()).catch(() => {}).then(fin);
  });
  app.startData().then(() => app.warmUp());
  if (app.reales) app.reales.programar();   // actualización diaria automática si está REALES_AUTO_HORA (no hace nada sin ella)
  if (app.capturas) app.capturas.programar();   // capturas semanales automáticas si está CAPTURAS_AUTO (no hace nada sin ella)
  http.createServer(app.handler).listen(config.PORT, () => {
    log({ level: 'info', msg: 'b2b-ecosystem escuchando', port: config.PORT, basePath: config.BASE_PATH, gasRoot: config.GAS_ROOT, tz: process.env.TZ, tzOffsetMin: new Date().getTimezoneOffset() });
  });
}

module.exports = { createApp };
