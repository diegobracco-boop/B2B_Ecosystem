// ============================================================
// Codigo_krs_rr.js — P&L Dashboard (Hub) · ventana "KRs HTML" del OKR Status (botón "Ver detalle", public/hub-krs-rr.js)
// 2026-11-27: nació gestional (RR del Daily vs Budget managerial, como el Status KRs H2 del Tracker).
// 2026-11-30 (pedido de tomas.rombola): pasa a CONTABLE, los mismos números que la tabla del OKR Status en modo HTML
// (_okrHtmlContable_ de dashboard.html):
//   Net Revenue y Operating Contribution HTML → base contable del Hub (readJson_ de JSON_IDS.baseline / budget / ly: en Ownia la
//     tabla del consolidador, ver server/gas-extras/hub-consolidador.js): real cerrado hasta LAST_ACTUALS_YM + Run Rate de conso
//     después; Budget = budget.json; LY = actuals_previos_fy26.json. Canal HTML = lob b2b · canal min. OC = calcOC (NR + COR + S&M).
//   New Product Growth HTML (estimado) → OKR_H2_FY27.json (readOKRH2Json_, KR 'new product growth html' de 'b2b html'), sin LY.
//   Accelerate Recurrence → gestional por definición (recurrencia_b2b.json + target de Input_OKR), igual que en la tabla y en el Tracker.
// Organic (switch, YES por default): real/RR × TC Actuals / TC Budget (applyOrganic_ 'budget', como getAllData con Goal Budget);
//   el YoY con la base a TC Actuals LY (applyOrganic_ 'ly'); Budget y LY nominales. NPG: applyOrganicOKR_ (como getOKRData).
// Solo se usa en Ownia: el Apps Script del Hub está congelado desde 2026-10-23 (sin clasp push).
//
// ⚠ SYNC con Daily_Dashboard/tracker.html: grupos de país (FVM_DETAIL), okrScore_/realScore_/cumplRatio y Accelerate Recurrence
// están COPIADOS acá (proyectos separados). test_krsHtmlRR.js compara las copias y falla si se desincronizan.

var KRS_RR_DAILY_FOLDER_ID    = '1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh';   // carpeta DailyDashboard (DRIVE_FOLDER_ID del Daily)
var KRS_RR_INPUT_OKR_SHEET_ID = '1RVmTXDyyugCUXJ0f6JG_croNxWNLlOLm4eAs8F52u2c';   // "Input dashboard B2B+WLs" → Input_OKR
var KRS_RR_FILES = { recur: 'recurrencia_b2b.json' };

// ── Copias del Tracker (SYNC con Daily_Dashboard/tracker.html) ───────────────────────────────────────────
// FVM_DETAIL (filas de los recuadros por país; RG = ajuste COI Brasil, va con Brasil)
var KRS_RR_DETAIL = [
  { name: 'Brasil',       pais: ['Brasil', 'RG'] },
  { name: 'Mexico',       pais: ['Mexico'] },
  { name: 'Globales',     pais: ['Other Countries'] },
  { name: 'Argentina',    pais: ['Argentina'] },
  { name: 'Colombia',     pais: ['Colombia'] },
  { name: 'Chile',        pais: ['Chile'] },
  { name: 'Peru',         pais: ['Peru'] },
  { name: 'Ecua/Uru/Par', pais: ['Ecuador', 'Uruguay', 'Paraguay'] }
];
// okrScore_ (piso 70% → 0, techo 130%: solo para ponderar el OVERALL) / realScore_ (lo que se muestra) / cumplRatio
function okrScore_(act, bud){
  if(act===null||act===undefined||bud===null||bud===undefined||!bud) return null;
  var r=act/bud;
  if(!isFinite(r)) return null;
  return r<0.70 ? 0 : Math.min(r,1.30);
}
function realScore_(act, bud){
  if(act===null||act===undefined||bud===null||bud===undefined||!bud) return null;
  var r=act/bud;
  if(!isFinite(r)) return null;
  return Math.min(r,1.30);
}
function cumplRatio(act, goal) {
  if (act === null || act === undefined || !goal) return null;
  return 1 + (act - goal) / Math.abs(goal);
}
// Pesos del bloque HTML del OKR Status (OKR_CONFIG_H2 'b2b html' / _okrHtmlContable_): NR 30, OC 20, NPG 15, Recurrence 15.
var KRS_RR_W = { nr: 0.30, oc: 0.20, np: 0.15, recur: 0.15 };

