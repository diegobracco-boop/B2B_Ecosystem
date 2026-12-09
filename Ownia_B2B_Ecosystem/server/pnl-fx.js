'use strict';
// Tipos de cambio (FX) del consolidador (compartido.fx_b2b_ecosystem_397, consolidador_leer.py fx) en el MISMO formato que
// readFxTable_ de los módulos GAS (Hub, P&L Accounting, P&L Managerial, Daily), que hoy lo arman desde tc_plana_flat.xlsx de Drive:
//   { actuals: {'pais§AAAA-MM': tc}, budget: {…}, forecast: {…}, lrr: {…} }   (pais en minúscula y sin tildes, en castellano; tc = moneda local por USD)
// fxDesdeXlsx reproduce readFxTable_ sobre el xlsx y compararFx dice clave por clave si coinciden (/consolidador/fx-comparar).
const { parseWorkbook } = require('./gas-sheets');

const FX_FILE_ID = '1SEh9vLWCbE6PslnUntUghhInonuLdYZ5';   // tc_plana_flat.xlsx (FX_FILE_ID de los módulos GAS)
const ESCENARIOS_XLSX = ['actuals', 'budget', 'forecast', 'lrr'];
const MES_XLSX = { abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, sept: 9, oct: 10, nov: 11, dic: 12, ene: 1, feb: 2, mar: 3 };
// Escenario de la tabla de conso → el del xlsx. RR y otros no existen en el xlsx: quedan en `sinMapear`.
const ESCENARIO_CONSO = { act: 'actuals', bgt: 'budget', fc1: 'forecast', fc: 'forecast', lrr: 'lrr' };
// `currency` de conso (país en inglés o código ISO) → país del xlsx. euro/eur se ignora, igual que en readFxTable_.
const PAIS_CONSO = {
  argentina: 'argentina', brazil: 'brasil', brasil: 'brasil', chile: 'chile', colombia: 'colombia', mexico: 'mexico', peru: 'peru',
  uruguay: 'uruguay', ecuador: 'ecuador', spain: 'espana', espana: 'espana', paraguay: 'paraguay', bolivia: 'bolivia',
  ars: 'argentina', brl: 'brasil', clp: 'chile', cop: 'colombia', mxn: 'mexico', pen: 'peru', uyu: 'uruguay', pyg: 'paraguay', bob: 'bolivia',
};
const IGNORAR = new Set(['euro', 'eur']);

