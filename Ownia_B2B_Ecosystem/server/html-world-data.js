'use strict';
// Data de HTML WORLD (2026-12-16): arma, con las fuentes reales del ecosystem, lo que el tablero (html-world/src/App.tsx) tenía en mock.
// - Pestañas 1 y 7 (GB / NR / OC / Orders por país y mes, FY27 vs FY26, escenarios BGT / FC1 / RR / LRR, OPS + RG): P&L contable del
//   consolidador (pnl-fuente.js), canal MIN (= HTML) de B2B. Nominal, AS REPORTED; `organic` = lo mismo a TC Budget FY27 (FX de conso) y
//   `gestion` = base fecha de reserva desde daily_b2b_data.json (html-world-bases.js). `meta.ultimoCerrado` = máx(secreto, detectado).
// - Pestaña 3 (medios de pago): embudo_b2b.json (embudo-b2b.js), solo HTML.
// - Pestaña 4 (qué vendemos): P&L contable por producto.
// - Pestaña 6 (comisiones): línea "affiliates" del P&L contable.
// - Agencias (2), KAMs (5), medios de pago (3, mensual), cuotas y Top N de productos: salen de html_world.json (Drive) vía server/html-world-agencias.js.
//   Si algún bloque no llega, `disponibilidad` lo dice y el tablero lo muestra como "sin datos" (sin inventar). Si html_world.json está atrasado
//   (su `hasta` es anterior al fin del último mes cerrado del P&L), las pestañas 2, 3, 5 y 6 pasan a 'parcial' y se agrega un faltante.
// Estado de cada pestaña en `disponibilidad` ('real' | 'parcial' | 'sin_datos') + `faltantes`: así la UI y el equipo ven qué falta.
const fs = require('fs');
const embudo = require('./embudo-b2b');
const { agregarHtmlWorld, ocPorMesPaisDesdeMarkets } = require('./html-world-agencias');
const { crearOrganic, gestionApi, detectarCierre, BASE_ORGANIC, ymFiscal, FY_INI } = require('./html-world-bases');
const { fxDesdeXlsx, FX_FILE_ID } = require('./pnl-fx');
const DAILY_FOLDER_ID = '1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh';

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
// País del P&L → nombre del tablero. "Otros" = others countries + ecuador (regla del Hub).
const PAIS = { brasil: 'Brasil', mexico: 'México', colombia: 'Colombia', argentina: 'Argentina', chile: 'Chile', peru: 'Perú', 'others countries': 'Otros', ecuador: 'Otros' };
const CODE = { Brasil: ['BR', '🇧🇷'], México: ['MX', '🇲🇽'], Argentina: ['AR', '🇦🇷'], Colombia: ['CO', '🇨🇴'], Chile: ['CL', '🇨🇱'], Perú: ['PE', '🇵🇪'], Otros: ['OT', '🌎'] };
const MES_KEYS = ['abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic', 'ene', 'feb', 'mar'];
// Serie del consolidador → sufijo del tablero. bl = ACT FY27 (+RR en meses abiertos); rrv = RR vigente.
const ESCENARIOS = { bg: 'bgt', fc: 'fc1', rrv: 'rr', lrr: 'lrr' };
const METRICAS = [['gross bookings', 'gb', 'N3'], ['orders', 'ord', 'N3'], ['net revenue', 'nr', 'N3'], ['operating contribution', 'oc', 'N5']];

// "2026-04-01" → índice fiscal (abr=0 … mar=11) del año fiscal que EMPIEZA en fyIni (2026 = FY27).
function idxFiscal(fecha, fyIni) {
  const y = +fecha.slice(0, 4), m = +fecha.slice(5, 7);
  const i = (y - fyIni) * 12 + (m - 4);
  return i >= 0 && i < 12 ? i : -1;
}

/** Acumula una serie canónica en { [pais]: { gb:[12], ord:[12], nr:[12], oc:[12], aff:[12] } } para el canal HTML de B2B.
 *  conv(paisNorm, 'AAAA-MM', esc) → factor organic de los montos (las órdenes no se convierten); sin conv = nominal. */
