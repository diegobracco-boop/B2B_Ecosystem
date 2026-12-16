'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { agregarHtmlWorld, ocPorMesPaisDesdeMarkets, partirAerolinea, bucketCuotas, fyDe, idx } = require('../server/html-world-agencias');

const json = {
  actualizado: '2026-12-16', hasta: '2026-12-15',
  agencias: { cols: ['mes', 'pais', 'agency_code', 'gb', 'ordenes', 'nr', 'comision'], rows: [
    ['2026-04', 'Brasil', 'A1', 800, 8, 80, -20], ['2026-05', 'Brasil', 'A1', 100, 1, 10, -2], ['2026-04', 'Brasil', 'A2', 100, 1, 10, -3],
    ['2026-04', 'México', 'A3', 50, 1, 5, -1], ['2025-04', 'Brasil', 'A1', 400, 4, 40, -9], ['2026-12', 'Brasil', 'A2', 900, 9, 90, -9] ] },
  cartera: { cols: ['agency_code', 'agency_name', 'grupo', 'kam', 'director'], rows: [['A1', 'Uno', 'G1', 'k.uno', 'd.uno'], ['A2', 'Dos', 'G2', 'k.dos', 'd.uno']] },
  productos_top: { cols: ['mes', 'pais', 'tipo', 'nombre', 'gb', 'ordenes'], rows: [['2026-04', 'Brasil', 'hotel', 'H1', 10, 1], ['2026-04', 'Brasil', 'hotel', 'Otros', 5, 1]] },
  cuotas: { cols: ['mes', 'pais', 'cuotas', 'gb', 'ordenes'], rows: [['2026-04', 'Brasil', '6', 10, 1], ['2026-04', 'Brasil', '10', 5, 1]] },
  medios_pago: { cols: ['mes', 'pais', 'medio', 'gb', 'ordenes'], rows: [['2026-04', 'Brasil', 'CASH', 7, 1]] },
};

test('fiscal: abril = 0 y FY por mes', () => {
  assert.equal(idx('2026-04'), 0); assert.equal(idx('2027-03'), 11);
  assert.equal(fyDe('2026-04'), 27); assert.equal(fyDe('2025-12'), 26); assert.equal(fyDe('2024-01'), 0);
  assert.equal(bucketCuotas('10'), '9-10x'); assert.equal(bucketCuotas('s/d'), 's/d');
});

test('agencias: activas, YTD solo meses cerrados, Pareto, KAM y Total', () => {
  const o = agregarHtmlWorld(json, { cerrados: 2 });   // abr y may cerrados; dic-26 queda fuera del YTD
  const t = o.agencias.Total;
  assert.equal(t.activas27[0], 3);                       // A1, A2, A3 en abril
  assert.equal(t.activasYtd27, 3);
  assert.equal(t.gbYtd27, 1050);                         // sin los 900 de dic
  assert.equal(t.top[0].code, 'A1');
  assert.equal(t.top[0].gb26, 400);
  assert.equal(t.top[0].comision27, -22);
  assert.equal(t.pareto.n80, 1);                         // A1 (900 de 1050) ya pasa el 80%
  const br = o.agencias.Brasil;
  assert.equal(br.kams[0].kam, 'k.uno');
  assert.equal(o.agencias.México.top[0].kam, 'SIN KAM'); // fuera de cartera
});

test('productos, cuotas y medios de pago por país y Total', () => {
  const o = agregarHtmlWorld(json, { cerrados: 2 });
  assert.equal(o.productosTop.Brasil.hotel.top[0].nombre, 'H1');
  assert.equal(o.productosTop.Brasil.hotel.otros.gb27, 5);
  assert.equal(o.cuotas.Total[27]['6x'].gb[0], 10);
  assert.equal(o.cuotas.Total[27]['9-10x'].gb[0], 5);
  assert.equal(o.mediosPago.Brasil[27]['Efectivo'].gb[0], 7);
});

