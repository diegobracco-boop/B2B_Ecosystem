// Parser de lenguaje natural de la barra de filtro de la pestaña 1 (Venta): Resumen, Evolución y navegación entre pestañas.
// Sin React: se puede probar con node. Devuelve { patch, actions, sub, tab, metric } y no toca nada por sí mismo.
import { mLabel, NO_PROV, NO_KAM, NO_CON, NO_DIR } from './ventaCore.js';

export const norm = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// ---------------------------------------------------------------------------
// Países (compartidos con Venta.tsx)
// ---------------------------------------------------------------------------
const CORE6 = ['brasil', 'mexico', 'colombia', 'argentina', 'chile', 'peru'];
export function effectivePaises(engine, headerCountry, dpais) {
  if (!engine) return null;
  const all = engine.D.paises;
  let set = null;
  if (headerCountry && headerCountry !== 'Total') {
    const h = norm(headerCountry);
    set = h === 'otros' ? all.filter((p) => !CORE6.includes(norm(p))) : all.filter((p) => norm(p) === h);
  }
  if (dpais && dpais !== 'all') {
    const one = all.filter((p) => p === dpais);
    if (!set) return one;
    return set.filter((p) => p === dpais);
  }
  return set;
}
export const paisesDeEncabezado = (engine, headerCountry) => effectivePaises(engine, headerCountry, 'all') || engine.D.paises;
const PAIS_LBL = { 'Other Countries': 'Otros países', Mexico: 'México', Peru: 'Perú' };
export const paisLabel = (p) => PAIS_LBL[p] || p;

// ---------------------------------------------------------------------------
// Meses
// ---------------------------------------------------------------------------
const MON = { ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, may: 5, mayo: 5, jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8, sep: 9, sept: 9, septiembre: 9, setiembre: 9, oct: 10, octubre: 10, nov: 11, noviembre: 11, dic: 12, diciembre: 12 };
const MON_ALT = Object.keys(MON).sort((a, b) => b.length - a.length).join('|');
const pad2 = (n) => String(n).padStart(2, '0');
const yy = (y) => (y < 100 ? 2000 + y : y);

// Saca de q todas las menciones de mes ("nov", "enero 2026", "dic 26", "2026-03", "3/2026") y las devuelve como [{ m, y|null }]
function extractMonths(q) {
  const list = [];
  let out = q;
  out = out.replace(new RegExp('\\b(' + MON_ALT + ')\\b(?:\\s+(?:de\\s+|del\\s+)?(20\\d\\d|2[4-9])\\b)?', 'g'), (_, m, y) => { list.push({ m: MON[m], y: y ? yy(+y) : null }); return ' '; });
  out = out.replace(/\b(20\d\d)[-/](0?[1-9]|1[0-2])\b/g, (_, y, m) => { list.push({ m: +m, y: +y }); return ' '; });
  out = out.replace(/\b(0?[1-9]|1[0-2])[-/](20\d\d)\b/g, (_, m, y) => { list.push({ m: +m, y: +y }); return ' '; });
  return { list, q: out };
}

