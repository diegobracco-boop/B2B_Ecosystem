# -*- coding: utf-8 -*-
import sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
"""
actuals_gestional_upload.py
============================
Queries Treasure Data for full P&L metrics (B2B2C, B2B GD, B2B RI) and
uploads _actuals_gestional.json to Google Drive.

Scenario model (per LOB group) — mirrors P&L Accounting (baseline + goal):
  ac      actuals (real, closed FY27 months only)
  ac_ri   actuals on RI basis            (B2B-MAY: check-in para API; B2B-MIN: recognition_date)
  ly      last year (real prior period, ym shifted +1y; B2B on GD basis)
  ly_ri   last year on RI basis           (B2B-MAY y B2B-MIN; misma query RI que ac_ri, 2026-11-30)
  bgt     budget GD  (full FY27, datalake raw.b2b_budget_gd)
  bgt_ri  budget RI  (full FY27, datalake raw.b2b_budget_ri; B2B-MAY y B2B-MIN)
  rr      run rate   (near-term, raw.b2brr_gd; Aug-Oct)  — raw rows for stitch
  rr_ri   run rate RI (raw.b2brr_ri; B2B-MAY y B2B-MIN)
  fc      forecast GOAL = actuals ≤ Jun + forecast projection Jul-Mar
  fc_ri   forecast goal on RI basis (B2B-MAY del modelo "P&L RI"; B2B-MIN reusa la proyección GD)
  bl      baseline   = ac (closed) then rr → fc → bgt per future month
  bl_ri   baseline on RI basis            (B2B-MAY y B2B-MIN)

The dashboard "goal" selector maps to: budget→bgt, forecast→fc, lastyear→ly.
Forecast comes from the XLSX models in FC_XLSX_DIR (API→MAY, HTML→MIN, WLs→B2B2C),
NOT from datalake raw.b2bfc1_* (that table is outdated / projects too low).
ym from `mes_proyectado` (GD) or `mes ri` (RI); Apr-Dec→2026, Jan-Mar→2027.

Drive folder : 1wzudbo7cN9Ibiv_2OA-V0_B_un4JcJp6
Run manually : python actuals_gestional_upload.py [--mtd]

--mtd (2026-10-30): suma el mes en curso como real MTD (del 1 a ayer) para ver cómo vienen los reales. Su LY
es el mismo período del año anterior (no el mes completo). El Budget / RR / Forecast del mes quedan del mes
completo. `actual_months` incluye el mes (la landing lo muestra como real), pero `last_actual_ym` sigue siendo
el último mes CERRADO: okr_builder.py lo usa como corte de actuals y no tiene que ver un mes parcial.
La salida lleva "mtd": {ym, desde, hasta, dias, dias_mes}. La próxima corrida sin --mtd lo saca.
"""

import os, json, time, warnings
from datetime import date, timedelta, datetime

import pandas as pd
from pathlib import Path
from dotenv import load_dotenv

warnings.filterwarnings("ignore")

# ==============================================================================
# 1) CONFIG
# ==============================================================================

# Credenciales del Datalake por usuario (mismo esquema que Daily_Dashboard/daily_sync.py):
# <repo>/credenciales/.env.<usuario de Windows>. Restaurado 2026-09-25: el commit 96e6644
# había pisado este archivo con una versión vieja y rutas fijas a otra máquina.
_WIN_USER       = os.environ.get("USERNAME", "").lower()
RUTA_ENV        = str(Path(__file__).resolve().parent.parent / "credenciales" / f".env.{_WIN_USER}")
DSN_NAME        = "DataLake Treasure ODBC"
DRIVE_FOLDER_ID = "1wzudbo7cN9Ibiv_2OA-V0_B_un4JcJp6"
JSON_FILE_NAME  = "_actuals_gestional.json"
WEEKLY_JSON_FILE_NAME = "_actuals_gestional_weekly.json"   # apertura semanal (botón Semana de la landing)
DAILY_JSON_FILE_NAME  = "_actuals_gestional_daily.json"    # apertura diaria (botón Día, 2026-11-23): mes anterior + mes en curso
# Prueba sin publicar: MANAGERIAL_DRY_RUN_DIR=<carpeta> deja ahí los dos JSON y no toca Drive ni Ownia.
DRY_RUN_DIR     = os.getenv("MANAGERIAL_DRY_RUN_DIR", "")
DRIVE_SCOPES    = ["https://www.googleapis.com/auth/drive"]

# Forecast comes from the XLSX models (datalake raw.b2bfc1_* is not kept up to
# date). Update this folder when a newer forecast round is published.
# La raíz de OneDrive cambia según la máquina ("OneDrive - despegar365" o "despegar365").
# Año fiscal: sale de Inputs_Planning_PnL/config.py (CURRENT_FY). Para pasar a otro FY se cambia
# solo ahí — acá no hay meses escritos a mano (auditoría ola 4, 2026-09-25).
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "Inputs_Planning_PnL"))
import config as _planning_cfg
# Definición única de hunting (New/Existing por partner B2B2C), compartida con Daily_Dashboard/daily_sync.py
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "Daily_Dashboard"))
import hunting_rules
from budget_ajustes import aplicar_ajuste_fvm_naranja
# Costos de B2B API con el criterio de Revenue (conectores + comisiones de terceros), igual que el Daily
from b2b_api_costs import CONECTORES_CTE_BODY, third_party_api_sql, efecto_financiero_sql, cancelaciones_sql
# País correcto de partners B2B2C mal cargados en las proyecciones (CUTC), compartido con el Daily
from pais_rules import apply_pais_overrides
# lob_canal de B2B cargado como 'API'/'HTML' en vez de B2B-MAY/MIN (pasó el 2026-11-02 en raw.b2brr_*)
from b2b_lob_rules import B2B_LOB_IN, B2B2C_LOB_IN, normalize_b2b_lob
from rg_rows import append_rg_rows   # país RG: COI + efecto financiero de Brasil con signo contrario
_FY = _planning_cfg.CURRENT_FY                                  # 2027 = FY27 (abr-2026 → mar-2027)
FY_MONTHS = [d[:7] for d in _planning_cfg.FISCAL_DATES]         # 'YYYY-MM', abr → mar

# Carpeta de la ronda de Forecast: FY y versión salen de config.py (GESTION_FOLDER / FORECAST_VERSION).
# Dos estructuras de OneDrive, igual que pnl_common.get_base_dir(): la nueva
# (Control de Gestión - Documentos\Planeamiento\2026-27) y el acceso directo viejo (Control de Gestión - 2026-27).
_FY_TAG = _planning_cfg.GESTION_FOLDER.replace("Control de Gestión - ", "")   # "2026-27"
_FC_REL = rf"B2B & WLs\Forecast\{_planning_cfg.FORECAST_VERSION}"
_FC_SUBPATHS = [rf"Control de Gestión - Documentos\Planeamiento\{_FY_TAG}\{_FC_REL}",
                rf"{_planning_cfg.GESTION_FOLDER}\{_FC_REL}"]
_ONEDRIVE_ROOTS = [Path.home() / "OneDrive - despegar365", Path.home() / "despegar365"]
FC_XLSX_DIR = next((str(r / sp) for sp in _FC_SUBPATHS for r in _ONEDRIVE_ROOTS if (r / sp).is_dir()),
                   str(_ONEDRIVE_ROOTS[0] / _FC_SUBPATHS[-1]))

TODAY        = date.today()
YESTERDAY    = TODAY - timedelta(days=1)   # las queries de reales llegan hasta acá (ver MAIN, grano diario)
CURRENT_YM   = TODAY.strftime('%Y-%m')
ACTUALS_FROM = date(_FY - 1, 4, 1)   # inicio del FY (abril)
_first_of_current = date(TODAY.year, TODAY.month, 1)
ACTUALS_TO   = _first_of_current - timedelta(days=1)  # last day of last closed month

# LY = FULL prior fiscal year (FY26: Apr-2025 … Mar-2026), all real/closed.
# The whole prior FY is in the past, so Last Year carries all 12 months (not
# just the mirror of currently-closed months) to compare against the full FY27.
LY_FROM = date(ACTUALS_FROM.year - 1, ACTUALS_FROM.month, ACTUALS_FROM.day)  # 2025-04-01
LY_TO   = ACTUALS_FROM - timedelta(days=1)                                    # 2026-03-31

# Meses PREVIOS al FY que la landing muestra sueltos antes de Abr (2026-10-19): Ene–Mar del año en
# que arranca el FY (= Q4 del FY anterior). Solo Actuals + su LY (Ene–Mar del año anterior); no hay
# Budget/RR/Forecast. NO entran en `ac` (Forecast goal, Managerial vs Accounting, Revenue GD y los
# OKR leen `ac` como el FY en curso): se agregan a bl/bl_ri, ly y a las secciones *_gw / *_tp.
PRE_MONTHS    = [f"{ACTUALS_FROM.year}-{m:02d}" for m in (1, 2, 3)]          # 2026-01..03
PRE_SET       = set(PRE_MONTHS)
PRE_LY_SET    = {f"{int(ym[:4]) - 1}-{ym[5:]}" for ym in PRE_MONTHS}        # 2025-01..03
PRE_FROM      = date(ACTUALS_FROM.year, 1, 1)                               # 2026-01-01
LY_FETCH_FROM = date(LY_FROM.year, 1, 1)   # las queries LY arrancan en ene → traen el LY de PRE_MONTHS

FY_SET   = set(FY_MONTHS)
CLOSED_SET    = {ym for ym in FY_SET if ym < CURRENT_YM}
# Full prior FY (FY26) months, shifted back 1 year from FY27.
LY_FULL_SET   = {f"{int(ym[:4])-1}-{ym[5:]}" for ym in FY_SET}
LAST_ACTUAL_YM = max(CLOSED_SET) if CLOSED_SET else "0000-00"  # e.g. '2026-07'
LAST_CLOSED_YM = LAST_ACTUAL_YM          # último mes cerrado (va en la salida como last_actual_ym, ver --mtd)
MTD = None
if "--mtd" in sys.argv and CURRENT_YM in FY_SET and TODAY.day > 1:
    ACTUALS_TO = TODAY - timedelta(days=1)
    CLOSED_SET = CLOSED_SET | {CURRENT_YM}
    LAST_ACTUAL_YM = CURRENT_YM
    _dm = (date(TODAY.year + (TODAY.month == 12), TODAY.month % 12 + 1, 1) - timedelta(days=1)).day
    MTD = {"ym": CURRENT_YM, "desde": str(_first_of_current), "hasta": str(ACTUALS_TO), "dias": ACTUALS_TO.day, "dias_mes": _dm}
    print(f"[MTD] {CURRENT_YM} real del {_first_of_current} al {ACTUALS_TO} ({ACTUALS_TO.day} de {_dm} días); LY del mismo período")

METRIC_COLS = [
    "orders","gross_bookings","up_front_incentives","fees","commercial_discounts",
    "income_from_outsourced_services","cancellations","cost_of_installments",
    "credit_card_processing","white_labels_api","other_incentives","revenue_tax",
    "back_end_incentives","breakage_revenue","media_revenue","errors",
    "other_transactional_taxes","customer_claims","customer_service",
    "affiliates","intercompany_usd","operations","vendor_commissions",
    "frauds","efecto_financiero","dif_fx","currency_hedge","net_revenue","npv",
]
N_MET = len(METRIC_COLS)  # 29

print(f"[{TODAY}]  Actuals: {ACTUALS_FROM} → {ACTUALS_TO}  |  LY: {LY_FROM} → {LY_TO}")
print(f"Closed FY{str(_FY)[-2:]} months: {sorted(CLOSED_SET)}")

# ==============================================================================
# 2) CONEXIÓN
# ==============================================================================

load_dotenv(RUTA_ENV)
DB_USER     = os.getenv("USER")
DB_PASSWORD = os.getenv("PASSWORD")


# Sin ODBC (servidor de Ownia, botón "Actualizar managerial" de la portada): con DATALAKE_HOST se va directo a
# Trino por HTTPS, igual que Daily_Dashboard/daily_sync.py. En una PC con el DSN no hace falta.
DATALAKE_HOST    = os.getenv("DATALAKE_HOST", "")
QUEUE_FULL_WAITS = 12   # esperas por cola llena del usuario en Trino (15 s, 30 s, 45 s y después 60 s)


def conectar():
    if DATALAKE_HOST:
        from trino.dbapi import connect
        from trino.auth import BasicAuthentication
        return connect(host=DATALAKE_HOST, port=443, http_scheme="https", user=DB_USER,
                       auth=BasicAuthentication(DB_USER, DB_PASSWORD), catalog="data")
    import pyodbc
    return pyodbc.connect(
        f"DSN={DSN_NAME};UID={DB_USER};PWD={DB_PASSWORD};",
        autocommit=True,
    )


def fetch(query: str, label: str, retries: int = 3) -> pd.DataFrame:
    """Reintenta con conexión nueva ante cortes de red/VPN, y con la cola de Trino llena (QUERY_QUEUE_FULL)
    espera sin gastar intentos: mismo criterio que fetch() de Daily_Dashboard/daily_sync.py."""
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
            break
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
    df = normalize_b2b_lob(df, query, label)   # API/HTML -> B2B-MAY/MIN (Daily_Dashboard/b2b_lob_rules.py)
    print(f"  OK {label}: {len(df):,} filas en {time.monotonic() - t0:.0f}s")
    # Mismo guardrail que ya usa revenue_gd_builder.py (script hermano de este
    # módulo): sin esto, una query que vuelve vacía a mitad de corrida (VPN
    # caída, tabla renombrada) no rompía nada — el pipeline seguía y subía el
    # JSON con esa sección en 0, pisando el archivo bueno de producción. Cortar
    # acá, antes de armar nada, es más seguro que validar recién al final.
    if df.empty:
        sys.exit(f"'{label}' devolvió 0 filas — VPN caída o cambio de esquema. NO se sube nada.")
    return df


# ==============================================================================
# 3) QUERIES
# ==============================================================================

# Canal de venta de B2B2C (2026-11-17, Diego): Online / Call Center / Islas / Tiendas, el mismo corte que el lob_canal del
# Budget, Run Rate y Forecast. La regla vive en Daily_Dashboard/canal_rules.py (compartida con el filtro Canal del Daily).
# La columna `canal` va AL FINAL de las filas B2B2C (ver _build_b2b2c_rows): los índices de siempre no se mueven.
from canal_rules import CANAL_ONLINE, CANAL_CALL, CANAL_ISLAS, CANAL_B2B2C_SQL, CANAL_DE_LOB
from canal_rules import canal_de_lob as _canal_de_lob