function agregar(serie, fyIni, conv = null, esc = 'act') {
  const out = {};
  if (!serie) return out;
  const c = Object.fromEntries(serie.cols.map((n, i) => [n, i]));
  const [iLob, iCan, iPais, iProd, iN1, iN3, iN5, iFecha, iMonto] = ['LoB', 'Canal', 'Pais', 'Producto', 'P&L N1', 'P&L N3', 'P&L N5', 'Fecha', 'Monto USD'].map((k) => c[k]);
  for (const r of serie.rows) {
    if (norm(r[iLob]) !== 'b2b' || norm(r[iCan]) !== 'min') continue;
    const i = idxFiscal(String(r[iFecha]), fyIni);
    if (i < 0) continue;
    const p = norm(r[iPais]);
    const pais = p === 'rg' ? 'OPS+RG' : PAIS[p];
    if (!pais) continue;
    const n3 = norm(r[iN3]), n5 = norm(r[iN5]), n1 = norm(r[iN1]), v0 = Number(r[iMonto]) || 0;
    const f = conv ? conv(p, String(r[iFecha]).slice(0, 7), esc) : 1;
    const o = out[pais] || (out[pais] = { prod: {} });
    const add = (k, x) => { (o[k] || (o[k] = Array(12).fill(0)))[i] += x; };
    for (const [nombre, key, nivel] of METRICAS) {
      if ((nivel === 'N3' ? n3 : n5) === nombre) {
        const v = key === 'ord' ? v0 : v0 * f;
        add(key, v);
        if (key === 'gb' || key === 'ord') { const pr = (o.prod[r[iProd]] || (o.prod[r[iProd]] = {})); (pr[key] || (pr[key] = Array(12).fill(0)))[i] += v; }
      }
    }
    if (n1 === 'affiliates') add('aff', v0 * f);
  }
  return out;
}

const sumar = (a, b) => a.map((x, i) => x + (b[i] || 0));
function juntar(dst, src) { for (const k of Object.keys(src)) if (Array.isArray(src[k])) dst[k] = dst[k] ? sumar(dst[k], src[k]) : src[k].slice(); }

// Serie del consolidador → escenario de TC del organic (html-world-bases.js crearOrganic)
const ESC_TC = { bg: 'bgt', fc: 'fc1', rrv: 'rr', lrr: 'lrr' };
function pnl(pnlFuente, conv = null) {
  const meta = { fyActual: 'FY27', ultimoCerrado: pnlFuente.ultimoCerrado, lrrHasta: pnlFuente.lrrHasta, base: conv ? BASE_ORGANIC + ' · AS REPORTED' : 'nominal · AS REPORTED' };
  const act = agregar(pnlFuente.serie('bl'), 2026, conv, 'act'), ly = agregar(pnlFuente.serie('ly'), 2025, conv, 'act');
  const esc = {}; for (const k of Object.keys(ESCENARIOS)) esc[k] = agregar(pnlFuente.serie(k), 2026, conv, ESC_TC[k]);
  const markets = {}; let ops = null; const productos = {}; const comisiones = {};
  const paises = new Set([...Object.keys(act), ...Object.keys(ly)]);
  for (const p of paises) {
    const m = {};
    const [a, l] = [act[p] || {}, ly[p] || {}];
    for (const [, k] of METRICAS) { m[k + '27'] = a[k] || Array(12).fill(0); m[k + '26'] = l[k] || Array(12).fill(0); }
    for (const [src, suf] of Object.entries(ESCENARIOS)) for (const [, k] of METRICAS) if (esc[src][p] && esc[src][p][k]) m[`${k}_${suf}`] = esc[src][p][k];
    if (p === 'OPS+RG') { ops = m; continue; }
    const cod = CODE[p] || [p.slice(0, 2).toUpperCase(), '🌎'];
    markets[p] = { code: cod[0], flag: cod[1], ...m };
    comisiones[p] = { aff27: a.aff || Array(12).fill(0), aff26: l.aff || Array(12).fill(0), gb27: m.gb27, gb26: m.gb26 };
    const z = () => Array(12).fill(0);
    const prodDe = (prod) => productos[prod] || (productos[prod] = { gb27: z(), ord27: z(), gb26: z(), ord26: z() });
    for (const [prod, d] of Object.entries(a.prod || {})) juntar(prodDe(prod), { gb27: d.gb || z(), ord27: d.ord || z() });
    for (const [prod, d] of Object.entries(l.prod || {})) juntar(prodDe(prod), { gb26: d.gb || z(), ord26: d.ord || z() });
  }
  return { meta, markets, ops, productos, comisiones };
}

