/* Daily en Ownia — caja "Filtrar…" (2026-12-07, Diego): public/filter-box.js con los filtros del Daily. Va en la barra de arriba, al
 * lado de las pills B2B2C · B2B · API · HTML, y solo en la vista Daily. También aplica el ?q= del buscador de la portada.
 *   - Negocio / canal: B2B2C, B2B, API o HTML → switchLob (API / HTML = B2B con el Canal fijado, ver Daily_Dashboard/dashboard.html).
 *   - País: B2B2C = el selector de países (_selPaises); B2B = b2b-sel-pais. "sin brasil" = todos menos Brasil.
 *   - Producto: B2B2C = sel-product; B2B = b2b-sel-product (por los sinónimos del diccionario: "hoteles" = Hotels).
 *   - "limpiar": saca país, producto, partner y el foco de partner de los gráficos de la sección que se está mirando.
 *   - Partner (B2B2C): nombre del partner tal cual está en el filtro de partners ("latam brasil"). Filtra todo el tablero.
 *   - Proyección (goal): budget, forecast, last rr / last run rate, run rate → botones Goal de la sección.
 *   - Período: diario, semanal, last 7 days, mensual → los tres gráficos de barras; mtd / ytd → las tablas.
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

  // ── Lo propio del Daily: partner, proyección (goal) y período. Se saca del texto antes del diccionario compartido. ──
  var GOALS = [
    ['lastrunrate', 'Last RR', /\b(last run rate|last rr|lrr|ultimo run rate|run rate anterior|rr anterior)\b/g],
    ['budget', 'Budget', /\b(budget|bud|bgt|presupuesto|ppto)\b/g],
    ['forecast', 'Forecast', /\b(forecast|fcst|fc|pronostico)\b/g],
    ['runrate', 'Run Rate', /\b(run rate|runrate|rr)\b/g],
  ];
  var GRANS = [
    ['rolling7', 'Last 7 Days', /\b(last 7 days|last 7|ultimos 7 dias|ultimos 7|7 dias|rolling)\b/g],
    ['daily', 'Diario', /\b(diario|diaria|daily|por dia)\b/g],
    ['weekly', 'Semanal', /\b(semanal|semanales|weekly|por semana)\b/g],
    ['monthly', 'Mensual', /\b(mensual|mensuales|monthly|por mes)\b/g],
  ];
  var TBLS = [['mtd', 'MTD', /\b(mtd)\b/g], ['ytd', 'YTD', /\b(ytd|acumulado)\b/g]];
  function allPartners() {
    var g = W._partGroups || {};
    return [].concat(g.Existing || [], g.New || [], g.TBD || []);
  }
  function pre(text) {
    var norm = W.OwniaFilters ? W.OwniaFilters.normalize : function (s) { return String(s || '').toLowerCase(); };
    var t = ' ' + norm(text) + ' ', extra = {}, items = [];
    function take(list, key, dim) {
      list.forEach(function (e) {
        var re = new RegExp(e[2].source, 'g');
        if (re.test(t)) { extra[key] = e[0]; items.push({ dim: dim, label: e[1] }); t = t.replace(new RegExp(e[2].source, 'g'), ' '); }
      });
    }
    // Partners primero (los más largos primero): "latam brasil" antes que "brasil"
    var found = [];
    allPartners().map(function (p) { return { p: p, n: norm(p) }; }).filter(function (x) { return x.n; })
      .sort(function (a, b) { return b.n.length - a.n.length; })
      .forEach(function (x) {
        var k = ' ' + x.n + ' ';
        if (t.indexOf(k) >= 0) { found.push(x.p); items.push({ dim: 'partner', label: x.p }); t = t.split(k).join(' '); }
      });
    if (found.length) extra.partners = found;
    take(GRANS, 'gran', 'gran');
    take(TBLS, 'tbl', 'tbl');
    take(GOALS, 'comp', 'comp');
    t = t.replace(/\b(proyeccion|proyecciones|goal)\b/g, ' ');
    return { text: t.trim(), items: items, extra: extra };
  }

  function applyExtra(x, isB2B, clear) {
    if (clear && !isB2B) {
      if (typeof W.chartFocusClear_ === 'function') W.chartFocusClear_();
      if (typeof W.partClear_ === 'function') W.partClear_();
    }
    if (x.partners && !isB2B) { W._selPartners = x.partners.slice(); W.partChanged_(); }
    if (x.partners && typeof W.chartFocusClear_ === 'function') W.chartFocusClear_();
    if (x.comp && typeof W.switchComparison === 'function') W.switchComparison(isB2B ? 'b2b' : 'b2bc', x.comp);
    if (x.gran) { if (isB2B) W.setB2BChartGran_('gb', x.gran); else W.setChartGran_('gb', x.gran); }
    if (x.tbl && typeof W.switchTblPeriod === 'function') W.switchTblPeriod(x.tbl);
  }

  function apply(sel) {
    var x = sel.extra || {};
    var hasX = Object.keys(x).length > 0;
    var target = sel.canal ? (sel.canal === 'may' ? 'api' : 'html') : sel.lob === 'b2b' ? 'b2b' : sel.lob === 'b2b2c' ? 'b2bc' : null;
    if (!target && x.partners) target = 'b2bc';   // los partners son de B2B2C
    if (target && typeof W.switchMainView === 'function' && W._activeView && W._activeView !== 'daily') W.switchMainView('daily');
    if (target && typeof W.switchLob === 'function') W.switchLob(target);
    if (!sel.paises.length && !sel.paisNot.length && !sel.producto && !sel.clear && !hasX) return;
    var isB2B = W._lob === 'b2b';
    var geo = sel.paises.length || sel.paisNot.length || sel.producto || sel.clear;
    // Las opciones de país / producto llegan con los datos de cada sección (B2B se baja al entrar la primera vez)
    FB.when(function () { return isB2B ? opts('b2b-sel-pais').length : (W._paisOpts || []).length && W._ms_ && W._ms_['sel-product'] && (!x.partners || allPartners().length); }, function () {
      if (!geo) return applyExtra(x, isB2B, false);
      if (isB2B) {
        var ps = sel.clear ? [] : FB.paises(opts('b2b-sel-pais'), sel);
        if (ps) W.msSet_('b2b-sel-pais', ps, true);
        if (sel.clear) W.msSet_('b2b-sel-product', [], true);
        if (sel.producto) W.msSet_('b2b-sel-product', prods('b2b-sel-product', sel.producto), true);
        W.reloadAllB2B();
        applyExtra(x, isB2B, false);
      } else {
        if (sel.clear) W.msSet_('sel-product', [], true);
        if (sel.producto) W.msSet_('sel-product', prods('sel-product', sel.producto), true);
        var ps2 = sel.clear ? [] : FB.paises(W._paisOpts, sel);
        if (ps2) { W._selPaises = ps2; W.paisChanged_(); }   // paisChanged_ recalcula (y rearma los partners del país)
        else W.reloadAll();
        applyExtra(x, isB2B, sel.clear);
      }
    });
  }

  var box = FB.mount({
    host: function () { var t = document.getElementById('daily-lob-toggle'); return t && t.parentNode; },
    before: function () { return document.getElementById('org-wrap'); },
    ready: function () { return W._charts && W._charts.gb && (W._paisOpts || []).length; },
    apply: apply,
    placeholder: 'Filtrar… brasil hoteles api',
    pre: pre,
    help: 'Escribí país, negocio (B2B, B2B2C, API, HTML), producto, partner, proyección (budget, forecast, last rr, run rate) o período (diario, semanal, mensual, mtd, ytd).',
    examples: ['brasil hoteles', 'api globales', 'html sin brasil', 'b2b2c mexico', 'forecast semanal', 'last rr mtd', 'limpiar'],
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
