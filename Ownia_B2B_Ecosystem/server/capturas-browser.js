// Navegador de las capturas semanales (capturas-job.js): Chromium headless (playwright-core + el chromium de Debian, ver Dockerfile) que abre
// esta misma app en http://127.0.0.1:PORT. El header de identidad va solo en los pedidos a la app (no a los CDN de fuentes / librerías).
// Período (`periodo`, ver semanaCerrada en capturas-job.js): la última semana cerrada (lunes a domingo) y el mes de su domingo.
//
// - Tracker (?view=tracker&organic=1&coibr=excl, los defaults): espera los datos y el Organic, elige el mes del período en los filtros de
//   mes (#filterMonth, #filterMonthKRs y el de KRs H2, #filterMonthKRsH2), entra al modo Slides, va a cada slide por su título en
//   SLIDE_ORDER (_goToSlide; las "· HTML" fijan el canal), reajusta letra / zoom como el export de Slides (_fitSlideTables, _fitKrSlide,
//   _fitBarsPivot) y saca captura del elemento #slideContent (1280×720 a escala 2 = 2560×1440).
// - Weekly (solapa Weekly del Daily, ?tab=weekly, tema claro): pestaña "B2B HTML" (Agencias afiliadas), Gestion Date, Organic; saca los
//   bloques de `excluir` (Globales) y captura la tabla semanal (5 semanas + vs L4W). Falla si la última semana no es la del período.
// Una captura que falla no corta las demás: vuelve { error }. El navegador se cierra siempre (también si se aborta por tiempo).
//
// Fuentes: el Tracker pide 'Segoe UI' y el Daily Poppins (web font). En Linux no hay Segoe UI: el Dockerfile instala Open Sans con un alias
// de fontconfig ('Segoe UI' → Open Sans) y DejaVu (▶ ▲ ▼); sin eso Chromium caía a Liberation Sans y los ▶ salían como emoji naranja.
const VIEW = { width: 1480, height: 790 };   // #slideContent = min((alto - 70) * 16/9, ancho - 20) → 1280 × 720
const SCALE = 2;   // 2560×1440: nítido al pegarlo en Slides (con 1,5 se veía borroso)
const LOAD_MS = 5 * 60 * 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errMsg = (e) => String((e && e.message) || e).split('\n')[0].slice(0, 300);

async function esperar(page, fn, arg, what) {
  const h = await page.waitForFunction(fn, arg, { timeout: LOAD_MS, polling: 1000 }).catch((e) => { throw new Error(`no cargó ${what} (${errMsg(e)})`); });
  const v = await h.jsonValue();
  if (typeof v === 'string' && v.startsWith('error:')) throw new Error(`${what}: ${v.slice(6)}`);
  return v;
}

async function abrirTracker(ctx, baseUrl, periodo, log) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log({ level: 'warn', msg: 'capturas: error en el Tracker', error: errMsg(e) }));
  await page.goto(`${baseUrl}/daily?view=tracker&organic=1&coibr=excl`, { waitUntil: 'load', timeout: LOAD_MS });
  /* global rawData, trkOrganic, fxTbl, orgErr, okrH2Data, _isSlidesMode, toggleSlidesMode, _ensureSlidesDataLoaded, SLIDE_ORDER, _goToSlide,
     _fitSlideTables, _fitKrSlide, _fitBarsPivot, Chart */
  await esperar(page, () => {
    const eb = document.getElementById('errorBox');
    if (eb && eb.style.display === 'block') return 'error:' + eb.textContent;
    if (typeof _goToSlide !== 'function' || typeof rawData === 'undefined' || !rawData) return false;
    if (orgErr) return 'error:Organic: ' + orgErr;
    return trkOrganic && fxTbl ? 'ok' : false;
  }, null, 'el Tracker');
  // KRs H2: su JSON llega aparte (si no llega, el Tracker usa el principal).
  await page.waitForFunction(() => typeof okrH2Data !== 'undefined' && okrH2Data !== null, null, { timeout: 30000, polling: 500 }).catch(() => {});
  // Mes del período en los tres filtros de mes (Tracker, KRs H1 y KRs H2); cada slide lo lee al dibujarse (_goToSlide → render).
  await page.evaluate((mes) => {
    ['filterMonth', 'filterMonthKRs', 'filterMonthKRsH2'].forEach((id) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      if (![...sel.options].some((o) => o.value === mes)) throw new Error(`el Tracker no tiene datos de ${mes} (filtro ${id})`);
      sel.value = mes;
    });
  }, periodo.mes);
  await page.addStyleTag({ content: '#slideContent{box-shadow:none!important;border-radius:0!important}#slideCover{border-radius:0!important}' });
  await page.evaluate(async () => {
    if (window.Chart) Chart.defaults.animation = false;
    if (!_isSlidesMode) toggleSlidesMode();
    for (let k = 0; ; k++) {   // espera hasta 12 s por vuelta y tira error si todavía carga
      try { await _ensureSlidesDataLoaded(); break; } catch (e) { if (k >= 4) throw e; }
    }
  });
  return page;
}

