'use strict';
// Consultas a archivos Parquet de HTML WORLD con DuckDB (@duckdb/node-api). Los .parquet los escribe Daily_Dashboard/html_world_sync.py
// y llegan al file store como cualquier otro archivo de la carpeta Daily (Drive → espejo → DynamoDB en Ownia, o _store/ en local).
// DuckDB necesita una ruta de archivo, no un Buffer: el archivo se baja una vez a un directorio temporal (clave = sha256) y se consulta de ahí.
//
// Salida de emergencia: HTML_WORLD_PARQUET=0 apaga todo (disponible() = false) y los módulos caen al JSON de siempre.
// Si @duckdb/node-api no carga (binario nativo ausente), tampoco se cae el server: disponible() = false con el motivo.
// Dev local: HTML_WORLD_PARQUET_DIR = carpeta con los .parquet (tiene prioridad sobre el store).
const fs = require('fs');
const os = require('os');
const path = require('path');

const DAILY_FOLDER_ID = '1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh';
const TMP_DIR = path.join(os.tmpdir(), 'hw-parquet');

let duck = null, duckError = null, instance = null, conn = null;
function cargarDuck() {
  if (duck || duckError) return duck;
  try { duck = require('@duckdb/node-api'); } catch (e) { duckError = e.message; }
  return duck;
}

/** ¿Se puede consultar Parquet en este server? { ok, motivo } */
function disponible() {
  if (process.env.HTML_WORLD_PARQUET === '0') return { ok: false, motivo: 'apagado con HTML_WORLD_PARQUET=0' };
  if (!cargarDuck()) return { ok: false, motivo: 'DuckDB no carga: ' + duckError };
  return { ok: true, motivo: null };
}

async function conexion() {
  if (conn) return conn;
  instance = await cargarDuck().DuckDBInstance.create(':memory:');
  conn = await instance.connect();
  return conn;
}

/** Ruta local de un .parquet por nombre. null si no está. Con HTML_WORLD_PARQUET_DIR lee de ahí; si no, del file store (cache por sha256). */
function rutaParquet(fileStore, nombre) {
  const dir = process.env.HTML_WORLD_PARQUET_DIR;
  if (dir) { const p = path.join(dir, nombre); return fs.existsSync(p) ? p : null; }
  const f = fileStore && fileStore.findByName ? fileStore.findByName(DAILY_FOLDER_ID, nombre)[0] : null;
  if (!f) return null;
  const sha = String((f.meta && (f.meta.sha256 || f.meta.updatedAt)) || f.buf.length).replace(/[^\w-]/g, '').slice(0, 16);
  const p = path.join(TMP_DIR, `${sha}-${nombre}`);
  if (!fs.existsSync(p)) {
    fs.mkdirSync(TMP_DIR, { recursive: true });
    const tmp = `${p}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, f.buf);
    fs.renameSync(tmp, p);   // atómico: nunca queda un parquet a medio escribir
    // versiones viejas del mismo archivo
    for (const x of fs.readdirSync(TMP_DIR)) if (x.endsWith(`-${nombre}`) && x !== path.basename(p)) { try { fs.unlinkSync(path.join(TMP_DIR, x)); } catch (e) { /* en uso */ } }
  }
  return p;
}

const NUMERICO = /^(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|UHUGEINT|DECIMAL|FLOAT|DOUBLE)/;

/**
 * Corre `sql` con parámetros posicionales ($1, $2…) y devuelve un array de objetos. Las columnas numéricas vuelven como Number
 * (DuckDB devuelve HUGEINT / DECIMAL como string: un SUM de enteros es HUGEINT).
 * Los nombres de archivo van con `FROM read_parquet('${ruta}')`: la ruta sale de rutaParquet(), nunca de la entrada del usuario.
 */
async function consultar(sql, params = []) {
  const d = disponible();
  if (!d.ok) throw new Error('Parquet no disponible: ' + d.motivo);
  const c = await conexion();
  const reader = params.length ? await c.runAndReadAll(sql, params) : await c.runAndReadAll(sql);
  const nombres = reader.columnNames(), tipos = reader.columnTypes().map((t) => String(t));
  return reader.getRowObjectsJson().map((r) => {
    const o = {};
    nombres.forEach((n, i) => { const v = r[n]; o[n] = v != null && NUMERICO.test(tipos[i]) ? Number(v) : v; });
    return o;
  });
}

/** Comillas simples escapadas para meter una ruta en SQL. */
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

module.exports = { disponible, rutaParquet, consultar, lit, TMP_DIR };