def build_b2b2c_query(date_from: date, date_to: date, by_tipo: bool = False) -> str:
    """by_tipo: agrega `tipo_producto` (product_type crudo de bi_transactional_fact_products: Vuelos,
    Hoteles, Disney, Universal, Excursiones...) al grano. Es una query APARTE (secciones ac_tp/ly_tp)
    y no una columna más de la normal: un paquete tiene componentes de varios tipos y el
    count(distinct transaction_code) de `orders` se duplicaría al sumar las aperturas."""
    tipo_sel = "COALESCE(p.product_type, '(Sin dato)') AS tipo_producto," if by_tipo else ""
    group_by = "1,2,3,4,5,6,7,8,9,10" if by_tipo else "1,2,3,4,5,6,7,8,9"   # + canal (2026-11-17)
    tipo_out = "tipo_producto," if by_tipo else ""
    return f"""
-- Canje (pago con millas/puntos, 2026-10-20): por transacción, la porción del GB pagada con millas
-- (`share`, 0..1). USD canjeados = consumption.amount (moneda local de la transacción, estado OK)
-- × conversion_rate de la transacción, con tope en el GB (≈2% canjea algo más que el GB sin impuestos).
WITH millas_tx AS (
  SELECT cj.tc,
         GREATEST(0.0, LEAST(1.0, COALESCE(
           cj.miles_usd / NULLIF(SUM(m.gb_without_distorted_taxes_usd), 0), 1.0))) AS share
  FROM (
    SELECT CAST(sr.reservation_id AS varchar) AS tc,
           SUM(CAST(c.amount AS DOUBLE) * CAST(t2.conversion_rate AS DOUBLE)) AS miles_usd
    FROM data.raw.specialclients_services_redemption sr
    JOIN data.raw.specialclients_services_consumption c
      ON c.redemption_id = sr.trip_id AND c.current_operation_status = 'OK'
    JOIN data.analytics.bi_transactional_fact_transactions t2
      ON CAST(t2.transaction_code AS varchar) = CAST(sr.reservation_id AS varchar)
     AND t2.reservation_year_month >= CAST('2023-01-01' AS date)
     AND t2.line_of_business = 'B2B2C'
     AND t2.confirmation_date >= date('{date_from}')
     AND t2.confirmation_date <= date('{date_to}')
    WHERE sr.status = 'ISSUED'
    GROUP BY 1
  ) cj
  JOIN data.analytics.bi_pnlop_fact_current_model m
    ON CAST(m.transaction_code AS varchar) = cj.tc AND m.date_reservation_year_month >= '2023-01'
  JOIN data.analytics.bi_transactional_fact_products pm     -- mismo universo que base: productos confirmados
    ON CAST(pm.product_id AS varchar) = CAST(m.product_id AS varchar)
   AND pm.reservation_year_month >= CAST('2023-01-01' AS date) AND pm.is_confirmed_flg = 1
  GROUP BY cj.tc, cj.miles_usd
),

base AS (
  SELECT
    date_format(t.confirmation_date, '%Y-%m') AS Mes,
    t.brand AS Marca,
    CASE
      WHEN t.country_code IN ('MX','BR','CO','AR','EC','PE','CL') THEN
        CASE t.country_code
          WHEN 'MX' THEN 'Mexico'  WHEN 'BR' THEN 'Brasil'
          WHEN 'CO' THEN 'Colombia' WHEN 'AR' THEN 'Argentina'
          WHEN 'EC' THEN 'Ecuador' WHEN 'PE' THEN 'Peru'
          WHEN 'CL' THEN 'Chile'
        END
      ELSE 'Other Countries'
    END AS pais,
    CASE
      WHEN t.purchase_type IN ('Vuelos','Bundles','Escapadas','Carrito')
        AND p.product_type = 'Asistencia al viajero'
        AND p.attach_stage = 'CHECKOUT'            THEN 'Insurance'
      WHEN t.purchase_type = 'Actividades'          THEN 'Dest. Serv.'
      WHEN t.purchase_type = 'Alquileres'           THEN 'Vacation Rentals'
      WHEN t.purchase_type = 'Asistencia al viajero' THEN 'Insurance'
      WHEN t.purchase_type = 'Autos'                THEN 'Cars'
      WHEN t.purchase_type IN ('Carrito','Bundles') THEN 'Packages General'
      WHEN t.purchase_type = 'Hoteles'              THEN 'Hotels'
      WHEN t.purchase_type = 'Traslados'            THEN 'Dest. Serv.'
      WHEN t.purchase_type = 'Vuelos'               THEN 'Flights'
      WHEN t.purchase_type = 'Circuito'             THEN 'Dest. Serv.'
      WHEN t.purchase_type = 'Servicios en Destino' THEN 'Dest. Serv.'
      ELSE t.purchase_type
    END AS productooriginal,
    t.channel AS channel,
    {CANAL_B2B2C_SQL} AS canal,
    CASE
      WHEN t.channel = 'affiliate-livelo-api' AND t.purchase_type = 'Hoteles'
        THEN 'livelo-api-hoteles'
      ELSE COALESCE(di.partner_homologado_2, t.partner_data_id)
    END AS partner,
    CASE
      WHEN p.trip_type = 'Nac' THEN 'Domestic'
      WHEN p.trip_type = 'Int' THEN 'International'
      ELSE p.trip_type
    END AS viaje,
    {tipo_sel}
    CAST(t.confirmation_date AS DATE) AS dia,   -- grano diario: de acá salen el mensual y el semanal

    count(distinct t.transaction_code)                  AS orders,
    sum(pnl.gb_without_distorted_taxes_usd)             AS gross_bookings,
    sum(pnl.commission_net_usd)                         AS up_front_incentives,
    SUM(
      pnl.fee_net_usd + pnl.coi_interest_usd
      - CASE
          WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
            AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
          THEN pnl.fee_net_usd + pnl.coi_interest_usd ELSE 0 END
    ) AS fees,
    -SUM(
      CASE
        WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
          AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
        THEN 0 ELSE pnl.discounts_net_usd END
    ) AS commercial_discounts,
    sum(pnl.backend_air_usd + pnl.backend_non_air_usd) AS back_end_incentives,
    sum(
      COALESCE(coup.amount_used_usd, pnl.discounts_mkt_funds_usd)
      + pnl.media_revenue_usd - pnl.mkt_fee_cost_cmr_usd + pnl.fee_income_mkt_cmr_usd
    ) AS media_other_revenue,
    -sum(pnl.cancellations_usd)   AS cancellations,
    sum(pnl.breakage_revenue_usd) AS breakage_revenue,
    SUM(
      CASE
        WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
          AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
        THEN
          CASE WHEN t.confirmation_date < date('2026-06-01')
               THEN pnl.gb_without_distorted_taxes_usd * 0.0695
               ELSE pnl.gb_without_distorted_taxes_usd * 0.0635 END
        ELSE 0 END
    ) AS income_from_outsourced_services,
    sum(pnl.revenue_taxes_usd)                                            AS revenue_tax,
    sum(pnl.other_incentives_air_usd + pnl.other_incentives_non_air_usd) AS other_incentives,
    -sum(pnl.coi_usd)             AS cost_of_installments,
    -sum(pnl.ccp_usd)             AS credit_card_processing,
    -sum(pnl.mkt_cost_net_usd)    AS mkt_usd,
    sum(pnl.errors_usd)           AS errors,
    sum(ott_usd)                  AS other_transactional_taxes,
    sum(pnl.customer_claims_usd)  AS customer_claims,
    sum(pnl.loyalty_usd) * 0      AS loyalty_usd,
    sum(
      CASE WHEN t.country_code = 'MX'
           THEN pnl.gb_without_distorted_taxes_usd * -0.004
           ELSE pnl.Customer_service_usd END
    ) AS customer_service,
    sum(pnl.vendor_commission_usd) AS channel_expenses,
    sum(pnl.revenue_sharing_usd)   AS white_labels_api_raw,
    sum(
      CASE WHEN t.country_code = 'BR'
           THEN pnl.gb_without_distorted_taxes_usd * -0.0057
           ELSE pnl.gb_without_distorted_taxes_usd * -0.0054 END
    ) AS intercompany_USD,
    sum(pnl.dif_fx_usd + pnl.dif_fx_air_usd)                AS dif_fx,
    sum(pnl.currency_hedge_usd + pnl.currency_hedge_air_usd) AS currency_hedge,
    sum(pnl.financial_result_usd)                            AS efecto_financiero,
    sum(pnl.commission_net_usd)
    + SUM(pnl.fee_net_usd + pnl.coi_interest_usd
          - CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                  AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
                 THEN pnl.fee_net_usd + pnl.coi_interest_usd ELSE 0 END)
    + (-SUM(CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                  AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
                 THEN 0 ELSE pnl.discounts_net_usd END))
    + sum(pnl.backend_air_usd + pnl.backend_non_air_usd)
    + sum(COALESCE(coup.amount_used_usd, pnl.discounts_mkt_funds_usd)
          + pnl.media_revenue_usd - pnl.mkt_fee_cost_cmr_usd + pnl.fee_income_mkt_cmr_usd)
    + (-sum(pnl.cancellations_usd))
    + sum(pnl.breakage_revenue_usd)
    + SUM(CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
               THEN CASE WHEN t.confirmation_date < date('2026-06-01')
                         THEN pnl.gb_without_distorted_taxes_usd * 0.0695
                         ELSE pnl.gb_without_distorted_taxes_usd * 0.0635 END
               ELSE 0 END)
    + sum(pnl.revenue_taxes_usd)
    + sum(pnl.other_incentives_air_usd + pnl.other_incentives_non_air_usd)
    AS net_revenues,
    sum(pnl.commission_net_usd)
    + SUM(pnl.fee_net_usd + pnl.coi_interest_usd
          - CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                  AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
                 THEN pnl.fee_net_usd + pnl.coi_interest_usd ELSE 0 END)
    + (-SUM(CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                  AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
                 THEN 0 ELSE pnl.discounts_net_usd END))
    + sum(pnl.backend_air_usd + pnl.backend_non_air_usd)
    + sum(COALESCE(coup.amount_used_usd, pnl.discounts_mkt_funds_usd)
          + pnl.media_revenue_usd - pnl.mkt_fee_cost_cmr_usd + pnl.fee_income_mkt_cmr_usd)
    + (-sum(pnl.cancellations_usd))
    + sum(pnl.breakage_revenue_usd)
    + SUM(CASE WHEN t.channel IN ('yavas-callcenter','yavas-wl','yavas-agencias')
                AND t.purchase_type IN ('Carrito','Hoteles','Alquileres','Vuelos')
               THEN CASE WHEN t.confirmation_date < date('2026-06-01')
                         THEN pnl.gb_without_distorted_taxes_usd * 0.0695
                         ELSE pnl.gb_without_distorted_taxes_usd * 0.0635 END
               ELSE 0 END)
    + sum(pnl.revenue_taxes_usd)
    + sum(pnl.other_incentives_air_usd + pnl.other_incentives_non_air_usd)
    + (-sum(pnl.coi_usd))
    + (-sum(pnl.ccp_usd))
    + (-sum(pnl.mkt_cost_net_usd))
    + sum(pnl.errors_usd)
    + sum(ott_usd)
    + sum(pnl.customer_claims_usd)
    + sum(pnl.loyalty_usd) * 0
    + sum(CASE WHEN t.country_code = 'MX'
               THEN pnl.gb_without_distorted_taxes_usd * -0.004
               ELSE pnl.Customer_service_usd END)
    + sum(pnl.vendor_commission_usd)
    + sum(pnl.revenue_sharing_usd)
    + sum(CASE WHEN t.country_code = 'BR'
               THEN pnl.gb_without_distorted_taxes_usd * -0.0057
               ELSE pnl.gb_without_distorted_taxes_usd * -0.0054 END)
    + sum(pnl.dif_fx_usd + pnl.dif_fx_air_usd)
    + sum(pnl.currency_hedge_usd + pnl.currency_hedge_air_usd)
    + sum(pnl.financial_result_usd)
    AS FVM_Base,

    -- Canje: GB pagado con millas (exacto por transacción) y transacciones con canje
    sum(pnl.gb_without_distorted_taxes_usd * COALESCE(mt.share, 0)) AS gb_millas,
    count(distinct CASE WHEN mt.share > 0 THEN t.transaction_code END) AS orders_millas

  FROM data.analytics.bi_pnlop_fact_current_model pnl
  JOIN data.analytics.bi_transactional_fact_products p
    ON CAST(p.product_id AS varchar) = CAST(pnl.product_id AS varchar)
  JOIN data.analytics.bi_transactional_fact_transactions t
    ON t.transaction_code = p.transaction_code
  LEFT JOIN (
    SELECT DISTINCT partner_id,
      FIRST_VALUE(partner_homologado_2) OVER (
        PARTITION BY partner_id ORDER BY partner_homologado_2
      ) AS partner_homologado_2
    FROM raw.comdev_cartera_b2b2c_historic
    WHERE partner_id IS NOT NULL AND LOWER(is_current) = 'true'
  ) di ON di.partner_id = t.partner_data_id
  LEFT JOIN (
    SELECT c.consumption_transaction,
      CAST(SUM(c.amount_used) AS DOUBLE)
        * CAST(MAX(t2.conversion_rate) AS DOUBLE) AS amount_used_usd
    FROM data.lake.coupons_consumption c
    JOIN data.lake.coupons_channels ch ON ch.coupon_id = c.coupon_id AND ch.channel = 'partner_benefits'
    JOIN data.analytics.bi_transactional_fact_transactions t2
      ON CAST(t2.transaction_code AS varchar) = c.consumption_transaction
      AND t2.reservation_year_month >= CAST('2023-01-01' AS DATE)
    GROUP BY c.consumption_transaction
  ) coup ON CAST(coup.consumption_transaction AS varchar) = CAST(t.transaction_code AS varchar)
  LEFT JOIN millas_tx mt ON mt.tc = CAST(t.transaction_code AS varchar)
  WHERE pnl.date_reservation_year_month >= '2023-01'
    AND p.reservation_year_month >= CAST('2023-01-01' AS date)
    AND t.reservation_year_month >= CAST('2023-01-01' AS date)
    AND t.confirmation_date >= date('{date_from}')
    AND t.confirmation_date <= date('{date_to}')
    AND p.is_confirmed_flg = 1
    AND t.line_of_business = 'B2B2C'
    -- Solo partners de la cartera de ComDev (mismo filtro que Daily_Dashboard/daily_sync.py:
    -- build_actuals_query): afuera los partner_data_id sin cartera (AG.../AP..., KMV, demos).
    AND di.partner_id IS NOT NULL
  GROUP BY {group_by}
),

with_ps AS (
  SELECT *,
    /* Viajes Naranja. Hasta 2026-11-30: EBIT Sharing (base - 2,2% GB de costos fijos) + efecto financiero
       extra (-5,5% GB Domestic por cuotas transferidas a plazo, +0,452% GB por 15 días de facturación).
       Desde 2026-12-01: Profit Sharing sin el 2,2% y sin efecto financiero extra (el COI nuevo viene en
       current model). Mismo corte en Daily_Dashboard/daily_sync.py y Daily_Dashboard/pipeline_b2b2c.sql. */
    CASE WHEN LOWER(partner) LIKE '%viajes%naranja%'
         THEN FVM_Base - breakage_revenue - other_incentives - back_end_incentives
              - efecto_financiero - dif_fx - currency_hedge
              - CASE WHEN dia < DATE '2026-12-01' THEN gross_bookings * 0.022 ELSE 0 END
         ELSE FVM_Base END AS FVM_EBITDASharing,
    CASE WHEN LOWER(partner) LIKE '%banco%chile%'
         THEN FVM_Base * -0.55 ELSE 0 END AS profit_sharing_banco_chile,
    CASE WHEN LOWER(partner) LIKE '%turismocity%' AND pais = 'Argentina'
         THEN CASE
           WHEN productooriginal IN ('Flights','Hotels')
             THEN -FVM_Base + gross_bookings * 0.015
           WHEN productooriginal = 'Packages General' AND viaje = 'International'
             THEN FVM_Base * -0.55
           WHEN productooriginal = 'Packages General' AND viaje = 'Domestic'
             THEN FVM_Base * -0.50
           ELSE 0 END
         ELSE 0 END AS profit_sharing_turismocity,
    CASE WHEN LOWER(partner) LIKE '%viajes%naranja%'
         THEN (FVM_Base - breakage_revenue - other_incentives - back_end_incentives
               - efecto_financiero - dif_fx - currency_hedge
               - CASE WHEN dia < DATE '2026-12-01' THEN gross_bookings * 0.022 ELSE 0 END) * -0.50
         ELSE 0 END AS profit_sharing_naranja,
    CASE WHEN LOWER(partner) LIKE '%viajes%naranja%' AND dia < DATE '2026-12-01'
         THEN CASE WHEN viaje = 'Domestic' THEN gross_bookings * -0.055 ELSE 0 END
              + gross_bookings * 0.00452
         ELSE 0 END AS efecto_fin_naranja,
    CASE WHEN LOWER(partner) LIKE '%viajes%naranja%' AND dia < DATE '2026-12-01'
         THEN efecto_financiero
              + CASE WHEN viaje = 'Domestic' THEN gross_bookings * -0.055 ELSE 0 END
              + gross_bookings * 0.00452
         ELSE efecto_financiero END AS efecto_financiero_display
  FROM base
)

SELECT
  Mes, dia, pais, productooriginal, partner, {tipo_out}
  Marca, channel, canal, viaje,   -- parte del grano (GROUP BY): el reparto de millas (_split_millas) se hace con estas filas
  orders, gross_bookings, up_front_incentives, fees, commercial_discounts,
  back_end_incentives, media_other_revenue, cancellations, breakage_revenue,
  income_from_outsourced_services, revenue_tax, other_incentives,
  cost_of_installments, credit_card_processing, errors,
  other_transactional_taxes, customer_claims, customer_service,
  channel_expenses,
  white_labels_api_raw + profit_sharing_banco_chile
    + profit_sharing_turismocity + profit_sharing_naranja AS white_labels_api,
  intercompany_USD,
  dif_fx, currency_hedge,
  efecto_financiero_display AS efecto_financiero,
  net_revenues,
  FVM_Base + profit_sharing_banco_chile
    + profit_sharing_turismocity + profit_sharing_naranja
    + efecto_fin_naranja AS FVM,
  gb_millas, orders_millas
FROM with_ps
"""