// ---------------------------------------------------------------------------
// Corrección de tipeo (Damerau-Levenshtein acotado) contra el léxico de filtros; las palabras de entidades (agencias, KAM…) no se tocan
// ---------------------------------------------------------------------------
const dl = (a, b) => {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const d = Array.from({ length: m + 1 }, (_, i) => { const r = new Array(n + 1).fill(0); r[0] = i; return r; });
  for (let j = 0; j <= n; j += 1) d[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + c);
    }
  }
  return d[m][n];
};
const LEXICON = [
  'presupuesto', 'budget', 'forecast', 'pronostico', 'reconocimiento', 'recognition', 'gestion', 'organic', 'organico', 'nominal', 'nominales', 'proveedor', 'conector', 'director',
  'agencia', 'agencias', 'ejecutivo', 'producto', 'productos', 'semanal', 'semanas', 'diario', 'mensual', 'meses', 'resumen', 'evolucion', 'copiloto', 'mercado', 'destino', 'fuera',
  'latam', 'hoteles', 'vuelos', 'paquetes', 'seguros', 'alquileres', 'actividades', 'bundles', 'ultimo', 'ultimos', 'trimestre', 'pasado', 'anterior', 'curso', 'actual', 'fiscal',
  'completo', 'cerrado', 'proyeccion', 'gross', 'bookings', 'revenue', 'margen', 'excluir', 'incluir', 'relativo', 'contable', 'comparar', 'desde', 'hasta', 'abrir', 'mostrar',
  'brasil', 'mexico', 'colombia', 'argentina', 'chile', 'peru', 'ecuador', 'uruguay', 'paraguay', 'globales', 'total', 'ordenes', 'pager', 'sin', 'grupo', 'linea',
  'recurrencia', 'recurrentes', 'frecuencia', 'cadena', 'cadenas', 'aerolineas', 'aerolinea', 'rutas', 'independientes', 'rankings', 'ranking', 'participacion', 'traslados', 'excursiones',
  'insurance', 'packages', 'rentals', 'aseguradora', 'propiedad', 'propiedades', 'componente', 'componentes',
  ...Object.keys(MON).filter((k) => k.length >= 5),
];
const LEXSET = new Set(LEXICON);
const entCache = new WeakMap();
function entities(engine) {
  if (!engine) return { toks: new Set(), kamParts: [], dirParts: [], agFirst: new Map() };
  let c = entCache.get(engine);
  if (c) return c;
  const toks = new Set();
  const add = (s) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 3).forEach((w) => toks.add(w));
  const agFirst = new Map();
  engine.V.agOpts.forEach((o) => {
    add(o.nombre); add(o.sub);
    const n = norm(o.nombre);
    if (!n || n.startsWith('otras agencias')) return;
    const w = n.split(/[^a-z0-9]+/)[0];
    if (w && w.length >= 3) { if (!agFirst.has(w)) agFirst.set(w, []); agFirst.get(w).push(o.pid); }
  });
  const parts = (list) => list.filter((o) => o.k !== NO_KAM && o.k !== NO_DIR && !/^(tbd|test)/i.test(o.k)).map((o) => ({ k: o.k, parts: norm(o.k).split(/[._\s]+/).filter((w) => w.length >= 3) }));
  const kamParts = parts(engine.V.kams), dirParts = parts(engine.V.dirs);
  kamParts.forEach((o) => o.parts.forEach((w) => toks.add(w))); dirParts.forEach((o) => o.parts.forEach((w) => toks.add(w)));
  engine.D.provOpts.forEach((o) => add(o.id)); engine.D.prods.forEach((p) => add(p)); engine.D.paises.forEach((p) => add(p)); engine.V.cons.forEach((o) => add(o.k));
  c = { toks, kamParts, dirParts, agFirst };
  entCache.set(engine, c);
  return c;
}
function fuzzyFix(q, ent) {
  return q.split(/(\s+)/).map((t) => {
    if (t.length < 5 || !/^[a-z]+$/.test(t) || LEXSET.has(t) || ent.toks.has(t)) return t;
    let best = null, bd = 9;
    for (const w of LEXICON) {
      if (Math.abs(w.length - t.length) > 2) continue;
      const d = dl(t, w), max = w.length >= 8 ? 2 : 1;
      if (d <= max && d < bd) { bd = d; best = w; }
    }
    return best || t;
  }).join('');
}

