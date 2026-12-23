'use strict';
// One Pager SEMANAL de HTML WORLD: KPIs de gestión del canal HTML por semana ISO (lun-dom) vs la misma semana del año anterior.
// Fuente: daily_b2b_data.json (carpeta del Daily; lo sube daily_sync.py en cada "Actualizar reales"). Sin data contable del P&L.
// - Base GD (fecha de reserva) = bloques b2b_gd + b2b_gd_ly; base RI (reconocimiento) = b2b_ri + b2b_ri_ly. Misma data diaria, dos vistas.
// - Canal HTML = parent_channel 'Agencias afiliadas'. USD nominales. Nac/Int = campo viaje (Domestic / International; 'N/A' solo entra sin filtro).
// - LY de una semana = mismos días 364 días antes (misma semana ISO del año anterior, mismo día de semana). Semana en curso: real y LY hasta el
//   mismo día de la semana (comparación justa), marcada parcial.
// - Budget: b2b_budget_gd / b2b_budget_ri vienen diarios (perfil por día de semana del datalake, no prorrateo), FY27 abr-dic. Solo semanas
//   cubiertas completas; sin campo viaje, así que con filtro Nac/Int no hay Budget. Budget a TC Budget, real nominal.
const fs = require('fs');

const DAILY_FOLDER_ID = '1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh';
const CANAL_HTML = 'agencias afiliadas';
const DIA = 86400000;
const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
// País del Daily → país del tablero (misma regla que html-world-bases.js)
const PAIS_DAILY = { argentina: 'Argentina', brasil: 'Brasil', chile: 'Chile', colombia: 'Colombia', mexico: 'México', peru: 'Perú',
  'other countries': 'Otros', ecuador: 'Otros', uruguay: 'Otros', paraguay: 'Otros', rg: 'OPS+RG' };
const PAISES = ['Brasil', 'México', 'Colombia', 'Argentina', 'Chile', 'Perú', 'Otros', 'OPS+RG'];
const VIAJE = { Nac: 'Domestic', Int: 'International' };

const dnum = (iso) => Math.floor(Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) / DIA);
const diso = (n) => new Date(n * DIA).toISOString().slice(0, 10);
const lunes = (n) => n - ((new Date(n * DIA).getUTCDay() + 6) % 7);   // lunes de la semana del día n
function semanaIso(n) {
  const jue = lunes(n) + 3;   // el jueves define el año ISO
  const y = new Date(jue * DIA).getUTCFullYear();
  const w = Math.floor((jue - dnum(`${y}-01-01`)) / 7) + 1;
  return `${y}-W${String(w).padStart(2, '0')}`;
}

/** daily_b2b_data.json → solo filas HTML, compactas: { meta, gd: {rows, desde, hasta}, ri, bgt: {gd, ri} }. Descarta el resto del json. */
function preparar(j) {
  if (!j || !j.b2b_gd || !Array.isArray(j.b2b_gd.rows)) throw new Error('daily_b2b_data.json no trae el bloque b2b_gd');
  const desconocidos = new Set();
  const pais = (p) => { const b = PAIS_DAILY[norm(p)]; if (!b) desconocidos.add(String(p)); return b; };
  const real = (bloques) => {
    const rows = []; let desde = Infinity, hasta = -Infinity;
    for (const t of bloques) {
      if (!t || !Array.isArray(t.rows)) continue;
      const c = Object.fromEntries(t.cols.map((n, i) => [n, i]));
      for (const r of t.rows) {
        if (norm(r[c.parent_channel]) !== CANAL_HTML) continue;
        const p = pais(r[c.pais]); if (!p) continue;
        const d = dnum(r[c.fecha]); if (d < desde) desde = d; if (d > hasta) hasta = d;
        rows.push([d, p, r[c.producto_original], r[c.viaje], +r[c.orders] || 0, +r[c.gross_bookings] || 0, +r[c.net_revenue] || 0, +r[c.fvm] || 0, norm(r[c.pais])]);
      }
    }
    return { rows, desde: rows.length ? desde : null, hasta: rows.length ? hasta : null };
  };
  const bgt = (arr) => {
    if (!Array.isArray(arr)) return null;
    const rows = []; let desde = Infinity, hasta = -Infinity;
    for (const r of arr) {
      if (norm(r.parent_channel) !== CANAL_HTML) continue;
      const p = pais(r.pais); if (!p) continue;
      const d = dnum(r.fecha); if (d < desde) desde = d; if (d > hasta) hasta = d;
      rows.push([d, p, r.producto, null, +r.orders || 0, +r.gross_bookings || 0, +r.net_revenue || 0, +r.fvm || 0, norm(r.pais)]);
    }
    return rows.length ? { rows, desde, hasta } : null;
  };
  // b2b_X (año en curso) y b2b_X_ly (año anterior) no se pisan (ly_to = día anterior a actuals_from). Los *_ly_ext repiten el año en curso: no entran.
  const m = j.meta || {};
  return {
    __prep: true,
    meta: { hasta: m.last_actuals_date ? String(m.last_actuals_date).slice(0, 10) : null, generado: m.generated_at || null },
    gd: real([j.b2b_gd_ly, j.b2b_gd]), ri: real([j.b2b_ri_ly, j.b2b_ri]),
    bgt: { gd: bgt(j.b2b_budget_gd), ri: bgt(j.b2b_budget_ri) },
    rr: { gd: bgt(j.b2b_runrate_gd), ri: bgt(j.b2b_runrate_ri) },
    desconocidos: [...desconocidos],
  };
}

