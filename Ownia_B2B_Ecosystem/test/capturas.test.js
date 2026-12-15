// Capturas semanales del Tracker (server/capturas-job.js, capturas-drive.js y la ruta /capturas). Sin navegador ni Drive reales:
// capturar / subir / fetch falsos y reloj fijo.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { createCapturasJob, parseAuto, describirAuto, enVentana, semanaCerrada, nombreArchivo, nombreCarpeta, tituloDe, CAPTURAS, CARPETA_DRIVE } = require('../server/capturas-job');
const { subirCapturas } = require('../server/capturas-drive');
const { createApp } = require('../server/index');

const TZ = 'America/Argentina/Buenos_Aires';
const SECRETS = { DRIVE_CLIENT_ID: 'cliente.apps', DRIVE_CLIENT_SECRET: 'secreto-cliente', DRIVE_REFRESH_TOKEN: 'refresh-clasp' };
const utc = (s) => new Date(s + 'Z');   // Argentina = UTC-3
const MIN = 60000;
const tick = () => new Promise((r) => setImmediate(r));
async function until(fn) { for (let i = 0; i < 50 && !fn(); i++) await tick(); assert.ok(fn(), 'no terminó'); }

test('parseAuto: "D HH:MM" (0 o 7 = domingo); lo demás, null', () => {
  assert.deepEqual(parseAuto('1 08:00'), { dow: 1, min: 480 });
  assert.deepEqual(parseAuto(' 7 23:59 '), { dow: 0, min: 1439 });
  assert.deepEqual(parseAuto('0 9:05'), { dow: 0, min: 545 });
  for (const v of ['', null, '08:00', '8 08:00', '1 24:00', '1 08:60', 'lunes 08:00', '1 0800']) assert.equal(parseAuto(v), null, String(v));
  assert.equal(describirAuto(parseAuto('1 08:00')), 'lunes 08:00');
  assert.equal(describirAuto(null), null);
});

test('enVentana: el día configurado, desde la hora y durante 2 h (hora de Argentina)', () => {
  const lun8 = parseAuto('1 08:00');
  assert.deepEqual(enVentana(utc('2026-12-14T11:00:00'), lun8, TZ), { dia: '2026-12-14', delta: 0 });   // lunes 08:00 ART
  assert.deepEqual(enVentana(utc('2026-12-14T12:59:00'), lun8, TZ), { dia: '2026-12-14', delta: 119 });
  assert.equal(enVentana(utc('2026-12-14T10:59:00'), lun8, TZ), null);   // 07:59
  assert.equal(enVentana(utc('2026-12-14T13:00:00'), lun8, TZ), null);   // 10:00: fuera de la ventana
  assert.equal(enVentana(utc('2026-12-15T11:00:00'), lun8, TZ), null);   // martes
  assert.equal(enVentana(utc('2026-12-14T11:00:00'), null, TZ), null);
  // Domingo 22:30 ART = lunes 01:30 UTC: cuenta el día de Argentina
  assert.deepEqual(enVentana(utc('2026-12-14T01:30:00'), parseAuto('7 22:00'), TZ), { dia: '2026-12-13', delta: 30 });
});

test('semanaCerrada: la última semana lunes–domingo terminada (día de Argentina), semana ISO y mes del domingo', () => {
  const sc = (s) => semanaCerrada(utc(s), TZ);
  // lunes 14/12 08:00 ART → W50 (07–13/12), diciembre
  assert.deepEqual(sc('2026-12-14T11:00:00'), { anio: 2026, semana: 50, etiqueta: '2026-W50', lunes: '2026-12-07', domingo: '2026-12-13', mes: '2026-12' });
  // cualquier día hasta el domingo siguiente inclusive: la misma (el domingo la semana en curso todavía no cerró)
  assert.equal(sc('2026-12-20T20:00:00').etiqueta, '2026-W50');   // domingo 20/12 17:00 ART
  assert.equal(sc('2026-12-21T02:59:00').etiqueta, '2026-W50');   // domingo 20/12 23:59 ART (ya lunes en UTC)
  assert.equal(sc('2026-12-21T03:00:00').etiqueta, '2026-W51');   // lunes 21/12 00:00 ART
  // el mes es el del domingo: semana 30/11–06/12 → diciembre; 23–29/11 → noviembre aunque la corrida sea en diciembre
  assert.equal(sc('2026-12-07T11:00:00').mes, '2026-12');
  assert.deepEqual([sc('2026-12-01T11:00:00').etiqueta, sc('2026-12-01T11:00:00').mes], ['2026-W48', '2026-11']);
  // fin de año: 28/12/2026–03/01/2027 es la W53 de 2026 (año del jueves), mes enero 2027; 29/12/2025–04/01/2026 es 2026-W01
  assert.deepEqual(sc('2027-01-04T11:00:00'), { anio: 2026, semana: 53, etiqueta: '2026-W53', lunes: '2026-12-28', domingo: '2027-01-03', mes: '2027-01' });
  assert.deepEqual(sc('2026-01-05T11:00:00'), { anio: 2026, semana: 1, etiqueta: '2026-W01', lunes: '2025-12-29', domingo: '2026-01-04', mes: '2026-01' });
  assert.equal(sc('2025-12-29T11:00:00').etiqueta, '2025-W52');
  assert.equal(sc('2021-01-04T11:00:00').etiqueta, '2020-W53');
});

