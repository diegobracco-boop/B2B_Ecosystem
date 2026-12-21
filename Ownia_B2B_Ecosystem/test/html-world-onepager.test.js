'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { onePagerSemanal, preparar, semanaIso } = require('../server/html-world-onepager');

const COLS = ['fecha', 'pais', 'producto_original', 'parent_channel', 'viaje', 'orders', 'gross_bookings', 'net_revenue', 'fvm'];
const HTML = 'Agencias afiliadas';
// Año en curso: semana cerrada lun 2026-12-07 a dom 12-13 + semana en curso hasta mié 12-16. LY = 364 días antes (2025-12-08 …).
const json = {
  meta: { last_actuals_date: '2026-12-16', generated_at: '2026-12-17T07:00:00' },
  b2b_gd: { cols: COLS, rows: [
    ['2026-12-07', 'Brasil', 'Hotels', HTML, 'Domestic', 2, 200, 20, 10],
    ['2026-12-13', 'Mexico', 'Flights', HTML, 'International', 1, 100, 10, 5],
    ['2026-12-10', 'Brasil', 'Hotels', 'API', 'Domestic', 9, 9000, 900, 90],      // API: no entra
    ['2026-12-15', 'Brasil', 'Hotels', HTML, 'International', 1, 50, 5, 2],
    ['2026-12-16', 'Uruguay', 'Cars', HTML, 'N/A', 1, 30, 3, 1],                  // Uruguay → Otros
  ] },
  b2b_gd_ly: { cols: COLS, rows: [
    ['2025-12-08', 'Brasil', 'Hotels', HTML, 'Domestic', 1, 100, 10, 5],
    ['2025-12-14', 'Mexico', 'Flights', HTML, 'International', 1, 100, 10, 5],
    ['2025-12-16', 'Brasil', 'Hotels', HTML, 'International', 1, 40, 4, 2],
    ['2025-12-18', 'Brasil', 'Hotels', HTML, 'International', 1, 999, 9, 9],      // jueves LY: fuera del parcial (CY llega a miércoles)
  ] },
  b2b_ri: { cols: COLS, rows: [['2026-12-08', 'Chile', 'Hotels', HTML, 'Domestic', 1, 70, 7, 3], ['2026-12-16', 'Chile', 'Hotels', HTML, 'Domestic', 1, 5, 1, 1]] },
  b2b_ri_ly: { cols: COLS, rows: [] },
  b2b_budget_gd: [
    { fecha: '2026-12-07', pais: 'Brasil', parent_channel: HTML, producto: 'Hotels', orders: 1, gross_bookings: 150, net_revenue: 15, fvm: 7 },
    { fecha: '2026-12-13', pais: 'Brasil', parent_channel: HTML, producto: 'Hotels', orders: 1, gross_bookings: 150, net_revenue: 15, fvm: 7 },
    { fecha: '2026-12-08', pais: 'Brasil', parent_channel: 'API', producto: 'Hotels', orders: 1, gross_bookings: 999, net_revenue: 9, fvm: 9 },
  ],
};

test('semana ISO', () => {
  assert.equal(semanaIso(Math.floor(Date.parse('2026-12-07T00:00:00Z') / 86400000)), '2026-W50');
  assert.equal(semanaIso(Math.floor(Date.parse('2027-01-01T00:00:00Z') / 86400000)), '2026-W53');
});

test('GD: semana cerrada vs LY, semana en curso parcial, Budget diario, solo HTML', () => {
  const o = onePagerSemanal(json, { semanas: 4 });
  assert.equal(o.disponible, true);
  assert.equal(o.semanas.length, 4);
  const u = o.ultimaCerrada;
  assert.equal(u.semana, '2026-W50');
  assert.equal(u.desde, '2026-12-07'); assert.equal(u.hasta, '2026-12-13'); assert.equal(u.parcial, false);
  assert.equal(u.act.gb, 300); assert.equal(u.act.ord, 3); assert.equal(u.act.ticket, 100);
  assert.equal(u.ly.gb, 200); assert.equal(u.yoy.gb, 0.5);
  assert.equal(u.bgt.gb, 300); assert.equal(u.vsBgt.gb, 1);
  const c = o.enCurso;
  assert.equal(c.parcial, true); assert.equal(c.dias, 3); assert.equal(c.hasta, '2026-12-16');
  assert.equal(c.act.gb, 80);
  assert.equal(c.ly.gb, 40);                       // el jueves LY no entra
  // totales semanales = total diario del rango
  assert.equal(o.control.gbSemanas, o.control.gbDias);
  assert.equal(o.control.gbSemanas, 380);
  const otros = o.porPais.find((p) => p.pais === 'Otros');
  assert.equal(otros, undefined);                  // Uruguay cae en la semana en curso, no en la cerrada
  assert.deepEqual(o.porPais.map((p) => p.pais), ['Brasil', 'México']);
});

test('filtros: país, Nac/Int (sin Budget), producto y base RI', () => {
  const br = onePagerSemanal(json, { pais: 'Brasil', semanas: 4 });
  assert.equal(br.ultimaCerrada.act.gb, 200);
  assert.equal(br.porPais.length, 2);               // el corte por país ignora el propio filtro de país
  const int = onePagerSemanal(json, { viaje: 'Int', semanas: 4 });
  assert.equal(int.ultimaCerrada.act.gb, 100);
  assert.equal(int.ultimaCerrada.bgt, null);
  assert.equal(int.budget.disponible, false);
  assert.match(int.budget.motivo, /Nac\/Int/);
  assert.equal(int.enCurso.act.gb, 50);             // N/A no entra con filtro
  const fl = onePagerSemanal(json, { producto: 'Flights', semanas: 4 });
  assert.equal(fl.ultimaCerrada.act.gb, 100);
  assert.equal(fl.budget.disponible, false);        // sin Budget de Flights en el fixture
  assert.deepEqual(onePagerSemanal(json, {}).opcionesProducto.slice(0, 2), ['Hotels', 'Flights']);
  const ri = onePagerSemanal(json, { base: 'ri', semanas: 4 });
  assert.equal(ri.ultimaCerrada.act.gb, 70);
  assert.equal(ri.ultimaCerrada.ly, null);          // sin LY cubierto
  assert.equal(ri.budget.disponible, false);
});

test('acepta el json ya preparado y falla claro sin b2b_gd', () => {
  const P = preparar(json);
  assert.equal(onePagerSemanal(P, { semanas: 4 }).ultimaCerrada.act.gb, 300);
  assert.throws(() => onePagerSemanal({ meta: {} }), /b2b_gd/);
});
