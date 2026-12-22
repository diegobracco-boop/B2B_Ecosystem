// Pestaña "Producto" del tablero HTML: los 7 productos del canal (Hoteles, Flights, Dest. Serv., Cars, Insurance, Vacation Rentals, Packages General).
// Un selector compacto con GB, peso y variación de cada uno; al elegir uno se ven sus rankings Top 10 con filtros cruzados. Todos los filtros viven en
// el desplegable "Filtros" y en la barra de texto; acá no hay barra de filtros. El cálculo está en productoCore.js (sin React).
import React, { useState, useMemo, useCallback } from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import './producto.css';
import { F, Yoy, Pp, Seg, FG, MultiPick } from './Venta.tsx';
import { QSelect, QSeg } from './QuickBar.tsx';
import {
  createProductoEngine, DEFAULT_PSTATE, METRIC_NAME, VISTA_NAME, PROD_NAME, TOP, TOP_MORE, NO_KAM, NO_CON, NO_DIR,
  productoChips, parseProductoQuery, paisLabel, mesLbl,
} from './productoCore.js';

export { parseProductoQuery, productoChips };

// ---------------------------------------------------------------------------
// Data: la entrega el server en GET /html-world/data → `producto` = { actual (mes en curso, MTD), meses_idx, meses: { producto_mes_N: mes cerrado } }
// ---------------------------------------------------------------------------
export const productoStore: any = { raw: null, idx: null, months: {} };

export const setProductoRaw = (p) => {
  const a = p && p.actual;
  const ok = !!(a && a.hoteles && a.dic && a.meta);
  productoStore.raw = ok ? a : null;
  productoStore.idx = ok ? p.meses_idx || null : null;
  productoStore.months = {};
  if (!ok) return;
  Object.keys(p.meses || {}).forEach((k) => { if (p.meses[k] && p.meses[k].hoteles) productoStore.months[k] = p.meses[k]; });
};

// ---------------------------------------------------------------------------
// Estado de filtros (compartido entre la barra de filtros, el desplegable y la vista)
// ---------------------------------------------------------------------------
export function useProducto(ventaEngine) {
  const engine = useMemo(() => (productoStore.raw ? createProductoEngine(productoStore, ventaEngine) : null), [ventaEngine]);
  const [S, setS] = useState(DEFAULT_PSTATE);
  const patch = useCallback((p) => setS((cur) => (engine ? engine.patchState(cur, p) : { ...cur, ...p })), [engine]);
  const reset = useCallback(() => setS((cur) => ({ ...DEFAULT_PSTATE, metric: cur.metric, pprod: cur.pprod })), []);
  return { engine, S, patch, reset };
}

// Cantidad de filtros del panel activos (para el contador del botón "Filtros")
export const productoActiveCount = (producto) => (producto && producto.engine ? productoChips(producto.engine, producto.S, producto.patch).length : 0);

// ---------------------------------------------------------------------------
// Selector de productos y ranking (barra fina bajo cada renglón = peso relativo dentro de la lista)
// ---------------------------------------------------------------------------
const Picker = ({ products, prod, onPick }: any) => (
  <div className="pp" role="group" aria-label="Producto">
    {products.map((p) => (
      <button key={p.id} type="button" className={'pp-i' + (p.id === prod ? ' on' : '')} aria-pressed={p.id === prod} disabled={!p.has} title={p.name + ': ' + F.moneyFull(p.cy)} onClick={() => onPick(p.id)}>
        <span className="pp-n">{p.name}</span>
        <span className="pp-v num">{F.money(p.cy)}</span>
        <span className="pp-s num">
          <span>{F.pctShare(p.share)}</span>
          {!p.ly ? <span className="muted">—</span> : p.noBase ? <span className="yoy neu" title={'El año anterior fue mínimo (' + F.moneyFull(p.ly) + '): la variación no es representativa'}>nuevo</span> : <Yoy cy={p.cy} ly={p.ly} />}
        </span>
      </button>
    ))}
  </div>
);