test('nombres: subcarpeta = fecha de Argentina + semana cerrada; archivos numerados y sin acentos ni símbolos', () => {
  assert.equal(nombreCarpeta(utc('2026-12-15T02:30:00'), TZ), '2026-12-14 (2026-W50)');   // 23:30 del 14 en Argentina
  assert.equal(nombreCarpeta(utc('2026-12-14T11:00:00'), TZ), '2026-12-14 (2026-W50)');
  assert.deepEqual(CAPTURAS.map((c, i) => nombreArchivo(i, tituloDe(c))), [
    '01_Status_KRs_H2_HTML.png', '02_Net_Revenue_RI_HTML.png', '03_FVM_RI_HTML.png', '04_Tablas_RI_HTML.png', '05_Weekly_Summary_B2B_HTML_GD.png',
  ]);
  assert.equal(nombreArchivo(9, 'Año — Ñandú / ¿qué?'), '10_Ano_Nandu_que.png');
  assert.equal(CARPETA_DRIVE, '');
});

// Job con capturar / subir falsos. `fallan`: índices de capturas que vuelven error.
function mk({ secrets = SECRETS, at = '2026-12-14T12:00:00', fallan = [], ocupado = null, graceMs = 0, subirFalla = null, webhookStatus = 200 } = {}) {
  const clock = { t: utc(at) };
  const calls = { capturar: [], subir: [], webhook: [] };
  const job = createCapturasJob({ secrets, PORT: 8123, BASE_PATH: '/b2b-ecosystem', TRUSTED_IDENTITY_HEADER: 'x-test-email', TIME_ZONE: TZ }, {
    now: () => new Date(clock.t), memoryMb: null, graceMs, ocupado: () => ocupado,
    fetch: async (url, init) => { calls.webhook.push({ url, init }); return { ok: webhookStatus < 400, status: webhookStatus }; },
    capturar: async (o) => { calls.capturar.push(o); return o.capturas.map((c, i) => { o.onCaptura(); return fallan.includes(i) ? { error: 'sin datos' } : { png: Buffer.from('png' + i) }; }); },
    subir: async (o) => { calls.subir.push(o); if (subirFalla) throw new Error(subirFalla); return { carpetaId: 'F1', carpetaUrl: 'https://drive.google.com/drive/folders/F1' }; },
  });
  return { job, calls, clock };
}

test('corrida manual: captura con la identidad de quien tocó el botón y sube los 5 PNG a la carpeta del día', async () => {
  const { job, calls } = mk();
  const r = job.start('ana@despegar.com');
  assert.equal(r.ok, true);
  assert.equal(r.status.state, 'running');
  assert.equal(job.running(), true);
  await until(() => job.status().state !== 'running');
  const st = job.status();
  assert.equal(st.state, 'ok', st.error);
  assert.equal(st.carpeta, '2026-12-14 (2026-W50)');
  assert.equal(st.semana, '2026-W50');
  assert.equal(st.mes, '2026-12');
  assert.equal(st.carpetaUrl, 'https://drive.google.com/drive/folders/F1');
  assert.equal(st.hechas, 5);
  const c = calls.capturar[0];
  assert.equal(c.baseUrl, 'http://127.0.0.1:8123/b2b-ecosystem');
  assert.equal(c.header, 'x-test-email');
  assert.equal(c.email, 'ana@despegar.com');
  assert.deepEqual(c.periodo, { anio: 2026, semana: 50, etiqueta: '2026-W50', lunes: '2026-12-07', domingo: '2026-12-13', mes: '2026-12' });
  assert.deepEqual(c.capturas[4].weekly, { canal: 'Agencias afiliadas', vista: 'GD', excluir: ['Globales'] });
  const s = calls.subir[0];
  assert.equal(s.carpetaPadre, null);
  assert.equal(s.nombreCarpeta, '2026-12-14 (2026-W50)');
  assert.deepEqual(s.archivos.map((a) => a.nombre)[4], '05_Weekly_Summary_B2B_HTML_GD.png');
  assert.equal(s.archivos.length, 5);
});

