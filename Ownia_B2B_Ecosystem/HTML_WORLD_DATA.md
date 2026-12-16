# HTML WORLD: qué data real existe para reemplazar los mocks

Relevamiento de solo lectura (2026-12-16). Tablero: `pruebas_html/src/App.tsx` (copia en `html-world/`). Canal: B2B HTML = **MIN** en el Hub =
`Canal = 'min'` en el P&L contable = `parent_channel = 'Agencias afiliadas'` en el Daily = `b2b_min` en el Managerial. Excluye API/MAY.
Las muestras se tomaron del `_store` local (espejo de Drive: P&L canónicos del 09/11, Daily del 01/12, Managerial del 04/12).

## 1. Fuentes reales (cómo se leen)

| Id | Fuente | Dónde | Granularidad | HTML | Cómo leerla desde el server |
|---|---|---|---|---|---|
| **F1** | P&L contable (consolidador) | `pnl-fuente.serie(k)` (server/pnl-fuente.js), arma `buildHubCanonicals` (server/pnl-consolidador.js). Series `ac`, `bl`, `bg`, `fc`, `fbtb`, `rr`, `rrv`, `lrr`, `ly`. Mismo formato en `GET /ingest/canon/<serie>` (CANON_READ_TOKEN) | mes calendario (FY27 y FY26) × LoB × Canal (may/min) × País (argentina, brasil, chile, colombia, ecuador, mexico, others countries, peru, **rg**) × Producto × P&L N1/N2/N3/N5 × vista gestional | Sí: `LoB='b2b' && Canal='min'` | cols `LoB, Canal, Pais, Producto, P&L N1, P&L N2, P&L N3, P&L N5, P&L Managerial View, Fecha, Monto USD`. GB = `P&L N3='gross bookings'`; Orders = `P&L N3='orders'`; NR = `P&L N3='net revenue'`; OC = `P&L N5='operating contribution'`. Nominal AS REPORTED + ajustes (`pnl-ajustes-*.json`). Organic: `canon().fx` / `pnl-fx.js` (`fxParaOrganic`) |
| F1-drive | Los mismos canónicos en Drive (respaldo, ya nadie los lee) | `_store`: `actuals.json`, `baseline_actuals+projections.json`, `budget.json`, `forecast.json`, `forecastbtb.json`, `runrate.json`, `lastrunrate.json`, `actuals_previos_fy26.json` | igual que F1 (cols con N4 y N6 extra) | Sí | solo para pruebas locales; en Ownia usar F1 |
| **F2** | Daily B2B (gestional) | `daily_b2b_data.json` (`1afVcagkf75emrb86Klz3xWsMCOfz5NmN`, carpeta del Daily), lo arma `Daily_Dashboard/daily_sync.py` | **diaria** × país (Argentina, Brasil, Chile, Colombia, Mexico, Other Countries, Peru, Ecuador, Uruguay, Paraguay, RG) × producto_original × parent_channel × viaje (Dom/Int) [+ director en `*_dir`] | Sí: `parent_channel='Agencias afiliadas'` | bloques `{cols, rows}`: `b2b_gd`/`b2b_ri` (real 2026-01-01..ayer), `b2b_gd_ly`/`b2b_ri_ly` (2025), `*_ly_ext`, `*_dir` (con director). Métricas: orders, gross_bookings, net_revenue, **fvm** (no OC). Escenarios como lista de objetos: `b2b_budget_gd/ri` (abr–**dic-26**), `b2b_forecast_gd/ri` (ago-26–mar-27), `b2b_runrate_gd/ri` (nov–dic), `b2b_lastrunrate_gd/ri` (oct–dic) |
| **F3** | Managerial gestional | `_actuals_gestional.json` (`1wvle0UIVZV7ocCSl8OawOfIGVz_It5kh`), `P&L_Managerial/actuals_gestional_upload.py` | **mensual** × país (incl. Globales, RG) × producto × viaje, 29 métricas (orders, GB, fees, up_front_incentives, cancellations, cost_of_installments, credit_card_processing, **affiliates**, net_revenue, **npv**…) | Sí: bloque `b2b_min` | `metrics` da el orden de las columnas (offset 3: país, producto, ym). Secciones `ac`, `ac_ri`, `ly`, `ly_ri`, `bgt`, `bgt_ri`, `rr`, `rr_ri`, `fc`, `fc_ri`, `bl`, `bl_ri`, `ac_gw` (por gateway). Ojo: `ly` viene con el mes rotulado en el año actual |
| **F4** | Cosechas B2B | `embudo_b2b.json` (`1AdmqZe3mC3wvHS8NIzKZN_nqTE82ECJY`), `Daily_Dashboard/embudo_b2b_sync.py`; modelo `server/embudo-b2b.js` (`loadData`, `pagos`, `cosecha`, `conciliacion`) | mes de venta × canal × país × producto (Hoteles/Vuelos/Paquetes/Otros) | `pagos` es solo HTML | `pagos(loadData(fileStore), {desde, hasta, pais?, producto?})` → medio de pago (agrupado en `MEDIOS`), GB vendido, GD, % cancelado. `cohortes`, `ri`, `cosecha` para GD→RI |
| F5 | FVM Negativo | `fvm_negativo.json`, `b2b_gd.aperturas.{medio_pago,cuotas,aerolinea,hotel}` | mes × país × producto × valor | **No separa canal** (HTML+API juntos) | solo tx y FVM (sin GB); hoteles = top con FVM negativo |
| F6 | KR Agencias (Sheet) | Sheet `1xm4VvoRUv7d…` hoja `Slide 1 KR Agencias` (filas 1:30); `getRealesAgencias_` / `getBudgetAgencias_` / `getAgenciasOKR` (`Daily_Dashboard/Codigo.js`) | país × mes (Real y BDG) | B2B total | vía SpreadsheetApp shim del módulo `daily` |
| F7 | agencias_okr.json | `1k7OL5De_95QZJHKJek3_i8SpmgROuZ-4` (manual) | país, **solo sep-26** | Sí (`Agencias afiliadas` vs `API`) | JSON chico |
| F8 | recurrencia_b2b.json | `1UI-azcvvJ9MIyOZOft94vhbBibuZ0aa0` (Metabase 171400) | semana × país: agencias frecuentes vivas | B2B (HTML, ventana KRs HTML) | `{cols, rows}` |
| F9 | Real Time | `server/realtime-data.js` (`createRealtime`, Trino) | hora × país × producto × segmento `min` | Sí | hoy vs 4 semanas; no aplica a las pestañas actuales |
| F10 | Datalake (sin pipeline para HTML WORLD) | `data.analytics.bi_pnlop_fact_current_model`, `bi_sales_fact_sales_recognition`, `bi_transactional_fact_products` (hotel_name, flight_validatin_carrier), `prd_payment_methods_fact`, `mkt_users_fact_payments.dues` (cuotas), `data.lake.cartera_b2b` / `raw.cartera_b2b_v1` (agency_code, ag_name, group_code/name, **kam**, director) | transacción | Sí | hay que escribir una query nueva (patrón: `daily_sync.py` CTE `dir_cartera` + `_B2B_PNL_FILTERED_CTE`; `partners_api_sync.py` para cartera) y subirla como JSON a la carpeta del Daily con `ownia_publish.py` |

