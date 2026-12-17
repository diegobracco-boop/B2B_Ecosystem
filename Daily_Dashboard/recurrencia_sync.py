# -*- coding: utf-8 -*-
"""
recurrencia_sync.py
===================
Accelerate Recurrence (KR H2 B2B, solo canal HTML) para "Status KRs H2" del Daily B2B Tracker.

Corre contra el Datalake la copia del SQL de la card Metabase 171400 (recurrencia_alta_frecuencia.sql)
y sube recurrencia_b2b.json a la carpeta de Drive del Daily (la lee getRawRecurrencia() en Codigo.js).
daily_sync.py lo llama en cada corrida; este script sirve para actualizar SOLO este dato a mano:

    python recurrencia_sync.py              # query + sube a Drive
    python recurrencia_sync.py --no-upload  # solo query (muestra el resumen)
    python recurrencia_sync.py --out <carpeta>  # ademas deja los dos JSON en esa carpeta (validar en local)

Tambien arma recurrencia_agencias.json (detalle por agencia: semanas con compra de las ultimas 4 en tres cortes, KAM, pais,
GB por semana) para la pestania Recurrencia de HTML WORLD; ver build_recurrencia_agencias y recurrencia_agencias.sql.

Credenciales: Datalake en credenciales/.env.<usuario> (USER / PASSWORD), igual que daily_sync.py.
Drive: credentials_drive.json + token_drive.json si existen; si no, el token de clasp (~/.clasprc.json,
scope drive.file: puede crear el archivo y actualizar el que creó, no uno creado por otra persona).
"""
import io
import json
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd

BASE             = Path(__file__).resolve().parent
SQL_PATH         = BASE / "recurrencia_alta_frecuencia.sql"
DRIVE_FOLDER_ID  = "1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh"   # misma carpeta que los JSON del Daily
RECUR_FILE_NAME  = "recurrencia_b2b.json"
AGENCIAS_FILE_NAME = "recurrencia_agencias.json"
AGENCIAS_SQL_PATH  = BASE / "recurrencia_agencias.sql"
DESDE            = "2026-10"   # H2 FY27 en adelante (lo que muestra el Tracker)
TXT_COLS         = ["mes_comercial", "semana_desde", "semana_hasta", "fecha_foto", "estado", "pais"]
INT_COLS         = ["semana_del_mes", "semanas_del_mes", "es_cierre_mes", "mtd_frecuentes_vivas", "roll_frecuentes_vivas"]


def build_recurrencia(fetch) -> dict:
    """fetch(query, label) -> DataFrame (el de daily_sync.py o uno equivalente). Devuelve el payload del JSON."""
    df = fetch(SQL_PATH.read_text(encoding="utf-8").strip().rstrip(";"), "Alta frecuencia semanal (card 171400)")
    df = df[TXT_COLS + INT_COLS].copy()
    for c in TXT_COLS:
        df[c] = df[c].fillna("").astype(str)
    df["mes_comercial"] = df["mes_comercial"].str[:7]
    for c in INT_COLS:
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0).astype(int)
    df = df[df["mes_comercial"] >= DESDE]
    if df.empty:
        raise RuntimeError(f"la query no devolvio filas desde {DESDE}")
    return {
        "meta": {"generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
                 "fuente": "copia de la card Metabase 171400 (recurrencia_alta_frecuencia.sql)"},
        "cols": list(df.columns),
        "rows": df.values.tolist(),
    }


# --- Detalle por agencia (pestania Recurrencia de HTML WORLD) ---------------------------------------------------------------
_PAIS_HW = {"Brasil": "Brasil", "Mexico": "México", "Colombia": "Colombia", "Argentina": "Argentina", "Chile": "Chile",
            "Peru": "Perú", "Other Countries": "Otros"}
_CORTES_ID = {3: "prev", 2: "ult", 1: "cur"}   # rn de la SQL -> id (anteultima cerrada, ultima cerrada, en curso)


def _sql_agencias() -> str:
    """Los CTE cal/sem/bo/ord/pais de la query de la card (tal cual) + la cola de recurrencia_agencias.sql."""
    base = SQL_PATH.read_text(encoding="utf-8")
    marca = "-- cada orden entra en el MTD de su mes"
    if marca not in base:
        raise RuntimeError("recurrencia_alta_frecuencia.sql cambio: no se encuentra el corte antes de 'det AS' (actualizar _sql_agencias)")
    return (base.split(marca)[0] + AGENCIAS_SQL_PATH.read_text(encoding="utf-8")).strip().rstrip(";")


