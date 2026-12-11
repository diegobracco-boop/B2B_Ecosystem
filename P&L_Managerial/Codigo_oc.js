// ══════════════════════════════════════════════════════════════
//  OC (Operating Contribution, criterio contable) para la pestaña Detalle — 2026-12-11
// ══════════════════════════════════════════════════════════════
// El gestional no trae OC: sale de los JSON canónicos de P&L Accounting (mismas filas LoB / Canal / Pais / Producto / P&L N1..N5 /
// Fecha / Monto USD), filtrando P&L N5 = 'operating contribution'. Devuelve, para los 3 buckets de getVsAccounting (b2b2c / may /
// min), país × producto × mes (etiqueta 'Abr-26') de cada escenario:
//   bl  = Actuals + Proyección (baseline_actuals+projections.json; Ene–Mar previos al FY: actuals_previos_fy26.json)
//   bg  = Budget (budget.json)            fc = Forecast (forecast.json)           ly = Last Year (actuals_previos_fy26.json)
//   blY = baseline a TC Actuals LY (organic opción B: solo para la fila YoY%); null si no aplica
// ORGANIC: igual que P&L Accounting (Codigo_organic.js / epmOrganicScen_) y que el resto de este módulo (organicConverter_): el
// baseline va a USD × TC Actuals / TC del target (Budget; Forecast también a Budget; Last Year → Actuals LY) y, con Goal Forecast,
// el Forecast de TC Forecast a TC Budget. Budget y LY nominales. El TC se aplica por fila con el país CRUDO (Uruguay / Paraguay
// convierten con su TC aunque el cubo los agrupe en Globales: equivale al data_fxsplit de Accounting). RG usa el TC de Brasil.
var OC_BL_FILE_ID = '1Su36jhCMdNgC6nixxX5TyvtCI4ESG2Tv';   // baseline_actuals+projections.json (CANONICAL_IDS_.bl de P&L Accounting)
var OC_BG_FILE_ID = '1f2JF8pq7gtpxfdkVzbT9wvamn_ny3RBW';   // budget.json (CANONICAL_IDS_.bg)
var OC_FC_FILE_ID = '1crqpRTyH14fqX9XdwBTVaKN5rPbE6O84';   // forecast.json (CANONICAL_IDS_.fc)
var OC_LY_FILE_ID = '1zd5gnMFztKiCSgeY-VmsfVOr0LQ6ftGI';   // actuals_previos_fy26.json (CANONICAL_IDS_.ly)

// Mismo mapa que PAIS_MAP_CT_ de P&L Accounting (país crudo del canónico → etiqueta): lo que no está acá se descarta, como allá.
var OC_PAIS_MAP_ = {
  'argentina':'Argentina', 'brasil':'Brasil', 'chile':'Chile', 'colombia':'Colombia', 'ecuador':'Ecuador', 'mexico':'Mexico',
  'peru':'Peru', 'rg':'RG', 'others countries':'Globales', 'other countries':'Globales', 'globales':'Globales',
  'paraguay':'Globales', 'uruguay':'Globales', 'otros':'Globales'
};
var OC_PROD_LABEL_ = { 'hotels':'Hotels', 'flights':'Flights', 'dest. serv.':'Dest. Serv.', 'packages general':'Packages General',
  'vacation rentals':'Vacation Rentals', 'cars':'Cars', 'insurance':'Insurance', 'corporate':'Corporate', 'buses':'Buses', 'cruises':'Cruises' };

function _ocFileId_(sc) {
  return { bl: OC_BL_FILE_ID, bg: OC_BG_FILE_ID, fc: OC_FC_FILE_ID, ly: OC_LY_FILE_ID }[sc];
}
// Lectura de un canónico y su versión: Ownia las reemplaza por las del consolidador (server/gas-extras/pnl-managerial-oc.js).
function _ocReadCanon_(sc) {
  return JSON.parse(DriveApp.getFileById(_ocFileId_(sc)).getBlob().getDataAsString());
}
function _ocStamp_() {
  var mx = 0;
  ['bl', 'bg', 'fc', 'ly'].forEach(function(sc) {
    try { mx = Math.max(mx, DriveApp.getFileById(_ocFileId_(sc)).getLastUpdated().getTime()); } catch (e) {}
  });
  return mx;
}

