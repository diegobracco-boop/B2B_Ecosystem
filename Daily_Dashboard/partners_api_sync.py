# -*- coding: utf-8 -*-
"""
partners_api_sync.py
====================
KR "Accelerate Hunting Partners API" (H2 FY27, KR Global B2B API): cantidad de partners API que operan en el mes.

Definicion (2026-10-27, Diego):
  - Solo canal API (parent_channel = 'API'); las agencias afiliadas quedan afuera (ya no hay reparto entre canales).
  - Un partner cuenta UNA vez por mes: se agrupan sus codigos por agency_group_code de la cartera B2B (misma logica que la pregunta
    de Metabase 148050 "B2B Cartera Agencias Actual": raw.cartera_b2b_v1, sin tests, COALESCE(group_code, agency_code)) y se cuentan
    los grupos con al menos un producto NO cancelado (Confirmado o Activo) reservado en el mes.
    Desde 2026-11-24 (antonella.difranco): antes se agrupaba por nombre_final del Excel Diccionario_partners_api.xlsx del SharePoint,
    que el servidor de Ownia ("Actualizar reales") no puede leer. Con la cartera el conteo baja (22/10-20/11: 524 -> 483) porque la
    cartera junta en un grupo codigos que el Excel contaba por separado (p. ej. Welcomebeds, Zumata/Rakuten).
  - Los codigos que no estan en la cartera cuentan como partner propio (con el codigo como nombre) y se avisan (sin_cartera).
  - Pais: el de la venta (country_code); PAIS_FORZADO fuerza los partners de Paraguay (misma lista que daily_sync.py) y KUALITY.
  - Fecha = booking_date (fecha de reserva), igual que la query del Excel de agencias (Metabase 88479).

Congelado (el estado de las ordenes muta con el tiempo: se cancelan despues):
  - El valor de un mes se congela el primer dia habil del mes siguiente y NO se vuelve a tocar (partners_api_snapshots.json en la carpeta
    de Drive del Daily; solo se agregan meses nuevos). daily_sync.py lo llama en cada corrida: congela el mes anterior la primera vez que
    corre un dia habil (lunes a viernes) de los primeros 7 dias del mes. Si no pudo (esa semana no corrio), AVISA y se congela a mano:
        python partners_api_sync.py --freeze 2026-10
  - Mientras el mes no esta congelado el KR muestra "ultimos 30 dias" (movil): partners distintos con reservas no canceladas entre hoy-30 y ayer,
    recalculado en cada corrida.
  - Solo se congelan meses desde 2026-10 (DESDE): H1 y septiembre no se tocan.

Uso suelto:
    python partners_api_sync.py --validate 2026-09     # cuenta un mes y lo imprime (sin tocar Drive)
    python partners_api_sync.py --rolling              # cuenta los ultimos 30 dias (sin tocar Drive)
    python partners_api_sync.py --freeze 2026-10       # congela un mes a mano en Drive (falla si ya esta congelado)
    python partners_api_sync.py --publish              # lo mismo que hace daily_sync.py en cada corrida (congela si toca + rolling) y sube a Drive
                                                       # (JSON + Excel "clientes del KR", grow_api_global_clients_ultimos_30_dias.xlsx, siempre el mismo archivo)
    python partners_api_sync.py --xlsx                 # arma ese Excel con el JSON de Drive y lo deja en la carpeta actual (no toca Drive)
"""
import io
import json
import os
import sys
from calendar import monthrange
from datetime import date, datetime, timedelta
from pathlib import Path

import pandas as pd

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE.parent / "Inputs_Planning_PnL"))   # recurrencia_sync (uso suelto) importa pnl_common

SNAPSHOT_FILE_NAME = "partners_api_snapshots.json"
AGRUPACION = "agency_group_code de raw.cartera_b2b_v1 (Metabase 148050 B2B Cartera Agencias Actual)"
DESDE = "2026-10"          # primer mes que se congela
FREEZE_MAX_DAY = 7         # el congelado automatico solo corre en los primeros 7 dias del mes
ROLLING_DAYS = 30

PAIS_NOMBRE = {"AR": "Argentina", "BR": "Brasil", "CL": "Chile", "CO": "Colombia", "EC": "Ecuador", "MX": "Mexico",
               "PE": "Peru", "UY": "Uruguay", "PY": "Paraguay", "OT": "Globales"}