def build_recurrencia_agencias(fetch, payload_main=None) -> dict:
    """fetch(query, label) -> DataFrame. Detalle por agencia de los tres ultimos cortes semanales. Si se pasa el payload de
    build_recurrencia, controla que las agencias frecuentes (>= 3 de 4 semanas) por pais y corte coincidan con su
    roll_frecuentes_vivas (meta.control); un desvio no corta: queda anotado y se avisa."""
    df = fetch(_sql_agencias(), "Recurrencia por agencia (cola de la card 171400)")
    df["tipo"] = df["tipo"].astype(str)
    cut = df[df["tipo"] == "C"].sort_values("a", ascending=False)   # rn 3, 2, 1 (mas viejo primero)
    if len(cut) != 3:
        raise RuntimeError(f"se esperaban 3 cortes y la query devolvio {len(cut)}")
    cortes = []
    for r in cut.itertuples(index=False):
        lunes = datetime.strptime(str(r.agencia_id)[:10], "%Y-%m-%d")
        cortes.append({"id": _CORTES_ID[int(r.a)], "semana_desde": str(r.agencia_id)[:10], "semana_hasta": str(r.kam)[:10],
                       "foto": str(r.director)[:10], "estado": str(r.pais), "mes_comercial": str(r.nombre)[:7],
                       "semana_del_mes": int(r.b), "semanas_del_mes": int(r.n),
                       "lunes_ventana": [(lunes + timedelta(days=7 * (i - 3))).strftime("%Y-%m-%d") for i in range(4)]})
    cur = datetime.strptime(cortes[-1]["semana_desde"], "%Y-%m-%d")
    semanas = [(cur + timedelta(days=7 * (i - 5))).strftime("%Y-%m-%d") for i in range(6)]   # sa 0..5

    masks: dict = {}
    for r in df[df["tipo"] == "M"].itertuples(index=False):
        m = masks.setdefault(str(r.agencia_id), [0, 0, 0])
        m[{3: 0, 2: 1, 1: 2}[int(r.a)]] |= 1 << (int(r.b) - 1)
    gbs: dict = {}
    for r in df[df["tipo"] == "G"].itertuples(index=False):
        g = gbs.setdefault(str(r.agencia_id), [0] * 6)
        if 0 <= int(r.b) <= 5:
            g[int(r.b)] = int(round(float(r.gb or 0)))
    rows = []
    for r in df[df["tipo"] == "A"].itertuples(index=False):
        aid = str(r.agencia_id)
        def _t(v, por_defecto):   # NULL del lake llega como None / NaN
            return por_defecto if v is None or (isinstance(v, float) and v != v) or not str(v).strip() else str(v).strip()
        rows.append([aid, _t(r.nombre, aid),
                     _PAIS_HW.get(str(r.pais), "Otros"), _t(r.kam, "SIN KAM"), _t(r.director, "Sin director"),
                     masks.get(aid, [0, 0, 0]), gbs.get(aid, [0] * 6)])
    rows.sort(key=lambda x: (x[2], x[3], x[0]))

    # Control contra el JSON de la card: frecuentes por corte y pais (nombres de la SQL)
    inv = {v: k for k, v in _PAIS_HW.items()}
    control = {"ok": None, "cortes": {}, "diferencias": []}
    mine: dict = {}
    for aid, _n, pais, _k, _d, m, _g in rows:
        for i, cid in enumerate(("prev", "ult", "cur")):
            if bin(m[i]).count("1") >= 3:
                mine.setdefault(cid, {}).setdefault(inv[pais], 0)
                mine[cid][inv[pais]] += 1
    for cid, v in mine.items():
        control["cortes"][cid] = {"total": sum(v.values()), "por_pais": v}
    if payload_main:
        d = pd.DataFrame(payload_main["rows"], columns=payload_main["cols"])
        for c in cortes:
            ref = d[d["semana_desde"] == c["semana_desde"]]
            if ref.empty:
                control["diferencias"].append(f"{c['id']}: la semana {c['semana_desde']} no esta en recurrencia_b2b.json")
                continue
            card = {p: int(v) for p, v in ref.groupby("pais")["roll_frecuentes_vivas"].sum().items()}
            for p in sorted(set(card) | set(mine.get(c["id"], {}))):
                if card.get(p, 0) != mine.get(c["id"], {}).get(p, 0):
                    control["diferencias"].append(f"{c['id']} {p}: agencias {mine.get(c['id'], {}).get(p, 0)} vs card {card.get(p, 0)}")
            control["cortes"][c["id"]]["card_total"] = sum(card.values())
        control["ok"] = not control["diferencias"]
        if not control["ok"]:
            print("  WARN recurrencia por agencia no cuadra con recurrencia_b2b.json: " + "; ".join(control["diferencias"][:6]))
    return {
        "meta": {"generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
                 "fuente": "cola de la card Metabase 171400 (recurrencia_agencias.sql); GB = bi_pnlop_fact_current_model, ordenes vivas hoy, fecha de reserva",
                 "control": control},
        "cortes": cortes, "semanas": semanas,
        "cols": ["agencia", "nombre", "pais", "kam", "director", "m", "gb"],
        "rows": rows,
    }


