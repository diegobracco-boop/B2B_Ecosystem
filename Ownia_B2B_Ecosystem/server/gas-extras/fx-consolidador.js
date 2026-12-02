// Solo Ownia (2026-12-01): los tipos de cambio del switch ORGANIC salen del consolidador (compartido.fx_b2b_ecosystem_397) y no de
// tc_plana_flat.xlsx de Drive. Se carga DESPUÉS del código del módulo en los que tienen `fuente: 'consolidador'` (hub, pnl-accounting,
// pnl-managerial; ver gasExtras en server/modules.js). El Daily sigue con el xlsx (lo combina con fx_implicito.json).
//  - readFxTable_(): mismo formato que la original ({actuals, budget, forecast, lrr} con claves 'pais§AAAA-MM'), armado en
//    server/pnl-fx.js (fxParaOrganic): actuals = ACT hasta el último mes cerrado y RR después; budget = BGT; forecast = FC1; lrr = LRR
//    después de lrrHasta. España no se convierte (el xlsx no la tenía).
//  - _fxMod_() (Accounting / Managerial): la versión de la tabla de FX, para que los caches se renueven cuando conso la republica.
// Sin FX del consolidador NO se cae al xlsx: falla con el motivo (el organic avisa en pantalla como cuando faltaba el xlsx).
// Vuelta atrás: sacar 'fx-consolidador.js' de gasExtras en modules.js y redeployar.
function _fxConso_() {
  var f = (typeof __owniaPnlCanon_ === 'function') ? __owniaPnlCanon_() : null;
  if (!f) throw new Error('El P&L del consolidador todavía no está cargado');
  if (!f.fx) throw new Error('No hay tipos de cambio del consolidador' + (f.errorFx ? ': ' + f.errorFx : ''));
  return f;
}

readFxTable_ = function () {
  var src = _fxConso_().fx, out = {};
  Object.keys(src).forEach(function (k) { out[k] = Object.assign({}, src[k]); });
  return out;
};

if (typeof _fxMod_ === 'function') {
  _fxMod_ = function () {
    try { return Number(_fxConso_().fxVersion) || 0; } catch (e) { return 0; }
  };
}
