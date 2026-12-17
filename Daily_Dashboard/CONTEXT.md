# Daily Dashboard

Script Python que corre diariamente y publica los datos operativos de B2B2C y B2B en Google Drive para que el dashboard GAS los consuma.

## Stack

- **`daily_sync.py`** — script principal (Python). Desde 2026-10-30 se corre con el botón "Actualizar reales" de la portada de Ownia (solo equipo B2B, con contraseña), en el servidor de Ownia: `Ownia_B2B_Ecosystem/server/reales-job.js`, conexión a Trino por HTTPS (`DATALAKE_HOST`) en vez del DSN ODBC. Prueba sin publicar: `DAILY_DRY_RUN_DIR=<carpeta> python daily_sync.py`. Antes (2026-09-25 a 2026-10-30): Windows Task Scheduler 9:45 en la máquina de Tiago Harari (`auto_update_reales.ps1`).
- **`dashboard.html` / `dashboard_weekly.html`** — frontend GAS que lee los JSON de Drive y los presenta al equipo.
- **`Codigo.js`** — Apps Script backend del dashboard.
- **`auth_drive.py`** — setup inicial de credenciales OAuth Drive (correr una sola vez por persona).

## Flujo de datos

```
Datalake (Treasure Data vía ODBC)
  → daily_sync.py  (queries B2B2C + B2B, actuals + LY + budget + run rate)
  → dos JSONs compactos (array-of-arrays)
  → Google Drive (carpeta DailyDashboard, ID: 1lWzfqweyV6Kz1ERkL85ikFcmzmKwGwwh)
      ├── daily_b2b2c_data.json
      ├── daily_b2b_data.json
      ├── okr_h2_managerial.json
      ├── recurrencia_b2b.json ← Accelerate Recurrence (Status KRs H2 del Tracker), ver abajo
      ├── fvm_negativo.json   ← lo lee la landing FVM_Negativo/ (no este dashboard)
      ├── industry_events.json ← SOLO Ownia: solapa "Industry events tracker" (lo arma industry_events_sync.py)
      └── b2c_budget_weekly.json ← SOLO Ownia: Budget B2C por semana ISO × país (lo arma b2c_budget_sync.py)
  → dashboard GAS lee los JSON y renderiza
```

`industry_events.json` (2026-10-24, solo la app de Ownia; Apps Script no lo lee): eventos comerciales de industria
(Cyber Monday, Black Friday, El Buen Fin, Hot Sale, Travel Sale…) por LoB × país × año, armados de los calendarios
de OneDrive "Estacionalidad Diaria" (`Calendario Eventos - WL.xlsx` → B2B2C y B2C, hoja `Eventos` más las regionales
`Sudamerica`/`Brasil`/`Norteamerica`, porque a veces un evento se carga solo en la regional; `Eventos B2B 26-27.xlsx` → B2B),
más el diario de B2B2C y B2C de nov–dic del año pasado, que `daily_sync.py` todavía no publica (su LY llega hasta
fin del mes en curso). Lo arma `industry_events_sync.py`, a mano: no cambia `daily_sync.py` (ejecuta sus queries
desde ese archivo, como `reales.py`) y se vuelve a correr solo cuando cambian los calendarios. Después:
`py Ownia_B2B_Ecosystem/mirror/ownia_mirror.py --module daily`. El año en curso lo toma la solapa de los JSON del
Daily que ya carga. Verificado 2026-10-24: el GB B2B2C de nov-2025 por país coincide con `actuals_ly_fy_rest`.

`fx_implicito.json` (2026-11-09): TC real MTD de los meses abiertos para el Organic del Daily (opción A). `fx_implicito_sync.py` (lo llama `daily_sync.py`) = Σ `c.gross_booking_local_currency` / Σ `c.gross_booking` de B2C por país (`bi_transactional_fact_charges`; no dividir por `gb_without_distorted_taxes_usd`, en AR da 7% menos). `readFxTable_` (Codigo_organic.js) pisa el TC Actuals de tc_plana_flat solo en los meses posteriores a `LAST_CLOSED_MONTH`; los cerrados y el LY siguen con el oficial (cierra con Hub y P&L).