// Variante con: agencias que venden solo en LY (A4 con KAM, A5 sin cartera), una tercera agencia de k.uno (A6) y filas extra de productos / medios
const ext = {
  ...json,
  agencias: { ...json.agencias, rows: [...json.agencias.rows,
    ['2025-05', 'Brasil', 'A4', 300, 3, 30, -5], ['2025-04', 'Brasil', 'A5', 100, 1, 10, -1], ['2026-04', 'Brasil', 'A6', 10, 1, 1, 0]] },
  cartera: { ...json.cartera, rows: [...json.cartera.rows, ['A4', 'Cuatro', 'G4', 'k.cuatro', 'd.uno'], ['A6', 'Seis', 'G6', 'k.uno', 'd.uno']] },
  productos_top: { ...json.productos_top, rows: [...json.productos_top.rows,
    ['2025-04', 'Brasil', 'hotel', 'H1', 20, 2], ['2025-12', 'Brasil', 'hotel', 'H1', 99, 9], ['2026-04', 'Brasil', 'hotel', 'H2', 5, 1]] },
  medios_pago: { ...json.medios_pago, rows: [...json.medios_pago.rows, ['2026-04', 'Brasil', 's/d', 3, 1], ['2026-04', 'Brasil', 'ZZZ', 2, 1]] },
};

test('KAMs: gb26 y SIN KAM de LY incluyen las agencias que hoy no venden', () => {
  const br = agregarHtmlWorld(ext, { cerrados: 2 }).agencias.Brasil;
  const k = Object.fromEntries(br.kams.map((x) => [x.kam, x]));
  assert.equal(k['k.cuatro'].gb26, 300); assert.equal(k['k.cuatro'].gb27, 0); assert.equal(k['k.cuatro'].agencias, 0);
  assert.equal(k['SIN KAM'].gb26, 100);                                  // A5: solo LY y fuera de cartera
  assert.equal(br.kams.reduce((s, x) => s + x.gb26, 0), 800);           // = GB YTD de LY de todas las agencias (400 + 300 + 100)
  assert.equal(k['k.uno'].agencias, 2); assert.equal(k['k.uno'].gb27, 910);   // `agencias` solo cuenta las que venden en FY27
  assert.equal(br.activasYtd27, 3); assert.equal(br.gbYtd27, 1010);     // el resto de los KPIs no cambia
});

test('Top productos: FY26 usa la misma ventana YTD que FY27 y expone yoy', () => {
  const h = agregarHtmlWorld(ext, { cerrados: 2 }).productosTop.Brasil.hotel;
  const h1 = h.top.find((x) => x.nombre === 'H1'), h2 = h.top.find((x) => x.nombre === 'H2');
  assert.equal(h1.gb26, 20);                                             // los 99 de dic-25 quedan fuera (índice 8 ≥ cerrados)
  assert.equal(h1.gb27, 10); assert.equal(h1.ordenes26, 2);
  assert.equal(h1.yoy, -0.5);
  assert.equal(h2.yoy, null);                                            // sin base LY
});

test("medios de pago: 's/d' crudo va a 'Sin dato' y lo desconocido a 'Otros'", () => {
  const m = agregarHtmlWorld(ext, { cerrados: 2 }).mediosPago.Brasil[27];
  assert.equal(m['Sin dato'].gb[0], 3);
  assert.equal(m['Otros'].gb[0], 2);
  assert.equal(m['Efectivo'].gb[0], 7);
});

