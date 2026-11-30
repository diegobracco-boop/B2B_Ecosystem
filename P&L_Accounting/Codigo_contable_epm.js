// P&L RunRate Dashboard — Contable EPM backend
// Vista "Contable - EPM": proyecciones 100% desde contable_forecast_plana (sin blend gestional).
// Actuals Q1 = contables reales. Q2-Q4 = todo desde fc (EPM/plana).
// Comparte helpers y constantes de Codigo_contable.js (mismo namespace GAS).

// ── Medición de performance (temporal) ──────────────────────────────────────────
// _timed_ envuelve los endpoints públicos y adjunta `_timing` a la respuesta: ms de cada tramo
// (metadata de Drive, lectura del ensamblado, cómputo) + tamaño de la respuesta. El cliente lo
// muestra en consola y en la barra "Actualizado". Quitar cuando termine la medición.
var _TM_ = {};
function _timed_(name, fn, args) {
  _TM_ = { mod: 0, read: 0, readSrc: 'mem' };
  _ORG_ERR_ = false;
  var t0 = Date.now();
  // Cache de resultados: clave = endpoint + args + fecha de modificación de los JSON (si cambia
  // algún canónico, la clave cambia sola) + la del xlsx de TC (organic). Saltea lectura del
  // ensamblado y cálculo.
  var rkey = null, res, fromCache = false, putSt = '-', getSt = '-';
  try {
    var mod = _canonicalsMaxMod_() + '_' + _fxMod_();
    var dig = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(args), Utilities.Charset.UTF_8);
    rkey = 'epm_res_v5_' + name + '_' + mod + '_' + dig.map(function(b){ return ((b & 0xff) + 0x100).toString(16).substr(1); }).join('');
    var got = _chunkCacheGet_(rkey);
    getSt = (got && 'v' in got) ? 'hit' : 'miss';
    if (got && 'v' in got) { res = got.v; fromCache = true; _TM_.readSrc = 'result-cache'; }
  } catch (e) { Logger.log('_timed_ result cache get: ' + e); getSt = 'err:' + String(e).substr(0, 80); rkey = null; }
  if (!fromCache) {
    res = fn.apply(null, args);
    if (rkey && !_ORG_ERR_) {   // si falló la lectura del TC no se cachea: el próximo intento vuelve a probar
      putSt = _chunkCachePut_(rkey, { v: res });
      var chk = _chunkCacheGet_(rkey);          // diagnóstico: ¿se puede leer lo recién guardado?
      putSt += (chk && 'v' in chk) ? '/leible' : '/NO-leible';
    }
  }
  var total = Date.now() - t0;
  var tm = { fn: name, total: total, mod: _TM_.mod, read: _TM_.read, readSrc: _TM_.readSrc,
             compute: fromCache ? 0 : total - _TM_.mod - _TM_.read, rget: getSt, rput: putSt, rkey: rkey ? rkey.replace('epm_res_v5_' + name + '_', '').substr(0, 30) : null };
  var isStr = typeof res === 'string';
  tm.bytes = isStr ? res.length : JSON.stringify(res).length;
  Logger.log('[TIMING] ' + JSON.stringify(tm));
  if (isStr) return res.replace(/\}\s*$/, ',"_timing":' + JSON.stringify(tm) + '}');
  res._timing = tm;
  return res;
}

var _epmJsonCache_   = null;
var _epmJsonCacheMs_ = 0;  // max lastMod de todos los canónicos al momento del último assembly

// Devuelve el máximo lastMod (ms) de todos los JSON canónicos — 7 llamadas de metadata.
// Cacheada 60 s en CacheService (las globales no sobreviven entre llamadas): antes eran 8 consultas
// a Drive por llamada (~1.5 s). Costo: un JSON nuevo puede tardar hasta 60 s en notarse; el botón
// "Refrescar" del dashboard llama a refreshEPMData() que borra esta clave para verlo al instante.
var EPM_MOD_KEY_ = 'epm_mod_v1';
function _canonicalsMaxMod_() {
  var _t = Date.now();
  try {
    var hit = CacheService.getScriptCache().get(EPM_MOD_KEY_);
    if (hit) { _TM_.mod = (_TM_.mod || 0) + (Date.now() - _t); return Number(hit); }
  } catch (e) { Logger.log('_canonicalsMaxMod_ cache get: ' + e); }
  var mx = 0;
  Object.keys(CANONICAL_IDS_).forEach(function(sc) {
    try {
      var t = DriveApp.getFileById(CANONICAL_IDS_[sc]).getLastUpdated().getTime();
      if (t > mx) mx = t;
    } catch(e) { Logger.log('_canonicalsMaxMod_ err ' + sc + ': ' + e); }
  });
  try { if (mx) CacheService.getScriptCache().put(EPM_MOD_KEY_, String(mx), 60); } catch (e) { Logger.log('_canonicalsMaxMod_ cache put: ' + e); }
  _TM_.mod = (_TM_.mod || 0) + (Date.now() - _t);
  return mx;
}

// Lee un canónico de Drive y lo parsea. Descarta el blob inmediatamente para liberar memoria.
function _readCanonical_(fileId) {
  return JSON.parse(DriveApp.getFileById(fileId).getBlob().getDataAsString());
}

// Apertura de Other Incentives (2026-11-23): la línea (P&L N1 del JSON: gds / vcc / other incentives) va a una clave aparte, además de
// sumar en 'other incentives'. El tablero (OI_CHILDREN en dashboard.html) la muestra debajo del agrupador; ninguna suma la lee.
function OI_SUB_KEY_(n1) {
  var s = String(n1 || '').trim().toLowerCase();
  return 'other incentives|' + (s.indexOf('gds') >= 0 ? 'gds' : s.indexOf('vcc') >= 0 ? 'vcc' : 'other');
}