`b2c_budget_weekly.json` (2026-10-27, solo Ownia): Budget de B2C por semana ISO (recortada al año calendario: la 1 de
2026 es 1–4 de enero) × país, todas las marcas / canales / productos, en USD. Sale del CSV semanal que manda Planning
(`budget_2026_b2c.csv`) con `py b2c_budget_sync.py [--csv <archivo>]`, a mano, y después
`py Ownia_B2B_Ecosystem/mirror/ownia_mirror.py --module daily`. Lo usa la sección "Weekly · vs B2C" del Benchmark y su
slide del Flow (`Ownia_B2B_Ecosystem/public/daily-ceo-weekly.js`, servidor `getB2CBudgetWeekly`). Verificado 2026-10-27:
mismo perímetro que el real B2C del Daily (semanas 30–43 entre −17% y +13% del Budget). El CSV cubre ene–dic 2026: para
ene–mar 2027 hace falta el Budget del año siguiente.

**Cruceros B2B Brasil (2026-11-19, antonella.difranco)**: no está en el Datalake. `cruceros_sync.py` (lo llama
`daily_sync.py` después del reemplazo Dest. Serv. API) lee `cruceros_booking_report.csv` de la carpeta del Daily en Drive
(export de la plataforma de cruceros) y suma filas `Brasil · Agencias afiliadas · Cruises` a `b2b_gd` / `b2b_ri`
(y por lo tanto al Tracker y al OKR H2). Confirmadas sin prueba; GD = Data Confirmacao, RI = Data Embarque (hasta ayer);
Total en BRL → USD con el TC implícito B2C de Brasil del mes de confirmación (Cotacao ≠ 1 = ya viene en USD).
**Solo GB y órdenes**: NR y FVM en 0 (el CSV no trae el ingreso de Despegar). Sin LY, budget ni run rate. **Cuando llega un export nuevo** (completo, reemplaza al anterior):
`py cruceros_sync.py <csv>` (resumen) → `py cruceros_sync.py <csv> --upload` → "Actualizar reales" en Ownia; sin commit
ni redeploy (receta en el manual, "Recetas por tarea"). Para probar con un CSV local, `CRUCEROS_CSV=<ruta>`.
Si falta o falla, WARN y el Daily sigue sin cruceros. El P&L Managerial no lo incluye.

`recurrencia_b2b.json`: agencias HTML de alta frecuencia por semana comercial × país. La query es copia de la
card Metabase 171400 (`recurrencia_alta_frecuencia.sql`; si cambia en Metabase, pegar el SQL nuevo ahí). Lo arma
`recurrencia_sync.py`, que `daily_sync.py` llama en cada corrida (subida no fatal) y que también se corre solo para
actualizar únicamente este dato: `python recurrencia_sync.py` (`--no-upload` = solo ver los números). El target
por país lo lee Apps Script directo de Input_OKR (`getRecurTargets`), porque okr.json trae solo el Total.
Junto con él, `recurrencia_agencias.json` (2026-12-17): detalle por agencia (semanas con compra de las últimas 4 en los tres últimos cortes, KAM, país, GB) para la pestaña Recurrencia de HTML WORLD; `build_recurrencia_agencias` + `recurrencia_agencias.sql` (cola de la query de la card; no duplica el calendario). Contrato en `Ownia_B2B_Ecosystem/HTML_WORLD_DATA.md` §9.

`html_world.json` (2026-12-16): base del tablero HTML WORLD de Ownia (agencias, Pareto, Top, KAMs, comisión por agencia, Top productos, cuotas y medios de pago del canal HTML). Lo arma `html_world_sync.py` (Datalake, base reconocimiento, canal HTML) y `daily_sync.py` lo llama en el bloque "HTML WORLD" con "Actualizar reales"; si falla, no corta la sync. Solo: `py html_world_sync.py --dry-run | --out <archivo> | --upload`. Contrato en `Ownia_B2B_Ecosystem/HTML_WORLD_DATA.md` §5. Aparte, `html_venta.json` (2026-12-17): los datos de la pestaña Venta del tablero de API (daily, venta_mtd, venta_mensual, daily_agencia, ajustes) del canal HTML (gd + ri, metas B2B-MIN), compactado por tamaño (top proveedores / agencias + `OTRAS|<kam>`); `armar_venta` en el mismo módulo, bloque "HTML WORLD: Venta" de `daily_sync.py` (opcional, no corta la sync) o `py html_world_sync.py --solo-venta --dry-run | --upload`. Contrato en `HTML_WORLD_DATA.md` §7. Y `html_producto.json` (2026-12-17): los rankings de la pestaña Producto del tablero de API (producto.json + producto_meses.json + producto_mes_1..4.json: hoteles / vuelos / Dest. Serv., gd + ri) del canal HTML, compactado por tamaño (tops por env `HTML_PRODUCTO_TOP_*` + filas "Otros ..." / `OTRAS|<kam>`, totales exactos) y controlado contra el `daily.json` de la venta; `armar_producto`, bloque "HTML WORLD: Producto" de `daily_sync.py` (opcional, ~25-30 min, no corta la sync) o `py html_world_sync.py --solo-producto --dry-run | --producto-dir <carpeta> | --upload`. Contrato en `HTML_WORLD_DATA.md` §8.

