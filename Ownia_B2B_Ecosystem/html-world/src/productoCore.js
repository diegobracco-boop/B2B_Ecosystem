// Motor de la pestaña "Producto" (puerto de b2b-api/js/producto.js del tablero de API, sin DOM). Los 7 productos del canal HTML: Hoteles, Flights,
// Dest. Serv. (tablas del producto.json del API) y Cars, Insurance, Vacation Rentals, Packages General (bloque `otros`, una sola tabla con entidad / grupo).
// Entrada: `producto` de GET /html-world/data = { actual (MTD), meses_idx (producto_meses.json), meses: { producto_mes_N: <mes cerrado> } }. Sin React.
//
// Estado propio (DEFAULT_PSTATE): vista, métrica, mes, mercado, destino, agencias / KAM / director / conector, cadenas, hoteles, excluir
// Independientes, comparación (ly | share), producto elegido y filtros cruzados (por NOMBRE, no por índice: valen para cualquier mes).

export const MS = ['gb', 'nr', 'fvm'];
export const TOP = 10, TOP_MORE = 40;
export const NO_KAM = '__sin', NO_CON = '__sin', NO_DIR = '__sin';
export const METRIC_NAME = { gb: 'Gross Bookings', nr: 'Net Revenue', fvm: 'FVM' };
export const VISTA_NAME = { gd: 'Gestión', ri: 'Reconocimiento' };
export const PROD_NAME = { hotels: 'Hoteles', flights: 'Flights', ds: 'Dest. Serv.', cars: 'Cars', insurance: 'Insurance', rentals: 'Vacation Rentals', packages: 'Packages General' };
export const PROD_IDS = Object.keys(PROD_NAME);
// Productos del bloque `otros`: nombre en la data, y cómo se llaman sus dos dimensiones (entidad = ent, grupo = grp)
export const OTROS = {
  cars: { key: 'Cars', ent: ['Empresas', 'empresa'], grp: ['Modelos', 'modelo'] },
  insurance: { key: 'Insurance', ent: ['Planes', 'plan'], grp: ['Aseguradoras', 'aseguradora'] },
  rentals: { key: 'Vacation Rentals', ent: ['Propiedades', 'propiedad'], grp: ['Tipos de propiedad', 'tipo'] },
  packages: { key: 'Packages General', ent: ['Ítems', 'ítem'], grp: ['Componentes', 'componente'] },
};
// fila de recorte ("Otros hoteles", "Otras ciudades · AR", "Otras rutas"…): se agrupa y va al final, apagada
export const isRest = (s) => /^otr[oa]s?\b/i.test(String(s || '').trim());
// Componentes de Packages General que corresponden a cada producto (grupo del bloque `otros`, normalizado)
export const PKG_GRP = {
  hotels: ['hoteles'], flights: ['vuelos'], cars: ['autos'], insurance: ['asistencia al viajero'], rentals: ['alquileres'],
  ds: ['universal', 'disney', 'excursiones', 'traslados', 'seaworld', 'espectaculos', 'busch gardens', 'tickets'],
};
const PKG_CROSS = { hotels: ['cad', 'dc', 'ho', 'ta', 'pv'], flights: ['air', 'route', 'vdc', 'ta'], ds: ['ti', 'ddc', 'ac', 'pv'], cars: ['ent', 'grp', 'odc'], insurance: ['ent', 'grp', 'odc'], rentals: ['ent', 'grp', 'odc'] };

export const DEFAULT_PSTATE = {
  vista: 'gd', metric: 'gb', pprod: 'hotels', mes: '', ppais: 'all', pdest: 'all',
  ags: [], kam: 'all', dir: 'all', con: 'all', pcads: [], hots: [], exclInd: false, pshare: 'ly',
  org: 'yes',    // Organic (actuals a TC Budget): YES por defecto; NO = USD nominales
  pkg: false,    // sumar a cada producto su parte dentro de Packages General (Hoteles + Hoteles en paquetes, etc.)
  // filtros cruzados (nombre del valor elegido o null): Hoteles → cad, dc, ho · Flights → air, route, vdc · Dest. Serv. → ti, ddc, ac · resto → ent, grp, odc
  cad: null, dc: null, ho: null, air: null, route: null, vdc: null, ti: null, ddc: null, ac: null, ent: null, grp: null, odc: null,
  ta: null, pv: null,   // tipo de tarifa (Hoteles y Flights) y proveedor / gateway (Hoteles y Dest. Serv.)
};
export const CROSS_KEYS = ['cad', 'dc', 'ho', 'air', 'route', 'vdc', 'ti', 'ddc', 'ac', 'ent', 'grp', 'odc', 'ta', 'pv'];

