// ════════════════════════════════════════════════════════════════
//  B2B + B2B2C Dashboard — Apps Script Backend
// ════════════════════════════════════════════════════════════════

// Spreadsheet usado únicamente para leer la tab "Organigrama"
var SPREADSHEET_ID = '1RVmTXDyyugCUXJ0f6JG_croNxWNLlOLm4eAs8F52u2c';
// JSON files en Drive — fuente única para todos los escenarios P&L
var JSON_IDS = {
  baseline: '1Su36jhCMdNgC6nixxX5TyvtCI4ESG2Tv',  // baseline_actuals+projections.json
  budget:   '1f2JF8pq7gtpxfdkVzbT9wvamn_ny3RBW',  // budget.json
  runrate:  '1UGg60kE397nsGAivtFqI8NX5CVFj1gqO',  // runrate.json
  forecast: '1crqpRTyH14fqX9XdwBTVaKN5rPbE6O84',  // forecast.json
  forecastbtb: '1anL-CsItySxuWTp4FuX69tHsAy9oz4rp',                // forecastbtb.json ("Forecast - Bridge to budget", 2026-10-26)
  lastrunrate: '1Nk56QlEA2hKuWGhfZ1357Eds6DhU8zwC',                // lastrunrate.json (Goal "Last Run Rate", 2026-11-09)
  rrvigente: '1UGg60kE397nsGAivtFqI8NX5CVFj1gqO',                  // Goal "Run Rate" (2026-12-11): en Drive, runrate.json; en Ownia, la serie rrv del consolidador
  ly:       '1zd5gnMFztKiCSgeY-VmsfVOr0LQ6ftGI'   // actuals_previos_fy26.json
};
// ── ORGANIC (prueba: Monthly Results B2B, B2B2C y B2B+B2B2C) ──────────────
// Tipos de cambio (moneda local por USD): tc_plana_flat.xlsx subido a Drive, columnas
// escenario | año (FY: 2027 = abr-26…mar-27) | mes (Abr…Mar) | pais | dato.
// ORGANIC = USD × TC Actuals(país, mes) / TC Target(país, mes). Target según el Goal:
// Budget → TC Budget, Forecast (y Forecast BTB) → TC Budget, Last Year → TC Actuals del mismo mes
// del año anterior (Run Rate: no aplica). Definición de Diego (2026-10-26): comparando contra el
// Forecast, baseline Y goal van a TC Budget — el Forecast se convierte con USD × TC Forecast / TC
// Budget (en abr–jul el Forecast es real y su TC Forecast = TC Actuals, así el delta da 0). YoY ("opción B"): siempre a TC Actuals LY, sea cual sea el Goal. OPS+RG usa el TC de Brasil. Países sin TC (Globales, …) y
// Orders quedan sin convertir; "Euro" se ignora. Fuente provisoria — ver readFxTable_.
var FX_FILE_ID = '1SEh9vLWCbE6PslnUntUghhInonuLdYZ5';
var ORGANIC_TARGETS_ = { budget: 'budget', forecast: 'budget', lastRunRate: 'budget', lastYear: 'ly' };   // lastRunRate (2026-11-30): baseline y Last RR a TC Budget
// Actualizar cuando se regenera baseline_actuals+projections.json
// (+ bump de v: en makeCacheKey_ acá y en Codigo_country_page.js para invalidar el cache)
// ── Año fiscal ─────────────────────────────────────────────────────────────
// ÚNICO valor a cambiar al pasar de FY (abril): fyEndYear_() = 2027 → FY27 = abr-2026 … mar-2027.
// Es una función (no un var) porque Codigo_OKR.js / Codigo_country_page.js lo usan al cargar y
// Apps Script no garantiza el orden de carga de los archivos; las funciones sí están siempre.
// dashboard.html lo recibe por el template (FY_END_YEAR). Auditoría ola 4, 2026-09-25.
function fyEndYear_() { return 2027; }
function fyMonths_() {   // ['2026-04', …, '2027-03']
  var y = fyEndYear_(), out = [];
  for (var i = 0; i < 12; i++) {
    var mm = ((i + 3) % 12) + 1;
    out.push((i < 9 ? y - 1 : y) + '-' + (mm < 10 ? '0' : '') + mm);
  }
  return out;
}
function fyRange_(fromIdx, toIdx) {   // índices 0..11 del FY → { desde, hasta }
  var m = fyMonths_();
  return { desde: m[fromIdx], hasta: m[toIdx] };
}
var FY_END_YEAR = fyEndYear_();
var FY_START_YM = fyMonths_()[0];    // '2026-04'
var FY_END_YM   = fyMonths_()[11];   // '2027-03'

var LAST_ACTUALS_YM = '2026-11';   // último mes con actuals reales (noviembre: conso lo publicó el 2026-12-08, versión 7; octubre cerró 2026-11-09). Mover junto con APP_SECRETS.PNL_ULTIMO_CERRADO
var LAST_RR_YM      = '2026-12';   // 1er mes proyectado del baseline (informativo, no se usa en la lógica)

// ── Grupos P&L Summary por LoB ────────────────────────────────
var CANAL_GROUPS_BY_LOB = {
  'all': [
    { id:'wls',   label:"WL's",  lobFilter:'b2b2c', canalFilter:null,  paisFilter:null, paisExclude:null, lobExclude:null    },
    { id:'may',   label:'MAY',   lobFilter:'b2b',   canalFilter:'may', paisFilter:null, paisExclude:null, lobExclude:null    },
    { id:'min',   label:'MIN',   lobFilter:'b2b',   canalFilter:'min', paisFilter:null, paisExclude:null, lobExclude:null    },
    { id:'total', label:'Total', lobFilter:null,    canalFilter:null,  paisFilter:null, paisExclude:null, lobExclude:['b2c'] }
  ],
  'b2b2c': [
    { id:'brasil', label:'Brasil', lobFilter:'b2b2c', canalFilter:null, paisFilter:'brasil', paisExclude:null, lobExclude:null },
    { id:'mexico', label:'Mexico', lobFilter:'b2b2c', canalFilter:null, paisFilter:'mexico', paisExclude:null, lobExclude:null },
    { id:'hispa',  label:'Hispa',  lobFilter:'b2b2c', canalFilter:null, paisFilter:null, paisExclude:['brasil','mexico','other countries','usa','uruguay','paraguay','ops','rg','ops + rg'], lobExclude:null },
    { id:'opsrg',  label:'OPS+RG', lobFilter:'b2b2c', canalFilter:null, paisFilter:null, paisExclude:null, paisMultiFilter:['ops','rg','ops + rg'], lobExclude:null },
    { id:'total',  label:'Total',  lobFilter:'b2b2c', canalFilter:null, paisFilter:null, paisExclude:null, lobExclude:null }
  ],
  'b2b': [
    { id:'brasil', label:'Brasil',          lobFilter:'b2b', canalFilter:null, paisFilter:'brasil',          paisExclude:null, lobExclude:null },
    { id:'mexico', label:'Mexico',          lobFilter:'b2b', canalFilter:null, paisFilter:'mexico',          paisExclude:null, lobExclude:null },
    { id:'other',  label:'Globales', lobFilter:'b2b', canalFilter:null, paisFilter:'other countries', paisExclude:null, lobExclude:null },
    { id:'hispa',  label:'Hispa',           lobFilter:'b2b', canalFilter:null, paisFilter:null, paisExclude:['brasil','mexico','other countries','usa','uruguay','paraguay','ops','rg','ops + rg'], lobExclude:null },
    { id:'opsrg',  label:'OPS+RG',          lobFilter:'b2b', canalFilter:null, paisFilter:null, paisExclude:null, paisMultiFilter:['ops','rg','ops + rg'], lobExclude:null },
    { id:'total',  label:'Total',           lobFilter:'b2b', canalFilter:null, paisFilter:null, paisExclude:null, lobExclude:null }
  ]
};

// ── Grupos Waterfall por LoB ──────────────────────────────────
// paisMultiFilter: array de valores de pais que se suman en un solo bar
var WF_GROUPS_BY_LOB = {
  'all': [
    { label:'Brasil',          paisFilter:'brasil',          paisExclude:null,                                                              paisMultiFilter:null },
    { label:'Mexico',          paisFilter:'mexico',          paisExclude:null,                                                              paisMultiFilter:null },
    { label:'Globales', paisFilter:'other countries', paisExclude:null,                                                              paisMultiFilter:null },
    { label:'Hispa',           paisFilter:null,              paisExclude:['brasil','mexico','other countries','usa','uruguay','paraguay','ops','rg','ops + rg'],        paisMultiFilter:null },
    { label:'OPS+RG',          paisFilter:null,              paisExclude:null,                                                              paisMultiFilter:['ops','rg','ops + rg'] }
  ],
  'b2b2c': [
    { label:'Brasil',          paisFilter:'brasil',          paisExclude:null,                                                              paisMultiFilter:null },
    { label:'Mexico',          paisFilter:'mexico',          paisExclude:null,                                                              paisMultiFilter:null },
    { label:'Hispa',           paisFilter:null,              paisExclude:['brasil','mexico','other countries','usa','uruguay','paraguay','ops','rg','ops + rg'],                         paisMultiFilter:null },
    { label:'OPS+RG',          paisFilter:null,              paisExclude:null,                                                              paisMultiFilter:['ops','rg','ops + rg'] }
  ],
  'b2b': [
    { label:'Brasil',          paisFilter:'brasil',          paisExclude:null,                                                              paisMultiFilter:null },
    { label:'Mexico',          paisFilter:'mexico',          paisExclude:null,                                                              paisMultiFilter:null },
    { label:'Globales', paisFilter:'other countries', paisExclude:null,                                                              paisMultiFilter:null },
    { label:'Hispa',           paisFilter:null,              paisExclude:['brasil','mexico','other countries','usa','uruguay','paraguay','ops','rg','ops + rg'],        paisMultiFilter:null },
    { label:'OPS+RG',          paisFilter:null,              paisExclude:null,                                                              paisMultiFilter:['ops','rg','ops + rg'] }
  ]
};

function calcOC(agg) {
  if (!agg) return 0;
  return (agg['net revenue']||0) + (agg['cost of revenue']||0) + (agg['sales & marketing']||0);
}

