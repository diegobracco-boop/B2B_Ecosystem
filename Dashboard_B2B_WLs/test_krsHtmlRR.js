// test_krsHtmlRR.js — tests de computeKRsHtmlCont_ (P&L Dashboard / Hub, ventana "KRs HTML" del OKR Status, Codigo_krs_rr.js).
// No se carga en Ownia ni en Apps Script: lo excluye .claspignore (test_*.js).
//
// Node puro, sin dependencias. Corre:
//   node test_krsHtmlRR.js
// Exit code 0 = todo OK, 1 = algún test falló.
//
// Además del cálculo, controla que las COPIAS de la lógica del Daily B2B Tracker (grupos de país, scores, Accelerate
// Recurrence) sigan iguales a las originales (Daily_Dashboard/tracker.html, Daily_Dashboard/Codigo.js).

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const DIR = __dirname;
const SRC = fs.readFileSync(path.join(DIR, 'Codigo_krs_rr.js'), 'utf8');
const TRACKER = fs.readFileSync(path.join(DIR, '..', 'Daily_Dashboard', 'tracker.html'), 'utf8');
const DAILY_GS = fs.readFileSync(path.join(DIR, '..', 'Daily_Dashboard', 'Codigo.js'), 'utf8');

function gasStub(name) {
  return new Proxy({}, { get() { throw new Error(`GAS global '${name}' invocado al cargar el modulo (no deberia)`); } });
}
const sandbox = {
  DriveApp: gasStub('DriveApp'), SpreadsheetApp: gasStub('SpreadsheetApp'), CacheService: gasStub('CacheService'),
  Utilities: { formatDate: (d) => d.toISOString().substring(0, 7) }, console,
};
const ns = new Function(...Object.keys(sandbox), SRC + `
  return { computeKRsHtmlCont_, krsContByPais_, krsNpgByPais_, krsAddCells_, krsMesesSel_, krsRRParseTargets_, okrScore_, realScore_, cumplRatio, recurH2_, recurCumpl_,
           KRS_RR_DETAIL, KRS_RR_NOGEST_PESOS };`)(...Object.values(sandbox));

let fails = 0, passes = 0;
function test(name, fn) {
  try { fn(); passes++; console.log('  ok   ' + name); }
  catch (e) { fails++; console.log('  FAIL ' + name + '\n       ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n       ') : e)); }
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, (msg || '') + ` esperado ${b}, vino ${a}`);

// ── Extracción de código del Tracker (función por nombre, con llaves balanceadas) ──
function extractFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, 'no está ' + name + ' en el original');
  let j = src.indexOf('{', i), depth = 0;
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}' && --depth === 0) return src.substring(i, k + 1);
  }
  throw new Error('llaves sin cerrar en ' + name);
}
function extractVar(src, name) {
  const m = new RegExp('var\\s+' + name + '\\s*=\\s*').exec(src);
  assert.ok(m, 'no está var ' + name + ' en el original');
  let i = m.index + m[0].length, open = src[i], close = open === '{' ? '}' : ']', depth = 0;
  for (let k = i; k < src.length; k++) {
    if (src[k] === open) depth++;
    else if (src[k] === close && --depth === 0) return new Function('return ' + src.substring(i, k + 1))();
  }
  throw new Error('sin cerrar: ' + name);
}
const trk = new Function(['okrScore_', 'realScore_', 'cumplRatio']
  .map((n) => extractFn(TRACKER, n)).join('\n') + '\nreturn { okrScore_, realScore_, cumplRatio };')();

