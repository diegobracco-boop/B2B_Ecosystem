/* Menú de mapas estratégicos de Despegar en TODAS las páginas del B2B Ecosystem (2026-12-02, pedido de antonella.difranco).
 * Lo inyecta server/index.js en cada módulo de Apps Script (después de nav.js) y server/index-page.js en las páginas propias (shell()).
 * El HTML de Apps Script no se toca.
 *
 * Un ▾ junto al logo de Despegar de cada página abre el desplegable (mismo contenido y comportamiento que el del mapa de Despegar,
 * #mapMenu / .ab-map-menu de /strategic-map/fy2027/h2): ninguna de estas páginas es un mapa, así que todos son links (target="_top"): Despegar, Finance, B2C y
 * B2B (el B2B Strategic Map, /b2b-ecosystem/krs). En el propio B2B Strategic Map el actual va primero como texto con ✓ (public/hub-krs.js). Cierra con click afuera o Esc (con scroll o resize se reposiciona).
 *  - Donde ya hay logo de Despegar (.topbar-logo del menú y del Daily, .fx-logo de Presentaciones, <img alt="Despegar"> del P&L Dashboard):
 *    el ▾ va pegado a ese logo y el click en el logo o en el ▾ abre el menú.
 *  - Donde no hay logo (P&L Accounting / Managerial, OKR, FVM Negativo, Manual, Daily Tracker): se agrega el logo oficial de Despegar
 *    (blanco o violeta según el fondo del header) con el ▾ al principio del header.
 *  - Páginas embebidas (iframes) no lo llevan: ya lo tiene la de afuera. El B2B Strategic Map (/krs) tiene su propio menú (public/hub-krs.js).
 * El menú se dibuja en <body> con position: fixed (no lo recorta ningún header ni queda tapado por otras capas).
 */
