# -*- coding: utf-8 -*-
"""
html_world_sync.py
==================
HTML WORLD (2026-12-16): la data por agencia / producto / cuotas / medio de pago que el tablero HTML WORLD
(Ownia_B2B_Ecosystem/html-world, endpoint server/html-world-data.js) no tiene en ningún JSON del ecosystem.
Arma html_world.json ({cols, rows} por bloque, mismo estilo que embudo_b2b.json). Contrato: HTML_WORLD_DATA.md, sección 5.

Alcance: SOLO canal HTML (parent_channel = 'Agencias afiliadas' = MIN del Hub; sin API), FY26 (abr-25..mar-26, el LY)
y FY27 (abr-26 hasta `hasta`, por defecto ayer).

Base = la del P&L contable: fecha de RECONOCIMIENTO y las mismas definiciones que la query RI del Daily
(daily_sync.py: build_b2b_ri_query — se reusan sus CTEs, componentes, joins y WHERE, no se copian):
  gb        SUM(fh.gestion_gb)
  ordenes   COUNT(DISTINCT transaction_code) por mes × país × agencia (sumable entre agencias y países)
  nr        suma de los componentes de Net Revenue (_B2B_OUTER_SELECT_NR)
  comision  línea affiliates (negativa, como en el P&L: S&M)
  fvm       _B2B_OUTER_SELECT_FVM del Daily (NR + costos variables), RI, sin las filas de ajuste RG / COI financiero de Brasil
País: _B2B_PAIS_CASE del Daily llevado a los nombres del tablero (Otros = Other Countries + Ecuador + Uruguay + Paraguay,
igual que others countries + ecuador del P&L contable, ver server/html-world-data.js). Cartera: foto más reciente de
data.lake.cartera_b2b (mismo origen que dir_cartera del Daily): nombre, grupo, KAM ('SIN KAM') y director ('Sin director').

Bloques:
  agencias       mes × pais × agency_code → gb, ordenes, nr, comision, kam_mes (KAM de la foto de cartera de FIN de ese mes;
                 abr–ago-25 no tienen foto: se usa la más vieja, 19-08-25), fvm (2026-12-16; va al FINAL de cols, después de
                 kam_mes, para no mover índices existentes). 'Activa' = agencia con ordenes > 0
  cartera       agency_code → agency_name, grupo, kam, director (foto de HOY; una fila por agencia con venta; se une por agency_code)
  productos_top  mes × pais × tipo (hotel | aerolinea | ruta | actividad) × nombre → gb, ordenes. Top 60 por tipo × país × año
                 fiscal (por GB); el resto va a 'Otros'. hotel = hotel_name (también el hotel de un paquete),
                 aerolinea = flight_validatin_carrier: nombre = "LA · LATAM" (código IATA + " · " + nombre, igual que airlineLabel()
                 de public/fvm-aperturas.js; sin columna nueva; sin nombre conocido queda solo el código). Nombres: AIRLINES_NOMBRE
                 (curado, gana) sobre data.lake.fenix_flight_rd_carrier (code, description; query chica aparte; trae datos viejos,
                 p.ej. DM = "Maersk Air"). ruta = "CLO-MAD" (origin_city_code-destination_city_code de bi_transactional_fact_products,
                 dirigida; query aparte, solo vuelos; son los mismos vuelos que `aerolinea`: no sumar tipos entre sí).
                 actividad = destination_service_service_name
                 (excursiones, traslados, tickets, espectáculos; sin asistencia al viajero)
  cuotas         mes × pais × cuotas → gb, ordenes. cuotas = MAX(mkt_users_fact_payments.dues) de la transacción ('s/d' sin dato)
  medios_pago    mes × pais × medio → gb, ordenes. medio = payment_methods de data.lake.channels_bo_product (la fila emitida
                 si la hay), el mismo código crudo que embudo_b2b.json: se agrupa con medio() de server/embudo-b2b.js
  totales_mes    mes → gb, ordenes, nr, comision (suma de `agencias`; para cuadrar contra el P&L contable HTML)
  destinos       (2026-12-16, ¿En qué vendemos?) base GESTIÓN: mes × pais × producto × destino → gb, nr, fvm. producto = producto_original del Daily;
                 destino = destination_city_code (Top 300 ciudades por GB; '~XX' = otras ciudades del país destino XX; '?' = sin destino).
                 destinos_cat: destino → ciudad, pais_codigo, pais_destino. Opcional (si falla la query se publica sin el bloque)

Enganche: daily_sync.py lo corre solo (bloque "HTML WORLD", sin cortar la sync si falla) y valida con validar() antes de publicar.
Uso manual (standalone):
  py html_world_sync.py --dry-run                 consulta el Datalake y muestra el resumen; no escribe nada
  py html_world_sync.py --out html_world.json     consulta y guarda local (no publica)
  py html_world_sync.py --upload                  consulta y publica en la carpeta del Daily de Drive + Ownia (ownia_publish.py)
  Opciones: --hasta AAAA-MM-DD · --pnl <canónico.json> (repetible: cuadra totales_mes contra el P&L contable HTML)
            --sintetico (sin Datalake: datos inventados, para probar las transformaciones)
En una PC sin el DSN ODBC: DATALAKE_HOST=datalake.despegar.com (Trino por HTTPS, mismas credenciales de credenciales/.env.<usuario>).

Venta (2026-12-17): aparte de html_world.json, armar_venta() arma html_venta.json = los JSON de la pestaña Venta del tablero de API (daily, venta_mtd,
venta_mensual, daily_agencia, ajustes) del canal HTML. daily_sync.py lo corre en su propio bloque (opcional). Manual (~8 min, 26 queries):
  py html_world_sync.py --solo-venta --dry-run          arma y valida sin escribir ni publicar (cuadre y tamaños por clave)
  py html_world_sync.py --solo-venta --venta-out f.json | --venta-dir <carpeta> | --upload     (--venta = además del html_world.json)
Contrato y compactación por tamaño: HTML_WORLD_DATA.md §7 y la sección "Venta" de más abajo.

Producto (2026-12-17): armar_producto() arma html_producto.json = los rankings de la pestaña Producto del tablero de API (producto.json, producto_meses.json,
producto_mes_1..4.json) del canal HTML, compactados por tamaño (tops por env HTML_PRODUCTO_TOP_*). daily_sync.py lo corre en su propio bloque, opcional, después de Venta
(controla sus totales contra el daily.json de la venta). Manual (~25-30 min, ~64 queries):
  py html_world_sync.py --solo-producto --dry-run          arma, controla y valida sin escribir ni publicar
  py html_world_sync.py --solo-producto --producto-dir <carpeta> | --producto-out f.json | --upload   (--producto = además del html_world.json)
  Control contra daily.json: el de --solo-venta de la misma corrida, --producto-daily <archivo>, <--venta-dir>/daily.json o Ownia_B2B_Ecosystem/_store/_venta_dev.
Contrato: HTML_WORLD_DATA.md §8 y la sección "Producto" de más abajo.

Parquet (2026-12-21, doble escritura): --parquet-dir <carpeta> escribe además hw_*.parquet (de html_world.json) y, con --venta / --solo-venta,
hv_*.parquet (de la venta, con la dimensión `viaje` Nac / Int / s/d que los JSON no tienen; las queries de venta la traen y los JSON la suman).
Con --upload también los sube a la carpeta del Daily. Esquema: PARQUET_SCHEMA (sección "Parquet" de más abajo) y HTML_WORLD_DATA.md, "Parquet".
"""
import json
import math
import os
import sys
import time
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

BASE = Path(__file__).resolve().parent
FILE_NAME = "html_world.json"   # carpeta del Daily en Drive; /ingest lo acepta por drive-manifest.json
FY26_DESDE = date(2025, 4, 1)
FY27_DESDE = date(2026, 4, 1)
TOP_N = 60
TOP_DESTINOS = 300   # ciudades destino que se publican con nombre (por GB); el resto va a "Otras ciudades · <país destino>"
MIN_ROWS = {"agencias": 1000, "productos": 500, "cuotas": 50, "medios": 50, "destinos": 500}   # menos = query sospechosa: no se publica
HTML = "Agencias afiliadas"

# Aerolíneas: el nombre curado gana sobre Fenix (fenix_flight_rd_carrier trae datos viejos: DM = 'Maersk Air', 2W = 'Welcome Air').
# Base: AIRLINES de Ownia_B2B_Ecosystem/public/fvm-aperturas.js (sus nombres ganan) + las obvias que faltan.
AIRLINES_NOMBRE = {
    "LA": "LATAM", "JJ": "LATAM Brasil", "AR": "Aerolíneas Argentinas", "JA": "JetSMART", "WJ": "JetSMART Argentina",
    "Y4": "Volaris", "AD": "Azul", "G3": "GOL", "H2": "SKY Airline", "AV": "Avianca", "VB": "Viva Aerobus", "AM": "Aeroméxico",
    "CM": "Copa", "AA": "American Airlines", "UA": "United", "DL": "Delta", "IB": "Iberia", "UX": "Air Europa",
    "AF": "Air France", "KL": "KLM", "LH": "Lufthansa", "P5": "Wingo", "DM": "Arajet", "TP": "TAP", "AC": "Air Canada",
    # no están en fvm-aperturas.js
    "2W": "World2Fly", "BA": "British Airways", "AZ": "ITA Airways", "LX": "Swiss", "OS": "Austrian", "SN": "Brussels Airlines",
    "EK": "Emirates", "QR": "Qatar Airways", "TK": "Turkish Airlines", "EY": "Etihad", "ET": "Ethiopian", "AT": "Royal Air Maroc",
    "LO": "LOT Polish", "B6": "JetBlue", "NK": "Spirit", "F9": "Frontier", "AS": "Alaska Airlines", "WS": "WestJet",
    "AI": "Air India", "SQ": "Singapore Airlines", "CX": "Cathay Pacific", "QF": "Qantas", "KE": "Korean Air", "NH": "ANA",
    "JL": "Japan Airlines", "LP": "LATAM Perú", "XL": "LATAM Ecuador", "4C": "LATAM Colombia", "4M": "LATAM Argentina",
    "2K": "Avianca Ecuador", "V0": "Conviasa", "CU": "Cubana", "VH": "Viva Air", "ZP": "Paranair", "9R": "SATENA",
    "EI": "Aer Lingus", "AY": "Finnair", "SK": "SAS", "VY": "Vueling", "FR": "Ryanair", "U2": "easyJet", "W6": "Wizz Air",
    "MS": "EgyptAir", "SA": "South African Airways", "SV": "Saudia", "RJ": "Royal Jordanian",
}
_Q_CARRIERS = "SELECT TRIM(code) AS code, MAX(TRIM(description)) AS descripcion FROM data.lake.fenix_flight_rd_carrier GROUP BY 1"

# País del Daily (_B2B_PAIS_CASE) → nombre del tablero
PAIS = {"Brasil": "Brasil", "Mexico": "México", "Argentina": "Argentina", "Colombia": "Colombia", "Chile": "Chile",
        "Peru": "Perú", "Ecuador": "Otros", "Uruguay": "Otros", "Paraguay": "Otros", "Other Countries": "Otros"}

_FECHA_RI = ("CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles' "
             "THEN p.checkin_date ELSE fh.recognition_date END")

_CARTERA_CTE = """
cartera_ag AS (
    -- Foto más reciente de la cartera B2B (agency_code es único por partición, el join no multiplica filas)
    SELECT TRIM(agency_code) AS agency_code,
           MAX(NULLIF(TRIM(ag_name), '')) AS agency_name,
           MAX(COALESCE(NULLIF(TRIM(group_name), ''), NULLIF(TRIM(ag_name), ''))) AS grupo,
           MAX(CASE WHEN kam IS NULL OR TRIM(kam) = '' OR UPPER(TRIM(kam)) IN ('TBD', 'TEST', 'N/A')
                    THEN 'SIN KAM' ELSE TRIM(kam) END) AS kam,
           MAX(CASE WHEN director IS NULL OR TRIM(director) = '' OR UPPER(TRIM(director)) IN ('TBD', 'TEST')
                    THEN 'Sin director' ELSE TRIM(director) END) AS director
    FROM data.lake.cartera_b2b
    WHERE partition_date = (SELECT MAX(partition_date) FROM data.lake.cartera_b2b)
    GROUP BY 1
),
"""

# KAM histórico (como las queries de referencia de cartera_mes): para cada mes, la foto de cartera de FIN de ese mes
# (MAX(partition_date) <= último día del mes; abr-ago-25 no tiene foto: se usa la más vieja, 19-08-25).
# Va en queries chicas aparte y se cruza en Python: metido como CTE en la query de agencias, Trino la corta (QUERY_HAS_TOO_MANY_STAGES).
_Q_CART_PARTS = "SELECT DISTINCT CAST(partition_date AS DATE) AS pd FROM data.lake.cartera_b2b"
_KAM_NORM = ("MAX(CASE WHEN kam IS NULL OR TRIM(kam) = '' OR UPPER(TRIM(kam)) IN ('TBD', 'TEST', 'N/A') "
             "THEN 'SIN KAM' ELSE TRIM(kam) END)")


def norm_kam(k):
    """La cartera guardaba el KAM como email hasta fines de 2025 (maria.prior@hoteldo.com) y después sin dominio (maria.prior):
    se lleva todo al usuario sin dominio, en minúscula, para que FY26 y FY27 crucen."""
    k = str(k or "").strip()
    if not k or k.upper() == "SIN KAM":
        return "SIN KAM"
    return k.split("@")[0].strip().lower() or "SIN KAM"


def _ultimo_dia(mes):
    y, m = int(mes[:4]), int(mes[5:7])
    return (date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1))


def kam_por_mes(fetch, meses):
    """{(mes, agency_code): kam} con la foto de fin de cada mes. {} si falla (queda la foto de hoy)."""
    parts = fetch(_Q_CART_PARTS, "HTML WORLD cartera: particiones")
    if parts is None or not len(parts):
        return {}
    pds = sorted(date.fromisoformat(str(x)[:10]) for x in parts["pd"] if x is not None and str(x)[:4].isdigit())
    snap = {}
    for mes in meses:
        fin = _ultimo_dia(mes)
        previas = [p for p in pds if p <= fin]
        snap[mes] = previas[-1] if previas else pds[0]
    fechas = sorted(set(snap.values()))
    lista = ", ".join(f"DATE '{d}'" for d in fechas)
    df = fetch(f"""SELECT CAST(partition_date AS DATE) AS pd, TRIM(agency_code) AS agency_code, {_KAM_NORM} AS kam
FROM data.lake.cartera_b2b WHERE CAST(partition_date AS DATE) IN ({lista}) GROUP BY 1, 2""",
               f"HTML WORLD cartera fin de mes ({len(fechas)} fotos)")
    if df is None:
        return {}
    por_pd = defaultdict(dict)
    for pd_, code, kam in df[["pd", "agency_code", "kam"]].itertuples(index=False):
        por_pd[date.fromisoformat(str(pd_)[:10])][code] = norm_kam(kam)
    return {(mes, code): kam for mes, d in snap.items() for code, kam in por_pd[d].items()}

# Joins livianos (productos / cuotas / medios: solo GB y órdenes, sin el P&L por producto)
_JOINS_LIVIANOS = """
FROM data.analytics.bi_sales_fact_sales_recognition fh
LEFT JOIN data.analytics.bi_transactional_fact_products p
    ON fh.product_id = p.product_id AND p.reservation_year_month >= CAST('2024-01-01' AS DATE)"""


def _where_html(desde, hasta):
    # API excluida: el NOT de _b2b_where_ri (solo API) no aplica y no hace falta current_state
    return f"""
WHERE {_FECHA_RI} BETWEEN DATE '{desde}' AND DATE '{hasta}'
  AND fh.partition_period > '2024-01-01'
  AND fh.line_of_business_code = 'B2B'
  AND fh.parent_channel = '{HTML}'"""


# Comisión pagada a la agencia: data.lake.channels_bo_product (back office), net_commission_partner × conversion_rate
# (USD), negativa como en el P&L. `pr` sale de _B2B_JOINS_RI (fila EMITTED, sin cuenta de agencia / corriente).
# Validado oct-26 vs affiliates del P&L: dentro de ~2-8 % por país (gross_commission_partner = net; wholesale y admin = 0).
_COMISION_BO = """,
        -SUM(COALESCE(pr.net_commission_partner * pr.conversion_rate, 0)) AS comision_bo"""


def _pais_expr(ds):
    return ds["_B2B_PAIS_CASE"].strip().rsplit("AS pais", 1)[0]


