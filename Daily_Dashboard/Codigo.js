// ============================================================
// Codigo.js — Daily Dashboard  v23
// GAS serves raw JSON only. All compute runs in the browser.
// ============================================================

var DRIVE_FOLDER_ID  = "1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh";
var B2BC_JSON        = "daily_b2b2c_data.json";
var B2B_JSON         = "daily_b2b_data.json";
var B2BC_CACHE_KEY   = "daily_b2bc_v36";
var B2B_CACHE_KEY    = "daily_b2b_v36";
// JSON de OKR H2 managerial (lo genera daily_sync.py): NR/FVM por fecha x pais x canal x producto con Packages General
// abierto por product_type. Liviano y separado del JSON principal para no engordarlo. Ver CONTEXT.md.
var OKR_H2_JSON      = "okr_h2_managerial.json";
var OKR_H2_CACHE_KEY = "okr_h2_v1";
// Accelerate Recurrence (Status KRs H2 del Tracker): lo sube recurrencia_sync.py (y daily_sync.py).
var RECUR_JSON       = "recurrencia_b2b.json";
var RECUR_CACHE_KEY  = "recur_b2b_v1";
var CACHE_TTL        = 21600;   // 6 h
var CACHE_CHUNK      = 90000;

// ---- Entry point ----

// Disparo del mail por URL (?action=sendDailyEmail&secret=...). El secreto ya no vive en el
// código (estaba en git): se lee de Propiedades del script → EMAIL_SECRET. Si la propiedad no
// existe, la acción queda desactivada. El mail diario normal sale por el trigger
// scheduledEmailSend, que no usa esto (auditoría 2026-09-25).
function doGet(e) {
  var action = e && e.parameter && e.parameter.action;
  var emailSecret = PropertiesService.getScriptProperties().getProperty('EMAIL_SECRET');
  if (action === 'sendDailyEmail' && emailSecret && e.parameter.secret === emailSecret) {
    try {
      sendDailyEmail_();
      return ContentService.createTextOutput('OK');
    } catch(ex) {
      return ContentService.createTextOutput('ERROR: ' + ex.message);
    }
  }
  if (e && e.parameter && e.parameter.view === 'tracker') {
    return HtmlService.createHtmlOutputFromFile('tracker')
      .setTitle('Daily Tracker B2B')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return HtmlService.createHtmlOutputFromFile('dashboard')
    .setTitle('Dashboard — Despegar')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// POST: "Enviar a Google Slides" del Daily B2B Tracker cuando se usa desde Ownia (2026-11-03). Ownia no tiene SlidesApp: su servidor
// (server/gslides-export.js) llama acá con las imágenes de las slides ya capturadas y este web app pisa la presentación fija con
// exportToGoogleSlides. No lee datos: solo pega las imágenes que recibe. El web app es access DOMAIN: Ownia lo llama con un token
// de Google de una cuenta del dominio. Requiere publicar una versión nueva del deployment (clasp push + deploy).
function doPost(e) {
  var out = function(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'exportTrackerSlides') return out(exportToGoogleSlides({ slides: body.slides }));
    if (body.action === 'exportWeeklySlides') return out(exportWeeklyToGoogleSlides({ slides: body.slides }));
    if (body.action === 'importPptxToSlides') return out(importPptxToSlides_(body));
    return out({ ok: false, error: 'Acción no reconocida.' });
  } catch (ex) {
    return out({ ok: false, error: ex && ex.message ? ex.message : String(ex) });
  }
}

// "Exportar a Slides" del Resumen semanal (Ownia): recibe el .pptx en base64 y lo convierte a una Google Slides NUEVA en el Drive de la cuenta
// del web app (Drive avanzado v3, scope drive: ver appsscript.json). Requiere clasp push + nuevo deployment.
function importPptxToSlides_(body) {
  if (!body || !body.pptx) throw new Error('No se recibió el deck para exportar.');
  var blob = Utilities.newBlob(Utilities.base64Decode(body.pptx), 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'resumen.pptx');
  var f = Drive.Files.create({ name: String(body.name || 'Resumen semanal - Ecosistema B2B'), mimeType: 'application/vnd.google-apps.presentation' }, blob, { fields: 'id' });
  return { ok: true, count: 0, url: 'https://docs.google.com/presentation/d/' + f.id + '/edit' };
}

// URL propia del deployment + ?view=tracker — la usa el iframe de la vista Tracker
function getTrackerUrl() {
  return ScriptApp.getService().getUrl() + '?view=tracker';
}

// ---- Public API (called from browser via google.script.run) ----

function getRawB2BC() { return loadFile_(B2BC_JSON, B2BC_CACHE_KEY); }
function getRawB2B()  { return loadFile_(B2B_JSON,  B2B_CACHE_KEY);  }
function getRawOKRH2() { return loadFile_(OKR_H2_JSON, OKR_H2_CACHE_KEY); }
function getRawRecurrencia() { return loadFile_(RECUR_JSON, RECUR_CACHE_KEY); }
// Variantes que devuelven el JSON como TEXTO (las usan dashboard.html y tracker.html): google.script.run
// serializa los objetos campo por campo y con ~128k filas (52 MB) el arranque tardaba minutos; un string
// viaja tal cual y el navegador lo parsea en <1 s (parseRaw_ en el HTML expande actuals/actuals_ly).
function getRawB2BCText()        { return loadText_(B2BC_JSON,   B2BC_CACHE_KEY);   }
function getRawB2BText()         { return loadText_(B2B_JSON,    B2B_CACHE_KEY);    }
function getRawOKRH2Text()       { return loadText_(OKR_H2_JSON, OKR_H2_CACHE_KEY); }
function getRawRecurrenciaText() { return loadText_(RECUR_JSON,  RECUR_CACHE_KEY);  }

// ---- Internal helpers ----

function loadFile_(filename, cacheKey) {
  return expandRecordKeys_(JSON.parse(loadText_(filename, cacheKey)));
}

// Igual que loadFile_ pero parsea una sola vez por versión del archivo y devuelve el MISMO objeto a todos:
// solo para lectores que no lo modifican (el Weekly). getWeeklySummaryData con Organic arma 3-4 resúmenes por
// llamada y el Flow pide 8 combinaciones: con loadFile_ eran ~30 JSON.parse de decenas de MB (2026-10-30: 17,6 s
// → ver Ownia_B2B_Ecosystem/CONTEXT.md). En Apps Script el memo dura una ejecución; en Ownia, hasta que cambia el
// archivo (la clave lleva el lastUpdated). sendDailyEmail_ modifica b2bcRaw.budget: tiene que seguir con loadFile_.
var _sharedRaw_ = {};
function loadFileShared_(filename, cacheKey) {
  var file = _driveFile_(filename);
  var key  = cacheKey + '_' + file.getLastUpdated().getTime();
  var hit  = _sharedRaw_[filename];
  if (hit && hit.key === key) return hit.obj;
  var obj = loadFile_(filename, cacheKey);
  _sharedRaw_[filename] = { key: key, obj: obj };
  return obj;
}

function _driveFile_(filename) {
  var files = DriveApp.getFolderById(DRIVE_FOLDER_ID).getFilesByName(filename);
  if (!files.hasNext()) throw new Error('No encontrado en Drive: ' + filename);
  return files.next();
}

function loadText_(filename, cacheKey) {
  var file   = _driveFile_(filename);
  // La clave de cache incluye el lastUpdated del archivo: al subir un JSON nuevo
  // cambia el timestamp -> clave nueva -> se lee fresco (sin esperar el TTL de 6 h).
  var key    = cacheKey + '_' + file.getLastUpdated().getTime();
  var cached = cacheGet_(key);
  if (cached) return cached;
  var raw = file.getBlob().getDataAsString();
  cachePut_(key, raw);
  return raw;
}

// daily_sync.py publica actuals / actuals_ly en {cols, rows} para que el JSON entre en el
// límite de 50 MB de getBlob(); acá se vuelven a records para que el resto del código no cambie.
function expandRecordKeys_(obj) {
  ['actuals', 'actuals_ly'].forEach(function(k) {
    if (obj && obj[k] && obj[k].cols) obj[k] = _wsExpandCompact_(obj[k]);
  });
  return obj;
}

function cachePut_(key, raw) {
  try {
    var cache = CacheService.getScriptCache();
    var n = Math.ceil(raw.length / CACHE_CHUNK);
    cache.put(key + '_n', String(n), CACHE_TTL);
    var BATCH = 90;
    for (var s = 0; s < n; s += BATCH) {
      var obj = {}, e = Math.min(s + BATCH, n);
      for (var i = s; i < e; i++)
        obj[key + '_' + i] = raw.substring(i * CACHE_CHUNK, (i + 1) * CACHE_CHUNK);
      cache.putAll(obj, CACHE_TTL);
    }
  } catch(ex) {}
}

function cacheGet_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var nStr = cache.get(key + '_n');
    if (!nStr) return null;
    // Todos los pedazos en una sola llamada: de a uno (cache.get) eran ~415 viajes y tardaba
    // ~18 s para el JSON de B2B2C, más que leerlo de Drive; con getAll baja a ~2 s.
    var n = parseInt(nStr), keys = [];
    for (var i = 0; i < n; i++) keys.push(key + '_' + i);
    var got = cache.getAll(keys), parts = [];
    for (var j = 0; j < n; j++) {
      if (!got[keys[j]]) return null;
      parts.push(got[keys[j]]);
    }
    return parts.join('');
  } catch(ex) { return null; }
}

// ============================================================
// Weekly Summary — data
// ============================================================

var WS_HISPA  = ['Argentina','Colombia','Chile','Peru','Ecuador'];
var WS_GROUPS = ['TOTAL','Brasil','Mexico','Hispa','Globales','RG'];
var WS_FLAGS  = { 'TOTAL':null,'Brasil':'br','Mexico':'mx','Hispa':'hispa','Globales':'globe','RG':null };

// ---- Compact-format expander ----

function _wsExpandCompact_(c) {
  if (!c || !c.cols) return [];
  var cols = c.cols;
  return c.rows.map(function(r) {
    var o = {};
    for (var i = 0; i < cols.length; i++) o[cols[i]] = r[i];
    return o;
  });
}

// ---- ISO week ----

// Memo por fecha: _wsAggWeekly_ la llama una vez por fila (cientos de miles) y hay pocos cientos de fechas
// distintas. Los que llaman solo leen .week / .year.
var _wsIsoMemo_ = {};
function _wsIsoWeek_(ymd) {
  return _wsIsoMemo_[ymd] || (_wsIsoMemo_[ymd] = _wsIsoWeekCalc_(ymd));
}

function _wsIsoWeekCalc_(ymd) {
  var p   = ymd.split('-');
  var d   = new Date(Date.UTC(+p[0], +p[1]-1, +p[2]));
  var day = d.getUTCDay() || 7;
  var thu = new Date(Date.UTC(+p[0], +p[1]-1, +p[2]+4-day));
  var jan1 = new Date(Date.UTC(thu.getUTCFullYear(), 0, 1));
  return { week: Math.ceil((((thu-jan1)/86400000)+1)/7), year: thu.getUTCFullYear() };
}

// ---- Switch "COI Brasil" del Daily ----
// El país RG (daily_sync.py, append_rg_rows) lleva el cost of installments y el efecto financiero de Brasil con
// signo contrario; Brasil conserva su FVM completo. params.exCoiBr = true -> FVM ex COI BR = se suman las filas RG;
// false -> RG no cuenta. Es por ejecución: cada google.script.run arranca en false.
var _wsExCoiBr_ = false;
function _wsSetExCoiBr_(params) { _wsExCoiBr_ = !!(params && params.exCoiBr); }
function _fvmOf_(r) {
  if (r.pais === 'RG' && !_wsExCoiBr_) return 0;
  return parseFloat(r.fvm || 0) || 0;
}
// Grupos del Weekly: RG (ajuste COI Brasil) solo existe con el switch en Excluir.
function _wsGroups_() {
  return _wsExCoiBr_ ? WS_GROUPS : WS_GROUPS.filter(function(g) { return g !== 'RG'; });
}

// ---- Row normalizer → {fecha, pais, canal, gb, rev, fvm} ----

function _wsNormRows_(arr, gbCol, revCol) {
  return (arr || []).map(function(r) {
    return {
      fecha: String(r.fecha || ''),
      pais:  String(r.pais  || ''),
      canal: String(r.parent_channel || ''),
      gb:  parseFloat(r[gbCol]  || r.gross_bookings || 0) || 0,
      rev: parseFloat(r[revCol] || r.net_revenues   || 0) || 0,
      fvm: _fvmOf_(r)
    };
  });
}

// _wsNormRows_ (con _wsExpandCompact_ antes si expand) memorizado por objeto de origen: con loadFileShared_ el
// mismo array llega varias veces por llamada y entre las 8 del Flow. El resultado se comparte: los que lo usan
// filtran / agregan sin modificar las filas. El WeakMap suelta todo cuando cambia el archivo (objeto nuevo).
var _wsNormMemo_ = typeof WeakMap === 'function' ? new WeakMap() : null;
function _wsNorm_(src, expand, gbCol, revCol) {
  var calc = function() { return _wsNormRows_(expand ? _wsExpandCompact_(src) : src, gbCol, revCol); };
  if (!_wsNormMemo_ || !src || typeof src !== 'object') return calc();
  var byKey = _wsNormMemo_.get(src);
  if (!byKey) { byKey = {}; _wsNormMemo_.set(src, byKey); }
  var k = (expand ? 'x' : '') + '|' + gbCol + '|' + revCol + '|' + _wsExCoiBr_;   // _fvmOf_ depende del switch COI BR
  return byKey[k] || (byKey[k] = calc());
}

// ---- Filtro de canal B2B: 'API' | 'Agencias afiliadas' (= HTML). Sin canal → todo ----
function _wsByChannel_(rows, channel) {
  if (!channel) return rows;
  return rows.filter(function(r) { return r.canal === channel; });
}

// ---- Row extractors per LOB/view ----

function _wsGetActuals_(lob, view, b2bcRaw, b2bRaw) {
  var rows = [];
  if (lob === 'B2B2C' || lob === 'B2B+B2B2C')
    rows = rows.concat(_wsNorm_(b2bcRaw.actuals, false, 'gross_bookings', 'net_revenues'));
  if (lob === 'B2B' || lob === 'B2B+B2B2C')
    rows = rows.concat(_wsNorm_((view==='RI') ? b2bRaw.b2b_ri : b2bRaw.b2b_gd, true, 'gross_bookings', 'net_revenue'));
  return rows;
}

function _wsGetLY_(lob, view, b2bcRaw, b2bRaw) {
  var rows = [];
  if (lob === 'B2B2C' || lob === 'B2B+B2B2C')
    rows = rows.concat(_wsNorm_(b2bcRaw.actuals_ly, false, 'gross_bookings', 'net_revenues'));
  if (lob === 'B2B' || lob === 'B2B+B2B2C')
    rows = rows.concat(_wsNorm_((view==='RI') ? b2bRaw.b2b_ri_ly : b2bRaw.b2b_gd_ly, true, 'gross_bookings', 'net_revenue'));
  return rows;
}

