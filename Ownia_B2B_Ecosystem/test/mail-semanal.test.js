// Mail semanal del Resumen (server/mail-semanal.js): Gmail y getResumenSemanal falsos, reloj falso. No se manda nada de verdad.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createResumenMail, buildSummary, rawMessage, parseTo, arParts } = require('../server/mail-semanal');

const t = (gb, rev, fvm) => ({ gb, rev, fvm });
const week = { year: 2026, week: 49, from: "2026-11-30", to: "2026-12-06" };
// B2B2C por país: Brasil rev 1.1M (Budget 1.47M, -25%), Chile rev 630K (Budget 530K). FVM total 416K vs 266K de Budget (+56%).
const mkRes = (extra = {}) => ({
  week, lastActualsDate: "2026-12-06",
  biz: { b2b2c: {
    cur: { Brasil: t(8e6, 1.1e6, 205e3), Chile: t(2e6, 630e3, 211e3) },
    bud: { Brasil: t(9e6, 1.47e6, 204e3), Chile: t(2e6, 530e3, 62e3) },
    ly: { Brasil: t(7e6, 1e6, 150e3), Chile: t(1e6, 400e3, 100e3) },
    rr: { Brasil: t(8e6, 1.2e6, 190e3), Chile: t(2e6, 600e3, 150e3) },
    l4w: { Brasil: t(7e6, 1.1e6, 180e3), Chile: t(2e6, 500e3, 120e3) },
  } },
  ...extra,
});
const SECRETS = { RESUMEN_MAIL_TO: 'ana@despegar.com', GMAIL_CLIENT_ID: 'cid', GMAIL_CLIENT_SECRET: 'csec', GMAIL_REFRESH_TOKEN: 'rt' };
const decodeRaw = (raw) => Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
const utc = (iso) => new Date(iso);

function gmailFake({ tokenOk = true, sendOk = true } = {}) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('oauth2')) return { ok: tokenOk, status: tokenOk ? 200 : 400, json: async () => (tokenOk ? { access_token: 'at-1' } : { error: 'invalid_grant' }) };
    return { ok: sendOk, status: sendOk ? 200 : 403, json: async () => (sendOk ? { id: 'msg-1' } : { error: { message: 'Insufficient Permission' } }) };
  };
  return { fetchFn, calls };
}

test('rawMessage: base64url, asunto con acentos codificado y cuerpos en UTF-8', () => {
  const raw = rawMessage({ to: ['a@despegar.com', 'b@despegar.com'], subject: 'Resumen · semana', text: 'Año ñ', html: '<b>Año ñ</b>' });
  assert.doesNotMatch(raw, /[+/=]/);
  const msg = decodeRaw(raw);
  assert.match(msg, /^To: a@despegar\.com, b@despegar\.com\r\n/);
  assert.match(msg, /Subject: =\?UTF-8\?B\?/);
  assert.match(msg, /multipart\/alternative/);
  const b = [...msg.matchAll(/base64\r\n\r\n([A-Za-z0-9+/=\r\n]+?)\r\n--/g)].map((x) => Buffer.from(x[1].replace(/\r\n/g, ''), 'base64').toString('utf8'));
  assert.deepEqual(b, ['Año ñ', '<b>Año ñ</b>']);
});

test('parseTo: valida y limita destinatarios', () => {
  assert.deepEqual(parseTo('a@despegar.com, b@despegar.com'), ['a@despegar.com', 'b@despegar.com']);
  assert.throws(() => parseTo('no-es-mail'), /inválida/);
  assert.throws(() => parseTo('a@x.com\nCc: evil@x.com'), /inválida/);   // sin inyección de cabeceras
  assert.throws(() => parseTo(Array.from({ length: 11 }, (_, i) => `u${i}@despegar.com`).join(',')), /hasta 10/);
});

test('send: pide token, manda el mail por Gmail y devuelve el id', async () => {
  const g = gmailFake();
  const mail = createResumenMail({ secrets: SECRETS, fetchData: async () => mkRes(), fetchFn: g.fetchFn, baseUrl: 'https://o/b2b' });
  const r = await mail.send({});
  assert.equal(r.id, 'msg-1');
  assert.equal(r.semana, '2026-W49');
  assert.equal(g.calls.length, 2);
  assert.match(String(g.calls[0].init.body), /refresh_token=rt/);
  assert.equal(g.calls[1].init.headers.authorization, 'Bearer at-1');
  assert.match(decodeRaw(JSON.parse(g.calls[1].init.body).raw), /To: ana@despegar\.com/);
});

test('send: usa el cliente de Drive si no hay GMAIL_CLIENT_*; sin credenciales da 503 con lo que falta', async () => {
  const g = gmailFake();
  const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, ...sinCliente } = SECRETS;
  const mail = createResumenMail({ secrets: { ...sinCliente, DRIVE_CLIENT_ID: 'drive-id', DRIVE_CLIENT_SECRET: 'drive-sec' }, fetchData: async () => mkRes(), fetchFn: g.fetchFn });
  await mail.send({});
  assert.match(String(g.calls[0].init.body), /client_id=drive-id/);
  const vacio = createResumenMail({ secrets: { RESUMEN_MAIL_TO: 'a@despegar.com' }, fetchData: async () => mkRes(), fetchFn: g.fetchFn });
  await assert.rejects(vacio.send({}), (e) => e.status === 503 && /GMAIL_REFRESH_TOKEN/.test(e.message));
});

