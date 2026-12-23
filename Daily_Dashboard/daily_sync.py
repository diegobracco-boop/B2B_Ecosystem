# -*- coding: utf-8 -*-
import sys, io
# line_buffering: cada línea sale al momento (en Ownia la lee server/reales-job.js para la barra de avance;
# sin esto la salida llegaba toda junta al final).
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace", line_buffering=True)
"""
daily_sync.py
=============
1. Conecta al Datalake (Treasure Data vía ODBC)
2. Baja actuals B2B2C + LY + Budget
3. Genera un JSON compacto
4. Lo sube a Google Drive (carpeta DailyDashboard)

Run manual : python daily_sync.py
Scheduler  : Windows Task Scheduler → daily 08:00 AM
"""

import os
import json
import time
from pathlib import Path
import warnings
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta, datetime

import pandas as pd
from dotenv import load_dotenv

# Proporciones fijas de apertura del NR de Packages General (solo Budget). Generado por calc_pkg_split.py.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pkg_split_factors import PKG_SPLIT_FACTORS, PKG_SPLIT_WINDOW
from ds_ticket_split_factors import DS_TICKET_SHARE   # Tickets dentro de Dest. Serv. (budget OKR H2), ver calc_ds_ticket_split.py
# País correcto de partners B2B2C mal cargados en las proyecciones (CUTC), compartido con P&L_Managerial
from pais_rules import apply_pais_overrides
from budget_ajustes import aplicar_ajuste_fvm_naranja
# lob_canal de B2B cargado como 'API'/'HTML' en vez de B2B-MAY/MIN (pasó el 2026-11-02 en raw.b2brr_*)
from b2b_lob_rules import B2B_LOB_IN, B2B2C_LOB_IN, normalize_b2b_lob
# Canal de venta B2B2C (Online / Call Center / Islas / Tiendas), compartido con P&L_Managerial
from canal_rules import CANAL_B2B2C_SQL, canal_de_lob, CANAL_ONLINE
# Tramos del año fiscal que faltan en Actuals / LY (gráfico de 12 meses de la portada del Flow)
from fy_rest import actuals_fy_rest_ranges, ly_fy_rest_ranges
# OC B2B2C mensual desde los canónicos contables (slide "Monthly Performance — OC" del Flow)
from flow_oc import CANONICAL_OC_IDS, build_flow_oc, load_canonical
# Unique Buyers de los ultimos N dias (N = dias del mes) -> mes en curso del KR en okr_builder.py
import ub_rolling
# Costos de B2B API con el criterio de Revenue (conectores + comisiones de terceros), compartido con P&L_Managerial
from b2b_api_costs import CONECTORES_CTE_BODY, third_party_api_sql, efecto_financiero_sql, cancelaciones_sql

warnings.filterwarnings("ignore")

# ==============================================================================
# 1) CONFIGURACIÓN
# ==============================================================================

_win_user  = os.environ.get("USERNAME", "").lower()
RUTA_ENV   = Path(__file__).resolve().parent.parent / "credenciales" / f".env.{_win_user}"
DSN_NAME   = "DataLake Treasure ODBC"
# Sin ODBC (servidor de Ownia, botón "Actualizar reales" de la portada): con DATALAKE_HOST se va directo
# a Trino por HTTPS (mismo host, usuario y password que el DSN). En una PC con el DSN no hace falta.
DATALAKE_HOST = os.getenv("DATALAKE_HOST", "")
# Prueba sin publicar (p.ej. comparar ODBC contra Trino directo): DAILY_DRY_RUN_DIR=<carpeta> deja ahí los
# JSON que se subirían y no toca Drive, Ownia ni okr.json.
DRY_RUN_DIR = os.getenv("DAILY_DRY_RUN_DIR", "")
# Queries simultáneas contra el Datalake. Algunos usuarios tienen una cola más chica en Trino
# (QUERY_QUEUE_FULL con 6): bajarlo con la variable de entorno DAILY_FETCH_WORKERS=3.
FETCH_WORKERS = int(os.getenv("DAILY_FETCH_WORKERS", "6"))
QUEUE_FULL_WAITS = 12   # esperas por cola llena (15 s, 30 s, 45 s y después 60 s: ~10 min por query como máximo)

DRIVE_FOLDER_ID   = "1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh"
JSON_FILE_NAME    = "daily_b2b2c_data.json"
B2B_JSON_FILE_NAME = "daily_b2b_data.json"
OKR_H2_JSON_FILE_NAME = "okr_h2_managerial.json"   # KRs H2 del track managerial (Daily/Tracker), ver build_okr_h2_*
FVM_NEG_JSON_FILE_NAME = "fvm_negativo.json"        # landing FVM_Negativo/, ver build_*_fvm_neg_query

# Forecast: tablas raw.b2bfc1_gd / raw.b2bfc1_ri del Datalake (salida de Proceso_Distribucion_Diaria,
# ver /distribucion-diaria). Validadas 2026-10-01 contra los CSV del corte 2026.07.14: idénticas.
# Se cargan a mano en cada ronda de Forecast nueva.

# Unique Buyers (KR H2 FY27 de White Labels): clientes unicos (social_id) con transaccion confirmada
# en canal White Label, por mes x pais x canal x partner. Se publica en daily_b2b2c_data.json
# ("unique_buyers") y okr_builder.py toma el total mensual de "unique_buyers_total".
UB_FROM_YM = "2025-01"
UB_QUERY = f"""
SELECT
    u.reservation_year_month,
    u.country_code,
    u.channel,
    c.partner_homologado_2,
    COUNT(DISTINCT u.social_id) AS clientes_unicos
FROM data.analytics.mkt_users_fact_transactions u
LEFT JOIN (
    SELECT transaction_code, partner_data_id
    FROM data.analytics.bi_transactional_fact_transactions
    WHERE reservation_year_month >= DATE '{UB_FROM_YM}-01'
) bi ON u.transaction_code = bi.transaction_code
LEFT JOIN (
    SELECT DISTINCT
        partner_id,
        FIRST_VALUE(partner_homologado_2) OVER (PARTITION BY partner_id ORDER BY partner_homologado_2) AS partner_homologado_2
    FROM raw.comdev_cartera_b2b2c_historic
    WHERE partner_id IS NOT NULL
    AND LOWER(is_current) = 'true'
) c ON c.partner_id = bi.partner_data_id
WHERE u.parent_channel = 'White Label'
  AND u.transaction_status = 'Confirmado'
  AND u.reservation_year_month >= '{UB_FROM_YM}'
GROUP BY u.reservation_year_month, u.country_code, u.channel, c.partner_homologado_2
ORDER BY u.reservation_year_month, u.country_code, u.channel
"""
# Total mensual DISTINCT (no se puede sumar el de arriba: un comprador en 2 partners cuenta 2 veces, ~0.1%).
UB_TOTAL_QUERY = f"""
SELECT u.reservation_year_month, COUNT(DISTINCT u.social_id) AS clientes_unicos
FROM data.analytics.mkt_users_fact_transactions u
WHERE u.parent_channel = 'White Label'
  AND u.transaction_status = 'Confirmado'
  AND u.reservation_year_month >= '{UB_FROM_YM}'
GROUP BY u.reservation_year_month
ORDER BY u.reservation_year_month
"""

# Acumulado MTD diario: compradores unicos del mes hasta cada dia (por pais y total). Se arma con la
# primera fecha de compra de cada social_id en el mes: cumsum de "nuevos" = distinct acumulado.
# Cierra con el distinct mensual de UB_TOTAL_QUERY (verificado 2026-10-01). CAST a DATE: el driver ODBC
# no soporta timestamp(3).
_UB_BASE = f"""
FROM data.analytics.mkt_users_fact_transactions u
WHERE u.parent_channel = 'White Label'
  AND u.transaction_status = 'Confirmado'
  AND u.reservation_year_month >= '{UB_FROM_YM}'
"""
UB_DAILY_TOTAL_QUERY = f"""
SELECT ym, CAST(first_d AS VARCHAR) AS fecha, COUNT(*) AS nuevos FROM (
  SELECT u.reservation_year_month AS ym, u.social_id, MIN(CAST(u.reservation_datetime AS DATE)) AS first_d
  {_UB_BASE} GROUP BY 1, 2
) GROUP BY 1, 2 ORDER BY 1, 2
"""
UB_DAILY_PAIS_QUERY = f"""
SELECT ym, country_code, CAST(first_d AS VARCHAR) AS fecha, COUNT(*) AS nuevos FROM (
  SELECT u.reservation_year_month AS ym, u.country_code, u.social_id, MIN(CAST(u.reservation_datetime AS DATE)) AS first_d
  {_UB_BASE} GROUP BY 1, 2, 3
) GROUP BY 1, 2, 3 ORDER BY 1, 2, 3
"""

# Fechas — historial desde ene del año en curso
TODAY            = date.today()
YESTERDAY        = TODAY - timedelta(days=1)
MONTH_START      = date(TODAY.year, TODAY.month, 1)

ACTUALS_FROM = date(TODAY.year, 1, 1)
LY_FROM      = date(TODAY.year - 1, 1, 1)
# FVM Negativo: año fiscal en curso (arranca en abril)
FVM_NEG_FROM = date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
# Hasta fin del mes en curso (año pasado), no solo "ayer" — el dashboard extiende
# la serie de LY en los gráficos de Daily hasta fin de mes (como ya hacía Goal),
# y para eso hace falta el dato real de esos días, no solo hasta la fecha
# equivalente a la del corte de actuals.
if TODAY.month == 12:
    LY_TO = date(TODAY.year - 1, 12, 31)
else:
    LY_TO = date(TODAY.year - 1, TODAY.month + 1, 1) - timedelta(days=1)
# Tramo extra de LY B2B (5 semanas después de LY_TO) SOLO para el YoY de las semanas
# proyectadas de "Semanas GD/RI" del Tracker, que llegan hasta 4 semanas adelante y
# pueden caer en el mes siguiente. Va en claves aparte (b2b_*_ly_ext) para no cambiar
# el LY que usan las demás vistas (totales de mes / año).
LY_EXT_FROM = LY_TO + timedelta(days=1)
LY_EXT_TO   = LY_TO + timedelta(days=35)
# Lo mismo para el Run Rate B2B: agg_b2b_budget recorta al año calendario, y en diciembre las semanas
# proyectadas caen en enero. Los primeros días del año que viene (hasta YESTERDAY + 35) van en claves aparte
# (b2b_runrate_*_ext), que solo lee "Semanas GD/RI": b2b_runrate_* no cambia para el resto de las vistas.
RR_EXT_TO   = YESTERDAY + timedelta(days=35)
# Tramos del AÑO FISCAL que no cubren Actuals (desde ACTUALS_FROM) ni LY (LY_FROM..LY_TO), SOLO
# para el gráfico de 12 meses de la portada del Flow: actuals abr-dic cuando estamos en ene-mar, y
# el LY que falte (p.ej. nov-dic del año pasado). Van en claves aparte (actuals_fy_rest /
# actuals_ly_fy_rest, mensuales) para no cambiar lo que leen las demás vistas. Ver fy_rest.py.
ACT_FY_REST_RANGES = actuals_fy_rest_ranges(TODAY, ACTUALS_FROM)
LY_FY_REST_RANGES  = ly_fy_rest_ranges(TODAY, LY_FROM, LY_TO, ACTUALS_FROM, YESTERDAY)

# Nombres de mes en español — budget incluye todos los meses ene->actual
MESES_ES = {
    1:'Enero', 2:'Febrero', 3:'Marzo', 4:'Abril',
    5:'Mayo', 6:'Junio', 7:'Julio', 8:'Agosto',
    9:'Septiembre', 10:'Octubre', 11:'Noviembre', 12:'Diciembre'
}
YEAR_BUDGET      = TODAY.strftime("%y")                          # '26'
YEAR_BUDGET_NEXT = str((TODAY.year + 1) % 100).zfill(2)         # '27'

print(f"[{TODAY}]  Actuals: {ACTUALS_FROM}->{YESTERDAY}  |  LY: {LY_FROM}->{LY_TO}  |  Budget FY: {YEAR_BUDGET}/{YEAR_BUDGET_NEXT}")

# ==============================================================================
# 2) CONEXIÓN AL DATALAKE
# ==============================================================================

load_dotenv(RUTA_ENV)
DB_USER     = os.getenv("USER")
DB_PASSWORD = os.getenv("PASSWORD")


def conectar():
    if DATALAKE_HOST:
        from trino.dbapi import connect
        from trino.auth import BasicAuthentication
        return connect(host=DATALAKE_HOST, port=443, http_scheme="https", user=DB_USER,
                       auth=BasicAuthentication(DB_USER, DB_PASSWORD), catalog="data")
    import pyodbc
    return pyodbc.connect(
        f"DSN={DSN_NAME};UID={DB_USER};PWD={DB_PASSWORD};",
        autocommit=True
    )


# ==============================================================================
# 3) QUERIES
# ==============================================================================

COLS_ACTUALS = [
    "fecha", "pais", "productooriginal", "channel", "partner", "viaje",
    "account_type", "region", "tier", "canal",
    "orders", "gross_bookings", "net_revenues", "fvm"
]


def build_actuals_query(date_from: date, date_to: date, por_transaccion: bool = False) -> str:
    # por_transaccion=True agrega transaction_code (tx) a la apertura: lo usa FVM Negativo para
    # evaluar el FVM de cada transacción. El default deja la query del Daily intacta.
    tx_col   = "\n    t.transaction_code AS tx," if por_transaccion else ""
    tx_out   = " tx," if por_transaccion else ""
    group_by = "1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11" if por_transaccion else "1, 2, 3, 4, 5, 6, 7, 8, 9, 10"
    return f"""
WITH base AS (
SELECT
    t.confirmation_date AS fecha,{tx_col}
    CASE
        WHEN t.country_code IN ('MX','BR','CO','AR','EC','PE','CL','US') THEN
            CASE t.country_code
                WHEN 'MX' THEN 'Mexico'    WHEN 'BR' THEN 'Brasil'
                WHEN 'CO' THEN 'Colombia'  WHEN 'AR' THEN 'Argentina'
                WHEN 'EC' THEN 'Ecuador'   WHEN 'PE' THEN 'Peru'
                WHEN 'CL' THEN 'Chile'     WHEN 'US' THEN 'USA'
            END
        ELSE 'Other Countries'
    END AS pais,
    CASE
        WHEN t.purchase_type IN ('Vuelos','Bundles','Escapadas','Carrito')
          AND p.product_type = 'Asistencia al viajero'
          AND p.attach_stage = 'CHECKOUT'                     THEN 'Insurance'
        WHEN t.purchase_type = 'Actividades'                 THEN 'Dest. Serv.'
        WHEN t.purchase_type = 'Alquileres'                  THEN 'Vacation Rentals'
        WHEN t.purchase_type = 'Asistencia al viajero'       THEN 'Insurance'
        WHEN t.purchase_type = 'Autos'                       THEN 'Cars'
        WHEN t.purchase_type IN ('Carrito','Bundles')        THEN 'Packages General'
        WHEN t.purchase_type = 'Hoteles'                     THEN 'Hotels'
        WHEN t.purchase_type IN (
            'Traslados','Circuito','Servicios en Destino')   THEN 'Dest. Serv.'
        WHEN t.purchase_type = 'Vuelos'                      THEN 'Flights'
        ELSE t.purchase_type
    END AS productooriginal,
    t.channel AS channel,
    CASE
        WHEN t.channel = 'affiliate-livelo-api'
          AND t.purchase_type = 'Hoteles' THEN 'livelo-api-hoteles'
        ELSE COALESCE(di.partner_homologado_2, t.partner_data_id)
    END AS partner,
    CASE
        WHEN p.trip_type = 'Nac' THEN 'Domestic'
        WHEN p.trip_type = 'Int' THEN 'International'
        ELSE p.trip_type
    END AS viaje,
    COALESCE(di.stage, 'Unknown') AS account_type,
    COALESCE(di.region, 'Unknown') AS region,
    COALESCE(di.estatus_tier, 'Unknown') AS tier,
    -- canal de venta (filtro Canal del Daily B2B2C, 2026-11-23): Daily_Dashboard/canal_rules.py
    {CANAL_B2B2C_SQL} AS canal,
    COUNT(DISTINCT t.transaction_code) AS orders,
    SUM(CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
              AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
             THEN 0 ELSE pnl.gb_without_distorted_taxes_usd END) AS gross_bookings,

    /* ── Net Revenues ─────────────────────────────────────── */
    SUM(pnl.commission_net_usd)
    + SUM(pnl.fee_net_usd + pnl.coi_interest_usd
          - CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                  AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
                 THEN pnl.fee_net_usd + pnl.coi_interest_usd ELSE 0 END)
    - SUM(CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
               THEN 0 ELSE pnl.discounts_net_usd END)
    + SUM(pnl.backend_air_usd + pnl.backend_non_air_usd)
    + SUM(pnl.discounts_mkt_funds_usd + pnl.media_revenue_usd
          - pnl.mkt_fee_cost_cmr_usd + pnl.fee_income_mkt_cmr_usd)
    - SUM(pnl.cancellations_usd)
    + SUM(pnl.breakage_revenue_usd)
    + SUM(CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
               THEN CASE WHEN t.confirmation_date < DATE('2026-06-01')
                         THEN pnl.gb_without_distorted_taxes_usd * 0.0695
                         ELSE pnl.gb_without_distorted_taxes_usd * 0.0635 END
               ELSE 0 END)
    + SUM(pnl.revenue_taxes_usd)
    + SUM(pnl.other_incentives_air_usd + pnl.other_incentives_non_air_usd)
    AS net_revenues,

    /* ── FVM ──────────────────────────────────────────────── */
    SUM(pnl.commission_net_usd)
    + SUM(pnl.fee_net_usd + pnl.coi_interest_usd
          - CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                  AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
                 THEN pnl.fee_net_usd + pnl.coi_interest_usd ELSE 0 END)
    - SUM(CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
               THEN 0 ELSE pnl.discounts_net_usd END)
    + SUM(pnl.backend_air_usd + pnl.backend_non_air_usd)
    + SUM(pnl.discounts_mkt_funds_usd + pnl.media_revenue_usd
          - pnl.mkt_fee_cost_cmr_usd + pnl.fee_income_mkt_cmr_usd)
    - SUM(pnl.cancellations_usd)
    + SUM(pnl.breakage_revenue_usd)
    + SUM(CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
               THEN CASE WHEN t.confirmation_date < DATE('2026-06-01')
                         THEN pnl.gb_without_distorted_taxes_usd * 0.0695
                         ELSE pnl.gb_without_distorted_taxes_usd * 0.0635 END
               ELSE 0 END)
    + SUM(pnl.revenue_taxes_usd)
    + SUM(pnl.other_incentives_air_usd + pnl.other_incentives_non_air_usd)
    - SUM(pnl.coi_usd)
    - SUM(pnl.ccp_usd)
    - SUM(pnl.mkt_cost_net_usd)
    + SUM(pnl.errors_usd)
    + SUM(ott_usd)
    + SUM(pnl.customer_claims_usd)
    + SUM(pnl.loyalty_usd) * 0
    + SUM(CASE WHEN t.country_code = 'MX'
               THEN pnl.gb_without_distorted_taxes_usd * -0.004
               ELSE pnl.Customer_service_usd END)
    + SUM(pnl.vendor_commission_usd)
    + SUM(pnl.revenue_sharing_usd)
    + SUM(CASE WHEN t.country_code = 'BR'
               THEN pnl.gb_without_distorted_taxes_usd * -0.0057
               ELSE pnl.gb_without_distorted_taxes_usd * -0.0054 END)
    + SUM(pnl.dif_fx_usd    + pnl.dif_fx_air_usd)
    + SUM(pnl.currency_hedge_usd + pnl.currency_hedge_air_usd)
    + SUM(pnl.financial_result_usd)
    AS FVM_Base,

    /* ── componentes para profit sharing (capa with_ps) ───── */
    SUM(pnl.breakage_revenue_usd)                                        AS breakage_revenue,
    SUM(pnl.other_incentives_air_usd + pnl.other_incentives_non_air_usd) AS other_incentives,
    SUM(pnl.backend_air_usd + pnl.backend_non_air_usd)                   AS back_end_incentives,
    SUM(pnl.financial_result_usd)                                        AS efecto_financiero,
    SUM(pnl.dif_fx_usd + pnl.dif_fx_air_usd)                             AS dif_fx,
    SUM(pnl.currency_hedge_usd + pnl.currency_hedge_air_usd)             AS currency_hedge,
    SUM(pnl.vendor_commission_usd)                                       AS channel_expenses,
    /* para FVM ex COI BR (en FVM_Base entra como -coi) */
    SUM(pnl.coi_usd)                                                     AS coi

FROM data.analytics.bi_pnlop_fact_current_model pnl
JOIN data.analytics.bi_transactional_fact_products p
    ON CAST(p.product_id AS varchar) = CAST(pnl.product_id AS varchar)
JOIN data.analytics.bi_transactional_fact_transactions t
    ON t.transaction_code = p.transaction_code
LEFT JOIN (
    SELECT
        partner_id,
        MAX(partner_homologado_2) AS partner_homologado_2,
        MAX(stage)                AS stage,
        MAX(region)               AS region,
        MAX(estatus_tier)         AS estatus_tier
    FROM raw.comdev_cartera_b2b2c_historic
    WHERE partner_id IS NOT NULL AND LOWER(is_current) = 'true'
    GROUP BY partner_id
) di ON di.partner_id = t.partner_data_id

WHERE pnl.date_reservation_year_month >= '2023-01'
  AND p.reservation_year_month >= CAST('2023-01-01' AS DATE)
  AND t.reservation_year_month >= CAST('2023-01-01' AS DATE)
  AND t.confirmation_date >= DATE('{date_from}')
  AND t.confirmation_date <= DATE('{date_to}')
  AND p.is_confirmed_flg = 1
  AND t.line_of_business = 'B2B2C'
  -- Solo partners de la cartera de ComDev: afuera los partner_data_id sin cartera (códigos de
  -- agencia B2B AG.../AP..., KMV, demos; ~USD 8k NR FY27). Decisión de Gregorio 2026-10-14.
  -- Mismo filtro en P&L_Managerial/actuals_gestional_upload.py:build_b2b2c_query.
  AND di.partner_id IS NOT NULL
GROUP BY {group_by}
),

with_ps AS (
  SELECT
    *,
    CASE WHEN LOWER(partner) LIKE '%banco%chile%'
         THEN FVM_Base * -0.55 ELSE 0 END AS profit_sharing_banco_chile,
    CASE
      WHEN LOWER(partner) LIKE '%turismocity%' AND pais = 'Argentina'
        THEN CASE
          WHEN productooriginal IN ('Flights','Hotels')
            THEN -FVM_Base + gross_bookings * 0.015
          WHEN productooriginal = 'Packages General' AND viaje = 'International'
            THEN FVM_Base * -0.55
          WHEN productooriginal = 'Packages General' AND viaje = 'Domestic'
            THEN FVM_Base * -0.50
          ELSE 0
        END
      ELSE 0
    END AS profit_sharing_turismocity,
    /* Viajes Naranja. Hasta 2026-11-30: EBIT Sharing (base - 2,2% GB de costos fijos) + efecto financiero
       extra (-5,5% GB Domestic por cuotas transferidas a plazo, +0,452% GB por 15 días de facturación).
       Desde 2026-12-01: Profit Sharing sin el 2,2% y sin efecto financiero extra (el COI nuevo viene en
       current model). Mismo corte en P&L_Managerial/actuals_gestional_upload.py y pipeline_b2b2c.sql. */
    CASE WHEN LOWER(partner) LIKE '%viajes%naranja%'
         THEN (FVM_Base - breakage_revenue - other_incentives - back_end_incentives
               - efecto_financiero - dif_fx - currency_hedge
               - CASE WHEN fecha < DATE '2026-12-01' THEN gross_bookings * 0.022 ELSE 0 END) * -0.50
         ELSE 0 END AS profit_sharing_naranja,
    CASE WHEN LOWER(partner) LIKE '%viajes%naranja%' AND fecha < DATE '2026-12-01'
         THEN CASE WHEN viaje = 'Domestic' THEN gross_bookings * -0.055 ELSE 0 END
              + gross_bookings * 0.00452
         ELSE 0 END AS efecto_fin_naranja,
    /* Banco de Chile: channel expenses = GB * 0.5% en lugar de vendor_commission */
    CASE WHEN LOWER(partner) LIKE '%banco%chile%'
         THEN gross_bookings * 0.005 - channel_expenses
         ELSE 0 END AS channel_expenses_delta
  FROM base
)

SELECT
    fecha,{tx_out} pais, productooriginal, channel, partner, viaje, account_type, region, tier, canal,
    orders,
    gross_bookings,
    net_revenues,
    FVM_Base
      + profit_sharing_banco_chile
      + profit_sharing_turismocity
      + profit_sharing_naranja
      + efecto_fin_naranja
      + channel_expenses_delta    AS fvm,
    -- COI + efecto financiero de Brasil tal como entran en el FVM: clean_actuals arma la fila RG con -coi_fin_br
    CASE WHEN pais = 'Brasil' THEN efecto_financiero - coi ELSE 0 END AS coi_fin_br
FROM with_ps
"""


BUDGET_QUERY = """
SELECT * FROM raw.b2b_budget_gd
WHERE lob_canal IN ('B2B2C-ON', 'B2B2C-OFF', 'B2B2C-CALL CENTER')
"""

