// Pestaña "Venta" del tablero HTML: réplica de la pestaña Venta del tablero de API (tarjetas GB / NR / FVM, gráfico por día /
// semana / mes y una tabla por métrica), con todos los filtros dentro del desplegable "Filtros" y la barra de texto.
// El cálculo vive en ventaCore.js (sin React); acá solo está la presentación, el panel de filtros y el parser de lenguaje natural.
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList } from 'recharts';
import { createEngine, DEFAULT_STATE, DT, COMP, MS, TOP_N, SEP, NO_PROV, yv, yoyVal, mLabel } from './ventaCore.js';

// ---------------------------------------------------------------------------
// Data: la entrega el server en GET /html-world/data → `venta`. En local, si no llega, se prueban fixtures de ./venta-dev/*.json
// ---------------------------------------------------------------------------
export const ventaStore = { raw: null, source: null, full: null };

export const setVentaRaw = (v) => {
  ventaStore.raw = v && v.daily && v.venta_mtd ? v : null;
  ventaStore.source = ventaStore.raw ? 'server' : null;
  ventaStore.full = ventaStore.raw;
};

export async function loadVentaDev(base) {
  if (ventaStore.raw) return;
  const host = typeof location !== 'undefined' ? location.hostname : '';
  if (host !== 'localhost' && host !== '127.0.0.1') return;
  try {
    const names = ['daily', 'venta_mtd', 'venta_mensual', 'daily_agencia', 'venta_semanal_agencia', 'ajustes'];
    const out = {};
    const res = await Promise.all(names.map((n) => fetch(`${base}/venta-dev/${n}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
    names.forEach((n, i) => { if (res[i]) out[n] = res[i]; });
    if (out.daily && out.venta_mtd) { ventaStore.raw = out; ventaStore.source = 'fixture'; }
  } catch { /* sin fixtures */ }
}

// ---------------------------------------------------------------------------
// Estado de filtros (compartido entre la barra de filtros, el desplegable y la vista)
// ---------------------------------------------------------------------------
// Nac / Int: el server (Parquet + DuckDB) arma las mismas tablas de Venta filtradas por tipo de viaje: GET <base>/venta?viaje=Nac|Int.
// Al cambiar el filtro se reemplazan los datos y se rearma el motor; '' vuelve a la data completa que llegó al inicio (sin pedir nada).
export function useVenta(base = '') {
  const [ver, setVer] = useState(0);
  const [viaje, setViajeSt] = useState('');
  const [viajeCargando, setViajeCargando] = useState(false);
  const [viajeError, setViajeError] = useState('');
  const engine = useMemo(() => (ventaStore.raw ? createEngine(ventaStore.raw) : null), [ver]);   // eslint-disable-line react-hooks/exhaustive-deps
  const viajeDisponible = !!(ventaStore.full && ventaStore.full.viaje_disponible);
  const setViaje = useCallback(async (v) => {
    if (v === viaje) return;
    if (!ventaStore.full) ventaStore.full = ventaStore.raw;
    setViajeError('');
    if (!v) { ventaStore.raw = ventaStore.full; setViajeSt(''); setVer((n) => n + 1); return; }
    setViajeCargando(true);
    try {
      const r = await fetch(`${base}/venta?viaje=${encodeURIComponent(v)}`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!j || !j.daily || !j.venta_mtd) throw new Error('respuesta sin datos de Venta');
      ventaStore.raw = j; setViajeSt(v); setVer((n) => n + 1);
    } catch (e) { setViajeError(String(e.message || e)); }
    finally { setViajeCargando(false); }
  }, [base, viaje]);
  const [S, setS] = useState(DEFAULT_STATE);
  const patch = useCallback((p) => setS((cur) => (engine ? engine.patchState(cur, p) : { ...cur, ...p })), [engine]);
  const reset = useCallback(() => setS((cur) => ({ ...DEFAULT_STATE, metric: cur.metric })), []);
  return { engine, S, patch, reset, viaje, setViaje, viajeCargando, viajeError, viajeDisponible };
}

import { QSelect, QSeg } from './QuickBar.tsx';
import { norm, effectivePaises, paisesDeEncabezado, paisLabel, parseVentaQuery, parseTab1Query } from './filterParse.js';
export { effectivePaises, paisesDeEncabezado, paisLabel, parseVentaQuery, parseTab1Query };

// ---------------------------------------------------------------------------
// Formato (es-AR), igual al tablero de API
// ---------------------------------------------------------------------------
const nfInt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const F = {
  money(v) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e6) return s + '$' + nf1.format(Math.round(a / 1e5) / 10) + 'M';
    if (a >= 1e4) return s + '$' + nfInt.format(Math.round(a / 1e3)) + 'K';
    if (a >= 1e3) return s + '$' + nf1.format(Math.round(a / 100) / 10) + 'K';
    if (Math.round(a) === 0) return '$0';
    return s + '$' + nfInt.format(Math.round(a));
  },
  moneyFull: (v) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : (v < 0 ? '-' : '') + '$' + nfInt.format(Math.abs(Math.round(v)))),
  moneyD(v) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    if (Math.round(v) === 0) return '$0';
    return (v > 0 ? '+' : '') + F.money(v);
  },
  axis(v) {
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e6) return s + nf1.format(a / 1e6).replace(',0', '') + 'M';
    if (a >= 1e3) return s + nfInt.format(Math.round(a / 1e3)) + 'K';
    return s + nfInt.format(a);
  },
  int: (v) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : nfInt.format(Math.round(v))),
  pctAbs: (v) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : nf1.format(v * 100) + '%'),
  pctSigned(y) {
    if (y === null || y === undefined || !Number.isFinite(y)) return '—';
    const p = y * 100;
    if (Math.abs(p) >= 1000) return (p > 0 ? '>' : '<-') + '999%';
    if (Math.round(Math.abs(p) * 10) === 0) return '0,0%';
    return (p > 0 ? '+' : '-') + nf1.format(Math.abs(p)) + '%';
  },
  pctShare(v) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    const p = v * 100;
    return (Math.abs(p) > 0 && Math.abs(p) < 1 ? nf2 : nf1).format(p) + '%';
  },
  ppText(d) {
    const p = d * 100;
    if (Math.round(Math.abs(p) * 10) === 0) return '0,0 p.p.';
    return (p > 0 ? '+' : '-') + nf1.format(Math.abs(p)) + ' p.p.';
  },
};
const METRIC_NAME = { gb: 'Gross Bookings', nr: 'Net Revenue', fvm: 'FVM' };
const VISTA_NAME = { gd: 'Gestión', ri: 'Reconocimiento' };
const DEST_NAME = { LATAM: 'LATAM', Global: 'fuera de LATAM' };

const Yoy = ({ cy, ly }) => {
  const y = yoyVal(cy, ly);
  if (y === null) return cy ? <span className="yoy neu" title="Sin base en el año anterior">nuevo</span> : <span className="yoy neu">—</span>;
  const zero = Math.round(Math.abs(y) * 1000) === 0;
  return <span className={`yoy ${zero ? 'neu' : y > 0 ? 'up' : 'dn'}`}>{F.pctSigned(y)}</span>;
};
const Pp = ({ sc, sl, hasBase }) => {
  if (!hasBase) return <span className="yoy neu" title="Sin base en el año anterior">{sc ? 'nuevo' : '—'}</span>;
  const d = sc - sl, zero = Math.round(Math.abs(d) * 1000) === 0;
  return <span className={`yoy ${zero ? 'neu' : d > 0 ? 'up' : 'dn'}`} title="Variación del peso vs el año anterior, en puntos porcentuales">{F.ppText(d)}</span>;
};
// semáforo por cumplimiento: ≥100% verde, 80–99,99% ámbar, <80% rojo
const Cumpl = ({ r, short }) => {
  if (r === null || r === undefined || !Number.isFinite(r)) return <span className="muted">n/d</span>;
  const cls = r >= 1 ? 'st-good' : r >= 0.8 ? 'st-warn' : 'st-bad';
  return <span className={`yoy ${cls}`} title="% de cumplimiento">{F.pctAbs(r)}{short ? '' : ' cumpl.'}</span>;
};
const Chevron = () => (
  <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M7 4l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

const useWidth = () => {
  const ref = useRef(null);
  const [w, setW] = useState(900);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((e) => setW(Math.round(e[0].contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
};

// Chip de grupo de segmentos (Vista, Comparar, Apertura…): botones con aria-pressed
const Seg = ({ value, onChange, options, label, cls = 'ttab', disabled }) => (
  <span className="tab-toggle" role="group" aria-label={label}>
    {options.map((o) => (
      <button key={o.v} type="button" className={cls} aria-pressed={value === o.v} title={o.title} disabled={disabled} onClick={() => onChange(o.v)}>{o.label}</button>
    ))}
  </span>
);

// ---------------------------------------------------------------------------
// Gráfico: barras (real y meta) + línea (año anterior o FVM / GB, eje derecho)
// ---------------------------------------------------------------------------
const VentaChart = ({ ch, m, comp, isRatio, dark }) => {
  const [boxRef, width] = useWidth();
  const cAccent = '#5626e9', cLy = '#16a34a', cRatio = '#f59e0b', cInk = dark ? '#6B6B7D' : '#6B6B85';
  const budBg = dark ? 'rgba(107,107,125,.3)' : 'rgba(0,0,0,.12)', budBdr = dark ? 'rgba(107,107,125,.6)' : 'rgba(0,0,0,.28)';
  const cGrid = dark ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.05)';
  const cUp = dark ? '#4ADE80' : '#16a34a', cDn = dark ? '#F87171' : '#dc2626', cLab = dark ? '#B8B8D1' : '#3D3B52';
  const n = ch.ser.length;
  const data = useMemo(() => ch.ser.map((b) => ({
    label: b.label, title: b.title, current: b.current,
    real: b.act ? b.act[m] : null, ly: b.ly[m], goal: ch.hasGoal && b.goal ? b.goal[m] : null,
    ratio: b.act && b.act.gb ? (b.act.fvm / b.act.gb) * 100 : null,
    yoy: b.act ? yoyVal(yv(b.act, m), b.ly[m]) : null,
  })), [ch, m]);
  const top = data.reduce((t, d) => Math.max(t, d.real || 0, d.goal || 0, isRatio ? 0 : d.ly || 0), 0);
  const plotW = Math.max(200, width - 70 - (isRatio ? 40 : 0)), slot = plotW / Math.max(1, n);
  const barW = Math.min(24, (slot * 0.8) / (ch.hasGoal ? 2 : 1));
  const labels = data.flatMap((d) => [d.real, d.goal]).filter((v) => v !== null && v !== undefined).map((v) => F.money(v));
  const vert = labels.some((t) => t.length * 5.6 > barW + 6);
  const yoyDec = data.every((d) => d.yoy === null || F.pctSigned(d.yoy).length * 5.6 <= slot - 2);

  const BarLabel = (color) => (p) => {
    const { x, y, width: w, value } = p;
    if (value === null || value === undefined) return null;
    const cx = x + w / 2, t = F.money(value);
    return vert
      ? <text x={cx} y={y - 3} transform={`rotate(-90 ${cx} ${y - 3})`} fill={color} fontSize="9" fontWeight="600" textAnchor="start" dominantBaseline="middle">{t}</text>
      : <text x={cx} y={y - 3} fill={color} fontSize="9" fontWeight="600" textAnchor="middle">{t}</text>;
  };
  const Tick = (p) => {
    const { x, y, payload, index } = p;
    const d = data[index];
    let yt = null, yc = cInk;
    if (d && d.yoy !== null) {
      const pc = d.yoy * 100;
      yt = yoyDec || Math.abs(pc) >= 1000 ? F.pctSigned(d.yoy) : (pc > 0 ? '+' : '') + Math.round(pc) + '%';
      yc = Math.round(Math.abs(d.yoy) * 1000) === 0 ? cInk : d.yoy > 0 ? cUp : cDn;
    }
    return (
      <g transform={`translate(${x},${y})`}>
        {yt && <text y={12} fill={yc} fontSize="9" fontWeight="600" textAnchor="middle">{yt}</text>}
        <text y={yt ? 27 : 14} fill={cInk} fontSize="9" textAnchor="middle">{payload.value}</text>
      </g>
    );
  };
  const Tip = ({ active, payload }) => {
    if (!active || !payload || !payload.length) return null;
    const d = payload[0].payload;
    const rows = payload.filter((p) => p.value !== null && p.value !== undefined);
    return (
      <div style={{ background: dark ? '#2D2D44' : '#fff', border: `1px solid ${dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.10)'}`, borderRadius: 8, padding: 10, fontSize: 11, color: dark ? '#fff' : '#12111E' }}>
        <div style={{ fontWeight: 600, color: dark ? '#B8B8D1' : '#3D3B52', marginBottom: 4 }}>{d.title}</div>
        {rows.map((p) => (
          <div key={p.dataKey}>{p.name}: {p.dataKey === 'ratio' ? nf2.format(p.value) + '%' : F.moneyFull(p.value)}</div>
        ))}
        {d.yoy !== null && !isRatio && <div style={{ color: d.yoy >= 0 ? cUp : cDn }}>YoY: {F.pctSigned(d.yoy)}</div>}
      </div>
    );
  };
  return (
    <div className="chartbox" ref={boxRef}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: vert ? 46 : 22, right: 6, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke={cGrid} />
          <XAxis dataKey="label" interval={0} tick={Tick} height={36} axisLine={false} tickLine={false} />
          <YAxis yAxisId="l" domain={[0, top > 0 ? top * 1.3 : 1]} tick={{ fontSize: 9, fill: cInk }} tickFormatter={(v) => '$' + F.axis(v)} axisLine={false} tickLine={false} width={52} />
          {isRatio && <YAxis yAxisId="r" orientation="right" domain={['auto', 'auto']} tick={{ fontSize: 9, fill: cRatio }} tickFormatter={(v) => nf1.format(v) + '%'} axisLine={false} tickLine={false} width={44} />}
          <Tooltip content={<Tip />} cursor={{ fill: dark ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.04)' }} isAnimationActive={false} />
          <Bar yAxisId="l" dataKey="real" name="Real" maxBarSize={24} radius={[3, 3, 0, 0]} isAnimationActive={false}>
            {data.map((d, i) => <Cell key={i} fill={d.current ? cAccent : 'rgba(86,38,233,.4)'} />)}
            <LabelList dataKey="real" content={BarLabel(cLab)} />
          </Bar>
          {ch.hasGoal && (
            <Bar yAxisId="l" dataKey="goal" name={comp} maxBarSize={24} radius={[3, 3, 0, 0]} fill={budBg} stroke={budBdr} isAnimationActive={false}>
              <LabelList dataKey="goal" content={BarLabel(cInk)} />
            </Bar>
          )}
          {isRatio
            ? <Line yAxisId="r" type="monotone" dataKey="ratio" name="FVM / GB" stroke={cRatio} strokeWidth={2} dot={{ r: 2.5, fill: cRatio, stroke: cRatio }} connectNulls={false} isAnimationActive={false} />
            : <Line yAxisId="l" type="monotone" dataKey="ly" name="Año anterior" stroke={cLy} strokeWidth={1.5} dot={{ r: 2, fill: cLy, stroke: cLy }} isAnimationActive={false} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Tarjetas KPI
// ---------------------------------------------------------------------------
// Se usa también en Evolución (P&L contable): `name` / `ratioLbl` rotulan la métrica (OC / NR), `tag` marca los meses de Run Rate
// y sin `onPick` la tarjeta no es un botón.
export const KpiCard = ({ c, S, compName, perLbl, charted, ng, ngWhy, onPick, name, ratioLbl, tag, tagTitle }: any) => {
  const m = c.m, active = !!S && S.metric === m;
  const goalRatio = c.covered && c.goal ? c.ag / c.goal : null;
  const tr = c.gbA ? c.a / c.gbA : null, trL = c.gbL ? c.l / c.gbL : null;
  const dpp = tr !== null && trL !== null ? (tr - trL) * 100 : null;
  const Wrap: any = onPick ? 'button' : 'div';
  const wrapProps = onPick ? { type: 'button', 'aria-pressed': active, onClick: () => onPick(m) } : {};
  return (
    <Wrap className={`kpi-card ${m === 'fvm' ? 'accent-purple' : 'accent-blue'}`} {...wrapProps}>
      <div className="kpi-lbl">{name || METRIC_NAME[m]} {perLbl}{active && charted ? <span className="k-tag">en gráfico</span> : null}{tag ? <span className="k-tag" title={tagTitle}>{tag}</span> : null}</div>
      <div className="kpi-val num" title={F.moneyFull(c.a)}>{F.money(c.a)}</div>
      <div className="k-row"><span className="lbl">vs año ant.</span><Yoy cy={c.aY} ly={c.l} /><span className="num muted">{F.money(c.l)}</span></div>
      <div className="k-row">
        <span className="lbl">vs {compName}</span>
        {c.covered
          ? (<><Cumpl r={goalRatio} /><span className="num muted" title={'Meta del período: ' + F.moneyFull(c.goal)}>{F.moneyD(c.ag - c.goal)} · meta {F.money(c.goal)}</span></>)
          : <span className="muted">{ng ? 'n/d (sin meta por ' + ngWhy + ')' : 'n/d'}</span>}
      </div>
      <div className="k-row">
        {m === 'gb' ? (
          <>
            <span className="lbl">Órdenes</span><span className="num">{F.int(c.orders)}</span><Yoy cy={c.orders} ly={c.ordersLy} />
            <span className="lbl">Ticket prom.</span><span className="num">{c.orders ? F.money(c.a / c.orders) : '—'}</span>
          </>
        ) : (
          <>
            <span className="lbl" title={(name || METRIC_NAME[m]) + ' sobre ' + (ratioLbl ? ratioLbl.split(' / ')[1] : 'Gross Bookings')}>{ratioLbl || m.toUpperCase() + ' / GB'}</span><span className="num">{F.pctAbs(tr)}</span>
            <span className="lbl">Año ant.</span><span className="num">{F.pctAbs(trL)}</span>
            {dpp !== null && <span className="num muted">{(dpp > 0 ? '+' : '') + nf1.format(dpp)} pp</span>}
          </>
        )}
      </div>
      {c.d1 && (
        <div className="k-row d1">
          <span className="lbl">Último día (D-1) {DT.dm(c.d1.from)}</span><b className="num">{F.money(c.d1.a)}</b><Yoy cy={c.d1.aY} ly={c.d1.l} />
        </div>
      )}
    </Wrap>
  );
};

// Tarjetas de Evolución (P&L contable): mismas tarjetas que Resumen, con GB / NR / OC de los meses fiscales i0..i1.
// Los meses de Run Rate (índice >= closedN) suman como RR y la tarjeta lo marca.
// `cmp` (bgt | fc1 | lrr; con LY se compara contra Budget) fija la meta de las tarjetas; click en una tarjeta = métrica del gráfico.
const EVOL_CMP = { bgt: 'Budget', fc1: 'Forecast', lrr: 'Last Run Rate' };
export const EvolCards = ({ monthlySeries, i0, i1, closedN, cmp, metric, onPick, darkMode }: any) => {
  const sum = (k, f) => { let t = 0; for (let i = i0; i <= i1; i++) t += Number(monthlySeries[k]?.[i]?.[f]) || 0; return t; };
  const gkey = EVOL_CMP[cmp] ? cmp : 'bgt';
  const goalOf = (k) => {
    let t = 0;
    for (let i = i0; i <= i1; i++) { const v = monthlySeries[k]?.[i]?.[gkey]; if (v === null || v === undefined || Number.isNaN(v)) return null; t += v; }
    return t;
  };
  const lbl = (i) => monthlySeries.gb?.[i]?.month || '';
  const perLbl = '· ' + lbl(i0) + (i1 > i0 ? ' a ' + lbl(i1) : '');
  const nRR = Math.max(0, i1 - Math.max(i0, closedN) + 1);
  const tag = nRR > 0 ? (nRR === i1 - i0 + 1 ? 'Run Rate' : 'incl. RR') : null;
  const tagTitle = nRR > 0 ? 'Run Rate (proyección) en ' + lbl(Math.max(i0, closedN)) + (i1 > Math.max(i0, closedN) ? ' a ' + lbl(i1) : '') : '';
  const compName = EVOL_CMP[gkey];
  const defs = [
    { m: 'gb', den: null, name: 'Gross Bookings' },
    { m: 'nr', den: 'gb', name: 'Net Revenue', ratioLbl: 'NR / GB' },
    { m: 'oc', den: 'nr', name: 'Operating Contribution', ratioLbl: 'OC / NR' },
  ];
  return (
    <div className={`vt ${darkMode ? '' : 'vt-light'}`}>
      <div className="grid-cards">
        {defs.map((d) => {
          const a = sum(d.m, 'fy27'), goal = goalOf(d.m);
          const c = {
            m: d.m, a, aY: a, l: sum(d.m, 'fy26'), covered: goal !== null, goal, ag: a,
            gbA: d.den ? sum(d.den, 'fy27') : 0, gbL: d.den ? sum(d.den, 'fy26') : 0,
            orders: sum('ord', 'fy27'), ordersLy: sum('ord', 'fy26'), d1: null,
          };
          return <KpiCard key={d.m} c={c} S={{ metric }} charted compName={compName} perLbl={perLbl} ng={false} ngWhy="" onPick={onPick} name={d.name} ratioLbl={d.ratioLbl} tag={tag} tagTitle={tagTitle} />;
        })}
      </div>
    </div>
  );
};

// Tabla "Detalle por mercado" de Evolución: una métrica a la vez (la elegida en las tarjetas), meses i0..i1.
// País · Real · vs LY · vs meta (Budget / Forecast / LRR según `cmp`) · Peso. Orden solo por Real.
export const EvolMarketTable = ({ countries, opsSeries, getSeries, metric, i0, i1, cmp, selectedCountry, onSelectCountry, darkMode }: any) => {
  const [dir, setDir] = useState('desc');
  const gkey = EVOL_CMP[cmp] ? cmp : 'bgt';
  const sumOf = (arr) => {
    if (!Array.isArray(arr)) return null;
    let t = 0;
    for (let i = i0; i <= i1; i++) { const v = arr[i]; if (typeof v !== 'number' || Number.isNaN(v)) return null; t += v; }
    return t;
  };
  const calc = (s) => ({ act: sumOf(s?.[metric + '27']) ?? 0, ly: sumOf(s?.[metric + '26']) ?? 0, goal: sumOf(s?.[metric + '_' + gkey]) });
  const tot = calc(getSeries('Total'));
  const base = Math.abs(tot.act) || 1;
  const rows = useMemo(() => {
    const r = countries.map((c) => ({ key: c.country, flag: c.flag, ...calc(getSeries(c.country)) }));
    r.sort((a, b) => (dir === 'desc' ? b.act - a.act : a.act - b.act));
    return r;
  }, [countries, getSeries, metric, i0, i1, gkey, dir]);
  const ops = opsSeries ? calc(opsSeries) : null;
  const showOps = !!ops && Array.isArray(opsSeries?.[metric + '27']) && Math.round(ops.act) !== 0;
  const mName = metric.toUpperCase();
  const lbl = (i) => MONTHS_SHORT[i] || '';
  const per = lbl(i0) + (i1 > i0 ? '–' + lbl(i1) : '');
  const line = (r, extra = '') => {
    const sel = selectedCountry === r.key;
    const peso = r.act / base;
    return (
      <tr key={r.key} className={`evm-row ${sel ? 'evm-sel' : ''} ${extra}`} onClick={() => onSelectCountry(sel ? 'Total' : r.key)}>
        <td className="evm-name"><span className="evm-flag">{r.flag}</span>{r.key}</td>
        <td title={F.moneyFull(r.act)}>{F.money(r.act)}</td>
        <td title={'Año anterior: ' + F.moneyFull(r.ly)}><Yoy cy={r.act} ly={r.ly} /></td>
        <td title={r.goal ? 'Meta: ' + F.moneyFull(r.goal) : ''}>{r.goal > 0 ? <Cumpl r={r.act / r.goal} short /> : <span className="muted">—</span>}</td>
        <td className="evm-peso"><span>{F.pctShare(peso)}</span><i className="evm-bar"><b style={{ width: Math.max(0, Math.min(100, Math.abs(peso) * 100)) + '%' }} /></i></td>
      </tr>
    );
  };
  return (
    <div className={`vt ${darkMode ? '' : 'vt-light'}`} style={{ height: '100%' }}>
      <div className="card evm" style={{ height: '100%' }}>
        <div className="card-hdr">
          <div>
            <h3>Detalle por mercado</h3>
            <p className="hint">{mName} · {per} · vs LY y vs {EVOL_CMP[gkey]}</p>
          </div>
          {selectedCountry !== 'Total' && <button type="button" className="linkbtn" onClick={() => onSelectCountry('Total')}>Ver Total ({selectedCountry} ✕)</button>}
        </div>
        <div className="evm-scroll">
          <table className="bk-table evm-table">
            <thead>
              <tr>
                <th>País</th>
                <th className="evm-sort" onClick={() => setDir((d) => (d === 'desc' ? 'asc' : 'desc'))} title="Ordenar por Real">Real {dir === 'desc' ? '↓' : '↑'}</th>
                <th>vs LY</th>
                <th>vs {EVOL_CMP[gkey]}</th>
                <th className="evm-peso-h">Peso</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => line(r))}
              {showOps && (
                <tr className="evm-ops">
                  <td className="evm-name">OPS + RG</td>
                  <td title={F.moneyFull(ops.act)}>{F.money(ops.act)}</td>
                  <td><Yoy cy={ops.act} ly={ops.ly} /></td>
                  <td><span className="muted">—</span></td>
                  <td className="evm-peso"><span>{F.pctShare(ops.act / base)}</span></td>
                </tr>
              )}
              <tr className="bk-row-total">
                <td className="evm-name">Total</td>
                <td title={F.moneyFull(tot.act)}>{F.money(tot.act)}</td>
                <td><Yoy cy={tot.act} ly={tot.ly} /></td>
                <td>{tot.goal > 0 ? <Cumpl r={tot.act / tot.goal} short /> : <span className="muted">—</span>}</td>
                <td className="evm-peso"><span>100%</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
const MONTHS_SHORT = ['Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic', 'Ene', 'Feb', 'Mar'];

// ---------------------------------------------------------------------------
// Tablas por métrica: país → producto / agencia
// ---------------------------------------------------------------------------
const MetricTable = ({ view, engine, S, m, expanded, toggle, openAgency }) => {
  const { list, w } = view.table, mode = view.mode, peso = S.vshare === 'share';
  const tot = { act: 0, actY: 0, ly: 0, goal: w.hasG ? 0 : null, ag: w.hasG ? 0 : null };
  list.forEach((c) => { const x = c.m[m]; tot.act += x.act; tot.actY += x.actY; tot.ly += x.ly; if (w.hasG) { tot.goal += x.goal; tot.ag += x.ag; } });
  const cells = (o, base) => {
    if (peso) {
      const sc = base.act > 0 ? o.act / base.act : 0, sl = base.ly > 0 ? o.ly / base.ly : 0;
      return [
        <td key="a" title={F.moneyFull(o.act)}>{F.money(o.act)}</td>,
        <td key="b" title={'Peso sobre ' + base.what + ' · año anterior: ' + F.pctShare(sl)}>{F.pctShare(sc)}</td>,
        <td key="c"><Pp sc={sc} sl={sl} hasBase={o.ly > 0 && base.ly > 0} /></td>,
      ];
    }
    let cumpl;
    if (o.goal === null) cumpl = w.covered ? '—' : <span className="muted">n/d</span>;
    else cumpl = o.goal ? <Cumpl r={o.ag / o.goal} short /> : '—';
    return [
      <td key="a" title={F.moneyFull(o.act)}>{F.money(o.act)}</td>,
      <td key="b" title={o.goal ? 'Meta: ' + F.moneyFull(o.goal) : ''}>{cumpl}</td>,
      <td key="c" title={'Año anterior: ' + F.moneyFull(o.ly)}><Yoy cy={o.actY === undefined ? o.act : o.actY} ly={o.ly} /></td>,
    ];
  };
  const agName = (key, extra) => {
    const info = engine.agInfo(key);
    const sub = [extra, info.hasName ? key : null, info.conector].filter(Boolean).join(' · ');
    return (
      <div className="nm">
        <button type="button" className="rowbtn" title={info.nombre} onClick={() => openAgency(key)}><span className="nm-main">{info.nombre}</span></button>
        <span className="nm-sub" title={sub}>{sub || ' '}</span>
      </div>
    );
  };
  const rowsOut = [];
  rowsOut.push(<tr key="tot" className="total bk-row-total"><td>Total</td>{cells(tot, { act: tot.act, ly: tot.ly, what: 'el total de la tabla' })}</tr>);
  list.forEach((c) => {
    const open = !!expanded[c.name];
    const cBase = { act: c.m[m].act, ly: c.m[m].ly, what: 'el total de ' + paisLabel(c.name) };
    const nk = c.kidList.length;
    const unit = mode === 'ag' ? (S.agrp === 'grp' ? (nk === 1 ? ' grupo' : ' grupos') : (nk === 1 ? ' agencia' : ' agencias')) : (nk === 1 ? ' producto' : ' productos');
    rowsOut.push(
      <tr key={'c' + c.name} className={`lvl0 bk-row-group${open ? ' open' : ''}`} style={{ cursor: 'pointer' }} onClick={() => toggle(c.name)}>
        <td><div className="cellname">
          <button type="button" className="bk-toggle" aria-expanded={open} aria-label={(open ? 'Colapsar ' : 'Expandir ') + paisLabel(c.name)} onClick={(e) => { e.stopPropagation(); toggle(c.name); }}><Chevron /></button>
          <div className="nm"><span className="nm-main">{paisLabel(c.name)}</span><span className="nm-sub">{nk + unit}</span></div>
        </div></td>
        {cells(c.m[m], { act: tot.act, ly: tot.ly, what: 'el total de la tabla' })}
      </tr>
    );
    if (!open) return;
    if (mode === 'prod') {
      c.kidList.forEach((p) => rowsOut.push(
        <tr key={c.name + 'p' + p.key} className="lvl1 bk-row-child"><td className="indent1"><div className="nm"><span className="nm-main">{p.key}</span></div></td>{cells(p.m[m], cBase)}</tr>
      ));
      return;
    }
    const top = c.kidList.slice(0, TOP_N), rest = c.kidList.slice(TOP_N);
    top.forEach((a) => {
      if (a.subs) {
        const one = a.subList.length === 1, first = a.subList[0].key;
        if (one && a.key === first) { rowsOut.push(<tr key={c.name + 'g' + a.key} className="lvl1 bk-row-child"><td className="indent1">{agName(first)}</td>{cells(a.m[m], cBase)}</tr>); return; }
        const ek = c.name + SEP + a.key, gopen = !!expanded[ek], nn = a.subList.length;
        rowsOut.push(
          <tr key={c.name + 'g' + a.key} className={`lvl1 bk-row-child${gopen ? ' open' : ''}`} style={{ cursor: 'pointer' }} onClick={() => toggle(ek)}>
            <td className="indent1"><div className="cellname">
              <button type="button" className="bk-toggle" aria-expanded={gopen} aria-label={(gopen ? 'Colapsar ' : 'Expandir ') + a.name} onClick={(e) => { e.stopPropagation(); toggle(ek); }}><Chevron /></button>
              <div className="nm"><span className="nm-main" title={a.name}>{a.name}</span><span className="nm-sub">{nn + (nn === 1 ? ' agencia' : ' agencias')} · {a.key}</span></div>
            </div></td>{cells(a.m[m], cBase)}
          </tr>
        );
        if (gopen) a.subList.forEach((s2) => rowsOut.push(<tr key={c.name + 'g' + a.key + s2.key} className="lvl1 bk-row-child"><td className="indent1" style={{ paddingLeft: 44 }}>{agName(s2.key)}</td>{cells(s2.m[m], cBase)}</tr>));
        return;
      }
      rowsOut.push(<tr key={c.name + 'a' + a.key} className="lvl1 bk-row-child"><td className="indent1">{agName(a.key, engine.agInfo(a.key).grupo)}</td>{cells(a.m[m], cBase)}</tr>);
    });
    if (rest.length) {
      const o = { act: 0, actY: 0, ly: 0, goal: null, ag: null };
      rest.forEach((a) => { o.act += a.m[m].act; o.actY += a.m[m].actY; o.ly += a.m[m].ly; });
      const ru = S.agrp === 'grp' ? (rest.length === 1 ? ' grupo' : ' grupos') : (rest.length === 1 ? ' agencia' : ' agencias');
      rowsOut.push(<tr key={c.name + 'o'} className="lvl1 bk-row-child others"><td className="indent1"><div className="nm"><span className="nm-main">Otras</span><span className="nm-sub">{rest.length + ru}</span></div></td>{cells(o, cBase)}</tr>);
    }
  });
  return (
    <table className="bk-table">
      <thead>
        <tr>
          <th>{mode === 'ag' ? (S.agrp === 'grp' ? 'País / grupo' : 'País / agencia') : 'País / producto'}</th>
          <th>Actuals</th>
          {peso
            ? [<th key="p" title="Peso sobre el total del país (filas de país: sobre el total de la tabla)">Peso</th>, <th key="v" title="Variación del peso vs el año anterior, en puntos porcentuales">Var. p.p.</th>]
            : [<th key="c" title="Actuals / meta">% Cumpl.</th>, <th key="y" title="Contra el mismo período del año anterior">YoY</th>]}
        </tr>
      </thead>
      <tbody>{rowsOut}</tbody>
    </table>
  );
};

// ---------------------------------------------------------------------------
// Panel lateral de agencia (venta_mtd.json: datos maestros, MTD y mix de productos)
// ---------------------------------------------------------------------------
const AgencyPanel = ({ engine, pid, S, onClose }) => {
  const info = engine.agInfo(pid), vista = S.vista;
  const tot = { gb: { cy: 0, ly: 0 }, nr: { cy: 0, ly: 0 }, fvm: { cy: 0, ly: 0 } }, prods = {};
  engine.V.rows.forEach((r) => {
    if (r.pid !== pid || r.v !== vista) return;
    MS.forEach((k) => { tot[k][r.p] += r[k]; });
    (prods[r.prod] || (prods[r.prod] = { cy: 0, ly: 0 }))[r.p] += r[S.metric];
  });
  const items = Object.keys(prods).map((k) => ({ k, ...prods[k] })).sort((a, b) => (b.cy - a.cy) || (b.ly - a.ly));
  const max = Math.max(1, ...items.map((i) => Math.max(i.cy, i.ly)));
  const dd = (k, v) => (<><dt>{k}</dt><dd>{v || <span className="muted">Sin dato</span>}</dd></>);
  return (
    <>
      <div className="vt-scrim" onClick={onClose} />
      <aside className="vt-panel" role="dialog" aria-label={info.nombre}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <div><h2>{info.nombre}</h2><div className="muted" style={{ fontSize: 11 }}>{[info.conector, info.grupo, info.hasName ? pid : null].filter(Boolean).join(' · ')}</div></div>
          <button type="button" className="btn-action" onClick={onClose} aria-label="Cerrar panel">×</button>
        </div>
        <h3>Datos maestros</h3>
        <dl className="master">
          {dd('Código', pid)}
          {dd('Grupo', info.grupoCodigo !== pid ? info.grupoNombre + ' (' + info.grupoCodigo + ')' : (info.grupo || info.grupoNombre) + ' (sin grupo propio)')}
          {info.tier ? dd('Tier segment', info.tier) : null}
          {dd('País agencia', info.pais)}
          {dd('Región', info.region)}
          {dd('KAM', info.kam)}
          {dd('Director', info.director)}
          {dd('Conector', info.conector)}
        </dl>
        <h3>Venta MTD · {VISTA_NAME[vista]}</h3>
        <div className="mini-kpis">
          {MS.map((k) => (
            <div key={k} className="mini-kpi">
              <div className="dm-group-lbl">{k.toUpperCase()} MTD</div>
              <div className="mv num">{F.money(tot[k].cy)}</div>
              <div className="ms">Año ant. {F.money(tot[k].ly)} <Yoy cy={tot[k].cy} ly={tot[k].ly} /></div>
            </div>
          ))}
        </div>
        <h3>Mix de productos · {S.metric.toUpperCase()}</h3>
        <div className="bl">
          {items.length === 0 && <span className="muted">Sin ventas en la vista seleccionada.</span>}
          {items.map((i) => (
            <React.Fragment key={i.k}>
              <span>{i.k}</span><span className="num">{F.money(i.cy)}</span><Yoy cy={i.cy} ly={i.ly} />
              <div className="bar"><i style={{ width: (i.cy / max) * 100 + '%' }} /></div>
            </React.Fragment>
          ))}
        </div>
        <p className="note">Considera todas las ventas de la agencia en la vista elegida, sin el filtro de producto.</p>
      </aside>
    </>
  );
};

// ---------------------------------------------------------------------------
// Resumen de filtros activos (chips). Se usa en la vista y para contar en el botón "Filtros"
// ---------------------------------------------------------------------------
export function ventaChips(engine, S, patch, headerCountry) {
  if (!engine) return [];
  const out = [];
  const P = engine.periodOf(S);
  if (S.vista !== 'gd') out.push({ text: 'Vista: ' + VISTA_NAME[S.vista], remove: () => patch({ vista: 'gd' }) });
  if (S.comp !== 'budget') out.push({ text: 'Vs ' + COMP[S.comp], remove: () => patch({ comp: 'budget' }) });
  if (!P.mtd) out.push({ text: 'Período: ' + engine.periodText(S, P, false), remove: () => patch({ mDesde: '', mHasta: '' }) });
  if (S.dpais !== 'all') out.push({ text: 'Mercado: ' + paisLabel(S.dpais), remove: () => patch({ dpais: 'all' }) });
  if (S.vdest !== 'all') out.push({ text: 'Destino: ' + DEST_NAME[S.vdest], remove: () => patch({ vdest: 'all' }) });
  if (S.prod !== 'all') out.push({ text: 'Producto: ' + S.prod, remove: () => patch({ prod: 'all' }) });
  if (S.carrito === 'excl' && S.prod === 'all') out.push({ text: 'Sin carrito', remove: () => patch({ carrito: 'incl' }) });
  if (S.ags.length) out.push({ text: S.ags.length === 1 ? 'Agencia: ' + engine.agInfo(S.ags[0]).nombre : S.ags.length + ' agencias', remove: () => patch({ ags: [] }) });
  if (S.kam !== 'all') out.push({ text: 'KAM: ' + (S.kam === '__sin' ? 'Sin KAM' : S.kam), remove: () => patch({ kam: 'all' }) });
  if (S.dir !== 'all') out.push({ text: 'Director: ' + (S.dir === '__sin' ? 'Sin director' : S.dir), remove: () => patch({ dir: 'all' }) });
  if (S.con !== 'all') out.push({ text: 'Conector: ' + (S.con === '__sin' ? 'Sin conector' : S.con), remove: () => patch({ con: 'all' }) });
  if (S.vprovs.length) out.push({ text: S.vprovs.length === 1 ? 'Proveedor: ' + S.vprovs[0] : S.vprovs.length + ' proveedores', remove: () => patch({ vprovs: [] }) });
  if (S.org !== 'yes') out.push({ text: 'Organic: NO', remove: () => patch({ org: 'yes' }) });
  if (S.coi !== 'excl') out.push({ text: 'COI Brasil: Incluir', remove: () => patch({ coi: 'excl' }) });
  return out;
}

// ---------------------------------------------------------------------------
// Vista Venta
// ---------------------------------------------------------------------------
// Pestaña P&L contable (ex sub-pestaña Evolución): mismo marco visual que Venta
export const PnlContableTab = ({ darkMode, children }) => (
  <div className={`vt ${darkMode ? '' : 'vt-light'} vt-page`}><div className="mt-3">{children}</div></div>
);

export const VentaTab = ({ venta, headerCountry, darkMode }) => {
  const { engine, S, patch, reset } = venta;
  const [expanded, setExpanded] = useState({});
  const [agencyOpen, setAgencyOpen] = useState(null);
  const toggle = (k) => setExpanded((e) => ({ ...e, [k]: !e[k] }));

  const eff = useMemo(() => (engine ? { ...S, paises: effectivePaises(engine, headerCountry, S.dpais) } : null), [engine, S, headerCountry]);
  const view = useMemo(() => (engine ? engine.compute(eff) : null), [engine, eff]);

  const shell = (children) => <div className={`vt ${darkMode ? '' : 'vt-light'} vt-page`}>{children}</div>;

  if (!engine) {
    return shell(
      <div className="card"><div className="state-box">
        Sin datos de Venta: el ecosistema todavía no devuelve la clave <b>venta</b> en <code>/html-world/data</code> (daily, venta_mtd, venta_mensual).
      </div></div>
    );
  }
  const P = view.P, s = view.s, S2 = eff, m = S.metric, compName = view.compName;
  const perLbl = P.mtd ? 'MTD' : '· ' + engine.periodText(S2, P, false);
  const mStart = view.mStart;
  const chips = ventaChips(engine, S, patch, headerCountry);
  const ngWhy = s.sel ? 'agencia' : s.pv ? 'proveedor' : 'destino';

  const windows = P.mtd
    ? [['cy', 'MTD', DT.dm(mStart) + ' al ' + DT.dmy(view.corte)], ['ly', 'MTD año anterior', DT.dm(DT.lastYear(mStart)) + ' al ' + DT.dmy(DT.lastYear(view.corte))], ['goal', 'YTD fiscal desde', DT.dmy(engine.meta.fy_desde)]]
    : [['cy', 'Período', engine.periodText(S2, P, false)], ['ly', 'Año anterior', engine.periodText(S2, P, true)], ['goal', 'Metas desde', DT.dmy(engine.meta.fy_desde)]];

  const notes = [];
  if (S.vista === 'ri') notes.push('Reconocimiento (RI): en Hoteles la fecha es el check-in');

  let msg = null;
  if (s.ng) {
    const who = [];
    if (s.sel) who.push(s.sel + (s.sel === 1 ? ' agencia' : ' agencias'));
    if (s.pv) who.push('proveedor ' + (S.vprovs.length === 1 ? S.vprovs[0] : S.vprovs.length + ' proveedores'));
    if (s.dr) who.push('destino ' + DEST_NAME[s.dr]);
    msg = 'Filtrando ' + who.join(' y ') + '. Budget, Run Rate y Forecast no tienen apertura por ' + [s.sel ? 'agencia' : null, s.pv ? 'proveedor' : null, s.dr ? 'destino' : null].filter(Boolean).join(' ni por ') +
      ': se compara solo contra el año anterior' + (P.mtd && s.sel ? ' y la tabla muestra solo el MTD.' : '.') +
      (P.mtd && s.sel && !s.dated ? ' El gráfico diario y el último día (D-1) no se pueden filtrar por agencia (falta daily_agencia).' : '');
  } else if (!view.mtd.covered) {
    msg = 'No hay ' + compName + ' cargado para ' + (P.mtd ? 'el mes en curso' : 'este período') + ' en la vista ' + VISTA_NAME[S.vista] + '. Las comparaciones contra meta figuran como n/d.' + (P.mtd ? '' : ' Las metas existen desde ' + DT.dmy(engine.meta.fy_desde) + '.');
  } else if (!P.mtd && view.mtd.partial) {
    msg = compName + ' existe desde ' + mLabel(view.mtd.gFrom.slice(0, 7)) + ': el cumplimiento compara solo esos meses; Actuals y año anterior usan todo el período.';
  }

  const ch = view.chart;
  const isRatio = S.line === 'ratio';
  const GN = { d: 'diario', w: 'semanal', m: 'mensual' }, UNIT = { d: 'día', w: 'semana', m: 'mes' };
  let chartTitle = '', hint = '';
  if (ch) {
    if (P.mtd) {
      const gname = { d: 'diario · ' + DT.monthLong(view.corte), w: 'semanal · desde el ' + DT.dm(ch.wkFrom), m: 'mensual · desde enero' }[ch.gran];
      chartTitle = METRIC_NAME[m] + ' ' + gname;
      hint = ch.gran === 'd'
        ? 'Barras: real hasta el corte. Para los días que faltan se muestran solo el año anterior' + (s.ng ? '' : ' y la meta') + '.'
        : (ch.gran === 'w' ? 'Las últimas ' + ch.ser.length + ' semanas, de lunes a domingo, desde el ' + DT.dm(ch.wkFrom) + '; la última' : 'Del 1/1 al corte; el último mes') + ' llega hasta el ' + DT.dm(view.corte) +
          (s.ng ? ' (el año anterior se corta en la misma fecha).' : ' (el año anterior y la meta se cortan en la misma fecha).');
    } else {
      chartTitle = METRIC_NAME[m] + ' ' + GN[ch.gran] + ' · ' + engine.periodText(S2, P, false);
      hint = 'Una barra por ' + UNIT[ch.gran] + (ch.gran === 'w' ? ' (lunes a domingo, cortadas en el inicio y el fin del período)' : '') + '.' +
        (P.to === P.cur ? ' El mes en curso llega hasta el ' + DT.dm(view.corte) + ' (su año anterior, hasta el mismo día).' : '') +
        (ch.gran !== 'm' ? ' El año anterior es el mismo día del año pasado.' : '') + (s.ng || !ch.hasGoal ? '' : ' La meta existe desde ' + DT.dmy(engine.meta.fy_desde) + ' y se corta en el corte.');
    }
    if (ch.off) hint = ch.off + '; se muestra por ' + UNIT[ch.gran] + '. ' + hint;
    hint += (isRatio ? ' La línea FVM / GB es el margen real de cada ' + UNIT[ch.gran] + ' con los filtros aplicados.' : '') + ' Tocá una tarjeta para cambiar de métrica.';
  }

  const mode = view.mode;
  const rango = P.mtd ? DT.dm(mStart) + ' al ' + DT.dmy(view.corte) : engine.periodText(S2, P, false) + ' contra ' + engine.periodText(S2, P, true);
  const allOpen = view.table.list.length > 0 && view.table.list.every((c) => !!expanded[c.name] && c.kidList.every((g) => !(g.subs && g.subList.length > 1) || !!expanded[c.name + SEP + g.key]));
  const setAll = (open) => {
    const e = {};
    if (open) view.table.list.forEach((c) => { e[c.name] = true; c.kidList.forEach((g) => { if (g.subs && g.subList.length > 1) e[c.name + SEP + g.key] = true; }); });
    setExpanded(e);
  };

  return shell(
    <>
      <div className="vt-strip" aria-live="polite">
        {windows.map(([k, l, t]) => <span key={k} className={`win ${k}`}><i />{l}<b>{t}</b></span>)}
        <span className="chips" style={{ marginLeft: 'auto' }}>
          <span className="chip chip-info">{VISTA_NAME[S.vista]} · vs {compName}</span>
          {chips.filter((c) => !/^(Vista|Vs )/.test(c.text)).map((c, i) => (
            <span key={i} className="chip"><span title={c.text}>{c.text}</span><button type="button" aria-label={'Quitar ' + c.text} onClick={c.remove}>×</button></span>
          ))}
          {chips.length > 0 && <button type="button" className="linkbtn" onClick={reset}>Limpiar</button>}
        </span>
      </div>

      <div className="grid-cards">
        {view.cards.map((c) => (
          <KpiCard key={c.m} c={c} S={S} compName={compName} perLbl={perLbl} charted={view.charted} ng={s.ng} ngWhy={ngWhy} onPick={(k) => patch({ metric: k })} />
        ))}
      </div>
      {msg && <p className="note card">{msg}</p>}

      {ch ? (
        <div className="mc-card">
          <div className="mc-hdr">
            <span className="mc-title">{chartTitle}</span>
            <span title={ch.off || ''}><Seg value={ch.gran} onChange={(v) => patch({ gran: v })} label="Apertura temporal del gráfico" options={[{ v: 'd', label: 'Días' }, { v: 'w', label: 'Semanas' }, { v: 'm', label: 'Meses' }]} /></span>
            <span className="dm-group-lbl" style={{ marginLeft: 6 }}>Línea</span>
            <Seg value={S.line} onChange={(v) => patch({ line: v })} label="Línea del gráfico" options={[{ v: 'ly', label: 'Año anterior' }, { v: 'ratio', label: 'FVM / GB', title: 'Margen FVM sobre GB del período, eje derecho en %' }]} />
            <div className="mc-leg">
              <span><span className="leg-dot cy" />Real</span>
              {isRatio ? <span><span className="leg-dot ratio" />FVM / GB (eje der.)</span> : <span><span className="leg-dot ly" />Año anterior</span>}
              {ch.hasGoal ? <span><span className="leg-dot goal" />{compName}</span> : null}
            </div>
          </div>
          <p className="hint" style={{ marginTop: 0, marginBottom: 6 }}>{hint}</p>
          <VentaChart ch={ch} m={m} comp={compName} isRatio={isRatio} dark={darkMode} />
        </div>
      ) : null}

      <div className="tcard">
        <div className="card-hdr">
          <div>
            <h3>{(P.mtd ? 'MTD' : engine.periodText(S2, P, false)) + ' por país y ' + (mode === 'ag' ? (S.agrp === 'grp' ? 'grupo de agencias' : 'agencia') : 'producto') + ' · ' + VISTA_NAME[S.vista]}</h3>
            <p className="hint" style={{ marginTop: 2 }}>
              {rango + (s.ng ? (P.mtd ? ' contra año anterior' : '') : (P.mtd ? ' contra ' + compName + ' y año anterior' : ' y contra ' + compName))}. Una tabla por métrica, ordenadas por GB en las tres.
              {S.vshare === 'share' ? ' Peso: cada país sobre el total de la tabla y cada ' + (mode === 'ag' ? (S.agrp === 'grp' ? 'grupo' : 'agencia') : 'producto') + ' sobre su país; la variación es en puntos porcentuales vs el año anterior (sin meta ni % Cumpl.).' : ''}
              {mode === 'ag' ? ' Cada país muestra sus ' + TOP_N + ' mayores agencias y el resto en “Otras”; tocá una agencia para ver su detalle. La meta es por país: el % Cumpl. de las agencias figura como —.' : ''}
            </p>
          </div>
        </div>
        <div className="bk-bar">
          <div className="bk-bar-l">
            <span className="dm-group"><span className="dm-group-lbl">Abrir por</span><Seg value={S.apertura} onChange={(v) => patch({ apertura: v })} label="Abrir cada país por producto o por agencia" options={[{ v: 'prod', label: 'Producto' }, { v: 'ag', label: 'Agencia' }]} /></span>
            {mode === 'ag' && <span className="dm-group"><span className="dm-group-lbl">Ver</span><Seg value={S.agrp} onChange={(v) => patch({ agrp: v })} label="Agencia o grupo" options={[{ v: 'ag', label: 'Agencia' }, { v: 'grp', label: 'Grupo', title: 'Agrupa las agencias por grupo de la cartera' }]} /></span>}
            <span className="dm-group"><span className="dm-group-lbl">Comparar</span><Seg value={S.vshare} onChange={(v) => patch({ vshare: v })} label="Comparación de la tabla" options={[{ v: 'ly', label: 'vs año pasado', title: 'Actuals, meta, % de cumplimiento y variación contra el año anterior' }, { v: 'share', label: 'Peso relativo', title: '% del total del filtro actual y variación del peso en puntos porcentuales' }]} /></span>
          </div>
          <div className="bk-bar-r">
            <button type="button" className="btn-action" onClick={() => setAll(!allOpen)}>{allOpen ? 'Colapsar todo' : 'Expandir todo'}</button>
          </div>
        </div>
        {view.table.list.length === 0
          ? <div className="state-box">Sin ventas para esta selección</div>
          : (
            <div className="mt-grid">
              {MS.map((k) => (
                <div key={k} className="mt-col">
                  <div className="mt-ttl" title={METRIC_NAME[k]}>{k.toUpperCase()}<span>{METRIC_NAME[k]}</span></div>
                  <div className="tw"><MetricTable view={view} engine={engine} S={S} m={k} expanded={expanded} toggle={toggle} openAgency={setAgencyOpen} /></div>
                </div>
              ))}
            </div>
          )}
      </div>
      {agencyOpen && <AgencyPanel engine={engine} pid={agencyOpen} S={S} onClose={() => setAgencyOpen(null)} />}
    </>
  );
};

// ---------------------------------------------------------------------------
// Panel de filtros (dentro del desplegable "Filtros" de la barra)
// ---------------------------------------------------------------------------
const FG = ({ t, children, right }) => (<div className="fg"><div className="fg-t"><span>{t}</span>{right}</div>{children}</div>);

// Filtro de meses (atajos + Desde / Hasta): lo comparten el panel de Resumen y el de Evolución (mismo estado mDesde / mHasta)
const PeriodFG = ({ atajos, from, to, months, disabled, onPeriod, resetLbl, onReset, children }: any) => (
  <FG t="Período" right={resetLbl ? <button type="button" className="linkbtn" onClick={onReset}>{resetLbl}</button> : null}>
    <div className="seg">
      {atajos.map(([l, a, b]) => <button key={l} type="button" aria-pressed={a === from && b === to} disabled={disabled} onClick={() => onPeriod(a, b)}>{l}</button>)}
    </div>
    <div className="fg-row">
      <label><div className="fg-t">Desde</div>
        <select value={from} disabled={disabled} onChange={(e) => onPeriod(e.target.value, to)} aria-label="Mes desde">{months.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
      <label><div className="fg-t">Hasta</div>
        <select value={to} disabled={disabled} onChange={(e) => onPeriod(from, e.target.value)} aria-label="Mes hasta">{months.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
    </div>
    {children}
  </FG>
);

// Panel de filtros de Evolución (P&L contable): país, comparación de las tarjetas y el mismo filtro de meses que Resumen
export const EvolFilterPanel = ({ venta, darkMode, country, countries, onCountry, months, atajos, from, to, defFrom, defTo }: any) => {
  const { S, patch } = venta;
  const setPeriod = (a, b) => {
    if (a > b) { if (b === to) b = a; else a = b; }
    patch({ mDesde: a, mHasta: b });
  };
  const isDef = !S.mDesde && !S.mHasta;
  return (
    <div className={`vt ${darkMode ? '' : 'vt-light'} vt-fp`} style={{ background: 'transparent' }}>
      <div className="fg-row">
        <FG t="País">
          <select value={country} onChange={(e) => onCountry(e.target.value)} aria-label="País">{countries.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        </FG>
        <FG t="Comparar contra">
          <Seg cls="pchip" value={['bgt', 'fc1', 'lrr'].includes(S.evCmp) ? S.evCmp : 'bgt'} onChange={(v) => patch({ evCmp: v })} label="Comparar contra" options={[{ v: 'bgt', label: 'BGT', title: 'Budget' }, { v: 'fc1', label: 'FC1', title: 'Forecast' }, { v: 'lrr', label: 'LRR', title: 'Last Run Rate' }]} />
        </FG>
      </div>
      <PeriodFG atajos={atajos} from={from} to={to} months={months} onPeriod={setPeriod}
        resetLbl={!isDef ? 'YTD cerrado' : null} onReset={() => patch({ mDesde: '', mHasta: '' })} />
    </div>
  );
};

const MultiPick = ({ options, value, onChange, placeholder, noun }) => {
  const [q, setQ] = useState('');
  const nq = norm(q);
  const filtered = useMemo(() => {
    const f = nq ? options.filter((o) => norm(o.nombre + ' ' + o.id + ' ' + (o.sub || '')).includes(nq)) : options;
    return f.slice(0, 60);
  }, [options, nq]);
  const sel = new Set(value);
  return (
    <>
      <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      <div className="ms-list" role="listbox" aria-label={noun}>
        {filtered.length === 0 && <div className="ms-item muted">Sin resultados</div>}
        {filtered.map((o) => (
          <label key={o.id} className="ms-item">
            <input type="checkbox" checked={sel.has(o.id)} onChange={() => onChange(sel.has(o.id) ? value.filter((x) => x !== o.id) : [...value, o.id])} />
            <span>{o.nombre}{o.sub ? <small>{o.sub}</small> : null}</span>
          </label>
        ))}
      </div>
    </>
  );
};

export const VentaFilterPanel = ({ venta, headerCountry, darkMode }) => {
  const { engine, S, patch } = venta;
  if (!engine) return <div className={`vt ${darkMode ? '' : 'vt-light'} vt-fp`}><p className="note">Sin datos de Venta todavía.</p></div>;
  const P = engine.periodOf(S);
  const R = engine.ranges();
  const months = engine.monthsList();
  const perOff = !engine.hasMonthly;
  const setPeriod = (from, to) => {
    if (from > to) { if (to === P.to) to = from; else from = to; }
    patch({ mDesde: from, mHasta: to });
  };
  const atajos = [['mtd', 'Mes en curso'], ['fy', 'YTD fiscal'], ['ytd', 'Año ' + engine.curMonth().slice(0, 4)], ['y1', 'Año ' + (+engine.curMonth().slice(0, 4) - 1)], ['l12', 'Últimos 12 m']];
  const paisOpts = paisesDeEncabezado(engine, headerCountry);
  const agOpts = engine.V.agOpts.filter((o) => engine.agPass(o.pid)).map((o) => ({ id: o.pid, nombre: o.nombre, sub: o.sub }));
  const kamOpts = engine.V.kams.filter((o) => S.dir === 'all' || engine.kamOfDir(o.k, S.dir));
  const lbl = (v, none, txt) => (v === none ? txt : v);
  return (
    <div className={`vt ${darkMode ? '' : 'vt-light'} vt-fp`} style={{ background: 'transparent' }}>
      <div className="fg-row">
        <FG t="Vista">
          <Seg cls="pchip" value={S.vista} onChange={(v) => patch({ vista: v })} label="Vista" options={[{ v: 'gd', label: 'Gestión (GD)', title: 'Fecha de gestión (reserva)' }, { v: 'ri', label: 'Reconocimiento (RI)', title: 'Fecha de reconocimiento; en Hoteles, el check-in' }]} />
        </FG>
        <FG t="Comparar contra">
          <Seg cls="pchip" value={S.comp} onChange={(v) => patch({ comp: v })} label="Comparar contra" options={[{ v: 'budget', label: 'BGT', title: 'Budget' }, { v: 'runrate', label: 'RR', title: 'Run Rate' }, { v: 'forecast', label: 'FC1', title: 'Forecast' }]} />
        </FG>
      </div>
      <PeriodFG atajos={atajos.map(([k, l]) => [l, R[k][0], R[k][1]])} from={P.from} to={P.to} months={months} disabled={perOff} onPeriod={setPeriod}
        resetLbl={!P.mtd ? 'Mes en curso' : null} onReset={() => patch({ mDesde: '', mHasta: '' })}>
        {perOff && <p className="note">Falta venta_mensual: solo está el mes en curso.</p>}
      </PeriodFG>
      <div className="fg-row">
        <FG t="Mercado">
          <select value={S.dpais} onChange={(e) => patch({ dpais: e.target.value })} aria-label="Mercado">
            <option value="all">{headerCountry && headerCountry !== 'Total' ? 'Todo ' + headerCountry : 'Todos'}</option>
            {paisOpts.map((p) => <option key={p} value={p}>{paisLabel(p)}</option>)}
          </select>
        </FG>
        <FG t="Destino">
          <select value={S.vdest} disabled={!engine.D.hasDest} onChange={(e) => patch({ vdest: e.target.value })} aria-label="Destino" title="Región del país destino del producto">
            <option value="all">Todos</option><option value="LATAM">LATAM</option><option value="Global">Fuera de LATAM</option>
          </select>
        </FG>
      </div>
      <FG t="Producto">
        <select value={S.prod} onChange={(e) => patch({ prod: e.target.value })} aria-label="Producto">
          <option value="all">Todos</option>{engine.D.prods.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </FG>
      {venta.viajeDisponible && (
        <FG t="Venta nacional / internacional">
          <Seg value={venta.viaje} onChange={(v) => venta.setViaje(v)} label="Venta nacional o internacional" disabled={venta.viajeCargando}
            options={[{ v: '', label: 'Todas' }, { v: 'Nac', label: 'Nacional' }, { v: 'Int', label: 'Internacional' }]} />
          {venta.viajeCargando && <p className="hint">Cargando…</p>}
          {venta.viajeError && <p className="hint" style={{ color: '#f87171' }}>No se pudo filtrar: {venta.viajeError}</p>}
        </FG>
      )}
      <FG t="Carrito (Packages General)">
        <Seg value={S.prod !== 'all' ? 'incl' : S.carrito} onChange={(v) => patch({ carrito: v })} label="Incluir o excluir el carrito" disabled={S.prod !== 'all'}
          options={[{ v: 'incl', label: 'Incluir' }, { v: 'excl', label: 'Excluir' }]} />
      </FG>
      <FG t={'Agencia' + (S.ags.length ? ' · ' + S.ags.length + ' elegidas' : '')} right={S.ags.length ? <button type="button" className="linkbtn" onClick={() => patch({ ags: [] })}>Quitar</button> : null}>
        <MultiPick options={agOpts} value={S.ags} onChange={(v) => patch({ ags: v })} placeholder="Buscar agencia, código, grupo, KAM o conector…" noun="agencias" />
      </FG>
      <div className="fg-row">
        <FG t="KAM">
          <select value={S.kam} onChange={(e) => patch({ kam: e.target.value })} aria-label="KAM">
            <option value="all">Todos los KAM</option>
            {kamOpts.map((o) => <option key={o.k} value={o.k}>{lbl(o.k, '__sin', 'Sin KAM')} ({o.n})</option>)}
          </select>
        </FG>
        <FG t="Director">
          <select value={S.dir} disabled={!engine.V.hasDir} onChange={(e) => patch({ dir: e.target.value })} aria-label="Director">
            <option value="all">Todos los directores</option>
            {engine.V.dirs.map((o) => <option key={o.k} value={o.k}>{lbl(o.k, '__sin', 'Sin director')} ({o.n})</option>)}
          </select>
        </FG>
      </div>
      <FG t="Conector">
        <select value={S.con} disabled={!engine.V.hasCon} onChange={(e) => patch({ con: e.target.value })} aria-label="Conector">
          <option value="all">Todos los conectores</option>
          {engine.V.cons.map((o) => <option key={o.k} value={o.k}>{lbl(o.k, '__sin', 'Sin conector')} ({o.n})</option>)}
        </select>
      </FG>
      <FG t={'Proveedor' + (S.vprovs.length ? ' · ' + S.vprovs.length : '')} right={S.vprovs.length ? <button type="button" className="linkbtn" onClick={() => patch({ vprovs: [] })}>Quitar</button> : null}>
        {engine.D.hasProv
          ? (
            <div className="seg">
              {engine.D.provOpts.map((o) => (
                <button key={o.id} type="button" title={o.sub} aria-pressed={S.vprovs.includes(o.id)}
                  onClick={() => patch({ vprovs: S.vprovs.includes(o.id) ? S.vprovs.filter((x) => x !== o.id) : [...S.vprovs, o.id] })}>{o.nombre}</button>
              ))}
            </div>
          )
          : <p className="note">Los datos todavía no traen el proveedor.</p>}
      </FG>
      <div className="fg-row">
        <FG t="Organic">
          <Seg cls="pchip" value={S.org} onChange={(v) => patch({ org: v })} label="Organic" disabled={!engine.hasOrg || S.comp === 'runrate'} options={[{ v: 'no', label: 'NO', title: 'USD nominales' }, { v: 'yes', label: 'YES', title: 'Actuals a TC Budget (sin el efecto del tipo de cambio). No aplica con Run Rate' }]} />
          {!engine.hasOrg && <p className="note">Falta ajustes (tipos de cambio): sin Organic.</p>}
        </FG>
        <FG t="COI Brasil">
          <Seg cls="pchip" value={S.coi} onChange={(v) => patch({ coi: v })} label="COI Brasil" disabled={!engine.hasCoi} options={[{ v: 'excl', label: 'Excluir', title: 'FVM ex COI Brasil' }, { v: 'incl', label: 'Incluir', title: 'FVM completo de Brasil' }]} />
          {!engine.hasCoi && <p className="note">Falta ajustes (COI): sin ajuste.</p>}
        </FG>
      </div>
    </div>
  );
};

// Filtros principales de Venta en la barra fija (el resto queda en "Más filtros")
export const VentaQuickBar = ({ venta, darkMode }) => {
  const { engine, S, patch } = venta;
  if (!engine) return null;
  const P = engine.periodOf(S);
  const R = engine.ranges();
  const atajos = [['mtd', 'Mes en curso'], ['fy', 'YTD fiscal'], ['ytd', 'Año ' + engine.curMonth().slice(0, 4)], ['y1', 'Año ' + (+engine.curMonth().slice(0, 4) - 1)], ['l12', 'Últimos 12 m']];
  const actual = atajos.find(([k]) => R[k][0] === P.from && R[k][1] === P.to);
  const kamOpts = engine.V.kams.filter((o) => S.dir === 'all' || engine.kamOfDir(o.k, S.dir));
  return (
    <>
      <QSeg label="Vista" value={S.vista} onChange={(v) => patch({ vista: v })} darkMode={darkMode}
        options={[{ value: 'gd', label: 'GD', title: 'Gestión: fecha de reserva' }, { value: 'ri', label: 'RI', title: 'Reconocimiento: fecha de consumo' }]} />
      <QSeg label="Vs" value={S.comp} onChange={(v) => patch({ comp: v })} darkMode={darkMode}
        options={[{ value: 'budget', label: 'BGT' }, { value: 'runrate', label: 'RR' }, { value: 'forecast', label: 'FC1' }]} />
      <QSelect label="Período" darkMode={darkMode} disabled={!engine.hasMonthly} value={actual ? actual[0] : 'custom'}
        onChange={(k) => { if (k !== 'custom') patch({ mDesde: R[k][0], mHasta: R[k][1] }); }}
        options={[...(actual ? [] : [{ value: 'custom', label: 'Personalizado' }]), ...atajos.map(([k, l]) => ({ value: k, label: l }))]} />
      <QSelect label="Producto" darkMode={darkMode} value={S.prod} defaultValue="all" onChange={(v) => patch({ prod: v })}
        options={[{ value: 'all', label: 'Todos' }, ...engine.D.prods.map((p) => ({ value: p, label: p }))]} />
      <QSelect label="KAM" darkMode={darkMode} value={S.kam} defaultValue="all" onChange={(v) => patch({ kam: v })}
        options={[{ value: 'all', label: 'Todos' }, ...kamOpts.map((o) => ({ value: o.k, label: o.k === '__sin' ? 'Sin KAM' : o.k }))]} />
    </>
  );
};

// Cantidad de filtros de Venta activos (para el contador del botón "Filtros")
export const ventaActiveCount = (engine, S, patch, headerCountry) => ventaChips(engine, S, patch, headerCountry).length;

// Piezas de presentación que reutiliza la pestaña Producto (Producto.tsx)
export { F, Yoy, Pp, Seg, FG, MultiPick };
