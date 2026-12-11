/* Layout del P&L Accounting en Ownia. Lo inyecta server/index.js solo en ese módulo (`layout` en
 * server/modules.js). El HTML de Apps Script no se toca: el equipo sigue publicando el módulo con
 * /clasp-push, y lo que vive acá no viaja a GAS.
 *
 * Escenario "Forecast - Bridge to budget" (2026-10-26): botón "vs Forecast BTB" en el selector de
 * comparación de la vista EPM, al lado de "vs Last RR". El cálculo lo hace el servidor con el goal
 * 'forecastbtb' (server/gas-extras/pnl-accounting-fbtb.js).
 * APAGADO 2026-11-25 (Diego): con el consolidador Forecast y Bridge to budget son el mismo FC1, queda solo "vs Forecast".
 * Para volver a mostrarlo (p. ej. si llega un "Forecast ex. boost" y hay que distinguirlos): FBTB_BOTON = true.
 */
(function () {
  'use strict';
  var FBTB_BOTON = false;
  if (!FBTB_BOTON) return;

  var GOAL = 'forecastbtb';
  var LABEL = 'Forecast - Bridge to budget';

  // (Organic YES por default vive en el propio dashboard.html desde 2026-10-26: GAS y Ownia.)

  document.addEventListener('DOMContentLoaded', function () {
    var after = document.getElementById('btn-egoal-lastrunrate');
    if (!after || typeof window.setEpmGoalSource !== 'function' || typeof window._epmGoalLabel !== 'function') {
      console.warn('[pnl-accounting-layout] no se encontró el selector de comparación: sin Forecast BTB');
      return;
    }
    var btn = document.createElement('button');
    btn.id = 'btn-egoal-' + GOAL;
    btn.className = 'prd-btn';
    btn.type = 'button';
    btn.textContent = 'vs Forecast BTB';
    btn.title = LABEL;
    btn.addEventListener('click', function () { window.setEpmGoalSource(GOAL); });
    after.parentNode.insertBefore(btn, after.nextSibling);

    var origSet = window.setEpmGoalSource;
    window.setEpmGoalSource = function (src) {
      btn.classList.toggle('prd-active', src === GOAL);
      return origSet.apply(this, arguments);
    };
    var origLabel = window._epmGoalLabel;
    window._epmGoalLabel = function () {
      return window._epmGoalSource === GOAL ? LABEL : origLabel.apply(this, arguments);
    };
    // Organic: como el Forecast, todo a TC Budget (ORGANIC_TARGETS_ del servidor).
    if (window.ORG_GOALS_) window.ORG_GOALS_[GOAL] = 'Budget';
  });
})();


/* P&L Accounting simplificado (2026-10-30, Diego): en Ownia el P&L carga rápido, así que en vez de muchas tablas hay
 * una por sección y se elige con filtros.
 *  - Secciones (arriba): B2B + B2B2C · B2B · B2B2C · API · HTML (Countries YoY sale). Todas usan la vista consolidada
 *    del dashboard (gráficos de evolución + tabla Baseline vs Goal); la sección fija lobGroup / canal en
 *    getContableFilters (API = canal MAY, HTML = canal MIN). El Bridge de OC queda solo en B2B + B2B2C (se arma con el
 *    consolidado). Fuera: los bloques repetidos por LoB / país / producto.
 *  - Filtros: la fila País y Producto (en todas las secciones desde 2026-11-23: B2B2C también viene por producto).
 *  - "Columnas": Mes / Quarter / Half / Año (columnas por período; desde 2026-12-07 absorbe el toggle Mes / Quarter / Half, que queda
 *    oculto) o País / Producto / LoB / LoB canal: cada columna es el total del período elegido (desplegable Período; sin marcar = el FY),
 *    solo los países / productos filtrados. Dónde va cada control: bloque "Orden de los controles", al final.
 *    País sale de by_country (ya viene en la respuesta); producto, de getEPMBreakdown
 *    (server/gas-extras/pnl-accounting-byprod.js, cacheado). Las tablas usan buildBGScenHead / buildBGQHead / fillBGBody.
 * Se recuerdan en el navegador (pa-sec, pa-cols); ?sec=api y ?cols=pais|prod en la URL abren directo así.
 */
