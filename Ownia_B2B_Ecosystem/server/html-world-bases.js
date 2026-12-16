'use strict';
// Bases alternativas de la Pestaña 1 (y 7) de HTML WORLD (2026-12-16). Todo se arma en cada pedido desde fuentes que se actualizan solas:
// - Gestión (fecha de reserva): daily_b2b_data.json de la carpeta del Daily (lo sube daily_sync.py en cada "Actualizar reales" y lo espeja
//   el server), bloques b2b_gd (año en curso) + b2b_gd_ly (año anterior), parent_channel = 'Agencias afiliadas' (= HTML). Escenarios del mismo
//   json: b2b_budget_gd, b2b_forecast_gd, b2b_runrate_gd, b2b_lastrunrate_gd. No hay OC por fecha de reserva: va el FVM (margen) en su lugar.
// - Organic: USD nominal × TC real del mes / TC Budget FY27 del mes, por país (regla del OKR / Daily: applyOrganicOKR_). Los TC salen de la
//   tabla de FX del consolidador (pnl-fuente canon().fx, fxParaOrganic): ACT hasta el cierre, RR después; FC1 con su TC Forecast, LRR / RR con
//   el suyo. El LY se lleva al TC Budget del mismo mes fiscal del FY27 (así el YoY organic es el mismo que el del Hub, CY a TC LY). Países
//   sin TC (Other Countries, Paraguay) quedan nominales; OPS + RG usa el TC de Brasil (regla del OKR).
const DAILY_FOLDER_ID = '1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh';
const FY_INI = 2026;   // FY27 arranca en abr-26

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
// Mes fiscal i (abr = 0) del FY que empieza en fyIni → 'AAAA-MM'
const ymFiscal = (fyIni, i) => { const t = (fyIni * 12 + 3) + i; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const finDeMes = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);
const idxCierre = (uc) => (uc && /^\d{4}-\d{2}/.test(uc) ? Math.min(12, Math.max(0, (+uc.slice(0, 4) - FY_INI) * 12 + (+uc.slice(5, 7) - 4) + 1)) : 0);

// ---------------------------------------------------------------- organic
// País normalizado (del P&L o del Daily) → país de la tabla de FX. Sin entrada = sin TC (queda nominal).
const FX_PAIS = { brasil: 'brasil', mexico: 'mexico', colombia: 'colombia', argentina: 'argentina', chile: 'chile', peru: 'peru',
  ecuador: 'ecuador', uruguay: 'uruguay', paraguay: 'paraguay', rg: 'brasil' };
const TC_ESC = { act: 'actuals', fc1: 'forecast', lrr: 'lrr', rr: 'rr' };
const BASE_ORGANIC = 'organic (TC Budget FY27)';

/** fx = { actuals, budget, forecast, lrr, rr } con claves 'pais§AAAA-MM' → { conv(paisNorm, ym, esc), sinTc, faltan } o null si no hay TC Budget. */
function crearOrganic(fx) {
  if (!fx || !fx.actuals || !fx.budget || !Object.keys(fx.budget).length || !Object.keys(fx.actuals).length) return null;
  const sinTc = new Set(); const faltan = new Set();
  const lyHasta = `${FY_INI}-04`;
  const conv = (paisNorm, ym, esc) => {
    if (esc === 'bgt') return 1;   // el Budget ya está a TC Budget
    const p = FX_PAIS[paisNorm];
    if (!p || !Object.prototype.hasOwnProperty.call(PAISES_CON_TC(fx), p)) { sinTc.add(paisNorm); return 1; }
    const ly = ym < lyHasta;
    const k = `${p}§${ym}`;
    const kb = ly ? `${p}§${+ym.slice(0, 4) + 1}${ym.slice(4)}` : k;   // LY → TC Budget del mismo mes fiscal del FY27
    const propio = !ly && TC_ESC[esc] && TC_ESC[esc] !== 'actuals' && fx[TC_ESC[esc]] ? fx[TC_ESC[esc]][k] : undefined;
    const ta = propio > 0 ? propio : fx.actuals[k];
    const tb = fx.budget[kb];
    if (!(ta > 0) || !(tb > 0)) { faltan.add(`${p} ${ym}`); return 1; }
    return ta / tb;
  };
  return { conv, sinTc, faltan };
}
const _paises = new WeakMap();
function PAISES_CON_TC(fx) {
  if (!_paises.has(fx)) { const s = {}; for (const k of Object.keys(fx.actuals)) s[k.split('§')[0]] = true; _paises.set(fx, s); }
  return _paises.get(fx);
}

