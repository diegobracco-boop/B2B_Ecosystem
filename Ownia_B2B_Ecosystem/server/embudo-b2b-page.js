// "Cosechas B2B" (2026-11-17, Diego; antes "Embudo B2B"): página para seguir semana a semana / mes a mes qué pasa con lo que vende B2B (vendido →
// cancelado / pendiente / confirmado → reconocido / a reconocer) y por qué el GD y el RI del Daily no coinciden en un mismo mes.
// Los números los arma server/embudo-b2b.js (GET <base>/cosechas-b2b/data); acá solo se dibuja. Estado en la URL
// (?pais=&canal=&producto=&desde=&hasta=&mes=) para poder compartir una vista.
const { shell, escapeHtml } = require('./index-page');

const CSS = `<style>
  .wrap { max-width: 1360px; }
  .eb-home { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 8px; border: 1px solid currentColor; font-size: 12px; font-weight: 600; text-decoration: none; color: var(--text); opacity: .8; }
  .eb-home:hover { opacity: 1; }
  :root { --ant1: #8e9bb8; --ant2: #6f7d9c; --ant3: #546180; --ant4: #3d4864;
    --up: #1db37a; --dn: #f0616d; --warn: #f5a524; --muted: #6b6b80; --ref: #8a8aa3;
    --c1: #3987e5; --c2: #d95926; --c3: #199e70; --c4: #c98500; --c5: #d55181; --c6: #9085e9; }
  :root[data-theme="light"] { --ant1: #b9c2d6; --ant2: #95a1bb; --ant3: #717f9d; --ant4: #505d7b;
    --up: #0f8a5f; --dn: #d93a46; --warn: #d98a00; --muted: #b4b4bd; --ref: #8e8e93;
    --c1: #2a78d6; --c2: #eb6834; --c3: #1baf7a; --c4: #eda100; --c5: #e87ba4; --c6: #6250d6; }
  .eb-hero h1 { font-size: clamp(30px, 4.6vw, 44px); font-weight: 600; letter-spacing: -0.03em; line-height: 1.1; text-wrap: balance; }
  .eb-hero p { margin-top: 8px; color: var(--text-2); font-size: 15px; max-width: 80ch; }
  .eb-wip { display: inline-block; vertical-align: middle; margin-left: 12px; padding: 3px 10px; border-radius: 999px; font-size: 13px; font-weight: 700;
    letter-spacing: .08em; color: #8a5a00; background: #ffe7a8; box-shadow: inset 0 0 0 1px #f0c040; }
  /* HTML / API: dos negocios, siempre uno a la vez */
  .eb-biz { display: inline-flex; gap: 4px; margin-top: 22px; padding: 4px; border-radius: 999px; background: var(--tile); box-shadow: inset 0 0 0 1px var(--line); }
  .eb-biz button { display: flex; align-items: baseline; gap: 8px; border: 0; background: transparent; color: var(--text-2); font: inherit; cursor: pointer;
    padding: 8px 20px; border-radius: 999px; }
  .eb-biz button b { font-size: 16px; font-weight: 600; letter-spacing: .01em; }
  .eb-biz button span { font-size: 12.5px; opacity: .8; }
  .eb-biz button:hover:not(.on) { background: var(--tile-hover); color: var(--text); }
  .eb-biz button.on { background: var(--primary); color: #fff; }
  .eb-bar { position: sticky; top: 0; z-index: 4; display: flex; flex-wrap: wrap; gap: 10px; align-items: end; padding: 14px 0; margin: 18px 0 8px;
    background: var(--bg); border-bottom: 1px solid var(--line); }
  .eb-f { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .eb-f label { font-size: 11px; color: var(--text-3); text-transform: uppercase; letter-spacing: .06em; }
  .eb-f select { font: inherit; font-size: 13.5px; color: var(--text); background: var(--tile); border: 1px solid var(--line); border-radius: 9px; padding: 6px 8px; max-width: 220px; }
  /* Selector de país: Total + un botón por mercado con su bandera (SVG: Windows no dibuja los emoji de banderas) */
  .eb-pais { display: flex; flex-wrap: wrap; gap: 6px; flex-basis: 100%; }
  .eb-pais button { display: inline-flex; align-items: center; gap: 7px; border: 0; font: inherit; font-size: 13px; cursor: pointer; color: var(--text-2);
    background: var(--tile); box-shadow: inset 0 0 0 1px var(--line); padding: 6px 12px 6px 8px; border-radius: 999px; }
  .eb-pais button:hover:not(.on) { color: var(--text); background: var(--tile-hover); }
  .eb-pais button.on { background: var(--primary); color: #fff; box-shadow: none; }
  .eb-pais button.tot { font-weight: 600; }
  .eb-flag { width: 21px; height: 14px; border-radius: 3px; flex: none; box-shadow: 0 0 0 1px rgba(0,0,0,.25); overflow: hidden; display: inline-block; vertical-align: -2px; }
  .eb-flag.glb { box-shadow: none; }
  /* Resumen regional / activos / agencias */
  .eb-ins { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; margin-bottom: 16px; }
  .eb-ins > div { background: var(--bg); border-radius: 12px; padding: 12px 14px; box-shadow: inset 0 0 0 1px var(--line), inset 3px 0 0 var(--ic, var(--primary)); font-size: 13.5px; line-height: 1.45; color: var(--text-2); }
  .eb-ins b { color: var(--text); }
  .eb-ins .h { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--text-3); margin-bottom: 4px; }
  .eb-t tr[data-pais] { cursor: pointer; }
  .eb-t td .sm { display: block; color: var(--text-3); font-size: 11.5px; font-weight: 400; }
  .eb-vt { display: grid; grid-template-columns: minmax(150px, 190px) 1fr auto; gap: 8px 12px; align-items: center; font-size: 13px; font-variant-numeric: tabular-nums; margin: 6px 0 16px; }
  .eb-vt .b { height: 14px; border-radius: 4px; background: var(--warn); min-width: 2px; }
  .eb-vt .b.hot { background: var(--dn); }
  .eb-vt .b.old { background: var(--muted); }
  .eb-vt .v { text-align: right; white-space: nowrap; }
  .eb-vt .v span { color: var(--text-3); margin-left: 6px; }
  .eb-clear { border: 0; background: none; color: var(--link); font: inherit; font-size: 13px; cursor: pointer; padding: 6px 4px; }
  .eb-lead { margin-top: 14px; font-size: 16px; line-height: 1.6; max-width: 90ch; }
  .eb-lead b { font-variant-numeric: tabular-nums; }
  .eb-sec { margin-top: 32px; }
  .eb-sec > h2 { font-size: 19px; font-weight: 600; letter-spacing: -0.01em; margin-bottom: 4px; text-wrap: balance; }
  .eb-sec h3 { font-size: 16px; font-weight: 600; margin: 26px 0 4px; }
  .eb-sec > .sub { font-size: 13.5px; color: var(--text-2); margin-bottom: 14px; max-width: 90ch; }
  .eb-card { background: var(--tile); border-radius: 18px; padding: 16px clamp(12px, 2vw, 20px); box-shadow: inset 0 0 0 1px var(--line); min-width: 0; }
  .eb-note { font-size: 12.5px; color: var(--text-3); margin-top: 12px; max-width: 100ch; }
  .eb-tr { position: relative; height: 24px; }
  .eb-b { position: absolute; top: 0; bottom: 0; border-radius: 4px; min-width: 2px; }
  .eb-b.ol { background: transparent !important; border: 1.5px dashed var(--ref); }
  .eb-lg { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12.5px; color: var(--text-2); margin-bottom: 8px; align-items: center; }
  .eb-lg i { display: inline-block; width: 18px; height: 0; border-top: 2.5px solid; vertical-align: middle; margin-right: 6px; }
  .eb-lg i.d { border-top-style: dashed; }
  .eb-ch { position: relative; }
  .eb-ch svg { display: block; width: 100%; height: auto; overflow: visible; }
  .eb-ch .ax { fill: var(--text-3); font-size: 11px; }
  .eb-ch .gl { stroke: var(--line); }
  .eb-ch .ln { fill: none; stroke-width: 2.2; }
  .eb-ch .gd { stroke: var(--ref); }
  .eb-tip { position: absolute; pointer-events: none; background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px;
    font-size: 12.5px; font-variant-numeric: tabular-nums; box-shadow: 0 6px 24px rgba(0,0,0,.25); z-index: 3; min-width: 200px; }
  .eb-tip b { display: block; margin-bottom: 4px; }
  .eb-tip div { display: flex; justify-content: space-between; gap: 14px; color: var(--text-2); }
  .eb-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 14px; margin-bottom: 18px; }
  .eb-kpi .l { font-size: 12.5px; color: var(--text-2); }
  .eb-kpi .n { font-size: clamp(22px, 2.6vw, 28px); font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .eb-st { display: grid; grid-template-columns: minmax(130px, 170px) 1fr; gap: 10px 16px; align-items: center; }
  .eb-st .tr { display: flex; height: 28px; border-radius: 5px; overflow: hidden; }
  .eb-st .tr > div { height: 100%; }
  /* Puente GD vs RI: cada barra con su propia leyenda; "en el mes" (lo común entre vendido y RI) arranca las dos barras */
  .eb-pz { display: grid; grid-template-columns: minmax(130px, 170px) 1fr; gap: 6px 16px; }
  .eb-pz .bl { font-size: 14px; font-weight: 600; padding-top: 5px; }
  .eb-pz .bl small { display: block; font-size: 12px; font-weight: 400; color: var(--text-3); }
  .eb-pz .tr { display: flex; height: 30px; border-radius: 6px; overflow: hidden; }
  .eb-pz .tr > div { height: 100%; display: flex; align-items: center; justify-content: center; overflow: hidden; white-space: nowrap;
    font-size: 12px; font-weight: 600; color: #fff; font-variant-numeric: tabular-nums; box-shadow: inset -1px 0 0 rgba(0,0,0,.25); }
  .eb-pz .tr > div.gd { background: repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in srgb, var(--ref) 35%, transparent) 6px 8px);
    box-shadow: inset 0 0 0 1.5px var(--ref); color: var(--text); border-radius: 6px; }
  .eb-pz .lg { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 7px 0 18px; font-size: 12.5px; color: var(--text-2); font-variant-numeric: tabular-nums; }
  .eb-pz .lg span { white-space: nowrap; }
  .eb-pz .lg i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
  .eb-pz .lg b { color: var(--text); font-weight: 600; margin-left: 4px; }
  .eb-pz .lg em { font-style: normal; color: var(--text-3); margin-left: 4px; }
  .eb-msg { font-size: 15px; line-height: 1.5; margin: 0 0 16px; max-width: 90ch; }
  .eb-msg .k { display: inline-block; width: 10px; height: 10px; border-radius: 3px; vertical-align: 0; margin-right: 4px; }
  .eb-sl { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 6px 26px; margin-top: 14px; font-size: 13px; font-variant-numeric: tabular-nums; }
  .eb-sl div { display: flex; justify-content: space-between; gap: 10px; }
  .eb-sl i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 7px; vertical-align: -1px; }
  .eb-sl span.p { color: var(--text-3); margin-left: 6px; }
  .eb-tw { overflow-x: auto; }
  .eb-t { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  .eb-t th { text-align: right; padding: 6px 8px; font-size: 10.5px; font-weight: 500; color: var(--text-3); text-transform: uppercase; letter-spacing: .04em; line-height: 1.25; vertical-align: bottom; }
  .eb-t th.l, .eb-t td.l { text-align: left; }
  .eb-t td { padding: 7px 8px; border-top: 1px solid var(--line); text-align: right; white-space: nowrap; }
  .eb-t td.l small { white-space: normal; max-width: 220px; }
  .eb-t tr.click { cursor: pointer; }
  .eb-t tr.click:hover td { background: var(--tile-hover); }
  .eb-t tr.tot td { font-weight: 600; border-top: 2px solid var(--line); }
  .up { color: var(--up); } .dn { color: var(--dn); }
  .eb-notes { margin-top: 34px; font-size: 12.5px; color: var(--text-3); line-height: 1.6; }
  .eb-notes li { margin-left: 18px; }
  .eb-load { color: var(--text-3); font-size: 14px; padding: 30px 0; }
  .eb-err { color: var(--dn); font-size: 14px; padding: 20px 0; }
  /* Árbol: cada columna es un nivel; el alto de cada caja es proporcional a su GB (con un mínimo para que se lea) */
  .eb-tree { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 14px; min-height: 480px; }
  .eb-tree .root { display: flex; min-width: 0; }
  .eb-tree .root > .eb-node { flex: 1; }
  .eb-tree .brs { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .eb-tree .br { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; }
  .eb-tree .br > .eb-node { height: 100%; }
  .eb-tree .kids { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .eb-tree .kid { display: flex; }
  .eb-tree .kid > .eb-node { flex: 1; }
  .eb-tree .br.zero, .eb-tree .kid.zero { flex: none !important; }
  .eb-gdrow { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 14px; margin-top: 14px; }
  .eb-node { position: relative; border-radius: 12px; padding: 14px 14px; min-height: 88px; display: flex; flex-direction: column; justify-content: center; gap: 2px;
    background: var(--bg); box-shadow: inset 0 0 0 1px var(--line), inset 4px 0 0 var(--nc, var(--primary)); font-variant-numeric: tabular-nums; min-width: 0; }
  .eb-node .t { font-size: 13px; color: var(--text-2); }
  .eb-node .n { font-size: 20px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; }
  .eb-node .p { font-size: 12.5px; color: var(--text-3); }
  .eb-node .p b { color: var(--text); font-weight: 600; }
  .eb-node.zero { flex-direction: row; align-items: baseline; justify-content: flex-start; gap: 10px; padding: 9px 14px; min-height: 0; }
  .eb-node.zero .n { font-size: 14px; }
  .eb-node.zero .p { display: none; }
  .eb-node.ghost { background: transparent; box-shadow: none; min-height: 0; padding: 0; }
  .eb-node.gd { box-shadow: inset 0 0 0 1.5px var(--ref); border: 0; background: transparent; }
  .eb-node.gd::before { content: ''; position: absolute; inset: 0; border-radius: 12px; border: 1.5px dashed var(--ref); }
  .eb-tree .lbl { font-size: 11px; color: var(--text-3); text-transform: uppercase; letter-spacing: .06em; margin-bottom: 6px; }
  /* Gradiente vs real */
  .eb-sum { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; margin-bottom: 16px; }
  .eb-t td.inm { color: var(--text-3); }
  .eb-t tr.inm td { background: repeating-linear-gradient(135deg, transparent 0 6px, var(--line) 6px 7px); }
  .eb-ch .bc { fill: var(--dn); }
  .eb-ch .bc.inm { fill-opacity: .4; }
  .eb-ch .bg { fill: none; stroke: var(--text); stroke-width: 2; }
  /* Cosecha */
  .eb-cos td.h { color: var(--text); }
  .eb-cos td.fut { color: var(--text-3); font-style: italic; }
  .eb-cos th, .eb-cos td { padding: 6px 6px; font-size: 12.5px; }
  .eb-seg2 { display: inline-flex; background: var(--bg); border-radius: 10px; padding: 3px; box-shadow: inset 0 0 0 1px var(--line); margin-bottom: 12px; }
  .eb-seg2 button { border: 0; background: transparent; color: var(--text-2); font: inherit; font-size: 13px; padding: 5px 12px; border-radius: 8px; cursor: pointer; }
  .eb-seg2 button.on { background: var(--primary); color: #fff; }
  .eb-pbar { display: inline-block; height: 8px; border-radius: 4px; background: var(--dn); vertical-align: middle; margin-right: 8px; }
  .eb-t td small { display: block; color: var(--text-3); font-size: 11px; }
  @media (max-width: 640px) {
    .eb-st { grid-template-columns: 1fr; }
    .eb-pz { grid-template-columns: 1fr; }
    .eb-tree { grid-template-columns: 1fr; gap: 10px; min-height: 0; }
    .eb-tree .br { grid-template-columns: 1fr; flex: none !important; }
    .eb-tree .kids { padding-left: 16px; }
    .eb-gdrow { grid-template-columns: 1fr; }
    .eb-node { flex: none !important; }
  }
</style>`;

