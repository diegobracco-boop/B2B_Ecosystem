/* P&L Dashboard (Hub) en Ownia — gráfico de evolución con el diseño del "EVOLUTIVO MENSUAL" de las Slides (2026-12-10, pedido de antonella.difranco).
 * Reemplaza el gráfico de barras de Chart.js de la sección de evolución (Gross Bookings / Net Revenue / Operating Contribution + tabla "YoY por País")
 * por el panel de hub-slides.js (omPanel): tres barras por mes (LY gris, Baseline violeta —rayada en los meses de Run Rate— y Budget violeta claro,
 * negativos debajo del cero), etiqueta en cada barra, fila "YoY %" debajo y, a la derecha, el cierre del FY (Baseline, Budget y LY).
 *
 * No calcula datos propios: lee la misma evolución del Hub (_state.evo, la que dibuja Chart.js) y se redibuja cada vez que el Hub llama a renderEvo
 * (cambio de métrica, período, filtros, Organic). Las pestañas GB / NR / OC y el badge del título siguen siendo las del Hub.
 * El canvas original queda en el DOM, fuera de pantalla: lo siguen usando el export de las slides de cierre y el resto del Hub.
 * Se saca de la vista (no del código): selector M/Q/H/Y (el panel es siempre mensual del año fiscal), "Incluir Last Year" (el LY va siempre) y la
 * tabla "YoY por País" (el YoY total va en la fila de abajo; el detalle por país sigue en el Hub de Apps Script).
 * Mantener en sintonía con omPanel de hub-slides.js: es una copia adaptada (lee _state.evo en vez de las series de las slides).
 */