// LoB / Canal del canónico → bucket (los 3 de getVsAccounting)
function _ocBucket_(lob, canal) {
  if (lob === 'b2b2c') return 'b2b2c';
  if (lob === 'b2b' && canal === 'may') return 'may';
  if (lob === 'b2b' && canal === 'min') return 'min';
  return null;
}
function _ocProdLabel_(p) {
  var k = String(p || '').trim().toLowerCase();
  if (!k) return 'Sin producto';
  return OC_PROD_LABEL_[k] || k.replace(/(^|\s)\S/g, function(c) { return c.toUpperCase(); });
}
function _ocAdd_(root, bucket, key, pais, prod, mes, v) {
  var b = root[bucket] = root[bucket] || {};
  var o = b[key] = b[key] || {};
  o = o[pais] = o[pais] || {};
  o = o[prod] = o[prod] || {};
  o[mes] = (o[mes] || 0) + v;
}

// Núcleo (sin Drive): `canons` = { bl, bg, fc, ly } con { cols, rows }. `orgTarget`: 'budget' | 'forecast' | 'ly' | ''.
// `conv` / `convY` / `convG`: organicConverter_ ya armados (o null). Separado de getOcDetail para poder probarlo con datos sintéticos.
function _ocCompute_(canons, conv, convY, convG) {
  var out = {};
  var ymLabel = GD_YM_LABEL;                                   // Ene–Mar previos + FY ('2026-04' → 'Abr-26')
  var preSet = {}; PRE_YM_.forEach(function(ym) { preSet[ym] = true; });
  var missingN5 = false;
  var sinMapear = {};   // país crudo (lowercase) → Σ monto USD descartado

  ['bl', 'bg', 'fc', 'ly'].forEach(function(sc) {
    var raw = canons[sc]; if (!raw) return;
    var cols = raw.cols || [], ix = {};
    cols.forEach(function(c, i) { ix[c] = i; });
    if (ix['P&L N5'] === undefined) { missingN5 = true; return; }
    var iL = ix['LoB'], iC = ix['Canal'], iP = ix['Pais'], iPr = ix['Producto'], iN5 = ix['P&L N5'], iF = ix['Fecha'], iM = ix['Monto USD'];
    (raw.rows || []).forEach(function(r) {
      if (String(r[iN5]).trim().toLowerCase() !== 'operating contribution') return;
      var bucket = _ocBucket_(String(r[iL]).trim().toLowerCase(), String(r[iC]).trim().toLowerCase());
      if (!bucket) return;
      var rawPais = _fxNorm_(r[iP]);
      var pais = OC_PAIS_MAP_[String(r[iP]).trim().toLowerCase()];
      var v = Number(r[iM]) || 0; if (!v) return;
      if (!pais) {   // país fuera del mapa: se descarta, pero se cuenta y se loguea (si no, el OC cae sin avisar)
        var pk = String(r[iP]).trim().toLowerCase() || '(vacío)';
        sinMapear[pk] = (sinMapear[pk] || 0) + v;
        return;
      }
      var ym = String(r[iF]).substring(0, 7), prod = _ocProdLabel_(r[iPr]);

      if (sc === 'ly') {
        // Last Year = FY anterior completo, re-etiquetado al mes fiscal de este año (Abr-25 → Abr-26)
        var ymUp = _fxShiftYm_(ym, 1), lblUp = ymLabel[ymUp];
        if (lblUp) _ocAdd_(out, bucket, 'ly', pais, prod, lblUp, v);
        // Ene–Mar previos al FY (FY anterior, ya cerrados): son el "Actuals" de esas columnas
        if (preSet[ym]) {
          _ocAdd_(out, bucket, 'bl', pais, prod, ymLabel[ym], conv ? v * conv.f(rawPais, ym) : v);
          if (convY) _ocAdd_(out, bucket, 'blY', pais, prod, ymLabel[ym], v * convY.f(rawPais, ym));
        }
        return;
      }
      var lbl = ymLabel[ym]; if (!lbl) return;
      if (sc === 'bl') {
        _ocAdd_(out, bucket, 'bl', pais, prod, lbl, conv ? v * conv.f(rawPais, ym) : v);
        if (convY) _ocAdd_(out, bucket, 'blY', pais, prod, lbl, v * convY.f(rawPais, ym));
      } else if (sc === 'fc') {
        _ocAdd_(out, bucket, 'fc', pais, prod, lbl, convG ? v * convG.f(rawPais, ym) : v);   // Goal Forecast organic: TC Forecast → TC Budget
      } else {
        _ocAdd_(out, bucket, 'bg', pais, prod, lbl, v);
      }
    });
  });

  // 2 decimales (el JSON viaja por CacheService y por la red)
  Object.keys(out).forEach(function(b) {
    Object.keys(out[b]).forEach(function(k) {
      var byP = out[b][k];
      Object.keys(byP).forEach(function(p) { Object.keys(byP[p]).forEach(function(pr) {
        var mm = byP[p][pr];
        Object.keys(mm).forEach(function(m) { mm[m] = Math.round(mm[m] * 100) / 100; });
      }); });
    });
  });
  ['b2b2c', 'may', 'min'].forEach(function(b) { out[b] = out[b] || {}; });
  var sm = Object.keys(sinMapear);
  if (sm.length) Logger.log('_ocCompute_: países sin mapear, OC descartado: ' + sm.map(function(k) { return k + '=' + Math.round(sinMapear[k]); }).join(', '));
  return { buckets: out, missingN5: missingN5, sinMapear: sinMapear };
}

