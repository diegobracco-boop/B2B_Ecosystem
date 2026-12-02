// Actualización automática diaria de "Actualizar reales" (server/reales-job.js: programar / revisarHora / alEntrar).
// Reloj, timers y proceso de Python falsos: no se corre ningún pipeline ni se depende de la fecha real.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('events');
const http = require('http');
const path = require('path');
const { createRealesJob, resolvePipelinesDir } = require('../server/reales-job');
const { createApp } = require('../server/index');

const APP_ROOT = path.resolve(__dirname, '..');
const SECRETS = {
  DATALAKE_USER: 'ana.dl', DATALAKE_PASSWORD: 'pw-datalake', REALES_PASSWORD: 'clave',
  DRIVE_CLIENT_ID: 'cliente.apps', DRIVE_CLIENT_SECRET: 'secreto-cliente', DRIVE_REFRESH_TOKEN: 'refresh-clasp',
};
const utc = (hhmm, day = '2026-12-03') => new Date(`${day}T${hhmm}:00Z`);   // Argentina = UTC-3: 12:00Z son las 09:00
const MIN = 60000;

// secrets extra + reloj + último JSON publicado por archivo (dataUpdatedAt: objeto o función) + gracia de arranque (0 salvo que el test la pruebe).
// Devuelve el job, los procesos lanzados y los timers pedidos (setTimeout falso).
function mk(extra = {}, { at = '12:00', updated = {}, graceMs = 0 } = {}) {
  const spawned = [];
  const timers = [];
  const clock = { t: utc(at) };
  const spawn = (cmd, args, opts) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => child.emit('close', null);
    const rec = { args, env: opts.env, child, closed: false };
    spawned.push(rec);
    child.on('close', () => { rec.closed = true; });
    return child;
  };
  const cfg = { secrets: { ...SECRETS, ...extra }, PORT: 8123, INGEST_TOKEN: 'tok', APP_ROOT, TIME_ZONE: 'America/Argentina/Buenos_Aires' };
  const job = createRealesJob(cfg, {
    spawn, python: 'py-falso', pipelinesDir: resolvePipelinesDir(APP_ROOT), memoryMb: 8192, appRssMb: 900,
    barrerTmp: false,   // no barrer reales-* de /tmp: otros archivos de test corren en paralelo
    now: () => clock.t, graceMs,
    dataUpdatedAt: typeof updated === 'function' ? updated : (name) => updated[name] || null,
    setTimeout: (fn, ms) => { const t = { fn, ms, unref() {} }; timers.push(t); return t; },
  });
  const scripts = () => spawned.map((s) => path.basename(s.args[0]));
  const open = () => spawned.filter((s) => !s.closed).length;
  const at_ = (hhmm) => { clock.t = utc(hhmm); };
  return { job, spawned, clock, timers, scripts, open, at: at_, cfg };
}
const close = (m, i, code = 0) => m.spawned[i].child.emit('close', code);

test('sin REALES_AUTO_HORA no programa ni dispara nada (ni a la hora ni al entrar)', () => {
  const { job, spawned } = mk({}, { at: '12:00' });
  assert.equal(job.programar(), null);
  job.revisarHora();
  job.alEntrar();
  assert.equal(spawned.length, 0);
  assert.equal(mk({ REALES_AUTO_HORA: '25:99' }).job.programar(), null, 'hora inválida: no se programa');
  const t = mk({ REALES_AUTO_HORA: '09:00' }).job.programar();
  assert.ok(t, 'con hora válida devuelve el timer');
  clearInterval(t);
});

test('a la hora fija dispara una sola vez; el mismo minuto y los ticks siguientes no repiten', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00' }, { at: '11:59' });   // 08:59 en Argentina
  m.job.revisarHora();
  assert.equal(m.spawned.length, 0, 'antes de la hora no hace nada');
  m.at('12:00');
  m.job.revisarHora();
  assert.deepEqual(m.scripts(), ['daily_sync.py']);
  assert.equal(m.job.status().by, 'automatico');
  assert.equal(m.job.status().startedAt, utc('12:00').toISOString(), 'startedAt sale del reloj inyectado, no de la fecha real');
  m.clock.t = new Date(m.clock.t.getTime() + 30000);
  m.job.revisarHora();
  assert.equal(m.spawned.length, 1, 'misma hora, otro tick: no repite');
  close(m, 0);
  m.at('12:05');
  close(m, 1);
  assert.equal(m.job.status().finishedAt, utc('12:05').toISOString());
});