def build_b2b_gd_query(date_from: date, date_to: date) -> str:
    return f"""
WITH conectores AS ({CONECTORES_CTE_BODY}
),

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

pnl_filtered AS (
    SELECT * FROM data.analytics.bi_pnlop_fact_current_model
    WHERE line_of_business = 'B2B' AND date_reservation_year_month > '2024-01'
),

base_metrics AS (
    SELECT
        CAST(YEAR(fh.gestion_date) AS VARCHAR) AS anio_gd,
        MONTH(fh.gestion_date) AS mes_gd,
        fh.gestion_date AS dia,   -- grano diario (ya estaba en el GROUP BY)
        fh.line_of_business_code AS lob,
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
        END AS pais,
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
        END AS producto_original,
        -- Gateway (proveedor) solo para Hoteles: el resto de los productos queda en NULL
        -- para no abrir filas de más. Alimenta las secciones *_gw del JSON (filtro de la landing).
        CASE WHEN fh.buy_type_code = 'Hoteles' THEN p.gateway END AS gateway,
        CASE WHEN fh.trip_type_code = 'Nac' THEN 'Domestic'
             WHEN fh.trip_type_code = 'Int' THEN 'International'
             ELSE fh.trip_type_code END AS viaje,

        SUM(fh.gestion_gb * fh.confirmation_gradient) AS gross_bookings,
        COUNT(DISTINCT t.transaction_code) AS orders,
        SUM(pnl.commission_net_usd
            * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                   ELSE COALESCE(cf.country_factor, 1.0) END) AS up_front_incentives,
        SUM(((pnl.fee_net_usd + pnl.coi_interest_usd)
             - CASE
                 WHEN fh.parent_channel = 'Agencias afiliadas' AND fh.country_code = 'BR'
                      AND fh.buy_type_code = 'Carrito' AND p.product_type != 'Vuelos'
                 THEN pr.net_commission_partner * pr.conversion_rate
                 WHEN fh.parent_channel = 'Agencias afiliadas' AND fh.country_code = 'BR'
                      AND fh.buy_type_code != 'Vuelos' AND fh.buy_type_code != 'Carrito'
                 THEN pnl.affiliates_usd ELSE 0 END)
            * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                   ELSE COALESCE(cf.country_factor, 1.0) END) AS fees,
        -SUM(pnl.discounts_net_usd
             * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                    ELSE COALESCE(cf.country_factor, 1.0) END) AS commercial_discounts,
        SUM(pnl.other_incentives_air_usd + pnl.other_incentives_non_air_usd) AS other_incentives,
        SUM(pnl.revenue_taxes_usd) AS revenue_tax,
        SUM(pnl.backend_air_usd + pnl.backend_non_air_usd) AS back_end_incentives,
{cancelaciones_sql("GD")},
        SUM(pnl.breakage_revenue_usd) AS breakage_revenue,
        -SUM(pnl.loyalty_usd) AS loyalty_usd,
        SUM(pnl.discounts_mkt_funds_usd + pnl.media_revenue_usd
            - pnl.mkt_fee_cost_cmr_usd + pnl.fee_income_mkt_cmr_usd) AS media_other_revenue,
        -SUM(CASE WHEN pr.installments IN (0, 1, null) THEN 0 ELSE pnl.coi_usd END) AS cost_of_installments,
        -SUM(CASE WHEN fh.parent_channel = 'API' THEN 0 ELSE pnl.ccp_usd END) AS credit_card_processing,
        SUM(CASE
                WHEN fh.parent_channel = 'API' THEN NULL
                WHEN fh.country_code = 'BR' AND fh.buy_type_code IN ('Carrito','Vuelos') AND p.product_type = 'Vuelos'
                THEN -(pr.net_commission_partner * pr.conversion_rate)
                WHEN fh.country_code = 'BR' AND fh.buy_type_code = 'Carrito' THEN 0
                ELSE -pnl.affiliates_usd
                     + CASE WHEN fh.country_code = 'BR' AND fh.buy_type_code != 'Vuelos'
                            THEN pnl.affiliates_usd ELSE 0 END
            END
            * CASE WHEN fh.country_code = 'MX' AND fh.parent_channel = 'Agencias afiliadas'
                        AND fh.buy_type_code = 'Carrito' THEN 0.75 ELSE 1.0 END
        ) AS affiliates,
{third_party_api_sql("GD")},
        -SUM(pnl.mkt_cost_net_usd) AS mkt_usd,
        SUM(pnl.errors_usd) AS errors,
        SUM(pnl.ott_usd) AS other_transactional_taxes,
        SUM(pnl.customer_claims_usd) AS customer_claims,
        SUM(pnl.customer_service_usd) AS customer_service,
        SUM(CASE
                WHEN fh.parent_channel = 'API' THEN 0
                WHEN t.country_code = 'BR'     THEN fh.gestion_gb * fh.confirmation_gradient * -0.0056
                ELSE                                fh.gestion_gb * fh.confirmation_gradient * -0.0053
            END) AS frauds,
{efecto_financiero_sql("GD")},
        SUM(pnl.dif_fx_usd + pnl.dif_fx_air_usd) AS dif_fx,
        SUM(pnl.currency_hedge_usd + pnl.currency_hedge_air_usd) AS currency_hedge

    FROM data.analytics.bi_sales_fact_sales_recognition fh
    LEFT JOIN country_factors cf
        ON CASE WHEN fh.country_code IN ('BR','MX','AR','CO','CL','PE','EC')
                THEN fh.country_code ELSE 'O' END = cf.pais_key
        AND fh.parent_channel = cf.channel_key
        AND CASE
               WHEN fh.buy_type_code = 'Alquileres' THEN 'Hoteles'
               WHEN fh.buy_type_code IN ('Traslados','Circuito','Servicios en Destino') THEN 'Actividades'
               WHEN fh.buy_type_code IN ('Hoteles','Carrito','Vuelos','Actividades',
                                          'Asistencia al viajero','Autos') THEN fh.buy_type_code
               ELSE NULL
           END = cf.producto_key
    LEFT JOIN pnl_filtered pnl ON fh.product_id = pnl.product_id
    LEFT JOIN data.analytics.bi_transactional_fact_products p
        ON fh.product_id = p.product_id AND p.reservation_year_month >= CAST('2024-01-01' AS DATE)
    LEFT JOIN data.analytics.bi_transactional_fact_transactions t
        ON CAST(pnl.transaction_code AS VARCHAR) = t.transaction_code
        AND t.reservation_year_month >= CAST('2024-01-01' AS DATE)
    LEFT JOIN data.lake.channels_bo_product pr
        ON pr.transaction_id = fh.origin_product_id AND pr.status = 'EMITTED'
        AND pr.payment_methods NOT IN ('AGENCY_ACCOUNT','CURRENT_ACCOUNT')
    LEFT JOIN data.lake.chewie_reservation cr
        ON CAST(fh.transaction_code AS VARCHAR) = cr.id AND cr.last_version = true
    LEFT JOIN conectores con ON fh.partner_id = con.ap_code
    WHERE fh.gestion_date >= CAST('{date_from}' AS DATE)
        AND fh.gestion_date <= CAST('{date_to}' AS DATE)
        AND fh.partition_period > '2024-01-01'
        AND fh.line_of_business_code = 'B2B'
        AND fh.lob_gestion IN ('stg__sales_b2bnohoteldo','stg_sales__b2bhoteldo')
    GROUP BY
        YEAR(fh.gestion_date), MONTH(fh.gestion_date), fh.gestion_date,
        fh.line_of_business_code, fh.parent_channel,
        CASE WHEN fh.partner_id IN ('AP12142','AP12961','AP12767','AP12539','AP12792',
                'AP12149','AP12148','AG00015606','AP13029','AP13030',
                'AP13091','AP13104','AG00015611') THEN 'Paraguay'
             WHEN fh.partner_id IN ('AP13248','AP13422') OR fh.country_code = 'CL' THEN 'Chile'
             WHEN fh.country_code IN ('MX','BR','CO','AR','EC','PE','UY') THEN
                 CASE fh.country_code WHEN 'MX' THEN 'Mexico' WHEN 'BR' THEN 'Brasil'
                     WHEN 'CO' THEN 'Colombia' WHEN 'AR' THEN 'Argentina'
                     WHEN 'EC' THEN 'Ecuador' WHEN 'PE' THEN 'Peru'
                     WHEN 'UY' THEN 'Uruguay' END
             ELSE 'Other Countries' END,
        CASE WHEN fh.buy_type_code = 'Actividades' THEN 'Dest. Serv.'
             WHEN fh.buy_type_code = 'Alquileres' THEN 'Vacation Rentals'
             WHEN fh.buy_type_code = 'Asistencia al viajero' THEN 'Insurance'
             WHEN fh.buy_type_code = 'Autos' THEN 'Cars'
             WHEN fh.buy_type_code = 'Carrito' THEN 'Packages General'
             WHEN fh.buy_type_code = 'Hoteles' THEN 'Hotels'
             WHEN fh.buy_type_code = 'Traslados' THEN 'Dest. Serv.'
             WHEN fh.buy_type_code = 'Vuelos' THEN 'Flights'
             WHEN fh.buy_type_code = 'Circuito' THEN 'Dest. Serv.'
             WHEN fh.buy_type_code = 'Servicios en Destino' THEN 'Dest. Serv.'
             ELSE fh.buy_type_code END,
        p.product_type, cr.shopping_flow_source,
        CASE WHEN fh.buy_type_code = 'Hoteles' THEN p.gateway END,
        CASE WHEN fh.trip_type_code = 'Nac' THEN 'Domestic'
             WHEN fh.trip_type_code = 'Int' THEN 'International'
             ELSE fh.trip_type_code END
)

SELECT
    anio_gd, mes_gd, dia, pais, producto_original, parent_channel, viaje, gateway,
    gross_bookings, orders,
    up_front_incentives, fees, commercial_discounts,
    cancellations, other_incentives, back_end_incentives, media_other_revenue,
    breakage_revenue, revenue_tax, loyalty_usd,
    cost_of_installments, credit_card_processing,
    white_labels_api, affiliates, mkt_usd, frauds, errors,
    other_transactional_taxes, customer_claims, customer_service,
    efecto_financiero, dif_fx, currency_hedge,
    (COALESCE(up_front_incentives,0) + COALESCE(fees,0) + COALESCE(commercial_discounts,0)
     + COALESCE(other_incentives,0) + COALESCE(revenue_tax,0) + COALESCE(back_end_incentives,0)
     + COALESCE(cancellations,0) + COALESCE(breakage_revenue,0)
     + COALESCE(loyalty_usd,0) + COALESCE(media_other_revenue,0)) AS net_revenue,
    (COALESCE(up_front_incentives,0) + COALESCE(fees,0) + COALESCE(commercial_discounts,0)
     + COALESCE(other_incentives,0) + COALESCE(revenue_tax,0) + COALESCE(back_end_incentives,0)
     + COALESCE(cancellations,0) + COALESCE(breakage_revenue,0)
     + COALESCE(loyalty_usd,0) + COALESCE(media_other_revenue,0)
     + COALESCE(cost_of_installments,0) + COALESCE(credit_card_processing,0)
     + COALESCE(affiliates,0) + COALESCE(white_labels_api,0)
     + COALESCE(mkt_usd,0) + COALESCE(errors,0) + COALESCE(other_transactional_taxes,0)
     + COALESCE(customer_claims,0) + COALESCE(customer_service,0) + COALESCE(frauds,0)
     + COALESCE(efecto_financiero,0) + COALESCE(dif_fx,0) + COALESCE(currency_hedge,0)) AS fvm
FROM base_metrics
"""


