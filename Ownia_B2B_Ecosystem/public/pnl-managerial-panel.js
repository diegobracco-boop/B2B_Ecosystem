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
