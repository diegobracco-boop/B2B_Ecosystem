/* Caja "Filtrar…" compartida (2026-12-07, Diego): la misma idea que la barra "Filtrar…" del P&L Dashboard (public/hub-layout.js),
 * para los tableros que no la tenían (Daily, P&L Managerial, P&L Accounting). Se escribe en lenguaje libre ("brasil hoteles api",
 * "sin brasil", "html", "limpiar"); mientras se escribe se ve lo que entendió; Enter aplica y Esc cancela. También aplica el ?q= que
 * manda el buscador de la portada (public/portal-ask.js), una sola vez, cuando el tablero terminó de cargar.
 *
 * Usa el diccionario compartido (public/filter-aliases.js, window.OwniaFilters) y el intérprete de la portada (window.PortalAsk, para
 * sacar el relleno y corregir el dictado): cargar los dos antes que este archivo. Filtra LoB, canal (API / HTML), países y producto;
 * período y comparación se eligen en cada tablero (el preview lo avisa).
 *
 *   OwniaFilterBox.mount({
 *     host: function () { return elemento },      // dónde va la caja (se reintenta hasta que exista)
 *     before: function () { return elemento },    // opcional: se inserta antes de este hijo del host
 *     ready: function () { return bool },         // el tablero ya cargó (para el ?q= de la portada)
 *     apply: function (sel) { … },                // aplica { lob, canal, paises, paisNot, producto, clear } (lo hace cada tablero)
 *     examples: ['…'], placeholder: '…', cls: '…' // opcionales
 *   })
 *   OwniaFilterBox.parse(texto) → sel (+ items para el preview, ignored, unknown)
 *   OwniaFilterBox.pick(opciones, 'pais' | 'producto', clave) → las opciones del tablero que corresponden a esa clave del diccionario
 *   OwniaFilterBox.paises(opciones, sel) → países elegidos entre las opciones (null = no se pidió país)
 */
