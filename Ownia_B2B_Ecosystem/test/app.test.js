const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const path = require('path');
const { createApp } = require('../server/index');
const config = require('../server/config');
const { MODULES, EQUIPO_B2B } = require('../server/modules');

const BASE = '/b2b-ecosystem';
const FIXTURES = path.join(__dirname, 'fixtures');
const DEMO = { slug: 'demo', dir: 'Demo_Module', title: 'Demo', desc: 'demo', ownia: true, requiresIdentity: false, gasUrl: '' };
// Mismo proyecto, con el default (requiere identidad), como cualquier módulo con datos.
const DEMO_PRIV = { slug: 'demo-privado', dir: 'Demo_Module', title: 'Demo privado', desc: 'demo', ownia: true, gasUrl: '' };
const RUN_HEADERS = { 'X-Requested-With': 'google.script.run' };
// Mismo proyecto con lista cerrada de usuarios (como los módulos en validación).
const DEMO_EQUIPO = { slug: 'demo-equipo', dir: 'Demo_Module', title: 'Demo equipo', desc: 'demo', ownia: true, validating: true, allowedUsers: ['Ana@despegar.com'], quickViews: [['vista-b2b', 'B2B']], gasUrl: 'https://script.google.com/y/exec' };
// Mismo proyecto con layout propio de Ownia (como el Hub).
const DEMO_LAYOUT = { slug: 'demo-layout', dir: 'Demo_Module', title: 'Demo layout', desc: 'demo', ownia: true, requiresIdentity: false, layout: ['filter-aliases.js', 'hub-layout.js'], gasUrl: '' };
// Mismo proyecto con funciones propias de Ownia (como el Daily: gasExtras).
const DEMO_EXTRAS = { slug: 'demo-extras', dir: 'Demo_Module', title: 'Demo extras', desc: 'demo', ownia: true, requiresIdentity: false, gasExtras: ['daily-industry.js'], gasUrl: '' };
// Mismo proyecto con `cacheFns`: la respuesta de esas funciones se calcula una vez y se reparte ya comprimida (server/api-cache.js).
const DEMO_CACHE = { slug: 'demo-cache', dir: 'Demo_Module', title: 'Demo cache', desc: 'demo', ownia: true, requiresIdentity: false, cacheFns: ['contador', 'contadorFalla'], gasUrl: '' };
const PENDIENTE = { slug: 'pendiente', dir: 'No_Existe', title: 'Pendiente', desc: 'x', ownia: false, gasUrl: 'https://script.google.com/x/exec' };

let demoServer;
let realServer;

function listen(app) {
  return new Promise((resolve) => {
    const s = http.createServer(app.handler).listen(0, '127.0.0.1', () => resolve(s));
  });
}

