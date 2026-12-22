# -*- coding: utf-8 -*-
"""
golive_sync.py
==============
Go-lives del KR "Grow +44% API Global Clients Portfolio" (set nuevo del KR Global B2B API), 2026-12-21, pedido de antonella.difranco.

El real del KR cuenta las agencias que YA compraron (partners_api_sync.py, hoteles_global). En la slide se muestran ademas las agencias
en go-live que todavia no compraron: "130 real, +6 go-live -> 136 = 80% de cumplimiento".

Fuente: Google Sheet "Go-Lives proyectados - CRM B2B API" (GOLIVE_SHEET_ID), que arma la app del CRM B2B API y se actualiza todos los
dias ~16:30 ART. Se lee la hoja "Resumen" (una fila por mes) y la hoja "Detalle" (una fila por deal):
  - go_lives    = "Go-Lives del mes (van a prender)": proyectados a prenderse + Live de este mes que todavia no facturan. Es lo que se
                  suma al real en la card. Los que ya facturan NO estan aca (ya cuentan en el real: no se duplican).
  - live_factura = "Live este mes y ya factura": ya estan dentro del real (la nota "130 incl. +8 from december" de la slide).
  - excluidos   = "Ya factura (excluidos)": el cliente ya esta en la lista de los que facturan.
  - gb          = GB potencial de los que van a prender.
La planilla no pondera conversion, churn ni retrasos: es la proyeccion con las fechas cargadas en el CRM.

daily_sync.py lo llama en cada corrida y lo guarda en partners_api_snapshots.json, campo "golive" (lo lee Codigo.js). Si la lectura
falla, queda el "golive" de la corrida anterior.

Uso suelto (no toca Drive):
    python golive_sync.py            # imprime lo que se leeria de la planilla
"""
import io
import re
import sys
from datetime import datetime

import pandas as pd

GOLIVE_SHEET_ID = "1abi4fwOfLUYcI-5X3IuqWvAH45m3glb0ZhP_XhwmlvE"
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

_MESES = {"ene": 1, "feb": 2, "mar": 3, "abr": 4, "may": 5, "jun": 6, "jul": 7, "ago": 8, "sep": 9, "oct": 10, "nov": 11, "dic": 12}

# Columnas de "Resumen": se buscan por el comienzo del encabezado (la planilla puede sumar columnas o cambiarlas de lugar).
_COLS = {
    "go_lives": "go-lives del mes",
    "proyectados": "proyectados a prenderse",
    "ya_live": "ya prendieron este mes",
    "excluidos": "ya factura",
    "live_factura": "live este mes y ya factura",
    "gb": "gb potencial",
}


def _ym(label):
    """'Dic-26 · mes en curso' -> '2026-12'. None si no es un mes.
    Google Sheets convierte 'Ene-27' en fecha leyendo el año como día (27/01 del año de carga): el año real es el día -> '2027-01'.
    Una fecha en día 1 es un mes bien cargado (01/01/2027 -> '2027-01'). Otro día no es una etiqueta de mes: None."""
    if isinstance(label, datetime):   # incluye pd.Timestamp
        if pd.isna(label):
            return None
        if label.day == 1:
            return "%d-%02d" % (label.year, label.month)
        return "20%02d-%02d" % (label.day, label.month) if label.day >= 26 else None
    m = re.match(r"\s*([A-Za-z]{3})-(\d{2})\b", str(label))
    if not m or m.group(1).lower() not in _MESES:
        return None
    return "20%s-%02d" % (m.group(2), _MESES[m.group(1).lower()])


def _norm(s):
    return re.sub(r"\s+", " ", str(s).replace("·", " ")).strip().lower()


def _num(v):
    try:
        x = float(v)
        return None if pd.isna(x) else x
    except (TypeError, ValueError):
        return None


def _txt(v):
    return "" if v is None or (not isinstance(v, str) and pd.isna(v)) else str(v).strip()