## 2. Matriz por pestaña

Estado: **DISPONIBLE** / **PARCIAL** / **NO DISP.**

### Tab 1 · Evolución GB · NR · OC (`RAW_MARKET_DATA`, `OPS_RG_DATA`, `SCENARIO_META`, `DATA_BY_BASIS`)

| Campo del mock | Estado | Fuente y cómo |
|---|---|---|
| `gb27/nr27/oc27/ord27` por país, 12 meses (real + RR) | DISPONIBLE | F1 `serie('bl')` (ACT FY27: cerrado + RR en meses abiertos) filtrado `b2b/min`, agrupado por `Pais` y `Fecha`. Meses cerrados: `ultimoCerrado` de pnl-fuente |
| `gb26/nr26/oc26/ord26` (LY) | DISPONIBLE | F1 `serie('ly')` (ACT FY26) |
| Escenario `bgt` | DISPONIBLE | F1 `serie('bg')` |
| Escenario `fc1` | DISPONIBLE | F1 `serie('fc')` (= `fbtb`: el FC1 de conso es el Bridge to Budget) |
| Escenario `rr` | DISPONIBLE | F1 `serie('rrv')` (ACT hasta `lrrHasta` + RR vigente) o `bl` |
| Escenario `lrr` | DISPONIBLE | F1 `serie('lrr')` (ACT hasta `lrrHasta` + LRR de conso) |
| `OPS_RG_DATA` | DISPONIBLE (con otra forma) | F1 país `rg` (canal min). No existe "OPS" aparte en el canónico; el Hub lo llama "OPS + RG" |
| País "Otros" | DISPONIBLE | F1: `others countries` + `ecuador`. F2/F3: Other Countries/Globales + Ecuador + Uruguay + Paraguay (regla "Globales" del Daily y `lob_country_one_pager`) |
| Toggle "Gestión date / Recognition date" | DISPONIBLE solo gestional | F2 `b2b_gd*` vs `b2b_ri*` (diario) o F3 `ac` vs `ac_ri` (+ `bgt_ri`, `fc_ri`, `rr_ri`, `ly_ri`). Métrica de margen = **FVM/NPV, no OC**. El contable (F1) no tiene base de fecha |
| `RECOGNITION_LAG` (curva 35/45/20) | REEMPLAZABLE | Ya no hace falta modelarlo: RI real en F2/F3; aging venta→reconocimiento en F4 `cosecha` |
| Organic vs nominal | PARCIAL | F1 es nominal; organic con `pnl-fx.js` (como el Hub). Hub MCP da organic por defecto |

