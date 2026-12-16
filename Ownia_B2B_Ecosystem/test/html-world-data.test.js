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

// ---- Organic, base gestión y último mes cerrado (2026-12-16)
const { armarGestion, leerDaily, detectarCierre, crearOrganic } = require('../server/html-world-bases');

function fuenteFx(version, fx) {
  const bl = ser([fila('brasil', '2026-10-01', 'gross bookings', 100), fila('brasil', '2026-10-01', 'orders', 10), fila('others countries', '2026-10-01', 'gross bookings', 50),
    fila('rg', '2026-10-01', 'net revenue', -10)]);
  const ly = ser([fila('brasil', '2025-10-01', 'gross bookings', 80)]);
  const bg = ser([fila('brasil', '2026-10-01', 'gross bookings', 90)]);
  return { ultimoCerrado: '2026-11-01', lrrHasta: '2026-10-01', listo: async () => {}, estado: () => ({ version, publicadoEn: 'x' }),
    serie: (k) => ({ bl, ly, bg }[k] || null), canon: () => ({ fx, errorFx: fx ? null : 'tabla de FX vacía', fxVersion: version }) };
}
const FX = { actuals: { 'brasil§2026-10': 5.5, 'brasil§2025-10': 6 }, budget: { 'brasil§2026-10': 5, 'brasil§2027-10': 99 }, forecast: {}, lrr: {}, rr: {} };

test('organic: USD × TC real / TC Budget por país; órdenes y Budget sin convertir; sin TC = nominal; RG con TC de Brasil; LY a TC Budget del mismo mes fiscal', async () => {
  const out = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: fuenteFx('org1', FX) });
  assert.equal(out.organic.disponible, true);
  assert.match(out.organic.base, /TC Budget FY27/);
  const o = out.organic.markets;
  assert.ok(Math.abs(o.Brasil.gb27[6] - 110) < 1e-9);          // 100 × 5,5 / 5
  assert.equal(o.Brasil.ord27[6], 10);
  assert.equal(o.Brasil.gb_bgt[6], 90);
  assert.ok(Math.abs(o.Brasil.gb26[6] - 96) < 1e-9);           // 80 × 6 / 5 (TC Budget oct-26)
  assert.equal(o.Otros.gb27[6], 50);
  assert.ok(Math.abs(out.organic.ops.nr27[6] + 11) < 1e-9);
  assert.ok(out.organic.sinTc.includes('others countries'));
  assert.equal(out.markets.Brasil.gb27[6], 100);                // el nominal no cambia
});

test('organic sin FX: toggle deshabilitado con motivo en faltantes', async () => {
  const out = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: fuenteFx('org2', null) });
  assert.equal(out.organic.disponible, false);
  assert.ok(out.faltantes.some((f) => /^Toggle Organic deshabilitado: .*tabla de FX vacía/.test(f)));
  assert.equal(crearOrganic({ actuals: {}, budget: {} }), null);
});