const norm = (s) => String(s == null ? '' : s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const ym = (anioFin, mes) => `${mes >= 4 ? anioFin - 1 : anioFin}-${String(mes).padStart(2, '0')}`;   // año fiscal (abr-mar) → mes calendario
const vacio = () => Object.fromEntries(ESCENARIOS_XLSX.map((k) => [k, {}]));

/** Filas de leer_fx() (scenario, year 'FY27', mes 1-12, currency, rate) → formato readFxTable_. */
function fxDesdeConso(rows) {
  const fx = vacio();
  const sinMapear = { scenario: {}, currency: {} };
  const duplicadas = [];
  for (const r of rows || []) {
    const esc = ESCENARIO_CONSO[norm(r.scenario)];
    const cur = norm(r.currency);
    if (!esc) { sinMapear.scenario[r.scenario] = (sinMapear.scenario[r.scenario] || 0) + 1; continue; }
    if (IGNORAR.has(cur)) continue;
    const pais = PAIS_CONSO[cur];
    if (!pais) { sinMapear.currency[r.currency] = (sinMapear.currency[r.currency] || 0) + 1; continue; }
    const m = /^FY(\d{2})$/i.exec(String(r.year || '').trim());
    const mes = Number(r.mes);
    const tc = Number(r.rate);
    if (!m || !(mes >= 1 && mes <= 12) || !(tc > 0)) continue;
    const k = `${pais}§${ym(2000 + Number(m[1]), mes)}`;
    if (fx[esc][k] !== undefined && fx[esc][k] !== tc) duplicadas.push({ escenario: esc, clave: k, valores: [fx[esc][k], tc] });
    fx[esc][k] = tc;
  }
  return { fx, sinMapear, duplicadas };
}

/** tc_plana_flat.xlsx → formato readFxTable_ (misma lógica que la función GAS: columnas por nombre, primera hoja). */
function fxDesdeXlsx(buf) {
  const sh = parseWorkbook(buf).sheets[0];
  if (!sh) throw new Error('el xlsx no tiene hojas');
  const cell = (r, c) => { const x = sh.cells.get(`${r},${c}`); return x ? x.v : ''; };
  const hdr = {};
  for (let c = 1; c <= sh.lastCol; c++) hdr[norm(cell(1, c))] = c;
  for (const h of ['escenario', 'ano', 'mes', 'pais', 'dato']) if (!hdr[h]) throw new Error(`falta la columna "${h}"`);
  const fx = vacio();
  for (let r = 2; r <= sh.lastRow; r++) {
    const esc = norm(cell(r, hdr.escenario));
    if (!fx[esc]) continue;
    const mm = MES_XLSX[norm(cell(r, hdr.mes))];
    const fy = parseInt(cell(r, hdr.ano), 10);
    const tc = parseFloat(cell(r, hdr.dato));
    const pai = norm(cell(r, hdr.pais));
    if (!mm || !fy || !(tc > 0) || !pai || pai === 'euro') continue;
    fx[esc][`${pai}§${ym(fy, mm)}`] = tc;
  }
  return fx;
}

const TOL_REL = 1e-9;

/** Clave por clave, escenario por escenario. `iguales` exige el mismo número (salvo redondeo de punto flotante). */
function compararFx(conso, drive, { top = 30 } = {}) {
  const out = {};
  let todoIgual = true;
  for (const esc of ESCENARIOS_XLSX) {
    const C = conso[esc] || {}; const D = drive[esc] || {};
    let iguales = 0; const distintas = []; const soloDrive = []; const soloConso = [];
    for (const [k, vd] of Object.entries(D)) {
      if (C[k] === undefined) { soloDrive.push(k); continue; }
      if (Math.abs(C[k] - vd) <= TOL_REL * Math.max(Math.abs(vd), Math.abs(C[k]))) iguales++;
      else distintas.push({ clave: k, drive: vd, conso: C[k], difPct: vd ? (C[k] / vd - 1) * 100 : null });
    }
    for (const k of Object.keys(C)) if (D[k] === undefined) soloConso.push(k);
    distintas.sort((a, b) => Math.abs(b.difPct || 0) - Math.abs(a.difPct || 0));
    if (distintas.length || soloDrive.length) todoIgual = false;
    out[esc] = { claves: { drive: Object.keys(D).length, conso: Object.keys(C).length }, iguales,
      distintas: distintas.length, soloDrive: soloDrive.length, soloConso: soloConso.length,
      ejemplosDistintas: distintas.slice(0, top), ejemplosSoloDrive: soloDrive.sort().slice(0, top), ejemplosSoloConso: soloConso.sort().slice(0, top) };
  }
  return { todoIgual, escenarios: out };
}

/**
 * El FX que usa el organic (gas-extras/fx-consolidador.js reemplaza readFxTable_ con esto). Todo sale de la tabla de conso:
 *  - actuals: ACT hasta el último mes cerrado (`ultimoCerrado`, AAAA-MM-01); después, el RR (decisión 2026-12-01: hoy el TC de los meses
 *    abiertos es el del run rate, que es la tasa plana que traía tc_plana_flat.xlsx). Cuando confirmen el ACT proyectado, se cambia acá.
 *  - budget: BGT · forecast: FC1 · lrr: LRR solo después de `lrrHasta` (los meses anteriores usan el TC Actuals, como con el xlsx).
 *  - España NO se convierte (el xlsx no la tenía): ver SIN_CONVERTIR.
 */
const SIN_CONVERTIR = new Set(['espana']);
function fxParaOrganic(rows, { ultimoCerrado, lrrHasta, actHasta }) {
  // `actHasta` (AAAA-MM-01): último mes cuyo TC sale de ACT aunque el P&L no lo haya cerrado todavía (2026-12-09: nov real, dic–mar RR).
  // Nunca antes del último cerrado.
  const corte = [ultimoCerrado, actHasta].filter(Boolean).map((s) => String(s).slice(0, 7)).sort().pop();
  const corteLrr = String(lrrHasta).slice(0, 7);
  const base = fxDesdeConso(rows);
  const rr = fxDesdeConso((rows || []).filter((r) => norm(r.scenario) === 'rr').map((r) => ({ ...r, scenario: 'ACT' }))).fx.actuals;
  const fx = vacio();
  const ymDe = (k) => k.split('§')[1];
  const pasa = (k) => !SIN_CONVERTIR.has(k.split('§')[0]);
  for (const [k, v] of Object.entries(base.fx.actuals)) if (pasa(k) && ymDe(k) <= corte) fx.actuals[k] = v;
  for (const [k, v] of Object.entries(rr)) if (pasa(k) && ymDe(k) > corte) fx.actuals[k] = v;
  for (const esc of ['budget', 'forecast']) for (const [k, v] of Object.entries(base.fx[esc])) if (pasa(k)) fx[esc][k] = v;
  for (const [k, v] of Object.entries(base.fx.lrr)) if (pasa(k) && ymDe(k) > corteLrr) fx.lrr[k] = v;
  // `rr`: TC de la ronda RR vigente desde el mes siguiente a lrrHasta (incluye el mes recién cerrado): el goal "Run Rate" del Hub (Codigo.js
  // lastRunRateRowsOrg_). Slot propio para no mover el `lrr` que usa el Accounting.
  fx.rr = {};
  for (const [k, v] of Object.entries(rr)) if (pasa(k) && ymDe(k) > corteLrr) fx.rr[k] = v;
  for (const k of ['actuals', 'budget', 'forecast']) if (!Object.keys(fx[k]).length) throw new Error(`la tabla de FX del consolidador no trae tipos de cambio de "${k}"`);
  return { fx, duplicadas: base.duplicadas };
}

/** Valores crudos de la tabla de conso (para ver el vocabulario: escenarios, monedas, años). */
function vocabulario(rows) {
  const cuenta = (campo) => {
    const m = {};
    for (const r of rows || []) m[r[campo]] = (m[r[campo]] || 0) + 1;
    return m;
  };
  return { filas: (rows || []).length, scenario: cuenta('scenario'), year: cuenta('year'), currency: cuenta('currency') };
}

module.exports = { FX_FILE_ID, fxParaOrganic, fxDesdeConso, fxDesdeXlsx, compararFx, vocabulario };