function _wsGetBudget_(lob, view, b2bcRaw, b2bRaw) {
  var rows = [];
  if (lob === 'B2B2C' || lob === 'B2B+B2B2C')
    rows = rows.concat(_wsNorm_(b2bcRaw.budget, true, 'gross_bookings', 'net_revenue'));
  if (lob === 'B2B' || lob === 'B2B+B2B2C') {
    var b2bBudKey = (view === 'RI') ? (b2bRaw.b2b_budget_ri || []) : (b2bRaw.b2b_budget_gd || []);
    rows = rows.concat(_wsNorm_(b2bBudKey, false, 'gross_bookings', 'net_revenue'));
  }
  return rows;
}

// ---- Aggregations ----

function _wsAggWeekly_(rows) {
  var agg = {};
  rows.forEach(function(r) {
    if (!r.pais || !r.fecha) return;
    var wk = _wsIsoWeek_(r.fecha);
    var y = wk.year, w = wk.week;
    if (!agg[y])          agg[y]          = {};
    if (!agg[y][w])       agg[y][w]       = {};
    if (!agg[y][w][r.pais]) agg[y][w][r.pais] = { gb:0, rev:0, fvm:0 };
    agg[y][w][r.pais].gb  += r.gb;
    agg[y][w][r.pais].rev += r.rev;
    agg[y][w][r.pais].fvm += r.fvm;
  });
  return agg;
}

function _wsAggMonthly_(rows) {
  var agg = {};
  rows.forEach(function(r) {
    if (!r.pais || !r.fecha || r.fecha.length < 7) return;
    var ym = r.fecha.substring(0, 7);
    if (!agg[ym])          agg[ym]          = {};
    if (!agg[ym][r.pais])  agg[ym][r.pais]  = { gb:0, rev:0, fvm:0 };
    agg[ym][r.pais].gb  += r.gb;
    agg[ym][r.pais].rev += r.rev;
    agg[ym][r.pais].fvm += r.fvm;
  });
  return agg;
}

function _wsSumPaises_(data, paises) {
  var t = { gb:0, rev:0, fvm:0 };
  paises.forEach(function(p) { var v = data[p]; if (v) { t.gb+=v.gb; t.rev+=v.rev; t.fvm+=v.fvm; } });
  return t;
}

function _wsGroupVals_(agg, year, week, group) {
  var zero = { gb:0, rev:0, fvm:0 };
  if (!agg[year] || !agg[year][week]) return zero;
  var wd = agg[year][week];
  if (group === 'TOTAL') {
    var t = { gb:0, rev:0, fvm:0 };
    Object.keys(wd).forEach(function(p) { t.gb+=wd[p].gb; t.rev+=wd[p].rev; t.fvm+=wd[p].fvm; });
    return t;
  }
  if (group === 'Brasil') return wd['Brasil'] || zero;
  if (group === 'Mexico') return wd['Mexico'] || zero;
  if (group === 'RG')     return wd['RG'] || zero;
  if (group === 'Hispa')  return _wsSumPaises_(wd, WS_HISPA);
  if (group === 'Globales') {
    var excl = ['Brasil','Mexico','RG'].concat(WS_HISPA);
    var g = { gb:0, rev:0, fvm:0 };
    Object.keys(wd).forEach(function(p) { if (excl.indexOf(p)===-1) { g.gb+=wd[p].gb; g.rev+=wd[p].rev; g.fvm+=wd[p].fvm; } });
    return g;
  }
  return zero;
}

function _wsMonthGroupVals_(agg, ym, group) {
  var zero = { gb:0, rev:0, fvm:0 };
  if (!agg[ym]) return zero;
  var md = agg[ym];
  if (group === 'TOTAL') {
    var t = { gb:0, rev:0, fvm:0 };
    Object.keys(md).forEach(function(p) { t.gb+=md[p].gb; t.rev+=md[p].rev; t.fvm+=md[p].fvm; });
    return t;
  }
  if (group === 'Brasil') return md['Brasil'] || zero;
  if (group === 'Mexico') return md['Mexico'] || zero;
  if (group === 'RG')     return md['RG'] || zero;
  if (group === 'Hispa')  return _wsSumPaises_(md, WS_HISPA);
  if (group === 'Globales') {
    var excl2 = ['Brasil','Mexico','RG'].concat(WS_HISPA);
    var g2 = { gb:0, rev:0, fvm:0 };
    Object.keys(md).forEach(function(p) { if (excl2.indexOf(p)===-1) { g2.gb+=md[p].gb; g2.rev+=md[p].rev; g2.fvm+=md[p].fvm; } });
    return g2;
  }
  return zero;
}

// ---- ORGANIC (ver Codigo_organic.js) ----
// Actuals normalizados ({fecha, pais, gb, rev, fvm}) a USD organic; conv = organicConverter_(target).
function _wsOrg_(rows, conv) {
  if (!conv) return rows;
  return rows.map(function(r) {
    var f = conv.f(r.pais, r.fecha.substring(0, 7));
    return (f === 1) ? r : { fecha: r.fecha, pais: r.pais, canal: r.canal, gb: r.gb * f, rev: r.rev * f, fvm: r.fvm * f };
  });
}

// ---- Main weekly endpoint ----
// params.organic: 'budget' | 'forecast' | 'ly' (switch ORGANIC del front). Con Budget/Forecast los
// montos van a TC del target y los vs LY se recalculan con los actuals a TC Actuals LY (opción B).
function getWeeklySummaryData(params) {
  _wsSetExCoiBr_(params);
  var target = organicTarget_(params && params.organic);
  if (!target) return _wsSummary_(params, null);
  var conv, convY = null;
  try {
    conv = organicConverter_(target);
    if (target !== 'ly') convY = organicConverter_('ly');
  } catch (e) {
    var r0 = _wsSummary_(params, null);
    r0.organic = { target: target, error: 'No se pudo leer el archivo de tipos de cambio: ' + e.message };
    return r0;
  }
  var res = _wsSummary_(params, conv);
  if (!res.success) return res;
  var missing = conv.missing;
  if (convY) {
    var y = _wsSummary_(params, convY);
    if (y.success) try {   // alineado por índice; si no coincide (cambio de semana entre llamadas) quedan los vs LY nominales
      res.rows.forEach(function(row, i) {
        row.weeks.forEach(function(w, j) {
          w.vsLYgb  = y.rows[i].weeks[j].vsLYgb;
          w.vsLYrev = y.rows[i].weeks[j].vsLYrev;
          w.vsB2Cgb  = y.rows[i].weeks[j].vsB2Cgb;    // brecha vs B2C sale del vs LY → mismo TC
          w.vsB2Crev = y.rows[i].weeks[j].vsB2Crev;
        });
      });
      var graftMtd = function(m, my) {
        if (!m || !my) return;
        m.rows.forEach(function(row, i) {
          ['gb', 'rev', 'fvm'].forEach(function(k) { row[k].vsLY = my.rows[i][k].vsLY; });
        });
      };
      if (res.mtd && res.mtd.split) { graftMtd(res.mtd.b2b2c, y.mtd.b2b2c); graftMtd(res.mtd.b2b, y.mtd.b2b); }
      else graftMtd(res.mtd, y.mtd);
    } catch (eY) { Logger.log('weekly organic YoY: ' + eY); }
    Object.keys(convY.missing).forEach(function(k) { missing[k] = true; });
  }
  // % vs Bdg: el budget está a TC Budget → con otro target se recalcula con los actuals a TC Budget
  if (target !== 'budget') try {
    var convB = organicConverter_('budget'), yb = _wsSummary_(params, convB);
    if (yb.success) res.rows.forEach(function(row, i) {
      row.weeks.forEach(function(w, j) {
        w.vsBudgb  = yb.rows[i].weeks[j].vsBudgb;
        w.vsBudrev = yb.rows[i].weeks[j].vsBudrev;
      });
    });
    Object.keys(convB.missing).forEach(function(k) { missing[k] = true; });
  } catch (eB) { Logger.log('weekly organic vs Bdg: ' + eB); }
  res.organic = { target: target, missing: Object.keys(missing).sort() };
  return res;
}

function _wsSummary_(params, conv) {
  try {
    var view = (params && params.view) || 'GD';
    var lob  = (params && params.lob)  || 'B2B+B2B2C';
    // params.channel: 'API' | 'Agencias afiliadas' (HTML). Solo aplica a B2B (B2B2C es White Label, sin canal).
    var channel = (lob === 'B2B' && params && params.channel) || '';

    var b2bcRaw = loadFileShared_(B2BC_JSON, B2BC_CACHE_KEY);
    var b2bRaw  = loadFileShared_(B2B_JSON,  B2B_CACHE_KEY);

    var actRows = _wsOrg_(_wsByChannel_(_wsGetActuals_(lob, view, b2bcRaw, b2bRaw), channel), conv);
    var lyRows  = _wsByChannel_(_wsGetLY_(lob, view, b2bcRaw, b2bRaw), channel);
    var budRows = _wsByChannel_(_wsGetBudget_(lob, view, b2bcRaw, b2bRaw), channel);

    var weekAgg   = _wsAggWeekly_(actRows);
    var lyWeekAgg = _wsAggWeekly_(lyRows);
    var budWeekAgg = _wsAggWeekly_(budRows);
    // B2C (referencia, misma serie que Benchmark vs B2C): sin canal ni organic, solo confirmation date
    var b2cWeekAgg   = _wsAggWeekly_(_wsNorm_(b2bcRaw.b2c,    true, 'gross_bookings', 'net_revenues'));
    var b2cLyWeekAgg = _wsAggWeekly_(_wsNorm_(b2bcRaw.b2c_ly, true, 'gross_bookings', 'net_revenues'));

    var weekKeys = [];
    Object.keys(weekAgg).forEach(function(yr) {
      Object.keys(weekAgg[yr]).forEach(function(wk) { weekKeys.push({ year:+yr, week:+wk }); });
    });
    weekKeys.sort(function(a,b) { return (b.year*100+b.week)-(a.year*100+a.week); });

    // Exclude current (open) week — only show fully closed weeks (Sunday already passed)
    var todayUtc = new Date();
    var todayYmd = todayUtc.getUTCFullYear() + '-' +
      String(todayUtc.getUTCMonth()+1).padStart(2,'0') + '-' +
      String(todayUtc.getUTCDate()).padStart(2,'0');
    var todayIso = _wsIsoWeek_(todayYmd);
    weekKeys = weekKeys.filter(function(w) {
      return w.year < todayIso.year || (w.year === todayIso.year && w.week < todayIso.week);
    });

    var curYear      = weekKeys.length > 0 ? weekKeys[0].year : new Date().getUTCFullYear();
    var curYearWeeks = weekKeys.filter(function(w) { return w.year === curYear; });
    var last5   = curYearWeeks.slice(0, 5).reverse();
    var prevWks = curYearWeeks.slice(1, 5);

    function vsLY_(c, l, f) { return (l[f] && l[f] !== 0) ? (c[f]-l[f])/Math.abs(l[f])*100 : null; }
    function avg_(arr, fn) {
      var vals = arr.map(fn).filter(function(x) { return x !== null; });
      return vals.length ? vals.reduce(function(s,x){return s+x;},0)/vals.length : null;
    }
    function pctL4W_(c, l) { return (l && l !== 0) ? (c-l)/Math.abs(l)*100 : null; }
    // Brecha de crecimiento vs B2C (pp) = % vs LY propio − % vs LY de B2C (mismo criterio que Benchmark vs B2C)
    function gap_(a, b) { return (a === null || b === null) ? null : a - b; }

    var rows = _wsGroups_().map(function(group) {
      var weeks = last5.map(function(w) {
        var curr  = _wsGroupVals_(weekAgg,      w.year,     w.week, group);
        var ly    = _wsGroupVals_(lyWeekAgg,    w.year - 1, w.week, group);
        var bud   = _wsGroupVals_(budWeekAgg,   w.year,     w.week, group);
        var b2c   = _wsGroupVals_(b2cWeekAgg,   w.year,     w.week, group);
        var b2cLy = _wsGroupVals_(b2cLyWeekAgg, w.year - 1, w.week, group);
        var vsLYgb = vsLY_(curr,ly,'gb'), vsLYrev = vsLY_(curr,ly,'rev');
        return {
          semana:w.week, anio:w.year,
          gb:  curr.gb/1e6, rev:curr.rev/1e6, fvm:curr.fvm/1e6,
          pctGb: curr.gb ? curr.fvm/curr.gb*100 : 0,
          vsLYgb: vsLYgb, vsLYrev: vsLYrev,
          vsB2Cgb:  gap_(vsLYgb,  vsLY_(b2c,b2cLy,'gb')),
          vsB2Crev: gap_(vsLYrev, vsLY_(b2c,b2cLy,'rev')),
          vsBudgb:  vsLY_(curr,bud,'gb'), vsBudrev: vsLY_(curr,bud,'rev')
        };
      });
      var l4wData = prevWks.map(function(w) {
        var v  = _wsGroupVals_(weekAgg,   w.year,     w.week, group);
        var ly = _wsGroupVals_(lyWeekAgg, w.year - 1, w.week, group);
        return { gb:v.gb/1e6, rev:v.rev/1e6, fvm:v.fvm/1e6,
                 pctGb:v.gb?v.fvm/v.gb*100:0, vsLYgb:vsLY_(v,ly,'gb'), vsLYrev:vsLY_(v,ly,'rev') };
      });
      var l4w = {
        gb:    avg_(l4wData, function(d){return d.gb;}),
        rev:   avg_(l4wData, function(d){return d.rev;}),
        fvm:   avg_(l4wData, function(d){return d.fvm;}),
        pctGb: avg_(l4wData, function(d){return d.pctGb;})
      };
      var curr = weeks.length ? weeks[weeks.length-1] : {};
      var vsL4W = {
        gb:    pctL4W_(curr.gb,    l4w.gb),
        rev:   pctL4W_(curr.rev,   l4w.rev),
        fvm:   pctL4W_(curr.fvm,   l4w.fvm),
        pctGb: (l4w.pctGb !== null && curr.pctGb !== null) ? curr.pctGb - l4w.pctGb : null
      };
      return { group:group, flag:WS_FLAGS[group]||'', weeks:weeks, vsL4W:vsL4W };
    });

    var mtdData;
    if (lob === 'B2B+B2B2C') {
      var b2bAct  = _wsOrg_(_wsNorm_((view==='RI')?b2bRaw.b2b_ri:b2bRaw.b2b_gd, true, 'gross_bookings','net_revenue'), conv);
      var b2bcAct = _wsOrg_(_wsNorm_(b2bcRaw.actuals, false, 'gross_bookings','net_revenues'), conv);
      var b2bLY   = _wsNorm_((view==='RI')?b2bRaw.b2b_ri_ly:b2bRaw.b2b_gd_ly, true, 'gross_bookings','net_revenue');
      var b2bcLY  = _wsNorm_(b2bcRaw.actuals_ly, false, 'gross_bookings','net_revenues');
      var b2bBud  = _wsNorm_((view==='RI' ? b2bRaw.b2b_budget_ri : b2bRaw.b2b_budget_gd)||[], false, 'gross_bookings','net_revenue');
      var b2bcBud = _wsNorm_(b2bcRaw.budget, true, 'gross_bookings','net_revenue');
      mtdData = { split:true,
        b2b2c: _wsComputeMTD_(b2bcAct, b2bcBud, b2bcLY),
        b2b:   _wsComputeMTD_(b2bAct,  b2bBud,  b2bLY) };
    } else {
      mtdData = _wsComputeMTD_(actRows, budRows, lyRows);
    }

    return {
      success:    true,
      view:       view,
      lob:        lob,
      channel:    channel,
      weekLabels: last5.map(function(w) { return String(w.week); }),
      rows:       rows,
      mtd:        mtdData,
      lastSync:   { ts: (b2bcRaw.meta || {}).generated_at || null }
    };
  } catch(e) {
    return { success:false, error:e.message };
  }
}

