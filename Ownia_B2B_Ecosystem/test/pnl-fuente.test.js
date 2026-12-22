// P&L Accounting desde el consolidador: la fuente en memoria (server/pnl-fuente.js) y su conexión con el código GAS real del
// módulo (gas-extras/pnl-accounting-consolidador.js), sin tocar el código del módulo.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const config = require('../server/config');
const { MODULES } = require('../server/modules');
const { GasProject } = require('../server/gas-runtime');
const { createPnlFuente } = require('../server/pnl-fuente');
const { buildCanonicals } = require('../server/pnl-consolidador');

const COLS = ['scenario', 'year', 'mes', 'pais', 'lob', 'channel', 'product', 'n2', 'valor'];
const FILAS = [
  ['ACT', 'FY27', 4, 'Brazil', 'B2B', 'MAY', 'Air', 'Gross Bookings', 100],
  ['ACT', 'FY27', 11, 'Brazil', 'B2B', 'MAY', 'Air', 'Gross Bookings', 120],
  ['BGT', 'FY27', 4, 'Chile', 'B2B2C', 'ON', 'Hotel', 'Orders', 7],
  ['FC1', 'FY27', 8, 'Mexico', 'B2B', 'MIN', 'Hotel', 'Gross Bookings', 9],
  ['RR', 'FY27', 11, 'Peru', 'B2B', 'MAY', 'Cars', 'Gross Bookings', 3],
  ['LRR', 'FY27', 5, 'Peru', 'B2B', 'MAY', 'Cars', 'Gross Bookings', 4],
  ['ACT', 'FY26', 4, 'Argentina', 'B2B', 'MIN', 'Hotel', 'Gross Bookings', 8],
  ['ACT', 'FY25', 4, 'Argentina', 'B2B', 'MIN', 'Hotel', 'Gross Bookings', 6],   // histórico: no entra en el núcleo
];

const SIN_AJ = { cols: [], rows: [] };
// Todos los escenarios con B2C, línea y nivel 3 (consulta `cubo_hub`, para el Hub)
const COLS_HUB = ['scenario', 'year', 'mes', 'pais', 'lob', 'channel', 'product', 'linea', 'n2', 'n3', 'valor'];
const FILAS_HUB = [
  ['ACT', 'FY27', 4, 'Brazil', 'B2B', 'MAY', 'Air', 'GB NAC', 'Gross Bookings', 'Gross Bookings', 100],
  ['ACT', 'FY27', 4, 'Brazil', 'B2B', 'MAY', 'Air', 'Affiliates', 'Third Party Comission', 'Sales & Marketing', -4],
  ['ACT', 'FY27', 4, 'Mexico', 'B2C', 'Site', 'Hotel', 'Fees', 'Customer Fees & Charges', 'Net Revenues', 9],
  ['BGT', 'FY27', 5, 'Chile', 'B2B2C', 'ON', 'Hotel', 'Orders NAC', 'Orders', 'Orders', 7],
  ['ACT', 'FY26', 4, 'Peru', 'B2B2C', 'Site', 'Cars', 'Fees', 'Customer Fees & Charges', 'Net Revenues', 2],
  ['ACT', 'FY25', 4, 'Peru', 'B2B2C', 'Site', 'Cars', 'Fees', 'Customer Fees & Charges', 'Net Revenues', 5],
  ['ACT', 'FY25', 4, 'Peru', 'B2B2C', 'Site', 'Hotel', 'Fees', 'Customer Fees & Charges', 'Net Revenues', 1],
];
// ACT del FY27 con la línea y el nivel 3 (consulta `cubo_mgr`, para el P&L Managerial)
const COLS_MGR = ['year', 'mes', 'pais', 'lob', 'channel', 'product', 'linea', 'n2', 'n3', 'valor'];
const FILAS_MGR = [
  ['FY27', 4, 'Brazil', 'B2B', 'MAY', 'Air', 'GB NAC', 'Gross Bookings', 'Gross Bookings', 100],
  ['FY27', 4, 'Brazil', 'B2B', 'MAY', 'Air', 'Affiliates', 'Third Party Comission', 'Sales & Marketing', -4],
  ['FY27', 11, 'Brazil', 'B2B', 'MAY', 'Air', 'GB NAC', 'Gross Bookings', 'Gross Bookings', 120],   // run rate: no entra
];

// consolidador falso: versiones + cubo, y cuántas veces se lo llamó
function falsoConso({ version = 1, publicado = '2026-11-17T14:11:29+00:00', fallar = false, sinTabla = false, conVersion, fallarMgr = false, fallarHub = false } = {}) {
  const f = { version, publicado, fallar, sinTabla, conVersion, fallarMgr, fallarHub, llamadas: [] };
  // Como el SQL de consolidador_leer.py: filtra por años / escenarios del argumento y junta el producto con sin_producto.
  const filtrar = (cols, rows, args) => {
    const iy = cols.indexOf('year'); const is = cols.indexOf('scenario'); const ip = cols.indexOf('product');
    let out = rows;
    if (args && args.years) out = out.filter((r) => args.years.includes(r[iy]));
    if (args && args.scenarios && is >= 0) out = out.filter((r) => args.scenarios.includes(r[is]));
    if (args && args.sin_producto) out = out.map((r) => { const x = r.slice(); x[ip] = 'General'; return x; });
    return out;
  };
  f.args = [];
  f.leer = async (cmd, args) => {
    f.llamadas.push(cmd);
    f.args.push([cmd, args]);
    if (f.fallar) return { ok: false, code: 502, error: 'No se pudo leer el consolidador: permission denied' };
    if (cmd === 'versiones') return { ok: true, data: f.sinTabla ? null : { dataset: 'app_b2b_ecosystem', version: f.version, publicado_en: f.publicado } };
    if (cmd === 'cubo_hub') return f.fallarHub ? { ok: false, code: 502, error: 'No se pudo leer el consolidador: cubo_hub roto' } : { ok: true, data: { version: f.version, cols: COLS_HUB, rows: filtrar(COLS_HUB, FILAS_HUB, args) } };
    if (cmd === 'cubo_mgr') return f.fallarMgr ? { ok: false, code: 502, error: 'No se pudo leer el consolidador: cubo_mgr roto' } : { ok: true, data: { version: f.version, cols: COLS_MGR, rows: filtrar(COLS_MGR, FILAS_MGR, args) } };
    if (cmd === 'historia') return { ok: true, data: { version: f.version, rows: Array.from({ length: (args && args.filas) || 2 }, (_, i) => ({ year: 'FY2' + i, valor: i })) } };
    return { ok: true, data: { version: f.version, tieneColumnaVersion: f.conVersion, cols: COLS, rows: filtrar(COLS, FILAS, args) } };
  };
  return f;
}