// Ensambla los 7 JSON canónicos en la estructura data[lgKey][pais][sc][n2][ym]=monto
// que espera el resto del backend (jsonScenarioToByPais_, computeGroupEPM_, etc.).
function assembleCanonicals_() {
  var data = {}, dbp = {}, actualMonths = [];
  // ORGANIC: filas de los escenarios que pueden ser baseline cuyo país crudo difiere del label del
  // cubo (Uruguay/Paraguay/Otros → Globales). Se guardan aparte para convertirlas con el TC de su
  // país crudo (ver epmOrganicScen_). split[lg][pais][paisCrudo][sc][n2][ym]
  var split = {}, splitP = {};
  var ORG_SPLIT_SC = { bl: true, fc: true, fbtb: true };   // fbtb: Forecast BTB (solo Ownia, gas-extras)
  function addSplit(root, path, sc, n2, ym, v) {
    var o = root;
    path.forEach(function(k) { o = o[k] = o[k] || {}; });
    o = o[sc] = o[sc] || {};
    o = o[n2] = o[n2] || {};
    o[ym] = (o[ym] || 0) + v;
  }

  Object.keys(CANONICAL_IDS_).forEach(function(sc) {
    var raw  = _readCanonical_(CANONICAL_IDS_[sc]);
    var cols = raw.cols;
    var iL   = cols.indexOf('LoB'),      iC  = cols.indexOf('Canal');
    var iP   = cols.indexOf('Pais'),     iPr = cols.indexOf('Producto');
    var iN2  = cols.indexOf('P&L N2'),   iF  = cols.indexOf('Fecha');
    var iM   = cols.indexOf('Monto USD');
    var iN1  = cols.indexOf('P&L N1');   // solo para abrir Other Incentives (OI_SUB_KEY_)

    if (sc === 'ac') {
      var seen = {};
      (raw.meta.fechas || []).forEach(function(d) {
        var ym = String(d).substring(0, 7);
        if (!seen[ym]) { seen[ym] = 1; actualMonths.push(ym); }
      });
      actualMonths.sort();
    }

    raw.rows.forEach(function(r) {
      var lob  = String(r[iL]).trim().toLowerCase();
      if (lob === 'b2c') return;
      var canal = String(r[iC]).trim().toLowerCase();
      var pais  = PAIS_MAP_CT_[String(r[iP]).trim().toLowerCase()];
      if (!pais) return;
      var n2   = String(r[iN2]).trim().toLowerCase();
      var ym   = String(r[iF]).substring(0, 7);
      var v    = Number(r[iM]) || 0;
      if (!v) return;
      var prod = String(r[iPr]).trim().toLowerCase();
      var rawPais = ORG_SPLIT_SC[sc] ? _fxNorm_(r[iP]) : null;
      // Other Incentives entra entero en su clave y, además, en la de su línea (GDS / VCC / resto): la tabla suma solo la entera
      var keys = [n2];
      if (n2 === 'other incentives' && iN1 >= 0) keys.push(OI_SUB_KEY_(r[iN1]));
      keys.forEach(function(n2) {
      if (rawPais && rawPais !== _fxNorm_(pais)) {
        lgkeysForCT_(lob, canal).forEach(function(lg) { addSplit(split, [lg, pais, rawPais], sc, n2, ym, v); });
        prodLgkeysForCT_(lob, canal).forEach(function(lg) { addSplit(splitP, [lg, pais, prod, rawPais], sc, n2, ym, v); });
      }

      lgkeysForCT_(lob, canal).forEach(function(lg) {
        if (!data[lg])               data[lg] = {};
        if (!data[lg][pais])         data[lg][pais] = {};
        if (!data[lg][pais][sc])     data[lg][pais][sc] = {};
        if (!data[lg][pais][sc][n2]) data[lg][pais][sc][n2] = {};
        data[lg][pais][sc][n2][ym]  = (data[lg][pais][sc][n2][ym] || 0) + v;
      });

      prodLgkeysForCT_(lob, canal).forEach(function(lg) {
        if (!dbp[lg])                       dbp[lg] = {};
        if (!dbp[lg][pais])                 dbp[lg][pais] = {};
        if (!dbp[lg][pais][prod])           dbp[lg][pais][prod] = {};
        if (!dbp[lg][pais][prod][sc])       dbp[lg][pais][prod][sc] = {};
        if (!dbp[lg][pais][prod][sc][n2])   dbp[lg][pais][prod][sc][n2] = {};
        dbp[lg][pais][prod][sc][n2][ym]     = (dbp[lg][pais][prod][sc][n2][ym] || 0) + v;
      });
      });
    });
  });

  // Rollup pais='all' para cada lgKey (suma de todos los países)
  Object.keys(data).forEach(function(lg) {
    var agg = {};
    Object.keys(data[lg]).forEach(function(pais) {
      Object.keys(data[lg][pais]).forEach(function(sc) {
        if (!agg[sc]) agg[sc] = {};
        Object.keys(data[lg][pais][sc]).forEach(function(n2) {
          if (!agg[sc][n2]) agg[sc][n2] = {};
          Object.keys(data[lg][pais][sc][n2]).forEach(function(ym) {
            agg[sc][n2][ym] = (agg[sc][n2][ym] || 0) + data[lg][pais][sc][n2][ym];
          });
        });
      });
    });
    data[lg]['all'] = agg;
  });

  // jData.products: productos disponibles por lgKey (para el filtro de producto en el UI)
  var products = {};
  Object.keys(dbp).forEach(function(lg) {
    var ps = {};
    Object.keys(dbp[lg]).forEach(function(pais) {
      Object.keys(dbp[lg][pais]).forEach(function(prod) { ps[prod] = 1; });
    });
    products[lg] = Object.keys(ps).sort();
  });

  Logger.log('assembleCanonicals_ OK: lgKeys=' + Object.keys(data) + ' actual_months=' + actualMonths);
  return { data: data, data_by_prod: dbp, products: products, actual_months: actualMonths,
           data_fxsplit: split, data_by_prod_fxsplit: splitP };
}

// Caché del ensamblado de canónicos que SOBREVIVE entre llamadas (auditoría 2026-09-25): las
// variables globales de arriba no persisten entre ejecuciones de google.script.run, así que cada
// llamada releía y parseaba ~75 MB de Drive. Se guarda gzip+base64 en CacheService, partido en
// trozos de 90 KB (límite 100 KB por clave), con clave = máximo lastMod de los canónicos: cuando
// cambia cualquier JSON la clave cambia y se reensambla solo. TTL 6 h.
var EPM_CACHE_PREFIX_ = 'epm_asm_v2_';   // v2: + data_fxsplit (organic)
var EPM_CACHE_CHUNK_  = 90000;

function _epmCacheGet_(mod) { return _chunkCacheGet_(EPM_CACHE_PREFIX_ + mod); }
function _epmCachePut_(mod, obj) { _chunkCachePut_(EPM_CACHE_PREFIX_ + mod, obj); }