# Pais forzado por codigo (era la hoja Paises del Excel). Paraguay = misma lista que _B2B_GROUP_DIMS de daily_sync.py;
# AP13248 (KUALITY) y AP13422 operan para Chile.
PAIS_FORZADO = {c: "PY" for c in ("AP12142", "AP12961", "AP12767", "AP12539", "AP12792", "AP12149", "AP12148",
                                  "AG00015606", "AP13029", "AP13030", "AP13091", "AP13104", "AG00015611")}
PAIS_FORZADO.update({"AP13248": "CL", "AP13422": "CL"})

# Misma poblacion que la query del Excel de agencias (Metabase 88479): ventas reconocidas B2B por fecha de reserva, solo API.
# Se omiten los joins a charges / pricing de la query original: no filtran, solo repiten filas y aca se cuentan partners distintos.
# cartera = Metabase 148050 "B2B Cartera Agencias Actual" (una fila por agency_code, sin tests).
SQL = """
WITH cartera AS (
    SELECT c.agency_code,
           max(coalesce(c.group_code, c.agency_code)) AS agency_group_code,
           max(coalesce(c.group_name, c.ag_name))     AS agency_group_name
    FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY agency_code ORDER BY director DESC) AS rn
          FROM raw.cartera_b2b_v1
          WHERE ag_name NOT LIKE '%Test%' AND kam NOT LIKE '%test%' AND kam NOT LIKE '%TEST%'
            AND agency_code <> 'agency_code' AND agency_code <> '') c
    WHERE rn = 1
    GROUP BY 1
),
ventas AS (
    SELECT date_format(fv.booking_date, '%Y-%m')                                            AS ym,
           if(fv.country_code in ('AR','CO','EC','PE','BR','CL','MX','UY'), fv.country_code, 'OT') AS country,
           CASE WHEN length(fv.partner_id) > 0 THEN fv.partner_id ELSE fv.channel END       AS agency_code,
           fv.product_status                                                                AS product_status,
           fv.buy_type_code                                                                 AS buy_type,
           COUNT(*)                                                                         AS n
    FROM analytics.bi_sales_fact_sales_recognition fv
    LEFT JOIN analytics.bi_pnlop_fact_current_model pnl
           ON fv.product_id = pnl.product_id AND pnl.date_reservation_year_month > '2021-01'
    WHERE fv.booking_date >= DATE '{ini}' AND fv.booking_date < DATE '{fin_excl}'
      AND pnl.line_of_business = 'B2B'
      AND fv.partition_period > '2021-01'
      AND fv.parent_channel = 'API'
    GROUP BY 1, 2, 3, 4, 5
)
SELECT v.ym, v.country, v.agency_code, v.product_status, v.buy_type, v.n, c.agency_group_code, c.agency_group_name
FROM ventas v
LEFT JOIN cartera c ON TRIM(c.agency_code) = TRIM(v.agency_code)
"""


def contar(df):
    """df de SQL (ym, country, agency_code, product_status, n, agency_group_code, agency_group_name) ->
    {total, por_pais, partners, codigos, sin_cartera, detalle}. total = grupos de la cartera distintos con algun producto no cancelado
    (codigo fuera de la cartera = grupo propio); por_pais reparte la unidad de cada partner entre sus paises en proporcion a sus
    reservas, asi la suma por pais da el total."""
    d = df.copy()
    d["agency_code"] = d["agency_code"].astype(str).str.strip()
    d["n"] = pd.to_numeric(d["n"], errors="coerce").fillna(0)
    d = d[d["product_status"].astype(str).str.strip().str.lower() != "cancelado"]
    if d.empty:
        return {"total": 0.0, "por_pais": {}, "partners": 0, "codigos": 0, "sin_cartera": [], "hoteles_global": 0,
                "detalle_hg_cols": HG_COLS, "detalle_hg": []}
    gc = d["agency_group_code"].where(d["agency_group_code"].notna(), None)
    fuera = gc.isna() | (gc.astype(str).str.strip() == "")
    d["grupo"] = gc.astype(str).str.strip().where(~fuera, d["agency_code"])
    d["nombre_vis"] = (d["agency_group_name"].where(~fuera & d["agency_group_name"].notna(), d["agency_code"])
                       .astype(str).str.split().str.join(" "))
    d["pais"] = d["agency_code"].map(PAIS_FORZADO).fillna(d["country"]).map(lambda c: PAIS_NOMBRE.get(c, c))
    g = d.groupby(["grupo", "pais"], as_index=False)["n"].sum()
    g["peso"] = g["n"] / g.groupby("grupo")["n"].transform("sum")
    por_pais = g.groupby("pais")["peso"].sum().round(3).sort_values(ascending=False).to_dict()
    sin = sorted(d.loc[fuera, "agency_code"].unique())
    # Detalle por partner x pais (tabla "Partners por pais" del KR en el Tracker): nombre del grupo en la cartera (o el codigo si
    # no esta), reservas no canceladas, peso del partner en ese pais (la suma de pesos de un pais da su por_pais) y los codigos
    # agrupados. [nombre, pais, reservas, peso, "COD1,COD2"]
    vis = d.groupby("grupo")["nombre_vis"].first()
    cods = d.groupby(["grupo", "pais"])["agency_code"].agg(lambda s: ",".join(sorted(set(s))))
    detalle = [[vis[r.grupo], r.pais, int(r.n), round(float(r.peso), 3), cods[(r.grupo, r.pais)]]
               for r in g.sort_values(["pais", "n"], ascending=[True, False]).itertuples()]
    return {"total": float(g["grupo"].nunique()), "por_pais": por_pais, "partners": int(g["grupo"].nunique()),
            "codigos": int(d["agency_code"].nunique()), "sin_cartera": sin, "agrupacion": "cartera",
            "detalle_cols": ["partner", "pais", "reservas", "peso", "codigos"], "detalle": detalle,
            "hoteles_global": contar_hoteles_global(d),
            "detalle_hg_cols": HG_COLS, "detalle_hg": detalle_hoteles_global(d)}


