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

// Venta (2026-12-17): html_venta.json → `venta` (formato de los JSON del API) + disponibilidad.venta; venta_mtd.oc sale del P&L contable
function ventaJson(corte) {
  const t = (cols, rows = []) => ({ cols, rows });
  const m = ['orders', 'gb', 'nr', 'fvm'];
  return {
    daily: { meta: { corte }, actuals: { gd: { cy: t(['fecha', 'pais', 'producto', 'proveedor', 'destino_reg', ...m], [['2026-12-01', 'Brasil', 'Hotels', 'PAM', 'LATAM', 1, 100, 10, 5]]) } }, metas: {} },
    venta_mtd: { meta: { corte }, agencias: { A1: { nombre: 'Uno' } }, ventas: t(['vista', 'periodo', 'pais', 'partner_id', 'producto', 'proveedor', 'destino_reg', ...m], [['gd', 'cy', 'Brasil', 'A1', 'Hotels', 'PAM', 'LATAM', 1, 100, 10, 5]]), oc: null },
    venta_mensual: { meta: { corte }, dic: {}, agencias: {}, ventas: { gd: t(['mes', 'pais', 'partner_id', 'producto', 'proveedor', 'destino_reg', ...m]) } },
    daily_agencia: null, ajustes: { fx: null, coi: {}, coi_metas: null },
  };
}
const storeVenta = (json, sha = 'v1') => {
  const buf = Buffer.from(JSON.stringify(json));
  return { findByName: (_f, name) => (name === 'html_venta.json' ? [{ buf, meta: { updatedAt: sha, sha256: sha } }] : []), get: () => null };
};

test('Venta: html_venta.json va en `venta`, el OC de venta_mtd sale del P&L contable (canal MIN, nominal, hasta el último cierre) y los avisos dicen lo que falta', async () => {
  const out = await htmlWorldApi(storeVenta(ventaJson('2026-12-16'), 'v1'), new URLSearchParams(), { pnlFuente: fuente(), hoy: '2026-12-17' });
  assert.equal(out.disponibilidad.venta, 'real');
  assert.deepEqual(Object.keys(out.venta).sort(), ['ajustes', 'daily', 'venta_mensual', 'venta_mtd']);   // daily_agencia null no va
  const oc = out.venta.venta_mtd.oc;
  assert.deepEqual(oc.meses.cols, ['mes', 'oc', 'nr', 'gb']);
  assert.equal(oc.ultimo_cierre, '2026-10');                                          // último cerrado 2026-10-01
  assert.deepEqual(oc.meses.rows[0], ['2026-04', 3, -1, 100]);                        // OC Brasil 3, NR (OPS+RG) -1, GB Brasil 100
  assert.equal(oc.meses.rows.length, 7);
  assert.deepEqual(oc.meses_ly.rows[0], ['2025-04', 0, 0, 80]);
  assert.equal(out.venta.venta_mtd.ventas.rows.length, 1);
  assert.ok(out.faltantes.some((f) => /Venta: sin tipos de cambio en html_venta\.json/.test(f)));
  assert.ok(out.faltantes.some((f) => /Venta: html_venta\.json sin daily_agencia/.test(f)));
});

test('Venta: html_venta.json atrasado (corte > 2 días) → parcial + faltante; sin archivo → `venta` ausente y aviso, sin romper', async () => {
  const viejo = await htmlWorldApi(storeVenta(ventaJson('2026-12-10'), 'v2'), new URLSearchParams(), { pnlFuente: fuente(), hoy: '2026-12-17' });
  assert.equal(viejo.disponibilidad.venta, 'parcial');
  assert.ok(viejo.faltantes.some((f) => /html_venta\.json atrasado \(corte 2026-12-10\)/.test(f)));
  const sin = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: fuente() });
  assert.equal(sin.venta, undefined);
  assert.equal(sin.disponibilidad.venta, 'sin_datos');
  assert.ok(sin.faltantes.some((f) => /Venta: falta html_venta\.json/.test(f)));
  const roto = await htmlWorldApi({ findByName: (_f, n) => (n === 'html_venta.json' ? [{ buf: Buffer.from('{no es json'), meta: { updatedAt: 'x', sha256: 'x' } }] : []) },
    new URLSearchParams(), { pnlFuente: fuente() });
  assert.equal(roto.venta, undefined);
  assert.ok(roto.faltantes.some((f) => /^Venta: html_venta\.json — /.test(f)));
  assert.equal(roto.disponibilidad[1], 'real');   // el resto sigue
});