test('serie: daily y, cuando termina, managerial; nunca dos procesos a la vez', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00' });
  m.job.revisarHora();
  assert.deepEqual(m.scripts(), ['daily_sync.py']);
  assert.equal(m.open(), 1);
  m.at('12:01');
  m.job.revisarHora();
  assert.equal(m.spawned.length, 1, 'el daily sigue corriendo: no se lanza otro');
  close(m, 0);
  assert.deepEqual(m.scripts(), ['daily_sync.py', 'actuals_gestional_upload.py']);
  assert.equal(m.open(), 1, 'el daily cerró antes de arrancar el managerial');
  assert.equal(m.job.status().kind, 'managerial');
  assert.equal(m.job.status().by, 'automatico');
  close(m, 1);
  assert.equal(m.job.status().state, 'ok');
  m.at('12:30');
  m.job.revisarHora();
  m.job.alEntrar();
  assert.equal(m.spawned.length, 2, 'ya corrió hoy: no vuelve a empezar');
});

test('si el daily termina con error, el managerial corre igual y status.ultimaAuto no tapa el daily fallido', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00' });
  m.job.revisarHora();
  assert.deepEqual(m.job.status().ultimaAuto, { dia: '2026-12-03', motivo: 'hora programada', dailyExit: null, managerialExit: null });
  close(m, 0, 1);
  assert.deepEqual(m.scripts(), ['daily_sync.py', 'actuals_gestional_upload.py']);
  close(m, 1, 0);
  assert.equal(m.job.status().state, 'ok', 'el estado general muestra el managerial...');
  assert.deepEqual(m.job.status().ultimaAuto, { dia: '2026-12-03', motivo: 'hora programada', dailyExit: 1, managerialExit: 0 }, '...y ultimaAuto el daily fallido');
});

test('lock ocupado por una corrida manual: no se pisa; al liberarse, la automática arranca dentro de la ventana', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00' }, { at: '11:30' });
  assert.equal(m.job.start('ana@despegar.com', 'clave', 'managerial').ok, true);   // manual, 08:30 (startedAt con el reloj falso)
  m.at('12:00');
  m.job.revisarHora();
  m.job.revisarHora();
  assert.equal(m.spawned.length, 1, 'la manual sigue: no se lanza nada en paralelo');
  close(m, 0);
  m.at('12:10');
  m.job.revisarHora();
  assert.deepEqual(m.scripts(), ['actuals_gestional_upload.py', 'daily_sync.py']);
  assert.equal(m.job.status().by, 'automatico');
  close(m, 1);
  close(m, 2);
});

test('fuera de la ventana de 2 h la hora programada ya no insiste (queda la recuperación al entrar)', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00' }, { at: '14:30' });   // 11:30 AR
  m.job.revisarHora();
  assert.equal(m.spawned.length, 0);
  m.job.alEntrar();
  assert.equal(m.spawned.length, 1, 'alEntrar no tiene la ventana de 2 h: recupera hasta fin del día');
  close(m, 0);
  close(m, 1);
});

test('tras un reinicio: si el almacén ya tiene datos de hoy desde la hora, la automática no repite', () => {
  const hoy = utc('12:05').getTime();   // 09:05 en Argentina
  const m = mk({ REALES_AUTO_HORA: '09:00' }, { at: '12:10', updated: { 'daily_b2b2c_data.json': hoy, '_actuals_gestional.json': hoy } });
  m.job.revisarHora();
  m.at('12:15');
  m.job.revisarHora();
  m.job.alEntrar();
  assert.equal(m.spawned.length, 0);
});

test('almacén sin cargar (dataUpdatedAt undefined = no se sabe): ni la hora ni la visita lanzan; al cargar, sí', () => {
  let cargado = false;
  const m = mk({ REALES_AUTO_HORA: '09:00' }, { at: '12:00', updated: () => (cargado ? null : undefined) });
  m.job.revisarHora();
  m.job.alEntrar();
  assert.equal(m.spawned.length, 0, 'sin saber si hoy ya corrió, no se lanza (ni se marca nada)');
  cargado = true;
  m.at('12:01');
  m.job.revisarHora();
  assert.deepEqual(m.scripts(), ['daily_sync.py'], 'al cargar el almacén la hora todavía está en ventana: lanza');
  close(m, 0);
  close(m, 1);
});

test('alEntrar: visita antes de la hora no lanza y no anula la de las 09:00', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00' }, { at: '11:00' });   // 08:00 AR
  m.job.alEntrar();
  m.job.alEntrar();
  assert.equal(m.spawned.length, 0);
  m.at('12:00');
  m.job.revisarHora();
  assert.deepEqual(m.scripts(), ['daily_sync.py'], 'la hora programada corre igual');
  close(m, 0);
  close(m, 1);
});