const vacio = () => [0, 0, 0, 0];
const kpis = (a) => (a ? { ord: a[0], gb: a[1], nr: a[2], fvm: a[3], ticket: a[0] > 0 ? a[1] / a[0] : null } : null);
const yoy = (act, ly) => {
  if (!act || !ly) return null;
  const v = (x, y) => (y > 0 && x != null ? x / y - 1 : null);
  return { ord: v(act.ord, ly.ord), gb: v(act.gb, ly.gb), nr: v(act.nr, ly.nr), fvm: v(act.fvm, ly.fvm), ticket: v(act.ticket, ly.ticket) };
};
const vsBgt = (act, b) => (act && b && b.gb > 0 ? { gb: act.gb / b.gb, nr: b.nr > 0 ? act.nr / b.nr : null, fvm: b.fvm > 0 ? act.fvm / b.fvm : null, ord: b.ord > 0 ? act.ord / b.ord : null } : null);

/**
 * @param dailyJson daily_b2b_data.json (objeto) o el resultado de preparar()
 * @param {{base?: 'gd'|'ri', pais?: string, producto?: string, viaje?: 'Nac'|'Int', semanas?: number}} f
 *   pais 'Total'/vacío = todos (incluye OPS+RG, como el Total del tablero); producto = producto_original del Daily ('' = todos).
 */