// ---------------------------------------------------------------------------
// Navegación: pestaña (venta / one pager / copiloto / otros 2–6) y sub-pestaña (resumen / evolución)
// ---------------------------------------------------------------------------
const TAB_NAMES = { 0: 'Copiloto B2B', 1: 'Venta', 2: 'Venta de agencias', 3: 'Métodos de pago', 4: 'Qué vendemos', 5: 'Ejecutivos (KAM)', 6: 'Comisiones', 7: 'One Pager', 8: 'Producto', 9: 'Recurrencia', 10: 'P&L contable' };
const NAV_VERB = '(?:ir a|ir|abrir|abri|abre|ver|mostrar|mostra|mostrame|anda a|anda|andar a|llevame a|cambiar a|pasar a|volver a|volve a|pestana|tab|solapa|seccion|pagina)';
const TARGETS = [
  [/(?:evolucion(?: mensual)?|p&l contable|pyl contable|pnl contable|contable|p&l|pnl|pyl)/, 10],
  [/(?:recurrencia|alta frecuencia|frecuencia de compra|agencias recurrentes)/, 9],
  [/(?:producto|rankings? de (?:cadenas|hoteles|aerolineas|rutas)|top (?:hoteles|cadenas|aerolineas|rutas)|aerolineas|rutas)/, 8],
  [/(?:one ?pager|1 ?pager|one-pager|onepager|pager)/, 7],
  [/(?:copiloto b2b|copiloto|copilot|toqan)/, 0],
  [/(?:venta de agencias|agencias|pareto)/, 2],
  [/(?:metodos? de pago|medios? de pago|pagos|cuotas)/, 3],
  [/(?:que vendemos|productos)/, 4],
  [/(?:ejecutivos|kams)/, 5],
  [/comisiones/, 6],
  [/(?:otros|otras pestanas)/, 2],
  [/(?:ventas?)/, 1],
];
function parseNav(q) {
  let tab = null, sub = null;
  const take = (re) => { const m = q.match(re); if (m) q = q.replace(re, ' '); return m; };
  let m = take(/\b(?:pestana|tab|solapa|seccion)\s+([0-9])\b/);
  if (m) tab = +m[1];
  if (tab === null) {
    for (const [re, id] of TARGETS) {
      const rx = new RegExp('\\b' + NAV_VERB + '\\s+(?:a |de )?(?:la |el |los |las )?(?:pestana |tab |solapa |seccion )?' + re.source + '\\b');
      if (take(rx)) { tab = id; break; }
    }
  }
  if (tab === null) {   // sin verbo: nombres que no se confunden con otro filtro
    if (take(/\b(?:one ?pager|1 ?pager|one-pager|onepager)\b/)) tab = 7;
    else if (take(/\b(?:copiloto b2b|copiloto|copilot|toqan)\b/)) tab = 0;
    else if (/^\s*producto\s*$/.test(q)) { tab = 8; q = ' '; }
    else if (take(/\b(?:recurrencia|alta frecuencia|frecuencia de compra)\b/)) tab = 9;
    else if (take(/\b(?:rankings? de (?:cadenas|hoteles|aerolineas|rutas)|top (?:hoteles|cadenas|aerolineas|rutas)|aerolineas|rutas)\b/)) tab = 8;
    else if (/^\s*ventas?\s*$/.test(q)) { tab = 1; q = ' '; }
  }
  // P&L contable (ex Evolución) y Resumen (ahora Venta) ya no son sub-pestañas: navegan a su pestaña
  if (take(/\b(?:evolucion mensual|evolucion|evolutivo|evolutiva|pyl contable|p&l contable|pnl contable|contable|pnl|p&l|pyl)\b/)) tab = 10;
  else if (take(/\b(?:resumen|resumen de venta|vista resumen)\b/) && tab === null) tab = 1;
  return { q, tab, sub };
}

// ---------------------------------------------------------------------------
// Resumen (filtros del panel Filtros, métricas, gráfico y tabla)
// ---------------------------------------------------------------------------
const PROD_ALIAS = [
  [/\b(hoteles?|hotels?|hotel)\b/, 'Hotels'], [/\b(vuelos?|flights?|aereos?|aereo)\b/, 'Flights'], [/\b(paquetes?|packages?)\b/, 'Packages General'],
  [/\b(autos?|cars?|rent a car|alquiler de autos?)\b/, 'Cars'], [/\b(seguros?|insurance|asistencia al viajero|asistencia)\b/, 'Insurance'], [/\b(alquileres?|alquileres de temporada|vacation rentals?)\b/, 'Vacation Rentals'],
  [/\b(dest\.? ?serv\.?|servicios en destino|actividades|traslados|excursiones|tours?)\b/, 'Dest. Serv.'], [/\b(bundles?|combos?)\b/, 'Bundles'],
];
const LOOSE_SKIP = new Set(['api', 'html', 'b2b', 'b2c', 'gd', 'ri', 'rr', 'bgt', 'fc1', 'lrr', 'fvm', 'ytd', 'mtd', 'yoy', 'coi', 'usd']);
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'en', 'con', 'por', 'para', 'ver', 'solo', 'mostrar', 'filtrar', 'total', 'otros', 'otras', 'sin', 'una', 'un', 'que', 'ordenes', 'ord', 'mes', 'meses', 'ano', 'dia', 'dias', 'hasta', 'desde', 'entre', 'vs', 'contra', 'brasil', 'mexico', 'colombia', 'argentina', 'chile', 'peru', 'tr', 'oc']);

