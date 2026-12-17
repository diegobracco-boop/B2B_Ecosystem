# -*- coding: utf-8 -*-
"""
pais_rules.py
=============
Definición ÚNICA del país de los partners B2B2C que las proyecciones (Budget, Run Rate,
Forecast) traen cargados en un país distinto al real. Desde 2026-12-17 se aplica también a los
actuals (B2B2C del Managerial: su query no abre USA y CUTC caía en Globales). La usan:
  - Daily_Dashboard/daily_sync.py               -> budget / run rate (clean_budget) y forecast
                                                   (_load_forecast_diario)
  - P&L_Managerial/actuals_gestional_upload.py  -> budget / run rate / forecast XLSX B2B2C

Para corregir el país de otro partner, se toca SOLO acá y se re-corren los pipelines.
"""

import warnings

import pandas as pd

# partner (normalizado: strip + lower) -> país correcto, o (país, "AAAA-MM") para pisar solo desde ese mes
PAIS_OVERRIDES = {
    "cutc":  "USA",        # el plan lo carga en otro país; vende en USA
    # Bonda: el plan la carga en Mexico (budget marca Despegar, forecast Best Day) pero vende solo en
    # Argentina y en Mexico no tiene actuals ni debería. Decisión de Gregorio 2026-12-01 (revierte la
    # del 2026-10-14, que la dejaba en Mexico): solo desde H2 (oct-26). H1 queda en Mexico, como se reportó.
    "bonda": ("Argentina", "2026-10"),
}


def _ym(df: pd.DataFrame):
    """'AAAA-MM' de cada fila: columna 'ym' si está, si no 'fecha' (ISO o dd/mm/aa, sin el bug de
    dayfirst con fechas ISO). None si no hay ninguna de las dos."""
    if "ym" in df.columns:
        return df["ym"].fillna("").astype(str).str[:7]
    if "fecha" not in df.columns:
        return None
    s = df["fecha"].astype(str).str.strip()
    iso = s.str.match(r"^\d{4}-\d{1,2}-\d{1,2}")
    out = pd.Series(pd.NaT, index=s.index, dtype="datetime64[ns]")
    out.loc[iso] = pd.to_datetime(s[iso].str[:10], format="%Y-%m-%d", errors="coerce")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)   # "Could not infer format" con dd/mm/aa
        out.loc[~iso] = pd.to_datetime(s[~iso], dayfirst=True, errors="coerce")
    return out.dt.strftime("%Y-%m").fillna("")


def apply_pais_overrides(df: pd.DataFrame, partner_col: str = "partner", pais_col: str = "pais") -> pd.DataFrame:
    """Pisa el país de los partners de PAIS_OVERRIDES (in place). No hace nada si faltan columnas.
    Las reglas con mes de inicio necesitan 'ym' o 'fecha' en el df; sin eso no se aplican (avisa)."""
    if partner_col not in df.columns or pais_col not in df.columns:
        return df
    p = df[partner_col].astype(str).str.strip().str.lower()
    for partner, regla in PAIS_OVERRIDES.items():
        pais, desde = (regla, None) if isinstance(regla, str) else regla
        m = p == partner
        if desde and m.any():
            ym = _ym(df.loc[m])   # solo las filas del partner
            if ym is None:
                print(f"  AVISO pais_rules: sin 'ym'/'fecha', no se pisa el país de {partner}")
                continue
            mm = m.to_numpy().copy()   # por posición: no depende de que el índice sea único
            mm[mm] = (ym >= desde).to_numpy()
            m = mm
        df.loc[m, pais_col] = pais
    return df
