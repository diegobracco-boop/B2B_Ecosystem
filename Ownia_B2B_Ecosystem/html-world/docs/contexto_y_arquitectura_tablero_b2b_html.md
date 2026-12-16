# Contexto del Proyecto: Tablero Ejecutivo B2B · Canal HTML + Copiloto BI (Toqan + TF-IDF)

Este documento describe las reglas de negocio, la arquitectura funcional, el modelo de datos y las decisiones de diseño implementadas hasta el momento en `tablero_b2b_html.jsx` para continuar iterando sin perder consistencia financiera ni técnica.

---

## 1. Contexto de Negocio y Reglas Fiscales (Obligatorias)

- **Unidad de Negocio**: Despegar B2B · **Canal HTML** (agencias de viaje afiliadas que compran a través del portal web; excluye integraciones por API).
- **Fuentes de Datos**:
  - **The Hub (P&L Financiero)**: Fuente oficial para la Pestaña 1 (`GB`, `NR`, `OC`, `Órdenes` y ajustes centrales `OPS + RG`).
  - **Datalake B2B**: Fuente operativa para las Pestañas 2 a 6 (agencias, Pareto, métodos de pago/cuotas, verticales de producto, ejecutivos comerciales KAM y comisiones).
- **Calendario Fiscal Despegar**: Corre de **abril a marzo** (12 meses).
  - `FY27` (año actual): Abril 2026 – Marzo 2027.
  - `FY26` (`LY`, año anterior): Abril 2025 – Marzo 2026.
  - **Trimestres Fiscales**: `Q1` = Abr–Jun | `Q2` = Jul–Sep | `Q3` = Oct–Dic | `Q4` = Ene–Mar (`H1` = Abr–Sep, `H2` = Oct–Mar).
  - **Corte Temporal Actual**:
    - **YTD Real**: `Abr–Nov` (primeros 8 meses cerrados, índices `0..7` en los arrays mensuales).
    - **Run Rate (`RR`)**: `Dic–Mar` (4 meses proyectados, índices `8..11`). Visualmente **siempre** debe diferenciarse de los meses reales (barras grises o con patrón rayado + línea divisoria vertical en `Dic`).
- **Filtro Global Geográfico**: `Total`, `Brasil`, `México`, `Colombia`, `Argentina`, `Chile`, `Perú`, `Otros`. Impacta y recalcula todas las vistas.
- **Modo Visual**: Soporte completo Claro / Oscuro (`darkMode`, por defecto oscuro ejecutivo).

---

## 2. Glosario Financiero y Convenciones de Formato

### Fórmulas Base
- **GB (Gross Bookings)**: Valor bruto total vendido al cliente final en USD.
- **NR (Net Revenues)**: Ingreso neto de Despegar sobre esas ventas en USD.
- **OC (Operating Contribution)**: Margen de contribución luego de costos variables operativos directos ($\text{NR} - \text{costos directos}$). **Puede ser negativo** (ej. Perú, Otros y `OPS + RG`).
- **Órdenes (Orders)**: Cantidad de reservas emitidas.
- **Take Rate**: $\frac{\text{NR}}{\text{GB}}$ (porcentaje del GB capturado como ingreso neto).
- **Margen Contribución**: $\frac{\text{OC}}{\text{NR}}$.
- **Ticket Promedio (AOV)**: $\frac{\text{GB}}{\text{Órdenes}}$.
- **Variación Interanual ($\text{YoY}$)**: $\frac{\text{Actual} - \text{LY}}{|\text{LY}|}$ (verde si sube, rojo si baja; `–` si $\text{LY} = 0$).
- **Diferencias**: $\Delta = \text{Actual} - \text{LY}$ en USD/órdenes. Para shares o tasas se utiliza $\Delta\text{ pp}$ (puntos porcentuales) o $\text{bps}$ ($100\text{ bps} = 1.0\text{ pp}$).
- **OPS + RG**: Ajustes operativos y regionales centrales. No tienen `GB` ni `Órdenes` asignados a un país específico, pero suman al `NR` y `OC` del **Total B2B HTML** consolidado.

