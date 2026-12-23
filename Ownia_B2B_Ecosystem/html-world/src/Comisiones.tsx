import React, { useEffect, useMemo, useRef, useState } from 'react';

// Panel "Comisión por producto, componente de carrito y agencia" de la pestaña Comisiones.
// Datos: GET <HW_BASE>/comisiones (server/html-world-comisiones.js ← html_world.json.agencias_prod). País = el del encabezado.
const CARRITO = 'Packages General';
const usd = (v) => (v == null || !Number.isFinite(v) ? '–' : Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1).replace('.', ',')}M` : Math.abs(v) >= 1e3 ? `$${(v / 1e3).toFixed(1).replace('.', ',')}K` : `$${Math.round(v)}`);
const pct = (v) => (v == null || !Number.isFinite(v) ? '–' : `${(v * 100).toFixed(2)}%`);
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const mesTxt = (m) => `${MES[+m.slice(5, 7) - 1]} ${m.slice(2, 4)}`;

// ── Estado compartido con la barra de búsqueda (App.tsx → parseComisionesQuery) ──────────────────────────────
const EMPTY = { producto: '', componente: '', viaje: '', kam: '' };   // viaje: '' = todo · 'Nac' · 'Int'
const store = { f: { ...EMPTY }, kams: [], subs: new Set() };
const emit = () => store.subs.forEach((fn) => fn());
export const comisionesPatch = (p) => { store.f = { ...store.f, ...p }; emit(); };
export const comisionesReset = () => { store.f = { ...EMPTY }; emit(); };
const useStore = () => { const [, tick] = useState(0); useEffect(() => { const fn = () => tick((n) => n + 1); store.subs.add(fn); return () => { store.subs.delete(fn); }; }, []); return store.f; };

const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const PROD = [['Packages General', /\b(carrito|carritos|paquetes?|packages?)\b/], ['Hotels', /\b(hoteles|hotels?|hoteleria)\b/], ['Flights', /\b(vuelos?|flights?|aereos?|pasajes)\b/],
  ['Dest. Serv.', /\b(actividades|dest(?:ino)?s? ?serv\w*|tours?)\b/], ['Insurance', /\b(seguros?|asistencia|insurance)\b/], ['Cars', /\b(autos?|cars?|alquiler de autos)\b/], ['Vacation Rentals', /\b(alquileres|rentals?)\b/]];
const COMP = [['Vuelos', /\bvuelos?\b/], ['Hoteles', /\bhoteles\b/], ['Excursiones', /\bexcursion(?:es)?\b/], ['Traslados', /\btraslados?\b/], ['Disney', /\bdisney\b/], ['Universal', /\buniversal\b/],
  ['SeaWorld', /\bsea ?world\b/], ['Busch Gardens', /\bbusch\b/], ['Espectáculos', /\bespectaculos?\b/], ['Alquileres', /\balquileres\b/], ['Autos', /\bautos?\b/]];
/** Lee de la barra los filtros de Comisiones. Devuelve { patch, actions }; el país lo resuelve la barra (encabezado). */
export const parseComisionesQuery = (raw) => {
  const q = norm(raw), patch = {}, actions = [];
  if (/\b(limpiar|reset|borrar filtros)\b/.test(q)) return { patch: { ...EMPTY }, actions: ['Filtros de Comisiones → limpios'] };
  const carrito = /\b(carrito|carritos|paquetes?|packages?)\b/.test(q);
  const compSolo = /\b(disney|universal|sea ?world|busch)\b/.test(q);   // estos solo existen como componente del carrito
  if (carrito || compSolo) {
    patch.producto = 'Packages General';
    const c = COMP.find(([, re]) => re.test(q));
    if (c) { patch.componente = c[0]; actions.push('Carrito → ' + c[0]); } else { patch.componente = ''; actions.push('Producto → Carrito'); }
  } else {
    const p = PROD.find(([, re]) => re.test(q));
    if (p) { patch.producto = p[0]; patch.componente = ''; actions.push('Producto → ' + p[0]); }
  }
  if (/\b(nac|nacional(?:es)?|domestic[oa]s?)\b/.test(q)) { patch.viaje = 'Nac'; actions.push('Venta → Nacional'); }
  else if (/\b(int|internacional(?:es)?)\b/.test(q)) { patch.viaje = 'Int'; actions.push('Venta → Internacional'); }
  if (/\b(s\/kam|sin kam)\b/.test(q)) { patch.kam = 'SIN KAM'; actions.push('KAM → Sin KAM'); }
  else {
    const m = q.match(/\bkam\s+([a-z0-9._]+)/);
    if (m) { const k = store.kams.find((x) => norm(x).includes(m[1])); if (k) { patch.kam = k; actions.push('KAM → ' + k); } }
  }
  return { patch, actions };
};

export const ComisionesDetalle = ({ base, country, darkMode }) => {
  const { producto, componente, viaje, kam } = useStore();
  const setProducto = (v) => comisionesPatch({ producto: v });
  const setComponente = (v) => comisionesPatch({ componente: v });
  const setViaje = (v) => comisionesPatch({ viaje: v });
  const setKam = (v) => comisionesPatch({ kam: v });
  const [agencia, setAgencia] = useState(null);          // { code, name }
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [verTodas, setVerTodas] = useState(false);
  const seq = useRef(0);

  // Cambiar de país puede dejar sin datos al producto o a la agencia elegidos: se limpian.
  useEffect(() => { setAgencia(null); setQ(''); }, [country]);   // producto / componente / Nac-Int / KAM se mantienen al cambiar de país (la barra los setea junto con el país)

  useEffect(() => {
    const n = ++seq.current;
    const p = new URLSearchParams({ pais: country || 'Total' });
    if (producto) p.set('producto', producto);
    if (componente) p.set('componente', componente);
    if (agencia) p.set('agencia', agencia.code);
    if (viaje) p.set('viaje', viaje);
    if (kam) p.set('kam', kam);
    if (q.trim().length >= 2 && !agencia) p.set('q', q.trim());
    setCargando(true);
    const t = setTimeout(() => {
      fetch(`${base}/comisiones?${p}`, { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((j) => { if (n === seq.current) { setData(j); setError(''); if (j.opcionesKam) { store.kams = j.opcionesKam; if (store.f.kam && !j.opcionesKam.includes(store.f.kam)) comisionesPatch({ kam: '' }); } } })
        .catch((e) => { if (n === seq.current) setError(String(e.message || e)); })
        .finally(() => { if (n === seq.current) setCargando(false); });
    }, 200);
    return () => clearTimeout(t);
  }, [base, country, producto, componente, agencia, viaje, kam, q]);

  const card = `rounded-2xl border p-5 ${darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'}`;
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  const field = `w-full rounded-lg border px-3 py-2 text-sm outline-none ${darkMode ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-800'}`;
  const th = `text-left text-[11px] uppercase font-semibold py-2 ${muted}`;
  const filtrosActivos = (producto ? 1 : 0) + (componente ? 1 : 0) + (agencia ? 1 : 0) + (viaje ? 1 : 0) + (kam ? 1 : 0);
  const maxMes = useMemo(() => Math.max(1, ...((data && data.mensual) || []).map((m) => m.comision)), [data]);

  if (error) return <div className={`${card} text-sm text-red-400`}>No se pudo cargar el detalle de comisiones: {error}</div>;
  if (data && data.disponible === false) return <div className={`${card} text-sm ${muted}`}>Detalle por producto y agencia no disponible: {data.motivo}</div>;

  const opciones = (data && data.opcionesProducto) || [];
  const comps = (data && data.componentesCarrito) || [];
  const top = data ? (verTodas ? data.topAgencias : data.topAgencias.slice(0, 15)) : [];

  return (
    <section className={`${card} space-y-5`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Comisión por producto, componente y agencia</h3>
          <p className={`text-xs mt-1 ${muted}`}>
            {country && country !== 'Total' ? country : 'Todos los países'} · YTD FY27 cerrado{data ? ` (hasta ${mesTxt(data.ultimoCerrado)})` : ''} · comisión en positivo, base reconocimiento
          </p>
        </div>
        {filtrosActivos > 0 && (
          <button className="text-xs font-semibold text-indigo-400 hover:text-indigo-300" onClick={() => { comisionesReset(); setAgencia(null); setQ(''); }}>
            Limpiar filtros ({filtrosActivos})
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {(!data || data.conViaje) && (
          <div className="text-xs font-semibold">
            <span className={muted}>Venta</span>
            <div className="mt-1 flex rounded-lg border overflow-hidden text-sm" role="group" aria-label="Venta nacional o internacional">
              {[['', 'Todas'], ['Nac', 'Nac'], ['Int', 'Int']].map(([v, l]) => (
                <button key={v} type="button" onClick={() => setViaje(v)} className={`flex-1 px-3 py-2 ${viaje === v ? 'bg-indigo-600 text-white' : darkMode ? 'bg-slate-950 text-slate-300' : 'bg-white text-slate-700'}`}>{l}</button>
              ))}
            </div>
          </div>
        )}
        <label className="text-xs font-semibold">
          <span className={muted}>Producto</span>
          <select className={`${field} mt-1`} value={componente ? CARRITO : producto}
            onChange={(e) => comisionesPatch({ producto: e.target.value, componente: '' })}>
            <option value="">Todos</option>
            {opciones.map((p) => <option key={p} value={p}>{p === CARRITO ? 'Carrito (Packages General)' : p}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold">
          <span className={muted}>Componente del carrito</span>
          <select className={`${field} mt-1 disabled:opacity-40`} value={componente} disabled={(componente ? CARRITO : producto) !== CARRITO}
            onChange={(e) => setComponente(e.target.value)}>
            <option value="">Todos los componentes</option>
            {comps.map((c) => <option key={c.componente} value={c.componente}>{c.componente} · {usd(c.comision)}</option>)}
          </select>
          {(componente ? CARRITO : producto) !== CARRITO && <span className={`block mt-1 font-normal ${muted}`}>Elegí el producto Carrito para abrirlo</span>}
        </label>
        <label className="text-xs font-semibold">
          <span className={muted}>Ejecutivo (KAM)</span>
          <select className={`${field} mt-1`} value={kam} onChange={(e) => setKam(e.target.value)}>
            <option value="">Todos</option>
            {((data && data.opcionesKam) || []).map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
        <div className="text-xs font-semibold relative">
          <span className={muted}>Agencia</span>
          {agencia ? (
            <div className={`${field} mt-1 flex items-center justify-between gap-2`}>
              <span className="truncate">{agencia.name}</span>
              <button className="text-slate-400 hover:text-slate-200" onClick={() => { setAgencia(null); setQ(''); }} aria-label="Quitar agencia">✕</button>
            </div>
          ) : (
            <>
              <input className={`${field} mt-1`} placeholder="Buscar por nombre o código…" value={q} onChange={(e) => setQ(e.target.value)} />
              {q.trim().length >= 2 && data && data.agenciasBuscadas && (
                <div className={`absolute z-20 left-0 right-0 mt-1 rounded-lg border max-h-64 overflow-auto ${darkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200 shadow-lg'}`}>
                  {data.agenciasBuscadas.length === 0 && <div className={`px-3 py-2 font-normal ${muted}`}>Sin agencias con comisión para ese texto</div>}
                  {data.agenciasBuscadas.map((a) => (
                    <button key={a.code} className={`block w-full text-left px-3 py-2 font-normal ${darkMode ? 'hover:bg-white/5' : 'hover:bg-slate-100'}`}
                      onClick={() => { setAgencia({ code: a.code, name: a.name }); setQ(''); }}>
                      {a.name} <span className={muted}>· {a.code} · {usd(a.comision)}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {!data ? <div className={`text-sm ${muted}`}>Cargando…</div> : (
        <div className={cargando ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            {[['Comisión YTD', usd(data.kpis.comision)], ['% sobre GB', pct(data.kpis.tasa)], ['GB del recorte', usd(data.kpis.gb)], ['Agencias comisionadas', data.kpis.agencias.toLocaleString('es-AR')]].map(([l, v]) => (
              <div key={l} className={`rounded-xl border p-3 ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <div className={`text-[11px] uppercase font-semibold ${muted}`}>{l}</div>
                <div className="text-xl font-bold tabular-nums mt-1">{v}</div>
              </div>
            ))}
          </div>

          <div className="mt-5">
            <div className={`text-[11px] uppercase font-semibold mb-2 ${muted}`}>Comisión por mes</div>
            <div className="flex items-end gap-2 h-28">
              {data.mensual.map((m) => (
                <div key={m.mes} className="flex-1 flex flex-col items-center justify-end h-full" title={`${mesTxt(m.mes)}: ${usd(m.comision)} · ${pct(m.tasa)} del GB`}>
                  <span className={`text-[10px] tabular-nums ${muted}`}>{usd(m.comision)}</span>
                  <div className="w-full rounded-t bg-indigo-500/80" style={{ height: `${Math.max(2, (m.comision / maxMes) * 80)}%` }} />
                  <span className={`text-[10px] mt-1 ${muted}`}>{mesTxt(m.mes)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div>
              <div className={`text-[11px] uppercase font-semibold mb-1 ${muted}`}>Por producto{producto === CARRITO || componente ? ' (Carrito)' : ''}</div>
              <table className="w-full text-sm">
                <thead><tr><th className={th}>Producto</th><th className={`${th} text-right`}>Comisión</th><th className={`${th} text-right`}>% GB</th></tr></thead>
                <tbody>
                  {data.porProducto.map((p) => (
                    <tr key={p.producto} className={`border-t ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
                      <td className="py-1.5">{p.producto === CARRITO ? 'Carrito' : p.producto}</td>
                      <td className="py-1.5 text-right tabular-nums">{usd(p.comision)}</td>
                      <td className="py-1.5 text-right tabular-nums">{pct(p.tasa)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(producto === CARRITO || componente || (!producto && comps.length > 0)) && comps.length > 0 && (
                <>
                  <div className={`text-[11px] uppercase font-semibold mt-4 mb-1 ${muted}`}>Componentes del carrito</div>
                  <table className="w-full text-sm">
                    <tbody>
                      {comps.map((c) => (
                        <tr key={c.componente} className={`border-t cursor-pointer ${darkMode ? 'border-slate-800 hover:bg-white/5' : 'border-slate-100 hover:bg-slate-50'}`}
                          onClick={() => comisionesPatch({ producto: CARRITO, componente: c.componente })}>
                          <td className="py-1.5">{c.componente}</td>
                          <td className="py-1.5 text-right tabular-nums">{usd(c.comision)}</td>
                          <td className="py-1.5 text-right tabular-nums">{pct(c.tasa)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
            <div>
              <div className={`text-[11px] uppercase font-semibold mb-1 ${muted}`}>Top agencias del recorte</div>
              <table className="w-full text-sm">
                <thead><tr><th className={th}>Agencia</th><th className={th}>KAM</th><th className={`${th} text-right`}>Comisión</th><th className={`${th} text-right`}>% GB</th></tr></thead>
                <tbody>
                  {top.map((a) => (
                    <tr key={a.code} className={`border-t cursor-pointer ${darkMode ? 'border-slate-800 hover:bg-white/5' : 'border-slate-100 hover:bg-slate-50'}`} onClick={() => setAgencia({ code: a.code, name: a.name })}>
                      <td className="py-1.5 pr-2 truncate max-w-[220px]">{a.name}</td>
                      <td className={`py-1.5 pr-2 truncate max-w-[120px] ${muted}`}>{a.kam}</td>
                      <td className="py-1.5 text-right tabular-nums">{usd(a.comision)}</td>
                      <td className="py-1.5 text-right tabular-nums">{pct(a.tasa)}</td>
                    </tr>
                  ))}
                  {top.length === 0 && <tr><td colSpan={4} className={`py-3 ${muted}`}>Sin comisión para este recorte</td></tr>}
                </tbody>
              </table>
              {data.topAgencias.length > 15 && (
                <button className="text-xs font-semibold text-indigo-400 mt-2" onClick={() => setVerTodas((v) => !v)}>{verTodas ? 'Ver menos' : `Ver las ${data.topAgencias.length}`}</button>
              )}
            </div>
          </div>
          <p className={`text-[11px] mt-4 ${muted}`}>{data.nota} Brasil: la línea de comisión (affiliates) solo existe en vuelos y en el carrito de vuelos; hoteles y el resto la netean en fees, por eso salen en cero.</p>
        </div>
      )}
    </section>
  );
};
