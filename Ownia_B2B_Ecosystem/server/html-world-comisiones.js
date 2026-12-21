'use strict';
// Pestaña Comisiones de HTML WORLD: cruce comisión × país × producto × componente de carrito × agencia, a pedido.
// Fuente: html_world.json → `agencias_prod` (Daily_Dashboard/html_world_sync.py; base reconocimiento, canal HTML, solo FY27, USD nominales,
// comision = affiliates NEGATIVA: acá sale en positivo). Componente solo existe en Carrito (producto 'Packages General'); en el resto es '-'.
// Las órdenes no suman entre componentes: no se devuelven.
const CARRITO = 'Packages General';
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);   // orden binario (igual que DuckDB): desempata las comisiones iguales de forma estable
const tabla = (t) => ({ c: Object.fromEntries(t.cols.map((n, i) => [n, i])), rows: t.rows });
const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Último mes cerrado: el anterior al de `hasta`, salvo que `hasta` sea fin de mes. */
function ultimoCerrado(hasta) {
  const d = new Date(`${hasta}T00:00:00Z`);
  const finDeMes = new Date(d.getTime() + 86400000).getUTCDate() === 1;
  if (finDeMes) return hasta.slice(0, 7);
  const y = d.getUTCFullYear(), m = d.getUTCMonth();   // m = mes de hasta (0-11); el cerrado es el anterior
  return m === 0 ? `${y - 1}-12` : `${y}-${String(m).padStart(2, '0')}`;
}

/**
 * @param json contenido de html_world.json
 * @param {{pais?: string, producto?: string, componente?: string, agencia?: string, q?: string}} f
 *   pais 'Total'/vacío = todos; producto vacío = todos; componente solo aplica a Carrito; agencia = agency_code; q = búsqueda de agencia (nombre/código) para el selector.
 */