function onePagerSemanal(dailyJson, f = {}) {
  const P = dailyJson && dailyJson.__prep ? dailyJson : preparar(dailyJson);
  const base = f.base === 'ri' ? 'ri' : 'gd';
  const R = P[base];
  if (!R || !R.rows.length) return { disponible: false, motivo: `daily_b2b_data.json sin filas HTML en b2b_${base}` };
  const pais = f.pais && f.pais !== 'Total' ? f.pais : null;
  const producto = f.producto || null;
  const viaje = VIAJE[f.viaje] ? f.viaje : null;
  const nSem = Math.min(52, Math.max(4, parseInt(f.semanas, 10) || 16));
  const hastaN = Math.min(P.meta.hasta ? dnum(P.meta.hasta) : R.hasta, R.hasta);
  const lunesUlt = lunes(hastaN);
  const parcial = hastaN - lunesUlt < 6;
  const ini = lunesUlt - 7 * (nSem - 1);
  const ultCerrada = parcial ? lunesUlt - 7 : lunesUlt;

  // Acumulado diario del recorte (real CY y LY en la misma tabla: son fechas distintas) + por país / producto (sin su propio filtro)
  const dias = new Map(); const porPaisDia = new Map(); const porProdDia = new Map(); const prodOpc = new Map();
  const add = (m, k, r) => { let a = m.get(k); if (!a) m.set(k, (a = vacio())); a[0] += r[4]; a[1] += r[5]; a[2] += r[6]; a[3] += r[7]; };
  const lyIni = ini - 364;
  for (const r of R.rows) {
    const d = r[0];
    if (d > hastaN || d < lyIni || (d > hastaN - 364 && d < ini)) continue;
    if (viaje && r[3] !== VIAJE[viaje]) continue;
    const okPais = !pais || r[1] === pais, okProd = !producto || r[2] === producto;
    if (okPais) add(prodOpc, r[2], r);
    if (okPais && okProd) add(dias, d, r);
    const enUlt = (d >= ultCerrada && d <= ultCerrada + 6) || (d >= ultCerrada - 364 && d <= ultCerrada - 358);
    if (!enUlt) continue;
    if (okProd) add(porPaisDia, `${r[1]}|${d >= ultCerrada ? 'a' : 'l'}`, r);
    if (okPais) add(porProdDia, `${r[2]}|${d >= ultCerrada ? 'a' : 'l'}`, r);
  }
  const suma = (desde, hasta, m = dias) => {
    let t = null;
    for (let d = desde; d <= hasta; d++) { const a = m.get(d); if (a) { t = t || vacio(); for (let i = 0; i < 4; i++) t[i] += a[i]; } }
    return t;
  };

  // Budget diario: mismo recorte de país / producto; no tiene viaje
  const B = P.bgt[base];
  let budget = { disponible: false, motivo: null };
  let bdias = null;
  if (!B) budget.motivo = `daily_b2b_data.json no trae b2b_budget_${base}`;
  else if (viaje) budget.motivo = 'el Budget diario no abre Nac/Int';
  else {
    bdias = new Map();
    for (const r of B.rows) if ((!pais || r[1] === pais) && (!producto || r[2] === producto)) add(bdias, r[0], r);
    if (!bdias.size) { budget.motivo = producto ? `sin Budget para ${producto}` : 'sin Budget para el recorte'; bdias = null; }
    else budget = { disponible: true, desde: diso(B.desde), hasta: diso(B.hasta), motivo: null };
  }

  const semanas = [];
  for (let l = ini; l <= lunesUlt; l += 7) {
    const fin = Math.min(l + 6, hastaN);
    const enCurso = fin < l + 6;
    const act = kpis(suma(l, fin) || vacio());
    const lyCubre = R.desde != null && l - 364 >= R.desde;
    const ly = lyCubre ? kpis(suma(l - 364, fin - 364)) : null;
    const bCubre = bdias && l >= B.desde && fin <= B.hasta;
    const bgt = bCubre ? kpis(suma(l, fin, bdias)) : null;
    // L4W: promedio de las 4 semanas previas en los mismos días de la semana (misma cantidad de días que la en curso)
    const l4wCubre = R.desde != null && l - 28 >= R.desde;
    let l4w = null;
    if (l4wCubre) {
      const t = vacio();
      for (let k = 1; k <= 4; k++) { const a = suma(l - 7 * k, fin - 7 * k); if (a) for (let i = 0; i < 4; i++) t[i] += a[i]; }
      l4w = kpis(t.map((x) => x / 4));
    }
    semanas.push({ semana: semanaIso(l), desde: diso(l), hasta: diso(fin), parcial: enCurso, dias: fin - l + 1,
      lyDesde: diso(l - 364), lyHasta: diso(fin - 364), act, ly, yoy: yoy(act, ly), bgt, vsBgt: vsBgt(act, bgt), l4w, vsL4w: yoy(act, l4w) });
  }

  const corte = (m, keys) => keys.map((k) => {
    const act = kpis(m.get(`${k}|a`) || null), ly = kpis(m.get(`${k}|l`) || null);
    return { key: k, act, ly, yoy: yoy(act, ly) };
  }).filter((x) => x.act || x.ly).sort((a, b) => ((b.act && b.act.gb) || 0) - ((a.act && a.act.gb) || 0));
  const prods = [...new Set([...porProdDia.keys()].map((k) => k.split('|')[0]))];

  const control = { gbDias: 0, gbSemanas: 0 };
  for (let d = ini; d <= hastaN; d++) { const a = dias.get(d); if (a) control.gbDias += a[1]; }
  for (const s of semanas) control.gbSemanas += s.act.gb;

  return {
    disponible: true,
    base, baseLabel: base === 'gd' ? 'Gestión (fecha de reserva)' : 'Reconocimiento (fecha de consumo)',
    hasta: diso(hastaN), generado: P.meta.generado,
    filtros: { pais: pais || 'Total', producto, viaje, semanas: nSem },
    opcionesProducto: [...prodOpc].sort((a, b) => b[1][1] - a[1][1]).map(([p]) => p),
    paises: PAISES,
    semanas,
    ultimaCerrada: semanas.find((s) => s.desde === diso(ultCerrada)) || null,
    enCurso: parcial ? semanas[semanas.length - 1] : null,
    porPais: corte(porPaisDia, PAISES).map(({ key, ...o }) => ({ pais: key, ...o })),
    porProducto: corte(porProdDia, prods).map(({ key, ...o }) => ({ producto: key, ...o })),
    budget,
    control,
    avisos: P.desconocidos.length ? ['Países del Daily sin mapear (no suman): ' + P.desconocidos.join(', ')] : [],
    nota: 'Canal HTML (Agencias afiliadas), USD nominales, data de gestión del Daily (sin P&L contable). Semana ISO lun-dom; LY = mismos días de la misma semana del año anterior (364 días antes).'
      + (budget.disponible ? ' Budget diario del Daily a TC Budget, solo semanas cubiertas completas.' : ''),
  };
}

// daily_b2b_data.json preparado, con cache por versión del archivo. DAILY_B2B_JSON = ruta local (dev); tiene prioridad sobre el store.
let CACHE = { key: null, prep: null };
function cargar(fileStore) {
  const local = process.env.DAILY_B2B_JSON && fs.existsSync(process.env.DAILY_B2B_JSON) ? process.env.DAILY_B2B_JSON : null;
  let buf = null, key = null;
  if (local) { const s = fs.statSync(local); key = `local:${s.size}:${s.mtimeMs}`; if (CACHE.key !== key) buf = fs.readFileSync(local); }
  else {
    const f = fileStore && fileStore.findByName ? fileStore.findByName(DAILY_FOLDER_ID, 'daily_b2b_data.json')[0] : null;
    if (!f) return null;
    key = `${f.meta.updatedAt}:${f.meta.sha256 || f.buf.length}`;
    if (CACHE.key !== key) buf = f.buf;
  }
  if (buf) CACHE = { key, prep: preparar(JSON.parse(buf.toString('utf8'))) };
  return CACHE.prep;
}

module.exports = { onePagerSemanal, preparar, cargar, semanaIso };