# Stage/tier para budget: join por partner_homologado_2 (igual que la query de KRs).
# El tier es por partner x PAIS (Latam es Tier-1 en Brasil/Chile y Tier-3 en AR/CO):
# se agrupa tambien por country para que _map_tier joinee por (partner, pais).
CARTERA_QUERY = """
SELECT partner_homologado_2, country, MAX(stage) AS stage, MAX(estatus_tier) AS estatus_tier
FROM raw.comdev_cartera_b2b2c_historic
WHERE partner_homologado_2 IS NOT NULL
  AND LOWER(is_current) = 'true'
GROUP BY partner_homologado_2, country
"""

# Director por partner B2B2C (farm_director; si no hay, hunt_director). Por partner_id para poder elegir el
# mas frecuente cuando un partner_homologado_2 tiene mas de un farm_director.
DIRECTORES_B2B2C_QUERY = """
SELECT partner_homologado_2, farm_director, hunt_director
FROM raw.comdev_cartera_b2b2c_historic
WHERE partner_homologado_2 IS NOT NULL
  AND LOWER(is_current) = 'true'
"""

def build_b2b2c_director_map(df: pd.DataFrame) -> dict:
    """{partner (strip+lower): director}. Gana farm_director (el mas frecuente si hay varios, empate = orden
    alfabetico); sin farm, hunt_director; sin ninguno, 'Sin director'. Misma clave que cartera_map."""
    out = {}
    for part, g in df.groupby(df["partner_homologado_2"].astype(str).str.strip().str.lower()):
        d = "Sin director"
        for col in ("farm_director", "hunt_director"):
            v = g[col].dropna().astype(str).str.strip()
            v = v[(v != "") & (~v.str.upper().isin(["TBD", "TEST", "NONE", "NAN"]))]
            if not v.empty:
                cnt = v.value_counts()
                d = sorted(cnt[cnt == cnt.max()].index)[0]
                break
        out[part] = d
    return out

B2B_BUDGET_GD_QUERY = """
SELECT * FROM raw.b2b_budget_gd
WHERE lob_canal IN ('B2B-MAY', 'B2B-MIN', 'API', 'HTML')
"""

B2B_BUDGET_RI_QUERY = """
SELECT * FROM raw.b2b_budget_ri
WHERE lob_canal IN ('B2B-MAY', 'B2B-MIN', 'API', 'HTML')
"""

# 'B2B2C' a secas (partner TBD del RR del 20/11) se lee como B2B2C-ON: b2b_lob_rules.py (Diego, 2026-11-25)
B2B2C_RR_QUERY = f"""
SELECT * FROM raw.b2brr_gd
WHERE {B2B2C_LOB_IN}
"""
B2B_RR_GD_QUERY = """
SELECT * FROM raw.b2brr_gd
WHERE lob_canal IN ('B2B-MAY', 'B2B-MIN', 'API', 'HTML')
"""
B2B_RR_RI_QUERY = """
SELECT * FROM raw.b2brr_ri
WHERE lob_canal IN ('B2B-MAY', 'B2B-MIN', 'API', 'HTML')
"""

# Last Run Rate (2026-11-25): la ronda anterior del Run Rate, mismo formato que raw.b2brr_*.
# Goal "Last Run Rate" del Daily (B2B y B2B2C, GD y RI). Sin datos -> claves vacías, no corta.
B2B2C_LRR_QUERY = B2B2C_RR_QUERY.replace("raw.b2brr_gd", "raw.b2blrr_gd")
B2B_LRR_GD_QUERY = B2B_RR_GD_QUERY.replace("raw.b2brr_gd", "raw.b2blrr_gd")
B2B_LRR_RI_QUERY = B2B_RR_RI_QUERY.replace("raw.b2brr_ri", "raw.b2blrr_ri")

LOB_CANAL_DIAG_QUERY = f"""
SELECT lob_canal, COUNT(*) AS n,
       SUM(CAST(net_revenue AS DOUBLE)) AS nr_sum,
       SUM(CAST(gross_bookings AS DOUBLE)) AS gb_sum
FROM raw.b2b_budget_gd
WHERE SUBSTR(fecha, 7, 2) IN ('{YEAR_BUDGET}', '{YEAR_BUDGET_NEXT}')
GROUP BY lob_canal ORDER BY lob_canal
"""

# ── B2B ───────────────────────────────────────────────────────────────────────
CORE_PAISES = {'Brasil', 'Mexico', 'Other Countries'}
COLS_B2B    = ["fecha", "pais", "producto_original", "parent_channel", "viaje", "product_type",
               "orders", "gross_bookings", "net_revenue", "fvm"]

_B2B_CONECTORES_CTE = """
WITH conectores AS (""" + CONECTORES_CTE_BODY + """
),
dir_cartera AS (
    -- Director del KAM de cada agencia (foto mas reciente de la cartera B2B de ComDev).
    -- TBD / TEST / vacio = 'Sin director'. agency_code es unico: el join no multiplica filas.
    SELECT agency_code,
           MAX(CASE WHEN director IS NULL OR TRIM(director) = '' OR UPPER(TRIM(director)) IN ('TBD','TEST')
                    THEN 'Sin director' ELSE TRIM(director) END) AS director
    FROM data.lake.cartera_b2b
    WHERE partition_date = (SELECT MAX(partition_date) FROM data.lake.cartera_b2b)
    GROUP BY 1
),
"""

_B2B_PNL_FILTERED_CTE = """
pnl_filtered AS (
    SELECT * FROM data.analytics.bi_pnlop_fact_current_model
    WHERE line_of_business = 'B2B'
      AND date_reservation_year_month > '2024-01'
),
"""

# Factores de 5 decimales, usados por la query RI (divide todo por confirmation_gradient)
_COUNTRY_FACTORS_RI = """
country_factors AS (
    SELECT pais_key, channel_key, producto_key, country_factor
    FROM (VALUES
        ('BR','API','Hoteles',1.00000),('MX','API','Hoteles',1.00000),
        ('O','API','Hoteles',1.11000),('AR','API','Hoteles',0.76244),
        ('CO','API','Hoteles',0.80000),('CL','API','Hoteles',0.22390),
        ('PE','API','Hoteles',1.00000),('EC','API','Hoteles',1.00000),
        ('BR','Agencias afiliadas','Hoteles',0.95877),('MX','Agencias afiliadas','Hoteles',0.87797),
        ('O','Agencias afiliadas','Hoteles',0.73548),('AR','Agencias afiliadas','Hoteles',0.90000),
        ('CO','Agencias afiliadas','Hoteles',0.76838),('CL','Agencias afiliadas','Hoteles',0.87727),
        ('PE','Agencias afiliadas','Hoteles',0.89484),('EC','Agencias afiliadas','Hoteles',0.91167),
        ('BR','Agencias afiliadas','Carrito',0.99220),('MX','Agencias afiliadas','Carrito',0.89815),
        ('O','Agencias afiliadas','Carrito',1.00000),('AR','Agencias afiliadas','Carrito',0.96483),
        ('CO','Agencias afiliadas','Carrito',0.95359),('CL','Agencias afiliadas','Carrito',0.98558),
        ('PE','Agencias afiliadas','Carrito',0.99501),('EC','Agencias afiliadas','Carrito',0.79376),
        ('BR','Agencias afiliadas','Vuelos',1.00000),('MX','Agencias afiliadas','Vuelos',0.94733),
        ('O','Agencias afiliadas','Vuelos',1.00000),('AR','Agencias afiliadas','Vuelos',0.96537),
        ('CO','Agencias afiliadas','Vuelos',0.99966),('CL','Agencias afiliadas','Vuelos',1.00000),
        ('PE','Agencias afiliadas','Vuelos',1.00000),('EC','Agencias afiliadas','Vuelos',1.00000),
        ('BR','Agencias afiliadas','Actividades',0.91233),('MX','Agencias afiliadas','Actividades',0.95807),
        ('O','Agencias afiliadas','Actividades',1.00000),('AR','Agencias afiliadas','Actividades',0.96810),
        ('CO','Agencias afiliadas','Actividades',0.96395),('CL','Agencias afiliadas','Actividades',1.00000),
        ('PE','Agencias afiliadas','Actividades',1.00000),('EC','Agencias afiliadas','Actividades',1.00000),
        ('BR','Agencias afiliadas','Asistencia al viajero',1.00000),
        ('MX','Agencias afiliadas','Asistencia al viajero',1.00000),
        ('O','Agencias afiliadas','Asistencia al viajero',1.00000),
        ('AR','Agencias afiliadas','Asistencia al viajero',0.90533),
        ('CO','Agencias afiliadas','Asistencia al viajero',1.00000),
        ('CL','Agencias afiliadas','Asistencia al viajero',1.00000),
        ('PE','Agencias afiliadas','Asistencia al viajero',1.00000),
        ('EC','Agencias afiliadas','Asistencia al viajero',1.00000),
        ('BR','Agencias afiliadas','Autos',0.81590),('MX','Agencias afiliadas','Autos',0.83090),
        ('O','Agencias afiliadas','Autos',1.00000),('AR','Agencias afiliadas','Autos',0.91091),
        ('CO','Agencias afiliadas','Autos',0.88923),('CL','Agencias afiliadas','Autos',0.55251),
        ('PE','Agencias afiliadas','Autos',0.93104),('EC','Agencias afiliadas','Autos',1.00000)
    ) AS t(pais_key, channel_key, producto_key, country_factor)
),
"""

# Factores de 6 decimales, usados por la query GD (NO divide por confirmation_gradient)
_COUNTRY_FACTORS_GD = """
country_factors AS (
    SELECT pais_key, channel_key, producto_key, country_factor
    FROM (VALUES
        ('BR','API','Hoteles',1.000000),('MX','API','Hoteles',1.000000),
        ('O','API','Hoteles',1.110000),('AR','API','Hoteles',0.761148),
        ('CO','API','Hoteles',0.800000),('CL','API','Hoteles',0.217122),
        ('PE','API','Hoteles',1.000000),('EC','API','Hoteles',1.000000),
        ('BR','Agencias afiliadas','Hoteles',0.958768),('MX','Agencias afiliadas','Hoteles',0.877965),
        ('O','Agencias afiliadas','Hoteles',0.735475),('AR','Agencias afiliadas','Hoteles',0.900000),
        ('CO','Agencias afiliadas','Hoteles',0.768379),('CL','Agencias afiliadas','Hoteles',0.877266),
        ('PE','Agencias afiliadas','Hoteles',0.894839),('EC','Agencias afiliadas','Hoteles',0.911666),
        ('BR','Agencias afiliadas','Carrito',0.992196),('MX','Agencias afiliadas','Carrito',0.898147),
        ('O','Agencias afiliadas','Carrito',1.000000),('AR','Agencias afiliadas','Carrito',0.964833),
        ('CO','Agencias afiliadas','Carrito',0.953590),('CL','Agencias afiliadas','Carrito',0.985575),
        ('PE','Agencias afiliadas','Carrito',0.995007),('EC','Agencias afiliadas','Carrito',0.793758),
        ('BR','Agencias afiliadas','Vuelos',1.000000),('MX','Agencias afiliadas','Vuelos',0.947329),
        ('O','Agencias afiliadas','Vuelos',1.000000),('AR','Agencias afiliadas','Vuelos',0.965374),
        ('CO','Agencias afiliadas','Vuelos',0.999665),('CL','Agencias afiliadas','Vuelos',1.000000),
        ('PE','Agencias afiliadas','Vuelos',1.000000),('EC','Agencias afiliadas','Vuelos',1.000000),
        ('BR','Agencias afiliadas','Actividades',0.912335),('MX','Agencias afiliadas','Actividades',0.958075),
        ('O','Agencias afiliadas','Actividades',1.000000),('AR','Agencias afiliadas','Actividades',0.968103),
        ('CO','Agencias afiliadas','Actividades',0.963957),('CL','Agencias afiliadas','Actividades',1.000000),
        ('PE','Agencias afiliadas','Actividades',1.000000),('EC','Agencias afiliadas','Actividades',1.000000),
        ('BR','Agencias afiliadas','Asistencia al viajero',1.000000),
        ('MX','Agencias afiliadas','Asistencia al viajero',1.000000),
        ('O','Agencias afiliadas','Asistencia al viajero',1.000000),
        ('AR','Agencias afiliadas','Asistencia al viajero',0.905338),
        ('CO','Agencias afiliadas','Asistencia al viajero',1.000000),
        ('CL','Agencias afiliadas','Asistencia al viajero',1.000000),
        ('PE','Agencias afiliadas','Asistencia al viajero',1.000000),
        ('EC','Agencias afiliadas','Asistencia al viajero',1.000000),
        ('BR','Agencias afiliadas','Autos',0.815906),('MX','Agencias afiliadas','Autos',0.830909),
        ('O','Agencias afiliadas','Autos',1.000000),('AR','Agencias afiliadas','Autos',0.910915),
        ('CO','Agencias afiliadas','Autos',0.889231),('CL','Agencias afiliadas','Autos',0.552513),
        ('PE','Agencias afiliadas','Autos',0.931042),('EC','Agencias afiliadas','Autos',1.000000)
    ) AS t(pais_key, channel_key, producto_key, country_factor)
),
"""

_B2B_CTEs_RI = _B2B_CONECTORES_CTE + _COUNTRY_FACTORS_RI + _B2B_PNL_FILTERED_CTE
_B2B_CTEs_GD = _B2B_CONECTORES_CTE + _COUNTRY_FACTORS_GD + _B2B_PNL_FILTERED_CTE

_B2B_PAIS_CASE = """
        CASE
            WHEN fh.partner_id IN ('AP12142','AP12961','AP12767','AP12539','AP12792',
                'AP12149','AP12148','AG00015606','AP13029','AP13030',
                'AP13091','AP13104','AG00015611') THEN 'Paraguay'
            WHEN fh.partner_id IN ('AP13248','AP13422') OR fh.country_code = 'CL' THEN 'Chile'
            WHEN fh.country_code IN ('MX','BR','CO','AR','EC','PE','UY') THEN
                CASE fh.country_code
                    WHEN 'MX' THEN 'Mexico' WHEN 'BR' THEN 'Brasil'
                    WHEN 'CO' THEN 'Colombia' WHEN 'AR' THEN 'Argentina'
                    WHEN 'EC' THEN 'Ecuador' WHEN 'PE' THEN 'Peru'
                    WHEN 'UY' THEN 'Uruguay'
                END
            ELSE 'Other Countries'
        END AS pais,"""

# KR Global B2B API (H2 FY27) que salen del Datalake -> daily_b2b2c_data.json "okr_globales_hoteles"
# -> okr_builder.py (el target sigue en Input_OKR). Alcance: canal API, Hoteles, gestion date, GB > 0.
# País del partner (POS): "Hoteles Directos vendidos destino LATAM" va solo con "Other Countries" (misma regla
# que _B2B_PAIS_CASE; 2026-10-23, su target se armó así); "% Hoteles Directos vendidos destino Globales" va con
# TODOS los países desde 2026-10-30 (el POS no es solo Globales); el resto del KR Global B2B API es todo API.
# Hotel directo = hotel_contract_type 'Directo' (gateways PAM / OMB / HSI) vs 'Proveedor' (EXP, HBG...).
# "Destino LATAM / Globales" = destino del hotel (is_latam_destination), no el país del partner.
#   dir_latam: hoteles distintos directos con destino LATAM          -> KR "Hoteles Directos vendidos destino LATAM"
#   dir_glob / tot_glob: directos / todos (directos + indirectos) los hoteles destino no LATAM
#                                                                     -> KR "% Hoteles Directos vendidos destino Globales"
OKR_GLOBALES_FROM = date(2026, 10, 1)   # arranque del H2 FY27
_GLOBALES_PAIS_EXPR = _B2B_PAIS_CASE.strip().rsplit("AS pais", 1)[0]
OKR_GLOBALES_HOTELES_QUERY = f"""
SELECT date_format(fh.gestion_date, '%Y-%m') AS ym,
    COUNT(DISTINCT CASE WHEN p.hotel_contract_type = 'Directo' AND p.is_latam_destination
                         AND {_GLOBALES_PAIS_EXPR} = 'Other Countries'                     THEN p.hotel_despegar_id END) AS dir_latam,
    COUNT(DISTINCT CASE WHEN p.hotel_contract_type = 'Directo' AND NOT p.is_latam_destination THEN p.hotel_despegar_id END) AS dir_glob,
    COUNT(DISTINCT CASE WHEN NOT p.is_latam_destination THEN p.hotel_despegar_id END)                                       AS tot_glob
FROM data.analytics.bi_sales_fact_sales_recognition fh
JOIN data.analytics.bi_transactional_fact_products p
    ON fh.product_id = p.product_id
    AND p.reservation_year_month >= CAST('{date(OKR_GLOBALES_FROM.year - 1, OKR_GLOBALES_FROM.month, 1)}' AS DATE)
WHERE fh.gestion_date >= CAST('{OKR_GLOBALES_FROM}' AS DATE)
    AND fh.gestion_date <= CAST('{YESTERDAY}' AS DATE)
    AND fh.partition_period > '2024-01-01'
    AND fh.line_of_business_code = 'B2B'
    AND fh.lob_gestion IN ('stg__sales_b2bnohoteldo','stg_sales__b2bhoteldo')
    AND fh.parent_channel = 'API'
    AND fh.buy_type_code = 'Hoteles'
    AND fh.gestion_gb * fh.confirmation_gradient > 0
GROUP BY 1
ORDER BY 1
"""

# Misma base que arriba, pero en GROSS BOOKINGS (vista "por GB" del KR "% Hoteles Directos vendidos destino Globales", 2026-11-04):
#   gb_dir_glob: GB de los gateways PAM + OMB + HSI con destino NO LATAM
#   gb_tot_glob: GB de TODO el inventario (directo y no directo) con destino NO LATAM
# GB = gestion_gb * confirmation_gradient, SIN el filtro "> 0" del conteo de hoteles (suma neta, como el GB del resto del tablero).
# Todos los países de venta (POS) y todos los destinos globales: no se restringe a países donde hay inventario PAM.
OKR_GLOBALES_GB_QUERY = f"""
SELECT date_format(fh.gestion_date, '%Y-%m') AS ym,
    SUM(CASE WHEN NOT p.is_latam_destination AND fh.gateway_code IN ('PAM', 'OMB', 'HSI')
             THEN fh.gestion_gb * fh.confirmation_gradient END) AS gb_dir_glob,
    SUM(CASE WHEN NOT p.is_latam_destination THEN fh.gestion_gb * fh.confirmation_gradient END) AS gb_tot_glob
FROM data.analytics.bi_sales_fact_sales_recognition fh
JOIN data.analytics.bi_transactional_fact_products p
    ON fh.product_id = p.product_id
    AND p.reservation_year_month >= CAST('{date(OKR_GLOBALES_FROM.year - 1, OKR_GLOBALES_FROM.month, 1)}' AS DATE)
WHERE fh.gestion_date >= CAST('{OKR_GLOBALES_FROM}' AS DATE)
    AND fh.gestion_date <= CAST('{YESTERDAY}' AS DATE)
    AND fh.partition_period > '2024-01-01'
    AND fh.line_of_business_code = 'B2B'
    AND fh.lob_gestion IN ('stg__sales_b2bnohoteldo','stg_sales__b2bhoteldo')
    AND fh.parent_channel = 'API'
    AND fh.buy_type_code = 'Hoteles'
GROUP BY 1
ORDER BY 1
"""

# KR Global B2B API "Price Competitiveness ex-Latam (Destino GL)" (H2 FY27) -> daily_b2b2c_data.json
# "okr_price_competitiveness" -> okr_builder.py (el target sigue en Input_OKR / GLOBALES_TARGET_DEFAULT).
# Es la línea "Adverso Latam V2" del dashboard Metabase 9043 (card 170301, sin filtros): % de adversidad
# ponderado por semana ISO (lun-dom), sobre la card 170299 copiada en adversidad_no_latam.sql. Solo hoteles
# dados de alta antes del 2026-10-01 (igual que la card). El POS lo pondera la query (peso_es_latam).
_ADVERSIDAD_SQL = (Path(__file__).resolve().parent / "adversidad_no_latam.sql").read_text(encoding="utf-8").strip().rstrip(";")
OKR_PRICE_COMP_QUERY = f"""
SELECT anio_semana,
    SUM(CASE WHEN fecha_creacion < DATE '2026-10-01' THEN peso_adverso_no_latam_b2b_v2 END) AS adverso,
    SUM(CASE WHEN fecha_creacion < DATE '2026-10-01' THEN peso_total_no_latam_b2b_v2 END)   AS total
FROM (
{_ADVERSIDAD_SQL}
) adv
GROUP BY 1
ORDER BY 1
"""

_B2B_PROD_CASE = """
        CASE
            WHEN fh.buy_type_code = 'Actividades'           THEN 'Dest. Serv.'
            WHEN fh.buy_type_code = 'Alquileres'            THEN 'Vacation Rentals'
            WHEN fh.buy_type_code = 'Asistencia al viajero' THEN 'Insurance'
            WHEN fh.buy_type_code = 'Autos'                 THEN 'Cars'
            WHEN fh.buy_type_code = 'Carrito'               THEN 'Packages General'
            WHEN fh.buy_type_code = 'Hoteles'               THEN 'Hotels'
            WHEN fh.buy_type_code = 'Traslados'             THEN 'Dest. Serv.'
            WHEN fh.buy_type_code = 'Vuelos'                THEN 'Flights'
            WHEN fh.buy_type_code = 'Circuito'              THEN 'Dest. Serv.'
            WHEN fh.buy_type_code = 'Servicios en Destino'  THEN 'Dest. Serv.'
            ELSE fh.buy_type_code
        END AS producto_original,"""

_B2B_COMPONENTS_RI = """
        SUM(fh.gestion_gb) AS gross_bookings,
        COUNT(DISTINCT t.transaction_code) AS orders,
        SUM((pnl.commission_net_usd / NULLIF(fh.confirmation_gradient,0))
            * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                   ELSE COALESCE(cf.country_factor,1.0) END) AS up_front_incentives,
        SUM(((pnl.fee_net_usd + pnl.coi_interest_usd) / NULLIF(fh.confirmation_gradient,0)
             - CASE
                 WHEN fh.parent_channel='Agencias afiliadas' AND fh.country_code='BR'
                      AND fh.buy_type_code='Carrito' AND p.product_type!='Vuelos'
                 THEN pr.net_commission_partner * pr.conversion_rate
                 WHEN fh.parent_channel='Agencias afiliadas' AND fh.country_code='BR'
                      AND fh.buy_type_code!='Vuelos' AND fh.buy_type_code!='Carrito'
                 THEN pnl.affiliates_usd / NULLIF(fh.confirmation_gradient,0)
                 ELSE 0 END)
            * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                   ELSE COALESCE(cf.country_factor,1.0) END) AS fees,
        -SUM((pnl.discounts_net_usd / NULLIF(fh.confirmation_gradient,0))
             * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                    ELSE COALESCE(cf.country_factor,1.0) END) AS commercial_discounts,
        SUM((pnl.other_incentives_air_usd + pnl.other_incentives_non_air_usd)
            / NULLIF(fh.confirmation_gradient,0)) AS other_incentives,
        SUM(pnl.revenue_taxes_usd / NULLIF(fh.confirmation_gradient,0)) AS revenue_tax,
        SUM((pnl.backend_air_usd + pnl.backend_non_air_usd) / NULLIF(fh.confirmation_gradient,0)) AS back_end_incentives,
""" + cancelaciones_sql("RI") + """,
        SUM(pnl.breakage_revenue_usd / NULLIF(fh.confirmation_gradient,0)) AS breakage_revenue,
        -SUM(pnl.loyalty_usd / NULLIF(fh.confirmation_gradient,0)) AS loyalty_usd,
        SUM((pnl.discounts_mkt_funds_usd + pnl.media_revenue_usd
             - pnl.mkt_fee_cost_cmr_usd + pnl.fee_income_mkt_cmr_usd)
            / NULLIF(fh.confirmation_gradient,0)) AS media_other_revenue,
        -SUM(CASE WHEN pr.installments IN (0, 1, null) THEN 0
                  ELSE pnl.coi_usd / NULLIF(fh.confirmation_gradient,0) END) AS cost_of_installments,
        -SUM(CASE WHEN fh.parent_channel='API' THEN 0
                  ELSE pnl.ccp_usd / NULLIF(fh.confirmation_gradient,0) END) AS credit_card_processing,
        SUM(CASE
                WHEN fh.parent_channel='API' THEN NULL
                WHEN fh.country_code='BR' AND fh.buy_type_code IN ('Carrito','Vuelos') AND p.product_type='Vuelos'
                THEN -(pr.net_commission_partner * pr.conversion_rate)
                WHEN fh.country_code='BR' AND fh.buy_type_code='Carrito' THEN 0
                ELSE -(pnl.affiliates_usd / NULLIF(fh.confirmation_gradient,0)) +
                     CASE WHEN fh.country_code='BR' AND fh.buy_type_code!='Vuelos'
                          THEN pnl.affiliates_usd / NULLIF(fh.confirmation_gradient,0) ELSE 0 END
            END
            * CASE WHEN fh.country_code='MX' AND fh.parent_channel='Agencias afiliadas'
                        AND fh.buy_type_code='Carrito' THEN 0.75 ELSE 1.0 END
        ) AS affiliates,
""" + third_party_api_sql("RI") + """,
        -SUM(pnl.mkt_cost_net_usd / NULLIF(fh.confirmation_gradient,0)) AS mkt_usd,
        SUM(pnl.errors_usd / NULLIF(fh.confirmation_gradient,0)) AS errors,
        SUM(pnl.ott_usd / NULLIF(fh.confirmation_gradient,0)) AS other_transactional_taxes,
        SUM(pnl.customer_claims_usd / NULLIF(fh.confirmation_gradient,0)) AS customer_claims,
        SUM(pnl.customer_service_usd / NULLIF(fh.confirmation_gradient,0)) AS customer_service,
        SUM(
            CASE
                WHEN fh.parent_channel = 'API' THEN 0
                WHEN t.country_code = 'BR'     THEN fh.gestion_gb * -0.0056
                ELSE                                fh.gestion_gb * -0.0053
            END
        ) AS frauds,
""" + efecto_financiero_sql("RI") + """,
        SUM((pnl.dif_fx_usd + pnl.dif_fx_air_usd) / NULLIF(fh.confirmation_gradient,0)) AS dif_fx,
        SUM((pnl.currency_hedge_usd + pnl.currency_hedge_air_usd) / NULLIF(fh.confirmation_gradient,0)) AS currency_hedge"""