// ---------- utilidades ----------
export const clean = (s) => {
  if (s === null || s === undefined) return null;
  const t = String(s).trim();
  if (!t || /^(#n\/a|n\/a|tbd|null|none|-|—|\?\?)$/i.test(t)) return null;
  return t;
};
export const norm = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const yoyVal = (cy, ly) => (!ly ? null : (cy - ly) / Math.abs(ly));
const tableIx = (T) => { const o = {}; ((T && T.cols) || []).forEach((c, i) => { o[c] = i; }); return o; };

const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const mesLbl = (ym, corto) => (corto ? MES3[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4) : cap(MES[+ym.slice(5, 7) - 1]) + ' ' + ym.slice(0, 4));
export const dm = (iso) => +iso.slice(8, 10) + '/' + +iso.slice(5, 7);
export const dmy = (iso) => dm(iso) + '/' + iso.slice(0, 4);

const PAIS_LBL = { 'Other Countries': 'Otros países', Mexico: 'México', Peru: 'Perú' };
export const paisLabel = (p) => PAIS_LBL[p] || p;
let REGION = null;
export const destName = (c) => {
  if (c === '??') return 'Sin destino';
  if (REGION === null) { try { REGION = new Intl.DisplayNames(['es'], { type: 'region' }); } catch { REGION = false; } }
  if (REGION && c && c.length === 2) { try { return REGION.of(c) || c; } catch { return c; } }
  return c;
};

// ---------- preparación de una tabla producto (producto.json o un mes) ----------
const PREP = new WeakMap();
export function prep(raw) {
  if (PREP.has(raw)) return PREP.get(raw);
  const dic = raw.dic;
  const T = raw.hoteles, ix = tableIx(T), n = T.rows.length;
  const a = {
    vi: new Uint8Array(n), pe: new Uint8Array(n), pa: new Int16Array(n), ca: new Int32Array(n), dp: new Int32Array(n),
    dc: new Int32Array(n), ho: new Int32Array(n), km: new Int32Array(n), cn: new Int32Array(n), ag: new Int32Array(n),
    ta: new Int16Array(n).fill(-1), pv: new Int16Array(n).fill(-1),
  };
  const hasTa = 'tarifa' in ix && !!dic.tarifa, hasPv = 'proveedor' in ix && !!dic.proveedor;
  const hasAg = 'agencia' in ix && !!dic.agencia, hasKam = 'kam' in ix && !!dic.kam, hasCon = 'conector' in ix && !!dic.conector;
  const m = { gb: new Float64Array(n), nr: new Float64Array(n), fvm: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    const r = T.rows[i];
    a.vi[i] = r[ix.vista] === 'gd' ? 0 : 1; a.pe[i] = r[ix.periodo] === 'cy' ? 0 : 1;
    a.pa[i] = r[ix.pais]; a.ca[i] = r[ix.cadena]; a.dp[i] = r[ix.destino_pais]; a.dc[i] = r[ix.destino_ciudad]; a.ho[i] = r[ix.hotel];
    if (hasTa) a.ta[i] = r[ix.tarifa]; if (hasPv) a.pv[i] = r[ix.proveedor];
    a.km[i] = hasKam ? r[ix.kam] : -1; a.cn[i] = hasCon ? r[ix.conector] : -1; a.ag[i] = hasAg ? r[ix.agencia] : -1;
    m.gb[i] = r[ix.gb] || 0; m.nr[i] = r[ix.nr] || 0; m.fvm[i] = r[ix.fvm] || 0;
  }
  const vt = raw.vuelos || { cols: [], rows: [] }, vx = tableIx(vt);
  const vu = vt.rows.map((r) => ({
    v: r[vx.vista], p: r[vx.periodo], pais: r[vx.pais], air: r[vx.aerolinea], airN: r[vx.aerolinea_nombre], ruta: r[vx.ruta],
    o: r[vx.origen_ciudad], d: r[vx.destino_ciudad], kam: 'kam' in vx ? r[vx.kam] : null, con: 'conector' in vx ? r[vx.conector] : null,
    ag: 'agencia' in vx ? r[vx.agencia] : null, ta: 'tarifa' in vx ? clean(r[vx.tarifa]) || 'Sin dato' : null, gb: r[vx.gb] || 0, nr: r[vx.nr] || 0, fvm: r[vx.fvm] || 0,
  }));
  const paises = {};
  dic.pais.forEach((p) => { paises[p] = 1; });
  vu.forEach((r) => { paises[r.pais] = 1; });
  // Dest. Serv. (bloque `ds`, con su propio dic); un producto.json viejo no lo trae
  let ds = null;
  if (raw.ds && raw.ds.rows && raw.ds.dic) {
    const dx = tableIx(raw.ds), dn = raw.ds.rows.length;
    ds = {
      dic: raw.ds.dic, n: dn, hasAg: 'agencia' in dx,
      vi: new Uint8Array(dn), pe: new Uint8Array(dn), pa: new Int16Array(dn), ti: new Int16Array(dn), dp: new Int16Array(dn), dc: new Int32Array(dn),
      ac: new Int32Array(dn), km: new Int32Array(dn), cn: new Int32Array(dn), ag: new Int32Array(dn), pv: new Int16Array(dn).fill(-1),
      hasPv: 'proveedor' in dx && !!raw.ds.dic.proveedor,
      m: { gb: new Float64Array(dn), nr: new Float64Array(dn), fvm: new Float64Array(dn) },
    };
    raw.ds.rows.forEach((r, i) => {
      ds.vi[i] = r[dx.vista] === 'gd' ? 0 : 1; ds.pe[i] = r[dx.periodo] === 'cy' ? 0 : 1;
      ds.pa[i] = r[dx.pais]; ds.ti[i] = r[dx.tipo]; ds.dp[i] = r[dx.destino_pais]; ds.dc[i] = r[dx.destino_ciudad]; ds.ac[i] = r[dx.actividad];
      if (ds.hasPv) ds.pv[i] = r[dx.proveedor];
      ds.km[i] = r[dx.kam]; ds.cn[i] = 'conector' in dx ? r[dx.conector] : -1; ds.ag[i] = 'agencia' in dx ? r[dx.agencia] : -1;
      ds.m.gb[i] = r[dx.gb] || 0; ds.m.nr[i] = r[dx.nr] || 0; ds.m.fvm[i] = r[dx.fvm] || 0;
    });
    raw.ds.dic.pais.forEach((p) => { paises[p] = 1; });
  }
  // Cars / Insurance / Vacation Rentals / Packages General (bloque `otros`, con su propio dic): entidad (ent), grupo (grp), destino ciudad (dc)
  let ot = null;
  if (raw.otros && raw.otros.rows && raw.otros.dic) {
    const ox = tableIx(raw.otros), on = raw.otros.rows.length;
    ot = {
      dic: raw.otros.dic, n: on,
      vi: new Uint8Array(on), pe: new Uint8Array(on), pa: new Int16Array(on), pr: new Int16Array(on), dp: new Int16Array(on), dc: new Int32Array(on),
      en: new Int32Array(on), gr: new Int32Array(on), km: new Int32Array(on), cn: new Int32Array(on), ag: new Int32Array(on),
      m: { gb: new Float64Array(on), nr: new Float64Array(on), fvm: new Float64Array(on) },
    };
    raw.otros.rows.forEach((r, i) => {
      ot.vi[i] = r[ox.vista] === 'gd' ? 0 : 1; ot.pe[i] = r[ox.periodo] === 'cy' ? 0 : 1; ot.pa[i] = r[ox.pais]; ot.pr[i] = r[ox.producto];
      ot.dp[i] = r[ox.destino_pais]; ot.dc[i] = r[ox.destino_ciudad]; ot.en[i] = r[ox.entidad]; ot.gr[i] = r[ox.grupo];
      ot.km[i] = 'kam' in ox ? r[ox.kam] : -1; ot.cn[i] = 'conector' in ox ? r[ox.conector] : -1; ot.ag[i] = 'agencia' in ox ? r[ox.agencia] : -1;
      ot.m.gb[i] = r[ox.gb] || 0; ot.m.nr[i] = r[ox.nr] || 0; ot.m.fvm[i] = r[ox.fvm] || 0;
    });
    raw.otros.dic.pais.forEach((p) => { paises[p] = 1; });
  }
  // países destino (Hoteles + Dest. Serv.) por GB actual (GD); "??" (sin destino) al final
  const dgm = {};
  for (let j = 0; j < n; j++) if (a.vi[j] === 0 && a.pe[j] === 0) { const c0 = dic.destino_pais[a.dp[j]]; dgm[c0] = (dgm[c0] || 0) + m.gb[j]; }
  dic.destino_pais.forEach((c) => { if (!(c in dgm)) dgm[c] = 0; });
  if (ds) {
    ds.dic.destino_pais.forEach((c) => { if (!(c in dgm)) dgm[c] = 0; });
    for (let q = 0; q < ds.n; q++) if (ds.vi[q] === 0 && ds.pe[q] === 0) dgm[ds.dic.destino_pais[ds.dp[q]]] += ds.m.gb[q];
  }
  if (ot) {
    ot.dic.destino_pais.forEach((c) => { if (!(c in dgm)) dgm[c] = 0; });
    for (let q = 0; q < ot.n; q++) if (ot.vi[q] === 0 && ot.pe[q] === 0) dgm[ot.dic.destino_pais[ot.dp[q]]] += ot.m.gb[q];
  }
  const destinos = Object.keys(dgm).map((c) => ({ c, g: c === '??' ? -1 : dgm[c] })).sort((x, y) => y.g - x.g).map((x) => x.c);
  const P = {
    raw, dic, ds, ot, n, a, m, vu, paises: Object.keys(paises).sort(), destinos, indep: dic.cadena.indexOf('Independientes'),
    hasKam, hasCon, hasAg, mes: raw.meta && raw.meta.mes ? raw.meta : null,   // mes cerrado (meta.mes, desde, hasta, ly_desde, ly_hasta) o null = MTD
    idx: {}, opts: null,
  };
  PREP.set(raw, P);
  return P;
}
const idxOf = (P, key, list, name) => {      // índice de un nombre en un dic (Map cacheado); -1 si no está
  if (name === null || name === undefined) return -1;
  const m = P.idx[key] || (P.idx[key] = new Map(list.map((x, i) => [x, i])));
  return m.has(name) ? m.get(name) : -1;
};

// ---------- maestro de agencias / KAM / director / conector ----------
// Sale del motor de Venta (venta_mtd.agencias: KAM, director, conector por agencia). Sin Venta, se arma con los diccionarios de producto.json.
export function buildMaster(ventaEngine, Pmtd) {
  if (ventaEngine) {
    const E = ventaEngine, ag = (E.raw.venta_mtd && E.raw.venta_mtd.agencias) || {}, kamDir = {};
    Object.keys(ag).forEach((p) => { const k = E.kamOf(p); if (!(k in kamDir) || kamDir[k] === NO_DIR) kamDir[k] = E.dirOf(p); });
    return {
      hasDir: !!E.V.hasDir, hasCon: !!E.V.hasCon, agOpts: E.V.agOpts, kams: E.V.kams, dirs: E.V.dirs, cons: E.V.cons, kamDir,
      kamOf: E.kamOf, conOf: E.conOf, dirOf: E.dirOf, kamOfDir: E.kamOfDir, agInfo: E.agInfo,
    };
  }
  const dic = Pmtd ? Pmtd.dic : { kam: [], conector: [], agencia: [] };
  const count = (list, none) => { const t = {}; list.forEach((x) => { const k = clean(x) || none; t[k] = (t[k] || 0) + 1; }); return Object.keys(t).sort((a, b) => a.localeCompare(b, 'es')).map((k) => ({ k, n: t[k] })); };
  return {
    hasDir: false, hasCon: !!(dic.conector && dic.conector.length), kamDir: {},
    agOpts: (dic.agencia || []).filter(Boolean).map((p) => ({ pid: p, nombre: p, sub: '' })),
    kams: count(dic.kam || [], NO_KAM), dirs: [], cons: count(dic.conector || [], NO_CON),
    kamOf: () => NO_KAM, conOf: () => NO_CON, dirOf: () => NO_DIR, kamOfDir: () => false, agInfo: (p) => ({ pid: p, nombre: p }),
  };
}

// ---------- motor ----------
// store = { raw (mes en curso), idx (producto_meses.json), months: { archivo: raw } } (todo llega en /html-world/data)
export function createProductoEngine(store, ventaEngine) {
  const Pmtd = prep(store.raw);
  const M = buildMaster(ventaEngine, Pmtd);
  const MI = store.idx && store.idx.meta && store.idx.meta.meses ? store.idx : null;
  const curYm = Pmtd.raw.meta.corte.slice(0, 7);

  // solo los meses cerrados que realmente llegaron con data
  const mesesCerrados = () => (MI ? MI.meta.meses.filter((x) => x.mes < curYm && store.months[x.archivo]) : []);
  const mesInfo = (ym) => (ym ? mesesCerrados().filter((x) => x.mes === ym)[0] || null : null);
  const monthP = (info) => prep(store.months[info.archivo]);
  // el conector viene vacío en HTML: el filtro solo existe si algún producto trae valores
  const some = (l) => (l || []).some((x) => clean(x));
  const hasCon = some(Pmtd.dic.conector) || (!!Pmtd.ds && some(Pmtd.ds.dic.conector)) || (!!Pmtd.ot && some(Pmtd.ot.dic.conector)) || Pmtd.vu.some((r) => clean(r.con));

  // agencias / KAM / director / conector: mismas reglas que el tablero de API (filtros compartidos con Venta, acá propios del estado de Producto)
  const kamPassS = (S, raw) => S.kam === 'all' || (clean(raw) || NO_KAM) === S.kam;
  const conPassS = (S, raw) => S.con === 'all' || (clean(raw) || NO_CON) === S.con;
  const dirPassKamS = (S, raw) => S.dir === 'all' || !M.hasDir || (M.kamDir[clean(raw) || NO_KAM] || NO_DIR) === S.dir;
  const agPass = (S, pid) => (S.dir === 'all' || !M.hasDir || M.dirOf(pid) === S.dir) && (S.kam === 'all' || M.kamOf(pid) === S.kam) && (S.con === 'all' || M.conOf(pid) === S.con);

  // reductor de filtros: descarta las agencias elegidas que ya no pasan el KAM / director / conector nuevo
  function patchState(cur, patch) {
    const next = Object.assign({}, cur, patch);
    if ('pprod' in patch && patch.pprod !== cur.pprod) CROSS_KEYS.forEach((k) => { if (!(k in patch)) next[k] = null; });   // los cruzados son del producto elegido
    if ('kam' in patch && patch.kam !== 'all' && next.ags.length) next.ags = next.ags.filter((p) => M.kamOf(p) === patch.kam);
    if ('con' in patch && patch.con !== 'all' && next.ags.length) next.ags = next.ags.filter((p) => M.conOf(p) === patch.con);
    if ('dir' in patch && patch.dir !== 'all') {
      if (next.ags.length) next.ags = next.ags.filter((p) => M.dirOf(p) === patch.dir);
      if (next.kam !== 'all' && !M.kamOfDir(next.kam, patch.dir)) next.kam = 'all';
    }
    return next;
  }

  const activeP = (S) => { const i = mesInfo(S.mes); return (i && monthP(i)) || Pmtd; };

  // Organic: el período actual (cy) a TC Budget del mes; el año anterior queda nominal (igual que Venta). Devuelve una copia de P con las métricas ajustadas.
  const fxF = ventaEngine && ventaEngine.hasOrg && ventaEngine.fxBudget ? ventaEngine.fxBudget() : null;
  const hasOrg = !!fxF;
  const ORGP = new WeakMap();
  function orgOf(P) {
    if (!fxF) return P;
    if (ORGP.has(P)) return ORGP.get(P);
    const ym = P.mes ? P.mes.mes : curYm;
    const scale = (m, pe, pa, paises, n) => {
      const out = { gb: new Float64Array(n), nr: new Float64Array(n), fvm: new Float64Array(n) }, memo = {};
      for (let i = 0; i < n; i++) {
        let f = 1;
        if (pe[i] === 0) { const p = paises[pa[i]]; f = p in memo ? memo[p] : (memo[p] = fxF(p, ym)); }
        out.gb[i] = m.gb[i] * f; out.nr[i] = m.nr[i] * f; out.fvm[i] = m.fvm[i] * f;
      }
      return out;
    };
    const fv = {};
    const Q = Object.assign({}, P, {
      m: scale(P.m, P.a.pe, P.a.pa, P.dic.pais, P.n),
      ds: P.ds ? Object.assign({}, P.ds, { m: scale(P.ds.m, P.ds.pe, P.ds.pa, P.ds.dic.pais, P.ds.n) }) : P.ds,
      ot: P.ot ? Object.assign({}, P.ot, { m: scale(P.ot.m, P.ot.pe, P.ot.pa, P.ot.dic.pais, P.ot.n) }) : P.ot,
      vu: P.vu.map((r) => { if (r.p !== 'cy') return r; const k = r.pais; const f = k in fv ? fv[k] : (fv[k] = fxF(k, ym)); return Object.assign({}, r, { gb: r.gb * f, nr: r.nr * f, fvm: r.fvm * f }); }),
    });
    ORGP.set(P, Q);
    return Q;
  }

  // máscaras (Uint8Array sobre un dic) de los filtros de KAM / director, conector, agencia, cadena y hotel; null = sin filtro
  const kamMask = (S, list) => {
    if (!list || (S.kam === 'all' && S.dir === 'all')) return null;
    const o = new Uint8Array(list.length);
    list.forEach((k, j) => { if (kamPassS(S, k) && dirPassKamS(S, k)) o[j] = 1; });
    return o;
  };
  const conMask = (S, list) => {
    if (!list || S.con === 'all') return null;
    const o = new Uint8Array(list.length);
    list.forEach((x, j) => { if (conPassS(S, x)) o[j] = 1; });
    return o;
  };
  const agMask = (S, list) => {
    if (!list || !S.ags.length) return null;
    const sel = {}; S.ags.forEach((p) => { sel[p] = 1; });
    const o = new Uint8Array(list.length);
    list.forEach((p, j) => { if (sel[p]) o[j] = 1; });
    return o;
  };
  const nameMask = (names, list) => {
    if (!names.length) return null;
    const sel = {}; names.forEach((x) => { sel[x] = 1; });
    const o = new Uint8Array(list.length);
    list.forEach((x, j) => { if (sel[x]) o[j] = 1; });
    return o;
  };

  // contexto de cálculo de Hoteles para un estado y un mes
  function hotelsCtx(S, P) {
    const dic = P.dic;
    const c = {
      vi: S.vista === 'gd' ? 0 : 1, pi: S.ppais === 'all' ? -1 : dic.pais.indexOf(S.ppais),
      di: S.pdest === 'all' ? -1 : dic.destino_pais.indexOf(S.pdest),
      km: P.hasKam ? kamMask(S, dic.kam) : null, cn: P.hasCon ? conMask(S, dic.conector) : null, ag: P.hasAg ? agMask(S, dic.agencia) : null,
      hs: nameMask(S.hots, dic.hotel), cs: nameMask(S.pcads, dic.cadena),
      cad: idxOf(P, 'cadena', dic.cadena, S.cad), dc: idxOf(P, 'destino_ciudad', dic.destino_ciudad, S.dc), ho: idxOf(P, 'hotel', dic.hotel, S.ho),
      ta: idxOf(P, 'tarifa', dic.tarifa || [], S.ta), pv: idxOf(P, 'proveedor', dic.proveedor || [], S.pv),
    };
    if (S.pdest !== 'all' && c.di < 0) c.di = -2;   // destino sin hoteles (solo Dest. Serv.): Hoteles queda vacío, no todos
    return c;
  }
  function hPass(P, S, c, i, skip) {
    const a = P.a;
    if (a.vi[i] !== c.vi) return false;
    if (c.pi >= 0 && a.pa[i] !== c.pi) return false;
    if (S.ppais !== 'all' && c.pi < 0) return false;                  // país sin ventas de hoteles
    if (c.di !== -1 && a.dp[i] !== c.di) return false;
    if (c.km && !c.km[a.km[i]]) return false;
    if (c.cn && !c.cn[a.cn[i]]) return false;
    if (c.ag && !c.ag[a.ag[i]]) return false;
    if (c.hs && !c.hs[a.ho[i]]) return false;
    if (c.cs && !c.cs[a.ca[i]]) return false;
    if (skip !== 'cad' && c.cad >= 0 && a.ca[i] !== c.cad) return false;
    if (skip !== 'dc' && c.dc >= 0 && a.dc[i] !== c.dc) return false;
    if (skip !== 'ho' && c.ho >= 0 && a.ho[i] !== c.ho) return false;
    if (skip !== 'ta' && c.ta >= 0 && a.ta[i] !== c.ta) return false;
    if (skip !== 'pv' && c.pv >= 0 && a.pv[i] !== c.pv) return false;
    return true;
  }
  function hRank(P, S, c, dim) {                 // dim: 'ca' | 'dc' | 'ho' | 'ta' | 'pv'
    const a = P.a, Mx = P.m[S.metric], key = a[dim];
    const size = dim === 'ca' ? P.dic.cadena.length : dim === 'dc' ? P.dic.destino_ciudad.length : dim === 'ta' ? (P.dic.tarifa || []).length : dim === 'pv' ? (P.dic.proveedor || []).length : P.dic.hotel.length;
    const skip = dim === 'ca' ? 'cad' : dim;
    const cy = new Float64Array(size), ly = new Float64Array(size), seen = new Uint8Array(size), tot = { cy: 0, ly: 0 };
    const m1 = new Int32Array(size).fill(-1), m2 = new Int32Array(size).fill(-1);
    for (let i = 0; i < P.n; i++) {
      if (!hPass(P, S, c, i, skip)) continue;
      if (a.pe[i] === 0) tot.cy += Mx[i]; else tot.ly += Mx[i];     // denominador del peso: todos los filtros menos el de la propia dimensión (incluye Independientes)
      if (dim === 'ca' && S.exclInd && a.ca[i] === P.indep) continue;
      const k = key[i];
      if (a.pe[i] === 0) cy[k] += Mx[i]; else ly[k] += Mx[i];
      seen[k] = 1;
      if (dim === 'dc') m1[k] = a.dp[i];
      else if (dim === 'ho') { m1[k] = a.ca[i]; m2[k] = a.dc[i]; }
    }
    const list = [];
    for (let k2 = 0; k2 < size; k2++) if (seen[k2] && (cy[k2] || ly[k2])) list.push({ k: k2, cy: cy[k2], ly: ly[k2], m1: m1[k2], m2: m2[k2] });
    list.sort((x, y) => (y.cy - x.cy) || (y.ly - x.ly));
    return { list, tot };
  }
  function hTotals(P, S, c) {
    const Mx = P.m[S.metric], t = { cy: 0, ly: 0 };
    for (let i = 0; i < P.n; i++) {
      if (!hPass(P, S, c, i, '')) continue;
      if (P.a.pe[i] === 0) t.cy += Mx[i]; else t.ly += Mx[i];
    }
    return t;
  }

  // Dest. Serv.: mismas reglas sobre el bloque `ds`
  function dsCtx(S, P) {
    const dic = P.ds.dic;
    const c = { vi: S.vista === 'gd' ? 0 : 1, km: kamMask(S, dic.kam), cn: conMask(S, dic.conector), ag: P.ds.hasAg ? agMask(S, dic.agencia) : null };
    c.pi = S.ppais === 'all' ? -1 : dic.pais.indexOf(S.ppais);
    c.di = S.pdest === 'all' ? -1 : dic.destino_pais.indexOf(S.pdest);
    c.none = (S.ppais !== 'all' && c.pi < 0) || (S.pdest !== 'all' && c.di < 0);   // sin ventas de Dest. Serv. para ese país
    c.pv = idxOf(P, 'ds_prov', dic.proveedor || [], S.pv);
    c.ti = idxOf(P, 'ds_tipo', dic.tipo, S.ti); c.dc = idxOf(P, 'ds_destino', dic.destino_ciudad, S.ddc); c.ac = idxOf(P, 'ds_actividad', dic.actividad, S.ac);
    return c;
  }
  function dPass(P, c, i, skip) {
    const d = P.ds;
    if (c.none || d.vi[i] !== c.vi) return false;
    if (c.pi >= 0 && d.pa[i] !== c.pi) return false;
    if (c.di >= 0 && d.dp[i] !== c.di) return false;
    if (c.km && !c.km[d.km[i]]) return false;
    if (c.cn && !c.cn[d.cn[i]]) return false;
    if (c.ag && !c.ag[d.ag[i]]) return false;
    if (skip !== 'ti' && c.ti >= 0 && d.ti[i] !== c.ti) return false;
    if (skip !== 'dc' && c.dc >= 0 && d.dc[i] !== c.dc) return false;
    if (skip !== 'ac' && c.ac >= 0 && d.ac[i] !== c.ac) return false;
    if (skip !== 'pv' && c.pv >= 0 && d.pv[i] !== c.pv) return false;
    return true;
  }
  function dRank(P, S, c, dim) {                 // dim: 'ti' | 'dc' | 'ac' | 'pv'
    const d = P.ds, Mx = d.m[S.metric], key = d[dim];
    const size = (d.dic[dim === 'ti' ? 'tipo' : dim === 'dc' ? 'destino_ciudad' : dim === 'pv' ? 'proveedor' : 'actividad'] || []).length;
    const cy = new Float64Array(size), ly = new Float64Array(size), seen = new Uint8Array(size), m1 = new Int32Array(size).fill(-1), tot = { cy: 0, ly: 0 };
    for (let i = 0; i < d.n; i++) {
      if (!dPass(P, c, i, dim)) continue;
      if (d.pe[i] === 0) tot.cy += Mx[i]; else tot.ly += Mx[i];
      const k = key[i];
      if (d.pe[i] === 0) cy[k] += Mx[i]; else ly[k] += Mx[i];
      seen[k] = 1;
      if (dim === 'dc') m1[k] = d.dp[i]; else if (dim === 'ac') m1[k] = d.ti[i];
    }
    const list = [];
    for (let k2 = 0; k2 < size; k2++) if (seen[k2] && (cy[k2] || ly[k2])) list.push({ k: k2, cy: cy[k2], ly: ly[k2], m1: m1[k2] });
    list.sort((x, y) => (y.cy - x.cy) || (y.ly - x.ly));
    return { list, tot };
  }
  function dTotals(P, S, c) {
    const d = P.ds, Mx = d.m[S.metric], t = { cy: 0, ly: 0 };
    for (let i = 0; i < d.n; i++) {
      if (!dPass(P, c, i, '')) continue;
      if (d.pe[i] === 0) t.cy += Mx[i]; else t.ly += Mx[i];
    }
    return t;
  }
  // el LY de Dest. Serv. solo vale si tiene una base mínima (en API es de pocos cientos de dólares)
  const dsNoBase = (t) => !t.ly || t.ly < 0.01 * t.cy;

  // Flights
  function vRows(P, S) {
    const dn = S.pdest === 'all' ? null : norm(destName(S.pdest)), agSel = S.ags.length ? Object.fromEntries(S.ags.map((p) => [p, 1])) : null;
    return P.vu.filter((r) => {
      if (r.v !== S.vista || (S.ppais !== 'all' && r.pais !== S.ppais)) return false;
      if (agSel && r.ag !== null && !agSel[r.ag]) return false;
      if (P.hasKam && !(kamPassS(S, r.kam) && dirPassKamS(S, r.kam))) return false;
      if (r.con !== null && !conPassS(S, r.con)) return false;
      return !dn || norm(String(r.d || '').split(',').pop()) === dn;     // destino_ciudad viene como "Ciudad, País"
    });
  }
  const VKEY = { air: (r) => r.air, route: (r) => r.ruta, vdc: (r) => r.d, ta: (r) => r.ta };
  function vRank(rows, S, keyFn, skipKey) {
    const map = {}, m = S.metric, tot = { cy: 0, ly: 0 };
    rows.forEach((r) => {
      for (const k of ['air', 'route', 'vdc', 'ta']) if (k !== skipKey && S[k] !== null && VKEY[k](r) !== S[k]) return;
      const key = keyFn(r), o = map[key] || (map[key] = { k: key, cy: 0, ly: 0, r });
      o[r.p] += r[m]; tot[r.p] += r[m];
    });
    return { list: Object.keys(map).map((k) => map[k]).sort((x, y) => (y.cy - x.cy) || (y.ly - x.ly)), tot };
  }

  // Cars / Insurance / Vacation Rentals / Packages General (bloque `otros`): entidad (en), grupo (gr) y destino ciudad (dc)
  function oCtx(S, P, id) {
    const d = P.ot.dic, pr = idxOf(P, 'ot_producto', d.producto, OTROS[id].key);
    const c = {
      pr, vi: S.vista === 'gd' ? 0 : 1, pi: S.ppais === 'all' ? -1 : d.pais.indexOf(S.ppais), di: S.pdest === 'all' ? -1 : d.destino_pais.indexOf(S.pdest),
      km: kamMask(S, d.kam), cn: conMask(S, d.conector), ag: agMask(S, d.agencia),
      en: idxOf(P, 'ot_entidad', d.entidad, S.ent), gr: idxOf(P, 'ot_grupo', d.grupo, S.grp), dc: idxOf(P, 'ot_destino', d.destino_ciudad, S.odc),
    };
    c.none = pr < 0 || (S.ppais !== 'all' && c.pi < 0) || (S.pdest !== 'all' && c.di < 0);
    return c;
  }
  function oPass(P, c, i, skip) {
    const o = P.ot;
    if (c.none || o.pr[i] !== c.pr || o.vi[i] !== c.vi) return false;
    if (c.pi >= 0 && o.pa[i] !== c.pi) return false;
    if (c.di >= 0 && o.dp[i] !== c.di) return false;
    if (c.km && !c.km[o.km[i]]) return false;
    if (c.cn && !c.cn[o.cn[i]]) return false;
    if (c.ag && !c.ag[o.ag[i]]) return false;
    if (skip !== 'en' && c.en >= 0 && o.en[i] !== c.en) return false;
    if (skip !== 'gr' && c.gr >= 0 && o.gr[i] !== c.gr) return false;
    if (skip !== 'dc' && c.dc >= 0 && o.dc[i] !== c.dc) return false;
    return true;
  }
  function oRank(P, S, c, dim) {                 // dim: 'en' | 'gr' | 'dc'
    const o = P.ot, Mx = o.m[S.metric], key = o[dim];
    const size = o.dic[dim === 'en' ? 'entidad' : dim === 'gr' ? 'grupo' : 'destino_ciudad'].length;
    const cy = new Float64Array(size), ly = new Float64Array(size), seen = new Uint8Array(size), m1 = new Int32Array(size).fill(-1), tot = { cy: 0, ly: 0 };
    for (let i = 0; i < o.n; i++) {
      if (!oPass(P, c, i, dim)) continue;
      if (o.pe[i] === 0) tot.cy += Mx[i]; else tot.ly += Mx[i];
      const k = key[i];
      if (o.pe[i] === 0) cy[k] += Mx[i]; else ly[k] += Mx[i];
      seen[k] = 1;
      if (dim === 'dc') m1[k] = o.dp[i];
    }
    const list = [];
    for (let k2 = 0; k2 < size; k2++) if (seen[k2] && (cy[k2] || ly[k2])) list.push({ k: k2, cy: cy[k2], ly: ly[k2], m1: m1[k2] });
    list.sort((x, y) => (y.cy - x.cy) || (y.ly - x.ly));
    return { list, tot };
  }
  function oTotals(P, S, id) {
    const o = P.ot, c = oCtx(S, P, id), Mx = o.m[S.metric], t = { cy: 0, ly: 0 };
    c.en = -1; c.gr = -1; c.dc = -1;                    // el selector de productos no lleva los filtros cruzados
    for (let i = 0; i < o.n; i++) {
      if (!oPass(P, c, i, '')) continue;
      if (o.pe[i] === 0) t.cy += Mx[i]; else t.ly += Mx[i];
    }
    return t;
  }

  // parte de un producto dentro de Packages General (filas del bloque `otros` con el componente que le corresponde); 0 si hay filtros propios del producto
  function pkgTot(P, S, id) {
    const t = { cy: 0, ly: 0 };
    if (!P.ot || !PKG_GRP[id]) return t;
    if (PKG_CROSS[id].some((k) => S[k] !== null && S[k] !== undefined)) return t;
    if (id === 'hotels' && (S.pcads.length || S.hots.length || S.exclInd)) return t;
    const c = oCtx(S, P, 'packages');
    if (c.none) return t;
    c.en = -1; c.gr = -1; c.dc = -1;
    const o = P.ot, Mx = o.m[S.metric], gm = new Uint8Array(o.dic.grupo.length);
    o.dic.grupo.forEach((g, j) => { if (PKG_GRP[id].includes(norm(g))) gm[j] = 1; });
    for (let i = 0; i < o.n; i++) {
      if (!gm[o.gr[i]] || !oPass(P, c, i, '')) continue;
      if (o.pe[i] === 0) t.cy += Mx[i]; else t.ly += Mx[i];
    }
    return t;
  }

  // los primeros TOP_MORE del ranking más el elegido (aunque no entre); cada item con su peso y el del año anterior
  const pick = (list, activeKey) => {
    const top = list.slice(0, TOP_MORE);
    if (activeKey !== null && activeKey !== undefined && activeKey !== -1 && !top.some((x) => x.k === activeKey)) {
      const it = list.filter((x) => x.k === activeKey)[0];
      if (it) top.push(it);
    }
    return top;
  };
  const share = (it, tot) => { it.sc = tot.cy > 0 ? it.cy / tot.cy : 0; it.sl = tot.ly > 0 ? it.ly / tot.ly : 0; return it; };
  const restName = (s) => String(s || 'Otros').replace(/\s*[·,]\s*.*$/, '');
  // arma una lista de ranking: los items reales y, aparte, un único renglón "Otros" (suma de las filas de recorte, apagado y sin filtro)
  function rankList(spec, list, tot, activeK, labelOf, mk, noLy) {
    const main = [], rest = [];
    list.forEach((x) => (isRest(labelOf(x)) ? rest : main).push(x));
    spec.tot = tot;
    spec.items = pick(main, activeK).map((x) => share(Object.assign(mk(x), { noYoy: noLy }), tot));
    spec.total = main.length;
    spec.rest = null;
    if (rest.length) {
      const cy = rest.reduce((a, x) => a + x.cy, 0), ly = rest.reduce((a, x) => a + x.ly, 0);
      if (cy > 0 || ly > 0) spec.rest = share({ key: '__rest', label: restName(labelOf(rest[0])), cy, ly, rest: true, noYoy: noLy }, tot);
    }
    return spec;
  }
  const cityLbl = (s) => String(s || '').replace(/·\s*([A-Z?]{2})$/, (m, c) => '· ' + destName(c));
  const cityItem = (code, lab) => { const cn = code && code.length === 2 ? destName(code) : null; return { label: cityLbl(lab), sub: cn && lab.indexOf(cn) < 0 && !isRest(lab) ? cn : null }; };

  function compute(S) {
    const info = mesInfo(S.mes);
    let P = Pmtd;
    if (info) P = monthP(info);
    const orgApplied = S.org === 'yes' && hasOrg;
    if (orgApplied) P = orgOf(P);
    const meta = P.raw.meta, mes = P.mes, dic = P.dic;
    const perLbl = mes ? mesLbl(mes.mes, true) : 'MTD';
    const windows = mes
      ? [['cy', 'Mes', dm(mes.desde) + ' al ' + dmy(mes.hasta)], ['ly', 'Mes año anterior', dm(mes.ly_desde) + ' al ' + dmy(mes.ly_hasta)]]
      : [['cy', 'MTD', dm(meta.mtd_desde || meta.corte.slice(0, 7) + '-01') + ' al ' + dmy(meta.corte)], ['ly', 'MTD año anterior', dm(meta.ly_desde) + ' al ' + dmy(meta.ly_hasta)]];
    const view = { P, mes, meta, perLbl, windows, loading: false, lists: [], empty: null, noLy: false, products: [], cross: [], orgApplied, hasOrg, pkgExtra: null };

    // selector: los 7 productos con los filtros globales (sin los cruzados del producto elegido)
    const hc = hotelsCtx(S, P);
    const hc0 = Object.assign({}, hc, { cad: -1, dc: -1, ho: -1, ta: -1, pv: -1 });
    const vr = vRows(P, S), ft = { cy: 0, ly: 0 };
    vr.forEach((r) => { ft[r.p] += r[S.metric]; });
    const tots = { hotels: hTotals(P, S, hc0), flights: ft };
    let dc = null;
    if (P.ds) { dc = dsCtx(S, P); tots.ds = dTotals(P, S, Object.assign({}, dc, { ti: -1, dc: -1, ac: -1, pv: -1 })); }
    Object.keys(OTROS).forEach((id) => { if (P.ot && idxOf(P, 'ot_producto', P.ot.dic.producto, OTROS[id].key) >= 0) tots[id] = oTotals(P, S, id); });
    // "Incluir Packages": a cada producto se le suma su componente dentro de Packages General (mismos filtros de mercado, destino, agencia, KAM…)
    const pkgOf = {};
    if (S.pkg && P.ot) {
      Object.keys(PKG_GRP).forEach((id) => {
        const pk = pkgTot(P, S, id);
        pkgOf[id] = pk;
        if (tots[id]) { tots[id] = { cy: tots[id].cy + pk.cy, ly: tots[id].ly + pk.ly }; }
        else if (pk.cy || pk.ly) tots[id] = pk;
      });
    }
    const has = (id) => !!tots[id];
    const sumCy = PROD_IDS.reduce((a, id) => a + (has(id) && !(S.pkg && id === 'packages') ? tots[id].cy : 0), 0);   // con Packages abierto en sus productos, no se suma dos veces
    view.products = PROD_IDS.map((id, ord) => {
      const t = tots[id] || { cy: 0, ly: 0 };
      return { id, ord, name: PROD_NAME[id], cy: t.cy, ly: t.ly, share: sumCy > 0 ? t.cy / sumCy : 0, noBase: !t.ly || t.ly < 0.01 * t.cy, has: has(id) };
    }).sort((x, y) => (y.cy - x.cy) || (x.ord - y.ord));
    const prod = has(S.pprod) ? S.pprod : 'hotels';
    view.prod = prod;
    const CD = 'Destinos';

    if (prod === 'hotels') {
      const rc = hRank(P, S, hc, 'ca'), rd = hRank(P, S, hc, 'dc'), rh = hRank(P, S, hc, 'ho');
      const L = (id, field, title) => ({ id: prod + '-' + id, field, title });
      view.lists = [
        rankList(L('cad', 'cad', 'Cadenas'), rc.list, rc.tot, hc.cad, (x) => dic.cadena[x.k], (x) => {
          const ind = x.k === P.indep;
          return { key: dic.cadena[x.k], label: dic.cadena[x.k], flag: ind ? 'sin cadena' : null, flagTitle: 'Hoteles sin cadena asignada: no es una cadena real', sub: ind ? 'Hoteles independientes' : null, cy: x.cy, ly: x.ly, active: hc.cad === x.k };
        }, false),
        rankList(L('dc', 'dc', CD), rd.list, rd.tot, hc.dc, (x) => dic.destino_ciudad[x.k], (x) => {
          const lab = dic.destino_ciudad[x.k];
          return Object.assign({ key: lab, cy: x.cy, ly: x.ly, active: hc.dc === x.k }, cityItem(dic.destino_pais[x.m1], lab));
        }, false),
        rankList(L('ho', 'ho', 'Hoteles'), rh.list, rh.tot, hc.ho, (x) => dic.hotel[x.k], (x) => ({
          key: dic.hotel[x.k], label: dic.hotel[x.k], sub: [x.m1 >= 0 ? dic.cadena[x.m1] : null, x.m2 >= 0 ? dic.destino_ciudad[x.m2] : null].filter(Boolean).join(' · '),
          cy: x.cy, ly: x.ly, active: hc.ho === x.k }), false),
      ];
    } else if (prod === 'ds') {
      const tot = tots.ds, noLy = dsNoBase(tot);
      view.noLy = noLy;
      if (!tot.cy && !tot.ly) view.empty = 'Sin ventas de Dest. Serv. para esta selección';
      else {
        const solo = (r) => (noLy ? { list: r.list.filter((x) => x.cy > 0), tot: r.tot } : r);   // sin base de LY, un item que solo vendió el año pasado no aporta
        const rt = solo(dRank(P, S, dc, 'ti')), rd = solo(dRank(P, S, dc, 'dc')), ra = solo(dRank(P, S, dc, 'ac')), d = P.ds.dic;
        const L = (id, field, title) => ({ id: prod + '-' + id, field, title });
        view.lists = [
          rankList(L('ti', 'ti', 'Tipo'), rt.list, rt.tot, dc.ti, (x) => d.tipo[x.k], (x) => ({ key: d.tipo[x.k], label: d.tipo[x.k], cy: x.cy, ly: x.ly, active: dc.ti === x.k }), noLy),
          rankList(L('ddc', 'ddc', CD), rd.list, rd.tot, dc.dc, (x) => d.destino_ciudad[x.k], (x) => {
            const lab = d.destino_ciudad[x.k];
            return Object.assign({ key: lab, cy: x.cy, ly: x.ly, active: dc.dc === x.k }, cityItem(d.destino_pais[x.m1], lab));
          }, noLy),
          rankList(L('ac', 'ac', 'Actividades'), ra.list, ra.tot, dc.ac, (x) => d.actividad[x.k], (x) => ({ key: d.actividad[x.k], label: d.actividad[x.k], sub: x.m1 >= 0 ? d.tipo[x.m1] : null, cy: x.cy, ly: x.ly, active: dc.ac === x.k }), noLy),
        ];
      }
    } else if (prod === 'flights') {
      const cyRows = vr.filter((r) => r.p === 'cy');
      if (!vr.length || !cyRows.length) view.empty = 'Sin ventas de vuelos en el período';
      else {
        const air = vRank(vr, S, VKEY.air, 'air'), rut = vRank(vr, S, VKEY.route, 'route'), dst = vRank(vr, S, VKEY.vdc, 'vdc');
        const noLy = ft.ly === 0;
        view.noLy = noLy;
        const L = (id, field, title) => ({ id: prod + '-' + id, field, title });
        view.lists = [
          rankList(L('air', 'air', 'Aerolíneas'), air.list, air.tot, S.air === null ? null : S.air, (x) => x.r.airN || x.k, (x) => ({ key: x.k, label: x.r.airN || x.k, sub: x.r.airN && x.r.airN !== x.k ? x.k : null, cy: x.cy, ly: x.ly, active: S.air === x.k }), noLy),
          rankList(L('route', 'route', 'Rutas'), rut.list, rut.tot, S.route === null ? null : S.route, (x) => x.k, (x) => ({ key: x.k, label: (x.r.o || '?') + ' → ' + (x.r.d || '?'), sub: x.k, cy: x.cy, ly: x.ly, active: S.route === x.k }), noLy),
          rankList(L('vdc', 'vdc', CD), dst.list, dst.tot, S.vdc === null ? null : S.vdc, (x) => x.k, (x) => {
            const parts = String(x.k || '').split(','), city = parts.length > 1 ? parts.slice(0, -1).join(',').trim() : x.k, cn = parts.length > 1 ? parts[parts.length - 1].trim() : null;
            return { key: x.k, label: city, sub: cn, cy: x.cy, ly: x.ly, active: S.vdc === x.k };
          }, noLy),
        ];
      }
    } else {
      const o = OTROS[prod], c = oCtx(S, P, prod), d = P.ot.dic, tot = tots[prod];
      if (!tot.cy && !tot.ly) view.empty = 'Sin ventas de ' + PROD_NAME[prod] + ' para esta selección';
      else {
        const noLy = !tot.ly || tot.ly < 0.01 * tot.cy;
        view.noLy = noLy;
        const solo = (r) => (noLy ? { list: r.list.filter((x) => x.cy > 0), tot: r.tot } : r);
        const re = solo(oRank(P, S, c, 'en')), rg = solo(oRank(P, S, c, 'gr')), rd = solo(oRank(P, S, c, 'dc'));
        const L = (id, field, title) => ({ id: prod + '-' + id, field, title });
        view.lists = [
          rankList(L('en', 'ent', o.ent[0]), re.list, re.tot, c.en, (x) => d.entidad[x.k], (x) => ({ key: d.entidad[x.k], label: d.entidad[x.k], cy: x.cy, ly: x.ly, active: c.en === x.k }), noLy),
          rankList(L('gr', 'grp', o.grp[0]), rg.list, rg.tot, c.gr, (x) => d.grupo[x.k], (x) => ({ key: d.grupo[x.k], label: d.grupo[x.k], cy: x.cy, ly: x.ly, active: c.gr === x.k }), noLy),
          rankList(L('dc', 'odc', CD), rd.list, rd.tot, c.dc, (x) => d.destino_ciudad[x.k], (x) => {
            const lab = d.destino_ciudad[x.k];
            return Object.assign({ key: lab, cy: x.cy, ly: x.ly, active: c.dc === x.k }, cityItem(d.destino_pais[x.m1], lab));
          }, noLy),
        ];
      }
    }
    // tortas: tipo de tarifa y proveedor (gateway). Hoteles: las dos · Flights: tarifa · Dest. Serv.: proveedor
    view.donuts = [];
    const DN = 9;
    const donut = (id, field, title, list, tot, activeK, labelOf, noLy) => {
      const vivos = list.filter((x) => x.cy > 0 || x.ly > 0);
      const items = vivos.slice(0, DN).map((x) => share({ key: labelOf(x), label: labelOf(x), cy: x.cy, ly: x.ly, active: activeK === x.k, noYoy: noLy }, tot));
      const resto = vivos.slice(DN);
      const rest = resto.length ? share({ key: '__rest', label: 'Resto (' + resto.length + ')', cy: resto.reduce((a, x) => a + x.cy, 0), ly: resto.reduce((a, x) => a + x.ly, 0), rest: true, noYoy: noLy }, tot) : null;
      return { id: prod + '-' + id, field, title, tot, items, rest, total: vivos.length };
    };
    if (!view.empty) {
      if (prod === 'hotels') {
        if (P.a.ta.some((v) => v >= 0)) { const r = hRank(P, S, hc, 'ta'); view.donuts.push(donut('ta', 'ta', 'Tipo de tarifa', r.list, r.tot, hc.ta, (x) => dic.tarifa[x.k], false)); }
        if (P.a.pv.some((v) => v >= 0)) { const r = hRank(P, S, hc, 'pv'); view.donuts.push(donut('pv', 'pv', 'Proveedor (gateway)', r.list, r.tot, hc.pv, (x) => dic.proveedor[x.k], false)); }
      } else if (prod === 'flights') {
        if (P.vu.some((r) => r.ta)) { const r = vRank(vr, S, VKEY.ta, 'ta'); view.donuts.push(donut('ta', 'ta', 'Tipo de tarifa', r.list, r.tot, S.ta === null ? null : S.ta, (x) => x.k, view.noLy)); }
      } else if (prod === 'ds' && P.ds.hasPv) {
        const r = dRank(P, S, dc, 'pv'), d = P.ds.dic;
        view.donuts.push(donut('pv', 'pv', 'Proveedor', r.list, r.tot, dc.pv, (x) => d.proveedor[x.k], view.noLy));
      }
    }
    // Packages abierto: una fila "En Packages" (sin filtro) en cada ranking, y los pesos pasan a calcularse sobre el total con Packages
    const pk = S.pkg ? pkgOf[prod] : null;
    if (pk && (pk.cy || pk.ly) && !view.empty) {
      view.pkgExtra = { id: prod, cy: pk.cy, ly: pk.ly };
      view.lists.forEach((spec) => {
        const T = { cy: spec.tot.cy + pk.cy, ly: spec.tot.ly + pk.ly };
        spec.items.forEach((it) => share(it, T));
        if (spec.rest) share(spec.rest, T);
        spec.extra = share({ key: '__pkg', label: 'En Packages', sub: 'componente de Packages General', cy: pk.cy, ly: pk.ly, rest: true, noYoy: view.noLy }, T);
      });
    }
    // filtros cruzados activos del producto elegido (para los chips): [{ label, value, field }]
    const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const CROSS = {
      hotels: [['Cadena', 'cad'], ['Destino', 'dc'], ['Hotel', 'ho'], ['Tarifa', 'ta'], ['Proveedor', 'pv']], flights: [['Aerolínea', 'air'], ['Ruta', 'route'], ['Destino', 'vdc'], ['Tarifa', 'ta']], ds: [['Tipo', 'ti'], ['Destino', 'ddc'], ['Actividad', 'ac'], ['Proveedor', 'pv']],
    };
    Object.keys(OTROS).forEach((id) => { CROSS[id] = [[cap1(OTROS[id].ent[1]), 'ent'], [cap1(OTROS[id].grp[1]), 'grp'], ['Destino', 'odc']]; });
    view.cross = CROSS[prod].filter(([, f]) => S[f] !== null && S[f] !== undefined).map(([label, field]) => ({ label, field, value: S[field] }));
    return view;
  }

  // opciones de los filtros de la pestaña (para el panel): países, destinos, cadenas y hoteles del mes elegido
  function options(S) {
    const P = activeP(S), dic = P.dic;
    if (!P.opts) {
      const a = P.a, n = dic.cadena.length, gb = new Float64Array(n), seen = new Uint8Array(n), hot = {};
      const hn = dic.hotel.length, hg = new Float64Array(hn), hseen = new Uint8Array(hn), hca = new Int32Array(hn), hdc = new Int32Array(hn);
      for (let i = 0; i < P.n; i++) {
        const k = a.ca[i], h = a.ho[i];
        seen[k] = 1; (hot[k] || (hot[k] = {}))[h] = 1;
        if (!hseen[h]) { hseen[h] = 1; hca[h] = k; hdc[h] = a.dc[i]; }
        if (a.vi[i] === 0 && a.pe[i] === 0) { gb[k] += P.m.gb[i]; hg[h] += P.m.gb[i]; }
      }
      const ids = []; for (let j = 0; j < n; j++) if (seen[j]) ids.push(j);
      ids.sort((x, y) => (gb[y] - gb[x]) || (dic.cadena[x] < dic.cadena[y] ? -1 : 1));
      const cadenas = ids.map((k) => { const nh = Object.keys(hot[k]).length; return { id: dic.cadena[k], nombre: dic.cadena[k], sub: (k === P.indep ? 'Hoteles sin cadena · ' : '') + nh + (nh === 1 ? ' hotel' : ' hoteles') }; });
      const hids = []; for (let j = 0; j < hn; j++) if (hseen[j]) hids.push(j);
      hids.sort((x, y) => (hg[y] - hg[x]) || (dic.hotel[x] < dic.hotel[y] ? -1 : 1));
      const hoteles = hids.map((k) => { const cad = dic.cadena[hca[k]]; return { id: dic.hotel[k], nombre: dic.hotel[k], sub: [cad === 'Independientes' ? null : cad, dic.destino_ciudad[hdc[k]]].filter(Boolean).join(' · ') }; });
      P.opts = { cadenas, hoteles };
    }
    return {
      productos: PROD_IDS.map((id) => ({ value: id, label: PROD_NAME[id] })),
      paises: P.paises, destinos: P.destinos.map((c) => ({ value: c, label: destName(c) })), cadenas: P.opts.cadenas, hoteles: P.opts.hoteles,
      meses: [{ value: '', label: mesLbl(curYm, false) + ' (en curso)' }].concat(mesesCerrados().map((x) => ({ value: x.mes, label: mesLbl(x.mes, false) }))),
    };
  }

  // entidades y grupos reales de Cars / Insurance / Vacation Rentals / Packages General (todos los meses), por GB: { cars: { ent: [{ k, n, parts }], grp: [...] }, ... }
  let OIDX = null;
  const otrosIndex = () => {
    if (OIDX) return OIDX;
    OIDX = {};
    const acc = {};
    [store.raw].concat(Object.values(store.months)).forEach((raw) => {
      const P = prep(raw), o = P.ot;
      if (!o) return;
      const ids = {}; Object.keys(OTROS).forEach((id) => { ids[o.dic.producto.indexOf(OTROS[id].key)] = id; });
      for (let i = 0; i < o.n; i++) {
        const id = ids[o.pr[i]];
        if (!id) continue;
        const a = acc[id] || (acc[id] = { ent: {}, grp: {} });
        const e = o.dic.entidad[o.en[i]], g = o.dic.grupo[o.gr[i]];
        a.ent[e] = (a.ent[e] || 0) + o.m.gb[i]; a.grp[g] = (a.grp[g] || 0) + o.m.gb[i];
      }
    });
    Object.keys(acc).forEach((id) => {
      OIDX[id] = {};
      ['ent', 'grp'].forEach((fld) => {
        OIDX[id][fld] = Object.keys(acc[id][fld]).filter((k) => k && !isRest(k) && !/^sin dato$/i.test(k)).sort((x, y) => acc[id][fld][y] - acc[id][fld][x])
          .map((k) => ({ k, g: acc[id][fld][k], n: norm(k), parts: norm(k).split(/[^a-z0-9]+/).filter(Boolean) }));
      });
    });
    return OIDX;
  };
  const tiposDs = () => (Pmtd.ds ? Pmtd.ds.dic.tipo.filter(Boolean) : []);

  const kamOpts = (S) => M.kams.filter((o) => S.dir === 'all' || M.kamOfDir(o.k, S.dir));
  const agOpts = (S) => (S.dir === 'all' && S.kam === 'all' && S.con === 'all' ? M.agOpts : M.agOpts.filter((o) => agPass(S, o.pid)));

  return {
    meta: Pmtd.raw.meta, master: M, curYm, compute, options, patchState, kamOpts, agOpts, agPass,
    mesesCerrados, mesInfo, hasCon, hasOrg, otrosIndex, tiposDs, paises: Pmtd.paises, destinos: Pmtd.destinos, dic: Pmtd.dic,
    cadenas: () => options(DEFAULT_PSTATE).cadenas, hoteles: () => options(DEFAULT_PSTATE).hoteles, hasDs: !!Pmtd.ds,
    // términos reales (cadenas, hoteles, ciudades, aerolíneas, rutas, actividades) para el vocabulario de la barra TF-IDF
    vocab: () => {
      const w = [], d = Pmtd.dic, a = (l) => (l || []).forEach((x) => x && w.push(x));
      a(d.cadena); a(d.hotel); a(d.destino_ciudad); a(d.agencia);
      if (Pmtd.ds) { const e = Pmtd.ds.dic; a(e.actividad); a(e.destino_ciudad); a(e.tipo); }
      if (Pmtd.ot) { const e = Pmtd.ot.dic; a(e.entidad.filter((x) => !isRest(x))); a(e.grupo.filter((x) => !isRest(x))); a(e.destino_ciudad.filter((x) => !isRest(x))); }
      (Pmtd.vu || []).forEach((r) => { w.push(r.airN); w.push(r.air); w.push(r.ruta); w.push(r.o); w.push(r.d); });
      return w;
    },
  };
}

// ---------- chips de los filtros del panel (sin los cruzados) ----------
export function productoChips(engine, S, patch) {
  if (!engine) return [];
  const out = [];
  if (S.vista !== 'gd') out.push({ text: 'Vista: ' + VISTA_NAME[S.vista], remove: () => patch({ vista: 'gd' }) });
  if (S.metric !== 'gb') out.push({ text: 'Métrica: ' + METRIC_NAME[S.metric], remove: () => patch({ metric: 'gb' }) });
  if (S.org !== 'yes') out.push({ text: 'Organic: NO', remove: () => patch({ org: 'yes' }) });
  if (S.pkg) out.push({ text: 'Incluye Packages', remove: () => patch({ pkg: false }) });
  if (S.mes) out.push({ text: 'Mes: ' + mesLbl(S.mes, false) + ' (cerrado)', remove: () => patch({ mes: '' }) });
  if (S.ppais !== 'all') out.push({ text: 'Mercado: ' + paisLabel(S.ppais), remove: () => patch({ ppais: 'all' }) });
  if (S.pdest !== 'all') out.push({ text: 'Mercado destino: ' + destName(S.pdest), remove: () => patch({ pdest: 'all' }) });
  if (S.ags.length) out.push({ text: S.ags.length === 1 ? 'Agencia: ' + (engine.master.agInfo(S.ags[0]).nombre || S.ags[0]) : S.ags.length + ' agencias', remove: () => patch({ ags: [] }) });
  if (S.kam !== 'all') out.push({ text: 'KAM: ' + (S.kam === NO_KAM ? 'Sin KAM' : S.kam), remove: () => patch({ kam: 'all' }) });
  if (S.dir !== 'all') out.push({ text: 'Director: ' + (S.dir === NO_DIR ? 'Sin director' : S.dir), remove: () => patch({ dir: 'all' }) });
  if (S.con !== 'all') out.push({ text: 'Conector: ' + (S.con === NO_CON ? 'Sin conector' : S.con), remove: () => patch({ con: 'all' }) });
  if (S.pcads.length) out.push({ text: S.pcads.length === 1 ? 'Cadena: ' + S.pcads[0] : S.pcads.length + ' cadenas', remove: () => patch({ pcads: [] }) });
  if (S.hots.length) out.push({ text: S.hots.length === 1 ? 'Hotel: ' + S.hots[0] : S.hots.length + ' hoteles', remove: () => patch({ hots: [] }) });
  if (S.exclInd) out.push({ text: 'Sin “Independientes”', remove: () => patch({ exclInd: false }) });
  return out;
}

// ---------- parser de lenguaje natural de la barra TF-IDF para Producto ----------
// parseProductoQuery(raw, engine, S?) → { patch, actions } (misma convención que parseVentaQuery: no toca nada, el llamador hace
// producto.patch(patch)). `engine` es el motor de Producto (createProductoEngine); S (opcional) es el estado actual.
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'en', 'por', 'con', 'sin', 'y', 'a', 'para', 'solo', 'ver', 'mostrar', 'filtrar', 'dame', 'hoteles', 'hotel', 'vuelos', 'flights', 'producto', 'ventas', 'venta']);
export function parseProductoQuery(raw, engine, S) {
  const out = { patch: {}, actions: [] };
  if (!engine || !raw || !raw.trim()) return out;
  const patch = out.patch, actions = out.actions;
  let q = ' ' + norm(raw).replace(/[,;]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  const take = (re) => { const m = q.match(re); if (m) q = q.replace(re, ' '); return m; };
  const cur = S || DEFAULT_PSTATE, M = engine.master;

  // mes: en curso / cerrado ("noviembre", "oct 2026", "mes pasado")
  const cerrados = engine.mesesCerrados();
  if (take(/\b(mes en curso|mes actual|mtd|este mes)\b/)) { patch.mes = ''; actions.push('Mes → en curso'); }
  else if (take(/\b(ultimo mes cerrado|mes pasado|mes anterior|ultimo mes)\b/)) {
    if (cerrados[0]) { patch.mes = cerrados[0].mes; actions.push('Mes → ' + mesLbl(cerrados[0].mes, false)); }
  } else {
    const MON = { ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, may: 5, mayo: 5, jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8, sep: 9, sept: 9, septiembre: 9, setiembre: 9, oct: 10, octubre: 10, nov: 11, noviembre: 11, dic: 12, diciembre: 12 };
    const mm = q.match(/\b(ene|enero|feb|febrero|mar|marzo|abr|abril|may|mayo|jun|junio|jul|julio|ago|agosto|sep|sept|septiembre|setiembre|oct|octubre|nov|noviembre|dic|diciembre)(?:\s+(?:de\s+)?(20\d\d))?\b/);
    if (mm) {
      const mo = MON[mm[1]], yr = mm[2] ? +mm[2] : null;
      const hit = cerrados.filter((x) => +x.mes.slice(5, 7) === mo && (!yr || +x.mes.slice(0, 4) === yr))[0];
      if (hit) { patch.mes = hit.mes; actions.push('Mes → ' + mesLbl(hit.mes, false)); q = q.replace(mm[0], ' '); }
      else if (+engine.curYm.slice(5, 7) === mo && (!yr || +engine.curYm.slice(0, 4) === yr)) { patch.mes = ''; actions.push('Mes → en curso'); q = q.replace(mm[0], ' '); }
    }
  }

  // producto (los 7): una palabra de producto elige cuál se ve
  const setProd = (id) => { patch.pprod = id; actions.push('Producto → ' + PROD_NAME[id]); };
  const prodEff = () => (patch.pprod !== undefined ? patch.pprod : cur.pprod);
  // primero los prefijos explícitos de entidad ("empresa avis", "plan oro", "propiedad …", "aseguradora …", "modelo …", "componente …")
  const OT_PREF = [
    ['empresas?|rentadoras?', 'cars', 'ent'], ['modelos?|vehiculos?', 'cars', 'grp'], ['planes|plan', 'insurance', 'ent'], ['aseguradoras?', 'insurance', 'grp'],
    ['propiedades|propiedad|alojamientos?', 'rentals', 'ent'], ['items?|elementos?', 'packages', 'ent'], ['componentes?', 'packages', 'grp'],
  ];
  const OT_END = '(?=\\s+(?:cadena|hotel|ag|agencia|kam|director|conector|destino|mercado|pais|gb|nr|fvm|ri|gd|vs|mes)\\b|\\s*$)';
  // la coincidencia más larga entre las primeras palabras del valor y una lista; devuelve { hit, rest } (rest = palabras sobrantes)
  const bestPrefix = (L, val, key) => {
    const ws = val.trim().split(' ').filter(Boolean);
    for (let k = ws.length; k >= 1; k--) {
      const v = ws.slice(0, k).join(' '), sw = ws.slice(0, k);
      const hit = L.filter((o) => key(o) === v)[0] || L.filter((o) => sw.every((w) => key(o).includes(w)))[0];
      if (hit) return { hit, rest: ws.slice(k).join(' ') };
    }
    return null;
  };
  const oidx = engine.otrosIndex ? engine.otrosIndex() : {};
  let pendOt = null;
  for (const [words, id, fld] of OT_PREF) {
    const m = q.match(new RegExp('\\b(?:' + words + ')\\s+([a-z0-9&.\' ()/+-]{2,}?)' + OT_END));
    if (!m) continue;
    const L = (oidx[id] && oidx[id][fld]) || [], bp = bestPrefix(L, m[1], (o) => o.n);
    if (bp) { q = q.replace(m[0], ' ' + bp.rest + ' '); pendOt = { id, fld, k: bp.hit.k }; break; }
  }
  const PRODRE = [
    ['ds', /\b(dest(?:ino)?s?\.? ?serv(?:icios?|\.)?|ds|actividades|traslados|tours?|excursiones)\b/], ['flights', /\b(vuelos|flights?|aereo|aerolineas?)\b/], ['hotels', /\b(hoteles|hotelero|hospedaje)\b/],
    ['cars', /\b(cars?|autos?|rent a car|alquileres? de autos?|coches?)\b/], ['insurance', /\b(insurance|seguros?|asistencia(?: al viajero)?)\b/],
    ['rentals', /\b(vacation rentals?|alquileres? de temporada|alquileres?|rentals?)\b/], ['packages', /\b(packages? general|paquetes? general|packages?|paquetes?)\b/],
  ];
  const peekProd = () => { for (const [id, re] of PRODRE) if (re.test(q)) return id; return null; };
  // "tipo X": tipo de Dest. Serv. o tipo de propiedad (Vacation Rentals), según el producto pedido o el que se está viendo
  const tp = q.match(new RegExp('\\btipos?\\s+([a-z0-9&.\' ]{3,}?)' + OT_END));
  if (tp && !pendOt) {
    const v = tp[1].trim(), eff = peekProd() || prodEff(), pre = peekProd() ? '' : 'Producto → ';
    if (eff === 'ds') {
      const bp = bestPrefix(engine.tiposDs().map((t) => ({ k: t, n: norm(t) })), v, (o) => o.n);
      if (bp) { q = q.replace(tp[0], ' ' + bp.rest + ' '); patch.pprod = 'ds'; patch.ti = bp.hit.k; actions.push(pre + (pre ? 'Dest. Serv. · ' : '') + 'Tipo: ' + bp.hit.k); }
    } else if (eff === 'rentals') {
      const bp = bestPrefix((oidx.rentals && oidx.rentals.grp) || [], v, (o) => o.n);
      if (bp) { q = q.replace(tp[0], ' ' + bp.rest + ' '); pendOt = { id: 'rentals', fld: 'grp', k: bp.hit.k }; }
    }
  }
  for (const [id, re] of PRODRE) if (take(re)) { setProd(id); break; }
  if (pendOt) {
    const nm = OTROS[pendOt.id][pendOt.fld][1], had = patch.pprod === pendOt.id;
    patch.pprod = pendOt.id; patch[pendOt.fld] = pendOt.k;
    actions.push((had ? '' : 'Producto → ' + PROD_NAME[pendOt.id] + ' · ') + nm.charAt(0).toUpperCase() + nm.slice(1) + ': ' + pendOt.k);
  }
  // comparación
  if (take(/\b(peso relativo|peso|share|participacion|mix)\b/)) { patch.pshare = 'share'; actions.push('Comparar → Peso relativo'); }
  else if (take(/\b(vs ly|yoy|vs ano (?:pasado|anterior)|ano pasado)\b/)) { patch.pshare = 'ly'; actions.push('Comparar → vs LY'); }
  // vista
  if (take(/\b(ri|reconocimiento|recognition|check ?-?in|vista ri)\b/)) { patch.vista = 'ri'; actions.push('Vista → RI'); }
  else if (take(/\b(gd|gestion|fecha de reserva|vista gd)\b/)) { patch.vista = 'gd'; actions.push('Vista → GD'); }
  // métrica
  if (take(/\b(fvm|margen)\b/)) { patch.metric = 'fvm'; actions.push('Métrica → FVM'); }
  else if (take(/\b(nr|net revenue|ingresos netos)\b/)) { patch.metric = 'nr'; actions.push('Métrica → NR'); }
  else if (take(/\b(gb|gross bookings?|ventas brutas)\b/)) { patch.metric = 'gb'; actions.push('Métrica → GB'); }
  // excluir independientes
  if (take(/\b(sin independientes|excluir independientes|excl\w* independientes|sin hoteles independientes)\b/)) { patch.exclInd = true; actions.push('Excluir “Independientes”'); }
  else if (take(/\b(con independientes|incluir independientes)\b/)) { patch.exclInd = false; actions.push('Incluir “Independientes”'); }
  // explícitos con prefijo: cadena X · hotel X · ag X · kam X · director X · conector X · destino X · mercado X
  const pref = (re) => { const m = q.match(re); if (!m) return null; q = q.replace(m[0], ' '); return m[1].trim(); };
  const findAll = (list, t, key) => {   // coincidencia por inclusión de todas las palabras; devuelve los que matchean (máx. 8)
    const ws = t.split(' ').filter(Boolean);
    return list.filter((o) => { const s = norm(key(o)); return ws.every((w) => s.includes(w)); }).slice(0, 8);
  };
  let t;
  if ((t = pref(/\b(?:cadena|cadenas)\s+([a-z0-9&.' ]{3,}?)(?=\s+(?:hotel|ag|agencia|kam|director|conector|destino|mercado|pais|gb|nr|fvm|ri|gd)\b|\s*$)/))) {
    const h = findAll(engine.cadenas(), t, (o) => o.nombre);
    if (h.length) { patch.pcads = h.map((o) => o.id); actions.push('Cadena → ' + patch.pcads.join(', ')); if (patch.pprod === undefined) patch.pprod = 'hotels'; }
  }
  if ((t = pref(/\bhotel\s+([a-z0-9&.' ]{3,}?)(?=\s+(?:cadena|ag|agencia|kam|director|conector|destino|mercado|pais|gb|nr|fvm|ri|gd)\b|\s*$)/))) {
    const h = findAll(engine.hoteles(), t, (o) => o.nombre);
    if (h.length) { patch.hots = h.slice(0, 5).map((o) => o.id); actions.push('Hotel → ' + patch.hots.join(', ')); if (patch.pprod === undefined) patch.pprod = 'hotels'; }
  }
  if ((t = pref(/\b(?:ag|agencia|agencias)\s+([a-z0-9&.' ]{2,}?)(?=\s+(?:cadena|hotel|kam|director|conector|destino|mercado|pais|gb|nr|fvm|ri|gd)\b|\s*$)/))) {
    const h = findAll(M.agOpts, t, (o) => o.nombre + ' ' + o.pid);
    if (h.length) { patch.ags = h.slice(0, 5).map((o) => o.pid); actions.push('Agencia → ' + h.slice(0, 5).map((o) => o.nombre).join(', ')); }
  }
  const dimPick = (re, list, field, label) => {
    const v = pref(re);
    if (!v) return;
    const h = findAll(list, v, (o) => o.k);
    if (h.length === 1 || (h.length && norm(h[0].k) === v)) { patch[field] = h[0].k; actions.push(label + ' → ' + h[0].k); }
  };
  dimPick(/\bkam\s+([a-z0-9._ ]{2,}?)(?=\s+(?:cadena|hotel|ag|agencia|director|conector|destino|mercado|pais|gb|nr|fvm|ri|gd)\b|\s*$)/, M.kams, 'kam', 'KAM');
  dimPick(/\bdirector(?:a)?\s+([a-z0-9._ ]{2,}?)(?=\s+(?:cadena|hotel|ag|agencia|kam|conector|destino|mercado|pais|gb|nr|fvm|ri|gd)\b|\s*$)/, M.dirs, 'dir', 'Director');
  dimPick(/\bconector\s+([a-z0-9._ ]{2,}?)(?=\s+(?:cadena|hotel|ag|agencia|kam|director|destino|mercado|pais|gb|nr|fvm|ri|gd)\b|\s*$)/, M.cons, 'con', 'Conector');
  // destino / mercado
  const pais = engine.paises.map((p) => ({ p, n: norm(paisLabel(p)), n2: norm(p) }));
  const dests = engine.destinos.map((c) => ({ c, n: norm(destName(c)) }));
  const dsel = pref(/\b(?:destino|destinos|mercado destino|hacia)\s+([a-z ]{3,}?)(?=\s+(?:cadena|hotel|ag|agencia|kam|director|conector|mercado|pais|gb|nr|fvm|ri|gd)\b|\s*$)/);
  if (dsel) { const h = dests.filter((d) => d.n === dsel || d.n.startsWith(dsel))[0]; if (h) { patch.pdest = h.c; actions.push('Mercado destino → ' + destName(h.c)); } }
  const psel = pref(/\b(?:mercado|pais|desde)\s+([a-z ]{2,}?)(?=\s+(?:cadena|hotel|ag|agencia|kam|director|conector|destino|gb|nr|fvm|ri|gd)\b|\s*$)/);
  if (psel) { const h = pais.filter((d) => d.n === psel || d.n2 === psel || d.n.startsWith(psel))[0]; if (h) { patch.ppais = h.p; actions.push('Mercado → ' + paisLabel(h.p)); } }
  // palabra suelta: país de la venta ("brasil"), KAM / director / conector por nombre o primera palabra de una agencia
  const ALIAS = { br: 'brasil', mx: 'mexico', ar: 'argentina', co: 'colombia', cl: 'chile', pe: 'peru', uy: 'uruguay', py: 'paraguay', ec: 'ecuador', bo: 'bolivia' };
  const loose = q.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w));
  if (patch.ppais === undefined) {
    for (const w of loose) {
      const full = ALIAS[w] || w;
      const h = pais.filter((d) => d.n === full || d.n2 === full)[0];
      if (h) { patch.ppais = h.p; actions.push('Mercado → ' + paisLabel(h.p)); q = q.replace(new RegExp('\\b' + w + '\\b'), ' '); break; }
    }
  }
  const parts = (list) => list.map((o) => ({ k: o.k, parts: norm(o.k).split(/[^a-z0-9]+/).filter((x) => x.length >= 3) }));
  const hit1 = (list, w) => { const h = list.filter((o) => o.parts.includes(w)); return h.length === 1 ? h[0] : null; };
  const kp = parts(M.kams.filter((o) => o.k !== NO_KAM)), dp = parts(M.dirs.filter((o) => o.k !== NO_DIR)), cp = parts(M.cons.filter((o) => o.k !== NO_CON));
  for (const w of loose.filter((x) => x.length >= 3)) {
    if (patch.kam === undefined) { const h = hit1(kp, w); if (h) { patch.kam = h.k; actions.push('KAM → ' + h.k); continue; } }
    if (patch.dir === undefined && w.length >= 4) { const h = hit1(dp, w); if (h) { patch.dir = h.k; actions.push('Director → ' + h.k); continue; } }
    if (patch.con === undefined) { const h = hit1(cp, w); if (h) { patch.con = h.k; actions.push('Conector → ' + h.k); continue; } }
  }
  if (/\b(sin kam|s\/kam)\b/.test(q) && patch.kam === undefined) { patch.kam = NO_KAM; actions.push('KAM → Sin KAM'); }
  // palabra suelta que es una sola entidad real de Cars / Insurance / Vacation Rentals / Packages ("avis", "movida", "universal assistance")
  if (!pendOt) {
    const DENY = new Set(['latam', 'total', 'otros', 'otras', 'globales', 'global', 'mes', 'meses', 'ano', 'pasado', 'curso', 'actual', 'ultimo']);
    const taken = new Set([patch.kam, patch.dir, patch.con].filter(Boolean).flatMap((k) => norm(k).split(/[^a-z0-9]+/)));
    const words = q.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !STOP.has(w) && !DENY.has(w) && !taken.has(w));
    for (const w of words) {
      const cand = [];
      Object.keys(oidx).forEach((id) => ['ent', 'grp'].forEach((fld) => oidx[id][fld].forEach((o) => { if (o.parts.includes(w)) cand.push({ id, fld, k: o.k, g: o.g }); })));
      // si hay varios productos con ese nombre (p. ej. "Avis" en Cars y en Packages) gana el que se pidió o el que se está viendo
      const eff = prodEff(), mine = cand.filter((c) => c.id === eff), pool = mine.length ? mine : patch.pprod !== undefined ? [] : cand;
      const names = new Set(pool.map((c) => c.fld + '|' + c.k));
      if (names.size !== 1) continue;
      const c = pool.slice().sort((x, y) => y.g - x.g)[0];   // mismo nombre en varios productos: el de más GB
      const nm = OTROS[c.id][c.fld][1], had = patch.pprod === c.id;
      patch.pprod = c.id; patch[c.fld] = c.k;
      actions.push((had ? '' : 'Producto → ' + PROD_NAME[c.id] + ' · ') + nm.charAt(0).toUpperCase() + nm.slice(1) + ': ' + c.k);
      break;
    }
  }
  // "sin" lo pisa la lista de STOP: no hay más reglas; lo no reconocido se ignora (la barra global decide qué hacer con el resto)
  void cur;
  return out;
}