// ══════════════════════════════════════════════════════════════
//  Entry points
// ══════════════════════════════════════════════════════════════
function doGet(e) {
  try {
    var page = (e && e.parameter && e.parameter.p) || 'dashboard';
    var allowed = { 'dashboard': true, 'presentacion_chief': true };
    if (!allowed[page]) page = 'dashboard';
    var title = page === 'presentacion_chief' ? 'B2B Ecosystem — Executive Overview' : 'P&L Dashboard';
    return HtmlService
      .createTemplateFromFile(page).evaluate()
      .setTitle(title)
      .addMetaTag('viewport','width=device-width,initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } catch(e) {
    return HtmlService.createHtmlOutput('<h1>Error</h1><p>'+e.toString()+'</p>');
  }
}

function getPresentationHtml() {
  return HtmlService.createHtmlOutputFromFile('presentacion_chief').getContent();
}

// ══════════════════════════════════════════════════════════════
//  Cache de resultados: CacheService (6 h TTL)
//  preComputeAll corre cada 5 h via trigger para mantenerlo warm
//  Auto-invalidación: si algún JSON de Drive cambió, el cache
//  se descarta automáticamente (no requiere preComputeAll manual).
// ══════════════════════════════════════════════════════════════
var RESULT_CACHE_MAX_S = 21600;  // 6 h

// Retorna el max lastUpdated (ms) de todos los JSON_IDS.
// Propio mini-cache de 5 min en CacheService para no llamar Drive en cada request.
var _MOD_CACHE_KEY_ = '_jsons_lastmod';
var _MOD_CACHE_TTL_ = 300;  // 5 min

function _getJsonsLastMod_() {
  var sc = CacheService.getScriptCache();
  var cached = sc.get(_MOD_CACHE_KEY_);
  if (cached) return parseInt(cached);
  var mx = 0;
  // + el xlsx de TC (organic): si cambia, también invalida
  Object.keys(JSON_IDS).map(function(k) { return JSON_IDS[k]; }).concat([FX_FILE_ID]).forEach(function(id) {
    try {
      var t = DriveApp.getFileById(id).getLastUpdated().getTime();
      if (t > mx) mx = t;
    } catch(e) {}
  });
  sc.put(_MOD_CACHE_KEY_, String(mx), _MOD_CACHE_TTL_);
  return mx;
}

// Goal "Last Run Rate": la ronda anterior del RR proyectaba desde el mes que acaba de cerrar (LAST_ACTUALS_YM).
// Antes de ese mes van los reales del baseline (en lastrunrate.json faltan ajustes posteriores, ej. el GB de API
// abr-jun); desde ese mes, lastrunrate.json. Mismo criterio que P&L Accounting (scenCT 'lastrunrate'). 2026-11-09.
// Goal "Run Rate" (rrSource 'rrv', 2026-12-09/11): igual, con el RR vigente (JSON_IDS.rrvigente) en lugar de la ronda anterior.
// Si el archivo arranca después del corte (runrate.json de Drive no trae el mes recién cerrado), los reales cubren hasta donde arranca.
function _goalRrRows_(src) {
  return readJson_(src === 'rrv' ? JSON_IDS.rrvigente : JSON_IDS.lastrunrate);
}
function _goalRrCorte_(rows) {
  var p = LAST_ACTUALS_YM.split('-'), corte = Date.UTC(+p[0], +p[1] - 1, 1), min = Infinity;
  rows.forEach(function(r) { if (r['fecha'] < min) min = r['fecha']; });
  return (min !== Infinity && min > corte) ? min : corte;
}
function lastRunRateRows_(baseRows, src) {
  var rows = _goalRrRows_(src), corte = _goalRrCorte_(rows);
  return baseRows.filter(function(r) { return r['fecha'] < corte; })
    .concat(rows.filter(function(r) { return r['fecha'] >= corte; }));
}
// Organic vs Last RR (2026-11-30, Diego): el goal a TC Budget, como el Forecast. Los reales (antes del corte) van
// con TC Actuals y el LRR con el TC de su ronda (escenario "LRR" de tc_plana_flat.xlsx; sin ese mes, TC Actuals).
// Goal Run Rate: el RR con el TC de su ronda (fx.rr del consolidador; si la tabla de TC no lo trae, el del LRR).
function lastRunRateRowsOrg_(baseRows, src) {
  var rows = _goalRrRows_(src), corte = _goalRrCorte_(rows);
  var a = applyOrganic_(baseRows.filter(function(r) { return r['fecha'] < corte; }), 'budget', 'actuals');
  var tc = (src === 'rrv' && readFxTable_().rr) ? 'rr' : 'lrr';
  var l = applyOrganic_(rows.filter(function(r) { return r['fecha'] >= corte; }), 'budget', tc);
  var missing = a.missing.slice();
  l.missing.forEach(function(k) { if (missing.indexOf(k) < 0) missing.push(k); });
  return { rows: a.rows.concat(l.rows), missing: missing };
}

// Baseline "Actuals + Last Run Rate" (baselineSource 'lrr', Antonella, 2026-12-22): los reales de los meses CERRADOS (hasta
// LAST_ACTUALS_YM inclusive) y, desde el mes siguiente, lastrunrate.json (la ronda anterior del RR) en lugar del Run Rate vigente.
// Ojo: no es lastRunRateRows_ (el goal Last RR), que toma la proyección también para el último mes cerrado.
// Un LoB que el LRR no trae sigue con las filas del baseline, así no queda en cero. Con Organic: cerrados a TC Actuals, LRR al TC de su ronda.
function baselineLrrParts_(baseRows) {
  var p = nextMonth_(LAST_ACTUALS_YM).split('-'), corte = Date.UTC(+p[0], +p[1] - 1, 1), lobs = {};
  function lobOf(r) { return String(r['lob'] || '').trim().toLowerCase(); }
  var lrr = readJson_(JSON_IDS.lastrunrate).filter(function(r) { return r['fecha'] >= corte; });
  lrr.forEach(function(r) { lobs[lobOf(r)] = true; });
  return { base: baseRows.filter(function(r) { return r['fecha'] < corte || !lobs[lobOf(r)]; }), lrr: lrr };
}
function baselineLrrRows_(baseRows) {
  var x = baselineLrrParts_(baseRows);
  return x.base.concat(x.lrr);
}
function baselineLrrRowsOrg_(baseRows, target) {
  var x = baselineLrrParts_(baseRows), a = applyOrganic_(x.base, target, 'actuals'), l = applyOrganic_(x.lrr, target, 'lrr');
  var missing = a.missing.slice();
  l.missing.forEach(function(k) { if (missing.indexOf(k) < 0) missing.push(k); });
  return { rows: a.rows.concat(l.rows), missing: missing };
}

// Fuente del goal Run Rate del request: 'rrv' (Run Rate vigente), 'lrr' (Last Run Rate) o '' (runrate.json tal cual).
function _goalRrSrc_(p) { return (p.rrSource === 'lrr' || p.rrSource === 'rrv') ? p.rrSource : ''; }

function makeCacheKey_(p) {
  return JSON.stringify({
    v:        41,   // 41: Baseline Actuals + Last Run Rate (baselineSource 'lrr'). 40: goals Run Rate (rrSource 'rrv') y Last Run Rate ('lrr'). 39: barra FX con Organic YES (conceptos nominales + FX). 38: Fee SaaS en palancas (mapa por Managerial View). 37: bridge de OC con palancas por negocio y barra de TC (fxBridge). 36: Organic vs Last RR a TC Budget. 35: Last RR = reales antes del último cierre. 34: Goal Last Run Rate (rrSource 'lrr').   // 33: Organic vs Forecast a TC Budget (baseline y goal). 32: ORGANIC vs Last Year + YoY organic. 31: B2B2C y B2B+B2B2C
    lob:      p.lob      || 'all',
    pais:     p.pais     || 'all',
    producto: p.producto || 'all',
    canal:    p.canal    || 'all',
    desde:    p.desde    || '',
    hasta:    p.hasta    || '',
    bl:       p.baselineSource || 'baseline',
    fc:       p.fcSource === 'btb' ? 'btb' : '',
    rr:       _goalRrSrc_(p),
    org:      organicTargetOf_(p) ? p.organic : ''   // goal del organic: Budget y Forecast comparten TC pero no datos
  });
}

// CacheService tiene límite de 100KB por valor. Resultados con waterfalls + P&L
// fácilmente superan ese límite y el put() falla silenciosamente. Usamos chunking:
// si el JSON supera CHUNK_SIZE, lo partimos en fragmentos _c0, _c1, … y guardamos
// un _meta con el count. readResultCache_ los rearma.
var CACHE_CHUNK_SIZE = 90000; // 90KB por chunk

function readResultCache_(key) {
  var sc   = CacheService.getScriptCache();
  var rKey = 'res_' + key;

  // Auto-invalidación: si algún JSON cambió en Drive desde que se escribió el cache, miss.
  var storedMod = sc.get(rKey + '_lm');
  if (storedMod && parseInt(storedMod) < _getJsonsLastMod_()) return null;

  var meta = sc.get(rKey + '_meta');
  if (meta) {
    try {
      var m = JSON.parse(meta);
      var parts = [];
      for (var i = 0; i < m.chunks; i++) {
        var c = sc.get(rKey + '_c' + i);
        if (!c) return null;   // chunk expirado → recalcular
        parts.push(c);
      }
      return JSON.parse(parts.join(''));
    } catch(e) { return null; }
  }
  var hit = sc.get(rKey);
  if (hit) { try { return JSON.parse(hit); } catch(e) {} }
  return null;
}

function writeResultCache_(key, value) {
  var json = JSON.stringify(value);
  var sc   = CacheService.getScriptCache();
  var rKey = 'res_' + key;
  try {
    // Guarda el lastMod de los JSONs al momento de escribir el cache.
    sc.put(rKey + '_lm', String(_getJsonsLastMod_()), RESULT_CACHE_MAX_S);
    if (json.length <= CACHE_CHUNK_SIZE) {
      sc.put(rKey, json, RESULT_CACHE_MAX_S);
    } else {
      var pairs = {};
      var nChunks = Math.ceil(json.length / CACHE_CHUNK_SIZE);
      pairs[rKey + '_meta'] = JSON.stringify({ chunks: nChunks });
      for (var i = 0; i < nChunks; i++) {
        pairs[rKey + '_c' + i] = json.slice(i * CACHE_CHUNK_SIZE, (i + 1) * CACHE_CHUNK_SIZE);
      }
      sc.putAll(pairs, RESULT_CACHE_MAX_S);
    }
  } catch(e) {}
}

function clearAllCache() {
  _jsonCache_ = {};   // resetea cache en memoria de esta instancia
  var sc = CacheService.getScriptCache();
  sc.removeAll(['okr_json_v1', 'mkt_b2b_v4', 'mkt_b2b_v4_org3_budget', 'mkt_b2b_v4_org3_forecast', 'mkt_b2b_v4_org3_lastYear', 'mkt_b2b_v5', 'mkt_b2b_v5_org3_budget', 'mkt_b2b_v5_org3_forecast', 'mkt_b2b_v5_org3_lastYear', 'mkt_b2b_v6', 'mkt_b2b_v6_org3_budget', 'mkt_b2b_v6_org3_forecast', 'mkt_b2b_v6_org3_lastYear', 'mkt_b2b_v6_lrr', 'mkt_b2b_v6_org3_budget_lrr', 'mkt_b2b_v6_org3_forecast_lrr', 'mkt_b2b_v6_org3_lastYear_lrr', _MOD_CACHE_KEY_]);  // fuerza re-check de mod times
  Logger.log('Cache cleared: ' + new Date());
}

// ── Solo Ownia: "Slides mensuales" (public/hub-slides.js, 2026-10-26) ─────────
// La serie mensual (evo) de varias combinaciones en UNA llamada: lee los JSON y arma los mapas
// una sola vez. getAllData los arma en cada pedido y además calcula P&L, waterfalls y bridges que el
// deck no usa (13 pedidos en frío ≈ 2,5 min). Mismo resultado que getAllData(p).evo, incluido el
// YoY organic (actualsYoY a TC Actuals LY, ver graftOrganicYoY_). Apps Script no la usa.
function getSlidesEvo(list) {
  list = list || [];
  var baseRows = readJson_(JSON_IDS.baseline);
  var rrMap  = buildMap_(readJson_(JSON_IDS.runrate));
  var budMap = buildMap_(readJson_(JSON_IDS.budget));
  var lyMap  = buildMap_(readJson_(JSON_IDS.ly));
  // Forecast del pedido: fcSource 'btb' = Forecast - Bridge to budget; con organic 'forecast' a TC
  // Budget (convertGoalOrganic_), como getAllData. Se lee y arma una vez por variante.
  var fcMaps = {};
  function fcMapOf(p) {
    var btb = p.fcSource === 'btb', org = p.organic === 'forecast' && !!organicTargetOf_(p), k = (btb ? 'btb' : 'fc') + (org ? '@org' : '');
    if (fcMaps[k]) return fcMaps[k];
    var rows = readJson_(btb ? JSON_IDS.forecastbtb : JSON_IDS.forecast);
    if (org) { try { rows = convertGoalOrganic_(rows).rows; } catch (e) { /* sin TC: nominal */ } }
    return (fcMaps[k] = buildMap_(rows));
  }
  // rrSource del pedido (Flow Run Rate 99%, 2026-12-11): 'lrr' = Last Run Rate, 'rrv' = Run Rate vigente, como el goal del
  // Hub (reales antes del último cierre + la ronda del RR). Llega en evo.metrics[].runRate; sin rrSource, runrate.json tal cual.
  // Con Organic, a TC Budget (lastRunRateRowsOrg_). Se arma una vez por variante.
  var rrMaps = {};
  function rrMapOf(p) {
    var src = _goalRrSrc_(p);
    if (!src) return rrMap;
    var org = !!organicTargetOf_(p), k = src + (org ? '@org' : '');
    if (rrMaps[k]) return rrMaps[k];
    var rows = null;
    if (org) { try { rows = lastRunRateRowsOrg_(baseRows, src).rows; } catch (e) { rows = null; } }
    return (rrMaps[k] = buildMap_(rows || lastRunRateRows_(baseRows, src)));
  }
  var byTarget = {};   // target organic ('' = nominal) → { map, yMap }
  function maps(t) {
    if (byTarget[t]) return byTarget[t];
    var o = { map: null, yMap: null };
    try {
      o.map  = buildMap_(t ? applyOrganic_(baseRows, t).rows : baseRows);
      o.yMap = (t && t !== 'ly') ? buildMap_(applyOrganic_(baseRows, 'ly').rows) : null;
    } catch (e) {   // sin TC: nominal, como getAllData
      o.map = buildMap_(baseRows); o.yMap = null;
    }
    return (byTarget[t] = o);
  }
  return list.map(function(p0) {
    var p = Object.assign({}, p0, { desde: p0.desde || LAST_ACTUALS_YM, hasta: p0.hasta || LAST_ACTUALS_YM });
    var m = maps(organicTargetOf_(p)), fcMap = fcMapOf(p), rMap = rrMapOf(p);
    var evo = computeEvo_(p, m.map, rMap, budMap, lyMap, fcMap);
    if (m.yMap) graftOrganicYoY_({ evo: evo }, { evo: computeEvo_(p, m.yMap, rMap, budMap, lyMap, fcMap) });
    return { evo: evo };
  });
}

// ── Solo Ownia: slide "FVM vs OC" del Flow mensual (public/hub-slides.js, 2026-11-03, Diego) ──
// Por qué el crecimiento YoY del FVM no llega igual al OC. Del contable (baseline = real cerrado + Run Rate; LY =
// actuals_previos_fy26), LoB p.lob (default b2b2c), meses p.months ['AAAA-MM'…]. Con p.organic el año actual va a
// TC Actuals LY (como el YoY organic del resto del deck). FVM = líneas con "P&L Managerial View" = palancas (cuadra con
// el FVM gestional: oct-26 3,30M vs 3,25M); RG (país rg: ajustes regionales, p.ej. la recla del COI de Brasil) va
// aparte. Devuelve por mes las sumas año actual / LY por grupo × línea N1 × país, solo filas del Operating Contribution.
function getFvmOcBridge(p) {
  p = p || {};
  var lob = String(p.lob || 'b2b2c').toLowerCase(), months = p.months || [];
  var base = readJson_(JSON_IDS.baseline), ly = readJson_(JSON_IDS.ly), missing = [];
  if (p.organic) { try { var o = applyOrganic_(base, 'ly'); base = o.rows; missing = o.missing; } catch (e) { missing = ['sin tabla de TC: USD nominal']; } }
  var want = {}, wantLy = {};
  months.forEach(function(m) { want[m] = m; wantLy[shiftYear_(m, -1)] = m; });
  var out = {};
  function add(rows, sel, side) {
    rows.forEach(function(r) {
      if (String(r['lob'] || '').trim().toLowerCase() !== lob) return;
      if (String(r['p&l n5'] || '').trim().toLowerCase() !== 'operating contribution') return;
      var d = new Date(r['fecha']), ym = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'), m = sel[ym];
      if (!m) return;
      var pais = String(r['pais'] || '').trim().toLowerCase(), mv = String(r['p&l managerial view'] || '').trim().toLowerCase();
      var g = pais === 'rg' ? 'rg' : mv === 'palancas' ? 'fvm' : mv;
      var k = g + '§' + String(r['p&l n1'] || '').trim().toLowerCase() + '§' + pais;
      var b = out[m] || (out[m] = {}), x = b[k] || (b[k] = [0, 0]);
      x[side] += r['monto usd'] || 0;
    });
  }
  add(base, want, 0);
  add(ly, wantLy, 1);
  var res = {};
  months.forEach(function(m) {
    res[m] = Object.keys(out[m] || {}).map(function(k) { var s = k.split('§'); return { g: s[0], n1: s[1], pais: s[2], cy: out[m][k][0], ly: out[m][k][1] }; });
  });
  return { lob: lob, lastActuals: LAST_ACTUALS_YM, organic: !!p.organic, missing: missing, months: res };
}

// ── ÚNICA llamada del frontend ────────────────────────────────
// Devuelve { filters, pnl, wf, evo } en un solo round-trip
function getAllData(params) {
  var p = params || {};

  // Resolver fechas vacías ANTES del cache lookup — usar LAST_ACTUALS_YM como default
  if (!p.desde || !p.hasta) {
    p = Object.assign({}, p, {
      desde: p.desde || LAST_ACTUALS_YM,
      hasta: p.hasta || LAST_ACTUALS_YM
    });
  }

  var key    = makeCacheKey_(p);
  var cached = readResultCache_(key);
  if (cached) return cached;

  // Cache miss: cargar todos los JSONs desde Drive
  var baseRows = readJson_(JSON_IDS.baseline);
  // Goal "Last Run Rate" (2026-11-09): es el Goal Run Rate con otra fuente (lastrunrate.json, la ronda
  // anterior del RR: trae todo el FY, así el mes que acaba de cerrar se compara contra lo proyectado).
  // El baseline cubre todo el FY, así que blendedFromMaps_ no toma nada del rrMap y el baseline no cambia.
  // Goal "Run Rate" (rrSource 'rrv', 2026-12-11): lo mismo con el RR vigente.
  var rrSrc    = _goalRrSrc_(p);
  var rrRows   = rrSrc ? lastRunRateRows_(baseRows, rrSrc) : readJson_(JSON_IDS.runrate);
  var budRows  = readJson_(JSON_IDS.budget);
  var fcRows   = readJson_(JSON_IDS.forecast);
  var lyRows   = readJson_(JSON_IDS.ly);

  // Baseline seleccionable: 'baseline' (Actuals + Projections) | 'lrr' (Actuals + Last Run Rate, baselineLrrRows_) | 'forecast' (forecast.json entero:
  // actuals de meses cerrados + fc el resto). Todos los base*Map se arman de blRows.
  var blRows = (p.baselineSource === 'forecast') ? fcRows : (p.baselineSource === 'lrr') ? baselineLrrRows_(baseRows) : baseRows;

  // Goal "Forecast - Bridge to budget" (2026-10-26): el front lo trata como el Goal Forecast y pide
  // fcSource='btb' → todo lo que compara contra el Forecast usa forecastbtb.json. El baseline
  // "Forecast" de arriba sigue siendo el Forecast.
  if (p.fcSource === 'btb') fcRows = readJson_(JSON_IDS.forecastbtb);
  var blRowsNom = blRows, rrRowsNom = rrRows;   // nominales, para la barra FX del bridge de OC (withFxConcept_)

  // ORGANIC: se convierte el baseline (todos sus meses, reales y proyectados). Budget / RR y el LY
  // quedan en USD tal cual (el LY ya está a sus propias tasas). Con Goal Forecast (o BTB) también se
  // convierte el goal: Forecast a TC Budget (convertGoalOrganic_).
  // Con Goal Budget/Forecast los YoY salen de una 2ª versión del baseline a TC Actuals LY
  // (opción B, ver graftOrganicYoY_); con Goal Last Year el target ya es ese TC.
  var organicInfo = null;
  var orgYoYRows  = null;
  var orgTarget   = organicTargetOf_(p);
  if (orgTarget) {
    try {
      // Baseline "Forecast" (forecast.json entero): sus filas están a TC Forecast, no a TC Actuals
      var blSrc = (p.baselineSource === 'forecast') ? 'forecast' : 'actuals';
      var orgBl = function(t) { return p.baselineSource === 'lrr' ? baselineLrrRowsOrg_(baseRows, t) : applyOrganic_(blRows, t, blSrc); };
      var org = orgBl(orgTarget);
      var missing = org.missing;
      if (orgTarget !== 'ly') {
        var orgY = orgBl('ly');
        orgYoYRows = orgY.rows;
        // TC LY faltante → esas filas del YoY quedan sin convertir: también se avisa
        orgY.missing.forEach(function(k) { if (missing.indexOf(k) < 0) missing.push(k); });
      }
      blRows = org.rows;
      if (p.organic === 'forecast') {
        var orgFc = convertGoalOrganic_(fcRows);
        fcRows = orgFc.rows;
        orgFc.missing.forEach(function(k) { if (missing.indexOf(k) < 0) missing.push(k); });
      }
      if (p.organic === 'lastRunRate' && rrSrc) {
        var orgL = lastRunRateRowsOrg_(baseRows, rrSrc);
        rrRows = orgL.rows;
        orgL.missing.forEach(function(k) { if (missing.indexOf(k) < 0) missing.push(k); });
      }
      organicInfo = { target: orgTarget, missing: missing };
    } catch (e) {
      organicInfo = { target: orgTarget, error: 'No se pudo leer el archivo de tipos de cambio: ' + e.message };
    }
  }

  // Barra "FX" del bridge de OC por concepto (2026-11-30, Diego; withFxConcept_): con Organic YES y Goal Budget o Last RR se arma
  // también el bridge nominal; los conceptos muestran los deltas nominales y la barra FX lo que agrega el organic.
  var fxMaps = null;
  if (orgTarget && organicInfo && !organicInfo.error && (p.organic === 'budget' || (p.organic === 'lastRunRate' && rrSrc))) {
    fxMaps = { bl: buildManMap_(blRowsNom), rr: buildManMap_(rrRowsNom) };
  }

  // actMap = baseline (todo FY27 blended); blendedFromMaps_(baseMap, …) usa baseline completo
  var baseMap    = buildMap_(blRows);
  var rrMap      = buildMap_(rrRows);
  var budMap     = buildMap_(budRows);
  var fcMap      = buildMap_(fcRows);
  var lyMap      = buildMap_(lyRows);
  var baseManMap = buildManMap_(blRows);
  var rrManMap   = buildManMap_(rrRows);
  var budManMap  = buildManMap_(budRows);
  var fcManMap   = buildManMap_(fcRows);
  var lyManMap   = buildManMap_(lyRows);
  var baseNrN2   = buildNrN2Map_(blRows);
  var rrNrN2     = buildNrN2Map_(rrRows);
  var budNrN2    = buildNrN2Map_(budRows);
  var fcNrN2     = buildNrN2Map_(fcRows);
  var lyNrN2     = buildNrN2Map_(lyRows);
  var filters    = buildFilters_(baseRows);   // dropdowns siempre desde baseline (estable)

  var b2cP = { lob:'b2c', pais:p.pais, canal:'all', producto:p.producto };
  var result = {
    filters    : filters,
    pnl        : computePnL_(p,    baseMap, rrMap, budMap, lyMap, fcMap),
    wf         : computeWf_(p,     baseMap, rrMap, budMap, lyMap, fcMap),
    evo        : computeEvo_(p,    baseMap, rrMap, budMap, lyMap, fcMap),
    b2cEvo     : computeEvo_(b2cP, baseMap, rrMap, budMap, lyMap, fcMap),
    compPnl    : computeCompPnL_(p, baseMap, rrMap, budMap, lyMap, fcMap),
    ocConceptWf: fxMaps
      ? withFxConcept_(computeOcConceptWf_(p, fxMaps.bl, fxMaps.rr, budManMap, lyManMap, fcManMap),
                       computeOcConceptWf_(p, baseManMap, rrManMap, budManMap, lyManMap, fcManMap))
      : computeOcConceptWf_(p, baseManMap, rrManMap, budManMap, lyManMap, fcManMap),   // withFxConcept_(nominal, organic)
    nrBridgeWf : computeNRBridgeWf_(p, baseNrN2,   rrNrN2,   budNrN2,   lyNrN2,   fcNrN2),
    organic    : organicInfo
  };

  if (orgYoYRows) {
    var yMap = buildMap_(orgYoYRows);
    graftOrganicYoY_(result, {
      pnl    : computePnL_(p,     yMap, rrMap, budMap, lyMap, fcMap),
      compPnl: computeCompPnL_(p, yMap, rrMap, budMap, lyMap, fcMap),
      wf     : computeWf_(p,      yMap, rrMap, budMap, lyMap, fcMap),
      evo    : computeEvo_(p,     yMap, rrMap, budMap, lyMap, fcMap)
    });
  }

  // Si falló la lectura del TC no se cachea: el próximo intento vuelve a probar
  if (!(organicInfo && organicInfo.error)) writeResultCache_(key, result);
  return result;
}

// ══════════════════════════════════════════════════════════════
//  ORGANIC — tipos de cambio
// ══════════════════════════════════════════════════════════════
// Target organic efectivo de un request: B2B, B2B2C o B2B+B2B2C ('all') con Goal Budget / Forecast /
// Last Year ('ly').
// '' = sin organic.
var ORGANIC_LOBS_ = { b2b: true, b2b2c: true, all: true };
function organicTargetOf_(p) {
  if (!p || !ORGANIC_LOBS_[p.lob]) return '';
  return Object.prototype.hasOwnProperty.call(ORGANIC_TARGETS_, p.organic) ? ORGANIC_TARGETS_[p.organic] : '';
}

function _fxNorm_(s) {
  return String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Regiones sin TC propio que toman el de otro país (mismos valores de "pais" que paisMultiFilter OPS+RG)
var _FX_PAIS_ALIAS_ = { 'ops': 'brasil', 'rg': 'brasil', 'ops + rg': 'brasil' };

var _FX_MES_ = { abr:4, may:5, jun:6, jul:7, ago:8, sep:9, sept:9, oct:10, nov:11, dic:12, ene:1, feb:2, mar:3 };

// Lee tc_plana_flat.xlsx (xlsx = zip de XMLs) → { actuals:{'pais§ym':tc}, budget:{…}, forecast:{…} }.
// Fuente provisoria: si después pasa al pipeline (fx.json en Drive), solo cambia esta función.
var _fxCache_ = null;
function readFxTable_() {
  if (_fxCache_) return _fxCache_;
  var blob  = DriveApp.getFileById(FX_FILE_ID).getBlob().setContentType('application/zip');
  var parts = {};
  Utilities.unzip(blob).forEach(function(b) { parts[b.getName()] = b; });
  var sheetName = Object.keys(parts).filter(function(n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); }).sort()[0];
  if (!sheetName) throw new Error('el xlsx no tiene hojas');

  var shared = [];
  if (parts['xl/sharedStrings.xml']) {
    var sroot = XmlService.parse(parts['xl/sharedStrings.xml'].getDataAsString('UTF-8')).getRootElement();
    var sns   = sroot.getNamespace();
    sroot.getChildren('si', sns).forEach(function(si) {
      // texto plano (<t>) o con formato (<r><t>…</t></r>)
      var t = si.getChild('t', sns);
      shared.push(t ? t.getText() : si.getChildren('r', sns).map(function(r) {
        var rt = r.getChild('t', sns); return rt ? rt.getText() : '';
      }).join(''));
    });
  }

  var root = XmlService.parse(parts[sheetName].getDataAsString('UTF-8')).getRootElement();
  var ns   = root.getNamespace();
  var rows = root.getChild('sheetData', ns).getChildren('row', ns).map(function(row) {
    var out = {};
    row.getChildren('c', ns).forEach(function(c) {
      var col = String(c.getAttribute('r').getValue()).replace(/\d+/g, '');
      var t   = c.getAttribute('t') ? c.getAttribute('t').getValue() : '';
      var v;
      if (t === 'inlineStr') { var is = c.getChild('is', ns); v = is && is.getChild('t', ns) ? is.getChild('t', ns).getText() : ''; }
      else { var ve = c.getChild('v', ns); v = ve ? ve.getText() : ''; if (t === 's') v = shared[parseInt(v, 10)]; }
      out[col] = v;
    });
    return out;
  });
  if (!rows.length) throw new Error('el xlsx está vacío');

  // Columnas por nombre de header (no por posición)
  var hdr = {};
  Object.keys(rows[0]).forEach(function(col) { hdr[_fxNorm_(rows[0][col])] = col; });
  ['escenario', 'ano', 'mes', 'pais', 'dato'].forEach(function(h) {
    if (!hdr[h]) throw new Error('falta la columna "' + h + '"');
  });

  var fx = { actuals: {}, budget: {}, forecast: {}, lrr: {} };   // lrr (opcional): TC de la ronda del Last RR
  rows.slice(1).forEach(function(r) {
    var esc = _fxNorm_(r[hdr['escenario']]);
    if (!fx[esc]) return;
    var mm  = _FX_MES_[_fxNorm_(r[hdr['mes']])];
    var fy  = parseInt(r[hdr['ano']], 10);
    var tc  = parseFloat(r[hdr['dato']]);
    var pai = _fxNorm_(r[hdr['pais']]);
    if (!mm || !fy || !(tc > 0) || !pai || pai === 'euro') return;
    var ym = (mm >= 4 ? fy - 1 : fy) + '-' + (mm < 10 ? '0' : '') + mm;   // FY → mes calendario
    fx[esc][pai + '§' + ym] = tc;
  });
  ['actuals', 'budget', 'forecast'].forEach(function(k) {
    if (!Object.keys(fx[k]).length) throw new Error('no hay tipos de cambio de "' + k + '" (revisar escenario / mes / dato)');
  });
  _fxCache_ = fx;
  return fx;
}

// Convierte las filas B2B y B2B2C (salvo Orders; B2C nunca) a USD organic.
// target: 'budget' | 'forecast' | 'ly' (= TC Actuals del mismo mes del año anterior). Devuelve filas nuevas (no muta las
// originales: rows viene del cache de readJson_ y lo usan los goals). missing = país/mes de un
// país con TC al que le falta el TC de Actuals o del target (esas filas quedan sin convertir).
// src: TC con el que están las filas ('actuals' por default; 'forecast' para pasar el Forecast a TC Budget).
function applyOrganic_(rows, target, src) {
  var fx = readFxTable_();
  var act = fx[src || 'actuals'], tgt = (target === 'ly') ? null : fx[target];
  if (src === 'lrr' || src === 'rr') {   // goal Run Rate: TC de su ronda; en los meses sin TC de ronda (cerrados al hacerla), TC Actuals
    var lrrTc = act;
    act = {};
    Object.keys(fx.actuals).forEach(function(k) { act[k] = fx.actuals[k]; });
    Object.keys(lrrTc).forEach(function(k) { act[k] = lrrTc[k]; });
  }
  var paisesFx = {};
  Object.keys(act).forEach(function(k) { paisesFx[k.split('§')[0]] = true; });
  var missing = {};
  var out = rows.map(function(r) {
    var lob = String(r['lob'] || '').trim().toLowerCase();
    if (lob !== 'b2b' && lob !== 'b2b2c') return r;
    if (String(r['p&l n3'] || '').trim().toLowerCase() === 'orders') return r;
    if (!r['fecha']) return r;
    var pai = _fxNorm_(r['pais']);
    pai = _FX_PAIS_ALIAS_[pai] || pai;                  // OPS+RG → TC de Brasil
    if (!paisesFx[pai]) return r;                       // país sin TC → sin convertir
    var d  = new Date(r['fecha']);
    var ym = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
    var a = act[pai + '§' + ym];
    var t = tgt ? tgt[pai + '§' + ym] : act[pai + '§' + shiftYear_(ym, -1)];
    if (!a || !t) { missing[pai + ' ' + ym + (a ? '' : ' (' + (src || 'actuals') + ')') + (t ? '' : ' (' + (target === 'ly' ? 'actuals LY' : target) + ')')] = true; return r; }
    var c = Object.assign({}, r);
    c['monto usd'] = (r['monto usd'] || 0) * a / t;
    return c;
  });
  return { rows: out, missing: Object.keys(missing).sort() };
}

// Goal Forecast / Forecast BTB con Organic: el Forecast pasa a TC Budget (USD × TC Forecast / TC Budget).
function convertGoalOrganic_(fcRows) { return applyOrganic_(fcRows, 'budget', 'forecast'); }

// Opción B: con Goal Budget/Forecast los YoY se calculan con el baseline a TC Actuals LY (y),
// mientras los montos que se muestran siguen a TC del target (res). Mismo p → mismas filas,
// columnas, grupos y períodos en res e y, así que se alinean por índice.
function graftOrganicYoY_(res, y) {
  ['pnl', 'compPnl'].forEach(function(k) {
    if (!res[k] || !y[k] || !res[k].rows) return;
    res[k].rows.forEach(function(row, i) {
      row.cols.forEach(function(c, j) { c.yoyPct = y[k].rows[i].cols[j].yoyPct; });
    });
  });
  if (res.wf && y.wf) res.wf.metrics.forEach(function(m, i) {
    var my = y.wf.metrics[i];
    m.totalYoY = my.totalYoY;
    m.byGroup.forEach(function(g, j) { g.baseYoY = my.byGroup[j].baseYoY; });
    // breakdown: el front calcula el YoY → baseline a TC LY en blY
    m.byCountryProd.forEach(function(c, j) {
      var cy = my.byCountryProd[j];
      c.blY = cy.bl;
      c.prods.forEach(function(pd, k) { pd.blY = cy.prods[k].bl; });
    });
  });
  if (res.evo && y.evo) {
    // tabla "YoY por País": el front calcula el YoY → series a TC LY en actualsYoY / runRateYoY
    res.evo.metrics.forEach(function(m, i) { m.actualsYoY = y.evo.metrics[i].actuals; });
    (res.evo.byCountry || []).forEach(function(c, i) {
      Object.keys(c.metrics).forEach(function(id) {
        var my = y.evo.byCountry[i].metrics[id];
        c.metrics[id].actualsYoY = my.actuals;
        c.metrics[id].runRateYoY = my.runRate;
      });
    });
  }
}

// ══════════════════════════════════════════════════════════════
//  Pre-cómputo diario (llamado por trigger)
//  Calcula las combinaciones más comunes y llena la cache
// ══════════════════════════════════════════════════════════════
function preComputeAll() {
  // Cargar JSONs desde Drive una sola vez
  var baseRows = readJson_(JSON_IDS.baseline);
  var rrRows   = readJson_(JSON_IDS.runrate);
  var budRows  = readJson_(JSON_IDS.budget);
  var fcRows   = readJson_(JSON_IDS.forecast);
  var lyRows   = readJson_(JSON_IDS.ly);

  var baseMap    = buildMap_(baseRows);
  var rrMap      = buildMap_(rrRows);
  var budMap     = buildMap_(budRows);
  var fcMap      = buildMap_(fcRows);
  var lyMap      = buildMap_(lyRows);
  var baseManMap = buildManMap_(baseRows);
  var rrManMap   = buildManMap_(rrRows);
  var budManMap  = buildManMap_(budRows);
  var fcManMap   = buildManMap_(fcRows);
  var lyManMap   = buildManMap_(lyRows);
  var baseNrN2   = buildNrN2Map_(baseRows);
  var rrNrN2     = buildNrN2Map_(rrRows);
  var budNrN2    = buildNrN2Map_(budRows);
  var fcNrN2     = buildNrN2Map_(fcRows);
  var lyNrN2     = buildNrN2Map_(lyRows);
  var filters    = buildFilters_(baseRows);

  // Marketing & Media Investment: antes se computaba en frío (sin pre-warm) y
  // releía los 5 JSON de Drive por su cuenta en cada request de usuario — acá
  // reusa los rows ya leídos arriba (sin I/O extra) y deja el resultado
  // cacheado bajo la misma key que lee getMarketingData(), para que quede
  // tibio igual que el resto del dashboard (TTL 6h, este trigger cada 5h).
  try {
    var baseN2 = buildN2Map_(baseRows);
    var budN2  = buildN2Map_(budRows);
    var rrN2   = buildN2Map_(rrRows);
    var fcN2   = buildN2Map_(fcRows);
    var lyN2   = buildN2Map_(lyRows);
    var mktResult = computeMarketingData_(baseN2, budN2, rrN2, fcN2, lyN2);
    try { attachOvers_(mktResult); } catch (eOv) { Logger.log('preComputeAll: WARN Overs no se pudo agregar — ' + eOv.message); mktResult.overs = { error: 'No se pudieron agregar los Overs: ' + eOv.message }; }
    CacheService.getScriptCache().put('mkt_b2b_v6', JSON.stringify(mktResult), RESULT_CACHE_MAX_S);   // misma key que getMarketingData()
  } catch (e) {
    Logger.log('preComputeAll: WARN Marketing no se pudo pre-calentar — ' + e.message);
  }

  var lobs       = ['all', 'b2b', 'b2b2c'];
  var paisesList = ['all'].concat(filters.pais || []);
  var defaultYm  = LAST_ACTUALS_YM;
  var sc         = CacheService.getScriptCache();
  var count      = 0;

  lobs.forEach(function(lob) {
    paisesList.forEach(function(pais) {
      var isAllPais = (pais === 'all');
      var p    = { lob:lob, pais:pais, producto:'all', canal:'all', desde:defaultYm, hasta:defaultYm };
      var b2cP = { lob:'b2c', pais:pais, canal:'all', producto:'all' };
      var key  = makeCacheKey_(p);

      var result = {
        filters : filters,
        pnl     : computePnL_(p,    baseMap, rrMap, budMap, lyMap, fcMap),
        wf      : computeWf_(p,     baseMap, rrMap, budMap, lyMap, fcMap),
        evo     : computeEvo_(p,    baseMap, rrMap, budMap, lyMap, fcMap),
        b2cEvo  : computeEvo_(b2cP, baseMap, rrMap, budMap, lyMap, fcMap),
        compPnl : computeCompPnL_(p, baseMap, rrMap, budMap, lyMap, fcMap),
        ocConceptWf: isAllPais ? computeOcConceptWf_(p, baseManMap, rrManMap, budManMap, lyManMap, fcManMap) : null,
        nrBridgeWf : isAllPais ? computeNRBridgeWf_(p, baseNrN2,   rrNrN2,   budNrN2,   lyNrN2,   fcNrN2)   : null
      };

      writeResultCache_(key, result);
      count++;
    });
  });

  // Pre-warm quarterly ranges — pais='all' (vista más común del dashboard principal)
  // Incluye b2b × canal may/min para usuarios que filtran por canal
  var FY_QUARTERS = [fyRange_(0, 2), fyRange_(3, 5), fyRange_(6, 8), fyRange_(9, 11)];

  FY_QUARTERS.forEach(function(qt) {
    lobs.forEach(function(lob) {
      // pais='all', canal='all'
      var p = { lob:lob, pais:'all', producto:'all', canal:'all', desde:qt.desde, hasta:qt.hasta };
      writeResultCache_(makeCacheKey_(p), {
        filters : filters,
        pnl     : computePnL_(p,    baseMap, rrMap, budMap, lyMap, fcMap),
        wf      : computeWf_(p,     baseMap, rrMap, budMap, lyMap, fcMap),
        evo     : computeEvo_(p,    baseMap, rrMap, budMap, lyMap, fcMap),
        b2cEvo  : computeEvo_({ lob:'b2c', pais:'all', canal:'all', producto:'all' }, baseMap, rrMap, budMap, lyMap, fcMap),
        compPnl : computeCompPnL_(p, baseMap, rrMap, budMap, lyMap, fcMap),
        ocConceptWf: computeOcConceptWf_(p, baseManMap, rrManMap, budManMap, lyManMap, fcManMap),
        nrBridgeWf : computeNRBridgeWf_(p, baseNrN2,   rrNrN2,   budNrN2,   lyNrN2,   fcNrN2)
      });
      count++;

      // b2b × may y min (usuarios que filtran canal)
      if (lob === 'b2b') {
        ['may', 'min'].forEach(function(canal) {
          var pb = { lob:'b2b', pais:'all', producto:'all', canal:canal, desde:qt.desde, hasta:qt.hasta };
          writeResultCache_(makeCacheKey_(pb), {
            filters : filters,
            pnl     : computePnL_(pb,    baseMap, rrMap, budMap, lyMap, fcMap),
            wf      : computeWf_(pb,     baseMap, rrMap, budMap, lyMap, fcMap),
            evo     : computeEvo_(pb,    baseMap, rrMap, budMap, lyMap, fcMap),
            b2cEvo  : null,
            compPnl : computeCompPnL_(pb, baseMap, rrMap, budMap, lyMap, fcMap),
            ocConceptWf: computeOcConceptWf_(pb, baseManMap, rrManMap, budManMap, lyManMap, fcManMap),
            nrBridgeWf : computeNRBridgeWf_(pb, baseNrN2,   rrNrN2,   budNrN2,   lyNrN2,   fcNrN2)
          });
          count++;
        });
        // b2b × país específico × canal='all' (rango trimestral + filtro de país)
        CTRY_PAISES.filter(function(p){ return p !== 'all'; }).forEach(function(pais) {
          var pb = { lob:'b2b', pais:pais, producto:'all', canal:'all', desde:qt.desde, hasta:qt.hasta };
          writeResultCache_(makeCacheKey_(pb), {
            filters : filters,
            pnl     : computePnL_(pb,    baseMap, rrMap, budMap, lyMap, fcMap),
            wf      : computeWf_(pb,     baseMap, rrMap, budMap, lyMap, fcMap),
            evo     : computeEvo_(pb,    baseMap, rrMap, budMap, lyMap, fcMap),
            b2cEvo  : null,
            compPnl : computeCompPnL_(pb, baseMap, rrMap, budMap, lyMap, fcMap),
            ocConceptWf: null,
            nrBridgeWf : null
          });
          count++;
        });
      }
    });
  });

  // Pre-warm Country One-Page: 4 trimestres × todos los países
  // (usa los mapas ya cargados arriba — no vuelve a leer Drive)
  CTRY_QUARTERS.forEach(function(qt) {
    CTRY_PAISES.forEach(function(pais) {
      var ctryKey = _ctryPageCacheKey_(pais, qt.desde, qt.hasta);
      var ctryResult = _computeCountryPageResult_(
        pais, qt.desde, qt.hasta,
        baseMap, rrMap, budMap, lyMap, fcMap,
        baseManMap, rrManMap, budManMap, lyManMap,
        baseNrN2,   rrNrN2,   budNrN2,  lyNrN2
      );
      writeResultCache_(ctryKey, ctryResult);
      count++;
    });
  });

  Logger.log('preComputeAll OK: ' + count + ' combinaciones — ' + new Date());
}

// El Hub corre como USER_ACCESSING: si otro usuario del dominio llama un setup* con
// google.script.run, el trigger queda creado a su nombre y corre con su cuenta. Solo los
// admins lo pueden correr (auditoría ola 4, 2026-09-25).
var TRIGGER_ADMINS_ = ['diego.bracco@despegar.com', 'gregorio.minetti@despegar.com'];
function requireAdmin_(fn) {
  var email = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  if (TRIGGER_ADMINS_.indexOf(email) === -1) {
    throw new Error(fn + ': solo la pueden correr ' + TRIGGER_ADMINS_.join(', '));
  }
}

// Configurar trigger cada 5 h — ejecutar UNA SOLA VEZ manualmente
function setupDailyTrigger() {
  requireAdmin_('setupDailyTrigger');
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'preComputeAll') ScriptApp.deleteTrigger(t);
  });
  // Cada 5 h para mantener la cache L1 (TTL=6h) siempre caliente
  ScriptApp.newTrigger('preComputeAll')
    .timeBased()
    .everyHours(5)
    .create();
  Logger.log('Trigger configurado: preComputeAll cada 5 h.');
}

