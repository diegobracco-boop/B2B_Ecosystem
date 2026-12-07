/* Daily en Ownia — caja "Filtrar…" (2026-12-07, Diego): public/filter-box.js con los filtros del Daily. Va en la barra de arriba, al
 * lado de las pills B2B2C · B2B · API · HTML, y solo en la vista Daily. También aplica el ?q= del buscador de la portada.
 *   - Negocio / canal: B2B2C, B2B, API o HTML → switchLob (API / HTML = B2B con el Canal fijado, ver Daily_Dashboard/dashboard.html).
 *   - País: B2B2C = el selector de países (_selPaises); B2B = b2b-sel-pais. "sin brasil" = todos menos Brasil.
 *   - Producto: B2B2C = sel-product; B2B = b2b-sel-product (por los sinónimos del diccionario: "hoteles" = Hotels).
 *   - "limpiar": saca país y producto de la sección que se está mirando.
 * Fuera del modo normal (Flow, slides embebidas) no se monta.
 */
(function () {
  'use strict';
  var W = window, FB = W.OwniaFilterBox;
  if (!FB || /[?&](flowdeck|embed)=/.test(location.search)) return;

  function opts(id) {
    var s = document.getElementById(id);
    return s ? [].map.call(s.options, function (o) { return o.value; }).filter(function (v) { return v && v !== 'all'; }) : [];
  }
  function prods(id, key) { return FB.pick(opts(id), 'producto', key); }

  function apply(sel) {
    var target = sel.canal ? (sel.canal === 'may' ? 'api' : 'html') : sel.lob === 'b2b' ? 'b2b' : sel.lob === 'b2b2c' ? 'b2bc' : null;
    if (target && typeof W.switchMainView === 'function' && W._activeView && W._activeView !== 'daily') W.switchMainView('daily');
    if (target && typeof W.switchLob === 'function') W.switchLob(target);
    if (!sel.paises.length && !sel.paisNot.length && !sel.producto && !sel.clear) return;
    var isB2B = W._lob === 'b2b';
    // Las opciones de país / producto llegan con los datos de cada sección (B2B se baja al entrar la primera vez)
    FB.when(function () { return isB2B ? opts('b2b-sel-pais').length : (W._paisOpts || []).length && W._ms_ && W._ms_['sel-product']; }, function () {
      if (isB2B) {
        var ps = sel.clear ? [] : FB.paises(opts('b2b-sel-pais'), sel);
        if (ps) W.msSet_('b2b-sel-pais', ps, true);
        if (sel.clear) W.msSet_('b2b-sel-product', [], true);
        if (sel.producto) W.msSet_('b2b-sel-product', prods('b2b-sel-product', sel.producto), true);
        W.reloadAllB2B();
      } else {
        if (sel.clear) W.msSet_('sel-product', [], true);
        if (sel.producto) W.msSet_('sel-product', prods('sel-product', sel.producto), true);
        var ps2 = sel.clear ? [] : FB.paises(W._paisOpts, sel);
        if (ps2) { W._selPaises = ps2; W.paisChanged_(); }   // paisChanged_ recalcula (y rearma los partners del país)
        else W.reloadAll();
      }
    });
  }

  var box = FB.mount({
    host: function () { var t = document.getElementById('daily-lob-toggle'); return t && t.parentNode; },
    before: function () { return document.getElementById('org-wrap'); },
    ready: function () { return W._charts && W._charts.gb && (W._paisOpts || []).length; },
    apply: apply,
    placeholder: 'Filtrar… brasil hoteles api',
    examples: ['brasil hoteles', 'api globales', 'html sin brasil', 'b2b2c mexico', 'limpiar'],
  });
  box.style.marginLeft = '8px';

  // Solo en la vista Daily (en Weekly, Benchmark, Tracker… no filtra nada)
  document.addEventListener('DOMContentLoaded', function () {
    var orig = W.switchMainView;
    if (typeof orig !== 'function') return;
    W.switchMainView = function (view) {
      var r = orig.apply(this, arguments);
      box.style.display = view === 'daily' ? '' : 'none';
      return r;
    };
  });
})();
