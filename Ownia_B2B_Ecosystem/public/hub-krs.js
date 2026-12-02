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
  var W = window;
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
    '.ohn-seg button.ohk-btn{margin-left:4px}',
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
    // Portada: réplica de la slide de dirección (512 x 287 de diseño; medidas en % y cqw para que escale con el ancho)
    '#ohk .ohk-slide{position:relative;container-type:inline-size;width:min(100%,1280px);aspect-ratio:512/287;margin:0 auto;border-radius:1.6cqw;overflow:hidden;',
    '  background:linear-gradient(165deg,#2a0a8f 0%,#4b14d6 45%,#6a36ee 100%);color:#fff;font-family:Poppins,-apple-system,"Segoe UI",sans-serif}',
    '#ohk .ohk-slide>*{position:absolute}',
    '#ohk .ohk-ban{left:1.2%;top:7%;width:97.6%;height:13%;border:.25cqw solid rgba(255,255,255,.75);border-radius:2.2cqw;background:rgba(30,6,110,.55);display:flex;align-items:center;justify-content:space-between;padding:0 2.4%}',
    '#ohk .ohk-ban i{font-size:1.75cqw;font-weight:700;line-height:1.2;max-width:34%;text-align:center;margin-left:3%}',
    '#ohk .ohk-ban span{font-size:1.4cqw;font-weight:700;line-height:1.25;max-width:42%;text-align:right}',
    '#ohk .ohk-panel{left:.4%;top:28.5%;width:99.2%;height:70.5%;border:.3cqw solid #a98bf7;border-radius:1.4cqw 1.4cqw 0 0;background:#7b4ced}',
    '#ohk .ohk-tab1,#ohk .ohk-tab2{top:23.2%;height:5.8%;display:flex;align-items:center;justify-content:center;font-size:1.55cqw;font-weight:800;border-radius:1cqw 1cqw 0 0;letter-spacing:.02em}',
    '#ohk .ohk-tab1{left:27%;width:18%;background:#f1ecff;color:#3d00d1}',
    '#ohk .ohk-tab2{left:72.3%;width:25.5%;background:#c9b8fb;color:#2a0a8f}',
    '#ohk .ohk-lbl{font-size:1.45cqw;font-weight:800;white-space:nowrap}',
    '#ohk .ohk-fly{left:2.7%;top:33.8%;width:23.5%;height:auto;aspect-ratio:668/670;border-radius:.6cqw;border:.2cqw solid #a98bf7}',
    '#ohk .ohk-cards{left:27.5%;top:35.5%;width:52.5%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.7cqw;align-items:stretch}',
    '#ohk .ohk-card{border:none;text-align:center;cursor:pointer;border-radius:1cqw;padding:1.1cqw .8cqw 1.2cqw;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:.35cqw;',
    '  font-family:inherit;color:#2b1a60;box-shadow:0 .4cqw 1cqw rgba(18,10,70,.35);transition:transform .12s,box-shadow .12s;position:relative}',
    '#ohk .ohk-card:hover{transform:translateY(-.4cqw);box-shadow:0 .7cqw 1.4cqw rgba(18,10,70,.45)}',
    '#ohk .ohk-card:focus-visible{outline:.3cqw solid #fff;outline-offset:.2cqw}',
    '#ohk .ohk-card.red{background:#e06b6a}#ohk .ohk-card.yellow{background:#fdd661}',
    '#ohk .ohk-card b{font-size:1.45cqw;line-height:1.2;font-weight:800}',
    '#ohk .ohk-card .d1{font-size:1.25cqw;font-weight:700;line-height:1.2}',
    '#ohk .ohk-card .d2{font-size:1.15cqw;font-weight:500;line-height:1.25;opacity:.85}',
    '#ohk .ohk-card img{position:absolute;right:-.8cqw;top:-1.6cqw;width:3.4cqw;height:3.4cqw;object-fit:contain}',
    '#ohk .ohk-btns{left:80.6%;width:18.2%;display:flex;flex-direction:column;gap:2.6cqw;top:41.8%}',
    '#ohk .ohk-pbtn{position:relative;background:#4a1fb8;color:#fff;border:.2cqw solid #8d6cf2;border-radius:1cqw;padding:.8cqw 4cqw .8cqw 1.1cqw;font-weight:700;font-size:1.15cqw;line-height:1.25;font-family:Poppins,-apple-system,"Segoe UI",sans-serif;text-align:left;min-height:5.6cqw;display:flex;align-items:center;box-shadow:0 .3cqw .8cqw rgba(18,10,70,.35)}',
    '#ohk .ohk-pbtn img{position:absolute;right:.5cqw;top:50%;transform:translateY(-50%);width:3.6cqw;height:3.6cqw;object-fit:contain}',
    '#ohk .ohk-pg{right:1.4%;bottom:.6%;font-size:1.1cqw;font-weight:700;opacity:.85}',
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
      if (view !== 'home') go('home'); else close();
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
  function go(v) { view = v; panel.scrollTop = 0; render(); }

  function orgSwitch() {
    return '<span class="ohk-sw-l">Organic</span><span class="ohk-sw" role="group" aria-label="Organic">' +
      '<button type="button" data-org="no" class="' + (organicOn() ? '' : 'on') + '">Nominal</button>' +
      '<button type="button" data-org="si" class="' + (organicOn() ? 'on' : '') + '">Organic</button></span>';
  }
  function topBar(title, withOrg) {
    return '<div class="ohk-top">' + (view !== 'home' ? '<button type="button" class="ohk-back">← KRs</button>' : '') +
      '<h2>' + esc(title) + '</h2>' + (withOrg ? orgSwitch() : '') + '</div>';
  }

  function render() {
    if (!panel) return;
    var w = wrap();
    if (view === 'home') return renderHome(w);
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
  // Réplica de la slide de dirección; solo cambian los títulos de las tres tarjetas. Los textos chicos salen de la imagen
  // original (baja resolución) y no se calculan.
  var HOME_CARDS = [
    { k: 'b2b2c',  cls: 'red',    t: 'Grow B2B2C 40% with 2.6% OC', d1: 'Win, Expand & Grow Strategic Partners.', d2: 'NR Growth +57%, 2.8% OC' },
    { k: 'b2b',    cls: 'yellow', t: 'Grow B2B 45% with 2.9% OC',   d1: '',                                      d2: 'NR Growth +53%, 2.6% OC' },
    { k: 'global', cls: 'yellow', t: 'Global B2B',                  d1: '',                                      d2: 'NR Growth 60%, 3.4% OC', icon: 'rocket' },
  ];
  function renderHome(w) {
    var IM = W.OWNIA_KRS_IMG || {};
    var cards = HOME_CARDS.map(function (c) {
      return '<button type="button" class="ohk-card ' + c.cls + '" data-k="' + c.k + '" title="Ver los KRs de ' + esc(c.t) + '"><b>' + esc(c.t) + '</b>' +
        (c.d1 ? '<span class="d1">' + esc(c.d1) + '</span>' : '') + '<span class="d2">' + esc(c.d2) + '</span>' +
        (c.icon && IM[c.icon] ? '<img alt="" src="' + IM[c.icon] + '">' : '') + '</button>';
    }).join('');
    w.innerHTML = '<div class="ohk-slide">' +
      '<div class="ohk-ban"><i>“Empowering every business to distribute travel”</i><span>Unlock $123 millions in revenues, and $36 millions Operating Contribution in H2 ’27.</span></div>' +
      '<div class="ohk-tab1">DEVELOP SCALE</div><div class="ohk-tab2">BUILD AGENTIC ASSETS</div>' +
      '<div class="ohk-panel"></div>' +
      '<div class="ohk-lbl" style="left:2.9%;top:30.6%">B2B &amp; B2B2C Flywheel</div>' +
      (IM.fly ? '<img class="ohk-fly" alt="B2B &amp; B2B2C Flywheel" src="' + IM.fly + '">' : '') +
      '<div class="ohk-lbl" style="left:42%;top:30.6%;transform:translateX(-50%)">H2 Main BU initiatives to Drive Scale</div>' +
      '<div class="ohk-cards">' + cards + '</div>' +
      '<div class="ohk-btns"><div class="ohk-pbtn">Booking Engine for hotels' + (IM.bot1 ? '<img alt="" src="' + IM.bot1 + '">' : '') + '</div>' +
      '<div class="ohk-pbtn">24/7 Copilot for Travel Agencies' + (IM.bot2 ? '<img alt="" src="' + IM.bot2 + '">' : '') + '</div></div>' +
      '<div class="ohk-pg">3</div></div>';
    Array.prototype.forEach.call(w.querySelectorAll('.ohk-card'), function (b) { b.onclick = function () { go(b.dataset.k); }; });
  }

  // ── Grow B2B2C: Status KRs H2 con detalle por país ─────────────────────────
  function drawB2B2C(w, res) {
    var b = body(w);
    if (!res || !res.success) { b.innerHTML = '<p class="ohk-msg err">No se pudo armar el detalle: ' + esc((res && res.error) || 'error desconocido') + '</p>'; return; }
    // Las funciones de dibujo del Hub leen estas variables globales (iguales a las del "Ver detalle por país").
    W._okrpLob = 'b2b2c';
    W._okrpCh = 'total';
    var tot = W._okrpBlock_(res.total);
    if (!tot) { b.innerHTML = '<p class="ohk-msg">No hay KRs de B2B2C para mostrar.</p>'; return; }
    var byName = {}, rows = [], conPais = {};
    (res.groups || []).forEach(function (g) { byName[g.name] = g; });
    (W.OKRP_GRUPOS_OLD || []).forEach(function (n) {
      var g = byName[n], d = g && W._okrpBlock_(g.okr);
      if (!d || !d.krs || !d.krs.length) return;
      d.krs.forEach(function (k) { conPais[k.label] = true; });
      rows.push({ name: n === 'RG' ? 'RG (COI Brasil)' : n, flags: g.flags, d: d });
    });
    var soloTot = tot.krs.filter(function (k) { return !conPais[k.label]; }).map(function (k) { return k.label; });
    var opts = W._okrpPerOpts_(tot);
    if (!opts.some(function (o) { return o[0] === W._okrpPer; })) W._okrpPer = 'h2';
    var per = '<div class="okrp-slide-tools"><span class="ohk-sw-l" style="margin-right:6px">Período de Actual / Target / Cumpl.</span>' +
      '<span class="ohk-sw">' + opts.map(function (o) { return '<button type="button" data-per="' + o[0] + '" class="' + (o[0] === W._okrpPer ? 'on' : '') + '">' + esc(o[1]) + '</button>'; }).join('') + '</span></div>';
    b.innerHTML = per + '<div class="ohk-sheet">' + W._okrpStatus_(tot, rows, soloTot, 'B2B2C', res.organic) + '</div>';
    Array.prototype.forEach.call(b.querySelectorAll('[data-per]'), function (btn) {
      btn.onclick = function () { W._okrpPer = btn.dataset.per; drawB2B2C(w, res); };
    });
  }

  // ── Grow B2B: OKRs H2 · B2B Run Rate (Total / API / HTML) ──────────────────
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
      (organicOn() ? 'Organic a TC Budget.' : 'USD nominal.') + ' Cumplimiento = actual vs target (tope 130%; debajo de 70% suma 0 en el total).</p></div>';
    Array.prototype.forEach.call(b.querySelectorAll('[data-ch]'), function (btn) {
      btn.onclick = function () { b2bCh = btn.dataset.ch; drawB2B(w, res); };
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

  // ── Botón en la barra de negocios ──────────────────────────────────────────
  function mount() {
    var seg = document.querySelector('#ownia-hubnav .ohn-seg');
    if (!seg) return false;
    if (seg.querySelector('.ohk-btn')) return true;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ohk-btn';
    btn.dataset.lob = 'krs';
    btn.textContent = 'KRs';
    btn.title = 'KRs de H2: B2B2C, B2B y Global B2B';
    btn.setAttribute('aria-pressed', 'false');
    btn.onclick = function () { if (panel && panel.style.display !== 'none') close(); else open('home'); };
    seg.appendChild(btn);
    // Cualquier otro botón de la barra (negocio, pestañas) cierra la vista.
    var nav = document.getElementById('ownia-hubnav');
    nav.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest && ev.target.closest('button,a');
      if (t && !t.classList.contains('ohk-btn') && panel && panel.style.display !== 'none') close();
    }, true);
    var sp = new URLSearchParams(location.search), q = sp.get('krs') || (sp.get('view') === 'krs' ? '1' : '');   // ?view=krs: el chip del Home
    if (q) open(q === '1' ? 'home' : /^(b2b2c|b2b|global)$/.test(q) ? q : 'home');
    return true;
  }
  document.addEventListener('DOMContentLoaded', function () {
    var orig = W.switchLob;
    if (typeof orig === 'function' && !orig._ohk) {
      W.switchLob = function () { close(); return orig.apply(this, arguments); };
      W.switchLob._ohk = true;
    }
    W.addEventListener('resize', function () { if (panel && panel.style.display !== 'none') place(); });
  });
  if (!mount()) {
    var mo = new MutationObserver(function () { if (mount()) mo.disconnect(); });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