// ── Keep-alive: evita cold start para usuarios ─────────────────
function keepAlive() {
  CacheService.getScriptCache().put('_ka', '1', 60);
}

function setupKeepAliveTrigger() {
  requireAdmin_('setupKeepAliveTrigger');
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'keepAlive') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('keepAlive')
    .timeBased()
    .everyMinutes(5)
    .create();
  Logger.log('Keep-alive trigger configurado cada 5 minutos.');
}

// Cache en memoria compartida entre requests de la misma instancia V8.
// Funciona con USER_DEPLOYING: la instancia se reutiliza y la variable persiste.
// Se invalida llamando clearAllCache() cuando se suben JSONs nuevos a Drive.
var _jsonCache_ = {};

// Lee un JSON canónico desde Drive y devuelve rows.
// Primera llamada: lee Drive (~1-3s). Siguientes: retorno inmediato desde memoria.
function readJson_(fileId) {
  if (_jsonCache_[fileId]) return _jsonCache_[fileId];

  var blob   = DriveApp.getFileById(fileId).getBlob();
  var parsed = JSON.parse(blob.getDataAsString('UTF-8'));
  var cols   = parsed.cols.map(function(c) { return String(c).trim().toLowerCase(); });

  var rows = parsed.rows.map(function(r) {
    var obj = {};
    cols.forEach(function(c, i) { obj[c] = r[i]; });
    if (obj['fecha']) {
      var fp = String(obj['fecha']).split('-');
      obj['fecha'] = Date.UTC(parseInt(fp[0]), parseInt(fp[1]) - 1, parseInt(fp[2]));
    }
    obj['monto usd'] = parseFloat(obj['monto usd']) || 0;
    return obj;
  });

  _jsonCache_[fileId] = rows;
  return rows;
}

