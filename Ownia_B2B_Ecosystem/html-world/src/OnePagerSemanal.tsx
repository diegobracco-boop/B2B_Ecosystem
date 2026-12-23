import React, { useEffect, useState, useRef } from 'react';
import { ResponsiveContainer, ComposedChart, AreaChart, Area, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, LabelList } from 'recharts';

// Estado compartido con la barra de búsqueda (App.tsx → parseOnePagerQuery)
const opStore = { f: { baseDatos: 'gd', viaje: '', producto: '', metrica: 'gb' }, subs: new Set(), prods: [] as string[] };
export const onePagerPatch = (p) => { opStore.f = { ...opStore.f, ...p }; opStore.subs.forEach((fn) => fn()); };
const normTxt = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const parseOnePagerQuery = (raw) => {
  const q = normTxt(raw), patch = {}, actions = [];
  if (/\b(limpiar|reset|borrar filtros)\b/.test(q)) return { patch: { baseDatos: 'gd' }, actions: ['Filtros del One Pager → limpios'] };
  if (/\b(ri|reconocimiento|recognition)\b/.test(q)) { patch.baseDatos = 'ri'; actions.push('Base → RI (reconocimiento)'); }
  else if (/\b(gd|gestion|gestional|reserva)\b/.test(q)) { patch.baseDatos = 'gd'; actions.push('Base → GD (reserva)'); }
  return { patch, actions };
};

// One Pager semanal del canal HTML (gestión del Daily, semana ISO lun-dom). Datos: GET <HW_BASE>/onepager-semanal.
// 1. Tres cards (GB, NR, FVM) de la semana en curso vs Budget (mismos días).
// 2. Un gráfico por métrica: últimas 6 semanas, Actual vs Budget en columnas y LY en línea amarilla.
// 3. Medios de pago (agrupados como Cosechas B2B) apilados, últimas 6 semanas.
// 4. Tasa de cancelación de los medios que hacen el 80% del GB (Pareto).
const usd = (v) => (v == null || !Number.isFinite(v) ? '–' : Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1).replace('.', ',')}M` : Math.abs(v) >= 1e3 ? `$${(v / 1e3).toFixed(1).replace('.', ',')}K` : `$${Math.round(v)}`);
const pct1 = (v) => (v == null || !Number.isFinite(v) ? '–' : `${v.toFixed(1)}%`);
const cumpl = (v) => (v == null || !Number.isFinite(v) ? '–' : `${(v * 100).toFixed(0)}%`);
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const KPIS = [['gb', 'Gross Bookings'], ['nr', 'Net Revenue'], ['fvm', 'FVM']];
const C_ACT = '#6366f1', C_BGT = '#94a3b8', C_LY = '#facc15';
const C_MEDIOS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#a855f7', '#14b8a6', '#f97316', '#64748b', '#ec4899', '#84cc16', '#8b5cf6'];

export const OnePagerBar = ({ darkMode }) => {
  const [, tick] = useState(0);
  useEffect(() => { const fn = () => tick((n) => n + 1); opStore.subs.add(fn); return () => { opStore.subs.delete(fn); }; }, []);
  const { baseDatos } = opStore.f;
  const box = `h-[46px] rounded-xl border text-sm font-semibold outline-none ${darkMode ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-800'}`;
  return (
    <div className="flex items-center gap-2 shrink-0">
      <div className={`${box} flex overflow-hidden shrink-0`} role="group" aria-label="Base GD (reserva) o RI (reconocimiento)">
        {[['gd', 'GD'], ['ri', 'RI']].map(([v, l]) => (
          <button key={v} type="button" onClick={() => onePagerPatch({ baseDatos: v })} className={`px-3 whitespace-nowrap cursor-pointer ${baseDatos === v ? 'bg-indigo-600 text-white' : darkMode ? 'text-slate-300' : 'text-slate-700'}`}>{l}</button>
        ))}
      </div>
    </div>
  );
};

