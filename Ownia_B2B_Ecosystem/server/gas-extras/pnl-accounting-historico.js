// Solo Ownia: goals "vs LY-2" y "vs LY-3" del P&L Accounting (2026-12-21). El pedido #397 al consolidador trae FY23 a FY27; la app tiene en
// memoria solo el FY en curso y el LY (server/pnl-fuente.js). El ACT de dos o tres años atrás se lee recién cuando alguien elige el goal:
//  - readEPMHistJSON_(anio) arma ese año con assembleCanonicals_ (mismo formato que el LY: las fechas ya vienen corridas al año del LY);
//  - si el servidor todavía no lo tiene, tira NECESITA_CONSO:{"ly":"FY25"}: el servidor lo lee de la tabla y vuelve a llamar (index.js, llamarConConso);
//  - los goals 'lastyear2' / 'lastyear3' se calculan como 'lastyear', con esa serie en lugar del LY.
// Organic: no disponible para LY-2 / LY-3 (no están en ORGANIC_TARGETS_, el tablero lo avisa): los montos van nominales.
// Se carga después de pnl-accounting-consolidador.js y solo en el módulo con fuente consolidador.
var HIST_GOALS_ = { lastyear2: 2, lastyear3: 3 };   // goal -> años antes del FY en curso
var _histJsonCache_ = {};   // 'FY25|<versión>' -> ensamblado (como mucho dos: LY-2 y LY-3)

function _histAnio_(goal) {
  return 'FY' + String((FY_END_YEAR - HIST_GOALS_[goal]) % 100).padStart(2, '0');
}

function readEPMHistJSON_(anio) {
  var f = (typeof __owniaPnlCanon_ === 'function') ? __owniaPnlCanon_() : null;
  if (!f || typeof f.lyAnterior !== 'function') throw new Error('Los goals LY-2 / LY-3 solo están con el consolidador');
  var key = anio + '|' + f.modificado;
  if (_histJsonCache_[key]) return _histJsonCache_[key];
  var j = f.lyAnterior(anio);
  if (!j) throw new Error('NECESITA_CONSO:' + JSON.stringify({ ly: anio }));
  var ids = CANONICAL_IDS_, read = _readCanonical_, out;
  CANONICAL_IDS_ = { ly: 'consolidador:' + anio };
  _readCanonical_ = function () { return j; };
  try { out = assembleCanonicals_(); } finally { CANONICAL_IDS_ = ids; _readCanonical_ = read; }
  var guardadas = Object.keys(_histJsonCache_);
  if (guardadas.length >= 2 || guardadas.some(function (k) { return k.split('|')[1] !== String(f.modificado); })) _histJsonCache_ = {};
  _histJsonCache_[key] = out;
  return out;
}

// La serie del año viaja colgada (no enumerable, como la rrv) del objeto ly de fetchEPMScenarios_: se arma recién si el goal la usa.
var _histOrigFetch_ = fetchEPMScenarios_;
fetchEPMScenarios_ = function (jData, lgKey, baselineScen, prodArr) {
  var s = _histOrigFetch_(jData, lgKey, baselineScen, prodArr);
  if (s.ly) {
    Object.defineProperty(s.ly, '_lyAnt_', { configurable: true, enumerable: false, value: function (anio) {
      var h = readEPMHistJSON_(anio);
      return (prodArr && prodArr.length)
        ? jsonScenarioToByPaisForProd_(h, lgKey, 'ly', ALL_YM_LY_BG, prodArr)
        : jsonScenarioToByPais_(h, lgKey, 'ly', ALL_YM_LY_BG);
    } });
  }
  return s;
};

var _histOrigCompute_ = computeGroupEPM_;
computeGroupEPM_ = function (ac, rr, bg, fc, cutoffIdx, paisGroup, opts) {
  if (!opts || !HIST_GOALS_[opts.goal]) return _histOrigCompute_(ac, rr, bg, fc, cutoffIdx, paisGroup, opts);
  var o = {};
  Object.keys(opts).forEach(function (k) { o[k] = opts[k]; });
  o.goal = 'lastyear';
  o.ly = (opts.ly && opts.ly._lyAnt_) ? opts.ly._lyAnt_(_histAnio_(opts.goal)) : {};
  return _histOrigCompute_(ac, rr, bg, fc, cutoffIdx, paisGroup, o);
};

/** Para el tablero: qué años muestran los botones LY-2 / LY-3 (si la función no existe, el tablero no los muestra). */
function getEPMHistoricoGoals() {
  return Object.keys(HIST_GOALS_).map(function (g) { return { goal: g, anio: _histAnio_(g) }; });
}
