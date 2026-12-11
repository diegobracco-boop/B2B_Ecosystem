// Solo Ownia: P&L Managerial, pestaña Detalle con la métrica OC (2026-12-11). getOcDetail (Codigo_oc.js) lee los canónicos de Accounting
// (baseline, budget, forecast, last year) con N5; acá se reemplaza esa lectura por la serie del Hub del consolidador, que trae N5 y es la
// misma que lee el P&L Accounting en Ownia (la serie 'ac' del Accounting no trae N5, por eso se usa la del Hub). Se carga en el proyecto del
// Managerial DESPUÉS de su código, solo en los módulos con `fuente: 'consolidador'`.
//  - _ocReadCanon_(sc): la serie sc (bl / bg / fc / ly) del consolidador, con el formato de los JSON de Drive;
//  - _ocStamp_(): la versión publicada de la tabla, así el caché de getOcDetail se renueva cuando conso publica.
// Sin datos del consolidador NO se cae a Drive: falla con el motivo.
var _ocOrigRead_ = _ocReadCanon_;
var _ocOrigStamp_ = _ocStamp_;

function _ocFuente_() {
  return (typeof __owniaPnlCanon_ === 'function') ? __owniaPnlCanon_() : null;
}

_ocReadCanon_ = function (sc) {
  var f = _ocFuente_();
  if (!f) return _ocOrigRead_(sc);
  if (!f.hub || !f.hub[sc]) throw new Error('El consolidador no armó la serie "' + sc + '" del Hub' + (f.errorHub ? ': ' + f.errorHub : ''));
  return f.hub[sc];
};

_ocStamp_ = function () {
  var f = _ocFuente_();
  return f ? f.modificado : _ocOrigStamp_();
};
