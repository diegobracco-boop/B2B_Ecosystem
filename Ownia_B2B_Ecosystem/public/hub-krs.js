/* Hub (P&L Dashboard) en Ownia — botón "KRs" de la barra de negocios (2026-12-02, pedido de antonella.difranco).
 * Lo inyecta server/index.js en el Hub (`layout` en server/modules.js, último en HUB_LAYOUT). El HTML de Apps Script no se toca.
 *
 * Portada con las tres iniciativas de H2 (como la slide de dirección) y, según la que se toque, la lámina de KRs de H2:
 *  - Grow B2B2C 40% with 2.6% OC → Status KRs H2 de B2B2C (tabla mes a mes + recuadros por KR y por país).
 *  - Grow B2B 45% with 2.9% OC   → "OKRs H2 · B2B Run Rate": KRs del B2B (Total / API / HTML), meses, trimestres y H2.
 *  - Global B2B                  → "KRs API Globales": los KRs de PoS Global mes a mes.
 *
 * No calcula nada: usa los mismos datos y funciones de dibujo del OKR Status del Hub (getOKRData / getOKRByPais de
 * Dashboard_B2B_WLs/Codigo_OKR.js, _okrpStatus_, _okrB2bCanal_, _okrGlobKey_, fmtOKR de dashboard.html), así los números
 * son los de siempre. Organic sigue al botón del OKR Status (_okrOrganic).
 */