function request(server, method, urlPath, { body, headers } = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers: { ...(headers || {}), ...(body ? { 'Content-Type': 'application/json' } : {}) } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

const run = (fn, args, headers, slug = 'demo') =>
  request(demoServer, 'POST', `${BASE}/api/${slug}/${fn}`, { body: { args: args || [] }, headers: { ...RUN_HEADERS, ...(headers || {}) } });

before(async () => {
  demoServer = await listen(createApp({ GAS_ROOT: FIXTURES, BASE_PATH: BASE, modules: [DEMO, DEMO_PRIV, DEMO_EQUIPO, DEMO_LAYOUT, DEMO_EXTRAS, DEMO_CACHE, PENDIENTE], secrets: {}, TRUSTED_IDENTITY_HEADER: 'x-test-email', CALL_TIMEOUT_MS: 300 }));
  // Sin almacén de datos: el smoke test solo abre la landing (doGet), que no lee Drive.
  realServer = await listen(createApp({ BASE_PATH: BASE, TRUSTED_IDENTITY_HEADER: 'x-test-email', fileStore: null }));
});

after(() => {
  demoServer.close();
  realServer.close();
});

test('cache de respuestas: una función en cacheFns se ejecuta una vez; las demás, cada vez', async () => {
  const v = async (slug, headers) => JSON.parse((await run('contador', [], headers, slug)).text).result;
  assert.equal(await v('demo-cache'), 1);
  assert.equal(await v('demo-cache'), 1, 'la segunda sale del cache');
  const gz = await run('contador', [], { 'Accept-Encoding': 'gzip' }, 'demo-cache');
  assert.equal(gz.headers['content-encoding'], 'gzip', 'con gzip se reparte el comprimido tal cual');
  assert.equal(await v('demo'), 1);
  assert.equal(await v('demo'), 2, 'sin cacheFns se ejecuta cada vez');
});

test('cache de respuestas: un { success: false } devuelto no se guarda (el próximo pedido vuelve a calcular)', async () => {
  const n = async () => JSON.parse((await run('contadorFalla', [], {}, 'demo-cache')).text).result.n;
  assert.equal(await n(), 1);
  assert.equal(await n(), 2);
});

test('JS propios: gzip si el navegador lo acepta e inmutables con el ?v= del contenido', async () => {
  const page = await request(demoServer, 'GET', `${BASE}/demo-layout`);
  const src = /src="([^"]*_gas\/layout\/hub-layout\.js\?v=[^"]+)"/.exec(page.text)[1];
  const r = await request(demoServer, 'GET', src, { headers: { 'Accept-Encoding': 'gzip, deflate, br' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-encoding'], 'gzip');
  assert.match(r.headers['cache-control'], /immutable/);
  const plain = await request(demoServer, 'GET', src.replace(/\?v=.*/, '?v=viejo'));
  assert.equal(plain.headers['content-encoding'], undefined, 'sin Accept-Encoding: gzip, sin comprimir');
  assert.equal(plain.headers['cache-control'], 'public, max-age=3600', 'con otro ?v= no se marca inmutable');
  assert.match(plain.text, /hub|Hub/);
});

test('health responde sin prefijo y con prefijo', async () => {
  for (const p of ['/health', `${BASE}/health`]) {
    const r = await request(demoServer, 'GET', p);
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.text).status, 'ok');
  }
});

test('portada lista módulos migrados (link interno) y pendientes (link GAS)', async () => {
  const r = await request(demoServer, 'GET', `${BASE}/`);
  assert.equal(r.status, 200);
  assert.match(r.text, new RegExp(`href="${BASE}/demo"`));
  assert.match(r.text, /href="https:\/\/script\.google\.com\/x\/exec"/);
});

test('portada: un módulo en validación abre Ownia solo para el equipo; al resto lo manda a GAS', async () => {
  const fuera = await request(demoServer, 'GET', `${BASE}/`, { headers: { 'x-test-email': 'chief@despegar.com' } });
  assert.doesNotMatch(fuera.text, new RegExp(`href="${BASE}/demo-equipo"`));
  assert.match(fuera.text, /href="https:\/\/script\.google\.com\/y\/exec"/);
  const equipo = await request(demoServer, 'GET', `${BASE}/`, { headers: { 'x-test-email': 'ana@despegar.com' } });
  assert.match(equipo.text, new RegExp(`href="${BASE}/demo-equipo"`));
  assert.doesNotMatch(equipo.text, /Beta/, 'sin etiquetas Beta en el menú (2026-10-28)');
  assert.match(equipo.text, /href="https:\/\/script\.google\.com\/y\/exec"[^>]*>Versión Apps Script/);
  // Accesos rápidos a una vista: solo en la versión de Ownia (GAS no entiende ?view=).
  assert.match(equipo.text, new RegExp(`href="${BASE}/demo-equipo\\?view=vista-b2b">B2B</a>`));
  assert.doesNotMatch(fuera.text, /view=vista-b2b/);
});

test('buscador de la portada: caja + destinos para quien mira; preguntas: registra cualquiera, las lee solo el equipo', async () => {
  const fuera = await request(demoServer, 'GET', `${BASE}/`, { headers: { 'x-test-email': 'chief@despegar.com' } });
  assert.match(fuera.text, /id="ask"/);
  assert.match(fuera.text, new RegExp(`src="${BASE}/_portal/ask\\.js\\?v=`));
  assert.match(fuera.text, /"demo-equipo":\{[^}]*"own":false/, 'fuera de allowedUsers el destino es el link de GAS');
  assert.doesNotMatch(fuera.text, /Ver lo que pregunta la gente/);
  const js = await request(demoServer, 'GET', `${BASE}/_portal/ask.js`);
  assert.match(js.text, /window\.OwniaFilters = /);
  assert.match(js.text, /PortalAsk/);
  const q = { text: 'daily b2b2c', understood: true, topics: ['daily'], chosen: 0, dest: 'daily', params: { lob: 'b2b2c' } };
  const ok = await request(demoServer, 'POST', `${BASE}/preguntas`, { body: q, headers: { ...RUN_HEADERS, 'x-test-email': 'chief@despegar.com' } });
  assert.equal(ok.status, 200);
  assert.match(JSON.parse(ok.text).id, /^q\d{14}-[0-9a-f]{6}$/);
  assert.equal((await request(demoServer, 'POST', `${BASE}/preguntas`, { body: q, headers: { 'x-test-email': 'chief@despegar.com' } })).status, 403, 'anti-CSRF');
  assert.equal((await request(demoServer, 'POST', `${BASE}/preguntas`, { body: q, headers: RUN_HEADERS })).status, 401, 'sin identidad');
  assert.equal((await request(demoServer, 'GET', `${BASE}/preguntas`, { headers: { 'x-test-email': 'chief@despegar.com' } })).status, 403);
  const equipo = await request(demoServer, 'GET', `${BASE}/preguntas`, { headers: { 'x-test-email': EQUIPO_B2B[0] } });
  assert.equal(equipo.status, 200);
  assert.match(equipo.text, /Preguntas del buscador/);
});

test('uso: cada pedido con usuario queda registrado; lo lee solo el equipo B2B', async () => {
  await request(demoServer, 'GET', `${BASE}/demo`, { headers: { 'x-test-email': 'uso-test@despegar.com' } });
  await run('sumar', [1, 2], { 'x-test-email': 'uso-test@despegar.com' });
  assert.equal((await request(demoServer, 'GET', `${BASE}/uso`)).status, 401, 'sin identidad');
  assert.equal((await request(demoServer, 'GET', `${BASE}/uso`, { headers: { 'x-test-email': 'chief@despegar.com' } })).status, 403);
  const r = await request(demoServer, 'GET', `${BASE}/uso`, { headers: { 'x-test-email': EQUIPO_B2B[0] } });
  assert.equal(r.status, 200);
  const u = JSON.parse(r.text).dias[0].usuarios.find((x) => x.user === 'uso-test@despegar.com');
  assert.ok(u, 'aparece el usuario');
  assert.equal(u.rutas['page:/demo'].n, 1);
  assert.equal(u.rutas['api:demo/sumar'].n, 1);
  assert.equal((await request(demoServer, 'GET', `${BASE}/uso?dia=ayer`, { headers: { 'x-test-email': EQUIPO_B2B[0] } })).status, 400);
});

test('doGet: template con scriptlets, include, título, meta y shim inyectados', async () => {
  const r = await request(demoServer, 'GET', `${BASE}/demo`);
  assert.equal(r.status, 200);
  assert.equal(r.headers['x-frame-options'], undefined, 'ALLOWALL no manda X-Frame-Options');
  assert.match(r.text, /<title>Demo GAS<\/title>/);
  assert.doesNotMatch(r.text, /titulo del archivo/, 'setTitle pisa el <title> del archivo');
  assert.match(r.text, /<meta name="viewport" content="width=device-width,initial-scale=1">/);
  assert.match(r.text, new RegExp(`<script src="${BASE}/_gas/client\\.js\\?v=\\w+" data-api="${BASE}/api/demo"></script>`));
  assert.match(r.text, /<style>body \{ color: #550fed; \}<\/style>/, '<?!= include() ?> sin escapar');
  assert.match(r.text, /<p id="esc">&lt;hola&gt;<\/p>/, '<?= ?> escapa (y tolera un // adentro)');
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.match(r.text, /<li>0<\/li><li>1<\/li><li>2<\/li>/);
  // El shim va antes que cualquier otro contenido del head.
  assert.ok(r.text.indexOf('_gas/client.js') < r.text.indexOf('<style>'));
});

test('doGet: navegación de Ownia inyectada (Home = menú de Ownia, después del shim)', async () => {
  const r = await request(demoServer, 'GET', `${BASE}/demo`);
  const tag = new RegExp(`<script src="${BASE}/_gas/nav\\.js\\?v=\\w+" data-home="${BASE}/" data-links="([^"]*)"`);
  const m = tag.exec(r.text);
  assert.ok(m, 'tag de nav.js');
  assert.ok(r.text.indexOf('_gas/client.js') < r.text.indexOf('_gas/nav.js'));
  JSON.parse(m[1].replace(/&quot;/g, '"'));
  const js = await request(demoServer, 'GET', `${BASE}/_gas/nav.js`);
  assert.equal(js.status, 200);
  assert.match(js.text, /home-overlay/);
});

test('layout propio de Ownia: solo en el módulo que lo declara, después de nav.js', async () => {
  const r = await request(demoServer, 'GET', `${BASE}/demo-layout`);
  assert.match(r.text, new RegExp(`<script src="${BASE}/_gas/layout/hub-layout\\.js\\?v=\\w+" data-home="${BASE}/" data-links=`));
  assert.ok(r.text.indexOf('_gas/nav.js') < r.text.indexOf('_gas/layout/'));
  // Lista de archivos: se cargan en el orden declarado (el diccionario antes que la capa que lo usa).
  assert.ok(r.text.indexOf('_gas/layout/filter-aliases.js') < r.text.indexOf('_gas/layout/hub-layout.js'));
  assert.equal((await request(demoServer, 'GET', `${BASE}/_gas/layout/filter-aliases.js`)).status, 200);
  assert.doesNotMatch((await request(demoServer, 'GET', `${BASE}/demo`)).text, /_gas\/layout\//);
  const js = await request(demoServer, 'GET', `${BASE}/_gas/layout/hub-layout.js`);
  assert.equal(js.status, 200);
  assert.match(js.text, /ownia-hubnav/);
  assert.equal((await request(demoServer, 'GET', `${BASE}/_gas/layout/otro.js`)).status, 404);
  assert.equal((await request(demoServer, 'GET', `${BASE}/_gas/layout/..%2Fserver%2Fconfig.js`)).status, 404);
});

test('gasExtras: funciones propias de Ownia solo en el módulo que las declara, con los helpers del módulo', async () => {
  const r = await run('getIndustryEvents', [], {}, 'demo-extras');
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(r.text), { result: { name: 'industry_events.json', cacheKey: 'industry_events' } });
  assert.equal((await run('getIndustryEvents')).status, 404);
  const { GasProject } = require('../server/gas-runtime');
  assert.throws(() => new GasProject({ ...DEMO, gasExtras: ['../config.js'] }, { gasRoot: FIXTURES }), /gasExtras inválido/);
});

test('doGet: ContentService + pathInfo + parámetros', async () => {
  const r = await request(demoServer, 'GET', `${BASE}/demo/a/b?format=json`);
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /application\/json/);
  assert.deepEqual(JSON.parse(r.text), { ok: true, path: 'a/b' });
});

test('google.script.run: llama funciones públicas con argumentos', async () => {
  const r = await run('sumar', [2, 3]);
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(r.text), { result: 5 });
});

test('los argumentos son Arrays del realm del módulo (instanceof Array)', async () => {
  const r = await run('esArray', [[1, 2]]);
  assert.deepEqual(JSON.parse(r.text), { result: true });
});

test('solo se invocan funciones propias del proyecto (no privadas, shims ni heredadas)', async () => {
  for (const fn of ['privada_', 'doGet', 'noExiste', 'constructor', 'toString', 'hasOwnProperty', 'valueOf',
    '__proto__', 'setTimeout', 'HtmlService', 'Utilities', 'eval', 'Function', '__owniaInvoke_']) {
    assert.equal((await run(fn)).status, 404, fn);
  }
});

test('anti-CSRF: sin header custom, con Content-Type de form o cross-site → 403', async () => {
  const p = `${BASE}/api/demo/sumar`;
  const sinHeader = await request(demoServer, 'POST', p, { body: { args: [1, 2] } });
  assert.equal(sinHeader.status, 403);
  const crossSite = await run('sumar', [1, 2], { 'Sec-Fetch-Site': 'cross-site' });
  assert.equal(crossSite.status, 403);
  const { port } = demoServer.address();
  const form = await new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: p, headers: { 'Content-Type': 'text/plain', ...RUN_HEADERS } }, (res) => { res.resume(); resolve(res.statusCode); });
    r.end('{"args":[1,2]}');
  });
  assert.equal(form, 403);
  assert.equal((await run('sumar', [1, 2], { 'Sec-Fetch-Site': 'same-origin' })).status, 200);
});