function parseResumen(q0, engine, S, headerCountry) {
  let q = q0;
  const patch = {}, actions = [];
  const take = (re) => { const m = q.match(re); if (m) q = q.replace(re, ' '); return m; };
  const cur = engine.curMonth(), cy = +cur.slice(0, 4), fyFrom = engine.meta.fy_desde.slice(0, 7);
  const ent = entities(engine);

  // vista / comparar / organic / coi
  if (take(/\b(ri|reconocimiento|recognition|check ?-?in|vista ri)\b/)) { patch.vista = 'ri'; actions.push('Vista → RI'); }
  else if (take(/\b(gd|gestion|fecha de reserva|vista gd)\b/)) { patch.vista = 'gd'; actions.push('Vista → GD'); }
  if (take(/\b(rr|run ?rate|runrate)\b/)) { patch.comp = 'runrate'; actions.push('Comparar → Run Rate'); }
  else if (take(/\b(fc ?1|fc|forecast|pronostico)\b/)) { patch.comp = 'forecast'; actions.push('Comparar → Forecast'); }
  else if (take(/\b(bgt|budget|presupuesto|ppto|vs plan)\b/)) { patch.comp = 'budget'; actions.push('Comparar → Budget'); }
  if (take(/\b(sin organic[oa]?|organic[oa]? (?:no|off)|nominal(?:es)?|usd nominales|sin (?:efecto )?(?:tc|tipo de cambio))\b/)) { patch.org = 'no'; actions.push('Organic → NO'); }
  else if (take(/\b(con organic[oa]?|organic[oa]? (?:yes|si|on)|organic[oa]?|tc budget)\b/)) { patch.org = 'yes'; actions.push('Organic → YES'); }
  if (take(/\b(sin coi(?: brasil)?|coi (?:excl\w*|no|off)|excl\w* coi|ex[ -]?coi|coi brasil excl\w*)\b/)) { patch.coi = 'excl'; actions.push('COI Brasil → Excluir'); }
  else if (take(/\b(con coi|coi (?:incl\w*|si|yes|on)|incl\w* coi|coi brasil incl\w*|coi)\b/)) { patch.coi = 'incl'; actions.push('COI Brasil → Incluir'); }

  // línea del gráfico (antes que el período: "año anterior" es también un período)
  if (take(/\blinea (?:de |del )?(?:fvm ?\/ ?gb|ratio|margen)\b/)) { patch.line = 'ratio'; actions.push('Línea → FVM / GB'); }
  else if (take(/\blinea (?:de |del )?(?:ly|yoy|ano (?:anterior|pasado)|ano previo)\b/)) { patch.line = 'ly'; actions.push('Línea → Año anterior'); }

  // período
  let per = null;
  const lo = engine.minMonth();
  const qm = q.match(/\b(?:q([1-4])|([1-4])(?:er|do|ro|to)? trimestre|trimestre ([1-4]))\b/);
  if (take(/\b(mes en curso|mes actual|mtd|este mes)\b/)) per = [cur, cur, 'Mes en curso'];
  else if (take(/\b(ultimo mes cerrado|ultimo mes|mes pasado|mes anterior)\b/)) { const p = engine.addMonths(cur, -1); per = [p, p, mLabel(p)]; }
  else if (take(/\b(?:ultimos?|ult)\s+(\d{1,2})\s+(?:meses|m)\b/)) { const n = Math.max(1, +RegExp.$1); per = [engine.addMonths(cur, -(n - 1)), cur, 'Últimos ' + n + ' meses']; }
  else if (take(/\b(l12|ltm|ultimo ano|ultimos doce meses)\b/)) per = [engine.addMonths(cur, -11), cur, 'Últimos 12 meses'];
  else if (take(/\b(ano pasado|ano anterior|el ano pasado)\b/)) per = [(cy - 1) + '-01', (cy - 1) + '-12', 'Año ' + (cy - 1)];
  else if (take(/\b(este ano|ano en curso|ano actual|ytd ano|ytd calendario|calendario)\b/)) per = [cy + '-01', cur, 'Año ' + cy];
  else if (take(/\b(ytd fiscal|ytd|fy ?27|fy|ano fiscal|fiscal|acumulado)\b/)) per = [fyFrom, cur, 'YTD fiscal'];
  else if (qm) {
    const n = +(qm[1] || qm[2] || qm[3]);
    q = q.replace(qm[0], ' ');
    const a = engine.addMonths(fyFrom, 3 * (n - 1));
    per = [a, engine.addMonths(a, 2), 'Q' + n + ' FY27'];
  } else {
    const { list, q: q2 } = extractMonths(q);
    const yrm = q2.match(/\b(?:(?:ano|anio)\s+)?(20\d\d)\b/);
    if (list.length) {
      q = q2;
      const yms = list.map((e) => {
        let y = e.y || (yrm ? +yrm[1] : cy);
        let ym = y + '-' + pad2(e.m);
        if (!e.y && !yrm && ym > cur) ym = (cy - 1) + '-' + pad2(e.m);
        return ym;
      }).sort();
      if (yrm) q = q.replace(yrm[0], ' ');
      per = [yms[0], yms[yms.length - 1], yms[0] === yms[yms.length - 1] ? mLabel(yms[0]) : mLabel(yms[0]) + ' a ' + mLabel(yms[yms.length - 1])];
    } else if (yrm) {
      const y = +yrm[1];
      q = q.replace(yrm[0], ' ');
      per = [y + '-01', y + '-12', 'Año ' + y];
    }
  }
  if (per) {
    let [from, to] = per;
    if (from < lo) from = lo;
    if (to > cur) to = cur;
    if (from > to) from = to;
    const isMtd = from === cur && to === cur;
    patch.mDesde = isMtd ? '' : from; patch.mHasta = isMtd ? '' : to;
    actions.push('Período → ' + per[2]);
  }

  // destino / mercado extra
  if (take(/\b(fuera de latam|no latam|destinos? global(?:es)?|global(?:es)? destino|resto del mundo|internacional|extra ?latam)\b/)) { patch.vdest = 'Global'; actions.push('Destino → fuera de LATAM'); }
  else if (take(/\b(?:destino |destinos |dentro de )?latam\b/)) { patch.vdest = 'LATAM'; actions.push('Destino → LATAM'); }
  const allowed = paisesDeEncabezado(engine, headerCountry);
  const extra = {};
  engine.D.paises.forEach((p) => { if (!CORE6.includes(norm(p)) && norm(p) !== 'other countries') extra[norm(p)] = p; });
  extra.globales = 'Other Countries'; extra['other countries'] = 'Other Countries'; extra['otros paises'] = 'Other Countries'; extra['resto de paises'] = 'Other Countries';
  Object.keys(extra).forEach((k) => {
    if (patch.dpais) return;
    if (take(new RegExp('\\b(?:mercado |pais )?' + k + '\\b')) && allowed.includes(extra[k])) { patch.dpais = extra[k]; actions.push('Mercado → ' + paisLabel(extra[k])); }
  });

  // producto
  for (const [re, name] of PROD_ALIAS) {
    if (patch.prod) break;
    if (engine.D.prods.includes(name) && take(re)) { patch.prod = name; actions.push('Producto → ' + name); }
  }
  if (!patch.prod) {
    const qq = ' ' + q.replace(/\s+/g, ' ') + ' ';
    const hit = engine.D.prods.find((p) => qq.includes(' ' + norm(p) + ' '));
    if (hit) { patch.prod = hit; q = q.replace(norm(hit), ' '); actions.push('Producto → ' + hit); }
  }

  // métrica / gráfico / tabla
  if (take(/\b(fvm ?\/ ?gb|ratio)\b/)) { patch.line = 'ratio'; actions.push('Línea → FVM / GB'); }
  if (take(/\b(fvm|margen)\b/)) { patch.metric = 'fvm'; actions.push('Métrica → FVM'); }
  else if (take(/\b(nr|net revenue|ingresos? netos?|revenue)\b/)) { patch.metric = 'nr'; actions.push('Métrica → NR'); }
  else if (take(/\b(gb|gross bookings|gross|bookings|ventas? brutas?)\b/)) { patch.metric = 'gb'; actions.push('Métrica → GB'); }
  if (take(/\b(?:por |x )?(dias?|diari[oa]s?|diario)\b/)) { patch.gran = 'd'; actions.push('Gráfico → días'); }
  else if (take(/\b(?:por |x )?(semanas?|semanal(?:es)?)\b/)) { patch.gran = 'w'; actions.push('Gráfico → semanas'); }
  else if (take(/\b(?:(?:por|x) mes|meses|mensual(?:es)?)\b/)) { patch.gran = 'm'; actions.push('Gráfico → meses'); }
  if (take(/\b(?:por|x|abrir por|abierto por) (?:agencias?|ags?)\b/)) { patch.apertura = 'ag'; actions.push('Tabla → por agencia'); }
  else if (take(/\b(?:por|x|abrir por|abierto por) productos?\b/)) { patch.apertura = 'prod'; actions.push('Tabla → por producto'); }
  if (take(/\b(?:por|x|abrir por) grupos?\b/)) { patch.apertura = 'ag'; patch.agrp = 'grp'; actions.push('Tabla → por grupo'); }
  if (take(/\b(peso relativo|peso|share|participacion|mix)\b/)) { patch.vshare = 'share'; actions.push('Tabla → peso relativo'); }
  else if (take(/\b(yoy|vs ly|vs ano pasado|vs ano anterior|ly)\b/)) { patch.vshare = 'ly'; patch.line = patch.line || 'ly'; actions.push('Tabla → vs año pasado'); }

  // entidades: proveedor, KAM, director, conector, agencia
  const provs = engine.D.provOpts.filter((o) => o.id !== NO_PROV);
  const qq0 = ' ' + q.replace(/[^a-z0-9._\s/-]/g, ' ').replace(/\s+/g, ' ') + ' ';
  const provHits = provs.filter((o) => qq0.includes(' ' + norm(o.id) + ' ') || qq0.includes(' ' + norm(o.nombre) + ' '));
  if (take(/\b(sin proveedor|s\/prov|sin gateway)\b/)) { patch.vprovs = [NO_PROV]; actions.push('Proveedor → Sin proveedor'); }
  else if (provHits.length) {
    patch.vprovs = provHits.map((o) => o.id); actions.push('Proveedor → ' + patch.vprovs.join(', '));
    provHits.forEach((o) => { q = q.replace(new RegExp('\\b(?:proveedor |gateway |prov )?(?:' + norm(o.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '|' + norm(o.nombre).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')\\b'), ' '); });
  } else take(/\b(proveedor|proveedores|gateway)\b/);

  const findBy = (words, list, keyOf, textOf) => {
    const ws = words.split(/\s+/).filter((w) => w.length >= 2);
    if (!ws.length) return [];
    return list.filter((o) => { const t = norm(textOf(o)); return ws.every((w) => t.includes(w)); }).map(keyOf);
  };
  // "kam daniel", "director gcarne", "ag webbeds": palabra clave + 1 a 3 palabras; se usan las que sigan dando resultados
  const prefixed = (kw, search, fn) => {
    const re = new RegExp('\\b' + kw + '\\s+([a-z0-9._-]+(?:\\s+[a-z0-9._-]+){0,2})');
    const m = q.match(re);
    if (!m) return;
    const words = m[1].trim().split(/\s+/);
    let best = null, used = 0;
    for (let k = 1; k <= words.length; k += 1) {
      const hits = search(words.slice(0, k).join(' '));
      if (hits.length) { best = hits; used = k; } else if (best) break;
    }
    if (!best) return;
    q = q.replace(m[0].slice(0, m[0].length - m[1].length) + words.slice(0, used).join(' '), ' ');
    fn(best);
  };
  const byKey = (list) => (w) => findBy(w, list, (o) => o.k, (o) => o.k.replace(/[._]/g, ' '));
  if (take(/\b(sin kam|s\/kam|sin_kam|sin ejecutivo)\b/)) { patch.kam = NO_KAM; actions.push('KAM → Sin KAM'); }
  else prefixed('(?:kam|ejecutivo|ejecutiva|comercial)', byKey(engine.V.kams), (h) => { patch.kam = h[0]; actions.push('KAM → ' + h[0]); });
  if (take(/\b(sin director|s\/dir)\b/)) { patch.dir = NO_DIR; actions.push('Director → Sin director'); }
  else prefixed('(?:director|dir)', byKey(engine.V.dirs), (h) => { patch.dir = h[0]; actions.push('Director → ' + h[0]); });
  if (take(/\b(sin conector|s\/con)\b/)) { patch.con = NO_CON; actions.push('Conector → Sin conector'); }
  else prefixed('(?:conector|connector)', (w) => findBy(w, engine.V.cons, (o) => o.k, (o) => o.k), (h) => { patch.con = h[0]; actions.push('Conector → ' + h[0]); });
  if (!patch.con) {
    const toks = q.split(/\s+/).filter(Boolean);
    const hit = engine.V.cons.find((o) => o.k !== NO_CON && toks.includes(norm(o.k)));
    if (hit) { patch.con = hit.k; actions.push('Conector → ' + hit.k); q = q.replace(new RegExp('\\b' + norm(hit.k) + '\\b'), ' '); }
  }
  // agencia: "agencia X" / "ag X" / "grupo X" (búsqueda por nombre, código o grupo), código AP/AG o nombre exacto
  prefixed('(?:agencias?|ags?|grupo|partner|cuenta)', (w) => findBy(w, engine.V.agOpts, (o) => o.pid, (o) => o.nombre + ' ' + o.pid + ' ' + (o.sub || '')), (h) => {
    const hits = h.slice(0, 5);
    patch.ags = hits; actions.push('Agencia → ' + hits.map((p) => engine.agInfo(p).nombre).join(', '));
  });
  if (!patch.ags) {
    const codes = (q.match(/\b(a[pg]\d{4,})\b/g) || []).map((c) => engine.V.agOpts.find((o) => norm(o.pid) === c)).filter(Boolean).map((o) => o.pid);
    if (codes.length) { patch.ags = codes; actions.push('Agencia → ' + codes.join(', ')); }
    else {
      const qq = ' ' + q.replace(/\s+/g, ' ').trim() + ' ';
      const exact = engine.V.agOpts.filter((o) => { const n = norm(o.nombre); return n.length >= 3 && qq.includes(' ' + n + ' '); }).slice(0, 5);
      if (exact.length) { patch.ags = exact.map((o) => o.pid); actions.push('Agencia → ' + exact.map((o) => o.nombre).join(', ')); }
    }
  }
  // palabra suelta: nombre de KAM / director ("lucas", "gcarne") o primera palabra de una agencia ("cvc", "almundo")
  const loose = q.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w) && !LEXSET.has(w) && !LOOSE_SKIP.has(w));
  if (loose.length) {
    const partHit = (list, w) => list.filter((o) => o.parts.includes(w));
    if (patch.kam === undefined) {
      for (const w of loose) { const h = partHit(ent.kamParts, w); if (h.length === 1) { patch.kam = h[0].k; actions.push('KAM → ' + h[0].k); q = q.replace(new RegExp('\\b' + w + '\\b'), ' '); break; } }
    }
    if (patch.dir === undefined) {
      for (const w of loose) { if (w === 'sin') continue; const h = partHit(ent.dirParts, w); if (h.length === 1 && w.length >= 4) { patch.dir = h[0].k; actions.push('Director → ' + h[0].k); q = q.replace(new RegExp('\\b' + w + '\\b'), ' '); break; } }
    }
    if (!patch.ags) {
      for (const w of loose) { const h = ent.agFirst.get(w); if (h && h.length) { patch.ags = h.slice(0, 5); actions.push('Agencia → ' + patch.ags.map((p) => engine.agInfo(p).nombre).join(', ')); break; } }
    }
  }
  return { patch, actions };
}

