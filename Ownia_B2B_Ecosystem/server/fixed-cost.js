'use strict';
// "Fixed Cost" (2026-12-18, Diego): costos fijos de B2B y B2B2C. Reemplaza al tablero de Apps Script del menú. Solo para las cuentas de
// FIXED_COST.allowedUsers (modules.js): el resto no ve el botón y la ruta responde "No tenés acceso a esta sección".
//
// Dos fuentes (acá solo se ordenan y agregan; la página, server/fixed-cost-page.js, filtra y dibuja):
//   - Consolidador (pnl-fuente.js, las series del Hub): las líneas con vista gestional "fixed cost" por LoB, canal, país, línea y mes,
//     en cuatro series: act (ACT del FY27 hasta el último mes cerrado), rr (el resto del FY27: Run Rate), bg (Budget FY27) y ly (ACT FY26).
//     De las mismas series salen el NR (N3 net revenue) y el FVM (vista "palancas", igual que el Hub) para el peso de los fijos.
//   - Excel de detalle ("B2B Last 3 Years", hoja "B2B total": tipo de gasto × línea, por mes): fixed_cost_detalle.json en el almacén de la app, SOLO en
//     Ownia (no pasa por Drive ni por git: trae sueldos). Lo sube scripts/fixed-cost-upload.py; el id está en "ownia_only" del manifest.
// Signo: los costos van en positivo (en la tabla vienen negativos); Capitalized IT queda negativo porque resta costo. NR y FVM, como vienen.
const FILE_ID = 'fixed-cost-detalle';
const LOBS = ['b2b', 'b2b2c'];
// bl se parte en act / rr con el último mes cerrado. fy23-fy25: ACT de años anteriores para el mini P&L (pnlFuente.historicoHub, bajo demanda).
const SERIES = { bl: null, ly: 'ly', bg: 'bg', fy25: 'fy25', fy24: 'fy24', fy23: 'fy23' };

// Orden y nombre de las líneas (N1 de la tabla en minúsculas). Una línea nueva que la vista marque como fixed cost aparece igual, al final.
const LINEAS = [
  ['risk', 'Risk'],
  ['operations', 'Operations'],
  ['customer service', 'Customer Service'],
  ['channels-personnel/expenses', 'Channels Personnel Expenses'],
  ['marketing-personnel/expenses', 'Marketing Personnel Expenses'],
  ['loyalty - personnel/expenses', 'Loyalty Program'],
  ['it - personnel/expenses', 'IT Personnel Expenses'],
  ['capitalized it', 'Capitalized IT'],
  ['sourcing air', 'Sourcing Air'],
  ['sourcing non air', 'Sourcing Non Air'],
  ['finance & admin.', 'Finance & Admin'],
  ['general management', 'General Management'],
  ['restructuring charges', 'Restructuring'],
];
// Sourcing se abre en Air / Non Air por el Producto del consolidador (2026-12-20, Diego): flights = Air, el resto (hoteles, paquetes...) = Non Air.
const lineaDe = (n1, producto) => (n1 === 'sourcing' ? (producto === 'flights' ? 'sourcing air' : 'sourcing non air') : n1);
// En el Excel "Fulfilment Center Fees" es lo que la tabla abre en Customer Service + Operations + Risk (conciliado abr-nov 2026),
// y "Sourcing" no viene abierto en Air / Non Air.
const EXCEL_A_CONSO = { 'fulfilment center fees': ['customer service', 'operations', 'risk'], sourcing: ['sourcing air', 'sourcing non air'] };
const PAISES = ['argentina', 'brasil', 'chile', 'colombia', 'ecuador', 'mexico', 'peru', 'others countries', 'rg'];

/** Agrega una serie del Hub ({cols, rows}) en fijos y en NR / FVM. `parte(fecha)` dice a qué serie va cada fila (o null = afuera). */
function agregarSerie(j, parte, fijos, base, ubic) {
  if (!j || !Array.isArray(j.cols) || !Array.isArray(j.rows)) return;
  const ix = Object.fromEntries(j.cols.map((c, i) => [c, i]));
  for (const r of j.rows) {
    const lob = r[ix.LoB];
    if (!LOBS.includes(lob)) continue;
    const fecha = r[ix.Fecha];
    const s = parte(fecha);
    if (!s) continue;
    const v = Number(r[ix['Monto USD']]) || 0;
    if (!v) continue;
    const canal = r[ix.Canal]; const pais = r[ix.Pais];
    const vista = r[ix['P&L Managerial View']];
    const n3 = r[ix['P&L N3']]; const n5 = r[ix['P&L N5']];
    if (vista === 'fixed cost') {
      const n1 = lineaDe(r[ix['P&L N1']], r[ix.Producto]);
      const k = [s, lob, canal, pais, n1, fecha].join('\u0001');
      fijos.set(k, (fijos.get(k) || 0) - v);
      // Debajo del OC: las que la tabla no cuenta en el Operating Contribution (N5 = fixed cost: Technology & Content, G&A)
      const u = ubic.get(n1) || [0, 0]; u[n5 === 'fixed cost' ? 1 : 0] += Math.abs(v); ubic.set(n1, u);
    }
    const nr = n3 === 'net revenue' ? v : 0;
    const fvm = vista === 'palancas' ? v : 0;
    const gb = n3 === 'gross bookings' ? v : 0;
    const oc = n5 === 'operating contribution' ? v : 0;
    if (nr || fvm || gb || oc) {
      const k = [s, lob, canal, pais, fecha].join('\u0001');
      const a = base.get(k) || [0, 0, 0, 0];
      a[0] += nr; a[1] += fvm; a[2] += gb; a[3] += oc;
      base.set(k, a);
    }
  }
}

