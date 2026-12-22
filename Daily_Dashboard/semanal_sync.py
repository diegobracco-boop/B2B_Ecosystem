# -*- coding: utf-8 -*-
"""
semanal_sync.py
===============
Pestaña "Semanal" de HTML WORLD (Ownia_B2B_Ecosystem/html-world/src/Semanal.tsx, server/html-world-semanal.js).
GB, NR, FVM, bookings, ASP y mix salen del Daily (daily_b2b_data.json); las filas que el Daily no trae salen de acá:
  agencias_compra  agencias HTML distintas con >= 1 orden reservada en el período y viva a la foto (misma base que recurrencia_alta_frecuencia.sql)
  cartera          agencias HTML (parent_channel AGENCY) ACTIVE en la foto de cartera del cierre del período (domingo / fin de mes;
                   el período en curso usa la última foto). data.lake.cartera_b2b tiene foto diaria desde 2025-08-19
  afiliaciones     agencias HTML de la cartera de hoy con created_date dentro del período (ACTIVE o DISABLED)
  b2c_gb           GB USD de B2C (+ puntosbonus-pe) por fecha de reserva, mismas tablas y filtros que fx_implicito_sync.py;
                   con el GB HTML del Daily arma Share D! = HTML / (HTML + B2C)
  search / conv_booking  búsquedas (flow_search_count) y bookings de data.analytics.b2b_fact_html_conversion, solo canales hoteldo-html-* (tráfico del portal HTML de
                   agencias); CVR = conv_booking / search. b2b_partners_agg_weekly_traffic solo trae B2B2C: no sirve para esto.
Alta Frecuencia sale de recurrencia_b2b.json (el servidor lo lee aparte).

Salida: semanal_html.json = {meta, cols, semana: [[desde, pais, agencias_compra, cartera, afiliaciones, b2c_gb], ...], mes: [[ym, pais, ...]]}.
Países del tablero: Argentina, Brasil, Chile, Colombia, México, Perú, Otros.

Uso:
  py semanal_sync.py --out <carpeta>     arma el JSON y lo escribe en la carpeta, sin subir
  py semanal_sync.py --upload            lo sube a la carpeta del Daily de Drive + Ownia (ownia_publish.py)
"""
import io
import json
import sys
from datetime import date, datetime
from pathlib import Path

import pandas as pd

from recurrencia_sync import _fetch_standalone, upload as _upload_drive

BASE = Path(__file__).resolve().parent
RECUR_SQL_PATH = BASE / "recurrencia_alta_frecuencia.sql"
FILE_NAME = "semanal_html.json"
DESDE = date(2025, 3, 3)   # lunes: mismo piso que recurrencia (LY de las semanas de FY27)
PAIS = {"AR": "Argentina", "BR": "Brasil", "CL": "Chile", "CO": "Colombia", "MX": "México", "PE": "Perú"}
_PAIS_NOMBRE = {"argentina": "Argentina", "brasil": "Brasil", "brazil": "Brasil", "chile": "Chile", "colombia": "Colombia",
                "mexico": "México", "méxico": "México", "peru": "Perú", "perú": "Perú"}


def _pais(v):
    s = str(v or "").strip()
    return PAIS.get(s.upper()) or _PAIS_NOMBRE.get(s.lower()) or "Otros"


def q_compra():
    """Agencias con compra con la MISMA base que la card de recurrencia (recurrencia_alta_frecuencia.sql): los CTE cal / sem / bo / ord / pais
    tal cual (cancelación desde BO, agencia = partner_data_id sin WLAG, país = el de más órdenes de la agencia) y 'viva a la foto':
    semana → foto = lunes siguiente (hoy si está en curso); mes calendario → foto = primer día del mes siguiente (hoy si está en curso)."""
    base = RECUR_SQL_PATH.read_text(encoding="utf-8")
    marca = "-- cada orden entra en el MTD de su mes"
    if marca not in base:
        raise RuntimeError("recurrencia_alta_frecuencia.sql cambio: no se encuentra el corte antes de 'det AS' (actualizar q_compra)")
    cola = """
semw AS (
    SELECT DISTINCT date_trunc('week', rd) AS lun FROM ord
),
w AS (
    SELECT 'W' AS tipo, CAST(x.lun AS VARCHAR) AS per, p.country_code AS pais, COUNT(DISTINCT o.agencia_id) AS n
    FROM semw x
    JOIN ord o ON o.rd BETWEEN x.lun AND date_add('day', 6, x.lun)
    JOIN pais p ON p.agencia_id = o.agencia_id
    WHERE o.xd IS NULL OR o.xd > LEAST(date_add('day', 7, x.lun), current_date)
    GROUP BY 1, 2, 3
),
mm AS (
    SELECT 'M' AS tipo, date_format(o.rd, '%Y-%m') AS per, p.country_code AS pais, COUNT(DISTINCT o.agencia_id) AS n
    FROM ord o JOIN pais p ON p.agencia_id = o.agencia_id
    WHERE o.xd IS NULL OR o.xd > LEAST(date_add('month', 1, date_trunc('month', o.rd)), current_date)
    GROUP BY 1, 2, 3
)
SELECT * FROM w UNION ALL SELECT * FROM mm"""
    return (base.split(marca)[0] + cola).strip().rstrip(";")