test('Venta: HTML_VENTA_DIR (solo validar en local) lee daily.json / venta_mtd.json / venta_mensual.json con los nombres del API', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hv-'));
  const j = ventaJson('2026-12-16');
  for (const k of ['daily', 'venta_mtd', 'venta_mensual']) fs.writeFileSync(path.join(dir, k + '.json'), JSON.stringify(j[k]));
  process.env.HTML_VENTA_DIR = dir;
  try {
    const out = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: fuente(), hoy: '2026-12-17' });
    assert.equal(out.disponibilidad.venta, 'real');
    assert.equal(out.venta.venta_mtd.ventas.rows[0][3], 'A1');
    assert.ok(!out.venta.daily_agencia);
  } finally { delete process.env.HTML_VENTA_DIR; fs.rmSync(dir, { recursive: true, force: true }); }
});

// Producto (2026-12-17): html_producto.json → `producto` { actual, meses_idx, meses } (formato de producto.json / producto_meses.json / producto_mes_N.json del API) + disponibilidad.producto
function productoJson(corte) {
  const m = ['orders', 'gb', 'nr', 'fvm'];
  const hot = { cols: ['vista', 'periodo', 'pais', 'cadena', 'destino_pais', 'destino_ciudad', 'hotel', 'kam', 'conector', 'tarifa', 'proveedor', 'agencia', ...m], rows: [['gd', 'cy', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 100, 10, 5]] };
  const dic = Object.fromEntries(['pais', 'cadena', 'destino_pais', 'destino_ciudad', 'hotel', 'kam', 'conector', 'tarifa', 'proveedor', 'agencia'].map((k) => [k, ['x']]));
  const archivo = (extra = {}) => ({ meta: { corte, compactado: { tops: { hotel: 400, cadena: 80, ag: 500 } }, ...extra }, dic, hoteles: hot,
    vuelos: { cols: ['vista', 'periodo', 'pais', 'aerolinea', 'aerolinea_nombre', 'ruta', 'origen_ciudad', 'destino_ciudad', 'kam', 'conector', 'tarifa', 'agencia', ...m], rows: [] }, ds: { dic: {}, cols: [], rows: [] } });
  return { actual: archivo(), meses_idx: { meta: { corte, meses: [{ mes: '2026-11', archivo: 'producto_mes_1' }] } }, meses: { producto_mes_1: archivo({ mes: '2026-11' }) } };
}
const storeProducto = (json, sha = 'p1') => {
  const buf = Buffer.from(JSON.stringify(json));
  return { findByName: (_f, name) => (name === 'html_producto.json' ? [{ buf, meta: { updatedAt: sha, sha256: sha } }] : []), get: () => null };
};

test('Producto: html_producto.json va en `producto` (actual, meses_idx, meses) y avisa la compactación', async () => {
  const out = await htmlWorldApi(storeProducto(productoJson('2026-12-16'), 'p1'), new URLSearchParams(), { pnlFuente: fuente(), hoy: '2026-12-17' });
  assert.equal(out.disponibilidad.producto, 'real');
  assert.deepEqual(Object.keys(out.producto).sort(), ['actual', 'meses', 'meses_idx']);
  assert.equal(out.producto.actual.hoteles.rows.length, 1);
  assert.deepEqual(Object.keys(out.producto.meses), ['producto_mes_1']);
  assert.ok(out.faltantes.some((f) => /Producto: rankings compactados por tamaño/.test(f)));
});

test('Producto: atrasado (corte > 2 días) → parcial; sin archivo → `producto` ausente y aviso; archivo roto no rompe el resto', async () => {
  const viejo = await htmlWorldApi(storeProducto(productoJson('2026-12-10'), 'p2'), new URLSearchParams(), { pnlFuente: fuente(), hoy: '2026-12-17' });
  assert.equal(viejo.disponibilidad.producto, 'parcial');
  assert.ok(viejo.faltantes.some((f) => /html_producto\.json atrasado \(corte 2026-12-10\)/.test(f)));
  const sin = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: fuente() });
  assert.equal(sin.producto, undefined);
  assert.equal(sin.disponibilidad.producto, 'sin_datos');
  assert.ok(sin.faltantes.some((f) => /Producto: falta html_producto\.json/.test(f)));
  const roto = await htmlWorldApi({ findByName: (_f, n) => (n === 'html_producto.json' ? [{ buf: Buffer.from('{no es json'), meta: { updatedAt: 'x', sha256: 'x' } }] : []) },
    new URLSearchParams(), { pnlFuente: fuente() });
  assert.equal(roto.producto, undefined);
  assert.ok(roto.faltantes.some((f) => /^Producto: html_producto\.json — /.test(f)));
  assert.equal(roto.disponibilidad[1], 'real');
});