(function () {
  'use strict';
  var W = window;
  var SECS = [
    // Orden pedido 2026-11-23: B2B + B2B2C, B2B2C, B2B, HTML, API
    { k: 'combined', lbl: 'B2B + B2B2C', lob: null, canal: [] },
    { k: 'b2b2c', lbl: 'B2B2C', lob: 'b2b2c', canal: [] },
    { k: 'b2b', lbl: 'B2B', lob: 'b2b', canal: [] },
    { k: 'html', lbl: 'HTML', lob: 'b2b', canal: ['min'], title: 'B2B MIN (HTML)' },
    { k: 'api', lbl: 'API', lob: 'b2b', canal: ['may'], title: 'B2B MAY (API)' },
  ];
  function ls(k, ok) { try { var v = localStorage.getItem(k); return ok.indexOf(v) >= 0 ? v : null; } catch (e) { return null; } }
  function save(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin storage */ } }
  function q(name, ok) { var m = new RegExp('[?&]' + name + '=([a-z0-9]+)(&|$)').exec(location.search); return m && ok.indexOf(m[1]) >= 0 ? m[1] : null; }
  // Columnas LoB / LoB canal (2026-11-23): solo en B2B + B2B2C; en las otras secciones esas columnas valen como Período
  var SEC_KEYS = SECS.map(function (s) { return s.k; }), COL_KEYS = ['periodo', 'pais', 'prod', 'lob', 'lobcanal'], COL_LOB = ['lob', 'lobcanal'];
  var qView = /[?&]view=contable-(combined|b2b2c|b2b)(&|$)/.exec(location.search);   // accesos directos del menú / P&L Dashboard
  var sec = q('sec', SEC_KEYS) || (qView && qView[1]) || ls('pa-sec', SEC_KEYS) || 'combined';
  var cols = q('cols', COL_KEYS) || ls('pa-cols', COL_KEYS) || 'periodo';
  var year = false, cache = {}, busy = {}, refill = true;
  var MODE_LBL = { m: 'Mes', q: 'Quarter', h: 'Semestre' };
  var EXPLICIT = ['brasil', 'mexico', 'argentina', 'colombia', 'chile', 'peru', 'ecuador', 'rg'];

  function S() { for (var i = 0; i < SECS.length; i++) if (SECS[i].k === sec) return SECS[i]; return SECS[0]; }
  function hasProd() { return true; }
  // LoB solo en B2B + B2B2C; LoB canal también en B2B (2026-12-07: ahí abre HTML y API). B2B2C y el consolidado también abren por producto (2026-11-23)
  function colOk(k) { return k === 'lob' ? sec === 'combined' : k === 'lobcanal' ? (sec === 'combined' || sec === 'b2b') : true; }
  function colsEff() { return colOk(cols) ? cols : 'periodo'; }
  // Nombres de las columnas por LoB y canal: como las secciones (equipos API / HTML desde 2026-12)
  var LOB_LBL = { 'B2B-MIN': 'HTML (MIN)', 'B2B-MAY': 'API (MAY)' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function cap(s) { return String(s).replace(/(^|\s)\S/g, function (c) { return c.toUpperCase(); }); }
  function btn(id, txt, title, cls) {
    var b = document.createElement('button');
    b.id = id; b.className = cls || 'prd-btn'; b.type = 'button'; b.textContent = txt;
    if (title) b.title = title;
    return b;
  }
  function fy() { return W.FY_TAG || ''; }

  // ── Período ──
  function months() {
    var M = W.ALL_MONTHS_ORD_BG || [];
    var sel = (!year && W._bgPeriodSel && W._bgPeriodSel.length) ? W._bgPeriodSel : null;
    if (!sel) return M.slice();
    if (W._bgPeriodMode === 'm') return M.filter(function (m) { return sel.indexOf(m) >= 0; });
    var span = W._bgPeriodMode === 'h' ? { H1: [0, 6], H2: [6, 12] } : { Q1: [0, 3], Q2: [3, 6], Q3: [6, 9], Q4: [9, 12] };
    var pick = {};
    sel.forEach(function (p) { var r = span[String(p).split(' ')[0]]; if (r) M.slice(r[0], r[1]).forEach(function (m) { pick[m] = 1; }); });
    return M.filter(function (m) { return pick[m]; });
  }
  function periodLabel(ms) {
    if (ms.length === (W.ALL_MONTHS_ORD_BG || []).length) return fy();
    if (ms.length === 1) return ms[0];
    return ms[0] + ' a ' + ms[ms.length - 1] + ' · ' + fy();
  }
  function setTitle(txt) { var t = document.getElementById('bg-period-title'); if (t) t.textContent = (S().title || S().lbl) + ' · ' + txt; }
  function periodTitle() { return year ? 'Agrupado por Año · ' + fy() : 'Agrupado por ' + (MODE_LBL[W._bgPeriodMode] || 'Quarter') + ' · ' + fy(); }

  // ── Columnas por entidad (país / producto) ──
  function synth(ents, ms) {
    var out = { baseline: { rr: {}, ct: {} }, goal: { rr: {}, ct: {} } };
    ents.forEach(function (e) {
      ['baseline', 'goal'].forEach(function (sc) {
        [['rr', 'rr_monthly'], ['ct', 'ct_monthly']].forEach(function (p) {
          var mm = ((e.g || {})[sc] || {})[p[1]] || {};
          Object.keys(mm).forEach(function (k) {
            var s = 0;
            ms.forEach(function (m) { s += (mm[k] && mm[k][m]) || 0; });
            (out[sc][p[0]][k] || (out[sc][p[0]][k] = {}))[e.key] = s;
          });
        });
      });
    });
    return out;
  }
  function hasData(g) {
    return ['baseline', 'goal'].some(function (sc) {
      var m = ((g || {})[sc] || {}).ct_monthly || {};
      return Object.keys(m).some(function (k) { return Object.keys(m[k] || {}).some(function (x) { return Math.abs(m[k][x] || 0) > 0.5; }); });
    });
  }
  // País de la columna (grupo del dashboard: "Peru + Ecuador", "Other Countries") contra el filtro de países
  function paisMatch(label, sel) {
    if (!sel.length) return true;
    var l = label.toLowerCase();
    if (l === 'other countries') return sel.some(function (p) { return EXPLICIT.indexOf(p) < 0; });
    return l.split(' + ').some(function (p) { return sel.indexOf(p) >= 0; });
  }
  function breakdown(f, dim) {
    var k = dim + '|' + JSON.stringify(f);
    if (cache[k]) return cache[k];
    if (!busy[k]) {
      busy[k] = true;
      W.google.script.run
        .withSuccessHandler(function (r) { cache[k] = r || { available: false }; delete busy[k]; if (cols !== 'periodo') W._refreshBGViews_(); })
        .withFailureHandler(function (e) { cache[k] = { available: false, error: (e && e.message) || String(e) }; delete busy[k]; if (cols !== 'periodo') W._refreshBGViews_(); })
        .getEPMBreakdown(f, dim);
    }
    return null;
  }
  function renderMain(d) {
    var ms = months(), per = periodLabel(ms), head = document.getElementById('bg-scenario-head'), qh = document.getElementById('bg-quarters-head'), body = document.getElementById('bg-body');
    function msg(html) { head.innerHTML = ''; qh.innerHTML = ''; body.innerHTML = '<tr><td style="padding:22px 16px;color:var(--muted);font-size:13px;text-align:left">' + html + '</td></tr>'; }
    function draw(ents) {
      var keys = ents.map(function (e) { return e.key; }), n = keys.length, s = synth(ents, ms);
      W._bgPeriodTotalMembers = null;
      head.innerHTML = W.buildBGScenHead(n);
      qh.innerHTML = W.buildBGQHead(keys, n);
      body.innerHTML = '';
      W.fillBGBody(body, keys, s.baseline, s.goal, 'bg-table');
    }
    var f = W.getContableFilters(), selPais = (f.pais || []).map(function (p) { return String(p).toLowerCase(); });
    document.getElementById('bg-period-label').textContent = 'Baseline (' + W._epmBaselineLabel() + ')  |  Goal: ' + W._epmGoalLabel();
    if (COL_LOB.indexOf(colsEff()) >= 0) {
      var byLob = colsEff() === 'lob';
      setTitle('Abierto por ' + (byLob ? 'LoB' : sec === 'b2b' ? 'canal' : 'LoB y canal') + ' · ' + per);
      var rl = breakdown(f, colsEff());
      if (!rl) return msg('Calculando el P&amp;L por ' + (byLob ? 'LoB' : 'LoB y canal') + '…');
      // Un error no queda en el cache: Reintentar (o volver a elegir la vista) lo pide de nuevo (2026-11-26)
      if (rl.error) { delete cache[colsEff() + '|' + JSON.stringify(f)]; return msg('No se pudo calcular por LoB: ' + esc(rl.error) + ' · <a href="#" onclick="window._refreshBGViews_();return false">Reintentar</a>'); }
      if (!rl.available) return msg('Sin apertura por LoB para esta selección.');
      // En B2B el servidor ya no manda B2B2C (lobGroup); el filtro queda por si responde una versión anterior
      var le = (rl.items || []).filter(function (it) { return hasData(it.data) && !(sec === 'b2b' && it.label === 'B2B2C'); })
        .map(function (it) { return { key: LOB_LBL[it.label] || it.label, g: it.data }; });
      le.push({ key: 'Total', g: d.total });
      return draw(le);
    }
    if (colsEff() === 'pais') {
      setTitle('Abierto por País · ' + per);
      var bc = d.by_country || {}, ents = [];
      Object.keys(bc).forEach(function (k) { if (k !== 'Total' && hasData(bc[k]) && paisMatch(k, selPais)) ents.push({ key: k, g: bc[k] }); });
      ents.push({ key: 'Total', g: d.total });
      return draw(ents);
    }
    setTitle('Abierto por Producto · ' + per);
    var r = breakdown(f, 'prod');
    if (!r) return msg('Calculando el P&amp;L por producto…');
    if (r.error) { delete cache['prod|' + JSON.stringify(f)]; return msg('No se pudo calcular por producto: ' + esc(r.error) + ' · <a href="#" onclick="window._refreshBGViews_();return false">Reintentar</a>'); }
    if (!r.available) return msg('Sin apertura por producto para esta selección.');
    var selProd = (f.producto || []).map(function (p) { return String(p).toLowerCase(); });
    var pe = (r.items || []).filter(function (it) { return hasData(it.data) && (!selProd.length || selProd.indexOf(String(it.label).toLowerCase()) >= 0); })
      .map(function (it) { return { key: cap(it.label), g: it.data }; });
    pe.push({ key: 'Total', g: d.total });
    draw(pe);
  }

  // ── Bridge de OC de la sección (fuera de B2B + B2B2C, que tiene el suyo): mismo gráfico del dashboard
  // (appendLobWaterfall_), con las palancas de negocio abiertas por país (by_country de la respuesta) ──
  function sectionBridge(d) {
    var box = document.getElementById('ow-wf');
    if (!box) {
      var card = document.getElementById('cont-pnl-card');
      if (!card) return;
      box = document.createElement('div');
      box.id = 'ow-wf';
      box.style.marginTop = '24px';
      card.parentNode.insertBefore(box, card.nextSibling);
    }
    box.innerHTML = '';
    if (sec === 'combined' || !d || !d.total || typeof W.appendLobWaterfall_ !== 'function') { box.style.display = 'none'; return; }
    box.style.display = '';
    var bc = d.by_country || {};
    var splits = Object.keys(bc).filter(function (k) { return k !== 'Total' && hasData(bc[k]); }).map(function (k) { return { label: k, data: bc[k] }; });
    W.appendLobWaterfall_(box, 'Sección ' + (S().title || S().lbl), d.total, splits);
  }

  // Botones de "Columnas" (2026-12-07): Mes / Quarter / Half / Año (= columnas por período, con esa unidad) y País / Producto / LoB /
  // LoB canal. LoB / LoB canal solo se ven en B2B + B2B2C; el activo es el que aplica en la sección.
  var TIME_KEYS = ['m', 'q', 'h', 'y'], ENT_KEYS = ['pais', 'prod', 'lob', 'lobcanal'];
  function colButtons() {
    var ce = colsEff();
    TIME_KEYS.forEach(function (k) {
      var b = document.getElementById('btn-cols-' + k);
      if (b) b.classList.toggle('prd-active', ce === 'periodo' && (year ? k === 'y' : k === W._bgPeriodMode));
    });
    ENT_KEYS.forEach(function (k) {
      var b = document.getElementById('btn-cols-' + k);
      if (!b) return;
      b.style.display = colOk(k) ? '' : 'none';
      b.classList.toggle('prd-active', k === ce);
    });
  }
  // El desplegable Período (más abajo, barra de filtros) cambia sus opciones según las columnas: avisa con este evento
  function colsChanged() { try { document.dispatchEvent(new CustomEvent('pa-cols')); } catch (e) { /* navegador viejo */ } }
  W._paColsEff_ = function () { return colsEff(); };

  // ── Secciones: estado de la página según la sección ──
  function layoutSection() {
    colButtons();
    // País / Producto viven en la barra de controles (ver más abajo): el bloque original de filtros no se muestra
    var fr = document.getElementById('cont-filters-row'), fgP = document.getElementById('pa-f-prod');
    if (fr) fr.style.display = 'none';
    if (fgP) { fgP.style.display = hasProd() ? 'inline-flex' : 'none'; if (fgP._sep) fgP._sep.style.display = fgP.style.display; }
    var wf = document.getElementById('cont-waterfall-section');
    if (wf) wf.style.display = sec === 'combined' ? '' : 'none';
    var disc = document.getElementById('cont-disclaimer');
    if (disc) disc.style.display = S().lob === 'b2b2c' ? 'none' : '';
    SECS.forEach(function (s) { var b = document.getElementById('pa-sec-' + s.k); if (b) b.classList.toggle('cont-stab-active', s.k === sec); });
  }
  function goSection(k) {
    sec = k;
    save('pa-sec', k);
    refill = true;
    ['ms-cont-pais', 'ms-cont-producto'].forEach(function (id) {
      var w = document.getElementById(id);
      if (w) w.querySelectorAll('.ms-option input').forEach(function (c) { c.checked = false; });
      if (typeof W.updateMsLabel === 'function') W.updateMsLabel(id);
    });
    if (W._bgContableView !== 'combined') W.setContableView('combined');
    else { layoutSection(); W.debouncedFetchBG(); }
  }

  var css = document.createElement('style');
  css.textContent = '#bg-country-blocks,#cont-b2b-nav,#cont-b2b2c-nav,#cont-b2b-detail,#cont-b2b2c-detail{display:none!important}#fg-cont-lob,#cont-filters-row .fg:has(#ms-cont-canal){display:none!important}' +
    '#header-subtabs > .header-tab:not(.pa-sec){display:none!important}' +
    // Header (2026-12-07): el título va a la izquierda, al lado de la marca. Con space-between quedaba en el medio y en 1920px las
    // pestañas centradas (en absoluto) lo tapaban. Hasta 1620px se oculta el "- Actuals & Projections Review" para que entren en una
    // fila; hasta 1400px las pestañas pasan a una segunda fila del header, centradas (el panel de controles ya no queda fijo: bloque final).
    'header > .om-wm + div{margin-right:auto;margin-left:16px}' +
    '@media (max-width:1620px){header .logo > span{display:none}#header-subtabs .header-tab{padding-left:14px;padding-right:14px}}' +
    // (el ::after de ancho 100% fuerza el salto de fila sin estirar el fondo de las pestañas)
    '@media (max-width:1400px){header{flex-wrap:wrap;row-gap:0;height:auto!important;padding-top:10px!important;padding-bottom:10px!important}' +
    'header > div:last-child{order:2}header::after{content:"";order:2;flex-basis:100%;height:0}' +
    '#header-subtabs{position:static!important;transform:none!important;order:3;margin:8px auto 0}}' +
    // Etiquetas de los controles, todas iguales (barra fija y header de la tabla)
    '.pa-lbl,.pa-f > .pa-lbl{font-size:10px;font-weight:700;color:var(--muted2,#8a8fa3);text-transform:uppercase;letter-spacing:.08em;white-space:nowrap}' +
    // País / Producto como desplegables con forma de pill en la barra de controles
    '.pa-f{display:inline-flex;align-items:center;gap:8px}' +
    '.pa-f .ms-btn{border-radius:999px;padding:6px 14px;font-size:11.5px;font-weight:600;min-width:0;background:#fff;color:#3a4048;' +
    'border:1px solid #e3def3;box-shadow:none;gap:8px}.pa-f .ms-btn:hover,.pa-f .ms-wrap.open .ms-btn{border-color:#7C3AED;color:#5b21b6}' +
    '.pa-f .ms-panel{z-index:60;min-width:200px}';
  (document.head || document.documentElement).appendChild(css);

  // #bg-country-blocks queda oculto (arriba): no se dibuja. Al abrir, renderCountryPnlBlocks armaba ahí 18 gráficos y ~4.000
  // celdas invisibles, y otra vez al llegar getEPMB2BCountryDetail (2026-10-30, medido con Chrome headless). Se conserva lo que
  // hace con las instancias viejas (destroy) por si alguna quedó de antes.
  document.addEventListener('DOMContentLoaded', function () {
    if (typeof W.renderCountryPnlBlocks !== 'function') return;
    W.renderCountryPnlBlocks = function () {
      (W._contLobCharts || []).forEach(function (c) { try { c.destroy(); } catch (e) {} });
      W._contLobCharts = [];
      var box = document.getElementById('bg-country-blocks');
      if (box) box.textContent = '';
    };
  });

  document.addEventListener('DOMContentLoaded', function () {
    var hBtn = document.getElementById('btn-period-h');
    var needed = ['setBGPeriod', 'getActivePeriods_', 'renderBaselineGoalTable', 'fillBGBody', 'buildBGScenHead', 'buildBGQHead', 'getContableFilters',
      '_refreshBGViews_', 'setContableView', 'debouncedFetchBG', 'fillMs'];
    if (!hBtn || needed.some(function (f) { return typeof W[f] !== 'function'; })) {
      console.warn('[pnl-accounting-layout] sin secciones / columnas: falta alguna función del dashboard');
      return;
    }
    // Secciones arriba (reemplazan B2B + B2B2C / B2B / B2B2C / Countries YoY)
    var tabs = document.getElementById('header-subtabs');
    if (tabs) SECS.forEach(function (s) {
      var b = btn('pa-sec-' + s.k, s.lbl, s.title || s.lbl, 'header-tab pa-sec');
      b.addEventListener('click', function () { goSection(s.k); });
      tabs.appendChild(b);
    });
    var origFilters = W.getContableFilters;
    W.getContableFilters = function () {
      var f = origFilters.apply(this, arguments), s = S();
      f.lobGroup = s.lob;
      f.canal = s.canal.slice();
      if (!hasProd()) f.producto = [];
      return f;
    };
    var origView = W.setContableView;
    W.setContableView = function (view) {
      // Accesos directos (?view=contable-b2b / contable-b2b2c, redirección desde el P&L Dashboard): eligen la sección
      if ((view === 'b2b' || view === 'b2b2c') && sec !== view) { sec = view; save('pa-sec', sec); refill = true; }
      var r = origView.call(this, 'combined');   // todas las secciones usan la vista consolidada
      layoutSection();
      return r;
    };
    // Al cambiar de sección, las opciones de País / Producto son las de esa sección (vienen en la respuesta)
    var origRender = W.renderBaselineGoalTable;
    W.renderBaselineGoalTable = function (d) {
      if (refill && d && d.filters) {
        refill = false;
        W.fillMs('ms-cont-pais', d.filters.pais || []);
        W.fillMs('ms-cont-producto', hasProd() ? (d.filters.produto || []) : []);
      }
      layoutSection();
      try { sectionBridge(d); } catch (e) { console.warn('[pnl-accounting-layout] bridge:', e); }
      if (colsEff() === 'periodo' || W._activeLob !== 'contable-epm' || !d) {
        var r = origRender.apply(this, arguments);
        if (colsEff() === 'periodo') setTitle(periodTitle());
        return r;
      }
      try { return renderMain(d); } catch (e) { console.warn('[pnl-accounting-layout] columnas:', e); return origRender.apply(this, arguments); }
    };

    // Período "Año": una sola columna con el FY (internamente sigue en modo Quarter: la columna es "Total FYxx")
    var yBtn = btn('btn-period-y', 'Año', 'Una sola columna con el año fiscal completo');
    hBtn.parentNode.insertBefore(yBtn, hBtn.nextSibling);
    yBtn.addEventListener('click', function () { W.setBGPeriod('y'); });
    var chips = document.getElementById('bg-period-chips');
    var origSet = W.setBGPeriod;
    W.setBGPeriod = function (mode) {
      year = mode === 'y';
      if (chips) chips.style.visibility = year ? 'hidden' : '';   // con Año no hay chips que elegir
      var r = origSet.call(this, year ? 'q' : mode);
      yBtn.classList.toggle('prd-active', year);
      if (year) { var qb = document.getElementById('btn-period-q'); if (qb) qb.classList.remove('prd-active'); }
      if (colsEff() === 'periodo') setTitle(periodTitle());
      colButtons();
      return r;
    };
    var origAP = W.getActivePeriods_;
    W.getActivePeriods_ = function (dq) {
      if (year && dq && dq.length) { W._bgPeriodTotalMembers = null; return [dq[dq.length - 1]]; }
      return origAP.apply(this, arguments);
    };

    // Selector "Columnas" (2026-12-07): absorbe Mes / Quarter / Half / Año (el toggle original queda oculto, con su estado).
    // Mes / Quarter / Half / Año = columnas por período con esa unidad; País / Producto / LoB / LoB canal = una columna por cada uno,
    // con el total del período elegido en el desplegable Período. Lo ubica en el header de la tabla el bloque "Orden de los controles".
    var lbl = document.createElement('span');
    lbl.className = 'pa-lbl';
    lbl.id = 'pa-cols-lbl';
    lbl.textContent = 'Columnas';
    var grp = document.createElement('div');
    grp.className = 'prd-toggle';
    grp.id = 'pa-cols';
    // Orden como el Hub del consolidador ("Abrir por": TOTAL · HALF · Q · MES | PAÍS · LOB · PRODUCTO · CANAL), 2026-12-07
    var opts = [['y', 'Año', 'Una sola columna con el año fiscal completo'], ['h', 'Half', 'Una columna por semestre'],
      ['q', 'Quarter', 'Una columna por quarter'], ['m', 'Mes', 'Una columna por mes'], null,
      ['pais', 'País', 'Una columna por país, con el total del período elegido'],
      ['lob', 'LoB', 'B2B2C y B2B, con el total del período elegido (solo en B2B + B2B2C)'],
      ['prod', 'Producto', 'Una columna por producto, con el total del período elegido'],
      ['lobcanal', 'LoB canal', 'B2B2C, HTML (B2B-MIN) y API (B2B-MAY), con el total del período elegido; en B2B, HTML y API (solo en B2B + B2B2C y B2B)']];
    opts.forEach(function (o) {
      if (!o) { var d = document.createElement('span'); d.className = 'pa-cdiv'; grp.appendChild(d); return; }
      var b = btn('btn-cols-' + o[0], o[1], o[2]);
      b.addEventListener('click', function () {
        var time = TIME_KEYS.indexOf(o[0]) >= 0;
        // Misma unidad de tiempo que la que ya está (p. ej. de País a Quarter con Q3 elegido): se conserva el período elegido
        var keep = time && o[0] !== 'y' && !year && W._bgPeriodMode === o[0];
        cols = time ? 'periodo' : o[0];
        save('pa-cols', cols);
        if (time && !keep) W.setBGPeriod(o[0]);
        else { colButtons(); W._refreshBGViews_(); }
        colsChanged();
      });
      grp.appendChild(b);
    });
    colButtons();
    var anchor = hBtn.parentNode;
    anchor.parentNode.insertBefore(lbl, anchor.nextSibling);
    lbl.parentNode.insertBefore(grp, lbl.nextSibling);
    // País / Producto: se mueven los multi-select del dashboard (mismos ids, mismo comportamiento) a la barra
    var after = grp;
    [['pa-f-pais', 'País', 'ms-cont-pais'], ['pa-f-prod', 'Producto', 'ms-cont-producto']].forEach(function (f) {
      var ms = document.getElementById(f[2]);
      if (!ms) return;
      var box = document.createElement('span');
      box.className = 'pa-f';
      box.id = f[0];
      var t = document.createElement('span');
      t.className = 'pa-lbl';
      t.textContent = f[1];
      box.appendChild(t);
      box.appendChild(ms);
      after.parentNode.insertBefore(box, after.nextSibling);
      after = box;
    });
    // La navegación inicial (?view=…, ownia-nav.js) pudo abrir la vista B2B / B2B2C vieja antes de esta capa: se vuelve a la consolidada
    if (W._bgContableView && W._bgContableView !== 'combined') W.setContableView('combined');
    else { layoutSection(); if (sec !== 'combined') W.debouncedFetchBG(); }   // la primera carga pudo salir antes que estos filtros
  });

  // ── Caja "Filtrar…" (2026-12-07, Diego): public/filter-box.js. Negocio / canal = la sección (B2B + B2B2C, B2B2C, B2B, API, HTML);
  // país y producto = los desplegables ms-cont-pais / ms-cont-producto (sus opciones llegan con los datos de cada sección: refill).
  // Va en la barra de controles, antes de País. También aplica el ?q= del buscador de la portada.
  var FB = W.OwniaFilterBox;
  if (FB) {
    var msVals = function (id) {
      var w = document.getElementById(id);
      return w ? [].map.call(w.querySelectorAll('.ms-option:not(.ms-all) input'), function (c) { return c.value; }) : [];
    };
    var msSet = function (id, want) {
      var w = document.getElementById(id);
      if (!w) return;
      w.querySelectorAll('.ms-option:not(.ms-all) input').forEach(function (c) { c.checked = want.indexOf(c.value) >= 0; });
      var all = w.querySelector('input[value="__all__"]');
      if (all) all.checked = !want.length;
      if (typeof W.updateMsLabel === 'function') W.updateMsLabel(id);
    };
    var loaded = function () { return !refill && msVals('ms-cont-pais').length; };
    FB.mount({
      // En la columna izquierda del panel de controles (bloque final); si el panel no se armó, antes de País
      host: function () { var l = document.querySelector('.pa-pl'), p = document.getElementById('pa-f-pais'); return l || (p && p.parentNode); },
      before: function () { return document.querySelector('.pa-pl .pa-pl-h') || document.getElementById('pa-f-pais'); },
      ready: loaded,
      placeholder: 'Ej.: api brasil hoteles',
      examples: ['api brasil', 'html sin brasil', 'b2b2c hoteles', 'consolidado mexico', 'limpiar'],
      apply: function (sel) {
        var k = sel.canal ? (sel.canal === 'may' ? 'api' : 'html') : sel.lob === 'all' ? 'combined' : sel.lob;
        if (k && SEC_KEYS.indexOf(k) >= 0 && k !== sec) goSection(k);
        if (!sel.paises.length && !sel.paisNot.length && !sel.producto && !sel.clear) return;
        FB.when(loaded, function () {
          var ps = sel.clear ? [] : FB.paises(msVals('ms-cont-pais'), sel);
          if (ps) msSet('ms-cont-pais', ps);
          if (sel.clear) msSet('ms-cont-producto', []);
          if (sel.producto) msSet('ms-cont-producto', FB.pick(msVals('ms-cont-producto'), 'producto', sel.producto));
          W.debouncedFetchBG();
        });
      },
    }).style.margin = '0';
  }
})();