test('listo: arma los canónicos desde la tabla, y canon() los da sin esperar', async () => {
  const conso = falsoConso();
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso, ajustes: SIN_AJ });
  assert.equal(f.canon(), null);
  await f.listo();
  const c = f.canon();
  assert.deepEqual(Object.keys(c.canon).sort(), ['ac', 'bg', 'bl', 'fbtb', 'fc', 'lrr', 'ly', 'rr', 'rrv']);
  assert.equal(c.modificado, Date.parse('2026-11-17T14:11:29+00:00'));
  const e = f.estado();
  assert.equal(e.listo, true);
  assert.equal(e.ultimoCerrado, '2026-10-01');
  assert.equal(e.filas.ac, 1);   // el actual de noviembre ya es run rate: no entra en ac
});

test('el último mes cerrado sale de APP_SECRETS.PNL_ULTIMO_CERRADO (y se ignora si no es AAAA-MM-01)', async () => {
  assert.equal(createPnlFuente({ secrets: { PNL_ULTIMO_CERRADO: '2026-11-01' } }, { consolidador: falsoConso() }).ultimoCerrado, '2026-11-01');
  assert.equal(createPnlFuente({ secrets: { PNL_ULTIMO_CERRADO: 'noviembre' } }, { consolidador: falsoConso() }).ultimoCerrado, '2026-10-01');
  // el Last RR es actual hasta el mes anterior al último cerrado, salvo que APP_SECRETS.PNL_LRR_HASTA diga otro corte
  assert.equal(createPnlFuente({ secrets: {} }, { consolidador: falsoConso() }).lrrHasta, '2026-09-01');
  assert.equal(createPnlFuente({ secrets: { PNL_ULTIMO_CERRADO: '2027-01-01' } }, { consolidador: falsoConso() }).lrrHasta, '2026-12-01');
  assert.equal(createPnlFuente({ secrets: { PNL_LRR_HASTA: '2026-10-01' } }, { consolidador: falsoConso() }).lrrHasta, '2026-10-01');
  assert.equal(createPnlFuente({ secrets: { PNL_LRR_HASTA: 'octubre' } }, { consolidador: falsoConso() }).lrrHasta, '2026-09-01');
  const f = createPnlFuente({ secrets: { PNL_ULTIMO_CERRADO: '2026-11-01' } }, { consolidador: falsoConso(), ajustes: SIN_AJ });
  await f.listo();
  assert.equal(f.estado().filas.ac, 2);   // con noviembre cerrado, entra
});

test('revisa la versión como mucho una vez por minuto y rearma solo si cambió', async () => {
  let t = 1000;
  const conso = falsoConso();
  const avisos = [];
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso, now: () => t, onChange: (v) => avisos.push(v) });
  await f.listo();
  assert.deepEqual(conso.llamadas, ['versiones', 'cubo', 'cubo_mgr', 'cubo_hub', 'fx']);
  await f.listo();   // dentro del minuto: no consulta nada
  assert.equal(conso.llamadas.length, 5);
  t += 61000;
  await f.listo();   // pasó el minuto, misma versión: solo revisa
  assert.deepEqual(conso.llamadas.slice(5), ['versiones']);
  assert.deepEqual(avisos, []);
  conso.version = 2; conso.publicado = '2026-11-18T10:00:00+00:00';
  t += 61000;
  await f.listo();   // versión nueva: rearma y avisa
  assert.deepEqual(conso.llamadas.slice(6), ['versiones', 'cubo', 'cubo_mgr', 'cubo_hub', 'fx']);
  assert.deepEqual(avisos, [2]);
  assert.equal(f.canon().modificado, Date.parse('2026-11-18T10:00:00+00:00'));
});

test('pedidos simultáneos comparten un solo armado', async () => {
  const conso = falsoConso();
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso, ajustes: SIN_AJ });
  await Promise.all([f.listo(), f.listo(), f.listo()]);
  assert.equal(conso.llamadas.filter((c) => c === 'cubo').length, 1);
});

test('si no se puede leer: 503 con el motivo, sin datos, y NO se cae a Drive', async () => {
  const f = createPnlFuente({ secrets: {} }, { consolidador: falsoConso({ fallar: true }) });
  await assert.rejects(f.listo(), (e) => e.status === 503 && /permission denied/.test(e.message));
  assert.equal(f.canon(), null);
  assert.match(f.estado().error, /permission denied/);
  const g = createPnlFuente({ secrets: {} }, { consolidador: falsoConso({ sinTabla: true }) });
  await assert.rejects(g.listo(), (e) => e.status === 503 && /no está publicada/.test(e.message));
});

test('si ya había datos y el consolidador falla después, sigue sirviendo los últimos (y lo deja en el estado)', async () => {
  let t = 0;
  const conso = falsoConso();
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso, now: () => t });
  await f.listo();
  conso.fallar = true; t += 61000;
  await f.listo();   // no lanza
  assert.ok(f.canon());
  assert.match(f.estado().error, /permission denied/);
});

// ── el código GAS real del módulo ──────────────────────────────────────────────────────────────────────────────────────────
const conso = MODULES.find((m) => m.slug === 'pnl-accounting');            // el de todos: desde 2026-11-17 lee del consolidador
const drive = MODULES.find((m) => m.slug === 'pnl-accounting-drive');      // respaldo con Drive, solo el equipo

