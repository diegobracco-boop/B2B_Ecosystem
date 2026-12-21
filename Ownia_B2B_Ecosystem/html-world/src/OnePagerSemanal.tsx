import React, { useEffect, useMemo, useRef, useState } from 'react';

// Estado compartido con la barra de búsqueda (App.tsx → parseOnePagerQuery)
const opStore = { f: { baseDatos: 'gd', viaje: '', producto: '', metrica: 'gb' }, subs: new Set() };
export const onePagerPatch = (p) => { opStore.f = { ...opStore.f, ...p }; opStore.subs.forEach((fn) => fn()); };
const normTxt = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const OP_PROD = [['Packages General', /\b(carrito|carritos|paquetes?|packages?)\b/], ['Hotels', /\b(hoteles|hotels?)\b/], ['Flights', /\b(vuelos?|flights?|aereos?)\b/], ['Dest. Serv.', /\b(actividades|dest(?:ino)?s? ?serv\w*|tours?)\b/],
  ['Insurance', /\b(seguros?|asistencia|insurance)\b/], ['Cars', /\b(autos?|cars?)\b/], ['Cruises', /\b(cruceros?|cruises?)\b/], ['Vacation Rentals', /\b(alquileres|rentals?)\b/]];
export const parseOnePagerQuery = (raw) => {
  const q = normTxt(raw), patch = {}, actions = [];
  if (/\b(limpiar|reset|borrar filtros)\b/.test(q)) return { patch: { baseDatos: 'gd', viaje: '', producto: '', metrica: 'gb' }, actions: ['Filtros del One Pager → limpios'] };
  const p = OP_PROD.find(([, re]) => re.test(q)); if (p) { patch.producto = p[0]; actions.push('Producto → ' + p[0]); }
  if (/\b(nac|nacional(?:es)?|domestic[oa]s?)\b/.test(q)) { patch.viaje = 'Nac'; actions.push('Venta → Nacional'); }
  else if (/\b(int|internacional(?:es)?)\b/.test(q)) { patch.viaje = 'Int'; actions.push('Venta → Internacional'); }
  if (/\b(ri|reconocimiento|recognition)\b/.test(q)) { patch.baseDatos = 'ri'; actions.push('Base → RI (reconocimiento)'); }
  else if (/\b(gd|gestion|gestional|reserva)\b/.test(q)) { patch.baseDatos = 'gd'; actions.push('Base → GD (reserva)'); }
  const m = /\b(ordenes|ord)\b/.test(q) ? 'ord' : /\b(ticket)\b/.test(q) ? 'ticket' : /\bfvm\b/.test(q) ? 'fvm' : /\b(nr|net revenue)\b/.test(q) ? 'nr' : /\b(gb|gross)\b/.test(q) ? 'gb' : null;
  if (m) { patch.metrica = m; actions.push('Métrica → ' + m.toUpperCase()); }
  return { patch, actions };
};