test('send: errores de Google se informan sin filtrar secretos', async () => {
  const m1 = createResumenMail({ secrets: SECRETS, fetchData: async () => mkRes(), fetchFn: gmailFake({ tokenOk: false }).fetchFn });
  await assert.rejects(m1.send({}), (e) => /invalid_grant/.test(e.message) && !/csec|rt\b/.test(e.message));
  const m2 = createResumenMail({ secrets: SECRETS, fetchData: async () => mkRes(), fetchFn: gmailFake({ sendOk: false }).fetchFn });
  await assert.rejects(m2.send({}), (e) => e.status === 502 && /Insufficient Permission/.test(e.message));
});

test('arParts: día ISO y hora de Argentina (UTC-3)', () => {
  assert.deepEqual(arParts(utc('2026-12-14T12:30:00Z')), { dow: 1, min: 9 * 60 + 30, day: '2026-12-14' });   // lunes 09:30
  assert.equal(arParts(utc('2026-12-14T02:00:00Z')).dow, 7);                                                // domingo 23:00 en Argentina
});

test('revisarHora: manda una vez por semana, solo el día y la hora elegidos, y no en la gracia de arranque', async () => {
  const g = gmailFake();
  const clock = { t: utc('2026-12-14T12:59:00Z') };   // lunes 09:59
  const mail = createResumenMail({ secrets: { ...SECRETS, RESUMEN_MAIL_HORA: '10:00' }, fetchData: async () => mkRes(), fetchFn: g.fetchFn, now: () => clock.t, graceMs: 0 });
  assert.equal(await mail.revisarHora(), null);                       // antes de la hora
  clock.t = utc('2026-12-14T13:05:00Z');                              // 10:05
  const r = await mail.revisarHora();
  assert.equal(r.id, 'msg-1');
  assert.equal(await mail.revisarHora(), null);                       // ya mandó hoy
  assert.equal(g.calls.length, 2);
  clock.t = utc('2026-12-15T13:05:00Z');                              // martes
  assert.equal(await mail.revisarHora(), null);
  clock.t = utc('2026-12-21T16:00:00Z');                              // lunes 13:00: pasó la ventana de 2 h
  assert.equal(await mail.revisarHora(), null);
  assert.equal(g.calls.length, 2);

  const gracia = createResumenMail({ secrets: { ...SECRETS, RESUMEN_MAIL_HORA: '10:00' }, fetchData: async () => mkRes(), fetchFn: g.fetchFn, now: () => utc('2026-12-14T13:05:00Z') });
  assert.equal(await gracia.revisarHora(), null);                     // recién arrancó: no manda
});

test('revisarHora: si falla, no marca la semana como enviada y reintenta en el próximo tick', async () => {
  let ok = false;
  const fetchFn = async (url) => (String(url).includes('oauth2')
    ? { ok, status: ok ? 200 : 400, json: async () => (ok ? { access_token: 'a' } : { error: 'x' }) }
    : { ok: true, status: 200, json: async () => ({ id: 'm2' }) });
  const mail = createResumenMail({ secrets: { ...SECRETS, RESUMEN_MAIL_HORA: '10:00' }, fetchData: async () => mkRes(), fetchFn, now: () => utc('2026-12-14T13:05:00Z'), graceMs: 0 });
  assert.equal(await mail.revisarHora(), null);
  ok = true;
  assert.equal((await mail.revisarHora()).id, 'm2');
});

test('programar: sin RESUMEN_MAIL_HORA no programa nada; con hora inválida o sin secretos tampoco', () => {
  const mk = (s) => createResumenMail({ secrets: s, fetchData: async () => mkRes(), fetchFn: gmailFake().fetchFn });
  assert.equal(mk(SECRETS).programar(), null);
  assert.equal(mk({ ...SECRETS, RESUMEN_MAIL_HORA: '25:99' }).programar(), null);
  assert.equal(mk({ RESUMEN_MAIL_HORA: '10:00' }).programar(), null);
  const t = mk({ ...SECRETS, RESUMEN_MAIL_HORA: '10:00' }).programar();
  assert.ok(t); clearInterval(t);
});