// ---- MTD computation ----

function _wsComputeMTD_(actRows, budRows, lyRows) {
  var lastYM = '';
  actRows.forEach(function(r) { var ym=r.fecha.substring(0,7); if(ym>lastYM) lastYM=ym; });
  if (!lastYM) return null;

  var lyYM = (parseInt(lastYM.split('-')[0])-1) + '-' + lastYM.split('-')[1];

  var lastActDate = '';
  actRows.forEach(function(r) {
    if (r.fecha.substring(0,7)===lastYM && r.fecha>lastActDate) lastActDate=r.fecha;
  });

  var actAgg   = _wsAggMonthly_(actRows);
  var lastLYDate = lastActDate ? lyYM+'-'+lastActDate.split('-')[2] : '';
  var lyActAgg = _wsAggMonthly_((lyRows||[]).filter(function(r) {
    if (r.fecha.substring(0,7)!==lyYM) return true;
    return lastLYDate ? r.fecha<=lastLYDate : true;
  }));

  var actDays = {};
  actRows.filter(function(r){return r.fecha.substring(0,7)===lastYM;})
         .forEach(function(r){actDays[r.fecha]=true;});

  var budByPais = {};
  (budRows||[]).forEach(function(r) {
    if (!r.pais||r.fecha.substring(0,7)!==lastYM||r.fecha>lastActDate) return;
    if (!budByPais[r.pais]) budByPais[r.pais]={gb:0,rev:0,fvm:0};
    budByPais[r.pais].gb  += r.gb;
    budByPais[r.pais].rev += r.rev;
    budByPais[r.pais].fvm += r.fvm;
  });
  var hasBudget = Object.keys(budByPais).length > 0;

  function getBudGroup_(group) {
    if (!hasBudget) return null;
    var zero = {gb:0,rev:0,fvm:0};
    if (group==='TOTAL') {
      var t={gb:0,rev:0,fvm:0};
      Object.keys(budByPais).forEach(function(p){t.gb+=budByPais[p].gb;t.rev+=budByPais[p].rev;t.fvm+=budByPais[p].fvm;});
      return t;
    }
    if (group==='Brasil') return budByPais['Brasil']||zero;
    if (group==='Mexico') return budByPais['Mexico']||zero;
    if (group==='RG') return budByPais['RG']||zero;
    if (group==='Hispa') { var h={gb:0,rev:0,fvm:0}; WS_HISPA.forEach(function(p){var v=budByPais[p]||zero;h.gb+=v.gb;h.rev+=v.rev;h.fvm+=v.fvm;}); return h; }
    if (group==='Globales') {
      var excl=['Brasil','Mexico','RG'].concat(WS_HISPA), g={gb:0,rev:0,fvm:0};
      Object.keys(budByPais).forEach(function(p){if(excl.indexOf(p)===-1){g.gb+=budByPais[p].gb;g.rev+=budByPais[p].rev;g.fvm+=budByPais[p].fvm;}});
      return g;
    }
    return null;
  }

  var rows = _wsGroups_().map(function(group) {
    var act = _wsMonthGroupVals_(actAgg,   lastYM, group);
    var ly  = _wsMonthGroupVals_(lyActAgg, lyYM,   group);
    var bud = getBudGroup_(group);
    function pct_(a,b) { return (b&&b!==0)?(a-b)/Math.abs(b)*100:null; }
    function ach_(a,b) { return (b&&b!==0)?a/b*100:null; }
    return {
      group:group, flag:WS_FLAGS[group]||'',
      gb:  {actual:act.gb/1e6,  budget:bud?bud.gb/1e6:null,  vsLY:pct_(act.gb, ly.gb),  achievement:bud?ach_(act.gb, bud.gb):null},
      rev: {actual:act.rev/1e6, budget:bud?bud.rev/1e6:null, vsLY:pct_(act.rev,ly.rev), achievement:bud?ach_(act.rev,bud.rev):null},
      fvm: {actual:act.fvm/1e6, budget:bud?bud.fvm/1e6:null, vsLY:pct_(act.fvm,ly.fvm), achievement:bud?ach_(act.fvm,bud.fvm):null},
      pctGb:{actual:act.gb?act.fvm/act.gb*100:0, budget:(bud&&bud.gb)?bud.fvm/bud.gb*100:null, vsLY:null, achievement:null}
    };
  });
  return { month:lastYM, daysCount:Object.keys(actDays).length, hasBudget:hasBudget, rows:rows };
}

// ---- Per-country MTD (público, para lob_country_one_pager) ----
// Mismo criterio que _wsComputeMTD_ pero para UN país aislado
// (Brasil, Mexico, Argentina, Colombia, Chile, Peru, Ecuador) — sin
// el agrupamiento regional "Hispa" de getWeeklySummaryData. Devuelve
// GB / NR (rev) / FVM month-to-date, en millones (/1e6).
function getCountryMTD(params) {
  _wsSetExCoiBr_(params);
  try {
    var view = (params && params.view) || 'GD';
    var lob  = (params && params.lob)  || 'B2B';
    var pais = (params && params.pais) || '';
    var ym   = (params && params.ym)   || '';   // opcional: mes puntual 'YYYY-MM' (default: último con actuals)
    if (!pais) return { success:false, error:'pais requerido' };

    var b2bcRaw = loadFile_(B2BC_JSON, B2BC_CACHE_KEY);
    var b2bRaw  = loadFile_(B2B_JSON,  B2B_CACHE_KEY);

    var actRows = _wsGetActuals_(lob, view, b2bcRaw, b2bRaw);
    var budRows = _wsGetBudget_(lob, view, b2bcRaw, b2bRaw);
    var lyRows  = _wsGetLY_(lob, view, b2bcRaw, b2bRaw);

    var mtd = _wsComputeMTDPais_(actRows, budRows, lyRows, pais, ym);
    if (!mtd) return { success:false, error:'sin datos MTD para ' + pais + (ym ? ' ('+ym+')' : '') };

    return { success:true, view:view, lob:lob, pais:pais, mtd:mtd,
             lastSync:{ ts:(b2bcRaw.meta || {}).generated_at || null } };
  } catch(e) {
    return { success:false, error:e.message };
  }
}

function _wsComputeMTDPais_(actRows, budRows, lyRows, pais, targetYm) {
  var lastYM = targetYm || '';
  if (!lastYM) {
    actRows.forEach(function(r) { var ym=r.fecha.substring(0,7); if(ym>lastYM) lastYM=ym; });
  }
  if (!lastYM) return null;
  // Si se pidió un mes puntual sin actuals, no hay MTD para ese mes.
  if (targetYm) {
    var has = false;
    for (var k=0; k<actRows.length; k++) { if (actRows[k].fecha.substring(0,7)===targetYm) { has=true; break; } }
    if (!has) return null;
  }

  var lyYM = (parseInt(lastYM.split('-')[0])-1) + '-' + lastYM.split('-')[1];

  var lastActDate = '';
  actRows.forEach(function(r) {
    if (r.fecha.substring(0,7)===lastYM && r.fecha>lastActDate) lastActDate=r.fecha;
  });

  var actAgg = _wsAggMonthly_(actRows);
  var lastLYDate = lastActDate ? lyYM+'-'+lastActDate.split('-')[2] : '';
  var lyActAgg = _wsAggMonthly_((lyRows||[]).filter(function(r) {
    if (r.fecha.substring(0,7)!==lyYM) return true;
    return lastLYDate ? r.fecha<=lastLYDate : true;
  }));

  var actDays = {};
  actRows.filter(function(r){return r.fecha.substring(0,7)===lastYM;})
         .forEach(function(r){actDays[r.fecha]=true;});

  var zero = { gb:0, rev:0, fvm:0 };

  // `pais` puede ser un país individual O un grupo agregado
  // (TOTAL / Brasil / Mexico / Hispa / Globales — ver WS_GROUPS).
  var isGroup = (WS_GROUPS.indexOf(pais) >= 0);
  function resolve_(agg, ym) {
    return isGroup ? _wsMonthGroupVals_(agg, ym, pais)
                   : ((agg[ym] && agg[ym][pais]) || zero);
  }
  var act = resolve_(actAgg,   lastYM);
  var ly  = resolve_(lyActAgg, lyYM);

  // budget acumulado hasta lastActDate, por país; luego resolver país/grupo.
  var budByPais = {};
  (budRows||[]).forEach(function(r) {
    if (!r.pais || r.fecha.substring(0,7)!==lastYM || r.fecha>lastActDate) return;
    if (!budByPais[r.pais]) budByPais[r.pais] = { gb:0, rev:0, fvm:0 };
    budByPais[r.pais].gb += r.gb; budByPais[r.pais].rev += r.rev; budByPais[r.pais].fvm += r.fvm;
  });
  var hasBudget = Object.keys(budByPais).length > 0;
  var bud = null;
  if (hasBudget) {
    if (isGroup) { var w = {}; w[lastYM] = budByPais; bud = _wsMonthGroupVals_(w, lastYM, pais); }
    else         { bud = budByPais[pais] || zero; }
  }

  function pct_(a,b) { return (b&&b!==0)?(a-b)/Math.abs(b)*100:null; }
  function ach_(a,b) { return (b&&b!==0)?a/b*100:null; }

  return {
    month:     lastYM,
    daysCount: Object.keys(actDays).length,
    hasBudget: !!bud,
    pais:      pais,
    gb:  {actual:act.gb/1e6,  budget:bud?bud.gb/1e6:null,  vsLY:pct_(act.gb, ly.gb),  achievement:bud?ach_(act.gb, bud.gb):null},
    rev: {actual:act.rev/1e6, budget:bud?bud.rev/1e6:null, vsLY:pct_(act.rev,ly.rev), achievement:bud?ach_(act.rev,bud.rev):null},
    fvm: {actual:act.fvm/1e6, budget:bud?bud.fvm/1e6:null, vsLY:pct_(act.fvm,ly.fvm), achievement:bud?ach_(act.fvm,bud.fvm):null},
    pctGb:{actual:act.gb?act.fvm/act.gb*100:0, budget:(bud&&bud.gb)?bud.fvm/bud.gb*100:null, vsLY:null, achievement:null}
  };
}

// ============================================================
// Daily Email
// ============================================================

var EMAIL_TO = ['gregorio.minetti@despegar.com', 'diego.bracco@despegar.com', 'tiago.harari@despegar.com', 'matias.m.sanchez@despegar.com'];

// El web app corre como USER_DEPLOYING: toda función pública se puede llamar con google.script.run
// desde la consola del navegador de cualquier usuario del dominio y se ejecuta con los permisos de
// quien deployó. Las funciones de mail/trigger solo las corre el dueño (editor) o un trigger
// (auditoría ola 4, 2026-09-25). En un trigger el usuario activo viene vacío o es el dueño.
function requireOwner_(fn) {
  var active = '';
  try { active = Session.getActiveUser().getEmail() || ''; } catch (e) {}
  var owner = Session.getEffectiveUser().getEmail() || '';
  if (active && active.toLowerCase() !== owner.toLowerCase()) {
    throw new Error(fn + ': solo la puede correr el dueño del script (' + owner + ') o un trigger');
  }
}

function sendDailyEmail()          { requireOwner_('sendDailyEmail'); sendDailyEmail_(); }
// Envío a destinatarios elegidos en el dashboard. Solo cuentas @despegar.com / @hoteldo.com (el mail lleva
// KPIs y se manda desde la cuenta que deployó): antes aceptaba cualquier dirección y se podía
// llamar desde la consola del navegador (auditoría 2026-09-25).
function sendDailyEmailTo(emails) {
  var ok = (emails || []).map(function(x) { return String(x || '').trim().toLowerCase(); })
    .filter(function(x) { return /^[^@\s,;]+@(despegar|hoteldo)\.com$/.test(x); });
  var bad = (emails || []).length - ok.length;
  if (!ok.length) throw new Error('Solo se puede enviar a direcciones @despegar.com / @hoteldo.com');
  if (ok.length > 20) throw new Error('Máximo 20 destinatarios por envío');
  if (bad > 0) throw new Error(bad + ' destinatario(s) no son @despegar.com / @hoteldo.com — revisar la lista');
  sendDailyEmail_(ok);
}
function sendDailyEmail_(customRecipients) {
  var dow = new Date().getDay(); // 0=Dom, 6=Sab
  if (dow === 0 || dow === 6) return;

  var b2bcRaw = loadFile_(B2BC_JSON, B2BC_CACHE_KEY);
  var b2bRaw  = loadFile_(B2B_JSON,  B2B_CACHE_KEY);

  // budget viene en formato compacto — expandir
  b2bcRaw.budget = _wsExpandCompact_(b2bcRaw.budget);

  var vDate = (b2bcRaw.meta || {}).last_actuals_date;
  if (!vDate) return;

  var pp     = vDate.split('-');
  var mStart = pp[0] + '-' + pp[1] + '-01';
  var lyY    = String(+pp[0] - 1);
  var lyVD   = lyY + '-' + pp[1] + '-' + pp[2];
  var lyMS   = lyY + '-' + pp[1] + '-01';

  var krsB2BC = _emailKRsB2BC_(b2bcRaw, mStart, vDate);
  var mtdB2BC = _emailMTDB2BC_(b2bcRaw, mStart, vDate, lyMS, lyVD);
  var krsB2B  = _emailKRsB2B_(b2bRaw,  mStart, vDate);
  var mtdB2B  = _emailMTDB2B_(b2bRaw,  mStart, vDate, lyMS, lyVD);

  var html    = _emailHtml_(vDate, krsB2BC, mtdB2BC, krsB2B, mtdB2B);
  var subject = 'Planning B2B & B2B2C Daily Dashboard · ' + _eFmtDate_(vDate);
  var to = (customRecipients && customRecipients.length) ? customRecipients : EMAIL_TO;

  MailApp.sendEmail({ to: to.join(','), subject: subject, htmlBody: html });
}

// ── Helpers numéricos ────────────────────────────────────────────

function _eIsCore_(p) { return p==='Brasil'||p==='Mexico'||p==='Other Countries'; }
function _eRegion_(p) { if(p==='RG')return 'RG'; if(p==='Brasil')return 'BR'; if(p==='Mexico')return 'NAM'; return 'SAH'; }

function _eSum_(arr, from, to, field) {
  var t = 0;
  arr.forEach(function(r) { if(r.fecha>=from&&r.fecha<=to) t+=(+r[field]||0); });
  return t;
}

function _eFmtDate_(d) {
  if (!d) return '';
  var p = d.split('-');
  var m = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  return p[2]+' '+m[+p[1]-1]+' '+p[0];
}

function _eFmtM_(v) {
  if (v===null||v===undefined) return '—';
  var s=v<0?'-':'', a=Math.abs(v);
  if (a>=1e6) return s+'$'+(a/1e6).toFixed(1)+'M';
  if (a>=1e3) return s+'$'+Math.round(a/1e3)+'K';
  return s+'$'+Math.round(a);
}

