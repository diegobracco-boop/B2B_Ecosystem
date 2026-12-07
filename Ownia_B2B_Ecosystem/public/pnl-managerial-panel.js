/* P&L Managerial en Ownia — panel de controles con la misma estética que el P&L Accounting (2026-12-07, Diego: "en P&L managerial
 * deberíamos poner misma estética"; ver el bloque "Panel de controles como el Hub del consolidador" de public/pnl-accounting-layout.js).
 * Todo junto arriba, en filas con su etiqueta:
 *   [¿Qué querés ver? Filtrar…] | Escenario   Baseline comparado contra  Budget · Forecast · Last Year   (GD / RI en B2B)
 *    (caja ancha)               | Abrir por   Half · Quarter · Mes · Semana · Día    Año  Fiscal · Calendario
 *                               | Mostrar     Organic  YES · NO    COI Brasil  Incluir · Excluir
 *                               | Formato     Unidades  M · K · Enteros    Decimales  0 · 1 · 2
 *                               | Filtrar     País ▾ · Producto ▾ / Partner ▾ · Canal ▾ · Tipo prod. ▾ · Período ▾ · Millas · Viaje · Gateway · Limpiar
 * Debajo siguen los chips de lo filtrado (#fb-active). El panel "Filtros" queda vacío y oculto (su contador sigue en el DOM).
 * Mueve los nodos del dashboard (mismos ids): las funciones que los muestran / ocultan según negocio y pestaña siguen andando.
 * El panel ya no queda fijo al bajar (con cinco filas tapaba un cuarto de una laptop); el header y las pestañas sí.
 * Período: de más agrupado a más abierto, como el Accounting y el Hub de conso (antes Día → Half, pedido 2026-11-04).
 * Decimales: 0 / 1 / 2 en los montos (fmtM), default 2 como estaba, se recuerda en el navegador (pm-dec). Separador de miles ","
 * (antes "." en K / Enteros, que con decimales se confundía), como el Accounting.
 * Si falta algún control, deja todo como estaba.
 */