(function () {
  'use strict';
  // Solo actúa en el módulo `krs` (/krs): en el P&L Dashboard no hay botón ni vista de KRs.
  if (!/\/krs\/?$/.test(location.pathname)) return;
  var W = window;
  document.title = 'B2B Strategic Map · B2B Ecosystem';
  var homeUrl = (document.currentScript && document.currentScript.getAttribute('data-home')) || '';
  var panel = null, view = 'home';
  var okrCache = {}, paisCache = {}, loading = {};
  var b2bCh = 'total';

  var CARDS = [
    { k: 'b2b2c',  cls: 'red',    title: 'Grow B2B2C 40% with 2.6% OC', sub: 'KRs de B2B2C · detalle por país' },
    { k: 'b2b',    cls: 'yellow', title: 'Grow B2B 45% with 2.9% OC',   sub: 'KRs de B2B · Total, API y HTML' },
    { k: 'global', cls: 'yellow', title: 'Global B2B',                  sub: 'KRs API Globales · PoS Global' },
  ];
  var TITLES = { b2b2c: 'KRs B2B2C', b2b: 'OKRs H2 · B2B Run Rate', global: 'KRs B2B · API Globales' };

  function organicOn() { return !!W._okrOrganic; }
  function orgKey() { return organicOn() ? 'budget' : ''; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(v) { return typeof W.fmtOKR === 'function' ? W.fmtOKR(v) : (v == null ? '—' : Math.round(v) + '%'); }
  function hasFns() { return typeof W.fmtOKR === 'function' && typeof W._okrpStatus_ === 'function' && typeof W._okrB2bCanal_ === 'function'; }

  var css = document.createElement('style');
  css.textContent = [
    'header,main,.hamburger-btn,#nav-backdrop,.filters,#home-overlay,#ownia-hubnav,#loader{display:none!important}',   // #loader: carga / error del P&L del Hub, que acá no se muestra
    'body{background:#f5f5f7}',
    '#ohk .ohk-home{border:1px solid #d9ccff;background:#fff;color:#550fed;font:600 13px Poppins,sans-serif;border-radius:999px;padding:6px 14px;text-decoration:none}',
    '#ohk .ohk-home:hover{background:#f5f2ff}',
    '#ohk .ohk-slide .ohk-home{background:rgba(255,255,255,.1);border-color:rgba(167,128,255,.6);color:#fff;font-size:.9cqw}',
    'body.ohk-open .ohn-seg button[aria-pressed="true"]:not(.ohk-btn){background:transparent;color:rgba(255,255,255,.78);box-shadow:none}',
    '.ohn-seg button.ohk-btn.ohk-on{background:#fff;color:#3d00d1;box-shadow:0 1px 4px rgba(0,0,0,.25)}',
    '#ohk{position:fixed;left:0;right:0;bottom:0;z-index:40;background:#f5f5f7;overflow:auto;font-family:Poppins,-apple-system,"Segoe UI",sans-serif;color:#1d1d1f}',
    '#ohk .ohk-wrap{max-width:1500px;margin:0 auto;padding:18px 24px 40px}',
    '#ohk .ohk-top{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin-bottom:16px}',
    '#ohk .ohk-top h2{margin:0;font-size:20px;font-weight:700;color:#3d00d1;flex:1 1 auto}',
    '#ohk .ohk-back{border:1px solid #d9ccff;background:#f5f2ff;color:#550fed;font:600 13px Poppins,sans-serif;border-radius:999px;padding:6px 14px;cursor:pointer}',
    '#ohk .ohk-back:hover{background:#ebe4ff}',
    '#ohk .ohk-sw{display:inline-flex;gap:2px;background:#ebe8f3;border-radius:8px;padding:2px}',
    '#ohk .ohk-sw button{border:none;background:none;font:600 12px Poppins,sans-serif;color:#6b6b85;padding:5px 12px;border-radius:6px;cursor:pointer}',
    '#ohk .ohk-sw button.on{background:#550fed;color:#fff}',
    '#ohk .ohk-sw-l{font-size:11px;font-weight:600;color:#6b6b85;text-transform:uppercase;letter-spacing:.05em}',
    // Portada: slide de dirección con la estética del Strategic Map (fondo oscuro, tarjetas pastel, pills blancas). Medidas en cqw: escala con el ancho.
    '#ohk .ohk-slide{width:min(100%,1500px);margin:0 auto;container-type:inline-size;border-radius:1.2cqw;overflow:hidden;color:#fff;padding-bottom:1.6cqw;',
    '  background:linear-gradient(170deg,#0d0833 0%,#2a0a8f 32%,#4b14d6 100%);font-family:Poppins,-apple-system,"Segoe UI",sans-serif}',
    '#ohk .ohk-hbar{display:flex;align-items:center;flex-wrap:wrap;gap:.6cqw 1.1cqw;padding:.8cqw 1.6cqw;background:rgba(7,4,32,.72);border-bottom:.08cqw solid rgba(167,128,255,.4)}',
    '#ohk .ohk-hbar b{font-size:1.2cqw;font-weight:600}',
    // Menú de mapas (mismo comportamiento que #mapMenu / .ab-map-menu del Strategic Map de Despegar, con los estilos de este header)
    '#ohk .ohk-hbar{position:relative;z-index:30}',
    '#ohk .ohk-map-select{position:relative;display:inline-flex;align-items:center;margin-right:auto}',
    '#ohk .ohk-logo{display:block;height:max(22px,2.2cqw);width:auto}#ohk .ohk-logo-d{display:none;height:max(22px,2cqw)}',
    '@media (max-width:640px){#ohk .ohk-logo-w{display:none}#ohk .ohk-logo-d{display:block}}',
    '#ohk .ohk-sep{width:1px;height:max(18px,1.8cqw);background:rgba(255,255,255,.4);margin:0 max(10px,.9cqw)}',
    '#ohk .ohk-map-current{cursor:pointer;user-select:none;display:inline-flex;align-items:center;gap:.4cqw;border-radius:99cqw}',
    '#ohk .ohk-map-current:hover{opacity:.85}#ohk .ohk-map-current:focus-visible{outline:2px solid #a780ff;outline-offset:3px}',
    '#ohk .ohk-caret{font-size:max(12px,1cqw);opacity:.8;margin-left:.1cqw}',
    '#ohk .ohk-map-menu{display:none;position:absolute;top:calc(100% + 8px);left:0;min-width:min(230px,calc(100vw - 48px));padding:4px 0;overflow:hidden;z-index:9999;',
    '  background:#1b0d66;border:1px solid rgba(167,128,255,.45);border-radius:12px;box-shadow:0 12px 32px rgba(10,5,50,.5);font-family:Poppins,-apple-system,"Segoe UI",sans-serif}',
    '#ohk .ohk-map-menu.open{display:block}',
    '#ohk .ohk-map-item{display:block;padding:10px 16px;font-size:max(13px,.95cqw);font-weight:600;color:#fff;text-decoration:none;white-space:nowrap;cursor:pointer}',
    '#ohk a.ohk-map-item:hover,#ohk a.ohk-map-item:focus-visible{background:rgba(167,128,255,.22);outline:none}',
    '#ohk .ohk-map-active{color:rgba(255,255,255,.65);cursor:default}',
    '#ohk .ohk-hl{font-size:.75cqw;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.55)}',
    '#ohk .ohk-pl{display:inline-flex;gap:.35cqw;flex-wrap:wrap}',
    '#ohk .ohk-pl button{border:.08cqw solid rgba(167,128,255,.5);background:rgba(255,255,255,.06);color:rgba(255,255,255,.85);font:600 .85cqw Poppins,sans-serif;padding:.3cqw .85cqw;border-radius:99cqw;cursor:pointer}',
    '#ohk .ohk-pl button.on{background:#fff;color:#2a0a8f;border-color:#fff}',
    '#ohk .ohk-pl button.cur::after{content:" ●";font-size:.6cqw;color:#7c3aed;vertical-align:middle}',
    '#ohk .ohk-hbar .ohk-sw{background:rgba(255,255,255,.08)}#ohk .ohk-hbar .ohk-sw button{color:rgba(255,255,255,.75)}',
    '#ohk .ohk-hbar .ohk-sw button.on{color:#fff}#ohk .ohk-hbar .ohk-sw-l{color:rgba(255,255,255,.55)}',
    '#ohk .ohk-ban{margin:1.3cqw 1.6cqw 0;background:#fff;color:#3d00d1;border-radius:99cqw;padding:.9cqw 2.4cqw;display:flex;align-items:center;justify-content:space-between;gap:2cqw;',
    '  box-shadow:inset -1.4cqw 0 0 -0.4cqw #bff0dd,inset -2.2cqw 0 0 -1cqw #f27a6a}',
    '#ohk .ohk-ban i{font-size:1.5cqw;font-weight:700;line-height:1.2}',
    '#ohk .ohk-ban span{font-size:1.05cqw;font-weight:600;line-height:1.3;text-align:right;color:#4a3a9a;max-width:40%;margin-right:1.6cqw}',
    '#ohk .ohk-main{display:grid;grid-template-columns:minmax(0,1fr);gap:1.2cqw;padding:1.2cqw 1.6cqw 0;align-items:start}',
    '@media (max-width:900px){#ohk .ohk-main{grid-template-columns:1fr}}',
    '#ohk .ohk-pn{border:.1cqw solid rgba(167,128,255,.5);border-radius:1.2cqw;background:rgba(70,30,190,.35);padding:.8cqw .9cqw 1cqw}',
    '#ohk .ohk-bar{background:linear-gradient(90deg,#7a45f0,#9a6cf6);border-radius:99cqw;text-align:center;font-size:1.35cqw;font-weight:700;padding:.5cqw 1cqw;margin-bottom:.9cqw}',
    '#ohk .ohk-dev{display:grid;grid-template-columns:16.5cqw minmax(0,1fr);gap:1.1cqw;align-items:start}',
    '@media (max-width:900px){#ohk .ohk-dev{grid-template-columns:1fr}}',
    '#ohk .ohk-lbl{font-size:1.05cqw;font-weight:700;margin:0 0 .5cqw .3cqw}',
    '#ohk .ohk-fly{display:block;width:100%;height:auto;aspect-ratio:668/670;border-radius:.8cqw;border:.12cqw solid rgba(167,128,255,.6)}',
    // Las tres iniciativas comparten filas (subgrid): tarjeta, KRs y "Ver detalle" quedan a la misma altura aunque una tarjeta tenga
    // una línea más (B2B2C lleva el lema). 2026-12-03, Diego.
    '#ohk .ohk-inis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:auto auto auto;column-gap:1cqw;row-gap:.6cqw}',
    '@media (max-width:900px){#ohk .ohk-inis{grid-template-columns:1fr;grid-template-rows:none}#ohk .ohk-ini{grid-row:auto;grid-template-rows:auto}}',
    '#ohk .ohk-ini{display:grid;grid-row:span 3;grid-template-rows:subgrid;row-gap:.6cqw;min-width:0}',
    '#ohk .ohk-card{position:relative;border:none;text-align:center;cursor:pointer;border-radius:.9cqw;padding:.9cqw .8cqw .8cqw;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.25cqw;',
    '  font-family:inherit;color:#2b1a60;box-shadow:0 .3cqw .9cqw rgba(10,5,50,.4);transition:transform .12s,box-shadow .12s;background:#d9d2f5}',
    '#ohk .ohk-card:hover{transform:translateY(-.25cqw);box-shadow:0 .5cqw 1.2cqw rgba(10,5,50,.5)}',
    '#ohk .ohk-card:focus-visible,#ohk .ohk-go:focus-visible{outline:.25cqw solid #fff;outline-offset:.15cqw}',
    '#ohk .ohk-card.red{background:#f4a9a0}#ohk .ohk-card.yel{background:#fdf1b4}#ohk .ohk-card.grn{background:#b9e8c6}',
    '#ohk .ohk-card b{font-size:1.3cqw;line-height:1.2;font-weight:800}',
    '#ohk .ohk-card .d1{font-size:.95cqw;font-weight:700;line-height:1.2}',
    '#ohk .ohk-card .sc{margin-top:.2cqw;font-size:.85cqw;font-weight:600;background:rgba(255,255,255,.65);border-radius:99cqw;padding:.15cqw .7cqw}',
    '#ohk .ohk-card img{position:absolute;right:-.5cqw;top:-1.2cqw;width:2.8cqw;height:2.8cqw;object-fit:contain}',
    '#ohk .ohk-krs{display:flex;flex-direction:column;gap:.35cqw}',
    '#ohk .ohk-krs .r{display:flex;align-items:center;justify-content:space-between;gap:.5cqw;background:#fff;color:#2b1a60;border-radius:.7cqw;padding:.45cqw .7cqw;font-size:.95cqw;font-weight:600;line-height:1.2;min-height:2.6cqw}',
    '#ohk .ohk-krs .r.tot{background:#f1ecff;font-weight:800}',
    '#ohk .ohk-krs .okr-chip{font-size:.9cqw;padding:.15cqw .55cqw;white-space:nowrap}',
    '#ohk .ohk-go{border:none;background:none;color:#fff;font:600 .85cqw Poppins,sans-serif;text-align:right;cursor:pointer;padding:.1cqw .3cqw;text-decoration:underline;align-self:end;justify-self:end}',
    '#ohk .ohk-agent{display:flex;flex-direction:column;gap:.4cqw}',
    '#ohk .ohk-ab{margin-top:.7cqw;border:.1cqw solid rgba(167,128,255,.5);border-radius:1cqw;background:rgba(40,12,140,.45);padding:.4cqw .5cqw .5cqw}',
    '#ohk .ohk-ab .ohk-bar{font-size:.75cqw;padding:.25cqw .5cqw;margin-bottom:.4cqw}',
    '#ohk a.ohk-pbtn{text-decoration:none;cursor:pointer;transition:transform .12s,box-shadow .12s}#ohk a.ohk-pbtn:hover{transform:translateY(-1px);box-shadow:0 .4cqw 1cqw rgba(10,5,50,.45)}#ohk a.ohk-pbtn:focus-visible{outline:.2cqw solid #fff;outline-offset:.15cqw}',
    '#ohk .ohk-pbtn{position:relative;background:#fff;color:#2b1a60;border-radius:99cqw;padding:.3cqw 2.6cqw .3cqw .8cqw;font-size:.75cqw;font-weight:700;line-height:1.2;min-height:2.3cqw;display:flex;align-items:center;box-shadow:0 .25cqw .7cqw rgba(10,5,50,.35)}',
    '#ohk .ohk-pbtn.off{cursor:default;opacity:.8}',
    '#ohk .ohk-pbtn img{position:absolute;right:.5cqw;top:50%;transform:translateY(-50%);width:2cqw;height:2cqw;object-fit:contain}',
    '#ohk .ohk-pg{text-align:right;padding:.8cqw 1.8cqw 0;font-size:.8cqw;font-weight:700;opacity:.8}',
    '#ohk .ohk-hnote{padding:.6cqw 1.8cqw 0;font-size:.8cqw;color:rgba(255,255,255,.7)}',
    // Láminas
    '#ohk .ohk-sheet{background:#fff;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 2px 10px rgba(18,17,30,.06);padding:14px 16px 18px}',
    '#ohk .ohk-sheet .okr-table-wrap{box-shadow:none}',
    '#ohk .ohk-sheet .okr-table{table-layout:auto}',
    '#ohk .ohk-sheet .okr-table td:first-child{white-space:normal;min-width:240px}',
    '#ohk .ohk-sheet .okr-table td,#ohk .ohk-sheet .okr-table th{font-size:13px;padding:8px 10px}',
    '#ohk .ohk-sheet .okr-table .okr-chip{font-size:12px;padding:3px 9px}',
    '#ohk .ohk-chip{display:inline-block;border:1.5px dashed #7c3aed;background:#ede9fe;color:#550fed;font-weight:700;font-size:15px;border-radius:8px;padding:4px 18px;margin:0 0 12px}',
    '#ohk .ohk-pill{display:inline-flex;gap:4px;margin-left:10px}',
    '#ohk .ohk-pill button{font:600 11px Poppins,sans-serif;padding:2px 10px;border-radius:5px;cursor:pointer;background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6)}',
    '#ohk .ohk-pill button.on{background:#fff;color:#3d00d1}',
    '#ohk .ohk-ap-hd{display:flex;align-items:center;gap:12px;flex-wrap:wrap}#ohk .ohk-ap-hd .ohk-chip{margin:0}',
    '#ohk .ohk-yoybtn{border:1px solid #d9ccff;background:#f5f2ff;color:#550fed;font:600 12px Poppins,sans-serif;border-radius:999px;padding:5px 14px;cursor:pointer}#ohk .ohk-yoybtn:hover{background:#ebe4ff}',
    '#ohk .ohk-ap.ohk-noyoy .ohk-yoy{display:none}#ohk .ohk-yoy-pos{color:#1a7f37;font-weight:600}#ohk .ohk-yoy-neg{color:#cf222e;font-weight:600}',
    '#ohk .ohk-ap-hd{margin:18px 0 8px}#ohk .ohk-apst{border:none!important;padding:0!important;background:none!important}#ohk .ohk-apst .st-grid{margin-top:0}#ohk .ohk-apst .st-note{margin-top:12px}',
    '#ohk .ohk-note{font-size:11.5px;color:#8a88a0;margin:10px 2px 0;line-height:1.5}',
    '#ohk .ohk-msg{color:#6b6b85;font-size:14px;padding:30px 0}#ohk .ohk-msg.err{color:#b3261e}',
    '#ohk .okrp-slide-tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 12px}',
  ].join('\n');
  document.head.appendChild(css);

  // ── Datos ──────────────────────────────────────────────────────────────────
  function loadOkr(cb) {
    var key = orgKey();
    if (okrCache[key]) return cb(okrCache[key]);
    if (loading['okr' + key]) return;
    loading['okr' + key] = true;
    W.google.script.run
      .withSuccessHandler(function (r) { loading['okr' + key] = false; okrCache[key] = r || { success: false, error: 'Sin respuesta' }; cb(okrCache[key]); })
      .withFailureHandler(function (e) { loading['okr' + key] = false; okrCache[key] = { success: false, error: (e && e.message) || String(e) }; cb(okrCache[key]); })
      .getOKRData({ organic: key });
  }
  function loadPais(cb) {
    var key = orgKey();
    if (paisCache[key]) return cb(paisCache[key]);
    if (loading['pais' + key]) return;
    loading['pais' + key] = true;
    W.google.script.run
      .withSuccessHandler(function (r) { loading['pais' + key] = false; paisCache[key] = r || { success: false, error: 'Sin respuesta' }; cb(paisCache[key]); })
      .withFailureHandler(function (e) { loading['pais' + key] = false; paisCache[key] = { success: false, error: (e && e.message) || String(e) }; cb(paisCache[key]); })
      .getOKRByPais({ organic: key });
  }
  function h2(res) { return res && res.success && res.okrByHalf ? res.okrByHalf.H2 : null; }

  // ── Armado ─────────────────────────────────────────────────────────────────
  function ensurePanel() {
    if (panel) return panel;
    panel = document.createElement('div');
    panel.id = 'ohk';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'KRs de H2');
    panel.style.display = 'none';
    panel.innerHTML = '<div class="ohk-wrap"></div>';
    document.body.appendChild(panel);
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape' || panel.style.display === 'none') return;
      if (view !== 'home') go('home');
    });
    return panel;
  }
  function place() {
    var nav = document.getElementById('ownia-hubnav');
    var top = nav ? nav.getBoundingClientRect().bottom : 0;
    panel.style.top = Math.max(0, Math.round(top)) + 'px';
  }
  function wrap() { return panel.firstChild; }
  function setBtn(on) {
    var b = document.querySelector('#ownia-hubnav .ohk-btn');
    if (b) { b.classList.toggle('ohk-on', on); b.setAttribute('aria-pressed', String(on)); }
    document.body.classList.toggle('ohk-open', on);
  }
  function close() { if (panel) panel.style.display = 'none'; setBtn(false); }
  function open(v) {
    ensurePanel();
    place();
    panel.style.display = '';
    if (typeof W._closeNav === 'function') W._closeNav();
    setBtn(true);
    go(v || 'home');
  }
  function go(v) { if (view === 'home' && v !== 'home') perUser = false; view = v; panel.scrollTop = 0; render(); }

  // Menú para saltar entre los mapas de Despegar. El mapa actual va primero, como texto con ✓ (igual que .ab-map-active en el de Despegar).
  var MAPS = [
    ['Despegar', 'https://ownia.despegar.io/strategic-map/fy2027/h2'],
    ['Finance', 'https://ownia.despegar.io/strategic-map/fy2027/h2/finance'],
    ['B2C', 'https://ownia.despegar.io/mapa-hispa-br'],
  ];
  function mapSelect() {
    var IM = W.OWNIA_KRS_IMG || {};
    // Como en el mapa de Despegar: el logo con el caret abre el menú; después un separador y el nombre del mapa.
    var logo = IM.logo ? '<img class="ohk-logo ohk-logo-w" alt="Despegar" src="' + IM.logo + '">' + (IM.logoD ? '<img class="ohk-logo ohk-logo-d" alt="" src="' + IM.logoD + '">' : '') : '<b>Despegar</b>';
    return '<span class="ohk-map-select"><span class="ohk-map-current" role="button" tabindex="0" aria-haspopup="true" aria-expanded="false" aria-controls="ohkMapMenu" aria-label="Mapas de Despegar">' +
      logo + '<span class="ohk-caret" aria-hidden="true">▾</span></span>' +
      '<span class="ohk-sep" aria-hidden="true"></span><b>B2B Strategic Map · H2 ' + esc(W.FY_TAG || '') + '</b>' +
      '<div class="ohk-map-menu" id="ohkMapMenu"><span class="ohk-map-item ohk-map-active">B2B ✓</span>' +
      MAPS.map(function (m) { return '<a class="ohk-map-item" target="_top" href="' + esc(m[1]) + '">' + esc(m[0]) + '</a>'; }).join('') + '</div></span>';
  }
  function setMapMenu(open) {
    var menu = document.getElementById('ohkMapMenu'), cur = document.querySelector('#ohk .ohk-map-current');
    if (menu) menu.classList.toggle('open', open);
    if (cur) cur.setAttribute('aria-expanded', String(open));
  }
  function wireMapMenu(w) {
    var cur = w.querySelector('.ohk-map-current');
    if (!cur) return;
    var toggle = function (ev) { ev.stopPropagation(); var m = document.getElementById('ohkMapMenu'); setMapMenu(!(m && m.classList.contains('open'))); };
    cur.onclick = toggle;
    cur.onkeydown = function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(ev); } };
  }
  // Click afuera o Esc cierran el menú (una sola vez para toda la página).
  document.addEventListener('click', function () { setMapMenu(false); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') setMapMenu(false); });

  function orgSwitch() {
    return '<span class="ohk-sw-l">Organic</span><span class="ohk-sw" role="group" aria-label="Organic">' +
      '<button type="button" data-org="no" class="' + (organicOn() ? '' : 'on') + '">Nominal</button>' +
      '<button type="button" data-org="si" class="' + (organicOn() ? 'on' : '') + '">Organic</button></span>';
  }
  function homeLink() { return homeUrl ? '<a class="ohk-home" href="' + esc(homeUrl) + '" title="Volver al menú principal de B2B Ecosystem">🏠 Home</a>' : ''; }
  function topBar(title, withOrg) {
    return '<div class="ohk-top">' + homeLink() + (view !== 'home' ? '<button type="button" class="ohk-back">← KRs</button>' : '') +
      '<h2>' + esc(title) + '</h2>' + (withOrg ? orgSwitch() : '') + '</div>';
  }

  function render() {
    if (!panel) return;
    var w = wrap();
    if (view === 'home') {
      renderHome(w, null);
      if (!hasFns()) return;
      return loadOkr(function (res) { if (view === 'home') renderHome(w, res); });
    }
    w.innerHTML = topBar(TITLES[view], true) + '<div class="ohk-body"><p class="ohk-msg">Cargando los KRs…</p></div>';
    wire(w);
    if (!hasFns()) { body(w).innerHTML = '<p class="ohk-msg err">El OKR Status del Hub todavía no cargó. Probá de nuevo en unos segundos.</p>'; return; }
    var v = view;
    if (v === 'b2b2c') loadPais(function (res) { if (view === v) drawB2B2C(w, res); });
    else loadOkr(function (res) { if (view !== v) return; if (v === 'b2b') drawB2B(w, res); else drawGlobal(w, res); });
  }
  function body(w) { return w.querySelector('.ohk-body'); }

  function wire(w) {
    var back = w.querySelector('.ohk-back');
    if (back) back.onclick = function () { go('home'); };
    Array.prototype.forEach.call(w.querySelectorAll('[data-org]'), function (b) {
      b.onclick = function () {
        var on = b.dataset.org === 'si';
        if (on !== organicOn() && typeof W.toggleOKROrganic === 'function') W.toggleOKROrganic();   // el OKR Status de atrás queda igual
        render();
      };
    });
  }

  // ── Portada ────────────────────────────────────────────────────────────────
  // Slide de dirección con la estética del Strategic Map. Cada iniciativa: tarjeta de color según el TOTAL de KRs del mes elegido (el total va en la tarjeta, sin fila aparte)
  // (el mismo que la fila OVERALL / Total de la tabla que abre) y debajo sus KRs con el cumplimiento de ese mes.
  // Mes por defecto = mes en curso: el primero sin cierre contable (el que sigue a _state.filters.lastActuals); se cambia con las pills del período.
  // 2026-12-03 (Diego): sale la línea fija "NR Growth …, …% OC" de cada tarjeta: era texto escrito a mano, no cuadraba con los datos.
  var HOME_CARDS = [
    { k: 'b2b2c',  t: 'Grow B2B2C 40% with 2.6% OC', d1: 'Win, Expand & Grow Strategic Partners.' },
    { k: 'b2b',    t: 'Grow B2B 45% with 2.9% OC',   d1: '' },
    { k: 'global', t: 'Global B2B',                  d1: '', icon: 'rocket' },
  ];
  var perUser = false;   // true cuando se eligió a mano el período de Actual / Target / Cumpl. (si no, sigue el mes de la portada)
  // Los dos botones de BUILD AGENTIC ASSETS (con el jetski) abren este Apps Script.
  // 2026-12-03 (Diego): el link que pasaron no funciona; los botones quedan desactivados ("Próximamente") hasta tener el bueno.
  // Para reactivarlos, poner acá la URL (si cada botón va a un lugar distinto, separar en dos constantes).
  var AGENTIC_URL = '';
  function agenticBtn(label, img) {
    var ic = img ? '<img alt="" src="' + img + '">' : '';
    return AGENTIC_URL
      ? '<a class="ohk-pbtn" href="' + AGENTIC_URL + '" target="_blank" rel="noopener">' + label + ic + '</a>'
      : '<span class="ohk-pbtn off" title="Próximamente" aria-disabled="true">' + label + ic + '</span>';
  }
  var homeSel = null;   // null = mes por defecto; 0..5 = mes de H2; 'h2' = H2 acumulado
  var MES3 = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  function ymLbl(ym) { return MES3[parseInt(String(ym).substring(5, 7), 10) - 1] + ' ' + String(ym).substring(2, 4); }
  function blockOf(k, okr) {
    if (!okr) return null;
    return k === 'b2b2c' ? okr.b2b2c : k === 'b2b' ? okr.b2b : okr[typeof W._okrGlobKey_ === 'function' ? W._okrGlobKey_(okr) : 'globales_nuevos'];
  }
  // Mes en curso = el primero sin cierre contable (el que viene después de _state.filters.lastActuals). Si todavía no llegaron los
  // filtros del Hub, el mes calendario anterior (el que se está cerrando). Siempre dentro de los meses de H2.
  function ymAdd(ym, n) { var y = +ym.substring(0, 4), m = +ym.substring(5, 7) - 1 + n; return (y + Math.floor(m / 12)) + '-' + ('0' + (((m % 12) + 12) % 12 + 1)).slice(-2); }
  function defaultIdx(periods) {
    var last = (W._state && W._state.filters && W._state.filters.lastActuals) || '';
    var now = new Date(), cal = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2);
    var cur = last ? ymAdd(last, 1) : ymAdd(cal, -1);
    return cur <= periods[0] ? 0 : cur >= periods[periods.length - 1] ? periods.length - 1 : periods.indexOf(cur);
  }
  var homeTries = 0;
  // Mismos umbrales que fmtOKR: < 70% rojo, 70–79 rojo, 80–99 amarillo, 100+ verde (sobre el número mostrado).
  function sevOf(v) {
    if (v === null || v === undefined || isNaN(v)) return '';
    if (v < 70) return 'red';
    var shown = Math.round(Math.min(v, 130));
    return shown >= 100 ? 'grn' : shown >= 80 ? 'yel' : 'red';
  }
  // En la portada, un KR por debajo de 70% cuenta como 0% (regla del score: < 70% suma 0 puntos); el valor real queda en el tooltip.
  function fmtKr(v) {
    if (v !== null && v !== undefined && !isNaN(v) && v < 70) return '<span class="okr-chip okr-bad" title="Cumplimiento real: ' + v.toFixed(0) + '% (menos de 70% = 0 puntos)">0%</span>';
    return fmt(v);
  }
  function renderHome(w, okrRes) {
    var IM = W.OWNIA_KRS_IMG || {};
    var okr = h2(okrRes), ref = okr && okr.b2b2c;
    var periods = ref ? ref.periods : [];
    var dIdx = periods.length ? defaultIdx(periods) : 0;
    var sel = homeSel === null ? dIdx : homeSel;
    var curLbl = sel === 'h2' ? 'H2 ' + (W.FY_TAG || '') : periods[sel] ? ymLbl(periods[sel]) : '';
    var pills = periods.map(function (ym, i) {
      return '<button type="button" data-hs="' + i + '" class="' + (sel === i ? 'on' : '') + (i === dIdx ? ' cur' : '') + '">' + MES3[parseInt(ym.substring(5, 7), 10) - 1] + '’' + ym.substring(2, 4) + '</button>';
    }).join('') + (ref ? '<button type="button" data-hs="h2" class="' + (sel === 'h2' ? 'on' : '') + '">H2</button>' : '');
    var cols = HOME_CARDS.map(function (c) {
      var blk = blockOf(c.k, okr);
      var val = function (x, isKr) { return !x ? null : sel === 'h2' ? (isKr ? x.half : x.halfTotal) : (isKr ? x.monthly[sel] : x.totalMonthly[sel]); };
      var tv = blk ? val(blk, false) : null;
      var rows = blk ? blk.krs.map(function (kr) { return '<div class="r"><span>' + kr.label + '</span>' + fmtKr(val(kr, true)) + '</div>'; }).join('') : '<div class="r"><span>' + (okrRes ? 'Sin datos' : 'Cargando…') + '</span></div>';
      return '<div class="ohk-ini"><button type="button" class="ohk-card ' + sevOf(tv) + '" data-k="' + c.k + '" title="Ver los KRs de ' + esc(c.t) + '"><b>' + esc(c.t) + '</b>' +
        (c.d1 ? '<span class="d1">' + esc(c.d1) + '</span>' : '') +
        (blk ? '<span class="sc">KRs ' + esc(curLbl) + ' · ' + fmt(tv) + '</span>' : '') +
        (c.icon && IM[c.icon] ? '<img alt="" src="' + IM[c.icon] + '">' : '') + '</button>' +
        '<div class="ohk-krs">' + rows + '</div><button type="button" class="ohk-go" data-k="' + c.k + '">Ver detalle →</button></div>';
    }).join('');
    w.innerHTML = '<div class="ohk-slide">' +
      '<div class="ohk-hbar">' + homeLink() + mapSelect() + '<span class="ohk-hl">Period</span><span class="ohk-pl">' + pills + '</span>' + orgSwitch() + '</div>' +
      '<div class="ohk-ban"><i>“Empowering every business to distribute travel”</i><span>Unlock $123 millions in revenues, and $36 millions Operating Contribution in H2 ’27.</span></div>' +
      '<div class="ohk-main"><div class="ohk-pn"><div class="ohk-bar">DEVELOP SCALE</div><div class="ohk-dev">' +
      '<div><div class="ohk-lbl">B2B &amp; B2B2C Flywheel</div>' + (IM.fly ? '<img class="ohk-fly" alt="B2B &amp; B2B2C Flywheel" src="' + IM.fly + '">' : '') +
      '<div class="ohk-ab"><div class="ohk-bar">BUILD AGENTIC ASSETS</div><div class="ohk-agent">' +
      agenticBtn('Booking Engine for hotels', IM.bot1) +
      agenticBtn('24/7 Copilot for Travel Agencies', IM.bot2) + '</div></div></div>' +
      '<div><div class="ohk-lbl">H2 Main BU initiatives to Drive Scale</div><div class="ohk-inis">' + cols + '</div></div></div></div>' +
      '</div>' +
      '<div class="ohk-hnote">Color de cada iniciativa = cumplimiento total de sus KRs en el período elegido (rojo &lt; 80%, amarillo 80–99%, verde ≥ 100%; lo mismo que la fila Total de la tabla que abre). ● = mes en curso (el primero sin cierre contable).</div>' +
      '<div class="ohk-pg">3</div></div>';
    Array.prototype.forEach.call(w.querySelectorAll('[data-k]'), function (b) { b.onclick = function () { go(b.dataset.k); }; });
    Array.prototype.forEach.call(w.querySelectorAll('[data-hs]'), function (b) {
      b.onclick = function () { homeSel = b.dataset.hs === 'h2' ? 'h2' : +b.dataset.hs; renderHome(w, okrRes); };
    });
    wire(w);
    wireMapMenu(w);
    // Los filtros del Hub (lastActuals) pueden llegar después de abrir: se vuelve a calcular el mes por defecto una vez que estén.
    var hasLast = !!(W._state && W._state.filters && W._state.filters.lastActuals);
    if (okrRes && homeSel === null && !hasLast && homeTries < 8) {
      homeTries++;
      setTimeout(function () { if (view === 'home' && homeSel === null && panel && panel.style.display !== 'none') renderHome(w, okrRes); }, 1000);
    }
  }

  // ── Apertura por país (mismo motor que el "Ver detalle por país" del OKR Status) ───────────
  function statusParts(res, lob, ch) {
    // Las funciones de dibujo del Hub leen estas variables globales.
    W._okrpLob = lob;
    W._okrpCh = ch;
    var tot = W._okrpBlock_(res.total);
    if (!tot) return null;
    var byName = {}, rows = [], conPais = {};
    (res.groups || []).forEach(function (g) { byName[g.name] = g; });
    ((lob === 'b2b' && ch === 'api' ? W.OKRP_GRUPOS_API : W.OKRP_GRUPOS_OLD) || []).forEach(function (n) {
      var g = byName[n], d = g && W._okrpBlock_(g.okr);
      if (!d || !d.krs || !d.krs.length) return;
      d.krs.forEach(function (k) { conPais[k.label] = true; });
      rows.push({ name: n === 'RG' ? 'RG (COI Brasil)' : n, flags: g.flags, d: d });
    });
    var soloTot = tot.krs.filter(function (k) { return !conPais[k.label]; }).map(function (k) { return k.label; });
    var opts = W._okrpPerOpts_(tot);
    // Por defecto, el mismo período que se eligió en la portada (mes en curso, otro mes o H2).
    if (!perUser) { var hs = homeSel === null ? defaultIdx(tot.periods) : homeSel; W._okrpPer = hs === 'h2' ? 'h2' : 'm' + hs; }
    if (!opts.some(function (o) { return o[0] === W._okrpPer; })) W._okrpPer = 'h2';
    return { tot: tot, rows: rows, soloTot: soloTot, opts: opts };
  }
  function perPills(opts) {
    return '<div class="okrp-slide-tools"><span class="ohk-sw-l" style="margin-right:6px">Período de Actual / Target / Cumpl.</span>' +
      '<span class="ohk-sw">' + opts.map(function (o) { return '<button type="button" data-per="' + o[0] + '" class="' + (o[0] === W._okrpPer ? 'on' : '') + '">' + esc(o[1]) + '</button>'; }).join('') + '</span></div>';
  }

  // ── Grow B2B2C: Status KRs H2 con detalle por país ─────────────────────────
  function drawB2B2C(w, res) {
    var b = body(w);
    if (!res || !res.success) { b.innerHTML = '<p class="ohk-msg err">No se pudo armar el detalle: ' + esc((res && res.error) || 'error desconocido') + '</p>'; return; }
    var P = statusParts(res, 'b2b2c', 'total');
    if (!P) { b.innerHTML = '<p class="ohk-msg">No hay KRs de B2B2C para mostrar.</p>'; return; }
    b.innerHTML = perPills(P.opts) + '<div class="ohk-sheet">' + W._okrpStatus_(P.tot, P.rows, P.soloTot, 'B2B2C', res.organic) + '</div>';
    Array.prototype.forEach.call(b.querySelectorAll('[data-per]'), function (btn) {
      btn.onclick = function () { perUser = true; W._okrpPer = btn.dataset.per; drawB2B2C(w, res); };
    });
  }

  // ── Grow B2B: OKRs H2 · B2B Run Rate (Total / API / HTML) + apertura por KR y por país ──────
  function blockHasData(blk) {
    return !!(blk && (blk.krs || []).some(function (k) { return (k.monthlyAct || []).some(function (v) { return v !== null && v !== undefined; }); }));
  }
  function tableHtml(d, opts) {
    var MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    var mon = function (ym) { return MES[parseInt(String(ym).substring(5, 7), 10) - 1] || ym; };
    var withQ = !opts || opts.quarters !== false;
    var h = '<table class="okr-table okr-monthly"><thead><tr><th>KR</th><th title="Peso del KR en el score del objetivo">Peso</th>';
    d.periods.forEach(function (ym, i) { h += '<th class="' + (i % 3 === 0 ? 'th-q' : '') + '">' + mon(ym) + '</th>'; });
    if (withQ) { d.quarters.forEach(function (q) { h += '<th class="th-q">' + q + '</th>'; }); h += '<th class="th-q">' + d.half + '</th>'; }
    h += '</tr></thead><tbody>';
    d.krs.forEach(function (kr) {
      h += '<tr class="okr-kr"><td>' + kr.label + '</td><td style="color:var(--muted);font-size:11px;text-align:center">' + kr.weight + '%</td>';
      kr.monthly.forEach(function (v, i) {
        var imp = kr.monthlyImputed && kr.monthlyImputed[i];
        h += '<td class="' + (i % 3 === 0 ? 'td-q' : '') + (imp ? ' okr-imp' : '') + '"' + (imp ? ' title="Sin dato: se toma igual al target"' : '') + '>' + fmt(v) + '</td>';
      });
      if (withQ) { kr.quarterly.forEach(function (v) { h += '<td class="td-q">' + fmt(v) + '</td>'; }); h += '<td class="td-q">' + fmt(kr.half) + '</td>'; }
      h += '</tr>';
    });
    h += '<tr class="okr-total"><td>Total</td><td></td>';
    d.totalMonthly.forEach(function (v, i) { h += '<td class="' + (i % 3 === 0 ? 'td-q' : '') + '">' + fmt(v) + '</td>'; });
    if (withQ) { d.totalQuarterly.forEach(function (v) { h += '<td class="td-q">' + fmt(v) + '</td>'; }); h += '<td class="td-q">' + fmt(d.halfTotal) + '</td>'; }
    return h + '</tr></tbody></table>';
  }
  // ── YoY contable en la apertura de B2B ─────────────────────────────────────────────────────────
  // Solo los KRs contables (Net Revenue y Operating Contribution, por canal): actual de la contabilidad (a TC Actuals LY con Organic) contra el
  // mismo período del año pasado, también contable (getKRsYoY, server/gas-extras/krs-yoy.js). Los demás KRs (New Product Growth, Recurrence)
  // no llevan YoY. Botón mostrar / ocultar; el estado se recuerda en el navegador.
  var YOY_KR = {
    'Net Revenue': ['all', 'nr'], 'Net Revenue API (MAY)': ['may', 'nr'], 'Net Revenue HTML (MIN)': ['min', 'nr'],
    'Operating Contribution API (MAY)': ['may', 'oc'], 'Operating Contribution HTML (MIN)': ['min', 'oc']
  };
  var yoyHide = false;
  try { yoyHide = localStorage.getItem('ohk-yoy-hide') === '1'; } catch (e) { /* sin storage: se ve */ }
  var yoyCache = {};
  function paintYoyBtn(btn) {
    if (!btn) return;
    btn.textContent = yoyHide ? 'Mostrar YoY' : 'Ocultar YoY';
    btn.title = yoyHide ? 'Mostrar la columna YoY (vs año pasado, contable) de los KRs contables' : 'Ocultar la columna YoY';
    btn.setAttribute('aria-pressed', String(!yoyHide));
  }
  function loadYoy(cb) {
    var key = orgKey();
    if (yoyCache[key]) return cb(yoyCache[key]);
    if (typeof W.google.script.run.withSuccessHandler !== 'function') return cb({ error: 'sin conexión con el servidor' });
    W.google.script.run
      .withSuccessHandler(function (r) { yoyCache[key] = r || { error: 'Sin respuesta' }; cb(yoyCache[key]); })
      .withFailureHandler(function (e) { cb({ error: (e && e.message) || String(e) }); })   // un error no se guarda: se reintenta
      .getKRsYoY(organicOn());
  }
  function periodIdx() {   // meses de H2 (0 = oct … 5 = mar) que cubre el período elegido
    var p = W._okrpPer || 'h2';
    if (p === 'h2') return [0, 1, 2, 3, 4, 5];
    var m = /^([mq])(\d)$/.exec(p);
    if (!m) return [0, 1, 2, 3, 4, 5];
    return m[1] === 'q' ? (m[2] === '0' ? [0, 1, 2] : [3, 4, 5]) : [+m[2]];
  }
  function yoyTd(cell, idx, res) {
    if (!cell) return '<td class="ohk-yoy">—</td>';
    var a = 0, l = 0, ok = true;
    idx.forEach(function (i) { if (!res.lyAvail[i]) ok = false; a += cell.a[i]; l += cell.l[i]; });
    if (!ok || !(l > 0)) return '<td class="ohk-yoy" title="Sin año pasado comparable (falta el dato o es ≤ 0)">—</td>';
    var v = a / l - 1, pc = v * 100, txt = (pc >= 0 ? '+' : '−') + Math.abs(pc).toFixed(Math.abs(pc) < 10 ? 1 : 0) + '%';
    var n = typeof W._okrpN_ === 'function' ? W._okrpN_ : function (x) { return Math.round(x); };
    return '<td class="ohk-yoy ' + (v >= 0 ? 'ohk-yoy-pos' : 'ohk-yoy-neg') + '" title="Actual ' + (res.organic && res.organic.on ? '(a TC año pasado) ' : '') + '$ ' + n(a) + ' vs año pasado $ ' + n(l) + '">' + txt + '</td>';
  }
  function decorateYoy(box) {
    loadYoy(function (res) {
      if (!box.isConnected) return;
      if (!res || res.error || !res.data) {
        box.insertAdjacentHTML('beforeend', '<p class="ohk-msg err">No se pudo traer el YoY: ' + esc((res && res.error) || 'sin datos') + '</p>');
        return;
      }
      var idx = periodIdx();
      Array.prototype.forEach.call(box.querySelectorAll('.st-box'), function (sb) {
        var lab = ((sb.querySelector('.st-badge') || {}).textContent || '').trim(), spec = YOY_KR[lab];
        var tbl = sb.querySelector('table.st-det');
        if (!spec || !tbl || tbl.querySelector('.ohk-yoy')) return;
        tbl.querySelector('thead tr').insertAdjacentHTML('beforeend', '<th class="ohk-yoy" title="Actual contable vs mismo período del año pasado">YoY</th>');
        Array.prototype.forEach.call(tbl.querySelectorAll('tbody tr'), function (tr) {
          var name = tr.firstElementChild.textContent.trim(), g = name === 'TOTAL' ? 'TOTAL' : /^RG/.test(name) ? 'RG' : name;
          var cell = ((res.data[spec[0]] || {})[spec[1]] || {})[g];
          tr.insertAdjacentHTML('beforeend', yoyTd(cell, idx, res));
        });
      });
      if (res.organic && res.organic.error) box.insertAdjacentHTML('beforeend', '<p class="ohk-msg err">' + esc(res.organic.error) + '</p>');
    });
  }
  function drawB2B(w, res) {
    var b = body(w), okr = h2(res);
    if (!okr || !okr.b2b) { b.innerHTML = '<p class="ohk-msg err">No se pudieron leer los KRs de B2B' + (res && res.error ? ': ' + esc(res.error) : '') + '.</p>'; return; }
    var chOn = blockHasData(okr['b2b api']);
    if (!chOn) b2bCh = 'total';
    var d = (b2bCh !== 'total' && W._okrB2bCanal_(okr, b2bCh)) || okr.b2b;
    var pills = chOn ? '<span class="ohk-pill">' + [['total', 'Total'], ['api', 'API'], ['html', 'HTML']].map(function (c) {
      return '<button type="button" data-ch="' + c[0] + '" class="' + (b2bCh === c[0] ? 'on' : '') + '">' + c[1] + '</button>';
    }).join('') + '</span>' : '';
    b.innerHTML = '<div class="ohk-sheet"><div class="okr-table-wrap"><div class="okr-lob-hdr"><span>B2B' + pills + '</span></div>' + tableHtml(d) + '</div>' +
      '<p class="ohk-note">Oct–Mar: proyección (Run Rate) hasta que haya cierre contable. Sin dato → se toma igual al target (en cursiva). ' +
      (organicOn() ? 'Organic a TC Budget.' : 'USD nominal.') + ' Cumplimiento = actual vs target (tope 130%; debajo de 70% suma 0 en el total).</p></div>' +
      '<div class="ohk-ap-hd"><span class="ohk-chip">Apertura por KR y por país</span><button type="button" class="ohk-yoybtn"></button></div><div class="ohk-ap"><p class="ohk-msg">Cargando la apertura por país…</p></div>';
    Array.prototype.forEach.call(b.querySelectorAll('[data-ch]'), function (btn) {
      btn.onclick = function () { b2bCh = btn.dataset.ch; drawB2B(w, res); };
    });
    var yb = b.querySelector('.ohk-yoybtn');
    paintYoyBtn(yb);
    yb.onclick = function () {
      yoyHide = !yoyHide;
      try { localStorage.setItem('ohk-yoy-hide', yoyHide ? '1' : '0'); } catch (e) { /* sin storage: vale en esta sesión */ }
      var ap = b.querySelector('.ohk-ap');
      if (ap) ap.classList.toggle('ohk-noyoy', yoyHide);
      paintYoyBtn(yb);
    };
    var ch = b2bCh;
    loadPais(function (pres) {
      if (view !== 'b2b' || ch !== b2bCh) return;
      var box = b.querySelector('.ohk-ap');
      if (!box) return;
      if (!pres || !pres.success) { box.innerHTML = '<p class="ohk-msg err">No se pudo armar la apertura por país: ' + esc((pres && pres.error) || 'error desconocido') + '</p>'; return; }
      var P = statusParts(pres, 'b2b', ch);
      if (!P) { box.innerHTML = '<p class="ohk-msg">No hay apertura por país para esta selección.</p>'; return; }
      var tmp = document.createElement('div');
      tmp.innerHTML = W._okrpStatus_(P.tot, P.rows, P.soloTot, 'B2B', pres.organic);
      var grid = tmp.querySelector('.st-grid'), note = tmp.querySelector('.st-note');
      var totBox = grid && grid.querySelector('.st-box-tot');
      if (totBox) totBox.parentNode.removeChild(totBox);   // sin el recuadro "Total ponderado" en Total / API / HTML
      box.innerHTML = perPills(P.opts) + '<div class="okrp-st ohk-apst">' + (grid ? grid.outerHTML : '') + (note ? note.outerHTML : '') + '</div>';
      box.classList.toggle('ohk-noyoy', yoyHide);
      decorateYoy(box);
      Array.prototype.forEach.call(box.querySelectorAll('[data-per]'), function (btn) {
        btn.onclick = function () { perUser = true; W._okrpPer = btn.dataset.per; drawB2B(w, res); };
      });
    });
  }

  // ── Global B2B: KRs API Globales ───────────────────────────────────────────
  function drawGlobal(w, res) {
    var b = body(w), okr = h2(res);
    var d = okr && okr[typeof W._okrGlobKey_ === 'function' ? W._okrGlobKey_(okr) : 'globales_nuevos'];
    if (!d) { b.innerHTML = '<p class="ohk-msg err">No se pudieron leer los KRs API Globales' + (res && res.error ? ': ' + esc(res.error) : '') + '.</p>'; return; }
    b.innerHTML = '<div class="ohk-sheet"><div class="ohk-chip">KRs API Globales</div><div class="okr-table-wrap">' + tableHtml(d, { quarters: false }) + '</div>' +
      '<p class="ohk-note">Objetivo «Become a Global Bedbank». Solo PoS Global. Mes cerrado = cierre; mes en curso = Run Rate / a la fecha, según el KR. ' +
      'Cumplimiento = actual vs target (tope 130%; debajo de 70% suma 0 en el total).</p></div>';
  }

  // ── Arranque: la página entera es la vista de KRs ──────────────────────────
  function start() {
    var v = new URLSearchParams(location.search).get('view') || '';
    open(/^(b2b2c|b2b|global)$/.test(v) ? v : 'home');
  }
  document.addEventListener('DOMContentLoaded', function () {
    W.addEventListener('resize', function () { if (panel && panel.style.display !== 'none') place(); });
    start();
  });
})();