function _eFmtPct_(v, ref) {
  if (!ref || ref===0) return '—';
  var p=(v-ref)/Math.abs(ref)*100;
  return (p>=0?'+':'')+p.toFixed(1)+'%';
}

function _eAch_(act, bud) {
  if (!bud||bud===0) return '—';
  return Math.round(act/bud*100)+'%';
}

function _eAchColor_(act, bud) {
  if (!bud||bud===0) return '#6b7280';
  var p=act/bud*100;
  if (p>=100) return '#16a34a';
  if (p>=80)  return '#d97706';
  return '#dc2626';
}

function _eVsLYColor_(v, ref) {
  if (!ref||ref===0) return '#6b7280';
  return (v>=ref) ? '#16a34a' : '#dc2626';
}

// ── Cómputos ─────────────────────────────────────────────────────

function _emailKRsB2BC_(raw, mStart, vDate) {
  var REGS=['BR','SAH','NAM','RG'];
  function mk(){var o={};REGS.forEach(function(r){o[r]={act:0,bud:0};});return o;}
  var kr2={act:0,bud:0,r:mk()},kr3={act:0,bud:0,r:mk()},kr4={act:0,bud:0,r:mk()};
  raw.actuals.forEach(function(r){
    if(r.fecha<mStart||r.fecha>vDate)return;
    var at=r.partner==='livelo-api-hoteles'?'New':r.account_type;
    var rg=_eRegion_(r.pais), nr=+r.net_revenues||0, fv=(r.pais==='RG')?0:(+r.fvm||0);   // el email no aplica el switch COI Brasil: sin RG
    if(at==='New')     {kr2.act+=nr;kr2.r[rg].act+=nr;}
    else if(at==='Existing'){kr3.act+=nr;kr3.r[rg].act+=nr;}
    kr4.act+=fv;kr4.r[rg].act+=fv;
  });
  raw.budget.forEach(function(r){
    if(r.fecha<mStart||r.fecha>vDate)return;
    var st=r.stage||'Existing', rg=_eRegion_(r.pais);
    var nr=+r.net_revenue||0, fv=(r.pais==='RG')?0:(+r.fvm||0);
    if(st==='New')  {kr2.bud+=nr;kr2.r[rg].bud+=nr;}
    else            {kr3.bud+=nr;kr3.r[rg].bud+=nr;}
    kr4.bud+=fv;kr4.r[rg].bud+=fv;
  });
  return {kr2:kr2,kr3:kr3,kr4:kr4};
}

function _emailMTDB2BC_(raw, mStart, vDate, lyMS, lyVD) {
  var act=raw.actuals, ly=raw.actuals_ly, bud=raw.budget;
  return {
    gb:  {mtd:_eSum_(act,mStart,vDate,'gross_bookings'), ly:_eSum_(ly,lyMS,lyVD,'gross_bookings'), bud:_eSum_(bud,mStart,vDate,'gross_bookings')},
    nr:  {mtd:_eSum_(act,mStart,vDate,'net_revenues'),   ly:_eSum_(ly,lyMS,lyVD,'net_revenues'),   bud:_eSum_(bud,mStart,vDate,'net_revenue')},
    fvm: {mtd:_eSum_(act,mStart,vDate,'fvm'),            ly:_eSum_(ly,lyMS,lyVD,'fvm'),            bud:_eSum_(bud,mStart,vDate,'fvm')}
  };
}

function _emailKRsB2B_(raw, mStart, vDate) {
  var src=_wsExpandCompact_(raw.b2b_ri), bud=raw.b2b_budget_ri||[];
  var kr2={act:0,bud:0},kr3={act:0,bud:0};
  src.forEach(function(r){
    if(r.fecha<mStart||r.fecha>vDate)return;
    if(_eIsCore_(r.pais))kr2.act+=(+r.net_revenue||0);
    else                  kr3.act+=(+r.net_revenue||0);
  });
  bud.forEach(function(r){
    if(r.fecha<mStart||r.fecha>vDate)return;
    if(_eIsCore_(r.pais))kr2.bud+=(+r.net_revenue||0);
    else                  kr3.bud+=(+r.net_revenue||0);
  });
  return {kr2:kr2,kr3:kr3};
}

function _emailMTDB2B_(raw, mStart, vDate, lyMS, lyVD) {
  var src=_wsExpandCompact_(raw.b2b_ri), srcLY=_wsExpandCompact_(raw.b2b_ri_ly), bud=raw.b2b_budget_ri||[];
  return {
    gb:  {mtd:_eSum_(src,mStart,vDate,'gross_bookings'), ly:_eSum_(srcLY,lyMS,lyVD,'gross_bookings'), bud:_eSum_(bud,mStart,vDate,'gross_bookings')},
    nr:  {mtd:_eSum_(src,mStart,vDate,'net_revenue'),    ly:_eSum_(srcLY,lyMS,lyVD,'net_revenue'),    bud:_eSum_(bud,mStart,vDate,'net_revenue')},
    fvm: {mtd:_eSum_(src,mStart,vDate,'fvm'),            ly:_eSum_(srcLY,lyMS,lyVD,'fvm'),            bud:_eSum_(bud,mStart,vDate,'fvm')}
  };
}

// ── HTML ─────────────────────────────────────────────────────────

function _emailHtml_(vDate, kb, mb, k2, m2) {
  // Deployment de produccion (el mismo que se redeploya en cada clasp deploy -i) — antes
  // apuntaba a un deploymentId huerfano nunca actualizado, asi que el boton "Ver dashboard"
  // del mail siempre mostraba una version vieja (encontrado 2026-09-25).
  var DASHBOARD_URL = 'https://script.google.com/macros/s/AKfycbwMR3zk1r4uwui8vGtcmz0OwmeehC5JM8cuJRE3H-GQMfvxXWGTkYQ3R2nVjMyeAdX_1A/exec';

  function ach(act, bud) { return bud>0 ? Math.round(act/bud*100)+'%' : '—'; }
  function col(act, bud) {
    if (!bud||bud===0) return '#6b7280';
    var p=act/bud*100; return p>=100?'#16a34a':p>=80?'#d97706':'#dc2626';
  }

  // Una fila de cards con % achievement — admite 2 o 3 cards
  function krRow(cards) {
    var w = Math.floor(100/cards.length);
    var html = '<table width="100%" cellpadding="0" cellspacing="8" style="border-collapse:separate;margin-bottom:16px;"><tr>';
    cards.forEach(function(c) {
      var p = ach(c.kr.act, c.kr.bud);
      var cl = col(c.kr.act, c.kr.bud);
      html += '<td width="'+w+'%" style="background:#f8fafc;border:1px solid #e2e8f0;'
        +'border-top:3px solid '+c.color+';border-radius:8px;padding:14px 12px;text-align:center;">'
        +'<div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;'
        +'letter-spacing:.4px;margin-bottom:6px;">'+c.lbl+'</div>'
        +'<div style="font-size:30px;font-weight:800;color:'+cl+';">'+p+'</div>'
        +'</td>';
    });
    return html + '</tr></table>';
  }

  // Fila compacta NR / FVM / GB — nominal grande + vs Bdg % + vs LY %
  function mtdRow(mtd) {
    var items=[{lbl:'NR',m:mtd.nr},{lbl:'FVM',m:mtd.fvm},{lbl:'GB',m:mtd.gb}];
    var html='<table width="100%" cellpadding="0" cellspacing="8" style="border-collapse:separate;margin-bottom:24px;"><tr>';
    items.forEach(function(it){
      var pBdg=ach(it.m.mtd,it.m.bud), clBdg=col(it.m.mtd,it.m.bud);
      var pLY=_eFmtPct_(it.m.mtd,it.m.ly);
      var clLY=_eVsLYColor_(it.m.mtd,it.m.ly);
      html+='<td width="33%" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;'
        +'padding:12px;text-align:center;">'
        +'<div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;'
        +'letter-spacing:.4px;margin-bottom:6px;">'+it.lbl+'</div>'
        +'<div style="font-size:22px;font-weight:800;color:#1e293b;margin-bottom:8px;">'+_eFmtM_(it.m.mtd)+'</div>'
        +'<table width="100%" cellpadding="0" cellspacing="0"><tr>'
        +'<td width="50%" style="text-align:center;border-right:1px solid #e2e8f0;padding:0 4px;">'
        +'<div style="font-size:9px;color:#94a3b8;margin-bottom:2px;">vs Bdg</div>'
        +'<div style="font-size:13px;font-weight:700;color:'+clBdg+';">'+pBdg+'</div>'
        +'</td>'
        +'<td width="50%" style="text-align:center;padding:0 4px;">'
        +'<div style="font-size:9px;color:#94a3b8;margin-bottom:2px;">vs LY</div>'
        +'<div style="font-size:13px;font-weight:700;color:'+clLY+';">'+pLY+'</div>'
        +'</td>'
        +'</tr></table>'
        +'</td>';
    });
    return html+'</tr></table>';
  }

  function sectionTitle(txt) {
    return '<div style="font-size:11px;font-weight:800;color:#5626e9;text-transform:uppercase;'
      +'letter-spacing:.7px;border-bottom:2px solid #5626e9;padding-bottom:5px;margin:20px 0 12px;">'+txt+'</div>';
  }

  // Stack web-safe explícito en body y en los 2 td principales — sin esto, Outlook
  // desktop (motor Word) puede caer a Times New Roman por no tener font-family propio.
  var EMAIL_FONT = "font-family:Arial,Helvetica,sans-serif;";
  var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"></head>'
    +'<body style="margin:0;padding:16px;background:#f1f5f9;'+EMAIL_FONT+'">'
    +'<table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;">'

    // ── Header ──
    +'<tr><td style="background:#1e293b;border-radius:10px 10px 0 0;padding:22px 28px;'+EMAIL_FONT+'">'
    +'<div style="font-size:16px;font-weight:800;color:#fff;">Planning B2B &amp; B2B2C Daily Dashboard</div>'
    +'<div style="font-size:12px;color:#94a3b8;margin-top:3px;">'+_eFmtDate_(vDate)+'</div>'
    +'</td></tr>'

    // ── Body ──
    +'<tr><td style="background:#fff;border-radius:0 0 10px 10px;padding:20px 28px 24px;'+EMAIL_FONT+'">'

    // B2B2C
    +sectionTitle('B2B2C')
    +krRow([
      {lbl:'KR2 · Hunting NR', kr:kb.kr2, color:'#5626e9'},
      {lbl:'KR3 · Farming NR', kr:kb.kr3, color:'#2563eb'},
      {lbl:'KR4 · FVM Total',  kr:kb.kr4, color:'#0891b2'}
    ])
    +mtdRow(mb)

    // B2B
    +sectionTitle('B2B · RI')
    +krRow([
      {lbl:'KR2 · Core Markets NR', kr:k2.kr2, color:'#059669'},
      {lbl:'KR3 · New Markets NR',  kr:k2.kr3, color:'#d97706'}
    ])
    +mtdRow(m2)

    // Link
    +'<div style="text-align:center;margin-top:8px;">'
    +'<a href="'+DASHBOARD_URL+'" style="display:inline-block;background:#5626e9;color:#fff;'
    +'font-size:13px;font-weight:700;padding:10px 28px;border-radius:8px;text-decoration:none;">'
    +'Ver tablero completo</a>'
    +'</div>'

    +'<div style="margin-top:20px;font-size:10px;color:#94a3b8;text-align:center;">'
    +'Generado automáticamente · Despegar Planning</div>'

    +'</td></tr></table></body></html>';

  return html;
}

// ── Scheduled trigger (corre desde GAS, lunes a viernes ~9am BsAs) ──────────

function scheduledEmailSend() {
  requireOwner_('scheduledEmailSend');
  // Verificar que sea día laboral
  var dow = new Date().getDay();
  if (dow === 0 || dow === 6) return;

  // Verificar que los datos sean de ayer
  try {
    var meta = loadFile_(B2BC_JSON, B2BC_CACHE_KEY).meta || {};
    var lastDate = meta.last_actuals_date || '';
    var tz = Session.getScriptTimeZone();
    var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    var yesterday = Utilities.formatDate(new Date(new Date().getTime() - 86400000), tz, 'yyyy-MM-dd');
    if (lastDate !== yesterday) {
      Logger.log('scheduledEmailSend: datos no actualizados aún (last=' + lastDate + ', yesterday=' + yesterday + '). No se envía.');
      return;
    }
  } catch(e) {
    Logger.log('scheduledEmailSend: error verificando fecha — ' + e.message);
    return;
  }

  sendDailyEmail_();
  Logger.log('scheduledEmailSend: email enviado.');
}

// Correr esta función UNA VEZ desde el editor de GAS para crear el trigger diario.
function setupEmailTrigger() {
  requireOwner_('setupEmailTrigger');
  // Eliminar triggers previos de scheduledEmailSend para evitar duplicados
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'scheduledEmailSend') ScriptApp.deleteTrigger(t);
  });
  // Crear trigger: lunes a viernes a las 9:00-10:00am hora Argentina
  ScriptApp.newTrigger('scheduledEmailSend')
    .timeBased()
    .everyDays(1)
    .atHour(9)
    .inTimezone('America/Argentina/Buenos_Aires')
    .create();
  Logger.log('Trigger creado: scheduledEmailSend corre diariamente a las 9am BsAs.');
}

// ============================================================
// OKR Weekly B2B2C
// ============================================================

var _OKR_HISPA_PAISES_ = ['Argentina','Colombia','Chile','Peru','Ecuador'];
var _OKR_MES_LABELS_   = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
var _OKR_REGIONS_      = ['BR','MX/US','HISPA','RG'];

function _okrPaisToRegion_(pais) {
  if (pais === 'RG') return 'RG';   // RG = ajuste COI Brasil: entrada propia, fuera de las regiones
  if (pais === 'Brasil') return 'BR';
  if (pais === 'Mexico') return 'MX/US';
  if (_OKR_HISPA_PAISES_.indexOf(pais) !== -1) return 'HISPA';
  return 'Globales';
}

function _okrWeekMonday_(year, week) {
  var jan4    = new Date(Date.UTC(year, 0, 4));
  var jan4Day = jan4.getUTCDay() || 7;
  var w1Mon   = new Date(jan4.getTime() - (jan4Day - 1) * 86400000);
  return new Date(w1Mon.getTime() + (week - 1) * 7 * 86400000);
}

function _okrDateRange_(mon, sun) {
  return mon.getUTCDate() + '/' + _OKR_MES_LABELS_[mon.getUTCMonth()]
       + '–' + sun.getUTCDate() + '/' + _OKR_MES_LABELS_[sun.getUTCMonth()];
}

function _okrInitSlot_() {
  var slot = { existing:{nr:0,fvm:0}, new:{nr:0,fvm:0}, total:{nr:0,fvm:0}, regions:{} };
  _OKR_REGIONS_.forEach(function(r) {
    slot.regions[r] = { existing:{nr:0,fvm:0}, new:{nr:0,fvm:0}, total:{nr:0,fvm:0} };
  });
  return slot;
}

