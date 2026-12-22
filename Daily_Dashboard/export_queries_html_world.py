# -*- coding: utf-8 -*-
"""
export_queries_html_world.py
============================
Modo query de HTML WORLD (Ownia_B2B_Ecosystem/html-world/src/QueryMode.tsx): exporta a html-world/public/queries.json la SQL REAL que
alimenta cada pestaña del tablero. Mismo criterio que el exportador del tablero de API (Dashboard_Managerial_B2B): las queries no se
escriben a mano, se piden a las funciones reales de los syncs con fechas de ejemplo (si una cambia, se cambia sola al re-exportar).

  html_world_sync.py   build_queries / build_venta_query / queries_venta / _jobs_producto / build_goal_query / kam_por_mes (+ constantes _Q_*)
  semanal_sync.py      q_compra / Q_CARTERA / Q_AFIL / q_b2c / q_conversion
  recurrencia_sync.py  SQL_PATH (card 171400) y _sql_agencias()
  embudo_b2b_sync.py   build_queries / query_pagos_semana (medios de pago del One Pager y de la pestaña 3)
  daily_sync.py        build_b2b_gd_query / build_b2b_ri_query / *_QUERY de budget, run rate y last run rate / _load_forecast_diario
                       (daily_sync.py corre queries al importarse: se leen sus definiciones como hace html_world_sync.py, con
                       industry_events_sync._defs_daily_sync(), que corta antes de la primera descarga)

NO se conecta al Datalake, no necesita credenciales ni DATALAKE_HOST, no sube nada. Uso:
  py export_queries_html_world.py [--out <archivo.json>]      (por defecto html-world/public/queries.json; después rebuildear el tablero)
Las fechas del JSON son de ejemplo: HASTA = ayer, y cada sync usa las suyas al correr. Correrlo de nuevo si cambia alguna query.
"""
import inspect
import json
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

BASE = Path(__file__).resolve().parent
OUT_DEFAULT = BASE.parent / "Ownia_B2B_Ecosystem" / "html-world" / "public" / "queries.json"


def _arg(nombre):
    a = sys.argv[1:]
    return a[a.index(nombre) + 1] if nombre in a else None


OUT = Path(_arg("--out")) if _arg("--out") else OUT_DEFAULT
sys.argv = sys.argv[:1]               # daily_sync.py lee sys.argv al cargarse
sys.path.insert(0, str(BASE))

import pandas as pd                    # noqa: E402
import industry_events_sync as _ies    # noqa: E402  (definiciones de daily_sync.py sin correr la sync)
import html_world_sync as hw           # noqa: E402
import semanal_sync as sem             # noqa: E402
import recurrencia_sync as rec         # noqa: E402
import embudo_b2b_sync as emb          # noqa: E402

ds = _ies._defs_daily_sync()
HASTA = ds["YESTERDAY"]                # corte de ejemplo: ayer (igual que la sync)

# ── detección de tablas ─────────────────────────────────────────────────────────
_RE_TABLA = re.compile(r"(?<![\w.])(?:data\.)?(lake|raw|analytics)\.([A-Za-z_][\w]*)", re.I)


def tablas(sql):
    sin_coment = re.sub(r"--[^\n]*", "", sql)
    return sorted({f"data.{m.group(1).lower()}.{m.group(2).lower()}" for m in _RE_TABLA.finditer(sin_coment)})


Q = {}
PEST = {k: [] for k in ("onepager", "semanal", "producto", "recurrencia", "comisiones", "venta", "agencias", "pagos", "quesevende", "kam", "copiloto")}


def add(qid, titulo, sql, script, funcion, json_, parametros, variantes=None, pestanas=()):
    sql = sql.strip().rstrip(";")
    if not sql:
        raise SystemExit(f"{qid}: SQL vacía")
    e = {"titulo": titulo, "tablas": tablas(sql), "script": script, "funcion": funcion, "json": json_, "parametros": parametros}
    if variantes:
        e["variantes"] = variantes
    e["sql"] = sql
    Q[qid] = e
    for p in pestanas:
        PEST[p].append(qid)