(function () {
  'use strict';
  var W = window;
  var MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  var OM_C = { ly: '#d9dbe0', base: '#5626e9', bud: '#c4b8f7' };

  var css = document.createElement('style');
  css.textContent = [
    '.evo-card .gran-toggle,.evo-card #evo-ly-mode,.evo-card label[title^="Superpone"],#evo-ctry-table,#evo-yoy-table{display:none!important}',
    '.evo-card.ohn-om-on .evo-wrap{position:absolute;left:-10000px;top:0;width:1100px;height:320px;visibility:hidden;pointer-events:none}',
    '#ohn-om{font-family:Poppins,-apple-system,"Segoe UI",sans-serif}',
    '#ohn-om .hs-om{display:block;width:100%;height:auto;margin-top:4px}',
    '#ohn-om .hs-omleg{display:flex;gap:18px;align-items:center;font-size:12.5px;color:#55555c;margin-top:2px}',
    '#ohn-om .hs-omi{display:inline-block;width:11px;height:11px;border-radius:2px;margin-right:6px;vertical-align:-1px}',
    '#ohn-om .hs-omu{margin-left:auto;color:#8e8e93;font-size:11.5px}',
    '#ohn-om .hs-omv{font-size:10.5px;letter-spacing:-.2px;font-weight:700;text-anchor:middle;fill:#1d1d1f}',
    '#ohn-om .hs-omb{font-size:9.5px;letter-spacing:-.2px;text-anchor:middle;fill:#8e8e93}',
    '#ohn-om .hs-omm{font-size:13px;font-weight:600;text-anchor:middle;fill:#1d1d1f}#ohn-om .hs-omrr{fill:#6e6e73;font-weight:400}',
    '#ohn-om .hs-omr{font-size:13.5px;font-weight:700;text-anchor:middle;fill:#6e6e73}#ohn-om .hs-omr.hs-up{fill:#1a9e5a}#ohn-om .hs-omr.hs-dn{fill:#d4373a}#ohn-om .hs-omrb{font-size:15px}',
    '#ohn-om .hs-oml{font-size:13px;font-weight:700;fill:#4300d2}#ohn-om .hs-omt{font-size:14.5px;font-weight:800;fill:#1d1d1f}',
    '#ohn-om .hs-omfl{font-size:18px;font-weight:600;text-anchor:middle;fill:#a1a1a8}#ohn-om .hs-omfu{fill:#1a9e5a;font-weight:700}#ohn-om .hs-omfd{fill:#d4373a;font-weight:700}',
    '#ohn-om .hs-omfh{font-size:16px;font-weight:700;text-anchor:middle;fill:#4300d2}#ohn-om .hs-omfv{font-size:30px;font-weight:700;text-anchor:middle;fill:#4300d2}',
    '#ohn-om .hs-omfb{font-size:22px;font-weight:600;text-anchor:middle;fill:#8e8e93}#ohn-om .hs-omfs{font-size:10.5px;text-anchor:middle;fill:#8e8e93}',
    '#ohn-om .hs-omn{font-size:11px;color:#8e8e93;margin-top:4px}'
  ].join('');
  document.head.appendChild(css);

  function pc(v, d) { return isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 0 : d) + '%' : 'n/d'; }
  function cls(v) { return !isFinite(v) ? '' : v >= 0 ? 'hs-up' : 'hs-dn'; }
  function monthLabel(ym) { var p = ym.split('-'); return MES[+p[1] - 1] + " '" + p[0].slice(2); }
  function yoyOf(x) { return x && x.ly > 0 && x.yoyN != null && isFinite(x.yoyN) ? (x.yoyN / x.ly - 1) * 100 : NaN; }
  function range(a, b) { var o = []; for (var i = a; i <= b; i++) o.push(i); return o; }
  function agg(arr, idx) {
    var o = { act: 0, bud: 0, ly: 0, yoyN: 0, yoyOk: true };
    idx.forEach(function (i) {
      var x = arr[i]; if (!x) return;
      o.act += x.act; o.bud += x.bud; o.ly += x.ly;
      if (x.yoyN == null || !isFinite(x.yoyN)) o.yoyOk = false; else o.yoyN += x.yoyN;
    });
    o.yoy = o.ly > 0 && o.yoyOk ? (o.yoyN / o.ly - 1) * 100 : NaN;
    o.vsPct = o.bud ? (o.act / o.bud - 1) * 100 : NaN;
    return o;
  }

  // _state.evo → [{act, bud, ly, yoyN}] x 12 meses del FY. act = real, o Run Rate en los meses sin real (Baseline).
  // yoyN: el valor a TC del año anterior (actualsYoY / runRateYoY, solo con Organic); si no viene, el mismo valor que se muestra.
  function series(d, m, P) {
    return P.map(function (ym) {
      var i = d.periods.indexOf(ym);
      if (i < 0) return { act: 0, bud: 0, ly: 0, yoyN: null, empty: true };
      var a = m.actuals ? m.actuals[i] : null, rr = m.runRate ? m.runRate[i] : null;
      var hasA = a !== null && a !== undefined, hasR = rr !== null && rr !== undefined;
      var val = hasA ? a : hasR ? rr : 0, y = val;
      if (m.actualsYoY) y = hasA ? m.actualsYoY[i] : (m.runRateYoY && hasR ? m.runRateYoY[i] : val);
      return { act: val, bud: (m.budget && m.budget[i]) || 0, ly: (m.lastYear && m.lastYear[i]) || 0, yoyN: y };
    });
  }

  function omPanel(k, arr, lbl, ci, P) {
    var Wc = 1208, x0 = 112, fyW = 116, slot = (Wc - x0 - fyW) / 12, top = 30, bot = 164, Hs = bot + 52, bw = Math.min(22, slot * 0.27);
    var vals = [0]; arr.forEach(function (x) { vals.push(x.act, x.bud, x.ly); });
    var mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals), span = (mx - mn) || 1;
    var dec = Math.max(Math.abs(mx), Math.abs(mn)) < 2e6 ? 2 : 1;
    var fm = function (v) { var m = v / 1e6; return (m < 0 ? '−' : '') + Math.abs(m).toFixed(dec); };
    var pb = mn < 0 ? 14 : 0, y = function (v) { return top + (mx - v) / span * (bot - pb - top); };
    var hid = 'ohnh-' + k;
    var svg = '<svg viewBox="0 0 ' + Wc + ' ' + Hs + '" class="hs-om"><defs><pattern id="' + hid + '" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">' +
      '<rect width="6" height="6" fill="#efeafd"/><line x1="0" y1="0" x2="0" y2="6" stroke="' + OM_C.base + '" stroke-width="3"/></pattern></defs>';
    svg += '<rect x="' + (Wc - fyW + 6) + '" y="0" width="' + (fyW - 6) + '" height="' + Hs + '" rx="8" fill="#f6f4fe"/>';
    svg += '<text x="4" y="16" class="hs-oml hs-omt">' + lbl + '</text>';
    svg += '<line x1="' + x0 + '" x2="' + (Wc - fyW) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" stroke="#c9c9d2"/>';
    function bar(x, v, fill, extra) {
      var yv = y(v), y0 = y(0);
      return '<rect x="' + x.toFixed(1) + '" y="' + Math.min(yv, y0).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Math.abs(yv - y0)).toFixed(1) + '" rx="2" fill="' + fill + '"' + (extra || '') + '/>';
    }
    arr.forEach(function (x, i) {
      var cx = x0 + slot * i + slot / 2, proj = i > ci, xb = cx - bw / 2;
      svg += bar(xb - bw - 2, x.ly, OM_C.ly);
      svg += bar(xb, x.act, proj ? 'url(#' + hid + ')' : OM_C.base, proj ? ' stroke="' + OM_C.base + '" stroke-width="1"' : '');
      svg += bar(xb + bw + 2, x.bud, OM_C.bud);
      var y0 = y(0);
      [[xb - bw - 2, x.ly, 'hs-omb'], [xb, x.act, 'hs-omv'], [xb + bw + 2, x.bud, 'hs-omb']].forEach(function (b) {
        var yv = y(b[1]);
        svg += '<text x="' + (b[0] + bw / 2).toFixed(1) + '" y="' + (b[1] < 0 ? Math.max(yv, y0) + 12 : Math.min(yv, y0) - 4).toFixed(1) + '" class="' + b[2] + '">' + fm(b[1]) + '</text>';
      });
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (bot + 17) + '" class="hs-omm' + (proj ? ' hs-omrr' : '') + '">' + monthLabel(P[i]) + '</text>';
      var v = yoyOf(x);
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (bot + 44) + '" class="hs-omr ' + cls(v) + '">' + (isFinite(v) && Math.abs(v) < 1000 ? pc(v) : 'n/d') + '</text>';
    });
    var fx = Wc - fyW / 2 + 3, fy = agg(arr, range(0, 11)), okY = isFinite(fy.yoy) && Math.abs(fy.yoy) < 1000, okB = fy.bud > 0 && isFinite(fy.vsPct);
    svg += '<text x="' + fx + '" y="' + (top + 8) + '" class="hs-omfh">' + "FY'" + P[11].slice(2, 4) + '</text>';
    svg += '<text x="' + fx + '" y="' + (top + 40) + '" class="hs-omfv">' + fm(fy.act) + '</text><text x="' + fx + '" y="' + (top + 54) + '" class="hs-omfs">Baseline</text>';
    svg += '<text x="' + fx + '" y="' + (top + 80) + '" class="hs-omfb">' + fm(fy.bud) + '</text><text x="' + fx + '" y="' + (top + 93) + '" class="hs-omfs">Budget' +
      (okB ? ' · <tspan class="' + (fy.vsPct >= 0 ? 'hs-omfu' : 'hs-omfd') + '">' + pc(fy.vsPct) + '</tspan>' : '') + '</text>';
    svg += '<text x="' + fx + '" y="' + (top + 116) + '" class="hs-omfl">' + fm(fy.ly) + '</text><text x="' + fx + '" y="' + (top + 128) + '" class="hs-omfs">LY</text>';
    svg += '<text x="' + fx + '" y="' + (bot + 17) + '" class="hs-omm">FY</text>';
    svg += '<text x="' + fx + '" y="' + (bot + 44) + '" class="hs-omr hs-omrb ' + (okY ? cls(fy.yoy) : '') + '">' + (okY ? pc(fy.yoy) : 'n/d') + '</text>';
    svg += '<text x="4" y="' + (bot + 44) + '" class="hs-oml">YoY %</text>';
    svg += '<line x1="4" x2="' + (Wc - fyW) + '" y1="' + (bot + 26) + '" y2="' + (bot + 26) + '" stroke="#ece7fd"/></svg>';
    return svg;
  }

  function draw() {
    var st = W._state, d = st && st.evo, FY = W.FY_MONTHS, card = document.querySelector('.evo-card');
    if (!card || !d || !d.periods || !d.metrics || !FY || FY.length < 12) return;
    var m = d.metrics.filter(function (x) { return x.id === st.evoMetric; })[0];
    if (!m) return;
    var host = document.getElementById('ohn-om');
    if (!host) {
      host = document.createElement('div');
      host.id = 'ohn-om';
      var wrap = card.querySelector('.evo-wrap');
      card.insertBefore(host, wrap);
    }
    card.classList.add('ohn-om-on');
    var last = st.filters && st.filters.lastActuals, ci = last ? FY.indexOf(last) : -1;
    if (last && ci < 0 && last >= FY[11]) ci = 11;
    var arr = series(d, m, FY);
    var hatch = 'background:repeating-linear-gradient(45deg,' + OM_C.base + ' 0 2px,#efeafd 2px 4.5px);outline:1px solid ' + OM_C.base;
    host.innerHTML = '<div class="hs-omleg"><span><i class="hs-omi" style="background:' + OM_C.ly + '"></i>LY</span>' +
      '<span><i class="hs-omi" style="background:' + OM_C.base + '"></i>Baseline · real</span><span><i class="hs-omi" style="' + hatch + '"></i>Baseline · Run Rate</span>' +
      '<span><i class="hs-omi" style="background:' + OM_C.bud + '"></i>Budget</span><span class="hs-omu">USD $M</span></div>' +
      omPanel(st.evoMetric, arr, m.label || 'Evolución', ci, FY) +
      '<div class="hs-omn">YoY = real vs mismo mes del año anterior' + (st.organic ? ' (Organic: el real a TC del año anterior)' : '') +
      ' · FY = real + Run Rate; Budget % = Baseline / Budget − 1 · n/d: base negativa o cero</div>';
  }

  W.__ohnEvoOm = draw;   // para probar desde la consola
  function hook() {
    if (typeof W.renderEvo !== 'function' || W.renderEvo.__ohnOm) return false;
    var orig = W.renderEvo;
    W.renderEvo = function () {
      var r = orig.apply(this, arguments);
      try { draw(); } catch (e) { console.warn('[hub-evo-om]', e); }
      return r;
    };
    W.renderEvo.__ohnOm = true;
    try { draw(); } catch (e) { console.warn('[hub-evo-om]', e); }
    return true;
  }
  if (!hook()) document.addEventListener('DOMContentLoaded', function () { hook(); });
  window.addEventListener('load', function () { hook(); });
})();
