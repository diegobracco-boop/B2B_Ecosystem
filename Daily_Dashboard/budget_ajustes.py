# -*- coding: utf-8 -*-
"""
budget_ajustes.py
=================
Ajustes al Budget B2B2C de raw.b2b_budget_gd que todavía no están cargados en el Datalake.

Viajes Naranja (Argentina), FY27 (2026-11-30): hubo una redistribución del FVM
del Budget ("Ajuste_FVM_Budget_valores.xlsx", hoja Budget_Ajustado). GB, órdenes y NR NO cambian; el FVM
de Naranja baja de 2,57 M a 0,64 M en el FY (de ~38% a ~10% del NR). Del archivo se toma SOLO Naranja:
la redistribución también sube Latam y Livelo, pero se decidió no tocarlos.

NARANJA_FVM_FY27 = FVM objetivo por (mes, lob_canal, producto, viaje), sumado del archivo. Las filas
diarias de raw.b2b_budget_gd se escalan para que cada grupo sume exacto ese FVM (la forma diaria del mes
queda la del Datalake). Si un grupo del Datalake viene con FVM 0 y el archivo tiene valor, se reparte
por GB. Lo usa:
  - Daily_Dashboard/daily_sync.py -> budget B2B2C (df_budget, después de clean_budget): Daily, Resumen
    semanal, Tracker, OKR y todo lo que lee daily_b2b2c_data.json.
P&L_Managerial (actuals_gestional_upload.py) lo usa con cascada=True (2026-12-22): su budget trae la cascada
completa y el FVM tiene que cerrar con ella, así que la baja de FVM se carga en white_labels_api (Third Party
Commissions = profit sharing de Naranja) y NR, GP y OC quedan iguales.

Cuando finanzas cargue el budget nuevo en raw.b2b_budget_gd, el factor da 1 y no cambia nada; igual
conviene borrar el ajuste.
"""

import pandas as pd

