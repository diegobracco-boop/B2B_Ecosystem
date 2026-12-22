import React, { useEffect, useRef, useState } from 'react';
import './querymode.css';

// Modo query de HTML WORLD (mismo comportamiento que el del tablero de API, Dashboard_Managerial_B2B/b2b-api/js/query_mode.js):
// tocando "B2B · Canal HTML" de la cabecera pide una contraseña; con el modo activo cada card muestra un botón "SQL" que abre un panel con
// la query real que alimenta el dato (tablas, script, función, JSON de destino, parámetros). Las queries salen de queries.json, que genera
// Daily_Dashboard/export_queries_html_world.py llamando a las funciones reales de los syncs (nada escrito a mano). Candado COSMÉTICO: el
// JSON es público para quien tenga acceso al tablero; la clave solo evita activarlo sin querer (clave propia de HTML WORLD).
const KEY = 'hw-qmode';
const HASH = '8d7de63b12531401edae34cb654289f0bcbba0828e594c38f14fae78f3020d84';
const CARD = 'main section, main [class*="rounded-2xl"][class*="border"]';

const qmStore = { on: false, subs: new Set<() => void>() };
try { qmStore.on = sessionStorage.getItem(KEY) === '1'; } catch { /* sin sessionStorage: arranca apagado */ }
const qmSet = (v: boolean) => {
  qmStore.on = v;
  try { if (v) sessionStorage.setItem(KEY, '1'); else sessionStorage.removeItem(KEY); } catch { /* nada */ }
  qmStore.subs.forEach((f) => f());
};
// Para la cabecera: pide la clave si está apagado, lo apaga si está prendido
export const queryModeToggle = () => { if (qmStore.on) qmSet(false); else window.dispatchEvent(new Event('hw-qm-ask')); };
export const useQueryModeOn = () => {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); qmStore.subs.add(f); return () => { qmStore.subs.delete(f); }; }, []);
  return qmStore.on;
};

const sha256 = (s: string) => {
  if (!window.crypto || !crypto.subtle) return Promise.reject(new Error('sin crypto'));
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then((buf) => Array.from(new Uint8Array(buf)).map((x) => x.toString(16).padStart(2, '0')).join(''));
};

// ── Resaltado de SQL liviano (sin librerías) ──
const KWS = new Set(('SELECT FROM WHERE AND OR NOT IN IS NULL AS ON LEFT RIGHT INNER OUTER FULL CROSS JOIN GROUP BY ORDER HAVING LIMIT UNION ALL DISTINCT CASE WHEN THEN ELSE END WITH OVER PARTITION BETWEEN LIKE ILIKE EXISTS VALUES DATE INTERVAL TRUE FALSE ASC DESC GROUPING SETS CAST TRY_CAST ROWS RANGE PRECEDING FOLLOWING CURRENT ROW FILTER UNNEST').split(' '));
const TOK = /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:[^']|'')*')|("[^"]*")|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w$]*(?:\.[A-Za-z_][\w$]*)*)|([^\w\s])/g;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const highlight = (sql: string) => {
  let out = '', last = 0, m: RegExpExecArray | null;
  TOK.lastIndex = 0;
  while ((m = TOK.exec(sql))) {
    out += esc(sql.slice(last, m.index)); last = TOK.lastIndex;
    const t = m[0]; let cls: string | null = null;
    if (m[1]) cls = 'c'; else if (m[2]) cls = 's'; else if (m[3]) cls = 'q'; else if (m[4]) cls = 'n';
    else if (m[5]) {
      if (KWS.has(t.toUpperCase())) cls = 'k';
      else if (/^\s*\(/.test(sql.slice(TOK.lastIndex, TOK.lastIndex + 2))) cls = 'f';
      else if (/^(data\.)?(lake|raw|analytics)\./i.test(t)) cls = 't';
    } else if (m[6]) cls = /[(),]/.test(t) ? 'p' : 'o';
    out += cls ? `<span class="qm-${cls}">${esc(t)}</span>` : esc(t);
  }
  return out + esc(sql.slice(last));
};
const codeHtml = (sql: string) => highlight(sql).split('\n').map((l, i) => `<span class="qm-ln" data-n="${i + 1}">${l || ' '}</span>`).join('');

