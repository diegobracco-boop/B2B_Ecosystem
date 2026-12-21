// "Fixed Cost" (2026-12-18, Diego): la página de costos fijos de B2B y B2B2C. Los datos los ordena server/fixed-cost.js (GET <base>/fixed-cost/data);
// acá se filtra y se dibuja. Estado en la URL (?lob=&canal=&per=&vista=&serie=&base=) para compartir una vista entre quienes tienen acceso.
// 2026-12-20 (Diego): pasa a tablero de datos (P&L, ratios, payroll / non payroll del Excel, conciliación); el resumen se arma después.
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
  .fc-t td.l, .fc-t th.l { position: sticky; left: 0; background: var(--tile); z-index: 1; min-width: 230px; }
  .fc-t .l1 { padding-left: 24px; } .fc-t .l2 { padding-left: 40px; } .fc-t .l3 { padding-left: 58px; color: var(--text-2); }
  .fc-t tr.met td { font-weight: 600; }
  .fc-t tr.met + tr.sub td { border-top: 1px solid var(--text-3); }
  .fc-t tr.sub2 td { font-weight: 600; }
  .fc-t tr.sub2 td.l { color: var(--text-2); }
  .fc-t tr.cpt td { font-size: 12.5px; }
  .fc-t tr.tg td.l { cursor: pointer; }
  .fc-t tr.tg td.l::before { content: '▾'; display: inline-block; width: 14px; color: var(--text-3); }
  .fc-t tr.tg.cl td.l::before { content: '▸'; }
  .fc-t tr.tg:hover td { background: var(--tile-hover); }
  .fc-t th.rr, .fc-t td.rr { color: var(--text-3); font-style: italic; }
  .fc-t th .sm, .fc-t td.l .sm { display: block; font-size: 10.5px; font-weight: 400; color: var(--text-3); text-transform: none; letter-spacing: 0; }
  .fc-t td.l .sm { display: inline; margin-left: 6px; }
  .fc-sec > h2 .n { display: inline-grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--primary); color: #fff; font-size: 13px; margin-right: 10px; vertical-align: 2px; }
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
  var mas1 = function (f) { return (+f.slice(0, 4) + 1) + f.slice(4); };
  var menos1 = function (f) { return (+f.slice(0, 4) - 1) + f.slice(4); };

  // Una sola unidad en toda la página, elegible arriba: Enteros / K (miles) / M (millones) y 0, 1 o 2 decimales.
  var DIV = { E: 1, K: 1e3, M: 1e6 }, SUF = { E: '', K: ' K', M: ' M' }, UL = function () { return 'US$' + SUF[S.fmt]; };
  var num = function (v) { return (v / DIV[S.fmt]).toLocaleString('es-AR', { minimumFractionDigits: S.dec, maximumFractionDigits: S.dec }); };
  var chico = function (v) { return Math.abs(v) / DIV[S.fmt] < 0.5 * Math.pow(10, -S.dec); };
  var m1 = function (v) { if (v == null || isNaN(v) || v === 0) return '—'; if (chico(v)) return '≈0'; return num(v); };
  var pc = function (v, d) { return v == null || !isFinite(v) ? '—' : v.toLocaleString('es-AR', { minimumFractionDigits: d == null ? 1 : d, maximumFractionDigits: d == null ? 1 : d }) + '%'; };
  // Sin % sobre una base negativa o chica (< US$ 50 K): daría +842.533% en un concepto casi vacío
  var dpct = function (a, b) { return b >= 5e4 ? (a / b - 1) * 100 : null; };
  var sg = function (v, f) { return v == null ? '—' : (v > 0 ? '+' : '') + f(v); };
  var dm = function (v) { return v == null || v === 0 ? '—' : chico(v) ? '≈0' : sg(v, m1); };
  // Color por el signo de la diferencia en US$: en un costo, más es peor (rojo); en GB / NR / OC, más es mejor.
  var clsD = function (d, costo) { if (d == null || Math.abs(d) < 5e4) return ''; return (d > 0) === (costo !== false) ? 'dn' : 'up'; };

  // Estado (en la URL)
  var q = new URLSearchParams(location.search);
  var S = {
    fmt: ({ E: 1, K: 1, M: 1 })[q.get('fmt')] ? q.get('fmt') : 'M', dec: ['0', '1', '2'].indexOf(q.get('dec')) >= 0 ? +q.get('dec') : 1,
    lob: ['all', 'b2b', 'b2b2c'].indexOf(q.get('lob')) >= 0 ? q.get('lob') : 'all', canal: ['all', 'may', 'min'].indexOf(q.get('canal')) >= 0 ? q.get('canal') : 'all',
    per: q.get('per') || 'ytd', vista: ['mes', 'anio'].indexOf(q.get('vista')) >= 0 ? q.get('vista') : 'comp', serie: ['R', 'B', 'L'].indexOf(q.get('serie')) >= 0 ? q.get('serie') : 'R',
    base: ['gb', 'nr', 'oc'].indexOf(q.get('base')) >= 0 ? q.get('base') : 'nr', cerr: {}
  };
  function syncUrl() {
    var p = new URLSearchParams();
    if (S.lob !== 'all') p.set('lob', S.lob); if (S.canal !== 'all' && S.lob === 'b2b') p.set('canal', S.canal);
    if (S.per !== 'ytd') p.set('per', S.per);
    if (S.vista !== 'comp') p.set('vista', S.vista); if (S.serie !== 'R') p.set('serie', S.serie);
    if (S.base !== 'nr') p.set('base', S.base);
    if (S.fmt !== 'M') p.set('fmt', S.fmt); if (S.dec !== 1) p.set('dec', String(S.dec));
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }

  // Meses del año fiscal en curso (abr a mar), derivado del último mes cerrado
  var FY = [], CERR = [], FYN = 27, FYL = 'FY27', FYLL = 'FY26';
  function meses() {
    var u = D.meta.ultimoCerrado, y0 = +u.slice(5, 7) >= 4 ? +u.slice(0, 4) : +u.slice(0, 4) - 1, n = (y0 + 1) % 100;
    FYN = n; FYL = 'FY' + n; FYLL = 'FY' + (n - 1);
    FY = []; for (var i = 0; i < 12; i++) { var m = (3 + i) % 12, y = y0 + (i >= 9 ? 1 : 0); FY.push(y + '-' + ('0' + (m + 1)).slice(-2) + '-01'); }
    CERR = FY.filter(function (f) { return f <= u; });
  }
  function periodo() {
    if (S.per === 'fy') return { meses: FY, label: FYL + ' completo (real + Run Rate)', fy: true };
    if (S.per.indexOf('m:') === 0) return { meses: [S.per.slice(2)], label: mesLbl(S.per.slice(2)) };
    return { meses: CERR, label: 'YTD ' + mesLbl(CERR[0]) + ' a ' + mesLbl(CERR[CERR.length - 1]) };
  }
  var esRR = function (f) { return f > D.meta.ultimoCerrado; };

  // Agregados del consolidador: A[serie][mes][clave]. Serie R = real hasta el último cerrado y Run Rate después; B = budget;
  // L = año anterior, corrido un año para alinearlo con el mes del FY en curso. Claves: las líneas de fijos y _gb / _nr / _oc.
  var IF = {}, IB = {}, CACHE = {};
  function agregar(todo) {
    var ck = todo ? 'all' : S.lob + '|' + S.canal; if (CACHE[ck]) return CACHE[ck];
    var A = { R: {}, B: {}, L: {} };
    var ser = function (s) { return s === 'act' || s === 'rr' ? 'R' : s === 'bg' ? 'B' : s === 'ly' ? 'L' : null; };
    var ok = function (lob, canal) { if (todo) return true; if (S.lob !== 'all' && lob !== S.lob) return false; return !(S.lob === 'b2b' && S.canal !== 'all' && canal !== S.canal); };
    var put = function (s, f, k, v) { if (!v) return; var m = A[s][f] || (A[s][f] = {}); m[k] = (m[k] || 0) + v; };
    D.fijos.rows.forEach(function (r) { var s = ser(r[IF.serie]); if (!s || !ok(r[IF.lob], r[IF.canal])) return; put(s, s === 'L' ? mas1(r[IF.fecha]) : r[IF.fecha], r[IF.linea], r[IF.valor]); });
    D.base.rows.forEach(function (r) {
      var s = ser(r[IB.serie]); if (!s || !ok(r[IB.lob], r[IB.canal])) return; var f = s === 'L' ? mas1(r[IB.fecha]) : r[IB.fecha];
      put(s, f, '_gb', r[IB.gb] || 0); put(s, f, '_nr', r[IB.nr] || 0); put(s, f, '_oc', r[IB.oc] || 0);
    });
    return (CACHE[ck] = A);
  }
  var suma = function (A, s, keys, ms) { var t = 0; ms.forEach(function (f) { var m = A[s][f]; if (m) keys.forEach(function (k) { t += m[k] || 0; }); }); return t; };
  // Vista "Años fiscales" (2026-12-21, Diego: el consolidador ya trae FY23 en adelante): cada FY con sus fechas reales. FY en curso = act + rr;
  // el anterior = ly; los previos = fy25, fy24, fy23 (ACT, se leen al pedirlos). Mismos meses del período elegido en cada año.
  var fyNum = function (f) { var y = +f.slice(0, 4), m = +f.slice(5, 7); return (m >= 4 ? y + 1 : y) % 100; };
  var fyMeses = function (y) { var o = []; for (var i = 0; i < 12; i++) { var m = (3 + i) % 12, a = 2000 + y - 1 + (i >= 9 ? 1 : 0); o.push(a + '-' + ('0' + (m + 1)).slice(-2) + '-01'); } return o; };
  var mmDe = function (P) { var o = {}; P.meses.forEach(function (f) { o[f.slice(5, 7)] = 1; }); return o; };
  var CACHEY = {};
  function agregarAnios(todo) {
    var ck = todo ? 'all' : S.lob + '|' + S.canal; if (CACHEY[ck]) return CACHEY[ck];
    var R = {}, ys = {}, SER = { act: 1, rr: 1, ly: 1, fy25: 1, fy24: 1, fy23: 1 };
    var ok = function (lob, canal) { if (todo) return true; if (S.lob !== 'all' && lob !== S.lob) return false; return !(S.lob === 'b2b' && S.canal !== 'all' && canal !== S.canal); };
    var put = function (f, k, v) { if (!v) return; var m = R[f] || (R[f] = {}); m[k] = (m[k] || 0) + v; ys[fyNum(f)] = 1; };
    D.fijos.rows.forEach(function (r) { if (SER[r[IF.serie]] && ok(r[IF.lob], r[IF.canal])) put(r[IF.fecha], r[IF.linea], r[IF.valor]); });
    D.base.rows.forEach(function (r) { if (!SER[r[IB.serie]] || !ok(r[IB.lob], r[IB.canal])) return; put(r[IB.fecha], '_gb', r[IB.gb] || 0); put(r[IB.fecha], '_nr', r[IB.nr] || 0); put(r[IB.fecha], '_oc', r[IB.oc] || 0); });
    return (CACHEY[ck] = { R: R, ys: Object.keys(ys).map(Number).sort(function (a, b) { return a - b; }).filter(function (y) { return y <= FYN; }) });
  }
  var ysum = function (Y, y, keys, mm) { var t = 0; fyMeses(y).forEach(function (f) { var m = Y.R[f]; if (m && mm[f.slice(5, 7)]) keys.forEach(function (k) { t += m[k] || 0; }); }); return t; };
  var anioHead = function (ys) { return ys.map(function (y) { return { t: 'FY' + y + (y === FYN ? '<span class="sm">' + (S.per === 'fy' ? 'real + RR' : 'real') + '</span>' : '') }; }); };
  // Celda de un año con la variación contra el año inmediato anterior abajo (si está)
  var tdY = function (txt, v, p, costo) { var d = p == null ? null : dpct(v, p); return td(txt + (d != null ? '<span class="sm ' + clsD(v - p, costo) + '">' + sg(d, pc) + '</span>' : '')); };
  var perAnios = function (P) { return S.per === 'fy' ? 'Años completos (el ' + FYL + ', real + Run Rate)' : S.per === 'ytd' ? 'Mismos meses en cada año (' + mesLbl(CERR[0]).slice(0, 3) + ' a ' + mesLbl(CERR[CERR.length - 1]).slice(0, 3) + ')' : 'El mismo mes en cada año (' + mesLbl(P.meses[0]).slice(0, 3) + ')'; };
  var lineaLbl = function (k) { for (var i = 0; i < D.lineas.length; i++) if (D.lineas[i][0] === k) return D.lineas[i][1]; return k; };

  // Estructura del P&L (2026-12-20, Diego): GB, NR, OC; OC Fixed Cost (Fulfilment Center Fees = Risk + Operations + Customer Service,
  // Channels, Marketing, Loyalty); Fixed Cost (IT, Capitalized IT, Sourcing Air / Non Air, Finance & Admin, General Management).
  var EST = [
    { lbl: 'OC Fixed Cost', items: [{ lbl: 'Fulfilment Center Fees', items: ['risk', 'operations', 'customer service'] }, 'channels-personnel/expenses', 'marketing-personnel/expenses', 'loyalty - personnel/expenses'] },
    { lbl: 'Fixed Cost', items: ['it - personnel/expenses', 'capitalized it', { lbl: 'Sourcing', items: ['sourcing air', 'sourcing non air'] }, 'finance & admin.', 'general management'] }
  ];
  var METR = [['_gb', 'Gross Bookings'], ['_nr', 'Net Revenue'], ['_oc', 'Operating Contribution']];
  function filasPL() {
    var usadas = {}, out = [], todas = [];
    var hojas = function (it) { return typeof it === 'string' ? [it] : it.items; };
    EST.forEach(function (b) { b.items.forEach(function (it) { hojas(it).forEach(function (k) { usadas[k] = 1; }); }); });
    // Una línea nueva que conso marque como fixed cost cae en su bloque (dentro / debajo del OC), al final
    var extra = [[], []]; D.lineas.forEach(function (l) { if (!usadas[l[0]]) extra[l[2] ? 1 : 0].push(l[0]); });
    METR.forEach(function (m) { out.push({ lbl: m[1], keys: [m[0]], cls: 'met', costo: false, met: m[0] }); });
    EST.forEach(function (b, bi) {
      var its = b.items.concat(extra[bi]), keys = [];
      its.forEach(function (it) { keys = keys.concat(hojas(it)); }); todas = todas.concat(keys);
      out.push({ lbl: b.lbl, keys: keys, cls: 'sub', lvl: 0 });
      its.forEach(function (it) {
        if (typeof it === 'string') { out.push({ lbl: lineaLbl(it), keys: [it], lvl: 1 }); return; }
        out.push({ lbl: it.lbl, keys: it.items, lvl: 1, cls: 'sub2' });
        it.items.forEach(function (k) { out.push({ lbl: lineaLbl(k), keys: [k], lvl: 2 }); });
      });
    });
    out.push({ lbl: 'Total Fixed Cost', keys: todas, cls: 'tot' });
    return out;
  }

  // Tabla genérica: filas { lbl, lvl, cls, tg (clave para abrir / cerrar), celdas[] }
  function tabla(head, filas, nota) {
    return '<div class="fc-card"><div class="fc-tw"><table class="fc-t"><thead><tr>' + head.map(function (h, i) { return '<th' + (i === 0 ? ' class="l"' : h.c ? ' class="' + h.c + '"' : '') + '>' + h.t + '</th>'; }).join('') + '</tr></thead><tbody>' +
      filas.map(function (r) {
        var cl = (r.cls || '') + (r.tg ? (S.cerr[r.tg] ? ' tg cl' : ' tg') : '');
        return '<tr' + (cl.trim() ? ' class="' + cl.trim() + '"' : '') + (r.tg ? ' data-tg="' + esc(r.tg) + '"' : '') + '><td class="l' + (r.lvl ? ' l' + r.lvl : '') + '">' + r.lbl + '</td>' + r.celdas.join('') + '</tr>';
      }).join('') + '</tbody></table></div>' + (nota ? '<p class="fc-note">' + nota + '</p>' : '') + '</div>';
  }
  var td = function (html, c) { return '<td' + (c ? ' class="' + c + '"' : '') + '>' + html + '</td>'; };
  var SERL = function (s) { return s === 'R' ? 'Real / RR' : s === 'B' ? 'Budget' : 'Año anterior'; };
  var mesHead = function (ms, s) { return ms.map(function (f) { return { t: mesLbl(f) + (s === 'R' && esRR(f) ? '<span class="sm">RR</span>' : ''), c: s === 'R' && esRR(f) ? 'rr' : '' }; }); };

  // 1. P&L
  function renderPL(P) {
    var A = agregar(false), rows = filasPL(), head, filas;
    if (S.vista === 'comp') {
      head = [{ t: 'P&amp;L · ' + UL() }, { t: P.fy ? 'Real + RR' : 'Real' }, { t: 'Budget' }, { t: 'Dif.' }, { t: '%' }, { t: 'Año ant.' }, { t: 'Dif.' }, { t: '%' }];
      filas = rows.map(function (r) {
        var a = suma(A, 'R', r.keys, P.meses), b = suma(A, 'B', r.keys, P.meses), l = suma(A, 'L', r.keys, P.meses), c = r.costo !== false;
        return { lbl: esc(r.lbl), lvl: r.lvl, cls: r.cls, celdas: [td('<b>' + m1(a) + '</b>'), td(m1(b)), td(dm(a - b), clsD(a - b, c)), td(sg(dpct(a, b), pc), clsD(a - b, c)), td(m1(l)), td(dm(a - l), clsD(a - l, c)), td(sg(dpct(a, l), pc), clsD(a - l, c))] };
      });
    } else if (S.vista === 'anio') {
      var Y = agregarAnios(false), mm = mmDe(P);
      head = [{ t: 'P&amp;L · ' + UL() }].concat(anioHead(Y.ys));
      filas = rows.map(function (r) {
        return { lbl: esc(r.lbl), lvl: r.lvl, cls: r.cls, celdas: Y.ys.map(function (y, i) { var v = ysum(Y, y, r.keys, mm), p = i && Y.ys[i - 1] === y - 1 ? ysum(Y, y - 1, r.keys, mm) : null; return tdY(m1(v), v, p, r.costo !== false); }) };
      });
    } else {
      head = [{ t: SERL(S.serie) + ' · ' + UL() }].concat(mesHead(P.meses, S.serie), [{ t: 'Total' }]);
      filas = rows.map(function (r) {
        return { lbl: esc(r.lbl), lvl: r.lvl, cls: r.cls, celdas: P.meses.map(function (f) { return td(m1(suma(A, S.serie, r.keys, [f])), S.serie === 'R' && esRR(f) ? 'rr' : ''); }).concat([td('<b>' + m1(suma(A, S.serie, r.keys, P.meses)) + '</b>')]) };
      });
    }
    return tabla(head, filas, esc(S.vista === 'anio' ? perAnios(P) + '; debajo, la variación contra el año anterior' : P.label) + '. Costos en positivo (Capitalized IT resta). En la diferencia, rojo = peor: más costo o menos GB / NR / OC. ' +
      'Sourcing Air / Non Air: por el producto del consolidador (Air = vuelos; Non Air = hoteles, paquetes y el resto).');
  }

  // 2. Ratios de eficiencia: cada costo sobre GB, NR u OC
  function renderRatios(P) {
    var A = agregar(false), bk = '_' + S.base, bl = { gb: 'GB', nr: 'NR', oc: 'OC' }[S.base], d = S.base === 'gb' ? 2 : 1;
    var rows = filasPL().filter(function (r) { return !r.met || METR.map(function (m) { return m[0]; }).indexOf(r.met) > METR.map(function (m) { return m[0]; }).indexOf(bk); });
    var rat = function (s, keys, ms) { var b = suma(A, s, [bk], ms); return b > 0 ? suma(A, s, keys, ms) / b * 100 : null; };
    var pp = function (x, y) { return x == null || y == null ? '—' : (x - y > 0 ? '+' : '') + (x - y).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' pp'; };
    var cpp = function (x, y, c) { if (x == null || y == null || Math.abs(x - y) < Math.pow(10, -d)) return ''; return (x > y) === c ? 'dn' : 'up'; };
    var head, filas;
    if (S.vista === 'comp') {
      head = [{ t: '% del ' + bl }, { t: P.fy ? 'Real + RR' : 'Real' }, { t: 'Budget' }, { t: 'Dif.' }, { t: 'Año ant.' }, { t: 'Dif.' }];
      filas = rows.map(function (r) {
        var a = rat('R', r.keys, P.meses), b = rat('B', r.keys, P.meses), l = rat('L', r.keys, P.meses), c = r.costo !== false;
        return { lbl: esc(r.lbl), lvl: r.lvl, cls: r.cls, celdas: [td('<b>' + pc(a, d) + '</b>'), td(pc(b, d)), td(pp(a, b), cpp(a, b, c)), td(pc(l, d)), td(pp(a, l), cpp(a, l, c))] };
      });
    } else if (S.vista === 'anio') {
      var Y = agregarAnios(false), mm = mmDe(P);
      var ratY = function (y, keys) { var b = ysum(Y, y, [bk], mm); return b > 0 ? ysum(Y, y, keys, mm) / b * 100 : null; };
      head = [{ t: '% del ' + bl }].concat(anioHead(Y.ys));
      filas = rows.map(function (r) {
        var c = r.costo !== false;
        return { lbl: esc(r.lbl), lvl: r.lvl, cls: r.cls, celdas: Y.ys.map(function (y, i) { var v = ratY(y, r.keys), p = i && Y.ys[i - 1] === y - 1 ? ratY(y - 1, r.keys) : null; return td(pc(v, d) + (p != null && v != null ? '<span class="sm ' + cpp(v, p, c) + '">' + pp(v, p) + '</span>' : '')); }) };
      });
    } else {
      head = [{ t: SERL(S.serie) + ' · % del ' + bl }].concat(mesHead(P.meses, S.serie), [{ t: 'Total' }]);
      filas = rows.map(function (r) {
        return { lbl: esc(r.lbl), lvl: r.lvl, cls: r.cls, celdas: P.meses.map(function (f) { return td(pc(rat(S.serie, r.keys, [f]), d), S.serie === 'R' && esRR(f) ? 'rr' : ''); }).concat([td('<b>' + pc(rat(S.serie, r.keys, P.meses), d) + '</b>')]) };
      });
    }
    var segB = '<div class="fc-seg">' + [['gb', '% GB'], ['nr', '% NR'], ['oc', '% OC']].map(function (o) { return '<button type="button" data-base="' + o[0] + '" class="' + (S.base === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
    return '<div class="fc-tools"><div class="fc-f"><label>Sobre</label>' + segB + '</div></div>' +
      tabla(head, filas, esc(P.label) + '. Cada línea dividida por el ' + bl + ' del mismo período y filtro. Diferencias en puntos porcentuales; rojo = el costo pesa más.' +
        (S.base === 'oc' ? ' Ojo: el OC ya tiene descontado el OC Fixed Cost.' : ''));
  }

  // Excel "B2B Last 3 Years", hoja "B2B total": línea del P&L × concepto (Exp. Rep.) × mes. Solo B2B + B2B2C juntos y solo reales.
  var PAYROLL = ['Salaries', 'Bonus & Commissions'];
  var XL = [
    ['OC Fixed Cost', ['fulfilment center fees', 'channels-personnel/expenses', 'marketing-personnel/expenses', 'loyalty - personnel/expenses']],
    ['Fixed Cost', ['it - personnel/expenses', 'capitalized it', 'sourcing', 'finance & admin.', 'general management']]
  ];
  var xLbl = function (k) { return k === 'fulfilment center fees' ? 'Fulfilment Center Fees' : k === 'sourcing' ? 'Sourcing' : lineaLbl(k); };
  var XA = null, XMES = {};
  function excelAgg() {
    if (XA || !D.excel) return XA;
    var ix = {}; D.excel.cols.forEach(function (c, i) { ix[c] = i; });
    XA = { R: {}, L: {} }; XMES = {};
    var put = function (s, f, k, v) { var m = XA[s][f] || (XA[s][f] = {}); m[k] = (m[k] || 0) + v; };
    D.excel.rows.forEach(function (r) {
      var f = r[ix.fecha], k = String(r[ix.linea]).toLowerCase() + '\u0001' + r[ix.gasto], v = r[ix.valor];
      XMES[f] = 1; put('R', f, k, v); put('L', mas1(f), k, v);
    });
    // Líneas del Excel que no están en la estructura: al final de Fixed Cost
    var conoc = {}; XL.forEach(function (b) { b[1].forEach(function (k) { conoc[k] = 1; }); });
    Object.keys(XA.R).forEach(function (f) { Object.keys(XA.R[f]).forEach(function (k) { var l = k.split('\u0001')[0]; if (!conoc[l]) { conoc[l] = 1; XL[1][1].push(l); } }); });
    return XA;
  }
  var xsum = function (s, pred, ms) { var t = 0; ms.forEach(function (f) { var m = XA[s][f]; if (m) Object.keys(m).forEach(function (k) { if (pred(k.split('\u0001'))) t += m[k]; }); }); return t; };
  var xMeses = function (P) { return P.meses.filter(function (f) { return XMES[f]; }); };

  // 3. Payroll / non payroll por línea, con el detalle de cada concepto
  function renderExcel(P) {
    if (!D.excel) return '<div class="fc-card"><p class="fc-note">Todavía no se subió el Excel de detalle (scripts/fixed-cost-upload.py).</p></div>';
    excelAgg();
    var ms = xMeses(P), s = S.serie === 'L' ? 'L' : 'R';
    // Años fiscales: todos los meses del Excel que caen en los meses del período (para elegir qué conceptos mostrar)
    var mmX = mmDe(P), XYS = [];
    if (S.vista === 'anio') { ms = Object.keys(XMES).sort().filter(function (f) { return mmX[f.slice(5, 7)] && !esRR(f); }); ms.forEach(function (f) { var y = fyNum(f); if (XYS.indexOf(y) < 0) XYS.push(y); }); }
    if (!ms.length) return '<div class="fc-card"><p class="fc-note">El Excel llega hasta ' + esc(mesLbl(D.excel.meta.hasta)) + ': no tiene meses de este período.</p></div>';
    var conceptos = function (l, pay) {
      var g = {}; [ms, ms].forEach(function (mm, i) { mm.forEach(function (f) { var m = XA[i ? 'L' : 'R'][f]; if (m) Object.keys(m).forEach(function (k) { var p = k.split('\u0001'); if (p[0] === l && (PAYROLL.indexOf(p[1]) >= 0) === pay) g[p[1]] = (g[p[1]] || 0) + Math.abs(m[k]); }); }); });
      return Object.keys(g).filter(function (x) { return g[x] >= 0.5; }).sort(function (a, b) { return pay ? PAYROLL.indexOf(a) - PAYROLL.indexOf(b) : g[b] - g[a]; });
    };
    var rows = [], tot = function () { return true; };
    var isPay = function (g) { return PAYROLL.indexOf(g) >= 0; };
    XL.forEach(function (b) {
      var enB = function (p) { return b[1].indexOf(p[0]) >= 0; };
      rows.push({ lbl: b[0], pred: enB, cls: 'sub', lvl: 0, base: enB });
      b[1].forEach(function (l) {
        var enL = function (p) { return p[0] === l; };
        if (!xsum('R', enL, ms) && !xsum('L', enL, ms)) return;
        rows.push({ lbl: xLbl(l), pred: enL, lvl: 1, tg: 'l:' + l, cls: 'sub2', base: enL });
        if (S.cerr['l:' + l]) return;
        [[true, 'Payroll'], [false, 'Non payroll']].forEach(function (pp) {
          var pr = function (p) { return p[0] === l && isPay(p[1]) === pp[0]; };
          rows.push({ lbl: pp[1], pred: pr, lvl: 2, tg: (pp[0] ? 'p:' : 'n:') + l, base: enL });
          if (S.cerr[(pp[0] ? 'p:' : 'n:') + l]) return;
          conceptos(l, pp[0]).forEach(function (g) { rows.push({ lbl: g, pred: function (p) { return p[0] === l && p[1] === g; }, lvl: 3, cls: 'cpt', base: enL }); });
        });
      });
    });
    rows.push({ lbl: 'Total Payroll', pred: function (p) { return isPay(p[1]); }, cls: 'grp', base: tot });
    rows.push({ lbl: 'Total Non payroll', pred: function (p) { return !isPay(p[1]); }, base: tot });
    rows.push({ lbl: 'Total costos (Excel)', pred: tot, cls: 'tot', base: tot });
    var head, filas;
    if (S.vista === 'comp') {
      head = [{ t: 'Línea / concepto · ' + UL() }, { t: 'Real' }, { t: 'Año ant.' }, { t: 'Dif.' }, { t: '%' }, { t: '% de la línea' }];
      filas = rows.map(function (r) {
        var a = xsum('R', r.pred, ms), l = xsum('L', r.pred, ms), bs = xsum('R', r.base, ms);
        return { lbl: esc(r.lbl), lvl: r.lvl, cls: r.cls, tg: r.tg, celdas: [td('<b>' + m1(a) + '</b>'), td(m1(l)), td(dm(a - l), clsD(a - l)), td(sg(dpct(a, l), pc), clsD(a - l)), td(r.lvl ? pc(bs > 0 ? a / bs * 100 : null) : '')] };
      });
    } else if (S.vista === 'anio') {
      var msY = function (y) { return ms.filter(function (f) { return fyNum(f) === y; }); };
      head = [{ t: 'Línea / concepto · ' + UL() }].concat(XYS.map(function (y) { var m = msY(y); return { t: 'FY' + y + '<span class="sm">' + mesLbl(m[0]).slice(0, 3) + ' a ' + mesLbl(m[m.length - 1]) + '</span>' }; }));
      filas = rows.map(function (r) { return { lbl: esc(r.lbl), lvl: r.lvl, cls: r.cls, tg: r.tg, celdas: XYS.map(function (y, i) { var v = xsum('R', r.pred, msY(y)), p = i && XYS[i - 1] === y - 1 && msY(y).length === msY(y - 1).length ? xsum('R', r.pred, msY(y - 1)) : null; return tdY(m1(v), v, p, true); }) }; });
    } else {
      head = [{ t: (s === 'R' ? 'Real' : 'Año anterior') + ' · ' + UL() }].concat(ms.map(function (f) { return { t: mesLbl(s === 'L' ? menos1(f) : f) }; }), [{ t: 'Total' }]);
      filas = rows.map(function (r) { return { lbl: esc(r.lbl), lvl: r.lvl, cls: r.cls, tg: r.tg, celdas: ms.map(function (f) { return td(m1(xsum(s, r.pred, [f]))); }).concat([td('<b>' + m1(xsum(s, r.pred, ms)) + '</b>')]) }; });
    }
    var X = D.excel.meta, falta = P.meses.length > ms.length;
    var tools = '<div class="fc-tools"><div class="fc-seg"><button type="button" data-xall="open">Abrir todo</button><button type="button" data-xall="close">Cerrar todo</button></div></div>';
    return tools + tabla(head, filas, (S.vista === 'anio' ? 'Años fiscales con Excel (empieza en abr-24); la variación contra el año anterior, solo con la misma cantidad de meses' : mesLbl(ms[0]) + ' a ' + mesLbl(ms[ms.length - 1])) + (falta ? ' (el Excel tiene reales hasta ' + esc(mesLbl(X.hasta)) + ')' : '') + '. ' +
      'Payroll = Salaries + Bonus &amp; Commissions; el resto es non payroll. Tocá una línea o "Payroll / Non payroll" para abrirla o cerrarla. ' +
      'Fuente: ' + esc(X.fuente || 'Excel') + ', hoja ' + esc(X.hoja || 'B2B total') + ' (B2B + B2B2C juntos: no cambia con el filtro de LoB). Fulfilment Center Fees = Risk + Operations + Customer Service; Sourcing sin abrir en Air / Non Air.');
  }

  // 4. Conciliación: Excel contra consolidador, mismas líneas y meses, B2B + B2B2C total
  function renderConc(P) {
    if (!D.excel) return '';
    excelAgg();
    var A = agregar(true), ms = xMeses(P).filter(function (f) { return !esRR(f); });
    if (S.vista === 'anio') { var mmC = mmDe(P); ms = Object.keys(XMES).sort().filter(function (f) { return mmC[f.slice(5, 7)] && !esRR(f); }); }
    if (!ms.length) return '<div class="fc-card"><p class="fc-note">No hay meses con real en el Excel y en el consolidador para este período.</p></div>';
    var mapa = D.excelAConso || {}, filas = [], usadas = {};
    XL.forEach(function (b) { b[1].forEach(function (l) { var cs = mapa[l] || [l]; cs.forEach(function (k) { usadas[k] = 1; }); filas.push({ lbl: xLbl(l) + (cs.length > 1 ? ' <span class="sm">= ' + cs.map(lineaLbl).join(' + ') + '</span>' : ''), x: [l], c: cs }); }); });
    D.lineas.forEach(function (l) { if (!usadas[l[0]]) filas.push({ lbl: esc(l[1]) + ' <span class="sm">no está en el Excel</span>', x: [], c: [l[0]] }); });
    var xs = function (s, f, mm) { return xsum(s, function (p) { return f.x.indexOf(p[0]) >= 0; }, mm); };
    var Yc = agregarAnios(true);
    // En años fiscales, el consolidador sale de las fechas reales (fy23... / ly / act), no de las series alineadas al año en curso
    var cs = function (s, f, mm) { if (S.vista === 'anio') { var t = 0; mm.forEach(function (x) { var m = Yc.R[x]; if (m) f.c.forEach(function (k) { t += m[k] || 0; }); }); return t; } return suma(A, s, f.c, mm); };
    var all = { x: [], c: [] }; filas.forEach(function (f) { all.x = all.x.concat(f.x); all.c = all.c.concat(f.c); });
    var est = function (x, c) { var d = x - c; return Math.abs(d) < Math.max(1000, Math.abs(c) * 0.005) ? '<span class="up">OK</span>' : '<span class="dn">Revisar</span>'; };
    var head, rows;
    if (S.vista === 'comp') {
      head = [{ t: 'Línea · ' + UL() }, { t: 'Excel' }, { t: 'Consolidador' }, { t: 'Dif.' }, { t: 'Dif. %' }, { t: '' }, { t: 'Excel año ant.' }, { t: 'Conso año ant.' }, { t: 'Dif.' }, { t: '' }];
      rows = filas.concat([Object.assign({ lbl: 'Total', cls: 'tot' }, all)]).map(function (f) {
        var x = xs('R', f, ms), c = cs('R', f, ms), xl = xs('L', f, ms), cl = cs('L', f, ms);
        return { lbl: f.lbl, cls: f.cls, celdas: [td(m1(x)), td(m1(c)), td(dm(x - c)), td(Math.abs(c) >= 5e4 ? sg((x - c) / Math.abs(c) * 100, pc) : '—'), td(est(x, c)), td(m1(xl)), td(m1(cl)), td(dm(xl - cl)), td(est(xl, cl))] };
      });
    } else {
      var cols = ms.map(function (f) { return [f]; }), hd = ms.map(function (f) { return { t: mesLbl(f) }; }), conTot = true;
      if (S.vista === 'anio') {
        var yy = []; ms.forEach(function (f) { var y = fyNum(f); if (yy.indexOf(y) < 0) yy.push(y); });
        cols = yy.map(function (y) { return ms.filter(function (f) { return fyNum(f) === y; }); });
        hd = yy.map(function (y, i) { return { t: 'FY' + y + '<span class="sm">' + mesLbl(cols[i][0]).slice(0, 3) + ' a ' + mesLbl(cols[i][cols[i].length - 1]) + '</span>' }; }); conTot = false;
      }
      head = [{ t: 'Excel − consolidador · ' + UL() }].concat(hd, conTot ? [{ t: 'Total' }] : []);
      var fila = function (lbl, fn, cls) { return { lbl: lbl, cls: cls, celdas: cols.map(function (c) { return td(fn(c)); }).concat(conTot ? [td('<b>' + fn(ms) + '</b>')] : []) }; };
      rows = filas.map(function (f) { return fila(f.lbl, function (mm) { return dm(xs('R', f, mm) - cs('R', f, mm)); }); }).concat([
        fila('Total Excel', function (mm) { return m1(xs('R', all, mm)); }, 'grp'),
        fila('Total consolidador', function (mm) { return m1(cs('R', all, mm)); }),
        fila('Diferencia', function (mm) { return dm(xs('R', all, mm) - cs('R', all, mm)); }, 'tot')]);
    }
    return tabla(head, rows, mesLbl(ms[0]) + ' a ' + mesLbl(ms[ms.length - 1]) + ', solo meses con real en las dos fuentes; B2B + B2B2C total (no usa el filtro de LoB). ' +
      'Año ant. = los mismos meses un año antes. OK = diferencia menor a 0,5% (o a US$ 1.000).');
  }

  // Barra de filtros
  function renderBar() {
    var per = '<option value="ytd"' + (S.per === 'ytd' ? ' selected' : '') + '>YTD (abr a ' + esc(mesLbl(D.meta.ultimoCerrado)) + ')</option>' +
      CERR.slice().reverse().map(function (f) { return '<option value="m:' + f + '"' + (S.per === 'm:' + f ? ' selected' : '') + '>' + esc(mesLbl(f)) + '</option>'; }).join('') +
      '<option value="fy"' + (S.per === 'fy' ? ' selected' : '') + '>' + FYL + ' completo (real + RR)</option>';
    var seg = function (k, opts) { return '<div class="fc-seg" role="tablist">' + opts.map(function (o) { return '<button type="button" data-' + k + '="' + o[0] + '" class="' + (String(S[k]) === String(o[0]) ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>'; };
    $('fc-bar').innerHTML =
      '<div class="fc-f"><label>LoB</label>' + seg('lob', [['all', 'B2B + B2B2C'], ['b2b', 'B2B'], ['b2b2c', 'B2B2C']]) + '</div>' +
      (S.lob === 'b2b' ? '<div class="fc-f"><label>Canal</label>' + seg('canal', [['all', 'Total'], ['may', 'API'], ['min', 'HTML']]) + '</div>' : '') +
      '<div class="fc-f"><label for="fc-per">Período</label><select id="fc-per">' + per + '</select></div>' +
      '<div class="fc-f"><label>Vista</label>' + seg('vista', [['comp', 'Comparativo'], ['mes', 'Mes a mes'], ['anio', 'Años fiscales']]) + '</div>' +
      (S.vista === 'mes' ? '<div class="fc-f"><label>Serie</label>' + seg('serie', [['R', 'Real / RR'], ['B', 'Budget'], ['L', 'Año ant.']]) + '</div>' : '') +
      '<div class="fc-f"><label>Números</label>' + seg('fmt', [['E', 'Enteros'], ['K', 'K (miles)'], ['M', 'M (millones)']]) + '</div>' +
      '<div class="fc-f"><label>Decimales</label>' + seg('dec', [[0, '0'], [1, '1'], [2, '2']]) + '</div>';
  }

  function render() {
    var P = periodo();
    renderBar();
    var warn = (D.faltantes || []).map(function (t) { return '<div class="fc-warn">' + esc(t) + '</div>'; }).join('');
    var sec = function (n, t, sub, html) { return html ? '<section class="fc-sec"><h2><span class="n">' + n + '</span>' + t + '</h2>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + html + '</section>' : ''; };
    var lobTxt = S.lob === 'all' ? 'B2B + B2B2C' : S.lob === 'b2b' ? 'B2B' + (S.canal !== 'all' ? ' · ' + (S.canal === 'may' ? 'API' : 'HTML') : '') : 'B2B2C';
    $('fc-body').innerHTML = warn +
      sec(1, 'P&amp;L', 'Consolidador · ' + esc(lobTxt) + ' · ' + esc(P.label) + '.', renderPL(P)) +
      sec(2, 'Ratios de eficiencia', 'Consolidador · ' + esc(lobTxt) + '. Cuánto pesa cada línea de costo sobre el GB, el NR o el OC.', renderRatios(P)) +
      sec(3, 'Payroll y non payroll por línea', 'Excel de detalle · B2B + B2B2C · solo reales' + (S.vista === 'mes' && S.serie === 'B' ? ' (no tiene budget: muestra el real)' : '') + '.', renderExcel(P)) +
      sec(4, 'Conciliación: Excel contra consolidador', 'Que la suma de costos del Excel coincida con el consolidador en el mismo período.', renderConc(P));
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

  document.addEventListener('change', function (ev) { var t = ev.target; if (t && D && t.id === 'fc-per') { S.per = t.value; render(); } });
  document.addEventListener('click', function (ev) {
    if (!D) return;
    var tr = ev.target.closest('tr[data-tg]');
    if (tr) { var k = tr.dataset.tg; S.cerr[k] = !S.cerr[k]; render(); return; }
    var b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.lob) { S.lob = b.dataset.lob; if (S.lob !== 'b2b') S.canal = 'all'; }
    else if (b.dataset.canal) S.canal = b.dataset.canal;
    else if (b.dataset.vista) S.vista = b.dataset.vista;
    else if (b.dataset.serie) S.serie = b.dataset.serie;
    else if (b.dataset.base) S.base = b.dataset.base;
    else if (b.dataset.fmt) S.fmt = b.dataset.fmt;
    else if (b.dataset.dec) S.dec = +b.dataset.dec;
    else if (b.dataset.xall) { S.cerr = {}; if (b.dataset.xall === 'close') XL.forEach(function (x) { x[1].forEach(function (l) { S.cerr['l:' + l] = true; }); }); }
    else return;
    render();
  });
  load();
})();`;

function fixedCostPage({ basePath }) {
  const back = `<a class="fc-home" href="${escapeHtml(basePath)}/" title="Volver al menú principal de B2B Ecosystem">🏠 Home</a>`;
  const cfg = JSON.stringify({ api: `${basePath}/fixed-cost/data` }).replace(/</g, '\\u003c');
  return shell(`${CSS}<div id="fc-root">
    <div class="fc-hero">
      <h1>Fixed Cost <span class="fc-lock" title="Solo algunas cuentas pueden ver esta sección">Acceso restringido</span></h1>
      <p><b>Costos fijos de B2B y B2B2C, como tablero de datos:</b> el P&amp;L del consolidador, los ratios de eficiencia, la apertura payroll / non payroll del Excel de detalle y la conciliación entre las dos fuentes.</p>
      <p class="fc-note" id="fc-upd"></p>
    </div>
    <div class="fc-bar" id="fc-bar"></div>
    <div id="fc-body"><div class="fc-load">Cargando…</div></div>
    <p class="fc-note">Costos fijos: las líneas que la vista gestional del P&amp;L marca como "fixed cost". OC Fixed Cost = las que el Operating Contribution ya descuenta; Fixed Cost = las que van debajo del OC. Montos en US$ nominales (AS REPORTED), en positivo.</p>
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
