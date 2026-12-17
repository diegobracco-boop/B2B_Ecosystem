// Motor de la pestaña "Recurrencia" (sin React). KR "Accelerate Recurrence" del canal HTML: agencias que compran al menos 3 de las últimas 4 semanas
// comerciales (compra = orden no cancelada a la foto del corte; "frecuente" = roll_frecuentes_vivas de la card Metabase 171400).
// Entrada: `recurrencia` de GET /html-world/data = { agencias (recurrencia_agencias.json), serie (recurrencia_b2b.json), targets { 'AAAA-MM': { Total, Brasil, … } } }.
// agencias.rows = [id, nombre, pais, kam, director, m, gb]: m = [prev, ult, cur] con una máscara de 4 bits por corte (bit w = compró en la semana w de la
// ventana de 4 que termina en el corte; w = 0 la más vieja); gb = USD de las 6 últimas semanas (la última = la semana en curso).
// Cortes: prev = anteúltima semana cerrada, ult = última semana cerrada (el KR oficial), cur = semana en curso (parcial).

export const NO_KAM = '__sin', NO_DIR = '__sin';
export const CORTES = ['prev', 'ult', 'cur'];
export const CORTE_NAME = { prev: 'Semana anterior', ult: 'Última semana cerrada', cur: 'Semana en curso' };
export const ESTADO_NAME = { all: 'Todas', cumple: 'Cumplen', riesgo: 'En riesgo', cayo: 'Cayeron', nuevo: 'Se sumaron' };
export const ORDEN_NAME = { prioridad: 'Prioridad', gb: 'GB', nombre: 'Nombre' };
export const PAGE = 40;

export const DEFAULT_RSTATE = { corte: 'ult', pais: 'all', kam: 'all', dir: 'all', ags: [], estado: 'all', orden: 'prioridad' };

export const norm = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const pop = (m) => ((m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1));
export const PAIS_ORDEN = ['Brasil', 'México', 'Argentina', 'Colombia', 'Chile', 'Perú', 'Otros'];
// País de la card (recurrencia_b2b.json) → nombre del tablero
const PAIS_CARD = { brasil: 'Brasil', mexico: 'México', colombia: 'Colombia', argentina: 'Argentina', chile: 'Chile', peru: 'Perú', 'other countries': 'Otros', globales: 'Otros' };
const ddmm = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');
export const semLbl = (desde) => {
  if (!desde) return '';
  const d = new Date(Date.parse(desde + 'T00:00:00Z') + 6 * 86400000).toISOString().slice(0, 10);
  return ddmm(desde) + '–' + ddmm(d);
};
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const mesLbl = (ym) => (ym ? MES[+ym.slice(5, 7) - 1] + ' ' + ym.slice(2, 4) : '');

