'use strict';
// Pestaña "Semanal" de HTML WORLD: tabla de KPIs comerciales del canal HTML por semana ISO (o por mes) con variaciones y highlights.
// Fuente: la misma data diaria del One Pager (daily_b2b_data.json, preparar()). Filas disponibles hoy: GB, Net Revenue (% s/GB), FVM (% s/GB),
// Bookings, ASP y Mix (Hoteles / Vuelos / Carrito / ONA). Share D!, Search, CVR, Cartera, Afiliaciones, Agencias con compra, Factor de compra,
// Compras x Agencia y Alta Frecuencia quedan en la tabla como filas pendientes (disponible:false) hasta tener su fuente.
const fs = require('fs');
const { preparar, semanaIso } = require('./html-world-onepager');
const DAILY_FOLDER_ID = '1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh';

/** JSON de la carpeta del Daily (semanal_html.json, recurrencia_b2b.json). SEMANAL_DIR = carpeta local con los dos, solo para validar. */
function cargarJson(fileStore, nombre) {
  try {
    const dir = process.env.SEMANAL_DIR;
    if (dir && fs.existsSync(`${dir}/${nombre}`)) return JSON.parse(fs.readFileSync(`${dir}/${nombre}`, 'utf8'));
    const f = fileStore && fileStore.findByName ? fileStore.findByName(DAILY_FOLDER_ID, nombre)[0] : null;
    return f ? JSON.parse(f.buf.toString('utf8')) : null;
  } catch { return null; }
}
const PAIS_REC = { brasil: 'Brasil', mexico: 'México', colombia: 'Colombia', argentina: 'Argentina', chile: 'Chile', peru: 'Perú', 'other countries': 'Otros', ecuador: 'Otros' };
const nrm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** semanal_html.json + recurrencia_b2b.json → { W: Map(lunes → comp), M: Map('AAAA-MM' → comp) } con comp = {ag, cart, afil, b2c, af}, filtrado por país. */
function armarExtras(ex, pais, org = null) {
  const out = { W: new Map(), M: new Map() };
  if (!ex) return out;
  const sj = ex.semanal;
  if (sj && sj.cols) {
    const ci = Object.fromEntries(sj.cols.map((c, i) => [c, i]));
    for (const [tipo, key] of [['W', 'semana'], ['M', 'mes']]) {
      for (const r of sj[key] || []) {
        if (pais && r[ci.pais] !== pais) continue;
        let a = out[tipo].get(r[0]); if (!a) out[tipo].set(r[0], (a = { ag: null, cart: null, afil: null, b2c: null, af: null, se: null, cb: null }));
        // Organic: el B2C (USD) va a TC Budget como el GB del HTML, así el Share D! compara lo mismo (período = lunes o mes; la semana usa el TC del mes en que empieza)
        const pk = nrm(r[ci.pais]), fb = org && pk !== 'otros' ? org.conv(pk, String(r[0]).slice(0, 7), 'act') : 1;
        for (const [k, c] of [['ag', 'agencias_compra'], ['cart', 'cartera'], ['afil', 'afiliaciones'], ['b2c', 'b2c_gb'], ['se', 'search'], ['cb', 'conv_booking']]) if (r[ci[c]] != null) a[k] = (a[k] || 0) + r[ci[c]] * (k === 'b2c' ? fb : 1);
      }
    }
  }
  const rj = ex.recurrencia;
  if (rj && rj.cols) {
    const ci = Object.fromEntries(rj.cols.map((c, i) => [c, i]));
    const cerrados = new Set(rj.rows.filter((r) => r[ci.es_cierre_mes] === 1 && r[ci.estado] === 'CIERRE').map((r) => String(r[ci.mes_comercial]).slice(0, 7)));
    const enCurso = new Map();   // mes en curso: último MTD (fecha_foto más reciente) por país, "al día de hoy"
    for (const r of rj.rows) {
      const p = PAIS_REC[nrm(r[ci.pais])]; if (!p || (pais && p !== pais)) continue;
      const put = (tipo, key, v) => { let a = out[tipo].get(key); if (!a) out[tipo].set(key, (a = { ag: null, cart: null, afil: null, b2c: null, af: null, se: null, cb: null })); a.af = (a.af || 0) + v; };
      put('W', String(r[ci.semana_desde]).slice(0, 10), r[ci.roll_frecuentes_vivas] || 0);
      if (r[ci.es_cierre_mes] === 1 && r[ci.estado] === 'CIERRE') put('M', String(r[ci.mes_comercial]).slice(0, 7), r[ci.mtd_frecuentes_vivas] || 0);
      else if (r[ci.estado] !== 'CIERRE') {
        const k = `${String(r[ci.mes_comercial]).slice(0, 7)}|${p}`, prev = enCurso.get(k);
        if (!prev || String(r[ci.fecha_foto]) > String(prev[ci.fecha_foto])) enCurso.set(k, r);
      }
    }
    for (const [k, r] of enCurso) {
      const ym = k.slice(0, 7);
      if (cerrados.has(ym)) continue;
      const a = out.M.get(ym) || { ag: null, cart: null, afil: null, b2c: null, af: null, se: null, cb: null };
      out.M.set(ym, a); a.af = (a.af || 0) + (r[ci.mtd_frecuentes_vivas] || 0);
    }
  }
  return out;
}


