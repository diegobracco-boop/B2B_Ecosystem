'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ps = require('../server/parquet-store');
const { armarVentaPq } = require('../server/html-world-venta-pq');
const { htmlWorldApi } = require('../server/html-world-data');

// Fixtures chicos de los hv_*.parquet (esquema: PARQUET_SCHEMA de Daily_Dashboard/html_world_sync.py) y el objeto `venta` que tienen que dar
// (mismo formato que html_venta.json). Métricas float sin redondear, partidas por viaje: el server suma, redondea mitad al par y saca las filas en 0.
const M = ['orders', 'gb', 'nr', 'fvm'];
const MAE = ['nombre', 'grupo', 'pais_agencia', 'region', 'kam', 'director', 'conector', 'grupo_codigo', 'grupo_nombre', 'tier', 'franchise', 'provincia', 'ciudad'];
const ag = (nombre, kam) => ({ nombre, grupo: null, pais_agencia: null, region: null, kam, director: null, conector: null, grupo_codigo: null, grupo_nombre: null, tier: null, franchise: null, provincia: null, ciudad: null });
const META = { daily: { corte: '2026-12-02' }, venta_mtd: { corte: '2026-12-02' }, venta_mensual: { desde: '2024-01' }, daily_agencia: { cy_desde: '2026-12-01' }, ajustes: { corte: '2026-12-02' }, _payload: { canal: 'HTML' } };
const PQ = {
  hv_daily: [['vista', 'periodo', 'fecha', 'pais', 'producto', 'proveedor', 'destino_reg', 'viaje', ...M], [
    ['gd', 'cy', '2026-12-01', 'Brasil', 'Hotels', 'PAM', 'LATAM', 'Nac', 1, 100.4, 10, 5],
    ['gd', 'cy', '2026-12-01', 'Brasil', 'Hotels', 'PAM', 'LATAM', 'Int', 2, 50.4, 5, 1],
    ['gd', 'cy', '2026-12-02', 'México', 'Flights', 'Sin proveedor', 'Global', 'Int', 1, 0.2, 0, 0],
    ['gd', 'cy', '2026-12-02', 'México', 'Flights', 'Sin proveedor', 'Global', 'Nac', 0, 0.2, 0, 0],
    ['gd', 'ly', '2025-12-01', 'Brasil', 'Hotels', 'PAM', 'LATAM', 'Nac', 0.4, 0.4, 0, 0],   // todo redondea a 0: no va
    ['ri', 'cy', '2026-12-01', 'Brasil', 'Hotels', 'PAM', 'LATAM', 'Int', 2, 2.5, 0, 0]]],     // 2,5 → 2 (mitad al par, como pandas)
  hv_metas: [['meta', 'vista', 'fecha', 'pais', 'producto', ...M], [['budget', 'gd', '2026-12-01', 'Brasil', 'Hotels', 1, 10, 1, 1]]],
  hv_mtd: [['vista', 'periodo', 'pais', 'partner_id', 'producto', 'proveedor', 'destino_reg', 'viaje', ...M], [
    ['gd', 'cy', 'Brasil', 'AG1', 'Hotels', 'PAM', 'LATAM', 'Nac', 1, 100, 10, 5],
    ['gd', 'cy', 'Brasil', 'AG1', 'Hotels', 'PAM', 'LATAM', 'Int', 2, 50, 5, 1],
    ['gd', 'cy', 'Brasil', 'OTRAS|ana', 'Hotels', 'PAM', 'LATAM', 'Int', 1, 20, 2, 1]]],
  hv_mensual: [['vista', 'mes', 'pais', 'partner_id', 'producto', 'proveedor', 'destino_reg', 'viaje', ...M, 'coi'], [
    ['gd', '2026-11', 'Brasil', 'AG1', 'Hotels', 'PAM', 'LATAM', 'Nac', 1, 100, 10, 5, -3],
    ['gd', '2026-11', 'Brasil', 'AG1', 'Hotels', 'PAM', 'LATAM', 'Int', 1, 100, 10, 5, -2],
    ['ri', '2026-11', 'México', 'OTRAS|ana', 'Flights', 'Sin proveedor', 'Global', 'Int', 1, 30, 3, 1, 0]]],
  hv_daily_agencia: [['vista', 'periodo', 'fecha', 'pais', 'producto', 'partner_id', 'proveedor', 'destino_reg', 'viaje', ...M], [
    ['gd', 'cy', '2026-12-01', 'Brasil', 'Hotels', 'AG1', 'PAM', 'LATAM', 'Nac', 1, 100, 10, 5]]],
  hv_coi_dia: [['vista', 'periodo', 'fecha', 'producto', 'partner_id', 'proveedor', 'destino_reg', 'viaje', 'coi'], [
    ['gd', 'cy', '2026-12-01', 'Hotels', 'AG1', 'PAM', 'LATAM', 'Nac', -1.4],
    ['gd', 'cy', '2026-11-01', 'Hotels', '*', 'PAM', 'LATAM', 'Int', -2]]],
  hv_coi_metas: [['meta', 'vista', 'fecha', 'producto', 'coi'], [['budget', 'gd', '2026-12-01', 'Hotels', -7]]],
  hv_fx: [['escenario', 'pais', 'mes', 'tc'], [['actuals', 'brasil', '2026-11', 5.5]]],
  hv_agencias: [['partner_id', ...MAE], [['AG1', 'Uno', ...Array(3).fill(null), 'ana', ...Array(8).fill(null)], ['OTRAS|ana', 'Otras agencias · ana', ...Array(3).fill(null), 'ana', ...Array(8).fill(null)]]],
};
const t = (cols, rows) => ({ cols, rows });
const KD = ['fecha', 'pais', 'producto', 'proveedor', 'destino_reg', ...M];
const KM = ['mes', 'pais', 'partner_id', 'producto', 'proveedor', 'destino_reg', ...M];
const KC = ['fecha', 'producto', 'partner_id', 'proveedor', 'destino_reg', 'coi'];
const KCM = ['mes', 'producto', 'partner_id', 'proveedor', 'destino_reg', 'coi'];
const KA = ['fecha', 'pais', 'producto', 'partner_id', 'proveedor', 'destino_reg', ...M];
const vacio = (cols) => ({ gd: { cy: t(cols, []), ly: t(cols, []) }, ri: { cy: t(cols, []), ly: t(cols, []) } });
const metasVacias = (cols) => ({ budget: { gd: t(cols, []), ri: t(cols, []) }, runrate: { gd: t(cols, []), ri: t(cols, []) }, forecast: { gd: t(cols, []), ri: t(cols, []) } });
function esperado() {
  const actuals = vacio(KD);
  actuals.gd.cy.rows = [['2026-12-01', 'Brasil', 'Hotels', 'PAM', 'LATAM', 3, 151, 15, 6], ['2026-12-02', 'México', 'Flights', 'Sin proveedor', 'Global', 1, 0, 0, 0]];
  actuals.ri.cy.rows = [['2026-12-01', 'Brasil', 'Hotels', 'PAM', 'LATAM', 2, 2, 0, 0]];
  const metas = metasVacias(['fecha', 'pais', 'producto', ...M]);
  metas.budget.gd.rows = [['2026-12-01', 'Brasil', 'Hotels', 1, 10, 1, 1]];
  const agAct = vacio(KA); agAct.gd.cy.rows = [['2026-12-01', 'Brasil', 'Hotels', 'AG1', 'PAM', 'LATAM', 1, 100, 10, 5]];
  const coiDia = vacio(KC); coiDia.gd.cy.rows = [['2026-11-01', 0, 0, 0, 0, -2], ['2026-12-01', 0, 1, 0, 0, -1]];
  const coiMetas = metasVacias(['fecha', 'producto', 'coi']); coiMetas.budget.gd.rows = [['2026-12-01', 'Hotels', -7]];
  return {
    daily: { meta: META.daily, actuals, metas },
    venta_mtd: { meta: META.venta_mtd, agencias: { AG1: ag('Uno', 'ana'), 'OTRAS|ana': ag('Otras agencias · ana', 'ana') },
      ventas: t(['vista', 'periodo', 'pais', 'partner_id', 'producto', 'proveedor', 'destino_reg', ...M],
        [['gd', 'cy', 'Brasil', 'AG1', 'Hotels', 'PAM', 'LATAM', 3, 150, 15, 6], ['gd', 'cy', 'Brasil', 'OTRAS|ana', 'Hotels', 'PAM', 'LATAM', 1, 20, 2, 1]]), oc: null },
    venta_mensual: { meta: META.venta_mensual,
      dic: { pais: ['Brasil', 'México'], partner_id: ['AG1', 'OTRAS|ana'], producto: ['Flights', 'Hotels'], proveedor: ['PAM', 'Sin proveedor'], destino_reg: ['Global', 'LATAM'] },
      agencias: { AG1: ag('Uno', 'ana'), 'OTRAS|ana': ag('Otras agencias · ana', 'ana') },
      ventas: { gd: t(KM, [['2026-11', 0, 0, 1, 0, 1, 2, 200, 20, 10]]), ri: t(KM, [['2026-11', 1, 1, 0, 1, 0, 1, 30, 3, 1]]) } },
    daily_agencia: { meta: META.daily_agencia, agencias: { AG1: 'Uno' }, actuals: agAct },
    ajustes: { meta: META.ajustes, fx: { actuals: { 'brasil§2026-11': 5.5 }, budget: {}, forecast: {} },
      coi: { dia: { dic: { producto: ['Hotels'], partner_id: ['*', 'AG1'], proveedor: ['PAM'], destino_reg: ['LATAM'] }, actuals: coiDia },
        mes: { dic: { producto: ['Hotels'], partner_id: ['AG1'], proveedor: ['PAM'], destino_reg: ['LATAM'] }, ventas: { gd: t(KCM, [['2026-11', 0, 0, 0, 0, -5]]), ri: t(KCM, []) } } },
      coi_metas: coiMetas },
    viaje_disponible: true, viaje: null,
  };
}

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-pq-venta-'));
const P = (n) => path.join(DIR, n).replace(/\\/g, '/');
const val = (v) => (v === null ? 'NULL' : typeof v === 'number' ? `${v}::DOUBLE` : ps.lit(v));
const escribir = (n, cols, rows) => ps.consultar(`COPY (SELECT * FROM (VALUES ${rows.map((r) => '(' + r.map(val).join(',') + ')').join(',')}) t(${cols.join(',')})) TO ${ps.lit(P(n + '.parquet'))} (FORMAT PARQUET)`);
const escribirMeta = (meta) => escribir('hv_meta', ['clave', 'meta'], Object.entries(meta).map(([k, m]) => [k, JSON.stringify(m)]));
test.before(async () => {
  for (const [n, [cols, rows]] of Object.entries(PQ)) await escribir(n, cols, rows);
  await escribirMeta(META);
  process.env.HTML_WORLD_PARQUET_DIR = DIR;
});
test.after(() => { delete process.env.HTML_WORLD_PARQUET_DIR; fs.rmSync(DIR, { recursive: true, force: true }); });