### Tab 2 · Demanda · Agencias

| Campo | Estado | Fuente / qué falta |
|---|---|---|
| Agencias activas mensuales FY27/FY26 (`agenciesMonthly.active27/26`) | PARCIAL | F6 (real y BDG por país, mes vigente, B2B sin abrir canal) y F7 (solo sep-26, sí separa HTML). Serie mensual HTML con LY: **Datalake** (COUNT DISTINCT agency_code con venta, `parent_channel='Agencias afiliadas'`) |
| Activas YTD (`activeAgenciesYTD`) y YoY | NO DISP. | Datalake (distinct YTD) |
| Agencias al 80% GB / Pareto (`paretoCurve`, `pareto80Count`) | NO DISP. | Datalake: GB por agency_code → curva |
| Top 60 agencias (código `AG-`, nombre, país, KAM, GB, YoY, share, ticket, orders) | NO DISP. | Datalake: pnlop/ventas por agency_code + `cartera_b2b` (ag_name, group_name, kam, director) |
| Top 8 agencias mensual | NO DISP. | idem |
| Recurrencia / frecuentes | PARCIAL (extra) | F8 semanal por país |

### Tab 3 · Métodos de pago

| Campo | Estado | Fuente / qué falta |
|---|---|---|
| GB YTD por medio, share, Δpp vs LY, YoY (`paymentsYTD`) | DISPONIBLE | F4 `pagos()` con `desde/hasta` FY27 y el mismo tramo FY26 (`gb_gd` o `gb_bruto`), filtro país. Desde 2025-01 |
| Mix mensual 100% (`paymentsMonthly100`) | DISPONIBLE | F4 `pagos` por `mes_venta` (agrupar con `medio()` de embudo-b2b.js) |
| Cuotas con tarjeta (`installmentsData`: 1, 3x, 6x, 9/10x, 12x, s/d) | PARCIAL | F5 `aperturas.cuotas`: solo cantidad de tx y FVM, HTML+API mezclados. Por GB y solo HTML: **Datalake** `mkt_users_fact_payments.dues` (query `_fvm_apert_pago_cte` de daily_sync.py ya lo une) |

### Tab 4 · Qué vendemos

| Campo | Estado | Fuente / qué falta |
|---|---|---|
| GB, orders, ticket por producto YTD + YoY (`productsYTD`) | DISPONIBLE | F2 `producto_original` (diario, GD/RI, con LY) o F1 `Producto` (contable). Productos reales: Hotels, Flights, Packages General, Dest. Serv., Cars, Insurance, Cruises, Vacation Rentals, Bundles |
| Mix mensual por producto (`productsMonthly`) | DISPONIBLE | idem por mes |
| Top 25 hoteles / rutas-aerolíneas / actividades (`PRODUCT_CATALOG`) | NO DISP. | Datalake `bi_transactional_fact_products` (hotel_name, flight_validatin_carrier; destino de actividades). F5 tiene aerolínea y hotel solo en FVM/tx y mezclando canales |

### Tab 5 · Ejecutivos (KAM)

| Campo | Estado | Fuente / qué falta |
|---|---|---|
| KAMs activos, agencias/KAM, GB/KAM (último mes cerrado y LY) | NO DISP. | Datalake: `cartera_b2b.kam` × ventas por agency_code |
| Tabla YTD por KAM (incl. `SIN KAM`) | NO DISP. | idem |
| Corte por **director** (nivel arriba del KAM) | DISPONIBLE (sustituto) | F2 `b2b_gd_dir`/`b2b_ri_dir` (gcarne, marcio.nogueira, paola.penarete, Sin director), con LY |
| `KAMS_DIRECTORY` | NO DISP. | `cartera_b2b` (kam, director, agencias) |

### Tab 6 · Comisiones