test('Producto: HTML_PRODUCTO_DIR (solo validar en local) lee producto.json / producto_meses.json / producto_mes_N.json con los nombres del API', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hp-'));
  const j = productoJson('2026-12-16');
  fs.writeFileSync(path.join(dir, 'producto.json'), JSON.stringify(j.actual));
  fs.writeFileSync(path.join(dir, 'producto_meses.json'), JSON.stringify(j.meses_idx));
  fs.writeFileSync(path.join(dir, 'producto_mes_1.json'), JSON.stringify(j.meses.producto_mes_1));
  process.env.HTML_PRODUCTO_DIR = dir;
  try {
    const out = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: fuente(), hoy: '2026-12-17' });
    assert.equal(out.disponibilidad.producto, 'real');
    assert.deepEqual(Object.keys(out.producto.meses), ['producto_mes_1']);
    assert.equal(out.producto.meses.producto_mes_1.meta.mes, '2026-11');
    assert.equal(out.producto.meses_idx.meta.meses[0].archivo, 'producto_mes_1');
  } finally { delete process.env.HTML_PRODUCTO_DIR; fs.rmSync(dir, { recursive: true, force: true }); }
});

// Recurrencia (2026-12-17): recurrencia_agencias.json + recurrencia_b2b.json → `recurrencia` { agencias, serie, targets } + disponibilidad.recurrencia
function recAgencias(ultHasta = '2026-12-13', control = { ok: true, diferencias: [] }) {
  const cortes = [
    { id: 'prev', semana_desde: '2026-11-30', semana_hasta: '2026-12-06', foto: '2026-12-07', estado: 'CIERRE', mes_comercial: '2026-12', semana_del_mes: 1, semanas_del_mes: 5, lunes_ventana: ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30'] },
    { id: 'ult', semana_desde: '2026-12-07', semana_hasta: ultHasta, foto: '2026-12-14', estado: 'CIERRE', mes_comercial: '2026-12', semana_del_mes: 2, semanas_del_mes: 5, lunes_ventana: ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'] },
    { id: 'cur', semana_desde: '2026-12-14', semana_hasta: '2026-12-20', foto: '2026-12-17', estado: 'EN_CURSO', mes_comercial: '2026-12', semana_del_mes: 3, semanas_del_mes: 5, lunes_ventana: ['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'] },
  ];
  return { meta: { control }, cortes, semanas: ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'], cols: ['agencia', 'nombre', 'pais', 'kam', 'director', 'm', 'gb'],
    rows: [['AG1', 'Uno', 'Brasil', 'ana.perez', 'Sin director', [7, 7, 11], [0, 10, 10, 10, 10, 5]], ['AG2', 'Dos', 'México', 'SIN KAM', 'Sin director', [7, 3, 1], [0, 0, 5, 5, 0, 0]]] };
}
const recSerie = () => ({ meta: {}, cols: ['semana_desde', 'pais', 'estado', 'mes_comercial', 'roll_frecuentes_vivas'], rows: [['2026-12-07', 'Brasil', 'CIERRE', '2026-12', 5], ['2026-12-14', 'Brasil', 'EN_CURSO', '2026-12', 4]] });
function storeRec(ag, serie) {
  const meta = (s) => ({ updatedAt: s, sha256: s });
  return { findByName: (_f, n) => (n === 'recurrencia_agencias.json' && ag ? [{ buf: Buffer.from(JSON.stringify(ag)), meta: meta('a' + JSON.stringify(ag).length) }]
    : n === 'recurrencia_b2b.json' && serie ? [{ buf: Buffer.from(JSON.stringify(serie)), meta: meta('s1') }] : []), get: () => null };
}

test('Recurrencia: va en `recurrencia` (agencias, serie, targets) y avisa lo que falta (sin Input_OKR → sin target)', async () => {
  const out = await htmlWorldApi(storeRec(recAgencias(), recSerie()), new URLSearchParams(), { pnlFuente: fuente(), hoy: '2026-12-17' });
  assert.equal(out.disponibilidad.recurrencia, 'real');
  assert.equal(out.recurrencia.agencias.rows.length, 2);
  assert.equal(out.recurrencia.serie.rows.length, 2);
  assert.equal(out.recurrencia.targets, null);
  assert.ok(out.faltantes.some((f) => /^Recurrencia: sin target \(Input_OKR\)/.test(f)));
  const atras = await htmlWorldApi(storeRec(recAgencias('2026-12-13'), recSerie()), new URLSearchParams(), { pnlFuente: fuente(), hoy: '2026-12-30' });
  assert.equal(atras.disponibilidad.recurrencia, 'parcial');
  assert.ok(atras.faltantes.some((f) => /recurrencia_agencias\.json atrasado/.test(f)));
  const malo = await htmlWorldApi(storeRec(recAgencias('2026-12-13', { ok: false, diferencias: ['ult Brasil: agencias 1 vs card 2'] }), recSerie()), new URLSearchParams(), { pnlFuente: fuente(), hoy: '2026-12-17' });
  assert.equal(malo.disponibilidad.recurrencia, 'parcial');
  assert.ok(malo.faltantes.some((f) => /no cuadra con recurrencia_b2b\.json/.test(f)));
  const sin = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: fuente() });
  assert.equal(sin.recurrencia, undefined);
  assert.equal(sin.disponibilidad.recurrencia, 'sin_datos');
  assert.ok(sin.faltantes.some((f) => /Recurrencia: falta recurrencia_agencias\.json/.test(f)));
  const roto = await htmlWorldApi({ findByName: (_f, n) => (n === 'recurrencia_agencias.json' ? [{ buf: Buffer.from('{no es json'), meta: { updatedAt: 'x', sha256: 'x' } }] : []) }, new URLSearchParams(), { pnlFuente: fuente() });
  assert.equal(roto.recurrencia, undefined);
  assert.ok(roto.faltantes.some((f) => /^Recurrencia: /.test(f)));
  assert.equal(roto.disponibilidad[1], 'real');
});

