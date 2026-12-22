'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { semanal } = require('../server/html-world-semanal');

// 70 días diarios de HTML Argentina: Hotels + Flights, GB creciente
function fake() {
  const cols = ['fecha', 'pais', 'producto_original', 'parent_channel', 'viaje', 'orders', 'gross_bookings', 'net_revenue', 'fvm'];
  const rows = [];
  const ini = Date.UTC(2026, 9, 1);
  for (let i = 0; i < 80; i++) {
    const f = new Date(ini + i * 86400000).toISOString().slice(0, 10);
    rows.push([f, 'Argentina', 'Hotels', 'Agencias afiliadas', 'Domestic', 10, 1000 + i, 100, 20]);
    rows.push([f, 'Argentina', 'Flights', 'Agencias afiliadas', 'Domestic', 5, 500, 40, 5]);
  }
  return { meta: { last_actuals_date: rows[rows.length - 1][0] }, b2b_gd: { cols, rows } };
}

test('semanal: columnas, mix suma 100 y variaciones', () => {
  const o = semanal(fake(), { modo: 'semanal', periodos: 8 });
  assert.equal(o.disponible, true);
  assert.equal(o.cols.length, 8);
  const gb = o.filas.find((f) => f.k === 'gb');
  assert.ok(gb.vals.every((v) => v > 0));
  assert.ok(gb.vs.lw != null && gb.vs.l4w != null);
  const mixSum = ['hot', 'vue', 'car', 'ona'].reduce((s, k) => s + o.mix.find((m) => m.k === k).vals.at(-1), 0);
  assert.ok(Math.abs(mixSum - 100) < 1e-6);
  assert.equal(o.filas.find((f) => f.k === 'search').disponible, false);
  assert.ok(o.highlights.length > 0);
});

test('mensual: variaciones vs LM / L4M y país sin datos', () => {
  const o = semanal(fake(), { modo: 'mensual', periodos: 4 });
  assert.deepEqual(o.cmpKeys, ['lm', 'l4m', 'ly']);
  assert.equal(o.cols.length, 4);
  assert.equal(semanal(fake(), { pais: 'Brasil' }).filas.find((f) => f.k === 'gb').vals.every((v) => v == null), true);
});