| Campo | Estado | Fuente / qué falta |
|---|---|---|
| Comisión total YTD, % s/GB, YoY, mensual | DISPONIBLE | F1 línea `P&L N1='affiliates'` (N2 `third party commissions`, N3 sales & marketing), b2b/min, por país y mes, todos los escenarios. Gestional: F3 métrica `affiliates` (GD y RI) |
| Agencias comisionadas, concentración top 10, scatter Top 60 por agencia | NO DISP. | Datalake: pnlop por agency_code (misma query de agencias) |

### Tab 7 · One Pager país

| Campo | Estado | Fuente |
|---|---|---|
| KPIs YTD GB/NR/OC + cierre FY + mini evolutivos | DISPONIBLE | F1 (igual que Tab 1). Equivalente existente: `getCountryPageData` (Dashboard_B2B_WLs/Codigo_country_page.js) y `lob_country_one_pager` (contable último mes cerrado + gestional MTD vía `getCountryMTD` del Daily) |
| Bloques que reusa de Tabs 2–6 | según cada tab | agencias/KAM/top N quedan NO DISP. hasta tener la query de Datalake |

### Tab 0 · Copiloto

Usa el contexto agregado de las otras pestañas: queda tan real como ellas. El proxy de Toqan ya existe (`server/html-world.js`, `toqanProxy`, `TOQAN_API_KEY`).

## 3. Inconsistencias mock vs real

1. **Nivel del negocio**: el mock da GB YTD $320.4M, NR $37.2M, OC $9.1M, 425.8K órdenes, YoY GB ~+13%. Real HTML abr–nov FY27 por gestión (F2): GB **$367.8M**, NR $37.3M, FVM $12.4M, **620.7K** órdenes; FY26 mismo tramo GB $211.6M → YoY **+74%**. Contable (F1, abr–oct, local): GB $297.8M, NR $34.2M, OC $7.9M, 369.9K órdenes. Cierre FY27 contable (`bl`): GB $535.0M / NR $61.3M / OC $14.8M / 647K; BGT $492.6M / $54.3M / $11.7M / 871K; FY26 $346.4M / $37.6M / $7.5M / 492K.
2. **Meses cerrados**: el mock fija real abr–nov (`LAST_CLOSED_IDX = 7`) y RR dic–mar. Contable: `PNL_ULTIMO_CERRADO` default **2026-10-01** (secreto que se mueve a mano; local tiene `actuals.json` abr–oct) → nov puede ser RR en el Hub. Gestional: real al 30/11 (Daily) y al 03/12 (Managerial). El índice de corte tiene que venir del endpoint (`ultimoCerrado`), no ser constante.
3. **Escenarios**: FC1 real = real abr–**jul** + forecast ago–mar (el mock usa abr–jun). LRR real = ACT hasta `lrrHasta` (sep) + LRR oct–mar (el mock: real hasta oct). RR = desde el mes siguiente al último cerrado. En el Daily, el budget diario llega solo a dic-26 y el RR a dic: para FY completo, F1 o F3.
4. **OPS + RG**: mock NR −$0.80M y OC −$1.40M. Real (`rg`, canal min, abr–oct): GB 0, NR ≈ 0, **OC +$4.70M** (positivo); en el Daily RG FVM +$5.0M abr–nov. Invariante NR/OC Total = Σ países + RG se mantiene, pero el signo cambia.
5. **Mix de países** (GB gestional YTD): real Brasil 51%, México 23%, **Colombia 13%**, Argentina 6%, Chile 4%, Perú 1%, Otros 0,5%. Mock: Brasil 36%, México 22%, Argentina 16%, Colombia 12%, Chile 7%, Perú 4%, Otros 3%. Chile real **+67%** YoY (mock −3,4%). Perú contable OC +$0.02M (mock negativo). Ecuador: en FY26 tenía HTML ($1.6M), en FY27 casi cero.
6. **Comisiones**: mock 8,40% s/GB. Real `affiliates` = **3,13%** contable (−$9.33M / $297.8M abr–oct) y 3,46% gestional (F3, abr–nov). La comisión es línea de S&M negativa en el P&L.
7. **Medios de pago**: mock TC 67%, "Transferencia/PIX" 18%, "Línea de crédito agencia" 11%, débito 4%. Real (F4, GB vendido abr–nov): TC 47,3%, Reservá y pagá después 21,5%, Efectivo 10,0%, Pago diferido 7,6%, Débito 5,1%, Cuenta de agencia 3,1%, sin dato 2,1%, otros. No hay categoría PIX: las categorías tienen que salir de `MEDIOS` (embudo-b2b.js).
8. **Productos**: mock Hoteles 47% (ticket $759), Vuelos 31% ($657), Paquetes 13% ($1.418), Actividades 5%, Autos & Otros 4%. Real: Hotels 33,2% ($443), Flights 30,4% ($905), Packages 29,7% ($814), Dest. Serv. 4,9% ($327), Cars 1,2%, Insurance 0,5%, Cruises 0,2%.
9. **Agencias**: mock 15.120 activas YTD. Real: 9.444 agencias HTML activas en **sep-26** (F7, un mes, no YTD). No hay base para comparar el YTD.
10. **OC vs FVM**: el toggle gestión/reconocimiento solo existe en el gestional (F2/F3), que mide FVM/NPV, no OC. Con "Recognition" el tablero no puede mostrar OC contable: hay que mostrar FVM o deshabilitar OC.
11. **GD vs contable**: GB gestional abr–oct ≈ $320M vs contable $297.8M (bases distintas). No mezclar F1 y F2 en una misma tarjeta sin rotular la fuente.
12. **Organic / versión**: el Hub muestra organic por defecto y, con corte por canal, "Excluding PPA". F1 es nominal AS REPORTED + ajustes. Al validar contra el Hub, pedirlo nominal o aplicar el FX de `pnl-fx.js`.
13. **Nombres de países**: F1 en minúscula y sin acento (`mexico`, `peru`, `others countries`); F2/F3 `Mexico`, `Peru`, `Other Countries`/`Globales`; el mock usa `México`, `Perú`, `Otros`. Hace falta un mapeo único en el endpoint.