function _okrDivSlot_(slot, divisor) {
  var d = divisor || 1;
  ['existing','new','total'].forEach(function(k) { slot[k].nr/=d; slot[k].fvm/=d; });
  _OKR_REGIONS_.forEach(function(r) {
    ['existing','new','total'].forEach(function(k) {
      slot.regions[r][k].nr/=d; slot.regions[r][k].fvm/=d;
    });
  });
}

function getOKRWeeklyB2B2C(params) {
  _wsSetExCoiBr_(params);
  try {
    var raw = loadFile_(B2BC_JSON, B2BC_CACHE_KEY);

    var now      = new Date();
    var todayYmd = now.getUTCFullYear() + '-' +
      String(now.getUTCMonth()+1).padStart(2,'0') + '-' +
      String(now.getUTCDate()).padStart(2,'0');
    var todayIso = _wsIsoWeek_(todayYmd);
    var currMon  = _okrWeekMonday_(todayIso.year, todayIso.week);

    // Last 3 closed weeks (i=3,2,1 → oldest→newest)
    var actualWeeks = [];
    for (var i = 3; i >= 1; i--) {
      var mon = new Date(currMon.getTime() - i * 7 * 86400000);
      var sun = new Date(mon.getTime() + 6 * 86400000);
      var monYmd = mon.getUTCFullYear() + '-' +
        String(mon.getUTCMonth()+1).padStart(2,'0') + '-' +
        String(mon.getUTCDate()).padStart(2,'0');
      var iso = _wsIsoWeek_(monYmd);
      actualWeeks.push({ year:iso.year, week:iso.week, label:'W'+iso.week,
                         dateRange:_okrDateRange_(mon,sun) });
    }

    // Current + next 2 projected weeks
    var projWeeks = [];
    for (var j = 0; j <= 2; j++) {
      var pMon = new Date(currMon.getTime() + j * 7 * 86400000);
      var pSun = new Date(pMon.getTime() + 6 * 86400000);
      var pMonYmd = pMon.getUTCFullYear() + '-' +
        String(pMon.getUTCMonth()+1).padStart(2,'0') + '-' +
        String(pMon.getUTCDate()).padStart(2,'0');
      var pIso = _wsIsoWeek_(pMonYmd);
      var pYm  = pMon.getUTCFullYear() + '-' + String(pMon.getUTCMonth()+1).padStart(2,'0');
      projWeeks.push({ year:pIso.year, week:pIso.week, label:'W'+pIso.week+'★',
                       dateRange:_okrDateRange_(pMon,pSun), ym:pYm });
    }

    // Aggregate actuals by ISO week × account_type × region
    var actualWeekData = {};
    raw.actuals.forEach(function(r) {
      if (!r.fecha || !r.account_type || r.account_type === 'Unknown') return;
      var iso  = _wsIsoWeek_(r.fecha);
      var key  = iso.year + '-' + iso.week;
      if (!actualWeekData[key]) actualWeekData[key] = _okrInitSlot_();
      var slot  = actualWeekData[key];
      var nr    = parseFloat(r.net_revenues) || 0;
      var fv    = _fvmOf_(r);
      var atKey = r.account_type === 'Existing' ? 'existing' : 'new';
      var reg   = r.region;
      slot[atKey].nr += nr;  slot[atKey].fvm += fv;
      slot.total.nr  += nr;  slot.total.fvm  += fv;
      if (_OKR_REGIONS_.indexOf(reg) !== -1) {
        slot.regions[reg][atKey].nr  += nr;  slot.regions[reg][atKey].fvm  += fv;
        slot.regions[reg].total.nr   += nr;  slot.regions[reg].total.fvm   += fv;
      }
    });
    Object.keys(actualWeekData).forEach(function(k) { _okrDivSlot_(actualWeekData[k], 1e6); });

    // Aggregate runrate by month × stage × region
    var rrRows      = _wsExpandCompact_(raw.runrate);
    var rrMonthData = {};
    rrRows.forEach(function(r) {
      if (!r.fecha || r.fecha.length < 7) return;
      var ym = r.fecha.substring(0,7);
      if (!rrMonthData[ym]) rrMonthData[ym] = _okrInitSlot_();
      var slot  = rrMonthData[ym];
      var nr    = parseFloat(r.net_revenue) || 0;
      var fv    = _fvmOf_(r);
      var stKey = (r.stage === 'Existing') ? 'existing' : 'new';
      var reg   = _okrPaisToRegion_(r.pais);
      slot[stKey].nr += nr;  slot[stKey].fvm += fv;
      slot.total.nr  += nr;  slot.total.fvm  += fv;
      if (_OKR_REGIONS_.indexOf(reg) !== -1) {
        slot.regions[reg][stKey].nr  += nr;  slot.regions[reg][stKey].fvm  += fv;
        slot.regions[reg].total.nr   += nr;  slot.regions[reg].total.fvm   += fv;
      }
    });
    Object.keys(rrMonthData).forEach(function(ym) { _okrDivSlot_(rrMonthData[ym], 1e6); });

    // MTD
    var lastActDate = '';
    raw.actuals.forEach(function(r) { if (r.fecha > lastActDate) lastActDate = r.fecha; });
    var mtdYm = lastActDate ? lastActDate.substring(0,7) : '';

    var mtdActuals = _okrInitSlot_();
    raw.actuals.forEach(function(r) {
      if (!r.fecha || r.fecha.substring(0,7) !== mtdYm) return;
      if (!r.account_type || r.account_type === 'Unknown') return;
      var nr    = parseFloat(r.net_revenues) || 0;
      var fv    = _fvmOf_(r);
      var atKey = r.account_type === 'Existing' ? 'existing' : 'new';
      var reg   = r.region;
      mtdActuals[atKey].nr += nr;  mtdActuals[atKey].fvm += fv;
      mtdActuals.total.nr  += nr;  mtdActuals.total.fvm  += fv;
      if (_OKR_REGIONS_.indexOf(reg) !== -1) {
        mtdActuals.regions[reg][atKey].nr  += nr;  mtdActuals.regions[reg][atKey].fvm  += fv;
        mtdActuals.regions[reg].total.nr   += nr;  mtdActuals.regions[reg].total.fvm   += fv;
      }
    });
    _okrDivSlot_(mtdActuals, 1e6);

    var budRows   = _wsExpandCompact_(raw.budget);
    var mtdBudget = _okrInitSlot_();
    budRows.forEach(function(r) {
      if (!r.fecha || r.fecha.substring(0,7) !== mtdYm || r.fecha > lastActDate) return;
      var nr    = parseFloat(r.net_revenue) || 0;
      var fv    = _fvmOf_(r);
      var stKey = (r.stage === 'Existing') ? 'existing' : 'new';
      var reg   = _okrPaisToRegion_(r.pais);
      mtdBudget[stKey].nr += nr;  mtdBudget[stKey].fvm += fv;
      mtdBudget.total.nr  += nr;  mtdBudget.total.fvm  += fv;
      if (_OKR_REGIONS_.indexOf(reg) !== -1) {
        mtdBudget.regions[reg][stKey].nr  += nr;  mtdBudget.regions[reg][stKey].fvm  += fv;
        mtdBudget.regions[reg].total.nr   += nr;  mtdBudget.regions[reg].total.fvm   += fv;
      }
    });
    _okrDivSlot_(mtdBudget, 1e6);

    return {
      success:             true,
      actualWeeks:         actualWeeks,
      projWeeks:           projWeeks,
      actualWeekData:      actualWeekData,
      rrMonthData:         rrMonthData,
      mtd:                 { ym:mtdYm, actuals:mtdActuals, budget:mtdBudget },
      signNewPartnerships: _okrPartnershipsKR_(mtdYm)
    };
  } catch(e) {
    return { success:false, error:e.message };
  }
}

// ============================================================
// Daily Tracker B2B — backend (vista embebida vía iframe ?view=tracker)
// Reusa DRIVE_FOLDER_ID y B2B_JSON ya definidos arriba.
// ============================================================

var AGENCIAS_JSON      = 'agencias_okr.json';
var BUDGET_SHEET_ID    = '1xm4VvoRUv7d1c_rcP1JYOgBNKczqXrAmtxoNCuCkiQE';
var BUDGET_SHEET_NAME  = 'Slide 1 KR Agencias';
var AIR_NR_SHEET_ID    = '1xm4VvoRUv7d1c_rcP1JYOgBNKczqXrAmtxoNCuCkiQE'; // mismo gdoc que agencias
var AIR_NR_SHEET_NAME  = 'Slide 1 Evolucion'; // caja "Air Net Revenue from Suppliers" P37:S44

// Mapeo nombre en la hoja de budget → label en el frontend (AG_GROUPS)
var BUDGET_COUNTRY_MAP = {
  'Total':       'TOTAL',
  'Brasil':      'Brasil',
  'Mexico':      'Mexico',
  'Argentina':   'Argentina',
  'Colombia':    'Colombia',
  'Chile':       'Chile',
  'Globales':    'Globales',
  'Peru':        'Peru',
  'EC + UY + PY':'Ecua / Uru / Par'
};

// Boot del tracker — mismo JSON b2b que el dashboard, con caché compartida
function getB2BData() { return loadFile_(B2B_JSON, B2B_CACHE_KEY); }

// Ubica, en un bloque de "Slide 1 KR Agencias" (block[0] = fila 8 encabezado,
// block[1..] = filas de países), los índices (base col D = 0) de las columnas de
// reales ("… Real") y budget ("… BDG"/"… Budget") del mes en curso. La planilla se
// rearma por mes y las columnas SE CORREN: por eso NO se hardcodean posiciones —
// auditoría 2026-09-28: los datos estaban en O/P ("September Real"/"September BDG")
// mientras el código leía Q/R (vacías) y el KR1 salía "—".
//
// Elegir "la última … Real" a secas es frágil: una columna de mes futuro con header
// cargado pero vacío, o una columna agregada ("YTD Real", "H1 Real") a la derecha,
// haría elegir la equivocada (KR1 vacío o inflado, en silencio). Preferencia, de mayor
// a menor: (1) header que nombra el mes en curso Y tiene datos → (2) nombra el mes en
// curso → (3) la más a la derecha con datos → (4) la más a la derecha. Budget = la
// primera "… BDG"/"Budget" a la derecha del real (orden del layout conocido), o si no
// hay, a la izquierda. Devuelve -1 si no encuentra (→ el KR queda sin dato, se ve "—").
function findAgenciasCols_(block) {
  var header = block[0] || [];
  var reReal = /real\s*$/i, reBud = /(bdg|budget)\s*$/i;
  // Los headers del sheet nombran el mes en INGLÉS ("September Real"…). Se arma el
  // nombre a mano (no con formatDate 'MMMM', que sale en el locale del script y podría
  // dar "septiembre" y no matchear nunca → caería siempre al fallback por posición).
  var EN_MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
  var monthNow = EN_MONTHS[new Date().getMonth()];

  function colHasData(i) {
    for (var r = 1; r < block.length; r++) {
      var v = block[r][i];
      if (v !== '' && v !== null && !isNaN(Number(v))) return true;
    }
    return false;
  }
  var cands = [];
  for (var i = 0; i < header.length; i++) {
    var h = String(header[i]).trim();
    if (reReal.test(h)) cands.push({ idx: i, isMonth: h.toLowerCase().indexOf(monthNow) >= 0, hasData: colHasData(i) });
  }
  function pick(pred) { for (var k = cands.length - 1; k >= 0; k--) if (pred(cands[k])) return cands[k].idx; return -1; }
  var reales = pick(function(c){ return c.isMonth && c.hasData; });
  if (reales < 0) reales = pick(function(c){ return c.isMonth; });
  if (reales < 0) reales = pick(function(c){ return c.hasData; });
  if (reales < 0) reales = pick(function(c){ return true; });

  var budget = -1;
  if (reales >= 0) {
    for (var j = reales + 1; j < header.length; j++) { if (reBud.test(String(header[j]).trim())) { budget = j; break; } }
    if (budget < 0) for (var m = reales - 1; m >= 0; m--) { if (reBud.test(String(header[m]).trim())) { budget = m; break; } }
  }
  return { reales: reales, budget: budget };
}

// Ancho de lectura del bloque de Agencias (desde col D) = hasta la última columna con
// contenido de la hoja. Sin cap fijo: el sheet suma una columna por mes, así que topear
// en un ancho fijo dejaría afuera el mes vigente con el tiempo (auditoría 2026-09-28).
function agenciasBlockWidth_(sheet) {
  return Math.max(1, sheet.getLastColumn() - 3);
}

// Budget/target de Agencias por país desde "Slide 1 KR Agencias": col D = país
// (mismo bloque que reales), budget del mes = columna "<Mes> BDG" localizada por
// header (ver findAgenciasCols_). Reemplaza el parche hardcodeado del frontend
// (_KR1_BUD_PATCH / _KR1_TOTAL_BUD): la fila 'Total' → 'TOTAL' trae el total
// autoritativo del sheet (los subtotales por país se solapan —'Peru' vs
// 'PE + EC + UY + PY'— y sumarlos duplicaría).
function getBudgetAgencias_() {
  var ss    = SpreadsheetApp.openById(BUDGET_SHEET_ID);
  var sheet = ss.getSheetByName(BUDGET_SHEET_NAME);
  var last  = sheet.getLastRow();
  if (last < 9) return {};
  // Fila 8 = encabezado, filas 9+ = datos. Se lee D..última col con contenido para
  // ubicar la columna por header. Corte en la primera fila con col D vacía (fin del bloque).
  var nRows = Math.min(last - 8, 20);
  var block = sheet.getRange(8, 4, nRows + 1, agenciasBlockWidth_(sheet)).getValues();
  var col   = findAgenciasCols_(block).budget;
  var budget = {};
  if (col < 0) return budget;                      // sin columna "… BDG" → KR sin budget (se ve "—")
  for (var r = 1; r < block.length; r++) {
    var rawName = String(block[r][0]).trim();      // col D
    if (rawName === '') break;                     // fin del bloque de agencias
    var label = BUDGET_COUNTRY_MAP[rawName];
    if (!label) continue;
    var v = block[r][col];
    if (v === '' || v === null) continue;          // país sin dato ese mes → se omite
    var num = Number(v);
    if (!isNaN(num)) budget[label] = num;
  }
  return budget;
}

// Agencias REALES por país desde "Slide 1 KR Agencias": col D = país
// (EC+UY+PY agrupado, igual que el slide), reales del mes = columna "<Mes> Real"
// localizada por header (ver findAgenciasCols_). El parche hardcodeado del frontend
// (_KR1_ACT_PATCH / _KR1_TOTAL_ACT) ya no existe: si esto devuelve {}, el KR1 del
// resumen muestra actual 0 (dashboard.html:5102 / tracker.html). Reutiliza
// BUDGET_COUNTRY_MAP: las filas que no están en el mapa ('PE + EC + UY + PY',
// 'Ecuador', 'Uruguay', 'Paraguay') se saltean solas.
function getRealesAgencias_() {
  var ss    = SpreadsheetApp.openById(BUDGET_SHEET_ID);
  var sheet = ss.getSheetByName(BUDGET_SHEET_NAME);
  var last  = sheet.getLastRow();
  if (last < 9) return {};
  // Fila 8 = encabezado, filas 9+ = datos. Ancho al último col con contenido + corte
  // en la primera fila con col D vacía, para no barrer el resto de la hoja ni tomar
  // otra tabla con países.
  var nRows = Math.min(last - 8, 20);
  var block = sheet.getRange(8, 4, nRows + 1, agenciasBlockWidth_(sheet)).getValues();
  var col   = findAgenciasCols_(block).reales;
  var out = {};
  if (col < 0) return out;                          // sin columna "… Real" → KR1 sin reales (actual 0)
  for (var r = 1; r < block.length; r++) {
    var rawName = String(block[r][0]).trim();      // col D
    if (rawName === '') break;                      // fin del bloque de agencias
    var label = BUDGET_COUNTRY_MAP[rawName];
    if (!label) continue;
    var q = block[r][col];
    if (q === '' || q === null) continue;           // país sin dato ese mes → se omite
    var num = Number(q);
    if (!isNaN(num)) out[label] = num;
  }
  return out;
}