def parse_workbook(xlsx_bytes):
    """xlsx de la planilla -> {"meses": {ym: {...}}, "actualizado": str, "corte_real": str} (ver el docstring del modulo)."""
    x = pd.ExcelFile(io.BytesIO(xlsx_bytes))
    res = pd.read_excel(x, "Resumen", header=None, dtype=object)

    meta = {}
    hdr = None
    for i, row in res.iterrows():
        k = _norm(row.iloc[0]) if pd.notna(row.iloc[0]) else ""
        if k.startswith("actualizado"):
            meta["actualizado"] = str(row.iloc[1]).strip()
        elif k.startswith("corte del real"):
            meta["corte_real"] = str(row.iloc[1]).strip()[:10]
        elif k == "mes":
            hdr = i
            break
    if hdr is None:
        raise ValueError("hoja Resumen sin la fila de encabezado 'Mes'")

    heads = [_norm(h) for h in res.iloc[hdr]]
    idx = {}
    # "live este mes y ya factura" tambien empieza distinto que "ya factura": se busca primero la mas larga
    for key, pref in sorted(_COLS.items(), key=lambda kv: -len(kv[1])):
        for j, h in enumerate(heads):
            if j not in idx.values() and h.startswith(pref):
                idx[key] = j
                break
    if "go_lives" not in idx:
        raise ValueError("hoja Resumen sin la columna 'Go-Lives del mes'")

    meses = {}
    for _, row in res.iloc[hdr + 1:].iterrows():
        ym = _ym(row.iloc[0])
        if not ym:
            if meses:   # fin de la tabla (viene una fila vacia y despues las definiciones)
                break
            continue
        d = {k: _num(row.iloc[j]) for k, j in idx.items()}
        d = {k: (int(v) if v is not None and k != "gb" else v) for k, v in d.items()}
        d["mes_en_curso"] = "mes en curso" in _norm(row.iloc[0])
        d["detalle"] = []
        meses[ym] = d

    # Detalle: los deals que suman (categoria "Van a prender..."), para el tooltip de la card.
    if "Detalle" in x.sheet_names:
        det = pd.read_excel(x, "Detalle", dtype=object)
        det.columns = [_norm(c) for c in det.columns]
        need = {"mes", "categoría", "partner"}
        if need.issubset(det.columns):
            for _, r in det.iterrows():
                ym = _ym(r["mes"])
                cat = _norm(r["categoría"])
                if ym not in meses or not cat.startswith("van a prender"):
                    continue
                meses[ym]["detalle"].append({
                    "partner": str(r["partner"]).strip(),
                    "pais": _txt(r.get("país")),
                    "live": "live este mes" in cat,
                    "fecha": _txt(r.get("fecha imputada"))[:10],
                    "gb": _num(r.get("gb potencial")),
                })
    return {"meses": meses, "actualizado": meta.get("actualizado"), "corte_real": meta.get("corte_real"),
            "fuente": "Google Sheet Go-Lives proyectados - CRM B2B API (%s), hojas Resumen y Detalle" % GOLIVE_SHEET_ID,
            "leido_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S")}


def build(drive_service):
    """Exporta la planilla con la API de Drive y la parsea. Levanta excepcion si falla (el que llama decide)."""
    data = drive_service.files().export(fileId=GOLIVE_SHEET_ID, mimeType=XLSX_MIME).execute()
    return parse_workbook(data)


if __name__ == "__main__":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "Inputs_Planning_PnL"))
    if len(sys.argv) > 1 and sys.argv[1].endswith(".xlsx"):
        out = parse_workbook(Path(sys.argv[1]).read_bytes())
    else:
        from pnl_common import get_drive_service
        out = build(get_drive_service())
    print("Actualizado:", out["actualizado"], "| corte del real:", out["corte_real"])
    for ym, d in out["meses"].items():
        print(ym, {k: v for k, v in d.items() if k != "detalle"})
        for r in d["detalle"]:
            print("    ", r)
