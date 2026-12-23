import React, { useEffect, useRef, useState } from 'react';

// Pestaña "Semanal": tabla de KPIs comerciales del canal HTML por semana ISO (o por mes) + highlights automáticos.
// Datos: GET <HW_BASE>/semanal?modo=semanal|mensual&pais=&base=gd|ri (server/html-world-semanal.js). Filas sin fuente aún: se muestran en gris con "–".
const fmtVal = (v, fmt) => {
  if (v == null || !Number.isFinite(v)) return '–';
  if (fmt === 'pct') return `${v.toFixed(1)}%`;
  if (fmt === 'dec') return v.toFixed(1);
  if (fmt === 'cnt') {
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e6) return `${s}${(a / 1e6).toFixed(1).replace('.', ',')}M`;
    if (a >= 1e3) return `${s}${(a / 1e3).toFixed(1).replace('.', ',')}K`;
    return `${s}${Math.round(a)}`;
  }
  if (fmt === 'usd') {
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1).replace('.', ',')}M`;
    if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1).replace('.', ',')}K`;
    return `${s}$${Math.round(a)}`;
  }
  return Math.round(v).toLocaleString('en-US');
};
const fmtVar = (v, dir) => (v == null || !Number.isFinite(v) ? '' : dir === 'pp' ? `${Math.abs(v).toFixed(1)} pp` : `${Math.abs(v).toFixed(1)}%`);
const HEAD = '#4472c4', LABEL_BG = '#dce1f2';