test('webhook: al terminar bien avisa con X-Webhook-Secret; si falla, queda en error; sin URL no llama', async () => {
  const conHook = { ...SECRETS, CAPTURAS_WEBHOOK_URL: 'https://hook.test/x', CAPTURAS_WEBHOOK_SECRET: 's3cr3t' };
  let m = mk({ secrets: conHook });
  m.job.start('ana@despegar.com');
  await until(() => m.job.status().state !== 'running');
  assert.equal(m.job.status().state, 'ok', m.job.status().error);
  const w = m.calls.webhook[0];
  assert.equal(w.url, 'https://hook.test/x');
  assert.equal(w.init.headers['X-Webhook-Secret'], 's3cr3t');
  const body = JSON.parse(w.init.body);
  assert.equal(body.semana, '2026-W50');
  assert.equal(body.carpetaUrl, 'https://drive.google.com/drive/folders/F1');
  m = mk({ secrets: conHook, webhookStatus: 500 });
  m.job.start('ana@despegar.com');
  await until(() => m.job.status().state !== 'running');
  assert.equal(m.job.status().state, 'error');
  assert.match(m.job.status().error, /webhook respondió 500/);
  m = mk();
  m.job.start('ana@despegar.com');
  await until(() => m.job.status().state !== 'running');
  assert.equal(m.calls.webhook.length, 0);
});

test('si una captura falla, sube las demás y queda en error con el detalle (y el link a la carpeta)', async () => {
  const { job, calls } = mk({ fallan: [1] });
  job.start('ana@despegar.com');
  await until(() => job.status().state !== 'running');
  const st = job.status();
  assert.equal(st.state, 'error');
  assert.match(st.error, /Faltaron 1 de 5: 02_Net_Revenue_RI_HTML\.png \(sin datos\)/);
  assert.equal(calls.subir[0].archivos.length, 4);
  assert.ok(st.carpetaUrl);
});

test('error de Drive: queda en error; sin ninguna captura no sube nada', async () => {
  let { job } = mk({ subirFalla: 'Drive respondió 403: sin permiso' });
  job.start('ana@despegar.com');
  await until(() => job.status().state !== 'running');
  assert.match(job.status().error, /403/);
  const m = mk({ fallan: [0, 1, 2, 3, 4] });
  m.job.start('ana@despegar.com');
  await until(() => m.job.status().state !== 'running');
  assert.match(m.job.status().error, /No salió ninguna captura/);
  assert.equal(m.calls.subir.length, 0);
});

test('no arranca: sin credenciales (503), con reales corriendo (409) o con otra corrida en curso (409)', async () => {
  const sin = mk({ secrets: { DRIVE_CLIENT_ID: 'x' } }).job.start('ana@despegar.com');
  assert.equal(sin.code, 503);
  assert.match(sin.error, /DRIVE_CLIENT_SECRET, DRIVE_REFRESH_TOKEN/);
  const occ = mk({ ocupado: 'Hay una actualización de reales corriendo' }).job.start('ana@despegar.com');
  assert.equal(occ.code, 409);
  assert.match(occ.error, /reales/);
  const { job } = mk();
  job.start('ana@despegar.com');
  const dos = job.start('beto@despegar.com');
  assert.equal(dos.code, 409);
  await until(() => job.status().state !== 'running');
});

test('memoria: si no alcanza, 503 con el motivo', () => {
  const job = createCapturasJob({ secrets: SECRETS, TRUSTED_IDENTITY_HEADER: 'x' }, { memoryMb: 2048, appRssMb: 900, capturar: async () => [], subir: async () => ({}) });
  const r = job.start('ana@despegar.com');
  assert.equal(r.code, 503);
  assert.match(r.error, /1\.536 MB/);
  assert.ok(job.status().blocked);
});