def build_queries(ds, desde, hasta):
    """ds = definiciones de daily_sync.py (industry_events_sync._defs_daily_sync()). Devuelve {nombre: sql}."""
    pais = _pais_expr(ds)
    q_agencias = (ds["_B2B_CTEs_RI"] + _CARTERA_CTE + """
base_metrics AS (
    SELECT
        date_format(""" + _FECHA_RI + """, '%Y-%m') AS mes,"""
        + ds["_B2B_PAIS_CASE"] + """
        COALESCE(NULLIF(TRIM(fh.partner_id), ''), 'SIN_CODIGO') AS agency_code,"""
        + ds["_B2B_COMPONENTS_RI"] + _COMISION_BO
        + ds["_B2B_JOINS_RI"]
        + ds["_b2b_where_ri"](desde, hasta) + f"""
        AND fh.parent_channel = '{HTML}'
    GROUP BY 1, 2, 3
),
agg AS (
    SELECT mes, pais, agency_code,
        SUM(gross_bookings) AS gb,
        SUM(orders) AS ordenes,""" + ds["_B2B_OUTER_SELECT_NR"].replace("AS net_revenue", "AS nr") + """,
        SUM(COALESCE(comision_bo, 0)) AS comision,""" + ds["_B2B_OUTER_SELECT_FVM"] + """
    FROM base_metrics
    GROUP BY 1, 2, 3
)
SELECT a.mes, a.pais, a.agency_code,
    COALESCE(c.agency_name, a.agency_code) AS agency_name,
    COALESCE(c.grupo, c.agency_name, a.agency_code) AS grupo,
    COALESCE(c.kam, 'SIN KAM') AS kam,
    COALESCE(c.director, 'Sin director') AS director,
    a.gb, a.ordenes, a.nr, a.comision, a.fvm
FROM agg a
LEFT JOIN cartera_ag c ON c.agency_code = a.agency_code
""")
    # Comisión (y GB/NR/órdenes) por agencia × producto × componente de carrito. Bloque aparte de `agencias` (no cambia el cuadre contra el P&L).
    # componente = p.product_type solo cuando el producto es Carrito (Hoteles, Vuelos, Disney…); '-' para el resto. Las órdenes no suman entre componentes.
    q_agencias_prod = (ds["_B2B_CTEs_RI"] + """
base_metrics AS (
    SELECT
        date_format(""" + _FECHA_RI + """, '%Y-%m') AS mes,"""
        + ds["_B2B_PAIS_CASE"]
        + ds["_B2B_PROD_CASE"] + """
        CASE WHEN fh.buy_type_code = 'Carrito' THEN COALESCE(NULLIF(TRIM(p.product_type), ''), 's/d') ELSE '-' END AS componente,
        CASE WHEN fh.trip_type_code = 'Nac' THEN 'Nac' WHEN fh.trip_type_code = 'Int' THEN 'Int' ELSE 's/d' END AS viaje,
        COALESCE(NULLIF(TRIM(fh.partner_id), ''), 'SIN_CODIGO') AS agency_code,"""
        + ds["_B2B_COMPONENTS_RI"] + _COMISION_BO
        + ds["_B2B_JOINS_RI"]
        + ds["_b2b_where_ri"](desde, hasta) + f"""
        AND fh.parent_channel = '{HTML}'
    GROUP BY 1, 2, 3, 4, 5, 6
)
SELECT mes, pais, agency_code, producto_original AS producto, componente, viaje,
    SUM(gross_bookings) AS gb,
    SUM(orders) AS ordenes,""" + ds["_B2B_OUTER_SELECT_NR"].replace("AS net_revenue", "AS nr") + """,
    SUM(COALESCE(comision_bo, 0)) AS comision
FROM base_metrics
GROUP BY 1, 2, 3, 4, 5, 6
""")
    q_productos = f"""
SELECT mes, pais, tipo, nombre, SUM(gb) AS gb, SUM(ordenes) AS ordenes FROM (
  SELECT date_format({_FECHA_RI}, '%Y-%m') AS mes, {pais} AS pais,
    CASE WHEN p.hotel_name IS NOT NULL AND TRIM(p.hotel_name) <> '' THEN 'hotel'
         WHEN p.product_type = 'Vuelos' THEN 'aerolinea'
         WHEN p.destination_service_service_name IS NOT NULL AND p.product_type <> 'Asistencia al viajero' THEN 'actividad'
    END AS tipo,
    CASE WHEN p.hotel_name IS NOT NULL AND TRIM(p.hotel_name) <> '' THEN TRIM(p.hotel_name)
         WHEN p.product_type = 'Vuelos' THEN COALESCE(NULLIF(TRIM(p.flight_validatin_carrier), ''), 's/d')
         ELSE TRIM(p.destination_service_service_name)
    END AS nombre,
    SUM(fh.gestion_gb) AS gb,
    COUNT(DISTINCT fh.transaction_code) AS ordenes
  {_JOINS_LIVIANOS}
  {_where_html(desde, hasta)}
  GROUP BY 1, 2, 3, 4
) x
WHERE tipo IS NOT NULL
GROUP BY 1, 2, 3, 4"""
    q_rutas = f"""
SELECT date_format({_FECHA_RI}, '%Y-%m') AS mes, {pais} AS pais, 'ruta' AS tipo,
    CONCAT(TRIM(p.origin_city_code), '-', TRIM(p.destination_city_code)) AS nombre,
    SUM(fh.gestion_gb) AS gb,
    COUNT(DISTINCT fh.transaction_code) AS ordenes
{_JOINS_LIVIANOS}
{_where_html(desde, hasta)}
  AND p.product_type = 'Vuelos'
  AND p.origin_city_code IS NOT NULL AND TRIM(p.origin_city_code) <> ''
  AND p.destination_city_code IS NOT NULL AND TRIM(p.destination_city_code) <> ''
GROUP BY 1, 2, 3, 4"""
    q_cuotas = f"""
WITH du AS (
    SELECT transaction_code, MAX(dues) AS cuotas
    FROM data.analytics.mkt_users_fact_payments
    WHERE reservation_year_month >= '2024-01'
    GROUP BY 1
)
SELECT date_format({_FECHA_RI}, '%Y-%m') AS mes, {pais} AS pais,
    COALESCE(CAST(du.cuotas AS VARCHAR), 's/d') AS cuotas,
    SUM(fh.gestion_gb) AS gb,
    COUNT(DISTINCT fh.transaction_code) AS ordenes
{_JOINS_LIVIANOS}
LEFT JOIN du ON du.transaction_code = CAST(fh.transaction_code AS VARCHAR)
{_where_html(desde, hasta)}
GROUP BY 1, 2, 3"""
    q_medios = f"""
WITH pago AS (
    SELECT transaction_id,
           max_by(payment_methods, CASE status WHEN 'EMITTED' THEN 3 WHEN 'ACTIVE' THEN 2 ELSE 1 END) AS medio
    FROM data.lake.channels_bo_product
    GROUP BY 1
)
SELECT date_format({_FECHA_RI}, '%Y-%m') AS mes, {pais} AS pais,
    COALESCE(pago.medio, '') AS medio,
    SUM(fh.gestion_gb) AS gb,
    COUNT(DISTINCT fh.transaction_code) AS ordenes
{_JOINS_LIVIANOS}
LEFT JOIN pago ON pago.transaction_id = fh.origin_product_id
{_where_html(desde, hasta)}
GROUP BY 1, 2, 3"""
    # Destinos (¿En qué vendemos?): base GESTIÓN (fecha de reserva, P&L operativo; mismas CTEs / componentes / joins que build_b2b_gd_query del
    # Daily) × mes × país × producto × destino (ciudad y país destino de bi_transactional_fact_products). En un paquete (Carrito) cada
    # componente trae su propio destino, así que GB / NR / FVM suman exacto por producto; las órdenes no se piden (no son sumables entre destinos).
    q_destinos = (ds["_B2B_CTEs_GD"] + """
base_metrics AS (
    SELECT
        date_format(fh.gestion_date, '%Y-%m') AS mes,"""
        + ds["_B2B_PAIS_CASE"]
        + ds["_B2B_PROD_CASE"] + """
        COALESCE(NULLIF(TRIM(p.destination_city_code), ''), '?') AS dest_code,
        COALESCE(NULLIF(TRIM(p.destination_country_code), ''), '?') AS dest_pais,
        MAX(NULLIF(TRIM(p.destination_city), '')) AS dest_ciudad,"""
        + ds["_B2B_COMPONENTS_GD"]
        + ds["_B2B_JOINS_GD"]
        + ds["_b2b_where_gd"](desde, hasta) + f"""
        AND fh.parent_channel = '{HTML}'
    GROUP BY 1, 2, 3, 4, 5
)
SELECT mes, pais, producto_original AS producto, dest_code, dest_pais, MAX(dest_ciudad) AS dest_ciudad,
    SUM(gross_bookings) AS gb,""" + ds["_B2B_OUTER_SELECT_NR"].replace("AS net_revenue", "AS nr") + "," + ds["_B2B_OUTER_SELECT_FVM"] + """
FROM base_metrics
GROUP BY 1, 2, 3, 4, 5
""")
    return {"agencias": q_agencias, "productos": q_productos, "rutas": q_rutas, "cuotas": q_cuotas, "medios": q_medios, "destinos": q_destinos, "agencias_prod": q_agencias_prod}


# ── transformaciones (puras: se prueban con --sintetico) ─────────────────────────

def _num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return 0
    return 0 if math.isnan(f) else int(round(f))


def _txt(v, default=""):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return default
    s = str(v).strip()
    return s or default


def fy_de(mes):
    """'2026-04' → 'FY27'; '2026-03' → 'FY26'."""
    y, m = int(mes[:4]), int(mes[5:7])
    return f"FY{(y + 1 if m >= 4 else y) % 100:02d}"


def pais_canon(v):
    """País del Daily (o ya canónico) → nombre del tablero; cualquier otro → 'Otros'."""
    s = _txt(v)
    return PAIS.get(s) or (s if s in PAIS.values() else "Otros")


def _records(df):
    return [] if df is None else df.to_dict("records")


def _agrupar(records, dims, metrics, fix=None):
    """Suma metrics por dims (después de mapear país); fix(r) puede reescribir la fila. Filas en cero afuera."""
    acc = defaultdict(lambda: [0] * len(metrics))
    for r in records:
        r = dict(r)
        r["pais"] = pais_canon(r.get("pais"))
        if fix:
            r = fix(r)
        k = tuple(_txt(r.get(d), "s/d") for d in dims)
        v = acc[k]
        for i, m in enumerate(metrics):
            v[i] += _num(r.get(m))
    rows = [list(k) + v for k, v in acc.items() if any(v)]
    rows.sort()
    return {"cols": dims + metrics, "rows": rows}


def bloque_agencias(df):
    """→ (agencias, cartera). `agencias` lleva kam_mes (KAM de la foto de fin de ese mes); `cartera` = foto de hoy. Los atributos de la cartera van aparte (una fila por agency_code con venta): repetidos en
    cada mes × país el JSON pasaba de ~10 MB a ~23 MB. El tablero los une por agency_code."""
    recs = _records(df)
    cartera = {}
    for r in recs:
        code = _txt(r.get("agency_code"), "SIN_CODIGO")
        cartera[code] = [code, _txt(r.get("agency_name"), code), _txt(r.get("grupo"), code),
                         norm_kam(r.get("kam")), _txt(r.get("director"), "Sin director")]
    for r in recs:
        r["kam_mes"] = _txt(r.get("kam_mes"), "SIN KAM")
    ag = _agrupar(recs, ["mes", "pais", "agency_code", "kam_mes"], ["gb", "ordenes", "nr", "comision", "fvm"])
    # cols: mes, pais, agency_code, gb, ordenes, nr, comision, kam_mes (índice 7), fvm (al final)
    ag = {"cols": ["mes", "pais", "agency_code", "gb", "ordenes", "nr", "comision", "kam_mes", "fvm"],
          "rows": [r[:3] + r[4:8] + [r[3], r[8]] for r in ag["rows"]]}
    return ag, {"cols": ["agency_code", "agency_name", "grupo", "kam", "director"], "rows": sorted(cartera.values())}


def bloque_agencias_prod(df):
    """agencia × producto × componente de carrito → gb, ordenes, nr, comision (comision = affiliates, negativa). Solo FY27 (tamaño del JSON)."""
    return _agrupar(_records(df), ["mes", "pais", "agency_code", "producto", "componente", "viaje"], ["gb", "ordenes", "nr", "comision"])


def bloque_productos_top(df, top_n=TOP_N, carriers=None):
    """carriers = {código IATA: descripción de Fenix}; AIRLINES_NOMBRE gana."""
    recs = _records(df)
    for r in recs:
        r["pais"] = pais_canon(r.get("pais"))
    tot = defaultdict(float)
    for r in recs:
        tot[(fy_de(_txt(r["mes"])), r["pais"], _txt(r.get("tipo")), _txt(r.get("nombre"), "s/d"))] += _num(r.get("gb"))
    rank = defaultdict(list)
    for (fy, pais, tipo, nombre), gb in tot.items():
        rank[(fy, pais, tipo)].append((gb, nombre))
    top = {k: {n for _, n in sorted(v, key=lambda t: (-t[0], t[1]))[:top_n]} for k, v in rank.items()}

    nombres = {**(carriers or {}), **AIRLINES_NOMBRE}   # el curado gana sobre Fenix

    def fix(r):
        nombre, tipo = _txt(r.get("nombre"), "s/d"), _txt(r.get("tipo"))
        if nombre not in top.get((fy_de(_txt(r["mes"])), r["pais"], tipo), ()):
            r["nombre"] = "Otros"
        elif tipo == "aerolinea" and nombres.get(nombre.upper()):
            r["nombre"] = f"{nombre.upper()} · {nombres[nombre.upper()]}"
        return r
    return _agrupar(recs, ["mes", "pais", "tipo", "nombre"], ["gb", "ordenes"], fix)


def bloque_cuotas(df):
    def fix(r):
        c = _txt(r.get("cuotas"), "s/d")
        try:
            n = int(float(c))
            r["cuotas"] = "s/d" if n < 0 else str(max(n, 1))   # 0 / 1 = una cuota
        except ValueError:
            r["cuotas"] = "s/d"
        return r
    return _agrupar(_records(df), ["mes", "pais", "cuotas"], ["gb", "ordenes"], fix)


def bloque_medios(df):
    return _agrupar(_records(df), ["mes", "pais", "medio"], ["gb", "ordenes"],
                    lambda r: {**r, "medio": _txt(r.get("medio"), "")})


def bloque_destinos(df, top_n=TOP_DESTINOS):
    """→ (destinos, destinos_cat). destinos = mes × pais × producto × destino → gb, nr, fvm (base GESTIÓN). destino = código de ciudad
    (bi_transactional_fact_products.destination_city_code) para las `top_n` ciudades por GB y '~XX' (XX = país destino) para el resto;
    '?' = sin destino. destinos_cat: destino → ciudad, código y nombre del país destino (el nombre sale del sufijo de destination_city,
    'Madrid, España')."""
    recs = _records(df)
    gb_c, nombre_c, pais_nom = defaultdict(float), defaultdict(lambda: defaultdict(float)), defaultdict(lambda: defaultdict(float))
    for r in recs:
        code, pc = _txt(r.get("dest_code"), "?"), _txt(r.get("dest_pais"), "?")
        gb = _num(r.get("gb"))
        gb_c[code] += gb
        ciudad = _txt(r.get("dest_ciudad"))
        if ciudad:
            nom, _, pnom = ciudad.rpartition(", ")
            nombre_c[code][nom or ciudad] += gb
            if pnom and nom:
                pais_nom[pc][pnom] += gb
    keep = {c for c, _ in sorted(((c, g) for c, g in gb_c.items() if c != "?"), key=lambda t: (-t[1], t[0]))[:top_n]}
    pais_txt = {pc: max(v.items(), key=lambda t: (t[1], t[0]))[0] for pc, v in pais_nom.items()}
    pais_de = {}
    for r in recs:
        pais_de.setdefault(_txt(r.get("dest_code"), "?"), _txt(r.get("dest_pais"), "?"))

    def destino(r):
        code, pc = _txt(r.get("dest_code"), "?"), _txt(r.get("dest_pais"), "?")
        return code if code == "?" or code in keep else f"~{pc}"
    def fix(r):
        return {**r, "destino": destino(r)}
    out = _agrupar(recs, ["mes", "pais", "producto", "destino"], ["gb", "nr", "fvm"], fix)
    usados = {r[3] for r in out["rows"]}
    cat = []
    for d in sorted(usados):
        if d == "?":
            cat.append([d, "Sin destino", "?", "Sin destino"])
        elif d.startswith("~"):
            pc = d[1:]
            pn = pais_txt.get(pc, pc)
            cat.append([d, f"Otras ciudades · {pn}", pc, pn])
        else:
            pc = pais_de.get(d, "?")
            nom = max(nombre_c[d].items(), key=lambda t: (t[1], t[0]))[0] if nombre_c.get(d) else d
            cat.append([d, nom, pc, pais_txt.get(pc, pc)])
    return out, {"cols": ["destino", "ciudad", "pais_codigo", "pais_destino"], "rows": cat}


def totales_mes(agencias):
    c = {n: i for i, n in enumerate(agencias["cols"])}
    acc = defaultdict(lambda: [0, 0, 0, 0])
    for r in agencias["rows"]:
        v = acc[r[c["mes"]]]
        for i, m in enumerate(("gb", "ordenes", "nr", "comision")):
            v[i] += r[c[m]]
    return {"cols": ["mes", "gb", "ordenes", "nr", "comision"], "rows": [[k] + v for k, v in sorted(acc.items())]}


def build_payload(fetch, ds, hasta, desde=FY26_DESDE):
    """fetch(query, label) -> DataFrame. None si alguna query trae menos filas de las esperadas (no se publica)."""
    qs = build_queries(ds, desde, hasta)
    dfs = {}
    # Agencias por año fiscal (dos queries más chicas que una de 20 meses con todo el P&L por producto)
    partes = []
    for ini, fin in ((desde, min(hasta, FY27_DESDE - timedelta(days=1))), (max(desde, FY27_DESDE), hasta)):
        if ini <= fin:
            df_p = fetch(build_queries(ds, ini, fin)["agencias"], f"HTML WORLD agencias {ini}..{fin}")
            # Mínimo por tramo (cada año fiscal por separado): MIN_ROWS["agencias"] está pensado para ~20 meses
            meses = (fin.year - ini.year) * 12 + fin.month - ini.month + 1
            minimo = max(1, int(MIN_ROWS["agencias"] * meses / 20))
            if df_p is None or len(df_p) < minimo:
                print(f"  WARN HTML WORLD: agencias {ini}..{fin} trajo {0 if df_p is None else len(df_p)} filas (mínimo {minimo}) — no se publica")
                return None
            partes.append(df_p)
    import pandas as pd
    dfs["agencias"] = pd.concat(partes, ignore_index=True) if partes else None
    if dfs["agencias"] is not None:
        km = kam_por_mes(fetch, sorted(set(dfs["agencias"]["mes"].astype(str))))
        a = dfs["agencias"]
        a["kam_mes"] = [km.get((m, str(c).strip()), norm_kam(k)) for m, c, k in zip(a["mes"].astype(str), a["agency_code"], a["kam"])]
        if not km:
            print("  WARN HTML WORLD: sin fotos de cartera por mes — kam_mes = foto de hoy")
    dfs["productos"] = fetch(qs["productos"], "HTML WORLD productos (hotel / aerolínea / actividad)")
    def _opcional(q, label):   # rutas y nombres de Fenix son extras: si fallan, HTML WORLD se publica igual sin ellos
        try:
            return fetch(q, label)
        except Exception as e:
            print(f"  WARN HTML WORLD: falló {label}: {str(e)[:200]}")
            return None
    rutas = _opcional(qs["rutas"], "HTML WORLD rutas (vuelos origen-destino)")
    if dfs["productos"] is not None and rutas is not None and len(rutas):
        dfs["productos"] = pd.concat([dfs["productos"], rutas], ignore_index=True)
    else:
        print("  WARN HTML WORLD: sin rutas — productos_top sale sin tipo 'ruta'")
    car = _opcional(_Q_CARRIERS, "HTML WORLD nombres de aerolíneas (Fenix)")
    if car is None or not len(car):
        print("  WARN HTML WORLD: sin nombres de Fenix — aerolíneas con el mapa curado")
    carriers = {} if car is None else {str(c).strip().upper(): str(d).strip() for c, d in car[["code", "descripcion"]].itertuples(index=False) if c and d}
    dfs["cuotas"] = fetch(qs["cuotas"], "HTML WORLD cuotas")
    dfs["medios"] = fetch(qs["medios"], "HTML WORLD medios de pago")
    # Destinos: opcional (base gestión, otra query pesada). Si falla, HTML WORLD se publica igual sin el bloque y la UI avisa.
    partes_d = []
    for ini, fin in ((desde, min(hasta, FY27_DESDE - timedelta(days=1))), (max(desde, FY27_DESDE), hasta)):
        if ini <= fin:
            d = _opcional(build_queries(ds, ini, fin)["destinos"], f"HTML WORLD destinos (gestión) {ini}..{fin}")
            if d is None or not len(d):
                partes_d = []
                break
            partes_d.append(d)
    dfs["destinos"] = pd.concat(partes_d, ignore_index=True) if partes_d else None
    # Agencia × producto × componente de carrito: opcional, solo FY27 (query pesada y JSON grande). Si falla se publica igual sin el bloque.
    ini_p = max(desde, FY27_DESDE)
    dfs["agencias_prod"] = None
    if ini_p <= hasta:
        dfs["agencias_prod"] = _opcional(build_queries(ds, ini_p, hasta)["agencias_prod"], f"HTML WORLD agencias × producto × componente {ini_p}..{hasta}")
        if dfs["agencias_prod"] is None or not len(dfs["agencias_prod"]):
            print("  WARN HTML WORLD: sin agencias_prod — comisión por producto y componente de carrito no disponibles")
            dfs["agencias_prod"] = None
    if dfs["destinos"] is None or len(dfs["destinos"]) < MIN_ROWS["destinos"]:
        print(f"  WARN HTML WORLD: destinos trajo {0 if dfs['destinos'] is None else len(dfs['destinos'])} filas (mínimo {MIN_ROWS['destinos']}) — se publica sin destinos")
        dfs["destinos"] = None
    for k, df in dfs.items():
        if k in ("destinos", "agencias_prod"):
            continue
        if df is None or len(df) < MIN_ROWS[k]:
            print(f"  WARN HTML WORLD: {k} trajo {0 if df is None else len(df)} filas (mínimo {MIN_ROWS[k]}) — no se publica")
            return None
    return armar(dfs, hasta, desde, carriers)


def armar(dfs, hasta, desde=FY26_DESDE, carriers=None):
    ag, cartera = bloque_agencias(dfs["agencias"])
    dest = bloque_destinos(dfs["destinos"]) if dfs.get("destinos") is not None else None
    out = {
        "actualizado": date.today().isoformat(),
        "desde": str(desde),
        "hasta": str(hasta),
        "canal": "HTML (parent_channel = 'Agencias afiliadas'; sin API)",
        "base": "reconocimiento (RI): mismas definiciones que la query RI del Daily / P&L contable",
        "nota": "Generado por Daily_Dashboard/html_world_sync.py. Montos en USD nominales, enteros. "
                "comision = affiliates (negativa). Cartera (nombre, grupo, KAM, director) = foto más reciente; agencias.kam_mes = KAM de la foto de fin de cada mes.",
        "agencias": ag,
        "cartera": cartera,
        "productos_top": bloque_productos_top(dfs["productos"], carriers=carriers),
        "cuotas": bloque_cuotas(dfs["cuotas"]),
        "medios_pago": bloque_medios(dfs["medios"]),
        "totales_mes": totales_mes(ag),
    }
    if dest:
        out["destinos"], out["destinos_cat"] = dest
        out["destinos_nota"] = ("destinos = base GESTIÓN (fecha de reserva, mismas definiciones que b2b_gd del Daily), canal HTML, USD nominales: mes × pais × producto "
                                "(producto_original del Daily) × destino (ciudad destino; '~XX' = otras ciudades del país XX; '?' = sin destino) → gb, nr, fvm. "
                                "Sin órdenes: no son sumables entre destinos.")
    if dfs.get("agencias_prod") is not None:
        out["agencias_prod"] = bloque_agencias_prod(dfs["agencias_prod"])
        out["agencias_prod_nota"] = ("agencias_prod = base RI, canal HTML, solo FY27, USD nominales: mes × pais × agency_code × producto (producto_original) × componente "
                                   "(p.product_type solo en Carrito; '-' en el resto) → gb, ordenes, nr, comision (affiliates, negativa). Las órdenes no suman entre componentes.")
    return out


# ── cuadre contra el P&L contable ────────────────────────────────────────────────

