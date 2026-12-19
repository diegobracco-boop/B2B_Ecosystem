// "Fixed Cost" (2026-12-18, Diego): la página de costos fijos de B2B y B2B2C. Los datos los ordena server/fixed-cost.js (GET <base>/fixed-cost/data);
// acá se filtra y se dibuja. Estado en la URL (?lob=&canal=&per=) para compartir una vista entre quienes tienen acceso.
const { shell, escapeHtml } = require('./index-page');

const CSS = `<style>
  .wrap { max-width: 1360px; }
  .fc-home { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 8px; border: 1px solid currentColor; font-size: 12px; font-weight: 600; text-decoration: none; color: var(--text); opacity: .8; }
  .fc-home:hover { opacity: 1; }
  :root { --up: #1db37a; --dn: #f0616d; --ref: #8a8aa3; --c1: #3987e5; --c2: #d95926; --c3: #199e70; }
  :root[data-theme="light"] { --up: #0f8a5f; --dn: #d93a46; --ref: #8e8e93; --c1: #2a78d6; --c2: #eb6834; --c3: #1baf7a; }
  .fc-hero h1 { font-size: clamp(30px, 4.6vw, 44px); font-weight: 600; letter-spacing: -0.03em; line-height: 1.1; }
  .fc-hero p { margin-top: 8px; color: var(--text-2); font-size: 15px; max-width: 80ch; }
  .fc-lock { display: inline-block; vertical-align: middle; margin-left: 12px; letter-spacing: normal; line-height: 1.4; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
    color: var(--text-2); box-shadow: inset 0 0 0 1px var(--line); }
  .fc-bar { position: sticky; top: 0; z-index: 4; display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: end; padding: 14px 0; margin: 18px 0 8px;
    background: var(--bg); border-bottom: 1px solid var(--line); }
  .fc-f { display: flex; flex-direction: column; gap: 4px; }
  .fc-f > label { font-size: 11px; color: var(--text-3); text-transform: uppercase; letter-spacing: .06em; }
  .fc-f select { font: inherit; font-size: 13.5px; color: var(--text); background: var(--tile); border: 1px solid var(--line); border-radius: 9px; padding: 6px 8px; }
  .fc-seg { display: inline-flex; gap: 3px; padding: 3px; border-radius: 999px; background: var(--tile); box-shadow: inset 0 0 0 1px var(--line); }
  .fc-seg button { border: 0; background: transparent; color: var(--text-2); font: inherit; font-size: 13px; cursor: pointer; padding: 5px 13px; border-radius: 999px; }
  .fc-seg button:hover:not(.on) { color: var(--text); background: var(--tile-hover); }
  .fc-seg button.on { background: var(--primary); color: #fff; }
  .fc-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-top: 18px; }
  .fc-kpi { background: var(--tile); border-radius: 16px; padding: 14px 16px; box-shadow: inset 0 0 0 1px var(--line); }
  .fc-kpi .l { font-size: 12px; color: var(--text-3); }
  .fc-kpi .n { font-size: 26px; font-weight: 600; letter-spacing: -0.02em; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .fc-kpi .s { font-size: 12.5px; color: var(--text-2); margin-top: 4px; font-variant-numeric: tabular-nums; }
  .up { color: var(--up); } .dn { color: var(--dn); }
  .fc-sec { margin-top: 34px; }
  .fc-sec > h2 { font-size: 19px; font-weight: 600; letter-spacing: -0.01em; margin-bottom: 4px; }
  .fc-sec > .sub { font-size: 13.5px; color: var(--text-2); margin-bottom: 12px; max-width: 95ch; }
  .fc-card { background: var(--tile); border-radius: 18px; padding: 16px clamp(12px, 2vw, 20px); box-shadow: inset 0 0 0 1px var(--line); min-width: 0; }
  .fc-tools { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: end; margin-bottom: 12px; }
  .fc-tw { overflow-x: auto; }
  .fc-t { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  .fc-t th, .fc-t td { padding: 7px 9px; text-align: right; white-space: nowrap; border-bottom: 1px solid var(--line); }
  .fc-t th { font-size: 11.5px; font-weight: 600; color: var(--text-3); text-transform: uppercase; letter-spacing: .04em; }
  .fc-t .l { text-align: left; }
  .fc-t tr.tot td { font-weight: 600; border-top: 1px solid var(--text-3); }
  .fc-t th.sel, .fc-t td.sel { background: var(--tile-hover); }
  .fc-t td .sm { display: block; font-size: 11px; color: var(--text-3); }
  .fc-note { font-size: 12.5px; color: var(--text-3); margin-top: 12px; max-width: 110ch; }
  .fc-warn { padding: 10px 14px; border-radius: 12px; box-shadow: inset 0 0 0 1px var(--line), inset 3px 0 0 var(--dn); font-size: 13.5px; color: var(--text-2); margin-top: 14px; }
  .fc-lg { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 12.5px; color: var(--text-2); margin-bottom: 8px; align-items: center; }
  .fc-lg i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -1px; margin-right: 6px; }
  .fc-lg i.ln { height: 0; width: 18px; border-radius: 0; border-top: 2px solid; vertical-align: middle; }
  .fc-lg i.d { border-top-style: dashed; }
  .fc-ch { position: relative; }
  .fc-ch svg { display: block; width: 100%; height: auto; overflow: visible; }
  .fc-ch .ax { fill: var(--text-3); font-size: 11px; }
  .fc-ch .gl { stroke: var(--line); }
  .fc-ch .hv { fill: transparent; }
  .fc-ch .hv:hover { fill: var(--tile-hover); opacity: .55; }
  .fc-tip { position: absolute; pointer-events: none; background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px;
    font-size: 12.5px; font-variant-numeric: tabular-nums; box-shadow: 0 6px 24px rgba(0,0,0,.25); z-index: 3; min-width: 210px; display: none; }
  .fc-tip b { display: block; margin-bottom: 4px; }
  .fc-tip div { display: flex; justify-content: space-between; gap: 14px; color: var(--text-2); }
  .fc-load { padding: 40px 0; color: var(--text-3); }
  .fc-mini td .sm, .fc-mini th .sm { display: block; font-size: 11px; font-weight: 400; color: var(--text-3); text-transform: none; letter-spacing: 0; }
  .fc-mini td .sm.up { color: var(--up); } .fc-mini td .sm.dn { color: var(--dn); }
  .fc-t tr.sub td { font-weight: 600; }
  .fc-t tr.grp td { padding-top: 14px; font-weight: 600; color: var(--text-2); }
  .fc-t .ind { padding-left: 16px; color: var(--text-2); }
  .fc-h3 { font-size: 15px; font-weight: 600; margin: 0 0 8px; }
  .fc-h2p { font-size: 19px; font-weight: 600; margin-top: 34px; }
  .fc-lead { margin-top: 18px; background: var(--tile); border-radius: 18px; padding: 18px 22px; box-shadow: inset 0 0 0 1px var(--line), inset 4px 0 0 var(--primary); }
  .fc-lead h2 { font-size: 18px; font-weight: 600; letter-spacing: -0.01em; margin-bottom: 10px; }
  .fc-lead ul { margin: 0; padding-left: 20px; display: grid; gap: 8px; font-size: 15px; line-height: 1.5; max-width: 120ch; }
  .fc-lead li::marker { color: var(--text-3); }
  .fc-lead .fc-note { margin-top: 10px; }
  .fc-drv { display: grid; gap: 2px; }
  .fc-drv-r { display: grid; grid-template-columns: minmax(200px, 300px) 1fr 1fr 70px minmax(110px, 140px); align-items: center; font-size: 13.5px; font-variant-numeric: tabular-nums; padding: 3px 0; }
  .fc-drv-r .lb { padding-right: 12px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .fc-drv-r .lb .tag { font-size: 10.5px; color: var(--text-3); margin-left: 4px; }
  .fc-drv-r .h { height: 18px; display: flex; }
  .fc-drv-r .neg { justify-content: flex-end; border-right: 1px solid var(--text-3); }
  .fc-drv-r .neg i { display: block; height: 100%; background: var(--up); border-radius: 4px 0 0 4px; }
  .fc-drv-r .pos i { display: block; height: 100%; background: var(--dn); border-radius: 0 4px 4px 0; }
  .fc-drv-r .v { text-align: right; font-weight: 600; }
  .fc-drv-r .o { text-align: right; font-size: 12px; color: var(--text-3); }
  .fc-drv-r.hd { font-size: 11.5px; font-weight: 600; color: var(--text-3); text-transform: uppercase; letter-spacing: .04em; border-bottom: 1px solid var(--line); padding-bottom: 6px; margin-bottom: 4px; }
  .fc-drv-r.hd .h, .fc-drv-r.hd span { border: 0; }
  .fc-drv-r.tot { border-top: 1px solid var(--text-3); margin-top: 6px; padding-top: 8px; }
  @media (max-width: 640px) {
    .fc-bar { position: static; }
    .fc-drv-r { grid-template-columns: 1fr 1fr 64px; row-gap: 2px; }
    .fc-drv-r .lb { grid-column: 1 / -1; }
    .fc-drv-r.hd .v { grid-column: 3; }
    .fc-drv-r .o, .fc-drv-r.hd span:not(.lb):not(.v) { display: none; }
  }
  .fc-det { margin-top: 14px; }
  .fc-det > summary { cursor: pointer; font-size: 13.5px; color: var(--text-2); }
  .fc-det > .fc-card { margin-top: 10px; padding: 0; box-shadow: none; }
  .fc-more { margin-top: 30px; border-top: 1px solid var(--line); }
  .fc-more > summary { cursor: pointer; padding: 16px 0 10px; font-size: 18px; font-weight: 600; list-style: none; }
  .fc-more > summary::-webkit-details-marker { display: none; }
  .fc-more > summary::before { content: '▸'; display: inline-block; width: 18px; color: var(--text-3); transition: transform .15s; }
  .fc-more[open] > summary::before { transform: rotate(90deg); }
  .fc-more > summary span { display: block; margin-left: 18px; font-size: 13px; font-weight: 400; color: var(--text-3); }
  .fc-deny { margin: 12vh auto 0; max-width: 520px; text-align: center; }
  .fc-deny h1 { font-size: 28px; font-weight: 600; letter-spacing: -0.02em; }
  .fc-deny p { margin-top: 10px; color: var(--text-2); }
</style>`;