def _f(d):
    return str(d)


# ═══ daily_sync.py: bloques B2B del daily_b2b_data.json (One Pager, Semanal) ═══════════════════════════════════════════════════════
AF, YD, LF, LT = ds["ACTUALS_FROM"], ds["YESTERDAY"], ds["LY_FROM"], ds["LY_TO"]
D_NOTA = ("Trae todos los canales B2B (HTML, API, ...): el server se queda con parent_channel = 'Agencias afiliadas' (canal HTML). "
          f"Fechas de EJEMPLO (las de la corrida de hoy): actuals {AF} a {YD}, LY {LF} a {LT}; la sync usa 1/1 del año en curso hasta ayer.")
add("daily.b2b_gd", "B2B gestional (GD): GB, NR, FVM y órdenes por día",
    ds["build_b2b_gd_query"](AF, YD), "daily_sync.py", "build_b2b_gd_query", "daily_b2b_data.json → b2b_gd",
    f"Ventana actuals {AF} a {YD} (ejemplo). Fecha de reserva (gestion_date), línea de negocio B2B. " + D_NOTA,
    f"b2b_gd_ly = la misma query con LY_FROM..LY_TO ({LF} a {LT}); b2b_gd_ly_ext = LY_EXT_FROM..LY_EXT_TO (no entra al One Pager).",
    ("onepager", "semanal", "quesevende", "copiloto"))
add("daily.b2b_ri", "B2B reconocimiento (RI): GB, NR, FVM y órdenes por día",
    ds["build_b2b_ri_query"](AF, YD), "daily_sync.py", "build_b2b_ri_query", "daily_b2b_data.json → b2b_ri",
    f"Ventana actuals {AF} a {YD} (ejemplo). Fecha de reconocimiento (check-in para API Hoteles, recognition_date para el resto). " + D_NOTA,
    f"b2b_ri_ly = la misma query con LY_FROM..LY_TO ({LF} a {LT}). Para DS de API el RI se corrige con ri_ds_api_desde_gd (no aplica a HTML).",
    ("onepager", "quesevende"))
add("daily.b2b_budget_gd", "Budget B2B por fecha de reserva (GD)",
    ds["B2B_BUDGET_GD_QUERY"], "daily_sync.py", "B2B_BUDGET_GD_QUERY", "daily_b2b_data.json → b2b_budget_gd",
    "Sin fechas (tabla completa del FY). lob_canal IN ('B2B-MAY', 'B2B-MIN', 'API', 'HTML'); el One Pager usa el de parent_channel 'Agencias afiliadas'. "
    "Después del SELECT, daily_sync aplica clean_budget, aplicar_ajuste_fvm_naranja y agg_b2b_budget (ajustes en Python, no están en la SQL).",
    None, ("onepager", "semanal"))
add("daily.b2b_budget_ri", "Budget B2B por fecha de reconocimiento (RI)",
    ds["B2B_BUDGET_RI_QUERY"], "daily_sync.py", "B2B_BUDGET_RI_QUERY", "daily_b2b_data.json → b2b_budget_ri",
    "Sin fechas (tabla completa del FY). lob_canal IN ('B2B-MAY', 'B2B-MIN', 'API', 'HTML'). En Python: clean_budget + ri_ds_api_desde_gd + agg_b2b_budget.",
    None, ("onepager",))
add("daily.b2b_runrate_gd", "Run Rate B2B (GD)", ds["B2B_RR_GD_QUERY"], "daily_sync.py", "B2B_RR_GD_QUERY",
    "daily_b2b_data.json → b2b_runrate_gd", "Sin fechas (tabla completa). Alimenta la base 'gestión' del Copiloto (server/html-world-bases.js).",
    "RI: B2B_RR_RI_QUERY (mismo SELECT sobre raw.b2brr_ri).", ("copiloto",))
_cap = []