// Normaliza una celda de Air NR a número. La caja puede traer el valor como número
// crudo (1.22 = millones, o 1220000 = dólares) o como TEXTO ya formateado ("$1,22M")
// — auditoría 2026-09-28: las celdas eran texto y Number("$1,22M") daba NaN → el KR
// salía "—". Convención es-AR: coma = decimal, punto = miles; sufijo "M" = millones.
// Devuelve dólares para el texto "M" y el número tal cual (la escala se ajusta luego).
function parseAirNRCell_(v) {
  if (typeof v === 'number') return isNaN(v) ? null : v;   // número crudo
  var s = String(v).trim();
  if (s === '') return null;
  var isMill = /m\s*$/i.test(s);                           // sufijo "M" = millones
  var neg = /^\(.*\)$/.test(s) || s.indexOf('-') >= 0;     // "(...)" o "-" = negativo
  s = s.replace(/[^0-9.,]/g, '');                          // saca $, M, (), signo, espacios
  if (s === '') return null;
  if (s.indexOf(',') >= 0) {                               // coma decimal → puntos son miles
    s = s.replace(/\./g, '').replace(',', '.');
  } else if ((s.match(/\./g) || []).length > 1) {          // varios puntos sin coma → miles
    s = s.replace(/\./g, '');
  }
  var n = parseFloat(s);
  if (isNaN(n)) return null;
  if (neg) n = -Math.abs(n);
  return isMill ? n * 1e6 : n;                             // texto "M" → a dólares
}

// Air Net Revenue desde la caja "Air Net Revenue from Suppliers" de la hoja
// "Slide 1 Evolucion" (P37:S44): P=país, Q=Actuals, R=Budget, S=Cumpl.
//   fila 37 = header · fila 38 = Total · filas 39-44 = países.
// Las celdas vienen como número o como texto "$1,22M" (ver parseAirNRCell_). Para los
// números crudos en millones se detecta la escala una vez (por el máximo del bloque) y
// se devuelve siempre en dólares para que el frontend aplique su toM() habitual.
function getAirNRData() {
  var ss    = SpreadsheetApp.openById(AIR_NR_SHEET_ID);
  var sheet = ss.getSheetByName(AIR_NR_SHEET_NAME);
  if (!sheet) return { actual: 0, budget: 0, byCountry: {} };

  // P37:S44 → getRange(fila 37, col 16 = P, 8 filas, 4 cols)
  var data = sheet.getRange(37, 16, 8, 4).getValues();

  var rows = [];
  for (var r = 1; r < data.length; r++) {          // saltea el header (r=0)
    var pais = String(data[r][0]).trim();          // col P
    if (pais === '') continue;
    rows.push({ pais: pais, act: parseAirNRCell_(data[r][1]), bud: parseAirNRCell_(data[r][2]) });
  }

  // Escala: si el mayor valor absoluto del bloque es chico, está en millones
  // (número crudo tipo 1.22). El texto "$1,22M" ya salió en dólares de parseAirNRCell_.
  var maxAbs = 0;
  rows.forEach(function(x) { maxAbs = Math.max(maxAbs, Math.abs(x.act || 0), Math.abs(x.bud || 0)); });
  var factor = (maxAbs > 0 && maxAbs < 1000) ? 1e6 : 1;

  var actual = 0, budget = 0, byCountry = {};
  rows.forEach(function(x) {
    var act = (x.act || 0) * factor, bud = (x.bud || 0) * factor;
    if (x.pais.toLowerCase() === 'total') { actual = act; budget = bud; }
    else byCountry[x.pais] = { actual: act, budget: bud };
  });

  // Fallback: si no vino la fila Total, sumamos los países.
  if (!actual && !budget) {
    for (var k in byCountry) { actual += byCountry[k].actual; budget += byCountry[k].budget; }
  }

  return { actual: actual, budget: budget, byCountry: byCountry };
}

function getAgenciasOKR() {
  var folder  = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  var files   = folder.getFilesByName(AGENCIAS_JSON);
  if (!files.hasNext()) throw new Error('Archivo no encontrado: ' + AGENCIAS_JSON);
  var content = files.next().getBlob().getDataAsString('UTF-8');
  var payload = JSON.parse(content);
  // Budget/reales salen del gdoc: si el sheet se renombra/mueve/pierde permiso,
  // degradamos solo esos campos ({}) en vez de tumbar todo el payload de agencias
  // (los actuals vienen del JSON de Drive y deben seguir mostrándose).
  try { payload.budget = getBudgetAgencias_(); } catch (e) { payload.budget = {}; }
  try { payload.reales = getRealesAgencias_(); } catch (e) { payload.reales = {}; }
  // Rango del KR1 (L4W): siempre dinámico = últimos 30 días terminando ayer
  // (día en curso -1). Se sobreescribe acá para no depender del meta —posiblemente
  // viejo— del JSON de Drive, que se genera fuera de este pipeline.
  var tz  = Session.getScriptTimeZone();
  var fin = new Date(); fin.setDate(fin.getDate() - 1);        // ayer
  var ini = new Date(fin); ini.setDate(ini.getDate() - 30);    // 30 días antes de ayer
  payload.meta = payload.meta || {};
  payload.meta.fecha_ini = Utilities.formatDate(ini, tz, 'yyyy-MM-dd');
  payload.meta.fecha_fin = Utilities.formatDate(fin, tz, 'yyyy-MM-dd');
  return payload;
}

// KRs de "KR Global B2B API" (H2 FY27). Desde 2026-09-25 (auditoría, decisión de Diego) salen de
// okr.json — la misma fuente y definición que el OKR del Hub (Dashboard_B2B_WLs/Codigo_OKR.js,
// 6 KRs) — y ya no de un JSON editado a mano en Drive. Redefinidos 2026-10-21 (slide del OKR
// H2, owner JP Martorell). Targets y actuals se cargan en la sheet Input_OKR, salvo NR API
// Hoteles (Budget contable). Forma { meta, krs:[{id,name,weight,unit,inverse,targets,actuals}] }.
//   scale:   divide el valor de okr.json (NR viene en USD → $M).
//   inverse: menos es mejor (Price Competitiveness = % de adversidad).
//   baseline / baseline_label / medicion: rótulos que muestra la card (no entran al score).
var GLOBALES_KRS_DEF = [
  { id:'accelerate_hunting_partners_api', kr:'accelerate hunting partners api',                   name:'Accelerate Hunting # Partners API',                 weight:0.20, unit:'# Partners' },
  { id:'hoteles_directos_latam',          kr:'hoteles directos vendidos destino latam',           name:'Hoteles Directos vendidos destino LATAM',           weight:0.15, unit:'# Hoteles' },
  { id:'pct_hoteles_directos_globales',   kr:'% hoteles directos vendidos destino globales',      name:'% Hoteles Directos vendidos destino Globales',      weight:0.15, unit:'%' },
  // actual: lo calcula el cliente desde el daily (API · Hoteles · todos los países), MTD
  { id:'net_revenues_api_hoteles',        kr:'net revenues api hoteles',                          name:'Net Revenues API Hoteles',                          weight:0.15, unit:'$M', scale:1e6 },
  // 2026-12-01 (Diego): reemplaza a New Onboarded Properties Global & Regional Chains (manual); okr.json trae las filas Globales del KR.
  { id:'new_direct_properties',           kr:'new direct properties',                         name:'New Direct Properties',                         weight:0.15, unit:'# Hoteles' },
  { id:'price_competitiveness_ex_latam',  kr:'price competitiveness ex-latam (destino gl)',       name:'Price Competitiveness ex-Latam (Destino GL)',       weight:0.20, unit:'%', inverse:true,
    baseline:50, baseline_label:"Ago'26", medicion:'Medición a mes cerrado' }
];
// Vista por GB de "% Hoteles Directos vendidos destino Globales" (okr_builder.py, 2026-11-04): fila extra de okr.json, sin target.
var GLOBALES_GB_KR_LC = 'gb · % hoteles directos vendidos destino globales';
var GLOBALES_MESES = ['2026-10','2026-11','2026-12','2027-01','2027-02','2027-03'];
var GLOBALES_MESES_LABEL = ["Oct'26","Nov'26","Dic'26","Ene'27","Feb'27","Mar'27"];

// KR Global B2B API — set NUEVO en propuesta (slide "B2B PoS Global API Hotels · Become a Global Bedbank", owner JP Martorell,
// 2026-11-25, pedido de antonella.difranco). Convive con el vigente (GLOBALES_KRS_DEF) detrás de un switch "Vigentes | Nuevos" en
// cada vista hasta que confirmen qué set queda; el vigente no se toca. Los targets son los de la slide (en el código, no en Input_OKR).
// Actuals: actual_fuente = fuente propia (globalesNuevosFuentes_: Grow ← partners API, New Direct Properties ← altas de Sourcing,
// OC ← OKR_H2_FY27.json, Price Competitiveness ← Metabase 180311, que conserva el id del vigente para la escala no lineal de pcRatio_);
// Sales Density ← raw.b2b_kpi_sales_density; actual_de = PROVISORIO, el actual del KR vigente equivalente (hoy ninguno).
//   end_game: target "End Game" de la slide (texto, no entra al score) · tag: rótulo de la slide (Scope + Ambition, New KR...).
var GLOBALES_NUEVOS_META = { titulo: 'KR Global B2B API · B2B PoS Global API Hotels', objetivo: 'Become a Global Bedbank',
                             owner: 'Juan Pablo Martorell' };
var GLOBALES_KRS_NUEVOS_DEF = [
  // actual_fuente 'partners_hoteles_global': partners_api_snapshots.json (partners_api_sync.py, campo hoteles_global): mes congelado =
  // su valor; mes sin congelar = últimos 30 días (como el KR vigente). Sep-26 da 130 con la cartera (la slide dice 139, ver el .py).
  { id:'grow_api_global_clients', name:'Grow +44% API Global Clients Portfolio', calc:'Buyer Agencies Hoteles API PoS Global',
    weight:0.20, unit:'# Partners', owner:'Paola Peñarete', tag:'Scope + Ambition', baseline:139, baseline_label:"Sep'26", end_game:'500',
    targets:{ '2026-10':150, '2026-11':160, '2026-12':170, '2027-01':180, '2027-02':190, '2027-03':200 },
    actual_fuente:'partners_hoteles_global', medicion:'Mes en curso: últimos 30 días' },
  // actual_fuente 'altas_directas': altas_directas_okr.json (altas_directas_sync.py = Metabase 180230, tabla _kr de Sourcing: altas nuevas + altas viejas vigentes por semana, cadenas NO
  // Latam): mes cerrado = última semana completa del mes; mes en curso = última semana del mes (RR). Oct-26 = semana 44.
  { id:'new_direct_properties', name:'New Direct Properties', calc:'Altas de cadenas NO Latam, nuevas + viejas (Metabase 180230)',
    weight:0.20, unit:'# Hoteles', owner:'Ivan Lovisolo', tag:'Ambition', baseline:1200, baseline_label:"Sep'26", end_game:'100.000',
    targets:{ '2026-10':1650, '2026-11':2800, '2026-12':3700, '2027-01':4900, '2027-02':6100, '2027-03':8500 },
    actual_fuente:'altas_directas', medicion:'Mes cerrado: última semana completa · mes en curso: última semana' },
  // actual_fuente 'price_comp_mensual': price_comp_globales_okr.json (price_comp_mensual_sync.py = pregunta Metabase 180311 sobre la
  // card 178823): % de adversidad del mes; mes terminado = cierre, mes en curso = RR. Oct-26 51,8%, nov-26 51,1% (validado 2026-11-25).
  // Conserva el id del KR vigente para que le aplique la escala no lineal de pcRatio_ (mismos targets).
  { id:'price_competitiveness_ex_latam', name:'Price Competitiveness Destino Globales',
    calc:'Adversidad Hoteles Directos Farm Destino GL ponderado por POS (Metabase 180311)',
    weight:0.20, unit:'%', inverse:true, owner:'Ivan Lovisolo', baseline:53, baseline_label:"Sep'26", end_game:'20%',
    medicion:'Mes cerrado: cierre · mes en curso: RR',
    targets:{ '2026-10':52.2, '2026-11':50.1, '2026-12':46.7, '2027-01':42.8, '2027-02':40.2, '2027-03':39.2 },
    actual_fuente:'price_comp_mensual' },
  { id:'sales_density_top100', name:'Sales Density on Top 100 Hotels', calc:'% Selling Top 50 PoS Global Clients x Top 100 Hotels',
    weight:0.20, unit:'%', owner:'Jordan', tag:'New KR', baseline:15, baseline_label:"Sep'26 (742 / 5.000)", end_game:'TBD',
    targets:{ '2026-10':16, '2026-11':17, '2026-12':18, '2027-01':18.5, '2027-02':19.5, '2027-03':20 },
    // actual_fuente 'sales_density': sales_density_okr.json (sales_density_sync.py, raw.b2b_kpi_sales_density mensual): mes terminado =
    // cierre; mes en curso = MTD proyectado al mes (duplas MTD x días del mes / días con dato, Diego 2026-11-25).
    // Desde 2026-12-23 la tabla es semanal: cada mes toma el sd_pct de su última semana (mes en curso = última semana disponible).
    actual_fuente:'sales_density', medicion:'Cada mes: valor de su última semana (mes en curso: la última disponible)' },
  // "Solo globales; OC - costos atribuibles = solo OC por ahora" (2026-11-25, definido por antonella.difranco): canal API (MAY), país
  // Others Countries, de OKR_H2_FY27.json. Se toma IGUAL que las secciones contables: mes con cierre contable = el OC del cierre (Estado
  // "Actual"); mes sin cierre = el Run Rate (Estado "Proyeccion"). Target = Budget contable de OC API Others Countries (la slide dice TBD
  // por mes). End Game: 50M por todo el H2. Es solo OC: todavía sin los costos atribuibles.
  { id:'oc_costos_atribuibles', name:'Operating Contribution', calc:'OC API · PoS Global, contable',
    weight:0.20, unit:'$M', owner:'Paola Peñarete', tag:'For Discussion', end_game:'50M (todo el H2, solo POS Global)', targets:{},
    actual_fuente:'oc_api_globales', target_fuente:'oc_api_globales',
    medicion:'Mes con cierre: cierre contable · sin cierre: Run Rate · target = Budget contable' }
];
var OKR_H2_FY27_FILE_ID = '1lsMF9_d1t55boO8Wr8vziMsFT9LQioov';   // OKR_H2_FY27.json (mismo id que OKR_H2_FILE_ID del Hub)
var ALTAS_DIRECTAS_FILE = 'altas_directas_okr.json';   // altas_directas_sync.py (carpeta de los JSON del Daily)
var PRICE_COMP_FILE = 'price_comp_globales_okr.json';   // price_comp_mensual_sync.py (carpeta de los JSON del Daily)
var SALES_DENSITY_FILE = 'sales_density_okr.json';   // sales_density_sync.py (carpeta de los JSON del Daily)