const D = (fecha, pais, canal, o, g, n, f) => [fecha, pais, 'Hotels', canal, 'Domestic', o, g, n, f];
const DAILY = {
  meta: { generated_at: '2026-12-16T08:00:00', last_actuals_date: '2026-12-15' },
  b2b_gd: { cols: [], rows: [D('2026-11-03', 'Brasil', 'Agencias afiliadas', 10, 1000, 100, 30), D('2026-11-04', 'Brasil', 'API', 99, 9999, 999, 99),
    D('2026-02-01', 'Mexico', 'Agencias afiliadas', 2, 200, 20, 6), D('2026-12-02', 'Brasil', 'Agencias afiliadas', 1, 50, 5, 1),
    D('2026-11-05', 'Uruguay', 'Agencias afiliadas', 1, 10, 1, 1), D('2026-11-05', 'Paraguay', 'Agencias afiliadas', 1, 5, 1, 1), D('2026-11-05', 'RG', 'Agencias afiliadas', 0, 0, -3, -3)] },
  b2b_gd_ly: { cols: [], rows: [D('2025-11-03', 'Brasil', 'Agencias afiliadas', 8, 800, 80, 20), D('2026-02-01', 'Mexico', 'Agencias afiliadas', 7, 777, 7, 7)] },
  b2b_budget_gd: [{ fecha: '2026-11-01', pais: 'Brasil', parent_channel: 'Agencias afiliadas', orders: 9, gross_bookings: 900, net_revenue: 90, fvm: 25 }],
  b2b_runrate_gd: [{ fecha: '2026-12-01', pais: 'Brasil', parent_channel: 'Agencias afiliadas', orders: 12, gross_bookings: 1200, net_revenue: 120, fvm: 40 },
    { fecha: '2026-12-01', pais: 'Brasil', parent_channel: 'API', orders: 1, gross_bookings: 1, net_revenue: 1, fvm: 1 }],
};
function storeDaily(json, sha) {
  const buf = Buffer.from(JSON.stringify(json));
  return { findByName: (_f, name) => (name === 'daily_b2b_data.json' ? [{ buf, meta: { updatedAt: sha, sha256: sha } }] : []), get: () => null };
}

test('base gestión: Daily b2b_gd solo HTML, FY26 = b2b_gd_ly + b2b_gd, Otros, OPS+RG, oc = FVM, meses abiertos = RR, mes en curso parcial', async () => {
  const out = await htmlWorldApi(storeDaily(DAILY, 'g1'), new URLSearchParams(), { pnlFuente: fuenteFx('g1', FX) });
  const g = out.gestion;
  assert.equal(g.disponible, true);
  const br = g.markets.Brasil;
  assert.deepEqual([br.ord27[7], br.gb27[7], br.nr27[7], br.oc27[7]], [10, 1000, 100, 30]);   // nov-26, sin la fila API
  assert.equal(br.gb26[7], 800);
  assert.equal(br.gb_bgt[7], 900);
  assert.equal(br.gb27[8], 1200);                       // dic-26 abierto (ultimoCerrado nov) → RR del Daily, no el real parcial
  assert.equal(g.markets['México'].gb26[10], 200);      // feb-26 sale de b2b_gd (manda sobre b2b_gd_ly)
  assert.equal(g.markets.Otros.gb27[7], 15);            // Uruguay + Paraguay
  assert.equal(g.ops.oc27[7], -3);
  assert.equal(g.meta.ocLabel, 'FVM (margen)');
  assert.deepEqual(g.meta.parcial, { mes: '2026-12', hasta: '2026-12-15' });
  assert.equal(g.meta.realFueraDeCorte['2026-12'].gb, 50);
  assert.equal(g.meta.fuenteMes[7], 'real'); assert.equal(g.meta.fuenteMes[8], 'rr');
  assert.ok(Math.abs(g.organic.markets.Brasil.gb27[7] - 1000) < 1e-9);   // sin TC nov-26 en el FX de prueba → nominal (queda en faltanTc)
  assert.ok(out.faltantes.some((f) => /^Base gestión: el Daily no trae Budget por fecha de reserva en 11 meses del FY27/.test(f)));
});

test('base gestión sin daily_b2b_data.json: toggle deshabilitado con motivo', async () => {
  const out = await htmlWorldApi(storeDaily(DAILY, 'g2'), new URLSearchParams(), { pnlFuente: fuenteFx('g2', FX) });
  assert.equal(out.gestion.disponible, true);
  const sin = await htmlWorldApi({ findByName: () => [], get: () => null }, new URLSearchParams(), { pnlFuente: fuenteFx('g3', FX) });
  assert.equal(sin.gestion.disponible, false);
  assert.ok(sin.faltantes.some((f) => /^Toggle base gestión deshabilitado: falta daily_b2b_data\.json/.test(f)));
  assert.throws(() => leerDaily({}), /b2b_gd/);
  assert.deepEqual(armarGestion(leerDaily({ b2b_gd: { rows: [] } }), { ultimoCerrado: '2026-11-01' }).markets, {});
});