// getOcDetail({ organic: 'budget'|'forecast'|'ly'|'' }) → { organic, ocMissingN5, months, b2b2c:{bl,bg,fc,ly,blY}, may:{…}, min:{…} }
// Cada escenario: { pais: { producto: { 'Abr-26': usd } } } (pais con la etiqueta de PAIS_MAP_CT_: 'Globales' junta Uruguay / Paraguay / otros).
function getOcDetail(filters) {
  var f = (filters && typeof filters === 'object') ? filters : {};
  var orgTarget = organicTarget_(f);
  var ck = null;
  try {
    var t3 = orgTarget ? _fxMod_() : 0;
    ck = 'ocdet_v1_' + _ocStamp_() + '_' + t3 + '_' + (orgTarget || 'nom');
    var hit = _readGetDataCache_(ck);
    if (hit) return hit;
  } catch (e) { Logger.log('getOcDetail cache probe: ' + e); }

  var organicInfo = null, conv = null, convY = null, convG = null;
  if (orgTarget) {
    try {
      conv = organicConverter_(ORGANIC_FX_TARGET_[orgTarget]);
      if (orgTarget !== 'ly') convY = organicConverter_('ly');          // opción B: baseline a TC Actuals LY, solo para el YoY%
      if (orgTarget === 'forecast') convG = organicConverter_('budget', 'forecast');
      organicInfo = { target: orgTarget, missing: [] };   // `missing` se completa DESPUÉS de convertir (el conversor lo llena a medida que lo usan las filas)
    } catch (e) {
      organicInfo = { target: orgTarget, error: 'No se pudo leer el archivo de tipos de cambio: ' + e.message };
      conv = convY = convG = null;
    }
  }
  var canons = {};
  ['bl', 'bg', 'fc', 'ly'].forEach(function(sc) { canons[sc] = _ocReadCanon_(sc); });
  var res = _ocCompute_(canons, conv, convY, convG);
  if (organicInfo && !organicInfo.error) {
    var miss = {};
    [conv, convY, convG].forEach(function(c) { if (c) Object.keys(c.missing).forEach(function(k) { miss[k] = true; }); });
    organicInfo.missing = Object.keys(miss).sort();
  }
  var out = { organic: organicInfo, ocMissingN5: res.missingN5, ocPaisSinMapear: Object.keys(res.sinMapear), b2b2c: res.buckets.b2b2c, may: res.buckets.may, min: res.buckets.min };
  if (ck && !(organicInfo && organicInfo.error)) _writeGetDataCache_(ck, out);
  return out;
}
