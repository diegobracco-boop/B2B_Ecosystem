/* "Slides mensuales" del P&L Dashboard (Hub) en Ownia (2026-10-26). La inyecta server/index.js en el
 * Hub (`layout` en server/modules.js); se abre desde la pestaña "Slides mensuales" (botón #nav-slides
 * de Dashboard_B2B_WLs/dashboard.html, en PRIMARY de hub-layout.js).
 *
 * ORDEN VIGENTE (2026-12-07, Diego: equipos separados por director / VP en API y HTML), por secciones con carátula:
 *   General (Portada · H2 vs H1 · H2 vs H1 100% Budget · Resultados · Proyección vs Budget / Forecast) · White Labels (B2B2C mensual,
 *   NR por trimestre ×4, B2B2C, NR y OC contable, NR y FVM Managerial, FVM vs OC) · B2B, API + HTML (Results, levers, P&L H2 por quarter,
 *   OC Bridge Q3 / Q4) · B2B API (Evolution, mensual vs Budget, por región, NR y OC contable, NR y FVM Managerial RI, P&L H2) ·
 *   B2B HTML (lo mismo sin la de segmentos). Ver slidesHtml / b2bSections. La numeración de abajo es la del orden anterior.
 *
 * El mismo deck todos los meses, con el formato de "Business Performance B2B/B2B2C vs Budget":
 * detalle del mes que cerró y las comparaciones. Se elige el mes cerrado arriba; las slides de
 * resultados muestran el acumulado del FY (YTD; con septiembre cerrado = H1) y el mes.
 *   1 Portada · 2 H2 vs H1 (public/hub-h2h1.js) · 3 Evolución B2B MAY · 4 B2B2C mensual vs Budget ·
 *   5 Evolución B2B MIN · 6 Resultados por negocio · 7 B2B2C + highlights · 8 B2B ·
 *   9 B2B + business levers · 10 B2B MIN por región · 11 B2B MAY por región ·
 *   12-13 Proyección (mes siguiente, los Q que faltan y el semestre) vs Budget y vs Forecast BTB, en cards.
 *   Después de la 2: "H2 vs H1 · 100% Budget" (public/hub-h2h1.js, slideBudgetHtml).
 *   Después de la 4 (2026-11-27): "B2B2C NR por trimestre" × Total / Hispa / Brasil / México-US, slide del Daily embebida
 *   (<base>/daily?embed=flow&slide=b2b2c_nrq-<región>, public/daily-flow-nrq.js): existentes / nuevas / TBD, real + proyección vs Budget.
 *   Después: B2B-MAY mensual vs Budget, el mismo formato con NR y OC contable por segmento de
 *   API (Hoteles Brasil · Hoteles Globales · Flights & Dest. Serv. · Hoteles Argentina · Rest of Countries, ver MAY_Q).
 *   La 4 es la portada "B2B2C — Resumen mensual (OC)" del Flow del Daily a pantalla completa
 *   (<base>/daily?embed=b2b2c-cover, public/daily-embed.js): NR total del contable (&nrc=…; Hunting / TBD
 *   del Datalake y Farming por diferencia), FVM Farming / Hunting / TBD del
 *   Datalake, OC del contable, tablas H1 / H2. El "at risk" del título lo calcula esa página (NR) y
 *   el OC se estima con el margen OC/NR del Budget H2 de B2B2C del contable (&ocm=).
 *   Switch "COI Brasil" del deck (default Excluir): afecta esa slide (&coibr=) y el FVM gestional de la sección EVOLUTIVO MENSUAL.
 *   Después de "Proyección vs Forecast BTB": NR y OC mensual CONTABLE vs Budget y LY de White Labels, API y HTML (sOcMonthly) y después la
 *   sección "EVOLUTIVO MENSUAL · Managerial Information" (2026-11-30, Diego): carátula y NR y FVM mensual del P&L GESTIONAL de las mismas
 *   tres (sMgrMonthly, getData de P&L Managerial; B2B por RI). Desde el 2026-12-01 van las dos versiones. Barras baseline (real + Run
 *   Rate) vs Budget y LY por mes, YoY debajo, columna FY.
 *   Después: "B2B2C FVM vs OC" (sFvmOc, getFvmOcBridge del Hub): mes cerrado + 2 de Run Rate, FVM y OC vs año anterior y el puente del Δ OC.
 *   Al final (2026-11-03): las slides de "Mis slides" marcadas "Agregar al final del Flow mensual" (inFlow, de cualquier
 *   dueño), con el render de public/hub-builder.js (OwniaBuilder.flowSlides). Van al final para no correr los índices
 *   de las slides fijas.
 *   Sección B2B (2026-11-25, para el VP comercial; switch "Sección: Todo | B2B" del deck, &seccion=b2b en el link): portada, P&L H2 por quarter
 *   (Q3 · Q4 · H2) y debajo H1 · H2 · FY de B2B, API (MAY) y HTML (MIN) en cards GB / NR / OC vs Budget y YoY (sB2BPnl), y el OC Bridge Q3 / Q4
 *   del P&L Accounting (sB2BBridge: getEPMB2BCountryDetail de ese módulo + public/oc-bridge.js, Budget → palancas por región, incentivos
 *   regionales, marketing, costos fijos, resto → Baseline). Con "Todo" va después de "B2B2C FVM vs OC"; con "B2B" el deck es solo eso.
 *   (Pendiente: Status OKRs.)
 *
 * Datos: getAllData del Hub (los mismos números que el resto del dashboard) — `evo` trae los 12
 * meses de real (cerrado + Run Rate), Budget, año pasado y el YoY (organic si corresponde). Un pedido
 * por negocio y, para las regiones, uno por negocio × región (filtro de país). Respeta Organic.
 * Textos (desafíos, highlights, business levers): borrador automático con los datos, editable en
 * pantalla y guardado para todo el equipo por mes (/notes/hub/slides-AAAA-MM, server/notes-store.js).
 * Presentar: pantalla completa con flechas. PDF: imprimir (una slide por página).
 */
