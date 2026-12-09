'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fxDesdeConso, fxDesdeXlsx, compararFx, vocabulario } = require('../server/pnl-fx');

const XLSX = fs.readFileSync(path.join(__dirname, 'fixtures', 'tc_plana_demo.xlsx'));

test('fxDesdeXlsx: mismo formato que readFxTable_ (año fiscal → mes calendario, sin Euro ni escenarios ajenos)', () => {
  assert.deepEqual(fxDesdeXlsx(XLSX), {
    actuals: { 'brasil§2026-04': 5.5, 'mexico§2027-01': 18.25 },
    budget: { 'brasil§2026-04': 5.8 },
    forecast: { 'brasil§2026-04': 5.6 },
    lrr: {},
  });
});

test('fxDesdeConso: escenarios y monedas de conso al vocabulario del xlsx; lo que no mapea queda a la vista', () => {
  const rows = [
    { scenario: 'ACT', year: 'FY27', mes: 4, currency: 'Brazil', rate: 5.5 },
    { scenario: 'ACT', year: 'FY27', mes: 1, currency: 'MXN', rate: 18.25 },
    { scenario: 'BGT', year: 'FY27', mes: 4, currency: 'Brazil', rate: 5.8 },
    { scenario: 'FC1', year: 'FY27', mes: 4, currency: 'Brazil', rate: 5.6 },
    { scenario: 'ACT', year: 'FY27', mes: 4, currency: 'EUR', rate: 0.9 },
    { scenario: 'RR', year: 'FY27', mes: 4, currency: 'Brazil', rate: 9 },
    { scenario: 'ACT', year: 'FY27', mes: 4, currency: 'Marte', rate: 1 },
  ];
  const r = fxDesdeConso(rows);
  assert.deepEqual(r.sinMapear, { scenario: { RR: 1 }, currency: { Marte: 1 } });
  assert.deepEqual(r.duplicadas, []);
  const cmp = compararFx(r.fx, fxDesdeXlsx(XLSX));
  assert.equal(cmp.todoIgual, true);
  assert.equal(cmp.escenarios.actuals.iguales, 2);
  assert.equal(vocabulario(rows).currency.Brazil, 4);
});

test('compararFx: avisa diferencias y claves de un solo lado; fxDesdeConso marca duplicadas', () => {
  const r = fxDesdeConso([
    { scenario: 'ACT', year: 'FY27', mes: 4, currency: 'Brazil', rate: 5.4 },
    { scenario: 'ACT', year: 'FY27', mes: 4, currency: 'Brasil', rate: 5.5 },
    { scenario: 'BGT', year: 'FY27', mes: 5, currency: 'Brazil', rate: 5.8 },
  ]);
  assert.equal(r.duplicadas.length, 1);
  const cmp = compararFx(r.fx, fxDesdeXlsx(XLSX));
  assert.equal(cmp.todoIgual, false);
  assert.equal(cmp.escenarios.actuals.soloDrive, 1);           // México
  assert.equal(cmp.escenarios.budget.soloConso, 1);            // mayo
  assert.equal(cmp.escenarios.budget.soloDrive, 1);            // abril
});