test('último mes cerrado: máx(secreto, detectado); detecta un mes terminado con ACT ≠ RR solo si los meses abiertos tienen ACT = RR', async () => {
  const gb = (f, v) => fila('brasil', f, 'gross bookings', v);
  const mk = (blNov, blDic, version) => ({ ultimoCerrado: '2026-10-01', lrrHasta: '2026-09-01', listo: async () => {}, estado: () => ({ version, publicadoEn: 'x' }),
    serie: (k) => ({ bl: ser([gb('2026-10-01', 7), gb('2026-11-01', blNov), gb('2026-12-01', blDic)]), rrv: ser([gb('2026-10-01', 5), gb('2026-11-01', 100), gb('2026-12-01', 200)]) }[k] || null) });
  assert.equal(detectarCierre(mk(150, 200), { hoy: '2026-12-16' }).mes, '2026-11-01');
  assert.equal(detectarCierre(mk(100, 200), { hoy: '2026-12-16' }).mes, '2026-10-01');   // nov = RR (sin real): se queda en oct-26 (ACT ≠ RR)
  assert.match(detectarCierre(mk(150, 999), { hoy: '2026-12-16' }).motivo, /no es confiable/);
  const out = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: mk(150, 200, 'cierre1'), hoy: '2026-12-16' });
  assert.equal(out.meta.ultimoCerrado, '2026-11-01');
  assert.match(out.meta.cierre.fuente, /detectado/);
});

test('html_world.json con fvm: OC estimado por agencia desde el OC contable del mes × país, topRutas en el payload, faltantes solo lo que falta', async () => {
  const t = (cols, rows = []) => ({ cols, rows });
  const json = { actualizado: '2026-12-16', hasta: '2026-11-30',
    agencias: t(['mes', 'pais', 'agency_code', 'gb', 'ordenes', 'nr', 'comision', 'kam_mes', 'fvm'], [['2026-04', 'Brasil', 'A1', 100, 1, 10, -2, 'k1', 30], ['2026-04', 'Brasil', 'A2', 50, 1, 5, -1, 'k1', 10]]),
    cartera: t(['agency_code', 'agency_name', 'grupo', 'kam', 'director'], [['A1', 'Uno', 'G1', 'k1', 'd1'], ['A2', 'Dos', 'G2', 'k1', 'd1']]),
    productos_top: t(['mes', 'pais', 'tipo', 'nombre', 'gb', 'ordenes'], [['2026-04', 'Brasil', 'ruta', 'SAO-MIA', 70, 2], ['2026-04', 'Brasil', 'aerolinea', 'LA · LATAM', 70, 2]]),
    cuotas: t(['mes', 'pais', 'cuotas', 'gb', 'ordenes']), medios_pago: t(['mes', 'pais', 'medio', 'gb', 'ordenes']) };
  const buf = Buffer.from(JSON.stringify(json));
  const store = { findByName: (_f, name) => (name === 'html_world.json' ? [{ buf, meta: { updatedAt: 'oc1', sha256: 'oc1' } }] : []), get: () => null };
  const out = await htmlWorldApi(store, new URLSearchParams(), { pnlFuente: fuente() });   // OC contable Brasil abr-26 = 3
  const top = out.agencias.Brasil.top;
  assert.equal(top.find((a) => a.code === 'A1').ocEst27, 2);       // 3 × 30 / 40 = 2,25 → 2
  assert.equal(top.find((a) => a.code === 'A1').fvm27, 30);
  assert.equal(out.topRutas.Brasil.top[0].nombre, 'SAO-MIA');
  assert.equal(out.productosTop.Brasil.aerolinea.top[0].codigo, 'LA');
  assert.ok(!out.faltantes.some((f) => /solo con código IATA|sin la columna fvm|sin el tipo ruta|foto de cartera de hoy/.test(f)));
  assert.ok(out.faltantes.some((f) => /OC por agencia y por KAM: es un estimado/.test(f)));
});
