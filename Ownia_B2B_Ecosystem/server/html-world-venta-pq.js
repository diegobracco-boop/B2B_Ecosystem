'use strict';
// Venta de HTML WORLD sobre Parquet (DuckDB): reconstruye el mismo objeto `venta` que hoy sale de html_venta.json ({daily, venta_mtd, venta_mensual,
// daily_agencia, ajustes}; formato de los JSON del tablero de API) desde los hv_*.parquet que escribe Daily_Dashboard/html_world_sync.py --parquet-dir
// (esquema: PARQUET_SCHEMA en ese archivo y HTML_WORLD_DATA.md §10). Suma la dimensión `viaje` ('Nac' | 'Int'), que los JSON no tienen:
//   sin filtro  = las mismas tablas que el JSON (mismas filas, mismo orden, mismos enteros)
//   con filtro  = las mismas tablas con solo las filas de ese viaje. Los diccionarios (`dic`), los maestros de agencias, las metas, el COI de las metas
//                 y los tipos de cambio NO se filtran (las metas no tienen viaje).
// Reconstrucción: GROUP BY las claves del JSON → SUM (los Parquet traen float64 sin redondear) → round_even (mitad al par, como pandas) → sin filas en 0.
// DuckDB devuelve cada tabla ya como un texto JSON de filas ordenadas (to_json(list(...))): pasar ~200 mil filas como objetos a JS es lo lento.
// venta_mtd.oc lo completa el que llama (P&L contable, sin viaje). null si falta algún archivo obligatorio.
const fs = require('fs');
const pq = require('./parquet-store');

const VISTAS = ['gd', 'ri'];
const PERIODOS = ['cy', 'ly'];
const METAS = ['budget', 'runrate', 'forecast'];
const MET = ['orders', 'gb', 'nr', 'fvm'];
const DIMS_MENS = ['pais', 'partner_id', 'producto', 'proveedor', 'destino_reg'];
const DIMS_COI = ['producto', 'partner_id', 'proveedor', 'destino_reg'];
const MAESTRO = ['nombre', 'grupo', 'pais_agencia', 'region', 'kam', 'director', 'conector', 'grupo_codigo', 'grupo_nombre', 'tier', 'franchise', 'provincia', 'ciudad'];
const ARCHIVOS = ['hv_daily', 'hv_metas', 'hv_mtd', 'hv_mensual', 'hv_daily_agencia', 'hv_coi_dia', 'hv_coi_metas', 'hv_fx', 'hv_agencias', 'hv_meta'];
const OBLIGATORIOS = ['hv_daily', 'hv_metas', 'hv_mtd', 'hv_mensual', 'hv_agencias', 'hv_meta'];

const orden = (cols) => cols.map((c) => `${c} ASC NULLS LAST`).join(', ');

let CACHE = new Map();   // `${firma}|${viaje}` → objeto
const CACHE_MAX = 4;

function firma(rutas) {
  return Object.values(rutas).map((p) => { if (!p) return '-'; const st = fs.statSync(p); return `${p}:${st.size}:${st.mtimeMs}`; }).join('|');
}

/**
 * @param fileStore store de archivos (o null con HTML_WORLD_PARQUET_DIR)
 * @param opts { viaje: 'Nac'|'Int'|null, incluirDailyAgencia: bool (default: solo si el pipeline no lo omitió en html_venta.json) }
 */