const SCRIPT = `(function () {
  var CFG = window.EB_CFG, S = { f: {} }, D = null, seq = 0;
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var KEYS = ['pais', 'canal', 'producto', 'desde', 'hasta', 'mes'];
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function mes(ym) {
    if (!ym) return '—';
    var s = MESES[+ym.slice(5, 7) - 1] + '-' + ym.slice(2, 4);
    return D && D.hasta && D.hasta.slice(0, 7) === ym && !finMes(D.hasta) ? s + ' (al ' + +D.hasta.slice(8, 10) + ')' : s;
  }
  function finMes(ds) { var d = new Date(ds + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.getUTCDate() === 1; }
  function usd(v) {
    if (v == null || isNaN(v)) return '—';
    var a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e6) return s + 'US$ ' + (a / 1e6).toFixed(1).replace('.', ',') + ' M';
    if (a >= 1e3) return s + 'US$ ' + Math.round(a / 1e3).toLocaleString('es-AR') + ' k';
    return s + 'US$ ' + Math.round(a);
  }
  function pc(v, signed) {
    if (v == null || !isFinite(v)) return '—';
    var t = Math.abs(v).toFixed(1).replace('.', ',') + '%';
    return (v < 0 ? '−' : signed && v > 0 ? '+' : '') + t;
  }

  // Estado desde la URL
  var u = new URLSearchParams(location.search);
  KEYS.forEach(function (k) { if (u.get(k)) S.f[k] = u.get(k); });
  // HTML y API son dos negocios distintos: la página siempre muestra uno (pill arriba), nunca la suma.
  if (S.f.canal !== 'API') S.f.canal = 'HTML';
  function syncUrl() {
    var p = new URLSearchParams();
    KEYS.forEach(function (k) { if (S.f[k]) p.set(k, S.f[k]); });
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }

  function load() {
    var my = ++seq, p = new URLSearchParams();
    KEYS.forEach(function (k) { if (S.f[k]) p.set(k, S.f[k]); });
    fetch(CFG.api + '?' + p, { credentials: 'same-origin' }).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; });
    }).then(function (j) {
      if (my !== seq) return;
      D = j; KEYS.forEach(function (k) { if (j.q[k]) S.f[k] = j.q[k]; else delete S.f[k]; });
      syncUrl(); render();
    }).catch(function (e) { if (my === seq) $('eb-body').innerHTML = '<div class="eb-err">No se pudieron cargar los datos: ' + esc(e.message) + '</div>'; });
  }

  function sel(id, lbl, opts, cur) {
    return '<div class="eb-f"><label for="' + id + '">' + lbl + '</label><select id="' + id + '">' +
      opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === (cur || '') ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div>';
  }
  var NEG = [['HTML', 'Agencias afiliadas'], ['API', 'Mayoristas']];
  // Banderas simplificadas (30×20)
  var FLAGS = {
    Argentina: '<rect width="30" height="20" fill="#74acdf"/><rect y="6.67" width="30" height="6.67" fill="#fff"/><circle cx="15" cy="10" r="2.2" fill="#f6b40e"/>',
    Brasil: '<rect width="30" height="20" fill="#009c3b"/><polygon points="15,2.4 27.6,10 15,17.6 2.4,10" fill="#ffdf00"/><circle cx="15" cy="10" r="4.2" fill="#002776"/>',
    Chile: '<rect width="30" height="20" fill="#fff"/><rect y="10" width="30" height="10" fill="#d52b1e"/><rect width="10" height="10" fill="#0039a6"/><polygon points="5,2.3 5.9,4.3 8,4.5 6.4,5.8 6.9,7.9 5,6.8 3.1,7.9 3.6,5.8 2,4.5 4.1,4.3" fill="#fff"/>',
    Colombia: '<rect width="30" height="20" fill="#ce1126"/><rect width="30" height="15" fill="#003893"/><rect width="30" height="10" fill="#fcd116"/>',
    Ecuador: '<rect width="30" height="20" fill="#ed1c24"/><rect width="30" height="15" fill="#034ea2"/><rect width="30" height="10" fill="#ffdd00"/><ellipse cx="15" cy="10" rx="2.2" ry="2.8" fill="#6b4a1f"/>',
    Mexico: '<rect width="30" height="20" fill="#fff"/><rect width="10" height="20" fill="#006847"/><rect x="20" width="10" height="20" fill="#ce1126"/><circle cx="15" cy="10" r="2.3" fill="#8c5a2b"/>',
    Paraguay: '<rect width="30" height="20" fill="#fff"/><rect width="30" height="6.67" fill="#d52b1e"/><rect y="13.33" width="30" height="6.67" fill="#0038a8"/><circle cx="15" cy="10" r="2" fill="none" stroke="#0038a8" stroke-width=".9"/>',
    Peru: '<rect width="30" height="20" fill="#d91023"/><rect x="10" width="10" height="20" fill="#fff"/>',
    Uruguay: '<rect width="30" height="20" fill="#fff"/><rect y="2.22" width="30" height="2.22" fill="#0038a8"/><rect y="6.67" width="30" height="2.22" fill="#0038a8"/><rect y="11.11" width="30" height="2.22" fill="#0038a8"/><rect y="15.56" width="30" height="2.22" fill="#0038a8"/><rect width="11.1" height="11.1" fill="#fff"/><circle cx="5.55" cy="5.55" r="2.6" fill="#fcd116"/>'
  };
  function flag(p) {
    if (Object.prototype.hasOwnProperty.call(FLAGS, p)) return '<svg class="eb-flag" viewBox="0 0 30 20" aria-hidden="true">' + FLAGS[p] + '</svg>';
    return '<svg class="eb-flag glb" viewBox="0 0 20 20" aria-hidden="true" style="width:15px;height:15px"><circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" stroke-width="1.5"/><ellipse cx="10" cy="10" rx="3.8" ry="8.5" fill="none" stroke="currentColor" stroke-width="1.3"/><line x1="1.5" y1="10" x2="18.5" y2="10" stroke="currentColor" stroke-width="1.3"/></svg>';
  }
  function paisLbl(p) { return p === 'Other Countries' ? 'Otros países' : p; }
  function renderBar() {
    var o = D.options, q = D.q, m = o.meses.map(function (x) { return [x, mes(x)]; });
    $('eb-biz').innerHTML = NEG.map(function (n) {
      return '<button type="button" role="tab" data-canal="' + n[0] + '" aria-selected="' + (q.canal === n[0]) + '" class="' + (q.canal === n[0] ? 'on' : '') + '">' +
        '<b>' + n[0] + '</b><span>' + n[1] + '</span></button>';
    }).join('');
    $('eb-bar').innerHTML =
      '<div class="eb-pais" role="tablist" aria-label="País">' +
      '<button type="button" role="tab" class="tot' + (!q.pais ? ' on' : '') + '" aria-selected="' + !q.pais + '" data-ptot="1">' + flag('') + 'Total</button>' +
      o.paises.map(function (x) {
        return '<button type="button" role="tab" class="' + (q.pais === x ? 'on' : '') + '" aria-selected="' + (q.pais === x) + '" data-psel="' + esc(x) + '">' + flag(x) + esc(paisLbl(x)) + '</button>';
      }).join('') + '</div>' +
      sel('f-producto', 'Producto', [['', 'Todos']].concat(o.productos.map(function (x) { return [x, x]; })), q.producto) +
      sel('f-desde', 'Vendido desde', m, q.desde) + sel('f-hasta', 'hasta', m, q.hasta) +
      ((q.pais || q.producto) ? '<button class="eb-clear" id="eb-clear" type="button">Limpiar filtros</button>' : '');
  }

  var COL = { vendido: '--muted', cancelado: '--dn', pendiente: '--warn', confirmado: '--primary', reconocido: '--up', a_reconocer: '--c1', gd: '--ref' };
  function renderLead() {
    var e = {}; D.embudo.forEach(function (r) { e[r.k] = r; });
    var q = D.q, per = q.desde === q.hasta ? 'en ' + mes(q.desde) : 'entre ' + mes(q.desde) + ' y ' + mes(q.hasta);
    var scope = [q.pais || null, q.producto || null].filter(Boolean).join(' · ');
    return '<p class="eb-lead">De lo que vendió B2B ' + esc(q.canal || '') + (scope ? ' (' + esc(scope) + ')' : '') + ' ' + per + ' (<b>' + usd(e.vendido.gb) + '</b>), ' +
      '<b class="dn">' + pc(e.cancelado.pct) + '</b> ya se canceló, <b>' + pc(e.pendiente.pct) + '</b> sigue pendiente de confirmar, ' +
      '<b class="up">' + pc(e.reconocido.pct) + '</b> ya se reconoció como ingreso (RI) y <b>' + pc(e.a_reconocer.pct) + '</b> se va a reconocer cuando viaje el pasajero. ' +
      'El Daily lo muestra por GD como <b>' + usd(e.gd.gb) + '</b> (' + pc(e.gd.pct) + ' de lo vendido).</p>';
  }
  // Árbol: lo vendido se reparte en cancelado / pendiente / confirmado, y lo confirmado en reconocido / a reconocer.
  // Alto de cada rama proporcional a su GB (con un mínimo para que se lea); cada caja con % del padre y % del total.
  function renderTree() {
    var e = {}; D.embudo.forEach(function (r) { e[r.k] = r; });
    var V = e.vendido.gb || 1;
    function node(k, t, gb, parent, cls) {
      var p = !parent ? '' : '<b>' + pc(gb / parent * 100) + '</b> de ' + (parent === V ? 'lo vendido' : 'lo confirmado') +
        (parent !== V ? ' · ' + pc(gb / V * 100) + ' del total' : '');
      return '<div class="eb-node' + (cls ? ' ' + cls : '') + '" style="--nc:var(' + COL[k] + ')"><div class="t">' + esc(t) + '</div><div class="n">' + usd(gb) + '</div>' +
        (p ? '<div class="p">' + p + '</div>' : '') + '</div>';
    }
    var w = function (gb) { return 'flex:' + Math.max(gb / V, 0.0001).toFixed(4) + ' 1 0'; };
    var z = function (gb) { return Math.abs(gb) < 0.5 ? ' zero' : ''; };
    function zn(k, t, gb, parent) { return node(k, t, gb, parent, z(gb).trim()); }
    var C = e.confirmado.gb || 1;
    return '<div class="eb-tree">' +
      '<div class="root">' + node('vendido', 'Vendido (bruto)', e.vendido.gb, null) + '</div>' +
      '<div class="brs">' +
      '<div class="br' + z(e.cancelado.gb) + '" style="' + w(e.cancelado.gb) + '">' + zn('cancelado', 'Cancelado', e.cancelado.gb, V) + '<div></div></div>' +
      '<div class="br' + z(e.pendiente.gb) + '" style="' + w(e.pendiente.gb) + '">' + zn('pendiente', 'Pendiente de confirmar', e.pendiente.gb, V) + '<div></div></div>' +
      '<div class="br' + z(e.confirmado.gb) + '" style="' + w(e.confirmado.gb) + '">' + zn('confirmado', 'Confirmado', e.confirmado.gb, V) +
      '<div class="kids">' +
      '<div class="kid' + z(e.reconocido.gb) + '" style="' + w(e.reconocido.gb) + '">' + zn('reconocido', 'Ya reconocido (RI)', e.reconocido.gb, C) + '</div>' +
      '<div class="kid' + z(e.a_reconocer.gb) + '" style="' + w(e.a_reconocer.gb) + '">' + zn('a_reconocer', 'A reconocer (viaja después)', e.a_reconocer.gb, C) + '</div>' +
      '</div></div></div></div>' +
      '<div class="eb-gdrow"><div class="eb-node gd" style="--nc:var(--ref)"><div class="t">GD del Daily (vendido × gradiente)</div><div class="n">' + usd(e.gd.gb) + '</div><div class="p"><b>' + pc(e.gd.pct) +
      '</b> de lo vendido. Lo confirmado real hoy: <b>' + pc(e.confirmado.pct) + '</b>' + (e.pendiente.gb > 0 ? ' (+' + pc(e.pendiente.pct) + ' pendiente)' : '') + '</div></div></div>';
  }

  // Gradiente vs cancelación real, en US$: barras = cancelado real; marca = lo que el gradiente da por cancelado (vendido − GD).
  function renderGrad() {
    var g = D.gradiente, m = g.resumen, ci = g.conCheckin;
    var sum = !m ? '<p class="eb-note">Todavía no hay meses completos (con más de ' + (100 - g.maduroPct) + '% ya viajado) con estos filtros.</p>' :
      '<div class="eb-sum">' +
      '<div class="eb-kpi"><div class="l">' + (ci ? 'Ya hizo check-in' : 'Vendido') + ' (' + m.meses + ' meses completos, ' + esc(mes(m.desde)) + ' a ' + esc(mes(m.hasta)) + ')</div><div class="n">' + usd(m.base) + '</div>' +
      (ci ? '<div class="eb-note" style="margin:0">' + pc(m.pctViajo) + ' de lo vendido en esos meses</div>' : '') + '</div>' +
      '<div class="eb-kpi"><div class="l">Cancelado real</div><div class="n dn">' + usd(m.canc) + '</div><div class="eb-note" style="margin:0">' + pc(m.pctCanc) + ' de esa base</div></div>' +
      '<div class="eb-kpi"><div class="l">Lo que descuenta el gradiente</div><div class="n">' + usd(m.cancGrad) + '</div><div class="eb-note" style="margin:0">' + pc(m.pctGrad) + ' de esa base</div></div>' +
      '<div class="eb-kpi"><div class="l">Diferencia (real − gradiente)</div><div class="n ' + (m.dif > 0 ? 'dn' : 'up') + '">' + (m.dif > 0 ? '+' : '') + usd(m.dif) + '</div><div class="eb-note" style="margin:0">' +
      (m.dif > 0 ? 'el GD queda por encima de lo que se confirma' : 'el GD queda por debajo de lo que se confirma') + '</div></div></div>';
    var rows = g.rows.slice().reverse();
    return (ci ? '' : '<p class="eb-note" style="color:var(--warn)">Los datos cargados todavía no traen la fecha de check-in: esta comparación usa todo lo vendido del mes. Se corrige con la próxima actualización de reales.</p>') +
      sum + '<div class="eb-lg"><span><i style="border-color:var(--dn);border-top-width:8px"></i>Cancelado real</span><span><i style="border-color:var(--text)"></i>Lo que descuenta el gradiente</span>' +
      '<span>Rayado: mes parcial (todavía no hizo check-in más de ' + g.maduroPct + '% de lo vendido)</span></div>' +
      '<div class="eb-ch" id="eb-grad"></div>' +
      '<details style="margin-top:12px"><summary style="cursor:pointer;color:var(--link);font-size:13.5px">Ver la tabla por mes</summary><div class="eb-tw" style="margin-top:10px"><table class="eb-t"><thead><tr>' +
      '<th class="l">Mes de venta</th><th>Vendido</th><th>Ya hizo check-in</th><th>% del vendido</th><th>Cancelado real</th><th>% real</th><th>Descuenta el gradiente</th><th>% gradiente</th><th>Diferencia</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr class="' + (r.completo ? '' : 'inm') + '"><td class="l">' + esc(mes(r.mes)) + '</td><td>' + usd(r.vendido) + '</td><td>' + usd(r.base) + '</td><td>' + pc(r.viajo) + '</td><td>' + usd(r.canc) + '</td><td>' + pc(r.pctCanc) + '</td><td>' + usd(r.cancGrad) +
          '</td><td>' + pc(r.pctGrad) + '</td><td class="' + (r.dif > 0 ? 'dn' : 'up') + '">' + (r.dif > 0 ? '+' : '') + usd(r.dif) + '</td></tr>';
      }).join('') + '</tbody></table></div></details>' +
      '<p class="eb-note">Todo en US$ de GB y sobre lo que ya hizo check-in (fecha de check-in pasada, cancelado o no): esas ventas ya tienen estado final. ' +
      '"Cancelado real" y "Descuenta el gradiente" (vendido − GD del Daily) se miden sobre esa misma base, así que todos los meses se pueden comparar. ' +
      'En los meses parciales (rayados) lo que ya viajó son sobre todo reservas de poca anticipación, que cancelan menos: por eso el resumen de arriba usa solo los meses completos.</p>';
  }
  function drawGrad() {
    var box = $('eb-grad'); if (!box) return;
    var rows = D.gradiente.rows.filter(function (r) { return r.base > 0; }), W = Math.max(320, box.clientWidth || 700), H = 300, m = { t: 14, r: 14, b: 30, l: 64 };
    if (!rows.length) { box.innerHTML = '<div class="eb-load">Sin ventas que ya hayan hecho check-in con estos filtros.</div>'; return; }
    var max = 0; rows.forEach(function (r) { max = Math.max(max, r.canc, r.cancGrad); });
    var exp = Math.pow(10, Math.floor(Math.log10(max || 1))), nice = Math.ceil((max || 1) / exp / 2) * 2 * exp;
    var bw = (W - m.l - m.r) / rows.length, X = function (i) { return m.l + i * bw; }, Y = function (v) { return m.t + (1 - v / nice) * (H - m.t - m.b); };
    var s = '<defs><pattern id="eb-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" style="fill:var(--dn);fill-opacity:.45"/></pattern></defs>';
    for (var k = 0; k <= 4; k++) { var v = nice * k / 4; s += '<line class="gl" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="ax" x="' + (m.l - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + usd(v).replace('US$ ', '') + '</text>'; }
    var every = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor((W - m.l - m.r) / 56))));
    rows.forEach(function (r, i) {
      var x = X(i) + bw * 0.18, w = bw * 0.64;
      s += '<rect x="' + x + '" y="' + Y(r.canc) + '" width="' + w + '" height="' + (Y(0) - Y(r.canc)) + '" rx="2" style="fill:' + (r.completo ? 'var(--dn)' : 'url(#eb-hatch)') + '"/>';
      s += '<line x1="' + (x - 3) + '" x2="' + (x + w + 3) + '" y1="' + Y(r.cancGrad) + '" y2="' + Y(r.cancGrad) + '" style="stroke:var(--text);stroke-width:2.5"/>';
      if (i % every === 0 || i === rows.length - 1) s += '<text class="ax" x="' + (X(i) + bw / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + mes(r.mes).replace(/ \\(al \\d+\\)/, '*') + '</text>';
    });
    s += '<rect id="eb-ghit" x="' + m.l + '" y="' + m.t + '" width="' + (W - m.l - m.r) + '" height="' + (H - m.t - m.b) + '" fill="transparent"/>';
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Cancelado real contra lo que descuenta el gradiente, en US$, por mes de venta">' + s + '</svg><div class="eb-tip" id="eb-gtip" hidden></div>';
    var svg = box.querySelector('svg'), tip = $('eb-gtip');
    $('eb-ghit').addEventListener('pointermove', function (ev) {
      var b = svg.getBoundingClientRect(), px = (ev.clientX - b.left) / b.width * W, i = Math.max(0, Math.min(rows.length - 1, Math.floor((px - m.l) / bw))), r = rows[i];
      tip.innerHTML = '<b>Vendido en ' + esc(mes(r.mes)) + (r.completo ? '' : ' · parcial') + '</b>' +
        '<div><span>Vendido</span><span>' + usd(r.vendido) + '</span></div><div><span>Ya hizo check-in</span><span>' + usd(r.base) + ' (' + pc(r.viajo) + ')</span></div><div><span>Cancelado real</span><span>' + usd(r.canc) + ' (' + pc(r.pctCanc) + ')</span></div>' +
        '<div><span>Descuenta el gradiente</span><span>' + usd(r.cancGrad) + ' (' + pc(r.pctGrad) + ')</span></div><div><span>Diferencia</span><span>' + (r.dif > 0 ? '+' : '') + usd(r.dif) + '</span></div>';
      tip.hidden = false;
      tip.style.left = Math.min(Math.max(0, (X(i) + bw) / W * b.width + 8), b.width - 240) + 'px'; tip.style.top = '6px';
    });
    $('eb-ghit').addEventListener('pointerleave', function () { tip.hidden = true; });
  }

  // Cosecha: aging venta → reconocimiento. Vista % acumulado (por defecto), % del mes o US$.
  var COS = 'acum';
  function renderCosecha() {
    var c = D.cosecha;
    if (!c.rows.length) return '<div class="eb-card"><p class="eb-note">Sin ventas confirmadas con estos filtros.</p></div>';
    var val = function (cell) { return COS === 'usd' ? usd(cell.gb).replace('US$ ', '') : pc(COS === 'acum' ? cell.acum : cell.pct); };
    var heat = function (cell) {
      var v = COS === 'acum' ? cell.acum : cell.pct; if (v == null) return '';
      var a = COS === 'acum' ? v / 100 * 0.55 : Math.min(1, v / 60) * 0.6;
      return 'background:color-mix(in srgb, var(--primary) ' + Math.round(a * 100) + '%, transparent)';
    };
    var head = '<tr><th class="l">Mes de venta</th><th>Confirmado</th><th>Meses prom.</th>' + c.lags.map(function (l) { return '<th>' + l + '</th>'; }).join('') + '</tr>';
    var body = c.rows.slice().reverse().map(function (r) {
      return '<tr><td class="l">' + esc(mes(r.mes)) + '</td><td>' + usd(r.total) + '</td><td>' + (r.mesesProm == null ? '—' : r.mesesProm.toFixed(1).replace('.', ',')) + '</td>' +
        r.cells.map(function (cell) {
          var empty = cell.gb === 0 && (COS !== 'acum');
          return '<td class="' + (cell.futuro ? 'fut' : 'h') + '" style="' + (cell.futuro ? '' : heat(cell)) + '" title="' + esc(usd(cell.gb) + ' · ' + pc(cell.pct) + ' del mes · ' + pc(cell.acum) + ' acumulado' + (cell.futuro ? ' · programado (todavía no viajó)' : '')) + '">' +
            (empty ? '' : val(cell)) + '</td>';
        }).join('') + '</tr>';
    }).join('');
    var t = c.total;
    var foot = '<tr class="tot"><td class="l">Total período</td><td>' + usd(t.total) + '</td><td>' + (t.mesesProm == null ? '—' : t.mesesProm.toFixed(1).replace('.', ',')) + '</td>' +
      t.cells.map(function (cell) { return '<td>' + val(cell) + '</td>'; }).join('') + '</tr>';
    return '<div class="eb-card"><div class="eb-seg2" role="group" aria-label="Valores de la cosecha">' +
      [['acum', '% acumulado'], ['mes', '% en cada mes'], ['usd', 'US$']].map(function (o) { return '<button type="button" data-cos="' + o[0] + '" class="' + (COS === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') +
      '</div><div class="eb-tw"><table class="eb-t eb-cos"><thead>' + head + '</thead><tbody>' + body + foot + '</tbody></table></div>' +
      '<p class="eb-note">Base: lo vendido en el mes que hoy está confirmado (sin cancelado ni pendiente). M0 = se reconoce el mismo mes de la venta, M1 = al mes siguiente… M7–12 y M13+ agrupan lo que tarda más. En cursiva, viajes ya programados que todavía no ocurrieron. ' +
      'Meses prom. = demora promedio entre venta y reconocimiento, ponderada por GB. En US$ los valores van en miles o millones (k / M).</p></div>';
  }

  // HTML por medio de pago
  function renderPagos() {
    var p = D.pagos;
    if (!p.aplica) return '<div class="eb-card"><p class="eb-note">Solo para HTML.</p></div>';
    if (!p.rows.length) return '<div class="eb-card"><p class="eb-note">Sin ventas HTML con estos filtros.</p></div>';
    var maxC = 0; p.rows.forEach(function (r) { if (r.medio !== 'Total HTML') maxC = Math.max(maxC, r.pctCanc || 0); });
    return '<div class="eb-card"><div class="eb-tw"><table class="eb-t"><thead><tr><th class="l">Medio de pago</th><th>Vendido</th><th>Share</th><th class="l">% cancelado</th><th>Cancelado</th><th>Share del<br>cancelado</th><th>% pendiente</th><th>% gradiente</th><th>Real −<br>gradiente</th></tr></thead><tbody>' +
      p.rows.map(function (r) {
        var tot = r.medio === 'Total HTML';
        return '<tr class="' + (tot ? 'tot' : '') + '"><td class="l" title="' + esc(r.codigos.join(', ')) + '">' + esc(r.medio) + (r.codigos.length ? '<small>' + esc(r.codigos.join(' · ')) + '</small>' : '') + '</td><td>' + usd(r.vendido) + '</td><td>' + pc(r.share) + '</td>' +
          '<td class="l"><span class="eb-pbar" style="width:' + (tot ? 0 : Math.round((r.pctCanc || 0) / (maxC || 1) * 60)) + 'px"></span>' + pc(r.pctCanc) + '</td><td>' + usd(r.canc) + '</td><td>' + pc(r.shareCanc) + '</td><td>' + pc(r.pctPend) + '</td><td>' + pc(r.pctGrad) +
          '</td><td class="' + (r.difPp == null ? '' : r.difPp > 0 ? 'dn' : 'up') + '">' + (r.difPp == null ? '—' : (r.difPp > 0 ? '+' : r.difPp < 0 ? '−' : '') + Math.abs(r.difPp).toFixed(1).replace('.', ',') + ' pp') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="eb-note">Ventas HTML del período elegido, por medio de pago (payment_methods de la venta en el back office; si tiene varias filas, la emitida). % gradiente = lo que descuenta el GD (1 − GD / vendido). ' +
      'Real − gradiente en puntos: positivo = se cancela más de lo que el GD descuenta. En el período elegido puede haber ventas que todavía se cancelen.</p></div>';
  }

  // Conciliación GD -> RI del mes: cascada + serie de meses
  var CONC_COL = { gd: '--primary', grad: '--muted', vendido: '--muted', canc: '--dn', pend: '--warn', despues: '--c1', previas: '--ant2', ajuste: '--ref', ri: '--up' };
  function renderConc() {
    var c = D.conciliacion, p = c.mes, by = {}; p.pasos.forEach(function (x) { by[x.k] = x.v; });
    var lead = '<h3 id="conciliacion">Paso a paso: del GD al RI del mes</h3><p class="sub" style="font-size:14px;color:var(--text-2);margin-bottom:12px">En <b>' + esc(mes(p.mes)) + '</b>, de <b>' + usd(p.gd) + '</b> por GD se llega a <b>' + usd(p.ri) + '</b> por RI. ' +
      'El gradiente descuenta ' + pc(p.pctGrad) + ' de lo vendido, pero se cancela ' + pc(p.pctCanc) + '; además quedan ' + usd(-by.pend) + ' pendientes y ' + usd(-by.despues) +
      ' confirmados que se reconocen en otro mes, y entran ' + usd(by.previas) + ' de ventas anteriores.</p>';
    var tbl = '<details style="margin-top:12px"' + (c.serie.length ? ' open' : '') + '><summary style="cursor:pointer;color:var(--link);font-size:13.5px">Serie de meses</summary><div class="eb-tw" style="margin-top:10px"><table class="eb-t"><thead><tr><th class="l">Mes</th>' +
      ['GD (× grad.)', '+ gradiente', '= vendido', '− cancelado', '− pendiente', '− se reconoce en otro mes', '+ de ventas anteriores', '± ajuste', '= RI', 'RI / GD'].map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      c.serie.slice().reverse().map(function (s) {
        var b = {}; s.pasos.forEach(function (x) { b[x.k] = x.v; });
        return '<tr' + (s.mes === p.mes ? ' style="font-weight:600"' : '') + '><td class="l">' + esc(mes(s.mes)) + '</td>' +
          ['gd', 'grad', 'vendido', 'canc', 'pend', 'despues', 'previas', 'ajuste', 'ri'].map(function (k) { return '<td>' + usd(b[k]).replace('US$ ', '') + '</td>'; }).join('') +
          '<td>' + pc(s.gd ? s.ri / s.gd * 100 : null) + '</td></tr>';
      }).join('') + '</tbody></table></div></details>';
    return lead + '<div class="eb-card"><div class="eb-ch" id="eb-conc"></div>' + tbl +
      '<p class="eb-note">Cierra exacto: cada paso sale de las mismas tablas que el GD y el RI del Daily. "Se reconoce en otro mes" = confirmado que viaja después (o todavía no viajó). "De ventas anteriores" = lo que el RI del mes toma de ventas de meses previos. ' +
      'El ajuste es lo que el RI tomó de ventas del mismo mes que hoy figuran canceladas (canceladas después de reconocerse). Con los filtros de país, canal y producto, y el mes elegido arriba en "Mes".</p></div>';
  }
  function drawConc() {
    var box = $('eb-conc'); if (!box) return;
    var P = D.conciliacion.mes.pasos, W = Math.max(320, box.clientWidth || 700), H = 320, m = { t: 22, r: 10, b: 64, l: 10 };
    var run = 0, bars = P.map(function (x) {
      var y0, y1;
      if (x.tipo === 'total' || x.tipo === 'sub') { y0 = 0; y1 = x.v; run = x.v; }
      else { y0 = run; y1 = run + x.v; run = y1; }
      return { x: x, lo: Math.min(y0, y1), hi: Math.max(y0, y1) };
    });
    var max = 0; bars.forEach(function (b) { max = Math.max(max, b.hi); });
    var bw = (W - m.l - m.r) / bars.length, Y = function (v) { return m.t + (1 - v / (max || 1)) * (H - m.t - m.b); };
    var s = '<defs><pattern id="eb-hatch-grad" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" style="fill:var(--bg)"/><rect width="2" height="8" style="fill:var(--ref);fill-opacity:.55"/></pattern></defs>' +
      '<line class="gl" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>';
    bars.forEach(function (b, i) {
      var x = m.l + i * bw + bw * 0.14, w = bw * 0.72, col = CONC_COL[b.x.k] || '--primary';
      var fill = b.x.k === 'grad' ? 'fill:url(#eb-hatch-grad);stroke:var(--ref);stroke-width:1.5' : 'fill:var(' + col + ')' + (b.x.tipo === 'sub' ? ';fill-opacity:.55' : '');
      s += '<rect x="' + x + '" y="' + Y(b.hi) + '" width="' + w + '" height="' + Math.max(1, Y(b.lo) - Y(b.hi)) + '" rx="3" style="' + fill + '"><title>' + esc(b.x.lbl + ': ' + usd(b.x.v)) + '</title></rect>';
      if (i < bars.length - 1) { var nxt = bars[i + 1].x.tipo; var yl = Y(b.x.tipo === 'menos' ? b.lo : b.hi); if (nxt !== 'total' && nxt !== 'sub') s += '<line x1="' + (x + w) + '" x2="' + (x + bw) + '" y1="' + yl + '" y2="' + yl + '" style="stroke:var(--text-3);stroke-dasharray:2 2"/>'; }
      s += '<text class="ax" x="' + (x + w / 2) + '" y="' + (Y(b.hi) - 6) + '" text-anchor="middle" style="fill:var(--text);font-weight:600">' + (b.x.v < 0 ? '−' : b.x.tipo === 'mas' && b.x.v > 0 ? '+' : '') + usd(Math.abs(b.x.v)).replace('US$ ', '') + '</text>';
      var words = b.x.lbl.replace(/^[=+−±] /, '').split(' '), lines = [], cur = '';
      words.forEach(function (wd) { if ((cur + ' ' + wd).trim().length > Math.max(8, Math.floor(bw / 6.2))) { lines.push(cur.trim()); cur = wd; } else cur += ' ' + wd; });
      lines.push(cur.trim());
      lines.slice(0, 4).forEach(function (ln, li) { s += '<text class="ax" x="' + (x + w / 2) + '" y="' + (H - m.b + 14 + li * 12) + '" text-anchor="middle">' + esc(ln) + '</text>'; });
    });
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Conciliación de GD a RI del mes, en cascada">' + s + '</svg>';
  }

  // RI: lo vendido ese mes en el color de "en el mes" (lo común con el vendido); lo de meses anteriores en una sola escala, más oscura cuanto más vieja.
  var ORIG_COL = ['--primary', '--ant1', '--ant2', '--ant3', '--ant4'];
  var VEND_COL = { 'Reconocido en el mes': '--primary', 'Reconocido después': '--up', 'A reconocer': '--c1', 'Pendiente': '--warn', 'Cancelado': '--dn' };
  function renderPuente() {
    var p = D.puente, q = D.q, max = Math.max(p.vendido, p.gd, p.ri) || 1;
    var meses = D.options.meses.map(function (x) { return [x, mes(x)]; });
    var M = esc(mes(p.mes));
    var short = function (gb) { return usd(gb).replace('US$ ', ''); };
    // Barra con el monto adentro de cada tramo si entra (≥ 7% del ancho), y su leyenda abajo.
    var bar = function (lbl, sub, segs, total) {
      segs = segs.filter(function (x) { return x.gb > 0.5; });
      return '<div class="bl">' + esc(lbl) + '<small>' + usd(total) + '</small></div><div><div class="tr">' + segs.map(function (x) {
        var w = x.gb / max * 100;
        return '<div class="' + (x.cls || '') + '" title="' + esc(x.lbl + ': ' + usd(x.gb)) + '" style="width:' + w + '%;' + (x.col ? 'background:var(' + x.col + ')' : '') + '">' + (w >= 7 ? esc(short(x.gb)) : '') + '</div>';
      }).join('') + '</div>' +
        (sub === false ? '<div class="lg"></div>' : '<div class="lg">' + segs.map(function (x) {
          return '<span><i style="background:var(' + x.col + ')"></i>' + esc(x.lbl) + '<b>' + usd(x.gb) + '</b><em>' + pc(x.gb / (total || 1) * 100) + '</em></span>';
        }).join('') + '</div>') + '</div>';
    };
    var mismo = p.origen[0] ? p.origen[0].gb : 0, antes = p.ri - mismo;
    return '<div class="eb-bar" style="position:static;border:0;margin:0 0 10px;padding:0">' + sel('f-mes', 'Mes', meses, q.mes) + '</div>' +
      '<p class="eb-msg">De los <b>' + usd(p.ri) + '</b> de RI de ' + M + ', solo <b><i class="k" style="background:var(--primary)"></i>' + usd(mismo) + '</b> (' + pc(p.origen[0] ? p.origen[0].pct : null) +
      ') salen de ventas de ' + M + '. El resto, <b><i class="k" style="background:var(--ant2)"></i>' + usd(antes) + '</b>, son ventas de meses anteriores que viajaron en ' + M +
      '. El GD, en cambio, mira solo lo vendido en ' + M + ' (' + usd(p.vendido) + ' en bruto, ' + usd(p.gd) + ' después del gradiente).</p>' +
      '<div class="eb-card"><div class="eb-kpis">' +
      '<div class="eb-kpi"><div class="l">Vendido en el mes (bruto)</div><div class="n">' + usd(p.vendido) + '</div></div>' +
      '<div class="eb-kpi"><div class="l">GD del Daily (× gradiente)</div><div class="n">' + usd(p.gd) + '</div></div>' +
      '<div class="eb-kpi"><div class="l">RI del Daily</div><div class="n">' + usd(p.ri) + '</div></div>' +
      '<div class="eb-kpi"><div class="l">RI contra GD</div><div class="n">' + pc(p.riVsGd, true) + '</div></div></div>' +
      '<div class="eb-pz">' +
      bar('Vendido en ' + mes(p.mes), null, p.vendidoPor.map(function (x) { return { lbl: x.lbl, gb: x.gb, col: VEND_COL[x.lbl] }; }), p.vendido) +
      bar('GD del Daily', false, [{ lbl: 'GD', gb: p.gd, cls: 'gd' }], p.gd) +
      bar('RI de ' + mes(p.mes), null, p.origen.map(function (x, i) { return { lbl: x.lbl, gb: x.gb, col: ORIG_COL[i] }; }), p.ri) +
      '</div><p class="eb-note">El tramo violeta es lo mismo en las dos barras: lo vendido en el mes que se reconoció en el mes. En el vendido sale de la cosecha (solo confirmado); en el RI puede ser algo mayor porque el RI del Daily incluye ' +
      (q.canal === 'API' ? 'ventas API canceladas después del check-in' : 'ventas HTML canceladas después de reconocerse') +
      '. "Reconocido después" es lo que se vendió en el mes y se reconoció en meses siguientes (ya pasados).</p></div>';
  }

  function renderPaises() {
    var rows = D.paises;
    return '<div class="eb-card"><div class="eb-tw"><table class="eb-t"><thead><tr><th class="l">País</th><th>Vendido</th><th>% cancelado</th><th>% pendiente</th><th>Reconocido</th><th>A reconocer</th><th>GD del Daily</th><th>RI del Daily</th><th>RI vs GD</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var tot = r.pais === 'Total', on = D.q.pais === r.pais;
        return '<tr class="' + (tot ? 'tot' : 'click') + '"' + (tot ? '' : ' data-pais="' + esc(r.pais) + '" title="' + (on ? 'Quitar filtro' : 'Filtrar por ' + esc(r.pais)) + '"') + '>' +
          '<td class="l">' + esc(r.pais) + (on ? ' ●' : '') + '</td><td>' + usd(r.vendido) + '</td><td>' + pc(r.canc) + '</td><td>' + pc(r.pend) + '</td><td>' + usd(r.rec) + '</td><td>' + usd(r.fut) +
          '</td><td>' + usd(r.gd) + '</td><td>' + usd(r.ri) + '</td><td class="' + (r.riVsGd == null ? '' : r.riVsGd < 0 ? 'dn' : 'up') + '">' + pc(r.riVsGd, true) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="eb-note">Ventas del período elegido con su estado de hoy, y el GD y el RI que muestra el Daily en esos mismos meses (el RI suma ventas de cualquier mes reconocidas en el período). Un RI vs GD negativo no es caída de ventas: es venta que todavía no viajó o que se canceló. Clic en un país para filtrar.</p></div>';
  }

  // Resumen regional (solo en Total): una fila por mercado + insights para los VP
  function renderRegional() {
    var R = D.regional; if (!R || !R.rows.length) return '';
    var rows = R.rows, T = R.total;
    var conG = rows.filter(function (r) { return r.pctCanc != null; });
    var by = function (arr, k, dir) { return arr.slice().sort(function (a, b) { return dir * ((b[k] || 0) - (a[k] || 0)); })[0]; };
    var big = rows.filter(function (r) { return r.vendido >= (T.vendido || 0) * 0.03; });   // mercados con peso (>= 3% del vendido)
    var cMax = by(big.filter(function (r) { return r.pctCanc != null; }), 'pctCanc', 1);
    var gMax = by(conG, 'dif', 1);
    var slow = by(big.filter(function (r) { return r.m3 != null; }), 'm3', -1);
    var aMax = by(rows.filter(function (r) { return r.activosProx; }), 'activosProx', 1);
    var ins = [];
    if (T.pctCanc != null) ins.push(['--dn', 'Cancelación', 'En el total se cancela <b>' + pc(T.pctCanc) + '</b> de lo que ya hizo check-in; el gradiente supone ' + pc(T.pctGrad) +
      ' (' + (T.ppGap > 0 ? '+' : '') + T.ppGap.toFixed(1).replace('.', ',') + ' pp).' + (cMax ? ' El mercado que más cancela es <b>' + esc(paisLbl(cMax.pais)) + '</b> (' + pc(cMax.pctCanc) + ').' : '')]);
    if (gMax && gMax.dif > 0) ins.push(['--warn', 'Gradiente corto', 'Donde más se queda corto el gradiente es <b>' + esc(paisLbl(gMax.pais)) + '</b>: se cancelaron <b>' + usd(gMax.dif) +
      '</b> más de lo que descuenta (' + pc(gMax.pctCanc) + ' real contra ' + pc(gMax.pctGrad) + '). Ese monto está en el GD y no llega al RI.']);
    if (T.m3 != null) ins.push(['--primary', 'Cosecha', 'Del total confirmado del período se reconoce <b>' + pc(T.m0) + '</b> en el mismo mes, ' + pc(T.m1) + ' al mes siguiente y <b>' + pc(T.m3) +
      '</b> a los 3 meses (demora promedio ' + (T.mesesProm != null ? T.mesesProm.toFixed(1).replace('.', ',') : '—') + ' meses).' + (slow ? ' El más lento es <b>' + esc(paisLbl(slow.pais)) + '</b> (' + pc(slow.m3) + ' a M3).' : '')]);
    if (T.activosProx) ins.push(['--c1', 'Activos a gestionar', 'Hay <b>' + usd(T.activosProx) + '</b> en estado Activo con check-in en los próximos 30 días (de ' + usd(T.activos) + ' activos en total)' +
      (aMax ? ', la mayor parte en <b>' + esc(paisLbl(aMax.pais)) + '</b> (' + usd(aMax.activosProx) + ').' : '.')]);
    var cell = function (v, f) { return v == null ? '<td class="inm">—</td>' : '<td>' + f(v) + '</td>'; };
    var pp = function (v) { return (v > 0 ? '+' : '') + v.toFixed(1).replace('.', ',') + ' pp'; };
    var mp = function (v) { return v.toFixed(1).replace('.', ','); };
    var tr = function (r, tot) {
      return '<tr' + (tot ? ' style="font-weight:600"' : ' data-pais="' + esc(r.pais) + '"') + '><td class="l">' + (tot ? flag('') + ' Total' : flag(r.pais) + ' ' + esc(paisLbl(r.pais))) + '</td>' +
        '<td>' + usd(r.vendido) + '</td>' + cell(r.pctCancHoy, pc) + cell(r.pctCanc, pc) + cell(r.pctGrad, pc) +
        (r.ppGap == null ? '<td class="inm">—</td>' : '<td class="' + (r.ppGap > 0 ? 'dn' : 'up') + '">' + pp(r.ppGap) + '</td>') +
        cell(r.m0, pc) + cell(r.m1, pc) + cell(r.m3, pc) + cell(r.mesesProm, mp) + cell(r.activosProx, function (v) { return usd(v); }) + '</tr>';
    };
    return '<section class="eb-sec" id="regional"><h2>Resumen regional</h2><p class="sub">Cancelación, cosecha de reconocimiento y activos a gestionar de cada mercado. Clic en un mercado para abrirlo.</p>' +
      '<div class="eb-ins">' + ins.map(function (x) { return '<div style="--ic:var(' + x[0] + ')"><span class="h">' + x[1] + '</span>' + x[2] + '</div>'; }).join('') + '</div>' +
      '<div class="eb-card"><div class="eb-tw"><table class="eb-t"><thead><tr><th class="l">Mercado</th><th>Vendido</th><th>% cancelado<br>hoy</th><th>Cancelación<br>real*</th><th>Gradiente*</th><th>Brecha*</th>' +
      '<th>Cosecha<br>M0</th><th>Cosecha<br>M1</th><th>Cosecha<br>M3</th><th>Meses<br>prom.</th><th>Activos<br>próx. 30 días</th></tr></thead><tbody>' +
      rows.map(function (r) { return tr(r, false); }).join('') + tr(T, true) + '</tbody></table></div>' +
      '<p class="eb-note">Vendido, % cancelado hoy y cosecha: ventas del período elegido. * Cancelación real y gradiente: sobre lo que ya hizo check-in, en los meses de venta completos (ver "Gradiente contra cancelación real"). ' +
      'Cosecha: % acumulado de lo confirmado que ya se reconoció al mes M de la venta. Activos: foto de hoy, reservas sin confirmar con check-in en los próximos 30 días.</p></div></section>';
  }

  // Activos: cuándo hacen check-in, para saber qué se puede gestionar
  function renderActivos() {
    var A = D.activos; if (!A || !A.aplica) return '';
    if (!A.gb) return '<section class="eb-sec" id="activos"><h2>Activos a gestionar</h2><div class="eb-card"><p class="eb-note">No hay reservas en estado Activo con estos filtros.</p></div></section>';
    var max = 0; A.ventanas.forEach(function (v) { max = Math.max(max, v.gb); });
    var vt = A.ventanas.filter(function (v) { return v.gb > 0.5; }).map(function (v) {
      var cls = v.k === 'vencido' || v.k === 'sin fecha' ? 'old' : (v.k === '01-07' || v.k === '08-15' ? 'hot' : '');
      return '<div>' + esc(v.lbl) + '</div><div><div class="b ' + cls + '" style="width:' + (v.gb / max * 100) + '%"></div></div><div class="v">' + usd(v.gb) + '<span>' + v.n.toLocaleString('es-AR') + ' res. · ' + pc(v.pct) + '</span></div>';
    }).join('');
    var venc = A.ventanas[0];
    var tbl = !A.agencias.length ? '<p class="eb-note">Ninguna agencia con activos que hagan check-in en los próximos 30 días.</p>' :
      '<div class="eb-tw"><table class="eb-t"><thead><tr><th class="l">Agencia</th><th class="l">País</th><th class="l">KAM</th><th>Check-in próximos<br>30 días</th><th>Reservas</th><th>Total activo</th><th>Check-in<br>ya pasado</th></tr></thead><tbody>' +
      A.agencias.map(function (a) {
        return '<tr><td class="l">' + esc(a.nombre) + (a.grupo && a.grupo !== a.nombre ? '<span class="sm">' + esc(a.grupo) + '</span>' : '') + '</td><td class="l">' + flag(a.pais) + ' ' + esc(paisLbl(a.pais)) + '</td>' +
          '<td class="l">' + esc(a.kam || '—') + (a.director ? '<span class="sm">' + esc(a.director) + '</span>' : '') + '</td><td><b>' + usd(a.prox) + '</b></td><td>' + a.nProx.toLocaleString('es-AR') + '</td><td>' + usd(a.gb) + '</td><td class="' + (a.venc > 0 ? 'dn' : 'inm') + '">' + (a.venc > 0 ? usd(a.venc) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    return '<section class="eb-sec" id="activos"><h2>Activos a gestionar: cuándo hacen check-in</h2>' +
      '<p class="sub">Reservas que hoy están en estado Activo (reservadas, sin confirmar), según cuándo hacen check-in. Es el universo que se puede trabajar con las agencias para que confirmen antes de viajar. Foto de hoy: no depende del período de venta.</p>' +
      '<div class="eb-card"><div class="eb-kpis">' +
      '<div class="eb-kpi"><div class="l">Activo hoy</div><div class="n">' + usd(A.gb) + '</div><div class="eb-note" style="margin:0">' + A.n.toLocaleString('es-AR') + ' reservas</div></div>' +
      '<div class="eb-kpi"><div class="l">Check-in en los próximos 30 días</div><div class="n" style="color:var(--dn)">' + usd(A.prox) + '</div><div class="eb-note" style="margin:0">' + pc(A.prox / A.gb * 100) + ' de lo activo</div></div>' +
      '<div class="eb-kpi"><div class="l">Check-in ya pasado y sigue Activo</div><div class="n">' + usd(venc.gb) + '</div><div class="eb-note" style="margin:0">' + venc.n.toLocaleString('es-AR') + ' reservas para revisar</div></div></div>' +
      '<div class="eb-vt">' + vt + '</div>' +
      '<h3 style="margin-top:6px">Agencias con más activos que hacen check-in en los próximos 30 días</h3>' + tbl +
      '<p class="eb-note">Ventanas contadas desde el último día con datos (' + esc(D.hasta.split('-').reverse().join('/')) + '). Agencia, grupo, KAM y director: cartera B2B de ComDev (foto más reciente).</p></div></section>';
  }

  // Agencias con mayor cancelación: ventas con check-in en los últimos 12 meses
  var AGV = 'ratio';
  function renderAgencias() {
    var G = D.agencias; if (!G || !G.aplica) return '<div class="eb-card"><p class="eb-note">Los datos cargados todavía no traen la apertura por agencia.</p></div>';
    var list = AGV === 'ratio' ? G.porRatio : G.porExceso;
    var maxC = 0; list.forEach(function (r) { maxC = Math.max(maxC, r.pctCanc || 0); });
    return '<div class="eb-card"><div class="eb-kpis">' +
      '<div class="eb-kpi"><div class="l">Vendido con check-in en los últimos 12 meses</div><div class="n">' + usd(G.total.base) + '</div><div class="eb-note" style="margin:0">' + G.agencias.toLocaleString('es-AR') + ' agencias</div></div>' +
      '<div class="eb-kpi"><div class="l">Cancelación real</div><div class="n dn">' + pc(G.total.pctCanc) + '</div><div class="eb-note" style="margin:0">' + usd(G.total.canc) + '</div></div>' +
      '<div class="eb-kpi"><div class="l">Gradiente</div><div class="n">' + pc(G.total.pctGrad) + '</div></div>' +
      '<div class="eb-kpi"><div class="l">Cancelado por encima del gradiente</div><div class="n ' + (G.total.exceso > 0 ? 'dn' : 'up') + '">' + (G.total.exceso > 0 ? '+' : '') + usd(G.total.exceso) + '</div></div></div>' +
      '<div class="eb-seg2" role="tablist"><button type="button" data-agv="ratio" class="' + (AGV === 'ratio' ? 'on' : '') + '">Mayor % de cancelación</button><button type="button" data-agv="exceso" class="' + (AGV === 'exceso' ? 'on' : '') + '">Mayor exceso en US$</button></div>' +
      (!list.length ? '<p class="eb-note">Sin agencias con estos filtros' + (AGV === 'ratio' ? ' y más de ' + usd(G.minGb) + ' vendidos' : '') + '.</p>' :
      '<div class="eb-tw"><table class="eb-t"><thead><tr><th class="l">#</th><th class="l">Agencia</th><th class="l">País</th><th class="l">KAM</th><th>Vendido</th><th>Reservas<br>(canceladas)</th><th class="l">% cancelación</th><th>% gradiente</th><th>Cancelado por<br>encima del gradiente</th></tr></thead><tbody>' +
      list.map(function (r, i) {
        return '<tr><td class="l inm">' + (i + 1) + '</td><td class="l">' + esc(r.nombre) + (r.grupo && r.grupo !== r.nombre ? '<span class="sm">' + esc(r.grupo) + '</span>' : '') + (r.enCartera ? '' : '<span class="sm">Fuera de la cartera B2B</span>') + '</td><td class="l">' + flag(r.pais) + ' ' + esc(paisLbl(r.pais)) + '</td>' +
          '<td class="l">' + esc(r.kam || '—') + (r.director ? '<span class="sm">' + esc(r.director) + '</span>' : '') + '</td><td>' + usd(r.base) + '</td><td>' + r.n.toLocaleString('es-AR') + ' (' + r.nc.toLocaleString('es-AR') + ')</td>' +
          '<td class="l"><span class="eb-pbar" style="width:' + Math.round((r.pctCanc || 0) / (maxC || 1) * 60) + 'px"></span>' + pc(r.pctCanc) + '</td><td>' + pc(r.pctGrad) + '</td>' +
          '<td class="' + (r.exceso > 0 ? 'dn' : 'up') + '">' + (r.exceso > 0 ? '+' : '') + usd(r.exceso) + '</td></tr>';
      }).join('') + '</tbody></table></div>') +
      '<p class="eb-note">Ventas con check-in en los últimos 12 meses (ya tienen estado final), con los filtros de país, canal y producto; no usa el período de venta. ' +
      '"Mayor % de cancelación": solo agencias con más de ' + usd(G.minGb) + ' vendidos (' + G.conVolumen.toLocaleString('es-AR') + ' agencias), para que no las domine una reserva suelta. ' +
      '"Mayor exceso en US$": lo cancelado por encima de lo que descuenta el gradiente, o sea lo que el GD daba por confirmado y se cayó. País de la agencia = donde más vende.</p></div>';
  }

  function render() {
    renderBar();
    $('eb-body').innerHTML =
      renderLead() + renderRegional() +
      '<section class="eb-sec" id="arbol"><h2>Qué pasó con lo vendido</h2><p class="sub">Estado de hoy de cada venta del período, según su fecha de venta. El alto de cada caja es proporcional a su GB.</p><div class="eb-card">' + renderTree() +
      '<p class="eb-note">"GD del Daily" es lo vendido multiplicado por el gradiente de confirmación: una estimación, hecha al vender, de cuánto va a quedar después de cancelaciones.</p></div></section>' +
      renderActivos() +
      '<section class="eb-sec" id="gradiente"><h2>Gradiente contra cancelación real, en GB</h2>' +
      '<p class="sub">Por mes de venta: cuánto se canceló de verdad contra cuánto da por cancelado el GD del Daily. Con los filtros de país, canal y producto; todos los meses desde ' + esc(mes((D.desdeDatos || '').slice(0, 7))) + '.</p>' +
      '<div class="eb-card">' + renderGrad() + '</div></section>' +
      '<section class="eb-sec" id="agencias"><h2>Agencias con mayor cancelación</h2><p class="sub">Qué agencias cancelan más, en % y en US$ por encima de lo que anticipa el gradiente.</p>' + renderAgencias() + '</section>' +
      '<section class="eb-sec" id="cosecha"><h2>Cosecha: cuánto tarda en reconocerse lo vendido</h2>' +
      '<p class="sub">Aging entre la fecha de venta (booking) y la de reconocimiento, para lo confirmado de cada mes de venta del período.</p>' + renderCosecha() + '</section>' +
      '<section class="eb-sec" id="gd-vs-ri"><h2>Por qué en un mismo mes el GD y el RI no coinciden</h2>' + renderPuente() + renderConc() + '</section>' +
      (D.q.canal === 'HTML' ? '<section class="eb-sec" id="pagos"><h2>Cancelación por medio de pago</h2>' +
        '<p class="sub">Qué medios de pago se cancelan más, y si el gradiente lo anticipa.</p>' + renderPagos() + '</section>' : '') +
      '<section class="eb-sec" id="paises"><h2>Por país</h2>' + renderPaises() + '</section>';
    drawGrad();
    drawConc();
    $('eb-upd').textContent = 'Datos hasta el ' + D.hasta.split('-').reverse().join('/') + ' · ventas desde ' + mes((D.desdeDatos || '').slice(0, 7));
  }

  document.addEventListener('change', function (ev) {
    var t = ev.target; if (!t || !t.id || t.id.indexOf('f-') !== 0) return;
    var k = t.id.slice(2); if (KEYS.indexOf(k) < 0) return;
    if (t.value) S.f[k] = t.value; else delete S.f[k];
    load();
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('button, tr[data-pais]'); if (!b) return;
    if (b.id === 'eb-clear') { delete S.f.pais; delete S.f.producto; load(); }
    else if (b.dataset.canal) { if (S.f.canal !== b.dataset.canal) { S.f.canal = b.dataset.canal; load(); } }
    else if (b.dataset.cos) {
      COS = b.dataset.cos;
      var sec = $('cosecha'); if (sec && D) { var card = sec.querySelector('.eb-card'); if (card) card.outerHTML = renderCosecha(); }
    }
    else if (b.dataset.pais) { if (S.f.pais === b.dataset.pais) delete S.f.pais; else S.f.pais = b.dataset.pais; load(); }
    else if (b.dataset.ptot) { if (S.f.pais) { delete S.f.pais; load(); } }
    else if (b.dataset.psel) { if (S.f.pais !== b.dataset.psel) { S.f.pais = b.dataset.psel; load(); } }
    else if (b.dataset.agv) {
      AGV = b.dataset.agv;
      var sa = $('agencias'); if (sa && D) { var ca = sa.querySelector('.eb-card'); if (ca) ca.outerHTML = renderAgencias(); }
    }
  });
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (D) { drawGrad(); drawConc(); } }, 150); });
  load();
})();`;

