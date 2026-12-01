"""Lectura de compartido.app_b2b_ecosystem_397: P&L del consolidador para b2b-ecosystem."""
from consolidador_compartido import Consolidador

DATASET = "app_b2b_ecosystem_397"
TABLA = "compartido.app_b2b_ecosystem_397"
COLUMNAS = ["version", "scenario", "year", "mes", "pais", "lob", "product", "channel", "linea_p&l_-_nivel_3", "linea_p&l_-_nivel_2", "linea_p&l"]
MEDIDAS = ["valor", "organic_vs_bgt", "organic_vs_ly"]
LINEAS = ["linea_p&l_-_nivel_3", "linea_p&l_-_nivel_2", "linea_p&l"]
ORDEN_FISCAL = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3]  # abril primero

_cdb = None


def cdb():  # se crea en el primer uso y reconecta solo
    global _cdb
    if _cdb is None:
        _cdb = Consolidador()
    return _cdb


def mes_fiscal(mes):
    """Posición del mes en el año fiscal: abril = 1 ... marzo = 12."""
    return (mes - 4) % 12 + 1


def anio_calendario(year, mes):
    """("FY27", 4) -> 2026 (abril 2026); ("FY27", 1) -> 2027 (enero 2027)."""
    fin = 2000 + int(year[2:])
    return fin if mes <= 3 else fin - 1


def _q(columna):
    return '"' + columna + '"'


def _where(columnas_usadas, filtros, sumando):
    faltan = [c for c in columnas_usadas if c not in COLUMNAS]
    if faltan:
        raise ValueError(f"{faltan} no se puede usar en {TABLA}. Columnas: {COLUMNAS}")
    if sumando and LINEAS and not any(c in LINEAS for c in columnas_usadas):
        raise ValueError(f"Filtrá o agrupá por una línea del P&L ({LINEAS}): sumar líneas distintas no sirve")
    if sumando and "version" not in columnas_usadas:
        raise ValueError("Elegí una versión (filtro o agrupación por 'version'): no se suman entre sí")
    partes, params = [], []
    for columna, valor in filtros.items():
        partes.append(f"{_q(columna)} = ANY(%s)")
        params.append(list(valor) if isinstance(valor, (list, tuple, set)) else [valor])
    return (" WHERE " + " AND ".join(partes) if partes else ""), tuple(params)


def leer(agrupar_por, filtros=None):
    """Suma valor, organic_vs_bgt, organic_vs_ly agrupando por `agrupar_por` (lista de columnas).

    `filtros`: {columna: valor o lista de valores}. Devuelve una lista de dicts, lista para JSON.
    Queda en memoria hasta que el consolidador publica una versión nueva de la tabla.
    Si agrupa por mes, viene en orden fiscal (abril primero)."""
    filtros = filtros or {}
    where, params = _where([*agrupar_por, *filtros], filtros, sumando=True)
    cols = ", ".join(_q(c) for c in agrupar_por)
    sumas = ", ".join(f"sum({_q(m)}) AS {m}" for m in MEDIDAS)
    sql = f"SELECT {cols + ', ' if cols else ''}{sumas} FROM {TABLA}{where}"
    if agrupar_por:
        sql += f" GROUP BY {cols}"
    if "mes" in agrupar_por:
        sql += " ORDER BY mod(mes + 8, 12)"
    return cdb().cacheado(DATASET, sql, params)


def exportar_csv(destino, filtros=None):
    """Las filas de la tabla tal cual (sin sumar) en CSV, de a lotes. `destino`: archivo abierto o
    io.StringIO. Para descargas: no carga todo en memoria."""
    import csv

    filtros = filtros or {}
    where, params = _where(list(filtros), filtros, sumando=False)
    orden = " ORDER BY mod(mes + 8, 12)" if "mes" in COLUMNAS else ""
    escritor = None
    for lote in cdb().iterar(f"SELECT * FROM {TABLA}{where}{orden}", params):
        if escritor is None:
            escritor = csv.DictWriter(destino, fieldnames=list(lote[0]))
            escritor.writeheader()
        escritor.writerows(lote)


def publicado_en():
    """Cuándo se actualizó la tabla por última vez (texto ISO), para mostrar en pantalla."""
    return (cdb().versiones().get(DATASET) or {}).get("publicado_en")


FX_DATASET = "fx_b2b_ecosystem_397"
FX_TABLA = "compartido.fx_b2b_ecosystem_397"
FX_COLUMNAS = ["scenario", "year", "mes", "currency", "rate"]


def leer_fx(filtros=None):
    """Tipos de cambio: lista de dicts con scenario, year, mes, currency, rate.

    `filtros`: {columna: valor o lista de valores}, por ejemplo {"scenario": "ACT", "year": "FY27"}.
    Queda en memoria hasta que se carga FX nuevo y el consolidador republica la tabla.
    Viene en orden fiscal (abril primero)."""
    filtros = filtros or {}
    faltan = [c for c in filtros if c not in FX_COLUMNAS]
    if faltan:
        raise ValueError(f"{faltan} no se puede usar en {FX_TABLA}. Columnas: {FX_COLUMNAS}")
    partes, params = [], []
    for columna, valor in filtros.items():
        partes.append(f"{_q(columna)} = ANY(%s)")
        params.append(list(valor) if isinstance(valor, (list, tuple, set)) else [valor])
    where = " WHERE " + " AND ".join(partes) if partes else ""
    cols = ", ".join(_q(c) for c in FX_COLUMNAS)
    sql = f"SELECT {cols} FROM {FX_TABLA}{where} ORDER BY currency, scenario, year, mod(mes + 8, 12)"
    return cdb().cacheado(FX_DATASET, sql, tuple(params))