def build_b2b_ri_query(date_from: date, date_to: date) -> str:
    return f"""
WITH conectores AS ({CONECTORES_CTE_BODY}
),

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

pnl_filtered AS (
    SELECT * FROM data.analytics.bi_pnlop_fact_current_model
    WHERE line_of_business = 'B2B' AND date_reservation_year_month > '2024-01'
),

base_metrics AS (
    SELECT
        CAST(
            CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'
                 THEN YEAR(p.checkin_date) ELSE YEAR(fh.recognition_date) END
        AS VARCHAR) AS anio_ri,
        CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'
             THEN MONTH(p.checkin_date) ELSE MONTH(fh.recognition_date) END AS mes_ri,
        CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'
             THEN p.checkin_date ELSE fh.recognition_date END AS dia,   -- grano diario (ya estaba en el GROUP BY)
        fh.line_of_business_code AS lob,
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
        END AS pais,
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
        END AS producto_original,
        -- Gateway (proveedor) solo para Hoteles: el resto de los productos queda en NULL
        -- para no abrir filas de más. Alimenta las secciones *_gw del JSON (filtro de la landing).
        CASE WHEN fh.buy_type_code = 'Hoteles' THEN p.gateway END AS gateway,
        CASE WHEN fh.trip_type_code = 'Nac' THEN 'Domestic'
             WHEN fh.trip_type_code = 'Int' THEN 'International'
             ELSE fh.trip_type_code END AS viaje,

        SUM(fh.gestion_gb) AS gross_bookings,
        COUNT(DISTINCT t.transaction_code) AS orders,
        SUM((pnl.commission_net_usd / NULLIF(fh.confirmation_gradient, 0))
            * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                   ELSE COALESCE(cf.country_factor, 1.0) END) AS up_front_incentives,
        SUM(((pnl.fee_net_usd + pnl.coi_interest_usd) / NULLIF(fh.confirmation_gradient, 0)
             - CASE
                 WHEN fh.parent_channel = 'Agencias afiliadas' AND fh.country_code = 'BR'
                      AND fh.buy_type_code = 'Carrito' AND p.product_type != 'Vuelos'
                 THEN pr.net_commission_partner * pr.conversion_rate
                 WHEN fh.parent_channel = 'Agencias afiliadas' AND fh.country_code = 'BR'
                      AND fh.buy_type_code != 'Vuelos' AND fh.buy_type_code != 'Carrito'
                 THEN pnl.affiliates_usd / NULLIF(fh.confirmation_gradient, 0)
                 ELSE 0 END)
            * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                   ELSE COALESCE(cf.country_factor, 1.0) END) AS fees,
        -SUM((pnl.discounts_net_usd / NULLIF(fh.confirmation_gradient, 0))
             * CASE WHEN fh.partner_id IN ('AG72472','expedia','AG00044461','AG00101284') THEN 0.25
                    ELSE COALESCE(cf.country_factor, 1.0) END) AS commercial_discounts,
        SUM((pnl.other_incentives_air_usd + pnl.other_incentives_non_air_usd)
            / NULLIF(fh.confirmation_gradient, 0)) AS other_incentives,
        SUM(pnl.revenue_taxes_usd / NULLIF(fh.confirmation_gradient, 0)) AS revenue_tax,
        SUM((pnl.backend_air_usd + pnl.backend_non_air_usd)
            / NULLIF(fh.confirmation_gradient, 0)) AS back_end_incentives,
{cancelaciones_sql("RI")},
        SUM(pnl.breakage_revenue_usd / NULLIF(fh.confirmation_gradient, 0)) AS breakage_revenue,
        -SUM(pnl.loyalty_usd / NULLIF(fh.confirmation_gradient, 0)) AS loyalty_usd,
        SUM((pnl.discounts_mkt_funds_usd + pnl.media_revenue_usd
             - pnl.mkt_fee_cost_cmr_usd + pnl.fee_income_mkt_cmr_usd)
            / NULLIF(fh.confirmation_gradient, 0)) AS media_other_revenue,
        -SUM(CASE WHEN pr.installments IN (0, 1, null) THEN 0
                  ELSE pnl.coi_usd / NULLIF(fh.confirmation_gradient, 0) END) AS cost_of_installments,
        -SUM(CASE WHEN fh.parent_channel = 'API' THEN 0
                  ELSE pnl.ccp_usd / NULLIF(fh.confirmation_gradient, 0) END) AS credit_card_processing,
        SUM(CASE
                WHEN fh.parent_channel = 'API' THEN NULL
                WHEN fh.country_code = 'BR' AND fh.buy_type_code IN ('Carrito','Vuelos')
                     AND p.product_type = 'Vuelos'
                THEN -(pr.net_commission_partner * pr.conversion_rate)
                WHEN fh.country_code = 'BR' AND fh.buy_type_code = 'Carrito' THEN 0
                ELSE -(pnl.affiliates_usd / NULLIF(fh.confirmation_gradient, 0))
                     + CASE WHEN fh.country_code = 'BR' AND fh.buy_type_code != 'Vuelos'
                            THEN pnl.affiliates_usd / NULLIF(fh.confirmation_gradient, 0) ELSE 0 END
            END
            * CASE WHEN fh.country_code = 'MX' AND fh.parent_channel = 'Agencias afiliadas'
                        AND fh.buy_type_code = 'Carrito' THEN 0.75 ELSE 1.0 END
        ) AS affiliates,
{third_party_api_sql("RI")},
        -SUM(pnl.mkt_cost_net_usd / NULLIF(fh.confirmation_gradient, 0)) AS mkt_usd,
        SUM(pnl.errors_usd / NULLIF(fh.confirmation_gradient, 0)) AS errors,
        SUM(pnl.ott_usd / NULLIF(fh.confirmation_gradient, 0)) AS other_transactional_taxes,
        SUM(pnl.customer_claims_usd / NULLIF(fh.confirmation_gradient, 0)) AS customer_claims,
        SUM(pnl.customer_service_usd / NULLIF(fh.confirmation_gradient, 0)) AS customer_service,
        SUM(CASE
                WHEN fh.parent_channel = 'API' THEN 0
                WHEN t.country_code = 'BR'     THEN fh.gestion_gb * -0.0056
                ELSE                                fh.gestion_gb * -0.0053
            END) AS frauds,
{efecto_financiero_sql("RI")},
        SUM((pnl.dif_fx_usd + pnl.dif_fx_air_usd) / NULLIF(fh.confirmation_gradient, 0)) AS dif_fx,
        SUM((pnl.currency_hedge_usd + pnl.currency_hedge_air_usd)
            / NULLIF(fh.confirmation_gradient, 0)) AS currency_hedge

    FROM data.analytics.bi_sales_fact_sales_recognition fh
    LEFT JOIN country_factors cf
        ON CASE WHEN fh.country_code IN ('BR','MX','AR','CO','CL','PE','EC')
                THEN fh.country_code ELSE 'O' END = cf.pais_key
        AND fh.parent_channel = cf.channel_key
        AND CASE
               WHEN fh.buy_type_code = 'Alquileres' THEN 'Hoteles'
               WHEN fh.buy_type_code IN ('Traslados','Circuito','Servicios en Destino') THEN 'Actividades'
               WHEN fh.buy_type_code IN ('Hoteles','Carrito','Vuelos','Actividades',
                                          'Asistencia al viajero','Autos') THEN fh.buy_type_code
               ELSE NULL
           END = cf.producto_key
    LEFT JOIN pnl_filtered pnl ON fh.product_id = pnl.product_id
    LEFT JOIN data.analytics.bi_transactional_fact_products p
        ON fh.product_id = p.product_id AND p.reservation_year_month >= CAST('2024-01-01' AS DATE)
    LEFT JOIN data.analytics.bi_transactional_fact_transactions t
        ON CAST(pnl.transaction_code AS VARCHAR) = t.transaction_code
        AND t.reservation_year_month >= CAST('2024-01-01' AS DATE)
    LEFT JOIN data.lake.channels_bo_product pr
        ON pr.transaction_id = fh.origin_product_id AND pr.status = 'EMITTED'
        AND pr.payment_methods NOT IN ('AGENCY_ACCOUNT','CURRENT_ACCOUNT')
    LEFT JOIN data.lake.chewie_reservation cr
        ON CAST(fh.transaction_code AS VARCHAR) = cr.id AND cr.last_version = true
    LEFT JOIN data.analytics.bi_transactional_fact_products_current_state cs
        ON fh.product_id = cs.product_id
    LEFT JOIN conectores con ON fh.partner_id = con.ap_code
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
        )
    GROUP BY
        CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'
             THEN YEAR(p.checkin_date) ELSE YEAR(fh.recognition_date) END,
        CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'
             THEN MONTH(p.checkin_date) ELSE MONTH(fh.recognition_date) END,
        fh.gestion_date,
        CASE WHEN fh.parent_channel = 'API' AND fh.buy_type_code = 'Hoteles'
             THEN p.checkin_date ELSE fh.recognition_date END,
        fh.line_of_business_code, fh.parent_channel,
        CASE WHEN fh.partner_id IN ('AP12142','AP12961','AP12767','AP12539','AP12792',
                'AP12149','AP12148','AG00015606','AP13029','AP13030',
                'AP13091','AP13104','AG00015611') THEN 'Paraguay'
             WHEN fh.partner_id IN ('AP13248','AP13422') OR fh.country_code = 'CL' THEN 'Chile'
             WHEN fh.country_code IN ('MX','BR','CO','AR','EC','PE','UY') THEN
                 CASE fh.country_code WHEN 'MX' THEN 'Mexico' WHEN 'BR' THEN 'Brasil'
                     WHEN 'CO' THEN 'Colombia' WHEN 'AR' THEN 'Argentina'
                     WHEN 'EC' THEN 'Ecuador' WHEN 'PE' THEN 'Peru'
                     WHEN 'UY' THEN 'Uruguay' END
             ELSE 'Other Countries' END,
        CASE WHEN fh.buy_type_code = 'Actividades' THEN 'Dest. Serv.'
             WHEN fh.buy_type_code = 'Alquileres' THEN 'Vacation Rentals'
             WHEN fh.buy_type_code = 'Asistencia al viajero' THEN 'Insurance'
             WHEN fh.buy_type_code = 'Autos' THEN 'Cars'
             WHEN fh.buy_type_code = 'Carrito' THEN 'Packages General'
             WHEN fh.buy_type_code = 'Hoteles' THEN 'Hotels'
             WHEN fh.buy_type_code = 'Traslados' THEN 'Dest. Serv.'
             WHEN fh.buy_type_code = 'Vuelos' THEN 'Flights'
             WHEN fh.buy_type_code = 'Circuito' THEN 'Dest. Serv.'
             WHEN fh.buy_type_code = 'Servicios en Destino' THEN 'Dest. Serv.'
             ELSE fh.buy_type_code END,
        p.product_type, cr.shopping_flow_source,
        CASE WHEN fh.buy_type_code = 'Hoteles' THEN p.gateway END,
        CASE WHEN fh.trip_type_code = 'Nac' THEN 'Domestic'
             WHEN fh.trip_type_code = 'Int' THEN 'International'
             ELSE fh.trip_type_code END,
        fh.product_status
)

SELECT
    anio_ri, mes_ri, dia, pais, producto_original, parent_channel, viaje, gateway,
    gross_bookings, orders,
    up_front_incentives, fees, commercial_discounts,
    other_incentives, revenue_tax, back_end_incentives,
    cancellations, breakage_revenue, loyalty_usd, media_other_revenue,
    cost_of_installments, credit_card_processing,
    affiliates, white_labels_api, mkt_usd, errors,
    other_transactional_taxes, customer_claims, customer_service, frauds,
    efecto_financiero, dif_fx, currency_hedge,
    (COALESCE(up_front_incentives,0) + COALESCE(fees,0) + COALESCE(commercial_discounts,0)
     + COALESCE(other_incentives,0) + COALESCE(revenue_tax,0) + COALESCE(back_end_incentives,0)
     + COALESCE(cancellations,0) + COALESCE(breakage_revenue,0)
     + COALESCE(loyalty_usd,0) + COALESCE(media_other_revenue,0)) AS net_revenue,
    (COALESCE(up_front_incentives,0) + COALESCE(fees,0) + COALESCE(commercial_discounts,0)
     + COALESCE(other_incentives,0) + COALESCE(revenue_tax,0) + COALESCE(back_end_incentives,0)
     + COALESCE(cancellations,0) + COALESCE(breakage_revenue,0)
     + COALESCE(loyalty_usd,0) + COALESCE(media_other_revenue,0)
     + COALESCE(cost_of_installments,0) + COALESCE(credit_card_processing,0)
     + COALESCE(affiliates,0) + COALESCE(white_labels_api,0)
     + COALESCE(mkt_usd,0) + COALESCE(errors,0) + COALESCE(other_transactional_taxes,0)
     + COALESCE(customer_claims,0) + COALESCE(customer_service,0) + COALESCE(frauds,0)
     + COALESCE(efecto_financiero,0) + COALESCE(dif_fx,0) + COALESCE(currency_hedge,0)) AS fvm
FROM base_metrics
"""


# Budget tables carry the FULL P&L waterfall (all 29 metrics) with signs already
# applied — no need to recompute. escenario partitions cleanly by lob_canal
# (B2B2C-* → 'BAU'; B2B-MAY/MIN → NULL), so the lob_canal filter already isolates
# the right rows and no escenario filter is required.
B2B2C_BUDGET_QUERY = """
SELECT * FROM raw.b2b_budget_gd
WHERE lob_canal IN ('B2B2C-ON', 'B2B2C-OFF', 'B2B2C-CALL CENTER')
"""

B2B_BUDGET_GD_QUERY = """
SELECT * FROM raw.b2b_budget_gd
WHERE lob_canal IN ('B2B-MAY', 'B2B-MIN', 'API', 'HTML')
"""

B2B_BUDGET_RI_QUERY = """
SELECT * FROM raw.b2b_budget_ri
WHERE lob_canal IN ('B2B-MAY', 'B2B-MIN', 'API', 'HTML')
"""

# ── Run Rate (near-term projection) ───────────────────────────────────────────
# Same layout as budget; ym from `fecha` (already FY27). escenario partitions by
# lob_canal (B2B2C-* → 'BAU'; B2B-MAY/MIN → NULL), so lob_canal filter isolates.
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

# ── Forecast (FC1 datalake) — CURRENTLY UNUSED ────────────────────────────────
# raw.b2bfc1_* is NOT kept up to date (projects too low), so forecast is read
# from the XLSX models instead (see section 4c / FC_XLSX_DIR). These queries are
# kept for when the datalake forecast table is refreshed. Quirks if reused:
#   `fecha` is one year behind → ym from `no_mes_proyectado`; B2B2C lob_canal is
#   the literal 'B2B2C' (not split); tables lack intercompany_usd/operations.
B2B2C_FC_QUERY = """
SELECT * FROM raw.b2bfc1_gd
WHERE lob_canal = 'B2B2C'
"""
B2B_FC_GD_QUERY = """
SELECT * FROM raw.b2bfc1_gd
WHERE lob_canal IN ('B2B-MAY', 'B2B-MIN', 'API', 'HTML')
"""
B2B_FC_RI_QUERY = """
SELECT * FROM raw.b2bfc1_ri
WHERE lob_canal IN ('B2B-MAY', 'B2B-MIN', 'API', 'HTML')
"""


# ==============================================================================
# 4) POST-PROCESSING
# ==============================================================================

def _to_numeric(df: pd.DataFrame, cols) -> pd.DataFrame:
    for c in cols:
        if c in df.columns:
            df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0.0)
    return df


def _norm_pais(series: pd.Series) -> pd.Series:
    return series.replace({"Other Countries": "Globales"})


TIPO_SIN_DATO = "(Sin dato)"
MILLAS_CON, MILLAS_SIN = "Con millas", "Sin millas"


def _split_millas(df: pd.DataFrame) -> pd.DataFrame:
    """Abre cada fila en Con millas / Sin millas (columna `millas`). GB exacto (gb_millas de la query,
    prorrateado por transacción); el resto de las métricas se reparte con la misma proporción de GB
    de la fila. Orders: las transacciones con canje van enteras a Con millas (las dos suman el total)."""
    gb  = df["gross_bookings"]
    gbm = pd.to_numeric(df["gb_millas"], errors="coerce").fillna(0.0)
    om  = pd.to_numeric(df["orders_millas"], errors="coerce").fillna(0.0)
    r = (gbm / gb.where(gb != 0)).fillna((om > 0).astype(float)).clip(0, 1)
    con, sin = df.copy(), df.copy()
    for c in METRIC_COLS:
        if c in df.columns and c not in ("orders", "gross_bookings"):
            con[c] = df[c] * r
            sin[c] = df[c] * (1 - r)
    # GB exacto (aunque la fila mezcle signos y r quede clipeado)
    con["gross_bookings"], sin["gross_bookings"] = gbm, gb - gbm
    con["orders"], sin["orders"] = om, df["orders"] - om
    con["millas"], sin["millas"] = MILLAS_CON, MILLAS_SIN
    return pd.concat([con[(r > 0) | (om > 0) | (gbm != 0)],
                      sin[(r < 1) | (sin["orders"] > 0) | (sin["gross_bookings"] != 0)]], ignore_index=True)


def _build_b2b2c_rows(df: pd.DataFrame, filter_set: set = None, ym_shift_years: int = 0,
                      by_tipo: bool = False, by_millas: bool = False) -> list:
    """Actuals/LY df → rows [pais, partner, produto, ym, v0..v28].
    filter_set: set of YYYY-MM to keep; defaults to CLOSED_SET.
    ym_shift_years: shift ym by N years (use 1 for LY so '2025-04' → '2026-04').
    by_tipo: df de build_b2b2c_query(by_tipo=True) → rows [pais, partner, produto, ym, v0..v28, tipo]
      (tipo de producto al FINAL, igual que el viaje en B2B: los offsets de siempre no se mueven).
      Son las secciones ac_tp / ly_tp (filtro "Tipo de producto" de B2B2C en la landing).
    by_millas: abre cada fila en Con/Sin millas (canje, ver _split_millas) → `millas` como última columna
      (después del tipo si by_tipo). Secciones ac_mi / ly_mi y, junto con el tipo, ac_tp / ly_tp.
    Canal (Online / Call Center / Islas / Tiendas, 2026-11-17) al final de todo: [.., v28, canal] en ac / ly y
    [.., v28, tipo, millas, canal] en ac_tp / ly_tp. ac_mi / ly_mi no lo llevan (el B2B2C Tracker lee millas en la última columna).
    """
    df = df.copy()
    df.columns = [c.lower() for c in df.columns]
    df = df.rename(columns={
        "mes":                 "ym",
        "productooriginal":    "produto",
        "media_other_revenue": "media_revenue",
        "channel_expenses":    "vendor_commissions",
        "net_revenues":        "net_revenue",
        "fvm":                 "npv",
    })
    # Mismo país que las proyecciones (2026-12-17): la query no abre USA (CUTC caía en Globales y en USA solo había proyección)
    apply_pais_overrides(df)
    df["pais"] = _norm_pais(df["pais"])
    fs = filter_set if filter_set is not None else CLOSED_SET
    df = df[df["ym"].isin(fs)]
    if ym_shift_years:
        df["ym"] = df["ym"].apply(lambda y: f"{int(y[:4])+ym_shift_years}-{y[5:]}")
    for c in ["affiliates", "operations", "frauds"]:
        if c not in df.columns:
            df[c] = 0.0
    keys = ["pais", "partner", "produto", "ym"]
    if by_tipo:
        # El driver ODBC rompe el acento de "Espectáculos" (mismo arreglo que Daily_Dashboard/daily_sync.py)
        df["tipo_producto"] = (df["tipo_producto"].fillna(TIPO_SIN_DATO).astype(str).str.strip()
                               .replace("", TIPO_SIN_DATO)
                               .str.replace(r"^Espect.*$", "Espectáculos", regex=True))
        keys.append("tipo_producto")
    df = _to_numeric(df, [c for c in METRIC_COLS if c in df.columns])
    if by_millas:
        df = _split_millas(df)
        keys.append("millas")
    by_canal = by_tipo or not by_millas
    if by_canal:
        df["canal"] = df["canal"].fillna(CANAL_ONLINE) if "canal" in df.columns else CANAL_ONLINE
        keys.append("canal")
    df = df.groupby(keys, as_index=False).agg(
        {c: "sum" for c in METRIC_COLS if c in df.columns}
    )
    rows = []
    for _, row in df.iterrows():
        vals = [round(float(row.get(c, 0) or 0), 4) for c in METRIC_COLS]
        rows.append([row["pais"], row["partner"], row["produto"], row["ym"]] + vals
                    + ([row["tipo_producto"]] if by_tipo else [])
                    + ([row["millas"]] if by_millas else [])
                    + ([row["canal"]] if by_canal else []))
    return append_rg_rows(rows, 4, METRIC_COLS)