def _norm(s):
    import unicodedata
    return unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().lower().strip()


def pnl_html_mensual(paths):
    """Canónicos del P&L ({cols, rows}: actuals.json, actuals_previos_fy26.json…) → {mes: [gb, ordenes, nr, comision]} B2B/MIN."""
    out = defaultdict(lambda: [0.0, 0.0, 0.0, 0.0])
    for p in paths:
        d = json.loads(Path(p).read_text(encoding="utf-8"))
        c = {k: i for i, k in enumerate(d["cols"])}
        for r in d["rows"]:
            if _norm(r[c["LoB"]]) != "b2b" or _norm(r[c["Canal"]]) != "min":
                continue
            mes, v = str(r[c["Fecha"]])[:7], float(r[c["Monto USD"]] or 0)
            n3 = _norm(r[c["P&L N3"]])
            idx = {"gross bookings": 0, "orders": 1, "net revenue": 2}.get(n3)
            if idx is not None:
                out[mes][idx] += v
            if _norm(r[c["P&L N1"]]) == "affiliates":
                out[mes][3] += v
    return out


def imprimir_cuadre(payload, pnl):
    print("\n  Cuadre vs P&L contable HTML (B2B / MIN) — USD M y órdenes; dif = Datalake / P&L - 1")
    print(f"  {'mes':8} {'GB DL':>8} {'GB P&L':>8} {'dif':>7}  {'NR DL':>7} {'NR P&L':>7} {'dif':>7}  "
          f"{'ord DL':>8} {'ord P&L':>8} {'dif':>7}  {'com DL':>7} {'com P&L':>7}")
    pct = lambda a, b: f"{(a / b - 1) * 100:+6.1f}%" if b else "    n/a"
    for mes, gb, od, nr, com in payload["totales_mes"]["rows"]:
        if mes not in pnl:
            continue
        g, o, n, cm = pnl[mes]
        print(f"  {mes:8} {gb/1e6:8.2f} {g/1e6:8.2f} {pct(gb, g)}  {nr/1e6:7.2f} {n/1e6:7.2f} {pct(nr, n)}  "
              f"{od:8.0f} {o:8.0f} {pct(od, o)}  {com/1e6:7.2f} {cm/1e6:7.2f}")


# ── datos sintéticos (sin Datalake) ─────────────────────────────────────────────