function consultarComisiones(json, f = {}) {
  if (!json || !json.agencias_prod) return { disponible: false, motivo: 'html_world.json no trae agencias_prod (publicar con el pipeline nuevo)' };
  const ap = tabla(json.agencias_prod), car = tabla(json.cartera);
  const cartera = new Map(car.rows.map((r) => [r[car.c.agency_code], { name: r[car.c.agency_name], grupo: r[car.c.grupo], kam: r[car.c.kam] }]));
  const cierre = ultimoCerrado(String(json.hasta));
  const pais = f.pais && f.pais !== 'Total' ? f.pais : null;
  const componente = f.componente || null;
  const producto = componente ? CARRITO : (f.producto || null);   // un componente es una cortada del Carrito
  const agencia = f.agencia || null;
  const kam = f.kam || null;   // KAM de la foto de cartera de hoy (no el histórico mes a mes)
  const kams = new Map();
  const viaje = (f.viaje === 'Nac' || f.viaje === 'Int') && ap.c.viaje !== undefined ? f.viaje : null;   // json viejo sin viaje: no filtra

  const prods = new Map(), comps = new Map(), meses = new Map(), ags = new Map(), prodsFiltro = new Map();
  const tot = { com: 0, gb: 0, nr: 0 };
  const sumar = (m, k, r) => { const o = m.get(k) || { com: 0, gb: 0 }; o.com += r.com; o.gb += r.gb; m.set(k, o); };
  for (const row of ap.rows) {
    const mes = row[ap.c.mes];
    if (mes > cierre) continue;   // el mes abierto no entra al YTD
    if (pais && row[ap.c.pais] !== pais) continue;
    if (agencia && row[ap.c.agency_code] !== agencia) continue;
    if (viaje && row[ap.c.viaje] !== viaje) continue;
    const kamDe = (cartera.get(row[ap.c.agency_code]) || {}).kam || 'SIN KAM';
    sumar(kams, kamDe, { com: -(row[ap.c.comision] || 0), gb: row[ap.c.gb] || 0 });
    if (kam && kamDe !== kam) continue;
    const prod = row[ap.c.producto], comp = row[ap.c.componente];
    const r = { com: -(row[ap.c.comision] || 0), gb: row[ap.c.gb] || 0, nr: row[ap.c.nr] || 0 };
    // Opciones de producto / componente: con los filtros de país y agencia, sin el propio filtro (así el selector muestra qué hay para elegir)
    sumar(prodsFiltro, prod, r);
    if (producto && prod !== producto) continue;
    if (prod === CARRITO) sumar(comps, comp, r);
    if (componente && comp !== componente) continue;
    sumar(prods, prod, r);
    sumar(meses, mes, r);
    tot.com += r.com; tot.gb += r.gb; tot.nr += r.nr;
    const code = row[ap.c.agency_code];
    const a = ags.get(code) || { com: 0, gb: 0, pais: new Set() };
    a.com += r.com; a.gb += r.gb; a.pais.add(row[ap.c.pais]); ags.set(code, a);
  }

  const lista = (m, dim) => [...m].map(([k, v]) => ({ [dim]: k, comision: v.com, gb: v.gb, tasa: v.gb > 0 ? v.com / v.gb : null })).sort((a, b) => b.comision - a.comision || cmp(a[dim], b[dim]));
  const top = [...ags].map(([code, a]) => {
    const c = cartera.get(code) || {};
    return { code, name: c.name || code, grupo: c.grupo || null, kam: c.kam || 'SIN KAM', pais: [...a.pais].join(' / '), comision: a.com, gb: a.gb, tasa: a.gb > 0 ? a.com / a.gb : null };
  }).sort((a, b) => b.comision - a.comision || cmp(a.code, b.code));

  const out = {
    disponible: true,
    hasta: json.hasta, ultimoCerrado: cierre,
    filtros: { pais: pais || 'Total', producto, componente, agencia, viaje, kam },
    opcionesKam: [...kams].sort((a, b) => b[1].com - a[1].com || cmp(a[0], b[0])).map(([k]) => k),
    conViaje: ap.c.viaje !== undefined,
    kpis: { comision: tot.com, gb: tot.gb, nr: tot.nr, tasa: tot.gb > 0 ? tot.com / tot.gb : null, agencias: top.filter((a) => a.comision > 0).length },
    mensual: [...meses].map(([mes, v]) => ({ mes, comision: v.com, gb: v.gb, tasa: v.gb > 0 ? v.com / v.gb : null })).sort((a, b) => a.mes.localeCompare(b.mes)),
    porProducto: lista(prods, 'producto'),
    opcionesProducto: lista(prodsFiltro, 'producto').map((p) => p.producto),
    componentesCarrito: lista(comps, 'componente').filter((c) => c.componente !== '-'),
    topAgencias: top.slice(0, 60),
    nota: 'Comisión = affiliates (en positivo), base reconocimiento, canal HTML, USD nominales, YTD FY27 cerrado. Sin LY: agencias_prod cubre solo FY27.',
  };
  if (f.q) {
    const q = norm(f.q);
    out.agenciasBuscadas = [...ags].map(([code, a]) => ({ code, name: (cartera.get(code) || {}).name || code, comision: a.com }))
      .filter((a) => norm(a.name).includes(q) || norm(a.code).includes(q)).sort((a, b) => b.comision - a.comision || cmp(a.code, b.code)).slice(0, 15);
  }
  return out;
}

// html_world.json parseado, con cache por versión del archivo. HTML_WORLD_JSON = ruta local (dev); tiene prioridad sobre el store.
const fs = require('fs');
const DAILY_FOLDER_ID = '1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh';
let CACHE = { key: null, json: null };
function cargarJson(fileStore) {
  const local = process.env.HTML_WORLD_JSON && fs.existsSync(process.env.HTML_WORLD_JSON) ? process.env.HTML_WORLD_JSON : null;
  let buf = null, key = null;
  if (local) { const s = fs.statSync(local); key = `local:${s.size}:${s.mtimeMs}`; if (CACHE.key !== key) buf = fs.readFileSync(local); }
  else {
    const f = fileStore && fileStore.findByName ? fileStore.findByName(DAILY_FOLDER_ID, 'html_world.json')[0] : null;
    if (!f) return null;
    key = `${f.meta.updatedAt}:${f.meta.sha256 || f.buf.length}`;
    if (CACHE.key !== key) buf = f.buf;
  }
  if (buf) CACHE = { key, json: JSON.parse(buf.toString('utf8')) };
  return CACHE.json;
}

module.exports = { consultarComisiones, ultimoCerrado, cargarJson };