## 4. Recomendación para `GET <base>/html-world/data` (implementada, histórica)

**Implementado (2026-12-16) en `server/html-world-data.js`; lo de abajo es el diseño original, histórico. El punto 7 quedó resuelto por `html_world.json` (§5), no por `html_world_agencias.json`.** Diseño: `server/html-world-data.js` con un `htmlWorldApi(fileStore, pnlFuente, params)`:

1. **P&L (Tabs 1 y 7)**: `await pnlFuente.listo()` y después `pnlFuente.serie('bl'|'ly'|'bg'|'fc'|'rrv'|'lrr')`. Filtrar `LoB='b2b' && Canal='min'`, agrupar por país mapeado (Otros = others countries + ecuador; `rg` → `OPS + RG`) y mes fiscal (índice 0 = abril). Devolver `{gb, nr, oc, ord}` × escenario × país × 12 meses, más `ultimoCerrado` y `lrrHasta` para pintar real vs RR. Con 503 (sin conso) responder el motivo, sin caer a mocks.
2. **Gestional / base de fecha (toggle)**: `fileStore.findByName(DAILY_FOLDER_ID, 'daily_b2b_data.json')`, filas `parent_channel='Agencias afiliadas'`, agregadas a mes: `b2b_gd*` (gestión) y `b2b_ri*` (reconocimiento), FY26 = `b2b_gd_ly` (abr–dic-25) + `b2b_gd` (ene–mar-26). Para escenarios mensuales en RI: `_actuals_gestional.json` → `b2b_min.{ac,ac_ri,bgt,bgt_ri,fc,fc_ri,rr,rr_ri,ly,ly_ri}`. Métrica de margen = FVM.
3. **Pagos (Tab 3)**: `require('./embudo-b2b').loadData(fileStore)` + `pagos(data, {desde, hasta, pais})`, FY27 y el mismo tramo FY26.
4. **Productos (Tab 4)**: F2 por `producto_original` (o F1 por `Producto`).
5. **Comisiones (Tab 6)**: F1 `P&L N1='affiliates'` (b2b/min) por país × mes × escenario.
6. **Directores (Tab 5, sustituto)**: F2 `b2b_gd_dir`.
7. **Agencias, Pareto, Top 60, KAM, Top 25 productos y cuotas por GB**: no existe. Hace falta un pipeline nuevo `Daily_Dashboard/html_world_sync.py` (Datalake: pnlop / sales_recognition por agency_code × mes × país × producto, join con `cartera_b2b` para nombre, grupo, KAM y director; hotel_name y carrier; `dues`), que suba `html_world_agencias.json` a la carpeta del Daily (`ownia_publish.py`, agregarlo a `drive-manifest.json`) y se corra con "Actualizar reales". Mientras tanto, esas secciones se muestran como "sin datos", no con mock.

Caché: clave = `pnlFuente.estado().version` + `updatedAt` de los JSON (igual que `embudo-b2b.js`). Respuesta gzip (ya lo hace index.js).

## 5. Contrato de `html_world.json` (pipeline `Daily_Dashboard/html_world_sync.py`, 2026-12-16)

Cubre lo que en §2 figuraba NO DISP.: agencias activas, Pareto, Top agencias, KAMs, comisión por agencia, Top productos,
cuotas por GB y medios de pago con órdenes. Reemplaza al `html_world_agencias.json` que proponía §4.7.