export const SemanalTab = ({ base, country, darkMode }) => {
  const [modo, setModo] = useState('semanal');
  const [organic, setOrganic] = useState(true);   // default Organic (TC Budget FY27); apagado = USD nominal
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const n = ++seq.current;
    const p = new URLSearchParams({ modo, pais: country || 'Total', base: 'gd', organic: organic ? '1' : '0' });
    setCargando(true);
    fetch(`${base}/semanal?${p}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => { if (n === seq.current) { setData(j); setError(''); } })
      .catch((e) => { if (n === seq.current) setError(String(e.message || e)); })
      .finally(() => { if (n === seq.current) setCargando(false); });
  }, [base, country, modo, organic]);

  const card = `rounded-2xl border p-5 ${darkMode ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200/90 shadow-sm'}`;
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  if (error) return <div className={`${card} text-sm text-red-400`}>No se pudo cargar Semanal: {error}</div>;
  if (data && data.disponible === false) return <div className={`${card} text-sm ${muted}`}>Semanal no disponible: {data.motivo}</div>;

  const tabla = (titulo, filas) => (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px] border-separate border-spacing-0">
        <thead>
          <tr>
            <th className="text-left px-3 py-2 text-white font-bold rounded-tl-md" style={{ background: HEAD }}>{titulo}</th>
            {data.cols.map((c, i) => (
              <th key={i} className="px-2 py-2 text-white font-bold text-center whitespace-nowrap" style={{ background: HEAD }} title={`${c.desde} → ${c.hasta}${c.parcial ? ' (parcial)' : ''}`}>
                {c.label}{c.parcial ? '*' : ''}{c.proy ? <div className="text-[9px] font-normal opacity-80">Act+RR</div> : null}
              </th>
            ))}
            {data.cmpKeys.map((k, i) => (
              <th key={k} className={`px-2 py-2 font-bold text-center whitespace-nowrap ${i === data.cmpKeys.length - 1 ? 'rounded-tr-md' : ''} ${darkMode ? 'text-slate-200' : 'text-slate-700'}`} style={{ background: darkMode ? '#1e293b' : '#e8ecf6' }}>{data.cmpLabels[k]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.k} className={f.disponible ? '' : 'opacity-50'} title={f.pendiente ? `Pendiente: ${f.pendiente}` : undefined}>
              <td className={`px-3 py-1.5 border-b ${f.sub ? 'pl-6 text-[12px]' : 'font-semibold'} ${darkMode ? 'border-slate-800 text-slate-200' : 'border-slate-200 text-slate-800'}`} style={{ background: darkMode ? '#1e293b' : LABEL_BG }}>{f.l}</td>
              {f.vals.map((v, i) => (
                <td key={i} className={`px-2 py-1.5 text-center tabular-nums border-b ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>{fmtVal(v, f.fmt)}</td>
              ))}
              {data.cmpKeys.map((k) => {
                const v = f.vs[k];
                const ok = v != null && Number.isFinite(v);
                const pos = ok && v >= 0;
                return (
                  <td key={k} className={`px-2 py-1.5 text-center tabular-nums whitespace-nowrap border-b ${darkMode ? 'border-slate-800' : 'border-slate-200'} ${ok ? (pos ? 'text-emerald-600' : 'text-red-500') : ''}`}>
                    {ok ? <><span className="text-[10px] mr-1">{pos ? '▲' : '▼'}</span>{fmtVar(v, f.dir)}</> : ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const ult = data && data.cols.length ? data.cols[data.cols.length - 1] : null;
  const tituloHl = ult ? (data.modo === 'semanal' ? `Highlights ${ult.label}` : `Highlights ${ult.label}`) : 'Highlights';

  return (
    <section className={`${card} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Semanal comercial · canal HTML</h3>
          <p className={`text-xs ${muted}`}>
            {country && country !== 'Total' ? country : 'Todos los países'} · GD (reserva){data ? ` · real al ${data.hasta.slice(8)}/${data.hasta.slice(5, 7)}` : ''} · {organic ? 'Organic (TC Budget FY27)' : 'USD nominal'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <div className={`flex overflow-hidden rounded-xl border text-sm font-semibold ${darkMode ? 'border-slate-700' : 'border-slate-200'}`} role="group" aria-label="Organic o nominal">
          {[[true, 'Organic'], [false, 'Nominal']].map(([v, l]) => (
            <button key={String(l)} type="button" onClick={() => setOrganic(v as boolean)} className={`px-4 py-2 cursor-pointer ${organic === v ? 'bg-indigo-600 text-white' : darkMode ? 'text-slate-300' : 'text-slate-700'}`}>{l}</button>
          ))}
        </div>
        <div className={`flex overflow-hidden rounded-xl border text-sm font-semibold ${darkMode ? 'border-slate-700' : 'border-slate-200'}`} role="group" aria-label="Semanal o mensual">
          {[['semanal', 'Semanal'], ['mensual', 'Mensual']].map(([v, l]) => (
            <button key={v} type="button" onClick={() => setModo(v)} className={`px-4 py-2 cursor-pointer ${modo === v ? 'bg-indigo-600 text-white' : darkMode ? 'text-slate-300' : 'text-slate-700'}`}>{l}</button>
          ))}
        </div>
        </div>
      </div>

      {!data ? <div className={`text-sm ${muted}`}>Cargando…</div> : (
        <div className={`grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_260px] gap-5 items-start ${cargando ? 'opacity-60' : ''} transition-opacity`}>
          <div className="space-y-5 min-w-0">
            {tabla('KPI', data.filas)}
            {tabla('Mix', data.mix)}
            <p className={`text-[11px] ${muted}`}>{data.nota} Filas en gris: sin fuente de datos todavía (pasá el mouse para ver cuál falta).</p>
          </div>
          <aside className="rounded-2xl p-5 text-white" style={{ background: '#1d4ed8' }}>
            <h4 className="text-lg font-extrabold mb-3">{tituloHl}</h4>
            {data.highlights.length === 0 ? <p className="text-sm opacity-80">Sin variaciones para destacar.</p> : (
              <ul className="space-y-3 text-[15px] leading-snug list-disc pl-5">
                {data.highlights.map((h, i) => (
                  <li key={i}>
                    <span className="font-bold">{h.metrica}</span> {h.verbo}{' '}
                    <span className={`font-bold ${h.signo === 'pos' ? 'text-emerald-300' : 'text-red-300'}`}>{h.v1}</span> {h.t1}
                    {h.v2 ? <>{' y '}<span className={`font-bold ${h.v2.startsWith('-') ? 'text-red-300' : 'text-emerald-300'}`}>{h.v2}</span> {h.t2}</> : null}
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}
    </section>
  );
};