# KR "Grow +44% API Global Clients Portfolio" del set NUEVO del KR Global B2B API (propuesta, 2026-11-25, antonella.difranco):
# "Buyer Agencies Hoteles API PoS Global" = partners (grupos de la cartera, misma agrupacion que el KR vigente) con al menos un
# producto de Hoteles no cancelado reservado en el periodo y vendido con PoS Global (country_code fuera de los paises abiertos = 'OT',
# despues de PAIS_FORZADO: los partners de Paraguay no cuentan). Cuenta entera (no se reparte entre paises como por_pais).
# Validado 2026-11-25: sep-26 = 130 y oct-26 = 136 (la slide del OKR dice baseline 139 en sep; la diferencia, ~7%, es la misma que dio
# pasar del Excel del SharePoint a la cartera: el 139 se armo probablemente con la agrupacion vieja).
def contar_hoteles_global(d):
    """d = filas ya filtradas sin canceladas, con columnas grupo y pais (nombre). None si la query no trae buy_type."""
    if "buy_type" not in d.columns:
        return None
    h = d[(d["buy_type"].astype(str).str.strip() == "Hoteles") & (d["pais"] == PAIS_NOMBRE["OT"])]
    return int(h["grupo"].nunique())


HG_COLS = ["cliente", "reservas", "codigos"]


def detalle_hoteles_global(d):
    """Los clientes que suman en hoteles_global (2026-12-11, pedido de antonella.difranco: bajada con nombre del KR Grow +44% API Global
    Clients Portfolio para poder revisarlo). Mismo filtro que contar_hoteles_global: una fila por grupo de la cartera (o codigo suelto si
    no esta) con reservas de Hoteles no canceladas con PoS Global. [nombre, reservas, "COD1,COD2"], de mas a menos reservas."""
    if "buy_type" not in d.columns:
        return None
    h = d[(d["buy_type"].astype(str).str.strip() == "Hoteles") & (d["pais"] == PAIS_NOMBRE["OT"])]
    if h.empty:
        return []
    g = h.groupby("grupo").agg(nombre=("nombre_vis", "first"), reservas=("n", "sum"),
                               codigos=("agency_code", lambda s: ",".join(sorted(set(s)))))
    g = g.sort_values(["reservas", "nombre"], ascending=[False, True])
    return [[r.nombre, int(r.reservas), r.codigos] for r in g.itertuples()]


def _mes_rango(ym):
    y, m = int(ym[:4]), int(ym[5:7])
    ini = date(y, m, 1)
    fin_excl = date(y, m, monthrange(y, m)[1]) + timedelta(days=1)
    return ini, fin_excl


def contar_mes(fetch, ym):
    ini, fin = _mes_rango(ym)
    df = fetch(SQL.format(ini=ini, fin_excl=fin).strip().rstrip(";"), f"Partners API {ym}")
    return contar(df)


