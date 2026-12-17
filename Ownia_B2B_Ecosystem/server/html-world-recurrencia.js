'use strict';
// Pestaña "Recurrencia" de HTML WORLD (2026-12-17): KR "Accelerate Recurrence" (agencias HTML que compran >= 3 de las últimas 4 semanas).
//   - recurrencia_agencias.json (Daily_Dashboard/recurrencia_sync.py, cola de la card Metabase 171400): detalle por agencia de los 3 últimos
//     cortes semanales (máscara de semanas con compra por ventana de 4), KAM, país y GB por semana. Contrato en HTML_WORLD_DATA.md §9.
//   - recurrencia_b2b.json (F8): serie semana × país de frecuentes vivas (la misma que lee el Tracker).
//   - Target mensual por país: hoja Input_OKR del "Input dashboard B2B+WLs" (espejada en el almacén), KR 'Accelerate Recurrence', escenario
//     Budget, producto Total; el target de 'No Gestionadas' se reparte entre países con los mismos pesos que getRecurTargets (Daily_Dashboard/Codigo.js).
// HTML_RECURRENCIA_DIR = carpeta local con recurrencia_agencias.json y recurrencia_b2b.json, solo para validar.
const fs = require('fs');
const path = require('path');
const { parseWorkbook } = require('./gas-sheets');

const DAILY_FOLDER_ID = '1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh';
const INPUT_OKR_FILE_ID = '1RVmTXDyyugCUXJ0f6JG_croNxWNLlOLm4eAs8F52u2c';
const AG = 'recurrencia_agencias.json';
const SERIE = 'recurrencia_b2b.json';

const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
// País de la sheet / de la card → nombre del tablero (Ecuador y Other Countries = Otros)
const PAIS_HW = { brasil: 'Brasil', mexico: 'México', colombia: 'Colombia', argentina: 'Argentina', chile: 'Chile', peru: 'Perú', 'other countries': 'Otros', globales: 'Otros', ecuador: 'Otros' };
// Copia de RECUR_NOGEST_PESOS (Daily_Dashboard/Codigo.js): cómo se reparte el target de 'No Gestionadas'
const NOGEST_PESOS = {
  '2026-10': { Brasil: 382, México: 8, Perú: 4, Otros: 4, Argentina: 1, Chile: 1 },
  '2026-11': { Brasil: 380, México: 11, Perú: 4, Otros: 4, Argentina: 1, Chile: 1 },
  '2026-12': { Brasil: 376, México: 10, Perú: 4, Otros: 4, Argentina: 1, Chile: 1 },
  '2027-01': { Brasil: 383, México: 11, Perú: 4, Otros: 4, Argentina: 1, Chile: 1 },
  '2027-02': { Brasil: 378, México: 10, Perú: 4, Otros: 4, Argentina: 1, Chile: 1 },
  '2027-03': { Brasil: 383, México: 11, Perú: 4, Otros: 4, Argentina: 1, Chile: 1 },
};

function repartir(total, ym) {
  const meses = Object.keys(NOGEST_PESOS).sort();
  let mes = meses[0]; for (const m of meses) if (m <= ym) mes = m;
  const pesos = NOGEST_PESOS[mes]; const paises = Object.keys(pesos);
  const suma = paises.reduce((s, p) => s + pesos[p], 0);
  if (!total || !suma) return {};
  const partes = paises.map((p) => { const x = total * pesos[p] / suma; return { p, n: Math.floor(x), r: x - Math.floor(x) }; });
  const falta = Math.round(total) - partes.reduce((s, x) => s + x.n, 0);
  partes.slice().sort((a, b) => b.r - a.r).slice(0, Math.max(0, falta)).forEach((x) => { x.n++; });
  return Object.fromEntries(partes.map((x) => [x.p, x.n]));
}