/* Lectura de las tablas Baseline vs Goal (2026-10-30, auditoría): todas las .qpnl-table del P&L Accounting.
 *  - "Concepto" fija al desplazarse en horizontal (con columnas por país / producto la tabla es ancha).
 *  - Mostrar: Todo / Baseline / Goal / Δ (se recuerda en el navegador, pa-show).
 *  - Debajo de cada Δ, el desvío % contra el Goal ((B − G) / |G|).
 *  - "⬇ Excel": la tabla principal a CSV (separador ; y coma decimal, valores en USD sin redondear).
 * Para tener los valores sin redondear, mientras corre fillBGBody los formateadores (fmtMM / fmtKK) dejan el número en una
 * marca oculta (<i class="ow-v" data-v>) dentro de cada celda.
 */
(function () {
  'use strict';
  var W = window, SHOW = ['all', 'b', 'g', 'd'];
  var show = 'all';
  try { if (SHOW.indexOf(localStorage.getItem('pa-show')) >= 0) show = localStorage.getItem('pa-show'); } catch (e) { /* sin storage */ }

  var css = document.createElement('style');
  css.textContent = [
    '.qpnl-table th:first-child,.qpnl-table td:first-child{position:sticky;left:0;z-index:2;background:#fff}',
    '.qpnl-table thead th:first-child{z-index:3}',
    '.qpnl-table td:first-child{box-shadow:inset -1px 0 0 #ece8f6}',
    '.ow-dp{display:block;font-size:10px;font-weight:600;opacity:.9}',
    '.ow-v{display:none}',
  ].concat(['b', 'g', 'd'].map(function (k) {
    var hide = { b: ['g', 'd'], g: ['b', 'd'], d: ['b', 'g'] }[k], sel = [];
    hide.forEach(function (h) {
      var th = { b: 'th-baseline', g: 'th-goal', d: 'th-delta' }[h];
      sel.push('body.ow-show-' + k + ' .qpnl-table .' + th, 'body.ow-show-' + k + ' .qpnl-table .ph-' + h, 'body.ow-show-' + k + ' .qpnl-table .ow-' + h);
    });
    sel.push('body.ow-show-' + k + ' .qpnl-table .th-sep', 'body.ow-show-' + k + ' .qpnl-table .td-sep');
    return sel.join(',') + '{display:none!important}';
  })).join('\n');
  (document.head || document.documentElement).appendChild(css);

  function num(td) { var i = td && td.querySelector('.ow-v'); var v = i ? parseFloat(i.getAttribute('data-v')) : NaN; return isFinite(v) ? v : null; }
  function mark(v) { return '<i class="ow-v" data-v="' + (isFinite(v) ? v : '') + '"></i>'; }
  function pct(v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%'; }

  // Clases por bloque y Δ% en cada fila: [Concepto, B×n, sep, G×n, sep, Δ×n]
  function decorate(tbody, n) {
    Array.prototype.forEach.call(tbody.rows, function (tr) {
      var c = tr.cells;
      if (c.length !== 3 * n + 3) return;
      for (var i = 0; i < n; i++) {
        var b = c[1 + i], g = c[n + 2 + i], d = c[2 * n + 3 + i];
        b.classList.add('ow-b'); g.classList.add('ow-g'); d.classList.add('ow-d');
        var bv = num(b), gv = num(g);
        if (bv !== null && gv !== null && Math.abs(gv) > 0.5 && !d.querySelector('.ow-dp')) {
          var p = (bv - gv) / Math.abs(gv) * 100;
          if (Math.abs(p) < 1000) d.insertAdjacentHTML('beforeend', '<span class="ow-dp" style="color:' + (p < 0 ? '#DC2626' : '#15803D') + '">' + pct(p) + ' vs G</span>');
        }
      }
    });
  }

  function applyShow() {
    SHOW.forEach(function (k) { document.body.classList.toggle('ow-show-' + k, k === show && k !== 'all'); });
    SHOW.forEach(function (k) { var b = document.getElementById('pa-show-' + k); if (b) b.classList.toggle('prd-active', k === show); });
  }

  // CSV de la tabla principal: cabecera "Bloque · Columna" y valores sin redondear
  function exportCsv() {
    var t = document.getElementById('bg-table');
    if (!t || !t.tBodies[0] || !t.tBodies[0].rows.length) { alert('La tabla todavía está cargando.'); return; }
    var qRow = document.getElementById('bg-quarters-head'), ths = qRow ? Array.prototype.slice.call(qRow.cells) : [];
    var blk = 'Baseline', head = ['Concepto'], idx = [];
    ths.forEach(function (th, i) {
      if (i === 0) return;
      if (th.classList.contains('th-sep')) { blk = blk === 'Baseline' ? 'Goal' : 'Delta'; return; }
      head.push(blk + ' · ' + th.textContent.trim());
      idx.push(i);
    });
    function cell(v) { var s = String(v == null ? '' : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
    var lines = [head.map(cell).join(';')];
    Array.prototype.forEach.call(t.tBodies[0].rows, function (tr) {
      if (tr.cells.length !== ths.length) return;
      var lbl = tr.cells[0].textContent.replace(/[▸▾›»]/g, '').trim();
      lines.push([lbl].concat(idx.map(function (i) {
        var v = num(tr.cells[i]);
        return v === null ? '' : String(Math.round(v * 100) / 100).replace('.', ',');
      })).map(cell).join(';'));
    });
    var secBtn = document.querySelector('#header-subtabs .pa-sec.cont-stab-active'), title = document.getElementById('bg-period-title');
    var name = ('PnL_' + (secBtn ? secBtn.textContent : '') + '_' + (title ? title.textContent.split('·').slice(1).join('_') : ''))
      .replace(/[^\w\-]+/g, '_').replace(/_+/g, '_').replace(/_$/, '') + '.csv';
    var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function toolbar() {
    var hdr = document.getElementById('bg-period-title');
    if (!hdr || !hdr.parentNode || document.getElementById('pa-show-all')) return;
    var box = document.createElement('span');
    box.style.cssText = 'display:inline-flex;align-items:center;gap:8px;margin-left:auto';
    var lbl = document.createElement('span');
    lbl.className = 'pa-lbl';
    lbl.id = 'pa-show-lbl';
    lbl.textContent = 'Mostrar';
    var grp = document.createElement('div');
    grp.className = 'prd-toggle';
    grp.id = 'pa-show';
    [['all', 'Todo'], ['b', 'Baseline'], ['g', 'Goal'], ['d', 'Δ']].forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'prd-btn';
      b.id = 'pa-show-' + o[0];
      b.textContent = o[1];
      b.addEventListener('click', function () {
        show = o[0];
        try { localStorage.setItem('pa-show', show); } catch (e) { /* sin storage */ }
        applyShow();
      });
      grp.appendChild(b);
    });
    var ex = document.createElement('button');
    ex.type = 'button';
    ex.id = 'pa-excel';
    ex.className = 'prd-btn';
    ex.textContent = '⬇ Excel';
    ex.title = 'Descarga la tabla en CSV (se abre en Excel / Google Sheets), con los valores sin redondear';
    ex.style.cssText = 'border:1px solid #d9d3ee;border-radius:999px';
    ex.addEventListener('click', exportCsv);
    box.appendChild(lbl);
    box.appendChild(grp);
    box.appendChild(ex);
    var p = hdr.parentNode;
    p.style.display = 'flex';
    p.style.alignItems = 'center';
    p.style.flexWrap = 'wrap';
    p.style.gap = '10px';
    p.appendChild(box);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var origFill = W.fillBGBody;
    if (typeof origFill !== 'function' || typeof W.fmtMM !== 'function' || typeof W.fmtKK !== 'function') {
      console.warn('[pnl-accounting-layout] sin Δ% / exportar: falta fillBGBody o los formateadores');
      return;
    }
    W.fillBGBody = function (tbody, quarters) {
      var fm = W.fmtMM, fk = W.fmtKK, r;
      W.fmtMM = function (v) { return fm.apply(this, arguments) + mark(v); };
      W.fmtKK = function (v) { return fk.apply(this, arguments) + mark(v); };
      try { r = origFill.apply(this, arguments); } finally { W.fmtMM = fm; W.fmtKK = fk; }
      try { decorate(tbody, (quarters || []).length); } catch (e) { console.warn('[pnl-accounting-layout] Δ%:', e); }
      return r;
    };
    toolbar();
    applyShow();
  });
})();

/* Barra de filtros y agrupación por owner (2026-11-01, Diego).
 *  - Baseline, Goal y Período son desplegables; Organic y Unidades quedan en el panel "Filtros", como en P&L Managerial.
 *    Debajo, lo que se aparta del default con su × para quitarlo. Los botones y los chips originales siguen en el DOM,
 *    ocultos: setEpm* y setBGPeriod los actualizan por id.
 *  - Agrupar Contable / Por owner (pa-fmt, ?fmt=owner): las mismas líneas contables reagrupadas por owner de negocio, según la
 *    columna "P&L Managerial View" de los JSON canónicos. Es dato contable: no confundir con P&L Managerial, que es gestional.
 *    Solo cambia cómo se agrupan: el Operating Contribution es el mismo.
 *    La tabla llega abierta por N2, y sin B2C cada N2 cae en un solo grupo. Loyalty Program se reparte en dos grupos solo por B2C,
 *    que este tablero no incluye: lo que queda es Fixed Cost.
 *    Income from Outsourced Services va en Palancas (2026-11-25, Diego), aunque el Glosario lo deje como grupo propio; también en los bridges.
 */
(function () {
  'use strict';
  var W = window;
  var LINE = {
    upfront: { source: 'rr', key: '_upfront_fees_rr', label: 'Up Front + Fees' },
    cancel: { source: 'rr', key: 'cancellations', label: 'Cancellations' },
    coi: { source: 'rr', key: 'cost_of_installments', label: 'Cost of Installments' },
    ccp: { source: 'rr', key: 'credit_card_processing', label: 'Credit Card Processing' },
    tpc: { source: 'rr', key: '_tpcs_rr', label: 'Third Party Commissions' },
    outsourced: { source: 'rr', key: 'income_from_outsourced_services', label: 'Income from Outsourced Services' },
  };
  function ct(key, label) { return { source: 'ct', key: key, label: label }; }
  // Other Incentives abre en GDS / VCC / Other, como en la vista contable (OI_CHILDREN de dashboard.html, 2026-11-23)
  var OI = ct('other incentives', 'Other Incentives');
  OI.children = [ct('other incentives|gds', 'GDS'), ct('other incentives|vcc', 'VCC'), ct('other incentives|other', 'Other Incentives')];
  var OWNER_STRUCTURE = [
    { type: 'row', label: 'Orders', source: 'rr', key: 'orders', excludeSum: true, noPct: true },
    { type: 'row', label: 'Gross Bookings', source: 'rr', key: 'gross_bookings', excludeSum: true, noPct: true },
    { type: 'summary', label: 'Palancas', style: 'nr', id: 'own-palancas', keys: [LINE.upfront, LINE.cancel, LINE.coi, LINE.ccp, LINE.tpc, ct('cost of sales as principal', 'Cost of Sales as Principal'), LINE.outsourced] },
    { type: 'summary', label: 'Variables Regionales', style: 'cor', id: 'own-regional', keys: [
      ct('back end incentives', 'Back End Incentives'), OI, ct('breakage revenue', 'Breakage Revenue'),
      ct('media & other revenue', 'Media & Other Revenue'), ct('media & other cost', 'Media & Other Cost'), ct('revenue from sales as principal', 'Revenue from Sales as Principal'),
      ct('loyalty revenue', 'Loyalty Revenue'), ct('revenue taxes', 'Revenue Taxes'), ct('other transactional taxes', 'Other Transactional Taxes'),
      ct('other taxes', 'Other Taxes'), ct('customer claims', 'Customer Claims'), ct('errors', 'Errors'), ct('frauds', 'Frauds'), ct('bad debt', 'Bad Debt'),
      ct('intercompany transactions', 'Intercompany Transactions'),
    ] },
    { type: 'summary', label: 'Marketing', style: 'sm', id: 'own-marketing', keys: [ct('marketing-direct', 'Marketing - Direct')] },
    { type: 'summary', label: 'Fixed Cost', style: 'sm', id: 'own-fixed', keys: [
      ct('channels-personnel/expenses', 'Channels - Personnel/Expenses'), ct('marketing-personnel/expenses', 'Marketing - Personnel/Expenses'), ct('fulfilment center fees', 'Fulfillment Center Fees'), ct('loyalty program', 'Loyalty Program'),
    ] },
    { type: 'subtotal', label: '= Operating Contribution', style: 'oc' },
  ];
  var FMT = ['std', 'owner'], fmt = 'std';
  try { if (FMT.indexOf(localStorage.getItem('pa-fmt')) >= 0) fmt = localStorage.getItem('pa-fmt'); } catch (e) { /* sin storage */ }
  var qFmt = /[?&]fmt=(std|owner)(&|$)/.exec(location.search);
  if (qFmt) fmt = qFmt[1];

  var css = document.createElement('style');
  css.textContent = '#bg-period-chips{display:none!important}' +
    '.pa-sel{appearance:none;background:#fff url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'8\' height=\'5\'%3E%3Cpath d=\'M0 0l4 5 4-5z\' fill=\'%236b7280\'/%3E%3C/svg%3E") no-repeat right 12px center;' +
    'border:1px solid #e3def3;border-radius:999px;padding:6px 28px 6px 14px;font-size:11.5px;font-weight:600;font-family:inherit;color:#3a4048;cursor:pointer}' +
    '.pa-sel:hover{border-color:#7C3AED;color:#5b21b6}' +
    '#ms-bg-period{display:inline-block}#ms-bg-period .ms-btn{border-radius:999px;padding:6px 14px;font-size:11.5px;font-weight:600;min-width:0;background:#fff;color:#3a4048;border:1px solid #e3def3;box-shadow:none;gap:8px}' +
    '#ms-bg-period .ms-panel{z-index:60;min-width:170px;max-height:420px;overflow:auto}' +
    '#ms-bg-period .pa-pgrp{font-size:10px;font-weight:700;color:var(--muted2,#8a8fa3);text-transform:uppercase;letter-spacing:.08em;padding:8px 10px 2px}' +
    '.pa-fb{position:relative;margin-left:auto}' +
    '.pa-fb-btn{background:#fff;border:1px solid #e3def3;color:#3a4048;border-radius:999px;padding:6px 14px;font-size:11.5px;font-weight:600;font-family:inherit;cursor:pointer;white-space:nowrap}' +
    '.pa-fb-btn:hover,.pa-fb.open>.pa-fb-btn{background:#f5f3ff;border-color:#a78bfa}' +
    '.pa-fb-n{margin-left:6px;background:#7C3AED;color:#fff;border-radius:999px;padding:0 6px;font-size:10px;font-weight:700}.pa-fb-n:empty{display:none}' +
    '.pa-fb-pop{display:none;position:absolute;right:0;top:calc(100% + 6px);z-index:320;background:#fff;border:1px solid #e3def3;border-radius:12px;box-shadow:0 12px 36px rgba(27,21,51,.16);padding:14px 16px;min-width:330px;flex-direction:column;gap:12px}' +
    '.pa-fb.open>.pa-fb-pop{display:flex}.pa-fb-row{display:flex;align-items:center;gap:8px}.pa-fb-row>span:first-child{min-width:62px}.pa-fb-pop .org-note:empty{display:none}' +
    '#pa-active{display:none;flex-wrap:wrap;gap:6px;align-items:center}' +
    '.pa-chip{background:#ede9fe;border:1px solid #c4b5fd;color:#5b21b6;border-radius:999px;padding:3px 10px;font-size:11px;font-weight:600;font-family:inherit;cursor:pointer}.pa-chip:hover{border-color:#7C3AED}';
  (document.head || document.documentElement).appendChild(css);

  document.addEventListener('DOMContentLoaded', function () {
    var top = document.getElementById('epm-goal-top'), gGoal = document.getElementById('btn-egoal-budget'), gBase = document.getElementById('btn-ebl-actuals'),
      orgT = document.getElementById('org-toggle'), orgNote = document.getElementById('org-note'), gScale = document.getElementById('btn-scale-M'), pToggle = document.getElementById('btn-period-m');
    var needed = ['setEpmGoalSource', 'setEpmBaselineSource', 'setEpmOrganic', 'setNumScale', 'setBGPeriod', 'renderBGPeriodChips_', 'fillBGBody', '_refreshBGViews_', 'updateMsLabel'];
    if (!top || !gGoal || !gBase || !orgT || !gScale || !pToggle || needed.some(function (f) { return typeof W[f] !== 'function'; })) {
      console.warn('[pnl-accounting-layout] sin barra de filtros: falta algún control del dashboard');
      return;
    }
    gGoal = gGoal.parentNode; gBase = gBase.parentNode; gScale = gScale.parentNode; pToggle = pToggle.parentNode;

    // ── Baseline y Goal: desplegables ──
    function select(group, opts, value, onChange) {
      var s = document.createElement('select');
      s.className = 'pa-sel';
      opts.forEach(function (o) { var x = document.createElement('option'); x.value = o[0]; x.textContent = o[1]; s.appendChild(x); });
      s.value = value;
      s.addEventListener('change', function () { onChange(s.value); });
      group.parentNode.insertBefore(s, group);
      group.style.display = 'none';
      return s;
    }
    var selBase = select(gBase, [['bl', 'Actuals + Projections'], ['fc', 'Forecast']], W._epmBaselineSource || 'bl', function (v) { W.setEpmBaselineSource(v); });
    var goalOpts = Array.prototype.map.call(gGoal.querySelectorAll('button'), function (b) { return [b.id.replace('btn-egoal-', ''), b.textContent]; });
    var selGoal = select(gGoal, goalOpts, W._epmGoalSource || 'budget', function (v) { W.setEpmGoalSource(v); });
    selBase.id = 'pa-sel-base';
    selGoal.id = 'pa-sel-goal';
    var origBase = W.setEpmBaselineSource, origGoal = W.setEpmGoalSource;
    W.setEpmBaselineSource = function (v) { selBase.value = v; return origBase.apply(this, arguments); };
    W.setEpmGoalSource = function (v) { selGoal.value = v; return origGoal.apply(this, arguments); };

    // ── Período: desplegable (reemplaza los chips, misma selección: _bgPeriodSel) ──
    // Desde 2026-12-07 va con su etiqueta en #pa-period-f, al lado de Columnas en el header de la tabla ("Orden de los controles").
    // Con columnas por período lista los de esa unidad (meses, quarters o semestres; con Año no se muestra). Con columnas por país /
    // producto / LoB lista todo agrupado (Semestre, Quarter, Mes): elegir uno de otra unidad cambia la unidad (setBGPeriod) y lo marca.
    var msP = document.createElement('div');
    msP.className = 'ms-wrap';
    msP.id = 'ms-bg-period';
    msP.innerHTML = '<button class="ms-btn" type="button"><span class="ms-label">Todos</span><span class="ms-arrow">▾</span></button><div class="ms-panel"><div class="ms-options"></div></div>';
    var perF = document.createElement('span');
    perF.className = 'pa-f';
    perF.id = 'pa-period-f';
    perF.innerHTML = '<span class="pa-lbl">Período</span>';
    perF.appendChild(msP);
    pToggle.parentNode.insertBefore(perF, pToggle.nextSibling);
    msP.querySelector('.ms-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      var open = msP.classList.contains('open');
      document.querySelectorAll('.ms-wrap.open').forEach(function (el) { el.classList.remove('open'); });
      fb.classList.remove('open');
      if (!open) msP.classList.add('open');
    });
    function isYear() { var y = document.getElementById('btn-period-y'); return !!(y && y.classList.contains('prd-active')); }
    function byEntity() { return typeof W._paColsEff_ === 'function' && W._paColsEff_() !== 'periodo'; }
    function unitOf(v) { return /^H\d/.test(v) ? 'h' : /^Q\d/.test(v) ? 'q' : 'm'; }
    function periodGroups() {
      var tag = W.FY_TAG || '', H = ['H1 ' + tag, 'H2 ' + tag], Q = ['Q1 ' + tag, 'Q2 ' + tag, 'Q3 ' + tag, 'Q4 ' + tag], M = (W.ALL_MONTHS_ORD_BG || []).slice();
      if (byEntity()) return [['Semestre', H], ['Quarter', Q], ['Mes', M]];
      return [[null, W._bgPeriodMode === 'm' ? M : W._bgPeriodMode === 'h' ? H : Q]];
    }
    function syncPeriodVis() { perF.style.display = !byEntity() && isYear() ? 'none' : ''; }   // columnas por Año: una sola, no hay qué elegir
    function fillPeriod() {
      var yr = isYear(), sel = yr ? [] : (W._bgPeriodSel || []), box = msP.querySelector('.ms-options'), all = 'Todo ' + (W.FY_TAG || 'el año');
      box.innerHTML = '';
      function opt(v, txt) {
        var l = document.createElement('label'), c = document.createElement('input');
        l.className = 'ms-option' + (v ? '' : ' ms-all');
        c.type = 'checkbox';
        c.value = v || '__all__';
        c.checked = v ? unitOf(v) === W._bgPeriodMode && sel.indexOf(v) >= 0 : !sel.length;
        c.addEventListener('click', function (e) { e.stopPropagation(); });
        c.addEventListener('change', function () {
          if (!v) return setPeriodSel([]);
          if (yr || unitOf(v) !== W._bgPeriodMode) { W.setBGPeriod(unitOf(v)); return setPeriodSel(c.checked ? [v] : []); }
          setPeriodSel(c.checked ? sel.concat([v]) : sel.filter(function (x) { return x !== v; }));
        });
        l.appendChild(c);
        l.appendChild(document.createTextNode(' ' + txt));
        box.appendChild(l);
      }
      opt('', all);
      periodGroups().forEach(function (g) {
        if (g[0]) { var h = document.createElement('div'); h.className = 'pa-pgrp'; h.textContent = g[0]; box.appendChild(h); }
        g[1].forEach(function (v) { opt(v, v); });
      });
      W.updateMsLabel('ms-bg-period');
      if (!sel.length) msP.querySelector('.ms-label').textContent = all;
      syncPeriodVis();
    }
    document.addEventListener('pa-cols', fillPeriod);   // cambian las columnas (bloque de secciones): cambian las opciones
    function setPeriodSel(list) {
      W._bgPeriodSel = list.length ? list : null;
      fillPeriod();
      W._refreshBGViews_();
      renderActive();
    }
    var origChips = W.renderBGPeriodChips_;
    W.renderBGPeriodChips_ = function () { var r = origChips.apply(this, arguments); fillPeriod(); return r; };
    var origPeriod = W.setBGPeriod;
    W.setBGPeriod = function () {
      var r = origPeriod.apply(this, arguments);
      syncPeriodVis();
      renderActive();
      return r;
    };

    // ── Panel "+ Filtros": Organic (Unidades va en la barra, al lado de Goal: bloque "Orden de los controles") ──
    var fb = document.createElement('div');
    fb.className = 'pa-fb';
    fb.innerHTML = '<button class="pa-fb-btn" type="button" title="Organic (tipo de cambio)">+ Filtros<span class="pa-fb-n" id="pa-fb-n"></span></button><div class="pa-fb-pop"></div>';
    var pop = fb.querySelector('.pa-fb-pop');
    function toPanel(group, extra) {
      var lbl = group.previousElementSibling, sep = lbl && lbl.previousElementSibling, row = document.createElement('div');
      row.className = 'pa-fb-row';
      if (lbl) row.appendChild(lbl);
      row.appendChild(group);
      pop.appendChild(row);
      if (extra) pop.appendChild(extra);
      if (sep && sep.tagName === 'SPAN' && !sep.textContent) sep.remove();
    }
    toPanel(orgT, orgNote);
    gScale.id = 'pa-scale';   // M / K / Enteros: queda a la vista
    top.appendChild(fb);
    fb.querySelector('.pa-fb-btn').addEventListener('click', function () { fb.classList.toggle('open'); });
    document.addEventListener('click', function (e) { if (!e.target.closest('.pa-fb')) fb.classList.remove('open'); });

    // ── Filtros activos ──
    var active = document.createElement('div');
    active.id = 'pa-active';
    top.parentNode.insertBefore(active, top.nextSibling);
    function msItems(id, out) {
      var w = document.getElementById(id);
      if (!w) return;
      w.querySelectorAll('.ms-option:not(.ms-all) input:checked').forEach(function (c) {
        out.push({ l: c.value, clear: function () { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); renderActive(); } });
      });
    }
    function renderActive() {
      // El período ya no va acá (2026-12-07): solo cambia la tabla y se ve en su desplegable, en el header de la tabla
      var out = [];
      msItems('ms-cont-pais', out);
      msItems('ms-cont-producto', out);
      var hidden = 0;
      if (!W._epmOrganic) { hidden++; out.push({ l: 'Organic: NO', clear: function () { W.setEpmOrganic(true); } }); }
      active.innerHTML = '';
      out.forEach(function (it) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'pa-chip'; b.textContent = it.l + ' ×';
        b.addEventListener('click', it.clear);
        active.appendChild(b);
      });
      active.style.display = out.length ? 'flex' : 'none';
      document.getElementById('pa-fb-n').textContent = hidden || '';
    }
    ['setEpmOrganic', 'setNumScale', 'renderBaselineGoalTable'].forEach(function (f) {
      var o = W[f];
      W[f] = function () { var r = o.apply(this, arguments); renderActive(); return r; };
    });
    top.addEventListener('change', renderActive);
    fillPeriod();
    renderActive();

    // ── Agrupar: Contable / Por owner ──
    var origFill = W.fillBGBody;
    W.fillBGBody = function () {
      if (fmt !== 'owner') return origFill.apply(this, arguments);
      var std = W.CONTABLE_PNL_STRUCTURE;
      W.CONTABLE_PNL_STRUCTURE = OWNER_STRUCTURE;
      try { return origFill.apply(this, arguments); } finally { W.CONTABLE_PNL_STRUCTURE = std; }
    };
    var showAll = document.getElementById('pa-show-all');
    if (!showAll) return;
    // "Filas" (antes "Agrupar", 2026-12-07): hace par con "Columnas" en el header de la tabla
    var bar = showAll.parentNode.parentNode, lbl = document.createElement('span'), grp = document.createElement('div');
    lbl.className = 'pa-lbl';
    lbl.id = 'pa-fmt-lbl';
    lbl.textContent = 'Filas';
    grp.className = 'prd-toggle';
    grp.id = 'pa-fmt';
    [['std', 'Contable', 'Net Revenues, Cost of Revenue, Sales & Marketing'], ['owner', 'Por owner', 'Las mismas líneas contables reagrupadas por owner de negocio: mismo Operating Contribution. No es P&L Managerial, que es gestional']].forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'prd-btn' + (o[0] === fmt ? ' prd-active' : ''); b.id = 'pa-fmt-' + o[0]; b.textContent = o[1]; b.title = o[2];
      b.addEventListener('click', function () {
        fmt = o[0];
        try { localStorage.setItem('pa-fmt', fmt); } catch (e) { /* sin storage */ }
        FMT.forEach(function (k) { document.getElementById('pa-fmt-' + k).classList.toggle('prd-active', k === fmt); });
        W._refreshBGViews_();
      });
      grp.appendChild(b);
    });
    bar.insertBefore(grp, bar.firstChild);
    bar.insertBefore(lbl, grp);
  });

  // ── Ajuste al ancho (laptop, 2026-11-27): lo que no entra se achica en vez de scrollear de costado ──
  // En un monitor grande no cambia nada (zoom 1). En una laptop (~1230px) la tabla principal medía 1554px en 1149
  // disponibles y las filas de badges de los gráficos se salían de su card. Se achica con `zoom` hasta FIT_MIN;
  // si con eso tampoco entra, queda el scroll como antes. Tablas y filas de texto, nunca canvas/svg (gráficos).
  var FIT_MIN = 0.6;
  function fitAll() {
    var fitted = document.querySelectorAll('[data-pa-fit]');
    for (var i = 0; i < fitted.length; i++) { fitted[i].style.zoom = ''; fitted[i].removeAttribute('data-pa-fit'); }
    var boxes = document.querySelectorAll('.pnl-card, .pnl-card div[style*="overflow"]');
    for (var j = 0; j < boxes.length; j++) {
      var box = boxes[j];
      if (!box.offsetParent || box.scrollWidth <= box.clientWidth + 2) continue;
      var br = box.getBoundingClientRect(), avail = box.clientWidth;
      var kids = box.querySelectorAll('table, div');
      for (var k = 0; k < kids.length; k++) {
        var el = kids[k];
        if (el.hasAttribute('data-pa-fit') || el.closest('[data-pa-fit]') || el.querySelector('canvas, svg')) continue;
        var r = el.getBoundingClientRect();
        if (!r.width || r.right <= br.right + 1) continue;
        var pr = el.parentElement.getBoundingClientRect();
        if (pr.right > br.right + 1 && el.parentElement !== box && box.contains(el.parentElement) && !el.parentElement.querySelector('canvas, svg')) continue;  // ya lo achica un ancestro
        var room = avail - (r.left - br.left) + box.scrollLeft;
        var z = Math.max(FIT_MIN, Math.min(1, (room - 4) / r.width));
        if (z < 1) { el.style.zoom = z.toFixed(3); el.setAttribute('data-pa-fit', ''); }
      }
    }
  }
  var fitT = null;
  function fitSoon() { clearTimeout(fitT); fitT = setTimeout(fitAll, 150); }
  window.addEventListener('resize', fitSoon);
  document.addEventListener('DOMContentLoaded', function () {
    new MutationObserver(fitSoon).observe(document.body, { childList: true, subtree: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSoon);   // las webfonts cambian los anchos
    fitSoon();
  });
})();

