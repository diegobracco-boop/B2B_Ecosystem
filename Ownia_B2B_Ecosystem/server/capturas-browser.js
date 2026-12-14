// Navegador de las capturas semanales (capturas-job.js): Chromium headless (playwright-core + el chromium de Debian, ver Dockerfile) que abre
// esta misma app en http://127.0.0.1:PORT. El header de identidad va solo en los pedidos a la app (no a los CDN de fuentes / librerías).
//
// - Tracker (?view=tracker&organic=1&coibr=excl, los defaults): espera los datos y el Organic, entra al modo Slides, va a cada slide por su
//   título en SLIDE_ORDER (_goToSlide), reajusta letra / zoom como el export de Slides (_fitSlideTables, _fitKrSlide, _fitBarsPivot) y saca
//   captura del elemento #slideContent (1280×720 a escala 1,5 = 1920×1080).
// - Flow (?flowdeck=1, public/daily-flowdeck.js): espera el deck armado con Organic y la tabla semanal llena, deja la .flow-slide de la
//   entrada pedida de FLOW_DECK sin escalar (1280×720) y la captura.
// Una captura que falla no corta las demás: vuelve { error }. El navegador se cierra siempre (también si se aborta por tiempo).
const VIEW = { width: 1480, height: 790 };   // #slideContent = min((alto - 70) * 16/9, ancho - 20) → 1280 × 720
const SCALE = 1.5;
const LOAD_MS = 5 * 60 * 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errMsg = (e) => String((e && e.message) || e).split('\n')[0].slice(0, 300);

async function esperar(page, fn, arg, what) {
  const h = await page.waitForFunction(fn, arg, { timeout: LOAD_MS, polling: 1000 }).catch((e) => { throw new Error(`no cargó ${what} (${errMsg(e)})`); });
  const v = await h.jsonValue();
  if (typeof v === 'string' && v.startsWith('error:')) throw new Error(`${what}: ${v.slice(6)}`);
  return v;
}

async function abrirTracker(ctx, baseUrl, log) {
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

async function capturaFlow(ctx, baseUrl, deck, log) {
  const page = await ctx.newPage();
  try {
    page.on('pageerror', (e) => log({ level: 'warn', msg: 'capturas: error en el Flow', error: errMsg(e) }));
    await page.setViewportSize({ width: 1480, height: 880 });
    await page.goto(`${baseUrl}/daily?flowdeck=1`, { waitUntil: 'load', timeout: LOAD_MS });
    /* global _flowBuilt, _dlOrganic, _fxTbl, _orgError_, _flowWeeklyReadyFor, _orgTargetFlow_, FLOW_DECK */
    const v = await esperar(page, (d) => {
      if (typeof _flowBuilt === 'undefined' || !_flowBuilt) return false;
      if (typeof _orgError_ !== 'undefined' && _orgError_) return 'error:Organic: ' + _orgError_;
      if (!_dlOrganic || !_fxTbl || _flowWeeklyReadyFor !== _orgTargetFlow_()) return false;
      const i = FLOW_DECK.findIndex((x) => x.kind === d.kind && x.lob === d.lob && x.view === d.view && (x.ch || '') === (d.ch || ''));
      if (i < 0) return 'error:el Flow no tiene la slide';
      const tb = document.getElementById('flws-tbody-' + i);
      return tb && tb.children.length ? 'ok:' + i : false;
    }, deck, 'el Flow semanal');
    const idx = Number(String(v).slice(3));
    await sleep(2000);   // fuentes, eventos de la tabla (daily-ceo-weekly.js)
    const sel = `#flow-track .flow-frame[data-idx="${idx}"]`;
    // Arriba de todo, fija y sin escalar (con !important: flowScale_ vuelve a poner su transform en cada resize). Si no, la barra del Flow
    // (mes / goal / Organic, fija arriba) le tapa el encabezado.
    await page.addStyleTag({ content: `${sel}{position:fixed!important;top:0!important;left:0!important;width:1280px!important;height:720px!important;` +
      `margin:0!important;z-index:2147483647!important}${sel} .flow-slide{transform:none!important;border-radius:0!important}` });
    await sleep(800);
    return await page.locator(`${sel} .flow-slide`).screenshot({ type: 'png', animations: 'disabled', timeout: 60000 });
  } finally {
    await page.close().catch(() => {});
  }
}

/**
 * @param {object} o { baseUrl, header, email, chromiumPath, tz, capturas, signal, log, onPaso, onCaptura }
 * @returns {Promise<Array<{ png: Buffer } | { error: string }>>} en el orden de `capturas`
 */
async function capturar({ baseUrl, header, email, chromiumPath, tz, capturas, signal, log = () => {}, onPaso = () => {}, onCaptura = () => {} }) {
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
        page = await abrirTracker(ctx, baseUrl, log);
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
    for (const [c, i] of capturas.map((x, k) => [x, k]).filter(([x]) => x.fuente === 'flow')) {
      if (signal && signal.aborted) break;
      onPaso(`Capturando "${c.titulo}"`);
      try { out[i] = { png: await capturaFlow(ctx, baseUrl, c.deck, log) }; onCaptura(); } catch (e) { out[i] = { error: errMsg(e) }; }
    }
  } finally {
    await cerrar();
  }
  return out.map((x) => x || { error: 'no se llegó a capturar' });
}

module.exports = { capturar };