// Accelerate Recurrence: recurH2_ / recurTarget_ / recurCumpl_ / recurWeekLbl_ del Tracker
function normPais_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
}
function recurH2_(rows, krYM) {
  rows = (rows || []).filter(function(r){ return r.mes_comercial === krYM; });
  if (!rows.length) return null;
  var cierre  = rows.filter(function(r){ return +r.es_cierre_mes === 1 && r.estado === 'CIERRE'; });
  var cerradas = rows.filter(function(r){ return r.estado === 'CIERRE'; });
  var pool = cierre.length ? cierre : (cerradas.length ? cerradas : rows);
  var sem = pool.reduce(function(m, r){ return Math.max(m, +r.semana_del_mes || 0); }, 0);
  var wk = pool.filter(function(r){ return (+r.semana_del_mes || 0) === sem; });
  var byPais = {}, tot = { mtd: 0, roll: 0 };
  wk.forEach(function(r){
    var k = normPais_(r.pais);
    byPais[k] = byPais[k] || { pais: r.pais, mtd: 0, roll: 0 };
    byPais[k].mtd  += +r.mtd_frecuentes_vivas  || 0;
    byPais[k].roll += +r.roll_frecuentes_vivas || 0;
    tot.mtd  += +r.mtd_frecuentes_vivas  || 0;
    tot.roll += +r.roll_frecuentes_vivas || 0;
  });
  var parcial = null;
  if (!cierre.length) {
    var ec = rows.filter(function(r){
      var s = +r.semana_del_mes || 0;
      return r.estado === 'EN_CURSO' && s >= 3 && s > sem;
    });
    if (ec.length) {
      parcial = { semana: +ec[0].semana_del_mes, foto: ec[0].fecha_foto, total: 0 };
      ec.forEach(function(r){
        var k = normPais_(r.pais), v = +r.mtd_frecuentes_vivas || 0;
        byPais[k] = byPais[k] || { pais: r.pais, mtd: 0, roll: 0 };
        byPais[k].pmtd = (byPais[k].pmtd || 0) + v;
        parcial.total += v;
      });
      tot.pmtd = parcial.total;
    }
  }
  var w0 = wk[0];
  return { semana: sem, semanas: +w0.semanas_del_mes || null, desde: w0.semana_desde, hasta: w0.semana_hasta,
           estado: w0.estado, cierreMes: cierre.length > 0, byPais: byPais, total: tot, parcial: parcial };
}
function recurTarget_(targets, krYM, paisNames) {
  var rp = targets && targets[krYM];
  if (!rp) return null;
  var want = (paisNames || ['Total']).map(normPais_);
  var s = 0, any = false;
  Object.keys(rp).forEach(function(k){
    if (want.indexOf(normPais_(k)) !== -1) { s += +rp[k] || 0; any = true; }
  });
  return any ? s : null;
}
function recurCumpl_(mtd, roll, target, preferRoll) {
  var cMtd  = realScore_(mtd, target);
  var cRoll = realScore_(roll, target);
  var useRoll = cRoll !== null && (cMtd === 0 || (!!preferRoll && roll > 0));
  return { mtd: cMtd, roll: cRoll, shown: useRoll ? cRoll : cMtd, useRoll: useRoll,
           score: okrScore_(useRoll ? roll : mtd, target) };
}
function recurWeekLbl_(rec) {
  function dm(s){ return s ? s.substring(8, 10) + '/' + s.substring(5, 7) : ''; }
  return 'Semana ' + rec.semana + (rec.semanas ? '/' + rec.semanas : '') + ' (' + dm(rec.desde) + '–' + dm(rec.hasta) + ')' +
         (rec.cierreMes ? ' · foto de cierre del mes' : rec.estado === 'CIERRE' ? '' : ' · en curso');
}
// ── fin de las copias del Tracker ─────────────────────────────────────────────────────────────────────