// ══════════════════════════════════════════════════════════════
//  Pre-agregación: iterar rows 1 sola vez → mapa clave→monto
//  Clave: 'lob§canal§pais§producto§n3§ym'  (N3 map)
//         'lob§canal§pais§producto§n2§ym'  (N2 map)
// ══════════════════════════════════════════════════════════════
// Normaliza valores conocidos de la columna "pais" que vienen con typos de BITUBIA
var _PAIS_VALUE_NORM_ = {
  'others countries' : 'other countries',
  'otros países'     : 'other countries',
  'otros paises'     : 'other countries',
  'other'            : 'other countries',
  // 'globales' viene del Reverso AxI (runrate.json B2B, ~13 filas/-$13.5K) — sin esto
  // caía en "Hispa" (no matcheaba paisFilter:'other countries' ni las exclusiones de
  // Hispa). 'koin' del mismo origen queda deliberadamente sin normalizar (Diego,
  // 2026-09-22: no aplica a este proceso).
  'globales'         : 'other countries'
};

// Canal normalization: b2b2c y b2c siempre usan 'all' (sin apertura de canal)
function _normCanal_(lob, can) {
  return (lob === 'b2b2c' || lob === 'b2c') ? 'all' : can;
}

// Los mapas se memorizan por array de filas: readJson_ devuelve siempre el mismo array por
// archivo, así que cambiar de LoB / filtro no vuelve a recorrer las filas (era ~70% de cada
// getAllData en caliente). Ni las filas ni los mapas se modifican después de armarse; las filas
// convertidas a Organic son un array nuevo en cada llamada y no se memorizan de más.
var _MAP_MEMO_ = new WeakMap();
function mapMemo_(rows, kind, build) {
  var m = _MAP_MEMO_.get(rows);
  if (!m) { m = {}; _MAP_MEMO_.set(rows, m); }
  return m[kind] || (m[kind] = build(rows));
}
function buildMap_(rows)     { return mapMemo_(rows, 'n3',   buildMapRaw_); }
function buildN2Map_(rows)   { return mapMemo_(rows, 'n2',   buildN2MapRaw_); }
function buildNrN2Map_(rows) { return mapMemo_(rows, 'nrn2', buildNrN2MapRaw_); }
function buildManMap_(rows)  { return mapMemo_(rows, 'man',  buildManMapRaw_); }

function buildMapRaw_(rows) {
  var map = {}, lastYm = '';
  rows.forEach(function(r) {
    if (!r['fecha']) return;
    var d   = new Date(r['fecha']);
    var ym  = d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');
    var n3  = String(r['p&l n3']||'').trim().toLowerCase();
    if (!n3) return;
    var lob  = String(r['lob']     ||'').trim().toLowerCase();
    var can  = _normCanal_(lob, String(r['canal']   ||'').trim().toLowerCase());
    var pai  = String(r['pais']    ||'').trim().toLowerCase();
    pai = _PAIS_VALUE_NORM_[pai] || pai;
    var prod = String(r['producto']||'').trim().toLowerCase();
    if (ym > lastYm) lastYm = ym;
    var key = lob+'§'+can+'§'+pai+'§'+prod+'§'+n3+'§'+ym;
    map[key] = (map[key]||0) + (r['monto usd']||0);
  });
  return { map: map, lastYm: lastYm };
}