async function capturaTracker(page, title) {
  await page.evaluate((t) => {
    const i = SLIDE_ORDER.findIndex((s) => s.title === t);
    if (i < 0) throw new Error(`el Tracker no tiene la slide "${t}"`);
    _goToSlide(i);
  }, title);
  await sleep(1500);   // layout + charts
  await page.evaluate(() => {
    ['tablesContent', 'splitContent'].forEach((id) => { const c = document.getElementById(id); if (c && c.classList.contains('visible')) _fitSlideTables(c); });
    const kr = document.querySelector('#agenciasContent.visible, #agenciasH2Content.visible, #globalesContent.visible');
    if (kr) _fitKrSlide(kr);
    const main = document.getElementById('mainContent');
    if (main && main.classList.contains('visible') && typeof _fitBarsPivot === 'function') _fitBarsPivot();
  });
  await sleep(500);
  return page.locator('#slideContent').screenshot({ type: 'png', animations: 'disabled', timeout: 60000 });
}

// Solapa Weekly del Daily (dashboard.html + public/daily-ceo-weekly.js, que agrega las pestañas "B2B API" / "B2B HTML"), en tema claro.
// `w` = { canal, vista, excluir }: canal del Weekly ('Agencias afiliadas' = pestaña B2B HTML), vista 'GD' | 'RI', bloques de país a sacar.
async function capturaWeekly(ctx, baseUrl, w, periodo, log) {
  const page = await ctx.newPage();
  try {
    page.on('pageerror', (e) => log({ level: 'warn', msg: 'capturas: error en el Weekly', error: errMsg(e) }));
    await page.addInitScript(() => { try { localStorage.setItem('dash-theme', 'light'); } catch (e) { /* sin storage */ } });
    await page.goto(`${baseUrl}/daily?tab=weekly`, { waitUntil: 'load', timeout: LOAD_MS });
    /* global _dlOrganic, _fxTbl, _orgError_, _wsLoadData, _wsSwitchLob, _wsSwitchView, _wsRender, _wsCache, _wsKey_, _orgTargetWeekly_,
       _exCoiBr, applyTheme */
    // Organic YES (el Daily lo prende al cargar): sin la tabla de TC, el Weekly saldría nominal.
    await esperar(page, () => {
      if (typeof _orgError_ !== 'undefined' && _orgError_) return 'error:Organic: ' + _orgError_;
      if (typeof _wsSwitchLob !== 'function' || !document.getElementById('ws-tab-html')) return false;
      return _dlOrganic && _fxTbl ? 'ok' : false;
    }, null, 'el Daily');
    // Saca los bloques de `excluir` de la tabla semanal (Globales no tiene filtro: se filtran las filas antes de dibujar, como RG en
    // daily-ceo-weekly.js; el TOTAL los sigue incluyendo).
    await page.evaluate((excluir) => {
      const fuera = new Set(excluir.map((g) => g.toLowerCase()));
      const orig = window._wsRenderWeekly;
      window._wsRenderWeekly = function (d, theadId, tbodyId) {
        if (d && d.rows) d = Object.assign({}, d, { rows: d.rows.filter((r) => !fuera.has(String(r.group).toLowerCase())) });
        return orig.call(this, d, theadId, tbodyId);
      };
      if (document.documentElement.getAttribute('data-theme') !== 'light') applyTheme('light');
      if (window.Chart) window.Chart.defaults.animation = false;
    }, w.excluir || []);
    // Pestaña del canal (B2B HTML / B2B API) y vista; cada cambio pide los datos de nuevo (_wsLoadData, con caché por clave).
    const key = await page.evaluate((x) => {
      const tab = { 'Agencias afiliadas': 'ws-tab-html', API: 'ws-tab-api' }[x.canal];
      if (!tab) throw new Error(`canal del Weekly desconocido: ${x.canal}`);
      document.getElementById(tab).click();
      if (x.vista && x.vista !== window._wsView) _wsSwitchView(x.vista);
      return _wsKey_('B2B', x.vista || 'GD', _orgTargetWeekly_(), x.canal);
    }, w);
    await esperar(page, (k) => {
      const eb = document.getElementById('ws-error-box');
      if (eb && eb.style.display === 'block') return 'error:' + eb.textContent;
      return _wsCache[k] ? 'ok' : false;
    }, key, 'el Weekly');
    await sleep(1500);   // otro pedido del Weekly (el de antes del canal) que llegue tarde redibuja: se vuelve a dibujar el pedido
    const r = await page.evaluate((k) => {
      _wsRender(_wsCache[k]);
      const ths = [...document.querySelectorAll('#ws-thead th')].map((th) => th.textContent.trim());
      const grupos = [...document.querySelectorAll('#ws-tbody .ws-country-label')].map((e) => e.textContent.trim());
      return { ths, grupos, titulo: document.getElementById('ws-weekly-title').textContent };
    }, key);
    const semanas = r.ths.filter((t) => /^W\d+$/.test(t));
    const ultima = semanas.length ? Number(semanas[semanas.length - 1].slice(1)) : null;
    if (ultima !== periodo.semana) {
      throw new Error(`la última semana del Weekly es ${semanas[semanas.length - 1] || '(ninguna)'} y la semana cerrada es W${periodo.semana} ` +
        `(${periodo.lunes} a ${periodo.domingo})` + (ultima !== null && ultima < periodo.semana ? ': los datos del Daily no llegan a ese domingo' : ''));
    }
    const sobran = r.grupos.filter((g) => (w.excluir || []).some((x) => x.toLowerCase() === g.toLowerCase()));
    if (sobran.length) throw new Error(`el Weekly sigue mostrando ${sobran.join(', ')}`);
    log({ level: 'info', msg: 'capturas: weekly', titulo: r.titulo, semanas: semanas.join(' '), grupos: r.grupos.join(' · ') });
    // El contenedor de la tabla ocupa todo el ancho de la solapa: se ajusta a la tabla para que la captura no tenga un margen enorme.
    await page.addStyleTag({ content: '#view-weekly .ws-panel-weekly .ws-table-wrap{width:max-content!important;overflow:visible!important}' });
    await sleep(800);   // banderas (imágenes) y fuentes
    await page.evaluate(() => document.fonts && document.fonts.ready);
    return await page.locator('#view-weekly .ws-panel-weekly .ws-table-wrap').screenshot({ type: 'png', animations: 'disabled', timeout: 60000 });
  } finally {
    await page.close().catch(() => {});
  }
}