### Formatos Numéricos
- **USD Abreviado**: `$320.4M`, `$37.2M`, `-$520K`, `$18K` (tickets unitarios sin abreviar: `$752`).
- **Porcentajes**: `1 decimal` general (`11.6%`, `+13.8%`), **excepto** `% comisión sobre GB` en la Pestaña 6 que lleva **`2 decimales`** (`8.40%`).
- **Cantidades / Órdenes**: Separador de miles `es-AR` (`15.120`) o compacto con `K` (`425.8K`).

---

## 3. Arquitectura Dual de IA / NLP (Decisión Clave de Producto)

La aplicación separa estrictamente el rol del agente LLM externo del motor determinístico local:

### A. Página Inicial de Entrada (`activeTab === 0` · `CopilotoHomeView`) — Con Agente Toqan
- Es la **puerta de entrada principal** del tablero (2 columnas: Workspace conversacional a la izquierda + catálogo de consultas sugeridas a la derecha). **No hay mensaje de bienvenida ni panel de accesos directos**: el chat arranca vacío y el **input está arriba** (selector de modo de salida + caja de texto), con el stream de mensajes debajo.
- **Integración API Oficial Toqan (`https://api.toqan.ai/api`)**:
  - Autenticación vía header `X-Api-Key` (vinculada al Space/Agente configurado en Toqan).
  - `POST /create_conversation` con `{ user_message }` $\rightarrow$ retorna `conversation_id` y `request_id`.
  - `POST /continue_conversation` con `{ conversation_id, user_message }` para mantener memoria en el hilo.
  - Polling asíncrono a `GET /get_answer?conversation_id=...&request_id=...` hasta que `status === "finished"`.
  - En cada turno se adjunta un bloque `[CONTEXTO_TABLERO_B2B_HTML_FY27_YTD: {...}]` con el resumen numérico auditado de las 6 pestañas y se parsea un bloque JSON opcional (`{"syncCountry": "...", "syncMetric": "..."}`) al final de la respuesta para sincronizar el tablero.
- **Fallback y Generative UI**: Incluso sin `X-Api-Key` (o si la red falla), el pipeline local clasifica la consulta y renderiza **tarjetas interactivas Recharts embebidas en el chat** (`CopilotVisualCard`):
  - `waterfall` (Puente YoY usando barras apiladas `base` transparente + `span` coloreado).
  - `multi_bar` (Comparativas multi-país y embudo P&L `GB → NR → OC`).
  - `what_if` (Simulador interactivo con slider en vivo para shocks en `% GB`, `pp` o `bps` de Take Rate).
  - `scatter` (Matriz de eficiencia 4 cuadrantes: Take Rate vs Margen OC/NR).
  - `donut` (Participación de mercado), `pacing` (YTD Real vs Run Rate FY27), `time_slice`, `scorecard` y `table` (con toggle gráfico $\leftrightarrow$ tabla).
- Incluye visor/copiador en 1 clic del **System Prompt Oficial de Toqan** (`TOQAN_SYSTEM_PROMPT`).

### B. Barra de Filtro Inteligente en Pestañas 1 a 6 (`TfIdfTabFilterBar`) — 100% Local (SIN Toqan)
- En las pestañas analíticas (`activeTab` 1 a 6) **no se invoca la API de Toqan**.
- Opera una barra de comandos instantánea impulsada por `classifyQueryHybrid`:
  1. **Expansor de +180 abreviaturas y jerga B2B/rioplatense**: ISO/ciudades (`br`, `mx`, `cdmx`, `arg`, `co`, `chi`, `pe`), regiones (`cono sur` $\rightarrow$ AR+CL, `andinos` $\rightarrow$ CO+PE, `top 2` $\rightarrow$ BR+MX), finanzas (`gmv/fact/vtas` $\rightarrow$ GB, `rev/ing` $\rightarrow$ NR, `contrib/ebitda/gan` $\rightarrow$ OC, `tr` $\rightarrow$ Take Rate, `mg` $\rightarrow$ Margen, `tkt/aov` $\rightarrow$ Ticket, `rr/fcst` $\rightarrow$ Run Rate) y verticales (`ags`, `s/kam`, `htl`, `flt`, `actv`, `mp`, `tc`, `pix`, `comis`).
  2. **Tolerancia a typos**: Distancia **Damerau-Levenshtein** ($\le 2$ con transposiciones).
  3. **Scoring Híbrido**: Stemming en español + Bigramas + **TF-IDF Sublineal** ($1 + \ln(\text{tf})$) + **Okapi BM25** ($k_1 = 1.5, b = 0.75$) sobre `INTENT_CORPUS`.
  4. **Efecto en UI**: Cambia el filtro global de país, alterna la métrica activa en Tab 1, cambia la vertical (`Hoteles | Vuelos | Actividades`) en Tab 4, filtra filas de tablas por texto residual (ej. `"SIN KAM"`, `"CVC"`, `"Almundo"`, `"IATA"`) o salta a otra pestaña si la intención es cruzada.