function buildN2MapRaw_(rows) {
  var map = {}, lastYm = '';
  rows.forEach(function(r) {
    if (!r['fecha']) return;
    var d   = new Date(r['fecha']);
    var ym  = d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');
    var n2  = String(r['p&l n2']||'').trim().toLowerCase();
    if (!n2) return;
    var lob  = String(r['lob']     ||'').trim().toLowerCase();
    var can  = _normCanal_(lob, String(r['canal']   ||'').trim().toLowerCase());
    var pai  = String(r['pais']    ||'').trim().toLowerCase();
    pai = _PAIS_VALUE_NORM_[pai] || pai;
    var prod = String(r['producto']||'').trim().toLowerCase();
    if (ym > lastYm) lastYm = ym;
    map[lob+'§'+can+'§'+pai+'§'+prod+'§'+n2+'§'+ym] =
      (map[lob+'§'+can+'§'+pai+'§'+prod+'§'+n2+'§'+ym]||0) + (r['monto usd']||0);
  });
  return { map: map, lastYm: lastYm };
}

var _OC_N3_ = ['net revenue', 'cost of revenue', 'sales & marketing'];

function buildNrN2MapRaw_(rows) {
  var map = {}, lastYm = '';
  rows.forEach(function(r) {
    if (!r['fecha']) return;
    var n3 = String(r['p&l n3']||'').trim().toLowerCase();
    if (n3 !== 'net revenue') return;
    var n2 = String(r['p&l n2']||'').trim().toLowerCase();
    if (!n2) return;
    var d   = new Date(r['fecha']);
    var ym  = d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');
    var lob  = String(r['lob']     ||'').trim().toLowerCase();
    var can  = _normCanal_(lob, String(r['canal']   ||'').trim().toLowerCase());
    var pai  = String(r['pais']    ||'').trim().toLowerCase();
    pai = _PAIS_VALUE_NORM_[pai] || pai;
    var prod = String(r['producto']||'').trim().toLowerCase();
    if (ym > lastYm) lastYm = ym;
    map[lob+'§'+can+'§'+pai+'§'+prod+'§'+n2+'§'+ym] =
      (map[lob+'§'+can+'§'+pai+'§'+prod+'§'+n2+'§'+ym]||0) + (r['monto usd']||0);
  });
  return { map: map, lastYm: lastYm };
}

function buildManMapRaw_(rows) {
  var map = {}, detailMap = {}, lastYm = '';
  rows.forEach(function(r) {
    if (!r['fecha']) return;
    var n3 = String(r['p&l n3']||'').trim().toLowerCase();
    if (_OC_N3_.indexOf(n3) < 0) return;
    var n2 = String(r['p&l n2']||'').trim().toLowerCase() || n3;  // fallback a n3 si n2 vacío
    var mv = String(r['p&l managerial view']||'').trim() || 'Otros';
    // Fee SaaS (income from outsourced services) siempre en palancas (2026-11-30, Diego): conso y el Budget ya lo traen ahí,
    // pero lastrunrate.json de Drive (Glosario) le pone su propio Managerial View y en el bridge salía como concepto aparte.
    if (mv.toLowerCase().indexOf('outsourced') >= 0) mv = 'palancas';
    var d   = new Date(r['fecha']);
    var ym  = d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');
    var lob  = String(r['lob']     ||'').trim().toLowerCase();
    var can  = _normCanal_(lob, String(r['canal']   ||'').trim().toLowerCase());
    var pai  = String(r['pais']    ||'').trim().toLowerCase();
    pai = _PAIS_VALUE_NORM_[pai] || pai;
    var prod = String(r['producto']||'').trim().toLowerCase();
    if (ym > lastYm) lastYm = ym;
    var baseKey = lob+'§'+can+'§'+pai+'§'+prod+'§';
    map[baseKey+mv+'§'+ym] = (map[baseKey+mv+'§'+ym]||0) + (r['monto usd']||0);
    // detailMap: combina mv y n2 con '¶' dentro del slot del concepto,
    // así la clave mantiene 6 partes '§' y queryMap_ la parsea bien (ym queda en parts[5]).
    var dKey = baseKey + (mv+'¶'+n2) + '§' + ym;
    detailMap[dKey] = (detailMap[dKey]||0) + (r['monto usd']||0);
  });
  return { map: map, detailMap: detailMap, lastYm: lastYm };
}

// ── Índice de un mapa: claves parseadas una sola vez ──────────
// queryMap_ se llama cientos de veces por getAllData (computeEvo_: mes × grupo × fuente) y
// partir todas las claves con split en cada llamada era ~90% del tiempo en frío. El índice
// guarda las claves ya partidas en el orden original (las sumas dan idénticas) y agrupadas por
// mes para las consultas de un solo mes. Los mapas no se modifican después de buildMap_ & cía.
var _QM_INDEX_ = new WeakMap();
function queryIndex_(map) {
  var idx = _QM_INDEX_.get(map);
  if (idx) return idx;
  idx = { all: [], byYm: Object.create(null) };  // sin prototipo: byYm['constructor'] no devuelve una función
  var keys = Object.keys(map);
  for (var i = 0; i < keys.length; i++) {
    var parts = keys[i].split('§');
    var e = { lob: parts[0], can: parts[1], pai: parts[2], prod: parts[3], n3: parts[4], ym: parts[5], v: map[keys[i]] };
    idx.all.push(e);
    (idx.byYm[e.ym] || (idx.byYm[e.ym] = [])).push(e);
  }
  _QM_INDEX_.set(map, idx);
  return idx;
}

// ── Consultar el mapa con filtros ─────────────────────────────
function queryMap_(mapData, globalFilter, groupFilter, ymFrom, ymTo) {
  var index  = queryIndex_(mapData.map);
  var result = {};

  // Pre-computar filtros globales (lowercase una sola vez)
  var gl_lob  = globalFilter.lob      ? globalFilter.lob.toLowerCase()      : null;
  var gl_pai  = (globalFilter.pais    && globalFilter.pais    !== 'all') ? globalFilter.pais.toLowerCase().split('|') : null;
  var gl_can  = (globalFilter.canal   && globalFilter.canal   !== 'all') ? globalFilter.canal.toLowerCase()   : null;
  var gl_prod = (globalFilter.producto&& globalFilter.producto!== 'all') ? globalFilter.producto.toLowerCase(): null;

  // Pre-computar filtros de grupo
  var gf_lob    = groupFilter && groupFilter.lobFilter      ? groupFilter.lobFilter.toLowerCase()   : null;
  var gf_can    = groupFilter && groupFilter.canalFilter    ? groupFilter.canalFilter.toLowerCase() : null;
  var gf_pai    = groupFilter && groupFilter.paisFilter     ? groupFilter.paisFilter.toLowerCase()  : null;
  var gf_lexcl  = groupFilter && groupFilter.lobExclude     ? groupFilter.lobExclude.map(function(x){return x.toLowerCase();})    : null;
  var gf_pexcl  = groupFilter && groupFilter.paisExclude    ? groupFilter.paisExclude.map(function(x){return x.toLowerCase();})   : null;
  var gf_pmulti = groupFilter && groupFilter.paisMultiFilter? groupFilter.paisMultiFilter.map(function(x){return x.toLowerCase();}): null;

  var entries = (ymFrom && ymFrom === ymTo) ? (index.byYm[ymFrom] || []) : index.all;
  for (var i = 0; i < entries.length; i++) {
    var e = entries[i];
    var lob=e.lob, can=e.can, pai=e.pai, prod=e.prod, n3=e.n3, ym=e.ym;

    // Filtro fecha (rápido, string compare)
    if (ymFrom && ym < ymFrom) continue;
    if (ymTo   && ym > ymTo  ) continue;

    // Filtro lob global
    if (gl_lob) {
      if (gl_lob !== 'all') { if (lob !== gl_lob) continue; }
      else { if (lob === 'b2c') continue; }  // 'all' = B2B+B2B2C, excluye B2C
    }

    // Filtros globales simples
    if (gl_pai  && gl_pai.indexOf(pai) < 0)  continue;
    if (gl_can  && can  !== gl_can)  continue;
    if (gl_prod && prod !== gl_prod) continue;

    // Filtros de grupo
    if (gf_lob   && lob !== gf_lob)  continue;
    if (gf_can   && can !== gf_can)  continue;
    if (gf_lexcl && gf_lexcl.indexOf(lob) >= 0) continue;
    if (gf_pexcl && gf_pexcl.indexOf(pai) >= 0) continue;
    // paisMultiFilter: incluir solo si pais está en la lista (OR)
    if (gf_pmulti) { if (gf_pmulti.indexOf(pai) < 0) continue; }
    else if (gf_pai && pai !== gf_pai) continue;

    result[n3] = (result[n3]||0) + e.v;
  }
  return result;
}

// ── Baseline blended usando mapas ─────────────────────────────
function blendedFromMaps_(actMap, rrMap, budMap, globalFilter, groupFilter) {
  var lastAct = actMap.lastYm;
  var lastRR  = rrMap.lastYm;
  var desde   = globalFilter.desde || '2020-01';
  var hasta   = globalFilter.hasta || '2030-12';
  var result  = {};

  function merge(agg) {
    var ks = Object.keys(agg);
    for (var i=0;i<ks.length;i++) result[ks[i]] = (result[ks[i]]||0) + agg[ks[i]];
  }

  // Actuals: desde → min(hasta, lastAct)
  if (lastAct && desde <= lastAct) {
    var actTo = lastAct < hasta ? lastAct : hasta;
    if (desde <= actTo) merge(queryMap_(actMap, globalFilter, groupFilter, desde, actTo));
  }

  // Run Rate: max(desde, nextMonth(lastAct)) → min(hasta, lastRR)
  var rrFrom = nextMonth_(lastAct);
  if (rrFrom < desde) rrFrom = desde;
  if (rrFrom && rrFrom <= hasta && lastRR && lastRR >= rrFrom) {
    var rrTo = lastRR < hasta ? lastRR : hasta;
    if (rrFrom <= rrTo) merge(queryMap_(rrMap, globalFilter, groupFilter, rrFrom, rrTo));
  }

  // Budget: max(desde, nextMonth(lastRR)) → hasta
  var budFrom = nextMonth_(lastRR);
  if (budFrom < desde) budFrom = desde;
  if (budFrom && budFrom <= hasta) {
    merge(queryMap_(budMap, globalFilter, groupFilter, budFrom, hasta));
  }

  return result;
}

// ══════════════════════════════════════════════════════════════
//  Filtros para dropdowns
// ══════════════════════════════════════════════════════════════
function buildFilters_(baselineRows) {
  var seen = { pais: {}, producto: {} };
  baselineRows.forEach(function(r) {
    var v;
    v = String(r['pais']    || '').trim(); if (v) seen.pais[v]     = true;
    v = String(r['producto']|| '').trim(); if (v) seen.producto[v] = true;
  });
  var fy27 = [];
  for (var m = 4; m <= 12; m++) fy27.push('2026-' + String(m).padStart(2, '0'));
  for (var m = 1; m <= 3;  m++) fy27.push('2027-' + String(m).padStart(2, '0'));
  return {
    pais:        Object.keys(seen.pais).sort(),
    producto:    Object.keys(seen.producto).sort(),
    periods:     fy27,
    lastActuals: LAST_ACTUALS_YM,
    lastRunRate: LAST_RR_YM
  };
}

// ══════════════════════════════════════════════════════════════
//  P&L Summary
// ══════════════════════════════════════════════════════════════
function computePnL_(p, actMap, rrMap, budMap, actPrevMap, fcMap) {
  var lobKey = (p.lob && CANAL_GROUPS_BY_LOB[p.lob]) ? p.lob : 'all';
  var GROUPS = CANAL_GROUPS_BY_LOB[lobKey];

  var METRICS = [
    { id:'orders', n3:'orders',         label:'Orders',                fmt:'K' },
    { id:'gb',     n3:'gross bookings', label:'Gross Bookings',        fmt:'M' },
    { id:'nr',     n3:'net revenue',    label:'Net Revenue',          fmt:'M' },
    { id:'oc',     n3:null,             label:'Operating Contribution',fmt:'M' }
  ];

  // YoY filter: mismo período año anterior
  var yoyFilter = Object.assign({}, p);
  if (p.desde) yoyFilter.desde = shiftYear_(p.desde,-1);
  if (p.hasta) yoyFilter.hasta = shiftYear_(p.hasta,-1);

  // Portfolio total = todos los lobs (sin filtro lob → incluye B2C)
  var portfolioFilter = { desde:p.desde, hasta:p.hasta, pais:p.pais, producto:p.producto };

  var result = { groups: GROUPS.map(function(g){return g.label;}), rows:[] };

  METRICS.forEach(function(m) {
    // Portfolio total (denominador del share) — calculado UNA vez por métrica
    var portBlended = blendedFromMaps_(actMap, rrMap, budMap, portfolioFilter, null);
    var portTotalVal = m.n3 ? (portBlended[m.n3]||0) : calcOC(portBlended);

    var cols = GROUPS.map(function(g) {
      var blended = blendedFromMaps_(actMap, rrMap, budMap, p, g);
      var bud     = queryMap_(budMap,            p, g, p.desde, p.hasta);
      var rr      = queryMap_(rrMap,             p, g, p.desde, p.hasta);
      var fc      = queryMap_(fcMap || budMap,   p, g, p.desde, p.hasta);
      var actYoY  = queryMap_(actPrevMap || actMap, yoyFilter, g, yoyFilter.desde, yoyFilter.hasta);

      var aVal  = m.n3 ? (blended[m.n3]||0) : calcOC(blended);
      var bVal  = m.n3 ? (bud[m.n3]||0)     : calcOC(bud);
      var rVal  = m.n3 ? (rr[m.n3]||0)      : calcOC(rr);
      var fcVal = m.n3 ? (fc[m.n3]||0)      : calcOC(fc);
      var yVal  = m.n3 ? (actYoY[m.n3]||0)  : calcOC(actYoY);

      return {
        actual    : aVal,
        budget    : bVal,
        runRate   : rVal,
        forecast  : fcVal,
        lyVal     : yVal,
        varBudAbs : aVal-bVal,
        varBudPct : bVal  !==0 ? (aVal-bVal) /Math.abs(bVal) *100 : null,
        varRRAbs  : aVal-rVal,
        varRRPct  : rVal  !==0 ? (aVal-rVal) /Math.abs(rVal) *100 : null,
        varFcAbs  : aVal-fcVal,
        varFcPct  : fcVal !==0 ? (aVal-fcVal)/Math.abs(fcVal)*100 : null,
        varLYAbs  : aVal-yVal,
        yoyPct    : yVal  !==0 ? (aVal-yVal) /Math.abs(yVal) *100 : null,
        sharePct  : portTotalVal!==0 ? aVal/portTotalVal*100 : null
      };
    });
    result.rows.push({ id:m.id, label:m.label, fmt:m.fmt, cols:cols });
  });
  return result;
}