export const OnePagerSemanal = ({ base, country, darkMode }) => {
  const [, tick] = useState(0);
  useEffect(() => { const fn = () => tick((n) => n + 1); opStore.subs.add(fn); return () => { opStore.subs.delete(fn); }; }, []);
  const { baseDatos } = opStore.f;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const n = ++seq.current;
    const p = new URLSearchParams({ base: baseDatos, pais: country || 'Total', semanas: '6' });
    setCargando(true);
    fetch(`${base}/onepager-semanal?${p}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => { if (n === seq.current) { setData(j); setError(''); } })
      .catch((e) => { if (n === seq.current) setError(String(e.message || e)); })
      .finally(() => { if (n === seq.current) setCargando(false); });
  }, [base, country, baseDatos]);

  const card = `rounded-2xl border p-5 ${darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'}`;
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  const box = `rounded-xl border ${darkMode ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50/60'}`;
  const kicker = `text-[11px] uppercase tracking-wide font-semibold ${muted}`;
  const th = `text-[11px] uppercase font-semibold py-2 px-2 ${muted}`;
  const grid = darkMode ? '#1e293b' : '#e2e8f0', axis = darkMode ? '#94a3b8' : '#64748b';
  const ok = (v) => v != null && Number.isFinite(v);
  // Semáforo por cumplimiento: ≥100% verde, 80–99,99% amarillo, <80% rojo
  const colorCumpl = (v) => (!ok(v) ? muted : v >= 1 ? 'text-emerald-500' : v >= 0.8 ? 'text-amber-500' : 'text-red-500');
  const bgCumpl = (v) => (v >= 1 ? 'bg-emerald-500' : v >= 0.8 ? 'bg-amber-500' : 'bg-red-500');
  const track = darkMode ? 'bg-slate-800' : 'bg-slate-200';
  const tip = { backgroundColor: darkMode ? '#0f172a' : '#fff', border: `1px solid ${grid}`, borderRadius: 8, fontSize: 12 };

  if (error) return <div className={`${card} text-sm text-red-400`}>No se pudo cargar el One Pager semanal: {error}</div>;
  if (data && data.disponible === false) return <div className={`${card} text-sm ${muted}`}>One Pager semanal no disponible: {data.motivo}</div>;

  const semanas = data ? data.semanas : [];
  const w = data ? data.enCurso || data.ultimaCerrada : null;
  const conBgt = Boolean(data && data.budget && data.budget.disponible);
  const label = (s) => `${s.semana.slice(5)}${s.parcial ? '*' : ''}`;
  const pg = data && data.pagos && data.pagos.disponible ? data.pagos : null;

  const serie = (k) => semanas.map((s) => ({ sem: label(s), Actual: s.act ? s.act[k] : null, Budget: s.bgt ? s.bgt[k] : null, 'Año anterior': s.ly ? s.ly[k] : null }));
  const stack = pg ? pg.semanas.map((d, i) => {
    const o = { sem: label(semanas.find((s) => s.desde === d) || { semana: `-W${d.slice(5)}` }) };
    pg.medios.forEach((m) => { o[m.medio] = m.share[i] || 0; });
    return o;
  }) : [];

  return (
    <section className={`${card} space-y-6`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold">One Pager semanal · canal HTML</h3>
        <p className={`text-xs ${muted}`}>
          {country && country !== 'Total' ? country : 'Todos los países'} · {baseDatos === 'ri' ? 'RI' : 'GD'}{data ? ` · real al ${ddmm(data.hasta)}` : ''}
        </p>
      </div>

      {!data ? <div className={`text-sm ${muted}`}>Cargando…</div> : (
        <div className={`space-y-6 ${cargando ? 'opacity-60 transition-opacity' : 'transition-opacity'}`}>

          {/* 1. Cards de la semana en curso vs Budget */}
          <div>
            <div className={`${kicker} mb-2 flex items-center gap-3`}>
              <span>{w ? `${w.semana.slice(5)} en curso · ${ddmm(w.desde)}–${ddmm(w.hasta)}` : 'Semana en curso'}</span>
              {w && (
                <span className="flex gap-0.5" title={`${w.dias} de 7 días, al ${ddmm(w.hasta)}`}>
                  {Array.from({ length: 7 }, (_, i) => <span key={i} className={`w-2.5 h-2.5 rounded-sm ${i < w.dias ? 'bg-indigo-500' : darkMode ? 'bg-slate-950 border border-slate-700' : 'bg-slate-900'}`} />)}
                </span>
              )}
              {w && <span className="normal-case">{w.dias}/7</span>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {KPIS.map(([k, l]) => {
                const b = w && w.vsBgt ? w.vsBgt[k] : null;
                return (
                  <div key={k} className={`${box} p-4`}>
                    <div className={kicker}>{l}</div>
                    <div className="text-3xl font-bold tabular-nums mt-1 leading-tight">{w ? usd(w.act[k]) : '–'}</div>
                    <div className="mt-2 text-xs flex items-center justify-between gap-2">
                      <span className={muted}>vs Budget {w && w.bgt ? usd(w.bgt[k]) : ''}</span>
                      {ok(b) ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`inline-block h-1.5 w-20 rounded-full overflow-hidden ${track}`}><span className={`block h-full rounded-full ${bgCumpl(b)}`} style={{ width: `${Math.min(1, b) * 100}%` }} /></span>
                          <span className={`tabular-nums font-semibold ${colorCumpl(b)}`}>{cumpl(b)}</span>
                        </span>
                      ) : <span className={muted}>Budget s/d</span>}
                    </div>
                    {(() => {
                      const v = w && w.vsL4w ? w.vsL4w[k] : null;
                      return (
                        <div className="mt-1 text-xs flex items-center justify-between gap-2" title="Promedio de las 4 semanas previas, mismos días de la semana">
                          <span className={muted}>vs L4W {w && w.l4w ? usd(w.l4w[k]) : ''}</span>
                          {ok(v) ? <span className={`tabular-nums font-semibold ${v >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>{v >= 0 ? '+' : ''}{pct1(v * 100)}</span> : <span className={muted}>L4W s/d</span>}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Un gráfico por métrica: Actual vs Budget en columnas, LY en línea amarilla */}
          <div>
            <div className={`${kicker} mb-2`}>Últimas {semanas.length} semanas · Actual vs Budget · línea amarilla = año anterior</div>
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
              {KPIS.map(([k, l]) => (
                <div key={k} className={`${box} p-3`}>
                  <div className="text-sm font-semibold mb-1">{l}</div>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={serie(k)} margin={{ top: 18, right: 8, bottom: 0, left: 0 }}>
                        <CartesianGrid stroke={grid} vertical={false} />
                        <XAxis dataKey="sem" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} width={48} tickFormatter={usd} />
                        <Tooltip contentStyle={tip} formatter={(v) => usd(v)} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="Actual" fill={C_ACT} radius={[3, 3, 0, 0]}><LabelList dataKey="Actual" position="top" formatter={usd} style={{ fontSize: 9, fill: axis }} /></Bar>
                        {conBgt && <Bar dataKey="Budget" fill={C_BGT} radius={[3, 3, 0, 0]}><LabelList dataKey="Budget" position="top" formatter={usd} style={{ fontSize: 9, fill: axis }} /></Bar>}
                        <Line type="monotone" dataKey="Año anterior" stroke={C_LY} strokeWidth={2.5} dot={{ r: 3, fill: C_LY }} connectNulls />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ))}
            </div>
            {semanas.some((s) => s.parcial) && <p className={`text-[10px] mt-1 ${muted}`}>* semana en curso: real, Budget y año anterior hasta el mismo día.</p>}
          </div>

          {/* 3 y 4. Medios de pago (apilado) y cancelación 80/20, lado a lado y a la misma altura */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          <div className={`${box} p-4 flex flex-col`}>
            <div className={`${kicker} mb-2`}>Medios de pago · % del GB vendido por semana (agrupados como Cosechas B2B)</div>
            {!pg ? <div className={`text-sm ${muted}`}>{data.pagos ? data.pagos.motivo : 'Sin datos de medios de pago'}</div> : (
              <div className="flex-1 min-h-[18rem]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stack} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke={grid} vertical={false} />
                    <XAxis dataKey="sem" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} width={40} tickFormatter={(v) => `${v}%`} />
                    <Tooltip contentStyle={tip} formatter={(v) => `${Number(v).toFixed(1)}%`} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    {pg.medios.map((m, i) => <Area key={m.medio} type="monotone" dataKey={m.medio} stackId="p" stroke={C_MEDIOS[i % C_MEDIOS.length]} fill={C_MEDIOS[i % C_MEDIOS.length]} fillOpacity={0.85} />)}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* 4. Cancelación de los medios que suman el 80% del GB */}
          {pg && (
            <div className={`${box} p-4 overflow-x-auto`}>
              <div className={`${kicker} mb-1`}>Tasa de cancelación · medios que hacen el 80% del GB (últimas {pg.semanas.length} semanas)</div>
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr>
                    <th className={`${th} !px-1 text-left`}>Medio de pago</th>
                    <th className={`${th} !px-1 text-right`}>GB</th>
                    <th className={`${th} !px-1 text-right`}>% GB</th>
                    <th className={`${th} !px-1 text-right`}>% acum.</th>
                    <th className={`${th} !px-1 text-right`}>% canc.</th>
                  </tr>
                </thead>
                <tbody>
                  {pg.pareto.map((r) => (
                    <tr key={r.medio} className={`border-t ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
                      <td className="py-1.5 px-1"><div>{r.medio}</div>{r.codigos && r.codigos.length > 0 && <div className={`text-[10px] uppercase ${muted}`}>{r.codigos.join(' · ')}</div>}</td>
                      <td className="py-1.5 px-1 text-right">{usd(r.vendido)}</td>
                      <td className="py-1.5 px-1 text-right">{pct1(r.share)}</td>
                      <td className={`py-1.5 px-1 text-right ${muted}`}>{pct1(r.acum)}</td>
                      <td className="py-1.5 px-1 text-right font-semibold">{pct1(r.pctCanc)}</td>
                    </tr>
                  ))}
                  <tr className={`border-t ${darkMode ? 'border-slate-700' : 'border-slate-300'} font-semibold`}>
                    <td className="py-1.5 px-1">Total HTML</td>
                    <td className="py-1.5 px-1 text-right">{usd(pg.total)}</td>
                    <td className="py-1.5 px-1 text-right">100%</td>
                    <td className="py-1.5 px-1" />
                    <td className="py-1.5 px-1 text-right">{pct1(pg.pctCancTotal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          </div>

          <p className={`text-[11px] ${muted}`}>
            Semana ISO lun–dom · USD nominales · medios de pago por semana de venta, % cancelado sobre lo vendido (las semanas recientes todavía pueden sumar cancelaciones)
            {conBgt ? '' : ' · sin Budget para este recorte'}
          </p>
        </div>
      )}
    </section>
  );
};

export default OnePagerSemanal;