const RankRow = ({ it, share, max, onClick }: any) => {
  const vc = share ? it.sc || 0 : it.cy || 0;
  const title = it.label + ': ' + F.moneyFull(it.cy) + ' · ' + F.pctShare(it.sc) + ' del total' + (it.noYoy ? '' : ' (año anterior ' + F.moneyFull(it.ly) + ')');
  const body = (
    <>
      <span className="rk-name">
        <b title={it.label}>{it.label}{it.flag ? <span className="bl-flag" title={it.flagTitle || ''}>{it.flag}</span> : null}</b>
        {it.sub ? <small title={it.sub}>{it.sub}</small> : null}
      </span>
      <span className="rk-v num">{share ? F.pctShare(it.sc) : F.money(it.cy)}</span>
      <span className="rk-s num">{share ? '' : F.pctShare(it.sc)}</span>
      <span className="rk-y">{it.noYoy ? null : share ? <Pp sc={it.sc} sl={it.sl} hasBase={it.sl > 0} /> : <Yoy cy={it.cy} ly={it.ly} />}</span>
      <i className="rk-bar" style={{ width: Math.max(0, Math.min(100, (vc / max) * 100)).toFixed(2) + '%' }} />
    </>
  );
  const cls = 'rk-row' + (it.active ? ' active' : '') + (it.rest ? ' rest' : '');
  return onClick
    ? <button type="button" className={cls} aria-pressed={!!it.active} title={title} onClick={() => onClick(it)}>{body}</button>
    : <div className={cls} title={title}>{body}</div>;
};

const Rank = ({ spec, share, more, setMore, onPick }: any) => {
  const lim = more ? TOP_MORE : TOP;
  let items = spec.items.slice(0, lim);
  const act = spec.items.find((x) => x.active);
  if (act && !items.includes(act)) items = [...items, act];
  let max = 0;
  [...items, ...(spec.rest ? [spec.rest] : []), ...(spec.extra ? [spec.extra] : [])].forEach((it) => { max = Math.max(max, share ? it.sc || 0 : it.cy || 0); });
  if (max <= 0) max = 1;
  return (
    <div className="card rk">
      <h3>{spec.title}</h3>
      {items.length || spec.rest ? (
        <div className="rk-list">
          {items.map((it) => <RankRow key={it.key} it={it} share={share} max={max} onClick={(x) => onPick(spec.field, x.key)} />)}
          {spec.rest ? <RankRow it={spec.rest} share={share} max={max} onClick={null} /> : null}
          {spec.extra ? <RankRow it={spec.extra} share={share} max={max} onClick={null} /> : null}
        </div>
      ) : <div className="bl-empty">Sin ventas para esta selección.</div>}
      {spec.total > TOP && (
        <div className="bl-more">
          <button type="button" className="linkbtn" onClick={() => setMore(spec.id)}>{more ? 'Ver menos' : 'Ver más (' + Math.min(spec.total, TOP_MORE) + ' de ' + spec.total + ')'}</button>
        </div>
      )}
    </div>
  );
};

