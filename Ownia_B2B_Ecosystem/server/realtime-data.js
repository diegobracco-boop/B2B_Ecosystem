// Solapa "Real Time" del Daily (public/daily-layout.js): bookings, búsquedas, conversión y GB por HORA, hoy vs el promedio de los
// mismos días de la semana de las 4 semanas anteriores (criterio "Past" del dashboard "Search & Booking Highlights", ver
// realtime_queries.md). Trino por HTTPS (DATALAKE_HOST, igual que reales-job.js); el front arma gráficos y tablas con las filas.
//
// Horas en GMT-3 (como el dashboard de Metabase). Los eventos de raw.trk_pageview_conversion vienen en UTC y event_date es la fecha
// UTC: se piden los dos días UTC que cubren cada día local y se filtra por la fecha local.
// Bookings = intento de compra (flow thanks / checkout-recovery / checkout-cancel con transactionheader), una vez por transaction_id.
// Búsquedas = flow search con origin USER_TRACKING. GB = gb_usd de las ventas confirmadas de pln_sales_fact_nrt_sales por hora de
// reserva (esa tabla no trae NR ni FVM, y cuenta ventas, no intentos: no cierra con los bookings).
//
// Velocidad (2026-12-09): la consulta completa tardaba ~15 s. Ahora se parte en piezas con su propio caché:
//  - canal → línea de negocio (160 filas de la tabla de reconocimiento): 6 h;
//  - baseline por hora de las 4 semanas anteriores (no cambia en el día): una vez por día;
//  - baseline de la hora en curso en tramos de 10 minutos (para comparar "a la fecha" al mismo corte): una vez por hora;
//  - hoy: la única pieza que se consulta en cada refresco (60 s), en segundo plano; el usuario recibe lo último que haya al instante.
// El corte "a la fecha" es el inicio del tramo de 10 minutos en curso (hoy: eventos antes de esa hora:minuto; baseline: tramos anteriores).
'use strict';

const COUNTRIES = ['BR', 'MX', 'AR', 'CO', 'CL', 'PE'];
const PRODUCTS = ['flights', 'hotels', 'combinedproducts', 'activities', 'transfers', 'insurance', 'cart'];
const GB_PRODUCT = { Vuelos: 'flights', Hoteles: 'hotels', Paquetes: 'combinedproducts', Excursiones: 'activities', Traslados: 'transfers', 'Asistencia al viajero': 'insurance' };
const TODAY_TTL_MS = 60 * 1000;
const CHMAP_TTL_MS = 6 * 3600 * 1000;
const FORCE_MIN_MS = 15 * 1000;   // el botón "Actualizar" no puede lanzar más de una consulta cada 15 s
const FIELDS = ['m', 'k', 'hr', 'cut', 'country', 'product', 'channel', 'n', 'seg'];