def _captura(q, label=None, retries=None):
    _cap.append(q)
    return pd.DataFrame()


_fetch_real = ds["fetch"]
ds["fetch"] = _captura                  # _load_forecast_diario arma su SQL adentro: se la pide sin ejecutarla
ds["_load_forecast_diario"]("gd")
ds["fetch"] = _fetch_real
add("daily.b2b_forecast_gd", "Forecast B2B (GD)", _cap[0], "daily_sync.py", "_load_forecast_diario",
    "daily_b2b_data.json → b2b_forecast_gd", "Sin fechas (tabla completa, salida de /distribucion-diaria). Alimenta la base 'gestión' del Copiloto.",
    "RI: el mismo SELECT sobre raw.b2bfc1_ri.", ("copiloto",))
add("daily.b2b_lastrunrate_gd", "Last Run Rate B2B (GD)", ds["B2B_LRR_GD_QUERY"], "daily_sync.py", "B2B_LRR_GD_QUERY",
    "daily_b2b_data.json → b2b_lastrunrate_gd", "Sin fechas (tabla completa). Alimenta la base 'gestión' del Copiloto.",
    "RI: B2B_LRR_RI_QUERY (raw.b2blrr_ri).", ("copiloto",))

# ═══ embudo_b2b_sync.py: medios de pago (One Pager semanal y pestaña 3) ═════════════════════════════════════════════════════════════
q_coh, q_ri_e, q_cos, q_pag, q_act, q_ag = emb.build_queries(ds["_B2B_PAIS_CASE"], str(HASTA))
EMB_P = f"hasta = {HASTA} (ejemplo: ayer), desde {emb.DESDE}. Solo HTML (parent_channel <> 'API'), base fecha de reserva (gestión), estado actual de la venta."
add("emb.pagos", "Medios de pago por mes de venta (HTML)", q_pag, "embudo_b2b_sync.py", "build_queries (q_pagos)", "embudo_b2b.json → pagos",
    EMB_P + " El medio se agrupa en server/embudo-b2b.js (medio()).", None, ("pagos",))
add("emb.pagos_semana", "Medios de pago por semana de venta (One Pager)", emb.query_pagos_semana(q_pag, str(HASTA)), "embudo_b2b_sync.py",
    "query_pagos_semana", "embudo_b2b.json → pagos_semana (endpoint /html-world/onepager-semanal)",
    f"Últimos {emb.SEMANAS_PAGOS_DIAS} días hasta {HASTA} (ejemplo), agrupado por lunes de la semana de venta. Alimenta también el Pareto de cancelación.",
    "Es q_pagos con la ventana semanal; no tiene opción de RI.", ("onepager",))

# ═══ html_world_sync.py: html_world.json (pestañas 2 a 5, Comisiones, Copiloto) ═════════════════════════════════════════════════════
qs = hw.build_queries(ds, hw.FY26_DESDE, HASTA)
qs27 = hw.build_queries(ds, max(hw.FY26_DESDE, hw.FY27_DESDE), HASTA)
HW_P = (f"Canal HTML (parent_channel = 'Agencias afiliadas'), base reconocimiento (fecha de RI del Daily). Fechas de EJEMPLO: {hw.FY26_DESDE} a {HASTA} "
        "(abr-25 hasta ayer); la sync trae FY26 y FY27 por separado y el corte cambia cada día.")
add("hw.agencias", "Agencias: GB, órdenes, NR, comisión y FVM por mes × país × agencia", qs["agencias"], "html_world_sync.py", "build_queries (agencias)",
    "html_world.json → agencias + cartera (Parquet hw_agencias, hw_cartera)",
    HW_P + " Las dos pestañas de agencias, KAMs y el Pareto salen de esta query; cartera = última foto de data.lake.cartera_b2b.",
    "La sync la corre dos veces (FY26: abr-25 a mar-26; FY27: abr-26 a ayer) y suma kam_mes en Python (ver hw.kam_fin_de_mes).",
    ("agencias", "kam", "copiloto"))