function pagos(fileStore) {
  const data = embudo.loadData(fileStore);
  const meses = data.meses.filter((m) => m >= '2026-04');
  if (!meses.length || !data.pag.length) return null;
  const mix = meses.map((m) => ({ mes: m, rows: embudo.pagos(data, { desde: m, hasta: m }).rows.filter((r) => r.medio !== 'Total HTML').map((r) => ({ medio: r.medio, gb: r.vendido, share: r.share, pctCanc: r.pctCanc })) }));
  const total = embudo.pagos(data, { desde: meses[0], hasta: meses[meses.length - 1] }).rows;
  const lyDesde = '2025-04', lyHasta = '2026-03';
  const ly = data.meses.some((m) => m >= lyDesde && m <= lyHasta) ? embudo.pagos(data, { desde: lyDesde, hasta: lyHasta }).rows : [];
  const porPais = {}; for (const p of data.paises) porPais[p] = embudo.pagos(data, { desde: meses[0], hasta: meses[meses.length - 1], pais: p }).rows;
  return { actualizado: data.actualizado, hasta: data.hasta, meses, mix, total, ly, porPais };
}

// SOLO para validar en local (HTML_WORLD_FUENTE=drive): arma el mismo contrato que pnl-fuente desde los JSON canónicos espejados (_store),
// porque en una PC no hay acceso al consolidador. En Ownia NO se usa: sin consolidador el endpoint responde 503 (no hay respaldo silencioso).
const CANON_FOLDER = '1XqQPL_rlS0NRIPUnPfj5nALBTn7kAOQV';
const CANON_FILES = { bl: 'baseline_actuals+projections.json', ly: 'actuals_previos_fy26.json', bg: 'budget.json', fc: 'forecastbtb.json', rrv: 'runrate.json', lrr: 'lastrunrate.json' };
function fuenteDesdeStore(fileStore) {
  const cache = {};
  const uc = process.env.PNL_ULTIMO_CERRADO || '2026-11-01';
  const ant = new Date(Date.UTC(+uc.slice(0, 4), +uc.slice(5, 7) - 2, 1)).toISOString().slice(0, 10);
  let fx;   // local: el FX del xlsx espejado (en Ownia sale de la tabla de conso vía pnl-fuente canon().fx)
  return {
    ultimoCerrado: uc, lrrHasta: process.env.PNL_LRR_HASTA || ant, listo: async () => {},
    estado: () => ({ version: 'store', publicadoEn: 'store', advertencia: 'Fuente local (_store), no el consolidador' }),
    canon: () => {
      if (fx === undefined) { const f = fileStore && fileStore.get ? fileStore.get(FX_FILE_ID) : null; try { fx = f ? fxDesdeXlsx(f.buf) : null; } catch (e) { fx = null; } }
      return { fx, errorFx: fx ? null : 'sin tc_plana_flat.xlsx en el _store local', fxVersion: 'xlsx-local' };
    },
    serie: (k) => {
      if (cache[k] !== undefined) return cache[k];
      const f = CANON_FILES[k] && fileStore.findByName(CANON_FOLDER, CANON_FILES[k])[0];
      return (cache[k] = f ? JSON.parse(f.buf.toString('utf8')) : null);
    },
  };
}