function _chunkCacheGet_(base) {
  try {
    var c = CacheService.getScriptCache();
    var n = parseInt(c.get(base + '_n') || '0', 10);
    if (!n) return null;
    var keys = [];
    for (var i = 0; i < n; i++) keys.push(base + '_' + i);
    var got = c.getAll(keys), parts = [];
    for (var k = 0; k < keys.length; k++) { if (!got[keys[k]]) return null; parts.push(got[keys[k]]); }
    var blob = Utilities.newBlob(Utilities.base64Decode(parts.join('')), 'application/x-gzip');
    return JSON.parse(Utilities.ungzip(blob).getDataAsString());
  } catch (e) { Logger.log('_chunkCacheGet_: ' + e); return null; }
}

function _chunkCachePut_(base, obj) {
  try {
    var gz  = Utilities.gzip(Utilities.newBlob(JSON.stringify(obj), 'application/json'));
    var b64 = Utilities.base64Encode(gz.getBytes());
    var n   = Math.ceil(b64.length / EPM_CACHE_CHUNK_);
    if (n > 900) { Logger.log('_chunkCachePut_: demasiado grande (' + n + ' trozos), no se cachea'); return 'big:' + n; }
    var put = {};
    for (var i = 0; i < n; i++) put[base + '_' + i] = b64.substr(i * EPM_CACHE_CHUNK_, EPM_CACHE_CHUNK_);
    var c = CacheService.getScriptCache();
    c.putAll(put, 21600);
    c.put(base + '_n', String(n), 21600);   // último: si falla a mitad, el get no encuentra '_n'
    return 'ok:' + n;
  } catch (e) { Logger.log('_chunkCachePut_: ' + e); return 'err:' + String(e).substr(0, 80); }
}

function readEPMJSON_() {
  var mod = _canonicalsMaxMod_();
  var _t = Date.now();
  if (_epmJsonCache_ && mod <= _epmJsonCacheMs_) return _epmJsonCache_;
  var hit = _epmCacheGet_(mod);
  if (hit) { _epmJsonCache_ = hit; _epmJsonCacheMs_ = mod; _TM_.read = Date.now() - _t; _TM_.readSrc = 'cache'; return hit; }
  _TM_.readSrc = 'drive';
  try {
    _epmJsonCache_   = assembleCanonicals_();
    _epmJsonCacheMs_ = mod;
    _epmCachePut_(mod, _epmJsonCache_);
    _TM_.read = Date.now() - _t;
  } catch(e) {
    Logger.log('readEPMJSON_ error: ' + e);
    // Antes devolvía { data:{} } y la pantalla mostraba CEROS como si fueran datos. Ahora el
    // error llega al withFailureHandler del cliente y se ve como error.
    if (!_epmJsonCache_) throw new Error('No se pudieron leer los JSON canónicos de Drive: ' + e.message);
  }
  return _epmJsonCache_;
}

function invalidateEPMCache() {
  _epmJsonCache_   = null;
  _epmJsonCacheMs_ = 0;
  try { CacheService.getScriptCache().remove(EPM_MOD_KEY_); } catch (e) {}
  return { ok: true };
}

// Botón "Refrescar" del dashboard: olvida la fecha de modificación cacheada para que la próxima
// llamada vuelva a mirar Drive (si hay JSON nuevos, la clave de los caches cambia y se reensambla).
function refreshEPMData() { return invalidateEPMCache(); }

// ── Máximo índice de mes (ALL_MONTHS_ORD_BG) con datos en un agregado {n2:{mes:v}} ──
function _epmScenMaxIdx_(agg) {
  var mx = -1;
  Object.keys(agg || {}).forEach(function(n2){
    Object.keys(agg[n2] || {}).forEach(function(m){
      var i = ALL_MONTHS_ORD_BG.indexOf(m);
      if (i > mx) mx = i;
    });
  });
  return mx;
}

// ── Compute EPM group: no gestional — todo desde CT ─────────────────────────────
// Baseline = escenario 'bl' pre-computado (baseline_actuals+projections.json =
//            Actuals + RunRate + Forecast + Budget). Fuente ÚNICA del baseline.
// Goal (opts.goal): 'budget' (default) | 'forecast' (actuals+fc) | 'lastrunrate' (actuals+lrr+fc)
//                   | 'lastyear' (Actuals FY26, mismo mes fiscal un año antes).
// opts = { goal, lrr: lrrByPais, baseline: blByPais, ly: lyByPais }.
// Mismo contrato de retorno que computeGroupWithAgg_ para reutilizar el render.
function computeGroupEPM_(actualsByPais, rrContByPais, budgetByPais, forecastByPais, cutoffIdx, paisGroup, opts) {
  opts = opts || {};
  var goalScen = opts.goal || 'budget';

  var actuals  = aggregatePaisByGroup_(actualsByPais,  paisGroup);
  var rrCont   = aggregatePaisByGroup_(rrContByPais,   paisGroup);
  var forecast = aggregatePaisByGroup_(forecastByPais, paisGroup);
  var budget   = aggregatePaisByGroup_(budgetByPais,   paisGroup);
  var lrr      = opts.lrr      ? aggregatePaisByGroup_(opts.lrr, paisGroup)      : {};
  var baseline = opts.baseline ? aggregatePaisByGroup_(opts.baseline, paisGroup) : null;
  var lyRaw    = opts.ly       ? aggregatePaisByGroup_(opts.ly, paisGroup)       : {};

  // LY viene con sus propias etiquetas de mes (ALL_MONTHS_ORD_LY_BG, FY26 — un año
  // antes). Se realinea posicionalmente a las etiquetas de la FY actual
  // (ALL_MONTHS_ORD_BG) para poder tratarlo como un escenario de Goal más en scenCT().
  var lastyear = {};
  Object.keys(lyRaw).forEach(function(n2){
    lastyear[n2] = {};
    ALL_MONTHS_ORD_BG.forEach(function(m, idx){
      lastyear[n2][m] = lyRaw[n2][ALL_MONTHS_ORD_LY_BG[idx]] || 0;
    });
  });

  var lrrMaxIdx = _epmScenMaxIdx_(lrr);

  // Construye un CT {n2:{mes:v}} eligiendo la fuente por mes según el escenario (GOAL).
  function scenCT(scen) {
    var out = {};
    ALL_MONTHS_ORD_BG.forEach(function(m, idx){
      var src;
      if (scen === 'budget')            src = budget;                              // budget = todo el FY
      else if (scen === 'forecast')     src = forecast;                           // forecast = todo el FY (forecast.json tiene actuals Apr-Jun + fc Jul-Mar)
      else if (scen === 'lastyear')     src = lastyear;                           // FY26 completo, mismo mes fiscal
      // Last RR (2026-11-09): la ronda anterior del RR proyectaba desde el mes que acaba de cerrar (cutoffIdx).
      // Antes, actuals (en lastrunrate.json faltan ajustes posteriores, ej. GB de API abr-jun); desde el mes
      // recién cerrado, el LRR — si no, el mes cerrado daba delta 0 contra sí mismo.
      else if (scen === 'lastrunrate')  src = (idx < cutoffIdx) ? actuals : (idx <= lrrMaxIdx) ? lrr : forecast;
      else if (idx <= cutoffIdx)        src = actuals;                             // meses cerrados (runrate/lastrunrate)
      else if (scen === 'runrate')      src = rrCont;                             // runrate.json solo cubre desde el corte en adelante, no trae reales (2026-09-16)
      else                              src = forecast;                           // fallback
      Object.keys(src).forEach(function(n2){
        if (!out[n2]) out[n2] = {};
        out[n2][m] = (src[n2][m] || 0);
      });
    });
    return out;
  }

  // Baseline = escenario 'bl' (fuente única). Fallback: actuals+forecast si no viniera.
  var baselineCT = baseline || scenCT('forecast');
  var goalCTm    = scenCT(goalScen);

  // RR "monthly/quarters" derivado del CT (EPM no tiene gestional)
  function ctToRR(ctm) {
    var q = {}, mo = {};
    Object.keys(RR_N2_MAP_BG).forEach(function(k){
      var n2      = RR_N2_MAP_BG[k].toLowerCase();
      var monthly = ctm[n2] || {};
      q[k] = monthsToQuartersBG_(monthly);
      q[k][('Total ' + FY_TAG_BG)] = (q[k][('Q1 ' + FY_TAG_BG)] || 0) + (q[k][('Q2 ' + FY_TAG_BG)] || 0)
                         + (q[k][('Q3 ' + FY_TAG_BG)] || 0) + (q[k][('Q4 ' + FY_TAG_BG)] || 0);
      mo[k] = {};
      ALL_MONTHS_ORD_BG.forEach(function(m){ mo[k][m] = monthly[m] || 0; });
    });
    return { q: q, mo: mo };
  }
  var bRR = ctToRR(baselineCT);
  var gRR = ctToRR(goalCTm);

  return {
    baseline: { rr: bRR.q, ct: n2ToQuartersBG_(baselineCT),
                rr_monthly: bRR.mo, ct_monthly: baselineCT },
    goal:     { rr: gRR.q, ct: n2ToQuartersBG_(goalCTm),
                rr_monthly: gRR.mo, ct_monthly: goalCTm }
  };
}