// ---------------------------------------------------------------- gestión (Daily)
// País del Daily → país del tablero (misma regla que html_world.json: Otros = Other Countries + Ecuador + Uruguay + Paraguay)
const PAIS_DAILY = { argentina: 'Argentina', brasil: 'Brasil', chile: 'Chile', colombia: 'Colombia', mexico: 'México', peru: 'Perú',
  'other countries': 'Otros', ecuador: 'Otros', uruguay: 'Otros', paraguay: 'Otros', rg: 'OPS+RG' };
const CANAL_HTML = 'agencias afiliadas';
const ESC_DAILY = { bgt: 'b2b_budget_gd', fc1: 'b2b_forecast_gd', rr: 'b2b_runrate_gd', lrr: 'b2b_lastrunrate_gd' };
// [clave del tablero, índice en el acumulado]; 'oc' lleva el FVM (no hay OC por fecha de reserva)
const MET = [['ord', 0], ['gb', 1], ['nr', 2], ['oc', 3]];

/** daily_b2b_data.json (objeto) → acumulados por país normalizado y mes: { hasta, generado, act, esc: {bgt, fc1, rr, lrr} }. */
function leerDaily(j) {
  if (!j || !j.b2b_gd || !Array.isArray(j.b2b_gd.rows)) throw new Error('daily_b2b_data.json no trae el bloque b2b_gd');
  const acc = (dst, pais, ym, o, g, n, f) => {
    const p = norm(pais); const d = dst[p] || (dst[p] = {}); const a = d[ym] || (d[ym] = [0, 0, 0, 0]);
    a[0] += +o || 0; a[1] += +g || 0; a[2] += +n || 0; a[3] += +f || 0;
  };
  const act = {};
  const meses = new Set();
  // b2b_gd (año en curso) manda sobre b2b_gd_ly en los meses que se pisan
  for (const r of j.b2b_gd.rows) if (norm(r[3]) === CANAL_HTML) { const ym = String(r[0]).slice(0, 7); meses.add(ym); acc(act, r[1], ym, r[5], r[6], r[7], r[8]); }
  const ly = j.b2b_gd_ly && Array.isArray(j.b2b_gd_ly.rows) ? j.b2b_gd_ly.rows : [];
  for (const r of ly) { const ym = String(r[0]).slice(0, 7); if (!meses.has(ym) && norm(r[3]) === CANAL_HTML) acc(act, r[1], ym, r[5], r[6], r[7], r[8]); }
  const esc = {};
  for (const [k, bloque] of Object.entries(ESC_DAILY)) {
    if (!Array.isArray(j[bloque])) continue;
    esc[k] = {};
    for (const r of j[bloque]) if (norm(r.parent_channel) === CANAL_HTML) acc(esc[k], r.pais, String(r.fecha).slice(0, 7), r.orders, r.gross_bookings, r.net_revenue, r.fvm);
  }
  const m = j.meta || {};
  return { hasta: m.last_actuals_date || null, generado: m.generated_at || null, act, esc };
}

/**
 * Arrays de 12 meses fiscales por país del tablero, mismo contrato que `markets` del P&L (gb27, gb26, gb_bgt, gb_fc1, gb_rr, gb_lrr, ord…, nr…,
 * oc… = FVM). Meses cerrados (< índice de ultimoCerrado) = real de gestión; abiertos = RR del Daily (si no hay, FC1). null = sin dato.
 */
