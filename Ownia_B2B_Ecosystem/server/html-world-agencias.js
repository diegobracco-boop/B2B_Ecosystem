'use strict';
// Agrega html_world.json (Daily_Dashboard/html_world_sync.py, contrato en HTML_WORLD_DATA.md §5) en lo que usan las pestañas 2, 3, 4, 5 y 6 de
// HTML WORLD: por país (y 'Total'), agencias activas, Pareto, Top agencias, KAMs, comisiones, Top productos, cuotas y medios de pago.
// Base: fecha de reconocimiento, canal HTML. Sirve para cortes, rankings y shares; los totales y el NR siguen saliendo del P&L contable.
// FVM (columna `fvm`, USD enteros, base reconocimiento, sin ajuste RG) por agencia / KAM / corte. Sin la columna (json viejo) los campos fvm* y ocEst* salen null.
// OC estimado por agencia (el contable no abre OC por agencia): oc_ag(mes, país) = OC_contable_HTML(mes, país) × fvm_ag / Σfvm(mes, país). Ver `ocPorMesPais`.
const { medio } = require('./embudo-b2b');

const FY = { 27: 2026, 26: 2025 };
const z = () => Array(12).fill(0);
const fyDe = (mes) => { const y = +mes.slice(0, 4), m = +mes.slice(5, 7); const ini = m >= 4 ? y : y - 1; return ini === 2026 ? 27 : ini === 2025 ? 26 : 0; };
const idx = (mes) => { const m = +mes.slice(5, 7); return (m - 4 + 12) % 12; };
const tabla = (t) => { const c = Object.fromEntries(t.cols.map((n, i) => [n, i])); return { c, rows: t.rows }; };
const MES_DE_IDX = (i) => `${2026 + (i >= 9 ? 1 : 0)}-${String((3 + i) % 12 + 1).padStart(2, '0')}`;   // índice fiscal FY27 → 'AAAA-MM'
const bucketCuotas = (c) => (c === 's/d' || c === '' ? 's/d' : c === '1' ? '1 pago' : c === '3' ? '3x' : c === '6' ? '6x' : c === '9' || c === '10' ? '9-10x' : c === '12' ? '12x' : 'Otras');

/**
 * Arma el Map para `ocPorMesPais` desde `markets` de html-world-data.js (pnl().markets: { [pais]: { oc27: [12] } }, países con el nombre del tablero).
 * Solo los primeros `cerrados` meses FY27 (los cerrados del contable); el resto no entra → ese mes queda sin OC estimado.
 * @returns {Map<string, number>} 'AAAA-MM§pais' → OC contable HTML (USD)
 */
function ocPorMesPaisDesdeMarkets(markets, cerrados = 12) {
  const m = new Map();
  for (const [pais, v] of Object.entries(markets || {})) {
    const oc = v && v.oc27; if (!Array.isArray(oc)) continue;
    for (let i = 0; i < Math.min(12, cerrados); i++) if (Number.isFinite(oc[i])) m.set(`${MES_DE_IDX(i)}§${pais}`, oc[i]);
  }
  return m;
}

// 'LA · LATAM' → { codigo: 'LA', nombre: 'LATAM' }; sin separador (json viejo: solo el código IATA) → ambos iguales.
function partirAerolinea(raw) {
  const s = String(raw == null ? '' : raw), j = s.indexOf(' · ');
  return j < 0 ? { codigo: s, nombre: s } : { codigo: s.slice(0, j).trim(), nombre: s.slice(j + 3).trim() || s.slice(0, j).trim() };
}

/**
 * @param json contenido de html_world.json
 * @param {{cerrados?: number, topN?: number, ocPorMesPais?: Map<string, number>}} opt
 *   cerrados = cantidad de meses FY27 cerrados (YTD); por defecto todos los meses con data.
 *   ocPorMesPais = Map 'AAAA-MM§pais' → OC contable HTML del mes (pais con el nombre del tablero: Brasil, México, …, Otros). Opcional: sin él (o sin
 *   la clave del mes × país) los ocEst* salen null. Solo se prorratean meses FY27 con índice < cerrados.
 */