// Series mensuales de las fuentes del set nuevo: { partners_hoteles_global: {act:{ym:v}}, oc_api_globales: {act:{ym:$M}, bud:{ym:$M}} }.
// Cada fuente que no se pueda leer queda vacía (el KR se ve con "—"), sin romper el resto.
function globalesNuevosFuentes_() {
  var out = { partners_hoteles_global: { act: {}, bud: {} }, oc_api_globales: { act: {}, bud: {} }, altas_directas: { act: {}, bud: {} }, price_comp_mensual: { act: {}, bud: {} }, sales_density: { act: {}, bud: {} }, ts: [] };
  try {
    var cf = _driveFile_(PRICE_COMP_FILE), cm = JSON.parse(cf.getBlob().getDataAsString()).meses || {};
    out.ts.push(cf.getLastUpdated().getTime());
    Object.keys(cm).forEach(function(ym) { if (typeof cm[ym].pct === 'number') out.price_comp_mensual.act[ym] = cm[ym].pct; });
  } catch (e) { Logger.log('globalesNuevosFuentes_: price comp mensual ' + e.message); }
  try {
    var sf = _driveFile_(SALES_DENSITY_FILE), sm = JSON.parse(sf.getBlob().getDataAsString()).meses || {};
    out.ts.push(sf.getLastUpdated().getTime());
    Object.keys(sm).forEach(function(ym) { if (typeof sm[ym].pct === 'number') out.sales_density.act[ym] = sm[ym].pct; });
  } catch (e) { Logger.log('globalesNuevosFuentes_: sales density ' + e.message); }
  try {
    var af = _driveFile_(ALTAS_DIRECTAS_FILE), aj = JSON.parse(af.getBlob().getDataAsString()), am = aj.meses || {};
    out.ts.push(af.getLastUpdated().getTime());
    Object.keys(am).forEach(function(ym) { if (typeof am[ym].valor === 'number') out.altas_directas.act[ym] = am[ym].valor; });
  } catch (e) { Logger.log('globalesNuevosFuentes_: altas directas ' + e.message); }
  try {
    var pf = _driveFile_(PARTNERS_API_FILE), pj = JSON.parse(pf.getBlob().getDataAsString());
    out.ts.push(pf.getLastUpdated().getTime());
    var act = out.partners_hoteles_global.act, meses = pj.meses || {};
    Object.keys(meses).forEach(function(ym) { if (typeof meses[ym].hoteles_global === 'number') act[ym] = meses[ym].hoteles_global; });
    var r = pj.rolling30;
    if (r && typeof r.hoteles_global === 'number' && r.hasta && act[r.hasta.substring(0, 7)] === undefined) act[r.hasta.substring(0, 7)] = r.hoteles_global;
    // Go-lives (golive_sync.py, 2026-12-21): agencias en go-live que todavía no compraron, por mes. La card las suma al real aparte.
    // Solo cantidades: los nombres de los partners (detalle) no viajan al navegador sin contraseña, igual que "Partners por país".
    if (pj.golive && pj.golive.meses) {
      var gm = {};
      Object.keys(pj.golive.meses).forEach(function(ym) {
        var x = pj.golive.meses[ym];
        gm[ym] = { go_lives: x.go_lives, proyectados: x.proyectados, ya_live: x.ya_live, live_factura: x.live_factura,
                   excluidos: x.excluidos, mes_en_curso: !!x.mes_en_curso };
      });
      out.partners_hoteles_global.golive = { meses: gm, actualizado: pj.golive.actualizado || null, leido_at: pj.golive.leido_at || null };
    }
  } catch (e) { Logger.log('globalesNuevosFuentes_: partners ' + e.message); }
  try {
    var hf = DriveApp.getFileById(OKR_H2_FY27_FILE_ID), hj = JSON.parse(hf.getBlob().getDataAsString());
    out.ts.push(hf.getLastUpdated().getTime());
    var c = hj.cols, iP = c.indexOf('Periodo'), iE = c.indexOf('Escenario'), iPa = c.indexOf('Pais'), iK = c.indexOf('KR'), iV = c.indexOf('Valor'),
        iL = c.indexOf('LoB');
    (hj.rows || []).forEach(function(row) {
      if (String(row[iK]).trim().toLowerCase() !== 'operating contribution api') return;
      if (iL >= 0 && String(row[iL]).trim().toLowerCase() !== 'b2b') return;   // mismo filtro que el Hub (globalesNuevosRows_)
      var pa = String(row[iPa]).trim().toLowerCase();
      if (pa !== 'others countries' && pa !== 'other countries') return;
      var ym = String(row[iP]).substring(0, 7), esc = String(row[iE]).toLowerCase().indexOf('budget') >= 0 ? 'bud' : 'act';   // act = cierre contable (Actual) o Run Rate (Proyeccion), como en el contable
      var s = out.oc_api_globales[esc];
      s[ym] = (s[ym] || 0) + (Number(row[iV]) || 0) / 1e6;
    });
  } catch (e) { Logger.log('globalesNuevosFuentes_: OKR_H2_FY27 ' + e.message); }
  return out;
}

// Arma el set nuevo con la misma forma que los krs vigentes ({id,name,weight,unit,inverse,targets,actuals,...}). vigentes = krs ya
// armados del set vigente (para los actual_de). Sin actual_de, actuals = {} (todos null): el KR se ve con target y "—".
function buildGlobalesNuevos_(vigentes, fuentes) {
  var byId = {};
  (vigentes || []).forEach(function(k) { byId[k.id] = k; });
  fuentes = fuentes || {};
  return GLOBALES_KRS_NUEVOS_DEF.map(function(d) {
    var targets = {}, actuals = {}, src = d.actual_de ? byId[d.actual_de] : null;
    var fa = d.actual_fuente ? (fuentes[d.actual_fuente] || {}).act || {} : null;
    var ft = d.target_fuente ? (fuentes[d.target_fuente] || {}).bud || {} : null;
    GLOBALES_MESES.forEach(function(ym) {
      targets[ym] = (d.targets && typeof d.targets[ym] === 'number') ? d.targets[ym]
                  : (ft && typeof ft[ym] === 'number') ? ft[ym] : null;
      actuals[ym] = fa ? (typeof fa[ym] === 'number' ? fa[ym] : null)
                  : (src && src.actuals && src.actuals[ym] != null) ? src.actuals[ym] : null;
    });
    return { id: d.id, name: d.name, weight: d.weight, unit: d.unit, critical_ttpp: false, inverse: !!d.inverse,
             targets: targets, actuals: actuals, actuals_gb: null, baseline: d.baseline, baseline_label: d.baseline_label,
             medicion: d.medicion, calc: d.calc, owner: d.owner, tag: d.tag || null, end_game: d.end_game || null,
             placeholder: true, actual_provisorio: src ? src.name : null, con_fuente: !!d.actual_fuente,
             golive: (d.actual_fuente && (fuentes[d.actual_fuente] || {}).golive) || null };
  });
}

function getGlobalesKRTargets() {
  var file = DriveApp.getFileById(OKR_JSON_FILE_ID);
  var cache = CacheService.getScriptCache();
  // v7: el set nuevo lee además partners_api_snapshots.json y OKR_H2_FY27.json → su lastUpdated entra en la clave
  var tsN = [];
  try { tsN.push(_driveFile_(PARTNERS_API_FILE).getLastUpdated().getTime()); } catch (e) {}
  try { tsN.push(DriveApp.getFileById(OKR_H2_FY27_FILE_ID).getLastUpdated().getTime()); } catch (e) {}
  try { tsN.push(_driveFile_(ALTAS_DIRECTAS_FILE).getLastUpdated().getTime()); } catch (e) {}
  try { tsN.push(_driveFile_(PRICE_COMP_FILE).getLastUpdated().getTime()); } catch (e) {}
  try { tsN.push(_driveFile_(SALES_DENSITY_FILE).getLastUpdated().getTime()); } catch (e) {}
  var key = 'globales_okr_v9_' + file.getLastUpdated().getTime() + '_' + tsN.join('_');
  var hit = cache.get(key);
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var j = JSON.parse(file.getBlob().getDataAsString());
  var c = j.cols, iP = c.indexOf('Periodo'), iE = c.indexOf('Escenario'), iL = c.indexOf('LoB'),
      iK = c.indexOf('KR'), iV = c.indexOf('Valor');
  // alias de grafía que puede traer un okr.json viejo
  var ALIAS = { 'hoteles directo vendidos destino latam': 'hoteles directos vendidos destino latam',
                'accelerate hunting # partners api':      'accelerate hunting partners api' };
  var vals = {};   // kr → { bud:{ym:v}, act:{ym:v} }
  (j.rows || []).forEach(function(r) {
    if (String(r[iL]).trim().toLowerCase() !== 'globales') return;
    var kr = String(r[iK]).trim().toLowerCase(); kr = ALIAS[kr] || kr;
    var esc = String(r[iE]).toLowerCase().indexOf('budget') >= 0 ? 'bud' : 'act';
    var ym = String(r[iP]).substring(0, 7);
    vals[kr] = vals[kr] || { bud: {}, act: {} };
    vals[kr][esc][ym] = (vals[kr][esc][ym] || 0) + (Number(r[iV]) || 0);
  });
  var krs = GLOBALES_KRS_DEF.map(function(d) {
    var v = d.kr ? (vals[d.kr] || { bud: {}, act: {} }) : { bud: {}, act: {} };
    var targets = {}, actuals = {}, sc = d.scale || 1;
    GLOBALES_MESES.forEach(function(ym) {
      targets[ym] = (v.bud[ym] !== undefined) ? v.bud[ym] / sc : null;
      actuals[ym] = (v.act[ym] !== undefined) ? v.act[ym] / sc : null;
    });
    // el actual de NR lo calcula el cliente desde el daily (MTD); el del okr.json es mensual contable
    if (d.id === 'net_revenues_api_hoteles') actuals = {};
    // vista por GB (solo este KR): mismo mes, mismo target; sin dato queda null
    var actualsGb = null;
    if (d.id === 'pct_hoteles_directos_globales') {
      actualsGb = {};
      var vg = vals[GLOBALES_GB_KR_LC] || { act: {} };
      GLOBALES_MESES.forEach(function(ym) { actualsGb[ym] = (vg.act[ym] !== undefined) ? vg.act[ym] : null; });
    }
    return { id: d.id, name: d.name, weight: d.weight, unit: d.unit, critical_ttpp: false,
             inverse: !!d.inverse, targets: targets, actuals: actuals, actuals_gb: actualsGb,
             baseline: d.baseline, baseline_label: d.baseline_label, medicion: d.medicion };
  });
  var payload = {
    meta: { titulo: 'KR Global B2B API — OKR H2 FY27', periodo: 'H2-FY27', meses: GLOBALES_MESES,
            meses_label: GLOBALES_MESES_LABEL, actualizado: file.getLastUpdated().toISOString().substring(0, 10),
            nota: 'Fuente: okr.json (sheet Input_OKR + contable), misma que el OKR del Hub.' },
    krs: krs,
    // Set nuevo en propuesta (switch "Vigentes | Nuevos" de cada vista). Misma forma que el payload vigente.
    nuevos: {
      meta: { titulo: GLOBALES_NUEVOS_META.titulo, objetivo: GLOBALES_NUEVOS_META.objetivo, owner: GLOBALES_NUEVOS_META.owner,
              periodo: 'H2-FY27', meses: GLOBALES_MESES, meses_label: GLOBALES_MESES_LABEL,
              actualizado: file.getLastUpdated().toISOString().substring(0, 10), placeholder: true,
              nota: 'Set oficial desde 2026-11-25. Fuentes: Grow API Global Clients (partners API), New Direct Properties (altas de Sourcing), Price Competitiveness (Metabase 180311), Sales Density (raw.b2b_kpi_sales_density) y OC (contable, solo Globales).' },
      krs: buildGlobalesNuevos_(krs, globalesNuevosFuentes_())
    }
  };
  try { cache.put(key, JSON.stringify(payload), 21600); } catch (e) {}
  return payload;
}

// KR "Accelerate Hunting # Partners API": tabla "Partners por país" del Tracker (2026-11-20, pedido de antonella.difranco).
// Lee partners_api_snapshots.json (Daily_Dashboard/partners_api_sync.py: meses congelados + últimos 30 días, con el detalle
// partner x país desde 2026-11-20; los meses congelados antes no lo traen y no se recalculan). El detalle solo sale si la
// contraseña es correcta: se compara el SHA-256 acá en el servidor (no viaja al navegador sin la clave).
var PARTNERS_API_FILE = 'partners_api_snapshots.json';
var PARTNERS_API_PWD_SHA256 = 'e63601bbc6fdd78577d09ed334fdcc28e169f86b46a7ab06199487859f00a174';
function sha256Hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function(b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}
function getPartnersApiDetail(pwd) {
  if (sha256Hex_(pwd || '') !== PARTNERS_API_PWD_SHA256) return { ok: false, error: 'Contraseña incorrecta' };
  var j = JSON.parse(_driveFile_(PARTNERS_API_FILE).getBlob().getDataAsString());
  function pick(r, label) {
    if (!r) return null;
    return { label: label, total: r.total, por_pais: r.por_pais || {}, detalle_cols: r.detalle_cols || null,
             detalle: r.detalle || null, desde: r.desde || null, hasta: r.hasta || null,
             congelado_el: r.congelado_el || null, sin_diccionario: r.sin_diccionario || [],
             sin_cartera: r.sin_cartera || null, agrupacion: r.agrupacion || 'diccionario',
             // KR nuevo Grow +44% API Global Clients Portfolio (2026-12-11): clientes con nombre detrás de hoteles_global.
             hoteles_global: (typeof r.hoteles_global === 'number') ? r.hoteles_global : null,
             detalle_hg_cols: r.detalle_hg_cols || null, detalle_hg: r.detalle_hg || null,
             detalle_hg_n: (typeof r.detalle_hg_n === 'number') ? r.detalle_hg_n : null,
             detalle_hg_calculado_el: r.detalle_hg_calculado_el || null };
  }
  var meses = j.meses || {}, out = [];
  if (j.rolling30) out.push(pick(j.rolling30, 'Últimos 30 días'));
  Object.keys(meses).sort().reverse().forEach(function(ym) { out.push(pick(meses[ym], ym)); });
  return { ok: true, generated_at: (j.meta && j.meta.generated_at) || null, periodos: out };
}

// ============================================================
// Flow Semanal — "Enviar a Google Slides"
// Mismo patrón que Dashboard_B2B_WLs (Slides cierre de mes): el cliente captura
// cada .flow-slide TAL CUAL se ve con html2canvas y acá solo se insertan esas
// imágenes, una por slide — no se reconstruye nada con la API nativa de Slides
// (SlidesApp no hereda CSS).
// ============================================================