VIAJE_SIN_DATO = "(Sin dato)"


def _viaje_col(df: pd.DataFrame) -> pd.Series:
    """Tipo de viaje (Domestic / International) normalizado; vacío o ausente → '(Sin dato)'.
    Va como ÚLTIMA columna de cada fila B2B ([pais, produto, ym, v0..v28, viaje]): así todo lo
    que lee las filas por posición (Codigo.js, Managerial vs Accounting) sigue
    igual y simplemente suma las dos aperturas. Lo usa el filtro "Viaje" de la landing (2026-10-13)."""
    if "viaje" not in df.columns:
        return pd.Series(VIAJE_SIN_DATO, index=df.index)
    return df["viaje"].fillna(VIAJE_SIN_DATO).astype(str).str.strip().replace("", VIAJE_SIN_DATO)


GW_SIN_DATO = "(Sin gateway)"


def _build_b2b_rows(df: pd.DataFrame, year_col: str, month_col: str,
                    channel_filter: str = None, filter_set: set = None,
                    ym_shift_years: int = 0, by_gateway: bool = False) -> list:
    """B2B GD/RI actuals/LY df → rows [pais, produto, ym, v0..v28, viaje].
    channel_filter: 'API' for MAY (Mayoristas) or 'Agencias afiliadas' for MIN (Minoristas).
    filter_set: set of YYYY-MM to keep; defaults to CLOSED_SET.
    ym_shift_years: shift ym by N years (use 1 for LY so '2025-04' → '2026-04').
    by_gateway: solo Hotels, agrupado por gateway → rows [pais, gateway, ym, v0..v28]
      (misma forma que las filas normales, con el gateway en la posición del producto).
      Son las secciones ac_gw / ac_ri_gw / ly_gw del JSON. Budget/RR/FC no tienen
      apertura por gateway, así que con el filtro activo la landing muestra solo Actuals y LY.
    """
    df = df.copy()
    df.columns = [c.lower() for c in df.columns]
    yc, mc = year_col.lower(), month_col.lower()
    df["ym"] = df[yc].astype(str) + "-" + df[mc].astype(int).apply(lambda m: f"{m:02d}")
    df["pais"] = _norm_pais(df["pais"])
    df = df.rename(columns={
        "producto_original":   "produto",
        "media_other_revenue": "media_revenue",
        "fvm":                 "npv",
    })
    if channel_filter:
        df = df[df["parent_channel"] == channel_filter]
    if by_gateway:
        df = df[df["produto"] == "Hotels"].copy()
        df["produto"] = df["gateway"].fillna(GW_SIN_DATO).astype(str).str.strip().replace("", GW_SIN_DATO)
    fs = filter_set if filter_set is not None else CLOSED_SET
    df = df[df["ym"].isin(fs)]
    if ym_shift_years:
        df["ym"] = df["ym"].apply(lambda y: f"{int(y[:4])+ym_shift_years}-{y[5:]}")
    for c in ["income_from_outsourced_services", "intercompany_usd", "operations", "vendor_commissions"]:
        if c not in df.columns:
            df[c] = 0.0
    df["viaje"] = _viaje_col(df)
    df = _to_numeric(df, [c for c in METRIC_COLS if c in df.columns])
    df = df.groupby(["pais", "produto", "ym", "viaje"], as_index=False).agg(
        {c: "sum" for c in METRIC_COLS if c in df.columns}
    )
    rows = []
    for _, row in df.iterrows():
        vals = [round(float(row.get(c, 0) or 0), 4) for c in METRIC_COLS]
        rows.append([row["pais"], row["produto"], row["ym"]] + vals + [row["viaje"]])
    return append_rg_rows(rows, 3, METRIC_COLS)


# Budget tables (raw.b2b_budget_gd / raw.b2b_budget_ri) carry the full P&L
# waterfall with signs already applied. Column names map 1:1 to METRIC_COLS
# except for these three aliases:
_BUDGET_RENAME = {
    "producto":          "produto",
    "financial_results": "efecto_financiero",
    "hedge":             "currency_hedge",
    "fvm":               "npv",
}


def _proy_ym(m) -> str:
    """no_mes_proyectado (calendar month 1-12) → 'YYYY-MM' del FY en curso (Abr-Dic→FY-1, Ene-Mar→FY)."""
    mm = int(float(m))
    y = _FY - 1 if mm >= 4 else _FY
    return f"{y}-{mm:02d}"


def _parse_fecha_budget(s: pd.Series) -> pd.Series:
    """Parsea 'fecha' sin el bug de pd.to_datetime(format='mixed', dayfirst=True):
    ese combo invierte silenciosamente día/mes en fechas ISO (YYYY-MM-DD) cuando
    el día es <=12. Mismo bug confirmado y corregido en Daily_Dashboard/daily_sync.py
    (ver CLAUDE.md, regla de fechas) — separa el caso ISO explícito del resto."""
    s = s.astype(str).str.strip()
    iso = s.str.match(r"^\d{4}-\d{1,2}-\d{1,2}$")
    out = pd.Series(pd.NaT, index=s.index, dtype="datetime64[ns]")
    out.loc[iso]  = pd.to_datetime(s[iso],  format="%Y-%m-%d", errors="coerce")
    out.loc[~iso] = pd.to_datetime(s[~iso], dayfirst=True,     errors="coerce")
    return out


def _budget_ym(df: pd.DataFrame, ym_from_proyectado: bool) -> pd.DataFrame:
    """Add a 'ym' column: from `no_mes_proyectado` (forecast) or `fecha` (budget/RR)."""
    if ym_from_proyectado:
        df["ym"] = pd.to_numeric(df["no_mes_proyectado"], errors="coerce")
        df = df.dropna(subset=["ym"])
        df["ym"] = df["ym"].apply(_proy_ym)
    else:
        df["ym"] = _parse_fecha_budget(df["fecha"]).dt.strftime("%Y-%m")
    return df


def _build_b2b2c_budget_rows(df: pd.DataFrame, ym_from_proyectado: bool = False) -> list:
    """B2B2C budget/RR/FC → rows [pais, partner, produto, ym, v0..v28, canal] (full waterfall; canal desde lob_canal)."""
    df = df.copy()
    df.columns = [c.lower().strip() for c in df.columns]
    df = df.rename(columns=_BUDGET_RENAME)
    df = _budget_ym(df, ym_from_proyectado)
    apply_pais_overrides(df)   # después de 'ym': hay reglas por mes (Bonda solo desde oct-26)
    df["pais"] = _norm_pais(df["pais"])
    df = df[df["ym"].isin(FY_SET)]
    df["canal"] = _canal_de_lob(df["lob_canal"]) if "lob_canal" in df.columns else CANAL_ONLINE
    df = _to_numeric(df, [c for c in METRIC_COLS if c in df.columns])
    df = df.groupby(["pais", "partner", "produto", "ym", "canal"], as_index=False).agg(
        {c: "sum" for c in METRIC_COLS if c in df.columns}
    )
    rows = []
    for _, row in df.iterrows():
        vals = [round(float(row.get(c, 0) or 0), 4) for c in METRIC_COLS]
        rows.append([row["pais"], row["partner"], row["produto"], row["ym"]] + vals + [row["canal"]])
    return append_rg_rows(rows, 4, METRIC_COLS)


def _build_b2b_budget_rows(df: pd.DataFrame, lob_filter: str = None,
                           ym_from_proyectado: bool = False) -> list:
    """B2B GD/RI budget/RR/FC → rows [pais, produto, ym, v0..v28, viaje] (full waterfall).
    lob_filter: 'B2B-MAY' or 'B2B-MIN'.
    """
    df = df.copy()
    df.columns = [c.lower().strip() for c in df.columns]
    df = df.rename(columns=_BUDGET_RENAME)
    df = _budget_ym(df, ym_from_proyectado)
    df["pais"] = _norm_pais(df["pais"])
    if lob_filter:
        df = df[df["lob_canal"] == lob_filter]
    df = df[df["ym"].isin(FY_SET)]
    if "produto" not in df.columns:
        df["produto"] = "Total"
    df["viaje"] = _viaje_col(df)
    df = _to_numeric(df, [c for c in METRIC_COLS if c in df.columns])
    df = df.groupby(["pais", "produto", "ym", "viaje"], as_index=False).agg(
        {c: "sum" for c in METRIC_COLS if c in df.columns}
    )
    rows = []
    for _, row in df.iterrows():
        vals = [round(float(row.get(c, 0) or 0), 4) for c in METRIC_COLS]
        rows.append([row["pais"], row["produto"], row["ym"]] + vals + [row["viaje"]])
    return append_rg_rows(rows, 3, METRIC_COLS)


# ==============================================================================
# 4b) SCENARIO STITCHES
# ==============================================================================

# Forecast goal = actuals hasta la base de la ronda de Forecast + la proyección después.
# Mismo corte que Accounting: Inputs_Planning_PnL/config.py FORECAST_ACTUALS_CUTOFF (julio:
# actuals abr-jul, Forecast ago-mar). Antes estaba fijo en junio acá y en julio en Accounting.
FC_ACTUAL_CUTOFF = _planning_cfg.FORECAST_ACTUALS_CUTOFF[:7]   # 'YYYY-MM'


def _stitch_forecast(ac_rows, fcraw_rows, ym_idx):
    """Forecast goal = actuals ≤ corte + forecast projection > corte."""
    out = [r for r in ac_rows    if r[ym_idx] <= FC_ACTUAL_CUTOFF]
    out += [r for r in fcraw_rows if r[ym_idx] >  FC_ACTUAL_CUTOFF]
    return out


def _stitch_baseline(ac_rows, rr_rows, fc_rows, bgt_rows, ym_idx, cur=None):
    """Baseline = actuals for closed months, then the first available projection
    source (run rate → forecast → budget) for each remaining FY27 month.

    ym_idx: index of the ym value inside each row (3 for b2b2c, 2 for b2b).
    All input row lists must share the same shape/key layout.
    """
    # Closed months come straight from actuals.
    out = [r for r in ac_rows if r[ym_idx] <= LAST_ACTUAL_YM]
    # Future months: pick the first source that has data for that month.
    for ym in FY_MONTHS:
        if ym <= LAST_ACTUAL_YM:
            continue
        # Mes en curso (CUR_MTD_RR, 2026-11-30): real del 1 a ayer + RR por día del resto, sin caer al Forecast / Budget
        # (sumaría el mes dos veces). cur = (filas reales MTD, filas del RR de hoy a fin de mes).
        if cur is not None and CUR_MTD_RR and ym == CUR_MTD_RR["ym"]:
            out.extend(r for r in cur[0] if r[ym_idx] == ym)
            out.extend(r for r in cur[1] if r[ym_idx] == ym)
            continue
        for src in (rr_rows, fc_rows, bgt_rows):
            src_ym = [r for r in src if r[ym_idx] == ym]
            if src_ym:
                out.extend(src_ym)
                break
    return out


# ==============================================================================
# 4c) FORECAST from XLSX models  (API→MAY, HTML→MIN, WLs→B2B2C)
# ==============================================================================

# XLSX column names → METRIC_COLS. Most match already; only these differ.
_FC_XLSX_RENAME = {
    "intercompany":        "intercompany_usd",
    "curency_hedge":       "currency_hedge",   # typo in the API "P&L RI" sheet
    "media_other_revenue": "media_revenue",
    "producto":            "produto",
    "fvm":                 "npv",
}


def _read_fc_xlsx(fname: str, sheet: str, month_col: str) -> pd.DataFrame:
    """Read a Forecast model sheet → df with a FY27 'ym' column and normalised metrics.
    month_col: 'mes_proyectado' (GD/emisión) or 'mes ri' (recognition, RI sheet).
    """
    df = pd.read_excel(os.path.join(FC_XLSX_DIR, fname), sheet_name=sheet, dtype=str)
    df.columns = [c.strip().lower() for c in df.columns]
    df = df.rename(columns=_FC_XLSX_RENAME)
    df["pais"] = _norm_pais(df["pais"])
    df["_m"] = pd.to_numeric(df[month_col], errors="coerce")
    df = df.dropna(subset=["_m"])
    df["ym"] = df["_m"].apply(_proy_ym)
    df = df[df["ym"].isin(FY_SET)]
    return df


def _fc_xlsx_b2b2c_rows(df: pd.DataFrame) -> list:
    """WLs model → rows [pais, partner, produto, ym, v0..v28, canal] (canal desde lob_canal)."""
    for c in METRIC_COLS:
        if c not in df.columns:
            df[c] = 0.0
    df = _to_numeric(df, METRIC_COLS)
    apply_pais_overrides(df)
    df["canal"] = _canal_de_lob(df["lob_canal"]) if "lob_canal" in df.columns else CANAL_ONLINE
    df = df.groupby(["pais", "partner", "produto", "ym", "canal"], as_index=False).agg(
        {c: "sum" for c in METRIC_COLS}
    )
    rows = []
    for _, row in df.iterrows():
        vals = [round(float(row.get(c, 0) or 0), 4) for c in METRIC_COLS]
        rows.append([row["pais"], row["partner"], row["produto"], row["ym"]] + vals + [row["canal"]])
    return append_rg_rows(rows, 4, METRIC_COLS)


def _fc_xlsx_b2b_rows(df: pd.DataFrame) -> list:
    """API / HTML model → rows [pais, produto, ym, v0..v28, viaje] (file is already per-channel)."""
    for c in METRIC_COLS:
        if c not in df.columns:
            df[c] = 0.0
    df["viaje"] = _viaje_col(df)
    df = _to_numeric(df, METRIC_COLS)
    df = df.groupby(["pais", "produto", "ym", "viaje"], as_index=False).agg(
        {c: "sum" for c in METRIC_COLS}
    )
    rows = []
    for _, row in df.iterrows():
        vals = [round(float(row.get(c, 0) or 0), 4) for c in METRIC_COLS]
        rows.append([row["pais"], row["produto"], row["ym"]] + vals + [row["viaje"]])
    return append_rg_rows(rows, 3, METRIC_COLS)


# ==============================================================================
# 5) DRIVE UPLOAD
# ==============================================================================

def _get_drive_service():
    import json as _json
    from pathlib import Path
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request
    from googleapiclient.discovery import build

    base       = Path(__file__).resolve().parent
    creds_file = base / "credentials_drive.json"
    token_file = base / "token_drive.json"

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

    clasprc = Path.home() / ".clasprc.json"
    tok = _json.loads(clasprc.read_text())["tokens"]["default"]
    expiry = datetime.utcfromtimestamp(tok["expiry_date"] / 1000)
    creds  = Credentials(
        token=tok["access_token"], refresh_token=tok["refresh_token"],
        token_uri="https://oauth2.googleapis.com/token",
        client_id=tok["client_id"], client_secret=tok["client_secret"],
        expiry=expiry,
    )
    if not creds.valid:
        creds.refresh(Request())
    return build("drive", "v3", credentials=creds)


