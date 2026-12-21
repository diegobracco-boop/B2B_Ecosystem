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

## 7. Contrato de `html_venta.json` (pestaña "Venta", 2026-12-17)

Los mismos datos de la pestaña Venta del tablero de API (`Dashboard_Managerial_B2B/b2b-api/data/CONTRACT.md`) del canal HTML, para
copiar su front. Pipeline: `Daily_Dashboard/html_world_sync.py` (`armar_venta`; `daily_sync.py` lo corre solo, aparte de `html_world.json`:
si falla o no cuadra queda el `html_venta.json` anterior). Un archivo en la carpeta del Daily de Drive (+ Ownia, `drive-manifest.json`).
Standalone: `py Daily_Dashboard/html_world_sync.py --solo-venta --dry-run | --venta-out <archivo> | --venta-dir <carpeta> | --upload` (con
`DATALAKE_HOST`; ~8 min, 26 queries).

- **Qué es**: `{canal, nota, daily, venta_mtd, venta_mensual, daily_agencia, ajustes}`; cada clave = su JSON del API (mismas cols, `dic`, `T`,
  vistas `gd` / `ri`, períodos `cy` / `ly`, ventanas de fechas). Mismas CTEs / componentes / joins / WHERE del Daily para HTML
  (`parent_channel = 'Agencias afiliadas'`; gd = fecha de reserva, ri = reconocimiento); metas `raw.b2b_budget_*`, `raw.b2brr_*`, `raw.b2bfc1_*`
  con `lob_canal IN ('B2B-MIN', 'HTML')` (el API usa B2B-MAY). Países con los nombres del Daily (Mexico, Peru, Other Countries...), NO los del tablero.
  `partner_id` nulo = `SIN_ID`. `ajustes` = `{meta, fx, coi: {dia, mes}, coi_metas}` (Organic + COI Brasil, como `ajustes.json` del API; `fx` null si no se pudo leer
  `tc_plana_flat.xlsx`). `daily_agencia` puede venir `null` con `omitido.daily_agencia` (ver Tamaño).
- **`venta_mtd.oc` lo arma el server** (`server/html-world-data.js`, `ocContable`): del P&L contable B2B/MIN (nominal, todos los países + OPS+RG), meses del FY27
  hasta el último cierre y el mismo mes un año antes; `null` si no hay P&L.
- **Server**: `/html-world/data` trae `venta` (mismas claves; las nulas no van) y `disponibilidad.venta` (`real` | `parcial` si el `corte` tiene más de 2 días | `sin_datos`).
  Sin el archivo: `venta` ausente y aviso en `faltantes`. Local: `HTML_VENTA_DIR` = carpeta con `daily.json`, `venta_mtd.json`, `venta_mensual.json`, `daily_agencia.json`,
  `ajustes.json` (`--venta-dir` del pipeline las escribe con esos nombres).
- **Tamaño (compactación; los totales no cambian)**: HTML tiene ~18 mil agencias y ~770 proveedores de Dest. Serv. (API, unas decenas): tal cual el API, `venta_mensual` pesaría
  ~55 MB. Por eso: `proveedor` = top 10 por GB + `Otros proveedores` (todos los archivos); `venta_mensual` y el COI mensual traen las 300 agencias con más GB (≈24% del GB) y el resto
  sumado en agencias sintéticas `OTRAS|<kam>` (con el KAM y el director del KAM, así los filtros de KAM / director siguen exactos; `meta.agencias_top`, `agencias_resto`,
  `cobertura_gb_agencias_top`); `venta_mtd` igual con las 1.500 primeras. El COI Brasil diario lleva agencia solo dentro del mes en curso y del mismo mes LY; el resto del año va con
  `partner_id = '*'`. `daily_agencia` (todas las agencias del mes, ~9 MB) se omite si el total pasa de 25 MB. Perillas (env del proceso): `HTML_VENTA_TOP_PROV`, `HTML_VENTA_TOP_AG`, `HTML_VENTA_TOP_AG_MTD`.
- **Cuadre** (corre en cada sync, si no cierra no se publica): `daily.json` = filas por agencia del mes en curso y del mes LY (GB / orders / NR / FVM, 0,1%); `venta_mensual` GD = `daily.json` en los meses
  completos. El `mensual` baja el piso de partición como el API (enero-feb 2024 incompletos en órdenes / NR).

