// Solapa "Real Time" del Daily (public/daily-layout.js): bookings, búsquedas y conversión por HORA, hoy vs el promedio
// de los mismos días de la semana de las 4 semanas anteriores (criterio "Past" del dashboard "Search & Booking Highlights",
// ver realtime_queries.md). Una sola query a Trino por HTTPS (DATALAKE_HOST, igual que reales-job.js); el front arma
// los gráficos y las tablas de variación con las filas que devuelve.
//
// Horas en GMT-3 (el dashboard de Metabase las trae hardcodeadas así). Los eventos de raw.trk_pageview_conversion vienen en UTC
// y event_date es la fecha UTC: se piden los dos días UTC que cubren cada día local y se filtra por la fecha local.
// Bookings = intento de compra (flow thanks / checkout-recovery / checkout-cancel con transactionheader), deduplicado por transaction_id.
// Búsquedas = flow search con origin USER_TRACKING.
//
// No usa pln_sales_fact_nrt_sales (2026-12-04): trae reservation_datetime y gb_usd casi en tiempo real, pero no NR ni FVM, y cuenta
// ventas, no los intentos de compra del dashboard: no cerraría contra Metabase.
'use strict';

const COUNTRIES = ['BR', 'MX', 'AR', 'CO', 'CL', 'PE'];
const PRODUCTS = ['flights', 'hotels', 'combinedproducts', 'activities', 'transfers', 'insurance', 'cart'];
const TTL_MS = 60 * 1000;

// Línea de negocio de cada canal, como el Daily: B2B2C, B2B MIN (parent_channel Agencias afiliadas), B2B API y B2C. Sale de la tabla de
// reconocimiento (canal → line_of_business_code / parent_channel, últimos 90 días); el tracking y la tabla de ventas solo traen el canal.
function chmapCte(nowMs) {
  const since = new Date(nowMs - 90 * 86400e3).toISOString().slice(0, 10);
  return `chmap AS (
  SELECT channel, min(line_of_business_code) AS lob, min(parent_channel) AS parent
  FROM data.analytics.bi_sales_fact_sales_recognition
  WHERE partition_period > '${since}' GROUP BY channel
)`;
}
const segExpr = (lob, parent) => `CASE ${lob} WHEN 'B2B2C' THEN 'b2b2c' WHEN 'B2C' THEN 'b2c' WHEN 'B2B' THEN (CASE WHEN ${parent} = 'API' THEN 'api' ELSE 'min' END) ELSE 'otro' END`;
const inList = (a) => a.map((x) => `'${x}'`).join(',');

// Una fila por (metric, k, hora, cutoff, país, producto, canal). k=0 hoy; k=1..4 los mismos días de semana de las 4 semanas anteriores.
// "cut" = el evento es anterior a la hora:minuto actual (para comparar hoy a la fecha contra el histórico al mismo corte).
function buildSql(nowMs = Date.now()) {
  // Fecha y hora:minuto locales (GMT-3) y los días UTC que las cubren, como literales: el Datalake exige un filtro constante por
  // event_date (partición), un JOIN no lo poda.
  const loc = new Date(nowMs - 3 * 3600e3), iso = (d) => d.toISOString().slice(0, 10);
  const base = iso(loc), hhmm = loc.toISOString().slice(11, 16);
  const days = [];
  for (let k = 0; k <= 4; k++) { const d = new Date(loc.getTime() - 7 * k * 86400e3), n = new Date(d.getTime() + 86400e3); days.push(`'${iso(d)}'`, `'${iso(n)}'`); }
  return `
WITH
${chmapCte(nowMs)},
params AS (
  SELECT DATE '${base}' AS base_date, '${hhmm}' AS hhmm_now
),
dates AS (
  SELECT k, date_add('day', -7 * k, base_date) AS d
  FROM params CROSS JOIN UNNEST(sequence(0, 4)) AS t(k)
),
utc_days AS (
  SELECT k, d, date_format(d, '%Y-%m-%d') AS ud FROM dates
  UNION ALL
  SELECT k, d, date_format(date_add('day', 1, d), '%Y-%m-%d') FROM dates
),
raw_events AS (
  SELECT u.k, e.flow, e.transaction_id, e.country, e.product, e.channel,
         at_timezone(from_iso8601_timestamp(e.event_datetime), '-03:00') AS ts
  FROM raw.trk_pageview_conversion e
  JOIN utc_days u ON e.event_date = u.ud
  WHERE e.event_date IN (${days.join(',')})
    AND ((e.flow IN ('thanks','checkout-recovery','checkout-cancel') AND e.transactionheader = 'true')
      OR (e.flow = 'search' AND e.origin = 'USER_TRACKING'))
),
local_events AS (
  SELECT r.* FROM raw_events r JOIN dates dt ON dt.k = r.k AND date(r.ts) = dt.d
),
bookings AS (
  SELECT k, transaction_id, MIN(ts) AS ts, min_by(country, ts) AS country, min_by(product, ts) AS product, min_by(channel, ts) AS channel
  FROM local_events WHERE flow <> 'search' GROUP BY k, transaction_id
),
ev AS (
  SELECT 'booking' AS metric, k, ts, country, product, channel FROM bookings
  UNION ALL
  SELECT 'search', k, ts, country, product, channel FROM local_events WHERE flow = 'search'
)
SELECT metric, k, hour(ts) AS hr,
       date_format(ts, '%H:%i') <= (SELECT hhmm_now FROM params) AS cut,
       CASE WHEN country IN (${inList(COUNTRIES)}) THEN country ELSE 'OT' END AS country,
       CASE WHEN product IN (${inList(PRODUCTS)}) THEN product ELSE 'other' END AS product,
       COALESCE(ev.channel, '') AS channel,
       ${segExpr('c.lob', 'c.parent')} AS seg,
       COUNT(*) AS n
FROM ev LEFT JOIN chmap c ON c.channel = ev.channel
GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
ORDER BY 1, 2, 3`;
}