---

## 4. Estructura Actual del Código (`src/App.tsx`)

Actualmente todo vive en un **único archivo React** (`src/App.tsx`, JS sin tipos; Vite no tipa) compatible con Tailwind 4, `recharts`, `lucide-react` y `pptxgenjs`:

| Sección en archivo | Responsabilidad |
| :--- | :--- |
| `TOQAN_SYSTEM_PROMPT` | Prompt listo para pegar en Toqan Space con reglas fiscales, abreviaturas y contrato JSON. |
| `RAW_MARKET_DATA` y `OPS_RG_DATA` | Series mensuales auditadas (12 meses FY27 y FY26) por país. Total YTD reconciliado: **GB $320.4M**, **NR $37.2M**, **OC $9.1M**, **425.8K órdenes**. |
| `METRIC_META` y Formateadores | Funciones `sumYTD`, `sumRR`, `sumFY`, `calcYoY`, `formatUSD`, `formatPct`, `formatPP`, `formatOrders`. |
| Motor NLP (`classifyQueryHybrid`) | Normalización, `PHRASE_EXPANSIONS`, `TOKEN_ABBREVIATIONS`, `damerauLevenshtein`, `CORPUS_INDEX` y extracción de slots/memoria anafórica. |
| `buildAnalyticalTabsDataset` | Generador determinístico sensible al país seleccionado (`selectedCountry`) que escala matemáticamente los datos de las Pestañas 2 a 6 manteniendo coherencia con el GB de Tab 1. |
| `buildCopilotResponse` | Motor narrativo y constructor de payloads visuales para las 16+ intenciones del Copiloto. |
| `CopilotoHomeView` (Tab 0) | Página de aterrizaje con cliente HTTP Toqan (`create_conversation`, `continue_conversation`, `get_answer`), selector de modo de salida, tarjetas Generative UI y `SlideDeckCard`. El estado de la conversación vive en `App` (ver sección 6). |
| Modos de salida (bloque 6-B) | `loadCopilotSession`/`saveCopilotSession`, `sanitizeDeck`, `visualToSlide`, `buildLocalDeck`, `exportDeckToPptx`, `DeckChart`, `DeckSlideView`, `SlideDeckCard`. |
| `TfIdfTabFilterBar` | Buscador/filtrador local TF-IDF presente arriba de las Pestañas 1 a 6. |
| **Tab 1** (`MonthlyEvolutionChart`, `MarketYoYChart`, `MarketDetailTable`) | 5 KPI Cards YTD + Gráfico combinado mensual (patrón SVG rayado en meses Run Rate + línea LY) + Barras horizontales YoY por mercado + Tabla ordenable con `OPS + RG` y `Total` fijos en `<tfoot>`. |
| **Tab 2** (`Tab2AgenciesView`) | Banner insight dinámico, Agencias activas mensuales, Doble eje de agencias al 80% GB, Curva AreaChart de Pareto YTD con guías en 80%, LineChart Top 8 agencias y Tabla Top 60 con barra de GB, código `AG-` y KAM. |
| **Tab 3** (`Tab3PaymentsView`) | Barras 100% apiladas mensuales por medio de pago, Tabla YTD con $\Delta\text{ pp vs LY}$ y BarChart de cuotas con tarjeta (`1 pago`, `3x`, `6x`, `9x/10x`, `12x`, `s/d`). |
| **Tab 4** (`Tab4ProductsView`) | Barras apiladas mensuales por producto, Tabla YTD con ticket `GB/orden`, y toggle `Hoteles | Vuelos | Actividades` que muestra 2 tablas Top 25 lado a lado. |
| **Tab 5** (`Tab5KamsView`) | 4 KPIs del **último mes real cerrado (Noviembre vs Nov LY)**, gráfico combinado Agencias/KAM + N° KAMs, productividad GB mensual/KAM y Tabla YTD incluyendo fila destacada `SIN KAM`. |
| **Tab 6** (`Tab6CommissionsView`) | 4 KPIs YTD (`% comisión s/GB` con **2 decimales**), gráfico mensual doble eje (USD + `%`), ScatterChart Top 60 (`X = GB`, `Y = % comisión`, `Z = USD comisión`) y tabla ranking. |