// Torta (donut) de una dimensión categórica chica: tipo de tarifa y proveedor (gateway). Click en una porción o en un renglón = filtro cruzado.
const DONUT_COLORS = ['#6366f1', '#22d3ee', '#f59e0b', '#10b981', '#ec4899', '#a78bfa', '#f97316', '#84cc16', '#38bdf8', '#e879f9'];
const Donut = ({ spec, share, onPick }: any) => {
  const rows = [...spec.items, ...(spec.rest ? [spec.rest] : [])];
  const data = rows.filter((r) => r.cy > 0).map((r) => ({ ...r, value: r.cy }));
  const colorOf = (r) => (r.rest ? '#64748b' : DONUT_COLORS[Math.max(0, spec.items.findIndex((x) => x.key === r.key)) % DONUT_COLORS.length]);
  const anyActive = spec.items.some((x) => x.active);
  return (
    <div className="card dnut">
      <h3>{spec.title}</h3>
      {!data.length ? <div className="bl-empty">Sin ventas para esta selección.</div> : (
        <div className="dnut-body">
          <div className="dnut-chart">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="label" innerRadius="58%" outerRadius="92%" paddingAngle={1} stroke="none" isAnimationActive={false}
                  onClick={(d) => { if (d && !d.rest) onPick(spec.field, d.key); }}>
                  {data.map((r) => <Cell key={r.key} fill={colorOf(r)} fillOpacity={anyActive && !r.active ? 0.3 : 1} cursor={r.rest ? 'default' : 'pointer'} />)}
                </Pie>
                <Tooltip formatter={(v, n, it) => [F.moneyFull(v) + ' · ' + F.pctShare(it.payload.sc) + (it.payload.noYoy ? '' : ' · ' + (it.payload.ly > 0 ? (((it.payload.cy / it.payload.ly) - 1) * 100 >= 0 ? '+' : '') + (((it.payload.cy / it.payload.ly) - 1) * 100).toFixed(1) + '% vs LY' : 'sin LY')), n]} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="dnut-leg">
            {rows.map((it) => (
              <button key={it.key} type="button" className={'dnut-row' + (it.active ? ' active' : '') + (it.rest ? ' rest' : '')} disabled={!!it.rest} aria-pressed={!!it.active}
                title={it.label + ': ' + F.moneyFull(it.cy) + ' · ' + F.pctShare(it.sc) + ' del total' + (it.noYoy ? '' : ' (año anterior ' + F.moneyFull(it.ly) + ')')}
                onClick={() => onPick(spec.field, it.key)}>
                <i style={{ background: colorOf(it) }} />
                <span className="dnut-n">{it.label}</span>
                <span className="num dnut-v">{share ? F.pctShare(it.sc) : F.money(it.cy)}</span>
                <span className="num dnut-s">{share ? '' : F.pctShare(it.sc)}</span>
                <span className="dnut-y">{it.noYoy ? null : share ? <Pp sc={it.sc} sl={it.sl} hasBase={it.sl > 0} /> : <Yoy cy={it.cy} ly={it.ly} />}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Vista Producto
// ---------------------------------------------------------------------------
export const ProductoTab = ({ producto, darkMode }) => {
  const { engine, S, patch, reset } = producto;
  const [more, setMoreS] = useState({});
  const setMore = (id) => setMoreS((m) => ({ ...m, [id]: !m[id] }));
  const view = useMemo(() => (engine ? engine.compute(S) : null), [engine, S]);
  const shell = (children) => <div className={`vt ${darkMode ? '' : 'vt-light'} vt-page`}>{children}</div>;

  if (!engine) {
    return shell(
      <div className="card"><div className="state-box">
        Sin datos de Producto: el ecosistema todavía no devuelve la clave <b>producto</b> en <code>/html-world/data</code>.
      </div></div>
    );
  }

  const m = S.metric, share = S.pshare === 'share';
  const panel = productoChips(engine, S, patch);
  const pick = (field, key) => patch({ [field]: S[field] === key ? null : key });
  const anyChip = panel.length > 0 || view.cross.length > 0;

  return shell(
    <>
      <div className="vt-strip" aria-live="polite" style={{ flexWrap: 'wrap', rowGap: 10, border: '2px solid #6366f1' }}>
        {view.windows.map(([k, l, t]) => <span key={k} className={`win ${k}`}><i />{l}<b>{t}</b></span>)}
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginLeft: 12 }}>
          <b style={{ fontSize: 14 }}>📦 Packages</b>
          <Seg value={S.pkg} onChange={(v) => patch({ pkg: v })} label="Packages" options={[
            { v: false, label: 'Aparte', title: 'Packages General se muestra como un producto más' },
            { v: true, label: 'Sumar a cada producto', title: 'Suma a Hoteles, Flights, Dest. Serv., Cars, Insurance y Vacation Rentals su parte dentro de Packages General (Hoteles + Hoteles en paquetes, etc.)' }]} />
          <Seg value={S.org} onChange={(v) => patch({ org: v })} label="Organic" disabled={!engine.hasOrg} options={[{ v: 'yes', label: 'Organic: SÍ', title: 'Actuals a TC Budget' }, { v: 'no', label: 'Organic: NO', title: 'USD nominales' }]} />
        </span>
        <span className="chips" style={{ marginLeft: 'auto' }}>          <span className="chip chip-info">{VISTA_NAME[S.vista]} · {METRIC_NAME[m]}</span>
          {panel.filter((c) => !/^(Vista|Métrica)/.test(c.text)).map((c, i) => (
            <span key={'p' + i} className="chip"><span title={c.text}>{c.text}</span><button type="button" aria-label={'Quitar ' + c.text} onClick={c.remove}>×</button></span>
          ))}
          {view.cross.map((c) => (
            <span key={c.field} className="chip"><span title={c.label + ': ' + c.value}>{c.label}: {c.value}</span><button type="button" aria-label={'Quitar ' + c.label + ': ' + c.value} onClick={() => patch({ [c.field]: null })}>×</button></span>
          ))}
          {anyChip && <button type="button" className="linkbtn" onClick={reset}>Limpiar</button>}
        </span>
      </div>

      <Picker products={view.products} prod={view.prod} onPick={(id) => patch({ pprod: id })} />

      <div className="sec-row">
        <h2 className="sec-title">{PROD_NAME[view.prod]}</h2>
        <Seg value={S.pshare} onChange={(v) => patch({ pshare: v })} label="Comparación de los rankings" options={[
          { v: 'ly', label: 'vs LY', title: 'vs LY (año anterior): valor y variación contra el mismo período del año anterior' },
          { v: 'share', label: 'Peso relativo', title: '% del total del filtro actual y variación del peso en puntos porcentuales' }]} />
      </div>

      {view.empty
        ? <div className="card"><div className="state-box">{view.empty}</div></div>
        : (
          <div className={view.lists.length === 2 ? 'cols2' : 'cols3'}>
            {view.lists.map((spec) => <Rank key={spec.id} spec={spec} share={share} more={!!more[spec.id]} setMore={setMore} onPick={pick} />)}
          </div>
        )}
      {!view.empty && view.donuts && view.donuts.length > 0 && (
        <div className={view.donuts.length === 1 ? 'cols1' : 'cols2'} style={{ marginTop: 16 }}>
          {view.donuts.map((spec) => <Donut key={spec.id} spec={spec} share={share} onPick={pick} />)}
        </div>
      )}
    </>
  );
};

// ---------------------------------------------------------------------------
// Panel de filtros (dentro del desplegable "Filtros" de la barra)
// ---------------------------------------------------------------------------
export const ProductoFilterPanel = ({ producto, darkMode }) => {
  const { engine, S, patch } = producto;
  const opt = useMemo(() => (engine ? engine.options(S) : null), [engine, S.mes]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!engine || !opt) return <div className={`vt ${darkMode ? '' : 'vt-light'} vt-fp`}><p className="note">Sin datos de Producto todavía.</p></div>;
  const M = engine.master;
  const lbl = (v, none, txt) => (v === none ? txt : v);
  const agOpts = engine.agOpts(S).map((o) => ({ id: o.pid, nombre: o.nombre, sub: o.sub }));
  const kamOpts = engine.kamOpts(S);
  const hotelsOn = S.pprod === 'hotels' || S.pcads.length > 0 || S.hots.length > 0 || S.exclInd;   // cadenas y hoteles solo aplican a Hoteles
  return (
    <div className={`vt ${darkMode ? '' : 'vt-light'} vt-fp`} style={{ background: 'transparent' }}>
      <FG t="Producto">
        <select value={S.pprod} onChange={(e) => patch({ pprod: e.target.value })} aria-label="Producto">
          {opt.productos.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </FG>
      <div className="fg-row">
        <FG t="Vista">
          <Seg cls="pchip" value={S.vista} onChange={(v) => patch({ vista: v })} label="Vista" options={[{ v: 'gd', label: 'Gestión (GD)', title: 'Fecha de gestión (reserva)' }, { v: 'ri', label: 'Reconocimiento (RI)', title: 'Fecha de reconocimiento; en Hoteles, el check-in' }]} />
        </FG>
        <FG t="Métrica">
          <Seg cls="pchip" value={S.metric} onChange={(v) => patch({ metric: v })} label="Métrica" options={[{ v: 'gb', label: 'GB', title: 'Gross Bookings' }, { v: 'nr', label: 'NR', title: 'Net Revenue' }, { v: 'fvm', label: 'FVM' }]} />
        </FG>
      </div>
      <div className="fg-row">
        <FG t="Organic">
          <Seg cls="pchip" value={S.org} onChange={(v) => patch({ org: v })} label="Organic" disabled={!engine.hasOrg} options={[{ v: 'no', label: 'NO', title: 'USD nominales' }, { v: 'yes', label: 'YES', title: 'Actuals a TC Budget (sin el efecto del tipo de cambio)' }]} />
        </FG>
        <FG t="Packages">
          <Seg cls="pchip" value={S.pkg} onChange={(v) => patch({ pkg: v })} label="Packages" options={[{ v: false, label: 'Aparte', title: 'Packages General se muestra como un producto más' }, { v: true, label: 'Sumar a cada producto', title: 'Suma a Hoteles, Flights, Dest. Serv., Cars, Insurance y Vacation Rentals su parte dentro de Packages General (Hoteles + Hoteles en paquetes, etc.)' }]} />
        </FG>
      </div>
      <FG t="Mes">
        <select value={S.mes} onChange={(e) => patch({ mes: e.target.value })} aria-label="Mes" title="El mes en curso llega al corte; un mes cerrado va completo contra el mismo mes completo del año anterior">
          {opt.meses.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </FG>
      <div className="fg-row">
        <FG t="Mercado">
          <select value={S.ppais} onChange={(e) => patch({ ppais: e.target.value })} aria-label="Mercado">
            <option value="all">Todos</option>
            {opt.paises.map((p) => <option key={p} value={p}>{paisLabel(p)}</option>)}
          </select>
        </FG>
        <FG t="Mercado destino">
          <select value={S.pdest} onChange={(e) => patch({ pdest: e.target.value })} aria-label="Mercado destino" title="País destino del producto">
            <option value="all">Todos</option>
            {opt.destinos.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </FG>
      </div>
      <FG t={'Agencia' + (S.ags.length ? ' · ' + S.ags.length + ' elegidas' : '')} right={S.ags.length ? <button type="button" className="linkbtn" onClick={() => patch({ ags: [] })}>Quitar</button> : null}>
        <MultiPick options={agOpts} value={S.ags} onChange={(v) => patch({ ags: v })} placeholder="Buscar agencia o código…" noun="agencias" />
      </FG>
      <div className="fg-row">
        <FG t="KAM">
          <select value={S.kam} onChange={(e) => patch({ kam: e.target.value })} aria-label="KAM">
            <option value="all">Todos los KAM</option>
            {kamOpts.map((o) => <option key={o.k} value={o.k}>{lbl(o.k, NO_KAM, 'Sin KAM')} ({o.n})</option>)}
          </select>
        </FG>
        <FG t="Director">
          <select value={S.dir} disabled={!M.hasDir} onChange={(e) => patch({ dir: e.target.value })} aria-label="Director">
            <option value="all">Todos los directores</option>
            {M.dirs.map((o) => <option key={o.k} value={o.k}>{lbl(o.k, NO_DIR, 'Sin director')} ({o.n})</option>)}
          </select>
        </FG>
      </div>
      {engine.hasCon || S.con !== 'all' ? (
        <FG t="Conector">
          <select value={S.con} disabled={!M.hasCon} onChange={(e) => patch({ con: e.target.value })} aria-label="Conector">
            <option value="all">Todos los conectores</option>
            {M.cons.map((o) => <option key={o.k} value={o.k}>{lbl(o.k, NO_CON, 'Sin conector')} ({o.n})</option>)}
          </select>
        </FG>
      ) : null}
      {hotelsOn ? <>
      <FG t={'Cadena' + (S.pcads.length ? ' · ' + S.pcads.length : '')} right={S.pcads.length ? <button type="button" className="linkbtn" onClick={() => patch({ pcads: [] })}>Quitar</button> : null}>
        <MultiPick options={opt.cadenas} value={S.pcads} onChange={(v) => patch({ pcads: v })} placeholder="Buscar cadena…" noun="cadenas" />
      </FG>
      <FG t={'Hotel' + (S.hots.length ? ' · ' + S.hots.length : '')} right={S.hots.length ? <button type="button" className="linkbtn" onClick={() => patch({ hots: [] })}>Quitar</button> : null}>
        <MultiPick options={opt.hoteles} value={S.hots} onChange={(v) => patch({ hots: v })} placeholder="Buscar hotel, cadena o ciudad…" noun="hoteles" />
      </FG>
      <FG t="Cadenas">
        <Seg cls="pchip" value={S.exclInd} onChange={(v) => patch({ exclInd: v })} label="Independientes" options={[
          { v: false, label: 'Incluir “Independientes”', title: 'Los hoteles sin cadena se agrupan como “Independientes” y suelen ser ~50% del GB' },
          { v: true, label: 'Excluir “Independientes”', title: 'Los hoteles sin cadena se agrupan como “Independientes” y suelen ser ~50% del GB' }]} />
      </FG>
      </> : null}
    </div>
  );
};

// Filtros principales de Producto en la barra fija (el resto queda en "Más filtros")
export const ProductoQuickBar = ({ producto, darkMode }) => {
  const { engine, S, patch } = producto;
  const opt = useMemo(() => (engine ? engine.options(S) : null), [engine, S.mes]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!engine || !opt) return null;
  const kamOpts = engine.kamOpts(S);
  return (
    <>
      <QSelect label="Producto" darkMode={darkMode} value={S.pprod} onChange={(v) => patch({ pprod: v })} options={opt.productos.map((o) => ({ value: o.value, label: o.label }))} />
      <QSeg label="Vista" value={S.vista} onChange={(v) => patch({ vista: v })} darkMode={darkMode}
        options={[{ value: 'gd', label: 'GD', title: 'Gestión: fecha de reserva' }, { value: 'ri', label: 'RI', title: 'Reconocimiento' }]} />
      <QSeg label="Métrica" value={S.metric} onChange={(v) => patch({ metric: v })} darkMode={darkMode}
        options={[{ value: 'gb', label: 'GB' }, { value: 'nr', label: 'NR' }, { value: 'fvm', label: 'FVM' }]} />
      <QSelect label="Mes" darkMode={darkMode} value={S.mes} onChange={(v) => patch({ mes: v })} options={opt.meses.map((o) => ({ value: o.value, label: o.label }))} />
      <QSelect label="Mercado" darkMode={darkMode} value={S.ppais} defaultValue="all" onChange={(v) => patch({ ppais: v })}
        options={[{ value: 'all', label: 'Todos' }, ...opt.paises.map((p) => ({ value: p, label: paisLabel(p) }))]} />
      <QSelect label="KAM" darkMode={darkMode} value={S.kam} defaultValue="all" onChange={(v) => patch({ kam: v })}
        options={[{ value: 'all', label: 'Todos' }, ...kamOpts.map((o) => ({ value: o.k, label: o.k === NO_KAM ? 'Sin KAM' : o.k }))]} />
    </>
  );
};