// todas las {cols, rows} de un objeto, con su ruta
const tablas = (o, pre = '') => {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
  if (o.cols && o.rows) return { [pre]: o };
  return Object.assign({}, ...Object.keys(o).map((k) => tablas(o[k], pre ? `${pre}.${k}` : k)));
};
const sumas = (tb) => tb.cols.map((c, i) => ([...M, 'coi'].includes(c) ? tb.rows.reduce((a, r) => a + r[i], 0) : null)).filter((x) => x !== null);

test('Venta Parquet sin filtro = el JSON de referencia (tablas, dic, maestros, metas, ajustes)', async () => {
  assert.deepStrictEqual(await armarVentaPq(null, {}), esperado());
});

test('Venta Parquet con viaje: solo esas filas; dic, maestros, metas, fx y COI de metas sin filtrar; Nac + Int = total', async () => {
  const tot = await armarVentaPq(null, {}), nac = await armarVentaPq(null, { viaje: 'Nac' }), int = await armarVentaPq(null, { viaje: 'Int' });
  assert.strictEqual(nac.viaje, 'Nac');
  assert.deepStrictEqual(nac.daily.actuals.gd.cy.rows, [['2026-12-01', 'Brasil', 'Hotels', 'PAM', 'LATAM', 1, 100, 10, 5]]);
  assert.deepStrictEqual(nac.venta_mtd.ventas.rows, [['gd', 'cy', 'Brasil', 'AG1', 'Hotels', 'PAM', 'LATAM', 1, 100, 10, 5]]);
  for (const k of ['daily.metas', 'ajustes.coi_metas', 'ajustes.fx']) {
    const get = (o) => k.split('.').reduce((a, x) => a[x], o);
    assert.deepStrictEqual(get(nac), get(tot), k);
  }
  assert.deepStrictEqual(nac.venta_mensual.dic, tot.venta_mensual.dic);
  assert.deepStrictEqual(nac.venta_mensual.agencias, tot.venta_mensual.agencias);
  assert.deepStrictEqual(int.venta_mtd.agencias, tot.venta_mtd.agencias);
  const T = tablas(tot), N = tablas(nac), I = tablas(int);
  assert.deepStrictEqual(Object.keys(N), Object.keys(T));
  for (const r of Object.keys(T)) {
    if (/metas/.test(r)) continue;
    const st = sumas(T[r]), sn = sumas(N[r]), si = sumas(I[r]);
    st.forEach((x, i) => assert.ok(Math.abs(x - sn[i] - si[i]) <= T[r].rows.length + 1, `${r}: ${x} vs ${sn[i]} + ${si[i]}`));   // solo redondeo por fila
  }
});