---

## 5. Pautas Técnicas y Próximos Pasos Sugeridos para Iterar con Claude

1. **Modularización a Proyecto Multi-Archivo (Vite / Next.js + TypeScript)**:
   - Separar en `src/data/` (conectores a The Hub / Datalake y mocks), `src/nlp/tfidfEngine.ts`, `src/services/toqanClient.ts`, `src/components/copilot/` y `src/components/tabs/Tab1..Tab6.tsx`.
2. **Proxy Backend para Toqan API (Seguridad & CORS)**:
   - Actualmente `X-Api-Key` se ingresa en UI para prototipado rápido. Al pasar a producción, mover las llamadas a `/create_conversation`, `/continue_conversation` y `/get_answer` a un Route Handler (`/api/toqan/...`) guardando `TOQAN_API_KEY` en variables de entorno del servidor.
3. **Invariantes que NO se deben romper al editar**:
   - Mantener la reconciliación contable en `Total`: $\text{NR}_{\text{Total}} = \sum \text{NR}_{\text{Países}} + \text{NR}_{\text{OPS+RG}}$ y $\text{OC}_{\text{Total}} = \sum \text{OC}_{\text{Países}} + \text{OC}_{\text{OPS+RG}}$.
   - En Recharts, conservar el Waterfall con dos series `<Bar stackId="wf" />` (`base` transparente + `span` coloreado) en lugar de tuplas `[min, max]` para evitar errores de renderizado en versiones recientes de Recharts.
   - Respetar siempre la distinción visual entre `Abr–Nov` (YTD Real) y `Dic–Mar` (Run Rate), y los **2 decimales** en `% comisión sobre GB`.

---

## 6. Persistencia de sesión, modos de salida y deck de slides

### 6.1 Persistencia en `sessionStorage`
- `messages`, `sessionMemory` y `outputMode` viven en `App` (no en `CopilotoHomeView`, que se desmonta al cambiar de pestaña) y se pasan como props (valor + setter).
- Key: `b2b_copiloto_session_v1` con `{ messages, sessionMemory, outputMode, convId }`. Se hidrata una sola vez en el init de `useState` (con `try/catch`) y se guarda con un `useEffect`.
- **Nunca se guarda la `apiKey`** (queda solo en memoria; `convId` sí, para continuar el hilo de Toqan).
- `visual` contiene funciones (`fmt`) y no es serializable: se descarta al guardar y se reconstruye al renderizar con `buildCopilotResponse(msg.analysis, dataset)` (determinístico sobre `marketRows`). Los `deck` son JSON puro y se guardan tal cual. Se persisten como máximo los últimos 60 mensajes.
- Botón **Nueva conversación** (header del chat): limpia `messages`, `sessionMemory` (default), `convId` y borra la key. Si no hay mensajes ni `convId`, la key se elimina.

### 6.2 Modos de salida
- Control segmentado sobre el input: `Análisis ad-hoc` (`adhoc`, default) | `1 slide` (`slide`) | `Deck (3–6 slides)` (`deck`). El placeholder cambia según el modo.
- `adhoc`: igual que siempre (narrativa + `CopilotVisualCard`). `slide`/`deck`: narrativa corta + `SlideDeckCard` (`msg.deck`).
- A Toqan se le agrega `[MODO_SALIDA: ADHOC|SLIDE|DECK]` al mensaje y, en el contexto, números crudos: `series_mensuales` (GB/NR/OC/Órdenes FY27 y FY26 del país filtrado, 12 meses, USD; índices 0–7 real, 8–11 Run Rate) y `mercados` (gb/nr/oc/ord FY27 y FY26 numéricos). Se mantiene el contexto previo de las 6 pestañas.
- Respuesta de Toqan: se recorren **todos** los bloques ```json; si alguno trae `deck` pasa por `sanitizeDeck`; `syncCountry`/`syncMetric` sincronizan el tablero (pueden venir en el mismo objeto). Los bloques se quitan de la narrativa. Polling máximo ~90 s.
- `TOQAN_SYSTEM_PROMPT` tiene la sección `# MODOS DE SALIDA (ADHOC / SLIDE / DECK)` (copiar el prompt actualizado al Space de Toqan cada vez que cambie).

