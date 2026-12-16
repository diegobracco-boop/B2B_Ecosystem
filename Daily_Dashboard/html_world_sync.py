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
"""
import json
import math
import sys
from collections import defaultdict
from datetime import date, timedelta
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
        + ds["_B2B_COMPONENTS_RI"]
        + ds["_B2B_JOINS_RI"]
        + ds["_b2b_where_ri"](desde, hasta) + f"""
        AND fh.parent_channel = '{HTML}'
    GROUP BY 1, 2, 3
),
agg AS (
    SELECT mes, pais, agency_code,
        SUM(gross_bookings) AS gb,
        SUM(orders) AS ordenes,""" + ds["_B2B_OUTER_SELECT_NR"].replace("AS net_revenue", "AS nr") + """,
        SUM(COALESCE(affiliates, 0)) AS comision,""" + ds["_B2B_OUTER_SELECT_FVM"] + """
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
    return {"agencias": q_agencias, "productos": q_productos, "rutas": q_rutas, "cuotas": q_cuotas, "medios": q_medios, "destinos": q_destinos}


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
    if dfs["destinos"] is None or len(dfs["destinos"]) < MIN_ROWS["destinos"]:
        print(f"  WARN HTML WORLD: destinos trajo {0 if dfs['destinos'] is None else len(dfs['destinos'])} filas (mínimo {MIN_ROWS['destinos']}) — se publica sin destinos")
        dfs["destinos"] = None
    for k, df in dfs.items():
        if k == "destinos":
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


if __name__ == "__main__":
    args = sys.argv[1:]
    def _arg(n):
        return args[args.index(n) + 1] if n in args else None
    out, hasta_s = _arg("--out"), _arg("--hasta")
    pnl_paths = [args[i + 1] for i, a in enumerate(args) if a == "--pnl"]
    upload, dry = "--upload" in args, "--dry-run" in args
    if upload and (dry or "--sintetico" in args):
        raise SystemExit("--upload no va con --dry-run ni con --sintetico")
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
        payload = build_payload(ds["fetch"], ds, hasta)
        if payload is None:
            raise SystemExit(1)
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