// GB por hora (2026-12-04): pln_sales_fact_nrt_sales (ventas confirmadas casi en tiempo real; reservation_datetime en UTC, partición reservation_date).
// Solo GB: la tabla no trae NR ni FVM. Mismas horas GMT-3, mismos k y mismo corte que la query de intentos.
const GB_PRODUCT = { Vuelos: 'flights', Hoteles: 'hotels', Paquetes: 'combinedproducts', Excursiones: 'activities', Traslados: 'transfers', 'Asistencia al viajero': 'insurance' };
function buildGbSql(nowMs = Date.now()) {
  const loc = new Date(nowMs - 3 * 3600e3), iso = (d) => d.toISOString().slice(0, 10);
  const base = iso(loc), hhmm = loc.toISOString().slice(11, 16);
  const days = [];
  for (let k = 0; k <= 4; k++) { const d = new Date(loc.getTime() - 7 * k * 86400e3), n = new Date(d.getTime() + 86400e3); days.push(`DATE '${iso(d)}'`, `DATE '${iso(n)}'`); }
  const prod = Object.keys(GB_PRODUCT).map((k) => `WHEN '${k}' THEN '${GB_PRODUCT[k]}'`).join(' ');
  return `
WITH
${chmapCte(nowMs)},
dates AS (SELECT k, date_add('day', -7 * k, DATE '${base}') AS d FROM UNNEST(sequence(0, 4)) AS t(k)),
ev AS (
  SELECT at_timezone(with_timezone(CAST(reservation_datetime AS timestamp), 'UTC'), '-03:00') AS ts,
         country_code, product, COALESCE(channel, '') AS channel, line_of_business AS lob, gb_usd
  FROM data.analytics.pln_sales_fact_nrt_sales
  WHERE reservation_date IN (${days.join(',')}) AND is_confirmed_flg = 1
)
SELECT 'gb' AS metric, dt.k, hour(e.ts) AS hr,
       date_format(e.ts, '%H:%i') <= '${hhmm}' AS cut,
       CASE WHEN e.country_code IN (${inList(COUNTRIES)}) THEN e.country_code ELSE 'OT' END AS country,
       CASE e.product ${prod} ELSE 'other' END AS product,
       e.channel, ${segExpr('e.lob', 'c.parent')} AS seg, SUM(e.gb_usd) AS n
FROM ev e JOIN dates dt ON date(e.ts) = dt.d LEFT JOIN chmap c ON c.channel = e.channel
GROUP BY 1, 2, 3, 4, 5, 6, 7, 8`;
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

function createRealtime(cfg, opts = {}) {
  const secrets = (cfg && cfg.secrets) || {};
  const val = (k) => String(secrets[k] || process.env[k] || '').trim();
  const host = () => val('DATALAKE_HOST') || 'datalake.despegar.com';
  const user = () => val('DATALAKE_USER');
  const password = () => val('DATALAKE_PASSWORD');
  let cache = null;       // { at, data }
  let inflight = null;

  async function load() {
    if (!user() || !password()) {
      const e = new Error('Faltan DATALAKE_USER / DATALAKE_PASSWORD para consultar el Datalake.');
      e.status = 503;
      throw e;
    }
    const conn = { host: host(), user: user(), password: password(), fetchFn: opts.fetchFn };
    const toRows = ({ columns, rows }, code) => {
      const idx = {}; columns.forEach((c, i) => { idx[c] = i; });
      return rows.map((r) => [code(r[idx.metric]), r[idx.k], r[idx.hr], r[idx.cut] ? 1 : 0, r[idx.country], r[idx.product], r[idx.channel], r[idx.n], r[idx.seg]]);
    };
    // El GB es un extra: si su tabla falla, los intentos y las búsquedas igual se ven.
    const [att, gb] = await Promise.all([runTrino(buildSql(), conn), runTrino(buildGbSql(), conn).catch((e) => ({ error: e.message }))]);
    const out = toRows(att, (m) => (m === 'booking' ? 'b' : 's'));
    let gbError = null;
    if (gb.error) gbError = gb.error; else out.push(...toRows(gb, () => 'g'));
    return { generatedAt: new Date().toISOString(), tz: 'GMT-3', fields: ['m', 'k', 'hr', 'cut', 'country', 'product', 'channel', 'n', 'seg'], rows: out, gbError };
  }

  // Cache de 60 s compartido: varias personas mirando la solapa no multiplican las consultas al Datalake.
  async function get() {
    if (cache && Date.now() - cache.at < TTL_MS) return cache.data;
    if (!inflight) inflight = load().then((d) => { cache = { at: Date.now(), data: d }; return d; }).finally(() => { inflight = null; });
    return inflight;
  }
  return { get };
}

module.exports = { createRealtime, buildSql, buildGbSql, runTrino };