test('comisionadas (YTD27 y misma ventana LY) y kamMensual por país', () => {
  const o = agregarHtmlWorld(ext, { cerrados: 2 });
  assert.equal(o.agencias.Brasil.comisionadas, 2);       // A1 y A2 (A6 sin comisión)
  assert.equal(o.agencias.Brasil.comisionadasLY, 3);     // A1, A4, A5
  assert.equal(o.agencias.México.comisionadas, 1); assert.equal(o.agencias.México.comisionadasLY, 0);
  assert.equal(o.agencias.Total.comisionadas, 3);
  const km = o.agencias.Brasil.kamMensual;
  assert.equal(km[27].length, 12); assert.equal(km[26].length, 12);
  assert.deepEqual(km[27][0], { mes: 0, kams: 2, agencias: 3, agPorKam: 1.5 });   // abr-26: A1, A2, A6 (k.uno, k.dos)
  assert.deepEqual(km[27][1], { mes: 1, kams: 1, agencias: 1, agPorKam: 1 });
  assert.deepEqual(km[27][2], { mes: 2, kams: 0, agencias: 0, agPorKam: 0 });
  assert.deepEqual(km[27][8], { mes: 8, kams: 1, agencias: 1, agPorKam: 1 });     // dic-26 (A2): la serie no se corta en `cerrados`
  assert.deepEqual(km[26][0], { mes: 0, kams: 1, agencias: 1, agPorKam: 1 });     // abr-25: A1 (A5 es SIN KAM y no cuenta)
  assert.deepEqual(km[26][1], { mes: 1, kams: 1, agencias: 1, agPorKam: 1 });     // may-25: A4 (k.cuatro)
});

// KAM histórico: kam_mes = KAM de la foto de fin de cada mes. A1 cambia de k.uno (abr-26) a k.tres (may-26); activas = ordenes > 0
const hist = {
  ...json,
  agencias: { cols: ['mes', 'pais', 'agency_code', 'gb', 'ordenes', 'nr', 'comision', 'kam_mes'], rows: [
    ['2026-04', 'Brasil', 'A1', 800, 8, 80, -20, 'k.uno'], ['2026-05', 'Brasil', 'A1', 100, 1, 10, -2, 'k.tres'],
    ['2026-04', 'Brasil', 'A2', 100, 1, 10, -3, 'k.dos'], ['2026-04', 'Brasil', 'A3', 50, 0, 5, -1, 'SIN KAM'],   // A3: GB sin órdenes (no activa)
    ['2025-04', 'Brasil', 'A1', 400, 4, 40, -9, 'k.vieja'], ['2026-05', 'Brasil', 'A2', 30, 2, 3, -1, 'k.dos'] ] },
};

test('KAM histórico: cada agencia × mes va al KAM de ese mes (kam_mes), no al de hoy', () => {
  const o = agregarHtmlWorld(hist, { cerrados: 2 });
  assert.equal(o.meta.kamBase, 'fin de cada mes');
  const br = o.agencias.Brasil, k = Object.fromEntries(br.kams.map((x) => [x.kam, x]));
  assert.equal(k['k.uno'].gb27, 800); assert.equal(k['k.tres'].gb27, 100);   // A1 hoy es k.uno en cartera: may-26 igual cuenta para k.tres
  assert.equal(k['k.dos'].gb27, 130); assert.equal(k['k.dos'].agencias, 1);
  assert.equal(k['k.vieja'].gb26, 400);                                      // gb26 con el KAM de los meses FY26
  assert.equal(k['k.uno'].gb26, 0);
  assert.equal(k['k.uno'].agencias, 1); assert.equal(k['k.tres'].agencias, 1);
  const km = br.kamMensual;
  assert.deepEqual(km[27][0], { mes: 0, kams: 2, agencias: 2, agPorKam: 1 });   // abr: A1 (k.uno) y A2 (k.dos); A3 sin órdenes y SIN KAM
  assert.deepEqual(km[27][1], { mes: 1, kams: 2, agencias: 2, agPorKam: 1 });   // may: A1 (k.tres) y A2 (k.dos)
  assert.deepEqual(km[26][0], { mes: 0, kams: 1, agencias: 1, agPorKam: 1 });   // abr-25: A1 (k.vieja)
});

