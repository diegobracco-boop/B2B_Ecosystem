/* Layout del Daily Dashboard en Ownia. Lo inyecta server/index.js solo en ese módulo (`layout` en
 * server/modules.js), después de ownia-nav.js. El HTML de Apps Script no se toca: el equipo sigue
 * publicando el Daily con /clasp-push, y lo que vive acá no viaja a GAS.
 *
 * Solapa "Industry events tracker" (2026-10-24): performance YoY día a día de los eventos comerciales
 * de industria (Cyber Monday, Black Friday, El Buen Fin, Hot Sale, Travel Sale…) por país.
 *  - Eventos: industry_events.json (Daily_Dashboard/industry_events_sync.py, desde los calendarios de
 *    "Estacionalidad Diaria"): B2B2C y B2C usan el calendario de WLs; B2B el de B2B.
 *  - Datos: los mismos JSON que ya carga el Daily (_rawB2BC, _rawB2B; B2B en base GD). El LY de
 *    nov–dic que el Daily todavía no publica viene en industry_events.json (ly_ext); si el Daily ya
 *    tiene esa fecha, manda el del Daily.
 *  - Solo los días de evento (sin pre ni post, por pedido de Diego). Cada día se compara contra el mismo día
 *    de la semana del año pasado (como la tabla adhoc): las fechas de este año corridas las semanas que mejor
 *    calzan con el evento del año pasado (−364 d por default; ver lyShift). Sin evento el año pasado: −364 días.
 *  - Debajo de la tabla de B2B2C (2026-11-03): apertura por partner × día de evento (partnerTableHtml), con la métrica
 *    y el país elegidos. B2B no tiene partner en los datos del Daily.
 *  - Participación vs B2C por día (2026-11-04, Tiago): en el detalle por día y en las tarjetas, línea / (línea + B2C)
 *    en el mismo día de evento, con el cambio en pp vs el año pasado (partCell / partOf).
 *  - Organic (2026-11-09, Diego): sigue el switch de "+ Filtros" (window._dlOrganic, YES por default). Ver orgF.
 */