test('el P&L Accounting de todos lee del consolidador; el respaldo con Drive usa el mismo código y es solo del equipo', () => {
  assert.equal(conso.dir, drive.dir);
  assert.equal(conso.fuente, 'consolidador');
  assert.equal(drive.fuente, undefined);
  assert.deepEqual(conso.gasExtras, [...drive.gasExtras, 'pnl-accounting-consolidador.js', 'fx-consolidador.js', 'pnl-accounting-historico.js']);
  assert.equal(conso.allowedUsers, undefined, 'abierto a todo el dominio, como antes');
  assert.ok(Array.isArray(drive.allowedUsers) && drive.allowedUsers.length > 0, 'el respaldo es solo del equipo');
});

async function proyecto(mod, canon, fileStore = null) {
  return new GasProject(mod, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore, pnlCanon: canon ? () => canon : null });
}
const evalEn = (p, code) => vm.runInContext(code, p.context);

test('módulo real con fuente consolidador: _readCanonical_ y _canonicalsMaxMod_ salen de la tabla, y assembleCanonicals_ corre', async () => {
  const { canon } = buildCanonicals({ cols: COLS, rows: FILAS }, { ajustes: { cols: [], rows: [] } });
  const p = await proyecto(conso, { canon, modificado: 4242 }, almacenLrr(1));   // el LRR sale de Drive (LRR_DESDE_DRIVE_)
  assert.equal(evalEn(p, 'typeof __owniaPnlCanon_'), 'function');
  assert.equal(evalEn(p, '_canonicalsMaxMod_()'), 4242);
  assert.equal(evalEn(p, '_readCanonical_(CANONICAL_IDS_.bg).meta.concepto'), 'bg');
  assert.equal(evalEn(p, '_readCanonical_(CANONICAL_IDS_.fbtb).rows.length'), 1);   // fbtb viene de FC1
  assert.equal(evalEn(p, '_readCanonical_(CANONICAL_IDS_.ly).rows[0][5]'), '2025-04-01');
  const out = JSON.parse(evalEn(p, 'JSON.stringify(Object.keys(assembleCanonicals_().data || assembleCanonicals_()))'));
  assert.ok(out.length > 0, 'el ensamblado del módulo corre con los canónicos de la tabla');
});

test('el respaldo con Drive NO recibe la fuente del consolidador (sigue leyendo Drive)', async () => {
  const p = await proyecto(drive, null);
  assert.equal(evalEn(p, 'typeof __owniaPnlCanon_'), 'undefined');
});

test('con fuente consolidador pero sin datos en memoria: falla, no lee Drive en silencio', async () => {
  const p = new GasProject(conso, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore: null, pnlCanon: () => null });
  // __owniaPnlCanon_ devuelve null → el extra cae al original (Drive), que sin almacén falla: nunca devuelve datos de otra fuente
  assert.throws(() => evalEn(p, '_readCanonical_(CANONICAL_IDS_.ac)'));
});

test('estado avisa si la tabla no abre la columna version (varias versiones se sumarían), y no avisa si la abre', async () => {
  const sin = createPnlFuente({ secrets: {} }, { consolidador: falsoConso({ conVersion: false }), ajustes: SIN_AJ });
  await sin.listo();
  assert.equal(sin.estado().tieneColumnaVersion, false);
  assert.match(sin.estado().advertencia, /columna version.*se suman/);
  const con = createPnlFuente({ secrets: {} }, { consolidador: falsoConso({ conVersion: true }), ajustes: SIN_AJ });
  await con.listo();
  assert.equal(con.estado().tieneColumnaVersion, true);
  assert.equal(con.estado().advertencia, null);
  const nose = createPnlFuente({ secrets: {} }, { consolidador: falsoConso(), ajustes: SIN_AJ });
  await nose.listo();
  assert.equal(nose.estado().tieneColumnaVersion, null);   // un consolidador viejo que no lo informa: ni afirma ni advierte
  assert.equal(nose.estado().advertencia, null);
});

// ── actuals del P&L Managerial (N1 a N5) ───────────────────────────────────────────────────────────────────────────────────
test('listo: además arma el actuals del Managerial (solo hasta el último mes cerrado) y lo expone en canon() y en el estado', async () => {
  const f = createPnlFuente({ secrets: {} }, { consolidador: falsoConso(), ajustes: SIN_AJ });
  await f.listo();
  const c = f.canon();
  assert.equal(c.errorMgr, null);
  assert.equal(c.actualsMgr.rows.length, 2);   // noviembre es run rate
  assert.deepEqual(Object.keys(c.canon).sort(), ['ac', 'bg', 'bl', 'fbtb', 'fc', 'lrr', 'ly', 'rr', 'rrv']);   // el actuals del Managerial no se mezcla con los canónicos del Accounting
  assert.equal(f.estado().managerial.listo, true);
  assert.equal(f.estado().managerial.filas, 2);
});

test('si falla solo el actuals del Managerial: el P&L Accounting sigue, el motivo queda a la vista y se reintenta en el próximo chequeo', async () => {
  let t = 0;
  const conso = falsoConso({ fallarMgr: true });
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso, now: () => t, ajustes: SIN_AJ });
  await f.listo();   // no lanza
  assert.ok(f.canon().canon.ac);
  assert.equal(f.canon().actualsMgr, null);
  assert.match(f.canon().errorMgr, /cubo_mgr roto/);
  assert.equal(f.estado().managerial.listo, false);
  conso.fallarMgr = false; t += 61000;
  await f.listo();   // misma versión, pero reintenta porque había fallado
  assert.equal(f.canon().errorMgr, null);
  assert.equal(f.canon().actualsMgr.rows.length, 2);
});

const mgrConso = MODULES.find((m) => m.slug === 'pnl-managerial');
const mgrDrive = MODULES.find((m) => m.slug === 'pnl-managerial-drive');