test('activas = agencias con ordenes > 0 (mes, YTD y base del Pareto)', () => {
  const br = agregarHtmlWorld(hist, { cerrados: 2 }).agencias.Brasil;
  assert.equal(br.activas27[0], 2); assert.equal(br.activas27[1], 2);    // A3 tiene GB > 0 pero 0 órdenes: no cuenta
  assert.equal(br.activas26[0], 1);
  assert.equal(br.activasYtd27, 2); assert.equal(br.activasYtd26, 1);
  assert.equal(br.top.length, 2); assert.equal(br.top[0].code, 'A1');    // Pareto / top solo entre activas, ordenado por GB
  assert.equal(br.pareto.n80, 1); assert.equal(br.pareto.pctBase, 0.5);
});

test('sin columna kam_mes (json viejo): KAM de la cartera de hoy y kamBase foto de hoy', () => {
  const o = agregarHtmlWorld(json, { cerrados: 2 });
  assert.equal(o.meta.kamBase, 'foto de hoy');
  const k = Object.fromEntries(o.agencias.Brasil.kams.map((x) => [x.kam, x]));
  assert.equal(k['k.uno'].gb27, 900); assert.equal(k['k.uno'].gb26, 400);
});

// FVM + OC estimado. Brasil abr-26: A1 fvm 600, A2 300, A6 100 → Σ = 1000; may-26: A1 100 (único). México abr: A3 sin fvm (Σ = 0). dic-26 fuera de cerrados.
const fv = {
  ...json,
  agencias: { cols: ['mes', 'pais', 'agency_code', 'gb', 'ordenes', 'nr', 'comision', 'kam_mes', 'fvm'], rows: [
    ['2026-04', 'Brasil', 'A1', 800, 8, 80, -20, 'k.uno', 600], ['2026-04', 'Brasil', 'A2', 100, 1, 10, -3, 'k.dos', 300], ['2026-04', 'Brasil', 'A6', 10, 1, 1, 0, 'k.uno', 100],
    ['2026-05', 'Brasil', 'A1', 100, 1, 10, -2, 'k.tres', 100], ['2026-06', 'Brasil', 'A1', 50, 1, 5, -1, 'k.tres', 50],       // jun-26: sin OC contable → null
    ['2026-04', 'México', 'A3', 50, 1, 5, -1, 'SIN KAM', 0], ['2026-05', 'México', 'A3', 20, 1, 2, 0, 'SIN KAM', 40],      // abr MX: Σfvm = 0 → se reparte por GB
    ['2025-04', 'Brasil', 'A1', 400, 4, 40, -9, 'k.vieja', 250], ['2026-12', 'Brasil', 'A2', 900, 9, 90, -9, 'k.dos', 700] ] },
};
const oc = new Map([['2026-04§Brasil', 1000], ['2026-05§Brasil', 400], ['2026-04§México', 77], ['2026-05§México', 10], ['2026-12§Brasil', 5000]]);

test('FVM por agencia, KAM y corte (YTD27, LY misma ventana, Total)', () => {
  const o = agregarHtmlWorld(fv, { cerrados: 3, ocPorMesPais: oc });
  const br = o.agencias.Brasil, a1 = br.top.find((x) => x.code === 'A1');
  assert.equal(a1.fvm27, 750); assert.equal(a1.fvm26, 250);              // 600 + 100 + 50; LY abr-25
  assert.equal(br.fvmYtd27, 1150); assert.equal(br.fvmYtd26, 250);        // dic-26 (700) queda fuera del YTD
  assert.equal(o.agencias.Total.fvmYtd27, 1190);                          // + México (40)
  const k = Object.fromEntries(br.kams.map((x) => [x.kam, x]));
  assert.equal(k['k.uno'].fvm27, 700); assert.equal(k['k.tres'].fvm27, 150); assert.equal(k['k.dos'].fvm27, 300);
  assert.equal(k['k.vieja'].fvm26, 250);
});