const DIA = 86400000;
const dnum = (iso) => Math.floor(Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) / DIA);
const diso = (n) => new Date(n * DIA).toISOString().slice(0, 10);
const lunes = (n) => n - ((new Date(n * DIA).getUTCDay() + 6) % 7);
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const PRODUCTO_MIX = { Hotels: 'hot', Flights: 'vue', 'Packages General': 'car' };   // el resto = ONA

// fmt: n entero, pct 1 decimal (valor ya en %), usd entero. dir: 'rel' variación relativa, 'pp' diferencia en puntos
const FILAS = [
  { k: 'gb', l: 'GB Total', fmt: 'usd', dir: 'rel' },
  { k: 'nr', l: 'Net Revenue', fmt: 'pct', dir: 'pp' },
  { k: 'fvm', l: 'FVM', fmt: 'pct', dir: 'pp' },
  { k: 'shareD', l: 'Share D!', fmt: 'pct', dir: 'pp' },
  { k: 'ord', l: 'Bookings', fmt: 'n', dir: 'rel' },
  { k: 'asp', l: 'ASP', fmt: 'usd', dir: 'rel' },
  { k: 'factor', l: 'Factor de compra', fmt: 'pct', dir: 'pp' },
  { k: 'comprasAg', l: 'Compras x Agencia', fmt: 'dec', dir: 'rel' },
  { k: 'cartera', l: 'Cartera', fmt: 'n', dir: 'rel' },
  { k: 'afil', l: 'Afiliaciones', fmt: 'n', dir: 'rel' },
  { k: 'agCompra', l: 'Agencias con compra', fmt: 'n', dir: 'rel' },
  { k: 'search', l: 'Search', fmt: 'cnt', dir: 'rel' },
  { k: 'cvr', l: 'CVR', fmt: 'pct', dir: 'pp' },
  { k: 'altaFrec', l: 'Alta Frecuencia', fmt: 'n', dir: 'rel' },
];
const MIX = [
  { k: 'hot', l: 'Hoteles %', gb: 'Hoteles GB' }, { k: 'vue', l: 'Vuelos %', gb: 'Vuelos GB' },
  { k: 'car', l: 'Carrito %', gb: 'Carrito GB' }, { k: 'ona', l: 'ONA %', gb: 'ONA GB' },
];