# (mes 'YYYY-MM', lob_canal, producto, viaje) -> FVM USD del Budget ajustado. Generado del Excel.
NARANJA_FVM_FY27 = {
    ('2026-04', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 19.03,
    ('2026-04', 'B2B2C-CALL CENTER', 'Cars', 'International'): 3.02,
    ('2026-04', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 18.02,
    ('2026-04', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 1.07,
    ('2026-04', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 479.91,
    ('2026-04', 'B2B2C-CALL CENTER', 'Flights', 'International'): 128.45,
    ('2026-04', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 25.67,
    ('2026-04', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 59.11,
    ('2026-04', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 2.67,
    ('2026-04', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 7.29,
    ('2026-04', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 1210.93,
    ('2026-04', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 1012.59,
    ('2026-04', 'B2B2C-ON', 'Cars', 'Domestic'): 1527.0,
    ('2026-04', 'B2B2C-ON', 'Cars', 'International'): 167.91,
    ('2026-04', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 819.08,
    ('2026-04', 'B2B2C-ON', 'Dest. Serv.', 'International'): -7.91,
    ('2026-04', 'B2B2C-ON', 'Flights', 'Domestic'): -496.68,
    ('2026-04', 'B2B2C-ON', 'Flights', 'International'): -3408.03,
    ('2026-04', 'B2B2C-ON', 'Hotels', 'Domestic'): 9069.48,
    ('2026-04', 'B2B2C-ON', 'Hotels', 'International'): 179.39,
    ('2026-04', 'B2B2C-ON', 'Insurance', 'Domestic'): -0.65,
    ('2026-04', 'B2B2C-ON', 'Insurance', 'International'): 69.94,
    ('2026-04', 'B2B2C-ON', 'Packages General', 'Domestic'): 19594.03,
    ('2026-04', 'B2B2C-ON', 'Packages General', 'International'): -8547.64,
    ('2026-04', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): -0.23,
    ('2026-04', 'B2B2C-ON', 'Vacation Rentals', 'International'): 10.24,
    ('2026-05', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 23.16,
    ('2026-05', 'B2B2C-CALL CENTER', 'Cars', 'International'): 3.72,
    ('2026-05', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 21.95,
    ('2026-05', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 1.32,
    ('2026-05', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 591.47,
    ('2026-05', 'B2B2C-CALL CENTER', 'Flights', 'International'): 157.03,
    ('2026-05', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 36.68,
    ('2026-05', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 77.31,
    ('2026-05', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 3.17,
    ('2026-05', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 9.0,
    ('2026-05', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 1560.48,
    ('2026-05', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 1249.41,
    ('2026-05', 'B2B2C-ON', 'Cars', 'Domestic'): 1847.81,
    ('2026-05', 'B2B2C-ON', 'Cars', 'International'): 206.92,
    ('2026-05', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 989.55,
    ('2026-05', 'B2B2C-ON', 'Dest. Serv.', 'International'): -9.48,
    ('2026-05', 'B2B2C-ON', 'Flights', 'Domestic'): -172.57,
    ('2026-05', 'B2B2C-ON', 'Flights', 'International'): -4100.55,
    ('2026-05', 'B2B2C-ON', 'Hotels', 'Domestic'): 13313.1,
    ('2026-05', 'B2B2C-ON', 'Hotels', 'International'): 230.44,
    ('2026-05', 'B2B2C-ON', 'Insurance', 'Domestic'): -0.83,
    ('2026-05', 'B2B2C-ON', 'Insurance', 'International'): 86.25,
    ('2026-05', 'B2B2C-ON', 'Packages General', 'Domestic'): 25280.05,
    ('2026-05', 'B2B2C-ON', 'Packages General', 'International'): -10453.01,
    ('2026-05', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): -0.23,
    ('2026-05', 'B2B2C-ON', 'Vacation Rentals', 'International'): 12.69,
    ('2026-06', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 22.72,
    ('2026-06', 'B2B2C-CALL CENTER', 'Cars', 'International'): 3.7,
    ('2026-06', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 21.56,
    ('2026-06', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 1.32,
    ('2026-06', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 675.21,
    ('2026-06', 'B2B2C-CALL CENTER', 'Flights', 'International'): 164.31,
    ('2026-06', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 37.99,
    ('2026-06', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 83.43,
    ('2026-06', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 3.03,
    ('2026-06', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 8.95,
    ('2026-06', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 1763.94,
    ('2026-06', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 1255.42,
    ('2026-06', 'B2B2C-ON', 'Cars', 'Domestic'): 1822.32,
    ('2026-06', 'B2B2C-ON', 'Cars', 'International'): 208.38,
    ('2026-06', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 974.06,
    ('2026-06', 'B2B2C-ON', 'Dest. Serv.', 'International'): -8.99,
    ('2026-06', 'B2B2C-ON', 'Flights', 'Domestic'): -111.37,
    ('2026-06', 'B2B2C-ON', 'Flights', 'International'): -4312.54,
    ('2026-06', 'B2B2C-ON', 'Hotels', 'Domestic'): 14298.36,
    ('2026-06', 'B2B2C-ON', 'Hotels', 'International'): 246.02,
    ('2026-06', 'B2B2C-ON', 'Insurance', 'Domestic'): -0.84,
    ('2026-06', 'B2B2C-ON', 'Insurance', 'International'): 86.56,
    ('2026-06', 'B2B2C-ON', 'Packages General', 'Domestic'): 29054.69,
    ('2026-06', 'B2B2C-ON', 'Packages General', 'International'): -10429.96,
    ('2026-06', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): -0.19,
    ('2026-06', 'B2B2C-ON', 'Vacation Rentals', 'International'): 12.81,
    ('2026-07', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 27.15,
    ('2026-07', 'B2B2C-CALL CENTER', 'Cars', 'International'): 4.44,
    ('2026-07', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 25.81,
    ('2026-07', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 1.58,
    ('2026-07', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 839.01,
    ('2026-07', 'B2B2C-CALL CENTER', 'Flights', 'International'): 195.08,
    ('2026-07', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 46.08,
    ('2026-07', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 108.67,
    ('2026-07', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 3.51,
    ('2026-07', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 10.73,
    ('2026-07', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 2233.05,
    ('2026-07', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 1457.38,
    ('2026-07', 'B2B2C-ON', 'Cars', 'Domestic'): 3830.65,
    ('2026-07', 'B2B2C-ON', 'Cars', 'International'): 641.38,
    ('2026-07', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 1158.43,
    ('2026-07', 'B2B2C-ON', 'Dest. Serv.', 'International'): -10.72,
    ('2026-07', 'B2B2C-ON', 'Flights', 'Domestic'): 676.61,
    ('2026-07', 'B2B2C-ON', 'Flights', 'International'): -5062.02,
    ('2026-07', 'B2B2C-ON', 'Hotels', 'Domestic'): 17914.88,
    ('2026-07', 'B2B2C-ON', 'Hotels', 'International'): 317.58,
    ('2026-07', 'B2B2C-ON', 'Insurance', 'Domestic'): -1.04,
    ('2026-07', 'B2B2C-ON', 'Insurance', 'International'): 103.81,
    ('2026-07', 'B2B2C-ON', 'Packages General', 'Domestic'): 36845.98,
    ('2026-07', 'B2B2C-ON', 'Packages General', 'International'): -12106.68,
    ('2026-07', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): -0.28,
    ('2026-07', 'B2B2C-ON', 'Vacation Rentals', 'International'): 15.38,
    ('2026-08', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 33.32,
    ('2026-08', 'B2B2C-CALL CENTER', 'Cars', 'International'): 5.46,
    ('2026-08', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 31.74,
    ('2026-08', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 1.94,
    ('2026-08', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 1014.23,
    ('2026-08', 'B2B2C-CALL CENTER', 'Flights', 'International'): 230.86,
    ('2026-08', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 56.34,
    ('2026-08', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 138.69,
    ('2026-08', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 4.18,
    ('2026-08', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 13.21,
    ('2026-08', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 2654.78,
    ('2026-08', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 1830.59,
    ('2026-08', 'B2B2C-ON', 'Cars', 'Domestic'): 3020.1,
    ('2026-08', 'B2B2C-ON', 'Cars', 'International'): 379.79,
    ('2026-08', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 1518.16,
    ('2026-08', 'B2B2C-ON', 'Dest. Serv.', 'International'): -7.61,
    ('2026-08', 'B2B2C-ON', 'Flights', 'Domestic'): 6076.42,
    ('2026-08', 'B2B2C-ON', 'Flights', 'International'): -5432.6,
    ('2026-08', 'B2B2C-ON', 'Hotels', 'Domestic'): 23984.8,
    ('2026-08', 'B2B2C-ON', 'Hotels', 'International'): 480.82,
    ('2026-08', 'B2B2C-ON', 'Insurance', 'Domestic'): -1.13,
    ('2026-08', 'B2B2C-ON', 'Insurance', 'International'): 136.9,
    ('2026-08', 'B2B2C-ON', 'Packages General', 'Domestic'): 49130.79,
    ('2026-08', 'B2B2C-ON', 'Packages General', 'International'): -14578.04,
    ('2026-08', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): 0.32,
    ('2026-08', 'B2B2C-ON', 'Vacation Rentals', 'International'): 20.93,
    ('2026-09', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 30.35,
    ('2026-09', 'B2B2C-CALL CENTER', 'Cars', 'International'): 4.99,
    ('2026-09', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 28.97,
    ('2026-09', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 1.78,
    ('2026-09', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 926.4,
    ('2026-09', 'B2B2C-CALL CENTER', 'Flights', 'International'): 217.52,
    ('2026-09', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 49.7,
    ('2026-09', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 137.14,
    ('2026-09', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 3.68,
    ('2026-09', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 12.07,
    ('2026-09', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 2317.31,
    ('2026-09', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 1722.98,
    ('2026-09', 'B2B2C-ON', 'Cars', 'Domestic'): 2713.81,
    ('2026-09', 'B2B2C-ON', 'Cars', 'International'): 339.74,
    ('2026-09', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 1379.0,
    ('2026-09', 'B2B2C-ON', 'Dest. Serv.', 'International'): -6.91,
    ('2026-09', 'B2B2C-ON', 'Flights', 'Domestic'): 5792.02,
    ('2026-09', 'B2B2C-ON', 'Flights', 'International'): -5135.46,
    ('2026-09', 'B2B2C-ON', 'Hotels', 'Domestic'): 21875.9,
    ('2026-09', 'B2B2C-ON', 'Hotels', 'International'): 475.27,
    ('2026-09', 'B2B2C-ON', 'Insurance', 'Domestic'): -1.07,
    ('2026-09', 'B2B2C-ON', 'Insurance', 'International'): 125.65,
    ('2026-09', 'B2B2C-ON', 'Packages General', 'Domestic'): 42987.81,
    ('2026-09', 'B2B2C-ON', 'Packages General', 'International'): -13773.02,
    ('2026-09', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): 0.24,
    ('2026-09', 'B2B2C-ON', 'Vacation Rentals', 'International'): 19.26,
    ('2026-10', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 39.85,
    ('2026-10', 'B2B2C-CALL CENTER', 'Cars', 'International'): 6.81,
    ('2026-10', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 48.95,
    ('2026-10', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 2.49,
    ('2026-10', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 1222.28,
    ('2026-10', 'B2B2C-CALL CENTER', 'Flights', 'International'): 286.84,
    ('2026-10', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 65.91,
    ('2026-10', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 194.85,
    ('2026-10', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 3.87,
    ('2026-10', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 16.51,
    ('2026-10', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 3238.68,
    ('2026-10', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 2639.32,
    ('2026-10', 'B2B2C-ON', 'Cars', 'Domestic'): 3339.83,
    ('2026-10', 'B2B2C-ON', 'Cars', 'International'): 436.0,
    ('2026-10', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 2169.77,
    ('2026-10', 'B2B2C-ON', 'Dest. Serv.', 'International'): -9.15,
    ('2026-10', 'B2B2C-ON', 'Flights', 'Domestic'): 1990.65,
    ('2026-10', 'B2B2C-ON', 'Flights', 'International'): -7194.65,
    ('2026-10', 'B2B2C-ON', 'Hotels', 'Domestic'): 27845.69,
    ('2026-10', 'B2B2C-ON', 'Hotels', 'International'): 681.0,
    ('2026-10', 'B2B2C-ON', 'Insurance', 'Domestic'): -0.99,
    ('2026-10', 'B2B2C-ON', 'Insurance', 'International'): 164.45,
    ('2026-10', 'B2B2C-ON', 'Packages General', 'Domestic'): 59592.71,
    ('2026-10', 'B2B2C-ON', 'Packages General', 'International'): -21824.24,
    ('2026-10', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): -0.79,
    ('2026-10', 'B2B2C-ON', 'Vacation Rentals', 'International'): 24.41,
    ('2026-11', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 43.47,
    ('2026-11', 'B2B2C-CALL CENTER', 'Cars', 'International'): 8.1,
    ('2026-11', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 57.57,
    ('2026-11', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 2.88,
    ('2026-11', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 1411.32,
    ('2026-11', 'B2B2C-CALL CENTER', 'Flights', 'International'): 330.18,
    ('2026-11', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 75.52,
    ('2026-11', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 238.63,
    ('2026-11', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 4.25,
    ('2026-11', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 19.04,
    ('2026-11', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 3752.88,
    ('2026-11', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 3056.49,
    ('2026-11', 'B2B2C-ON', 'Cars', 'Domestic'): 3501.65,
    ('2026-11', 'B2B2C-ON', 'Cars', 'International'): 508.57,
    ('2026-11', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 2524.24,
    ('2026-11', 'B2B2C-ON', 'Dest. Serv.', 'International'): -9.37,
    ('2026-11', 'B2B2C-ON', 'Flights', 'Domestic'): 3437.23,
    ('2026-11', 'B2B2C-ON', 'Flights', 'International'): -8124.57,
    ('2026-11', 'B2B2C-ON', 'Hotels', 'Domestic'): 32804.13,
    ('2026-11', 'B2B2C-ON', 'Hotels', 'International'): 853.56,
    ('2026-11', 'B2B2C-ON', 'Insurance', 'Domestic'): -1.13,
    ('2026-11', 'B2B2C-ON', 'Insurance', 'International'): 190.1,
    ('2026-11', 'B2B2C-ON', 'Packages General', 'Domestic'): 70230.66,
    ('2026-11', 'B2B2C-ON', 'Packages General', 'International'): -24895.56,
    ('2026-11', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): -0.85,
    ('2026-11', 'B2B2C-ON', 'Vacation Rentals', 'International'): 28.37,
    ('2026-12', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 31.65,
    ('2026-12', 'B2B2C-CALL CENTER', 'Cars', 'International'): 5.46,
    ('2026-12', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 40.84,
    ('2026-12', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 2.0,
    ('2026-12', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 981.91,
    ('2026-12', 'B2B2C-CALL CENTER', 'Flights', 'International'): 229.06,
    ('2026-12', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 52.15,
    ('2026-12', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 176.26,
    ('2026-12', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 2.81,
    ('2026-12', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 13.24,
    ('2026-12', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 2620.78,
    ('2026-12', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 2133.93,
    ('2026-12', 'B2B2C-ON', 'Cars', 'Domestic'): 2603.21,
    ('2026-12', 'B2B2C-ON', 'Cars', 'International'): 346.37,
    ('2026-12', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 1769.46,
    ('2026-12', 'B2B2C-ON', 'Dest. Serv.', 'International'): -5.59,
    ('2026-12', 'B2B2C-ON', 'Flights', 'Domestic'): 3378.87,
    ('2026-12', 'B2B2C-ON', 'Flights', 'International'): -5498.19,
    ('2026-12', 'B2B2C-ON', 'Hotels', 'Domestic'): 23121.66,
    ('2026-12', 'B2B2C-ON', 'Hotels', 'International'): 634.93,
    ('2026-12', 'B2B2C-ON', 'Insurance', 'Domestic'): -0.77,
    ('2026-12', 'B2B2C-ON', 'Insurance', 'International'): 132.52,
    ('2026-12', 'B2B2C-ON', 'Packages General', 'Domestic'): 48923.95,
    ('2026-12', 'B2B2C-ON', 'Packages General', 'International'): -17468.56,
    ('2026-12', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): -0.52,
    ('2026-12', 'B2B2C-ON', 'Vacation Rentals', 'International'): 19.92,
    ('2027-01', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 30.44,
    ('2027-01', 'B2B2C-CALL CENTER', 'Cars', 'International'): 5.27,
    ('2027-01', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 38.92,
    ('2027-01', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 2.01,
    ('2027-01', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 792.03,
    ('2027-01', 'B2B2C-CALL CENTER', 'Flights', 'International'): 216.22,
    ('2027-01', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 51.57,
    ('2027-01', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 173.89,
    ('2027-01', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 2.58,
    ('2027-01', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 12.78,
    ('2027-01', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 2186.27,
    ('2027-01', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 1951.98,
    ('2027-01', 'B2B2C-ON', 'Cars', 'Domestic'): 2370.22,
    ('2027-01', 'B2B2C-ON', 'Cars', 'International'): 306.76,
    ('2027-01', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 1620.09,
    ('2027-01', 'B2B2C-ON', 'Dest. Serv.', 'International'): -5.64,
    ('2027-01', 'B2B2C-ON', 'Flights', 'Domestic'): 3229.76,
    ('2027-01', 'B2B2C-ON', 'Flights', 'International'): -5132.59,
    ('2027-01', 'B2B2C-ON', 'Hotels', 'Domestic'): 23273.79,
    ('2027-01', 'B2B2C-ON', 'Hotels', 'International'): 624.79,
    ('2027-01', 'B2B2C-ON', 'Insurance', 'Domestic'): -0.75,
    ('2027-01', 'B2B2C-ON', 'Insurance', 'International'): 127.17,
    ('2027-01', 'B2B2C-ON', 'Packages General', 'Domestic'): 40684.16,
    ('2027-01', 'B2B2C-ON', 'Packages General', 'International'): -15997.08,
    ('2027-01', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): -0.64,
    ('2027-01', 'B2B2C-ON', 'Vacation Rentals', 'International'): 19.12,
    ('2027-02', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 25.83,
    ('2027-02', 'B2B2C-CALL CENTER', 'Cars', 'International'): 4.49,
    ('2027-02', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 35.21,
    ('2027-02', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 1.65,
    ('2027-02', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 616.82,
    ('2027-02', 'B2B2C-CALL CENTER', 'Flights', 'International'): 187.71,
    ('2027-02', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 39.58,
    ('2027-02', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 156.05,
    ('2027-02', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 2.09,
    ('2027-02', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 10.9,
    ('2027-02', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 1752.59,
    ('2027-02', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 1672.26,
    ('2027-02', 'B2B2C-ON', 'Cars', 'Domestic'): 1982.85,
    ('2027-02', 'B2B2C-ON', 'Cars', 'International'): 259.06,
    ('2027-02', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 1462.2,
    ('2027-02', 'B2B2C-ON', 'Dest. Serv.', 'International'): -4.86,
    ('2027-02', 'B2B2C-ON', 'Flights', 'Domestic'): 2209.35,
    ('2027-02', 'B2B2C-ON', 'Flights', 'International'): -4514.73,
    ('2027-02', 'B2B2C-ON', 'Hotels', 'Domestic'): 18169.34,
    ('2027-02', 'B2B2C-ON', 'Hotels', 'International'): 560.97,
    ('2027-02', 'B2B2C-ON', 'Insurance', 'Domestic'): -0.64,
    ('2027-02', 'B2B2C-ON', 'Insurance', 'International'): 107.74,
    ('2027-02', 'B2B2C-ON', 'Packages General', 'Domestic'): 32396.45,
    ('2027-02', 'B2B2C-ON', 'Packages General', 'International'): -13817.44,
    ('2027-02', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): -0.74,
    ('2027-02', 'B2B2C-ON', 'Vacation Rentals', 'International'): 16.16,
    ('2027-03', 'B2B2C-CALL CENTER', 'Cars', 'Domestic'): 20.08,
    ('2027-03', 'B2B2C-CALL CENTER', 'Cars', 'International'): 3.51,
    ('2027-03', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'Domestic'): 28.18,
    ('2027-03', 'B2B2C-CALL CENTER', 'Dest. Serv.', 'International'): 1.29,
    ('2027-03', 'B2B2C-CALL CENTER', 'Flights', 'Domestic'): 477.28,
    ('2027-03', 'B2B2C-CALL CENTER', 'Flights', 'International'): 146.4,
    ('2027-03', 'B2B2C-CALL CENTER', 'Hotels', 'Domestic'): 30.45,
    ('2027-03', 'B2B2C-CALL CENTER', 'Hotels', 'International'): 129.66,
    ('2027-03', 'B2B2C-CALL CENTER', 'Insurance', 'Domestic'): 1.55,
    ('2027-03', 'B2B2C-CALL CENTER', 'Insurance', 'International'): 8.52,
    ('2027-03', 'B2B2C-CALL CENTER', 'Packages General', 'Domestic'): 1378.57,
    ('2027-03', 'B2B2C-CALL CENTER', 'Packages General', 'International'): 1300.41,
    ('2027-03', 'B2B2C-ON', 'Cars', 'Domestic'): 1530.55,
    ('2027-03', 'B2B2C-ON', 'Cars', 'International'): 203.27,
    ('2027-03', 'B2B2C-ON', 'Dest. Serv.', 'Domestic'): 1154.28,
    ('2027-03', 'B2B2C-ON', 'Dest. Serv.', 'International'): -3.17,
    ('2027-03', 'B2B2C-ON', 'Flights', 'Domestic'): 2372.97,
    ('2027-03', 'B2B2C-ON', 'Flights', 'International'): -3400.55,
    ('2027-03', 'B2B2C-ON', 'Hotels', 'Domestic'): 14341.51,
    ('2027-03', 'B2B2C-ON', 'Hotels', 'International'): 487.07,
    ('2027-03', 'B2B2C-ON', 'Insurance', 'Domestic'): -0.49,
    ('2027-03', 'B2B2C-ON', 'Insurance', 'International'): 84.51,
    ('2027-03', 'B2B2C-ON', 'Packages General', 'Domestic'): 26113.47,
    ('2027-03', 'B2B2C-ON', 'Packages General', 'International'): -10515.76,
    ('2027-03', 'B2B2C-ON', 'Vacation Rentals', 'Domestic'): -0.55,
    ('2027-03', 'B2B2C-ON', 'Vacation Rentals', 'International'): 12.77,
}


def _es_naranja(partner: pd.Series) -> pd.Series:
    return partner.astype(str).str.strip().str.lower().str.contains("viajes naranja", na=False)


def aplicar_ajuste_fvm_naranja(df: pd.DataFrame, parse_fecha, cascada: bool = False) -> pd.DataFrame:
    """Pisa el FVM del Budget de Viajes Naranja con NARANJA_FVM_FY27 (in place y lo devuelve).
    parse_fecha: el parser de fechas del budget (_parse_fecha_budget de daily_sync).
    cascada: además mueve la diferencia de FVM a white_labels_api (el FVM de la cascada completa del P&L cierra)."""
    if df.empty or "partner" not in df.columns or "fvm" not in df.columns:
        return df
    m = _es_naranja(df["partner"])
    if not m.any():
        print("  WARN ajuste FVM Naranja: no hay filas de Viajes Naranja en el Budget")
        return df
    # el Managerial trae las columnas como texto (dtype str): se pasan a número antes de pisar
    for c in ("fvm", "white_labels_api"):
        if c in df.columns:
            df[c] = pd.to_numeric(df[c], errors="coerce").astype("float64")
    sub = df.loc[m]
    mes = parse_fecha(sub["fecha"]).dt.strftime("%Y-%m")
    key = pd.Series(list(zip(mes, sub["lob_canal"].astype(str), sub["producto"].astype(str),
                             sub["viaje"].astype(str))), index=sub.index)
    fvm = pd.to_numeric(sub["fvm"], errors="coerce").fillna(0)
    gb = pd.to_numeric(sub["gross_bookings"], errors="coerce").fillna(0)
    antes = fvm.sum()
    nuevo = fvm.copy()
    sin_grupo = 0.0
    for k, idx in key.groupby(key).groups.items():
        if k not in NARANJA_FVM_FY27:
            sin_grupo += fvm[idx].sum()
            continue
        obj = NARANJA_FVM_FY27[k]
        cur = fvm[idx].sum()
        if abs(cur) > 1e-9:
            nuevo[idx] = fvm[idx] * (obj / cur)
        elif gb[idx].sum() > 0:
            nuevo[idx] = obj * gb[idx] / gb[idx].sum()
        else:
            nuevo[idx] = obj / len(idx)
    faltan = set(NARANJA_FVM_FY27) - set(key)
    df.loc[m, "fvm"] = nuevo
    if cascada and "white_labels_api" in df.columns:
        wl = df.loc[m, "white_labels_api"].fillna(0)
        df.loc[m, "white_labels_api"] = wl + (nuevo - fvm)
    print(f"  Ajuste FVM Budget Viajes Naranja (FY27): {antes:,.0f} -> {nuevo.sum():,.0f} USD")
    if sin_grupo:
        print(f"  WARN ajuste FVM Naranja: {sin_grupo:,.0f} USD de FVM en grupos fuera del ajuste (quedan igual)")
    if faltan:
        print(f"  WARN ajuste FVM Naranja: {len(faltan)} grupos del ajuste sin filas en el Budget "
              f"({sum(NARANJA_FVM_FY27[k] for k in faltan):,.0f} USD no se cargan)")
    return df