// ---------------------------------------------------------------------------
// Evolución (P&L contable): meses desde / hasta, comparar BGT / FC1 / LRR, métrica GB / NR / OC
// ctx.evol = { closedN, fyYM(i), fyIdx(ym) }
// ---------------------------------------------------------------------------
const EVOL_CMP_NAME = { bgt: 'Budget', fc1: 'Forecast', lrr: 'Last Run Rate' };
function parseEvol(q0, ctx) {
  let q = q0;
  const patch = {}, actions = [];
  let metric = null;
  const { closedN, fyYM, fyIdx } = ctx.evol;
  const take = (re) => { const m = q.match(re); if (m) q = q.replace(re, ' '); return m; };

  if (take(/\b(lrr|last run ?rate|ultimo run ?rate|run ?rate anterior|rr anterior)\b/)) patch.evCmp = 'lrr';
  else if (take(/\b(fc ?1|fc|forecast|pronostico)\b/)) patch.evCmp = 'fc1';
  else if (take(/\b(bgt|budget|presupuesto|ppto|vs plan)\b/)) patch.evCmp = 'bgt';
  if (patch.evCmp) actions.push('Comparar → ' + EVOL_CMP_NAME[patch.evCmp]);

  if (take(/\b(oc|operating contribution|contribucion(?: operativa)?|resultado operativo)\b/)) { metric = 'oc'; actions.push('Métrica → OC'); }
  else if (take(/\b(nr|net revenue|ingresos? netos?|revenue)\b/)) { metric = 'nr'; actions.push('Métrica → NR'); }
  else if (take(/\b(gb|gross bookings|gross|bookings|ventas? brutas?)\b/)) { metric = 'gb'; actions.push('Métrica → GB'); }

  const last = closedN - 1, cursor = Math.min(closedN, 11);
  let r = null, label = '';
  const qm = q.match(/\b(?:q([1-4])|([1-4])(?:er|do|ro|to)? trimestre|trimestre ([1-4]))\b/);
  const hasMon = extractMonths(q).list.length > 0;
  if (take(/\b(ultimo mes cerrado|ultimo mes|mes pasado|mes anterior)\b/)) { r = [last, last]; label = 'Último mes'; }
  else if (take(/\b(mes en curso|mes actual|mtd|este mes)\b/)) { r = [cursor, cursor]; label = 'Mes en curso'; }
  else if (take(/\b(?:ultimos?|ult)\s+(\d{1,2})\s+(?:meses|m)\b/)) { const n = Math.max(1, +RegExp.$1); r = [Math.max(0, last - n + 1), last]; label = 'Últimos ' + n + ' meses'; }
  else if (!hasMon && take(/\b(run ?rate|rr|proyeccion|proyectado|meses futuros|meses de rr|resto del ano|forecast del ano)\b/)) { r = [Math.min(closedN, 11), 11]; label = 'Run Rate'; }
  else if (take(/\b(fy ?27 completo|fy completo|fy ?27|full year|ano completo|todo el ano|ano fiscal completo|fy|ano fiscal|fiscal|12 meses)\b/)) { r = [0, 11]; label = 'FY27 completo'; }
  else if (take(/\b(ytd cerrado|ytd|acumulado|ytd fiscal|cerrado|ano a la fecha)\b/)) { r = [0, last]; label = 'YTD cerrado'; }
  else if (qm) {
    const n = +(qm[1] || qm[2] || qm[3]);
    q = q.replace(qm[0], ' ');
    r = [3 * (n - 1), 3 * (n - 1) + 2]; label = 'Q' + n + ' FY27';
  } else {
    const { list, q: q2 } = extractMonths(q);
    const yrm = q2.match(/\b(?:(?:ano|anio)\s+)?(20\d\d)\b/);
    if (list.length) {
      q = q2;
      const idx = list.map((e) => {
        const y = e.y || (yrm ? +yrm[1] : (e.m >= 4 ? 2026 : 2027));
        return Math.max(0, Math.min(11, fyIdx(y + '-' + pad2(e.m))));
      }).sort((a, b) => a - b);
      if (yrm) q = q.replace(yrm[0], ' ');
      r = [idx[0], idx[idx.length - 1]];
      label = r[0] === r[1] ? mLabel(fyYM(r[0])) : mLabel(fyYM(r[0])) + ' a ' + mLabel(fyYM(r[1]));
    }
  }
  if (r) {
    const isDef = r[0] === 0 && r[1] === last;
    patch.mDesde = isDef ? '' : fyYM(r[0]); patch.mHasta = isDef ? '' : fyYM(r[1]);
    actions.push('Meses → ' + label);
  }
  return { patch, actions, metric };
}

