// Solo Ownia: YoY contable de los KRs de B2B del "B2B Strategic Map" (módulo `krs`, public/hub-krs.js), 2026-12-02 (pedido de antonella.difranco).
// Net Revenue y Operating Contribution por país y canal (todos / API = MAY / HTML = MIN), mes a mes de H2 (oct → mar), con el actual y el
// año pasado de la CONTABILIDAD, para la columna YoY (botón mostrar / ocultar) de la apertura por KR y por país.
//
// Mismo método que getKRsHtmlRR (Codigo_krs_rr.js, "KRs HTML"):
//   actual = base contable del Hub (readJson_ de JSON_IDS.baseline: real cerrado + Run Rate). Con Organic, el actual va a TC Actuals LY
//            (applyOrganic_ 'ly'), así el YoY no se mezcla con diferencias de tipo de cambio; sin Organic, nominal.
//   LY     = actuals_previos_fy26.json (JSON_IDS.ly), el mismo mes un año antes, nominal.
//   OC     = calcOC (Net Revenue + Cost of Revenue + Sales & Marketing).
// Devuelve { months, lyAvail, organic, data }: data[canal][metrica][grupo] = { a: [6 meses], l: [6 meses] } con los grupos de país de
// OKR_PAIS_GRUPOS_ (Codigo_OKR.js: Brasil, Mexico, Globales, Argentina, Colombia, Chile, Peru, Ecua/Uru/Par, ROW+Colombia, RG) y 'TOTAL' (todos los
// países). El navegador suma los meses del período elegido; el YoY solo vale si el LY existe en todos esos meses (lyAvail) y es > 0.
function getKRsYoY(organic) {
  var months = fyMonths_().slice(6, 12);   // H2: oct … mar
  var lyYms = months.map(function(m) { return _krsShiftYm_(m, -1); });
  var blRows = readJson_(JSON_IDS.baseline), lyRows = readJson_(JSON_IDS.ly);
  var org = { on: organic !== false && organic !== 'false' && organic !== 0, missing: [], error: '' };
  var blY = blRows;
  if (org.on) {
    try {
      var oY = applyOrganic_(blRows, 'ly', 'actuals');
      blY = oY.rows;
      org.missing = (oY.missing || []).slice().sort();
    } catch (e) { org.on = false; org.error = 'No se pudo leer el archivo de tipos de cambio: ' + ((e && e.message) || e); }
  }
  var idxA = queryIndex_(buildMap_(blY).map), idxL = queryIndex_(buildMap_(lyRows).map);
  var lyAvail = lyYms.map(function(m) { return !!(idxL.byYm[m] || []).length; });

  var CANALES = { all: null, may: 'may', min: 'min' };
  var CAMPOS = ['net revenue', 'cost of revenue', 'sales & marketing'];
  function porPais(entries, canal) {   // { pais: { nr, oc } } de LoB b2b (y el canal, si se pide) en un mes
    var acc = {};
    (entries || []).forEach(function(e) {
      if (e.lob !== 'b2b') return;
      if (canal && e.can !== canal) return;
      var o = acc[e.pai] || (acc[e.pai] = { 'net revenue': 0, 'cost of revenue': 0, 'sales & marketing': 0 });
      if (CAMPOS.indexOf(e.n3) !== -1) o[e.n3] += e.v;
    });
    var out = {};
    Object.keys(acc).forEach(function(p) { out[p] = { nr: acc[p]['net revenue'], oc: calcOC(acc[p]) }; });
    return out;
  }
  function gruposDe(p) {   // grupos de OKR_PAIS_GRUPOS_ a los que suma el país (más TOTAL)
    var n = okrPaisNorm_(p), names = ['TOTAL'];
    OKR_PAIS_GRUPOS_.forEach(function(g) { if (g.pais.indexOf(n) !== -1) names.push(g.name); });
    return names;
  }
  var data = {};
  Object.keys(CANALES).forEach(function(c) {
    var canal = CANALES[c], res = { nr: {}, oc: {} };
    function celda(met, g) {
      return res[met][g] || (res[met][g] = { a: months.map(function() { return 0; }), l: months.map(function() { return 0; }) });
    }
    months.forEach(function(m, i) {
      [['a', idxA.byYm[m]], ['l', idxL.byYm[lyYms[i]]]].forEach(function(src) {
        var porP = porPais(src[1], canal);
        Object.keys(porP).forEach(function(p) {
          gruposDe(p).forEach(function(g) {
            celda('nr', g)[src[0]][i] += porP[p].nr;
            celda('oc', g)[src[0]][i] += porP[p].oc;
          });
        });
      });
    });
    data[c] = res;
  });
  return { months: months, lyAvail: lyAvail, organic: org, data: data };
}