test('JSON inválido → 400', async () => {
  const { port } = demoServer.address();
  const status = await new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: `${BASE}/api/demo/sumar`, headers: { 'Content-Type': 'application/json', ...RUN_HEADERS } }, (res) => { res.resume(); resolve(res.statusCode); });
    r.end('{no es json');
  });
  assert.equal(status, 400);
});

test('una función colgada se corta por timeout y la app sigue respondiendo', async () => {
  const r = await run('cuelga');
  assert.equal(r.status, 500);
  assert.match(JSON.parse(r.text).error, /timed out/i);
  assert.deepEqual(JSON.parse((await run('sumar', [1, 1])).text), { result: 2 });
});

test('módulo con datos (default): sin identidad → 401 en doGet y en api', async () => {
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-privado`)).status, 401);
  assert.equal((await run('sumar', [1, 2], {}, 'demo-privado')).status, 401);
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-privado`, { headers: { 'x-test-email': 'a@despegar.com' } })).status, 200);
  assert.equal((await run('sumar', [1, 2], { 'x-test-email': 'a@despegar.com' }, 'demo-privado')).status, 200);
});

test('allowedUsers: solo esas cuentas abren el módulo (doGet y api); el resto → 403', async () => {
  const ana = { 'x-test-email': 'ana@despegar.com' };
  const otro = { 'x-test-email': 'otro@despegar.com' };
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-equipo`, { headers: ana })).status, 200, 'mayúsculas no importan');
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-equipo`, { headers: otro })).status, 403);
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-equipo`)).status, 401);
  assert.equal((await run('sumar', [1, 2], ana, 'demo-equipo')).status, 200);
  assert.equal((await run('sumar', [1, 2], otro, 'demo-equipo')).status, 403);
});

test('una excepción del módulo llega como error al failure handler', async () => {
  const r = await run('explota');
  assert.equal(r.status, 500);
  assert.equal(JSON.parse(r.text).error, 'falló a propósito');
});

test('servicio no migrado tira ServicioNoMigrado (nunca inventa datos)', async () => {
  const r = await run('leerDrive');
  assert.equal(r.status, 500);
  const body = JSON.parse(r.text);
  assert.equal(body.name, 'ServicioNoMigrado');
  assert.match(body.error, /DriveApp\.getFileById/);
});

test('Session.getActiveUser: solo con el header confiable configurado', async () => {
  assert.deepEqual(JSON.parse((await run('quienSoy', [], { 'x-test-email': 'Tiago.Harari@despegar.com' })).text), { result: 'tiago.harari@despegar.com' });
  assert.deepEqual(JSON.parse((await run('quienSoy', [], { 'x-forwarded-email': 'falso@despegar.com' })).text), { result: '' });
  // Fuera del dominio no cuenta como identidad (en GAS: access DOMAIN).
  assert.deepEqual(JSON.parse((await run('quienSoy', [], { 'x-test-email': 'alguien@gmail.com' })).text), { result: '' });
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-privado`, { headers: { 'x-test-email': 'alguien@gmail.com' } })).status, 401);
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-privado`, { headers: { 'x-test-email': 'ana@hoteldo.com' } })).status, 200);
  // Submarcas de Despegar con su propio dominio de mail (Hoteldo, Best Day) sí cuentan; un dominio parecido no.
  assert.deepEqual(JSON.parse((await run('quienSoy', [], { 'x-test-email': 'Ana@HotelDo.com' })).text), { result: 'ana@hoteldo.com' });
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-privado`, { headers: { 'x-test-email': 'ana@bestday.com' } })).status, 200);
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-privado`, { headers: { 'x-test-email': 'ana@decolar.com' } })).status, 200);
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-privado`, { headers: { 'x-test-email': 'ana@viajesfalabella.com' } })).status, 200);
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-privado`, { headers: { 'x-test-email': 'ana@viajesfalabella.com.ar' } })).status, 401);
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-privado`, { headers: { 'x-test-email': 'ana@notdecolar.com' } })).status, 401);
  assert.equal((await request(demoServer, 'GET', `${BASE}/demo-privado`, { headers: { 'x-test-email': 'ana@notbestday.com.ar' } })).status, 401);
});