def contar_rolling(fetch, hoy):
    ini, fin = hoy - timedelta(days=ROLLING_DAYS), hoy       # ultimos 30 dias cerrados: hoy-30 .. ayer
    df = fetch(SQL.format(ini=ini, fin_excl=fin).strip().rstrip(";"), f"Partners API ultimos {ROLLING_DAYS} dias")
    r = contar(df)
    r.update({"desde": str(ini), "hasta": str(fin - timedelta(days=1)), "calculado_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S")})
    return r


def _mes_anterior(hoy):
    u = hoy.replace(day=1) - timedelta(days=1)
    return f"{u.year}-{u.month:02d}"


def build_payload(fetch, prev, hoy=None):
    """Devuelve el JSON a publicar: los meses ya congelados SE CONSERVAN TAL CUAL (nunca se recalculan), se congela el mes anterior si
    corresponde y se recalcula el rolling de 30 dias."""
    hoy = hoy or date.today()
    prev = prev or {}
    meses = dict(prev.get("meses") or {})
    # Congela el mes anterior el primer dia habil; si esa ventana se pierde (o un mes quedo sin congelar, 2026-12-09: octubre y
    # noviembre se perdieron), se congela igual en la corrida siguiente, marcado "congelado_tarde", para no dejar el KR en blanco.
    en_ventana = hoy.weekday() < 5 and hoy.day <= FREEZE_MAX_DAY
    ultimo = _mes_anterior(hoy)
    y, m = int(DESDE[:4]), int(DESDE[5:7])
    while f"{y}-{m:02d}" <= ultimo:
        ym = f"{y}-{m:02d}"
        if ym not in meses:
            r = contar_mes(fetch, ym)
            tarde = not (en_ventana and ym == ultimo)
            r.update({"congelado_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"), "congelado_el": str(hoy)})
            if tarde:
                r["congelado_tarde"] = True
            meses[ym] = r
            print(f"  [Partners API] {ym} CONGELADO el {hoy}{' (tarde)' if tarde else ''}: {r['total']:.0f} partners ({r['codigos']} codigos, "
                  f"{len(r['sin_cartera'])} fuera de la cartera)")
        m += 1
        if m > 12:
            y, m = y + 1, 1
    # Meses congelados antes de que existiera "hoteles_global" (KR nuevo, 2026-11-25): se calcula UNA vez y se agrega solo ese campo;
    # el resto del mes congelado (total, por_pais, detalle del KR vigente) no se toca. Queda marcado con la fecha en que se calculo.
    # Idem con "detalle_hg" (los clientes con nombre detras de hoteles_global, 2026-12-11): se agrega UNA vez a los meses congelados que no
    # lo traen, recalculado hoy (el estado de las ordenes muta: detalle_hg_n guarda cuantos clientes dio ese recalculo, para compararlo con
    # el valor congelado). El valor congelado de hoteles_global no se toca.
    for ym_c in sorted(meses):
        if ym_c < DESDE:
            continue
        falta_n = meses[ym_c].get("hoteles_global") is None
        falta_d = "detalle_hg" not in meses[ym_c]
        if falta_n or falta_d:
            r = contar_mes(fetch, ym_c)
            upd = {}
            if falta_n:
                upd.update(hoteles_global=r.get("hoteles_global"), hoteles_global_calculado_el=str(hoy))
            if falta_d:
                upd.update(detalle_hg_cols=HG_COLS, detalle_hg=r.get("detalle_hg"), detalle_hg_n=r.get("hoteles_global"),
                           detalle_hg_calculado_el=str(hoy))
            meses[ym_c] = dict(meses[ym_c], **upd)
            print(f"  [Partners API] {ym_c} (congelado): agrego clientes hoteles PoS Global = {r.get('hoteles_global')} (calculado el {hoy})")
    roll = contar_rolling(fetch, hoy)
    sin = roll["sin_cartera"]
    print(f"  [Partners API] ultimos {ROLLING_DAYS} dias ({roll['desde']} .. {roll['hasta']}): {roll['total']:.0f} partners"
          f" · clientes hoteles PoS Global {roll.get('hoteles_global')}"
          + (f" · {len(sin)} codigos fuera de la cartera B2B (cuentan como partner propio): {sin[:6]}" if sin else ""))
    return {
        "meta": {"generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
                 "definicion": "partners API distintos (por grupo de la cartera B2B) con al menos un producto no cancelado reservado en el mes; congelado el primer dia habil del mes siguiente",
                 "agrupacion": AGRUPACION,
                 "agrupacion_desde": "2026-11-24 (antes: nombre_final de Diccionario_partners_api.xlsx; los meses congelados antes de esa fecha quedan con ese criterio)"},
        "meses": meses,
        "rolling30": roll,
    }


