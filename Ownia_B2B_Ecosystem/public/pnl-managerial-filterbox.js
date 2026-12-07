/* P&L Managerial en Ownia — caja "Filtrar…" (2026-12-07, Diego): public/filter-box.js con los filtros del Managerial. Va en la columna
 * "¿Qué querés ver?" del panel de controles (public/pnl-managerial-panel.js); sin panel, a la derecha de la fila de pestañas.
 * También aplica el ?q= del buscador de la portada.
 *   - Negocio / canal: B2B, B2B2C, API o HTML → switchLob (API / HTML = B2B con lob_tipo B2B-MAY / B2B-MIN, ver P&L_Managerial/dashboard.html).
 *   - País y producto: los desplegables ms-pais / ms-produto (sus opciones llegan con los datos de cada LoB).
 *   - "limpiar": saca país y producto.
 */
(function () {
  'use strict';
  var W = window, FB = W.OwniaFilterBox;
  if (!FB) return;

  function vals(id) {
    var w = document.getElementById(id);
    return w ? [].map.call(w.querySelectorAll('.ms-option:not(.ms-all) input'), function (c) { return c.value; }) : [];
  }
  function setMs(id, want) {
    var w = document.getElementById(id);
    if (!w) return;
    w.querySelectorAll('.ms-option:not(.ms-all) input').forEach(function (c) { c.checked = want.indexOf(c.value) >= 0; });
    var all = w.querySelector('input[value="__all__"]');
    if (all) all.checked = !want.length;
    if (typeof W.updateMsLabel === 'function') W.updateMsLabel(id);
  }
  function loaded() { return W._filtersLoadedForLob && W._filtersLoadedForLob[W._activeLob] && vals('ms-pais').length; }

  function apply(sel) {
    var target = sel.canal ? (sel.canal === 'may' ? 'api' : 'html') : sel.lob === 'b2b' || sel.lob === 'b2b2c' ? sel.lob : null;
    if (target && typeof W.switchLob === 'function') W.switchLob(target);
    if (!sel.paises.length && !sel.paisNot.length && !sel.producto && !sel.clear) return;
    FB.when(loaded, function () {
      var ps = sel.clear ? [] : FB.paises(vals('ms-pais'), sel);
      if (ps) setMs('ms-pais', ps);
      if (sel.clear) setMs('ms-produto', []);
      if (sel.producto) setMs('ms-produto', FB.pick(vals('ms-produto'), 'producto', sel.producto));
      if (typeof W.updateProductoFilterVis_ === 'function') W.updateProductoFilterVis_();
      W.reload();
      if (typeof W._invalidatePanesOnSharedChange_ === 'function') W._invalidatePanesOnSharedChange_();
    });
  }

  FB.mount({
    // En la columna izquierda del panel de controles (public/pnl-managerial-panel.js); si el panel no se armó, a la derecha de las pestañas
    host: function () { return document.querySelector('.pm-pl') || document.getElementById('normal-tab-bar'); },
    before: function () { return document.querySelector('.pm-pl .pm-pl-h'); },
    ready: loaded,
    apply: apply,
    placeholder: 'Ej.: api brasil hoteles',
    examples: ['api brasil', 'html sin brasil', 'b2b2c mexico', 'b2b hoteles', 'limpiar'],
  }).style.cssText = 'margin-left:auto';   // a la derecha de las pestañas (la fila es flex)
})();
