/* Daily B2B Tracker en Ownia: botón para mostrar u ocultar la columna YoY de las tablas "País / Producto" (2026-12-02, pedido de antonella.difranco).
 * Lo inyecta server/index.js en el Daily (`layout` en server/modules.js). El HTML de Apps Script no se toca.
 *
 * Agrega al final de los filtros del Tracker un botón "YoY: Ocultar / Mostrar". Por defecto se ve (como siempre). Oculta la columna YoY
 * (encabezado y celdas) de todas las tablas pivot del Tracker —la del gráfico y las de la vista de tablas—, también las que se vuelven a
 * dibujar al cambiar filtros, país, producto o meta. No toca YoY Bud. ni las otras tablas (Status KRs, detalle de KRs).
 * El estado se recuerda en el navegador (localStorage `trk-yoy-hide`). Ojo: las capturas del Tracker (slides, PDF) salen como se ve en pantalla.
 */
(function () {
  'use strict';
  var KEY = 'trk-yoy-hide';
  var hidden = false;
  try { hidden = localStorage.getItem(KEY) === '1'; } catch (e) { /* sin storage: se ve */ }

  function isYoy(th) { return /^\s*YoY\s*$/i.test(th.textContent || ''); }

  // Marca / desmarca la columna YoY de cada tabla pivot. El índice se calcula en cada pasada: otras capas (p. ej. "Ver ratio Budget")
  // pueden sumar columnas y correr su posición.
  function apply() {
    var tables = document.querySelectorAll('table.pivot-table');
    Array.prototype.forEach.call(tables, function (t) {
      var ths = t.querySelectorAll('thead th'), idx = -1;
      Array.prototype.forEach.call(ths, function (th, i) { if (isYoy(th)) idx = i; });
      if (idx < 0) return;
      ths[idx].classList.toggle('ohy-hide', hidden);
      Array.prototype.forEach.call(t.querySelectorAll('tbody tr'), function (tr) {
        // solo filas con todas las celdas (las de título de grupo o con colspan se dejan como están)
        if (tr.children.length !== ths.length) return;
        tr.children[idx].classList.toggle('ohy-hide', hidden);
      });
    });
  }

  var timer = null;
  function schedule() { clearTimeout(timer); timer = setTimeout(apply, 0); }

  function paintBtn() {
    var b = document.getElementById('ohyBtn');
    if (!b) return;
    b.textContent = hidden ? 'Mostrar' : 'Ocultar';
    b.setAttribute('aria-pressed', String(!hidden));
    b.title = hidden ? 'Mostrar la columna YoY de las tablas' : 'Ocultar la columna YoY de las tablas';
  }

  function ensureButton() {
    if (document.getElementById('ohyBtn')) return true;
    var anchor = document.getElementById('filterGroupOrganic');
    if (!anchor || !anchor.parentNode) return false;
    var g = document.createElement('div');
    g.className = 'filter-group';
    g.id = 'filterGroupYoY';
    g.innerHTML = '<label>YoY</label><button type="button" class="kr-ch-btn" id="ohyBtn"></button>';
    anchor.parentNode.insertBefore(g, anchor.nextSibling);
    g.querySelector('button').onclick = function () {
      hidden = !hidden;
      try { localStorage.setItem(KEY, hidden ? '1' : '0'); } catch (e) { /* sin storage: vale en esta sesión */ }
      paintBtn();
      apply();
    };
    paintBtn();
    return true;
  }

  window.addEventListener('load', function () {
    // Solo en el Tracker (tiene la tabla del gráfico y el filtro Organic).
    if (!document.getElementById('pivotTable') || !ensureButton()) return;
    var css = document.createElement('style');
    css.textContent = '.pivot-table .ohy-hide{display:none!important}';
    document.head.appendChild(css);
    // Las tablas se vuelven a dibujar (innerHTML de los tbody) al cambiar cualquier filtro: se re-aplica después de cada cambio.
    var roots = [document.getElementById('mainContent'), document.getElementById('tablesContent')].filter(Boolean);
    if (window.MutationObserver) {
      var mo = new MutationObserver(schedule);
      roots.forEach(function (r) { mo.observe(r, { childList: true, subtree: true }); });
    }
    apply();
  });
})();