test('automática: lunes 08:00 una sola vez; con la identidad de CAPTURAS_USER_EMAIL (o la del bot)', async () => {
  const { job, calls, clock } = mk({ secrets: { ...SECRETS, CAPTURAS_AUTO: '1 08:00', CAPTURAS_USER_EMAIL: 'equipo@despegar.com' }, at: '2026-12-14T10:59:30' });
  assert.equal(job.revisarHora(), null);                 // 07:59
  clock.t = utc('2026-12-14T11:00:10');
  assert.equal(job.revisarHora().ok, true);              // 08:00
  assert.equal(job.status().by, 'automatico');
  await until(() => job.status().state !== 'running');
  assert.equal(calls.capturar[0].email, 'equipo@despegar.com');
  clock.t = utc('2026-12-14T11:30:00');
  assert.equal(job.revisarHora(), null);                 // ya salió bien hoy
  clock.t = utc('2026-12-21T11:00:00');
  assert.equal(job.revisarHora().ok, true);              // lunes siguiente
  await until(() => job.status().state !== 'running');
  assert.equal(job.status().programada, 'lunes 08:00');

  const bot = mk({ secrets: { ...SECRETS, CAPTURAS_AUTO: '1 08:00' }, at: '2026-12-14T11:05:00' });
  bot.job.revisarHora();
  await until(() => bot.job.status().state !== 'running');
  assert.equal(bot.calls.capturar[0].email, 'capturas-automaticas@despegar.com');
});

test('automática: si falla o la rechazan reintenta cada 15 min dentro de las 2 h, hasta 3 veces; nunca fuera del día ni en la gracia', async () => {
  const m = mk({ secrets: { ...SECRETS, CAPTURAS_AUTO: '1 08:00' }, at: '2026-12-14T11:00:00', fallan: [0] });
  assert.equal(m.job.revisarHora().ok, true);
  await until(() => m.job.status().state !== 'running');
  assert.equal(m.job.status().state, 'error');
  m.clock.t = new Date(m.clock.t.getTime() + 10 * MIN);
  assert.equal(m.job.revisarHora(), null);               // antes de los 15 min
  m.clock.t = new Date(m.clock.t.getTime() + 5 * MIN);
  assert.equal(m.job.revisarHora().ok, true);            // 2.º intento
  await until(() => m.job.status().state !== 'running');
  m.clock.t = new Date(m.clock.t.getTime() + 15 * MIN);
  assert.equal(m.job.revisarHora().ok, true);            // 3.º
  await until(() => m.job.status().state !== 'running');
  m.clock.t = new Date(m.clock.t.getTime() + 15 * MIN);
  assert.equal(m.job.revisarHora(), null);               // tope del día
  m.clock.t = utc('2026-12-14T13:00:00');
  assert.equal(m.job.revisarHora(), null);               // 10:00, fuera de la ventana

  const occ = mk({ secrets: { ...SECRETS, CAPTURAS_AUTO: '1 08:00' }, at: '2026-12-14T11:00:00', ocupado: 'reales' });
  assert.equal(occ.job.revisarHora().code, 409);          // rechazada: no cuenta como lanzamiento, reintenta a los 15 min
  assert.equal(occ.job.revisarHora(), null);

  assert.equal(mk({ secrets: { ...SECRETS, CAPTURAS_AUTO: '2 08:00' } }).job.revisarHora(), null);   // martes, hoy es lunes
  assert.equal(mk({ secrets: { ...SECRETS, CAPTURAS_AUTO: '1 08:00' }, graceMs: 5 * MIN }).job.revisarHora(), null);
  assert.equal(mk({ secrets: SECRETS }).job.programar(), null);   // sin CAPTURAS_AUTO no programa nada
});