function agregarHtmlWorld(json, { cerrados = 12, topN = 60, ocPorMesPais = null } = {}) {
  const paisesSet = new Set();
  const ag = tabla(json.agencias), car = tabla(json.cartera);
  const cartera = new Map(car.rows.map((r) => [r[car.c.agency_code], { name: r[car.c.agency_name], grupo: r[car.c.grupo], kam: r[car.c.kam], director: r[car.c.director] }]));
  // kam_mes = KAM de la foto de cartera de fin de ese mes (html_world.json nuevo). Sin la columna (json viejo): KAM de la foto de hoy.
  const conKamMes = ag.c.kam_mes !== undefined;
  const conFvm = ag.c.fvm !== undefined;
  const ocDe = (mes, pais) => { const v = ocPorMesPais && ocPorMesPais.get ? ocPorMesPais.get(`${mes}§${pais}`) : undefined; return Number.isFinite(v) ? v : null; };
  // Σfvm por mes × país (meses FY27 cerrados): denominador del prorrateo del OC. Incluye todas las agencias (no solo las activas / del Top).
  const sumFvm = new Map(), sumGb = new Map();   // Σgb: respaldo cuando Σfvm ≤ 0, así el OC estimado siempre suma el contable
  if (conFvm) for (const r of ag.rows) {
    const mes = r[ag.c.mes]; if (fyDe(mes) !== 27 || idx(mes) >= cerrados) continue;
    const k = `${mes}§${r[ag.c.pais]}`; sumFvm.set(k, (sumFvm.get(k) || 0) + (r[ag.c.fvm] || 0)); sumGb.set(k, (sumGb.get(k) || 0) + (r[ag.c.gb] || 0));
  }
  const ocMeses = new Set();
  // pais -> code -> {gb27[12], gb26[12], ord27m[12], ord26m[12], nr27, com27, ord27, kamM27[12], kamM26[12]...}
  const por = new Map();
  const get = (pais, code) => {
    let m = por.get(pais); if (!m) por.set(pais, (m = new Map()));
    let a = m.get(code); if (!a) m.set(code, (a = { gb27: z(), gb26: z(), ord27m: z(), ord26m: z(), nrM27: z(), comM27: z(), nr27: 0, com27: 0, com26: 0, ord27: 0, kamM27: Array(12).fill(null), kamM26: Array(12).fill(null), fvmM27: z(), fvmM26: z(), ocM27: Array(12).fill(null) }));
    return a;
  };
  for (const r of ag.rows) {
    const mes = r[ag.c.mes], fy = fyDe(mes); if (!fy) continue;
    const i = idx(mes), pais = r[ag.c.pais], code = r[ag.c.agency_code], gb = r[ag.c.gb] || 0, ord = r[ag.c.ordenes] || 0;
    const kamMes = conKamMes ? (r[ag.c.kam_mes] || null) : null;
    const fvm = conFvm ? (r[ag.c.fvm] || 0) : 0;
    // OC estimado de la fila: solo FY27 cerrado, con OC contable de ese mes × país : reparte por FVM; si Σfvm ≤ 0, por GB (null si tampoco hay GB)
    let ocFila = null;
    if (conFvm && fy === 27 && i < cerrados) {
      const oc = ocDe(mes, pais), kk = `${mes}§${pais}`, sf = sumFvm.get(kk) || 0, sg = sumGb.get(kk) || 0;
      if (oc !== null && sf > 0) { ocFila = oc * fvm / sf; ocMeses.add(mes); }
      else if (oc !== null && sg > 0) { ocFila = oc * gb / sg; ocMeses.add(mes); }
    }
    paisesSet.add(pais);
    for (const k of [pais, 'Total']) {
      const a = get(k, code);
      a['fvmM' + fy][i] += fvm;
      if (ocFila !== null) a.ocM27[i] = (a.ocM27[i] ?? 0) + ocFila;
      a['gb' + fy][i] += gb; a['ord' + fy + 'm'][i] += ord;
      if (kamMes) a['kamM' + fy][i] = kamMes;
      if (fy === 27) { a.nrM27[i] += r[ag.c.nr] || 0; a.comM27[i] += r[ag.c.comision] || 0; }
      if (fy === 27 && i < cerrados) { a.nr27 += r[ag.c.nr] || 0; a.com27 += r[ag.c.comision] || 0; a.ord27 += ord; }
      if (fy === 26 && i < cerrados) a.com26 += r[ag.c.comision] || 0;   // misma ventana YTD que FY27 (comisionadasLY)
    }
  }
  const out = { agencias: {}, productosTop: {}, cuotas: {}, mediosPago: {}, meta: { cerrados, actualizado: json.actualizado, hasta: json.hasta, base: 'reconocimiento · canal HTML', kamBase: conKamMes ? 'fin de cada mes' : 'foto de hoy',
    fvmBase: conFvm ? 'reconocimiento · sin ajuste RG' : null, ocBase: 'estimado: OC contable × share de FVM', ocMeses: [] } };
  out.meta.ocMeses = [...ocMeses].sort();
  const ytd = (arr) => arr.slice(0, cerrados).reduce((s, v) => s + v, 0);
  const ytdNull = (arr) => (arr.slice(0, cerrados).some((v) => v !== null) ? arr.slice(0, cerrados).reduce((s, v) => s + (v || 0), 0) : null);
  const redond = (v) => (v === null ? null : Math.round(v));
  for (const [pais, m] of por) {
    // Agencia activa = con órdenes > 0 (en el mes, o en la ventana YTD cerrada)
    const lista = [...m.entries()].map(([code, a]) => ({ code, ...a, ytd27: ytd(a.gb27), ytd26: ytd(a.gb26), fvmY27: conFvm ? ytd(a.fvmM27) : null, fvmY26: conFvm ? ytd(a.fvmM26) : null, ocY27: conFvm ? ytdNull(a.ocM27) : null, act27: ytd(a.ord27m) > 0, act26: ytd(a.ord26m) > 0, ...(cartera.get(code) || { name: code, grupo: code, kam: 'SIN KAM', director: 'Sin director' }) }));
    const activas27 = z(), activas26 = z();
    for (const a of lista) for (let i = 0; i < 12; i++) { if (a.ord27m[i] > 0) activas27[i]++; if (a.ord26m[i] > 0) activas26[i]++; }
    // Pareto: entre las activas YTD, ordenadas por GB
    const conVenta = lista.filter((a) => a.act27).sort((x, y) => y.ytd27 - x.ytd27);
    const total = conVenta.reduce((s, a) => s + a.ytd27, 0);
    let acum = 0, n80 = 0; for (const a of conVenta) { acum += a.ytd27; n80++; if (acum >= 0.8 * total) break; }
    const fila = (a) => ({ code: a.code, name: a.name, grupo: a.grupo, kam: a.kam, director: a.director, gb27: a.ytd27, gb26: a.ytd26, nr27: a.nr27, comision27: a.com27, ordenes27: a.ord27, mensual27: a.gb27, fvm27: a.fvmY27, fvm26: a.fvmY26, ocEst27: redond(a.ocY27) });
    // KAM de cada agencia en cada mes: kam_mes si hay (foto de fin de mes), si no el de la cartera de hoy.
    const kamDe = (a, fy, i) => a['kamM' + fy][i] || a.kam;
    // Ranking de KAMs YTD: cada agencia × mes cae en el KAM que la manejaba ese mes (gb27 = suma de los meses que manejó). Incluye también lo
    // que vendió solo en LY (gb26 y el share SIN KAM de LY). `agencias` = distintas con órdenes > 0 en la ventana bajo ese KAM.
    const kams = new Map(), kamAgs = new Map();
    const entrada = (a, kam) => kams.get(kam) || kams.set(kam, { kam, director: a.director, agencias: 0, gb27: 0, gb26: 0, nr27: 0, comision27: 0, fvm27: conFvm ? 0 : null, fvm26: conFvm ? 0 : null, ocEst27: null, top: [] }).get(kam);
    for (const a of [...lista].sort((x, y) => y.ytd27 - x.ytd27)) {
      for (let i = 0; i < cerrados; i++) {
        if (a.gb27[i] !== 0 || a.ord27m[i] > 0 || a.fvmM27[i] !== 0 || a.ocM27[i] !== null) {
          const k = entrada(a, kamDe(a, 27, i));
          k.gb27 += a.gb27[i]; k.nr27 += a.nrM27[i]; k.comision27 += a.comM27[i];
          if (conFvm) k.fvm27 += a.fvmM27[i];
          if (a.ocM27[i] !== null) k.ocEst27 = (k.ocEst27 ?? 0) + a.ocM27[i];
          const ags = kamAgs.get(k.kam) || kamAgs.set(k.kam, new Map()).get(k.kam);
          const o = ags.get(a.code) || ags.set(a.code, { name: a.name, gb27: 0, ord: 0 }).get(a.code);
          o.gb27 += a.gb27[i]; o.ord += a.ord27m[i];
        }
        if (a.gb26[i] !== 0 || a.ord26m[i] > 0 || a.fvmM26[i] !== 0) { const k = entrada(a, kamDe(a, 26, i)); k.gb26 += a.gb26[i]; if (conFvm) k.fvm26 += a.fvmM26[i]; }
      }
    }
    for (const [kam, ags] of kamAgs) {
      const k = kams.get(kam);
      const act = [...ags.values()].filter((o) => o.ord > 0).sort((x, y) => y.gb27 - x.gb27);
      k.agencias = act.length; k.top = act.slice(0, 3).map((o) => ({ name: o.name, gb27: o.gb27 }));
    }
    for (const k of kams.values()) k.ocEst27 = redond(k.ocEst27);
    // Serie mensual de KAMs: kams distintos (sin 'SIN KAM') con alguna agencia activa (órdenes > 0) ese mes, y agencias activas con KAM,
    // cada una con el KAM de ese mes.
    const kamMensual = { 27: [], 26: [] };
    for (const fy of [27, 26]) {
      for (let i = 0; i < 12; i++) {
        const ks = new Set(); let nAg = 0;
        for (const a of lista) { const kam = kamDe(a, fy, i); if (a['ord' + fy + 'm'][i] > 0 && kam && kam !== 'SIN KAM') { ks.add(kam); nAg++; } }
        kamMensual[fy].push({ mes: i, kams: ks.size, agencias: nAg, agPorKam: ks.size ? Math.round((nAg / ks.size) * 100) / 100 : 0 });
      }
    }
    out.agencias[pais] = {
      activas27, activas26, activasYtd27: conVenta.length, activasYtd26: lista.filter((a) => a.act26).length, gbYtd27: total,
      fvmYtd27: conFvm ? lista.reduce((s, a) => s + a.fvmY27, 0) : null, fvmYtd26: conFvm ? lista.reduce((s, a) => s + a.fvmY26, 0) : null,
      ocEstYtd27: conFvm ? redond(ytdNull(Array.from({ length: 12 }, (_, i) => { let v = null; for (const a of lista) if (a.ocM27[i] !== null) v = (v ?? 0) + a.ocM27[i]; return v; }))) : null,
      comisionadas: lista.filter((a) => a.com27 < 0).length, comisionadasLY: lista.filter((a) => a.com26 < 0).length, kamMensual,
      pareto: { n80, pctBase: conVenta.length ? n80 / conVenta.length : 0 },
      top: conVenta.slice(0, topN).map(fila), kams: [...kams.values()].sort((x, y) => y.gb27 - x.gb27),
      comisiones: [...conVenta].sort((x, y) => x.com27 - y.com27).slice(0, 25).map(fila),
    };
  }
  // Top productos: pais -> tipo -> [{nombre, gb27, gb26, ordenes27}] (Otros aparte)
  const pt = tabla(json.productos_top), tmp = new Map();
  for (const r of pt.rows) {
    // Misma ventana YTD (índice de mes < cerrados) en FY27 y FY26: el YoY compara lo mismo con lo mismo
    const mes = r[pt.c.mes], fy = fyDe(mes); if (!fy || idx(mes) >= cerrados) continue;
    for (const pais of [r[pt.c.pais], 'Total']) {
      const key = pais + '|' + r[pt.c.tipo] + '|' + r[pt.c.nombre];
      const o = tmp.get(key) || tmp.set(key, { pais, tipo: r[pt.c.tipo], nombre: r[pt.c.nombre], gb27: 0, gb26: 0, ordenes27: 0, ordenes26: 0 }).get(key);
      o['gb' + fy] += r[pt.c.gb] || 0; o['ordenes' + fy] += r[pt.c.ordenes] || 0;
    }
  }
  for (const o of tmp.values()) {
    o.yoy = o.gb26 > 0 ? o.gb27 / o.gb26 - 1 : null;   // null = sin base LY (no se puede calcular)
    const p = out.productosTop[o.pais] || (out.productosTop[o.pais] = {});
    (p[o.tipo] || (p[o.tipo] = { top: [], otros: null }));
    if (o.nombre === 'Otros') p[o.tipo].otros = o; else p[o.tipo].top.push(o);
  }
  for (const p of Object.values(out.productosTop)) for (const t of Object.values(p)) t.top = t.top.sort((a, b) => b.gb27 - a.gb27).slice(0, 25);
  // Aerolíneas: 'LA · LATAM' → codigo 'LA' + nombre 'LATAM' (json viejo, solo código: ambos iguales). `nombre` queda sin el código.
  for (const p of Object.values(out.productosTop)) if (p.aerolinea) for (const o of [...p.aerolinea.top, ...(p.aerolinea.otros ? [p.aerolinea.otros] : [])]) {
    if (o.nombre === 'Otros') { o.codigo = null; continue; }
    Object.assign(o, partirAerolinea(o.nombre));
  }
  // Rutas (solo vuelos, 'CLO-MAD'): mismo YTD / LY / yoy que Top productos, pero aparte de productosTop. NO sumar con aerolíneas (son los mismos vuelos).
  out.topRutas = {};
  for (const [pais, p] of Object.entries(out.productosTop)) if (p.ruta) { out.topRutas[pais] = p.ruta; delete p.ruta; }
  // Cuotas y medios de pago por país y mes
  const dist = (bloque, fnKey, dst) => {
    const t = tabla(json[bloque]);
    for (const r of t.rows) {
      const mes = r[t.c.mes], fy = fyDe(mes); if (!fy) continue;
      const k = fnKey(r, t.c), i = idx(mes);
      for (const pais of [r[t.c.pais], 'Total']) {
        const d = dst[pais] || (dst[pais] = { 27: {}, 26: {} });
        ((d[fy][k] || (d[fy][k] = { gb: z(), ordenes: z() })).gb)[i] += r[t.c.gb] || 0;
        d[fy][k].ordenes[i] += r[t.c.ordenes] || 0;
      }
    }
  };
  dist('cuotas', (r, c) => bucketCuotas(String(r[c.cuotas])), out.cuotas);
  // 's/d' crudo (sin dato) → '' para que medio() lo agrupe en "Sin dato" y no en "Otros"
  const medioDe = (raw) => { const s = raw == null ? '' : String(raw).trim(); return medio(s.toLowerCase() === 's/d' ? '' : s); };
  dist('medios_pago', (r, c) => medioDe(r[c.medio]), out.mediosPago);
  out.paises = [...paisesSet].sort();
  out.destinos = agregarDestinos(json, cerrados);
  return out;
}