test('el P&L Managerial de todos lee la parte contable del consolidador; el respaldo con Drive usa el mismo código y es solo del equipo', () => {
  assert.equal(mgrConso.dir, mgrDrive.dir);
  assert.equal(mgrConso.fuente, 'consolidador');
  // pnl-managerial-breakdown.js (2026-12-07): "Abrir por País / Producto" del panel, en los dos (no toca la fuente)
  // pnl-managerial-oc.js (2026-12-11): la métrica OC del Detalle lee los canónicos con N5 de la serie del Hub del consolidador
  assert.deepEqual(mgrConso.gasExtras, ['pnl-managerial-consolidador.js', 'fx-consolidador.js', 'pnl-managerial-breakdown.js', 'pnl-managerial-oc.js']);
  assert.equal(mgrDrive.fuente, undefined);
  assert.deepEqual(mgrDrive.gasExtras, ['pnl-managerial-breakdown.js'], 'el respaldo no carga el consolidador');
  assert.equal(mgrConso.allowedUsers, undefined, 'abierto a todo el dominio, como antes');
  assert.ok(Array.isArray(mgrDrive.allowedUsers) && mgrDrive.allowedUsers.length > 0, 'el respaldo es solo del equipo');
});

test('módulo real P&L Managerial con fuente consolidador: readAccActualsJSON_ y _accActualsStamp_ salen de la tabla', async () => {
  const f = createPnlFuente({ secrets: {} }, { consolidador: falsoConso(), ajustes: SIN_AJ });
  await f.listo();
  const p = await proyecto(mgrConso, f.canon());
  assert.equal(evalEn(p, '_accActualsStamp_()'), f.canon().modificado);
  assert.equal(evalEn(p, 'readAccActualsJSON_().cols.indexOf("P&L N5")'), 8);
  assert.equal(evalEn(p, 'readAccActualsJSON_().rows.length'), 2);
  const claves = JSON.parse(evalEn(p, "(function(){ var aj = readAccActualsJSON_(); var i = aj.cols.indexOf('P&L N1'); return JSON.stringify(aj.rows.map(function(r){ return r[i]; }).sort()); })()"));
  assert.deepEqual(claves, ['affiliates', 'gross bookings domestic']);
});

test('módulo real P&L Managerial sin el actuals en la fuente: falla con el motivo, no lee Drive', async () => {
  const p = await proyecto(mgrConso, { canon: {}, modificado: 1, actualsMgr: null, errorMgr: 'cubo_mgr roto' });
  assert.throws(() => evalEn(p, 'readAccActualsJSON_()'), /cubo_mgr roto/);
});

test('el respaldo del Managerial NO recibe la fuente del consolidador (sigue leyendo Drive)', async () => {
  const p = await proyecto(mgrDrive, null);
  assert.equal(evalEn(p, 'typeof __owniaPnlCanon_'), 'undefined');
});

// ── series del Hub ─────────────────────────────────────────────────────────────────────────────────────────────────────────
test('listo: además arma las 8 series del Hub y las expone en canon() y en el estado', async () => {
  const f = createPnlFuente({ secrets: {} }, { consolidador: falsoConso(), ajustes: SIN_AJ });
  await f.listo();
  const c = f.canon();
  assert.equal(c.errorHub, null);
  assert.deepEqual(Object.keys(c.hub).sort(), ['bg', 'bl', 'fbtb', 'fc', 'lrr', 'ly', 'rr', 'rrv']);   // el histórico (fy25…) se arma al pedirlo
  assert.equal(c.hub.bl.rows.length, 3);
  assert.equal(f.estado().hub.listo, true);
  assert.equal(f.estado().hub.filas.bl, 3);
  assert.deepEqual(Object.keys(c.canon).sort(), ['ac', 'bg', 'bl', 'fbtb', 'fc', 'lrr', 'ly', 'rr', 'rrv']);   // no se mezcla con los canónicos del Accounting
});

test('si falla solo el cubo del Hub: Accounting y Managerial siguen, el motivo queda a la vista y se reintenta', async () => {
  let t = 0;
  const conso = falsoConso({ fallarHub: true });
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso, now: () => t, ajustes: SIN_AJ });
  await f.listo();   // no lanza
  assert.ok(f.canon().canon.ac);
  assert.ok(f.canon().actualsMgr);
  assert.equal(f.canon().hub, null);
  assert.match(f.canon().errorHub, /cubo_hub roto/);
  assert.equal(f.estado().hub.listo, false);
  conso.fallarHub = false; t += 61000;
  await f.listo();
  assert.equal(f.canon().errorHub, null);
  assert.equal(f.canon().hub.bl.rows.length, 3);
});

const hubConso = MODULES.find((m) => m.slug === 'hub');
const hubDrive = MODULES.find((m) => m.slug === 'hub-drive');

test('el Hub de todos lee las series del consolidador; el respaldo con Drive es el mismo módulo, con la misma capa visual, solo para el equipo', () => {
  assert.equal(hubConso.dir, hubDrive.dir);
  assert.equal(hubConso.fuente, 'consolidador');
  assert.deepEqual(hubConso.gasExtras, ['hub-consolidador.js', 'fx-consolidador.js']);
  assert.equal(hubDrive.fuente, undefined);
  assert.equal(hubDrive.gasExtras, undefined);
  assert.deepEqual(hubDrive.layout, hubConso.layout);
  assert.equal(hubConso.allowedUsers, undefined, 'abierto a todo el dominio, como antes');
  assert.ok(Array.isArray(hubDrive.allowedUsers) && hubDrive.allowedUsers.length > 0, 'el respaldo es solo del equipo');
});

test('módulo real Hub con fuente consolidador: readJson_ devuelve las series de la tabla con el formato de Drive, y _getJsonsLastMod_ sigue la versión', async () => {
  const f = createPnlFuente({ secrets: {} }, { consolidador: falsoConso(), ajustes: SIN_AJ });
  await f.listo();
  const p = await proyecto(hubConso, f.canon());
  assert.equal(evalEn(p, 'typeof __owniaPnlCanon_'), 'function');
  const filas = JSON.parse(evalEn(p, 'JSON.stringify(readJson_(JSON_IDS.baseline).map(function(r){ return [r["lob"], r["canal"], r["p&l n1"], r["p&l n3"], r["p&l n5"], r["p&l managerial view"], r["fecha"], r["monto usd"]]; }))'));
  assert.equal(filas.length, 3);
  const fb = filas.find((r) => r[2] === 'gross bookings domestic');
  assert.equal(fb[6], Date.UTC(2026, 3, 1), 'fecha en ms UTC, como la lee el Hub');
  assert.equal(fb[7], 100);
  assert.ok(filas.some((r) => r[0] === 'b2c'), 'el Hub usa B2C');
  assert.equal(evalEn(p, 'readJson_(JSON_IDS.baseline) === readJson_(JSON_IDS.baseline)'), true, 'se memoriza en _jsonCache_ como el original');
  assert.ok(evalEn(p, '_getJsonsLastMod_()') >= f.canon().modificado);
  // las series se arman con el mismo vocabulario con que el Hub agrupa: buildMap_ corre sobre ellas
  assert.ok(evalEn(p, 'Object.keys(buildMap_(readJson_(JSON_IDS.baseline)).map).length') > 0);
});