async function armarVentaPq(fileStore, { viaje = null, incluirDailyAgencia = null } = {}) {
  const vj = viaje === 'Nac' || viaje === 'Int' ? viaje : null;
  const rutas = {};
  for (const a of ARCHIVOS) rutas[a] = pq.rutaParquet(fileStore, a + '.parquet');
  if (OBLIGATORIOS.some((a) => !rutas[a])) return null;
  const key = `${firma(rutas)}|${vj || '*'}|${incluirDailyAgencia}`;
  if (CACHE.has(key)) return CACHE.get(key);

  const F = (a) => `read_parquet(${pq.lit(rutas[a])})`;
  const W = vj ? 'WHERE viaje = $1' : '';
  const P = vj ? [vj] : [];
  // GROUP BY keys → filas [keys..., mets redondeadas a entero], ordenadas por keys, sin las filas con todo en 0
  const agrupar = async (archivo, keys, mets, where = W, params = P) => {
    const ms = mets.map((m) => `CAST(round_even(SUM(${m}), 0) AS BIGINT) AS ${m}`).join(', ');
    const r = await pq.consultar(`SELECT CAST(to_json(list(json_array(${[...keys, ...mets].join(', ')}) ORDER BY ${orden(keys)})) AS VARCHAR) AS j
      FROM (SELECT ${keys.join(', ')}, ${ms} FROM ${F(archivo)} ${where} GROUP BY ${keys.join(', ')}) WHERE NOT (${mets.map((m) => m + ' = 0').join(' AND ')})`, params);
    return r.length && r[0].j ? JSON.parse(r[0].j) : [];
  };
  // filas [vista, (periodo,) resto...] → {vista: {periodo: {cols, rows}}}
  const partir = (rows, cols, conPeriodo, mapRow = (x) => x) => {
    const out = {};
    for (const v of VISTAS) {
      if (!conPeriodo) { out[v] = { cols, rows: [] }; continue; }
      out[v] = {}; for (const p of PERIODOS) out[v][p] = { cols, rows: [] };
    }
    for (const r of rows) {
      if (conPeriodo) { if (out[r[0]] && out[r[0]][r[1]]) out[r[0]][r[1]].rows.push(mapRow(r.slice(2))); }
      else if (out[r[0]]) out[r[0]].rows.push(mapRow(r.slice(1)));
    }
    return out;
  };
  const distintos = async (sql) => (await pq.consultar(sql)).map((o) => o.v);
  const dicDe = async (archivo, dims, where = '') => {
    const dic = {};
    for (const d of dims) dic[d] = await distintos(`SELECT DISTINCT CAST(${d} AS VARCHAR) AS v FROM ${F(archivo)} ${where} ORDER BY 1`);
    return dic;
  };
  const indexar = (cols, dic) => {
    const ix = {}; for (const d of Object.keys(dic)) ix[d] = new Map(dic[d].map((s, i) => [s, i]));
    return (row) => row.map((x, i) => (ix[cols[i]] ? ix[cols[i]].get(String(x)) : x));
  };

  // metadatos de cada JSON (hv_meta: clave → meta en texto JSON)
  const metas = {};
  for (const o of await pq.consultar(`SELECT clave, meta FROM ${F('hv_meta')}`)) metas[o.clave] = o.meta == null ? null : JSON.parse(o.meta);
  const payload = metas._payload || {};
  const omitidoAg = payload.omitido && payload.omitido.daily_agencia;
  const conAg = rutas.hv_daily_agencia && (incluirDailyAgencia === null ? !omitidoAg : !!incluirDailyAgencia);

  // maestro de agencias (sin filtro)
  const maestro = new Map();
  for (const o of await pq.consultar(`SELECT * FROM ${F('hv_agencias')}`)) {
    const a = {}; for (const c of MAESTRO) a[c] = o[c] === undefined ? null : o[c];
    maestro.set(o.partner_id, a);
  }
  const agenciasDe = (ids) => { const out = {}; for (const id of [...ids].sort()) out[id] = maestro.get(id) || null; return out; };

  // daily
  const kDaily = ['fecha', 'pais', 'producto', 'proveedor', 'destino_reg'];
  const daily = {
    meta: metas.daily,
    actuals: partir(await agrupar('hv_daily', ['vista', 'periodo', ...kDaily], MET), [...kDaily, ...MET], true),
    metas: {},
  };
  const filasMetas = await agrupar('hv_metas', ['meta', 'vista', 'fecha', 'pais', 'producto'], MET, '', []);
  for (const g of METAS) {
    daily.metas[g] = {};
    for (const v of VISTAS) daily.metas[g][v] = { cols: ['fecha', 'pais', 'producto', ...MET], rows: filasMetas.filter((r) => r[0] === g && r[1] === v).map((r) => r.slice(2)) };
  }

  // venta_mtd (agencias = los partner_id de la tabla sin filtro, como el JSON)
  const kMtd = ['vista', 'periodo', 'pais', 'partner_id', 'producto', 'proveedor', 'destino_reg'];
  const idsMtd = await distintos(`SELECT DISTINCT partner_id AS v FROM ${F('hv_mtd')}`);
  const venta_mtd = { meta: metas.venta_mtd, agencias: agenciasDe(idsMtd), ventas: { cols: [...kMtd, ...MET], rows: await agrupar('hv_mtd', kMtd, MET) }, oc: null };

  // venta_mensual: dic y agencias sin filtro
  const dicMens = await dicDe('hv_mensual', DIMS_MENS);
  const kMens = ['mes', ...DIMS_MENS];
  const venta_mensual = {
    meta: metas.venta_mensual, dic: dicMens, agencias: agenciasDe(dicMens.partner_id),
    ventas: partir(await agrupar('hv_mensual', ['vista', ...kMens], MET), [...kMens, ...MET], false, indexar([...kMens, ...MET], dicMens)),
  };

  const out = { daily, venta_mtd, venta_mensual };

  if (conAg) {
    const kAg = ['fecha', 'pais', 'producto', 'partner_id', 'proveedor', 'destino_reg'];
    const ids = await distintos(`SELECT DISTINCT partner_id AS v FROM ${F('hv_daily_agencia')}`);
    const nombres = {}; for (const id of [...ids].sort()) nombres[id] = (maestro.get(id) || {}).nombre || id;
    out.daily_agencia = { meta: metas.daily_agencia, agencias: nombres, actuals: partir(await agrupar('hv_daily_agencia', ['vista', 'periodo', ...kAg], MET), [...kAg, ...MET], true) };
  }

  // ajustes (si el pipeline lo armó)
  if (metas.ajustes && rutas.hv_coi_dia) {
    const dicDia = await dicDe('hv_coi_dia', DIMS_COI);
    const kDia = ['fecha', ...DIMS_COI];
    const brasil = "pais = 'Brasil' AND coi <> 0";
    const dicMes = await dicDe('hv_mensual', DIMS_COI, `WHERE ${brasil}`);
    const kMes = ['mes', ...DIMS_COI];
    const coi = {
      dia: { dic: dicDia, actuals: partir(await agrupar('hv_coi_dia', ['vista', 'periodo', ...kDia], ['coi']), [...kDia, 'coi'], true, indexar([...kDia, 'coi'], dicDia)) },
      mes: { dic: dicMes, ventas: partir(await agrupar('hv_mensual', ['vista', ...kMes], ['coi'], `WHERE ${brasil}${vj ? ' AND viaje = $1' : ''}`, P),
        [...kMes, 'coi'], false, indexar([...kMes, 'coi'], dicMes)) },
    };
    let coi_metas = null;
    if (rutas.hv_coi_metas) {
      const filas = await agrupar('hv_coi_metas', ['meta', 'vista', 'fecha', 'producto'], ['coi'], '', []);
      if (filas.length) {
        coi_metas = {};
        for (const g of METAS) {
          coi_metas[g] = {};
          for (const v of VISTAS) coi_metas[g][v] = { cols: ['fecha', 'producto', 'coi'], rows: filas.filter((r) => r[0] === g && r[1] === v).map((r) => r.slice(2)) };
        }
      }
    }
    let fx = null;
    if (rutas.hv_fx) {
      const filas = await pq.consultar(`SELECT escenario, pais, mes, tc FROM ${F('hv_fx')}`);
      if (filas.length) { fx = { actuals: {}, budget: {}, forecast: {} }; for (const o of filas) (fx[o.escenario] = fx[o.escenario] || {})[`${o.pais}§${o.mes}`] = o.tc; }
    }
    out.ajustes = { meta: metas.ajustes, fx, coi, coi_metas };
  }
  if (omitidoAg && !out.daily_agencia) out.omitido = { daily_agencia: omitidoAg };
  out.viaje_disponible = true;
  out.viaje = vj;

  CACHE.set(key, out);
  while (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
  return out;
}

/** ¿Están los hv_* obligatorios y DuckDB disponible? */
function ventaPqDisponible(fileStore) {
  if (!pq.disponible().ok) return false;
  return OBLIGATORIOS.every((a) => pq.rutaParquet(fileStore, a + '.parquet'));
}

module.exports = { armarVentaPq, ventaPqDisponible };