test('Recurrencia: HTML_RECURRENCIA_DIR (solo validar en local) lee los dos JSON', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-'));
  fs.writeFileSync(path.join(dir, 'recurrencia_agencias.json'), JSON.stringify(recAgencias()));
  fs.writeFileSync(path.join(dir, 'recurrencia_b2b.json'), JSON.stringify(recSerie()));
  process.env.HTML_RECURRENCIA_DIR = dir;
  try {
    const out = await htmlWorldApi(null, new URLSearchParams(), { pnlFuente: fuente(), hoy: '2026-12-17' });
    assert.equal(out.disponibilidad.recurrencia, 'real');
    assert.equal(out.recurrencia.serie.rows[0][1], 'Brasil');
  } finally { delete process.env.HTML_RECURRENCIA_DIR; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Recurrencia: el target de "No Gestionadas" se reparte por país con suma exacta (mismos pesos que getRecurTargets)', () => {
  const { repartir } = require('../server/html-world-recurrencia');
  const r = repartir(400, '2026-12');
  assert.equal(Object.values(r).reduce((a, b) => a + b, 0), 400);
  assert.ok(r['Brasil'] > r['México'] && r['México'] > r['Chile']);
  assert.deepEqual(repartir(0, '2026-12'), {});
});

test('Recurrencia (motor del tablero): cumple / en riesgo / cayó / se sumó por corte, meta por país y parser de la barra', async () => {
  const { pathToFileURL } = require('url'), path = require('path');
  const core = await import(pathToFileURL(path.join(__dirname, '..', 'html-world', 'src', 'recurrenciaCore.js')).href);
  const ag = recAgencias();
  ag.rows.push(['AG3', 'Tres', 'Brasil', 'ana.perez', 'Sin director', [3, 7, 7], [0, 1, 1, 1, 1, 1]]);   // prev 2/4 → ult 3/4: se sumó
  const eng = core.createRecurrenciaEngine({ agencias: ag, serie: recSerie(), targets: { '2026-12': { Total: 4, Brasil: 3, 'México': 1 } } });
  const v = eng.compute({ ...core.DEFAULT_RSTATE });   // corte ult
  // ult: AG1 7 (3/4 cumple, ya cumplía), AG2 3 (2/4 en riesgo, cayó: prev 3/4), AG3 7 (3/4, se sumó)
  assert.deepEqual([v.tally.cumple, v.tally.riesgo, v.tally.cayo, v.tally.nuevo], [2, 1, 1, 1]);
  assert.equal(v.target, 4); assert.equal(v.cumpl, 0.5);
  assert.equal(v.delta, 2 - 2);   // prev: AG1 3/4 y AG2 3/4 cumplían
  assert.equal(v.byPais.find((r) => r.pais === 'Brasil').cumple, 2);
  assert.equal(v.byPais.find((r) => r.pais === 'Brasil').target, 3);
  const cay = eng.compute({ ...core.DEFAULT_RSTATE, estado: 'cayo' });
  assert.deepEqual(cay.rows.map((r) => r.a.id), ['AG2']);
  const porKam = eng.compute({ ...core.DEFAULT_RSTATE, kam: 'ana.perez' });
  assert.equal(porKam.target, null);   // la meta es por país: con KAM no se compara
  assert.equal(porKam.tally.cumple, 2);
  const p = core.parseRecurrenciaQuery('en riesgo mexico semana en curso por gb', eng, core.DEFAULT_RSTATE);
  assert.deepEqual(p.patch, { corte: 'cur', estado: 'riesgo', orden: 'gb', pais: 'México' });
  assert.equal(core.parseRecurrenciaQuery('kam ana', eng).patch.kam, 'ana.perez');
  assert.equal(eng.patchState({ ...core.DEFAULT_RSTATE, estado: 'cayo' }, { corte: 'prev' }).estado, 'all');
});