/** Hoja Input_OKR (xlsx espejado) → { 'AAAA-MM': { Total, Brasil, México, … } } con 'No Gestionadas' repartido. null si no se puede leer. */
function targetsDesdeXlsx(buf) {
  const wb = parseWorkbook(buf);
  const sh = wb.sheets.find((s) => s.name === 'Input_OKR');
  if (!sh) return null;
  const g = (r, c) => { const x = sh.cells.get(`${r},${c}`); return x ? x.v : ''; };
  const h = {}; for (let c = 1; c <= sh.lastCol; c++) h[norm(g(1, c))] = c;
  if (!h.periodo || !h.kr || !h.valor) return null;
  const out = {};
  for (let r = 2; r <= sh.lastRow; r++) {
    if (norm(g(r, h.kr)) !== 'accelerate recurrence' || norm(g(r, h.lob)) !== 'b2b' || norm(g(r, h.escenario)).indexOf('budget') < 0 || norm(g(r, h.producto)) !== 'total') continue;
    const p = g(r, h.periodo);
    const ym = typeof p === 'number' ? new Date(Math.round((p - 25569) * 86400000)).toISOString().slice(0, 7) : null;
    const v = Number(g(r, h.valor));
    if (!ym || g(r, h.valor) === '' || Number.isNaN(v)) continue;
    const pais = String(g(r, h.pais)).trim() || 'Total';
    (out[ym] || (out[ym] = {}))[pais] = v;
  }
  const res = {};
  for (const [ym, o] of Object.entries(out)) {
    const m = {}; let ng = 0;
    for (const [k, v] of Object.entries(o)) {
      if (norm(k) === 'no gestionadas') { ng += v; continue; }
      if (norm(k) === 'total') { m.Total = (m.Total || 0) + v; continue; }
      const hw = PAIS_HW[norm(k)]; if (hw) m[hw] = (m[hw] || 0) + v;
    }
    for (const [k, v] of Object.entries(repartir(ng, ym))) m[k] = (m[k] || 0) + v;
    res[ym] = m;
  }
  return res;
}

let CACHE = { key: null, out: null };

/** { agencias, serie, targets, meta } o null si no hay recurrencia_agencias.json. `serie` y `targets` pueden ser null (se avisan aparte). */
function cargarRecurrencia(fileStore) {
  const find = (n) => (fileStore && fileStore.findByName ? fileStore.findByName(DAILY_FOLDER_ID, n)[0] : null);
  const okr = fileStore && fileStore.get ? fileStore.get(INPUT_OKR_FILE_ID) : null;
  const kOkr = okr && okr.meta ? `${okr.meta.updatedAt}:${okr.meta.sha256 || ''}` : '';
  const fa = find(AG);
  const dir = process.env.HTML_RECURRENCIA_DIR;
  let leer; let key;
  if (fa) {
    const fb = find(SERIE);
    key = `${fa.meta.updatedAt}:${fa.meta.sha256 || fa.buf.length}:${fb ? fb.meta.updatedAt : ''}|${kOkr}`;
    leer = () => [fa.buf, fb ? fb.buf : null];
  } else if (dir && fs.existsSync(path.join(dir, AG))) {
    const pa = path.join(dir, AG); const ps = path.join(dir, SERIE);
    const sa = fs.statSync(pa);
    key = `local:${sa.size}:${sa.mtimeMs}:${fs.existsSync(ps) ? fs.statSync(ps).mtimeMs : ''}|${kOkr}`;
    leer = () => [fs.readFileSync(pa), fs.existsSync(ps) ? fs.readFileSync(ps) : null];
  } else return null;
  if (CACHE.key === key) return CACHE.out;
  const [bufAg, bufSerie] = leer();
  const agencias = JSON.parse(bufAg.toString('utf8'));
  if (!agencias || !Array.isArray(agencias.rows) || !Array.isArray(agencias.cortes) || agencias.cortes.length !== 3) throw new Error('recurrencia_agencias.json con formato inesperado');
  let serie = null;
  if (bufSerie) { const j = JSON.parse(bufSerie.toString('utf8')); if (j && Array.isArray(j.rows)) serie = { cols: j.cols, rows: j.rows, generated_at: j.meta && j.meta.generated_at }; }
  let targets = null; let errTargets = null;
  try { targets = okr && okr.buf ? targetsDesdeXlsx(okr.buf) : null; if (!targets) errTargets = 'sin Input_OKR en el almacén'; } catch (e) { errTargets = e.message; }
  CACHE = { key, out: { agencias, serie, targets, errTargets } };
  return CACHE.out;
}

module.exports = { cargarRecurrencia, targetsDesdeXlsx, repartir, INPUT_OKR_FILE_ID };