test("buildSummary: titular, desvío, tarjetas y países de B2B2C, sin Para mirar ni gráfico", () => {
  const m = buildSummary(mkRes(), { link: "https://x/resumen-semanal?semana=2026-W49", biz: "b2b2c" });
  assert.equal(m.subject, "Resumen semanal B2B2C · Semana 49 (30 nov–6 dic)");
  assert.match(m.text, /^Semana 49 · 30 nov–6 dic 2026 · semana cerrada\n\nB2B2C · FVM \+56% arriba del Budget\./);
  assert.match(m.text, /Desvío de FVM vs Budget: \+\$150K \(\+56%\)/);                       // 416 - 266
  assert.match(m.text, /Gross Bookings: \$10\.0M \(-9\.1% vs Budget\)/);                      // 10 vs 11
  assert.match(m.text, /FVM % GB: 4\.2% \(\+1\.7pp vs Budget\)/);                              // 4.16% vs 2.42%
  assert.ok(m.text.indexOf("  Brasil:") < m.text.indexOf("  Chile:"));                          // por NR
  assert.match(m.text, /Brasil: FVM \$205K \(\+0\.5%\) · NR \$1\.1M \(-25%\)/);
  assert.match(m.text, /Total: FVM \$416K de \$266K de Budget · NR \$1\.7M de \$2\.0M de Budget/);
  assert.doesNotMatch(m.html + m.text, /Para mirar|<svg|<script|display:flex|display:grid/);
  assert.match(m.html, /<table/);
  assert.match(m.html, /↘ -9\.1%/);                                                             // chip de GB vs Budget
  assert.match(m.html, /href="https:\/\/x\/resumen-semanal\?semana=2026-W49"/);
});

test("buildSummary: más de 8 países → los 8 con más NR y el aviso; la fila Total no se recorta", () => {
  const res = mkRes(), cur = {}, bud = {};
  for (let i = 1; i <= 10; i++) { cur["P" + i] = t(1e6, i * 1e5, i * 1e4); bud["P" + i] = t(1e6, i * 1e5, i * 1e4); }
  res.biz.b2b2c = { cur, bud, ly: bud, rr: bud, l4w: bud };
  const m = buildSummary(res, { biz: "b2b2c" });
  assert.match(m.text, /y 2 más en la página/);
  assert.doesNotMatch(m.text, /  P1:|  P2:/);
  assert.match(m.text, /  P10:/);
  assert.match(m.text, /Total: FVM \$550K/);
});

test("buildSummary: FVM cerca o debajo del Budget cambia el titular", () => {
  const near = mkRes(); near.biz.b2b2c.cur.Chile = t(2e6, 630e3, 60e3);   // 265 vs 266 → cerca
  assert.match(buildSummary(near, { biz: "b2b2c" }).text, /FVM cerca del Budget/);
  const low = mkRes(); low.biz.b2b2c.cur.Chile = t(2e6, 630e3, 10e3);     // 215 vs 266 → -19%
  assert.match(buildSummary(low, { biz: "b2b2c" }).text, /FVM -19% vs Budget\.\n/);
});

test("buildSummary: falla claro sin semana o sin datos del negocio (nunca manda un resumen vacío)", () => {
  assert.throws(() => buildSummary({}), /no devolvió la semana/);
  assert.throws(() => buildSummary({ week, biz: { b2b2c: { cur: {} } } }), /Sin datos de la semana 49 para B2B2C, B2B API, B2B HTML/);
  assert.throws(() => buildSummary({ week, biz: { b2b2c: { cur: {} } } }, { biz: "b2b2c" }), /Sin datos de la semana 49 para B2B2C\./);
  assert.throws(() => buildSummary(mkRes(), { biz: "api" }), /para B2B API/);
});



test("buildSummary: los 3 negocios en un mismo mail, uno debajo del otro; el que no trae datos queda con aviso", () => {
  const res = mkRes();
  const m = buildSummary(res, { link: "https://x/r" });
  assert.equal(m.subject, "Resumen semanal B2B · Semana 49 (30 nov–6 dic)");
  assert.match(m.text, /B2B2C · FVM \+56%/);
  assert.match(m.text, /B2B API: sin datos de esta semana\./);
  assert.match(m.text, /B2B HTML: sin datos de esta semana\./);
  assert.ok(m.text.indexOf("B2B2C ·") < m.text.indexOf("B2B API:") && m.text.indexOf("B2B API:") < m.text.indexOf("B2B HTML:"));
  assert.equal((m.html.match(/Dónde se explica/g) || []).length, 1);                             // solo B2B2C tiene datos
  assert.equal((m.html.match(/semana cerrada/g) || []).length, 1);                              // eyebrow una sola vez
  // con los 3 con datos: 3 bloques en orden y link/nota una sola vez
  res.biz.api = res.biz.b2b2c; res.biz.html = res.biz.b2b2c;
  const f = buildSummary(res, { link: "https://x/r" });
  assert.equal((f.html.match(/Dónde se explica/g) || []).length, 3);
  const i = (k) => f.html.indexOf(">" + k + "</span>");
  assert.ok(i("B2B2C") > 0 && i("B2B2C") < i("B2B API") && i("B2B API") < i("B2B HTML"));
  assert.equal((f.html.match(/Ver el detalle en Ownia/g) || []).length, 1);
  assert.doesNotMatch(f.html + f.text, /Para mirar|<svg|<script|display:flex|display:grid/);
});