// Componentes de las filas que no salen del Daily, de un período (clave = lunes o 'AAAA-MM'); parcial = sin comparar conteos de agencias distintas
const compEx = (EX, tipo, keys) => {
  const as = keys.map((k) => EX[tipo].get(k)).filter(Boolean);
  if (as.length !== keys.length || !as.length) return null;
  const m = (k) => (as.every((a) => a[k] != null) ? as.reduce((t, a) => t + a[k], 0) / as.length : null);
  return { ag: m('ag'), cart: m('cart'), afil: m('afil'), b2c: m('b2c'), af: m('af'), se: m('se'), cb: m('cb') };
};
const conEx = (o, ex, parcial) => {
  if (!o) return null;
  const e = ex || {};
  const ag = parcial ? null : e.ag;
  Object.assign(o, {
    agCompra: ag != null ? ag : null, cartera: e.cart != null ? e.cart : null, afil: parcial ? null : (e.afil != null ? e.afil : null), altaFrec: e.af != null ? e.af : null, search: e.se != null ? e.se : null,
    cvr: e.cb != null && e.se > 0 ? (e.cb / e.se) * 100 : null,
    factor: ag != null && e.cart > 0 ? (ag / e.cart) * 100 : null, comprasAg: ag > 0 ? o.ord / ag : null,
    shareD: e.b2c != null && o.gb + e.b2c > 0 ? (o.gb / (o.gb + e.b2c)) * 100 : null,
  });
  return o;
};
const vacio = () => ({ ord: 0, gb: 0, nr: 0, fvm: 0, hot: 0, vue: 0, car: 0, ona: 0 });
function suma(a, b) { for (const k of Object.keys(a)) a[k] += b[k]; return a; }
function derivar(t) {
  if (!t) return null;
  const o = { gb: t.gb, ord: t.ord, asp: t.ord > 0 ? t.gb / t.ord : null,
    nr: t.gb > 0 ? (t.nr / t.gb) * 100 : null, fvm: t.gb > 0 ? (t.fvm / t.gb) * 100 : null };
  for (const m of MIX) { o[m.k] = t.gb > 0 ? (t[m.k] / t.gb) * 100 : null; o[`${m.k}GB`] = t[m.k]; }
  return o;
}
// variación: 'rel' = x/y-1 (en %), 'pp' = x-y (puntos)
const variar = (x, y, dir) => (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y) ? null
  : dir === 'pp' ? x - y : y > 0 ? (x / y - 1) * 100 : null);

/**
 * @param {object} dailyJson daily_b2b_data.json o preparar()
 * @param {{base?:'gd'|'ri', pais?:string, modo?:'semanal'|'mensual', periodos?:number}} f
 */
