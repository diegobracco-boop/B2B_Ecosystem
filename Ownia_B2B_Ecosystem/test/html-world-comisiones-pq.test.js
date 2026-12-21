'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ps = require('../server/parquet-store');
const { consultarComisiones } = require('../server/html-world-comisiones');
const { consultarComisionesPq } = require('../server/html-world-comisiones-pq');

// Mismos datos en JSON ({cols, rows}) y en Parquet: las dos versiones tienen que dar lo mismo con cualquier combinación de filtros.
const AP_COLS = ['mes', 'pais', 'agency_code', 'producto', 'componente', 'viaje', 'gb', 'ordenes', 'nr', 'comision'];
const AP_ROWS = [
  ['2026-04', 'Brasil', 'AG1', 'Flights', '-', 'Int', 1000, 10, 100, -60],
  ['2026-04', 'Brasil', 'AG2', 'Packages General', 'Vuelos', 'Nac', 500, 5, 50, -40],
  ['2026-05', 'Brasil', 'AG2', 'Packages General', 'Hoteles', 'Int', 800, 4, 80, -8],
  ['2026-05', 'México', 'AG3', 'Hotels', '-', 'Nac', 300, 3, 30, -9],
  ['2026-05', 'México', 'AG1', 'Packages General', 'Disney', 'Int', 200, 2, 20, -2],
  ['2026-11', 'Chile', 'AG3', 'Cars', '-', 'Int', 100, 1, 10, -1],
  ['2026-12', 'Chile', 'AG3', 'Cars', '-', 'Int', 999, 9, 99, -99],   // mes abierto: no entra
];
const CAR = { cols: ['agency_code', 'agency_name', 'grupo', 'kam', 'director'], rows: [['AG1', 'Viajes Uno', 'AG1', 'ana', 'dir1'], ['AG2', 'Ágora Tour', 'AG2', 'SIN KAM', 'dir1'], ['AG3', 'Tres SA', 'AG3', 'ana', 'dir2']] };
const json = { hasta: '2026-12-10', agencias_prod: { cols: AP_COLS, rows: AP_ROWS }, cartera: CAR };

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-pq-com-'));
const P = (n) => path.join(DIR, n).replace(/\\/g, '/');
const values = (rows) => rows.map((r) => '(' + r.map((v) => (typeof v === 'number' ? v : ps.lit(v))).join(',') + ')').join(',');
test.before(async () => {
  const w = (n, cols, rows) => ps.consultar(`COPY (SELECT * FROM (VALUES ${values(rows)}) t(${cols.join(',')})) TO ${ps.lit(P(n))} (FORMAT PARQUET)`);
  await w('hw_agencias_prod.parquet', AP_COLS, AP_ROWS);
  await w('hw_cartera.parquet', CAR.cols, CAR.rows);
  await w('hw_meta.parquet', ['hasta'], [['2026-12-10']]);
  process.env.HTML_WORLD_PARQUET_DIR = DIR;
});
test.after(() => { delete process.env.HTML_WORLD_PARQUET_DIR; fs.rmSync(DIR, { recursive: true, force: true }); });

const limpiar = (o) => { const c = JSON.parse(JSON.stringify(o)); delete c.nota; for (const a of c.topAgencias || []) delete a.pais; return c; };

test('Comisiones: Parquet y JSON dan lo mismo con 10 combinaciones de filtros', async () => {
  const casos = [{}, { pais: 'Brasil' }, { pais: 'México', viaje: 'Nac' }, { producto: 'Packages General' }, { componente: 'Vuelos' }, { componente: 'Hoteles', viaje: 'Int' },
    { producto: 'Flights', pais: 'Brasil' }, { kam: 'ana' }, { kam: 'SIN KAM', producto: 'Packages General' }, { agencia: 'AG2' }, { q: 'agora' }];
  for (const c of casos) {
    const a = limpiar(consultarComisiones(json, c)), b = limpiar(await consultarComisionesPq(null, c));
    assert.deepStrictEqual(b, a, 'filtros ' + JSON.stringify(c));
  }
});

test('Comisiones Parquet: no suma el mes abierto y devuelve null sin archivos', async () => {
  const r = await consultarComisionesPq(null, {});
  assert.strictEqual(r.ultimoCerrado, '2026-11');
  assert.strictEqual(r.kpis.comision, 60 + 40 + 8 + 9 + 2 + 1);
  process.env.HTML_WORLD_PARQUET_DIR = path.join(DIR, 'vacio');
  try { assert.strictEqual(await consultarComisionesPq(null, {}), null); } finally { process.env.HTML_WORLD_PARQUET_DIR = DIR; }
});