test('fxParaOrganic: ACT hasta el último cerrado, RR después; LRR solo después de lrrHasta; España sin convertir', () => {
  const { fxParaOrganic } = require('../server/pnl-fx');
  const rows = [
    { scenario: 'ACT', year: 'FY27', mes: 10, currency: 'Brazil', rate: 5.38 },
    { scenario: 'ACT', year: 'FY27', mes: 11, currency: 'Brazil', rate: 5.17 },   // proyectado: no se usa
    { scenario: 'RR', year: 'FY27', mes: 10, currency: 'Brazil', rate: 9 },       // mes cerrado: no se usa
    { scenario: 'RR', year: 'FY27', mes: 11, currency: 'Brazil', rate: 5.65 },
    { scenario: 'ACT', year: 'FY27', mes: 10, currency: 'Spain', rate: 0.9 },
    { scenario: 'BGT', year: 'FY27', mes: 11, currency: 'Brazil', rate: 5.8 },
    { scenario: 'FC1', year: 'FY27', mes: 11, currency: 'Brazil', rate: 5.6 },
    { scenario: 'LRR', year: 'FY27', mes: 9, currency: 'Brazil', rate: 5.189 },
    { scenario: 'LRR', year: 'FY27', mes: 10, currency: 'Brazil', rate: 5.19 },
  ];
  const { fx } = fxParaOrganic(rows, { ultimoCerrado: '2026-10-01', lrrHasta: '2026-09-01' });
  assert.deepEqual(fx, {
    actuals: { 'brasil§2026-10': 5.38, 'brasil§2026-11': 5.65 },
    budget: { 'brasil§2026-11': 5.8 }, forecast: { 'brasil§2026-11': 5.6 }, lrr: { 'brasil§2026-10': 5.19 },
    rr: { 'brasil§2026-10': 9, 'brasil§2026-11': 5.65 },   // TC de la ronda RR desde el mes siguiente a lrrHasta (goal Run Rate del Hub)
  });
  assert.throws(() => fxParaOrganic([], { ultimoCerrado: '2026-10-01', lrrHasta: '2026-09-01' }), /actuals/);
});

test('fxParaOrganic: actHasta extiende el ACT más allá del último cerrado (nov real, dic RR)', () => {
  const { fxParaOrganic } = require('../server/pnl-fx');
  const rows = [
    { scenario: 'ACT', year: 'FY27', mes: 11, currency: 'Brazil', rate: 5.47 },
    { scenario: 'ACT', year: 'FY27', mes: 12, currency: 'Brazil', rate: 5.2 },
    { scenario: 'RR', year: 'FY27', mes: 11, currency: 'Brazil', rate: 5.17 },
    { scenario: 'RR', year: 'FY27', mes: 12, currency: 'Brazil', rate: 5.3 },
    { scenario: 'BGT', year: 'FY27', mes: 11, currency: 'Brazil', rate: 5.8 },
    { scenario: 'FC1', year: 'FY27', mes: 11, currency: 'Brazil', rate: 5.6 },
  ];
  const { fx } = fxParaOrganic(rows, { ultimoCerrado: '2026-10-01', lrrHasta: '2026-09-01', actHasta: '2026-11-01' });
  assert.deepEqual(fx.actuals, { 'brasil§2026-11': 5.47, 'brasil§2026-12': 5.3 });
  // actHasta anterior al último cerrado no lo achica
  const r2 = fxParaOrganic(rows, { ultimoCerrado: '2026-12-01', lrrHasta: '2026-09-01', actHasta: '2026-11-01' });
  assert.deepEqual(r2.fx.actuals, { 'brasil§2026-11': 5.47, 'brasil§2026-12': 5.2 });
});

test('gas-extras/fx-consolidador.js: readFxTable_ y _fxMod_ salen del host; sin FX falla con el motivo', () => {
  const vm = require('vm');
  const code = fs.readFileSync(path.join(__dirname, '..', 'server', 'gas-extras', 'fx-consolidador.js'), 'utf8');
  const fx = { actuals: { 'brasil§2026-11': 5.65 }, budget: {}, forecast: {}, lrr: {} };
  let host = { fx, fxVersion: 3 };
  const ctx = vm.createContext({ __owniaPnlCanon_: () => host });
  vm.runInContext('function readFxTable_() { return "xlsx"; } function _fxMod_() { return -1; }', ctx);
  vm.runInContext(code, ctx);
  const r = vm.runInContext('readFxTable_()', ctx);
  assert.equal(r.actuals['brasil§2026-11'], 5.65);
  r.actuals['brasil§2026-11'] = 0;
  assert.equal(fx.actuals['brasil§2026-11'], 5.65, 'devuelve una copia');
  assert.equal(vm.runInContext('_fxMod_()', ctx), 3);
  host = { fx: null, errorFx: 'permission denied' };
  assert.throws(() => vm.runInContext('readFxTable_()', ctx), /permission denied/);
});