test('módulo real Hub sin las series en la fuente: falla con el motivo, no lee Drive', async () => {
  const p = await proyecto(hubConso, { canon: {}, modificado: 1, hub: null, errorHub: 'cubo_hub roto' });
  assert.throws(() => evalEn(p, 'readJson_(JSON_IDS.ly)'), /cubo_hub roto/);
});

test('el respaldo del Hub NO recibe la fuente del consolidador (sigue leyendo Drive)', async () => {
  const p = await proyecto(hubDrive, null);
  assert.equal(evalEn(p, 'typeof __owniaPnlCanon_'), 'undefined');
});

// ── LRR desde Drive (LRR_DESDE_DRIVE_, 2026-11-24): apagado el 2026-11-25, prendido otra vez el 2026-11-30 (el LRR de conso del 30/11 no cuadra) ──
// Almacén mínimo con solo lastrunrate.json: lo demás tiene que seguir saliendo de la tabla.
const LRR_ID = '1Nk56QlEA2hKuWGhfZ1357Eds6DhU8zwC';
function almacenLrr(updatedAt) {
  const j = { meta: { concepto: 'lastrunrate' }, cols: ['LoB', 'Canal', 'Pais', 'Producto', 'P&L N2', 'Fecha', 'Monto USD'],
    rows: [['b2b2c', 'total', 'brasil', 'hotels', 'gross bookings', '2026-11-01', 777]] };
  const entry = { buf: Buffer.from(JSON.stringify(j)), meta: { id: LRR_ID, name: 'lastrunrate.json', mimeType: 'application/json', updatedAt } };
  return { get: (id) => (id === LRR_ID ? entry : null), findByName: () => [], inFolder: () => [], hasFolder: () => false, listMeta: () => [] };
}

test('P&L Accounting: Last RR (lrr) y Run Rate (rrv) salen de la tabla (LRR_DESDE_DRIVE_ = false); con true, el Last RR de lastrunrate.json y el cache sigue también al archivo', async () => {
  const { canon } = buildCanonicals({ cols: COLS, rows: FILAS }, { ajustes: { cols: [], rows: [] } });
  const p = new GasProject(conso, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore: almacenLrr(9999), pnlCanon: () => ({ canon, modificado: 4242 }) });
  assert.equal(evalEn(p, 'LRR_DESDE_DRIVE_'), false);
  assert.equal(evalEn(p, '_readCanonical_(CANONICAL_IDS_.lrr).meta.concepto'), 'lrr');
  assert.equal(evalEn(p, '_readCanonical_(CANONICAL_IDS_.rrv).meta.concepto'), 'rrv');
  assert.equal(evalEn(p, '_canonicalsMaxMod_()'), 4242);
  evalEn(p, 'LRR_DESDE_DRIVE_ = true');
  assert.equal(evalEn(p, '_readCanonical_(CANONICAL_IDS_.lrr).meta.concepto'), 'lastrunrate');
  assert.equal(evalEn(p, '_readCanonical_(CANONICAL_IDS_.lrr).rows[0][6]'), 777);
  assert.equal(evalEn(p, '_readCanonical_(CANONICAL_IDS_.bg).meta.concepto'), 'bg', 'el resto sigue en la tabla');
  assert.equal(evalEn(p, '_canonicalsMaxMod_()'), 9999, 'si cambia lastrunrate.json se renuevan los caches');
});

test('Hub: Last RR (lrr) y Run Rate (rrv) salen de la tabla (LRR_DESDE_DRIVE_ = false); con true, el Last RR de lastrunrate.json', async () => {
  const f = createPnlFuente({ secrets: {} }, { consolidador: falsoConso(), ajustes: SIN_AJ });
  await f.listo();
  const p = new GasProject(hubConso, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore: almacenLrr(9e12), pnlCanon: f.canon });
  assert.equal(evalEn(p, 'LRR_DESDE_DRIVE_'), false);
  assert.equal(evalEn(p, 'readJson_(JSON_IDS.rrvigente).length'), f.canon().hub.rrv.rows.length, 'el Run Rate es la serie rrv');
  assert.notEqual(evalEn(p, 'JSON_IDS.rrvigente'), evalEn(p, 'JSON_IDS.runrate'), 'id propio: no choca con runrate.json');
  assert.ok(evalEn(p, '_getJsonsLastMod_()') < 9e12, 'apagado no sigue a lastrunrate.json');
  evalEn(p, 'LRR_DESDE_DRIVE_ = true');
  const filas = JSON.parse(evalEn(p, 'JSON.stringify(readJson_(JSON_IDS.lastrunrate))'));
  assert.equal(filas.length, 1);
  assert.equal(filas[0]['monto usd'], 777);
  assert.equal(filas[0]['fecha'], Date.UTC(2026, 10, 1));
  assert.ok(evalEn(p, 'readJson_(JSON_IDS.baseline).length') > 0, 'el resto sigue en la tabla');
  assert.equal(evalEn(p, '_getJsonsLastMod_()'), 9e12);
});

