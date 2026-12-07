// Solo Ownia: P&L Managerial con las columnas abiertas por país o por producto (2026-12-07, Diego). Lo usa "Abrir por: País / Producto"
// de public/pnl-managerial-panel.js. Se carga después del código del módulo (usa su _computeGetData_).
//
// Mismo cálculo que getData (los mismos filtros: negocio / canal, organic, COI Brasil, el resto de los filtros), una vez por país o
// por producto, y devuelve solo las series mensuales del baseline y de los goals (agg / budget / forecast / ly): el navegador suma los
// meses del período elegido. Sin el YoY a TC Actuals LY de getData: la tabla del P&L no lo usa. `items` = los países o productos que
// pide el navegador (los elegidos en el filtro, o todas las opciones); tope 40 para que un pedido raro no recorra de más.
function getMGBreakdown(filters, dim, items) {
  var f = (filters && typeof filters === 'object') ? filters : {};
  var key = dim === 'prod' ? 'produto' : 'pais';
  var list = (Array.isArray(items) ? items : []).filter(function (x) { return x; }).slice(0, 40);
  var out = list.map(function (it) {
    var g = {};
    g[key] = [it];
    var r = _computeGetData_(Object.assign({}, f, g));
    return { label: it, agg: r.agg || {}, budget: r.budget || {}, forecast: r.forecast || {}, ly: r.ly || {},
      goal_na: !!(r.gateway_mode || r.tipo_mode) };
  });
  return { dim: key, items: out };
}