_cap2 = []


def _cap_kam(q, label=None):
    _cap2.append(q)
    return pd.DataFrame({"pd": [str(HASTA)]}) if len(_cap2) == 1 else None


hw.kam_por_mes(_cap_kam, [str(HASTA)[:7]])
add("hw.kam_particiones", "Fotos disponibles de la cartera (para el KAM de fin de mes)", _cap2[0], "html_world_sync.py", "kam_por_mes (1/2)",
    "html_world.json → agencias.kam_mes", "Sin fechas. Devuelve las particiones de data.lake.cartera_b2b; la sync elige la última de cada mes.",
    None, ("kam", "agencias"))
add("hw.kam_fin_de_mes", "KAM de cada agencia en la foto de fin de mes", _cap2[1], "html_world_sync.py", "kam_por_mes (2/2)",
    "html_world.json → agencias.kam_mes",
    f"Fecha de EJEMPLO: foto {HASTA}; la sync usa la foto de fin de cada mes del rango (abr-25 a ayer) en una lista DATE '...'.",
    "Va aparte de la query de agencias porque Trino corta el plan (QUERY_HAS_TOO_MANY_STAGES); el cruce se hace en Python.", ("kam", "agencias"))
add("com.agencias_prod", "Comisión por agencia × producto × componente de carrito (affiliates)", qs27["agencias_prod"], "html_world_sync.py",
    "build_queries (agencias_prod)", "html_world.json → agencias_prod (Parquet hw_agencias_prod; endpoint /html-world/comisiones)",
    HW_P.replace(f"{hw.FY26_DESDE} a {HASTA} (abr-25 hasta ayer)", f"{max(hw.FY26_DESDE, hw.FY27_DESDE)} a {HASTA} (abr-26 hasta ayer)")
    + " Solo FY27. comision = -SUM(channels_bo_product.net_commission_partner × conversion_rate) (negativa; el server la muestra en positivo).",
    None, ("comisiones",))
add("hw.productos", "Top hotel / aerolínea / actividad: GB y órdenes por mes × país", qs["productos"], "html_world_sync.py", "build_queries (productos)",
    "html_world.json → productos_top", HW_P + " La sync se queda con el Top 60 por tipo × país × año fiscal y suma el resto en 'Otros'.", None,
    ("quesevende", "copiloto"))
add("hw.rutas", "Top rutas de vuelo (origen-destino): GB y órdenes", qs["rutas"], "html_world_sync.py", "build_queries (rutas)",
    "html_world.json → productos_top (tipo 'ruta')", HW_P + " Solo vuelos; son los mismos vuelos que las aerolíneas (no sumar entre tipos).", None,
    ("quesevende", "copiloto"))
add("hw.aerolineas_nombre", "Nombre de cada código de aerolínea (Fenix)", hw._Q_CARRIERS, "html_world_sync.py", "_Q_CARRIERS",
    "html_world.json → productos_top (nombre 'COD · Nombre')", "Sin fechas. El mapa curado AIRLINES_NOMBRE de html_world_sync.py gana sobre Fenix.", None,
    ("quesevende",))
add("hw.cuotas", "Cuotas con tarjeta: GB y órdenes por mes × país", qs["cuotas"], "html_world_sync.py", "build_queries (cuotas)",
    "html_world.json → cuotas", HW_P + " cuotas = MAX(dues) de la transacción en mkt_users_fact_payments.", None, ("pagos", "copiloto"))
add("hw.medios", "Medios de pago (base reconocimiento): GB y órdenes por mes × país", qs["medios"], "html_world_sync.py", "build_queries (medios)",
    "html_world.json → medios_pago", HW_P + " Código crudo de channels_bo_product.payment_methods; la pestaña 3 usa emb.pagos (base reserva) como principal.",
    None, ("pagos", "copiloto"))