let QDATA: any = null, QLOAD: Promise<any> | null = null;
const loadQueries = () => {
  if (QDATA) return Promise.resolve(QDATA);
  if (!QLOAD) {
    QLOAD = fetch(`${(window as any).__HW_BASE__ || ''}/queries.json?v=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => { QDATA = d; return d; })
      .catch((e) => { QLOAD = null; throw e; });
  }
  return QLOAD;
};

const cardTitle = (c: Element) => {
  const t = c.querySelector('h1, h2, h3, h4');
  return t ? (t.textContent || '').replace(/\s+/g, ' ').trim() : '';
};

/** tab = clave de la pestaña en queries.json → pestanas (onepager, semanal, producto, recurrencia, comisiones, venta, agencias, pagos, quesevende, kam) */
export const QueryMode = ({ tab, darkMode }: { tab: string; darkMode: boolean }) => {
  const on = useQueryModeOn();
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<{ title: string; ids: string[] } | null>(null);
  const [data, setData] = useState<any>(null);
  const [loadErr, setLoadErr] = useState('');
  const [sel, setSel] = useState('');
  const [copied, setCopied] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  const curCard = useRef<Element | null>(null);
  const tabRef = useRef(tab); tabRef.current = tab;
  const dataRef = useRef<any>(null); dataRef.current = data;

  useEffect(() => { document.documentElement.setAttribute('data-qm', darkMode ? 'dark' : 'light'); }, [darkMode]);
  useEffect(() => { document.documentElement.classList.toggle('qm-on', on); }, [on]);
  useEffect(() => { const f = () => { setAsk(true); setErr(''); }; window.addEventListener('hw-qm-ask', f); return () => window.removeEventListener('hw-qm-ask', f); }, []);
  useEffect(() => { if (ask && inp.current) inp.current.focus(); }, [ask]);

  // Con el modo activo: bajar queries.json y poner el botón SQL en cada card (MutationObserver: React re-renderiza)
  useEffect(() => {
    if (!on) { document.querySelectorAll('.qm-btn').forEach((b) => b.remove()); document.querySelectorAll('.qm-host').forEach((c) => c.classList.remove('qm-host', 'qm-src')); setOpen(null); return; }
    loadQueries().then(setData, (e) => setLoadErr(String(e.message || e)));
    let raf = 0;
    const decorate = () => {
      raf = 0;
      document.querySelectorAll(CARD).forEach((c) => {
        if (c.parentElement && c.parentElement.closest(CARD)) return;       // solo la card más externa
        if (c.querySelector(':scope > .qm-btn')) return;
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'qm-btn'; b.title = 'Ver la query de este visual';
        b.setAttribute('aria-label', `Ver la query SQL de ${cardTitle(c) || 'este visual'}`);
        b.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>SQL';
        b.onclick = (ev) => {
          ev.stopPropagation();
          if (curCard.current) curCard.current.classList.remove('qm-src');
          curCard.current = c; c.classList.add('qm-src');
          loadQueries().then((d) => {
            const ids = ((d.pestanas || {})[tabRef.current] || []).filter((id: string) => d.queries[id]);
            setData(d); setSel(ids[0] || ''); setOpen({ title: cardTitle(c) || 'Visual', ids });
          }, (e) => { setLoadErr(String(e.message || e)); setOpen({ title: cardTitle(c) || 'Visual', ids: [] }); });
        };
        c.classList.add('qm-host'); c.appendChild(b);
      });
    };
    const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(decorate); });
    mo.observe(document.querySelector('main') || document.body, { childList: true, subtree: true });
    decorate();
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [on, tab]);

  const close = () => { setOpen(null); if (curCard.current) { curCard.current.classList.remove('qm-src'); curCard.current = null; } };
  useEffect(() => { if (!open) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = inp.current ? inp.current.value : '';
    sha256(v).then((x) => {
      if (x === HASH) { setAsk(false); qmSet(true); }
      else { setErr('Contraseña incorrecta.'); if (inp.current) inp.current.select(); }
    }, () => setErr('El navegador no permite validar la contraseña (hace falta https o localhost).'));
  };

  const q = open && data && sel ? data.queries[sel] : null;
  const copy = () => {
    if (!q) return;
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(q.sql).then(done, () => {});
  };

  return (
    <>
      {ask && (
        <>
          <div className="qm-scrim" onClick={() => setAsk(false)} />
          <form className="qm-dlg" role="dialog" aria-modal="true" aria-labelledby="qm-dlg-t" onSubmit={submit} onKeyDown={(e) => { if (e.key === 'Escape') setAsk(false); }}>
            <div className="qm-dlg-ic" aria-hidden="true">&lt;/&gt;</div>
            <h2 id="qm-dlg-t">Modo query</h2>
            <p>Muestra la query SQL detrás de cada visual. Ingresá la contraseña para activarlo.</p>
            <label htmlFor="qm-pass" className="qm-lbl">Contraseña</label>
            <input ref={inp} id="qm-pass" type="password" className="qm-inp" autoComplete="off" spellCheck={false} />
            <div className="qm-err" role="alert">{err}</div>
            <div className="qm-acts">
              <button type="button" className="qm-b2" onClick={() => setAsk(false)}>Cancelar</button>
              <button type="submit" className="qm-b1">Activar</button>
            </div>
          </form>
        </>
      )}
      {open && (
        <>
          <div className="qm-scrim qm-pscrim" onClick={close} />
          <aside className="qm-panel qm-in" role="dialog" aria-modal="true" aria-labelledby="qm-p-t">
            <div className="qm-phead">
              <div className="qm-pkick"><span className="qm-dot" />Modo query</div>
              <h2 id="qm-p-t">{open.title}</h2>
              <div className="qm-psub">{open.ids.length} {open.ids.length === 1 ? 'query alimenta' : 'queries alimentan'} esta pestaña</div>
              <button type="button" className="qm-x" aria-label="Cerrar" onClick={close} style={{ position: 'absolute', top: 14, right: 14, fontSize: 22, lineHeight: 1, color: 'var(--text-2)', background: 'none', border: 0, cursor: 'pointer' }}>×</button>
            </div>
            {open.ids.length > 1 && data && (
              <div className="qm-tabs" role="tablist" aria-label="Queries de este visual">
                {open.ids.map((id, i) => (
                  <button key={id} type="button" role="tab" className="qm-tab" aria-selected={id === sel} onClick={() => setSel(id)}>
                    <span className="qm-tn">{String(i + 1).padStart(2, '0')}</span>{data.queries[id].titulo}
                  </button>
                ))}
              </div>
            )}
            <div className="qm-pbody">
              {loadErr && !data && <div className="qm-loading qm-errbox">No se pudo cargar queries.json ({loadErr}). Hay que correr py Daily_Dashboard/export_queries_html_world.py y rebuildear.</div>}
              {!loadErr && !data && <div className="qm-loading">Cargando queries…</div>}
              {data && !q && <div className="qm-loading">Esta pestaña no tiene queries mapeadas.</div>}
              {q && (
                <div className="qm-q">
                  <dl className="qm-meta">
                    <div className="qm-kv qm-wide"><dt>Tabla fuente</dt><dd className="qm-chips">{(q.tablas || []).map((t: string) => <span key={t} className="qm-chip">{t.replace(/^data\./, '')}</span>)}</dd></div>
                    <div className="qm-kv"><dt>Script</dt><dd className="mono">{q.script}</dd></div>
                    <div className="qm-kv"><dt>Función</dt><dd className="mono">{q.funcion}</dd></div>
                    <div className="qm-kv"><dt>Llega a</dt><dd className="mono">{q.json}</dd></div>
                    <div className="qm-kv"><dt>Parámetros</dt><dd>{q.parametros || '—'}</dd></div>
                    {q.variantes ? <div className="qm-kv qm-wide"><dt>Variantes</dt><dd>{q.variantes}</dd></div> : null}
                  </dl>
                  <div className="qm-codewrap">
                    <div className="qm-codebar">
                      <span className="qm-lang">SQL · Trino</span><span className="qm-lines">{q.sql.split('\n').length} líneas</span>
                      <button type="button" className={`qm-copy${copied ? ' ok' : ''}`} onClick={copy}>{copied ? 'Copiada' : 'Copiar'}</button>
                    </div>
                    <pre className="qm-code" tabIndex={0} aria-label="Query SQL" dangerouslySetInnerHTML={{ __html: codeHtml(q.sql) }} />
                  </div>
                  <p className="qm-foot">Generado por Daily_Dashboard/export_queries_html_world.py el {new Date(data.generated_at).toLocaleString('es-AR')}. Las fechas son de ejemplo: cada sync usa las suyas al correr.</p>
                </div>
              )}
            </div>
          </aside>
        </>
      )}
    </>
  );
};