function embudoPage({ basePath }) {
  const back = `<a class="eb-home" href="${escapeHtml(basePath)}/" title="Volver al menú principal de B2B Ecosystem">🏠 Home</a>`;
  const cfg = JSON.stringify({ api: `${basePath}/cosechas-b2b/data` }).replace(/</g, '\\u003c');
  return shell(`${CSS}<div id="eb-root">
    <div class="eb-hero">
      <h1>Cosechas B2B <span class="eb-wip" title="Work in progress">WIP</span></h1>
      <p><b>Ventas, cancelaciones y reconocimiento.</b> Qué pasa con lo que vende B2B: cuánto se vende, cuánto se cancela, cuánto queda pendiente y cuándo se reconoce como ingreso. Y por qué en un mismo mes el Daily muestra un GD y un RI tan distintos.</p>
      <p class="eb-note" id="eb-upd"></p>
    </div>
    <div class="eb-biz" id="eb-biz" role="tablist" aria-label="Negocio"></div>
    <div class="eb-bar" id="eb-bar"></div>
    <div id="eb-body"><div class="eb-load">Cargando…</div></div>
    <ul class="eb-notes">
      <li><b>Vendido</b>: Gross Bookings B2B por fecha de gestión, en bruto (sin gradiente): todo lo que se vendió, aunque después se cancele. Mismas reglas de país y canal que el Daily (HTML = agencias afiliadas, API = mayoristas).</li>
      <li><b>Estado de hoy</b>: Cancelado y Pendiente (Activo: reservado, sin confirmar; casi todo HTML Hoteles) salen del estado actual del producto. Lo confirmado se separa en <b>Reconocido</b> (fecha de reconocimiento hasta el último día con datos) y <b>A reconocer</b> (fecha futura: todavía no viajó).</li>
      <li><b>Fecha de reconocimiento</b>: la del RI del Daily: el check-in para API Hoteles y la fecha de reconocimiento de la venta para el resto.</li>
      <li><b>GD del Daily</b>: vendido × gradiente de confirmación (confirmation_gradient), por fecha de gestión. <b>RI del Daily</b>: Gross Bookings por fecha de reconocimiento, sin gradiente y sin las ventas API canceladas antes del check-in; incluye las ventas HTML canceladas después de reconocerse.</li>
      <li><b>Fuente</b>: Datalake (bi_sales_fact_sales_recognition con el estado actual del producto), vía Daily_Dashboard/embudo_b2b_sync.py.</li>
    </ul>
  </div>
  <script>window.EB_CFG = ${cfg};</script>
  <script>${SCRIPT}</script>`, { title: 'Cosechas B2B · B2B Ecosystem', left: back });
}

module.exports = { embudoPage };
