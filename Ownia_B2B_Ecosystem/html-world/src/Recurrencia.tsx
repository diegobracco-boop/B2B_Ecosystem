// Pestaña "Recurrencia" del tablero HTML: KR "Accelerate Recurrence" = agencias que compran al menos 3 de las últimas 4 semanas comerciales.
// Minimalista, mismo look que Venta / Producto (.vt). Todos los filtros viven en el desplegable "Filtros" y en la barra de texto; acá no hay barra de filtros.
// El cálculo está en recurrenciaCore.js (sin React); acá solo la presentación, el panel de filtros y el estado.
import React, { useState, useMemo, useCallback } from 'react';
import { ResponsiveContainer, ComposedChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList } from 'recharts';
import './recurrencia.css';
import { F, Seg, FG, MultiPick } from './Venta.tsx';
import { QSelect, QSeg } from './QuickBar.tsx';
import {
  createRecurrenciaEngine, DEFAULT_RSTATE, CORTES, CORTE_NAME, ESTADO_NAME, ORDEN_NAME, PAGE, NO_KAM, NO_DIR,
  recurrenciaChips, parseRecurrenciaQuery, semLbl, mesLbl,
} from './recurrenciaCore.js';

export { parseRecurrenciaQuery, recurrenciaChips };

// ---------------------------------------------------------------------------
// Data: la entrega el server en GET /html-world/data → `recurrencia` { agencias, serie, targets }
// ---------------------------------------------------------------------------
export const recurrenciaStore: any = { raw: null };
export const setRecurrenciaRaw = (r) => {
  recurrenciaStore.raw = r && r.agencias && Array.isArray(r.agencias.rows) && Array.isArray(r.agencias.cortes) && r.agencias.cortes.length === 3 ? r : null;
};

export function useRecurrencia() {
  const engine = useMemo(() => (recurrenciaStore.raw ? createRecurrenciaEngine(recurrenciaStore.raw) : null), []);
  const [S, setS] = useState(DEFAULT_RSTATE);
  const patch = useCallback((p) => setS((cur) => (engine ? engine.patchState(cur, p) : { ...cur, ...p })), [engine]);
  const reset = useCallback(() => setS((cur) => ({ ...DEFAULT_RSTATE, orden: cur.orden })), []);
  return { engine, S, patch, reset };
}

export const recurrenciaActiveCount = (rc) => (rc && rc.engine ? recurrenciaChips(rc.engine, rc.S, rc.patch).length : 0);

// semáforo por cumplimiento: ≥100% verde, 80–99,99% ámbar, <80% rojo
const semCls = (r) => (r >= 1 ? 'st-good' : r >= 0.8 ? 'st-warn' : 'st-bad');
const semVar = (r) => (r >= 1 ? 'var(--success)' : r >= 0.8 ? 'var(--cumpl-mid)' : 'var(--danger)');
const Cumpl = ({ r }) => (r === null || r === undefined || !Number.isFinite(r) ? <span className="muted">—</span> : <span className={`yoy ${semCls(r)}`} title="% de cumplimiento de la meta">{F.pctAbs(r)}</span>);
const Delta = ({ d }) => (d === null || d === undefined ? <span className="muted">—</span>
  : <span className={`yoy ${d > 0 ? 'up' : d < 0 ? 'dn' : 'neu'}`} title="Variación vs la semana anterior">{d > 0 ? '+' : d < 0 ? '−' : ''}{F.int(Math.abs(d))}</span>);

// ---------------------------------------------------------------------------
// Tarjetas
// ---------------------------------------------------------------------------
const RCard = ({ cls, on, name, tag, value, onPick, disabled, children, title }: any) => (
  <button type="button" className={'kpi-card ' + cls} aria-pressed={on} disabled={disabled} title={title} onClick={onPick}>
    <div className="kpi-lbl">{name}<span className="k-tag">{tag}</span></div>
    <div className="kpi-val num">{value}</div>
    <div className="k-row">{children}</div>
  </button>
);