// ── fetchEPMScenarios_: trae los 6 escenarios (ac/rr/bg/fc/lrr/ly) + el baseline
// elegido, para un lgKey y opcionalmente filtrado por producto. Antes este bloque
// (con su branch hasProd ? ...ForProd_ : ...) estaba copiado a mano en 6-8 lugares
// distintos (getEPMBaselineGoalData, _epmLob, _pxqGroup_, getEPMCountriesYoY,
// getEPMB2BCountryDetail.comp/compForPais, getEPMB2B2CCountryDetail) — agregar o
// sacar un escenario significaba acordarse de tocar todos esos lugares a mano
// (así quedó "Last Year" a medio cablear la primera vez). Ahora es un solo lugar.
function fetchEPMScenarios_(jData, lgKey, baselineScen, prodArr) {
  var hasProd = prodArr && prodArr.length > 0;
  var get = hasProd
    ? function(sc, ymMap) { return jsonScenarioToByPaisForProd_(jData, lgKey, sc, ymMap, prodArr); }
    : function(sc, ymMap) { return jsonScenarioToByPais_(jData, lgKey, sc, ymMap); };
  return {
    ac:  get((typeof _ORG_GOAL_SCEN_ !== 'undefined' && _ORG_GOAL_SCEN_.ac) || 'ac', ALL_YM_BG),     // organic vs Last RR: a TC Budget
    rr:  get('rr',  ALL_YM_BG),
    bg:  get('bg',  ALL_YM_BG),
    fc:  get((typeof _ORG_GOAL_SCEN_ !== 'undefined' && _ORG_GOAL_SCEN_.fc) || 'fc', ALL_YM_BG),   // organic vs Forecast: a TC Budget
    lrr: get((typeof _ORG_GOAL_SCEN_ !== 'undefined' && _ORG_GOAL_SCEN_.lrr) || 'lrr', ALL_YM_BG),   // ídem, con el TC del LRR
    ly:  get('ly',  ALL_YM_LY_BG),
    bl:  get(baselineScen || 'bl', ALL_YM_BG)
  };
}

// ── Helper: cutoff index desde JSON EPM ──────────────────────────────────────
function epmCutoffIdx_(jData) {
  var labels = {};
  (jData.actual_months || []).forEach(function(ym){ var l = ALL_YM_BG[ym]; if(l) labels[l] = true; });
  var cutoff = null;
  for (var i = ALL_MONTHS_ORD_BG.length - 1; i >= 0; i--) {
    if (labels[ALL_MONTHS_ORD_BG[i]]) { cutoff = ALL_MONTHS_ORD_BG[i]; break; }
  }
  return cutoff ? ALL_MONTHS_ORD_BG.indexOf(cutoff) : -1;
}