/* "⬇ OC / GB" (2026-12-01, Antonella): solo en la sección API (B2B MAY). Al lado del "⬇ Excel", baja un CSV largo
 * País × Mes × Escenario con Gross Bookings, Operating Contribution y OC/GB, con los mismos filtros que la tabla
 * (Baseline / Goal elegidos, Organic, País, Producto). Sale del by_country de la última respuesta: los países son los
 * grupos del dashboard (PAIS_GROUPS_BG: "Peru + Ecuador", "Other Countries"), más el Total. GB y OC se calculan con
 * buildChartFromMonthly_JS_ (el mismo cálculo de los gráficos de evolución). Separador ; y coma decimal, como "⬇ Excel".
 */
(function () {
  'use strict';
  var W = window, last = null;
  var EXPLICIT = ['brasil', 'mexico', 'argentina', 'colombia', 'chile', 'peru', 'ecuador', 'rg'];

  function isApi() { return !!document.querySelector('#pa-sec-api.cont-stab-active'); }
  function paisMatch(label, sel) {
    if (!sel.length) return true;
    var l = String(label).toLowerCase();
    if (l === 'other countries') return sel.some(function (p) { return EXPLICIT.indexOf(p) < 0; });
    return l.split(' + ').some(function (p) { return sel.indexOf(p) >= 0; });
  }
  function hasGb(g) {
    var m = (((g || {}).baseline || {}).rr_monthly || {}).gross_bookings || {};
    return Object.keys(m).some(function (k) { return Math.abs(m[k] || 0) > 0.5; });
  }
  function n(v, dec) { return isFinite(v) ? String(Math.round(v * Math.pow(10, dec)) / Math.pow(10, dec)).replace('.', ',') : ''; }
  function cell(v) { var s = String(v == null ? '' : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

  function exportOcGb() {
    var d = last;
    if (!d || !d.total || !d.by_country) { alert('La tabla todavía está cargando.'); return; }
    var months = W._CONT_MONTHS_ORD || [], cutIdx = d.actuals_cutoff ? months.indexOf(d.actuals_cutoff) : -1;
    var sel = ((W.getContableFilters().pais) || []).map(function (p) { return String(p).toLowerCase(); });
    var ents = [];
    Object.keys(d.by_country).forEach(function (k) { if (k !== 'Total' && hasGb(d.by_country[k]) && paisMatch(k, sel)) ents.push([k, d.by_country[k]]); });
    ents.push(['Total', d.total]);
    var scens = [['Baseline', W._epmBaselineLabel(), 'baseline'], ['Goal', W._epmGoalLabel(), 'goal']];
    var lines = [['País', 'Mes', 'Escenario', 'Tipo', 'Gross Bookings (USD)', 'Operating Contribution (USD)', 'OC / GB'].map(cell).join(';')];
    ents.forEach(function (e) {
      scens.forEach(function (sc) {
        var g = e[1][sc[2]] || {}, ser = W.buildChartFromMonthly_JS_(g.rr_monthly, g.ct_monthly);
        ser.forEach(function (p, i) {
          var gb = p['gross bookings'] || 0, oc = p['operating contribution'] || 0;
          var tipo = sc[2] === 'goal' ? 'Goal' : (cutIdx >= 0 && i <= cutIdx ? 'Real' : 'Proyección');
          lines.push([e[0], months[i] || i, sc[0] + ' (' + sc[1] + ')', tipo, n(gb, 2), n(oc, 2), Math.abs(gb) > 0.5 ? n(oc / gb, 6) : ''].map(cell).join(';'));
        });
      });
    });
    var org = typeof W._orgOn_ === 'function' && W._orgOn_() ? '_Organic' : '';
    var name = ('PnL_API_OC_GB_por_pais_y_mes_' + (W.FY_TAG || '') + org).replace(/[^\w\-]+/g, '_') + '.csv';
    var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function sync() { var b = document.getElementById('pa-excel-ocgb'); if (b) b.style.display = isApi() ? '' : 'none'; }

  document.addEventListener('DOMContentLoaded', function () {
    var ex = document.getElementById('pa-excel');
    if (!ex || typeof W.renderBaselineGoalTable !== 'function' || typeof W.buildChartFromMonthly_JS_ !== 'function' || typeof W.getContableFilters !== 'function') {
      console.warn('[pnl-accounting-layout] sin "⬇ OC / GB": falta el botón Excel o alguna función del dashboard');
      return;
    }
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'pa-excel-ocgb';
    b.className = 'prd-btn';
    b.textContent = '⬇ OC / GB';
    b.title = 'Descarga en CSV (se abre en Excel) Gross Bookings, Operating Contribution y OC/GB por país y por mes, Baseline y Goal, con los filtros de la tabla';
    b.style.cssText = 'border:1px solid #d9d3ee;border-radius:999px';
    b.addEventListener('click', exportOcGb);
    ex.parentNode.insertBefore(b, ex.nextSibling);
    var orig = W.renderBaselineGoalTable;
    W.renderBaselineGoalTable = function (d) {
      if (d && d.total) last = d;
      var r = orig.apply(this, arguments);
      sync();
      return r;
    };
    var tabs = document.getElementById('header-subtabs');
    if (tabs) tabs.addEventListener('click', function () { last = null; setTimeout(sync, 0); });
    sync();
  });
})();

/* Panel de controles como el Hub del consolidador (2026-12-07, Diego: "el nuestro tiene muy separado lo de agrupar y filas de los
 * filtros"; referencia: captura del Hub de conso). Todo junto arriba, en filas con su etiqueta:
 *   [¿Qué querés ver? Filtrar…] | Escenario   Actuals + Projections ▾  comparado contra  Budget ▾
 *    (ancho: que se lea lo que  | Abrir por   Año · Half · Quarter · Mes ┆ País · LoB · Producto · LoB canal
 *     se escribe)               | Mostrar     Todo/Baseline/Goal/Δ · Organic YES/NO · Estructura P&L Contable/Por owner
 *                               | Formato     Unidades M/K/Enteros · Decimales 0/1/2
 *                               | Filtrar     País ▾ · Producto ▾ · Período ▾ · Limpiar
 * Debajo, los chips de lo que está filtrado. La sección (negocio) sigue en el header. En el header de la tabla quedan el título
 * ("… · Agrupado por Quarter · FY27") y las descargas. El panel ya no queda fijo al bajar (con cuatro filas tapaba un cuarto de una
 * laptop); el header sí. "+ Filtros" (Organic) sale: Organic va en Mostrar (el nodo queda oculto: renderActive escribe su contador).
 * La tarjeta verde ORGANIC de conso se probó y salió: repetía el toggle (Diego).
 * Solo mueve nodos que arman los bloques de arriba (por id): si falta alguno, deja todo donde estaba.
 * "i" al lado de Refrescar: la aclaración de YaVas y qué es cada escenario (Baseline, Budget, Forecast, Run Rate, Last Run Rate, Last Year). En la
 * página queda solo "Datos reales (Actuals) cargados hasta …".
 */
(function () {
  'use strict';
  var W = window;
  var css = document.createElement('style');
  css.textContent =
    // Panel: el lob-switcher deja de ser fijo; adentro de #epm-goal-top (que el dashboard muestra / oculta) va una grilla de tres columnas
    'body .lob-switcher{position:relative!important;top:auto!important;padding-top:14px;padding-bottom:14px}' +
    // Buscador ancho (2026-12-07: que se lea lo que se escribe) y los selectores a su derecha
    '.pa-panel{flex:1 1 100%;display:grid;grid-template-columns:clamp(280px,27vw,400px) minmax(0,1fr);gap:12px 28px;align-items:stretch}' +
    '.pa-pl{display:flex;flex-direction:column;gap:6px;background:#fff;border:1px solid #e3def3;border-radius:14px;padding:12px 14px}' +
    '.pa-pl-t{font-size:12px;font-weight:600;color:#3a4048}.pa-pl-h{font-size:10.5px;line-height:1.35;color:var(--muted,#6b7280)}' +
    '.pa-pl .ofb{display:flex;width:100%}.pa-pl .ofb input{width:100%!important;max-width:none}' +
    '.pa-pm{display:flex;flex-direction:column;gap:8px;min-width:0}' +
    '.pa-row{display:flex;align-items:flex-start;gap:10px;min-height:30px}' +
    '.pa-rl{flex:0 0 74px;font-size:12px;font-weight:500;color:var(--muted,#6b7280);line-height:30px}' +
    '.pa-ctl{flex:1;min-width:0;display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}' +
    '.pa-il{font-size:12px;font-weight:500;color:var(--muted,#6b7280);white-space:nowrap}' +
    '.pa-row .pa-f > .pa-lbl{font-size:12px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--muted,#6b7280)}' +
    '.pa-clear{background:none;border:none;color:#5b21b6;font-weight:600;font-size:11.5px;font-family:inherit;cursor:pointer;padding:4px 6px;text-transform:uppercase;letter-spacing:.06em}' +
    '.pa-clear:hover{text-decoration:underline}' +
    '.pa-cdiv{width:1px;align-self:stretch;margin:5px 3px;background:rgba(27,21,51,.14)}' +
    // Tarjeta Organic (verde con Organic, gris en nominal)
    // Organic: la nota del tipo de cambio va de tooltip; a la vista solo si hay un error (no se pudo leer el TC)
    '.pa-row .org-note{display:none}.pa-row .org-note.err{display:inline;max-width:360px}' +
    '@media (max-width:1100px){.pa-panel{grid-template-columns:minmax(0,1fr)}}' +
    // Header de la tabla: título y descargas
    '#cont-pnl-card{overflow:visible}#cont-pnl-card > div[style*="overflow"]{border-radius:0 0 var(--radius,16px) var(--radius,16px)}' +
    '#cont-pnl-card > .pnl-card-hdr{flex-wrap:wrap;gap:12px 16px}.pa-acts{display:inline-flex;align-items:center;gap:8px;margin-left:auto}' +
    // "Baseline: Actuals + Proj." repetía lo que dice la etiqueta de al lado
    '#epm-baseline-label{display:none!important}' +
    // "i" del header (z-index: el popover tiene que quedar arriba del panel, que viene después en el DOM)
    'body header{z-index:301!important}.pa-info{position:relative;display:inline-flex}' +
    '.pa-info-btn{width:30px;height:30px;border-radius:50%;border:1px solid #e3def3;background:#fff;color:#5b21b6;cursor:pointer;' +
    'font:italic 700 14px/1 Georgia,serif;display:inline-flex;align-items:center;justify-content:center;padding:0}' +
    '.pa-info-btn:hover,.pa-info.open .pa-info-btn{background:#f5f3ff;border-color:#a78bfa}' +
    '.pa-info-pop{display:none;position:absolute;right:0;top:calc(100% + 8px);z-index:400;width:460px;max-width:calc(100vw - 40px);background:#fff;' +
    'border:1px solid #e3def3;border-radius:12px;box-shadow:0 12px 36px rgba(27,21,51,.16);padding:14px 18px;font-size:12px;line-height:1.5;color:#3a4048;text-align:left}' +
    '.pa-info.open .pa-info-pop{display:block}.pa-info-defs{margin:6px 0 0;padding-left:16px}.pa-info-defs li{margin:4px 0}' +
    '.pa-info-pop .cont-disclaimer{display:block;margin:12px 0 0;padding:10px 0 0;border:none;border-top:1px solid #ece8f6;border-radius:0;background:none;box-shadow:none;font-size:12px}' +
    '.pa-info-pop .cont-disclaimer-icon{display:none}';
  (document.head || document.documentElement).appendChild(css);

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
  // Etiqueta de la fila y, al lado, sus controles en un contenedor propio: si no entran en una línea, siguen alineados debajo
  function row(label, nodes) {
    var r = el('div', 'pa-row'), c = el('div', 'pa-ctl');
    r.appendChild(el('span', 'pa-rl', label));
    nodes.forEach(function (n) { if (n) c.appendChild(n); });
    r.appendChild(c);
    return r;
  }

  document.addEventListener('DOMContentLoaded', function () {
    infoButton();
    var top = $('epm-goal-top'), pais = $('pa-f-pais'), prod = $('pa-f-prod'), base = $('pa-sel-base'), goal = $('pa-sel-goal'),
      scale = $('pa-scale'), orgT = $('org-toggle'), orgNote = $('org-note'), fb = top && top.querySelector('.pa-fb'),
      hdr = document.querySelector('#cont-pnl-card > .pnl-card-hdr'), cols = $('pa-cols'), per = $('pa-period-f'),
      fmt = $('pa-fmt'), show = $('pa-show'), ex = $('pa-excel');
    if (![top, pais, prod, base, goal, scale, orgT, orgNote, fb, hdr, cols, per, fmt, show, ex].every(Boolean)) {
      console.warn('[pnl-accounting-layout] panel de controles: falta algún control, queda como estaba');
      return;
    }
    // Header de la tabla: título y, a la derecha, las descargas. Filas / Mostrar / Columnas / Período suben al panel.
    var oldBox = show.parentNode, acts = el('span', 'pa-acts');
    [ex, $('pa-excel-ocgb')].forEach(function (b) { if (b) acts.appendChild(b); });
    hdr.appendChild(acts);
    ['pa-cols-lbl', 'pa-fmt-lbl', 'pa-show-lbl'].forEach(function (id) { var n = $(id); if (n) n.remove(); });

    // Goal: con "comparado contra" adelante, el "vs" de cada opción sobra
    Array.prototype.forEach.call(goal.options, function (o) { o.textContent = o.textContent.replace(/^vs\s+/, ''); });
    // Organic: YES primero y después NO (2026-12-07); la tarjeta verde de la derecha salió (repetía este toggle)
    var orgBox = el('span', 'pa-f');
    orgBox.appendChild(el('span', 'pa-il', 'Organic'));
    var yesB = orgT.querySelector('[data-o="yes"]');
    if (yesB) orgT.insertBefore(yesB, orgT.firstChild);
    orgBox.appendChild(orgT);
    orgBox.appendChild(orgNote);
    var clear = el('button', 'pa-clear', 'Limpiar');
    clear.type = 'button';
    clear.title = 'Saca los filtros de país, producto y período';
    clear.addEventListener('click', limpiar);

    // Columna izquierda: la caja Filtrar… (la monta filter-box.js antes de País; si todavía no está, se la espera)
    var left = el('div', 'pa-pl');
    left.appendChild(el('span', 'pa-pl-t', '¿Qué querés ver?'));
    left.appendChild(el('span', 'pa-pl-h', 'País, canal o producto ("html sin brasil", "b2b2c hoteles") y Enter. "limpiar" saca los filtros.'));
    var mid = el('div', 'pa-pm');
    // Decimales (2026-12-07): 0 / 1 / 2 en los montos de la tabla (fmtMM / fmtKK, más abajo), se recuerda en el navegador (pa-dec)
    var decG = el('div', 'prd-toggle');
    decG.id = 'pa-dec';
    [0, 1, 2].forEach(function (n) {
      var b = el('button', 'prd-btn' + (n === DEC ? ' prd-active' : ''), String(n));
      b.type = 'button';
      b.id = 'pa-dec-' + n;
      b.title = n === 0 ? 'Sin decimales' : n + (n === 1 ? ' decimal' : ' decimales');
      b.addEventListener('click', function () { setDec(n); });
      decG.appendChild(b);
    });
    fmt.title = 'Contable: Net Revenues, Cost of Revenue, Sales & Marketing. Por owner: las mismas líneas reagrupadas por owner de negocio';
    mid.appendChild(row('Escenario', [base, el('span', 'pa-il', 'comparado contra'), goal]));
    mid.appendChild(row('Abrir por', [cols]));
    mid.appendChild(row('Mostrar', [show, orgBox, el('span', 'pa-il', 'Estructura P&L'), fmt]));
    mid.appendChild(row('Formato', [el('span', 'pa-il', 'Unidades'), scale, el('span', 'pa-il', 'Decimales'), decG]));
    mid.appendChild(row('Filtrar', [pais, prod, per, clear]));

    Array.prototype.forEach.call(top.children, function (c) { c.style.display = 'none'; });   // lo viejo (toggles originales, etiquetas, "+ Filtros")
    var panel = el('div', 'pa-panel');
    panel.appendChild(left);
    panel.appendChild(mid);
    top.appendChild(panel);
    var ofb = document.querySelector('.ofb');
    if (ofb) left.insertBefore(ofb, left.children[1]);
    else whenOfb(function (b) { left.insertBefore(b, left.children[1]); });
    if (oldBox && oldBox !== hdr && !oldBox.children.length) oldBox.remove();

    // Tooltip de Organic con la nota del dashboard (_syncOrganicUI_ la escribe: lo llaman el toggle, el Goal y la respuesta del servidor)
    function syncOrgTip() {
      var on = typeof W._orgOn_ === 'function' ? W._orgOn_() : !!W._epmOrganic;
      orgBox.title = orgNote.textContent || (on ? '' : 'Nominal: USD a tipo de cambio real de cada mes');
    }
    if (typeof W._syncOrganicUI_ === 'function') {
      var origSync = W._syncOrganicUI_;
      W._syncOrganicUI_ = function () { var r = origSync.apply(this, arguments); syncOrgTip(); return r; };
    }
    syncOrgTip();
  });

  // La caja Filtrar… se monta sola (filter-box.js, cuando existe País): si llegó después del panel, se la pasa a la columna izquierda
  function whenOfb(cb) {
    var n = 0, t = setInterval(function () {
      var b = document.querySelector('.ofb');
      if (b || ++n > 100) { clearInterval(t); if (b) cb(b); }
    }, 100);
  }

  // ── Decimales: 0 / 1 / 2 en los montos (antes fijo: 1 en M, 0 en K / Enteros y en Orders). Separador de miles "," y decimal ".",
  // como el Hub de conso (antes K / Enteros usaban "." de miles y "123.456K" se leía como decimales). Orders sigue en K.
  var DEC = 1;
  try { var dv = localStorage.getItem('pa-dec'); if (dv === '0' || dv === '1' || dv === '2') DEC = +dv; } catch (e) { /* sin storage */ }
  function grp(s) { var p = s.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.'); }
  function setDec(n) {
    DEC = n;
    try { localStorage.setItem('pa-dec', String(n)); } catch (e) { /* sin storage */ }
    [0, 1, 2].forEach(function (k) { var b = $('pa-dec-' + k); if (b) b.classList.toggle('prd-active', k === n); });
    if (typeof W._refreshBGViews_ === 'function') W._refreshBGViews_();
  }
  document.addEventListener('DOMContentLoaded', function () {
    if (typeof W.fmtMM !== 'function' || typeof W.fmtKK !== 'function') return;
    W.fmtMM = function (v) {
      if (v === null || v === undefined || isNaN(v)) return '—';
      if (W._numScale === 'K') return grp((v / 1e3).toFixed(DEC)) + 'K';
      if (W._numScale === 'raw') return grp((+v).toFixed(DEC));
      return grp((v / 1e6).toFixed(DEC)) + 'M';
    };
    W.fmtKK = function (v) { return (v === null || v === undefined || isNaN(v)) ? '—' : grp((v / 1e3).toFixed(DEC)) + 'K'; };
  });

  // Limpiar: país, producto y período (no toca escenario, columnas ni Organic)
  function limpiar() {
    ['ms-cont-pais', 'ms-cont-producto'].forEach(function (id) {
      var w = $(id);
      if (!w) return;
      w.querySelectorAll('.ms-option input').forEach(function (c) { c.checked = false; });
      var all = w.querySelector('input[value="__all__"]');
      if (all) all.checked = true;
      if (typeof W.updateMsLabel === 'function') W.updateMsLabel(id);
    });
    W._bgPeriodSel = null;
    if (typeof W.renderBGPeriodChips_ === 'function') W.renderBGPeriodChips_();
    if (typeof W.debouncedFetchBG === 'function') W.debouncedFetchBG();
  }

  // "i" al lado de Refrescar: mueve adentro el cuadro de YaVas (con su id: la sección B2B2C lo sigue ocultando) y las definiciones de
  // los escenarios (lo que sigue al <br> de #epm-scenario-note, una por renglón). En la página queda la primera línea de la nota.
  function infoButton() {
    var refresh = document.querySelector('header .btn-refresh[onclick*="refreshData"]'), note = $('epm-scenario-note'), disc = $('cont-disclaimer');
    if (!refresh || !note || !disc || document.querySelector('.pa-info')) return;
    var info = el('div', 'pa-info');
    info.innerHTML = '<button type="button" class="pa-info-btn" aria-label="Cómo leer este tablero" title="Cómo leer este tablero" aria-expanded="false">i</button>' +
      '<div class="pa-info-pop" role="dialog" aria-label="Cómo leer este tablero"><span class="pa-lbl">Escenarios</span><ul class="pa-info-defs"></ul></div>';
    var pop = info.querySelector('.pa-info-pop'), ul = info.querySelector('ul'), btnI = info.querySelector('button');
    var span = note.querySelector('span:not(.cont-disclaimer-icon)'), br = span && span.querySelector('br');
    if (br) {
      var tmp = document.createElement('div');
      while (br.nextSibling) tmp.appendChild(br.nextSibling);
      br.remove();
      tmp.innerHTML.split(/\s*&nbsp;·&nbsp;\s*/).forEach(function (h) {
        if (!h.trim()) return;
        var li = document.createElement('li');
        li.innerHTML = h.trim();
        ul.appendChild(li);
      });
    }
    if (!ul.children.length) pop.removeChild(pop.firstChild);
    pop.appendChild(disc);
    refresh.parentNode.insertBefore(info, refresh);
    function setOpen(on) { info.classList.toggle('open', on); btnI.setAttribute('aria-expanded', on ? 'true' : 'false'); }
    btnI.addEventListener('click', function (e) { e.stopPropagation(); setOpen(!info.classList.contains('open')); });
    document.addEventListener('click', function (e) { if (!e.target.closest('.pa-info')) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
  }
})();