def drive_service():
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request
    from googleapiclient.discovery import build

    creds_file, token_file = BASE / "credentials_drive.json", BASE / "token_drive.json"
    if creds_file.exists():
        from google_auth_oauthlib.flow import InstalledAppFlow
        scopes = ["https://www.googleapis.com/auth/drive"]
        creds = Credentials.from_authorized_user_file(str(token_file), scopes) if token_file.exists() else None
        if not creds or not creds.valid:
            if creds and creds.expired and creds.refresh_token:
                creds.refresh(Request())
            else:
                creds = InstalledAppFlow.from_client_secrets_file(str(creds_file), scopes).run_local_server(port=0)
            token_file.write_text(creds.to_json())
        return build("drive", "v3", credentials=creds)

    tok = json.loads((Path.home() / ".clasprc.json").read_text())["tokens"]["default"]
    creds = Credentials(token=tok["access_token"], refresh_token=tok["refresh_token"],
                        token_uri="https://oauth2.googleapis.com/token",
                        client_id=tok["client_id"], client_secret=tok["client_secret"])
    creds.refresh(Request())
    return build("drive", "v3", credentials=creds)


def upload(payload: dict, service=None, file_name: str = RECUR_FILE_NAME) -> None:
    from googleapiclient.http import MediaIoBaseUpload
    import sys as _sys
    from pathlib import Path as _Path
    _sys.path.insert(0, str(_Path(__file__).resolve().parents[1] / "Ownia_B2B_Ecosystem" / "mirror"))
    from ownia_publish import DRIVE_FIELDS, publish_after_drive   # doble escritura Drive + Ownia

    service = service or drive_service()
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    media = MediaIoBaseUpload(io.BytesIO(body), mimetype="application/json", resumable=False)
    found = service.files().list(
        q=f"name='{file_name}' and '{DRIVE_FOLDER_ID}' in parents and trashed=false",
        fields="files(id)").execute().get("files", [])
    if found:
        res = service.files().update(fileId=found[0]["id"], media_body=media, fields=DRIVE_FIELDS).execute()
        print(f"  OK Drive: actualizado {file_name}")
    else:
        res = service.files().create(body={"name": file_name, "parents": [DRIVE_FOLDER_ID]},
                                     media_body=media, fields=DRIVE_FIELDS).execute()
        print(f"  OK Drive: creado {file_name}")
    publish_after_drive(res, body)


def _fetch_standalone(query: str, label: str) -> pd.DataFrame:
    import warnings
    from dotenv import load_dotenv

    load_dotenv(BASE.parent / "credenciales" / f".env.{os.environ.get('USERNAME', '').lower()}")
    if not os.getenv("PASSWORD"):
        raise SystemExit("Falta PASSWORD en credenciales/.env.<usuario>")
    print(f"  > {label} ...")
    if os.getenv("DATALAKE_HOST"):   # sin ODBC: Trino por HTTPS (mismo usuario y password)
        from trino.dbapi import connect
        from trino.auth import BasicAuthentication
        con = connect(host=os.getenv("DATALAKE_HOST"), port=443, http_scheme="https", user=os.getenv("USER"),
                      auth=BasicAuthentication(os.getenv("USER"), os.getenv("PASSWORD")), catalog="data")
    else:
        import pyodbc
        con = pyodbc.connect(f"DSN=DataLake Treasure ODBC;UID={os.getenv('USER')};PWD={os.getenv('PASSWORD')};",
                             autocommit=True)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            return pd.read_sql(query, con)
    finally:
        con.close()


if __name__ == "__main__":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    p = build_recurrencia(_fetch_standalone)
    df = pd.DataFrame(p["rows"], columns=p["cols"])
    print(f"  OK: {len(df):,} filas ({df['mes_comercial'].min()} -> {df['mes_comercial'].max()})")
    print(df.groupby(["mes_comercial", "semana_del_mes", "estado"])[["mtd_frecuentes_vivas", "roll_frecuentes_vivas"]].sum().to_string())
    pa = build_recurrencia_agencias(_fetch_standalone, p)
    print(f"  OK: {len(pa['rows']):,} agencias en {AGENCIAS_FILE_NAME}; control vs card: {pa['meta']['control']['ok']} {pa['meta']['control']['cortes']}")
    if "--out" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--out") + 1])
        out.mkdir(parents=True, exist_ok=True)
        for nombre, pay in ((RECUR_FILE_NAME, p), (AGENCIAS_FILE_NAME, pa)):
            (out / nombre).write_text(json.dumps(pay, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print(f"  OK: {out / nombre} ({(out / nombre).stat().st_size / 1e6:.2f} MB)")
    if "--no-upload" not in sys.argv:
        upload(p)
        upload(pa, file_name=AGENCIAS_FILE_NAME)