function semanal(dailyJson, f = {}, extra = null) {
  const P = dailyJson && dailyJson.__prep ? dailyJson : preparar(dailyJson);
  const base = f.base === 'ri' ? 'ri' : 'gd';
  const R = P[base];
  if (!R || !R.rows.length) return { disponible: false, motivo: `daily_b2b_data.json sin filas HTML en b2b_${base}` };
  const pais = f.pais && f.pais !== 'Total' ? f.pais : null;
  const mensual = f.modo === 'mensual';
  // Organic (default): GB / NR / FVM (y el B2C del Share D!) a TC Budget FY27 por país y mes; bookings no se convierten. f.org = crearOrganic(fx)
  const org = f.organic !== false && f.org ? f.org : null;
  const EX = armarExtras(extra, pais, org);
  const fac = (r, esc) => (org ? org.conv(r[8] || nrm(r[1]), diso(r[0]).slice(0, 7), esc) : 1);
  const tipoEx = mensual ? 'M' : 'W';
  // Solo períodos CERRADOS: la última semana completa (lun-dom) o el último mes completo con data
  let hastaN = Math.min(P.meta.hasta ? dnum(P.meta.hasta) : R.hasta, R.hasta);
  const hastaReal = hastaN;
  if (!mensual) { if (hastaN - lunes(hastaN) < 6) hastaN = lunes(hastaN) - 1; }
  else { const h0 = new Date(hastaN * DIA); const finMes = Math.floor(Date.UTC(h0.getUTCFullYear(), h0.getUTCMonth() + 1, 0) / DIA); if (hastaN < finMes) hastaN = Math.floor(Date.UTC(h0.getUTCFullYear(), h0.getUTCMonth(), 0) / DIA); }

  const dias = new Map();
  for (const r of R.rows) {
    if (r[0] > hastaReal || (pais && r[1] !== pais)) continue;
    let a = dias.get(r[0]); if (!a) dias.set(r[0], (a = vacio()));
    const k = fac(r, 'act');
    a.ord += r[4]; a.gb += r[5] * k; a.nr += r[6] * k; a.fvm += r[7] * k;
    a[PRODUCTO_MIX[r[2]] || 'ona'] += r[5] * k;
  }
  const rango = (d0, d1) => { let t = null; for (let d = d0; d <= d1; d++) { const a = dias.get(d); if (a) t = suma(t || vacio(), a); } return t; };
  const primero = R.desde;
  const lyMismo = (d) => d - 364;

  let cols = [];
  if (!mensual) {
    const n = Math.min(26, Math.max(4, parseInt(f.periodos, 10) || 8));
    const lunUlt = lunes(hastaN), parcial = hastaN - lunUlt < 6;
    // Semana en curso parcial: se muestra solo si ya tiene >= 1 día; las variaciones comparan mismos días
    for (let i = n - 1; i >= 0; i--) {
      const l = lunUlt - 7 * i, fin = Math.min(l + 6, hastaN);
      cols.push({ d0: l, d1: fin, label: semanaIso(l).slice(6), sub: `${diso(l).slice(8)}/${diso(l).slice(5, 7)}`, parcial: fin < l + 6 && parcial });
    }
    for (const c of cols) {
      c.tot = rango(c.d0, c.d1);
      const largo = c.d1 - c.d0;
      const prev = (k) => (c.d0 - 7 * k >= primero ? rango(c.d0 - 7 * k, c.d0 - 7 * k + largo) : null);
      c.cmp = { lw: derivar(prev(1)), l4w: (() => { const ts = [1, 2, 3, 4].map(prev); if (ts.some((t) => !t)) return null; const t = vacio(); ts.forEach((x) => suma(t, x)); for (const k of Object.keys(t)) t[k] /= 4; return derivar(t); })() };
    }
  } else {
    const n = Math.min(13, Math.max(4, parseInt(f.periodos, 10) || 7));
    const h = new Date(hastaN * DIA); let y = h.getUTCFullYear(), m = h.getUTCMonth();
    for (let i = n - 1; i >= 0; i--) {
      const mm = m - i, yy = y + Math.floor(mm / 12), mi = ((mm % 12) + 12) % 12;
      const d0 = Math.floor(Date.UTC(yy, mi, 1) / DIA), fullEnd = Math.floor(Date.UTC(yy, mi + 1, 0) / DIA);
      const d1 = Math.min(fullEnd, hastaN);
      cols.push({ y: yy, m: mi, d0, d1, label: `${MESES[mi]}${String(yy).slice(2) !== String(y).slice(2) ? '-' + String(yy).slice(2) : ''}`, sub: '', parcial: d1 < fullEnd });
    }
    // Mes en curso (ej. Dic): actuals al último día con data + los días que faltan con la distribución diaria del Run Rate
    const finReal = (() => { const h0 = new Date(hastaReal * DIA); return Math.floor(Date.UTC(h0.getUTCFullYear(), h0.getUTCMonth() + 1, 0) / DIA); })();
    const RRB = P.rr && P.rr[base];
    if (hastaReal < finReal && RRB && hastaReal > hastaN) {
      const h0 = new Date(hastaReal * DIA), yy = h0.getUTCFullYear(), mi = h0.getUTCMonth();
      const d0 = Math.floor(Date.UTC(yy, mi, 1) / DIA);
      let falta = null;
      for (const r of RRB.rows) {
        if (r[0] <= hastaReal || r[0] > finReal || (pais && r[1] !== pais)) continue;
        const a = falta || (falta = vacio()), k = fac(r, 'rr'); a.ord += r[4]; a.gb += r[5] * k; a.nr += r[6] * k; a.fvm += r[7] * k; a[PRODUCTO_MIX[r[2]] || 'ona'] += r[5] * k;
      }
      if (falta) {
        const act = rango(d0, hastaReal);
        cols.push({ y: yy, m: mi, d0, d1: finReal, label: MESES[mi], sub: 'Act+RR', parcial: false, proy: true, act, tot: suma(suma(vacio(), act || vacio()), falta) });
      }
    }
    const mesTot = (yy, mi, diasMax) => {
      const d0 = Math.floor(Date.UTC(yy, mi, 1) / DIA); if (d0 < primero) return null;
      const fullEnd = Math.floor(Date.UTC(yy, mi + 1, 0) / DIA);
      return rango(d0, diasMax == null ? Math.min(fullEnd, hastaN) : Math.min(fullEnd, d0 + diasMax - 1));
    };
    for (const c of cols) {
      if (!c.proy) c.tot = rango(c.d0, c.d1);
      const nd = c.d1 - c.d0 + 1;
      const lm = c.m === 0 ? [c.y - 1, 11] : [c.y, c.m - 1];
      const lyD0 = Math.floor(Date.UTC(c.y - 1, c.m, 1) / DIA);
      c.cmp = { lm: derivar(mesTot(lm[0], lm[1], c.parcial ? nd : null)),
        l4m: (() => { const ts = [1, 2, 3, 4].map((k) => { const mm = c.m - k; return mesTot(c.y + Math.floor(mm / 12), ((mm % 12) + 12) % 12, c.parcial ? nd : null); }); if (ts.some((t) => !t)) return null; const t = vacio(); ts.forEach((x) => suma(t, x)); for (const k of Object.keys(t)) t[k] /= 4; return derivar(t); })(),
        ly: lyD0 >= primero ? derivar(rango(lyD0, lyD0 + nd - 1)) : null };
    }
  }

  // Filas que no salen del Daily (agencias con compra, cartera, afiliaciones, B2C → Share D!, alta frecuencia): se suman a cada período y a sus comparables
  const ymK = (y, m) => { const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12; return `${yy}-${String(mm + 1).padStart(2, '0')}`; };
  for (const c of cols) {
    if (!mensual) {
      c.cur = conEx(derivar(c.tot), compEx(EX, 'W', [diso(c.d0)]), false);
      c.cmp.lw = conEx(c.cmp.lw, compEx(EX, 'W', [diso(c.d0 - 7)]), false);
      c.cmp.l4w = conEx(c.cmp.l4w, compEx(EX, 'W', [1, 2, 3, 4].map((k) => diso(c.d0 - 7 * k))), false);
    } else {
      c.cur = conEx(derivar(c.tot), compEx(EX, 'M', [ymK(c.y, c.m)]), false);
      // Filas sin RR (conteos de agencias, search, CVR, cartera, alta frecuencia): datos al día de hoy; los ratios que cruzan GB/bookings usan el actual a la fecha
      if (c.proy && c.cur && c.act) {
        const e = compEx(EX, 'M', [ymK(c.y, c.m)]) || {};
        c.cur.comprasAg = c.cur.agCompra > 0 ? c.act.ord / c.cur.agCompra : null;
        c.cur.shareD = e.b2c != null && c.act.gb + e.b2c > 0 ? (c.act.gb / (c.act.gb + e.b2c)) * 100 : null;
        c.cur.cvr = e.cb != null && e.se > 0 ? (e.cb / e.se) * 100 : null;
      }
      c.cmp.lm = conEx(c.cmp.lm, compEx(EX, 'M', [ymK(c.y, c.m - 1)]), false);
      c.cmp.l4m = conEx(c.cmp.l4m, compEx(EX, 'M', [1, 2, 3, 4].map((k) => ymK(c.y, c.m - k))), false);
      c.cmp.ly = conEx(c.cmp.ly, compEx(EX, 'M', [ymK(c.y - 1, c.m)]), false);
    }
  }
  const cmpKeys = mensual ? ['lm', 'l4m', 'ly'] : ['lw', 'l4w'];
  const cmpLabels = mensual ? { lm: 'Var vs LM', l4m: 'Var vs L4M', ly: 'Var vs LY' } : { lw: 'Var vs LW', l4w: 'Var vs L4W' };
  const ult = cols[cols.length - 1];
  const mk = (def, gbKey) => {
    const key = gbKey || def.k;
    const vals = cols.map((c) => { const d = c.cur; return d && d[key] != null && Number.isFinite(d[key]) ? d[key] : null; });
    const vs = {};
    for (const ck of cmpKeys) { const cur = ult.cur, p = ult.cmp[ck]; vs[ck] = cur && p ? variar(cur[key], p[key], def.dir) : null; }
    return { k: def.k, l: def.l, fmt: def.fmt, dir: def.dir, vals, vs, disponible: !def.pendiente, pendiente: def.pendiente || null };
  };
  const filas = FILAS.map((d) => (d.pendiente ? { k: d.k, l: d.l, fmt: d.fmt, dir: d.dir, vals: cols.map(() => null), vs: {}, disponible: false, pendiente: d.pendiente } : mk(d)));
  const mix = [];
  for (const m of MIX) {
    mix.push(mk({ k: m.k, l: m.l, fmt: 'pct', dir: 'pp' }));
    mix.push({ ...mk({ k: `${m.k}GB`, l: m.gb, fmt: 'usd', dir: 'rel' }), sub: true });
  }

  return {
    disponible: true, modo: mensual ? 'mensual' : 'semanal', base, pais: pais || 'Total', hasta: diso(hastaN), generado: P.meta.generado,
    cols: cols.map((c) => ({ label: c.label, sub: c.sub, desde: diso(c.d0), hasta: diso(c.d1), parcial: c.parcial, proy: !!c.proy })),
    organic: org ? { on: true, base: 'TC Budget FY27', sinTc: [...org.sinTc].sort(), faltanTc: [...org.faltan].sort().slice(0, 30) } : { on: false, motivo: f.organic === false ? 'desactivado' : 'sin tipos de cambio' },
    cmpKeys, cmpLabels, filas, mix, highlights: highlights(filas, mix, ult, mensual),
    nota: 'Canal HTML (Agencias afiliadas), data de gestión del Daily; ' + (org ? 'ORGANIC: USD a TC Budget FY27 por país y mes (bookings sin convertir; LY al TC Budget del mismo mes)' : 'USD NOMINALES (sin convertir a TC Budget)') + '. Net Revenue y FVM = % sobre GB; ASP = GB / bookings. Variaciones de % en puntos porcentuales; el resto relativas. Solo períodos cerrados (semana lun-dom / mes calendario); en mensual, el mes en curso va como Act+RR: actuals al último día con data + los días que faltan con la distribución diaria del Run Rate (GB, bookings, NR, FVM y mix; las filas sin Run Rate muestran los datos al día de hoy). Agencias con compra = distintas con orden no cancelada; Factor de compra = agencias con compra / cartera activa; Share D! = GB HTML / (GB HTML + GB B2C); Search = búsquedas del portal HTML (b2b_fact_html_conversion, canales hoteldo-html-*); CVR = bookings / búsquedas de esa misma tabla; Alta Frecuencia = agencias que compraron en ≥ 3 de las últimas 4 semanas (desde oct-26).',
  };
}

