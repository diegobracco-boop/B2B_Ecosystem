const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { createApp } = require('../server/index');
const { FIXED_COST } = require('../server/modules');
const { desdeConso, fixedCostApi, FILE_ID } = require('../server/fixed-cost');
const { ingestAllowlist } = require('../server/drive-manifest');
const { indexPage } = require('../server/index-page');

const BASE = '/b2b-ecosystem';
const COLS = ['LoB', 'Canal', 'Pais', 'Producto', 'P&L N1', 'P&L N2', 'P&L N3', 'P&L N5', 'P&L Managerial View', 'Fecha', 'Monto USD'];
const fila = (lob, pais, n1, n3, vista, fecha, v) => [lob, lob === 'b2b' ? 'may' : 'total', pais, 'hotels', n1, n1, n3, 'x', vista, fecha, v];

const SERIES = {
  bl: { cols: COLS, rows: [
    fila('b2b', 'brasil', 'it - personnel/expenses', 'tecnhology and content', 'fixed cost', '2026-10-01', -100),
    fila('b2b', 'brasil', 'it - personnel/expenses', 'tecnhology and content', 'fixed cost', '2026-12-01', -120),   // RR
    fila('b2b2c', 'mexico', 'capitalized it', 'tecnhology and content', 'fixed cost', '2026-10-01', 30),           // resta costo
    fila('b2c', 'brasil', 'it - personnel/expenses', 'tecnhology and content', 'fixed cost', '2026-10-01', -999),  // B2C afuera
    fila('b2b', 'brasil', 'commission', 'net revenue', 'palancas', '2026-10-01', 500),
  ] },
  ly: { cols: COLS, rows: [fila('b2b', 'brasil', 'it - personnel/expenses', 'tecnhology and content', 'fixed cost', '2025-10-01', -80)] },
  bg: { cols: COLS, rows: [fila('b2b', 'brasil', 'it - personnel/expenses', 'tecnhology and content', 'fixed cost', '2026-10-01', -90)] },
};

test('desdeConso: fijos en positivo, act / rr por el último cerrado, sin B2C, NR y FVM aparte', () => {
  const c = desdeConso((k) => SERIES[k], '2026-11-01');
  const val = (s, l, f) => c.fijos.rows.filter((r) => r[0] === s && r[4] === l && r[5] === f).reduce((a, r) => a + r[6], 0);
  assert.equal(val('act', 'it - personnel/expenses', '2026-10-01'), 100);
  assert.equal(val('rr', 'it - personnel/expenses', '2026-12-01'), 120);
  assert.equal(val('act', 'capitalized it', '2026-10-01'), -30);
  assert.equal(val('ly', 'it - personnel/expenses', '2025-10-01'), 80);
  assert.equal(val('bg', 'it - personnel/expenses', '2026-10-01'), 90);
  assert.ok(!c.fijos.rows.some((r) => r[1] === 'b2c'));
  const b = c.base.rows.find((r) => r[0] === 'act' && r[3] === 'brasil');
  assert.deepEqual(b.slice(5), [500, 500, 0, 0]);   // nr, fvm (palancas), gb, oc
  assert.deepEqual(c.lineas.map((x) => x[0]), ['it - personnel/expenses', 'capitalized it']);
});

test('desdeConso: GB, OC y qué líneas quedan debajo del OC; años anteriores como series propias', () => {
  const S2 = { bl: { cols: COLS, rows: [
    [...fila('b2b', 'brasil', 'channels-personnel/expenses', 'sales & marketing', 'fixed cost', '2026-10-01', -40)].map((x, i) => (i === 7 ? 'operating contribution' : x)),
    [...fila('b2b', 'brasil', 'it - personnel/expenses', 'tecnhology and content', 'fixed cost', '2026-10-01', -60)].map((x, i) => (i === 7 ? 'fixed cost' : x)),
    [...fila('b2b', 'brasil', 'gb nac', 'gross bookings', 'gross bookings', '2026-10-01', 1000)].map((x, i) => (i === 7 ? 'gross bookings' : x)),
    [...fila('b2b', 'brasil', 'commission', 'net revenue', 'palancas', '2026-10-01', 200)].map((x, i) => (i === 7 ? 'operating contribution' : x)),
  ] }, fy25: { cols: COLS, rows: [fila('b2b2c', 'mexico', 'it - personnel/expenses', 'tecnhology and content', 'fixed cost', '2024-10-01', -5)] } };
  const c = desdeConso((k) => S2[k], '2026-11-01');
  const L = Object.fromEntries(c.lineas.map(([k, , bajo]) => [k, bajo]));
  assert.equal(L['channels-personnel/expenses'], false);
  assert.equal(L['it - personnel/expenses'], true);
  const b = c.base.rows.find((r) => r[0] === 'act');
  assert.equal(b[7], 1000);           // gb
  assert.equal(b[8], 200 - 40);       // oc: NR + fijos dentro del OC
  assert.ok(c.fijos.rows.some((r) => r[0] === 'fy25' && r[6] === 5));
});