### 6.3 Contrato del deck (Toqan y fallback local)
```json
{"deck":{"title":"...","subtitle":"...","country":"Total","slides":[{
  "layout":"title|kpis|chart|chart_bullets|table|bullets",
  "title":"Título de acción: conclusión con cifra",
  "subtitle":"opcional",
  "kpis":[{"label":"GB YTD","value":"$320.4M","delta":"+12.3% YoY","trend":"up|down|flat"}],
  "chart":{"type":"bar|hbar|line|stacked_bar|waterfall|donut","unit":"usd|usd_m|pct|orders","categories":["Abr","May"],"series":[{"name":"FY27","values":[1,2]}],"rrFromIndex":8},
  "bullets":["máx. 3, ≤15 palabras"],
  "table":{"columns":["Mercado","GB","YoY"],"rows":[["Brasil","$120.1M","+10.2%"]]},
  "takeaway":"mensaje clave opcional",
  "source":"The Hub · FY27 YTD (Abr–Nov)"
}]}}
```
- Extensiones al contrato base: `unit: "usd_m"` ($M consistentes), `chart.decimals` (0–2, default 1) y `pct` como fracción (0.123 = 12.3%; si llegan puntos > 2 se normalizan dividiendo por 100).
- Waterfall: una sola serie con valores `[inicio, Δ1, ..., fin]` (primer y último = totales). Se dibuja con dos `<Bar stackId="wf">` (base transparente + span coloreado), nunca con tuplas `[min,max]`.
- `rrFromIndex`: barras/puntos de la serie 0 desde ese índice van con trama gris (línea punteada en `line`), con `ReferenceLine` y leyenda "Run Rate".
- `sanitizeDeck(raw, mode)`: valida/normaliza; descarta slides inválidas; 1 slide en `slide`, máx. 8 en `deck`; bullets a 3; values a número (no numéricos → `null`); devuelve `null` si queda vacío.

### 6.4 Fallback local determinístico (`buildLocalDeck`)
- Sin API key, o si Toqan falla / no devuelve slides válidas (en ese caso se agrega el aviso "*(Toqan no devolvió slides válidas · deck armado con motor local)*"). Usa solo números reales del dataset.
- `slide`: `visualToSlide` convierte `localResp.visual` según su `type` (waterfall, multi_bar, time_slice, pacing, donut, scorecard, what_if, o tabla si no mapea) con título de acción tomado de la narrativa y hasta 3 bullets.
- `deck` (5–6 slides, Situación → Complicación → Resolución): portada · KPIs P&L YTD (GB, NR, OC, Órdenes, Take Rate con YoY/pp) · GB mensual FY27 vs LY con `rrFromIndex: 8` · YoY por mercado (o GB/NR/OC del país) · visual de la intención consultada · conclusiones y próximos pasos armados con reglas (mercados con caída YoY, OC negativo, Run Rate).

### 6.5 `SlideDeckCard` y export PPTX
- Slide 16:9 de **fondo claro siempre** (también en dark mode), acento índigo, renderizada a 960×540 y escalada por CSS (la misma vista sirve para la tarjeta, miniaturas y modo presentación). Navegación anterior/siguiente, tira de miniaturas numeradas y botón **Presentar** (overlay a pantalla completa: ← →, Esc).
- **Exportar PPTX** con `pptxgenjs` (import dinámico, `LAYOUT_WIDE`): gráficos nativos (bar/line/doughnut; hbar = `barDir:'bar'`; stacked = `barGrouping:'stacked'`; waterfall = barra apilada con base en blanco), tablas nativas, KPIs como cajas, bullets y fuente en el footer. En PPTX el Run Rate se marca con "(RR)" en las categorías y una nota al pie (no hay trama por punto). Archivo: `Copiloto_B2B_HTML_<pais>_<yyyymmdd>.pptx`.