// ---------------------------------------------------------------------------
// Entrada única de la barra de la pestaña Venta
// ctx = { activeTab, sub, engine, S, headerCountry, evol }
// ---------------------------------------------------------------------------
export function parseTab1Query(raw, ctx) {
  const empty = { patch: {}, actions: [], sub: null, tab: null, metric: null };
  if (!raw || !raw.trim()) return empty;
  let q = ' ' + norm(raw).replace(/[,;]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  q = fuzzyFix(q, entities(ctx.engine));
  const nav = parseNav(q);
  q = nav.q;
  const res = { ...empty, actions: [] };
  if (nav.tab !== null && nav.tab !== ctx.activeTab) { res.tab = nav.tab; res.actions.push('Ir a ' + TAB_NAMES[nav.tab]); }
  const target = nav.tab === null ? ctx.activeTab : nav.tab;
  if (target !== 1 && target !== 10) return res;   // los filtros de las otras pestañas los resuelve la barra global
  if (target === 1 && !ctx.engine) return res;
  const body = target === 1 ? parseResumen(q, ctx.engine, ctx.S, ctx.headerCountry) : parseEvol(q, ctx);
  res.patch = body.patch; res.metric = body.metric || null;
  res.actions.push(...body.actions);
  return res;
}

// Compatibilidad: parser de Resumen solo
export function parseVentaQuery(raw, engine, S, headerCountry) {
  if (!engine || !raw || !raw.trim()) return { patch: {}, actions: [] };
  const q = fuzzyFix(' ' + norm(raw).replace(/[,;]+/g, ' ').replace(/\s+/g, ' ') + ' ', entities(engine));
  return parseResumen(q, engine, S, headerCountry);
}