(function () {
  'use strict';

  var METRICS = [['gb', 'GB'], ['nr', 'Net Revenue'], ['fvm', 'FVM']];
  var LOBS = [['b2b2c', 'B2B2C'], ['b2b', 'B2B'], ['b2c', 'B2C']];
  // Tablas de performance por día (2026-10-31, Diego): cada línea con su calendario. B2B en base GD, abierto por canal.
  var SEGS = [
    { key: 'b2b2c', lbl: 'B2B2C', cal: 'b2b2c' },
    { key: 'min', lbl: 'B2B MIN · Agencias (HTML)', cal: 'b2b', channel: 'Agencias afiliadas' },
    { key: 'api', lbl: 'B2B API', cal: 'b2b', channel: 'API' },
    { key: 'b2c', lbl: 'B2C (referencia)', cal: 'b2b2c' },   // entra en la base del share: peso sobre toda Despegar
  ];
  function segOf(key) { return SEGS.filter(function (s) { return s.key === key; })[0]; }
  var OTHER = { USA: 'Other Countries', Paraguay: 'Other Countries', Uruguay: 'Other Countries' };
  var TOTAL = '__total';
  // Nombre que se ve (2026-12-01, antonella.difranco): Other Countries se muestra como "Globales", como en el Benchmark.
  // El dato y el value del selector siguen siendo 'Other Countries'.
  var PAIS_LBL = { 'Other Countries': 'Globales' };
  function paisLbl(p) { return PAIS_LBL[p] || p; }
  var GROUP_GAP = 10;   // eventos de la misma familia que arrancan con ≤ 10 días de diferencia = mismo grupo
  var MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  var st = { lob: 'b2b2c', metric: 'gb', sel: null, unit: 'k' };
  try { var _u = localStorage.getItem('iet-unit'); if (/^[ukm]$/.test(_u || '')) st.unit = _u; } catch (e) { /* sin storage */ }
  var ev = null, evState = 'idle', evError = '';
  var seriesCache = {};
  var chart = null;
  var active = false;

  // ── Fechas (strings YYYY-MM-DD, en UTC para no depender del huso) ──
  function d2s(d) { return d.toISOString().slice(0, 10); }
  function s2d(s) { return new Date(s + 'T00:00:00Z'); }
  function addDays(s, n) { var d = s2d(s); d.setUTCDate(d.getUTCDate() + n); return d2s(d); }
  function diffDays(a, b) { return Math.round((s2d(a) - s2d(b)) / 86400000); }
  function fmtDay(s) { if (!s) return '—'; var d = s2d(s); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()]; }
  function fmtRange(a, b) { return a === b ? fmtDay(a) : fmtDay(a) + ' – ' + fmtDay(b); }

  // Un solo formato para todos los montos de la solapa, en la unidad del selector (2026-11-03, Diego):
  // enteros $1,234,567 · miles $1,235k · millones $1.23M. Porcentajes y pp siempre con un decimal.
  var UNITS = [['u', 'Enteros'], ['k', 'Miles'], ['m', 'Millones']];
  function fmtMoney(v) {
    if (v == null || isNaN(v)) return '—';
    var a = Math.abs(v), s = v < 0 ? '−' : '', u = st.unit;
    if (u === 'u') return s + '$' + Math.round(a).toLocaleString('en-US');
    if (u === 'm') return s + '$' + (a / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + 'M';
    return s + '$' + Math.round(a / 1e3).toLocaleString('en-US') + 'k';
  }
  function fmtPp(v) { return v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + ' pp'; }
  // Variación sobre |base|: si la base es negativa (p.ej. FVM 2025 = −1k), mejorar da % positivo
  function pct(a, b) { return (a == null || b == null || !b) ? null : (a - b) / Math.abs(b) * 100; }
  function fmtPct(p) { return p == null || !isFinite(p) ? '—' : (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toFixed(1) + '%'; }
  function pctCls(p) { return p == null || !isFinite(p) ? '' : p >= 0 ? 'iet-pos' : 'iet-neg'; }
  function yoyHtml(s) {
    return fmtPct(s.yoy) + (s.perDay && s.yoy != null ? '<span class="iet-dim" title="El evento dura distinto que el año pasado: YoY del promedio diario"> †</span>' : '');
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ── Organic (2026-11-09, Diego): el mismo switch de "+ Filtros" del Daily (window._dlOrganic, YES por default).
  // Los % (YoY, vs bdg) van a TC Actuals LY del mismo mes (igual que el Daily, opción B): reales de este año × TC Actuals / TC
  // Actuals LY y Budget × TC Budget / TC Actuals LY; el LY queda como está. El "vs bdg" da lo mismo que comparar a TC Budget.
  // Los montos que se ven siguen al Daily con comparación Budget (2026-11-11): ver orgFD / DISP más abajo.
  // País o mes sin TC (Other Countries, USA…): sin convertir. Usa la tabla de TC que ya carga el Daily (_fxTbl).
  function orgOn() { return !!(window._dlOrganic && window._fxTbl); }
  function orgKey() { return orgOn() ? 'org' : 'nom'; }
  var fxMemo = {};
  function orgF(src, pais, fecha) {
    if (!orgOn() || !fecha) return 1;
    var ym = String(fecha).slice(0, 7), k = src + '|' + pais + '|' + ym;
    if (k in fxMemo) return fxMemo[k];
    var n = typeof window._orgNorm_ === 'function' ? window._orgNorm_(pais) : String(pais || '').trim().toLowerCase();
    n = (window._ORG_ALIAS_ || {})[n] || n;
    var T = window._fxTbl, a = T[src] && T[src][n + '§' + ym], l = T.actuals && T.actuals[n + '§' + (+ym.slice(0, 4) - 1) + ym.slice(4)];
    return (fxMemo[k] = (a && l) ? a / l : 1);
  }
  // Criterio del Daily (2026-11-11, Diego: "el Daily manda"): los MONTOS que se ven van como en el Daily con comparación
  // Budget (reales × TC Actuals / TC Budget, Budget y LY nominales). Los % (YoY, vs bdg) siguen sobre la base a TC Actuals LY
  // de arriba, que es la que el Daily usa para el YoY ("opción B", _yv_). Cada celda guarda las dos: [gb, nr, fvm] en la base
  // del YoY y [gb, nr, fvm] de display en los índices 3-5 (ver DISP).
  var DISP = 3;
  function orgFD(pais, fecha) {
    if (!orgOn() || !fecha) return 1;
    var ym = String(fecha).slice(0, 7), k = 'd|' + pais + '|' + ym;
    if (k in fxMemo) return fxMemo[k];
    var n = typeof window._orgNorm_ === 'function' ? window._orgNorm_(pais) : String(pais || '').trim().toLowerCase();
    n = (window._ORG_ALIAS_ || {})[n] || n;
    var T = window._fxTbl, a = T.actuals && T.actuals[n + '§' + ym], b = T.budget && T.budget[n + '§' + ym];
    return (fxMemo[k] = (a && b) ? a / b : 1);
  }
  var CY_SRC = { b2b_gd: 1, b2c: 1, actuals: 1 };   // fuentes de este año (el resto es LY)

  // ── Datos diarios por LoB: map[fecha][pais] = [gb, nr, fvm] ──
  function rowsOf(x) {
    if (Array.isArray(x)) return x;
    if (!x || !x.cols) return [];
    var cols = x.cols;
    return x.rows.map(function (r) { var o = {}; for (var i = 0; i < cols.length; i++) o[cols[i]] = r[i]; return o; });
  }
  function isB2b(lob) { return lob === 'b2b' || lob === 'min' || lob === 'api'; }
  function rawFor(lob) { return isB2b(lob) ? window._rawB2B : window._rawB2BC; }
  function lastDate() {
    var r = window._rawB2BC || window._rawB2B;
    return r && r.meta ? r.meta.last_actuals_date : null;
  }

  function buildSeries(lob) {
    var key = lob + '|' + (window._exCoiBr ? 1 : 0) + '|' + orgKey() + '|' + (ev ? ev.meta.generated_at : '');
    if (seriesCache[lob] && seriesCache[lob].key === key) return seriesCache[lob];
    var raw = rawFor(lob);
    var map = {};
    var channel = segOf(lob) ? segOf(lob).channel : null;
    function add(r, cy) {
      var f = r.fecha; if (!f) return;
      if (channel && r.parent_channel !== channel) return;
      if (r.pais === 'RG' && !window._exCoiBr) return;   // ajuste COI Brasil: solo con el switch en Excluir
      var p = OTHER[r.pais] || r.pais, m = cy ? orgF('actuals', r.pais, f) : 1, md = cy ? orgFD(r.pais, f) : 1;
      var nr = r.net_revenues != null ? r.net_revenues : r.net_revenue;
      var fvm = r.fvm;
      var day = map[f] || (map[f] = {});
      var v = day[p] || (day[p] = [0, 0, 0, 0, 0, 0]);
      v[0] += (+r.gross_bookings || 0) * m; v[1] += (+nr || 0) * m; v[2] += (+fvm || 0) * m;
      v[3] += (+r.gross_bookings || 0) * md; v[4] += (+nr || 0) * md; v[5] += (+fvm || 0) * md;
    }
    var srcs = isB2b(lob) ? ['b2b_gd', 'b2b_gd_ly', 'b2b_gd_ly_ext']
      : lob === 'b2c' ? ['b2c', 'b2c_ly'] : ['actuals', 'actuals_ly'];
    srcs.forEach(function (k) { rowsOf(raw && raw[k]).forEach(function (r) { add(r, !!CY_SRC[k]); }); });
    // LY que el Daily todavía no publica (solo fechas que no tiene).
    var ext = ev && ev.ly_ext && ev.ly_ext[lob];
    if (ext) {
      var have = {};
      Object.keys(map).forEach(function (f) { have[f] = 1; });
      rowsOf(ext).forEach(function (r) { if (!have[r.fecha]) add(r, false); });
    }
    seriesCache[lob] = { key: key, map: map };
    return seriesCache[lob];
  }

  // ── B2B2C por partner (2026-11-03, Diego): map[fecha][pais][partner] = [gb, nr, fvm] ──
  // Mismas fuentes que buildSeries('b2b2c'); el LY de nov–dic que el Daily no publica viene en ly_ext.b2b2c_partner
  // (industry_events_sync.py), con los nombres unificados como el Daily (PARTNER_ALIAS_).
  // Partners que no existían el año pasado: su LY va en 0 aunque la fuente traiga filas sueltas antes del lanzamiento
  // (2026-11-30: TurismoCity arrancó en 2026 pero tiene 4 filas de nov–dic 2025 que le daban YoY en los eventos).
  var PARTNER_SINCE = { turismocity: '2026-01-01' };   // clave: nombre en minúsculas y sin espacios
  var partnerCache = null;
  function buildPartners() {
    var key = (window._exCoiBr ? 1 : 0) + '|' + orgKey() + '|' + (ev ? ev.meta.generated_at : '');
    if (partnerCache && partnerCache.key === key) return partnerCache.map;
    var raw = window._rawB2BC, map = {}, alias = window.PARTNER_ALIAS_ || {};
    function add(r, cy) {
      var f = r.fecha; if (!f) return;
      if (r.pais === 'RG' && !window._exCoiBr) return;
      var p = OTHER[r.pais] || r.pais, pt = String(r.partner || '').trim() || 'Sin asignar', m = cy ? orgF('actuals', r.pais, f) : 1, md = cy ? orgFD(r.pais, f) : 1;
      pt = alias[pt] || pt;
      if (f < (PARTNER_SINCE[pt.toLowerCase().replace(/\s+/g, '')] || '')) return;
      var day = map[f] || (map[f] = {}), dp = day[p] || (day[p] = {}), v = dp[pt] || (dp[pt] = [0, 0, 0, 0, 0, 0]);
      var g = +r.gross_bookings || 0, n = +(r.net_revenues != null ? r.net_revenues : r.net_revenue) || 0, fv = +r.fvm || 0;
      v[0] += g * m; v[1] += n * m; v[2] += fv * m;
      v[3] += g * md; v[4] += n * md; v[5] += fv * md;
    }
    ['actuals', 'actuals_ly'].forEach(function (k) { rowsOf(raw && raw[k]).forEach(function (r) { add(r, k === 'actuals'); }); });
    var ext = ev && ev.ly_ext && ev.ly_ext.b2b2c_partner;
    if (ext) {
      var have = {};
      Object.keys(map).forEach(function (f) { have[f] = 1; });
      rowsOf(ext).forEach(function (r) { if (!have[r.fecha]) add(r, false); });
    }
    partnerCache = { key: key, map: map };
    return map;
  }
  // { partner: valor } de la métrica elegida en una fecha y país (null: fecha sin dato todavía)
  function pvals(pais, fecha, disp) {
    if (!fecha) return null;
    var last = lastDate();
    if (last && fecha > last) return null;
    var day = buildPartners()[fecha], out = {}, i = MI[st.metric] + (disp ? DISP : 0);
    if (!day) return null;
    var dp = day[pais] || {};
    Object.keys(dp).forEach(function (k) { out[k] = dp[k][i]; });
    return out;
  }
  var PARTNER_TOP = 15;
  // Partners que se listan siempre, aunque no entren en el top (2026-11-26: pidieron ver Cocos en el listado)
  var PARTNER_PIN = [/cocos/i];
  function isPinned(k) { return PARTNER_PIN.some(function (re) { return re.test(k); }); }
  // Agregado por partner de un evento: P[partner] = { d: [{cy, ly}] por día, cy/ly (todos los días), cyM/lyM (días que ya
  // pasaron este año vs los mismos del año pasado; partners nuevos con LY 0) }. Lo usan la tabla y el titular.
  function partnerAgg(ps, pos) {
    var P = {}, hasCy = pos.map(function () { return false; });
    // cy/bd: base del YoY (para los %); cyD/bdD: montos como los muestra el Daily (reales a TC Budget, Budget nominal). ly es el mismo.
    function slot(k) { return P[k] || (P[k] = { d: pos.map(function () { return { cy: null, cyD: null, ly: null, bd: 0, bdD: 0 }; }), cy: 0, ly: 0, lyM: 0, cyM: 0, cyDM: 0, bdM: 0, bdDM: 0 }); }
    pos.forEach(function (o, i) {
      ps.forEach(function (p) {
        var c = pvals(p.cy.pais, dateAt(p.cy, o)), cD = pvals(p.cy.pais, dateAt(p.cy, o), true), l = pvals(p.cy.pais, dateAt(p.ly, o)),
          b = pbvals(p.cy.pais, dateAt(p.cy, o)), bD = pbvals(p.cy.pais, dateAt(p.cy, o), true);
        if (c) { hasCy[i] = true; Object.keys(c).forEach(function (k) { var x = slot(k).d[i]; x.cy = (x.cy || 0) + c[k]; x.cyD = (x.cyD || 0) + cD[k]; }); }
        if (l) Object.keys(l).forEach(function (k) { var x = slot(k).d[i]; x.ly = (x.ly || 0) + l[k]; });
        Object.keys(b).forEach(function (k) { if (b[k]) { var x = slot(k).d[i]; x.bd += b[k]; x.bdD += bD[k] || 0; } });
      });
    });
    Object.keys(P).forEach(function (k) {
      var t = P[k];
      t.d.forEach(function (x, i) {
        if (x.cy != null) t.cy += x.cy;
        if (x.ly != null) t.ly += x.ly;
        if (hasCy[i]) { t.lyM += x.ly || 0; t.cyM += x.cy || 0; t.cyDM += x.cyD || 0; t.bdM += x.bd; t.bdDM += x.bdD; }
      });
      t.delta = t.cyDM - t.lyM;   // Δ de los montos que se ven (a TC Budget del Daily contra el LY nominal)
    });
    return { P: P, hasCy: hasCy, anyCy: hasCy.some(Boolean), live: hasCy.some(Boolean) && hasCy.some(function (h) { return !h; }) };
  }
  // Partners que más suman / restan vs el año pasado (mismos días), para el titular
  function partnerDrivers(ps, pos) {
    var A = partnerAgg(ps, pos);
    if (!A.anyCy) return null;
    var ls = Object.keys(A.P).map(function (k) { return [k, A.P[k].delta]; });
    return {
      up: ls.filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 2),
      dn: ls.filter(function (x) { return x[1] < 0; }).sort(function (a, b) { return a[1] - b[1]; }).slice(0, 2),
    };
  }
  // Tabla: partners × días de evento (cada celda = este año y su YoY contra el mismo día de evento del año pasado).
  // Orden: los que más mueven el resultado vs el año pasado (|Δ|); antes de empezar, por venta del año pasado.
  function partnerTableHtml(ps, pos, y) {
    var single = ps.length === 1 ? ps[0] : null, A = partnerAgg(ps, pos), P = A.P, hasCy = A.hasCy, live = A.live;
    var names = Object.keys(P);
    if (!names.length) return '';
    names = names.filter(function (k) { var t = P[k]; return isPinned(k) || (A.anyCy ? Math.abs(t.cyM) >= 1000 || Math.abs(t.lyM) >= 1000 : Math.abs(t.ly) >= 1000); });
    names.sort(A.anyCy ? function (a, b) { return Math.abs(P[b].delta) - Math.abs(P[a].delta); } : function (a, b) { return P[b].ly - P[a].ly; });
    var top = names.filter(function (k, i) { return i < PARTNER_TOP || isPinned(k); }), rest = names.filter(function (k, i) { return i >= PARTNER_TOP && !isPinned(k); }), lines = top.map(function (k) { return [k, P[k]]; });
    function blank() { return { d: pos.map(function () { return { cy: null, cyD: null, ly: null, bd: 0, bdD: 0 }; }), cy: 0, ly: 0, lyM: 0, cyM: 0, cyDM: 0, bdM: 0, bdDM: 0, delta: 0 }; }
    function addTo(R, t) {
      t.d.forEach(function (x, i) { var r = R.d[i]; if (x.cy != null) { r.cy = (r.cy || 0) + x.cy; r.cyD = (r.cyD || 0) + (x.cyD || 0); } if (x.ly != null) r.ly = (r.ly || 0) + x.ly; r.bd += x.bd; r.bdD += x.bdD; });
      R.cy += t.cy; R.ly += t.ly; R.lyM += t.lyM; R.cyM += t.cyM; R.cyDM += t.cyDM; R.bdM += t.bdM; R.bdDM += t.bdDM; R.delta += t.delta;
    }
    if (rest.length) { var R = blank(); rest.forEach(function (k) { addTo(R, P[k]); }); lines.push(['Resto (' + rest.length + ' partners)', R]); }
    // Total: todos los partners (también los chicos que no se listan), para que cierre con la tabla de B2B2C
    var tot = blank(); Object.keys(P).forEach(function (k) { addTo(tot, P[k]); });
    function cell(x, i) {
      if (!hasCy[i]) return '<td class="iet-dim">' + (x.ly != null ? fmtMoney(x.ly) : '—') + '</td>';
      return '<td>' + fmtMoney(x.cyD || 0) + subYB(x.cy || 0, x.ly, x.bd || null) + '</td>';
    }
    function row(name, t, cls) {
      return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="l">' + esc(name) + '</td>' + t.d.map(cell).join('') +
        (A.anyCy ? '<td>' + fmtMoney(t.cyDM) + subYB(t.cyM, t.lyM, t.bdM || null) + '</td><td>' + fmtMoney(t.lyM) + '</td><td>' + (t.bdDM ? fmtMoney(t.bdDM) :'—') + '</td><td class="' + pctCls(t.delta) + '">' + (t.delta > 0 ? '+' : '') + fmtMoney(t.delta) + '</td>' : '') +
        (live || !A.anyCy ? '<td class="iet-dim">' + fmtMoney(t.ly) + '</td>' : '') + '</tr>';
    }
    return '<details class="iet-seg iet-partners"><summary class="iet-seg-ttl">B2B2C por partner · por día de evento</summary>' +
      '<div class="iet-tbl-wrap"><table class="iet-tbl iet-days"><thead><tr><th class="l">Partner</th>' +
      pos.map(function (o) { return '<th>' + o.lbl + (single && dateAt(single.cy, o) ? '<span class="iet-pyoy">' + fmtDay(dateAt(single.cy, o)) + '</span>' : '') + '</th>'; }).join('') +
      (A.anyCy ? '<th>' + y + (live ? '<span class="iet-pyoy">a la fecha</span>' : '') + '</th><th>' + (y - 1) + (live ? '<span class="iet-pyoy">mismos días</span>' : '') + '</th><th>Budget' + (live ? '<span class="iet-pyoy">a la fecha</span>' : '') + '</th><th>Δ vs ' + (y - 1) + '</th>' : '') +
      (live || !A.anyCy ? '<th>' + (y - 1) + '<span class="iet-pyoy">evento completo</span></th>' : '') + '</tr></thead><tbody>' +
      lines.map(function (l) { return row(l[0], l[1]); }).join('') + row('Total B2B2C', tot, 'iet-total') + '</tbody></table></div>' +
      '<div class="iet-foot">Cada celda: ' + y + ' y debajo su YoY contra el mismo día de evento de ' + (y - 1) + ' y su desvío vs el Budget del día (Budget por partner del Daily); en gris, días que todavía no pasaron (valor de ' + (y - 1) + '). ' +
      'Ordenados por lo que más mueven el resultado (Δ vs los mismos días de ' + (y - 1) + '); partners nuevos suman con ' + (y - 1) + ' en 0. Se listan los ' + PARTNER_TOP + ' primeros (y Cocos siempre); el total incluye a todos.</div></details>';
  }

  var MI = { gb: 0, nr: 1, fvm: 2 };
  // ── Budget diario (2026-11-03): B2B2C de _rawB2BC.budget (también por partner), B2B de b2b_budget_gd por canal.
  // B2C no tiene budget diario en el Daily (solo semanal): sin "vs bdg". Mismo criterio de RG que los reales.
  var budCache = {};
  function buildBudget(lob) {
    if (lob === 'b2c' || lob === 'b2b') return null;
    var key = lob + '|' + (window._exCoiBr ? 1 : 0) + '|' + orgKey();
    if (budCache[lob] && budCache[lob].key === key) return budCache[lob];
    var b2b = isB2b(lob), raw = b2b ? window._rawB2B : window._rawB2BC, rows = rowsOf(raw && (b2b ? raw.b2b_budget_gd : raw.budget));
    var channel = segOf(lob) ? segOf(lob).channel : null, map = {}, pmap = {}, alias = window.PARTNER_ALIAS_ || {};
    rows.forEach(function (r) {
      var f = r.fecha; if (!f) return;
      if (channel && r.parent_channel !== channel) return;
      if (r.pais === 'RG' && !window._exCoiBr) return;
      var p = OTHER[r.pais] || r.pais, nr = r.net_revenue != null ? r.net_revenue : r.net_revenues, m = orgF('budget', r.pais, f);
      // [0-2] base del YoY / vs bdg (Budget × TC Budget / TC Actuals LY); [3-5] Budget nominal, como lo muestra el Daily.
      var v3 = [(+r.gross_bookings || 0) * m, (+nr || 0) * m, (+r.fvm || 0) * m, +r.gross_bookings || 0, +nr || 0, +r.fvm || 0];
      var day = map[f] || (map[f] = {}), v = day[p] || (day[p] = [0, 0, 0, 0, 0, 0]);
      for (var q = 0; q < 6; q++) v[q] += v3[q];
      if (!b2b) {
        var pt = String(r.partner || '').trim() || 'Sin asignar'; pt = alias[pt] || pt;
        var pd = pmap[f] || (pmap[f] = {}), pp = pd[p] || (pd[p] = {}), w = pp[pt] || (pp[pt] = [0, 0, 0, 0, 0, 0]);
        for (var z = 0; z < 6; z++) w[z] += v3[z];
      }
    });
    budCache[lob] = { key: key, map: map, pmap: pmap };
    return budCache[lob];
  }
  // disp = true: monto como lo muestra el Daily (Budget nominal); sin disp: base de los % (ver DISP)
  function bval(lob, pais, fecha, disp) {
    var B = buildBudget(lob);
    if (!B || !fecha) return null;
    var d = B.map[fecha];
    return d && d[pais] ? d[pais][MI[st.metric] + (disp ? DISP : 0)] : 0;
  }
  // Budget de una línea en un día de evento (fechas de este año)
  function budgetAt(lob, pairs, ps, disp) {
    if (lob === 'b2b') { var a = budgetAt('min', pairs, ps, disp), b = budgetAt('api', pairs, ps, disp); return a == null || b == null ? null : a + b; }
    if (!buildBudget(lob)) return null;
    var t = 0; pairs.forEach(function (p) { t += bval(lob, p.cy.pais, dateAt(p.cy, ps), disp) || 0; }); return t;
  }
  function pbvals(pais, fecha, disp) {
    var B = buildBudget('b2b2c'), out = {};
    if (!B || !fecha) return out;
    var dp = (B.pmap[fecha] || {})[pais] || {};
    Object.keys(dp).forEach(function (k) { out[k] = dp[k][MI[st.metric] + (disp ? DISP : 0)]; });
    return out;
  }
  // "+35.3% YoY / −20.0% vs bdg" debajo del valor del día
  function subYB(cy, ly, bud) {
    var y = pct(cy, ly), b = bud ? pct(cy, bud) : null;
    return '<span class="iet-pyoy"><span class="' + pctCls(y) + '">' + fmtPct(y) + ' YoY</span>' +
      (bud != null ? ' / <span class="' + pctCls(b) + '">' + fmtPct(b) + ' vs bdg</span>' : '') + '</span>';
  }
  function val(lob, pais, fecha, disp) {
    if (!fecha) return null;
    var last = lastDate();
    if (last && fecha > last) return null;
    var day = buildSeries(lob).map[fecha];
    if (!day) return null;
    var i = MI[st.metric] + (disp ? DISP : 0);
    if (pais !== TOTAL) return day[pais] ? day[pais][i] : 0;
    var s = 0; for (var p in day) s += day[p][i];
    return s;
  }

  // ── Eventos ──
  function calLob(lob) { return lob === 'b2b' ? 'b2b' : 'b2b2c'; }
  function cyYear() { var l = lastDate(); return l ? +l.slice(0, 4) : new Date().getFullYear(); }

  // Par evento de este año ↔ evento del año pasado (misma familia y país; si hay varios, el más cercano
  // por día del año). Sin match: mismas fechas −364 días.
  // Días del año pasado (2026-11-28): cada día se compara contra el MISMO día de la semana, como la tabla adhoc
  // (jue 26/11/2026 vs jue 27/11/2025). Antes se alineaba D1 con D1 del evento del año pasado y, si arrancaban
  // en distinto día de la semana (Black Friday 2026 desde el lun 23/11 por override), quedaba corrido.
  // La ventana del año pasado = las fechas de este año corridas N semanas (52 por default), eligiendo las N que
  // mejor calzan con el evento del año pasado (por si el evento se mudó de semana, p.ej. Hot Sale).
  function lyShift(e, o) {
    var best = -364, bestD = 1e9;
    for (var w = 50; w <= 54; w++) {
      var s = -7 * w, d = Math.abs(diffDays(addDays(e.inicio, s), o.inicio)) + Math.abs(diffDays(addDays(e.fin, s), o.fin));
      if (d < bestD || (d === bestD && s === -364)) { best = s; bestD = d; }
    }
    return best;
  }
  function pairsFor(lob) {
    var cl = calLob(lob), y = cyYear();
    var all = (ev.eventos || []).filter(function (e) { return e.lob === cl; });
    return all.filter(function (e) { return e.anio === y; }).map(function (e) {
      var best = null, bestD = 1e9;
      all.forEach(function (o) {
        if (o.anio !== y - 1 || o.pais !== e.pais || o.familia !== e.familia) return;
        var d = Math.abs(diffDays(addDays(o.inicio, 364), e.inicio));
        if (d < bestD) { best = o; bestD = d; }
      });
      var sh = best ? lyShift(e, best) : -364;
      var ly = { inicio: addDays(e.inicio, sh), fin: addDays(e.fin, sh), dias: e.dias, match: !!best };
      return { cy: e, ly: ly };
    });
  }

  function groupsFor(lob) {
    var pairs = pairsFor(lob).sort(function (a, b) { return a.cy.inicio < b.cy.inicio ? -1 : a.cy.inicio > b.cy.inicio ? 1 : a.cy.pais < b.cy.pais ? -1 : 1; });
    var groups = [];
    pairs.forEach(function (p) {
      var g = groups.filter(function (x) { return x.familia === p.cy.familia && Math.abs(diffDays(p.cy.inicio, x.inicio)) <= GROUP_GAP; })[0];
      if (!g) { g = { familia: p.cy.familia, inicio: p.cy.inicio, fin: p.cy.fin, pairs: [] }; groups.push(g); }
      g.pairs.push(p);
      if (p.cy.fin > g.fin) g.fin = p.cy.fin;
      if (p.cy.inicio < g.inicio) g.inicio = p.cy.inicio;
    });
    groups.forEach(function (g, i) { g.id = lob + ':' + i + ':' + g.familia; });
    // En curso y próximos arriba (por fecha); los terminados abajo, el más reciente primero.
    var rank = { live: 0, next: 1, done: 2 };
    return groups.sort(function (a, b) {
      var ra = rank[status(a.pairs[0]).k], rb = rank[status(b.pairs[0]).k];
      if (ra !== rb) return ra - rb;
      return ra === 2 ? (a.inicio < b.inicio ? 1 : -1) : (a.inicio < b.inicio ? -1 : 1);
    });
  }

  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function status(p) {
    var last = lastDate();
    if (!last || last < p.cy.inicio) return { k: 'next', days: Math.max(0, diffDays(p.cy.inicio, today())), done: 0 };
    if (last >= p.cy.fin) return { k: 'done', done: p.cy.dias };
    return { k: 'live', done: diffDays(last, p.cy.inicio) + 1 };
  }

  // Totales del evento de un par (o varios, para el total del grupo). En curso: este año a la fecha vs
  // los mismos días de evento del año pasado.
  function sumRange(lob, pais, a, n, disp) { var s = 0; for (var i = 0; i < n; i++) s += val(lob, pais, addDays(a, i), disp) || 0; return s; }
  function pairStats(lob, p, metricLob) {
    var L = metricLob || lob;
    var s = status(p);
    var nCy = s.k === 'next' ? 0 : s.done;
    var nLy = s.k === 'done' ? p.ly.dias : Math.min(nCy, p.ly.dias);
    var cy = nCy ? sumRange(L, p.cy.pais, p.cy.inicio, nCy) : null;
    var cyD = nCy ? sumRange(L, p.cy.pais, p.cy.inicio, nCy, true) : null;   // monto a la manera del Daily (cy = base del YoY)
    var ly = sumRange(L, p.cy.pais, p.ly.inicio, s.k === 'next' ? p.ly.dias : nLy);
    var lyFull = sumRange(L, p.cy.pais, p.ly.inicio, p.ly.dias);
    // Eventos de distinta duración (Hot Sale AR B2B: 7 días vs 3): el YoY compara el promedio diario.
    var perDay = !!nCy && nCy !== nLy;
    return {
      st: s, cy: cy, cyD: cyD, ly: ly, lyFull: lyFull, nCy: nCy, nLy: s.k === 'next' ? p.ly.dias : nLy,
      perDay: perDay, yoy: !nCy ? null : perDay ? pct(cy / nCy, nLy ? ly / nLy : null) : pct(cy, ly),
    };
  }
  function groupStats(lob, g, metricLob) {
    var t = { cy: 0, cyD: 0, ly: 0, lyFull: 0, cyDays: 0, lyUsed: 0, any: false, perDay: false };
    g.pairs.forEach(function (p) {
      var s = pairStats(lob, p, metricLob);
      if (s.cy != null) { t.cy += s.cy; t.cyD += s.cyD; t.any = true; t.cyDays += s.nCy; }
      t.ly += s.ly; t.lyUsed += s.nLy; t.lyFull += s.lyFull;
      t.perDay = t.perDay || s.perDay;
    });
    return {
      cy: t.any ? t.cy : null, cyD: t.any ? t.cyD : null, ly: t.ly, lyFull: t.lyFull, perDay: t.perDay,
      yoy: !t.any ? null : t.perDay ? pct(t.cy / t.cyDays, t.lyUsed ? t.ly / t.lyUsed : null) : pct(t.cy, t.ly),
    };
  }

  // ── Render ──
  function el(id) { return document.getElementById(id); }

  function renderAll() {
    if (!active) return;
    var body = el('iet-body');
    if (!body) return;
    // Las tablas por día necesitan los dos JSON, sea cual sea el LoB elegido. Llegan en cualquier orden, y una serie
    // armada antes de tiempo quedaría vacía en seriesCache.
    if (!lastDate() || !window._rawB2B || !window._rawB2BC) {
      body.innerHTML = '<div class="iet-empty">Cargando datos del Daily…</div>';
      setTimeout(renderAll, 600);
      return;
    }
    if (evState === 'loading' || evState === 'idle') { body.innerHTML = '<div class="iet-empty">Cargando calendario de eventos…</div>'; return; }
    if (evState === 'error') { body.innerHTML = '<div class="iet-empty">No se pudo leer industry_events.json: ' + esc(evError) + '</div>'; return; }
    var groups = groupsFor(st.lob);
    if (!groups.length) { el('iet-evsel').innerHTML = ''; body.innerHTML = '<div class="iet-empty">No hay eventos de ' + cyYear() + ' en el calendario.</div>'; return; }
    if (!st.sel || !findSel(groups)) st.sel = defaultSel(groups);
    el('iet-evsel').innerHTML = selectorsHtml(groups);
    body.innerHTML = '<div id="iet-detail"></div>';
    renderDetail(groups);
    el('iet-asof').textContent = 'Datos al ' + fmtDay(lastDate()) + ' · ' + LOB_NOTE[st.lob] + ' · ' + (orgOn() ? 'Organic como el Daily (vs Budget)' : 'Nominal (USD)');
  }
  var LOB_NOTE = {
    b2b2c: 'B2B2C · calendario de eventos WL',
    b2b: 'B2B en base generación (GD) · calendario de eventos B2B',
    b2c: 'B2C de referencia · calendario de eventos WL',
  };

  function defaultSel(groups) {
    var order = { live: 0, next: 1, done: 2 };
    var best = null, bestK = null;
    groups.forEach(function (g) {
      var s = status(g.pairs[0]);
      var k = [order[s.k], s.k === 'done' ? -s2d(g.fin) : s2d(g.inicio)];
      if (!bestK || k[0] < bestK[0] || (k[0] === bestK[0] && k[1] < bestK[1])) { best = g; bestK = k; }
    });
    return { g: best.id, pais: TOTAL };
  }
  function findSel(groups) {
    var g = groups.filter(function (x) { return x.id === st.sel.g; })[0];
    if (!g) return null;
    if (st.sel.pais !== TOTAL && !g.pairs.some(function (p) { return p.cy.pais === st.sel.pais; })) st.sel.pais = TOTAL;
    return g;
  }

  function statusHtml(p) {
    var s = status(p);
    if (s.k === 'next') return '<span class="iet-badge iet-b-next">' + (s.days ? 'Próximo · en ' + s.days + ' d' : 'Empieza hoy') + '</span>';
    if (s.k === 'live') return '<span class="iet-badge iet-b-live">En curso · día ' + s.done + '/' + p.cy.dias + '</span>';
    return '<span class="iet-badge iet-b-done">Terminado</span>';
  }

  // Selectores de evento y país (reemplazan a la tabla resumen: la solapa muestra un evento por vez).
  var ST_LBL = { live: 'En curso', next: 'Próximos', done: 'Terminados' };
  function selectorsHtml(groups) {
    var h = '<span class="iet-ctrl-lbl">Evento</span><select class="iet-select" data-fn="ev">';
    ['live', 'next', 'done'].forEach(function (k) {
      var gs = groups.filter(function (g) { return status(g.pairs[0]).k === k; });
      if (!gs.length) return;
      h += '<optgroup label="' + ST_LBL[k] + '">' + gs.map(function (g) {
        var who = g.pairs.length > 1 ? g.pairs.length + ' países' : paisLbl(g.pairs[0].cy.pais);
        return '<option value="' + esc(g.id) + '"' + (g.id === st.sel.g ? ' selected' : '') + '>' +
          esc(g.familia + ' · ' + who + ' · ' + fmtRange(g.inicio, g.fin)) + '</option>';
      }).join('') + '</optgroup>';
    });
    h += '</select>';
    var g = findSel(groups);
    if (g && g.pairs.length > 1) {
      var ps = g.pairs.slice().sort(function (a, b) { return pairStats(st.lob, b).lyFull - pairStats(st.lob, a).lyFull; });
      h += '<span class="iet-ctrl-lbl">País</span><select class="iet-select" data-fn="pais">' +
        '<option value="' + TOTAL + '">Total ' + g.pairs.length + ' países</option>' +
        ps.map(function (p) { return '<option value="' + esc(p.cy.pais) + '"' + (st.sel.pais === p.cy.pais ? ' selected' : '') + '>' + esc(paisLbl(p.cy.pais)) + '</option>'; }).join('') +
        '</select>';
    }
    return h;
  }

  // Eje: solo días de evento, alineados al inicio (o = días desde D1), hasta el más largo de los dos
  // años. Cada país y cada año suma solo en sus propios días de evento: si un año el evento fue más
  // corto, esos días quedan sin dato de ese lado.
  function axisFor(pairs) {
    var n = 0;
    pairs.forEach(function (p) { n = Math.max(n, p.cy.dias, p.ly.dias); });
    var pos = [];
    for (var o = 0; o < n; o++) pos.push({ o: o, lbl: 'D' + (o + 1) });
    return pos;
  }
  function dateAt(side, ps) { return ps.o < side.dias ? addDays(side.inicio, ps.o) : null; }
  function seriesAt(lob, pairs, ps) {
    var cy = 0, cyD = 0, ly = 0, anyCy = false, anyLy = false;
    pairs.forEach(function (p) {
      var vc = val(lob, p.cy.pais, dateAt(p.cy, ps)), vl = val(lob, p.cy.pais, dateAt(p.ly, ps));
      if (vc != null) { cy += vc; cyD += val(lob, p.cy.pais, dateAt(p.cy, ps), true) || 0; anyCy = true; }
      if (vl != null) { ly += vl; anyLy = true; }
    });
    return { cy: anyCy ? cy : null, cyD: anyCy ? cyD : null, ly: anyLy ? ly : null };
  }

  // Titular en una frase con los datos del evento (2026-11-03, revisión UX para el reporte al Chief)
  function lobName(k) { return { b2b2c: 'B2B2C', b2b: 'B2B', b2c: 'B2C' }[k] || k; }
  function moneyD(v) { return (v > 0 ? '+' : '') + fmtMoney(v); }
  function listD(a) { return a.map(function (x) { return esc(x[0]) + ' (' + moneyD(x[1]) + ')'; }).join(', '); }
  function headlineHtml(g, pairs, ks, kb, gap, y, vb) {
    var s0 = status(pairs[0]), single = pairs.length === 1 ? pairs[0] : null, L = lobName(st.lob);
    var when = s0.k === 'live' ? 'día ' + s0.done + ' de ' + pairs[0].cy.dias : s0.k === 'done' ? 'terminado' : (s0.days ? 'empieza en ' + s0.days + ' días' : 'empieza hoy');
    var h = '<b>' + esc(g.familia + (single ? ' ' + paisLbl(single.cy.pais) : '')) + '</b> · ' + when + ': ';
    if (s0.k === 'next') {
      var lyT = 0; pairs.forEach(function (p) { lyT += pairStats(st.lob, p).lyFull; });
      return '<div class="iet-hl">' + h + 'en ' + (y - 1) + ' ' + L + ' vendió ' + fmtMoney(lyT) + ' en este evento.</div>';
    }
    h += L + ' ' + fmtMoney(ks.cyD) + ', <b class="' + pctCls(ks.yoy) + '">' + fmtPct(ks.yoy) + '</b> vs ' + (s0.k === 'live' ? 'los mismos días de ' : '') + (y - 1);
    if (vb != null) h += ', <b class="' + pctCls(vb) + '">' + fmtPct(vb) + ' vs Budget</b>';
    if (gap != null) h += ', <b class="' + (gap < -2 ? 'iet-neg' : gap >= 0 ? 'iet-pos' : '') + '">' + Math.abs(gap).toFixed(1) + ' pp ' + (gap < 0 ? 'debajo' : 'arriba') + ' de B2C</b> (' + fmtPct(kb.yoy) + ')';
    h += '.';
    var l2 = [];
    if (!single) {   // países que más suman / restan
      var cs = pairs.map(function (p) { var x = pairStats(st.lob, p); return [paisLbl(p.cy.pais), x.cy != null && !x.perDay ? x.cyD - x.ly : null]; }).filter(function (x) { return x[1] != null; });
      var up = cs.filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 2);
      var dn = cs.filter(function (x) { return x[1] < 0; }).sort(function (a, b) { return a[1] - b[1]; }).slice(0, 2);
      if (up.length || dn.length) l2.push('Por país: ' + (up.length ? 'suman ' + listD(up) : '') + (up.length && dn.length ? '; ' : '') + (dn.length ? 'restan ' + listD(dn) : '') + '.');
    }
    if (st.lob === 'b2b2c') {
      var dr = partnerDrivers(pairs, axisFor(pairs));
      if (dr && (dr.up.length || dr.dn.length)) l2.push('Partners: ' + (dr.up.length ? 'suman ' + listD(dr.up) : '') + (dr.up.length && dr.dn.length ? '; ' : '') + (dr.dn.length ? 'restan ' + listD(dr.dn) : '') + '.');
    }
    if (st.lob === 'b2b') {
      var ch = ['min', 'api'].map(function (k) { var x = groupStats(k, { pairs: segPairs(segOf(k), pairs) }); return (k === 'min' ? 'HTML ' : 'API ') + fmtPct(x.yoy); });
      l2.push('Por canal: ' + ch.join(' · ') + '.');
    }
    return '<div class="iet-hl">' + h + (l2.length ? '<div class="iet-hl2">' + l2.join(' ') + '</div>' : '') + '</div>';
  }

  // Resumen por línea (una fila por línea): este año, año pasado (mismos días), YoY, brecha vs B2C y share
  function segSummaryHtml(pairs, y, live) {
    var rows = SEGS.map(function (sg) {
      var sp = segPairs(sg, pairs), a = groupStats(sg.key, { pairs: sp }), b = sg.key !== 'b2c' ? groupStats(sg.key, { pairs: sp }, 'b2c') : null;
      var bd = segBudgetToDate(sg.key, sp);
      return { sg: sg, a: a, gap: b && a.yoy != null && b.yoy != null ? a.yoy - b.yoy : null, vb: bd ? pct(a.cy, bd) : null };
    });
    var any = rows.some(function (r) { return r.a.cy != null; });
    var sc = 0, sl = 0;
    rows.forEach(function (r) { sc += r.a.cy || 0; sl += any ? r.a.ly : r.a.lyFull; });
    return '<div class="iet-tbl-wrap"><table class="iet-tbl iet-sum"><thead><tr><th class="l">Línea</th>' +
      (any ? '<th>' + y + (live ? ' a la fecha' : '') + '</th><th>' + (y - 1) + (live ? ' mismos días' : '') + '</th><th>YoY</th><th>vs Budget</th><th>vs B2C</th><th>Share ' + y + '</th><th>Δ share</th>'
        : '<th>' + (y - 1) + ' evento completo</th><th>Share ' + (y - 1) + '</th>') + '</tr></thead><tbody>' +
      rows.map(function (r) {
        var a = r.a, shC = any && sc ? (a.cy || 0) / sc * 100 : null, shL = sl ? (any ? a.ly : a.lyFull) / sl * 100 : null;
        var dsh = shC != null && shL != null ? shC - shL : null;
        return '<tr><td class="l">' + esc(r.sg.lbl) + '</td>' + (any
          ? '<td>' + fmtMoney(a.cyD) + '</td><td>' + fmtMoney(a.ly) + '</td><td class="' + pctCls(a.yoy) + '"><b>' + yoyHtml(a) + '</b></td><td class="' + pctCls(r.vb) + '">' + fmtPct(r.vb) + '</td>' +
            '<td class="' + (r.gap == null ? '' : r.gap < -2 ? 'iet-neg' : r.gap >= 0 ? 'iet-pos' : '') + '">' + fmtPp(r.gap) + '</td>' +
            '<td>' + (shC == null ? '—' : shC.toFixed(1) + '%') + '</td><td class="' + pctCls(dsh) + '">' + fmtPp(dsh) + '</td>'
          : '<td>' + fmtMoney(a.lyFull) + '</td><td>' + (shL == null ? '—' : shL.toFixed(1) + '%') + '</td>') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  st.detailOpen = false;
  function renderDetail(groups) {
    var g = findSel(groups);
    var box = el('iet-detail');
    if (!g || !box) return;
    var pairs = st.sel.pais === TOTAL ? g.pairs : g.pairs.filter(function (p) { return p.cy.pais === st.sel.pais; });
    var single = pairs.length === 1 ? pairs[0] : null;
    var y = cyYear(), withB2c = st.lob !== 'b2c', s0 = status(pairs[0]), live = s0.k === 'live';
    var rows = axisFor(pairs).map(function (ps) {
      var s = seriesAt(st.lob, pairs, ps);
      return { ps: ps, cy: s.cy, cyD: s.cyD, ly: s.ly };
    });
    var title = g.familia + ' · ' + (single ? paisLbl(single.cy.pais) : 'Total ' + g.pairs.length + ' países');
    var sub = single
      ? fmtRange(single.cy.inicio, single.cy.fin) + ' ' + y + ' vs ' + fmtRange(single.ly.inicio, single.ly.fin) + ' ' + (y - 1) + (single.ly.match ? '' : ' (mismas fechas −364 d)')
      : 'Suma de los países, cada uno alineado a su propio día de evento';
    var ks = groupStats(st.lob, { pairs: pairs }), kb = withB2c ? groupStats(st.lob, { pairs: pairs }, 'b2c') : null;
    var gap = kb && ks.yoy != null && kb.yoy != null ? ks.yoy - kb.yoy : null;
    var bdK = ks.cy != null ? segBudgetToDate(st.lob, pairs) : null, vbK = bdK ? pct(ks.cy, bdK) : null;
    var bdKD = ks.cy != null ? segBudgetToDate(st.lob, pairs, true) : null;   // Budget nominal, el monto que se ve
    var pcK = kb ? partOf(ks.cy, kb.cy) : null, plK = kb ? partOf(ks.ly, kb.ly) : null, dpK = pcK != null && plK != null ? pcK - plK : null;
    var mName = METRICS.filter(function (m) { return m[0] === st.metric; })[0][1];
    var noMatch = pairs.some(function (p) { return !p.ly.match; });
    var kpis = s0.k === 'next'
      ? '<div class="iet-kpi iet-kpi-big"><div class="iet-kpi-lbl">' + esc(mName) + ' ' + (y - 1) + ' · evento completo</div><div class="iet-kpi-v">' + fmtMoney(ks.lyFull) + '</div></div>'
      : '<div class="iet-kpi iet-kpi-big"><div class="iet-kpi-lbl">YoY ' + esc(mName) + ' ' + lobName(st.lob) + (live ? ' · mismos días' : '') + '</div><div class="iet-kpi-v ' + pctCls(ks.yoy) + '">' + yoyHtml(ks) + '</div>' +
        '<div class="iet-kpi-sub">' + fmtMoney(ks.cyD) + ' vs ' + fmtMoney(ks.ly) + ' en ' + (y - 1) + (live ? ' (mismos días)' : '') + '</div></div>' +
        (withB2c ? '<div class="iet-kpi"><div class="iet-kpi-lbl">vs B2C</div><div class="iet-kpi-v ' + (gap == null ? '' : gap < -2 ? 'iet-neg' : gap >= 0 ? 'iet-pos' : '') + '">' +
          fmtPp(gap) + '</div><div class="iet-kpi-sub">B2C ' + yoyHtml(kb) + ' YoY</div></div>' : '') +
        (withB2c && pcK != null ? '<div class="iet-kpi"><div class="iet-kpi-lbl">Participación vs B2C' + (live ? ' · a la fecha' : '') + '</div><div class="iet-kpi-v">' + pcK.toFixed(1) + '%</div>' +
          '<div class="iet-kpi-sub"><span class="' + pctCls(dpK) + '">' + fmtPp(dpK) + '</span> vs ' + (y - 1) + (plK != null ? ' (' + plK.toFixed(1) + '%)' : '') + '</div></div>' : '') +
        (vbK != null ? '<div class="iet-kpi"><div class="iet-kpi-lbl">vs Budget' + (live ? ' · a la fecha' : '') + '</div><div class="iet-kpi-v ' + pctCls(vbK) + '">' + fmtPct(vbK) + '</div><div class="iet-kpi-sub">Budget ' + fmtMoney(bdKD) + '</div></div>' : '') +
        (live ? '<div class="iet-kpi"><div class="iet-kpi-lbl">' + (y - 1) + ' evento completo</div><div class="iet-kpi-v iet-dim">' + fmtMoney(ks.lyFull) + '</div><div class="iet-kpi-sub">' + pairs[0].cy.dias + ' días de evento</div></div>' : '');
    var days = segTablesHtml(pairs, y);
    var foot = [];
    if (noMatch || days.noMatch) foot.push('* Sin ese evento el año pasado' + (single ? '' : ' en algún país') + ': se compara contra las mismas fechas −364 días (mismo día de la semana).');
    if (ks.perDay || days.perDay) foot.push('† El evento dura distinto que el año pasado: el YoY compara el promedio diario.');
    if (live) foot.push('En curso: ' + y + ' a la fecha vs los mismos días de evento de ' + (y - 1) + '.');
    foot.push('vs Budget = real vs Budget diario del Daily en los mismos días (B2C no tiene Budget diario). vs B2C = YoY de la línea menos YoY de B2C en los mismos días (pp). Participación vs B2C = la línea / (la línea + B2C) en los mismos días, con su cambio en pp vs el mismo día de evento de ' + (y - 1) + '. Share = % del total B2B2C + B2B MIN + B2B API + B2C; en el detalle por día solo se calcula si las cuatro líneas tienen dato. B2B en base GD.');
    foot.push(orgOn()
      ? 'Organic YES (en "+ Filtros"), mismo criterio que el Daily: los montos de ' + y + ' van a TC Budget del mes (real × TC Actuals / TC Budget) y el Budget y ' + (y - 1) + ' quedan nominales, así los números coinciden con el Daily. El YoY se calcula como en el Daily (opción B): ' + y + ' a TC Actuals de ' + (y - 1) + ' del mismo mes contra ' + (y - 1) + ', por eso no sale de dividir los dos montos que se ven. Países sin TC (Globales: Other Countries, USA): sin convertir.'
      : 'Organic NO: todo en USD nominales (con el efecto del tipo de cambio).');
    if (days.fallback.length) foot.push('Sin este evento en su calendario, ' + days.fallback.join(' y ') + ' usa las fechas del calendario elegido.');
    var h = '<div class="tcard iet-card"><div class="card-hdr"><span class="card-ttl">' + esc(title) + ' ' + statusHtml(pairs[0]) + '</span><span class="bench-sub">' + esc(sub) + '</span></div>' +
      headlineHtml(g, pairs, ks, kb, gap, y, vbK) +
      '<div class="iet-kpis">' + kpis + '</div>' +
      '<div class="iet-seg-ttl">Por línea · ' + esc(mName) + '</div>' + segSummaryHtml(pairs, y, live) +
      '<details class="iet-detail"' + (st.detailOpen ? ' open' : '') + '><summary>Detalle por día: ' + ({ b2b2c: 'gráfico, B2B2C y por partner', b2b: 'gráfico, B2B MIN (HTML) y B2B API', b2c: 'gráfico y B2C' }[st.lob] || 'gráfico y tablas') + '</summary>' +
      '<div class="iet-chart"><canvas id="iet-canvas"></canvas></div>' + days.html + '</details>' +
      '<details class="iet-how"><summary>Cómo se calcula</summary><div class="iet-foot">' + foot.join(' ') + '</div></details></div>';
    box.innerHTML = h;
    var dt = box.querySelector('.iet-detail');
    if (chart) { chart.destroy(); chart = null; }
    if (dt.open) drawChart(rows);
    dt.addEventListener('toggle', function () { st.detailOpen = dt.open; if (dt.open) drawChart(rows); else if (chart) { chart.destroy(); chart = null; } });
  }

  // Pares del evento según el calendario de la línea: mismo país y familia en fechas cercanas (por si un evento
  // tiene fechas distintas en el calendario B2B y en el de WL). Sin evento en ese calendario, las fechas del elegido (fallback).
  function segPairs(seg, pairs) {
    if (calLob(st.lob) === seg.cal) return pairs;
    var all = pairsFor(seg.cal);
    return pairs.map(function (p) {
      var m = all.filter(function (o) {
        return o.cy.pais === p.cy.pais && o.cy.familia === p.cy.familia && Math.abs(diffDays(o.cy.inicio, p.cy.inicio)) <= GROUP_GAP;
      })[0];
      return m || { cy: p.cy, ly: p.ly, fallback: true };
    });
  }

  // Participación vs B2C (2026-11-04, Tiago): peso de la línea sobre línea + B2C en los mismos días, y su
  // cambio en pp contra el mismo día de evento del año pasado ("15.4% / +2.5 pp vs 2025"). Sin dato de este
  // año (días que no pasaron), la del año pasado en gris.
  function partOf(a, b) { return a == null || b == null || a + b <= 0 ? null : a / (a + b) * 100; }
  function partCell(c, bc, l, bl, y) {
    var pc = partOf(c, bc), pl = partOf(l, bl);
    if (pc == null) return '<td class="iet-share iet-dim">' + (pl == null ? '—' : pl.toFixed(1) + '%') + '</td>';
    var d = pl == null ? null : pc - pl;
    return '<td class="iet-share"><b>' + pc.toFixed(1) + '%</b><span class="iet-pyoy"><span class="' + pctCls(d) + '">' + fmtPp(d) + '</span> vs ' + (y - 1) +
      (pl == null ? '' : ' (' + pl.toFixed(1) + '%)') + '</span></td>';
  }

  function shareCell(v, tot) {
    return '<td class="iet-share">' + (v == null || !tot || tot <= 0 ? '—' : (v / tot * 100).toFixed(1) + '%') + '</td>';
  }

  // Performance por día de las líneas, alineadas por día de evento. El share compara cada línea contra la suma de
  // todas en ese mismo día; el Total del evento suma solo los días en que todas tienen dato, para ser comparable.
  // Líneas que muestra el detalle por día según la LoB elegida (2026-11-03: con B2B2C solo B2B2C; B2C sigue de referencia)
  var SHOW = { b2b2c: ['b2b2c'], b2b: ['min', 'api'], b2c: ['b2c'] };
  function segTablesHtml(pairs, y) {
    var segs = SEGS.map(function (s) { return { s: s, pairs: segPairs(s, pairs) }; });
    var pos = axisFor(segs.reduce(function (a, x) { return a.concat(x.pairs); }, []));
    var tot = { cy: 0, ly: 0 };
    var perPos = pos.map(function (ps) {
      var vals = segs.map(function (x) { return seriesAt(x.s.key, x.pairs, ps); });
      function sum(k) { return vals.every(function (v) { return v[k] != null; }) ? vals.reduce(function (a, v) { return a + v[k]; }, 0) : null; }
      var t = { cy: sum('cy'), ly: sum('ly') };
      if (t.cy != null) tot.cy += t.cy;
      return { vals: vals, tot: t };
    });
    // Share del total: el año pasado solo en los días que ya pasaron este año (si no, compara evento completo vs a la fecha)
    var anyCyAll = perPos.some(function (x) { return x.tot.cy != null; });
    function lyDay(t) { return t.ly != null && (t.cy != null || !anyCyAll); }
    perPos.forEach(function (x) { if (lyDay(x.tot)) tot.ly += x.tot.ly; });
    var liveSeg = status(pairs[0]).k === 'live', show = SHOW[st.lob] || [st.lob];
    var out = { html: '', noMatch: false, perDay: false, fallback: [] };
    segs.forEach(function (x, si) {
      var ps = x.pairs, single = ps.length === 1 ? ps[0] : null, key = x.s.key, withB2c = key !== 'b2c';
      if (show.indexOf(key) < 0) return;
      if (ps.some(function (p) { return !p.ly.match; })) out.noMatch = true;
      if (ps.some(function (p) { return p.fallback; })) out.fallback.push(x.s.lbl);
      var hasBud = !!buildBudget(key);
      var accC = 0, accL = 0, nC = 0, nL = 0, shC = 0, shL = 0, bdM = 0, bdAll = 0, bdMD = 0, bdAllD = 0;
      var h = '<div class="iet-seg"><div class="iet-seg-ttl">' + esc(x.s.lbl) + '</div>' +
        '<div class="iet-tbl-wrap"><table class="iet-tbl iet-days"><thead><tr><th class="l">Día</th>' +
        (single ? '<th class="l">Fecha ' + y + '</th>' : '') + '<th>' + y + '<span class="iet-pyoy">YoY / vs Budget</span></th>' +
        (single ? '<th class="l">Fecha ' + (y - 1) + '</th>' : '') + '<th>' + (y - 1) + '</th>' + (hasBud ? '<th>Budget</th>' : '') + '<th>YoY acumulado</th>' + (withB2c ? '<th>YoY B2C</th><th class="iet-share" title="' + esc(x.s.lbl) + ' / (' + esc(x.s.lbl) + ' + B2C) en el mismo día, y su cambio vs el mismo día de evento de ' + (y - 1) + '">Part. vs B2C<span class="iet-pyoy">Δ pp vs ' + (y - 1) + '</span></th>' : '') +
        '<th class="iet-share">Share ' + (y - 1) + '</th><th class="iet-share">Share ' + y + '</th></tr></thead><tbody>';
      pos.forEach(function (o, i) {
        var v = perPos[i].vals[si], t = perPos[i].tot, b = seriesAt('b2c', ps, o), bd = hasBud ? budgetAt(key, ps, o) : null, bdD = hasBud ? budgetAt(key, ps, o, true) : null;
        // YoY acumulado desde D1: promedio diario de cada año hasta ese día (con la misma duración, es el
        // YoY de los totales; si un año el evento ya terminó, no se infla por sumar días de un solo lado).
        var acc = null;
        if (v.cy != null) {
          accC += v.cy; nC++;
          if (v.ly != null) { accL += v.ly; nL++; }
          acc = nL ? pct(accC / nC, accL / nL) : null;
          if (bd != null) { bdM += bd; bdMD += bdD; }
        }
        if (bd != null && (o.o < (single ? single.cy.dias : 1e9))) { bdAll += bd; bdAllD += bdD; }
        if (t.cy != null) shC += v.cy;
        if (lyDay(t)) shL += v.ly;
        // Total: los países con evento más corto dejan de sumar; se aclara cuántos quedan ese día.
        var nP = ps.filter(function (q) { return o.o < q.cy.dias || o.o < q.ly.dias; }).length;
        var tag = !single && nP < ps.length ? ' <span class="iet-dim">· ' + nP + (nP === 1 ? ' país' : ' países') + '</span>' : '';
        var yb = pct(b.cy, b.ly);
        h += '<tr><td class="l">' + o.lbl + tag + '</td>' +
          (single ? '<td class="l iet-dim">' + fmtDay(dateAt(single.cy, o)) + '</td>' : '') +
          '<td>' + fmtMoney(v.cyD) + (v.cy != null ? subYB(v.cy, v.ly, bd) : '') + '</td>' +
          (single ? '<td class="l iet-dim">' + fmtDay(dateAt(single.ly, o)) + '</td>' : '') +
          '<td>' + fmtMoney(v.ly) + '</td>' + (hasBud ? '<td class="iet-dim">' + fmtMoney(bdD) + '</td>' : '') +
          '<td class="' + pctCls(acc) + '">' + fmtPct(acc) + '</td>' +
          (withB2c ? '<td class="' + pctCls(yb) + '">' + fmtPct(yb) + '</td>' + partCell(v.cy, b.cy, v.ly, b.ly, y) : '') +
          shareCell(lyDay(t) ? v.ly : null, t.ly) + shareCell(t.cy == null ? null : v.cy, t.cy) + '</tr>';
      });
      var ks = groupStats(key, { pairs: ps }), kb = groupStats(key, { pairs: ps }, 'b2c');
      if (ks.perDay) out.perDay = true;
      h += '<tr class="iet-total"><td class="l">' + (liveSeg ? 'Total a la fecha' : 'Total evento') + '</td>' + (single ? '<td></td>' : '') +
        '<td>' + fmtMoney(ks.cyD) + (ks.cy != null ? subYB(ks.cy, ks.ly, hasBud ? bdM : null) : '') + '</td>' +
        (single ? '<td></td>' : '') + '<td>' + fmtMoney(ks.ly) + '</td>' + (hasBud ? '<td>' + fmtMoney(ks.cy != null ? bdMD : bdAllD) + '</td>' : '') + '<td></td>' +
        (withB2c ? '<td class="' + pctCls(kb.yoy) + '">' + yoyHtml(kb) + '</td>' + partCell(ks.cy, kb.cy, ks.ly, kb.ly, y) : '') + shareCell(tot.ly ? shL : null, tot.ly) + shareCell(tot.cy ? shC : null, tot.cy) + '</tr>';
      out.html += h + '</tbody></table></div></div>';
      if (key === 'b2b2c') out.html += partnerTableHtml(ps, pos, y);
    });
    return out;
  }

  // Budget de una línea en los días de evento que ya pasaron este año (para "vs Budget" del resumen y los KPIs)
  function segBudgetToDate(key, sp, disp) {
    if (key === 'b2c' || (key !== 'b2b' && !buildBudget(key))) return null;
    var t = 0;
    axisFor(sp).forEach(function (o) { if (seriesAt(key, sp, o).cy != null) t += budgetAt(key, sp, o, disp) || 0; });
    return t;
  }

  function cssVar(n, fb) { var v = getComputedStyle(document.documentElement).getPropertyValue(n); return (v && v.trim()) || fb; }

  function drawChart(rows) {
    if (chart) { chart.destroy(); chart = null; }
    var cv = el('iet-canvas');
    if (!cv || typeof window.Chart !== 'function') return;
    var y = cyYear();
    var prim = cssVar('--primary', '#5626e9'), txt = cssVar('--text-3', '#6B6B7D'), grid = cssVar('--border', 'rgba(127,127,127,.15)');
    chart = new window.Chart(cv.getContext('2d'), {
      type: 'line',
      data: {
        labels: rows.map(function (r) { return r.ps.lbl; }),
        datasets: [
          { label: String(y), data: rows.map(function (r) { return r.cyD; }), borderColor: prim, backgroundColor: prim, borderWidth: 2.5, pointRadius: 3, tension: 0.25, spanGaps: false },
          { label: String(y - 1), data: rows.map(function (r) { return r.ly; }), borderColor: txt, backgroundColor: txt, borderWidth: 2, borderDash: [6, 4], pointRadius: 2, tension: 0.25 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          datalabels: { display: false },
          legend: { labels: { color: txt, boxWidth: 18, font: { size: 11 } } },
          tooltip: { callbacks: { label: function (c) { return c.dataset.label + ': ' + fmtMoney(c.parsed.y); },
            footer: function (items) { var r = rows[items[0].dataIndex]; var p = pct(r.cy, r.ly); return p == null ? '' : 'YoY ' + fmtPct(p); } } },
        },
        scales: {
          x: { ticks: { color: txt, font: { size: 10 } }, grid: { display: false } },
          y: { ticks: { color: txt, font: { size: 10 }, callback: function (v) { return fmtMoney(v); } }, grid: { color: grid }, beginAtZero: true },
        },
      },
    });
  }

  // ── Datos del calendario ──
  function loadEvents() {
    if (evState !== 'idle') return;
    evState = 'loading';
    google.script.run
      .withSuccessHandler(function (d) { ev = d; evState = 'ok'; seriesCache = {}; renderAll(); })
      .withFailureHandler(function (e) { evState = 'error'; evError = (e && e.message) || String(e); renderAll(); })
      .getIndustryEvents();
  }

  // ── Vista y navegación ──
  var CSS = [
    '#view-industry .iet-ctrl{display:flex;gap:12px;align-items:center;flex-wrap:wrap}',
    '#view-industry .iet-pyoy{display:block;font-size:10px;font-weight:600;opacity:.85}',
    '#view-industry .iet-partners summary{cursor:pointer}#view-industry .iet-partners .iet-tbl td,#view-industry .iet-partners .iet-tbl th{white-space:nowrap}',
    '#view-industry .iet-ctrl-lbl{font-size:11px;font-weight:700;color:var(--text-3)}',
    '.iet-card{margin-bottom:16px}',
    '.iet-empty{padding:48px 0;text-align:center;color:var(--text-3);font-size:13px}',
    '.iet-tbl-wrap{overflow-x:auto}',
    '.iet-tbl{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}',
    '.iet-tbl th{font-size:11px;font-weight:700;color:var(--text-3);text-align:right;padding:6px 10px;border-bottom:1px solid var(--border);white-space:nowrap}',
    '.iet-tbl td{padding:7px 10px;text-align:right;border-bottom:1px solid var(--border);color:var(--text-2);white-space:nowrap}',
    '.iet-tbl .l{text-align:left}',
    '#view-industry .iet-ctrl-ev{margin:-4px 0 14px;justify-content:space-between}',
    '.iet-select{font:inherit;font-size:12px;font-weight:600;color:var(--text);background:var(--elevated);border:1px solid var(--border);border-radius:8px;padding:6px 10px;max-width:100%;cursor:pointer}',
    '.iet-select:focus{outline:2px solid var(--primary);outline-offset:1px}',
    '.iet-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}',
    '.iet-kpi{background:var(--segment-bg);border-radius:10px;padding:10px 14px}',
    '.iet-kpi-lbl{font-size:11.5px;font-weight:700;color:var(--text-3)}',
    '.iet-kpi-sub{font-size:11.5px;color:var(--text-3);margin-top:2px}',
    '.iet-kpis{grid-template-columns:minmax(220px,1.4fr) repeat(auto-fit,minmax(150px,1fr))!important}',
    '.iet-kpi-big .iet-kpi-v{font-size:34px;line-height:1.1}',
    '.iet-hl{font-size:15px;line-height:1.55;color:var(--text);margin:4px 0 14px;padding:12px 16px;border-radius:10px;background:var(--segment-bg);border-left:3px solid var(--primary)}',
    '.iet-hl2{font-size:12.5px;color:var(--text-2);margin-top:4px}',
    '.iet-sum td:first-child{font-weight:700;color:var(--text)}.iet-sum{margin-bottom:6px}',
    '.iet-detail,.iet-how{margin-top:14px;border-top:1px solid var(--border);padding-top:10px}',
    '.iet-detail>summary,.iet-how>summary{cursor:pointer;font-size:12.5px;font-weight:700;color:var(--secondary)}',
    '.iet-how>summary{color:var(--text-3);font-weight:600}',
    '.iet-kpi-v{font-size:22px;font-weight:700;color:var(--text);margin-top:2px;font-variant-numeric:tabular-nums}',
    '.iet-dim{color:var(--text-3)}',
    '.iet-pos{color:var(--success)!important}',
    '.iet-neg{color:var(--danger)!important}',
    '.iet-badge{display:inline-block;font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px}',
    '.iet-b-live{background:var(--success-l);color:var(--success)}',
    '.iet-b-next{background:var(--primary-d);color:var(--secondary)}',
    '.iet-b-done{background:var(--elevated);color:var(--text-3)}',
    '.iet-foot{font-size:11px;line-height:1.5;color:var(--text-3);margin-top:8px}',
    '.iet-chart{position:relative;height:240px;margin:12px 0 14px}',
    '.iet-days td:first-child{font-weight:700;color:var(--text)}',
    '.iet-seg{margin-top:18px}',
    '.iet-seg-ttl{font-size:12px;font-weight:700;color:var(--text);margin-bottom:6px}',
    '.iet-total td{font-weight:700;color:var(--text);background:var(--segment-bg)}',
    '.iet-tbl .iet-share{border-left:1px solid var(--border)}',
    '@media (max-width:700px){.iet-chart{height:220px}}',
  ].join('\n');

  function toggleHtml(id, items, cur, fn) {
    return '<div class="tab-toggle" id="' + id + '">' + items.map(function (it) {
      return '<button class="ttab' + (it[0] === cur ? ' active' : '') + '" data-v="' + it[0] + '" data-fn="' + fn + '">' + esc(it[1]) + '</button>';
    }).join('') + '</div>';
  }

  function buildView() {
    if (el('view-industry')) return;
    var anchor = el('view-daily');
    if (!anchor) return;
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    var v = document.createElement('div');
    v.id = 'view-industry';
    v.style.display = 'none';
    v.innerHTML = '<div class="content">' +
      '<div class="section-hdr-row"><div class="section-hdr">Industry events tracker</div>' +
      '<div class="iet-ctrl"><span class="iet-ctrl-lbl">LoB</span>' + toggleHtml('iet-lob', LOBS, st.lob, 'lob') +
      '<span class="iet-ctrl-lbl">Métrica</span>' + toggleHtml('iet-metric', METRICS, st.metric, 'metric') +
      '<span class="iet-ctrl-lbl">Unidad</span>' + toggleHtml('iet-unit', UNITS, st.unit, 'unit') +
      '</div></div>' +
      '<div class="iet-ctrl iet-ctrl-ev"><span id="iet-evsel" class="iet-ctrl"></span><span class="bench-sub" id="iet-asof"></span></div>' +
      '<div id="iet-body"></div></div>';
    anchor.parentNode.insertBefore(v, anchor.nextSibling);
    v.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-fn]');
      if (b) {
        st[b.getAttribute('data-fn')] = b.getAttribute('data-v');
        b.parentNode.querySelectorAll('button').forEach(function (x) { x.classList.toggle('active', x === b); });
        if (b.getAttribute('data-fn') === 'lob') st.sel = null;
        if (b.getAttribute('data-fn') === 'unit') { try { localStorage.setItem('iet-unit', st.unit); } catch (e2) { /* sin storage */ } }
        renderAll();
      }
    });
    v.addEventListener('change', function (e) {
      var s = e.target.closest('select[data-fn]');
      if (!s) return;
      if (s.getAttribute('data-fn') === 'ev') st.sel = { g: s.value, pais: TOTAL };
      else st.sel.pais = s.value;
      renderAll();
    });

    var nav = document.querySelector('.view-nav');
    if (nav && !el('vnav-industry')) {
      var btn = document.createElement('button');
      btn.className = 'vnav-btn';
      btn.id = 'vnav-industry';
      btn.textContent = 'Industry events';
      btn.addEventListener('click', function () { window.switchMainView('industry'); });
      nav.appendChild(btn);
    }
  }

  function hook() {
    var orig = window.switchMainView;
    if (typeof orig !== 'function' || orig._iet) return;
    var wrapped = function (view) {
      var v = el('view-industry'), b = el('vnav-industry');
      if (view !== 'industry') {
        active = false;
        if (v) v.style.display = 'none';
        if (b) b.classList.remove('active');
        return orig.apply(this, arguments);
      }
      orig.call(this, 'daily');   // deja el estado del Daily coherente; después se oculta
      active = true;
      el('view-daily').style.display = 'none';
      document.querySelectorAll('.view-nav .vnav-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
      var lt = el('daily-lob-toggle'); if (lt) lt.style.display = 'none';
      // Organic queda visible (vive en "+ Filtros" y también aplica acá). Antes se ocultaba y nadie lo volvía a mostrar.
      var org = el('org-wrap'); if (org) org.style.display = '';
      var t = el('topbar-title'); if (t) t.textContent = 'Industry events tracker';
      if (v) v.style.display = '';
      loadEvents();
      renderAll();
    };
    wrapped._iet = true;
    window.switchMainView = wrapped;
    // Tema y FVM ex COI BR: redibujar si la solapa está abierta.
    // Organic: setDailyOrganic al tocar el switch; _syncOrganicUI_ cuando llega la tabla de TC (o falla y vuelve a NO).
    ['toggleTheme', 'setExCoiBr', 'setDailyOrganic', '_syncOrganicUI_'].forEach(function (fn) {
      var o = window[fn];
      if (typeof o !== 'function') return;
      window[fn] = function () { var r = o.apply(this, arguments); fxMemo = {}; if (active) { seriesCache = {}; renderAll(); } return r; };
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    buildView();
    hook();
    try {
      if (new URLSearchParams(window.location.search).get('view') === 'industry') window.switchMainView('industry');
    } catch (e) { /* sin URLSearchParams */ }
  });
})();

/* Solapa "Real Time" (2026-12-04): el dashboard de Metabase "Search & Booking Highlights" con el formato del Daily (barra de filtros,
 * KPIs, gráficos de métricas y tablas "sábana" de 3 columnas con los mismos componentes: fbar/fchip, kpi-row, mc-card, tables-row/bk-table).
 *  - Hoy (target) vs el promedio de los mismos días de la semana de las 4 semanas anteriores (baseline, criterio Past): una barra por HORA (24).
 *  - Métricas: Bookings, Búsquedas, GB (ventas confirmadas) y Conversión (bookings / búsquedas). NR y FVM no están en el Datalake casi en tiempo real.
 *  - Datos: GET <base>/realtime/data (server/realtime-data.js, Trino directo). Se refresca cada minuto. Horas en la zona elegida (GMT-3 / -5 / -6).
 */
(function () {
  'use strict';
  // Visible para todos los que abren el Daily (desde 2026-12-15; antes solo el equipo B2B, data-equipo="1").
  var PAISES = [['BR', 'Brasil'], ['MX', 'México'], ['AR', 'Argentina'], ['CO', 'Colombia'], ['CL', 'Chile'], ['PE', 'Perú'], ['OT', 'Otros']];
  var PRODS = [['flights', 'Flights'], ['hotels', 'Hotels'], ['combinedproducts', 'Packs'], ['activities', 'Activities'], ['transfers', 'Transfers'], ['insurance', 'Insurance'], ['cart', 'Cart'], ['other', 'Otros']];
  var SEGS = [['b2b2c', 'B2B2C'], ['min', 'B2B MIN · Agencias'], ['api', 'B2B API'], ['b2c', 'B2C'], ['otro', 'Sin clasificar']];
  var LOBS = [['b2b2c', 'B2B2C'], ['b2b', 'B2B'], ['api', 'API'], ['html', 'HTML']];
  var LOB_SEGS = { b2b2c: ['b2b2c'], b2b: ['min', 'api'], api: ['api'], html: ['min'] };
  var LOB_NAME = { b2b2c: 'B2B2C', b2b: 'B2B', api: 'B2B API', html: 'B2B HTML' };
  // Los objetivos de B2B traen parent_channel: API = MAY, Agencias afiliadas = HTML (MIN).
  var LOB_CHAN = { api: 'API', html: 'Agencias afiliadas' };
  function chanOk(r) { return !LOB_CHAN[S.lob] || r.parent_channel === LOB_CHAN[S.lob]; }
  // Partner elegido (solo B2B2C): las filas de objetivos traen partner (nombres del Daily, con PARTNER_ALIAS_); se compara sin mayúsculas ni espacios.
  function pnorm(x) { var al = window.PARTNER_ALIAS_ || {}, t = String(x || '').trim(); return (al[t] || t).toLowerCase().replace(/\s+/g, ''); }
  function partOk(r) { return !S.canal || pnorm(r.partner) === pnorm(S.canal); }
  var B2B_LINES = [['min', 'MIN · Agencias'], ['api', 'API']];
  var S = { data: null, state: 'idle', error: '', pais: '', prod: '', canal: '', lob: 'b2b2c', tgt: 'budget', off: -3, day: '', cmp: { g: 'yoy', b: 'yoy', s: 'yoy', c: 'yoy' } };
  // Zona horaria de los datos: cada una tiene su propio "día" (medianoche local). Por defecto, la de la computadora si es una de estas.
  var ZONAS = [[-3, 'GMT-3 · Argentina, Brasil, Chile'], [-5, 'GMT-5 · Perú'], [-6, 'GMT-6 · México']];
  (function () { var o = -new Date().getTimezoneOffset() / 60; if (o === -5 || o === -6) S.off = o; })();
  // Target del GB (como los botones Budget / RR / Last RR / FC del Daily): el monto del día se reparte por hora con la estacionalidad del baseline L4W
  var TGTS = [['budget', 'BDG'], ['runrate', 'RR'], ['lastrunrate', 'Last RR'], ['forecast', 'FC'], ['b2cl4w', 'B2C L4W']];
  var TGT_LBL = { budget: 'Budget', runrate: 'Run Rate', lastrunrate: 'Last Run Rate', forecast: 'Forecast', b2cl4w: 'B2C L4W' };
  // Nombres de país / producto de los datos de objetivos del Daily
  var DPAIS = { BR: 'Brasil', MX: 'Mexico', AR: 'Argentina', CO: 'Colombia', CL: 'Chile', PE: 'Peru' };
  var DPROD = { flights: 'Flights', hotels: 'Hotels', combinedproducts: 'Packages General', cart: 'Packages General', activities: 'Dest. Serv.', transfers: 'Dest. Serv.', insurance: 'Insurance' };
  // Tablas con los grupos del Daily: B2B2C región > país > partner; B2B país > producto (Hotel / Air / Packages / ONA, Rest of Hispa, Globales)
  var REG_OF = { BR: 'BR', MX: 'NAM', AR: 'SAH', CO: 'SAH', CL: 'SAH', PE: 'SAH', OT: 'SAH' };
  var REG_ORDER = ['BR', 'SAH', 'NAM'];
  var REG_LBL = { BR: 'Brasil', SAH: 'Sudamérica Hispana', NAM: 'Norteamérica' };
  var REG_SHORT = { BR: 'BRA', SAH: 'SAH', NAM: 'NAM' };
  var REG_TAG = { BR: 'rtag-bra', SAH: 'rtag-sah', NAM: 'rtag-nam' };
  var B2B_BUCKET = { hotels: 'Hotel', flights: 'Air', combinedproducts: 'Packages', cart: 'Packages' };
  var B2B_PAIS_G = { BR: 'Brasil', MX: 'Mexico', AR: 'Argentina', CO: 'Colombia', CL: 'Chile', PE: 'Rest of Hispa', OT: 'Globales' };
  var active = false, timer = null, charts = {};

  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function base() { var m = window.location.pathname.match(/^(.*?)\/daily(?:\/|$)/); return m ? m[1] : ''; }
  function nowHr() { return S.data && S.data.past ? 99 : new Date(Date.now() + S.off * 3600e3).getUTCHours(); }   // día cerrado: sin hora en curso
  function nf(v) { return v == null ? '—' : Math.round(v).toLocaleString('en-US'); }
  function usd(v) { return typeof window.fmtShort === 'function' ? window.fmtShort(v) : '$' + nf(v); }
  function pctOf(a, b) { return b ? (a / b - 1) * 100 : null; }
  function pctTxt(p) { return p == null || !isFinite(p) ? '—' : (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toFixed(1) + '%'; }
  function col(p) { return p == null || !isFinite(p) ? 'var(--text-3)' : p >= 0 ? 'var(--success)' : 'var(--danger)'; }
  function cssVar(n, fb) { var v = getComputedStyle(document.documentElement).getPropertyValue(n); return (v && v.trim()) || fb; }

  // force = botón "Actualizar": el servidor vuelve a consultar "hoy" al Datalake (el resto está cacheado); sin force devuelve lo último que tenga
  function load(force) {
    if (S.busy) return;
    S.busy = true;
    if (!S.data) S.state = 'loading';
    if (force) render();
    fetch(base() + '/realtime/data?off=' + S.off + (S.day ? '&day=' + S.day : '') + (force ? '&refresh=1' : ''), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); })
      .then(function (d) { if (S.day && !d.past) S.day = ''; if (d.off !== S.off || (d.past ? d.day : '') !== S.day) { S.busy = false; load(); return; } S.data = d; S.state = 'ok'; S.error = ''; S.busy = false; render(); })
      .catch(function (e) { S.state = S.data ? 'ok' : 'error'; S.error = e.message || String(e); S.busy = false; render(); });
  }

  // Filas [m, k, hr, cut, country, product, channel, n, seg] (m: b bookings, s búsquedas, g GB) del filtro actual
  function inLob(r) { return LOB_SEGS[S.lob].indexOf(r[8]) >= 0; }
  // Canal = partner homologado (diccionario de la cartera de ComDev, como el Daily). Solo B2B2C; en B2B / API / HTML no hay filtro de canal.
  function canalName(r) { var P = (S.data && S.data.partners) || {}; return P[r[6]] || ''; }
  // yoy = true: hoy (k = 0) y el año anterior (k = 5); si no, hoy y las 4 semanas anteriores (k = 1..4).
  function rows(skip, yoy) {
    return S.data.rows.filter(function (r) {
      return (yoy ? r[1] === 0 || r[1] === 5 : r[1] !== 5) && inLob(r) && (skip === 'pais' || !S.pais || r[4] === S.pais) && (skip === 'prod' || !S.prod || r[5] === S.prod) && (skip === 'canal' || !S.canal || canalName(r) === S.canal);
    });
  }
  // B2C es la vara (como en el Benchmark): mismos país y producto, sin el filtro de canal (los canales son de la LoB elegida)
  function refRows() {
    return S.data.rows.filter(function (r) { return r[1] !== 5 && r[8] === 'b2c' && (!S.pais || r[4] === S.pais) && (!S.prod || r[5] === S.prod); });
  }
  function hourly(rs) {
    var o = { b: {}, s: {}, g: {} };
    rs.forEach(function (r) { if (r[2] < 0) return; var a = o[r[0]][r[1]] || (o[r[0]][r[1]] = new Array(24).fill(0)); a[r[2]] += r[7]; });
    return o;
  }
  function avgHist(h, m, hr) { var t = 0; for (var k = 1; k <= 4; k++) t += (h[m][k] || [])[hr] || 0; return t / 4; }
  function series(h) {
    var cur = nowHr(), out = { b: { tgt: [], base: [] }, s: { tgt: [], base: [] }, g: { tgt: [], base: [] }, c: { tgt: [], base: [] } };
    for (var hr = 0; hr < 24; hr++) {
      ['b', 's', 'g'].forEach(function (m) {
        out[m].tgt.push(hr <= cur ? ((h[m][0] || [])[hr] || 0) : null);
        out[m].base.push(avgHist(h, m, hr));
      });
      // Conversión: tasa de cada hora; el baseline promedia la tasa de cada una de las 4 semanas (como el dashboard)
      out.c.tgt.push(hr <= cur && (h.s[0] || [])[hr] ? ((h.b[0] || [])[hr] || 0) / h.s[0][hr] : null);
      var sum = 0, n = 0;
      for (var k = 1; k <= 4; k++) { var s = (h.s[k] || [])[hr]; if (s) { sum += ((h.b[k] || [])[hr] || 0) / s; n++; } }
      out.c.base.push(n ? sum / n : null);
    }
    return out;
  }
  // Acumulado a la fecha (flag cut del servidor): hoy vs promedio de las 4 semanas hasta el mismo hora:minuto
  // Participación vs B2C = LoB / (LoB + B2C), como en el Industry events
  function part(a, b) { return a + b ? 'part. vs B2C ' + (a / (a + b) * 100).toFixed(1) + '%' : 'part. vs B2C —'; }
  function totals(rs, yoy) {
    var t = { b: [0, 0], s: [0, 0], g: [0, 0] };
    rs.forEach(function (r) { if (r[3]) t[r[0]][r[1] === 0 ? 0 : 1] += r[1] === 0 || yoy ? r[7] : r[7] / 4; });
    return t;
  }
  // Serie horaria del año anterior (mismo día de la semana): sin promedio, es un solo día. has = hay datos de ese día.
  function seriesYoy(h) {
    var out = { b: { base: [] }, s: { base: [] }, g: { base: [] }, c: { base: [] } }, has = false;
    for (var hr = 0; hr < 24; hr++) {
      ['b', 's', 'g'].forEach(function (m) { var v = (h[m][5] || [])[hr] || 0; if (v) has = true; out[m].base.push(v); });
      var s = (h.s[5] || [])[hr]; out.c.base.push(s ? ((h.b[5] || [])[hr] || 0) / s : null);
    }
    if (!has) ['b', 's', 'g', 'c'].forEach(function (m) { out[m].base = out[m].base.map(function () { return null; }); });
    out.has = has;
    return out;
  }

  // Objetivo del día del GB para la LoB y los filtros (país, producto): suma de las filas del día de los datos que ya cargó el Daily
  // (B2B2C: _rawB2BC[budget|runrate|lastrunrate|forecast]; B2B: _rawB2B.b2b_<...>_gd). Con partner elegido se filtra por el partner de cada fila del objetivo.
  function goalSrc() {
    return S.lob === 'b2b2c' ? (window._rawB2BC && window._rawB2BC[S.tgt]) : (window._rawB2B && window._rawB2B['b2b_' + S.tgt + '_gd']);
  }
  function goalDay() {
    var src = goalSrc();
    if (!src || !S.data || !S.data.day) return null;
    var six = ['Brasil', 'Mexico', 'Argentina', 'Colombia', 'Chile', 'Peru'], known = ['Flights', 'Hotels', 'Packages General', 'Dest. Serv.', 'Insurance'];
    var t = 0, n = 0;
    src.forEach(function (r) {
      if (r.fecha !== S.data.day || !chanOk(r) || !partOk(r)) return;
      if (S.pais && (S.pais === 'OT' ? six.indexOf(r.pais) >= 0 : r.pais !== DPAIS[S.pais])) return;
      if (S.prod && (S.prod === 'other' ? known.indexOf(r.producto) >= 0 : DPROD[S.prod] !== r.producto)) return;
      t += r.gross_bookings || 0; n++;
    });
    return n ? t : null;
  }
  // Target del GB por país (código) para el día que se mira: mismo origen y filtros que goalDay, abierto por país. null = sin target.
  function goalByPais() {
    var src = goalSrc();
    if (!src || !S.data || !S.data.day || S.tgt === 'b2cl4w') return null;
    var six = ['Brasil', 'Mexico', 'Argentina', 'Colombia', 'Chile', 'Peru'], known = ['Flights', 'Hotels', 'Packages General', 'Dest. Serv.', 'Insurance'], out = {}, n = 0;
    var inv = {}; Object.keys(DPAIS).forEach(function (k) { inv[DPAIS[k]] = k; });
    src.forEach(function (r) {
      if (r.fecha !== S.data.day || !chanOk(r) || !partOk(r)) return;
      if (S.prod && (S.prod === 'other' ? known.indexOf(r.producto) >= 0 : DPROD[S.prod] !== r.producto)) return;
      var code = six.indexOf(r.pais) >= 0 ? inv[r.pais] : 'OT';
      out[code] = (out[code] || 0) + (r.gross_bookings || 0); n++;
    });
    return n ? out : null;
  }
  // Corte "a la fecha" en la hora de cada país (zonas reales, con horario de verano). El servidor corta en la zona elegida.
  var TZS = [['Argentina', 'America/Argentina/Buenos_Aires'], ['Brasil', 'America/Sao_Paulo'], ['Chile', 'America/Santiago'], ['Perú', 'America/Lima'], ['México', 'America/Mexico_City']];
  function tzStrip() {
    var d = S.data, m = String(d.cutAt || '').split(':'), p = String(d.day || '').split('-');
    if (m.length < 2 || p.length < 3) return '';
    var inst = d.past ? new Date(Date.now()) : new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], +m[0] - S.off, +m[1]));
    var cells = TZS.map(function (z) {
      var t = new Intl.DateTimeFormat('es-AR', { timeZone: z[1], hour: '2-digit', minute: '2-digit', hour12: false }).format(inst);
      var off = new Intl.DateTimeFormat('en-US', { timeZone: z[1], timeZoneName: 'shortOffset' }).formatToParts(inst).filter(function (x) { return x.type === 'timeZoneName'; })[0];
      return '<span style="margin-right:14px"><b>' + z[0] + '</b> ' + t + ' <span style="color:var(--text-3)">(' + esc(off ? off.value : '') + ')</span></span>';
    }).join('');
    return '<div class="bench-sub" style="margin:10px 0 0;padding:8px 12px;border-radius:8px;background:var(--elevated)"><b>Horario</b> · ' + (d.past ? 'día completo ' + esc(d.day) + ' (cerrado). Hoy en cada país: ' : 'corte hoy: ') + cells +
      '<div style="margin-top:3px;color:var(--text-3)">Las 24 barras, el corte y el "hoy" están en la zona elegida (' + esc(d.tz) + '): el día empieza a la medianoche de esa zona, y el baseline son los mismos días de la semana de las 4 semanas anteriores en la misma zona.</div></div>';
  }
  // Zona horaria: recuadro flotante (no ocupa lugar en la pantalla): elección de zona + corte en cada país + explicación
  function hideTz() { var o = el('rt-tz'); if (o) o.remove(); }
  function changeZone(n) { S.off = n; S.data = null; S.state = 'loading'; S.goalTries = 0; render(); load(); }
  function showTz() {
    if (!S.data) return;   // cargando: el recuadro que ya está abierto se queda
    hideTz();
    var btn = document.querySelector('#rt-fbar button[data-act="tz"]'); if (!btn) return;
    var pop = document.createElement('div'); pop.id = 'rt-tz';
    pop.style.cssText = 'position:fixed;z-index:9998;width:min(640px,calc(100vw - 24px));max-height:calc(100vh - 80px);overflow:auto;padding:12px 14px;border-radius:10px;background:var(--surface);color:var(--text);border:1px solid var(--border);box-shadow:0 8px 28px rgba(0,0,0,.22)';
    pop.innerHTML = '<div class="lob-toggle">' + ZONAS.map(function (z) { return '<button class="lob-btn' + (z[0] === S.off ? ' active' : '') + '" data-off="' + z[0] + '">' + esc(z[1]) + '</button>'; }).join('') + '</div>' + tzStrip();
    pop.addEventListener('click', function (e) { var zb = e.target.closest('button[data-off]'); if (zb) changeZone(+zb.getAttribute('data-off')); });
    document.body.appendChild(pop);
    var r = btn.getBoundingClientRect(), w = pop.offsetWidth;
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    pop.style.top = (r.bottom + 6) + 'px';
  }
  // Botones "i": las definiciones y notas metodológicas van en un popover, no escritas en la pantalla
  var INFO = {
    gen: 'Hoy vs baseline: promedio de los mismos días de la semana de las 4 semanas anteriores. Bookings, Búsquedas y Conversión no tienen target: se miden contra el baseline. NR y FVM no están disponibles casi en tiempo real. LoB según el canal (B2B2C; B2B = MIN, Agencias afiliadas y API; B2C), con la tabla de reconocimiento. B2C es la referencia: su variación contra su propio baseline; respeta país y producto, no el canal. La hora en curso viene parcial (barra más clara).',
    upd: function () {
      var d = S.data || {};
      if (d.past) return 'Día cerrado (' + d.day + '): se muestra el día completo, sin actualización.';
      return 'Se actualiza solo cada minuto con el último dato disponible del Datalake (el botón Actualizar fuerza la consulta). Las barras por hora incluyen la hora en curso, parcial (barra más clara). Los KPIs y las tablas comparan hoy contra el baseline hasta el último corte de 10 minutos cerrado: ahora ' + (d.cutAt || '—') + ' (' + (d.tz || '') + '), o sea, entran los datos hasta ese minuto y los posteriores se suman en el próximo corte.';
    },
    b: 'Bookings = intentos de compra (thanks, checkout-recovery y checkout-cancel con transactionheader), contados una vez por transaction_id. No es el estado final de la reserva.',
    s: 'Búsquedas = flow search de USER_TRACKING. Las de B2B API casi no pasan por el sitio.',
    g: 'GB = gb_usd de las ventas confirmadas (pln_sales_fact_nrt_sales) por hora de reserva; no es lo mismo que los intentos de Bookings. Target: el objetivo del día (Budget, Run Rate, Last Run Rate o Forecast, de los datos que carga el Daily) repartido por hora con la estacionalidad del baseline L4W (GB de los mismos días de la semana de las 4 semanas anteriores); a la fecha = la parte del día que el baseline ya llevaba al mismo corte.',
    c: 'Conversión = Bookings / Búsquedas. El baseline promedia la tasa de cada una de las 4 semanas.'
  };
  function info(k) { return '<button type="button" class="rt-i" data-info="' + k + '" aria-label="Más información">i</button>'; }
  function hideInfo() { var o = document.getElementById('rt-pop'); if (o) o.remove(); }
  function showInfo(btn) {
    var o = document.getElementById('rt-pop'), same = o && o._for === btn.getAttribute('data-info') + (btn.id || '');
    hideInfo(); if (same) return;
    var pop = document.createElement('div'); pop.id = 'rt-pop'; pop._for = btn.getAttribute('data-info') + (btn.id || '');
    var tx = INFO[btn.getAttribute('data-info')]; pop.textContent = (typeof tx === 'function' ? tx() : tx) || '';
    pop.style.cssText = 'position:fixed;z-index:9999;max-width:340px;padding:10px 12px;border-radius:8px;font-size:11.5px;line-height:1.5;background:var(--surface);color:var(--text);border:1px solid var(--border);box-shadow:0 6px 24px rgba(0,0,0,.18);text-transform:none;font-weight:400;letter-spacing:0';
    document.body.appendChild(pop);
    var r = btn.getBoundingClientRect(), w = pop.offsetWidth;
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    pop.style.top = (r.bottom + 6) + 'px';
  }
  function dayFrac() { var m = String((S.data && S.data.cutAt) || '00:00').split(':'); return (+m[0] * 60 + +m[1]) / 1440; }

  // Los gráficos usan el renderChart del propio Daily B2B2C (mismas barras Actual / Budget una al lado de la otra, línea de comparación,
  // línea punteada de B2C en eje derecho, etiquetas sobre las barras, mismos colores): una "fecha" por hora. act / base / bud: arrays de 24.
  function hKey(h) { return 'hora-' + ('0' + h).slice(-2) + ':00'; }   // renderChart rotula con date.substring(5) => "HH:00"
  // cum: fila "YoY acum." debajo de cada hora (el _flYoyPlugin_ del Daily): acumulado del día hasta esa hora vs el mismo día de la semana del año anterior.
  function drawChart(id, act, base, bud, b2c, pct, color, cum) {
    if (typeof window.renderChart !== 'function') return;
    var k = pct ? 100 : 1, cur = nowHr();
    var daily = [];
    for (var h = 0; h < 24; h++) daily.push({ date: hKey(h), v: act[h] == null ? null : act[h] * k, ly: base[h] == null ? null : base[h] * k, bud: bud ? bud[h] * k : 0 });
    var b2cArr = b2c ? b2c.map(function (v, h) { return { date: hKey(h), v: v == null ? null : v * k }; }) : null;
    var ch = window.renderChart(id, id, daily, hKey(cur < 24 ? cur : 23), color, 'daily', charts, { pctMode: !!pct, b2c: b2cArr });
    if (ch && cum) { ch._flYoy = cum; ch._flYoyPp = !!pct; ch._flYoyStagger = false; ch._flYoyTitle = 'YoY ac.'; ch.options.layout.padding.bottom = 14; ch.options.layout.padding.left = 22; /* lugar para el rótulo con ejes angostos */ ch.update('none'); }
  }

  // ── Componentes del Daily ──
  function kpiCard(lbl, val, delta, sub, accent, refLine, vsLbl) {
    return '<div class="kpi-card ' + accent + '" style="opacity:1"><div class="kpi-lbl">' + lbl + '</div><div class="kpi-val">' + val + '</div>' +
      '<div class="kpi-delta" style="color:' + col(delta) + '">' + pctTxt(delta) + ' ' + (vsLbl || 'vs baseline') + '</div><div class="kpi-ly">' + sub + '</div>' + (refLine || '') + '</div>';
  }
  // B2C de referencia: su variación y la brecha en pp de la LoB contra B2C
  function refKpi(d, dRef, pre) {
    var gap = d != null && dRef != null ? d - dRef : null;
    return '<div class="kpi-ly" style="margin-top:5px">' + (pre || '') + 'B2C <span style="color:' + col(dRef) + '">' + pctTxt(dRef) + '</span> · brecha <span style="color:' + col(gap) + '">' + (gap == null ? '—' : (gap > 0 ? '+' : gap < 0 ? '−' : '') + Math.abs(gap).toFixed(1) + ' pp') + '</span></div>';
  }
  // Solo lo que muestra el gráfico: Actuals + (con target elegido: el target y la variación contra él; si no: el baseline y su variación).
  function mcCard(id, title, today, delta, baseTxt, dRef, tg, leg, extra, baseLbl) {   // leg: [[color, texto], ...]
    return '<div class="mc-card"><div class="mc-hdr"><span class="mc-title" style="color:var(--secondary)">' + title + '</span><div class="mc-kpis">' +
      '<div class="mc-kpi"><span class="mc-kpi-lbl">Actuals</span><span class="mc-kpi-val">' + today + '</span></div>' +
      (tg
        ? '<div class="mc-kpi"><span class="mc-kpi-lbl">' + esc(tg.lbl) + '</span><span class="mc-kpi-val">' + tg.txt + '</span></div>' + (tg.noDelta ? '' : '<div class="mc-kpi"><span class="mc-kpi-lbl">Var. vs ' + esc(tg.short) + '</span><span class="mc-kpi-delta" style="color:' + col(tg.delta) + '">' + pctTxt(tg.delta) + '</span></div>')
        : '<div class="mc-kpi"><span class="mc-kpi-lbl">' + esc(baseLbl || 'Baseline') + '</span><span class="mc-kpi-val">' + baseTxt + '</span></div>' +
          '<div class="mc-kpi"><span class="mc-kpi-lbl">Var.</span><span class="mc-kpi-delta" style="color:' + col(delta) + '">' + pctTxt(delta) + '</span></div>') + '</div>' +
      '<div class="mc-leg">' + leg.map(function (l) { return '<span><span class="leg-dot" style="background:' + l[0] + '"></span>' + esc(l[1]) + '</span>'; }).join('') + '</div>' + (extra || '') + '</div>' +
      '<canvas id="' + id + '" height="60"></canvas></div>';
  }
  var slug = function (x) { return typeof window.bkSlug_ === 'function' ? window.bkSlug_(x) : String(x).replace(/[^A-Za-z0-9_-]/g, '_'); };
  // Tabla de una métrica con los grupos del Daily (colapsables, como las del Daily: el estado abierto/cerrado es compartido por las tres).
  // Hoy a la fecha vs baseline al mismo minuto. B2B2C: región > país > partner (diccionario de partners de la cartera de ComDev);
  // B2B: país > producto.
  function sheet(title, m, isUsd) {
    var yoy = S.cmp[m] === 'yoy', conv = m === 'c', f = conv ? function (x) { return (x * 100).toFixed(2) + '%'; } : isUsd ? usd : nf, P = S.data.partners || {}, b2c = S.lob === 'b2b2c';
    var root = { v: [0, 0, 0, 0, 0], kids: {} }, tot = [0, 0, 0, 0, 0];   // conversión: [bookings hoy, bookings L4W, búsquedas hoy, búsquedas L4W]
    var gp = m === 'g' ? goalByPais() : null, frac = S.gFrac != null ? S.gFrac : dayFrac();   // GB con target elegido: la 2ª columna es el target al corte, no el baseline
    function add(o, key, i, val) { var a = o[key] || (o[key] = { v: [0, 0, 0, 0, 0], kids: {} }); a.v[i] += val; return a; }
    // GB con target: además del target, el YoY a la fecha (k = 5) en v[4], para la columna "Var. YoY"
    var src = gp ? rows(null, yoy).concat(yoy ? [] : rows(null, true).filter(function (r) { return r[1] === 5; })) : rows(null, yoy);
    src.forEach(function (r) {
      if (!r[3] || (conv ? r[0] !== 'b' && r[0] !== 's' : r[0] !== m)) return;
      var i = (r[1] === 0 ? 0 : 1) + (conv && r[0] === 's' ? 2 : 0), val = i % 2 === 0 || yoy ? r[7] : r[7] / 4;
      if (gp) { if (r[1] === 5) { i = 4; val = r[7]; } else if (i === 1) return; }
      tot[i] += val;
      if (b2c) {
        var rg = add(root.kids, REG_OF[r[4]] || 'SAH', i, val), c = add(rg.kids, r[4], i, val);
        add(c.kids, P[r[6]] || r[6] || 'Sin canal', i, val);
      } else {
        var pg = add(root.kids, B2B_PAIS_G[r[4]] || r[4], i, val);
        add(pg.kids, B2B_BUCKET[r[5]] || 'ONA', i, val);
      }
    });
    if (gp) {
      var gv = function (code) { return gp[code] != null ? gp[code] * frac : null; }, sum = function (a, b) { return a == null ? b : b == null ? a : a + b; };
      tot[1] = null;
      if (b2c) {
        Object.keys(root.kids).forEach(function (rk) {
          var rg = root.kids[rk]; rg.v[1] = null;
          Object.keys(rg.kids).forEach(function (cc) {
            var c = rg.kids[cc]; c.v[1] = gv(cc); rg.v[1] = sum(rg.v[1], c.v[1]);
            Object.keys(c.kids).forEach(function (pn) { c.kids[pn].v[1] = null; });
          });
          tot[1] = sum(tot[1], rg.v[1]);
        });
      } else {
        Object.keys(root.kids).forEach(function (pn) {
          var pg = root.kids[pn]; pg.v[1] = null;
          Object.keys(B2B_PAIS_G).forEach(function (code) { if (B2B_PAIS_G[code] === pn) pg.v[1] = sum(pg.v[1], gv(code)); });
          Object.keys(pg.kids).forEach(function (k) { pg.kids[k].v[1] = null; });
          tot[1] = sum(tot[1], pg.v[1]);
        });
      }
      root.v = tot;
    }
    var sorted = function (o) { return Object.keys(o).sort(function (a, c) { return o[c].v[0] - o[a].v[0]; }); };
    var paisName = function (code) { var x = PAISES.filter(function (p) { return p[0] === code; })[0]; return x ? x[1] : code; };
    function tr(name, v, cls, nameCls, padLeft, attrs, toggle, tag) {
      if (conv) v = [v[2] ? v[0] / v[2] : null, v[3] ? v[1] / v[3] : null];
      if (conv && v[0] == null) v = [0, v[1]];
      var has = v[1] != null, d = has ? v[0] - v[1] : null, p = has ? pctOf(v[0], v[1]) : null, dTxt = conv ? (d > 0 ? '+' : d < 0 ? '−' : '') + (Math.abs(d) * 100).toFixed(2) + ' pp' : (d > 0 ? '+' : d < 0 ? '−' : '') + f(Math.abs(d));
      return '<tr class="' + cls + '"' + (attrs || '') + '><td><div class="bar-wrap"' + (padLeft ? ' style="padding-left:' + padLeft + 'px"' : '') + '>' + (toggle || '') + (tag || '') + '<div class="bk-name ' + nameCls + '" title="' + esc(name) + '">' + esc(name) + '</div></div></td>' +
        '<td class="bk-val">' + f(v[0]) + '</td><td class="bk-val" style="color:var(--text-3)">' + (has ? f(v[1]) : '—') + '</td>' +
        '<td class="bk-yoy"><span style="color:' + col(d) + '">' + (!has ? '—' : dTxt) + '</span></td><td class="bk-yoy"><span style="color:' + col(p) + '">' + pctTxt(p) + '</span></td>' + (gp ? '<td class="bk-yoy"><span style="color:' + col(pctOf(v[0], v[4])) + '">' + pctTxt(pctOf(v[0], v[4])) + '</span></td>' : '') + '</tr>';
    }
    var tg = function (id, has) { return has ? '<button class="bk-toggle" data-tg="' + id + '" onclick="toggleBkGroup(this,\'' + id + '\')">▸</button>' : '<span class="bk-toggle"></span>'; };
    var h = tr('Total ' + LOB_NAME[S.lob], tot, 'bk-row-total', 'bk-group');
    if (b2c) {
      REG_ORDER.forEach(function (rk) {
        var rg = root.kids[rk]; if (!rg) return;
        var rid = 'rtg-' + rk;
        h += tr(REG_LBL[rk], rg.v, 'bk-row-group bk-row-region', 'bk-group', 0, '', tg(rid, true), '<span class="rtag ' + REG_TAG[rk] + '" style="margin-right:5px">' + REG_SHORT[rk] + '</span>');
        sorted(rg.kids).forEach(function (cc) {
          var c = rg.kids[cc], cid = rid + '-c-' + slug(cc), ps = sorted(c.kids);
          h += tr(paisName(cc), c.v, 'bk-row-group', 'bk-group', 10, ' data-grp="' + rid + '"', tg(cid, ps.length > 0));
          var rest = [0, 0, 0, 0, 0];
          ps.forEach(function (pn, ix) {
            if (ix < 10) h += tr(pn, c.kids[pn].v, 'bk-row-child', 'bk-child', 24, ' data-grp="' + cid + '"');
            else { for (var q = 0; q < 5; q++) rest[q] += c.kids[pn].v[q]; }
          });
          if (ps.length > 10) h += tr('Otros (' + (ps.length - 10) + ')', rest, 'bk-row-child', 'bk-child', 24, ' data-grp="' + cid + '"');
        });
      });
    } else {
      sorted(root.kids).forEach(function (pn) {
        var pg = root.kids[pn], gid = 'rtb_' + slug(pn), ks = sorted(pg.kids);
        h += tr(pn, pg.v, 'bk-row-group', 'bk-group', 0, '', tg(gid, ks.length > 0));
        ks.forEach(function (k) { h += tr(k, pg.kids[k].v, 'bk-row-child', 'bk-child', 24, ' data-grp="' + gid + '"'); });
      });
    }
    return '<div class="tcard"><div class="card-hdr"><span class="card-ttl">' + title + '</span></div>' +
      '<table class="bk-table"><thead><tr><th>' + (b2c ? 'Región / País / Partner' : 'País / Producto') + '</th><th style="text-align:right">Actuals</th><th style="text-align:right">' + (gp ? esc(TGT_LBL[S.tgt]) : yoy ? 'YoY' : 'L4W') + '</th><th style="text-align:right">Delta</th><th style="text-align:right">Var.</th>' + (gp ? '<th style="text-align:right">Var. YoY</th>' : '') + '</tr></thead><tbody id="rt-tbl-' + m + '" data-rt-tb="1">' + h + '</tbody></table></div>';
  }
  // Total de una métrica de un conjunto de filas: [hoy a la fecha, baseline al mismo minuto]
  function agg(rs, m) {
    var c = 0, a = 0;
    rs.forEach(function (r) { if (r[0] !== m || !r[3]) return; if (r[1] === 0) c += r[7]; else a += r[7] / 4; });
    return [c, a];
  }
  function chip(icon, key, list, all) {
    return '<div class="fchip"><svg class="fchip-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">' + icon + '</svg><select data-rt="' + key + '"><option value="">' + all + '</option>' +
      list.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === S[key] ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></div>';
  }
  var IC_PAIS = '<circle cx="12" cy="12" r="10"></circle><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>';
  var IC_PROD = '<rect x="2" y="3" width="20" height="14" rx="2"></rect><path d="M8 21h8M12 17v4"></path>';
  var IC_CANAL = '<path d="M4 6h16M4 12h16M4 18h10"></path>';

  function render() {
    if (!active) return;
    var body = el('rt-body'); if (!body) return;
    if (S.state === 'error') { body.innerHTML = '<div class="content"><div class="bench-sub" style="padding:48px 0;text-align:center">No se pudo leer el Datalake: ' + esc(S.error) + '</div></div>'; return; }
    if (!S.data) { body.innerHTML = '<div class="content"><div class="bench-sub" style="padding:48px 0;text-align:center">Consultando el Datalake…</div></div>'; return; }
    var canales = {}; if (S.lob === 'b2b2c') S.data.rows.forEach(function (r) { var n = canalName(r); if (n && inLob(r)) canales[n] = 1; });
    var canalList = Object.keys(canales).sort().map(function (c) { return [c, c]; });
    var lobCtl = '<div class="lob-toggle">' + LOBS.map(function (l) { return '<button class="lob-btn' + (l[0] === S.lob ? ' active' : '') + '" data-lob="' + l[0] + '">' + l[1] + '</button>'; }).join('') + '</div>';
    var dayCtl = '<span class="fbar-label" title="Mirar otro día (en la zona elegida): el baseline son los mismos días de la semana de las 4 semanas anteriores">Día</span>' +
      '<div class="lob-toggle"><button class="lob-btn" data-dayjump="-1" title="Día anterior">◀</button>' +
      '<input type="date" data-dayinput="1" value="' + esc(S.data.day || '') + '" max="' + esc(S.data.today || '') + '" style="background:var(--elevated);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:3px 6px;font:inherit;font-size:12px">' +
      '<button class="lob-btn" data-dayjump="1" title="Día siguiente"' + (S.data.past ? '' : ' disabled') + '>▶</button>' +
      '<button class="lob-btn' + (S.data.past ? '' : ' active') + '" data-dayjump="0" title="Volver a hoy (en vivo)">Hoy</button></div>';
    var tc = el('rt-topctl'); if (tc) tc.innerHTML = '<div class="dm-group">' + lobCtl + '</div><div class="dm-group" style="margin-left:10px">' + dayCtl + '</div>';
    el('rt-fbar').innerHTML = '<span class="fbar-label">Filtros</span>' +
      chip(IC_PAIS, 'pais', PAISES, 'Todos los países') + chip(IC_PROD, 'prod', PRODS, 'Todos los productos') + (S.lob === 'b2b2c' ? chip(IC_CANAL, 'canal', canalList, 'Todos los partners') : '') +
      '<button class="lob-btn' + (S.tzOpen ? ' active' : '') + '" data-act="tz" style="margin-left:10px" title="Zona horaria de las 24 barras, el corte y el día">Zona horaria · GMT' + (S.off > 0 ? '+' : '') + S.off + ' ' + (S.tzOpen ? '▴' : '▾') + '</button>' +
      '<span class="bench-sub" style="margin-left:auto">Actualizado ' + new Date(S.data.generatedAt).toLocaleTimeString() + (S.data.past ? ' · día completo ' + esc(S.data.day) : ' · corte ' + esc(S.data.cutAt)) + ' (' + esc(S.data.tz) + ')' + (S.error || S.data.refreshError ? ' · el último refresco falló: ' + esc(S.error || S.data.refreshError) : '') + info('upd') + '</span>' +
      '<button class="lob-btn" data-act="refresh"' + (S.busy ? ' disabled' : '') + ' title="Vuelve a consultar solo los datos de hoy al Datalake (no toca el Actualizar reales)">' + (S.busy ? 'Actualizando…' : 'Actualizar') + '</button>';

    var rs = rows(), h = hourly(rs), sr = series(h), rsr2 = series(hourly(refRows())), T = totals(rs), R = totals(refRows()), hasGb = !S.data.gbError;
    var rb = pctOf(R.b[0], R.b[1]), rsr = pctOf(R.s[0], R.s[1]), rg = pctOf(R.g[0], R.g[1]);
    var rcT = R.s[0] ? R.b[0] / R.s[0] : null, rcB = R.s[1] ? R.b[1] / R.s[1] : null, rc = rcT != null && rcB ? (rcT / rcB - 1) * 100 : null;
    var vb = pctOf(T.b[0], T.b[1]), vs = pctOf(T.s[0], T.s[1]), vg = pctOf(T.g[0], T.g[1]);
    var cvT = T.s[0] ? T.b[0] / T.s[0] : null, cvB = T.s[1] ? T.b[1] / T.s[1] : null, vc = cvT != null && cvB ? (cvT / cvB - 1) * 100 : null;
    var cvTxt = function (v) { return v == null ? '—' : (v * 100).toFixed(2) + '%'; };
    // Target del GB: monto del día repartido por hora según el baseline L4W; "a la fecha" = monto del día × fracción que el baseline ya llevaba al corte
    var isRef = S.tgt === 'b2cl4w';   // B2C L4W: en vez de un monto del día, la serie horaria de B2C (promedio de las 4 semanas) en el eje derecho
    // El objetivo del día se reparte por hora con la estacionalidad del baseline L4W (GB de esas horas, mismos días de la semana);
    // lo que "corresponde a la fecha" es la parte del día que el baseline ya había juntado al mismo corte. Sin baseline: parejo por hora.
    var gbSum = sr.g.base.reduce(function (a, x) { return a + x; }, 0);
    var shr = sr.g.base.map(function (x) { return gbSum > 0 ? x / gbSum : 1 / 24; });
    S.gFrac = gbSum > 0 ? Math.min(1, T.g[1] / gbSum) : dayFrac();
    var gt = hasGb && !isRef ? goalDay() : null, gtCut = gt != null ? gt * S.gFrac : null, vgt = gt != null ? pctOf(T.g[0], gtCut) : null, tshort = (TGTS.filter(function (t) { return t[0] === S.tgt; })[0] || [])[1];
    // Como el Daily: Actual (barras) + Budget (barras al lado) + línea de comparación (acá el baseline L4W) + B2C en línea punteada, eje derecho.
    var budArr = hasGb && !isRef && gt != null ? shr.map(function (x) { return gt * x; }) : null;
    var tgtBtns = '<div class="dm-group" title="Target del GB: el objetivo del día repartido por hora según la estacionalidad del baseline L4W"><span class="dm-group-lbl">Target GB</span><div class="dm-toggle">' + TGTS.filter(function (t) { return t[0] !== 'b2cl4w'; }).map(function (t) { return '<button class="dm-btn' + (t[0] === S.tgt ? ' active' : '') + '" data-tgt="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div></div>';
    var legOf = function (withBud, m) {
      var yoyOn = S.cmp[m] === 'yoy', l = [['#5626e9', 'Actual']];
      l.push(['#16a34a', yoyOn ? 'YoY (mismo día de la semana, año anterior)' : 'Baseline L4W (prom. 4 sem.)']);   // GB con target: también la línea L4W (pedido 2026-12-17)
      if (withBud && budArr) l.push(['var(--text-3)', TGT_LBL[S.tgt] + ' por estacionalidad L4W (día ' + usd(gt) + ')']);
      if (isRef) l.push(['#f59e0b', 'B2C L4W (eje der.)']);
      return l;
    };
    var tgInfo = gt != null ? { lbl: TGT_LBL[S.tgt], txt: usd(gtCut), short: tshort, delta: vgt } : null;
    var noTgt = hasGb && gt == null && !isRef ? (goalSrc() ? ' · sin ' + TGT_LBL[S.tgt] + ' para este filtro' : ' · target cargando (el Daily todavía lee sus datos)') : '';
    if (hasGb && !isRef && !goalSrc() && (S.goalTries = (S.goalTries || 0) + 1) < 40) setTimeout(function () { if (active) render(); }, 3000);
    if (isRef && hasGb) tgInfo = { lbl: 'B2C L4W', txt: usd(R.g[1]), short: 'B2C', delta: null, legend: '', noDelta: true };
    var gbKpi = !hasGb ? '' : gt != null
      ? kpiCard('GB', usd(T.g[0]), vgt, TGT_LBL[S.tgt] + ' ' + usd(gtCut), 'accent-purple', '', 'vs ' + tshort)
      : kpiCard('GB', usd(T.g[0]), vg, 'Baseline ' + usd(T.g[1]) + noTgt, 'accent-purple');
    // Línea de tendencia por gráfico: L4W (promedio de 4 semanas) o YoY (mismo día de la semana del año anterior)
    var rsY = rows(null, true), srY = seriesYoy(hourly(rsY)), TY = totals(rsY, true), cvBY = TY.s[1] ? TY.b[1] / TY.s[1] : null;
    var cmpY = function (m) { return S.cmp[m] === 'yoy'; };
    // YoY acumulado por hora: horas cerradas = suma de las horas completas; la hora en curso = el corte a la fecha (T vs TY, como los KPIs).
    // Horas que no pasaron: nada. Sin datos del año anterior: '—'. Conversión en pp.
    var hNow = nowHr(), cumA = function (arr, h) { var t = 0; for (var i = 0; i <= h; i++) t += arr[i] || 0; return t; };
    var cumOf = function (m) {
      return sr[m === 'c' ? 'b' : m].tgt.map(function (v, h) {
        if (h > hNow) return undefined;
        if (!srY.has) return null;
        if (m === 'c') {
          var bT = h === hNow ? T.b[0] : cumA(sr.b.tgt, h), sT = h === hNow ? T.s[0] : cumA(sr.s.tgt, h);
          var bY = h === hNow ? TY.b[1] : cumA(srY.b.base, h), sY = h === hNow ? TY.s[1] : cumA(srY.s.base, h);
          return sT && sY ? (bT / sT - bY / sY) * 100 : null;
        }
        var a = h === hNow ? T[m][0] : cumA(sr[m].tgt, h), y = h === hNow ? TY[m][1] : cumA(srY[m].base, h);
        return y ? (a / y - 1) * 100 : null;
      });
    };
    var cmpLbl = function (m, d) { return cmpY(m) ? 'YoY' : 'L4W'; };
    var cmpTog = function (m) {
      return '<div class="dm-toggle" style="margin-top:6px" title="Línea de tendencia del gráfico' + (srY.has ? '' : ' (sin datos del año anterior para este filtro)') + '">' +
        [['l4w', 'L4W'], ['yoy', 'YoY']].map(function (o) { return '<button class="dm-btn' + (S.cmp[m] === o[0] ? ' active' : '') + '" data-cmp="' + m + ':' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
    };
    // B2B API (2026-12-17): las ventas por API entran por XML, no por el sitio; el tracking ve <1% de las reservas (16/12: 32 vs 4.420 confirmadas).
    var apiNote = S.lob === 'api' || S.lob === 'b2b' ? '<div class="bench-sub" style="margin:0 0 10px;padding:8px 12px;border-radius:8px;background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.45);color:var(--text)"><b>B2B API:</b> Bookings, Búsquedas y Conversión salen del tracking del sitio, y las ventas por API no pasan por el sitio (se ve menos del 1% de las reservas). ' +
      (S.lob === 'b2b' ? 'En B2B esas tres métricas reflejan casi solo HTML. ' : 'No usarlas para API. ') + 'El GB sí es completo (ventas confirmadas).</div>' : '';
    hideInfo();
    Object.keys(charts).forEach(function (k) { try { charts[k].destroy(); } catch (e) {} delete charts[k]; });
    body.innerHTML = '<div class="content">' +
      '<div class="section-hdr-row"><span class="section-hdr">Real Time · Search &amp; Booking Highlights' + info('gen') + '</span><div class="dm-group"><span class="dm-group-lbl">Baseline</span><span class="bench-sub">Promedio de los mismos días de la semana de las 4 semanas anteriores</span></div></div>' +
      apiNote +
      '<div class="kpi-row" style="grid-template-columns:repeat(' + (hasGb ? 4 : 3) + ',1fr)">' +
      gbKpi +
      kpiCard('Bookings', nf(T.b[0]), vb, 'Baseline ' + nf(T.b[1]), 'accent-blue') +
      kpiCard('Búsquedas', nf(T.s[0]), vs, 'Baseline ' + nf(T.s[1]), 'accent-blue') +
      kpiCard('Conversión', cvTxt(cvT), vc, 'Baseline ' + cvTxt(cvB), 'accent-green') + '</div>' +
      (hasGb ? '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:2px 0 10px"><div style="grid-column:3">' + tgtBtns + '</div></div>' : '') +
      '<div class="metric-charts">' +
      (hasGb ? mcCard('rt-c-g', 'GB por hora (USD)' + info('g'), usd(T.g[0]), cmpY('g') ? pctOf(T.g[0], TY.g[1]) : vg, usd(cmpY('g') ? TY.g[1] : T.g[1]), rg, tgInfo, legOf(true, 'g'), cmpTog('g'), cmpLbl('g', 'Baseline')) : '<div class="mc-card"><span class="bench-sub">GB no disponible: ' + esc(S.data.gbError) + '</span></div>') +
      mcCard('rt-c-b', 'Bookings por hora' + info('b'), nf(T.b[0]), cmpY('b') ? pctOf(T.b[0], TY.b[1]) : vb, nf(cmpY('b') ? TY.b[1] : T.b[1]), rb, null, legOf(false, 'b'), cmpTog('b'), cmpLbl('b', 'Baseline')) +
      mcCard('rt-c-s', 'Búsquedas por hora' + info('s'), nf(T.s[0]), cmpY('s') ? pctOf(T.s[0], TY.s[1]) : vs, nf(cmpY('s') ? TY.s[1] : T.s[1]), rsr, null, legOf(false, 's'), cmpTog('s'), cmpLbl('s', 'Baseline')) +
      mcCard('rt-c-c', 'Conversión por hora' + info('c'), cvTxt(cvT), cmpY('c') ? (cvT != null && cvBY ? (cvT / cvBY - 1) * 100 : null) : vc, cvTxt(cmpY('c') ? cvBY : cvB), rc, null, legOf(false, 'c'), cmpTog('c'), cmpLbl('c', 'Baseline')) + '</div>' +
      '<div class="section-hdr-row"><span class="section-hdr">Breakdown</span><div style="min-width:80px"></div></div>' +
      '<div class="tbl-ctrl-bar"><div class="tbl-ctrl-group" style="margin-left:auto"><button class="bk-exp-btn" onclick="expandAllTables([\'rt-tbl-b\',\'rt-tbl-s\',\'rt-tbl-g\'],true)">Expand all</button><button class="bk-exp-btn" onclick="expandAllTables([\'rt-tbl-b\',\'rt-tbl-s\',\'rt-tbl-g\'],false)">Collapse all</button></div></div>' +
      '<div class="tables-row" style="grid-template-columns:repeat(4,minmax(0,1fr))">' + (hasGb ? sheet('GB', 'g', true) : '') + sheet('Bookings', 'b', false) + sheet('Búsquedas', 's', false) + sheet('Conversión', 'c', false) + '</div>' +
      '</div>';
    drawChart('rt-c-b', sr.b.tgt, cmpY('b') ? srY.b.base : sr.b.base, null, isRef ? rsr2.b.base : null, false, '#5626e9', cumOf('b'));
    drawChart('rt-c-s', sr.s.tgt, cmpY('s') ? srY.s.base : sr.s.base, null, isRef ? rsr2.s.base : null, false, '#8e5ff3', cumOf('s'));
    if (hasGb) drawChart('rt-c-g', sr.g.tgt, cmpY('g') ? srY.g.base : sr.g.base, budArr, isRef ? rsr2.g.base : null, false, '#5626e9', cumOf('g'));
    if (typeof window.bkApply_ === 'function') body.querySelectorAll('tbody[data-rt-tb]').forEach(window.bkApply_);
    drawChart('rt-c-c', sr.c.tgt, cmpY('c') ? srY.c.base : sr.c.base, null, isRef ? rsr2.c.base : null, true, '#8e5ff3', cumOf('c'));
    if (S.tzOpen) showTz(); else hideTz();
  }

  // Cambia el día que se mira ('' = hoy en vivo). Cada día cerrado se consulta una vez y queda en caché en el servidor.
  function setDay(d) {
    if (!d || (S.data && S.data.today && d >= S.data.today)) d = '';
    if (d === S.day) { render(); return; }
    S.day = d; S.data = null; S.state = 'loading'; S.goalTries = 0; render(); load();
  }
  // Desde el gráfico de GB diario del Daily: abre Real Time en ese día y LoB (2026-12-16).
  window.rtGoDay_ = function (day, lob) {
    if (!el('vnav-realtime')) return;
    S.lob = lob === 'b2b' ? 'b2b' : 'b2b2c'; S.canal = '';
    S.day = day; S.data = null; S.state = 'loading'; S.goalTries = 0;
    window.switchMainView('realtime');
  };
  function buildView() {
    if (el('view-realtime')) return;
    var anchor = el('view-industry') || el('view-daily');
    if (!anchor) return;
    var v = document.createElement('div');
    v.id = 'view-realtime'; v.style.display = 'none';
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { hideInfo(); if (S.tzOpen) { S.tzOpen = false; hideTz(); render(); } } });
    var st = document.createElement('style'); st.textContent = '.rt-i{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;margin-left:6px;border-radius:50%;border:1px solid var(--text-3);background:transparent;color:var(--text-3);font:italic 700 10px/1 serif;cursor:pointer;padding:0;text-transform:none;vertical-align:middle}.rt-i:hover{background:var(--primary-d);color:var(--secondary);border-color:var(--secondary)}'; document.head.appendChild(st);
    v.innerHTML = '<div class="fbar" id="rt-fbar"></div><div id="rt-body"></div>';
    anchor.parentNode.insertBefore(v, anchor.nextSibling);
    v.addEventListener('change', function (e) {
      var di = e.target.closest('input[data-dayinput]');
      if (di) { setDay(di.value); return; }
      var di = e.target.closest('input[data-dayinput]');
      if (di) { setDay(di.value); return; }
      var s = e.target.closest('select[data-rt]'); if (!s) return;
      S[s.getAttribute('data-rt')] = s.value; render();
    });
    v.addEventListener('click', function (e) {
      var ib = e.target.closest('button[data-info]'); if (ib) { showInfo(ib); return; } hideInfo();
      if (e.target.closest('button[data-act="tz"]')) { S.tzOpen = !S.tzOpen; render(); return; }
      if (S.tzOpen) { S.tzOpen = false; hideTz(); render(); }
      var rf = e.target.closest('button[data-act="refresh"]');
      if (rf) { load(true); return; }
      var dj = e.target.closest('button[data-dayjump]');
      if (dj && !dj.disabled) {
        var j = +dj.getAttribute('data-dayjump');
        if (j === 0) { setDay(''); return; }
        var cur = S.data && S.data.day; if (!cur) return;
        setDay(new Date(Date.parse(cur + 'T00:00:00Z') + j * 86400e3).toISOString().slice(0, 10)); return;
      }
      var cb = e.target.closest('button[data-cmp]');
      if (cb) { var cv = cb.getAttribute('data-cmp').split(':'); S.cmp[cv[0]] = cv[1]; render(); return; }
      var tb = e.target.closest('button[data-tgt]');
      if (tb) { S.tgt = tb.getAttribute('data-tgt'); render(); return; }
      var b = e.target.closest('button[data-lob]'); if (!b) return;
      S.lob = b.getAttribute('data-lob'); S.canal = ''; render();
    });
    // LoB y día van arriba, en la barra superior (solo se ven en Real Time); los eventos se atienden acá porque quedan fuera de la vista.
    var th = el('theme-btn');
    if (th && !el('rt-topctl')) {
      var tcx = document.createElement('div');
      tcx.id = 'rt-topctl'; tcx.style.cssText = 'display:none;align-items:center;margin-left:auto;flex-shrink:0';
      th.parentNode.insertBefore(tcx, th);
      tcx.addEventListener('change', function (e) { var di = e.target.closest('input[data-dayinput]'); if (di) setDay(di.value); });
      tcx.addEventListener('click', function (e) {
        var dj = e.target.closest('button[data-dayjump]');
        if (dj && !dj.disabled) {
          var j = +dj.getAttribute('data-dayjump');
          if (j === 0) { setDay(''); return; }
          var cur = S.data && S.data.day; if (!cur) return;
          setDay(new Date(Date.parse(cur + 'T00:00:00Z') + j * 86400e3).toISOString().slice(0, 10)); return;
        }
        var b = e.target.closest('button[data-lob]'); if (!b) return;
        S.lob = b.getAttribute('data-lob'); S.canal = ''; render();
      });
    }
    var nav = document.querySelector('.view-nav');
    if (nav && !el('vnav-realtime')) {
      var btn = document.createElement('button');
      btn.className = 'vnav-btn'; btn.id = 'vnav-realtime'; btn.textContent = 'Real Time';
      btn.addEventListener('click', function () { window.switchMainView('realtime'); });
      var ind = el('vnav-industry'), more = el('ow-more-btn');
      if (more && more.parentNode) more.parentNode.insertBefore(btn, more);   // Real Time va afuera de "Más tableros"
      else nav.insertBefore(btn, ind && ind.parentNode === nav ? ind.nextSibling : null);
    }
  }

  function hook() {
    var orig = window.switchMainView;
    if (typeof orig !== 'function' || orig._rt) return;
    var wrapped = function (view) {
      var v = el('view-realtime'), b = el('vnav-realtime');
      // En Real Time no hay filtros ni half ni solapas de la derecha: se ocultan y se devuelven al salir (antes de que orig los reacomode).
      var RT_HIDE = ['ow-flt', 'b2bc-top-ctls', 'ow-nav-right'];
      if (view !== 'realtime') RT_HIDE.forEach(function (id) { var n = el(id); if (n) n.style.display = ''; });
      var rtc = el('rt-topctl'); if (rtc) rtc.style.display = view === 'realtime' ? 'flex' : 'none';
      if (view !== 'realtime') {
        active = false; clearInterval(timer); timer = null; S.tzOpen = false; hideTz(); hideInfo();
        if (v) v.style.display = 'none';
        if (b) b.classList.remove('active');
        return orig.apply(this, arguments);
      }
      orig.call(this, 'daily');
      RT_HIDE.forEach(function (id) { var n = el(id); if (n) n.style.display = 'none'; });
      active = true;
      el('view-daily').style.display = 'none';
      var ind = el('view-industry'); if (ind) ind.style.display = 'none';
      document.querySelectorAll('.view-nav .vnav-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
      var lt = el('daily-lob-toggle'); if (lt) lt.style.display = 'none';
      var t = el('topbar-title'); if (t) t.textContent = 'Real Time';
      if (v) v.style.display = '';
      render(); load();
      if (!timer) timer = setInterval(function () { if (active && !document.hidden && !S.day) load(); }, 60000);
    };
    wrapped._rt = true;
    window.switchMainView = wrapped;
  }

  document.addEventListener('DOMContentLoaded', function () { buildView(); hook(); });
})();

/* Link desde el buscador de la portada (public/portal-ask.js, 2026-10-30): abre el Daily en una solapa y un LoB.
 *   ?tab=benchmark|weekly|flow|tracker|industry|realtime   solapa (sin tab: Daily)
 *   ?lob=b2b|b2b2c (en Weekly también all)        LoB; api|html = B2B con el canal filtrado
 *   ?pais=<país>&partner=<partner>                 filtros de B2B2C; se eligen cuando llegan los datos (si no existen, quedan en Todos)
 * No usa ?view=: en Apps Script ?view=tracker abre el Tracker suelto (doGet de Codigo.js).
 */
(function () {
  'use strict';
  var p;
  try { p = new URLSearchParams(window.location.search); } catch (e) { return; }
  var tab = p.get('tab'), lob = p.get('lob'), pais = p.get('pais'), partner = p.get('partner');
  if (!tab && !lob && !pais && !partner) return;

  // Elige la opción del <select> sin importar mayúsculas (los partners vienen escritos distinto según la fuente).
  function pick(id, val) {
    var sel = document.getElementById(id);
    if (!sel || !val) return;
    var want = String(val).toLowerCase();
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].value.toLowerCase() === want) { sel.value = sel.options[i].value; return; }
    }
  }
  document.addEventListener('DOMContentLoaded', function () {
    // fillPartnersB2BC_ corre al llegar el B2B2C (window.onload), justo antes del primer cálculo: ahí ya están las
    // opciones de país y partner. Se envuelve acá porque esta capa carga antes que el código del Daily.
    var orig = window.fillPartnersB2BC_;
    if ((pais || partner) && typeof orig === 'function') {
      window.fillPartnersB2BC_ = function () {
        var r = orig.apply(this, arguments);
        if (pais) { if (typeof window.setPaisFilter_ === 'function') window.setPaisFilter_(pais); pais = null; }
        if (partner) { pick('sel-partner', partner); partner = null; }
        return r;
      };
    }
    try {
      // realtime: solo si su botón existe (equipo B2B, ver la solapa Real Time); si no, queda en el Daily
      if (tab === 'realtime' && !document.getElementById('vnav-realtime')) tab = null;
      if (/^(benchmark|weekly|flow|tracker|industry|realtime)$/.test(tab || '')) window.switchMainView(tab);
      if (tab === 'weekly') {
        var ws = { all: 'B2B+B2B2C', b2b: 'B2B', b2b2c: 'B2B2C' }[lob];
        if (ws && typeof window._wsSwitchLob === 'function') window._wsSwitchLob(ws);
      } else if (/^(b2b|b2b2c|api|html)$/.test(lob || '') && typeof window.switchLob === 'function') {
        window.switchLob(lob === 'b2b2c' ? 'b2bc' : lob);   // api / html: B2B con el canal filtrado (pills del Daily)
      }
    } catch (e) { /* la capa de Ownia nunca rompe el Daily */ }
  });
})();