def sinteticos(hasta):
    import random
    import pandas as pd
    rnd = random.Random(7)
    meses = []
    y, m = FY26_DESDE.year, FY26_DESDE.month
    while (y, m) <= (hasta.year, hasta.month):
        meses.append(f"{y}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    paises = list(PAIS)
    ag = [{"mes": me, "pais": rnd.choice(paises), "agency_code": f"AG{i:05d}", "agency_name": f"Agencia {i}",
           "grupo": f"Grupo {i % 40}", "kam": rnd.choice(["kam.a", "kam.b", "SIN KAM"]), "kam_mes": rnd.choice(["kam.a", "kam.b", "kam.c", "SIN KAM"]),
           "director": "Sin director",
           "gb": rnd.random() * 1e5, "ordenes": rnd.randint(1, 80), "nr": rnd.random() * 1e4, "comision": -rnd.random() * 3e3, "fvm": rnd.random() * 2e3 - 300}
          for me in meses for i in range(150)]
    pr = [{"mes": me, "pais": rnd.choice(paises), "tipo": t, "nombre": f"{t} {rnd.randint(1, 120)}",
           "gb": rnd.random() * 2e4, "ordenes": rnd.randint(1, 30)}
          for me in meses for t in ("hotel", "aerolinea", "actividad") for _ in range(200)]
    pr += [{"mes": me, "pais": rnd.choice(paises), "tipo": "ruta", "nombre": rnd.choice(["CLO-MAD", "BUE-MIA", "SAO-SCL", "MEX-CUN", "BOG-MDE"]),
            "gb": rnd.random() * 2e4, "ordenes": rnd.randint(1, 30)} for me in meses for _ in range(200)]
    pr += [{"mes": me, "pais": rnd.choice(paises), "tipo": "aerolinea", "nombre": rnd.choice(["LA", "DM", "2W", "ZZ"]),
            "gb": rnd.random() * 2e4, "ordenes": rnd.randint(1, 30)} for me in meses for _ in range(20)]
    cu = [{"mes": me, "pais": p, "cuotas": c, "gb": rnd.random() * 1e6, "ordenes": rnd.randint(1, 900)}
          for me in meses for p in paises for c in (None, -1, 0, 1, 3, 6, 10, 12)]
    md = [{"mes": me, "pais": p, "medio": mm, "gb": rnd.random() * 1e6, "ordenes": rnd.randint(1, 900)}
          for me in meses for p in paises for mm in ("CREDIT_CARD", "AGENCY_ACCOUNT", "", None)]
    ciudades = [("MAD", "ES", "Madrid, España"), ("MIA", "US", "Miami, Estados Unidos"), ("RIO", "BR", "Rio De Janeiro, Brasil"),
                ("CUN", "MX", "Cancún, México"), ("MCO", "US", "Orlando, Estados Unidos"), ("ZZZ", "ES", "Sitges, España"), ("", "", None)]
    de = [{"mes": me, "pais": p, "producto": pd_, "dest_code": c, "dest_pais": cp, "dest_ciudad": cn,
           "gb": rnd.random() * 3e5, "nr": rnd.random() * 3e4, "fvm": rnd.random() * 1e4 - 500}
          for me in meses for p in paises for pd_ in ("Hotels", "Flights", "Packages General") for c, cp, cn in ciudades]
    return {k: pd.DataFrame(v) for k, v in (("agencias", ag), ("productos", pr), ("cuotas", cu), ("medios", md), ("destinos", de))}


def validar(payload):
    """Chequeos de forma: columnas, tipos, países canónicos y Top N. Lanza AssertionError si algo no cierra."""
    canon = set(PAIS.values())
    esperado = {"agencias": (3, 5), "cartera": (5, 0), "productos_top": (4, 2), "cuotas": (3, 2), "medios_pago": (3, 2), "totales_mes": (1, 4)}
    for k, (nd, nm) in esperado.items():
        b = payload[k]
        if k == "agencias":   # mes, pais, agency_code, gb, ordenes, nr, comision, kam_mes (texto, índice 7), fvm (int, al final)
            assert b["cols"][7] == "kam_mes" and b["cols"][-1] == "fvm" and all(isinstance(r[7], str) and r[7] for r in b["rows"]), "agencias.kam_mes / fvm"
            b = {"cols": b["cols"][:7] + b["cols"][8:], "rows": [r[:7] + r[8:] for r in b["rows"]]}
        assert len(b["cols"]) == nd + nm, k
        for r in b["rows"]:
            assert len(r) == nd + nm and all(isinstance(x, str) for x in r[:nd]) and all(isinstance(x, int) for x in r[nd:]), (k, r)
            if "pais" in b["cols"]:
                assert r[b["cols"].index("pais")] in canon, (k, r)
    if "destinos" in payload:
        d, cat = payload["destinos"], payload["destinos_cat"]
        assert d["cols"] == ["mes", "pais", "producto", "destino", "gb", "nr", "fvm"], "destinos cols"
        assert all(len(r) == 7 and all(isinstance(x, str) for x in r[:4]) and all(isinstance(x, int) for x in r[4:]) and r[1] in canon for r in d["rows"]), "destinos filas"
        assert {r[3] for r in d["rows"]} <= {r[0] for r in cat["rows"]}, "destino sin fila en destinos_cat"
        assert sum(1 for r in cat["rows"] if not r[0].startswith("~") and r[0] != "?") <= TOP_DESTINOS, "Top ciudades excedido"
    cnt = defaultdict(set)
    for mes, pais, tipo, nombre, *_ in payload["productos_top"]["rows"]:
        if nombre != "Otros":
            cnt[(fy_de(mes), pais, tipo)].add(nombre)
    assert all(len(v) <= TOP_N for v in cnt.values()), "Top N excedido"
    tipos = {r[2] for r in payload["productos_top"]["rows"]}
    assert tipos <= {"hotel", "aerolinea", "ruta", "actividad"}, f"tipos de producto inesperados: {tipos}"
    ag = payload["agencias"]["rows"]
    assert sum(r[3] for r in ag) == sum(r[1] for r in payload["totales_mes"]["rows"]), "totales_mes no cierra"
    assert {r[2] for r in ag} <= {r[0] for r in payload["cartera"]["rows"]}, "agency_code sin fila en cartera"


def _resumen(payload):
    tm = payload["totales_mes"]["rows"]
    s = {fy: [0, 0, 0, 0] for fy in ("FY26", "FY27")}
    for mes, *v in tm:
        for i, x in enumerate(v):
            s[fy_de(mes)][i] += x
    act = defaultdict(set)
    for r in payload["agencias"]["rows"]:
        act[r[0]].add(r[2])
    ult = max(act) if act else None
    fvm = defaultdict(int)
    for r in payload["agencias"]["rows"]:
        fvm[fy_de(r[0])] += r[8]
    print("  FVM (RI, sin ajuste RG/COI fin BR): " + " · ".join(f"{fy} {v/1e6:,.2f}M" for fy, v in sorted(fvm.items())))
    print("  " + " · ".join(f"{k}: {len(payload[k]['rows']):,} filas"
                            for k in ("agencias", "cartera", "productos_top", "cuotas", "medios_pago", "destinos") if k in payload))
    if "destinos" in payload:
        dg = defaultdict(lambda: [0, 0, 0])
        for r in payload["destinos"]["rows"]:
            for i in range(3):
                dg[fy_de(r[0])][i] += r[4 + i]
        print("  Destinos (gestión): " + " · ".join(f"{fy} GB {v[0]/1e6:,.1f}M NR {v[1]/1e6:,.1f}M FVM {v[2]/1e6:,.2f}M" for fy, v in sorted(dg.items())))
    else:
        print("  WARN: sin bloque destinos (¿En qué vendemos? queda sin la tabla País · Destino · Producto)")
    for fy, (gb, od, nr, com) in s.items():
        print(f"  {fy}: GB {gb/1e6:,.1f}M · órdenes {od:,} · NR {nr/1e6:,.1f}M · comisión {com/1e6:,.2f}M")
    if ult:
        print(f"  agencias con venta en {ult}: {len(act[ult]):,}")


# ── Venta (html_venta.json, 2026-12-17) ─────────────────────────────────────────
# Los mismos datos de la pestaña "Venta" del tablero de API (Dashboard_Managerial_B2B/b2b-api, contrato en data/CONTRACT.md: daily.json,
# venta_mtd.json, daily_agencia.json, venta_mensual.json, ajustes.json) pero del canal HTML (parent_channel = 'Agencias afiliadas';
# metas lob_canal 'B2B-MIN'). Mismas queries / CTEs / componentes / joins y WHERE del Daily (ds, como el resto de este módulo) y las dos
# vistas: gd = fecha de gestión (reserva), ri = fecha de reconocimiento. Los nombres de país son los del Daily (Mexico, Peru, Other
# Countries...), NO los del tablero: igual que en API. Se publica en UN archivo, html_venta.json, con una clave por JSON del API:
#   {"daily": {...}, "venta_mtd": {...}, "venta_mensual": {...}, "daily_agencia": {...}, "ajustes": {...}}   (cada uno = su JSON del API)
# venta_mtd.oc NO lo arma este módulo (el P&L contable vive en el consolidador de Ownia): server/html-world-data.js lo completa.
# Todo es opcional respecto de html_world.json: si algo no cuadra, html_venta.json no se publica y el resto sigue.
VENTA_FILE_NAME = "html_venta.json"
VENTA_MAX_MB = 25            # si pasa de esto se omite daily_agencia (el más grande); ver armar_venta
VENTA_HARD_MB = 32           # sin daily_agencia y aún así pasa de esto: no se publica
# Tamaño: HTML tiene ~18 mil agencias y ~770 proveedores de Dest. Serv. (el API, unas decenas): al formato del API tal cual venta_mensual.json
# pesaría ~55 MB y daily.json ~19 MB. Para entrar en ~25 MB se compactan DOS dimensiones, sin perder totales (todo se suma igual):
#   proveedor: se conservan los TOP_PROVEEDORES con más GB (todos los gateways de hoteles entran) y el resto va a 'Otros proveedores'.
#   agencia (solo venta_mensual y COI mensual): las TOP_AGENCIAS_MENSUAL con más GB (GD, del 1/1 LY al corte) con su código; las demás se
#   suman en una agencia sintética por KAM: 'OTRAS|<kam>' (con el KAM y el director del KAM, así los filtros de KAM / director siguen exactos).
#   venta_mtd.json (mes en curso): las TOP_AGENCIAS_MTD con más GB y el resto en 'OTRAS|<kam>'. daily_agencia.json va con todas las agencias.
TOP_PROVEEDORES = int(os.getenv("HTML_VENTA_TOP_PROV") or 10)
TOP_AGENCIAS_MENSUAL = int(os.getenv("HTML_VENTA_TOP_AG") or 300)
TOP_AGENCIAS_MTD = int(os.getenv("HTML_VENTA_TOP_AG_MTD") or 1500)
OTROS_PROV = "Otros proveedores"
OTRAS = "OTRAS|"
TODAS = "*"                  # partner_id de las filas del COI diario fuera del mes en curso / mes LY (sin apertura por agencia)
VISTAS = ("gd", "ri")
PERIODOS = ("cy", "ly")
METRICAS = ("orders", "gross_bookings", "net_revenue", "fvm")
SIN_AGENCIA = "SIN_ID"       # ventas con partner_id nulo (igual que el API)
FX_FILE_ID = "1SEh9vLWCbE6PslnUntUghhInonuLdYZ5"   # tc_plana_flat.xlsx (mismo archivo que el Organic del Daily)
TOL_CUADRE = 0.001           # diferencia relativa tolerada entre las partes de la venta que deben sumar lo mismo

# Dimensiones de la venta: copia de DIM_PROVEEDOR / DIM_DESTINO_REG de Dashboard_Managerial_B2B/sync/queries.py (sin acceso a ese repo desde acá;
# si cambian allá, cambiarlas acá). Proveedor: Hoteles = gateway (PAM = contrato directo), Dest. Serv. = proveedor de la actividad, el resto
# 'Sin proveedor'. Destino: LATAM / Global / Sin dato según el país destino del producto.
_DS_BUY_TYPES = "('Actividades','Traslados','Circuito','Servicios en Destino')"
_LATAM = ("AR BO BR CL CO EC GY PE PY SR UY VE GF FK MX BZ CR SV GT HN NI PA CU DO HT JM PR BS BB TT AW CW BQ SX MF BL GP MQ KY TC VG VI "
          "AG DM GD KN LC VC AI MS").split()
_GW = "COALESCE(NULLIF(TRIM(fh.gateway_code), ''), 'Sin dato')"
_DS_PROV = ("COALESCE(NULLIF(TRIM(p.provider_description), ''), NULLIF(TRIM(p.provider_code), ''), "
            "NULLIF(TRIM(fh.supplier_code), ''), 'Sin dato')")
_DEST = "UPPER(TRIM(p.destination_country_code))"
DIM_PARTNER = {"partner_id": "fh.partner_id"}
DIM_VENTA = {
    "proveedor": (f"CASE WHEN fh.buy_type_code = 'Hoteles' THEN {_GW} "
                  f"WHEN fh.buy_type_code IN {_DS_BUY_TYPES} THEN {_DS_PROV} ELSE 'Sin proveedor' END"),
    "destino_reg": (f"CASE WHEN COALESCE({_DEST}, '') = '' THEN 'Sin dato' "
                    f"WHEN {_DEST} IN ({', '.join(repr(c) for c in _LATAM)}) THEN 'LATAM' ELSE 'Global' END"),
}
_FECHA_VISTA = {"gd": "fh.gestion_date", "ri": _FECHA_RI}
# Solo para los Parquet (--parquet-dir): mismo CASE que agencias_prod. Los JSON se arman sumando esta dimensión (ver armar_venta(pq=...)).
DIM_VIAJE = {"viaje": "CASE WHEN fh.trip_type_code = 'Nac' THEN 'Nac' WHEN fh.trip_type_code = 'Int' THEN 'Int' ELSE 's/d' END"}


def _where_venta(ds, vista, desde, hasta, piso=None):
    """WHERE del Daily (_b2b_where_gd / _b2b_where_ri) + canal HTML. `piso`: piso de fh.partition_period (el Daily usa '2024-01-01'; la historia
    mensual lo baja, ver CONTRACT.md de API)."""
    w = ds["_b2b_where_gd" if vista == "gd" else "_b2b_where_ri"](desde, hasta)
    if piso:
        base = "fh.partition_period > '2024-01-01'"
        assert base in w, "el WHERE del Daily cambió: no encuentro el piso de partición"
        w = w.replace(base, f"fh.partition_period > '{piso}'")
    return w + f"\n        AND fh.parent_channel = '{HTML}'"


def build_venta_query(ds, vista, desde, hasta, dims=None, por_fecha=True, por_mes=False, piso=None, con_coi=False, solo_brasil=False, where_extra=""):
    """Mismo armado que build_api_query de Dashboard_Managerial_B2B (CTEs, componentes y joins del Daily, país y producto del Daily) para el
    canal HTML. Devuelve [fecha | mes,] pais, producto_original, <dims>, orders, gross_bookings, net_revenue, fvm [, coi_br]. con_coi: suma
    coi_br (COI + efecto financiero de Brasil, tal como entran en el FVM; solo Brasil). solo_brasil: solo las filas de Brasil.
    where_extra: condición extra del WHERE (p. ej. "AND fh.buy_type_code = 'Hoteles'", la de Producto)."""
    dims = dims or {}
    sufijo = "GD" if vista == "gd" else "RI"
    fecha = _FECHA_VISTA[vista]
    extra = "".join(f"\n        {expr} AS {alias}," for alias, expr in dims.items())
    outer = ["pais", "producto_original", *dims]
    if por_mes:
        outer.insert(0, "SUBSTR(CAST(fecha AS VARCHAR), 1, 7) AS mes")
    elif por_fecha:
        outer.insert(0, "CAST(fecha AS VARCHAR) AS fecha")
    coi = ds["_B2B_OUTER_SELECT_COI_FIN_BR"].replace("AS coi_fin_br", "AS coi_br")
    return (ds[f"_B2B_CTEs_{sufijo}"] + f"""
base_metrics AS (
    SELECT
        {fecha} AS fecha,"""
            + ds["_B2B_PAIS_CASE"] + ds["_B2B_PROD_CASE"] + extra
            + ds[f"_B2B_COMPONENTS_{sufijo}"] + ds[f"_B2B_JOINS_{sufijo}"]
            + _where_venta(ds, vista, desde, hasta, piso) + (f"\n        {where_extra}" if where_extra else "") + f"""
    GROUP BY {", ".join(str(i) for i in range(1, 4 + len(dims)))}
)
SELECT
    {", ".join(outer)},
    SUM(orders) AS orders,
    SUM(gross_bookings) AS gross_bookings,""" + ds["_B2B_OUTER_SELECT_NR"] + ","
            + ds["_B2B_OUTER_SELECT_FVM"] + ("," + coi if con_coi else "") + f"""
FROM base_metrics
{"WHERE pais = 'Brasil'" if solo_brasil else ""}
GROUP BY {", ".join(str(i) for i in range(1, len(outer) + 1))}
""")


_LOB_HTML = "lob_canal IN ('B2B-MIN', 'HTML')"   # el RR de nov-26 se cargó como 'HTML' (b2b_lob_rules.py del Daily)
GOAL_TABLES = {"budget": "raw.b2b_budget_{v}", "runrate": "raw.b2brr_{v}", "forecast": "raw.b2bfc1_{v}"}


def build_goal_query(goal, vista):
    """Metas diarias de HTML por país y producto (lob_canal B2B-MIN). Las columnas vienen como texto en el Datalake: TRY_CAST."""
    return f"""
SELECT fecha, pais, producto,
    SUM(TRY_CAST(orders AS DOUBLE)) AS orders,
    SUM(TRY_CAST(gross_bookings AS DOUBLE)) AS gross_bookings,
    SUM(TRY_CAST(net_revenue AS DOUBLE)) AS net_revenue,
    SUM(TRY_CAST(fvm AS DOUBLE)) AS fvm
FROM {GOAL_TABLES[goal].format(v=vista)}
WHERE {_LOB_HTML}
GROUP BY 1, 2, 3
"""


def build_goal_coi_query(goal, vista):
    """COI + efecto financiero de Brasil de las metas (ajustes.json); opcional."""
    return f"""
SELECT fecha, producto,
    SUM(COALESCE(TRY_CAST(cost_of_installments AS DOUBLE), 0) + COALESCE(TRY_CAST(financial_results AS DOUBLE), 0)) AS coi_br
FROM {GOAL_TABLES[goal].format(v=vista)}
WHERE {_LOB_HTML} AND pais = 'Brasil'
GROUP BY 1, 2
"""


# Maestros de agencias (mismas queries que el API; las dos primeras son las del módulo)
_Q_CARTERA = """SELECT agency_code, ag_name, group_name, country, region, kam, director FROM data.lake.cartera_b2b
WHERE partition_date = (SELECT MAX(partition_date) FROM data.lake.cartera_b2b)"""
_Q_CARTERA_V1 = """
SELECT c.agency_code, max(c.ag_name) AS agency_name, max(coalesce(c.group_code, c.agency_code)) AS agency_group_code,
       max(coalesce(c.group_name, c.ag_name)) AS agency_group_name, max(c.segment) AS tier_segment, max(c.franchise) AS franchise
FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY agency_code ORDER BY director DESC) rn
      FROM data.raw.cartera_b2b_v1
      WHERE ag_name NOT LIKE '%Test%' AND kam NOT LIKE '%test%' AND kam NOT LIKE '%TEST%'
        AND agency_code <> 'agency_code' AND agency_code <> '') c
WHERE rn = 1
GROUP BY 1"""
_Q_GEO = """
SELECT pp.partner_code, MAX(pp.name) AS name, MAX(pp.country) AS country,
       MAX(NULLIF(TRIM(d.state), '')) AS state, MAX(NULLIF(TRIM(d.city), '')) AS city
FROM data.lake.ch_bo_partner_partner pp
LEFT JOIN data.lake.ch_bo_partner_demographic_info d ON d.partner_id = pp.id
WHERE pp.partner_code LIKE 'AP%' OR pp.partner_code LIKE 'AG%'
GROUP BY 1"""
_Q_CONECTOR = "SELECT agent_code_customer_id AS ap_code, MAX(conector) AS conector FROM data.raw.producto_opti_support_b2b GROUP BY 1"
_PAISES_CIUDAD = {"argentina", "brasil", "brazil", "mexico", "colombia", "chile", "peru", "uruguay", "paraguay", "bolivia", "ecuador", "venezuela",
                  "panama", "costa rica", "guatemala", "honduras", "el salvador", "nicaragua", "cuba", "republica dominicana", "dominican republic",
                  "puerto rico", "estados unidos", "united states", "usa", "eeuu", "canada", "espana", "spain", "portugal", "italia", "italy",
                  "francia", "france", "alemania", "germany", "reino unido", "united kingdom", "uk", "china", "india", "japon", "japan", "turquia",
                  "turkey", "emiratos arabes unidos", "united arab emirates", "hong kong", "singapur", "singapore", "tailandia", "thailand", "australia"}


def venta_fechas(corte):
    """Ventanas de la venta (mismas que calcular_fechas de sync_api.py del API)."""
    import calendar
    ly_mes = date(corte.year - 1, corte.month, 1)
    fy_ini = date(corte.year if corte.month >= 4 else corte.year - 1, 4, 1)
    ly_hasta_mtd = date(corte.year - 1, corte.month, min(corte.day, calendar.monthrange(corte.year - 1, corte.month)[1]))
    return {
        "corte": corte, "mtd_desde": corte.replace(day=1), "ly_mtd_desde": ly_mes, "ly_mtd_hasta": ly_hasta_mtd,
        "cy_desde": date(corte.year, 1, 1), "ly_desde": date(corte.year - 1, 1, 1),
        "ly_hasta": date(ly_mes.year, ly_mes.month, calendar.monthrange(ly_mes.year, ly_mes.month)[1]),
        "fy_desde": fy_ini, "fy_hasta": date(fy_ini.year + 1, 3, 31),
        "hist_desde": date(corte.year - 2, 1, 1), "hist_hasta": corte.replace(day=1) - timedelta(days=1),
    }


def _limpio(v):
    """NaN / '' / '--' → None; strings sin espacios de más."""
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    s = str(v).strip()
    return None if s in ("", "--", "nan", "None", "<NA>", "#N/A", "N/A") else s


def _norm_txt(s):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", str(s or "").strip().lower()) if unicodedata.category(c) != "Mn")


def _num_df(df):
    df = df.copy()
    for c in METRICAS:
        df[c] = pd_numeric(df[c])
    return df.rename(columns={"producto_original": "producto"})


def pd_numeric(s):
    import pandas as pd
    return pd.to_numeric(s, errors="coerce").fillna(0.0).astype(float)


def _tabla(df, claves):
    """Agrupa por `claves`, redondea a entero, descarta filas en cero y devuelve {cols, rows} (cols = claves + orders, gb, nr, fvm)."""
    g = df.groupby(claves, as_index=False, sort=True, dropna=False)[list(METRICAS)].sum()
    for c in METRICAS:
        g[c] = g[c].round().astype("int64")
    g = g[(g[list(METRICAS)] != 0).any(axis=1)]
    return {"cols": [*claves, "orders", "gb", "nr", "fvm"], "rows": g.values.tolist()}


def _parse_fecha_meta(s):
    """ISO 'YYYY-MM-DD' derecho; dayfirst solo con barras (el combo format='mixed'+dayfirst invierte día/mes en las ISO)."""
    import pandas as pd
    s = s.astype(str).str.strip()
    iso = s.str.match(r"^\d{4}-\d{1,2}-\d{1,2}$")
    out = pd.Series(pd.NaT, index=s.index, dtype="datetime64[ns]")
    out.loc[iso] = pd.to_datetime(s[iso], format="%Y-%m-%d", errors="coerce")
    out.loc[~iso] = pd.to_datetime(s[~iso], dayfirst=True, errors="coerce")
    return out


def maestro_agencias(partner_ids, cartera, geo=None, conectores=None, cartera_v1=None):
    """Una entrada por partner_id (mismo formato que `agencias` de venta_mtd.json del API): cartera + geo + conector + diccionario v1."""
    cart = cartera.drop_duplicates("agency_code").set_index("agency_code")
    gg = None if geo is None else geo.drop_duplicates("partner_code").set_index("partner_code")
    con = {} if conectores is None else dict(zip(conectores["ap_code"], conectores["conector"]))
    v1 = None if cartera_v1 is None else cartera_v1.drop_duplicates("agency_code").set_index("agency_code")
    val = lambda s, k: _limpio(s[k]) if s is not None else None   # noqa: E731
    out = {}
    for pid in sorted(partner_ids):
        c = cart.loc[pid] if pid in cart.index else None
        g = gg.loc[pid] if gg is not None and pid in gg.index else None
        c1 = v1.loc[pid] if v1 is not None and pid in v1.index else None
        ciudad = _limpio(g["city"]) if g is not None else None
        nombre = val(c, "ag_name") or val(g, "name") or ("Sin agencia (partner_id nulo)" if pid == SIN_AGENCIA else pid)
        out[pid] = {
            "nombre": nombre, "grupo": val(c, "group_name"), "pais_agencia": val(c, "country") or val(g, "country"),
            "region": val(c, "region"), "kam": val(c, "kam"), "director": val(c, "director"), "conector": _limpio(con.get(pid)),
            "grupo_codigo": (val(c1, "agency_group_code") if c1 is not None else None) or pid,
            "grupo_nombre": (val(c1, "agency_group_name") if c1 is not None else None) or nombre,
            "tier": val(c1, "tier_segment"), "franchise": val(c1, "franchise"),
            "provincia": val(g, "state"), "ciudad": None if ciudad is None or _norm_txt(ciudad) in _PAISES_CIUDAD else ciudad,
        }
    return out


def _con_partner(df):
    df = df.copy()
    df["partner_id"] = df["partner_id"].map(_limpio).fillna(SIN_AGENCIA)
    return df


def _indices(df, dims, dic):
    d = df.copy()
    for c in dims:
        d[c] = d[c].astype(str).map({v: i for i, v in enumerate(dic[c])}).astype("int64")
    return d


def armar_daily(r, f, meta):
    """daily.json: actuals diarios CY / LY por país × producto × proveedor × destino (GD y RI) + metas del año fiscal por país × producto."""
    claves = ["fecha", "pais", "producto"]
    actuals = {v: {p: _tabla(_num_df(r[f"actuals_{v}_{p}"]), [*claves, "proveedor", "destino_reg"]) for p in PERIODOS} for v in VISTAS}
    fy1, fy2 = pd_ts(f["fy_desde"]), pd_ts(f["fy_hasta"])
    metas = {}
    for g in GOAL_TABLES:
        metas[g] = {}
        for v in VISTAS:
            d = _num_df(r[f"meta_{g}_{v}"])
            d["fecha"] = _parse_fecha_meta(d["fecha"])
            d = d[(d["fecha"] >= fy1) & (d["fecha"] <= fy2)].copy()
            d["fecha"] = d["fecha"].dt.strftime("%Y-%m-%d")
            metas[g][v] = _tabla(d, claves)
    return {"meta": meta, "actuals": actuals, "metas": metas}


def pd_ts(d):
    import pandas as pd
    return pd.Timestamp(d)


def _agdia(r, v, p):
    return _con_partner(_num_df(r[f"agdia_{v}_{p}"]))


def armar_venta_mtd(r, f, meta, cartera, geo, conectores, cartera_v1):
    """venta_mtd.json (sin `oc`): MTD CY / LY por país × agencia × producto × proveedor × destino. Sale de las mismas filas diarias por
    agencia que daily_agencia.json (el LY se corta en el mismo día): las métricas son sumas, así que da lo mismo que una query MTD."""
    import pandas as pd
    partes = []
    for v in VISTAS:
        for p in PERIODOS:
            d = _agdia(r, v, p)
            if p == "ly":
                d = d[d["fecha"].astype(str).str[:10] <= str(f["ly_mtd_hasta"])]
            d.insert(0, "periodo", p)
            d.insert(0, "vista", v)
            partes.append(d)
    df = pd.concat(partes, ignore_index=True)
    ventas = _tabla(df, ["vista", "periodo", "pais", "partner_id", "producto", "proveedor", "destino_reg"])
    return {"meta": meta, "agencias": _maestro_total(set(df["partner_id"]), cartera, geo, conectores, cartera_v1), "ventas": ventas, "oc": None}, df


def armar_daily_agencia(r, f, meta, cartera, geo):
    claves = ["fecha", "pais", "producto", "partner_id", "proveedor", "destino_reg"]
    actuals, pids = {}, set()
    for v in VISTAS:
        actuals[v] = {}
        for p in PERIODOS:
            d = _agdia(r, v, p)
            pids |= set(d["partner_id"])
            actuals[v][p] = _tabla(d, claves)
    maestro = maestro_agencias(pids, cartera, geo)
    return {"meta": meta, "agencias": {pid: a["nombre"] for pid, a in maestro.items()}, "actuals": actuals}


def _fold_prov(df, keep):
    df["proveedor"] = df["proveedor"].where(df["proveedor"].isin(keep), OTROS_PROV)
    return df


def _top_proveedores(dfs, k=TOP_PROVEEDORES):
    g = pd_concat([d[["proveedor", "gross_bookings"]] for d in dfs]).groupby("proveedor").gross_bookings.sum()
    return set(g.sort_values(ascending=False, kind="stable").index[:k])


def pd_concat(dfs):
    import pandas as pd
    return pd.concat(dfs, ignore_index=True)


def _mapa_agencias(cartera, keep):
    """Función serie → serie: partner_id propio si está en `keep` (o es SIN_ID); si no, 'OTRAS|<kam de la cartera>' ('SIN KAM' si no hay)."""
    tail = {c: OTRAS + (_limpio(k) or "SIN KAM") for c, k in zip(cartera["agency_code"], cartera["kam"])}
    keep = set(keep) | {SIN_AGENCIA}

    def f(serie):
        return serie.where(serie.isin(keep), serie.map(tail).fillna(OTRAS + "SIN KAM"))
    return f


def _fetch_reducido(ds, sql, label, reducir, chunk=150_000, retries=4):
    """Como fetch() del Daily pero leyendo por tandas y reduciendo cada una (suma por dimensiones ya compactadas) antes de seguir: la query
    mensual trae ~700 mil filas por vista (~270 MB en pandas) y el contenedor de Ownia tiene 1 GB."""
    import pandas as pd
    print(f"  > {label} ...")
    t0, n = time.monotonic(), 0
    for intento in range(1, retries + 1):
        try:
            con = ds["conectar"]()
            try:
                partes, n = [], 0
                for c in pd.read_sql(sql, con, chunksize=chunk):
                    n += len(c)
                    partes.append(reducir(c))
            finally:
                con.close()
            break
        except Exception as e:   # noqa: BLE001
            if intento >= retries:
                raise
            espera = 30 if "QUEUE_FULL" in str(e) else 5
            print(f"  WARN {label} intento {intento} falló ({str(e)[:150]}); reintentando en {espera}s...")
            time.sleep(espera)
    out = pd.concat(partes, ignore_index=True) if partes else pd.DataFrame()   # sin filas: DataFrame vacío sin columnas
    print(f"  OK {label}: {n:,} filas -> {len(out):,} reducidas en {time.monotonic() - t0:.0f}s")
    return out


def _agencias_sinteticas(ids, cartera):
    """Maestro de las agencias 'OTRAS|<kam>': nombre, KAM y director del KAM (el resto de los campos vacío)."""
    dire = {}
    for k, d in zip(cartera["kam"], cartera["director"]):
        k, d = _limpio(k) or "SIN KAM", _limpio(d)
        if d and k not in dire:
            dire[k] = d
    out = {}
    for i in sorted(ids):
        kam = i[len(OTRAS):]
        out[i] = {"nombre": f"Otras agencias · {kam}", "grupo": "Otras agencias", "pais_agencia": None, "region": None,
                  "kam": None if kam == "SIN KAM" else kam, "director": dire.get(kam), "conector": None,
                  "grupo_codigo": i, "grupo_nombre": "Otras agencias", "tier": None, "franchise": None, "provincia": None, "ciudad": None}
    return out


def _maestro_total(ids, cartera, geo, conectores, cartera_v1):
    """Maestro de agencias reales + sintéticas 'OTRAS|<kam>'."""
    out = maestro_agencias({i for i in ids if not i.startswith(OTRAS)}, cartera, geo, conectores, cartera_v1)
    out.update(_agencias_sinteticas({i for i in ids if i.startswith(OTRAS)}, cartera))
    return out


def armar_mensual(mens, meta, cartera, geo, conectores, cartera_v1):
    """venta_mensual.json: por mes × país × agencia × producto × proveedor × destino (GD y RI); dimensiones como índices a `dic`.
    mens = {vista: DataFrame ya reducido} (ver compactación arriba)."""
    import pandas as pd
    dims = ["pais", "partner_id", "producto", "proveedor", "destino_reg"]
    todo = pd.concat(mens.values(), ignore_index=True)
    dic = {c: sorted(todo[c].astype(str).unique().tolist()) for c in dims}
    ventas = {v: _tabla(_indices(d, dims, dic), ["mes", *dims]) for v, d in mens.items()}
    return {"meta": meta, "dic": dic, "agencias": _maestro_total(dic["partner_id"], cartera, geo, conectores, cartera_v1), "ventas": ventas}


# ajustes.json: switches Organic (tipos de cambio de Drive) y COI Brasil (COI + efecto financiero), mismo formato que ajustes.py del API
_MES_FX = {"abr": 4, "may": 5, "jun": 6, "jul": 7, "ago": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dic": 12, "ene": 1, "feb": 2, "mar": 3}


def parse_fx(df):
    """tc_plana_flat.xlsx (escenario, ano, mes, pais, dato) → {actuals|budget|forecast: {'pais§YYYY-MM': tc}} (año fiscal abr-mar; 'euro' afuera)."""
    cols = {_norm_txt(c): c for c in df.columns}
    for h in ("escenario", "ano", "mes", "pais", "dato"):
        if h not in cols:
            raise ValueError(f'falta la columna "{h}" en el archivo de tipos de cambio')
    fx = {"actuals": {}, "budget": {}, "forecast": {}}
    for esc, ano, mes, pais, dato in zip(df[cols["escenario"]], df[cols["ano"]], df[cols["mes"]], df[cols["pais"]], df[cols["dato"]]):
        esc, mm, pai = _norm_txt(esc), _MES_FX.get(_norm_txt(mes)), _norm_txt(pais)
        if esc not in fx:
            continue
        try:
            fy, tc = int(float(ano)), float(dato)
        except (TypeError, ValueError):
            continue
        if not mm or not fy or not tc > 0 or not pai or pai == "euro":
            continue
        fx[esc][f"{pai}§{fy - 1 if mm >= 4 else fy}-{mm:02d}"] = tc
    for k, v in fx.items():
        if not v:
            raise ValueError(f'no hay tipos de cambio de "{k}"')
    return fx


def leer_fx(ds):
    """Baja tc_plana_flat.xlsx de Drive con el servicio del Daily. None (con aviso) si no se puede: ajustes sale sin Organic."""
    try:
        import io
        import pandas as pd
        from googleapiclient.http import MediaIoBaseDownload
        svc = ds["_get_drive_service"]()
        buf = io.BytesIO()
        dl = MediaIoBaseDownload(buf, svc.files().get_media(fileId=FX_FILE_ID))
        listo = False
        while not listo:
            _, listo = dl.next_chunk()
        return parse_fx(pd.read_excel(io.BytesIO(buf.getvalue())))
    except Exception as e:   # noqa: BLE001
        print(f"  WARN HTML venta: no se pudo leer el archivo de tipos de cambio ({str(e)[:150]}); ajustes sin Organic")
        return None


def _coi_tabla(d, claves):
    g = d.groupby(claves, as_index=False, sort=True, dropna=False)["coi_br"].sum()
    g["coi_br"] = g["coi_br"].round().astype("int64")
    g = g[g["coi_br"] != 0]
    return {"cols": [*claves, "coi"], "rows": g.values.tolist()}


def _solo_coi(df, fecha_col):
    d = df.rename(columns={"producto_original": "producto"}).copy()
    d["coi_br"] = pd_numeric(d["coi_br"])
    d = _con_partner(d[(d["pais"] == "Brasil") & (d["coi_br"] != 0)])
    d[fecha_col] = d[fecha_col].astype(str).str[:10]
    return d


def armar_ajustes(r, mens, f, meta, fx):
    """{meta, fx, coi: {dia: {dic, actuals}, mes: {dic, ventas}}, coi_metas}. COI diario: dentro del mes en curso y del mismo mes LY, con
    agencia (agdia_*); el resto del año (coi_*, sin agencia) con partner_id '*': sumado da lo mismo que el API, y con un filtro de agencia solo
    cuentan las filas del mes (el gráfico diario con agencias filtradas solo muestra ese mes). COI mensual: de las filas de venta_mensual."""
    import pandas as pd
    dims = ["producto", "partner_id", "proveedor", "destino_reg"]
    desde = {"cy": str(f["mtd_desde"]), "ly": str(f["ly_mtd_desde"])}

    def con_dic(partes):
        todo = pd.concat(partes.values(), ignore_index=True) if partes else pd.DataFrame(columns=dims)
        dic = {c: sorted(todo[c].astype(str).unique().tolist()) for c in dims}
        return {k: _indices(d, dims, dic) for k, d in partes.items()}, dic

    partes = {}
    for v in VISTAS:
        for p in PERIODOS:
            en_mes = _solo_coi(r[f"agdia_{v}_{p}"], "fecha")
            resto = r[f"coi_{v}_{p}"].copy()
            resto["partner_id"] = TODAS
            resto = _solo_coi(resto, "fecha")
            resto = resto[resto["fecha"] < desde[p]]
            partes[(v, p)] = pd.concat([en_mes, resto], ignore_index=True)
    dia, dic_d = con_dic(partes)
    mes, dic_m = con_dic({v: _solo_coi(mens[v], "mes") for v in VISTAS})
    coi = {"dia": {"dic": dic_d, "actuals": {v: {p: _coi_tabla(dia[(v, p)], ["fecha", *dims]) for p in PERIODOS} for v in VISTAS}},
           "mes": {"dic": dic_m, "ventas": {v: _coi_tabla(mes[v], ["mes", *dims]) for v in VISTAS}}}
    coi_metas, hay = {}, False
    fy1, fy2 = pd_ts(f["fy_desde"]), pd_ts(f["fy_hasta"])
    for g in GOAL_TABLES:
        coi_metas[g] = {}
        for v in VISTAS:
            df = r.get(f"coig_{g}_{v}")
            if df is None or df.empty or "coi_br" not in df.columns:
                coi_metas[g][v] = {"cols": ["fecha", "producto", "coi"], "rows": []}
                continue
            d = df.copy()
            d["coi_br"] = pd_numeric(d["coi_br"])
            d["fecha"] = _parse_fecha_meta(d["fecha"])
            d = d[(d["fecha"] >= fy1) & (d["fecha"] <= fy2)].copy()
            d["fecha"] = d["fecha"].dt.strftime("%Y-%m-%d")
            t = _coi_tabla(d, ["fecha", "producto"])
            coi_metas[g][v] = t
            hay = hay or bool(t["rows"])
    return {"meta": meta, "fx": fx, "coi": coi, "coi_metas": coi_metas if hay else None}


# ── Queries y cuadre de la venta ─────────────────────────────────────────────────

def queries_venta(ds, f, con_viaje=False):
    """Queries por grupo. actuals_* (daily.json: 1/1 → corte y 1/1 LY → fin del mes LY), agdia_* (venta_mtd.json y daily_agencia.json: solo el mes
    en curso y el mismo mes LY, con COI Brasil), coi_* (COI Brasil por día de todo el año, sin agencia), mensual_* (historia por agencia, con COI),
    rank (GB por agencia para elegir las TOP_AGENCIAS_MENSUAL), meta_* / coig_* (metas). con_viaje: suma la columna `viaje` (DIM_VIAJE) a las
    actuals_* / agdia_* / coi_* / mensual_* (solo para los Parquet)."""
    dia = {"cy": (f["cy_desde"], f["corte"]), "ly": (f["ly_desde"], f["ly_hasta"])}
    mes = {"cy": (f["mtd_desde"], f["corte"]), "ly": (f["ly_mtd_desde"], f["ly_hasta"])}
    piso = str(date(f["hist_desde"].year - 2, 1, 1))
    dv = {**DIM_VENTA, **DIM_VIAJE} if con_viaje else DIM_VENTA
    q = {}
    for v in VISTAS:
        for p in PERIODOS:
            q[f"actuals_{v}_{p}"] = build_venta_query(ds, v, *dia[p], dims=dv)
            q[f"agdia_{v}_{p}"] = build_venta_query(ds, v, *mes[p], dims={**DIM_PARTNER, **dv}, con_coi=True)
            q[f"coi_{v}_{p}"] = build_venta_query(ds, v, *dia[p], dims=dv, con_coi=True, solo_brasil=True)
        q[f"mensual_{v}"] = build_venta_query(ds, v, f["hist_desde"], f["hist_hasta"], dims={**DIM_PARTNER, **dv}, por_mes=True,
                                              piso=piso, con_coi=True)
    q["rank"] = (f"SELECT COALESCE(NULLIF(TRIM(fh.partner_id), ''), '{SIN_AGENCIA}') AS partner_id, SUM(fh.gestion_gb) AS gb "
                 f"FROM data.analytics.bi_sales_fact_sales_recognition fh {_where_venta(ds, 'gd', f['ly_desde'], f['corte'])} GROUP BY 1")
    for g in GOAL_TABLES:
        for v in VISTAS:
            q[f"meta_{g}_{v}"] = build_goal_query(g, v)
            q[f"coig_{g}_{v}"] = build_goal_coi_query(g, v)
    return q


def _suma(t, filtro=None):
    c = {n: i for i, n in enumerate(t["cols"])}
    tot = [0, 0, 0, 0]
    for r in t["rows"]:
        if filtro is None or filtro(r, c):
            for i, m in enumerate(("orders", "gb", "nr", "fvm")):
                tot[i] += r[c[m]]
    return tot


def _dif(a, b):
    return max((abs(x - y) / max(abs(x), abs(y), 1) for x, y in zip(a, b)), default=0)


def _por_mes_tabla(t, fecha_hasta=None):
    """{mes: [orders, gb, nr, fvm]} de una tabla con columna `fecha` (YYYY-MM-DD, se corta en fecha_hasta) o `mes`."""
    c = {n: i for i, n in enumerate(t["cols"])}
    out = {}
    for r in t["rows"]:
        if "fecha" in c:
            fe = str(r[c["fecha"]])[:10]
            if fecha_hasta and fe > fecha_hasta:
                continue
            mes = fe[:7]
        else:
            mes = r[c["mes"]]
        acc = out.setdefault(mes, [0, 0, 0, 0])
        for i, k in enumerate(("orders", "gb", "nr", "fvm")):
            acc[i] += r[c[k]]
    return out


def controles_venta(daily, mtd_df, mensual, f):
    """Cuadre entre las partes de la venta (si algo no cierra no se publica): (1) daily.json = filas por agencia del mes en curso y del
    mismo mes LY, en el mismo rango; (2) venta_mensual GD = daily.json en los meses completos que tienen los dos (RI solo se informa)."""
    errs, info = [], []
    for v in VISTAS:
        for p, desde, hasta in (("cy", str(f["mtd_desde"]), str(f["corte"])), ("ly", str(f["ly_mtd_desde"]), str(f["ly_mtd_hasta"]))):
            t = daily["actuals"][v][p]
            c = {n: i for i, n in enumerate(t["cols"])}
            d = _suma(t, lambda r, cc: desde <= str(r[cc["fecha"]])[:10] <= hasta)
            a = mtd_df[(mtd_df.vista == v) & (mtd_df.periodo == p)]
            m = [round(float(a.orders.sum())), round(float(a.gross_bookings.sum())), round(float(a.net_revenue.sum())), round(float(a.fvm.sum()))]
            dif = _dif(d, m)
            info.append(f"  MTD {v.upper()} {p.upper()}: daily.json vs filas por agencia, GB {d[1]:,} vs {m[1]:,} (dif {dif * 100:.3f}%)")
            if dif > TOL_CUADRE:
                errs.append(f"MTD {v.upper()} {p.upper()}: daily.json y las filas por agencia difieren {dif * 100:.2f}% (orders/GB/NR/FVM {d} vs {m})")
    for v in VISTAS:
        men = _por_mes_tabla(mensual["ventas"][v])
        malos, ok = [], 0
        for p, fin in (("cy", str(f["corte"])), ("ly", str(f["ly_hasta"]))):
            for mes, tot in sorted(_por_mes_tabla(daily["actuals"][v][p], fin).items()):
                if mes in men:
                    ok += 1
                    dif = _dif(tot, men[mes])
                    if dif > TOL_CUADRE:
                        malos.append(f"{mes} {dif * 100:.2f}%")
        if malos and v == "gd":
            errs.append(f"venta_mensual GD vs daily.json: difieren {', '.join(malos)}")
        info.append(f"  venta_mensual {v.upper()} vs daily.json: " + (f"DIFIEREN {', '.join(malos)}" if malos else f"cuadra ({ok} meses)"))
    return errs, info


def _sin_viaje(df):
    """Suma la dimensión `viaje` (filas de las queries con DIM_VIAJE) → mismo DataFrame que la query sin viaje (camino JSON)."""
    met = [c for c in (*METRICAS, "coi_br") if c in df.columns]
    keys = [c for c in df.columns if c not in met and c != "viaje"]
    return df.groupby(keys, as_index=False, sort=False, dropna=False)[met].sum()


def armar_venta(fetch, ds, corte, pq=None):
    """Corre las queries y arma el payload de html_venta.json. Lanza AssertionError / Exception si algo falla o no cuadra (el que llama no
    publica y sigue). Devuelve (payload, líneas de resumen). Las tablas se reducen a medida que llegan (memoria del contenedor de Ownia).
    pq: dict (opcional) → las queries traen además `viaje`; los JSON se arman con viaje sumado (mismas columnas / números) y `pq` se llena
    con las tablas Parquet hv_* (ver la sección "Parquet" al final)."""
    import pandas as pd
    con_viaje = pq is not None
    f = venta_fechas(corte)
    q = queries_venta(ds, f, con_viaje=con_viaje)
    r, rv = {}, {}   # rv: las mismas tablas con `viaje` (solo con pq)

    def traer(k, convertir=True):
        df = fetch(q[k], f"HTML venta {k}")
        if df is None:
            raise RuntimeError(f"HTML venta: {k} no devolvió datos")
        if convertir:
            df = _num_df(df)
            if "coi_br" in df.columns:
                df["coi_br"] = pd_numeric(df["coi_br"])
            if "partner_id" in df.columns:
                df = _con_partner(df)
            if con_viaje and "viaje" in df.columns:
                rv[k] = df
                df = _sin_viaje(df)
        return df

    cartera = fetch(_Q_CARTERA, "HTML venta cartera")
    if cartera is None or not len(cartera):
        raise RuntimeError("HTML venta: cartera vacía")
    extras = {}
    for k, qq in (("geo", _Q_GEO), ("conectores", _Q_CONECTOR), ("cartera_v1", _Q_CARTERA_V1)):
        try:
            extras[k] = fetch(qq, f"HTML venta {k}")
        except Exception as e:   # noqa: BLE001
            print(f"  WARN HTML venta: sin {k} ({str(e)[:150]}); esos campos de la agencia quedan vacíos")
            extras[k] = None
    for v in VISTAS:
        for p in PERIODOS:
            r[f"actuals_{v}_{p}"] = traer(f"actuals_{v}_{p}")
    n_prov = len(set().union(*[set(r[f"actuals_{v}_{p}"]["proveedor"]) for v in VISTAS for p in PERIODOS]))
    keep_prov = _top_proveedores([r[f"actuals_{v}_{p}"] for v in VISTAS for p in PERIODOS])
    for v in VISTAS:
        for p in PERIODOS:
            _fold_prov(r[f"actuals_{v}_{p}"], keep_prov)
            r[f"agdia_{v}_{p}"] = _fold_prov(traer(f"agdia_{v}_{p}"), keep_prov)
            r[f"coi_{v}_{p}"] = _fold_prov(traer(f"coi_{v}_{p}"), keep_prov)
    for d in rv.values():
        _fold_prov(d, keep_prov)
    rank = traer("rank", convertir=False)
    rank["gb"] = pd_numeric(rank["gb"])
    rank = rank.sort_values("gb", ascending=False, kind="stable")
    keep_ag = set(rank["partner_id"].head(TOP_AGENCIAS_MENSUAL))
    cobertura = float(rank["gb"].head(TOP_AGENCIAS_MENSUAL).sum() / max(rank["gb"].sum(), 1))
    mapa = _mapa_agencias(cartera, keep_ag)
    mapa_mtd = _mapa_agencias(cartera, set(rank["partner_id"].head(TOP_AGENCIAS_MTD)))
    claves = ["mes", "pais", "producto", "partner_id", "proveedor", "destino_reg"]
    claves_r = [*claves, "viaje"] if con_viaje else claves

    def reducir(c):
        c = _con_partner(_num_df(c))
        c["coi_br"] = pd_numeric(c["coi_br"])
        _fold_prov(c, keep_prov)
        c["partner_id"] = mapa(c["partner_id"])
        return c.groupby(claves_r, as_index=False, dropna=False)[[*METRICAS, "coi_br"]].sum()
    mens, mens_v = {}, {}
    for v in VISTAS:
        m = _fetch_reducido(ds, q[f"mensual_{v}"], f"HTML venta mensual_{v}", reducir)
        if con_viaje:
            m = mens_v[v] = m.groupby(claves_r, as_index=False, dropna=False)[[*METRICAS, "coi_br"]].sum()
        mens[v] = m.groupby(claves, as_index=False, dropna=False)[[*METRICAS, "coi_br"]].sum()
    for k in q:
        if k.startswith(("meta_", "coig_")):
            try:
                r[k] = traer(k, convertir=False)
            except Exception as e:   # noqa: BLE001
                if not k.startswith("coig_"):   # el COI de las metas es opcional
                    raise
                print(f"  WARN HTML venta: {k} falló ({str(e)[:150]}); ajustes sin ese COI de metas")
                r[k] = pd.DataFrame(columns=["fecha", "producto", "coi_br"])

    gen = datetime.now(timezone(timedelta(hours=-3))).isoformat(timespec="seconds")
    c = str(corte)
    top = {"proveedores_top": TOP_PROVEEDORES, "proveedor_resto": OTROS_PROV}
    meta_mtd = {"generated_at": gen, "corte": c, "mtd_desde": str(f["mtd_desde"]), "ly_desde": str(f["ly_mtd_desde"]), "ly_hasta": str(f["ly_mtd_hasta"]), **top,
                "agencias_top": TOP_AGENCIAS_MTD, "agencias_resto": OTRAS + "<kam>"}
    meta_daily = {"generated_at": gen, "corte": c, "cy_desde": str(f["cy_desde"]), "ly_desde": str(f["ly_desde"]), "ly_hasta": str(f["ly_hasta"]),
                  "fy_desde": str(f["fy_desde"]), "fy_hasta": str(f["fy_hasta"]), **top}
    meta_ag = {"generated_at": gen, "corte": c, "cy_desde": str(f["mtd_desde"]), "ly_desde": str(f["ly_mtd_desde"]), "ly_hasta": str(f["ly_hasta"]), **top}
    meta_mes = {"generated_at": gen, "corte": c, "desde": str(f["hist_desde"])[:7], "hasta": str(f["hist_hasta"])[:7],
                "particion_desde": str(date(f["hist_desde"].year - 2, 1, 1)), **top,
                "agencias_top": TOP_AGENCIAS_MENSUAL, "agencias_resto": OTRAS + "<kam>", "cobertura_gb_agencias_top": round(cobertura, 3)}
    daily = armar_daily(r, f, meta_daily)
    r_mtd = {k: v.assign(partner_id=mapa_mtd(v["partner_id"])) for k, v in r.items() if k.startswith("agdia_")}
    mtd, mtd_df = armar_venta_mtd(r_mtd, f, meta_mtd, cartera, extras["geo"], extras["conectores"], extras["cartera_v1"])
    mensual = armar_mensual(mens, meta_mes, cartera, extras["geo"], extras["conectores"], extras["cartera_v1"])
    daily_ag = armar_daily_agencia(r, f, meta_ag, cartera, extras["geo"])
    errs, info = controles_venta(daily, mtd_df, mensual, f)
    if errs:
        raise AssertionError("html_venta.json no cuadra, no se publica:\n  " + "\n  ".join(errs))
    ajustes = None
    try:
        ajustes = armar_ajustes(r, mens, f, {"generated_at": gen, "corte": c}, leer_fx(ds))
    except Exception as e:   # noqa: BLE001
        print(f"  WARN HTML venta: no se pudo armar ajustes ({str(e)[:150]}); se publica sin switches Organic / COI Brasil")
    payload = {
        "canal": "HTML (parent_channel = 'Agencias afiliadas'; metas lob_canal B2B-MIN)",
        "nota": "Generado por Daily_Dashboard/html_world_sync.py. Cada clave tiene el formato de su JSON del API (Dashboard_Managerial_B2B/b2b-api/data/CONTRACT.md): "
                "daily, venta_mtd (oc lo completa el server de Ownia con el P&L contable), venta_mensual, daily_agencia, ajustes. País = nombres del Daily. "
                f"Compactado por tamaño (totales exactos): proveedor = top {TOP_PROVEEDORES} + '{OTROS_PROV}'; venta_mensual y el COI mensual traen las "
                f"{TOP_AGENCIAS_MENSUAL} agencias con más GB (cubren {cobertura * 100:.0f}% del GB) y el resto sumado en 'OTRAS|<kam>' (agencia sintética por KAM); "
                f"venta_mtd igual con las {TOP_AGENCIAS_MTD} primeras; daily_agencia con todas las agencias.",
        "daily": daily, "venta_mtd": mtd, "venta_mensual": mensual, "daily_agencia": daily_ag, "ajustes": ajustes,
    }
    resumen = list(info)
    tam = {k: len(json.dumps(v, ensure_ascii=False, separators=(",", ":"))) / 1e6 for k, v in payload.items() if isinstance(v, dict)}
    resumen.append("  MB por clave: " + " · ".join(f"{k} {v:.1f}" for k, v in tam.items()))
    if ajustes:
        sz = lambda o: len(json.dumps(o, separators=(",", ":"))) / 1e6   # noqa: E731
        resumen.append(f"  ajustes MB: coi diario {sz(ajustes['coi']['dia']):.1f} · coi mensual {sz(ajustes['coi']['mes']):.1f} · metas {sz(ajustes['coi_metas']):.1f} · fx {sz(ajustes['fx']):.1f}")
    resumen.append(f"  top {TOP_AGENCIAS_MENSUAL} agencias = {cobertura * 100:.1f}% del GB GD ({len(rank):,} agencias con venta); proveedores: top {TOP_PROVEEDORES} de {n_prov} valores")
    if sum(tam.values()) > VENTA_MAX_MB:
        payload["daily_agencia"] = None
        payload["omitido"] = {"daily_agencia": f"omitido por tamaño (el total pasaba de {VENTA_MAX_MB} MB): el gráfico diario y el D-1 no responden al filtro de agencias"}
        resumen.append(f"  WARN: html_venta.json pasa de {VENTA_MAX_MB} MB con daily_agencia ({sum(tam.values()):.1f}) — se omite (-{tam['daily_agencia']:.1f} MB)")
        if sum(tam.values()) - tam["daily_agencia"] > VENTA_HARD_MB:
            raise AssertionError(f"html_venta.json pasa de {VENTA_HARD_MB} MB aun sin daily_agencia: no se publica")
    if con_viaje:
        metas_json = {"daily": meta_daily, "venta_mtd": meta_mtd, "venta_mensual": meta_mes, "daily_agencia": meta_ag,
                      "ajustes": ajustes["meta"] if ajustes else None,
                      "_payload": {k: payload[k] for k in ("canal", "nota", "omitido") if k in payload}}
        pq.update(tablas_venta_parquet(rv, mens_v, r, f, mapa_mtd, cartera, extras, ajustes, metas_json))
    return payload, resumen


def validar_venta(p):
    """Forma de html_venta.json (AssertionError si algo no cierra)."""
    met = ["orders", "gb", "nr", "fvm"]
    d = p["daily"]
    for v in VISTAS:
        for per in PERIODOS:
            assert d["actuals"][v][per]["cols"] == ["fecha", "pais", "producto", "proveedor", "destino_reg", *met], "daily.actuals cols"
            assert d["actuals"][v][per]["rows"], f"daily.actuals {v}.{per} vacío"
    assert d["actuals"]["gd"]["cy"]["rows"] and d["metas"]["budget"]["gd"]["cols"] == ["fecha", "pais", "producto", *met], "daily.metas cols"
    m = p["venta_mtd"]
    assert m["ventas"]["cols"] == ["vista", "periodo", "pais", "partner_id", "producto", "proveedor", "destino_reg", *met] and m["ventas"]["rows"], "venta_mtd.ventas"
    assert {r[3] for r in m["ventas"]["rows"]} <= set(m["agencias"]), "venta_mtd: partner_id sin agencia"
    me = p["venta_mensual"]
    assert me["ventas"]["gd"]["cols"] == ["mes", "pais", "partner_id", "producto", "proveedor", "destino_reg", *met] and me["ventas"]["gd"]["rows"], "venta_mensual cols"
    assert all(0 <= r[i] < len(me["dic"][k]) for r in me["ventas"]["gd"]["rows"] for i, k in enumerate(["pais", "partner_id", "producto", "proveedor", "destino_reg"], 1)), "venta_mensual: índice fuera de dic"
    da = p.get("daily_agencia")
    if da:
        assert da["actuals"]["gd"]["cy"]["cols"] == ["fecha", "pais", "producto", "partner_id", "proveedor", "destino_reg", *met], "daily_agencia cols"


def _resumen_venta(p, lineas):
    print("  Venta HTML (html_venta.json):")
    print("\n".join(lineas))
    m = p["venta_mtd"]["ventas"]
    c = {n: i for i, n in enumerate(m["cols"])}
    for v in VISTAS:
        for per in PERIODOS:
            t = [sum(r[c[k]] for r in m["rows"] if r[0] == v and r[1] == per) for k in ("orders", "gb", "nr", "fvm")]
            print(f"  MTD {v.upper()} {per.upper()}: orders {t[0]:,} | GB {t[1]:,} | NR {t[2]:,} | FVM {t[3]:,}")
    print(f"  agencias MTD: {len(p['venta_mtd']['agencias']):,} | agencias en la historia: {len(p['venta_mensual']['agencias']):,} | "
          f"filas: daily {sum(len(t['rows']) for vs in p['daily']['actuals'].values() for t in vs.values()):,} · "
          f"mensual {sum(len(t['rows']) for t in p['venta_mensual']['ventas'].values()):,} · "
          f"daily_agencia {sum(len(t['rows']) for vs in (p['daily_agencia'] or {'actuals': {}})['actuals'].values() for t in vs.values()):,}")
    a = p.get("ajustes")
    print(f"  ajustes: {'sí (Organic: ' + ('sí' if a and a['fx'] else 'NO') + ' · COI metas: ' + ('sí' if a and a['coi_metas'] else 'NO') + ')' if a else 'NO'}")
    for g, vs in p["daily"]["metas"].items():
        print(f"  meta {g}: " + ", ".join(f"{v} {len(t['rows'])} filas" for v, t in vs.items()))


# ── Producto (html_producto.json, 2026-12-17) ───────────────────────────────────
# Los rankings de la pestaña "Producto" del tablero de API (Dashboard_Managerial_B2B/sync/sync_api.py: _jobs_producto, armar_producto,
# generar_producto_meses; contrato en b2b-api/data/CONTRACT.md: producto.json, producto_meses.json, producto_mes_1..4.json) del canal HTML:
# mismas queries / dimensiones, mismas dos vistas (gd, ri) y mismo formato. Se publica en UN archivo, html_producto.json:
#   {"actual": <producto.json>, "meses_idx": <producto_meses.json>, "meses": {"producto_mes_1": <...>, ..., "producto_mes_4": <...>}, "nota": ...}
# actual = mes en curso (MTD) vs el mismo tramo LY; producto_mes_N = el mes cerrado N (1 = el último) completo vs el mismo mes LY completo.
# Etapa 1: sin tarifas.json / hoteles_ytd.json / producto_semanal.json (la fila ya trae `tarifa` y `proveedor`, que las alimentan después).
# Tamaño: HTML tiene ~18 mil agencias y miles de hoteles / ciudades / actividades. Se compactan las dimensiones de texto SIN perder totales
# (cada recorte relabela y suma; los totales por vista y período no cambian). Topes configurables por env (HTML_PRODUCTO_TOP_*):
#   hotel      TOP_HOTEL (400)   el resto -> 'Otros hoteles' (la cadena y la ciudad de la fila se conservan)
#   cadena     TOP_CADENA (80)   + 'Independientes' + las cadenas de los hoteles top; el resto -> 'Otras cadenas'
#   ciudad     TOP_CIUDAD (150)  hoteles; + las ciudades de los hoteles top; el resto -> 'Otras ciudades · <país destino>'
#   agencia    TOP_AG (500)      las de más GB (GD, todo producto); el resto -> 'OTRAS|<kam>' (KAM y conector de la fila se conservan: los filtros
#                                de KAM / director / conector siguen exactos; el de Agencia solo es exacto para las top)
#   proveedor  TOP_PROV (15)     solo Dest. Serv. (~770 en HTML); -> 'Otros proveedores'. Los gateways de hoteles (~30) van enteros
#   actividad  TOP_ACT (100)     Dest. Serv.; -> 'Otras actividades'. La ciudad de Dest. Serv. usa TOP_CIUDAD igual que hoteles
#   aerolínea  TOP_AEROLINEA (40) -> 'Otras' / 'Otras aerolíneas';  ruta TOP_RUTA (150) -> 'Otras rutas';  ciudades de vuelos TOP_CIUDAD_VUELO (100) -> 'Otras ciudades'
# Los tops se eligen con el GB de la vista gd del período más largo (desde el 1/1 del LY más viejo hasta el corte), una sola vez para todos los archivos.
# HTML_PRODUCTO_MESES (4) = cuántos meses cerrados se arman. ~60 queries pesadas (12 por mes) + 4 de ranking: ~25-30 min.
# Control: hoteles y Dest. Serv. de cada archivo = los 'Hotels' / 'Dest. Serv.' del daily.json de la venta HTML (gb, nr, fvm; tolerancia
# 0,1% o US$ 50) en las mismas fechas, si ese daily las trae; Flights solo se informa. Si no cuadra no se publica.
PRODUCTO_FILE_NAME = "html_producto.json"
PRODUCTO_MAX_MB = float(os.getenv("HTML_PRODUCTO_MAX_MB") or 25)         # total publicado; si pasa de esto no se publica (bajar los HTML_PRODUCTO_TOP_*)
TOL_PRODUCTO = 0.001
TOL_PRODUCTO_ABS = 50


def _env_top(nombre, defecto):
    return int(os.getenv(f"HTML_PRODUCTO_{nombre}") or defecto)


MESES_PRODUCTO = _env_top("MESES", 2)
ESCALA_MES = float(os.getenv("HTML_PRODUCTO_MES_ESCALA") or 0.25)   # los meses cerrados usan los tops × esta escala (menos detalle: son los archivos más pesados)
TOPS_PRODUCTO = {"hotel": _env_top("TOP_HOTEL", 400), "cadena": _env_top("TOP_CADENA", 80), "ciudad": _env_top("TOP_CIUDAD", 150),
                 "ag": _env_top("TOP_AG", 500), "ag_vuelos": _env_top("TOP_AG_VUELOS", 100), "prov": _env_top("TOP_PROV", 15), "act": _env_top("TOP_ACT", 100),
                 "aerolinea": _env_top("TOP_AEROLINEA", 40), "ruta": _env_top("TOP_RUTA", 150), "ciudad_vuelo": _env_top("TOP_CIUDAD_VUELO", 30),
                 "entidad": _env_top("TOP_ENTIDAD", 150), "grupo": _env_top("TOP_GRUPO", 40), "ciudad_otros": _env_top("TOP_CIUDAD_OTROS", 80)}
_OTROS_PROD = {"hotel": "Otros hoteles", "cadena": "Otras cadenas", "ciudad": "Otras ciudades · <país destino>", "agencia": OTRAS + "<kam>",
               "proveedor_ds": OTROS_PROV, "actividad": "Otras actividades", "aerolinea": "Otras (aerolínea) / Otras aerolíneas (nombre)",
               "ruta": "Otras rutas", "ciudad_vuelo": "Otras ciudades"}

# Dimensiones de Producto: copia de DIM_HOTEL / DIM_TARIFA_* / DIM_DS / DIM_VUELO de Dashboard_Managerial_B2B/sync/queries.py (sin acceso a ese
# repo desde acá; si cambian allá, cambiarlas acá).
_P_HOTEL = {
    "cadena": "COALESCE(NULLIF(TRIM(p.hotel_chain_name), ''), 'Independientes')",
    "destino_pais": "COALESCE(NULLIF(TRIM(p.destination_country_code), ''), '??')",
    "destino_ciudad": "COALESCE(NULLIF(TRIM(p.destination_city), ''), 'Sin destino')",
    "hotel": "COALESCE(NULLIF(TRIM(p.hotel_name), ''), 'Sin nombre')",
}
_P_TARIFA_HOTEL = {
    "tarifa": """CASE WHEN COALESCE(NULLIF(TRIM(p.effective_rate),''),'')='' THEN 'Sin dato'
         WHEN p.effective_rate LIKE '%opaque%' THEN 'Opaca'
         WHEN p.effective_rate LIKE '%b2b%' THEN 'B2B'
         WHEN p.effective_rate LIKE '%exp-package%' THEN 'Exp-package'
         WHEN p.effective_rate LIKE '%package%' THEN 'Package'
         WHEN p.effective_rate LIKE '%advanced_purchase%' THEN 'Advanced purchase'
         WHEN p.effective_rate LIKE '%standalone%' THEN 'Standalone'
         ELSE 'Otros' END""",
    "proveedor": _GW,
}
_P_TARIFA_VUELO = {"tarifa": "COALESCE(NULLIF(TRIM(p.flight_fare_type), ''), 'Sin dato')"}
_P_VUELO = {
    "aerolinea": "COALESCE(NULLIF(TRIM(fh.main_airline_code), ''), NULLIF(TRIM(p.flight_validatin_carrier), ''), '??')",
    "ruta": "COALESCE(NULLIF(TRIM(fh.route_code), ''), '??')",
    "origen_ciudad": "COALESCE(NULLIF(TRIM(p.origin_city), ''), '??')",
    "destino_ciudad": "COALESCE(NULLIF(TRIM(p.destination_city), ''), '??')",
}
_P_DS = {
    "tipo": "COALESCE(NULLIF(TRIM(fh.buy_type_code), ''), 'Sin dato')",
    "destino_pais": _P_HOTEL["destino_pais"],
    "destino_ciudad": _P_HOTEL["destino_ciudad"],
    "actividad": ("COALESCE(NULLIF(TRIM(fh.ds_service_name), ''), NULLIF(TRIM(p.destination_service_service_name), ''), 'Sin nombre')"),
    "proveedor": _DS_PROV,
}
# Resto de los productos (bloque genérico `otros`): Cars (Autos), Packages General (Carrito), Insurance (Asistencia al viajero) y Vacation Rentals (Alquileres).
# Una sola query por vista y período con entidad / grupo según el producto (explorado en el Datalake, HTML nov-26, ver HTML_WORLD_DATA.md §8):
#   Cars               entidad = empresa (p.provider_description: Avis, Foco, Movida...)           grupo = modelo (p.car_model; sin modelo, el código ACRISS)
#   Insurance          entidad = plan (fh.ds_service_name: "Asistencia Oro")                       grupo = aseguradora (p.provider_description)
#   Vacation Rentals   entidad = propiedad (p.hotel_name)                                          grupo = tipo de propiedad (p.hotel_type)
#   Packages General   entidad = ítem del componente (hotel: p.hotel_name; vuelo: aerolínea; parque / excursión / traslado: ds_service_name; auto: empresa)
#                      grupo = componente (p.product_type: Hoteles, Vuelos, Universal, Disney, Excursiones, Traslados...)
# destino_pais / destino_ciudad = los del producto (p.destination_*). Packages: una venta de varios componentes cuenta sus órdenes en cada grupo (orders no se suma entre grupos).
_PRODS_GEN = ("Cars", "Packages General", "Insurance", "Vacation Rentals")
_W_GEN = "AND fh.buy_type_code IN ('Autos', 'Carrito', 'Asistencia al viajero', 'Alquileres')"
_P_GEN = {
    "destino_pais": _P_HOTEL["destino_pais"],
    "destino_ciudad": _P_HOTEL["destino_ciudad"],
    "entidad": """CASE WHEN fh.buy_type_code = 'Autos' THEN COALESCE(NULLIF(TRIM(p.provider_description), ''), NULLIF(TRIM(p.provider_code), ''), 'Sin dato')
         WHEN fh.buy_type_code = 'Asistencia al viajero' THEN COALESCE(NULLIF(TRIM(fh.ds_service_name), ''), NULLIF(TRIM(p.destination_service_service_name), ''), 'Sin nombre')
         WHEN fh.buy_type_code = 'Alquileres' THEN COALESCE(NULLIF(TRIM(p.hotel_name), ''), 'Sin nombre')
         WHEN p.product_type = 'Hoteles' THEN COALESCE(NULLIF(TRIM(p.hotel_name), ''), 'Sin nombre')
         WHEN p.product_type = 'Vuelos' THEN COALESCE(NULLIF(TRIM(fh.main_airline_code), ''), NULLIF(TRIM(p.flight_validatin_carrier), ''), '??')
         WHEN p.product_type = 'Autos' THEN COALESCE(NULLIF(TRIM(p.provider_description), ''), NULLIF(TRIM(p.provider_code), ''), 'Sin dato')
         ELSE COALESCE(NULLIF(TRIM(fh.ds_service_name), ''), NULLIF(TRIM(p.destination_service_service_name), ''), NULLIF(TRIM(p.provider_description), ''), 'Sin nombre') END""",
    "grupo": """CASE WHEN fh.buy_type_code = 'Autos' THEN COALESCE(NULLIF(TRIM(p.car_model), ''), NULLIF(TRIM(p.car_acriss_code), ''), 'Sin dato')
         WHEN fh.buy_type_code = 'Asistencia al viajero' THEN COALESCE(NULLIF(TRIM(p.provider_description), ''), NULLIF(TRIM(p.provider_code), ''), 'Sin dato')
         WHEN fh.buy_type_code = 'Alquileres' THEN COALESCE(NULLIF(TRIM(p.hotel_type), ''), 'Sin dato')
         ELSE COALESCE(NULLIF(TRIM(p.product_type), ''), 'Sin dato') END""",
}
_OTROS_ENT = {"Cars": "Otras empresas", "Insurance": "Otros planes", "Vacation Rentals": "Otras propiedades", "Packages General": "Otros ítems"}
_OTROS_GRUPO = {"Cars": "Otros modelos", "Insurance": "Otras aseguradoras", "Vacation Rentals": "Otros tipos", "Packages General": "Otros componentes"}
_W_HOTEL = "AND fh.buy_type_code = 'Hoteles'"
_W_VUELO = "AND fh.buy_type_code = 'Vuelos'"
_W_DS = f"AND fh.buy_type_code IN {_DS_BUY_TYPES}"
_DIMS_P = {
    "hoteles": ["pais", "cadena", "destino_pais", "destino_ciudad", "hotel", "kam", "conector", "tarifa", "proveedor", "agencia"],
    "vuelos": ["pais", "aerolinea", "aerolinea_nombre", "ruta", "origen_ciudad", "destino_ciudad", "kam", "conector", "tarifa", "agencia"],
    "ds": ["pais", "tipo", "destino_pais", "destino_ciudad", "actividad", "kam", "conector", "proveedor", "agencia"],
    "otros": ["pais", "producto", "destino_pais", "destino_ciudad", "entidad", "grupo", "agencia", "kam", "conector"],
}


def meses_producto(corte, n=None):
    """[{mes 'YYYY-MM', desde, hasta, ly_desde, ly_hasta}] de los meses cerrados, del más reciente al más viejo (igual que el API)."""
    import calendar
    out, ini = [], corte.replace(day=1)
    for _ in range(n or MESES_PRODUCTO):
        hasta = ini - timedelta(days=1)
        desde = hasta.replace(day=1)
        ly1 = date(desde.year - 1, desde.month, 1)
        out.append({"mes": str(desde)[:7], "desde": desde, "hasta": hasta, "ly_desde": ly1,
                    "ly_hasta": date(ly1.year, ly1.month, calendar.monthrange(ly1.year, ly1.month)[1])})
        ini = desde
    return out


def _jobs_producto(ds, v, p, d1, d2):
    """Las 3 queries de producto.json (hoteles / vuelos / ds) de una vista y un período (sumadas en d1..d2), del canal HTML."""
    ag = DIM_PARTNER
    return {
        f"hoteles_{v}_{p}": build_venta_query(ds, v, d1, d2, dims={**_P_HOTEL, **_P_TARIFA_HOTEL, **ag}, por_fecha=False, where_extra=_W_HOTEL),
        f"vuelos_{v}_{p}": build_venta_query(ds, v, d1, d2, dims={**_P_VUELO, **_P_TARIFA_VUELO, **ag}, por_fecha=False, where_extra=_W_VUELO),
        f"ds_{v}_{p}": build_venta_query(ds, v, d1, d2, dims={**_P_DS, **ag}, por_fecha=False, where_extra=_W_DS),
        f"otros_{v}_{p}": build_venta_query(ds, v, d1, d2, dims={**_P_GEN, **ag}, por_fecha=False, where_extra=_W_GEN),
    }


def _top_gb(df, col, k):
    g = df.groupby(col)["gross_bookings"].sum().sort_values(ascending=False, kind="stable")
    return set(g.index[:k])


def _fold(serie, keep, otro):
    """Valores fuera de `keep` -> `otro` (un valor o una serie del mismo largo)."""
    return serie.where(serie.isin(keep), otro)


def _suma_filtrada(t, vista, periodo):
    return _suma(t, lambda r, c: r[c["vista"]] == vista and r[c["periodo"]] == periodo)


def _periodo_daily(daily, d1, d2):
    """'cy' | 'ly' del daily.json si trae entero el rango d1..d2 (fechas ISO), si no None."""
    m = daily["meta"]
    for p, (a, b) in (("cy", (m["cy_desde"], m["corte"])), ("ly", (m["ly_desde"], m["ly_hasta"]))):
        if a <= str(d1) and str(d2) <= b:
            return p
    return None


def control_producto(pm, ventanas, daily, etiqueta):
    """Hoteles y Dest. Serv. de `pm` (producto.json o producto_mes_N.json) vs 'Hotels' / 'Dest. Serv.' del daily.json de la venta HTML, por vista y
    período (gb, nr, fvm). Flights solo se informa. Devuelve (errores, info). Sin daily (o sin esas fechas en él) no hay control: se informa."""
    errs, info = [], []
    for v in VISTAS:
        for p in PERIODOS:
            d1, d2 = str(ventanas[p][0]), str(ventanas[p][1])
            pdaily = _periodo_daily(daily, d1, d2) if daily else None
            linea = f"  PRODUCTO {etiqueta} {v.upper()} {p.upper()} ({d1}..{d2}):"
            for tabla, prod, corta in (("hoteles", "Hotels", True), ("ds", "Dest. Serv.", True), ("vuelos", "Flights", False)):
                arch = _suma_filtrada(pm[tabla], v, p)
                ref = None
                if pdaily:
                    ref = _suma(daily["actuals"][v][pdaily], lambda r, c, a=d1, b=d2, pr=prod: a <= str(r[c["fecha"]])[:10] <= b and r[c["producto"]] == pr)
                    if corta:
                        for i, m in enumerate(("orders", "gb", "nr", "fvm")):
                            if m != "orders" and abs(arch[i] - ref[i]) > max(TOL_PRODUCTO_ABS, TOL_PRODUCTO * max(abs(arch[i]), abs(ref[i]))):
                                errs.append(f"producto {etiqueta} {v} {p} {m}: {tabla} {arch[i]:,} vs daily {prod} {ref[i]:,} (dif {arch[i] - ref[i]:,})")
                linea += f" {tabla} GB {arch[1]:,}" + (f" / daily {ref[1]:,} |" if ref is not None else " (sin control) |")
            io_ = pm["otros"]["dic"]["producto"]
            for prod in _PRODS_GEN:   # el bloque `otros` por producto
                arch = _suma(pm["otros"], lambda r, c, pr=prod: r[c["vista"]] == v and r[c["periodo"]] == p and io_[r[c["producto"]]] == pr)
                ref = None
                if pdaily:
                    ref = _suma(daily["actuals"][v][pdaily], lambda r, c, a=d1, b=d2, pr=prod: a <= str(r[c["fecha"]])[:10] <= b and r[c["producto"]] == pr)
                    for i, m in enumerate(("orders", "gb", "nr", "fvm")):
                        if m != "orders" and abs(arch[i] - ref[i]) > max(TOL_PRODUCTO_ABS, TOL_PRODUCTO * max(abs(arch[i]), abs(ref[i]))):
                            errs.append(f"producto {etiqueta} {v} {p} {m}: otros/{prod} {arch[i]:,} vs daily {ref[i]:,} (dif {arch[i] - ref[i]:,})")
                linea += f" {prod} GB {arch[1]:,}" + (f" / {ref[1]:,} |" if ref is not None else " (sin control) |")
            info.append(linea.rstrip(" |"))
    return errs, info


def _cache_path(sql):
    """Solo desarrollo: HTML_PRODUCTO_CACHE=<carpeta> guarda el resultado crudo de cada query (pickle por hash del SQL) y lo reusa en la corrida siguiente,
    para probar otros HTML_PRODUCTO_TOP_* sin volver a consultar el Datalake. Sin la variable no hace nada (producción)."""
    d = os.getenv("HTML_PRODUCTO_CACHE")
    if not d:
        return None
    import hashlib
    Path(d).mkdir(parents=True, exist_ok=True)
    return Path(d) / (hashlib.md5(sql.encode("utf-8")).hexdigest() + ".pkl")


def _fetch_cache(fetch, sql, label):
    import pandas as pd
    p = _cache_path(sql)
    if p is None:
        return fetch(sql, label)
    if p.exists():
        print(f"  (cache) {label}")
        return pd.read_pickle(p)
    df = fetch(sql, label)
    df.to_pickle(p)
    return df


def _reducido_cache(ds, sql, label, reducir):
    """_fetch_reducido (por tandas, memoria acotada) o, con HTML_PRODUCTO_CACHE, el crudo en cache reducido de una vez (el crudo de Producto HTML es chico)."""
    p = _cache_path(sql)
    if p is None:
        return _fetch_reducido(ds, sql, label, reducir)
    return reducir(_fetch_cache(ds["fetch"], sql, label))


def _pre_otros(c, nombres):
    """Filas del bloque `otros`: en Packages General el ítem de un componente Vuelos es el código de aerolínea -> su nombre."""
    es_v = (c["producto"] == "Packages General") & (c["grupo"] == "Vuelos")
    if es_v.any():
        c = c.copy()
        c.loc[es_v, "entidad"] = c.loc[es_v, "entidad"].map(lambda x: _limpio(nombres.get(str(x).upper())) or x)
    return c


def _clave_ent(c):
    """Grupo de ranking de la entidad: el producto; en Packages General, el componente (si no, los hoteles se comerían el top de vuelos y parques)."""
    return c["producto"].where(c["producto"] != "Packages General", c["producto"] + "/" + c["grupo"])


def _top_por_producto(df, col, k, clave=None):
    """{'<clave>|<valor>'} de los k valores con más GB de cada clave (por defecto el producto; ver _clave_ent)."""
    df = df.assign(_k=df["producto"] if clave is None else clave(df))
    g = df.groupby(["_k", col])["gross_bookings"].sum().reset_index().sort_values("gross_bookings", ascending=False, kind="stable")
    g = g.groupby("_k").head(k)
    return set(g["_k"] + "|" + g[col])


def armar_producto(fetch, ds, corte, daily=None, exigir_control=False):
    """Corre las queries y arma el payload de html_producto.json. Lanza AssertionError / Exception si algo falla o no cuadra (el que llama no
    publica y sigue). Devuelve (payload, líneas de resumen). `daily` = daily.json de la venta HTML (ver armar_venta) para controlar los totales;
    exigir_control: sin daily o con ventanas que el daily no cubre, no se publica. Cada query se reduce por tandas (memoria del contenedor)."""
    import pandas as pd
    f = venta_fechas(corte)
    meses = meses_producto(corte)
    T = TOPS_PRODUCTO
    if exigir_control and not daily:
        raise AssertionError("html_producto.json: sin daily.json de la venta HTML no hay con qué controlar los totales; no se publica")
    cartera = _fetch_cache(fetch, _Q_CARTERA, "HTML producto cartera")
    if cartera is None or not len(cartera):
        raise RuntimeError("HTML producto: cartera vacía")
    kam_de = {c: (_limpio(k) or "") for c, k in zip(cartera.drop_duplicates("agency_code")["agency_code"], cartera.drop_duplicates("agency_code")["kam"])}
    tail = {c: OTRAS + (k or "SIN KAM") for c, k in kam_de.items()}
    try:
        cn = _fetch_cache(fetch, _Q_CONECTOR, "HTML producto conectores")
        con_de = {a: (_limpio(c) or "") for a, c in zip(cn["ap_code"], cn["conector"])}
    except Exception as e:   # noqa: BLE001
        print(f"  WARN HTML producto: sin conectores ({str(e)[:150]}); el conector queda vacío"); con_de = {}
    try:
        car = _fetch_cache(fetch, _Q_CARRIERS, "HTML producto aerolíneas")
        carriers = {str(c).strip().upper(): str(d).strip() for c, d in zip(car["code"], car["descripcion"]) if c and d}
    except Exception as e:   # noqa: BLE001
        print(f"  WARN HTML producto: sin nombres de aerolíneas ({str(e)[:150]}); solo AIRLINES_NOMBRE"); carriers = {}
    nombres = {**carriers, **AIRLINES_NOMBRE}

    # ── tops: un ranking por dimensión (vista gd, del 1/1 del LY más viejo al corte) ──
    desde_rank = min([f["ly_mtd_desde"], *[m["ly_desde"] for m in meses]])
    print(f"  Ranking de dimensiones (gd, {desde_rank}..{corte})")
    rk = {}
    for k, dims, extra, prod in (("h", _P_HOTEL, _W_HOTEL, "Hotels"), ("v", _P_VUELO, _W_VUELO, "Flights"), ("d", _P_DS, _W_DS, "Dest. Serv.")):
        d = _num_df(_fetch_cache(fetch, build_venta_query(ds, "gd", desde_rank, corte, dims=dims, por_fecha=False, where_extra=extra), f"HTML producto ranking {k}"))
        rk[k] = d[d["producto"] == prod]
    rank_ag = _fetch_cache(fetch, f"SELECT COALESCE(NULLIF(TRIM(fh.partner_id), ''), '') AS partner_id, SUM(fh.gestion_gb) AS gb "
                    f"FROM data.analytics.bi_sales_fact_sales_recognition fh {_where_venta(ds, 'gd', desde_rank, corte)} GROUP BY 1", "HTML producto ranking agencias")
    rank_ag["gb"] = pd_numeric(rank_ag["gb"])
    g_ = _pre_otros(_num_df(_fetch_cache(fetch, build_venta_query(ds, "gd", desde_rank, corte, dims=_P_GEN, por_fecha=False, where_extra=_W_GEN), "HTML producto ranking otros")), nombres)
    g_ = g_[g_["producto"].isin(_PRODS_GEN)]
    h, v, d = rk["h"], rk["v"], rk["d"]
    rank_ag = rank_ag.sort_values("gb", ascending=False, kind="stable")

    def crear(escala):
        """Conjuntos `keep` (top-N de cada dimensión; el de agencias no se escala: casi no pesa en el tamaño) y los reductores de las 4 tablas.
        Los meses cerrados usan una escala menor (HTML_PRODUCTO_MES_ESCALA): son 4 de los 5 archivos."""
        def n(k):
            return T[k] if k in ("ag", "ag_vuelos") else max(0, int(T[k] * escala))
        keep_ag = set(rank_ag["partner_id"].head(n("ag"))) | {""}
        keep_ag_v = set(rank_ag["partner_id"].head(n("ag_vuelos"))) | {""}
        keep_hotel = _top_gb(h, "hotel", n("hotel"))
        hs = h[h["hotel"].isin(keep_hotel)]
        keep_cad = _top_gb(h, "cadena", n("cadena")) | {"Independientes"} | set(hs["cadena"])
        keep_ciu_h = _top_gb(h, "destino_ciudad", n("ciudad")) | set(hs["destino_ciudad"])
        keep_aero, keep_ruta = _top_gb(v, "aerolinea", n("aerolinea")), _top_gb(v, "ruta", n("ruta"))
        cv = pd.concat([v[["origen_ciudad", "gross_bookings"]].rename(columns={"origen_ciudad": "c"}),
                        v[["destino_ciudad", "gross_bookings"]].rename(columns={"destino_ciudad": "c"})])
        keep_ciu_v = _top_gb(cv, "c", n("ciudad_vuelo"))
        keep_act, keep_prov_ds, keep_ciu_d = _top_gb(d, "actividad", n("act")), _top_gb(d, "proveedor", n("prov")), _top_gb(d, "destino_ciudad", n("ciudad"))
        cob = lambda df, col, keep: float(df[df[col].isin(keep)]["gross_bookings"].sum() / max(df["gross_bookings"].sum(), 1))   # noqa: E731
        cobertura = {"hotel": cob(h, "hotel", keep_hotel), "cadena": cob(h, "cadena", keep_cad), "ciudad_hoteles": cob(h, "destino_ciudad", keep_ciu_h),
                     "agencia": float(rank_ag["gb"][rank_ag["partner_id"].isin(keep_ag)].sum() / max(rank_ag["gb"].sum(), 1)),
                     "actividad_ds": cob(d, "actividad", keep_act), "proveedor_ds": cob(d, "proveedor", keep_prov_ds),
                     "ruta": cob(v, "ruta", keep_ruta), "aerolinea": cob(v, "aerolinea", keep_aero)}
        valores = {"hoteles": h["hotel"].nunique(), "cadenas": h["cadena"].nunique(), "ciudades_hoteles": h["destino_ciudad"].nunique(), "agencias": len(rank_ag),
                   "actividades_ds": d["actividad"].nunique(), "proveedores_ds": d["proveedor"].nunique(), "rutas": v["ruta"].nunique(), "aerolineas": v["aerolinea"].nunique()}
        keep_ent = _top_por_producto(g_, "entidad", n("entidad"), _clave_ent)
        keep_gru = _top_por_producto(g_, "grupo", n("grupo"))
        keep_ciu_g = _top_por_producto(g_, "destino_ciudad", n("ciudad_otros"))
        for pr in _PRODS_GEN:
            x = g_[g_["producto"] == pr]
            cobertura[f"entidad_{pr}"] = float(x[(_clave_ent(x) + "|" + x["entidad"]).isin(keep_ent)]["gross_bookings"].sum() / max(x["gross_bookings"].sum(), 1))
            valores[f"entidades_{pr}"] = x["entidad"].nunique()

        def agencia(c, keep=None):
            keep = keep_ag if keep is None else keep
            pid = c["partner_id"].map(_limpio).fillna("")
            c["kam"] = pid.map(kam_de).fillna("")
            c["conector"] = pid.map(con_de).fillna("")
            c["agencia"] = pid.where(pid.isin(keep), pid.map(tail).fillna(OTRAS + "SIN KAM"))

        def red_hoteles(c):
            c = _num_df(c)
            c = c[c["producto"] == "Hotels"].copy()
            agencia(c)
            c["hotel"] = _fold(c["hotel"], keep_hotel, _OTROS_PROD["hotel"])
            c["cadena"] = _fold(c["cadena"], keep_cad, _OTROS_PROD["cadena"])
            c["destino_ciudad"] = _fold(c["destino_ciudad"], keep_ciu_h, "Otras ciudades · " + c["destino_pais"])
            return c.groupby(_DIMS_P["hoteles"], as_index=False, dropna=False)[list(METRICAS)].sum()

        def red_vuelos(c):
            c = _num_df(c)
            c = c[c["producto"] == "Flights"].copy()
            agencia(c, keep_ag_v)
            c["aerolinea"] = _fold(c["aerolinea"], keep_aero, "Otras")
            c["aerolinea_nombre"] = c["aerolinea"].map(lambda x: "Otras aerolíneas" if x == "Otras" else (_limpio(nombres.get(str(x).upper())) or x))
            # Las ciudades solo se compactan en las filas de rutas que no son top (las top conservan origen y destino: el ranking de rutas los muestra).
            # destino_ciudad es "Ciudad, País" y el filtro de destino de la UI usa el país (lo que va después de la última coma): lo conserva.
            ruta_top = c["ruta"].isin(keep_ruta)
            for col in ("origen_ciudad", "destino_ciudad"):
                pais_c = c[col].str.rsplit(", ", n=1).str[-1].where(c[col].str.contains(", ", regex=False))
                otra = "Otras ciudades" + (", " + pais_c).fillna("")
                c[col] = c[col].where(ruta_top | c[col].isin(keep_ciu_v), otra)
            c["ruta"] = _fold(c["ruta"], keep_ruta, "Otras rutas")
            return c.groupby(_DIMS_P["vuelos"], as_index=False, dropna=False)[list(METRICAS)].sum()

        def red_ds(c):
            c = _num_df(c)
            c = c[c["producto"] == "Dest. Serv."].copy()
            agencia(c)
            c["actividad"] = _fold(c["actividad"], keep_act, _OTROS_PROD["actividad"])
            c["proveedor"] = _fold(c["proveedor"], keep_prov_ds, OTROS_PROV)
            c["destino_ciudad"] = _fold(c["destino_ciudad"], keep_ciu_d, "Otras ciudades · " + c["destino_pais"])
            return c.groupby(_DIMS_P["ds"], as_index=False, dropna=False)[list(METRICAS)].sum()

        def red_otros(c):
            c = _num_df(c)
            c = c[c["producto"].isin(_PRODS_GEN)].copy()
            agencia(c)
            c = _pre_otros(c, nombres)
            pr = c["producto"]
            c["entidad"] = c["entidad"].where((_clave_ent(c) + "|" + c["entidad"]).isin(keep_ent), pr.map(_OTROS_ENT))
            c["grupo"] = c["grupo"].where((pr + "|" + c["grupo"]).isin(keep_gru), pr.map(_OTROS_GRUPO))
            c["destino_ciudad"] = c["destino_ciudad"].where((pr + "|" + c["destino_ciudad"]).isin(keep_ciu_g), "Otras ciudades · " + c["destino_pais"])
            return c.groupby(_DIMS_P["otros"], as_index=False, dropna=False)[list(METRICAS)].sum()
        return {"hoteles": red_hoteles, "vuelos": red_vuelos, "ds": red_ds, "otros": red_otros}, cobertura, valores

    reductores, cobertura, valores = crear(1.0)
    reductores_mes, cobertura_mes, _ = crear(ESCALA_MES)
    del rk, h, v, d, g_

    gen = datetime.now(timezone(timedelta(hours=-3))).isoformat(timespec="seconds")
    c_ = str(corte)
    def top(escala, cob):
        return {"compactado": {"tops": {k: (x if k in ("ag", "ag_vuelos") else max(0, int(x * escala))) for k, x in T.items()}, "escala": escala,
                               "otros": {**_OTROS_PROD, "otros_entidad": _OTROS_ENT, "otros_grupo": _OTROS_GRUPO},
                               "cobertura_gb": {k: round(x, 3) for k, x in cob.items()}, "valores_distintos": {k: int(x) for k, x in valores.items()}}}
    conjuntos = [("actual", {"generated_at": gen, "corte": c_, "mtd_desde": str(f["mtd_desde"]), "ly_desde": str(f["ly_mtd_desde"]), "ly_hasta": str(f["ly_mtd_hasta"]), **top(1.0, cobertura)},
                  {"cy": (f["mtd_desde"], f["corte"]), "ly": (f["ly_mtd_desde"], f["ly_mtd_hasta"])}, "MTD", reductores)]
    for i, m in enumerate(meses, start=1):
        fechas = {k: str(m[k]) for k in ("desde", "hasta", "ly_desde", "ly_hasta")}
        conjuntos.append((f"producto_mes_{i}", {"generated_at": gen, "corte": c_, "mes": m["mes"], **fechas, **top(ESCALA_MES, cobertura_mes)},
                          {"cy": (m["desde"], m["hasta"]), "ly": (m["ly_desde"], m["ly_hasta"])}, m["mes"], reductores_mes))
    salida, resumen, errs_t = {}, [], []
    for clave, meta, ventanas, etiqueta, reductores_set in conjuntos:
        partes = {"hoteles": [], "vuelos": [], "ds": [], "otros": []}
        for vi in VISTAS:
            for pe in PERIODOS:
                for k, sql in _jobs_producto(ds, vi, pe, *ventanas[pe]).items():
                    tabla = k.split("_")[0]
                    dfk = _reducido_cache(ds, sql, f"HTML producto {etiqueta} {k}", reductores_set[tabla])
                    if not len(dfk.columns):   # la query no devolvió filas (p. ej. sin vuelos ese período)
                        dfk = pd.DataFrame(columns=[*_DIMS_P[tabla], *METRICAS])
                    dfk.insert(0, "periodo", pe)
                    dfk.insert(0, "vista", vi)
                    partes[tabla].append(dfk)
        pm = _ensamblar_producto(partes, meta)
        del partes
        e_, i_ = control_producto(pm, ventanas, daily, etiqueta)
        errs_t += e_
        resumen += i_
        if exigir_control and clave == "actual" and any("(sin control)" in x for x in i_):   # los meses cerrados que el daily no cubre (cruce de año) solo se informan
            errs_t.append(f"producto {etiqueta}: el daily.json de la venta no cubre sus fechas, no hay control")
        salida[clave] = pm
    if errs_t:
        raise AssertionError("html_producto.json no cuadra, no se publica:\n  " + "\n  ".join(errs_t))
    idx = {"meta": {"generated_at": gen, "corte": c_, "meses": [
        {"mes": salida[f"producto_mes_{i}"]["meta"]["mes"], "archivo": f"producto_mes_{i}",
         **{k: salida[f"producto_mes_{i}"]["meta"][k] for k in ("desde", "hasta", "ly_desde", "ly_hasta")},
         "filas": {k: len(salida[f"producto_mes_{i}"][k]["rows"]) for k in ("hoteles", "vuelos", "ds", "otros")}} for i in range(1, len(meses) + 1)]}}
    payload = {
        "canal": "HTML (parent_channel = 'Agencias afiliadas')",
        "nota": "Generado por Daily_Dashboard/html_world_sync.py. actual = producto.json del API (mes en curso vs mismo tramo LY), meses_idx = producto_meses.json, "
                "meses.producto_mes_N = producto_mes_N.json (mes cerrado N completo vs mismo mes LY). Mismo formato que Dashboard_Managerial_B2B/b2b-api/data/CONTRACT.md. "
                "País = nombres del Daily. Compactado por tamaño (totales exactos): ver actual.meta.compactado (tops y filas 'Otros ...').",
        "actual": salida["actual"], "meses_idx": idx, "meses": {k: x for k, x in salida.items() if k != "actual"},
    }
    tam = {k: len(json.dumps(x, ensure_ascii=False, separators=(",", ":"))) / 1e6 for k, x in {"actual": payload["actual"], **payload["meses"]}.items()}
    resumen.append("  MB por archivo: " + " · ".join(f"{k} {x:.1f}" for k, x in tam.items()) + f" · total {sum(tam.values()):.1f}")
    ult = payload["meses"].get("producto_mes_1") or payload["actual"]
    resumen.append("  MB por tabla (producto_mes_1): " + " · ".join(
        f"{k} {len(json.dumps(ult[k], ensure_ascii=False, separators=(',', ':'))) / 1e6:.1f}" for k in ("hoteles", "vuelos", "ds", "otros")))
    resumen.append("  filas hoteles/vuelos/ds: " + " · ".join(f"{k} {len(x['hoteles']['rows']):,}/{len(x['vuelos']['rows']):,}/{len(x['ds']['rows']):,}"
                                                              for k, x in {"actual": payload["actual"], **payload["meses"]}.items()))
    resumen.append("  cobertura GB de los tops: " + " · ".join(f"{k} {x * 100:.0f}%" for k, x in cobertura.items()))
    resumen.append("  valores distintos antes de compactar: " + " · ".join(f"{k} {x:,}" for k, x in valores.items()))
    if sum(tam.values()) > PRODUCTO_MAX_MB:
        print("\n".join(resumen))   # el que llama no llega a imprimirlo: sin esto no se ve qué archivo pesa
        raise AssertionError(f"html_producto.json pesa {sum(tam.values()):.1f} MB (> {PRODUCTO_MAX_MB}): no se publica; bajar los HTML_PRODUCTO_TOP_* o HTML_PRODUCTO_MESES")
    return payload, resumen


def _ensamblar_producto(partes, meta):
    """DataFrames ya reducidos (con vista y periodo) -> estructura de producto.json: hoteles y ds con las dimensiones de texto como índices a `dic`
    (`ds` con su propio dic), vuelos con el texto directo (como el API)."""
    import pandas as pd
    out = {"meta": meta}
    h = pd.concat(partes["hoteles"], ignore_index=True)
    dic = {c: sorted(h[c].astype(str).unique().tolist()) for c in _DIMS_P["hoteles"]}
    out["dic"] = dic
    out["hoteles"] = _tabla(_indices(h, _DIMS_P["hoteles"], dic), ["vista", "periodo", *_DIMS_P["hoteles"]])
    del h
    vu = pd.concat(partes["vuelos"], ignore_index=True)
    out["vuelos"] = _tabla(vu, ["vista", "periodo", *_DIMS_P["vuelos"]])
    d = pd.concat(partes["ds"], ignore_index=True)
    dic_d = {c: sorted(d[c].astype(str).unique().tolist()) for c in _DIMS_P["ds"]}
    out["ds"] = {"dic": dic_d, **_tabla(_indices(d, _DIMS_P["ds"], dic_d), ["vista", "periodo", *_DIMS_P["ds"]])}
    del d
    o = pd.concat(partes["otros"], ignore_index=True)
    dic_o = {c: sorted(o[c].astype(str).unique().tolist()) for c in _DIMS_P["otros"]}
    out["otros"] = {"dic": dic_o, **_tabla(_indices(o, _DIMS_P["otros"], dic_o), ["vista", "periodo", *_DIMS_P["otros"]])}
    return out


def validar_producto(p):
    """Forma de html_producto.json (AssertionError si algo no cierra)."""
    met = ["orders", "gb", "nr", "fvm"]
    assert set(p) >= {"actual", "meses_idx", "meses"}, "html_producto: faltan claves"
    archivos = [p["actual"], *p["meses"].values()]
    assert len(p["meses"]) == len(p["meses_idx"]["meta"]["meses"]) and p["meses"], "meses_idx no coincide con meses"
    for x in archivos:
        assert x["hoteles"]["cols"] == ["vista", "periodo", *_DIMS_P["hoteles"], *met], "hoteles cols"
        assert x["vuelos"]["cols"] == ["vista", "periodo", *_DIMS_P["vuelos"], *met], "vuelos cols"
        assert x["ds"]["cols"] == ["vista", "periodo", *_DIMS_P["ds"], *met], "ds cols"
        assert x["otros"]["cols"] == ["vista", "periodo", *_DIMS_P["otros"], *met], "otros cols"
        assert x["hoteles"]["rows"] and x["ds"]["rows"] and x["otros"]["rows"], "hoteles / ds / otros vacíos"
        for tabla, dic in (("hoteles", x["dic"]), ("ds", x["ds"]["dic"]), ("otros", x["otros"]["dic"])):
            cols = x[tabla]["cols"]
            for i, c in enumerate(cols):
                if c in dic:
                    n = len(dic[c])
                    assert all(0 <= r[i] < n for r in x[tabla]["rows"]), f"{tabla}.{c}: índice fuera de dic"
    for k, x in p["meses"].items():
        assert x["meta"]["mes"] in {m["mes"] for m in p["meses_idx"]["meta"]["meses"]}, f"{k}: mes fuera del índice"


def _resumen_producto(p, lineas):
    print("  Producto HTML (html_producto.json):")
    print("\n".join(lineas))


def _daily_para_control(daily_file, venta_dir, vp):
    """daily.json de la venta para controlar Producto: el de esta corrida (vp), --producto-daily <archivo>, <venta-dir>/daily.json o el _store/_venta_dev local."""
    if vp and vp.get("daily"):
        return vp["daily"]
    cand = [a for a in (daily_file, venta_dir and str(Path(venta_dir) / "daily.json"),
                        str(BASE.parent / "Ownia_B2B_Ecosystem" / "_store" / "_venta_dev" / "daily.json")) if a]
    for a in cand:
        if Path(a).exists():
            print(f"  daily.json para el control de Producto: {a}")
            return json.loads(Path(a).read_text(encoding="utf-8"))
    return None


# ── Parquet (2026-12-21, migración de HTML WORLD a Parquet + DuckDB en el server) ──
# DOBLE ESCRITURA: con --parquet-dir <carpeta> se escriben, además de los JSON (que no cambian), tablas largas en Parquet (zstd), sin `dic` ni índices:
# strings decodificados, métricas int64 (hw_*) o float64 SIN redondear (hv_*: el server suma y redondea al final, así reconstruye el JSON exacto).
# Contrato también en Ownia_B2B_Ecosystem/HTML_WORLD_DATA.md, sección "Parquet". Con --upload + --parquet-dir se suben a la carpeta del Daily.
PARQUET_SCHEMA = {
    # html_world.json (filas tal cual el JSON: los mismos enteros)
    "hw_meta.parquet": "UNA fila: hasta, desde, actualizado (strings AAAA-MM-DD) = las claves homónimas de html_world.json",
    "hw_agencias.parquet": "mes, pais, agency_code, kam_mes | gb, ordenes, nr, comision, fvm (int64). Grano = html_world.agencias (mismas filas)",
    "hw_agencias_prod.parquet": "mes, pais, agency_code, producto, componente, viaje | gb, ordenes, nr, comision (int64). = html_world.agencias_prod",
    "hw_cartera.parquet": "agency_code, agency_name, grupo, kam, director. = html_world.cartera",
    # html_venta.json. Todas con `viaje` ('Nac' | 'Int' | 's/d', CASE de fh.trip_type_code como agencias_prod) salvo metas / fx / agencias / meta.
    # Reconstrucción del JSON: filtrar (viaje opcional) → GROUP BY las claves del JSON → SUM → ROUND a entero → descartar filas con todas las métricas en 0.
    # Compactación igual que el JSON (decidida con el GB total, sin mirar viaje): proveedor top + 'Otros proveedores'; agencias top + 'OTRAS|<kam>'.
    "hv_daily.parquet": "vista, periodo, fecha, pais, producto, proveedor, destino_reg, viaje | orders, gb, nr, fvm. → daily.actuals[vista][periodo]",
    "hv_metas.parquet": "meta (budget|runrate|forecast), vista, fecha, pais, producto | orders, gb, nr, fvm (sin viaje; ventana FY). → daily.metas[meta][vista]",
    "hv_mtd.parquet": "vista, periodo, pais, partner_id, producto, proveedor, destino_reg, viaje | orders, gb, nr, fvm (top TOP_AGENCIAS_MTD + 'OTRAS|<kam>'; "
                      "LY cortado en ly_mtd_hasta). → venta_mtd.ventas",
    "hv_mensual.parquet": "vista, mes, pais, partner_id, producto, proveedor, destino_reg, viaje | orders, gb, nr, fvm, coi (top TOP_AGENCIAS_MENSUAL + "
                          "'OTRAS|<kam>'; dims como texto, igual que el dic). → venta_mensual.ventas[vista]; ajustes.coi.mes = pais 'Brasil' y coi != 0, "
                          "GROUP BY mes, producto, partner_id, proveedor, destino_reg",
    "hv_daily_agencia.parquet": "vista, periodo, fecha, pais, producto, partner_id, proveedor, destino_reg, viaje | orders, gb, nr, fvm (todas las agencias). "
                                "→ daily_agencia.actuals (también cuando el JSON lo omite por tamaño)",
    "hv_coi_dia.parquet": "vista, periodo, fecha, producto, partner_id ('*' = fuera del mes en curso / mes LY), proveedor, destino_reg, viaje | coi. "
                          "→ ajustes.coi.dia.actuals",
    "hv_coi_metas.parquet": "meta, vista, fecha, producto | coi. → ajustes.coi_metas (null en el JSON si no hay filas)",
    "hv_fx.parquet": "escenario (actuals|budget|forecast), pais, mes, tc. → ajustes.fx ({escenario: {'pais§mes': tc}}; sin filas = fx null)",
    "hv_agencias.parquet": "partner_id, nombre, grupo, pais_agencia, region, kam, director, conector, grupo_codigo, grupo_nombre, tier, franchise, provincia, "
                           "ciudad: maestro de TODOS los partner_id de hv_mtd / hv_mensual / hv_daily_agencia (reales + sintéticas 'OTRAS|<kam>'). "
                           "→ venta_mtd.agencias / venta_mensual.agencias (los ids de cada tabla) y daily_agencia.agencias (solo nombre)",
    "hv_meta.parquet": "clave (daily|venta_mtd|venta_mensual|daily_agencia|ajustes|_payload), meta (JSON en texto: el `meta` de cada JSON; _payload = canal, nota, omitido)",
}
_RENAME_PQ = {"gross_bookings": "gb", "net_revenue": "nr", "coi_br": "coi"}


def _pq_tabla(df, keys, mets=METRICAS, como_texto=False):
    """GROUP BY keys → SUM(mets) sin redondear, filas con todo en 0 afuera, orden estable por keys; renombra a gb / nr / coi."""
    d = df.copy()
    if como_texto:
        for c in keys:
            if c not in ("vista", "periodo", "meta"):
                d[c] = d[c].astype(str)
    g = d.groupby(keys, as_index=False, sort=True, dropna=False)[list(mets)].sum()
    g = g[(g[list(mets)] != 0).any(axis=1)]
    for c in mets:
        g[c] = g[c].astype("float64")
    return g.sort_values(keys, kind="stable").reset_index(drop=True).rename(columns=_RENAME_PQ)


def _con(vp, d):
    """Inserta vista / periodo (tuplas (vista, periodo) o (vista,)) al principio."""
    d = d.copy()
    for col, val in reversed(list(zip(("vista", "periodo"), vp))):
        d.insert(0, col, val)
    return d


def _metas_fy(df, f, met):
    d = df.copy()
    for c in met:
        d[c] = pd_numeric(d[c])
    d["fecha"] = _parse_fecha_meta(d["fecha"])
    d = d[(d["fecha"] >= pd_ts(f["fy_desde"])) & (d["fecha"] <= pd_ts(f["fy_hasta"]))].copy()
    d["fecha"] = d["fecha"].dt.strftime("%Y-%m-%d")
    return d


def tablas_venta_parquet(rv, mens_v, r, f, mapa_mtd, cartera, extras, ajustes, metas_json):
    """Tablas hv_* (PARQUET_SCHEMA) desde las filas con `viaje` de armar_venta(pq=...). Mismos filtros / mapeos que cada armar_*."""
    import pandas as pd
    cat = pd_concat
    dv = ["proveedor", "destino_reg", "viaje"]
    vp = [(v, p) for v in VISTAS for p in PERIODOS]
    out = {}
    out["hv_daily.parquet"] = _pq_tabla(cat([_con(k, rv[f"actuals_{k[0]}_{k[1]}"]) for k in vp]),
                                        ["vista", "periodo", "fecha", "pais", "producto", *dv])
    partes = []
    for v, p in vp:
        d = rv[f"agdia_{v}_{p}"].assign(partner_id=lambda x: mapa_mtd(x["partner_id"]))
        if p == "ly":
            d = d[d["fecha"].astype(str).str[:10] <= str(f["ly_mtd_hasta"])]
        partes.append(_con((v, p), d))
    out["hv_mtd.parquet"] = _pq_tabla(cat(partes), ["vista", "periodo", "pais", "partner_id", "producto", *dv])
    out["hv_daily_agencia.parquet"] = _pq_tabla(cat([_con(k, rv[f"agdia_{k[0]}_{k[1]}"]) for k in vp]),
                                                ["vista", "periodo", "fecha", "pais", "producto", "partner_id", *dv])
    out["hv_mensual.parquet"] = _pq_tabla(cat([_con((v,), mens_v[v]) for v in VISTAS]),
                                          ["vista", "mes", "pais", "partner_id", "producto", *dv], mets=(*METRICAS, "coi_br"), como_texto=True)
    desde = {"cy": str(f["mtd_desde"]), "ly": str(f["ly_mtd_desde"])}
    partes = []
    for v, p in vp:
        resto = rv[f"coi_{v}_{p}"].copy()
        resto["partner_id"] = TODAS
        resto = _solo_coi(resto, "fecha")
        partes += [_con((v, p), _solo_coi(rv[f"agdia_{v}_{p}"], "fecha")), _con((v, p), resto[resto["fecha"] < desde[p]])]
    out["hv_coi_dia.parquet"] = _pq_tabla(cat(partes), ["vista", "periodo", "fecha", "producto", "partner_id", *dv], mets=("coi_br",), como_texto=True)
    out["hv_metas.parquet"] = _pq_tabla(cat([_metas_fy(r[f"meta_{g}_{v}"], f, METRICAS).assign(meta=g, vista=v) for g in GOAL_TABLES for v in VISTAS]),
                                        ["meta", "vista", "fecha", "pais", "producto"])
    cm = [_metas_fy(r[f"coig_{g}_{v}"], f, ("coi_br",)).assign(meta=g, vista=v) for g in GOAL_TABLES for v in VISTAS
          if r.get(f"coig_{g}_{v}") is not None and "coi_br" in r[f"coig_{g}_{v}"].columns and len(r[f"coig_{g}_{v}"])]
    out["hv_coi_metas.parquet"] = (_pq_tabla(cat(cm), ["meta", "vista", "fecha", "producto"], mets=("coi_br",)) if cm else
                                   pd.DataFrame({c: pd.Series(dtype=t) for c, t in (("meta", "str"), ("vista", "str"), ("fecha", "str"), ("producto", "str"), ("coi", "float64"))}))
    fx = (ajustes or {}).get("fx") or {}
    filas = [(esc, *k.split("§", 1), float(tc)) for esc, m in fx.items() for k, tc in m.items()]
    out["hv_fx.parquet"] = (pd.DataFrame(filas, columns=["escenario", "pais", "mes", "tc"]).astype({"tc": "float64"})
                            .sort_values(["escenario", "pais", "mes"], kind="stable").reset_index(drop=True))
    ids = set(out["hv_mtd.parquet"]["partner_id"].astype(str)) | set(out["hv_mensual.parquet"]["partner_id"]) | set(out["hv_daily_agencia.parquet"]["partner_id"].astype(str))
    maestro = _maestro_total(ids, cartera, extras.get("geo"), extras.get("conectores"), extras.get("cartera_v1"))
    out["hv_agencias.parquet"] = pd.DataFrame([{"partner_id": k, **a} for k, a in sorted(maestro.items())])
    out["hv_meta.parquet"] = pd.DataFrame([{"clave": k, "meta": json.dumps(m, ensure_ascii=False, default=str)} for k, m in metas_json.items()])
    return out


def tablas_world_parquet(payload):
    """Tablas hw_* (PARQUET_SCHEMA) desde el payload de html_world.json (mismas filas y enteros)."""
    import pandas as pd

    def df(b, cols, enteros):
        d = pd.DataFrame(payload[b]["rows"], columns=payload[b]["cols"])[cols]
        for c in enteros:
            d[c] = d[c].astype("int64")
        return d
    met = ["gb", "ordenes", "nr", "comision"]
    out = {"hw_meta.parquet": pd.DataFrame([{k: str(payload[k]) for k in ("hasta", "desde", "actualizado")}]),
           "hw_agencias.parquet": df("agencias", ["mes", "pais", "agency_code", "kam_mes", *met, "fvm"], [*met, "fvm"]),
           "hw_cartera.parquet": df("cartera", ["agency_code", "agency_name", "grupo", "kam", "director"], [])}
    if payload.get("agencias_prod"):
        out["hw_agencias_prod.parquet"] = df("agencias_prod", ["mes", "pais", "agency_code", "producto", "componente", "viaje", *met], met)
    return out


def escribir_parquet(tablas, carpeta=None, subir=None):
    """Escribe cada DataFrame como Parquet zstd en `carpeta` y/o lo sube con subir(bytes, nombre) (upload_to_drive del Daily). Columnas de texto
    → string de Arrow; numéricas como vienen (int64 / float64)."""
    import pyarrow as pa
    import pyarrow.parquet as pq
    if carpeta:
        Path(carpeta).mkdir(parents=True, exist_ok=True)
    for nombre, d in tablas.items():
        campos = [pa.field(c, pa.string() if not (d[c].dtype.kind in "if") else pa.from_numpy_dtype(d[c].dtype)) for c in d.columns]
        d = d.copy()
        for c, fld in zip(d.columns, campos):
            if pa.types.is_string(fld.type):
                d[c] = d[c].map(lambda x: None if x is None or (isinstance(x, float) and math.isnan(x)) else str(x)).astype(object)
        t = pa.Table.from_pandas(d, schema=pa.schema(campos), preserve_index=False)
        buf = pa.BufferOutputStream()
        pq.write_table(t, buf, compression="zstd")
        data = buf.getvalue().to_pybytes()
        if carpeta:
            (Path(carpeta) / nombre).write_bytes(data)
        print(f"  {nombre}: {len(d):,} filas, {len(data) / 1e6:.2f} MB")
        if subir:
            subir(data, nombre)


if __name__ == "__main__":
    args = sys.argv[1:]
    def _arg(n):
        return args[args.index(n) + 1] if n in args else None
    out, hasta_s = _arg("--out"), _arg("--hasta")
    pnl_paths = [args[i + 1] for i, a in enumerate(args) if a == "--pnl"]
    upload, dry = "--upload" in args, "--dry-run" in args
    solo_venta = "--solo-venta" in args
    con_venta = solo_venta or "--venta" in args
    solo_producto = "--solo-producto" in args
    con_producto = solo_producto or "--producto" in args
    solo = solo_venta or solo_producto
    venta_out, venta_dir = _arg("--venta-out"), _arg("--venta-dir")
    producto_out, producto_dir, producto_daily = _arg("--producto-out"), _arg("--producto-dir"), _arg("--producto-daily")
    parquet_dir = _arg("--parquet-dir")   # doble escritura Parquet (hw_* de html_world.json, hv_* de la venta); ver PARQUET_SCHEMA
    pq_destino = None if dry else parquet_dir
    pq_subir = (lambda data, nombre: ds["upload_to_drive"](data, nombre)) if (upload and parquet_dir) else None
    if upload and (dry or "--sintetico" in args):
        raise SystemExit("--upload no va con --dry-run ni con --sintetico")
    if (con_venta or con_producto) and "--sintetico" in args:
        raise SystemExit("--venta / --solo-venta / --producto / --solo-producto necesitan el Datalake (no van con --sintetico)")
    sys.argv = sys.argv[:1]   # daily_sync.py lee sys.argv al cargarse
    sys.path.insert(0, str(BASE))
    if "--sintetico" in args:
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        except AttributeError:
            pass
        hasta = date.fromisoformat(hasta_s) if hasta_s else date.today() - timedelta(days=1)
        payload = armar(sinteticos(hasta), hasta)
        ds = None
    else:
        import industry_events_sync as _ies   # definiciones de daily_sync.py (conexión, fetch, CTEs RI, país) sin correr la sync
        ds = _ies._defs_daily_sync()
        hasta = date.fromisoformat(hasta_s) if hasta_s else ds["YESTERDAY"]
        payload = None if solo else build_payload(ds["fetch"], ds, hasta)
        if payload is None and not solo:
            raise SystemExit(1)
    if payload is not None:
        validar(payload)
        _resumen(payload)
        if pnl_paths:
            imprimir_cuadre(payload, pnl_html_mensual(pnl_paths))
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        print(f"  {FILE_NAME}: {len(text) / 1e6:.1f} MB, hasta {payload['hasta']}")
        if out and not dry:
            Path(out).write_text(text, encoding="utf-8")
            print(f"  OK: guardado en {out} (no se publicó)")
        if upload:
            ds["upload_to_drive"](text.encode("utf-8"), FILE_NAME)   # carpeta del Daily: Drive + Ownia (ownia_publish.py)
        elif not out or dry:
            print("  (no se escribió ni publicó nada: --out archivo.json para guardarlo, --upload para publicar)")
        if parquet_dir:
            print("  Parquet html_world (hw_*):")
            escribir_parquet(tablas_world_parquet(payload), pq_destino, pq_subir)
    vp = None
    if con_venta:
        # Venta HTML (html_venta.json): --venta la suma al flujo de arriba, --solo-venta corre solo esto. Opciones: --venta-out <archivo.json>
        # (el combinado), --venta-dir <carpeta> (un JSON por clave con los nombres del API: daily.json, venta_mtd.json... = HTML_VENTA_DIR de Ownia)
        print("\n--- Venta HTML ---")
        pq_venta = {} if parquet_dir else None
        vp, lineas = armar_venta(ds["fetch"], ds, hasta, pq=pq_venta)
        validar_venta(vp)
        _resumen_venta(vp, lineas)
        vtext = json.dumps(vp, ensure_ascii=False, separators=(",", ":"))
        print(f"  {VENTA_FILE_NAME}: {len(vtext) / 1e6:.1f} MB")
        if venta_out and not dry:
            Path(venta_out).write_text(vtext, encoding="utf-8")
            print(f"  OK: guardado en {venta_out} (no se publicó)")
        if venta_dir and not dry:
            Path(venta_dir).mkdir(parents=True, exist_ok=True)
            for k in ("daily", "venta_mtd", "venta_mensual", "daily_agencia", "ajustes"):
                if vp.get(k):
                    (Path(venta_dir) / f"{k}.json").write_text(json.dumps(vp[k], ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print(f"  OK: JSON por clave en {venta_dir}")
        if upload:
            ds["upload_to_drive"](vtext.encode("utf-8"), VENTA_FILE_NAME)
        del vtext
        if pq_venta is not None:
            print("  Parquet venta (hv_*):")
            escribir_parquet(pq_venta, pq_destino, pq_subir)
            del pq_venta
    if con_producto:
        # Producto HTML (html_producto.json): --producto la suma al flujo, --solo-producto corre solo esto (~25-30 min). Opciones: --producto-out <archivo.json>
        # (el combinado), --producto-dir <carpeta> (producto.json, producto_meses.json, producto_mes_N.json con los nombres del API = HTML_PRODUCTO_DIR de Ownia),
        # --producto-daily <daily.json> (control de totales; por defecto el de esta corrida, <venta-dir>/daily.json o Ownia_B2B_Ecosystem/_store/_venta_dev)
        print("\n--- Producto HTML ---")
        daily_ctl = _daily_para_control(producto_daily, venta_dir, vp)
        if daily_ctl is None:
            if upload:
                raise SystemExit("--upload de Producto necesita el daily.json de la venta para controlar los totales (--venta, --venta-dir o --producto-daily)")
            print("  WARN: sin daily.json de la venta: Producto se arma sin control de totales")
        pp, lineas = armar_producto(ds["fetch"], ds, hasta, daily=daily_ctl, exigir_control=bool(upload))
        validar_producto(pp)
        _resumen_producto(pp, lineas)
        if producto_out and not dry:
            Path(producto_out).write_text(json.dumps(pp, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print(f"  OK: guardado en {producto_out} (no se publicó)")
        if producto_dir and not dry:
            Path(producto_dir).mkdir(parents=True, exist_ok=True)
            dump = lambda nombre, o: (Path(producto_dir) / nombre).write_text(json.dumps(o, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")   # noqa: E731
            dump("producto.json", pp["actual"])
            dump("producto_meses.json", pp["meses_idx"])
            for k, x in pp["meses"].items():
                dump(k + ".json", x)
            print(f"  OK: producto.json, producto_meses.json y producto_mes_N.json en {producto_dir}")
        if upload:
            ds["upload_to_drive"](json.dumps(pp, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), PRODUCTO_FILE_NAME)
