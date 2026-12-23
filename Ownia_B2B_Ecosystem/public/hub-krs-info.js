/* Detalle de los KRs en /krs (2026-12-10, pedido de antonella.difranco).
 * Pasando el mouse por "B2B Strategic Map · H2 …" (portada) aparece un candado: con la contraseña se habilita, en toda la vista de KRs,
 * un ícono "i" junto a cada KR que explica de dónde sale su target y cómo se calcula su actual (query de Metabase, tabla, archivo, regla
 * de mes cerrado vs mes en curso). No toca los datos ni el dibujo de hub-krs.js: solo agrega los íconos sobre lo ya dibujado.
 *
 * OJO: la contraseña se valida en el navegador (se compara su SHA-256). Es una barrera para que no lo vea cualquiera, NO seguridad real:
 * el texto del detalle viaja en este mismo archivo. Si el detalle pasa a ser sensible, hay que servirlo desde el servidor tras validar.
 * Los textos son una copia de la lógica del repo (Codigo_OKR.js, okr_builder.py, okr_h2_builder.py, Daily_Dashboard/*_sync.py): si cambia
 * un target o una fuente, actualizar acá también.
 */
(function () {
  'use strict';
  if (!/\/krs\/?$/.test(location.pathname)) return;
  var HASH = '274fba38401d9ab76c6ce2ecaa76613e2ccbac8573e2f86d38c4db33c87c3763';
  var KEY = 'ohk-detalle';
  var on = false;
  try { on = sessionStorage.getItem(KEY) === '1'; } catch (e) { /* sin storage: vale hasta recargar */ }

  var COMMON = 'Cumplimiento = actual / target (tope 130%; debajo de 70% suma 0 en el total). Si un mes no tiene actual, toma el target (cursiva), salvo los KRs que quedan en "—".';
  var MB = 'https://metabase.despegar.com/question/';
  var CONT_T = 'Budget contable (budget.json, de los CSV «Budget FY27 – Legal Entity»).';
  var CONT_A = 'Contable de baseline_actuals + projections.json. Mes con cierre contable = Actual; mes sin cierre = Run Rate (Proyección). Se publica en OKR_H2_FY27.json.';

  // ctx|label normalizado → { t: target, a: actual, f: fuente/query }
  var C = {
    'global|grow +44% api global clients portfolio': {
      t: 'Fijo en código: Oct 150 · Nov 160 · Dic 170 · Ene 180 · Feb 190 · Mar 200.',
      a: 'Partners (grupos de la cartera B2B) con al menos 1 reserva de Hoteles no cancelada, canal API, PoS Global (país «OT»; Paraguay y KUALITY fuera). Mes cerrado = valor congelado el primer día hábil del mes siguiente. Mes en curso = últimos 30 días (hoy-30 a ayer), no el mes calendario. Mes sin congelar = «—».',
      f: 'partners_api_snapshots.json (Drive) ← partners_api_sync.py · analytics.bi_sales_fact_sales_recognition + raw.cartera_b2b_v1 (lógica de la card Metabase 148050).',
      l: [['Metabase · card 148050', MB + '148050']] },
    'global|new direct properties': {
      t: 'Fijo en código: Oct 1.650 · Nov 2.800 · Dic 3.700 · Ene 4.900 · Feb 6.100 · Mar 8.500 (incluye altas viejas).',
      a: 'Altas nuevas + altas viejas vigentes por semana, cadenas NO Latam. Mes cerrado = última semana completa dentro del mes. Mes en curso = última semana que termina en el mes (RR): sin dato hasta que cierra la primera semana. La semana va de process_date-7 a process_date-1.',
      f: 'altas_directas_okr.json ← altas_directas_sync.py · Metabase 180230 «Tabla Altas No Latam» (lake.bi_sourcing_reporte_altas_resultados_cumplimientos_kr_oct26mar27; segmento = NO Latam, tipo_hotel = cadena).',
      l: [['Metabase · 180230 Tabla Altas No Latam', MB + '180230']] },
    'global|price competitiveness destino globales': {
      t: 'Fijo en código (% de adversidad, menos es mejor): Oct 52,2 · Nov 50,1 · Dic 46,7 · Ene 42,8 · Feb 40,2 · Mar 39,2.',
      a: 'SUM(peso adverso) / SUM(peso total) del mes (requestdate), hoteles directos Farm destino GL, ponderado por POS. Mes cerrado = cierre; mes en curso = RR. El cumplimiento NO es lineal: 100% = target, 70% = target + ventana, 130% = target − ventana (ventana en pp: Oct 5,6 · Nov 5,4 · Dic 5,0 · Ene 4,6 · Feb 4,3 · Mar 4,2).',
      f: 'price_comp_globales_okr.json ← price_comp_mensual_sync.py · Metabase 180311 «Query evolutivo Adversidad B2B No Latam» sobre la card 178823 (SQL en adversidad_b2b_no_latam_mensual.sql; flag_top_21_destino_gb = 1, is_hotel = 1).',
      l: [['Metabase · 180311 Query evolutivo Adversidad', MB + '180311'], ['Metabase · card 178823', MB + '178823']] },
    'global|sales density on top 100 hotels': {
      t: 'Fijo en código: Oct 16 · Nov 17 · Dic 18 · Ene 18,5 · Feb 19,5 · Mar 20 (%).',
      a: '% de duplas vendidas (top 50 clientes PoS Global × top 100 hoteles) sobre 5.000 posibles, ventana móvil de 4 semanas. Cada mes toma el valor de su última semana (sin las filas Inicio): mes cerrado = última semana del mes; mes en curso = última semana disponible. Sin dato hasta que la tabla tenga una semana del mes.',
      f: 'sales_density_okr.json ← sales_density_sync.py · raw.b2b_kpi_sales_density (una fila por semana, última de cada mes).' },
    'global|operating contribution': {
      t: CONT_T + ' OC del canal API (MAY), país Others Countries (PoS Global). La slide dice TBD por mes.',
      a: 'OC API de PoS Global tomado como el contable: mes con cierre = Actual; mes sin cierre = Run Rate. Por ahora solo OC, sin los costos atribuibles. End Game 50M para todo el H2.',
      f: 'OKR_H2_FY27.json (fila «operating contribution api», LoB b2b, Others Countries).' },

    'b2b|net revenue': {
      t: CONT_T + ' NR de B2B, todos los canales y países. En los switches API / HTML: canal MAY / MIN.',
      a: CONT_A + ' Suma de países; abre por país.',
      f: 'okr_h2_builder.py · baseline_actuals+projections.json y budget.json.' },
    'b2b|operating contribution': {
      t: CONT_T + ' OC del canal que se mira (MAY = API, MIN = HTML).',
      a: CONT_A + ' El ajuste «RG (COI Brasil)» aparece en la apertura por país de OC HTML.',
      f: 'okr_h2_builder.py · baseline_actuals+projections.json y budget.json.' },
    'b2b|new product growth': {
      t: 'Budget = NR de Flights + Dest. Serv. + NR de Packages General × proporción fija «new product» por país (pkg_split_factors.py).',
      a: 'NR contable de Flights + Dest. Serv. + NR contable de Packages General × % «new product» de Packages General del Daily (okr_h2_managerial.json, bloque b2b_ri). Mes con cierre = % real del mes; mes proyectado = promedio ponderado de los últimos 3 meses cerrados. API: canal MAY. HTML: canal MIN (sin Packages General queda «KR sin datos»).',
      f: 'okr_h2_builder.py (~l. 361-450) · Daily okr_h2_managerial.json.' },
    'b2b|accelerate recurrence': {
      t: 'Budget cargado a mano en el Sheet «Input dashboard B2B+WLs», pestaña Input_OKR.',
      a: 'Clientes HTML con alta frecuencia vivos. Mes con foto de cierre = frecuentes vivos MTD de la foto de cierre (Real). Mes sin cierre = Rolling L4W de la última semana cerrada. Meses futuros sin dato toman el target. En la vista HTML usa el criterio del Tracker (lob B2B HTML); en API no hay Recurrence.',
      f: 'recurrencia_b2b.json ← recurrencia_sync.py · Metabase 171400 «Alta_frecuencia_Semanal» (copia en recurrencia_alta_frecuencia.sql).',
      l: [['Metabase · 171400 Alta_frecuencia_Semanal', MB + '171400']] },

    'b2b2c|deploy new partnership': {
      t: 'Manual: Input_OKR (Sheet «Input dashboard B2B+WLs»).',
      a: 'Manual, del mismo Input_OKR. Valor acumulativo (último mes con dato). Un mes sin actual queda «—». Sin Metabase ni query.',
      f: 'okr_builder.py (MANUAL_KRS) · Input_OKR.' },
    'b2b2c|unique buyers': {
      t: 'Budget mensual de Input_OKR.',
      a: 'COUNT DISTINCT social_id de transacciones confirmadas del canal White Label. Mes cerrado = distinct real del mes. Mes en curso = últimos N días hasta ayer (N = días del mes), llevado al mes: valor × target del mes / target de los días de la ventana. Meses futuros = ratio UB/orders (últimos 6 meses cerrados) × orders del Run Rate.',
      f: 'daily_b2b2c_data.json (unique_buyers_total) ← daily_sync.py · data.analytics.mkt_users_fact_transactions; ub_rolling.py para el mes en curso.' },
    'b2b2c|existing account net revenues': {
      t: 'Budget = NR B2B2C contable (budget.json) − Hunting Budget.',
      a: 'NR B2B2C contable − Hunting proyectado. Mes cerrado = Actual; mes sin cierre = Run Rate. Abre por país. Meses sin cobertura del flag New/Existing no se emiten.',
      f: 'okr_h2_builder.py (~l. 164-235) · okr_builder.py (~l. 323-405).' },
    'b2b2c|hunting net revenue': {
      t: 'Budget = NR de cuentas con stage «New» del bloque okr_budget del Daily (raw.b2b_budget_gd).',
      a: 'Mes cerrado = NR «New» de los actuals del Daily. Mes proyectado = hunting_rr_override.json si existe; si no, el bloque okr_runrate (raw.b2brr_gd); si el mes no está, el budget. Mes en curso = MTD de actuals «New».',
      f: 'daily_b2b2c_data.json ← daily_sync.py · hunting_override.py.' },
    'b2b2c|operating contribution': {
      t: CONT_T + ' OC de B2B2C.',
      a: CONT_A + ' Abre por país.',
      f: 'okr_h2_builder.py · baseline_actuals+projections.json y budget.json.' }
  };

  function norm(s) {
    return String(s || '').toLowerCase().replace(/\s*\(estimado\)\s*/g, ' ').replace(/^op\.\s*contribution/, 'operating contribution')
      .replace(/^net revenue (api|html)( \((may|min)\))?$/, 'net revenue').replace(/^operating contribution (api|html) \((may|min)\)$/, 'operating contribution')
      .replace(/^new product growth (api|html)$/, 'new product growth').replace(/\s+/g, ' ').trim();
  }
  // Contexto: en la portada por columna (b2b2c, b2b, global); en las vistas por el título de la lámina.
  function ctxOf(el) {
    var ini = el.closest && el.closest('.ohk-ini');
    if (ini) { var all = Array.prototype.slice.call(document.querySelectorAll('#ohk .ohk-ini')); return ['b2b2c', 'b2b', 'global'][all.indexOf(ini)]; }
    var h = ((document.querySelector('#ohk .ohk-top h2') || {}).textContent || '');
    return /Globales/i.test(h) ? 'global' : /B2B2C/.test(h) ? 'b2b2c' : 'b2b';
  }
  // Para el nombre mostrado en el popover: la tabla de B2B mezcla Total/API/HTML, el detalle vale para los tres.
  function infoFor(el, label) { return C[ctxOf(el) + '|' + norm(label)] || null; }

  var css = document.createElement('style');
  css.textContent = [
    '.ohk-i{display:inline-block;width:14px;height:14px;margin-left:5px;border-radius:50%;border:1px solid #a78bfa;background:#f5f3ff;color:#6d28d9;font:italic 700 10px/12px Georgia,serif;text-align:center;cursor:pointer;vertical-align:middle;padding:0}',
    '.ohk-ini .ohk-i,.ohk-slide .ohk-i{background:rgba(255,255,255,.15);border-color:rgba(255,255,255,.6);color:#fff}',
    '.ohk-i:hover{background:#6d28d9;color:#fff}',
    '#ohkPop{position:fixed;z-index:2147483000;max-width:420px;background:#fff;color:#1f2937;border:1px solid #ddd6fe;border-radius:10px;box-shadow:0 8px 28px rgba(40,10,120,.25);padding:12px 14px;font:12px/1.4 Poppins,-apple-system,"Segoe UI",sans-serif;text-align:left;font-style:normal;text-transform:none;letter-spacing:0}',
    '#ohkPop b.t{display:block;font-size:13px;color:#3d00d1;margin-bottom:6px}',
    '#ohkPop .s{display:block;margin-top:6px}#ohkPop .s i{display:block;font-style:normal;font-weight:700;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#6b6b85}',
    '#ohkPop a.mb{display:block;margin-top:5px;color:#550fed;font-weight:600;text-decoration:underline;word-break:break-all}',
    '#ohkPop .c{margin-top:8px;padding-top:6px;border-top:1px solid #eee;color:#6b7280;font-size:11px}',
    '.ohk-lock{opacity:0;margin-left:8px;border:1px solid rgba(255,255,255,.5);background:rgba(255,255,255,.12);color:#fff;border-radius:99px;font:600 .8cqw Poppins,sans-serif;padding:.1cqw .6cqw;cursor:pointer;transition:opacity .15s}',
    '.ohk-map-select>b:hover .ohk-lock,.ohk-lock:focus,.ohk-lock.on{opacity:1}',
    '#ohkPw{position:fixed;inset:0;z-index:2147483001;background:rgba(10,5,40,.55);display:flex;align-items:center;justify-content:center;font-family:Poppins,-apple-system,"Segoe UI",sans-serif}',
    '#ohkPw form{background:#fff;color:#1f2937;border-radius:12px;padding:18px 20px;width:300px;box-shadow:0 12px 40px rgba(0,0,0,.35)}',
    '#ohkPw h3{margin:0 0 4px;font-size:15px;color:#3d00d1}#ohkPw p{margin:0 0 10px;font-size:12px;color:#6b6b85}',
    '#ohkPw input{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #d9ccff;border-radius:8px;font-size:14px}',
    '#ohkPw .e{color:#b91c1c;font-size:12px;min-height:16px;margin-top:6px}',
    '#ohkPw .b{display:flex;gap:8px;justify-content:flex-end;margin-top:8px}',
    '#ohkPw button{border:1px solid #d9ccff;background:#f5f2ff;color:#550fed;border-radius:99px;padding:6px 14px;font:600 12px Poppins,sans-serif;cursor:pointer}',
    '#ohkPw button.p{background:#550fed;color:#fff;border-color:#550fed}'
  ].join('');
  document.head.appendChild(css);

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function closePop() { var p = document.getElementById('ohkPop'); if (p) p.remove(); }
  function showPop(btn, label, d) {
    closePop();
    var p = document.createElement('div');
    p.id = 'ohkPop';
    p.innerHTML = '<b class="t">' + esc(label) + '</b>' + (d
      ? '<span class="s"><i>Target</i>' + esc(d.t) + '</span><span class="s"><i>Cómo se calcula el actual</i>' + esc(d.a) + '</span><span class="s"><i>Fuente / query</i>' + esc(d.f) + '</span>' + (d.l || []).map(function (k) { return '<a class="mb" href="' + esc(k[1]) + '" target="_blank" rel="noopener">🔗 ' + esc(k[0]) + '</a>'; }).join('')
      : '<span class="s">Todavía no hay detalle cargado para este KR.</span>') + '<div class="c">' + esc(COMMON) + '</div>';
    document.body.appendChild(p);
    var r = btn.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
    p.style.left = Math.max(8, Math.min(r.left, innerWidth - pw - 8)) + 'px';
    p.style.top = (r.bottom + 6 + ph > innerHeight ? Math.max(8, r.top - ph - 6) : r.bottom + 6) + 'px';
  }
  document.addEventListener('click', function (ev) { if (!ev.target.closest || !ev.target.closest('#ohkPop,.ohk-i')) closePop(); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closePop(); });

  function sha256(s) {
    if (!(window.crypto && crypto.subtle)) return Promise.reject(new Error('sin crypto'));
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  function setOn(v) {
    on = v;
    try { sessionStorage.setItem(KEY, v ? '1' : '0'); } catch (e) { /* sin storage */ }
    if (!v) { Array.prototype.forEach.call(document.querySelectorAll('.ohk-i'), function (n) { n.remove(); }); closePop(); }
    decorate();
  }
  function askPw() {
    if (document.getElementById('ohkPw')) return;
    var m = document.createElement('div');
    m.id = 'ohkPw';
    m.innerHTML = '<form><h3>Detalle de los KRs</h3><p>Ingresá la contraseña para ver cómo se calcula cada KR.</p>' +
      '<input type="password" autocomplete="off" aria-label="Contraseña"><div class="e"></div><div class="b"><button type="button" class="x">Cancelar</button><button type="submit" class="p">Entrar</button></div></form>';
    document.body.appendChild(m);
    var f = m.querySelector('form'), inp = m.querySelector('input'), err = m.querySelector('.e');
    inp.focus();
    m.querySelector('.x').onclick = function () { m.remove(); };
    m.onclick = function (ev) { if (ev.target === m) m.remove(); };
    f.onsubmit = function (ev) {
      ev.preventDefault();
      sha256(inp.value).then(function (h) {
        if (h === HASH) { m.remove(); setOn(true); } else { err.textContent = 'Contraseña incorrecta.'; inp.select(); }
      }, function () { err.textContent = 'Este navegador no puede validar la contraseña (hace falta HTTPS).'; });
    };
  }

  function addI(el, label) {
    if (el.querySelector(':scope > .ohk-i')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ohk-i';
    b.textContent = 'i';
    b.title = 'Cómo se calcula';
    b.setAttribute('aria-label', 'Cómo se calcula ' + label);
    b.onclick = function (ev) { ev.stopPropagation(); ev.preventDefault(); showPop(b, label, infoFor(el, label)); };
    el.appendChild(b);
  }
  var busy = false;
  function decorate() {
    if (busy) return;
    busy = true;
    try {
      // candado junto al título de la portada
      Array.prototype.forEach.call(document.querySelectorAll('#ohk .ohk-map-select > b'), function (b) {
        var l = b.querySelector('.ohk-lock');
        if (!l) {
          l = document.createElement('button');
          l.type = 'button';
          l.className = 'ohk-lock';
          l.onclick = function (ev) { ev.stopPropagation(); if (on) setOn(false); else askPw(); };
          b.appendChild(l);
        }
        l.classList.toggle('on', on);
        l.textContent = on ? '🔓 Detalle activo · salir' : '🔒 Detalle';
        l.title = on ? 'Ocultar el detalle de los KRs' : 'Ver el detalle de los KRs (con contraseña)';
      });
      if (!on) return;
      Array.prototype.forEach.call(document.querySelectorAll('#ohk .ohk-krs .r > span:first-child'), function (s) { addI(s, s.firstChild ? s.firstChild.textContent : s.textContent); });
      Array.prototype.forEach.call(document.querySelectorAll('#ohk table.okr-monthly tr.okr-kr > td:first-child'), function (td) { addI(td, td.firstChild ? td.firstChild.textContent : td.textContent); });
      Array.prototype.forEach.call(document.querySelectorAll('#ohk .st-box .st-badge'), function (s) { addI(s, s.firstChild ? s.firstChild.textContent.trim() : s.textContent.trim()); });
    } finally { busy = false; }
  }
  var timer = null;
  new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(decorate, 80); })
    .observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', decorate);
})();