def upload_to_drive(json_bytes: bytes, file_name: str = None):
    """Sube (o actualiza por nombre) file_name a la carpeta de Drive y lo publica en Ownia.
    Con MANAGERIAL_DRY_RUN_DIR lo deja en esa carpeta y no toca Drive ni Ownia."""
    file_name = file_name or JSON_FILE_NAME
    if DRY_RUN_DIR:
        Path(DRY_RUN_DIR).mkdir(parents=True, exist_ok=True)
        (Path(DRY_RUN_DIR) / file_name).write_bytes(json_bytes)
        print(f"  DRY RUN: {file_name} en {DRY_RUN_DIR} (no se sube)")
        return
    from googleapiclient.http import MediaInMemoryUpload
    import sys as _sys
    from pathlib import Path as _Path
    _sys.path.insert(0, str(_Path(__file__).resolve().parents[1] / "Ownia_B2B_Ecosystem" / "mirror"))
    from ownia_publish import DRIVE_FIELDS, publish_after_drive   # doble escritura Drive + Ownia
    service = _get_drive_service()
    media   = MediaInMemoryUpload(json_bytes, mimetype="application/json", resumable=False)
    results = service.files().list(
        q=f"name='{file_name}' and '{DRIVE_FOLDER_ID}' in parents and trashed=false",
        fields="files(id,name)",
    ).execute()
    existing = results.get("files", [])
    if existing:
        res = service.files().update(fileId=existing[0]["id"], media_body=media, fields=DRIVE_FIELDS).execute()
        print(f"  OK Drive: actualizado ({file_name})")
    else:
        res = service.files().create(
            body={"name": file_name, "parents": [DRIVE_FOLDER_ID]},
            media_body=media, fields=DRIVE_FIELDS,
        ).execute()
        print(f"  OK Drive: creado ({file_name})")
    publish_after_drive(res, json_bytes)


# ==============================================================================
# 5b) GRANO DIARIO → MENSUAL Y SEMANAL
# ==============================================================================

# Dimensiones de las queries de reales (en minúscula). Todo lo demás es métrica y se suma; `dia` se descarta.
_DIMS = {"mes", "anio_gd", "mes_gd", "anio_ri", "mes_ri", "pais", "productooriginal", "producto_original",
         "partner", "parent_channel", "viaje", "gateway", "tipo_producto", "lob", "lob_canal", "marca", "channel", "canal"}


def _sin_dia(df: pd.DataFrame) -> pd.DataFrame:
    """Suma los días: deja el df con el mismo grano que tenían las queries por mes (las filas por día de GD y RI ya
    venían separadas antes; en B2B2C un día por fila). Orders = count(distinct) por día: una transacción tiene una
    sola fecha de confirmación (B2B2C), y en GD/RI ya se sumaba por día igual que ahora."""
    dims = [c for c in df.columns if c.lower() in _DIMS]
    mets = [c for c in df.columns if c.lower() not in _DIMS and c.lower() != "dia"]
    d = df[dims + mets].copy()
    for c in mets:
        d[c] = pd.to_numeric(d[c], errors="coerce").fillna(0.0)
    return d.groupby(dims, as_index=False, dropna=False, sort=False)[mets].sum()


def _dia(df: pd.DataFrame) -> pd.Series:
    col = next(c for c in df.columns if c.lower() == "dia")
    return pd.to_datetime(df[col].astype(str).str[:10], format="%Y-%m-%d")


def _recortar_ly_mtd(df: pd.DataFrame, d0: date, d1: date) -> pd.DataFrame:
    """--mtd: el mes del LY queda solo del día 1 a d1 (mismo período que el MTD del año en curso)."""
    f = _dia(df)
    fuera = (f.dt.year == d0.year) & (f.dt.month == d0.month) & (f > pd.Timestamp(d1))
    return df[~fuera]


def _forecast_publicado():
    """Proyección del Forecast tomada del último _actuals_gestional.json de Drive: las filas de fc / fc_ri posteriores
    al corte (FC_ACTUAL_CUTOFF) son exactamente las de los modelos XLSX con que se armó (ver _stitch_forecast)."""
    from googleapiclient.http import MediaIoBaseDownload
    service = _get_drive_service()
    files = service.files().list(
        q=f"name='{JSON_FILE_NAME}' and '{DRIVE_FOLDER_ID}' in parents and trashed=false",
        fields="files(id,modifiedTime)").execute().get("files", [])
    if not files:
        sys.exit(f"No están los modelos XLSX ({FC_XLSX_DIR}) ni un {JSON_FILE_NAME} publicado en Drive para tomar el Forecast. NO se sube nada.")
    buf = io.BytesIO()
    dl = MediaIoBaseDownload(buf, service.files().get_media(fileId=files[0]["id"]))
    done = False
    while not done:
        _, done = dl.next_chunk()
    prev = json.loads(buf.getvalue().decode("utf-8"))
    if prev.get("metrics") != METRIC_COLS:
        sys.exit("El JSON publicado tiene otras métricas que este script: no se puede reusar su Forecast. Correr desde una PC con los XLSX.")
    post = lambda sec, key, i: [r for r in prev[sec].get(key, []) if r[i] > FC_ACTUAL_CUTOFF]
    src = prev.get("forecast_source") or "XLSX (JSON publicado)"
    print(f"  Forecast del JSON publicado el {files[0].get('modifiedTime', '?')[:10]} ({src})")
    _n = 4 + len(METRIC_COLS)   # filas B2B2C publicadas antes del canal (2026-11-17): van a Online, como el modelo WLs (todo B2B2C-ON)
    fc_b2b2c = [r if len(r) > _n else r + [CANAL_ONLINE] for r in post("b2b2c", "fc", 3)]
    return (fc_b2b2c, post("b2b_may", "fc", 2), post("b2b_may", "fc_ri", 2), post("b2b_min", "fc", 2), src)