## 9. Contrato de `recurrencia_agencias.json` (pestaña "Recurrencia", 2026-12-17)

KR "Accelerate Recurrence" (H2, solo HTML): **agencia frecuente = compró en ≥ 3 de las últimas 4 semanas comerciales** (compra = orden no cancelada a la foto del corte, o sea
`roll_frecuentes_vivas` de la card Metabase 171400, la misma que lee el Tracker). Lo arma `Daily_Dashboard/recurrencia_sync.py` (`build_recurrencia_agencias`; también lo corre
`daily_sync.py` con "Actualizar reales"): reusa tal cual los CTE `cal / sem / bo / ord / pais` de `recurrencia_alta_frecuencia.sql` y les antepone la cola `recurrencia_agencias.sql`,
así la definición vive en un solo lugar. Solo: `py recurrencia_sync.py --no-upload --out <carpeta>` (deja los dos JSON y compara contra la card).

- `cortes` (3, del más viejo al más nuevo): `prev` (anteúltima semana cerrada), `ult` (última cerrada = el corte que se mide contra la meta), `cur` (semana en curso, parcial). Cada uno
  con `semana_desde / semana_hasta / foto / estado / mes_comercial / semana_del_mes / semanas_del_mes / lunes_ventana` (los 4 lunes de su ventana).
- `rows[]` = `[agencia, nombre, pais, kam, director, m, gb]`: `m = [prev, ult, cur]`, una máscara de 4 bits por corte (bit w = compró en la semana w de la ventana; w = 0 la más vieja);
  `gb` = USD (`bi_pnlop_fact_current_model`, órdenes vivas hoy, por fecha de reserva) de las 6 semanas que cubren los tres cortes (`semanas`; la última = semana en curso). País = el de la
  card (más órdenes de la agencia) con nombre del tablero (Otros = Other Countries); nombre / KAM / director = cartera más reciente (`cartera_b2b`). ~10,5 mil agencias, ~1,2 MB.
- `meta.control`: frecuentes por corte y país contra `roll_frecuentes_vivas` de `recurrencia_b2b.json` (`ok`, `diferencias`); si no cuadra la pestaña queda `parcial`.

El server (`server/html-world-recurrencia.js`) lo expone en `/html-world/data` como `recurrencia` `{ agencias, serie, targets }` (+ `disponibilidad.recurrencia`): `serie` = `recurrencia_b2b.json`
(semana × país) y `targets` = target mensual del KR por país desde la hoja `Input_OKR` del "Input dashboard B2B+WLs" (espejada; KR Accelerate Recurrence, Budget, Producto Total), con el target
de "No Gestionadas" repartido por país con los pesos de `getRecurTargets` (`Daily_Dashboard/Codigo.js`). `HTML_RECURRENCIA_DIR` = carpeta local con los dos JSON, solo para validar.

## 8. Contrato de `html_producto.json` (pestaña "Producto", 2026-12-17)

Los rankings de la pestaña Producto del tablero de API (`Dashboard_Managerial_B2B/b2b-api/data/CONTRACT.md`: `producto.json`, `producto_meses.json`, `producto_mes_N.json`) del
canal HTML, más un bloque `otros` para los productos que el API no abre. Pipeline: `Daily_Dashboard/html_world_sync.py` (`armar_producto`; `daily_sync.py` lo corre solo,
después de Venta, bloque opcional: si falla o no cuadra queda el `html_producto.json` anterior). Standalone (con `DATALAKE_HOST`; ~25 min la primera vez, ~64 queries
+ 4 de ranking; `HTML_PRODUCTO_CACHE=<carpeta>` guarda el crudo de cada query para probar otros topes en 10 s, solo dev):
`py Daily_Dashboard/html_world_sync.py --solo-producto --dry-run | --producto-out <archivo> | --producto-dir <carpeta> | --upload`.