/**
 * @param {object} o { baseUrl, header, email, chromiumPath, tz, capturas, periodo, signal, log, onPaso, onCaptura }
 *   periodo = semanaCerrada() de capturas-job.js ({ semana, lunes, domingo, mes, ... })
 * @returns {Promise<Array<{ png: Buffer } | { error: string }>>} en el orden de `capturas`
 */
async function capturar({ baseUrl, header, email, chromiumPath, tz, capturas, periodo, signal, log = () => {}, onPaso = () => {}, onCaptura = () => {} }) {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({
    executablePath: chromiumPath, headless: true,
    // --no-sandbox: el contenedor corre como usuario sin privilegios y sin user namespaces; --disable-dev-shm-usage: /dev/shm chico en Fargate.
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--hide-scrollbars'],
  });
  const cerrar = () => browser.close().catch(() => {});
  if (signal) signal.addEventListener('abort', cerrar, { once: true });
  const out = capturas.map(() => null);
  try {
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: SCALE, locale: 'es-AR', timezoneId: tz });
    const origin = new URL(baseUrl).origin + '/';
    const h = String(header).toLowerCase();
    await ctx.route('**/*', (route) => {
      const req = route.request();
      if (!req.url().startsWith(origin)) return route.continue();
      return route.continue({ headers: { ...req.headers(), [h]: email } });
    });

    const trk = capturas.map((c, i) => [c, i]).filter(([c]) => c.fuente === 'tracker');
    if (trk.length) {
      onPaso('Abriendo el Tracker');
      let page = null;
      try {
        page = await abrirTracker(ctx, baseUrl, periodo, log);
        for (const [c, i] of trk) {
          if (signal && signal.aborted) break;
          onPaso(`Capturando "${c.slide}"`);
          try { out[i] = { png: await capturaTracker(page, c.slide) }; onCaptura(); } catch (e) { out[i] = { error: errMsg(e) }; }
        }
      } catch (e) {
        for (const [, i] of trk) if (!out[i]) out[i] = { error: errMsg(e) };
      } finally {
        if (page) await page.close().catch(() => {});
      }
    }
    for (const [c, i] of capturas.map((x, k) => [x, k]).filter(([x]) => x.fuente === 'weekly')) {
      if (signal && signal.aborted) break;
      onPaso(`Capturando "${c.titulo}"`);
      try { out[i] = { png: await capturaWeekly(ctx, baseUrl, c.weekly, periodo, log) }; onCaptura(); } catch (e) { out[i] = { error: errMsg(e) }; }
    }
  } finally {
    await cerrar();
  }
  return out.map((x) => x || { error: 'no se llegó a capturar' });
}

module.exports = { capturar };
