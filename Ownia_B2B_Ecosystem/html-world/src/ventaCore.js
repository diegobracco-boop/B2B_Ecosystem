// Motor de la pestaña "Venta" (puerto de b2b-api/js/mtd.js + venta.js del tablero de API, sin DOM).
// Entrada: las tablas del contrato b2b-api/data/CONTRACT.md filtradas a HTML: daily, venta_mtd, venta_mensual
// (+ opcionales daily_agencia, venta_semanal_agencia, ajustes). Salida: modelos de vista (tarjetas, gráfico, tablas)
// para el estado de filtros S. Sin dependencias de React.

const COMP = { budget: 'Budget', runrate: 'Run Rate', forecast: 'Forecast' };
const SEP = '\u0001';
const MS = ['gb', 'nr', 'fvm'];
const TOP_N = 8;
const WK_N = 19;               // semanas del gráfico semanal
const PD_MAX = 2, PW_MAX = 6;  // meses máximos para ver días / semanas en un período
const NO_PROV = 'Sin proveedor';
const NO_KAM = '__sin', NO_CON = '__sin', NO_DIR = '__sin';
const AJ_ALIAS = { ops: 'brasil', rg: 'brasil', 'ops + rg': 'brasil', 'ops+rg': 'brasil' };

// ---------- fechas ISO (sin zona horaria) ----------
const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const pad = (n) => (n < 10 ? '0' : '') + n;
export const DT = {
  dmy: (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '—'),
  dm: (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—'),
  monthLong: (s) => MES[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4),
  mon3: (m) => MES3[m - 1],
  dow: (s) => DOW[new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)).getDay()],
  lastYear: (s) => { const y = +s.slice(0, 4) - 1; let md = s.slice(5); if (md === '02-29') md = '02-28'; return y + '-' + md; },
  daysInMonth: (s) => new Date(+s.slice(0, 4), +s.slice(5, 7), 0).getDate(),
  pad,
};
const isoDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseD = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const mondayOf = (s) => { const d = parseD(s); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return isoDate(d); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return isoDate(d); };
const nextYear = (s) => {
  const y = +s.slice(0, 4) + 1; let md = s.slice(5);
  if (md === '02-29' && new Date(y, 1, 29).getMonth() !== 1) md = '02-28';
  return y + '-' + md;
};
const addMonths = (ym, n) => { const t = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1) + n; return Math.floor(t / 12) + '-' + pad(t % 12 + 1); };
export const mLabel = (ym) => DT.mon3(+ym.slice(5, 7)) + ' ' + ym.slice(0, 4);
const norm = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const clean = (s) => {
  if (s === null || s === undefined) return null;
  const t = String(s).trim();
  if (!t || /^(#n\/a|n\/a|tbd|null|none|-|—|\?\?)$/i.test(t)) return null;
  return t;
};
const tableIx = (T) => { const o = {}; T.cols.forEach((c, i) => { o[c] = i; }); return o; };
const zm = () => ({ gb: 0, nr: 0, fvm: 0, gbY: 0, nrY: 0, fvmY: 0 });
const yv = (o, m) => { const y = o[m + 'Y']; return y === undefined ? o[m] : y; };
const addM = (o, r) => {
  o.gb += r.gb; o.nr += r.nr; o.fvm += r.fvm;
  o.gbY += r.gbY !== undefined ? r.gbY : r.gb; o.nrY += r.nrY !== undefined ? r.nrY : r.nr; o.fvmY += r.fvmY !== undefined ? r.fvmY : r.fvm;
};
// Carrito = producto 'Packages General' (buy_type Carrito). carrito: 'excl' lo saca de todo el recorte; sus componentes solo se abren en Comisiones y Producto.
export const CARRITO_PROD = 'Packages General';
export const okProd = (S, prod) => (S.prod !== 'all' ? prod === S.prod : S.carrito !== 'excl' || prod !== CARRITO_PROD);

export const yoyVal = (cy, ly) => (!ly ? null : (cy - ly) / Math.abs(ly));
export { COMP, MS, TOP_N, SEP, NO_KAM, NO_CON, NO_DIR, NO_PROV, WK_N, yv };

export const DEFAULT_STATE = {
  vista: 'gd', comp: 'budget', mDesde: '', mHasta: '', paises: null, dpais: 'all', prod: 'all', carrito: 'incl', vdest: 'all',
  ags: [], kam: 'all', dir: 'all', con: 'all', vprovs: [], org: 'yes', coi: 'excl',
  metric: 'gb', gran: 'd', line: 'ly', apertura: 'prod', agrp: 'ag', vshare: 'ly',
};

export function createEngine(raw) {
  const daily = raw.daily, ventaMtd = raw.venta_mtd, mens = raw.venta_mensual || null, agD = raw.daily_agencia || null;
  const AJ = raw.ajustes || null;
  const WK = raw.venta_semanal_agencia || null;
  const meta = daily.meta;
  const cache = {};
  const fxMiss = {};
  let S = DEFAULT_STATE;

  // ---------------- venta_mtd: maestro y opciones ----------------
  const ag = ventaMtd.agencias || {};
  const V = { rows: [], agOpts: [], kams: [], cons: [], dirs: [], kamCache: {}, conCache: {}, dirCache: {}, kamDir: null };
  {
    const ix = tableIx(ventaMtd.ventas), rows = ventaMtd.ventas.rows, out = new Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      out[i] = { v: r[ix.vista], p: r[ix.periodo], pais: r[ix.pais], pid: r[ix.partner_id], prod: r[ix.producto],
        prov: 'proveedor' in ix ? r[ix.proveedor] : null, dreg: 'destino_reg' in ix ? r[ix.destino_reg] : null,
        orders: r[ix.orders] || 0, gb: r[ix.gb] || 0, nr: r[ix.nr] || 0, fvm: r[ix.fvm] || 0 };
    }
    V.rows = out;
  }
  const agInfo = (pid) => {
    const a = ag[pid] || {};
    const nombre = clean(a.nombre) || pid;
    return { pid, nombre, hasName: nombre !== pid, grupo: clean(a.grupo), grupoCodigo: clean(a.grupo_codigo) || pid,
      grupoNombre: clean(a.grupo_nombre) || clean(a.grupo) || nombre, tier: clean(a.tier), franchise: clean(a.franchise),
      pais: clean(a.pais_agencia), region: clean(a.region), kam: clean(a.kam), director: clean(a.director), conector: clean(a.conector) };
  };
  const kamOf = (pid) => clean((ag[pid] || {}).kam) || NO_KAM;
  const conOf = (pid) => clean((ag[pid] || {}).conector) || NO_CON;
  const dirOf = (pid) => clean((ag[pid] || {}).director) || NO_DIR;
  V.hasCon = Object.keys(ag).some((p) => 'conector' in ag[p]);
  V.hasDir = Object.keys(ag).some((p) => 'director' in ag[p]);
  const ordered = (tc, none) => Object.keys(tc).filter((k) => k !== none).sort((a, b) => a.localeCompare(b, 'es')).concat(tc[none] ? [none] : []).map((k) => ({ k, n: tc[k] }));
  const buildOpts = () => {
    const ta = {};
    V.rows.forEach((r) => { ta[r.pid] = (ta[r.pid] || 0) + (r.v === 'gd' && r.p === 'cy' ? r.gb : 0); });
    V.agOpts = Object.keys(ta).sort((a, b) => ta[b] - ta[a]).map((pid) => {
      const i = agInfo(pid);
      return { pid, nombre: i.nombre, sub: [i.conector, i.grupo, i.kam].filter(Boolean).join(' · ') };
    });
    const tk = {}, tc = {}, td = {};
    Object.keys(ta).forEach((pid) => { const k = kamOf(pid), c = conOf(pid), d = dirOf(pid); tk[k] = (tk[k] || 0) + 1; tc[c] = (tc[c] || 0) + 1; td[d] = (td[d] || 0) + 1; });
    V.kams = ordered(tk, NO_KAM); V.cons = ordered(tc, NO_CON); V.dirs = ordered(td, NO_DIR);
  };
  buildOpts();

  // ---------------- daily: productos, países, proveedores ----------------
  const D = { hasProv: false, hasDest: false, prods: [], paises: [], provOpts: [] };
  {
    const tp = {}, ps = {}, tv = {}, vp = {};
    const ix0 = tableIx(daily.actuals.gd.cy);
    D.hasProv = 'proveedor' in ix0; D.hasDest = 'destino_reg' in ix0;
    ['gd', 'ri'].forEach((v) => ['cy', 'ly'].forEach((p) => {
      const T = daily.actuals[v][p], ix = tableIx(T);
      T.rows.forEach((r) => {
        const pr = r[ix.producto], g = v === 'gd' && p === 'cy' ? r[ix.gb] || 0 : 0;
        tp[pr] = (tp[pr] || 0) + g; ps[r[ix.pais]] = 1;
        if (D.hasProv) { const pv = r[ix.proveedor]; tv[pv] = (tv[pv] || 0) + g; (vp[pv] || (vp[pv] = {}))[pr] = 1; }
      });
    }));
    D.prods = Object.keys(tp).sort((a, b) => tp[b] - tp[a]);
    D.paises = Object.keys(ps).sort();
    D.provOpts = Object.keys(tv).sort((a, b) => tv[b] - tv[a]).map((pv) => ({ id: pv, nombre: pv,
      sub: pv === NO_PROV ? 'Vuelos y otros productos sin proveedor' : D.prods.filter((pr) => vp[pv][pr]).join(' · ') }));
  }

  // ---------------- conversión de tablas a filas ----------------
  const conv = (T) => {
    const ix = tableIx(T), out = new Array(T.rows.length), hasPid = 'partner_id' in ix, hasPv = 'proveedor' in ix, hasDr = 'destino_reg' in ix;
    for (let i = 0; i < out.length; i++) {
      const r = T.rows[i], p = r[ix.pais];
      out[i] = { f: r[ix.fecha], pais: p, p0: p, prod: r[ix.producto], pid: hasPid ? r[ix.partner_id] : null, prov: hasPv ? r[ix.proveedor] : null,
        dreg: hasDr ? r[ix.destino_reg] : null, orders: r[ix.orders] || 0, gb: r[ix.gb] || 0, nr: r[ix.nr] || 0, fvm: r[ix.fvm] || 0 };
    }
    return out;
  };
  const rows = (key, T) => cache[key] || (cache[key] = conv(T));
  const ventaRows = (v, p) => {
    const key = 'vt' + v + p;
    if (!cache[key]) cache[key] = V.rows.filter((r) => r.v === v && r.p === p).map((r) => ({ f: null, pais: r.pais, p0: r.pais, prod: r.prod, pid: r.pid,
      prov: r.prov, dreg: r.dreg, orders: r.orders, gb: r.gb, nr: r.nr, fvm: r.fvm }));
    return cache[key];
  };
  const monthRows = (v) => {
    const key = 'mm' + v;
    if (!cache[key]) {
      const T = mens.ventas[v], ix = tableIx(T), dic = mens.dic, out = new Array(T.rows.length);
      for (let i = 0; i < out.length; i++) {
        const r = T.rows[i], p = dic.pais[r[ix.pais]];
        out[i] = { f: r[ix.mes], pais: p, p0: p, prod: dic.producto[r[ix.producto]], pid: dic.partner_id[r[ix.partner_id]],
          prov: dic.proveedor ? dic.proveedor[r[ix.proveedor]] : null, dreg: dic.destino_reg ? dic.destino_reg[r[ix.destino_reg]] : null,
          orders: r[ix.orders] || 0, gb: r[ix.gb] || 0, nr: r[ix.nr] || 0, fvm: r[ix.fvm] || 0 };
      }
      cache[key] = out;
    }
    return cache[key];
  };
  const weekRows = (v, p) => {
    const key = 'wk' + v + p;
    if (!cache[key]) {
      const T = WK.actuals[v][p], ix = tableIx(T), dic = WK.dic, out = new Array(T.rows.length);
      for (let i = 0; i < out.length; i++) {
        const r = T.rows[i], ps = dic.pais[r[ix.pais]];
        out[i] = { f: r[ix.semana], pais: ps, p0: ps, prod: dic.producto[r[ix.producto]], pid: dic.partner_id[r[ix.partner_id]],
          prov: dic.proveedor[r[ix.proveedor]], dreg: dic.destino_reg ? dic.destino_reg[r[ix.destino_reg]] : null,
          orders: r[ix.orders] || 0, gb: r[ix.gb] || 0, nr: r[ix.nr] || 0, fvm: r[ix.fvm] || 0 };
      }
      cache[key] = out;
    }
    return cache[key];
  };

  // historia mensual: suma al maestro las agencias que no vendieron en el mes en curso (para filtrarlas en períodos anteriores)
  let histAdded = false;
  const addHist = () => {
    if (!mens || histAdded) return;
    histAdded = true;
    const gb = {};
    monthRows('gd').forEach((r) => { gb[r.pid] = (gb[r.pid] || 0) + r.gb; });
    const known = {};
    V.agOpts.forEach((o) => { known[o.pid] = 1; });
    Object.keys(mens.agencias || {}).forEach((pid) => { if (!ag[pid]) ag[pid] = mens.agencias[pid]; });
    Object.keys(gb).filter((pid) => !known[pid]).sort((a, b) => gb[b] - gb[a]).forEach((pid) => {
      const i = agInfo(pid);
      V.agOpts.push({ pid, nombre: i.nombre, sub: [i.grupo, i.kam, i.conector, 'sin venta este mes'].filter(Boolean).join(' · ') });
    });
    V.kamCache = {}; V.conCache = {}; V.dirCache = {}; V.kamDir = null;
    V.hasCon = Object.keys(ag).some((p) => 'conector' in ag[p]);
    V.hasDir = Object.keys(ag).some((p) => 'director' in ag[p]);
  };
  addHist();

  // ---------------- filtros de agencia: KAM / director / conector / selección ----------------
  const kamSet = () => {
    if (S.kam === 'all') return null;
    if (!V.kamCache[S.kam]) { const o = {}; Object.keys(ag).forEach((p) => { if (kamOf(p) === S.kam) o[p] = 1; }); V.kamCache[S.kam] = o; }
    return V.kamCache[S.kam];
  };
  const conSet = () => {
    if (S.con === 'all' || !V.hasCon) return null;
    if (!V.conCache[S.con]) { const o = {}; Object.keys(ag).forEach((p) => { if (conOf(p) === S.con) o[p] = 1; }); V.conCache[S.con] = o; }
    return V.conCache[S.con];
  };
  const dirSet = () => {
    if (S.dir === 'all' || !V.hasDir) return null;
    if (!V.dirCache[S.dir]) { const o = {}; Object.keys(ag).forEach((p) => { if (dirOf(p) === S.dir) o[p] = 1; }); V.dirCache[S.dir] = o; }
    return V.dirCache[S.dir];
  };
  const agSet = () => {
    if (!S.ags.length) return null;
    const o = {}; S.ags.forEach((p) => { o[p] = 1; }); return o;
  };
  const filterSet = () => {
    const sets = [dirSet(), kamSet(), conSet(), agSet()].filter(Boolean);
    if (sets.length < 2) return sets[0] || null;
    const o = {};
    Object.keys(sets[0]).forEach((p) => { if (sets.every((s) => s[p])) o[p] = 1; });
    return o;
  };
  const agPass = (pid) => (!dirSet() || dirOf(pid) === S.dir) && (S.kam === 'all' || kamOf(pid) === S.kam) && (S.con === 'all' || conOf(pid) === S.con);
  const kamOfDir = (k, d) => Object.keys(ag).some((p) => kamOf(p) === k && dirOf(p) === d);
  const provSet = () => {
    const s = S.vprovs;
    if (!D.hasProv || !s || !s.length) return null;
    const o = {}; s.forEach((p) => { o[p] = 1; }); return o;
  };
  const paisSet = () => { // países permitidos (null = todos)
    if (S.paises && S.paises.length) { const o = {}; S.paises.forEach((p) => { o[p] = 1; }); return o; }
    return null;
  };

  // reductor de filtros: descarta las agencias elegidas que ya no pasan el KAM / director / conector nuevo
  function patchState(cur, patch) {
    const next = Object.assign({}, cur, patch);
    if ('kam' in patch && patch.kam !== 'all' && next.ags.length) next.ags = next.ags.filter((p) => kamOf(p) === patch.kam);
    if ('con' in patch && patch.con !== 'all' && next.ags.length) next.ags = next.ags.filter((p) => conOf(p) === patch.con);
    if ('dir' in patch && patch.dir !== 'all') {
      if (next.ags.length) next.ags = next.ags.filter((p) => dirOf(p) === patch.dir);
      if (next.kam !== 'all' && !kamOfDir(next.kam, patch.dir)) next.kam = 'all';
    }
    return next;
  }

  // ---------------- ajustes: Organic y COI Brasil ----------------
  const orgOn = () => !!(AJ && AJ.fx && S.org === 'yes' && (S.comp === 'budget' || S.comp === 'forecast'));
  const coiOn = () => !!(AJ && AJ.coi && S.coi === 'excl');
  const adjKey = () => (orgOn() ? 'o' : '-') + (coiOn() ? 'c' : '-') + S.comp;
  const fxFactor = (target, src) => {
    const fx = AJ.fx, act = fx[src || 'actuals'], tgt = target === 'ly' ? null : fx[target], memo = {};
    if (!AJ.fxPaises) { AJ.fxPaises = {}; Object.keys(fx.actuals).forEach((k) => { AJ.fxPaises[k.split('§')[0]] = 1; }); }
    return (pais, ym) => {
      const mk = pais + '|' + ym;
      if (mk in memo) return memo[mk];
      let p = norm(pais), f = 1;
      p = AJ_ALIAS[p] || p;
      if (AJ.fxPaises[p] && ym && ym.length === 7) {
        const a = act[p + '§' + ym], t = tgt ? tgt[p + '§' + ym] : act[p + '§' + addMonths(ym, -12)];
        if (a && t) f = a / t; else fxMiss[p + ' ' + ym] = 1;
      }
      memo[mk] = f; return f;
    };
  };
  const orgRows = (list, monthOf) => {
    const fT = fxFactor('budget'), fY = fxFactor('ly');
    return list.map((r) => {
      const ym = monthOf(r), a = fT(r.p0 || r.pais, ym), y = fY(r.p0 || r.pais, ym), c = Object.assign({}, r);
      c.gb = r.gb * a; c.nr = r.nr * a; c.fvm = r.fvm * a;
      c.gbY = r.gb * y; c.nrY = r.nr * y; c.fvmY = r.fvm * y;
      return c;
    });
  };
  const goalOrgRows = (list) => {
    const fG = fxFactor('budget', 'forecast');
    return list.map((r) => {
      const g = fG(r.p0 || r.pais, r.f.slice(0, 7));
      if (g === 1) return r;
      const c = Object.assign({}, r);
      c.gb = r.gb * g; c.nr = r.nr * g; c.fvm = r.fvm * g;
      return c;
    });
  };
  const coiRows = (T, dic, fkey) => {
    const ix = tableIx(T), out = new Array(T.rows.length);
    for (let i = 0; i < out.length; i++) {
      const r = T.rows[i];
      out[i] = { f: r[ix[fkey]], pais: 'Brasil', p0: 'Brasil', prod: dic ? dic.producto[r[ix.producto]] : r[ix.producto], pid: dic ? dic.partner_id[r[ix.partner_id]] : null,
        prov: dic ? dic.proveedor[r[ix.proveedor]] : null, dreg: dic ? dic.destino_reg[r[ix.destino_reg]] : null, orders: 0, gb: 0, nr: 0, fvm: -r[ix.coi] };
    }
    return out;
  };
  const coiDay = (v, p) => { const k = 'coid' + v + p; return cache[k] || (cache[k] = coiRows(AJ.coi.dia.actuals[v][p], AJ.coi.dia.dic, 'fecha')); };
  const coiMon = (v) => { const k = 'coim' + v; return cache[k] || (cache[k] = coiRows(AJ.coi.mes.ventas[v], AJ.coi.mes.dic, 'mes')); };
  const adjDaily = (list, key, v, p, lo, hi) => {
    const k = key + adjKey();
    if (!cache[k]) {
      let out = list;
      if (coiOn()) out = out.concat(coiDay(v, p).filter((r) => (!lo || r.f >= lo) && (!hi || r.f <= hi)));
      if (p === 'cy' && orgOn()) out = orgRows(out, (r) => r.f.slice(0, 7));
      cache[k] = out;
    }
    return cache[k];
  };
  const curMonth = () => meta.corte.slice(0, 7);
  const adjMtd = (list, key, v, p) => {
    const k = key + adjKey();
    if (!cache[k]) {
      let out = list;
      if (coiOn()) {
        let from = meta.corte.slice(0, 8) + '01', to = meta.corte;
        if (p === 'ly') { from = DT.lastYear(from); to = DT.lastYear(to); }
        out = out.concat(coiDay(v, p).filter((r) => r.f >= from && r.f <= to).map((r) => Object.assign({}, r, { f: null })));
      }
      if (p === 'cy' && orgOn()) { const ym = curMonth(); out = orgRows(out, () => ym); }
      cache[k] = out;
    }
    return cache[k];
  };
  const monthRowsAdj = (v, ly) => {
    const k = 'mma' + v + (ly ? 'ly' : 'cy') + adjKey();
    if (!cache[k]) {
      let out = monthRows(v);
      if (coiOn()) out = out.concat(coiMon(v));
      if (!ly && orgOn()) out = orgRows(out, (r) => r.f);
      cache[k] = out;
    }
    return cache[k];
  };
  const weekRowsAdj = (v, p) => {
    const k = 'wka' + v + p + adjKey();
    if (!cache[k]) {
      let out = weekRows(v, p);
      const ini = meta.corte.slice(0, 4) + '-01-01', corte = meta.corte;
      if (coiOn()) {
        out = out.concat(coiDay(v, p).map((r) => {
          const d = p === 'ly' ? nextYear(r.f) : r.f;
          if (d < ini || d > corte) return null;
          const m = mondayOf(d);
          return Object.assign({}, r, { f: m < ini ? ini : m });
        }).filter(Boolean));
      }
      if (p === 'cy' && orgOn()) out = orgRows(out, (r) => r.f.slice(0, 7));
      cache[k] = out;
    }
    return cache[k];
  };
  const adjGoal = (list, v) => {
    const k = 'gadj' + S.comp + v + adjKey();
    if (!cache[k]) {
      let out = list;
      const T = coiOn() && AJ.coi_metas && AJ.coi_metas[S.comp] ? AJ.coi_metas[S.comp][v] : null;
      if (T && T.rows && T.rows.length) out = out.concat(coiRows(T, null, 'fecha'));
      if (orgOn() && S.comp === 'forecast') out = goalOrgRows(out);
      cache[k] = out;
    }
    return cache[k];
  };
  const adjNote = () => {
    const parts = [];
    if (coiOn()) parts.push('FVM ex COI Brasil (sin el costo de cuotas ni el efecto financiero de Brasil, en actuals, año anterior y metas)');
    if (orgOn()) parts.push('Organic: actuals a TC Budget; el YoY compara a TC Actuals del año anterior');
    const miss = Object.keys(fxMiss);
    let out = parts.length ? parts.join(' · ') + '.' : '';
    if (orgOn() && miss.length) out += ' Sin tipo de cambio para ' + miss.slice(0, 6).join(', ') + (miss.length > 6 ? ' y ' + (miss.length - 6) + ' más' : '') + ': esos meses quedan en USD sin convertir.';
    return out;
  };

  // ---------------- período ----------------
  const minMonth = () => (mens ? addMonths(mens.meta.desde, 12) : curMonth());
  const period = () => {
    const cur = curMonth(), lo = minMonth();
    let from = S.mDesde || cur, to = S.mHasta || cur;
    if (!mens) { from = cur; to = cur; }
    from = from < lo ? lo : from > cur ? cur : from;
    to = to < lo ? lo : to > cur ? cur : to;
    if (from > to) { const x = from; from = to; to = x; }
    const months = [];
    for (let m = from; m <= to; m = addMonths(m, 1)) months.push(m);
    return { from, to, cur, mtd: from === cur && to === cur, months };
  };
  const periodText = (P, ly) => {
    const f = ly ? addMonths(P.from, -12) : P.from, t = ly ? addMonths(P.to, -12) : P.to;
    const corte = ly ? DT.lastYear(meta.corte) : meta.corte;
    return mLabel(f) + (f === t ? '' : ' a ' + mLabel(t)) + (P.to === P.cur ? ' (al ' + DT.dm(corte) + ')' : '');
  };
  const periodRows = (P, ly) => {
    const v = S.vista, key = 'p' + v + (ly ? 'ly' : 'cy') + P.from + P.to + adjKey();
    if (!cache[key]) {
      const from = ly ? addMonths(P.from, -12) : P.from, to = ly ? addMonths(P.to, -12) : P.to, curM = ly ? addMonths(P.cur, -12) : P.cur;
      let out = monthRowsAdj(v, ly).filter((r) => r.f >= from && r.f <= to && r.f !== curM);
      if (P.to === P.cur) {
        out = out.concat(adjMtd(ventaRows(v, ly ? 'ly' : 'cy'), 'mt' + (ly ? 'ly' : 'cy') + v, v, ly ? 'ly' : 'cy').map((r) => ({
          f: curM, pais: r.pais, p0: r.p0, prod: r.prod, pid: r.pid, prov: r.prov, dreg: r.dreg, orders: r.orders, gb: r.gb, nr: r.nr, fvm: r.fvm,
          gbY: r.gbY, nrY: r.nrY, fvmY: r.fvmY })));
      }
      cache[key] = out;
    }
    return cache[key];
  };

  // ---------------- agregación ----------------
  const keyProd = (r) => r.pais + SEP + r.prod;
  const keyAg = (r) => r.pais + SEP + r.pid;
  const agg = (list, from, to, keyFn, sel, xf) => {
    const out = {}, ps = paisSet(), prf = S.prod;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r.f !== null && (r.f < from || r.f > to)) continue;
      if (ps && !ps[r.pais]) continue;
      if (!okProd(S, r.prod)) continue;
      if (sel && !sel[r.pid]) continue;
      if (xf && !xf(r)) continue;
      const k = keyFn(r), o = out[k] || (out[k] = { orders: 0, gb: 0, nr: 0, fvm: 0, gbY: 0, nrY: 0, fvmY: 0 });
      o.orders += r.orders; addM(o, r);
    }
    return out;
  };
  const total = (a) => {
    const t = { orders: 0, gb: 0, nr: 0, fvm: 0, gbY: 0, nrY: 0, fvmY: 0 };
    Object.keys(a).forEach((k) => { for (const f of ['orders', 'gb', 'nr', 'fvm', 'gbY', 'nrY', 'fvmY']) t[f] += a[k][f]; });
    return t;
  };
  const sources = () => {
    const v = S.vista, sel = filterSet(), pv = provSet(), a = daily.actuals[v];
    const dr = D.hasDest && S.vdest !== 'all' ? S.vdest : null;
    const xf = pv || dr ? (r) => (!pv || pv[r.prov]) && (!dr || r.dreg === dr) : null;
    const tot = { cy: adjDaily(rows('cy' + v, a.cy), 'tcy' + v, v, 'cy'), ly: adjDaily(rows('ly' + v, a.ly), 'tly' + v, v, 'ly') };
    const agDy = agD ? { cy: adjDaily(rows('agcy' + v, agD.actuals[v].cy), 'acy' + v, v, 'cy', agD.meta.cy_desde),
      ly: adjDaily(rows('agly' + v, agD.actuals[v].ly), 'aly' + v, v, 'ly', agD.meta.ly_desde, agD.meta.ly_hasta) } : null;
    const agM = { cy: adjMtd(ventaRows(v, 'cy'), 'mcy' + v, v, 'cy'), ly: adjMtd(ventaRows(v, 'ly'), 'mly' + v, v, 'ly') };
    let goal = [], gs = null;
    if (!sel && !xf) {
      const g = (daily.metas[S.comp] || {})[v] || { cols: [], rows: [] };
      goal = adjGoal(rows('g:' + S.comp + v, g), v);
      goal.forEach((r) => { if (gs === null || r.f < gs) gs = r.f; });
    }
    return { sel, pv, dr, xf, ng: !!(sel || xf), tot, ag: agDy || agM, goal, goalStart: gs, dated: sel ? agDy : tot };
  };
  const build = (src, from, to, keyFn, s) => {
    const lyFrom = DT.lastYear(from), lyTo = DT.lastYear(to);
    const covered = s.goal.length > 0 && s.goalStart !== null && s.goalStart <= to;
    const gFrom = covered ? (s.goalStart > from ? s.goalStart : from) : null;
    return { from, to, covered, partial: covered && gFrom > from, gFrom,
      A: agg(src.cy, from, to, keyFn, s.sel, s.xf), L: agg(src.ly, lyFrom, lyTo, keyFn, s.sel, s.xf),
      G: covered ? agg(s.goal, gFrom, to, keyProd, null) : null, AG: covered ? agg(s.tot.cy, gFrom, to, keyProd, null) : null };
  };
  const buildP = (s, P, keyFn) => {
    const cy = periodRows(P, false), ly = periodRows(P, true);
    const w = { from: P.from, to: P.to, covered: false, partial: false, gFrom: null, G: null, AG: null,
      A: agg(cy, P.from, P.to, keyFn, s.sel, s.xf), L: agg(ly, addMonths(P.from, -12), addMonths(P.to, -12), keyFn, s.sel, s.xf) };
    if (!s.ng && s.goal.length && s.goalStart && s.goalStart.slice(0, 7) <= P.to) {
      const gm = s.goalStart.slice(0, 7) > P.from ? s.goalStart.slice(0, 7) : P.from;
      const toDay = P.to === P.cur ? meta.corte : P.to + '-' + pad(DT.daysInMonth(P.to + '-01'));
      w.covered = true; w.partial = gm > P.from; w.gFrom = gm + '-01';
      w.G = agg(s.goal, w.gFrom, toDay, keyProd, null);
      w.AG = agg(cy, gm, P.to, keyProd, null);
    }
    return w;
  };

  // ---------------- series del gráfico ----------------
  const wkStart = (corte) => {
    const m = mondayOf(addDays(corte, -7 * (WK_N - 1))), y = corte.slice(0, 4) + '-01-01';
    return m < y ? y : m;
  };
  const okFn = (s) => {
    const ps = paisSet(), prf = S.prod, sel = s.sel, xf = s.xf;
    return (r) => (!ps || ps[r.pais]) && okProd(S, r.prod) && (!sel || sel[r.pid]) && (!xf || xf(r));
  };
  const series = (s, corte, gran) => {
    const sel = s.sel, bk = [], idx = {}, cd = +corte.slice(8), ym = corte.slice(0, 7), yStart = corte.slice(0, 4) + '-01-01', ok = okFn(s);
    const add = (key, label, title, current, future) => { idx[key] = bk.length; bk.push({ key, label, title, current, act: future ? null : zm(), ly: zm(), goal: null }); };
    let from, to, keyOf;
    if (gran === 'm') {
      for (let mo = 1; mo <= +corte.slice(5, 7); mo++) {
        const k = corte.slice(0, 4) + '-' + pad(mo);
        add(k, DT.mon3(mo), DT.monthLong(k + '-01') + (k === ym ? ' (al ' + DT.dm(corte) + ')' : ''), k === ym, false);
      }
      from = yStart; to = corte; keyOf = (d) => d.slice(0, 7);
    } else if (gran === 'w') {
      const w0 = wkStart(corte);
      for (let w = mondayOf(w0); w <= corte; w = addDays(w, 7)) {
        const end = addDays(w, 6), cur = end >= corte, st = w < w0 ? w0 : w;
        add(w, DT.dm(st), 'Semana del ' + DT.dm(st) + ' al ' + DT.dm(cur ? corte : end), cur, false);
      }
      from = w0; to = corte; keyOf = mondayOf;
    } else {
      const n = DT.daysInMonth(corte);
      for (let i = 1; i <= n; i++) { const dd = ym + '-' + pad(i); add(dd, String(i), DT.dow(dd) + ' ' + DT.dm(dd), i === cd, i > cd); }
      from = ym + '-01'; to = ym + '-' + pad(n); keyOf = (d) => d;
    }
    const put = (list, field, map) => {
      list.forEach((r) => {
        const d = map ? map(r.f) : r.f;
        if (d < from || d > to || !ok(r)) return;
        const b = bk[idx[keyOf(d)]];
        if (!b || (field === 'act' && !b.act)) return;
        if (!b[field]) b[field] = zm();
        addM(b[field], r);
      });
    };
    let cy = s.dated && s.dated.cy, ly = s.dated && s.dated.ly, lyMap = nextYear;
    if (sel && gran === 'w') { cy = weekRowsAdj(S.vista, 'cy'); ly = weekRowsAdj(S.vista, 'ly'); lyMap = null; }
    else if (sel && gran === 'm') {
      const PY = { from: yStart.slice(0, 7), to: ym, cur: ym };
      cy = periodRows(PY, false).map((r) => Object.assign({}, r, { f: r.f + '-01' }));
      ly = periodRows(PY, true).map((r) => Object.assign({}, r, { f: addMonths(r.f, 12) + '-01' }));
      lyMap = null;
    }
    put(cy, 'act'); put(ly, 'ly', lyMap); put(s.goal, 'goal');
    return bk;
  };
  const seriesP = (s, P) => {
    const bk = [], idx = {}, corte = meta.corte, ok = okFn(s);
    P.months.forEach((ym) => {
      idx[ym] = bk.length;
      bk.push({ key: ym, label: DT.mon3(+ym.slice(5, 7)) + ' ' + ym.slice(2, 4), title: DT.monthLong(ym + '-01') + (ym === P.cur ? ' (al ' + DT.dm(corte) + ')' : ''),
        current: ym === P.cur, act: zm(), ly: zm(), goal: null });
    });
    const put = (list, field, keyOf) => {
      list.forEach((r) => {
        if (!ok(r)) return;
        const b = bk[idx[keyOf(r.f)]];
        if (!b) return;
        if (!b[field]) b[field] = zm();
        addM(b[field], r);
      });
    };
    put(periodRows(P, false), 'act', (f) => f);
    put(periodRows(P, true), 'ly', (f) => addMonths(f, 12));
    if (!s.ng) put(s.goal.filter((r) => r.f <= corte), 'goal', (f) => f.slice(0, 7));
    return bk;
  };
  const granP = (s, P) => {
    let g = S.gran, off = null;
    const cy0 = meta.cy_desde.slice(0, 7), n = P.months.length;
    if (g !== 'm' && P.from < cy0) { off = 'Días y semanas existen desde ' + mLabel(cy0) + ': para meses anteriores solo hay apertura mensual'; g = 'm'; }
    if (g === 'd' && n > PD_MAX) { off = 'Los días se ven en períodos de hasta ' + PD_MAX + ' meses'; g = n <= PW_MAX ? 'w' : 'm'; }
    if (g === 'w' && n > PW_MAX) { off = 'Las semanas se ven en períodos de hasta ' + PW_MAX + ' meses'; g = 'm'; }
    if (g === 'd' && s.sel) { off = 'Con agencias filtradas los días existen solo para el mes en curso'; g = 'w'; }
    if (g === 'w' && s.sel && !WK) { off = 'Las semanas con agencias filtradas necesitan venta_semanal_agencia (todavía no llega)'; g = 'm'; }
    return { g, off };
  };
  const seriesPD = (s, P, g) => {
    const sel = s.sel, bk = [], idx = {}, corte = meta.corte, ok = okFn(s);
    let from = P.from + '-01';
    const last = P.to + '-' + pad(DT.daysInMonth(P.to + '-01'));
    let to = last < corte ? last : corte, keyOf;
    const add = (key, label, title, current) => { idx[key] = bk.length; bk.push({ key, label, title, current, act: zm(), ly: zm(), goal: null }); };
    if (g === 'w' && sel) { from = mondayOf(from); const lw = addDays(mondayOf(to), 6); to = lw < corte ? lw : corte; }
    if (g === 'w') {
      for (let w = mondayOf(from); w <= to; w = addDays(w, 7)) {
        const st = w < from ? from : w, en = addDays(w, 6) > to ? to : addDays(w, 6);
        add(w, DT.dm(st), 'Semana del ' + DT.dm(st) + ' al ' + DT.dm(en) + (en === corte ? ' (al corte)' : ''), en === corte);
      }
      keyOf = mondayOf;
    } else {
      const one = P.from === P.to;
      for (let d = from; d <= to; d = addDays(d, 1)) add(d, one ? String(+d.slice(8)) : DT.dm(d), DT.dow(d) + ' ' + DT.dm(d), d === corte);
      keyOf = (x) => x;
    }
    const put = (list, field, map) => {
      list.forEach((r) => {
        const f = map ? map(r.f) : r.f;
        if (f < from || f > to || !ok(r)) return;
        const b = bk[idx[keyOf(f)]];
        if (!b) return;
        if (!b[field]) b[field] = zm();
        addM(b[field], r);
      });
    };
    if (sel) { put(weekRowsAdj(S.vista, 'cy'), 'act'); put(weekRowsAdj(S.vista, 'ly'), 'ly'); }
    else { put(s.dated.cy, 'act'); put(s.dated.ly, 'ly', nextYear); }
    if (!s.ng) put(s.goal, 'goal');
    return bk;
  };

  // ---------------- tabla: país -> producto / agencia ----------------
  const zeroM = (hasGoal) => { const o = {}; MS.forEach((m) => { o[m] = { act: 0, actY: 0, ly: 0, goal: hasGoal ? 0 : null, ag: hasGoal ? 0 : null }; }); return o; };
  const groupAll = (w, mode) => {
    const countries = {}, hasG = !!w.G, grp = mode === 'ag' && S.agrp === 'grp';
    const C = (p) => countries[p] || (countries[p] = { name: p, m: zeroM(hasG), kids: {} });
    const keys = {};
    [w.A, w.L].concat(mode === 'prod' && hasG ? [w.G] : []).forEach((a) => { Object.keys(a).forEach((k) => { keys[k] = 1; }); });
    Object.keys(keys).forEach((k) => {
      const p = k.split(SEP), c = C(p[0]);
      if (grp) {
        const ai = agInfo(p[1]), gk = ai.grupoCodigo;
        const gkid = c.kids[gk] || (c.kids[gk] = { key: gk, name: ai.grupoNombre, m: zeroM(false), subs: {} });
        const sub = gkid.subs[p[1]] = { key: p[1], m: zeroM(false) };
        MS.forEach((m) => {
          const x = sub.m[m];
          x.act = w.A[k] ? w.A[k][m] : 0; x.actY = w.A[k] ? yv(w.A[k], m) : 0; x.ly = w.L[k] ? w.L[k][m] : 0;
          gkid.m[m].act += x.act; gkid.m[m].actY += x.actY; gkid.m[m].ly += x.ly; c.m[m].act += x.act; c.m[m].actY += x.actY; c.m[m].ly += x.ly;
        });
        return;
      }
      const kid = c.kids[p[1]] || (c.kids[p[1]] = { key: p[1], m: zeroM(mode === 'prod' && hasG) });
      MS.forEach((m) => {
        const x = kid.m[m];
        x.act = w.A[k] ? w.A[k][m] : 0; x.actY = w.A[k] ? yv(w.A[k], m) : 0; x.ly = w.L[k] ? w.L[k][m] : 0;
        if (mode === 'prod' && hasG) { x.goal = w.G[k] ? w.G[k][m] : 0; x.ag = w.AG[k] ? w.AG[k][m] : 0; }
        c.m[m].act += x.act; c.m[m].actY += x.actY; c.m[m].ly += x.ly;
      });
    });
    if (hasG) {
      [['goal', w.G], ['ag', w.AG]].forEach((pair) => {
        Object.keys(pair[1]).forEach((k) => {
          const pais = k.split(SEP)[0];
          if (!countries[pais] && mode === 'ag') return;
          MS.forEach((m) => { C(pais).m[m][pair[0]] += pair[1][k][m]; });
        });
      });
    }
    const byGb = (a, b) => (b.m.gb.act - a.m.gb.act) || ((b.m.gb.goal || 0) - (a.m.gb.goal || 0));
    return Object.keys(countries).map((k) => {
      const c = countries[k];
      c.kidList = Object.keys(c.kids).map((q) => c.kids[q]).filter((x) => MS.some((m) => x.m[m].act || x.m[m].ly || x.m[m].goal)).sort(byGb);
      c.kidList.forEach((g) => { if (g.subs) g.subList = Object.keys(g.subs).map((q) => g.subs[q]).sort(byGb); });
      return c;
    }).sort(byGb);
  };

  // ---------------- modelo de vista ----------------
  function compute(state) {
    S = state;
    const P = period(), s = sources(), corte = meta.corte, mStart = corte.slice(0, 8) + '01';
    const out = { P, s: { ng: s.ng, sel: s.sel ? Object.keys(s.sel).length : 0, pv: !!s.pv, dr: s.dr, dated: !!s.dated }, corte, mStart, compName: COMP[S.comp] };
    const mode = S.apertura === 'ag' ? 'ag' : 'prod';
    out.mode = mode;
    const mtd = P.mtd ? build(s.sel ? s.ag : s.tot, mStart, corte, keyProd, s) : buildP(s, P, keyProd);
    const d1 = P.mtd && s.dated ? build(s.dated, corte, corte, keyProd, s) : null;
    out.adjNote = adjNote();
    out.ajMissing = !AJ;
    out.mtd = { covered: mtd.covered, partial: mtd.partial, gFrom: mtd.gFrom };
    // tarjetas
    const tA = total(mtd.A), tL = total(mtd.L);
    const tG = mtd.covered ? total(mtd.G) : null, tAG = mtd.covered ? total(mtd.AG) : null;
    const tD = d1 ? total(d1.A) : null, tDL = d1 ? total(d1.L) : null;
    out.cards = MS.map((m) => ({
      m, a: tA[m], aY: yv(tA, m), l: tL[m], orders: tA.orders, ordersLy: tL.orders, gbA: tA.gb, gbL: tL.gb,
      covered: mtd.covered, goal: tG ? tG[m] : null, ag: tAG ? tAG[m] : null,
      d1: d1 ? { from: d1.from, a: tD[m], aY: yv(tD, m), l: tDL[m] } : null,
    }));
    out.charted = P.mtd ? !!s.dated : true;
    // gráfico
    let ch = null;
    if (P.mtd) {
      let gran = S.gran, off = null;
      if (s.sel && gran === 'w' && !WK) { gran = 'd'; off = 'Las semanas con agencias filtradas necesitan venta_semanal_agencia (todavía no llega)'; }
      if (s.sel && gran === 'm' && !mens) { gran = 'd'; off = 'Los meses con agencias filtradas necesitan venta_mensual'; }
      if (s.dated || (s.sel && gran !== 'd')) {
        ch = { gran, off, ser: series(s, corte, gran), wkFrom: wkStart(corte) };
      }
    } else {
      const G = granP(s, P);
      ch = { gran: G.g, off: G.off, ser: G.g === 'm' ? seriesP(s, P) : seriesPD(s, P, G.g) };
    }
    if (ch) ch.hasGoal = !s.ng && ch.ser.some((b) => b.goal);
    out.chart = ch;
    // tabla
    const custom = !P.mtd, needAg = !custom && (!!s.sel || mode === 'ag');
    const w = custom ? buildP(s, P, mode === 'ag' ? keyAg : keyProd) : build(needAg ? s.ag : s.tot, mStart, corte, mode === 'ag' ? keyAg : keyProd, s);
    out.table = { w: { covered: w.covered, partial: w.partial, gFrom: w.gFrom, hasG: !!w.G }, list: groupAll(w, mode) };
    return out;
  }

  return {
    meta, raw, D, V, COMP, compute, patchState, agInfo, kamOf, conOf, dirOf, agPass, kamOfDir, periodText: (st, P, ly) => { S = st; return periodText(P, ly); },
    hasWeekly: !!WK, hasMonthly: !!mens, hasAgDaily: !!agD, hasAjustes: !!AJ,
    hasOrg: !!(AJ && AJ.fx), hasCoi: !!(AJ && AJ.coi),
    fxBudget: () => (AJ && AJ.fx ? fxFactor('budget') : null),   // (país, 'YYYY-MM') → factor TC actual / TC Budget (Organic) para las otras pestañas
    curMonth, minMonth, addMonths, mLabel, periodOf: (st) => { S = st; return period(); },
    // opciones de período: atajos
    ranges() {
      const cur = curMonth(), y = +cur.slice(0, 4);
      return {
        mtd: [cur, cur], fy: [meta.fy_desde.slice(0, 7), cur], ytd: [y + '-01', cur],
        y1: [(y - 1) + '-01', (y - 1) + '-12'], l12: [addMonths(cur, -11), cur],
      };
    },
    monthsList() {
      const out = [], cur = curMonth(), lo = minMonth();
      for (let m = cur; m >= lo; m = addMonths(m, -1)) out.push({ value: m, label: mLabel(m) + (m === cur ? ' (en curso)' : '') });
      return out;
    },
  };
}