test('OC estimado: OC contable × fvm / Σfvm del mes × país; preserva el total y respeta meses sin OC', () => {
  const o = agregarHtmlWorld(fv, { cerrados: 3, ocPorMesPais: oc });
  const br = o.agencias.Brasil, t = (c) => br.top.find((x) => x.code === c);
  assert.equal(t('A1').ocEst27, 600 + 400);                               // abr 1000×600/1000 + may 400×100/100; jun sin OC → no suma
  assert.equal(t('A2').ocEst27, 300); assert.equal(t('A6').ocEst27, 100);
  assert.equal(br.ocEstYtd27, 1400);                                      // = OC abr + may (todos los ag. reparten el 100%); dic-26 (5000) fuera
  assert.equal(br.kams.reduce((s, x) => s + (x.ocEst27 || 0), 0), 1400);  // por KAM también preserva el total
  const k = Object.fromEntries(br.kams.map((x) => [x.kam, x]));
  assert.equal(k['k.uno'].ocEst27, 700); assert.equal(k['k.tres'].ocEst27, 400);
  assert.deepEqual(o.meta.ocMeses, ['2026-04', '2026-05']);
  assert.equal(o.meta.ocBase, 'estimado: OC contable × share de FVM');
  assert.equal(o.agencias.Total.ocEstYtd27, 1400 + 77 + 10);              // México abr (Σfvm = 0): por GB 77×50/50; may: 10×40/40
});

test('OC estimado: Σfvm ≤ 0 → por GB; sin mapa de OC → null; mes sin OC → null', () => {
  const o = agregarHtmlWorld(fv, { cerrados: 3, ocPorMesPais: oc });
  const mx = o.agencias.México.top[0];
  assert.equal(mx.fvm27, 40); assert.equal(mx.ocEst27, 87);               // abr-26 por GB (Σfvm = 0) 77 + may-26 10
  const sin = agregarHtmlWorld(fv, { cerrados: 3 });
  assert.equal(sin.agencias.Brasil.top[0].ocEst27, null); assert.equal(sin.agencias.Brasil.ocEstYtd27, null);
  assert.equal(sin.agencias.Brasil.kams[0].ocEst27, null); assert.deepEqual(sin.meta.ocMeses, []);
  assert.equal(sin.agencias.Brasil.top[0].fvm27, 750);                    // el FVM no depende del OC
  const soloJun = agregarHtmlWorld(fv, { cerrados: 3, ocPorMesPais: new Map([['2026-06§Brasil', 99]]) });
  assert.equal(soloJun.agencias.Brasil.top.find((x) => x.code === 'A2').ocEst27, null);   // A2 no tiene filas en jun: sin OC en sus meses
});

test('ocPorMesPaisDesdeMarkets: solo meses cerrados, clave AAAA-MM§pais', () => {
  const m = ocPorMesPaisDesdeMarkets({ Brasil: { oc27: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120] }, México: { oc27: [1, 2] } }, 10);
  assert.equal(m.get('2026-04§Brasil'), 10); assert.equal(m.get('2026-12§Brasil'), 90); assert.equal(m.get('2027-01§Brasil'), 100);
  assert.equal(m.has('2027-02§Brasil'), false); assert.equal(m.get('2026-05§México'), 2); assert.equal(m.has('2026-06§México'), false);
});

test('json viejo sin columna fvm: fvm* y ocEst* null, lo demás igual', () => {
  const o = agregarHtmlWorld(json, { cerrados: 2, ocPorMesPais: oc });
  const br = o.agencias.Brasil;
  assert.equal(br.fvmYtd27, null); assert.equal(br.fvmYtd26, null); assert.equal(br.ocEstYtd27, null);
  assert.equal(br.top[0].fvm27, null); assert.equal(br.top[0].ocEst27, null); assert.equal(br.kams[0].fvm27, null); assert.equal(br.kams[0].ocEst27, null);
  assert.equal(br.top[0].gb27, 900); assert.deepEqual(o.meta.ocMeses, []);
});