# GD: NO divide por confirmation_gradient (usa fh.gestion_gb * fh.confirmation_gradient para GB),
# tasas de white_labels_api propias y sin el ajuste por cancelados (no hay join a current_state).
_B2B_COMPONENTS_GD = """
        SUM(fh.gestion_gb * fh.confirmation_gradient) AS gross_bookings,
        COUNT(DISTINCT t.transaction_code) AS orders,
        SUM(pnl.commission_net_usd
            * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                   ELSE COALESCE(cf.country_factor,1.0) END) AS up_front_incentives,
        SUM(((pnl.fee_net_usd + pnl.coi_interest_usd)
             - CASE
                 WHEN fh.parent_channel='Agencias afiliadas' AND fh.country_code='BR'
                      AND fh.buy_type_code='Carrito' AND p.product_type!='Vuelos'
                 THEN pr.net_commission_partner * pr.conversion_rate
                 WHEN fh.parent_channel='Agencias afiliadas' AND fh.country_code='BR'
                      AND fh.buy_type_code!='Vuelos' AND fh.buy_type_code!='Carrito'
                 THEN pnl.affiliates_usd
                 ELSE 0 END)
            * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                   ELSE COALESCE(cf.country_factor,1.0) END) AS fees,
        -SUM(pnl.discounts_net_usd
             * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                    ELSE COALESCE(cf.country_factor,1.0) END) AS commercial_discounts,
        SUM(pnl.other_incentives_air_usd + pnl.other_incentives_non_air_usd) AS other_incentives,
        SUM(pnl.revenue_taxes_usd) AS revenue_tax,
        SUM(pnl.backend_air_usd + pnl.backend_non_air_usd) AS back_end_incentives,
""" + cancelaciones_sql("GD") + """,
        SUM(pnl.breakage_revenue_usd) AS breakage_revenue,
        -SUM(pnl.loyalty_usd) AS loyalty_usd,
        SUM(pnl.discounts_mkt_funds_usd + pnl.media_revenue_usd
            - pnl.mkt_fee_cost_cmr_usd + pnl.fee_income_mkt_cmr_usd) AS media_other_revenue,
        -SUM(CASE WHEN pr.installments IN (0, 1, null) THEN 0 ELSE pnl.coi_usd END) AS cost_of_installments,
        -SUM(CASE WHEN fh.parent_channel='API' THEN 0 ELSE pnl.ccp_usd END) AS credit_card_processing,
        SUM(CASE
                WHEN fh.parent_channel='API' THEN NULL
                WHEN fh.country_code='BR' AND fh.buy_type_code IN ('Carrito','Vuelos') AND p.product_type='Vuelos'
                THEN -(pr.net_commission_partner * pr.conversion_rate)
                WHEN fh.country_code='BR' AND fh.buy_type_code='Carrito' THEN 0
                ELSE -pnl.affiliates_usd +
                     CASE WHEN fh.country_code='BR' AND fh.buy_type_code!='Vuelos'
                          THEN pnl.affiliates_usd ELSE 0 END
            END
            * CASE WHEN fh.country_code='MX' AND fh.parent_channel='Agencias afiliadas'
                        AND fh.buy_type_code='Carrito' THEN 0.75 ELSE 1.0 END
        ) AS affiliates,
""" + third_party_api_sql("GD") + """,
        -SUM(pnl.mkt_cost_net_usd) AS mkt_usd,
        SUM(pnl.errors_usd) AS errors,
        SUM(pnl.ott_usd) AS other_transactional_taxes,
        SUM(pnl.customer_claims_usd) AS customer_claims,
        SUM(pnl.customer_service_usd) AS customer_service,
        SUM(
            CASE
                WHEN fh.parent_channel = 'API' THEN 0
                WHEN t.country_code = 'BR'     THEN fh.gestion_gb * fh.confirmation_gradient * -0.0056
                ELSE                                fh.gestion_gb * fh.confirmation_gradient * -0.0053
            END
        ) AS frauds,
""" + efecto_financiero_sql("GD") + """,
        SUM(pnl.dif_fx_usd + pnl.dif_fx_air_usd) AS dif_fx,
        SUM(pnl.currency_hedge_usd + pnl.currency_hedge_air_usd) AS currency_hedge"""

_B2B_JOINS_RI = """
    FROM data.analytics.bi_sales_fact_sales_recognition fh
    LEFT JOIN country_factors cf
        ON CASE WHEN fh.country_code IN ('BR','MX','AR','CO','CL','PE','EC')
                THEN fh.country_code ELSE 'O' END = cf.pais_key
        AND fh.parent_channel = cf.channel_key
        AND CASE
               WHEN fh.buy_type_code='Alquileres' THEN 'Hoteles'
               WHEN fh.buy_type_code IN ('Traslados','Circuito','Servicios en Destino') THEN 'Actividades'
               WHEN fh.buy_type_code IN ('Hoteles','Carrito','Vuelos','Actividades',
                                          'Asistencia al viajero','Autos') THEN fh.buy_type_code
               ELSE NULL
           END = cf.producto_key
    LEFT JOIN pnl_filtered pnl ON fh.product_id = pnl.product_id
    LEFT JOIN data.analytics.bi_transactional_fact_products p
        ON fh.product_id = p.product_id
        AND p.reservation_year_month >= CAST('2024-01-01' AS DATE)
    LEFT JOIN data.analytics.bi_transactional_fact_transactions t
        ON CAST(pnl.transaction_code AS VARCHAR) = t.transaction_code
        AND t.reservation_year_month >= CAST('2024-01-01' AS DATE)
    LEFT JOIN data.lake.channels_bo_product pr
        ON pr.transaction_id = fh.origin_product_id
        AND pr.status = 'EMITTED'
        AND pr.payment_methods NOT IN ('AGENCY_ACCOUNT','CURRENT_ACCOUNT')
    LEFT JOIN data.lake.chewie_reservation cr
        ON CAST(fh.transaction_code AS VARCHAR) = cr.id
        AND cr.last_version = true
    LEFT JOIN data.analytics.bi_transactional_fact_products_current_state cs
        ON fh.product_id = cs.product_id
    LEFT JOIN conectores con ON fh.partner_id = con.ap_code
    LEFT JOIN dir_cartera dc ON fh.partner_id = dc.agency_code"""

# GD: sin join a current_state (la query GD no filtra cancelados)
_B2B_JOINS_GD = """
    FROM data.analytics.bi_sales_fact_sales_recognition fh
    LEFT JOIN country_factors cf
        ON CASE WHEN fh.country_code IN ('BR','MX','AR','CO','CL','PE','EC')
                THEN fh.country_code ELSE 'O' END = cf.pais_key
        AND fh.parent_channel = cf.channel_key
        AND CASE
               WHEN fh.buy_type_code='Alquileres' THEN 'Hoteles'
               WHEN fh.buy_type_code IN ('Traslados','Circuito','Servicios en Destino') THEN 'Actividades'
               WHEN fh.buy_type_code IN ('Hoteles','Carrito','Vuelos','Actividades',
                                          'Asistencia al viajero','Autos') THEN fh.buy_type_code
               ELSE NULL
           END = cf.producto_key
    LEFT JOIN pnl_filtered pnl ON fh.product_id = pnl.product_id
    LEFT JOIN data.analytics.bi_transactional_fact_products p
        ON fh.product_id = p.product_id
        AND p.reservation_year_month >= CAST('2024-01-01' AS DATE)
    LEFT JOIN data.analytics.bi_transactional_fact_transactions t
        ON CAST(pnl.transaction_code AS VARCHAR) = t.transaction_code
        AND t.reservation_year_month >= CAST('2024-01-01' AS DATE)
    LEFT JOIN data.lake.channels_bo_product pr
        ON pr.transaction_id = fh.origin_product_id
        AND pr.status = 'EMITTED'
        AND pr.payment_methods NOT IN ('AGENCY_ACCOUNT','CURRENT_ACCOUNT')
    LEFT JOIN data.lake.chewie_reservation cr
        ON CAST(fh.transaction_code AS VARCHAR) = cr.id
        AND cr.last_version = true
    LEFT JOIN conectores con ON fh.partner_id = con.ap_code
    LEFT JOIN dir_cartera dc ON fh.partner_id = dc.agency_code"""

_B2B_DIR_EXPR = "COALESCE(dc.director, 'Sin director')"

# Tickets dentro de Dest. Serv. (KR New Products Growth, switch "Dest. Serv. abierto" del Tracker, 2026-11-20): entradas
# a parques (destination_service_ticket_type: DISNEY / UNIVERSAL / SEAWORLD / BUSCH_GARDENS) y shows / entradas sueltas
# (destination_service_activity_type = 'TICKET'). Excursiones (TOUR), traslados y alquileres = 0. En el resto de los
# productos esos campos vienen NULL -> 0. En Packages General (Carrito) la marca sale del product_type (Disney / Universal /
# SeaWorld / Busch Gardens / Espectáculos), igual que en el budget (split_ds_ticket_budget): así ds_ticket es función de
# product_type y no abre grupos nuevos, que inflarían orders (COUNT DISTINCT por grupo + SUM; medido oct-2026: +0,4%).
_B2B_DS_TICKET_EXPR = ("CASE WHEN fh.buy_type_code = 'Carrito' THEN "
                       "CASE WHEN p.product_type IN ('Disney','Universal','SeaWorld','Busch Gardens') "
                       "OR p.product_type LIKE 'Espect%' THEN 1 ELSE 0 END "
                       "WHEN p.destination_service_ticket_type IS NOT NULL "
                       "OR p.destination_service_activity_type = 'TICKET' THEN 1 ELSE 0 END")

_B2B_GROUP_DIMS = """
        fh.parent_channel,
        CASE
            WHEN fh.partner_id IN ('AP12142','AP12961','AP12767','AP12539','AP12792',
                'AP12149','AP12148','AG00015606','AP13029','AP13030',
                'AP13091','AP13104','AG00015611') THEN 'Paraguay'
            WHEN fh.partner_id IN ('AP13248','AP13422') OR fh.country_code = 'CL' THEN 'Chile'
            WHEN fh.country_code IN ('MX','BR','CO','AR','EC','PE','UY') THEN
                CASE fh.country_code
                    WHEN 'MX' THEN 'Mexico' WHEN 'BR' THEN 'Brasil'
                    WHEN 'CO' THEN 'Colombia' WHEN 'AR' THEN 'Argentina'
                    WHEN 'EC' THEN 'Ecuador' WHEN 'PE' THEN 'Peru'
                    WHEN 'UY' THEN 'Uruguay'
                END
            ELSE 'Other Countries'
        END,
        CASE
            WHEN fh.buy_type_code='Actividades' THEN 'Dest. Serv.'
            WHEN fh.buy_type_code='Alquileres' THEN 'Vacation Rentals'
            WHEN fh.buy_type_code='Asistencia al viajero' THEN 'Insurance'
            WHEN fh.buy_type_code='Autos' THEN 'Cars'
            WHEN fh.buy_type_code='Carrito' THEN 'Packages General'
            WHEN fh.buy_type_code='Hoteles' THEN 'Hotels'
            WHEN fh.buy_type_code='Traslados' THEN 'Dest. Serv.'
            WHEN fh.buy_type_code='Vuelos' THEN 'Flights'
            WHEN fh.buy_type_code='Circuito' THEN 'Dest. Serv.'
            WHEN fh.buy_type_code='Servicios en Destino' THEN 'Dest. Serv.'
            ELSE fh.buy_type_code
        END,
        CASE WHEN fh.trip_type_code='Nac' THEN 'Domestic'
             WHEN fh.trip_type_code='Int' THEN 'International'
             ELSE fh.trip_type_code END,
        p.product_type,
        """ + _B2B_DS_TICKET_EXPR

_B2B_OUTER_SELECT_NR = """
    SUM(
        COALESCE(up_front_incentives,0) + COALESCE(fees,0) + COALESCE(commercial_discounts,0)
        + COALESCE(other_incentives,0) + COALESCE(revenue_tax,0) + COALESCE(back_end_incentives,0)
        + COALESCE(cancellations,0) + COALESCE(breakage_revenue,0)
        + COALESCE(loyalty_usd,0) + COALESCE(media_other_revenue,0)
    ) AS net_revenue"""

_B2B_OUTER_SELECT_FVM = """
    SUM(
        COALESCE(up_front_incentives,0) + COALESCE(fees,0) + COALESCE(commercial_discounts,0)
        + COALESCE(other_incentives,0) + COALESCE(revenue_tax,0) + COALESCE(back_end_incentives,0)
        + COALESCE(cancellations,0) + COALESCE(breakage_revenue,0)
        + COALESCE(loyalty_usd,0) + COALESCE(media_other_revenue,0)
        + COALESCE(cost_of_installments,0) + COALESCE(credit_card_processing,0)
        + COALESCE(affiliates,0) + COALESCE(white_labels_api,0)
        + COALESCE(mkt_usd,0) + COALESCE(errors,0) + COALESCE(other_transactional_taxes,0)
        + COALESCE(customer_claims,0) + COALESCE(customer_service,0) + COALESCE(frauds,0)
        + COALESCE(efecto_financiero,0) + COALESCE(dif_fx,0) + COALESCE(currency_hedge,0)
    ) AS fvm"""

# COI + efecto financiero de Brasil tal como entran en el FVM de arriba: clean_b2b arma la fila RG con -coi_fin_br
_B2B_OUTER_SELECT_COI_FIN_BR = """
    SUM(CASE WHEN pais = 'Brasil'
             THEN COALESCE(cost_of_installments,0) + COALESCE(efecto_financiero,0) ELSE 0 END) AS coi_fin_br"""


# WHERE de las queries B2B (compartidos con FVM Negativo, ver build_b2b_fvm_neg_query)
def _b2b_where_ri(date_from: date, date_to: date) -> str:
    return f"""
    WHERE
        CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'
             THEN p.checkin_date ELSE fh.recognition_date END
             BETWEEN CAST('{date_from}' AS DATE) AND CAST('{date_to}' AS DATE)
        AND fh.partition_period > '2024-01-01'
        AND fh.line_of_business_code = 'B2B'
        AND NOT (
            fh.parent_channel = 'API'
            AND COALESCE(cs.product_state, fh.product_status) = 'Cancelado'
            AND (p.product_cancel_date < p.checkin_date OR p.product_cancel_date IS NULL)
        )"""


def _b2b_where_gd(date_from: date, date_to: date) -> str:
    return f"""
    WHERE
        fh.gestion_date >= CAST('{date_from}' AS DATE)
        AND fh.gestion_date <= CAST('{date_to}' AS DATE)
        AND fh.partition_period > '2024-01-01'
        AND fh.line_of_business_code = 'B2B'
        AND fh.lob_gestion IN ('stg__sales_b2bnohoteldo','stg_sales__b2bhoteldo')"""


def build_b2b_ri_query(date_from: date, date_to: date) -> str:
    return (_B2B_CTEs_RI + """
base_metrics AS (
    SELECT
        CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'
             THEN p.checkin_date ELSE fh.recognition_date END AS fecha_reconocimiento,
        fh.parent_channel,
        """ + _B2B_DIR_EXPR + """ AS director,"""
        + _B2B_PAIS_CASE
        + _B2B_PROD_CASE + """
        CASE WHEN fh.trip_type_code='Nac' THEN 'Domestic'
             WHEN fh.trip_type_code='Int' THEN 'International'
             ELSE fh.trip_type_code END AS viaje,
        p.product_type AS product_type,
        """ + _B2B_DS_TICKET_EXPR + """ AS ds_ticket,"""
        + _B2B_COMPONENTS_RI
        + _B2B_JOINS_RI
        + _b2b_where_ri(date_from, date_to) + """
    GROUP BY
        CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'
             THEN p.checkin_date ELSE fh.recognition_date END,"""
        + _B2B_GROUP_DIMS + ", " + _B2B_DIR_EXPR + """
)
SELECT
    CAST(fecha_reconocimiento AS VARCHAR) AS fecha,
    pais, producto_original, parent_channel, viaje, product_type, director, ds_ticket,
    SUM(orders) AS orders,
    SUM(gross_bookings) AS gross_bookings,"""
        + _B2B_OUTER_SELECT_NR + ","
        + _B2B_OUTER_SELECT_FVM + ","
        + _B2B_OUTER_SELECT_COI_FIN_BR + """
FROM base_metrics
GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
""")


def build_b2b_gd_query(date_from: date, date_to: date) -> str:
    return (_B2B_CTEs_GD + """
base_metrics AS (
    SELECT
        fh.gestion_date AS fecha_gestion,
        fh.parent_channel,
        """ + _B2B_DIR_EXPR + """ AS director,"""
        + _B2B_PAIS_CASE
        + _B2B_PROD_CASE + """
        CASE WHEN fh.trip_type_code='Nac' THEN 'Domestic'
             WHEN fh.trip_type_code='Int' THEN 'International'
             ELSE fh.trip_type_code END AS viaje,
        p.product_type AS product_type,
        """ + _B2B_DS_TICKET_EXPR + """ AS ds_ticket,"""
        + _B2B_COMPONENTS_GD
        + _B2B_JOINS_GD
        + _b2b_where_gd(date_from, date_to) + """
    GROUP BY
        fh.gestion_date,"""
        + _B2B_GROUP_DIMS + ", " + _B2B_DIR_EXPR + """
)
SELECT
    CAST(fecha_gestion AS VARCHAR) AS fecha,
    pais, producto_original, parent_channel, viaje, product_type, director, ds_ticket,
    SUM(orders) AS orders,
    SUM(gross_bookings) AS gross_bookings,"""
        + _B2B_OUTER_SELECT_NR + ","
        + _B2B_OUTER_SELECT_FVM + ","
        + _B2B_OUTER_SELECT_COI_FIN_BR + """
FROM base_metrics
GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
""")


# ------------------------------------------------------------------------------
# FVM Negativo (landing FVM_Negativo/) — FVM evaluado por TRANSACCIÓN y por COMPONENTE.
# Mismo FVM que el Daily: reusa CTEs, componentes, joins y WHERE de las queries B2B
# de arriba (y build_actuals_query para B2B2C); solo cambia la apertura, que suma
# transaction_code. Dos criterios (selector en la landing):
#   transacción: negativa si la suma del FVM de sus productos en el mes es < 0.
#   componente:  cada fila tx x dimensiones (ej. el vuelo dentro de un paquete) que da < 0,
#                aunque la transacción entera gane. Equivale a lo que medía Toqan (~$1M más
#                negativo en GD abr-sep 2026, todo en Packages General).
# GROUPING SETS devuelve dos niveles:
#   'detalle': mes x dimensiones del drill-down -> fvm_neg / fvm_neg_comp
#   'tx'/...:  mes x país x canal|partner x producto -> conteos de tx exactos (cada
#              transacción cae en una sola combinación, así que se pueden sumar entre filas)
# fvm_total suma TODAS las transacciones: es el control de cuadre contra el FVM del Daily.
# ------------------------------------------------------------------------------
_FVM_NEG_METRICAS = """
    SUM(CASE WHEN fvm_tx < 0 THEN fvm END)           AS fvm_neg,
    SUM(CASE WHEN fvm < 0 THEN fvm END)              AS fvm_neg_comp,
    COUNT(DISTINCT CASE WHEN fvm_tx < 0 THEN tx END) AS tx_neg,
    COUNT(DISTINCT CASE WHEN fvm < 0 THEN tx END)    AS tx_neg_comp,
    SUM(fvm)                                         AS fvm_total,
    COUNT(DISTINCT tx)                               AS tx_total"""
_FVM_NEG_HAVING = "COUNT(CASE WHEN fvm_tx < 0 OR fvm < 0 THEN 1 END) > 0"


def build_b2b_fvm_neg_query(vista: str, date_from: date, date_to: date) -> str:
    if vista == "gd":
        ctes, comps, joins = _B2B_CTEs_GD, _B2B_COMPONENTS_GD, _B2B_JOINS_GD
        fecha, where = "fh.gestion_date", _b2b_where_gd(date_from, date_to)
    else:
        ctes, comps, joins = _B2B_CTEs_RI, _B2B_COMPONENTS_RI, _B2B_JOINS_RI
        fecha = ("CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'"
                 " THEN p.checkin_date ELSE fh.recognition_date END")
        where = _b2b_where_ri(date_from, date_to)
    dims = "pais, parent_channel, producto_original, product_type, gateway, shopping_flow_source"
    return (ctes + f"""
base_metrics AS (
    SELECT
        {fecha} AS fecha,
        fh.transaction_code AS tx,
        fh.parent_channel,"""
        + _B2B_PAIS_CASE
        + _B2B_PROD_CASE + """
        p.product_type AS product_type,
        p.gateway AS gateway,
        CASE WHEN cr.shopping_flow_source = 'CART' THEN 'CART' ELSE 'CONVENCIONAL' END AS shopping_flow_source,"""
        + comps + joins + where + f"""
    GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
),
por_tx AS (
    SELECT fecha, tx, {dims},"""
        + _B2B_OUTER_SELECT_FVM + f"""
    FROM base_metrics
    GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
),
marcado AS (
    SELECT *, YEAR(fecha) AS anio, MONTH(fecha) AS mes,
           SUM(fvm) OVER (PARTITION BY tx, YEAR(fecha), MONTH(fecha)) AS fvm_tx
    FROM por_tx
)
SELECT
    CASE GROUPING({dims}) WHEN 0 THEN 'detalle' ELSE 'tx' END AS nivel,
    anio, mes, {dims},""" + _FVM_NEG_METRICAS + f"""
FROM marcado
GROUP BY GROUPING SETS (
    (anio, mes, {dims}),
    (anio, mes, pais, parent_channel, producto_original)
)
HAVING GROUPING({dims}) <> 0 OR {_FVM_NEG_HAVING}
""")


def build_b2b2c_fvm_neg_query(date_from: date, date_to: date) -> str:
    # B2B2C: la transacción tiene una sola confirmation_date -> se particiona solo por tx.
    # El ORDEN de dims importa: GROUPING() es un bitmask (último = bit 0), así que sin viaje
    # da 1 (tx_producto) y sin producto ni viaje da 3 (tx_partner). Si se reordena, revisar el CASE.
    dims = "pais, partner, productooriginal, viaje"
    return f"""
WITH marcado AS (
    SELECT a.*, YEAR(a.fecha) AS anio, MONTH(a.fecha) AS mes,
           SUM(a.fvm) OVER (PARTITION BY a.tx) AS fvm_tx
    FROM (
{build_actuals_query(date_from, date_to, por_transaccion=True)}
    ) a
)
SELECT
    CASE GROUPING({dims}) WHEN 0 THEN 'detalle' WHEN 1 THEN 'tx_producto' ELSE 'tx_partner' END AS nivel,
    anio, mes, {dims},{_FVM_NEG_METRICAS}
FROM marcado
GROUP BY GROUPING SETS (
    (anio, mes, {dims}),
    (anio, mes, pais, partner, productooriginal),
    (anio, mes, pais, partner)
)
HAVING GROUPING({dims}) <> 0 OR {_FVM_NEG_HAVING}
"""