test('P&L Accounting (módulo real): "vs Run Rate" compara contra actuals + RR vigente y "vs Last RR" contra actuals + LRR, también con Organic (TC de cada ronda)', async () => {
  const filas = [
    ['ACT', 'FY27', 9, 'Brazil', 'B2B', 'MAY', 'Air', 'Gross Bookings', 100],
    ['ACT', 'FY27', 10, 'Brazil', 'B2B', 'MAY', 'Air', 'Gross Bookings', 110],   // cierre de octubre: no entra en ningún goal
    ['RR', 'FY27', 10, 'Brazil', 'B2B', 'MAY', 'Air', 'Gross Bookings', 130],
    ['RR', 'FY27', 11, 'Brazil', 'B2B', 'MAY', 'Air', 'Gross Bookings', 140],
    ['LRR', 'FY27', 10, 'Brazil', 'B2B', 'MAY', 'Air', 'Gross Bookings', 150],
    ['LRR', 'FY27', 11, 'Brazil', 'B2B', 'MAY', 'Air', 'Gross Bookings', 160],
  ];
  const { canon } = buildCanonicals({ cols: COLS, rows: filas }, { ultimoCerrado: '2026-10-01', ajustes: { cols: [], rows: [] } });
  const tc = (v, meses) => Object.fromEntries(meses.map((m) => ['brasil\u00a7' + m, v]));
  const M = ['2026-09', '2026-10', '2026-11'];
  const fx = { actuals: tc(5, M), budget: tc(5, M), forecast: tc(5, M), lrr: tc(6, M.slice(1)), rr: tc(4, M.slice(1)) };
  const p = await proyecto(conso, { canon, modificado: 1, fx, fxVersion: 1 });
  const gb = (goal, organic) => JSON.parse(evalEn(p, `JSON.stringify(getEPMBaselineGoalData_raw_({ goalSource: '${goal}', organic: ${organic}, lobGroup: 'b2b' }).total.goal.ct['gross bookings']['Total FY27'])`));
  assert.equal(gb('runrate', false), 100 + 130 + 140);
  assert.equal(gb('lastrunrate', false), 100 + 150 + 160);
  // Organic: a TC Budget (5); el RR viene a TC de su ronda (4) y el LRR a TC LRR (6)
  assert.equal(gb('runrate', true), 100 + (130 + 140) * 4 / 5);
  assert.equal(gb('lastrunrate', true), 100 + (150 + 160) * 6 / 5);
});

test('Hub (módulo real): goal Run Rate (rrSource rrv) = reales + RR vigente y Last Run Rate (lrr) = reales + LRR, también con Organic', async () => {
  const { buildHubCanonicals } = require('../server/pnl-consolidador');
  const p0 = new GasProject(hubConso, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore: null, pnlCanon: () => null });
  const corte = evalEn(p0, 'LAST_ACTUALS_YM');   // el Hub toma reales antes de este mes y la serie del goal desde acá
  const [y, m] = corte.split('-').map(Number);
  const ant = m === 1 ? 12 : m - 1;   // mes anterior (calendario, como la columna mes de la tabla)
  const r = (sc, mes, v) => [sc, 'FY27', mes, 'Brazil', 'B2B', 'MAY', 'Air', 'GB NAC', 'Gross Bookings', 'Gross Bookings', v];
  const { canon: hub } = buildHubCanonicals({ version: 1, cols: COLS_HUB, rows: [r('ACT', ant, 100), r('RR', m, 140), r('LRR', m, 160)] },
    { ultimoCerrado: `${y}-${String(m).padStart(2, '0')}-01`, ajustes: SIN_AJ });
  const ym = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}`;
  const meses = [ym(m === 1 ? y - 1 : y, ant), corte];
  const tc = (v) => Object.fromEntries(meses.map((k) => ['brasil\u00a7' + k, v]));
  const fx = { actuals: tc(5), budget: tc(5), forecast: tc(5), lrr: tc(6), rr: tc(4) };
  const p = new GasProject(hubConso, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore: null, pnlCanon: () => ({ canon: {}, hub, modificado: 1, fx, fxVersion: 1 }) });
  const gb = (src, organic) => JSON.parse(evalEn(p, `JSON.stringify(getAllData({ lob: 'b2b', goal: 'runRate', rrSource: '${src}', organic: '${organic}', desde: '2026-04', hasta: '2027-03' })
    .pnl.rows.filter(function (x) { return x.id === 'gb'; })[0].cols[0].runRate)`));
  assert.equal(gb('rrv', ''), 100 + 140);
  assert.equal(gb('lrr', ''), 100 + 160);
  assert.equal(gb('rrv', 'lastRunRate'), 100 + 140 * 4 / 5);   // RR a TC de su ronda → TC Budget
  assert.equal(gb('lrr', 'lastRunRate'), 100 + 160 * 6 / 5);   // LRR a TC LRR → TC Budget
});

test('Hub (módulo real): Baseline Actuals + Last Run Rate (baselineSource lrr) = reales hasta el último cerrado inclusive + LRR después, también con Organic', async () => {
  const { buildHubCanonicals } = require('../server/pnl-consolidador');
  const p0 = new GasProject(hubConso, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore: null, pnlCanon: () => null });
  const corte = evalEn(p0, 'LAST_ACTUALS_YM'), sig = evalEn(p0, 'nextMonth_(LAST_ACTUALS_YM)');
  const m = +corte.slice(5), m2 = +sig.slice(5);
  const r = (sc, mes, v, lob = 'B2B') => [sc, 'FY27', mes, 'Brazil', lob, lob === 'B2B' ? 'MAY' : 'B2C', 'Air', 'GB NAC', 'Gross Bookings', 'Gross Bookings', v];
  // el ACT de conso trae el Run Rate en los meses sin cerrar (200); el LRR también tiene el mes cerrado (999), que no debe entrar
  const { canon: hub } = buildHubCanonicals({ version: 1, cols: COLS_HUB, rows: [r('ACT', m, 100), r('ACT', m2, 200), r('LRR', m, 999), r('LRR', m2, 160), r('ACT', m2, 70, 'B2C')] },
    { ultimoCerrado: `${corte}-01`, ajustes: SIN_AJ });
  const tc = (v) => Object.fromEntries([corte, sig].map((k) => ['brasil\u00a7' + k, v]));
  const fx = { actuals: tc(5), budget: tc(4), forecast: tc(5), lrr: tc(6), rr: tc(5) };
  const p = new GasProject(hubConso, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore: null, pnlCanon: () => ({ canon: {}, hub, modificado: 1, fx, fxVersion: 1 }) });
  const gb = (bl, organic = '', lob = 'b2b') => JSON.parse(evalEn(p, `(function () { var e = getAllData({ lob: '${lob}', goal: 'budget', baselineSource: '${bl}', organic: '${organic}', desde: '2026-04', hasta: '2027-03' }).evo;
    var g = e.metrics.filter(function (x) { return x.id === 'gb'; })[0]; return JSON.stringify(['${corte}', '${sig}'].map(function (ym) { return g.actuals[e.periods.indexOf(ym)]; })); })()`));
  assert.deepEqual(gb('baseline'), [100, 200]);
  assert.deepEqual(gb('lrr'), [100, 160]);
  assert.deepEqual(gb('lrr', 'budget'), [100 * 5 / 4, 160 * 6 / 4]);   // real a TC Actuals, LRR al TC de su ronda
  assert.equal(gb('lrr', '', 'b2c')[1], 70, 'un LoB que el LRR no trae conserva el baseline');
});

test('Hub (módulo real): getSlidesEvo con rrSource lrr trae el Last Run Rate en runRate (Flow Run Rate 99%), también con Organic', async () => {
  const { buildHubCanonicals } = require('../server/pnl-consolidador');
  const p0 = new GasProject(hubConso, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore: null, pnlCanon: () => null });
  const corte = evalEn(p0, 'LAST_ACTUALS_YM');
  const [y, m] = corte.split('-').map(Number);
  const ant = m === 1 ? 12 : m - 1;
  const r = (sc, mes, v) => [sc, 'FY27', mes, 'Brazil', 'B2B', 'MAY', 'Air', 'GB NAC', 'Gross Bookings', 'Gross Bookings', v];
  const { canon: hub } = buildHubCanonicals({ version: 1, cols: COLS_HUB, rows: [r('ACT', ant, 100), r('RR', m, 140), r('LRR', m, 160)] },
    { ultimoCerrado: `${y}-${String(m).padStart(2, '0')}-01`, ajustes: SIN_AJ });
  const ym = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}`;
  const meses = [ym(m === 1 ? y - 1 : y, ant), corte];
  const tc = (v) => Object.fromEntries(meses.map((k) => ['brasil\u00a7' + k, v]));
  const fx = { actuals: tc(5), budget: tc(5), forecast: tc(5), lrr: tc(6), rr: tc(4) };
  const p = new GasProject(hubConso, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore: null, pnlCanon: () => ({ canon: {}, hub, modificado: 1, fx, fxVersion: 1 }) });
  const evo = (extra) => JSON.parse(evalEn(p, `JSON.stringify(getSlidesEvo([Object.assign({ lob: 'b2b', pais: 'all', producto: 'all', canal: 'all' }, ${JSON.stringify(extra)})])[0].evo)`));
  const at = (e, k, mes) => { const g = e.metrics.find((x) => x.id === 'gb'); return g[k][e.periods.indexOf(mes)] || 0; };
  const nom = evo({ rrSource: 'lrr' });
  assert.equal(at(nom, 'runRate', meses[0]), 100, 'antes del corte, los reales');
  assert.equal(at(nom, 'runRate', corte), 160, 'desde el corte, el Last RR');
  assert.equal(at(evo({ rrSource: 'lrr', organic: 'forecast' }), 'runRate', corte), 160 * 6 / 5, 'Organic: LRR a TC Budget');
  assert.notEqual(at(evo({}), 'runRate', corte), 160, 'sin rrSource, runrate.json tal cual (no el Last RR)');
});

