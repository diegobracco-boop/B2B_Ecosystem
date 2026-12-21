/* P&L Dashboard (Hub) en Ownia — "Histórico": evolutivo multi-año desde el consolidador (2026-12-21, pedido #397: FY23 a FY27).
 * Botón "Histórico" en la barra fija (al lado de "Filtros") que abre un panel encima del Hub con:
 *  - totales por año fiscal (FY23 … FY en curso) de Gross Bookings, Net Revenue y Operating Contribution, con el YoY;
 *  - el evolutivo mes a mes (abril primero), una línea por año, de la métrica elegida;
 *  - selectores de LoB, versión (AS REPORTED por defecto; BIMO, PPA…) y medida (nominal, organic vs BGT, organic vs LY: las de conso).
 * Los datos NO vienen del Hub ni viven en la memoria de la app: GET /pnl-historia (server/index.js → pnl-fuente.js, historia) hace una consulta
 * sumada a la tabla y el servidor la guarda acotada hasta que conso publica otra versión. La primera vez tarda unos segundos.
 * OC = Net Revenues + Cost of Revenue + Sales & Marketing (nivel 3 de la tabla). Sin los ajustes propios del P&L Accounting (API B2B-MAY,
 * Reverso AxI…), así que el año en curso y el LY pueden diferir un poco del resto del Hub: el panel lo aclara.
 * El año en curso es el escenario ACT de la tabla: actuals cerrados + run rate en los meses abiertos.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  var BASE = String((script && script.src) || '').split('/_gas/')[0].replace(/^https?:\/\/[^/]+/, '');
  var MES = { 4: 'Abr', 5: 'May', 6: 'Jun', 7: 'Jul', 8: 'Ago', 9: 'Sep', 10: 'Oct', 11: 'Nov', 12: 'Dic', 1: 'Ene', 2: 'Feb', 3: 'Mar' };
  var ORDEN = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];
  var N3 = ['Gross Bookings', 'Net Revenues', 'Cost of Revenue', 'Sales & Marketing'];
  var METRICAS = [['gb', 'Gross Bookings'], ['nr', 'Net Revenue'], ['oc', 'Operating Contribution']];
  var MEDIDAS = [['valor', 'Nominal'], ['organic_vs_bgt', 'Organic vs BGT'], ['organic_vs_ly', 'Organic vs LY']];
  var LOBS = [['B2B,B2B2C', 'B2B + B2B2C'], ['B2B', 'B2B'], ['B2B2C', 'B2B2C'], ['B2C', 'B2C']];
  var COLORES = ['#d9dbe0', '#b9b2e8', '#8f7fe0', '#6b52e6', '#4300d2', '#1d1d1f'];
  var st = { lob: 'B2B,B2B2C', version: 'AS REPORTED', medida: 'valor', metrica: 'gb', opciones: null, datos: {}, cargando: false, error: '' };

  var css = document.createElement('style');
  css.textContent = [
    '.ohn-hist-btn{border:1px solid #d6d0f5;background:#fff;color:#4300d2;font:600 12px Poppins,sans-serif;border-radius:8px;padding:5px 10px;cursor:pointer;white-space:nowrap}',
    '#ohn-hist{position:fixed;inset:0;z-index:9000;background:rgba(20,16,40,.35);display:flex;align-items:flex-start;justify-content:center;padding:60px 16px;overflow:auto;font-family:Poppins,-apple-system,"Segoe UI",sans-serif}',
    '#ohn-hist[hidden]{display:none}',
    '#ohn-hist .hh-card{background:#fff;border-radius:14px;max-width:1100px;width:100%;padding:18px 22px;box-shadow:0 12px 40px rgba(0,0,0,.2)}',
    '#ohn-hist .hh-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}',
    '#ohn-hist h2{font-size:17px;margin:0 auto 0 0;color:#1d1d1f}',
    '#ohn-hist select{font:500 12px Poppins,sans-serif;border:1px solid #d6d0f5;border-radius:7px;padding:4px 6px;background:#fff}',
    '#ohn-hist .hh-x{border:0;background:#f1eefc;border-radius:8px;font:700 13px Poppins,sans-serif;padding:5px 11px;cursor:pointer}',
    '#ohn-hist .hh-seg{display:inline-flex;gap:2px;padding:2px;border-radius:8px;background:#f1eefc}',
    '#ohn-hist .hh-seg button{border:0;background:transparent;font:600 11.5px Poppins,sans-serif;color:#55555c;padding:4px 10px;border-radius:6px;cursor:pointer}',
    '#ohn-hist .hh-seg button.on{background:#5626e9;color:#fff}',
    '#ohn-hist table{border-collapse:collapse;width:100%;font-size:12.5px;margin:8px 0 12px}',
    '#ohn-hist th,#ohn-hist td{padding:5px 8px;text-align:right;border-bottom:1px solid #eee}',
    '#ohn-hist th:first-child,#ohn-hist td:first-child{text-align:left}',
    '#ohn-hist .up{color:#1a9e5a}#ohn-hist .dn{color:#d4373a}#ohn-hist .mut{color:#8e8e93}',
    '#ohn-hist .hh-note{font-size:11px;color:#8e8e93;margin-top:6px;line-height:1.45}',
    '#ohn-hist .hh-err{color:#d4373a;font-size:12.5px;margin:8px 0}',
    '#ohn-hist .hh-leg{display:flex;gap:14px;flex-wrap:wrap;font-size:11.5px;color:#55555c}',
    '#ohn-hist .hh-leg i{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:5px;vertical-align:3px}'
  ].join('');
  document.head.appendChild(css);

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtM(v) { return isFinite(v) ? (v / 1e6).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–'; }
  function pct(a, b) { return b && isFinite(a) && isFinite(b) ? (a - b) / Math.abs(b) * 100 : NaN; }
  function pctHtml(v) { return isFinite(v) ? '<span class="' + (v >= 0 ? 'up' : 'dn') + '">' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span>' : '<span class="mut">–</span>'; }

  function getJson(path) {
    return fetch(BASE + path, { credentials: 'same-origin' }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; });
    });
  }

  function claveDatos() { return st.version + '|' + st.lob; }
  function cargar() {
    var k = claveDatos();
    if (st.datos[k]) return render();
    st.cargando = true; st.error = ''; render();
    var filtros = { version: st.version, scenario: 'ACT', lob: st.lob.split(','), 'linea_p&l_-_nivel_3': N3 };
    getJson('/pnl-historia?agrupar=' + encodeURIComponent('year,mes,linea_p&l_-_nivel_3') + '&filtros=' + encodeURIComponent(JSON.stringify(filtros)))
      .then(function (d) { st.datos[k] = d.rows || []; })
      .catch(function (e) { st.error = 'No se pudo leer el histórico: ' + e.message; })
      .then(function () { st.cargando = false; render(); });
  }

  // { 'FY25': { gb: {4: v, …}, nr: {…}, oc: {…} } }
  function armar(rows) {
    var out = {};
    rows.forEach(function (r) {
      var y = r.year, m = r.mes, v = Number(r[st.medida]) || 0, n3 = r['linea_p&l_-_nivel_3'];
      var o = out[y] = out[y] || { gb: {}, nr: {}, oc: {} };
      if (n3 === 'Gross Bookings') o.gb[m] = (o.gb[m] || 0) + v;
      if (n3 === 'Net Revenues') o.nr[m] = (o.nr[m] || 0) + v;
      if (n3 !== 'Gross Bookings') o.oc[m] = (o.oc[m] || 0) + v;
    });
    return out;
  }
  function total(serie) { return ORDEN.reduce(function (s, m) { return s + (serie[m] || 0); }, 0); }

  function tablaHtml(por) {
    var anios = Object.keys(por).sort();
    var h = '<table><thead><tr><th></th>' + anios.map(function (y) { return '<th>' + esc(y) + '</th>'; }).join('') + '</tr></thead><tbody>';
    METRICAS.forEach(function (mt) {
      h += '<tr><td><b>' + mt[1] + '</b> <span class="mut">USD M</span></td>' + anios.map(function (y) { return '<td>' + fmtM(total(por[y][mt[0]])) + '</td>'; }).join('') + '</tr>';
      h += '<tr><td class="mut">YoY</td>' + anios.map(function (y, i) {
        return '<td>' + (i ? pctHtml(pct(total(por[y][mt[0]]), total(por[anios[i - 1]][mt[0]]))) : '<span class="mut">–</span>') + '</td>';
      }).join('') + '</tr>';
    });
    return h + '</tbody></table>';
  }

  function chartHtml(por) {
    var anios = Object.keys(por).sort();
    var W = 1040, H = 280, L = 56, R = 12, T = 12, B = 28;
    var vals = [];
    anios.forEach(function (y) { ORDEN.forEach(function (m) { var v = por[y][st.metrica][m]; if (v != null) vals.push(v); }); });
    if (!vals.length) return '<p class="mut">Sin datos para esta selección.</p>';
    var mn = Math.min(0, Math.min.apply(null, vals)), mx = Math.max(0, Math.max.apply(null, vals));
    if (mx === mn) mx = mn + 1;
    var x = function (i) { return L + i * (W - L - R) / 11; };
    var yv = function (v) { return T + (mx - v) * (H - T - B) / (mx - mn); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto">';
    for (var g = 0; g <= 4; g++) {
      var gv = mn + (mx - mn) * g / 4;
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yv(gv) + '" y2="' + yv(gv) + '" stroke="#eee"/>' +
        '<text x="' + (L - 6) + '" y="' + (yv(gv) + 4) + '" font-size="10.5" text-anchor="end" fill="#8e8e93">' + fmtM(gv) + '</text>';
    }
    ORDEN.forEach(function (m, i) { s += '<text x="' + x(i) + '" y="' + (H - 8) + '" font-size="11" text-anchor="middle" fill="#55555c">' + MES[m] + '</text>'; });
    anios.forEach(function (y, k) {
      var c = COLORES[Math.max(0, COLORES.length - anios.length + k)];
      var pts = [];
      ORDEN.forEach(function (m, i) { var v = por[y][st.metrica][m]; if (v != null) pts.push(x(i).toFixed(1) + ',' + yv(v).toFixed(1)); });
      s += '<polyline fill="none" stroke="' + c + '" stroke-width="' + (k === anios.length - 1 ? 3 : 2) + '" points="' + pts.join(' ') + '"><title>' + esc(y) + '</title></polyline>';
    });
    s += '</svg><div class="hh-leg">' + anios.map(function (y, k) {
      return '<span><i style="background:' + COLORES[Math.max(0, COLORES.length - anios.length + k)] + '"></i>' + esc(y) + '</span>';
    }).join('') + '<span class="mut" style="margin-left:auto">USD M · ' + esc(MEDIDAS.filter(function (m) { return m[0] === st.medida; })[0][1]) + '</span></div>';
    return s;
  }

  function sel(id, opts, val) {
    return '<select id="' + id + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === val ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
  }

  function render() {
    var box = document.getElementById('ohn-hist');
    if (!box || box.hidden) return;
    var versiones = (st.opciones && st.opciones.versiones && st.opciones.versiones.length ? st.opciones.versiones : ['AS REPORTED']).map(function (v) { return [v, v]; });
    var h = '<div class="hh-card"><div class="hh-top"><h2>Histórico · ACT por año fiscal</h2>' +
      sel('hh-lob', LOBS, st.lob) + sel('hh-ver', versiones, st.version) + sel('hh-med', MEDIDAS, st.medida) +
      '<button type="button" class="hh-x" data-x>✕</button></div>';
    if (st.error) h += '<div class="hh-err">' + esc(st.error) + '</div>';
    var rows = st.datos[claveDatos()];
    if (st.cargando && !rows) h += '<p class="mut">Leyendo el consolidador… (la primera vez tarda unos segundos)</p>';
    if (rows) {
      var por = armar(rows);
      h += tablaHtml(por) + '<div class="hh-seg">' + METRICAS.map(function (m) {
        return '<button type="button" data-m="' + m[0] + '" class="' + (m[0] === st.metrica ? 'on' : '') + '">' + m[1] + '</button>';
      }).join('') + '</div>' + chartHtml(por);
    }
    h += '<div class="hh-note">Fuente: tabla del consolidador (escenario ACT; el año en curso incluye el run rate de los meses abiertos). ' +
      'OC = Net Revenue + Cost of Revenue + Sales &amp; Marketing. Sin los ajustes propios del P&amp;L Accounting (API B2B-MAY, Reverso AxI), ' +
      'así que el año en curso y el LY pueden diferir un poco del resto del Hub. Organic: las medidas de conso (a TC de Budget o del año anterior).</div></div>';
    box.innerHTML = h;
    box.querySelector('[data-x]').onclick = cerrar;
    box.querySelector('#hh-lob').onchange = function () { st.lob = this.value; cargar(); };
    box.querySelector('#hh-ver').onchange = function () { st.version = this.value; cargar(); };
    box.querySelector('#hh-med').onchange = function () { st.medida = this.value; render(); };
    box.querySelectorAll('[data-m]').forEach(function (b) { b.onclick = function () { st.metrica = b.dataset.m; render(); }; });
  }

  function abrir() {
    var box = document.getElementById('ohn-hist');
    if (!box) {
      box = document.createElement('div');
      box.id = 'ohn-hist';
      box.addEventListener('click', function (e) { if (e.target === box) cerrar(); });
      document.body.appendChild(box);
    }
    box.hidden = false;
    if (!st.opciones) getJson('/pnl-historia/opciones').then(function (o) { st.opciones = o; render(); }).catch(function () {});
    cargar();
  }
  function cerrar() { var box = document.getElementById('ohn-hist'); if (box) box.hidden = true; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') cerrar(); });

  function montar(intentos) {
    var tools = document.querySelector('#ownia-hubnav .ohn-tools') || document.querySelector('.ohn-tools');
    if (!tools) { if (intentos > 0) setTimeout(function () { montar(intentos - 1); }, 300); return; }
    if (tools.querySelector('.ohn-hist-btn')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ohn-hist-btn';
    b.textContent = 'Histórico';
    b.title = 'Evolutivo FY23 → hoy desde el consolidador (versión y organic a elección)';
    b.onclick = function (ev) { ev.stopPropagation(); abrir(); };
    tools.appendChild(b);
  }
  document.addEventListener('DOMContentLoaded', function () { montar(40); });
})();