function armarGestion(d, { ultimoCerrado, conv = null } = {}) {
  const closedN = idxCierre(ultimoCerrado);
  const markets = {}; let ops = null; const desconocidos = new Set();
  const fuenteMes = Array(12).fill(null);
  const paises = new Set([...Object.keys(d.act), ...Object.values(d.esc).flatMap((e) => Object.keys(e))]);
  const nuevo = () => { const o = {}; for (const [k] of MET) for (const s of ['27', '26', '_bgt', '_fc1', '_rr', '_lrr']) o[k + s] = Array(12).fill(null); return o; };
  for (const p of paises) {
    const board = PAIS_DAILY[p];
    if (!board) { desconocidos.add(p); continue; }
    const m = board === 'OPS+RG' ? (ops || (ops = nuevo())) : (markets[board] || (markets[board] = nuevo()));
    const get = (src, ym) => (src && src[p] && src[p][ym]) || null;
    const put = (key, i, vals, ym, esc, j) => {
      if (!vals) return;
      const f = j === 0 || !conv ? 1 : conv(p, ym, esc);
      m[key][i] = (m[key][i] || 0) + vals[j] * f;
    };
    for (let i = 0; i < 12; i++) {
      const ym27 = ymFiscal(FY_INI, i), ym26 = ymFiscal(FY_INI - 1, i);
      const a27 = get(d.act, ym27), a26 = get(d.act, ym26);
      const rr = get(d.esc.rr, ym27), fc = get(d.esc.fc1, ym27), lrr = get(d.esc.lrr, ym27), bgt = get(d.esc.bgt, ym27);
      const cerrado = i < closedN;
      for (const [k, j] of MET) {
        if (cerrado) put(k + '27', i, a27, ym27, 'act', j);
        else if (rr) put(k + '27', i, rr, ym27, 'rr', j);
        else put(k + '27', i, fc, ym27, 'fc1', j);
        put(k + '26', i, a26, ym26, 'act', j);
        put(k + '_bgt', i, bgt, ym27, 'bgt', j);
        if (fc) put(k + '_fc1', i, fc, ym27, 'fc1', j); else if (cerrado) put(k + '_fc1', i, a27, ym27, 'act', j);
        if (rr) put(k + '_rr', i, rr, ym27, 'rr', j); else if (cerrado) put(k + '_rr', i, a27, ym27, 'act', j);
        if (lrr) put(k + '_lrr', i, lrr, ym27, 'lrr', j); else if (cerrado) put(k + '_lrr', i, a27, ym27, 'act', j);
      }
      if (cerrado ? a27 : (rr || fc)) fuenteMes[i] = fuenteMes[i] || (cerrado ? 'real' : rr ? 'rr' : 'fc1');
    }
  }
  // Series sin ningún dato fuera (el tablero las muestra "s/d" en vez de 0); el resto con 0 donde ese país no tiene ese mes
  const limpiar = (o) => {
    for (const k of Object.keys(o)) {
      if (o[k].every((v) => v === null)) delete o[k];
      else o[k] = o[k].map((v) => v || 0);
    }
    return o;
  };
  for (const k of Object.keys(markets)) limpiar(markets[k]);
  if (ops) limpiar(ops);
  return { markets, ops: ops && Object.keys(ops).length ? ops : null, fuenteMes, desconocidos: [...desconocidos] };
}

/** Totales HTML (nominal) por mes del real de gestión: para avisar el mes en curso parcial y los meses con real fuera del corte. */
function totalesMes(d, yms) {
  const out = {};
  for (const ym of yms) {
    let t = null;
    for (const p of Object.keys(d.act)) { const a = d.act[p][ym]; if (a) { t = t || [0, 0, 0, 0]; for (let j = 0; j < 4; j++) t[j] += a[j]; } }
    if (t) out[ym] = { ord: Math.round(t[0]), gb: Math.round(t[1]), nr: Math.round(t[2]), fvm: Math.round(t[3]) };
  }
  return out;
}

let CACHE_D = { key: null, d: null };
/** Lee y acumula daily_b2b_data.json del almacén espejado (se refresca solo con la corrida diaria). Cache por versión del archivo. */
function cargarDaily(fileStore) {
  const f = fileStore && fileStore.findByName ? fileStore.findByName(DAILY_FOLDER_ID, 'daily_b2b_data.json')[0] : null;
  if (!f) return null;
  const key = `${f.meta.updatedAt}:${f.meta.sha256 || f.buf.length}`;
  if (CACHE_D.key !== key) CACHE_D = { key, d: leerDaily(JSON.parse(f.buf.toString('utf8'))) };
  return CACHE_D.d;
}

