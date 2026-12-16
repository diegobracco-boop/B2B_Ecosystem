'use strict';
// Proxy de Toqan de HTML WORLD: allowlist de endpoints / métodos / query, anti-CSRF, rate limit.
const test = require('node:test');
const assert = require('node:assert');
const { validarToqan, crearLimitador, toqanProxy, TOQAN_REQUESTED_WITH } = require('../server/html-world');

test('allowlist: solo create_conversation / continue_conversation (POST) y get_answer (GET)', () => {
  assert.equal(validarToqan('POST', 'create_conversation', ''), null);
  assert.equal(validarToqan('POST', 'continue_conversation', ''), null);
  assert.equal(validarToqan('GET', 'get_answer', '?conversation_id=abc-123&request_id=r_9.x'), null);
  assert.equal(validarToqan('GET', 'create_conversation', '').status, 405);
  assert.equal(validarToqan('POST', 'get_answer', '?conversation_id=a&request_id=b').status, 405);
  for (const rest of ['delete_conversation', '../v2/x', 'create_conversation/..', 'create_conversation/x', '', 'constructor', '__proto__', 'create_conversation%2F..']) {
    assert.equal(validarToqan('POST', rest, '').status, 404, rest);
  }
});

test('query: ni en los POST ni con parámetros de más / inyección en get_answer', () => {
  assert.equal(validarToqan('POST', 'create_conversation', '?x=1').status, 400);
  assert.equal(validarToqan('GET', 'get_answer', '').status, 400);
  assert.equal(validarToqan('GET', 'get_answer', '?conversation_id=a').status, 400);
  assert.equal(validarToqan('GET', 'get_answer', '?conversation_id=a&request_id=b&extra=1').status, 400);
  assert.equal(validarToqan('GET', 'get_answer', '?conversation_id=a/../b&request_id=b').status, 400);
  assert.equal(validarToqan('GET', 'get_answer', '?conversation_id=a%0d%0aX:1&request_id=b').status, 400);
  assert.equal(validarToqan('GET', 'get_answer', '?conversation_id=a#x&request_id=b').status, 400);
});

test('rate limit por usuario en ventana deslizante', () => {
  let t = 0; const ok = crearLimitador(3, 1000, () => t);
  assert.ok(ok('a') && ok('a') && ok('a')); assert.equal(ok('a'), false);
  assert.ok(ok('b'), 'otro usuario no se ve afectado');
  t = 1500; assert.ok(ok('a'), 'la ventana se libera');
});

function fakeRes() {
  const r = { headersSent: false, status: 0, body: '' };
  r.writeHead = (s) => { r.status = s; r.headersSent = true; };
  r.end = (b) => { r.body = b || ''; };
  r.on = () => r;
  return r;
}

test('proxy: rechaza sin X-Requested-With, cross-site y sin pasar por el rate limit', async () => {
  const llamar = (headers, rest = 'create_conversation', limiters) => {
    const res = fakeRes();
    return toqanProxy({ method: 'POST', headers }, res, rest, '', 'k', async () => '{}', 'u@despegar.com', limiters).then(() => res);
  };
  assert.equal((await llamar({})).status, 403);
  assert.equal((await llamar({ 'x-requested-with': 'otra' })).status, 403);
  assert.equal((await llamar({ 'x-requested-with': TOQAN_REQUESTED_WITH, 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await llamar({ 'x-requested-with': TOQAN_REQUESTED_WITH }, 'otro_endpoint')).status, 404);
  const sinCupo = { escritura: () => false };
  assert.equal((await llamar({ 'x-requested-with': TOQAN_REQUESTED_WITH }, 'create_conversation', sinCupo)).status, 429);
  assert.equal((await llamar({ 'x-requested-with': TOQAN_REQUESTED_WITH, 'x-api-key': 'mala\nkey' }, 'create_conversation', { escritura: () => true })).status, 400);
});