const q = (s) => String(s == null ? '' : s).replace(/'/g, "''");
const inList = (a) => a.map((x) => `'${x}'`).join(',');
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.toISOString().slice(0, 10);

// Reloj local (GMT-3): día, hora, tramo de 10 minutos en curso y hora:minuto de corte.
// off = horas respecto de UTC de la zona que se mira: -3 (Argentina, Brasil, Chile; el de Metabase), -5 (Perú), -6 (México). Sin horario de verano.
const OFFSETS = [-3, -5, -6];
const tzStr = (off) => `${off < 0 ? '-' : '+'}${pad(Math.abs(off))}:00`;
// pastDay ('YYYY-MM-DD'): un día ya cerrado de esa zona; sin corte (el día completo), sin hora en curso.
function clock(nowMs, off = -3, pastDay = null) {
  if (pastDay) return { loc: new Date(`${pastDay}T23:59:00Z`), off, day: pastDay, hr: 24, slot: 0, cutAt: '24:00', past: true };
  const loc = new Date(nowMs + off * 3600e3);
  const hr = loc.getUTCHours(), slot = Math.floor(loc.getUTCMinutes() / 10);
  return { loc, off, day: iso(loc), hr, slot, cutAt: `${pad(hr)}:${pad(slot * 10)}` };
}
// k = 1..4: mismo día de la semana de las 4 semanas anteriores (L4W); k = 5: el mismo día de la semana del año anterior (364 días atrás, YoY).
const dayOf = (clk, k) => iso(new Date(clk.loc.getTime() - (k === 5 ? 364 : 7 * k) * 86400e3));
const nextDay = (d) => iso(new Date(new Date(d + 'T00:00:00Z').getTime() + 86400e3));

// canal → línea de negocio (B2B2C, B2B MIN = Agencias afiliadas, B2B API, B2C) como el Daily: tabla de reconocimiento, últimos 90 días.
function chmapSql(nowMs) {
  const since = iso(new Date(nowMs - 90 * 86400e3));
  return `SELECT channel, min(line_of_business_code) AS lob, min(parent_channel) AS parent
FROM data.analytics.bi_sales_fact_sales_recognition WHERE partition_period > '${since}' GROUP BY channel`;
}
// Diccionario de partners (el de la cartera de ComDev, como el Daily): canal → partner homologado. El canal de tracking no trae el partner,
// así que se toma el partner_data_id con más GB de cada canal en las ventas B2B2C de los últimos 30 días y se cruza con la cartera.
function partnerSql(nowMs) {
  const since = iso(new Date(nowMs - 30 * 86400e3));
  return `WITH s AS (
  SELECT channel, partner_data_id, SUM(gb_usd) AS g FROM data.analytics.pln_sales_fact_nrt_sales
  WHERE reservation_date >= DATE '${since}' AND is_confirmed_flg = 1 AND line_of_business = 'B2B2C' AND channel IS NOT NULL GROUP BY 1, 2
), r AS (SELECT channel, max_by(partner_data_id, g) AS pid FROM s GROUP BY 1)
SELECT r.channel, c.partner FROM r JOIN (
  SELECT partner_id, MAX(partner_homologado_2) AS partner FROM raw.comdev_cartera_b2b2c_historic
  WHERE partner_id IS NOT NULL AND LOWER(is_current) = 'true' GROUP BY 1
) c ON c.partner_id = r.pid`;
}
function chmapCte(map) {
  const vals = (map && map.length ? map : [['', '', '']]).map((r) => `('${q(r[0])}','${q(r[1])}','${q(r[2])}')`).join(',');
  return `chmap AS (SELECT * FROM (VALUES ${vals}) AS t(channel, lob, parent))`;
}
const segExpr = (lob, parent) => `CASE ${lob} WHEN 'B2B2C' THEN 'b2b2c' WHEN 'B2C' THEN 'b2c' WHEN 'B2B' THEN (CASE WHEN ${parent} = 'API' THEN 'api' ELSE 'min' END) ELSE 'otro' END`;
const countryExpr = (c) => `CASE WHEN ${c} IN (${inList(COUNTRIES)}) THEN ${c} ELSE 'OT' END`;

// part: 'today' (k=0; cut = antes del tramo en curso), 'full' (k=1..4 por hora; el corte lo pone el merge) o
// 'partial' (k=1..4, solo la hora en curso, con el tramo de 10 minutos en la columna cut; hr = -1 para no sumar en los gráficos por hora).
function hrCut(part, clk, ts) {
  if (part === 'partial') return { hr: '-1', cut: `CAST(minute(${ts}) / 10 AS integer)` };
  return { hr: `hour(${ts})`, cut: part === 'today' ? `date_format(${ts}, '%H:%i') < '${clk.cutAt}'` : 'true' };
}
const ksOf = (part) => (part === 'today' ? [0] : [1, 2, 3, 4, 5]);

function trackingSql(nowMs, chmap, part, off = -3, pastDay = null) {
  const clk = clock(nowMs, off, pastDay), ks = ksOf(part), hc = hrCut(part, clk, 'ts');
  const dates = ks.map((k) => `(${k}, DATE '${dayOf(clk, k)}')`).join(',');
  const eventDays = []; ks.forEach((k) => { const d = dayOf(clk, k); eventDays.push(`'${d}'`, `'${nextDay(d)}'`); });
  return `
WITH
${chmapCte(chmap)},
dates AS (SELECT * FROM (VALUES ${dates}) AS t(k, d)),
utc_days AS (
  SELECT k, date_format(d, '%Y-%m-%d') AS ud FROM dates
  UNION ALL
  SELECT k, date_format(date_add('day', 1, d), '%Y-%m-%d') FROM dates
),
raw_events AS (
  SELECT u.k, e.flow, e.transaction_id, e.country, e.product, e.channel,
         at_timezone(from_iso8601_timestamp(e.event_datetime), '${tzStr(clk.off)}') AS ts
  FROM raw.trk_pageview_conversion e
  JOIN utc_days u ON e.event_date = u.ud
  WHERE e.event_date IN (${eventDays.join(',')})
    AND ((e.flow IN ('thanks','checkout-recovery','checkout-cancel') AND e.transactionheader = 'true')
      OR (e.flow = 'search' AND e.origin = 'USER_TRACKING'))
),
local_events AS (
  SELECT r.* FROM raw_events r JOIN dates dt ON dt.k = r.k AND date(r.ts) = dt.d${part === 'partial' ? `\n  WHERE hour(r.ts) = ${clk.hr}` : ''}
),
bookings AS (
  SELECT k, transaction_id, MIN(ts) AS ts, min_by(country, ts) AS country, min_by(product, ts) AS product, min_by(channel, ts) AS channel
  FROM local_events WHERE flow <> 'search' GROUP BY k, transaction_id
),
ev AS (
  SELECT 'booking' AS metric, k, ts, country, product, channel FROM bookings
  UNION ALL
  SELECT 'search', k, ts, country, product, channel FROM local_events WHERE flow = 'search'
),
q AS (
  SELECT ev.metric, ev.k, ${hc.hr} AS hr, ${hc.cut} AS cut,
         ${countryExpr('ev.country')} AS country,
         CASE WHEN ev.product IN (${inList(PRODUCTS)}) THEN ev.product ELSE 'other' END AS product,
         COALESCE(ev.channel, '') AS channel,
         ${segExpr('c.lob', 'c.parent')} AS seg
  FROM ev LEFT JOIN chmap c ON c.channel = ev.channel
)
SELECT metric, k, hr, cut, country, product, channel, seg, COUNT(*) AS n
FROM q GROUP BY 1, 2, 3, 4, 5, 6, 7, 8`;
}

function gbSql(nowMs, chmap, part, off = -3, pastDay = null) {
  const clk = clock(nowMs, off, pastDay), ks = ksOf(part), hc = hrCut(part, clk, 'ts');
  const dates = ks.map((k) => `(${k}, DATE '${dayOf(clk, k)}')`).join(',');
  const days = []; ks.forEach((k) => { const d = dayOf(clk, k); days.push(`DATE '${d}'`, `DATE '${nextDay(d)}'`); });
  const prod = Object.keys(GB_PRODUCT).map((k) => `WHEN '${k}' THEN '${GB_PRODUCT[k]}'`).join(' ');
  return `
WITH
${chmapCte(chmap)},
dates AS (SELECT * FROM (VALUES ${dates}) AS t(k, d)),
ev AS (
  SELECT at_timezone(with_timezone(CAST(reservation_datetime AS timestamp), 'UTC'), '${tzStr(clk.off)}') AS ts,
         country_code, product, COALESCE(channel, '') AS channel, line_of_business AS lob, gb_usd
  FROM data.analytics.pln_sales_fact_nrt_sales
  WHERE reservation_date IN (${days.join(',')}) AND is_confirmed_flg = 1
),
q AS (
  SELECT 'gb' AS metric, dt.k, ${hc.hr} AS hr, ${hc.cut} AS cut,
         ${countryExpr('e.country_code')} AS country,
         CASE e.product ${prod} ELSE 'other' END AS product,
         e.channel, ${segExpr('e.lob', 'c.parent')} AS seg, e.gb_usd
  FROM ev e JOIN dates dt ON date(e.ts) = dt.d LEFT JOIN chmap c ON c.channel = e.channel${part === 'partial' ? `\n  WHERE hour(e.ts) = ${clk.hr}` : ''}
)
SELECT metric, k, hr, cut, country, product, channel, seg, SUM(gb_usd) AS n
FROM q GROUP BY 1, 2, 3, 4, 5, 6, 7, 8`;
}

// Trino por HTTPS: POST /v1/statement y seguir nextUri hasta que no haya más.
async function runTrino(sql, { host, user, password, fetchFn }) {
  const f = fetchFn || fetch;
  const auth = 'Basic ' + Buffer.from(`${user}:${password}`).toString('base64');
  const base = /^https?:\/\//.test(host) ? host : `https://${host}`;
  const headers = { Authorization: auth, 'X-Trino-User': user, 'X-Trino-Catalog': 'data', 'X-Trino-Source': 'b2b-ecosystem-realtime', 'Content-Type': 'text/plain' };
  let r = await f(`${base}/v1/statement`, { method: 'POST', headers, body: sql });
  if (!r.ok) throw new Error(`Datalake respondió ${r.status}`);
  let j = await r.json();
  let columns = null;
  const rows = [];
  const deadline = Date.now() + 120 * 1000;
  for (;;) {
    if (j.error) throw new Error(j.error.message || 'Error del Datalake');
    if (j.columns && !columns) columns = j.columns.map((c) => c.name);
    if (j.data) rows.push(...j.data);
    if (!j.nextUri) break;
    if (Date.now() > deadline) throw new Error('El Datalake tardó más de 2 minutos');
    r = await f(j.nextUri, { headers: { Authorization: auth, 'X-Trino-User': user } });
    if (!r.ok) throw new Error(`Datalake respondió ${r.status}`);
    j = await r.json();
  }
  return { columns: columns || [], rows };
}

const CODE = { booking: 'b', search: 's', gb: 'g' };
// Filas del Datalake → [m, k, hr, cut, country, product, channel, n, seg] (cut crudo: boolean, o tramo de 10 min en 'partial')
function compact({ columns, rows }) {
  const i = {}; columns.forEach((c, x) => { i[c] = x; });
  return rows.map((r) => [CODE[r[i.metric]], r[i.k], r[i.hr], r[i.cut], r[i.country], r[i.product], r[i.channel], r[i.n], r[i.seg]]);
}

// Junta las piezas con el corte de ahora: baseline por hora con cut = 1 en las horas ya completas; baseline de la hora en curso (hr = -1)
// con cut = 1 en los tramos de 10 minutos anteriores al actual; hoy con el cut que calculó la consulta.
function merge(parts, nowMs, off = -3, pastDay = null) {
  const clk = clock(nowMs, off, pastDay), out = [];
  (parts.today || []).forEach((r) => { const x = r.slice(); x[3] = r[3] ? 1 : 0; out.push(x); });
  (parts.full || []).forEach((r) => { const x = r.slice(); x[3] = r[2] < clk.hr ? 1 : 0; out.push(x); });
  (parts.partial || []).forEach((r) => { if (r[3] < clk.slot) { const x = r.slice(); x[3] = 1; out.push(x); } });
  return out;
}

function createRealtime(cfg, opts = {}) {
  const secrets = (cfg && cfg.secrets) || {};
  const val = (k) => String(secrets[k] || process.env[k] || '').trim();
  const conn = () => {
    if (!val('DATALAKE_USER') || !val('DATALAKE_PASSWORD')) {
      const e = new Error('Faltan DATALAKE_USER / DATALAKE_PASSWORD para consultar el Datalake.');
      e.status = 503;
      throw e;
    }
    return { host: val('DATALAKE_HOST') || 'datalake.despegar.com', user: val('DATALAKE_USER'), password: val('DATALAKE_PASSWORD'), fetchFn: opts.fetchFn };
  };
  const now = opts.now || Date.now;
  const log = opts.log || (() => {});

  const S = { chmap: null, partners: null, zones: {} };
  // Por zona horaria (cada una tiene su propio "día"): cada pieza: { key|at, att, gb, gbError }
  const zone = (off, day = '') => S.zones[`${off}|${day}`] || (S.zones[`${off}|${day}`] = { full: null, partial: null, today: null, lastForce: 0, err: null });
  // Datalake: pocas consultas a la vez por usuario (si no, "Too many queued queries"); y reintento si igual se llena la cola.
  const MAX_Q = 2, RETRY_MS = opts.retryMs != null ? opts.retryMs : 3000;
  let running = 0; const waiting = [];
  const slot = () => new Promise((res) => { if (running < MAX_Q) { running++; res(); } else waiting.push(res); });
  const free = () => { const n = waiting.shift(); if (n) n(); else running--; };
  async function q(sql, c) {
    await slot();
    try {
      for (let i = 0; ; i++) {
        try { return await runTrino(sql, c); }
        catch (e) { if (i >= 4 || !/too many queued|queue is full/i.test(e.message)) throw e; await new Promise((r) => setTimeout(r, RETRY_MS * (i + 1))); }
      }
    } finally { free(); }
  }
  const flight = {};   // una consulta por pieza a la vez
  const once = (name, fn) => { if (!flight[name]) flight[name] = fn().finally(() => { flight[name] = null; }); return flight[name]; };

  async function getChmap() {
    if (S.chmap && now() - S.chmap.at < CHMAP_TTL_MS) return S.chmap.map;
    return once('chmap', async () => {
      const r = await q(chmapSql(now()), conn());
      const map = r.rows.map((x) => [x[0], x[1], x[2]]);
      S.chmap = { at: now(), map };
      return map;
    });
  }
  // Si falla, las tablas quedan por canal (no se cae nada); se reintenta en el próximo refresco.
  const getPartners = () => once('partners', async () => {
    try {
      const r = await q(partnerSql(now()), conn());
      const map = {}; r.rows.forEach((x) => { if (x[1]) map[x[0]] = x[1]; });
      S.partners = { at: now(), map };
    } catch (e) { log({ level: 'warn', msg: 'realtime: diccionario de partners falló', error: e.message }); }
  });
  // Intentos y GB por separado: si falla la tabla de ventas, igual se ven bookings y búsquedas (gbError).
  async function loadPiece(part, off, day) {
    const map = await getChmap(), t = now(), c = conn();
    const [att, gb] = await Promise.all([
      q(trackingSql(t, map, part, off, day || null), c).then(compact),
      q(gbSql(t, map, part, off, day || null), c).then(compact).catch((e) => ({ error: e.message })),
    ]);
    return { att, gb: gb.error ? [] : gb, gbError: gb.error || null };
  }
  const refreshToday = (off, pd) => once('today' + off + pd, async () => { const p = await loadPiece('today', off, pd); const z = zone(off, pd); z.today = { ...p, at: now() }; z.err = null; });
  const refreshFull = (day, off, pd) => once('full' + off + pd, async () => { const p = await loadPiece('full', off, pd); zone(off, pd).full = { ...p, key: day }; });
  const refreshPartial = (key, clk, off, pd) => once('partial' + off + pd, async () => {
    zone(off, pd).partial = clk.slot === 0 ? { att: [], gb: [], gbError: null, key } : { ...(await loadPiece('partial', off, pd)), key };
  });

  // Lo que hace falta para que los números sean correctos (baseline del día y de la hora en curso) se espera; "hoy" solo cuando no hay nada.
  async function ensure({ force, off = -3, pd = '' } = {}) {
    const clk = clock(now(), off, pd || null), t = now(), z = zone(off, pd);
    const tasks = [];
    if (!S.partners || t - S.partners.at >= CHMAP_TTL_MS) tasks.push(getPartners());
    if (!z.full || z.full.key !== clk.day) tasks.push(refreshFull(clk.day, off, pd));
    const pKey = `${clk.day}|${clk.hr}`;
    if (!z.partial || z.partial.key !== pKey) tasks.push(refreshPartial(pKey, clk, off, pd));
    let forced = false;
    if (force && t - z.lastForce >= FORCE_MIN_MS) { z.lastForce = t; forced = true; }
    const stale = !pd && (!z.today || t - z.today.at >= TODAY_TTL_MS);   // un día cerrado no cambia: no se refresca
    if (!z.today || (forced && !pd)) tasks.push(refreshToday(off, pd));
    else if (stale) refreshToday(off, pd).catch((e) => { z.err = e.message; log({ level: 'warn', msg: 'realtime: refresco de hoy falló', error: e.message }); });   // en segundo plano
    await Promise.all(tasks);
  }

  function payload(off, pd) {
    const clk = clock(now(), off, pd || null), z = zone(off, pd), T = z.today, F = z.full, P = z.partial;
    const gbError = [T, F, P].map((x) => x && x.gbError).find(Boolean) || null;
    const rows = merge({
      today: [...T.att, ...(gbError ? [] : T.gb)],
      full: [...F.att, ...(gbError ? [] : F.gb)],
      partial: [...P.att, ...(gbError ? [] : P.gb)],
    }, now(), off, pd || null);
    return { generatedAt: new Date(T.at).toISOString(), cutAt: clk.cutAt, tz: 'GMT' + off, off, past: !!pd, today: clock(now(), off).day, fields: FIELDS, rows, gbError, refreshError: z.err, day: clk.day, partners: (S.partners && S.partners.map) || {} };
  }

  async function get(o = {}) {
    const off = OFFSETS.includes(Number(o.off)) ? Number(o.off) : -3;
    // Día a mirar (YYYY-MM-DD de esa zona): hasta 120 días atrás; hoy o vacío = el día en curso. Se guardan pocos días cerrados.
    let pd = String(o.day || '');
    const today = clock(now(), off).day;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pd) || pd >= today || pd < iso(new Date(now() - 120 * 86400e3))) pd = '';
    if (pd) {
      const keys = Object.keys(S.zones).filter((k) => k.endsWith('|' + pd) === false && k.split('|')[1]);
      if (keys.length >= 8) delete S.zones[keys[0]];
    }
    await ensure({ ...o, off, pd });
    return payload(off, pd);
  }
  return { get, _state: S };
}

module.exports = { createRealtime, trackingSql, gbSql, chmapSql, partnerSql, merge, clock, compact, runTrino };