/** Bloque `gestion` del endpoint: { disponible, motivo?, meta, markets, ops, organic? }. */
function gestionApi(fileStore, { ultimoCerrado, org = null } = {}) {
  let d;
  try { d = cargarDaily(fileStore); } catch (e) { return { disponible: false, motivo: 'daily_b2b_data.json ilegible: ' + e.message }; }
  if (!d) return { disponible: false, motivo: 'falta daily_b2b_data.json en el almacén (lo sube "Actualizar reales")' };
  const g = armarGestion(d, { ultimoCerrado });
  if (!Object.keys(g.markets).length) return { disponible: false, motivo: 'daily_b2b_data.json sin filas de Agencias afiliadas' };
  const closedN = idxCierre(ultimoCerrado);
  const hasta = d.hasta ? String(d.hasta).slice(0, 10) : null;
  const ymHasta = hasta ? hasta.slice(0, 7) : null;
  // Meses con real de gestión que el tablero muestra como Run Rate (después del último cierre del P&L), incluido el mes en curso parcial
  const fuera = [];
  for (let i = closedN; i < 12; i++) { const ym = ymFiscal(FY_INI, i); if (ymHasta && ym <= ymHasta) fuera.push(ym); }
  const realFueraDeCorte = totalesMes(d, fuera);
  const parcial = hasta && hasta < finDeMes(ymHasta) ? { mes: ymHasta, hasta } : null;
  const avisos = [];
  const finCierre = ultimoCerrado ? finDeMes(ultimoCerrado.slice(0, 7)) : null;
  if (finCierre && (!hasta || hasta < finCierre)) avisos.push(`daily_b2b_data.json atrasado (real hasta ${hasta || 's/d'}; el último mes cerrado llega a ${finCierre}): el último mes de gestión está incompleto`);
  if (g.desconocidos.length) avisos.push('Países del Daily sin mapear (no suman): ' + g.desconocidos.join(', '));
  const meta = { base: 'gestión (fecha de reserva) · nominal', fuente: 'daily_b2b_data.json (b2b_gd + b2b_gd_ly, Agencias afiliadas)', hasta,
    generado: d.generado, parcial, realFueraDeCorte, fuenteMes: g.fuenteMes, ocEs: 'fvm', ocLabel: 'FVM (margen)',
    escenarios: Object.fromEntries(Object.entries(d.esc).map(([k, e]) => [k, [...new Set(Object.values(e).flatMap((x) => Object.keys(x)))].sort()])), avisos };
  const out = { disponible: true, meta, markets: g.markets, ops: g.ops };
  if (org) {
    const go = armarGestion(d, { ultimoCerrado, conv: org.conv });
    out.organic = { markets: go.markets, ops: go.ops };
  }
  return out;
}

/**
 * Último mes cerrado detectado en el P&L contable: en la tabla del consolidador el ACT FY27 de un mes abierto es el RR copiado. Un mes ya
 * terminado (después de lrrHasta) cuyo ACT difiere del RR vigente tiene real publicado. Solo se confía si en los meses que todavía no
 * terminaron ACT = RR (si no, la regla no vale con esa tabla y devuelve null con el motivo). Solo lo usa HTML WORLD.
 */
function detectarCierre(pnlFuente, { hoy = new Date().toISOString().slice(0, 10) } = {}) {
  const bl = pnlFuente.serie && pnlFuente.serie('bl'); const rr = pnlFuente.serie && pnlFuente.serie('rrv');
  if (!bl || !rr) return { mes: null, motivo: 'sin series ACT / RR' };
  const gbMes = (s) => {
    const c = Object.fromEntries(s.cols.map((n, i) => [n, i])); const out = {};
    for (const r of s.rows) if (norm(r[c['P&L N3']]) === 'gross bookings') { const f = String(r[c.Fecha]).slice(0, 10); out[f] = (out[f] || 0) + (Number(r[c['Monto USD']]) || 0); }
    return out;
  };
  const A = gbMes(bl), R = gbMes(rr);
  const desde = String(pnlFuente.lrrHasta || '').slice(0, 10);
  const meses = Object.keys(R).filter((f) => f > desde && A[f] !== undefined).sort();
  const igual = (f) => Math.abs(A[f] - R[f]) <= 1e-6 * Math.max(1, Math.abs(R[f]));
  const abiertos = meses.filter((f) => finDeMes(f.slice(0, 7)) >= hoy);
  if (!abiertos.length) return { mes: null, motivo: 'no hay meses abiertos para validar la regla ACT = RR' };
  if (!abiertos.every(igual)) return { mes: null, motivo: 'el ACT de los meses abiertos no es el RR: la detección no es confiable' };
  let mes = null;
  for (const f of meses) { if (finDeMes(f.slice(0, 7)) >= hoy || igual(f)) break; mes = f; }
  return { mes, motivo: mes ? null : 'ningún mes terminado con real distinto del RR' };
}

module.exports = { crearOrganic, leerDaily, armarGestion, gestionApi, detectarCierre, ymFiscal, idxCierre, BASE_ORGANIC, FY_INI };