- **Dónde**: carpeta del Daily en Drive (`1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh`), ya agregado a `server/drive-manifest.json`.
  Leer con `fileStore.findByName(DAILY_FOLDER_ID, 'html_world.json')`. ~11 MB (sin espacios).
- **Cómo se genera**: `py Daily_Dashboard/html_world_sync.py --out <archivo>` (local) o `--upload` (Drive + Ownia vía
  `ownia_publish.py`). `--dry-run` solo consulta. Sin DSN ODBC: `DATALAKE_HOST=datalake.despegar.com`. Está enganchado a `daily_sync.py` (bloque "HTML WORLD", como el embudo): corre con "Actualizar reales" y no corta la sync si falla.
- **Alcance**: solo HTML (`parent_channel = 'Agencias afiliadas'`, sin API). Meses `2025-04` (FY26) hasta `hasta` (FY27,
  el mes en curso queda parcial).
- **Base**: fecha de **reconocimiento** con las definiciones de la query RI del Daily (`build_b2b_ri_query`: se reusan sus
  CTEs, componentes, joins y WHERE). `gb` = `SUM(gestion_gb)`; `ordenes` = transacciones distintas por mes × país × agencia;
  `nr` = suma de componentes de Net Revenue; `comision` = línea `affiliates` (negativa, como en el P&L). Montos USD nominales,
  enteros. No es el P&L contable (F1): ver cuadre abajo.
- **País** (`pais`): `Brasil`, `México`, `Argentina`, `Colombia`, `Chile`, `Perú`, `Otros` (= Other Countries + Ecuador +
  Uruguay + Paraguay del Daily, que en el contable caen en `others countries` / `ecuador`). Sin `OPS+RG`.
- **Mes** (`mes`): `'AAAA-MM'` calendario. Año fiscal: abr–mar (`'2026-04'` = FY27).

Raíz: `{actualizado: 'AAAA-MM-DD', desde: '2025-04-01', hasta: 'AAAA-MM-DD', canal, base, nota, agencias, cartera,
productos_top, cuotas, medios_pago, totales_mes}`. Cada bloque es `{cols: [...], rows: [[...], ...]}`; dimensiones string,
métricas int. Filas con todas las métricas en 0 no se incluyen.

| Bloque | cols | Ejemplo de fila |
|---|---|---|
| `agencias` | `mes, pais, agency_code, gb, ordenes, nr, comision, kam_mes, fvm` | `["2026-10","Brasil","AG00012345",48210,37,5120,-1450,"nombre.kam",2310]` |
| `cartera` | `agency_code, agency_name, grupo, kam, director` | `["AG00012345","Agencia X","Grupo X","nombre.kam","nombre.director"]` |
| `productos_top` | `mes, pais, tipo, nombre, gb, ordenes` | `["2026-10","Brasil","aerolinea","AD · Azul",1941013,2689]`, `["2026-10","Brasil","ruta","SAO-MIA",…]` |
| `cuotas` | `mes, pais, cuotas, gb, ordenes` | `["2026-02","Brasil","6",1366965,1407]` |
| `medios_pago` | `mes, pais, medio, gb, ordenes` | `["2026-03","Argentina","DEBIT_CARD",97589,364]` |
| `totales_mes` | `mes, gb, ordenes, nr, comision` | `["2026-02",30948743,39183,3109985,-994694]` |
| `destinos` (2026-12-16) | `mes, pais, producto, destino, gb, nr, fvm` | `["2026-11","Brasil","Hotels","MAD",61220,5690,2886]` |
| `destinos_cat` | `destino, ciudad, pais_codigo, pais_destino` | `["MAD","Madrid","ES","España"]` |

- `agencias` + `cartera` (unir por `agency_code`; los atributos van aparte porque repetidos por fila el JSON pesaba 23 MB):
  **agencias activas = `agency_code` distintos con `ordenes > 0`** en el mes (o en el YTD), no `gb > 0`; Pareto/Top N = ordenar por `gb`
  entre las activas; comisiones por agencia = `comision`.
- **KAM histórico**: `kam_mes` = KAM de la foto de `data.lake.cartera_b2b` de **fin de ese mes** (MAX(`partition_date`) <= último día del
  mes; abr–ago-25 no tienen foto y usan la más vieja, 19-08-25). Ranking de KAMs = cada fila `agencias` va al `kam_mes` del mes (GB YTD =
  suma de los meses que manejó, también el LY). `cartera.kam` / `director` = **foto más reciente** (solo para el nombre y el director;
  el KAM de hoy sirve de respaldo si el json no trae `kam_mes`). `kam = 'SIN KAM'` si falta o es TBD/TEST/N/A; `director = 'Sin director'`
  si falta o es TBD/TEST. Agencia fuera de la cartera: nombre y grupo = el código. El endpoint expone `agenciasMeta.kamBase`
  (`'fin de cada mes'` | `'foto de hoy'`).