console.log('Sincronía con el Tracker / Daily');
test('grupos de país = FVM_DETAIL del Tracker', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ns.KRS_RR_DETAIL)), extractVar(TRACKER, 'FVM_DETAIL'));
});
test('okrScore_ / realScore_ / cumplRatio dan lo mismo que en el Tracker', () => {
  const cases = [[0, 100], [69, 100], [70, 100], [95, 100], [150, 100], [-5, -10], [5, -10], [10, 0], [null, 10], [10, null]];
  cases.forEach(([a, b]) => {
    assert.strictEqual(ns.okrScore_(a, b), trk.okrScore_(a, b), `okrScore_(${a},${b})`);
    assert.strictEqual(ns.realScore_(a, b), trk.realScore_(a, b), `realScore_(${a},${b})`);
    assert.strictEqual(ns.cumplRatio(a, b), trk.cumplRatio(a, b), `cumplRatio(${a},${b})`);
  });
});
// Compara código sin comentarios de línea ni diferencias de espacios
const norm = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
test('recurH2_ / recurTarget_ / recurCumpl_ con el mismo cuerpo que el Tracker (salvo la fuente de filas / targets)', () => {
  // recurCumpl_ es idéntica; recurH2_ y recurTarget_ reciben las filas / targets por parámetro en vez de leer globales
  assert.strictEqual(norm(extractFn(SRC, 'recurCumpl_')), norm(extractFn(TRACKER, 'recurCumpl_')));
  assert.strictEqual(norm(extractFn(SRC, 'recurWeekLbl_')), norm(extractFn(TRACKER, 'recurWeekLbl_')));
  const body = (s) => norm(s.substring(s.indexOf('var cierre')));
  assert.strictEqual(body(extractFn(SRC, 'recurH2_')), body(extractFn(TRACKER, 'recurH2_')));
  const tb = (s) => norm(s.substring(s.indexOf('if (!rp)')));
  assert.strictEqual(tb(extractFn(SRC, 'recurTarget_')), tb(extractFn(TRACKER, 'recurTarget_')));
});
test('RECUR_NOGEST_PESOS y la lectura de Input_OKR iguales a Daily_Dashboard/Codigo.js', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ns.KRS_RR_NOGEST_PESOS)), extractVar(DAILY_GS, 'RECUR_NOGEST_PESOS'));
  const loop = (s) => norm(s.substring(s.indexOf("vals.slice(1)"), s.indexOf('Object.keys(out)')));
  assert.strictEqual(loop(extractFn(SRC, 'krsRRParseTargets_')).replace(/p instanceof Date \|\| \(p && typeof p\.getTime === 'function'\)/, 'p instanceof Date'),
                     loop(extractFn(DAILY_GS, 'getRecurTargets')));
});

// ── Cálculo ──
const cell = (act, bud, ly, actY) => ({ act, bud, ly, actY: actY === undefined ? act : actY });
const base = () => ({
  ym: '2026-11', estado: 'rr',
  cells: {
    nr: { brasil: cell(1600, 1500, 900), rg: cell(0, 0, 0), mexico: cell(300, 400, 200), 'other countries': cell(10, 10, 5) },
    oc: { brasil: cell(200, 150, 100), rg: cell(200, 200, 50), mexico: cell(100, 100, 80) },
    np: { brasil: cell(700, 600, 0), 'others countries': cell(5, 5, 0) },
  },
  lyAvailable: { nr: true, oc: true, np: false },
  recurState: 'error', targetsState: 'error',
});