# ------------------------------------------------------------------------------
# FVM Negativo — APERTURAS (solo Ownia: public/fvm-aperturas.js, 2026-11-24, Diego).
# ¿En qué tipo de transacciones perdemos? Misma transacción y mismo FVM que arriba (criterio
# transacción: negativa si la suma de sus productos en el mes da < 0), abierta por atributos de la tx:
#   medio_pago: analytics.prd_payment_methods_fact.payment_method_ch_ev (una fila por tx; NULL en B2B = pago
#               con la cuenta de la agencia)
#   cuotas:     MAX(analytics.mkt_users_fact_payments.dues) de la tx (una tx puede tener varios pagos); -1 = sin dato
#   aerolinea:  solo vuelos standalone (producto Flights): products.flight_validatin_carrier ('Varias' si hay más de una)
#   hotel:      solo hoteles standalone (producto Hotels): products.hotel_name. Muchos hoteles: el set 'hotel' trae solo
#               los que tienen alguna tx negativa en el mes, y 'hotel_total' el total del producto para armar "Otros"
#               en Python (top por país).
# Una fila por tx y mes en `por_tx`, así COUNT(*) son transacciones exactas y sumables entre filas.
# ------------------------------------------------------------------------------
_FVM_APERT_SELECT = """
SELECT
    CASE WHEN GROUPING(medio_pago) = 0 THEN 'medio_pago'
         WHEN GROUPING(cuotas)     = 0 THEN 'cuotas'
         WHEN GROUPING(aerolinea)  = 0 THEN 'aerolinea'
         WHEN GROUPING(hotel)      = 0 THEN 'hotel'
         ELSE 'hotel_total' END AS apertura,
    anio, mes, pais, producto,
    CASE WHEN GROUPING(medio_pago) = 0 THEN medio_pago
         WHEN GROUPING(cuotas)     = 0 THEN CAST(cuotas AS VARCHAR)
         WHEN GROUPING(aerolinea)  = 0 THEN aerolinea
         WHEN GROUPING(hotel)      = 0 THEN hotel END AS valor,
    SUM(CASE WHEN fvm < 0 THEN fvm END) AS fvm_neg,
    COUNT(CASE WHEN fvm < 0 THEN 1 END) AS tx_neg,
    COUNT(*)                            AS tx_total,
    SUM(fvm)                            AS fvm_total
FROM con_pago
GROUP BY GROUPING SETS (
    (anio, mes, pais, producto, medio_pago),
    (anio, mes, pais, producto, cuotas),
    (anio, mes, pais, producto, aerolinea),
    (anio, mes, pais, producto, hotel),
    (anio, mes, pais, producto)
)
HAVING (GROUPING(medio_pago) = 0 OR GROUPING(cuotas) = 0)
    OR (GROUPING(aerolinea) = 0 AND producto = 'Flights')
    OR (GROUPING(hotel) = 0 AND producto = 'Hotels' AND COUNT(CASE WHEN fvm < 0 THEN 1 END) > 0)
    OR (GROUPING(medio_pago) + GROUPING(cuotas) + GROUPING(aerolinea) + GROUPING(hotel) = 4 AND producto = 'Hotels')
"""


def _fvm_apert_pago_cte(tx_ref: str) -> str:
    """con_pago: por_tx + medio de pago + cuotas. tx_ref = columna con el transaction_code (varchar)."""
    return f"""
con_pago AS (
    SELECT x.*, COALESCE(pm.medio, 'N/A') AS medio_pago, COALESCE(du.cuotas, -1) AS cuotas
    FROM por_tx x
    LEFT JOIN (
        SELECT transaction_code, MAX(payment_method_ch_ev) AS medio
        FROM data.analytics.prd_payment_methods_fact
        WHERE reservation_year_month >= DATE '2024-01-01'
        GROUP BY 1
    ) pm ON pm.transaction_code = {tx_ref}
    LEFT JOIN (
        SELECT transaction_code, MAX(dues) AS cuotas
        FROM data.analytics.mkt_users_fact_payments
        WHERE reservation_year_month >= '2024-01'
        GROUP BY 1
    ) du ON du.transaction_code = {tx_ref}
)"""


def build_b2b_fvm_apert_query(vista: str, date_from: date, date_to: date) -> str:
    if vista == "gd":
        ctes, comps, joins = _B2B_CTEs_GD, _B2B_COMPONENTS_GD, _B2B_JOINS_GD
        fecha, where = "fh.gestion_date", _b2b_where_gd(date_from, date_to)
    else:
        ctes, comps, joins = _B2B_CTEs_RI, _B2B_COMPONENTS_RI, _B2B_JOINS_RI
        fecha = ("CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'"
                 " THEN p.checkin_date ELSE fh.recognition_date END")
        where = _b2b_where_ri(date_from, date_to)
    return (ctes + f"""
base_metrics AS (
    SELECT
        {fecha} AS fecha,
        fh.transaction_code AS tx,
        fh.parent_channel,"""
        + _B2B_PAIS_CASE
        + _B2B_PROD_CASE + """
        CASE WHEN p.product_type = 'Vuelos'  THEN p.flight_validatin_carrier END AS carrier,
        CASE WHEN p.product_type = 'Hoteles' THEN p.hotel_name END AS hotel_name,"""
        + comps + joins + where + """
    GROUP BY 1, 2, 3, 4, 5, 6, 7
),
por_tx AS (
    SELECT YEAR(fecha) AS anio, MONTH(fecha) AS mes, CAST(tx AS VARCHAR) AS tx, pais,
           producto_original AS producto,
           CASE WHEN producto_original = 'Flights'
                THEN CASE WHEN COUNT(DISTINCT carrier) > 1 THEN 'Varias' ELSE MAX(carrier) END END AS aerolinea,
           CASE WHEN producto_original = 'Hotels' THEN MAX(hotel_name) END AS hotel,"""
        + _B2B_OUTER_SELECT_FVM + """
    FROM base_metrics
    GROUP BY 1, 2, 3, 4, 5
),"""
        + _fvm_apert_pago_cte("x.tx") + _FVM_APERT_SELECT)


def build_b2b2c_fvm_apert_query(date_from: date, date_to: date) -> str:
    # B2B2C: la tx puede traer más de un producto (ej. la asistencia que se agrega en el checkout de un vuelo):
    # se queda con el de mayor GB como producto de la tx, así cada tx cuenta una sola vez y su FVM es el de la tx entera.
    # Aerolínea / hotel salen de products (el query del Daily no los trae).
    return f"""
WITH a AS (
{build_actuals_query(date_from, date_to, por_transaccion=True)}
),
por_tx_base AS (
    SELECT YEAR(fecha) AS anio, MONTH(fecha) AS mes, tx, pais,
           MAX_BY(productooriginal, ABS(COALESCE(gross_bookings, 0))) AS producto,
           SUM(fvm) AS fvm
    FROM a
    GROUP BY 1, 2, 3, 4
),
attrs AS (
    SELECT p.transaction_code,
           CASE WHEN COUNT(DISTINCT CASE WHEN p.product_type = 'Vuelos' THEN p.flight_validatin_carrier END) > 1
                THEN 'Varias'
                ELSE MAX(CASE WHEN p.product_type = 'Vuelos' THEN p.flight_validatin_carrier END) END AS carrier,
           MAX(CASE WHEN p.product_type = 'Hoteles' THEN p.hotel_name END) AS hotel_name
    FROM data.analytics.bi_transactional_fact_products p
    JOIN data.analytics.bi_transactional_fact_transactions t
      ON t.transaction_code = p.transaction_code
     AND t.reservation_year_month >= CAST('2023-01-01' AS DATE)
    WHERE p.reservation_year_month >= CAST('2023-01-01' AS DATE)
      AND p.is_confirmed_flg = 1
      AND t.line_of_business = 'B2B2C'
      AND t.confirmation_date >= DATE('{date_from}')
      AND t.confirmation_date <= DATE('{date_to}')
    GROUP BY 1
),
por_tx AS (
    SELECT b.anio, b.mes, b.tx, b.pais, b.producto,
           CASE WHEN b.producto = 'Flights' THEN at.carrier END    AS aerolinea,
           CASE WHEN b.producto = 'Hotels'  THEN at.hotel_name END AS hotel,
           b.fvm
    FROM por_tx_base b
    LEFT JOIN attrs at ON at.transaction_code = b.tx
),""" + _fvm_apert_pago_cte("x.tx") + _FVM_APERT_SELECT


# ------------------------------------------------------------------------------
# B2C — serie de referencia (línea opcional "vs B2C" en los evolutivos).
# Query provista y validada por el equipo (julio 2026). Solo se parametriza el
# rango de confirmation_date; el resto de los filtros de fecha son cotas de los
# joins y se dejan tal cual. En Python se agrega a (fecha, país) con las 3
# métricas que consume el dashboard: gb, net_revenues y FVM (margenVAr_conAA).
# ------------------------------------------------------------------------------
def build_b2c_query(date_from: date, date_to: date) -> str:
    return f"""
SELECT
    t.confirmation_date AS Fecha,

    CASE
        WHEN t.agency_code IN (
            'AG00058325','AG00058612','AG00058617','AG00058618','AG00058619',
            'AG00058620','AG00060920','AG00060921','AG00060922','AG00063172',
            'AG00063211','AG00064343','AG00064344')
        THEN 'AR'
        WHEN t.channel = 'puntosbonus-pe'
        THEN 'AR'
        WHEN t.country_code IN ('AR','CO','EC','PE','BR','CL','MX','US')
        THEN t.country_code
        ELSE 'OT'
    END AS Pais,

    SUM(b.gb_without_distorted_taxes_usd)                               AS gb,
    -- 2026-11-13: SIN corrección BE. data.tmp.correccion_be está rota (Trino devuelve "JSON parsing error:
    -- errorCode member not found" y caen B2C y B2C LY). Hasta que el equipo B2C la reponga, NR y FVM B2C
    -- salen sin esa corrección y difieren de la query oficial (ACT v4). Al volver la tabla: reponer el
    -- LEFT JOIN y los dos COALESCE(be.correccion_be, 0).
    SUM(b.net_revenues_usd
        + COALESCE(mkt.monto_usd, 0))                                    AS net_revenues,
    -- FVM (2026-11-09) = el "NPV AS FVM" de la query oficial del equipo B2C (ACT v4): npv_net_usd + corrección
    -- BE + mktg funds + mkt funds BD1. npv_net ya trae margen variable + Financial Result + Dif FX con la
    -- fórmula interna (la Dif FX de Expedia PP va solo en su columna Dif_FX, no en el FVM).
    -- Antes (2026-10-27 a 2026-11-09): margin_variable_net + financial_result + dif_fx(+air) + hedge(+air),
    -- que en Argentina restaba la Dif FX de más (W45: 2,510.7k vs 2,646.0k).
    SUM(b.npv_net_usd
        + COALESCE(d.mktg_funds_usd, 0)
        + COALESCE(mkt.monto_usd, 0)) AS margenVAr_conAA,
    -- COI + efecto financiero tal como entran en el FVM (mismo criterio que coi_fin_br de B2B2C); agg_b2c
    -- lo usa solo para Brasil: fila RG con -fin_coi (switch "COI Brasil"). npv_net incluye el Financial
    -- Result (Brasil W45: npv - margen variable = financial_result), así que el ajuste sigue valiendo.
    SUM(COALESCE(b.financial_result_usd, 0) - COALESCE(b.coi_usd, 0))     AS fin_coi

FROM data.analytics.bi_pnlop_fact_current_model b

    INNER JOIN analytics.bi_transactional_fact_products p
        ON CAST(p.product_id AS VARCHAR) = CAST(b.product_id AS VARCHAR)

    INNER JOIN analytics.bi_transactional_fact_transactions t
        ON t.transaction_code = p.transaction_code

    LEFT JOIN data.tmp.mktg_funds d
        ON CAST(d.product_id AS VARCHAR) = CAST(b.product_id AS VARCHAR)

    LEFT JOIN data.tmp.mkt_funds_bd1 mkt
        ON CAST(mkt.product_id AS VARCHAR) = CAST(p.product_id AS VARCHAR)

    -- Como la query oficial: sin el join a bi_pnlop_fact_pricing_model (ningún campo lo usaba). La oficial
    -- tiene además INNER JOIN bi_transactional_fact_charges: en W45 no cambia ninguna fila, no se agrega.

WHERE
    b.date_reservation_year_month  >= '2023-01'
    AND p.reservation_year_month_period >= '2023'
    AND t.reservation_year_month_period >= '2023'
    AND p.reservation_year_month   >= DATE('2023-01-01')
    AND t.reservation_year_month   >= DATE('2023-01-01')
    AND t.confirmation_date        >= DATE('{date_from}')
    AND t.confirmation_date        <= DATE('{date_to}')
    AND p.is_confirmed_flg = 1
    AND (t.line_of_business = 'B2C' OR t.channel = 'puntosbonus-pe')
    -- GB > 0, salvo Ancillaries y Traslados de Viajes Falabella Chile (como la query oficial de B2C)
    AND (b.gb_without_distorted_taxes_usd > 0
         OR (t.brand = 'Viajes Falabella' AND t.purchase_type IN ('Ancillaries', 'Traslados') AND t.country_code = 'CL'))
    AND t.channel <> 'internal-travel'

GROUP BY 1, 2
ORDER BY 1, 2
"""


# El query de B2C emite el país en ISO-2; el resto del pipeline usa nombres
# completos. Se normaliza acá para que el JSON sea joinable por `pais`.
B2C_PAIS_MAP = {
    "AR": "Argentina", "BR": "Brasil", "CO": "Colombia", "EC": "Ecuador",
    "PE": "Peru", "CL": "Chile", "MX": "Mexico", "US": "USA", "OT": "Other Countries",
}


def agg_b2c(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df.columns = [c.lower().strip() for c in df.columns]
    df["fecha"] = pd.to_datetime(df["fecha"]).dt.strftime("%Y-%m-%d")
    df["pais"]  = df["pais"].map(B2C_PAIS_MAP).fillna(df["pais"])
    df["gross_bookings"] = pd.to_numeric(df["gb"],              errors="coerce").fillna(0)
    df["net_revenues"]   = pd.to_numeric(df["net_revenues"],    errors="coerce").fillna(0)
    df["fvm"]            = pd.to_numeric(df["margenvar_conaa"], errors="coerce").fillna(0)
    fin_coi = pd.to_numeric(df["fin_coi"], errors="coerce").fillna(0) if "fin_coi" in df.columns else 0.0
    df = append_rg_rows(df, fin_coi if isinstance(fin_coi, pd.Series) else pd.Series(0.0, index=df.index))
    return df.groupby(["fecha", "pais"], as_index=False).agg(
        gross_bookings=("gross_bookings", "sum"),
        net_revenues  =("net_revenues",   "sum"),
        fvm           =("fvm",            "sum"),
    ).round({"gross_bookings": 2, "net_revenues": 2, "fvm": 2})


# ==============================================================================
# 4) FETCH & CLEAN
# ==============================================================================

def fetch(query: str, label: str, retries: int = 3) -> pd.DataFrame:
    """Reintenta con conexion nueva ante cortes transitorios de red/VPN hacia el
    Datalake (visto 2026-09-24: 'abandoned by client', 'Failure when receiving
    data from the peer', fallos de SSL handshake — todos intermitentes, no
    reproducibles con la misma query/conexion; una conexion nueva los resuelve).

    Cola llena del usuario en Trino (QUERY_QUEUE_FULL, "Too many queued queries"): no es un error de la
    query sino que el usuario ya tiene demasiadas en cola (otras corridas, Metabase…). Se espera y se
    reintenta sin gastar los `retries` (visto 2026-10-30 en la primera corrida desde Ownia: la LY se
    quedó sin intentos en 15 s y cortó la sync)."""
    print(f"  > {label} ...")
    t0 = time.monotonic()
    attempt, queue_waits = 0, 0
    while True:
        attempt += 1
        try:
            con = conectar()
            try:
                df = pd.read_sql(query, con)
            finally:
                con.close()
            df = normalize_b2b_lob(df, query, label)   # API/HTML -> B2B-MAY/MIN (b2b_lob_rules.py)
            print(f"  OK {label}: {len(df):,} filas en {time.monotonic() - t0:.0f}s"
                  + (f" (intento {attempt})" if attempt > 1 else ""))
            return df
        except Exception as e:
            if "QUERY_QUEUE_FULL" in str(e) and queue_waits < QUEUE_FULL_WAITS:
                queue_waits += 1
                attempt -= 1
                espera = min(15 * queue_waits, 60)
                print(f"  WAIT {label}: cola del Datalake llena, reintento en {espera}s ({queue_waits}/{QUEUE_FULL_WAITS})")
                time.sleep(espera)
                continue
            if attempt >= retries:
                raise
            print(f"  WARN {label} intento {attempt} fallo ({e}); reintentando...")
            time.sleep(5)


RG_PAIS = "RG"   # país de ajuste: COI + efecto financiero de Brasil con signo contrario (switch "COI Brasil")


def append_rg_rows(df: pd.DataFrame, comp: pd.Series) -> pd.DataFrame:
    """Suma las filas del país RG: por cada fila de Brasil con COI / efecto financiero (comp = lo que
    entra al FVM de Brasil, con su signo), una fila RG con el mismo grano, FVM = -comp y el resto de
    las métricas en 0. Brasil conserva su FVM completo; el Total ex COI Brasil es sumar la fila RG
    (el switch "COI Brasil" del Daily: Excluir = con RG, Incluir = sin RG)."""
    comp = pd.to_numeric(comp, errors="coerce").fillna(0)
    mask = (df["pais"] == "Brasil") & (comp != 0)
    if not mask.any():
        return df
    rg = df[mask].copy()
    rg["pais"] = RG_PAIS
    for c in ("orders", "gross_bookings", "net_revenues", "net_revenue"):
        if c in rg.columns:
            rg[c] = 0
    rg["fvm"] = -comp[mask]
    return pd.concat([df, rg], ignore_index=True)


def clean_actuals(df: pd.DataFrame) -> pd.DataFrame:
    df["fecha"] = pd.to_datetime(df["fecha"]).dt.strftime("%Y-%m-%d")
    df = append_rg_rows(df, df["coi_fin_br"])
    for col in ["gross_bookings", "net_revenues", "fvm"]:
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0).round(0).astype(int)
    df["orders"]  = pd.to_numeric(df["orders"], errors="coerce").fillna(0).astype(int)
    df["partner"] = df["partner"].fillna("Sin asignar").str.strip()
    apply_pais_overrides(df)   # mismo país que las proyecciones (2026-12-17)
    df["viaje"]   = df["viaje"].fillna("N/A")
    df["canal"]   = df["canal"].fillna(CANAL_ONLINE) if "canal" in df.columns else CANAL_ONLINE
    return df[COLS_ACTUALS]


def clean_budget(df: pd.DataFrame) -> pd.DataFrame:
    df.columns = [c.lower().strip() for c in df.columns]
    apply_pais_overrides(df)
    numeric_cols = ["orders", "gross_bookings", "net_revenue", "fvm"]
    for col in numeric_cols:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)
    return add_rg_rows_proj(df)


def add_rg_rows_proj(df: pd.DataFrame) -> pd.DataFrame:
    """Filas RG de las proyecciones (budget / run rate / forecast): el cost of installments y el efecto
    financiero de Brasil vienen abiertos y con el signo con el que suman al FVM; RG los toma con signo
    contrario. Va DESPUÉS de apply_pais_overrides: usa el país corregido."""
    if "fvm" not in df.columns:
        return df
    comp = sum(pd.to_numeric(df[c], errors="coerce").fillna(0)
               for c in ("cost_of_installments", "financial_results") if c in df.columns)
    return append_rg_rows(df, comp if isinstance(comp, pd.Series) else pd.Series(0.0, index=df.index))


def agg_actuals(df: pd.DataFrame) -> pd.DataFrame:
    return df.groupby(
        ["fecha", "pais", "productooriginal", "partner", "account_type", "region", "tier", "canal"], as_index=False
    ).agg(
        orders        =("orders",        "sum"),
        gross_bookings=("gross_bookings", "sum"),
        net_revenues  =("net_revenues",   "sum"),
        fvm           =("fvm",            "sum"),
    ).round({"gross_bookings": 2, "net_revenues": 2, "fvm": 2})


def _parse_fecha_budget(s: pd.Series) -> pd.Series:
    """El datalake devuelve 'fecha' como ISO 'YYYY-MM-DD' (raw.b2b_budget_gd,
    raw.b2brr_gd/ri) casi siempre, pero a veces como 'DD/MM/YYYY' (con barras).
    NO usar pd.to_datetime(..., format='mixed', dayfirst=True) a secas: para un
    string ISO sin ambiguedad (guiones, anio primero) pandas igual aplica
    dayfirst y SWAPEA mes/dia cuando el dia es <=12 ('2026-09-01' -> '2026-01-09').
    Eso vacia los dias 1-12 de cada mes en Run Rate (su tabla arranca en un mes
    reciente: los dias que "piden prestado" un mes que no existe en la tabla
    quedan en cero). Bug encontrado 2026-09-04 (commit que lo agrego: 1207e0c).
    Fix: el formato ISO (con guiones) se parsea derecho, sin dayfirst; dayfirst
    solo se aplica al formato ambiguo con barras."""
    s = s.astype(str).str.strip()
    iso = s.str.match(r"^\d{4}-\d{1,2}-\d{1,2}$")
    out = pd.Series(pd.NaT, index=s.index, dtype="datetime64[ns]")
    out.loc[iso]  = pd.to_datetime(s[iso],  format="%Y-%m-%d", errors="coerce")
    out.loc[~iso] = pd.to_datetime(s[~iso], dayfirst=True,     errors="coerce")
    return out


def agg_okr_stage_nr(df: pd.DataFrame) -> pd.DataFrame:
    """Bloque chico para okr_builder.py (Hunting / Existing Account Net Revenues, B2B2C):
    NR por mes x pais x stage (New/Existing) del AÑO FISCAL COMPLETO (abr -> mar siguiente). El pais (2026-10-27)
    permite convertir a organic por pais en OKR_H2_FY27.json; okr_builder suma por mes/stage, ignora esa columna.
    agg_budget() recorta al año calendario en curso (lo consume el Daily, que suma budget
    sin tope de fecha en varios lugares), asi que ene-mar del FY quedaban afuera del JSON.
    Esto NO cambia lo que ve el Daily: va en claves aparte (okr_budget / okr_runrate)."""
    if df.empty or "stage" not in df.columns:
        return pd.DataFrame(columns=["fecha", "pais", "stage", "net_revenue"])
    df = df.copy()
    f = _parse_fecha_budget(df["fecha"])
    fy0 = TODAY.year if TODAY.month >= 4 else TODAY.year - 1
    df = df[(f >= pd.Timestamp(fy0, 4, 1)) & (f <= pd.Timestamp(fy0 + 1, 3, 31))]
    df["fecha"] = f.loc[df.index].dt.strftime("%Y-%m-01")
    return (df.groupby(["fecha", "pais", "stage"], as_index=False)
              .agg(net_revenue=("net_revenue", "sum"))
              .round({"net_revenue": 2}))


def agg_budget(df: pd.DataFrame, fy_rest: bool = False) -> pd.DataFrame:
    """Por defecto: año calendario en curso, grano diario (lo consume el Daily, que suma budget sin
    tope de fecha en varios lugares). fy_rest=True: los meses del AÑO FISCAL que quedan fuera de ese
    recorte (ene-mar del año que viene; si estamos en ene-mar, abr-dic del anterior — los actuals de
    esos meses van en actuals_fy_rest), a grano
    MENSUAL (fecha = 1ro de mes) -> claves budget_fy_rest / runrate_fy_rest / lastrunrate_fy_rest, que solo usa el gráfico
    de 12 meses (actuals + proyección Run Rate) de la portada "B2B2C Monthly Performance" del Flow."""
    df = df.copy()
    f = _parse_fecha_budget(df["fecha"])
    if fy_rest:
        fy0 = TODAY.year if TODAY.month >= 4 else TODAY.year - 1
        keep = (f >= pd.Timestamp(fy0, 4, 1)) & (f <= pd.Timestamp(fy0 + 1, 3, 31)) & (f.dt.year != TODAY.year)
        df = df[keep]
        df["fecha"] = f.loc[df.index].dt.strftime("%Y-%m-01")
    else:
        df["fecha"] = f.dt.strftime("%Y-%m-%d")
        df = df[df["fecha"].str[:4] == str(TODAY.year)]  # keep current FY only
    # YaVas: GB=0 en los mismos productos que en actuals (revenue queda normal)
    _yavas_gb0 = (
        df["partner"].str.lower().str.contains("yavas", na=False)
        & df["producto"].isin(["Packages General", "Flights", "Hotels", "Vacation Rentals"])
    )
    df.loc[_yavas_gb0, "gross_bookings"] = 0
    # canal (filtro Canal del Daily B2B2C, 2026-11-23): sale del lob_canal; sin lob_canal, Online
    df["canal"] = canal_de_lob(df["lob_canal"]) if "lob_canal" in df.columns else CANAL_ONLINE
    group_cols = ["fecha", "pais", "producto", "partner", "canal"]
    if "stage" in df.columns:
        group_cols.append("stage")
    if "tier" in df.columns:
        group_cols.append("tier")
    return df.groupby(group_cols, as_index=False).agg(
        orders        =("orders",         "sum"),
        gross_bookings=("gross_bookings",  "sum"),
        net_revenue   =("net_revenue",     "sum"),
        fvm           =("fvm",             "sum"),
    ).round({"gross_bookings": 2, "net_revenue": 2, "fvm": 2})


def clean_b2b(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["fecha"] = pd.to_datetime(df["fecha"]).dt.strftime("%Y-%m-%d")
    df = append_rg_rows(df, df["coi_fin_br"])
    for col in ["gross_bookings", "net_revenue", "fvm"]:
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0).round(0).astype(int)
    df["orders"] = pd.to_numeric(df["orders"], errors="coerce").fillna(0).astype(int)
    df["viaje"]  = df["viaje"].fillna("N/A")
    # product_type de bi_transactional_fact_products (apertura de Packages General en sus componentes:
    # Vuelos, Disney, Universal, Excursiones, Traslados...). LEFT JOIN -> puede venir NULL.
    # El datalake devuelve "Espectáculos" con el acento roto por el driver ODBC: se normaliza.
    df["product_type"] = (df["product_type"].fillna("N/A").astype(str).str.strip()
                          .str.replace(r"^Espect.*$", "Espectáculos", regex=True))
    df["director"] = df["director"].fillna("Sin director").astype(str)
    # ds_ticket: 1 = Tickets dentro de Dest. Serv. (ver _B2B_DS_TICKET_EXPR). Las filas RG (ajuste COI Brasil) lo heredan de la fila de Brasil que copian.
    df["ds_ticket"] = pd.to_numeric(df["ds_ticket"], errors="coerce").fillna(0).astype(int) if "ds_ticket" in df.columns else 0
    return df[COLS_B2B + ["director", "ds_ticket"]]