/** Las filas del consolidador: { cols, rows } de fijos y de NR / FVM, y las líneas que aparecieron. */
function desdeConso(serie, ultimoCerrado) {
  const fijos = new Map(); const base = new Map(); const ubic = new Map();
  for (const [k, nombre] of Object.entries(SERIES)) {
    const j = serie(k);
    const parte = nombre ? () => nombre : (f) => (f <= ultimoCerrado ? 'act' : 'rr');
    agregarSerie(j, parte, fijos, base, ubic);
  }
  const r0 = (x) => Math.round(x * 100) / 100;
  const filasFijos = [...fijos].filter(([, v]) => Math.abs(v) >= 0.5).map(([k, v]) => [...k.split('\u0001'), r0(v)]);
  const filasBase = [...base].map(([k, [nr, fvm, gb, oc]]) => [...k.split('\u0001'), r0(nr), r0(fvm), r0(gb), r0(oc)]);
  const vistas = new Set(filasFijos.map((r) => r[4]));
  const orden = LINEAS.map(([k]) => k);
  const bajoOC = (k) => { const u = ubic.get(k) || [0, 0]; return u[1] > u[0]; };
  const lineas = [...LINEAS.filter(([k]) => vistas.has(k)), ...[...vistas].filter((k) => !orden.includes(k)).sort().map((k) => [k, k])].map(([k, l]) => [k, l, bajoOC(k)]);
  return {
    fijos: { cols: ['serie', 'lob', 'canal', 'pais', 'linea', 'fecha', 'valor'], rows: filasFijos },
    base: { cols: ['serie', 'lob', 'canal', 'pais', 'fecha', 'nr', 'fvm', 'gb', 'oc'], rows: filasBase },
    lineas,
  };
}

/** El Excel de detalle ya convertido (fixed_cost_detalle.json): { meta, cols: [gasto, linea, fecha, valor], rows }. */
function desdeExcel(fileStore) {
  const f = fileStore && fileStore.get ? fileStore.get(FILE_ID) : null;
  if (!f) return { error: 'Todavía no se subió el Excel de detalle (scripts/fixed-cost-upload.py)' };
  let j;
  try { j = JSON.parse(f.buf.toString('utf8')); } catch (e) { return { error: 'fixed_cost_detalle.json no es un JSON válido' }; }
  if (!Array.isArray(j.cols) || !Array.isArray(j.rows)) return { error: 'fixed_cost_detalle.json sin cols / rows' };
  return { meta: { ...(j.meta || {}), subidoEn: new Date(f.meta.updatedAt).toISOString() }, cols: j.cols, rows: j.rows, key: `${f.meta.updatedAt}:${f.meta.sha256 || f.buf.length}` };
}

let CACHE = { key: null, data: null };

/**
 * GET <base>/fixed-cost/data
 * @param {object} fileStore  almacén de la app (el Excel)
 * @param {object} pnlFuente  pnl-fuente.js (o un sustituto con serie / ultimoCerrado / estado / listo)
 */
async function fixedCostApi(fileStore, pnlFuente) {
  const faltantes = [];
  let conso = null; let meta = {};
  if (!pnlFuente) faltantes.push('El consolidador no está configurado en este server');
  else {
    await pnlFuente.listo();
    if (pnlFuente.historicoHub) await pnlFuente.historicoHub();   // fy23-fy25: se leen al pedirlos (sin producto), no viven en el núcleo
    const st = pnlFuente.estado ? pnlFuente.estado() : {};
    meta = { ultimoCerrado: pnlFuente.ultimoCerrado, version: st.version || null, publicadoEn: st.publicadoEn || null, fyActual: 'FY27' };
  }
  const excel = desdeExcel(fileStore);
  if (excel.error) faltantes.push(excel.error);
  const key = `${meta.version}|${meta.publicadoEn}|${meta.ultimoCerrado}|${excel.key || ''}`;
  if (CACHE.key === key && CACHE.data) return CACHE.data;
  if (pnlFuente) {
    conso = desdeConso((k) => pnlFuente.serie(k), meta.ultimoCerrado);
    if (!conso.fijos.rows.length) faltantes.push('El consolidador no trajo líneas de fixed cost');
  }
  const data = {
    meta,
    faltantes,
    paises: PAISES,
    lineas: conso ? conso.lineas : LINEAS.filter(([k]) => k !== 'restructuring charges'),
    excelAConso: EXCEL_A_CONSO,
    fijos: conso ? conso.fijos : { cols: [], rows: [] },
    base: conso ? conso.base : { cols: [], rows: [] },
    excel: excel.error ? null : { meta: excel.meta, cols: excel.cols, rows: excel.rows },
  };
  CACHE = { key, data };
  return data;
}

/** Solo para probar en la PC (scripts/dev-local.js no tiene consolidador): las series bl / ly / bg bajadas de GET /ingest/canon/<serie>
 *  a una carpeta (FIXED_COST_CANON_DIR, fuera del repo). */
function fuenteLocal(dir, ultimoCerrado = process.env.PNL_ULTIMO_CERRADO || '2026-11-01') {
  const fs = require('fs'); const path = require('path');
  const cache = {};
  return {
    ultimoCerrado, listo: async () => {},
    estado: () => ({ version: 'local', publicadoEn: 'local' }),
    serie: (k) => {
      if (cache[k] === undefined) { const p = path.join(dir, `${k}.json`); cache[k] = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; }
      return cache[k];
    },
  };
}

module.exports = { fixedCostApi, desdeConso, desdeExcel, fuenteLocal, FILE_ID, LINEAS, EXCEL_A_CONSO };