test('fixedCostApi: avisa si falta el Excel y lo lee del almacén cuando está', async () => {
  const fuente = { ultimoCerrado: '2026-11-01', listo: async () => {}, estado: () => ({ version: 'v1', publicadoEn: 'p' }), serie: (k) => SERIES[k] };
  const sin = await fixedCostApi({ get: () => null }, fuente);
  assert.equal(sin.excel, null);
  assert.match(sin.faltantes.join(), /Excel/);
  const buf = Buffer.from(JSON.stringify({ meta: { desde: '2024-04-01', hasta: '2026-11-01' }, cols: ['tipo', 'gasto', 'linea', 'fecha', 'valor'], rows: [['directo', 'Salaries', 'Sourcing', '2026-10-01', 10]] }));
  const con = await fixedCostApi({ get: (id) => (id === FILE_ID ? { buf, meta: { updatedAt: 1, sha256: 'x' } } : null) }, fuente);
  assert.equal(con.excel.rows.length, 1);
  assert.deepEqual(con.faltantes, []);
});

test('el detalle (ownia_only del manifest) se puede subir por /ingest', () => {
  assert.ok(ingestAllowlist([]).files.has(FILE_ID));
});

test('menú: Fixed Cost solo aparece para quien puede entrar', () => {
  const canOpen = (email) => (m) => !m.allowedUsers || m.allowedUsers.includes(email);
  const si = indexPage({ modules: [], basePath: BASE, canOpen: canOpen(FIXED_COST.allowedUsers[0]) });
  const no = indexPage({ modules: [], basePath: BASE, canOpen: canOpen('otra.persona@despegar.com') });
  assert.ok(si.includes(`${BASE}/fixed-cost`));
  assert.ok(!no.includes(`${BASE}/fixed-cost`));
});

function get(server, p, email) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p, headers: email ? { 'x-test-email': email } : {} }, (res) => {
      const ch = []; res.on('data', (c) => ch.push(c)); res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(ch).toString('utf8') }));
    }).on('error', reject);
  });
}

test('ruta: sin acceso → "No tenés acceso a esta sección" y sin datos; con acceso, la página', async () => {
  const app = createApp({ BASE_PATH: BASE, TRUSTED_IDENTITY_HEADER: 'x-test-email', fileStore: null, pnlFuente: null });
  const s = await new Promise((r) => { const x = http.createServer(app.handler).listen(0, '127.0.0.1', () => r(x)); });
  try {
    const no = await get(s, `${BASE}/fixed-cost`, 'otra.persona@despegar.com');
    assert.equal(no.status, 403);
    assert.match(no.text, /No tenés acceso a esta sección/);
    const noData = await get(s, `${BASE}/fixed-cost/data`, 'otra.persona@despegar.com');
    assert.equal(noData.status, 403);
    const si = await get(s, `${BASE}/fixed-cost`, FIXED_COST.allowedUsers[1].toUpperCase());
    assert.equal(si.status, 200);
    assert.match(si.text, /Fixed Cost/);
    const anon = await get(s, `${BASE}/fixed-cost/data`);
    assert.equal(anon.status, 401);
  } finally { s.close(); }
});

test('desdeConso: Sourcing se abre en Air (flights) y Non Air (el resto) por el producto', () => {
  const r = (prod, v) => ['b2b', 'may', 'brasil', prod, 'sourcing', 'sourcing', 'tecnhology and content', 'fixed cost', 'fixed cost', '2026-10-01', v];
  const c = desdeConso((k) => (k === 'bl' ? { cols: COLS, rows: [r('flights', -10), r('hotels', -30), r('packages general', -5)] } : null), '2026-11-01');
  const val = (l) => c.fijos.rows.filter((x) => x[4] === l).reduce((a, x) => a + x[6], 0);
  assert.equal(val('sourcing air'), 10);
  assert.equal(val('sourcing non air'), 35);
  assert.equal(val('sourcing'), 0);
  assert.deepEqual(c.lineas.map((x) => x[0]), ['sourcing air', 'sourcing non air']);
});