/* Benchmark vs B2C en Ownia (2026-10-24, revisión UX para Chief / VPs comerciales y directores de país de
 * B2B y B2B2C). Rearma la solapa del Daily sin tocar su HTML de Apps Script: envuelve sus funciones de
 * render (renderBenchmark_, renderBenchCards_, renderBenchGrowthChart_, renderBenchMarginChart_) y
 * reemplaza la tabla por país (renderBenchPaisTable_).
 *  - Orden: barra fija de contexto (país + MTD/YTD) → titular calculado → tarjetas B2B2C / B2B / B2C →
 *    por país (abierta) → gráficos mensuales.
 *  - Tarjetas: brecha de crecimiento vs B2C en GB, NR y FVM (la diferencia de nivel de margen vs B2C
 *    es estructural en B2B; queda en la tabla y en el gráfico de margen).
 *  - Globales = Other Countries, que B2C también tiene: la brecha se calcula como en cualquier país.
 */
(function () {
  'use strict';

  var OURS = [['b2b2c', 'B2B2C', '#5626e9'], ['b2b', 'B2B', '#0891b2']];
  var MIN_SHARE = 0.03;   // mejor / peor país: solo países con ≥ 3% del GB del negocio (evita ruido)
  var MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MONTHS_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var inited = false;

  function el(id) { return document.getElementById(id); }
  function gap(a, b) { return a == null || b == null ? null : a - b; }
  function ppAbs(v) { return (Math.abs(v) * 100).toFixed(1) + 'pp'; }
  function ppSigned(v) { return v == null ? '—' : (v >= 0 ? '▲ +' : '▼ −') + ppAbs(v); }
  function cls(v) { return v == null ? '' : v >= 0 ? 'bx-pos' : 'bx-neg'; }
  function pctTxt(v) { return v == null ? '—' : (v >= 0 ? '+' : '−') + Math.abs(Math.round(v * 100)) + '%'; }
  function paisLbl(p) { return typeof window.b2bPaisLabel_ === 'function' ? window.b2bPaisLabel_(p) : p; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v) { return typeof window.fmtShort === 'function' ? window.fmtShort(v) : String(Math.round(v)); }
  function pct1(v) { return v == null ? '—' : (v * 100).toFixed(1) + '%'; }
  function sp(v, txt) { return '<span class="' + cls(v) + '">' + txt + '</span>'; }
  function day(s) { return +s.slice(8, 10) + ' ' + MONTHS[+s.slice(5, 7) - 1]; }

  var CSS = [
    // Nav del Daily en una línea (con "Industry events" y "Consultar IA" se partía en dos renglones).
    '.topbar .vnav-btn,.topbar .btn-action,.topbar .org-lbl{white-space:nowrap}',
    '.topbar .vnav-btn{padding:4px 10px}',
    '.topbar .view-nav{flex-wrap:nowrap;overflow-x:auto;min-width:0;scrollbar-width:none}',
    '.topbar .topbar-title{display:none}',
    '.topbar .vnav-btn:focus-visible,#view-benchmark .ttab:focus-visible,#bench-pais-body tr:focus-visible{outline:2px solid var(--primary);outline-offset:1px}',
    // Barra fija de contexto.
    '.bx-ctx{position:sticky;top:0;z-index:20;background:var(--bg);display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;padding:10px 0;margin:-6px 0 12px;border-bottom:1px solid var(--border)}',
    '.bx-ctx-lbl{font-size:10px;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:.6px}',
    '.bx-ctx .bench-sub{font-size:11px;color:var(--text-2)}',
    '.bx-clear{font:inherit;font-size:11px;font-weight:600;color:var(--secondary);background:var(--primary-d);border:none;border-radius:999px;padding:3px 10px;cursor:pointer}',
    // Titular.
    '.bx-headline{font-size:15px;line-height:1.55;color:var(--text);margin:0 0 14px;padding:12px 16px;border-radius:var(--r);background:var(--surface);border-left:3px solid var(--primary)}',
    '.bx-headline .bx-l2{font-size:12.5px;color:var(--text-2);margin-top:4px}',
    '.bx-pos{color:var(--success)!important}',
    '.bx-neg{color:var(--danger)!important}',
    // Tarjetas.
    '#view-benchmark .bench-cards{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,.8fr)}',
    '@media (max-width:980px){#view-benchmark .bench-cards{grid-template-columns:1fr}}',
    '#view-benchmark .bench-ref{display:none}',
    '.bx-verdict{font-size:13px;font-weight:700;color:var(--text);margin:8px 0}',
    '.bx-chips{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}',
    '.bx-chip{background:var(--segment-bg);border-radius:10px;padding:8px 10px}',
    '.bx-chip-l{font-size:10px;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:.05em}',
    '.bx-chip-v{font-size:19px;font-weight:700;margin-top:1px;white-space:nowrap}',
    '.bx-chip-s{font-size:10px;color:var(--text-3);white-space:nowrap}',
    '.bench-card.bx-ref .bx-chips{grid-template-columns:1fr}',
    '.bench-card.bx-ref .bx-chip{display:flex;justify-content:space-between;align-items:baseline}',
    '.bench-card.bx-ref .bx-chip-v{font-size:15px}',
    // Tabla por país.
    '#bench-pais-body tr{cursor:pointer}',
    '#bench-pais-body tr.bx-sel td{box-shadow:inset 0 0 0 9999px var(--primary-d)}',
    '#bench-pais-body tr.bx-sel td:first-child{box-shadow:inset 3px 0 0 var(--primary),inset 0 0 0 9999px var(--primary-d)}',
    '#bench-pais-tbl td:first-child,#bench-pais-tbl th:first-child{position:sticky;left:0;background:var(--surface);z-index:1}',
    '#bench-pais-tbl tr.bk-row-total td:first-child{background:var(--elevated)}',
    '#bench-pais-wrap .bench-sub{font-size:11px}',
  ].join('\n');

  // ── Armado de la página (una vez) ──
  function init() {
    if (inited) return;
    var view = el('view-benchmark'), cardsCard = el('bench-cards') && el('bench-cards').closest('.tcard');
    var paisCard = el('bench-pais-tbl') && el('bench-pais-tbl').closest('.tcard');
    if (!view || !cardsCard || !paisCard) return;
    inited = true;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

    // Barra fija: país (el select original, con su onchange) + MTD/YTD + rango.
    var hdrRow = view.querySelector('.section-hdr-row');
    var ctx = document.createElement('div');
    ctx.className = 'bx-ctx'; ctx.id = 'bx-ctx';
    ctx.innerHTML = '<span class="bx-ctx-lbl">País</span>';
    ctx.appendChild(el('bench-sel-pais').closest('.fchip'));
    var clr = document.createElement('button');
    clr.className = 'bx-clear'; clr.id = 'bx-clear'; clr.textContent = '✕ Ver todos'; clr.style.display = 'none';
    clr.addEventListener('click', function () { setPais(null); });
    ctx.appendChild(clr);
    var lbl2 = document.createElement('span'); lbl2.className = 'bx-ctx-lbl'; lbl2.textContent = 'Período'; lbl2.style.marginLeft = '8px';
    var per = el('bench-per-mtd').parentNode, range = el('bench-range');
    ctx.appendChild(lbl2); ctx.appendChild(per); ctx.appendChild(range);
    hdrRow.parentNode.insertBefore(ctx, hdrRow.nextSibling);
    var fbar = el('bench-fbar'); if (fbar) fbar.style.display = 'none';
    var rest = hdrRow.children[1]; if (rest) rest.style.display = 'none';

    var hl = document.createElement('div'); hl.className = 'bx-headline'; hl.id = 'bx-headline';
    ctx.parentNode.insertBefore(hl, ctx.nextSibling);

    var ct = cardsCard.querySelector('.card-ttl'); if (ct) ct.textContent = '¿Le ganamos a B2C?';
    var cs = cardsCard.querySelector('.card-hdr .bench-sub'); if (cs) cs.textContent = 'Brecha = nuestro crecimiento YoY − el de B2C, en pp · B2B en base generación';

    // Por país: abierta y debajo de las tarjetas.
    cardsCard.parentNode.insertBefore(paisCard, cardsCard.nextSibling);
    paisCard.style.marginBottom = '16px';
    window._benchPaisOpen = true;
    el('bench-pais-wrap').style.display = '';
    var pt = paisCard.querySelector('.card-ttl');
    if (pt) pt.innerHTML = 'Por país · vs el B2C del mismo país <span class="bench-sub" style="margin-left:6px">clic en un país para filtrar toda la página</span>';
    var notes = el('bench-pais-wrap').querySelectorAll('.bench-sub');
    if (notes.length) notes[notes.length - 1].textContent = 'Globales = Other Countries más USA, Uruguay y Paraguay (en las bases también Other / Others / OT), en los tres negocios, comparado contra el mismo agrupado de B2C. Brecha en verde = le ganamos a B2C en ese país.';
    el('bench-pais-body').addEventListener('click', function (e) {
      var tr = e.target.closest('tr[data-pais]'); if (!tr) return;
      var p = tr.getAttribute('data-pais');
      setPais(p === '__total' || p === window._benchPais ? null : p);
    });
    el('bench-pais-body').addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-pais]')) { e.preventDefault(); e.target.click(); }
    });

    // Crecimiento mensual: por defecto la brecha vs B2C (¿le ganamos mes a mes?).
    var gapBtn = el('bench-gr-mode-gap'), yoyBtn = el('bench-gr-mode-yoy');
    if (gapBtn && yoyBtn) { gapBtn.textContent = 'Brecha vs B2C'; yoyBtn.textContent = 'Crecimiento'; yoyBtn.parentNode.insertBefore(gapBtn, yoyBtn); }
    window._benchGrMode = 'gap';
    if (typeof window._benchSetActive_ === 'function') window._benchSetActive_('bench-gr-mode-', ['yoy', 'gap'], 'gap');
  }

  function setPais(p) {
    var s = el('bench-sel-pais'); if (!s) return;
    s.value = p || 'all';
    window.setBenchPais();
  }

  // ── Titular: la respuesta primero ──
  function headline(d) {
    var box = el('bx-headline'); if (!box) return;
    var ref = d.biz.b2c, r = d.range;
    var when = 'En lo que va ' + (window._benchPeriod === 'ytd' ? 'del año' : 'de ' + MONTHS_L[+r.to.slice(5, 7) - 1]);
    var where = window._benchPais ? ', en ' + esc(paisLbl(window._benchPais)) : '';
    var parts = OURS.map(function (b) {
      var m = d.biz[b[0]], g = gap(m.yoyGb, ref.yoyGb), f = gap(m.yoyFvm, ref.yoyFvm);
      if (g == null) return '<b>' + b[1] + '</b> sin comparable';
      return '<b>' + b[1] + '</b> crece ' + sp(g, ppAbs(g) + (g >= 0 ? ' más' : ' menos')) + ' que B2C en GB (' + pctTxt(m.yoyGb) + ' vs ' + pctTxt(ref.yoyGb) + ')' +
        (f == null ? '' : ' y ' + sp(f, ppAbs(f) + (f >= 0 ? ' más' : ' menos')) + ' en FVM');
    });
    var l2 = '';
    if (!window._benchPais) {
      l2 = OURS.map(function (b) {
        var bp = d.byPais[b[0]], tot = d.biz[b[0]].gb, best = null, worst = null;
        Object.keys(bp).forEach(function (p) {
          var rp = d.byPais.b2c[p]; if (!rp || !tot || bp[p].gbAbs / tot < MIN_SHARE) return;
          var g = gap(bp[p].yoyGb, rp.yoyGb); if (g == null) return;
          if (!best || g > best.g) best = { p: p, g: g };
          if (!worst || g < worst.g) worst = { p: p, g: g };
        });
        if (!best) return '';
        return '<b>' + b[1] + '</b>: mejor ' + esc(paisLbl(best.p)) + ' ' + sp(best.g, ppSigned(best.g)) +
          (worst && worst.p !== best.p ? ', más flojo ' + esc(paisLbl(worst.p)) + ' ' + sp(worst.g, ppSigned(worst.g)) : '');
      }).filter(Boolean).join(' · ');
      if (l2) l2 = 'Por país (brecha de crecimiento GB vs el B2C de cada país) — ' + l2;
    }
    box.innerHTML = when + where + ', ' + parts.join('; ') + '.' + (l2 ? '<div class="bx-l2">' + l2 + '</div>' : '');
  }

  // ── Tarjetas: veredicto + 3 brechas; B2C como tercera tarjeta ──
  function verdict(g, f) {
    if (g == null) return 'Sin comparable';
    if (f == null) return g >= 0 ? 'Crecemos más que B2C' : 'Crecemos menos que B2C';
    if (g >= 0 && f >= 0) return 'Crecemos más que B2C, en volumen y en FVM';
    if (g >= 0) return 'Crecemos más que B2C en volumen, pero no en FVM';
    if (f >= 0) return 'Crecemos menos que B2C en volumen, pero más en FVM';
    return 'Crecemos menos que B2C, en volumen y en FVM';
  }
  function chipHtml(l, v, s, c) {
    return '<div class="bx-chip"><div class="bx-chip-l">' + l + '</div><div class="bx-chip-v ' + (c || '') + '">' + v + '</div>' + (s ? '<div class="bx-chip-s">' + s + '</div>' : '') + '</div>';
  }
  function enhanceCards(d) {
    var box = el('bench-cards'); if (!box) return;
    var ref = d.biz.b2c, cards = box.querySelectorAll('.bench-card');
    OURS.forEach(function (b, i) {
      var c = cards[i]; if (!c) return;
      var m = d.biz[b[0]];
      var gs = [['GB', m.yoyGb, ref.yoyGb], ['NR', m.yoyNr, ref.yoyNr], ['FVM', m.yoyFvm, ref.yoyFvm]].map(function (x) { return x.concat([gap(x[1], x[2])]); });
      var hero = c.querySelector('.bench-hero'); if (!hero) return;
      var sub = hero.nextElementSibling;
      if (sub && sub.classList.contains('bench-sub')) sub.remove();
      hero.outerHTML = '<div class="bx-verdict">' + verdict(gs[0][3], gs[2][3]) + '</div><div class="bx-chips">' +
        gs.map(function (x) { return chipHtml(x[0] + ' vs B2C', ppSigned(x[3]), 'crece ' + pctTxt(x[1]) + ' vs ' + pctTxt(x[2]), cls(x[3])); }).join('') + '</div>';
      var ths = c.querySelectorAll('.bench-mini th');
      if (ths[3]) { ths[3].textContent = 'vs B2C (pp)'; ths[3].title = 'GB / NR / FVM: brecha de crecimiento. NR% / FVM%: diferencia de margen con B2C.'; }
    });
    var refCard = document.createElement('div');
    refCard.className = 'bench-card bx-ref';
    refCard.style.setProperty('--bc', 'var(--text-3)');
    refCard.innerHTML = '<div class="bench-card-hdr"><span class="bench-card-name"><i class="bench-dot"></i>B2C · la vara</span>' +
      '<span class="bench-sub">' + pct1(ref.shareGb) + ' del GB Despegar</span></div>' +
      '<div class="bx-verdict" style="font-weight:600;color:var(--text-2)">Crecimiento YoY de referencia</div><div class="bx-chips">' +
      chipHtml('GB', pctTxt(ref.yoyGb), '', cls(ref.yoyGb)) + chipHtml('NR', pctTxt(ref.yoyNr), '', cls(ref.yoyNr)) + chipHtml('FVM', pctTxt(ref.yoyFvm), '', cls(ref.yoyFvm)) +
      '</div><div class="bench-sub" style="margin-top:10px">GB ' + money(ref.gb) + ' · NR% ' + pct1(ref.nrPct) + ' · FVM% ' + pct1(ref.fvmPct) + '</div>';
    box.appendChild(refCard);
  }

  // ── Tabla por país: total arriba, mapa de calor en la brecha, fila clickeable ──
  function renderPaisTable(d) {
    var met = window._benchPaisMetric, isPct = met === 'nrPct' || met === 'fvmPct';
    var yk = { gb: 'yoyGb', nr: 'yoyNr', fvm: 'yoyFvm' }[met];
    var val = function (m) { return m ? (isPct ? m[met] : m[yk]) : null; };
    var fmt = isPct ? pct1 : pctTxt;
    var cap = isPct ? 0.05 : 0.30;   // brecha que satura el color: 5pp de margen / 30pp de crecimiento
    var ML = { gb: 'GB YoY', nr: 'NR YoY', fvm: 'FVM YoY', nrPct: 'NR%', fvmPct: 'FVM%' };
    var hb = el('bench-pt-h-b2c'); if (hb) hb.textContent = 'B2C · ' + ML[met];
    function heat(g) {
      if (g == null) return '';
      var n = Math.round(8 + 22 * Math.min(1, Math.abs(g) / cap));
      return 'background:color-mix(in srgb, var(' + (g >= 0 ? '--success' : '--danger') + ') ' + n + '%, transparent)';
    }
    function row(key, name, mB2c, cells, extra) {
      var r = val(mB2c);
      var h = '<tr data-pais="' + esc(key) + '" tabindex="0" class="' + (extra || '') + '"><td><span class="bk-name">' + esc(name) + '</span></td>' +
        '<td class="bk-val">' + (mB2c ? fmt(r) : '<span title="Sin B2C en ese país">n/d</span>') + '</td>';
      cells.forEach(function (m) {
        var x = val(m), g = gap(x, r);
        h += '<td class="bk-val">' + fmt(x) + '</td><td class="bk-yoy ' + cls(g) + '" style="' + heat(g) + '">' + ppSigned(g) + '</td>';
      });
      return h + '</tr>';
    }
    var gbBy = {};
    OURS.forEach(function (b) { var bp = d.byPais[b[0]]; Object.keys(bp).forEach(function (p) { gbBy[p] = (gbBy[p] || 0) + bp[p].gbAbs; }); });
    var html = window._benchPais ? '' : row('__total', 'Total', d.biz.b2c, OURS.map(function (b) { return d.biz[b[0]]; }), 'bk-row-total');
    Object.keys(gbBy).sort(function (x, y) { return gbBy[y] - gbBy[x]; }).forEach(function (p) {
      html += row(p, paisLbl(p), d.byPais.b2c[p], OURS.map(function (b) { return d.byPais[b[0]][p]; }), p === window._benchPais ? 'bx-sel' : '');
    });
    el('bench-pais-body').innerHTML = html;
  }

  // ── Gráficos: país en el título; barras de brecha negativas atenuadas con borde rojo ──
  function hexA(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function cssVar(n, fb) { var v = getComputedStyle(document.documentElement).getPropertyValue(n); return (v && v.trim()) || fb; }
  function suffix() { return window._benchPais ? ' · ' + paisLbl(window._benchPais) : ''; }
  function afterGrowth() {
    var t = el('bench-gr-ttl'); if (t) t.textContent += suffix();
    var ch = window._benchCharts && window._benchCharts.gr;
    if (!ch || window._benchGrMode !== 'gap') return;
    var danger = cssVar('--danger', '#F87171');
    ch.data.datasets.forEach(function (ds, i) {
      var c = OURS[i] ? OURS[i][2] : '#888888';
      ds.backgroundColor = ds.data.map(function (v) { return v != null && v < 0 ? hexA(c, 0.35) : c; });
      ds.borderColor = ds.data.map(function (v) { return v != null && v < 0 ? danger : c; });
      ds.borderWidth = 1.5;
    });
    // La leyenda toma el color de la primera barra: forzar el del negocio.
    var gen = window.Chart.defaults.plugins.legend.labels.generateLabels;
    ch.options.plugins.legend.labels.generateLabels = function (c) {
      return gen(c).map(function (l, i) { var col = OURS[i] ? OURS[i][2] : l.fillStyle; l.fillStyle = col; l.strokeStyle = col; return l; });
    };
    ch.update('none');
  }
  function afterMargin() {
    var cv = el('bench-mg-chart'), t = cv && cv.closest('.tcard').querySelector('.card-ttl');
    if (t) t.textContent = 'Margen mensual vs B2C' + suffix();
  }

  function afterAll() {
    var d = window._benchData; if (!d) return;
    headline(d);
    var r = d.range;
    var rg = el('bench-range');
    if (rg) rg.textContent = (window._benchPeriod === 'ytd' ? 'YTD' : 'MTD') + ' · ' + day(r.from) + ' – ' + day(r.to) + ' ' + r.to.slice(0, 4) +
      ' vs mismo período ' + (+r.to.slice(0, 4) - 1) + ' · gráficos: mes a mes del año';
    var clr = el('bx-clear'); if (clr) clr.style.display = window._benchPais ? '' : 'none';
  }

  // Globales para comparar contra B2C (Diego, 2026-10-25): las bases abren países que el otro negocio no
  // tiene (USA en B2B2C y B2C; Uruguay y Paraguay en B2B), así que todos van a Other Countries, igual
  // que Other / Others / OT. Se normalizan las filas que lee el Benchmark y el selector de país.
  var GLOBALES = { USA: 1, Uruguay: 1, Paraguay: 1, Other: 1, Others: 1, OT: 1 };
  function groupGlobales() {
    var cache = typeof WeakMap === 'function' ? new WeakMap() : null;
    var norm = function (rows) {
      if (!rows || !rows.length) return rows;
      var hit = cache && cache.get(rows);
      if (hit) return hit;
      var out = rows.map(function (r) { return r && GLOBALES[r.pais] ? Object.assign({}, r, { pais: 'Other Countries' }) : r; });
      if (cache) cache.set(rows, out);
      return out;
    };
    var rowsOrig = window._benchRows_;
    if (typeof rowsOrig === 'function') {
      window._benchRows_ = function () {
        var rr = rowsOrig.apply(this, arguments);
        return { cur: norm(rr.cur), ly: norm(rr.ly), nr: rr.nr };
      };
    }
    var popOrig = window._benchPopulatePais_;
    if (typeof popOrig === 'function') {
      window._benchPopulatePais_ = function () {
        popOrig.apply(this, arguments);
        var sel = el('bench-sel-pais');
        if (!sel) return;
        Array.prototype.slice.call(sel.options).forEach(function (o) { if (GLOBALES[o.value]) sel.removeChild(o); });
        if (GLOBALES[window._benchPais]) { window._benchPais = 'Other Countries'; sel.value = 'Other Countries'; }
      };
    }
  }

  function wrap(name, after, before) {
    var o = window[name];
    if (typeof o !== 'function' || o._bx) return;
    var w = function () {
      if (before) before.apply(this, arguments);
      var r = o.apply(this, arguments);
      after.apply(this, arguments);
      return r;
    };
    w._bx = true;
    window[name] = w;
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (typeof window.renderBenchmark_ !== 'function') return;
    // Si cambia el HTML del Daily y el armado falla, el Benchmark original se sigue dibujando.
    wrap('renderBenchmark_', afterAll, function () {
      try { init(); } catch (e) { console.warn('[daily-layout] Benchmark sin capa de Ownia:', e); }
    });
    wrap('renderBenchCards_', enhanceCards);
    wrap('renderBenchGrowthChart_', afterGrowth);
    wrap('renderBenchMarginChart_', afterMargin);
    window.renderBenchPaisTable_ = renderPaisTable;
    groupGlobales();
    var t = el('vnav-tracker'); if (t) t.textContent = 'B2B Tracker';
  });
})();