// ── getEPMBaselineGoalData ────────────────────────────────────────────────────
function getEPMBaselineGoalData_raw_(filtersJson) {
  var filters     = filtersJson || {};
  var lobGroup    = filters.lobGroup || null;
  var rawProd     = filters.produto || filters.producto || [];
  var userProduto = (Array.isArray(rawProd) ? rawProd : (rawProd ? [rawProd] : []));
  userProduto     = userProduto.length ? userProduto : null;
  var userPais    = (filters.pais && filters.pais.length) ? filters.pais : null;

  var jData    = readEPMJSON_();
  var lgKey    = lgKeyFromGroup_(lobGroup, filters);
  var cutoffIdx = epmCutoffIdx_(jData);
  var goalSource     = filters.goalSource     || 'budget';   // 'budget' | 'forecast' | 'lastrunrate'
  var baselineScen   = filters.baselineSource || 'bl';       // 'bl' (Actuals+Proj) | 'fc' (Forecast entero)
  var org = epmOrganicSetup_(jData, filters.organic, goalSource, baselineScen);
  baselineScen = org.bl;

  var prodFilter = (userProduto && jData.data_by_prod) ? userProduto : null;
  var s = fetchEPMScenarios_(jData, lgKey, baselineScen, prodFilter);

  var _epmOpts = { goal: goalSource, lrr: s.lrr, baseline: s.bl, ly: s.ly };
  var total = computeGroupEPM_(s.ac, s.rr, s.bg, s.fc, cutoffIdx, userPais, _epmOpts);

  var byCountry = {};
  PAIS_GROUPS_BG.forEach(function(g){
    byCountry[g.label] = computeGroupEPM_(s.ac, s.rr, s.bg, s.fc, cutoffIdx, g.pais, _epmOpts);
  });

  // by_lob: desglose B2B y B2B2C para el sub-tab "B2B+B2B2C"
  function _epmLob(lg) {
    var sl = fetchEPMScenarios_(jData, lg, baselineScen, null);
    return computeGroupEPM_(sl.ac, sl.rr, sl.bg, sl.fc, cutoffIdx, null,
      { goal: goalSource, lrr: sl.lrr, baseline: sl.bl, ly: sl.ly });
  }
  var byLob = {
    'B2B':     _epmLob('b2b'),
    'B2B2C':   _epmLob('b2b2c'),
    'B2B-MAY': _epmLob('b2b_may'),
    'B2B-MIN': _epmLob('b2b_min')
  };

  // Gráfico: construido desde rr_monthly + ct_monthly (mismas fuentes que la tabla EPM)
  var lyAggE  = aggregatePaisByGroup_(s.ly || {}, userPais);
  var chartBLE = buildChartFromMonthly_(total.baseline.rr_monthly, total.baseline.ct_monthly);
  var chartBGE = buildChartFromMonthly_(total.goal.rr_monthly,     total.goal.ct_monthly);
  var chartLYE = buildChartSeries_(lyAggE, ALL_MONTHS_ORD_LY_BG);
  var chartTotalE = {baseline: {}, budget: {}, ly: {}};
  CHART_N2_BG.forEach(function(m){
    chartTotalE.baseline[m] = seriesToMetric_(chartBLE, m);
    chartTotalE.budget[m]   = seriesToMetric_(chartBGE, m);
    chartTotalE.ly[m]       = seriesToMetric_(chartLYE, m);
  });
  var chart = { months: ALL_MONTHS_ORD_BG, total: chartTotalE };

  // LY por LOB para los gráficos evolutivos en la sub-vista "B2B + B2B2C"
  var lobLY = {
    'B2B':   aggregatePaisByGroup_(jsonScenarioToByPais_(jData, 'b2b',   'ly', ALL_YM_LY_BG) || {}, null),
    'B2B2C': aggregatePaisByGroup_(jsonScenarioToByPais_(jData, 'b2b2c', 'ly', ALL_YM_LY_BG) || {}, null)
  };

  // ORGANIC opción B: baseline a TC Actuals LY solo para los YoY de los gráficos (el front usa
  // chart.total.baselineYoY / by_lob_yoy en vez del baseline que se muestra).
  var byLobYoY = null;
  if (org.yoy) {
    var sY = fetchEPMScenarios_(jData, lgKey, org.yoy, prodFilter);
    var totalY = computeGroupEPM_(s.ac, s.rr, s.bg, s.fc, cutoffIdx, userPais,
      { goal: goalSource, lrr: s.lrr, baseline: sY.bl, ly: s.ly });
    var chartBLY = buildChartFromMonthly_(totalY.baseline.rr_monthly, totalY.baseline.ct_monthly);
    chartTotalE.baselineYoY = {};
    CHART_N2_BG.forEach(function(m){ chartTotalE.baselineYoY[m] = seriesToMetric_(chartBLY, m); });
    byLobYoY = {};
    ['B2B', 'B2B2C'].forEach(function(name) {
      var sl = fetchEPMScenarios_(jData, name.toLowerCase(), org.yoy, null);
      var G  = computeGroupEPM_(sl.ac, sl.rr, sl.bg, sl.fc, cutoffIdx, null,
        { goal: goalSource, lrr: sl.lrr, baseline: sl.bl, ly: sl.ly });
      byLobYoY[name] = { baseline: { rr_monthly: G.baseline.rr_monthly, ct_monthly: G.baseline.ct_monthly } };
    });
  }

  return {
    organic:    org.info,
    by_lob_yoy: byLobYoY,
    quarters:   QUARTER_ORDER_BG,
    countries:  PAIS_GROUPS_BG.map(function(g){ return g.label; }),
    total:      total,
    by_country: byCountry,
    by_lob:     byLob,
    lob_ly:     lobLY,
    chart:      chart,
    actuals_cutoff: (cutoffIdx >= 0 ? ALL_MONTHS_ORD_BG[cutoffIdx] : null),  // último mes con Actuals cargados
    filters:    buildBGFiltersFromJSON_(jData, lgKeyFromGroup_(lobGroup, {}))
  };
}

// ── getEPMPxQAnalysis: descomposición OC/GB baseline vs goal (Análisis PxQ) ──────
// Devuelve GB + OC + NR (baseline y goal, FY27) por segmento en 4 dimensiones.
// OC = suma de las 27 líneas N2 que componen la tabla del P&L (native sign),
// leídas de baseline.ct_monthly (actuals+forecast) y goal.ct_monthly (budget),
// para atar exacto con CONTABLE_PNL_STRUCTURE.
var PXQ_NR_KEYS_ = [
  'revenue from sales as principal','up front incentives','customer fees & charges',
  'back end incentives','other incentives','breakage revenue','media & other revenue',
  'income from outsourced services','loyalty revenue','cancellations','revenue taxes'
];
var PXQ_COR_SM_KEYS_ = [
  'cost of sales as principal','cost of installments','credit card processing',
  'customer claims','frauds','errors','bad debt','fulfilment center fees',
  'media & other cost','other transactional taxes','intercompany transactions',
  'marketing-direct','marketing-personnel/expenses','channels-personnel/expenses',
  'third party commissions','loyalty program','other taxes'
];
var PXQ_OC_KEYS_ = PXQ_NR_KEYS_.concat(PXQ_COR_SM_KEYS_);