# ── Excel "clientes del KR" ────────────────────────────────────────────────────
# Mismo archivo que baja el boton "Descargar Excel" de "Ver clientes del KR" (Tracker, pestana KR Global B2B API; tracker.html
# _paHgDownload) para el periodo "Ultimos 30 dias" (el que abre por defecto y el del mes en curso). Se sube a Drive en cada
# corrida de "Actualizar reales" PISANDO el mismo archivo (un unico archivo, nombre fijo).
CLIENTES_XLSX_NAME = "grow_api_global_clients_ultimos_30_dias.xlsx"
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def build_clientes_xlsx(payload):
    """payload (el de build_payload) -> bytes del xlsx (hojas Clientes e Info), o None si no hay detalle por cliente del rolling."""
    import openpyxl
    from openpyxl.styles import Alignment, Font, PatternFill

    p = (payload or {}).get("rolling30") or {}
    detalle = p.get("detalle_hg")
    if not detalle:
        return None
    cols = p.get("detalle_hg_cols") or HG_COLS
    iN, iR, iC = cols.index("cliente"), cols.index("reservas"), cols.index("codigos")
    lista = sorted(detalle, key=lambda r: -(r[iR] or 0))   # igual que la tabla del Tracker: mas reservas primero

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Clientes"
    head_fill = PatternFill("solid", fgColor="4F46E5")
    ws.append(["#", "Cliente", "Códigos", "Reservas"])
    for c in ws[1]:
        c.font, c.fill = Font(bold=True, color="FFFFFF"), head_fill
    for i, r in enumerate(lista, 1):
        ws.append([i, r[iN], r[iC], int(r[iR] or 0)])
    tot = sum(int(r[iR] or 0) for r in lista)
    ws.append(["", "TOTAL (%d clientes)" % len(lista), "", tot])
    for c in ws[ws.max_row]:
        c.font = Font(bold=True)
    for row in ws.iter_rows(min_row=2, min_col=4, max_col=4):
        row[0].number_format = "#,##0"
        row[0].alignment = Alignment(horizontal="right")
    for letra, ancho in zip("ABCD", (6, 42, 40, 12)):
        ws.column_dimensions[letra].width = ancho
    ws.freeze_panes = "A2"

    rango = "%s → %s" % (p.get("desde"), p.get("hasta")) if p.get("desde") else ""
    info = [
        "KR Grow +44% API Global Clients Portfolio · clientes que cuentan",
        "Período: Últimos 30 días" + (" · " + rango if rango else ""),
        "Clientes en el KR: %s" % (p["hoteles_global"] if p.get("hoteles_global") is not None else "—"),
        "Cada cliente = grupo de la cartera B2B (Metabase 148050) con al menos 1 reserva de Hoteles no cancelada vendida con PoS Global, "
        "por fecha de reserva. Un código fuera de la cartera cuenta como cliente propio (se muestra el código).",
        "Reservas = reservas de Hoteles con PoS Global del cliente en el período.",
        "Archivo generado por Actualizar reales el %s (se pisa en cada corrida)." % (p.get("calculado_at") or datetime.now().strftime("%Y-%m-%dT%H:%M:%S")),
    ]
    wi = wb.create_sheet("Info")
    for t in info:
        wi.append([t])
    wi["A1"].font = Font(bold=True)
    wi.column_dimensions["A"].width = 120
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


# ── uso suelto ─────────────────────────────────────────────────────────────────

def _fetch_standalone(query, label):
    from recurrencia_sync import _fetch_standalone as f
    return f(query, label)


DRIVE_FOLDER_ID = "1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh"   # carpeta de los JSON del Daily


def _drive_download(svc):
    from googleapiclient.http import MediaIoBaseDownload
    q = f"name='{SNAPSHOT_FILE_NAME}' and '{DRIVE_FOLDER_ID}' in parents and trashed=false"
    f = svc.files().list(q=q, fields="files(id)").execute().get("files", [])
    if not f:
        return {}
    buf = io.BytesIO()
    dl = MediaIoBaseDownload(buf, svc.files().get_media(fileId=f[0]["id"]))
    done = False
    while not done:
        _, done = dl.next_chunk()
    return json.loads(buf.getvalue())