test('Drive: crea la subcarpeta si no existe, sube con multipart y reemplaza el archivo con el mismo nombre', async () => {
  const reqs = [];
  const fetchFn = async (url, init = {}) => {
    reqs.push({ url, init });
    const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    if (url.startsWith('https://oauth2')) return ok({ access_token: 'tok' });
    if (url.includes('/drive/v3/files?') && (!init.method || init.method === 'GET')) {
      const q = decodeURIComponent(url.split('q=')[1]);
      if (q.includes("mimeType = 'application/vnd.google-apps.folder'")) return ok({ files: [] });
      return ok({ files: [{ id: 'VIEJO', name: '02_b.png' }] });
    }
    if (url.includes('/upload/') && init.method === 'POST') return ok({ id: 'NUEVO' });
    if (url.includes('/drive/v3/files?') && init.method === 'POST') return ok({ id: 'CARP' });
    if (url.includes('/upload/drive/v3/files/VIEJO') && init.method === 'PATCH') return ok({ id: 'VIEJO' });
    return { ok: false, status: 404, json: async () => ({ error: { message: 'no' } }) };
  };
  const r = await subirCapturas({ secrets: SECRETS, carpetaPadre: 'PADRE', nombreCarpeta: '2026-12-14', fetchFn,
    archivos: [{ nombre: '01_a.png', data: Buffer.from('A') }, { nombre: '02_b.png', data: Buffer.from('B') }] });
  assert.equal(r.carpetaUrl, 'https://drive.google.com/drive/folders/CARP');
  assert.deepEqual(r.archivos, [{ nombre: '01_a.png', id: 'NUEVO' }, { nombre: '02_b.png', id: 'VIEJO' }]);
  const crear = reqs.find((x) => x.init.method === 'POST' && x.url.startsWith('https://www.googleapis.com/drive/v3/files?'));
  assert.deepEqual(JSON.parse(crear.init.body), { name: '2026-12-14', mimeType: 'application/vnd.google-apps.folder', parents: ['PADRE'] });
  const up = reqs.find((x) => x.url.includes('uploadType=multipart'));
  assert.match(up.init.headers['Content-Type'], /^multipart\/related; boundary=/);
  assert.match(up.init.body.toString(), /"name":"01_a\.png","parents":\["CARP"\]/);
  assert.equal(up.init.headers.Authorization, 'Bearer tok');
  await assert.rejects(subirCapturas({ secrets: {}, carpetaPadre: 'P', nombreCarpeta: 'x', archivos: [], fetchFn }), /DRIVE_CLIENT_ID/);
});

test('Drive: ante 403 de cupo espera y reintenta; otros errores no', async () => {
  const { call } = require('../server/capturas-drive');
  let n = 0;
  const cupo = async () => (++n < 3
    ? { ok: false, status: 403, json: async () => ({ error: { message: "Quota exceeded for quota metric 'Total Query Cost'" } }) }
    : { ok: true, status: 200, json: async () => ({ id: 'X' }) });
  const esperas = [];
  assert.deepEqual(await call(cupo, 't', 'u', {}, [1, 2, 3], async (ms) => { esperas.push(ms); }), { id: 'X' });
  assert.deepEqual(esperas, [1, 2]);
  const prohibido = async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'Forbidden' } }) });
  await assert.rejects(call(prohibido, 't', 'u', {}, [1], async () => {}), /403: Forbidden/);
});

function listen(handler) {
  return new Promise((res) => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => res(s)); });
}
function req(srv, method, path, headers = {}, body) {
  return new Promise((res, rej) => {
    const r = http.request({ host: '127.0.0.1', port: srv.address().port, method, path, headers }, (rs) => {
      let d = ''; rs.on('data', (c) => { d += c; }); rs.on('end', () => res({ status: rs.statusCode, body: d ? JSON.parse(d) : null }));
    });
    r.on('error', rej); if (body) r.write(body); r.end();
  });
}

test('ruta /capturas: solo el equipo B2B; POST con el anti-CSRF de siempre', async () => {
  const started = [];
  const capturas = { status: () => ({ state: 'idle' }), running: () => false, start: (email) => { started.push(email); return { ok: true, status: { state: 'running' } }; }, programar: () => null };
  const app = createApp({ BASE_PATH: '/b2b-ecosystem', TRUSTED_IDENTITY_HEADER: 'x-test-email', fileStore: null, reales: null, realtime: null, capturas, realesUsers: ['ana@despegar.com'] });
  const srv = await listen(app.handler);
  try {
    assert.equal((await req(srv, 'GET', '/b2b-ecosystem/capturas')).status, 401);
    assert.equal((await req(srv, 'GET', '/b2b-ecosystem/capturas', { 'x-test-email': 'otro@despegar.com' })).status, 403);
    const g = await req(srv, 'GET', '/b2b-ecosystem/capturas', { 'x-test-email': 'ana@despegar.com' });
    assert.equal(g.status, 200);
    assert.equal(g.body.state, 'idle');
    assert.equal((await req(srv, 'POST', '/b2b-ecosystem/capturas', { 'x-test-email': 'ana@despegar.com', 'content-type': 'application/json' }, '{}')).status, 403);
    const p = await req(srv, 'POST', '/b2b-ecosystem/capturas', { 'x-test-email': 'ana@despegar.com', 'content-type': 'application/json', 'x-requested-with': 'google.script.run', 'sec-fetch-site': 'same-origin' }, '{}');
    assert.equal(p.status, 202);
    assert.deepEqual(started, ['ana@despegar.com']);
  } finally { srv.close(); }
});
