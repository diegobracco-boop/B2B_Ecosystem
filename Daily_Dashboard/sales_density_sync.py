# -*- coding: utf-8 -*-
"""
sales_density_sync.py
=====================
KR "Sales Density on Top 100 Hotels" del set NUEVO del KR Global B2B API (propuesta "B2B PoS Global API Hotels", 2026-11-25,
tabla pasada por Diego).

Fuente: raw.b2b_kpi_sales_density. Desde 2026-12-23 (la tabla cambio de esquema; query pasada por antonella.difranco) tiene UNA FILA POR
SEMANA con las columnas mes, semana ('YYYY-WW'), ventana (las 4 semanas moviles que terminan en esa semana), sd_pct (% de duplas
(cliente, hotel) vendidas entre los top 50 clientes PoS Global y los top 100 hoteles sobre las 5.000 posibles, ya en %),
sd_duplas_ventana, sd_acumuladas, sd_adicionales y su desglose (mapeos, allotment, yielding, competitividad, sin_senal). Antes tenia filas
type = 'monthly' / 'weekly' con periodo, que ya no existen.

Valor de cada mes: sd_pct de la ULTIMA semana del mes (excluye las filas de semana 'Inicio'):
  - Mes terminado: la ultima semana del mes ('Cierre').
  - Mes en curso: la ultima semana disponible hasta hoy ('Proyeccion': es el dato parcial mas reciente, no se proyecta nada; la ventana de
    4 semanas ya es comparable con un mes entero). Queda sin valor hasta que la tabla tenga una semana del mes.
  - Meses futuros: sin valor.

Lo llama daily_sync.py en cada corrida ("Actualizar reales" de Ownia) y publica sales_density_okr.json en la carpeta de Drive del
Daily (+ Ownia). Lo leen el Daily / Tracker (Daily_Dashboard/Codigo.js) y el Hub (Dashboard_B2B_WLs/Codigo_OKR.js).

Uso suelto (no toca Drive):
    python sales_density_sync.py
"""
import io
import sys
from datetime import date, datetime
from pathlib import Path

FILE_NAME = "sales_density_okr.json"
TABLA = "raw.b2b_kpi_sales_density"
MESES_H2 = ["2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]

SQL = f"""
SELECT mes, semana, ventana, sd_pct, sd_duplas_ventana, sd_acumuladas, sd_adicionales
FROM (
  SELECT t.*,
         MAX(semana) OVER (PARTITION BY mes) AS ultima_semana
  FROM {TABLA} AS t
) s
WHERE semana = ultima_semana
  AND semana NOT LIKE '%Inicio%'
ORDER BY mes
"""


def _num(v):
    try:
        f = float(str(v).replace(",", "."))
    except (TypeError, ValueError):
        return None
    return None if f != f else f   # NaN -> None


def valores_por_mes(df, hoy):
    """df (mes, semana, ventana, sd_pct, sd_duplas_ventana, ...: una fila por mes, la de su ultima semana) -> {ym: {pct, duplas, semana,
    ventana, estado}} para los meses del H2 hasta el mes en curso. estado = 'Cierre' (mes terminado) o 'Proyeccion' (mes en curso)."""
    cur = "%d-%02d" % (hoy.year, hoy.month)
    por_ym = {str(r.mes).strip()[:7]: r for r in df.itertuples()}
    meses = {}
    for ym in MESES_H2:
        r = por_ym.get(ym)
        if ym > cur or r is None:
            continue
        pct = _num(r.sd_pct)
        if pct is None:
            continue
        duplas = _num(r.sd_duplas_ventana)
        meses[ym] = {"pct": round(pct, 2), "duplas": int(duplas) if duplas is not None else None,
                     "semana": str(r.semana).strip(), "ventana": str(r.ventana).strip(),
                     "estado": "Cierre" if ym < cur else "Proyeccion"}
    return meses


def build_payload(fetch, hoy=None):
    hoy = hoy or date.today()
    df = fetch(SQL.strip(), "Sales Density top 100 hoteles x top 50 clientes (KR Sales Density nuevo)")
    meses = valores_por_mes(df, hoy)
    if not meses:   # sin filas del H2: no se sube nada (queda el sales_density_okr.json anterior)
        print("  WARN [Sales Density] la tabla no trajo meses del H2: no se actualiza el archivo")
        return None
    print("  [Sales Density] " + ", ".join("%s: %s%% (sem %s, %s)" % (k, v["pct"], v["semana"], v["estado"]) for k, v in meses.items()))
    return {
        "meta": {"generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"), "fuente": TABLA + " (ultima semana de cada mes, sin 'Inicio')",
                 "regla": "sd_pct de la ultima semana del mes (ventana de 4 semanas moviles); mes terminado = Cierre, mes en curso = ultima semana disponible"},
        "meses": meses,
    }


if __name__ == "__main__":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Inputs_Planning_PnL"))
    from recurrencia_sync import _fetch_standalone
    build_payload(_fetch_standalone)