function _pxqSumKeysM_(ctm, keys, months) {
  var t = 0;
  for (var i = 0; i < keys.length; i++) {
    var mm = ctm[keys[i]];
    if (!mm) continue;
    for (var j = 0; j < months.length; j++) t += (mm[months[j]] || 0);
  }
  return t;
}
function _pxqSumKeys_(ctm, keys) { return _pxqSumKeysM_(ctm, keys, ALL_MONTHS_ORD_BG); }
function _pxqSeg_(G) {
  var b = G.baseline.ct_monthly, g = G.goal.ct_monthly;
  return {
    gb_base: _pxqSumKeys_(b, ['gross bookings']),
    gb_goal: _pxqSumKeys_(g, ['gross bookings']),
    nr_base: _pxqSumKeys_(b, PXQ_NR_KEYS_),
    nr_goal: _pxqSumKeys_(g, PXQ_NR_KEYS_),
    oc_base: _pxqSumKeys_(b, PXQ_OC_KEYS_),
    oc_goal: _pxqSumKeys_(g, PXQ_OC_KEYS_)
  };
}
function _pxqGroup_(jData, lgKey, paisGroup, cutoffIdx, prodArr, goalSource, baselineScen) {
  var s = fetchEPMScenarios_(jData, lgKey, baselineScen || 'bl', prodArr);
  return _pxqSeg_(computeGroupEPM_(s.ac, s.rr, s.bg, s.fc, cutoffIdx, paisGroup,
    { goal: goalSource || 'budget', lrr: s.lrr, baseline: s.bl, ly: s.ly }));
}

function getEPMPxQAnalysis_raw_(filtersJson) {
  var filters   = filtersJson || {};
  var goalSource = filters.goalSource || 'budget';
  var baselineScen = filters.baselineSource || 'bl';
  var jData = readEPMJSON_();
  var cutoffIdx = epmCutoffIdx_(jData);
  var org = epmOrganicSetup_(jData, filters.organic, goalSource, baselineScen);
  baselineScen = org.bl;

  function seg(lgKey, paisGroup, prodArr) { return _pxqGroup_(jData, lgKey, paisGroup, cutoffIdx, prodArr, goalSource, baselineScen); }

  var total = seg('all', null, null);

  var byLob = [
    { name: 'B2B2C', seg: seg('b2b2c', null, null) },
    { name: 'B2B',   seg: seg('b2b',   null, null) }
  ];

  var byChannel = [
    { name: 'B2B2C',           seg: seg('b2b2c',   null, null) },
    { name: 'B2B · API (MAY)', seg: seg('b2b_may', null, null) },
    { name: 'B2B · HTML (MIN)',seg: seg('b2b_min', null, null) }
  ];

  var byCountry = PAIS_GROUPS_BG.map(function (g) {
    return { name: g.label, seg: seg('all', g.pais, null) };
  });

  // Producto: B2B por producto (MAY+MIN) + B2B2C entero
  var prodSet = {};
  ['b2b_may', 'b2b_min'].forEach(function (ch) {
    var byProd = (jData.data_by_prod || {})[ch] || {};
    Object.keys(byProd).forEach(function (pais) {
      Object.keys(byProd[pais] || {}).forEach(function (prod) {
        var pl = String(prod).toLowerCase();
        if (pl === '(sin produto)' || pl === '(sin producto)') return;
        prodSet[prod] = true;
      });
    });
  });
  var byProduct = Object.keys(prodSet).map(function (prod) {
    var may = _pxqGroup_(jData, 'b2b_may', null, cutoffIdx, [prod], goalSource, baselineScen);
    var min = _pxqGroup_(jData, 'b2b_min', null, cutoffIdx, [prod], goalSource, baselineScen);
    var lbl = prod.charAt(0).toUpperCase() + prod.slice(1);
    return { name: 'B2B · ' + lbl, seg: {
      gb_base: may.gb_base + min.gb_base, gb_goal: may.gb_goal + min.gb_goal,
      nr_base: may.nr_base + min.nr_base, nr_goal: may.nr_goal + min.nr_goal,
      oc_base: may.oc_base + min.oc_base, oc_goal: may.oc_goal + min.oc_goal
    }};
  });
  byProduct.push({ name: 'B2B2C', seg: seg('b2b2c', null, null) });

  return {
    organic:    org.info,
    updated_at: jData.updated_at || null,
    total:      total,
    by_lob:     byLob,
    by_channel: byChannel,
    by_country: byCountry,
    by_product: byProduct
  };
}

// ── getEPMCountriesYoY: crecimiento YoY por país (Baseline FY27 vs LY FY26) ──────
// Métricas GB / NR / OC, current = baseline (actuals+forecast), ly = last year.
// organicArg: switch ORGANIC → cur a TC del Goal; curY = cur a TC Actuals LY (YoY opción B, si aplica).
function getEPMCountriesYoY_raw_(lobGroup, goalSourceArg, baselineSourceArg, organicArg) {
  var jData = readEPMJSON_();
  var cutoffIdx = epmCutoffIdx_(jData);
  var goalSource = goalSourceArg || 'budget';
  var baselineScen = baselineSourceArg || 'bl';
  var lg = (lobGroup === 'b2b' || lobGroup === 'b2b2c') ? lobGroup : 'all';
  var org = epmOrganicSetup_(jData, organicArg, goalSource, baselineScen);
  baselineScen = org.bl;

  var s  = fetchEPMScenarios_(jData, lg, baselineScen, null);
  var sY = org.yoy ? fetchEPMScenarios_(jData, lg, org.yoy, null) : null;

  // FY fiscal Abr–Mar → H1 = Abr–Sep (primeros 6), H2 = Oct–Mar (últimos 6)
  var H1c = ALL_MONTHS_ORD_BG.slice(0, 6),     H2c = ALL_MONTHS_ORD_BG.slice(6, 12);
  var H1l = ALL_MONTHS_ORD_LY_BG.slice(0, 6),  H2l = ALL_MONTHS_ORD_LY_BG.slice(6, 12);

  function yoy3(cur, lyAgg, bud, keys) {
    return {
      h1: { cur: _pxqSumKeysM_(cur, keys, H1c), ly: _pxqSumKeysM_(lyAgg, keys, H1l), bud: _pxqSumKeysM_(bud, keys, H1c) },
      h2: { cur: _pxqSumKeysM_(cur, keys, H2c), ly: _pxqSumKeysM_(lyAgg, keys, H2l), bud: _pxqSumKeysM_(bud, keys, H2c) },
      fy: { cur: _pxqSumKeysM_(cur, keys, ALL_MONTHS_ORD_BG), ly: _pxqSumKeysM_(lyAgg, keys, ALL_MONTHS_ORD_LY_BG), bud: _pxqSumKeysM_(bud, keys, ALL_MONTHS_ORD_BG) }
    };
  }
  // curY (opción B): mismo período, baseline a TC Actuals LY → el front calcula el YoY con esto
  function withYoY(m, curYm, keys) {
    if (!curYm) return m;
    m.h1.curY = _pxqSumKeysM_(curYm, keys, H1c);
    m.h2.curY = _pxqSumKeysM_(curYm, keys, H2c);
    m.fy.curY = _pxqSumKeysM_(curYm, keys, ALL_MONTHS_ORD_BG);
    return m;
  }
  function metrics(paisGroup, name) {
    var G     = computeGroupEPM_(s.ac, s.rr, s.bg, s.fc, cutoffIdx, paisGroup, { goal: goalSource, lrr: s.lrr, baseline: s.bl, ly: s.ly });
    var cur   = G.baseline.ct_monthly;
    var bud   = G.goal.ct_monthly;
    var lyAgg = aggregatePaisByGroup_(s.ly, paisGroup);
    var curY  = sY ? aggregatePaisByGroup_(sY.bl, paisGroup) : null;
    return {
      name: name,
      gb: withYoY(yoy3(cur, lyAgg, bud, ['gross bookings']), curY, ['gross bookings']),
      nr: withYoY(yoy3(cur, lyAgg, bud, PXQ_NR_KEYS_), curY, PXQ_NR_KEYS_),
      oc: withYoY(yoy3(cur, lyAgg, bud, PXQ_OC_KEYS_), curY, PXQ_OC_KEYS_)
    };
  }

  var rows  = PAIS_GROUPS_BG.map(function (g) { return metrics(g.pais, g.label); });
  var tname = 'Total ' + (lg === 'b2b' ? 'B2B' : lg === 'b2b2c' ? 'B2B2C' : 'B2B + B2B2C');
  var total = metrics(null, tname);
  return { organic: org.info, updated_at: jData.updated_at || null, lob: lg, total: total, rows: rows };
}