export function createRecurrenciaEngine(raw) {
  const ag = raw.agencias, cortes = ag.cortes, targets = raw.targets || null;
  const START = { prev: 0, ult: 1, cur: 2 };
  const A = ag.rows.map((r) => ({
    id: r[0], nombre: r[1], pais: r[2], kam: r[3] === 'SIN KAM' ? NO_KAM : r[3], dir: r[4] === 'Sin director' ? NO_DIR : r[4], m: r[5], gb: r[6],
    key: norm(r[1] + ' ' + r[0]),
  }));
  const count = (list, f) => { const o = new Map(); list.forEach((a) => { const k = f(a); o.set(k, (o.get(k) || 0) + 1); }); return o; };
  const paisSet = new Set(A.map((a) => a.pais));
  const V = {
    paises: PAIS_ORDEN.filter((p) => paisSet.has(p)),
    kams: [...count(A.filter((a) => a.m.some((x) => pop(x) >= 2)), (a) => a.kam)].map(([k, n]) => ({ k, n })).sort((x, y) => y.n - x.n || (x.k < y.k ? -1 : 1)),
    dirs: [...count(A.filter((a) => a.m.some((x) => pop(x) >= 2)), (a) => a.dir)].map(([k, n]) => ({ k, n })).sort((x, y) => y.n - x.n || (x.k < y.k ? -1 : 1)),
    agOpts: A.filter((a) => a.m.some((x) => pop(x) >= 2)).sort((x, y) => y.gb.reduce((t, v) => t + v, 0) - x.gb.reduce((t, v) => t + v, 0)).map((a) => ({ id: a.id, nombre: a.nombre, sub: a.id + ' · ' + a.pais })),
  };
  const cut = (id) => cortes[CORTES.indexOf(id)];
  const targetOf = (ym, pais) => {
    const t = targets && targets[ym];
    if (!t) return null;
    const v = pais === 'all' ? t.Total : t[pais];
    return Number.isFinite(v) && v > 0 ? v : null;
  };

  function scope(S, withPais = true) {
    const nq = S.ags.length ? new Set(S.ags) : null;
    return A.filter((a) => (!withPais || S.pais === 'all' || a.pais === S.pais) && (S.kam === 'all' || a.kam === S.kam) && (S.dir === 'all' || a.dir === S.dir) && (!nq || nq.has(a.id)));
  }
  const hasScope = (S) => S.kam !== 'all' || S.dir !== 'all' || S.ags.length > 0;
  // nivel y movimiento de una agencia en el corte k (0 prev, 1 ult, 2 cur)
  function estadoDe(a, k) {
    const n = pop(a.m[k]), np = k > 0 ? pop(a.m[k - 1]) : null;
    return { n, np, nivel: n >= 3 ? 'cumple' : n === 2 ? 'riesgo' : 'bajo', cayo: np !== null && np >= 3 && n < 3, nuevo: np !== null && np < 3 && n >= 3 };
  }
  const tally = (list, k) => {
    const t = { cumple: 0, riesgo: 0, cayo: 0, nuevo: 0, prevCumple: k > 0 ? 0 : null };
    list.forEach((a) => {
      const e = estadoDe(a, k);
      if (e.nivel === 'cumple') t.cumple++; else if (e.nivel === 'riesgo') t.riesgo++;
      if (e.cayo) t.cayo++; if (e.nuevo) t.nuevo++;
      if (k > 0 && e.np >= 3) t.prevCumple++;
    });
    return t;
  };

  function compute(S) {
    const k = START[S.corte], c = cut(S.corte), ym = c.mes_comercial;
    const base = scope(S);
    const t = tally(base, k);
    const target = hasScope(S) ? null : targetOf(ym, S.pais);
    // tabla por país (sin el filtro de país; sí KAM / director / agencia)
    const sc = scope(S, false);
    const byPais = V.paises.map((p) => {
      const l = sc.filter((a) => a.pais === p), tt = tally(l, k);
      const tg = hasScope(S) ? null : targetOf(ym, p);
      return { pais: p, ...tt, target: tg, cumpl: tg ? tt.cumple / tg : null, delta: k > 0 ? tt.cumple - tt.prevCumple : null, active: S.pais === p };
    });
    const tAll = tally(sc, k), tgAll = hasScope(S) ? null : targetOf(ym, 'all');
    const total = { pais: 'Total', ...tAll, target: tgAll, cumpl: tgAll ? tAll.cumple / tgAll : null, delta: k > 0 ? tAll.cumple - tAll.prevCumple : null };
    // agencias del listado
    const win = START[S.corte];
    const rows = [];
    const f = S.estado;
    base.forEach((a) => {
      const e = estadoDe(a, k);
      if (e.n === 0 && !e.cayo) return;
      if (f === 'cumple' && e.nivel !== 'cumple') return;
      if (f === 'riesgo' && e.nivel !== 'riesgo') return;
      if (f === 'cayo' && !e.cayo) return;
      if (f === 'nuevo' && !e.nuevo) return;
      if (f === 'all' && e.n < 2 && !e.cayo) return;   // el listado completo muestra las que cumplen, están en riesgo o cayeron
      let gb = 0; for (let w = 0; w < 4; w++) gb += a.gb[win + w] || 0;
      rows.push({ a, e, gb, prio: e.cayo ? 0 : e.nivel === 'riesgo' ? 1 : e.nuevo ? 2 : 3 });
    });
    const cmp = S.orden === 'nombre' ? (x, y) => (x.a.nombre < y.a.nombre ? -1 : 1)
      : S.orden === 'gb' ? (x, y) => y.gb - x.gb
        : (x, y) => (x.prio - y.prio) || (y.gb - x.gb);
    rows.sort(cmp);
    // serie semanal (recurrentes L4W por semana cerrada + la semana en curso)
    const serie = serieSemanal(S, base);
    return { corte: c, ym, tally: t, target, cumpl: target ? t.cumple / target : null, delta: k > 0 ? t.cumple - t.prevCumple : null, byPais, total, rows, serie,
      semanas: c.lunes_ventana, extra: S.corte === 'ult' ? ag.semanas[5] : null, hasScope: hasScope(S), win };
  }

  function serieSemanal(S, base) {
    if (hasScope(S) || !raw.serie) {   // por KAM / director / agencia no hay serie semanal: los tres cortes del detalle
      return cortes.map((c, i) => ({ lunes: c.semana_desde, label: semLbl(c.semana_desde), v: base.reduce((s, a) => s + (pop(a.m[i]) >= 3 ? 1 : 0), 0),
        goal: null, parcial: c.estado !== 'CIERRE', ym: c.mes_comercial }));
    }
    const col = Object.fromEntries(raw.serie.cols.map((n, i) => [n, i]));
    const by = new Map();
    raw.serie.rows.forEach((r) => {
      const p = PAIS_CARD[norm(r[col.pais])] || 'Otros';
      if (S.pais !== 'all' && p !== S.pais) return;
      const key = r[col.semana_desde];
      const o = by.get(key) || { lunes: key, v: 0, parcial: r[col.estado] !== 'CIERRE', ym: r[col.mes_comercial] };
      o.v += +r[col.roll_frecuentes_vivas] || 0;
      by.set(key, o);
    });
    return [...by.values()].sort((a, b) => (a.lunes < b.lunes ? -1 : 1)).map((o) => ({ ...o, label: semLbl(o.lunes), goal: targetOf(o.ym, S.pais) }));
  }

  function patchState(cur, p) {
    const n = { ...cur, ...p };
    if (n.corte === 'prev' && (n.estado === 'cayo' || n.estado === 'nuevo')) n.estado = 'all';   // sin corte previo no hay movimiento
    return n;
  }

  return {
    meta: ag.meta, cortes, V, compute, patchState, targetOf, hayTargets: !!targets, hayDirectores: V.dirs.some((d) => d.k !== NO_DIR),
    // términos reales para la barra TF-IDF: KAM, directores y las agencias con más GB reciente
    vocab: () => {
      const w = [];
      V.kams.forEach((o) => { if (o.k !== NO_KAM) w.push(o.k); });
      V.dirs.forEach((o) => { if (o.k !== NO_DIR) w.push(o.k); });
      A.filter((a) => pop(a.m[1]) >= 2).sort((x, y) => (y.gb[5] + y.gb[4]) - (x.gb[5] + x.gb[4])).slice(0, 1500).forEach((a) => w.push(a.nombre));
      return w;
    },
  };
}