`fvm_negativo.json`: tres queries extra (`build_b2b_fvm_neg_query`, `build_b2b2c_fvm_neg_query`) que reusan
las piezas de las queries B2B/B2B2C de arriba con `transaction_code` en la apertura. Si fallan o su FVM total no
cuadra con el del Daily, ese JSON no se sube y el resto sigue igual. Al tocar `_B2B_COMPONENTS_*`, `_B2B_JOINS_*`,
`_b2b_where_*` o `build_actuals_query`, el cambio impacta también a FVM Negativo (y a `reales.py`).

## Credenciales

El `.env` con usuario/password del Datalake vive en `../credenciales/.env` (gitignoreado). La variable `RUTA_ENV` en `daily_sync.py` apunta ahí usando `Path(__file__).parent.parent`.

Las credenciales OAuth de Drive (`credentials_drive.json` + `token_drive.json`) van dentro de esta carpeta, también gitignoreadas.

## Setup inicial (por persona)

1. Copiar credenciales del Datalake a `../credenciales/.env`:
   ```
   USER=tu_usuario
   PASSWORD=tu_password
   ```
2. Instalar dependencias: `pip install -r requirements.txt`
3. Obtener `credentials_drive.json` de Google Cloud Console (proyecto DailyDashboard, OAuth desktop)
4. Correr `python auth_drive.py` — abre el navegador, autorizás una vez, queda guardado en `token_drive.json`
5. Programar `daily_sync.py` en Windows Task Scheduler: diariamente a las 08:00

## Tier de partners (B2B2C)

Cada fila B2B2C (`actuals`/`budget`/`runrate`) trae el campo `tier` (desde `raw.comdev_cartera_b2b2c_historic.estatus_tier`; actuals por `partner_id`, budget/runrate por partner × país en `daily_sync.py:_map_tier`, con fallback a nivel partner). El tab "Flow Semanal" de `dashboard.html` lo lee directo de los datos (filtro por Tier) — no depende de ningún archivo ni script aparte.

Budget FVM de **Viajes Naranja FY27** (2026-11-30): hubo una redistribución del FVM del Budget que todavía no está en `raw.b2b_budget_gd`. `budget_ajustes.py` (`NARANJA_FVM_FY27`, sacado de "Ajuste_FVM_Budget_valores.xlsx" hoja Budget_Ajustado, por mes × lob_canal × producto × viaje) escala las filas diarias de Naranja en `daily_sync.py` (después de `clean_budget`) para que sumen ese FVM: FY 2,57 M → 0,64 M (~38% → ~10% del NR). GB, órdenes y NR no cambian. Solo Naranja: el archivo también sube Latam y Livelo y no se tocaron, así que el FVM de Budget total B2B2C baja 1,93 M. No aplica a `P&L_Managerial`. Cuando finanzas cargue el budget nuevo en el Datalake, borrar el ajuste.

País de partners B2B2C mal cargados en las proyecciones (budget / run rate / forecast): `pais_rules.py` (`PAIS_OVERRIDES`: CUTC → USA, Bonda → Argentina desde oct-26; H1 queda en Mexico). Lo comparten `daily_sync.py` y `P&L_Managerial/` (actuals_gestional_upload.py); para corregir otro partner se toca solo ahí.

Filtro **Canal** del Daily B2B2C (2026-11-23, al lado de Producto): Online / Call Center / Islas / Tiendas. La regla vive en `canal_rules.py` (compartida con el filtro Canal del P&L Managerial): en actuals / LY sale de la transacción (`canal` en `build_actuals_query`), en Budget / RR / Forecast del `lob_canal` (lo que no es CALL CENTER ni OFF, incluido `B2B2C` a secas, va a Online). En el front se aplica junto con el filtro de director (`dirApplyB2BC_`, `canalSet_`): filtra las filas de B2B2C de toda la página (KRs, métricas, tablas, Benchmark, Flow); no filtra Unique Buyers, Weekly ni emails. Filas sin `canal` (JSON viejo, Forecast reusado) cuentan como Online.