- **Archivo**: `{canal, nota, actual, meses_idx, meses: {producto_mes_1..N}}`. `actual` = `producto.json` del API (mes en curso vs mismo tramo LY), `meses_idx` = `producto_meses.json`,
  `meses.producto_mes_N` = `producto_mes_N.json` (mes cerrado completo vs mismo mes LY). `/html-world/data` lo expone como `producto` (mismas tres claves) + `disponibilidad.producto`
  (`real` | `parcial` si el corte tiene más de 2 días | `sin_datos`). Local: `HTML_PRODUCTO_DIR` = carpeta con `producto.json`, `producto_meses.json`, `producto_mes_N.json` (nombres del
  API; `scripts/hw-env.js` la toma sola de `_store/_producto_dev`).
- **Tablas de formato API** (idéntico, `vista` gd/ri, `periodo` cy/ly, países del Daily): `hoteles` (dic: pais, cadena, destino_pais, destino_ciudad, hotel, kam, conector, tarifa, proveedor, agencia),
  `vuelos` (texto, sin dic: pais, aerolinea, aerolinea_nombre, ruta, origen_ciudad, destino_ciudad, kam, conector, tarifa, agencia), `ds` (dic propio: pais, tipo, destino_pais, destino_ciudad,
  actividad, kam, conector, proveedor, agencia). Hoteles = `buy_type_code = 'Hoteles'` (incluye los alquileres de buy_type Hoteles, como el Daily), Vuelos = 'Vuelos', ds = Actividades / Traslados /
  Circuito / Servicios en Destino. `conector` viene vacío en HTML (la tabla de conectores casi no cubre este canal).
- **Bloque `otros`** (genérico, para lo que el API no abre; se puede reutilizar para cualquier producto): `{dic, cols, rows}` con
  `cols = [vista, periodo, pais, producto, destino_pais, destino_ciudad, entidad, grupo, agencia, kam, conector, orders, gb, nr, fvm]`; las 9 dimensiones de texto son índices a `otros.dic`
  (`dic.entidad` y `dic.grupo` son listas únicas compartidas entre productos). Una fila por vista·período·país·producto·destino·entidad·grupo·agencia·kam·conector. Productos (7 en total en HTML):
  | producto | tabla | entidad | grupo |
  |---|---|---|---|
  | Hotels | `hoteles` | hotel | cadena |
  | Flights | `vuelos` | aerolínea / ruta | — |
  | Dest. Serv. | `ds` | actividad | proveedor / tipo |
  | Cars (Autos) | `otros` | empresa (`p.provider_description`: Avis, Foco, Movida...) | modelo (`p.car_model`; sin modelo, ACRISS) |
  | Insurance (Asistencia al viajero) | `otros` | plan (`fh.ds_service_name`: "Asistencia Oro") | aseguradora (`p.provider_description`) |
  | Vacation Rentals (Alquileres) | `otros` | propiedad (`p.hotel_name`) | tipo de propiedad (`p.hotel_type`) |
  | Packages General (Carrito) | `otros` | ítem del componente: hotel (`hotel_name`) / aerolínea (nombre) / parque, excursión o traslado (`ds_service_name`) / empresa de autos | componente (`p.product_type`: Hoteles, Vuelos, Universal, Disney, Excursiones, Traslados...) |

  Los 4 productos de `otros` y los 3 de las tablas API cuadran contra el `daily.json` de la venta (gb / nr / fvm, 0,1% o US$ 50) en cada archivo; si no, no se publica. `orders` de Packages se cuenta por
  grupo (una venta de hotel + vuelo suma una orden en cada componente: no sumar órdenes entre grupos). Solo `destino` es confiable en los 4 productos; sin destino no hay otras dimensiones fuera de las listadas. "Corporate"
  no es un producto: no existe en el canal HTML. Sí hay una fila `Bundles` en el `daily.json` (US$ 607 en todo 2026 en gd; se deja en los totales de Venta y no se ofrece como producto).
