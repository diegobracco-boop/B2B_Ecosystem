"""Sube el Excel de detalle de costos fijos a la app (sección Fixed Cost), SOLO al almacén de Ownia.

Trae sueldos y bonus: no pasa por Drive ni por git. Lee la hoja "B2B total" del Excel "B2B Last 3 Years" (columnas: Exp. Rep. = tipo de
gasto, línea del P&L, escenario, año calendario, mes en castellano, monto) y arma fixed_cost_detalle.json:
    { meta, cols: [gasto, linea, fecha, valor], rows }   (fecha = AAAA-MM-01)
"B2B total" = "B2B directo" + "B2B indirecto" (verificado 2026-12-20); el directo / indirecto se suma más adelante.
Los meses que vienen todos en cero al final (todavía sin cerrar) no se suben.

Uso (desde Ownia_B2B_Ecosystem/):
    py scripts/fixed-cost-upload.py "<ruta al Excel>"                 # sube a Ownia (credenciales/.env.ownia)
    py scripts/fixed-cost-upload.py "<ruta al Excel>" --to-dir _store # para probar con scripts/dev-local.js
    py scripts/fixed-cost-upload.py "<ruta al Excel>" --dry-run       # solo muestra qué subiría
El id (fixed-cost-detalle) está en "ownia_only" de server/drive-manifest.json: /ingest lo acepta aunque no esté en Drive.
"""
import argparse
import datetime
import json
import sys
from pathlib import Path

import openpyxl

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "mirror"))
from ownia_mirror import DirTarget, OwniaTarget, load_env  # noqa: E402

FILE_ID = "fixed-cost-detalle"
FILE_NAME = "fixed_cost_detalle.json"
HOJA = "B2B total"
MESES = {"enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6, "julio": 7, "agosto": 8,
         "septiembre": 9, "setiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12}


def leer(xlsx):
    wb = openpyxl.load_workbook(xlsx, read_only=True, data_only=True)
    hoja = next((h for h in wb.sheetnames if h.strip().lower() == HOJA.lower()), None)
    if not hoja:
        raise SystemExit(f"Al Excel le falta la hoja {HOJA!r} (tiene {wb.sheetnames})")
    agg, escenarios = {}, set()
    for i, r in enumerate(wb[hoja].iter_rows(values_only=True)):
        if i == 0 or not r or r[0] is None:
            continue
        gasto, linea, esc, anio, mes, valor = (list(r) + [None] * 6)[:6]
        m = MESES.get(str(mes or "").strip().lower())
        if not m or not anio:
            raise SystemExit(f"{hoja}, fila {i + 1}: mes / año no reconocidos ({mes!r}, {anio!r})")
        escenarios.add(str(esc).strip())
        k = (str(gasto).strip(), str(linea).strip(), f"{int(anio):04d}-{m:02d}-01")
        agg[k] = agg.get(k, 0.0) + float(valor or 0)
    # Solo reales: si el Excel trae otro escenario (Budget, Forecast) se sumaría a los reales sin avisar (auditoría 2026-12-19)
    otros = sorted(e for e in escenarios if e.lower() not in ("actuals", "actual", "real", "none"))
    if otros:
        raise SystemExit(f"El Excel trae escenarios que no son reales: {otros}. Dejá solo Actuals y volvé a correrlo.")
    por_mes = {}
    for k, v in agg.items():
        por_mes[k[2]] = por_mes.get(k[2], 0.0) + abs(v)
    con_datos = sorted(f for f, v in por_mes.items() if v > 0.5)
    if not con_datos:
        raise SystemExit("El Excel no trae montos")
    desde, hasta = con_datos[0], con_datos[-1]
    rows = [[*k, round(v, 2)] for k, v in sorted(agg.items()) if desde <= k[2] <= hasta and abs(v) >= 0.005]
    meta = {"fuente": Path(xlsx).name, "escenarios": sorted(escenarios), "desde": desde, "hasta": hasta,
            "hoja": hoja, "alcance": "B2B + B2B2C (total, sin LoB ni país)", "filas": len(rows)}
    return {"meta": meta, "cols": ["gasto", "linea", "fecha", "valor"], "rows": rows}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("xlsx")
    ap.add_argument("--to-dir", help="escribir a esta carpeta (_store) en vez de subir a Ownia")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    data = leer(args.xlsx)
    m = data["meta"]
    print(f"{m['fuente']}: {m['filas']} filas, {m['desde'][:7]} a {m['hasta'][:7]}, escenarios {m['escenarios']}")
    if args.dry_run:
        return
    content = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    now = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
    f = {"id": FILE_ID, "name": FILE_NAME, "folderId": None, "mimeType": "application/json",
         "modifiedTime": now.isoformat().replace("+00:00", "Z"), "updatedAt": int(now.timestamp() * 1000)}
    target = DirTarget(args.to_dir) if args.to_dir else OwniaTarget(load_env())
    meta = target.put(f, content)
    print(f"OK: {FILE_NAME} subido ({meta['size'] / 1e3:.0f} KB)" + (f" a {args.to_dir}" if args.to_dir else " a Ownia"))


if __name__ == "__main__":
    main()