// ¿En qué vendemos?: html_world.json.destinos (base GESTIÓN, canal HTML) → YTD cerrado vs mismo tramo LY por país × producto × destino.
// rows = [pais, producto, destino, gb27, nr27, fvm27, gb26, nr26, fvm26]; cat = destino → [ciudad, código país destino, país destino]. null si el json no trae el bloque.
function agregarDestinos(json, cerrados) {
  if (!json.destinos || !json.destinos_cat) return null;
  const t = tabla(json.destinos), cat = tabla(json.destinos_cat);
  const acc = new Map(), usados = new Set();
  for (const r of t.rows) {
    const mes = r[t.c.mes], fy = fyDe(mes);
    if (!fy || idx(mes) >= cerrados) continue;
    const k = `${r[t.c.pais]}\u0001${r[t.c.producto]}\u0001${r[t.c.destino]}`;
    const o = acc.get(k) || [0, 0, 0, 0, 0, 0];
    const b = fy === 27 ? 0 : 3;
    o[b] += r[t.c.gb] || 0; o[b + 1] += r[t.c.nr] || 0; o[b + 2] += r[t.c.fvm] || 0;
    acc.set(k, o);
  }
  const rows = [];
  for (const [k, o] of acc) {
    const [pais, producto, destino] = k.split('\u0001');
    usados.add(destino);
    rows.push([pais, producto, destino, ...o.map(Math.round)]);
  }
  const catOut = {};
  for (const r of cat.rows) if (usados.has(r[cat.c.destino])) catOut[r[cat.c.destino]] = [r[cat.c.ciudad], r[cat.c.pais_codigo], r[cat.c.pais_destino]];
  return { base: 'gestión (fecha de reserva) · canal HTML · USD nominal', hasta: json.hasta, cerrados, nota: json.destinos_nota || null, cat: catOut, rows };
}

module.exports = { agregarHtmlWorld, agregarDestinos, ocPorMesPaisDesdeMarkets, partirAerolinea, bucketCuotas, fyDe, idx };