add("hw.destinos", "Destinos: GB, NR y FVM por mes × país × producto × ciudad destino (base gestión)", qs["destinos"], "html_world_sync.py",
    "build_queries (destinos)", "html_world.json → destinos + destinos_cat",
    HW_P.replace("base reconocimiento (fecha de RI del Daily)", "base GESTIÓN (fecha de reserva)") + " La sync se queda con las 300 ciudades con más GB ('~XX' = otras del país destino).",
    "Se corre por año fiscal (FY26 y FY27), igual que agencias.", ("quesevende", "copiloto"))

# ═══ html_world_sync.py: html_venta.json (pestaña 1 Venta) ═══════════════════════════════════════════════════════════════════════════
fv = hw.venta_fechas(HASTA)
qv = hw.queries_venta(ds, fv)
V_P = (f"Canal HTML (parent_channel = 'Agencias afiliadas'). Fechas de EJEMPLO con corte {HASTA}: mes en curso {fv['mtd_desde']} a {HASTA}, "
       f"mismo mes LY {fv['ly_mtd_desde']} a {fv['ly_hasta']}, año {fv['cy_desde']} a {HASTA}, año LY {fv['ly_desde']} a {fv['ly_hasta']}, "
       f"historia mensual {fv['hist_desde']} a {fv['hist_hasta']}.")
V_J = "html_venta.json → "
for v, vn in (("gd", "GD (fecha de reserva)"), ("ri", "RI (reconocimiento)")):
    add(f"hw.venta_daily_{v}", f"Venta diaria por país × producto × proveedor × destino, {vn}", qv[f"actuals_{v}_cy"], "html_world_sync.py",
        "queries_venta (actuals_*)", V_J + "daily.actuals", V_P + f" Ventana de esta query: {fv['cy_desde']} a {HASTA}.",
        f"Período LY (actuals_{v}_ly): la misma query con {fv['ly_desde']} a {fv['ly_hasta']}. En los Parquet se agrega la dimensión viaje.", ("venta",))
    add(f"hw.venta_agencia_dia_{v}", f"Venta del mes por día × agencia (con COI Brasil), {vn}", qv[f"agdia_{v}_cy"], "html_world_sync.py",
        "queries_venta (agdia_*)", V_J + "venta_mtd + daily_agencia", V_P + f" Ventana: mes en curso {fv['mtd_desde']} a {HASTA}.",
        f"Período LY (agdia_{v}_ly): la misma query con {fv['ly_mtd_desde']} a {fv['ly_hasta']}. La sync compacta a las 1.500 agencias con más GB (venta_mtd) y suma el resto en OTRAS|<kam>.",
        ("venta",))
    add(f"hw.venta_coi_{v}", f"COI + efecto financiero de Brasil por día, {vn}", qv[f"coi_{v}_cy"], "html_world_sync.py", "queries_venta (coi_*)",
        V_J + "ajustes.coi.dia", V_P + f" Solo Brasil. Ventana: {fv['cy_desde']} a {HASTA}.", f"Período LY (coi_{v}_ly): {fv['ly_desde']} a {fv['ly_hasta']}.", ("venta",))
    add(f"hw.venta_mensual_{v}", f"Historia mensual por agencia (con COI), {vn}", qv[f"mensual_{v}"], "html_world_sync.py", "queries_venta (mensual_*)",
        V_J + "venta_mensual + ajustes.coi.mes", V_P + f" Ventana: {fv['hist_desde']} a {fv['hist_hasta']}, piso de partición {date(fv['hist_desde'].year - 2, 1, 1)}.",
        "La sync se queda con las 300 agencias con más GB y suma el resto en OTRAS|<kam>; proveedor = top 10 + 'Otros proveedores'. Se baja en tandas (_fetch_reducido).",
        ("venta",))
add("hw.venta_rank_agencias", "Ranking de agencias por GB (para elegir el top)", qv["rank"], "html_world_sync.py", "queries_venta (rank)",
    V_J + "venta_mensual.meta.agencias_top", V_P + f" Ventana: {fv['ly_desde']} a {HASTA}.", None, ("venta",))