- `productos_top`: `tipo` ∈ `hotel` (`hotel_name`, incluye el hotel de un paquete y alquileres), `aerolinea`
  (`flight_validatin_carrier`, **`'COD · Nombre'`**, p. ej. `'LA · LATAM'`; el server lo parte en `codigo` + `nombre` y el tablero muestra "Nombre (LA)"; json viejo = solo el código), `ruta`
  (Origen–Destino del vuelo, `'SAO-MIA'`; el endpoint lo saca de `productosTop` a `topRutas`; **no sumar con aerolíneas**: son los mismos vuelos), `actividad` (`destination_service_service_name`:
  excursiones, traslados, tickets, espectáculos; sin asistencia al viajero). Top 60 por `tipo × pais × año fiscal` (por GB);
  el resto suma en `nombre = 'Otros'`. Autos, seguros y cruceros no están (por eso Σ gb < `totales_mes`). Las órdenes de
  `Otros` y entre tipos no son sumables a nivel transacción (un paquete cuenta en hotel y en aerolínea).
- `cuotas`: `MAX(dues)` de la transacción en `mkt_users_fact_payments` como texto (`'1'`, `'3'`, `'6'`, `'10'`, `'12'`…;
  0 → `'1'`; `'s/d'` sin dato). El tablero arma los buckets (1, 3x, 6x, 9/10x, 12x, s/d).
- `medios_pago`: código crudo de `channels_bo_product.payment_methods` (`CREDIT_CARD`, `REMOTE,CREDIT_CARD`, `CASH`,
  `DEFERRED`, `DEBIT_CARD`, `AGENCY_ACCOUNT`, `WALLET`…; `''` sin dato), el mismo de `embudo_b2b.json`: agrupar con `medio()`
  de `server/embudo-b2b.js`. Ojo: base reconocimiento (embudo es por fecha de venta).
- `fvm` (en `agencias`): FVM (margen) de la transacción, USD enteros, base reconocimiento, sin ajuste RG. Sin la columna (json viejo) los
  campos `fvm*` / `ocEst*` del endpoint salen `null` y el tablero no muestra las columnas.
- `totales_mes` = Σ `agencias` por mes (control de cuadre).
- `destinos` (¿En qué vendemos?, Pestaña 4): **base GESTIÓN** (fecha de reserva; mismas CTEs / componentes GD / joins que `build_b2b_gd_query` del Daily, canal HTML),
  USD nominales. `producto` = `producto_original` del Daily (Hotels, Flights, Packages General, Dest. Serv., Cars, Insurance, Vacation Rentals…); `destino` =
  `destination_city_code` de `bi_transactional_fact_products` (en un paquete cada componente trae su destino, por eso GB / NR / FVM suman exacto por producto),
  solo las 300 ciudades con más GB (`TOP_DESTINOS`) llevan código propio: el resto va a `'~XX'` (otras ciudades del país destino XX) y `'?'` = sin destino.
  `destinos_cat` = destino → ciudad, código y nombre del país destino (sufijo de `destination_city`). Sin órdenes (no son sumables entre destinos). Es opcional: si la
  query falla, html_world.json se publica sin el bloque y la UI muestra «sin dato». GB suma lo mismo que `b2b_gd` del Daily (nov-26: 47,7M); FVM sin ajuste RG.
  El server lo agrega a YTD cerrado vs mismo tramo LY (`agregarDestinos` en `server/html-world-agencias.js` → `destinos` del payload: `{rows: [pais, producto, destino, gb27, nr27, fvm27, gb26, nr26, fvm26], cat}`).

**Payload de `GET <base>/html-world/data` (2026-12-16)** — además de `meta`, `markets`, `ops`, `productos`, `comisiones`, `pagos`, `agencias`,
`productosTop`, `cuotas`, `mediosPago`, `agenciasMeta`, `disponibilidad`, `faltantes`:
- `meta.ultimoCerrado` = máx(secreto `PNL_ULTIMO_CERRADO`, mes detectado en la tabla de conso: un mes ya terminado, después de `lrrHasta`,
  con ACT ≠ RR; solo si en los meses abiertos ACT = RR). `meta.cierre = {secreto, detectado, motivo, fuente}`. Solo HTML WORLD.