- **Tamaño (compactación; los totales no cambian)**: tal cual el API pesaría ~52 MB para 4 meses. Cada dimensión de texto se recorta a un top por GB y el resto va a una fila "Otros ..." (el KAM y el director
  de la fila se conservan, así que los filtros de KAM / director siguen exactos; el de Agencia solo es exacto para las top 500, 31% del GB). Perillas (env, `HTML_PRODUCTO_*`): `TOP_HOTEL` 400, `TOP_CADENA` 80,
  `TOP_CIUDAD` 150, `TOP_AG` 500, `TOP_AG_VUELOS` 100, `TOP_PROV` 15 (Dest. Serv.), `TOP_ACT` 100, `TOP_AEROLINEA` 40, `TOP_RUTA` 150, `TOP_CIUDAD_VUELO` 30, `TOP_ENTIDAD` 150 (por producto; en Packages por
  componente), `TOP_GRUPO` 40, `TOP_CIUDAD_OTROS` 80, `MESES` 2, `MES_ESCALA` 0.25 (los meses cerrados usan los topes × esta escala), `MAX_MB` 25. Filas de relleno: 'Otros hoteles', 'Otras cadenas',
  'Otras ciudades · <país destino>' (hoteles / ds / otros; en vuelos 'Otras ciudades, <país>'), 'Otras rutas', 'Otras' / 'Otras aerolíneas', 'Otras actividades', 'Otros proveedores',
  'OTRAS|<kam>' (agencia), 'Otras empresas' / 'Otros planes' / 'Otras propiedades' / 'Otros ítems' (entidad) y 'Otros modelos' / 'Otras aseguradoras' / 'Otros tipos' / 'Otros componentes' (grupo).
  `actual.meta.compactado` y `producto_mes_N.meta.compactado` traen los topes usados, la cobertura de GB de cada top y los valores distintos antes de compactar. Medido con corte 2026-12-16 (default): `actual` 6,1 MB,
  `producto_mes_1` 8,2 MB (hoteles 2,4 · vuelos 3,6 · ds 0,5 · otros 1,7), `producto_mes_2` 8,3 MB = 22,6 MB. Con 3 meses ~29 MB, con 4 ~37 MB (aun con `MES_ESCALA` 0,1: 33 MB): el costo es estructural
  (país × destino × KAM × tarifa × proveedor × vista), no de los topes; subir `MESES` exige subir `MAX_MB`.

## 10. Parquet (doble escritura, 2026-12-21)

Migración de los JSON grandes a Parquet consultado con DuckDB en el server. `html_world_sync.py --parquet-dir <carpeta>` escribe, **además** de los JSON
(que no cambian), tablas largas Parquet (zstd), sin `dic` ni índices, strings decodificados, orden estable. Con `--upload` también se suben a la carpeta
del Daily (están en `drive-manifest.json`). Esquema completo: `PARQUET_SCHEMA` en `html_world_sync.py`.

- **De `html_world.json`** (mismas filas y enteros int64): `hw_meta` (una fila: `hasta`, `desde`, `actualizado`), `hw_agencias` (mes, pais, agency_code,
  kam_mes · gb, ordenes, nr, comision, fvm), `hw_agencias_prod` (mes, pais, agency_code, producto, componente, viaje · gb, ordenes, nr, comision),
  `hw_cartera` (agency_code, agency_name, grupo, kam, director).
- **De `html_venta.json`** (solo con `--venta` / `--solo-venta`), con la dimensión nueva **`viaje`** (`Nac` / `Int` / `s/d`, mismo CASE que `agencias_prod`)
  que los JSON no tienen: `hv_daily` (→ daily.actuals), `hv_metas` (→ daily.metas, sin viaje), `hv_mtd` (→ venta_mtd.ventas), `hv_mensual` (→ venta_mensual
  + columna `coi` para ajustes.coi.mes), `hv_daily_agencia` (→ daily_agencia, aunque el JSON lo omita), `hv_coi_dia` (→ ajustes.coi.dia), `hv_coi_metas`,
  `hv_fx` (→ ajustes.fx), `hv_agencias` (maestro de todos los partner_id, reales + `OTRAS|<kam>`), `hv_meta` (el `meta` de cada JSON en texto JSON).
  Métricas float64 **sin redondear**: el JSON se reconstruye filtrando (viaje opcional) → GROUP BY sus claves → SUM → ROUND → sin filas en 0.
  La compactación (top proveedores / agencias, `OTRAS|<kam>`) es la misma del JSON y se decide con el GB total, sin mirar viaje.
- **Subida**: reusa `upload_to_drive` del Daily (mimetype `application/json`; Drive guarda los bytes tal cual).