METAS = {"budget": "Budget", "runrate": "Run Rate", "forecast": "Forecast"}
for g, gn in METAS.items():
    add(f"hw.venta_meta_{g}", f"{gn} diario del canal HTML (B2B-MIN), GD", qv[f"meta_{g}_gd"], "html_world_sync.py", "build_goal_query",
        V_J + f"daily.metas.{g}", f"Sin fechas (tabla completa). lob_canal IN ('B2B-MIN', 'HTML'). Las columnas vienen como texto: TRY_CAST.",
        f"RI: la misma query sobre {hw.GOAL_TABLES[g].format(v='ri')}. COI Brasil de la meta (ajustes.coi_metas): build_goal_coi_query('{g}', vista).", ("venta",))
add("hw.venta_cartera", "Cartera de agencias (última foto)", hw._Q_CARTERA, "html_world_sync.py", "_Q_CARTERA", V_J + "venta_mtd / venta_mensual (maestro de agencias)",
    "Sin fechas (última partición).", None, ("venta", "producto"))
add("hw.venta_geo", "Provincia y ciudad de cada agencia", hw._Q_GEO, "html_world_sync.py", "_Q_GEO", V_J + "venta_mtd / venta_mensual (maestro de agencias)",
    "Sin fechas.", None, ("venta",))
add("hw.venta_cartera_v1", "Segmento, franquicia y grupo de la agencia", hw._Q_CARTERA_V1, "html_world_sync.py", "_Q_CARTERA_V1",
    V_J + "venta_mtd / venta_mensual (maestro de agencias)", "Sin fechas.", None, ("venta",))
add("hw.venta_conector", "Conector de cada agencia", hw._Q_CONECTOR, "html_world_sync.py", "_Q_CONECTOR", V_J + "venta_mtd / venta_mensual y Producto",
    "Sin fechas. Viene casi vacío para HTML.", None, ("venta", "producto"))

# ═══ html_world_sync.py: html_producto.json (pestaña Producto) ═══════════════════════════════════════════════════════════════════════
mp = hw.meses_producto(HASTA)
P_P = (f"Canal HTML. Fechas de EJEMPLO con corte {HASTA}: 'actual' = mes en curso {fv['mtd_desde']} a {HASTA} vs mismo tramo LY "
       f"{fv['ly_mtd_desde']} a {fv['ly_mtd_hasta']}; cada mes cerrado ({mp[0]['mes']} y {mp[1]['mes']}) = el mes completo vs el mismo mes LY.")
P_J = "html_producto.json → "
ventana = {"cy": (fv["mtd_desde"], HASTA), "ly": (fv["ly_mtd_desde"], fv["ly_mtd_hasta"])}
jobs = {}
for v in hw.VISTAS:
    for k, sql in hw._jobs_producto(ds, v, "cy", *ventana["cy"]).items():
        jobs[k] = sql
T_PROD = {"hoteles": "Hoteles", "vuelos": "Vuelos", "ds": "Destinos y servicios (actividades, traslados)", "otros": "Autos, Paquetes, Seguros y Alquileres"}
for v, vn in (("gd", "GD (fecha de reserva)"), ("ri", "RI (reconocimiento)")):
    for t, tn in T_PROD.items():
        add(f"hw.producto_{t}_{v}", f"Producto · {tn}, {vn}", jobs[f"{t}_{v}_cy"], "html_world_sync.py", "_jobs_producto",
            P_J + {"hoteles": "producto.json → hoteles", "vuelos": "producto.json → vuelos", "ds": "producto.json → ds", "otros": "producto.json → otros"}[t]
            + " (y producto_mes_N.json)", P_P + f" Ventana de esta query: {ventana['cy'][0]} a {ventana['cy'][1]}.",
            f"Período LY ({t}_{v}_ly): la misma query con {ventana['ly'][0]} a {ventana['ly'][1]}. Para cada mes cerrado se corre con las fechas del mes. "
            "La sync compacta por top (hoteles 400, cadenas 80, ciudades 150, agencias 500...) y suma el resto en filas 'Otros ...'.", ("producto",))