// ── getEPMB2BCountryDetail ───────────────────────────────────────────────────
function getEPMB2BCountryDetail_raw_(paisGroupJson) {
  var g = typeof paisGroupJson === 'string' ? JSON.parse(paisGroupJson) : paisGroupJson;
  var paisArr = g.pais;
  if (paisArr && paisArr.indexOf('Globales') >= 0 && paisArr.indexOf('Otros') < 0) {
    paisArr = paisArr.concat(['Otros']);
  }

  var jData     = readEPMJSON_();
  var cutoffIdx = epmCutoffIdx_(jData);
  var goalSource   = g.goalSource     || 'budget';
  var baselineScen = g.baselineSource || 'bl';
  var org = epmOrganicSetup_(jData, g.organic, goalSource, baselineScen);
  baselineScen = org.bl;

  function comp(lgKey, prodArr) {
    var s = fetchEPMScenarios_(jData, lgKey, baselineScen, prodArr);
    return computeGroupEPM_(s.ac, s.rr, s.bg, s.fc, cutoffIdx, paisArr,
      { goal: goalSource, lrr: s.lrr, baseline: s.bl, ly: s.ly });
  }

  var MAY_FEATURED    = ['hotels', 'flights', 'dest. serv.'];
  var MAY_FEAT_LABELS = {'hotels':'Hotels','flights':'Flights','dest. serv.':'Dest. Serv.'};
  var MIN_FEATURED    = ['hotels', 'flights', 'packages general', 'dest. serv.', 'cruises'];
  var MIN_FEAT_LABELS = {'hotels':'Hotels','flights':'Flights','packages general':'Packages General','dest. serv.':'Dest. Serv.','cruises':'Cruises'};
  var MIN_REST_KEYS   = ['insurance', 'cars', 'vacation rentals', 'corporate'];

  function getAvailProds(lgKey) {
    var byProd = (jData.data_by_prod || {})[lgKey] || {};
    var skip   = {'(sin produto)': true, '(sin producto)': true};
    var prodSet = {};
    (Array.isArray(paisArr) ? paisArr : Object.keys(byProd)).forEach(function(p){
      var prodMap = byProd[p] || {};
      Object.keys(prodMap).forEach(function(prod){
        if (skip[prod]) return;
        var hasAny = ['ac','rr','bg','fc','ly'].some(function(sc){
          var scen = (prodMap[prod] || {})[sc] || {};
          return Object.keys(scen).some(function(n2){ return Object.keys(scen[n2]||{}).length > 0; });
        });
        if (hasAny) prodSet[prod] = true;
      });
    });
    return Object.keys(prodSet);
  }

  function buildCanalProds(lgKey, featuredKeys, featuredLabels, restKeys, restLabel) {
    var avail    = getAvailProds(lgKey);
    var availLow = avail.map(function(k){ return k.toLowerCase(); });
    var list = [];
    featuredKeys.forEach(function(fk){
      var idx = availLow.indexOf(fk.toLowerCase());
      if (idx < 0) return;
      list.push({label: featuredLabels[fk], data: comp(lgKey, [avail[idx]])});
    });
    var restProds;
    if (restKeys) {
      restProds = avail.filter(function(k){ return restKeys.indexOf(k.toLowerCase()) >= 0; });
    } else {
      var featLow = featuredKeys.map(function(k){ return k.toLowerCase(); });
      restProds = avail.filter(function(k){ return featLow.indexOf(k.toLowerCase()) < 0; });
    }
    if (restProds.length > 0) {
      list.push({label: restLabel, data: comp(lgKey, restProds)});
    }
    return list;
  }

  var mayProds = buildCanalProds('b2b_may', MAY_FEATURED, MAY_FEAT_LABELS, null,         'Rest of products');
  var minProds = buildCanalProds('b2b_min', MIN_FEATURED, MIN_FEAT_LABELS, MIN_REST_KEYS, 'Rest of ONA');

  // Regional breakdown for Palancas MAY / MIN (excluding iniciativas products)
  var MAY_INIC_KEYS = ['flights', 'dest. serv.'];
  var MIN_INIC_KEYS = ['cruises'];
  var REGION_GROUPS_EPM = [
    {label: 'Brasil',   pais: ['Brasil'],                                              byProduct: true},
    {label: 'Globales', pais: ['Globales', 'Otros', 'Paraguay', 'Uruguay']},
    {label: 'Mexico',   pais: ['Mexico'],                                              byProduct: true},
    {label: 'Hispa',    pais: ['Argentina', 'Colombia', 'Chile', 'Peru', 'Ecuador'],   byCountry: true},
    {label: 'RG - COI', pais: ['RG', 'OPS', 'OPS+RG']}
  ];
  var PALANCA_PROD_LABELS = {};
  [MAY_FEAT_LABELS, MIN_FEAT_LABELS].forEach(function(m){ Object.keys(m).forEach(function(k){ PALANCA_PROD_LABELS[k] = m[k]; }); });

  function compForPais(lgKey, prodArr, pArr) {
    var s = fetchEPMScenarios_(jData, lgKey, baselineScen, prodArr);
    return computeGroupEPM_(s.ac, s.rr, s.bg, s.fc, cutoffIdx, pArr,
      { goal: goalSource, lrr: s.lrr, baseline: s.bl, ly: s.ly });
  }

  var mayAvailAll     = getAvailProds('b2b_may');
  var minAvailAll     = getAvailProds('b2b_min');
  var mayPalancaProds = mayAvailAll.filter(function(k){ return MAY_INIC_KEYS.indexOf(k.toLowerCase()) < 0; });
  var minPalancaProds = minAvailAll.filter(function(k){ return MIN_INIC_KEYS.indexOf(k.toLowerCase()) < 0; });

  function buildByRegion(lgKey, palancaProds) {
    if (!palancaProds || palancaProds.length === 0) return [];
    var allPais = !paisArr || !paisArr.length;
    var canal = (lgKey === 'b2b_may') ? 'MAY' : 'MIN';
    return REGION_GROUPS_EPM.map(function(rg) {
      var subPais = allPais ? rg.pais : rg.pais.filter(function(p){ return paisArr.indexOf(p) >= 0; });
      if (subPais.length === 0) return null;
      // data = solo palancas (waterfall). dataFull = total incl. iniciativas,
      // para que la tabla "Δ por país vs Goal" cuadre con el detalle del país.
      var result = {
        label: rg.label,
        data: compForPais(lgKey, palancaProds, subPais),
        dataFull: compForPais(lgKey, null, subPais)
      };
      if (rg.byProduct) {
        result.products = palancaProds.map(function(prod) {
          var lbl = PALANCA_PROD_LABELS[prod.toLowerCase()] || (prod.charAt(0).toUpperCase() + prod.slice(1));
          return {label: canal + ' · ' + lbl, data: compForPais(lgKey, [prod], subPais)};
        });
      }
      if (rg.byCountry) {
        result.countries = subPais.map(function(p) {
          return {label: p, data: compForPais(lgKey, palancaProds, [p]), dataFull: compForPais(lgKey, null, [p])};
        });
      }
      return result;
    }).filter(function(x){ return x !== null; });
  }

  var mayByRegion = buildByRegion('b2b_may', mayPalancaProds);
  var minByRegion = buildByRegion('b2b_min', minPalancaProds);

  var totalData = comp('b2b', null);

  var chartBL = buildChartFromMonthly_(totalData.baseline.rr_monthly, totalData.baseline.ct_monthly);
  var chartBG = buildChartFromMonthly_(totalData.goal.rr_monthly,     totalData.goal.ct_monthly);
  var lyByPaisB2B = jsonScenarioToByPais_(jData, 'b2b', 'ly', ALL_YM_LY_BG);
  var lyAgg       = aggregatePaisByGroup_(lyByPaisB2B || {}, paisArr);
  var chartLY     = buildChartSeries_(lyAgg, ALL_MONTHS_ORD_LY_BG);
  var chartTotal  = {baseline: {}, budget: {}, ly: {}};
  CHART_N2_BG.forEach(function(m){
    chartTotal.baseline[m] = seriesToMetric_(chartBL, m);
    chartTotal.budget[m]   = seriesToMetric_(chartBG, m);
    chartTotal.ly[m]       = seriesToMetric_(chartLY, m);
  });
  if (org.yoy) {   // ORGANIC opción B: baseline a TC Actuals LY para los YoY del gráfico
    var sY = fetchEPMScenarios_(jData, 'b2b', org.yoy, null);
    var GY = computeGroupEPM_(sY.ac, sY.rr, sY.bg, sY.fc, cutoffIdx, paisArr,
      { goal: goalSource, lrr: sY.lrr, baseline: sY.bl, ly: sY.ly });
    var chartBLY = buildChartFromMonthly_(GY.baseline.rr_monthly, GY.baseline.ct_monthly);
    chartTotal.baselineYoY = {};
    CHART_N2_BG.forEach(function(m){ chartTotal.baselineYoY[m] = seriesToMetric_(chartBLY, m); });
  }

  return JSON.stringify({
    organic:  org.info,
    quarters: QUARTER_ORDER_BG,
    label:    g.label,
    total:    totalData,
    may:      {total: comp('b2b_may', null), products: mayProds, by_region: mayByRegion},
    min:      {total: comp('b2b_min', null), products: minProds, by_region: minByRegion},
    chart:    { months: ALL_MONTHS_ORD_BG, total: chartTotal }
  });
}