function _krsShiftYm_(ym, dy) { return (+ym.substring(0, 4) + dy) + ym.substring(4); }
// País normalizado para cruzar fuentes: el cubo del Hub trae 'other countries' (_PAIS_VALUE_NORM_), OKR_H2 'others countries'.
function krsPaisKey_(p) { var s = normPais_(p); return s === 'others countries' ? 'other countries' : s; }

/**
 * Cálculo puro de la vista (sin Drive): testeable en Node (test_krsHtmlRR.js).
 * inp = { ym, yms, estado, cells, lyAvailable, recurRows, recurState, targets, targetsState, targetsErr }
 *   ym = el último mes elegido (Recurrence es un stock: se muestra el de ese mes); yms = todos los meses elegidos (cells ya acumuladas).
 *   cells = { nr | oc | np: { pais: { act, actY, bud, ly } } }: act = real/RR del mes (organic si aplica), actY = el mismo a TC
 *   Actuals LY (para el YoY; si falta, act), bud = Budget del mes, ly = real del mismo mes del año anterior.
 *   lyAvailable = { nr, oc, np }: si la fuente trae el LY del mes (si no, el YoY de ese KR queda en "—").
 * Montos en USD tal cual (el front formatea en $M / $K).
 */
function computeKRsHtmlCont_(inp) {
  var ym = inp.ym, lyYm = _krsShiftYm_(ym, -1), cells = inp.cells || {}, lyAv = inp.lyAvailable || {};
  function metric(k, paisList) {
    var c = cells[k] || {}, want = paisList ? paisList.map(krsPaisKey_) : null;
    var o = { rr: 0, rrY: 0, bud: 0, ly: 0 };
    Object.keys(c).forEach(function(p) {
      if (want && want.indexOf(krsPaisKey_(p)) === -1) return;
      var x = c[p];
      o.rr += x.act || 0;
      o.rrY += (x.actY !== undefined && x.actY !== null ? x.actY : x.act) || 0;
      o.bud += x.bud || 0;
      o.ly += x.ly || 0;
    });
    if (!lyAv[k]) o.ly = null;
    return o;
  }

  var defs = [
    { k: 'nr', name: 'Net Revenues $M (HTML)',                 unit: '$M' },
    { k: 'oc', name: 'Operating Contribution $K (HTML)',       unit: '$Kint' },
    { k: 'np', name: 'New Product Growth $K (HTML, estimado)', unit: '$Kint' }
  ];
  var krs = defs.map(function(d) {
    var m = metric(d.k, null);
    return { k: d.k, name: d.name, unit: d.unit, peso: KRS_RR_W[d.k], rr: m.rr, bud: m.bud,
             cumpl: realScore_(m.rr, m.bud), score: okrScore_(m.rr, m.bud) };
  });

  // Recuadros por país (como renderStatusKRsH2DetailBoxes_ del Tracker; RG = ajuste COI Brasil, va con Brasil)
  function rowStat(r) {
    var hasLY = r.ly !== null && r.ly !== undefined && r.ly > 0;
    return { c: cumplRatio(r.rr, r.bud),
             yoy: hasLY ? (r.rrY / r.ly - 1) : null,
             yb: (hasLY && r.bud) ? (r.bud / r.ly - 1) : null };
  }
  var boxes = defs.map(function(d) {
    var rows = KRS_RR_DETAIL.map(function(def) {
      var m = metric(d.k, def.pais);
      var x = { name: def.name, rr: m.rr, rrY: m.rrY, bud: m.bud, ly: m.ly };
      var s = rowStat(x);
      x.c = s.c; x.yoy = s.yoy; x.yb = s.yb;
      return x;
    });
    var tRR = 0, tRRY = 0, tBud = 0, tLY = 0, hLY = false;
    rows.forEach(function(r) { tRR += r.rr; tRRY += r.rrY; tBud += r.bud; if (r.ly != null) { tLY += r.ly; hLY = true; } });
    var total = { rr: tRR, bud: tBud, ly: hLY ? tLY : null,
                  c: tBud ? Math.min(cumplRatio(tRR, tBud), 1.30) : null,
                  yoy: (hLY && tLY > 0) ? (tRRY / tLY - 1) : null,
                  yb: (tBud && hLY && tLY > 0) ? (tBud / tLY - 1) : null };
    // Peso = participación del país en el total del canal; "—" si el total <= 0 o los negativos pesan > 10% de lo positivo
    var posSum = 0, negSum = 0;
    rows.forEach(function(r){ if (r.rr > 0) posSum += r.rr; else if (r.rr < 0) negSum -= r.rr; });
    var pesoOk = total.rr > 0 && negSum <= 0.1 * posSum;
    rows.forEach(function(r) { r.peso = pesoOk ? r.rr / total.rr : null; });
    total.peso = pesoOk ? 1 : null;
    return { k: d.k, title: d.name, unit: d.unit, pesoOk: pesoOk, total: total, rows: rows };
  });

  // Conciliación: los recuadros suman solo KRS_RR_DETAIL (un país fuera de la lista haría que el TOTAL no dé el de la tabla)
  var warnings = [], detPais = {}, sinRecuadro = {};
  KRS_RR_DETAIL.forEach(function(d){ d.pais.forEach(function(p){ detPais[krsPaisKey_(p)] = 1; }); });
  defs.forEach(function(d) {
    var c = cells[d.k] || {};
    Object.keys(c).forEach(function(p) {
      var x = c[p];
      if ((x.act || x.bud) && !detPais[krsPaisKey_(p)]) sinRecuadro[p || '(sin país)'] = 1;
    });
  });
  if (Object.keys(sinRecuadro).length) warnings.push('países sin recuadro (el TOTAL por país no da el de la tabla): ' + Object.keys(sinRecuadro).join(', '));
  var anyAct = Object.keys(cells.nr || {}).some(function(p){ return cells.nr[p].act; });
  var anyBud = Object.keys(cells.nr || {}).some(function(p){ return cells.nr[p].bud; });
  var ymsTxt = (inp.yms && inp.yms.length ? inp.yms : [ym]).join(', ');
  if (!anyAct) warnings.push('la base contable no trae real ni Run Rate de HTML para ' + ymsTxt);
  if (!anyBud) warnings.push('el Budget contable no trae HTML para ' + ymsTxt);
  if (inp.npError) warnings.push('New Product Growth sin datos: ' + inp.npError);

  // Accelerate Recurrence (HTML): el mismo número que muestra el Tracker para el mes (Rolling L4W vs Target mientras el mes no cerró)
  var recur = { state: inp.recurState || 'ok', targetsState: inp.targetsState || 'ok', targetsErr: inp.targetsErr || '' };
  var rec = recur.state === 'ok' ? recurH2_(inp.recurRows, ym) : null;
  var recTgt = recur.targetsState === 'ok' ? recurTarget_(inp.targets, ym, null) : null;
  if (rec) {
    var rc = recurCumpl_(rec.total.mtd, rec.total.roll, recTgt, !rec.cierreMes);
    recur.week = recurWeekLbl_(rec);
    recur.cierreMes = rec.cierreMes;
    recur.total = rec.total;
    recur.parcial = rec.parcial;
    recur.target = recTgt;
    recur.cumpl = rc;
    // Recuadro (recurDetailBox_): País | Rolling L4W | % Cumpl. (Rolling vs Target) | Target
    var used = {}, rows = [];
    var tgtKeys = Object.keys((inp.targets && inp.targets[ym]) || {}).filter(function(k){ return normPais_(k) !== 'total'; });
    var rowFor = function(name, paisNames) {
      var d = { mtd: 0, roll: 0, pmtd: 0 }, any = false, seen = {};
      paisNames.forEach(function(p){
        var k = normPais_(p), x = rec.byPais[k];
        if (seen[k]) return;
        seen[k] = used[k] = 1;
        if (x) { d.mtd += x.mtd; d.roll += x.roll; d.pmtd += x.pmtd || 0; any = true; }
      });
      var tgt = recurTarget_(inp.targets, ym, paisNames);
      if (any || tgt !== null) {
        var dd = any ? d : { mtd: null, roll: null, pmtd: null };
        rows.push({ name: name, roll: dd.roll, target: tgt, c: recurCumpl_(dd.mtd, dd.roll, tgt).roll });
      }
    };
    KRS_RR_DETAIL.forEach(function(def){ rowFor(def.name, def.pais.concat([def.name])); });
    Object.keys(rec.byPais).forEach(function(k){ if (!used[k]) rowFor(rec.byPais[k].pais, [rec.byPais[k].pais]); });
    tgtKeys.forEach(function(k){ if (!used[normPais_(k)]) rowFor(k, [k]); });
    recur.rows = rows;
    recur.totalRow = { roll: rec.total.roll, target: recTgt, c: recurCumpl_(rec.total.mtd, rec.total.roll, recTgt).roll };
  }

  // OVERALL ponderado (okrScore_: <70% = 0, tope 130%), normalizado sobre los KRs con cumplimiento (Recurrence si tiene dato y target)
  var parts = krs.map(function(k){ return [k.score, k.peso]; });
  var recScore = (recur.cumpl && recur.cumpl.score !== undefined) ? recur.cumpl.score : null;
  parts.push([recScore, KRS_RR_W.recur]);
  var wSum = 0, wC = 0;
  parts.forEach(function(p){ if (p[0] !== null) { wSum += p[1]; wC += p[0] * p[1]; } });
  var overall = { value: wSum > 0 ? Math.min(wC / wSum, 1.30) : null, pesoSum: wSum, exclRecur: recScore === null };

  return { ym: ym, yms: (inp.yms && inp.yms.length ? inp.yms : [ym]), lyYm: lyYm, estado: inp.estado || '', lyAvailable: !!(lyAv.nr || lyAv.oc),
           krs: krs, boxes: boxes, recur: recur, overall: overall, warnings: warnings };
}