// ── OC por país del Detalle (P&L_Managerial/Codigo_oc.js) ───────────────────────────────────────────────────────────────────
test('_ocCompute_: suma solo N5 = Operating Contribution por LOB/país/mes y descarta (contando) los países sin mapear', async () => {
  const mgr = MODULES.find((m) => m.slug === 'pnl-managerial-drive');
  const p = await proyecto(mgr, null);
  const cols = ['LoB', 'Canal', 'Pais', 'Producto', 'P&L N5', 'Fecha', 'Monto USD'];
  const bl = { cols, rows: [
    ['B2B', 'MIN', 'Brasil', 'Hotels', 'Operating Contribution', '2026-04-01', 100],
    ['B2B', 'MIN', 'brasil', 'Flights', 'operating contribution', '2026-04-01', 50],   // misma clave: sin distinguir mayúsculas
    ['B2B', 'MIN', 'Brasil', 'Hotels', 'Gross Profit', '2026-04-01', 999],              // otra N5: no es OC
    ['B2B', 'MAY', 'Uruguay', 'Hotels', 'Operating Contribution', '2026-04-01', 30],   // → Globales
    ['B2B', 'MIN', 'OPS + RG', 'Hotels', 'Operating Contribution', '2026-04-01', 70]   // sin mapear
  ] };
  const logs = [];
  const r = JSON.parse(evalEn(p, `(function(){ var L=[]; Logger.log=function(s){L.push(String(s));};
    var res=_ocCompute_({bl:${JSON.stringify(bl)}}, null, null, null);
    return JSON.stringify({res:res, logs:L}); })()`));
  logs.push(...r.logs);
  const min = r.res.buckets.min.bl, may = r.res.buckets.may.bl;
  const tot = (o) => Object.values(o).reduce((a, x) => a + x, 0);
  const brTot = Object.values(min.Brasil).reduce((a, mm) => a + tot(mm), 0);
  assert.equal(brTot, 150, 'Brasil = 100 + 50 (el Gross Profit no entra)');
  assert.ok(min.Globales === undefined, 'OPS + RG no cae en Globales');
  assert.equal(Object.values(may.Globales).reduce((a, mm) => a + tot(mm), 0), 30, 'Uruguay → Globales');
  assert.equal(r.res.sinMapear['ops + rg'], 70, 'el país descartado se cuenta');
  assert.ok(logs.some((s) => /sin mapear/.test(s) && /ops \+ rg=70/.test(s)), 'y se loguea');
});