Q_CARTERA = """
SELECT CAST(partition_date AS VARCHAR) AS pd, country AS pais, COUNT(DISTINCT agency_code) AS n
FROM data.lake.cartera_b2b
WHERE parent_channel = 'AGENCY' AND status = 'ACTIVE'
  AND (day_of_week(partition_date) = 7 OR partition_date = last_day_of_month(partition_date)
       OR partition_date = (SELECT MAX(partition_date) FROM data.lake.cartera_b2b))
GROUP BY 1, 2"""

# Afiliación = primera foto en que la agencia aparece ACTIVE (created_date de la cartera quedó clavado en 2026-10-09 y no sirve para lo nuevo).
# created_date viene en dos formatos (ISO y dd/mm/aaaa): se parsean por separado, sin dejar que nada adivine el orden.
# La primera foto es 2025-08-19: antes de esa fecha se usa created_date (todas las agencias de esa foto nacieron antes).
Q_AFIL = """
SELECT CAST(d AS VARCHAR) AS d, pais, COUNT(*) AS n FROM (
    SELECT agency_code, MAX(country) AS pais,
           CASE WHEN MIN(CAST(partition_date AS DATE)) = DATE '2025-08-19' THEN MIN(COALESCE(try(CAST(created_date AS DATE)), try(CAST(date_parse(created_date, '%d/%m/%Y') AS DATE))))
                ELSE MIN(CAST(partition_date AS DATE)) END AS d
    FROM data.lake.cartera_b2b
    WHERE parent_channel = 'AGENCY' AND status = 'ACTIVE'
    GROUP BY agency_code
) x WHERE d >= DATE '2025-01-01'
GROUP BY 1, 2"""


def q_conversion():
    """Búsquedas y bookings del portal HTML (b2b_fact_html_conversion), solo canales hoteldo-html-*, por semana (lunes) y por mes."""
    cond = f"event_date >= DATE '{DESDE}' AND channel LIKE 'hoteldo-html%'"
    return f"""
SELECT 'W' AS tipo, CAST(date_trunc('week', event_date) AS VARCHAR) AS per, country AS pais,
       SUM(flow_search_count) AS search, SUM(booking) AS bk
FROM data.analytics.b2b_fact_html_conversion WHERE {cond} GROUP BY 1, 2, 3
UNION ALL
SELECT 'M', date_format(event_date, '%Y-%m'), country, SUM(flow_search_count), SUM(booking)
FROM data.analytics.b2b_fact_html_conversion WHERE {cond} GROUP BY 1, 2, 3"""


def q_b2c():
    return f"""
SELECT 'W' AS tipo, CAST(date_trunc('week', CAST(t.reservation_date AS DATE)) AS VARCHAR) AS per, t.country_code AS pais,
       SUM(c.gross_booking) AS gb
FROM analytics.bi_transactional_fact_products p
  INNER JOIN analytics.bi_transactional_fact_transactions t ON t.transaction_code = p.transaction_code
  INNER JOIN analytics.bi_transactional_fact_charges c ON CAST(p.product_id AS VARCHAR) = CAST(c.product_id AS VARCHAR)
WHERE p.reservation_year_month_period >= '{DESDE.year}' AND t.reservation_year_month_period >= '{DESDE.year}'
  AND p.reservation_year_month >= DATE '{DESDE.year}-01-01' AND t.reservation_year_month >= DATE '{DESDE.year}-01-01'
  AND c.reservation_year_month >= DATE '{DESDE.year}-01-01'
  AND t.reservation_date >= DATE '{DESDE}'
  AND p.is_confirmed_flg = 1 AND (t.line_of_business = 'B2C' OR t.channel = 'puntosbonus-pe')
  AND t.channel <> 'internal-travel' AND c.gross_booking > 0
GROUP BY 1, 2, 3
UNION ALL
SELECT 'M', date_format(CAST(t.reservation_date AS DATE), '%Y-%m'), t.country_code, SUM(c.gross_booking)
FROM analytics.bi_transactional_fact_products p
  INNER JOIN analytics.bi_transactional_fact_transactions t ON t.transaction_code = p.transaction_code
  INNER JOIN analytics.bi_transactional_fact_charges c ON CAST(p.product_id AS VARCHAR) = CAST(c.product_id AS VARCHAR)
WHERE p.reservation_year_month_period >= '{DESDE.year}' AND t.reservation_year_month_period >= '{DESDE.year}'
  AND p.reservation_year_month >= DATE '{DESDE.year}-01-01' AND t.reservation_year_month >= DATE '{DESDE.year}-01-01'
  AND c.reservation_year_month >= DATE '{DESDE.year}-01-01'
  AND t.reservation_date >= DATE '{DESDE}'
  AND p.is_confirmed_flg = 1 AND (t.line_of_business = 'B2C' OR t.channel = 'puntosbonus-pe')
  AND t.channel <> 'internal-travel' AND c.gross_booking > 0
GROUP BY 1, 2, 3"""