// Highlights automáticos sobre las variaciones del último período (semanal: vs LW y L4W; mensual: vs LM)
function highlights(filas, mix, ult, mensual) {
  const por = {}; for (const f of [...filas, ...mix]) por[f.k] = f;
  const k1 = mensual ? 'lm' : 'lw', k2 = mensual ? 'l4m' : 'l4w', t1 = mensual ? 'vs LM' : 'vs LW', t2 = mensual ? 'L4M' : 'L4W';
  const out = [];
  const txt = (f, v) => (f.dir === 'pp' ? `${v >= 0 ? '+' : ''}${v.toFixed(1)} pp` : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`);
  const add = (f, nombre) => {
    if (!f || !f.disponible) return;
    const v1 = f.vs[k1], v2 = f.vs[k2];
    if (v1 == null) return;
    const verbo = v1 >= 0 ? 'sube' : 'cae';
    out.push({ metrica: nombre || f.l, v1: txt(f, v1), t1, v2: v2 != null ? txt(f, v2) : null, t2, signo: v1 >= 0 ? 'pos' : 'neg', magnitud: f.dir === 'pp' ? Math.abs(v1) * 10 : Math.abs(v1), verbo });
  };
  for (const k of ['gb', 'nr', 'fvm', 'ord', 'asp']) add(por[k], k === 'ord' ? 'Bookings' : null);
  for (const m of MIX) add(por[m.k], m.l.replace(' %', ' (mix)'));
  return out.sort((a, b) => b.magnitud - a.magnitud).slice(0, 4);
}

module.exports = { semanal, cargarJson };