// One Pager SEMANAL del canal HTML: gestión del Daily (sin P&L contable), semana ISO lun-dom vs la misma semana del año anterior.
// Datos: GET <HW_BASE>/onepager-semanal (server/html-world-onepager.js ← daily_b2b_data.json). País = el del encabezado.
const CARRITO = 'Packages General';
const usd = (v) => (v == null || !Number.isFinite(v) ? '–' : Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e3 ? `$${(v / 1e3).toFixed(0)}K` : `$${Math.round(v)}`);
const num = (v) => (v == null || !Number.isFinite(v) ? '–' : Math.round(v).toLocaleString('es-AR'));
const var1 = (v) => (v == null || !Number.isFinite(v) ? '–' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`);
const cumpl = (v) => (v == null || !Number.isFinite(v) ? '–' : `${(v * 100).toFixed(0)}%`);
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const METRICAS = [
  ['gb', 'Gross Bookings', usd],
  ['nr', 'Net Revenue', usd],
  ['fvm', 'FVM', usd],
  ['ord', 'Órdenes', num],
  ['ticket', 'Ticket promedio', usd],
];

export const OnePagerSemanal = ({ base, country, darkMode }) => {
  const [, tick] = useState(0);
  useEffect(() => { const fn = () => tick((n) => n + 1); opStore.subs.add(fn); return () => { opStore.subs.delete(fn); }; }, []);
  const { baseDatos, viaje, producto, metrica } = opStore.f;   // baseDatos: 'gd' (reserva) · 'ri' (reconocimiento) · viaje: '' · 'Nac' · 'Int'
  const setBaseDatos = (v) => onePagerPatch({ baseDatos: v });
  const setViaje = (v) => onePagerPatch({ viaje: v });
  const setProducto = (v) => onePagerPatch({ producto: v });
  const setMetrica = (v) => onePagerPatch({ metrica: v });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const seq = useRef(0);


  useEffect(() => {
    const n = ++seq.current;
    const p = new URLSearchParams({ base: baseDatos, pais: country || 'Total', semanas: '16' });
    if (producto) p.set('producto', producto);
    if (viaje) p.set('viaje', viaje);
    setCargando(true);
    fetch(`${base}/onepager-semanal?${p}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => { if (n === seq.current) { setData(j); setError(''); } })
      .catch((e) => { if (n === seq.current) setError(String(e.message || e)); })
      .finally(() => { if (n === seq.current) setCargando(false); });
  }, [base, country, baseDatos, viaje, producto]);

  const card = `rounded-2xl border p-5 ${darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'}`;
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  const field = `w-full rounded-lg border px-3 py-2 text-sm outline-none ${darkMode ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-800'}`;
  const th = `text-[11px] uppercase font-semibold py-2 px-1 ${muted}`;
  const line = darkMode ? 'border-slate-800' : 'border-slate-100';
  const colorVar = (v) => (v == null || !Number.isFinite(v) ? muted : v >= 0 ? 'text-emerald-500' : 'text-red-500');
  // Semáforo por cumplimiento: ≥100% verde, 80–99,99% amarillo, <80% rojo
  const colorCumpl = (v) => (v == null || !Number.isFinite(v) ? muted : v >= 1 ? 'text-emerald-500' : v >= 0.8 ? 'text-amber-500' : 'text-red-500');
  const seg = (opts, val, set, label) => (
    <div className="mt-1 flex rounded-lg border overflow-hidden text-sm" role="group" aria-label={label}>
      {opts.map(([v, l]) => (
        <button key={v} type="button" onClick={() => set(v)} className={`flex-1 px-3 py-2 whitespace-nowrap ${val === v ? 'bg-indigo-600 text-white' : darkMode ? 'bg-slate-950 text-slate-300' : 'bg-white text-slate-700'}`}>{l}</button>
      ))}
    </div>
  );

  const fmt = (METRICAS.find((m) => m[0] === metrica) || METRICAS[0])[2];
  const maxBar = useMemo(() => {
    const s = (data && data.semanas) || [];
    return Math.max(1, ...s.flatMap((w) => [w.act && w.act[metrica], w.ly && w.ly[metrica]]).filter((v) => Number.isFinite(v)));
  }, [data, metrica]);

  if (error) return <div className={`${card} text-sm text-red-400`}>No se pudo cargar el One Pager semanal: {error}</div>;
  if (data && data.disponible === false) return <div className={`${card} text-sm ${muted}`}>One Pager semanal no disponible: {data.motivo}</div>;

  const u = data && data.ultimaCerrada;
  const conBgt = Boolean(data && data.budget && data.budget.disponible);
  const semanasDesc = data ? [...data.semanas].reverse() : [];

  return (
    <section className={`${card} space-y-5`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">One Pager semanal · canal HTML</h3>
          <p className={`text-xs mt-1 ${muted}`}>
            {country && country !== 'Total' ? country : 'Todos los países'} · {data ? data.baseLabel : '…'} · data gestional del Daily, sin P&L contable
            {data ? ` · real hasta ${ddmm(data.hasta)}` : ''}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="text-xs font-semibold">
          <span className={muted}>Base</span>
          {seg([['gd', 'GD · reserva'], ['ri', 'RI · reconocimiento']], baseDatos, setBaseDatos, 'Base GD o RI')}
        </div>
        <div className="text-xs font-semibold">
          <span className={muted}>Venta</span>
          {seg([['', 'Todas'], ['Nac', 'Nac'], ['Int', 'Int']], viaje, setViaje, 'Venta nacional o internacional')}
        </div>
        <label className="text-xs font-semibold">
          <span className={muted}>Producto</span>
          <select className={`${field} mt-1`} value={producto} onChange={(e) => setProducto(e.target.value)}>
            <option value="">Todos</option>
            {((data && data.opcionesProducto) || []).map((p) => <option key={p} value={p}>{p === CARRITO ? 'Carrito (Packages General)' : p}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold">
          <span className={muted}>Métrica del gráfico</span>
          <select className={`${field} mt-1`} value={metrica} onChange={(e) => setMetrica(e.target.value)}>
            {METRICAS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
      </div>

      {!data ? <div className={`text-sm ${muted}`}>Cargando…</div> : (
        <div className={cargando ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <div className={`text-[11px] uppercase font-semibold mb-2 ${muted}`}>
            Última semana cerrada{u ? ` · ${u.semana} (${ddmm(u.desde)} a ${ddmm(u.hasta)}) vs ${ddmm(u.lyDesde)} a ${ddmm(u.lyHasta)} LY` : ''}
          </div>
          <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
            {METRICAS.map(([k, l, f]) => {
              const b = u && u.bgt && k !== 'fvm' && k !== 'ticket' && u.vsBgt ? u.vsBgt[k] : null;
              return (
                <div key={k} className={`rounded-xl border p-3 ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                  <div className={`text-[11px] uppercase font-semibold ${muted}`}>{l}</div>
                  <div className="text-xl font-bold tabular-nums mt-1">{u ? f(u.act[k]) : '–'}</div>
                  <div className="text-xs mt-1 tabular-nums">
                    <span className={colorVar(u && u.yoy ? u.yoy[k] : null)}>{var1(u && u.yoy ? u.yoy[k] : null)}</span>
                    <span className={muted}> vs LY {u && u.ly ? f(u.ly[k]) : 's/d'}</span>
                  </div>
                  {b != null && <div className={`text-xs tabular-nums ${colorCumpl(b)}`}>{cumpl(b)} <span className={muted}>del Budget</span></div>}
                </div>
              );
            })}
          </div>
          {data.enCurso && (
            <p className={`text-xs mt-2 ${muted}`}>
              Semana en curso {data.enCurso.semana} (parcial, {data.enCurso.dias} de 7 días, hasta {ddmm(data.enCurso.hasta)}): GB {usd(data.enCurso.act.gb)}{' '}
              <span className={colorVar(data.enCurso.yoy && data.enCurso.yoy.gb)}>{var1(data.enCurso.yoy && data.enCurso.yoy.gb)}</span> vs los mismos días LY
            </p>
          )}

          <div className="mt-5">
            <div className={`text-[11px] uppercase font-semibold mb-2 flex items-center gap-3 ${muted}`}>
              <span>{(METRICAS.find((m) => m[0] === metrica) || METRICAS[0])[1]} por semana</span>
              <span className="flex items-center gap-1 normal-case font-normal"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-indigo-500/80" /> FY actual</span>
              <span className="flex items-center gap-1 normal-case font-normal"><span className={`inline-block w-2.5 h-2.5 rounded-sm ${darkMode ? 'bg-slate-600' : 'bg-slate-300'}`} /> LY</span>
            </div>
            <div className="flex items-end gap-1.5 h-36">
              {data.semanas.map((w) => {
                const a = w.act ? w.act[metrica] : null, l = w.ly ? w.ly[metrica] : null;
                return (
                  <div key={w.semana} className="flex-1 flex flex-col items-center justify-end h-full min-w-0"
                    title={`${w.semana} (${ddmm(w.desde)}–${ddmm(w.hasta)})${w.parcial ? ' parcial' : ''}: ${fmt(a)} · LY ${fmt(l)} · ${var1(w.yoy ? w.yoy[metrica] : null)}`}>
                    <span className={`text-[10px] tabular-nums truncate max-w-full ${muted}`}>{fmt(a)}</span>
                    <div className="w-full flex items-end gap-0.5" style={{ height: '75%' }}>
                      <div className={`flex-1 rounded-t ${w.parcial ? 'bg-indigo-500/40' : 'bg-indigo-500/80'}`} style={{ height: `${Math.max(2, ((a || 0) / maxBar) * 100)}%` }} />
                      <div className={`flex-1 rounded-t ${darkMode ? 'bg-slate-600' : 'bg-slate-300'}`} style={{ height: `${l == null ? 0 : Math.max(2, (l / maxBar) * 100)}%` }} />
                    </div>
                    <span className={`text-[10px] mt-1 ${muted}`}>{ddmm(w.desde)}{w.parcial ? '*' : ''}</span>
                  </div>
                );
              })}
            </div>
            <p className={`text-[10px] mt-1 ${muted}`}>Etiqueta = lunes de la semana. * semana en curso (parcial), comparada contra los mismos días LY.</p>
          </div>

          <div className="mt-5 overflow-x-auto">
            <div className={`text-[11px] uppercase font-semibold mb-1 ${muted}`}>Detalle semanal</div>
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr>
                  <th className={`${th} text-left`}>Semana</th>
                  {METRICAS.map(([k, l]) => <th key={k} colSpan={2} className={`${th} text-right`}>{l}</th>)}
                  {conBgt && <th className={`${th} text-right`}>GB vs Bgt</th>}
                </tr>
              </thead>
              <tbody>
                {semanasDesc.map((w) => (
                  <tr key={w.semana} className={`border-t ${line}`}>
                    <td className="py-1.5 px-1 whitespace-nowrap">{w.semana.slice(5)} <span className={muted}>{ddmm(w.desde)}–{ddmm(w.hasta)}{w.parcial ? ' · parcial' : ''}</span></td>
                    {METRICAS.map(([k, , f]) => (
                      <React.Fragment key={k}>
                        <td className="py-1.5 px-1 text-right">{f(w.act[k])}</td>
                        <td className={`py-1.5 px-1 text-right text-xs ${colorVar(w.yoy ? w.yoy[k] : null)}`}>{var1(w.yoy ? w.yoy[k] : null)}</td>
                      </React.Fragment>
                    ))}
                    {conBgt && <td className={`py-1.5 px-1 text-right text-xs ${colorCumpl(w.vsBgt ? w.vsBgt.gb : null)}`}>{cumpl(w.vsBgt ? w.vsBgt.gb : null)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {u && (
            <div className="mt-5 grid grid-cols-1 xl:grid-cols-2 gap-6">
              {[['Por país', data.porPais, 'pais'], ['Por producto', data.porProducto, 'producto']].map(([titulo, filas, dim]) => (
                <div key={dim}>
                  <div className={`text-[11px] uppercase font-semibold mb-1 ${muted}`}>{titulo} · {u.semana}</div>
                  <table className="w-full text-sm tabular-nums">
                    <thead><tr>
                      <th className={`${th} text-left`}>{dim === 'pais' ? 'País' : 'Producto'}</th>
                      <th className={`${th} text-right`}>GB</th><th className={`${th} text-right`}>YoY</th>
                      <th className={`${th} text-right`}>NR</th><th className={`${th} text-right`}>YoY</th>
                      <th className={`${th} text-right`}>Órdenes</th>
                    </tr></thead>
                    <tbody>
                      {filas.map((r) => (
                        <tr key={r[dim]} className={`border-t ${line} ${dim === 'producto' ? 'cursor-pointer ' + (darkMode ? 'hover:bg-white/5' : 'hover:bg-slate-50') : ''}`}
                          onClick={dim === 'producto' ? () => setProducto(r.producto) : undefined}>
                          <td className="py-1.5 px-1">{r[dim] === CARRITO ? 'Carrito' : r[dim]}</td>
                          <td className="py-1.5 px-1 text-right">{usd(r.act && r.act.gb)}</td>
                          <td className={`py-1.5 px-1 text-right text-xs ${colorVar(r.yoy && r.yoy.gb)}`}>{var1(r.yoy && r.yoy.gb)}</td>
                          <td className="py-1.5 px-1 text-right">{usd(r.act && r.act.nr)}</td>
                          <td className={`py-1.5 px-1 text-right text-xs ${colorVar(r.yoy && r.yoy.nr)}`}>{var1(r.yoy && r.yoy.nr)}</td>
                          <td className="py-1.5 px-1 text-right">{num(r.act && r.act.ord)}</td>
                        </tr>
                      ))}
                      {filas.length === 0 && <tr><td colSpan={6} className={`py-3 ${muted}`}>Sin datos para este recorte</td></tr>}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}

          <p className={`text-[11px] mt-4 ${muted}`}>
            {data.nota}{' '}
            {conBgt ? '' : `Budget semanal no disponible${data.budget && data.budget.motivo ? `: ${data.budget.motivo}` : ''} (no se prorratea el mensual).`}
            {(data.avisos || []).map((a) => ` ${a}`)}
          </p>
        </div>
      )}
    </section>
  );
};

export default OnePagerSemanal;