test('manual a las 08:00 + visita 08:30: igual corre a las 09:00 (la corrida de antes de la hora no cuenta)', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00' }, { at: '11:30', updated: { '_actuals_gestional.json': utc('11:00').getTime() } });   // el almacén tiene el managerial de las 08:00
  m.job.alEntrar();   // 08:30
  assert.equal(m.spawned.length, 0);
  m.at('12:00');
  m.job.revisarHora();
  assert.deepEqual(m.scripts(), ['daily_sync.py']);
  close(m, 0);
  close(m, 1);
});

test('alEntrar: recuperación tras la hora, una vez; con corrida de hoy (desde la hora) en el almacén no dispara', () => {
  const a = mk({ REALES_AUTO_HORA: '09:00' }, { at: '15:00' });
  a.job.alEntrar();
  a.job.alEntrar();
  assert.deepEqual(a.scripts(), ['daily_sync.py'], 'dos visitas, una sola corrida');
  assert.equal(a.job.status().ultimaAuto.motivo, 'primera visita del dia');
  close(a, 0);
  assert.deepEqual(a.scripts(), ['daily_sync.py', 'actuals_gestional_upload.py']);
  close(a, 1);
  a.job.alEntrar();
  assert.equal(a.spawned.length, 2, 'ya corrió hoy en esta ejecución');

  const hoy = mk({ REALES_AUTO_HORA: '09:00' }, { at: '15:00', updated: { 'daily_b2b2c_data.json': utc('12:40').getTime(), '_actuals_gestional.json': utc('13:00').getTime() } });
  hoy.job.alEntrar();
  assert.equal(hoy.spawned.length, 0, 'el almacén dice que hoy ya se actualizó (aunque sea tras un reinicio)');

  // Solo uno de los dos JSON de hoy (p.ej. el daily falló y el managerial publicó): la serie se reintenta.
  const medio = mk({ REALES_AUTO_HORA: '09:00' }, { at: '15:00', updated: { 'daily_b2b2c_data.json': utc('13:00', '2026-12-02').getTime(), '_actuals_gestional.json': utc('13:00').getTime() } });
  medio.job.alEntrar();
  assert.equal(medio.spawned.length, 1, 'falta el daily de hoy: lanza la serie');

  const ayer = mk({ REALES_AUTO_HORA: '09:00' }, { at: '15:00', updated: { 'daily_b2b2c_data.json': utc('13:00', '2026-12-02').getTime() } });
  ayer.job.alEntrar();
  assert.equal(ayer.spawned.length, 1, 'datos de ayer: sí dispara');
  close(ayer, 0);
  close(ayer, 1);
});

test('alEntrar: REALES_AUTO_ENTRADA=no lo apaga, y con una corrida en curso no pisa', () => {
  const off = mk({ REALES_AUTO_HORA: '09:00', REALES_AUTO_ENTRADA: 'no' }, { at: '15:00' });
  off.job.alEntrar();
  assert.equal(off.spawned.length, 0);
  const busy = mk({ REALES_AUTO_HORA: '09:00' }, { at: '15:00' });
  assert.equal(busy.job.start('ana@despegar.com', 'clave', 'daily').ok, true);
  busy.job.alEntrar();
  assert.equal(busy.spawned.length, 1);
  close(busy, 0);
});

test('fallas: daily y managerial fallidos se reintentan una vez a los 15 min, y nunca más de 2 por día', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00' });
  m.job.revisarHora();   // intento 1, 09:00
  close(m, 0, 1);
  close(m, 1, 1);
  assert.equal(m.job.status().state, 'error');
  assert.deepEqual(m.job.status().ultimaAuto, { dia: '2026-12-03', motivo: 'hora programada', dailyExit: 1, managerialExit: 1 });
  m.at('12:10');
  m.job.revisarHora();
  m.job.alEntrar();
  assert.equal(m.spawned.length, 2, 'a los 10 min todavía no: mínimo 15 entre intentos');
  m.at('12:16');
  m.job.alEntrar();   // intento 2 (la fallida no cuenta como "ya corrió")
  assert.deepEqual(m.scripts(), ['daily_sync.py', 'actuals_gestional_upload.py', 'daily_sync.py']);
  close(m, 2, 1);
  close(m, 3, 1);
  m.at('12:40');
  m.job.revisarHora();
  m.job.alEntrar();
  m.at('14:00');
  m.job.alEntrar();
  m.at('20:00');
  m.job.alEntrar();
  assert.equal(m.spawned.length, 4, 'tope de 2 lanzamientos por día');
  m.clock.t = utc('12:00', '2026-12-04');
  m.job.revisarHora();
  assert.equal(m.spawned.length, 5, 'al día siguiente el contador arranca de cero');
  close(m, 4);
  close(m, 5);
});