(function () {
  'use strict';
  var W = window;
  if (W.OwniaFilterBox) return;
  var HISPA = ['Argentina', 'Chile', 'Colombia', 'Peru', 'Ecuador'];
  var DIM = { pais: 'País', paisNot: 'Sin', lob: 'Negocio', canal: 'Canal', producto: 'Producto', partner: 'Partner', comp: 'Proyección', gran: 'Período gráficos', tbl: 'Período tablas' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function norm(s) { return W.OwniaFilters ? W.OwniaFilters.normalize(s) : String(s || '').toLowerCase().trim(); }

  // Opciones del tablero que corresponden a una clave del diccionario: la clave o cualquiera de sus sinónimos ("Globales" toma
  // Other Countries, USA, Uruguay…; "hoteles" toma Hotels / Hoteles).
  function pick(options, dim, key) {
    var A = (W.OwniaFilters && W.OwniaFilters.aliases[dim]) || {};
    var syn = (A[key] || []).concat([key]).map(norm);
    return (options || []).filter(function (o) { return syn.indexOf(norm(o)) >= 0; });
  }
  function paises(options, sel) {
    if (!sel.paises.length && !sel.paisNot.length) return null;
    var inc = [];
    if (sel.paises.length) sel.paises.forEach(function (k) { pick(options, 'pais', k).forEach(function (o) { if (inc.indexOf(o) < 0) inc.push(o); }); });
    // "sin brasil" = todos los países menos Brasil; RG (OPS + RG, ajuste regional) no es un país: entra solo si se pide
    else { var rg = pick(options, 'pais', 'RG'); inc = (options || []).filter(function (o) { return rg.indexOf(o) < 0; }); }
    var exc = [];
    sel.paisNot.forEach(function (k) { exc = exc.concat(pick(options, 'pais', k)); });
    return inc.filter(function (o) { return exc.indexOf(o) < 0; });
  }

  function parse(text) {
    var F = W.OwniaFilters, A = W.PortalAsk;
    var sel = { lob: null, canal: null, paises: [], paisNot: [], producto: null, clear: false, items: [], ignored: [], unknown: [], away: false };
    if (!F || !norm(text)) return sel;
    var a = A ? A.parse(text) : null;
    var r = F.parse(a ? a.filterText : text);
    sel.unknown = (a ? a.unknown : r.unknown).slice();
    if (a) {
      // El intérprete no pasa "limpiar" en filterText; "api" lo toma como tema (el one pager): acá es el canal.
      F.parse(A.fixVoice(text)).matches.forEach(function (m) { if (m.dim === 'accion') r.matches.push(m); });
      a.topics.forEach(function (t) {
        if (t === 'api') r.matches.push({ dim: 'canal', value: 'may', label: 'API', text: 'api' });
        else if (t !== 'run_rate') sel.away = true;
      });
      if (a.topics.indexOf('run_rate') >= 0) sel.ignored.push('Comparación (vs Run Rate)');
    }
    r.matches.forEach(function (m) {
      if (m.dim === 'accion') { sel.clear = true; sel.items.push({ dim: 'accion', label: 'Quitar filtros de país y producto' }); return; }
      if (m.dim === 'pais' || m.dim === 'grupo') {
        var list = m.dim === 'grupo' ? HISPA : [m.value];
        list.forEach(function (c) { (m.not ? sel.paisNot : sel.paises).push(c); });
        sel.items.push({ dim: m.not ? 'paisNot' : 'pais', label: m.label });
        return;
      }
      if (m.dim === 'lob') { sel.lob = m.value; sel.items.push({ dim: 'lob', label: m.label }); return; }
      if (m.dim === 'canal') { sel.canal = m.value; sel.items.push({ dim: 'canal', label: m.label }); return; }
      if (m.dim === 'producto') { sel.producto = m.value; sel.items.push({ dim: 'producto', label: m.label }); return; }
      var dimLbl = { periodo: 'Período', goal: 'Comparación', baseline: 'Base' }[m.dim];
      sel.ignored.push(dimLbl ? dimLbl + ' (' + (m.text || m.label) + ')' : (m.text || m.label));
    });
    return sel;
  }
  function hasAny(sel) { return !!(sel.lob || sel.canal || sel.paises.length || sel.paisNot.length || sel.producto || sel.clear || (sel.extra && Object.keys(sel.extra).length)); }

  function preview(text, examples, parseFn, help) {
    if (!norm(text)) {
      return '<div>' + esc(help || 'Escribí país, negocio (B2B, B2B2C, API, HTML) o producto.') + '</div>' +
        '<div class="ofb-hint">Probá: ' + (examples || []).map(function (e) { return '<span class="ofb-ex">' + esc(e) + '</span>'; }).join('') + '</div>';
    }
    var sel = (parseFn || parse)(text), seen = {};
    var chips = sel.items.filter(function (it) { var k = it.dim + '|' + it.label; if (seen[k]) return false; return (seen[k] = true); })
      .map(function (it) { return it.dim === 'accion' ? '<span class="ofb-chip">' + esc(it.label) + '</span>' : '<span class="ofb-chip"><i>' + esc(DIM[it.dim] || it.dim) + '</i>' + esc(it.label) + '</span>'; }).join('');
    return (chips ? '<div class="ofb-chips">' + chips + '</div>' : sel.away ? '' : '<div>No reconocí ningún filtro.</div>') +
      (sel.away ? '<div class="ofb-bad">Eso es otro tablero: buscalo desde Home.</div>' : '') +
      (sel.ignored.length ? '<div class="ofb-bad">Acá se elige en el tablero: ' + esc(sel.ignored.join(', ')) + '</div>' : '') +
      (sel.unknown.length ? '<div class="ofb-bad">No usé: ' + esc(sel.unknown.join(', ')) + '</div>' : '') +
      (chips ? '<div class="ofb-hint">Enter para aplicar · Esc para cancelar</div>' : '');
  }

  var css = document.createElement('style');
  css.textContent = [
    '.ofb{position:relative;display:inline-flex;align-items:center;font-family:inherit;z-index:40}',
    '.ofb input{width:210px;max-width:40vw;box-sizing:border-box;border:1px solid rgba(128,128,150,.45);border-radius:999px;padding:6px 12px 6px 30px;',
    '  font-size:12px;font-weight:500;font-family:inherit;color:inherit;background:rgba(128,128,150,.10) url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'14\' height=\'14\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%23888\' stroke-width=\'2.4\' stroke-linecap=\'round\'%3E%3Ccircle cx=\'11\' cy=\'11\' r=\'7\'/%3E%3Cpath d=\'M20 20l-3.5-3.5\'/%3E%3C/svg%3E") no-repeat 10px 50%;outline:none}',
    '.ofb input::placeholder{color:inherit;opacity:.6}',
    '.ofb input:focus{border-color:#7C3AED;box-shadow:0 0 0 3px rgba(124,58,237,.18)}',
    '.ofb-pop{display:none;position:absolute;top:calc(100% + 6px);left:0;min-width:300px;max-width:420px;background:#fff;color:#1d1b29;',
    '  border:1px solid #e3def3;border-radius:12px;box-shadow:0 10px 30px rgba(20,10,60,.18);padding:10px 12px;font-size:12px;line-height:1.45;text-align:left}',
    '.ofb.open .ofb-pop{display:block}',
    '.ofb-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:4px}',
    '.ofb-chip{display:inline-flex;align-items:center;gap:5px;background:#f1ecff;color:#4c1d95;border-radius:999px;padding:3px 10px;font-weight:600}',
    '.ofb-chip i{font-style:normal;font-weight:500;color:#7c6aa8}',
    '.ofb-bad{color:#b45309;margin-top:4px}',
    '.ofb-hint{color:#6e6e80;margin-top:6px}',
    '.ofb-ex{display:inline-block;margin:4px 4px 0 0;padding:2px 9px;border-radius:999px;background:#f3f1f8;color:#4c1d95;cursor:pointer}',
    '.ofb-ex:hover{background:#e7e0fb}',
  ].join('\n');
  (document.head || document.documentElement).appendChild(css);

  // Espera una condición (sondeo cada 400 ms, hasta ~5 min) y corre fn una vez.
  function when(cond, fn, n) {
    var ok = false;
    try { ok = !!cond(); } catch (e) { ok = false; }
    if (ok) return fn();
    if ((n || 0) > 750) return;
    setTimeout(function () { when(cond, fn, (n || 0) + 1); }, 400);
  }

  function mount(o) {
    var box = document.createElement('div');
    box.className = 'ofb' + (o.cls ? ' ' + o.cls : '');
    box.innerHTML = '<input type="search" autocomplete="off" spellcheck="false" aria-label="Filtrar escribiendo" placeholder="' +
      esc(o.placeholder || 'Filtrar… brasil hoteles api') + '"><div class="ofb-pop" role="status" aria-live="polite"></div>';
    var input = box.querySelector('input'), pop = box.querySelector('.ofb-pop');
    // o.pre(texto) → { text, items, extra }: el tablero saca del texto lo suyo (partner, período, proyección) antes del diccionario compartido
    function parseX(text) {
      var x = o.pre ? o.pre(text) : null;
      var sel = parse(x ? x.text : text);
      if (x) { sel.extra = x.extra; sel.items = sel.items.concat(x.items); }
      return sel;
    }
    var show = function () { pop.innerHTML = preview(input.value, o.examples || ['brasil hoteles', 'api', 'html sin brasil', 'globales', 'limpiar'], parseX, o.help); box.classList.add('open'); };
    function run() {
      var sel = parseX(input.value);
      if (!hasAny(sel)) return show();
      input.value = '';
      input.blur();
      box.classList.remove('open');
      try { o.apply(sel); } catch (e) { if (W.console) console.error('[filtrar]', e); }
    }
    input.addEventListener('focus', show);
    input.addEventListener('input', show);
    input.addEventListener('blur', function () { setTimeout(function () { box.classList.remove('open'); }, 150); });
    input.addEventListener('keydown', function (ev) {
      ev.stopPropagation();   // los atajos de teclado del tablero no aplican mientras se escribe
      if (ev.key === 'Escape') { input.value = ''; input.blur(); box.classList.remove('open'); }
      if (ev.key === 'Enter') { ev.preventDefault(); run(); }
    });
    pop.addEventListener('mousedown', function (ev) {
      var ex = ev.target.closest('.ofb-ex');
      if (!ex) return;
      ev.preventDefault();
      input.value = ex.textContent;
      show();
    });
    when(function () { return o.host(); }, function () {
      var host = o.host(), ref = o.before ? o.before() : null;
      if (ref && ref.parentNode === host) host.insertBefore(box, ref); else host.appendChild(box);
    });
    // ?q= del buscador de la portada: una vez, con el tablero cargado
    var q = null;
    try { q = new URLSearchParams(W.location.search).get('q'); } catch (e) { q = null; }
    if (q) when(function () { return !o.ready || o.ready(); }, function () {
      var sel = parseX(q);
      if (hasAny(sel)) { try { o.apply(sel); } catch (e) { if (W.console) console.error('[filtrar ?q]', e); } }
    });
    return box;
  }

  W.OwniaFilterBox = { mount: mount, parse: parse, pick: pick, paises: paises, when: when };
})();