console.log('Cálculo');
test('NR, OC y NPG HTML del mes: totales y Cumpl. = realScore_', () => {
  const r = ns.computeKRsHtmlCont_(base());
  const nr = r.krs.find((k) => k.k === 'nr'), oc = r.krs.find((k) => k.k === 'oc'), np = r.krs.find((k) => k.k === 'np');
  near(nr.rr, 1910); near(nr.bud, 1910); near(nr.cumpl, 1);
  near(oc.rr, 500); near(oc.bud, 450); near(oc.cumpl, 500 / 450); near(oc.score, 500 / 450);
  near(np.rr, 705); near(np.bud, 605);
  assert.deepStrictEqual(r.krs.map((k) => k.peso), [0.30, 0.20, 0.15]);
  assert.strictEqual(r.estado, 'rr');
  assert.deepStrictEqual(r.warnings, []);
});
test('Recuadros: Brasil incluye RG; Globales = other/others countries; Peso, YoY y YoY Bud.', () => {
  const r = ns.computeKRsHtmlCont_(base());
  const oc = r.boxes.find((b) => b.k === 'oc');
  const br = oc.rows.find((x) => x.name === 'Brasil');
  near(br.rr, 400); near(br.bud, 350); near(br.ly, 150); near(br.peso, 400 / 500);
  near(br.c, ns.cumplRatio(400, 350)); near(br.yoy, 400 / 150 - 1); near(br.yb, 350 / 150 - 1);
  near(oc.total.rr, 500); near(oc.total.yoy, 500 / 230 - 1);
  near(r.boxes.find((b) => b.k === 'np').rows.find((x) => x.name === 'Globales').rr, 5);
  near(r.boxes.find((b) => b.k === 'nr').rows.find((x) => x.name === 'Globales').rr, 10);
  assert.strictEqual(oc.rows.find((x) => x.name === 'Chile').c, null);   // sin budget → —
});
test('TOTAL con techo 130%, filas sin techo; NPG sin LY → YoY en —', () => {
  const inp = base(); inp.cells.nr = { brasil: cell(100, 10, 50) };
  const r = ns.computeKRsHtmlCont_(inp);
  const b = r.boxes.find((x) => x.k === 'nr');
  near(b.total.c, 1.30); assert.ok(b.rows.find((x) => x.name === 'Brasil').c > 1.30);
  const np = r.boxes.find((x) => x.k === 'np');
  assert.ok(np.total.yoy === null && np.rows.every((x) => x.yoy === null && x.yb === null));
});
test('Peso en "—" si hay negativos que pesan más del 10% de lo positivo', () => {
  const inp = base(); inp.cells.oc = { brasil: cell(100, 100, 50), rg: cell(0, 0, 0), mexico: cell(-20, 10, 5) };
  const b = ns.computeKRsHtmlCont_(inp).boxes.find((x) => x.k === 'oc');
  assert.strictEqual(b.pesoOk, false); assert.strictEqual(b.rows[0].peso, null);
});
test('Organic: el YoY usa actY (base a TC Actuals LY); Cumpl. usa act', () => {
  const inp = base(); inp.cells.nr.brasil = cell(3200, 1500, 900, 4800);
  const r = ns.computeKRsHtmlCont_(inp);
  const br = r.boxes.find((x) => x.k === 'nr').rows.find((x) => x.name === 'Brasil');
  near(br.rr, 3200); near(br.yoy, 4800 / 900 - 1); near(br.yb, 1500 / 900 - 1);
});
test('Sin LY en la base → YoY en —; país fuera de los recuadros → aviso', () => {
  const inp = base(); inp.lyAvailable = { nr: false, oc: false, np: false }; inp.cells.oc.usa = cell(7, 0, 0);
  const r = ns.computeKRsHtmlCont_(inp);
  assert.strictEqual(r.lyAvailable, false);
  assert.ok(r.boxes.every((b) => b.total.yoy === null && b.rows.every((x) => x.yoy === null)));
  assert.ok(r.warnings.some((w) => /usa/.test(w)), r.warnings.join(' | '));
});
test('krsContByPais_: solo b2b · min del mes; OC = NR + COR + S&M (sin otras N3)', () => {
  const map = { map: {
    'b2b§min§brasil§hotels§net revenue§2026-11': 1000, 'b2b§min§brasil§hotels§cost of revenue§2026-11': -300,
    'b2b§min§brasil§hotels§sales & marketing§2026-11': -100, 'b2b§min§brasil§hotels§fixed cost§2026-11': -999,
    'b2b§may§brasil§hotels§net revenue§2026-11': 555, 'b2b§min§brasil§hotels§net revenue§2026-12': 777,
    'b2b§min§rg§total§cost of revenue§2026-11': 50 } };
  const sandbox2 = new Function(SRC + `
    var _QM_INDEX_ = new WeakMap();
    ${extractFn(fs.readFileSync(path.join(DIR, 'Codigo.js'), 'utf8'), 'queryIndex_')}
    ${extractFn(fs.readFileSync(path.join(DIR, 'Codigo.js'), 'utf8'), 'calcOC')}
    return krsContByPais_;`)();
  const out = sandbox2(map, '2026-11');
  near(out.brasil.nr, 1000); near(out.brasil.oc, 600); near(out.rg.nr, 0); near(out.rg.oc, 50);
  assert.deepStrictEqual(Object.keys(out).sort(), ['brasil', 'rg']);
});
test('krsNpgByPais_: KR new product growth html de b2b html, sin Pais = Total', () => {
  const rows = [
    { ym: '2026-11', escenario: 'run rate/actuals', lob: 'b2b html', pais: 'brasil', kr: 'new product growth html', valor: 10 },
    { ym: '2026-11', escenario: 'budget', lob: 'b2b html', pais: 'brasil', kr: 'new product growth html', valor: 8 },
    { ym: '2026-11', escenario: 'run rate/actuals', lob: 'b2b html', pais: 'Total', kr: 'new product growth html', valor: 99 },
    { ym: '2026-11', escenario: 'run rate/actuals', lob: 'b2b api', pais: 'brasil', kr: 'new product growth api', valor: 99 },
    { ym: '2026-12', escenario: 'run rate/actuals', lob: 'b2b html', pais: 'brasil', kr: 'new product growth html', valor: 99 },
    { ym: '2026-11', escenario: 'run rate/actuals', lob: 'b2b html', pais: 'others countries', kr: 'new product growth html', valor: 1 }];
  assert.deepStrictEqual(ns.krsNpgByPais_(rows, '2026-11'), { brasil: { act: 10, bud: 8 }, 'other countries': { act: 1, bud: 0 } });
});
test('Accelerate Recurrence: semana cerrada + parcial; mes abierto → Rolling L4W vs Target; OVERALL normalizado', () => {
  const cols = ['mes_comercial', 'semana_desde', 'semana_hasta', 'fecha_foto', 'estado', 'pais', 'semana_del_mes', 'semanas_del_mes', 'es_cierre_mes', 'mtd_frecuentes_vivas', 'roll_frecuentes_vivas'];
  const rows = [
    ['2026-11', '2026-11-09', '2026-11-15', '2026-11-16', 'CIERRE', 'Brasil', 2, 4, 0, 0, 900],
    ['2026-11', '2026-11-16', '2026-11-22', '2026-11-23', 'CIERRE', 'Brasil', 3, 4, 0, 500, 1000],
    ['2026-11', '2026-11-16', '2026-11-22', '2026-11-23', 'CIERRE', 'Mexico', 3, 4, 0, 100, 200],
    ['2026-11', '2026-11-23', '2026-11-29', '2026-11-27', 'EN_CURSO', 'Brasil', 4, 4, 1, 1600, 1600],
  ].map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
  const inp = Object.assign(base(), { recurRows: rows, recurState: 'ok', targetsState: 'ok',
    targets: { '2026-11': { Total: 1500, Brasil: 1300, Mexico: 200 } } });
  const r = ns.computeKRsHtmlCont_(inp);
  assert.strictEqual(r.recur.cierreMes, false);
  near(r.recur.total.roll, 1200); near(r.recur.total.mtd, 600); near(r.recur.parcial.total, 1600);
  assert.strictEqual(r.recur.cumpl.useRoll, true); near(r.recur.cumpl.shown, 0.8); near(r.recur.cumpl.score, 0.8);
  near(r.recur.rows.find((x) => x.name === 'Brasil').c, 1000 / 1300);
  assert.ok(/^Semana 3\/4 \(16\/11–22\/11\)$/.test(r.recur.week), r.recur.week);
  const exp = (1 * 0.30 + (500 / 450) * 0.20 + (705 / 605) * 0.15 + 0.8 * 0.15) / 0.80;
  near(r.overall.value, Math.min(exp, 1.3)); near(r.overall.pesoSum, 0.80); assert.strictEqual(r.overall.exclRecur, false);
  const sinRec = ns.computeKRsHtmlCont_(base());
  near(sinRec.overall.pesoSum, 0.65); assert.strictEqual(sinRec.overall.exclRecur, true);
});
test('Varios meses: krsMesesSel_ filtra a H2 y ordena; krsAddCells_ acumula por país; yms y Recurrence del último mes', () => {
  const H2 = ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03'];
  assert.deepStrictEqual(ns.krsMesesSel_(['2027-01', '2026-10', '2026-10', '2026-05'], H2, '2026-11'), ['2026-10', '2027-01']);
  assert.deepStrictEqual(ns.krsMesesSel_('2026-12', H2, '2026-11'), ['2026-12']);
  assert.deepStrictEqual(ns.krsMesesSel_('', H2, '2026-11'), ['2026-11']);
  assert.deepStrictEqual(ns.krsMesesSel_([], H2, '2027-07'), ['2026-10']);
  const cells = { nr: {}, oc: {}, np: {} };
  ns.krsAddCells_(cells, 'nr', { brasil: { nr: 10, oc: 1 } }, 'act', 'nr');
  ns.krsAddCells_(cells, 'nr', { brasil: { nr: 5 }, mexico: { nr: 2 } }, 'act', 'nr');
  ns.krsAddCells_(cells, 'nr', { brasil: { nr: 7 } }, 'bud', 'nr');
  assert.deepStrictEqual(cells.nr, { brasil: { act: 15, actY: 0, bud: 7, ly: 0 }, mexico: { act: 2, actY: 0, bud: 0, ly: 0 } });
  const r = ns.computeKRsHtmlCont_(Object.assign(base(), { ym: '2026-12', yms: ['2026-11', '2026-12'], estado: 'mix' }));
  assert.deepStrictEqual(r.yms, ['2026-11', '2026-12']); assert.strictEqual(r.ym, '2026-12'); assert.strictEqual(r.estado, 'mix');
  assert.deepStrictEqual(ns.computeKRsHtmlCont_(base()).yms, ['2026-11']);
});
test('Input_OKR: No Gestionadas se reparte entre países (suma exacta) y la fila Total queda', () => {
  const vals = [['Periodo', 'Escenario', 'LoB', 'Pais', 'Producto', 'KR', 'Valor'],
    ['1/11/2026', 'Budget', 'B2B', 'Total', 'Total', 'Accelerate Recurrence', 5000],
    ['1/11/2026', 'Budget', 'B2B', 'Brasil', 'Total', 'Accelerate Recurrence', 3000],
    ['1/11/2026', 'Budget', 'B2B', 'No Gestionadas', 'Total', 'Accelerate Recurrence', 401],
    ['1/11/2026', 'Budget', 'B2B', 'Brasil', 'Total', 'Net Revenues', 99]];
  const t = ns.krsRRParseTargets_(vals)['2026-11'];
  assert.strictEqual(t.Total, 5000);
  assert.strictEqual(Object.keys(t).filter((k) => k !== 'Total').reduce((s, k) => s + t[k], 0), 3401);
  assert.ok(!('No Gestionadas' in t));
});

console.log(`
${passes} ok, ${fails} fallaron`);
process.exit(fails ? 1 : 0);