test('un lanzamiento rechazado (p.ej. falta un secreto) tampoco se reintenta en cada visita: 15 min entre intentos', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00', DATALAKE_PASSWORD: '' });
  m.job.revisarHora();
  m.job.alEntrar();
  m.job.revisarHora();
  assert.equal(m.spawned.length, 0);
  m.cfg.secrets.DATALAKE_PASSWORD = 'pw-datalake';   // se carga el secreto que faltaba
  m.at('12:05');
  m.job.alEntrar();
  assert.equal(m.spawned.length, 0, 'a los 5 min todavía no');
  m.at('12:16');
  m.job.alEntrar();
  assert.equal(m.spawned.length, 1);
  close(m, 0);
  close(m, 1);
});

test('managerial encadenado rechazado por 503: reintenta cada 60 s, hasta 3 veces', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00' });
  m.job.revisarHora();
  delete m.cfg.secrets.DRIVE_REFRESH_TOKEN;   // el managerial se rechaza con 503 (falta configurar) cuando termina el daily
  close(m, 0);
  assert.equal(m.spawned.length, 1);
  assert.equal(m.timers.length, 1);
  assert.equal(m.timers[0].ms, 60 * 1000);
  m.cfg.secrets.DRIVE_REFRESH_TOKEN = 'refresh-clasp';   // vuelve la configuración: el primer reintento arranca
  m.timers[0].fn();
  assert.deepEqual(m.scripts(), ['daily_sync.py', 'actuals_gestional_upload.py']);
  assert.equal(m.timers.length, 1);
  close(m, 1);
  assert.equal(m.job.status().ultimaAuto.managerialExit, 0);

  const f = mk({ REALES_AUTO_HORA: '09:00' });
  f.job.revisarHora();
  delete f.cfg.secrets.DRIVE_REFRESH_TOKEN;
  close(f, 0);
  f.timers[0].fn();
  f.timers[1].fn();
  f.timers[2].fn();
  assert.equal(f.timers.length, 3, 'a lo sumo 3 reintentos, después se rinde');
  assert.equal(f.spawned.length, 1);
});

test('gracia de arranque: en los primeros 5 min del proceso ni la hora ni la visita lanzan (rolling deploy)', () => {
  const m = mk({ REALES_AUTO_HORA: '09:00' }, { at: '12:00', graceMs: 5 * MIN });   // el proceso nace a las 09:00
  m.job.revisarHora();
  m.at('12:04');
  m.job.revisarHora();
  m.job.alEntrar();
  assert.equal(m.spawned.length, 0);
  m.at('12:06');
  m.job.revisarHora();
  assert.deepEqual(m.scripts(), ['daily_sync.py'], 'pasada la gracia, la ventana de 2 h sigue abierta');
  close(m, 0);
  close(m, 1);
});

// ---- Portada: solo la visita de alguien del equipo B2B dispara alEntrar ----
test('portada: alEntrar solo lo dispara una visita del equipo B2B (no otra identidad, no anónimo)', async () => {
  let entradas = 0;
  const fake = { alEntrar() { entradas += 1; }, programar() { return null; }, status() { return {}; }, start() { return { ok: false, code: 500 }; } };
  const DEMO = { slug: 'demo', dir: 'Demo_Module', title: 'Demo', desc: 'demo', ownia: true, requiresIdentity: false, gasUrl: '' };
  const app = createApp({ GAS_ROOT: path.join(__dirname, 'fixtures'), BASE_PATH: '/b2b-ecosystem', modules: [DEMO], secrets: SECRETS,
    TRUSTED_IDENTITY_HEADER: 'x-test-email', fileStore: null, reales: fake, realesUsers: ['ana@despegar.com'] });
  const server = await new Promise((resolve) => { const s = http.createServer(app.handler).listen(0, '127.0.0.1', () => resolve(s)); });
  const get = (headers) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, method: 'GET', path: '/b2b-ecosystem/', headers }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.end();
  });
  try {
    assert.equal(await get({ 'x-test-email': 'otro@despegar.com' }), 200);
    assert.equal(await get({}), 200);
    assert.equal(entradas, 0, 'ni otra identidad ni anónimo disparan la automática');
    assert.equal(await get({ 'x-test-email': 'Ana@despegar.com' }), 200);
    assert.equal(entradas, 1, 'el equipo B2B sí');
  } finally { server.close(); }
});