test('CacheService y ScriptApp.getService().getUrl()', async () => {
  assert.deepEqual(JSON.parse((await run('cacheIdaYVuelta', ['v1'])).text), { result: 'v1' });
  const url = JSON.parse((await run('urlPropia')).text).result;
  assert.match(url, new RegExp(`^http://127\\.0\\.0\\.1:\\d+${BASE}/demo$`));
});

test('zona horaria del proceso = la de GAS (Buenos Aires)', async () => {
  assert.deepEqual(JSON.parse((await run('mesLocal')).text), { result: 8 }, 'septiembre, no octubre');
  assert.deepEqual(JSON.parse((await run('fecha')).text), { result: '2026-09-30T22:05:09 Wed Sep' });
});

test('rutas desconocidas, módulos no migrados y métodos inválidos', async () => {
  assert.equal((await request(demoServer, 'GET', `${BASE}/pendiente`)).status, 404);
  assert.equal((await request(demoServer, 'GET', `${BASE}/api/demo/sumar`)).status, 405);
  assert.equal((await request(demoServer, 'POST', `${BASE}/demo`)).status, 405);
  assert.equal((await request(demoServer, 'GET', `${BASE}/%E0%A4%A`)).status, 400);
});

test('REQUIRE_IDENTITY: 401 sin identidad, health sigue abierto', async () => {
  const app = createApp({ GAS_ROOT: FIXTURES, BASE_PATH: BASE, modules: [DEMO], secrets: {}, REQUIRE_IDENTITY: true, TRUSTED_IDENTITY_HEADER: 'x-test-email' });
  const s = await listen(app);
  try {
    assert.equal((await request(s, 'GET', `${BASE}/demo`)).status, 401);
    assert.equal((await request(s, 'GET', `${BASE}/health`)).status, 200);
    assert.equal((await request(s, 'GET', `${BASE}/demo`, { headers: { 'x-test-email': 'a@despegar.com' } })).status, 200);
  } finally {
    s.close();
  }
});

