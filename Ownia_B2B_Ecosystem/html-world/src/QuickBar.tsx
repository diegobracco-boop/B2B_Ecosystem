// Controles compactos de la barra de filtros fija (una sola línea). Los filtros menos usados quedan en "Más filtros".
import React from 'react';

const base = (darkMode) => (darkMode
  ? 'bg-slate-950 border-slate-800 text-slate-100 hover:border-indigo-500/50'
  : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-indigo-300');

export const QSelect = ({ label, value, onChange, options, defaultValue, darkMode, title, disabled }: any) => {
  const activo = defaultValue !== undefined && value !== defaultValue;
  return (
    <label className="flex items-center gap-1.5 shrink-0" title={title}>
      <span className={`text-[10px] font-bold uppercase tracking-wider ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className={`h-8 max-w-[150px] rounded-lg border px-2 text-xs font-semibold outline-none cursor-pointer disabled:opacity-50 ${activo ? 'border-indigo-500 ' + (darkMode ? 'bg-indigo-500/10 text-indigo-200' : 'bg-indigo-50 text-indigo-800') : base(darkMode)}`}
      >
        {options.map((o) => <option key={String(o.value)} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
};

export const QSeg = ({ label, value, onChange, options, darkMode, disabled }: any) => (
  <div className="flex items-center gap-1.5 shrink-0" role="group" aria-label={label}>
    <span className={`text-[10px] font-bold uppercase tracking-wider ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>{label}</span>
    <div className={`flex h-8 overflow-hidden rounded-lg border text-xs font-semibold ${darkMode ? 'border-slate-800' : 'border-slate-200'} ${disabled ? 'opacity-50' : ''}`}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          disabled={disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`px-2.5 whitespace-nowrap cursor-pointer ${value === o.value ? 'bg-indigo-600 text-white' : darkMode ? 'bg-slate-950 text-slate-300 hover:bg-slate-900' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
        >{o.label}</button>
      ))}
    </div>
  </div>
);