// html_world.json (Daily_Dashboard/html_world_sync.py): agencias, KAMs, Top productos, cuotas y medios de pago. HTML_WORLD_JSON = ruta local, solo para validar.
let CACHE_AG = { key: null, out: null };
// pnlMarkets / pnlKey: OC contable HTML por mes × país (pnl().markets) para el OC estimado por agencia; la clave del cache incluye la versión del
// P&L y el último cerrado (cambian el prorrateo).
function cargarAgencias(fileStore, cerrados, { pnlMarkets = null, pnlKey = '' } = {}) {
  let buf = null; let key;
  const f = fileStore && fileStore.findByName ? fileStore.findByName(DAILY_FOLDER_ID, 'html_world.json')[0] : null;
  if (f) { buf = f.buf; key = `${f.meta.updatedAt}:${f.meta.sha256 || f.buf.length}:${cerrados}:${pnlKey}`; }
  else if (process.env.HTML_WORLD_JSON && fs.existsSync(process.env.HTML_WORLD_JSON)) {
    const s = fs.statSync(process.env.HTML_WORLD_JSON);
    key = `local:${s.size}:${s.mtimeMs}:${cerrados}:${pnlKey}`;
    if (CACHE_AG.key === key) return CACHE_AG.out;
    buf = fs.readFileSync(process.env.HTML_WORLD_JSON);
  }
  if (!buf) return null;
  if (CACHE_AG.key !== key) {
    const ocPorMesPais = pnlMarkets ? ocPorMesPaisDesdeMarkets(pnlMarkets, cerrados) : null;
    CACHE_AG = { key, out: agregarHtmlWorld(JSON.parse(buf.toString('utf8')), { cerrados, ocPorMesPais }) };
  }
  return CACHE_AG.out;
}

let CACHE = { key: null, out: null };

// Avisos que se levantan cuando llega html_world.json (agencias por comisión, Top productos, cuotas)
const F_P3 = 'Pestaña 3: medios de pago reales (GB, mix, % cancelado); faltan cuotas por GB solo HTML (fvm_negativo mezcla HTML + API)';
const F_P4 = 'Pestaña 4: GB, órdenes y ticket por producto son reales; faltan Top 25 de hoteles / aerolíneas / actividades (requiere query al Datalake: bi_transactional_fact_products)';
const F_P6 = 'Pestaña 6: la comisión (affiliates) es real por país y mes; falta el detalle por agencia comisionada (cartera_b2b)';
const RESUELTOS_POR_AGENCIAS = [F_P3, F_P4, F_P6];

// Último día del mes de ultimoCerrado ('2026-10-01' → '2026-10-31'); null si no hay fecha válida.
function finMesCerrado(uc) {
  if (!uc || !/^\d{4}-\d{2}/.test(uc)) return null;
  return new Date(Date.UTC(+uc.slice(0, 4), +uc.slice(5, 7), 0)).toISOString().slice(0, 10);
}