// ── Comparison PnL: B2C vs WLs vs B2B vs Total Portfolio ─────
function computeCompPnL_(p, actMap, rrMap, budMap, actPrevMap, fcMap) {
  var COMP_GROUPS = [
    { id:'b2c',      label:'B2C',             lobFilter:'b2c',   canalFilter:null, paisFilter:null, paisExclude:null, lobExclude:null      },
    { id:'combined', label:'B2B + B2B2C',     lobFilter:null,    canalFilter:null, paisFilter:null, paisExclude:null, lobExclude:['b2c']   },
    { id:'wls',      label:'WLs (B2B2C)',     lobFilter:'b2b2c', canalFilter:null, paisFilter:null, paisExclude:null, lobExclude:null      },
    { id:'b2b',      label:'B2B',             lobFilter:'b2b',   canalFilter:null, paisFilter:null, paisExclude:null, lobExclude:null      },
    { id:'total',    label:'Total Portfolio', lobFilter:null,    canalFilter:null, paisFilter:null, paisExclude:null, lobExclude:null      }
  ];
  var METRICS = [
    { id:'orders', n3:'orders',         label:'Orders',                fmt:'K' },
    { id:'gb',     n3:'gross bookings', label:'Gross Bookings',        fmt:'M' },
    { id:'nr',     n3:'net revenue',    label:'Net Revenue',          fmt:'M' },
    { id:'oc',     n3:null,             label:'Operating Contribution',fmt:'M' }
  ];
  // No top-level lob filter — each group's lobFilter/lobExclude controls segmentation
  var cp = { desde:p.desde, hasta:p.hasta, pais:p.pais, canal:p.canal, producto:p.producto };
  var yoyFilter = Object.assign({}, cp);
  if (cp.desde) yoyFilter.desde = shiftYear_(cp.desde, -1);
  if (cp.hasta) yoyFilter.hasta = shiftYear_(cp.hasta, -1);

  var result = { groups: COMP_GROUPS.map(function(g){ return g.label; }), rows: [] };

  METRICS.forEach(function(m) {
    var cols = COMP_GROUPS.map(function(g) {
      var blended = blendedFromMaps_(actMap, rrMap, budMap, cp, g);
      var bud     = queryMap_(budMap,              cp, g, cp.desde, cp.hasta);
      var rr      = queryMap_(rrMap,               cp, g, cp.desde, cp.hasta);
      var fc      = queryMap_(fcMap || budMap,      cp, g, cp.desde, cp.hasta);
      var actYoY  = queryMap_(actPrevMap || actMap, yoyFilter, g, yoyFilter.desde, yoyFilter.hasta);

      var aVal  = m.n3 ? (blended[m.n3]||0) : calcOC(blended);
      var bVal  = m.n3 ? (bud[m.n3]||0)     : calcOC(bud);
      var rVal  = m.n3 ? (rr[m.n3]||0)      : calcOC(rr);
      var fcVal = m.n3 ? (fc[m.n3]||0)      : calcOC(fc);
      var yVal  = m.n3 ? (actYoY[m.n3]||0)  : calcOC(actYoY);

      return {
        actual   : aVal,
        budget   : bVal,
        lastYear : yVal,
        runRate  : rVal,
        forecast : fcVal,
        varBudPct: bVal  !==0 ? (aVal-bVal) /Math.abs(bVal) *100 : null,
        varRRPct : rVal  !==0 ? (aVal-rVal) /Math.abs(rVal) *100 : null,
        varFcPct : fcVal !==0 ? (aVal-fcVal)/Math.abs(fcVal)*100 : null,
        yoyPct   : yVal  !==0 ? (aVal-yVal) /Math.abs(yVal) *100 : null
      };
    });
    result.rows.push({ id: m.id, label: m.label, fmt: m.fmt, cols: cols });
  });

  return result;
}

// ══════════════════════════════════════════════════════════════
//  Waterfall
// ══════════════════════════════════════════════════════════════
// Ajustar keys si los valores de 'producto' en el spreadsheet difieren
var WF_PROD_DEFS = [
  { label:'Flights', key:'flights'  },
  { label:'Hotels',  key:'hotels'   },
  { label:'Packs',   key:'packages general' }
];

function computeWf_(p, actMap, rrMap, budMap, actPrevMap, fcMap) {
  var lobKey = (p.lob && WF_GROUPS_BY_LOB[p.lob]) ? p.lob : 'all';
  var GROUPS = WF_GROUPS_BY_LOB[lobKey];
  var CTRY_GROUPS = GROUPS.filter(function(g){ return !g.paisMultiFilter; });

  var METRICS = [
    { id:'gb', n3:'gross bookings', label:'Gross Bookings'    },
    { id:'nr', n3:'net revenue',    label:'Net Revenue'      },
    { id:'oc', n3:null,             label:'Operating Contribution'  }
  ];

  var yoyFilter = Object.assign({}, p);
  if (p.desde) yoyFilter.desde = shiftYear_(p.desde,-1);
  if (p.hasta) yoyFilter.hasta = shiftYear_(p.hasta,-1);

  var pWithCanal = (p.canal && p.canal !== 'all') ? Object.assign({}, p) : p;
  var lyMap = actPrevMap || actMap;

  // ── Pre-computar todas las queries UNA SOLA VEZ (independiente de métrica) ──
  var _agg_total = {
    bl:  blendedFromMaps_(actMap, rrMap, budMap, pWithCanal, null),
    bud: queryMap_(budMap,        pWithCanal, null, p.desde,        p.hasta),
    rr:  queryMap_(rrMap,         pWithCanal, null, p.desde,        p.hasta),
    fc:  queryMap_(fcMap || budMap, pWithCanal, null, p.desde,      p.hasta),
    yoy: queryMap_(lyMap,         yoyFilter,   null, yoyFilter.desde, yoyFilter.hasta)
  };

  var _agg_groups = GROUPS.map(function(g) {
    var gf = {
      paisFilter:      g.paisFilter      || null,
      paisExclude:     g.paisExclude     || null,
      paisMultiFilter: g.paisMultiFilter || null,
      canalFilter:     (p.canal && p.canal !== 'all') ? p.canal : null,
      lobFilter:       null
    };
    return {
      label: g.label,
      bl:  blendedFromMaps_(actMap, rrMap, budMap, pWithCanal, gf),
      bud: queryMap_(budMap,          pWithCanal, gf, p.desde,        p.hasta),
      rr:  queryMap_(rrMap,           pWithCanal, gf, p.desde,        p.hasta),
      fc:  queryMap_(fcMap || budMap, pWithCanal, gf, p.desde,        p.hasta),
      yoy: queryMap_(lyMap,           yoyFilter,  gf, yoyFilter.desde, yoyFilter.hasta)
    };
  });

  var _agg_ctry_prod = CTRY_GROUPS.map(function(g) {
    var gf = {
      paisFilter:      g.paisFilter  || null,
      paisExclude:     g.paisExclude || null,
      paisMultiFilter: null,
      canalFilter:     (p.canal && p.canal !== 'all') ? p.canal : null,
      lobFilter:       null
    };
    return {
      label: g.label,
      prods: WF_PROD_DEFS.map(function(pd) {
        var pf = Object.assign({}, pWithCanal, { producto: pd.key });
        var yf = Object.assign({}, yoyFilter,  { producto: pd.key });
        return {
          label: pd.label,
          bl:  blendedFromMaps_(actMap, rrMap, budMap, pf, gf),
          bud: queryMap_(budMap, pf, gf, p.desde,        p.hasta),
          yoy: queryMap_(lyMap,  yf, gf, yoyFilter.desde, yoyFilter.hasta)
        };
      })
    };
  });

  // ── Extraer valores por métrica (sin más queries al mapa) ──
  var result = { groups: GROUPS.map(function(g){return g.label;}), metrics:[] };

  METRICS.forEach(function(m) {
    function val(agg) { return m.n3 ? (agg[m.n3]||0) : calcOC(agg); }

    var blendTotal = val(_agg_total.bl);
    var budTotal   = val(_agg_total.bud);
    var rrTotal    = val(_agg_total.rr);
    var fcTotal    = val(_agg_total.fc);
    var yoyAllVal  = val(_agg_total.yoy);

    var byGroup = _agg_groups.map(function(a) {
      var blVal = val(a.bl),  buVal = val(a.bud), rrVal = val(a.rr),
          fcVal = val(a.fc),  yyVal = val(a.yoy);
      return {
        label:    a.label,
        baseline: blVal,
        budget:   buVal,
        runRate:  rrVal,
        forecast: fcVal,
        delta:    blVal - buVal,
        baseYoY:  yyVal!==0 ? (blVal-yyVal)/Math.abs(yyVal)*100 : null,
        _yoyAbs:  yyVal
      };
    });

    var byGroupMap = {};
    byGroup.forEach(function(g){ byGroupMap[g.label] = g; });

    var byCountryProd = _agg_ctry_prod.map(function(ctry) {
      var grp    = byGroupMap[ctry.label] || {};
      var ctryBl = grp.baseline || 0;
      var ctryBu = grp.budget   || 0;
      var ctryYY = grp._yoyAbs  || 0;
      var prodRows = ctry.prods.map(function(pa) {
        return {
          label: pa.label,
          bl: val(pa.bl),
          bu: val(pa.bud),
          yy: val(pa.yoy)
        };
      });
      var sBl = prodRows.reduce(function(s,r){return s+r.bl;},0);
      var sBu = prodRows.reduce(function(s,r){return s+r.bu;},0);
      var sYY = prodRows.reduce(function(s,r){return s+r.yy;},0);
      prodRows.push({ label:'ONA', bl:ctryBl-sBl, bu:ctryBu-sBu, yy:ctryYY-sYY });
      return { label:ctry.label, bl:ctryBl, bu:ctryBu, yy:ctryYY, prods:prodRows };
    });

    // Fila Total
    var totProdRows = WF_PROD_DEFS.map(function(pd, pi) {
      return {
        label: pd.label,
        bl: byCountryProd.reduce(function(s,c){return s+c.prods[pi].bl;},0),
        bu: byCountryProd.reduce(function(s,c){return s+c.prods[pi].bu;},0),
        yy: byCountryProd.reduce(function(s,c){return s+c.prods[pi].yy;},0)
      };
    });
    var sProdBl = totProdRows.reduce(function(s,r){return s+r.bl;},0);
    var sProdBu = totProdRows.reduce(function(s,r){return s+r.bu;},0);
    var sProdYY = totProdRows.reduce(function(s,r){return s+r.yy;},0);
    totProdRows.push({ label:'ONA', bl:blendTotal-sProdBl, bu:budTotal-sProdBu, yy:yoyAllVal-sProdYY });
    byCountryProd.push({ label:'Total', bl:blendTotal, bu:budTotal, yy:yoyAllVal, prods:totProdRows });

    result.metrics.push({
      id:             m.id,
      label:          m.label,
      baselineTotal:  blendTotal,
      budgetTotal:    budTotal,
      runRateTotal:   rrTotal,
      forecastTotal:  fcTotal,
      lyTotal:        yoyAllVal,
      totalYoY:       yoyAllVal!==0 ? (blendTotal-yoyAllVal)/Math.abs(yoyAllVal)*100 : null,
      byGroup:        byGroup,
      byCountryProd:  byCountryProd
    });
  });
  return result;
}

// Palancas por negocio (2026-11-30, Diego): en el bridge de OC por concepto, "palancas" se abre en B2B2C, B2B-MAY y B2B-MIN
// (mismo filtro que los grupos del bridge por grupo). Lo que no cae en ninguno (no debería haber: 'all' = B2B + B2B2C) va a
// "Palancas otros". Con el filtro de LoB / canal puesto quedan solo los que tienen datos.
var _OC_PALANCAS_SPLIT_ = [
  { label: 'Palancas B2B2C',   gf: { lobFilter: 'b2b2c' } },
  { label: 'Palancas B2B-MAY', gf: { lobFilter: 'b2b', canalFilter: 'may' } },
  { label: 'Palancas B2B-MIN', gf: { lobFilter: 'b2b', canalFilter: 'min' } }
];

function computeOcConceptWf_(p, actManMap, rrManMap, budManMap, lyManMap, fcManMap) {
  fcManMap = fcManMap || budManMap;   // fallback: sin forecast, el ancla es Budget
  var pWithCanal = (p.canal && p.canal !== 'all') ? Object.assign({}, p) : p;
  var yoyFilter  = Object.assign({}, pWithCanal);
  if (p.desde) yoyFilter.desde = shiftYear_(p.desde, -1);
  if (p.hasta)  yoyFilter.hasta  = shiftYear_(p.hasta,  -1);

  // Detail maps (concept slot = "mv¶n2")
  var actDet  = { map: actManMap.detailMap, lastYm: actManMap.lastYm };
  var rrDet   = { map: rrManMap.detailMap,  lastYm: rrManMap.lastYm };
  var budDet  = { map: budManMap.detailMap, lastYm: budManMap.lastYm };
  var fcDet   = { map: fcManMap.detailMap,  lastYm: fcManMap.lastYm };
  var lyDet   = lyManMap ? { map: lyManMap.detailMap, lastYm: lyManMap.lastYm } : null;

  // Totales y detalle por concepto con un filtro de grupo (gf = null: sin filtro)
  function vals(gf) {
    return {
      a: blendedFromMaps_(actManMap, rrManMap, budManMap, pWithCanal, gf),
      b: queryMap_(budManMap, pWithCanal, gf, p.desde, p.hasta),
      r: queryMap_(rrManMap,  pWithCanal, gf, p.desde, p.hasta),
      f: queryMap_(fcManMap,  pWithCanal, gf, p.desde, p.hasta),
      l: lyManMap ? queryMap_(lyManMap, yoyFilter, gf, yoyFilter.desde, yoyFilter.hasta) : {},
      aD: blendedFromMaps_(actDet, rrDet, budDet, pWithCanal, gf),
      bD: queryMap_(budDet, pWithCanal, gf, p.desde, p.hasta),
      rD: queryMap_(rrDet,  pWithCanal, gf, p.desde, p.hasta),
      fD: queryMap_(fcDet,  pWithCanal, gf, p.desde, p.hasta),
      lD: lyDet ? queryMap_(lyDet, yoyFilter, gf, yoyFilter.desde, yoyFilter.hasta) : {}
    };
  }
  function mk(label, aVal, bVal, rVal, fVal, lVal, comps) {
    return { label: label, baseline: aVal, budget: bVal, runRate: rVal, forecast: fVal, lastYear: lVal,
             deltaVsBud: aVal-bVal, deltaVsRR: aVal-rVal, deltaVsForecast: aVal-fVal, deltaVsLY: aVal-lVal, components: comps };
  }
  function concept(mv, label, V) {
    // Build components: detail keys that start with "mv¶"
    var prefix = mv + '¶';
    var compKeys = Object.keys(V.aD).filter(function(k){ return k.indexOf(prefix) === 0; });
    var comps = compKeys.map(function(k) {
      var n3label = k.slice(prefix.length);
      var cA = V.aD[k] || 0, cB = V.bD[k] || 0, cR = V.rD[k] || 0, cF = V.fD[k] || 0, cL = V.lD[k] || 0;
      return { label: n3label.charAt(0).toUpperCase()+n3label.slice(1),
               baseline: cA, budget: cB, runRate: cR, forecast: cF, lastYear: cL,
               deltaVsBud: cA-cB, deltaVsRR: cA-cR, deltaVsForecast: cA-cF, deltaVsLY: cA-cL };
    });
    comps.sort(function(a,b){ return Math.abs(b.deltaVsBud)-Math.abs(a.deltaVsBud); });
    return mk(label, V.a[mv] || 0, V.b[mv] || 0, V.r[mv] || 0, V.f[mv] || 0, V.l[mv] || 0, comps);
  }

  var V0 = vals(null);
  var conceptSet = {};
  [V0.a, V0.b, V0.r, V0.f].forEach(function(obj) {
    Object.keys(obj).forEach(function(k) { if (k) conceptSet[k] = true; });
  });

  var baseTotal = 0, budTotal = 0, rrTotal = 0, fcTotal = 0, lyTotal = 0;
  var concepts = [];
  Object.keys(conceptSet).forEach(function(mv) {
    var c = concept(mv, mv, V0);
    baseTotal += c.baseline;
    budTotal  += c.budget;
    rrTotal   += c.runRate;
    fcTotal   += c.forecast;
    lyTotal   += c.lastYear;
    if (mv !== 'palancas') { concepts.push(c); return; }
    var rest = { a: c.baseline, b: c.budget, r: c.runRate, f: c.forecast, l: c.lastYear };
    _OC_PALANCAS_SPLIT_.forEach(function(sp) {
      var x = concept(mv, sp.label, vals(sp.gf));
      rest.a -= x.baseline; rest.b -= x.budget; rest.r -= x.runRate; rest.f -= x.forecast; rest.l -= x.lastYear;
      if (x.baseline || x.budget || x.runRate || x.forecast || x.lastYear) concepts.push(x);
    });
    if ([rest.a, rest.b, rest.r, rest.f, rest.l].some(function(v){ return Math.abs(v) >= 0.5; }))
      concepts.push(mk('Palancas otros', rest.a, rest.b, rest.r, rest.f, rest.l, []));
  });

  return { baseTotal: baseTotal, budTotal: budTotal, rrTotal: rrTotal, fcTotal: fcTotal, lyTotal: lyTotal, concepts: concepts };
}