test('whoami informa headers de auth sin devolver tokens', async () => {
  const r = await request(demoServer, 'GET', `${BASE}/whoami`, { headers: { 'cf-access-authenticated-user-email': 'x@despegar.com', authorization: 'Bearer secreto' } });
  const body = JSON.parse(r.text);
  assert.doesNotMatch(r.text, /secreto/);
  assert.ok(body.authHeaders.some((h) => h.header === 'cf-access-authenticated-user-email' && h.email === 'x@despegar.com'));
});

// ---- Smoke test sobre los módulos reales marcados como migrados ----

for (const m of MODULES.filter((x) => x.ownia)) {
  test(`módulo real "${m.slug}" (${m.dir}) carga y su doGet responde`, async () => {
    const r = await request(realServer, 'GET', `${BASE}/${m.slug}`, { headers: { 'x-test-email': EQUIPO_B2B[0] } });
    assert.equal(r.status, 200, r.text.slice(0, 300));
    assert.match(r.text, /_gas\/client\.js/);
  });
}

test('P&L Accounting / Managerial (productivos en Ownia): acá abren el dashboard; en Apps Script, solo el aviso con el link', async () => {
  const { GasProject } = require('../server/gas-runtime');
  const { renderOutput } = require('../server/render');
  const ev = { parameter: {}, parameters: {}, queryString: '', pathInfo: '', contextPath: '', contentLength: -1 };
  for (const slug of ['pnl-accounting', 'pnl-managerial']) {
    const mod = MODULES.find((m) => m.slug === slug);
    assert.equal(mod.validating, undefined, `${slug} ya no está en validación`);
    const own = await request(realServer, 'GET', `${BASE}/${slug}`, { headers: { 'x-test-email': 'chief@despegar.com' } });
    assert.equal(own.status, 200, `${slug}: cualquier @despegar.com, como el webapp GAS`);
    assert.doesNotMatch(own.text, /se mudó a Ownia/);
    const p = new GasProject(mod, { gasRoot: config.GAS_ROOT, fileStore: null });
    const gas = renderOutput(p.doGet(ev, { user: { email: '' }, moduleUrl: 'https://script.google.com/a/macros/despegar.com/s/X/exec' }), { clientScriptTag: '' });
    assert.match(gas.body, /se mudó a Ownia/);
    assert.match(gas.body, new RegExp(`href="https://ownia\\.despegar\\.io/b2b-ecosystem/${slug}"`));
  }
});