// Nombre SIN "_" final a propósito: google.script.run no invoca funciones que
// terminen (ni empiecen) con guión bajo — el editor las trata como privadas.
// payload = { title, slideImages: [{img:'data:image/png|jpeg;base64,...', w, h} | null, ...] }
function buildFlowSlidesDeck(payload) {
  payload = payload || {};
  var images = payload.slideImages || [];
  var pres = SlidesApp.create((payload.title || 'Flow Semanal') + ' — ' + new Date().toISOString().slice(0, 16).replace('T', ' '));
  var w = pres.getPageWidth(), h = pres.getPageHeight();
  var defaultSlide = pres.getSlides()[0];
  var margin = 20;

  images.forEach(function(entry) {
    var slide = pres.appendSlide(SlidesApp.PredefinedLayout.BLANK);
    if (!entry || !entry.img) {
      slide.insertTextBox('No se pudo capturar esta slide (revisar consola del navegador).', 40, h/2 - 12, w - 80, 24)
           .getText().getTextStyle().setFontSize(14).setForegroundColor('#C0392B');
      return;
    }
    var mime = (String(entry.img).match(/^data:(image\/\w+);base64,/) || [])[1] || 'image/png';
    var b64  = String(entry.img).replace(/^data:image\/\w+;base64,/, '');
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, 'slide');
    var availW = w - margin*2, availH = h - margin*2;
    var ratio  = entry.w && entry.h ? entry.w/entry.h : (availW/availH);
    var imgW = availW, imgH = imgW/ratio;
    if (imgH > availH) { imgH = availH; imgW = imgH*ratio; }
    var left = (w - imgW)/2, top = (h - imgH)/2;
    slide.insertImage(blob, left, top, imgW, imgH);
  });

  if (images.length > 0) defaultSlide.remove(); // el default requiere >=1 slide ya insertada

  return { url: pres.getUrl(), id: pres.getId() };
}

// ============================================================
// Daily Tracker B2B — "Enviar a Google Slides"
// SIEMPRE pisa esta presentación fija: se borran las slides que había y se
// reemplazan con las nuevas (una imagen 16:9 por slide). Mismo patrón de
// captura que buildFlowSlidesDeck, pero sobre un deck existente (openById).
// payload = { slides: [{img:'data:image/png;base64,...', w, h} | null, ...] }
// ============================================================
var TRACKER_SLIDES_PRESENTATION_ID = '1z58vE6Yo9N1edKUKuZoWVYj5X43gs9t3VaHCAkwrOTU';

function exportToGoogleSlides(payload) {
  return replaceDeckSlides_(TRACKER_SLIDES_PRESENTATION_ID, (payload || {}).slides || []);
}

// Weekly B2B-MAY (flow del Tracker, 2026-11-04): SIEMPRE pisa esta otra presentación fija con las 14 slides del deck (portada, separadores y
// contenido, cada una como imagen 16:9). Las arma el navegador (public/daily-tracker-weekly.js) y llegan por doPost desde el servidor de Ownia.
var WEEKLY_SLIDES_PRESENTATION_ID = '1F_eCMgsSX3jraII23u5jR0lxbfLZG8OHGcfG5OH-91k';

function exportWeeklyToGoogleSlides(payload) {
  if (/^REEMPLAZAR/.test(WEEKLY_SLIDES_PRESENTATION_ID)) throw new Error('Falta configurar WEEKLY_SLIDES_PRESENTATION_ID en Codigo.js del Daily.');
  return replaceDeckSlides_(WEEKLY_SLIDES_PRESENTATION_ID, (payload || {}).slides || []);
}

// Borra las slides de la presentación `presId` y pone las nuevas (una imagen por slide). Compartido por el Tracker y el Weekly.
function replaceDeckSlides_(presId, slides) {
  if (!slides.length) throw new Error('No se recibió ninguna slide para exportar.');

  // El deck es FIJO y compartido: serializar para que dos exports simultáneas
  // no se pisen a mitad de borrado.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw new Error('Hay otra exportación en curso sobre la misma presentación. Reintentá en unos segundos.');
  }

  try {
    var pres = SlidesApp.openById(presId);
    var w = pres.getPageWidth(), h = pres.getPageHeight();

    // Insertar las nuevas ANTES de borrar las viejas (el deck nunca queda vacío)
    var existing = pres.getSlides();

    // El webapp corre como USER_DEPLOYING: quien hizo el último clasp deploy (lo
    // cambia auto_update_reales.ps1 todos los días). Si esa cuenta no es editora
    // del deck fijo, SlidesApp tira un "Acción no permitida" sin contexto —
    // probamos escribir una vez acá para devolver un error accionable.
    var probe;
    try {
      probe = pres.appendSlide(SlidesApp.PredefinedLayout.BLANK);
    } catch (e) {
      var who = '';
      try { who = Session.getEffectiveUser().getEmail(); } catch (_) {}
      throw new Error('La cuenta que ejecuta el webapp (' + (who || 'quien hizo el último deploy') +
        ') no tiene permiso de EDICIÓN sobre la presentación fija ' + presId +
        '. Compartila como Editor con esa cuenta (detalle: ' + (e && e.message ? e.message : e) + ').');
    }
    probe.remove();

    slides.forEach(function(entry) {
      var slide = pres.appendSlide(SlidesApp.PredefinedLayout.BLANK);
      if (!entry || !entry.img) {
        slide.insertTextBox('No se pudo capturar esta slide (revisar consola del navegador).',
                            40, h/2 - 12, w - 80, 24)
             .getText().getTextStyle().setFontSize(14).setForegroundColor('#C0392B');
        return;
      }
      var mime = (String(entry.img).match(/^data:(image\/\w+);base64,/) || [])[1] || 'image/png';
      var b64  = String(entry.img).replace(/^data:image\/\w+;base64,/, '');
      var blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, 'slide');
      var ratio = entry.w && entry.h ? entry.w/entry.h : (w/h);
      var imgW = w, imgH = imgW/ratio;
      if (imgH > h) { imgH = h; imgW = imgH*ratio; }
      slide.insertImage(blob, (w - imgW)/2, (h - imgH)/2, imgW, imgH);
    });

    for (var j = 0; j < existing.length; j++) existing[j].remove();

    var url = pres.getUrl();
    pres.saveAndClose();
    return { ok: true, count: slides.length, url: url };
  } finally {
    lock.releaseLock();
  }
}

// Función sin "_" final (ver nota arriba): correrla UNA VEZ desde el editor de Apps
// Script (▶ Run, no desde el webapp) para disparar la pantalla de autorización real
// del scope "presentations" — cada proyecto de Apps Script autoriza sus scopes por
// separado, así que esto es necesario acá aunque ya se haya autorizado en otro
// proyecto (ej. Dashboard_B2B_WLs). Después se puede borrar la presentación de
// prueba que crea en Drive.
function autorizarGoogleSlides() {
  var pres = SlidesApp.create('TEST autorización Slides — borrar');
  Logger.log('OK, autorizado. Presentación de prueba: ' + pres.getUrl());
}


// ============================================================
// KRs manuales B2B2C para "B2B2C — Status KRs" (Flow Semanal)
// ============================================================
// Sign New Partnership (H1), Deploy New Partnership y Unique Buyers (H2): target y actual
// mensuales cargados a mano en la sheet Input_OKR. Se leen del okr.json que arma
// Inputs_Planning_PnL/okr_builder.py (misma fuente que el OKR del Hub). La webapp corre
// como USER_DEPLOYING, así que tiene acceso al archivo aunque esté en otra carpeta.
var OKR_JSON_FILE_ID = '1cEidr8aoYgm4S7ugm05Wv-SMnz8GbtUj';
// clave → [LoB, KR] de okr.json. 'recur' (B2B) lo usa el slide "B2B — Status KRs" en H2.
var OKR_MANUAL_KRS = { sign:['b2b2c','sign new partnership'], deploy:['b2b2c','deploy new partnership'],
                       ub:['b2b2c','unique buyers'], recur:['b2b','accelerate recurrence'] };

// Devuelve { updated, data: { sign|deploy|ub: { 'YYYY-MM': { act, bud } } } }
function getOKRManualB2B2C() {
  var file = DriveApp.getFileById(OKR_JSON_FILE_ID);
  var cache = CacheService.getScriptCache();
  var key = 'okr_manual_b2bc_v2_' + file.getLastUpdated().getTime();   // se invalida solo al subir un okr.json nuevo
  var hit = cache.get(key);
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var j = JSON.parse(file.getBlob().getDataAsString());
  var c = j.cols, iP = c.indexOf('Periodo'), iE = c.indexOf('Escenario'), iL = c.indexOf('LoB'),
      iK = c.indexOf('KR'), iV = c.indexOf('Valor');
  var data = {};
  (j.rows || []).forEach(function(r) {
    var lob = String(r[iL]).trim().toLowerCase(), kr = String(r[iK]).trim().toLowerCase(), k = null;
    Object.keys(OKR_MANUAL_KRS).forEach(function(key) {
      if (OKR_MANUAL_KRS[key][0] === lob && OKR_MANUAL_KRS[key][1] === kr) k = key;
    });
    if (!k) return;
    var ym  = String(r[iP]).substring(0, 7);
    var esc = String(r[iE]).toLowerCase().indexOf('budget') >= 0 ? 'bud' : 'act';
    data[k] = data[k] || {};
    data[k][ym] = data[k][ym] || {};
    data[k][ym][esc] = (data[k][ym][esc] || 0) + (Number(r[iV]) || 0);
  });
  var payload = { updated: file.getLastUpdated().toISOString(), data: data };
  try { cache.put(key, JSON.stringify(payload), 21600); } catch (e) {}
  return payload;
}

// Target de Accelerate Recurrence por país (Status KRs H2 del Tracker). Se lee directo de Input_OKR
// porque okr_builder.py sube a okr.json solo Pais=Total. Escenario Budget, Producto=Total.
// Devuelve { 'YYYY-MM': { <Pais tal cual en la sheet, incl. 'Total'>: valor } }.
var INPUT_OKR_SHEET_ID = '1RVmTXDyyugCUXJ0f6JG_croNxWNLlOLm4eAs8F52u2c';   // "Input dashboard B2B+WLs"
// Cache 1 h, pero solo si trae el mes en curso: un resultado sin ese mes (sheet a medio cargar, lectura vacía)
// quedó pegado una hora el 2026-10-19 y el KR se vio sin target aunque la sheet estaba bien.
// "No Gestionadas" ya no es una fila propia (2026-11-20): su target se reparte entre los países según el
// país de cada agencia no gestionada (Excel "B2B _ Metas H2 '26", hoja "Detalle por país", Tipo = NO
// Gestionadas, por Pais_agrup). Se reparte el valor de la sheet con esos pesos (resto mayor, suma exacta)
// y se suma a la fila del país. Meses sin pesos: se usa el último mes cargado.
var RECUR_NOGEST_PESOS = {
  '2026-10': { 'Brasil': 382, 'Mexico': 8,  'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 },
  '2026-11': { 'Brasil': 380, 'Mexico': 11, 'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 },
  '2026-12': { 'Brasil': 376, 'Mexico': 10, 'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 },
  '2027-01': { 'Brasil': 383, 'Mexico': 11, 'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 },
  '2027-02': { 'Brasil': 378, 'Mexico': 10, 'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 },
  '2027-03': { 'Brasil': 383, 'Mexico': 11, 'Peru': 4, 'Other Countries': 4, 'Argentina': 1, 'Chile': 1 }
};
var RECUR_PAIS_ALIAS = { 'other countries': ['other countries', 'globales'] };
function normRecurPais_(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase(); }
function repartirNoGestionadas_(rp, ym) {
  var ngKey = Object.keys(rp).filter(function(k) { return normRecurPais_(k) === 'no gestionadas'; })[0];
  if (!ngKey) return;
  var total = +rp[ngKey] || 0;
  delete rp[ngKey];
  var meses = Object.keys(RECUR_NOGEST_PESOS).sort(), mes = meses[0];
  meses.forEach(function(m) { if (m <= ym) mes = m; });
  var pesos = RECUR_NOGEST_PESOS[mes], paises = Object.keys(pesos);
  var suma = paises.reduce(function(s, p) { return s + pesos[p]; }, 0);
  if (!total || !suma) return;
  var partes = paises.map(function(p) { var x = total * pesos[p] / suma; return { p: p, n: Math.floor(x), r: x - Math.floor(x) }; });
  var falta = Math.round(total) - partes.reduce(function(s, x) { return s + x.n; }, 0);
  partes.slice().sort(function(a, b) { return b.r - a.r; }).slice(0, Math.max(0, falta)).forEach(function(x) { x.n++; });
  partes.forEach(function(x) {
    var alias = RECUR_PAIS_ALIAS[normRecurPais_(x.p)] || [normRecurPais_(x.p)];
    var k = Object.keys(rp).filter(function(kk) { return alias.indexOf(normRecurPais_(kk)) !== -1; })[0] || x.p;
    rp[k] = (+rp[k] || 0) + x.n;
  });
}
function getRecurTargets() {
  var cache = CacheService.getScriptCache(), key = 'recur_targets_v2';
  var curYM = Utilities.formatDate(new Date(), 'America/Argentina/Buenos_Aires', 'yyyy-MM');
  var hit = cache.get(key);
  if (hit) { try { var c = JSON.parse(hit); if (c[curYM]) return c; } catch (e) {} }
  var vals = SpreadsheetApp.openById(INPUT_OKR_SHEET_ID).getSheetByName('Input_OKR').getDataRange().getValues();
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
    if (p instanceof Date) ym = Utilities.formatDate(p, 'America/Argentina/Buenos_Aires', 'yyyy-MM');
    else { var m = String(p).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (!m) return; ym = m[3] + '-' + ('0' + m[2]).slice(-2); }
    var v = typeof r[iV] === 'number' ? r[iV] : Number(String(r[iV]).replace(/\./g, '').replace(',', '.'));
    if (r[iV] === '' || isNaN(v)) return;
    var pais = String(r[iPa]).trim() || 'Total';
    out[ym] = out[ym] || {};
    out[ym][pais] = v;   // una fila por mes x país (si se repite, queda la última)
  });
  Object.keys(out).forEach(function(ym) { repartirNoGestionadas_(out[ym], ym); });
  if (out[curYM]) { try { cache.put(key, JSON.stringify(out), 3600); } catch (e) {} }
  return out;
}


// KR de partnerships del OKR B2B2C para "OKR Weekly B2B2C" (antes fijo en 5/7, auditoría
// 2026-09-25): H1 FY27 = Sign New Partnership, H2 = Deploy New Partnership. Valor mensual
// (acumulado al mes) cargado en Input_OKR, vía okr.json (getOKRManualB2B2C). Sin dato → null.
function _okrPartnershipsKR_(ym) {
  var h2 = !!ym && ym >= '2026-10';
  var out = { label: h2 ? 'Deploy New Partnership' : 'Sign New Partnerships', actuals: null, budget: null };
  try {
    var d = getOKRManualB2B2C().data[h2 ? 'deploy' : 'sign'];
    var m = d && d[ym];
    if (m) { out.actuals = (m.act !== undefined) ? m.act : null; out.budget = (m.bud !== undefined) ? m.bud : null; }
  } catch (e) { Logger.log('_okrPartnershipsKR_: ' + e.message); }
  return out;
}
