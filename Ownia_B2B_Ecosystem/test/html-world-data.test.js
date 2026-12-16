'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { htmlWorldApi, idxFiscal } = require('../server/html-world-data');

const COLS = ['LoB', 'Canal', 'Pais', 'Producto', 'P&L N1', 'P&L N2', 'P&L N3', 'P&L N5', 'P&L Managerial View', 'Fecha', 'Monto USD'];
const fila = (pais, fecha, n3, monto, extra = {}) => ['B2B', 'MIN', pais, extra.prod || 'Hotels', extra.n1 || 'x', '', n3, extra.n5 || '', '', fecha, monto];
const ser = (rows) => ({ meta: {}, cols: COLS, rows });

function fuente() {
  const bl = ser([fila('brasil', '2026-04-01', 'gross bookings', 100), fila('brasil', '2026-04-01', 'orders', 10), fila('ecuador', '2026-05-01', 'gross bookings', 5),
    fila('others countries', '2026-05-01', 'gross bookings', 7), fila('rg', '2026-04-01', 'net revenue', -1), fila('brasil', '2026-04-01', 'x', 3, { n5: 'operating contribution' }),
    fila('brasil', '2026-04-01', 'x', 4, { n1: 'affiliates' }), ['B2B', 'MAX', 'brasil', 'Hotels', '', '', 'gross bookings', '', '', '2026-04-01', 999]]);
  const ly = ser([fila('brasil', '2025-04-01', 'gross bookings', 80)]);
  const bg = ser([fila('brasil', '2026-04-01', 'gross bookings', 90)]);
  return { ultimoCerrado: '2026-10-01', lrrHasta: '2026-09-01', listo: async () => {}, estado: () => ({ version: 1, publicadoEn: 'x' }),
    serie: (k) => ({ bl, ly, bg }[k] || null) };
}

test('idxFiscal: abril = 0, marzo = 11, fuera del FY = -1', () => {
  assert.equal(idxFiscal('2026-04-01', 2026), 0);
  assert.equal(idxFiscal('2027-03-01', 2026), 11);
  assert.equal(idxFiscal('2027-04-01', 2026), -1);
  assert.equal(idxFiscal('2025-04-01', 2025), 0);
});

test('P&L HTML: solo canal MIN, Otros = others + ecuador, RG aparte, escenarios y LY', async () => {
  const out = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: fuente() });
  assert.equal(out.markets['Brasil'].gb27[0], 100);       // la fila MAX (999) no entra
  assert.equal(out.markets['Brasil'].ord27[0], 10);
  assert.equal(out.markets['Brasil'].oc27[0], 3);
  assert.equal(out.markets['Brasil'].gb26[0], 80);
  assert.equal(out.markets['Brasil'].gb_bgt[0], 90);
  assert.equal(out.markets['Otros'].gb27[1], 12);
  assert.equal(out.ops.nr27[0], -1);
  assert.equal(out.comisiones['Brasil'].aff27[0], 4);
  assert.equal(out.disponibilidad[1], 'real');
  assert.equal(out.disponibilidad[2], 'sin_datos');
  assert.equal(out.meta.ultimoCerrado, '2026-10-01');
});

// fileStore mínimo con solo html_world.json (sin embudo_b2b.json: la Pestaña 3 deja su faltante propio)
function storeHW(hasta, sha) {
  const t = (cols, rows = []) => ({ cols, rows });
  const json = {
    actualizado: '2026-12-16', hasta,
    agencias: t(['mes', 'pais', 'agency_code', 'gb', 'ordenes', 'nr', 'comision'], [['2026-04', 'Brasil', 'A1', 100, 1, 10, -2]]),
    cartera: t(['agency_code', 'agency_name', 'grupo', 'kam', 'director'], [['A1', 'Uno', 'G1', 'k.uno', 'd.uno']]),
    productos_top: t(['mes', 'pais', 'tipo', 'nombre', 'gb', 'ordenes']),
    cuotas: t(['mes', 'pais', 'cuotas', 'gb', 'ordenes']), medios_pago: t(['mes', 'pais', 'medio', 'gb', 'ordenes']),
  };
  const buf = Buffer.from(JSON.stringify(json));
  return { findByName: (_folder, name) => (name === 'html_world.json' ? [{ buf, meta: { updatedAt: sha, sha256: sha } }] : []) };
}

test('faltantes: html_world.json reemplaza solo los avisos de agencias; los demás (p. ej. medios de pago) quedan', async () => {
  const out = await htmlWorldApi(storeHW('2026-12-15', 'fresco'), new URLSearchParams(), { pnlFuente: fuente() });
  assert.ok(out.faltantes.some((f) => /^Pestaña 3: No está embudo_b2b\.json/.test(f)), 'el aviso de embudo_b2b.json no se borra');
  assert.ok(!out.faltantes.some((f) => /falta el detalle por agencia comisionada|faltan Top 25 de hoteles/.test(f)), 'avisos resueltos por html_world.json');
  assert.ok(out.faltantes.some((f) => /^Agencias, KAMs, Top productos/.test(f)));
  assert.ok(!out.faltantes.some((f) => /atrasado/.test(f)));
  assert.equal(out.disponibilidad[2], 'real'); assert.equal(out.disponibilidad[5], 'real'); assert.equal(out.disponibilidad[6], 'real');
});

test('html_world.json atrasado (hasta < fin del último mes cerrado): pestañas 2, 3, 5 y 6 en parcial + faltante', async () => {
  const out = await htmlWorldApi(storeHW('2026-10-15', 'viejo'), new URLSearchParams(), { pnlFuente: fuente() });   // ultimoCerrado = 2026-10 → fin 2026-10-31
  for (const t of [2, 3, 5, 6]) assert.equal(out.disponibilidad[t], 'parcial', `pestaña ${t}`);
  assert.equal(out.disponibilidad[1], 'real');
  assert.ok(out.faltantes.some((f) => /html_world\.json atrasado \(hasta 2026-10-15/.test(f)));
  const justo = await htmlWorldApi(storeHW('2026-10-31', 'justo'), new URLSearchParams(), { pnlFuente: fuente() });   // llega al fin del mes cerrado: no está atrasado
  assert.equal(justo.disponibilidad[2], 'real');
  assert.ok(!justo.faltantes.some((f) => /atrasado/.test(f)));
});

test('sin consolidador no inventa datos', async () => {
  const out = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: null });
  assert.equal(out.markets, undefined);
  assert.equal(out.disponibilidad[1], 'sin_datos');
});