# Dest. Serv. de API: Recognition = Gestion (2026-11-19, pedido de antonella.difranco). En RI, Dest. Serv. reconoce
# por fecha de check-in y quedaba muy por debajo del GD (nov-26 MTD: NR 44K RI vs 72K GD). Las filas RI de API x
# Dest. Serv. se reemplazan por las GD del mismo bloque (reales, LY, budget, run rate, forecast), antes de agregar:
# así lo toman igual el Tracker, el Daily y el OKR H2. El resto de los productos y canales sigue con su RI.
DS_API_PRODUCTOS = {"Dest. Serv.", "D. Services", "Actividades"}


def _mask_ds_api(df: pd.DataFrame) -> pd.Series:
    prod_col = "producto_original" if "producto_original" in df.columns else "producto"
    if "parent_channel" in df.columns:
        canal = df["parent_channel"] == "API"
    elif "lob_canal" in df.columns:
        canal = df["lob_canal"].isin(["B2B-MAY", "API"])
    else:
        return pd.Series(False, index=df.index)
    return canal & df[prod_col].astype(str).str.strip().isin(DS_API_PRODUCTOS)


def ri_ds_api_desde_gd(df_ri: pd.DataFrame, df_gd: pd.DataFrame, label: str) -> pd.DataFrame:
    """Devuelve df_ri con las filas de API x Dest. Serv. reemplazadas por las de df_gd. Si falta alguno de
    los dos (query caída / vacía) deja el RI como vino: mejor RI propio que un hueco."""
    if df_ri is None or df_ri.empty or df_gd is None or df_gd.empty:
        print(f"  WARN Dest. Serv. API RI=GD ({label}): falta RI o GD, queda el RI como vino")
        return df_ri
    m_ri, m_gd = _mask_ds_api(df_ri), _mask_ds_api(df_gd)
    faltan = [c for c in df_ri.columns if c not in df_gd.columns]
    if faltan:
        print(f"  WARN Dest. Serv. API RI=GD ({label}): el GD no trae {faltan}, queda el RI como vino")
        return df_ri
    if not m_gd.any() and m_ri.any():
        print(f"  WARN Dest. Serv. API RI=GD ({label}): el GD no trae filas de Dest. Serv. API, queda el RI como vino")
        return df_ri
    out = pd.concat([df_ri[~m_ri], df_gd.loc[m_gd, list(df_ri.columns)]], ignore_index=True)
    nr = "net_revenue" if "net_revenue" in df_ri.columns else None
    if nr:
        print(f"  Dest. Serv. API RI=GD ({label}): NR RI {df_ri.loc[m_ri, nr].sum():,.0f} -> {df_gd.loc[m_gd, nr].sum():,.0f}")
    return out


def agg_b2b(df: pd.DataFrame) -> pd.DataFrame:
    return df.groupby(
        ["fecha", "pais", "producto_original", "parent_channel", "viaje"],
        as_index=False
    ).agg(
        orders        =("orders",         "sum"),
        gross_bookings=("gross_bookings",  "sum"),
        net_revenue   =("net_revenue",     "sum"),
        fvm           =("fvm",             "sum"),
    )


def agg_b2b_dir(df: pd.DataFrame) -> pd.DataFrame:
    """Igual que agg_b2b pero abierto por director (del KAM de la agencia, cartera_b2b). Bloques aparte
    (*_dir) para no tocar el grano de los bloques existentes; el front los usa solo con un director elegido."""
    return df.groupby(
        ["fecha", "pais", "producto_original", "parent_channel", "viaje", "director"],
        as_index=False
    ).agg(
        orders        =("orders",         "sum"),
        gross_bookings=("gross_bookings",  "sum"),
        net_revenue   =("net_revenue",     "sum"),
        fvm           =("fvm",             "sum"),
    )


def to_compact(df: pd.DataFrame) -> dict:
    """Array-of-arrays format: reduces JSON size ~75% by eliminating repeated key names."""
    return {"cols": list(df.columns), "rows": df.values.tolist()}


def agg_b2b_budget(df: pd.DataFrame, full_fy: bool = False, next_year_to: date | None = None) -> pd.DataFrame:
    """Por defecto recorta al año calendario en curso (lo consume el Daily, que suma budget sin tope
    de fecha en varios lugares). full_fy=True deja el AÑO FISCAL completo (abr -> mar siguiente): lo usa
    solo el JSON de OKR H2 (OKR Detail muestra las metas oct-mar), igual que agg_okr_stage_nr.
    next_year_to=fecha deja SOLO los días del año que viene hasta esa fecha (b2b_runrate_*_ext; vacío salvo a fin de año)."""
    df = df.copy()
    f = _parse_fecha_budget(df["fecha"])
    df["fecha"] = f.dt.strftime("%Y-%m-%d")
    if full_fy:
        fy0 = TODAY.year if TODAY.month >= 4 else TODAY.year - 1
        df = df[(f >= pd.Timestamp(fy0, 4, 1)) & (f <= pd.Timestamp(fy0 + 1, 3, 31))]
    elif next_year_to is not None:
        df = df[(f >= pd.Timestamp(TODAY.year + 1, 1, 1)) & (f <= pd.Timestamp(next_year_to))]
    else:
        df = df[df["fecha"].str[:4] == str(TODAY.year)]  # keep current FY only
    # Map lob_canal → parent_channel so the dashboard channel filter works on budget
    if "lob_canal" in df.columns:
        df["parent_channel"] = df["lob_canal"].map({
            "B2B-MAY": "API",
            "B2B-MIN": "Agencias afiliadas",
        })
    group_cols = ["fecha", "pais"]
    if "parent_channel" in df.columns:
        group_cols.append("parent_channel")
    if "producto" in df.columns:
        group_cols.append("producto")
    return df.groupby(group_cols, as_index=False).agg(
        orders        =("orders",         "sum"),
        gross_bookings=("gross_bookings",  "sum"),
        net_revenue   =("net_revenue",     "sum"),
        fvm           =("fvm",             "sum"),
    ).round({"gross_bookings": 2, "net_revenue": 2, "fvm": 2})


def split_pkg_budget(df: pd.DataFrame) -> pd.DataFrame:
    """Abre el budget de 'Packages General' por product_type con proporciones FIJAS de NR (pkg_split_factors.py,
    generado por calc_pkg_split.py: actuals RI abr-jun 2026, por país; países sin muestra usan TOTAL).

    Por qué: el KR "New Products Growth" (track managerial) cuenta el componente Vuelos y Dest. Serv. de los
    paquetes; los actuals traen product_type pero el budget no. Cada fila de Packages General se reemplaza por
    una fila por product_type (+ 'Otros paquetes') con TODAS sus métricas multiplicadas por la proporción de NR
    -> los totales del budget NO cambian. La apertura de GB/orders/FVM es proporcional al NR (indicativa);
    solo el NR abierto es un dato fiable para el KR. Las demás filas quedan con product_type = "".
    Solo Budget: Run Rate y Forecast no se abren."""
    if df.empty or "producto" not in df.columns:
        return df
    df = df.copy()
    df["product_type"] = ""
    is_pkg = df["producto"] == "Packages General"
    if not is_pkg.any():
        return df
    tot = PKG_SPLIT_FACTORS["TOTAL"]
    fac = pd.DataFrame(
        [(pais, t, s) for pais, sh in PKG_SPLIT_FACTORS.items() for t, s in sh.items() if s > 0],
        columns=["pais_key", "product_type", "share"])
    pk = df[is_pkg].drop(columns=["product_type"]).copy()
    pk["pais_key"] = pk["pais"].where(pk["pais"].isin(PKG_SPLIT_FACTORS.keys()), "TOTAL")
    pk = pk.merge(fac, on="pais_key", how="left")
    metrics = [c for c in ("orders", "gross_bookings", "net_revenue", "fvm") if c in pk.columns]
    for c in metrics:
        pk[c] = pk[c] * pk["share"]
    pk = pk.drop(columns=["pais_key", "share"]).round({"gross_bookings": 2, "net_revenue": 2, "fvm": 2})
    return pd.concat([df[~is_pkg], pk[df.columns]], ignore_index=True)


def build_okr_h2_actuals(df: pd.DataFrame) -> dict:
    """Actuals (o LY) para el JSON de OKR H2 managerial: lo que usan los KRs (NR y FVM) y el GB (fila
    informativa de OKR Detail) por fecha x pais x canal x producto. product_type solo en Packages General
    (en el resto va vacío): es lo que separa el componente Vuelos / Dest. Serv. de los paquetes. Sin orders/viaje."""
    if df is None or df.empty:
        return {"cols": [], "rows": []}
    d = df[["fecha", "pais", "producto_original", "parent_channel", "product_type", "gross_bookings", "net_revenue", "fvm"]].copy()
    d.loc[d["producto_original"] != "Packages General", "product_type"] = ""
    # ds_ticket (Tickets dentro de Dest. Serv., switch "Dest. Serv. abierto" del Tracker). Las filas de cruceros_sync no lo traen -> 0.
    d["ds_ticket"] = (pd.to_numeric(df["ds_ticket"], errors="coerce").fillna(0).astype(int)
                      if "ds_ticket" in df.columns else 0)
    d = d.groupby(["fecha", "pais", "producto_original", "parent_channel", "product_type", "ds_ticket"], as_index=False).agg(
        gross_bookings=("gross_bookings", "sum"), net_revenue=("net_revenue", "sum"), fvm=("fvm", "sum"))
    return to_compact(d)


# product_type de Packages General que cuentan como Tickets en el budget (los componentes ya vienen abiertos por
# split_pkg_budget): parques y shows. Excursiones y Traslados = resto (en los actuals la marca sale de cada producto).
DS_TICKET_PKG_TYPES = {"Disney", "Universal", "SeaWorld", "Busch Gardens"}


def split_ds_ticket_budget(b: pd.DataFrame) -> pd.DataFrame:
    """Agrega ds_ticket (1 = Tickets dentro de Dest. Serv.) al budget del JSON de OKR H2, para el switch "Dest. Serv.
    abierto" del KR New Products Growth. Dest. Serv. se parte en dos filas (Tickets / resto) con la proporción FIJA de
    ds_ticket_split_factors.py (por canal x país -> canal -> total); los componentes de Packages General se marcan por
    product_type. Los totales no cambian (el cuadre del OKR H2 lo controla)."""
    b = b.copy()
    b["ds_ticket"] = 0
    pt = b["product_type"].astype(str)
    b.loc[(b["producto"] == "Packages General") & (pt.isin(DS_TICKET_PKG_TYPES) | pt.str.startswith("Espect")), "ds_ticket"] = 1
    es_ds = b["producto"].isin(["Dest. Serv.", "D. Services"])
    if not es_ds.any():
        return b

    def share(ch, pais):
        for k in ((ch, pais), (ch, "TOTAL"), ("TOTAL", "TOTAL")):
            if k in DS_TICKET_SHARE:
                return DS_TICKET_SHARE[k]
        return 0.0

    ds = b[es_ds]
    sh = ds.apply(lambda r: share(r.get("parent_channel"), r.get("pais")), axis=1)
    met = [c for c in ("orders", "gross_bookings", "net_revenue", "fvm") if c in ds.columns]
    tk, rs = ds.copy(), ds.copy()
    tk[met] = tk[met].mul(sh, axis=0)
    rs[met] = rs[met].mul(1 - sh, axis=0)
    tk["ds_ticket"], rs["ds_ticket"] = 1, 0
    return pd.concat([b[~es_ds], tk, rs], ignore_index=True)


def build_okr_h2_budget(df_clean: pd.DataFrame) -> list:
    """Budget para el JSON de OKR H2 managerial: mismo grano que el budget del JSON principal pero con
    Packages General abierto por product_type (split_pkg_budget, proporciones fijas). Solo NR y FVM.
    Año fiscal completo (abr -> mar): las metas del H2 llegan hasta marzo."""
    if df_clean is None or df_clean.empty:
        return []
    b = split_ds_ticket_budget(split_pkg_budget(agg_b2b_budget(df_clean, full_fy=True)))
    b = b.groupby(["fecha", "pais", "parent_channel", "producto", "product_type", "ds_ticket"], as_index=False).agg(
        gross_bookings=("gross_bookings", "sum"), net_revenue=("net_revenue", "sum"), fvm=("fvm", "sum")
    ).round({"gross_bookings": 2, "net_revenue": 2, "fvm": 2})
    return b.to_dict(orient="records")


def _load_forecast_diario(base: str) -> pd.DataFrame:
    """Lee raw.b2bfc1_<gd|ri> del Datalake (salida de Proceso_Distribucion_Diaria, ver
    /distribucion-diaria). Las columnas vienen como texto por ODBC: se convierten las metricas.
    Si la tabla viene vacia devuelve DataFrame vacio (se aplica el fallback a Drive mas abajo)."""
    df = fetch(f"SELECT fecha, lob_canal, pais, producto, partner, orders, gross_bookings, "
               f"net_revenue, fvm, cost_of_installments, financial_results FROM raw.b2bfc1_{base.lower()}", f"Forecast {base.upper()}")
    if df.empty:
        print(f"  AVISO: raw.b2bfc1_{base.lower()} vacia — Forecast queda vacio")
        return pd.DataFrame()
    df["fecha"] = pd.to_datetime(df["fecha"]).dt.strftime("%Y-%m-%d")
    for c in ("orders", "gross_bookings", "net_revenue", "fvm"):
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0)
    apply_pais_overrides(df)
    return add_rg_rows_proj(df)


def agg_forecast_b2bc(df: pd.DataFrame) -> pd.DataFrame:
    """B2B2C: mismo grano que agg_budget (fecha, pais, producto, partner). GD y RI dan
    el mismo B2B2C (mismo modelo/factores), así que alcanza con una sola base."""
    if df.empty:
        return df
    d = df[df["lob_canal"].str.startswith("B2B2C")].copy()
    d["canal"] = canal_de_lob(d["lob_canal"])   # filtro Canal del Daily B2B2C
    return d.groupby(["fecha", "pais", "producto", "partner", "canal"], as_index=False).agg(
        orders=("orders", "sum"), gross_bookings=("gross_bookings", "sum"),
        net_revenue=("net_revenue", "sum"), fvm=("fvm", "sum"),
    ).round({"gross_bookings": 2, "net_revenue": 2, "fvm": 2})


def agg_forecast_b2b(df: pd.DataFrame) -> pd.DataFrame:
    """B2B (MAY+MIN combinados): mismo grano y mapeo de canal que agg_b2b_budget
    (fecha, pais, parent_channel, producto — sin partner)."""
    if df.empty:
        return df
    d = df[df["lob_canal"].isin(["B2B-MAY", "B2B-MIN"])].copy()
    d["parent_channel"] = d["lob_canal"].map({"B2B-MAY": "API", "B2B-MIN": "Agencias afiliadas"})
    return d.groupby(["fecha", "pais", "parent_channel", "producto"], as_index=False).agg(
        orders=("orders", "sum"), gross_bookings=("gross_bookings", "sum"),
        net_revenue=("net_revenue", "sum"), fvm=("fvm", "sum"),
    ).round({"gross_bookings": 2, "net_revenue": 2, "fvm": 2})


# Overrides New/Existing (hunting) por partner: viven en hunting_rules.py, compartido con
# P&L_Managerial/actuals_gestional_upload.py. Se aplican en TODAS las fuentes: actuals, LY y
# proyecciones (budget/runrate).
from hunting_rules import FORCE_NEW_PARTNERS, FORCE_EXISTING_PARTNERS, apply_overrides


def _apply_force_new(df: pd.DataFrame) -> None:
    """account_type = 'New' / 'Existing' para los partners de FORCE_NEW_PARTNERS /
    FORCE_EXISTING_PARTNERS (match normalizado)."""
    p = df["partner"].astype(str).str.strip().str.lower()
    df.loc[p.isin(FORCE_NEW_PARTNERS), "account_type"] = "New"
    df.loc[p.isin(FORCE_EXISTING_PARTNERS), "account_type"] = "Existing"


# Bloques de datos cuya query falló después de los reintentos de fetch(). Si hay alguno,
# NO se sube nada (decisión de Diego 2026-09-25, auditoría): quedan en Drive los JSON del
# día anterior completos, en vez de pisar un bloque bueno con uno vacío. La corrida sale con
# código 1, así auto_update_reales.ps1 también corta antes de deployar.
_FAILED_BLOCKS = []

print(f"\n--- Actuals FY{YEAR_BUDGET} ---")
# Debe quedar DESPUÉS del print de arriba: reales.py ejecuta este archivo solo hasta ese print.
# Las queries son independientes: van todas en paralelo y cada bloque toma la suya con fetched().
_QUERIES = {
    "Actuals":           build_actuals_query(ACTUALS_FROM, YESTERDAY),
    "LY":                build_actuals_query(LY_FROM, LY_TO),
    "B2B GD actuals":    build_b2b_gd_query(ACTUALS_FROM, YESTERDAY),
    "B2B GD LY":         build_b2b_gd_query(LY_FROM, LY_TO),
    "B2B RI actuals":    build_b2b_ri_query(ACTUALS_FROM, YESTERDAY),
    "B2B RI LY":         build_b2b_ri_query(LY_FROM, LY_TO),
    "B2B GD LY ext":     build_b2b_gd_query(LY_EXT_FROM, LY_EXT_TO),
    **{f"Actuals FY rest {i}": build_actuals_query(a, b) for i, (a, b) in enumerate(ACT_FY_REST_RANGES)},
    **{f"LY FY rest {i}":      build_actuals_query(a, b) for i, (a, b) in enumerate(LY_FY_REST_RANGES)},
    "B2B RI LY ext":     build_b2b_ri_query(LY_EXT_FROM, LY_EXT_TO),
    "B2C":               build_b2c_query(ACTUALS_FROM, YESTERDAY),
    "B2C LY":            build_b2c_query(LY_FROM, LY_TO),
    "Budget":            BUDGET_QUERY,
    "Cartera":           CARTERA_QUERY,
    "Directores B2B2C":  DIRECTORES_B2B2C_QUERY,
    "lob_canal values":  LOB_CANAL_DIAG_QUERY,
    "B2B Budget GD":     B2B_BUDGET_GD_QUERY,
    "B2B Budget RI":     B2B_BUDGET_RI_QUERY,
    "B2B2C Run Rate":    B2B2C_RR_QUERY,
    "B2B Run Rate GD":   B2B_RR_GD_QUERY,
    "B2B Run Rate RI":   B2B_RR_RI_QUERY,
    "B2B2C Last RR":     B2B2C_LRR_QUERY,
    "B2B Last RR GD":    B2B_LRR_GD_QUERY,
    "B2B Last RR RI":    B2B_LRR_RI_QUERY,
    "FVM Neg B2B GD":    build_b2b_fvm_neg_query("gd", FVM_NEG_FROM, YESTERDAY),
    "FVM Neg B2B RI":    build_b2b_fvm_neg_query("ri", FVM_NEG_FROM, YESTERDAY),
    "FVM Neg B2B2C":     build_b2b2c_fvm_neg_query(FVM_NEG_FROM, YESTERDAY),
    "FVM Apert B2B GD":  build_b2b_fvm_apert_query("gd", FVM_NEG_FROM, YESTERDAY),
    "FVM Apert B2B RI":  build_b2b_fvm_apert_query("ri", FVM_NEG_FROM, YESTERDAY),
    "FVM Apert B2B2C":   build_b2b2c_fvm_apert_query(FVM_NEG_FROM, YESTERDAY),
}
print(f"  Lanzando {len(_QUERIES)} queries ({FETCH_WORKERS} en paralelo)...")
_pool = ThreadPoolExecutor(max_workers=FETCH_WORKERS)
_jobs = {label: _pool.submit(fetch, q, label) for label, q in _QUERIES.items()}
_pool.shutdown(wait=False)


def fetched(label: str) -> pd.DataFrame:
    return _jobs[label].result()


df_actuals = clean_actuals(fetched("Actuals"))
_apply_force_new(df_actuals)

print(f"\n--- Actuals LY (FY{str((TODAY.year - 1) % 100).zfill(2)}) ---")
df_ly = clean_actuals(fetched("LY"))
_apply_force_new(df_ly)

print("\n--- Budget ---")
df_budget = clean_budget(fetched("Budget"))
# FVM de Viajes Naranja FY27 redistribuido (todavía no está en raw.b2b_budget_gd): budget_ajustes.py
aplicar_ajuste_fvm_naranja(df_budget, _parse_fecha_budget)

def _map_stage(partner_series: pd.Series, cmap: dict) -> pd.Series:
    """Clasifica New/Existing joineando por nombre de partner NORMALIZADO
    (strip + lower). raw.b2brr_gd, raw.b2b_budget_gd y la cartera de ComDev
    difieren en capitalizacion para el mismo partner ('Turismocity' vs
    'TurismoCity', 'Elo'/'ELO', 'Visa'/'VISA', 'Itau card'/'Itau Card'): un
    .map() case-sensitive los tiraba a 'Existing' (bug: TurismoCity ~110k/mes
    quedaba fuera de 'New Account Net Revenues' B2B2C)."""
    return partner_series.astype(str).str.strip().str.lower().map(cmap).fillna("Existing")


def _map_tier(df: pd.DataFrame, tmap_pais: dict, tmap: dict) -> pd.Series:
    """Tier de la cartera joineando por (partner, pais) normalizados: el mismo partner
    tiene tier distinto segun el pais (Latam: Tier-1 en Brasil, Tier-3 en Argentina;
    BBVA, Mastercard, Sky, WL Hotels idem). Antes era solo por partner con MAX(), que
    le ponia a Latam Brasil el Tier-3 de otro pais. Si el partner no esta en la cartera
    para ese pais (Xcaret Other Countries, CUTC USA) cae al tier a nivel
    partner (MAX entre paises, el comportamiento anterior)."""
    p = df["partner"].astype(str).str.strip().str.lower()
    c = df["pais"].astype(str).str.strip().str.lower() if "pais" in df.columns else pd.Series("", index=df.index)
    by_pais = pd.Series([tmap_pais.get(k) for k in zip(p, c)], index=df.index)
    return by_pais.fillna(p.map(tmap)).fillna("Unknown")


print("\n--- Director por partner B2B2C ---")
try:
    b2b2c_director_map = build_b2b2c_director_map(fetched("Directores B2B2C"))
    print(f"  {len(b2b2c_director_map)} partners | sin director: {sum(v == 'Sin director' for v in b2b2c_director_map.values())}")
except Exception as e:
    b2b2c_director_map = {}
    print(f"  AVISO: directores B2B2C no disponibles ({e!r}); el filtro de director queda sin B2B2C")

print("\n--- Cartera (stage/tier para budget) ---")
cartera_map = {}
tier_map = {}
tier_map_pais = {}
try:
    df_cartera = fetched("Cartera")
    df_cartera["_p"] = df_cartera["partner_homologado_2"].astype(str).str.strip().str.lower()
    df_cartera["_c"] = df_cartera["country"].astype(str).str.strip().str.lower()
    # stage sigue a nivel partner (MAX entre paises, igual que antes)
    _por_partner = df_cartera.groupby("_p").agg(stage=("stage", "max"), estatus_tier=("estatus_tier", "max"))
    cartera_map = _por_partner["stage"].dropna().to_dict()
    tier_map = _por_partner["estatus_tier"].dropna().to_dict()
    tier_map_pais = {
        (p, c): v
        for p, c, v in zip(df_cartera["_p"], df_cartera["_c"], df_cartera["estatus_tier"])
        if pd.notna(v)
    }
    # Overrides de negocio (hunting_rules.py): forzados a New / a Existing
    apply_overrides(cartera_map)
    df_budget["stage"] = _map_stage(df_budget["partner"], cartera_map)
    df_budget["tier"]  = _map_tier(df_budget, tier_map_pais, tier_map)
    print(f"  Hunting: {(df_budget['stage']=='New').sum():,} filas | Farming: {(df_budget['stage']=='Existing').sum():,} filas")
except Exception as e:
    print(f"  WARN cartera query failed: {e}")
    _FAILED_BLOCKS.append('Cartera (stage/tier)')
    df_budget["stage"] = "Existing"
    df_budget["tier"]  = "Unknown"

print("\n--- B2B GD ---")
df_b2b_gd    = clean_b2b(fetched("B2B GD actuals"))
df_b2b_gd_ly = clean_b2b(fetched("B2B GD LY"))

print("\n--- B2B RI ---")
df_b2b_ri    = clean_b2b(fetched("B2B RI actuals"))
df_b2b_ri_ly = clean_b2b(fetched("B2B RI LY"))
# FVM Negativo (más abajo) cuadra su query RI pura contra el RI del Daily: se le pasa el RI SIN el reemplazo de
# Dest. Serv. API (esa pestaña sigue 100% por Recognition, a nivel transacción).
df_b2b_ri_puro = df_b2b_ri
df_b2b_ri    = ri_ds_api_desde_gd(df_b2b_ri,    df_b2b_gd,    "actuals")
df_b2b_ri_ly = ri_ds_api_desde_gd(df_b2b_ri_ly, df_b2b_gd_ly, "LY")

