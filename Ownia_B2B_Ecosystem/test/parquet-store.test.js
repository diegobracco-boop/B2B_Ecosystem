'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ps = require('../server/parquet-store');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-pq-test-'));
const PQ = path.join(DIR, 'demo.parquet').replace(/\\/g, '/');
test.after(() => { fs.rmSync(DIR, { recursive: true, force: true }); });

test('DuckDB carga y consulta un Parquet; las sumas vuelven como Number', async () => {
  assert.strictEqual(ps.disponible().ok, true);
  // DuckDB mismo escribe el Parquet de prueba (el de producción lo escribe pyarrow en html_world_sync.py)
  await ps.consultar(`COPY (SELECT * FROM (VALUES ('2026-04','Brasil',100,-5),('2026-04','Chile',50,-1),('2026-05','Brasil',70,-2)) t(mes,pais,gb,comision)) TO ${ps.lit(PQ)} (FORMAT PARQUET)`);
  const r = await ps.consultar(`SELECT pais, SUM(gb) AS gb, SUM(-comision) AS com FROM read_parquet(${ps.lit(PQ)}) WHERE mes <= $1 GROUP BY 1 ORDER BY 1`, ['2026-04']);
  assert.deepStrictEqual(r, [{ pais: 'Brasil', gb: 100, com: 5 }, { pais: 'Chile', gb: 50, com: 1 }]);
  assert.strictEqual(typeof r[0].gb, 'number');
});

test('rutaParquet: HTML_WORLD_PARQUET_DIR tiene prioridad; sin archivo da null', () => {
  process.env.HTML_WORLD_PARQUET_DIR = DIR;
  try {
    assert.ok(ps.rutaParquet(null, 'demo.parquet').endsWith('demo.parquet'));
    assert.strictEqual(ps.rutaParquet(null, 'no_existe.parquet'), null);
  } finally { delete process.env.HTML_WORLD_PARQUET_DIR; }
});

test('rutaParquet: baja el archivo del file store a un temporal por sha y borra versiones viejas', () => {
  const buf = fs.readFileSync(PQ);
  const store = (sha) => ({ findByName: () => [{ buf, meta: { sha256: sha } }] });
  const p1 = ps.rutaParquet(store('aaaa1111'), 'demo_store.parquet');
  assert.ok(fs.existsSync(p1));
  const p2 = ps.rutaParquet(store('bbbb2222'), 'demo_store.parquet');
  assert.notStrictEqual(p1, p2);
  assert.ok(fs.existsSync(p2));
  assert.ok(!fs.existsSync(p1), 'la versión vieja se limpia');
  fs.unlinkSync(p2);
});

test('HTML_WORLD_PARQUET=0 apaga Parquet (salida de emergencia) y consultar() falla con motivo claro', async () => {
  process.env.HTML_WORLD_PARQUET = '0';
  try {
    assert.strictEqual(ps.disponible().ok, false);
    await assert.rejects(() => ps.consultar('SELECT 1'), /Parquet no disponible/);
  } finally { delete process.env.HTML_WORLD_PARQUET; }
});
