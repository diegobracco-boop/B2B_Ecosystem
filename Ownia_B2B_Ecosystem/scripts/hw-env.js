// Preload para dev local de HTML WORLD: el consolidador del P&L solo se alcanza desde Ownia, así que
// local se lee el P&L de los JSON espejados en _store (node -r ./scripts/hw-env.js scripts/dev-local.js).
const path = require('path');
process.env.HTML_WORLD_FUENTE = process.env.HTML_WORLD_FUENTE || 'drive';
// El _store es el de Ownia_B2B_Ecosystem/ aunque el server se lance desde la raíz del repo (dev-local usa FILE_STORE_DIR relativo al cwd).
process.env.FILE_STORE_DIR = process.env.FILE_STORE_DIR || path.resolve(__dirname, '..', '_store');
// Pestaña Venta: html_venta.json todavía no está en Drive → carpeta local con los JSON por clave (daily, venta_mtd, venta_mensual, daily_agencia, ajustes).
// Se genera con (desde Daily_Dashboard/, DATALAKE_HOST=datalake.despegar.com):
//   py html_world_sync.py --solo-venta --venta-dir ../Ownia_B2B_Ecosystem/_store/_venta_dev
// Cuando html_venta.json esté en el _store (mirror), el server lo prefiere solo y esto deja de usarse.
const ventaDev = path.resolve(__dirname, '..', '_store', '_venta_dev');
if (!process.env.HTML_VENTA_DIR && require('fs').existsSync(path.join(ventaDev, 'daily.json'))) process.env.HTML_VENTA_DIR = ventaDev;
// Pestaña Producto: idem, carpeta local con producto.json, producto_meses.json y producto_mes_N.json (nombres del API). Se genera con (desde Daily_Dashboard/):
//   py html_world_sync.py --solo-producto --producto-dir ../Ownia_B2B_Ecosystem/_store/_producto_dev
const productoDev = path.resolve(__dirname, '..', '_store', '_producto_dev');
if (!process.env.HTML_PRODUCTO_DIR && require('fs').existsSync(path.join(productoDev, 'producto.json'))) process.env.HTML_PRODUCTO_DIR = productoDev;
// Pestaña Recurrencia: recurrencia_agencias.json / recurrencia_b2b.json todavía no están en el _store → carpeta local. Se genera con (desde Daily_Dashboard/):
//   py recurrencia_sync.py --no-upload --out ../Ownia_B2B_Ecosystem/_store/_recurrencia_dev
const recurrenciaDev = path.resolve(__dirname, '..', '_store', '_recurrencia_dev');
if (!process.env.HTML_RECURRENCIA_DIR && require('fs').existsSync(path.join(recurrenciaDev, 'recurrencia_agencias.json'))) process.env.HTML_RECURRENCIA_DIR = recurrenciaDev;

// Comisiones por producto / componente de carrito / agencia: html_world.json con el bloque agencias_prod (todavía no publicado en Drive). Se genera con (desde Daily_Dashboard/):
//   py html_world_sync.py --out ../Ownia_B2B_Ecosystem/_store/_hw_dev/html_world.json
const hwDev = path.resolve(__dirname, '..', '_store', '_hw_dev', 'html_world.json');
if (!process.env.HTML_WORLD_JSON && require('fs').existsSync(hwDev)) process.env.HTML_WORLD_JSON = hwDev;

// Parquet (hw_* / hv_*, DuckDB): carpeta local con los .parquet. Se genera con (desde Daily_Dashboard/):
//   py html_world_sync.py --venta --parquet-dir ../Ownia_B2B_Ecosystem/_store/_pq_dev
const pqDev = path.resolve(__dirname, '..', '_store', '_pq_dev');
if (!process.env.HTML_WORLD_PARQUET_DIR && require('fs').existsSync(pqDev)) process.env.HTML_WORLD_PARQUET_DIR = pqDev;
// Pestaña Semanal: semanal_html.json (+ recurrencia_b2b.json para Alta Frecuencia) en carpeta local hasta que estén en el _store. Se genera con (desde Daily_Dashboard/):
//   py semanal_sync.py --out ../Ownia_B2B_Ecosystem/_store/_semanal_dev   (y copiar ahí recurrencia_b2b.json)
const semanalDev = path.resolve(__dirname, '..', '_store', '_semanal_dev');
if (!process.env.SEMANAL_DIR && require('fs').existsSync(path.join(semanalDev, 'semanal_html.json'))) process.env.SEMANAL_DIR = semanalDev;