async function htmlWorldApi(fileStore, params, { log = () => {}, pnlFuente = null, hoy = new Date().toISOString().slice(0, 10) } = {}) {   // eslint-disable-line
  const faltantes = [];
  const disp = { 1: 'sin_datos', 2: 'sin_datos', 3: 'sin_datos', 4: 'sin_datos', 5: 'sin_datos', 6: 'sin_datos', 7: 'sin_datos' };
  const out = { generadoEn: new Date().toISOString(), fuente: 'ecosystem', disponibilidad: disp, faltantes };
  if (process.env.HTML_WORLD_FUENTE === 'drive') pnlFuente = fuenteDesdeStore(fileStore);
  let org = null; let ucFinal = null; let pnlKeyAg = '';
  if (!pnlFuente) { faltantes.push('P&L contable: el consolidador no está configurado en este server'); }
  else {
    await pnlFuente.listo();   // 503 con el motivo si no hay datos: no se cae al mock en silencio
    const st = pnlFuente.estado();
    const c = typeof pnlFuente.canon === 'function' ? pnlFuente.canon() : null;
    const key = `${st.version}|${st.publicadoEn}|${c ? c.fxVersion : ''}|${hoy}`;
    let p;
    if (CACHE.key === key) p = CACHE.out;
    else {
      // Último mes cerrado = el mayor entre el secreto PNL_ULTIMO_CERRADO y el detectado en la tabla (ACT ≠ RR en un mes ya terminado)
      let det;
      try { det = detectarCierre(pnlFuente, { hoy }); } catch (e) { det = { mes: null, motivo: e.message }; }
      const secreto = pnlFuente.ultimoCerrado;
      const uc = det.mes && (!secreto || det.mes > secreto) ? det.mes : secreto;
      const o = crearOrganic(c && c.fx);
      p = { ...pnl(pnlFuente), org: o, errorFx: (c && c.errorFx) || null };
      p.meta.ultimoCerrado = uc;
      p.meta.cierre = { secreto, detectado: det.mes, motivo: det.motivo, fuente: uc === secreto ? 'secreto PNL_ULTIMO_CERRADO' : 'detectado en el P&L (ACT ≠ RR)' };
      if (o) { const q = pnl(pnlFuente, o.conv); p.organic = { markets: q.markets, ops: q.ops }; }
      CACHE = { key, out: p };
    }
    org = p.org; ucFinal = p.meta.ultimoCerrado; pnlKeyAg = `${key}|${ucFinal}`;
    Object.assign(out, { meta: p.meta, markets: p.markets, ops: p.ops });
    if (p.organic) {
      out.organic = { disponible: true, base: BASE_ORGANIC, regla: 'USD nominal × TC real del mes / TC Budget FY27 del mes, por país (FX del consolidador). LY: al TC Budget del mismo mes fiscal FY27. Países sin TC quedan nominales; OPS + RG con el TC de Brasil',
        sinTc: [...org.sinTc].sort(), faltanTc: [...org.faltan].sort().slice(0, 50), markets: p.organic.markets, ops: p.organic.ops };
    } else {
      out.organic = { disponible: false, motivo: 'sin tipos de cambio del consolidador' + (p.errorFx ? ': ' + p.errorFx : '') };
      faltantes.push('Toggle Organic deshabilitado: ' + out.organic.motivo);
    }
    disp[1] = 'real'; disp[7] = 'real';
    const prods = Object.keys(p.productos);
    if (prods.length) { out.productos = p.productos; disp[4] = 'parcial'; faltantes.push(F_P4); }
    out.comisiones = p.comisiones; disp[6] = 'parcial';
    faltantes.push(F_P6);
    out.meta.advertencia = st.advertencia || null;
  }
  try {
    const pg = pagos(fileStore);
    if (pg) { out.pagos = pg; disp[3] = 'parcial'; faltantes.push(F_P3); }
  } catch (e) { log({ level: 'warn', msg: 'html-world: sin medios de pago', error: e.message }); faltantes.push('Pestaña 3: ' + e.message); }
  try {
    const uc = out.meta && out.meta.ultimoCerrado;
    const cerrados = uc ? Math.min(12, Math.max(1, (+uc.slice(0, 4) - 2026) * 12 + (+uc.slice(5, 7) - 4) + 1)) : 12;
    const hw = cargarAgencias(fileStore, cerrados, { pnlMarkets: out.markets || null, pnlKey: pnlKeyAg });
    if (hw) {
      Object.assign(out, { agencias: hw.agencias, productosTop: hw.productosTop, topRutas: hw.topRutas || {}, cuotas: hw.cuotas, mediosPago: hw.mediosPago, agenciasMeta: hw.meta, destinos: hw.destinos || null });
      disp[2] = 'real'; disp[5] = 'real'; disp[3] = 'real'; if (disp[4] !== 'sin_datos') disp[4] = 'real'; if (disp[6] !== 'sin_datos') disp[6] = 'real';
      // Solo se reemplazan los avisos que html_world.json resuelve (los de agencias / Top productos / cuotas); el resto de los faltantes queda
      for (const f of RESUELTOS_POR_AGENCIAS) { const j = faltantes.indexOf(f); if (j >= 0) faltantes.splice(j, 1); }
      faltantes.push('Agencias, KAMs, Top productos, rutas, cuotas y medios de pago salen de html_world.json (fecha de reconocimiento, canal HTML): sirven para cortes y rankings; los totales y el NR salen del P&L contable y difieren (GB ±1–4%, NR −10% a −20%)');
      // Solo lo que de verdad falta o es una limitación de la fuente (lo resuelto no se lista)
      if (!hw.meta || hw.meta.kamBase !== 'fin de cada mes') faltantes.push('KAM y director: foto de cartera de hoy, también para FY26 (html_world.json sin kam_mes)');
      else faltantes.push('KAM: abr–ago-25 no tienen foto de cartera (se usa la del 19-08-25); el director es el de la foto de hoy');
      if (!hw.meta || !hw.meta.fvmBase) faltantes.push('FVM y OC estimado por agencia / KAM: html_world.json sin la columna fvm (correr "Actualizar reales")');
      else faltantes.push('OC por agencia y por KAM: es un estimado (OC contable HTML del mes × país × share de FVM de la agencia); el contable no abre OC por agencia');
      const aero = Object.values(hw.productosTop || {}).flatMap((p) => (p.aerolinea ? p.aerolinea.top : []));
      if (aero.length && aero.every((o) => o.codigo === o.nombre)) faltantes.push('Aerolíneas solo con código IATA (html_world.json viejo, sin nombre)');
      if (!Object.keys(hw.topRutas || {}).length) faltantes.push('Rutas: html_world.json sin el tipo ruta (correr "Actualizar reales")');
      faltantes.push('Top productos sin autos, seguros ni cruceros (la fuente no trae nombre de proveedor para esas verticales)');
      // html_world.json atrasado: su `hasta` no llega al fin del último mes cerrado del P&L → los cortes por agencia quedan incompletos
      const fin = finMesCerrado(uc), hasta = hw.meta && hw.meta.hasta ? String(hw.meta.hasta).slice(0, 10) : null;
      if (fin && (!hasta || hasta < fin)) {
        for (const t of [2, 3, 5, 6]) if (disp[t] === 'real') disp[t] = 'parcial';
        faltantes.push(`html_world.json atrasado (hasta ${hasta || 's/d'}; el último mes cerrado del P&L llega a ${fin}): agencias, KAMs, comisiones y medios de pago pueden estar incompletos. Correr "Actualizar reales"`);
      }
    } else {
      faltantes.push('Pestañas 2 y 5 (agencias, Pareto, KAMs) y Top productos / cuotas: falta html_world.json en el almacén (correr Daily_Dashboard/html_world_sync.py --upload)');
    }
  } catch (e) { log({ level: 'error', msg: 'html-world: sin html_world.json', error: e.message }); faltantes.push('html_world.json: ' + e.message); }
  // Base gestión (fecha de reserva) de la Pestaña 1: daily_b2b_data.json, que se actualiza solo con "Actualizar reales"
  if (ucFinal) {
    try {
      out.gestion = gestionApi(fileStore, { ultimoCerrado: ucFinal, org });
      if (!out.gestion.disponible) faltantes.push('Toggle base gestión deshabilitado: ' + out.gestion.motivo);
      else {
        const gm = out.gestion.meta;
        // Solo lo que falta de verdad (la descripción de la base va en la nota del tablero): sin OC por fecha de reserva, cobertura de escenarios
        faltantes.push('Base gestión (fecha de reserva): no hay OC por fecha de reserva (se muestra el FVM)');
        const bgt = (gm.escenarios && gm.escenarios.bgt) || [];
        const fyMeses = Array.from({ length: 12 }, (_, i) => ymFiscal(FY_INI, i));
        const sinBgt = fyMeses.filter((m) => !bgt.includes(m));
        if (sinBgt.length) faltantes.push(`Base gestión: el Daily no trae Budget por fecha de reserva en ${sinBgt.length <= 4 ? sinBgt.join(", ") : `${sinBgt.length} meses del FY27 (${sinBgt[0]} … ${sinBgt[sinBgt.length - 1]})`} (b2b_budget_gd): esos meses quedan en 0`);
        for (const a of gm.avisos) faltantes.push('Base gestión: ' + a);
      }
    } catch (e) { log({ level: 'error', msg: 'html-world: sin base gestión', error: e.message }); out.gestion = { disponible: false, motivo: e.message }; faltantes.push('Toggle base gestión deshabilitado: ' + e.message); }
  }
  if (out.organic && out.organic.disponible && org) out.organic.sinTc = [...org.sinTc].sort();
  return out;
}

module.exports = { htmlWorldApi, agregar, idxFiscal, PAIS };