# Semanal: semanas de lunes a domingo, solo completas (del inicio del FY al último domingo con datos). Filas iguales a
# las del mensual con ym = "<lunes>|<ym>": la semana que cruza dos meses queda en dos filas (el organic usa el TC de
# cada mes y la suma por ym concilia contra el mensual). LY = la misma semana del año anterior, 364 días antes.
LY_DIAS = 364
W_TO = YESTERDAY - timedelta(days=(YESTERDAY.weekday() + 1) % 7)   # último domingo con datos
_first_monday = ACTUALS_FROM - timedelta(days=ACTUALS_FROM.weekday())
WEEKS = [str(_first_monday + timedelta(days=7 * i)) for i in range(max((W_TO - _first_monday).days // 7 + 1, 0))]
WEEK_SET = set(WEEKS)
W_ALL_YM = {f"{y}-{m:02d}" for y in (_FY - 2, _FY - 1, _FY) for m in range(1, 13)}


def _con_semana(df: pd.DataFrame, d0: date, d1: date) -> pd.DataFrame:
    """Días de d0 a d1, con el lunes de su semana en `semana`."""
    f = _dia(df)
    m = (f >= pd.Timestamp(d0)) & (f <= pd.Timestamp(d1))
    out = df[m].copy()
    out["semana"] = (f[m] - pd.to_timedelta(f[m].dt.weekday, unit="D")).dt.strftime("%Y-%m-%d")
    return out


def _by_week(df: pd.DataFrame, build, i_ym: int, shift: int = 0, weeks: set = None) -> list:
    """Arma las filas semana por semana con el armador mensual; el ym queda "<lunes>|<ym>"."""
    out = []
    for wk, g in df.groupby("semana"):
        key = str(date.fromisoformat(wk) + timedelta(days=shift))
        if weeks is not None and key not in weeks:
            continue
        rows = build(g.drop(columns="semana"))
        for r in rows:
            r[i_ym] = f"{key}|{r[i_ym]}"
        out.extend(rows)
    return out


def _budget_by_week(df: pd.DataFrame, build, i_ym: int) -> list:
    df = df.copy()
    col = next(c for c in df.columns if c.lower() == "fecha")
    f = _parse_fecha_budget(df[col])
    keep = (f >= pd.Timestamp(ACTUALS_FROM)) & (f <= pd.Timestamp(W_TO))
    df, f = df[keep], f[keep]
    df["semana"] = (f - pd.to_timedelta(f.dt.weekday, unit="D")).dt.strftime("%Y-%m-%d")
    return _by_week(df, build, i_ym, weeks=WEEK_SET)


# Diario (2026-11-23, Diego): período "Día" del P&L Managerial. Mismo armado que el semanal, con el día en lugar del
# lunes: ym = "<día>|<ym>". Solo el mes anterior y el mes en curso hasta ayer (todo el FY por día pesa demasiado).
# LY = el mismo día de la semana del año anterior (364 días antes), como el semanal.
_prev_m = date(YESTERDAY.year, YESTERDAY.month, 1) - timedelta(days=1)
D_FROM = max(date(_prev_m.year, _prev_m.month, 1), ACTUALS_FROM)
DAYS = [str(D_FROM + timedelta(days=i)) for i in range(max((YESTERDAY - D_FROM).days + 1, 0))]
DAY_SET = set(DAYS)


def _con_dia(df: pd.DataFrame, d0: date, d1: date) -> pd.DataFrame:
    """Días de d0 a d1, con el día en `semana` (la columna que agrupa _by_week)."""
    f = _dia(df)
    m = (f >= pd.Timestamp(d0)) & (f <= pd.Timestamp(d1))
    out = df[m].copy()
    out["semana"] = f[m].dt.strftime("%Y-%m-%d")
    return out


def _budget_by_day(df: pd.DataFrame, build, i_ym: int) -> list:
    df = df.copy()
    col = next(c for c in df.columns if c.lower() == "fecha")
    f = _parse_fecha_budget(df[col])
    keep = (f >= pd.Timestamp(D_FROM)) & (f <= pd.Timestamp(YESTERDAY))
    df, f = df[keep], f[keep]
    df["semana"] = f.dt.strftime("%Y-%m-%d")
    return _by_week(df, build, i_ym, weeks=DAY_SET)


# ==============================================================================
# 6) MAIN
# ==============================================================================

# ── Actuals (grano diario) ────────────────────────────────────────────────────
# Las queries traen el día (`dia`): los reales del FY llegan hasta AYER aunque el mensual use solo los meses
# cerrados (los armadores filtran por CLOSED_SET), porque de los mismos datos sale el semanal (hasta el último
# domingo). Para el mensual se suman los días (`_sin_dia`), así el JSON mensual queda igual que con las queries
# por mes; los diarios (`*_d`) quedan para el semanal.
print("\n--- B2B2C ---")
df_b2b2c_d    = fetch(build_b2b2c_query(ACTUALS_FROM, YESTERDAY), "B2B2C actuals")
df_b2b2c_ly_d = fetch(build_b2b2c_query(LY_FETCH_FROM, LY_TO),   "B2B2C LY")   # + Ene–Mar (PRE_MONTHS y su LY)
# Apertura por tipo de producto (product_type): solo Actuals + LY de meses cerrados y PRE_MONTHS.
df_b2b2c_tp    = fetch(build_b2b2c_query(ACTUALS_FROM, YESTERDAY, by_tipo=True), "B2B2C actuals por tipo")
df_b2b2c_tp_ly = fetch(build_b2b2c_query(LY_FETCH_FROM, LY_TO, by_tipo=True),   "B2B2C LY por tipo")
# Split Hunting/Farming de la landing: mismo criterio que el Daily y los OKR (hunting_rules.py).
b2b2c_stage = hunting_rules.stage_map(fetch(hunting_rules.CARTERA_STAGE_QUERY, "Cartera stage"))
print(f"  hunting (New): {sorted(p for p, s in b2b2c_stage.items() if s == 'New')}")

print("\n--- B2B GD ---")
df_b2b_gd_d    = fetch(build_b2b_gd_query(ACTUALS_FROM, YESTERDAY), "B2B GD actuals")
df_b2b_gd_ly_d = fetch(build_b2b_gd_query(LY_FETCH_FROM, LY_TO),   "B2B GD LY")   # + Ene–Mar (PRE_MONTHS y su LY)

print("\n--- B2B RI ---")
df_b2b_ri_d = fetch(build_b2b_ri_query(ACTUALS_FROM, YESTERDAY), "B2B RI actuals")
# LY por RI (2026-11-30, Diego): con B2B por RI, el YoY comparaba el año en curso por RI contra el LY por GD (en API
# Hoteles RI = check-in, así que no son comparables). Esta query trae el LY y también Ene–Mar previos (PRE_MONTHS),
# que antes salían de una query aparte (PRE_FROM → LY_TO).
df_b2b_ri_ly_d = fetch(build_b2b_ri_query(LY_FETCH_FROM, LY_TO), "B2B RI LY")   # + Ene–Mar (PRE_MONTHS y su LY)

# --mtd: el LY del mes en curso es el mismo período del año anterior (del 1 al mismo día), no el mes completo.
# Con el grano diario alcanza con recortar los días del LY, solo en el mensual (el semanal compara semanas enteras).
_mtd_ly = lambda df: df
if MTD:
    _ly_from = date(int(MTD["ym"][:4]) - 1, int(MTD["ym"][5:]), 1)
    _ly_to   = date(_ly_from.year, _ly_from.month, MTD["dias"])
    print(f"[MTD] LY del {_ly_from} al {_ly_to}")
    _mtd_ly = lambda df: _recortar_ly_mtd(df, _ly_from, _ly_to)

df_b2b2c, df_b2b2c_ly = _sin_dia(df_b2b2c_d), _sin_dia(_mtd_ly(df_b2b2c_ly_d))
df_b2b2c_tp, df_b2b2c_tp_ly = _sin_dia(df_b2b2c_tp), _sin_dia(_mtd_ly(df_b2b2c_tp_ly))
df_b2b_gd, df_b2b_gd_ly = _sin_dia(df_b2b_gd_d), _sin_dia(_mtd_ly(df_b2b_gd_ly_d))
df_b2b_ri, df_b2b_ri_ly = _sin_dia(df_b2b_ri_d), _sin_dia(_mtd_ly(df_b2b_ri_ly_d))
df_b2b_ri_pre = df_b2b_ri_ly   # Ene–Mar previos al FY (filtrado por PRE_SET donde se usa)

# ── Budgets ───────────────────────────────────────────────────────────────────
print("\n--- Budgets ---")
df_b2b2c_budget  = fetch(B2B2C_BUDGET_QUERY,  "B2B2C budget")
# FVM de Viajes Naranja FY27 redistribuido (todavía no está en raw.b2b_budget_gd): mismo ajuste que el Daily,
# con la diferencia en white_labels_api para que la cascada cierre (Daily_Dashboard/budget_ajustes.py)
df_b2b2c_budget.columns = [c.lower().strip() for c in df_b2b2c_budget.columns]
aplicar_ajuste_fvm_naranja(df_b2b2c_budget, _parse_fecha_budget, cascada=True)
df_b2b_budget_gd = fetch(B2B_BUDGET_GD_QUERY, "B2B Budget GD")
df_b2b_budget_ri = fetch(B2B_BUDGET_RI_QUERY, "B2B Budget RI")

# ── Run Rate ──────────────────────────────────────────────────────────────────
print("\n--- Run Rate ---")
df_rr_b2b2c = fetch(B2B2C_RR_QUERY,  "B2B2C run rate")
df_rr_gd    = fetch(B2B_RR_GD_QUERY, "B2B run rate GD")
df_rr_ri    = fetch(B2B_RR_RI_QUERY, "B2B run rate RI")

# ── Forecast (XLSX models; datalake raw.b2bfc1_* is outdated) ─────────────────
# Sin la carpeta de los modelos (servidor de Ownia, o una PC sin el OneDrive de Control de Gestión) se reusa la
# proyección del último _actuals_gestional.json publicado: el Forecast es una foto por ronda y no cambia con los
# reales. Una ronda nueva se publica corriendo este script desde una PC con los XLSX.
if os.path.isdir(FC_XLSX_DIR):
    print("\n--- Forecast (XLSX models) ---")
    print(f"  Carpeta: {FC_XLSX_DIR}")
    fcraw_b2b2c  = _fc_xlsx_b2b2c_rows(_read_fc_xlsx("WLs - Modelo Forecast.xlsx",  "P&L",    "mes_proyectado"))
    fcraw_may    = _fc_xlsx_b2b_rows(  _read_fc_xlsx("API - Modelo Forecast.xlsx",  "P&L",    "mes_proyectado"))
    fcraw_may_ri = _fc_xlsx_b2b_rows(  _read_fc_xlsx("API - Modelo Forecast.xlsx",  "P&L RI", "mes ri"))
    fcraw_min    = _fc_xlsx_b2b_rows(  _read_fc_xlsx("HTML - Modelo Forecast.xlsx", "P&L",    "mes_proyectado"))
    FC_SOURCE    = f"XLSX {_planning_cfg.FORECAST_VERSION}"
else:
    print("\n--- Forecast (último JSON publicado: no está la carpeta de los modelos XLSX) ---")
    fcraw_b2b2c, fcraw_may, fcraw_may_ri, fcraw_min, FC_SOURCE = _forecast_publicado()
print(f"  WLs (b2b2c): {len(fcraw_b2b2c)}  API GD: {len(fcraw_may)}  API RI: {len(fcraw_may_ri)}  HTML GD: {len(fcraw_min)}")

# ── Mes en curso del baseline = real MTD + RR del resto del mes (2026-11-30, Diego) ──
# Sin --mtd el mes en curso del baseline (bl / bl_ri) era el RR del mes entero. Ahora es el real del 1 a ayer (las
# queries de reales ya llegan hasta ayer) + el RR distribuido por día (raw.b2brr_*, `fecha` diaria) de hoy a fin de
# mes. `ac`, `rr` y `actual_months` no cambian (el mes sigue abierto; el Goal Run Rate sigue siendo el mes entero).
# Con --mtd no aplica: ahí el mes en curso ya entra entero como real.
CUR_MTD_RR = None
if MTD is None and CURRENT_YM in FY_SET and CURRENT_YM > LAST_ACTUAL_YM:
    CUR_MTD_RR = {"ym": CURRENT_YM, "real_desde": str(_first_of_current),
                  "real_hasta": str(YESTERDAY) if TODAY.day > 1 else None, "rr_desde": str(TODAY)}
    print(f"[Mes en curso] {CURRENT_YM} del baseline = real {_first_of_current} -> {YESTERDAY} + RR por día desde {TODAY}")


def _rr_desde_hoy(df: pd.DataFrame) -> pd.DataFrame:
    """Filas del RR (raw.b2brr_*, por día) del mes en curso desde hoy."""
    col = next(c for c in df.columns if c.lower().strip() == "fecha")
    f = _parse_fecha_budget(df[col])
    return df[((f.dt.strftime("%Y-%m") == CURRENT_YM) & (f >= pd.Timestamp(TODAY))).values]


def _cur_b2b2c():
    if not CUR_MTD_RR:
        return None
    return (_build_b2b2c_rows(df_b2b2c, filter_set={CURRENT_YM}), _build_b2b2c_budget_rows(_rr_desde_hoy(df_rr_b2b2c)))


def _cur_b2b(df_real, year_col, month_col, canal, df_rr, lob):
    if not CUR_MTD_RR:
        return None
    return (_build_b2b_rows(df_real, year_col, month_col, channel_filter=canal, filter_set={CURRENT_YM}),
            _build_b2b_budget_rows(_rr_desde_hoy(df_rr), lob_filter=lob))


# ── Post-procesando ───────────────────────────────────────────────────────────
print("\n--- Post-procesando ---")

# Run rate rows (ym from `fecha`, already FY27)
rr_b2b2c  = _build_b2b2c_budget_rows(df_rr_b2b2c)
rr_may    = _build_b2b_budget_rows(df_rr_gd, lob_filter="B2B-MAY")
rr_may_ri = _build_b2b_budget_rows(df_rr_ri, lob_filter="B2B-MAY")
rr_min    = _build_b2b_budget_rows(df_rr_gd, lob_filter="B2B-MIN")
rr_min_ri = _build_b2b_budget_rows(df_rr_ri, lob_filter="B2B-MIN")

# B2B2C
ac_b2b2c  = _build_b2b2c_rows(df_b2b2c)                                             # actuals (closed)
ly_b2b2c  = _build_b2b2c_rows(df_b2b2c_ly, filter_set=LY_FULL_SET | PRE_LY_SET, ym_shift_years=1)
bgt_b2b2c = _build_b2b2c_budget_rows(df_b2b2c_budget)                               # budget (full FY)
bl_b2b2c  = _stitch_baseline(ac_b2b2c, rr_b2b2c, fcraw_b2b2c, bgt_b2b2c, ym_idx=3, cur=_cur_b2b2c())  # actuals→(MTD+RR)→RR→FC→bgt
fc_b2b2c  = _stitch_forecast(ac_b2b2c, fcraw_b2b2c, ym_idx=3)                       # goal: actuals≤Jun + FC

# B2B MAY (GD + RI basis)
ac_may     = _build_b2b_rows(df_b2b_gd, "anio_gd", "mes_gd", channel_filter="API")
ac_may_ri  = _build_b2b_rows(df_b2b_ri, "anio_ri", "mes_ri", channel_filter="API")
ly_may     = _build_b2b_rows(df_b2b_gd_ly, "anio_gd", "mes_gd", channel_filter="API",
                             filter_set=LY_FULL_SET | PRE_LY_SET, ym_shift_years=1)
ly_may_ri  = _build_b2b_rows(df_b2b_ri_ly, "anio_ri", "mes_ri", channel_filter="API",
                             filter_set=LY_FULL_SET | PRE_LY_SET, ym_shift_years=1)
bgt_may    = _build_b2b_budget_rows(df_b2b_budget_gd, lob_filter="B2B-MAY")
bgt_may_ri = _build_b2b_budget_rows(df_b2b_budget_ri, lob_filter="B2B-MAY")
bl_may     = _stitch_baseline(ac_may,    rr_may,    fcraw_may,    bgt_may,    ym_idx=2,
                               cur=_cur_b2b(df_b2b_gd, "anio_gd", "mes_gd", "API", df_rr_gd, "B2B-MAY"))
bl_may_ri  = _stitch_baseline(ac_may_ri, rr_may_ri, fcraw_may_ri, bgt_may_ri, ym_idx=2,
                               cur=_cur_b2b(df_b2b_ri, "anio_ri", "mes_ri", "API", df_rr_ri, "B2B-MAY"))
fc_may     = _stitch_forecast(ac_may,    fcraw_may,    ym_idx=2)
fc_may_ri  = _stitch_forecast(ac_may_ri, fcraw_may_ri, ym_idx=2)

# B2B MIN (GD + RI basis; RI de Agencias afiliadas = recognition_date, no check-in)
ac_min     = _build_b2b_rows(df_b2b_gd, "anio_gd", "mes_gd", channel_filter="Agencias afiliadas")
ac_min_ri  = _build_b2b_rows(df_b2b_ri, "anio_ri", "mes_ri", channel_filter="Agencias afiliadas")
ly_min  = _build_b2b_rows(df_b2b_gd_ly, "anio_gd", "mes_gd", channel_filter="Agencias afiliadas",
                          filter_set=LY_FULL_SET | PRE_LY_SET, ym_shift_years=1)
ly_min_ri = _build_b2b_rows(df_b2b_ri_ly, "anio_ri", "mes_ri", channel_filter="Agencias afiliadas",
                            filter_set=LY_FULL_SET | PRE_LY_SET, ym_shift_years=1)
bgt_min    = _build_b2b_budget_rows(df_b2b_budget_gd, lob_filter="B2B-MIN")
bgt_min_ri = _build_b2b_budget_rows(df_b2b_budget_ri, lob_filter="B2B-MIN")
# El modelo HTML no tiene solapa "P&L RI" → para el forecast del baseline RI se
# reusa la proyección GD (es proyección; no hay variante RI del forecast de MIN).
fcraw_min_ri = fcraw_min
bl_min     = _stitch_baseline(ac_min,    rr_min,    fcraw_min,    bgt_min,    ym_idx=2,
                               cur=_cur_b2b(df_b2b_gd, "anio_gd", "mes_gd", "Agencias afiliadas", df_rr_gd, "B2B-MIN"))
bl_min_ri  = _stitch_baseline(ac_min_ri, rr_min_ri, fcraw_min_ri, bgt_min_ri, ym_idx=2,
                               cur=_cur_b2b(df_b2b_ri, "anio_ri", "mes_ri", "Agencias afiliadas", df_rr_ri, "B2B-MIN"))
fc_min     = _stitch_forecast(ac_min,    fcraw_min,    ym_idx=2)
fc_min_ri  = _stitch_forecast(ac_min_ri, fcraw_min_ri, ym_idx=2)

# Hotels por gateway (filtro de la landing): solo Actuals y LY — Budget/RR/FC no abren por gateway.
# LY es base GD también en RI (igual que `ly`), y solo de los meses cerrados (la landing lo compara
# contra Actuals, no hay proyección por gateway) → JSON más liviano.
LY_CLOSED_SET = {f"{int(ym[:4]) - 1}-{ym[5:]}" for ym in CLOSED_SET}
gw = {}
for _sec, _canal in (("may", "API"), ("min", "Agencias afiliadas")):
    gw[_sec] = {
        "ac_gw":    _build_b2b_rows(df_b2b_gd, "anio_gd", "mes_gd", channel_filter=_canal, by_gateway=True)
                  + _build_b2b_rows(df_b2b_gd_ly, "anio_gd", "mes_gd", channel_filter=_canal,
                                    filter_set=PRE_SET, by_gateway=True),
        "ac_ri_gw": _build_b2b_rows(df_b2b_ri, "anio_ri", "mes_ri", channel_filter=_canal, by_gateway=True)
                  + _build_b2b_rows(df_b2b_ri_pre, "anio_ri", "mes_ri", channel_filter=_canal,
                                    filter_set=PRE_SET, by_gateway=True),
        "ly_gw":    _build_b2b_rows(df_b2b_gd_ly, "anio_gd", "mes_gd", channel_filter=_canal,
                                    filter_set=LY_CLOSED_SET | PRE_LY_SET, ym_shift_years=1, by_gateway=True),
    }

# B2B2C por tipo de producto y por millas (filtros de la landing): igual que gateway, solo Actuals y LY.
# ac_tp/ly_tp abren tipo × millas; ac_mi/ly_mi solo millas (de la query normal: Orders exactas).
tp_b2b2c = {
    "ac_tp": _build_b2b2c_rows(df_b2b2c_tp, by_tipo=True, by_millas=True)
           + _build_b2b2c_rows(df_b2b2c_tp_ly, filter_set=PRE_SET, by_tipo=True, by_millas=True),
    "ly_tp": _build_b2b2c_rows(df_b2b2c_tp_ly, filter_set=LY_CLOSED_SET | PRE_LY_SET,
                               ym_shift_years=1, by_tipo=True, by_millas=True),
    "ac_mi": _build_b2b2c_rows(df_b2b2c, by_millas=True)
           + _build_b2b2c_rows(df_b2b2c_ly, filter_set=PRE_SET, by_millas=True),
    "ly_mi": _build_b2b2c_rows(df_b2b2c_ly, filter_set=LY_CLOSED_SET | PRE_LY_SET,
                               ym_shift_years=1, by_millas=True),
}

# Meses previos al FY (PRE_MONTHS): Actuals al baseline (no a `ac`, ver definición de PRE_MONTHS).
pre = {
    "b2b2c":  _build_b2b2c_rows(df_b2b2c_ly, filter_set=PRE_SET),
    "may":    _build_b2b_rows(df_b2b_gd_ly,  "anio_gd", "mes_gd", channel_filter="API", filter_set=PRE_SET),
    "may_ri": _build_b2b_rows(df_b2b_ri_pre, "anio_ri", "mes_ri", channel_filter="API", filter_set=PRE_SET),
    "min":    _build_b2b_rows(df_b2b_gd_ly,  "anio_gd", "mes_gd", channel_filter="Agencias afiliadas", filter_set=PRE_SET),
    "min_ri": _build_b2b_rows(df_b2b_ri_pre, "anio_ri", "mes_ri", channel_filter="Agencias afiliadas", filter_set=PRE_SET),
}
bl_b2b2c  = pre["b2b2c"]  + bl_b2b2c
bl_may    = pre["may"]    + bl_may
bl_may_ri = pre["may_ri"] + bl_may_ri
bl_min    = pre["min"]    + bl_min
bl_min_ri = pre["min_ri"] + bl_min_ri

actual_months = sorted(CLOSED_SET)
print(f"  actual_months: {actual_months}  (last actual = {LAST_ACTUAL_YM})")
print(f"  b2b2c:   ac={len(ac_b2b2c):,}  rr={len(rr_b2b2c):,}  fc={len(fc_b2b2c):,}  bl={len(bl_b2b2c):,}  bgt={len(bgt_b2b2c):,}  ly={len(ly_b2b2c):,}")
print(f"  b2b_may: ac={len(ac_may):,}  ac_ri={len(ac_may_ri):,}  rr={len(rr_may):,}  fc={len(fc_may):,}  bl={len(bl_may):,}  bl_ri={len(bl_may_ri):,}  bgt={len(bgt_may):,}  bgt_ri={len(bgt_may_ri):,}  ly={len(ly_may):,}  ly_ri={len(ly_may_ri):,}")
print(f"  b2b_min: ac={len(ac_min):,}  ac_ri={len(ac_min_ri):,}  rr={len(rr_min):,}  rr_ri={len(rr_min_ri):,}  fc={len(fc_min):,}  fc_ri={len(fc_min_ri):,}  bl={len(bl_min):,}  bl_ri={len(bl_min_ri):,}  bgt={len(bgt_min):,}  bgt_ri={len(bgt_min_ri):,}  ly={len(ly_min):,}  ly_ri={len(ly_min_ri):,}")
for _sec in ("may", "min"):
    print(f"  b2b_{_sec} gateway (Hotels): " + "  ".join(f"{k}={len(v):,}" for k, v in gw[_sec].items()))
print("  b2b2c tipo de producto / millas: " + "  ".join(f"{k}={len(v):,}" for k, v in tp_b2b2c.items()))
print(f"  pre-FY {PRE_MONTHS}: " + "  ".join(f"{k}={len(v):,}" for k, v in pre.items()))

# El fetch() vacío ya corta la corrida, pero una query puede volver con FILAS y
# aun así faltarle un mes completo (ej. un join que no matcheó nada para ese
# mes puntual) — eso no lo detecta el guardrail de fetch(). Chequeo liviano,
# no bloqueante (WARN, no aborta): capaz de haber meses legítimamente en cero
# para algún escenario puntual, así que no vale la pena arriesgar un falso
# positivo que corte una corrida buena.
def _check_months_present(rows, ym_idx, label):
    present = {r[ym_idx] for r in rows}
    missing = [m for m in actual_months if m not in present]
    if missing:
        print(f"  [WARN] '{label}' no tiene ninguna fila para {missing} — revisar antes de confiar en la subida.")

_check_months_present(ac_b2b2c, 3, "ac_b2b2c")
_check_months_present(ac_may,   2, "ac_may")
_check_months_present(ac_min,   2, "ac_min")
# ac_tp / ly_tp salen de otra query: GB tiene que cerrar con ac + pre-FY / ly (aviso, no aborta)
def _gb(rows, ym_idx, yms):
    return sum(r[ym_idx + 2] for r in rows if r[ym_idx] in yms)   # gross_bookings = 2da métrica
for _lbl, _tp, _ref, _yms in (
        ("ac_tp", tp_b2b2c["ac_tp"], ac_b2b2c + pre["b2b2c"], CLOSED_SET | PRE_SET),
        ("ly_tp", tp_b2b2c["ly_tp"], ly_b2b2c, {f"{int(y[:4]) + 1}-{y[5:]}" for y in LY_CLOSED_SET | PRE_LY_SET}),
        ("ac_mi", tp_b2b2c["ac_mi"], ac_b2b2c + pre["b2b2c"], CLOSED_SET | PRE_SET),
        ("ly_mi", tp_b2b2c["ly_mi"], ly_b2b2c, {f"{int(y[:4]) + 1}-{y[5:]}" for y in LY_CLOSED_SET | PRE_LY_SET})):
    _a, _b = _gb(_tp, 3, _yms), _gb(_ref, 3, _yms)
    _ok = abs(_a - _b) <= 0.001 * max(abs(_b), 1)
    print(f"  {'OK' if _ok else '[WARN]'} {_lbl}: GB {_a:,.0f} vs {_b:,.0f}" + ("" if _ok else " — no cierra con la query normal"))
# El cierre de arriba no prueba el canje (Con + Sin suman el GB siempre): se controla el GB "Con millas"
# contra el gb_millas que devolvió la query, y se imprime el % por partner para revisarlo a ojo.
def _gb_millas_raw(df, yms):
    d = df.copy(); d.columns = [c.lower() for c in d.columns]
    return pd.to_numeric(d.loc[d["mes"].isin(yms), "gb_millas"], errors="coerce").fillna(0).sum()
_con = sum(r[5] for r in tp_b2b2c["ac_mi"] if r[33] == MILLAS_CON)
_raw = _gb_millas_raw(df_b2b2c, CLOSED_SET) + _gb_millas_raw(df_b2b2c_ly, PRE_SET)
print(f"  {'OK' if abs(_con - _raw) <= 1 else '[WARN]'} GB con millas (ac_mi): {_con:,.0f} vs query {_raw:,.0f}")
_pp = {}
for r in tp_b2b2c["ac_mi"]:
    _pp.setdefault(r[1], [0.0, 0.0])
    _pp[r[1]][0] += r[5]
    if r[33] == MILLAS_CON: _pp[r[1]][1] += r[5]
print("  % GB con millas por partner (top 8): " + ", ".join(
    f"{k} {v[1] / v[0]:.0%}" for k, v in sorted(_pp.items(), key=lambda kv: -kv[1][1])[:8] if v[0]))
for _k, _rows in pre.items():
    _missing = sorted(PRE_SET - {r[3 if _k == "b2b2c" else 2] for r in _rows})
    if _missing:
        print(f"  [WARN] pre-FY '{_k}' no tiene ninguna fila para {_missing}.")

output = {
    "updated_at":    datetime.now().isoformat(timespec="seconds"),
    "actuals_from":  str(ACTUALS_FROM),
    "actuals_to":    str(ACTUALS_TO),
    "actual_months": actual_months,
    "last_actual_ym": LAST_CLOSED_YM,   # último mes cerrado (corte de okr_builder.py); con --mtd el mes en curso va en "mtd"
    "mtd":           MTD,
    "mes_en_curso":  CUR_MTD_RR,   # mes en curso del baseline = real MTD + RR por día (None con --mtd o fuera del FY)
    "months":        FY_MONTHS,
    "pre_months":    PRE_MONTHS,    # Ene–Mar previos al FY: solo en bl/bl_ri, ly, *_gw y *_tp (no en ac)
    "metrics":       METRIC_COLS,
    "forecast_source": FC_SOURCE,   # de dónde salió la proyección del Forecast (XLSX, o reusada del JSON anterior)
    "b2b2c_stage":   b2b2c_stage,   # {partner lowercase: 'New'|'Existing'} — split Hunting/Farming (Codigo.js)
    "b2b2c": {
        "ac": ac_b2b2c, "ly": ly_b2b2c, "bgt": bgt_b2b2c,
        "rr": rr_b2b2c, "fc": fc_b2b2c, "bl": bl_b2b2c,
        **tp_b2b2c,
    },
    "b2b_may": {
        "ac": ac_may, "ac_ri": ac_may_ri, "ly": ly_may, "ly_ri": ly_may_ri,
        "bgt": bgt_may, "bgt_ri": bgt_may_ri,
        "rr": rr_may, "rr_ri": rr_may_ri, "fc": fc_may, "fc_ri": fc_may_ri,
        "bl": bl_may, "bl_ri": bl_may_ri,
        **gw["may"],
    },
    "b2b_min": {
        "ac": ac_min, "ac_ri": ac_min_ri, "ly": ly_min, "ly_ri": ly_min_ri,
        "bgt": bgt_min, "bgt_ri": bgt_min_ri,
        "rr": rr_min, "rr_ri": rr_min_ri, "fc": fc_min, "fc_ri": fc_min_ri,
        "bl": bl_min, "bl_ri": bl_min_ri,
        **gw["min"],
    },
}

json_bytes = json.dumps(output, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
size_kb    = len(json_bytes) / 1024
print(f"\n  JSON: {size_kb:.1f} KB")

print("\n--- Subiendo a Google Drive ---")
upload_to_drive(json_bytes)

# ── Semanal (de los mismos datos diarios) ─────────────────────────────────────
# Actuals, Budget y LY por semana; sin Forecast (los modelos son mensuales), tipo de producto, millas ni gateway.
print("\n--- Semanal ---")
if not WEEKS:
    print("  AVISO: todavía no hay semanas completas en este FY — no se arma el semanal.")
else:
    _LY_W0, _LY_W1 = ACTUALS_FROM - timedelta(days=LY_DIAS), W_TO - timedelta(days=LY_DIAS)
    print(f"  Semanas {WEEKS[0]} a {WEEKS[-1]} ({len(WEEKS)})  |  Actuals {ACTUALS_FROM} a {W_TO}  |  LY {_LY_W0} a {_LY_W1}")
    _w_c = lambda g: _build_b2b2c_rows(g, filter_set=W_ALL_YM)
    def _w_b(canal, y, m):
        return lambda g: _build_b2b_rows(g, y, m, channel_filter=canal, filter_set=W_ALL_YM)
    _wc, _wc_ly = _con_semana(df_b2b2c_d, ACTUALS_FROM, W_TO), _con_semana(df_b2b2c_ly_d, _LY_W0, _LY_W1)
    _wgd, _wgd_ly = _con_semana(df_b2b_gd_d, ACTUALS_FROM, W_TO), _con_semana(df_b2b_gd_ly_d, _LY_W0, _LY_W1)
    _wri = _con_semana(df_b2b_ri_d, ACTUALS_FROM, W_TO)
    def _w_section(canal, lob):
        return {
            "bl":     _by_week(_wgd, _w_b(canal, "anio_gd", "mes_gd"), 2),
            "bl_ri":  _by_week(_wri, _w_b(canal, "anio_ri", "mes_ri"), 2),
            "bgt":    _budget_by_week(df_b2b_budget_gd, lambda g: _build_b2b_budget_rows(g, lob_filter=lob), 2),
            "bgt_ri": _budget_by_week(df_b2b_budget_ri, lambda g: _build_b2b_budget_rows(g, lob_filter=lob), 2),
            "ly":     _by_week(_wgd_ly, _w_b(canal, "anio_gd", "mes_gd"), 2, shift=LY_DIAS, weeks=WEEK_SET),
        }
    weekly = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "weeks": WEEKS, "desde": str(ACTUALS_FROM), "hasta": str(W_TO), "ly_dias": LY_DIAS,
        "metrics": METRIC_COLS, "b2b2c_stage": b2b2c_stage,
        "b2b2c": {
            "bl":  _by_week(_wc, _w_c, 3),
            "bgt": _budget_by_week(df_b2b2c_budget, _build_b2b2c_budget_rows, 3),
            "ly":  _by_week(_wc_ly, _w_c, 3, shift=LY_DIAS, weeks=WEEK_SET),
        },
        "b2b_may": _w_section("API", "B2B-MAY"),
        "b2b_min": _w_section("Agencias afiliadas", "B2B-MIN"),
    }
    for _s in ("b2b2c", "b2b_may", "b2b_min"):
        print(f"  {_s}: " + ", ".join(f"{k} {len(v):,}" for k, v in weekly[_s].items()))

    # Control: las semanas de cada mes cerrado (entero antes del último domingo) suman lo mismo que el mensual.
    _I = {m: METRIC_COLS.index(m) for m in ("gross_bookings", "net_revenue", "npv")}
    def _tot(rows, off, iym, semanal):
        t = {}
        for r in rows:
            if r[0] == "RG":
                continue
            d = t.setdefault(r[iym].split("|")[1] if semanal else r[iym], dict.fromkeys(_I, 0.0))
            for m, i in _I.items():
                d[m] += r[off + i] or 0
        return t
    _closed_w = [ym for ym in sorted(CLOSED_SET) if ym <= LAST_CLOSED_YM
                 and date(int(ym[:4]) + (ym[5:] == "12"), int(ym[5:]) % 12 + 1, 1) - timedelta(days=1) <= W_TO]
    _fallas, _max = [], 0.0
    for sec, kw, km, off, iym in [("b2b2c", "bl", "ac", 4, 3), ("b2b_may", "bl", "ac", 3, 2), ("b2b_min", "bl", "ac", 3, 2),
                                  ("b2b_may", "bl_ri", "ac_ri", 3, 2), ("b2b_min", "bl_ri", "ac_ri", 3, 2),
                                  ("b2b2c", "bgt", "bgt", 4, 3), ("b2b_may", "bgt", "bgt", 3, 2), ("b2b_min", "bgt", "bgt", 3, 2),
                                  ("b2b_may", "bgt_ri", "bgt_ri", 3, 2), ("b2b_min", "bgt_ri", "bgt_ri", 3, 2)]:
        w, m = _tot(weekly[sec][kw], off, iym, True), _tot(output[sec][km], off, iym, False)
        for ym in _closed_w:
            for met in _I:
                a, b = w.get(ym, {}).get(met, 0.0), m.get(ym, {}).get(met, 0.0)
                dif = abs(a - b) / abs(b) if abs(b) > 1 else abs(a - b)
                _max = max(_max, dif)
                if dif > 0.005 and abs(a - b) > 1000:
                    _fallas.append((sec, kw, ym, met, round(a), round(b), f"{dif:.2%}"))
    print(f"  Control semanal vs mensual: {len(_closed_w)} meses cerrados, desvío máximo {_max:.3%}, fuera de tolerancia: {len(_fallas)}")
    for _f in _fallas[:20]:
        print("  DIFIERE", _f)
    if _fallas:
        print(f"  AVISO: NO se sube {WEEKLY_JSON_FILE_NAME} (no cierra con el mensual) — queda el de la corrida anterior.")
    else:
        _wb = json.dumps(weekly, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        print(f"  JSON semanal: {len(_wb) / 1024:.1f} KB")
        upload_to_drive(_wb, WEEKLY_JSON_FILE_NAME)

# ── Diario (de los mismos datos diarios, 2026-11-23) ──────────────────────────
# Mes anterior + mes en curso hasta ayer. Mismas secciones que el semanal (Actuals, Budget, LY; sin Forecast).
print("\n--- Diario ---")
if not DAYS:
    print("  AVISO: no hay días para armar el diario.")
else:
    _LY_D0, _LY_D1 = D_FROM - timedelta(days=LY_DIAS), YESTERDAY - timedelta(days=LY_DIAS)
    print(f"  Días {DAYS[0]} a {DAYS[-1]} ({len(DAYS)})  |  LY {_LY_D0} a {_LY_D1}")
    _d_c = lambda g: _build_b2b2c_rows(g, filter_set=W_ALL_YM)
    def _d_b(canal, y, m):
        return lambda g: _build_b2b_rows(g, y, m, channel_filter=canal, filter_set=W_ALL_YM)
    _dc, _dc_ly = _con_dia(df_b2b2c_d, D_FROM, YESTERDAY), _con_dia(df_b2b2c_ly_d, _LY_D0, _LY_D1)
    _dgd, _dgd_ly = _con_dia(df_b2b_gd_d, D_FROM, YESTERDAY), _con_dia(df_b2b_gd_ly_d, _LY_D0, _LY_D1)
    _dri = _con_dia(df_b2b_ri_d, D_FROM, YESTERDAY)
    def _d_section(canal, lob):
        return {
            "bl":     _by_week(_dgd, _d_b(canal, "anio_gd", "mes_gd"), 2),
            "bl_ri":  _by_week(_dri, _d_b(canal, "anio_ri", "mes_ri"), 2),
            "bgt":    _budget_by_day(df_b2b_budget_gd, lambda g: _build_b2b_budget_rows(g, lob_filter=lob), 2),
            "bgt_ri": _budget_by_day(df_b2b_budget_ri, lambda g: _build_b2b_budget_rows(g, lob_filter=lob), 2),
            "ly":     _by_week(_dgd_ly, _d_b(canal, "anio_gd", "mes_gd"), 2, shift=LY_DIAS, weeks=DAY_SET),
        }
    daily = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "days": DAYS, "desde": str(D_FROM), "hasta": str(YESTERDAY), "ly_dias": LY_DIAS,
        "metrics": METRIC_COLS, "b2b2c_stage": b2b2c_stage,
        "b2b2c": {
            "bl":  _by_week(_dc, _d_c, 3),
            "bgt": _budget_by_day(df_b2b2c_budget, _build_b2b2c_budget_rows, 3),
            "ly":  _by_week(_dc_ly, _d_c, 3, shift=LY_DIAS, weeks=DAY_SET),
        },
        "b2b_may": _d_section("API", "B2B-MAY"),
        "b2b_min": _d_section("Agencias afiliadas", "B2B-MIN"),
    }
    for _s in ("b2b2c", "b2b_may", "b2b_min"):
        print(f"  {_s}: " + ", ".join(f"{k} {len(v):,}" for k, v in daily[_s].items()))

    # Control: los días de cada mes cerrado que entra entero suman lo mismo que el mensual.
    _I = {m: METRIC_COLS.index(m) for m in ("gross_bookings", "net_revenue", "npv")}
    def _tot_d(rows, off, iym, por_dia):
        t = {}
        for r in rows:
            if r[0] == "RG":
                continue
            d = t.setdefault(r[iym].split("|")[1] if por_dia else r[iym], dict.fromkeys(_I, 0.0))
            for m, i in _I.items():
                d[m] += r[off + i] or 0
        return t
    _closed_d = [ym for ym in sorted(CLOSED_SET) if ym <= LAST_CLOSED_YM and ym + "-01" >= str(D_FROM)]
    _fallas_d, _max_d = [], 0.0
    for sec, kd, km, off, iym in [("b2b2c", "bl", "ac", 4, 3), ("b2b_may", "bl", "ac", 3, 2), ("b2b_min", "bl", "ac", 3, 2),
                                  ("b2b_may", "bl_ri", "ac_ri", 3, 2), ("b2b_min", "bl_ri", "ac_ri", 3, 2),
                                  ("b2b2c", "bgt", "bgt", 4, 3), ("b2b_may", "bgt", "bgt", 3, 2), ("b2b_min", "bgt", "bgt", 3, 2),
                                  ("b2b_may", "bgt_ri", "bgt_ri", 3, 2), ("b2b_min", "bgt_ri", "bgt_ri", 3, 2)]:
        dd, mm = _tot_d(daily[sec][kd], off, iym, True), _tot_d(output[sec][km], off, iym, False)
        for ym in _closed_d:
            for met in _I:
                a, b = dd.get(ym, {}).get(met, 0.0), mm.get(ym, {}).get(met, 0.0)
                dif = abs(a - b) / abs(b) if abs(b) > 1 else abs(a - b)
                _max_d = max(_max_d, dif)
                if dif > 0.005 and abs(a - b) > 1000:
                    _fallas_d.append((sec, kd, ym, met, round(a), round(b), f"{dif:.2%}"))
    print(f"  Control diario vs mensual: {len(_closed_d)} meses cerrados, desvío máximo {_max_d:.3%}, fuera de tolerancia: {len(_fallas_d)}")
    for _f in _fallas_d[:20]:
        print("  DIFIERE", _f)
    if _fallas_d:
        print(f"  AVISO: NO se sube {DAILY_JSON_FILE_NAME} (no cierra con el mensual) — queda el de la corrida anterior.")
    else:
        _db = json.dumps(daily, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        print(f"  JSON diario: {len(_db) / 1024:.1f} KB")
        upload_to_drive(_db, DAILY_JSON_FILE_NAME)

print(f"\nOK Completado: {TODAY.strftime('%d-%m-%Y')}")