def _lunes(d):
    return d - pd.Timedelta(days=d.weekday())


def build_semanal(fetch):
    """fetch(query, label) -> DataFrame. Devuelve el payload de semanal_html.json."""
    acc = {"W": {}, "M": {}}   # tipo -> {(periodo, pais): {k: valor}}

    def put(tipo, per, pais, k, v):
        d = acc[tipo].setdefault((per, _pais(pais)), {})
        d[k] = d.get(k, 0) + (0.0 if v is None or pd.isna(v) else float(v))

    for r in fetch(q_compra(), "Semanal: agencias con compra").itertuples():
        put(r.tipo, r.per, r.pais, "agencias_compra", r.n)
    for r in fetch(q_b2c(), "Semanal: GB B2C").itertuples():
        put(r.tipo, r.per, r.pais, "b2c_gb", r.gb)
    for r in fetch(q_conversion(), "Semanal: búsquedas y bookings del portal HTML").itertuples():
        put(r.tipo, r.per, r.pais, "search", r.search)
        put(r.tipo, r.per, r.pais, "conv_booking", r.bk)

    cart = fetch(Q_CARTERA, "Semanal: cartera (fotos de domingo / fin de mes)")
    cart["pd"] = pd.to_datetime(cart["pd"])
    ultima = cart["pd"].max()
    for r in cart.itertuples():
        p = _pais(r.pais)
        if r.pd.weekday() == 6:   # domingo → cierra la semana que empieza 6 días antes
            put("W", str((r.pd - pd.Timedelta(days=6)).date()), p, "cartera", r.n)
        if r.pd == r.pd + pd.offsets.MonthEnd(0):
            put("M", r.pd.strftime("%Y-%m"), p, "cartera", r.n)
    # período en curso: la última foto
    ur = cart[cart["pd"] == ultima]
    for r in ur.itertuples():
        p = _pais(r.pais)
        if ultima.weekday() != 6:
            put("W", str(_lunes(ultima).date()), p, "cartera", r.n)
        if ultima != ultima + pd.offsets.MonthEnd(0):
            put("M", ultima.strftime("%Y-%m"), p, "cartera", r.n)

    for r in fetch(Q_AFIL, "Semanal: afiliaciones (created_date)").itertuples():
        d = pd.Timestamp(r.d)
        put("W", str(_lunes(d).date()), r.pais, "afiliaciones", r.n)
        put("M", d.strftime("%Y-%m"), r.pais, "afiliaciones", r.n)

    cols = ["periodo", "pais", "agencias_compra", "cartera", "afiliaciones", "b2c_gb", "search", "conv_booking"]
    out = {}
    for tipo, key in (("W", "semana"), ("M", "mes")):
        rows = []
        for (per, pais), d in sorted(acc[tipo].items()):
            rows.append([per, pais] + [(round(d[k], 2) if k == "b2c_gb" and k in d else int(d[k]) if k in d else None)
                                       for k in cols[2:]])
        out[key] = rows
    return {"meta": {"generated_at": datetime.now().isoformat(timespec="seconds"), "desde": str(DESDE),
                     "ultima_foto_cartera": str(ultima.date()),
                     "fuente": "bi_transactional_fact_transactions / cartera_b2b / charges (B2C), ver semanal_sync.py"},
            "cols": cols, **out}


if __name__ == "__main__":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    p = build_semanal(_fetch_standalone)
    print(f"  OK: {len(p['semana'])} filas semana, {len(p['mes'])} filas mes; última foto de cartera {p['meta']['ultima_foto_cartera']}")
    if "--out" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--out") + 1])
        out.mkdir(parents=True, exist_ok=True)
        (out / FILE_NAME).write_text(json.dumps(p, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"  OK: {out / FILE_NAME} ({(out / FILE_NAME).stat().st_size / 1e3:.0f} KB)")
    if "--upload" in sys.argv:
        _upload_drive(p, file_name=FILE_NAME)
