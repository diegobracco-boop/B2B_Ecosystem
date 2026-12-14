/* Daily B2B Tracker en Ownia: botón "📸 Capturas semanales" (2026-12-14), al lado de "📋 Weekly B2B-MAY". Lo inyecta server/index.js en el
 * Daily (`layout` en server/modules.js): en Apps Script no existe. El HTML del Tracker no se toca.
 *
 * El trabajo lo hace el servidor (server/capturas-job.js): saca 5 capturas con un Chromium propio y las sube a Drive, en una carpeta por fecha.
 * Acá solo se lanza (POST <base>/capturas) y se muestra el estado (corriendo / listo con link a la carpeta / error). El botón aparece solo si
 * GET <base>/capturas responde 200, es decir, para el equipo B2B.
 */
(function () {
  'use strict';
  var BASE = (document.currentScript && document.currentScript.src || '').replace(/\/_gas\/layout\/.*$/, '');
  if (!BASE) return;
  var URL_ = BASE + '/capturas';
  var btn, info, timer = null;

  function api(method) {
    var init = { method: method, credentials: 'same-origin', cache: 'no-store' };
    if (method === 'POST') { init.headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'google.script.run' }; init.body = '{}'; }
    return fetch(URL_, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
    });
  }
  function hora(iso) {
    try { return new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
  }
  function link(url) {
    var a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Ver carpeta';
    a.style.cssText = 'color:#fff;font-weight:600;margin-left:6px;text-decoration:underline';
    return a;
  }
  function pintar(st) {
    info.textContent = ''; info.style.color = 'rgba(255,255,255,.85)'; info.title = '';
    var corriendo = st.state === 'running';
    btn.disabled = corriendo;
    btn.textContent = corriendo ? '📸 Capturando…' : '📸 Capturas semanales';
    btn.title = 'Saca 5 capturas (Status KRs H2 · HTML, NR y FVM RI · HTML, Tablas RI · HTML y Weekly B2B HTML) y las sube a Drive' +
      (st.programada ? '. Automáticas: ' + st.programada : '');
    if (corriendo) info.textContent = (st.paso || 'Corriendo') + ' (' + (st.hechas || 0) + '/' + (st.total || 5) + ')';
    else if (st.state === 'ok') { info.style.color = '#bbf7d0'; info.textContent = '✓ ' + hora(st.finishedAt); if (st.carpetaUrl) info.appendChild(link(st.carpetaUrl)); }
    else if (st.state === 'error') {
      info.style.color = '#fecaca'; info.title = st.error || '';
      info.textContent = '✗ ' + String(st.error || 'Error').slice(0, 90) + (String(st.error || '').length > 90 ? '…' : '');
      if (st.carpetaUrl) info.appendChild(link(st.carpetaUrl));
    }
    if (corriendo && !timer) timer = setInterval(refrescar, 4000);
    if (!corriendo && timer) { clearInterval(timer); timer = null; }
  }
  function refrescar() { api('GET').then(function (r) { if (r.ok) pintar(r.j); }).catch(function () { /* reintenta en el próximo tick */ }); }
  function lanzar() {
    btn.disabled = true;
    api('POST').then(function (r) {
      if (r.ok) return pintar(r.j);
      btn.disabled = false;
      info.style.color = '#fecaca'; info.textContent = '✗ ' + (r.j.error || ('Error ' + r.status));
    }).catch(function (e) { btn.disabled = false; info.style.color = '#fecaca'; info.textContent = '✗ ' + (e && e.message || e); });
  }

  function init() {
    var anchor = document.getElementById('slidesModeBtn');
    if (!anchor || typeof window._captureAllSlides !== 'function' || document.getElementById('capturasBtn')) return;
    try { if (window.frameElement && window.frameElement.getAttribute('aria-hidden') === 'true') return; } catch (e) { /* otro origen */ }   // copia oculta del Weekly
    if (navigator.webdriver) return;   // el propio Chromium de las capturas
    api('GET').then(function (r) {
      if (!r.ok || document.getElementById('capturasBtn')) return;   // no es del equipo B2B: sin botón
      var wrap = document.createElement('span');
      wrap.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin-left:8px';
      btn = document.createElement('button');
      btn.className = 'slides-mode-btn'; btn.id = 'capturasBtn'; btn.type = 'button'; btn.style.whiteSpace = 'nowrap';
      btn.onclick = lanzar;
      info = document.createElement('span');
      info.style.cssText = 'font-size:12px;max-width:420px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      wrap.appendChild(btn); wrap.appendChild(info);
      var weekly = document.getElementById('weeklyBtn');
      var after = weekly && weekly.parentNode && weekly.parentNode.parentNode === anchor.parentNode ? weekly.parentNode : anchor;
      after.parentNode.insertBefore(wrap, after.nextSibling);
      pintar(r.j);
    }).catch(function () { /* sin botón */ });
  }
  // Después del botón del Weekly (daily-tracker-weekly.js también arranca en 'load'): un tick más tarde.
  if (document.readyState === 'complete') setTimeout(init, 0); else window.addEventListener('load', function () { setTimeout(init, 0); });
})();