rk_win = (min([fv["ly_mtd_desde"], *[m["ly_desde"] for m in mp]]), HASTA)
RK = (("hoteles", hw._P_HOTEL, hw._W_HOTEL, "hoteles"), ("vuelos", hw._P_VUELO, hw._W_VUELO, "vuelos"), ("ds", hw._P_DS, hw._W_DS, "destinos y servicios"),
      ("otros", hw._P_GEN, hw._W_GEN, "autos, paquetes, seguros y alquileres"))
for k, dims, extra, nom in RK:
    add(f"hw.producto_ranking_{k}", f"Producto · ranking para elegir el top de {nom} (GD)", hw.build_venta_query(ds, "gd", *rk_win, dims=dims, por_fecha=False, where_extra=extra),
        "html_world_sync.py", "armar_producto (ranking)", P_J + "tops de producto.json / producto_mes_N.json",
        f"Ventana de EJEMPLO {rk_win[0]} a {rk_win[1]} (desde el 1/m del LY más viejo hasta el corte). Vista GD.",
        "Solo define qué hoteles / cadenas / rutas / aerolíneas / actividades quedan con nombre; el resto se agrupa en 'Otros'.", ("producto",))
# El ranking de agencias de armar_producto se arma inline (f-string): se replica el mismo texto y se verifica que la función real no haya cambiado.
_src = inspect.getsource(hw.armar_producto)
_frag = "SELECT COALESCE(NULLIF(TRIM(fh.partner_id), ''), '') AS partner_id, SUM(fh.gestion_gb) AS gb "
assert _frag in _src and "FROM data.analytics.bi_sales_fact_sales_recognition fh {_where_venta(ds, 'gd', desde_rank, corte)} GROUP BY 1" in _src, \
    "armar_producto cambió: actualizar el ranking de agencias de export_queries_html_world.py"
add("hw.producto_ranking_agencias", "Producto · ranking de agencias por GB (GD)",
    _frag + f"FROM data.analytics.bi_sales_fact_sales_recognition fh {hw._where_venta(ds, 'gd', rk_win[0], rk_win[1])} GROUP BY 1",
    "html_world_sync.py", "armar_producto (ranking agencias)", P_J + "top 500 agencias de producto.json", f"Ventana de EJEMPLO {rk_win[0]} a {rk_win[1]}.",
    "Única query armada dentro de armar_producto (no es función propia): el exportador usa el mismo texto y falla si armar_producto cambia.", ("producto",))
add("hw.producto_aerolineas_nombre", "Producto · nombre de cada código de aerolínea (Fenix)", hw._Q_CARRIERS, "html_world_sync.py", "_Q_CARRIERS",
    P_J + "producto.json → vuelos.aerolinea_nombre", "Sin fechas. El mapa curado AIRLINES_NOMBRE gana sobre Fenix.", None, ("producto",))

# ═══ semanal_sync.py (pestaña Semanal) ═══════════════════════════════════════════════════════════════════════════════════════════════
S_P = f"Desde {sem.DESDE} (lunes; piso de la serie, ya viene fijo en el script). Resultado por semana (lunes) y por mes × país."
add("semanal.compra", "Agencias con compra por semana y por mes (viva a la foto)", sem.q_compra(), "semanal_sync.py", "q_compra", "semanal_html.json → agencias_compra",
    S_P + " Misma base que la card de recurrencia (recurrencia_alta_frecuencia.sql: cal / sem / bo / ord / pais) y 'viva a la foto'.", None, ("semanal",))
add("semanal.cartera", "Agencias activas en cartera (foto de cada domingo / fin de mes)", sem.Q_CARTERA, "semanal_sync.py", "Q_CARTERA",
    "semanal_html.json → cartera", "Sin fechas: toma las fotos de domingo, de fin de mes y la última. Solo parent_channel AGENCY, status ACTIVE.", None, ("semanal",))