const SCRIPT = String.raw`(function () {
  var CFG = window.FC_CFG, D = null;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var mesLbl = function (f) { return MES[+f.slice(5, 7) - 1] + '-' + f.slice(2, 4); };
  function usd(v) {
    if (v == null || isNaN(v)) return '—';
    var a = Math.abs(v), s = v < 0 ? '-' : '';
    return s + 'US$ ' + num(a) + SUF[S.fmt];
  }
  // Una sola unidad en toda la página, elegible arriba (2026-12-19, Diego): Enteros / K (miles) / M (millones) y 0, 1 o 2 decimales.
  // Un monto que con ese formato se redondea a cero se muestra "—".
  var DIV = { E: 1, K: 1e3, M: 1e6 }, SUF = { E: '', K: ' K', M: ' M' }, UL = function () { return 'US$' + SUF[S.fmt]; };
  var num = function (v) { return (v / DIV[S.fmt]).toLocaleString('es-AR', { minimumFractionDigits: S.dec, maximumFractionDigits: S.dec }); };
  var chico = function (v) { return Math.abs(v) / DIV[S.fmt] < 0.5 * Math.pow(10, -S.dec); };
  // Ejes de los gráficos: siempre compactos (no siguen el selector, para que no se amontonen)
  var ax = function (v) { var a = Math.abs(v), s = v < 0 ? '-' : ''; return a >= 1e6 ? s + (a / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' M' : a >= 1e3 ? s + Math.round(a / 1e3).toLocaleString('es-AR') + ' K' : s + Math.round(a); };
  var m1 = function (v) { if (v == null || isNaN(v) || v === 0) return '—'; if (chico(v)) return '≈0'; return num(v); };
  var k0 = m1;
  var pc = function (v, d) { return v == null || !isFinite(v) ? '—' : v.toLocaleString('es-AR', { minimumFractionDigits: d == null ? 1 : d, maximumFractionDigits: d == null ? 1 : d }) + '%'; };
  // Sin % sobre una base cero o negativa (Capitalized IT, Stock based compensation con reversas): daría -250% "en verde".
  var dpct = function (a, b) { return b > 0 ? (a / b - 1) * 100 : null; };
  // Más costo = peor: un desvío positivo (gasto por encima) va en rojo.
  var cls = function (d) { return d == null ? '' : d > 0.05 ? 'dn' : d < -0.05 ? 'up' : ''; };
  // Color por el signo de la diferencia en US$ (no por el %): así Capitalized IT que capitaliza menos (más costo) sale en rojo.
  var clsD = function (d) { return d == null || Math.abs(d) < 5e4 ? '' : d > 0 ? 'dn' : 'up'; };
  var sg = function (v, f) { return v == null ? '—' : (v > 0 ? '+' : '') + f(v); };
  var dm = function (v) { return v == null || v === 0 ? '—' : chico(v) ? '≈0' : sg(v, m1); };
  var lyDe = function (f) { return (+f.slice(0, 4) - 1) + f.slice(4); };

  // Estado (en la URL)
  var q = new URLSearchParams(location.search);
  var S = { fmt: ({ E: 1, K: 1, M: 1 })[q.get('fmt')] ? q.get('fmt') : 'M', dec: ['0', '1', '2'].indexOf(q.get('dec')) >= 0 ? +q.get('dec') : 1, lob: ['all', 'b2b', 'b2b2c'].indexOf(q.get('lob')) >= 0 ? q.get('lob') : 'all', canal: ['all', 'may', 'min'].indexOf(q.get('canal')) >= 0 ? q.get('canal') : 'all', pais: '', per: q.get('per') || 'ytd', vista: 'real', linea: '', tipo: 'total', xlinea: '', drv: 'bg', open: {} };
  function syncUrl() {
    var p = new URLSearchParams();
    if (S.lob !== 'all') p.set('lob', S.lob); if (S.canal !== 'all' && S.lob === 'b2b') p.set('canal', S.canal);
    if (S.per !== 'ytd') p.set('per', S.per);
    if (S.fmt !== 'M') p.set('fmt', S.fmt); if (S.dec !== 1) p.set('dec', String(S.dec));
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }

  // Meses del año fiscal en curso (abr a mar) y del período. El FY sale del último mes cerrado: no queda fijo en FY27.
  var FY = [], CERR = [], FYN = 27, FYL = 'FY27', FYLL = 'FY26';
  function meses() {
    var u = D.meta.ultimoCerrado, y0 = +u.slice(5, 7) >= 4 ? +u.slice(0, 4) : +u.slice(0, 4) - 1;
    FYN = (y0 + 1) % 100; FYL = 'FY' + FYN; FYLL = 'FY' + (FYN - 1);
    FY = []; for (var i = 0; i < 12; i++) { var m = (3 + i) % 12, y = y0 + (i >= 9 ? 1 : 0); FY.push(y + '-' + ('0' + (m + 1)).slice(-2) + '-01'); }
    CERR = FY.filter(function (f) { return f <= D.meta.ultimoCerrado; });
  }
  function periodo() {
    if (S.per === 'fy') return { meses: FY, label: FYL + ' completo (real + Run Rate)', fy: true };
    if (S.per.indexOf('m:') === 0) return { meses: [S.per.slice(2)], label: mesLbl(S.per.slice(2)) };
    return { meses: CERR, label: 'YTD ' + mesLbl(CERR[0]) + ' a ' + mesLbl(CERR[CERR.length - 1]) };
  }

  // Filas
  var IF = {}, IB = {};
  function okDim(lob, canal, pais, conPais) {
    if (S.lob !== 'all' && lob !== S.lob) return false;
    if (S.lob === 'b2b' && S.canal !== 'all' && canal !== S.canal) return false;
    if (conPais && S.pais && pais !== S.pais) return false;
    return true;
  }
  // Suma de fijos: series = ['act'] / ['act','rr'] / ['bg'] / ['ly']; meses del FY27 (el LY se alinea un año antes). key(r) agrupa.
  function sumFijos(series, ms, key, conPais, linea) {
    var set = {}; ms.forEach(function (f) { set[f] = 1; });
    var out = {};
    D.fijos.rows.forEach(function (r) {
      var s = r[IF.serie]; if (series.indexOf(s) < 0) return;
      var f = s === 'ly' ? (+r[IF.fecha].slice(0, 4) + 1) + r[IF.fecha].slice(4) : r[IF.fecha];
      if (!set[f]) return;
      if (!okDim(r[IF.lob], r[IF.canal], r[IF.pais], conPais !== false)) return;
      if (linea && r[IF.linea] !== linea) return;
      var k = key ? key(r, f) : '_'; out[k] = (out[k] || 0) + r[IF.valor];
    });
    return out;
  }
  function sumBase(series, ms, key, conPais) {
    var set = {}; ms.forEach(function (f) { set[f] = 1; });
    var out = {};
    D.base.rows.forEach(function (r) {
      var s = r[IB.serie]; if (series.indexOf(s) < 0) return;
      var f = s === 'ly' ? (+r[IB.fecha].slice(0, 4) + 1) + r[IB.fecha].slice(4) : r[IB.fecha];
      if (!set[f]) return;
      if (!okDim(r[IB.lob], r[IB.canal], r[IB.pais], conPais !== false)) return;
      var k = key ? key(r, f) : '_'; var a = out[k] || (out[k] = [0, 0]); a[0] += r[IB.nr]; a[1] += r[IB.fvm];
    });
    return out;
  }
  var REAL = function (P) { return P.fy ? ['act', 'rr'] : ['act']; };
  var lineaLbl = function (k) { for (var i = 0; i < D.lineas.length; i++) if (D.lineas[i][0] === k) return D.lineas[i][1]; return k; };

  // Barra de filtros
  function renderBar() {
    var per = '<option value="ytd"' + (S.per === 'ytd' ? ' selected' : '') + '>YTD (abr a ' + esc(mesLbl(D.meta.ultimoCerrado)) + ')</option>' +
      CERR.slice().reverse().map(function (f) { return '<option value="m:' + f + '"' + (S.per === 'm:' + f ? ' selected' : '') + '>' + esc(mesLbl(f)) + '</option>'; }).join('') +
      '<option value="fy"' + (S.per === 'fy' ? ' selected' : '') + '>' + FYL + ' completo (real + RR)</option>';
    var seg = function (k, opts) { return '<div class="fc-seg" role="tablist">' + opts.map(function (o) { return '<button type="button" data-' + k + '="' + o[0] + '" class="' + (S[k] === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>'; };
    $('fc-bar').innerHTML =
      '<div class="fc-f"><label>LoB</label>' + seg('lob', [['all', 'B2B + B2B2C'], ['b2b', 'B2B'], ['b2b2c', 'B2B2C']]) + '</div>' +
      (S.lob === 'b2b' ? '<div class="fc-f"><label>Canal</label>' + seg('canal', [['all', 'Total'], ['may', 'API'], ['min', 'HTML']]) + '</div>' : '') +
      '<div class="fc-f"><label for="fc-per">Período</label><select id="fc-per">' + per + '</select></div>' +
      '<div class="fc-f"><label>Números</label>' + seg('fmt', [['E', 'Enteros'], ['K', 'K (miles)'], ['M', 'M (millones)']]) + '</div>' +
      '<div class="fc-f"><label>Decimales</label>' + seg('dec', [[0, '0'], [1, '1'], [2, '2']]) + '</div>';
  }

  // KPIs
  function renderKpis(P) {
    var real = sumFijos(REAL(P), P.meses)._ || 0, bg = sumFijos(['bg'], P.meses)._ || 0, ly = sumFijos(['ly'], P.meses)._ || 0;
    var b = sumBase(REAL(P), P.meses)._ || [0, 0], bb = sumBase(['bg'], P.meses)._ || [0, 0], bl = sumBase(['ly'], P.meses)._ || [0, 0];
    var fyR = sumFijos(['act', 'rr'], FY)._ || 0, fyB = sumFijos(['bg'], FY)._ || 0;
    var pNR = b[0] ? real / b[0] * 100 : null, pNRb = bb[0] ? bg / bb[0] * 100 : null, pNRl = bl[0] ? ly / bl[0] * 100 : null;
    var pF = b[1] ? real / b[1] * 100 : null, pFb = bb[1] ? bg / bb[1] * 100 : null;
    var dB = dpct(real, bg), dL = dpct(real, ly);
    var pp = function (a, c) { return a == null || c == null ? '—' : (a - c > 0 ? '+' : '') + (a - c).toLocaleString('es-AR', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' pp'; };
    return '<div class="fc-kpis">' +
      '<div class="fc-kpi"><div class="l">Costos fijos</div><div class="n">' + usd(real) + '</div><div class="s">Budget ' + usd(bg) + ' · LY ' + usd(ly) + '</div></div>' +
      '<div class="fc-kpi"><div class="l">vs Budget</div><div class="n ' + clsD(real - bg) + '">' + sg(real - bg, usd) + '</div><div class="s ' + clsD(real - bg) + '">' + sg(dB, pc) + '</div></div>' +
      '<div class="fc-kpi"><div class="l">vs año anterior</div><div class="n ' + clsD(real - ly) + '">' + sg(real - ly, usd) + '</div><div class="s ' + clsD(real - ly) + '">' + sg(dL, pc) + '</div></div>' +
      '<div class="fc-kpi"><div class="l">Peso sobre el NR</div><div class="n">' + pc(pNR) + '</div><div class="s">Budget ' + pc(pNRb) + ' (' + pp(pNR, pNRb) + ') · LY ' + pc(pNRl) + '</div></div>' +
      '<div class="fc-kpi"><div class="l">Peso sobre el FVM</div><div class="n">' + pc(pF) + '</div><div class="s">Budget ' + pc(pFb) + ' (' + pp(pF, pFb) + ')</div></div>' +
      '<div class="fc-kpi"><div class="l">' + FYL + ' proyectado (real + RR)</div><div class="n">' + usd(fyR) + '</div><div class="s ' + clsD(fyR - fyB) + '">vs Budget ' + sg(fyR - fyB, usd) + ' (' + sg(dpct(fyR, fyB), pc) + ')</div></div>' +
      '</div>';
  }

  // Por línea: real contra budget y contra el año anterior, agrupadas en dentro / debajo del OC
  function renderMatriz(P) {
    var key = function (r) { return r[IF.linea]; };
    var R = sumFijos(REAL(P), P.meses, key, false), B = sumFijos(['bg'], P.meses, key, false), L = sumFijos(['ly'], P.meses, key, false);
    var con = function (l) { return Math.abs(R[l[0]] || 0) >= 500 || Math.abs(B[l[0]] || 0) >= 500 || Math.abs(L[l[0]] || 0) >= 500; };
    var fila = function (lbl, r, b, l, c) {
      var dp = function (x, y) { return Math.abs(y) < 5e4 ? null : dpct(x, y); }, db = dp(r, b), dl = dp(r, l);   // sin % sobre bases chicas
      return '<tr' + (c ? ' class="' + c + '"' : '') + '><td class="l">' + lbl + '</td><td><b>' + m1(r) + '</b></td><td>' + m1(b) + '</td><td class="' + clsD(r - b) + '">' + dm(r - b) + '</td><td class="' + clsD(r - b) + '">' + sg(db, pc) + '</td>' +
        '<td>' + m1(l) + '</td><td class="' + clsD(r - l) + '">' + dm(r - l) + '</td><td class="' + clsD(r - l) + '">' + sg(dl, pc) + '</td></tr>';
    };
    var sum = function (M, ls) { var t = 0; ls.forEach(function (l) { t += M[l[0]] || 0; }); return t; };
    var bloque = function (titulo, ls) {
      ls = ls.filter(con); if (!ls.length) return '';
      return ls.map(function (l) { return fila('<span class="ind">' + esc(l[1]) + '</span>', R[l[0]] || 0, B[l[0]] || 0, L[l[0]] || 0); }).join('') +
        fila(titulo, sum(R, ls), sum(B, ls), sum(L, ls), 'sub');
    };
    var dentro = D.lineas.filter(function (l) { return !l[2]; }), debajo = D.lineas.filter(function (l) { return l[2]; });
    return '<div class="fc-card"><div class="fc-tw"><table class="fc-t"><thead><tr><th class="l">Línea · ' + UL() + '</th><th>Real</th><th>Budget</th><th>Dif.</th><th>%</th><th>Año anterior</th><th>Dif.</th><th>%</th></tr></thead><tbody>' +
      bloque('Dentro del OC', dentro) + bloque('Debajo del OC', debajo) +
      fila('Total costos fijos', sum(R, D.lineas), sum(B, D.lineas), sum(L, D.lineas), 'tot') + '</tbody></table></div>' +
      '<p class="fc-note">' + esc(P.label) + '. Diferencia = real menos budget / año anterior; en rojo, gasto por encima.</p></div>';
  }

  // Evolución mensual FY27
  function renderEvo() {
    var opts = '<option value="">Todas las líneas</option>' + D.lineas.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (S.linea === x[0] ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('');
    return '<div class="fc-card"><div class="fc-tools"><div class="fc-f"><label for="fc-linea">Línea</label><select id="fc-linea">' + opts + '</select></div></div>' +
      '<div class="fc-lg"><span><i style="background:var(--c1)"></i>Real</span><span><i style="background:var(--c1);opacity:.4"></i>Run Rate</span>' +
      '<span><i class="ln d" style="border-color:var(--ref)"></i>Budget</span><span><i class="ln" style="border-color:var(--c2)"></i>Año anterior</span></div>' +
      '<div class="fc-ch" id="fc-evo"></div><div class="fc-tw" id="fc-evo-t"></div></div>';
  }
  function serieMes(series, linea) { return sumFijos(series, FY, function (r, f) { return f; }, true, linea); }
  function drawEvo() {
    var box = $('fc-evo'); if (!box) return;
    var A = serieMes(['act', 'rr'], S.linea), B = serieMes(['bg'], S.linea), L = serieMes(['ly'], S.linea);
    var W = Math.max(box.clientWidth, 320), H = 280, m = { l: 64, r: 12, t: 12, b: 28 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    var vals = []; FY.forEach(function (f) { vals.push(A[f] || 0, B[f] || 0, L[f] || 0); });
    var lo = Math.min(0, Math.min.apply(null, vals)), hi = Math.max.apply(null, vals.concat([1])) * 1.08;
    var y = function (v) { return m.t + ih - (v - lo) / (hi - lo) * ih; };
    var bw = iw / 12, x = function (i) { return m.l + bw * i + bw / 2; };
    var ticks = 4, g = '';
    for (var t = 0; t <= ticks; t++) { var v = lo + (hi - lo) * t / ticks; g += '<line class="gl" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="ax" x="' + (m.l - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + ax(v) + '</text>'; }
    var bars = '', lab = '';
    FY.forEach(function (f, i) {
      var v = A[f] || 0, h = Math.abs(y(v) - y(0)), top = Math.min(y(v), y(0)), w = Math.min(bw * 0.56, 46);
      var rr = f > D.meta.ultimoCerrado;
      if (v) bars += '<rect x="' + (x(i) - w / 2) + '" y="' + top + '" width="' + w + '" height="' + Math.max(h, 1) + '" rx="4" fill="var(--c1)"' + (rr ? ' fill-opacity=".4"' : '') + '/>';
      lab += '<text class="ax" x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + mesLbl(f) + '</text>';
    });
    var path = function (M, st) { var d = ''; FY.forEach(function (f, i) { if (M[f] == null) return; d += (d ? 'L' : 'M') + x(i) + ',' + y(M[f]); }); return d ? '<path d="' + d + '" fill="none" stroke-width="2" ' + st + '/>' : ''; };
    var dots = function (M, col) { return FY.map(function (f, i) { return M[f] == null ? '' : '<circle cx="' + x(i) + '" cy="' + y(M[f]) + '" r="4" fill="' + col + '" stroke="var(--tile)" stroke-width="2"/>'; }).join(''); };
    var hv = FY.map(function (f, i) { return '<rect class="hv" data-i="' + i + '" x="' + (m.l + bw * i) + '" y="' + m.t + '" width="' + bw + '" height="' + ih + '"/>'; }).join('');
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Costos fijos por mes del ' + FYL + ': real, run rate, budget y año anterior">' + g + hv + bars +
      path(B, 'stroke="var(--ref)" stroke-dasharray="5 4"') + path(L, 'stroke="var(--c2)"') + dots(L, 'var(--c2)') + lab + '</svg><div class="fc-tip" id="fc-evo-tip"></div>';
    var tip = $('fc-evo-tip');
    box.querySelectorAll('.hv').forEach(function (r) {
      r.addEventListener('mouseenter', function () {
        var i = +r.dataset.i, f = FY[i], a = A[f] || 0, b = B[f] || 0, l = L[f] || 0;
        tip.innerHTML = '<b>' + mesLbl(f) + (f > D.meta.ultimoCerrado ? ' · Run Rate' : '') + '</b><div><span>' + (f > D.meta.ultimoCerrado ? 'Run Rate' : 'Real') + '</span><span>' + usd(a) + '</span></div>' +
          '<div><span>Budget</span><span>' + usd(b) + '</span></div><div><span>vs Budget</span><span class="' + cls(dpct(a, b)) + '">' + sg(dpct(a, b), pc) + '</span></div>' +
          '<div><span>Año anterior</span><span>' + usd(l) + '</span></div><div><span>vs LY</span><span class="' + cls(dpct(a, l)) + '">' + sg(dpct(a, l), pc) + '</span></div>';
        tip.style.display = 'block';
        var px = x(i) / W * box.clientWidth; tip.style.left = Math.min(Math.max(px - 105, 0), box.clientWidth - 220) + 'px'; tip.style.top = '8px';
      });
      r.addEventListener('mouseleave', function () { tip.style.display = 'none'; });
    });
    var tA = 0, tB = 0, tL = 0; FY.forEach(function (f) { tA += A[f] || 0; tB += B[f] || 0; tL += L[f] || 0; });
    $('fc-evo-t').innerHTML = '<table class="fc-t"><thead><tr><th class="l">' + UL() + '</th>' + FY.map(function (f) { return '<th>' + mesLbl(f) + '</th>'; }).join('') + '<th>' + FYL + '</th></tr></thead><tbody>' +
      '<tr><td class="l">Real / RR</td>' + FY.map(function (f) { return '<td>' + k0(A[f]) + '</td>'; }).join('') + '<td><b>' + k0(tA) + '</b></td></tr>' +
      '<tr><td class="l">Budget</td>' + FY.map(function (f) { return '<td>' + k0(B[f]) + '</td>'; }).join('') + '<td><b>' + k0(tB) + '</b></td></tr>' +
      '<tr><td class="l">Año anterior</td>' + FY.map(function (f) { return '<td>' + k0(L[f]) + '</td>'; }).join('') + '<td><b>' + k0(tL) + '</b></td></tr></tbody></table>';
  }

  // Por negocio (API, HTML, B2B2C): fijos, NR y FVM del período. No usa el filtro de LoB: muestra los tres para compararlos.
  var segOk = function (lob, canal) { return function (rl, rc) { return rl === lob && (!canal || rc === canal); }; };
  var SEGS = [['B2B · API', segOk('b2b', 'may'), 'API'], ['B2B · HTML', segOk('b2b', 'min'), 'HTML'], ['B2B', segOk('b2b')], ['B2B2C', segOk('b2b2c'), 'B2B2C'], ['B2B + B2B2C', function () { return true; }]];
  function segTot(P, series, ok) {
    var set = {}; P.meses.forEach(function (f) { set[f] = 1; }); var f = 0, n = [0, 0];
    var al = function (s, x) { return s === 'ly' ? (+x.slice(0, 4) + 1) + x.slice(4) : x; };
    D.fijos.rows.forEach(function (r) { if (series.indexOf(r[IF.serie]) >= 0 && set[al(r[IF.serie], r[IF.fecha])] && ok(r[IF.lob], r[IF.canal])) f += r[IF.valor]; });
    D.base.rows.forEach(function (r) { if (series.indexOf(r[IB.serie]) >= 0 && set[al(r[IB.serie], r[IB.fecha])] && ok(r[IB.lob], r[IB.canal])) { n[0] += r[IB.nr]; n[1] += r[IB.fvm]; } });
    return { f: f, nr: n[0], fvm: n[1] };
  }
  var qq = function (a, b) { return b > 0 ? a / b * 100 : null; };
  function renderPeso(P) {
    return '<div class="fc-card"><div class="fc-tw"><table class="fc-t"><thead><tr><th class="l">' + UL() + '</th><th>NR</th><th>Costos fijos</th><th>Fijos / NR</th><th>Budget</th><th>Año ant.</th><th>FVM</th><th>FVM después de fijos</th></tr></thead><tbody>' +
      SEGS.map(function (sgm, i) {
        var a = segTot(P, REAL(P), sgm[1]), b = segTot(P, ['bg'], sgm[1]), l = segTot(P, ['ly'], sgm[1]), cont = a.fvm - a.f;
        var p = qq(a.f, a.nr), pb = qq(b.f, b.nr), pl = qq(l.f, l.nr);
        return '<tr' + (i === 2 ? ' class="sub"' : i === 4 ? ' class="tot"' : '') + '><td class="l">' + (i < 2 ? '<span class="ind">' + sgm[0] + '</span>' : sgm[0]) + '</td><td>' + m1(a.nr) + '</td><td>' + m1(a.f) + '</td>' +
          '<td><b class="' + (p != null && pb != null ? cls(p - pb) : '') + '">' + pc(p) + '</b></td><td>' + pc(pb) + '</td><td>' + pc(pl) + '</td>' +
          '<td>' + m1(a.fvm) + '</td><td><b class="' + (cont < 0 ? 'dn' : '') + '">' + m1(cont) + '</b></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="fc-note">' + esc(P.label) + '. Fijos / NR en rojo si está por encima del budget. NR: Net Revenues del consolidador; FVM: las líneas de la vista gestional "palancas", igual que el Hub. ' +
      '"FVM después de fijos": lo que deja el FVM una vez pagados los costos fijos; en rojo, el negocio no los cubre.</p></div>';
  }

  // Detalle del Excel: tipo de gasto
  function excelRows() { var X = D.excel, ix = {}; X.cols.forEach(function (c, i) { ix[c] = i; }); return { X: X, ix: ix }; }
  function renderExcel() {
    if (!D.excel) return '<div class="fc-card"><p class="fc-note">Todavía no se subió el Excel de detalle.</p></div>';
    var E = excelRows(), X = E.X, ix = E.ix, hasta = X.meta.hasta;
    var lineas = []; X.rows.forEach(function (r) { if (lineas.indexOf(r[ix.linea]) < 0) lineas.push(r[ix.linea]); }); lineas.sort();
    var okR = function (r) { return (S.tipo === 'total' || r[ix.tipo] === S.tipo) && (!S.xlinea || r[ix.linea] === S.xlinea); };
    // FY27 hasta el último mes del Excel contra los mismos meses del FY26
    var fyIni = FY[0], ms = FY.filter(function (f) { return f <= hasta; }), msL = ms.map(lyDe);
    if (!ms.length) return '<div class="fc-card"><p class="fc-note">El Excel de detalle llega hasta ' + esc(mesLbl(hasta)) + ', antes del ' + FYL + ': falta subir el Excel nuevo (scripts/fixed-cost-upload.py).</p></div>';
    var A = {}, Lm = {}, totA = 0, totL = 0;
    X.rows.forEach(function (r) {
      if (!okR(r)) return; var f = r[ix.fecha], g = r[ix.gasto], v = r[ix.valor];
      if (ms.indexOf(f) >= 0) { A[g] = (A[g] || 0) + v; totA += v; }
      if (msL.indexOf(f) >= 0) { Lm[g] = (Lm[g] || 0) + v; totL += v; }
    });
    // Los 8 tipos de gasto que más se movieron contra el año anterior (en US$), el resto junto: 30 filas no se leen (2026-12-19, Diego)
    var gastos = Object.keys(A).concat(Object.keys(Lm)).filter(function (g, i, a) { return a.indexOf(g) === i; })
      .sort(function (a, b) { return Math.abs((A[b] || 0) - (Lm[b] || 0)) - Math.abs((A[a] || 0) - (Lm[a] || 0)); });
    var top = gastos.slice(0, 8), resto = gastos.slice(8), rA = 0, rL = 0;
    resto.forEach(function (g) { rA += A[g] || 0; rL += Lm[g] || 0; });
    var pay = { a: 0, l: 0 }; gastos.forEach(function (g) { if (PAYROLL.indexOf(g) >= 0) { pay.a += A[g] || 0; pay.l += Lm[g] || 0; } });
    var filaG = function (lbl, a, l, c) { var d = dpct(a, l); return '<tr' + (c ? ' class="' + c + '"' : '') + '><td class="l">' + lbl + '</td><td>' + m1(a) + '</td><td>' + m1(l) + '</td><td class="' + clsD(a - l) + '">' + dm(a - l) + '</td><td class="' + clsD(a - l) + '">' + sg(d, pc) + '</td><td>' + pc(totA ? a / totA * 100 : null) + '</td></tr>'; };
    var strip = function (lbl, a, l) { return '<div class="fc-kpi"><div class="l">' + lbl + '</div><div class="n">' + usd(a) + '</div><div class="s">' + pc(totA ? a / totA * 100 : null, 0) + ' del total · <span class="' + clsD(a - l) + '">' + sg(dpct(a, l), pc) + ' vs año anterior</span></div></div>'; };
    var tseg = '<div class="fc-seg">' + [['total', 'Total'], ['directo', 'Directo'], ['indirecto', 'Indirecto']].map(function (o) { return '<button type="button" data-tipo="' + o[0] + '" class="' + (S.tipo === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
    var lsel = '<select id="fc-xlinea"><option value="">Todas las líneas</option>' + lineas.map(function (l) { return '<option' + (S.xlinea === l ? ' selected' : '') + ' value="' + esc(l) + '">' + esc(l) + '</option>'; }).join('') + '</select>';
    var per = mesLbl(fyIni) + ' a ' + mesLbl(ms[ms.length - 1]);
    return '<div class="fc-card"><div class="fc-tools"><div class="fc-f"><label>Costo</label>' + tseg + '</div><div class="fc-f"><label for="fc-xlinea">Línea</label>' + lsel + '</div></div>' +
      '<div class="fc-lg"><span><i style="background:var(--c1)"></i>Directo</span><span><i style="background:var(--c3)"></i>Indirecto</span></div>' +
      '<div class="fc-ch" id="fc-hist"></div>' +
      '<h3 class="fc-h3" style="margin-top:22px">' + esc(per) + ' contra el mismo período del año anterior</h3>' +
      '<div class="fc-kpis" style="margin:0 0 14px">' + strip('Payroll (sueldos, bonus, cargas, indemnizaciones y stock)', pay.a, pay.l) + strip('Non payroll', totA - pay.a, totL - pay.l) + '</div>' +
      '<div class="fc-tw"><table class="fc-t"><thead><tr><th class="l">Los que más se movieron · ' + UL() + '</th><th>' + FYL + '</th><th>' + FYLL + '</th><th>Dif.</th><th>Var. %</th><th>% del total</th></tr></thead><tbody>' +
      top.map(function (g) { return filaG(esc(g), A[g] || 0, Lm[g] || 0); }).join('') +
      (resto.length ? filaG('Resto (' + resto.length + ' tipos de gasto)', rA, rL) : '') +
      filaG('Total', totA, totL, 'tot') + '</tbody></table></div>' +
      '<p class="fc-note">Fuente: ' + esc(X.meta.fuente || 'Excel de detalle') + ' (' + esc(X.meta.alcance || '') + '), ' + esc(mesLbl(X.meta.desde)) + ' a ' + esc(mesLbl(hasta)) + '. No se abre por LoB: ese filtro no lo cambia. Subido el ' + esc((X.meta.subidoEn || '').slice(0, 10).split('-').reverse().join('/')) + '.</p></div>';
  }
  function drawHist() {
    var box = $('fc-hist'); if (!box || !D.excel) return;
    var E = excelRows(), X = E.X, ix = E.ix, M = {};
    X.rows.forEach(function (r) {
      if (S.xlinea && r[ix.linea] !== S.xlinea) return;
      var f = r[ix.fecha], a = M[f] || (M[f] = { directo: 0, indirecto: 0 }); a[r[ix.tipo]] += r[ix.valor];
    });
    var fs = Object.keys(M).sort(), n = fs.length; if (!n) { box.innerHTML = ''; return; }
    var show = function (t) { return S.tipo === 'total' || S.tipo === t; };
    var W = Math.max(box.clientWidth, 320), H = 260, m = { l: 64, r: 8, t: 10, b: 28 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    var hi = 1, lo = 0;
    fs.forEach(function (f) { var d = show('directo') ? M[f].directo : 0, i = show('indirecto') ? M[f].indirecto : 0; hi = Math.max(hi, Math.max(d, 0) + Math.max(i, 0)); lo = Math.min(lo, Math.min(d, 0) + Math.min(i, 0)); });
    hi *= 1.06;
    var y = function (v) { return m.t + ih - (v - lo) / (hi - lo) * ih; }, bw = iw / n, w = Math.max(Math.min(bw * 0.7, 26), 3);
    var g = ''; for (var t = 0; t <= 4; t++) { var v = lo + (hi - lo) * t / 4; g += '<line class="gl" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="ax" x="' + (m.l - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + ax(v) + '</text>'; }
    var bars = '', lab = '', hv = '';
    fs.forEach(function (f, i) {
      var cx = m.l + bw * i + bw / 2, base = 0;
      [['directo', 'var(--c1)'], ['indirecto', 'var(--c3)']].forEach(function (s) {
        if (!show(s[0])) return; var v = Math.max(M[f][s[0]], 0); if (!v) return;
        var y0 = y(base), y1 = y(base + v), gap = base > 0 ? 2 : 0;
        bars += '<rect x="' + (cx - w / 2) + '" y="' + y1 + '" width="' + w + '" height="' + Math.max(y0 - y1 - gap, 1) + '" rx="3" fill="' + s[1] + '"/>';
        base += v;
      });
      if (f.slice(5, 7) === '04' || i === n - 1) lab += '<text class="ax" x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle">' + mesLbl(f) + '</text>';
      hv += '<rect class="hv" data-i="' + i + '" x="' + (m.l + bw * i) + '" y="' + m.t + '" width="' + bw + '" height="' + ih + '"/>';
    });
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Costos fijos por mes, directo e indirecto">' + g + hv + bars + lab + '</svg><div class="fc-tip" id="fc-hist-tip"></div>';
    var tip = $('fc-hist-tip');
    box.querySelectorAll('.hv').forEach(function (r) {
      r.addEventListener('mouseenter', function () {
        var i = +r.dataset.i, f = fs[i], a = M[f], fl = lyDe(f), b = M[fl];
        var tot = (show('directo') ? a.directo : 0) + (show('indirecto') ? a.indirecto : 0), totL = b ? (show('directo') ? b.directo : 0) + (show('indirecto') ? b.indirecto : 0) : null;
        tip.innerHTML = '<b>' + mesLbl(f) + '</b>' + (show('directo') ? '<div><span>Directo</span><span>' + usd(a.directo) + '</span></div>' : '') +
          (show('indirecto') ? '<div><span>Indirecto</span><span>' + usd(a.indirecto) + '</span></div>' : '') + '<div><span>Total</span><span>' + usd(tot) + '</span></div>' +
          (totL != null ? '<div><span>vs ' + mesLbl(fl) + '</span><span class="' + cls(dpct(tot, totL)) + '">' + sg(dpct(tot, totL), pc) + '</span></div>' : '');
        tip.style.display = 'block';
        var px = (m.l + bw * i + bw / 2) / W * box.clientWidth; tip.style.left = Math.min(Math.max(px - 105, 0), box.clientWidth - 220) + 'px'; tip.style.top = '8px';
      });
      r.addEventListener('mouseleave', function () { tip.style.display = 'none'; });
    });
  }

  // Conciliación Excel vs consolidador (B2B + B2B2C total, meses cerrados en los dos)
  function renderConc() {
    if (!D.excel) return '';
    var E = excelRows(), X = E.X, ix = E.ix;
    var ms = CERR.filter(function (f) { return f <= X.meta.hasta; }); if (!ms.length) return '';
    var set = {}; ms.forEach(function (f) { set[f] = 1; });
    var C = {}; D.fijos.rows.forEach(function (r) { if (r[IF.serie] === 'act' && set[r[IF.fecha]]) C[r[IF.linea]] = (C[r[IF.linea]] || 0) + r[IF.valor]; });
    var Xl = {}; X.rows.forEach(function (r) { if (set[r[ix.fecha]]) { var l = String(r[ix.linea]).toLowerCase(); Xl[l] = (Xl[l] || 0) + r[ix.valor]; } });
    var filas = [], usadas = {};
    Object.keys(Xl).sort().forEach(function (l) {
      var cs = D.excelAConso[l] || [l], c = 0; cs.forEach(function (k) { c += C[k] || 0; usadas[k] = 1; });
      filas.push([l === Object.keys(D.excelAConso)[0] ? 'Fulfilment Center Fees (= ' + cs.map(lineaLbl).join(' + ') + ')' : lineaLbl(l), Xl[l], c]);
    });
    Object.keys(C).forEach(function (k) { if (!usadas[k] && Math.abs(C[k]) >= 500) filas.push([lineaLbl(k) + ' (no está en el Excel)', 0, C[k]]); });
    var tx = 0, tc = 0; filas.forEach(function (f) { tx += f[1]; tc += f[2]; });
    return '<div id="conc"><p class="sub">Mismas líneas, B2B + B2B2C total, ' + esc(mesLbl(ms[0])) + ' a ' + esc(mesLbl(ms[ms.length - 1])) + '. El Excel abre el gasto por tipo; el consolidador, por línea y LoB.</p>' +
      '<div class="fc-card"><div class="fc-tw"><table class="fc-t"><thead><tr><th class="l">Línea · ' + UL() + '</th><th>Excel</th><th>Consolidador</th><th>Dif.</th></tr></thead><tbody>' +
      filas.map(function (f) { return '<tr><td class="l">' + esc(f[0]) + '</td><td>' + k0(f[1]) + '</td><td>' + k0(f[2]) + '</td><td>' + (Math.abs(f[1] - f[2]) < 500 ? '—' : sg(f[1] - f[2], k0)) + '</td></tr>'; }).join('') +
      '<tr class="tot"><td class="l">Total</td><td>' + k0(tx) + '</td><td>' + k0(tc) + '</td><td>' + sg(tx - tc, k0) + '</td></tr></tbody></table></div></div></div>';
  }

  // Mini P&L anual (FY23 a FY27): métricas de negocio, costos fijos dentro y debajo del OC, ratios y payroll / non payroll.
  // Usa LoB y canal; no el país ni el período (siempre años completos; FY27 = real + Run Rate).
  var PAYROLL = ['Salaries', 'Bonus & Commissions', 'Benefits', 'Severance', 'Stock based compensation'];
  // [serie, etiqueta, año]: fy23..fy25 de conso; 'ly' = el FY anterior; 'cur' = el FY en curso (real + RR). Se arma en renderMini (FY dinámico).
  var FYS = [];
  function anual(key) {
    var series = key === 'cur' ? ['act', 'rr'] : [key], F = {}, B = [0, 0, 0, 0], hay = false;
    D.fijos.rows.forEach(function (r) {
      if (series.indexOf(r[IF.serie]) < 0 || !okDim(r[IF.lob], r[IF.canal], r[IF.pais], false)) return;
      F[r[IF.linea]] = (F[r[IF.linea]] || 0) + r[IF.valor]; hay = true;
    });
    D.base.rows.forEach(function (r) {
      if (series.indexOf(r[IB.serie]) < 0 || !okDim(r[IB.lob], r[IB.canal], r[IB.pais], false)) return;
      B[0] += r[IB.gb] || 0; B[1] += r[IB.nr] || 0; B[2] += r[IB.oc] || 0; B[3] += r[IB.fvm] || 0; hay = true;
    });
    return { F: F, gb: B[0], nr: B[1], oc: B[2], hay: hay };
  }
  var fyDe = function (f) { var y = +f.slice(0, 4), m = +f.slice(5, 7); return 'FY' + String((m >= 4 ? y + 1 : y) % 100); };
  function renderMini() {
    // Solo los años que ya están en la tabla de conso (FY23 a FY25 aparecen solos cuando los sumen): sin columnas "s/d"
    FYS = [['fy23', 'FY23', 23], ['fy24', 'FY24', 24], ['fy25', 'FY25', 25], ['ly', FYLL, FYN - 1], ['cur', FYL, FYN]].filter(function (x, i) { return i >= 3 || x[2] < FYN - 1; });
    var ALL = FYS.map(function (x) { return anual(x[0]); }), YS = [], A = [];
    ALL.forEach(function (a, i) { if (a.hay) { YS.push(FYS[i]); A.push(a); } });
    var lin = D.lineas, dentro = lin.filter(function (l) { return !l[2]; }), debajo = lin.filter(function (l) { return l[2]; });
    var suma = function (a, ls) { var s = 0; ls.forEach(function (l) { s += a.F[l[0]] || 0; }); return s; };
    var M = function (v) { return v == null ? '<span class="sm">s/d</span>' : m1(v); };
    var col = function (fn, opt) {
      return A.map(function (a, i) {
        if (opt && opt.titulo) return '<td></td>';
        if (!a.hay) return '<td><span class="sm">s/d</span></td>';
        var v = fn(a), prev = i > 0 && YS[i][2] - YS[i - 1][2] === 1 ? fn(A[i - 1]) : null;   // variación solo contra el año inmediato anterior
        var yoy = opt && opt.yoy && prev ? dpct(v, prev) : null;
        var txt = opt && opt.pct ? pc(v) : M(v);
        return '<td>' + txt + (yoy != null ? '<span class="sm ' + (opt.costo ? cls(yoy) : '') + '">' + sg(yoy, pc) + '</span>' : '') + '</td>';
      }).join('');
    };
    var row = function (lbl, fn, opt, c) { return '<tr' + (c ? ' class="' + c + '"' : '') + '><td class="l">' + lbl + '</td>' + col(fn, opt) + '</tr>'; };
    var fijosT = function (a) { return suma(a, lin); };
    var pct = function (num, den) { return function (a) { var d = den(a); return d ? num(a) / d * 100 : null; }; };
    var h = '<div class="fc-tw"><table class="fc-t fc-mini"><thead><tr><th class="l">' + UL() + '</th>' + YS.map(function (x) { return '<th>' + x[1] + (x[0] === 'cur' ? '<span class="sm">real + RR</span>' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      row('<b>Gross Bookings</b>', function (a) { return a.gb; }, { yoy: true }) +
      row('<b>Net Revenue</b>', function (a) { return a.nr; }, { yoy: true }) +
      row('<span class="ind">NR / GB</span>', pct(function (a) { return a.nr; }, function (a) { return a.gb; }), { pct: true }) +
      row('<b>Operating Contribution</b>', function (a) { return a.oc; }, { yoy: true }) +
      row('<span class="ind">OC / NR</span>', pct(function (a) { return a.oc; }, function (a) { return a.nr; }), { pct: true }) +
      row('Costos fijos dentro del OC', function () { return null; }, { titulo: true }, 'grp') +
      dentro.map(function (l) { return row('<span class="ind">' + esc(l[1]) + '</span>', function (a) { return a.F[l[0]] || 0; }); }).join('') +
      row('Subtotal dentro del OC', function (a) { return suma(a, dentro); }, { yoy: true, costo: true }, 'sub') +
      row('Costos fijos debajo del OC', function () { return null; }, { titulo: true }, 'grp') +
      debajo.map(function (l) { return row('<span class="ind">' + esc(l[1]) + '</span>', function (a) { return a.F[l[0]] || 0; }); }).join('') +
      row('Subtotal debajo del OC', function (a) { return suma(a, debajo); }, { yoy: true, costo: true }, 'sub') +
      row('<b>Total costos fijos</b>', fijosT, { yoy: true, costo: true }, 'tot') +
      row('<b>OC después de costos fijos</b>', function (a) { return a.oc - suma(a, debajo); }, null, 'tot') +
      row('Costos fijos / GB', pct(fijosT, function (a) { return a.gb; }), { pct: true }, 'grp') +
      row('Costos fijos / NR', pct(fijosT, function (a) { return a.nr; }), { pct: true }) +
      '</tbody></table></div>';
    return '<div class="fc-card">' + h + '<p class="fc-note">Años fiscales (abr a mar). Debajo de cada monto, la variación contra el año anterior (en los costos, rojo = suben). ' +
      'Dentro del OC: costos fijos que la tabla ya descuenta en el Operating Contribution (Channels, Customer Service, Operations, Risk, Marketing y Loyalty Personnel). ' +
      'Debajo del OC: Technology & Content y G&A (IT, General Management, Finance & Admin, Sourcing; Capitalized IT resta). ' +
      (YS.length < FYS.length ? 'Faltan ' + FYS.filter(function (x, i) { return !ALL[i].hay; }).map(function (x) { return x[1]; }).join(', ') + ': aparecen solos cuando conso los sume a la tabla.' : '') + '</p></div>' + renderPayroll(A);
  }
  function renderPayroll(A) {
    if (!D.excel) return '';
    var titulo = '<h3 class="fc-h3">Payroll y non payroll · directo e indirecto</h3>';
    if (S.lob !== 'all') return '<div class="fc-card" style="margin-top:14px">' + titulo + '<p class="fc-note">El detalle de payroll sale del Excel, que viene solo para B2B + B2B2C juntos: elegí "B2B + B2B2C" arriba para verlo.</p></div>';
    var E = excelRows(), X = E.X, ix = E.ix, hasta = X.meta.hasta, P = {};
    X.rows.forEach(function (r) {
      var fy = fyDe(r[ix.fecha]), p = P[fy] || (P[fy] = { dp: 0, dn: 0, ip: 0, inp: 0 }), pay = PAYROLL.indexOf(r[ix.gasto]) >= 0, v = r[ix.valor];
      if (r[ix.tipo] === 'directo') { if (pay) p.dp += v; else p.dn += v; } else { if (pay) p.ip += v; else p.inp += v; }
    });
    var fys = Object.keys(P).sort(), ultimo = fyDe(hasta), parcial = hasta.slice(5, 7) !== '03';
    // NR de cada año (consolidador) con los mismos meses del Excel: para el payroll / NR
    var nrFy = {};
    D.base.rows.forEach(function (r) {
      var s = r[IB.serie], f = r[IB.fecha]; if (['act', 'ly', 'fy25', 'fy24', 'fy23'].indexOf(s) < 0 || f > hasta) return;
      if (!okDim(r[IB.lob], r[IB.canal], r[IB.pais], false)) return;
      var fy = fyDe(f); nrFy[fy] = (nrFy[fy] || 0) + (r[IB.nr] || 0);
    });
    var M = m1;
    var c = function (fn, isPct) { return fys.map(function (fy, i) { var v = fn(P[fy], fy), pv = i > 0 && !isPct ? fn(P[fys[i - 1]], fys[i - 1]) : null, y = pv && !(fy === ultimo && parcial) ? dpct(v, pv) : null; return '<td>' + (isPct ? pc(v) : M(v)) + (y != null ? '<span class="sm ' + cls(y) + '">' + sg(y, pc) + '</span>' : '') + '</td>'; }).join(''); };
    var r = function (lbl, fn, cl, isPct) { return '<tr' + (cl ? ' class="' + cl + '"' : '') + '><td class="l">' + lbl + '</td>' + c(fn, isPct) + '</tr>'; };
    var tot = function (p) { return p.dp + p.dn + p.ip + p.inp; };
    return '<div class="fc-card" style="margin-top:14px">' + titulo + '<div class="fc-tw"><table class="fc-t fc-mini"><thead><tr><th class="l">' + UL() + '</th>' +
      fys.map(function (fy) { return '<th>' + fy + (fy === ultimo && parcial ? '<span class="sm">YTD a ' + esc(mesLbl(hasta)) + '</span>' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      r('<b>Payroll</b>', function (p) { return p.dp + p.ip; }) +
      r('<span class="ind">Directo</span>', function (p) { return p.dp; }) + r('<span class="ind">Indirecto (áreas corporativas)</span>', function (p) { return p.ip; }) +
      r('<b>Non payroll</b>', function (p) { return p.dn + p.inp; }) +
      r('<span class="ind">Directo</span>', function (p) { return p.dn; }) + r('<span class="ind">Indirecto (áreas corporativas)</span>', function (p) { return p.inp; }) +
      r('<b>Total costos fijos (Excel)</b>', tot, 'tot') +
      r('Payroll / total', function (p) { return tot(p) ? (p.dp + p.ip) / tot(p) * 100 : null; }, 'grp', true) +
      r('Indirecto / total', function (p) { return tot(p) ? (p.ip + p.inp) / tot(p) * 100 : null; }, '', true) +
      r('Payroll / NR', function (p, fy) { return nrFy[fy] ? (p.dp + p.ip) / nrFy[fy] * 100 : null; }, '', true) +
      '</tbody></table></div><p class="fc-note">Fuente: el Excel de detalle (B2B + B2B2C, sin apertura por LoB). Payroll = ' + PAYROLL.join(', ') + '; el resto es non payroll. ' +
      'Indirecto = lo que asignan las áreas corporativas a B2B y B2B2C. El total del Excel no es igual al del consolidador (ver la conciliación abajo). Payroll / NR usa el NR del consolidador de los mismos meses (s/d si el año no está en la tabla).</p></div>';
  }

  // Totales del período por línea (real / budget / LY) y NR-FVM: la base de las conclusiones y del gráfico de desvíos.
  function calc(P) {
    var key = function (r) { return r[IF.linea]; };
    var R = sumFijos(REAL(P), P.meses, key, false), B = sumFijos(['bg'], P.meses, key, false), L = sumFijos(['ly'], P.meses, key, false);
    var t = function (M) { var s = 0; D.lineas.forEach(function (l) { s += M[l[0]] || 0; }); return s; };
    var n = sumBase(REAL(P), P.meses, null, false)._ || [0, 0], nb = sumBase(['bg'], P.meses, null, false)._ || [0, 0], nl = sumBase(['ly'], P.meses, null, false)._ || [0, 0];
    return { R: R, B: B, L: L, r: t(R), b: t(B), l: t(L), nr: n[0], nrB: nb[0], nrL: nl[0], fvm: n[1] };
  }
  // Montos de las frases: siempre legibles y con unidad ("US$ 6,0 M", "US$ 324 K"), sin depender del selector (que con M y 0 decimales los dejaría en "≈0")
  var mm = function (v) { var a = Math.abs(v); return a >= 1e6 ? 'US$ ' + (a / 1e6).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' M' : 'US$ ' + Math.round(a / 1e3).toLocaleString('es-AR') + ' K'; };
  var smm = function (v) { return (v >= 0 ? '+' : '−') + mm(v); };
  var lst = function (a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1]; };
  // Lo que hay que saber: 4-6 frases que se arman solas con los filtros (2026-12-19, Diego: que la página sea concluyente).
  function renderLead(P) {
    var C = calc(P), out = [];
    var dB = C.r - C.b, dL = C.r - C.l;
    out.push('Los costos fijos suman <b>' + mm(C.r) + '</b>: <b class="' + clsD(dB) + '">' + (dB >= 0 ? '+' : '−') + mm(dB) + '</b> contra el budget (' + sg(dpct(C.r, C.b), pc) + ') y <b class="' + clsD(dL) + '">' + (dL >= 0 ? '+' : '−') + mm(dL) + '</b> contra el año anterior (' + sg(dpct(C.r, C.l), pc) + ').');
    var gF = dpct(C.r, C.l), gN = dpct(C.nr, C.nrL), pNow = qq(C.r, C.nr), pLy = qq(C.l, C.nrL), pBg = qq(C.b, C.nrB);
    if (gF != null && gN != null && pNow != null) {
      var ritmo = gF < 0 && gN >= 0 ? '<b class="up">bajan mientras el NR crece</b>'
        : gF < 0 ? (gF < gN ? '<b class="up">bajan más que el NR</b>' : '<b class="dn">bajan menos que el NR</b>')
        : gN < 0 ? '<b class="dn">suben mientras el NR cae</b>'
        : Math.abs(gF - gN) < 3 ? 'crecen al mismo ritmo que el NR' : gF > gN ? 'crecen <b class="dn">más rápido que el NR</b>' : 'crecen <b class="up">menos que el NR</b>';
      out.push('Los fijos ' + ritmo + ' (' + sg(gF, pc) + ' contra ' + sg(gN, pc) + '): se llevan el <b>' + pc(pNow) + '</b> del NR, contra ' + pc(pLy) + ' el año anterior y ' + pc(pBg) + ' en el budget.');
    }
    // Qué explica el desvío contra budget: las líneas que más suman en la dirección del total, y lo que compensa
    var ds = D.lineas.map(function (l) { return [l[1], (C.R[l[0]] || 0) - (C.B[l[0]] || 0)]; }).filter(function (x) { return Math.abs(x[1]) >= 1e5; });
    if (Math.abs(dB) >= 1e5) {
      var dir = dB > 0 ? 1 : -1, pro = ds.filter(function (x) { return x[1] * dir > 0; }).sort(function (a, b) { return Math.abs(b[1]) - Math.abs(a[1]); }).slice(0, 3);
      var con = ds.filter(function (x) { return x[1] * dir < 0; }).sort(function (a, b) { return Math.abs(b[1]) - Math.abs(a[1]); }).slice(0, 2);
      var f = function (x) { return '<b>' + esc(x[0]) + '</b> (' + smm(x[1]) + ')'; };
      if (pro.length) out.push((dB > 0 ? 'El gasto por encima del budget' : 'El ahorro contra el budget') + ' lo explican sobre todo ' + lst(pro.map(f)) + (con.length ? '; compensa en parte ' + lst(con.map(f)) : '') + '.');
    }
    // Negocios que no cubren sus fijos con el FVM (según el filtro de LoB / canal)
    var segs = SEGS.filter(function (s) { if (!s[2]) return false; if (S.lob === 'b2b2c') return s[2] === 'B2B2C'; if (S.lob === 'b2b') return s[2] !== 'B2B2C' && (S.canal === 'all' || s[2] === (S.canal === 'may' ? 'API' : 'HTML')); return true; })
      .map(function (s) { var a = segTot(P, REAL(P), s[1]); return { n: s[2], f: a.f, fvm: a.fvm, nr: a.nr }; });
    var neg = segs.filter(function (s) { return s.fvm - s.f < 0; });
    if (neg.length) out.push(neg.map(function (s) { return '<b class="dn">' + s.n + ' no cubre sus costos fijos</b>: el FVM (' + (s.fvm < 0 ? '−' : '') + mm(s.fvm) + ') queda ' + mm(s.f - s.fvm) + ' por debajo de los fijos (' + mm(s.f) + '; ' + pc(qq(s.f, s.nr), 0) + ' de su NR)'; }).join('. ') + '.');
    else if (segs.length > 1) { var w = segs.slice().sort(function (a, b) { return (qq(b.f, b.nr) || 0) - (qq(a.f, a.nr) || 0); })[0]; out.push('Todos los negocios cubren sus fijos con el FVM; el que más peso tiene es <b>' + w.n + '</b>, con fijos del ' + pc(qq(w.f, w.nr), 0) + ' de su NR.'); }
    // Proyección del año
    var fyR = sumFijos(['act', 'rr'], FY)._ || 0, fyB = sumFijos(['bg'], FY)._ || 0;
    if (fyB && !P.fy) out.push('Al cierre del ' + FYL + ' (real + Run Rate) se proyectan <b>' + mm(fyR) + '</b>, <b class="' + clsD(fyR - fyB) + '">' + (fyR >= fyB ? '+' : '−') + mm(fyR - fyB) + '</b> contra el budget (' + sg(dpct(fyR, fyB), pc) + ').');
    // Payroll (Excel, solo B2B + B2B2C juntos)
    if (D.excel && S.lob === 'all') {
      var E = excelRows(), X = E.X, ix = E.ix, ms = FY.filter(function (f) { return f <= X.meta.hasta; }), msL = ms.map(lyDe), G = {}, tot = 0, pay = 0;
      X.rows.forEach(function (r) { var f = r[ix.fecha], g = r[ix.gasto], v = r[ix.valor], o = G[g] || (G[g] = [0, 0]);
        if (ms.indexOf(f) >= 0) { o[0] += v; tot += v; if (PAYROLL.indexOf(g) >= 0) pay += v; } else if (msL.indexOf(f) >= 0) o[1] += v; });
      var sube = Object.keys(G).map(function (g) { return [g, G[g][0] - G[g][1], dpct(G[g][0], G[g][1])]; }).filter(function (x) { return x[1] >= 3e5 && x[2] != null; })   // sin base negativa el año anterior (reversas): no es una suba real
        .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3);
      if (tot && ms.length) out.push('Payroll es el <b>' + pc(pay / tot * 100, 0) + '</b> del gasto (Excel, ' + mesLbl(ms[0]) + ' a ' + mesLbl(ms[ms.length - 1]) + ')' + (sube.length ? '; lo que más sube contra el año anterior: ' + lst(sube.map(function (x) { return '<b>' + esc(x[0]) + '</b> (' + smm(x[1]) + (x[2] != null ? ', ' + sg(x[2], function (v) { return pc(v, 0); }) : '') + ')'; })) : '') + '.');
    }
    return '<div class="fc-lead"><h2>Lo que hay que saber · ' + esc(P.label) + '</h2><ul>' + out.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul><p class="fc-note">' + UL() + ' nominales. ' + (S.lob === 'all' ? 'B2B + B2B2C' : S.lob === 'b2b' ? 'B2B' + (S.canal !== 'all' ? ' · ' + (S.canal === 'may' ? 'API' : 'HTML') : '') : 'B2B2C') + '.</p></div>';
  }

  // Qué explica el desvío: barras divergentes por línea (diferencia contra budget o contra el año anterior), ordenadas
  function renderDrivers(P) {
    var C = calc(P), O = S.drv === 'ly' ? C.L : C.B, tot = C.r - (S.drv === 'ly' ? C.l : C.b);
    var rows = D.lineas.map(function (l) { var r = C.R[l[0]] || 0, o = O[l[0]] || 0; return { k: l[1], r: r, o: o, d: r - o, deb: l[2] }; })
      .filter(function (x) { return x.r || x.o; });
    var chicas = rows.filter(function (x) { return Math.abs(x.r) < 5e4 && Math.abs(x.o) < 5e4; });
    rows = rows.filter(function (x) { return chicas.indexOf(x) < 0; });
    if (chicas.length) { var ot = { k: 'Otras líneas', r: 0, o: 0, d: 0 }; chicas.forEach(function (x) { ot.r += x.r; ot.o += x.o; ot.d += x.d; }); if (Math.abs(ot.d) >= 5e4) rows.push(ot); }   // si las chicas no mueven nada, no ensucian el gráfico
    rows.sort(function (a, b) { return b.d - a.d; });
    // La escala incluye el total: si no, su barra pasa del 100% y se recorta (se veía igual de larga que IT)
    var mx = Math.max.apply(null, rows.map(function (x) { return Math.abs(x.d); }).concat([Math.abs(tot), 1]));
    var ref = S.drv === 'ly' ? 'año anterior' : 'budget';
    var bar = function (x, c) {
      var w = Math.abs(x.d) / mx * 100;
      return '<div class="fc-drv-r' + (c ? ' ' + c : '') + '" title="' + esc(x.k) + ': real ' + m1(x.r) + ' · ' + ref + ' ' + m1(x.o) + '"><span class="lb">' + x.lbl + '</span>' +
        '<span class="h neg">' + (x.d < 0 ? '<i style="width:' + w + '%"></i>' : '') + '</span><span class="h pos">' + (x.d > 0 ? '<i style="width:' + w + '%"></i>' : '') + '</span>' +
        '<span class="v ' + clsD(x.d) + '">' + dm(x.d) + '</span><span class="o">' + m1(x.r) + ' vs ' + m1(x.o) + '</span></div>';
    };
    var seg = '<div class="fc-seg">' + [['bg', 'Contra budget'], ['ly', 'Contra año anterior']].map(function (o) { return '<button type="button" data-drv="' + o[0] + '" class="' + (S.drv === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
    return '<div class="fc-card"><div class="fc-tools">' + seg + '<div class="fc-lg" style="margin:0"><span><i style="background:var(--dn)"></i>Gasto por encima</span><span><i style="background:var(--up)"></i>Gasto por debajo</span></div></div>' +
      '<div class="fc-drv"><div class="fc-drv-r hd"><span class="lb">Línea</span><span></span><span></span><span class="v">Dif.</span><span class="o">Real vs ' + ref + '</span></div>' +
      rows.map(function (x) { x.lbl = esc(x.k) + (x.deb ? ' <span class="tag">debajo del OC</span>' : ''); return bar(x); }).join('') +
      bar({ k: 'Total', lbl: '<b>Total costos fijos</b>', r: C.r, o: C.r - tot, d: tot }, 'tot') + '</div>' +
      '<details class="fc-det" data-k="matriz"' + (S.open.matriz ? ' open' : '') + '><summary>Ver la tabla por línea (real, budget y año anterior)</summary>' + renderMatriz(P) + '</details></div>';
  }

  function render() {
    var P = periodo();
    renderBar();
    var warn = (D.faltantes || []).map(function (t) { return '<div class="fc-warn">' + esc(t) + '</div>'; }).join('');
    var det = function (k, titulo, sub, html) { return html ? '<details class="fc-more" data-k="' + k + '"' + (S.open[k] ? ' open' : '') + '><summary>' + titulo + '<span>' + sub + '</span></summary>' + html + '</details>' : ''; };
    // Orden (2026-12-19, Diego: que sea concluyente y de fácil lectura): conclusiones y números clave arriba; qué explica el desvío;
    // por negocio; evolución; en qué se gasta. El histórico anual y el control Excel vs conso, plegados al final.
    $('fc-body').innerHTML = warn + renderLead(P) + renderKpis(P) +
      '<section class="fc-sec"><h2>Qué explica el desvío</h2><p class="sub">Cuánto gastó cada línea por encima o por debajo del budget (o del año anterior), de mayor a menor.</p>' + renderDrivers(P) + '</section>' +
      '<section class="fc-sec"><h2>Por negocio: cuánto del NR se llevan los fijos y si el FVM los cubre</h2><p class="sub">API, HTML y B2B2C en el período elegido, sin el filtro de LoB, para compararlos.</p>' + renderPeso(P) + '</section>' +
      '<section class="fc-sec"><h2>Mes a mes del ' + FYL + '</h2><p class="sub">Real hasta ' + esc(mesLbl(D.meta.ultimoCerrado)) + ', Run Rate después; contra el budget y el mismo mes del año anterior.</p>' + renderEvo() + '</section>' +
      '<section class="fc-sec"><h2>En qué se gasta</h2><p class="sub">Detalle del Excel por tipo de gasto (sueldos, bonus, licencias, servicios…), directo e indirecto, mes a mes desde abril 2024.</p>' + renderExcel() + '</section>' +
      det('mini', 'Histórico por año fiscal', 'Mini P&amp;L: GB, NR, OC, costos fijos por línea y payroll, año por año', renderMini()) +
      det('conc', 'Control: Excel contra consolidador', 'Diferencias por línea entre el Excel de detalle y el P&amp;L', renderConc());
    drawEvo(); drawHist();
    $('fc-upd').textContent = 'Consolidador: real hasta ' + mesLbl(D.meta.ultimoCerrado) + (D.meta.publicadoEn && D.meta.publicadoEn !== 'local' ? ' · publicado el ' + String(D.meta.publicadoEn).slice(0, 10).split('-').reverse().join('/') : '') +
      (D.excel ? ' · Excel: ' + mesLbl(D.excel.meta.desde) + ' a ' + mesLbl(D.excel.meta.hasta) : '');
    syncUrl();
  }

  function load() {
    fetch(CFG.api, { credentials: 'same-origin' }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.status); return j; }); })
      .then(function (j) {
        D = j; IF = {}; IB = {};
        D.fijos.cols.forEach(function (c, i) { IF[c] = i; }); D.base.cols.forEach(function (c, i) { IB[c] = i; });
        if (!D.meta.ultimoCerrado) throw new Error((D.faltantes || []).join(' · ') || 'Sin datos del consolidador');
        meses();
        if (S.per !== 'ytd' && S.per !== 'fy' && CERR.indexOf(S.per.slice(2)) < 0) S.per = 'ytd';
        render();
      })
      .catch(function (e) { $('fc-body').innerHTML = '<div class="fc-warn">No se pudo cargar Fixed Cost: ' + esc(e.message) + '</div>'; });
  }

  document.addEventListener('change', function (ev) {
    var t = ev.target; if (!t || !D) return;
    if (t.id === 'fc-per') { S.per = t.value; render(); }
    else if (t.id === 'fc-linea') { S.linea = t.value; drawEvo(); }
    else if (t.id === 'fc-xlinea') { S.xlinea = t.value; var s = t.closest('.fc-sec'); if (s) { s.querySelector('.fc-card').outerHTML = renderExcel(); drawHist(); } }
  });
  document.addEventListener('click', function (ev) {
    if (!D) return;
    var b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.lob) { S.lob = b.dataset.lob; if (S.lob !== 'b2b') S.canal = 'all'; render(); }
    else if (b.dataset.canal) { S.canal = b.dataset.canal; render(); }
    else if (b.dataset.fmt) { S.fmt = b.dataset.fmt; render(); }
    else if (b.dataset.dec) { S.dec = +b.dataset.dec; render(); }
    else if (b.dataset.drv) { S.drv = b.dataset.drv; render(); }
    else if (b.dataset.tipo) { S.tipo = b.dataset.tipo; var s = b.closest('.fc-sec'); if (s) { s.querySelector('.fc-card').outerHTML = renderExcel(); drawHist(); } }
  });
  // Qué <details> quedan abiertos al volver a dibujar (cambio de filtro)
  document.addEventListener('toggle', function (ev) { var d = ev.target; if (d && d.dataset && d.dataset.k) S.open[d.dataset.k] = d.open; }, true);
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (D) { drawEvo(); drawHist(); } }, 150); });
  load();
})();`;