// ---------- chips de los filtros del panel ----------
export function recurrenciaChips(engine, S, patch) {
  if (!engine) return [];
  const out = [];
  if (S.corte !== 'ult') out.push({ text: 'Corte: ' + CORTE_NAME[S.corte], remove: () => patch({ corte: 'ult' }) });
  if (S.pais !== 'all') out.push({ text: 'País: ' + S.pais, remove: () => patch({ pais: 'all' }) });
  if (S.kam !== 'all') out.push({ text: 'KAM: ' + (S.kam === NO_KAM ? 'Sin KAM' : S.kam), remove: () => patch({ kam: 'all' }) });
  if (S.dir !== 'all') out.push({ text: 'Director: ' + (S.dir === NO_DIR ? 'Sin director' : S.dir), remove: () => patch({ dir: 'all' }) });
  if (S.ags.length) out.push({ text: S.ags.length === 1 ? 'Agencia: ' + ((engine.V.agOpts.find((o) => o.id === S.ags[0]) || {}).nombre || S.ags[0]) : S.ags.length + ' agencias', remove: () => patch({ ags: [] }) });
  if (S.estado !== 'all') out.push({ text: 'Estado: ' + ESTADO_NAME[S.estado], remove: () => patch({ estado: 'all' }) });
  return out;
}