(function () {
  'use strict';
  if (window.top !== window) return;
  if (/\/krs\/?$/.test(location.pathname) || document.getElementById('ohkMapMenu')) return;

  var LOGO = { white: 'data:image/png;base64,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', purple: 'data:image/png;base64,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' };
  var MAPS = [
    ['Despegar', 'https://ownia.despegar.io/strategic-map/fy2027/h2'],
    ['Finance', 'https://ownia.despegar.io/strategic-map/fy2027/h2/finance'],
    ['B2C', 'https://ownia.despegar.io/mapa-hispa-br'],
    ['B2B', 'https://ownia.despegar.io/b2b-ecosystem/krs'],   // el B2B Strategic Map (public/hub-krs.js)
  ];
  var menu = null, triggers = [], current = null;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function css() {
    var st = document.createElement('style');
    st.id = 'om-css';
    st.textContent = [
      '.om-caret{display:inline-block;cursor:pointer;user-select:none;font-size:13px;line-height:1;opacity:.85;margin-left:4px;padding:3px 4px;border-radius:6px;color:inherit;vertical-align:middle}',
      '.om-caret:hover,.om-caret:focus-visible{opacity:1;background:rgba(127,127,127,.22);outline:none}',
      '.om-wm{display:inline-flex;align-items:center;flex:none;margin-right:16px;cursor:pointer;vertical-align:middle}',
      '.om-wm img{display:block;height:22px;width:auto}',
      '.om-menu{position:fixed;display:none;min-width:230px;max-width:calc(100vw - 16px);padding:4px 0;overflow:hidden;z-index:2147483000;',
      '  background:#1b0d66;border:1px solid rgba(167,128,255,.45);border-radius:12px;box-shadow:0 12px 32px rgba(10,5,50,.5);',
      '  font-family:Poppins,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}',
      '.om-menu.open{display:block}',
      '.om-item{display:block;padding:10px 16px;font-size:13.5px;font-weight:600;line-height:1.2;color:#fff;text-decoration:none;white-space:nowrap;cursor:pointer}',
      'a.om-item:hover,a.om-item:focus-visible{background:rgba(167,128,255,.22);outline:none}',
      '.om-active{color:rgba(255,255,255,.65);cursor:default}',
    ].join('\n');
    document.head.appendChild(st);
  }

  function ensureMenu() {
    if (menu) return menu;
    menu = document.createElement('div');
    menu.id = 'omMapMenu';
    menu.className = 'om-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = MAPS.map(function (m) { return '<a class="om-item" role="menuitem" target="_top" href="' + esc(m[1]) + '">' + esc(m[0]) + '</a>'; }).join('');
    document.body.appendChild(menu);
    menu.addEventListener('click', function (ev) { ev.stopPropagation(); });
    document.addEventListener('click', closeMenu);
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeMenu(); });
    window.addEventListener('resize', reposition);   // si la página se mueve o cambia de tamaño, el menú sigue pegado al logo
    window.addEventListener('scroll', reposition, true);
    return menu;
  }
  function reposition() {
    if (!menu || !current || !menu.classList.contains('open')) return;
    var r = current.getBoundingClientRect(), w = menu.offsetWidth || 230;
    menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - Math.max(w, 230) - 8)) + 'px';
    menu.style.top = Math.round(r.bottom + 8) + 'px';
  }
  function closeMenu() {
    current = null;
    if (menu) menu.classList.remove('open');
    triggers.forEach(function (t) { t.setAttribute('aria-expanded', 'false'); });
  }
  function toggleMenu(ev, anchor) {
    ev.stopPropagation();
    ev.preventDefault();
    ensureMenu();
    if (menu.classList.contains('open')) return closeMenu();
    current = anchor;
    menu.classList.add('open');
    reposition();
    triggers.forEach(function (t) { t.setAttribute('aria-expanded', 'true'); });
  }

  function makeCaret() {
    var c = document.createElement('span');
    c.className = 'om-caret';
    c.textContent = '▾';
    c.setAttribute('role', 'button');
    c.setAttribute('tabindex', '0');
    c.setAttribute('aria-haspopup', 'true');
    c.setAttribute('aria-expanded', 'false');
    c.setAttribute('aria-label', 'Mapas de Despegar');
    c.title = 'Mapas de Despegar';
    triggers.push(c);
    return c;
  }
  function wire(clickEls, anchor, caret) {
    clickEls.forEach(function (el) { el.addEventListener('click', function (ev) { toggleMenu(ev, anchor); }); });
    caret.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') toggleMenu(ev, anchor); });
  }

  // ¿El fondo del header es oscuro? (para elegir el logo blanco o violeta)
  function isDark(el) {
    function lum(m) { return (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255; }
    while (el && el.nodeType === 1) {
      var cs = getComputedStyle(el), m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(cs.backgroundColor);
      if (m && (m[4] === undefined || +m[4] > 0.3)) return lum(m) < 0.55;
      var g = /gradient\([^)]*?rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(cs.backgroundImage);
      if (g) return lum(g) < 0.55;
      el = el.parentElement;
    }
    return false;
  }

  // 1) Logo de Despegar que ya existe en la página: el ▾ va pegado a ese logo.
  function mountOnLogo() {
    var el = document.querySelector('.topbar-logo, .fx-logo');
    var abs = false;
    if (!el) { el = document.querySelector('header > img[alt="Despegar"]'); abs = !!el; }
    if (!el || !el.parentNode) return false;
    var caret = makeCaret();
    el.parentNode.insertBefore(caret, el.nextSibling);
    el.style.cursor = 'pointer';
    if (abs) {   // el logo del P&L Dashboard está posicionado en absoluto: el ▾ lo acompaña
      var place = function () {
        caret.style.position = 'absolute';
        caret.style.left = (el.offsetLeft + el.offsetWidth + 2) + 'px';
        caret.style.top = (el.offsetTop + el.offsetHeight / 2) + 'px';
        caret.style.transform = 'translateY(-50%)';
        caret.style.zIndex = '3';
        caret.style.color = '#fff';
      };
      place();
      if (!el.complete) el.addEventListener('load', place);
      window.addEventListener('resize', place);
    }
    wire([el, caret], el, caret);
    return true;
  }

  // 2) Página sin logo: se agrega el logo oficial con el ▾ al principio del header.
  function mountNewLogo() {
    var host = document.querySelector('.sidebar-logo') || document.querySelector('header') || document.querySelector('.header') || document.querySelector('.topbar');
    if (!host) return false;
    var wm = document.createElement('span');
    wm.className = 'om-wm';
    wm.setAttribute('aria-label', 'Despegar');
    wm.innerHTML = '<img alt="Despegar" src="' + (isDark(host) ? LOGO.white : LOGO.purple) + '">';
    var caret = makeCaret();
    wm.appendChild(caret);
    if (host.classList.contains('sidebar-logo')) wm.style.margin = '0 0 8px';
    host.insertBefore(wm, host.firstChild);
    wire([wm], wm, caret);
    return true;
  }

  function mount() {
    if (document.getElementById('om-css')) return true;
    if (!document.body) return false;
    var probe = document.querySelector('.topbar-logo, .fx-logo, header > img[alt="Despegar"], .sidebar-logo, header, .header, .topbar');
    if (!probe) return false;
    css();
    return mountOnLogo() || mountNewLogo();
  }

  function start() {
    if (mount()) return;
    var tries = 0, mo = new MutationObserver(function () { if (mount() || ++tries > 200) mo.disconnect(); });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 15000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