function getEPMB2B2CCountryDetail_raw_(paisGroupJson) {
  var g = typeof paisGroupJson === 'string' ? JSON.parse(paisGroupJson) : paisGroupJson;
  var paisArr = g.pais;
  var goalSource   = g.goalSource     || 'budget';
  var baselineScen = g.baselineSource || 'bl';

  var jData     = readEPMJSON_();
  var cutoffIdx = epmCutoffIdx_(jData);
  var org = epmOrganicSetup_(jData, g.organic, goalSource, baselineScen);
  baselineScen = org.bl;

  var s = fetchEPMScenarios_(jData, 'b2b2c', baselineScen, null);
  var totalData = computeGroupEPM_(s.ac, s.rr, s.bg, s.fc, cutoffIdx, paisArr,
    { goal: goalSource, lrr: s.lrr, baseline: s.bl, ly: s.ly });

  return JSON.stringify({
    organic:  org.info,
    quarters: QUARTER_ORDER_BG,
    label:    g.label,
    total:    totalData
  });
}

// ── Wrappers de medición (ver _timed_) ──
function getEPMBaselineGoalData(a, b, c) { return _timed_('getEPMBaselineGoalData', getEPMBaselineGoalData_raw_, [a, b, c]); }
function getEPMPxQAnalysis(a, b, c) { return _timed_('getEPMPxQAnalysis', getEPMPxQAnalysis_raw_, [a, b, c]); }
function getEPMCountriesYoY(a, b, c, d) { return _timed_('getEPMCountriesYoY', getEPMCountriesYoY_raw_, [a, b, c, d]); }
function getEPMB2BCountryDetail(a, b, c) { return _timed_('getEPMB2BCountryDetail', getEPMB2BCountryDetail_raw_, [a, b, c]); }
function getEPMB2B2CCountryDetail(a, b, c) { return _timed_('getEPMB2B2CCountryDetail', getEPMB2B2CCountryDetail_raw_, [a, b, c]); }