def _drive_upload(svc, payload):
    from googleapiclient.http import MediaInMemoryUpload
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    q = f"name='{SNAPSHOT_FILE_NAME}' and '{DRIVE_FOLDER_ID}' in parents and trashed=false"
    f = svc.files().list(q=q, fields="files(id)").execute().get("files", [])
    media = MediaInMemoryUpload(data, mimetype="application/json", resumable=False)
    if f:
        svc.files().update(fileId=f[0]["id"], media_body=media).execute()
    else:
        svc.files().create(body={"name": SNAPSHOT_FILE_NAME, "parents": [DRIVE_FOLDER_ID]}, media_body=media, fields="id").execute()
    print(f"  OK Drive: {SNAPSHOT_FILE_NAME} ({len(data) / 1024:.1f} KB)")


def _drive_upload_xlsx(svc, data):
    """Sube el xlsx PISANDO el mismo archivo (por nombre en la carpeta del Daily); si no existe, lo crea."""
    from googleapiclient.http import MediaInMemoryUpload
    q = f"name='{CLIENTES_XLSX_NAME}' and '{DRIVE_FOLDER_ID}' in parents and trashed=false"
    f = svc.files().list(q=q, fields="files(id)").execute().get("files", [])
    media = MediaInMemoryUpload(data, mimetype=XLSX_MIME, resumable=False)
    if f:
        svc.files().update(fileId=f[0]["id"], media_body=media).execute()
    else:
        svc.files().create(body={"name": CLIENTES_XLSX_NAME, "parents": [DRIVE_FOLDER_ID]}, media_body=media, fields="id").execute()
    print(f"  OK Drive: {CLIENTES_XLSX_NAME} ({len(data) / 1024:.1f} KB)")


if __name__ == "__main__":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    args = sys.argv[1:]
    if "--validate" in args:
        ym = args[args.index("--validate") + 1]
        r = contar_mes(_fetch_standalone, ym)
        print(f"\n{ym}: {r['total']:.0f} partners distintos · {r['codigos']} codigos · {len(r['sin_cartera'])} fuera de la cartera")
        print("por pais:", r["por_pais"])
        print("clientes hoteles PoS Global (KR nuevo Grow API Global Clients):", r.get("hoteles_global"))
        print("fuera de la cartera:", r["sin_cartera"][:20])
    elif "--publish" in args:
        from recurrencia_sync import drive_service
        svc = drive_service()
        payload = build_payload(_fetch_standalone, _drive_download(svc))
        if payload is not None:
            _drive_upload(svc, payload)
            xl = build_clientes_xlsx(payload)
            if xl:
                _drive_upload_xlsx(svc, xl)
    elif "--xlsx" in args:   # arma el Excel con el JSON que ya esta en Drive y lo guarda local (no toca Drive)
        from recurrencia_sync import drive_service
        xl = build_clientes_xlsx(_drive_download(drive_service()))
        if not xl:
            sys.exit("El JSON de Drive no trae detalle por cliente en rolling30")
        Path(CLIENTES_XLSX_NAME).write_bytes(xl)
        print(f"OK {CLIENTES_XLSX_NAME} ({len(xl) / 1024:.1f} KB)")
    elif "--rolling" in args:
        r = contar_rolling(_fetch_standalone, date.today())
        print(f"\nultimos {ROLLING_DAYS} dias ({r['desde']} .. {r['hasta']}): {r['total']:.0f} partners · por pais: {r['por_pais']}")
    elif "--freeze" in args:
        ym = args[args.index("--freeze") + 1]
        if ym < DESDE:
            sys.exit(f"Solo se congelan meses desde {DESDE}")
        from recurrencia_sync import drive_service
        svc = drive_service()
        prev = _drive_download(svc)
        if ym in (prev.get("meses") or {}):
            sys.exit(f"{ym} ya esta congelado ({prev['meses'][ym].get('congelado_el')}): no se vuelve a tocar")
        r = contar_mes(_fetch_standalone, ym)
        r.update({"congelado_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"), "congelado_el": str(date.today()) + " (a mano)"})
        prev.setdefault("meses", {})[ym] = r
        prev.setdefault("meta", {})["generated_at"] = datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
        _drive_upload(svc, prev)
        print(f"{ym} congelado: {r['total']:.0f} partners")
    else:
        print(__doc__)