# Cruceros B2B Brasil (2026-11-19, pedido de antonella.difranco): no está en el Datalake, sale del CSV de la plataforma
# de cruceros en la carpeta de Drive del Daily (cruceros_sync.py). Solo GB y órdenes (NR/FVM 0), Agencias afiliadas.
# Va después de FVM Negativo (df_b2b_ri_puro) y de Dest. Serv. API; sin LY. Si falla, el Daily sigue sin cruceros.
print("\n--- Cruceros (CSV) ---")
try:
    from cruceros_sync import build as build_cruceros
    from recurrencia_sync import drive_service as _cru_drive
    _cru_gd, _cru_ri = build_cruceros(fetch, None if os.getenv("CRUCEROS_CSV") else _cru_drive(), ACTUALS_FROM, YESTERDAY)
    df_b2b_gd = pd.concat([df_b2b_gd, _cru_gd], ignore_index=True)
    df_b2b_ri = pd.concat([df_b2b_ri, _cru_ri], ignore_index=True)
except Exception as e:
    print(f"  WARN cruceros: {e} — el Daily sigue sin cruceros")

# LY ext: no crítico (solo el YoY de las semanas proyectadas). Si falla, el Tracker muestra "—".
def _fetched_ly_ext(label: str) -> pd.DataFrame:
    try:
        return clean_b2b(fetched(label))
    except Exception as e:
        print(f"  WARN {label} fallo ({e}); el YoY de las semanas proyectadas queda vacío")
        return pd.DataFrame()
df_b2b_gd_ly_ext = _fetched_ly_ext("B2B GD LY ext")

# Actuals / LY FY rest (portada del Flow). No críticos para el resto del Daily: si una query falla,
# la portada muestra esos meses vacíos / "—", pero no se corta la corrida.
def _fetched_fy_rest(prefix: str, n: int) -> pd.DataFrame:
    parts = []
    for i in range(n):
        label = f"{prefix} {i}"
        try:
            d = clean_actuals(fetched(label))
            _apply_force_new(d)
            parts.append(d)
        except Exception as e:
            print(f"  WARN {label} fallo ({e}); esos meses quedan vacíos en la portada del Flow")
    return pd.concat(parts, ignore_index=True) if parts else pd.DataFrame()
df_act_fy_rest = _fetched_fy_rest("Actuals FY rest", len(ACT_FY_REST_RANGES))
df_ly_fy_rest  = _fetched_fy_rest("LY FY rest", len(LY_FY_REST_RANGES))
df_b2b_ri_ly_ext = _fetched_ly_ext("B2B RI LY ext")
if not df_b2b_ri_ly_ext.empty and not df_b2b_gd_ly_ext.empty:
    df_b2b_ri_ly_ext = ri_ds_api_desde_gd(df_b2b_ri_ly_ext, df_b2b_gd_ly_ext, "LY ext")

print("\n--- Budget LOB diagnostic ---")
try:
    df_lob_diag = fetched("lob_canal values")
    for _, row in df_lob_diag.iterrows():
        print(f"  lob_canal='{row['lob_canal']}': {int(row['n']):,} rows | NR={row['nr_sum']:,.0f} | GB={row['gb_sum']:,.0f}")
except Exception as e:
    print(f"  WARN diag failed: {e}")

print("\n--- B2B Budget GD ---")
try:
    df_b2b_budget_gd = clean_budget(fetched("B2B Budget GD"))
except Exception as e:
    print(f"  WARN B2B budget GD query failed: {e}")
    _FAILED_BLOCKS.append('B2B Budget GD')
    df_b2b_budget_gd = pd.DataFrame()

print("\n--- B2B Budget RI ---")
try:
    df_b2b_budget_ri = clean_budget(fetched("B2B Budget RI"))
except Exception as e:
    print(f"  WARN B2B budget RI query failed: {e}")
    _FAILED_BLOCKS.append('B2B Budget RI')
    df_b2b_budget_ri = pd.DataFrame()
df_b2b_budget_ri = ri_ds_api_desde_gd(df_b2b_budget_ri, df_b2b_budget_gd, "budget")

print("\n--- Run Rate B2B2C ---")
try:
    df_b2bc_rr = clean_budget(fetched("B2B2C Run Rate"))
    if not df_b2bc_rr.empty and 'partner' in df_b2bc_rr.columns:
        df_b2bc_rr["stage"] = _map_stage(df_b2bc_rr["partner"], cartera_map)
        df_b2bc_rr["tier"]  = _map_tier(df_b2bc_rr, tier_map_pais, tier_map)
except Exception as e:
    print(f"  WARN B2B2C RR query failed: {e}")
    _FAILED_BLOCKS.append('B2B2C Run Rate')
    df_b2bc_rr = pd.DataFrame()

print("\n--- Run Rate B2B GD ---")
try:
    df_b2b_rr_gd = clean_budget(fetched("B2B Run Rate GD"))
except Exception as e:
    print(f"  WARN B2B RR GD query failed: {e}")
    _FAILED_BLOCKS.append('B2B Run Rate GD')
    df_b2b_rr_gd = pd.DataFrame()

print("\n--- Run Rate B2B RI ---")
try:
    df_b2b_rr_ri = clean_budget(fetched("B2B Run Rate RI"))
except Exception as e:
    print(f"  WARN B2B RR RI query failed: {e}")
    _FAILED_BLOCKS.append('B2B Run Rate RI')
    df_b2b_rr_ri = pd.DataFrame()
df_b2b_rr_ri = ri_ds_api_desde_gd(df_b2b_rr_ri, df_b2b_rr_gd, "run rate")

# Last Run Rate: mismo tratamiento que el Run Rate. Si falla no va a _FAILED_BLOCKS
# (es un goal más de comparación; el Daily sigue sin él).
print("\n--- Last Run Rate (B2B2C / B2B GD / B2B RI) ---")
def _fetch_lrr(label):
    try:
        return clean_budget(fetched(label))
    except Exception as e:
        print(f"  WARN {label} query failed: {e}")
        return pd.DataFrame()
df_b2bc_lrr   = _fetch_lrr("B2B2C Last RR")
if not df_b2bc_lrr.empty and 'partner' in df_b2bc_lrr.columns:
    df_b2bc_lrr["stage"] = _map_stage(df_b2bc_lrr["partner"], cartera_map)
    df_b2bc_lrr["tier"]  = _map_tier(df_b2bc_lrr, tier_map_pais, tier_map)
df_b2b_lrr_gd = _fetch_lrr("B2B Last RR GD")
df_b2b_lrr_ri = _fetch_lrr("B2B Last RR RI")
df_b2b_lrr_ri = ri_ds_api_desde_gd(df_b2b_lrr_ri, df_b2b_lrr_gd, "last run rate")

print("\n--- B2C (referencia) ---")
try:
    df_b2c = agg_b2c(fetched("B2C"))
except Exception as e:
    print(f"  WARN B2C query failed: {e}")
    _FAILED_BLOCKS.append('B2C')
    df_b2c = pd.DataFrame(columns=["fecha", "pais", "gross_bookings", "net_revenues", "fvm"])

print("\n--- B2C LY (referencia) ---")
try:
    df_b2c_ly = agg_b2c(fetched("B2C LY"))
except Exception as e:
    print(f"  WARN B2C LY query failed: {e}")
    _FAILED_BLOCKS.append('B2C LY')
    df_b2c_ly = pd.DataFrame(columns=["fecha", "pais", "gross_bookings", "net_revenues", "fvm"])

print("\n--- Forecast (Datalake raw.b2bfc1_gd / raw.b2bfc1_ri) ---")
# NO se agrega a _FAILED_BLOCKS: si la tabla falla o viene vacía no debe abortar la corrida de
# reales del día; se reusa el último Forecast publicado en Drive (ver más abajo).
try:
    df_forecast_gd = _load_forecast_diario("gd")
    df_forecast_ri = _load_forecast_diario("ri")
except Exception as e:
    print(f"  WARN Forecast diario failed: {e}")
    df_forecast_gd = pd.DataFrame()
    df_forecast_ri = pd.DataFrame()
if not df_forecast_ri.empty and not df_forecast_gd.empty:
    df_forecast_ri = ri_ds_api_desde_gd(df_forecast_ri, df_forecast_gd, "forecast")

print("\n--- Unique Buyers (KR H2 White Labels) ---")
# No va a _FAILED_BLOCKS: si falla, el JSON sale sin el bloque y okr_builder cae al valor de Input_OKR.
try:
    _ub = fetch(UB_QUERY, "Unique Buyers")
    _ub_tot = fetch(UB_TOTAL_QUERY, "Unique Buyers total")
    _ub["reservation_year_month"] = _ub["reservation_year_month"].astype(str).str[:7]
    _ub["partner_homologado_2"] = _ub["partner_homologado_2"].fillna("Sin asignar")
    df_unique_buyers = _ub.rename(columns={"reservation_year_month": "ym", "country_code": "pais",
                                           "channel": "canal", "partner_homologado_2": "partner"})
    unique_buyers_total = {str(k)[:7]: int(v) for k, v in zip(_ub_tot["reservation_year_month"], _ub_tot["clientes_unicos"])}
    # Acumulado MTD diario (Total + por pais) para seguir la metrica dia a dia en el Daily.
    _udt = fetch(UB_DAILY_TOTAL_QUERY, "Unique Buyers MTD diario total")
    _udt["pais"] = "TOTAL"
    _udp = fetch(UB_DAILY_PAIS_QUERY, "Unique Buyers MTD diario pais").rename(columns={"country_code": "pais"})
    _ud = pd.concat([_udt, _udp], ignore_index=True)
    _ud["nuevos"] = pd.to_numeric(_ud["nuevos"], errors="coerce").fillna(0).astype(int)
    _ud["ym"] = _ud["ym"].astype(str).str[:7]
    _ud = _ud.sort_values(["pais", "ym", "fecha"])
    _ud["mtd"] = _ud.groupby(["pais", "ym"])["nuevos"].cumsum()
    df_unique_buyers_daily = _ud[["fecha", "pais", "mtd"]]
except Exception as e:
    print(f"  WARN Unique Buyers failed: {e}")
    df_unique_buyers = pd.DataFrame()
    df_unique_buyers_daily = pd.DataFrame()
    unique_buyers_total = {}
try:
    unique_buyers_rolling = ub_rolling.build(fetch, YESTERDAY)
except Exception as e:
    print(f"  WARN Unique Buyers mes movil failed: {e}")
    unique_buyers_rolling = {}

print("\n--- KR Global B2B API: hoteles directos (OKR H2) ---")
# Igual que Unique Buyers: no va a _FAILED_BLOCKS; si falla, okr_builder deja el valor de Input_OKR.
try:
    _gh = fetch(OKR_GLOBALES_HOTELES_QUERY, "KR Global B2B API hoteles directos")
    okr_globales_hoteles = {str(r.ym)[:7]: {"dir_latam": int(r.dir_latam), "dir_glob": int(r.dir_glob),
                                            "tot_glob": int(r.tot_glob)} for r in _gh.itertuples()}
    print(f"  {okr_globales_hoteles}")
except Exception as e:
    print(f"  WARN KR Global B2B API hoteles directos failed: {e}")
    okr_globales_hoteles = {}
# Vista "por GB" del mismo KR: va aparte y, si falla, no se escribe (el KR sigue en hoteles).
try:
    _gg = fetch(OKR_GLOBALES_GB_QUERY, "KR Global B2B API GB directos")
    okr_globales_gb = {str(r.ym)[:7]: {"gb_dir_glob": float(r.gb_dir_glob or 0), "gb_tot_glob": float(r.gb_tot_glob or 0)}
                       for r in _gg.itertuples()}
    print(f"  GB: {okr_globales_gb}")
except Exception as e:
    print(f"  WARN KR Global B2B API GB directos failed: {e}")
    okr_globales_gb = {}

print("\n--- KR Global B2B API: Price Competitiveness ex-Latam (OKR H2) ---")
# Igual que hoteles directos: si falla, okr_builder deja el valor de Input_OKR. Una entrada por semana ISO;
# cerrada = la semana terminó (domingo <= ayer). okr_builder toma la última cerrada de cada mes (mes del lunes).
try:
    _pc = fetch(OKR_PRICE_COMP_QUERY, "KR Global B2B API Price Competitiveness (Metabase 170299)")
    okr_price_competitiveness = {}
    for r in _pc.itertuples():
        if pd.isna(r.total) or not r.total or pd.isna(r.adverso):
            continue
        _anio, _sem = (int(x) for x in str(r.anio_semana).split("-"))
        _lunes = date.fromisocalendar(_anio, _sem, 1)
        okr_price_competitiveness[str(r.anio_semana)] = {
            "lunes": _lunes.isoformat(), "pct": round(float(r.adverso) / float(r.total) * 100, 2),
            "cerrada": _lunes + timedelta(days=6) <= YESTERDAY}
    print(f"  {okr_price_competitiveness}")
except Exception as e:
    print(f"  WARN KR Global B2B API Price Competitiveness failed: {e}")
    okr_price_competitiveness = {}

print("\n--- Accelerate Recurrence (KR H2 B2B HTML) ---")
# Agencias de alta frecuencia por semana comercial x pais (solo canal HTML). La query es copia de la card
# Metabase 171400 (recurrencia_alta_frecuencia.sql). Definicion del equipo (2026-10-16): foto del mes
# (es_cierre_mes = 1) / semana intermedia = mtd_frecuentes_vivas; rolling L4W = roll_frecuentes_vivas.
# Va en su propio archivo, recurrencia_b2b.json (ver recurrencia_sync.py, que tambien se corre solo a mano).
# No va a _FAILED_BLOCKS: si la query falla, en Drive queda el de la corrida anterior y la sync sigue.
from recurrencia_sync import build_recurrencia, upload as upload_recurrencia, RECUR_FILE_NAME
try:
    recurrencia_payload = build_recurrencia(fetch)
except Exception as e:
    print(f"  WARN Accelerate Recurrence failed: {e} — queda el {RECUR_FILE_NAME} anterior en Drive")
    recurrencia_payload = None
# Detalle por agencia (pestania Recurrencia de HTML WORLD): misma query + KAM / pais / GB; mismo criterio (no corta la sync).
from recurrencia_sync import build_recurrencia_agencias, AGENCIAS_FILE_NAME
try:
    recurrencia_ag_payload = build_recurrencia_agencias(fetch, recurrencia_payload)
except Exception as e:
    print(f"  WARN Recurrencia por agencia failed: {e} — queda el {AGENCIAS_FILE_NAME} anterior en Drive")
    recurrencia_ag_payload = None
# Pestania Semanal de HTML WORLD: agencias con compra (misma base que la card de recurrencia), cartera, afiliaciones y GB B2C (Share D!).
# Mismo criterio: no corta la sync; si falla queda el semanal_html.json anterior.
from semanal_sync import build_semanal, FILE_NAME as SEMANAL_FILE_NAME
try:
    semanal_payload = build_semanal(fetch)
except Exception as e:
    print(f"  WARN Semanal HTML WORLD failed: {e} — queda el {SEMANAL_FILE_NAME} anterior en Drive")
    semanal_payload = None

print("\n--- Overs Media Sales (P&L Dashboard B2B > Marketing & Media Investment) ---")
# Overs (sobrecomision) por mes negociado, real y forecast, en USD. La query es copia del modelo Metabase 94359 con el filtro de la
# card 115835 (overs_media_sales.sql; ver overs_sync.py, que tambien se corre solo a mano). Va en su propio archivo,
# overs_media_sales.json, que lee getOversData_() en Dashboard_B2B_WLs/Codigo.js. Mismo criterio que la recurrencia: no va a
# _FAILED_BLOCKS; si la query falla queda el de la corrida anterior en Drive y la sync sigue.
from overs_sync import build_overs, upload as upload_overs, mark_error as mark_overs_error, OVERS_FILE_NAME
overs_error = None
try:
    overs_payload = build_overs(fetch)
except Exception as e:
    print(f"  WARN Overs Media Sales failed: {e} — queda el {OVERS_FILE_NAME} anterior en Drive (con el error anotado: el tablero lo muestra)")
    overs_payload = None
    overs_error = str(e)

# TC implícito B2C de los meses abiertos (2026-11-09): pisa el TC proyectado de tc_plana_flat en el Organic del Daily
# (ver fx_implicito_sync.py). Mismo criterio que los Overs: si falla queda el fx_implicito.json anterior.
print("\n--- TC implícito (Organic, mes abierto) ---")
from fx_implicito_sync import build_fx_implicito, upload as upload_fx_impl, FX_IMPL_FILE_NAME
try:
    fx_impl_payload = build_fx_implicito(fetch, YESTERDAY)
    print("  " + " | ".join(f"{d['pais']} {d['ym']} {d['tc']:,.4f}" for d in fx_impl_payload["detalle"]))
except Exception as e:
    print(f"  WARN TC implícito failed: {e} — queda el {FX_IMPL_FILE_NAME} anterior en Drive")
    fx_impl_payload = None

print("\n--- FVM Negativo (landing FVM_Negativo) ---")
# No va a _FAILED_BLOCKS: si una query falla o el FVM total no cuadra contra el del Daily,
# NO se sube fvm_negativo.json (queda el de la corrida anterior) y el resto del Daily sigue igual.
FVM_NEG_DIMS_B2B   = ["pais", "parent_channel", "producto_original", "product_type", "gateway", "shopping_flow_source"]
FVM_NEG_DIMS_B2B2C = ["pais", "partner", "producto", "viaje"]


def clean_fvm_neg(df: pd.DataFrame, dims: list) -> pd.DataFrame:
    df = df.rename(columns={"productooriginal": "producto"}).copy()
    df["ym"] = (pd.to_numeric(df["anio"]).astype(int).astype(str) + "-"
                + pd.to_numeric(df["mes"]).astype(int).astype(str).str.zfill(2))
    for c in ("fvm_neg", "fvm_neg_comp", "fvm_total"):
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0).round(2)
    for c in ("tx_neg", "tx_neg_comp", "tx_total"):
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0).astype(int)
    if "partner" in dims:
        df["partner"] = df["partner"].fillna("Sin asignar")
    for c in dims:
        df[c] = df[c].fillna("N/A").astype(str).str.strip()
    if "product_type" in dims:   # mismo arreglo de acento que clean_b2b
        df["product_type"] = df["product_type"].str.replace(r"^Espect.*$", "Espectáculos", regex=True)
    return df


def fvm_neg_block(df: pd.DataFrame, dims: list, niveles_tx: dict) -> dict:
    """detalle: FVM negativo por dims del drill-down, por criterio (fvm_tx = transacción,
    fvm_comp = componente). niveles_tx: {nivel: dims} con conteos de tx exactos (sumables)."""
    det = (df[df["nivel"] == "detalle"][["ym"] + dims + ["fvm_neg", "fvm_neg_comp"]]
           .rename(columns={"fvm_neg": "fvm_tx", "fvm_neg_comp": "fvm_comp"}))
    out = {"detalle": to_compact(det.sort_values(["ym", "fvm_tx"]))}
    for nivel, d in niveles_tx.items():
        out[nivel] = to_compact(df[df["nivel"] == nivel][
            ["ym"] + d + ["tx_neg", "tx_neg_comp", "tx_total", "fvm_neg", "fvm_neg_comp", "fvm_total"]])
    return out


def _cuadre_fvm_neg(df_neg: pd.DataFrame, nivel_tx: str, df_daily: pd.DataFrame, nombre: str) -> bool:
    """El FVM de TODAS las transacciones (fvm_total) tiene que dar igual al FVM del Daily, mes a mes."""
    neg   = df_neg[df_neg["nivel"] == nivel_tx].groupby("ym")["fvm_total"].sum()
    df_daily = df_daily[df_daily["pais"] != RG_PAIS]   # RG = ajuste COI Brasil: no es una transacción
    daily = df_daily.assign(ym=df_daily["fecha"].str[:7]).groupby("ym")["fvm"].sum()
    ok = True
    for ym, v in neg.items():
        if ym < str(ACTUALS_FROM)[:7]:
            continue   # el Daily arranca en enero: los meses del FY anteriores no se pueden cruzar
        d = float(daily.get(ym, 0.0))
        if abs(v - d) > max(1000.0, abs(d) * 1e-4):   # el Daily redondea el FVM por fila
            ok = False
            print(f"  ERROR cuadre FVM Negativo {nombre} {ym}: total={v:,.0f} vs Daily={d:,.0f}")
    return ok


FVM_APERT_TOP_HOTELES = 40   # por país, por FVM negativo de todo el período; el resto va a "Otros hoteles"
FVM_APERT_OTROS_HOTEL = "Otros hoteles"


def clean_fvm_apert(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["ym"] = (pd.to_numeric(df["anio"]).astype(int).astype(str) + "-"
                + pd.to_numeric(df["mes"]).astype(int).astype(str).str.zfill(2))
    for c in ("fvm_neg", "fvm_total"):
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0).round(2)
    for c in ("tx_neg", "tx_total"):
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0).astype(int)
    for c in ("pais", "producto", "valor"):
        df[c] = df[c].fillna("N/A").astype(str).str.strip()
    return df


def fvm_apert_block(df: pd.DataFrame) -> dict:
    """{apertura: compact(ym, pais, producto, valor, fvm_neg, tx_neg, tx_total, fvm_total)}. Hotel: top por país +
    "Otros hoteles" = total del producto (hotel_total) menos los del top, así cada apertura suma el total de su producto."""
    cols = ["ym", "pais", "producto", "valor", "fvm_neg", "tx_neg", "tx_total", "fvm_total"]
    out = {}
    for ap in ("medio_pago", "cuotas", "aerolinea"):
        out[ap] = to_compact(df[df["apertura"] == ap][cols].sort_values(["ym", "fvm_neg"]))
    h = df[df["apertura"] == "hotel"]
    rank = h.groupby(["pais", "valor"])["fvm_neg"].sum().reset_index().sort_values("fvm_neg")
    top = rank.groupby("pais").head(FVM_APERT_TOP_HOTELES)[["pais", "valor"]]
    kept = h.merge(top, on=["pais", "valor"])
    met = ["fvm_neg", "tx_neg", "tx_total", "fvm_total"]
    tot = df[df["apertura"] == "hotel_total"].groupby(["ym", "pais", "producto"])[met].sum()
    otros = tot.sub(kept.groupby(["ym", "pais", "producto"])[met].sum(), fill_value=0).reset_index()
    otros["valor"] = FVM_APERT_OTROS_HOTEL
    hot = pd.concat([kept[cols], otros[cols]], ignore_index=True)
    hot = hot[(hot["tx_total"] > 0) | (hot["fvm_neg"].round(0) != 0)]
    hot["fvm_neg"] = hot["fvm_neg"].round(2)
    hot["fvm_total"] = hot["fvm_total"].round(2)
    out["hotel"] = to_compact(hot.sort_values(["ym", "fvm_neg"]))
    return out


def _cuadre_fvm_apert(df_ap: pd.DataFrame, df_neg: pd.DataFrame, nivel_tx: str, nombre: str) -> bool:
    """Las aperturas son la misma transacción que el bloque principal: por mes, el FVM total, el FVM negativo y las
    tx negativas de 'medio_pago' (toda tx tiene uno, N/A incluido) tienen que dar igual que el nivel tx del bloque."""
    met = ["fvm_total", "fvm_neg", "tx_neg"]
    ap = df_ap[df_ap["apertura"] == "medio_pago"].groupby("ym")[met].sum()
    ng = df_neg[df_neg["nivel"] == nivel_tx].groupby("ym")[met].sum()
    diff = ap.sub(ng, fill_value=0).abs()
    # mismas tolerancias que _cuadre_fvm_neg: las dos queries corren en paralelo y cada fila viene redondeada
    tol = ng.reindex(diff.index).fillna(0).abs().mul(1e-4).clip(lower=1000.0)
    bad = diff[(diff["fvm_total"] > tol["fvm_total"]) | (diff["fvm_neg"] > tol["fvm_neg"])
               | (diff["tx_neg"] > ng.reindex(diff.index)["tx_neg"].fillna(0).mul(1e-3).clip(lower=2))]
    for ym, r in bad.iterrows():
        print(f"  ERROR cuadre aperturas FVM Negativo {nombre} {ym}: dif FVM {r['fvm_total']:,.0f}"
              f" / FVM neg {r['fvm_neg']:,.0f} / tx neg {r['tx_neg']:,.0f}")
    return bad.empty


