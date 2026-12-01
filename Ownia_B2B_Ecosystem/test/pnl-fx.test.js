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