(function () {
  'use strict';

  var W = 1280, H = 720;
  var MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  var MES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var SEG = {
    total: { lob: 'all', name: 'TOTAL' }, b2b2c: { lob: 'b2b2c', name: 'B2B2C' }, b2b: { lob: 'b2b', name: 'B2B' },
    min: { lob: 'b2b', canal: 'min', name: 'B2B HTML' }, may: { lob: 'b2b', canal: 'may', name: 'B2B API' },   // nombres API / HTML desde 2026-12-07 (antes MAY / MIN)
  };
  var REG = [['glob', 'Globales', 'other countries'], ['bra', 'Brasil', 'brasil'], ['mex', 'Mexico', 'mexico'],
    ['hisp', 'Hispa', 'argentina|chile|colombia|peru|ecuador']];
  var cache = {};
  // Modo embebido (módulo Flow): <base>/hub?slides=1&embedded=1. Sin la barra del Hub ni el botón de volver, y avisa al padre en qué slide está.
  var EMB = /[?&]embedded=1\b/.test(location.search);
  // "Enviar a Google Slides" de las Slides cierre de mes no va en Ownia (2026-10-28): se reemplaza por "Descargar PPTX" del módulo Flow. En Apps Script sigue igual.
  var embCss = document.createElement('style');
  embCss.textContent = '#cierre-export-btn{display:none!important}' + (EMB ? '#ownia-hubnav,.hs-close{display:none!important}' : '');
  (document.head || document.documentElement).appendChild(embCss);
  // B2B-MAY (API) por segmento, del contable: pedidos por país × producto y los segmentos salen por
  // suma / resta (el filtro de producto del Hub toma un solo valor). Sin solapamientos:
  //   Hoteles Brasil = brasil × hotels · Hoteles Globales = other countries × hotels · Flights & Dest. Serv. = flights + dest. serv. (todos los países)
  //   Hoteles Argentina = argentina sin flights / dest. serv. (en la práctica es todo hotels; se llamaba "Argentina" hasta 2026-10-29)
//   · Rest of Countries = el resto del canal.
  var MAY_Q = [['mq_hb', 'brasil', 'hotels'], ['mq_hg', 'other countries', 'hotels'], ['mq_fl', 'all', 'flights'], ['mq_ds', 'all', 'dest. serv.'],
    ['mq_ar', 'argentina', 'all'], ['mq_arfl', 'argentina', 'flights'], ['mq_ards', 'argentina', 'dest. serv.']];
  var MAY_SEGS = [
    { k: 'hb', lbl: 'API Hoteles Brasil', c: '#550fed', p: '#b7a2f8' },
    { k: 'hg', lbl: 'API Hoteles Globales', c: '#c2187a', p: '#eba6cf' },
    { k: 'fd', lbl: 'API Flights & Dest. Serv.', c: '#0f9d8a', p: '#9fd9d0' },
    { k: 'ar', lbl: 'API Hoteles Argentina', c: '#f08c1a', p: '#f8cc98' },
    { k: 'rc', lbl: 'API Rest of Countries', c: '#3d7be0', p: '#a9c6f2' },
  ];
  var panel = null, state = { month: null, data: null, notes: {}, cur: 0, coibr: 'excl' };
  // deck: 'mensual' (Slides mensuales) | 'rr' (Flow Run Rate 99%, 2026-12-11, Diego: el deck "RR - Dic Marzo" armado con los datos
  // de la app; <base>/hub?slides=1&deck=rr[&embedded=1], ver rrSlidesHtml). Mismo visor, notas en /notes/hub/slides-rr-AAAA-MM.
  state.deck = /[?&]deck=rr\b/.test(location.search) ? 'rr' : 'mensual';
  var RR = state.deck === 'rr';
  // El deck de Google Slides que reemplaza (link "Deck original" de la barra)
  var RR_GDECK = 'https://docs.google.com/presentation/d/10wE_bUSCT5lAEcaPccg1yJ2MfVcO972guouGWSIMJyU/edit';   // coibr: COI Brasil de la slide del Daily (Excluir, como el Daily)
  // outDetail: en las slides de Proyección, el detalle del mes siguiente y de cada Q debajo del semestre (Diego 2026-10-29:
  // por defecto sin detalle; el switch "Detalle Q" lo agrega). Se recuerda en el navegador.
  try { state.outDetail = localStorage.getItem('hs-outdetail') === '1'; } catch (e) { state.outDetail = false; }
  // section: 'all' (todo el deck) | 'b2b' (solo la sección B2B). Se recuerda en el navegador; &seccion=b2b en el link la fuerza.
  try { state.section = localStorage.getItem('hs-section') === 'b2b' ? 'b2b' : 'all'; } catch (e) { state.section = 'all'; }
  var secQ = /[?&]seccion=(b2b|all)\b/.exec(location.search);
  if (secQ) state.section = secQ[1];

  // ── Datos ──────────────────────────────────────────────────────────────────────────────────
  function organicOn() { var st = window._state; return !!(st && st.organic); }
  function lastClosed() { var st = window._state; return (st && st.filters && st.filters.lastActuals) || null; }
  function fyPeriods() {
    var st = window._state, p = st && st.filters && st.filters.periods;
    if (p && p.length) return p.slice(0, 12);
    var y = typeof window.fyEndYear_ === 'function' ? window.fyEndYear_() : 2027, out = [];
    for (var i = 0; i < 12; i++) { var m = ((i + 3) % 12) + 1; out.push((i < 9 ? y - 1 : y) + '-' + (m < 10 ? '0' : '') + m); }
    return out;
  }
  // Forecast = "Forecast - Bridge to budget" (fcSource 'btb') para las slides de proyección. Con Organic,
  // goal 'forecast': real a TC Budget (igual que con 'budget') y el BTB también a TC Budget.
  function params(extra) {
    var m = state.month;
    return { lob: extra.lob, pais: extra.pais || 'all', producto: extra.producto || 'all', canal: extra.canal || 'all', desde: m, hasta: m,
      baselineSource: 'baseline', fcSource: 'btb', organic: organicOn() ? 'forecast' : '' };
  }
  // Todas las series en UN pedido (getSlidesEvo del Hub: lee los JSON una vez; getAllData por
  // combinación tardaba ~2,5 min en frío).
  function callEvo(list) {
    var key = JSON.stringify(list);
    if (cache[key]) return Promise.resolve(cache[key]);
    return new Promise(function (resolve, reject) {
      window.google.script.run.withSuccessHandler(function (r) { cache[key] = r; resolve(r); }).withFailureHandler(reject).getSlidesEvo(list);
    });
  }
  // {gb|nr|oc: {act, bud, ly, yoyN}[12]} desde result.evo (12 meses del FY)
  function series(result) {
    var out = {}, evo = result && result.evo;
    ((evo && evo.metrics) || []).forEach(function (m) {
      out[m.id] = (m.actuals || []).map(function (a, i) {
        // actualsYoY (real a TC Actuals LY) viene solo con Organic; sin Organic el YoY es real vs LY nominal
        return { act: a || 0, bud: (m.budget || [])[i] || 0, fc: (m.forecast || [])[i] || 0, ly: (m.lastYear || [])[i] || 0, yoyN: m.actualsYoY ? m.actualsYoY[i] : (a || 0),
          rr: (m.runRate || [])[i] || 0 };
      });
    });
    return out;
  }
  function agg(arr, idx) {
    var o = { act: 0, bud: 0, fc: 0, ly: 0, lrr: 0, yoyN: 0, yoyOk: true };
    idx.forEach(function (i) {
      var x = arr && arr[i]; if (!x) return;
      o.act += x.act; o.bud += x.bud; o.fc += x.fc || 0; o.ly += x.ly; o.lrr += x.lrr || 0;
      if (x.yoyN == null || !isFinite(x.yoyN)) o.yoyOk = false; else o.yoyN += x.yoyN;
    });
    o.yoy = o.ly > 0 && o.yoyOk ? (o.yoyN / o.ly - 1) * 100 : NaN;
    o.vsAbs = o.act - o.bud;
    o.vsPct = o.bud ? (o.act / o.bud - 1) * 100 : NaN;
    return o;
  }
  function range(a, b) { var o = []; for (var i = a; i <= b; i++) o.push(i); return o; }

  var RR_SEGS = ['min', 'may', 'b2b2c', 'total'];
  // Flow Run Rate 99%, Main Country/Product Trend (sRrMix): [clave, canal, país(es), producto]
  var RR_MIX_REQ = [['mx_hbp', 'min', 'brasil', 'packages general'], ['mx_hbh', 'min', 'brasil', 'hotels'], ['mx_hbf', 'min', 'brasil', 'flights'],
    ['mx_hmx', 'min', 'mexico'], ['mx_hnm', 'min', 'argentina|colombia'], ['mx_abr', 'may', 'brasil'], ['mx_amx', 'may', 'mexico'], ['mx_agl', 'may', 'other countries']];
  function loadAll() {
    var keys = [], list = [];
    Object.keys(SEG).forEach(function (k) { keys.push(k); list.push(params(SEG[k])); });
    if (RR) {
      RR_SEGS.forEach(function (k) { var p = params(SEG[k]); p.rrSource = 'lrr'; keys.push('lrr_' + k); list.push(p); });
      RR_MIX_REQ.forEach(function (r) { keys.push(r[0]); list.push(params({ lob: 'b2b', canal: r[1], pais: r[2], producto: r[3] })); });
      if (!organicOn()) ['b2b2c', 'may', 'min'].forEach(function (k) { var p = params(SEG[k]); p.organic = 'forecast'; keys.push('org_' + k); list.push(p); });
      return callEvo(list).then(function (res) {
        var d = {};
        keys.forEach(function (k, i) { d[k] = { s: series(res[i]), raw: res[i] }; });
        // x.lrr = Last Run Rate del mes (reales antes del último cierre + la ronda anterior del RR)
        RR_SEGS.forEach(function (k) {
          Object.keys(d[k].s).forEach(function (mk) {
            var l = d['lrr_' + k].s[mk] || [];
            d[k].s[mk].forEach(function (x, i) { x.lrr = l[i] ? l[i].rr : 0; });
          });
        });
        return d;
      });
    }
    ['min', 'may'].forEach(function (c) {
      REG.forEach(function (r) { keys.push(c + '_' + r[0]); list.push(params({ lob: 'b2b', canal: c, pais: r[2] })); });
    });
    MAY_Q.forEach(function (q) { keys.push(q[0]); list.push(params({ lob: 'b2b', canal: 'may', pais: q[1], producto: q[2] })); });
    // Títulos de NR y OC mensual contable (sOcMonthly): siempre con crecimiento orgánico. Con Organic apagado se piden aparte las
    // tres series con Organic (mismo pedido); con Organic prendido, se usan las del deck.
    if (!organicOn()) ['b2b2c', 'may', 'min'].forEach(function (k) { var p = params(SEG[k]); p.organic = 'forecast'; keys.push('org_' + k); list.push(p); });
    return callEvo(list).then(function (res) {
      var d = {};
      keys.forEach(function (k, i) { d[k] = { s: series(res[i]), raw: res[i] }; });
      return d;
    });
  }

  // ── Formato ────────────────────────────────────────────────────────────────────────────────
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function m1(v) { var m = v / 1e6; return (m < 0 ? '−' : '') + Math.abs(m).toFixed(1); }
  function money(v) { var m = v / 1e6; return (m < 0 ? '−' : '+') + '$' + Math.abs(m).toFixed(1) + 'M'; }
  function pc(v, d) { return isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 0 : d) + '%' : 'n/d'; }
  function cls(v) { return !isFinite(v) ? '' : v >= 0 ? 'hs-up' : 'hs-dn'; }
  // Desvío vs objetivo con el código del deck de RR (2026-12): verde a favor, ámbar en contra hasta −5%, rojo de ahí para abajo.
  function clsVs(d, p) { return !isFinite(d) ? '' : d >= 0 ? 'hs-up' : isFinite(p) && Math.abs(p) < 5 ? 'hs-warn' : 'hs-dn'; }
  function monthLabel(ym) { var p = ym.split('-'); return MES[+p[1] - 1] + " '" + p[0].slice(2); }
  function fyTag() { var p = fyPeriods(); return "FY'" + p[11].slice(2, 4); }
  function closedIdx() { return fyPeriods().indexOf(state.month); }
  function ytdLabel() {
    var ci = closedIdx(), p = fyPeriods();
    if (ci === 5) return "H1'" + p[11].slice(2, 4);
    if (ci === 11) return fyTag();
    return 'YTD ' + MES[+p[0].slice(5) - 1] + '–' + monthLabel(state.month);
  }

  // Celda de resultados: YTD grande + línea del mes
  function kcell(arr) {
    var ci = closedIdx(), y = agg(arr, range(0, ci)), m = agg(arr, [ci]);
    return '<div class="hs-k"><div class="hs-kv">' + m1(y.act) + '</div>' +
      '<div class="hs-ky ' + cls(y.yoy) + '">' + pc(y.yoy) + ' YoY</div>' +
      '<div class="hs-kb ' + clsVs(y.vsAbs, y.vsPct) + '">' + money(y.vsAbs) + ' (' + pc(y.vsPct) + ') vs Budget</div>' +
      '<div class="hs-km">' + MES[+state.month.slice(5) - 1] + ': ' + m1(m.act) + ' · <span class="' + cls(m.yoy) + '">' + pc(m.yoy) + ' YoY</span> · ' +
        '<span class="' + cls(m.vsAbs) + '">' + money(m.vsAbs) + '</span> vs Bud</div></div>';
  }
  var ROWS = [['gb', 'Gross Bookings', 'USD $M'], ['nr', 'Net Revenues', 'USD $M'], ['oc', 'Operating Contribution', 'USD $M']];
  // band: barra gris con el período sobre las columnas y la etiqueta Organic en la esquina (formato del deck de RR)
  function orgTag() { return organicOn() ? '<span class="hs-org">Organic</span>' : '<span class="hs-org hs-nom">USD nominal</span>'; }
  function gridTop(cols, band) {
    return '<div class="hs-g" style="grid-template-columns:170px repeat(' + cols.length + ',1fr)">' +
      (band ? '<div class="hs-gc">' + orgTag() + '</div><div class="hs-gband" style="grid-column:span ' + cols.length + '">' + band + '</div><div></div>' : '<div></div>') +
      cols.map(function (c) { return '<div class="hs-gh">' + esc(c.name) + '</div>'; }).join('');
  }
  function grid(cols, band) {
    var head = gridTop(cols, band);
    var body = ROWS.map(function (r) {
      return '<div class="hs-gl"><b>' + r[1] + '</b><span>' + r[2] + '</span></div>' +
        cols.map(function (c) { return kcell(c.s[r[0]]); }).join('');
    }).join('');
    return head + body + '</div>';
  }
  // Formato del deck de Run Rate (2026-12, "RR - Dic Marzo"): título Rubik violeta, línea fina a todo el ancho, logo de franjas
  // arriba a la derecha, nota al pie abajo a la izquierda y número de slide abajo a la derecha (lo pone framesHtml).
  var STRIPES = (function () {
    var w = [44, 52, 58, 62, 66, 68, 70, 70, 68, 64, 58, 50], s = '<svg class="hs-logo" viewBox="0 0 72 70" aria-label="despegar">' +
      '<defs><linearGradient id="hs-stg" x1="0" x2="1"><stop offset="0" stop-color="#4300d2"/><stop offset=".55" stop-color="#6a3cf0"/><stop offset="1" stop-color="#c9c9d1"/></linearGradient></defs>';
    w.forEach(function (x, i) { s += '<rect x="' + (72 - x) + '" y="' + (i * 5.8) + '" width="' + x + '" height="3.4" rx="1.2" fill="url(#hs-stg)"/>'; });
    return s + '</svg>';
  })();
  function head(title, sub, noTag) {
    return '<div class="hs-head"><div class="hs-title">' + title + '</div>' + STRIPES + '</div>' +
      '<div class="hs-tags">' + (noTag ? '' : orgTag()) + (sub ? '<span class="hs-per">' + sub + '</span>' : '') + '</div>';
  }
  function foot() {
    // Pie del deck de RR: "Valores en USD orgánicos, FY'27 a FX budget. Crecimientos YoY a FX de FY'26"
    if (RR) return '<div class="hs-foot">' + (organicOn() ? 'Valores en USD orgánicos, ' + fyTag() + ' a FX Budget · crecimientos YoY a FX de FY\'' + (+fyTag().slice(3) - 1) : 'Valores en USD nominales · ' + fyTag()) +
      ' · real hasta ' + monthLabel(state.month) + ' + Run Rate</div>';
    return '<div class="hs-foot">Valores en USD ' + (organicOn() ? 'orgánicos (TC Budget)' : 'nominales') + ' · ' + fyTag() + ' · cierre ' + monthLabel(state.month) + '</div>';
  }

  // ── Notas (borrador automático + editable y guardado) ───────────────────────────────────────
  function noteBox(field, title, draft) {
    var n = state.notes[field], text = n ? n.text : draft;
    var meta = n ? 'Editado por ' + esc(String(n.by || '').replace(/@.*/, '')) + ' · ' + new Date(n.at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
      : 'Borrador automático' + (state.canEdit ? ' · hacé clic para editar' : '');
    // Solo el equipo B2B edita estos textos (noteEditors 'slides-*' del Hub); el resto los ve de solo lectura.
    return '<div class="hs-note"><div class="hs-nt">' + title + '</div>' +
      '<div class="hs-nx' + (n ? '' : ' hs-draft') + '"' + (state.canEdit ? ' contenteditable="true"' : '') + ' spellcheck="false" data-field="' + field + '">' + esc(text).replace(/\n/g, '<br>') + '</div>' +
      '<div class="hs-nm">' + meta + '</div></div>';
  }
  // /hub-drive = el respaldo con Drive (también sirve para revisar en local, donde no hay consolidador)
  function basePath() { return location.pathname.replace(/\/hub(-drive)?(\/.*)?$/, ''); }
  function scope() { return (RR ? 'slides-rr-' : 'slides-') + state.month; }
  function loadNotes() {
    return fetch(basePath() + '/notes/hub/' + scope(), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : { notes: {} }; })
      .then(function (j) { state.notes = j.notes || {}; state.canEdit = j.canEdit !== false; })
      .catch(function () { state.notes = {}; state.canEdit = false; });
  }
  function saveNote(el) {
    var field = el.getAttribute('data-field'), text = el.innerText.replace(/ /g, ' ').trim();
    var meta = el.parentNode.querySelector('.hs-nm');
    meta.textContent = 'Guardando…';
    fetch(basePath() + '/notes/hub/' + scope(), {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'google.script.run' },
      body: JSON.stringify({ field: field, text: text }),
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.status); return j.note; }); })
      .then(function (n) {
        state.notes[field] = n;
        var bw = el.closest && el.closest('[data-rbridge]');
        if (bw) { bw.innerHTML = rrBridgeInner(bw.getAttribute('data-rbridge')); return; }
        el.classList.remove('hs-draft'); meta.textContent = 'Guardado · ' + String(n.by || '').replace(/@.*/, ''); })
      .catch(function (e) { meta.textContent = 'No se pudo guardar: ' + (e.message || e); });
  }

  // Borradores con los datos
  function drivers(list) {
    return list.map(function (x) { return { name: x.name, o: agg(x.s.oc, range(0, closedIdx())), n: agg(x.s.nr, range(0, closedIdx())) }; })
      .sort(function (a, b) { return Math.abs(b.o.vsAbs) - Math.abs(a.o.vsAbs); })
      .map(function (x) { return x.name + ': ' + money(x.o.vsAbs) + ' OC' + pcIf(x.o) + ' y ' + money(x.n.vsAbs) + ' NR' + pcIf(x.n) + ' vs Budget.'; });
  }
  // % vs Budget solo si se puede leer: Budget positivo y desvío razonable (si no, "−743%" confunde).
  function pcIf(o) { return o.bud > 0 && Math.abs(o.vsPct) < 200 ? ' (' + pc(o.vsPct) + ')' : ''; }
  function regions(c) { return REG.map(function (r) { return { name: r[1], s: state.data[c + '_' + r[0]].s }; }); }
  function h2Draft(c) {
    var s = state.data[c].s, h2 = range(6, 11), n = agg(s.nr, h2), o = agg(s.oc, h2), n1 = agg(s.nr, range(0, 5)), nb1 = n1.bud;
    return 'H2: el Run Rate da NR ' + money(n.vsAbs) + ' (' + pc(n.vsPct) + ') y OC ' + money(o.vsAbs) + ' (' + pc(o.vsPct) + ') vs Budget.\n' +
      'El Budget pide un H2 ' + pc((n.bud / n1.act - 1) * 100) + ' de NR sobre el H1 real (H1 ' + pc((n1.act / nb1 - 1) * 100) + ' vs su Budget).\n' +
      drivers(regions(c)).slice(0, 2).join('\n');
  }

  // ── Slides ─────────────────────────────────────────────────────────────────────────────────
  function sCover() {
    var p = state.month.split('-');
    return coverHtml('Business Performance', 'B2B / B2B2C vs Budget', MES_EN[+p[1] - 1] + ' ' + p[0] + ' close · ' + ytdLabel());
  }

  // Gráfico mensual: real (cerrado oscuro / Run Rate claro) vs Budget, % GB arriba, YoY y Δ pp abajo
  function evoChart(title, s, metric) {
    var a = s[metric], g = s.gb, ci = closedIdx(), cw = 64, x0 = 70, Wc = x0 + 12 * cw + 10;
    var top = 70, base = 220, lineY0 = 18, lineY1 = 52;
    var max = Math.max.apply(null, a.map(function (x) { return Math.max(x.act, x.bud, 0); })) || 1;
    var ratio = a.map(function (x, i) { return g[i] && g[i].act ? x.act / g[i].act * 100 : NaN; });
    var rlo = Math.min.apply(null, ratio.filter(isFinite)), rhi = Math.max.apply(null, ratio.filter(isFinite));
    var ry = function (v) { return rhi === rlo ? (lineY0 + lineY1) / 2 : lineY1 - (v - rlo) / (rhi - rlo) * (lineY1 - lineY0); };
    var svg = '<svg viewBox="0 0 ' + Wc + ' 290" class="hs-ev">';
    var pts = [];
    a.forEach(function (x, i) {
      var cx = x0 + i * cw, ha = Math.max(x.act, 0) / max * (base - top), hb = Math.max(x.bud, 0) / max * (base - top);
      svg += '<rect x="' + (cx + 8) + '" y="' + (base - ha).toFixed(1) + '" width="22" height="' + ha.toFixed(1) + '" rx="2" fill="' + (i <= ci ? '#5b4fe0' : '#a99ff2') + '"/>';
      svg += '<rect x="' + (cx + 32) + '" y="' + (base - hb).toFixed(1) + '" width="22" height="' + hb.toFixed(1) + '" rx="2" fill="#d9dbe0"/>';
      svg += '<text x="' + (cx + 19) + '" y="' + (base - ha - 4).toFixed(1) + '" class="hs-evv">' + m1(x.act) + '</text>';
      svg += '<text x="' + (cx + 43) + '" y="' + (base - hb - 4).toFixed(1) + '" class="hs-evb">' + m1(x.bud) + '</text>';
      svg += '<text x="' + (cx + 31) + '" y="' + (base + 15) + '" class="hs-evm">' + monthLabel(fyPeriods()[i]).replace(" '", "'") + '</text>';
      var yoy = x.ly > 0 && x.yoyN != null ? (x.yoyN / x.ly - 1) * 100 : NaN;
      var lyr = g[i] && g[i].ly ? x.ly / g[i].ly * 100 : NaN, dpp = ratio[i] - lyr;
      svg += '<text x="' + (cx + 31) + '" y="' + (base + 36) + '" class="hs-evc ' + cls(yoy) + '">' + pc(yoy) + '</text>';
      svg += '<text x="' + (cx + 31) + '" y="' + (base + 56) + '" class="hs-evc ' + cls(dpp) + '">' + (isFinite(dpp) ? (dpp >= 0 ? '+' : '−') + Math.abs(dpp).toFixed(1) + 'pp' : 'n/d') + '</text>';
      if (isFinite(ratio[i])) pts.push([cx + 31, ry(ratio[i]), ratio[i]]);
    });
    svg += '<polyline fill="none" stroke="#8b80f0" stroke-width="2" points="' + pts.map(function (p) { return p[0] + ',' + p[1].toFixed(1); }).join(' ') + '"/>';
    pts.forEach(function (p) {
      svg += '<circle cx="' + p[0] + '" cy="' + p[1].toFixed(1) + '" r="3.5" fill="#fff" stroke="#5b4fe0" stroke-width="2"/>' +
        '<text x="' + p[0] + '" y="' + (p[1] - 7).toFixed(1) + '" class="hs-evp">' + p[2].toFixed(1) + '%</text>';
    });
    svg += '<line x1="' + x0 + '" x2="' + (Wc - 10) + '" y1="' + base + '" y2="' + base + '" stroke="#d0d0d8"/>';
    svg += '<text x="4" y="' + (base + 36) + '" class="hs-evl">YoY</text><text x="4" y="' + (base + 56) + '" class="hs-evl">Δ % GB</text>' +
      '<text x="4" y="' + ((lineY0 + lineY1) / 2 + 4) + '" class="hs-evl">' + (metric === 'nr' ? 'NR' : 'OC') + ' % GB</text></svg>';
    return '<div class="hs-evbox"><div class="hs-evt">' + title + ' <span>real cerrado · <i class="hs-lrr"></i>Run Rate · <i class="hs-lbud"></i>Budget</span></div>' + svg + '</div>';
  }
  function evoCards(label, arr) {
    function one(tag, idx, big) {
      var o = agg(arr, idx);
      return '<div class="hs-ec' + (big ? ' hs-ecbig' : '') + '"><span class="hs-ectag">' + tag + '</span><div class="hs-ecv">' + m1(o.act) + '</div>' +
        '<div class="' + cls(o.yoy) + '">' + pc(o.yoy) + ' YoY</div><div class="' + cls(o.vsAbs) + '">' + money(o.vsAbs) + ' (' + pc(o.vsPct) + ')<br>vs Budget</div></div>';
    }
    return '<div class="hs-ecs"><div class="hs-ecl">' + label + ' ' + fyTag() + '</div>' + one('FY', range(0, 11), true) +
      '<div class="hs-ecrow">' + one('H1', range(0, 5)) + one('H2', range(6, 11)) + '</div></div>';
  }
  function sEvolution(c, noteTitle, field) {
    var s = state.data[c].s;
    return head(fyTag().replace("FY'", 'FY ') + ' | ' + SEG[c].name + ' Evolution', 'FY = real + Run Rate · H2 = Run Rate desde ' + monthLabel(fyPeriods()[closedIdx() + 1] || state.month)) +
      '<div class="hs-evo"><div class="hs-evleft">' + evoCards('Net Revenues', s.nr) + evoCards('Operating Contribution', s.oc) + '</div>' +
      '<div class="hs-evmid">' + evoChart('Net Revenue', s, 'nr') + evoChart('Operating Contribution', s, 'oc') + '</div>' +
      '<div class="hs-evright">' + noteBox(field, noteTitle, h2Draft(c)) + '</div></div>' + foot();
  }
  // Mensual vs Budget y LY (2026-11-03, Diego; rediseño 2026-11-27; desde 2026-11-30 NR y FVM gestional, ver sMgrMonthly): una por
  // negocio (White Labels / API / HTML). Dos paneles, Net Revenue arriba y FVM abajo, con tres barras por mes: LY (gris claro), Baseline (violeta
  // Despegar; rayada en los meses de Run Rate) y Budget (violeta claro); negativos debajo de la línea de cero. Debajo de cada
  // panel, el YoY % (real vs LY; con Organic, real a TC LY, igual que el resto del deck). Última columna: el FY. Etiqueta en las tres
  // barras y, debajo, un cuadro de Highlights editable (2026-11-27).
  function yoyOf(x) { return x && x.ly > 0 && x.yoyN != null && isFinite(x.yoyN) ? (x.yoyN / x.ly - 1) * 100 : NaN; }
  var OM_NAME = { b2b2c: 'White Labels', may: 'API (MAY)', min: 'HTML (MIN)' };
  var OM_C = { ly: '#d9dbe0', base: '#5626e9', bud: '#c4b8f7' };
  function omPanel(c, k, arr, lbl, ci, P, gbArr) {
    // arr de 12 meses (P = períodos AAAA-MM) o de otra cantidad (trimestres del deck de RR: P = etiquetas 'Q1'…)
    // gbArr (opcional, 2026-12-11 Diego): GB de cada período; agrega el % GB arriba de la etiqueta de cada barra y en el FY
    var pg = function (v, g) { return g > 0 && isFinite(v / g) ? (v / g * 100).toFixed(1) + '% GB' : ''; };
    var n = arr.length, Wc = 1208, x0 = 112, fyW = 116, slot = (Wc - x0 - fyW) / n, top = gbArr ? 44 : 30, bot = 164, Hs = bot + 52, bw = Math.min(n > 6 ? 22 : 58, slot * 0.27);
    var vals = [0]; arr.forEach(function (x) { vals.push(x.act, x.bud, x.ly); });
    var mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals), span = (mx - mn) || 1;
    var dec = Math.max(Math.abs(mx), Math.abs(mn)) < 2e6 ? 2 : 1;
    var fm = function (v) { var m = v / 1e6; return (m < 0 ? '−' : '') + Math.abs(m).toFixed(dec); };
    var pb = mn < 0 ? 14 : 0, y = function (v) { return top + (mx - v) / span * (bot - pb - top); };
    var hid = 'hsh-' + c + '-' + k;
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
      // Etiqueta en las tres barras (2026-11-27, Diego): LY y Budget en gris, Baseline en negrita
      var y0 = y(0);
      var g = gbArr && gbArr[i];
      [[xb - bw - 2, x.ly, 'hs-omb', g && g.ly], [xb, x.act, 'hs-omv', g && g.act], [xb + bw + 2, x.bud, 'hs-omb', g && g.bud]].forEach(function (b) {
        var yv = y(b[1]), neg = b[1] < 0, ty = neg ? Math.max(yv, y0) + 12 : Math.min(yv, y0) - 4, tx = (b[0] + bw / 2).toFixed(1);
        svg += '<text x="' + tx + '" y="' + ty.toFixed(1) + '" class="' + b[2] + '">' + fm(b[1]) + '</text>';
        var p = g ? pg(b[1], b[3]) : '';
        if (p) svg += '<text x="' + tx + '" y="' + (neg ? ty + 12 : ty - 13).toFixed(1) + '" class="hs-ompg">' + p + '</text>';
      });
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (bot + 17) + '" class="hs-omm' + (proj ? ' hs-omrr' : '') + '">' + (/^\d{4}-\d{2}$/.test(P[i]) ? monthLabel(P[i]) : esc(P[i])) + '</text>';
      var v = yoyOf(x);
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (bot + 44) + '" class="hs-omr ' + cls(v) + '">' + (isFinite(v) && Math.abs(v) < 1000 ? pc(v) : 'n/d') + '</text>';
    });
    var fx = Wc - fyW / 2 + 3, fy = agg(arr, range(0, n - 1)), okY = isFinite(fy.yoy) && Math.abs(fy.yoy) < 1000, okB = fy.bud > 0 && isFinite(fy.vsPct);
    var fT = 30;
    svg += '<text x="' + fx + '" y="' + (fT + 8) + '" class="hs-omfh">' + fyTag() + '</text>';
    var fg = gbArr ? agg(gbArr, range(0, n - 1)) : null, fp = function (v, g) { var p = fg ? pg(v, g) : ''; return p ? ' · ' + p : ''; };
    svg += '<text x="' + fx + '" y="' + (fT + 40) + '" class="hs-omfv">' + fm(fy.act) + '</text><text x="' + fx + '" y="' + (fT + 54) + '" class="hs-omfs">Baseline' + fp(fy.act, fg && fg.act) + '</text>';
    svg += '<text x="' + fx + '" y="' + (fT + 80) + '" class="hs-omfb">' + fm(fy.bud) + '</text><text x="' + fx + '" y="' + (fT + 93) + '" class="hs-omfs">Budget' +
      (okB ? ' · <tspan class="' + (fy.vsPct >= 0 ? 'hs-omfu' : 'hs-omfd') + '">' + pc(fy.vsPct) + '</tspan>' : '') + '</text>' +
      (fg ? '<text x="' + fx + '" y="' + (fT + 104) + '" class="hs-omfs">' + pg(fy.bud, fg.bud) + '</text>' : '');
    var ly0 = fg ? 6 : 0;
    svg += '<text x="' + fx + '" y="' + (fT + 116 + ly0) + '" class="hs-omfl">' + fm(fy.ly) + '</text><text x="' + fx + '" y="' + (fT + 128 + ly0) + '" class="hs-omfs">LY' + fp(fy.ly, fg && fg.ly) + '</text>';
    svg += '<text x="' + fx + '" y="' + (bot + 17) + '" class="hs-omm">FY</text>';
    svg += '<text x="' + fx + '" y="' + (bot + 44) + '" class="hs-omr hs-omrb ' + (okY ? cls(fy.yoy) : '') + '">' + (okY ? pc(fy.yoy) : 'n/d') + '</text>';
    svg += '<text x="4" y="' + (bot + 44) + '" class="hs-oml">YoY %</text>';
    svg += '<line x1="4" x2="' + (Wc - fyW) + '" y1="' + (bot + 26) + '" y2="' + (bot + 26) + '" stroke="#ece7fd"/></svg>';
    return svg;
  }
  // Título "inspirador" (2026-11-27, Diego): cuenta lo positivo del crecimiento con el FY = real cerrado + Run Rate (con Organic,
  // real a TC del año anterior). Elige solo, en este orden, la primera historia que dé positiva:
  //   1. NR y FVM crecen y el FVM más rápido · 2. NR crece con racha de 3+ meses cerrados seguidos creciendo · 3. NR crece (+ US$ vs LY)
  //   4. solo el FVM crece · 5. el último mes cerrado crece · 6. los meses de Run Rate crecen. Nunca muestra un YoY negativo; si nada
  //   crece, queda el título descriptivo.
  var OM_SHORT = { b2b2c: 'White Labels', may: 'API', min: 'HTML' };
  function omTitle(n, s, k2, lbl2, ci, siempreOrg) {
    var ok = function (v) { return isFinite(v) && v > 0 && v < 1000; };
    var p = function (v) { return pc(v, v < 10 ? 1 : 0); };
    var org = (siempreOrg || organicOn()) ? ' orgánico' : '';
    var fyN = agg(s.nr, range(0, 11)), fyO = agg(s[k2], range(0, 11)), gN = fyN.yoy, gO = fyO.yoy;
    var streak = 0;
    for (var i = ci; i >= 0; i--) { if (ok(yoyOf(s.nr[i]))) streak++; else break; }
    var lastM = ci >= 0 ? yoyOf(s.nr[ci]) : NaN, rr = agg(s.nr, range(ci + 1, 11)).yoy;
    var usd = fyN.yoyOk ? money(fyN.yoyN - fyN.ly).replace('+$', '+US$ ') : '';
    if (ok(gN) && ok(gO) && gO > gN) return n + ': NR ' + p(gN) + org + ' en el FY y el ' + lbl2 + ' crece aún más (' + p(gO) + ')';
    if (ok(gN) && streak >= 3) return n + ': NR ' + p(gN) + org + ' en el FY, ' + streak + ' meses seguidos creciendo';
    if (ok(gN)) return n + ': NR ' + p(gN) + org + ' en el FY' + (usd ? ' (' + usd + ' vs LY)' : '') + (ok(gO) ? ' · ' + lbl2 + ' ' + p(gO) : '');
    if (ok(gO)) return n + ': el ' + lbl2 + ' crece ' + p(gO) + org + ' en el FY';
    if (ok(lastM)) return n + ': ' + MES[+fyPeriods()[ci].slice(5) - 1].toLowerCase() + ' cerró con NR ' + p(lastM) + org + ' vs LY';
    if (ci < 11 && ok(rr)) return n + ': el Run Rate proyecta NR ' + p(rr) + org + ' vs LY';
    return '';
  }
  // NR y OC mensual CONTABLE vs Budget y LY (2026-11-03; vuelve el 2026-12-01, Diego: el Flow lleva las dos versiones, contable y
  // gestional). Mismo gráfico (omPanel); título con el crecimiento orgánico siempre (con Organic apagado, de las series org_ de loadAll).
  function sOcMonthly(c) {
    var s = state.data[c].s, ci = closedIdx(), P = fyPeriods(), nextM = P[ci + 1];
    var hatch = 'background:repeating-linear-gradient(45deg,' + OM_C.base + ' 0 2px,#efeafd 2px 4.5px);outline:1px solid ' + OM_C.base;
    var desc = fyTag().replace("FY'", 'FY ') + ' | ' + (OM_NAME[c] || SEG[c].name) + ' · NR y OC mensual vs Budget y LY', t = '';
    try { t = omTitle(OM_SHORT[c], (state.data[organicOn() ? c : 'org_' + c] || state.data[c]).s, 'oc', 'OC', ci, true); } catch (e) { console.warn('[hub-slides] título NR y OC mensual:', e); }
    // títulos largos, un poco más chicos para que entren en una línea al lado del logo
    return head(t ? '<span' + (t.length > 52 ? ' style="font-size:25px"' : '') + '>' + esc(t) + '</span>' : desc,
        (t ? desc + ' · ' : '') +
        'Baseline = real cerrado hasta ' + monthLabel(state.month) + (nextM ? ' + Run Rate desde ' + monthLabel(nextM) : '')) +
      '<div class="hs-omleg"><span><i class="hs-omi" style="background:' + OM_C.ly + '"></i>LY</span>' +
      '<span><i class="hs-omi" style="background:' + OM_C.base + '"></i>Baseline · real</span><span><i class="hs-omi" style="' + hatch + '"></i>Baseline · Run Rate</span>' +
      '<span><i class="hs-omi" style="background:' + OM_C.bud + '"></i>Budget</span><span class="hs-omu">USD $M</span></div>' +
      omPanel(c, 'nr', s.nr, 'Net Revenue', ci, P) + omPanel(c, 'oc', s.oc, 'Operating Contribution', ci, P) +
      // Highlights (2026-11-27, Diego): cuadro editable debajo de OC, guardado por mes como el resto de los textos del deck
      '<div class="hs-omhl">' + noteBox('om_' + c + '_highlights', 'Highlights', '') + '</div>' +
      '<div class="hs-otn">YoY = real vs mismo mes del año anterior' + (organicOn() ? ' (Organic: el real a TC del año anterior)' : '') +
      ' · FY = real + Run Rate; Budget % = Baseline / Budget − 1 · n/d: base negativa o cero</div>' + foot();
  }
  // Sección "EVOLUTIVO MENSUAL · Managerial Information" (2026-11-30, Diego): carátula + NR y FVM mensual del P&L GESTIONAL
  // (getData de P&L Managerial, loadMgr) de White Labels, API y HTML, con el mismo gráfico que tenían NR y OC contable. B2B por
  // fecha de reconocimiento (RI), LY incluido (ly_ri del gestional, 2026-11-30); White Labels tiene una sola fecha. Real = meses cerrados del gestional (actual_months).
  function sMgrMonthly(c) {
    var m = state.mg && state.mg[c], P = fyPeriods();
    var desc = fyTag().replace("FY'", 'FY ') + ' | ' + OM_NAME[c] + ' · NR y FVM mensual vs Budget y LY · Managerial' + (c === 'b2b2c' ? '' : ' por RI');
    if (!m || m.error) return '<div class="hs-mg" data-mg="' + c + '"></div>' + head(desc, 'P&L Managerial') +'<div class="hs-err">No se pudo leer el P&L Managerial: ' + esc((m && m.error) || 'sin datos') + '</div>' + foot();
    var ci = m.ci, nextM = P[ci + 1], t = '';
    var hatch = 'background:repeating-linear-gradient(45deg,' + OM_C.base + ' 0 2px,#efeafd 2px 4.5px);outline:1px solid ' + OM_C.base;
    try { t = omTitle(OM_SHORT[c], m.s, 'fvm', 'FVM', ci); } catch (e) { console.warn('[hub-slides] título NR y FVM mensual:', e); }
    // .hs-mg: marca para rehacer la slide al cambiar el switch COI Brasil. Títulos largos, un poco más chicos para que entren en una línea.
    return '<div class="hs-mg" data-mg="' + c + '"></div>' + head(t ? '<span' + (t.length > 52 ? ' style="font-size:25px"' : '') + '>' + esc(t) + '</span>' : desc,
        (t ? desc + ' · ' : '') + (ci >= 0 ? 'Baseline = real gestional hasta ' + monthLabel(P[ci]) + (nextM ? ' + Run Rate desde ' + monthLabel(nextM) : '') : 'Baseline = Run Rate') +
        // mes en curso = real MTD + RR por día del resto (P&L Managerial, mes_en_curso)
        (m.cur && m.cur.real_hasta ? ' (' + monthLabel(m.cur.ym) + ' = real al ' + m.cur.real_hasta.slice(8, 10) + '/' + m.cur.real_hasta.slice(5, 7) + ' + RR)' : '')) +
      '<div class="hs-omleg"><span><i class="hs-omi" style="background:' + OM_C.ly + '"></i>LY</span>' +
      '<span><i class="hs-omi" style="background:' + OM_C.base + '"></i>Baseline · real</span><span><i class="hs-omi" style="' + hatch + '"></i>Baseline · Run Rate</span>' +
      '<span><i class="hs-omi" style="background:' + OM_C.bud + '"></i>Budget</span><span class="hs-omu">USD $M</span></div>' +
      omPanel('mg' + c, 'nr', m.s.nr, 'Net Revenue', ci, P) + omPanel('mg' + c, 'fvm', m.s.fvm, 'FVM', ci, P) +
      '<div class="hs-omhl">' + noteBox('mg_' + c + '_highlights', 'Highlights', '') + '</div>' +
      '<div class="hs-otn">P&L Managerial' + (c === 'b2b2c' ? '' : ' · B2B por fecha de reconocimiento (RI), también el LY') +
      ' · FVM ' + (state.coibr === 'excl' ? 'sin' : 'con') + ' COI Brasil · YoY = real vs mismo mes del año anterior' + (organicOn() ? ' (Organic: el real a TC del año anterior)' : '') +
      ' · FY = real + Run Rate · n/d: base negativa o cero</div>' + foot();
  }
  function sResults(title, cols) {
    var n = closedIdx() + 1;
    return head(title, 'y el mes de ' + monthLabel(state.month), true) + '<div class="hs-res">' + grid(cols, ytdLabel() + ' (' + n + (n === 1 ? ' mes' : ' meses') + ')') + '</div>' + foot();
  }
  function col(k) { return { name: SEG[k].name, s: state.data[k].s }; }
  function sB2B2C() {
    var o = agg(state.data.b2b2c.s.oc, range(0, closedIdx()));
    var ctry = ((state.data.b2b2c.raw.evo || {}).byCountry || []).map(function (c) {
      var mk = function (m) { var x = c.metrics[m] || {}; return (x.actuals || []).map(function (a, i) { return { act: a || 0, bud: (x.budget || [])[i] || 0, ly: (x.lyAct || [])[i] || 0, yoyN: (x.actualsYoY || [])[i] }; }); };
      return { name: c.label, s: { oc: mk('oc'), nr: mk('nr') } };
    });
    return head(ytdLabel() + ' | B2B2C Results', 'y el mes de ' + monthLabel(state.month)) +
      '<div class="hs-split"><div class="hs-res hs-res1">' + grid([col('b2b2c')]) + '</div>' +
      '<div class="hs-side"><div class="hs-sideh">B2B2C <b class="' + cls(o.vsAbs) + '">' + money(o.vsAbs) + '</b> Op. Contribution vs Budget</div>' +
      noteBox('b2b2c_highlights', 'Highlights', drivers(ctry).slice(0, 3).join('\n')) + '</div></div>' + foot();
  }
  function sB2BLevers() {
    var ci = closedIdx(), om = agg(state.data.min.s.oc, range(0, ci)), oy = agg(state.data.may.s.oc, range(0, ci));
    return head(ytdLabel() + ' | B2B Results', 'y el mes de ' + monthLabel(state.month)) +
      '<div class="hs-split"><div class="hs-res hs-res1">' + grid([col('b2b')]) + '</div><div class="hs-side">' +
      '<div class="hs-sideh">B2B HTML <b class="' + cls(om.vsAbs) + '">' + money(om.vsAbs) + '</b> Operating Contribution vs Budget</div>' +
      noteBox('min_levers', 'Business levers', drivers(regions('min')).slice(0, 2).join('\n')) +
      '<div class="hs-sideh">B2B API <b class="' + cls(oy.vsAbs) + '">' + money(oy.vsAbs) + '</b> Operating Contribution vs Budget</div>' +
      noteBox('may_levers', 'Business levers', drivers(regions('may')).slice(0, 2).join('\n')) + '</div></div>' + foot();
  }
  function sRegions(c) {
    return sResults(ytdLabel() + ' | ' + SEG[c].name + ' Results', regions(c));
  }

  // B2B2C mensual: la portada del Flow del Daily a pantalla completa (un solo encabezado: el título
  // y el "at risk" los pone public/daily-embed.js). ocm = margen OC/NR del Budget H2 de B2B2C del
  // contable, para estimar el OC at risk. coibr = switch "COI Brasil" del deck.
  function sB2B2CMonthly() {
    var b = state.data.b2b2c.s, h2 = range(6, 11), nb = agg(b.nr, h2).bud, ocm = nb ? agg(b.oc, h2).bud / nb : NaN;
    // OC % GB del contable, mes a mes (la línea del gráfico de OC; el Daily no tiene GB contable)
    var ocgb = range(0, 11).map(function (i) { var g = b.gb[i], o = b.oc[i]; return g && g.act ? (o.act / g.act * 100).toFixed(2) : ''; }).join(',');
    var nrgb = range(0, 11).map(function (i) { var g = b.gb[i], o = b.nr[i]; return g && g.act ? (o.act / g.act * 100).toFixed(2) : ''; }).join(',');
    // NR del P&L contable para esa slide (Farming = contable − Hunting − TBD del Daily; ver daily-flow-slides.js)
    var nrq = '&nrc=' + b.nr.map(function (x) { return x ? x.act.toFixed(0) : ''; }).join(',') +
      '&nrb=' + b.nr.map(function (x) { return x ? x.bud.toFixed(0) : ''; }).join(',') +
      '&nry=' + b.nr.map(function (x) { return x && x.ly > 0 && x.yoyN != null && isFinite(x.yoyN) ? ((x.yoyN / x.ly - 1) * 100).toFixed(2) : ''; }).join(',') +
      '&nrcl=' + closedIdx();
    var src = basePath() + '/daily?embed=b2b2c-cover&organic=' + (organicOn() ? 'yes' : 'no') + '&coibr=' + state.coibr + (isFinite(ocm) ? '&ocm=' + ocm.toFixed(4) : '') + '&ocgb=' + ocgb + '&nrgb=' + nrgb + nrq;
    return '<iframe class="hs-ifr" src="' + esc(src) + '" title="B2B2C mensual vs Budget (Daily)"></iframe>';
  }

  // B2B2C NR por trimestre según origen de la cuenta (2026-11-27): la slide del Daily (public/daily-flow-nrq.js) para una
  // cartera: '' = Total, 'SAH' = Hispa, 'BR' = Brasil, 'NAM' = México / US. Respeta Organic y COI Brasil del deck.
  function sNrQuarter(region) {
    var src = basePath() + '/daily?embed=flow&slide=b2b2c_nrq' + (region ? '-' + region : '') + '&organic=' + (organicOn() ? 'yes' : 'no') + '&coibr=' + state.coibr;
    return '<iframe class="hs-ifr hs-ifr-nrq" data-region="' + esc(region) + '" src="' + esc(src) + '" title="B2B2C NR por trimestre (Daily)"></iframe>';
  }

  // ── B2B-MAY mensual vs Budget: como la slide 4 (B2B2C), con NR y OC por segmento de API ─────────
  // Series combinadas: suma (sign 1) / resta (sign −1) mes a mes de act, bud, ly y yoyN.
  function comb(parts) {
    var out = {};
    ['nr', 'oc'].forEach(function (mk) {
      out[mk] = range(0, 11).map(function (i) {
        var o = { act: 0, bud: 0, fc: 0, ly: 0, yoyN: 0 };
        parts.forEach(function (pt) {
          var x = (state.data[pt[0]].s[mk] || [])[i]; if (!x) return;
          o.act += pt[1] * x.act; o.bud += pt[1] * x.bud; o.fc += pt[1] * (x.fc || 0); o.ly += pt[1] * x.ly;
          o.yoyN = (o.yoyN == null || x.yoyN == null) ? null : o.yoyN + pt[1] * x.yoyN;
        });
        return o;
      });
    });
    return out;
  }
  function maySegs() {
    var S = {
      hb: comb([['mq_hb', 1]]),
      hg: comb([['mq_hg', 1]]),
      fd: comb([['mq_fl', 1], ['mq_ds', 1]]),
      ar: comb([['mq_ar', 1], ['mq_arfl', -1], ['mq_ards', -1]]),
    };
    S.rc = comb([['may', 1], ['mq_hb', -1], ['mq_hg', -1], ['mq_fl', -1], ['mq_ds', -1], ['mq_ar', -1], ['mq_arfl', 1], ['mq_ards', 1]]);
    return S;
  }
  // Barras apiladas por segmento (real cerrado oscuro / Run Rate claro; negativos hacia abajo) + Budget.
  // Arriba, la línea de % sobre GB del total (como en las slides Evolution): gb = serie GB del total.
  function segChart(title, S, tot, mk, gb) {
    var ci = closedIdx(), cw = 50, x0 = 44, Wc = x0 + 12 * cw + 6, top = 56, base = 208, Hc = 252, lineY0 = 16, lineY1 = 40;
    var hi = 0, lo = 0;
    range(0, 11).forEach(function (i) {
      var pos = 0, neg = 0;
      MAY_SEGS.forEach(function (g) { var v = S[g.k][mk][i].act; if (v >= 0) pos += v; else neg += v; });
      hi = Math.max(hi, pos, tot[mk][i].bud); lo = Math.min(lo, neg);
    });
    var sc = (base - top) / ((hi - lo) || 1), zero = base + lo * sc;
    var svg = '<svg viewBox="0 0 ' + Wc + ' ' + Hc + '" class="hs-ev">';
    svg += '<line x1="' + x0 + '" x2="' + (Wc - 4) + '" y1="' + zero.toFixed(1) + '" y2="' + zero.toFixed(1) + '" stroke="#d0d0d8"/>';
    range(0, 11).forEach(function (i) {
      var cx = x0 + i * cw, up = zero, dn = zero;
      MAY_SEGS.forEach(function (g) {
        var v = S[g.k][mk][i].act, h = Math.abs(v) * sc, y;
        if (!h) return;
        if (v >= 0) { up -= h; y = up; } else { y = dn; dn += h; }
        svg += '<rect x="' + (cx + 5) + '" y="' + y.toFixed(1) + '" width="20" height="' + h.toFixed(1) + '" fill="' + (i <= ci ? g.c : g.p) + '"><title>' + g.lbl + ': ' + m1(v) + 'M</title></rect>';
      });
      var b = tot[mk][i].bud, hb = Math.max(b, 0) * sc;
      svg += '<rect x="' + (cx + 27) + '" y="' + (zero - hb).toFixed(1) + '" width="17" height="' + hb.toFixed(1) + '" rx="1" fill="#d9dbe0"/>';
      svg += '<text x="' + (cx + 15) + '" y="' + (up - 4).toFixed(1) + '" class="hs-evv">' + m1(tot[mk][i].act) + '</text>';
      svg += '<text x="' + (cx + 25) + '" y="' + (base + 15) + '" class="hs-evm">' + monthLabel(fyPeriods()[i]).replace(" '", "'") + '</text>';
      var t = tot[mk][i], yoy = t.ly > 0 && t.yoyN != null ? (t.yoyN / t.ly - 1) * 100 : NaN;
      svg += '<text x="' + (cx + 25) + '" y="' + (base + 33) + '" class="hs-evc ' + cls(yoy) + '">' + pc(yoy) + '</text>';
    });
    var ratio = range(0, 11).map(function (i) { var g = gb && gb[i]; return g && g.act ? tot[mk][i].act / g.act * 100 : NaN; });
    var fin = ratio.filter(isFinite), rlo = Math.min.apply(null, fin), rhi = Math.max.apply(null, fin);
    var ry = function (v) { return rhi === rlo ? (lineY0 + lineY1) / 2 : lineY1 - (v - rlo) / (rhi - rlo) * (lineY1 - lineY0); };
    var pts = [];
    ratio.forEach(function (v, i) { if (isFinite(v)) pts.push([x0 + i * cw + 25, ry(v), v]); });
    if (pts.length) {
      svg += '<polyline fill="none" stroke="#8b80f0" stroke-width="2" points="' + pts.map(function (q) { return q[0] + ',' + q[1].toFixed(1); }).join(' ') + '"/>';
      pts.forEach(function (q) {
        svg += '<circle cx="' + q[0] + '" cy="' + q[1].toFixed(1) + '" r="3.2" fill="#fff" stroke="#5b4fe0" stroke-width="2"/>' +
          '<text x="' + q[0] + '" y="' + (q[1] - 6).toFixed(1) + '" class="hs-evp">' + q[2].toFixed(1) + '%</text>';
      });
      svg += '<text x="2" y="' + ((lineY0 + lineY1) / 2 + 4) + '" class="hs-evl">' + (mk === 'nr' ? 'NR' : 'OC') + ' %GB</text>';
    }
    svg += '<text x="2" y="' + (base + 33) + '" class="hs-evl">YoY</text></svg>';
    return '<div class="hs-mc"><div class="hs-mct">' + title + '</div>' + svg + '</div>';
  }
  // Tabla H1 | H2 por segmento: Baseline · Δ $ · Δ % · YoY
  function segTable(tag, S, tot, mk) {
    var ci = closedIdx(), fy = fyTag().replace("FY'", 'FY');
    var halves = [{ lbl: 'H1 ' + fy + (ci >= 5 ? '' : ' (Act+Proy)'), idx: range(0, 5) }, { lbl: 'H2 ' + fy + ' (Act+Proy)', idx: range(6, 11) }];
    function cells(arr, h) {
      var o = agg(arr, h.idx), d = o.act - o.bud;
      return '<td class="hs-mtv">' + m1(o.act) + '</td><td class="' + cls(d) + '">' + money(d) + '</td><td class="' + cls(d) + '">' + (o.bud > 0 && Math.abs(o.vsPct) < 200 ? pc(o.vsPct) : '—') + '</td>' +
        '<td class="' + cls(o.yoy) + '">' + (Math.abs(o.yoy) < 500 ? pc(o.yoy) : '—') + '</td>';
    }
    var th = '<tr><th rowspan="2" class="hs-mtl">Segmento</th>' + halves.map(function (h) { return '<th colspan="4">' + h.lbl + '</th>'; }).join('') + '</tr><tr>' +
      halves.map(function () { return '<th>Baseline</th><th>Δ $</th><th>Δ %</th><th>YoY</th>'; }).join('') + '</tr>';
    var body = MAY_SEGS.map(function (g) {
      return '<tr><td class="hs-mtl"><i style="background:' + g.c + '"></i>' + g.lbl.replace('API ', '') + '</td>' + halves.map(function (h) { return cells(S[g.k][mk], h); }).join('') + '</tr>';
    }).join('') + '<tr class="hs-mtt"><td class="hs-mtl">Total</td>' + halves.map(function (h) { return cells(tot[mk], h); }).join('') + '</tr>';
    return '<div class="hs-mtag">' + tag + '</div><table class="hs-mt"><thead>' + th + '</thead><tbody>' + body + '</tbody></table>';
  }
  function sMayMonthly() {
    var S = maySegs(), tot = { nr: state.data.may.s.nr, oc: state.data.may.s.oc };
    var leg = '<div class="hs-mleg">' + MAY_SEGS.map(function (g) { return '<span><i style="background:' + g.c + '"></i>' + g.lbl + '</span>'; }).join('') +
      '<span><i style="background:#d9dbe0"></i>Budget</span><span class="hs-mlegn">tono claro = proyección (Run Rate)</span></div>';
    return head('B2B API Monthly Performance vs Budget', 'NR y OC contable · real cerrado hasta ' + monthLabel(state.month) + ' + Run Rate · USD $M') +
      '<div class="hs-may"><div class="hs-mayl">' + leg + segChart('Net Revenues, en $M', S, tot, 'nr', state.data.may.s.gb) + segChart('Operating Contribution, en $M', S, tot, 'oc', state.data.may.s.gb) + '</div>' +
      '<div class="hs-mayr">' + segTable('NR vs Budget', S, tot, 'nr') + segTable('OC vs Budget', S, tot, 'oc') +
      '<div class="hs-otn" style="font-size:10.5px">Flights &amp; Dest. Serv.: todos los países · Hoteles Argentina: Argentina sin Flights / Dest. Serv. (en la práctica, solo hoteles) · Rest: resto del canal API</div></div></div>' + foot();
  }

  // ── Proyección: mes siguiente al cierre, los Q que faltan y el semestre (real cerrado + Run Rate) ──
  // vs Budget o vs "Forecast - Bridge to budget" (BTB, que llega hasta OC). Con septiembre cerrado:
  // Oct · Q3 (oct–dic) · Q4 (ene–mar) · H2.
  function outlookPeriods() {
    var ci = closedIdx(), p = fyPeriods(), out = [];
    if (ci < 0 || ci >= 11) return out;
    function lbl(a, b) { return MES[+p[a].slice(5) - 1] + '–' + MES[+p[b].slice(5) - 1]; }
    out.push({ name: monthLabel(p[ci + 1]), sub: 'mes siguiente', idx: [ci + 1] });
    [[0, 2, 'Q1'], [3, 5, 'Q2'], [6, 8, 'Q3'], [9, 11, 'Q4']].forEach(function (q) {
      if (q[1] > ci) out.push({ name: q[2], sub: lbl(q[0], q[1]) + (q[0] <= ci ? ' · Act+Proy' : ''), idx: range(q[0], q[1]) });
    });
    [[0, 5, 'H1'], [6, 11, 'H2']].forEach(function (h) {
      if (h[1] > ci) out.push({ name: h[2], sub: lbl(h[0], h[1]) + (h[0] <= ci ? ' · Act+Proy' : ''), idx: range(h[0], h[1]), half: true });
    });
    return out;
  }
  // Formato de cards (como "Resultados"): columnas B2B-MIN · B2B-MAY · B2B2C · Total, filas GB / NR / OC. Cada card:
  // el semestre proyectado grande y su Δ vs el objetivo; abajo el mes siguiente y cada Q con su Δ.
  var OUT_COLS = [['min', 'B2B HTML'], ['may', 'B2B API'], ['b2b2c', 'B2B2C'], ['total', 'TOTAL']];
  function ocell(arr, per, gk, gShort) {
    var main = per.filter(function (x) { return x.half; }).slice(-1)[0] || per[per.length - 1];
    function dlt(o) {
      var g = o[gk], d = o.act - g, p = g > 0 && isFinite(o.act / g) ? (o.act / g - 1) * 100 : NaN;
      return { d: d, p: p, ok: !!g };
    }
    var o = agg(arr, main.idx), m = dlt(o);
    var subs = !state.outDetail ? '' : per.filter(function (x) { return x !== main; }).map(function (x) {
      var q = dlt(agg(arr, x.idx));
      return '<span>' + esc(x.name) + ' <b class="' + cls(q.d) + '">' + (q.ok ? money(q.d) + (isFinite(q.p) && Math.abs(q.p) < 200 ? ' (' + pc(q.p) + ')' : '') : 'n/d') + '</b></span>';
    }).join('');
    return '<div class="hs-k"><div class="hs-kv">' + m1(o.act) + '</div>' +
      '<div class="hs-kb ' + clsVs(m.d, m.p) + '">' + (m.ok ? money(m.d) + (isFinite(m.p) && Math.abs(m.p) < 200 ? ' (' + pc(m.p) + ')' : '') + ' vs ' + gShort : 'sin ' + gShort) + '</div>' +
      (subs ? '<div class="hs-kq">' + subs + '</div>' : '') + '</div>';
  }
  function sOutlook(goal) {
    var per = outlookPeriods(), gk = goal === 'btb' ? 'fc' : 'bud', gName = goal === 'btb' ? 'Forecast' : 'Budget', gShort = goal === 'btb' ? 'Forecast' : 'Budget';
    if (!per.length) return head('Proyección vs ' + gName) + '<p class="hs-err">Con el año cerrado no hay proyección.</p>' + foot();
    var main = per.filter(function (x) { return x.half; }).slice(-1)[0] || per[per.length - 1];
    var cols = OUT_COLS.map(function (c) { return { name: c[1], s: state.data[c[0]].s }; });
    var g = gridTop(cols, esc(main.name) + ' · ' + esc(main.sub) + ' (' + main.idx.length + (main.idx.length === 1 ? ' mes' : ' meses') + ')') +
      ROWS.map(function (r) {
        return '<div class="hs-gl"><b>' + r[1] + '</b><span>' + esc(main.name) + ' proyectado · USD $M</span></div>' +
          cols.map(function (c) { return ocell(c.s[r[0]], per, gk, gShort); }).join('');
      }).join('') + '</div>';
    var rest = per.filter(function (x) { return x !== main; });
    var note = 'Proyección = real cerrado hasta ' + monthLabel(state.month) + ' + Run Rate · Δ = proyección − ' + gName + ' · ' + main.name + ' = ' + main.sub +
      (state.outDetail ? ' · abajo, ' + rest.map(function (x) { return x.name + ' (' + x.sub + ')'; }).join(', ') : '') +
      (goal === 'btb' ? ' · Forecast: Bridge to budget (hasta OC)' : '') + (organicOn() ? ' · Organic: todo a TC Budget' : '');
    return head(main.name + ' proyectado vs ' + gName + (state.outDetail ? ' · ' + rest.map(function (x) { return x.name; }).join(' · ') : ''), 'cierre ' + monthLabel(state.month), true) +
      '<div class="hs-res">' + g + '</div><div class="hs-otn">' + esc(note) + '</div>' + foot();
  }

  // ── FVM vs OC (2026-11-03, Diego): por qué el YoY del FVM no llega igual al OC, en el mes cerrado y los dos siguientes
  // (Run Rate). Datos: getFvmOcBridge del Hub (contable; FVM = Managerial View "palancas"; RG aparte). Por mes: FVM y OC
  // año actual vs LY con su YoY, y el puente del Δ OC por grupo. Borrador del "por qué" con las líneas que más mueven.
  var FO_G = [['fvm', 'FVM (palancas)'], ['variables regionales', 'Variables regionales'], ['fixed cost', 'Costos fijos'],
    ['marketing', 'Marketing'], ['income from outsourced services', 'Servicios tercerizados'], ['rg', 'RG (ajustes regionales)']];
  var FO_N1 = { 'up front incentives': 'UPF', 'fees': 'fees', 'commercial discounts': 'descuentos comerciales', 'cost of installments': 'costo de cuotas (COI)',
    'white labels / api': 'comisiones WL / API', 'credit card processing': 'procesamiento de tarjetas', 'cancellations': 'cancelaciones',
    'channels-personnel/expenses': 'personal de canales', 'other taxes': 'otros impuestos', 'performance': 'performance (mkt)', 'branding': 'branding (mkt)',
    'intercompany transactions': 'intercompany', 'affiliates': 'afiliados', 'vendor commissions': 'comisiones de vendedores', 'income from outsourced services': 'servicios tercerizados' };
  var FO_PAIS = { brasil: 'Brasil', mexico: 'México', argentina: 'Argentina', chile: 'Chile', colombia: 'Colombia', peru: 'Perú', ecuador: 'Ecuador', 'others countries': 'Globales', rg: 'RG' };
  function foMonths() { var P = fyPeriods(), ci = closedIdx(); return [P[ci], P[ci + 1], P[ci + 2]].filter(Boolean); }
  function loadFvmOc() {
    var p = { lob: 'b2b2c', months: foMonths(), organic: organicOn() }, key = 'fo' + JSON.stringify(p);
    if (cache[key]) return Promise.resolve(cache[key]);
    return new Promise(function (resolve) {
      window.google.script.run.withSuccessHandler(function (r) { cache[key] = r; resolve(r); })
        .withFailureHandler(function (e) { console.warn('[hub-slides] FVM vs OC:', e); resolve(null); }).getFvmOcBridge(p);
    });
  }
  function foCalc(rows) {
    var g = {}, lines = {};
    FO_G.forEach(function (x) { g[x[0]] = { cy: 0, ly: 0 }; });
    (rows || []).forEach(function (r) {
      var G = g[r.g] || (g[r.g] = { cy: 0, ly: 0 }); G.cy += r.cy; G.ly += r.ly;
      var k = r.g + '§' + r.n1, L = lines[k] || (lines[k] = { g: r.g, n1: r.n1, d: 0, by: {} });
      L.d += r.cy - r.ly; L.by[r.pais] = (L.by[r.pais] || 0) + r.cy - r.ly;
    });
    var oc = { cy: 0, ly: 0 }; Object.keys(g).forEach(function (k) { oc.cy += g[k].cy; oc.ly += g[k].ly; });
    var yy = function (x) { return x.ly > 0 ? (x.cy / x.ly - 1) * 100 : NaN; };
    var ls = Object.keys(lines).map(function (k) {
      var L = lines[k], top = Object.keys(L.by).sort(function (a, b) { return Math.abs(L.by[b]) - Math.abs(L.by[a]); })[0];
      L.where = top && L.d && L.by[top] / L.d >= 0.7 && top !== 'rg' ? FO_PAIS[top] || top : '';
      return L;
    });
    return { g: g, oc: oc, fvmY: yy(g.fvm), ocY: yy(oc), lines: ls };
  }
  function foName(L) { return (L.g === 'rg' ? 'RG · ' : '') + (FO_N1[L.n1] || L.n1) + (L.where ? ' ' + L.where : ''); }
  function foMoney(v) { var a = Math.abs(v); return (a < 500 ? '' : v < 0 ? '−' : '+') + '$' + (a >= 1e6 ? (a / 1e6).toFixed(2) + 'M' : Math.round(a / 1e3) + 'K'); }
  function foDraft(M, C) {
    return M.map(function (m, i) {
      var c = C[i], dF = c.g.fvm.cy - c.g.fvm.ly, dO = c.oc.cy - c.oc.ly;
      var below = c.lines.filter(function (L) { return L.g !== 'fvm' && L.d < 0; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 2);
      var drag = c.lines.filter(function (L) { return L.g === 'fvm' && L.d < 0; }).sort(function (a, b) { return a.d - b.d; })[0];
      return monthLabel(m) + ': FVM ' + pc(c.fvmY) + ' (' + foMoney(dF) + ') vs OC ' + pc(c.ocY) + ' (' + foMoney(dO) + '). ' +
        (below.length ? 'No llega por ' + below.map(function (L) { return foName(L) + ' ' + foMoney(L.d); }).join(' y ') : 'Debajo del FVM no hay costos que crezcan') +
        (drag ? '; dentro del FVM pesa ' + foName(drag) + ' ' + foMoney(drag.d) : '') + '.';
    }).join('\n');
  }
  function sFvmOc(d) {
    var M = foMonths();
    if (!d || !d.months) return head('B2B2C · FVM vs Operating Contribution') + '<div class="hs-err">No se pudieron leer los datos del contable para esta slide.</div>' + foot();
    var C = M.map(function (m) { return foCalc(d.months[m]); });
    var gap = C.map(function (c) { return c.fvmY - c.ocY; });
    var title = 'B2B2C: el OC crece menos que el FVM (' + M.map(function (m, i) { return MES[+m.slice(5) - 1].toLowerCase() + ' ' + pc(C[i].fvmY) + ' vs ' + pc(C[i].ocY); }).join(' · ') + ')';
    if (gap.every(function (x) { return !(x > 0); })) title = 'B2B2C: FVM y OC crecen parecido (' + M.map(function (m, i) { return MES[+m.slice(5) - 1].toLowerCase() + ' ' + pc(C[i].ocY); }).join(' · ') + ')';
    var cards = M.map(function (m, i) {
      var c = C[i], dO = c.oc.cy - c.oc.ly, rr = i > 0;
      var steps = FO_G.map(function (x) { return [x[1], c.g[x[0]].cy - c.g[x[0]].ly, x[0] === 'fvm']; });
      var mx = Math.max.apply(null, steps.map(function (x) { return Math.abs(x[1]); }).concat([Math.abs(dO)])) || 1;
      var bar = function (lbl, v, strong, tot) {
        var w = Math.abs(v) / mx * 48;
        return '<div class="hs-fob' + (strong ? ' hs-fobs' : '') + (tot ? ' hs-fobz' : '') + '"><span class="hs-fobl">' + lbl + '</span><span class="hs-fobt"><i style="' + (v < 0 ? 'right:50%' : 'left:50%') + ';width:' + w.toFixed(1) + '%" class="' + (v < 0 ? 'hs-fon' : 'hs-fop') + '"></i></span>' +
          '<span class="hs-fobv ' + cls(v) + '">' + foMoney(v) + '</span></div>';
      };
      return '<div class="hs-foc"><div class="hs-foh">' + monthLabel(m) + ' <span>' + (rr ? 'Run Rate' : 'real') + '</span></div>' +
        '<div class="hs-fok"><div><small>FVM YoY</small><b class="' + cls(c.fvmY) + '">' + pc(c.fvmY) + '</b><span>' + m1(c.g.fvm.cy) + ' vs ' + m1(c.g.fvm.ly) + ' $M</span></div>' +
        '<div><small>OC YoY</small><b class="' + cls(c.ocY) + '">' + pc(c.ocY) + '</b><span>' + m1(c.oc.cy) + ' vs ' + m1(c.oc.ly) + ' $M</span></div></div>' +
        '<div class="hs-fot">Δ vs año anterior (USD)</div>' + steps.map(function (x) { return bar(x[0], x[1], x[2]); }).join('') + bar('= Δ Op. Contribution', dO, true, true) + '</div>';
    }).join('');
    return head(title, 'Contable · real cerrado hasta ' + monthLabel(state.month) + ', después Run Rate · vs mismo mes del año anterior') +
      '<div class="hs-fo"><div class="hs-focs">' + cards + '</div><div class="hs-foside">' + noteBox('b2b2c_fvm_oc', 'Por qué el FVM no llega igual al OC', foDraft(M, C)) + '</div></div>' +
      '<div class="hs-otn">FVM = líneas "palancas" del P&L contable (UPF, fees, descuentos, cancelaciones, COI, tarjetas, costo de venta, comisiones WL/API); cuadra con el FVM gestional. ' +
      'RG = ajustes regionales (país RG, p.ej. la reclasificación del COI de Brasil).' + (organicOn() ? ' Organic: el año actual a TC del año anterior.' : '') +
      (d.missing && d.missing.length ? ' Sin TC: ' + esc(d.missing.slice(0, 3).join(', ')) + '.' : '') + '</div>' + foot();
  }

  // ── Sección B2B (2026-11-25, Diego, para el VP comercial): P&L H2 por quarter + H1 / H2 / FY de B2B, API y HTML, y el bridge
  // de OC del P&L Accounting para Q3 y Q4. Con el switch "Sección: B2B" el deck muestra solo estas slides (y el PPTX / PDF sale solo con ellas).
  var B2B_NAMES = { b2b: 'B2B', may: 'B2B API (MAY)', min: 'B2B HTML (MIN)' };
  // Estado de un período: real, Run Rate o mezcla (con el mes de corte del deck)
  function perSub(idx) {
    var ci = closedIdx(), P = fyPeriods(), closed = idx.filter(function (i) { return i <= ci; });
    var lbl = MES[+P[idx[0]].slice(5) - 1] + '–' + MES[+P[idx[idx.length - 1]].slice(5) - 1];
    if (closed.length === idx.length) return lbl + ' · real';
    if (!closed.length) return lbl + ' · Run Rate';
    return lbl + ' · real ' + (closed.length === 1 ? MES[+P[closed[0]].slice(5) - 1].toLowerCase() : 'a ' + MES[+P[closed[closed.length - 1]].slice(5) - 1].toLowerCase()) + ' + RR';
  }
  function pcell(s, mk, idx) {
    var o = agg(s[mk], idx), g = agg(s.gb, idx);
    var mg = mk === 'gb' || !g.act ? '' : ' · <span class="hs-pcm">' + (o.act / g.act * 100).toFixed(1) + '% GB' + (g.bud ? ' (Bud ' + (o.bud / g.bud * 100).toFixed(1) + '%)' : '') + '</span>';
    return '<div class="hs-pc"><div class="hs-pcv">' + m1(o.act) + '</div>' +
      '<div class="hs-pcl"><span class="' + cls(o.vsAbs) + '">' + money(o.vsAbs) + pcIf(o) + '</span> vs Bud</div>' +
      '<div class="hs-pcl hs-pcl2"><span class="' + cls(o.yoy) + '">' + (Math.abs(o.yoy) < 500 ? pc(o.yoy) : 'n/d') + '</span> YoY' + mg + '</div></div>';
  }
  function pgrid(tag, s, pers) {
    return '<div class="hs-pg"><div class="hs-pgt">' + tag + '</div>' +
      pers.map(function (p) { return '<div class="hs-pgh' + (p.hi ? ' hs-pghi' : '') + '"><b>' + p.name + '</b><span>' + perSub(p.idx) + '</span></div>'; }).join('') +
      ROWS.map(function (r) {
        return '<div class="hs-pgl">' + r[1] + '</div>' + pers.map(function (p) { return '<div class="' + (p.hi ? 'hs-pghic' : '') + '">' + pcell(s, r[0], p.idx) + '</div>'; }).join('');
      }).join('') + '</div>';
  }
  function b2bPnlDraft(s) {
    var q3 = agg(s.oc, range(6, 8)), q4 = agg(s.oc, range(9, 11)), h2 = agg(s.oc, range(6, 11)), fy = agg(s.oc, range(0, 11)), n2 = agg(s.nr, range(6, 11));
    return 'H2: NR ' + money(n2.vsAbs) + pcIf(n2) + ' y OC ' + money(h2.vsAbs) + pcIf(h2) + ' vs Budget.\n' +
      'OC por quarter: Q3 ' + money(q3.vsAbs) + ', Q4 ' + money(q4.vsAbs) + ' vs Budget.\n' +
      'Año: OC ' + m1(fy.act) + 'M, ' + money(fy.vsAbs) + pcIf(fy) + ' vs Budget, ' + pc(fy.yoy) + ' YoY.';
  }
  function sB2BPnl(c) {
    var s = state.data[c].s;
    var top = [{ name: 'Q3', idx: range(6, 8) }, { name: 'Q4', idx: range(9, 11) }, { name: 'H2', idx: range(6, 11), hi: true }];
    var bot = [{ name: 'H1', idx: range(0, 5) }, { name: 'H2', idx: range(6, 11) }, { name: fyTag().replace("FY'", 'FY'), idx: range(0, 11), hi: true }];
    return head(B2B_NAMES[c] + ' · P&L H2 por quarter y el año', 'USD $M · real cerrado hasta ' + monthLabel(state.month) + ' + Run Rate · vs Budget y YoY') +
      '<div class="hs-pnl"><div class="hs-pnlm">' + pgrid('H2 por quarter', s, top) + pgrid('Cómo resulta el año', s, bot) + '</div>' +
      '<div class="hs-pnls">' + noteBox('b2bsec_pnl_' + c, 'Lectura', b2bPnlDraft(s)) + '</div></div>' +
      '<div class="hs-otn">vs Bud = Δ $ y % contra Budget · YoY = vs mismo período del año anterior' + (organicOn() ? ' (Organic: el real a TC del año anterior)' : '') + ' · % GB = margen sobre Gross Bookings</div>' + foot();
  }

  // Bridge de OC del P&L Accounting (getEPMB2BCountryDetail de ese módulo, lógica en public/oc-bridge.js): Budget → Baseline por grupos.
  // <base>/api/pnl-accounting/<fn> (desde el respaldo hub-drive, el respaldo pnl-accounting-drive: misma fuente que el Hub)
  function acctApi(fn) {
    var m = /^(.*)\/hub(-drive)?(\/|$)/.exec(location.pathname);
    return (m ? m[1] : basePath()) + '/api/pnl-accounting' + (m && m[2] ? m[2] : '') + '/' + fn;
  }
  function loadB2BBridge() {
    var args = [{ label: 'Total B2B', pais: null, goalSource: 'budget', baselineSource: 'bl', organic: organicOn() }], key = 'br' + JSON.stringify(args);
    if (cache[key]) return Promise.resolve(cache[key]);
    return fetch(acctApi('getEPMB2BCountryDetail'), {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'google.script.run' }, body: JSON.stringify({ args: args }),
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.status); return j.result; }); })
      .then(function (res) { var d = typeof res === 'string' ? JSON.parse(res) : res; cache[key] = d; return d; })
      .catch(function (e) { console.warn('[hub-slides] bridge B2B:', e); return { error: (e && e.message) || String(e) }; });
  }
  // P&L Managerial (getData de ese módulo) para la sección EVOLUTIVO MENSUAL: <base>/api/pnl-managerial/<fn> (desde el respaldo
  // hub-drive, pnl-managerial-drive). Un pedido por negocio: White Labels (B2B2C, fecha única), API y HTML por RI. Organic = TC Budget,
  // como el resto del deck; el YoY con Organic usa `yoy.agg` (baseline a TC Actuals LY). COI Brasil = el switch del deck.
  var MG_LOB = { b2b2c: ['B2B2C', 'gd'], may: ['B2B-MAY', 'ri'], min: ['B2B-MIN', 'ri'] };
  function mgrApi(fn) {
    var m = /^(.*)\/hub(-drive)?(\/|$)/.exec(location.pathname);
    return (m ? m[1] : basePath()) + '/api/pnl-managerial' + (m && m[2] ? m[2] : '') + '/' + fn;
  }
  // {s: {nr, fvm: {act, bud, ly, yoyN}[12]}, ci: índice del último mes real del gestional en el FY}
  function mgSeries(d) {
    if (typeof d === 'string') d = JSON.parse(d);
    if (!d || !d.agg) throw new Error('respuesta sin datos');
    var P = fyPeriods(), Y = (d.yoy && d.yoy.agg) || d.agg, real = {}, ci = -1;
    (d.actual_months || []).forEach(function (ym) { real[ym] = true; });
    P.forEach(function (ym, i) { if (real[ym]) ci = i; });
    // el gestional indexa por etiqueta "Abr-26"
    function ser(k) {
      return P.map(function (ym) {
        var l = MES[+ym.slice(5) - 1] + '-' + ym.slice(2, 4), g = function (o) { return (o && o[l] && o[l][k]) || 0; };
        return { act: g(d.agg), bud: g(d.budget), fc: 0, ly: g(d.ly), yoyN: g(Y) };
      });
    }
    return { s: { nr: ser('net_revenue'), fvm: ser('npv') }, ci: ci, cur: d.mes_en_curso || null, raw: d };
  }
  function loadMgr(only) {
    var cs = only || Object.keys(MG_LOB);
    return Promise.all(cs.map(function (c) {
      var f = { lob_tipo: [MG_LOB[c][0]], date_type: MG_LOB[c][1], organic: organicOn() ? 'budget' : '', coibr: state.coibr };
      var key = 'mg' + JSON.stringify(f);
      var p = cache[key] ? Promise.resolve(cache[key]) : fetch(mgrApi('getData'), {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'google.script.run' }, body: JSON.stringify({ args: [f] }),
      }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.status); return j.result; }); })
        .then(function (res) { cache[key] = res; return res; });
      return p.then(mgSeries).catch(function (e) { console.warn('[hub-slides] P&L Managerial ' + c + ':', e); return { error: (e && e.message) || String(e) }; });
    })).then(function (r) { var o = {}; cs.forEach(function (c, i) { o[c] = r[i]; }); return o; });
  }
  function wrap2(t) { var i = t.indexOf(' '); return i < 0 ? [t] : [t.slice(0, i), t.slice(i + 1)]; }
  function m2(v) { var m = Math.round(v / 1e4) / 100; return (m > 0 ? '+' : m < 0 ? '−' : '') + Math.abs(m).toFixed(2); }
  function bridgeSvg(r) {
    var Wc = 922, Hc = 254, x0 = 6, top = 32, bot = 198;
    var bars = [{ lbl: 'Budget', end: true, v: r.goalOC }].concat(r.steps.map(function (s) { return { lbl: s.label.replace(/^Palancas /, '').replace(' - ', '-'), d: s.delta, pal: /^Palancas /.test(s.label) }; }))
      .concat([{ lbl: 'Baseline', end: true, base: true, v: r.baselineOC }]);
    var cum = r.goalOC, lv = [r.goalOC, r.baselineOC];
    bars.forEach(function (b) { if (b.end) return; b.a = cum; cum += b.d; b.b = cum; lv.push(b.a, b.b); });
    var lo = Math.min.apply(null, lv), hi = Math.max.apply(null, lv), span = (hi - lo) || 1;
    var floor = lo > 0 ? Math.max(0, lo - span * 0.6) : lo - span * 0.1, ceil = hi + span * 0.08;
    var y = function (v) { return top + (ceil - v) / (ceil - floor) * (bot - top); };
    var slot = (Wc - x0) / bars.length, bw = Math.min(46, slot * 0.62);
    var svg = '<svg viewBox="0 0 ' + Wc + ' ' + Hc + '" class="hs-brs">';
    var pal = bars.map(function (b, i) { return b.pal ? i : -1; }).filter(function (i) { return i >= 0; });
    if (pal.length) {
      var px = x0 + slot * pal[0] + 2, pw = slot * pal.length - 4;
      svg += '<rect x="' + px.toFixed(1) + '" y="4" width="' + pw.toFixed(1) + '" height="' + (Hc - 8) + '" rx="8" fill="#f6f4fe"/>' +
        '<text x="' + (px + pw / 2).toFixed(1) + '" y="20" class="hs-brg">Palancas de negocio · por región</text>';
    }
    bars.forEach(function (b, i) {
      var cx = x0 + slot * i + slot / 2, ya, yb, fill, txt, ty;
      if (b.end) {
        ya = y(b.v); yb = bot; fill = b.base ? '#550fed' : '#b9bcc6'; txt = m1(b.v); ty = ya - 6;
      } else {
        ya = y(Math.max(b.a, b.b)); yb = y(Math.min(b.a, b.b)); fill = b.d >= 0 ? '#1a9e5a' : '#d4373a'; txt = m2(b.d);
        ty = b.d >= 0 ? ya - 6 : yb + 14;
        if (i < bars.length - 1) {
          var nx = x0 + slot * (i + 1) + slot / 2 - bw / 2, ly = y(b.b);
          svg += '<line x1="' + (cx + bw / 2).toFixed(1) + '" x2="' + nx.toFixed(1) + '" y1="' + ly.toFixed(1) + '" y2="' + ly.toFixed(1) + '" stroke="#b5b5c0" stroke-dasharray="3 2"/>';
        }
      }
      if (i === 0) { var gy = y(r.goalOC); svg += '<line x1="' + (cx + bw / 2).toFixed(1) + '" x2="' + (x0 + slot * 1.5 - bw / 2).toFixed(1) + '" y1="' + gy.toFixed(1) + '" y2="' + gy.toFixed(1) + '" stroke="#b5b5c0" stroke-dasharray="3 2"/>'; }
      svg += '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + ya.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1.5, yb - ya).toFixed(1) + '" rx="2" fill="' + fill + '"/>';
      if (b.end && floor > 0) svg += '<path d="M' + (cx - bw / 2 - 3) + ' ' + (bot - 14) + ' l' + (bw + 6) + ' -6 M' + (cx - bw / 2 - 3) + ' ' + (bot - 8) + ' l' + (bw + 6) + ' -6" stroke="#fff" stroke-width="3"/>';
      svg += '<text x="' + cx.toFixed(1) + '" y="' + ty.toFixed(1) + '" class="hs-brv' + (b.end ? ' hs-brve' : '') + '">' + txt + '</text>';
      wrap2(b.lbl).forEach(function (t, k) { svg += '<text x="' + cx.toFixed(1) + '" y="' + (bot + 18 + k * 14) + '" class="hs-brl' + (b.end ? ' hs-brle' : '') + '">' + esc(t) + '</text>'; });
    });
    svg += '<line x1="' + x0 + '" x2="' + Wc + '" y1="' + bot + '" y2="' + bot + '" stroke="#c9c9d2"/></svg>';
    return svg;
  }
  function brTop(s) {
    var ds = s.details.filter(function (x) { return !x.pxq; }).sort(function (a, b) { return Math.abs(b.delta) - Math.abs(a.delta); })[0];
    return ds && Math.abs(ds.delta) >= 5e3 ? ds : null;
  }
  function bridgeTable(r) {
    var rows = r.steps.map(function (s) {
      var vol = s.details.filter(function (x) { return x.pxq; }), t = brTop(s);
      return '<tr><td class="hs-btl">' + esc(s.label) + '</td><td class="hs-btv ' + cls(s.delta) + '">' + m2(s.delta) + '</td>' +
        (vol.length ? '<td class="' + cls(vol[0].delta) + '">' + m2(vol[0].delta) + '</td><td class="' + cls(vol[1].delta) + '">' + m2(vol[1].delta) + '</td>' : '<td>—</td><td>—</td>') +
        '<td class="hs-btd">' + (t ? esc(t.label) + ' <b class="' + cls(t.delta) + '">' + m2(t.delta) + '</b>' : '') + '</td></tr>';
    }).join('');
    return '<table class="hs-bt"><thead><tr><th class="hs-btl">Grupo</th><th>Δ vs Bud</th><th>Efecto vol. (GB)</th><th>Efecto margen</th><th class="hs-btd">Mayor apertura</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  function bridgeDraft(r, qn) {
    var d = r.baselineOC - r.goalOC, st = r.steps.slice().sort(function (a, b) { return a.delta - b.delta; });
    var neg = st.filter(function (s) { return s.delta < 0; }).slice(0, 3), pos = st.filter(function (s) { return s.delta > 0; }).reverse().slice(0, 2);
    var one = function (s) { var t = brTop(s); return s.label + ' ' + m2(s.delta) + 'M' + (t ? ' (' + t.label + ' ' + m2(t.delta) + 'M)' : ''); };
    return qn + ': OC ' + m1(r.baselineOC) + 'M vs Budget ' + m1(r.goalOC) + 'M (' + m2(d) + 'M' + (r.goalOC > 0 ? ', ' + pc((r.baselineOC / r.goalOC - 1) * 100) : '') + ').\n' +
      (neg.length ? 'Restan: ' + neg.map(one).join('; ') + '.\n' : '') + (pos.length ? 'Suman: ' + pos.map(one).join('; ') + '.' : '');
  }
  function sB2BBridge(d, qi) {
    var qn = 'Q' + (qi + 1), title = 'B2B · OC Bridge ' + qn + ' · Baseline vs Budget';
    var qk = d && d.quarters && d.quarters[qi];
    if (!d || d.error || !qk || !d.total || !window.OcBridge) {
      return head(title) + '<div class="hs-err">No se pudo leer el P&L Accounting para el bridge' + (d && d.error ? ': ' + esc(d.error) : '') + '.</div>' + foot();
    }
    var r = window.OcBridge.compute(d.total, [qk], window.OcBridge.b2bSplits(d)), dl = r.baselineOC - r.goalOC;
    return head(title, perSub(range(qi * 3, qi * 3 + 2)) + ' · USD $M · Δ OC ' + '<b class="' + cls(dl) + '">' + m2(dl) + 'M</b>' + (r.goalOC > 0 ? ' (' + pc((r.baselineOC / r.goalOC - 1) * 100) + ')' : '')) +
      '<div class="hs-br"><div class="hs-brm">' + bridgeSvg(r) + bridgeTable(r) + '</div>' +
      '<div class="hs-brs2">' + noteBox('b2bsec_bridge_' + qn.toLowerCase(), 'Lectura', bridgeDraft(r, qn)) + '</div></div>' +
      '<div class="hs-otn hs-btn">Mismo bridge que el P&L Accounting (B2B, Baseline vs Budget). Palancas: UPF + fees + descuentos, COI, tarjetas, TPCs, costo de venta, servicios tercerizados; Iniciativas = MAY flights / dest. serv. y MIN cruceros · ' +
      'Incentivos Regionales: back-end, other incentives, media revenue · Marketing: directo + media cost · Fixed Cost: P&amp;E de canales y marketing, fulfilment · Efecto vol. = Δ GB × margen del Budget.' + (organicOn() ? ' Organic: todo a TC Budget.' : '') + '</div>' + foot();
  }
  function sB2BCover() {
    var p = state.month.split('-');
    return coverHtml('B2B Business Performance', 'B2B · API · HTML', MES_EN[+p[1] - 1] + ' ' + p[0] + ' close · vs Budget');
  }
  // Carátulas con el separador del deck de RR: fondo gris claro, franjas grises a la izquierda y el título violeta al centro.
  function coverHtml(t1, t2, t3) {
    var bars = '';
    for (var i = 0; i < 6; i++) bars += '<i style="top:' + (30 + i * 115) + 'px"></i>';
    return '<div class="hs-cover"><div class="hs-cvbars">' + bars + '</div><div class="hs-cvc"><div class="hs-cv1">' + t1 + '</div>' +
      (t2 ? '<div class="hs-cv2">' + t2 + '</div>' : '') + (t3 ? '<div class="hs-cv3">' + t3 + '</div>' : '') + '</div></div>';
  }
  // Carátula de sección (2026-12-07): el deck va por secciones White Labels · B2B (API + HTML) · B2B API · B2B HTML
  function sSecCover(t1, t2) {
    var p = state.month.split('-');
    return coverHtml(t1, t2, MES_EN[+p[1] - 1] + ' ' + p[0] + ' close · vs Budget');
  }
  // ── Flow Run Rate 99% (deck=rr, 2026-12-11, Diego) ─────────────────────────────────────────
  // El deck "RR - Dic Marzo" con los datos de la app: resumen del semestre que se proyecta (real + Run Rate) vs Forecast y vs
  // Budget (+ OC vs Last Run Rate), y por negocio (B2B2C · HTML · API) el FY por trimestre y el back up mensual. Textos editables.
  var RR_COLS = [['min', 'HTML'], ['may', 'API'], ['b2b2c', 'B2B2C'], ['total', 'Total']];
  var RR_NAME = { b2b2c: 'B2B2C', min: 'HTML', may: 'API', total: 'Total' };
  // Semestre que se proyecta: el que contiene el primer mes de Run Rate
  function rrHalf() { var ci = closedIdx(); return ci < 5 ? range(0, 5) : range(6, 11); }
  function rrHalfTag() { return (rrHalf()[0] ? 'H2' : 'H1') + "'" + fyTag().slice(3); }
  function rrRound() { var P = fyPeriods(), ci = closedIdx(); return ci >= 11 ? '' : MES[+P[ci + 1].slice(5) - 1] + '–' + MES[+P[11].slice(5) - 1]; }
  function mUsd(v) { return money(v); }
  function pcOk(p) { return isFinite(p) && Math.abs(p) < 200 ? ' (' + pc(p) + ')' : ''; }
  function vsLine(o, gk, gName) {
    var g = o[gk], d = o.act - g, p = g > 0 ? (o.act / g - 1) * 100 : NaN;
    return g ? '<div class="hs-kb ' + clsVs(d, p) + '">' + mUsd(d) + pcOk(p) + ' vs ' + gName + '</div>' : '<div class="hs-kb">sin ' + gName + '</div>';
  }
  function rrCell(arr, idx, goal) {
    var o = agg(arr, idx);
    return '<div class="hs-k"><div class="hs-kv">' + m1(o.act) + '</div><div class="hs-ky ' + cls(o.yoy) + '">' + pc(o.yoy) + ' YoY</div>' +
      (goal === 'fc' ? vsLine(o, 'fc', 'Forecast') : vsLine(o, 'bud', 'Budget') + '<div class="hs-km">' + vsLine(o, 'lrr', 'LRR').replace('hs-kb', 'hs-krr') + '</div>') + '</div>';
  }
  function rrTot(k, mk, gk) { var o = agg(state.data[k].s[mk], rrHalf()); return o[gk] ? o.act - o[gk] : NaN; }
  function rrDraft() {
    return RR_COLS.slice(0, 3).map(function (c) {
      var o = agg(state.data[c[0]].s.oc, rrHalf()), n = agg(state.data[c[0]].s.nr, rrHalf());
      return c[1] + ' → OC ' + mUsd(o.act - o.bud) + ' vs Budget y ' + mUsd(o.act - o.fc) + ' vs Forecast; NR ' + mUsd(n.act - n.bud) + ' vs Budget.';
    }).join('\n');
  }
  function sRrSummary(goal) {
    if (closedIdx() >= 11) return head('Run Rate') + '<p class="hs-err">Con el año cerrado no hay Run Rate.</p>' + foot();
    var h = rrHalf(), P = fyPeriods(), fc = rrTot('total', 'oc', 'fc'), bu = rrTot('total', 'oc', 'bud'), lr = rrTot('total', 'oc', 'lrr');
    var t = rrHalfTag() + ' | Run Rate projected ' + (goal === 'fc' ? mUsd(fc) + ' vs FC and ' + mUsd(bu) + ' vs budget' : mUsd(bu) + ' vs budget and ' + mUsd(fc) + ' vs FC');
    var cols = RR_COLS.map(function (c) { return { name: c[1], s: state.data[c[0]].s }; });
    var g = gridTop(cols, monthLabel(P[h[0]]) + ' – ' + monthLabel(P[h[5]]) + ' (6)') +
      ROWS.map(function (r) {
        return '<div class="hs-gl"><b>' + r[1] + '</b><span>USD $M</span></div>' + cols.map(function (c) { return rrCell(c.s[r[0]], h, goal); }).join('');
      }).join('') + '</div>';
    var side = goal === 'fc' ? noteBox('rr_sum_fc', 'Comentarios', rrDraft())
      : '<div class="hs-sideh">' + rrHalfTag() + ' Operating Contribution: <b class="' + cls(lr) + '">' + (isFinite(lr) ? mUsd(lr) : 'n/d') + '</b> vs Last Run Rate</div>' +
        noteBox('rr_sum_bud', 'Comentarios', '');
    return head('<span style="font-size:28px">' + esc(t) + '</span>', 'Proyección = real hasta ' + monthLabel(state.month) + ' + Run Rate ' + rrRound() +
        (goal === 'fc' ? ' · Forecast: Bridge to budget (hasta OC)' : ' · LRR = Last Run Rate, la ronda anterior del Run Rate'), true) +
      '<div class="hs-rrs"><div class="hs-res">' + g + '</div><div class="hs-side">' + side + '</div></div>' + foot();
  }
  // Gap del semestre (deck "RR - Dic Marzo", slide 2; 2026-12-11, Diego): OC total (B2B + B2B2C) del semestre que se proyecta en cuatro
  // barras, Forecast (FC1 = Bridge to budget) → Run Rate vigente (Conservative RR) → Budget → Last Run Rate, con el salto entre cada una.
  // La llave arriba parte el gap FC1 → Budget en lo que ya cierra el Run Rate y lo que falta. Comentario con borrador por canal.
  function sRrGap() {
    if (closedIdx() >= 11) return head('Run Rate') + '<p class="hs-err">Con el año cerrado no hay Run Rate.</p>' + foot();
    var h = rrHalf(), P = fyPeriods(), hn = rrHalfTag().slice(0, 2), o = agg(state.data.total.s.oc, h);
    var fm = function (v) { var x = v / 1e6; return (x < 0 ? '−' : '') + '$' + Math.abs(x).toFixed(1) + 'M'; };
    var fs = function (v) { var x = v / 1e6; return (x < 0 ? '−' : '+') + '$' + Math.abs(x).toFixed(1) + 'M'; };
    var bars = [{ v: o.fc, l: hn + ' FC1', s: 'Forecast', c: '#9270f4' }, { v: o.act, l: 'Conservative RR', s: 'Run Rate vigente', c: '#5626e9' },
      { v: o.bud, l: hn + ' Budget', s: 'goal', c: '#c4b8f7' }, { v: o.lrr, l: 'Last Run Rate', s: 'ronda anterior', c: '#cacad3' }];
    var Wc = 1180, Hc = 450, bot = 380, top = 190, slot = Wc / 4, bw = slot * 0.42;
    var hi = Math.max.apply(null, bars.map(function (b) { return Math.max(b.v, 0); })) || 1;
    var y = function (v) { return bot - Math.max(v, 0) / hi * (bot - top); };
    var cx = function (i) { return slot * i + slot / 2; };
    var svg = '<svg viewBox="0 0 ' + Wc + ' ' + Hc + '" class="hs-gps">';
    bars.forEach(function (b, i) {
      var x = cx(i) - bw / 2, yy = y(b.v);
      svg += '<rect x="' + x.toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(2, bot - yy).toFixed(1) + '" rx="3" fill="' + b.c + '"/>' +
        '<text x="' + cx(i).toFixed(1) + '" y="' + (yy - 10).toFixed(1) + '" class="hs-gpv">' + fm(b.v) + '</text>' +
        '<text x="' + cx(i).toFixed(1) + '" y="' + (bot + 28) + '" class="hs-gpl">' + esc(b.l) + '</text>' +
        '<text x="' + cx(i).toFixed(1) + '" y="' + (bot + 48) + '" class="hs-gps2">' + esc(b.s) + '</text>';
      if (i < 3) {
        var n = bars[i + 1], d = n.v - b.v, p = b.v ? d / Math.abs(b.v) * 100 : NaN, mx = cx(i) + slot / 2, ly = y(b.v);
        svg += '<line x1="' + (cx(i) + bw / 2).toFixed(1) + '" x2="' + (cx(i + 1) - bw / 2).toFixed(1) + '" y1="' + ly.toFixed(1) + '" y2="' + ly.toFixed(1) + '" stroke="#b9b9c3" stroke-dasharray="3 3"/>' +
          '<rect x="' + (mx - 62).toFixed(1) + '" y="' + (Math.min(ly, y(n.v)) - 62).toFixed(1) + '" width="124" height="50" rx="9" class="' + (d >= 0 ? 'hs-gpup' : 'hs-gpdn') + '"/>' +
          '<text x="' + mx.toFixed(1) + '" y="' + (Math.min(ly, y(n.v)) - 40).toFixed(1) + '" class="hs-gpd ' + (d >= 0 ? 'hs-up' : 'hs-dn') + '">' + fs(d) + '</text>' +
          '<text x="' + mx.toFixed(1) + '" y="' + (Math.min(ly, y(n.v)) - 21).toFixed(1) + '" class="hs-gpp ' + (d >= 0 ? 'hs-up' : 'hs-dn') + '">' + (isFinite(p) ? pc(p, 1) : '') + '</text>';
      }
    });
    // Llave sobre FC1 … Budget
    var gap = o.bud - o.fc, gp = o.fc ? gap / Math.abs(o.fc) * 100 : NaN, x1 = cx(0), x2 = cx(2), xm = cx(1), by = 92;
    svg += '<path d="M' + x1 + ' ' + (by + 16) + ' v-6 q0 -10 10 -10 H' + (xm - 10) + ' q10 0 10 -10 q0 10 10 10 H' + (x2 - 10) + ' q10 0 10 10 v6" fill="none" stroke="#4301d0" stroke-width="3"/>' +
      '<text x="' + xm + '" y="' + (by - 52) + '" class="hs-gpt">' + hn + ' Budget vs ' + hn + ' FC1: ' + fs(gap) + (isFinite(gp) ? ' (' + pc(gp, 1) + ')' : '') + '</text>' +
      '<text x="' + xm + '" y="' + (by - 28) + '" class="hs-gpt2">' + hn + ' FC1 ' + fm(o.fc) + ' → ' + hn + ' Budget ' + fm(o.bud) + ' · ' + fm(gap) + ' = ' + fm(o.act - o.fc) + ' + ' + fm(o.bud - o.act) + '</text></svg>';
    // Borrador del comentario: gap FC1 vs Budget y lo que cierra el Run Rate, por canal
    var ch = [['may', 'API'], ['b2b2c', 'B2B2C'], ['min', 'HTML']].map(function (c) {
      var x = agg(state.data[c[0]].s.oc, h); return { n: c[1], gap: x.fc - x.bud, rr: x.act - x.fc };
    });
    var byGap = ch.slice().sort(function (a, b) { return Math.abs(b.gap) - Math.abs(a.gap); });
    var fcVsBud = o.fc - o.bud, pFb = o.bud ? fcVsBud / Math.abs(o.bud) * 100 : NaN, left = o.bud - o.act;
    var draft = hn + ' FC1 is ' + fm(Math.abs(fcVsBud)) + ' (' + pc(pFb) + ') ' + (fcVsBud < 0 ? 'below' : 'above') + ' ' + hn + ' Budget, mostly ' + byGap[0].n + ' (' + fs(byGap[0].gap) + '); ' +
      byGap.slice(1).map(function (c) { return c.n + ' ' + fs(c.gap); }).join(', ') + '. The Conservative RR ' + (o.act >= o.fc ? 'already closes ' + fm(o.act - o.fc) + ' of that gap' : 'adds ' + fs(o.act - o.fc) + ' vs FC1') +
      ' (' + ch.map(function (c) { return c.n + ' ' + fs(c.rr); }).join(', ') + '), ' + (left > 0 ? 'leaving ' + fm(left) + ' to reach Budget.' : 'already above Budget by ' + fm(-left) + '.');
    var t1 = rrHalfTag() + ' | Conservative Run Rate ' + (o.act >= o.fc ? 'projects to achieve ' + hn + ' FC1 OC' : 'projects ' + fs(o.act - o.fc) + ' vs ' + hn + ' FC1 OC') + ' <small>(total B2B Business).</small>';
    var t2 = o.act < o.bud ? hn + ' Budget is still the goal in our best guess projection' : 'Conservative Run Rate reaches ' + hn + ' Budget';
    return head('<span class="hs-gpt1">' + t1 + '</span><span class="hs-gpt3">' + esc(t2) + '</span>',
        'Operating Contribution ' + monthLabel(P[h[0]]) + ' – ' + monthLabel(P[h[5]]) + ' · real hasta ' + monthLabel(state.month) + ' + Run Rate ' + rrRound() +
        ' · LRR = ronda anterior del Run Rate · FC1 = Forecast (Bridge to budget)', true) +
      svg + '<div class="hs-gpn">' + noteBox('rr_gap', '', draft) + '</div>' + foot();
  }
  // FY por trimestre (NR y OC): LY · real / Run Rate (rayado si el trimestre tiene meses de Run Rate) · Budget, YoY debajo, FY al costado
  function qSeries(arr) {
    return [0, 1, 2, 3].map(function (q) { var o = agg(arr, range(q * 3, q * 3 + 2)); return { act: o.act, bud: o.bud, ly: o.ly, yoyN: o.yoyOk ? o.yoyN : NaN }; });
  }
  function fyM(v) { var m = v / 1e6; return '$' + (Math.abs(m) >= 100 ? Math.round(m) : m.toFixed(1)) + 'M'; }
  function sRrQuarter(c) {
    var s = state.data[c].s, ci = closedIdx(), qci = Math.floor((ci + 1) / 3) - 1, Q = ['Q1', 'Q2', 'Q3', 'Q4'];
    var org = state.data[organicOn() ? c : 'org_' + c] || state.data[c], fn = agg(org.s.nr, range(0, 11)), fo = agg(org.s.oc, range(0, 11)), fa = agg(s.nr, range(0, 11)), fb = agg(s.oc, range(0, 11));
    var t = (c === 'min' ? 'B2B-MIN' : RR_NAME[c]) + ' ' + fyTag() + ' | Proyectamos cerrar el año con NR de ' + fyM(fa.act) + ' (' + pc(fn.yoy) + ' YoY) y Op. Cont. de ' + fyM(fb.act) + ' (' + pc(fo.yoy) + ' YoY).';
    var hatch = 'background:repeating-linear-gradient(45deg,' + OM_C.base + ' 0 2px,#efeafd 2px 4.5px);outline:1px solid ' + OM_C.base;
    return head('<span style="font-size:' + (t.length > 90 ? 22 : 25) + 'px">' + esc(t) + '</span>', 'FY = real hasta ' + monthLabel(state.month) + ' + Run Rate ' + rrRound() + ' · YoY vs mismo trimestre del año anterior' + (organicOn() ? ' (real a TC LY)' : '')) +
      '<div class="hs-omleg"><span><i class="hs-omi" style="background:' + OM_C.ly + '"></i>LY</span>' +
      '<span><i class="hs-omi" style="background:' + OM_C.base + '"></i>Actuals</span><span><i class="hs-omi" style="' + hatch + '"></i>Actuals + Run Rate</span>' +
      '<span><i class="hs-omi" style="background:' + OM_C.bud + '"></i>Budget</span><span class="hs-omu">USD $M</span></div>' +
      omPanel('q' + c, 'nr', qSeries(s.nr), 'Net Revenue', qci, Q) + omPanel('q' + c, 'oc', qSeries(s.oc), 'Operating Contribution', qci, Q, qSeries(s.gb)) +
      '<div class="hs-omhl">' + noteBox('rq_' + c, 'Notas', '') + '</div>' + foot();
  }
  // MTD del mes en curso (Daily, gestional): gráfico diario de FVM y tablas GB / NR / FVM vs el objetivo (public/daily-embed.js, embed=mtd)
  function sRrMtd(lob, cmp, dm, label) {
    var P = fyPeriods(), nx = P[closedIdx() + 1] || state.month;
    var t = label + ' · ' + MES_EN[+nx.slice(5) - 1] + ' MTD vs ' + { runrate: 'Run Rate', lastrunrate: 'Last Run Rate', budget: 'Budget' }[cmp];
    var src = basePath() + '/daily?embed=mtd&lob=' + lob + '&cmp=' + cmp + '&dm=' + dm + '&metric=fvm&organic=' + (organicOn() ? 'yes' : 'no') +
      '&coibr=' + state.coibr + '&t=' + encodeURIComponent(t);
    return '<iframe class="hs-ifr hs-ifr-mtd" src="' + esc(src) + '" title="' + esc(t) + '"></iframe>';
  }
  // Main Partners Trend (P&L Managerial, B2B2C): Top 5 partner × país por Net Revenue del FY (real + proyección), el resto agrupado.
  // La slide de FVM usa los mismos 5. TBD y "(Sin partner)" no entran al ranking (quedan en Resto, que sale por diferencia con el total).
  var PAIS_ISO = { brasil: 'BR', brazil: 'BR', argentina: 'AR', mexico: 'MX', chile: 'CL', colombia: 'CO', peru: 'PE', uruguay: 'UY', ecuador: 'EC',
    paraguay: 'PY', bolivia: 'BO', 'estados unidos': 'US', usa: 'US', 'united states': 'US', 'costa rica': 'CR', panama: 'PA', espana: 'ES', spain: 'ES' };
  function paisIso(p) {
    var n = String(p || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    return PAIS_ISO[n] || (n.indexOf('other') >= 0 ? 'Otros' : String(p || '').slice(0, 3).toUpperCase());
  }
  function rrPartners() {
    var m = state.mg && state.mg.b2b2c;
    if (!m || m.error || !m.raw) return null;
    if (m.top) return m;
    var d = m.raw, P = fyPeriods(), L = P.map(function (ym) { return MES[+ym.slice(5) - 1] + '-' + ym.slice(2, 4); });
    var A = d.partnerCountryMonthly || {}, B = d.budgetPartnerCM || {}, LY = d.lyPartnerCM || {}, Y = (d.yoy && d.yoy.partnerCountryMonthly) || null;
    function v(src, e, l, k) { var x = src[e.pais] && src[e.pais][e.p] && src[e.pais][e.p][l]; return (x && x[k]) || 0; }
    var ents = {};
    [A, B, LY].forEach(function (src) { Object.keys(src).forEach(function (pa) { Object.keys(src[pa] || {}).forEach(function (p) { ents[pa + '§' + p] = { pais: pa, p: p }; }); }); });
    var list = Object.keys(ents).map(function (k) {
      var e = ents[k];
      ['nr', 'fvm'].forEach(function (mk) {
        var key = mk === 'nr' ? 'net_revenue' : 'npv';
        e[mk] = L.map(function (l) { return { act: v(A, e, l, key), bud: v(B, e, l, key), ly: v(LY, e, l, key), yoyN: v(Y || A, e, l, key) }; });
      });
      e.rank = agg(e.nr, range(0, 11)).act;
      e.name = e.p + ' ' + paisIso(e.pais);
      return e;
    }).filter(function (e) { var n = String(e.p).trim().toUpperCase(); return n !== 'TBD' && n !== '(SIN PARTNER)'; })
      .sort(function (a, b) { return b.rank - a.rank; });
    var top = list.slice(0, 5);
    function resto(mk) {
      return m.s[mk].map(function (t, i) {
        var o = { act: t.act, bud: t.bud, ly: t.ly, yoyN: t.yoyN };
        top.forEach(function (e) { var x = e[mk][i]; o.act -= x.act; o.bud -= x.bud; o.ly -= x.ly; o.yoyN -= x.yoyN; });
        return o;
      });
    }
    m.top = top; m.resto = { nr: resto('nr'), fvm: resto('fvm') };
    return m;
  }
  function m2s(v) { var x = v / 1e6; return (x < 0 ? '−' : '') + Math.abs(x).toFixed(2); }
  function sRrPartners(mk) {
    var lbl = mk === 'nr' ? 'Net Revenue' : 'FVM', m = rrPartners();
    var t = 'B2B2C ' + fyTag() + ' | Main Partners Trend · ' + lbl;
    if (!m) return head(t, 'P&L Managerial') + '<div class="hs-err">No se pudo leer el P&amp;L Managerial' + (state.mg && state.mg.b2b2c && state.mg.b2b2c.error ? ': ' + esc(state.mg.b2b2c.error) : '') + '.</div>' + foot();
    var ci = m.ci;
    var body = m.top.map(function (e) { return ptRows(e.name, e[mk], '', ci); }).join('') + ptRows('Resto', m.resto[mk], 'hs-ptr', ci) + ptRows('Total B2B2C', m.s[mk], 'hs-ptt', ci);
    return head(t, 'USD M · Δ vs Budget · YoY vs ' + "FY'" + (+fyTag().slice(3) - 1) + (organicOn() ? ' · Organic (TC Budget)' : '') +
        ' · Top 5 partner × país por Net Revenue del FY (real hasta ' + (ci >= 0 ? monthLabel(fyPeriods()[ci]) : '—') + ' + proyección)', true) +
      ptTable('Partner · país', ci, body) +
      '<div class="hs-otn">P&amp;L Managerial (gestional) · B2B2C por fecha de venta · FVM ' + (state.coibr === 'excl' ? 'sin' : 'con') + ' COI Brasil · Resto = total − Top 5 (incluye TBD)</div>' + foot();
  }
  // Tabla por trimestre (Main Partners / Main Country Trend): Actuals + Proy. · Δ Budget · YoY % por Q y el total del FY
  function ptQs(ci) { return [0, 1, 2, 3].map(function (q) { return q * 3 + 2 <= ci ? 'Actual' : q * 3 > ci ? 'Proy.' : 'Act + Proy.'; }); }
  function ptCls(x) { return !isFinite(x) || Math.abs(x) < 1e-9 ? '' : x > 0 ? 'hs-up' : 'hs-dn'; }
  // Con LY negativo (pasa en OC por país / producto) el YoY va sobre |LY|, como el Detalle del P&L Managerial: (real − LY) / |LY|
  function ptYoY(o) { return Math.abs(o.ly) > 1e-9 && o.yoyOk ? (o.yoyN - o.ly) / Math.abs(o.ly) * 100 : NaN; }
  function ptRows(name, arr, cls, ci) {
    var qs = ptQs(ci);
    var cols = [0, 1, 2, 3].map(function (q) { return agg(arr, range(q * 3, q * 3 + 2)); }).concat([agg(arr, range(0, 11))]);
    var td = function (i, h) { return '<td class="' + (i === 4 ? 'hs-ptf' : qs[i] === 'Proy.' ? 'hs-ptp' : '') + '">' + h + '</td>'; };
    return '<tr class="hs-pt1' + (cls ? ' ' + cls : '') + '"><td rowspan="3" class="hs-ptn">' + esc(name) + '</td><td class="hs-ptl">Actuals + Proy.</td>' +
        cols.map(function (o, i) { return td(i, '<b>' + m2s(o.act) + '</b>'); }).join('') + '</tr>' +
      '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="hs-ptl">Δ Budget</td>' + cols.map(function (o, i) {
        var dd = o.act - o.bud; return td(i, o.bud || o.act ? '<span class="' + ptCls(dd) + '">' + (dd > 0 ? '+' : '') + m2s(dd) + '</span>' : '—'); }).join('') + '</tr>' +
      '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="hs-ptl">YoY %</td>' + cols.map(function (o, i) {
        var y = ptYoY(o); return td(i, isFinite(y) && Math.abs(y) < 1000 ? '<span class="' + ptCls(y) + '">' + pc(y, 1) + '</span>' : (isFinite(y) ? '<span class="' + (y > 0 ? 'hs-up">&gt;+999%' : 'hs-dn">&lt;−999%') + '</span>' : '—')); }).join('') + '</tr>';
  }
  function ptTable(first, ci, body) {
    var qs = ptQs(ci);
    return '<table class="hs-pt"><thead><tr><th class="hs-ptn">' + esc(first) + '</th><th class="hs-ptl">USD M</th>' +
        qs.map(function (s, i) { return '<th' + (s === 'Proy.' ? ' class="hs-ptp"' : '') + '>Q' + (i + 1) + '<small>' + s + '</small></th>'; }).join('') +
        '<th class="hs-ptf">Total ' + fyTag() + '</th></tr></thead><tbody>' + body + '</tbody></table>';
  }
  // Main Country / Product Trend (deck "RR - Dic Marzo", slides 23 y 31; 2026-12-11, Diego): OC por trimestre del contable (Hub, real +
  // Run Rate, mismo número que "FY por trimestre"), por país / producto. Los bloques salen de pedidos con filtro de país × producto
  // (RR_MIX_REQ, ver loadAll) y el Resto por diferencia con el total del canal. Bloques como la "Tabla ad-hoc" del P&L Managerial:
  //   HTML: Brasil · Packages, Brasil · Hotels + Flights, México, New Markets (Argentina + Colombia), Resto (otros países, otros productos
  //         de Brasil y RG = recupero COI Brasil) · API: Brasil, Mexico, Globales (other countries), Resto de países.
  var RR_MIX = {
    min: { rest: 'Resto', items: [['Brasil · Packages', ['mx_hbp']], ['Brasil · Hotels + Flights', ['mx_hbh', 'mx_hbf']], ['México', ['mx_hmx']], ['New Markets', ['mx_hnm']]] },
    may: { rest: 'Resto de países', items: [['Brasil', ['mx_abr']], ['Mexico', ['mx_amx']], ['Globales', ['mx_agl']]] },
  };
  // Suma (o resta, sg[j] = −1) mes a mes de series {act, bud, fc, ly, yoyN}; yoyN null si falta en alguna
  function sumSeries(arrs, sg) {
    return range(0, 11).map(function (i) {
      var o = { act: 0, bud: 0, fc: 0, ly: 0, yoyN: 0 };
      arrs.forEach(function (a, j) {
        var x = a && a[i], s = sg ? sg[j] : 1; if (!x) return;
        o.act += s * x.act; o.bud += s * x.bud; o.fc += s * (x.fc || 0); o.ly += s * x.ly;
        o.yoyN = o.yoyN == null || x.yoyN == null || !isFinite(x.yoyN) ? null : o.yoyN + s * x.yoyN;
      });
      return o;
    });
  }
  function sRrMix(c) {
    var t = (c === 'min' ? 'B2B-MIN' : 'B2B-MAY') + ' ' + fyTag() + ' | Main Country/Product Trend';
    var def = RR_MIX[c], tot = state.data[c].s.oc, ci = closedIdx();
    var items = def.items.map(function (e) {
      return { name: e[0], s: sumSeries(e[1].map(function (k) { return state.data[k] ? state.data[k].s.oc : null; })) };
    });
    var rest = sumSeries([tot].concat(items.map(function (e) { return e.s; })), [1].concat(items.map(function () { return -1; })));
    var body = items.map(function (e) { return ptRows(e.name, e.s, '', ci); }).join('') + ptRows(def.rest, rest, 'hs-ptr', ci) +
      ptRows('Total B2B ' + (c === 'min' ? 'HTML' : 'API'), tot, 'hs-ptt', ci);
    // Borrador de comentarios: el último trimestre del semestre que se proyecta (Q4 en H2), por bloque
    var lq = rrHalf()[5] >= 11 ? 3 : 1, qi = range(lq * 3, lq * 3 + 2);
    var draft = items.concat([{ name: def.rest, s: rest }]).map(function (e) {
      var o = agg(e.s, qi), y = ptYoY(o), d = o.act - o.bud;
      return e.name + ': Q' + (lq + 1) + ' OC ' + (o.act < 0 ? '−' : '') + '$' + m2s(Math.abs(o.act)) + 'M, ' + (d >= 0 ? '+' : '') + m2s(d) + ' vs Budget' + (isFinite(y) && Math.abs(y) < 1000 ? ', ' + pc(y) + ' YoY' : '') + '.';
    }).join('\n');
    return head(esc(t), 'Operating Contribution · USD M · Δ vs Budget · YoY vs ' + "FY'" + (+fyTag().slice(3) - 1) + (organicOn() ? ' · Organic (TC Budget)' : '') +
        ' · real hasta ' + (ci >= 0 ? monthLabel(fyPeriods()[ci]) : '—') + ' + Run Rate', true) +
      '<div class="hs-mix">' + ptTable(c === 'min' ? 'País · Producto' : 'País', ci, body) + '<div class="hs-side">' + noteBox('rmix_' + c, 'Comentarios', draft) + '</div></div>' +
      '<div class="hs-otn">Contable (Hub) · Resto = total del canal − los bloques de arriba' + (c === 'min' ? ' (incluye RG = recupero COI Brasil)' : '') + '</div>' + foot();
  }
  // Bridge Run Rate vs Last Run Rate (OC del semestre) por canal: tres iniciativas editables (nombre y USD M) y el Resto por diferencia.
  // Textos en las notas del deck (rb_<canal>_n1..3 / _v1..3); al guardar se rehace la slide.
  function rbNum(f) {
    var n = state.notes[f]; if (!n || !n.text) return 0;
    var x = parseFloat(String(n.text).replace(/[^\d,.\-−]/g, '').replace('−', '-').replace(',', '.'));
    return isFinite(x) ? x * 1e6 : 0;
  }
  function rbBox(f, def, cls) {
    var n = state.notes[f], txt = n && n.text ? n.text : def;
    return '<div class="hs-rbe"><div class="hs-nx hs-rbx ' + cls + (n && n.text ? '' : ' hs-draft') + '"' + (state.canEdit ? ' contenteditable="true"' : '') +
      ' spellcheck="false" data-field="' + f + '">' + esc(txt) + '</div><div class="hs-nm"></div></div>';
  }
  function rrBridgeInner(c) {
    var o = agg(state.data[c].s.oc, rrHalf()), lrr = o.lrr, rr = o.act, diff = rr - lrr;
    var it = [1, 2, 3].map(function (i) { return { i: i, v: rbNum('rb_' + c + '_v' + i) }; });
    var resto = diff - it.reduce(function (a, x) { return a + x.v; }, 0);
    var steps = [{ v: lrr, tot: 1 }].concat(it.map(function (x) { return { v: x.v }; }), [{ v: resto, rest: 1 }, { v: rr, tot: 2 }]);
    var Wc = 1208, n = steps.length, slot = Wc / n, bw = slot * 0.62, top = 46, bot = 330, run = 0, lo = 0, hi = 0;
    steps.forEach(function (s) { if (s.tot) { run = s.v; lo = Math.min(lo, run); hi = Math.max(hi, run); } else { s.a = run; run += s.v; s.b = run; lo = Math.min(lo, s.a, s.b); hi = Math.max(hi, s.a, s.b); } });
    // Eje cortado (como el deck): si todo es positivo, la base queda un poco debajo del menor valor para que se vean las iniciativas
    var cut = lo >= 0 && hi > 0;
    if (cut) { lo = Math.max(0, Math.min.apply(null, steps.map(function (s) { return s.tot ? s.v : Math.min(s.a, s.b); })) - Math.max(hi * 0.04, (hi - Math.min.apply(null, steps.map(function (s) { return s.tot ? s.v : Math.min(s.a, s.b); }))) * 1.5)); }
    var y = function (val) { return bot - (Math.max(val, lo) - lo) / ((hi - lo) || 1) * (bot - top); };
    var fm = function (val, sg) { var x = val / 1e6; return (sg ? (x < 0 ? '−' : '+') : (x < 0 ? '−' : '')) + '$' + Math.abs(x).toFixed(2) + 'M'; };
    var svg = '<svg viewBox="0 0 ' + Wc + ' ' + (bot + 8) + '" class="hs-rbs">';
    steps.forEach(function (s, i) {
      var x = slot * i + (slot - bw) / 2, y1, y2, fill, lab;
      if (s.tot) { y1 = y(Math.max(s.v, 0)); y2 = y(Math.min(s.v, 0)) + (cut ? 6 : 0); fill = s.tot === 1 ? '#5626e9' : '#c4b8f7'; lab = fm(s.v); }
      else { y1 = y(Math.max(s.a, s.b)); y2 = y(Math.min(s.a, s.b)); fill = s.rest ? '#a1a1aa' : s.v >= 0 ? '#1a9e5a' : '#d4373a'; lab = fm(s.v, true); }
      svg += '<rect x="' + x.toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(2, y2 - y1).toFixed(1) + '" rx="3" fill="' + fill + '"/>';
      svg += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (y1 - 8).toFixed(1) + '" class="hs-rbv' + (s.tot ? ' hs-rbvt' : '') + '">' + lab + '</text>';
      if (i < n - 1) { var yn = y(s.tot ? s.v : s.b); svg += '<line x1="' + (x + bw).toFixed(1) + '" x2="' + (x + slot).toFixed(1) + '" y1="' + yn.toFixed(1) + '" y2="' + yn.toFixed(1) + '" stroke="#b9b9c3" stroke-dasharray="3 3"/>'; }
    });
    svg += '<line x1="0" x2="' + Wc + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" stroke="#d0d0d8"/></svg>';
    var lab = '<div class="hs-rbl"><div class="hs-rbc hs-rbct"><b>Last Run Rate</b><span>ronda anterior</span></div>' +
      it.map(function (x) {
        return '<div class="hs-rbc">' + rbBox('rb_' + c + '_n' + x.i, 'Iniciativa ' + x.i, 'hs-rbn') + rbBox('rb_' + c + '_v' + x.i, '', 'hs-rbvx') + '</div>';
      }).join('') +
      '<div class="hs-rbc"><b>Resto</b><span>por diferencia</span></div><div class="hs-rbc hs-rbct hs-rbcr"><b>Run Rate</b><span>vigente</span></div></div>';
    var P = fyPeriods(), h = rrHalf();
    return head(esc(RR_NAME[c]) + ' ' + rrHalfTag() + ' | Run Rate vs Last Run Rate: <span class="' + cls(diff) + '">' + fm(diff, true) + '</span> OC',
        'Operating Contribution ' + monthLabel(P[h[0]]) + ' – ' + monthLabel(P[h[5]]) + ' · Last RR = real + la ronda anterior del Run Rate · Run Rate = real + el vigente', true) +
      svg + lab + '<div class="hs-otn">Iniciativas: nombre y monto en USD M (ej. 0,25 o −0,10)' + (state.canEdit ? ', hacé clic para editar' : '') + ' · Resto = diferencia total − iniciativas' +
      (organicOn() ? ' · Organic: todo a TC Budget' : '') + ' · eje cortado: las barras de Last RR y Run Rate no arrancan en cero</div>' + foot();
  }
  function sRrBridge(c) { return '<div class="hs-rbw" data-rbridge="' + c + '">' + rrBridgeInner(c) + '</div>'; }
  function rrCover(t1, t2) {
    var p = state.month.split('-');
    return coverHtml(t1, t2, 'Run Rate ' + rrRound() + ' · ' + MES_EN[+p[1] - 1] + ' ' + p[0] + ' close');
  }
  function rrSlidesHtml() {
    var list = [
      ['Portada', coverHtml('Run Rate ' + rrRound(), 'B2B · B2B2C · ' + rrHalfTag(), (function () { var p = state.month.split('-'); return MES_EN[+p[1] - 1] + ' ' + p[0] + ' close · vs Forecast, Budget y Last Run Rate'; })())],
      ['Gap ' + rrHalfTag() + ' FC1 → Budget', sRrGap()],
      ['Resumen ' + rrHalfTag() + ' vs Forecast', sRrSummary('fc')],
      ['Resumen ' + rrHalfTag() + ' vs Budget y Last RR', sRrSummary('bud')],
      ['B2B2C · Carátula', rrCover('B2B2C', 'White Labels'), false, null, true],
      ['B2B2C FY por trimestre', sRrQuarter('b2b2c')],
      ['B2B2C back up mensual', sOcMonthly('b2b2c')],
      ['B2B2C MTD vs Budget', sRrMtd('b2bc', 'budget', 'gd', 'B2B2C'), true],
      ['B2B2C MTD vs Run Rate', sRrMtd('b2bc', 'runrate', 'gd', 'B2B2C'), true],
      ['B2B2C MTD vs Last Run Rate', sRrMtd('b2bc', 'lastrunrate', 'gd', 'B2B2C'), true],
      ['B2B2C Main Partners · Net Revenue', sRrPartners('nr')],
      ['B2B2C Main Partners · FVM', sRrPartners('fvm')],
      ['B2B2C bridge Run Rate vs Last RR', sRrBridge('b2b2c')],
      ['HTML · Carátula', rrCover('HTML', 'B2B MIN'), false, null, true],
      ['HTML FY por trimestre', sRrQuarter('min')],
      ['HTML back up mensual', sOcMonthly('min')],
      ['HTML MTD vs Budget', sRrMtd('html', 'budget', 'gd', 'HTML'), true],
      ['HTML MTD vs Run Rate', sRrMtd('html', 'runrate', 'gd', 'HTML'), true],
      ['HTML MTD vs Last Run Rate', sRrMtd('html', 'lastrunrate', 'gd', 'HTML'), true],
      ['HTML Main Country/Product Trend', sRrMix('min')],
      ['HTML bridge Run Rate vs Last RR', sRrBridge('min')],
      ['API · Carátula', rrCover('API', 'B2B MAY'), false, null, true],
      ['API FY por trimestre', sRrQuarter('may')],
      ['API back up mensual', sOcMonthly('may')],
      ['API MTD vs Budget (RI)', sRrMtd('api', 'budget', 'ri', 'API'), true],
      ['API MTD vs Run Rate (RI)', sRrMtd('api', 'runrate', 'ri', 'API'), true],
      ['API MTD vs Last Run Rate (RI)', sRrMtd('api', 'lastrunrate', 'ri', 'API'), true],
      ['API Main Country/Product Trend', sRrMix('may')],
      ['API bridge Run Rate vs Last RR', sRrBridge('may')],
    ];
    return framesHtml(list);
  }

  // Secciones B2B (2026-12-07, Diego: los equipos se separaron por director / VP en API y HTML). B2B (API + HTML) queda como el
  // total (híbrido hasta que termine el traspaso, y para contar cómo se compensan los dos canales); después API y HTML, cada uno
  // con sus slides contables y gestionales (Managerial, RI).
  function b2bSections(br) {
    return [
      ['B2B · Carátula', sSecCover('B2B', 'API + HTML'), false, null, true],
      ['B2B Results', sResults(ytdLabel() + ' | B2B Results', [col('b2b'), col('min'), col('may')])],
      ['B2B levers', sB2BLevers()],
      ['B2B · P&L H2 por quarter', sB2BPnl('b2b')],
      ['B2B · OC Bridge Q3', sB2BBridge(br, 2)],
      ['B2B · OC Bridge Q4', sB2BBridge(br, 3)],
      ['B2B API · Carátula', sSecCover('B2B API', 'MAY'), false, null, true],
      ['B2B API Evolution', sEvolution('may', 'Principales desafíos H2', 'may_challenges')],
      ['B2B API mensual vs Budget', sMayMonthly()],
      ['B2B API por región', sRegions('may')],
      ['B2B API NR y OC mensual vs Budget y LY', sOcMonthly('may')],
      ['B2B API NR y FVM mensual (Managerial, RI)', sMgrMonthly('may')],
      ['B2B API · P&L H2 por quarter', sB2BPnl('may')],
      ['B2B HTML · Carátula', sSecCover('B2B HTML', 'MIN'), false, null, true],
      ['B2B HTML Evolution', sEvolution('min', 'Principales oportunidades H2', 'min_opportunities')],
      ['B2B HTML por región', sRegions('min')],
      ['B2B HTML NR y OC mensual vs Budget y LY', sOcMonthly('min')],
      ['B2B HTML NR y FVM mensual (Managerial, RI)', sMgrMonthly('min')],
      ['B2B HTML · P&L H2 por quarter', sB2BPnl('min')],
    ];
  }

  // extra: slides de "Mis slides" marcadas para el Flow mensual (hub-builder.js, OwniaBuilder.flowSlides), van al final
  function slidesHtml(h2h1, h2h1b, extra, fo, br) {
    // "Sección: B2B": la portada B2B reemplaza a la carátula de la sección B2B (no van dos seguidas)
    if (state.section === 'b2b') return framesHtml([['B2B · Portada', sB2BCover(), false, null, true]].concat(b2bSections(br).slice(1)));
    // Por secciones (2026-12-07, Diego): General · White Labels · B2B (API + HTML) · B2B API · B2B HTML. Mismas slides que antes,
    // reordenadas; las gestionales (Managerial) van en la sección de su negocio (sale la carátula "Evolutivo mensual").
    var list = [
      ['Portada', sCover()],
      ['H2 vs H1', h2h1 || '<div class="hs-err">No se pudo armar H2 vs H1.</div>', true],
      ['H2 vs H1 · 100% Budget', h2h1b || '<div class="hs-err">No se pudo armar H2 vs H1 Budget.</div>', true],
      ['Resultados', sResults(ytdLabel() + ' | B2B Results', [col('min'), col('may'), col('b2b2c'), col('total')])],
      ['Proyección vs Budget', sOutlook('budget'), false, 'budget'],
      ['Proyección vs Forecast', sOutlook('btb'), false, 'btb'],
      ['White Labels · Carátula', sSecCover('White Labels', 'B2B2C'), false, null, true],
      ['B2B2C mensual vs Budget', sB2B2CMonthly(), true],
      // NR por trimestre según origen de la cuenta (2026-11-27): Total, Hispa, Brasil y México / US
      ['B2B2C NR por trimestre · Total', sNrQuarter(''), true],
      ['B2B2C NR por trimestre · Hispa', sNrQuarter('SAH'), true],
      ['B2B2C NR por trimestre · Brasil', sNrQuarter('BR'), true],
      ['B2B2C NR por trimestre · México / US', sNrQuarter('NAM'), true],
      ['B2B2C', sB2B2C()],
      ['White Labels NR y OC mensual vs Budget y LY', sOcMonthly('b2b2c')],
      ['White Labels NR y FVM mensual (Managerial)', sMgrMonthly('b2b2c')],
      ['B2B2C FVM vs OC', sFvmOc(fo)],
    ].concat(b2bSections(br));
    (extra || []).forEach(function (x) { list.push([x.title, x.html]); });
    return framesHtml(list);
  }
  // list: [título, html, raw (sin padding), data-out (slides de Proyección), portada]
  function framesHtml(list) {
    return list.map(function (x, i) {
      return '<div class="hs-frame" data-i="' + i + '"' + (x[3] ? ' data-out="' + x[3] + '"' : '') + '><div class="hs-slide' + (i === 0 || x[4] ? ' hs-s-cover' : '') + (x[2] ? ' hs-s-raw' : '') + '">' + x[1] + (x[2] ? '' : '<div class="hs-pn">' + (i + 1) + '</div>') + '</div>' +
        '<div class="hs-cap">' + (i + 1) + ' · ' + esc(x[0]) + '</div></div>';
    }).join('');
  }

  // ── Visor ──────────────────────────────────────────────────────────────────────────────────
  function fit() {
    if (!panel) return;
    var present = panel.classList.contains('hs-present');
    Array.prototype.forEach.call(panel.querySelectorAll('.hs-frame'), function (f) {
      var s = present ? Math.min(window.innerWidth / W, (window.innerHeight - 40) / H) : f.clientWidth / W;
      var sl = f.querySelector('.hs-slide');
      sl.style.transform = 'scale(' + s + ')';
      if (!present) f.style.height = Math.round(H * s + 26) + 'px'; else f.style.height = '';
    });
  }
  function showOnly(i) {
    var fr = panel.querySelectorAll('.hs-frame');
    state.cur = Math.max(0, Math.min(fr.length - 1, i));
    Array.prototype.forEach.call(fr, function (f, j) { f.classList.toggle('hs-on', j === state.cur); });
    fit();
  }
  function present() {
    panel.classList.add('hs-present');
    showOnly(state.cur);
    if (panel.requestFullscreen) panel.requestFullscreen().catch(function () {});
  }
  function unpresent() {
    panel.classList.remove('hs-present');
    if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
    fit();
  }

  function render() {
    var deck = panel.querySelector('.hs-deck');
    deck.innerHTML = '<p class="hs-load">Armando el deck ' + (RR ? 'Run Rate' : 'de ' + monthLabel(state.month)) + '… (la primera vez tarda unos segundos)</p>';
    syncToolbar();
    var h2 = window.OwniaH2H1 ? window.OwniaH2H1.slideHtml().catch(function () { return null; }) : Promise.resolve(null);
    var h2b = window.OwniaH2H1 && window.OwniaH2H1.slideBudgetHtml ? window.OwniaH2H1.slideBudgetHtml().catch(function () { return null; }) : Promise.resolve(null);
    var fb = window.OwniaBuilder && window.OwniaBuilder.flowSlides
      ? window.OwniaBuilder.flowSlides().catch(function (e) { console.warn('[hub-slides] Mis slides en el Flow:', e); return []; }) : Promise.resolve([]);
    // Sección B2B: solo lo que usan sus slides (P&L del Hub, notas, el bridge del P&L Accounting y, desde 2026-12-07, el
    // gestional de API / HTML)
    var b2bOnly = state.section === 'b2b', none = Promise.resolve(null);
    if (RR) {
      Promise.all([loadAll(), loadNotes(), loadMgr(['b2b2c'])]).then(function (r) {
        state.data = r[0];
        state.mg = r[2];
        deck.innerHTML = rrSlidesHtml();
        fit();
        watchSlides();
      }).catch(function (e) {
        deck.innerHTML = '<p class="hs-err">No se pudieron leer los datos: ' + esc((e && e.message) || e) + '</p>';
      });
      return;
    }
    Promise.all([loadAll(), loadNotes(), b2bOnly ? none : h2, b2bOnly ? none : h2b, b2bOnly ? Promise.resolve([]) : fb, b2bOnly ? none : loadFvmOc(), loadB2BBridge(),
      loadMgr()]).then(function (r) {
      state.data = r[0];
      state.mg = r[7];
      deck.innerHTML = slidesHtml(r[2], r[3], r[4], r[5], r[6]);
      fit();
      watchSlides();
    }).catch(function (e) {
      deck.innerHTML = '<p class="hs-err">No se pudieron leer los datos: ' + esc((e && e.message) || e) + '</p>';
    });
  }

  // Embebido: el Flow pide las slides como imágenes (1280x720 nativo, sin el transform de pantalla) para armar el PPTX.
  if (EMB && /[?&]slides=1\b/.test(location.search)) window.__flowExport = function () {
    var fr = panel && panel.querySelectorAll('.hs-frame');
    if (!fr || !fr.length || typeof window.html2canvas !== 'function') return Promise.reject(new Error('El Flow mensual todavía está cargando.'));
    var present = panel.classList.contains('hs-present');
    var items = Array.prototype.map.call(fr, function (f) {
      var cap = f.querySelector('.hs-cap');
      return { el: f.querySelector('.hs-slide'), title: cap ? cap.textContent.replace(/^\s*\d+\s*·\s*/, '') : '' };
    });
    items.forEach(function (it) { it.el.style.transform = 'none'; });
    var chain = Promise.resolve([]);
    items.forEach(function (it, i) {
      chain = chain.then(function (acc) {
        return window.html2canvas(it.el, { scale: 1.5, useCORS: true, backgroundColor: '#ffffff' }).then(function (c) {
          acc.push({ img: c.toDataURL('image/jpeg', 0.88), w: c.width, h: c.height, title: it.title || ('Slide ' + (i + 1)) });
          return acc;
        });
      });
    });
    var restore = function () { if (!present) fit(); };
    return chain.then(function (a) { restore(); return a; }, function (e) { restore(); throw e; });
  };

  // Embebido: informa al padre (Flow) qué slide se está viendo (la más visible del deck) para ligar los comentarios.
  var slideIO = null;
  function postSlide(i) {
    var fr = panel && panel.querySelectorAll('.hs-frame');
    if (!EMB || !fr || !fr.length || window.parent === window) return;
    var cap = fr[i] && fr[i].querySelector('.hs-cap');
    try { window.parent.postMessage({ type: 'flow-slide', section: RR ? 'rr' : 'mensual', idx: i, total: fr.length, title: cap ? cap.textContent.replace(/^\s*\d+\s*·\s*/, '') : 'Slide ' + (i + 1), month: state.month }, location.origin); } catch (e) { /* sin padre */ }
  }
  function watchSlides() {
    if (!EMB || typeof IntersectionObserver === 'undefined') return;
    if (slideIO) slideIO.disconnect();
    var fr = panel.querySelectorAll('.hs-frame'), vis = {};
    slideIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { vis[e.target.getAttribute('data-i')] = e.isIntersecting ? e.intersectionRatio : 0; });
      var best = -1, bv = 0;
      Object.keys(vis).forEach(function (k) { if (vis[k] > bv) { bv = vis[k]; best = +k; } });
      if (best >= 0) postSlide(best);
    }, { threshold: [0.1, 0.25, 0.5, 0.75] });
    Array.prototype.forEach.call(fr, function (f) { slideIO.observe(f); });
    postSlide(0);
  }

  function syncToolbar() {
    var sel = panel.querySelector('.hs-month'), p = fyPeriods(), last = lastClosed();
    sel.innerHTML = p.filter(function (ym) { return !last || ym <= last; }).map(function (ym) {
      return '<option value="' + ym + '"' + (ym === state.month ? ' selected' : '') + '>' + monthLabel(ym) + '</option>';
    }).join('');
    Array.prototype.forEach.call(panel.querySelectorAll('.hs-orgb'), function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.s ? b.dataset.s === state.section
        : b.dataset.c ? b.dataset.c === state.coibr
        : b.dataset.d ? (b.dataset.d === 'yes') === !!state.outDetail
        : (b.dataset.o === 'yes') === organicOn()));
    });
  }

  function ensurePanel() {
    if (panel) return panel;
    var css = document.createElement('style');
    css.textContent = [
      '#hs{position:fixed;left:0;right:0;bottom:0;z-index:41;background:#eceef2;overflow:auto;font-family:Poppins,-apple-system,"Segoe UI",sans-serif;color:#1d1d1f}',
      '#hs .hs-tool{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 24px;background:#fff;border-bottom:1px solid #e3e3ea}',
      '#hs .hs-tool h2{font-size:17px;margin:0 8px 0 0}',
      '#hs .hs-tool select,#hs .hs-tool button{font:inherit;font-size:12.5px;border:1px solid #d0d0d8;background:#fff;border-radius:8px;padding:5px 11px;cursor:pointer}',
      '#hs .hs-orgw{display:flex;align-items:center;font-size:12px;color:#6e6e73}#hs .hs-orgw span{margin-right:6px}',
      '#hs .hs-orgb[aria-pressed="true"]{background:#550fed;border-color:#550fed;color:#fff}',
      '#hs .hs-orgb:first-of-type{border-radius:8px 0 0 8px}#hs .hs-orgb:last-of-type{border-radius:0 8px 8px 0;margin-left:-1px}',
      '#hs .hs-go{background:#550fed !important;border-color:#550fed !important;color:#fff;font-weight:600}',
      '#hs .hs-sp{flex:1}',
      '#hs .hs-deck{max-width:1180px;margin:18px auto 40px;padding:0 24px}',
      '#hs .hs-frame{position:relative;width:100%;margin-bottom:22px}',
      '#hs .hs-slide{position:absolute;left:0;top:0;width:' + W + 'px;height:' + H + 'px;transform-origin:0 0;background:#fff;box-shadow:0 2px 12px rgba(0,0,0,.1);overflow:hidden;padding:26px 36px 30px;box-sizing:border-box}',
      '#hs .hs-s-raw{padding:0}#hs .hs-s-raw .h21-slide{max-width:none;width:' + W + 'px;height:' + H + 'px;aspect-ratio:auto;border-radius:0;box-shadow:none;margin:0}',
      '#hs .hs-cap{position:absolute;left:0;bottom:0;font-size:11.5px;color:#6e6e73}',
      '#hs.hs-present{background:#000}#hs.hs-present .hs-tool,#hs.hs-present .hs-cap{display:none}',
      '#hs.hs-present .hs-deck{max-width:none;margin:0;padding:0}#hs.hs-present .hs-frame{display:none;margin:0}',
      '#hs.hs-present .hs-frame.hs-on{display:block;position:fixed;inset:0;display:flex;align-items:center;justify-content:center}',
      '#hs.hs-present .hs-on .hs-slide{position:relative;transform-origin:center center;flex:none}',
      '#hs .hs-load,#hs .hs-err{color:#6e6e73;font-size:14px;padding:20px 0}',
      // contenido
      // Formato del deck de Run Rate (2026-12): Rubik en títulos y textos, línea fina a todo el ancho, logo de franjas,
      // grilla sobre fondo gris con columnas en pill de borde violeta, cards blancas y comentario en caja blanca con sombra.
      '#hs .hs-slide{font-family:Poppins,-apple-system,"Segoe UI",sans-serif}',
      '#hs .hs-head{display:flex;align-items:center;gap:16px;margin:-26px -36px 0;padding:14px 36px 12px;border-bottom:1.5px solid #4301d0;min-height:64px;box-sizing:border-box}',
      '#hs .hs-title{font-family:Rubik,Poppins,sans-serif;font-size:31px;font-weight:700;color:#4301d0;flex:1;line-height:1.2;letter-spacing:-.2px}',
      '#hs .hs-logo{width:66px;height:64px;flex:none}',
      '#hs .hs-tags{display:flex;gap:10px;align-items:center;margin:10px 0 10px;min-height:4px}',
      '#hs .hs-org{display:inline-block;background:#11823b;color:#fff;font-size:13px;font-weight:700;border-radius:6px;padding:4px 12px}#hs .hs-nom{background:#8e8e93}',
      '#hs .hs-per{font-size:14px;color:#6e6e73}',
      '#hs .hs-foot{position:absolute;left:36px;bottom:10px;font-size:10.5px;color:#8e8e93}',
      '#hs .hs-pn{position:absolute;right:30px;bottom:10px;font-size:12px;color:#9b9b9b}',
      '#hs .hs-up{color:#1a9e5a}#hs .hs-dn{color:#d4373a}#hs .hs-warn{color:#a8790f}',
      '#hs .hs-g{display:grid;gap:10px 12px;align-items:stretch;background:#f4f4f6;padding:10px 10px 10px 14px;border-radius:4px}',
      '#hs .hs-gc{display:flex;align-items:flex-start}',
      '#hs .hs-gband{background:#8e8e93;color:#fff;font-weight:700;font-size:16px;text-align:center;border-radius:20px;padding:6px 12px}',
      '#hs .hs-gh{background:#fff;color:#4301d0;border:2px solid #550fed;font-weight:700;font-size:17px;text-align:center;border-radius:18px;padding:6px}',
      '#hs .hs-gl{display:flex;flex-direction:column;justify-content:center;font-size:17px;color:#3a3a3c}#hs .hs-gl b{font-weight:600}#hs .hs-gl span{font-size:13px;color:#6e6e73}',
      '#hs .hs-k{border:1px solid #ececf0;border-radius:10px;padding:10px 10px 8px;text-align:center;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.06)}',
      '#hs .hs-kv{font-size:30px;font-weight:700;color:#1d1d1f;line-height:1.15}',
      '#hs .hs-ky,#hs .hs-kb{font-size:14px;font-weight:500}',
      '#hs .hs-km{font-size:11.5px;color:#6e6e73;margin-top:5px;border-top:1px dashed #e5e5ea;padding-top:4px}',
      '#hs .hs-res{margin-top:6px}',
      '#hs .hs-rrs{display:grid;grid-template-columns:1fr 270px;gap:16px;margin-top:2px}#hs .hs-rrs .hs-g{grid-template-columns:128px repeat(4,1fr) !important;gap:8px 10px}' +
        '#hs .hs-rrs .hs-k{padding:7px 6px 6px}#hs .hs-rrs .hs-kv{font-size:25px}#hs .hs-rrs .hs-ky,#hs .hs-rrs .hs-kb{font-size:12.5px;line-height:1.35}#hs .hs-rrs .hs-km{margin-top:3px;padding-top:3px}' +
        '#hs .hs-rrs .hs-gl{font-size:15px}#hs .hs-rrs .hs-gh{font-size:15px;padding:4px}#hs .hs-rrs .hs-gband{font-size:14px;padding:4px 10px}#hs .hs-rrs .hs-side{height:540px}',
      // Gap del semestre (sRrGap) y Main Country/Product Trend (sRrMix) del Flow Run Rate 99%
      '#hs .hs-gpt1{display:block;font-size:26px}#hs .hs-gpt1 small{font-size:19px}#hs .hs-gpt3{display:block;font-size:19px}' +
        '#hs .hs-gps{display:block;width:100%;height:auto}#hs .hs-gpv{font-size:24px;font-weight:700;text-anchor:middle;fill:#1d1d1f}' +
        '#hs .hs-gpl{font-size:17px;font-weight:600;text-anchor:middle;fill:#1d1d1f}#hs .hs-gps2{font-size:14px;text-anchor:middle;fill:#6e6e73}' +
        '#hs .hs-gpup{fill:#e7f6ee}#hs .hs-gpdn{fill:#fbe9e9}#hs .hs-gpd{font-size:18px;font-weight:700;text-anchor:middle}#hs .hs-gpp{font-size:13px;text-anchor:middle}' +
        '#hs .hs-gpd.hs-up,#hs .hs-gpp.hs-up{fill:#1a9e5a}#hs .hs-gpd.hs-dn,#hs .hs-gpp.hs-dn{fill:#d4373a}' +
        '#hs .hs-gpt{font-family:Rubik,Poppins,sans-serif;font-size:24px;font-weight:700;text-anchor:middle;fill:#4301d0}#hs .hs-gpt2{font-size:14px;text-anchor:middle;fill:#55555c}' +
        '#hs .hs-gpn{height:76px;display:flex;margin:2px 50px 0}#hs .hs-gpn .hs-nt{display:none}#hs .hs-gpn .hs-nx{border-left:5px solid #4301d0;background:#f6f3fe;box-shadow:none;border-radius:8px;font-style:italic;font-size:14px;padding:8px 14px}' +
        '#hs .hs-mix{display:grid;grid-template-columns:1fr 300px;gap:16px}#hs .hs-mix .hs-pt .hs-ptn{width:180px}#hs .hs-mix .hs-side{height:520px}#hs .hs-mix .hs-nx{font-size:13px}',
      '#hs .hs-krr{font-size:12px;font-weight:600}#hs .hs-krr.hs-up{color:#1a9e5a}#hs .hs-krr.hs-dn{color:#d4373a}#hs .hs-krr.hs-warn{color:#a8790f}',
      '#hs .hs-pt{width:100%;border-collapse:collapse;font-size:12px;margin-top:2px}#hs .hs-pt th{background:#f4f2fd;color:#1d1d1f;font-weight:700;padding:4px 6px;text-align:right;border-bottom:1.5px solid #d9d2fb}' +
        '#hs .hs-pt th small{display:block;font-size:10px;font-weight:400;color:#6e6e73}#hs .hs-pt td{padding:1.5px 6px;text-align:right;white-space:nowrap}' +
        '#hs .hs-pt .hs-ptn{text-align:left;font-weight:700;font-size:13px;width:210px;border-right:1px solid #eeecf6}#hs .hs-pt th.hs-ptn{font-size:12px}' +
        '#hs .hs-pt .hs-ptl{text-align:left;color:#6e6e73;font-size:10.5px;font-weight:600;letter-spacing:.2px;text-transform:uppercase;width:118px}' +
        '#hs .hs-pt .hs-pt1 td{border-top:1px solid #e6e3f2}#hs .hs-pt .hs-ptp{background:#f7f5fe}#hs .hs-pt .hs-ptf{background:#efecfb;font-weight:600}' +
        '#hs .hs-pt .hs-ptr .hs-ptn{color:#55555c}#hs .hs-pt .hs-ptt td{background:#f4f2fd}#hs .hs-pt .hs-ptt.hs-pt1 td{border-top:2px solid #550fed}',
      '#hs .hs-rbs{display:block;width:100%;height:auto;margin-top:6px}#hs .hs-rbv{font-size:15px;font-weight:700;text-anchor:middle;fill:#1d1d1f}#hs .hs-rbvt{font-size:17px;fill:#4301d0}' +
        '#hs .hs-rbl{display:grid;grid-template-columns:repeat(6,1fr);gap:0;margin-top:4px}#hs .hs-rbc{margin:0 8px;border:1px solid #e6e3f2;border-radius:10px;padding:8px;text-align:center;min-height:92px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:4px}' +
        '#hs .hs-rbc b{font-size:15px;color:#1d1d1f}#hs .hs-rbc span{font-size:11.5px;color:#6e6e73}#hs .hs-rbct{background:#f4f2fd;border-color:#c4b8f7}#hs .hs-rbcr{background:#2b0a7a}#hs .hs-rbcr b{color:#fff}#hs .hs-rbcr span{color:#d6ccff}' +
        '#hs .hs-rbe{position:relative}#hs .hs-rbe .hs-nm{position:absolute;left:0;right:0;top:100%;font-size:9.5px}' +
        '#hs .hs-rbx{border-radius:7px;box-shadow:none;border:1px dashed #c4b8f7;padding:3px 6px;font-size:13.5px;line-height:1.3;color:#1d1d1f;min-height:20px}' +
        '#hs .hs-rbn{font-weight:600}#hs .hs-rbvx{font-weight:700;font-size:15px}#hs .hs-rbvx:empty:before{content:"USD M";color:#b0b0b8;font-weight:400;font-size:12px}#hs .hs-rbx.hs-draft{color:#8e8e93;font-style:normal}',
      '#hs .hs-orgw[hidden]{display:none}#hs .hs-gd{font-size:12.5px;color:#550fed;text-decoration:none;margin-right:4px}#hs .hs-gd:hover{text-decoration:underline}',
      '#hs .hs-split{display:grid;grid-template-columns:400px 1fr;gap:26px;margin-top:6px}',
      '#hs .hs-res1 .hs-g{grid-template-columns:150px 1fr !important}',
      '#hs .hs-side{display:flex;flex-direction:column;gap:8px}',
      '#hs .hs-sideh{font-size:17px;font-weight:600;border-bottom:2px solid #ece7fd;padding-bottom:4px}',
      '#hs .hs-note{display:flex;flex-direction:column;flex:1;min-height:0}',
      '#hs .hs-nt{font-family:Rubik,Poppins,sans-serif;font-size:15px;font-weight:700;color:#4301d0;margin-bottom:4px}',
      '#hs .hs-nx{flex:1;background:#fff;border:1px solid #ececf0;border-radius:14px;box-shadow:0 2px 6px rgba(0,0,0,.18);padding:10px 14px;font-family:Rubik,Poppins,sans-serif;font-size:14.5px;line-height:1.55;color:#4301d0;outline:none;overflow:hidden;white-space:normal}',
      '#hs .hs-nx:focus{box-shadow:0 0 0 2px #550fed}',
      '#hs .hs-draft{color:#6b5bb8;font-style:italic}',
      '#hs .hs-nm{font-size:10.5px;color:#8e8e93;margin-top:3px}',
      '#hs .hs-evo{display:grid;grid-template-columns:230px 1fr 230px;gap:16px;height:548px}',
      '#hs .hs-evleft{display:flex;flex-direction:column;gap:14px}',
      '#hs .hs-ecl{font-size:14px;font-weight:700;color:#4300d2;margin-bottom:4px}',
      '#hs .hs-ec{position:relative;border:1px solid #e1dcf7;border-radius:8px;padding:8px 6px 6px 30px;font-size:11.5px;text-align:center;background:#fbfaff}',
      '#hs .hs-ecv{font-size:19px;font-weight:700;color:#4300d2}#hs .hs-ecbig .hs-ecv{font-size:26px}',
      '#hs .hs-ectag{position:absolute;left:6px;top:8px;font-size:11px;font-weight:700;color:#550fed}',
      '#hs .hs-ecrow{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px}#hs .hs-ecrow .hs-ec{padding-left:6px;padding-top:18px}',
      '#hs .hs-ecrow .hs-ectag{left:50%;transform:translateX(-50%);top:3px}',
      '#hs .hs-evmid{display:flex;flex-direction:column;gap:6px}',
      '#hs .hs-evt{font-size:15px;font-weight:700}#hs .hs-evt span{font-size:11px;font-weight:400;color:#6e6e73;margin-left:6px}',
      '#hs .hs-lrr,#hs .hs-lbud{display:inline-block;width:9px;height:9px;border-radius:2px;margin:0 3px 0 6px;background:#a99ff2}#hs .hs-lbud{background:#d9dbe0}',
      '#hs .hs-ev{width:100%;height:auto}',
      '#hs .hs-evv{font-size:10.5px;font-weight:700;text-anchor:middle;fill:#1d1d1f}#hs .hs-evb{font-size:9.5px;text-anchor:middle;fill:#8e8e93}',
      '#hs .hs-evm{font-size:11px;text-anchor:middle;fill:#6e6e73}#hs .hs-evc{font-size:11px;font-weight:700;text-anchor:middle}',
      '#hs .hs-evc.hs-up{fill:#1a9e5a}#hs .hs-evc.hs-dn{fill:#d4373a}',
      '#hs .hs-evp{font-size:10.5px;font-weight:700;text-anchor:middle;fill:#5b4fe0}#hs .hs-evl{font-size:11px;font-weight:600;fill:#6e6e73}',
      '#hs .hs-evright{display:flex;flex-direction:column}',
      '#hs .hs-ifr{border:0;display:block;width:' + W + 'px;height:' + H + 'px}',
      '#hs .hs-ot{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:2px}',
      '#hs .hs-ot th{background:#550fed;color:#fff;font-weight:600;padding:4px 6px;text-align:right;border-left:1px solid #fff}',
      '#hs .hs-ot thead tr:first-child th{text-align:center;font-size:13.5px}#hs .hs-ot th small{display:block;font-size:10px;font-weight:400;opacity:.85}',
      '#hs .hs-ot th.hs-oth{background:#4300d2}',
      '#hs .hs-ot td{padding:4px 6px;text-align:right;border-bottom:1px solid #eeecf6;white-space:nowrap}',
      '#hs .hs-ot td.hs-oth{background:#f6f4fe}',
      '#hs .hs-ot .hs-otg td{border-top:2px solid #d9d2fb}#hs .hs-ot .hs-ott td{font-weight:700}',
      '#hs .hs-ot td.hs-ots{text-align:left;font-weight:700;color:#4300d2;font-size:14px;background:#fbfaff;border-right:1px solid #eeecf6}',
      '#hs .hs-ot td.hs-otm{text-align:left;color:#55555c}#hs .hs-ot td.hs-otv{font-weight:600;color:#1d1d1f}',
      '#hs .hs-otn{font-size:11px;color:#8e8e93;margin-top:8px}',
      // FVM vs OC (sFvmOc)
      '#hs .hs-fo{display:grid;grid-template-columns:1fr 320px;gap:14px;margin-top:6px}#hs .hs-focs{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}',
      '#hs .hs-foc{border:1px solid #e6e1fb;border-radius:10px;padding:10px 12px;background:#fbfaff}',
      '#hs .hs-foh{font-size:17px;font-weight:700;color:#4300d2}#hs .hs-foh span{font-size:11.5px;font-weight:600;color:#8e8e93;margin-left:4px}',
      '#hs .hs-fok{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0 10px}#hs .hs-fok div{background:#fff;border-radius:8px;padding:6px 8px;border:1px solid #eeecf6}',
      '#hs .hs-fok small{display:block;font-size:11px;color:#6e6e73;font-weight:600}#hs .hs-fok b{display:block;font-size:26px;line-height:1.15}#hs .hs-fok span{font-size:11px;color:#8e8e93}',
      '#hs .hs-fot{font-size:11px;font-weight:700;color:#6e6e73;margin-bottom:4px}',
      '#hs .hs-fob{display:grid;grid-template-columns:112px 1fr 60px;align-items:center;gap:6px;font-size:11.5px;padding:4px 0;border-bottom:1px dashed #eeecf6}',
      '#hs .hs-fobs{font-weight:700}#hs .hs-fobz{border-bottom:0;border-top:2px solid #d9d2fb;margin-top:2px}',
      '#hs .hs-fobt{position:relative;height:12px;background:linear-gradient(#d0d0d8,#d0d0d8) 50% 0/1px 100% no-repeat}#hs .hs-fobt i{position:absolute;top:1px;height:10px;border-radius:2px}',
      '#hs .hs-fop{background:#1a9e5a}#hs .hs-fon{background:#d4373a}#hs .hs-fobv{text-align:right;font-weight:700}',
      '#hs .hs-foside .hs-note{height:100%}',
      // NR y FVM mensual vs Budget y LY (sMgrMonthly)
      '#hs .hs-om{display:block;width:100%;height:auto;margin-top:4px}',
      '#hs .hs-omleg{display:flex;gap:18px;align-items:center;font-size:12.5px;color:#55555c}#hs .hs-omi{display:inline-block;width:11px;height:11px;border-radius:2px;margin-right:6px;vertical-align:-1px}',
      '#hs .hs-omu{margin-left:auto;color:#8e8e93;font-size:11.5px}',
      '#hs .hs-omv{font-size:12.5px;font-weight:700;text-anchor:middle;fill:#1d1d1f}#hs .hs-omb{font-size:11px;text-anchor:middle;fill:#8e8e93}#hs .hs-om .hs-omv{font-size:10.5px;letter-spacing:-.2px}#hs .hs-om .hs-omb{font-size:9.5px;letter-spacing:-.2px}#hs .hs-om .hs-ompg{font-size:9px;font-weight:600;text-anchor:middle;fill:#5626e9;letter-spacing:-.2px}',
      '#hs .hs-omm{font-size:13px;font-weight:600;text-anchor:middle;fill:#1d1d1f}#hs .hs-omrr{fill:#6e6e73;font-weight:400}',
      '#hs .hs-omr{font-size:13.5px;font-weight:700;text-anchor:middle;fill:#6e6e73}#hs .hs-omr.hs-up{fill:#1a9e5a}#hs .hs-omr.hs-dn{fill:#d4373a}#hs .hs-omrb{font-size:15px}',
      '#hs .hs-omhl{height:92px;display:flex;flex-direction:column;margin-top:2px}#hs .hs-omhl .hs-note{height:100%}#hs .hs-omhl .hs-nt{font-size:13px;margin-bottom:2px}#hs .hs-omhl .hs-nx{font-size:13px;line-height:1.4;padding:6px 10px}#hs .hs-omhl .hs-nm{display:none}',
      '#hs .hs-oml{font-size:13px;font-weight:700;fill:#4300d2}#hs .hs-omt{font-size:14.5px;font-weight:800;fill:#1d1d1f}',
      '#hs .hs-omfl{font-size:18px;font-weight:600;text-anchor:middle;fill:#a1a1a8}#hs .hs-omfu{fill:#1a9e5a;font-weight:700}#hs .hs-omfd{fill:#d4373a;font-weight:700}',
      '#hs .hs-omfh{font-size:16px;font-weight:700;text-anchor:middle;fill:#4300d2}#hs .hs-omfv{font-size:30px;font-weight:700;text-anchor:middle;fill:#4300d2}',
      '#hs .hs-omfb{font-size:22px;font-weight:600;text-anchor:middle;fill:#8e8e93}#hs .hs-omfs{font-size:10.5px;text-anchor:middle;fill:#8e8e93}',
      // Sección B2B: P&L H2 por quarter (sB2BPnl) y OC Bridge (sB2BBridge)
      '#hs .hs-pnl{display:grid;grid-template-columns:1fr 268px;gap:16px;margin-top:2px}#hs .hs-pnlm{display:flex;flex-direction:column;gap:12px}',
      '#hs .hs-pnls{display:flex;flex-direction:column}#hs .hs-pnls .hs-note{height:100%}',
      '#hs .hs-pg{display:grid;grid-template-columns:126px repeat(3,1fr);gap:6px 10px;align-items:stretch}',
      '#hs .hs-pgt{display:flex;align-items:flex-end;font-size:14px;font-weight:700;color:#4300d2;padding-bottom:4px}',
      '#hs .hs-pgh{background:#7b5cf5;color:#fff;border-radius:8px;padding:4px 8px;text-align:center;line-height:1.2}#hs .hs-pgh b{display:block;font-size:16px}#hs .hs-pgh span{font-size:11px;opacity:.9}',
      '#hs .hs-pgh.hs-pghi{background:#550fed}',
      '#hs .hs-pgl{display:flex;align-items:center;font-size:14.5px;font-weight:700;color:#1d1d1f}',
      '#hs .hs-pc{height:100%;box-sizing:border-box;border:1px solid #e1dcf7;border-radius:9px;padding:5px 8px;text-align:center;background:#fbfaff}',
      '#hs .hs-pghic .hs-pc{background:#f1edfe;border-color:#b9a8f7}',
      '#hs .hs-pcv{font-size:22px;font-weight:700;color:#4300d2;line-height:1.1}#hs .hs-pcl{font-size:12.5px;font-weight:600;color:#55555c;line-height:1.35}',
      '#hs .hs-pcl2{font-size:11.5px}#hs .hs-pcm{font-weight:400;color:#8e8e93}',
      '#hs .hs-br{display:grid;grid-template-columns:1fr 270px;gap:16px;margin-top:2px}#hs .hs-brm{display:flex;flex-direction:column;gap:4px}',
      '#hs .hs-brs2{display:flex;flex-direction:column}#hs .hs-brs2 .hs-note{height:100%}',
      '#hs .hs-brs{display:block;width:100%;height:auto}',
      '#hs .hs-brv{font-size:12px;font-weight:700;text-anchor:middle;fill:#1d1d1f}#hs .hs-brve{font-size:14px;fill:#4300d2}',
      '#hs .hs-brl{font-size:11.5px;text-anchor:middle;fill:#55555c}#hs .hs-brle{font-weight:700;fill:#1d1d1f}#hs .hs-brg{font-size:11.5px;font-weight:700;text-anchor:middle;fill:#550fed}',
      '#hs .hs-bt{width:100%;border-collapse:collapse;font-size:11.5px}',
      '#hs .hs-btn{max-width:1000px;margin-top:6px}',
      '#hs .hs-bt th{background:#550fed;color:#fff;font-weight:600;padding:3px 6px;text-align:right}#hs .hs-bt td{padding:2px 6px;text-align:right;border-bottom:1px solid #eeecf6;white-space:nowrap}',
      '#hs .hs-bt .hs-btl{text-align:left;font-weight:600}#hs .hs-bt .hs-btv{font-weight:700}#hs .hs-bt td.hs-btd{text-align:left;color:#55555c}#hs .hs-bt th.hs-btd,#hs .hs-bt th.hs-btl{text-align:left}',
      '#hs .hs-kq{display:flex;flex-wrap:wrap;justify-content:center;gap:2px 10px;font-size:11.5px;color:#6e6e73;margin-top:5px;border-top:1px dashed #e1dcf7;padding-top:4px}',
      '#hs .hs-may{display:grid;grid-template-columns:600px 1fr;gap:22px;margin-top:2px}',
      '#hs .hs-mayl{display:flex;flex-direction:column;gap:2px}#hs .hs-mayr{display:flex;flex-direction:column;gap:6px}',
      '#hs .hs-mleg{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;color:#55555c}#hs .hs-mleg i,#hs .hs-mtl i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px}',
      '#hs .hs-mlegn{font-style:italic;color:#8e8e93}',
      '#hs .hs-mct{font-size:15px;font-weight:700;color:#4300d2;text-align:center}',
      '#hs .hs-mtag{display:inline-block;background:#7b5cf5;color:#fff;font-size:11.5px;font-weight:700;border-radius:5px;padding:2px 10px;margin-top:10px;align-self:flex-start}',
      '#hs .hs-mt{width:100%;border-collapse:collapse;font-size:12.5px}',
      '#hs .hs-mt th{background:#550fed;color:#fff;font-weight:600;padding:4px 6px;text-align:right;border-left:1px solid #fff}#hs .hs-mt thead tr:first-child th{text-align:center}',
      '#hs .hs-mt td{padding:5px 6px;text-align:right;border-bottom:1px solid #eeecf6;white-space:nowrap}',
      '#hs .hs-mt .hs-mtl{text-align:left;font-weight:600}#hs .hs-mt td.hs-mtv{font-weight:600;color:#1d1d1f}',
      '#hs .hs-mt .hs-mtt td{font-weight:700;border-top:2px solid #550fed;background:#f6f4fe}',
      '#hs .hs-cover{position:absolute;inset:0;background:#eeeeee;color:#4301d0;display:flex;align-items:center;justify-content:center;text-align:center}',
      '#hs .hs-cvbars i{position:absolute;left:0;width:200px;height:90px;background:linear-gradient(90deg,#b5b5b5,#eeeeee)}',
      '#hs .hs-cvc{position:relative;padding:0 220px}',
      '#hs .hs-cv1{font-family:Montserrat,Rubik,Poppins,sans-serif;font-size:58px;font-weight:700;letter-spacing:-.5px}',
      '#hs .hs-cv2{font-family:Rubik,Poppins,sans-serif;font-size:28px;font-weight:500;color:#5a3fd6;margin-top:6px}',
      '#hs .hs-cv3{font-family:Rubik,Poppins,sans-serif;font-size:17px;color:#8e8e93;margin-top:22px}',
      // PDF: una slide por página, sin el resto del Hub
      '@media print{@page{size:' + W + 'px ' + H + 'px;margin:0}body > *:not(#hs){display:none !important}' +
        '#hs{position:static;background:#fff;overflow:visible}#hs .hs-tool,#hs .hs-cap,#hs .hs-nm{display:none}#hs .hs-deck{max-width:none;margin:0;padding:0}' +
        '#hs .hs-frame{height:' + H + 'px !important;width:' + W + 'px;margin:0;page-break-after:always;break-after:page}' +
        '#hs .hs-slide{transform:none !important;box-shadow:none}#hs .hs-draft{font-style:normal;color:#1d1d1f}' +
        '*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}',
    ].join('\n');
    document.head.appendChild(css);
    if (!document.getElementById('hs-fonts')) {
      var fl = document.createElement('link');
      fl.id = 'hs-fonts'; fl.rel = 'stylesheet';
      fl.href = 'https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;700&family=Montserrat:wght@700&family=Poppins:wght@400;500;600;700&display=swap';
      document.head.appendChild(fl);
    }
    panel = document.createElement('div');
    panel.id = 'hs';
    panel.style.display = 'none';
    panel.innerHTML = '<div class="hs-tool"><h2>' + (RR ? 'Flow Run Rate 99%' : 'Slides mensuales') + '</h2>' +
      '<label>Cierre <select class="hs-month" aria-label="Mes cerrado"></select></label>' +
      '<div class="hs-orgw"' + (RR ? ' hidden' : '') + ' role="group" aria-label="Sección" title="B2B: solo la sección B2B (P&amp;L H2 por quarter de B2B, API y HTML y el OC Bridge Q3 / Q4); el PPTX y el PDF salen solo con esas"><span>Sección</span><button type="button" class="hs-orgb hs-secb" data-s="all">Todo</button><button type="button" class="hs-orgb hs-secb" data-s="b2b">B2B</button></div>' +
      '<div class="hs-orgw" role="group" aria-label="Organic"><span>Organic</span><button type="button" class="hs-orgb" data-o="yes">YES</button><button type="button" class="hs-orgb" data-o="no">NO</button></div>' +
      '<div class="hs-orgw" role="group" aria-label="COI Brasil (slide del Daily)" title="Slide B2B2C mensual (Daily): FVM de Brasil sin COI / Financial Result"><span>COI Brasil</span><button type="button" class="hs-orgb hs-coib" data-c="excl">Excluir</button><button type="button" class="hs-orgb hs-coib" data-c="incl">Incluir</button></div>' +
      '<div class="hs-orgw"' + (RR ? ' hidden' : '') + ' role="group" aria-label="Detalle por mes y Q (slides de Proyección)" title="Slides de Proyección: debajo del semestre, el mes siguiente y cada Q"><span>Detalle Q</span><button type="button" class="hs-orgb hs-detb" data-d="yes">YES</button><button type="button" class="hs-orgb hs-detb" data-d="no">NO</button></div>' +
      '<span class="hs-sp"></span>' + (RR ? '<a class="hs-gd" href="' + RR_GDECK + '" target="_blank" rel="noopener" title="El deck de Google Slides que armaba el equipo a mano">Deck original ↗</a>' : '') +
      '<button type="button" class="hs-go hs-pres">▶ Presentar</button>' +
      '<button type="button" class="hs-pdf">Exportar PDF</button><button type="button" class="hs-close">← Volver al P&amp;L</button></div>' +
      '<div class="hs-deck"></div>';
    document.body.appendChild(panel);
    panel.querySelector('.hs-month').onchange = function () { state.month = this.value; render(); };
    Array.prototype.forEach.call(panel.querySelectorAll('.hs-coib'), function (b) {
      b.onclick = function () {
        if (b.dataset.c === state.coibr) return;
        state.coibr = b.dataset.c;
        syncToolbar();
        if (RR) { render(); return; }
        // solo cambia la slide del Daily: se recarga su iframe
        var f = panel.querySelector('.hs-ifr:not(.hs-ifr-nrq)');
        if (f && state.data) f.parentNode.innerHTML = sB2B2CMonthly();
        Array.prototype.forEach.call(panel.querySelectorAll('.hs-ifr-nrq'), function (n) { n.parentNode.innerHTML = sNrQuarter(n.getAttribute('data-region') || ''); });
        // y el FVM gestional de la sección EVOLUTIVO MENSUAL (país RG del P&L Managerial)
        if (state.data && state.section !== 'b2b') loadMgr().then(function (mg) {
          state.mg = mg;
          Array.prototype.forEach.call(panel.querySelectorAll('.hs-mg'), function (n) { n.parentNode.innerHTML = sMgrMonthly(n.getAttribute('data-mg')); });
        });
      };
    });
    Array.prototype.forEach.call(panel.querySelectorAll('.hs-detb'), function (b) {
      b.onclick = function () {
        var on = b.dataset.d === 'yes';
        if (on === !!state.outDetail) return;
        state.outDetail = on;
        try { localStorage.setItem('hs-outdetail', on ? '1' : '0'); } catch (e) { /* sin storage */ }
        syncToolbar();
        // solo cambian las slides de Proyección: se redibujan sin recargar el deck
        if (state.data) Array.prototype.forEach.call(panel.querySelectorAll('.hs-frame[data-out]'), function (f) {
          f.querySelector('.hs-slide').innerHTML = sOutlook(f.getAttribute('data-out'));
        });
      };
    });
    Array.prototype.forEach.call(panel.querySelectorAll('.hs-secb'), function (b) {
      b.onclick = function () {
        if (b.dataset.s === state.section) return;
        state.section = b.dataset.s;
        try { localStorage.setItem('hs-section', state.section); } catch (e) { /* sin storage */ }
        state.cur = 0;
        render();
      };
    });
    Array.prototype.forEach.call(panel.querySelectorAll('.hs-orgb:not(.hs-coib):not(.hs-detb):not(.hs-secb)'), function (b) {
      b.onclick = function () {
        var on = b.dataset.o === 'yes';
        if (on === organicOn()) return;
        if (typeof window.setOrganic === 'function') window.setOrganic(on); else if (window._state) window._state.organic = on;
        render();
      };
    });
    panel.querySelector('.hs-pres').onclick = present;
    panel.querySelector('.hs-pdf').onclick = function () { unpresent(); setTimeout(function () { window.print(); }, 50); };
    panel.querySelector('.hs-close').onclick = close;
    // Notas: se guardan al salir del cuadro (solo si cambió)
    panel.addEventListener('focusout', function (ev) {
      var el = ev.target;
      if (!el.classList || !el.classList.contains('hs-nx')) return;
      var f = el.getAttribute('data-field'), prev = state.notes[f] ? state.notes[f].text : null;
      var now = el.innerText.replace(/ /g, ' ').trim();
      if (prev === now || (prev === null && el.classList.contains('hs-draft') && el._draft === now)) return;
      saveNote(el);
    });
    panel.addEventListener('focusin', function (ev) {
      var el = ev.target;
      if (el.classList && el.classList.contains('hs-nx') && el._draft === undefined) el._draft = el.innerText.replace(/ /g, ' ').trim();
    });
    document.addEventListener('keydown', function (ev) {
      if (!panel || panel.style.display === 'none') return;
      var t = ev.target && ev.target.isContentEditable;
      if (panel.classList.contains('hs-present') && !t) {
        if (ev.key === 'ArrowRight' || ev.key === 'PageDown' || ev.key === ' ') { ev.preventDefault(); showOnly(state.cur + 1); }
        else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { ev.preventDefault(); showOnly(state.cur - 1); }
        else if (ev.key === 'Escape') unpresent();
      } else if (ev.key === 'Escape' && !t) close();
    });
    document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement && panel.classList.contains('hs-present')) unpresent(); });
    window.addEventListener('resize', function () { if (panel.style.display !== 'none') { place(); fit(); } });
    return panel;
  }

  function place() {
    var nav = EMB ? null : document.getElementById('ownia-hubnav');
    panel.style.top = (nav ? Math.max(0, Math.round(nav.getBoundingClientRect().bottom)) : 0) + 'px';
  }
  function close() { if (panel) { unpresent(); panel.style.display = 'none'; } }

  window.openSlidesMensuales = function () {
    ensurePanel();
    place();
    panel.style.display = '';
    if (typeof window._closeNav === 'function') window._closeNav();
    if (!state.month) state.month = lastClosed() || fyPeriods()[5];
    render();
  };
  // Cualquier otra pestaña o cambio de LoB cierra el deck. Link directo: <base>/hub?slides=1[&mes=AAAA-MM]
  // abre el deck apenas el Hub tiene los filtros (sirve para compartirlo).
  document.addEventListener('DOMContentLoaded', function () {
    var orig = window.switchLob;
    if (typeof orig === 'function') window.switchLob = function () { close(); return orig.apply(this, arguments); };
    if (!/[?&]slides=1\b/.test(location.search)) return;
    var mes = /[?&]mes=(\d{4}-\d{2})\b/.exec(location.search);
    var tries = 0;
    (function go() {
      if (window._state && window._state.filters && window._state.filters.lastActuals) {
        if (mes) state.month = mes[1];
        window.openSlidesMensuales();
      } else if (tries++ < 240) setTimeout(go, 500);
    })();
  });
})();