add("semanal.afiliaciones", "Afiliaciones: primera foto en que la agencia aparece ACTIVE", sem.Q_AFIL, "semanal_sync.py", "Q_AFIL",
    "semanal_html.json → afiliaciones", "Desde 2025-01-01. Antes de la primera foto (2025-08-19) se usa created_date.", None, ("semanal",))
add("semanal.b2c", "GB de B2C por semana y mes (para el Share D!)", sem.q_b2c(), "semanal_sync.py", "q_b2c", "semanal_html.json → b2c_gb",
    S_P + " Mismas tablas y filtros que fx_implicito_sync.py; con el GB HTML del Daily arma Share D! = HTML / (HTML + B2C).", None, ("semanal",))
add("semanal.conversion", "Búsquedas y bookings del portal HTML por semana y mes (Search y CVR)", sem.q_conversion(), "semanal_sync.py", "q_conversion", "semanal_html.json → search / conv_booking",
    "Desde " + str(sem.DESDE) + ". Solo canales hoteldo-html-* (b2b_fact_html_conversion); CVR = bookings / búsquedas.", None, ("semanal",))

# ═══ recurrencia_sync.py (pestaña Recurrencia y fila Alta Frecuencia del Semanal) ════════════════════════════════════════════════════════
add("rec.alta_frecuencia", "Agencias frecuentes vivas por semana comercial × país (card 171400)", rec.SQL_PATH.read_text(encoding="utf-8"), "recurrencia_sync.py",
    "build_recurrencia (recurrencia_alta_frecuencia.sql)", "recurrencia_b2b.json (endpoint /html-world/data → recurrencia.serie)",
    f"Sin fechas de entrada: el calendario comercial y la foto salen de la propia query (hoy). El script se queda con mes_comercial >= {rec.DESDE}.",
    "Copia de la card Metabase 171400. frecuente = compró en >= 3 de las últimas 4 semanas comerciales.", ("recurrencia", "semanal"))
add("rec.agencias", "Detalle por agencia de la recurrencia (3 cortes semanales)", rec._sql_agencias(), "recurrencia_sync.py", "build_recurrencia_agencias (_sql_agencias)",
    "recurrencia_agencias.json (endpoint /html-world/data → recurrencia.agencias)",
    "Sin fechas de entrada (cortes = las 3 últimas semanas comerciales a hoy). GB por agencia de las 6 semanas que cubren los 3 cortes.",
    "Los CTE cal / sem / bo / ord / pais son los de recurrencia_alta_frecuencia.sql (tal cual) + la cola de recurrencia_agencias.sql. "
    "Las metas (targets) del KR salen de la hoja Input_OKR del Sheet 'Input dashboard B2B+WLs', no de SQL.", ("recurrencia",))

# ═══ salida ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
for k, ids in PEST.items():
    PEST[k] = list(dict.fromkeys(ids))
out = {"generated_at": datetime.now().isoformat(timespec="seconds"), "cortes": {"hasta": str(HASTA)}, "queries": Q, "pestanas": PEST}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")

# ── controles ──
errs = []
for qid, e in Q.items():
    if not e["sql"].strip():
        errs.append(f"{qid}: sql vacía")
    for m in re.finditer(r"\{(?:desde|hasta|ds\[|[a-z_]+\})", e["sql"]):
        errs.append(f"{qid}: placeholder sin resolver {m.group(0)}")
for p, ids in PEST.items():
    if not ids:
        errs.append(f"pestaña {p}: sin queries")
    for i in ids:
        if i not in Q:
            errs.append(f"pestaña {p}: id inexistente {i}")
if errs:
    print("ERRORES:\n  " + "\n  ".join(errs))
    raise SystemExit(1)
print(f"OK: {len(Q)} queries, {OUT.stat().st_size / 1e3:.0f} KB -> {OUT}  (hasta {HASTA})")
for p, ids in PEST.items():
    print(f"  {p}: {', '.join(ids)}")