// Barra "FX" del bridge de OC por concepto (2026-11-30, Diego): con Organic YES y Goal Budget o Last RR, `nom` es el bridge nominal
// y `org` el organic (baseline y goal a TC Budget). Los conceptos muestran los deltas NOMINALES (los de Organic NO) y la barra FX
// es todo lo que agrega el organic (Δ organic − Δ nominal); los extremos son los organic que muestra el dashboard:
// Goal organic → conceptos nominales → FX → Baseline organic. FX lleva baseline / goal = organic − nominal, así la tabla cierra.
// Ej. H2 vs Last RR (30/11): 31,44 → +4,29 nominal → FX +1,50 → 37,23.
function withFxConcept_(nom, org) {
  var fx = { label: 'FX', fx: true,
             baseline: org.baseTotal - nom.baseTotal, budget: org.budTotal - nom.budTotal, runRate: org.rrTotal - nom.rrTotal,
             forecast: org.fcTotal - nom.fcTotal, lastYear: org.lyTotal - nom.lyTotal, components: [] };
  fx.deltaVsBud = fx.baseline - fx.budget; fx.deltaVsRR = fx.baseline - fx.runRate;
  fx.deltaVsForecast = fx.baseline - fx.forecast; fx.deltaVsLY = fx.baseline - fx.lastYear;
  return { baseTotal: org.baseTotal, budTotal: org.budTotal, rrTotal: org.rrTotal, fcTotal: org.fcTotal, lyTotal: org.lyTotal,
           fxBridge: true, concepts: nom.concepts.concat([fx]) };
}

var _NR_BRIDGE_GROUPS_ = [
  { label: 'Up front + Cust. fees',          pats: ['up front', 'customer fee'] },
  { label: 'Back end + Other inc. + Media',  pats: ['back end', 'other incentive', 'media'] },
  { label: 'Fee SaaS',                       pats: ['outsourced'] },
  { label: 'Revenue taxes',                  pats: ['revenue tax', 'tax'] },
  { label: 'Cancellations',                  pats: ['cancellat'] }
];

function computeNRBridgeWf_(p, actNrN2Map, rrNrN2Map, budNrN2Map, lyNrN2Map, fcNrN2Map) {
  fcNrN2Map = fcNrN2Map || budNrN2Map;   // fallback: sin forecast, el ancla es Budget
  var pWithCanal = (p.canal && p.canal !== 'all') ? Object.assign({}, p) : p;
  var yoyFilter  = Object.assign({}, pWithCanal);
  if (p.desde) yoyFilter.desde = shiftYear_(p.desde, -1);
  if (p.hasta)  yoyFilter.hasta  = shiftYear_(p.hasta,  -1);

  var blended = blendedFromMaps_(actNrN2Map, rrNrN2Map, budNrN2Map, pWithCanal, null);
  var bud     = queryMap_(budNrN2Map, pWithCanal, null, p.desde,        p.hasta);
  var rr      = queryMap_(rrNrN2Map,  pWithCanal, null, p.desde,        p.hasta);
  var fc      = queryMap_(fcNrN2Map,  pWithCanal, null, p.desde,        p.hasta);
  var ly      = lyNrN2Map ? queryMap_(lyNrN2Map, yoyFilter, null, yoyFilter.desde, yoyFilter.hasta) : {};

  var allKeys = {};
  [blended, bud, rr, fc].forEach(function(obj){ Object.keys(obj).forEach(function(k){ allKeys[k]=true; }); });

  // Match the 5 defined groups
  var groupedKeys = {};
  var groups = _NR_BRIDGE_GROUPS_.map(function(g) {
    var aVal=0, bVal=0, rVal=0, fVal=0, lVal=0, comps=[];
    Object.keys(allKeys).forEach(function(k){
      if (g.pats.some(function(pat){ return k.indexOf(pat)>=0; })) {
        var kA=blended[k]||0, kB=bud[k]||0, kR=rr[k]||0, kF=fc[k]||0, kL=ly[k]||0;
        aVal+=kA; bVal+=kB; rVal+=kR; fVal+=kF; lVal+=kL;
        comps.push({ label:k.charAt(0).toUpperCase()+k.slice(1),
                     baseline:kA, budget:kB, runRate:kR, forecast:kF, lastYear:kL,
                     deltaVsBud:kA-kB, deltaVsRR:kA-kR, deltaVsForecast:kA-kF, deltaVsLY:kA-kL });
        groupedKeys[k]=true;
      }
    });
    return { label:g.label, baseline:aVal, budget:bVal, runRate:rVal, forecast:fVal, lastYear:lVal,
             deltaVsBud:aVal-bVal, deltaVsRR:aVal-rVal, deltaVsForecast:aVal-fVal, deltaVsLY:aVal-lVal, components:comps };
  });

  // Catch-all: breakage + anything unmatched → "Breakage + Otros"
  var oA=0, oB=0, oR=0, oF=0, oL=0, oComps=[];
  Object.keys(allKeys).forEach(function(k){
    if (!groupedKeys[k]){
      var kA=blended[k]||0, kB=bud[k]||0, kR=rr[k]||0, kF=fc[k]||0, kL=ly[k]||0;
      oA+=kA; oB+=kB; oR+=kR; oF+=kF; oL+=kL;
      oComps.push({ label:k.charAt(0).toUpperCase()+k.slice(1),
                    baseline:kA, budget:kB, runRate:kR, forecast:kF, lastYear:kL,
                    deltaVsBud:kA-kB, deltaVsRR:kA-kR, deltaVsForecast:kA-kF, deltaVsLY:kA-kL });
    }
  });
  groups.push({ label:'Breakage + Otros', baseline:oA, budget:oB, runRate:oR, forecast:oF, lastYear:oL,
                deltaVsBud:oA-oB, deltaVsRR:oA-oR, deltaVsForecast:oA-oF, deltaVsLY:oA-oL, components:oComps });

  var baseTotal=Object.keys(blended).reduce(function(s,k){return s+(blended[k]||0);},0);
  var budTotal =Object.keys(bud).reduce(function(s,k){return s+(bud[k]||0);},0);
  var rrTotal  =Object.keys(rr).reduce(function(s,k){return s+(rr[k]||0);},0);
  var fcTotal  =Object.keys(fc).reduce(function(s,k){return s+(fc[k]||0);},0);
  var lyTotal  =Object.keys(ly).reduce(function(s,k){ return s+(ly[k]||0); },0);

  return { baseTotal:baseTotal, budTotal:budTotal, rrTotal:rrTotal, fcTotal:fcTotal, lyTotal:lyTotal, groups:groups };
}

// ══════════════════════════════════════════════════════════════
//  Evolución mensual (siempre Abr 2026 → último mes disponible)
// ══════════════════════════════════════════════════════════════
function computeEvo_(p, actMap, rrMap, budMap, actPrevMap, fcMap) {
  var METRICS = [
    { id:'gb', n3:'gross bookings', label:'Gross Bookings'   },
    { id:'nr', n3:'net revenue',    label:'Net Revenue'     },
    { id:'oc', n3:null,             label:'Operating Contribution' }
  ];

  var START = FY_START_YM;

  // Recolectar todos los períodos disponibles desde START
  // actPrevMap cubre FY24/25/26 (meses anteriores a 2026-04); actMap cubre FY27
  var allPeriods = {};
  var mapsToScan = [actMap, rrMap, budMap];
  if (actPrevMap) mapsToScan.push(actPrevMap);
  mapsToScan.forEach(function(md) {
    Object.keys(md.map).forEach(function(key) {
      var ym = key.split('§')[5];
      if (ym >= START) allPeriods[ym] = true;
    });
  });
  var periods = Object.keys(allPeriods).sort();

  // Filtro base sin fechas (las fechas las controla el rango de períodos)
  var baseFilter = { lob: p.lob, pais: p.pais, canal: p.canal, producto: p.producto };

  var result = { periods: periods, metrics: [] };

  METRICS.forEach(function(m) {
    var actByMonth = {}, budByMonth = {}, rrByMonth = {}, fcByMonth = {}, lyByMonth = {};
    periods.forEach(function(ym) {
      // Para FY27 (>= 2026-04): actMap = baseline (contiene todo el FY27 blended)
      // Para períodos históricos: actPrevMap
      var actSrc = (ym >= FY_START_YM) ? actMap : (actPrevMap || actMap);
      var a  = queryMap_(actSrc,           baseFilter, null, ym, ym);
      var b  = queryMap_(budMap,           baseFilter, null, ym, ym);
      var r  = queryMap_(rrMap,            baseFilter, null, ym, ym);
      var fc = queryMap_(fcMap || budMap,  baseFilter, null, ym, ym);
      actByMonth[ym] = m.n3 ? (a[m.n3] ||0) : calcOC(a);
      budByMonth[ym] = m.n3 ? (b[m.n3] ||0) : calcOC(b);
      rrByMonth[ym]  = m.n3 ? (r[m.n3] ||0) : calcOC(r);
      fcByMonth[ym]  = m.n3 ? (fc[m.n3]||0) : calcOC(fc);

      // Last Year: mismo mes del año anterior. START ya no incluye el año previo
      // en `periods`, así que se calcula acá con el mismo criterio de fuente que actSrc.
      var lyYm  = shiftYear_(ym, -1);
      var lySrc = (lyYm >= FY_START_YM) ? actMap : (actPrevMap || actMap);
      var ly    = queryMap_(lySrc, baseFilter, null, lyYm, lyYm);
      lyByMonth[ym] = m.n3 ? (ly[m.n3]||0) : calcOC(ly);
    });
    result.metrics.push({
      id:       m.id,
      label:    m.label,
      actuals:  periods.map(function(ym){ return actByMonth[ym]||null; }),
      budget:   periods.map(function(ym){ return budByMonth[ym]||null; }),
      runRate:  periods.map(function(ym){ return rrByMonth[ym] ||null; }),
      forecast: periods.map(function(ym){ return fcByMonth[ym] ||null; }),
      lastYear: periods.map(function(ym){ return lyByMonth[ym] ||null; })
    });
  });

  // Per-country YoY breakdown (FY27 only).
  // Para B2B usa los mismos grupos que el Cuadro Resumen P&L / Waterfall (WF_GROUPS_BY_LOB.b2b):
  // Brasil, Mexico, Globales, Hispa, OPS+RG. El resto de LoBs (B2B2C, all) mantiene el
  // desglose genérico con Argentina propia (no coincide con ningún cuadro de esos LoBs).
  var CTRY_EVO_DEFS_ = (p.lob === 'b2b') ? [
    { label:'Brasil',   gf:{ paisFilter:'brasil',          paisExclude:null } },
    { label:'Mexico',   gf:{ paisFilter:'mexico',          paisExclude:null } },
    { label:'Globales', gf:{ paisFilter:'other countries', paisExclude:null } },
    { label:'Hispa',    gf:{ paisFilter:null, paisExclude:['brasil','mexico','other countries','usa','uruguay','paraguay','ops','rg','ops + rg'] } },
    { label:'OPS+RG',   gf:{ paisMultiFilter:['ops','rg','ops + rg'] } }
  ] : [
    { label:'Brasil',            gf:{ paisFilter:'brasil',    paisExclude:null } },
    { label:'Mexico',            gf:{ paisFilter:'mexico',    paisExclude:null } },
    { label:'Argentina',         gf:{ paisFilter:'argentina', paisExclude:null } },
    { label:'Rest of Countries', gf:{ paisFilter:null, paisExclude:['brasil','mexico','argentina','rg','ops','ops + rg'] } },
    { label:'RG',                gf:{ paisMultiFilter:['rg','ops','ops + rg'] } }
  ];
  var ctryFilter   = { lob:p.lob, pais:'all', canal:p.canal, producto:p.producto };
  var fyPeriods_ = periods.filter(function(ym){ return ym>=FY_START_YM&&ym<=FY_END_YM; });

  result.byCountry  = CTRY_EVO_DEFS_.map(function(cdef) {
    var metData = {};
    METRICS.forEach(function(m) {
      var actArr=[], budArr=[], rrArr=[], lyArr=[];
      fyPeriods_.forEach(function(ym) {
        // Distinguir meses reales vs proyectados para el gráfico (sólido vs punteado)
        var isAct = ym <= LAST_ACTUALS_YM;
        // Para ambos tipos, el valor viene del baseline (actMap = baselineMap)
        var bl   = queryMap_(actMap,          ctryFilter, cdef.gf, ym, ym);
        var b    = queryMap_(budMap,           ctryFilter, cdef.gf, ym, ym);
        var lyYm = (parseInt(ym.split('-')[0])-1)+'-'+ym.split('-')[1];
        var lyA  = queryMap_(actPrevMap||actMap, ctryFilter, cdef.gf, lyYm, lyYm);
        var fn   = function(obj){ return m.n3 ? (obj[m.n3]||0) : calcOC(obj); };
        actArr.push(isAct  ? fn(bl) : null);   // sólido: meses con actuals reales
        rrArr.push (!isAct ? fn(bl) : null);   // punteado: meses proyectados (RR + FC)
        budArr.push(fn(b));
        lyArr.push (fn(lyA));
      });
      metData[m.id] = { actuals:actArr, budget:budArr, runRate:rrArr, lyAct:lyArr };
    });
    return { label:cdef.label, metrics:metData };
  });
  result.ctryPeriods = fyPeriods_;

  return result;
}

