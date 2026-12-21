# Ownia_B2B_Ecosystem — el ecosistema B2B en Ownia (migración progresiva)

App Node.js que sirve las landings del ecosistema desde **Ownia** (`https://ownia.despegar.io/b2b-ecosystem`),
**sin reescribir su lógica**: carga los `.js`/`.html` de cada proyecto Apps Script del repo, tal cual, en un contexto
`vm` propio por módulo con los servicios de GAS reemplazados por shims. (`vm` separa los globals de cada módulo,
pero **no es un límite de seguridad**: el código cargado es del repo y se confía en él. Nunca pasarle input del
usuario a `HtmlService.createTemplate(...)` ni a `eval`.) Las agregaciones, reglas y cálculos son literalmente el
mismo código que corre en Apps Script, así los números no pueden divergir por una reescritura.

**Apps Script no se toca.** Las landings GAS siguen siendo las productivas; los pipelines Python, las queries al
Datalake y los JSON de Drive siguen igual. Los módulos con datos se **duplican** en Ownia y corren en paralelo
("en validación"), leyendo una copia espejada de los mismos archivos de Drive. Apps Script se apaga recién cuando
se valida que Ownia da lo mismo (decisión del equipo, módulo por módulo).

## Estado

| Módulo | Ruta en Ownia | Estado |
|---|---|---|
| `Manual_B2B_WLs` | `/b2b-ecosystem/manual` | ✅ migrado (piloto: estático, sin datos) |
| `P&L_Managerial` | `/b2b-ecosystem/pnl-managerial` | ✅ productivo desde 2026-10-30 (Tiago): cualquier @despegar.com; la landing GAS solo muestra el aviso "se mudó a Ownia" con el link (`doGet` detecta Apps Script por `ScriptApp.getService().getUrl()`) |
| `P&L_Accounting` | `/b2b-ecosystem/pnl-accounting` | ✅ productivo desde 2026-10-30, igual que P&L Managerial |
| `HTML WORLD` (código en `html-world/`, React + Vite) | `/b2b-ecosystem/html-world` | 🆕 en "Coming soon", acceso restringido al equipo B2B (`allowedUsers`) hasta el lanzamiento (2026-12-16): tablero B2B canal HTML (MIN). Solo Ownia (sin GAS ni clasp). Build estático en `public/html-world` (`npm run build:html-world`, commitear el build). Data: `GET /html-world/data` (`server/html-world-data.js`): pestañas 1 y 7 = P&L contable B2B/MIN AS REPORTED (base ≈ fecha de reconocimiento; BGT/FC1/RR/LRR/LY), con toggle Nominal / Organic (TC Budget FY27, FX de conso) y, en la 1, base gestión por fecha de reserva (`daily_b2b_data.json`, FVM en lugar de OC; `server/html-world-bases.js`); último mes cerrado = máx(secreto `PNL_ULTIMO_CERRADO`, detectado en conso); pestañas 2–6 (agencias, Pareto, Top, KAMs con FVM y OC estimado, comisiones por agencia, Top productos, rutas, cuotas, medios de pago) = `html_world.json` vía `server/html-world-agencias.js`, que arma `Daily_Dashboard/html_world_sync.py` (corre dentro de `daily_sync.py`). Todo se refresca solo con "Actualizar reales" y la tabla de conso. Límites y pendientes: `HTML_WORLD_DATA.md`. Copiloto: proxy a Toqan con el secreto `TOQAN_API_KEY` (nunca al navegador), solo endpoints permitidos y límite por usuario. Local: `HTML_WORLD_FUENTE=drive node scripts/dev-local.js` |
| `Daily_Dashboard` | `/b2b-ecosystem/daily` | 🔁 en validación (paralelo a GAS). Sin exportar a Slides ni mandar el mail (SlidesApp / MailApp): siguen en GAS. **Solo en Ownia (2026-10-24):** solapa "Industry events tracker" (`public/daily-layout.js`, `layout` en `modules.js`): YoY de los días de evento (sin pre ni post), un evento por vez con selector de evento y país, alineado por día de evento, con B2C de referencia y participación vs B2C por día (línea / (línea + B2C), con Δ pp vs LY, 2026-11-04); la lee de `industry_events.json` con `getIndustryEvents` (`server/gas-extras/daily-industry.js`, `gasExtras` en `modules.js`: funciones de servidor propias de Ownia que se cargan en el contexto del módulo, después de su código). En la misma capa, "Benchmark vs B2C" rearmada para Chief / VPs y directores de país (titular calculado, tarjetas con brecha GB/NR/FVM y B2C como tercera tarjeta, tabla por país abierta con mapa de calor y clic para filtrar, barra fija de país y período, brecha mensual por defecto; Globales = Other Countries + USA + Uruguay + Paraguay en los tres negocios, normalizado en `_benchRows_` y el selector de país, 2026-10-25): envuelve `renderBenchmark_` y compañía y reemplaza `renderBenchPaisTable_`; si se cambian esas funciones en `dashboard.html`, revisar la capa. **Solapa "Tabla adhoc" (2026-11-27, Diego)** (`public/daily-adhoc.js`, pill al lado de Benchmark vs B2C, `?tab=adhoc`): foto de un día de Orders / GB / NR / FVM de B2B2C (fecha de confirmación), B2B MAY (API) y B2B MIN (Agencias afiliadas) por GD, una tabla por negocio y una Total, vs Budget, Run Rate y LY del día; default jue 26/11/2026 vs jue 27/11/2025 (semana 48), editable, filtro de país (multiselección; Globales = Other Countries + USA + Uruguay + Paraguay, Ecuador aparte; RG como entrada propia) y "Descargar Excel" (las cuatro tablas, hoja "Por país" negocio × país × métrica con autofiltro, e Info, con `DailyExcel.workbookFromSheets` de daily-excel.js); lee los raws ya cargados y sigue Organic, COI Brasil, TBD, Canal y Director. **2026-11-28 (Gregorio):** selector de días desplegable con calendario y multiselección (clic, shift+clic = rango, semana entera, atajos), comparado contra los mismos días del LY (mismo día de la semana −364 o misma fecha); columna "Part. vs B2C" en todas las tablas (negocio / (negocio + B2C) en los mismos días y países y su Δ pp vs los mismos días del LY, la misma cuenta que Industry events; de raw.b2c / b2c_ly; sin Orders. Primero fue la resta de YoY negocio − B2C, que daba brechas de +50 pp con B2C cayendo); botón "Summary Comité Ejecutivo" (`?tab=comite`): una sola tabla TOTAL / BRASIL (Brasil + RG) / RESTO × métrica con filtro de LoB Total / MIN / MAY / B2B2C, el mismo selector de días y su Excel. El código GAS del Daily no cambia: el equipo lo sigue publicando con `/clasp-push` sin arrastrar esto |
| `Dashboard_B2B_WLs` (Hub, "P&L Dashboard") | `/b2b-ecosystem/hub` | 🔁 en validación desde 2026-10-23 (paralelo a GAS). **Abierto a cualquier @despegar.com desde 2026-11-03** (antes solo equipo B2B: al resto el menú lo mandaba a Apps Script, sin pills); escribir los textos del Flow mensual (`slides-*`) y marcar slides para el Flow (`flow`) sigue siendo solo de `EQUIPO_B2B` (`noteEditors` con prefijo, `noteEditorsFor` en `server/index.js`). **La versión de GAS queda congelada (2026-10-23): las mejoras van solo acá, sin `/clasp-push`.** Capa propia de Ownia en `public/hub-layout.js` (`layout` en `modules.js`): barra fija con Home + Consolidado/B2B/B2B2C (teclas 1/2/3) + pestañas (Operativo ▾ / Herramientas ▾), vista de entrada para dirección (2026-10-25, validada con el panel de clientes CEO/Chief): encabezado "Contable · real cerrado a … · proyección desde …", frase de lectura con los mayores desvíos de GB por grupo y lo que pasa con NR/OC, grilla GB/NR/OC × negocio con el formato de la presentación de dirección (2026-10-25, `deckHtml`: Consolidado = B2B-MIN, B2B-MAY, B2B2C y Total; B2B o B2B2C = total del negocio y sus grupos de países; cada celda con valor en USD $M, YoY y desvío $ y % vs Goal —vs Budget si el Goal es LY—; año a la fecha y cierre FY proyectado vs Budget en la etiqueta de la fila, de `_state.evo`; badge Organic si está activo), benchmark vs B2C en una línea (`_state.compPnl`), waterfall de GB por grupo y evolución; el resto (Cuadro Resumen con OKR, waterfalls de NR/OC, tablas, drill-down) se mueve a "Ver detalle" plegado (`foldDetail`, mueve nodos del Hub), línea de contexto con la barra "Filtrar…" (2026-10-25: se escribe "brasil b2b sep vs fc", muestra lo que entendió y lo que no, Enter aplica todo con una sola recarga; diccionario de sinónimos en `public/filter-aliases.js`, sin mayúsculas ni acentos, reutilizable en otros módulos; `layout` en `modules.js` acepta una lista de archivos que se cargan en orden) y botón Filtros (el panel se abre como cajón desde la derecha con el fondo atenuado; cierra con "Listo", Esc o clic afuera), precarga de los otros LoB y LoB sincronizado con las secciones embebidas de Ownia (P&L Contable, P&L Managerial, Daily, FVM Negativo). En `dashboard.html` (solo Ownia): Δ $ y Δ % en una fila, columna Total resaltada, leyenda de colores y OKR con el detalle de KRs desplegado ("Ocultar KRs" lo pliega al Total). También solo Ownia (2026-10-25): un solo semáforo (`_deltaState_`: verde ≥ 0%, ámbar −5% a 0%, rojo < −5%; antes las tablas tenían un gris 0–1%), un decimal debajo de 10%, Cuadro Resumen de Consolidado abierto en MAY / MIN por defecto (desde 2026-10-29, como antes) con botón "Agrupar B2B" que las junta en una columna B2B (`_pnlWithB2B_`), MAY/MIN como Mayoristas/Minoristas, y en la evolución los meses posteriores al último real rayados como proyección (antes la serie del baseline los pintaba como reales) con badge del cierre FY. Al final de la página (2026-10-30, `renderOcEvo` en `hub-layout.js`): visión del Operating Contribution, mensual, barras Actuals / Run Rate en un solo azul y Goal en gris, fondo blanco sin grilla ni líneas encima: el YoY % va en una tabla debajo, cada columna alineada con su mes. "Slides cierre de mes" (SlidesApp + Slides API) y los triggers (`preComputeAll`, `keepAlive`) siguen en GAS; `getLastSync` da `null` (lo escribe un proceso de GAS en ScriptProperties). Primera carga ~4 s (sin trigger que precaliente el cache). Hasta el 2026-10-23 tardaba 40–70 s y en Ownia se cortaba a los 55 s: `queryMap_` partía con `split` todas las claves del mapa en cada una de sus cientos de llamadas; ahora usa un índice parseado una vez (`queryIndex_`, mismo resultado byte a byte) |
| `FVM_Negativo` | `/b2b-ecosystem/fvm-negativo` | 🔁 en validación desde 2026-10-23 (paralelo a GAS, cualquier @despegar.com como el webapp GAS). Solo lee `fvm_negativo.json` de la carpeta del Daily |
| `OKR_Producto_B2B2C` | `/b2b-ecosystem/okr-b2b2c` | 🔁 en validación desde 2026-10-30 (paralelo a GAS, cualquier @despegar.com como el webapp GAS). Mismas secciones y formatos, diseño de Ownia (`public/okr-layout.js`: oscuro / claro, Home, `?view=m` abre en Mensual). En GAS los datos van embebidos en `okr_data.js` (no versionado); acá `okr_sync.py` sube el mismo payload como `okr_tribu_producto.json` (carpeta del Daily) a Drive y a Ownia, y `server/gas-extras/okr-payload.js` reemplaza `loadJSON_` para leerlo |
| Resto (One Pager) | — | ⏳ en GAS. La portada linkea a su landing GAS |
| Profit Sharing | — | App propia de Ownia (repo `despegar/pnl-hispa`, https://ownia.despegar.io/pnl-hispa): la portada linkea ahí. El módulo GAS se borró del repo 2026-11-06 |

El registro vive en `server/modules.js` (`ownia: true` = se sirve desde Ownia; `validating: true` = en paralelo a
GAS, la portada muestra los dos links).

## Cómo funciona

```
navegador ──GET /b2b-ecosystem/<modulo>──▶ doGet(e) del proyecto GAS (vm) ──▶ HTML + shim google.script.run
navegador ──POST /b2b-ecosystem/api/<modulo>/<fn>──▶ <fn>(...args) del proyecto GAS (vm) ──▶ { result }
```

- `server/gas-runtime.js` — carga el proyecto GAS (respeta `.claspignore`), arma el contexto `vm` y expone `doGet` y
  las funciones públicas. Desde `/api` solo se puede llamar a funciones globales **declaradas por el proyecto**
  (allowlist armada al cargar: nunca shims, ni heredadas tipo `constructor`, ni las que terminan en `_`). Cada
  ejecución tiene un tope de 55 s (por debajo del idle timeout del ALB) para que una función colgada no bloquee la app.
- `server/gas-services.js` — shims: `HtmlService` (templates con scriptlets `<? ?>`/`<?= ?>`/`<?!= ?>`),
  `ContentService`, `Session`, `Utilities` (formatDate con patrones Java, blobs, digest, gzip), `CacheService` y
  `PropertiesService` (en memoria), `LockService`, `ScriptApp.getService().getUrl()`, `Logger`/`console` → logs JSON.
- `public/gas-client.js` — reemplaza `google.script.run` (con `withSuccessHandler`/`withFailureHandler`/
  `withUserObject`), `google.script.url` y `google.script.history` en el navegador. Se inyecta en el `<head>`
  antes que cualquier otro script, así el HTML de la landing no cambia.
- `public/ownia-nav.js` — navegación en Ownia, inyectada después del shim: el link al Hub GAS del header pasa a
  "🏠 Home" (menú de Ownia, misma pestaña), los links a módulos ya migrados van a su versión de Ownia, la portada
  propia del módulo (`#home-overlay` + "⌂ Inicio") se oculta y se entra directo a `startView` (modules.js); en el
  Manual (sin header) agrega "🏠 Home" arriba del sidebar. GAS no cambia.
- **Zona horaria**: el proceso corre con `TZ=America/Argentina/Buenos_Aires` (la de todos los `appsscript.json`).
  En GAS `new Date().getMonth()` usa la zona del proyecto; sin esto, entre las 21 y las 24 hs daría otro mes/día.

### Servicios GAS soportados

| Soportado | Todavía NO (tiran `ServicioNoMigrado`) |
|---|---|
| HtmlService, ContentService, Session, Utilities (con `unzip`, sin `zip`), CacheService, PropertiesService, LockService, ScriptApp.getService, Logger, **DriveApp (solo lectura, sobre el almacén espejado)**, **SpreadsheetApp (solo lectura, sobre la Sheet exportada a .xlsx por el espejo: `openById`, `getSheetByName`, `getRange`, `getDataRange`, `getValues`, `getLastRow/Column`)**, **XmlService (solo parse/lectura)** | Drive (avanzado), escribir en SpreadsheetApp, **SlidesApp**, MailApp, GmailApp, UrlFetchApp, `Utilities.zip`, `ScriptApp.newTrigger`, Libraries, escribir en DriveApp |

Un servicio no soportado **no se simula**: falla con un error explícito, así nunca se sirve un número inventado.
Un `getFileById` de un id que el espejo no tiene da el mismo error que GAS ("No item with the given ID could be
found…"): si aparece, falta ese id en `server/drive-manifest.json` (`test/manifest.test.js` lo detecta antes).

## Datos: espejo de Drive

Los módulos leen los mismos archivos de Drive que en GAS, por el mismo id. En Ownia esos archivos viven en una
copia espejada:

```
pipelines (sin cambios) ──▶ Drive ──▶ mirror/ownia_mirror.py ──PUT /ingest/files/<id>──▶ almacén (DynamoDB)
                                                                                          │ (memoria de cada instancia)
                                                     landing en Ownia ──DriveApp.getFileById(id)──┘
```

- **Doble escritura (2026-10-27)** — `mirror/ownia_publish.py` (`publish_after_drive`): los pipelines que suben a Drive
  (`daily_sync.py`, `recurrencia_sync.py`, `actuals_gestional_upload.py`, `revenue_gd_builder.py`,
  `profit_sharing_sync.py`, `json_builder.py`, `baseline_builder.py`, `okr_builder.py`, `plana_to_cube.py`, `okr_sync.py`) mandan en el
  mismo paso el MISMO contenido a `/ingest/files/<id>`, con la fecha de modificación que devolvió Drive (se pide con
  `DRIVE_FIELDS` en el `update()`/`create()`), así que el mirror posterior ve "sin cambios". Drive sigue siendo la
  fuente de verdad (también alimenta a los toqans). Nunca corta el pipeline: si Ownia falla avisa (`WARN Ownia`), no
  insiste con el resto de esa corrida y se repara con `py mirror/ownia_mirror.py`. Solo publica lo que está en el
  manifest (por id o carpeta + nombre). Hace falta `credenciales/.env.ownia` en cada PC que corre pipelines
  (`OWNIA_URL`, `OWNIA_INGEST_TOKEN`); sin eso, o con `OWNIA_PUBLISH=off`, no hace nada. El mirror sigue haciendo falta
  para lo que no genera un pipeline (Sheets, `tc_plana_flat.xlsx`) y como reconciliación.
- `server/drive-manifest.json` — qué ids de Drive (y qué archivos por carpeta + nombre) lee cada módulo. **Al agregar un
  `*_FILE_ID` en el código GAS de un módulo migrado, sumarlo acá** (`test/manifest.test.js` falla si no coincide con
  el código GAS). Es también la allowlist de `/ingest`: un archivo fuera de la lista se rechaza (403) aunque el token
  sea válido.
- **Google Sheets** (`*_SHEET_ID`, clave `sheets` del manifest): el espejo las exporta a `.xlsx` con su mismo id y
  `server/gas-sheets.js` las lee como `SpreadsheetApp` (valores calculados; celdas con formato fecha → `Date` en la zona
  del proyecto). Si Drive no deja exportar la planilla entera (tope de 10 MB, p.ej. la de KR Agencias del Daily), el
  manifest lista solo los `ranges` que lee el módulo y el espejo arma el `.xlsx` con la API de Sheets, cada celda en su
  misma posición. Las Sheets se re-bajan en cada corrida: un valor que cambia por fórmula no mueve su `modifiedTime`.
- `mirror/ownia_mirror.py` — baja de Drive (mismo login que los uploaders del P&L, `Inputs_Planning_PnL/token_drive.json`)
  y sube a Ownia solo lo que cambió (compara la fecha de modificación; verifica el md5 de Drive, así contenido y fecha
  son de la misma versión). Guarda id, nombre, carpeta y **la fecha de
  modificación de Drive**: las claves de caché de los módulos (`getLastUpdated()`) dan igual que en GAS.
  Config en `credenciales/.env.ownia`: `OWNIA_URL`, `OWNIA_INGEST_TOKEN` (= `APP_SECRETS.INGEST_TOKEN`).
  Desde una PC del equipo el script pasa Cloudflare Access con la identidad del usuario (verificado 2026-10-21), no
  hace falta service token. `--to-dir <carpeta>` escribe a una carpeta para correr la app en local.
- `server/file-store.js` — el almacén. En Ownia, DynamoDB (`DynamoBackend`, tabla de `APP_SECRETS.DYNAMODB_TABLE`, la
  inyecta Ownia; permisos por el rol de la tarea), con el mismo patrón que `runrate-html` (`RR_AI/HTML-RR/backend/
  reales_store.py`): contenido gzip en pedazos de 350 KB (`pk=mirror_blob#<id>#<sha256>`) y un puntero por archivo
  (`pk=mirror`, `sk=file#<id>`) que se escribe al final — cambiar el puntero es el "commit", nadie lee un archivo a
  medio subir. En local, una carpeta (`FILE_STORE_DIR`). El código GAS es sincrónico, así que lee de una copia en memoria: cada instancia recarga del
  backend al arrancar y cada `FILE_STORE_POLL_MS` (60 s). La recarga es atómica: si falla una lectura no se aplica
  nada y se reintenta en el próximo poll. `/health` informa `data.files`, `lastRefresh` y `error` del almacén.
- **Cuando llega una versión nueva de un archivo se recargan los módulos**: en GAS cada ejecución arranca con los
  globales limpios, acá el contexto vive entre requests y varios módulos memorizan el JSON en un global
  (`_gestionalJsonCache_`, `_fxCache_`…). Sin la recarga servirían datos viejos. Solo se recargan los módulos que
  leen el archivo que cambió (según `drive-manifest.json`): recargar pierde su caché en memoria, y el mirror sube
  archivos del Daily varias veces por día que el Hub no lee.
- **Respuestas con gzip**: las de `google.script.run`, la portada y las páginas de más de 4 KB viajan comprimidas si el
  navegador lo acepta (el Daily manda ~65 MB de JSON → ~11 MB). Los JS propios (`/_gas/client.js`, `nav.js`, layouts,
  `/_portal/ask.js`) se comprimen una vez y, pedidos con su `?v=<hash>`, van con `Cache-Control: immutable` (1 año).
- **Todo corre en un solo hilo**: mientras una función GAS calcula, las demás requests esperan. Una función lenta en
  frío frena a todos los módulos (y pasados 55 s se corta con "Script execution timed out"). Al migrar un módulo,
  medir su carga en frío (`npm run dev` + los tiempos `ms` del log) — ver el caso del Hub en "Estado".
- `/ingest/files` (GET lista, PUT sube) se protege con `Authorization: Bearer <INGEST_TOKEN>`. Sin
  `INGEST_TOKEN` configurado la ruta no existe (404).
- `/ingest/canon/<serie>` acepta además `CANON_READ_TOKEN` (2026-11-30, antonella.difranco): token de **solo lectura** para otros
  proyectos que necesitan el mismo número contable que el P&L Accounting. Con ese token `/ingest/files` da 401. Ver "Consolidador del P&L".

**Buscador de la portada "¿Qué querés ver?" (2026-10-30, Tiago):** debajo del título; la persona escribe o dicta
("cierre contable b2b", "daily b2b2c", "flow semanal", un partner) y la lleva al tablero y a la vista. Determinista, sin
modelo: `public/portal-ask.js` (dictado → `parse` → `route` → caja; usa el diccionario de `public/filter-aliases.js`),
servido junto con `filter-aliases.js` en `/_portal/ask.js`. Los destinos que arma `server/index-page.js` dependen de
quién mira (hasta 2026-11-03 el P&L Dashboard de Ownia era solo para `EQUIPO_B2B` y al resto "cierre contable" lo llevaba a P&L Accounting; hoy está abierto a todo el dominio).
Links que entiende cada tablero: Daily `?tab=` / `?lob=` / `?pais=` / `?partner=` (`public/daily-layout.js`), Hub `?q=`
(se aplica como la barra "Filtrar…") / `?sec=` / `?view=<negocio>` (`public/hub-layout.js`), y los `?view=` de siempre. Partners: salen
del `daily_b2b2c_data.json` del espejo (`server/portal-ask-data.js`). Cada pregunta se registra (`POST /preguntas`,
almacén de notas: módulo `portada`, scope `preguntas-AAAA-MM`, y al log) y el equipo las lee en `GET /preguntas`
(`?formato=json`). Para sumar una frase: agregarla a `test/portal-ask.test.js` y al tema de `TOPICS`. Receta:
`.agents/skills/caja-de-preguntas/SKILL.md`.

**Resumen semanal (2026-11-02, Tiago):** botón de la portada al lado de "Actualizar reales" (lo ve quien puede abrir
el Daily: cualquier @despegar.com) → `GET /resumen-semanal` (`server/resumen-semanal-page.js`). La última semana ISO
cerrada (lunes a domingo, fecha de gestión) de B2B2C, B2B API y B2B HTML y el consolidado: un resumen en texto al estilo
del P&L de B2C (NR y FVM vs Budget con semáforo, países que explican el desvío, YoY de GB / NR vs la tendencia de las
L4W, FVM %GB y desvío vs Run Rate) con botón "Copiar para Slack" (`:red_circle:`, `:flag-br:`…), tarjetas GB / NR / FVM
/ FVM %GB vs Budget, LY, L4W y RR, la serie de 13 semanas (Actual / Budget / LY) y la tabla por país. Los montos los da
`getResumenSemanal` (`server/gas-extras/daily-resumen-semanal.js`, cargada en el Daily y en `cacheFns`): usa las mismas
funciones que el Weekly del Daily (`_wsGetActuals_`, `_wsByChannel_`, `_wsAggWeekly_`…), así que da lo mismo que la
solapa Weekly (verificado al dólar con la semana 43). Montos nominales (sin Organic) y COI Brasil incluido.
Rediseño 2026-11-05 (Tiago, estilo de los bloques Stats / Analytics de React Bits Pro, sin su código): titular calculado,
grilla de tarjetas con dial de % del Budget de NR, tarjetas GB / NR / FVM / FVM %GB con delta y sparkline (al tocarlas
cambian la métrica del gráfico y de los países), área de 13 semanas y barras por país (real vs marca de Budget); la tabla
por país y la nota quedan plegadas. Vista previa con datos inventados: `node scripts/preview-resumen-semanal.js` (puerto 8099).
2026-11-06: selector de semana (la última cerrada por defecto + las 7 anteriores; `getResumenSemanal({year, week})`,
link `?semana=2026-W43`) y "La semana en pocas líneas" arriba de las tarjetas, armado como comentario de desvíos (skill
`variance-analysis` del plugin Finance): Resultado, Puente vs Budget (volumen de GB × take rate, suma exacto el desvío de NR),
Dónde, Tendencia (semanas seguidas del mismo lado del Budget y YoY vs L4W), Rentabilidad y Para mirar (países ≤ −5% con peso,
con cuántas semanas vienen debajo: `streak` por país, NR vs Budget de las últimas 4 semanas).
2026-11-06 (pedido del CEO, one pager para explicar el delta): en "Dónde" y "Para mirar" del resumen, un partner de B2B2C
que pesa (≥12% del desvío o ≥0,8% del Budget) se suma en todos sus países y los países muestran lo que queda. La card
"Dónde se explica" es por país (NR, real vs marca de Budget) y, debajo de Brasil / Argentina / México / Chile en rojo
(≤ −5%), hasta 2 partners con el mismo signo y ≥25% del desvío del país, con la causa (volumen o take rate). El backend
manda `units` (B2B2C partner × país con los alias de `PARTNER_ALIAS_` del Daily; B2B por país, el Budget B2B no trae
agencia) y `ustreak`. Sin botones dentro del one pager (tarjetas fijas, "Ver como tabla" abiertas), el gráfico de la serie
es de FVM, y arriba Semanal / MTD: `mtd` por negocio
(`getResumenSemanal({month: 'YYYY-MM'})`, el mes al último día con reales o uno de los 3 anteriores completo; LY = mismas
fechas del año anterior, serie diaria acumulada y Budget del mes completo para la proyección lineal). Link `?vista=mtd&mes=`.
Organic (2026-11-06): el resumen usa la regla del switch ORGANIC en Budget del Weekly: actuals a TC Budget (`cur`, L4W,
serie, unidades, racha), vs LY con los actuals a TC Actuals LY (`curL`, `l4wL`, `cl`) y vs Run Rate con los nominales
(`curN`). Auditado con los JSON reales de Drive (FILE_STORE_DIR local) contra `getWeeklySummaryData({organic:'budget'})`:
W44 igual en GB / NR / FVM, % vs Budget y vs LY, Brasil y México, para B2B2C, API y HTML; unidades y días suman igual que
los países. El dial es de FVM. Arriba, debajo de Semanal / MTD: "Exportar a Slides" (deck .pptx de 6 slides armado en el
navegador con PptxGenJS 3.12.0 de jsdelivr: portada con tarjetas, en pocas líneas, FVM, una por negocio) y "Copiar link
resumen semanal" (la URL de la vista actual). El partner "TBD" del Budget se muestra como "Partners nuevos (TBD)".

**Agente "Preguntale a Claude" del Resumen semanal (2026-11-19, Tiago):** botón ✦ en la barra de la página → consola a la
derecha (cajón, `askToggle` en `resumen-semanal-page.js`) que contesta en lenguaje natural preguntas tipo CFO ("¿cuánto se viene
cerrando la brecha de FVM vs Budget en B2B2C?"). `POST /api/resumen-semanal/ask` (`server/resumen-agent.js`, mismos permisos
que el Daily y mismo anti-CSRF que el export a Slides): llama a **Toqan** (`TOQAN_API_KEY`, atada a un Agente de Toqan: se le manda el extracto en el primer mensaje y se consulta la respuesta con polling) o, sin esa clave, a la API de Anthropic con **una sola herramienta**,
`consultar_resumen`, que ejecuta `getResumenSemanal` y devuelve un extracto en USD K (serie semanal de 13 semanas actual / Budget / LY,
semana y mes por país, MTD, mensual, COI Brasil). Claude no lee Drive ni el repo ni escribe nada: solo ve lo que ve la página, así
no diverge. **Requiere `TOQAN_API_KEY` (o `ANTHROPIC_API_KEY`) en APP_SECRETS** (opcional `ANTHROPIC_MODEL`, por defecto `claude-sonnet-5-5`); sin
la clave la consola avisa. Límites: 4 vueltas de herramienta, 10 mensajes de historial, 20 preguntas / 10 min por usuario, 50 s.
Las preguntas y los números del extracto salen a la API de Anthropic: confirmar con seguridad / legal antes de abrirlo a todos.

**Actualizar managerial (2026-11-09, Diego):** segunda acción de la misma ventana (`kind: 'managerial'` en `POST /reales`;
`JOBS` en `server/reales-job.js`): corre `pipelines/P&L_Managerial/actuals_gestional_upload.py` (en `PIPELINES` del sync, con
`rg_rows.py`), que trae los reales por día y publica `_actuals_gestional.json` y `_actuals_gestional_weekly.json`. Comparte
contraseña, límite de intentos, memoria mínima y el lock: una sola corrida a la vez entre Daily y Managerial (409 con el nombre de
la que está corriendo). Barra propia (`MANAGERIAL_QUERIES` = 16 consultas, `MANAGERIAL_STAGES`). La ventana muestra "Daily al" y
"Managerial al" (`managerialUpdatedAt`: fecha de `_actuals_gestional.json` en el almacén). Sin los XLSX del Forecast el script reusa
el Forecast del último JSON publicado (ver `P&L_Managerial/CONTEXT.md`).

**Actualización automática diaria (2026-12-02, portada de `Dashboard_Managerial_B2B`):** `programar()` / `revisarHora()` /
`alEntrar()` en `server/reales-job.js`, cableadas en `server/index.js` (`reales.programar()` al arrancar; `alEntrar()` al abrir la
portada, solo si la visita es del equipo B2B: `mayRunReales`, la misma lista del botón). Dos secretos de APP_SECRETS, ambos
opcionales: `REALES_AUTO_HORA` ("HH:MM", hora de Argentina; **sin él no se hace nada, ni a la hora ni al entrar**: comportamiento
idéntico al botón solo) y `REALES_AUTO_ENTRADA=no` (apaga solo la recuperación al entrar). **No cargar `REALES_AUTO_HORA` hasta que
se cierre la recarga del Run Rate (bloque "En curso" de `CLAUDE.md`).** Comportamiento:
- **A la hora** (y hasta 2 h después, si había otra corrida en curso o falló): lanza `daily` y, cuando termina (bien o mal),
  `managerial`, en serie y con el mismo lock; queda con `by: 'automatico'`. La ventana se corta a medianoche: con una hora >= 22:00
  dura menos de 2 h (el resto del día lo cubre la recuperación al entrar).
- **Al entrar** (visita del equipo B2B): recuperación, **solo después de la hora de hoy** y hasta fin del día (sin límite de 2 h): si
  desde esa hora no corrió nada, lanza. Una visita antes de la hora no hace nada ni anula la de la hora (p. ej. manual a las 08:00 +
  visita 08:30: igual corre a las 09:00).
- **"Ya corrió hoy"** = una corrida de esta ejecución que terminó bien o sigue en curso (las fallidas no cuentan) **o** una fecha de
  hoy, desde la hora, de `daily_b2b2c_data.json` / `_actuals_gestional.json` en el almacén (`dataUpdatedAt`; así sobrevive a un
  reinicio). Si el almacén todavía no cargó tras un reinicio (`dataUpdatedAt` devuelve `undefined` = no se sabe) no se lanza nada.
- **Reintentos tras fallas:** máximo 2 lanzamientos automáticos por día y al menos 15 min entre intentos (contador en memoria; también
  cuenta el lanzamiento que el servidor rechaza, p. ej. por memoria). Si el `managerial` encadenado lo rechaza el servidor (503 memoria /
  lock), reintenta cada 60 s hasta 3 veces.
- **Gracia de arranque:** ni la hora ni la visita lanzan en los primeros 5 min de vida del proceso (rolling deploy: la instancia vieja
  puede estar corriendo); se pisa en tests con `opts.graceMs`.
- `GET /reales` (`status`) suma `ultimaAuto: { dia, motivo, dailyExit, managerialExit }` de la última automática lanzada: el estado
  general muestra la última corrida (el managerial), y así un daily fallido no queda tapado.
- Si el botón manual está corriendo no lo pisa. Un redeploy en medio de la corrida la corta (igual que al botón). Tests:
  `test/reales-auto.test.js` (reloj, timers y Python falsos).

**Actualizar reales (2026-10-30):** botón de la portada (`server/index-page.js`), solo para `EQUIPO_B2B` y con
contraseña (`REALES_PASSWORD`, máx. 5 intentos cada 15 min por usuario). `POST /reales` lanza en el servidor
`pipelines/Daily_Dashboard/daily_sync.py` (`server/reales-job.js`, una corrida por vez, corte a los 45 min);
`GET /reales` da el estado, la barra de avance (`progress.pct` / `progress.stage`, calculados con la salida del
script en `advance()`: las 32 consultas llevan hasta el 80 % y después Agregando → Subiendo a Drive → Completado), los
avisos que no cortan la corrida (`warnings`: líneas WARN / AVISO, sin los reintentos) y las últimas líneas de la salida,
que también van al log de la app. Corre con `DAILY_FETCH_WORKERS=4` (en la PC son 6): la primera corrida desde Ownia
(2026-10-30) murió con `QUERY_QUEUE_FULL` de Trino; desde entonces `fetch()` de `daily_sync.py` espera y reintenta
con cola llena sin gastar intentos (`QUEUE_FULL_WAITS`), y escribe la salida línea por línea (`line_buffering`).
Al arrancar loguea la memoria del contenedor y al terminar la memoria máxima del proceso.
**Memoria (2026-10-30):** la corrida llega a ~2,7 GB (medido en la PC, modo Ownia) y el tamaño por defecto de una app
JavaScript en Ownia es 0,5 vCPU / 1 GB. Después de agrandarla, la primera corrida igual murió por memoria (SIGKILL,
14:47 UTC) a mitad de las consultas: Python comparte la tarea con la app, que ya tiene cargados los datos de los
tableros. El botón no arranca si la memoria LIBRE (la de la tarea —el contenedor no tiene límite propio en Fargate, se
usa `os.totalmem()`— menos lo que usa Node y 128 MB para Caddy) es menor a 3.072 MB (`MIN_MEMORY_MB`, se pisa con el
secreto `REALES_MIN_MEMORY_MB`; 0 = no chequear), y al arrancar loguea los tres números. Tamaño recomendado: 1 vCPU / 8 GB
(`manage_app(action="resize", app_name="b2b-ecosystem", cpu=1024, memory=8192)`, solo admins de Ownia). El pipeline va a Trino
por HTTPS (`DATALAKE_HOST`, sin ODBC), sube a Drive con el token de clasp (lo siguen leyendo las landings GAS) y a
Ownia por `/ingest` en `127.0.0.1` (doble escritura de `ownia_publish.py`). Secretos de la app: `DATALAKE_USER`,
`DATALAKE_PASSWORD`, `DRIVE_CLIENT_ID` / `DRIVE_CLIENT_SECRET` (cliente OAuth de clasp), `DRIVE_REFRESH_TOKEN`
(`refresh_token` de `~/.clasprc.json`), `DRIVE_READ_REFRESH_TOKEN` (el de `credenciales/drive_token.<usuario>.json`) y
`REALES_PASSWORD`; hoy son los de Tiago. Van sueltos y no como un JSON entero porque `manage_app_secrets` convierte en
objeto un valor que parece JSON y lo rechaza. Los tokens se escriben en
una carpeta temporal de la corrida y se borran al terminar. La imagen es Debian slim con Python
(`requirements-pipelines.txt`) y el sync copia los `.py` a `pipelines/` (`PIPELINES` en
`scripts/sync-to-ownia-repo.js`). `okr.json` se intenta regenerar igual que en la PC (sin el OneDrive del tracker de
agencias); si falla, avisa y sigue: `python Inputs_Planning_PnL/okr_builder.py` a mano. Un redeploy en medio corta la corrida: se vuelve a tocar el botón
(un corte entre subidas deja el JSON principal nuevo y los derivados de la corrida anterior, igual que si se cortaba en la PC).
El estado de la corrida y el límite de intentos viven en memoria: válido con **una sola instancia** (hoy, desired 1); si se
escala a más de una task, mover el lock a DynamoDB. La salida que se muestra y se loguea pasa por `redact` (tacha los
valores de los secretos y lo que siga a Bearer / password= / refresh_token). Validado el 2026-10-30: corrida en seco
(`DAILY_DRY_RUN_DIR`) por ODBC y por Trino en paralelo → mismas filas y valores; solo ±1 USD de redondeo en ~40 montos
de GB entre 7 millones de valores, y filas en otro orden (no hay ORDER BY).

**Corrida diaria (2026-10-27, reemplazada por el botón):** `Daily_Dashboard/auto_update_reales.ps1` (Task Scheduler en la PC de Tiago) corre el
espejo completo después de `daily_sync.py` (paso 1b). No corta la corrida si falla: Apps Script se publica igual y queda un
AVISO en el log. Esa PC necesita `credenciales/.env.ownia` y el login de Drive de `Inputs_Planning_PnL/token_drive.json`;
sin `.env.ownia` el paso se saltea con aviso. Las demás corridas (P&L, `/actualizar`, uploads a mano) siguen necesitando
`py mirror/ownia_mirror.py` a mano.

## Identidad y acceso

En GAS cada landing es `access: DOMAIN` (solo cuentas despegar.com) y `Session.getActiveUser()` da el mail del
usuario. **En Ownia hay Cloudflare Access adelante** (verificado el 2026-10-21 con `/whoami`): sin login corporativo no
se llega a la app, y Cloudflare manda `cf-access-authenticated-user-email` (más el JWT `cf-access-jwt-assertion`).
Probado: un `cf-access-authenticated-user-email` falsificado por el cliente lo pisa Cloudflare, y el dominio interno
del ALB no es alcanzable desde la red de usuarios. Por eso `TRUSTED_IDENTITY_HEADER` =
`cf-access-authenticated-user-email`. **Pendiente (recomendado):** verificar además la firma del JWT
`cf-access-jwt-assertion` (certs del team de Cloudflare Access), por si algo llegara al ALB sin pasar por Cloudflare.

- **Dominios que cuentan como usuario identificado (2026-11-04, Diego):** `@despegar.com`, `@hoteldo.com` y `@bestday.com`; `@decolar.com` desde 2026-11-09 y `@viajesfalabella.com` desde 2026-11-25 (`ALLOWED_DOMAINS` en `server/identity.js`): gente de las submarcas que quedó con el mail de su marca. Un mail de otro dominio llega sin identidad (401 en los módulos con datos). Que puedan pasar el login de Cloudflare Access lo define la política de Ownia, no esta app.
- `GET /b2b-ecosystem/whoami` muestra qué headers de autenticación llegan (nombre + mail, sin tokens).
- `APP_SECRETS.TRUSTED_IDENTITY_HEADER` = header que pone (y siempre pisa) el proxy de adelante. Sin esa config,
  `Session.getActiveUser()` devuelve `''`: un header que el cliente puede mandar a mano nunca se toma como identidad.
  Solo cuentan mails `@despegar.com`. `x-amzn-oidc-data` (JWT del ALB) no se acepta hasta implementar la
  verificación de la firma.
- **Identidad obligatoria por módulo** (`requiresIdentity` en `server/modules.js`, default `true`): sin usuario
  identificado, el módulo responde 401. Se exige acá y no en el código GAS porque varias guardas de GAS dejan pasar
  cuando el usuario activo viene vacío (p.ej. `requireOwner_` del Daily lo toma como un trigger). Solo el Manual
  (estático) lo tiene apagado. SSO confirmado el 2026-10-21 (Cloudflare Access).
- **Lista cerrada de usuarios** (`allowedUsers` en `server/modules.js`): los módulos en validación con datos del P&L (hoy el
  Hub; P&L Managerial y P&L Accounting hasta el 2026-10-30, cuando pasaron a productivos y abiertos a cualquier @despegar.com; el Daily NO desde el 2026-10-23: lo abre cualquier @despegar.com, igual que su webapp GAS, para
  que el equipo comercial use "OKR Detail") solo los abren las 5 cuentas del equipo B2B (`EQUIPO_B2B`); el resto recibe 403, en la landing y en
  `/api`. Decisión del equipo (2026-10-21) mientras corren en paralelo a GAS.
- `APP_SECRETS.REQUIRE_IDENTITY = "true"` → 401 a TODA la app (portada y Manual incluidos), salvo `/health`.
- **Anti-CSRF en `/api`**: exige `Content-Type: application/json` + `X-Requested-With: google.script.run` (los manda
  `gas-client.js`) y rechaza `Sec-Fetch-Site` distinto de `same-origin`. **Ojo:** todas las apps de Ownia comparten el
  origen `ownia.despegar.io`, así que otra app de la plataforma sí podría llamar a `/b2b-ecosystem/api/*` con la sesión
  de un usuario. **Aceptado por el equipo (2026-10-21):** todas las apps de Ownia comparten ese dominio; la exposición
  se acota con la lista cerrada de usuarios de arriba.

## Configuración (APP_SECRETS, vía Ownia)

| Clave | Para qué |
|---|---|
| `TRUSTED_IDENTITY_HEADER` | ver "Identidad" |
| `REQUIRE_IDENTITY` | ver "Identidad" |
| `EFFECTIVE_USER_EMAIL` | lo que devuelve `Session.getEffectiveUser()` (en GAS: quien deployó) |
| `GAS_PROPERTIES` | `{ "<slug>": { "CLAVE": "valor" } }` → Propiedades del script de cada módulo |
| `CONSOLIDADOR_DB_NAME` | nombre de la base del consolidador del P&L (`consolidador_db`); ver "Consolidador del P&L". Sin esto `/consolidador/*` da 503 |
| `CANON_READ_TOKEN` | token de solo lectura de `/ingest/canon/<serie>` para otros proyectos (no sirve para `/ingest/files`). Opcional; sin él, la ruta solo acepta `INGEST_TOKEN` |
| `PNL_ULTIMO_CERRADO` | último mes con actuals cerrados (AAAA-MM-01, default `2026-10-01`) para el P&L desde el consolidador: **moverlo en cada cierre** |
| `PNL_LRR_HASTA` | opcional (AAAA-MM-01): hasta qué mes el Last RR es actual; por defecto el mes anterior a `PNL_ULTIMO_CERRADO` (el mes recién cerrado compara contra lo que proyectaba el LRR). Solo si conso carga un LRR con otro corte |
| `REALES_AUTO_HORA` | opcional, "HH:MM" (hora de Argentina): activa la actualización automática diaria de reales (daily + managerial); ver "Actualización automática diaria". Sin él no hace nada. **No cargarlo hasta que se cierre la recarga del Run Rate** (bloque "En curso" de `CLAUDE.md`) |
| `CAPTURAS_AUTO` | opcional, "D HH:MM" (0/7 = domingo, 1 = lunes…; hora de Argentina): capturas semanales automáticas, p.ej. `1 08:00`. Ver "Capturas semanales del Tracker". Sin él, solo el botón |
| `CAPTURAS_USER_EMAIL` | opcional: identidad con la que la automática abre el Tracker (default `capturas-automaticas@despegar.com`) |
| `CAPTURAS_FOLDER_ID` / `CAPTURAS_MIN_MEMORY_MB` | opcionales: otra carpeta de Drive (default: carpeta propia "Capturas semanales B2B", creada por el job y compartida con EQUIPO_B2B; el token drive.file no ve carpetas creadas a mano) / memoria libre mínima (default 1536, 0 = no chequear) |
| `REALES_AUTO_ENTRADA` | `no` apaga solo la recuperación al entrar a la portada (queda la de la hora). Opcional; requiere `REALES_AUTO_HORA` |

`BASE_PATH` y `PORT` los inyecta Ownia. Nada de credenciales en el código. Ownia también inyecta, por la base Aurora de la
app, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` (`ownia_b2b_ecosystem`), `DB_ENGINE` y `DATABASE_URL`, y por DynamoDB
`DYNAMODB_TABLE`/`DYNAMODB_PK`/`DYNAMODB_SK` (no se tocan con `manage_app_secrets`).

## Consolidador del P&L (`compartido.app_b2b_ecosystem`, 2026-11-17)

**Memoria: núcleo y bajo demanda (2026-12-21, pedido #397 con FY23 a FY27, BIMO/PPA y medidas organic).** En memoria (`pnl-fuente.js`) queda solo el
**núcleo**: FY en curso y LY, AS REPORTED, filtrados en SQL (`cubo`, `cubo_hub`, `cubo_mgr` reciben `{years}`; los años salen de `PNL_ULTIMO_CERRADO`,
así que en abril pasan solos al FY nuevo). Lo demás se lee **al pedirlo**, se guarda acotado y se descarta cuando conso publica otra versión:
- histórico del Hub `fy25`, `fy24`… (ACT, sin producto) → `historicoHub()`, lo usan Fixed Cost y `/ingest/canon/fyNN`;
- goals **vs LY-2 / vs LY-3** del P&L Accounting → `lyAnterior(anio)` (fechas corridas al LY); el GAS (`gas-extras/pnl-accounting-historico.js`) tira
  `NECESITA_CONSO:{"ly":"FY25"}` y el servidor lo carga y reintenta (`llamarConConso` en `index.js`). Sin organic (montos nominales);
- **Histórico** del Hub (`public/hub-historia.js`, botón en la barra) → `GET /pnl-historia` (consulta sumada con cualquier año, versión y medida;
  últimas 20 guardadas, máx. 50 mil filas) y `/pnl-historia/opciones`. Mismos permisos que el Hub.
`/consolidador/estado` muestra `nucleo`, `bajoDemanda` y `memoriaMb`.

Objetivo (Diego): que **toda la info contable** salga solo del consolidador (conso: EPM / cierres / runrate), no de los JSON de
`Inputs_Planning_PnL` en Drive. **Estado (2026-11-17):** el **P&L Accounting de todos ya lee del consolidador** (`fuente: 'consolidador'` en
`modules.js`). Queda `pnl-accounting-drive`: el mismo módulo leyendo de Drive como antes, solo `EQUIPO_B2B` y fuera del menú, como respaldo y
para comparar lado a lado; se borra cuando el equipo dé por validado el cambio. **P&L Managerial (armado, sin deploy):** su parte contable ("Managerial vs Accounting") también tiene
`fuente: 'consolidador'` y respaldo `pnl-managerial-drive`; lo gestional sigue saliendo del Datalake. Falta migrar Hub / `flow_oc` (el Hub necesita nivel 3 y B2C en el cubo), los Python de OKR / FCA / `organic_builder`, y retirar el pipeline.

**Qué hay detrás (fuera del repo, hay que reponerlo si se recrea la app):**
- **Base Aurora de la app** (2026-11-17, `manage_infra apply`). La app no guarda nada ahí: se necesita por su usuario IAM
  `ownia_b2b_ecosystem`, que es el que conso habilita para leer. **Cuidado con la infra:** agregar Aurora le sacó al rol el permiso de
  DynamoDB y los tableros dieron 500 entre las 13:40 y las 15:14 UTC; lo arregló Ownia. Diagnóstico rápido: `<base>/healthz` muestra
  `files` y `error` del almacén (`/health` solo dice OK). No correr `manage_infra apply` sobre esta app sin plan previo.
- **`CONSOLIDADOR_DB_NAME=consolidador_db`** en `APP_SECRETS`. **`PNL_ULTIMO_CERRADO`** (AAAA-MM-01, default `2026-10-01`): último mes
  con actuals cerrados; **se mueve a mano en cada cierre**, como hoy `LAST_CLOSED_MONTH` de `Inputs_Planning_PnL/config.py`.
- **Permiso y tabla de conso:** el pedido se edita desde el link privado (`ownia.despegar.io/consolidador-db/conectar/s/<token>`); al
  aprobarse conso arma la tabla con el mismo nombre. El instructivo `CONECTAR_AL_CONSOLIDADOR_b2b-ecosystem.md` se baja desde ese link; no está en el repo.

**La tabla** (filtrada y sumada por conso): columnas `scenario`, `year`, `mes` (mes **calendario**; el año es fiscal, abril-marzo),
`pais`, `lob`, `product`, `channel`, `linea_p&l_-_nivel_3`, `linea_p&l_-_nivel_2`, `linea_p&l`, `valor`, `organic_vs_bgt`, `organic_vs_ly`.
Escenarios ACT, BGT, FC1, LRR, RR; años FY26 y FY27. **Pendiente con conso:** la versión 3 (2026-11-17 18:01 UTC) trae tres versiones
(AS REPORTED, BIMO, PPA) **sin columna `version`**, así que sus montos se SUMAN (ver el pedido #166, que la agrega). El código
ya usa solo AS REPORTED apenas la columna exista y `/consolidador/estado` avisa mientras falte.

**LRR desde Drive (2026-11-24, Diego):** el escenario `LRR` de la tabla no es la ronda del RR que usa el equipo (`LastRunRate_OC`: septiembre y octubre vienen proyectados y no cerrados). Hasta que conso cargue la ronda correcta, el Last Run Rate del P&L Accounting y el Goal "Last Run Rate" del Hub salen de `lastrunrate.json` de Drive: `LRR_DESDE_DRIVE_ = true` en `gas-extras/pnl-accounting-consolidador.js` y `gas-extras/hub-consolidador.js` (los caches siguen también la fecha del archivo). Las otras series siguen en la tabla. Para volver: poner las dos en `false`. `/ingest/canon/lrr` sigue dando el de la tabla (ningún script lo usa).
**Estado (2026-11-30, Diego): `LRR_DESDE_DRIVE_ = true`.** Se apagó el 25/11 (el LRR de la tabla coincidía con `lastrunrate.json` en nov-mar) y se volvió a prender el 30/11: el LRR que conso cargó ese día da OC H2 oct-mar 33,76 M nominal (B2B + B2B2C) contra 32,84 de `lastrunrate.json` (31,44 organic, lo presentado). `lastrunrate.json` = `LastRunRate_OC.csv` + Reverso AxI (+0,74 en H2, Other Incentives), el mismo ajuste que la app suma al RR: comparar contra el CSV crudo (32,10) mezcla bases.

**Cómo se lee (código):**
- `consolidador_compartido.py` — cliente del consolidador. **Copiar sin cambios** del instructivo de conso; si sacan uno nuevo, reemplazarlo entero.
- `consolidador_leer.py` — SQL fijo, solo `SELECT`: `versiones`, `resumen`, `dimensiones`, `detalle`, `control`, `cubo` (la tabla agregada
  por lo que usa el P&L Accounting, solo B2B y B2B2C).
- `server/consolidador.js` + `GET <base>/consolidador/<consulta>` (solo `EQUIPO_B2B`, solo GET): Node lanza el Python por pedido. `cubo` no
  se puede pedir directo (es la tabla entera).
- `server/pnl-consolidador.js` — traduce el cubo al formato y vocabulario de los 8 JSON canónicos (ac, bl, bg, fc, fbtb, rr, lrr, ly) y los compara con Drive.
  Other Incentives viene abierto por línea (`n1` del cubo → columna `P&L N1`, al final y solo llena en ese nivel 2: gds / vcc / other incentives;
  el Reverso AxI sin línea va a other incentives). `assembleCanonicals_` (Codigo_contable_epm.js) suma además cada línea en `other incentives|gds|vcc|other`
  y el tablero las muestra al desplegar Other Incentives (`OI_CHILDREN`, también en "Por owner"); el agrupador sigue sumando la clave entera (2026-11-23).
  Los JSON de Drive traen `P&L N1`, así que `pnl-accounting-drive` también abre.
  Por producto (filtro Producto y "Columnas: Producto") en todas las secciones, B2B2C y B2B + B2B2C incluidas: `prodLgkeysForCT_` arma
  `data_by_prod` también para `b2b2c` y `all` (antes solo B2B; la base contable siempre trajo producto en B2B2C) (2026-11-23).
  En B2B + B2B2C, "Columnas" suma LoB (B2B2C · B2B) y LoB canal (B2B2C · B2B-MIN · B2B-MAY): `getEPMBreakdown` con dim `lob` / `lobcanal`
  (gas-extras/pnl-accounting-byprod.js, respeta País y Producto); en las otras secciones esas opciones no se ven y valen como Período.
  Orden de las secciones: B2B + B2B2C · B2B2C · B2B · HTML · API (2026-11-23).
- `server/pnl-fuente.js` — los mantiene en memoria; revisa la versión publicada como mucho cada minuto y rearma si cambió (invalida el
  módulo y sus caches). Sin datos o con error responde **503, nunca cae a Drive**.
- `server/gas-extras/pnl-accounting-consolidador.js` — reemplaza `_readCanonical_` y `_canonicalsMaxMod_` solo en módulos con `fuente: 'consolidador'`
  (hoy `pnl-accounting`; `pnl-accounting-drive` es el respaldo con Drive en `modules.js`). El código GAS del módulo no cambia.
- `server/gas-extras/pnl-managerial-consolidador.js` — para el P&L Managerial: reemplaza `readAccActualsJSON_` y `_accActualsStamp_` (función aparte en `Codigo.js`, para la clave de caché de
  `getVsAccounting`). Su `actuals.json` lo arma `buildManagerialActuals` (pnl-consolidador.js) desde `consolidador_leer.py cubo_mgr` (solo ACT del FY27 con `linea_p&l` = N1 y nivel 3): N4 y N5
  **no están en la tabla**, se derivan del nivel 3 (Net Revenue + Cost of Revenue = Gross Profit; + Sales & Marketing = Operating Contribution). Si esa consulta falla, el Accounting sigue y
  solo el Managerial responde con el motivo (`/consolidador/estado` → `managerial`). Los ajustes propios entran con línea y nivel 3 asignados (GB y Orders a la línea nacional).
- `server/gas-extras/hub-consolidador.js` — para el Hub (`fuente: 'consolidador'`; respaldo `hub-drive`): reemplaza `readJson_` para los 7 ids de `JSON_IDS` (baseline, budget, runrate,
  forecast, forecastbtb, lastrunrate, ly) y `_getJsonsLastMod_`. Las series las arma `buildHubCanonicals` desde `consolidador_leer.py cubo_hub` (todos los escenarios, **con B2C**, el canal solo
  se abre en B2B; línea = N1 y nivel 3; N5 derivado como en el Managerial). La **vista gestional** (Palancas, Variables Regionales, Fixed Cost…) no está en la tabla: es una por línea N1 en
  el Glosario y vive en `server/pnl-vista-gestional.json` (`scripts/generar-vista-gestional.py`, falla si el Glosario da dos vistas a una línea). OKR y FX siguen en Drive (los genera Python).
  Los cubos (`cubo`, `cubo_mgr`, `cubo_hub`) no se sirven por `/consolidador/<consulta>`.
- `GET /ingest/canon/<ac|bl|bg|rr|fc|fbtb|lrr|ly>` + `mirror/pnl_conso.py` — **los scripts Python leen el P&L del consolidador, no de Drive** (2026-11-18). Sirve las series del Hub
  (`pnl-fuente.serie`; `ac` = baseline hasta el último mes cerrado) en el formato de los JSON de Drive, con el token de `/ingest` (503 con el motivo si no hay datos). `pnl_conso.read_canonical(file_id)`
  traduce el ID de Drive a la serie; `None` si el ID no es un canónico (okr.json, el JSON del Daily…). **No cae a Drive en silencio**: lanza `ConsoError`; `PNL_FUENTE=drive` es la salida de emergencia
  explícita. Migrados: `okr_builder._download_json` (cubre okr_builder, okr_h2_builder, organic_builder y fca_builder), `flow_oc.load_canonical` (y `daily_sync._canon_reader`) y
  `okr_sync.fetch_pnl_from_drive`. Los scripts de PC necesitan `credenciales/.env.ownia` (OWNIA_URL, OWNIA_INGEST_TOKEN), como ya pide la doble escritura. Tests: `mirror/test_pnl_conso.py` (lo lanza `npm test`).
  **Ojo:** el pipeline viejo (`Inputs_Planning_PnL`: json_builder, baseline_builder) sigue generando los JSON en Drive pero ya nadie los lee; sus hooks (`organic_builder.refresh`, `okr_builder.refresh_after_upload`)
  leen del consolidador, no de lo que acaba de subir. OKR y flow_oc se refrescan con cada `daily_sync` ("Actualizar reales"); conso al publicar NO dispara nada.
- **Otros proyectos (fuera de este repo) leen el P&L contable** con `GET <base>/ingest/canon/<serie>` y `Authorization: Bearer <CANON_READ_TOKEN>` (2026-11-30):
  así ven siempre el mismo número que el P&L Accounting (mismas reglas: AS REPORTED, ajustes, `PNL_ULTIMO_CERRADO`). Para "cierre si el mes cerró, si no
  run rate" es `bl`; solo cerrados, `ac`; run rate, `rr`. Ej. NR de B2B HTML: filas con `LoB` = `b2b`, `Canal` = `min`, `P&L N3` = `net revenue`, sumar
  `Monto USD` por `Fecha` (primer día del mes calendario). Nunca darles `INGEST_TOKEN`: ese además escribe el almacén.
- Endpoints de control (equipo B2B): `/consolidador/estado` (versión, filas por escenario, sinMapear, advertencia, memoria),
  `/consolidador/comparar` (tabla contra Drive por escenario), `/consolidador/control` (¿se mezclan versiones?), `/consolidador/drive`.

**Cómo se arman los escenarios:** `ac` = ACT del FY27 hasta el último mes cerrado; `bl` (baseline) = ACT del FY27 completo (actuals cerrados + run rate);
`bg` = BGT; `rr` = RR desde el mes siguiente al último cerrado; `lrr` = ACT hasta el mes anterior al último cerrado + LRR desde ahí (2026-11-30, Diego: con octubre cerrado, octubre del Last RR es el proyectado del LRR y no el cierre, así el vs Last RR de H2 muestra el delta de octubre; `PNL_LRR_HASTA` lo pisa); el LRR (la de conso es real y **difiere a propósito** del `lastrunrate.json` de Drive, que es
igual al RR); `rrv` = ACT hasta el mismo corte + RR vigente desde ahí (goal "Run Rate", 2026-12-11); `ly` = ACT del FY26; **`fc` y `fbtb` = FC1** (el FC1 de conso ES el Bridge to Budget; ya no existe otro forecast).

**Goal "Run Rate" del Hub (2026-12-09, pedido de antonella.difranco):** el Hub ya no ofrece el Run Rate vigente ni se llama "Last Run Rate": el goal "Run Rate" compara el cierre contra el **RR vigente de la tabla**. Serie `lrr` del Hub = ACT hasta `lrrHasta` + escenario **RR** desde el mes siguiente (el que acaba de cerrar); `LRR_DESDE_DRIVE_ = false` en `hub-consolidador.js`; TC organic de esa ronda en el slot `fx.rr` (`pnl-fx.js`). El P&L Accounting (vista EPM) usa lo mismo: un solo botón "vs Run Rate" (clave interna `lastrunrate`, serie `lrr` compartida en `especificacion`), `LRR_DESDE_DRIVE_ = false` también ahí y TC organic `fx.rr`; ya no hay "vs Last RR" ni el "vs Run Rate" vigente (que con meses cerrados no tenía referencia). Pendiente de decidir: los botones Run Rate / Last Run Rate del Daily (otra fuente, `daily_sync.py`). Al cargar conso una ronda nueva de RR el goal la toma sola; `PNL_ULTIMO_CERRADO` y `LAST_ACTUALS_YM` se mueven en cada cierre.
**Vuelve el Last Run Rate (2026-12-11, Diego):** es importante tenerlo, así que Hub y P&L Accounting ofrecen los dos goals. **Run Rate** = serie `rrv` (ACT hasta `lrrHasta` + RR vigente; TC organic `fx.rr`): en el Accounting, botón "vs Run Rate" (clave `runrate`, armado en `gas-extras/pnl-accounting-consolidador.js` colgando `rrv` del objeto `lrr`, como el BTB); en el Hub, opción "Run Rate" (goal `runRate` + `rrSource 'rrv'`, `JSON_IDS.rrvigente`, que en Ownia es `consolidador:rrv` y en Drive cae a `runrate.json`). **Last Run Rate** = serie `lrr` otra vez con el escenario **LRR** de la tabla (ACT hasta `lrrHasta` + LRR; TC organic `fx.lrr`): botón "vs Last RR" (clave `lastrunrate`) y opción "Last Run Rate" (`rrSource 'lrr'`). `LRR_DESDE_DRIVE_` sigue en false: el Last RR sale de conso, no de `lastrunrate.json`. El "vs rr" de la barra de tableros elige el Run Rate vigente.

**Dos ajustes propios** (la tabla es AS REPORTED y el pipeline de Drive pone estas partidas), en `server/pnl-ajustes-*.json`, se regeneran con
`python scripts/generar-ajustes-pnl.py` desde OneDrive:
1. `pnl-ajustes-actuals.json`: reclasificación de GB y Orders de API B2B-MAY (abril-junio, neto 0). Conso no la incorpora. Aplica a ACT y FC1.
2. `pnl-ajustes-axi.json`: **Reverso AxI** ("SIN PPA"; `Other Incentives` de B2B y B2B2C). Hoja Budget = FY27 (suma 1.500.322) a ACT/BGT/FC1/LRR/RR en todos los meses; hoja RunRate = FY26 (748.004) al año anterior.
3. `pnl-ajustes-rr-fixedcost.json` (2026-11-26, a mano): fixed cost de API B2B-MAY nov-mar redistribuido por país (neto 0), a ACT y RR en meses abiertos. Se mantiene con RR nuevos.
4. `pnl-ajustes-rr-othertax.json` (2026-12-01, a mano, **de única vez**): Other Tax (Sales & Marketing) del RR dic-mar que falta en la tabla v23 (30/11 16:03): ahí viene en +0,07 M USD nov-mar (B2B + B2B2C, el valor de noviembre repetido) contra −0,49 del archivo de conso `Base_P&L_Contable/OtherTaxes_S&M_RR.xlsx` (−0,62 en la v7). Ajuste = archivo − tabla por mes/país/LoB/canal/producto (−0,562 M, B2B2C Argentina −0,47), a ACT y RR en meses abiertos. **Borrarlo (archivo + entrada en `AJUSTES_ARCHIVOS`) cuando conso publique el RR con Other Tax bien cargado**: si no, se suma dos veces.

**Mapeos confirmados con montos** (contra Drive del 17/11): `General` = `corporate`, `Packages` = `packages general`, `Income Services` = `income from outsourced services`,
`Alianzas Financieras` (línea) = su propio nivel 2. `D&A Other` y `Risk` no tienen equivalente en Drive.

**Resultado de la comparación** (versión 2 de la tabla, con los dos ajustes): actuals y Bridge to Budget **iguales a Drive en todas las claves**; budget con 13 USD de diferencia en la OC;
run rate: `cost of installments` +377 mil y `other taxes` +56 mil, que son **actualización de conso posterior al CSV del 3/11** (el CSV da exactamente lo de Drive), no un error de mapeo.
La tabla trae además líneas por debajo de OC en actuals (IT, general management, finance & admin., sourcing, capitalized IT, D&A) que Drive no tiene. **D&A:** conso lo trae siempre
positivo; Drive es inconsistente (budget negativo, año anterior positivo); el módulo no lo usa en ningún cálculo. Signo pendiente de confirmar con finanzas si se llega a mostrar.

**Reglas** (las del instructivo de conso): solo a demanda, sin cron ni copias en la base de la app; valores de filtro como `%s`; columnas calculadas con alias; si faltan datos,
**editar el pedido**, no buscar otra tabla; **no se prueba en local** (sin el token IAM de Ownia falla siempre).

**Activado el 2026-11-17** en `pnl-accounting` (`fuente: 'consolidador'` + `pnl-accounting-consolidador.js` en `gasExtras`). **Vuelta atrás:** quitar ambos de `pnl-accounting` en `modules.js`
y redeployar (`pnl-accounting-drive` ya muestra cómo quedaba). Sin datos de conso, el P&L Accounting responde 503 con el motivo: **no cae a Drive en silencio**.
**La tabla vigente es `compartido.app_b2b_ecosystem_397`** (desde 2026-12-01; la elige `APP_SECRETS.CONSOLIDADOR_DATASET`): mismo P&L que la #166 más la tabla de tipos de cambio `compartido.fx_b2b_ecosystem_397` (scenario, year, mes, currency, rate). La original `app_b2b_ecosystem` suma versiones, no usarla.

**FX del consolidador:** `consolidador_pnl.py` es el bloque Lectura del instructivo de conso **sin cambios** (si sacan uno nuevo, reemplazarlo entero); `consolidador_leer.py fx` usa su `leer_fx()`. `server/pnl-fx.js` lo pasa al formato de `readFxTable_` (`{actuals, budget, forecast, lrr}` con claves `pais§AAAA-MM`) y `/consolidador/fx-comparar` lo compara clave por clave con `tc_plana_flat.xlsx`. Mapeo: ACT→actuals, BGT→budget, FC1→forecast, LRR→lrr; `currency` en inglés o ISO → país en castellano.

**El organic usa el FX del consolidador desde 2026-12-02** (Hub, P&L Accounting, P&L Managerial; el Daily sigue con el xlsx): `gas-extras/fx-consolidador.js` reemplaza `readFxTable_` y `_fxMod_` con `pnl-fuente` → `fxParaOrganic` (pnl-fx.js): actuals = ACT hasta `PNL_ULTIMO_CERRADO` y **RR** después (decisión de Gregorio: hasta que confirmen el ACT proyectado de conso), budget = BGT, forecast = FC1, lrr = LRR después de `lrrHasta`; España sin convertir (el xlsx no la tenía). Vuelta atrás: sacar `fx-consolidador.js` de `gasExtras`.
Cambios que ve el usuario respecto de Drive: run rate de noviembre a marzo (la OC, entre 0,2 % y 2,6 %), la LRR (la de conso es real) y algunas líneas del año anterior.

| Error | Causa → acción |
|---|---|
| 503 "Falta configurar: CONSOLIDADOR_DB_NAME" | secreto sin cargar, o sin redeploy tras cargarlo |
| 502 `permission denied` | pedido sin aprobar o `DB_USER` distinto de `ownia_b2b_ecosystem` → consultar a conso |
| 502 `relation ... does not exist` | recién aprobado, la tabla se está publicando → esperar unos minutos |
| 502 `PAM authentication failed` | corriendo fuera de Ownia |
| 502 `statement timeout` | más de 2 minutos → filtrar por columnas con índice o usar `iterar()` |
| 503 "P&L desde el consolidador: ..." en la copia de prueba | no se pudo armar desde la tabla (motivo en el mensaje); no hay respaldo en Drive |

## Repos: de dónde deploya Ownia

Ownia solo deploya repos de la org GitHub `despegar`, y desde la **raíz** del repo; este monorepo vive en
`diegobracco-boop/B2B_Ecosystem`. Entonces:

- **Fuente de verdad: esta carpeta** del monorepo. Acá se edita y se testea.
- **`main` de `despegar/B2B_Ecosystem_APP`**: espejo GENERADO que deploya la app `b2b-ecosystem`, en un repo
  propio desde 2026-10-23. Antes vivía en la rama huérfana `b2b-ecosystem` de `despegar/B2B_Ecosystem_Ownia`, cuyo
  `main` es OTRA app (`b2b-dashboard`, Dashboard B2B API + Tablero Hoteles, de Tomás y Antonella): esa rama quedó
  en desuso y no hay que volver a sincronizar ahí.
- El espejo lo arma `node scripts/sync-to-ownia-repo.js <clon>`: copia la app y, en `gas/<Modulo>/`, los
  `.js/.html/.json` de los módulos migrados (sin `.clasp.json`), más `gas/MANIFEST.json` con el commit de origen y
  `LEEME_ESPEJO.md`. **No editarlo a mano.** Solo copia archivos **versionados** (`git ls-files`), nunca
  `token*`/`credentials*`/`.env*`, exige que lo sincronizado no tenga cambios sin commitear, y aborta si el destino
  no es un clon con origin `despegar/B2B_Ecosystem_APP` **parado en `main`**, o si es (o
  contiene, o está dentro de) el monorepo.
- (`despegar/ownia-b2b-ecosystem`, el primer espejo del 2026-10-21, quedó en desuso: lo puede archivar un admin de
  Ownia.)

En el monorepo la app lee los proyectos GAS de las carpetas hermanas (`../<Modulo>/`); en el espejo, de `gas/`.

## Flujo para publicar un cambio

(Los módulos en validación además necesitan datos: después del redeploy, `py mirror/ownia_mirror.py`.)

1. Editar acá (o el módulo GAS que corresponda) → `npm test` (incluye smoke test de cada módulo migrado).
2. Commit + push al monorepo.
3. Sincronizar el espejo:
   ```bash
   git clone https://github.com/despegar/B2B_Ecosystem_APP.git <clon>   # una sola vez
   node scripts/sync-to-ownia-repo.js <clon>
   cd <clon> && git add -A && git commit -m "Sync desde B2B_Ecosystem <sha>" && git push
   ```
4. Redeploy desde el MCP de Ownia (skill `ownia-deploy`): `deploy_app(action="redeploy", app_name="b2b-ecosystem")`
   — la app ya tiene guardados el repo y la rama. Llega un mail cuando termina.

ℹ️ `manage_infra(action="apply")` deploya la rama por defecto del repo, no la guardada en la app. Con el repo
compartido eso publicó el dashboard de API en `/b2b-ecosystem` (2026-10-21); con el repo propio la rama por
defecto (`main`) ya es la correcta.

⚠️ Igual que con clasp: **un `git push` al monorepo no publica nada en Ownia** — hace falta el paso 3 y 4. Y un
cambio en un módulo GAS migrado (p.ej. `Manual_B2B_WLs/manual.html`) necesita **las dos** publicaciones:
`/clasp-push` para GAS y sync + redeploy para Ownia.

## Correr en local

**Versión "dev" para revisar un cambio antes de redeployar** (la forma corta, con datos):

```bash
cd Ownia_B2B_Ecosystem
py mirror/ownia_mirror.py --to-dir _store     # datos de Drive (solo lo que cambió)
npm run dev -- nombre.apellido@despegar.com   # → http://localhost:8098/b2b-ecosystem/
```

`scripts/dev-local.js` levanta la app con el código del repo tal como está en disco (sin commit ni sync) y pone tu
mail como identidad en cada request, escuchando solo en `127.0.0.1`. Para ver un cambio en un `.html`/`.js` de un
módulo, reiniciar el script. Es lo mismo que el bloque de abajo, sin tener que mandar el header a mano.

```bash
cd Ownia_B2B_Ecosystem
npm install                                   # SDK de DynamoDB (solo lo usa el backend de producción)
npm test
BASE_PATH=/b2b-ecosystem PORT=8099 node server/index.js   # → http://localhost:8099/b2b-ecosystem/
```

Con datos (módulos en validación): espejar a una carpeta y levantar con esa carpeta + un header de identidad de
prueba (en local no hay Cloudflare adelante):

```bash
py mirror/ownia_mirror.py --to-dir _store               # baja de Drive solo lo que cambió (gitignoreado)
FILE_STORE_DIR=_store TRUSTED_IDENTITY_HEADER=x-test-email BASE_PATH=/b2b-ecosystem PORT=8099 node server/index.js
# y en el navegador, una extensión que mande x-test-email: <tu mail>@despegar.com
```

En Git Bash, anteponer `MSYS_NO_PATHCONV=1` (si no, convierte `/b2b-ecosystem` en una ruta de Windows).

## Limitaciones conocidas

- `CacheService`/`PropertiesService` viven en memoria de cada instancia: se pierden en un redeploy y no se comparten
  entre instancias. Sirve para caches; no para estado que haya que persistir.
- `LockService` no bloquea entre instancias (dentro de una instancia las llamadas son secuenciales).
- Los triggers de GAS (`preComputeAll`, `keepAlive`, mail diario) **no** corren acá: siguen en Apps Script.
- El almacén guarda cada archivo en memoria en cada instancia (hoy ~150 MB con Managerial + Accounting). Al sumar el
  Hub y el Daily, revisar la memoria de la tarea en Ownia.
- `google.script.run` serializa con JSON: un `Date` devuelto llega como string ISO (en GAS, las fechas de retorno no
  están permitidas igual).


## Capturas semanales del Tracker (2026-12-14)

Botón **"📸 Capturas semanales"** en el encabezado del Daily B2B Tracker, al lado de "Weekly B2B-MAY" (`public/daily-tracker-capturas.js`,
solo Ownia y solo `EQUIPO_B2B`: aparece si `GET <base>/capturas` da 200). El servidor (`server/capturas-job.js`) abre un Chromium headless
(`capturas-browser.js`: `playwright-core` + el `chromium` de Debian del Dockerfile, `CHROMIUM_PATH`) contra `http://127.0.0.1:PORT` con el
header de identidad, y saca 5 PNG 2560×1440 (escala 2) con Organic YES y sin COI Brasil: Status KRs H2 · HTML, Net Revenue — RI · HTML,
FVM — RI · HTML y Tablas RI · HTML (modo Slides del Tracker, por título de `SLIDE_ORDER`) y la tabla del Weekly Summary B2B HTML por fecha de
gestión (solapa Weekly del Daily, `?tab=weekly`, pestaña "B2B HTML", tema claro). Las sube (`capturas-drive.js`, token de clasp `DRIVE_*` de
reales) a la carpeta "Capturas semanales B2B" (la crea el job y la comparte con EQUIPO_B2B), subcarpeta `AAAA-MM-DD (AAAA-Www)` (fecha de
Argentina de la corrida + semana cerrada); otra corrida del mismo día reemplaza los archivos por nombre.
- **Período = la última semana cerrada** (`semanaCerrada`, 2026-12-14): lunes a domingo, la que terminó el domingo anterior al día de la
  corrida en Argentina (un domingo todavía cuenta la anterior); semana ISO (año del jueves: 28/12/2026–03/01/2027 = 2026-W53) y mes = el
  de su domingo. El Tracker se filtra en ese mes en `#filterMonth`, `#filterMonthKRs` y `#filterMonthKRsH2` (el MTD puede traer días de la
  semana en curso: Ownia tiene datos hasta ayer); si el mes no está en el filtro, fallan las 4 del Tracker. El Weekly muestra las 5
  últimas semanas cerradas + vs L4W; si la última no es la W del período (datos del Daily atrasados), la captura 5 falla con ese mensaje.
- Weekly sin el bloque Globales (no hay filtro: `capturas-browser.js` filtra esas filas antes de dibujar, como RG en `daily-ceo-weekly.js`;
  el TOTAL sigue incluyéndolo). Quedan TOTAL, Brasil, México e Hispa con GB, NR, FVM (cada uno con % vs LY) y FVM %GB.
- Fuentes en Linux: el Tracker pide 'Segoe UI' (no existe en Debian): el Dockerfile instala `fonts-open-sans` con un alias de fontconfig
  (`/etc/fonts/local.conf`, 'Segoe UI' → Open Sans) y `fonts-dejavu-core` (▶ ▲ ▼ como texto). Sin eso salía en Liberation Sans y los ▶ como
  emoji naranja (la primera versión, 2026-12-14, "se veían horribles"). El Daily usa Poppins (web font, la baja Chromium).
- Prueba local (Windows, Chrome instalado): levantar el servidor con `_store` (`FILE_STORE_DIR=_store PORT=8099 BASE_PATH=/b2b-ecosystem
  TRUSTED_IDENTITY_HEADER=x-test-email node server/index.js`) y llamar a `capturar()` de `capturas-browser.js` con `chromiumPath` = el
  chrome.exe y `periodo` = `semanaCerrada(new Date())` (desde Git Bash, con `MSYS_NO_PATHCONV=1`: si no, `BASE_PATH` se convierte en una ruta
  de Windows y todo da 404). En Windows sale con Segoe UI: el alias de Linux no se prueba ahí. El Weekly del servidor usa el reloj real
  (semanas cerradas a hoy): con un `_store` viejo la captura 5 falla por semana, como en producción con datos atrasados.
- Tablas RI · HTML: `_fitSlideTables` del Tracker baja la letra hasta 10px; si con eso no entra (p.ej. noviembre 2026: 785px de 720), la
  slide sale cortada abajo (también en el export de Slides del Tracker). Pasa con meses con todos los productos en todos los países.
- Automática con `CAPTURAS_AUTO` (p.ej. `1 08:00`): ventana de 2 h, reintento cada 15 min, hasta 3 por día; no en los primeros 5 min del proceso.
- Una corrida por vez y nunca a la vez que "Actualizar reales" (cada una rechaza a la otra con 409). Si una captura falla, las demás se suben
  y el botón muestra el error. Si cambia el título de una slide en `tracker.html`, o la solapa Weekly (pestañas de `daily-ceo-weekly.js`,
  `_wsRenderWeekly`), actualizar `CAPTURAS` en `capturas-job.js` / `capturaWeekly` en `capturas-browser.js`.

## Flow (módulo `flow`, 2026-10-27)

Entrada propia del menú principal que junta, con la misma regla de fuentes, los dos Flow del ecosistema:
- **Semanal = 100% gestional**: el Flow del Daily (`<base>/daily?flowdeck=1`, `public/daily-flowdeck.js`: abre el Flow sin la navegación del Daily). La portada
  contable "B2B2C — Resumen mensual (OC)" se saca de ese deck (`public/daily-flow-slides.js`); el target de NR API Hoteles ya no cae al contable.
- **Mensual = contable**: las Slides mensuales del Hub (`<base>/hub?slides=1&embedded=1`, `public/hub-slides.js` modo `EMB`: sin barra del Hub). Su slide 4 (portada
  B2B2C) muestra NR y **OC por segmento**: total OC del P&L contable; Hunting y TBD = FVM gestional (Datalake); Farming = OC contable − Hunting − TBD. Sin tabla de FVM.
- `Flow_B2B/flow.html` es el cascarón: pestañas Semanal | Mensual, iframes (mismo origen) que avisan por `postMessage({type:'flow-slide'})` en qué slide están, y un
  cuadro de **comentarios por slide** con botón "Enviar por mail" (`mailto:` a diego.bracco@ y matias.m.sanchez@despegar.com; los borradores quedan en el navegador).
  El mail lo manda el usuario desde su casilla: Ownia no tiene servicio de correo.
- En Ownia se ocultan la pestaña "Slides mensuales" del Hub y la pestaña "Flow Semanal" del Daily (siguen accesibles por esos links).
- **Acceso**: el módulo `flow` y el Hub están abiertos a cualquier @despegar.com (el Hub desde 2026-11-03). Los textos del Flow mensual los edita solo `EQUIPO_B2B` (el resto los ve de solo lectura) y qué slides de "Mis slides" van al final del deck se marca en `/notes/hub/flow`, también solo `EQUIPO_B2B` (antes era `inFlow` dentro de la receta, que cualquiera podía escribir). Si el Hub se vuelve a restringir, el Flow mensual muestra el aviso de "sin acceso" (`HEAD /hub` → 403).
  semanal y un aviso en el mensual. Sumar al Chief u otras personas = agregarlos a `allowedUsers` del Hub (o abrirlo a todo el dominio, decisión sobre datos contables).
- **Descargar PPTX (2026-10-28)**: en Ownia se ocultan los botones "Enviar a Google Slides" (Flow del Daily, Tracker y Slides cierre de mes del Hub; en Apps Script siguen). El módulo Flow trae "⬇ Descargar PPTX": cada iframe expone `window.__flowExport()` (`daily-flowdeck.js`, `hub-slides.js`) con las slides como imágenes y `flow.html` arma el `.pptx` en el navegador (pptxgenjs por CDN); los comentarios de cada slide van como notas. Las slides quedan como imagen (no editables); se abre en Google Slides subiéndolo a Drive.
- **Pestaña "Flow Run Rate 99%" (2026-12-10, Tiago)**: en `Flow_B2B/flow.html`, después de Mis slides. Embebe tal cual el deck de Google Slides "RR - Dic Marzo" (`RR_DECK`, vía `/embed`; lo ve quien tenga acceso al archivo en Drive) y oculta la barra de comentarios (`.fx-main.no-side`). "Descargar PPTX" abre el export de Google (`/export/pptx`). No pasa por el chequeo de acceso contable del Hub. `?view=rr` la abre directo. Para el deck de otro mes: cambiar `RR_DECK`.
- **Flow Run Rate 99% con datos de la app (2026-12-11, Diego)**: reemplaza al Google Slides embebido. Es `public/hub-slides.js` en modo `deck=rr` (`<base>/hub?slides=1&deck=rr&embedded=1`, `rrSlidesHtml`): portada, resumen del semestre con Run Rate (real + RR vigente) vs Forecast BTB y vs Budget con OC vs Last Run Rate, y por negocio (B2B2C · HTML · API) carátula, FY por trimestre (`sRrQuarter`, `omPanel` con 4 barras) y back up mensual (`sOcMonthly`). Ronda 2 (mismo día, Diego): sale la de API gestional por RI; por canal se suma el MTD del mes en curso del Daily (`daily-embed.js` con `embed=mtd`: gráfico Diario de FVM y tablas GB / NR / FVM; en cada canal tres, vs Budget, vs Run Rate y vs Last RR, API por RI), en B2B2C el Main Partners Trend de NR y de FVM (`sRrPartners`: Top 5 partner × país por NR del FY del P&L Managerial, FVM con los mismos 5, Resto = total − Top 5) y en cada canal el bridge Run Rate vs Last RR del OC del semestre (`sRrBridge`: tres iniciativas con nombre y USD M editables en las notas `rb_<canal>_n1..3 / _v1..3`, Resto por diferencia, eje cortado). El Last RR llega en `getSlidesEvo` con `rrSource: 'lrr'` (en `evo.metrics[].runRate`, reales antes del último cierre + la ronda anterior; con Organic a TC Budget). Textos editables en `/notes/hub/slides-rr-AAAA-MM` (edita el equipo B2B, `slides-*`). La pestaña ahora es contable (comentarios, aviso de acceso y PPTX como el Mensual); link "Deck original" en la barra. Pendiente: proyección país·producto y la tabla de prospects TBD.
- **Formato del Flow mensual = deck de Run Rate (2026-12-10, Tiago)**: `hub-slides.js` toma el diseño de la presentación "RR - Dic Marzo" (Google Slides `10wE_bUSCT5lAEcaPccg1yJ2MfVcO972guouGWSIMJyU`). Título Rubik violeta (#4301d0) con línea fina a todo el ancho y logo de franjas (`STRIPES`) arriba a la derecha; nota al pie abajo a la izquierda ("Valores en USD orgánicos…") y número de slide abajo a la derecha (`framesHtml`, no en las raw); carátulas = separador gris con franjas a la izquierda y título violeta al centro (`coverHtml`); grillas de Resultados y Proyección (`gridTop`) sobre fondo gris, con etiqueta Organic verde en la esquina, barra gris con el período y columnas en pill de borde violeta; cards blancas con valor negro y desvío verde / ámbar (en contra hasta −5%) / rojo (`clsVs`); notas en caja blanca con sombra y texto violeta. Fuentes Rubik / Montserrat / Poppins por Google Fonts.
- **Tracker → "Enviar a Google Slides" en Ownia (2026-11-03)**: vuelve a mostrarse solo el del Tracker (Flow y Cierre de mes siguen ocultos). Ownia no tiene SlidesApp: `public/daily-tracker-gslides.js` captura las slides (la misma captura del PDF) y llama a `exportToGoogleSlides` de Ownia, que `server/gslides-export.js` arranca como trabajo en segundo plano (el edge corta a los ~60 s) y consulta con `exportToGoogleSlidesStatus`. El servidor pide un access token con `DRIVE_CLIENT_ID` / `DRIVE_CLIENT_SECRET` y `DRIVE_READ_REFRESH_TOKEN` (o `DRIVE_REFRESH_TOKEN`) y hace POST al web app del Daily (`doPost`, acción `exportTrackerSlides`, access DOMAIN), que pisa la presentación fija con `exportToGoogleSlides`. Cambiar el `doPost` pide `/clasp-push` (con `clasp deploy -i`) además de sync y redeploy.
- **Descargar Excel en la solapa Daily (2026-11-04, Tiago)**: botón "Descargar Excel" a la derecha de la barra de filtros de B2B2C (`public/daily-excel.js`, último del `layout` del Daily; no aparece con `?flowdeck=1` / `?embed=` / `?weeklyembed=`). Pop-up con mes, país y partner (partners acotados al mes y país; arranca con el país / partner que ya esté filtrado en la página) que muestra filas y totales antes de bajar. El `.xlsx` (Bookings = órdenes, GB, NR y FVM; hojas "Resumen diario" con un renglón por día y Total, "Detalle" con las filas de actuals y "Info" con la selección) se arma en el navegador con `_rawB2BC.actuals` (sin librerías ni CDN: XML + zip sin compresión). Moneda: por default como la página (con Organic YES, actuals convertidos con el TC del goal elegido vía `b2bcRawOrg_`, igual que las tarjetas MTD; el pop-up deja elegir USD nominal — 2026-11-04: con nominal fijo, Argentina noviembre daba GB 2,83M contra $2,63M en la tarjeta); sigue los switches Partner TBD y COI Brasil de la página (filas del país RG = ajuste COI Brasil). `test/daily-excel.test.js` abre el archivo generado y compara GB / NR / FVM / órdenes por día y total contra sumas propias, y en Organic corre el código de Organic de `dashboard.html` para comparar contra lo que suma la página; con `_store/` local corre además sobre los datos reales (todos los meses × países × partner principal).
  - **Canal (2026-11-24, Diego):** el pop-up suma un selector Canal (Online / Call Center / Islas / Tiendas, el del filtro Canal; arranca con el de la página si es uno solo) y el Detalle trae la columna `Canal` (canal de venta; filas sin canal = Online) además de `Channel (origen)` (el channel de la transacción). Las filas ya vienen filtradas por el filtro Canal de la página.
- **Números en "+ Filtros" (2026-11-24, Diego)**: `public/daily-numfmt.js` (después de `daily-filtros.js` en el `layout`) agrega la fila "Números": unidad Auto / Millones / Miles / Enteros y decimales Auto / 1 / 2. Reemplaza `fmt` y `fmtShort` de `dashboard.html` (tarjetas, tablas, KRs, Benchmark y etiquetas de gráficos de Daily B2B2C y B2B); Auto + Auto da lo mismo que los originales (`test/daily-numfmt.test.js` los saca del HTML y compara). No toca porcentajes, Weekly, Industry events ni Presentaciones. Se guarda por navegador (`localStorage` `daily-numfmt`) y marca el punto de "+ Filtros" vía `_numFmtNote_` / `_owFltMark_`.
- **Flow semanal: secciones B2B API y B2B HTML (2026-11-11)**: `public/daily-flow-b2b.js` (antes de `daily-flow-minto.js` en el `layout` del Daily, solo `?flowdeck=1`) reemplaza el bloque único "B2B" (slides 21-26: Status KRs, NR / FVM RI, Tablas RI API y HTML) por dos secciones con carátula. **B2B API** = las 14 slides del Weekly B2B-MAY, generadas por el MISMO código (`window.__wkBuildDeck` de `daily-tracker-weekly.js`; si el Weekly cambia, el Flow cambia): son imágenes 1920×1080 que se arman en segundo plano (≈2 min) cuando el lector llega 4 slides antes de la sección, y `__flowExport` (PPTX) las espera y usa las originales. **B2B HTML** = 3 slides del Tracker en canal HTML (Status KRs H2, Tablas GD, Tablas RI), de `window.__wkBuildHtmlDeck` (mismo archivo: mismas capturas que las de API, canal "html" / "Agencias afiliadas"); se arman después de las de API. `daily-flow-minto.js` arma el deck con `W.FLOW_B2B_DECK` y agrega una carátula "Brasil · elecciones" antes de las slides de `FLOW_EXTRA`. Las slides B2B de antes quedan en el Anexo de la vista Completa.
- **Weekly B2B-MAY en el Tracker (2026-11-04)**: botón "📋 Weekly B2B-MAY" junto a "▶ Slides" (`public/daily-tracker-weekly.js`, recursos en `public/weekly/`, servidos en `/_gas/weekly/`). Arma las 14 slides del deck "Commercial B2B-MAY Performance" (Organic YES, canal API) como imágenes 1920×1080 y las baja como PDF o las manda a la presentación fija `WEEKLY_SLIDES_PRESENTATION_ID` de `Daily_Dashboard/Codigo.js` (acción `exportWeeklySlides` del `doPost`; mismo trabajo en segundo plano y mismo `exportToGoogleSlidesStatus` que el Tracker; pisa TODO lo que tenga la presentación). Fuentes: Tracker (slides 2, 3, 13, 14: se capturan en una copia limpia del Tracker en un iframe oculto, porque en la página principal las slides de KRs salían cortadas), Dashboard B2B API en iframe oculto de mismo origen y en tema claro (4, 6-9, 12) y el Daily con `?weeklyembed=fvm&date=gd|ri` (11, gráfico de FVM semanal B2B/API). Portada y separadores se dibujan con los recursos del pptx. Con `?wkdebug=1` el deck queda en `window.__wkDeck` para revisarlo.
- **El KR "% Hoteles Directos vendidos destino Globales" vuelve a medirse por hoteles en el Hub, OKR_H2_FY27.json y el FCA (2026-11-11, Diego)**: se sacó el reemplazo por GB del 2026-11-04 (`_globales_pct_por_gb` de `okr_builder.py` y `okrGlobalesPorGb_` de `Codigo_OKR.js`). Criterio: hoteles distintos con contrato directo / hoteles distintos, destino no LATAM, partners de todos los países (POS), igual que el Tracker en modo Hoteles. La fila "GB · …" sigue en okr.json solo para el switch del Tracker. El target sigue saliendo de Input_OKR (8%, armado por GB): revisar si se ajusta.
- **KR "% Hoteles Directos vendidos destino Globales" por GB (2026-11-04)**: en KR Global B2B API (Tracker), switch "Hoteles | GB 🔒" (`public/daily-tracker-krgb.js`; la clave se compara por hash SHA-256 en el navegador: es una traba de pantalla, no seguridad del dato). Hoteles (default) es el KR de siempre (hoteles distintos con contrato directo / hoteles distintos, destinos no LATAM, gestion date). GB: numerador = GB de PAM + OMB + HSI con destino no LATAM; denominador = GB de TODO el inventario con destino no LATAM (todos los países de venta y todos los destinos globales; sin el filtro `> 0` del conteo de hoteles); mismo target. Lo arma el pipeline: `OKR_GLOBALES_GB_QUERY` en `Daily_Dashboard/daily_sync.py` -> `okr_globales_gb` de `daily_b2b2c_data.json` -> `_apply_globales_gb` de `Inputs_Planning_PnL/okr_builder.py` (fila extra "GB · % Hoteles Directos vendidos destino Globales" de okr.json, sin target; el nombre no empieza con "% hoteles directos" a propósito, para que `okr_h2_builder.py` no la confunda con el KR en hoteles) -> `getGlobalesKRTargets` (Codigo.js del Daily) la devuelve como `kr.actuals_gb`. Hasta la primera corrida de "Actualizar reales" con este código, el switch en GB muestra "—" y un aviso.

- **Equipos separados por director / VP en API y HTML (2026-12-07, Diego)**: B2B (API + HTML) sigue como el total (híbrido hasta que termine el traspaso, y para contar cómo se compensan los canales) y se suman accesos directos por canal. **Daily**: pills B2B2C · B2B · **API · HTML** (`switchLob('api'|'html')` = B2B con el Canal `b2b-sel-channel` fijado y el detalle de KRs en ese canal; la pill activa sigue al Canal; `?lob=api|html`). **P&L Managerial**: pills API / HTML en el header (`_activeCanal` may / min → `lob_tipo` B2B-MAY o B2B-MIN en getData; paneles del resumen, Gráficos y Detalle solo con ese canal vía `_b2bDetSel_`); antes el ALL / MAY / MIN oculto no filtraba nada; MAY / MIN se rotulan API / HTML. **Slides mensuales** (`hub-slides.js`): el deck va por secciones con carátula, General · White Labels · B2B (API + HTML) · B2B API · B2B HTML (`b2bSections`); las gestionales (Managerial) van en la sección de su negocio y sale la carátula "Evolutivo mensual"; "Sección: B2B" muestra las tres secciones B2B. **Cierre de mes**: orden B2B + B2B2C · B2B2C · B2B · API · HTML. **Semanal**: ya venía con B2B · B2B API · B2B HTML (2026-11-11). Filtro de director por canal: cuando ComDev lo corrija en la cartera (enero 2027).

- **Caja "Filtrar…" en Daily, P&L Managerial y P&L Accounting (2026-12-07, Diego)**: `public/filter-box.js` (window.OwniaFilterBox, la idea de la barra "Filtrar…" del P&L Dashboard en `hub-layout.js`, pero compartida) + un adaptador por tablero: `daily-filterbox.js` (al lado de las pills, solo en la vista Daily), `pnl-managerial-filterbox.js` (derecha de la fila de pestañas) y el bloque final de la primera IIFE de `pnl-accounting-layout.js` (antes de País; usa `goSection`). Layouts en `modules.js`: `FILTER_BOX` (filter-aliases + portal-ask + filter-box), `MGR_LAYOUT`, `ACC_LAYOUT`. Filtra LoB, canal (API / HTML → las pills / secciones), países ("sin brasil" = todos menos Brasil, sin RG; "hispa" = el grupo) y producto (por los sinónimos del diccionario, `pick`); "limpiar" saca país y producto. Período y comparación se avisan ("Acá se elige en el tablero"). El buscador de la portada (`portal-ask.js`, `route`) les manda el canal como vista (`?lob=api|html`, `?view=api|html`, `?sec=api|html`) y país / producto en `?q=`, que la caja aplica una vez con el tablero cargado; "api" junto a otro tablero es el canal (solo, sigue siendo el API One Pager). Tests: `test/portal-ask.test.js`.

- **OC mensual vs Budget en el Flow mensual (2026-11-03, Diego)**: tres slides al final del deck fijo, después de "Proyección vs Forecast BTB" y antes de las de Mis slides (provisorio: se reordena el Flow cuando cierre el material oficial del mes) (`sOcMonthly` en `public/hub-slides.js`): B2B2C, B2B-MAY y B2B-MIN. Barras por mes del baseline (real cerrado oscuro, Run Rate claro) y el Budget (gris), con negativos bajo la línea de cero; debajo, OC vs Budget %, YoY NR y YoY OC (YoY Organic como el resto del deck; n/d con base negativa o cero) y la columna FY. Mismos datos que el deck (`state.data`, sin pedidos extra). Los comentarios del Flow van por título de slide, así que agregarlas en el medio no corre los ya escritos.
  **Desde 2026-11-30 (Diego) son del P&L GESTIONAL:** sección "EVOLUTIVO MENSUAL · Managerial Information" con carátula y NR y FVM mensual vs Budget y LY de White Labels (B2B2C), API (B2B-MAY) y HTML (B2B-MIN), `sMgrCover` / `sMgrMonthly` con `loadMgr`: `POST <base>/api/pnl-managerial/getData` (un pedido por negocio, `lob_tipo`, `date_type` 'ri' para B2B y 'gd' para B2B2C, `organic: 'budget'` con Organic, `coibr` = switch COI Brasil del deck). Real = `actual_months` del gestional; el YoY con Organic usa `yoy.agg` (baseline a TC Actuals LY). El LY de B2B es por fecha de gestión (el gestional no tiene LY por RI). Desde el 2026-12-01 (Diego) van las **dos versiones**: primero NR y OC contable (`sOcMonthly`, slides 20-22, títulos de siempre) y después la carátula y las tres gestionales (23-26); comparten el gráfico (`omPanel`) y el título automático (`omTitle`, el contable siempre con crecimiento orgánico).
- **Sección B2B del Flow mensual (2026-11-25, Diego, para el VP comercial)**: switch "Sección: Todo | B2B" en la barra del deck (se recuerda en el navegador; `&seccion=b2b` en el link la fuerza). Con "B2B" el deck es solo la sección y el PPTX / PDF salen solo con ella; con "Todo" va después de "B2B2C FVM vs OC" y antes de las de Mis slides. Slides: portada; "P&L H2 por quarter" de B2B, API (MAY) y HTML (MIN) (`sB2BPnl`: arriba Q3 · Q4 · H2, debajo H1 · H2 · FY, cards GB / NR / OC con Δ vs Budget, YoY y % GB contra el del Budget; mismos datos del deck, `state.data`); y "OC Bridge Q3 / Q4" (`sB2BBridge`): el waterfall del P&L Accounting para B2B (Budget → palancas por Iniciativas y región, incentivos regionales, marketing, fixed cost, resto → Baseline) con tabla de efecto volumen / margen y la mayor apertura de cada grupo. Datos del bridge: `getEPMB2BCountryDetail` del P&L Accounting pedido desde el Hub (`/api/pnl-accounting/…`, desde `hub-drive` a `pnl-accounting-drive`; en `cacheFns`), cálculo en `public/oc-bridge.js` (copia de `wfCompute_` / `buildB2BRegionSplits_` de `P&L_Accounting/dashboard.html`; `test/oc-bridge.test.js` corre los dos y compara). Textos "Lectura" editables por slide (`b2bsec_*`).
- **Mis slides (2026-10-29)**: pestaña del módulo Presentaciones (`?view=builder`) que embebe `<base>/hub?builder=1&embedded=1` (`public/hub-builder.js`). Cada usuario arma slides propias con el P&L contable: negocio (Total / B2B2C / B2B / MIN / MAY), países (varios, filtro `a|b`), producto, GB/NR/OC, período (YTD, FY, H1/H2, Q, mes), contra Budget / Forecast BTB / LY, nominal u Organic, y visual (KPIs, tabla, evolución mensual, apertura por país o producto) + título y comentario. Datos: `getSlidesEvo` del Hub. Se guarda la receta (JSON) en `/notes/hub/builder`, un campo por slide con `owner` y `shared`: el dueño edita / ordena / borra (texto vacío) y puede compartirla ("Ver las del equipo"). Exporta PPTX (`__flowExport`) y PDF. `&nueva=1` abre el armador directo. Solo equipo B2B (permisos del Hub). **Al Flow mensual (2026-11-03):** casilla "Agregar al final del Flow mensual" (solo la ve `EQUIPO_B2B`; marca en `/notes/hub/flow`, campo = id de la slide): `hub-slides.js` agrega esas slides (de cualquier dueño, en el orden de Mis slides) al final del deck con `OwniaBuilder.flowSlides()` de `hub-builder.js`, que con `?slides=1` se carga sin panel y solo expone eso; el CSS del contenido (`SLIDE_CSS`) se reusa con prefijo `.hb-fls`.
- **Brasil · elecciones en el Flow semanal (2026-11-03, Diego) — SACADA el 2026-11-15 (fue de única vez; el código está en git, `daily-flow-elecciones.js`)**: `public/daily-flow-elecciones.js` (último del `layout` del Daily, solo `?flowdeck=1`). Slide al final de la vista Ejecutiva (antes del Anexo en la Completa) con el efecto de las presidenciales de Brasil (4/10 y 25/10) en WL Farming (Existing; TBD = Hunting), B2B HTML y B2B API, y B2C de control: YoY de GB móvil 7 días (año pasado = 364 días antes), YoY por semana contra la tendencia de las 4 semanas previas y la semana de la 2ª vuelta contra el nivel semanal previo de este año. Datos del Daily en el navegador, USD nominal. `daily-flow-minto.js` ubica y dibuja las slides que otras capas dejan en `W.FLOW_EXTRA = [{def, html}]`. Es puntual: sacarla del `layout` cuando no haga falta.
- **Flow semanal por negocio y ajustes para el PPTX (2026-11-15, Diego; contra la W45 2026.11.09)**:
  - Orden (`deckFor` de `public/daily-flow-minto.js`): carátula **B2B2C** (Status KRs, Pipeline, OKR NR, OKR FVM, Weekly B2B2C, Resumen mensual, regiones que se
    desvían) → **B2B** (Weekly API vs HTML, Status KRs) → **B2B API** (Status KRs H2, Weekly B2B API (MAY), resto del Weekly B2B-MAY) → **B2B HTML** (Status KRs,
    Weekly HTML (MIN), NR RI y FVM RI de Agencias afiliadas, Tablas GD/RI). La Weekly B2B+B2B2C va al Anexo. Brasil · elecciones se sacó (era de única vez).
  - Export (`fitForExport` de `public/daily-flowdeck.js`, solo al descargar): tabla con scroll que no entra → pliega grupos desde el último; si igual no entra, achica
    letra y alto de fila (hasta 60%); títulos de una línea. El Tracker oculto del Weekly reajusta las tablas al cambiar de slide (`daily-tracker-weekly.js`).
  - Dashboard B2B API en el Weekly: espera hasta 3 min (cold start), reintenta una vez y el placeholder dice el motivo. En local siempre falla (otra app de Ownia).
  - Weekly (Resumen Semanal) en las slides: columnas angostas y tabla centrada; RG fuera como bloque, con nota "Total países incluye el recupero de COI Brasil
    en RG" (`daily-ceo-weekly.js`; también en la solapa Weekly de Ownia).
  - Regiones (`dashboard.html`): "<Región> — MTD + trend semanal" = últimas 8 semanas completas (lun–dom, `flowWeekly8_`) con YoY, YoY Bud y YoY Bud Farming
    (flSeg_ = 'f'); cajita "W<n> vs avg L4W" (`flWkBox_`). Con Organic YES el Goal del YoY va a TC Actuals LY (`flGoalFxLY_`: TC Budget / TC real del mismo mes LY).
    Diarias sin YoY en el gráfico; tabla MTD con Act / Bud (X/Y), Act. YoY y Bud YoY (`flowGroupTable_` xo.ach / xo.budYoy). Tablas de país abiertas a nivel tier
    (el país más grande; Hispa mantiene su agrupado Tier-1 por partner y no despliega partners ni al exportar).
  - % vs Goal como Actual / Goal (70%, no -30%) en todo el Flow: tablas de OKR L2 (con Act. YoY / Bud YoY y sin YoY en el gráfico), resumen mensual, regiones,
    cards ("Tgt: $X (54.0%)") y separadores de región ("Brasil 69,8%"; el umbral de la vista Ejecutiva sigue siendo el desvío ±5%). La slide 1 sigue con el desvío.
- **Flow semanal: NR y FVM evolutivo y YoY de B2B2C (2026-11-23, Diego)**: `public/daily-flow-yoy.js` (antes de `daily-flow-minto.js` en el `layout` del Daily, solo `?flowdeck=1`). Una slide después de "B2B2C — Resumen mensual" (`FLOW_EXTRA` con `at:'cover'`; las capas sin `at` siguen al final de B2B2C), en las dos vistas: NR arriba y FVM abajo, los 12 meses del FY como la portada (`flowFY12_`: actual + proyección Run Rate, YoY = actual + proyección vs LY del mes completo, Organic con `_yv_`), sin barra de Goal, y debajo de cada mes el YoY total y el YoY Farming (`flSeg_` = 'f' en los dos años: mismas cuentas, sin Hunting ni TBD). Cajitas FYTD de los meses cerrados (YoY y Farming). Título = último mes cerrado. `flowChart_` (`Daily_Dashboard/dashboard.html`) acepta `opts.yoyRows = [{lbl, key, colored}]` para filas extra debajo del YoY (con `opts.yoyG` siguen las de región) y `extra.html(idx)` deja que la capa sume gráficos a `_flowSeries[idx]`.
- **Flow semanal: crecimiento YoY por segmento de B2B2C (2026-11-25)**: `public/daily-flow-yoy-seg.js` (después de `daily-flow-yoy.js` en el `layout` del Daily, solo `?flowdeck=1`, `at:'cover'`). Mismo formato que la portada OC (barras abiertas por segmento + tablas YTD (abr → último día, vs los mismos días del LY) | H2 Act+Proy) pero vs LY y con NR y FVM gestional (sin OC): Existentes = Farming, Onboarding = Hunting, TBD (`flSeg_`, mismo segmento los dos años). Gráficos `flowFY12_(…,'ly')` con `split` (barra gris = LY) y fila YoY Existentes. Tablas por segmento: Real (actual con Organic `_yv_` + Run Rate), Δ YoY, YoY % ("nuevo" si el LY es < 10% del real), Δ YoY Bud (Budget − LY, Budget a TC Actuals LY con `flGoalFxLY_`) y Gap (= Real − Budget). Título con el formato del equipo ("Farming acelera el FVM en H2 al X% vs un YTD al Y% con un NR creciendo en línea"; NR en línea = ±10pp) y lectura armados con los números: por qué acelera el FVM (margen FVM / NR de Existentes vs el LY), NR de Existentes vs Budget, gap de NR en H2 abierto en TBD (partners por firmar) y Onboarding, y top 5 partners Onboarding atrasados (2026-11-26: H1 → YTD). **2026-11-26 (validación con datos de producción):** todo Organic a TC Budget (actual, Budget y LY / `flGoalFxLY_`): antes el YoY iba a TC Actuals LY y el Budget convertido a esa moneda inflaba el gap (NR H2 −10,2M vs −7,0M oficial). `check()` controla Real y Budget por segmento contra `flowSegData_` (YTD) y `flowH2SegData_` (H2) y avisa en consola (`window._ysCheck`). Lectura nueva: de dónde sale el gap de H2 (real de oct al último día vs proyección Run Rate) y TBD abierto en real a la fecha y proyectado (el partner TBD del Budget no tiene actuals: lo que suma en H2 es Run Rate). **2026-11-30 (Tiago):** la derecha pasa a una sola tabla de NR H1 (abr–sep, real) | H2 (oct–mar, Act+Proy) con "Gap vs Bud" (sin tabla de FVM ni YTD en pantalla; YTD se sigue calculando para `check()`) y lectura en bullets: faltante de NR en H2 por segmento en % vs Budget (TBD con su parte del gap, Onboarding, Existing), H1 vs Budget y top 5 Onboarding atrasados en H2.
- **Flow semanal estilo Minto (2026-10-30)**: `public/daily-flow-minto.js` (solo `daily?flowdeck=1`, va última en el layout del Daily). Slide 1 "La semana en 3 líneas": NR / FVM MTD vs Goal de B2B2C (por región) y B2B API / HTML (RI vs Budget, por país), últimos 7 días y drivers materiales (≥$1K y ≥3% del desvío). Switch "Vista" Ejecutiva / Completa (localStorage `flm-mode`): Ejecutiva = resumen + portada + OKR NR/FVM + KRs + regiones con |NR MTD| ≥ 5% (separador-pregunta + Mensual + NR diario) + Weekly GD + CEO 1 + B2B RI; Completa agrega el resto detrás de "Anexo". Títulos con la conclusión (Δ vs Goal, driver y tendencia 7 días) en portada, OKR, Mensual y diarios por región.
- **KRs HTML en el OKR Status del P&L Dashboard (2026-11-27; ese mismo día había nacido como sub-vista del P&L Accounting y se mudó; contable desde 2026-11-30, pedido de tomas.rombola)**: `public/hub-krs-rr.js` (último en `HUB_LAYOUT`) pone el botón "📈 Ver detalle" en la cabecera del OKR Status (`#okr-col`; no con B2B2C; vuelve a ponerlo en cada `renderOKR`) y abre una ventana con formato slide: lámina de 1400×788 escalada con `transform` para entrar entera (sin scroll lateral), Meses de H2 (uno o varios, atajos Q3 / Q4 / H2; desde 2026-11-30 `getKRsHtmlRR` acepta un array y acumula los montos, Recurrence = el último mes) + Organic YES/NO en la barra de título, ✕ / Esc / clic afuera. Backend `Dashboard_B2B_WLs/Codigo_krs_rr.js` (`getKRsHtmlRR`, solo Ownia: el Apps Script del Hub está congelado). **Contable**: NR y Operating Contribution HTML (lob b2b · canal min, `calcOC`) salen de la misma base que la tabla del OKR Status en modo HTML (`readJson_` de baseline / budget / ly → en `hub` la tabla del consolidador, en `hub-drive` los JSON de Drive): real cerrado hasta `LAST_ACTUALS_YM` + Run Rate de conso; New Product Growth de `OKR_H2_FY27.json`; Accelerate Recurrence sigue gestional (`recurrencia_b2b.json` + hoja Input_OKR, como en la tabla). Organic: `applyOrganic_` ('budget', YoY con 'ly') y `applyOrganicOKR_` para NPG. Hasta 2026-11-30 era gestional (RR del Daily `b2b_runrate_ri` vs `okr_h2_managerial.json`): por eso `hub` / `hub-drive` ya no listan `daily_b2b_data.json` ni `okr_h2_managerial.json` en el manifest. Grupos de país, scores y Recurrence copiados del Tracker: `Dashboard_B2B_WLs/test_krsHtmlRR.js` controla la sincronía (`node Dashboard_B2B_WLs/test_krsHtmlRR.js`; el `.claspignore` del Hub, `test_*.js`, lo deja afuera del proyecto GAS que carga `gas-runtime.js`).
- **Menú de mapas de Despegar en todas las páginas (2026-12-02, pedido de antonella.difranco)**: `public/ownia-maps.js` (una copia, servida en `/_gas/maps.js`; `server/maps-asset.js`) agrega un ▾ junto al logo de Despegar de cada página con el desplegable de mapas (Despegar, Finance, B2C y B2B —link al B2B Strategic Map, `/b2b-ecosystem/krs`—, todos `target="_top"`; mismo contenido que el `#mapMenu` del Strategic Map de Despegar; en el propio B2B Strategic Map el actual va primero como texto "B2B ✓"). Se inyecta en todos los módulos de Apps Script (`server/index.js`, después de `nav.js`) y en las páginas propias (`shell()` de `server/index-page.js`: menú, Resumen semanal, Pipeline Hunting, B2B2C Tracker, Cosechas, Agentes, Preguntas…). Donde ya hay logo (`.topbar-logo` del menú y del Daily, `.fx-logo` de Presentaciones, `<img alt="Despegar">` del P&L Dashboard) el ▾ va pegado a ese logo; donde no (P&L Accounting / Managerial, OKR, FVM Negativo, Manual, Daily Tracker) se agrega el logo oficial (blanco o violeta según el fondo del header) con el ▾ al principio del header. El menú se dibuja en `<body>` con `position: fixed` (se reposiciona con scroll / resize; cierra con click afuera o Esc). Las páginas embebidas (iframes) no lo llevan, y el B2B Strategic Map (`/krs`) tiene el suyo (`hub-krs.js`). Si una página cambia su header, revisar los selectores de `mountOnLogo` / `mountNewLogo`.
- **Tarjeta "B2B Strategic Map" del menú (módulo `krs`, 2026-12-02, pedido de antonella.difranco)**: card propia después del P&L Dashboard (fuera del Hub: sin botón ni chip en `hub`). `krs` en `modules.js` corre el MISMO código GAS del Hub (`dir: Dashboard_B2B_WLs`, contexto y caches propios como `hub-drive`; misma `fuente: consolidador` y `gasExtras` que `hub`, entrada propia en `drive-manifest.json`) y `public/hub-krs.js` (`KRS_LAYOUT`, solo actúa en `/krs`) esconde toda la interfaz del Hub (`#loader` incluido) y deja la portada + las láminas; botón "🏠 Home" arriba, `?view=b2b2c|b2b|global` abre una iniciativa. Portada = slide de dirección con la estética del Strategic Map (recortes de imagen en `public/hub-krs-img.js`; los textos chicos salen de una imagen de baja resolución y no se calculan). **El color de cada tarjeta es el del TOTAL de KRs del mes elegido** (mismo umbral que `fmtOKR`: rojo < 80%, amarillo 80–99%, verde ≥ 100%), el total va en la tarjeta (sin fila aparte) y debajo van sus KRs con el cumplimiento de ese mes; un KR < 70% se muestra como 0%. Mes por defecto = mes en curso: el primero sin cierre contable (el que sigue a `_state.filters.lastActuals`; pills Oct–Mar y H2 para cambiarlo). **Grow B2B2C 40% with 2.6% OC** → Status KRs H2 de B2B2C (tabla mes a mes + recuadros por KR y por país, selector de período; es el `_okrpStatus_` del "Ver detalle por país"); **Grow B2B 45% with 2.9% OC** → "OKRs H2 · B2B Run Rate" (Total / API / HTML, meses, Q3, Q4, H2) y debajo la apertura por KR y por país (recuadros del Status, con `getOKRByPais`, grupos de países de API con la pill API); **Global B2B** → "KRs API Globales" (set oficial `globales_nuevos`, mes a mes). No calcula nada: pide `getOKRData` / `getOKRByPais` y reusa las funciones de dibujo de `dashboard.html` (`fmtOKR`, `_okrB2bCanal_`, `_okrpStatus_`, `_okrGlobKey_`), así que si se renombran hay que revisar ese archivo. Organic sigue al botón del OKR Status (`_okrOrganic`). **YoY contable en la apertura de B2B** (2026-12-02): en los recuadros de Net Revenue y Operating Contribution (API / HTML) de la apertura por KR y por país hay una columna YoY (vs el mismo período del año pasado, según el período elegido) con el botón "Ocultar YoY / Mostrar YoY" (`localStorage` `ohk-yoy-hide`); New Product Growth y Recurrence no la llevan. La calcula `getKRsYoY` (`server/gas-extras/krs-yoy.js`, `gasExtras` del módulo `krs`) con el mismo método que `getKRsHtmlRR`: actual = base contable del Hub (baseline: real cerrado + Run Rate; con Organic a TC Actuals LY), LY = `actuals_previos_fy26.json`, OC = `calcOC`, por canal (todos / MAY / MIN) y grupo de país de `OKR_PAIS_GRUPOS_`; el YoY solo se muestra si el LY existe en todos los meses del período y es > 0. Ojo: el actual del YoY sale de la base contable y el "Actual" del recuadro, de `OKR_H2_FY27.json`; si los dos archivos se refrescaron en momentos distintos, un mes puede diferir (los meses cerrados coinciden). Los dos botones de BUILD AGENTIC ASSETS (con el jetski) están desactivados desde 2026-12-03 ("Próximamente", `AGENTIC_URL` vacío en `hub-krs.js`: el link del Apps Script que pasaron no funcionaba); con la URL buena se vuelven links en pestaña nueva. Las tres tarjetas de iniciativas comparten filas (`grid-template-rows: subgrid`): misma altura de tarjeta aunque B2B2C lleve el lema, y sin la línea fija "NR Growth …" (2026-12-03). El header de la portada lleva un menú desplegable (caret ▾) para saltar entre los mapas de Despegar, copiado del `#mapMenu` / `.ab-map-menu` de `/strategic-map/fy2027/h2` con los estilos de este mapa: el mapa actual ("B2B ✓") va primero como texto y después Despegar, Finance y B2C (`target="_top"`, el B2C apunta a `/mapa-hispa-br`); el header usa el logo oficial de Despegar (blanco, `logo` y `logoD` en `public/hub-krs-img.js`: completo, y solo la D en pantallas de hasta 640 px) con el ▾ que abre el menú, un separador y el título; cierra con click afuera o Esc. Local: sin consolidador la card muestra "Sin datos" (`hub-drive` no tiene la card).
- **Solapa "Real Time" del Daily (WIP, 2026-12-04, Gregorio; restringida 2026-12-05, Diego)**: `public/daily-layout.js` + `server/realtime-data.js` (GET `/realtime/data`, Trino directo, cada 60 s). Solo para el equipo que la desarrolla (`EQUIPO_B2B` de `modules.js`, vía `isTeam`): `/realtime/data` responde 403 al resto y el servidor marca los `<script>` de las capas con `data-equipo="1"` solo para el equipo; sin esa marca la capa no arma ni el botón ni la vista, y `?tab=realtime` queda en el Daily. Para abrirla a todos: sacar el chequeo `isTeam` de `/realtime/data` y el `if (!RT_OK) return;` de la capa.
- **P&L Accounting simplificado (2026-10-30)**: `public/pnl-accounting-layout.js`. Secciones arriba: B2B + B2B2C · B2B · B2B2C · API · HTML (sale Countries YoY y los bloques repetidos por LoB / país / producto). Todas usan la vista consolidada del dashboard (gráficos + tabla Baseline vs Goal) y la sección fija `lobGroup` / `canal` en `getContableFilters` (API = MAY, HTML = MIN); el Bridge de OC solo en B2B + B2B2C. Filtros visibles: País y, en B2B / API / HTML, Producto. Período "Año" (una columna con el FY) y "Columnas: Período / País / Producto": cada columna = total de los meses del período elegido, solo lo filtrado; país sale de `by_country` y producto de `getEPMBreakdown` (`server/gas-extras/pnl-accounting-byprod.js`, cacheado; solo B2B). Se recuerdan en el navegador (`pa-sec`, `pa-cols`); `?sec=api`, `?cols=pais|prod` y `?view=contable-b2b|b2b2c` abren directo.
  Lectura de las tablas (auditoría 2026-10-30, mismo archivo): "Concepto" fija al desplazarse; "Mostrar: Todo / Baseline / Goal / Δ" (`pa-show`); "% vs G" debajo de cada Δ; "⬇ Excel" = la tabla principal a CSV con valores sin redondear (mientras corre fillBGBody, fmtMM / fmtKK dejan el número en `<i class="ow-v" data-v>`); Bridge de OC por sección (fuera de B2B + B2B2C) con `appendLobWaterfall_` y las palancas por país. `getEPMBaselineGoalData` en `cacheFns`. En `P&L_Accounting/dashboard.html`: títulos de los gráficos legibles y ejes sin decimales de coma flotante.
  Panel de controles como el Hub del consolidador (2026-12-07, Diego; bloque al final del archivo): todo junto arriba, en filas con etiqueta. Izquierda "¿Qué querés ver?" (caja Filtrar…, ancha: `clamp(280px,27vw,400px)`); a la derecha Escenario (Baseline ▾ comparado contra Goal ▾) · Abrir por (Año / Half / Quarter / Mes ┆ País / LoB / Producto / LoB canal; absorbe el toggle Mes / Quarter / Half, que queda oculto con su estado) · Mostrar (Todo / Baseline / Goal / Δ, Organic YES/NO (nota del TC de tooltip; a la vista solo si hay error), "Estructura P&L" Contable / Por owner) · Formato (Unidades M / K / Enteros, Decimales 0 / 1 / 2: reemplaza fmtMM / fmtKK, se recuerda en `pa-dec`, default 1, también Orders; miles con "," y decimal "." como conso: antes K / Enteros usaban "." de miles) · Filtrar (País ▾, Producto ▾, Período ▾, Limpiar). La tarjeta verde ORGANIC de conso se probó y salió (repetía el toggle). El panel ya no queda fijo al bajar (el header sí); "+ Filtros" salió (queda oculto: renderActive escribe su contador). Período: con columnas por país / producto / LoB lista Semestre / Quarter / Mes juntos. En el header de la tabla quedan el título y las descargas. "LoB canal" también en la sección B2B (HTML (MIN) · API (MAY); `getEPMBreakdown` con `lobGroup` b2b ya no calcula B2B2C). "i" al lado de Refrescar con YaVas y qué es cada escenario; en la página queda solo "Datos reales (Actuals) cargados hasta …". Header: título a la izquierda (en 1920px las pestañas lo tapaban), sin el subtítulo hasta 1620px y pestañas en segunda fila hasta 1400px.
- **P&L Managerial con el mismo panel que el Accounting (2026-12-07, Diego)**: `public/pnl-managerial-panel.js` (en `MGR_LAYOUT`, después de `pnl-managerial-filterbox.js`). Mueve los nodos del dashboard (mismos ids) a filas con etiqueta: "¿Qué querés ver?" (caja Filtrar…) a la izquierda; Escenario (Baseline comparado contra Budget / Forecast / Last Year, GD / RI en B2B) · Abrir por (Half / Quarter / Mes / Semana / Día, de más agrupado a más abierto como el Accounting; Año Fiscal / Calendario) · Mostrar (Organic YES/NO, COI Brasil) · Formato (Unidades M / K / Enteros, Decimales 0 / 1 / 2: reemplaza fmtM y _grp, default 2 como estaba, `pm-dec`, miles con ",") · Filtrar (País, Producto o Partner / Canal / Tipo prod., Período, Millas, Viaje, Gateway, Limpiar = `_clearSharedFilters_`). El panel "Filtros" queda vacío y oculto; el panel ya no es fijo (el header y las pestañas sí). Trend view oculta el período (`updateProductoFilterVis_`, también el desplegable movido). El chip "Escala" se llama "Unidades". Además (mismo día): Millas y Viaje como desplegables (los chips quedan ocultos y el desplegable los clickea); sin las cards GB / NR / FVM / Orders (`.xkpi-*`); "Abrir por" suma País / Producto: una columna por país o producto con el total del período elegido, con `getMGBreakdown` (`server/gas-extras/pnl-managerial-breakdown.js`, `_computeGetData_` una vez por ítem, en `cacheFns`) y la misma tabla del dashboard (`_buildMGPanel_` con las columnas en vez de los períodos); si no suman el total va "Otros / ajustes" (más de USD 1.000 en GB, NR o FVM); solo P&L y por mes / quarter / half. Leyenda: mes en curso "real hasta el dd/mm + Run Rate desde" (`mes_en_curso` de getData, lo escribe "Actualizar managerial"); en Semana / Día, "Reales hasta" (`weekly` / `daily` `.hasta`).
- **P&L Dashboard sin menús (2026-10-31, Diego)**: la barra de `public/hub-layout.js` deja solo los negocios y H2 vs H1, P&L Contable y P&L Managerial. Salieron Por país (Detail By Country, el Apps Script de `lob_country_one_pager`: ya no se abre desde ninguna parte de la app, tampoco desde el buscador de la portada), OKR, Operativo y Herramientas. El HTML del Hub en `Dashboard_B2B_WLs/` no cambia: en Apps Script siguen.
- **Menú principal rediseñado (2026-10-28)**: `server/index-page.js`, estilo Apple (claro por defecto, sin intro): "Lo esencial" (Flow, Daily, P&L Dashboard, P&L Managerial, con accesos directos) y "Más tableros" en lista. Textos llanos en `COPY`. Las tarjetas de módulos en validación ya no muestran "Versión Apps Script" (`hideGasLink` en `modules.js`). El Flow acepta `?view=semanal|mensual|cierre`.
- **Menú y Manual (2026-10-28)**: el menú vuelve a abrir con la intro "The B2B Ecosystem" y fondo oscuro (`#0F0F1E`); el claro es opcional (clave `b2b-api-theme`, compartida con el Manual). El Manual en Ownia lleva `public/manual-layout.js`: diseño oscuro/claro con botón, índice con íconos y, en el Gantt, **"Agregar tarea"** (un día, días de la semana, o una vez al mes; se guarda para todos en `/notes/manual/gantt`, campos `t_*`; quitar = texto vacío). El motor de reglas del Gantt (incluye `fri-before-first-tue` = envío del material MRM) vive en `Manual_B2B_WLs/manual.html`. El menú tiene acceso rápido "Gantt" en la fila del Manual (`/manual?view=gantt`).
- **Cache de respuestas (2026-10-28)**: `server/api-cache.js`. Las funciones de un módulo listadas en `cacheFns` (modules.js; hoy los `getRaw…`/`getB2BData`/`getRecurTargets` del Daily) se calculan una vez y se reparten ya comprimidas; se invalidan cuando cambia un archivo que lee el módulo y por día; tope 120 MB. Solo para funciones que no dependen del usuario. El log de cada llamada trae `cache: hit|miss`. Motivo: una respuesta grande frena el hilo único y hacía fallar el chequeo de salud (timeouts de /health con el Daily abriendo).
- **Performance (2026-10-30, medido A/B en local con Chrome headless por CDP, mismo `_store`, HEAD vs cambios)**:
  - Weekly del Daily / Flow (`getWeeklySummaryData`, 8 combinaciones del Flow): 17,6 s → 2,3 s con Organic, 8,0 s → 0,5 s nominal,
    salida idéntica byte a byte. Causa: cada llamada armaba 3-4 resúmenes y cada uno hacía `JSON.parse` del JSON entero (`loadFile_`),
    re-normalizaba las mismas filas y calculaba la semana ISO fila por fila. Ahora: `loadFileShared_` (parsea una vez por versión del
    archivo, solo lectores que no modifican; `sendDailyEmail_` sigue con `loadFile_` porque toca `budget`), `_wsNorm_` (memo por objeto
    de origen, WeakMap) y memo de `_wsIsoWeek_` (`Daily_Dashboard/Codigo.js`). Flow abre en ~3 s en caliente (antes ~37 s).
  - `cacheFns` del Daily suma las `getRaw…Text` (las que pide `dashboard.html` al abrir), `getWeeklySummaryData`, `getFxTable` y
    `getOKRManualB2B2C`. Un `{ success: false }` devuelto no se guarda en el cache (`ApiCache.delete`).
  - html2canvas (Hub, Daily, Flow) y pptxgenjs (Flow) se bajan recién al exportar: un stub con la misma firma carga la librería en la
    primera captura.
  - P&L Accounting: `_srv_` deduplica pedidos en vuelo (al abrir salían dos `getEPMBaselineGoalData` idénticos) y el layout no dibuja
    `#bg-country-blocks` (oculto): 33 → 9 gráficos, 4.279 → 1.078 `innerHTML`, DOM 6.209 → 2.272 nodos, heap 21 → 11 MB.
  - Pendiente: el Daily sigue bajando ~12 MB comprimidos al abrir (long task ~0,5-0,7 s al parsear) y CLS alto en Daily/Hub (0,6-0,9).
  - Re-medición (2026-10-30, Playwright + traza de Chrome DevTools, HEAD en un worktree vs copia de trabajo, mismo `_store`, servidor
    caliente y navegador frío): JS al abrir Daily 296 → 136 KB, Hub 346 → 143 KB, Flow 451 → 136 KB, portada 108 → 50 KB total;
    LCP del Daily 1,5 → 1,2 s; Flow termina de dibujar el Semanal en ~3 s (antes 27-35 s). El CLS de P&L Accounting (0,46) también
    aparece en HEAD: no lo causan estos cambios. Exports probados con Playwright en las dos versiones: PPTX de Semanal (22 slides),
    Mensual (15), Cierre (24) y FCA (12) con la misma cantidad de slides, CSV "⬇ Excel" de P&L Accounting idéntico byte a byte,
    captura de KRs del Daily OK. pptxgenjs y html2canvas se bajan recién al clic (salvo Cierre, que usa html2canvas para armar sus
    slides). El PPTX Mensual pasa de 25 a 15 s: antes html2canvas se volvía a bajar una vez por slide. "Mis slides" no se probó con
    datos (el `_store` local no tiene slides armadas).

## B2B2C Tracker (2026-11-10)
Página `/b2b2c-tracker` (fila en "Más tableros", `server/b2b2c-tracker-page.js` + modelo `server/b2b2c-tracker.js`): las WLs semana a semana y mes a mes, con funnel de tráfico (usuarios → búsqueda → detalle → PI → checkout → bookings) y resultados gestionales (orders, GB, NR, FVM, ticket, FVM/GB), vs LY y vs tendencia (semana: promedio de las 4 anteriores; mes: de los 3 anteriores). Filtros región / país / partner / producto / plataforma, evolutivo por métrica y apertura por dimensión. Estado en la URL.
- **Permisos**: abierto a cualquier @despegar.com desde 2026-11-11 (Diego), con cartel "WIP" junto al título y aviso de tablero en construcción (`.tk-wip` / `.tk-wipnote` en `b2b2c-tracker-page.js`) y "WIP ·" en la descripción del menú. Para restringirlo de nuevo, agregar `allowedUsers` a `B2B2C_TRACKER` en `server/modules.js` (sin permiso no aparece en el menú y la ruta da 403).
- **Datos**: tráfico = `b2b2c_tracker.json` (carpeta del Daily), lo arma `Daily_Dashboard/b2b2c_tracker_sync.py` desde `data.analytics.b2b_partners_agg_weekly_traffic` (query de Producto B2B2C; semana ISO, partida por mes → una sola query sirve para semanal y mensual) y lo sube "Actualizar reales" (`daily_sync.py`). Resultados = `daily_b2b2c_data.json` (actuals + actuals_ly, nominales): no hay query nueva de resultados. La tabla exige filtrar por `event_year_week` (partición) y su `country` trae basura de escaneos: solo se usan los países de `SITES`.
- **Tráfico incompleto**: la tabla tiene semanas con días sin cargar (2025-25, 28, 31–34, 41–47, 49–52; 2026-02–05, 12, 14–15, 28). Si los bookings del tráfico (total, sin filtros) quedan debajo del 70% (semana) / 85% (mes) de las orders del Daily, el período se marca rayado y queda fuera del YoY y de la tendencia del funnel. Los resultados no se tocan.
- **Período en curso**: resultados comparados a igualdad de días (LY y tendencia cortados al mismo día de la semana / del mes); el tráfico no tiene apertura diaria, así que en curso no se compara. En el evolutivo la barra en curso va clara y sin líneas.
- **Ojo**: usuarios = únicos por semana y fila ("usuarios-semana"; al sumar se duplican), plataforma solo existe en el tráfico, país del tráfico = país de navegación (en el Daily, el del partner), checkout puede superar a PI (así viene de la tabla, a revisar con Producto). Partners por API (Livelo-API, ITAU…) tienen resultados pero no tráfico.
- **Comparaciones y períodos**: vs LY, vs tendencia y vs período anterior (semana / mes anterior; en curso, cortado al mismo día). Período "Acumulado FY" (abril → hoy): resultados hasta ayer vs el mismo tramo del año pasado; tráfico solo de meses cerrados.
- **Embudo**: SVG con anchos en escala logarítmica (de usuarios a bookings hay ~100x), conversión de cada paso y Δ en pp a la derecha.
- **Partners** (2026-11-10, a partir del tablero de tráfico de Brasil, card 142410, misma fuente; sus números de oct-26 cierran exacto): ranking por búsquedas con share, conversión y eficiencia; burbujas búsquedas (log) vs conversión; conversión por partner; evolutivo apilado (top 7 por búsquedas de la ventana + Resto, `evoByPartner`). Colores: paleta categórica validada de la skill dataviz, asignada por ese orden (no por el período elegido). Ojo: ese tablero llama "Unique Buyers" a los bookings del tráfico, que son transacciones y quedan 15–40% arriba de las orders del Daily.
- **Lectura y puente** (2026-11-10): arriba de todo, 3 líneas automáticas (resultado y driver principal; paso del funnel que más se movió; top 3 partners que suman y restan con su driver) y un waterfall que descompone NR / FVM / GB / orders en búsquedas × conversión × orders/bookings × ticket × take rate × margen con LMDI (las contribuciones suman exacto la variación). "Comparar contra" (LY / tendencia / período anterior) está en la barra y aplica a toda la página. Sin tráfico comparable el puente arranca en orders. El ranking suma "Qué lo mueve" (driver principal del NR de cada partner).
- **Mix de productos** (2026-11-10, "¿mantenemos CvR con productos de menor ASP?"): ticket = Σ share de orders × ticket del producto y conversión = Σ share de búsquedas × conversión del producto; cada variación se separa en mix y "dentro de cada producto" (descomposición simétrica, suma exacto). Tabla por producto, cuarta línea de la Lectura con el veredicto y, en el puente, ticket y conversión abiertos en mix / precio y mix / producto. La apertura por producto del Daily suma exacto el total (orders y GB). Sin efecto con un producto filtrado.
- **Vistas** (reorganizadas 2026-11-12, Diego: "para el owner de cada país"): pestañas Portada · Cartera · Brasil · Argentina · México · Chile · Colombia · Perú (`?view=portada|cartera|pais`; `?view=detalle` va al país filtrado y `?view=moonshot` a Cartera). **Página de cada país** (ya no hay "Detalle" aparte: todo lo que tenía vive en cada país): encabezado con el owner (director con más NR de la cartera del país), índice de secciones y seis secciones numeradas: 1 Resumen (Lectura + KPIs con LY, tendencia y período anterior), 2 Qué explica la variación (puente + mix), 3 Tráfico (funnel, **conversión por producto Nacional vs Internacional** y evolutivo), 4 Cartera del país, 5 Partners (ranking completo, eficiencia, conversión y evolutivo por partner) y 6 Apertura (partner / producto / plataforma / Nac-Int). Filtros propios del país en la barra: partner (solo los del país, `options.partnerByPais`), producto, plataforma y Nac / Int. **Portada** (para el Chief): Lectura y KPIs del total, puente por país, una fila por país y "Cartera por país" (cuentas y NR por cuadrante, owner y candidatas a 3x). Imprimible (A4 apaisado).
- **Nacional / Internacional** (2026-11-12): `ruta` = `route_type` de la tabla de tráfico (NAC / INT / "(Sin dato)"), nueva dimensión de `b2b2c_tracker.json` (`Daily_Dashboard/b2b2c_tracker_sync.py`). Como la plataforma, solo existe en el tráfico (`T_ONLY` del modelo): filtrarla no cambia los resultados y su apertura no trae orders / NR. No hay apertura por destino puntual. Con un `b2b2c_tracker.json` viejo (sin la columna) todo queda en "(Sin dato)".
- **Cartera** (2026-11-12, pestaña "Cartera" y sección 4 de cada país, `cartera()` del modelo, `?view=cartera`; reemplaza al Moonshot con base de clientes): por partner × país, FY anualizado. Techo = NR por usuario de tráfico (NR / usuarios-semana de los meses cerrados con tráfico completo) de sus pares: misma industria (del Excel del equipo, `b2b2c-partner-bases.json`; la `industry` de `comdev_cartera_b2b2c_historic` está mal cargada) del país → de la región → de todos los países, lo primero con 3 o más; sin industria, el país → la región (2026-11-12): mediana = realista (tope 2x), p75 = moonshot (tope 5x). Cuadrantes: NR anual ≥ $1M = grande, techo moonshot ≥ 2x = alto → **Estrellas** (crecer exponencial), **Apuestas** (validar y escalar), **Maduras** (defender y rentabilizar), **Despriorizar**; sin tráfico (API) aparte. Candidata a 3x = techo ≥ 3x. Palanca = la más lejos de la mediana de pares entre activación (búsquedas por usuario), conversión (orders por búsqueda) y valor (NR por order); las cuentas que derivan tráfico directo a la compra (menos búsquedas que bookings, p.ej. TurismoCity) no separan activación de conversión. PI no se muestra en el funnel ni en la apertura hasta validar con Producto B2B2C qué mide (2026-11-12). **Perfil comercial** del Managerial (`_actuals_gestional.json`, `MGR_FILE_ID`, meses cerrados del FY): comisión = −white_labels_api / GB (profit sharing en Banco de Chile, TurismoCity y Viajes Naranja), canje = GB con millas (`ac_mi`) / GB, monoproducto (≥ 80% de las orders) y verticales a sumar (mediana de share de pares ≥ 10%, propia < 5%; a las aerolíneas no se les sugiere vuelos). De `server/b2b2c-partner-bases.json` (Excel del equipo) solo se usa la industria; las bases de clientes, no. Hoja de ruta: `B2B2C_TRACKER_ROADMAP.md`.
- **Hueco del Daily**: actuals_ly llega hasta `meta.ly_to` (30-nov-25) y actuals arranca en `actuals_from` (1-ene-26); dic-25 viene solo mensual en `actuals_ly_fy_rest`. El mensual lo usa; las semanas que tocan el hueco quedan sin resultados (null), sin marcar el tráfico y fuera de las tendencias.
- **Local**: sin la primera corrida de "Actualizar reales" con este código, el `b2b2c_tracker.json` no está en Drive; para probar, `python Daily_Dashboard/b2b2c_tracker_sync.py --out x.json` y cargarlo en `_store`.

## Cosechas B2B (2026-11-17)
Página `/cosechas-b2b` ("Cosechas B2B · ventas, cancelaciones y reconocimiento"; se llamó "Embudo B2B" y `/embudo-b2b` el mismo día; el código y `embudo_b2b.json` conservan ese nombre) (fila en "Más tableros", debajo del B2B2C Tracker; `server/embudo-b2b-page.js` + modelo `server/embudo-b2b.js`): qué pasa con lo que vende B2B y por qué el GD y el RI del Daily no coinciden en un mismo mes (p.ej. Argentina HTML nov-26: ~1,9 M por GD y ~1,1 M por RI). Filtros país / canal (HTML / API) / producto / período de venta, estado en la URL.
- **Permisos**: abierto a cualquier dominio permitido desde 2026-11-17 (Diego), con el cartel "WIP". Para restringirlo de nuevo, agregar `allowedUsers: EQUIPO_B2B` a `EMBUDO_B2B` en `server/modules.js`.
- **Datos**: `embudo_b2b.json` (carpeta del Daily), lo arma `Daily_Dashboard/embudo_b2b_sync.py` con las reglas B2B de `daily_sync.py` y lo sube "Actualizar reales". Cuatro tablas: `cohortes` (vendido por mes de venta y estado de hoy, bruto y × gradiente), `ri` (RI del Daily por mes de reconocimiento y mes de venta), `cosecha` (confirmado por mes de venta × mes de reconocimiento, también futuros) y `pagos` (solo HTML, por `payment_methods` de `data.lake.channels_bo_product`, de la fila emitida si la venta tiene varias). Corrido solo (`py Daily_Dashboard/embudo_b2b_sync.py --out x.json`) no sube nada; para probar en local, cargarlo en `_store` con carpeta del Daily y nombre `embudo_b2b.json`.
- **Reglas**: vendido = gestion_gb por fecha de gestión (lob_gestion de venta B2B), sin gradiente; GD del Daily = × confirmation_gradient. Estado de hoy = current_state (si no, el de la venta): Cancelado, Pendiente (Activo), y lo confirmado se separa en Reconocido (fecha de reconocimiento hasta ayer) y A reconocer. Fecha de reconocimiento = la del RI del Daily (check-in en API Hoteles, recognition_date en el resto). RI = sin gradiente y sin API cancelado antes del check-in. Validado: Argentina HTML oct-26 da 3.249k por GD y 2.082k por RI, como el Daily.
- **Secciones**: árbol de lo vendido (cancelado / pendiente / confirmado → reconocido / a reconocer, con el GD al lado); gradiente vs cancelación real en US$ por mes de venta (mes maduro = ≤ 5% todavía abierto, `MADURO_PCT`; el resumen compara solo esos); cosecha (aging venta → reconocimiento: M0..M6, M7–12, M13+, en % acumulado, % del mes o US$; celdas futuras = viajes programados); GD vs RI de un mes (RI abierto por cuántos meses antes se vendió); HTML por medio de pago (agrupado en `MEDIOS` del modelo); tabla por país.
- **Primeros hallazgos (datos al 16/11/2026)**: en los meses maduros el gradiente descuenta menos de lo que se cancela (API 48,4% real vs 42,7%; HTML 31,8% vs 27,0%). En HTML, "Reservá y pagá después" (`NATIVE_PROMISE_PAY`) se cancela ~70% y el gradiente le descuenta ~50%.

- **Cambios 2026-12-15 (Diego)**:
  - **Negocio y país**: HTML / API es un pill arriba (nunca la suma). El país es una fila de botones con bandera SVG (Total + mercados ordenados por vendido; Windows no dibuja emoji de banderas).
  - **Gradiente vs cancelación real**: se mide sobre lo que **ya hizo check-in** (columna `viajo` de `cohortes`: check-in, o la fecha de reconocimiento si falta, <= `hasta`), real y gradiente sobre esa misma base. El resumen usa solo meses "completos" (>= 95% ya viajado): en los parciales lo viajado son reservas de poca anticipación, que cancelan mucho menos. Con un JSON sin `viajo` vuelve a la comparación anterior (todo lo vendido, meses con <= 5% abierto) y avisa.
  - **Resumen regional** (solo en Total, para VPs): insights automáticos + tabla por mercado (cancelación real vs gradiente, cosecha M0 / M1 / M3, demora, activos próximos 30 días).
  - **Activos a gestionar**: tabla `activos` del JSON (estado Activo por ventana de check-in desde `hasta` × agencia); top 25 agencias por lo que hace check-in en 30 días. Foto de hoy, no usa el período.
  - **Agencias con mayor cancelación**: tabla `agencias` (ventas con check-in en los últimos 12 meses, por agencia; >= US$ 1.000) + `agencias_dim` (nombre, grupo, KAM, director de `data.lake.cartera_b2b`). Rankings por % (agencias con >= US$ 50 k, `MIN_AG_GB`) y por exceso en US$ sobre el gradiente. Hay agencias 100% canceladas fuera de la cartera: se marcan.
  - **GD vs RI**: una sola sección (frase principal, barras con "reconocido en el mes" alineado entre vendido y RI, y la cascada "Paso a paso").
  - El JSON pasó de ~1,7 a ~5,7 MB (agencias). Si falla la query de cartera, sale igual sin nombres.

## Fixed Cost (2026-12-18)
Página `/fixed-cost` (`server/fixed-cost-page.js` + datos `server/fixed-cost.js`, GET `/fixed-cost/data`): costos fijos de B2B y B2B2C. Reemplaza en el menú ("P&L Detail") al tablero de Apps Script.
- **Acceso**: solo `FIXED_COST.allowedUsers` (`modules.js`). Al resto no le aparece el botón (ni en el buscador) y la ruta responde "No tenés acceso a esta sección" (página) o 403 (datos). Para sumar a alguien, agregar su mail ahí y redeployar.
- **Consolidador** (`pnl-fuente.js`, series del Hub `bl` / `ly` / `bg`): líneas con vista gestional "fixed cost" por LoB, canal, país, línea y mes; `bl` se parte en real (hasta `PNL_ULTIMO_CERRADO`) y Run Rate. NR = N3 net revenue; FVM = vista "palancas" (igual que el Hub). Costos en positivo; Capitalized IT resta.
- **Excel de detalle** ("B2B Last 3 Years", hoja **"B2B total"**: Exp. Rep. × línea del P&L × mes calendario, solo Actuals, B2B + B2B2C total sin LoB ni país): trae sueldos, así que **no va a Drive ni a git**. `py scripts/fixed-cost-upload.py "<Excel>"` lo convierte a `fixed_cost_detalle.json` (cols `gasto, linea, fecha, valor`) y lo sube directo al almacén (id `fixed-cost-detalle`, en `"ownia_only"` de `drive-manifest.json`: /ingest lo acepta y el mirror no lo toca). Volver a correrlo cada vez que llegue un Excel nuevo. "B2B total" = "B2B directo" + "B2B indirecto" (verificado 2026-12-20): el directo / indirecto queda para una etapa siguiente.
- **Tablero de datos (2026-12-20, Diego: "primero tablero, después resumimos")**. Reemplaza la versión "concluyente" del 2026-12-19 (frases, KPIs, barras de desvío, peso por negocio, mini P&L: siguen en el historial de git, 6ef39d6). Filtros: LoB / canal / período, vista **Comparativo** (real, budget, LY y diferencias), **Mes a mes** (con serie Real / RR, Budget o Año ant.) o **Años fiscales** (2026-12-21: FY23 al FY en curso con la variación contra el año anterior; sale de `act` / `rr` / `ly` / `fy25` / `fy24` / `fy23` por fecha real, y el período elige los meses: YTD = mismos meses de cada año, un mes = ese mes en cada año, FY = años completos con el en curso real + RR; en el Excel y la conciliación, solo los FY con Excel, desde FY25), formato y decimales; todo en la URL (`vista`, `serie`, `base`, `fmt`, `dec`). Secciones:
  1. **P&L** (consolidador): GB, Net Revenue, Operating Contribution; **OC Fixed Cost** (Fulfilment Center Fees = Risk + Operations + Customer Service; Channels, Marketing Personnel; Loyalty Program); **Fixed Cost** (IT Personnel, Capitalized IT, Sourcing = Air + Non Air, Finance & Admin, General Management); Total Fixed Cost. Sourcing Air / Non Air sale del `Producto` del consolidador (`flights` = Air, el resto Non Air; `lineaDe` en `fixed-cost.js`; el histórico fy23-fy25 trae un producto más agrupado: flights / hotels / ona / packages general, y se abre igual). Una línea nueva cae al final de su bloque por N5.
  2. **Ratios de eficiencia**: las mismas filas sobre **% GB / % NR / % OC** (selector), diferencias en pp.
  3. **Payroll y non payroll por línea** (Excel): cada línea → Payroll (**Salaries + Bonus & Commissions**) y Non payroll (el resto), con cada concepto; filas que se abren y cierran. Real contra los mismos meses del año anterior (el Excel no tiene budget).
  4. **Conciliación**: Excel contra consolidador por línea, B2B + B2B2C total, meses con real en las dos fuentes, período actual y mismos meses del año anterior; OK si la diferencia es < 0,5% (o < US$ 1.000). En el Excel "Fulfilment Center Fees" = Customer Service + Operations + Risk y "Sourcing" no se abre (`EXCEL_A_CONSO`). Por año: FY25 cierra exacto, FY26 −1,0 M (IT −1,2 M), FY27 abr-nov −4,9 M. Al 2026-12-20 (abr-nov 2026) no cierran IT Personnel (Excel 3,9 M por debajo), General Management (−1,7 M) y Sourcing (+0,7 M).
- **Local**: `py scripts/fixed-cost-upload.py "<Excel>" --to-dir _store` y `FIXED_COST_CANON_DIR=<carpeta con bl/ly/bg.json de GET /ingest/canon/<serie>> node scripts/dev-local.js` (la carpeta, fuera del repo).

## Pipeline Hunting (2026-11-04)
Deals del pipeline B2B2C H2'27 (FY27: abril a marzo) en dos lugares, con el mismo modelo (`server/pipeline-slide.js`, datos en `public/weekly/pipeline-h2-26.json`):
- **Página `/pipeline-hunting`** (tarjeta en "Más tableros", `server/pipeline-hunting-page.js`): todos los deals + "+ Otros" hasta los totales fijos (NR H2'27 4,1 M, FVM H2'27 1,5 M). Mismos permisos que el Daily.
- **Slide "B2B2C — Pipeline Hunting" del Flow** (después de Status KRs, `kind:'b2b2c_pipeline'` en `Daily_Dashboard/dashboard.html`): top 12 por NR H2'27 + Otros + evolutivo de FVM. Lee `/_gas/weekly/pipeline.json`: solo anda en Ownia (en Apps Script avisa).
- **Criterio de la tabla** (verificado contra la slide de Metabase): NR Y3 = amount del deal; NR H2'27 = NR Y3 × rampa de 36 meses acumulada desde el mes del ETD (cuenta como mes 1) hasta mar-27 / 12; FVM = NR × FVM/NR de HubSpot. La query de `Daily_Dashboard/pipeline_b2b2c.sql` arranca la rampa el mes siguiente: no usarla para los montos.
- **Se actualiza con "Actualizar reales"** (2026-11-04): `daily_sync.py` llama a `Daily_Dashboard/pipeline_b2b2c_sync.py`, que corre `pipeline_b2b2c.sql` y sube `pipeline_b2b2c.json` a la carpeta del Daily de Drive y a Ownia (mismo flujo que Partners API; si falla, no corta la sync y queda el anterior). El servidor lo lee del almacén de archivos (`modelFromStore`); si no está o viene roto, usa la foto del repo (`public/weekly/pipeline-h2-26.json`). **Lo manual vive en `pipeline_b2b2c_sync.py` y no cambia solo**: `MANUAL_DEALS` (Mercado Pago, escenario neutro), `TOTALES` (4,1 M / 1,5 M) y `EVOLUTIVO` (FVM por mes; ene-mar del P&L). Los logos son favicons (`public/weekly/pl-*.png`).