fvm_neg_bytes = None
try:
    _neg_gd  = clean_fvm_neg(fetched("FVM Neg B2B GD"), FVM_NEG_DIMS_B2B)
    _neg_ri  = clean_fvm_neg(fetched("FVM Neg B2B RI"), FVM_NEG_DIMS_B2B)
    _neg_b2c = clean_fvm_neg(fetched("FVM Neg B2B2C"),  FVM_NEG_DIMS_B2B2C)
    _cuadres = [_cuadre_fvm_neg(_neg_gd,  "tx",         df_b2b_gd,  "B2B GD"),
                _cuadre_fvm_neg(_neg_ri,  "tx",         df_b2b_ri_puro, "B2B RI"),
                _cuadre_fvm_neg(_neg_b2c, "tx_partner", df_actuals, "B2B2C")]
    if all(_cuadres):
        _niveles_b2b = {"tx": ["pais", "parent_channel", "producto_original"]}
        fvm_neg_payload = {
            "meta": {
                "generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
                "desde": str(FVM_NEG_FROM),
                "hasta": str(YESTERDAY),
                "criterio": ("Mismo FVM que el Daily. tx: transacción con FVM < 0 (suma de sus productos "
                             "en el mes). comp: componente (tx x dimensiones) con FVM < 0 aunque la "
                             "transacción gane."),
            },
            "b2b_gd": fvm_neg_block(_neg_gd, FVM_NEG_DIMS_B2B, _niveles_b2b),
            "b2b_ri": fvm_neg_block(_neg_ri, FVM_NEG_DIMS_B2B, _niveles_b2b),
            "b2b2c":  fvm_neg_block(_neg_b2c, FVM_NEG_DIMS_B2B2C,
                                    {"tx_producto": ["pais", "partner", "producto"],
                                     "tx_partner":  ["pais", "partner"]}),
        }
        # Aperturas (solo Ownia): si fallan o no cuadran, el JSON sale igual sin ellas (la landing muestra el aviso).
        try:
            for _bk, _lbl, _ng, _nv in (("b2b_gd", "FVM Apert B2B GD", _neg_gd, "tx"),
                                        ("b2b_ri", "FVM Apert B2B RI", _neg_ri, "tx"),
                                        ("b2b2c",  "FVM Apert B2B2C",  _neg_b2c, "tx_partner")):
                _ap = clean_fvm_apert(fetched(_lbl))
                if _cuadre_fvm_apert(_ap, _ng, _nv, _bk):
                    fvm_neg_payload[_bk]["aperturas"] = fvm_apert_block(_ap)
                else:
                    print(f"  AVISO: {_bk} sin aperturas (no cuadran con el FVM Negativo)")
        except Exception as e:
            print(f"  WARN aperturas FVM Negativo failed: {e} — el JSON sale sin aperturas")
        fvm_neg_bytes = json.dumps(fvm_neg_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        for _k, _d in (("GD", _neg_gd), ("RI", _neg_ri), ("B2B2C", _neg_b2c)):
            _t = _d[_d["nivel"] != "detalle"]
            if _k == "B2B2C":
                _t = _t[_t["nivel"] == "tx_partner"]
            print(f"  {_k}: FVM negativo tx {_t['fvm_neg'].sum():,.0f} / comp {_t['fvm_neg_comp'].sum():,.0f}"
                  f" | tx negativas {_t['tx_neg'].sum():,} / con componente negativo {_t['tx_neg_comp'].sum():,}"
                  f" de {_t['tx_total'].sum():,}")
        print(f"FVM Negativo JSON: {len(fvm_neg_bytes)//1024:.0f} KB  cuadre=OK")
    else:
        print(f"  AVISO: NO se sube {FVM_NEG_JSON_FILE_NAME} (no cuadra con el FVM del Daily) — queda el de la corrida anterior.")
except Exception as e:
    print(f"  WARN FVM Negativo failed: {e} — NO se sube {FVM_NEG_JSON_FILE_NAME}, queda el de la corrida anterior.")

# ==============================================================================
# 5) AGREGAR Y CONSTRUIR JSON
# ==============================================================================

print("\n--- Agregando ---")
df_act          = agg_actuals(df_actuals)
df_lya          = agg_actuals(df_ly)
def _agg_monthly(df: pd.DataFrame) -> pd.DataFrame:
    """agg_actuals a grano mensual (fecha = 1ro de mes): solo lo usa la portada del Flow."""
    if df.empty:
        return pd.DataFrame()
    df = df.copy()
    df["fecha"] = df["fecha"].str[:7] + "-01"
    return agg_actuals(df)
df_acta_fy_rest = _agg_monthly(df_act_fy_rest)
df_lya_fy_rest  = _agg_monthly(df_ly_fy_rest)
df_bud          = agg_budget(df_budget)
df_b2b_gd_agg   = agg_b2b(df_b2b_gd)
df_b2b_gd_ly_ag = agg_b2b(df_b2b_gd_ly)
df_b2b_ri_agg   = agg_b2b(df_b2b_ri)
df_b2b_ri_ly_ag = agg_b2b(df_b2b_ri_ly)
df_b2b_bud_gd   = agg_b2b_budget(df_b2b_budget_gd) if not df_b2b_budget_gd.empty else pd.DataFrame()
df_b2b_bud_ri   = agg_b2b_budget(df_b2b_budget_ri) if not df_b2b_budget_ri.empty else pd.DataFrame()
df_b2bc_rr_agg  = agg_budget(df_b2bc_rr)           if not df_b2bc_rr.empty          else pd.DataFrame()
df_bud_fy_rest  = agg_budget(df_budget, fy_rest=True)
df_rr_fy_rest   = agg_budget(df_b2bc_rr, fy_rest=True) if not df_b2bc_rr.empty      else pd.DataFrame()
df_okr_bud      = agg_okr_stage_nr(df_budget)
df_okr_rr       = agg_okr_stage_nr(df_b2bc_rr)
df_b2b_rr_gd_agg = agg_b2b_budget(df_b2b_rr_gd)   if not df_b2b_rr_gd.empty        else pd.DataFrame()
df_b2b_rr_ri_agg = agg_b2b_budget(df_b2b_rr_ri)   if not df_b2b_rr_ri.empty        else pd.DataFrame()
df_b2b_rr_gd_ext = agg_b2b_budget(df_b2b_rr_gd, next_year_to=RR_EXT_TO) if not df_b2b_rr_gd.empty else pd.DataFrame()
df_b2b_rr_ri_ext = agg_b2b_budget(df_b2b_rr_ri, next_year_to=RR_EXT_TO) if not df_b2b_rr_ri.empty else pd.DataFrame()
print(f"  B2B Run Rate ene (Semanas GD/RI, hasta {RR_EXT_TO}): GD {len(df_b2b_rr_gd_ext):,} filas | RI {len(df_b2b_rr_ri_ext):,} filas")
df_b2bc_lrr_agg   = agg_budget(df_b2bc_lrr)        if not df_b2bc_lrr.empty         else pd.DataFrame()
df_lrr_fy_rest    = agg_budget(df_b2bc_lrr, fy_rest=True) if not df_b2bc_lrr.empty else pd.DataFrame()   # Baseline "Actuals + Last Run Rate" del Flow
df_b2b_lrr_gd_agg = agg_b2b_budget(df_b2b_lrr_gd)  if not df_b2b_lrr_gd.empty       else pd.DataFrame()
df_b2b_lrr_ri_agg = agg_b2b_budget(df_b2b_lrr_ri)  if not df_b2b_lrr_ri.empty       else pd.DataFrame()
df_forecast_b2bc    = agg_forecast_b2bc(df_forecast_ri)  # B2B2C: RI == GD, misma base
df_forecast_b2b_gd  = agg_forecast_b2b(df_forecast_gd)
df_forecast_b2b_ri  = agg_forecast_b2b(df_forecast_ri)
print(f"  Actuals:    {len(df_actuals):,} -> {len(df_act):,} filas")
print(f"  LY:         {len(df_ly):,} -> {len(df_lya):,} filas")
print(f"  Budget:     {len(df_budget):,} -> {len(df_bud):,} filas")
print(f"  B2B GD:     {len(df_b2b_gd):,} -> {len(df_b2b_gd_agg):,} filas")
print(f"  B2B GD LY:  {len(df_b2b_gd_ly):,} -> {len(df_b2b_gd_ly_ag):,} filas")
print(f"  B2B RI:     {len(df_b2b_ri):,} -> {len(df_b2b_ri_agg):,} filas")
print(f"  B2B RI LY:  {len(df_b2b_ri_ly):,} -> {len(df_b2b_ri_ly_ag):,} filas")
print(f"  B2B Budget GD: {len(df_b2b_budget_gd):,} -> {len(df_b2b_bud_gd):,} filas")
print(f"  B2B Budget RI: {len(df_b2b_budget_ri):,} -> {len(df_b2b_bud_ri):,} filas")
print(f"  Forecast B2B2C: {len(df_forecast_ri):,} -> {len(df_forecast_b2bc):,} filas")
print(f"  Forecast B2B GD: {len(df_forecast_gd):,} -> {len(df_forecast_b2b_gd):,} filas")
print(f"  Forecast B2B RI: {len(df_forecast_ri):,} -> {len(df_forecast_b2b_ri):,} filas")

DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"]

def _get_drive_service():
    import json as _json
    from pathlib import Path
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request
    from googleapiclient.discovery import build

    base       = Path(__file__).resolve().parent
    creds_file = base / "credentials_drive.json"
    token_file = base / "token_drive.json"

    # Método preferido: credencial OAuth propia con scope 'drive' completo.
    # Permite SOBRESCRIBIR archivos creados por otros usuarios (p.ej. los JSON de
    # Gregorio) siempre que tengas permiso de edición sobre la carpeta/archivo.
    if creds_file.exists():
        from google_auth_oauthlib.flow import InstalledAppFlow
        creds = None
        if token_file.exists():
            creds = Credentials.from_authorized_user_file(str(token_file), DRIVE_SCOPES)
        if not creds or not creds.valid:
            if creds and creds.expired and creds.refresh_token:
                creds.refresh(Request())
            else:
                flow  = InstalledAppFlow.from_client_secrets_file(str(creds_file), DRIVE_SCOPES)
                creds = flow.run_local_server(port=0)
            token_file.write_text(creds.to_json())
        return build("drive", "v3", credentials=creds)

    # Fallback: token de clasp (scope drive.file — SOLO archivos creados por esta app;
    # no puede sobrescribir archivos de otros usuarios -> HttpError 403 appNotAuthorizedToFile).
    clasprc = Path.home() / ".clasprc.json"
    tok = _json.loads(clasprc.read_text())["tokens"]["default"]

    expiry = datetime.utcfromtimestamp(tok["expiry_date"] / 1000)
    creds  = Credentials(
        token         = tok["access_token"],
        refresh_token = tok["refresh_token"],
        token_uri     = "https://oauth2.googleapis.com/token",
        client_id     = tok["client_id"],
        client_secret = tok["client_secret"],
        expiry        = expiry,
    )
    if not creds.valid:
        creds.refresh(Request())

    return build("drive", "v3", credentials=creds)


def _drive_execute(req, que=""):
    """req.execute() con reintentos cuando Drive responde cuota excedida (403 rateLimitExceeded / userRateLimitExceeded), 429 o 5xx.
    2026-12-15: en "Actualizar reales" varios pasos (Partners API, Altas directas, Price Comp, Sales Density, Pipeline B2B2C) quedaban sin
    subir por '403 Quota exceeded ... Units per minute per user' (el limite es por minuto, y el proyecto OAuth es compartido): se cortaba
    al primer error y el JSON anterior quedaba en Drive. Espera 20/40/60... s (el limite se renueva por minuto), hasta 6 intentos."""
    return _con_reintento_drive(req.execute, que)


def _con_reintento_drive(fn, que=""):
    """fn() con los reintentos de _drive_execute. 2026-12-21: para las subidas que hacen sus propios modulos (upload_overs,
    upload_fx_impl, upload_recurrencia llaman .execute() adentro, sin reintento): ese dia "Actualizar reales" dejo sin subir
    overs_media_sales.json y fx_implicito.json por la cuota por minuto. Reintenta la funcion entera (pisan por nombre: es idempotente)."""
    import time as _time
    from googleapiclient.errors import HttpError
    for intento in range(1, 7):
        try:
            return fn()
        except HttpError as e:
            st = getattr(e.resp, "status", None)
            txt = str(e)
            limite = st in (429, 500, 502, 503, 504) or (st == 403 and ("rateLimitExceeded" in txt or "userRateLimitExceeded" in txt or "Quota exceeded" in txt))
            if not limite or intento == 6:
                raise
            espera = min(20 * intento, 60)
            print(f"  AVISO Drive: cuota/limite al {que} (intento {intento}/6, HTTP {st}); reintento en {espera}s")
            _time.sleep(espera)


def _download_json_from_drive(filename: str, folder_id: str = DRIVE_FOLDER_ID, strict: bool = False):
    """Descarga y parsea un JSON ya publicado en Drive. None si no existe o falla
    (usado como fallback de Forecast, ver más abajo — nunca debe cortar la corrida)."""
    try:
        service = _get_drive_service()
        # 2026-12-21: con _drive_execute (reintenta ante 403 de cuota por minuto). Sin esto, "Partners API" quedaba sin correr entero
        # (JSON y Excel de clientes del KR) cuando la lectura caia justo en la cuota agotada.
        results = _drive_execute(service.files().list(
            q=f"name='{filename}' and '{folder_id}' in parents and trashed=false",
            fields="files(id,name)"
        ), f"buscar {filename}")
        files = results.get("files", [])
        if not files:
            return None
        content = _drive_execute(service.files().get_media(fileId=files[0]["id"]), f"leer {filename}")
        return json.loads(content)
    except Exception as e:
        if strict:   # el que llama NO puede seguir con "no existe": una lectura fallida no debe pisar el archivo con vacío
            raise
        print(f"  WARN no se pudo leer {filename} de Drive (fallback de Forecast): {e}")
        return None


# Forecast viene de raw.b2bfc1_* (Datalake). Si la query falla o la tabla viene vacía,
# _load_forecast_diario da vacío y ACÁ, en vez de subir un Forecast vacío y pisar el bueno,
# se reusa el último publicado en Drive (bug real, 2026-09-28: una corrida pisó el Forecast con vacío).
_forecast_b2bc_compact  = to_compact(df_forecast_b2bc)    if not df_forecast_b2bc.empty    else {"cols": [], "rows": []}
_forecast_b2b_gd_records = df_forecast_b2b_gd.to_dict(orient="records") if not df_forecast_b2b_gd.empty else []
_forecast_b2b_ri_records = df_forecast_b2b_ri.to_dict(orient="records") if not df_forecast_b2b_ri.empty else []

# ── OC B2B2C (flow_oc.py) ──
# Se lee con credenciales/drive_token.<usuario>.json (drive.readonly, el mismo de okr_sync.py): el
# fallback de _get_drive_service (token de clasp, scope drive.file) NO puede leer los canónicos de
# Inputs_Planning_PnL. No crítico: si falla, se reusa el flow_oc de la corrida anterior.
def _drive_reader_service():
    """Servicio de Drive para LEER archivos que no creó esta app (canónicos, planilla de Go-Lives)."""
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request
    from googleapiclient.discovery import build
    tok = Path(os.getenv("DRIVE_READ_TOKEN_FILE") or   # en Ownia lo deja ahí server/reales-job.js
               Path(__file__).resolve().parent.parent / "credenciales" / f"drive_token.{_win_user}.json")
    if tok.exists():
        creds = Credentials.from_authorized_user_file(str(tok))
        if not creds.valid and creds.refresh_token:
            creds.refresh(Request())
        return build("drive", "v3", credentials=creds)
    return _get_drive_service()


def _drive_canon_reader():
    svc = _drive_reader_service()
    return lambda k: json.loads(svc.files().get_media(fileId=CANONICAL_OC_IDS[k]).execute())

def _canon_reader():
    # Desde 2026-11-18 los canónicos contables salen del consolidador (mirror/pnl_conso.py), con el mismo formato que los JSON de Drive.
    # Drive solo con PNL_FUENTE=drive (salida de emergencia explícita); si el consolidador no responde, load_canonical lanza.
    if os.getenv("PNL_FUENTE", "").strip().lower() == "drive":
        return _drive_canon_reader()
    return lambda k: load_canonical(k)


print("\n--- OC B2B2C (canónicos contables) ---")
try:
    _flow_oc = build_flow_oc(_canon_reader())
    print(f"  OK flow_oc: {len(_flow_oc['rows']):,} filas · meses cerrados {_flow_oc['actual_months']}")
except Exception as e:
    print(f"  WARN flow_oc fallo ({e}); se reusa el de la corrida anterior")
    _prev = _download_json_from_drive(JSON_FILE_NAME) or {}
    _flow_oc = _prev.get("flow_oc") or {"cols": [], "rows": [], "actual_months": []}

if df_forecast_b2bc.empty or df_forecast_b2b_gd.empty or df_forecast_b2b_ri.empty:
    print("  AVISO: Forecast vacío en esta corrida — buscando el último bueno en Drive para no pisarlo...")
    _prev_b2bc = _download_json_from_drive(JSON_FILE_NAME)     if df_forecast_b2bc.empty    else None
    _prev_b2b  = _download_json_from_drive(B2B_JSON_FILE_NAME) if (df_forecast_b2b_gd.empty or df_forecast_b2b_ri.empty) else None
    if df_forecast_b2bc.empty and _prev_b2bc and (_prev_b2bc.get("forecast") or {}).get("rows"):
        _forecast_b2bc_compact = _prev_b2bc["forecast"]
        print(f"    -> Forecast B2B2C: reusando {len(_forecast_b2bc_compact['rows']):,} filas de la corrida anterior")
    if df_forecast_b2b_gd.empty and _prev_b2b and _prev_b2b.get("b2b_forecast_gd"):
        _forecast_b2b_gd_records = _prev_b2b["b2b_forecast_gd"]
        print(f"    -> Forecast B2B GD: reusando {len(_forecast_b2b_gd_records):,} filas de la corrida anterior")
    if df_forecast_b2b_ri.empty and _prev_b2b and _prev_b2b.get("b2b_forecast_ri"):
        _forecast_b2b_ri_records = _prev_b2b["b2b_forecast_ri"]
        print(f"    -> Forecast B2B RI: reusando {len(_forecast_b2b_ri_records):,} filas de la corrida anterior")

META = {
    "generated_at":      datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
    "last_actuals_date": str(YESTERDAY),
    "actuals_from":      str(ACTUALS_FROM),
    "ly_from":           str(LY_FROM),
    "ly_to":             str(LY_TO),
    "ly_ext_to":         str(LY_EXT_TO),   # b2b_*_ly_ext: LY B2B hasta acá (solo YoY de Semanas GD/RI)
}

b2c_compact    = to_compact(df_b2c)    if not df_b2c.empty    else {"cols": [], "rows": []}
b2c_ly_compact = to_compact(df_b2c_ly) if not df_b2c_ly.empty else {"cols": [], "rows": []}

b2bc_payload = {
    "meta":       META,
    # actuals / actuals_ly en {cols, rows}: en records el archivo pasó los 50 MB que acepta
    # getBlob() de Apps Script. loadFile_ (Codigo.js) y okr_builder.py los re-expanden a records.
    "actuals":    to_compact(df_act),
    "director_by_partner": b2b2c_director_map,   # filtro de director: {partner strip+lower: director}
    "actuals_ly": to_compact(df_lya),
    "actuals_fy_rest":    df_acta_fy_rest.to_dict(orient="records") if not df_acta_fy_rest.empty else [],
    "actuals_ly_fy_rest": df_lya_fy_rest.to_dict(orient="records") if not df_lya_fy_rest.empty else [],
    "budget":     to_compact(df_bud),
    "runrate":    to_compact(df_b2bc_rr_agg) if not df_b2bc_rr_agg.empty else {"cols": [], "rows": []},
    "forecast":   _forecast_b2bc_compact,
    "lastrunrate": to_compact(df_b2bc_lrr_agg) if not df_b2bc_lrr_agg.empty else {"cols": [], "rows": []},   # raw.b2blrr_gd
    # Resto del FY fuera del año calendario (mensual) -> gráfico de 12 meses de la portada del Flow
    "flow_oc":    _flow_oc,   # OC B2B2C mensual (contable), slide "Monthly Performance — OC" del Flow
    "budget_fy_rest":  to_compact(df_bud_fy_rest) if not df_bud_fy_rest.empty else {"cols": [], "rows": []},
    "runrate_fy_rest": to_compact(df_rr_fy_rest)  if not df_rr_fy_rest.empty  else {"cols": [], "rows": []},
    "lastrunrate_fy_rest": to_compact(df_lrr_fy_rest) if not df_lrr_fy_rest.empty else {"cols": [], "rows": []},
    "okr_budget":  to_compact(df_okr_bud),   # NR por mes x stage, FY completo -> okr_builder.py
    "okr_runrate": to_compact(df_okr_rr),
    "unique_buyers":       to_compact(df_unique_buyers) if not df_unique_buyers.empty else {"cols": [], "rows": []},
    "unique_buyers_daily": to_compact(df_unique_buyers_daily) if not df_unique_buyers_daily.empty else {"cols": [], "rows": []},   # MTD diario (pais, TOTAL) -> Daily
    "unique_buyers_total": unique_buyers_total,
    "unique_buyers_rolling": unique_buyers_rolling,   # {ym, desde, hasta, dias, valor} -> mes en curso del KR (okr_builder.py)
    "okr_globales_hoteles": okr_globales_hoteles,   # {'YYYY-MM': {dir_latam, dir_glob, tot_glob}} -> okr_builder.py
    "okr_globales_gb": okr_globales_gb,             # {'YYYY-MM': {gb_dir_glob, gb_tot_glob}} -> okr_builder.py (vista por GB del KR % directos globales)
    "okr_price_competitiveness": okr_price_competitiveness,   # {'YYYY-WW': {lunes, pct, cerrada}} -> okr_builder.py
    "b2c":        b2c_compact,
    "b2c_ly":     b2c_ly_compact,
}

b2b_payload = {
    "meta":       META,
    "b2b_gd":     to_compact(df_b2b_gd_agg),
    "b2c":        b2c_compact,
    "b2c_ly":     b2c_ly_compact,
    "b2b_gd_ly":  to_compact(df_b2b_gd_ly_ag),
    "b2b_ri":     to_compact(df_b2b_ri_agg),
    "b2b_ri_ly":  to_compact(df_b2b_ri_ly_ag),
    # filtro de director: mismos bloques abiertos por director (solo actuals; el budget B2B no trae agencia)
    "b2b_gd_dir":    to_compact(agg_b2b_dir(df_b2b_gd)),
    "b2b_gd_ly_dir": to_compact(agg_b2b_dir(df_b2b_gd_ly)),
    "b2b_ri_dir":    to_compact(agg_b2b_dir(df_b2b_ri)),
    "b2b_ri_ly_dir": to_compact(agg_b2b_dir(df_b2b_ri_ly)),
    "b2b_gd_ly_ext_dir": to_compact(agg_b2b_dir(df_b2b_gd_ly_ext)) if not df_b2b_gd_ly_ext.empty else {"cols": [], "rows": []},
    "b2b_ri_ly_ext_dir": to_compact(agg_b2b_dir(df_b2b_ri_ly_ext)) if not df_b2b_ri_ly_ext.empty else {"cols": [], "rows": []},
    "b2b_gd_ly_ext": to_compact(agg_b2b(df_b2b_gd_ly_ext)) if not df_b2b_gd_ly_ext.empty else {"cols": [], "rows": []},
    "b2b_ri_ly_ext": to_compact(agg_b2b(df_b2b_ri_ly_ext)) if not df_b2b_ri_ly_ext.empty else {"cols": [], "rows": []},
    "b2b_budget_gd":  df_b2b_bud_gd.to_dict(orient="records")    if not df_b2b_bud_gd.empty    else [],
    "b2b_budget_ri":  df_b2b_bud_ri.to_dict(orient="records")    if not df_b2b_bud_ri.empty    else [],
    "b2b_runrate_gd": df_b2b_rr_gd_agg.to_dict(orient="records") if not df_b2b_rr_gd_agg.empty else [],
    "b2b_runrate_ri": df_b2b_rr_ri_agg.to_dict(orient="records") if not df_b2b_rr_ri_agg.empty else [],
    "b2b_runrate_gd_ext": to_compact(df_b2b_rr_gd_ext) if not df_b2b_rr_gd_ext.empty else {"cols": [], "rows": []},   # RR de enero: solo Semanas GD/RI
    "b2b_runrate_ri_ext": to_compact(df_b2b_rr_ri_ext) if not df_b2b_rr_ri_ext.empty else {"cols": [], "rows": []},
    "b2b_forecast_gd": _forecast_b2b_gd_records,
    "b2b_forecast_ri": _forecast_b2b_ri_records,
    "b2b_lastrunrate_gd": df_b2b_lrr_gd_agg.to_dict(orient="records") if not df_b2b_lrr_gd_agg.empty else [],
    "b2b_lastrunrate_ri": df_b2b_lrr_ri_agg.to_dict(orient="records") if not df_b2b_lrr_ri_agg.empty else [],
}

b2bc_str   = json.dumps(b2bc_payload, ensure_ascii=False, separators=(",", ":"))
b2bc_bytes = b2bc_str.encode("utf-8")
b2b_str    = json.dumps(b2b_payload, ensure_ascii=False, separators=(",", ":"))
b2b_bytes  = b2b_str.encode("utf-8")
print(f"\nB2B2C JSON: {len(b2bc_bytes)//1024:.0f} KB  "
      f"(actuals={len(df_act):,} | ly={len(df_lya):,} | budget={len(df_bud):,})")
print(f"B2B JSON:   {len(b2b_bytes)//1024:.0f} KB  "
      f"(gd={len(df_b2b_gd_agg):,} | gd_ly={len(df_b2b_gd_ly_ag):,} | ri={len(df_b2b_ri_agg):,} | ri_ly={len(df_b2b_ri_ly_ag):,})")

# --- JSON de OKR H2 managerial (track gestional; el contable sale de okr.json / Hub) --------------------
okr_h2_payload = {
    "meta": {**META,
             "descripcion": "KRs H2 managerial (Daily/Tracker): NR total, FVM API, FVM HTML y New Products Growth",
             "new_products": "Flights + Dest. Serv. + product_type Vuelos/Disney/Universal/SeaWorld/Busch Gardens/Excursiones/Espectaculos/Traslados dentro de Packages General",
             "budget_packages_split": {"ventana_actuals_ri": list(PKG_SPLIT_WINDOW), "nivel": "pais", "solo": "budget"}},
    "b2b_ri":        build_okr_h2_actuals(df_b2b_ri),
    "b2b_ri_ly":     build_okr_h2_actuals(df_b2b_ri_ly),
    "b2b_gd":        build_okr_h2_actuals(df_b2b_gd),
    "b2b_gd_ly":     build_okr_h2_actuals(df_b2b_gd_ly),
    "b2b_budget_ri": build_okr_h2_budget(df_b2b_budget_ri),
    "b2b_budget_gd": build_okr_h2_budget(df_b2b_budget_gd),
}
okr_h2_bytes = json.dumps(okr_h2_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

# Control de cuadre: el NR/FVM del JSON de OKR tiene que ser IGUAL al del JSON principal (misma fuente).
def _sum_compact(c, col):
    if not c or not c.get("cols"):
        return 0.0
    i = c["cols"].index(col)
    return float(sum(r[i] or 0 for r in c["rows"]))
_okr_ok = True
for _k, _main in (("b2b_ri", df_b2b_ri_agg), ("b2b_gd", df_b2b_gd_agg), ("b2b_ri_ly", df_b2b_ri_ly_ag), ("b2b_gd_ly", df_b2b_gd_ly_ag)):
    for _col in ("gross_bookings", "net_revenue", "fvm"):
        _a, _b = _sum_compact(okr_h2_payload[_k], _col), float(_main[_col].sum())
        if abs(_a - _b) > 1.0:
            _okr_ok = False
            print(f"  ERROR cuadre OKR H2: {_k}.{_col} okr={_a:,.0f} vs principal={_b:,.0f}")
# El budget del JSON de OKR es el año fiscal completo (abr -> mar): se compara contra el mismo recorte
# sin la apertura de paquetes (el del JSON principal es solo el año calendario).
for _k, _src in (("b2b_budget_ri", df_b2b_budget_ri), ("b2b_budget_gd", df_b2b_budget_gd)):
    _main = agg_b2b_budget(_src, full_fy=True) if not _src.empty else pd.DataFrame()
    for _col in ("gross_bookings", "net_revenue", "fvm"):
        _a = float(sum(r[_col] for r in okr_h2_payload[_k]))
        _b = float(_main[_col].sum()) if not _main.empty else 0.0
        if abs(_a - _b) > max(50.0, abs(_b) * 1e-5):     # el redondeo de la apertura suma centavos por fila
            _okr_ok = False
            print(f"  ERROR cuadre OKR H2: {_k}.{_col} okr={_a:,.0f} vs principal={_b:,.0f}")
print(f"OKR H2 JSON: {len(okr_h2_bytes)//1024:.0f} KB  (ri={len(okr_h2_payload['b2b_ri']['rows']):,} | gd={len(okr_h2_payload['b2b_gd']['rows']):,} | "
      f"bud_ri={len(okr_h2_payload['b2b_budget_ri']):,} | bud_gd={len(okr_h2_payload['b2b_budget_gd']):,})  cuadre={'OK' if _okr_ok else 'FALLA'}")

# ==============================================================================
# 6) SUBIR A GOOGLE DRIVE (usando credenciales OAuth de clasp)
# ==============================================================================

def upload_to_drive(json_bytes: bytes, filename: str, folder_id: str = DRIVE_FOLDER_ID):
    if DRY_RUN_DIR:
        Path(DRY_RUN_DIR).mkdir(parents=True, exist_ok=True)
        (Path(DRY_RUN_DIR) / filename).write_bytes(json_bytes)
        print(f"  DRY RUN: {filename} ({len(json_bytes) / 1e6:.1f} MB) -> {DRY_RUN_DIR}")
        return
    from googleapiclient.http import MediaInMemoryUpload
    import sys as _sys
    from pathlib import Path as _Path
    _sys.path.insert(0, str(_Path(__file__).resolve().parents[1] / "Ownia_B2B_Ecosystem" / "mirror"))
    from ownia_publish import DRIVE_FIELDS, publish_after_drive   # doble escritura Drive + Ownia

    service = _get_drive_service()
    media   = MediaInMemoryUpload(json_bytes, mimetype="application/json", resumable=False)

    results  = _drive_execute(service.files().list(
        q=f"name='{filename}' and '{folder_id}' in parents and mimeType='application/json' and trashed=false",
        fields="files(id,name)"
    ), f"buscar {filename}")
    existing = results.get("files", [])

    if existing:
        res = _drive_execute(service.files().update(fileId=existing[0]["id"], media_body=media, fields=DRIVE_FIELDS), f"subir {filename}")
        print(f"  OK Drive: archivo actualizado ({filename})")
    else:
        res = _drive_execute(service.files().create(
            body={"name": filename, "parents": [folder_id]},
            media_body=media, fields=DRIVE_FIELDS
        ), f"crear {filename}")
        print(f"  OK Drive: archivo creado ({filename})")
    publish_after_drive(res, json_bytes)


def upload_xlsx_to_drive(xlsx_bytes: bytes, filename: str, folder_id: str = DRIVE_FOLDER_ID):
    """Sube un .xlsx a la carpeta del Daily PISANDO el mismo archivo (por nombre); si no existe lo crea. Solo Drive: no se espeja a Ownia."""
    if DRY_RUN_DIR:
        Path(DRY_RUN_DIR).mkdir(parents=True, exist_ok=True)
        (Path(DRY_RUN_DIR) / filename).write_bytes(xlsx_bytes)
        print(f"  DRY RUN: {filename} ({len(xlsx_bytes) / 1e3:.0f} KB) -> {DRY_RUN_DIR}")
        return
    from googleapiclient.http import MediaInMemoryUpload
    service = _get_drive_service()
    media = MediaInMemoryUpload(xlsx_bytes, mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", resumable=False)
    existing = _drive_execute(service.files().list(
        q=f"name='{filename}' and '{folder_id}' in parents and trashed=false", fields="files(id,name)"
    ), f"buscar {filename}").get("files", [])
    if existing:
        _drive_execute(service.files().update(fileId=existing[0]["id"], media_body=media, fields="id"), f"subir {filename}")
        print(f"  OK Drive: archivo actualizado ({filename})")
    else:
        _drive_execute(service.files().create(body={"name": filename, "parents": [folder_id]}, media_body=media, fields="id"), f"crear {filename}")
        print(f"  OK Drive: archivo creado ({filename})")


# ==============================================================================
# 6) SUBIR A GOOGLE DRIVE
# ==============================================================================

print("\n--- Subiendo a Google Drive ---")
# Opt-in (2026-11-13): SYNC_SIN_B2C=1 publica aunque fallen solo B2C / B2C LY (bloque de referencia).
# Ojo: esos bloques salen vacíos en el JSON, o sea que la referencia B2C queda en blanco en el Daily
# hasta la próxima corrida completa. Cualquier otro bloque fallido sigue cortando.
if os.environ.get("SYNC_SIN_B2C") == "1" and _FAILED_BLOCKS and set(_FAILED_BLOCKS) <= {"B2C", "B2C LY"}:
    print("\nAVISO: SYNC_SIN_B2C=1 — se publica SIN " + ", ".join(_FAILED_BLOCKS) + " (referencia B2C vacía).")
    _FAILED_BLOCKS.clear()
if _FAILED_BLOCKS:
    print("\nERROR: fallaron " + ", ".join(_FAILED_BLOCKS) + " — no se sube nada a Drive; "
          "quedan los JSON de la corrida anterior. Reintentar (¿VPN?).")
    sys.exit(1)

upload_to_drive(b2bc_bytes, JSON_FILE_NAME)
upload_to_drive(b2b_bytes,  B2B_JSON_FILE_NAME)
if _okr_ok:
    try:   # no corta la sync (2026-11-13): con el token de clasp no se puede pisar un archivo creado por otra persona (403 appNotAuthorizedToFile)
        upload_to_drive(okr_h2_bytes, OKR_H2_JSON_FILE_NAME)
    except Exception as e:
        print(f"  WARN no se pudo subir {OKR_H2_JSON_FILE_NAME} — queda el de la corrida anterior: {e}")
else:
    print(f"  AVISO: NO se sube {OKR_H2_JSON_FILE_NAME} (no cuadra con el JSON principal) — queda el de la corrida anterior.")
if fvm_neg_bytes is not None:
    try:   # mismo criterio que OKR H2
        upload_to_drive(fvm_neg_bytes, FVM_NEG_JSON_FILE_NAME)
    except Exception as e:
        print(f"  WARN no se pudo subir {FVM_NEG_JSON_FILE_NAME} — queda el de la corrida anterior: {e}")
if recurrencia_payload is not None and DRY_RUN_DIR:
    upload_to_drive(json.dumps(recurrencia_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), RECUR_FILE_NAME)
elif recurrencia_payload is not None:
    try:   # no corta la sync: p.ej. con el token de clasp no se puede pisar un archivo creado por otra persona
        _con_reintento_drive(lambda: upload_recurrencia(recurrencia_payload, _get_drive_service()), f"subir {RECUR_FILE_NAME}")
    except Exception as e:
        print(f"  WARN no se pudo subir {RECUR_FILE_NAME}: {e}")
if recurrencia_ag_payload is not None and DRY_RUN_DIR:
    upload_to_drive(json.dumps(recurrencia_ag_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), AGENCIAS_FILE_NAME)
elif recurrencia_ag_payload is not None:
    try:
        _con_reintento_drive(lambda: upload_recurrencia(recurrencia_ag_payload, _get_drive_service(), file_name=AGENCIAS_FILE_NAME),
                             f"subir {AGENCIAS_FILE_NAME}")
    except Exception as e:
        print(f"  WARN no se pudo subir {AGENCIAS_FILE_NAME}: {e}")
if semanal_payload is not None and DRY_RUN_DIR:
    upload_to_drive(json.dumps(semanal_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), SEMANAL_FILE_NAME)
elif semanal_payload is not None:
    try:
        _con_reintento_drive(lambda: upload_recurrencia(semanal_payload, _get_drive_service(), file_name=SEMANAL_FILE_NAME),
                             f"subir {SEMANAL_FILE_NAME}")
    except Exception as e:
        print(f"  WARN no se pudo subir {SEMANAL_FILE_NAME}: {e}")
if overs_payload is not None and DRY_RUN_DIR:
    upload_to_drive(json.dumps(overs_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), OVERS_FILE_NAME)
elif overs_payload is not None:
    try:   # no corta la sync (mismo criterio que la recurrencia)
        _con_reintento_drive(lambda: upload_overs(overs_payload, _get_drive_service()), f"subir {OVERS_FILE_NAME}")
    except Exception as e:
        print(f"  WARN no se pudo subir {OVERS_FILE_NAME}: {e}")
        try:   # que el tablero avise igual (si Drive tampoco deja anotar, el aviso de "desactualizado" lo cubre)
            mark_overs_error("no se pudo subir el archivo: " + str(e), _get_drive_service())
        except Exception:
            pass
elif overs_error and not DRY_RUN_DIR:
    try:
        mark_overs_error(overs_error, _get_drive_service())
    except Exception as e:
        print(f"  WARN no se pudo anotar el error de {OVERS_FILE_NAME}: {e}")
if fx_impl_payload is not None and DRY_RUN_DIR:
    upload_to_drive(json.dumps(fx_impl_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), FX_IMPL_FILE_NAME)
elif fx_impl_payload is not None:
    try:
        _con_reintento_drive(lambda: upload_fx_impl(fx_impl_payload, _get_drive_service()), f"subir {FX_IMPL_FILE_NAME}")
    except Exception as e:
        print(f"  WARN no se pudo subir {FX_IMPL_FILE_NAME}: {e}")

# Partners API (KR Global B2B API "Accelerate Hunting Partners API"): congela el mes anterior el primer dia habil del mes y recalcula
# el rolling de 30 dias (ver partners_api_sync.py). No corta la sync: si falla queda el partners_api_snapshots.json anterior.
print("\n--- Partners API (KR Global B2B API, congelado mensual) ---")
try:
    import partners_api_sync as _pas
    _pas_prev = _download_json_from_drive(_pas.SNAPSHOT_FILE_NAME, strict=True) or {}
    _pas_payload = _pas.build_payload(fetch, _pas_prev)
    if _pas_payload is not None:
        # Go-lives del KR Grow +44% API Global Clients Portfolio (golive_sync.py, Sheet del CRM B2B API): agencias en go-live que todavia
        # no compraron, se muestran en la card sumadas al real. Si la planilla no se puede leer, queda el "golive" de la corrida anterior.
        # Se lee con _drive_reader_service (drive.readonly): en Ownia el token de clasp (drive.file) da 404 con archivos que no creó la app.
        # La planilla tiene que estar compartida con la cuenta de DRIVE_READ_REFRESH_TOKEN (hoy Tiago).
        try:
            import golive_sync as _gl
            _gl_xlsx = _drive_execute(
                _drive_reader_service().files().export(fileId=_gl.GOLIVE_SHEET_ID, mimeType=_gl.XLSX_MIME), "exportar planilla Go-Lives")
            _pas_payload["golive"] = _gl.parse_workbook(_gl_xlsx)
            _gl_cur = [d for d in _pas_payload["golive"]["meses"].values() if d.get("mes_en_curso")]
            print(f"  OK Go-lives: {_gl_cur[0]['go_lives'] if _gl_cur else '—'} en el mes en curso (planilla {_pas_payload['golive'].get('actualizado')})")
        except (Exception, SystemExit) as e:
            if _pas_prev.get("golive"):
                _pas_payload["golive"] = _pas_prev["golive"]
                _gl_queda = "queda el de la corrida anterior"
            else:
                _pas_payload.pop("golive", None)
                _gl_queda = "no hay uno anterior: la card muestra solo el real"
            print(f"  WARN Go-lives fallo ({e}) — {_gl_queda}")
        upload_to_drive(json.dumps(_pas_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), _pas.SNAPSHOT_FILE_NAME)
        # Excel "clientes del KR" (el que baja "Ver clientes del KR" del Tracker): un único archivo en Drive, se pisa en cada corrida.
        try:
            _pas_xlsx = _pas.build_clientes_xlsx(_pas_payload)
            if _pas_xlsx:
                upload_xlsx_to_drive(_pas_xlsx, _pas.CLIENTES_XLSX_NAME)
            else:
                print(f"  WARN sin detalle por cliente en el rolling: queda el {_pas.CLIENTES_XLSX_NAME} anterior en Drive")
        except (Exception, SystemExit) as e:
            print(f"  WARN Excel clientes del KR fallo ({e}) — queda el {_pas.CLIENTES_XLSX_NAME} anterior en Drive")
except (Exception, SystemExit) as e:
    print(f"  WARN Partners API fallo ({e}) — queda el partners_api_snapshots.json anterior en Drive")

# Altas directas (KR "New Direct Properties" del set nuevo del KR Global B2B API): reporte semanal de altas de Sourcing, cadenas
# NO Latam; mes cerrado = ultima semana completa, mes en curso = ultima semana (ver altas_directas_sync.py). No corta la sync.
print("\n--- Altas directas (KR New Direct Properties) ---")
try:
    import altas_directas_sync as _alt
    _alt_payload = _alt.build_payload(fetch)
    if _alt_payload is not None:
        upload_to_drive(json.dumps(_alt_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), _alt.FILE_NAME)
except (Exception, SystemExit) as e:
    print(f"  WARN Altas directas fallo ({e}) — queda el altas_directas_okr.json anterior en Drive")

# Price Competitiveness mensual (KR "Price Competitiveness Destino Globales" del set nuevo del KR Global B2B API): pregunta Metabase
# 180311 sobre la card 178823; mes terminado = cierre, mes en curso = RR (ver price_comp_mensual_sync.py). No corta la sync.
print("\n--- Price Competitiveness mensual (KR nuevo, Metabase 180311) ---")
try:
    import price_comp_mensual_sync as _pcm
    _pcm_payload = _pcm.build_payload(fetch)
    if _pcm_payload is not None:
        upload_to_drive(json.dumps(_pcm_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), _pcm.FILE_NAME)
except (Exception, SystemExit) as e:
    print(f"  WARN Price Comp mensual fallo ({e}) — queda el price_comp_globales_okr.json anterior en Drive")

# Sales Density (KR "Sales Density on Top 100 Hotels" del set nuevo del KR Global B2B API): raw.b2b_kpi_sales_density mensual;
# mes terminado = cierre, mes en curso = MTD proyectado al mes (ver sales_density_sync.py). No corta la sync.
print("\n--- Sales Density (KR nuevo, top 100 hoteles x top 50 clientes) ---")
try:
    import sales_density_sync as _sd
    _sd_payload = _sd.build_payload(fetch)
    if _sd_payload is not None:
        upload_to_drive(json.dumps(_sd_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), _sd.FILE_NAME)
except (Exception, SystemExit) as e:
    print(f"  WARN Sales Density fallo ({e}) — queda el sales_density_okr.json anterior en Drive")

# Pipeline B2B2C (Pipeline Hunting): deals del pipeline de HubSpot para la slide del Flow y la pagina /pipeline-hunting de Ownia
# (ver pipeline_b2b2c_sync.py). No corta la sync: si falla queda el pipeline_b2b2c.json anterior.
print("\n--- Pipeline B2B2C (Pipeline Hunting) ---")
try:
    import pipeline_b2b2c_sync as _pl
    _pl_payload = _pl.build_payload(fetch)
    if _pl_payload is not None:
        upload_to_drive(json.dumps(_pl_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), _pl.FILE_NAME)
except (Exception, SystemExit) as e:
    print(f"  WARN Pipeline B2B2C fallo ({e}) — queda el pipeline_b2b2c.json anterior en Drive")

# B2B2C Tracker: funnel de tráfico semanal de las WLs para la página /b2b2c-tracker de Ownia (ver b2b2c_tracker_sync.py; los
# resultados los toma el servidor de este mismo daily_b2b2c_data.json). No corta la sync: si falla queda el b2b2c_tracker.json anterior.
print("\n--- B2B2C Tracker (tráfico semanal) ---")
try:
    import b2b2c_tracker_sync as _trk
    _trk_payload = _trk.build_payload(fetch)
    if _trk_payload is not None:
        upload_to_drive(json.dumps(_trk_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), _trk.FILE_NAME)
except (Exception, SystemExit) as e:
    print(f"  WARN B2B2C Tracker fallo ({e}) — queda el b2b2c_tracker.json anterior en Drive")

# Embudo B2B: lo vendido -> cancelado / pendiente -> reconocido (RI), cosecha venta -> reconocimiento y HTML por medio de pago,
# para la página /embudo-b2b de Ownia (ver embudo_b2b_sync.py). No corta la sync: si falla queda el embudo_b2b.json anterior.
print("\n--- Embudo B2B ---")
try:
    import embudo_b2b_sync as _emb
    _emb_payload = _emb.build_payload(fetch, _B2B_PAIS_CASE, YESTERDAY)
    if _emb_payload is not None:
        upload_to_drive(json.dumps(_emb_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), _emb.FILE_NAME)
except (Exception, SystemExit) as e:
    print(f"  WARN Embudo B2B fallo ({e}) — queda el embudo_b2b.json anterior en Drive")

# HTML WORLD: agencias (activas, Pareto, Top, KAMs, comisión), Top productos, cuotas y medios de pago del canal HTML para el tablero
# /html-world de Ownia (ver html_world_sync.py). No corta la sync: si falla queda el html_world.json anterior (~80 s de corrida).
print("\n--- HTML WORLD ---")
try:
    import html_world_sync as _hw
    # `ds` = las definiciones de este módulo (_B2B_CTEs_RI, _B2B_PAIS_CASE, _B2B_COMPONENTS_RI, _B2B_JOINS_RI, _b2b_where_ri, _B2B_OUTER_SELECT_NR)
    _hw_payload = _hw.build_payload(fetch, globals(), YESTERDAY)
    if _hw_payload is not None:
        _hw.validar(_hw_payload)   # AssertionError → cae al WARN y no pisa el html_world.json anterior
        upload_to_drive(json.dumps(_hw_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), _hw.FILE_NAME)
except (Exception, SystemExit) as e:
    print(f"  WARN HTML WORLD fallo ({e}) — queda el html_world.json anterior en Drive")

# HTML WORLD > Venta: los mismos JSON de la pestaña Venta del tablero de API (daily, venta_mtd, venta_mensual, daily_agencia, ajustes) del canal HTML,
# en un solo archivo (html_venta.json). Opcional y aparte: si falla (o no cuadra) queda el html_venta.json anterior y el resto de la sync sigue.
print("\n--- HTML WORLD: Venta ---")
try:
    import html_world_sync as _hwv
    _hv_payload, _hv_lineas = _hwv.armar_venta(fetch, globals(), YESTERDAY)
    _hwv.validar_venta(_hv_payload)
    print("\n".join(_hv_lineas))
    upload_to_drive(json.dumps(_hv_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), _hwv.VENTA_FILE_NAME)
    _hv_daily = _hv_payload["daily"]   # lo único que usa Producto (control de totales); el resto se libera (memoria del contenedor de Ownia)
    del _hv_payload
except (Exception, SystemExit) as e:
    print(f"  WARN HTML WORLD Venta fallo ({e}) — queda el html_venta.json anterior en Drive")

# HTML WORLD > Producto: los rankings de la pestaña Producto del tablero de API (producto.json, producto_meses.json, producto_mes_1..4.json) del canal HTML,
# en un solo archivo (html_producto.json). Opcional y aparte (~25-30 min): si falla, no cuadra contra el daily.json de la venta (o la venta falló y no
# hay con qué controlar) queda el html_producto.json anterior y el resto de la sync sigue. HTML_PRODUCTO_MESES=0 lo saltea.
print("\n--- HTML WORLD: Producto ---")
try:
    import html_world_sync as _hwp
    if _hwp.MESES_PRODUCTO <= 0:
        print("  HTML_PRODUCTO_MESES=0: Producto salteado")
    else:
        _hp_payload, _hp_lineas = _hwp.armar_producto(fetch, globals(), YESTERDAY, daily=globals().get("_hv_daily"), exigir_control=True)
        _hwp.validar_producto(_hp_payload)
        print("\n".join(_hp_lineas))
        upload_to_drive(json.dumps(_hp_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), _hwp.PRODUCTO_FILE_NAME)
        del _hp_payload
except (Exception, SystemExit) as e:
    print(f"  WARN HTML WORLD Producto fallo ({e}) — queda el html_producto.json anterior en Drive")

# okr.json (OKR del Hub + KR Global B2B API del Daily/Tracker) toma de daily_b2b2c_data.json los
# actuals que salen del Datalake (hoteles directos, Unique Buyers, Hunting/Existing): se regenera acá
# para que se actualicen todos los días sin esperar a /actualizar. Si falla, avisa y no corta la sync.
try:
    if DRY_RUN_DIR:
        raise RuntimeError("DRY RUN: no se regenera okr.json")
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "Inputs_Planning_PnL"))
    import okr_builder
    okr_builder.refresh_after_upload()
except (Exception, SystemExit) as e:   # build() hace sys.exit si el gestional no trae last_actual_ym
    print(f"  WARN no se pudo regenerar okr.json ({e}) — correr  python Inputs_Planning_PnL/okr_builder.py")

# Tablero de KRs de la Tribu Producto B2B2C (okr_tribu_producto.json): lo genera okr_sync.py, que antes corría solo por
# Task Scheduler y se quedaba viejo. Va en un proceso aparte (--solo-ownia: Drive + Ownia, sin clasp) y su salida se
# indenta para que su "OK Completado" no cierre la barra de avance. Si falla, avisa y no corta la sync.
print("\n--- OKR Producto B2B2C ---")
try:
    if DRY_RUN_DIR:
        raise RuntimeError("DRY RUN: no se regenera okr_tribu_producto.json")
    import subprocess
    _okr_py = Path(__file__).resolve().parent.parent / "OKR_Producto_B2B2C" / "okr_sync.py"
    _p = subprocess.Popen([sys.executable, str(_okr_py), "--solo-ownia"], cwd=str(_okr_py.parent),
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    for _l in _p.stdout:
        print("    " + _l.rstrip())
    if _p.wait() != 0:
        raise RuntimeError(f"okr_sync.py terminó con código {_p.returncode}")
except (Exception, SystemExit) as e:
    print(f"  WARN no se pudo regenerar okr_tribu_producto.json ({e}) — correr  python OKR_Producto_B2B2C/okr_sync.py --solo-ownia")

# El email diario lo envía automáticamente el trigger de GAS (scheduledEmailSend).
# Para configurar el trigger por primera vez: abrir el editor de GAS y correr setupEmailTrigger().

if sys.platform != "win32":   # en Ownia: cuánta memoria pidió la corrida (corre en el mismo contenedor que la app)
    import resource
    print(f"\n  Memoria máxima del proceso: {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024:,.0f} MB")

print(f"\nOK Completado: {TODAY.strftime('%d-%m-%Y %H:%M')}")

