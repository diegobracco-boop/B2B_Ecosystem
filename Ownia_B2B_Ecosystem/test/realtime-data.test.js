const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRealtime, trackingSql, gbSql, merge, clock } = require('../server/realtime-data');

// 2026-12-04 14:47 GMT-3 = 17:47 UTC (viernes)
const NOW = Date.UTC(2026, 11, 4, 17, 47, 0);

test('clock: día, hora y tramo de 10 minutos en GMT-3', () => {
  const c = clock(NOW);
  assert.equal(c.day, '2026-12-04');
  assert.equal(c.hr, 14);
  assert.equal(c.slot, 4);
  assert.equal(c.cutAt, '14:40');
  assert.equal(clock(Date.UTC(2026, 11, 5, 2, 30)).day, '2026-12-04');   // 23:30 locales
});

test('trackingSql: hoy consulta solo k=0; el baseline k=1..4 mismos días de semana; partial solo la hora en curso', () => {
  const today = trackingSql(NOW, [['viajanet-site', 'B2C', 'Online']], 'today');
  assert.match(today, /\(0, DATE '2026-12-04'\)/);
  assert.doesNotMatch(today, /\(1, DATE/);
  assert.match(today, /< '14:40'/);
  assert.match(today, /e\.event_date IN \('2026-12-04','2026-12-05'\)/);   // filtro constante por partición
  assert.match(today, /\('viajanet-site','B2C','Online'\)/);
  const full = trackingSql(NOW, [], 'full');
  ['2026-11-27', '2026-11-20', '2026-11-13', '2026-11-06'].forEach((d) => assert.ok(full.includes(`DATE '${d}'`), d));
  assert.doesNotMatch(full, /hour\(r\.ts\) = 14/);
  const partial = trackingSql(NOW, [], 'partial');
  assert.match(partial, /hour\(r\.ts\) = 14/);
  assert.match(partial, /-1 AS hr/);
  assert.match(gbSql(NOW, [], 'today'), /pln_sales_fact_nrt_sales/);
});

test('trackingSql: comillas en el nombre de un canal no rompen la consulta', () => {
  assert.match(trackingSql(NOW, [["o'brien", 'B2B', 'API']], 'today'), /\('o''brien','B2B','API'\)/);
});

test('merge: horas completas y tramos anteriores cuentan "a la fecha"; la hora en curso entera no', () => {
  const row = (hr, cut, k = 1) => ['b', k, hr, cut, 'BR', 'flights', 'x', 10, 'b2b2c'];
  const out = merge({
    today: [row(13, true, 0), row(14, false, 0)],
    full: [row(13, true), row(14, true), row(15, true)],
    partial: [row(-1, 3), row(-1, 4), row(-1, 5)],   // tramos 3 (14:30) / 4 (14:40, el actual) / 5
  }, NOW);
  const byCut = (k, hr) => out.filter((r) => r[1] === k && r[2] === hr).map((r) => r[3]);
  assert.deepEqual(byCut(0, 13), [1]);
  assert.deepEqual(byCut(0, 14), [0]);
  assert.deepEqual(byCut(1, 13), [1]);    // hora completa
  assert.deepEqual(byCut(1, 14), [0]);    // la hora en curso entera queda fuera del "a la fecha"
  assert.deepEqual(byCut(1, 15), [0]);
  const partial = out.filter((r) => r[2] === -1);
  assert.deepEqual(partial.map((r) => r[3]), [1]);   // solo el tramo 3, anterior al actual (4)
});

// Trino simulado: cuenta consultas y responde según qué pieza pide.
function fakeTrino(counter) {
  return async (url, init) => {
    if (init && init.method === 'POST') {
      const sql = String(init.body);
      let kind, cols, data;
      if (/FROM data\.analytics\.bi_sales_fact_sales_recognition/.test(sql)) { kind = 'chmap'; cols = ['channel', 'lob', 'parent']; data = [['android-app', 'B2C', 'Online']]; }
      else {
        const gb = /pln_sales_fact_nrt_sales/.test(sql);
        const part = /\(0, DATE/.test(sql) ? 'today' : /hour\([re]\.ts\) = \d+/.test(sql) ? 'partial' : 'full';
        kind = (gb ? 'gb-' : 'att-') + part;
        cols = ['metric', 'k', 'hr', 'cut', 'country', 'product', 'channel', 'seg', 'n'];
        const k = part === 'today' ? 0 : 1;
        data = [[gb ? 'gb' : 'booking', k, part === 'partial' ? -1 : 13, part === 'partial' ? 3 : part === 'today', 'BR', 'flights', 'android-app', 'b2c', 5]];
      }
      counter[kind] = (counter[kind] || 0) + 1;
      return { ok: true, json: async () => ({ columns: cols.map((name) => ({ name })), data }) };
    }
    throw new Error('sin nextUri');
  };
}

test('createRealtime: baseline y canal→línea se consultan una vez; hoy se refresca en segundo plano y el botón lo fuerza', async () => {
  let t = NOW;
  const counter = {};
  const rt = createRealtime({ secrets: { DATALAKE_USER: 'u', DATALAKE_PASSWORD: 'p' } }, { fetchFn: fakeTrino(counter), now: () => t });
  const first = await rt.get();
  assert.equal(counter.chmap, 1);
  assert.equal(counter['att-full'], 1);
  assert.equal(counter['att-partial'], 1);
  assert.equal(counter['att-today'], 1);
  assert.equal(counter['gb-today'], 1);
  assert.deepEqual(first.fields, ['m', 'k', 'hr', 'cut', 'country', 'product', 'channel', 'n', 'seg']);
  assert.equal(first.cutAt, '14:40');
  assert.ok(first.rows.length >= 3);

  await rt.get();   // dentro de los 60 s: sin consultas nuevas
  assert.equal(counter['att-today'], 1);

  t += 90 * 1000;   // hoy vencido: responde al instante con lo último y refresca atrás
  await rt.get();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(counter['att-today'], 2);
  assert.equal(counter['att-full'], 1);   // el baseline no se vuelve a pedir
  assert.equal(counter.chmap, 1);

  t += 20 * 1000;
  await rt.get({ force: true });
  assert.equal(counter['att-today'], 3);
  await rt.get({ force: true });          // el botón no puede lanzar otra consulta antes de 15 s
  assert.equal(counter['att-today'], 3);

  t += 3600 * 1000;                        // cambia la hora: el baseline de la hora en curso se vuelve a pedir
  await rt.get();
  assert.equal(counter['att-partial'], 2);
});

test('createRealtime: sin credenciales responde 503 con el motivo', async () => {
  const rt = createRealtime({ secrets: {} }, { fetchFn: async () => { throw new Error('no debería llamar'); }, now: () => NOW });
  const saved = { u: process.env.DATALAKE_USER, p: process.env.DATALAKE_PASSWORD };
  delete process.env.DATALAKE_USER; delete process.env.DATALAKE_PASSWORD;
  try {
    await assert.rejects(() => rt.get(), (e) => e.status === 503 && /DATALAKE_USER/.test(e.message));
  } finally {
    if (saved.u) process.env.DATALAKE_USER = saved.u;
    if (saved.p) process.env.DATALAKE_PASSWORD = saved.p;
  }
});