(function () {
  'use strict';
  var W = window;
  var css = document.createElement('style');
  css.textContent =
    'body .lob-switcher{position:relative!important;top:auto!important;padding-top:14px;padding-bottom:14px;flex-direction:column;align-items:stretch}' +
    '.pm-panel{display:grid;grid-template-columns:clamp(280px,27vw,400px) minmax(0,1fr);gap:12px 28px;align-items:stretch;width:100%}' +
    '.pm-pl{display:flex;flex-direction:column;gap:6px;background:#fff;border:1px solid #e3def3;border-radius:14px;padding:12px 14px}' +
    '.pm-pl-t{font-size:12px;font-weight:600;color:#3a4048}.pm-pl-h{font-size:10.5px;line-height:1.35;color:var(--muted,#6b7280)}' +
    '.pm-pl .ofb{display:flex;width:100%;margin:0!important}.pm-pl .ofb input{width:100%!important;max-width:none}' +
    '.pm-pm{display:flex;flex-direction:column;gap:8px;min-width:0}' +
    '.pm-row{display:flex;align-items:flex-start;gap:10px;min-height:30px}' +
    '.pm-rl{flex:0 0 74px;font-size:12px;font-weight:500;color:var(--muted,#6b7280);line-height:30px}' +
    '.pm-ctl{flex:1;min-width:0;display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}' +
    '.pm-il,.pm-panel .fb-lbl{font-size:12px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--muted,#6b7280);white-space:nowrap;min-width:0!important}' +
    '.pm-panel .fb-group,.pm-panel .fb-pop-row{gap:8px}.pm-panel .fb-sep{display:none}' +
    '.pm-panel .ms-btn{min-width:0}.pm-panel .fb-hint{font-size:11px;color:var(--muted,#6b7280)}' +
    '.pm-clear{background:none;border:none;color:#5b21b6;font-weight:600;font-size:11.5px;font-family:inherit;cursor:pointer;padding:4px 6px;text-transform:uppercase;letter-spacing:.06em}' +
    '.pm-clear:hover{text-decoration:underline}' +
    '.pm-row .org-note{display:none}.pm-row .org-note.err{display:inline;max-width:360px}' +
    '#fb-period > .fb-lbl{display:none}' +
    '@media (max-width:1100px){.pm-panel{grid-template-columns:minmax(0,1fr)}}';
  (document.head || document.documentElement).appendChild(css);

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
  // Etiqueta de la fila y, al lado, sus controles en un contenedor propio: si no entran en una línea, siguen alineados debajo
  function row(label, nodes) {
    var r = el('div', 'pm-row'), c = el('div', 'pm-ctl');
    r.appendChild(el('span', 'pm-rl', label));
    nodes.forEach(function (n) { if (n) c.appendChild(n); });
    r.appendChild(c);
    return r;
  }
  function popRow(inner) { return inner && inner.closest('.fb-pop-row'); }   // la fila del panel Filtros que tiene ese control

  // ── Decimales ──
  var DEC = 2;
  try { var dv = localStorage.getItem('pm-dec'); if (dv === '0' || dv === '1' || dv === '2') DEC = +dv; } catch (e) { /* sin storage */ }
  function grp(s) { var p = String(s).split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.'); }
  function setDec(n) {
    DEC = n;
    try { localStorage.setItem('pm-dec', String(n)); } catch (e) { /* sin storage */ }
    [0, 1, 2].forEach(function (k) { var b = $('pm-dec-' + k); if (b) b.classList.toggle('prd-active', k === n); });
    if (W._data && typeof W.render === 'function') W.render();
  }

  document.addEventListener('DOMContentLoaded', function () {
    var lobSw = document.querySelector('.lob-switcher'), selRow = document.querySelector('.mg-selectors-row'),
      fbPeriod = $('fb-period'), msPeriod = $('ms-period'), goalT = $('mg-goal-budget'), orgT = $('org-toggle'), orgNote = $('org-note'),
      coiT = $('coibr-toggle'), yearT = $('year-mode-toggle'), scaleB = $('mg-scale-M'), fbRight = selRow && selRow.querySelector('.fb-right');
    if (![lobSw, selRow, fbPeriod, msPeriod, goalT, orgT, orgNote, coiT, yearT, scaleB, fbRight].every(Boolean)) {
      console.warn('[pnl-managerial-panel] falta algún control del dashboard: queda como estaba');
      return;
    }
    var goalG = goalT.closest('.fb-group'), scaleT = scaleB.parentNode;

    // Decimales: fmtM (todos los montos nominales) y el separador de miles
    if (typeof W.fmtM === 'function') {
      W._grp = function (n) { return grp(n); };
      W.fmtM = function (v) {
        if (v === null || v === undefined || isNaN(v)) return '—';
        if (W._numScale === 'K') return grp((v / 1e3).toFixed(DEC)) + 'K';
        if (W._numScale === 'raw') return grp((+v).toFixed(DEC));
        var m = v / 1e6;
        if (Math.abs(m) < 0.5 * Math.pow(10, -DEC)) m = 0;   // evita "-0.00M"
        return grp(m.toFixed(DEC)) + 'M';
      };
    }
    var decG = el('div', 'prd-toggle');
    decG.id = 'pm-dec';
    [0, 1, 2].forEach(function (n) {
      var b = el('button', 'prd-btn' + (n === DEC ? ' prd-active' : ''), String(n));
      b.type = 'button';
      b.id = 'pm-dec-' + n;
      b.title = n === 0 ? 'Sin decimales' : n + (n === 1 ? ' decimal' : ' decimales');
      b.addEventListener('click', function () { setDec(n); });
      decG.appendChild(b);
    });

    // Período: de más agrupado a más abierto (Half · Quarter · Mes · Semana · Día)
    var pT = $('mg-period-h') && $('mg-period-h').parentNode;
    if (pT) ['mg-period-h', 'mg-period-q', 'mg-period-m', 'mg-period-w', 'mg-period-d'].forEach(function (id) { var b = $(id); if (b) pT.appendChild(b); });
    // El desplegable de período va en Filtrar; se oculta junto con el toggle en Trend view (updateProductoFilterVis_)
    var perF = el('div', 'fb-group');
    perF.id = 'pm-period-f';
    perF.appendChild(el('span', 'fb-lbl', 'Período'));
    perF.appendChild(msPeriod);
    function syncPer() { perF.style.display = fbPeriod.style.display === 'none' ? 'none' : 'flex'; }
    if (typeof W.updateProductoFilterVis_ === 'function') {
      var origVis = W.updateProductoFilterVis_;
      W.updateProductoFilterVis_ = function () { var r = origVis.apply(this, arguments); syncPer(); return r; };
    }

    // Goal: "Baseline comparado contra"
    var gl = goalG.querySelector('.fb-lbl');
    if (gl) gl.textContent = 'Baseline comparado contra';
    // Organic: YES primero; la nota del TC de tooltip (a la vista solo si hay error)
    var yesB = orgT.querySelector('[data-o="yes"]');
    if (yesB) orgT.insertBefore(yesB, orgT.firstChild);
    var orgG = popRow(orgT);
    if (orgG) orgG.appendChild(orgNote);
    function syncOrgTip() { if (orgG) orgG.title = orgNote.textContent || ''; }
    if (typeof W._syncOrganicUI_ === 'function') {
      var origSync = W._syncOrganicUI_;
      W._syncOrganicUI_ = function () { var r = origSync.apply(this, arguments); syncOrgTip(); return r; };
    }
    // Escala → "Unidades", como el Accounting
    var scaleG = popRow(scaleT), sl = scaleG && scaleG.querySelector('.fb-lbl');
    if (sl) sl.textContent = 'Unidades';

    var clear = el('button', 'pm-clear', 'Limpiar');
    clear.type = 'button';
    clear.title = 'Saca los filtros de período, país, producto, partner, canal, tipo, millas, viaje y gateway';
    clear.addEventListener('click', function () { if (typeof W._clearSharedFilters_ === 'function') W._clearSharedFilters_(); });

    var left = el('div', 'pm-pl');
    left.appendChild(el('span', 'pm-pl-t', '¿Qué querés ver?'));
    left.appendChild(el('span', 'pm-pl-h', 'País, canal o producto ("html sin brasil", "b2b2c mexico") y Enter. "limpiar" saca los filtros.'));
    var mid = el('div', 'pm-pm');
    mid.appendChild(row('Escenario', [goalG]));
    mid.appendChild(row('Abrir por', [fbPeriod, popRow(yearT)]));
    mid.appendChild(row('Mostrar', [orgG, popRow(coiT)]));
    mid.appendChild(row('Formato', [scaleG, el('span', 'pm-il', 'Decimales'), decG]));
    // Como el Accounting y conso: primero los desplegables, el período al final de ellos; después las opciones en chips
    mid.appendChild(row('Filtrar', [$('ms-pais') && $('ms-pais').closest('.fb-group'), $('pnl-produto-row'), $('fg-partner'), $('pnl-canal-row'), $('pnl-tipo-row'), perF, $('pnl-millas-row'),
      $('pnl-viaje-row'), $('pnl-gateway-row'), $('fb-gw-hint'), clear]));
    var panel = el('div', 'pm-panel');
    panel.appendChild(left);
    panel.appendChild(mid);
    lobSw.insertBefore(panel, lobSw.firstChild);
    selRow.style.display = 'none';   // quedó el botón "Filtros" (vacío) y los separadores
    var ofb = document.querySelector('.ofb');
    if (ofb) left.insertBefore(ofb, left.children[1]);
    // Chips de abajo: "Escala" se llama "Unidades", como en el panel
    if (typeof W._activeFilterItems_ === 'function') {
      var origItems = W._activeFilterItems_;
      W._activeFilterItems_ = function () {
        return origItems.apply(this, arguments).map(function (it) { if (/^Escala: /.test(it.l)) it.l = it.l.replace(/^Escala: /, 'Unidades: '); return it; });
      };
    }
    syncPer();
    syncOrgTip();
    if (typeof W._updateStickyOffsets_ === 'function') W._updateStickyOffsets_();
  });
})();

/* Más del panel (2026-12-07, Diego):
 *  1) Millas (Todos / Con millas / Sin millas) y Viaje (Todos / Nacional / Internacional) como desplegables, como País o Partner. Los
 *     chips del dashboard quedan ocultos y el desplegable los usa (elegir una opción = click en su chip: mismo setMillas_ / setViaje_).
 *  2) Sin las cards de Gross Bookings / Net Revenues / FVM / Orders arriba de la tabla (.xkpi-*).
 *  3) "Abrir por" también País y Producto: una columna por país o producto con el total del período elegido (Período ▾; sin elegir =
 *     el FY), con los mismos filtros. El P&L de cada uno lo arma getMGBreakdown (server/gas-extras/pnl-managerial-breakdown.js, cacheado)
 *     y la tabla es la misma del dashboard (_buildMGPanel_, con las columnas en vez de los períodos). Si los países / productos no suman
 *     el total (RG del COI Brasil, filas sin producto) va una columna "Otros / ajustes" con la diferencia, así el Total es el de siempre.
 *     Solo en la pestaña P&L y por mes / quarter / half (Semana y Día no abren así: al elegir País o Producto pasa a Quarter).
 *  4) Leyenda de hasta cuándo hay reales: en el mes en curso, "real hasta el dd/mm + Run Rate desde el dd/mm" (mes_en_curso de getData,
 *     lo escribe "Actualizar managerial"); en Semana / Día, el último día con datos (weekly / daily .hasta).
 */
(function () {
  'use strict';
  var W = window;
  var css = document.createElement('style');
  css.textContent =
    '.xkpi-head,.xkpi-row{display:none!important}' +
    '.pm-sel{appearance:none;-webkit-appearance:none;background:#fff url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'8\' height=\'5\'%3E%3Cpath d=\'M0 0l4 5 4-5z\' fill=\'%236b7280\'/%3E%3C/svg%3E") no-repeat right 12px center;' +
    'border:1px solid var(--border2,#e3def3);border-radius:999px;padding:6px 28px 6px 14px;font-size:11.5px;font-weight:600;font-family:inherit;color:var(--text,#1d1b29);cursor:pointer}' +
    '.pm-sel:hover{border-color:#7C3AED}' +
    '.pm-cdiv{width:1px;align-self:stretch;margin:5px 3px;background:rgba(27,21,51,.14)}' +
    '.pm-ent-on #fb-period .prd-btn.prd-active:not(.pm-ent){background:none;box-shadow:none;color:var(--muted,#6b7280);font-weight:600}' +
    '.pm-note{margin:12px 0 10px;font-size:11.5px;color:var(--muted,#6b7280)}' +
    '#actuals-legend .al-cur{color:var(--muted,#6b7280)}';
  (document.head || document.documentElement).appendChild(css);

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ddmm(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : String(iso || ''); }
  function isWeek() { return typeof W._isWeek_ === 'function' && W._isWeek_(); }
  function tabActive(id) { var t = $(id); return !!(t && t.classList.contains('active')); }

  // ── 1) Chips → desplegable ──
  function chipsAsSelect(wrapId, fnName) {
    var wrap = $(wrapId);
    if (!wrap) return;
    var sel = el('select', 'pm-sel');
    sel.setAttribute('aria-label', wrapId === 'millas-chips' ? 'Millas' : 'Viaje');
    wrap.parentNode.insertBefore(sel, wrap);
    wrap.style.display = 'none';
    function sync() {
      var chips = wrap.querySelectorAll('button');
      sel.innerHTML = '';
      Array.prototype.forEach.call(chips, function (b, i) {
        var o = document.createElement('option');
        o.value = String(i);
        o.textContent = b.textContent;
        if (b.classList.contains('pais-chip-active')) o.selected = true;
        sel.appendChild(o);
      });
    }
    sel.addEventListener('change', function () { var b = wrap.querySelectorAll('button')[+sel.value]; if (b) b.click(); });
    var orig = W[fnName];
    if (typeof orig === 'function') W[fnName] = function () { var r = orig.apply(this, arguments); sync(); return r; };
    sync();
  }

  // ── 3) Abrir por País / Producto ──
  var ENT = null, cache = {}, busy = {};
  try { var ls = localStorage.getItem('pm-ent'); if (ls === 'pais' || ls === 'prod') ENT = ls; } catch (e) { /* sin storage */ }
  var ENT_LBL = { pais: 'País', prod: 'Producto' };
  function msVals(id, onlyChecked) {
    var w = $(id);
    if (!w) return [];
    return [].map.call(w.querySelectorAll('.ms-option:not(.ms-all) input' + (onlyChecked ? ':checked' : '')), function (c) { return c.value; });
  }
  function entItems() {
    var id = ENT === 'pais' ? 'ms-pais' : 'ms-produto';
    var sel = msVals(id, true);
    return sel.length ? sel : msVals(id, false);
  }
  function setEnt(k) {
    ENT = k;
    try { localStorage.setItem('pm-ent', k || ''); } catch (e) { /* sin storage */ }
    if (k && isWeek() && typeof W.setMGPeriod === 'function') { W.setMGPeriod('quarter'); ENT = k; }   // Semana / Día no abren por país / producto
    syncEntUI();
    if (typeof W._mgRefreshViews_ === 'function') W._mgRefreshViews_();
  }
  function syncEntUI() {
    var on = !!ENT && !isWeek();
    document.body.classList.toggle('pm-ent-on', on);
    ['pais', 'prod'].forEach(function (k) { var b = $('pm-ent-' + k); if (b) b.classList.toggle('prd-active', on && ENT === k); });
    var det = tabActive('tab-detalle');   // Detalle ya abre por país: ahí no aplica
    ['pm-ent-div', 'pm-ent-pais', 'pm-ent-prod'].forEach(function (id) { var b = $(id); if (b) b.style.display = det ? 'none' : ''; });
  }
  function request(f, items, key) {
    if (busy[key]) return;
    busy[key] = true;
    W.google.script.run
      .withSuccessHandler(function (r) { cache[key] = r || { items: [] }; delete busy[key]; if (ENT) W.renderManagerialBGTable(); })
      .withFailureHandler(function (e) { cache[key] = { error: (e && e.message) || String(e) }; delete busy[key]; if (ENT) W.renderManagerialBGTable(); })
      .getMGBreakdown(f, ENT, items);
  }
  function hasData(a) { return Object.keys(a || {}).some(function (k) { return Math.abs(a[k] || 0) > 0.5; }); }
  function minus(a, b) { var o = {}; Object.keys(a || {}).forEach(function (k) { o[k] = (a[k] || 0) - ((b || {})[k] || 0); }); return o; }
  function addTo(acc, a) { Object.keys(a || {}).forEach(function (k) { acc[k] = (acc[k] || 0) + (a[k] || 0); }); return acc; }

  function renderEnt() {
    var c = $('mg-tables-container');
    if (!c || !W._data) return;
    var f = W.getFilters(), items = entItems(), lbl = ENT_LBL[ENT];
    var key = ENT + '|' + JSON.stringify(f) + '|' + items.join(',');
    function card(html) { c.innerHTML = '<div class="pnl-card" style="padding:18px;color:var(--muted)">' + html + '</div>'; }
    if (!items.length) return card('Todavía no hay opciones de ' + lbl.toLowerCase() + ' para esta selección.');
    var r = cache[key];
    if (!r) { card('Calculando el P&amp;L por ' + lbl.toLowerCase() + '…'); return request(f, items, key); }
    if (r.error) {
      delete cache[key];
      return card('No se pudo calcular por ' + lbl.toLowerCase() + ': ' + esc(r.error) + ' · <a href="#" onclick="window.renderManagerialBGTable();return false">Reintentar</a>');
    }
    var TOTAL = W.MG_TOTAL_LABEL;
    var periods = W.mgGetPeriods_().filter(function (p) { return p !== TOTAL; }), months = [];
    periods.forEach(function (p) { W.mgPeriodMonths_(p).forEach(function (m) { if (months.indexOf(m) < 0) months.push(m); }); });
    var g = W._managerialGoal, gf = g === 'ly' ? 'ly' : g === 'forecast' ? 'forecast' : 'budget';
    var goalLabel = g === 'ly' ? 'LAST YEAR' : g === 'forecast' ? 'FORECAST' : 'BUDGET';
    var goalNA = (r.items || []).some(function (it) { return it.goal_na; }) && g !== 'ly';
    var agg = {}, goal = {}, cols = [], sumB = {}, sumG = {};
    (r.items || []).forEach(function (it) {
      var b = W.mgAggPeriod_(it.agg, months), gg = W.mgAggPeriod_(it[gf], months);
      if (!hasData(b) && !hasData(gg)) return;
      cols.push(it.label); agg[it.label] = b; goal[it.label] = gg;
      addTo(sumB, b); addTo(sumG, gg);
    });
    // Lo que no está en ninguna columna (RG del COI Brasil, filas sin producto, opciones fuera de la lista): "Otros / ajustes"
    var restB = minus(W.mgAggPeriod_(W._data.agg, months), sumB), restG = minus(W.mgAggPeriod_(W._data[gf], months), sumG);
    // Solo si la diferencia es real (no redondeos): más de USD 1.000 en GB, NR o FVM
    function big(a) { return ['gross_bookings', 'net_revenue', 'npv'].some(function (k) { return Math.abs((a || {})[k] || 0) > 1000; }); }
    if (big(restB) || (!goalNA && big(restG))) { cols.push('Otros / ajustes'); agg['Otros / ajustes'] = restB; goal['Otros / ajustes'] = restG; }
    c.innerHTML = '';
    var per = periods.length === 1 ? periods[0] : periods.length ? periods[0] + ' a ' + periods[periods.length - 1] : '';
    var note = el('div', 'pm-note');
    note.innerHTML = 'Abierto por <b>' + lbl.toLowerCase() + '</b>: cada columna es el total de ' + esc(per || 'el año') +
      ' (Período ▾ para elegir). Mismos filtros que el resto del P&amp;L.' + (goalNA ? ' <b>Budget / Forecast no abren con esta selección:</b> usá Last Year.' : '');
    c.appendChild(note);
    var lob = W._activeLob === 'b2b2c' ? 'B2B2C' : 'B2B' + (W._activeCanal === 'may' ? ' · API (MAY)' : W._activeCanal === 'min' ? ' · HTML (MIN)' : '');
    var colsT = cols.concat([TOTAL]), isLast = function (p) { return p === TOTAL; };
    var origGL = W.mgGoalPeriodLabel_;
    W.mgGoalPeriodLabel_ = function (p) { return p; };   // con Goal Last Year no hay "período del año anterior": la columna es el país / producto
    try { W._buildMGPanel_(c, agg, goalNA ? null : goal, lob + ' · por ' + lbl.toLowerCase(), colsT, colsT.length, isLast, goalLabel); }
    finally { W.mgGoalPeriodLabel_ = origGL; }
  }

  // ── 4) Leyenda: hasta cuándo hay reales ──
  function legend() {
    var elL = $('actuals-legend');
    if (!elL || W._vsAccOn) return;
    var old = elL.querySelector('.al-cur');
    if (old) old.remove();
    if (isWeek()) {
      var dW = W._dataW, meta = dW && (dW.weekly || dW.daily);
      if (!meta || !meta.hasta) { elL.style.display = 'none'; return; }
      elL.innerHTML = '<span class="al-item"><span class="al-dot" style="background:#7C3AED"></span>Reales hasta el <strong>' + esc(ddmm(meta.hasta)) + '</strong>' +
        (dW.weekly ? ' · solo semanas completas, de lunes a domingo' : '') + '</span>';
      elL.style.display = 'flex';
      return;
    }
    var m = W._data && W._data.mes_en_curso;
    if (!m || !m.ym || elL.style.display === 'none') return;
    var mes = typeof W._ymToShort === 'function' ? W._ymToShort(m.ym) : m.ym;
    var txt = m.real_hasta
      ? mes + ': real hasta el <strong>' + esc(ddmm(m.real_hasta)) + '</strong> + Run Rate desde el ' + esc(ddmm(m.rr_desde))
      : mes + ': Run Rate todo el mes (todavía sin reales del mes)';
    var s = el('span', 'al-item al-cur');
    s.innerHTML = '<span class="al-dot" style="background:#7C3AED;opacity:.65"></span>' + txt;
    elL.appendChild(s);
  }

  document.addEventListener('DOMContentLoaded', function () {
    chipsAsSelect('millas-chips', '_renderMillasChips_');
    chipsAsSelect('viaje-chips', '_renderViajeChips_');

    // Botones País / Producto al lado de Half · Quarter · Mes · Semana · Día
    var pT = $('mg-period-h') && $('mg-period-h').parentNode;
    if (pT && typeof W._buildMGPanel_ === 'function' && typeof W.renderManagerialBGTable === 'function' && W.google && W.google.script) {
      var d = el('span', 'pm-cdiv');
      d.id = 'pm-ent-div';
      pT.appendChild(d);
      [['pais', 'País', 'Una columna por país, con el total del período elegido'], ['prod', 'Producto', 'Una columna por producto, con el total del período elegido']].forEach(function (o) {
        var b = el('button', 'prd-btn pm-ent', o[1]);
        b.type = 'button';
        b.id = 'pm-ent-' + o[0];
        b.title = o[2];
        b.addEventListener('click', function () { setEnt(o[0]); });
        pT.appendChild(b);
      });
      var origRT = W.renderManagerialBGTable;
      W.renderManagerialBGTable = function () {
        if (!ENT || isWeek() || !W._data) return origRT.apply(this, arguments);
        try { return renderEnt(); } catch (e) { console.warn('[pnl-managerial-panel] abrir por ' + ENT + ':', e); return origRT.apply(this, arguments); }
      };
      // Elegir Half / Quarter / Mes / Semana / Día sale de País / Producto
      ['mg-period-h', 'mg-period-q', 'mg-period-m', 'mg-period-w', 'mg-period-d'].forEach(function (id) {
        var b = $(id);
        if (b) b.addEventListener('click', function () { if (ENT) { ENT = null; try { localStorage.setItem('pm-ent', ''); } catch (e) { /* sin storage */ } syncEntUI(); } }, true);
      });
      ['setMGPeriod', 'switchTab', 'updateProductoFilterVis_'].forEach(function (fn) {
        var o = W[fn];
        if (typeof o === 'function') W[fn] = function () { var r = o.apply(this, arguments); syncEntUI(); return r; };
      });
      syncEntUI();
    }

    // Leyenda: después de la del dashboard y cuando llegan las semanas / días
    ['updateActualsLegend', 'renderManagerialBGTable', 'render'].forEach(function (fn) {
      var o = W[fn];
      if (typeof o === 'function') W[fn] = function () { var r = o.apply(this, arguments); try { legend(); } catch (e) { /* leyenda opcional */ } return r; };
    });
  });
})();