Actuals B2B2C: solo partners de la cartera de ComDev (`AND di.partner_id IS NOT NULL` en `build_actuals_query`, mismo filtro en `P&L_Managerial/actuals_gestional_upload.py:build_b2b2c_query`). Afuera los `partner_data_id` sin cartera (AG…/AP…, KMV, demos; ~USD 8k NR FY27): el total queda apenas por debajo del P&L operativo de Metabase.

## Gotchas

- Auth Drive usa scope completo (`drive`), no el token de clasp (`drive.file`). Si se usa el de clasp da 403 al intentar sobrescribir archivos de otros usuarios.
- `stdout` forzado a UTF-8 porque la consola Windows cp1252 crashea con acentos.
- El script incluye queries B2B (GD y RI) y B2B2C en una sola ejecución; si alguna falla, el resto continúa (bloques try/except individuales).

- **País RG / switch "COI Brasil" (2026-10-27):** `daily_sync.py` (`append_rg_rows` / `add_rg_rows_proj`) y `b2c_budget_sync.py` agregan filas `pais = "RG"` con el cost of installments + efecto financiero de Brasil con signo contrario (FVM; orders/GB/NR en 0) en actuals, LY, budget, run rate, forecast, B2B y B2C. Reemplaza a la columna `fvm_ex_coi_br` (eliminada). Brasil conserva su FVM completo. Excluir = se suman las filas RG; Incluir = RG en 0 (`applyCoiBr_` en `dashboard.html`, `_fvmOf_` en `Codigo.js`, y las capas de Ownia). El Weekly muestra RG como grupo propio solo con Excluir. **Orden de publicación:** primero los syncs, después `/clasp-push` y el redeploy de Ownia. `P&L_Managerial` usa el mismo criterio (`rg_rows.py`).

- **Costos de B2B API con el criterio de Revenue (2026-11-12, Diego)**: `Daily_Dashboard/b2b_api_costs.py` (lo usan las queries B2B GD y RI de `daily_sync.py` y de `P&L_Managerial/actuals_gestional_upload.py`). Solo canal API y solo filas con fecha >= 2026-04-01 (FY27; GD = gestion_date, RI = checkin para API Hoteles / recognition para el resto): el LY y Ene-Mar 2026 quedan con la lógica vieja (decisión: el LY no se ajusta). (1) Conectores de `raw.b2b_rev_api_conectores_ap` (antes `raw.b2b_dim_ap_by_conector`, a la que le faltaban agencias). (2) `white_labels_api` = comisión contractual por partner (AP13248/AP13422 por hotel o destino) + overcommission 0,5% (lista de Revenue) + `net_commission_partner` de channels_bo (salvo channel expedia) + conector; sale la tasa genérica por país. Affiliates de API sigue en NULL. (3) Cancelaciones de API en 0. (4) Efecto financiero de API = costo de cobranza `van_collection_usd - collection_amount_usd` (el `financial_result_usd` de API casi no lo trae). Sin bad debt; revenue tax y backends del Datalake. FY27 abr-oct API: FVM GD 8.339k -> 8.591k, RI 7.944k -> 8.149k. Run Rate y Budget no cambian (se alinean con las próximas proyecciones). El API One Pager (app b2b-dashboard) y RR_AI tienen que replicarlo aparte.


## Status KRs H2 (Tracker): switches de vista (2026-12-16)
- **Vista Cumplimiento / Nominal** (`krNom`, todos los canales): en Nominal las celdas de cumplimiento de las semanas y de los recuadros por país muestran actual / budget (conservan el color). La columna Cumpl. del mes y el OVERALL siguen en %. No aplica en slides.
- **Budget API Original / 2.0** (`krBud2`, solo canal API, adhoc, NO toca el Budget oficial): `BUDGET2_API` = factores por país y mes (ri y gd) que multiplican net_revenue y fvm del budget con parent_channel API; mismo total mensual, otro reparto según el peso real (Argentina con ramp-up 1,25x). Calculado con los JSON del 2026-12-16: si cambia el Budget hay que recalcular. Ambos switches arrancan en la opción actual en cada carga.

- **Budget 2.0, nuevo criterio (2026-12-17)**: el reparto solo mueve budget entre Argentina, Chile, Colombia, Ecuador, México y Perú (mismo método: peso real Abr–Nov + RR dic, ramp-up Argentina 1,25x, forma 50/50, IPF). **Brasil, Globales (Other Countries) y RG quedan igual al original**; el total mensual de API no cambia. Factores recalculados con datos al 2026-12-17 (hay que recalcular si cambia el budget). La slide "Status KRs H2 · API · Budget 2.0" del modo Slides usa los mismos factores.