// ── Lectura (Drive) ─────────────────────────────────────────────────────────────────────────────────
function _krsRows_(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  if (!v.cols || !v.rows) return [];
  return v.rows.map(function(r) { var o = {}; v.cols.forEach(function(c, i) { o[c] = r[i]; }); return o; });
}
function _krsFile_(folder, name, required) {
  var it = folder.getFilesByName(name);
  if (!it.hasNext()) { if (required) throw new Error('No encontrado en Drive: ' + name + ' (carpeta del Daily)'); return null; }
  return it.next();
}
var _KRS_REC_MEMO_ = null;
function krsRRRecur_() {
  try {
    var f = _krsFile_(DriveApp.getFolderById(KRS_RR_DAILY_FOLDER_ID), KRS_RR_FILES.recur, false);
    if (!f) return { state: 'error', rows: null };
    var key = f.getLastUpdated().getTime();
    if (_KRS_REC_MEMO_ && _KRS_REC_MEMO_.key === key) return _KRS_REC_MEMO_.v;
    var v = { state: 'ok', rows: _krsRows_(JSON.parse(f.getBlob().getDataAsString())) };
    _KRS_REC_MEMO_ = { key: key, v: v };
    return v;
  } catch (e) { return { state: 'error', rows: null }; }
}

// Target de Accelerate Recurrence: COPIA de getRecurTargets / repartirNoGestionadas_ / RECUR_NOGEST_PESOS de
// Daily_Dashboard/Codigo.js (SYNC: si cambia allá, cambiar acá).
var KRS_RR_NOGEST_PESOS = {
  '2026-10': { 'Brasil': 382, 'Mexico': 8,  'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 },
  '2026-11': { 'Brasil': 380, 'Mexico': 11, 'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 },
  '2026-12': { 'Brasil': 376, 'Mexico': 10, 'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 },
  '2027-01': { 'Brasil': 383, 'Mexico': 11, 'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 },
  '2027-02': { 'Brasil': 378, 'Mexico': 10, 'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 },
  '2027-03': { 'Brasil': 383, 'Mexico': 11, 'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 }
};
var KRS_RR_PAIS_ALIAS = { 'other countries': ['other countries', 'globales'] };
function krsRRRepartirNoGest_(rp, ym) {
  var ngKey = Object.keys(rp).filter(function(k) { return normPais_(k) === 'no gestionadas'; })[0];
  if (!ngKey) return;
  var total = +rp[ngKey] || 0;
  delete rp[ngKey];
  var meses = Object.keys(KRS_RR_NOGEST_PESOS).sort(), mes = meses[0];
  meses.forEach(function(m) { if (m <= ym) mes = m; });
  var pesos = KRS_RR_NOGEST_PESOS[mes], paises = Object.keys(pesos);
  var suma = paises.reduce(function(s, p) { return s + pesos[p]; }, 0);
  if (!total || !suma) return;
  var partes = paises.map(function(p) { var x = total * pesos[p] / suma; return { p: p, n: Math.floor(x), r: x - Math.floor(x) }; });
  var falta = Math.round(total) - partes.reduce(function(s, x) { return s + x.n; }, 0);
  partes.slice().sort(function(a, b) { return b.r - a.r; }).slice(0, Math.max(0, falta)).forEach(function(x) { x.n++; });
  partes.forEach(function(x) {
    var alias = KRS_RR_PAIS_ALIAS[normPais_(x.p)] || [normPais_(x.p)];
    var k = Object.keys(rp).filter(function(kk) { return alias.indexOf(normPais_(kk)) !== -1; })[0] || x.p;
    rp[k] = (+rp[k] || 0) + x.n;
  });
}
function krsRRParseTargets_(vals) {
  var h = vals[0].map(function(x) { return String(x).trim().toLowerCase(); });
  var iP = h.indexOf('periodo'), iE = h.indexOf('escenario'), iL = h.indexOf('lob'), iPa = h.indexOf('pais'),
      iPr = h.indexOf('producto'), iK = h.indexOf('kr'), iV = h.indexOf('valor');
  var out = {};
  vals.slice(1).forEach(function(r) {
    if (String(r[iK]).trim().toLowerCase() !== 'accelerate recurrence') return;
    if (String(r[iL]).trim().toLowerCase() !== 'b2b') return;
    if (String(r[iE]).toLowerCase().indexOf('budget') < 0) return;
    if (String(r[iPr]).trim().toLowerCase() !== 'total') return;
    var p = r[iP], ym;
    if (p instanceof Date || (p && typeof p.getTime === 'function')) ym = Utilities.formatDate(p, 'America/Argentina/Buenos_Aires', 'yyyy-MM');
    else { var m = String(p).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (!m) return; ym = m[3] + '-' + ('0' + m[2]).slice(-2); }
    var v = typeof r[iV] === 'number' ? r[iV] : Number(String(r[iV]).replace(/\./g, '').replace(',', '.'));
    if (r[iV] === '' || isNaN(v)) return;
    var pais = String(r[iPa]).trim() || 'Total';
    out[ym] = out[ym] || {};
    out[ym][pais] = v;
  });
  Object.keys(out).forEach(function(ym) { krsRRRepartirNoGest_(out[ym], ym); });
  return out;
}
var _KRS_TGT_MEMO_ = null;
function krsRRTargets_() {
  try {
    var key = 0;
    try { key = DriveApp.getFileById(KRS_RR_INPUT_OKR_SHEET_ID).getLastUpdated().getTime(); } catch (e) { key = 0; }
    if (key && _KRS_TGT_MEMO_ && _KRS_TGT_MEMO_.key === key) return _KRS_TGT_MEMO_.v;
    var vals = SpreadsheetApp.openById(KRS_RR_INPUT_OKR_SHEET_ID).getSheetByName('Input_OKR').getDataRange().getValues();
    var v = { state: 'ok', targets: krsRRParseTargets_(vals), err: '' };
    if (key) _KRS_TGT_MEMO_ = { key: key, v: v };
    return v;
  } catch (e) { return { state: 'error', targets: null, err: (e && e.message) || String(e) }; }
}

// ── Base contable (cubo del Hub) ────────────────────────────────────────────────────────────────────
// { pais: { nr, oc } } del canal HTML (lob b2b · canal min) en el mes, desde un mapa de buildMap_ (claves ya normalizadas).
function krsContByPais_(mapData, ym) {
  var acc = {};
  (queryIndex_(mapData.map).byYm[ym] || []).forEach(function(e) {
    if (e.lob !== 'b2b' || e.can !== 'min') return;
    var o = acc[e.pai] || (acc[e.pai] = { 'net revenue': 0, 'cost of revenue': 0, 'sales & marketing': 0 });
    if (Object.prototype.hasOwnProperty.call(o, e.n3)) o[e.n3] += e.v;
  });
  var out = {};
  Object.keys(acc).forEach(function(p) { out[p] = { nr: acc[p]['net revenue'], oc: calcOC(acc[p]) }; });
  return out;
}
// { pais: { act, bud } } de New Product Growth HTML (estimado) en el mes, desde las filas de readOKRH2Json_ (Pais = Total afuera).
function krsNpgByPais_(rows, ym) {
  var out = {};
  (rows || []).forEach(function(r) {
    if (r.ym !== ym || r.lob !== 'b2b html' || r.kr !== 'new product growth html') return;
    var p = krsPaisKey_(r.pais);
    if (!p || p === 'total') return;
    var o = out[p] || (out[p] = { act: 0, bud: 0 });
    if (r.escenario === 'run rate/actuals') o.act += r.valor;
    else if (r.escenario === 'budget') o.bud += r.valor;
  });
  return out;
}

// Suma una fuente { pais: { … } } a las celdas: cells[k][pais][campo] += src[pais][from].
function krsAddCells_(cells, k, src, campo, from) {
  Object.keys(src || {}).forEach(function(p) {
    var c = cells[k][p] || (cells[k][p] = { act: 0, actY: 0, bud: 0, ly: 0 });
    c[campo] += src[p][from] || 0;
  });
}
// Meses elegidos: los de H2 que vengan (string 'YYYY-MM' o array), sin repetir y en orden; ninguno válido → mes en curso o el primero.
function krsMesesSel_(ym, months, cur) {
  var pedidos = Array.isArray(ym) ? ym : (ym ? [ym] : []);
  var sel = months.filter(function(m) { return pedidos.indexOf(m) !== -1; });
  return sel.length ? sel : [months.indexOf(cur) !== -1 ? cur : months[0]];
}

/**
 * Endpoint de la ventana "KRs HTML" (google.script.run desde public/hub-krs-rr.js, Ownia). Contable (ver encabezado).
 * ym: 'YYYY-MM' o array de meses de H2 (2026-11-30: varios meses → montos acumulados; Recurrence = el último mes elegido).
 * organic: bool (default true).
 */
function getKRsHtmlRR(ym, organic) {
  var t0 = Date.now();
  var months = fyMonths_().slice(6, 12);   // H2: oct … mar
  var cur = Utilities.formatDate(new Date(), 'America/Argentina/Buenos_Aires', 'yyyy-MM');
  var yms = krsMesesSel_(ym, months, cur), last = yms[yms.length - 1];

  var blRows = readJson_(JSON_IDS.baseline), budRows = readJson_(JSON_IDS.budget), lyRows = readJson_(JSON_IDS.ly);
  var org = { on: organic !== false, missing: [], error: '' }, miss = {};
  var blB = blRows, blY = blRows;
  if (org.on) {
    try {
      var oB = applyOrganic_(blRows, 'budget', 'actuals'), oY = applyOrganic_(blRows, 'ly', 'actuals');
      blB = oB.rows; blY = oY.rows;
      oB.missing.concat(oY.missing).forEach(function(k) { miss[k] = 1; });
    } catch (e) { org.on = false; org.error = 'No se pudo leer el archivo de tipos de cambio: ' + ((e && e.message) || e); }
  }
  var mB = buildMap_(blB), mY = org.on ? buildMap_(blY) : mB, mBud = buildMap_(budRows), mLy = buildMap_(lyRows);
  var cells = { nr: {}, oc: {}, np: {} }, lyTodos = true;
  yms.forEach(function(m) {
    var act = krsContByPais_(mB, m), actY = org.on ? krsContByPais_(mY, m) : act;
    var bud = krsContByPais_(mBud, m), ly = krsContByPais_(mLy, _krsShiftYm_(m, -1));
    if (!Object.keys(ly).length) lyTodos = false;   // el YoY de un acumulado solo vale si están todos los meses LY
    ['nr', 'oc'].forEach(function(k) {
      krsAddCells_(cells, k, act, 'act', k); krsAddCells_(cells, k, actY, 'actY', k);
      krsAddCells_(cells, k, bud, 'bud', k); krsAddCells_(cells, k, ly, 'ly', k);
    });
  });

  // New Product Growth HTML (estimado): OKR_H2_FY27.json, la misma fila que la tabla del OKR Status
  var npError = '', okrGen = '';
  try {
    var okrRows = readOKRH2Json_();
    if (org.on) { var oo = applyOrganicOKR_(okrRows); okrRows = oo.rows; oo.missing.forEach(function(k) { miss[k] = 1; }); }
    yms.forEach(function(m) {
      var np = krsNpgByPais_(okrRows, m);
      krsAddCells_(cells, 'np', np, 'act', 'act'); krsAddCells_(cells, 'np', np, 'actY', 'act'); krsAddCells_(cells, 'np', np, 'bud', 'bud');
    });
    try { okrGen = Utilities.formatDate(DriveApp.getFileById(OKR_H2_FILE_ID).getLastUpdated(), 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd HH:mm'); } catch (e2) { okrGen = ''; }
  } catch (e) { npError = (e && e.message) || String(e); }
  org.missing = Object.keys(miss).sort();

  var nReal = yms.filter(function(m) { return m <= LAST_ACTUALS_YM; }).length;
  var rec = krsRRRecur_(), tg = krsRRTargets_();
  var res = computeKRsHtmlCont_({ ym: last, yms: yms, estado: nReal === yms.length ? 'real' : (nReal ? 'mix' : 'rr'), cells: cells,
    lyAvailable: { nr: lyTodos, oc: lyTodos, np: false }, npError: npError,
    recurRows: rec.rows, recurState: rec.state, targets: tg.targets, targetsState: tg.state, targetsErr: tg.err });
  var fuente = '';
  try { fuente = (typeof __owniaPnlCanon_ === 'function' && __owniaPnlCanon_()) ? 'consolidador' : 'Drive'; } catch (e) { fuente = 'Drive'; }
  res.months = months;
  res.currentYm = cur;
  res.organic = org;
  res.meta = { fuente: fuente, lastActuals: LAST_ACTUALS_YM, okrGenerado: okrGen, ms: Date.now() - t0 };
  return res;
}