test('Venta Parquet: tablas auxiliares presentes; si el pipeline omitió daily_agencia no va (y va `omitido`); sin archivos → null', async () => {
  const v = await armarVentaPq(null, {});
  assert.ok(v.ajustes.fx && v.ajustes.coi.dia && v.ajustes.coi.mes && v.ajustes.coi_metas && v.daily_agencia && v.venta_mtd.agencias.AG1);
  await escribirMeta({ ...META, _payload: { omitido: { daily_agencia: 'omitido por tamaño' } } });
  try {
    const o = await armarVentaPq(null, {});
    assert.strictEqual(o.daily_agencia, undefined);
    assert.deepStrictEqual(o.omitido, { daily_agencia: 'omitido por tamaño' });
    assert.ok((await armarVentaPq(null, { incluirDailyAgencia: true })).daily_agencia);
  } finally { await escribirMeta(META); }
  process.env.HTML_WORLD_PARQUET_DIR = path.join(DIR, 'vacio');
  try { assert.strictEqual(await armarVentaPq(null, {}), null); } finally { process.env.HTML_WORLD_PARQUET_DIR = DIR; }
});

test('/data: con los hv_*.parquet, `venta` sale de Parquet (viaje_disponible) aunque no haya html_venta.json', async () => {
  const store = { findByName: () => [], get: () => null };
  const out = await htmlWorldApi(store, new URLSearchParams(), { hoy: '2026-12-03' });
  assert.strictEqual(out.venta.viaje_disponible, true);
  assert.strictEqual(out.disponibilidad.venta, 'real');
  assert.deepStrictEqual(out.venta.venta_mensual, esperado().venta_mensual);
});
