import React, { useEffect, useMemo, useRef, useState } from 'react';

// Estado compartido con la barra de búsqueda (App.tsx → parseOnePagerQuery)
const opStore = { f: { baseDatos: 'gd', viaje: '', producto: '', metrica: 'gb' }, subs: new Set(), prods: [] as string[] };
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

// Filtros del One Pager en una sola fila (van en la barra de arriba, junto al buscador)
export const OnePagerBar = ({ darkMode }) => {
  const [, tick] = useState(0);
  useEffect(() => { const fn = () => tick((n) => n + 1); opStore.subs.add(fn); return () => { opStore.subs.delete(fn); }; }, []);
  const { baseDatos, viaje, producto, metrica } = opStore.f;
  const box = `h-[46px] rounded-xl border text-sm font-semibold outline-none ${darkMode ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-800'}`;
  const seg = (opts, val, set, label) => (
    <div className={`${box} flex overflow-hidden shrink-0`} role="group" aria-label={label}>
      {opts.map(([v, l]) => (
        <button key={v} type="button" onClick={() => set(v)} className={`px-3 whitespace-nowrap cursor-pointer ${val === v ? 'bg-indigo-600 text-white' : darkMode ? 'text-slate-300' : 'text-slate-700'}`}>{l}</button>
      ))}
    </div>
  );
  return (
    <div className="flex items-center gap-2 shrink-0">
      {seg([['gd', 'GD'], ['ri', 'RI']], baseDatos, (v) => onePagerPatch({ baseDatos: v }), 'Base GD (reserva) o RI (reconocimiento)')}
      {seg([['', 'Todas'], ['Nac', 'Nac'], ['Int', 'Int']], viaje, (v) => onePagerPatch({ viaje: v }), 'Venta nacional o internacional')}
      <select className={`${box} px-3`} value={metrica} onChange={(e) => onePagerPatch({ metrica: e.target.value })} aria-label="Métrica del gráfico">
        {METRICAS.filter(([k]) => k === 'gb' || k === 'nr' || k === 'fvm').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </div>
  );
};

// Jerarquía (lectura de 30 segundos, de arriba a abajo):
// 1. ¿Cómo cerró la semana? GB / NR / FVM de la última semana cerrada, vs LY y cumplimiento de Budget.
// 2. ¿Cómo viene la semana en curso? Parcial vs los mismos días LY.
// 3. ¿Es tendencia o un bache? 16 semanas de la métrica elegida, CY vs LY, con vs LY y vs Budget por semana.
// 4. ¿Dónde está la diferencia? País y producto de la última semana cerrada, en barras de GB.
// 5. Detalle numérico compacto (8 semanas, ampliable a 16).
const KPIS = METRICAS.filter(([k]) => k === 'gb' || k === 'nr' || k === 'fvm');
const nombreProd = (p) => (p === CARRITO ? 'Carrito' : p);
const sem = (w) => w.semana.slice(5);   // 'W51', igual que en el detalle semanal

export const OnePagerSemanal = ({ base, country, darkMode }) => {
  const [, tick] = useState(0);
  useEffect(() => { const fn = () => tick((n) => n + 1); opStore.subs.add(fn); return () => { opStore.subs.delete(fn); }; }, []);
  const { baseDatos, viaje, metrica } = opStore.f;   // baseDatos: 'gd' (reserva) · 'ri' (reconocimiento) · viaje: '' · 'Nac' · 'Int'
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [verTodas, setVerTodas] = useState(false);
  const seq = useRef(0);

  // Pantalla general: todos los productos (sin filtro de producto)
  useEffect(() => {
    const n = ++seq.current;
    const p = new URLSearchParams({ base: baseDatos, pais: country || 'Total', semanas: '16' });
    if (viaje) p.set('viaje', viaje);
    setCargando(true);
    fetch(`${base}/onepager-semanal?${p}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => { if (n === seq.current) { setData(j); setError(''); if (j && Array.isArray(j.opcionesProducto) && j.opcionesProducto.length) { opStore.prods = j.opcionesProducto; opStore.subs.forEach((fn) => fn()); } } })
      .catch((e) => { if (n === seq.current) setError(String(e.message || e)); })
      .finally(() => { if (n === seq.current) setCargando(false); });
  }, [base, country, baseDatos, viaje]);

  const card = `rounded-2xl border p-5 ${darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'}`;
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  const box = `rounded-xl border ${darkMode ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50/60'}`;
  const track = darkMode ? 'bg-slate-800' : 'bg-slate-200';
  const lyMark = darkMode ? 'bg-slate-300' : 'bg-slate-500';
  const kicker = `text-[11px] uppercase tracking-wide font-semibold ${muted}`;
  const th = `text-[11px] uppercase font-semibold py-2 px-2 ${muted}`;
  const line = darkMode ? 'border-slate-800' : 'border-slate-100';
  const ok = (v) => v != null && Number.isFinite(v);
  const colorVar = (v) => (!ok(v) ? muted : v >= 0 ? 'text-emerald-500' : 'text-red-500');
  // Semáforo por cumplimiento: ≥100% verde, 80–99,99% amarillo, <80% rojo
  const colorCumpl = (v) => (!ok(v) ? muted : v >= 1 ? 'text-emerald-500' : v >= 0.8 ? 'text-amber-500' : 'text-red-500');
  const bgCumpl = (v) => (v >= 1 ? 'bg-emerald-500' : v >= 0.8 ? 'bg-amber-500' : 'bg-red-500');
  const flecha = (v) => (!ok(v) ? '' : v >= 0 ? '▲ ' : '▼ ');
  const Var = ({ v, className = '' }) => <span className={`tabular-nums ${colorVar(v)} ${className}`}>{flecha(v)}{var1(v)}</span>;
  // Mini-barra de cumplimiento (tope visual en 100%)
  const Cumpl = ({ v, ancho = 'w-16' }) => (!ok(v) ? <span className={muted}>–</span> : (
    <span className="inline-flex items-center gap-1.5 justify-end">
      <span className={`inline-block h-1.5 ${ancho} rounded-full overflow-hidden ${track}`}><span className={`block h-full rounded-full ${bgCumpl(v)}`} style={{ width: `${Math.min(1, v) * 100}%` }} /></span>
      <span className={`tabular-nums text-xs font-semibold ${colorCumpl(v)}`}>{cumpl(v)}</span>
    </span>
  ));

  const met = METRICAS.find((m) => m[0] === metrica) || METRICAS[0];
  const fmt = met[2];
  const maxBar = useMemo(() => {
    const s = (data && data.semanas) || [];
    return Math.max(1, ...s.flatMap((w) => [w.act && w.act[metrica], w.ly && w.ly[metrica], w.bgt && w.bgt[metrica]]).filter((v) => Number.isFinite(v)));
  }, [data, metrica]);

  if (error) return <div className={`${card} text-sm text-red-400`}>No se pudo cargar el One Pager semanal: {error}</div>;
  if (data && data.disponible === false) return <div className={`${card} text-sm ${muted}`}>One Pager semanal no disponible: {data.motivo}</div>;

  const u = data && data.ultimaCerrada;
  const ec = data && data.enCurso;
  const conBgt = Boolean(data && data.budget && data.budget.disponible);
  // Cumplimiento de Budget: GB y NR vienen del server; FVM no se compara contra Budget (igual que antes)
  const bgtDe = (w, k) => (w && w.vsBgt && k !== 'fvm' ? w.vsBgt[k] : null);
  const semanasDesc = data ? [...data.semanas].reverse() : [];
  const filasTabla = verTodas ? semanasDesc : semanasDesc.slice(0, 8);
  const ultKey = u ? u.semana : null;

  const Barras = ({ titulo, filas, dim }) => {
    const max = Math.max(1, ...filas.flatMap((r) => [r.act && r.act.gb, r.ly && r.ly.gb]).filter((v) => Number.isFinite(v)));
    const tot = filas.reduce((s, r) => s + ((r.act && r.act.gb) || 0), 0);
    return (
      <div className={`${box} p-4`}>
        <div className="flex items-baseline justify-between mb-3">
          <div className={kicker}>{titulo}</div>
          <div className={`text-[11px] ${muted}`}>GB · vs LY · NR vs LY</div>
        </div>
        <div className="space-y-2">
          {filas.map((r) => {
            const a = (r.act && r.act.gb) || 0, l = r.ly && r.ly.gb;
            return (
              <div key={r[dim]} className="grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-3 text-sm"
                title={`${nombreProd(r[dim])}: GB ${usd(a)} (${tot > 0 ? Math.round((a / tot) * 100) : 0}% del total) · GB LY ${usd(l)} · NR ${usd(r.act && r.act.nr)}`}>
                <span className="truncate">{nombreProd(r[dim])}</span>
                <span className={`relative h-3 rounded ${track}`}>
                  <span className="absolute inset-y-0 left-0 rounded bg-indigo-500/80" style={{ width: `${(a / max) * 100}%` }} />
                  {ok(l) && l > 0 && <span className={`absolute -inset-y-0.5 w-0.5 rounded ${lyMark}`} style={{ left: `calc(${(l / max) * 100}% - 1px)` }} />}
                </span>
                <span className="flex items-center gap-3 tabular-nums">
                  <span className="w-16 text-right font-semibold">{usd(a)}</span>
                  <Var v={r.yoy && r.yoy.gb} className="w-16 text-right text-xs" />
                  <Var v={r.yoy && r.yoy.nr} className="w-16 text-right text-xs" />
                </span>
              </div>
            );
          })}
          {filas.length === 0 && <div className={`text-sm ${muted}`}>Sin datos para este recorte</div>}
        </div>
      </div>
    );
  };

  return (
    <section className={`${card} space-y-6`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold">One Pager semanal · canal HTML</h3>
        <p className={`text-xs ${muted}`}>
          {country && country !== 'Total' ? country : 'Todos los países'} · todos los productos · {baseDatos === 'ri' ? 'RI' : 'GD'}{viaje ? ` · ${viaje}` : ''}
          {data ? ` · real al ${ddmm(data.hasta)}` : ''}
        </p>
      </div>

      {!data ? <div className={`text-sm ${muted}`}>Cargando…</div> : (
        <div className={`space-y-6 ${cargando ? 'opacity-60 transition-opacity' : 'transition-opacity'}`}>

          {/* 1. Semana cerrada */}
          <div>
            <div className={`${kicker} mb-2`} title={u ? `vs LY ${ddmm(u.lyDesde)}–${ddmm(u.lyHasta)}` : ''}>
              Semana cerrada{u ? ` · ${sem(u)} (${ddmm(u.desde)}–${ddmm(u.hasta)})` : ''}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {KPIS.map(([k, l, f]) => {
                const b = bgtDe(u, k);
                return (
                  <div key={k} className={`${box} p-4`}>
                    <div className={kicker}>{l}</div>
                    <div className="text-3xl font-bold tabular-nums mt-1 leading-tight">{u ? f(u.act[k]) : '–'}</div>
                    <div className="mt-2 flex items-baseline justify-between gap-2 text-sm">
                      <Var v={u && u.yoy ? u.yoy[k] : null} className="font-semibold" />
                      <span className={`text-xs tabular-nums ${muted}`}>LY {u && u.ly ? f(u.ly[k]) : 's/d'}</span>
                    </div>
                    <div className="mt-2 h-5 flex items-center justify-between gap-2 text-xs">
                      {b != null ? (<><span className={muted}>vs Budget</span><Cumpl v={b} ancho="w-20" /></>) : <span className={muted}>{k === 'fvm' || !conBgt ? '' : 'Budget s/d'}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Semana en curso */}
          {ec && (
            <div className={`${box} px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2`}>
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold">{sem(ec)} en curso</span>
                <span className="flex gap-0.5" title={`${ec.dias} de 7 días, al ${ddmm(ec.hasta)}`}>
                  {Array.from({ length: 7 }, (_, i) => <span key={i} className={`w-2.5 h-2.5 rounded-sm ${i < ec.dias ? 'bg-indigo-500' : track}`} />)}
                </span>
                <span className={`text-xs ${muted}`}>{ec.dias}/7 días</span>
              </div>
              {KPIS.map(([k, l, f]) => (
                <div key={k} className="flex items-baseline gap-2 text-sm">
                  <span className={`text-[11px] uppercase font-semibold ${muted}`}>{k.toUpperCase()}</span>
                  <span className="font-semibold tabular-nums">{f(ec.act[k])}</span>
                  <Var v={ec.yoy ? ec.yoy[k] : null} className="text-xs" />
                </div>
              ))}
              <span className={`text-[11px] ${muted}`}>vs mismos días LY</span>
            </div>
          )}

          {/* 3. Tendencia */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className={kicker}>{met[1]} · últimas {data.semanas.length} semanas</div>
              <div className={`flex items-center gap-4 text-[11px] ${muted}`}>
                <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-indigo-500/80" /> Actual</span>
                <span className="flex items-center gap-1"><span className={`inline-block w-3 h-0.5 rounded ${lyMark}`} /> LY</span>
              </div>
            </div>
            <div className="flex">
              <div className={`w-14 shrink-0 flex flex-col justify-end text-[10px] uppercase font-semibold ${muted}`}>
                <span className="h-5 leading-5">Sem.</span>
                <span className="h-5 leading-5">vs LY</span>
                {conBgt && <span className="h-5 leading-5">vs Bgt</span>}
              </div>
              <div className="flex-1 min-w-0 flex gap-1">
                {data.semanas.map((w) => {
                  const a = w.act ? w.act[metrica] : null, l = w.ly ? w.ly[metrica] : null;
                  const v = w.yoy ? w.yoy[metrica] : null, b = bgtDe(w, metrica);
                  const esUlt = w.semana === ultKey;
                  const destacar = esUlt || w.parcial;
                  return (
                    <div key={w.semana} className="flex-1 min-w-0 flex flex-col items-stretch"
                      title={`${sem(w)} (${ddmm(w.desde)}–${ddmm(w.hasta)})${w.parcial ? ` · parcial, ${w.dias} de 7 días` : ''}\n${met[0].toUpperCase()} ${fmt(a)} · LY ${fmt(l)} · ${var1(v)}${b != null ? ` · ${cumpl(b)} del Budget` : ''}`}>
                      <span className={`h-4 text-[10px] text-center tabular-nums truncate ${destacar ? 'font-semibold' : 'invisible'}`}>{fmt(a)}</span>
                      <div className="relative h-32">
                        <div className={`absolute bottom-0 inset-x-[12%] rounded-t ${w.parcial ? 'bg-indigo-500/30 border border-dashed border-indigo-400' : esUlt ? 'bg-indigo-500' : 'bg-indigo-500/60'}`}
                          style={{ height: `${Math.max(1.5, ((a || 0) / maxBar) * 100)}%` }} />
                        {ok(l) && l > 0 && <div className={`absolute inset-x-0 h-0.5 rounded ${lyMark}`} style={{ bottom: `calc(${(l / maxBar) * 100}% - 1px)` }} />}
                      </div>
                      <span className={`h-5 leading-5 text-[10px] text-center ${esUlt || w.parcial ? 'font-semibold' : muted}`}>{sem(w)}{w.parcial ? '*' : ''}</span>
                      <span className={`h-5 leading-5 text-[10px] text-center tabular-nums truncate ${colorVar(v)}`}>{ok(v) ? `${v >= 0 ? '+' : ''}${(v * 100).toFixed(0)}%` : '–'}</span>
                      {conBgt && (
                        <span className="h-5 flex items-center justify-center">
                          {b != null ? <span className={`w-2 h-2 rounded-full ${bgCumpl(b)}`} title={`${cumpl(b)} del Budget`} /> : <span className={`text-[10px] ${muted}`}>·</span>}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            {ec && <p className={`text-[10px] mt-1 ${muted}`}>* {sem(ec)} parcial, comparada contra los mismos días LY.</p>}
          </div>

          {/* 4. País y producto de la semana cerrada */}
          {u && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <Barras titulo={`Por país · ${sem(u)}`} filas={data.porPais} dim="pais" />
              <Barras titulo={`Por producto · ${sem(u)}`} filas={data.porProducto} dim="producto" />
            </div>
          )}

          {/* 5. Detalle semanal compacto */}
          <div className="overflow-x-auto">
            <div className="flex items-baseline justify-between mb-1">
              <div className={kicker}>Detalle semanal</div>
              {semanasDesc.length > 8 && (
                <button type="button" onClick={() => setVerTodas((x) => !x)} className="text-xs font-semibold text-indigo-500 hover:underline cursor-pointer">
                  {verTodas ? 'Ver 8 semanas' : `Ver ${semanasDesc.length} semanas`}
                </button>
              )}
            </div>
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr>
                  <th className={`${th} text-left`}>Semana</th>
                  {KPIS.map(([k]) => <th key={k} className={`${th} text-right`}>{k.toUpperCase()} · vs LY</th>)}
                  {conBgt && <th className={`${th} text-right`}>GB vs Bgt</th>}
                  {conBgt && <th className={`${th} text-right`}>NR vs Bgt</th>}
                </tr>
              </thead>
              <tbody>
                {filasTabla.map((w) => (
                  <tr key={w.semana} className={`border-t ${line} ${w.semana === ultKey ? (darkMode ? 'bg-indigo-500/10' : 'bg-indigo-50') : ''}`}>
                    <td className="py-1.5 px-2 whitespace-nowrap">
                      <span className="font-semibold">{sem(w)}</span> <span className={`text-xs ${muted}`}>{ddmm(w.desde)}–{ddmm(w.hasta)}{w.parcial ? ' · parcial' : ''}</span>
                    </td>
                    {KPIS.map(([k, , f]) => (
                      <td key={k} className="py-1.5 px-2 text-right whitespace-nowrap">
                        {f(w.act[k])} <Var v={w.yoy ? w.yoy[k] : null} className="inline-block w-16 text-xs" />
                      </td>
                    ))}
                    {conBgt && <td className="py-1.5 px-2 text-right"><Cumpl v={bgtDe(w, 'gb')} /></td>}
                    {conBgt && <td className="py-1.5 px-2 text-right"><Cumpl v={bgtDe(w, 'nr')} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className={`text-[11px] ${muted}`}>
            Semana ISO lun–dom · LY = misma semana del año anterior · USD nominales
            {conBgt ? '' : ` · sin Budget${viaje ? ' (no abre Nac/Int)' : ''}`}
            {(data.avisos || []).map((a) => ` · ${a}`)}
          </p>
        </div>
      )}
    </section>
  );
};

export default OnePagerSemanal;