// ---------- parser de lenguaje natural de la barra TF-IDF para Recurrencia ----------
// parseRecurrenciaQuery(raw, engine, S?) → { patch, actions } (misma convención que parseProductoQuery: no toca nada, el llamador hace recurrencia.patch(patch)).
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'en', 'por', 'con', 'sin', 'y', 'a', 'para', 'solo', 'ver', 'mostrar', 'filtrar', 'dame', 'recurrencia', 'agencias', 'agencia', 'semana', 'que']);
const ALIAS = { br: 'brasil', mx: 'mexico', ar: 'argentina', co: 'colombia', cl: 'chile', pe: 'peru', ot: 'otros' };
export function parseRecurrenciaQuery(raw, engine, S) {
  const out = { patch: {}, actions: [] };
  if (!engine || !raw || !raw.trim()) return out;
  const patch = out.patch, actions = out.actions;
  let q = ' ' + norm(raw).replace(/[,;]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  const take = (re) => { const m = q.match(re); if (m) q = q.replace(re, ' '); return m; };
  void S;
  // corte
  if (take(/\b(semana en curso|en curso|semana actual|parcial)\b/)) { patch.corte = 'cur'; actions.push('Corte → ' + CORTE_NAME.cur); }
  else if (take(/\b(semana anterior|corte anterior|anteultima semana|anteultima)\b/)) { patch.corte = 'prev'; actions.push('Corte → ' + CORTE_NAME.prev); }
  else if (take(/\b(ultima semana(?: cerrada)?|ultimo corte|semana cerrada|cierre|oficial)\b/)) { patch.corte = 'ult'; actions.push('Corte → ' + CORTE_NAME.ult); }
  // estado
  if (take(/\b(en riesgo|riesgo|2 de 4|dos de cuatro|por caer|alerta|alertas)\b/)) { patch.estado = 'riesgo'; actions.push('Estado → En riesgo'); }
  else if (take(/\b(cayeron|cayo|cayo|perdidas|perdimos|bajaron|se cayeron|churn|dejaron de comprar)\b/)) { patch.estado = 'cayo'; actions.push('Estado → Cayeron'); }
  else if (take(/\b(se sumaron|se sumo|nuevas|nuevos|entraron|ingresaron|se incorporaron)\b/)) { patch.estado = 'nuevo'; actions.push('Estado → Se sumaron'); }
  else if (take(/\b(cumplen|cumple|cumplidas|cumplieron|recurrentes?|frecuentes?|3 de 4|tres de cuatro)\b/)) { patch.estado = 'cumple'; actions.push('Estado → Cumplen'); }
  else if (take(/\b(todas las agencias|todas|limpiar estado)\b/)) { patch.estado = 'all'; actions.push('Estado → Todas'); }
  // orden
  if (take(/\b(por gb|mayor gb|ordenar por gb|mas gb|ranking de gb)\b/)) { patch.orden = 'gb'; actions.push('Orden → GB'); }
  else if (take(/\b(alfabetic[oa]|por nombre|a z)\b/)) { patch.orden = 'nombre'; actions.push('Orden → Nombre'); }
  else if (take(/\b(por prioridad|prioridad)\b/)) { patch.orden = 'prioridad'; actions.push('Orden → Prioridad'); }
  // explícitos con prefijo: kam X · director X · ag X · pais X
  const pref = (re) => { const m = q.match(re); if (!m) return null; q = q.replace(m[0], ' '); return m[1].trim(); };
  const findAll = (list, t, key) => { const ws = t.split(' ').filter(Boolean); return list.filter((o) => { const s = norm(key(o)); return ws.every((w) => s.includes(w)); }).slice(0, 8); };
  let t;
  if ((t = pref(/\b(?:ag|agencia|agencias)\s+([a-z0-9&.' -]{2,}?)(?=\s+(?:kam|director|pais|mercado|cumple|riesgo)\b|\s*$)/))) {
    const h = findAll(engine.V.agOpts, t, (o) => o.nombre + ' ' + o.id);
    if (h.length) { patch.ags = h.slice(0, 5).map((o) => o.id); actions.push('Agencia → ' + h.slice(0, 5).map((o) => o.nombre).join(', ')); }
  }
  const dimPick = (re, list, field, label) => {
    const v = pref(re);
    if (!v) return;
    const h = findAll(list, v, (o) => o.k);
    if (h.length === 1 || (h.length && norm(h[0].k) === v)) { patch[field] = h[0].k; actions.push(label + ' → ' + h[0].k); }
  };
  dimPick(/\bkam\s+([a-z0-9._ ]{2,}?)(?=\s+(?:ag|agencia|director|pais|mercado|cumple|riesgo)\b|\s*$)/, engine.V.kams, 'kam', 'KAM');
  dimPick(/\bdirector(?:a)?\s+([a-z0-9._ ]{2,}?)(?=\s+(?:ag|agencia|kam|pais|mercado|cumple|riesgo)\b|\s*$)/, engine.V.dirs, 'dir', 'Director');
  // país
  const paises = engine.V.paises.map((p) => ({ p, n: norm(p) }));
  const psel = pref(/\b(?:pais|mercado)\s+([a-z ]{2,}?)(?=\s+(?:ag|agencia|kam|director|cumple|riesgo)\b|\s*$)/);
  const loose = q.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w));
  const findPais = (w) => { const full = ALIAS[w] || w; return paises.filter((d) => d.n === full || d.n.startsWith(full))[0]; };
  if (psel) { const h = findPais(psel); if (h) { patch.pais = h.p; actions.push('País → ' + h.p); } }
  if (patch.pais === undefined) {
    for (const w of loose) {
      if (w.length < 2 || (w.length < 4 && !ALIAS[w])) continue;
      const h = findPais(w);
      if (h) { patch.pais = h.p; actions.push('País → ' + h.p); q = q.replace(new RegExp('\\b' + w + '\\b'), ' '); break; }
    }
  }
  if (/\btodos los paises\b/.test(q)) { patch.pais = 'all'; actions.push('País → Todos'); }
  // KAM / director por nombre suelto
  const parts = (list, noneKey) => list.filter((o) => o.k !== noneKey).map((o) => ({ k: o.k, parts: norm(o.k).split(/[^a-z0-9]+/).filter((x) => x.length >= 3) }));
  const hit1 = (list, w) => { const h = list.filter((o) => o.parts.includes(w)); return h.length === 1 ? h[0] : null; };
  const kp = parts(engine.V.kams, NO_KAM), dp = parts(engine.V.dirs, NO_DIR);
  for (const w of loose.filter((x) => x.length >= 3)) {
    if (patch.kam === undefined) { const h = hit1(kp, w); if (h) { patch.kam = h.k; actions.push('KAM → ' + h.k); continue; } }
    if (patch.dir === undefined && w.length >= 4) { const h = hit1(dp, w); if (h) { patch.dir = h.k; actions.push('Director → ' + h.k); continue; } }
  }
  if (/\b(sin kam|s\/kam)\b/.test(q) && patch.kam === undefined) { patch.kam = NO_KAM; actions.push('KAM → Sin KAM'); }
  return out;
}