- `organic`: `{disponible, base: 'organic (TC Budget FY27)', regla, sinTc, faltanTc, markets, ops}` o `{disponible: false, motivo}`.
  USD nominal × TC real / TC Budget FY27 del mes, por país, con el FX de conso (`pnl-fuente canon().fx`, `fxParaOrganic`); FC1 / LRR / RR con
  su propio TC, Budget sin convertir; LY al TC Budget del mismo mes fiscal FY27 (el YoY da igual que el del Hub). Sin TC (Other Countries,
  Paraguay) = nominal; OPS + RG con el TC de Brasil. Valida: oct-26 organic/nominal = 0,969.
- `gestion`: base fecha de reserva desde `daily_b2b_data.json` (`b2b_gd` + `b2b_gd_ly`, Agencias afiliadas), mismo contrato que `markets`;
  `oc*` = **FVM** (no hay OC por fecha de reserva); meses cerrados = real, abiertos = `b2b_runrate_gd` (si no, FC1); escenarios del Daily
  (`b2b_budget_gd`, `b2b_forecast_gd`, `b2b_lastrunrate_gd`). `meta`: `hasta`, `parcial` (mes en curso), `realFueraDeCorte`,
  `fuenteMes`, `escenarios` (meses que cubre cada uno), `avisos`; `gestion.organic` igual a TC Budget. Código: `server/html-world-bases.js`.
  Valida: nov-26 GB 47,78M · órdenes 81.779 · NR 4,95M · FVM 1,59M.
- `topRutas[pais] = {top: [{nombre, gb27, gb26, ordenes27, ordenes26, yoy}], otros}` (Top 25, YTD cerrado vs mismo período LY).
- `agencias[pais]`: `fvmYtd27`, `fvmYtd26`, `ocEstYtd27`; `top[]`, `comisiones[]` y `kams[]` con `fvm27`, `fvm26`, `ocEst27`.
  **OC estimado** = OC contable HTML del mes × país (`markets[pais].oc27`, meses cerrados) × fvm de la agencia / Σfvm del mes × país; si Σfvm ≤ 0, por share de GB. Así la suma de todas las agencias da el OC contable.
  `agenciasMeta.fvmBase`, `ocBase` (`'estimado: OC contable × share de FVM'`), `ocMeses`.

**Cuadre vs P&L contable HTML** (`actuals.json` + `actuals_previos_fy26.json` del `_store`, B2B/MIN, corrida 2026-12-16;
`--pnl <canónico>` lo reimprime): GB FY27 abr–oct **−3,7% a +0,6%** (jul–oct ±0,6%), FY26 **−1,7% a −5,7%**; órdenes
−2,4% a −6,2%; NR **típico −10% a −20%** (rango +10% a −23%; el contable tiene ingresos fuera de la transacción y ajustes); comisión cerca salvo
may/jun-25. Contra el Daily RI (F2) cuadra (oct-26: GB 42,15M vs 42,17M; NR 4,17M vs 4,16M). Conclusión: para totales y
KPIs de NR usar F1; `html_world.json` para cortes por agencia, KAM, producto, cuotas y medio de pago (shares y rankings).

## 6. Estado 2026-12-16

- **Cuadre de `html_world.json` vs P&L contable (abr–oct FY27)**: GB −1,3%, órdenes −3,7%, NR −15%, comisión +3%; Σ agencias = `totales_mes` exacto. Uso: totales y NR del contable; `html_world.json` para rankings, shares, FVM y el reparto del OC.
- **Resuelto** (todo se actualiza solo con "Actualizar reales" y la tabla de conso, sin pasos manuales nuevos): base gestión en la Pestaña 1 (Daily
  `b2b_gd`); organic (FX de conso); último mes cerrado dinámico (máx. secreto / detectado; textos YTD / RR calculados); KAM histórico
  (`kam_mes`, cartera de fin de mes); aerolíneas con nombre y Top 25 rutas; FVM y OC estimado por agencia y KAM.
- **Límites que quedan**: OC por agencia es estimado (el contable no abre por `agency_code`; el real sería `bi_pnlop` por agencia); en base
  gestión no hay OC (se muestra FVM) y el Daily trae Budget por fecha de reserva solo para algunos meses (`b2b_budget_gd`, el resto en 0);
  abr–ago-25 sin foto de cartera (KAM de la del 19-08-25) y director = foto de hoy; medios de pago en base reconocimiento ("Reservá y pagá
  después" ≈0% porque el 72% se cancela; el embudo por venta da 21,5%); Top productos sin autos, seguros ni cruceros; hoteles y actividades
  sin destino (ciudad); la detección del cierre depende de que conso copie el RR en el ACT de los meses abiertos (si no, queda el secreto).