function fixedCostPage({ basePath }) {
  const back = `<a class="fc-home" href="${escapeHtml(basePath)}/" title="Volver al menú principal de B2B Ecosystem">🏠 Home</a>`;
  const cfg = JSON.stringify({ api: `${basePath}/fixed-cost/data` }).replace(/</g, '\\u003c');
  return shell(`${CSS}<div id="fc-root">
    <div class="fc-hero">
      <h1>Fixed Cost <span class="fc-lock" title="Solo algunas cuentas pueden ver esta sección">Acceso restringido</span></h1>
      <p><b>Costos fijos de B2B y B2B2C:</b> cuánto se gasta, contra el budget y el año anterior, qué lo explica, cuánto del NR se llevan y en qué se gasta.</p>
      <p class="fc-note" id="fc-upd"></p>
    </div>
    <div class="fc-bar" id="fc-bar"></div>
    <div id="fc-body"><div class="fc-load">Cargando…</div></div>
    <p class="fc-note">Costos fijos: las líneas que la vista gestional del P&L marca como "fixed cost" (IT, Channels, General Management, Customer Service, Finance & Admin, Operations, Sourcing, Marketing y Loyalty Personnel, Risk; Capitalized IT resta). Montos en US$ nominales del consolidador (AS REPORTED), en positivo.</p>
  </div>
  <script>window.FC_CFG = ${cfg};</script>
  <script>${SCRIPT}</script>`, { title: 'Fixed Cost · B2B Ecosystem', left: back });
}

function sinAccesoPage({ basePath }) {
  const back = `<a class="fc-home" href="${escapeHtml(basePath)}/" title="Volver al menú principal de B2B Ecosystem">🏠 Home</a>`;
  return shell(`${CSS}<div class="fc-deny"><h1>No tenés acceso a esta sección</h1>
    <p>Si lo necesitás, pedíselo al equipo de B2B Planning.</p></div>`, { title: 'Sin acceso · B2B Ecosystem', left: back });
}

module.exports = { fixedCostPage, sinAccesoPage };