// ── Núcleo en memoria y lo que se lee al pedirlo (pedido #397: FY23 a FY27) ───────────────────────────────────────────────────
test('núcleo: los cubos se piden solo con el FY en curso y el LY (del último mes cerrado), sin cargar el histórico', async () => {
  const conso = falsoConso();
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso, ajustes: SIN_AJ });
  await f.listo();
  const pedidos = Object.fromEntries(conso.args.filter(([c]) => c.startsWith('cubo')).map(([c, a]) => [c, a]));
  assert.deepEqual(pedidos.cubo, { years: ['FY27', 'FY26'] });
  assert.deepEqual(pedidos.cubo_hub, { years: ['FY27', 'FY26'] });
  assert.deepEqual(pedidos.cubo_mgr, { years: ['FY27'] });
  assert.equal(f.serie('fy25'), null);   // todavía no se pidió
  assert.equal(f.estado().bajoDemanda.historico.cargado, false);
});

test('núcleo: en abril pasa solo al año nuevo (PNL_ULTIMO_CERRADO = 2027-04-01 → FY28 y FY27)', async () => {
  const conso = falsoConso();
  const f = createPnlFuente({ secrets: { PNL_ULTIMO_CERRADO: '2027-04-01' } }, { consolidador: conso, ajustes: SIN_AJ });
  await f.listo();
  assert.deepEqual(conso.args.find(([c]) => c === 'cubo')[1], { years: ['FY28', 'FY27'] });
  assert.deepEqual(f.anios, { fy: 'FY28', ly: 'FY27' });
});

test('historicoHub: arma fy25 sin producto (una sola lectura aunque lo pidan dos a la vez); un año sin datos va vacío', async () => {
  const conso = falsoConso();
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso, ajustes: SIN_AJ });
  await Promise.all([f.historicoHub(), f.historicoHub()]);
  const pedidosHist = conso.args.filter(([c, a]) => c === 'cubo_hub' && a.sin_producto);
  assert.equal(pedidosHist.length, 1);
  assert.deepEqual(pedidosHist[0][1].years, ['FY25', 'FY24', 'FY23', 'FY22', 'FY21', 'FY20']);
  assert.deepEqual(pedidosHist[0][1].scenarios, ['ACT']);
  const fy25 = f.serie('fy25');
  assert.equal(fy25.rows.length, 1);   // Cars + Hotel juntos: sin producto
  assert.equal(fy25.rows[0][3], 'corporate');
  assert.equal(fy25.rows[0][10], 6);
  assert.equal(fy25.rows[0][9], '2024-04-01');
  assert.deepEqual(f.serie('fy24').rows, []);
  assert.deepEqual(f.estado().bajoDemanda.historico.filas, { fy25: 1 });
});

test('lyAnterior: el ACT del FY25 con las fechas corridas al LY, guardado hasta que cambia la versión', async () => {
  const conso = falsoConso();
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso, ajustes: SIN_AJ });
  const j = await f.lyAnterior('FY25');
  assert.deepEqual(conso.args.filter(([c, a]) => c === 'cubo' && a.years[0] === 'FY25')[0][1], { years: ['FY25'], scenarios: ['ACT'] });
  assert.equal(j.rows.length, 1);
  assert.equal(j.rows[0][5], '2025-04-01');   // abril del FY25 (2024) se muestra como abril del LY (FY26)
  assert.equal(j.meta.anioReal, 'FY25');
  assert.equal(f.canon().lyAnterior('FY25'), j);
  await assert.rejects(() => f.lyAnterior('FY26'), /inválido/);   // el LY ya está en el núcleo
  // versión nueva publicada: lo cargado al pedirlo se descarta
  const g = createPnlFuente({ secrets: {} }, { consolidador: conso, ajustes: SIN_AJ, now: (() => { let t = 0; return () => (t += 61000); })() });
  await g.lyAnterior('FY25');
  conso.version = 3;
  await g.listo();
  assert.equal(g.canon().lyAnterior('FY25'), null);
});

test('historia: guarda las consultas (LRU acotado) y rechaza las que traen demasiadas filas', async () => {
  const conso = falsoConso();
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso, ajustes: SIN_AJ });
  const a = await f.historia({ agrupar: ['year'], filtros: { version: 'AS REPORTED' } });
  const b = await f.historia({ agrupar: ['year'], filtros: { version: 'AS REPORTED' } });
  assert.equal(a, b);
  assert.equal(conso.args.filter(([c]) => c === 'historia').length, 1);
  for (let i = 0; i < 25; i++) await f.historia({ agrupar: ['year'], filtros: { version: 'PPA', i } });
  assert.equal(f.estado().bajoDemanda.consultas.guardadas, 20);
  await assert.rejects(() => f.historia({ agrupar: ['mes'], filas: 60000 }), /filas/);
});

test('P&L Accounting (módulo real): "vs LY-2" pide el FY25 al servidor la primera vez y después compara contra ese año, sin organic', async () => {
  const conso_ = falsoConso();
  const f = createPnlFuente({ secrets: {} }, { consolidador: conso_, ajustes: SIN_AJ });
  await f.listo();
  const p = new GasProject(conso, { gasRoot: config.GAS_ROOT, secrets: {}, log: () => {}, fileStore: null, pnlCanon: f.canon });
  assert.deepEqual(JSON.parse(evalEn(p, 'JSON.stringify(getEPMHistoricoGoals())')), [{ goal: 'lastyear2', anio: 'FY25' }, { goal: 'lastyear3', anio: 'FY24' }]);
  const gb = (goal) => JSON.parse(evalEn(p, `JSON.stringify((getEPMBaselineGoalData_raw_({ goalSource: '${goal}', organic: true, lobGroup: 'b2b' }).total.goal.ct['gross bookings'] || {})['Total FY27'] || 0)`));
  assert.throws(() => gb('lastyear2'), /NECESITA_CONSO:\{"ly":"FY25"\}/);
  await f.cargar({ ly: 'FY25' });
  assert.equal(gb('lastyear2'), 6);    // ACT abril FY25
  assert.equal(gb('lastyear'), 8);     // el LY sigue siendo el FY26
  assert.throws(() => gb('lastyear3'), /NECESITA_CONSO:\{"ly":"FY24"\}/);
  await f.cargar({ ly: 'FY24' });
  assert.equal(gb('lastyear3') || 0, 0);   // la tabla no trae FY24: goal en cero, sin romper
});