// ══════════════════════════════════════════════════════════════
//  Helpers
// ══════════════════════════════════════════════════════════════
function nextMonth_(ym) {
  if (!ym) return ym;
  var p=ym.split('-'), y=parseInt(p[0]), m=parseInt(p[1])+1;
  if (m>12){m=1;y++;}
  return y+'-'+String(m).padStart(2,'0');
}

function shiftYear_(ym, delta) {
  if (!ym) return ym;
  var p=ym.split('-');
  return (parseInt(p[0])+delta)+'-'+p[1];
}

// OKR → ver Codigo_OKR.js

// diagOKR → ver Codigo_OKR.js

// (TOQAN AI y NEWS eliminados — migrado a JSON directo)

// ══════════════════════════════════════════════════════════════
//  Marketing & Media Investment (B2B)
// ══════════════════════════════════════════════════════════════

var MKT_FY_MONTHS = fyMonths_();

var MKT_COUNTRIES = [
  { id:'brasil', label:'Brasil',
    gf:{ lobFilter:'b2b', paisFilter:'brasil',          paisExclude:null } },
  { id:'mexico', label:'Mexico',
    gf:{ lobFilter:'b2b', paisFilter:'mexico',          paisExclude:null } },
  { id:'other',  label:'Globales',
    gf:{ lobFilter:'b2b', paisFilter:'other countries', paisExclude:null } },
  // Hispa desagregado país por país (antes era una sola fila 'hispa' por exclusión)
  { id:'argentina', label:'Argentina',
    gf:{ lobFilter:'b2b', paisFilter:'argentina', paisExclude:null } },
  { id:'colombia',  label:'Colombia',
    gf:{ lobFilter:'b2b', paisFilter:'colombia',  paisExclude:null } },
  // Chile, Peru y Ecuador se muestran sumados en un solo bloque (pedido 2026-10-06)
  { id:'clpeec',    label:'Chile+Peru+Ecuador',
    gf:{ lobFilter:'b2b', paisFilter:null, paisExclude:null, paisMultiFilter:['chile','peru','ecuador'] } },
  // Mismo bucket que 'opsrg' en el resto del dashboard (Cuadro Resumen P&L) —
  // OPS y RG siempre se agrupan juntos, nunca por separado (paisMultiFilter).
  { id:'opsrg', label:'OPS+RG',
    gf:{ lobFilter:'b2b', paisFilter:null, paisExclude:null, paisMultiFilter:['ops','rg','ops + rg'] } },
  { id:'total',  label:'Total',
    gf:{ lobFilter:'b2b', paisFilter:null, paisExclude:null } }
];

// Trae los 4 escenarios de referencia (Budget/RunRate/Forecast/LastYear) para
// que la tabla/gráfico puedan atarse al mismo selector Goal que el resto del
// dashboard (f-goal-bar / _state.goal), en vez de mostrar Budget y LY siempre
// juntos como comparaciones fijas.
function computeMarketingData_(baselineN2, budN2, rrN2, fcN2, prevN2) {
  var b2bBase = { lob:'b2b', pais:'all', canal:'all', producto:'all' };

  var byCountry = MKT_COUNTRIES.map(function(c) {
    var medAct=[], medBud=[], medRR=[], medFc=[], medLY=[];
    var mktAct=[], mktBud=[], mktRR=[], mktFc=[], mktLY=[];

    MKT_FY_MONTHS.forEach(function(ym) {
      var n2Src = baselineN2;   // baseline ya tiene la fuente correcta por mes
      var lyYm  = shiftYear_(ym, -1);

      var dA = queryMap_(n2Src, b2bBase, c.gf, ym, ym);
      var dB = queryMap_(budN2, b2bBase, c.gf, ym, ym);
      var dR = queryMap_(rrN2,  b2bBase, c.gf, ym, ym);
      var dF = queryMap_(fcN2,  b2bBase, c.gf, ym, ym);
      // LY viene de actuals previos (FY26, abr 2025 – mar 2026)
      var dY = queryMap_(prevN2, b2bBase, c.gf, lyYm, lyYm);

      mktAct.push(dA['marketing-direct']     || 0);
      mktBud.push(dB['marketing-direct']     || 0);
      mktRR.push( dR['marketing-direct']     || 0);
      mktFc.push( dF['marketing-direct']     || 0);
      mktLY.push( dY['marketing-direct']     || 0);
      medAct.push(dA['media & other revenue']|| 0);
      medBud.push(dB['media & other revenue']|| 0);
      medRR.push( dR['media & other revenue']|| 0);
      medFc.push( dF['media & other revenue']|| 0);
      medLY.push( dY['media & other revenue']|| 0);
    });

    return {
      id: c.id, label: c.label,
      medActual: medAct, medBudget: medBud, medRunRate: medRR, medForecast: medFc, medLY: medLY,
      mktActual: mktAct, mktBudget: mktBud, mktRunRate: mktRR, mktForecast: mktFc, mktLY: mktLY
    };
  });

  return { success:true, months:MKT_FY_MONTHS, byCountry:byCountry };
}

// ── Overs (sobrecomisión) de Media Sales — pedido 2026-11-05 ───────────────────────────────────────────────
// El Media Revenue del P&L no trae los overs: salen de overs_media_sales.json (Daily_Dashboard/overs_sync.py: copia del modelo
// Metabase 94359 con el filtro de la card 115835, flg_overcomission = 1, y solo negocio_forecast = 'B2B'), en USD por mes negociado, real y forecast. No tiene país
// ni Budget: va solo en el bloque Total de la tabla, y se compara contra Forecast. No sigue el switch Organic (ya viene en USD).
var OVERS_FILENAME = 'overs_media_sales.json';
function getOversData_() {
  var files = DriveApp.getFolderById(WEEKLY_INSIGHTS_FOLDER_ID).getFilesByName(OVERS_FILENAME);   // misma carpeta que weekly_insights.json
  if (!files.hasNext()) return null;
  var p  = JSON.parse(files.next().getBlob().getDataAsString('UTF-8'));
  var ci = {};
  p.cols.forEach(function(c, i) { ci[c] = i; });
  var real = {}, fc = {};
  p.rows.forEach(function(r) {   // suma los tipos de negociación (Producción, Monto Fijo)
    var ym = r[ci.ym];
    real[ym] = (real[ym] || 0) + (r[ci.real]     || 0);
    fc[ym]   = (fc[ym]   || 0) + (r[ci.forecast] || 0);
  });
  return { real: real, forecast: fc, generatedAt: p.meta && p.meta.generated_at, error: p.meta && p.meta.error, errorAt: p.meta && p.meta.error_at };
}

// Suma Overs al bloque Total. Actual = real de los meses cerrados; del mes en curso en adelante el "real" de la base es solo lo
// acumulado hasta hoy, así que Actual usa el forecast (igual que el Media Revenue, que va como Actual + proyección).
// Si algo falla (archivo faltante o ilegible, error anotado por la sync, datos viejos) NO se tapa: result.overs.error / .warn
// llegan al tablero, que lo muestra como cartel en "Marketing & Media Investment".
var OVERS_STALE_DAYS = 3;
function attachOvers_(result) {
  var now = new Date();
  var cur = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2);
  var o;
  try { o = getOversData_(); }
  catch (e) { result.overs = { error: 'No se pudo leer overs_media_sales.json: ' + e.message, mesEnCurso: cur }; return; }
  if (!o) { result.overs = { error: 'No se encontró overs_media_sales.json en Drive: los Overs no están en la tabla. Correr "Actualizar reales".', mesEnCurso: cur }; return; }
  var act = [], fc = [];
  result.months.forEach(function(ym) {
    var f = o.forecast[ym] || 0;
    fc.push(f);
    act.push(ym >= cur ? f : (o.real[ym] || 0));
  });
  result.byCountry.forEach(function(c) {
    if (c.id === 'total') { c.oversActual = act; c.oversForecast = fc; }
  });
  var ovErr = null, ovWarn = null;
  if (o.error) ovErr = 'La última actualización de Overs falló (' + o.error + '). Se muestran los datos de la corrida anterior' + (o.generatedAt ? ' (' + String(o.generatedAt).substring(0, 10) + ')' : '') + '.';
  else if (o.generatedAt) {
    var gen = new Date(o.generatedAt);
    if (!isNaN(gen.getTime()) && (now.getTime() - gen.getTime()) > OVERS_STALE_DAYS * 86400000)
      ovWarn = 'Los Overs están desactualizados: última actualización ' + String(o.generatedAt).substring(0, 10) + '.';
  }
  result.overs = { generatedAt: o.generatedAt, mesEnCurso: cur, error: ovErr, warn: ovWarn };
}

// organic (opcional): 'budget' | 'forecast' | 'lastYear' → baseline convertido a USD organic (ver applyOrganic_).
// baselineSource (opcional): 'lrr' → meses sin cierre con el Last Run Rate, como getAllData.
function getMarketingData(organic, baselineSource) {
  try {
    var orgTarget = organicTargetOf_({ lob: 'b2b', organic: organic });
    var sc  = CacheService.getScriptCache();
    // v4: Chile/Peru/Ecuador sumados en un bloque. v3: agregó Run Rate/Forecast (selector Goal) —
    // bumpear esta clave cada vez que cambie MKT_COUNTRIES o la agregación,
    // si no la cache vieja (6h TTL) tapa el cambio.
    // v5: agregó Overs en el bloque Total (attachOvers_). v6: result.overs.error / .warn (avisos del tablero).
    var ck  = 'mkt_b2b_v6' + (orgTarget ? '_org3_' + organic : '') + (baselineSource === 'lrr' ? '_lrr' : '');   // org3: vs Forecast a TC Budget (2026-10-26)
    var hit = sc.get(ck);
    if (hit) { try { return JSON.parse(hit); } catch(e) {} }

    var baseRows = readJson_(JSON_IDS.baseline);
    if (baselineSource === 'lrr') baseRows = orgTarget ? baselineLrrRowsOrg_(baseRows, orgTarget).rows : baselineLrrRows_(baseRows);
    else if (orgTarget) baseRows = applyOrganic_(baseRows, orgTarget).rows;
    var budRows  = readJson_(JSON_IDS.budget);
    var rrRows   = readJson_(JSON_IDS.runrate);
    var fcRows   = readJson_(JSON_IDS.forecast);
    if (orgTarget && organic === 'forecast') fcRows = convertGoalOrganic_(fcRows).rows;
    var prevRows = readJson_(JSON_IDS.ly);
    var baselineN2 = buildN2Map_(baseRows);
    var budN2      = buildN2Map_(budRows);
    var rrN2       = buildN2Map_(rrRows);
    var fcN2       = buildN2Map_(fcRows);
    var prevN2     = buildN2Map_(prevRows);

    var result = computeMarketingData_(baselineN2, budN2, rrN2, fcN2, prevN2);
    if (orgTarget) result.organic = { target: orgTarget };
    try { attachOvers_(result); } catch(e) { result.overs = { error: 'No se pudieron agregar los Overs: ' + e.message }; }
    try { sc.put(ck, JSON.stringify(result), RESULT_CACHE_MAX_S); } catch(e) {}
    return result;
  } catch(e) {
    return { success:false, error:e.message };
  }
}

function getLastSync() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('bitubia_last_sync');
    return raw ? JSON.parse(raw) : { ts: null };
  } catch (e) {
    return { ts: null };
  }
}

// ──────────────────────────────────────────────────────────────

// ══════════════════════════════════════════════════════════════
//  Organigrama
// ══════════════════════════════════════════════════════════════
function getOrgData() {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName('Organigrama');
    if (!sheet) return { success: false, error: 'Tab "Organigrama" no encontrada en el spreadsheet.' };
    var data = sheet.getDataRange().getValues();
    if (data.length < 2) return { success: true, rows: [] };
    var headers = data[0].map(function(h){ return String(h).trim().toLowerCase(); });
    var rows = [];
    for (var i = 1; i < data.length; i++) {
      var row = {};
      headers.forEach(function(h, j){ row[h] = String(data[i][j] || '').trim(); });
      if (row['n1'] || row['n2'] || row['n3'] || row['n4']) rows.push(row);
    }
    return { success: true, rows: rows };
  } catch(e) {
    return { success: false, error: e.message };
  }
}

// ── Weekly Insights ───────────────────────────────────────────
var WEEKLY_INSIGHTS_FOLDER_ID = '1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh';
var WEEKLY_INSIGHTS_FILENAME  = 'weekly_insights.json';

function getWeeklyInsights() {
  try {
    var folder = DriveApp.getFolderById(WEEKLY_INSIGHTS_FOLDER_ID);
    var files  = folder.getFilesByName(WEEKLY_INSIGHTS_FILENAME);
    if (!files.hasNext()) return JSON.stringify({ error: 'weekly_insights.json no encontrado en Drive. Correr daily_sync.py primero.' });
    return files.next().getBlob().getDataAsString('UTF-8');
  } catch(e) {
    return JSON.stringify({ error: e.toString() });
  }
}

// ══════════════════════════════════════════════════════════════
//  "Slides cierre de mes" → export a Google Slides real
//  Historia: v1 (2026-09-12) tablas nativas con SlidesApp reconstruyendo el diseño a mano
//  (perdía chips/colores); v2 insertaba cada slide como imagen (html2canvas), sin edición.
//  v3 (2026-09-25, actual): objetos NATIVOS editables construidos con Slides API a partir
//  de las tablas del DOM (con sus colores) y los datos de los charts — ver
//  Codigo_CierreDeck.js (cierreDeckStart / cierreDeckAddSlide / cierreDeckAddImageSlide).
// ══════════════════════════════════════════════════════════════

// Función sin "_" final a propósito (ver nota en Codigo_CierreDeck.js):
// las que terminan en "_" ni aparecen en el desplegable "Seleccionar función" del
// editor NI son invocables desde google.script.run. Correr ESTA una vez desde el
// editor (▶ Run, no desde el webapp) dispara la pantalla de autorización real del
// scope "presentations". Después se puede borrar el archivo de prueba que crea en Drive.
function autorizarGoogleSlides() {
  var pres = SlidesApp.create('TEST autorización Slides — borrar');
  Logger.log('OK, autorizado. Presentación de prueba: ' + pres.getUrl());
}
