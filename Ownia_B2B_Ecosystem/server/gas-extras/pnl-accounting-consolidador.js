// Solo Ownia: P&L Accounting leyendo del consolidador en vez de los JSON de Drive (2026-11-17).
// Se carga en el proyecto del P&L Accounting (gasExtras en server/modules.js), DESPUÉS de su código y de los otros extras, y
// solo en los módulos con `fuente: 'consolidador'` (hoy `pnl-accounting`; `pnl-accounting-drive` es el respaldo con Drive): reemplaza la lectura de los canónicos por
// los que arma server/pnl-fuente.js desde compartido.app_b2b_ecosystem, con el mismo formato y el vocabulario de Drive, así el
// resto del módulo (assembleCanonicals_, los cálculos, organic) corre idéntico y sin tocar su código.
//  - _readCanonical_(fileId): devuelve el canónico del escenario de ese id (CANONICAL_IDS_ incluye fbtb por pnl-accounting-fbtb.js);
//  - _canonicalsMaxMod_(): la versión publicada de la tabla, así los caches del módulo se renuevan solos cuando conso publica.
// Si el host todavía no tiene datos NO se cae a Drive: falla (el servidor espera a tenerlos antes de atender, ver pnl-fuente.js).
// LRR_DESDE_DRIVE_ (2026-11-24): el escenario LRR de la tabla no es la ronda del 3/11 (sep y oct vienen proyectados), así que el
// Last Run Rate sale de lastrunrate.json de Drive (= LastRunRate_OC). Volver a false cuando conso cargue la ronda correcta.
// 2026-11-25: false. El LRR del consolidador ahora es actuals hasta el último cerrado + LRR de la tabla desde el mes siguiente
// (especificacion en pnl-consolidador.js); en nov-mar ya coincide con lastrunrate.json. Con true vuelve a leer Drive.
// 2026-11-30 (Diego): true otra vez. El LRR que conso cargó el 30/11 no cuadra con lo presentado (OC H2 oct-mar 33,76 nominal contra
// 32,84 de lastrunrate.json = LastRunRate_OC del 3/11 + Reverso AxI, 31,44 organic): el Last RR vuelve a salir de Drive.
// 2026-12-09: false. El goal "Run Rate" del Accounting es ACT hasta lrrHasta + el escenario RR vigente de la tabla (igual que el Hub).
// 2026-12-11 (Diego): vuelve el "vs Last RR" al lado del "vs Run Rate". Last RR = serie lrr (ACT hasta lrrHasta + escenario LRR de la tabla,
// sigue en false: sale de conso); Run Rate = serie rrv (ACT hasta lrrHasta + RR vigente), ver el final de este archivo.
var LRR_DESDE_DRIVE_ = false;
var _consOrigRead_ = _readCanonical_;
var _consOrigMaxMod_ = _canonicalsMaxMod_;

// Serie rrv (goal Run Rate): solo existe en el consolidador, no hay JSON en Drive.
CANONICAL_IDS_.rrv = 'consolidador:rrv';
// El ensamblado cacheado sin 'rrv' no sirve: prefijo propio para no reusarlo.
EPM_CACHE_PREFIX_ = EPM_CACHE_PREFIX_ + 'rrv_';

function _consFuente_() {
  return (typeof __owniaPnlCanon_ === 'function') ? __owniaPnlCanon_() : null;
}

_readCanonical_ = function (fileId) {
  var f = _consFuente_();
  if (!f) return _consOrigRead_(fileId === CANONICAL_IDS_.rrv ? CANONICAL_IDS_.rr : fileId);   // sin conso: el Run Rate es runrate.json
  var key = null;
  Object.keys(CANONICAL_IDS_).forEach(function (k) { if (CANONICAL_IDS_[k] === fileId) key = k; });
  if (key === 'lrr' && LRR_DESDE_DRIVE_) return _consOrigRead_(fileId);
  if (!key || !f.canon[key]) throw new Error('El consolidador no arma el escenario "' + key + '"');
  return f.canon[key];
};

_canonicalsMaxMod_ = function () {
  var f = _consFuente_();
  if (!f) return _consOrigMaxMod_();
  var lrr = 0;   // con el LRR desde Drive, los caches también se renuevan cuando cambia lastrunrate.json
  if (LRR_DESDE_DRIVE_) { try { lrr = DriveApp.getFileById(CANONICAL_IDS_.lrr).getLastUpdated().getTime(); } catch (e) {} }
  return Math.max(f.modificado, lrr);
};

// ── Goal "Run Rate" (clave 'runrate', 2026-12-11) ───────────────────────────────────────────────────────────────────────────
// Mismo cálculo que el Last RR (goal 'lastrunrate': actuals antes del corte + la serie desde ahí), con la serie rrv (RR vigente) en lugar de
// la lrr. Como el Forecast BTB (pnl-accounting-fbtb.js), los ~10 llamadores de computeGroupEPM_ arman opts = { goal, lrr, … } a mano: la serie
// rrv viaja colgada (no enumerable) del objeto lrr y el wrapper la pone en su lugar. Organic: actuals a TC Actuals y el RR con el TC de su
// ronda (fx.rr), los dos a TC Budget; el Last RR sigue con el TC del LRR (fx.lrr).
ORGANIC_TARGETS_.runrate = 'budget';
ORGANIC_LRR_GOALS_.runrate = [['ac', 'actuals'], ['rrv', 'rr']];

var _rrvOrigFetch_ = fetchEPMScenarios_;
fetchEPMScenarios_ = function (jData, lgKey, baselineScen, prodArr) {
  var s = _rrvOrigFetch_(jData, lgKey, baselineScen, prodArr);
  var sc = _ORG_GOAL_SCEN_.rrv || 'rrv';
  s.rrv = (prodArr && prodArr.length)
    ? jsonScenarioToByPaisForProd_(jData, lgKey, sc, ALL_YM_BG, prodArr)
    : jsonScenarioToByPais_(jData, lgKey, sc, ALL_YM_BG);
  Object.defineProperty(s.lrr, '_rrv_', { value: s.rrv, enumerable: false, configurable: true });
  return s;
};

var _rrvOrigCompute_ = computeGroupEPM_;
computeGroupEPM_ = function (ac, rr, bg, fc, cutoffIdx, paisGroup, opts) {
  if (!opts || opts.goal !== 'runrate') return _rrvOrigCompute_(ac, rr, bg, fc, cutoffIdx, paisGroup, opts);
  var o = {};
  Object.keys(opts).forEach(function (k) { o[k] = opts[k]; });
  o.goal = 'lastrunrate';
  o.lrr = (opts.lrr && opts.lrr._rrv_) || {};
  return _rrvOrigCompute_(ac, rr, bg, fc, cutoffIdx, paisGroup, o);
};