// ---------------------------------------------------------------------------
// Gráfico: recurrentes por semana (barra) y meta del mes (barra translúcida), igual que el gráfico de Venta
// ---------------------------------------------------------------------------
const SerieChart = ({ serie, dark }: any) => {
  const cAccent = '#5626e9', cInk = dark ? '#6B6B7D' : '#6B6B85', cGrid = dark ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.05)', cLab = dark ? '#B8B8D1' : '#3D3B52';
  const budBg = dark ? 'rgba(107,107,125,.3)' : 'rgba(0,0,0,.12)', budBdr = dark ? 'rgba(107,107,125,.6)' : 'rgba(0,0,0,.28)';
  const hasGoal = serie.some((d) => d.goal);
  const top = serie.reduce((t, d) => Math.max(t, d.v || 0, d.goal || 0), 0);
  const Lab = (color) => (p) => {
    const { x, y, width: w, value } = p;
    if (value === null || value === undefined) return null;
    return <text x={x + w / 2} y={y - 3} fill={color} fontSize="9" fontWeight="600" textAnchor="middle">{F.int(value)}</text>;
  };
  const Tip = ({ active, payload }) => {
    if (!active || !payload || !payload.length) return null;
    const d = payload[0].payload;
    return (
      <div style={{ background: dark ? '#2D2D44' : '#fff', border: `1px solid ${dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.10)'}`, borderRadius: 8, padding: 10, fontSize: 11, color: dark ? '#fff' : '#12111E' }}>
        <div style={{ fontWeight: 600, color: dark ? '#B8B8D1' : '#3D3B52', marginBottom: 4 }}>Semana {d.label}{d.parcial ? ' (en curso)' : ''}</div>
        <div>Recurrentes: {F.int(d.v)}</div>
        {d.goal ? <div>Meta {mesLbl(d.ym)}: {F.int(d.goal)} · <b>{F.pctAbs(d.v / d.goal)}</b></div> : null}
      </div>
    );
  };
  return (
    <div className="chartbox rc-chart">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={serie} margin={{ top: 22, right: 6, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke={cGrid} />
          <XAxis dataKey="label" interval={0} tick={{ fontSize: 9, fill: cInk }} axisLine={false} tickLine={false} />
          <YAxis domain={[0, top > 0 ? top * 1.25 : 1]} tick={{ fontSize: 9, fill: cInk }} tickFormatter={(v) => F.axis(v)} axisLine={false} tickLine={false} width={40} />
          <Tooltip content={<Tip />} cursor={{ fill: dark ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.04)' }} isAnimationActive={false} />
          <Bar dataKey="v" name="Recurrentes" maxBarSize={24} radius={[3, 3, 0, 0]} isAnimationActive={false}>
            {serie.map((d, i) => <Cell key={i} fill={d.parcial ? 'rgba(86,38,233,.4)' : cAccent} />)}
            <LabelList dataKey="v" content={Lab(cLab)} />
          </Bar>
          {hasGoal && (
            <Bar dataKey="goal" name="Meta" maxBarSize={24} radius={[3, 3, 0, 0]} fill={budBg} stroke={budBdr} isAnimationActive={false}>
              <LabelList dataKey="goal" content={Lab(cInk)} />
            </Bar>
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Vista Recurrencia
// ---------------------------------------------------------------------------
const ESTADO_TXT = (e) => (e.cayo ? ['Cayó', 'st-bad'] : e.nivel === 'riesgo' ? ['En riesgo', 'st-warn'] : e.nuevo ? ['Se sumó', 'st-good'] : e.nivel === 'cumple' ? ['Cumple', 'st-good'] : ['—', 'muted']);

export const RecurrenciaTab = ({ recurrencia, darkMode }) => {
  const { engine, S, patch, reset } = recurrencia;
  const [shown, setShown] = useState(PAGE);
  const view = useMemo(() => (engine ? engine.compute(S) : null), [engine, S]);
  const shell = (children) => <div className={`vt ${darkMode ? '' : 'vt-light'} vt-page`}>{children}</div>;

  if (!engine) {
    return shell(
      <div className="card"><div className="state-box">
        Sin datos de Recurrencia: el ecosistema todavía no devuelve la clave <b>recurrencia</b> en <code>/html-world/data</code> (recurrencia_agencias.json).
      </div></div>
    );
  }
  const c = view.corte, t = view.tally, chips = recurrenciaChips(engine, S, patch);
  const sinPrev = S.corte === 'prev';
  const pick = (estado) => patch({ estado: S.estado === estado ? 'all' : estado });
  const scopeLbl = S.pais === 'all' ? 'Total canal HTML' : S.pais;
  const lista = view.rows.slice(0, shown);
  const cell = (a, w) => {
    const on = ((a.m[CORTES.indexOf(S.corte)] >> w) & 1) === 1;
    const gb = a.gb[view.win + w] || 0;
    return <i key={w} className={'rc-sq' + (on ? ' on' : '')} title={'Semana ' + semLbl(view.semanas[w]) + (on ? ' · compró' : ' · sin compra') + (gb ? ' · ' + F.moneyFull(gb) : '')} />;
  };

  return shell(
    <>
      <div className="vt-strip" aria-live="polite">
        <span className="win cy"><i />{CORTE_NAME[S.corte]}<b>{semLbl(c.semana_desde)}</b></span>
        <span className="win ly"><i />Foto<b>{c.foto.slice(8, 10) + '/' + c.foto.slice(5, 7)}</b></span>
        <span className="chips" style={{ marginLeft: 'auto' }}>
          <span className="chip chip-info">{scopeLbl} · ≥ 3 de 4 semanas</span>
          {chips.filter((x) => !/^Corte/.test(x.text)).map((x, i) => (
            <span key={i} className="chip"><span title={x.text}>{x.text}</span><button type="button" aria-label={'Quitar ' + x.text} onClick={x.remove}>×</button></span>
          ))}
          {chips.length > 0 && <button type="button" className="linkbtn" onClick={reset}>Limpiar</button>}
        </span>
      </div>

      <div className="grid-cards">
        <RCard cls="accent-blue" on={S.estado === 'cumple'} name="Recurrentes" tag="≥ 3 de 4 semanas" value={F.int(t.cumple)} onPick={() => pick('cumple')} title="Ver las agencias que cumplen">
          {view.target
            ? <><span className="lbl">Meta </span><span className="num">{F.int(view.target)}</span><Cumpl r={view.cumpl} /></>
            : <span className="muted">{view.hasScope ? 'sin meta para este filtro' : 'sin meta cargada'}</span>}
          {!sinPrev && <><span className="lbl">vs sem. ant. </span><Delta d={view.delta} /></>}
          {view.target ? <span className="rc-meter" aria-hidden="true"><b style={{ width: Math.min(100, (view.cumpl || 0) * 100) + '%', background: semVar(view.cumpl) }} /></span> : null}
        </RCard>
        <RCard cls="accent-purple" on={S.estado === 'riesgo'} name="En riesgo" tag="2 de 4 semanas" value={F.int(t.riesgo)} onPick={() => pick('riesgo')} title="Ver las agencias con 2 semanas de compra en las últimas 4">
          <span className="lbl">Les falta una semana para cumplir</span>
        </RCard>
        <RCard cls="accent-red" on={S.estado === 'cayo'} name="Cayeron" tag="dejaron de cumplir" value={sinPrev ? '—' : F.int(t.cayo)} onPick={() => pick('cayo')} disabled={sinPrev} title="Cumplían en la semana anterior y ya no">
          <span className="lbl">{sinPrev ? 'Sin corte previo' : 'Cumplían la semana anterior'}</span>
        </RCard>
        <RCard cls="accent-green" on={S.estado === 'nuevo'} name="Se sumaron" tag="empezaron a cumplir" value={sinPrev ? '—' : F.int(t.nuevo)} onPick={() => pick('nuevo')} disabled={sinPrev} title="No cumplían en la semana anterior y ahora sí">
          <span className="lbl">{sinPrev ? 'Sin corte previo' : 'No cumplían la semana anterior'}</span>
        </RCard>
      </div>

      <div className="cols2 rc-cols">
        <div className="card">
          <h3>Recurrentes por semana · {scopeLbl}{view.hasScope ? ' · filtro activo' : ''}</h3>
          <p className="hint">{view.hasScope ? 'Los tres últimos cortes del detalle por agencia.' : 'Agencias con compra en ≥ 3 de las 4 semanas que terminan en cada semana · contra la meta del mes.'}</p>
          <SerieChart serie={view.serie} dark={darkMode} />
        </div>
        <div className="card">
          <h3>Por país · {CORTE_NAME[S.corte]}</h3>
          <div className="tw">
            <table className="bk-table rc-table">
              <thead><tr><th>País</th><th>Recurrentes</th><th>Meta</th><th>Cumpl.</th><th>vs ant.</th><th>En riesgo</th></tr></thead>
              <tbody>
                {view.byPais.map((r) => (
                  <tr key={r.pais} className={'evm-row' + (r.active ? ' evm-sel' : '')} onClick={() => patch({ pais: r.active ? 'all' : r.pais })} title="Filtrar por este país">
                    <td className="evm-name">{r.pais}</td>
                    <td>{F.int(r.cumple)}</td><td>{r.target ? F.int(r.target) : '—'}</td><td><Cumpl r={r.cumpl} /></td><td><Delta d={sinPrev ? null : r.delta} /></td><td>{F.int(r.riesgo)}</td>
                  </tr>
                ))}
                <tr className="bk-row-total">
                  <td>Total</td><td>{F.int(view.total.cumple)}</td><td>{view.total.target ? F.int(view.total.target) : '—'}</td><td><Cumpl r={view.total.cumpl} /></td><td><Delta d={sinPrev ? null : view.total.delta} /></td><td>{F.int(view.total.riesgo)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="sec-row">
        <h2 className="sec-title">Agencias · {S.estado === 'all' ? 'cumplen, en riesgo y cayeron' : ESTADO_NAME[S.estado].toLowerCase()} · {F.int(view.rows.length)}</h2>
        <Seg value={S.orden} onChange={(v) => patch({ orden: v })} label="Orden" options={Object.keys(ORDEN_NAME).map((v) => ({ v, label: ORDEN_NAME[v], title: 'Ordenar por ' + ORDEN_NAME[v].toLowerCase() }))} />
      </div>
      <div className="card">
        {view.rows.length === 0
          ? <div className="state-box">Sin agencias para esta selección.</div>
          : (
            <>
              <div className="tw">
                <table className="bk-table rc-table rc-ag">
                  <thead>
                    <tr>
                      <th>Agencia</th><th>País</th><th>KAM</th>
                      <th className="rc-wk-h">Últimas 4 semanas{view.extra ? <small> · + en curso</small> : null}</th>
                      <th>GB 4 sem.</th><th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map(({ a, e, gb }) => {
                      const [txt, cls] = ESTADO_TXT(e);
                      const exOn = view.extra ? ((a.m[2] >> 3) & 1) === 1 : false;
                      return (
                        <tr key={a.id}>
                          <td><div className="cellname"><div className="nm"><span className="nm-main" title={a.nombre}>{a.nombre}</span><span className="nm-sub">{a.id}</span></div></div></td>
                          <td className="rc-txt">{a.pais}</td>
                          <td className="rc-txt">{a.kam === NO_KAM ? 'Sin KAM' : a.kam}</td>
                          <td className="rc-wk">
                            <span className="rc-grid">{[0, 1, 2, 3].map((w) => cell(a, w))}
                              {view.extra ? <i className={'rc-sq rc-next' + (exOn ? ' on' : '')} title={'Semana en curso ' + semLbl(view.extra) + (exOn ? ' · ya compró' : ' · todavía sin compra')} /> : null}
                            </span>
                            <span className="rc-n">{e.n}/4</span>
                          </td>
                          <td>{gb ? F.money(gb) : '—'}</td>
                          <td className={'rc-txt ' + cls}><b>{txt}</b></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {view.rows.length > shown && (
                <div className="bl-more"><button type="button" className="linkbtn" onClick={() => setShown((n) => n + PAGE)}>Ver más ({Math.min(PAGE, view.rows.length - shown)} de {F.int(view.rows.length - shown)} restantes)</button></div>
              )}
              {shown > PAGE && view.rows.length <= shown && <div className="bl-more"><button type="button" className="linkbtn" onClick={() => setShown(PAGE)}>Ver menos</button></div>}
            </>
          )}
      </div>
    </>
  );
};

// ---------------------------------------------------------------------------
// Panel de filtros (dentro del desplegable "Filtros" de la barra)
// ---------------------------------------------------------------------------
export const RecurrenciaFilterPanel = ({ recurrencia, darkMode }) => {
  const { engine, S, patch } = recurrencia;
  if (!engine) return <div className={`vt ${darkMode ? '' : 'vt-light'} vt-fp`}><p className="note">Sin datos de Recurrencia todavía.</p></div>;
  const V = engine.V;
  const lbl = (v, none, txt) => (v === none ? txt : v);
  return (
    <div className={`vt ${darkMode ? '' : 'vt-light'} vt-fp`} style={{ background: 'transparent' }}>
      <FG t="Corte">
        <Seg cls="pchip" value={S.corte} onChange={(v) => patch({ corte: v })} label="Corte" options={CORTES.map((v) => ({ v, label: CORTE_NAME[v], title: v === 'cur' ? 'La semana en curso suma lo que va de la semana: el número es parcial' : v === 'ult' ? 'Última semana cerrada: es el corte que se mide contra la meta' : 'Corte de la semana anterior a la última cerrada' }))} />
      </FG>
      <FG t="Estado">
        <Seg cls="pchip" value={S.estado} onChange={(v) => patch({ estado: v })} label="Estado" options={Object.keys(ESTADO_NAME).map((v) => ({ v, label: ESTADO_NAME[v], title: ESTADO_NAME[v] }))} />
      </FG>
      <FG t="País">
        <select value={S.pais} onChange={(e) => patch({ pais: e.target.value })} aria-label="País">
          <option value="all">Todos</option>
          {V.paises.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </FG>
      <div className="fg-row">
        <FG t="KAM">
          <select value={S.kam} onChange={(e) => patch({ kam: e.target.value })} aria-label="KAM">
            <option value="all">Todos los KAM</option>
            {V.kams.map((o) => <option key={o.k} value={o.k}>{lbl(o.k, NO_KAM, 'Sin KAM')} ({o.n})</option>)}
          </select>
        </FG>
        <FG t="Director">
          <select value={S.dir} disabled={!engine.hayDirectores} onChange={(e) => patch({ dir: e.target.value })} aria-label="Director">
            <option value="all">Todos los directores</option>
            {V.dirs.map((o) => <option key={o.k} value={o.k}>{lbl(o.k, NO_DIR, 'Sin director')} ({o.n})</option>)}
          </select>
        </FG>
      </div>
      <FG t={'Agencia' + (S.ags.length ? ' · ' + S.ags.length + ' elegidas' : '')} right={S.ags.length ? <button type="button" className="linkbtn" onClick={() => patch({ ags: [] })}>Quitar</button> : null}>
        <MultiPick options={V.agOpts} value={S.ags} onChange={(v) => patch({ ags: v })} placeholder="Buscar agencia o código…" noun="agencias" />
      </FG>
    </div>
  );
};

// Filtros principales de Recurrencia en la barra fija (el resto queda en "Más filtros")
export const RecurrenciaQuickBar = ({ recurrencia, darkMode }) => {
  const { engine, S, patch } = recurrencia;
  if (!engine) return null;
  const V = engine.V;
  return (
    <>
      <QSeg label="Corte" value={S.corte} onChange={(v) => patch({ corte: v })} darkMode={darkMode}
        options={CORTES.map((v) => ({ value: v, label: CORTE_NAME[v] }))} />
      <QSelect label="Estado" darkMode={darkMode} value={S.estado} defaultValue={Object.keys(ESTADO_NAME)[0]} onChange={(v) => patch({ estado: v })}
        options={Object.keys(ESTADO_NAME).map((v) => ({ value: v, label: ESTADO_NAME[v] }))} />
      <QSelect label="País" darkMode={darkMode} value={S.pais} defaultValue="all" onChange={(v) => patch({ pais: v })}
        options={[{ value: 'all', label: 'Todos' }, ...V.paises.map((p) => ({ value: p, label: p }))]} />
      <QSelect label="KAM" darkMode={darkMode} value={S.kam} defaultValue="all" onChange={(v) => patch({ kam: v })}
        options={[{ value: 'all', label: 'Todos' }, ...V.kams.map((o) => ({ value: o.k, label: o.k === NO_KAM ? 'Sin KAM' : o.k }))]} />
    </>
  );
};