// Rutas y aerolíneas ('LA · LATAM'); la ruta no se mezcla con aerolinea
const pr = {
  ...json,
  productos_top: { cols: ['mes', 'pais', 'tipo', 'nombre', 'gb', 'ordenes'], rows: [
    ['2026-04', 'Brasil', 'aerolinea', 'LA · LATAM', 100, 2], ['2025-04', 'Brasil', 'aerolinea', 'LA · LATAM', 50, 1], ['2026-04', 'Brasil', 'aerolinea', 'AD', 10, 1], ['2026-04', 'Brasil', 'aerolinea', 'Otros', 7, 1],
    ['2026-04', 'Brasil', 'ruta', 'CLO-MAD', 60, 1], ['2025-04', 'Brasil', 'ruta', 'CLO-MAD', 30, 1], ['2026-05', 'Brasil', 'ruta', 'BUE-MIA', 20, 1], ['2026-04', 'Brasil', 'ruta', 'Otros', 9, 1], ['2025-12', 'Brasil', 'ruta', 'CLO-MAD', 99, 9]] },
};

test('topRutas (YTD27 / LY misma ventana / yoy) y aerolíneas con codigo y nombre', () => {
  const o = agregarHtmlWorld(pr, { cerrados: 2 });
  const r = o.topRutas.Brasil, c = r.top.find((x) => x.nombre === 'CLO-MAD');
  assert.equal(c.gb27, 60); assert.equal(c.gb26, 30); assert.equal(c.yoy, 1); assert.equal(c.ordenes27, 1);   // los 99 de dic-25 quedan fuera
  assert.equal(r.top[0].nombre, 'CLO-MAD'); assert.equal(r.top.find((x) => x.nombre === 'BUE-MIA').yoy, null); assert.equal(r.otros.gb27, 9);
  assert.equal(o.topRutas.Total.top[0].nombre, 'CLO-MAD');
  assert.equal(o.productosTop.Brasil.ruta, undefined);                    // las rutas no se mezclan con productosTop (ni con aerolinea)
  const al = o.productosTop.Brasil.aerolinea, la = al.top.find((x) => x.codigo === 'LA');
  assert.equal(la.nombre, 'LATAM'); assert.equal(la.gb27, 100); assert.equal(la.gb26, 50);
  const ad = al.top.find((x) => x.codigo === 'AD'); assert.equal(ad.nombre, 'AD');                           // json viejo: solo el código
  assert.equal(al.otros.nombre, 'Otros'); assert.equal(al.otros.codigo, null);
  assert.deepEqual(partirAerolinea('AR · Aerolíneas Argentinas'), { codigo: 'AR', nombre: 'Aerolíneas Argentinas' });
});

test('destinos: YTD cerrado vs mismo tramo LY por país × producto × destino; null sin el bloque', () => {
  assert.equal(agregarHtmlWorld(json, { cerrados: 2 }).destinos, null);
  const ext = { ...json,
    destinos: { cols: ['mes', 'pais', 'producto', 'destino', 'gb', 'nr', 'fvm'], rows: [
      ['2026-04', 'Brasil', 'Hotels', 'MAD', 100, 10, 4], ['2026-05', 'Brasil', 'Hotels', 'MAD', 50, 5, 2], ['2026-12', 'Brasil', 'Hotels', 'MAD', 999, 9, 9],
      ['2025-04', 'Brasil', 'Hotels', 'MAD', 80, 8, 3], ['2026-04', 'México', 'Flights', '~US', 30, 3, 1] ] },
    destinos_cat: { cols: ['destino', 'ciudad', 'pais_codigo', 'pais_destino'], rows: [['MAD', 'Madrid', 'ES', 'España'], ['~US', 'Otras ciudades · Estados Unidos', 'US', 'Estados Unidos'], ['ZZZ', 'No usada', 'ES', 'España']] } };
  const d = agregarHtmlWorld(ext, { cerrados: 2 }).destinos;
  const br = d.rows.find((r) => r[0] === 'Brasil' && r[2] === 'MAD');
  assert.deepEqual(br, ['Brasil', 'Hotels', 'MAD', 150, 15, 6, 80, 8, 3]);   // dic-26 fuera del YTD
  assert.deepEqual(d.cat.MAD, ['Madrid', 'ES', 'España']);
  assert.ok(!d.cat.ZZZ);                                                       // solo el catálogo de destinos usados
  assert.equal(d.rows.length, 2);
});