test('Manual: mismo título que en GAS y embebible (ALLOWALL)', async () => {
  const r = await request(realServer, 'GET', `${BASE}/manual`);
  assert.match(r.text, /<title>Manual · B2B Ecosystem · Despegar<\/title>/);
  assert.equal(r.headers['x-frame-options'], undefined);
  assert.ok(config.GAS_ROOT, 'GAS_ROOT resuelto');
});

test('Real Time del Daily (en desarrollo): solo el equipo B2B ve el botón y los datos', async () => {
  const fuera = await request(realServer, 'GET', `${BASE}/daily`, { headers: { 'x-test-email': 'chief@despegar.com' } });
  assert.equal(fuera.status, 200);
  assert.doesNotMatch(fuera.text, /data-equipo="1"/);
  const eq = await request(realServer, 'GET', `${BASE}/daily`, { headers: { 'x-test-email': EQUIPO_B2B[0].toUpperCase() } });
  assert.match(eq.text, /daily-layout\.js[^>]*data-equipo="1"/);
  const srv = await listen(createApp({ BASE_PATH: BASE, TRUSTED_IDENTITY_HEADER: 'x-test-email', fileStore: null, realtime: { get: async () => ({ ok: 1 }) } }));
  try {
    assert.equal((await request(srv, 'GET', `${BASE}/realtime/data`, { headers: { 'x-test-email': 'chief@despegar.com' } })).status, 403);
    const d = await request(srv, 'GET', `${BASE}/realtime/data`, { headers: { 'x-test-email': EQUIPO_B2B[0] } });
    assert.equal(d.status, 200);
    assert.deepEqual(JSON.parse(d.text), { ok: 1 });
  } finally { srv.close(); }
});

test('Resumen semanal: botón en la portada para quien abre el Daily y página con sus mismos permisos', async () => {
  const portada = await request(realServer, 'GET', `${BASE}/`, { headers: { 'x-test-email': 'chief@despegar.com' } });
  assert.match(portada.text, new RegExp(`id="resumen-btn" href="${BASE}/resumen-semanal"`));
  const anon = await request(realServer, 'GET', `${BASE}/resumen-semanal`);
  assert.equal(anon.status, 401);
  const r = await request(realServer, 'GET', `${BASE}/resumen-semanal`, { headers: { 'x-test-email': 'chief@despegar.com' } });
  assert.equal(r.status, 200);
  assert.match(r.text, new RegExp(`${BASE}/api/daily/getResumenSemanal`));
  assert.equal((await request(realServer, 'POST', `${BASE}/resumen-semanal`, { headers: { 'x-test-email': 'chief@despegar.com' } })).status, 405);
});
