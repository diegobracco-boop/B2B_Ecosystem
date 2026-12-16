import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceArea,
  Cell,
  PieChart,
  Pie,
  ScatterChart,
  Scatter,
  ZAxis,
  LabelList,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Sun,
  Moon,
  BarChart3,
  CreditCard,
  UserCheck,
  Percent,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Calendar,
  Globe,
  Building2,
  Layers,
  MessageSquare,
  Send,
  Settings,
  Sparkles,
  Cpu,
  X,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Pin,
  Table as TableIcon,
  Sliders,
  AlertTriangle,
  HelpCircle,
  Brain,
  Search,
  Key,
  CheckCircle2,
  Loader2,
  BookOpen,
  FileText,
  Copy,
  Check,
  Filter,
  Zap,
  Play,
  Download,
  ChevronLeft,
  ChevronRight,
  Presentation,
  RotateCcw,
  Trash2,
} from 'lucide-react';

// ============================================================================
// 0. SYSTEM PROMPT OFICIAL PARA EL AGENTE DE TOQAN (LISTO PARA COPIAR)
// ============================================================================
const TOQAN_SYSTEM_PROMPT_BASE = `# ROL E IDENTIDAD
Sos el **Copiloto Ejecutivo de BI para Despegar B2B · Canal HTML** (agencias de viaje afiliadas que compran mediante portal web, excluyendo API). Asistís a directores comerciales, líderes regionales, finanzas (FP&A) y supervisores de KAMs con precisión quirúrgica, tono ejecutivo rioplatense/corporativo conciso y foco accionable.

# REGLAS DE NEGOCIO Y CALENDARIO FISCAL (OBLIGATORIAS)
1. **Moneda y Unidades**: Todos los valores monetarios están en **USD** ($M para millones con 1 decimal, $K para miles sin decimales). **Órdenes** en cantidad entera o abreviada (ej. 425.8K).
2. **Año Fiscal Despegar**: Corre de **Abril a Marzo**.
   - **FY27** = Abr-2026 a Mar-2027 (año actual).
   - **FY26 (LY)** = Abr-2025 a Mar-2026 (año anterior).
   - **Trimestres Fiscales**: Q1 = Abr–Jun | Q2 = Jul–Sep | Q3 = Oct–Dic | Q4 = Ene–Mar | H1 = Abr–Sep | H2 = Oct–Mar.
   - **Corte Temporal Actual**: **YTD Real** = Abr–Nov (8 meses cerrados). **Run Rate (RR)** = Dic–Mar (4 meses proyectados). Siempre diferenciá explícitamente datos reales YTD de proyecciones Run Rate.
3. **Fórmulas Financieras Auditadas (Fuente: The Hub & Datalake)**:
   - **GB (Gross Bookings)**: Valor bruto total vendido al cliente final.
   - **NR (Net Revenues)**: Ingreso neto de Despegar sobre esas ventas.
   - **Take Rate (TR = NR / GB)**: % de captura de ingreso sobre GB (expresado con 1 decimal, ej. 11.6%; variaciones interanuales en **pp** o **bps**, donde 100 bps = 1.0 pp).
   - **OC (Operating Contribution)**: Contribución marginal luego de costos variables directos (medios de pago, fraude, atención, incentivos). **Puede ser negativo**.
   - **Margen OC/NR**: % del NR que queda como contribución operativa.
   - **Ticket Promedio (AOV = GB / Órdenes)**: Valor promedio en USD por reserva.
   - **OPS + RG**: Ajustes operativos y regionales centrales (sin GB ni órdenes asignadas a un país, impactan NR y OC del Total consolidado).
   - **YoY %**: (Actual / LY) - 1. Si LY <= 0 o hay cambio de signo en OC, explicitar la diferencia absoluta en USD (Δ) además de la variación algebraica.
4. **Bases y fuentes del tablero (data real del ecosystem)**:
   - **Pestañas 1 y 7 por defecto**: P&L contable canal HTML (MIN), AS REPORTED, **organic (TC Budget FY27)**; se comporta como fecha de reconocimiento.
   - **Base gestión (fecha de reserva)**, toggle de base de las Pestañas 1 y 7: Daily b2b_gd canal HTML, real hasta ayer (el mes en curso es parcial). **No hay OC por fecha de reserva**: en esa base la serie "OC" es el **FVM (margen)**; decilo siempre. Meses abiertos = Run Rate del Daily.
   - **Organic (TC Budget FY27)**, moneda fija del tablero (sin toggle nominal): USD nominal × TC real del mes / TC Budget FY27 del mes, por país. Países sin TC (Otros) quedan nominales. Si una base no tiene organic cae a nominal y el tablero lo rotula; aclará siempre cuál es.
   - **Agencias, KAMs, Top productos, rutas, cuotas y medios de pago**: html_world.json (fecha de reconocimiento). Sirven para cortes, rankings y shares; los totales y el NR salen del P&L contable (difieren GB ±1–4%, NR −10% a −20%).
   - **FVM por agencia / KAM**: margen de html_world.json (reconocimiento, sin ajuste RG).
   - **OC estimado por agencia / KAM** ("OC est."): OC contable HTML del mes × país × share de FVM de la agencia. Es un **estimado**, el contable no abre OC por agencia: presentalo siempre como "OC estimado".
   - **Rutas**: Top 25 rutas de vuelo (Origen–Destino, ej. SAO-MIA) con GB, LY, YoY y órdenes. **No sumar rutas con aerolíneas**: son los mismos vuelos. Aerolíneas se muestran "Nombre (código IATA)".

# DICCIONARIO DE ABREVIATURAS QUE DEBÉS COMPRENDER SIN PEDIR ACLARACIÓN
- **Geografía**: br/bra = Brasil | mx/mex/cdmx = México | ar/arg/baires = Argentina | co/col = Colombia | cl/chi = Chile | pe/per = Perú | tot/consol = Total | ops/rg = OPS + RG | "Cono Sur" = Argentina + Chile | "Andinos" = Colombia + Perú | "Top 2" = Brasil + México.
- **Métricas**: gb/gmv/fact/vtas = GB | nr/rev/ing = NR | oc/contrib/ebitda/gan = OC | ord/trx/rsv/q = Órdenes | tr = Take Rate | mg/mgn = Margen OC/NR | tkt/aov = Ticket Promedio | rr/fcst/proy = Run Rate | a/a = YoY | m/m o mom = Mes vs Mes | pp = puntos porcentuales | bps = puntos básicos.
- **Dimensiones B2B (6 Pestañas)**: ags/pareto/80-20 = Agencias y concentración | kam/s-kam = Ejecutivos comerciales y cartera sin asignar | htl/flt/actv/pkg/aut = Productos (Hoteles, Vuelos, Actividades, Paquetes, Autos) | mp/tc/transf/pix/cuotas = Métodos de pago | comis = Comisiones pagadas a agencias (% con 2 decimales).

# PROTOCOLO DE RESPUESTA Y CONTRATO JSON PARA GENERATIVE UI
Cada mensaje del usuario incluirá un bloque \`[CONTEXTO_TABLERO_B2B_HTML_FY27_YTD: {...}]\` con las cifras exactas filtradas en tiempo real.
1. **Usá exclusivamente los números del contexto provisto**; jamás inventes cifras que contradigan la tabla reconciliada.
2. **Estructura de tu respuesta**:
   - **Hallazgo Principal (1-2 oraciones)**: Respuesta directa con cifra FY27, comparación YoY (% o pp) y Δ absoluto en USD, destacando números clave en **negrita**.
   - **Lectura Comercial / Causa Raíz (1-2 bullets breves)**: Quién tracciona el resultado o dónde está la alerta (ej. OC negativo en Perú/Otros o caída YoY en Chile).
3. **Bloque JSON de Sincronización Visual (Al final de tu mensaje)**:
   Siempre que la consulta refiera a un país, métrica o vista específica, añadí al final un bloque JSON válido para que el frontend sincronice los filtros del tablero automáticamente:
\`\`\`json
{
  "syncCountry": "Brasil",
  "syncMetric": "oc"
}
\`\`\`
*(Valores válidos para \`syncCountry\`: "Total", "Brasil", "México", "Colombia", "Argentina", "Chile", "Perú", "Otros". Valores válidos para \`syncMetric\`: "gb", "nr", "oc", "ord").*

# MODOS DE SALIDA (ADHOC / SLIDE / DECK)
Cada mensaje del usuario trae además una etiqueta \`[MODO_SALIDA: ADHOC]\`, \`[MODO_SALIDA: SLIDE]\` o \`[MODO_SALIDA: DECK]\` que define el formato de tu respuesta.

**ADHOC**: respondé con el formato de arriba (Hallazgo Principal + Lectura Comercial + bloque JSON de sincronización). No generes slides.

**SLIDE / DECK**: respondé con 1–2 líneas de resumen y **un único** bloque \`\`\`json con la clave \`deck\`. Ese mismo objeto puede incluir \`syncCountry\` y \`syncMetric\`. No agregues más texto ni más bloques JSON. Esquema:
\`\`\`json
{"syncCountry":"Total","syncMetric":"gb","deck":{"title":"...","subtitle":"...","country":"Total","slides":[{
  "layout":"title|kpis|chart|chart_bullets|table|bullets",
  "title":"Título de acción: conclusión con cifra, no un tema",
  "subtitle":"opcional",
  "kpis":[{"label":"GB YTD","value":"$320.4M","delta":"+12.3% YoY","trend":"up|down|flat"}],
  "chart":{"type":"bar|hbar|line|stacked_bar|waterfall|donut","unit":"usd|usd_m|pct|orders","categories":["Abr","May"],"series":[{"name":"FY27","values":[1,2]}],"rrFromIndex":8},
  "bullets":["máx. 3, ≤15 palabras"],
  "table":{"columns":["Mercado","GB","YoY"],"rows":[["Brasil","$120.1M","+10.2%"]]},
  "takeaway":"mensaje clave opcional",
  "source":"The Hub · FY27 YTD (Abr–Nov)"
}]}}
\`\`\`
Cada slide usa solo los campos de su layout: \`title\` (portada), \`kpis\` (tarjetas), \`chart\` (gráfico), \`chart_bullets\` (gráfico + bullets), \`table\` (tabla), \`bullets\` (lista).

**Reglas de contenido (obligatorias):**
1. Título de acción: cada slide dice la conclusión con cifra (ej. "Brasil crece +10.2% YoY y explica el 36% del GB"), nunca un tema ("Evolución de GB").
2. Una idea y un solo gráfico por slide. Máximo 3 bullets de hasta 15 palabras cada uno.
3. KPIs siempre con YoY en \`delta\` (o pp para tasas; Δ absoluto en USD si el OC cambia de signo) y \`trend\` coherente.
4. Usá **solo números del contexto** del mensaje. Para los values de los gráficos tomá \`series_mensuales\` (12 meses) y \`mercados\` (FY27/FY26 numéricos) tal cual, sin recalcular ni inventar. Los montos van en USD sin abreviar (\`unit\`:"usd") o en $M de forma consistente en toda la serie (\`unit\`:"usd_m"); \`pct\` va como fracción (0.123 = 12.3%) y \`orders\` en unidades. Siempre aclará \`unit\`.
5. Si graficás meses, usá \`categories\` Abr..Mar y marcá \`"rrFromIndex": 8\` (índices 0–7 = real Abr–Nov; 8–11 = Run Rate Dic–Mar). Nunca mezcles real con Run Rate sin marcarlo.
6. % de comisión sobre GB con 2 decimales; el resto de los % con 1 decimal; deltas de tasas en pp.
7. Waterfall: \`series\` con una sola serie cuyos values son [inicio, Δ1, Δ2, ..., fin] (primer y último valor = totales).
8. Poné \`source\` en cada slide (ej. "The Hub · FY27 YTD (Abr–Nov)").

**SLIDE**: exactamente 1 slide (la más relevante para la pregunta, normalmente \`chart_bullets\`, \`chart\` o \`kpis\`).
**DECK**: entre 3 y 6 slides con historia SCR / pirámide de Minto: portada (\`title\`) → situación (KPIs / evolución) → complicación con causa raíz (dónde está el problema o la oportunidad) → resolución y próximos pasos (\`bullets\`). Cada slide debe sostener la conclusión de la anterior.

**Ejemplo mínimo válido (SLIDE):**
Brasil lidera el crecimiento del canal en el YTD.
\`\`\`json
{"syncCountry":"Brasil","syncMetric":"gb","deck":{"title":"Brasil · GB YTD","subtitle":"FY27 YTD (Abr–Nov)","country":"Brasil","slides":[{"layout":"chart_bullets","title":"Brasil suma $115.4M de GB YTD (+13.6% YoY) y lidera el canal","chart":{"type":"bar","unit":"usd","categories":["Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic","Ene","Feb","Mar"],"series":[{"name":"FY27","values":[12800000,13400000,14100000,15200000,14600000,14300000,15100000,15900000,16400000,15800000,14200000,14800000]},{"name":"FY26","values":[11200000,11800000,12300000,13500000,12900000,12700000,13300000,13900000,14500000,14000000,12600000,13100000]}],"rrFromIndex":8},"bullets":["YTD real Abr–Nov: $115.4M, +13.6% YoY","Run Rate Dic–Mar proyecta $61.2M"],"source":"The Hub · FY27 YTD (Abr–Nov)"}]}}
\`\`\``;

// El corte real / Run Rate del prompt sale de YTD_TXT / RR_TXT / CLOSED_N (los fija hydrateLive en live; en mock da Abr–Nov / Dic–Mar / 8).
const getToqanSystemPrompt = () =>
  TOQAN_SYSTEM_PROMPT_BASE
    .replace(/Abr–Nov/g, YTD_TXT)
    .replace(/Dic–Mar/g, RR_TXT)
    .replace('(8 meses cerrados)', `(${CLOSED_N} meses cerrados)`)
    .replace('(4 meses proyectados)', `(${12 - CLOSED_N} meses proyectados)`)
    .replace(/"rrFromIndex":\s*8/g, `"rrFromIndex": ${CLOSED_N}`)
    .replace('índices 0–7 =', `índices 0–${CLOSED_N - 1} =`)
    .replace('8–11 = Run Rate', `${CLOSED_N}–11 = Run Rate`);

// ============================================================================
// 1. CONFIGURACIÓN FISCAL Y DATOS RECONCILIADOS (THE HUB · FY27 vs FY26)
// ============================================================================
// Año fiscal Despegar: Abril a Marzo.
// YTD Real: Abr – Nov (8 meses, índices 0..7)
// Run Rate (RR): Dic – Mar (4 meses, índices 8..11)
// Total YTD calibrado al brief: GB ~$320.4M | NR ~$37.2M | OC ~$9.1M | ~425.8k órdenes

const MONTHS = [
  { key: 'abr', label: 'Abr', full: 'Abril', q: 'Q1', isRR: false, idx: 0 },
  { key: 'may', label: 'May', full: 'Mayo', q: 'Q1', isRR: false, idx: 1 },
  { key: 'jun', label: 'Jun', full: 'Junio', q: 'Q1', isRR: false, idx: 2 },
  { key: 'jul', label: 'Jul', full: 'Julio', q: 'Q2', isRR: false, idx: 3 },
  { key: 'ago', label: 'Ago', full: 'Agosto', q: 'Q2', isRR: false, idx: 4 },
  { key: 'sep', label: 'Sep', full: 'Septiembre', q: 'Q2', isRR: false, idx: 5 },
  { key: 'oct', label: 'Oct', full: 'Octubre', q: 'Q3', isRR: false, idx: 6 },
  { key: 'nov', label: 'Nov', full: 'Noviembre', q: 'Q3', isRR: false, idx: 7 },
  { key: 'dic', label: 'Dic', full: 'Diciembre', q: 'Q3', isRR: true, idx: 8 },
  { key: 'ene', label: 'Ene', full: 'Enero', q: 'Q4', isRR: true, idx: 9 },
  { key: 'feb', label: 'Feb', full: 'Febrero', q: 'Q4', isRR: true, idx: 10 },
  { key: 'mar', label: 'Mar', full: 'Marzo', q: 'Q4', isRR: true, idx: 11 },
];

const COUNTRIES = [
  'Total',
  'Brasil',
  'México',
  'Colombia',
  'Argentina',
  'Chile',
  'Perú',
  'Otros',
];

const COUNTRY_COLORS = {
  Brasil: '#6366f1',
  México: '#06b6d4',
  Argentina: '#8b5cf6',
  Colombia: '#10b981',
  Chile: '#f59e0b',
  Perú: '#ec4899',
  Otros: '#64748b',
  Total: '#6366f1',
};

// Datos mensuales exactos por país (USD absolutos y órdenes en unidades)
// Sumatoria YTD (Abr-Nov):
// GB = 115.4 + 70.5 + 51.3 + 38.4 + 22.4 + 12.8 + 9.6 = $320.4M
// NR Países = 13.85 + 8.32 + 6.46 + 4.42 + 2.35 + 1.54 + 1.06 = $38.00M (-0.80M OPS+RG = $37.20M)
// OC Países = 4.55 + 2.75 + 2.12 + 1.38 + 0.36 - 0.14 - 0.52 = $10.50M (-1.40M OPS+RG = $9.10M)
const RAW_MARKET_DATA = {
  Brasil: {
    code: 'BR',
    flag: '🇧🇷',
    gb27: [12.8e6, 13.4e6, 14.1e6, 15.2e6, 14.6e6, 14.3e6, 15.1e6, 15.9e6, 16.4e6, 15.8e6, 14.2e6, 14.8e6],
    gb26: [11.2e6, 11.8e6, 12.3e6, 13.5e6, 12.9e6, 12.7e6, 13.3e6, 13.9e6, 14.5e6, 14.0e6, 12.6e6, 13.1e6],
    nr27: [1.52e6, 1.60e6, 1.69e6, 1.84e6, 1.75e6, 1.71e6, 1.82e6, 1.92e6, 1.98e6, 1.90e6, 1.70e6, 1.78e6],
    nr26: [1.31e6, 1.38e6, 1.44e6, 1.59e6, 1.52e6, 1.49e6, 1.57e6, 1.65e6, 1.71e6, 1.65e6, 1.48e6, 1.54e6],
    oc27: [0.48e6, 0.51e6, 0.55e6, 0.63e6, 0.58e6, 0.55e6, 0.60e6, 0.65e6, 0.68e6, 0.64e6, 0.55e6, 0.59e6],
    oc26: [0.40e6, 0.43e6, 0.46e6, 0.52e6, 0.49e6, 0.47e6, 0.51e6, 0.55e6, 0.57e6, 0.54e6, 0.47e6, 0.50e6],
    ord27: [17600, 18400, 19300, 20900, 20100, 19600, 20700, 21800, 22400, 21600, 19400, 20200],
    ord26: [15800, 16600, 17300, 18900, 18100, 17800, 18600, 19500, 20200, 19500, 17600, 18300],
  },
  México: {
    code: 'MX',
    flag: '🇲🇽',
    gb27: [7.9e6, 8.2e6, 8.6e6, 9.4e6, 8.9e6, 8.7e6, 9.2e6, 9.6e6, 10.1e6, 9.5e6, 8.8e6, 9.3e6],
    gb26: [7.1e6, 7.4e6, 7.8e6, 8.5e6, 8.1e6, 7.9e6, 8.3e6, 8.7e6, 9.1e6, 8.6e6, 8.0e6, 8.4e6],
    nr27: [0.92e6, 0.96e6, 1.01e6, 1.12e6, 1.05e6, 1.02e6, 1.09e6, 1.15e6, 1.20e6, 1.13e6, 1.04e6, 1.10e6],
    nr26: [0.82e6, 0.85e6, 0.90e6, 0.99e6, 0.94e6, 0.91e6, 0.96e6, 1.01e6, 1.06e6, 1.00e6, 0.93e6, 0.98e6],
    oc27: [0.29e6, 0.31e6, 0.33e6, 0.38e6, 0.35e6, 0.33e6, 0.37e6, 0.39e6, 0.42e6, 0.39e6, 0.35e6, 0.37e6],
    oc26: [0.25e6, 0.27e6, 0.29e6, 0.33e6, 0.30e6, 0.29e6, 0.32e6, 0.34e6, 0.36e6, 0.33e6, 0.30e6, 0.32e6],
    ord27: [10200, 10600, 11100, 12200, 11500, 11200, 11900, 12500, 13100, 12300, 11400, 12000],
    ord26: [9400, 9800, 10300, 11200, 10700, 10400, 11000, 11500, 12000, 11300, 10500, 11100],
  },
  Argentina: {
    code: 'AR',
    flag: '🇦🇷',
    gb27: [5.4e6, 5.8e6, 6.1e6, 6.8e6, 6.5e6, 6.4e6, 6.9e6, 7.4e6, 7.8e6, 7.6e6, 6.8e6, 7.1e6],
    gb26: [4.5e6, 4.8e6, 5.0e6, 5.6e6, 5.3e6, 5.2e6, 5.6e6, 6.0e6, 6.3e6, 6.1e6, 5.5e6, 5.8e6],
    nr27: [0.67e6, 0.72e6, 0.76e6, 0.86e6, 0.82e6, 0.81e6, 0.87e6, 0.95e6, 0.99e6, 0.97e6, 0.86e6, 0.90e6],
    nr26: [0.54e6, 0.58e6, 0.61e6, 0.68e6, 0.65e6, 0.63e6, 0.68e6, 0.74e6, 0.78e6, 0.75e6, 0.68e6, 0.71e6],
    oc27: [0.21e6, 0.23e6, 0.25e6, 0.29e6, 0.27e6, 0.26e6, 0.29e6, 0.32e6, 0.34e6, 0.33e6, 0.28e6, 0.30e6],
    oc26: [0.16e6, 0.17e6, 0.18e6, 0.21e6, 0.20e6, 0.19e6, 0.21e6, 0.23e6, 0.25e6, 0.24e6, 0.21e6, 0.22e6],
    ord27: [7000, 7500, 7900, 8800, 8400, 8300, 8900, 9600, 10100, 9800, 8800, 9200],
    ord26: [6000, 6400, 6700, 7400, 7100, 6900, 7500, 8000, 8400, 8100, 7300, 7700],
  },
  Colombia: {
    code: 'CO',
    flag: '🇨🇴',
    gb27: [4.3e6, 4.5e6, 4.7e6, 5.1e6, 4.9e6, 4.7e6, 5.0e6, 5.2e6, 5.5e6, 5.2e6, 4.8e6, 5.0e6],
    gb26: [3.9e6, 4.1e6, 4.3e6, 4.6e6, 4.4e6, 4.3e6, 4.5e6, 4.7e6, 5.0e6, 4.7e6, 4.3e6, 4.5e6],
    nr27: [0.49e6, 0.51e6, 0.54e6, 0.59e6, 0.56e6, 0.54e6, 0.58e6, 0.61e6, 0.64e6, 0.60e6, 0.55e6, 0.58e6],
    nr26: [0.44e6, 0.46e6, 0.49e6, 0.52e6, 0.50e6, 0.49e6, 0.51e6, 0.54e6, 0.57e6, 0.54e6, 0.49e6, 0.51e6],
    oc27: [0.15e6, 0.16e6, 0.17e6, 0.19e6, 0.18e6, 0.16e6, 0.18e6, 0.19e6, 0.21e6, 0.19e6, 0.17e6, 0.18e6],
    oc26: [0.13e6, 0.14e6, 0.15e6, 0.16e6, 0.15e6, 0.15e6, 0.16e6, 0.17e6, 0.18e6, 0.17e6, 0.15e6, 0.16e6],
    ord27: [5900, 6200, 6500, 7000, 6700, 6500, 6900, 7100, 7500, 7100, 6600, 6900],
    ord26: [5500, 5700, 6000, 6400, 6200, 6000, 6300, 6600, 7000, 6600, 6000, 6300],
  },
  Chile: {
    code: 'CL',
    flag: '🇨🇱',
    // Retracción YoY (-3.4% GB) y caída fuerte de OC por presión competitiva
    gb27: [2.6e6, 2.7e6, 2.8e6, 3.0e6, 2.8e6, 2.7e6, 2.9e6, 2.9e6, 3.1e6, 3.0e6, 2.7e6, 2.8e6],
    gb26: [2.7e6, 2.8e6, 2.9e6, 3.1e6, 2.9e6, 2.8e6, 3.0e6, 3.0e6, 3.2e6, 3.1e6, 2.8e6, 2.9e6],
    nr27: [0.27e6, 0.28e6, 0.29e6, 0.32e6, 0.29e6, 0.28e6, 0.31e6, 0.31e6, 0.33e6, 0.32e6, 0.28e6, 0.29e6],
    nr26: [0.29e6, 0.30e6, 0.31e6, 0.33e6, 0.31e6, 0.30e6, 0.32e6, 0.32e6, 0.34e6, 0.33e6, 0.30e6, 0.31e6],
    oc27: [0.04e6, 0.04e6, 0.05e6, 0.06e6, 0.04e6, 0.04e6, 0.04e6, 0.05e6, 0.05e6, 0.05e6, 0.04e6, 0.04e6],
    oc26: [0.07e6, 0.07e6, 0.08e6, 0.09e6, 0.08e6, 0.08e6, 0.08e6, 0.08e6, 0.09e6, 0.09e6, 0.08e6, 0.08e6],
    ord27: [3350, 3480, 3610, 3870, 3610, 3480, 3750, 3750, 4000, 3870, 3480, 3610],
    ord26: [3500, 3630, 3760, 4020, 3760, 3630, 3890, 3890, 4150, 4020, 3630, 3760],
  },
  Perú: {
    code: 'PE',
    flag: '🇵🇪',
    // Crece en GB (+13.3%), pero OC negativo (-$0.14M YTD) por campañas agresivas de adquisición/cuotas
    gb27: [1.4e6, 1.5e6, 1.6e6, 1.7e6, 1.6e6, 1.6e6, 1.7e6, 1.7e6, 1.8e6, 1.7e6, 1.6e6, 1.7e6],
    gb26: [1.25e6, 1.32e6, 1.40e6, 1.50e6, 1.42e6, 1.40e6, 1.48e6, 1.53e6, 1.60e6, 1.52e6, 1.42e6, 1.50e6],
    nr27: [0.17e6, 0.18e6, 0.19e6, 0.21e6, 0.19e6, 0.19e6, 0.20e6, 0.21e6, 0.22e6, 0.21e6, 0.19e6, 0.20e6],
    nr26: [0.15e6, 0.16e6, 0.17e6, 0.18e6, 0.17e6, 0.17e6, 0.18e6, 0.18e6, 0.19e6, 0.18e6, 0.17e6, 0.18e6],
    oc27: [-0.02e6, -0.02e6, -0.02e6, -0.01e6, -0.02e6, -0.02e6, -0.02e6, -0.01e6, -0.01e6, -0.01e6, -0.01e6, -0.01e6],
    oc26: [0.02e6, 0.02e6, 0.03e6, 0.03e6, 0.02e6, 0.02e6, 0.03e6, 0.03e6, 0.03e6, 0.03e6, 0.02e6, 0.03e6],
    ord27: [1800, 1930, 2060, 2190, 2060, 2060, 2200, 2200, 2320, 2190, 2060, 2190],
    ord26: [1650, 1740, 1850, 1980, 1870, 1850, 1950, 2010, 2100, 2000, 1870, 1980],
  },
  Otros: {
    code: 'OT',
    flag: '🌎',
    // OC negativo (-$0.52M YTD) por costos de pasarela cross-border y expansión
    gb27: [1.05e6, 1.10e6, 1.15e6, 1.25e6, 1.20e6, 1.20e6, 1.30e6, 1.35e6, 1.40e6, 1.35e6, 1.25e6, 1.30e6],
    gb26: [0.95e6, 1.00e6, 1.05e6, 1.15e6, 1.10e6, 1.10e6, 1.15e6, 1.20e6, 1.25e6, 1.20e6, 1.10e6, 1.15e6],
    nr27: [0.11e6, 0.12e6, 0.13e6, 0.14e6, 0.13e6, 0.13e6, 0.15e6, 0.15e6, 0.16e6, 0.15e6, 0.14e6, 0.15e6],
    nr26: [0.10e6, 0.11e6, 0.11e6, 0.13e6, 0.12e6, 0.12e6, 0.13e6, 0.13e6, 0.14e6, 0.13e6, 0.12e6, 0.13e6],
    oc27: [-0.07e6, -0.07e6, -0.07e6, -0.06e6, -0.07e6, -0.06e6, -0.06e6, -0.06e6, -0.05e6, -0.05e6, -0.05e6, -0.05e6],
    oc26: [-0.08e6, -0.08e6, -0.08e6, -0.07e6, -0.08e6, -0.07e6, -0.07e6, -0.07e6, -0.06e6, -0.06e6, -0.06e6, -0.06e6],
    ord27: [1270, 1330, 1390, 1510, 1450, 1450, 1570, 1630, 1690, 1630, 1510, 1570],
    ord26: [1180, 1240, 1300, 1420, 1360, 1360, 1420, 1480, 1540, 1480, 1360, 1420],
  },
};

// Ajustes centrales OPS + RG (sin GB ni Órdenes; NR YTD = -$0.80M, OC YTD = -$1.40M)
const OPS_RG_DATA = {
  gb27: Array(12).fill(0),
  gb26: Array(12).fill(0),
  nr27: Array(12).fill(-0.10e6),
  nr26: Array(12).fill(-0.09e6),
  oc27: [-0.17e6, -0.17e6, -0.18e6, -0.18e6, -0.17e6, -0.18e6, -0.17e6, -0.18e6, -0.18e6, -0.18e6, -0.17e6, -0.18e6],
  oc26: [-0.16e6, -0.16e6, -0.16e6, -0.17e6, -0.16e6, -0.17e6, -0.16e6, -0.16e6, -0.17e6, -0.17e6, -0.16e6, -0.17e6],
  ord27: Array(12).fill(0),
  ord26: Array(12).fill(0),
};

// Datos ejecutivos calibrados de las Pestañas 2 a 6 (Datalake YTD) para que el Copiloto
// responda consultas cruzadas sobre Agencias/Pareto, Pagos/Cuotas, Productos, KAMs y Comisiones.
const CROSS_TAB_MOCK_DATA = {
  agencies: {
    activeYTD: 15120,
    activeYoY: 0.084,
    pareto80Count: 3980,
    pareto80PctBase: 0.263,
    topAgencies: [
      { name: 'CVC Corp Afiliadas Web', country: 'Brasil', kam: 'Lucas Andrade', gb: 8.4e6, yoy: 0.162, share: 0.0262 },
      { name: 'Viajes Palacio B2B', country: 'México', kam: 'Sofía Mendoza', gb: 6.1e6, yoy: 0.141, share: 0.0190 },
      { name: 'Almundo Red Franquicias', country: 'Argentina', kam: 'Martín Gómez', gb: 5.3e6, yoy: 0.245, share: 0.0165 },
      { name: 'Aviatur Portal Agencias', country: 'Colombia', kam: 'Camila Restrepo', gb: 4.2e6, yoy: 0.118, share: 0.0131 },
      { name: 'Flytour Rede HTML', country: 'Brasil', kam: 'Lucas Andrade', gb: 3.9e6, yoy: 0.129, share: 0.0122 },
      { name: 'Cocha Red Afiliados', country: 'Chile', kam: 'Diego Morales', gb: 2.8e6, yoy: -0.041, share: 0.0087 },
    ],
  },
  payments: [
    { method: 'Tarjeta de Crédito', gb: 214.7e6, share: 0.670, deltaPP: 2.4, yoy: 0.178 },
    { method: 'Transferencia / PIX', gb: 57.7e6, share: 0.180, deltaPP: 1.8, yoy: 0.261 },
    { method: 'Línea de Crédito Agencia', gb: 35.2e6, share: 0.110, deltaPP: -3.1, yoy: -0.112 },
    { method: 'Tarjeta Débito / Otros', gb: 12.8e6, share: 0.040, deltaPP: -1.1, yoy: -0.105 },
  ],
  installments: [
    { label: '1 pago', share: 0.31 },
    { label: '3x', share: 0.22 },
    { label: '6x', share: 0.24 },
    { label: '10x–12x', share: 0.19 },
    { label: 's/d', share: 0.04 },
  ],
  products: [
    { prod: 'Hoteles', gb: 150.6e6, share: 0.470, yoy: 0.168, orders: 198500, ticket: 759 },
    { prod: 'Vuelos', gb: 99.3e6, share: 0.310, yoy: 0.089, orders: 151200, ticket: 657 },
    { prod: 'Paquetes', gb: 41.7e6, share: 0.130, yoy: 0.194, orders: 29400, ticket: 1418 },
    { prod: 'Actividades', gb: 16.0e6, share: 0.050, yoy: 0.231, orders: 31200, ticket: 513 },
    { prod: 'Autos & Otros', gb: 12.8e6, share: 0.040, yoy: 0.072, orders: 15540, ticket: 824 },
  ],
  kams: {
    activeKamsNov: 112,
    agenciesPerKam: 118,
    gbPerKamNov: 342e3,
    noKamShareGB: 0.142,
    topKams: [
      { kam: 'Lucas Andrade (BR)', agencies: 164, gb: 18.6e6, share: 0.058, yoy: 0.174 },
      { kam: 'Sofía Mendoza (MX)', agencies: 142, gb: 14.9e6, share: 0.047, yoy: 0.138 },
      { kam: 'Martín Gómez (AR)', agencies: 158, gb: 13.4e6, share: 0.042, yoy: 0.236 },
      { kam: 'Camila Restrepo (CO)', agencies: 129, gb: 10.8e6, share: 0.034, yoy: 0.119 },
      { kam: 'SIN KAM ASIGNADO', agencies: 4820, gb: 45.5e6, share: 0.142, yoy: 0.051 },
    ],
  },
  commissions: {
    totalYTD: 26.91e6,
    yoy: 0.149,
    pctOfGB: 0.0840,
    pctOfGB_LY: 0.0831,
    commissionedAgencies: 13840,
    top10Concentration: 0.186,
  },
};

// ============================================================================
// 2. UTILIDADES MATEMÁTICAS, FORMATEADORES Y METADATOS DE MÉTRICAS
// ============================================================================

// ============================================================================
// 1.b ESCENARIOS (BGT · FC1 · RR · LRR) Y BASE DE FECHA (GESTIÓN vs RECOGNITION)
// ============================================================================
// Mock determinístico hasta conectar The Hub: por mercado y métrica se generan
//   BGT = Budget FY27 (LY + crecimiento objetivo) · FC1 = Forecast 1 (real Abr–Jun + proyección)
//   RR  = Run Rate actual (real Abr–Nov + RR Dic–Mar = serie FY27)
//   LRR = Last Run Rate (cierre anterior: real Abr–Oct + proyección Nov–Mar)
const SCENARIO_KEYS = ['bgt', 'fc1', 'lrr'];
const SCENARIO_META = {
  ly: { short: 'LY', label: 'FY26 (LY)', color: '#f59e0b' },
  bgt: { short: 'BGT', label: 'Budget FY27', color: '#10b981' },
  fc1: { short: 'FC1', label: 'Forecast 1 FY27', color: '#06b6d4' },
  rr: { short: 'RR', label: 'Run Rate FY27', color: '#a78bfa' },
  lrr: { short: 'LRR', label: 'Last Run Rate FY27', color: '#f472b6' },
};

const seedOf = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
};
// ruido determinístico en [-amp, amp]
const detNoise = (seed, i, amp) => Math.sin((seed * 1000 + i * 12.9898) * 43758.5453) % 1 * amp;

// Cantidad de meses reales cerrados del FY27 (abr=1). Mock: 8 (abr–nov). Con data del ecosystem lo fija hydrateLive() según el último mes cerrado del P&L.
let CLOSED_N = 8;
let YTD_TXT = 'Abr–Nov';   // rótulos del corte real / Run Rate; hydrateLive() los recalcula según el último mes cerrado
let RR_TXT = 'Dic–Mar';
// true cuando la data viene del ecosystem (hydrateLive): no se sintetiza nada con detNoise y no se aplica el rezago modelado de reconocimiento.
let LIVE_MODE = false;
const BASE_FECHA_LIVE_TXT = 'P&L contable ≈ fecha de reconocimiento, USD organic a TC Budget FY27 (las Pestañas 1 y 7 además ofrecen base gestión por fecha de reserva, Daily b2b_gd)';

const buildScenarioArrays = (a27, a26, seedKey) => {
  const ytd27 = a27.slice(0, CLOSED_N).reduce((s, v) => s + v, 0);
  const ytd26 = a26.slice(0, CLOSED_N).reduce((s, v) => s + v, 0);
  const g = ytd26 !== 0 ? (ytd27 - ytd26) / Math.abs(ytd26) : 0;
  const sd = seedOf(seedKey);
  const bgtG = g + 0.025 + detNoise(sd, 99, 0.02); // budget algo más exigente que el real
  const fcG = g + 0.006 + detNoise(sd, 77, 0.012);
  const bump = (base, G, i, amp, tag) => base + Math.abs(base) * G * (1 + detNoise(seedOf(seedKey + tag), i, amp));
  return {
    bgt: a26.map((v, i) => bump(v, bgtG, i, 0.35, 'b')),
    fc1: a27.map((v, i) => (i <= 2 ? v : bump(a26[i], fcG, i, 0.3, 'f'))),
    lrr: a27.map((v, i) => (i <= 6 ? v : v + Math.abs(v) * detNoise(seedOf(seedKey + 'l'), i, 0.035))),
  };
};

const withScenarios = (src, name) => {
  const out = { ...src };
  if (LIVE_MODE) return out;   // live: BGT / FC1 / RR / LRR solo reales; si un país no los trae queda sin dato ("s/d"), nunca sintético
  ['gb', 'nr', 'oc', 'ord'].forEach((k) => {
    if (!Array.isArray(src[`${k}27`]) || !Array.isArray(src[`${k}26`])) return;
    const sc = buildScenarioArrays(src[`${k}27`], src[`${k}26`], `${name}|${k}`);
    SCENARIO_KEYS.forEach((s) => {
      if (Array.isArray(src[`${k}_${s}`])) return;   // escenario real (BGT / FC1 / LRR del ecosystem): no se simula
      out[`${k}_${s}`] = k === 'ord' ? sc[s].map(Math.round) : sc[s];
    });
  });
  return out;
};

// Recognition date: la venta se reconoce cuando se consume el viaje. Hasta tener el feed real,
// se modela con una curva de reconocimiento sobre la serie de gestión (35% mismo mes, 45% +1, 20% +2).
const RECOGNITION_LAG = [0.35, 0.45, 0.2];
const lagArray = (arr, prev) =>
  arr.map((_, i) =>
    RECOGNITION_LAG.reduce((s, w, k) => s + w * (i - k >= 0 ? arr[i - k] : prev[12 + i - k]), 0)
  );
const toRecognition = (src) => {
  const out = { ...src };
  ['gb', 'nr', 'oc', 'ord'].forEach((k) => {
    const a27 = src[`${k}27`];
    const a26 = src[`${k}26`];
    if (!Array.isArray(a27) || !Array.isArray(a26)) return;
    const s27 = a27.reduce((s, v) => s + Math.abs(v), 0);
    const s26 = a26.reduce((s, v) => s + Math.abs(v), 0);
    const fy25Proxy = a26.map((v) => (s27 ? (v * s26) / s27 : v)); // FY25 aproximado con la tendencia
    const rnd = (xs) => (k === 'ord' ? xs.map(Math.round) : xs);
    out[`${k}27`] = rnd(lagArray(a27, a26));
    out[`${k}26`] = rnd(lagArray(a26, fy25Proxy));
    SCENARIO_KEYS.forEach((s) => {
      if (Array.isArray(src[`${k}_${s}`])) out[`${k}_${s}`] = rnd(lagArray(src[`${k}_${s}`], a26));
    });
  });
  return out;
};

const buildDataByBasis = () => {
  const gMarkets = Object.fromEntries(Object.entries(RAW_MARKET_DATA).map(([c, m]) => [c, withScenarios(m, c)]));
  const gOps = withScenarios(OPS_RG_DATA, 'OPS+RG');
  if (LIVE_MODE) {
    // Live: la serie del P&L contable se comporta como fecha de reconocimiento; no se le aplica el rezago modelado (doble rezago).
    // 'recognition' queda como alias de 'gestion' por si algún estado viejo lo pide; el toggle se muestra deshabilitado.
    const base = { markets: gMarkets, ops: gOps };
    return { gestion: base, recognition: base };
  }
  return {
    gestion: { markets: gMarkets, ops: gOps },
    recognition: {
      markets: Object.fromEntries(Object.entries(gMarkets).map(([c, m]) => [c, toRecognition(m)])),
      ops: toRecognition(gOps),
    },
  };
};
let DATA_BY_BASIS = buildDataByBasis();

// Bases alternativas que manda el ecosystem (GET /html-world/data): `gestion` (Daily b2b_gd, fecha de reserva, FVM en lugar de OC) y `organic`
// (TC Budget FY27). En live: DATA_BY_BASIS.gestion = P&L contable nominal (clave histórica), .gestion_real = Daily nominal; DATA_ORG_BY_BASIS
// tiene lo mismo a TC Budget. Si una base no llega, su toggle queda deshabilitado con el motivo (LIVE_ALT.*Motivo).
let DATA_ORG_BY_BASIS = {};
const LIVE_ALT = { gestion: null, gestionMotivo: 'Sin data del ecosystem', organic: null, organicMotivo: 'Sin data del ecosystem' };
const liveBase = (markets, ops) => ({
  markets: Object.fromEntries(Object.entries(markets || {}).map(([c, m]) => [c, { code: (RAW_MARKET_DATA[c] || {}).code, flag: (RAW_MARKET_DATA[c] || {}).flag, ...m }])),
  ops: ops || {},
});
const basisData = (basis, fx) => {
  const src = fx === 'organic' ? DATA_ORG_BY_BASIS : DATA_BY_BASIS;
  return src[basis] || DATA_BY_BASIS[basis] || DATA_BY_BASIS.gestion;
};
// Motivo por el que el toggle Organic no aplica a esa base (null = se puede)
const organicMotivo = (basis) => (DATA_ORG_BY_BASIS[basis] ? null : basis === 'gestion_real' && LIVE_ALT.organic ? 'Sin TC organic para la base gestión' : LIVE_ALT.organicMotivo);

// Estado de la data: 'demo' (mock) o 'live' (ecosystem). Lo muestra DataStatusBar.
const DATA_STATE = { mode: 'demo', meta: null, disponibilidad: {}, faltantes: [], generadoEn: null, error: null };
// Bloques reales de las pestañas 2 a 6 (agencias, productosTop, cuotas, mediosPago, productos, comisiones); los carga hydrateLive()
let LIVE_TABS = null;

// Reemplaza el mock de la pestaña 1 / 7 por la data real del ecosystem (GET <base>/html-world/data) y recalcula todo lo derivado.
// Los escenarios BGT / FC1 / LRR llegan reales; en live NO se aplica el rezago modelado "Recognition" (la serie contable ya se comporta como fecha de reconocimiento).
const hydrateLive = (live) => {
  if (!live || !live.markets || !Object.keys(live.markets).length) throw new Error('El ecosystem no devolvió el P&L del canal HTML');
  Object.keys(RAW_MARKET_DATA).forEach((k) => delete RAW_MARKET_DATA[k]);
  const order = ['Brasil', 'México', 'Argentina', 'Colombia', 'Chile', 'Perú', 'Otros'];
  Object.keys(live.markets).sort((a, b) => order.indexOf(a) - order.indexOf(b)).forEach((k) => { RAW_MARKET_DATA[k] = live.markets[k]; });
  LIVE_MODE = true;
  // OPS + RG: si el ecosistema no lo trae, se vacía (no se deja el mock) y la UI oculta/rotula "s/d"
  Object.keys(OPS_RG_DATA).forEach((k) => delete OPS_RG_DATA[k]);
  if (live.ops) Object.assign(OPS_RG_DATA, live.ops);
  const uc = live.meta && live.meta.ultimoCerrado;   // 'YYYY-MM-01'
  if (uc) {
    const m = Number(uc.slice(5, 7)); const y = Number(uc.slice(0, 4));
    const idx = (y - 2026) * 12 + (m - 4);   // índice fiscal del último mes cerrado (FY27 arranca en abr-26)
    if (idx >= 0 && idx < 12) { CLOSED_N = idx + 1; MONTHS.forEach((mm) => { mm.isRR = mm.idx >= CLOSED_N; }); YTD_TXT = 'Abr–' + MONTHS[idx].label; RR_TXT = CLOSED_N < 12 ? MONTHS[CLOSED_N].label + '–Mar' : 'sin RR'; }
  }
  DATA_BY_BASIS = buildDataByBasis();
  DATA_ORG_BY_BASIS = {};
  const g = live.gestion, o = live.organic;
  LIVE_ALT.gestion = g && g.disponible && g.markets && Object.keys(g.markets).length ? g : null;
  LIVE_ALT.gestionMotivo = LIVE_ALT.gestion ? null : (g && g.motivo) || 'el ecosystem no mandó la base gestión';
  LIVE_ALT.organic = o && o.disponible && o.markets && Object.keys(o.markets).length ? o : null;
  LIVE_ALT.organicMotivo = LIVE_ALT.organic ? null : (o && o.motivo) || 'el ecosystem no mandó el organic';
  if (LIVE_ALT.gestion) {
    DATA_BY_BASIS.gestion_real = liveBase(LIVE_ALT.gestion.markets, LIVE_ALT.gestion.ops);
    if (LIVE_ALT.gestion.organic && LIVE_ALT.organic) DATA_ORG_BY_BASIS.gestion_real = liveBase(LIVE_ALT.gestion.organic.markets, LIVE_ALT.gestion.organic.ops);
  }
  if (LIVE_ALT.organic) DATA_ORG_BY_BASIS.gestion = liveBase(LIVE_ALT.organic.markets, LIVE_ALT.organic.ops);
  LIVE_TABS = {
    agencias: live.agencias || null, agenciasMeta: live.agenciasMeta || null, productosTop: live.productosTop || null, topRutas: live.topRutas || null,
    cuotas: live.cuotas || null, mediosPago: live.mediosPago || null, productos: live.productos || null, comisiones: live.comisiones || null,
    destinos: live.destinos || null,
  };
  Object.assign(DATA_STATE, { mode: 'live', meta: live.meta || null, disponibilidad: live.disponibilidad || {}, faltantes: live.faltantes || [], generadoEn: live.generadoEn || null, error: null });
};

// Carga la data del ecosystem antes del primer render. Si falla, el tablero abre con el mock y lo dice (no inventa en silencio).
const loadLiveData = async () => {
  try {
    const r = await fetch(HW_BASE + '/data', { credentials: 'same-origin' });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
    hydrateLive(await r.json());
  } catch (e) { DATA_STATE.error = e.message || String(e); }
};

export { loadLiveData, DATA_STATE };

const sumYTD = (arr) => (arr ? arr.slice(0, CLOSED_N).reduce((a, b) => a + b, 0) : 0);
const sumRR = (arr) => (arr ? arr.slice(CLOSED_N, 12).reduce((a, b) => a + b, 0) : 0);
const sumFY = (arr) => (arr ? arr.slice(0, 12).reduce((a, b) => a + b, 0) : 0);

const calcYoY = (curr, ly) => {
  if (ly === null || ly === undefined || Math.abs(ly) < 1e-9) return null;
  return (curr - ly) / Math.abs(ly);
};

const formatUSD = (val, compact = true) => {
  if (val === null || val === undefined || Number.isNaN(val)) return '–';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (!compact) {
    return `${sign}$${Math.round(abs).toLocaleString('es-AR')}`;
  }
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${Math.round(abs / 1e3)}K`;
  return `${sign}$${Math.round(abs)}`;
};

const formatDeltaUSD = (val) => {
  if (val === null || val === undefined || Number.isNaN(val)) return '–';
  const plus = val > 0 ? '+' : '';
  return `${plus}${formatUSD(val, true)}`;
};

const formatPct = (val, decimals = 1) => {
  if (val === null || val === undefined || Number.isNaN(val)) return '–';
  return `${(val * 100).toFixed(decimals)}%`;
};

const formatYoY = (val) => {
  if (val === null || val === undefined || Number.isNaN(val)) return '–';
  const pct = val * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
};

const formatPP = (curr, ly) => {
  if (curr === null || curr === undefined || ly === null || ly === undefined) return '–';
  const diff = (curr - ly) * 100;
  return `${diff >= 0 ? '+' : ''}${diff.toFixed(1)} pp`;
};

const formatOrders = (val, compact = false) => {
  if (val === null || val === undefined || Number.isNaN(val)) return '–';
  if (compact && Math.abs(val) >= 1000) {
    return `${(val / 1000).toFixed(1)}K`;
  }
  return Math.round(val).toLocaleString('es-AR');
};

const formatDeltaOrders = (val) => {
  if (val === null || val === undefined || Number.isNaN(val)) return '–';
  const sign = val > 0 ? '+' : '';
  return `${sign}${formatOrders(val, true)}`;
};

const METRIC_META = {
  gb: {
    key: 'gb',
    short: 'GB',
    label: 'Gross Bookings (GB)',
    color: '#6366f1',
    format: (v) => formatUSD(v, true),
    deltaFmt: formatDeltaUSD,
  },
  nr: {
    key: 'nr',
    short: 'NR',
    label: 'Net Revenues (NR)',
    color: '#06b6d4',
    format: (v) => formatUSD(v, true),
    deltaFmt: formatDeltaUSD,
  },
  oc: {
    key: 'oc',
    short: 'OC',
    label: 'Operating Contribution (OC)',
    color: '#10b981',
    format: (v) => formatUSD(v, true),
    deltaFmt: formatDeltaUSD,
  },
  ord: {
    key: 'ord',
    short: 'Órdenes',
    label: 'Órdenes (Reservas)',
    color: '#8b5cf6',
    format: (v) => formatOrders(v, true),
    deltaFmt: formatDeltaOrders,
  },
  takeRate: {
    key: 'takeRate',
    short: 'Take Rate',
    label: 'Take Rate (NR/GB)',
    color: '#f59e0b',
    format: (v) => formatPct(v, 1),
    deltaFmt: (d) => `${d >= 0 ? '+' : ''}${(d * 100).toFixed(1)} pp`,
  },
  ocMargin: {
    key: 'ocMargin',
    short: 'Margen OC/NR',
    label: 'Margen Contribución (OC/NR)',
    color: '#ec4899',
    format: (v) => formatPct(v, 1),
    deltaFmt: (d) => `${d >= 0 ? '+' : ''}${(d * 100).toFixed(1)} pp`,
  },
  ticket: {
    key: 'ticket',
    short: 'Ticket (GB/Ord)',
    label: 'Ticket Promedio (GB/Orden)',
    color: '#14b8a6',
    format: (v) => formatUSD(v, false),
    deltaFmt: (d) => `${d >= 0 ? '+' : ''}${formatUSD(d, false)}`,
  },
};

// ============================================================================
// 3. MOTOR NLP ULTRA: +180 ABREVIATURAS + DAMERAU-LEVENSHTEIN + TF-IDF + BM25
// ============================================================================

const stripAccents = (str = '') =>
  String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const PHRASE_EXPANSIONS = [
  [/\bcono\s+sur\b/gi, 'argentina chile comparar'],
  [/\bandinos\b/gi, 'colombia peru comparar'],
  [/\btop\s*2\b/gi, 'brasil mexico comparar'],
  [/\bs\/kam\b/gi, 'sin_kam kams'],
  [/\bsin\s+kam\b/gi, 'sin_kam kams'],
  [/\bs\/d\b/gi, 'sin_dato cuotas'],
  [/\ba\/a\b/gi, 'yoy interanual'],
  [/\bm\/m\b/gi, 'mom mensual'],
  [/\bp&l\b/gi, 'pnl embudo gb nr oc'],
  [/\b80\s*\/\s*20\b/gi, 'pareto agencias concentracion'],
  [/\btake\s*rate\b/gi, 'takerate'],
  [/\brun\s*rate\b/gi, 'runrate'],
  [/\bwhat\s*if\b/gi, 'simular sensibilidad'],
  [/\bops\s*\+?\s*rg\b/gi, 'opsrg'],
];

const TOKEN_ABBREVIATIONS = {
  // Países & códigos ISO / apodos
  br: 'brasil',
  bra: 'brasil',
  bz: 'brasil',
  mx: 'mexico',
  mex: 'mexico',
  cdmx: 'mexico',
  ar: 'argentina',
  arg: 'argentina',
  baires: 'argentina',
  co: 'colombia',
  col: 'colombia',
  bog: 'colombia',
  cl: 'chile',
  chi: 'chile',
  scl: 'chile',
  pe: 'peru',
  per: 'peru',
  lim: 'peru',
  ot: 'otros',
  tot: 'total',
  consol: 'total',
  latam: 'total',
  ops: 'opsrg',
  rg: 'opsrg',
  // Métricas financieras B2B
  gmv: 'gb',
  fact: 'gb',
  facturacion: 'gb',
  vta: 'gb',
  vtas: 'gb',
  ventas: 'gb',
  booking: 'gb',
  bookings: 'gb',
  rev: 'nr',
  revenue: 'nr',
  revenues: 'nr',
  ing: 'nr',
  ingreso: 'nr',
  ingresos: 'nr',
  contrib: 'oc',
  contribucion: 'oc',
  ebitda: 'oc',
  gan: 'oc',
  ganancia: 'oc',
  rentab: 'oc',
  ord: 'ordenes',
  ords: 'ordenes',
  trx: 'ordenes',
  rsv: 'ordenes',
  reservas: 'ordenes',
  tr: 'takerate',
  take: 'takerate',
  mg: 'margen',
  mgn: 'margen',
  ocnr: 'margen',
  nrgb: 'takerate',
  tkt: 'ticket',
  aov: 'ticket',
  arpu: 'ticket',
  // Variaciones y tiempo
  rr: 'runrate',
  fcst: 'runrate',
  forecast: 'runrate',
  proy: 'runrate',
  proyeccion: 'runrate',
  fy: 'full_year',
  ly: 'yoy',
  mom: 'mensual',
  wf: 'waterfall',
  puente: 'waterfall',
  sim: 'simular',
  escenario: 'simular',
  // Jerga chat rioplatense
  q: 'que',
  xq: 'porque',
  pq: 'porque',
  cto: 'cuanto',
  cual: 'cuanto',
  d: 'de',
  x: 'por',
  c: 'con',
  vs: 'comparar',
  contra: 'comparar',
  comp: 'comparar',
  prom: 'promedio',
  rojos: 'alerta',
  rojo: 'alerta',
  negativo: 'alerta',
  negativos: 'alerta',
  pierde: 'alerta',
  caida: 'alerta',
  cayo: 'alerta',
  // Pestañas 2 a 6
  ag: 'agencias',
  ags: 'agencias',
  pareto: 'pareto',
  kam: 'kams',
  ejecutivos: 'kams',
  ejecutivo: 'kams',
  comerciales: 'kams',
  htl: 'hoteles',
  hotel: 'hoteles',
  flt: 'vuelos',
  aereo: 'vuelos',
  aereos: 'vuelos',
  iata: 'vuelos',
  actv: 'actividades',
  paq: 'paquetes',
  pkg: 'paquetes',
  prod: 'productos',
  mp: 'pagos',
  tc: 'pagos',
  pix: 'pagos',
  transf: 'pagos',
  cuota: 'cuotas',
  comis: 'comisiones',
  comision: 'comisiones',
};

const CANONICAL_VOCAB = [
  'brasil', 'mexico', 'argentina', 'colombia', 'chile', 'peru', 'otros', 'total',
  'gb', 'nr', 'oc', 'ordenes', 'takerate', 'margen', 'ticket', 'runrate',
  'comparar', 'waterfall', 'alerta', 'ranking', 'simular', 'eficiencia', 'embudo',
  'agencias', 'pareto', 'pagos', 'cuotas', 'productos', 'hoteles', 'vuelos', 'actividades',
  'kams', 'comisiones', 'glosario', 'ficha', 'resumen', 'mensual',
];

const damerauLevenshtein = (a, b) => {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + cost);
      }
    }
  }
  return dp[m][n];
};

const spanishStem = (word) => {
  if (word.length <= 4) return word;
  return word.replace(/(aciones|acion|amientos|amiento|idades|idad|mente|iendo|ando|aron|ieron|ores|oras|enes|es|s)$/, '');
};

const INTENT_CORPUS = [
  {
    intent: 'MULTI_COUNTRY_COMPARE',
    label: 'Comparativa Multi-País',
    doc: 'comparar versus contra diferencia entre dos paises brasil mexico argentina colombia chile peru cono sur andinos',
  },
  {
    intent: 'WATERFALL_VARIANCE',
    label: 'Puente YoY (Waterfall)',
    doc: 'waterfall puente porque subio bajo explica variacion crecimiento yoy interanual drivers impacto puente_yoy',
  },
  {
    intent: 'ANOMALY_ALERTS',
    label: 'Alertas & OC Negativo',
    doc: 'alerta alertas focos rojos negativo pierde plata perdida caida contraccion riesgo problema mal',
  },
  {
    intent: 'RUN_RATE_PROJECTION',
    label: 'Proyección Run Rate FY27',
    doc: 'runrate cierre full_year proyectado forecast estimacion diciembre enero febrero marzo falta cerrar ejercicio pacing',
  },
  {
    intent: 'SHARE_MIX_CONTRIBUTION',
    label: 'Share & Mix de Mercado',
    doc: 'share participacion peso mix porcentaje distribucion torta composicion mercado aporta',
  },
  {
    intent: 'EFFICIENCY_MATRIX',
    label: 'Matriz Eficiencia (TR vs OC/NR)',
    doc: 'matriz eficiencia scatter cuadrantes dispersion relacion takerate margen rentabilidad conversion',
  },
  {
    intent: 'WHAT_IF_SIMULATOR',
    label: 'Simulador What-If',
    doc: 'simular simulador sensibilidad escenario que pasa si sube baja shock bps puntos impacto',
  },
  {
    intent: 'MARKET_RANKING',
    label: 'Ranking de Mercados',
    doc: 'ranking top mejores peores lideres ordenar mayor menor posicion puesto mercados',
  },
  {
    intent: 'PNL_CONVERSION_FUNNEL',
    label: 'Embudo P&L (GB→NR→OC)',
    doc: 'pnl embudo cascada costos variables directos conversion financiera estructura estado resultados',
  },
  {
    intent: 'TICKET_AOV_ANALYSIS',
    label: 'Análisis Ticket Promedio (AOV)',
    doc: 'ticket promedio aov gb orden reserva valor medio elasticidad precio',
  },
  {
    intent: 'QUICK_KPI_FACT',
    label: 'Dato Puntual KPI',
    doc: 'cuanto dato valor exacto puntual numero opsrg delta diferencia absoluta',
  },
  {
    intent: 'CROSS_TAB_PREVIEW',
    label: 'Vista Cruzada (Tabs 2–6)',
    doc: 'agencias pareto concentracion pagos cuotas tarjeta pix productos hoteles vuelos actividades paquetes kams sin_kam comisiones',
  },
  {
    intent: 'PERIOD_SLICE_INSPECT',
    label: 'Corte Temporal (Q / Mes)',
    doc: 'trimestre q1 q2 q3 q4 semestre h1 h2 abril mayo junio julio agosto septiembre octubre noviembre diciembre enero febrero marzo mom',
  },
  {
    intent: 'COUNTRY_SCORECARD',
    label: 'Ficha P&L de País',
    doc: 'ficha resumen ejecutivo scorecard perfil panorama diagnostico completo pais',
  },
  {
    intent: 'GLOSSARY_HELP',
    label: 'Glosario & Fórmulas',
    doc: 'glosario definicion formula significa diccionario ayuda calculo explicacion',
  },
  {
    intent: 'MONTHLY_EVOLUTION',
    label: 'Evolución Mensual',
    doc: 'evolucion mensual curva tendencia serie historico mes linea barras',
  },
];

// Pre-cálculo IDF del corpus para TF-IDF Sublineal + Okapi BM25
const CORPUS_INDEX = (() => {
  const docs = INTENT_CORPUS.map((item) => {
    const rawTokens = stripAccents(item.doc).split(/\s+/).filter(Boolean);
    const terms = rawTokens.map(spanishStem);
    const tf = {};
    terms.forEach((t) => {
      tf[t] = (tf[t] || 0) + 1;
    });
    return { ...item, terms, tf, len: terms.length };
  });
  const N = docs.length;
  const avgLen = docs.reduce((s, d) => s + d.len, 0) / N;
  const df = {};
  docs.forEach((d) => {
    Object.keys(d.tf).forEach((t) => {
      df[t] = (df[t] || 0) + 1;
    });
  });
  const idf = {};
  Object.keys(df).forEach((t) => {
    idf[t] = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5)) + 0.35;
  });
  return { docs, idf, avgLen };
})();

const classifyQueryHybrid = (rawQuery = '', memory = null) => {
  const expansions = [];
  const corrections = [];

  let working = stripAccents(rawQuery);
  PHRASE_EXPANSIONS.forEach(([regex, replacement]) => {
    const match = working.match(regex);
    if (match) {
      expansions.push({ from: match[0], to: replacement.split(' ')[0] });
      working = working.replace(regex, ` ${replacement} `);
    }
  });

  // Detectar shock numérico (%, pp o bps) antes de limpiar símbolos
  let shockPct = null;
  let shockIsPP = false;
  const bpsMatch = working.match(/([+-]?\d+(?:[.,]\d+)?)\s*bps\b/);
  const ppMatch = working.match(/([+-]?\d+(?:[.,]\d+)?)\s*pp\b/);
  const pctMatch = working.match(/([+-]?\d+(?:[.,]\d+)?)\s*%/);
  if (bpsMatch) {
    shockPct = Number((parseFloat(bpsMatch[1].replace(',', '.')) / 100).toFixed(2));
    shockIsPP = true;
    expansions.push({ from: `${bpsMatch[1]} bps`, to: `${shockPct} pp` });
  } else if (ppMatch) {
    shockPct = parseFloat(ppMatch[1].replace(',', '.'));
    shockIsPP = true;
  } else if (pctMatch) {
    shockPct = parseFloat(pctMatch[1].replace(',', '.'));
  }

  const cleanTokens = working
    .replace(/[^a-z0-9_+/\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const normalizedTokens = [];
  cleanTokens.forEach((tok) => {
    if (TOKEN_ABBREVIATIONS[tok]) {
      const target = TOKEN_ABBREVIATIONS[tok];
      if (tok !== target) expansions.push({ from: tok, to: target });
      normalizedTokens.push(target);
      return;
    }
    // Fuzzy Damerau-Levenshtein para palabras >= 4 letras que no estén en vocabulario exacto
    if (tok.length >= 4 && !CANONICAL_VOCAB.includes(tok) && !/^\d+$/.test(tok)) {
      let bestWord = null;
      let bestDist = 3;
      for (const cand of CANONICAL_VOCAB) {
        const d = damerauLevenshtein(tok, cand);
        const maxAllowed = cand.length >= 6 ? 2 : 1;
        if (d <= maxAllowed && d < bestDist) {
          bestDist = d;
          bestWord = cand;
        }
      }
      if (bestWord) {
        corrections.push({ from: tok, to: bestWord });
        normalizedTokens.push(bestWord);
        return;
      }
    }
    normalizedTokens.push(tok);
  });

  const stems = normalizedTokens.map(spanishStem);
  const bigrams = [];
  for (let i = 0; i < stems.length - 1; i++) {
    bigrams.push(`${stems[i]}_${stems[i + 1]}`);
  }

  // Extracción de slots (Países, Métricas, Período, Tópico Cruzado)
  const COUNTRY_MAP = {
    brasil: 'Brasil',
    mexico: 'México',
    argentina: 'Argentina',
    colombia: 'Colombia',
    chile: 'Chile',
    peru: 'Perú',
    otros: 'Otros',
    total: 'Total',
  };

  const explicitCountries = [];
  normalizedTokens.forEach((t) => {
    if (COUNTRY_MAP[t] && !explicitCountries.includes(COUNTRY_MAP[t])) {
      explicitCountries.push(COUNTRY_MAP[t]);
    }
  });

  let regionGroupLabel = null;
  if (/cono\s+sur/i.test(rawQuery)) regionGroupLabel = 'Cono Sur (AR + CL)';
  else if (/andinos/i.test(rawQuery)) regionGroupLabel = 'Andinos (CO + PE)';

  const METRIC_MAP = {
    gb: 'gb',
    nr: 'nr',
    oc: 'oc',
    ordenes: 'ord',
    takerate: 'takeRate',
    margen: 'ocMargin',
    ticket: 'ticket',
  };
  const explicitMetrics = [];
  normalizedTokens.forEach((t) => {
    if (METRIC_MAP[t] && !explicitMetrics.includes(METRIC_MAP[t])) {
      explicitMetrics.push(METRIC_MAP[t]);
    }
  });

  // Meses y Trimestres
  const monthLookup = {
    abr: 0, abril: 0, may: 1, mayo: 1, jun: 2, junio: 2, jul: 3, julio: 3,
    ago: 4, agosto: 4, sep: 5, sept: 5, septiembre: 5, oct: 6, octubre: 6,
    nov: 7, noviembre: 7, dic: 8, diciembre: 8, ene: 9, enero: 9,
    feb: 10, febrero: 10, mar: 11, marzo: 11,
  };
  const monthMatches = [];
  normalizedTokens.forEach((t) => {
    if (monthLookup[t] !== undefined && !monthMatches.includes(monthLookup[t])) {
      monthMatches.push(monthLookup[t]);
    }
  });

  let quarter = null;
  const qMatch = normalizedTokens.find((t) => /^(q1|q2|q3|q4|h1|h2)$/.test(t));
  if (qMatch) quarter = qMatch.toUpperCase();

  // Tópicos de las Pestañas 2 a 6
  let crossTabTopic = null;
  const joinedNorm = normalizedTokens.join(' ');
  if (/\b(agencias|pareto)\b/.test(joinedNorm)) crossTabTopic = 'agencies';
  else if (/\b(pagos|cuotas|sin_dato)\b/.test(joinedNorm)) crossTabTopic = 'payments';
  else if (/\b(productos|hoteles|vuelos|actividades|paquetes)\b/.test(joinedNorm)) crossTabTopic = 'products';
  else if (/\b(kams|sin_kam)\b/.test(joinedNorm)) crossTabTopic = 'kams';
  else if (/\b(comisiones)\b/.test(joinedNorm)) crossTabTopic = 'commissions';

  const mentionsOpsRg = normalizedTokens.includes('opsrg');
  const chartOverride = /\btabla\b/.test(joinedNorm)
    ? 'table'
    : /\bbarra/.test(joinedNorm)
    ? 'bar'
    : null;
  const sortDir = /\b(peor|peores|menor|bottom|bajo)\b/.test(joinedNorm) ? 'asc' : 'desc';
  const topMatch = joinedNorm.match(/\btop\s*(\d+)\b/);
  const limit = topMatch ? Math.min(8, Math.max(2, parseInt(topMatch[1], 10))) : null;

  // Herencia anafórica desde Memoria Conversacional
  let inheritedFromMemory = false;
  let countries = [...explicitCountries];
  if (countries.length === 0 && memory?.countries?.length) {
    countries = [...memory.countries];
    if (rawQuery.trim().split(/\s+/).length <= 5) inheritedFromMemory = true;
  }
  if (countries.length === 0) countries = ['Total'];

  const metrics =
    explicitMetrics.length > 0
      ? [...explicitMetrics]
      : memory?.metrics?.length
      ? [...memory.metrics]
      : ['gb'];

  // Pesos TF-IDF Sublineal + Okapi BM25 contra INTENT_CORPUS
  const qTf = {};
  stems.forEach((s) => {
    qTf[s] = (qTf[s] || 0) + 1;
  });

  const topTerms = Object.keys(qTf)
    .map((term) => {
      const idfVal = CORPUS_INDEX.idf[term] || 1.15;
      const weight = (1 + Math.log(qTf[term])) * idfVal;
      return { term, weight };
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 5);

  const k1 = 1.5;
  const b = 0.75;
  const qNorm = Math.sqrt(topTerms.reduce((s, t) => s + t.weight * t.weight, 0)) || 1;

  const scored = CORPUS_INDEX.docs.map((doc) => {
    let dot = 0;
    let dNormSq = 0;
    let bm25 = 0;

    Object.keys(doc.tf).forEach((t) => {
      const w = (1 + Math.log(doc.tf[t])) * (CORPUS_INDEX.idf[t] || 1);
      dNormSq += w * w;
    });
    const dNorm = Math.sqrt(dNormSq) || 1;

    Object.keys(qTf).forEach((t) => {
      const idfVal = CORPUS_INDEX.idf[t] || 0.8;
      const qW = (1 + Math.log(qTf[t])) * idfVal;
      const freq = doc.tf[t] || 0;
      if (freq > 0) {
        const dW = (1 + Math.log(freq)) * idfVal;
        dot += qW * dW;
        bm25 +=
          idfVal *
          ((freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (doc.len / CORPUS_INDEX.avgLen))));
      }
    });

    const cosine = dot / (qNorm * dNorm);

    // Boosts semánticos determinísticos según slots fuertes
    let ruleBoost = 0;
    if (doc.intent === 'CROSS_TAB_PREVIEW' && crossTabTopic) ruleBoost += 0.65;
    if (doc.intent === 'WHAT_IF_SIMULATOR' && (shockPct !== null || /\bsimul/.test(joinedNorm))) ruleBoost += 0.65;
    if (doc.intent === 'MULTI_COUNTRY_COMPARE' && explicitCountries.filter((c) => c !== 'Total').length >= 2) ruleBoost += 0.58;
    if (doc.intent === 'WATERFALL_VARIANCE' && /\b(waterfall|porque)\b/.test(joinedNorm)) ruleBoost += 0.52;
    if (doc.intent === 'ANOMALY_ALERTS' && /\balerta\b/.test(joinedNorm)) ruleBoost += 0.55;
    if (doc.intent === 'RUN_RATE_PROJECTION' && /\brunrate\b/.test(joinedNorm)) ruleBoost += 0.55;
    if (doc.intent === 'PERIOD_SLICE_INSPECT' && (quarter || monthMatches.length > 0)) ruleBoost += 0.54;
    if (doc.intent === 'PNL_CONVERSION_FUNNEL' && /\b(pnl|embudo)\b/.test(joinedNorm)) ruleBoost += 0.56;
    if (doc.intent === 'TICKET_AOV_ANALYSIS' && explicitMetrics.includes('ticket')) ruleBoost += 0.52;
    if (doc.intent === 'QUICK_KPI_FACT' && (mentionsOpsRg || /\bcuanto\b/.test(joinedNorm))) ruleBoost += 0.44;

    const hybridScore = Math.min(0.99, cosine * 0.45 + Math.min(1, bm25 / 3.5) * 0.35 + ruleBoost);
    return {
      intent: doc.intent,
      label: doc.label,
      cosine,
      bm25,
      hybridScore,
    };
  });

  scored.sort((a, b) => b.hybridScore - a.hybridScore);
  const winner =
    scored[0].hybridScore > 0.12
      ? scored[0]
      : {
          intent: explicitCountries.length === 1 ? 'COUNTRY_SCORECARD' : 'MONTHLY_EVOLUTION',
          label: explicitCountries.length === 1 ? 'Ficha P&L de País' : 'Evolución Mensual',
          cosine: 0.25,
          bm25: 0.5,
          hybridScore: 0.62,
        };

  const timeframe = quarter
    ? quarter
    : monthMatches.length > 0
    ? monthMatches.map((i) => MONTHS[i].label).join('–')
    : /\brunrate\b/.test(joinedNorm)
    ? 'FY27 (YTD + RR)'
    : `YTD (${YTD_TXT})`;

  return {
    intent: winner.intent,
    intentLabel: winner.label,
    confidence: Math.max(0.58, Math.min(0.99, winner.hybridScore + 0.18)),
    topCandidates: scored.slice(0, 3),
    slots: {
      countries,
      explicitCountries,
      regionGroupLabel,
      metrics,
      explicitMetrics,
      timeframe,
      quarter,
      monthMatches,
      shockPct,
      shockIsPP,
      chartOverride,
      sortDir,
      limit,
      mentionsOpsRg,
      crossTabTopic,
      inheritedFromMemory,
    },
    telemetry: {
      tokens: normalizedTokens,
      stems,
      bigrams,
      expansions,
      corrections,
      topTerms,
    },
  };
};

// ============================================================================
// 1-B. GENERADOR DETERMINÍSTICO DE DATOS PARA PESTAÑAS 2 A 6 (SENSIBLE A PAÍS)
// ============================================================================

const AGENCY_PREFIXES = [
  'Viajes', 'Turismo', 'Mundo', 'Destino', 'Rutas', 'Horizonte', 'Conexión',
  'Vuelo', 'Portal', 'Red', 'Alianza', 'Latam', 'Sur', 'Andes', 'Pacífico',
  'Atlántico', 'Sol', 'Estrella', 'Global', 'Premier',
];
const AGENCY_SUFFIXES = [
  'Corp HTML', 'Afiliadas Web', 'Travel B2B', 'Mayorista', 'Franquicias',
  'Vacaciones', 'Express', 'Tours', 'Operadora', 'Associados', 'Group', 'Net',
];

const KAMS_DIRECTORY = [
  { name: 'Lucas Andrade', country: 'Brasil', mainAgency: 'CVC Corp Afiliadas Web', baseAg: 164, baseGB: 21.4e6, yoy: 0.174 },
  { name: 'Mariana Costa', country: 'Brasil', mainAgency: 'Flytour Rede HTML', baseAg: 152, baseGB: 18.9e6, yoy: 0.158 },
  { name: 'Rafael Souza', country: 'Brasil', mainAgency: 'BeFly Portal Agências', baseAg: 146, baseGB: 16.5e6, yoy: 0.141 },
  { name: 'Fernanda Lima', country: 'Brasil', mainAgency: 'Azul Viagens Afiliadas', baseAg: 138, baseGB: 15.2e6, yoy: 0.129 },
  { name: 'Sofía Mendoza', country: 'México', mainAgency: 'Viajes Palacio B2B', baseAg: 148, baseGB: 17.8e6, yoy: 0.138 },
  { name: 'Alejandro Ruiz', country: 'México', mainAgency: 'PriceAgencies Portal', baseAg: 136, baseGB: 15.4e6, yoy: 0.119 },
  { name: 'Valeria Ortega', country: 'México', mainAgency: 'MegaTravel Red Web', baseAg: 128, baseGB: 13.6e6, yoy: 0.108 },
  { name: 'Martín Gómez', country: 'Argentina', mainAgency: 'Almundo Red Franquicias', baseAg: 158, baseGB: 16.9e6, yoy: 0.242 },
  { name: 'Julieta Pereyra', country: 'Argentina', mainAgency: 'Lozada Viajes Afiliados', baseAg: 144, baseGB: 14.2e6, yoy: 0.215 },
  { name: 'Facundo Quiroga', country: 'Argentina', mainAgency: 'All Seasons Red HTML', baseAg: 131, baseGB: 11.8e6, yoy: 0.198 },
  { name: 'Camila Restrepo', country: 'Colombia', mainAgency: 'Aviatur Portal Agencias', baseAg: 134, baseGB: 13.1e6, yoy: 0.121 },
  { name: 'Sebastián Mejía', country: 'Colombia', mainAgency: 'Viajes Éxito Afiliadas', baseAg: 122, baseGB: 11.4e6, yoy: 0.104 },
  { name: 'Diego Morales', country: 'Chile', mainAgency: 'Cocha Red Afiliados', baseAg: 119, baseGB: 9.8e6, yoy: -0.032 },
  { name: 'Valentina Rojas', country: 'Chile', mainAgency: 'Turismo Blanco B2B', baseAg: 108, baseGB: 7.6e6, yoy: -0.041 },
  { name: 'Renato Vargas', country: 'Perú', mainAgency: 'Nuevo Mundo Agencias', baseAg: 112, baseGB: 6.8e6, yoy: 0.136 },
  { name: 'Gabriela Silva', country: 'Otros', mainAgency: 'Copa Vacations Red Web', baseAg: 96, baseGB: 5.4e6, yoy: 0.115 },
];

const PRODUCT_CATALOG = {
  Hoteles: {
    itemsA: [
      { name: 'Grand Palladium Imbassaí Resort', sub: 'Salvador, Brasil', share: 0.052, yoy: 0.214, tkt: 1180 },
      { name: 'Hotel Xcaret México All Parks', sub: 'Riviera Maya, México', share: 0.048, yoy: 0.189, tkt: 1640 },
      { name: 'Riu Palace Las Américas', sub: 'Cancún, México', share: 0.044, yoy: 0.154, tkt: 1290 },
      { name: 'Iberostar Selection Praia do Forte', sub: 'Bahía, Brasil', share: 0.041, yoy: 0.172, tkt: 1120 },
      { name: 'Decameron Barú Beach Resort', sub: 'Cartagena, Colombia', share: 0.038, yoy: 0.131, tkt: 890 },
      { name: 'Llao Llao Resort Golf & Spa', sub: 'Bariloche, Argentina', share: 0.036, yoy: 0.264, tkt: 1340 },
      { name: 'Salinas Maragogi All Inclusive', sub: 'Maragogi, Brasil', share: 0.034, yoy: 0.195, tkt: 1090 },
      { name: 'Hard Rock Hotel Punta Cana', sub: 'Punta Cana, Rep. Dom.', share: 0.033, yoy: 0.142, tkt: 1490 },
      { name: 'Universal Endless Summer Resort', sub: 'Orlando, EE.UU.', share: 0.031, yoy: 0.168, tkt: 980 },
      { name: 'Hotel Riu Plaza Manhattan Times Sq', sub: 'Nueva York, EE.UU.', share: 0.029, yoy: 0.118, tkt: 1210 },
      { name: 'Sofitel Barú Calablanca', sub: 'Cartagena, Colombia', share: 0.028, yoy: 0.149, tkt: 1150 },
      { name: 'Costão do Santinho Resort', sub: 'Florianópolis, Brasil', share: 0.027, yoy: 0.163, tkt: 920 },
      { name: 'Barceló Maya Grand Resort', sub: 'Riviera Maya, México', share: 0.026, yoy: 0.122, tkt: 1190 },
      { name: 'Meliá Iguazú Resort & Spa', sub: 'Puerto Iguazú, Argentina', share: 0.025, yoy: 0.241, tkt: 960 },
      { name: 'sheraton Miramar Hotel & Conv.', sub: 'Viña del Mar, Chile', share: 0.024, yoy: -0.028, tkt: 740 },
      { name: 'Belmond Miraflores Park', sub: 'Lima, Perú', share: 0.023, yoy: 0.139, tkt: 880 },
      { name: 'Windsor Barra Hotel', sub: 'Río de Janeiro, Brasil', share: 0.022, yoy: 0.177, tkt: 690 },
      { name: 'Hotel Riu Plaza España', sub: 'Madrid, España', share: 0.021, yoy: 0.208, tkt: 1050 },
      { name: 'Fiesta Americana Condesa', sub: 'Cancún, México', share: 0.020, yoy: 0.115, tkt: 1130 },
      { name: 'Hilton Buenos Aires Puerto Madero', sub: 'Buenos Aires, Argentina', share: 0.019, yoy: 0.221, tkt: 830 },
      { name: 'wish Serrano Resort', sub: 'Gramado, Brasil', share: 0.018, yoy: 0.144, tkt: 780 },
      { name: 'Hotel Las Américas Casa de Playa', sub: 'Cartagena, Colombia', share: 0.017, yoy: 0.098, tkt: 810 },
      { name: 'Dreams Huatulco Resort & Spa', sub: 'Huatulco, México', share: 0.016, yoy: 0.134, tkt: 1020 },
      { name: 'Enjoy Puerto Varas Hotel', sub: 'Puerto Varas, Chile', share: 0.015, yoy: -0.045, tkt: 670 },
      { name: 'JW Marriott El Convento', sub: 'Cusco, Perú', share: 0.014, yoy: 0.156, tkt: 910 },
    ],
    itemsB: [
      { name: 'Cancún', sub: 'México · Caribe', share: 0.088, yoy: 0.162, tkt: 1240 },
      { name: 'Río de Janeiro', sub: 'Brasil · Sudeste', share: 0.076, yoy: 0.194, tkt: 740 },
      { name: 'Orlando', sub: 'Estados Unidos · Florida', share: 0.068, yoy: 0.175, tkt: 1120 },
      { name: 'Punta Cana', sub: 'República Dominicana', share: 0.064, yoy: 0.148, tkt: 1390 },
      { name: 'Riviera Maya / Playa del Carmen', sub: 'México · Caribe', share: 0.059, yoy: 0.171, tkt: 1360 },
      { name: 'Buenos Aires', sub: 'Argentina · CABA', share: 0.054, yoy: 0.238, tkt: 620 },
      { name: 'Maceió & Maragogi', sub: 'Brasil · Nordeste', share: 0.049, yoy: 0.212, tkt: 940 },
      { name: 'Cartagena de Indias', sub: 'Colombia · Bolívar', share: 0.046, yoy: 0.134, tkt: 820 },
      { name: 'Madrid', sub: 'España · Europa', share: 0.043, yoy: 0.219, tkt: 1080 },
      { name: 'San Carlos de Bariloche', sub: 'Argentina · Patagonia', share: 0.041, yoy: 0.256, tkt: 890 },
      { name: 'Salvador de Bahía', sub: 'Brasil · Nordeste', share: 0.038, yoy: 0.183, tkt: 870 },
      { name: 'Miami Beach', sub: 'Estados Unidos · Florida', share: 0.036, yoy: 0.129, tkt: 1150 },
      { name: 'São Paulo', sub: 'Brasil · Corporativo', share: 0.034, yoy: 0.141, tkt: 510 },
      { name: 'Florianópolis', sub: 'Brasil · Sur', share: 0.032, yoy: 0.178, tkt: 730 },
      { name: 'Ciudad de México', sub: 'México · CDMX', share: 0.030, yoy: 0.124, tkt: 590 },
      { name: 'Santiago de Chile', sub: 'Chile · RM', share: 0.028, yoy: -0.031, tkt: 560 },
      { name: 'Natal & Pipa', sub: 'Brasil · Nordeste', share: 0.026, yoy: 0.166, tkt: 840 },
      { name: 'San Andrés Islas', sub: 'Colombia · Caribe', share: 0.025, yoy: 0.095, tkt: 780 },
      { name: 'Nueva York', sub: 'Estados Unidos · NY', share: 0.024, yoy: 0.118, tkt: 1290 },
      { name: 'Gramado & Canela', sub: 'Brasil · Serra Gaúcha', share: 0.022, yoy: 0.153, tkt: 710 },
      { name: 'Cusco & Valle Sagrado', sub: 'Perú · Cusco', share: 0.021, yoy: 0.149, tkt: 760 },
      { name: 'Puerto Vallarta', sub: 'México · Pacífico', share: 0.019, yoy: 0.132, tkt: 980 },
      { name: 'Puerto Iguazú / Foz', sub: 'Argentina / Brasil', share: 0.018, yoy: 0.224, tkt: 680 },
      { name: 'Bogotá', sub: 'Colombia · Cundinamarca', share: 0.017, yoy: 0.112, tkt: 490 },
      { name: 'Lima', sub: 'Perú · Miraflores', share: 0.016, yoy: 0.128, tkt: 530 },
    ],
  },
  Vuelos: {
    itemsA: [
      { name: 'GRU → MIA (São Paulo – Miami)', sub: 'Internacional', share: 0.058, yoy: 0.134, tkt: 940 },
      { name: 'EZE → MAD (Buenos Aires – Madrid)', sub: 'Internacional', share: 0.054, yoy: 0.228, tkt: 1280 },
      { name: 'MEX → CUN (CDMX – Cancún)', sub: 'Nacional', share: 0.049, yoy: 0.112, tkt: 340 },
      { name: 'CGH → SDU (São Paulo – Río)', sub: 'Nacional', share: 0.046, yoy: 0.145, tkt: 290 },
      { name: 'EZE → MIA (Buenos Aires – Miami)', sub: 'Internacional', share: 0.043, yoy: 0.198, tkt: 1120 },
      { name: 'BOG →CTG (Bogotá – Cartagena)', sub: 'Nacional', share: 0.039, yoy: 0.098, tkt: 260 },
      { name: 'GRU → LIS (São Paulo – Lisboa)', sub: 'Internacional', share: 0.037, yoy: 0.161, tkt: 1090 },
      { name: 'AEP → BRC (Buenos Aires – Bariloche)', sub: 'Nacional', share: 0.035, yoy: 0.244, tkt: 380 },
      { name: 'MEX → MAD (CDMX – Madrid)', sub: 'Internacional', share: 0.033, yoy: 0.139, tkt: 1190 },
      { name: 'GRU → MCO (São Paulo – Orlando)', sub: 'Internacional', share: 0.032, yoy: 0.152, tkt: 980 },
      { name: 'BOG → MIA (Bogotá – Miami)', sub: 'Internacional', share: 0.030, yoy: 0.109, tkt: 640 },
      { name: 'SCL → MIA (Santiago – Miami)', sub: 'Internacional', share: 0.028, yoy: -0.038, tkt: 890 },
      { name: 'GRU → REC (São Paulo – Recife)', sub: 'Nacional', share: 0.027, yoy: 0.167, tkt: 410 },
      { name: 'EZE → CUN (Buenos Aires – Cancún)', sub: 'Internacional', share: 0.026, yoy: 0.184, tkt: 960 },
      { name: 'LIM → CUZ (Lima – Cusco)', sub: 'Nacional', share: 0.025, yoy: 0.142, tkt: 240 },
      { name: 'MEX → LAX (CDMX – Los Ángeles)', sub: 'Internacional', share: 0.024, yoy: 0.094, tkt: 580 },
      { name: 'GRU → SSA (São Paulo – Salvador)', sub: 'Nacional', share: 0.023, yoy: 0.158, tkt: 390 },
      { name: 'EZE → GIG (Buenos Aires – Río)', sub: 'Internacional', share: 0.022, yoy: 0.265, tkt: 540 },
      { name: 'BOG → MAD (Bogotá – Madrid)', sub: 'Internacional', share: 0.021, yoy: 0.127, tkt: 1040 },
      { name: 'SCL → BUE (Santiago – Buenos Aires)', sub: 'Internacional', share: 0.020, yoy: -0.021, tkt: 360 },
      { name: 'GRU →MCZ (São Paulo – Maceió)', sub: 'Nacional', share: 0.019, yoy: 0.176, tkt: 430 },
      { name: 'LIM → MIA (Lima – Miami)', sub: 'Internacional', share: 0.018, yoy: 0.119, tkt: 720 },
      { name: 'AEP → IGR (Buenos Aires – Iguazú)', sub: 'Nacional', share: 0.017, yoy: 0.211, tkt: 310 },
      { name: 'MEX → JFK (CDMX – Nueva York)', sub: 'Internacional', share: 0.016, yoy: 0.105, tkt: 710 },
      { name: 'PTY → MCO (Panamá – Orlando)', sub: 'Internacional', share: 0.015, yoy: 0.131, tkt: 620 },
    ],
    itemsB: [
      { name: 'LATAM Airlines Group', sub: 'IATA: LA', share: 0.214, yoy: 0.118, tkt: 640 },
      { name: 'GOL Linhas Aéreas', sub: 'IATA: G3', share: 0.128, yoy: 0.154, tkt: 480 },
      { name: 'Aeroméxico', sub: 'IATA: AM', share: 0.106, yoy: 0.109, tkt: 670 },
      { name: 'Avianca', sub: 'IATA: AV', share: 0.098, yoy: 0.094, tkt: 590 },
      { name: 'Azul Linhas Aéreas', sub: 'IATA: AD', share: 0.089, yoy: 0.168, tkt: 510 },
      { name: 'Aerolíneas Argentinas', sub: 'IATA: AR', share: 0.078, yoy: 0.219, tkt: 560 },
      { name: 'Copa Airlines', sub: 'IATA: CM', share: 0.064, yoy: 0.132, tkt: 840 },
      { name: 'Iberia', sub: 'IATA: IB', share: 0.042, yoy: 0.187, tkt: 1210 },
      { name: 'American Airlines', sub: 'IATA: AA', share: 0.036, yoy: 0.084, tkt: 990 },
      { name: 'Volaris', sub: 'IATA: Y4', share: 0.028, yoy: 0.115, tkt: 350 },
      { name: 'JetSMART', sub: 'IATA: JA', share: 0.024, yoy: 0.146, tkt: 310 },
      { name: 'TAP Air Portugal', sub: 'IATA: TP', share: 0.021, yoy: 0.162, tkt: 1090 },
      { name: 'Viva Aerobus', sub: 'IATA: VB', share: 0.019, yoy: 0.129, tkt: 320 },
      { name: 'Air Europa', sub: 'IATA: UX', share: 0.017, yoy: 0.174, tkt: 1120 },
      { name: 'Sky Airline', sub: 'IATA: H2', share: 0.015, yoy: -0.029, tkt: 340 },
      { name: 'United Airlines', sub: 'IATA: UA', share: 0.014, yoy: 0.076, tkt: 960 },
      { name: 'Flybondi', sub: 'IATA: FO', share: 0.013, yoy: 0.248, tkt: 270 },
      { name: 'Delta Air Lines', sub: 'IATA: DL', share: 0.012, yoy: 0.091, tkt: 940 },
      { name: 'Air France', sub: 'IATA: AF', share: 0.011, yoy: 0.138, tkt: 1280 },
      { name: 'KLM Royal Dutch', sub: 'IATA: KL', share: 0.009, yoy: 0.121, tkt: 1260 },
      { name: 'Lufthansa', sub: 'IATA: LH', share: 0.008, yoy: 0.104, tkt: 1240 },
      { name: 'Wingo', sub: 'IATA: P5', share: 0.007, yoy: 0.112, tkt: 360 },
      { name: 'ITA Airways', sub: 'IATA: AZ', share: 0.006, yoy: 0.192, tkt: 1180 },
      { name: 'British Airways', sub: 'IATA: BA', share: 0.005, yoy: 0.088, tkt: 1310 },
      { name: 'Turkish Airlines', sub: 'IATA: TK', share: 0.004, yoy: 0.149, tkt: 1390 },
    ],
  },
  Actividades: {
    itemsA: [
      { name: 'Walt Disney World 4-Day Theme Park', sub: 'Orlando, EE.UU.', share: 0.112, yoy: 0.246, tkt: 920 },
      { name: 'Universal Orlando 2-Park Explorer', sub: 'Orlando, EE.UU.', share: 0.094, yoy: 0.268, tkt: 780 },
      { name: 'Parque Xcaret Plus Full Day', sub: 'Riviera Maya, México', share: 0.068, yoy: 0.214, tkt: 420 },
      { name: 'Beto Carrero World Passaporte 2 Dias', sub: 'Penha, Brasil', share: 0.056, yoy: 0.239, tkt: 310 },
      { name: 'Excursión Machu Picchu + Tren Vistadome', sub: 'Cusco, Perú', share: 0.049, yoy: 0.192, tkt: 590 },
      { name: 'Cristo Redentor + Pão de Açúcar Full', sub: 'Río de Janeiro, Brasil', share: 0.044, yoy: 0.251, tkt: 280 },
      { name: 'Isla Saona Catamarán VIP', sub: 'Punta Cana, Rep. Dom.', share: 0.041, yoy: 0.184, tkt: 340 },
      { name: 'Chichén Itzá Deluxe & Cenote', sub: 'Cancún, México', share: 0.038, yoy: 0.205, tkt: 360 },
      { name: 'Circuito Chico + Cerro Catedral', sub: 'Bariloche, Argentina', share: 0.036, yoy: 0.284, tkt: 290 },
      { name: 'Cataratas Argentinas + Gran Aventura', sub: 'Puerto Iguazú, Argentina', share: 0.034, yoy: 0.271, tkt: 320 },
      { name: 'Islas del Rosario & Playa Blanca', sub: 'Cartagena, Colombia', share: 0.031, yoy: 0.176, tkt: 260 },
      { name: 'Disneyland Paris 2-Day Hopper', sub: 'París, Francia', share: 0.029, yoy: 0.234, tkt: 680 },
      { name: 'Glaciar Perito Moreno Pasarelas & Nav.', sub: 'El Calafate, Argentina', share: 0.027, yoy: 0.262, tkt: 410 },
      { name: 'Beach Park Aqua Show Ingresso', sub: 'Fortaleza, Brasil', share: 0.025, yoy: 0.218, tkt: 270 },
      { name: 'Traslado Privado Ida/Vuelta Cancún', sub: 'Cancún, México', share: 0.024, yoy: 0.196, tkt: 190 },
      { name: 'Tour Viña Concha y Toro Marqués', sub: 'Santiago, Chile', share: 0.022, yoy: -0.015, tkt: 240 },
      { name: 'Museo del Prado & Toledo Full Day', sub: 'Madrid, España', share: 0.021, yoy: 0.228, tkt: 330 },
      { name: 'Parque Xel-Há All Inclusive', sub: 'Riviera Maya, México', share: 0.020, yoy: 0.189, tkt: 390 },
      { name: 'Summit One Vanderbilt Experience', sub: 'Nueva York, EE.UU.', share: 0.019, yoy: 0.212, tkt: 350 },
      { name: 'Snowland Gramado Passaporte', sub: 'Gramado, Brasil', share: 0.018, yoy: 0.194, tkt: 290 },
      { name: 'Vuelta a la Isla & Johnny Cay', sub: 'San Andrés, Colombia', share: 0.017, yoy: 0.142, tkt: 220 },
      { name: 'Valle Nevado & Farellones Día Nieve', sub: 'Santiago, Chile', share: 0.016, yoy: 0.045, tkt: 310 },
      { name: 'Madero Tango Cena Show VIP', sub: 'Buenos Aires, Argentina', share: 0.015, yoy: 0.258, tkt: 340 },
      { name: 'Bodegas Luján de Cuyo Alta Gama', sub: 'Mendoza, Argentina', share: 0.014, yoy: 0.244, tkt: 380 },
      { name: 'Montaña 7 Colores Vinicunca', sub: 'Cusco, Perú', share: 0.013, yoy: 0.178, tkt: 210 },
    ],
    itemsB: [
      { name: 'Orlando', sub: 'EE.UU. · Parques Temáticos', share: 0.245, yoy: 0.256, tkt: 840 },
      { name: 'Cancún & Riviera Maya', sub: 'México · Caribe', share: 0.148, yoy: 0.204, tkt: 380 },
      { name: 'Río de Janeiro', sub: 'Brasil · Sudeste', share: 0.078, yoy: 0.241, tkt: 290 },
      { name: 'San Carlos de Bariloche', sub: 'Argentina · Patagonia', share: 0.064, yoy: 0.278, tkt: 320 },
      { name: 'Cusco & Machu Picchu', sub: 'Perú · Andino', share: 0.058, yoy: 0.189, tkt: 520 },
      { name: 'Punta Cana', sub: 'República Dominicana', share: 0.052, yoy: 0.181, tkt: 340 },
      { name: 'Penha & Balneário Camboriú', sub: 'Brasil · Santa Catarina', share: 0.046, yoy: 0.232, tkt: 300 },
      { name: 'Puerto Iguazú / Foz', sub: 'Argentina / Brasil', share: 0.042, yoy: 0.264, tkt: 310 },
      { name: 'Cartagena de Indias', sub: 'Colombia · Caribe', share: 0.038, yoy: 0.168, tkt: 260 },
      { name: 'Buenos Aires', sub: 'Argentina · CABA', share: 0.034, yoy: 0.249, tkt: 290 },
      { name: 'París', sub: 'Francia · Europa', share: 0.029, yoy: 0.229, tkt: 610 },
      { name: 'Madrid', sub: 'España · Europa', share: 0.026, yoy: 0.221, tkt: 340 },
      { name: 'Gramado & Canela', sub: 'Brasil · Rio Grande do Sul', share: 0.024, yoy: 0.198, tkt: 285 },
      { name: 'El Calafate', sub: 'Argentina · Santa Cruz', share: 0.022, yoy: 0.259, tkt: 420 },
      { name: 'Nueva York', sub: 'EE.UU. · Manhattan', share: 0.021, yoy: 0.196, tkt: 430 },
      { name: 'Santiago de Chile', sub: 'Chile · RM', share: 0.019, yoy: -0.012, tkt: 260 },
      { name: 'Fortaleza', sub: 'Brasil · Ceará', share: 0.018, yoy: 0.214, tkt: 275 },
      { name: 'Mendoza', sub: 'Argentina · Cuyo', share: 0.016, yoy: 0.242, tkt: 350 },
      { name: 'San Andrés', sub: 'Colombia · Insular', share: 0.015, yoy: 0.138, tkt: 225 },
      { name: 'Roma', sub: 'Italia · Europa', share: 0.014, yoy: 0.216, tkt: 390 },
      { name: 'Maceió', sub: 'Brasil · Alagoas', share: 0.013, yoy: 0.208, tkt: 260 },
      { name: 'Ciudad de México', sub: 'México · CDMX', share: 0.012, yoy: 0.172, tkt: 250 },
      { name: 'Miami', sub: 'EE.UU. · Florida', share: 0.011, yoy: 0.154, tkt: 370 },
      { name: 'Salta & Jujuy', sub: 'Argentina · NOA', share: 0.010, yoy: 0.236, tkt: 280 },
      { name: 'Lima', sub: 'Perú · Costa', share: 0.009, yoy: 0.165, tkt: 230 },
    ],
  },
};

const buildMockAnalyticalTabsDataset = (selectedCountry, dataset) => {
  const activeRow = dataset.activeKpis;
  const totalRow = dataset.totalRow;
  const countrySeries = dataset.getCountrySeries(selectedCountry);
  const scale = totalRow.gb27 > 0 ? activeRow.gb27 / totalRow.gb27 : 1;
  const yoyBias = (activeRow.yoyGB || 0.13) - (totalRow.yoyGB || 0.13);

  // --------------------------------------------------------------------------
  // TAB 2: DEMANDA · AGENCIAS (Pareto 80/20, Top 8 evolución, Top 60 tabla)
  // --------------------------------------------------------------------------
  const activeAgenciesYTD = Math.max(180, Math.round(15120 * Math.pow(scale, 0.88)));
  const activeAgenciesYoY = Math.max(-0.08, 0.084 + yoyBias * 0.65);
  const paretoPctBase = selectedCountry === 'Brasil' ? 0.248 : selectedCountry === 'Argentina' ? 0.274 : 0.263;
  const pareto80Count = Math.max(40, Math.round(activeAgenciesYTD * paretoPctBase));

  const monthlySeasonality = [0.76, 0.79, 0.82, 0.88, 0.85, 0.84, 0.89, 0.92, 0.95, 0.91, 0.84, 0.87];
  const agenciesMonthly = MONTHS.map((m, idx) => {
    const act = Math.round(activeAgenciesYTD * monthlySeasonality[idx] * 0.72);
    const actLY = Math.round(act / (1 + activeAgenciesYoY));
    const p80Pct = Number(((paretoPctBase + Math.sin(idx * 0.7) * 0.008) * 100).toFixed(1));
    const p80Count = Math.round((act * p80Pct) / 100);
    return {
      month: m.label,
      fullMonth: m.full,
      isRR: m.isRR,
      active27: act,
      active26: actLY,
      paretoCount: p80Count,
      paretoPct: p80Pct,
    };
  });

  // Curva de concentración Pareto YTD (20 puntos suaves: 0% -> 100% agencias)
  const paretoCurve = Array.from({ length: 21 }, (_, step) => {
    const fracAg = step / 20;
    const nAgencies = Math.round(fracAg * activeAgenciesYTD);
    // Función potencia calibrada para que en fracAg = paretoPctBase (~0.263) Y = 80.0%
    const alpha = Math.log(0.20) / Math.log(1 - paretoPctBase); // (1 - x)^alpha
    const cumGB = fracAg === 0 ? 0 : fracAg === 1 ? 100 : Number(((1 - Math.pow(1 - fracAg, alpha)) * 100).toFixed(1));
    return {
      agencies: nAgencies,
      pctAgencies: Number((fracAg * 100).toFixed(1)),
      cumGB,
    };
  });

  // Filtrar directorio KAM para asignar agencias realistas al país seleccionado
  const relevantKams =
    selectedCountry === 'Total'
      ? KAMS_DIRECTORY
      : KAMS_DIRECTORY.filter((k) => k.country === selectedCountry);
  const fallbackKams = relevantKams.length > 0 ? relevantKams : KAMS_DIRECTORY;

  // Top 60 Agencias YTD
  const rawWeights = Array.from({ length: 60 }, (_, i) => 1 / Math.pow(i + 1.8, 0.78));
  const sumW60 = rawWeights.reduce((a, b) => a + b, 0);
  // Las Top 60 concentran aprox ~34% en Total o mayor % en países más chicos
  const top60PoolShare = Math.min(0.78, 0.34 / Math.pow(Math.max(0.04, scale), 0.22));
  let runningCumShare = 0;

  const seedTopNames = {
    Brasil: ['CVC Corp Afiliadas Web', 'Flytour Rede HTML', 'BeFly Portal Agências', 'Azul Viagens B2B', 'Orinter Tour & Travel'],
    México: ['Viajes Palacio B2B', 'PriceAgencies Portal', 'MegaTravel Red Web', 'Euromundo Afiliadas', 'Juliá Tours HTML'],
    Argentina: ['Almundo Red Franquicias', 'Lozada Viajes Afiliados', 'All Seasons Red HTML', ' Tucano Tours Web', 'Aero La Plata B2B'],
    Colombia: ['Aviatur Portal Agencias', 'Viajes Éxito Afiliadas', 'PriceTravel Colombia B2B', 'Colaéreo Red Web', 'Ciclo Viajes HTML'],
    Chile: ['Cocha Red Afiliados', 'Turismo Blanco B2B', 'Viajes Falabella Afiliadas', 'Travel Security Portal', 'Meridiano Web'],
    Perú: ['Nuevo Mundo Agencias', 'AC Tours Portal B2B', 'Costamar Red Afiliados', 'Domiruth Web HTML', 'Continental Travel B2B'],
    Otros: ['Copa Vacations Red Web', 'Viajes El Corte Inglés Latam', 'Tocumen Travel B2B', 'Quito Tours HTML', 'Carrasco Viajes Web'],
  };

  const top60Agencies = rawWeights.map((w, idx) => {
    const kamObj = idx % 9 === 8 ? { name: 'SIN KAM', country: selectedCountry === 'Total' ? 'Brasil' : selectedCountry } : fallbackKams[idx % fallbackKams.length];
    const agCountry = selectedCountry === 'Total' ? kamObj.country : selectedCountry;
    const countrySeeds = seedTopNames[agCountry] || seedTopNames.Brasil;
    const baseName =
      idx < countrySeeds.length && selectedCountry !== 'Total'
        ? countrySeeds[idx]
        : idx < 6 && selectedCountry === 'Total'
        ? CROSS_TAB_MOCK_DATA.agencies.topAgencies[idx].name
        : `${AGENCY_PREFIXES[(idx * 3 + agCountry.length) % AGENCY_PREFIXES.length]} ${
            AGENCY_SUFFIXES[(idx * 5) % AGENCY_SUFFIXES.length]
          } ${agCountry.slice(0, 3).toUpperCase()}`;

    const share = (w / sumW60) * top60PoolShare;
    runningCumShare += share;
    const gb27 = activeRow.gb27 * share;
    const agYoY = activeRow.yoyGB + Math.sin(idx * 1.7) * 0.095;
    const gb26 = gb27 / (1 + agYoY);
    const ticket = 690 + ((idx * 37) % 280);
    const orders = Math.max(12, Math.round(gb27 / ticket));
    const commRate = Number((0.072 + ((idx * 13) % 28) * 0.0011).toFixed(4)); // ~7.20% a 10.20%
    const commUSD = gb27 * commRate;

    return {
      rank: idx + 1,
      code: `AG-${10400 + idx * 17}`,
      name: baseName.trim(),
      country: agCountry,
      kam: kamObj.name,
      gb27,
      gb26,
      yoy: agYoY,
      share,
      cumShare: runningCumShare,
      orders,
      commRate,
      commPct: Number((commRate * 100).toFixed(2)),
      commUSD,
    };
  });

  // Evolución mensual Top 8 Agencias (12 meses)
  const top8Agencies = top60Agencies.slice(0, 8);
  const top8Colors = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316'];
  const top8Monthly = MONTHS.map((m, mIdx) => {
    const monthShare = countrySeries.gb27[mIdx] / Math.max(1, activeRow.gb27);
    const row = { month: m.label, isRR: m.isRR };
    top8Agencies.forEach((ag, aIdx) => {
      const wave = 1 + Math.sin(mIdx * 0.8 + aIdx) * 0.07;
      row[`ag${aIdx}`] = Math.round(ag.gb27 * monthShare * wave);
    });
    return row;
  });

  // --------------------------------------------------------------------------
  // TAB 3: MÉTODOS DE PAGO Y CUOTAS
  // --------------------------------------------------------------------------
  const basePayShares =
    selectedCountry === 'Brasil'
      ? [0.62, 0.25, 0.09, 0.04] // PIX fuerte en BR
      : selectedCountry === 'Argentina'
      ? [0.73, 0.14, 0.09, 0.04]
      : [0.67, 0.18, 0.11, 0.04];

  const paymentDefs = [
    { key: 'tc', method: 'Tarjeta de Crédito', share: basePayShares[0], deltaPP: 2.4, yoy: activeRow.yoyGB + 0.042, color: '#6366f1' },
    { key: 'pix', method: 'Transferencia / PIX', share: basePayShares[1], deltaPP: 1.8, yoy: activeRow.yoyGB + 0.115, color: '#10b981' },
    { key: 'credito', method: 'Línea Crédito Agencia', share: basePayShares[2], deltaPP: -3.1, yoy: activeRow.yoyGB - 0.185, color: '#f59e0b' },
    { key: 'debito', method: 'Tarjeta Débito / Otros', share: basePayShares[3], deltaPP: -1.1, yoy: activeRow.yoyGB - 0.14, color: '#64748b' },
  ];

  const paymentsYTD = paymentDefs.map((p) => ({
    ...p,
    gb27: activeRow.gb27 * p.share,
  }));

  const paymentsMonthly100 = MONTHS.map((m, idx) => {
    const drift = (idx - 4) * 0.35;
    const tc = Number((basePayShares[0] * 100 + drift * 0.5).toFixed(1));
    const pix = Number((basePayShares[1] * 100 + drift * 0.6).toFixed(1));
    const credito = Number(Math.max(4, basePayShares[2] * 100 - drift * 0.8).toFixed(1));
    const debito = Number(Math.max(2, 100 - tc - pix - credito).toFixed(1));
    return { month: m.label, isRR: m.isRR, tc, pix, credito, debito };
  });

  const installmentsData =
    selectedCountry === 'Brasil'
      ? [
          { tramo: '1 pago', share: 22.4 },
          { tramo: '3x', share: 18.6 },
          { tramo: '6x', share: 24.8 },
          { tramo: '10x', share: 16.2 },
          { tramo: '12x', share: 14.5 },
          { tramo: 's/d', share: 3.5 },
        ]
      : [
          { tramo: '1 pago', share: 31.2 },
          { tramo: '3x', share: 22.4 },
          { tramo: '6x', share: 23.8 },
          { tramo: '9x', share: 7.4 },
          { tramo: '12x', share: 11.4 },
          { tramo: 's/d', share: 3.8 },
        ];

  // --------------------------------------------------------------------------
  // TAB 4: QUÉ VENDEMOS (PRODUCTO + TOP 25 DUAL POR VERTICAL)
  // --------------------------------------------------------------------------
  const prodDefs = [
    { key: 'hoteles', prod: 'Hoteles', share: 0.47, yoy: activeRow.yoyGB + 0.032, tkt: 759, color: '#6366f1' },
    { key: 'vuelos', prod: 'Vuelos', share: 0.31, yoy: activeRow.yoyGB - 0.041, tkt: 657, color: '#06b6d4' },
    { key: 'paquetes', prod: 'Paquetes', share: 0.13, yoy: activeRow.yoyGB + 0.058, tkt: 1418, color: '#8b5cf6' },
    { key: 'actividades', prod: 'Actividades', share: 0.05, yoy: activeRow.yoyGB + 0.094, tkt: 513, color: '#10b981' },
    { key: 'autos', prod: 'Autos & Otros', share: 0.04, yoy: activeRow.yoyGB - 0.052, tkt: 824, color: '#f59e0b' },
  ];

  const productsYTD = prodDefs.map((p) => {
    const gb27 = activeRow.gb27 * p.share;
    const orders = Math.max(10, Math.round(gb27 / p.tkt));
    return { ...p, gb27, orders, gbPerOrder: gb27 / orders };
  });

  const productsMonthly = MONTHS.map((m, idx) => {
    const mGB = countrySeries.gb27[idx];
    return {
      month: m.label,
      isRR: m.isRR,
      hoteles: mGB * 0.47,
      vuelos: mGB * 0.31,
      paquetes: mGB * 0.13,
      actividades: mGB * 0.05,
      autos: mGB * 0.04,
    };
  });

  const buildTop25 = (verticalKey, verticalGB) => {
    const cat = PRODUCT_CATALOG[verticalKey];
    const mapList = (arr) =>
      arr.map((item, i) => {
        const gb = verticalGB * item.share * 0.82;
        const orders = Math.max(8, Math.round(gb / item.tkt));
        return {
          rank: i + 1,
          name: item.name,
          sub: item.sub,
          gb27: gb,
          yoy: item.yoy + yoyBias * 0.5,
          orders,
        };
      });
    return { listA: mapList(cat.itemsA), listB: mapList(cat.itemsB) };
  };

  const productDetails = {
    Hoteles: buildTop25('Hoteles', productsYTD[0].gb27),
    Vuelos: buildTop25('Vuelos', productsYTD[1].gb27),
    Actividades: buildTop25('Actividades', productsYTD[3].gb27),
  };

  // --------------------------------------------------------------------------
  // TAB 5: EJECUTIVOS COMERCIALES (KAM · KPIs NOVIEMBRE + TABLA YTD)
  // --------------------------------------------------------------------------
  const noKamShare = selectedCountry === 'Brasil' ? 0.128 : selectedCountry === 'Otros' ? 0.215 : 0.142;
  const activeKamsNov =
    selectedCountry === 'Total'
      ? 112
      : Math.max(4, Math.round(112 * Math.pow(scale, 0.82)));
  const activeKamsNovLY = Math.max(3, Math.round(activeKamsNov / 1.056));

  const novGB27 = countrySeries.gb27[CLOSED_N - 1];
  const novGB26 = countrySeries.gb26[CLOSED_N - 1];
  const novAgencies27 = agenciesMonthly[CLOSED_N - 1].active27;
  const novAgencies26 = agenciesMonthly[CLOSED_N - 1].active26;

  const agPerKamNov = Math.round((novAgencies27 * (1 - noKamShare * 0.7)) / activeKamsNov);
  const agPerKamNovLY = Math.round((novAgencies26 * (1 - noKamShare * 0.72)) / activeKamsNovLY);
  const gbPerKamNov = (novGB27 * (1 - noKamShare)) / activeKamsNov;
  const gbPerKamNovLY = (novGB26 * (1 - (noKamShare + 0.008))) / activeKamsNovLY;

  const kamMonthly = MONTHS.map((m, idx) => {
    const kCount = Math.max(3, Math.round(activeKamsNov * (0.94 + idx * 0.008)));
    const agPerK = Math.round((agenciesMonthly[idx].active27 * (1 - noKamShare * 0.7)) / kCount);
    const gbPerK = (countrySeries.gb27[idx] * (1 - noKamShare)) / kCount;
    const gbPerK_LY = (countrySeries.gb26[idx] * (1 - (noKamShare + 0.008))) / Math.max(3, kCount - 4);
    return {
      month: m.label,
      isRR: m.isRR,
      kamsCount: kCount,
      agPerKam: agPerK,
      gbPerKam: gbPerK,
      gbPerKamLY: gbPerK_LY,
    };
  });

  const sumDirGB = fallbackKams.reduce((s, k) => s + k.baseGB, 0);
  const kamPortfolioPool = activeRow.gb27 * (1 - noKamShare);
  const kamRows = fallbackKams.map((k) => {
    const gb = (k.baseGB / sumDirGB) * kamPortfolioPool;
    const ags = Math.max(18, Math.round(k.baseAg * (selectedCountry === 'Total' ? 1 : Math.max(0.45, scale * 2.4))));
    return {
      kam: k.name,
      country: k.country,
      mainAgency: k.mainAgency,
      agencies: ags,
      gb27: gb,
      share: gb / activeRow.gb27,
      gbPerAgency: gb / ags,
      yoy: k.yoy + yoyBias * 0.35,
      isNoKam: false,
    };
  });

  const noKamAgencies = Math.max(45, Math.round(activeAgenciesYTD * 0.318));
  const noKamGB = activeRow.gb27 * noKamShare;
  kamRows.push({
    kam: 'SIN KAM',
    country: selectedCountry,
    mainAgency: 'Agencias cola larga autogestión web',
    agencies: noKamAgencies,
    gb27: noKamGB,
    share: noKamShare,
    gbPerAgency: noKamGB / noKamAgencies,
    yoy: activeRow.yoyGB - 0.055,
    isNoKam: true,
  });

  // --------------------------------------------------------------------------
  // TAB 6: COMISIONES A AGENCIAS
  // --------------------------------------------------------------------------
  const commRateYTD = selectedCountry === 'Brasil' ? 0.0865 : selectedCountry === 'Chile' ? 0.0795 : 0.0840;
  const commRateLY = commRateYTD - 0.0009;
  const commTotal27 = activeRow.gb27 * commRateYTD;
  const commTotal26 = activeRow.gb26 * commRateLY;
  const commYoY = calcYoY(commTotal27, commTotal26);
  const commissionedAgencies = Math.round(activeAgenciesYTD * 0.915);
  const top10CommSum = top60Agencies.slice(0, 10).reduce((s, a) => s + a.commUSD, 0);
  const top10CommShare = Math.min(0.68, top10CommSum / Math.max(1, commTotal27));

  const commissionsMonthly = MONTHS.map((m, idx) => {
    const rateM = commRateYTD + Math.sin(idx * 0.9) * 0.0018;
    const usdM = countrySeries.gb27[idx] * rateM;
    return {
      month: m.label,
      isRR: m.isRR,
      commUSD: usdM,
      commPct: Number((rateM * 100).toFixed(2)),
    };
  });

  return {
    tab2: {
      activeAgenciesYTD,
      activeAgenciesYoY,
      pareto80Count,
      paretoPctBase,
      agenciesMonthly,
      paretoCurve,
      top8Agencies,
      top8Colors,
      top8Monthly,
      top60Agencies,
    },
    tab3: {
      paymentsYTD,
      paymentsMonthly100,
      installmentsData,
    },
    tab4: {
      productsYTD,
      productsMonthly,
      productDetails,
    },
    tab5: {
      kpisNov: {
        activeKamsNov,
        activeKamsYoY: calcYoY(activeKamsNov, activeKamsNovLY),
        activeKamsNovLY,
        agPerKamNov,
        agPerKamYoY: calcYoY(agPerKamNov, agPerKamNovLY),
        agPerKamNovLY,
        gbPerKamNov,
        gbPerKamYoY: calcYoY(gbPerKamNov, gbPerKamNovLY),
        gbPerKamNovLY,
        noKamShare,
        noKamShareLY: noKamShare + 0.008,
      },
      kamMonthly,
      kamRows,
    },
    tab6: {
      kpis: {
        commTotal27,
        commTotal26,
        commYoY,
        commRateYTD,
        commRateLY,
        commissionedAgencies,
        commissionedYoY: activeAgenciesYoY - 0.005,
        top10CommShare,
      },
      commissionsMonthly,
      scatterAgencies: top60Agencies.map((a) => ({
        name: a.name,
        kam: a.kam,
        gbM: Number((a.gb27 / 1e6).toFixed(2)),
        commPct: a.commPct,
        commUSD: a.commUSD,
        yoy: a.yoy,
      })),
      top60Agencies,
    },
  };
};

// ----------------------------------------------------------------------------
// PESTAÑAS 2 A 6 CON DATA REAL (GET <base>/html-world/data · ver HTML_WORLD_DATA.md §5)
// Agencias, KAMs, Top productos, cuotas y medios de pago: html_world.json (fecha de reconocimiento, canal HTML).
// Mix por producto y comisiones: P&L contable. Nada se completa con mock: si falta un dato, la pestaña lo dice.
// ----------------------------------------------------------------------------
const LIVE_PALETTE = ['#6366f1', '#10b981', '#f59e0b', '#06b6d4', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316', '#64748b', '#84cc16', '#e11d48', '#0ea5e9'];
const TOP8_COLORS = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316'];
const PRODUCT_LABELS = {
  hotels: 'Hoteles', flights: 'Vuelos', 'packages general': 'Paquetes', 'dest. serv.': 'Servicios en destino',
  cars: 'Autos', insurance: 'Seguros', 'vacation rentals': 'Alquileres temporarios', corporate: 'Corporate',
};
const CUOTAS_ORDER = ['1 pago', '3x', '6x', '9-10x', '12x', 'Otras', 's/d'];
// Meses cerrados de html_world (el server suma el YTD de agencias con ese corte); si no viene, el del P&L.
const agClosedN = () => (LIVE_TABS && LIVE_TABS.agenciasMeta && LIVE_TABS.agenciasMeta.cerrados) || CLOSED_N;
const ytdN = (arr, n) => (Array.isArray(arr) ? arr.slice(0, n).reduce((s, v) => s + (Number(v) || 0), 0) : 0);
const shareOf = (a, b) => (b > 0 ? a / b : null);
const numOrNull = (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
// FVM / OC estimado por agencia y KAM (html_world.json): null → '–'
const fmtUsdN = (v) => (v === null || v === undefined || Number.isNaN(v) ? '–' : formatUSD(v));
const OC_EST_TIP = 'OC estimado: OC contable HTML del mes × país (P&L) × share de FVM de la agencia en ese mes × país (por GB si el FVM del mes × país es ≤ 0). El contable no abre OC por agencia; solo meses cerrados.';
const FVM_TIP = 'FVM (margen) de html_world.json: base fecha de reconocimiento, sin ajuste RG.';
const rrStartLabel = () => (CLOSED_N < 12 ? MONTHS[CLOSED_N].label : null);

const buildLiveAnalyticalTabsDataset = (pais) => {
  const L = LIVE_TABS || {};
  const nAg = agClosedN();
  const realAg = (arr, i) => (i < nAg && Array.isArray(arr) ? Number(arr[i]) || 0 : null);
  const sinDato = (txt) => ({ live: true, empty: true, reason: txt });
  const ag = L.agencias && L.agencias[pais];

  // código de agencia -> país (el Top del Total no trae país)
  const paisDe = {};
  if (L.agencias) {
    Object.entries(L.agencias).forEach(([p, a]) => {
      if (p === 'Total') return;
      (a.top || []).concat(a.comisiones || []).forEach((r) => { paisDe[r.code] = p; });
    });
  }
  const mapAg = (r, idx, total) => {
    const commUSD = -(Number(r.comision27) || 0);   // affiliates viene negativo (costo): se muestra en positivo
    return {
      rank: idx + 1, code: r.code, name: r.name || r.code, grupo: r.grupo || '', kam: r.kam || 'SIN KAM', director: r.director || '—',
      country: pais === 'Total' ? paisDe[r.code] || '—' : pais,
      gb27: r.gb27 || 0, gb26: r.gb26 || 0, yoy: calcYoY(r.gb27 || 0, r.gb26 || 0), share: shareOf(r.gb27 || 0, total),
      orders: r.ordenes27 || 0, ticket: r.ordenes27 > 0 ? r.gb27 / r.ordenes27 : null, nr27: r.nr27 || 0,
      commUSD, commRate: r.gb27 > 0 ? commUSD / r.gb27 : null, commPct: r.gb27 > 0 ? (commUSD / r.gb27) * 100 : null,
      mensual27: r.mensual27 || [],
      // FVM (reconocimiento) y OC estimado (OC contable × share de FVM): null si html_world.json no trae fvm
      fvm27: numOrNull(r.fvm27), fvm26: numOrNull(r.fvm26), fvmYoY: numOrNull(r.fvm27) !== null && numOrNull(r.fvm26) !== null ? calcYoY(r.fvm27, r.fvm26) : null,
      ocEst27: numOrNull(r.ocEst27),
    };
  };

  // ---------------- TAB 2: DEMANDA · AGENCIAS ----------------
  let tab2;
  let top60 = [];
  if (!ag) tab2 = sinDato(`El endpoint no trae agencias para ${pais}.`);
  else {
    const total = ag.gbYtd27 || 0;
    let cum = 0;
    top60 = (ag.top || []).map((r, i) => {
      const row = mapAg(r, i, total);
      cum += row.share || 0;
      return { ...row, cumShare: cum };
    });
    const top8 = top60.slice(0, 8);
    const top8Monthly = MONTHS.map((m) => {
      const row = { month: m.label, isRR: m.idx >= nAg };
      top8.forEach((a, k) => { row[`ag${k}`] = realAg(a.mensual27, m.idx); });
      return row;
    });
    const agenciesMonthly = MONTHS.map((m) => ({
      month: m.label, fullMonth: m.full, isRR: m.idx >= nAg,
      active27: realAg(ag.activas27, m.idx),
      active26: Array.isArray(ag.activas26) ? ag.activas26[m.idx] : null,
      paretoCount: null, paretoPct: null,
    }));
    const N = ag.activasYtd27 || 0;
    const n80 = (ag.pareto && ag.pareto.n80) || 0;
    // Curva con puntos reales: Top 60 acumulado, corte del 80% (n80) y total de agencias activas
    const curve = [{ agencies: 0, cumGB: 0 }];
    top60.forEach((a, i) => curve.push({ agencies: i + 1, cumGB: Number((a.cumShare * 100).toFixed(1)) }));
    if (n80 > top60.length) curve.push({ agencies: n80, cumGB: 80 });
    if (N > Math.max(n80, top60.length)) curve.push({ agencies: N, cumGB: 100 });
    tab2 = {
      live: true,
      activeAgenciesYTD: N,
      activeAgenciesLY: ag.activasYtd26 || 0,
      activeAgenciesYoY: calcYoY(N, ag.activasYtd26 || 0),
      pareto80Count: n80,
      paretoPctBase: ag.pareto ? ag.pareto.pctBase : null,
      gbYtdTotal: total,
      agenciesMonthly,
      paretoCurve: curve,
      top8Agencies: top8,
      top8Colors: TOP8_COLORS,
      top8Monthly,
      top60Agencies: top60,
      fvmYtd27: numOrNull(ag.fvmYtd27), fvmYtd26: numOrNull(ag.fvmYtd26),
      fvmYoY: numOrNull(ag.fvmYtd27) !== null && numOrNull(ag.fvmYtd26) !== null ? calcYoY(ag.fvmYtd27, ag.fvmYtd26) : null,
      ocEstYtd27: numOrNull(ag.ocEstYtd27),
      ocBase: (L.agenciasMeta && L.agenciasMeta.ocBase) || null,
    };
  }

  // ---------------- TAB 3: MEDIOS DE PAGO Y CUOTAS ----------------
  let tab3;
  const mp = L.mediosPago && L.mediosPago[pais];
  if (!mp) tab3 = sinDato(`El endpoint no trae medios de pago para ${pais}.`);
  else {
    const m27 = mp['27'] || {};
    const m26 = mp['26'] || {};
    const names = [...new Set([...Object.keys(m27), ...Object.keys(m26)])];
    const g = (blk, n, k = 'gb') => ytdN(blk[n] && blk[n][k], nAg);
    const tot27 = names.reduce((s, n) => s + g(m27, n), 0);
    const tot26 = names.reduce((s, n) => s + g(m26, n), 0);
    const paymentsYTD = names
      .map((n) => {
        const gb27 = g(m27, n);
        const gb26 = g(m26, n);
        const orders = g(m27, n, 'ordenes');
        const share = shareOf(gb27, tot27) || 0;
        const shareLY = shareOf(gb26, tot26);
        return {
          method: n, gb27, gb26, orders, ticket: orders > 0 ? gb27 / orders : null, share, shareLY,
          deltaPP: shareLY === null ? null : (share - shareLY) * 100, yoy: calcYoY(gb27, gb26),
        };
      })
      .filter((r) => r.gb27 > 0 || r.gb26 > 0)
      .sort((a, b) => b.gb27 - a.gb27 || b.gb26 - a.gb26)
      // 'Sin dato' (medio de pago no informado) va en gris neutro, fuera de la paleta
      .map((r, i) => ({ ...r, key: `mp${i}`, color: /^\s*sin\s*dato\s*$/i.test(r.method) ? '#94a3b8' : LIVE_PALETTE[i % LIVE_PALETTE.length] }));
    const paymentsMonthly100 = MONTHS.map((m) => {
      const row = { month: m.label, isRR: m.idx >= nAg };
      const tm = names.reduce((s, n) => s + ((m27[n] && m27[n].gb[m.idx]) || 0), 0);
      paymentsYTD.forEach((p) => {
        row[p.key] = m.idx < nAg && tm > 0 ? Number(((((m27[p.method] && m27[p.method].gb[m.idx]) || 0) / tm) * 100).toFixed(1)) : null;
      });
      return row;
    });
    const cu = L.cuotas && L.cuotas[pais];
    let installmentsData = null;
    if (cu) {
      const c27 = cu['27'] || {};
      const c26 = cu['26'] || {};
      const buckets = [...CUOTAS_ORDER, ...Object.keys(c27).filter((b) => !CUOTAS_ORDER.includes(b))].filter((b) => c27[b] || c26[b]);
      const ct27 = buckets.reduce((s, b) => s + g(c27, b), 0);
      const ct26 = buckets.reduce((s, b) => s + g(c26, b), 0);
      installmentsData = buckets.map((b) => ({
        tramo: b,
        gb27: g(c27, b),
        orders: g(c27, b, 'ordenes'),
        share: ct27 > 0 ? Number(((g(c27, b) / ct27) * 100).toFixed(1)) : 0,
        shareLY: ct26 > 0 ? Number(((g(c26, b) / ct26) * 100).toFixed(1)) : null,
      }));
    }
    tab3 = { live: true, paymentsYTD, paymentsMonthly100, installmentsData, totalGB: tot27 };
  }

  // ---------------- TAB 4: QUÉ VENDEMOS ----------------
  const pr = L.productos;
  let productsYTD = null;
  let productsMonthly = null;
  if (pais === 'Total' && pr && Object.keys(pr).length) {
    const rows = Object.entries(pr).map(([k, v]) => ({
      raw: k, prod: PRODUCT_LABELS[k] || k,
      gb27: sumYTD(v.gb27), gb26: sumYTD(v.gb26), orders: sumYTD(v.ord27), orders26: sumYTD(v.ord26), series: v.gb27 || [],
    }));
    const tot = rows.reduce((s, r) => s + r.gb27, 0);
    productsYTD = rows
      .filter((r) => r.gb27 !== 0 || r.gb26 !== 0)
      .sort((a, b) => b.gb27 - a.gb27)
      .map((r, i) => ({
        ...r, key: `p${i}`, color: LIVE_PALETTE[i % LIVE_PALETTE.length], share: shareOf(r.gb27, tot) || 0,
        yoy: calcYoY(r.gb27, r.gb26), gbPerOrder: r.orders > 0 ? r.gb27 / r.orders : null,
      }));
    productsMonthly = MONTHS.map((m) => {
      const row = { month: m.label, isRR: m.isRR };
      productsYTD.forEach((p) => { row[p.key] = Number(p.series[m.idx]) || 0; });
      return row;
    });
  }
  const pt = L.productosTop && L.productosTop[pais];
  // Aerolíneas: "Nombre (LA)" si el server separó código y nombre; si no (json viejo), el código solo
  const nombreTop = (r) => (r.codigo && r.nombre && r.codigo !== r.nombre ? `${r.nombre} (${r.codigo})` : r.nombre);
  const mkTop = (blk) =>
    blk && Array.isArray(blk.top)
      ? blk.top.map((r, i) => ({
          rank: i + 1, name: nombreTop(r), gb26: numOrNull(r.gb26), gb27: r.gb27 || 0, orders: r.ordenes27 || 0, orders26: numOrNull(r.ordenes26), yoy: numOrNull(r.yoy),
          ticket: r.ordenes27 > 0 ? r.gb27 / r.ordenes27 : null,
          sub: r.ordenes27 > 0 ? `Ticket ${formatUSD(r.gb27 / r.ordenes27, false)}` : '',
        }))
      : [];
  const detail = (blk) => ({ listA: mkTop(blk), listB: null, otros: blk && blk.otros ? blk.otros : null });
  const tab4 = {
    live: true,
    productsYTD,
    productsMonthly,
    productDetails: { Hoteles: detail(pt && pt.hotel), Vuelos: detail(pt && pt.aerolinea), Actividades: detail(pt && pt.actividad) },
    topAvailable: !!pt,
    // ¿En qué vendemos? (base gestión): país × producto × destino, YTD vs LY; el filtro de país lo aplica la vista
    destinos: L.destinos || null,
    // Top 25 rutas de vuelo (html_world.json tipo ruta): GB, LY, YoY y órdenes; no sumar con aerolíneas (son los mismos vuelos)
    routesTop: mkTop(L.topRutas && L.topRutas[pais]),
    routesOtros: (L.topRutas && L.topRutas[pais] && L.topRutas[pais].otros) || null,
  };

  // ---------------- TAB 5: EJECUTIVOS (KAM) ----------------
  let tab5;
  if (!ag || !Array.isArray(ag.kams)) tab5 = sinDato(`El endpoint no trae KAMs para ${pais}.`);
  else {
    const total = ag.gbYtd27 || 0;
    const totalLY = ag.kams.reduce((s, k) => s + (k.gb26 || 0), 0);
    const kamRows = ag.kams
      .map((k) => ({
        kam: k.kam || 'SIN KAM', director: k.director || '—', country: pais === 'Total' ? '' : pais,
        mainAgency: (k.top && k.top[0] && k.top[0].name) || '—', topAgencies: k.top || [],
        agencies: k.agencias || 0, gb27: k.gb27 || 0, gb26: k.gb26 || 0, share: shareOf(k.gb27 || 0, total) || 0,
        gbPerAgency: k.agencias > 0 ? k.gb27 / k.agencias : null, yoy: calcYoY(k.gb27 || 0, k.gb26 || 0),
        nr27: k.nr27 || 0, commUSD: -(k.comision27 || 0), isNoKam: (k.kam || 'SIN KAM') === 'SIN KAM',
        fvm27: numOrNull(k.fvm27), fvm26: numOrNull(k.fvm26), ocEst27: numOrNull(k.ocEst27),
      }))
      .sort((a, b) => (a.isNoKam - b.isNoKam) || b.gb27 - a.gb27);
    const withKam = kamRows.filter((k) => !k.isNoKam && k.gb27 > 0);
    const nK = withKam.length;
    const agK = withKam.reduce((s, k) => s + k.agencies, 0);
    const gbK = withKam.reduce((s, k) => s + k.gb27, 0);
    const gbK26 = withKam.reduce((s, k) => s + k.gb26, 0);
    const noKam = kamRows.find((k) => k.isNoKam);
    const byDir = {};
    kamRows.forEach((k) => {
      const d = byDir[k.director] || (byDir[k.director] = { director: k.director, kams: 0, agencies: 0, gb27: 0, gb26: 0 });
      if (!k.isNoKam && k.gb27 > 0) d.kams += 1;   // ag.kams incluye KAMs que solo vendieron en LY: no cuentan como activos
      d.agencies += k.agencies; d.gb27 += k.gb27; d.gb26 += k.gb26;
    });
    const kpis = {
      activeKams: nK,
      agPerKam: nK ? agK / nK : null,
      gbPerKam: nK ? gbK / nK : null,
      gbPerKamLY: nK ? gbK26 / nK : null,
      gbPerKamYoY: calcYoY(gbK, gbK26),
      noKamShare: shareOf(noKam ? noKam.gb27 : 0, total) || 0,
      noKamShareLY: shareOf(noKam ? noKam.gb26 : 0, totalLY),
      noKamAgencies: noKam ? noKam.agencies : 0,
    };
    // Serie mensual por KAM: agencias[pais].kamMensual = { 27: [12 x {mes, kams, agencias, agPorKam}], 26: [idem] }.
    // FY27 sale de la key 27 y LY de la key 26; solo meses cerrados (el mes abierto viene parcial). Sin dato -> null y la vista cae al YTD por KAM / director.
    const pickN = (r, names) => { for (const n of names) { const v = numOrNull(r && r[n]); if (v !== null) return v; } return null; };
    const kmRaw = ag.kamMensual && typeof ag.kamMensual === 'object' ? ag.kamMensual : {};
    const byMes = (arr) => {
      const m = {};
      (Array.isArray(arr) ? arr : []).forEach((r, pos) => { const i = pickN(r, ['mes', 'idx']) ?? pos; m[i] = r; });
      return m;
    };
    const km27 = byMes(kmRaw['27']);
    const km26 = byMes(kmRaw['26']);
    const perOf = (r) => {
      if (!r) return null;
      const per = pickN(r, ['agPorKam']);
      if (per !== null) return Math.round(per);
      const k = pickN(r, ['kams']); const a = pickN(r, ['agencias']);
      return k > 0 && a !== null ? Math.round(a / k) : null;
    };
    const kamMonthlyRows = [];
    for (let i = 0; i < Math.min(nAg, 12); i += 1) {
      const a = km27[i]; const b = km26[i];
      if (!a || pickN(a, ['kams']) === null) continue;
      kamMonthlyRows.push({
        month: MONTHS[i].label, isRR: false,
        kamsCount: pickN(a, ['kams']), kamsCountLY: pickN(b, ['kams']),
        agencias: pickN(a, ['agencias']), agenciasLY: pickN(b, ['agencias']),
        agPerKam: perOf(a), agPerKamLY: perOf(b),
      });
    }
    const kamMonthly = kamMonthlyRows.length ? kamMonthlyRows : null;
    tab5 = {
      live: true,
      kpis,
      // alias con los nombres del mock para el One Pager y el contexto del Copiloto (valores YTD, no mensuales)
      kpisNov: {
        activeKamsNov: nK, activeKamsYoY: null, agPerKamNov: kpis.agPerKam, agPerKamYoY: null,
        gbPerKamNov: kpis.gbPerKam, gbPerKamYoY: kpis.gbPerKamYoY, gbPerKamNovLY: kpis.gbPerKamLY,
        noKamShare: kpis.noKamShare, noKamShareLY: kpis.noKamShareLY,
      },
      kamMonthly,
      kamRows,
      kamChart: withKam.slice(0, 12).map((k) => ({ kam: k.kam, gb27: k.gb27, gb26: k.gb26 })),
      directorRows: Object.values(byDir).sort((a, b) => b.gb27 - a.gb27).map((d) => ({ ...d, yoy: calcYoY(d.gb27, d.gb26) })),
    };
  }

  // ---------------- TAB 6: COMISIONES ----------------
  let tab6;
  const cmAll = L.comisiones || null;
  let cm = null;
  if (cmAll) {
    if (pais === 'Total') {
      const z = () => Array(12).fill(0);
      cm = { aff27: z(), aff26: z(), gb27: z(), gb26: z() };
      Object.values(cmAll).forEach((c) => ['aff27', 'aff26', 'gb27', 'gb26'].forEach((k) => (c[k] || []).forEach((v, i) => { cm[k][i] += Number(v) || 0; })));
      if (!Object.keys(cmAll).length) cm = null;
    } else cm = cmAll[pais] || null;
  }
  if (!cm) tab6 = sinDato(`El endpoint no trae comisiones del P&L para ${pais}.`);
  else {
    const c27 = -sumYTD(cm.aff27);
    const c26 = -sumYTD(cm.aff26);
    const g27 = sumYTD(cm.gb27);
    const g26 = sumYTD(cm.gb26);
    const commissionsMonthly = MONTHS.map((m) => {
      const c = -(Number(cm.aff27[m.idx]) || 0);
      const gb = Number(cm.gb27[m.idx]) || 0;
      return { month: m.label, isRR: m.isRR, commUSD: c, commPct: gb > 0 ? Number(((c / gb) * 100).toFixed(2)) : null };
    });
    const agTotalComm = ag && Array.isArray(ag.kams) ? -ag.kams.reduce((s, k) => s + (k.comision27 || 0), 0) : null;
    const commRows = ag
      ? (ag.comisiones || [])
          .map((r, i) => mapAg(r, i, ag.gbYtd27 || 0))
          .sort((a, b) => b.commUSD - a.commUSD)
          .map((r, i) => ({ ...r, rank: i + 1 }))
      : [];
    const top10 = commRows.slice(0, 10).reduce((s, r) => s + r.commUSD, 0);
    tab6 = {
      live: true,
      kpis: {
        commTotal27: c27, commTotal26: c26, commYoY: calcYoY(c27, c26),
        commRateYTD: shareOf(c27, g27) || 0, commRateLY: shareOf(c26, g26) || 0,
        // el server manda agencias[pais].comisionadas (YTD FY27) y comisionadasLY (misma ventana FY26); si no vienen, el KPI cae a la nota "Top N"
        commissionedAgencies: numOrNull(ag && ag.comisionadas),
        commissionedYoY: numOrNull(ag && ag.comisionadas) !== null && numOrNull(ag && ag.comisionadasLY) !== null ? calcYoY(Number(ag.comisionadas), Number(ag.comisionadasLY)) : null,
        top10CommShare: agTotalComm > 0 ? top10 / agTotalComm : null,
        agencyCommTotal: agTotalComm, agencyCommRate: ag && agTotalComm !== null ? shareOf(agTotalComm, ag.gbYtd27 || 0) : null,
      },
      commissionsMonthly,
      scatterAgencies: top60
        .filter((a) => a.commPct !== null)
        .map((a) => ({ name: a.name, kam: a.kam, gbM: Number((a.gb27 / 1e6).toFixed(2)), commPct: Number(a.commPct.toFixed(2)), commUSD: a.commUSD, yoy: a.yoy })),
      top60Agencies: commRows,
    };
  }

  return { live: true, tab2, tab3, tab4, tab5, tab6 };
};

// Live (ecosystem) o demo (mock, con el aviso de DataStatusBar)
const buildAnalyticalTabsDataset = (selectedCountry, dataset) =>
  DATA_STATE.mode === 'live' ? buildLiveAnalyticalTabsDataset(selectedCountry) : buildMockAnalyticalTabsDataset(selectedCountry, dataset);

// ============================================================================
// 6. GENERADOR DE RESPUESTAS EJECUTIVAS Y PAYLOADS DE GENERATIVE UI (17 CASOS)
// ============================================================================

const buildCopilotResponse = (analysis, dataset) => {
  const { intent, slots } = analysis;
  const { marketRows, opsRgRow, totalRow, getCountrySeries } = dataset;

  const primaryMetric = slots.metrics[0] || 'gb';
  const mMeta = METRIC_META[primaryMetric] || METRIC_META.gb;
  const targetCountries =
    slots.countries.filter((c) => c !== 'Total').length > 0
      ? slots.countries.filter((c) => c !== 'Total')
      : ['Total'];
  const singleCountry = slots.countries.length === 1 ? slots.countries[0] : 'Total';

  const getRowMetric = (row, mKey) => {
    if (mKey === 'gb') return { curr: row.gb27, ly: row.gb26, yoy: row.yoyGB };
    if (mKey === 'nr') return { curr: row.nr27, ly: row.nr26, yoy: row.yoyNR };
    if (mKey === 'oc') return { curr: row.oc27, ly: row.oc26, yoy: row.yoyOC };
    if (mKey === 'ord') return { curr: row.ord27, ly: row.ord26, yoy: row.yoyOrd };
    if (mKey === 'takeRate')
      return { curr: row.takeRate, ly: row.takeRateLY, yoy: (row.takeRate ?? 0) - (row.takeRateLY ?? 0) };
    if (mKey === 'ocMargin')
      return { curr: row.ocMargin, ly: row.ocMarginLY, yoy: (row.ocMargin ?? 0) - (row.ocMarginLY ?? 0) };
    if (mKey === 'ticket') {
      const t27 = row.ord27 ? row.gb27 / row.ord27 : 0;
      const t26 = row.ord26 ? row.gb26 / row.ord26 : 0;
      return { curr: t27, ly: t26, yoy: calcYoY(t27, t26) };
    }
    return { curr: row.gb27, ly: row.gb26, yoy: row.yoyGB };
  };

  // 1. COMPARATIVA MULTI-PAÍS
  if (intent === 'MULTI_COUNTRY_COMPARE') {
    const compareList =
      targetCountries.length >= 2 && targetCountries[0] !== 'Total'
        ? targetCountries
        : ['Brasil', 'México', 'Argentina'];
    const metricsToCompare =
      slots.explicitMetrics.length >= 2
        ? slots.explicitMetrics.slice(0, 3)
        : [primaryMetric, primaryMetric === 'gb' ? 'oc' : 'gb'];

    const rows = compareList
      .map((cName) => marketRows.find((r) => r.country === cName))
      .filter(Boolean);

    const chartData = rows.map((r) => {
      const item = { name: r.country, flag: r.flag };
      metricsToCompare.forEach((mk) => {
        const vals = getRowMetric(r, mk);
        item[mk] = vals.curr;
        item[`${mk}_yoy`] = vals.yoy;
      });
      return item;
    });

    const leader = [...rows].sort(
      (a, b) => (getRowMetric(b, primaryMetric).curr ?? 0) - (getRowMetric(a, primaryMetric).curr ?? 0)
    )[0];
    const fastest = [...rows].sort(
      (a, b) => (getRowMetric(b, primaryMetric).yoy ?? -99) - (getRowMetric(a, primaryMetric).yoy ?? -99)
    )[0];

    const leaderVal = getRowMetric(leader, primaryMetric);
    const fastestVal = getRowMetric(fastest, primaryMetric);

    return {
      narrative: `Comparando **${rows.map((r) => r.country).join(' vs ')}** en YTD (${YTD_TXT}): **${
        leader.country
      }** lidera en **${mMeta.short}** con **${mMeta.format(leaderVal.curr)}** (${formatYoY(
        leaderVal.yoy
      )} YoY), mientras que **${fastest.country}** registra la mayor dinámica interanual (**${
        primaryMetric === 'takeRate' || primaryMetric === 'ocMargin'
          ? mMeta.deltaFmt(fastestVal.yoy)
          : formatYoY(fastestVal.yoy)
      }**).`,
      syncAction: {
        country: leader.country,
        metric: ['gb', 'nr', 'oc', 'ord'].includes(primaryMetric) ? primaryMetric : 'gb',
      },
      visual: {
        type: slots.chartOverride === 'table' ? 'table' : 'multi_bar',
        title: `Comparativa YTD · ${rows.map((r) => r.country).join(' vs ')}`,
        subtitle: `Métricas: ${metricsToCompare.map((m) => METRIC_META[m].short).join(' · ')}`,
        metrics: metricsToCompare,
        data: chartData,
        tableColumns: [
          { key: 'name', label: 'País', align: 'left' },
          ...metricsToCompare.flatMap((mk) => [
            {
              key: mk,
              label: METRIC_META[mk].short,
              align: 'right',
              fmt: METRIC_META[mk].format,
            },
            {
              key: `${mk}_yoy`,
              label: 'YoY',
              align: 'right',
              isYoY: mk !== 'takeRate' && mk !== 'ocMargin',
              fmt:
                mk === 'takeRate' || mk === 'ocMargin'
                  ? METRIC_META[mk].deltaFmt
                  : formatYoY,
            },
          ]),
        ],
      },
    };
  }

  // 2. PUENTE DE VARIANZA YoY (WATERFALL)
  if (intent === 'WATERFALL_VARIANCE') {
    const wfMetric = ['gb', 'nr', 'oc', 'ord'].includes(primaryMetric) ? primaryMetric : 'gb';
    const wfMeta = METRIC_META[wfMetric];
    const baseLY = getRowMetric(totalRow, wfMetric).ly;
    const finalCurr = getRowMetric(totalRow, wfMetric).curr;
    const totalDelta = finalCurr - baseLY;

    const deltas = marketRows.map((r) => {
      const m = getRowMetric(r, wfMetric);
      return { name: r.country, delta: m.curr - m.ly };
    });
    if ((wfMetric === 'nr' || wfMetric === 'oc') && !opsRgRow.na) {
      const opsDelta =
        wfMetric === 'nr'
          ? opsRgRow.nr27 - opsRgRow.nr26
          : opsRgRow.oc27 - opsRgRow.oc26;
      deltas.push({ name: 'OPS+RG', delta: opsDelta });
    }
    deltas.sort((a, b) => b.delta - a.delta);

    let running = baseLY;
    const steps = [
      {
        name: 'FY26 LY',
        base: 0,
        span: Math.max(0, baseLY),
        delta: baseLY,
        isTotal: true,
        fill: '#64748b',
      },
    ];
    deltas.forEach((d) => {
      const next = running + d.delta;
      const low = Math.min(running, next);
      const high = Math.max(running, next);
      steps.push({
        name: d.name,
        base: Math.max(0, low),
        span: Math.max(0.01, high - low),
        delta: d.delta,
        isTotal: false,
        fill: d.delta >= 0 ? '#10b981' : '#f43f5e',
      });
      running = next;
    });
    steps.push({
      name: 'FY27 YTD',
      base: 0,
      span: Math.max(0, finalCurr),
      delta: finalCurr,
      isTotal: true,
      fill: '#6366f1',
    });

    const topDriver = deltas[0];
    const topShare = totalDelta !== 0 ? (topDriver.delta / totalDelta) * 100 : 0;

    return {
      narrative: `El crecimiento interanual de **${wfMeta.short}** YTD es de **${wfMeta.deltaFmt(
        totalDelta
      )}** (pasando de **${wfMeta.format(baseLY)}** en FY26 a **${wfMeta.format(
        finalCurr
      )}** en FY27). **${topDriver.name}** es el principal motor del puente aportando **${wfMeta.deltaFmt(
        topDriver.delta
      )}** (${topShare.toFixed(1)}% de la variación neta).`,
      syncAction: { country: 'Total', metric: wfMetric },
      visual: {
        type: slots.chartOverride === 'table' ? 'table' : 'waterfall',
        title: `Puente YoY (Waterfall) · ${wfMeta.short} YTD`,
        subtitle: `Variación neta: ${wfMeta.deltaFmt(totalDelta)} (${formatYoY(
          calcYoY(finalCurr, baseLY)
        )})`,
        metric: wfMetric,
        data: steps,
        tableColumns: [
          { key: 'name', label: 'Tramo / País', align: 'left' },
          {
            key: 'delta',
            label: `Impacto ${wfMeta.short}`,
            align: 'right',
            fmt: (v, row) => (row?.isTotal ? wfMeta.format(v) : wfMeta.deltaFmt(v)),
          },
        ],
      },
    };
  }

  // 3. ALERTAS, RIESGOS Y CAÍDAS
  if (intent === 'ANOMALY_ALERTS') {
    const anomalies = marketRows
      .filter((r) => r.oc27 < 0 || (r.yoyGB ?? 0) < 0 || (r.yoyOC ?? 0) < 0)
      .map((r) => {
        const reasons = [];
        if (r.oc27 < 0) reasons.push(`OC negativo (${formatUSD(r.oc27)})`);
        if ((r.yoyGB ?? 0) < 0) reasons.push(`Caída GB (${formatYoY(r.yoyGB)})`);
        else if ((r.yoyOC ?? 0) < 0) reasons.push(`Caída OC (${formatYoY(r.yoyOC)})`);
        return {
          name: `${r.flag} ${r.country}`,
          country: r.country,
          gb: r.gb27,
          yoyGB: r.yoyGB,
          oc: r.oc27,
          ocMargin: r.ocMargin,
          diagnosis: reasons.join(' · '),
        };
      });

    return {
      narrative: `Detecté **${anomalies.length} focos de atención** en YTD (${YTD_TXT}): **Chile** muestra retracción de volumen (**${formatYoY(
        marketRows.find((r) => r.country === 'Chile')?.yoyGB
      )}** en GB y **-42.9%** en OC), **Perú** crece en ventas pero entró en **OC negativo (-$140K)** por costos comerciales/cuotas, y **Otros** acumula **-$520K** de OC (más **-$1.4M** de ajustes centrales en **OPS + RG**).`,
      syncAction: { country: 'Chile', metric: 'oc' },
      visual: {
        type: 'table',
        isAlert: true,
        title: 'Semáforo de Alertas Financieras · YTD FY27',
        subtitle: 'Mercados con OC negativo o contracción interanual (YoY < 0%)',
        data: [
          ...anomalies,
          ...(opsRgRow.na
            ? []
            : [
                {
                  name: '🏢 OPS + RG',
                  country: 'Total',
                  gb: 0,
                  yoyGB: null,
                  oc: opsRgRow.oc27,
                  ocMargin: null,
                  diagnosis: `Ajuste central (${formatUSD(opsRgRow.oc27)})`,
                },
              ]),
        ],
        tableColumns: [
          { key: 'name', label: 'Mercado', align: 'left' },
          { key: 'gb', label: 'GB YTD', align: 'right', fmt: (v) => (v ? formatUSD(v) : '–') },
          { key: 'oc', label: 'OC YTD', align: 'right', fmt: formatUSD, highlightNeg: true },
          { key: 'diagnosis', label: 'Diagnóstico', align: 'right' },
        ],
      },
    };
  }

  // 4. PROYECCIÓN RUN RATE & PACING FY27
  if (intent === 'RUN_RATE_PROJECTION') {
    const target = singleCountry;
    const ser = getCountrySeries(target);
    const mKey = ['gb', 'nr', 'oc', 'ord'].includes(primaryMetric) ? primaryMetric : 'gb';
    const meta = METRIC_META[mKey];

    const arr27 = ser[`${mKey}27`];
    const arr26 = ser[`${mKey}26`];
    const ytd27 = sumYTD(arr27);
    const rr27 = sumRR(arr27);
    const fy27 = ytd27 + rr27;
    const fy26 = sumFY(arr26);
    const fyYoY = calcYoY(fy27, fy26);
    const ytdShare = fy27 !== 0 ? (ytd27 / fy27) * 100 : 0;

    return {
      narrative: `Para **${target}**, proyectamos cerrar el ejercicio completo **FY27 (Abr–Mar)** en **${meta.format(
        fy27
      )}** de **${meta.short}** (**${formatYoY(fyYoY)}** vs FY26 completo de ${meta.format(
        fy26
      )}). Ya ejecutamos **${meta.format(ytd27)}** en YTD Real (${ytdShare.toFixed(
        1
      )}% del año) y restan **${meta.format(rr27)}** en el **Run Rate (${RR_TXT})** a un ritmo promedio de **${meta.format(
        rr27 / 4
      )}/mes**.`,
      syncAction: { country: target, metric: mKey },
      visual: {
        type: slots.chartOverride === 'table' ? 'table' : 'pacing',
        title: `Pacing Full-Year FY27 · ${target} (${meta.short})`,
        subtitle: `YTD Real (${YTD_TXT}) + Run Rate Proyectado (${RR_TXT})`,
        metric: mKey,
        pacingStats: {
          ytd27,
          rr27,
          fy27,
          fy26,
          fyYoY,
          ytdShare,
          avgMonthlyReal: ytd27 / 8,
          avgMonthlyRR: rr27 / 4,
        },
        data: [
          { tramo: `YTD Real (${YTD_TXT})`, fy27: ytd27, ly: sumYTD(arr26), share: ytdShare / 100 },
          { tramo: `Run Rate (${RR_TXT})`, fy27: rr27, ly: sumRR(arr26), share: 1 - ytdShare / 100 },
          { tramo: 'Full Year FY27 Est.', fy27, ly: fy26, share: 1 },
        ],
        tableColumns: [
          { key: 'tramo', label: 'Período', align: 'left' },
          { key: 'fy27', label: 'FY27', align: 'right', fmt: meta.format },
          { key: 'ly', label: 'FY26 (LY)', align: 'right', fmt: meta.format },
          { key: 'share', label: '% Año', align: 'right', fmt: (v) => formatPct(v, 1) },
        ],
      },
    };
  }

  // 5. MIX Y PARTICIPACIÓN DE MERCADO (DONUT / PARETO)
  if (intent === 'SHARE_MIX_CONTRIBUTION') {
    const shareMetric = ['gb', 'nr', 'ord'].includes(primaryMetric) ? primaryMetric : 'gb';
    const meta = METRIC_META[shareMetric];
    const totalBase = marketRows.reduce(
      (acc, r) => acc + Math.max(0, getRowMetric(r, shareMetric).curr),
      0
    );

    let cum = 0;
    const shareData = [...marketRows]
      .sort((a, b) => getRowMetric(b, shareMetric).curr - getRowMetric(a, shareMetric).curr)
      .map((r) => {
        const val = Math.max(0, getRowMetric(r, shareMetric).curr);
        const sh = totalBase ? val / totalBase : 0;
        cum += sh;
        return {
          name: r.country,
          flag: r.flag,
          value: val,
          share: sh,
          cumShare: cum,
          color: COUNTRY_COLORS[r.country] || '#6366f1',
        };
      });

    const top2Share = (shareData[0]?.share || 0) + (shareData[1]?.share || 0);
    const top3Share = top2Share + (shareData[2]?.share || 0);

    return {
      narrative: `En **${meta.short} YTD**, los 3 mercados principales (**${shareData[0].name}**, **${
        shareData[1].name
      }** y **${shareData[2].name}**) concentran el **${formatPct(
        top3Share
      )}** del volumen regional. Solo **${shareData[0].name}** explica el **${formatPct(
        shareData[0].share
      )}** (${meta.format(shareData[0].value)}).`,
      syncAction: { country: 'Total', metric: shareMetric },
      visual: {
        type: slots.chartOverride === 'table' ? 'table' : 'donut',
        title: `Participación por Mercado · ${meta.short} YTD`,
        subtitle: `Top 2 concentra ${formatPct(top2Share)} · Top 3 concentra ${formatPct(top3Share)}`,
        metric: shareMetric,
        data: shareData,
        tableColumns: [
          { key: 'name', label: 'País', align: 'left' },
          { key: 'value', label: meta.short, align: 'right', fmt: meta.format },
          { key: 'share', label: 'Share', align: 'right', fmt: (v) => formatPct(v, 1) },
          { key: 'cumShare', label: 'Acum.', align: 'right', fmt: (v) => formatPct(v, 1) },
        ],
      },
    };
  }

  // 6. MATRIZ DE EFICIENCIA (SCATTER TAKE RATE vs MARGEN OC/NR)
  if (intent === 'EFFICIENCY_MATRIX') {
    const scatterData = marketRows.map((r) => ({
      name: r.country,
      flag: r.flag,
      takeRatePct: Number(((r.takeRate || 0) * 100).toFixed(2)),
      ocMarginPct: Number(((r.ocMargin || 0) * 100).toFixed(2)),
      gbM: Number((r.gb27 / 1e6).toFixed(1)),
      ticket: r.ord27 ? r.gb27 / r.ord27 : 0,
      color: COUNTRY_COLORS[r.country] || '#6366f1',
    }));

    const bestEfficiency = [...scatterData].sort((a, b) => b.ocMarginPct - a.ocMarginPct)[0];
    const bestTake = [...scatterData].sort((a, b) => b.takeRatePct - a.takeRatePct)[0];

    return {
      narrative: `En la **Matriz de Eficiencia YTD**, **${bestTake.name}** captura el mayor Take Rate (**${bestTake.takeRatePct.toFixed(
        1
      )}%** NR/GB), mientras que **${bestEfficiency.name}** logra la mejor conversión de ingreso a contribución (**${bestEfficiency.ocMarginPct.toFixed(
        1
      )}%** OC/NR). **Perú** (-9.1% OC/NR) y **Otros** (-49.1% OC/NR) quedan debajo de la línea de equilibrio.`,
      syncAction: { country: bestEfficiency.name, metric: 'oc' },
      visual: {
        type: slots.chartOverride === 'table' ? 'table' : 'scatter',
        title: 'Matriz de Eficiencia · Take Rate vs Margen OC/NR',
        subtitle: 'Tamaño de burbuja = GB YTD ($M) · Líneas guía = Promedio Total B2B',
        avgX: Number(((totalRow.takeRate || 0) * 100).toFixed(2)),
        avgY: Number(((totalRow.ocMargin || 0) * 100).toFixed(2)),
        data: scatterData,
        tableColumns: [
          { key: 'name', label: 'País', align: 'left' },
          { key: 'takeRatePct', label: 'NR/GB', align: 'right', fmt: (v) => `${v.toFixed(1)}%` },
          { key: 'ocMarginPct', label: 'OC/NR', align: 'right', fmt: (v) => `${v.toFixed(1)}%` },
          { key: 'ticket', label: 'Ticket', align: 'right', fmt: (v) => formatUSD(v, false) },
        ],
      },
    };
  }

  // 7. SIMULADOR DE SENSIBILIDAD (WHAT-IF INTERACTIVO)
  if (intent === 'WHAT_IF_SIMULATOR') {
    const simCountry = singleCountry;
    const baseRow =
      simCountry === 'Total'
        ? totalRow
        : marketRows.find((r) => r.country === simCountry) || totalRow;
    const initShock =
      slots.shockPct !== null ? slots.shockPct : slots.shockIsPP ? 1.5 : 10;
    const simMode =
      slots.shockIsPP || primaryMetric === 'takeRate' ? 'takeRatePP' : 'gbPct';

    const deltaGB =
      simMode === 'gbPct' ? baseRow.gb27 * (initShock / 100) : 0;
    const newGB = baseRow.gb27 + deltaGB;
    const newTakeRate =
      simMode === 'takeRatePP'
        ? (baseRow.takeRate || 0) + initShock / 100
        : baseRow.takeRate || 0;
    const newNR = newGB * newTakeRate;
    const marginalFlowThrough = simMode === 'takeRatePP' ? 0.85 : Math.max(0.28, baseRow.ocMargin || 0.3);
    const deltaNR = newNR - baseRow.nr27;
    const newOC = baseRow.oc27 + deltaNR * marginalFlowThrough;

    return {
      narrative:
        simMode === 'takeRatePP'
          ? `Simulando **${initShock >= 0 ? '+' : ''}${initShock} pp de Take Rate** en **${simCountry}** sobre el volumen YTD actual: los **Net Revenues** pasarían a **${formatUSD(
              newNR
            )}** (${formatDeltaUSD(deltaNR)}) y el **OC** subiría a **${formatUSD(
              newOC
            )}** (**${formatDeltaUSD(newOC - baseRow.oc27)}**). Podés mover el slider abajo para probar otros valores en vivo.`
          : `Simulando un shock de **${initShock >= 0 ? '+' : ''}${initShock}% en GB** para **${simCountry}** YTD: la facturación alcanzaría **${formatUSD(
              newGB
            )}** (${formatDeltaUSD(deltaGB)}), generando **${formatUSD(
              newNR
            )}** de NR y llevando el **OC** a **${formatUSD(newOC)}** (**${formatDeltaUSD(
              newOC - baseRow.oc27
            )}**). Ajustá el slider interactivo para explorar escenarios.`,
      syncAction: { country: simCountry, metric: 'gb' },
      visual: {
        type: 'what_if',
        title: `Simulador What-If · ${simCountry} (YTD)`,
        subtitle:
          simMode === 'takeRatePP'
            ? 'Sensibilidad a cambios en Take Rate (puntos porcentuales)'
            : 'Sensibilidad a variación de volumen Gross Bookings (%)',
        simConfig: {
          country: simCountry,
          mode: simMode,
          initialShock: initShock,
          baseGB: baseRow.gb27,
          baseNR: baseRow.nr27,
          baseOC: baseRow.oc27,
          baseTakeRate: baseRow.takeRate || 0.116,
          flowThrough: marginalFlowThrough,
        },
      },
    };
  }

  // 8. RANKING DE MERCADOS
  if (intent === 'MARKET_RANKING') {
    const rankByYoY = /\b(crec|yoy|caid)\b/.test(
      analysis.telemetry.stems.join(' ')
    );
    const sorted = [...marketRows].sort((a, b) => {
      const ma = getRowMetric(a, primaryMetric);
      const mb = getRowMetric(b, primaryMetric);
      const va = rankByYoY ? ma.yoy ?? -999 : ma.curr ?? -999;
      const vb = rankByYoY ? mb.yoy ?? -999 : mb.curr ?? -999;
      return slots.sortDir === 'asc' ? va - vb : vb - va;
    });

    const sliced = slots.limit ? sorted.slice(0, slots.limit) : sorted;
    const chartData = sliced.map((r, i) => {
      const mv = getRowMetric(r, primaryMetric);
      return {
        rank: `#${i + 1}`,
        name: r.country,
        flag: r.flag,
        [primaryMetric]: mv.curr,
        yoy: mv.yoy,
        share: totalRow.gb27 ? r.gb27 / totalRow.gb27 : 0,
      };
    });

    const topOne = chartData[0];

    return {
      narrative: `En el ranking de mercados por **${
        rankByYoY ? `variación YoY de ${mMeta.short}` : mMeta.short
      }** (${slots.sortDir === 'asc' ? 'menor a mayor / Bottom' : 'mayor a menor / Top'}), **${
        topOne.name
      }** ocupa el puesto **#1** con **${mMeta.format(topOne[primaryMetric])}** (${
        primaryMetric === 'takeRate' || primaryMetric === 'ocMargin'
          ? mMeta.deltaFmt(topOne.yoy)
          : formatYoY(topOne.yoy)
      } vs LY).`,
      syncAction: {
        country: topOne.name,
        metric: ['gb', 'nr', 'oc', 'ord'].includes(primaryMetric) ? primaryMetric : 'gb',
      },
      visual: {
        type: slots.chartOverride === 'bar' ? 'multi_bar' : 'table',
        title: `Ranking de Mercados · ${mMeta.short} YTD`,
        subtitle: rankByYoY ? 'Ordenado por variación interanual YoY' : 'Ordenado por magnitud YTD',
        metrics: [primaryMetric],
        data: chartData,
        tableColumns: [
          { key: 'rank', label: '#', align: 'left' },
          { key: 'name', label: 'País', align: 'left' },
          { key: primaryMetric, label: mMeta.short, align: 'right', fmt: mMeta.format },
          {
            key: 'yoy',
            label: 'vs LY',
            align: 'right',
            isYoY: primaryMetric !== 'takeRate' && primaryMetric !== 'ocMargin',
            fmt:
              primaryMetric === 'takeRate' || primaryMetric === 'ocMargin'
                ? mMeta.deltaFmt
                : formatYoY,
          },
        ],
      },
    };
  }

  // 8-B. EMBUDO DE CONVERSIÓN P&L (GB -> NR -> OC)
  if (intent === 'PNL_CONVERSION_FUNNEL') {
    const target = singleCountry;
    const row =
      target === 'Total'
        ? totalRow
        : marketRows.find((r) => r.country === target) || totalRow;
    const varCosts = row.nr27 - row.oc27;
    const ocOverGB = row.gb27 ? row.oc27 / row.gb27 : 0;

    const funnelSteps = [
      { stage: '1. Gross Bookings (GB)', amount: row.gb27, pctGB: 1, yoy: row.yoyGB, fill: '#6366f1' },
      { stage: '2. Net Revenues (NR)', amount: row.nr27, pctGB: row.takeRate, yoy: row.yoyNR, fill: '#06b6d4' },
      { stage: '3. Costos Var. Directos', amount: -varCosts, pctGB: row.gb27 ? -varCosts / row.gb27 : 0, yoy: null, fill: '#f59e0b' },
      { stage: '4. Operating Contrib. (OC)', amount: row.oc27, pctGB: ocOverGB, yoy: row.yoyOC, fill: row.oc27 >= 0 ? '#10b981' : '#f43f5e' },
    ];

    return {
      narrative: `Embudo P&L de **${target}** YTD: de **${formatUSD(row.gb27)}** en GB, Despegar captura **${formatUSD(
        row.nr27
      )}** en NR (Take Rate **${formatPct(row.takeRate)}**). Descontando **${formatUSD(
        varCosts
      )}** de costos variables operativos, quedan **${formatUSD(row.oc27)}** de OC (**${formatPct(
        row.ocMargin
      )}** sobre NR, equivalente a **${(ocOverGB * 100).toFixed(2)}%** sobre GB).`,
      syncAction: { country: target, metric: 'oc' },
      visual: {
        type: slots.chartOverride === 'table' ? 'table' : 'multi_bar',
        title: `Embudo de Conversión P&L · ${target} (YTD)`,
        subtitle: `Take Rate: ${formatPct(row.takeRate)} · Margen OC/NR: ${formatPct(row.ocMargin)}`,
        metrics: ['amount'],
        customMetricMeta: { amount: { short: 'USD', format: formatUSD, color: '#6366f1' } },
        data: funnelSteps.map((s) => ({
          name: s.stage.replace(/^\d+\.\s*/, '').split(' (')[0],
          stage: s.stage,
          amount: s.amount,
          pctGB: s.pctGB,
          yoy: s.yoy,
        })),
        tableColumns: [
          { key: 'stage', label: 'Línea P&L', align: 'left' },
          { key: 'amount', label: 'USD YTD', align: 'right', fmt: formatUSD, highlightNeg: true },
          { key: 'pctGB', label: '% s/GB', align: 'right', fmt: (v) => formatPct(v, 2) },
          { key: 'yoy', label: 'YoY', align: 'right', isYoY: true, fmt: formatYoY },
        ],
      },
    };
  }

  // 8-C. ANÁLISIS DE TICKET PROMEDIO (AOV = GB / ORDEN) Y ELASTICIDAD
  if (intent === 'TICKET_AOV_ANALYSIS') {
    const tktRows = marketRows
      .map((r) => {
        const t27 = r.ord27 ? r.gb27 / r.ord27 : 0;
        const t26 = r.ord26 ? r.gb26 / r.ord26 : 0;
        return {
          name: r.country,
          flag: r.flag,
          ticket: t27,
          ticketLY: t26,
          yoyTkt: calcYoY(t27, t26),
          yoyOrd: r.yoyOrd,
          gb: r.gb27,
        };
      })
      .sort((a, b) => b.ticket - a.ticket);

    const totTkt27 = totalRow.ord27 ? totalRow.gb27 / totalRow.ord27 : 0;
    const totTkt26 = totalRow.ord26 ? totalRow.gb26 / totalRow.ord26 : 0;
    const totTktYoY = calcYoY(totTkt27, totTkt26);
    const highest = tktRows[0];
    const fastestTkt = [...tktRows].sort((a, b) => (b.yoyTkt ?? -9) - (a.yoyTkt ?? -9))[0];

    return {
      narrative: `El **Ticket Promedio (GB/Orden)** consolidado B2B HTML es de **${formatUSD(
        totTkt27,
        false
      )}** (**${formatYoY(totTktYoY)}** vs ${formatUSD(
        totTkt26,
        false
      )} LY), combinando **${formatYoY(totalRow.yoyOrd)}** en cantidad de órdenes. **${
        highest.name
      }** registra el ticket más alto (**${formatUSD(highest.ticket, false)}**) y **${
        fastestTkt.name
      }** la mayor expansión de ticket (**${formatYoY(fastestTkt.yoyTkt)}**).`,
      syncAction: { country: highest.name, metric: 'ord' },
      visual: {
        type: slots.chartOverride === 'bar' ? 'multi_bar' : 'table',
        title: 'Ticket Promedio (GB/Orden) y Elasticidad por País',
        subtitle: `Total B2B: ${formatUSD(totTkt27, false)} (${formatYoY(totTktYoY)} YoY)`,
        metrics: ['ticket'],
        data: tktRows,
        tableColumns: [
          { key: 'name', label: 'País', align: 'left' },
          { key: 'ticket', label: 'Ticket FY27', align: 'right', fmt: (v) => formatUSD(v, false) },
          { key: 'yoyTkt', label: 'YoY Tkt', align: 'right', isYoY: true, fmt: formatYoY },
          { key: 'yoyOrd', label: 'YoY Órd.', align: 'right', isYoY: true, fmt: formatYoY },
        ],
      },
    };
  }

  // 8-D. CONSULTA PUNTUAL / DATO RÁPIDO KPI ("cto es el tr de co", "delta oc tot")
  if (intent === 'QUICK_KPI_FACT') {
    const target = slots.mentionsOpsRg ? 'OPS + RG' : singleCountry;
    if (slots.mentionsOpsRg && opsRgRow.na) {
      return {
        narrative: 'OPS + RG: s/d. El P&L contable del canal HTML que alimenta este tablero no trae el bloque de ajustes centrales.',
        syncAction: { country: 'Total', metric: 'oc' },
        visual: null,
      };
    }
    if (slots.mentionsOpsRg) {
      return {
        narrative: `Los ajustes centrales **OPS + RG** en YTD (${YTD_TXT}) no tienen GB asignado e impactan con **${formatUSD(
          opsRgRow.nr27
        )}** en Net Revenues (LY ${formatUSD(opsRgRow.nr26)}) y **${formatUSD(
          opsRgRow.oc27
        )}** en Operating Contribution (LY ${formatUSD(opsRgRow.oc26)}, Δ ${formatDeltaUSD(
          opsRgRow.oc27 - opsRgRow.oc26
        )}).`,
        syncAction: { country: 'Total', metric: 'oc' },
        visual: null,
      };
    }

    const row =
      target === 'Total'
        ? totalRow
        : marketRows.find((r) => r.country === target) || totalRow;
    const mv = getRowMetric(row, primaryMetric);
    const isRate = primaryMetric === 'takeRate' || primaryMetric === 'ocMargin';
    const deltaVal = mv.curr - mv.ly;

    return {
      narrative: `Dato exacto **${mMeta.label}** en **${target}** (YTD ${YTD_TXT}): **${mMeta.format(
        mv.curr
      )}** vs **${mMeta.format(mv.ly)}** en FY26 (**${
        isRate ? mMeta.deltaFmt(deltaVal) : `${formatYoY(mv.yoy)} YoY · Δ ${mMeta.deltaFmt(deltaVal)}`
      }**).`,
      syncAction: {
        country: target,
        metric: ['gb', 'nr', 'oc', 'ord'].includes(primaryMetric) ? primaryMetric : 'gb',
      },
      visual: {
        type: 'scorecard',
        title: `KPI Puntual · ${row.flag || '🌎'} ${target} — ${mMeta.short}`,
        subtitle: `Fuente auditada: The Hub · YTD ${YTD_TXT} FY27`,
        kpis: [
          { label: `${mMeta.short} FY27 YTD`, val: mMeta.format(mv.curr), sub: `LY: ${mMeta.format(mv.ly)}`, yoy: isRate ? null : mv.yoy },
          { label: 'Variación Abs. (Δ)', val: mMeta.deltaFmt(deltaVal), sub: isRate ? `${Math.round(deltaVal * 10000)} bps` : formatYoY(mv.yoy), yoy: isRate ? null : mv.yoy, neg: deltaVal < 0 },
        ],
      },
    };
  }

  // 8-E. ADELANTO CRUZADO MULTI-PESTAÑA (PESTAÑAS 2 A 6: AGENCIAS, PAGOS, PRODUCTOS, KAMS, COMISIONES)
  if (intent === 'CROSS_TAB_PREVIEW') {
    const topic = slots.crossTabTopic || 'agencies';

    // Con data del ecosystem: mismas cifras que las pestañas 2 a 6 (nunca el mock)
    if (DATA_STATE.mode === 'live') {
      const lt = buildLiveAnalyticalTabsDataset(singleCountry);
      const where = singleCountry === 'Total' ? 'Total canal HTML' : singleCountry;
      const noData = (tabN, t) => ({
        narrative: `**[Tab ${tabN}]** ${t.reason || 'Sin dato en el ecosystem.'} No muestro cifras de ejemplo.`,
        syncAction: null,
        visual: null,
      });
      if (topic === 'agencies') {
        const t = lt.tab2;
        if (t.empty) return noData(2, t);
        return {
          narrative: `**[Tab 2 · Venta de agencias · ${where}]** En el YTD ${YTD_TXT} compraron **${t.activeAgenciesYTD.toLocaleString('es-AR')} agencias** (**${formatYoY(t.activeAgenciesYoY)}** YoY vs ${t.activeAgenciesLY.toLocaleString('es-AR')}). **${t.pareto80Count.toLocaleString('es-AR')} agencias** (**${formatPct(t.paretoPctBase)}** de la base activa) explican el **80% del GB**.`,
          syncAction: null,
          visual: {
            type: 'table',
            title: `Top agencias HTML · YTD ${YTD_TXT} · ${where}`,
            subtitle: `html_world (fecha de reconocimiento) · base activa ${t.activeAgenciesYTD.toLocaleString('es-AR')} ags · 80% GB en ${t.pareto80Count.toLocaleString('es-AR')} ags`,
            data: t.top60Agencies.slice(0, 8).map((a) => ({ name: a.name, country: a.country, gb: a.gb27, yoy: a.yoy })),
            tableColumns: [
              { key: 'name', label: 'Agencia', align: 'left' },
              { key: 'country', label: 'País', align: 'left' },
              { key: 'gb', label: 'GB YTD', align: 'right', fmt: formatUSD },
              { key: 'yoy', label: 'YoY', align: 'right', isYoY: true, fmt: formatYoY },
            ],
          },
        };
      }
      if (topic === 'payments') {
        const t = lt.tab3;
        if (t.empty) return noData(3, t);
        const top = t.paymentsYTD.slice(0, 3);
        const cuotas = t.installmentsData ? t.installmentsData.map((i) => `${i.tramo}: ${i.share.toFixed(1)}%`).join(' · ') : 'sin dato de cuotas';
        return {
          narrative: `**[Tab 3 · Medios de pago · ${where}]** ${top.map((p) => `**${p.method}** ${formatPct(p.share, 1)} del GB YTD (${formatUSD(p.gb27)}, ${p.deltaPP === null ? 's/LY' : `${p.deltaPP >= 0 ? '+' : ''}${p.deltaPP.toFixed(1)} pp`})`).join('; ')}. Cuotas (share del GB): **${cuotas}**.`,
          syncAction: null,
          visual: {
            type: 'table',
            title: `Mix de GB por medio de pago · YTD ${YTD_TXT} · ${where}`,
            subtitle: 'html_world (fecha de reconocimiento) · Δ pp vs mismo período FY26',
            data: t.paymentsYTD.map((p) => ({ method: p.method, gb: p.gb27, share: p.share, deltaPP: p.deltaPP })),
            tableColumns: [
              { key: 'method', label: 'Medio', align: 'left' },
              { key: 'gb', label: 'GB YTD', align: 'right', fmt: formatUSD },
              { key: 'share', label: 'Share', align: 'right', fmt: (v) => formatPct(v, 1) },
              { key: 'deltaPP', label: 'Δ pp', align: 'right', fmt: (v) => (v === null || v === undefined ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(1)} pp`) },
            ],
          },
        };
      }
      if (topic === 'products') {
        const t = lt.tab4;
        const pr = t.productsYTD || buildLiveAnalyticalTabsDataset('Total').tab4.productsYTD;
        if (!pr) return noData(4, { reason: 'El endpoint no trae el P&L por producto.' });
        const h = t.productDetails.Hoteles.listA[0];
        const a = t.productDetails.Vuelos.listA[0];
        return {
          narrative: `**[Tab 4 · Qué vendemos · Total canal HTML]** ${pr.slice(0, 3).map((p) => `**${p.prod}** ${formatUSD(p.gb27)} (${formatPct(p.share, 1)}, ${formatYoY(p.yoy)} YoY)`).join(', ')}.${singleCountry !== 'Total' ? ` El mix por producto del P&L llega solo para el Total.` : ''}${h ? ` Top hotel en ${where}: **${h.name}** (${formatUSD(h.gb27)}).` : ''}${a ? ` Top aerolínea: **${a.name}** (código IATA, ${formatUSD(a.gb27)}).` : ''}`,
          syncAction: null,
          visual: {
            type: 'table',
            title: `Mix de GB por producto · YTD ${YTD_TXT} · Total canal HTML`,
            subtitle: 'P&L contable · GB/orden = ticket',
            data: pr.map((p) => ({ prod: p.prod, gb: p.gb27, share: p.share, yoy: p.yoy, ticket: p.gbPerOrder })),
            tableColumns: [
              { key: 'prod', label: 'Producto', align: 'left' },
              { key: 'gb', label: 'GB YTD', align: 'right', fmt: formatUSD },
              { key: 'share', label: 'Share', align: 'right', fmt: (v) => formatPct(v, 1) },
              { key: 'yoy', label: 'YoY', align: 'right', isYoY: true, fmt: formatYoY },
              { key: 'ticket', label: 'GB/Ord', align: 'right', fmt: (v) => formatUSD(v, false) },
            ],
          },
        };
      }
      if (topic === 'kams') {
        const t = lt.tab5;
        if (t.empty) return noData(5, t);
        const k = t.kpis;
        return {
          narrative: `**[Tab 5 · Ejecutivos KAM · ${where}]** En el YTD ${YTD_TXT} hay **${k.activeKams} KAMs con venta**, con **${Math.round(k.agPerKam || 0)} agencias/KAM** y **${formatUSD(k.gbPerKam)}** de GB YTD por ejecutivo (${formatYoY(k.gbPerKamYoY)} YoY). El **${formatPct(k.noKamShare)}** del GB viene de agencias **SIN KAM** (${k.noKamAgencies} ags). Cartera = foto de hoy.`,
          syncAction: null,
          visual: {
            type: 'table',
            title: `Cartera por ejecutivo (KAM) · YTD ${YTD_TXT} · ${where}`,
            subtitle: 'html_world · KAM y director según la cartera actual',
            data: t.kamRows.slice(0, 8).map((r) => ({ kam: r.kam, agencies: r.agencies, gb: r.gb27, yoy: r.yoy })),
            tableColumns: [
              { key: 'kam', label: 'Ejecutivo KAM', align: 'left' },
              { key: 'agencies', label: 'Ags.', align: 'right', fmt: (v) => v.toLocaleString('es-AR') },
              { key: 'gb', label: 'GB YTD', align: 'right', fmt: formatUSD },
              { key: 'yoy', label: 'YoY', align: 'right', isYoY: true, fmt: formatYoY },
            ],
          },
        };
      }
      const t = lt.tab6;
      if (t.empty) return noData(6, t);
      const k = t.kpis;
      const bps = Math.round((k.commRateYTD - k.commRateLY) * 10000);
      return {
        narrative: `**[Tab 6 · Comisiones · ${where}]** En el YTD ${YTD_TXT} la comisión a agencias fue **${formatUSD(k.commTotal27)}** (**${formatYoY(k.commYoY)}** YoY), un **${(k.commRateYTD * 100).toFixed(2)}% del GB** (LY ${(k.commRateLY * 100).toFixed(2)}%, ${bps >= 0 ? '+' : ''}${bps} bps).${k.top10CommShare !== null ? ` El Top 10 de agencias concentra el **${formatPct(k.top10CommShare)}** de la comisión.` : ''} (El P&L la registra como costo negativo; acá va en positivo.)`,
        syncAction: null,
        visual: {
          type: 'scorecard',
          title: `Comisiones a agencias · YTD ${YTD_TXT} · ${where}`,
          subtitle: 'P&L contable (affiliates) · % sobre GB con 2 decimales',
          kpis: [
            { label: 'Comisión YTD', val: formatUSD(k.commTotal27), sub: `LY ${formatUSD(k.commTotal26)}`, yoy: k.commYoY },
            { label: '% Comisión / GB', val: `${(k.commRateYTD * 100).toFixed(2)}%`, sub: `LY ${(k.commRateLY * 100).toFixed(2)}% (${bps >= 0 ? '+' : ''}${bps} bps)`, yoy: null },
            { label: 'Concentración Top 10', val: k.top10CommShare === null ? '–' : formatPct(k.top10CommShare), sub: 'base agencias (html_world)', yoy: null },
          ],
        },
      };
    }

    if (topic === 'agencies') {
      const ag = CROSS_TAB_MOCK_DATA.agencies;
      return {
        narrative: `**[Adelanto Tab 2 · Venta de agencias]** En YTD compraron **${ag.activeYTD.toLocaleString(
          'es-AR'
        )} agencias activas** (**${formatYoY(ag.activeYoY)}** YoY). Por **Ley de Pareto (80/20)**, apenas **${ag.pareto80Count.toLocaleString(
          'es-AR'
        )} agencias** (**${formatPct(ag.pareto80PctBase)}** de la base activa) explican el **80% del GB** total.`,
        syncAction: null,
        visual: {
          type: 'table',
          title: 'Top Agencias Afiliadas HTML · YTD (Preview Tab 2)',
          subtitle: `Base activa: 15.120 ags · 80% GB en 3.980 ags (26.3%)`,
          data: ag.topAgencies,
          tableColumns: [
            { key: 'name', label: 'Agencia', align: 'left' },
            { key: 'country', label: 'País', align: 'left' },
            { key: 'gb', label: 'GB YTD', align: 'right', fmt: formatUSD },
            { key: 'yoy', label: 'YoY', align: 'right', isYoY: true, fmt: formatYoY },
          ],
        },
      };
    }

    if (topic === 'payments') {
      const pm = CROSS_TAB_MOCK_DATA.payments;
      const inst = CROSS_TAB_MOCK_DATA.installments;
      return {
        narrative: `**[Adelanto Tab 3 · Métodos de Pago]** **Tarjeta de Crédito** concentra el **67.0%** del GB YTD ($214.7M, **+2.4 pp** vs LY), mientras que **Transferencia / PIX** escala al **18.0%** (+1.8 pp, +26.1% YoY). En pagos con tarjeta: **${inst
          .map((i) => `${i.label}: ${formatPct(i.share, 0)}`)
          .join(' · ')}**.`,
        syncAction: null,
        visual: {
          type: 'table',
          title: 'Mix de GB por Método de Pago · YTD (Preview Tab 3)',
          subtitle: 'Cuotas TC: 1 pago (31%) · 3x (22%) · 6x (24%) · 10-12x (19%)',
          data: pm,
          tableColumns: [
            { key: 'method', label: 'Método', align: 'left' },
            { key: 'gb', label: 'GB YTD', align: 'right', fmt: formatUSD },
            { key: 'share', label: 'Share', align: 'right', fmt: (v) => formatPct(v, 1) },
            { key: 'deltaPP', label: 'Δ pp', align: 'right', fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} pp` },
          ],
        },
      };
    }

    if (topic === 'products') {
      const pr = CROSS_TAB_MOCK_DATA.products;
      return {
        narrative: `**[Adelanto Tab 4 · Qué Vendemos]** **Hoteles** es el motor principal del canal HTML con **$150.6M** (**47.0%** de share, +16.8% YoY), seguido por **Vuelos** con **$99.3M** (31.0%) y **Paquetes** con **$41.7M** (13.0%, +19.4% YoY y el ticket más alto: **$1,418**).`,
        syncAction: null,
        visual: {
          type: 'table',
          title: 'Mix de GB por Producto / Vertical · YTD (Preview Tab 4)',
          subtitle: 'Datalake Producto · Incluye GB/Orden (Ticket)',
          data: pr,
          tableColumns: [
            { key: 'prod', label: 'Producto', align: 'left' },
            { key: 'gb', label: 'GB YTD', align: 'right', fmt: formatUSD },
            { key: 'share', label: 'Share', align: 'right', fmt: (v) => formatPct(v, 1) },
            { key: 'yoy', label: 'YoY', align: 'right', isYoY: true, fmt: formatYoY },
            { key: 'ticket', label: 'GB/Ord', align: 'right', fmt: (v) => formatUSD(v, false) },
          ],
        },
      };
    }

    if (topic === 'kams') {
      const km = CROSS_TAB_MOCK_DATA.kams;
      return {
        narrative: `**[Adelanto Tab 5 · Ejecutivos KAM]** En el último mes real (Noviembre) operaron **${
          km.activeKamsNov
        } KAMs activos** con un promedio de **${km.agenciesPerKam} agencias activas/KAM** y **${formatUSD(
          km.gbPerKamNov
        )}** de GB mensual por ejecutivo. El **${formatPct(
          km.noKamShareGB
        )}** del GB proviene de agencias **SIN KAM asignado** ($45.5M YTD).`,
        syncAction: null,
        visual: {
          type: 'table',
          title: 'Cartera por Ejecutivo Comercial (KAM) · YTD (Preview Tab 5)',
          subtitle: '112 KAMs activos en Nov · 14.2% GB sin KAM asignado',
          data: km.topKams,
          tableColumns: [
            { key: 'kam', label: 'Ejecutivo KAM', align: 'left' },
            { key: 'agencies', label: 'Ags.', align: 'right', fmt: (v) => v.toLocaleString('es-AR') },
            { key: 'gb', label: 'GB YTD', align: 'right', fmt: formatUSD },
            { key: 'yoy', label: 'YoY', align: 'right', isYoY: true, fmt: formatYoY },
          ],
        },
      };
    }

    const cm = CROSS_TAB_MOCK_DATA.commissions;
    return {
      narrative: `**[Adelanto Tab 6 · Comisiones a Agencias]** En YTD FY27 Despegar pagó **${formatUSD(
        cm.totalYTD
      )}** en comisiones a **${cm.commissionedAgencies.toLocaleString(
        'es-AR'
      )} agencias comisionadas** (**${formatYoY(cm.yoy)}** YoY). Representa un **${(
        cm.pctOfGB * 100
      ).toFixed(2)}% sobre GB** (vs ${(cm.pctOfGB_LY * 100).toFixed(
        2
      )}% LY, +9 bps), y el **Top 10** de agencias concentra el **${formatPct(
        cm.top10Concentration
      )}**.`,
      syncAction: null,
      visual: {
        type: 'scorecard',
        title: 'Comisiones Pagadas a Agencias · YTD (Preview Tab 6)',
        subtitle: 'Porcentaje sobre GB expresado con 2 decimales según brief',
        kpis: [
          { label: 'Comisión YTD', val: formatUSD(cm.totalYTD), sub: 'LY $23.4M', yoy: cm.yoy },
          { label: '% Comisión / GB', val: `${(cm.pctOfGB * 100).toFixed(2)}%`, sub: `LY ${(cm.pctOfGB_LY * 100).toFixed(2)}% (+9 bps)`, yoy: null },
          { label: 'Ags. Comisionadas', val: cm.commissionedAgencies.toLocaleString('es-AR'), sub: '91.5% de activas', yoy: 0.078 },
          { label: 'Concentración Top 10', val: formatPct(cm.top10Concentration), sub: '$5.0M en Top 10', yoy: null },
        ],
      },
    };
  }

  // 9. CORTE TEMPORAL ESPECÍFICO (MESES, TRIMESTRES Q1..Q4, SEMESTRES H1..H2 Y MoM)
  if (intent === 'PERIOD_SLICE_INSPECT') {
    const target = singleCountry;
    const mKey = ['gb', 'nr', 'oc', 'ord'].includes(primaryMetric) ? primaryMetric : 'gb';
    const meta = METRIC_META[mKey];
    const ser = getCountrySeries(target);
    const arr27 = ser[`${mKey}27`];
    const arr26 = ser[`${mKey}26`];

    let selectedIndices = [];
    let sliceLabel = `YTD (${YTD_TXT})`;
    if (slots.quarter === 'H1') {
      selectedIndices = [0, 1, 2, 3, 4, 5];
      sliceLabel = 'H1 Fiscal (Abr–Sep)';
    } else if (slots.quarter === 'H2') {
      selectedIndices = [6, 7, 8, 9, 10, 11];
      sliceLabel = 'H2 Fiscal (Oct–Mar · incl. RR)';
    } else if (slots.quarter) {
      selectedIndices = MONTHS.filter((m) => m.q === slots.quarter).map((m) => m.idx);
      sliceLabel = `${slots.quarter} Fiscal (${MONTHS.filter((m) => m.q === slots.quarter)
        .map((m) => m.label)
        .join('–')})`;
    } else if (slots.monthMatches.length > 0) {
      selectedIndices = slots.monthMatches;
      sliceLabel = selectedIndices.map((i) => MONTHS[i].full).join(' vs ');
    } else {
      selectedIndices = [0, 1, 2, 3, 4, 5, 6, 7];
    }

    const sliceData = MONTHS.map((m, idx) => ({
      month: m.label,
      isRR: m.isRR,
      isHighlighted: selectedIndices.includes(idx),
      fy27: arr27[idx],
      fy26: arr26[idx],
      yoy: calcYoY(arr27[idx], arr26[idx]),
    }));

    const sumSel27 = selectedIndices.reduce((s, i) => s + arr27[i], 0);
    const sumSel26 = selectedIndices.reduce((s, i) => s + arr26[i], 0);
    const selYoY = calcYoY(sumSel27, sumSel26);

    // Mejor mes real YTD
    let bestIdx = 0;
    for (let i = 1; i < CLOSED_N; i++) {
      if (arr27[i] > arr27[bestIdx]) bestIdx = i;
    }

    const narrative =
      selectedIndices.length === 2
        ? `Comparando **${MONTHS[selectedIndices[0]].full}** (**${meta.format(
            arr27[selectedIndices[0]]
          )}**) contra **${MONTHS[selectedIndices[1]].full}** (**${meta.format(
            arr27[selectedIndices[1]]
          )}**) en **${target}**: la variación entre ambos meses es de **${formatYoY(
            calcYoY(arr27[selectedIndices[0]], arr27[selectedIndices[1]])
          )}**.`
        : `En el corte **${sliceLabel}** para **${target}**, **${meta.short}** totaliza **${meta.format(
            sumSel27
          )}** (**${formatYoY(selYoY)}** vs mismo período LY de ${meta.format(
            sumSel26
          )}). El pico mensual YTD Real es **${MONTHS[bestIdx].full}** con **${meta.format(
            arr27[bestIdx]
          )}**.`;

    return {
      narrative,
      syncAction: { country: target, metric: mKey },
      visual: {
        type: slots.chartOverride === 'table' ? 'table' : 'time_slice',
        title: `Inspección Temporal · ${target} (${meta.short})`,
        subtitle: `Foco resaltado: ${sliceLabel}`,
        metric: mKey,
        data: sliceData,
        tableColumns: [
          { key: 'month', label: 'Mes', align: 'left' },
          { key: 'fy27', label: 'FY27', align: 'right', fmt: meta.format },
          { key: 'fy26', label: 'FY26 (LY)', align: 'right', fmt: meta.format },
          { key: 'yoy', label: 'YoY', align: 'right', isYoY: true, fmt: formatYoY },
        ],
      },
    };
  }

  // 10. FICHA EJECUTIVA DE PAÍS (SCORECARD P&L)
  if (intent === 'COUNTRY_SCORECARD') {
    const target = singleCountry;
    const row =
      target === 'Total'
        ? totalRow
        : marketRows.find((r) => r.country === target) || totalRow;
    const ser = getCountrySeries(target);
    const fyGB = sumFY(ser.gb27);
    let bestMonthIdx = 0;
    for (let i = 1; i < CLOSED_N; i++) {
      if (ser.gb27[i] > ser.gb27[bestMonthIdx]) bestMonthIdx = i;
    }
    const shareGB = totalRow.gb27 ? row.gb27 / totalRow.gb27 : 1;
    const ticket = row.ord27 ? row.gb27 / row.ord27 : 0;

    return {
      narrative: `Resumen P&L de **${target}** YTD (${YTD_TXT}): acumula **${formatUSD(
        row.gb27
      )}** de GB (**${formatYoY(row.yoyGB)}** YoY, ${formatPct(
        shareGB
      )} del canal), con **${formatUSD(row.nr27)}** de NR (Take Rate **${formatPct(
        row.takeRate
      )}**) y **${formatUSD(row.oc27)}** de OC (Margen OC/NR **${formatPct(
        row.ocMargin
      )}**). Mejor mes real: **${MONTHS[bestMonthIdx].full}** (${formatUSD(
        ser.gb27[bestMonthIdx]
      )}).`,
      syncAction: { country: target, metric: 'gb' },
      visual: {
        type: 'scorecard',
        title: `Ficha P&L Ejecutiva · ${row.flag || '🌎'} ${target}`,
        subtitle: `YTD Real ${YTD_TXT} FY27 · Proyección FY Completo: ${formatUSD(fyGB)} GB`,
        kpis: [
          { label: 'GB YTD', val: formatUSD(row.gb27), sub: `LY ${formatUSD(row.gb26)}`, yoy: row.yoyGB },
          { label: 'NR YTD', val: formatUSD(row.nr27), sub: `Take Rate ${formatPct(row.takeRate)}`, yoy: row.yoyNR },
          { label: 'OC YTD', val: formatUSD(row.oc27), sub: `OC/NR ${formatPct(row.ocMargin)}`, yoy: row.yoyOC, neg: row.oc27 < 0 },
          { label: 'Órdenes YTD', val: formatOrders(row.ord27, true), sub: `Ticket ${formatUSD(ticket, false)}`, yoy: row.yoyOrd },
        ],
        data: [
          { kpi: 'Gross Bookings (GB)', fy27: formatUSD(row.gb27), ly: formatUSD(row.gb26), yoy: row.yoyGB },
          { kpi: 'Net Revenues (NR)', fy27: formatUSD(row.nr27), ly: formatUSD(row.nr26), yoy: row.yoyNR },
          { kpi: 'Operating Contrib. (OC)', fy27: formatUSD(row.oc27), ly: formatUSD(row.oc26), yoy: row.yoyOC },
          { kpi: 'Órdenes', fy27: formatOrders(row.ord27, true), ly: formatOrders(row.ord26, true), yoy: row.yoyOrd },
        ],
        tableColumns: [
          { key: 'kpi', label: 'Métrica', align: 'left' },
          { key: 'fy27', label: 'FY27 YTD', align: 'right' },
          { key: 'ly', label: 'FY26 LY', align: 'right' },
          { key: 'yoy', label: 'YoY', align: 'right', isYoY: true, fmt: formatYoY },
        ],
      },
    };
  }

  // 11. GLOSARIO Y FÓRMULAS
  if (intent === 'GLOSSARY_HELP') {
    const items = [
      { term: 'GB · Gross Bookings', def: 'Valor total bruto transaccionado por agencias HTML (USD).' },
      { term: 'NR · Net Revenues', def: 'Ingreso neto Despegar. Take Rate = NR / GB (~11.6% Total).' },
      { term: 'OC · Operating Contrib.', def: 'NR menos costos directos variables (medios de pago, fraude, atención). Margen = OC / NR.' },
      { term: 'OPS + RG', def: 'Ajustes operativos y regionales centrales sin GB asignado a un país.' },
      { term: 'Año Fiscal & Run Rate', def: `FY27 va de Abr-26 a Mar-27. ${YTD_TXT} = YTD Real; ${RR_TXT} = Run Rate proyectado.` },
    ];
    return {
      narrative:
        'Acá tenés las definiciones oficiales del **Diccionario Financiero B2B · Canal HTML** (The Hub). Podés pedirme cruces como *"puente YoY de OC"*, *"comparar Brasil y México"*, *"matriz de eficiencia"* o *"simular +12% GB en Argentina"*.',
      syncAction: null,
      visual: {
        type: 'table',
        title: 'Glosario de Métricas B2B · Canal HTML',
        subtitle: 'Fórmulas y convenciones contables FY27',
        data: items,
        tableColumns: [
          { key: 'term', label: 'Concepto', align: 'left' },
          { key: 'def', label: 'Definición / Fórmula', align: 'left' },
        ],
      },
    };
  }

  // 12. DEFAULT / MONTHLY_EVOLUTION
  const target = singleCountry;
  const mKey = ['gb', 'nr', 'oc', 'ord'].includes(primaryMetric) ? primaryMetric : 'gb';
  const meta = METRIC_META[mKey];
  const ser = getCountrySeries(target);
  const arr27 = ser[`${mKey}27`];
  const arr26 = ser[`${mKey}26`];
  const ytd27 = sumYTD(arr27);
  const ytd26 = sumYTD(arr26);

  const monthData = MONTHS.map((m, idx) => ({
    month: m.label,
    isRR: m.isRR,
    isHighlighted: !m.isRR,
    fy27: arr27[idx],
    fy26: arr26[idx],
    yoy: calcYoY(arr27[idx], arr26[idx]),
  }));

  return {
    narrative: `En **${target}**, la evolución de **${meta.short}** acumula **${meta.format(
      ytd27
    )}** en YTD Real (${YTD_TXT}), creciendo **${formatYoY(
      calcYoY(ytd27, ytd26)
    )}** contra FY26 (**${meta.deltaFmt(ytd27 - ytd26)}**). ${MONTHS[CLOSED_N - 1].full} cerró en **${meta.format(
      arr27[CLOSED_N - 1]
    )}** (${formatYoY(calcYoY(arr27[CLOSED_N - 1], arr26[CLOSED_N - 1]))} YoY).`,
    syncAction: { country: target, metric: mKey },
    visual: {
      type: slots.chartOverride === 'table' ? 'table' : 'time_slice',
      title: `Evolución Mensual FY27 vs FY26 · ${target}`,
      subtitle: `${meta.label} · ${YTD_TXT} Real + ${RR_TXT} Run Rate`,
      metric: mKey,
      data: monthData,
      tableColumns: [
        { key: 'month', label: 'Mes', align: 'left' },
        { key: 'fy27', label: 'FY27', align: 'right', fmt: meta.format },
        { key: 'fy26', label: 'FY26', align: 'right', fmt: meta.format },
        { key: 'yoy', label: 'YoY', align: 'right', isYoY: true, fmt: formatYoY },
      ],
    },
  };
};

// ============================================================================
// 6-B. MODOS DE SALIDA (ADHOC / SLIDE / DECK): persistencia, contrato, sanitizado,
//      fallback local determinístico, tarjeta de slides y export PPTX nativo
// ============================================================================

const SESSION_STORAGE_KEY = 'b2b_copiloto_session_v1';
const DEFAULT_SESSION_MEMORY = {
  countries: ['Total'],
  metrics: ['gb'],
  timeframe: 'YTD',
  lastIntent: 'WATERFALL_VARIANCE',
};
const OUTPUT_MODES = [
  { id: 'adhoc', label: 'Análisis ad-hoc', tag: 'ADHOC' },
  { id: 'slide', label: '1 slide', tag: 'SLIDE' },
  { id: 'deck', label: 'Deck (3–6 slides)', tag: 'DECK' },
];
const OUTPUT_MODE_IDS = OUTPUT_MODES.map((m) => m.id);

// Hidrata la sesión desde sessionStorage (nunca incluye la apiKey).
const loadCopilotSession = () => {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return null;
    return {
      messages: Array.isArray(p.messages)
        ? p.messages.filter((m) => m && typeof m === 'object' && m.id && m.role)
        : [],
      sessionMemory:
        p.sessionMemory && Array.isArray(p.sessionMemory.countries)
          ? { ...DEFAULT_SESSION_MEMORY, ...p.sessionMemory }
          : DEFAULT_SESSION_MEMORY,
      outputMode: OUTPUT_MODE_IDS.includes(p.outputMode) ? p.outputMode : 'adhoc',
      convId: typeof p.convId === 'string' || typeof p.convId === 'number' ? p.convId : null,
    };
  } catch {
    return null;
  }
};

// `visual` contiene funciones (fmt) y no es serializable: se descarta y se reconstruye
// desde `analysis` al renderizar (buildCopilotResponse es determinístico sobre marketRows).
const serializeMessages = (messages) =>
  messages.slice(-60).map(({ visual, ...rest }) => rest);

const saveCopilotSession = ({ messages, sessionMemory, outputMode, convId }) => {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (messages.length === 0 && !convId) {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ messages: serializeMessages(messages), sessionMemory, outputMode, convId })
    );
  } catch {
    // cuota excedida o storage no disponible: la sesión sigue viva en memoria
  }
};

// ---------------------------------------------------------------------------
// Contrato del deck + sanitizeDeck
// <<SANITIZE_DECK_START>>
// ---------------------------------------------------------------------------
const DECK_LAYOUTS = ['title', 'kpis', 'chart', 'chart_bullets', 'table', 'bullets'];
const DECK_CHART_TYPES = ['bar', 'hbar', 'line', 'stacked_bar', 'waterfall', 'donut'];
const DECK_UNITS = ['usd', 'usd_m', 'pct', 'orders'];

const deckStr = (v, max = 200) =>
  v === null || v === undefined
    ? ''
    : String(v).replace(/\s+/g, ' ').trim().slice(0, max);

const deckNum = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

const sanitizeDeckChart = (c) => {
  if (!c || typeof c !== 'object') return null;
  let type = DECK_CHART_TYPES.includes(c.type) ? c.type : 'bar';
  const categories = Array.isArray(c.categories) ? c.categories.map((x) => deckStr(x, 40)) : [];
  if (categories.length === 0) return null;
  let series = (Array.isArray(c.series) ? c.series : [])
    .map((s, i) => {
      if (!s || typeof s !== 'object' || !Array.isArray(s.values)) return null;
      const values = categories.map((_, k) => deckNum(s.values[k]));
      if (!values.some((v) => v !== null)) return null;
      return { name: deckStr(s.name, 40) || `Serie ${i + 1}`, values };
    })
    .filter(Boolean)
    .slice(0, 6);
  if (series.length === 0) return null;
  if (type === 'donut' || type === 'waterfall') series = series.slice(0, 1);
  if (type === 'waterfall' && categories.length < 3) type = 'bar';
  const unit = DECK_UNITS.includes(c.unit) ? c.unit : 'usd';
  if (unit === 'pct') {
    // porcentajes como fracción (0.123 = 12.3%); si llegan en puntos (12.3) se normalizan
    const maxAbs = Math.max(0, ...series.flatMap((s) => s.values.map((v) => (v === null ? 0 : Math.abs(v)))));
    if (maxAbs > 2) series = series.map((s) => ({ ...s, values: s.values.map((v) => (v === null ? null : v / 100)) }));
  }
  const rrRaw = deckNum(c.rrFromIndex);
  const rrFromIndex =
    type !== 'donut' && rrRaw !== null && Number.isInteger(rrRaw) && rrRaw >= 0 && rrRaw < categories.length
      ? rrRaw
      : null;
  const decRaw = deckNum(c.decimals);
  const decimals = decRaw !== null && [0, 1, 2].includes(decRaw) ? decRaw : 1;
  return { type, unit, categories, series, rrFromIndex, decimals };
};

const sanitizeDeckSlide = (s) => {
  if (!s || typeof s !== 'object') return null;
  const title = deckStr(s.title, 160);
  if (!title) return null;

  const kpis = (Array.isArray(s.kpis) ? s.kpis : [])
    .map((k) => {
      if (!k || typeof k !== 'object') return null;
      const label = deckStr(k.label, 40);
      const value = deckStr(k.value, 24);
      if (!label || !value) return null;
      const delta = deckStr(k.delta, 40);
      const trend = ['up', 'down', 'flat'].includes(k.trend)
        ? k.trend
        : /^\s*[-−–]/.test(delta)
        ? 'down'
        : /^\s*\+/.test(delta)
        ? 'up'
        : 'flat';
      return { label, value, delta, trend };
    })
    .filter(Boolean)
    .slice(0, 6);

  const chart = sanitizeDeckChart(s.chart);
  const bullets = (Array.isArray(s.bullets) ? s.bullets : [])
    .map((b) => deckStr(b, 160))
    .filter(Boolean)
    .slice(0, 3);

  let table = null;
  if (s.table && typeof s.table === 'object' && Array.isArray(s.table.columns) && Array.isArray(s.table.rows)) {
    const columns = s.table.columns.map((c) => deckStr(c, 30)).slice(0, 6);
    const rows = s.table.rows
      .map((r) => (Array.isArray(r) ? columns.map((_, i) => deckStr(r[i], 40)) : null))
      .filter(Boolean)
      .slice(0, 12);
    if (columns.length > 0 && rows.length > 0) table = { columns, rows };
  }

  let layout = DECK_LAYOUTS.includes(s.layout) ? s.layout : null;
  const ok = {
    title: true,
    kpis: kpis.length > 0,
    chart: Boolean(chart),
    chart_bullets: Boolean(chart) && bullets.length > 0,
    table: Boolean(table),
    bullets: bullets.length > 0,
  };
  if (!layout || !ok[layout]) {
    if (layout === 'chart_bullets' && ok.chart) layout = 'chart';
    else
      layout = ok.kpis
        ? 'kpis'
        : ok.chart_bullets
        ? 'chart_bullets'
        : ok.chart
        ? 'chart'
        : ok.table
        ? 'table'
        : ok.bullets
        ? 'bullets'
        : null;
  }
  if (!layout) return null;

  return {
    layout,
    title,
    subtitle: deckStr(s.subtitle, 160),
    kpis: layout === 'kpis' ? kpis : [],
    chart: layout === 'chart' || layout === 'chart_bullets' ? chart : null,
    bullets: layout === 'bullets' || layout === 'chart_bullets' || layout === 'title' ? bullets : [],
    table: layout === 'table' ? table : null,
    takeaway: deckStr(s.takeaway, 200),
    source: deckStr(s.source, 120),
  };
};

// Valida y normaliza el JSON del deck. mode: 'slide' (máx. 1) | 'deck' (máx. 8). Devuelve null si queda vacío.
const sanitizeDeck = (raw, mode = 'deck') => {
  let obj = raw;
  if (typeof obj === 'string') {
    try {
      obj = JSON.parse(obj);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const d = obj.deck && typeof obj.deck === 'object' ? obj.deck : obj;
  const rawSlides = Array.isArray(d.slides) ? d.slides : [];
  const max = mode === 'slide' ? 1 : 8;
  const slides = [];
  for (const s of rawSlides) {
    if (slides.length >= max) break;
    const ss = sanitizeDeckSlide(s);
    if (ss) slides.push(ss);
  }
  if (slides.length === 0) return null;
  return {
    title: deckStr(d.title, 120) || slides[0].title,
    subtitle: deckStr(d.subtitle, 160),
    country: deckStr(d.country, 30) || 'Total',
    slides,
  };
};
// <<SANITIZE_DECK_END>>
// ---------------------------------------------------------------------------
// Parser robusto de la respuesta de Toqan (narrativa + bloque JSON con deck / sync)
// <<PARSE_TOQAN_START>>
// Intenta JSON.parse; si falla, limpia (comillas tipográficas, comentarios, comas colgantes)
// y, si la respuesta vino truncada, cierra llaves/corchetes para rescatar las slides completas.
const parseLooseJson = (str) => {
  const base = String(str || '').trim();
  try {
    return { value: JSON.parse(base), how: 'json' };
  } catch {
    // sigue
  }
  const cleaned = base
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/,\s*([}\]])/g, '$1');
  try {
    return { value: JSON.parse(cleaned), how: 'limpieza' };
  } catch {
    // sigue
  }
  // Reparación de truncado: recorta en cada cierre de objeto (de atrás hacia adelante) y cierra lo abierto
  const closersAt = (s, end) => {
    const stack = [];
    let inStr = false;
    let esc = false;
    for (let i = 0; i <= end; i += 1) {
      const ch = s[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === '{' || ch === '[') stack.push(ch);
      else if (ch === '}' || ch === ']') stack.pop();
    }
    if (inStr) return null;
    return stack
      .reverse()
      .map((c) => (c === '{' ? '}' : ']'))
      .join('');
  };
  let tries = 0;
  for (let end = cleaned.lastIndexOf('}'); end > 0 && tries < 80; end = cleaned.lastIndexOf('}', end - 1)) {
    tries += 1;
    const closers = closersAt(cleaned, end);
    if (closers === null) continue;
    try {
      return { value: JSON.parse(cleaned.slice(0, end + 1).replace(/,\s*$/, '') + closers), how: 'reparado (truncado)' };
    } catch {
      // probar un cierre anterior
    }
  }
  return { value: null, how: 'inválido' };
};

const parseToqanAnswer = (answer, mode) => {
  // Razonamiento <think>: se descarta (también si quedó sin cerrar al inicio)
  let text = String(answer || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*<think>[\s\S]*$/i, (m) => (/```|\{/.test(m) ? m.replace(/^\s*<think>/i, '') : ''))
    .trim();
  const candidates = [];
  for (const m of text.matchAll(/```[a-zA-Z]*[ \t]*\r?\n?([\s\S]*?)```/g)) candidates.push({ full: m[0], body: m[1] });
  // Fence abierto y sin cerrar al final (respuesta truncada)
  const fences = (text.match(/```/g) || []).length;
  if (fences % 2 === 1) {
    const i = text.lastIndexOf('```');
    candidates.push({ full: text.slice(i), body: text.slice(i).replace(/^```[a-zA-Z]*/, '') });
  }
  // JSON suelto sin fences
  if (candidates.length === 0) {
    const i0 = text.indexOf('{');
    if (i0 >= 0 && /"(deck|slides|syncCountry)"/.test(text.slice(i0))) {
      const i1 = text.lastIndexOf('}');
      const full = i1 > i0 ? text.slice(i0, i1 + 1) : text.slice(i0);
      candidates.push({ full, body: full });
    }
  }

  let deck = null;
  let sync = null;
  const errors = [];
  candidates.forEach((c) => {
    const looksDeck = /"(deck|slides)"/.test(c.body);
    const { value, how } = parseLooseJson(c.body);
    if (!value || typeof value !== 'object') {
      if (looksDeck) {
        errors.push(`JSON ${how}`);
        text = text.replace(c.full, '');
      }
      return;
    }
    let parsed = value;
    if (!parsed.deck && Array.isArray(parsed.slides)) parsed = { ...parsed, deck: parsed };
    if (parsed.deck && !deck) {
      deck = sanitizeDeck(parsed, mode === 'slide' ? 'slide' : 'deck');
      if (!deck) errors.push('deck sin slides válidas tras sanitizar');
      else if (how !== 'json') errors.push(`deck rescatado: ${how}`);
    }
    if (parsed.syncCountry || parsed.syncMetric) {
      sync = { country: parsed.syncCountry || null, metric: parsed.syncMetric || 'gb' };
    }
    if (parsed.deck || parsed.syncCountry || parsed.syncMetric) text = text.replace(c.full, '');
  });
  if (mode !== 'adhoc' && !deck && errors.length === 0) {
    errors.push(candidates.length === 0 ? 'la respuesta no trae ningún bloque JSON' : 'ningún bloque JSON trae "deck"');
  }
  return { narrative: text.trim(), deck, sync, error: deck ? null : errors.join(' · ') || null };
};
// <<PARSE_TOQAN_END>>


// ---------------------------------------------------------------------------
// Utilidades de formato y texto para el fallback local
// ---------------------------------------------------------------------------
const fmtDeckValue = (v, unit, decimals = 1) => {
  if (v === null || v === undefined || Number.isNaN(v)) return '–';
  if (unit === 'pct') return formatPct(v, decimals);
  if (unit === 'orders') return formatOrders(v, true);
  if (unit === 'usd_m') return `${v < 0 ? '-' : ''}${Math.abs(v).toFixed(1)}M`;
  return formatUSD(v, true);
};

const stripEmoji = (s) =>
  String(s ?? '')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

const plainText = (s) =>
  String(s || '')
    .replace(/\*\*/g, '')
    .replace(/\*/g, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const splitSentences = (s) =>
  plainText(s)
    .replace(/^\[[^\]]*\]\s*/, '')
    .split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡$0-9(])/)
    .map((x) => x.trim())
    .filter(Boolean);

const trimWords = (s, n = 15) => {
  const w = String(s).trim().split(/\s+/);
  if (w.length <= n) return w.join(' ');
  return `${w.slice(0, n).join(' ').replace(/[,;:.]$/, '')}…`;
};

const clipTitle = (s, max = 120) => {
  const t = String(s).trim().replace(/[.:]$/, '');
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};

const deckUnitFor = (mk) =>
  mk === 'ord' ? 'orders' : mk === 'takeRate' || mk === 'ocMargin' ? 'pct' : 'usd';

const deckSource = () => `The Hub · FY27 YTD (${YTD_TXT})`;

const trendOf = (x) => (x === null || x === undefined || Number.isNaN(x) ? 'flat' : x > 0.0005 ? 'up' : x < -0.0005 ? 'down' : 'flat');
const yoyLabel = (v) => (v === null || v === undefined ? 'n/d' : `${formatYoY(v)} YoY`);
// OC puede ser negativo / cambiar de signo: en ese caso se informa el Δ absoluto en USD
const ocDeltaLabel = (oc27, oc26, yoy) =>
  oc26 > 0 && oc27 > 0 ? yoyLabel(yoy) : `${formatDeltaUSD(oc27 - oc26)} vs LY`;

// Convierte localResp.visual (generative UI local) en el contenido de una slide del contrato.
const visualToSlide = (localResp, dataset) => {
  const v = localResp?.visual;
  const sentences = splitSentences(localResp?.narrative);
  const title = clipTitle(sentences[0] || stripEmoji(v?.title) || 'Análisis del tablero');
  const bullets = sentences.slice(1, 4).map((s) => trimWords(s.replace(/\.$/, ''), 15));
  const base = { title, subtitle: stripEmoji(v?.title || ''), source: deckSource() };
  const withChart = (chart) => ({
    ...base,
    layout: bullets.length > 0 ? 'chart_bullets' : 'chart',
    chart,
    bullets,
  });

  const tableFromVisual = () => {
    if (!v?.tableColumns || !Array.isArray(v.data)) return null;
    return {
      ...base,
      layout: 'table',
      takeaway: bullets[0] || '',
      table: {
        columns: v.tableColumns.map((c) => stripEmoji(c.label)),
        rows: v.data.slice(0, 10).map((row) =>
          v.tableColumns.map((c) => {
            const raw = row[c.key];
            const out = c.fmt ? c.fmt(raw, row) : raw;
            return stripEmoji(out === null || out === undefined ? '–' : out);
          })
        ),
      },
    };
  };

  if (!v) {
    return bullets.length > 0 || sentences[0]
      ? { ...base, layout: 'bullets', bullets: bullets.length > 0 ? bullets : [trimWords(sentences[0], 15)] }
      : null;
  }

  const monthlyChart = (arr27, arr26, metric, nameBase) => ({
    type: 'bar',
    unit: deckUnitFor(metric),
    categories: MONTHS.map((m) => m.label),
    series: [
      { name: `${nameBase} FY27`, values: arr27 },
      { name: `${nameBase} FY26 (LY)`, values: arr26 },
    ],
    rrFromIndex: CLOSED_N,
  });

  switch (v.type) {
    case 'waterfall':
      if (Array.isArray(v.data) && v.data.length >= 3) {
        return withChart({
          type: 'waterfall',
          unit: deckUnitFor(v.metric),
          categories: v.data.map((d) => stripEmoji(d.name)),
          series: [{ name: METRIC_META[v.metric]?.short || 'Δ', values: v.data.map((d) => d.delta) }],
          rrFromIndex: null,
        });
      }
      break;
    case 'multi_bar': {
      const metrics = v.metrics || [];
      const units = Array.from(new Set(metrics.map((mk) => deckUnitFor(mk))));
      if (metrics.length > 0 && units.length === 1 && Array.isArray(v.data)) {
        const cats = v.data.map((d) => stripEmoji(d.name));
        return withChart({
          type: metrics.length === 1 && cats.length > 6 ? 'hbar' : 'bar',
          unit: units[0],
          categories: cats,
          series: metrics.map((mk) => ({
            name: (v.customMetricMeta?.[mk] || METRIC_META[mk])?.short || mk,
            values: v.data.map((d) => d[mk]),
          })),
          rrFromIndex: null,
        });
      }
      break;
    }
    case 'time_slice':
      if (Array.isArray(v.data)) {
        const meta = METRIC_META[v.metric] || METRIC_META.gb;
        return withChart({
          ...monthlyChart(
            v.data.map((d) => d.fy27),
            v.data.map((d) => d.fy26),
            v.metric,
            meta.short
          ),
          categories: v.data.map((d) => d.month),
          rrFromIndex: v.data.findIndex((d) => d.isRR) >= 0 ? v.data.findIndex((d) => d.isRR) : null,
        });
      }
      break;
    case 'pacing': {
      const target = localResp?.syncAction?.country || 'Total';
      const ser = dataset.getCountrySeries(target);
      const meta = METRIC_META[v.metric] || METRIC_META.gb;
      return withChart(monthlyChart(ser[`${v.metric}27`], ser[`${v.metric}26`], v.metric, meta.short));
    }
    case 'donut':
      if (Array.isArray(v.data) && v.data.length > 0) {
        return withChart({
          type: 'donut',
          unit: deckUnitFor(v.metric),
          categories: v.data.map((d) => stripEmoji(d.name)),
          series: [{ name: METRIC_META[v.metric]?.short || 'Valor', values: v.data.map((d) => d.value) }],
          rrFromIndex: null,
        });
      }
      break;
    case 'scorecard':
      if (Array.isArray(v.kpis) && v.kpis.length > 0) {
        return {
          ...base,
          layout: 'kpis',
          takeaway: bullets[0] || '',
          kpis: v.kpis.slice(0, 6).map((k) => ({
            label: k.label,
            value: String(k.val),
            delta: k.yoy !== null && k.yoy !== undefined ? `${formatYoY(k.yoy)} YoY` : k.sub || '',
            trend: k.neg ? 'down' : trendOf(k.yoy),
          })),
        };
      }
      break;
    case 'what_if': {
      const sc = v.simConfig;
      if (sc) {
        const shock = sc.initialShock;
        const newGB = sc.mode === 'gbPct' ? sc.baseGB * (1 + shock / 100) : sc.baseGB;
        const newTR = sc.mode === 'takeRatePP' ? sc.baseTakeRate + shock / 100 : sc.baseTakeRate;
        const newNR = newGB * newTR;
        const newOC = sc.baseOC + (newNR - sc.baseNR) * sc.flowThrough;
        return {
          ...base,
          layout: 'kpis',
          takeaway: bullets[0] || '',
          kpis: [
            { label: 'GB escenario', value: formatUSD(newGB), delta: `${formatDeltaUSD(newGB - sc.baseGB)} vs base`, trend: trendOf(newGB - sc.baseGB) },
            { label: 'NR escenario', value: formatUSD(newNR), delta: `${formatDeltaUSD(newNR - sc.baseNR)} vs base`, trend: trendOf(newNR - sc.baseNR) },
            { label: 'OC escenario', value: formatUSD(newOC), delta: `${formatDeltaUSD(newOC - sc.baseOC)} vs base`, trend: trendOf(newOC - sc.baseOC) },
          ],
        };
      }
      break;
    }
    default:
      break;
  }
  return tableFromVisual() || (bullets.length > 0 ? { ...base, layout: 'bullets', bullets } : null);
};

// ---------------------------------------------------------------------------
// Fallback local determinístico: solo usa números reales del dataset
// ---------------------------------------------------------------------------
const buildLocalDeck = ({ mode, analysis, localResp, dataset, tabsData, selectedCountry }) => {
  const country = selectedCountry || 'Total';
  const intentSlide = localResp ? visualToSlide(localResp, dataset) : null;

  if (mode === 'slide') {
    if (!intentSlide) return null;
    return sanitizeDeck(
      {
        deck: {
          title: intentSlide.title,
          subtitle: intentSlide.subtitle,
          country: localResp?.syncAction?.country || country,
          slides: [intentSlide],
        },
      },
      'slide'
    );
  }

  // ---- DECK (historia Situación → Complicación → Resolución) ----
  const row = dataset.activeKpis;
  const ser = dataset.getCountrySeries(country);
  const totalRow = dataset.totalRow;
  const markets = dataset.marketRows;
  const deckTitle = `Despegar B2B · Canal HTML · ${country}`;

  // 1) Portada
  const cover = {
    layout: 'title',
    title: deckTitle,
    subtitle: `FY27 YTD (${YTD_TXT}) · Run Rate ${RR_TXT}`,
    takeaway: `Datos reales YTD ${YTD_TXT}; ${RR_TXT} corresponde a Run Rate (proyección).`,
    source: deckSource(),
  };

  // 2) KPIs P&L YTD
  const kpiSlide = {
    layout: 'kpis',
    title: `${country}: GB YTD de ${formatUSD(row.gb27)} (${formatYoY(row.yoyGB)} YoY) y OC de ${formatUSD(row.oc27)}`,
    subtitle: `P&L YTD FY27 (${YTD_TXT}) vs FY26`,
    kpis: [
      { label: 'GB YTD', value: formatUSD(row.gb27), delta: yoyLabel(row.yoyGB), trend: trendOf(row.yoyGB) },
      { label: 'NR YTD', value: formatUSD(row.nr27), delta: yoyLabel(row.yoyNR), trend: trendOf(row.yoyNR) },
      { label: 'OC YTD', value: formatUSD(row.oc27), delta: ocDeltaLabel(row.oc27, row.oc26, row.yoyOC), trend: trendOf(row.oc27 - row.oc26) },
      { label: 'Órdenes YTD', value: formatOrders(row.ord27, true), delta: yoyLabel(row.yoyOrd), trend: trendOf(row.yoyOrd) },
      { label: 'Take Rate', value: formatPct(row.takeRate, 1), delta: `${formatPP(row.takeRate, row.takeRateLY)} vs LY`, trend: trendOf((row.takeRate ?? 0) - (row.takeRateLY ?? 0)) },
    ],
    takeaway: `Margen OC/NR de ${formatPct(row.ocMargin, 1)} (${formatPP(row.ocMargin, row.ocMarginLY)} vs LY).`,
    source: deckSource(),
  };

  // 3) Evolución mensual GB FY27 vs LY (Dic–Mar = Run Rate)
  const ytdGB = sumYTD(ser.gb27);
  const ytdGBLY = sumYTD(ser.gb26);
  const rrGB = sumRR(ser.gb27);
  const fyGB = ytdGB + rrGB;
  const fyGBLY = sumFY(ser.gb26);
  let bestIdx = 0;
  for (let i = 1; i < CLOSED_N; i++) if (ser.gb27[i] > ser.gb27[bestIdx]) bestIdx = i;
  const monthlySlide = {
    layout: 'chart_bullets',
    title: `GB ${country}: ${formatUSD(ytdGB)} YTD (${formatYoY(calcYoY(ytdGB, ytdGBLY))}); cierre FY27 proyectado en ${formatUSD(fyGB)}`,
    subtitle: `Gross Bookings mensual FY27 vs FY26 · ${RR_TXT} = Run Rate`,
    chart: {
      type: 'bar',
      unit: 'usd',
      categories: MONTHS.map((m) => m.label),
      series: [
        { name: 'GB FY27', values: ser.gb27 },
        { name: 'GB FY26 (LY)', values: ser.gb26 },
      ],
      rrFromIndex: CLOSED_N,
    },
    bullets: [
      trimWords(`Run Rate ${RR_TXT}: ${formatUSD(rrGB)} proyectados (${formatUSD(rrGB / 4)}/mes)`, 15),
      trimWords(`Mejor mes real: ${MONTHS[bestIdx].full} con ${formatUSD(ser.gb27[bestIdx])}`, 15),
      trimWords(`Cierre FY27 ${formatYoY(calcYoY(fyGB, fyGBLY))} vs FY26 completo (${formatUSD(fyGBLY)})`, 15),
    ],
    source: deckSource(),
  };

  // 4) YoY por mercado (Total) o vista del país
  let marketSlide;
  if (country === 'Total') {
    const sorted = [...markets].sort((a, b) => (b.yoyGB ?? -9) - (a.yoyGB ?? -9));
    const decl = sorted.filter((r) => (r.yoyGB ?? 0) < 0);
    const negOC = markets.filter((r) => r.oc27 < 0);
    const top = sorted[0];
    const bl = [];
    bl.push(trimWords(`${top.country} lidera: ${formatYoY(top.yoyGB)} YoY en GB (${formatUSD(top.gb27)})`, 15));
    decl.forEach((r) =>
      bl.push(trimWords(`${r.country} cae ${formatYoY(r.yoyGB)} en GB y ${ocDeltaLabel(r.oc27, r.oc26, r.yoyOC)} en OC`, 15))
    );
    if (negOC.length > 0)
      bl.push(trimWords(`OC negativo en ${negOC.map((r) => `${r.country} (${formatUSD(r.oc27)})`).join(', ')}`, 15));
    marketSlide = {
      layout: 'chart_bullets',
      title:
        decl.length > 0
          ? `${markets.length - decl.length} de ${markets.length} mercados crecen en GB YoY; ${decl.map((r) => r.country).join(' y ')} cae${decl.length > 1 ? 'n' : ''}`
          : `Los ${markets.length} mercados crecen en GB YoY; ${top.country} lidera con ${formatYoY(top.yoyGB)}`,
      subtitle: `Variación YoY de GB por mercado · YTD ${YTD_TXT}`,
      chart: {
        type: 'hbar',
        unit: 'pct',
        categories: sorted.map((r) => r.country),
        series: [{ name: 'YoY GB', values: sorted.map((r) => r.yoyGB) }],
        rrFromIndex: null,
      },
      bullets: bl.slice(0, 3),
      source: deckSource(),
    };
  } else {
    const share = totalRow.gb27 ? row.gb27 / totalRow.gb27 : 0;
    marketSlide = {
      layout: 'chart_bullets',
      title: `${country}: GB ${formatYoY(row.yoyGB)}, NR ${formatYoY(row.yoyNR)} y OC ${ocDeltaLabel(row.oc27, row.oc26, row.yoyOC)}`,
      subtitle: 'GB · NR · OC YTD FY27 vs FY26',
      chart: {
        type: 'bar',
        unit: 'usd',
        categories: ['GB', 'NR', 'OC'],
        series: [
          { name: 'FY27 YTD', values: [row.gb27, row.nr27, row.oc27] },
          { name: 'FY26 YTD (LY)', values: [row.gb26, row.nr26, row.oc26] },
        ],
        rrFromIndex: null,
      },
      bullets: [
        trimWords(`Take Rate ${formatPct(row.takeRate, 1)} (${formatPP(row.takeRate, row.takeRateLY)} vs LY)`, 15),
        trimWords(`Margen OC/NR ${formatPct(row.ocMargin, 1)} (${formatPP(row.ocMargin, row.ocMarginLY)} vs LY)`, 15),
        trimWords(`Aporta ${formatPct(share, 1)} del GB YTD del canal`, 15),
      ],
      source: deckSource(),
    };
  }

  // 6) Conclusiones y próximos pasos (reglas sobre los datos)
  const concl = [];
  let closeTitle = '';
  const fyYoY = calcYoY(fyGB, fyGBLY);
  if (country === 'Total') {
    const decl = markets.filter((r) => (r.yoyGB ?? 0) < 0);
    const negOC = markets.filter((r) => r.oc27 < 0);
    const opsOC = dataset.opsRgRow.oc27;
    const top2 = [...markets].sort((a, b) => b.gb27 - a.gb27).slice(0, 2);
    const top2Share = totalRow.gb27 ? top2.reduce((s, r) => s + r.gb27, 0) / totalRow.gb27 : 0;
    if (decl.length > 0)
      concl.push(`${decl.map((r) => `${r.country} (${formatYoY(r.yoyGB)})`).join(' y ')} cae${decl.length > 1 ? 'n' : ''} en GB YoY`);
    if (negOC.length > 0)
      concl.push(`OC negativo en ${negOC.map((r) => r.country).join(' y ')}${dataset.opsRgRow.na ? '' : `; OPS + RG resta ${formatUSD(opsOC)}`}`);
    if (concl.length < 2)
      concl.push(`${top2.map((r) => r.country).join(' y ')} concentran ${formatPct(top2Share, 1)} del GB YTD`);
    const worst = decl.length > 0 ? [...decl].sort((a, b) => a.yoyGB - b.yoyGB)[0] : null;
    concl.push(
      worst
        ? `Próximo paso: diagnosticar la caída de ${worst.country} (precio, competencia, mix de agencias)`
        : negOC.length > 0
        ? `Próximo paso: revisar estructura de costos en ${negOC[0].country} para volver a OC positivo`
        : `Próximo paso: sostener el ritmo y monitorear el Run Rate ${RR_TXT} (${formatUSD(rrGB)})`
    );
    closeTitle =
      decl.length > 0 || negOC.length > 0
        ? `Foco de gestión: ${[...decl.map((r) => r.country), ...negOC.map((r) => r.country)].filter((v, i, a) => a.indexOf(v) === i).join(', ')}`
        : `Crecimiento sano en todos los mercados; cierre FY27 proyectado ${formatYoY(fyYoY)}`;
  } else {
    if ((row.yoyGB ?? 0) < 0) concl.push(`GB cae ${formatYoY(row.yoyGB)} YoY en ${country}`);
    if (row.oc27 < 0) concl.push(`OC negativo (${formatUSD(row.oc27)}) en ${country}`);
    else if ((row.ocMargin ?? 0) < (row.ocMarginLY ?? 0))
      concl.push(`Margen OC/NR cae ${formatPP(row.ocMargin, row.ocMarginLY)} vs LY`);
    if (concl.length < 2) concl.push(`Take Rate ${formatPct(row.takeRate, 1)} (${formatPP(row.takeRate, row.takeRateLY)} vs LY)`);
    concl.push(
      (row.yoyGB ?? 0) < 0 || row.oc27 < 0
        ? `Próximo paso: plan de recuperación para ${country} con foco en rentabilidad`
        : `Próximo paso: monitorear el Run Rate ${RR_TXT} (${formatUSD(rrGB)} de GB proyectado)`
    );
    closeTitle =
      (row.yoyGB ?? 0) < 0 || row.oc27 < 0
        ? `${country} requiere atención: ${(row.yoyGB ?? 0) < 0 ? 'volumen en caída' : 'OC negativo'}`
        : `${country} crece ${formatYoY(row.yoyGB)} en GB con margen OC/NR de ${formatPct(row.ocMargin, 1)}`;
  }
  const closing = {
    layout: 'bullets',
    title: closeTitle,
    subtitle: 'Conclusiones y próximos pasos',
    bullets: concl.slice(0, 3).map((b) => trimWords(b, 15)),
    takeaway: `Cierre FY27 proyectado de GB: ${formatUSD(fyGB)} (${formatYoY(fyYoY)} vs FY26).`,
    source: DECK_SOURCE,
  };

  const slides = [cover, kpiSlide, monthlySlide, marketSlide];
  if (intentSlide) slides.push(intentSlide);
  slides.push(closing);

  return sanitizeDeck({ deck: { title: deckTitle, subtitle: `FY27 YTD (${YTD_TXT}) · Run Rate ${RR_TXT}`, country, slides } }, 'deck');
};

// Narrativa corta (1–2 líneas) para los modos slide/deck en el motor local
const buildDeckNarrative = (mode, deck, localResp) => {
  const lead = splitSentences(localResp?.narrative)[0];
  const head =
    mode === 'slide'
      ? 'Armé **1 slide** lista para presentar.'
      : `Armé un **deck de ${deck.slides.length} slides** (situación → complicación → resolución).`;
  return lead && mode === 'slide' ? `${head} ${trimWords(lead, 40)}` : head;
};

// ---------------------------------------------------------------------------
// Export PPTX nativo (pptxgenjs, cargado bajo demanda)
// ---------------------------------------------------------------------------
const PPTX_COLORS = ['4F46E5', '94A3B8', '10B981', 'F59E0B', 'EC4899', '06B6D4'];

const pptxFormatCode = (unit, decimals = 1) =>
  unit === 'pct'
    ? decimals === 0
      ? '0%'
      : `0.${'0'.repeat(decimals)}%`
    : unit === 'orders'
    ? '#,##0'
    : unit === 'usd_m'
    ? '$#,##0.0"M"'
    : '$#,##0.0,,"M"';

const exportDeckToPptx = async (deck) => {
  const mod = await import('pptxgenjs');
  const PptxGenJS = mod.default || mod;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 in
  pptx.title = deck.title;
  pptx.author = 'Copiloto B2B · Canal HTML';
  const C = { ink: '0F172A', mute: '64748B', accent: '4F46E5', accentBg: 'EEF2FF', line: 'E2E8F0', up: '059669', down: 'E11D48', card: 'F8FAFC' };
  const total = deck.slides.length;
  const trendColor = (t) => (t === 'up' ? C.up : t === 'down' ? C.down : C.mute);
  const textColorFor = (t) => (/^\s*\+\d/.test(t) ? C.up : /^\s*[-−]\$?\d/.test(t) ? C.down : C.ink);

  deck.slides.forEach((s, i) => {
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    const footer = () => {
      slide.addShape(pptx.ShapeType.line, { x: 0.65, y: 7.0, w: 12.0, h: 0, line: { color: C.line, width: 0.75 } });
      slide.addText(`${s.source || 'The Hub'} · ${deck.title}`, { x: 0.65, y: 7.05, w: 10, h: 0.3, fontSize: 9, color: C.mute });
      slide.addText(`${i + 1} / ${total}`, { x: 11.65, y: 7.05, w: 1.0, h: 0.3, fontSize: 10, color: C.mute, align: 'right' });
    };

    if (s.layout === 'title') {
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.35, h: 7.5, fill: { color: C.accent }, line: { color: C.accent } });
      slide.addShape(pptx.ShapeType.rect, { x: 9.3, y: 0, w: 4.03, h: 7.5, fill: { color: C.accentBg }, line: { color: C.accentBg } });
      slide.addText(s.title, { x: 0.9, y: 2.2, w: 8.0, h: 1.8, fontSize: 36, bold: true, color: C.ink, valign: 'middle', fit: 'shrink' });
      if (s.subtitle) slide.addText(s.subtitle, { x: 0.9, y: 4.1, w: 8.0, h: 0.6, fontSize: 18, color: C.mute });
      if (s.takeaway) slide.addText(s.takeaway, { x: 0.9, y: 5.2, w: 8.0, h: 0.7, fontSize: 12, color: C.accent, italic: true });
      slide.addText(deck.country || 'Total', { x: 9.8, y: 3.2, w: 3.0, h: 1.0, fontSize: 30, bold: true, color: C.accent, align: 'center' });
      footer();
      return;
    }

    slide.addShape(pptx.ShapeType.rect, { x: 0.45, y: 0.4, w: 0.07, h: 0.8, fill: { color: C.accent }, line: { color: C.accent } });
    slide.addText(s.title, { x: 0.65, y: 0.3, w: 12.0, h: 0.95, fontSize: 22, bold: true, color: C.ink, valign: 'top', fit: 'shrink' });
    if (s.subtitle) slide.addText(s.subtitle, { x: 0.65, y: 1.22, w: 12.0, h: 0.3, fontSize: 12, color: C.mute });

    const bodyY = 1.7;
    const bodyH = s.takeaway ? 4.4 : 5.1;
    if (s.takeaway) {
      slide.addShape(pptx.ShapeType.rect, { x: 0.65, y: 6.25, w: 12.0, h: 0.55, fill: { color: C.accentBg }, line: { color: C.accentBg } });
      slide.addText(s.takeaway, { x: 0.8, y: 6.25, w: 11.7, h: 0.55, fontSize: 13, color: '312E81', valign: 'middle' });
    }

    if (s.layout === 'kpis') {
      const n = s.kpis.length;
      const cols = n > 5 ? 3 : n;
      const gap = 0.25;
      const boxW = (12.0 - gap * (cols - 1)) / cols;
      const boxH = 1.9;
      s.kpis.forEach((k, idx) => {
        const cx = 0.65 + (idx % cols) * (boxW + gap);
        const cy = bodyY + 0.2 + Math.floor(idx / cols) * (boxH + gap);
        slide.addShape(pptx.ShapeType.rect, { x: cx, y: cy, w: boxW, h: boxH, fill: { color: C.card }, line: { color: C.line, width: 0.75 } });
        slide.addText(k.label.toUpperCase(), { x: cx + 0.15, y: cy + 0.12, w: boxW - 0.3, h: 0.35, fontSize: 10, bold: true, color: C.mute });
        slide.addText(k.value, { x: cx + 0.15, y: cy + 0.5, w: boxW - 0.3, h: 0.7, fontSize: 28, bold: true, color: C.ink, fit: 'shrink' });
        if (k.delta) {
          const arrow = k.trend === 'up' ? '▲ ' : k.trend === 'down' ? '▼ ' : '';
          slide.addText(`${arrow}${k.delta}`, { x: cx + 0.15, y: cy + 1.28, w: boxW - 0.3, h: 0.4, fontSize: 12, bold: true, color: trendColor(k.trend), fit: 'shrink' });
        }
      });
    }

    if ((s.layout === 'chart' || s.layout === 'chart_bullets') && s.chart) {
      const ch = s.chart;
      const withBullets = s.layout === 'chart_bullets';
      const cw = withBullets ? 7.9 : 12.0;
      const rr = ch.rrFromIndex;
      const fmtCode = pptxFormatCode(ch.unit, ch.decimals);
      const cats = ch.categories.map((c, idx) => (rr !== null && rr !== undefined && idx >= rr && ch.type !== 'donut' ? `${c} (RR)` : c));
      const common = {
        x: 0.65, y: bodyY, w: cw, h: bodyH,
        catAxisLabelFontSize: 10, valAxisLabelFontSize: 10, catAxisLabelColor: '475569', valAxisLabelColor: '475569',
        valAxisLabelFormatCode: fmtCode, dataLabelFormatCode: fmtCode, dataLabelFontSize: 9, dataLabelColor: '334155',
        valGridLine: { color: C.line, size: 0.5 }, catGridLine: { style: 'none' },
        showLegend: ch.series.length > 1, legendPos: 'b', legendFontSize: 10, legendColor: '475569',
        chartColors: PPTX_COLORS.slice(0, Math.max(1, ch.series.length)),
      };
      const mkData = () => ch.series.map((sr) => ({ name: sr.name, labels: cats, values: sr.values.map((v) => (v === null ? 0 : v)) }));
      const showVals = cats.length <= 8 && ch.series.length <= 2;

      if (ch.type === 'donut') {
        slide.addChart(pptx.ChartType.doughnut, mkData(), {
          ...common, holeSize: 55, showLegend: true, legendPos: 'r', showPercent: true, showValue: false,
          dataLabelFormatCode: '0%', dataLabelColor: 'FFFFFF', chartColors: ['4F46E5', '06B6D4', '10B981', 'F59E0B', 'EC4899', '8B5CF6', '64748B', '14B8A6'],
        });
      } else if (ch.type === 'waterfall') {
        const vals = ch.series[0].values.map((v) => (v === null ? 0 : v));
        let running = 0;
        const base = [], tot = [], up = [], down = [], labels = [];
        vals.forEach((v, idx) => {
          const isTotal = idx === 0 || idx === vals.length - 1;
          let lo, hi;
          if (isTotal) { lo = Math.min(0, v); hi = Math.max(0, v); running = v; }
          else { const next = running + v; lo = Math.min(running, next); hi = Math.max(running, next); running = next; }
          const b = Math.max(0, lo);
          const span = Math.max(0, hi - b);
          base.push(b);
          tot.push(isTotal ? span : 0);
          up.push(!isTotal && v >= 0 ? span : 0);
          down.push(!isTotal && v < 0 ? span : 0);
          const txt = fmtDeckValue(v, ch.unit, ch.decimals);
          labels.push(`${cats[idx]}\n${isTotal || v < 0 ? txt : `+${txt}`}`);
        });
        slide.addChart(
          pptx.ChartType.bar,
          [
            { name: 'Base', labels, values: base },
            { name: 'Total', labels, values: tot },
            { name: 'Aumento', labels, values: up },
            { name: 'Disminución', labels, values: down },
          ],
          { ...common, barDir: 'col', barGrouping: 'stacked', showLegend: false, showValue: false, chartColors: ['FFFFFF', '64748B', '10B981', 'F43F5E'], valGridLine: { style: 'none' } }
        );
      } else if (ch.type === 'line') {
        slide.addChart(pptx.ChartType.line, mkData(), { ...common, lineSize: 2, lineDataSymbolSize: 6, showValue: showVals });
      } else {
        slide.addChart(pptx.ChartType.bar, mkData(), {
          ...common,
          barDir: ch.type === 'hbar' ? 'bar' : 'col',
          barGrouping: ch.type === 'stacked_bar' ? 'stacked' : 'clustered',
          showValue: showVals && ch.type !== 'stacked_bar',
          catAxisOrientation: ch.type === 'hbar' ? 'maxMin' : 'minMax',
        });
      }
      if (rr !== null && rr !== undefined && ch.type !== 'donut' && ch.type !== 'hbar') {
        slide.addText(`(RR) = Run Rate desde ${ch.categories[rr]}: proyección, no real`, { x: 0.65, y: bodyY + bodyH - 0.05, w: cw, h: 0.25, fontSize: 9, italic: true, color: C.mute });
      }
      if (withBullets) {
        slide.addText(
          s.bullets.map((b) => ({ text: b, options: { bullet: { code: '25CF' }, breakLine: true, paraSpaceAfter: 12 } })),
          { x: 8.8, y: bodyY + 0.2, w: 3.85, h: bodyH - 0.4, fontSize: 15, color: C.ink, valign: 'top' }
        );
      }
    }

    if (s.layout === 'table' && s.table) {
      const nCols = s.table.columns.length;
      const firstW = Math.min(4.0, 12.0 / nCols + 1.0);
      const restW = nCols > 1 ? (12.0 - firstW) / (nCols - 1) : 0;
      const colW = s.table.columns.map((_, idx) => (idx === 0 ? (nCols === 1 ? 12.0 : firstW) : restW));
      const header = s.table.columns.map((c, idx) => ({
        text: c,
        options: { bold: true, color: '312E81', fill: { color: C.accentBg }, align: idx === 0 ? 'left' : 'right' },
      }));
      const body = s.table.rows.map((r) =>
        r.map((cell, idx) => ({ text: cell, options: { color: idx === 0 ? C.ink : textColorFor(cell), bold: idx === 0, align: idx === 0 ? 'left' : 'right' } }))
      );
      slide.addTable([header, ...body], {
        x: 0.65, y: bodyY, w: 12.0, colW, fontSize: 12, rowH: 0.38, valign: 'middle',
        border: { type: 'solid', pt: 0.5, color: C.line },
      });
    }

    if (s.layout === 'bullets') {
      slide.addText(
        s.bullets.map((b) => ({ text: b, options: { bullet: { code: '25CF' }, breakLine: true, paraSpaceAfter: 16 } })),
        { x: 0.8, y: bodyY + 0.2, w: 11.7, h: bodyH - 0.4, fontSize: 20, color: C.ink, valign: 'top' }
      );
    }

    footer();
  });

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const slug = String(deck.country || 'Total')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_');
  await pptx.writeFile({ fileName: `Copiloto_B2B_HTML_${slug}_${stamp}.pptx` });
};

// ---------------------------------------------------------------------------
// SlideDeckCard: slides 16:9 de fondo claro, navegación, miniaturas, Presentar y export
// ---------------------------------------------------------------------------
const DECK_COLORS = ['#4f46e5', '#94a3b8', '#10b981', '#f59e0b', '#ec4899', '#06b6d4'];
const DONUT_COLORS = ['#4f46e5', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#64748b', '#14b8a6'];
const DECK_W = 960;
const DECK_H = 540;

const useElementWidth = () => {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => setW(entries[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
};

const DeckChart = ({ chart, width, height }) => {
  const uid = React.useId().replace(/:/g, '');
  const { type, unit, categories, series, rrFromIndex, decimals } = chart;
  const fmt = (v) => fmtDeckValue(v, unit, decimals);
  const hasRR = rrFromIndex !== null && rrFromIndex !== undefined && type !== 'donut' && type !== 'hbar';
  const legendH = 26;
  const h = height - legendH;
  const axisTick = { fontSize: 11, fill: '#475569' };
  const rows = categories.map((name, i) => {
    const r = { name };
    series.forEach((s, j) => {
      r[`s${j}`] = s.values[i] === null ? undefined : s.values[i];
    });
    return r;
  });
  const hatch = (
    <defs>
      <pattern id={`${uid}-rr`} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="#e2e8f0" />
        <line x1="0" y1="0" x2="0" y2="6" stroke="#94a3b8" strokeWidth="2" />
      </pattern>
    </defs>
  );

  const legend = (
    <div style={{ height: legendH, display: 'flex', gap: 16, alignItems: 'center', fontSize: 11, color: '#475569', paddingLeft: 8 }}>
      {type !== 'donut' &&
        type !== 'waterfall' &&
        series.map((s, j) => (
          <span key={j} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: DECK_COLORS[j % DECK_COLORS.length], display: 'inline-block' }} />
            {s.name}
          </span>
        ))}
      {type === 'waterfall' && (
        <>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: '#10b981', display: 'inline-block' }} />Aumento
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: '#f43f5e', display: 'inline-block' }} />Disminución
          </span>
        </>
      )}
      {hasRR && (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 10, height: 10, borderRadius: 2, display: 'inline-block', border: '1px solid #94a3b8',
              backgroundImage: 'repeating-linear-gradient(45deg,#e2e8f0 0 3px,#94a3b8 3px 4px)',
            }}
          />
          Run Rate (proyección)
        </span>
      )}
    </div>
  );

  const rrLine = hasRR ? (
    <ReferenceLine
      x={categories[rrFromIndex]}
      stroke="#6366f1"
      strokeDasharray="4 4"
      label={{ value: 'Run Rate', position: 'insideTopRight', fill: '#6366f1', fontSize: 11 }}
    />
  ) : null;

  if (type === 'donut') {
    const pie = categories
      .map((c, i) => ({ name: c, value: Math.max(0, series[0].values[i] || 0) }))
      .filter((d) => d.value > 0);
    const sum = pie.reduce((a, d) => a + d.value, 0) || 1;
    return (
      <div style={{ width, height, display: 'flex', alignItems: 'center' }}>
        <PieChart width={Math.min(height, width * 0.5)} height={height}>
          <Pie data={pie} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="90%" paddingAngle={2} isAnimationActive={false}>
            {pie.map((d, i) => (
              <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
            ))}
          </Pie>
        </PieChart>
        <div style={{ flex: 1, paddingLeft: 12 }}>
          {pie.map((d, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 10, height: 10, borderRadius: 5, background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                {d.name}
              </span>
              <span style={{ fontWeight: 600 }}>
                {fmt(d.value)} · {formatPct(d.value / sum, 1)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (type === 'waterfall') {
    const vals = series[0].values.map((v) => (v === null ? 0 : v));
    let running = 0;
    const wf = vals.map((v, i) => {
      const isTotal = i === 0 || i === vals.length - 1;
      let lo;
      let hi;
      if (isTotal) {
        lo = Math.min(0, v);
        hi = Math.max(0, v);
        running = v;
      } else {
        const next = running + v;
        lo = Math.min(running, next);
        hi = Math.max(running, next);
        running = next;
      }
      const base = Math.max(0, lo);
      return {
        name: categories[i],
        base,
        span: Math.max(0, hi - base),
        fill: isTotal ? (i === 0 ? '#64748b' : '#4f46e5') : v >= 0 ? '#10b981' : '#f43f5e',
        label: isTotal || v < 0 ? fmt(v) : `+${fmt(v)}`,
      };
    });
    return (
      <div style={{ width, height }}>
        <BarChart width={width} height={h} data={wf} margin={{ top: 22, right: 12, left: 4, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="name" tick={axisTick} tickLine={false} interval={0} />
          <YAxis tickFormatter={fmt} tick={axisTick} axisLine={false} tickLine={false} width={56} domain={[0, 'auto']} />
          <Bar dataKey="base" stackId="wf" fill="transparent" isAnimationActive={false} />
          <Bar dataKey="span" stackId="wf" maxBarSize={44} isAnimationActive={false}>
            {wf.map((d, i) => (
              <Cell key={i} fill={d.fill} />
            ))}
            <LabelList dataKey="label" position="top" style={{ fontSize: 11, fontWeight: 600, fill: '#334155' }} />
          </Bar>
        </BarChart>
        {legend}
      </div>
    );
  }

  if (type === 'line') {
    const lineRows = rows.map((r, i) => {
      if (!hasRR) return r;
      return { ...r, s0: i < rrFromIndex ? r.s0 : undefined, s0rr: i >= rrFromIndex - 1 ? r.s0 : undefined };
    });
    return (
      <div style={{ width, height }}>
        <LineChart width={width} height={h} data={lineRows} margin={{ top: 18, right: 16, left: 4, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="name" tick={axisTick} tickLine={false} interval={0} />
          <YAxis tickFormatter={fmt} tick={axisTick} axisLine={false} tickLine={false} width={56} />
          {rrLine}
          {series.map((s, j) => (
            <Line key={j} type="monotone" dataKey={`s${j}`} stroke={DECK_COLORS[j % DECK_COLORS.length]} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
          ))}
          {hasRR && (
            <Line type="monotone" dataKey="s0rr" stroke="#94a3b8" strokeWidth={2.5} strokeDasharray="5 4" dot={{ r: 3, fill: '#94a3b8', stroke: '#94a3b8' }} isAnimationActive={false} />
          )}
        </LineChart>
        {legend}
      </div>
    );
  }

  const vertical = type === 'hbar';
  const stacked = type === 'stacked_bar';
  const showLabels = categories.length <= 8 && series.length <= 2 && !stacked;
  const signColor = series.length === 1 && series[0].values.some((v) => v !== null && v < 0);
  return (
    <div style={{ width, height }}>
      <BarChart
        width={width}
        height={h}
        data={rows}
        layout={vertical ? 'vertical' : 'horizontal'}
        margin={vertical ? { top: 6, right: 64, left: 8, bottom: 6 } : { top: 22, right: 12, left: 4, bottom: 4 }}
        barCategoryGap="22%"
      >
        {hatch}
        <CartesianGrid strokeDasharray="3 3" horizontal={!vertical} vertical={vertical} stroke="#e2e8f0" />
        {vertical ? (
          <>
            <XAxis type="number" tickFormatter={fmt} tick={axisTick} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: '#334155' }} tickLine={false} axisLine={false} width={104} />
          </>
        ) : (
          <>
            <XAxis dataKey="name" tick={axisTick} tickLine={false} interval={0} />
            <YAxis tickFormatter={fmt} tick={axisTick} axisLine={false} tickLine={false} width={56} />
          </>
        )}
        <ReferenceLine {...(vertical ? { x: 0 } : { y: 0 })} stroke="#94a3b8" />
        {rrLine}
        {series.map((s, j) => (
          <Bar
            key={j}
            dataKey={`s${j}`}
            name={s.name}
            stackId={stacked ? 'st' : undefined}
            fill={DECK_COLORS[j % DECK_COLORS.length]}
            maxBarSize={vertical ? 26 : 38}
            radius={stacked ? 0 : vertical ? [0, 4, 4, 0] : [4, 4, 0, 0]}
            isAnimationActive={false}
          >
            {rows.map((r, i) => {
              const v = r[`s${j}`];
              const isRR = j === 0 && hasRR && i >= rrFromIndex;
              const fill = isRR
                ? `url(#${uid}-rr)`
                : signColor && v !== undefined && v < 0
                ? '#f43f5e'
                : DECK_COLORS[j % DECK_COLORS.length];
              return <Cell key={i} fill={fill} />;
            })}
            {showLabels && (
              <LabelList dataKey={`s${j}`} position={vertical ? 'right' : 'top'} formatter={fmt} style={{ fontSize: 11, fontWeight: 600, fill: '#334155' }} />
            )}
          </Bar>
        ))}
      </BarChart>
      {legend}
    </div>
  );
};

const DeckSlideView = ({ slide, index, total, deckTitle, deckSubtitle, deckCountry }) => {
  const s = slide;
  const isCover = s.layout === 'title';
  const longTitle = s.title.length > 90;
  const trendStyle = (t) =>
    t === 'up' ? { color: '#047857', background: '#ecfdf5' } : t === 'down' ? { color: '#be123c', background: '#fff1f2' } : { color: '#475569', background: '#f1f5f9' };
  const bodyH = DECK_H - 108 - 34 - (s.takeaway ? 52 : 0);

  const bulletList = (items, size) => (
    <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {items.map((b, i) => (
        <li key={i} style={{ display: 'flex', gap: 10, fontSize: size, lineHeight: 1.35, color: '#1e293b' }}>
          <span style={{ width: 8, height: 8, borderRadius: 4, background: '#4f46e5', marginTop: size * 0.5 - 4, flexShrink: 0 }} />
          <span>{b}</span>
        </li>
      ))}
    </ul>
  );

  if (isCover) {
    return (
      <div style={{ width: DECK_W, height: DECK_H, background: '#ffffff', color: '#0f172a', position: 'relative', overflow: 'hidden', fontFamily: 'inherit' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 14, background: '#4f46e5' }} />
        <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 300, background: '#eef2ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 14, color: '#6366f1', fontWeight: 600, letterSpacing: 2 }}>MERCADO</div>
            <div style={{ fontSize: 40, fontWeight: 800, color: '#4f46e5', marginTop: 6 }}>{deckCountry || 'Total'}</div>
          </div>
        </div>
        <div style={{ position: 'absolute', left: 64, top: 0, bottom: 0, width: 540, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div style={{ fontSize: 13, color: '#6366f1', fontWeight: 700, letterSpacing: 2, marginBottom: 14 }}>COPILOTO EJECUTIVO B2B</div>
          <div style={{ fontSize: 40, fontWeight: 800, lineHeight: 1.12 }}>{s.title}</div>
          {(s.subtitle || deckSubtitle) && <div style={{ fontSize: 20, color: '#475569', marginTop: 16 }}>{s.subtitle || deckSubtitle}</div>}
          {s.takeaway && <div style={{ fontSize: 14, color: '#6366f1', marginTop: 28, fontStyle: 'italic' }}>{s.takeaway}</div>}
        </div>
        <div style={{ position: 'absolute', left: 64, bottom: 14, fontSize: 11, color: '#64748b' }}>
          {s.source || 'The Hub'} · 1 / {total}
        </div>
      </div>
    );
  }

  return (
    <div style={{ width: DECK_W, height: DECK_H, background: '#ffffff', color: '#0f172a', display: 'flex', flexDirection: 'column', overflow: 'hidden', fontFamily: 'inherit' }}>
      <div style={{ padding: '26px 44px 0', height: 108, flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 14 }}>
          <div style={{ width: 5, borderRadius: 3, background: '#4f46e5', flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: longTitle ? 22 : 26, fontWeight: 700, lineHeight: 1.2, color: '#0f172a',
                display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
              }}
            >
              {s.title}
            </div>
            {s.subtitle && <div style={{ fontSize: 13, color: '#64748b', marginTop: 6 }}>{s.subtitle}</div>}
          </div>
        </div>
      </div>

      <div style={{ padding: '0 44px', height: bodyH, flexShrink: 0 }}>
        {s.layout === 'kpis' && (
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${s.kpis.length > 5 ? 3 : s.kpis.length}, 1fr)`, gap: 14, height: bodyH - 8, alignContent: 'center' }}>
            {s.kpis.map((k, i) => (
              <div key={i} style={{ border: '1px solid #e2e8f0', background: '#f8fafc', borderRadius: 12, padding: '18px 16px' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', letterSpacing: 1, textTransform: 'uppercase' }}>{k.label}</div>
                <div style={{ fontSize: 32, fontWeight: 800, marginTop: 8, color: '#0f172a' }}>{k.value}</div>
                {k.delta && (
                  <div style={{ display: 'inline-block', marginTop: 10, fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 6, ...trendStyle(k.trend) }}>
                    {k.trend === 'up' ? '▲ ' : k.trend === 'down' ? '▼ ' : ''}
                    {k.delta}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {s.layout === 'chart' && s.chart && <DeckChart chart={s.chart} width={DECK_W - 88} height={bodyH - 8} />}

        {s.layout === 'chart_bullets' && s.chart && (
          <div style={{ display: 'flex', gap: 24 }}>
            <DeckChart chart={s.chart} width={560} height={bodyH - 8} />
            <div style={{ flex: 1, paddingTop: 20 }}>{bulletList(s.bullets, 16)}</div>
          </div>
        )}

        {s.layout === 'bullets' && <div style={{ paddingTop: 28 }}>{bulletList(s.bullets, 22)}</div>}

        {s.layout === 'table' && s.table && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: s.table.rows.length > 8 ? 12 : 14, marginTop: 8 }}>
            <thead>
              <tr>
                {s.table.columns.map((c, i) => (
                  <th key={i} style={{ textAlign: i === 0 ? 'left' : 'right', background: '#eef2ff', color: '#312e81', padding: '7px 10px', fontWeight: 700 }}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.table.rows.map((r, ri) => (
                <tr key={ri} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  {r.map((cell, ci) => (
                    <td
                      key={ci}
                      style={{
                        textAlign: ci === 0 ? 'left' : 'right', padding: '6px 10px', fontWeight: ci === 0 ? 600 : 500,
                        color: ci === 0 ? '#0f172a' : /^\s*\+\d/.test(cell) ? '#047857' : /^\s*[-−]\$?\d/.test(cell) ? '#be123c' : '#1e293b',
                      }}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {s.takeaway && (
        <div style={{ margin: '0 44px', padding: '9px 14px', background: '#eef2ff', borderLeft: '4px solid #4f46e5', borderRadius: 6, fontSize: 14, color: '#312e81', fontWeight: 500 }}>
          {s.takeaway}
        </div>
      )}

      <div style={{ marginTop: 'auto', height: 34, borderTop: '1px solid #e2e8f0', padding: '0 44px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: '#64748b', flexShrink: 0 }}>
        <span>
          {s.source || 'The Hub'} · {deckTitle}
        </span>
        <span style={{ fontWeight: 600 }}>
          {index + 1} / {total}
        </span>
      </div>
    </div>
  );
};

const ScaledSlide = ({ width, children }) => {
  const k = width / DECK_W;
  return (
    <div style={{ width, height: DECK_H * k, position: 'relative', overflow: 'hidden' }}>
      <div style={{ width: DECK_W, height: DECK_H, transform: `scale(${k})`, transformOrigin: 'top left', position: 'absolute', top: 0, left: 0 }}>
        {children}
      </div>
    </div>
  );
};

const SlideDeckCard = ({ deck, darkMode }) => {
  const [idx, setIdx] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [vp, setVp] = useState({ w: 1280, h: 720 });
  const [mainRef, mainW] = useElementWidth();
  const total = deck.slides.length;
  const safeIdx = Math.min(idx, total - 1);
  const go = (d) => setIdx((i) => Math.min(total - 1, Math.max(0, i + d)));

  useEffect(() => {
    if (!presenting) return undefined;
    const update = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    update();
    const onKey = (e) => {
      if (e.key === 'Escape') setPresenting(false);
      else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        go(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', update);
    };
  }, [presenting, total]);

  const handleExport = async () => {
    setExporting(true);
    setExportError('');
    try {
      await exportDeckToPptx(deck);
    } catch (err) {
      setExportError(`No se pudo exportar: ${err?.message || err}`);
    } finally {
      setExporting(false);
    }
  };

  const slideProps = (i) => ({
    slide: deck.slides[i],
    index: i,
    total,
    deckTitle: deck.title,
    deckSubtitle: deck.subtitle,
    deckCountry: deck.country,
  });
  const btn = `inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
    darkMode ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
  }`;
  const presW = Math.max(320, Math.min(vp.w - 32, ((vp.h - 84) * 16) / 9));

  return (
    <div className={`mt-2.5 rounded-xl border p-3 ${darkMode ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50/90 border-slate-200'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="min-w-0">
          <div className="text-xs font-bold truncate">{deck.title}</div>
          <div className={`text-[10px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {total} slide{total > 1 ? 's' : ''} · {deck.subtitle || `FY27 YTD (${YTD_TXT})`}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button className={btn} onClick={() => setPresenting(true)}>
            <Presentation className="w-3.5 h-3.5" />
            Presentar
          </button>
          <button className={btn} onClick={handleExport} disabled={exporting}>
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Exportar PPTX
          </button>
        </div>
      </div>

      <div ref={mainRef} className="w-full rounded-lg overflow-hidden border border-slate-300/70 shadow-sm bg-white">
        {mainW > 0 && (
          <ScaledSlide width={mainW}>
            <DeckSlideView {...slideProps(safeIdx)} />
          </ScaledSlide>
        )}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <button className={btn} onClick={() => go(-1)} disabled={safeIdx === 0}>
          <ChevronLeft className="w-3.5 h-3.5" />
          Anterior
        </button>
        <span className={`text-[11px] font-semibold tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
          {safeIdx + 1} / {total}
        </span>
        <button className={btn} onClick={() => go(1)} disabled={safeIdx === total - 1}>
          Siguiente
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {total > 1 && (
        <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
          {deck.slides.map((_, i) => (
            <button
              key={i}
              onClick={() => setIdx(i)}
              className={`relative shrink-0 rounded-md overflow-hidden border-2 cursor-pointer transition-colors ${
                i === safeIdx ? 'border-indigo-500' : darkMode ? 'border-slate-700 hover:border-slate-500' : 'border-slate-200 hover:border-slate-400'
              }`}
              aria-label={`Ir a la slide ${i + 1}`}
            >
              <div className="pointer-events-none bg-white">
                <ScaledSlide width={128}>
                  <DeckSlideView {...slideProps(i)} />
                </ScaledSlide>
              </div>
              <span className="absolute top-0.5 left-0.5 text-[9px] font-bold bg-indigo-600 text-white rounded px-1">{i + 1}</span>
            </button>
          ))}
        </div>
      )}

      {exportError && <div className="mt-2 text-[11px] text-rose-400">{exportError}</div>}

      {presenting && (
        <div className="fixed inset-0 z-[100] bg-black/95 flex flex-col items-center justify-center" onClick={() => go(1)}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setPresenting(false);
            }}
            className="absolute top-3 right-4 text-white/80 hover:text-white cursor-pointer"
            aria-label="Salir de la presentación"
          >
            <X className="w-6 h-6" />
          </button>
          <div onClick={(e) => e.stopPropagation()} className="rounded-md overflow-hidden shadow-2xl">
            <ScaledSlide width={presW}>
              <DeckSlideView {...slideProps(safeIdx)} />
            </ScaledSlide>
          </div>
          <div className="mt-3 flex items-center gap-4 text-white/80 text-xs" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => go(-1)} disabled={safeIdx === 0} className="px-3 py-1 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer">
              ← Anterior
            </button>
            <span className="tabular-nums">
              {safeIdx + 1} / {total} · Esc para salir
            </span>
            <button onClick={() => go(1)} disabled={safeIdx === total - 1} className="px-3 py-1 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer">
              Siguiente →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 7. COMPONENTES VISUALES DE TAB 1 (RECHARTS)
// ============================================================================

const YoYBadge = ({ value, darkMode, size = 'sm' }) => {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-full font-medium tabular-nums ${
          size === 'xs' ? 'text-[11px]' : 'text-xs'
        } ${darkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-500'}`}
      >
        –
      </span>
    );
  }
  const isPositive = value > 0.0005;
  const isNegative = value < -0.0005;

  let colorClass = darkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600';
  if (isPositive) {
    colorClass = darkMode
      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
      : 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  } else if (isNegative) {
    colorClass = darkMode
      ? 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
      : 'bg-rose-50 text-rose-700 border border-rose-200';
  }

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold tabular-nums ${
        size === 'xs' ? 'text-[11px]' : 'text-xs'
      } ${colorClass}`}
    >
      {isPositive && <TrendingUp className="w-3 h-3" />}
      {isNegative && <TrendingDown className="w-3 h-3" />}
      {formatYoY(value)}
    </span>
  );
};

// Gráfico Principal Mensual (Recharts ComposedChart: Barras Real + Barras Rayadas RR + Línea LY)
// Card KPI de Tab 1 con pill MTD / YTD.
// MTD = último mes real cerrado (Nov, índice 7) vs mismo mes LY · YTD = Abr–Nov (índices 0..7) vs LY.
const lastClosedIdx = () => CLOSED_N - 1;   // último mes real cerrado (lo fija hydrateLive)
const KpiPeriodCard = ({ metric, monthlySeries, darkMode }) => {
  const [period, setPeriod] = useState('mtd'); // MTD es la vista principal
  const label = { gb: 'GB', nr: 'NR', oc: METRIC_META.oc.short }[metric];   // base gestión: 'FVM'
  const pick = (key, field) => {
    const rows = monthlySeries[key] || [];
    if (period === 'mtd') return rows[lastClosedIdx()]?.[field] ?? 0;
    return rows.slice(0, lastClosedIdx() + 1).reduce((s, r) => s + (r[field] || 0), 0);
  };
  const cur = pick(metric, 'fy27');
  const ly = pick(metric, 'fy26');
  const yoy = calcYoY(cur, ly);
  const delta = cur - ly;
  const monthLabel = monthlySeries[metric]?.[lastClosedIdx()]?.month || 'Nov';

  // Ratio de apoyo: Take Rate en NR, Margen OC/NR en OC, Ticket en GB
  let ratio = null;
  if (metric === 'nr') {
    const gb = pick('gb', 'fy27');
    const gbLy = pick('gb', 'fy26');
    ratio = { label: 'Take Rate', cur: gb ? cur / gb : null, ly: gbLy ? ly / gbLy : null, kind: 'pct' };
  } else if (metric === 'oc') {
    const nr = pick('nr', 'fy27');
    const nrLy = pick('nr', 'fy26');
    ratio = { label: 'Margen ' + METRIC_META.oc.short + '/NR', cur: nr ? cur / nr : null, ly: nrLy ? ly / nrLy : null, kind: 'pct' };
  } else {
    const ord = pick('ord', 'fy27');
    const ordLy = pick('ord', 'fy26');
    ratio = { label: 'Ticket', cur: ord ? cur / ord : null, ly: ordLy ? ly / ordLy : null, kind: 'usd' };
  }
  const fmtRatio = (v) => (v === null ? '–' : ratio.kind === 'pct' ? formatPct(v) : formatUSD(v, false));

  return (
    <div
      className={`rounded-2xl border p-4 ${
        darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {label} {period === 'mtd' ? `MTD · ${monthLabel}` : `YTD · ${YTD_TXT}`}
        </span>
        <div
          role="group"
          aria-label={`Período ${label}`}
          className={`inline-flex p-0.5 rounded-full border text-[10.5px] font-semibold ${
            darkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-100 border-slate-200'
          }`}
        >
          {['mtd', 'ytd'].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              aria-pressed={period === p}
              className={`px-2.5 py-0.5 rounded-full uppercase transition-colors cursor-pointer ${
                period === p
                  ? 'bg-indigo-600 text-white'
                  : darkMode
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className={`text-2xl font-bold tracking-tight tabular-nums ${cur < 0 ? 'text-rose-400' : ''}`}>
          {formatUSD(cur)}
        </span>
        <YoYBadge value={yoy} darkMode={darkMode} />
      </div>
      <div
        className={`mt-2.5 pt-2 border-t flex items-center justify-between text-xs tabular-nums ${
          darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-100 text-slate-500'
        }`}
      >
        <span>LY: {formatUSD(ly)}</span>
        <span className={`font-semibold ${delta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
          Δ {formatDeltaUSD(delta)}
        </span>
      </div>
      <div className={`mt-1.5 flex items-center justify-between text-xs tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
        <span>{ratio.label}</span>
        <span>
          <span className={`font-semibold ${ratio.cur !== null && ratio.cur < 0 ? 'text-rose-400' : darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
            {fmtRatio(ratio.cur)}
          </span>{' '}
          <span className="text-[11px]">(LY {fmtRatio(ratio.ly)})</span>
        </span>
      </div>
    </div>
  );
};

// Redondea hacia arriba a un valor "lindo" × 10^n (ejes con ticks parejos)
const niceCeil = (v) => {
  if (!Number.isFinite(v) || v <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(v));
  const f = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x * p >= v);
  return f * p;
};

const MonthlyEvolutionChart = ({
  monthlySeries,
  metric,
  onMetricChange,
  darkMode,
  countryLabel,
}) => {
  const currentMeta = METRIC_META[metric] || METRIC_META.gb;
  const data = monthlySeries[metric];
  // Comparación de la serie FY27 contra LY, BGT, FC1, RR o LRR
  const [compare, setCompare] = useState('ly');
  const cmpMeta = SCENARIO_META[compare];
  const cmpKey = compare === 'ly' ? 'fy26' : compare;
  // Con RR la línea ya es la proyección: las barras quedan solo con los meses reales
  const chartData = data.map((d) => {
    const cmp = d[cmpKey];
    return {
      ...d,
      bar: compare === 'rr' && d.isRR ? null : d.fy27,
      cmp,
      cmpDelta: cmp === null || cmp === undefined ? null : d.fy27 - cmp,
      cmpVar: cmp === null || cmp === undefined ? null : calcYoY(d.fy27, cmp),
    };
  });

  const CustomTooltip = ({ active, payload }) => {
    if (!active || !payload || !payload.length) return null;
    const d = payload[0].payload;
    return (
      <div
        className={`rounded-xl border p-3 shadow-xl text-xs tabular-nums ${
          darkMode
            ? 'bg-slate-900/95 border-slate-700 text-slate-100'
            : 'bg-white/95 border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-center justify-between gap-4 mb-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <span className="font-bold text-sm">{d.fullMonth}</span>
          <span
            className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
              d.isRR
                ? darkMode
                  ? 'bg-slate-800 text-slate-300'
                  : 'bg-slate-200 text-slate-700'
                : darkMode
                ? 'bg-indigo-500/20 text-indigo-300'
                : 'bg-indigo-50 text-indigo-700'
            }`}
          >
            {d.isRR ? 'Run Rate (Proy.)' : 'YTD Real'}
          </span>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-1.5">
              <span
                className={`w-2.5 h-2.5 rounded-xs inline-block ${
                  d.isRR ? 'bg-slate-400' : 'bg-indigo-500'
                }`}
              />
              FY27:
            </span>
            <span className="font-bold">{currentMeta.format(d.fy27)}</span>
          </div>
          <div className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: cmpMeta.color }} />
              {cmpMeta.label}:
            </span>
            <span className="font-semibold">{d.cmp === null || d.cmp === undefined || Number.isNaN(d.cmp) ? 's/d' : currentMeta.format(d.cmp)}</span>
          </div>
          <div className="flex items-center justify-between gap-6 pt-1 border-t border-dashed border-slate-200 dark:border-slate-800">
            <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>Var. vs {cmpMeta.short}:</span>
            <div className="flex items-center gap-1.5">
              <span className="font-medium">{d.cmpDelta === null || d.cmpDelta === undefined || Number.isNaN(d.cmpDelta) ? 's/d' : currentMeta.deltaFmt(d.cmpDelta)}</span>
              <YoYBadge value={d.cmpVar} darkMode={darkMode} size="xs" />
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`rounded-2xl border p-5 transition-colors ${
        darkMode
          ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20'
          : 'bg-white border-slate-200/90 shadow-sm'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={`text-base font-semibold tracking-tight ${darkMode ? 'text-white' : 'text-slate-900'}`}>
              Evolución Mensual FY27 vs {cmpMeta.short} · {currentMeta.label}
            </h2>
            <span
              className={`text-xs font-semibold px-2.5 py-0.5 rounded-md ${
                darkMode ? 'bg-indigo-500/15 text-indigo-300' : 'bg-indigo-50 text-indigo-700'
              }`}
            >
              {countryLabel}
            </span>
          </div>
          <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Año fiscal Abr–Mar · Barras índigo = YTD Real ({YTD_TXT}) · Barras grises rayadas = Run Rate ({RR_TXT})
          </p>
        </div>

        <div
          className={`inline-flex p-1 rounded-xl border self-start sm:self-auto ${
            darkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200/80'
          }`}
        >
          {[
            { id: 'gb', label: 'GB' },
            { id: 'nr', label: 'NR' },
            { id: 'oc', label: 'OC' },
            { id: 'ord', label: 'Órdenes' },
          ].map((tab) => {
            const active = metric === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onMetricChange(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? darkMode
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white text-indigo-700 shadow-sm'
                    : darkMode
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Leyenda */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 text-xs">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-indigo-500 inline-block" />
            <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>FY27 Real ({YTD_TXT})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span
              className={`w-3 h-3 rounded-xs inline-block border border-dashed ${
                darkMode ? 'bg-slate-700 border-slate-400' : 'bg-slate-300 border-slate-500'
              }`}
            />
            <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>FY27 Run Rate ({RR_TXT})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3.5 h-0.5 inline-block relative" style={{ background: cmpMeta.color }}>
              <span className="w-2 h-2 rounded-full absolute -top-[3px] left-[3px]" style={{ background: cmpMeta.color }} />
            </span>
            <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>{cmpMeta.label}</span>
            {!chartData.some((d) => d.cmp !== null && d.cmp !== undefined && !Number.isNaN(d.cmp)) && (
              <span className="text-[11px] font-semibold text-amber-500" title="Este escenario no tiene dato real para el país / métrica elegidos">s/d</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-[11px] font-semibold ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Comparar vs</span>
          <div
            role="group"
            aria-label="Escenario de comparación"
            className={`inline-flex p-0.5 rounded-full border ${darkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-100 border-slate-200'}`}
          >
            {['ly', 'bgt', 'fc1', 'rr', 'lrr'].map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={compare === k}
                title={SCENARIO_META[k].label}
                onClick={() => setCompare(k)}
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  compare === k
                    ? 'bg-indigo-600 text-white'
                    : darkMode
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {SCENARIO_META[k].short}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="h-[295px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 30, right: 16, left: 6, bottom: 4 }}>
            <defs>
              <pattern
                id="rrStripeMain"
                width="6"
                height="6"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <rect width="6" height="6" fill={darkMode ? '#334155' : '#cbd5e1'} />
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="6"
                  stroke={darkMode ? '#64748b' : '#94a3b8'}
                  strokeWidth="2.2"
                />
              </pattern>
            </defs>
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke={darkMode ? '#1e293b' : '#f1f5f9'}
            />
            <XAxis
              dataKey="month"
              tick={{ fill: darkMode ? '#94a3b8' : '#475569', fontSize: 12, fontWeight: 500 }}
              axisLine={{ stroke: darkMode ? '#334155' : '#cbd5e1' }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(v) => currentMeta.format(v)}
              // margen arriba para el valor de cada barra, redondeado a un múltiplo "lindo" para ticks parejos
              domain={[(min) => (min < 0 ? -niceCeil(-min * 1.2) : 0), (max) => (max > 0 ? niceCeil(max * 1.12) : 0)]}
              tickCount={5}
              tick={{ fill: darkMode ? '#94a3b8' : '#64748b', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={58}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ fill: darkMode ? 'rgba(99,102,241,0.12)' : 'rgba(99,102,241,0.06)', stroke: 'none' }} />
            <ReferenceLine y={0} stroke={darkMode ? '#475569' : '#94a3b8'} strokeWidth={1} />
            <ReferenceArea
              x1="Dic"
              x2="Mar"
              fill={darkMode ? '#64748b' : '#94a3b8'}
              fillOpacity={darkMode ? 0.08 : 0.12}
              stroke="none"
              ifOverflow="extendDomain"
              label={{
                value: `Run Rate (${RR_TXT})`,
                position: 'top',
                offset: 8,
                fill: darkMode ? '#94a3b8' : '#64748b',
                fontSize: 11,
                fontWeight: 600,
              }}
            />
            <Bar dataKey="bar" radius={[5, 5, 0, 0]} maxBarSize={38}>
              {chartData.map((entry, index) => (
                <Cell
                  key={`cell-${index}`}
                  fill={entry.isRR ? 'url(#rrStripeMain)' : '#6366f1'}
                  stroke={entry.isRR ? (darkMode ? '#64748b' : '#94a3b8') : 'none'}
                  strokeDasharray={entry.isRR ? '3 2' : '0'}
                />
              ))}
              {/* Valor sobre cada barra: real en índigo, Run Rate en gris */}
              <LabelList
                dataKey="bar"
                content={({ x, y, width, height, value, index }) => {
                  if (value === null || value === undefined) return null;
                  const isRR = chartData[index]?.isRR;
                  // en barras negativas (ej. OC) la etiqueta va debajo
                  const neg = value < 0;
                  const ty = neg ? y + Math.abs(height) + 12 : y - 6;
                  return (
                    <text
                      x={x + width / 2}
                      y={ty}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight={600}
                      fill={isRR ? (darkMode ? '#94a3b8' : '#64748b') : darkMode ? '#c7d2fe' : '#3730a3'}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {currentMeta.format(value)}
                    </text>
                  );
                }}
              />
            </Bar>
            <Line
              type="monotone"
              dataKey="cmp"
              stroke={cmpMeta.color}
              strokeWidth={2.5}
              strokeDasharray={compare === 'ly' ? undefined : '6 3'}
              connectNulls
              dot={{ r: 3.5, fill: darkMode ? '#0f172a' : '#ffffff', stroke: cmpMeta.color, strokeWidth: 2 }}
              activeDot={{ r: 5.5, fill: cmpMeta.color }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

// Gráfico Horizontal Recharts: Crecimiento YoY por Mercado (3 series: GB, NR, OC)
const MarketYoYChart = ({ marketRows, selectedCountry, onSelectCountry, darkMode }) => {
  const chartData = useMemo(
    () =>
      marketRows.map((r) => ({
        country: r.country,
        flag: r.flag,
        yoyGB: Number(((r.yoyGB || 0) * 100).toFixed(1)),
        yoyNR: Number(((r.yoyNR || 0) * 100).toFixed(1)),
        yoyOC: Number((Math.max(-120, Math.min(120, (r.yoyOC || 0) * 100))).toFixed(1)),
        rawYoyOC: r.yoyOC,
      })),
    [marketRows]
  );

  const CustomYoYTooltip = ({ active, payload }) => {
    if (!active || !payload || !payload.length) return null;
    const d = payload[0].payload;
    return (
      <div
        className={`rounded-xl border p-3 shadow-xl text-xs tabular-nums ${
          darkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="font-bold mb-1.5">
          {d.flag} {d.country} · YoY YTD
        </div>
        <div className="space-y-1">
          <div className="flex justify-between gap-4">
            <span className="text-indigo-400 font-medium">GB YoY:</span>
            <span className="font-bold">{d.yoyGB >= 0 ? `+${d.yoyGB}%` : `${d.yoyGB}%`}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-cyan-400 font-medium">NR YoY:</span>
            <span className="font-bold">{d.yoyNR >= 0 ? `+${d.yoyNR}%` : `${d.yoyNR}%`}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-emerald-400 font-medium">OC YoY:</span>
            <span className="font-bold">{formatYoY(d.rawYoyOC)}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`rounded-2xl border p-5 flex flex-col justify-between h-full transition-colors ${
        darkMode
          ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20'
          : 'bg-white border-slate-200/90 shadow-sm'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2 mb-2">
          <div>
            <h3 className={`text-base font-semibold tracking-tight ${darkMode ? 'text-white' : 'text-slate-900'}`}>
              Crecimiento YoY por Mercado
            </h3>
            <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Variación % YTD ({YTD_TXT}) · Clic en un país para filtrar tablero
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 mt-2 mb-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500 inline-block" />
            <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>GB YoY %</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-cyan-500 inline-block" />
            <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>NR YoY %</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
            <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>OC YoY %</span>
          </div>
        </div>
      </div>

      <div className="h-[360px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 4, right: 18, left: 10, bottom: 4 }}
            barCategoryGap="22%"
            onClick={(state) => {
              if (state && state.activeLabel) {
                const clicked = state.activeLabel;
                onSelectCountry(selectedCountry === clicked ? 'Total' : clicked);
              }
            }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              horizontal={false}
              stroke={darkMode ? '#1e293b' : '#f1f5f9'}
            />
            <XAxis
              type="number"
              tickFormatter={(v) => `${v}%`}
              tick={{ fill: darkMode ? '#94a3b8' : '#64748b', fontSize: 11 }}
              axisLine={{ stroke: darkMode ? '#334155' : '#cbd5e1' }}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="country"
              width={74}
              tick={({ x, y, payload }) => {
                const isSel = selectedCountry === payload.value;
                return (
                  <text
                    x={x - 6}
                    y={y + 4}
                    textAnchor="end"
                    fontSize={12}
                    fontWeight={isSel ? 700 : 500}
                    fill={
                      isSel
                        ? darkMode
                          ? '#a5b4fc'
                          : '#4f46e5'
                        : darkMode
                        ? '#cbd5e1'
                        : '#334155'
                    }
                  >
                    {payload.value}
                  </text>
                );
              }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomYoYTooltip />} cursor={{ fill: darkMode ? 'rgba(99,102,241,0.14)' : 'rgba(99,102,241,0.06)', stroke: 'none' }} />
            <ReferenceLine x={0} stroke={darkMode ? '#475569' : '#94a3b8'} strokeWidth={1.2} />
            <Bar dataKey="yoyGB" radius={[0, 3, 3, 0]} className="cursor-pointer">
              {chartData.map((entry, idx) => {
                const dimmed = selectedCountry !== 'Total' && selectedCountry !== entry.country;
                return <Cell key={`gb-${idx}`} fill="#6366f1" fillOpacity={dimmed ? 0.3 : 1} />;
              })}
            </Bar>
            <Bar dataKey="yoyNR" radius={[0, 3, 3, 0]} className="cursor-pointer">
              {chartData.map((entry, idx) => {
                const dimmed = selectedCountry !== 'Total' && selectedCountry !== entry.country;
                return <Cell key={`nr-${idx}`} fill="#06b6d4" fillOpacity={dimmed ? 0.3 : 1} />;
              })}
            </Bar>
            <Bar dataKey="yoyOC" radius={[0, 3, 3, 0]} className="cursor-pointer">
              {chartData.map((entry, idx) => {
                const dimmed = selectedCountry !== 'Total' && selectedCountry !== entry.country;
                const color = entry.yoyOC < 0 ? '#f43f5e' : '#10b981';
                return <Cell key={`oc-${idx}`} fill={color} fillOpacity={dimmed ? 0.3 : 1} />;
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

// Tabla Detalle por Mercado YTD (Ordenable + OPS + RG y Total fijos al pie)
const MarketDetailTable = ({
  marketRows,
  opsRgRow,
  totalRow,
  selectedCountry,
  onSelectCountry,
  darkMode,
}) => {
  const [sortConfig, setSortConfig] = useState({ key: 'gb27', direction: 'desc' });

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'desc' ? 'asc' : 'desc',
    }));
  };

  const sortedRows = useMemo(() => {
    const copy = [...marketRows];
    copy.sort((a, b) => {
      const valA = a[sortConfig.key];
      const valB = b[sortConfig.key];
      if (typeof valA === 'string') {
        return sortConfig.direction === 'asc'
          ? valA.localeCompare(valB)
          : valB.localeCompare(valA);
      }
      const numA = valA ?? -Infinity;
      const numB = valB ?? -Infinity;
      return sortConfig.direction === 'asc' ? numA - numB : numB - numA;
    });
    return copy;
  }, [marketRows, sortConfig]);

  const SortIcon = ({ colKey }) => {
    if (sortConfig.key !== colKey) {
      return <ArrowUpDown className="w-3 h-3 opacity-35 inline ml-1" />;
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-indigo-500 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 text-indigo-500 inline ml-1" />
    );
  };

  const columns = [
    { key: 'country', label: 'País', align: 'left' },
    { key: 'gb27', label: 'GB', align: 'right' },
    { key: 'yoyGB', label: 'YoY', align: 'right' },
    { key: 'nr27', label: 'NR', align: 'right' },
    { key: 'yoyNR', label: 'YoY', align: 'right' },
    { key: 'takeRate', label: 'NR/GB', align: 'right' },
    { key: 'oc27', label: 'OC', align: 'right' },
    { key: 'yoyOC', label: 'YoY', align: 'right' },
    { key: 'ocMargin', label: 'OC/NR', align: 'right' },
    { key: 'ord27', label: 'Órdenes', align: 'right' },
    { key: 'yoyOrd', label: 'YoY', align: 'right' },
  ];

  const renderYoYCell = (val) => {
    if (val === null || val === undefined || Number.isNaN(val)) {
      return <span className={darkMode ? 'text-slate-500' : 'text-slate-400'}>–</span>;
    }
    const isPos = val > 0.0005;
    const isNeg = val < -0.0005;
    return (
      <span
        className={`font-medium tabular-nums ${
          isPos
            ? darkMode
              ? 'text-emerald-400'
              : 'text-emerald-600'
            : isNeg
            ? darkMode
              ? 'text-rose-400'
              : 'text-rose-600'
            : darkMode
            ? 'text-slate-400'
            : 'text-slate-500'
        }`}
      >
        {formatYoY(val)}
      </span>
    );
  };

  return (
    <div
      className={`rounded-2xl border p-5 flex flex-col justify-between h-full transition-colors ${
        darkMode
          ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20'
          : 'bg-white border-slate-200/90 shadow-sm'
      }`}
    >
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className={`text-base font-semibold tracking-tight ${darkMode ? 'text-white' : 'text-slate-900'}`}>
              Detalle por Mercado · YTD ({YTD_TXT})
            </h3>
            <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Ordenable por cualquier columna · Filas fijas: OPS + RG y Total B2B HTML
            </p>
          </div>
          {selectedCountry !== 'Total' && (
            <button
              onClick={() => onSelectCountry('Total')}
              className={`text-xs font-medium px-2.5 py-1 rounded-lg border self-start cursor-pointer transition-colors ${
                darkMode
                  ? 'bg-slate-800 border-slate-700 text-indigo-300 hover:bg-slate-700'
                  : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              Ver Total ({selectedCountry} ✕)
            </button>
          )}
        </div>

        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr
                className={`border-b text-[11px] uppercase tracking-wider ${
                  darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'
                }`}
              >
                {columns.map((col, i) => (
                  <th
                    key={`${col.key}-${i}`}
                    onClick={() => handleSort(col.key)}
                    className={`py-2.5 px-2 font-semibold cursor-pointer select-none whitespace-nowrap transition-colors ${
                      col.align === 'left' ? 'text-left' : 'text-right'
                    } ${darkMode ? 'hover:text-slate-200' : 'hover:text-slate-900'}`}
                  >
                    {col.label}
                    <SortIcon colKey={col.key} />
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className={`divide-y ${darkMode ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
              {sortedRows.map((row) => {
                const isSelected = selectedCountry === row.country;
                return (
                  <tr
                    key={row.country}
                    onClick={() => onSelectCountry(isSelected ? 'Total' : row.country)}
                    className={`cursor-pointer transition-colors tabular-nums ${
                      isSelected
                        ? darkMode
                          ? 'bg-indigo-600/20 text-white'
                          : 'bg-indigo-50/90 text-slate-900'
                        : darkMode
                        ? 'hover:bg-slate-800/60 text-slate-200'
                        : 'hover:bg-slate-50/90 text-slate-700'
                    }`}
                  >
                    <td
                      className={`py-2.5 px-2 font-semibold whitespace-nowrap ${
                        isSelected ? 'border-l-2 border-indigo-500' : ''
                      }`}
                    >
                      <span className="mr-1.5">{row.flag}</span>
                      {row.country}
                    </td>
                    <td className="py-2.5 px-2 text-right font-semibold whitespace-nowrap">
                      {formatUSD(row.gb27)}
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      {renderYoYCell(row.yoyGB)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-medium whitespace-nowrap">
                      {formatUSD(row.nr27)}
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      {renderYoYCell(row.yoyNR)}
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      {formatPct(row.takeRate)}
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right font-medium whitespace-nowrap ${
                        row.oc27 < 0 ? (darkMode ? 'text-rose-400' : 'text-rose-600') : ''
                      }`}
                    >
                      {formatUSD(row.oc27)}
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      {renderYoYCell(row.yoyOC)}
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right whitespace-nowrap ${
                        (row.ocMargin ?? 0) < 0 ? (darkMode ? 'text-rose-400' : 'text-rose-600') : ''
                      }`}
                    >
                      {formatPct(row.ocMargin)}
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      {formatOrders(row.ord27, true)}
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      {renderYoYCell(row.yoyOrd)}
                    </td>
                  </tr>
                );
              })}
            </tbody>

            <tfoot className={`border-t-2 tabular-nums ${darkMode ? 'border-slate-700' : 'border-slate-300'}`}>
              {!opsRgRow.na && (
              <tr className={`text-xs ${darkMode ? 'bg-slate-800/40 text-slate-400' : 'bg-slate-50/80 text-slate-500'}`}>
                <td className="py-2.5 px-2 font-medium whitespace-nowrap">
                  OPS + RG <span className="text-[10px] opacity-75">(Central)</span>
                </td>
                <td className="py-2.5 px-2 text-right">–</td>
                <td className="py-2.5 px-2 text-right">–</td>
                <td className={`py-2.5 px-2 text-right font-medium ${darkMode ? 'text-rose-400/90' : 'text-rose-600'}`}>
                  {formatUSD(opsRgRow.nr27)}
                </td>
                <td className="py-2.5 px-2 text-right">{renderYoYCell(opsRgRow.yoyNR)}</td>
                <td className="py-2.5 px-2 text-right">–</td>
                <td className={`py-2.5 px-2 text-right font-medium ${darkMode ? 'text-rose-400/90' : 'text-rose-600'}`}>
                  {formatUSD(opsRgRow.oc27)}
                </td>
                <td className="py-2.5 px-2 text-right">{renderYoYCell(opsRgRow.yoyOC)}</td>
                <td className="py-2.5 px-2 text-right">–</td>
                <td className="py-2.5 px-2 text-right">–</td>
                <td className="py-2.5 px-2 text-right">–</td>
              </tr>
              )}

              <tr
                onClick={() => onSelectCountry('Total')}
                className={`font-bold cursor-pointer transition-colors ${
                  selectedCountry === 'Total'
                    ? darkMode
                      ? 'bg-indigo-600/25 text-white'
                      : 'bg-indigo-100/70 text-slate-950'
                    : darkMode
                    ? 'bg-slate-800/90 text-white hover:bg-slate-800'
                    : 'bg-slate-100 text-slate-900 hover:bg-slate-200/70'
                }`}
              >
                <td className="py-3 px-2 whitespace-nowrap">Total B2B HTML</td>
                <td className="py-3 px-2 text-right whitespace-nowrap">{formatUSD(totalRow.gb27)}</td>
                <td className="py-3 px-2 text-right whitespace-nowrap">{renderYoYCell(totalRow.yoyGB)}</td>
                <td className="py-3 px-2 text-right whitespace-nowrap">{formatUSD(totalRow.nr27)}</td>
                <td className="py-3 px-2 text-right whitespace-nowrap">{renderYoYCell(totalRow.yoyNR)}</td>
                <td className="py-3 px-2 text-right whitespace-nowrap">{formatPct(totalRow.takeRate)}</td>
                <td className="py-3 px-2 text-right whitespace-nowrap">{formatUSD(totalRow.oc27)}</td>
                <td className="py-3 px-2 text-right whitespace-nowrap">{renderYoYCell(totalRow.yoyOC)}</td>
                <td className="py-3 px-2 text-right whitespace-nowrap">{formatPct(totalRow.ocMargin)}</td>
                <td className="py-3 px-2 text-right whitespace-nowrap">{formatOrders(totalRow.ord27, true)}</td>
                <td className="py-3 px-2 text-right whitespace-nowrap">{renderYoYCell(totalRow.yoyOrd)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 8. TARJETAS GENERATIVE UI EMBEBIDAS EN EL COPILOTO B2B (8 TIPOS VISUALES)
// ============================================================================

const renderMarkdownBold = (text) => {
  if (!text) return null;
  const parts = text.split(/(\*\*.*?\*\*|\*\([^*]+\)\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.length > 4 && part.startsWith('*(') && part.endsWith(')*')) {
      return (
        <em key={idx} className="italic opacity-80">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{part}</span>;
  });
};

// Componente interactivo para el Simulador What-If dentro de la burbuja de chat
const WhatIfSimulatorCard = ({ simConfig, darkMode }) => {
  const [shock, setShock] = useState(simConfig.initialShock);
  const isPP = simConfig.mode === 'takeRatePP';

  const deltaGB = isPP ? 0 : simConfig.baseGB * (shock / 100);
  const simGB = simConfig.baseGB + deltaGB;
  const simTake = isPP ? simConfig.baseTakeRate + shock / 100 : simConfig.baseTakeRate;
  const simNR = simGB * simTake;
  const deltaNR = simNR - simConfig.baseNR;
  const simOC = simConfig.baseOC + deltaNR * simConfig.flowThrough;
  const deltaOC = simOC - simConfig.baseOC;

  return (
    <div className="space-y-3">
      <div
        className={`p-3 rounded-xl border ${
          darkMode ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-semibold flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-indigo-400" />
            {isPP ? 'Shock en Take Rate:' : 'Shock en Volumen GB:'}
          </span>
          <span
            className={`px-2 py-0.5 rounded-md font-bold tabular-nums ${
              shock >= 0
                ? 'bg-emerald-500/20 text-emerald-400'
                : 'bg-rose-500/20 text-rose-400'
            }`}
          >
            {shock >= 0 ? '+' : ''}
            {shock}
            {isPP ? ' pp' : '%'}
          </span>
        </div>
        <input
          type="range"
          min={isPP ? -3 : -25}
          max={isPP ? 4 : 35}
          step={isPP ? 0.25 : 1}
          value={shock}
          onChange={(e) => setShock(parseFloat(e.target.value))}
          className="w-full accent-indigo-500 cursor-pointer"
        />
        <div className="flex justify-between text-[10px] text-slate-400 tabular-nums mt-0.5">
          <span>{isPP ? '-3.0 pp' : '-25%'}</span>
          <span>Base (0)</span>
          <span>{isPP ? '+4.0 pp' : '+35%'}</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
        <div className={`p-2 rounded-lg border ${darkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] text-slate-400 uppercase font-semibold">GB Simulado</div>
          <div className="text-sm font-bold mt-0.5">{formatUSD(simGB)}</div>
          <div className={`text-[10px] font-semibold ${deltaGB >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {formatDeltaUSD(deltaGB)}
          </div>
        </div>
        <div className={`p-2 rounded-lg border ${darkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] text-slate-400 uppercase font-semibold">NR Simulado</div>
          <div className="text-sm font-bold mt-0.5">{formatUSD(simNR)}</div>
          <div className={`text-[10px] font-semibold ${deltaNR >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {formatDeltaUSD(deltaNR)}
          </div>
        </div>
        <div className={`p-2 rounded-lg border ${darkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[10px] text-slate-400 uppercase font-semibold">OC Simulado</div>
          <div className={`text-sm font-bold mt-0.5 ${simOC < 0 ? 'text-rose-400' : ''}`}>
            {formatUSD(simOC)}
          </div>
          <div className={`text-[10px] font-semibold ${deltaOC >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {formatDeltaUSD(deltaOC)}
          </div>
        </div>
      </div>
    </div>
  );
};

// Renderizador polimórfico de las 8 visuales dentro del chat
const CopilotVisualCard = ({ visual, syncAction, onSyncDashboard, darkMode }) => {
  const [forceTable, setForceTable] = useState(false);
  if (!visual) return null;

  const activeType = forceTable && visual.tableColumns ? 'table' : visual.type;
  const canToggleTable = visual.type !== 'table' && visual.type !== 'what_if' && Boolean(visual.tableColumns);

  const renderMiniTable = () => (
    <div className="overflow-x-auto max-h-56">
      <table className="w-full text-[11px] border-collapse tabular-nums">
        <thead>
          <tr className={`border-b ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
            {visual.tableColumns.map((col) => (
              <th
                key={col.key}
                className={`py-1.5 px-1.5 font-semibold ${col.align === 'left' ? 'text-left' : 'text-right'}`}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={`divide-y ${darkMode ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
          {(visual.data || []).map((row, idx) => (
            <tr key={idx} className={darkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
              {visual.tableColumns.map((col) => {
                const raw = row[col.key];
                const formatted = col.fmt ? col.fmt(raw, row) : raw;
                const isNeg =
                  (col.highlightNeg && raw < 0) ||
                  (col.isYoY && typeof raw === 'number' && raw < -0.0005);
                const isPos = col.isYoY && typeof raw === 'number' && raw > 0.0005;
                return (
                  <td
                    key={col.key}
                    className={`py-1.5 px-1.5 ${col.align === 'left' ? 'text-left font-medium' : 'text-right'} ${
                      isNeg
                        ? 'text-rose-400 font-semibold'
                        : isPos
                        ? 'text-emerald-400 font-semibold'
                        : ''
                    }`}
                  >
                    {formatted ?? '–'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div
      className={`mt-2.5 rounded-xl border p-3 transition-colors ${
        visual.isAlert
          ? darkMode
            ? 'bg-rose-950/20 border-rose-500/30'
            : 'bg-rose-50/50 border-rose-200'
          : darkMode
          ? 'bg-slate-950/80 border-slate-800'
          : 'bg-slate-50/90 border-slate-200'
      }`}
    >
      {/* Encabezado de la Visual */}
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div>
          <div className="text-xs font-bold flex items-center gap-1.5">
            {visual.isAlert && <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
            <span>{visual.title}</span>
          </div>
          {visual.subtitle && (
            <div className={`text-[10px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {visual.subtitle}
            </div>
          )}
        </div>
      </div>

      {/* Cuerpo Visual Polimórfico */}
      {activeType === 'table' && renderMiniTable()}

      {activeType === 'what_if' && (
        <WhatIfSimulatorCard simConfig={visual.simConfig} darkMode={darkMode} />
      )}

      {activeType === 'scorecard' && (
        <div className="grid grid-cols-2 gap-2 tabular-nums">
          {visual.kpis.map((k, i) => (
            <div
              key={i}
              className={`p-2.5 rounded-lg border ${
                darkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-semibold text-slate-400">{k.label}</span>
                <YoYBadge value={k.yoy} darkMode={darkMode} size="xs" />
              </div>
              <div className={`text-base font-bold mt-1 ${k.neg ? 'text-rose-400' : ''}`}>{k.val}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">{k.sub}</div>
            </div>
          ))}
        </div>
      )}

      {activeType === 'pacing' && visual.pacingStats && (
        <div className="space-y-2.5 tabular-nums">
          <div>
            <div className="flex justify-between text-[11px] font-semibold mb-1">
              <span className="text-indigo-400">
                YTD Real: {METRIC_META[visual.metric].format(visual.pacingStats.ytd27)} (
                {visual.pacingStats.ytdShare.toFixed(1)}%)
              </span>
              <span className="text-slate-400">
                RR {RR_TXT}: {METRIC_META[visual.metric].format(visual.pacingStats.rr27)}
              </span>
            </div>
            <div className="h-3.5 w-full rounded-full overflow-hidden flex bg-slate-800">
              <div
                style={{ width: `${Math.max(5, Math.min(95, visual.pacingStats.ytdShare))}%` }}
                className="bg-indigo-500 h-full"
              />
              <div className="flex-1 bg-slate-500/50 h-full" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className={`p-2 rounded-lg border ${darkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="text-slate-400 text-[10px]">Cierre FY27 Proyectado</div>
              <div className="font-bold text-sm mt-0.5">
                {METRIC_META[visual.metric].format(visual.pacingStats.fy27)}{' '}
                <span className="text-emerald-400 text-[11px]">
                  ({formatYoY(visual.pacingStats.fyYoY)})
                </span>
              </div>
            </div>
            <div className={`p-2 rounded-lg border ${darkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="text-slate-400 text-[10px]">Ritmo Mensual RR vs Real</div>
              <div className="font-bold text-sm mt-0.5">
                {METRIC_META[visual.metric].format(visual.pacingStats.avgMonthlyRR)}/m{' '}
                <span className="text-slate-400 text-[10px]">
                  vs {METRIC_META[visual.metric].format(visual.pacingStats.avgMonthlyReal)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeType === 'multi_bar' && (
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={visual.data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#e2e8f0'} />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
              <YAxis
                tickFormatter={(v) =>
                  (visual.customMetricMeta?.[visual.metrics[0]] || METRIC_META[visual.metrics[0]])?.format(v) ?? v
                }
                tick={{ fontSize: 10, fill: darkMode ? '#94a3b8' : '#64748b' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                formatter={(val, key) => {
                  const mm = visual.customMetricMeta?.[key] || METRIC_META[key];
                  return [mm?.format(val) ?? val, mm?.short ?? key];
                }}
                {...tipProps(darkMode)}
              />
              <ReferenceLine y={0} stroke={darkMode ? '#475569' : '#94a3b8'} />
              {visual.metrics.map((mk) => {
                const mm = visual.customMetricMeta?.[mk] || METRIC_META[mk];
                return (
                  <Bar
                    key={mk}
                    dataKey={mk}
                    fill={mm?.color || '#6366f1'}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                );
              })}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {activeType === 'time_slice' && (
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={visual.data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#e2e8f0'} />
              <XAxis dataKey="month" tick={{ fontSize: 10, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
              <YAxis
                tickFormatter={(v) => METRIC_META[visual.metric].format(v)}
                tick={{ fontSize: 10, fill: darkMode ? '#94a3b8' : '#64748b' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                formatter={(val, key) => [
                  METRIC_META[visual.metric].format(val),
                  key === 'fy27' ? 'FY27' : 'FY26 (LY)',
                ]}
                {...tipProps(darkMode)}
              />
              <Bar dataKey="fy27" radius={[3, 3, 0, 0]} maxBarSize={20}>
                {visual.data.map((entry, index) => (
                  <Cell
                    key={`ts-${index}`}
                    fill={
                      entry.isHighlighted
                        ? entry.isRR
                          ? '#94a3b8'
                          : '#6366f1'
                        : darkMode
                        ? '#334155'
                        : '#cbd5e1'
                    }
                    fillOpacity={entry.isHighlighted ? 1 : 0.45}
                  />
                ))}
              </Bar>
              <Line type="monotone" dataKey="fy26" stroke="#f59e0b" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      {activeType === 'waterfall' && (
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={visual.data} margin={{ top: 8, right: 6, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#e2e8f0'} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 9, fill: darkMode ? '#94a3b8' : '#475569' }}
                interval={0}
                angle={-22}
                textAnchor="end"
                height={36}
                tickLine={false}
              />
              <YAxis
                tickFormatter={(v) => METRIC_META[visual.metric].format(v)}
                tick={{ fontSize: 10, fill: darkMode ? '#94a3b8' : '#64748b' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                formatter={(_, name, props) => {
                  if (name === 'base') return [null, null];
                  const p = props.payload;
                  return [
                    p.isTotal
                      ? METRIC_META[visual.metric].format(p.delta)
                      : METRIC_META[visual.metric].deltaFmt(p.delta),
                    p.isTotal ? 'Total' : 'Variación YoY',
                  ];
                }}
                {...tipProps(darkMode)}
              />
              <Bar dataKey="base" stackId="wf" fill="transparent" isAnimationActive={false} />
              <Bar dataKey="span" stackId="wf" radius={[3, 3, 3, 3]} maxBarSize={24}>
                {visual.data.map((entry, idx) => (
                  <Cell key={`wf-${idx}`} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {activeType === 'donut' && (
        <div className="flex items-center gap-2 h-44">
          <div className="w-1/2 h-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={visual.data}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={34}
                  outerRadius={60}
                  paddingAngle={2}
                >
                  {visual.data.map((entry, index) => (
                    <Cell key={`pie-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v) => METRIC_META[visual.metric].format(v)}
                  {...tipProps(darkMode)}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="w-1/2 space-y-1 text-[11px] tabular-nums pr-1">
            {visual.data.slice(0, 5).map((d) => (
              <div key={d.name} className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 truncate">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                  <span className="truncate">{d.name}</span>
                </span>
                <span className="font-semibold">{formatPct(d.share, 1)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeType === 'scatter' && (
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 10, right: 12, left: -14, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={darkMode ? '#1e293b' : '#e2e8f0'} />
              <XAxis
                type="number"
                dataKey="takeRatePct"
                name="Take Rate"
                domain={['auto', 'auto']}
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 10, fill: darkMode ? '#94a3b8' : '#64748b' }}
              />
              <YAxis
                type="number"
                dataKey="ocMarginPct"
                name="OC/NR"
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 10, fill: darkMode ? '#94a3b8' : '#64748b' }}
              />
              <ZAxis type="number" dataKey="gbM" range={[45, 240]} />
              <Tooltip
                cursor={{ strokeDasharray: '3 3', stroke: darkMode ? '#64748b' : '#94a3b8' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload;
                  return (
                    <div
                      className={`p-2 rounded-lg border text-[11px] tabular-nums shadow-lg ${
                        darkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      <div className="font-bold">
                        {p.flag} {p.name} (${p.gbM}M GB)
                      </div>
                      <div>Take Rate (NR/GB): {p.takeRatePct}%</div>
                      <div>Margen (OC/NR): {p.ocMarginPct}%</div>
                    </div>
                  );
                }}
              />
              <ReferenceLine x={visual.avgX} stroke="#6366f1" strokeDasharray="3 3" />
              <ReferenceLine y={visual.avgY} stroke="#10b981" strokeDasharray="3 3" />
              <ReferenceLine y={0} stroke="#f43f5e" strokeWidth={1} />
              <Scatter data={visual.data}>
                {visual.data.map((entry, idx) => (
                  <Cell key={`sc-${idx}`} fill={entry.color} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Acciones rápidas al pie de la tarjeta visual */}
      {(syncAction || canToggleTable) && (
        <div
          className={`mt-2.5 pt-2 border-t flex items-center justify-between gap-2 ${
            darkMode ? 'border-slate-800' : 'border-slate-200/80'
          }`}
        >
          {syncAction ? (
            <button
              onClick={() => onSyncDashboard(syncAction)}
              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                darkMode
                  ? 'bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                  : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              <Pin className="w-3 h-3" />
              Sincronizar Tablero ({syncAction.country} · {METRIC_META[syncAction.metric]?.short})
            </button>
          ) : (
            <span />
          )}

          {canToggleTable && (
            <button
              onClick={() => setForceTable(!forceTable)}
              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                darkMode
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {forceTable ? <BarChart3 className="w-3 h-3" /> : <TableIcon className="w-3 h-3" />}
              {forceTable ? 'Ver gráfico' : 'Cambiar a tabla'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// Cajón expandible de Telemetría TF-IDF + Okapi BM25 por mensaje
const TelemetryDebugDrawer = ({ analysis, engineUsed, darkMode }) => {
  const [open, setOpen] = useState(false);
  if (!analysis) return null;

  const maxTermW = Math.max(0.01, ...(analysis.telemetry.topTerms.map((t) => t.weight) || [1]));

  return (
    <div className="mt-2">
      <button
        onClick={() => setOpen(!open)}
        className={`inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
          darkMode
            ? 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-indigo-300'
            : 'bg-slate-100 border-slate-200 text-slate-500 hover:text-indigo-700'
        }`}
      >
        <Cpu className="w-3 h-3 text-indigo-400" />
        <span>
          🔬 Debug {engineUsed === 'toqan' ? 'Toqan + TF-IDF' : 'TF-IDF · BM25'} ({Math.round(analysis.confidence * 100)}%)
        </span>
        {analysis.slots.inheritedFromMemory && (
          <span className="text-amber-400 flex items-center gap-0.5 ml-1">
            <Brain className="w-2.5 h-2.5" /> Memoria
          </span>
        )}
        {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
      </button>

      {open && (
        <div
          className={`mt-1.5 p-2.5 rounded-xl border text-[10px] space-y-2 tabular-nums ${
            darkMode
              ? 'bg-slate-950/95 border-slate-800 text-slate-300'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          {/* Abreviaturas Expandidas */}
          {analysis.telemetry.expansions?.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="font-semibold text-emerald-400">Expansor Abrev.:</span>
              {analysis.telemetry.expansions.map((ex, i) => (
                <span
                  key={i}
                  className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono"
                >
                  {ex.from} → {ex.to}
                </span>
              ))}
            </div>
          )}

          {/* Correcciones Damerau-Levenshtein */}
          {analysis.telemetry.corrections.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="font-semibold text-amber-400">Damerau-Levenshtein:</span>
              {analysis.telemetry.corrections.map((c, i) => (
                <span
                  key={i}
                  className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono"
                >
                  {c.from} → {c.to}
                </span>
              ))}
            </div>
          )}

          {/* Stems + Bigramas */}
          <div>
            <span className="font-semibold text-slate-400">Stems & Bigramas: </span>
            <span className="font-mono text-[9.5px] opacity-90">
              {[...analysis.telemetry.stems, ...analysis.telemetry.bigrams].join(' · ') || '–'}
            </span>
          </div>

          {/* Pesos TF-IDF */}
          {analysis.telemetry.topTerms.length > 0 && (
            <div className="space-y-1">
              <div className="font-semibold text-slate-400">Top Pesos Sublineal TF-IDF:</div>
              {analysis.telemetry.topTerms.map((tw, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="font-mono w-24 truncate">{tw.term}</span>
                  <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${(tw.weight / maxTermW) * 100}%` }}
                      className="h-full bg-indigo-500 rounded-full"
                    />
                  </div>
                  <span className="w-9 text-right font-mono">{tw.weight.toFixed(2)}</span>
                </div>
              ))}
            </div>
          )}

          {/* Top 3 Intenciones Candidatas */}
          <div className="space-y-1 pt-1 border-t border-slate-800/60">
            <div className="font-semibold text-slate-400">Ranking Híbrido (Cosine + Okapi BM25):</div>
            {analysis.topCandidates.map((cand, i) => (
              <div key={cand.intent} className="flex items-center justify-between">
                <span className={i === 0 ? 'font-bold text-indigo-400' : 'opacity-75'}>
                  {i + 1}. {cand.label}
                </span>
                <span className="font-mono">
                  {(cand.hybridScore * 100).toFixed(1)}% (cos:{cand.cosine.toFixed(2)} bm25:{cand.bm25.toFixed(2)})
                </span>
              </div>
            ))}
          </div>

          {/* Slots Extraídos */}
          <div className="pt-1 border-t border-slate-800/60 flex flex-wrap gap-1">
            <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300">
              Países: {analysis.slots.countries.join(', ') || 'Total'}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
              Métricas: {analysis.slots.metrics.join(', ')}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
              Período: {analysis.slots.timeframe}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 9. PANEL LATERAL COPILOTO B2B (MOTOR TF-IDF ULTRA + CONECTOR TOQAN API)
// ============================================================================

const PROMPT_CATEGORIES = [
  {
    cat: 'Jerga & Abreviaturas Extremas',
    prompts: [
      'tr y mg d br vs mx',
      'cono sur vs andinos en gb y oc',
      'cto es el tkt prom x pais',
      'mom oct vs nov en arg',
    ],
  },
  {
    cat: 'Puente YoY & Embudo P&L',
    prompts: [
      'xq subio el oc vs ly (wf)',
      'embudo p&l de mx (gb a nr y oc)',
    ],
  },
  {
    cat: 'Alertas, RR & Trimestres',
    prompts: [
      'rojos y quien pierde plata',
      'proy cierre fy27 chi c/ rr',
      'como vino q2 en col',
    ],
  },
  {
    cat: 'Simulador (%, pp y bps)',
    prompts: [
      'q pasa si br sube +12% gb',
      'sim +80 bps de tr en arg',
    ],
  },
  {
    cat: 'Adelanto Pestañas 2 a 6',
    prompts: [
      'pareto 80/20 y top ags',
      'mix mp, tc, pix y cuotas',
      'mix prod htl, flt y paq',
      'perf kams y % gb s/kam',
      'comis pagadas a ags y % gb',
    ],
  },
];

const CopilotoB2BPanel = ({
  isOpen,
  onClose,
  dataset,
  selectedCountry,
  chartMetric,
  onSyncDashboard,
  darkMode,
}) => {
  const [engineMode, setEngineMode] = useState('tfidf'); // 'tfidf' | 'toqan'
  const [showSettings, setShowSettings] = useState(false);
  const [showPrompts, setShowPrompts] = useState(false);
  const [showToqanPromptModal, setShowToqanPromptModal] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [toqanApiKey, setToqanApiKey] = useState('');
  const [toqanBaseUrl, setToqanBaseUrl] = useState('https://api.toqan.ai/api');
  const [toqanConvId, setToqanConvId] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [inputVal, setInputVal] = useState('');

  // Memoria Conversacional Activa (Anáfora)
  const [sessionMemory, setSessionMemory] = useState({
    countries: ['Total'],
    metrics: ['gb'],
    timeframe: 'YTD',
    lastIntent: 'MONTHLY_EVOLUTION',
  });

  // Mensaje inicial de bienvenida con visual lista
  const [messages, setMessages] = useState([]);

  const handleCopyToqanPrompt = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(getToqanSystemPrompt());
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2200);
    }
  };

  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const livePreview = useMemo(() => {
    if (!inputVal || inputVal.trim().length < 2) return null;
    return classifyQueryHybrid(inputVal, sessionMemory);
  }, [inputVal, sessionMemory]);

  const callToqanAgent = async (userQuery, localAnalysis, localFallbackResponse) => {
    const headers = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'html-world',   // el proxy del server rechaza (403) sin este header
      'X-Api-Key': toqanApiKey.trim(),
    };

    // Inyectamos resumen compacto de los números auditados de The Hub para que el agente Toqan responda con precisión exacta
    const compactDataSummary = {
      baseDeFecha: LIVE_MODE ? BASE_FECHA_LIVE_TXT : 'Gestión date (DEMO mock)',
      filtroActivo: selectedCountry,
      totalYTD: {
        gb: formatUSD(dataset.totalRow.gb27),
        yoyGB: formatYoY(dataset.totalRow.yoyGB),
        nr: formatUSD(dataset.totalRow.nr27),
        takeRate: formatPct(dataset.totalRow.takeRate),
        oc: formatUSD(dataset.totalRow.oc27),
        ocMargin: formatPct(dataset.totalRow.ocMargin),
        orders: Math.round(dataset.totalRow.ord27),
      },
      mercadosYTD: dataset.marketRows.map((r) => ({
        pais: r.country,
        gb: formatUSD(r.gb27),
        yoyGB: formatYoY(r.yoyGB),
        nr: formatUSD(r.nr27),
        oc: formatUSD(r.oc27),
        ocMargin: formatPct(r.ocMargin),
      })),
    };

    const enrichedPrompt = `${userQuery}\n\n[CONTEXTO_TABLERO_B2B_HTML_FY27_YTD: ${JSON.stringify(
      compactDataSummary
    )}. Respondé en español ejecutivo conciso con cifras concretas. Opcionalmente podés incluir un bloque \`\`\`json {"syncCountry": "Brasil", "syncMetric": "gb"} \`\`\` si querés sincronizar filtros.]`;

    const baseUrlClean = toqanBaseUrl.replace(/\/+$/, '');
    const endpoint = toqanConvId
      ? `${baseUrlClean}/continue_conversation`
      : `${baseUrlClean}/create_conversation`;

    const bodyPayload = toqanConvId
      ? { conversation_id: toqanConvId, user_message: enrichedPrompt }
      : { user_message: enrichedPrompt };

    setLoadingStep(toqanConvId ? 'Enviando a Toqan (/continue)...' : 'Iniciando sesión Toqan (/create)...');

    const initRes = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
    });

    if (!initRes.ok) {
      throw new Error(`Toqan HTTP ${initRes.status}`);
    }

    const initJson = await initRes.json();
    const convId = initJson.conversation_id || toqanConvId;
    const reqId = initJson.request_id;
    if (convId) setToqanConvId(convId);

    // Polling a GET /get_answer
    let attempts = 0;
    while (attempts < 25) {
      attempts += 1;
      setLoadingStep(`Consultando /get_answer (intento ${attempts})...`);
      await new Promise((r) => setTimeout(r, 1100));

      const pollUrl = `${baseUrlClean}/get_answer?conversation_id=${encodeURIComponent(
        convId
      )}&request_id=${encodeURIComponent(reqId)}`;
      const pollRes = await fetch(pollUrl, { method: 'GET', headers });
      if (!pollRes.ok) throw new Error(`Error en /get_answer (${pollRes.status})`);

      const pollData = await pollRes.json();
      if (pollData.status === 'finished') {
        let rawAnswer = pollData.answer || '';
        let customSync = localFallbackResponse.syncAction;

        // Extraer bloque JSON opcional si el agente lo envió
        const jsonBlock = rawAnswer.match(/```json\s*([\s\S]*?)```/);
        if (jsonBlock) {
          try {
            const parsed = JSON.parse(jsonBlock[1]);
            if (parsed.syncCountry) {
              customSync = {
                country: parsed.syncCountry,
                metric: parsed.syncMetric || 'gb',
              };
            }
            rawAnswer = rawAnswer.replace(jsonBlock[0], '').trim();
          } catch {
            // conservar texto limpio si el JSON no es válido
          }
        }

        return {
          narrative: rawAnswer || localFallbackResponse.narrative,
          visual: localFallbackResponse.visual,
          syncAction: customSync,
          engineUsed: 'toqan',
        };
      }
      if (pollData.status === 'error') {
        throw new Error('El agente de Toqan reportó status=error');
      }
    }
    throw new Error('Timeout esperando respuesta de Toqan');
  };

  const handleSendQuery = async (customText = null) => {
    const queryText = (customText ?? inputVal).trim();
    if (!queryText || isLoading) return;

    if (!customText) setInputVal('');
    setShowPrompts(false);

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: queryText,
    };
    setMessages((prev) => [...prev, userMsg]);

    // 1. Ejecutar siempre el pipeline local TF-IDF + BM25 para obtener telemetría, slots y Generative UI instantánea
    const analysis = classifyQueryHybrid(queryText, sessionMemory);
    const localResponse = buildCopilotResponse(analysis, dataset);

    // Actualizar memoria conversacional
    setSessionMemory({
      countries:
        analysis.slots.countries.length > 0
          ? analysis.slots.countries
          : sessionMemory.countries,
      metrics:
        analysis.slots.metrics.length > 0
          ? analysis.slots.metrics
          : sessionMemory.metrics,
      timeframe: analysis.slots.timeframe || sessionMemory.timeframe,
      lastIntent: analysis.intent,
    });

    // Sincronizar automáticamente si el usuario pidió explícitamente un país único + métrica
    if (
      analysis.slots.explicitCountries.length === 1 &&
      COUNTRIES.includes(analysis.slots.explicitCountries[0])
    ) {
      const mSync = ['gb', 'nr', 'oc', 'ord'].includes(analysis.slots.metrics[0])
        ? analysis.slots.metrics[0]
        : chartMetric;
      onSyncDashboard({
        country: analysis.slots.explicitCountries[0],
        metric: mSync,
      });
    }

    // 2. Si está activo el modo Toqan con API Key, invocar Toqan y combinar narrativa con el generador visual
    if (engineMode === 'toqan' && toqanApiKey.trim()) {
      setIsLoading(true);
      try {
        const toqanResp = await callToqanAgent(queryText, analysis, localResponse);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            narrative: toqanResp.narrative,
            visual: toqanResp.visual,
            syncAction: toqanResp.syncAction,
            analysis,
            engineUsed: 'toqan',
          },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            narrative: `*(Aviso Toqan API: ${err.message}. Respondiendo con Motor Híbrido TF-IDF + BM25 local)*\n\n${localResponse.narrative}`,
            visual: localResponse.visual,
            syncAction: localResponse.syncAction,
            analysis,
            engineUsed: 'tfidf',
          },
        ]);
      } finally {
        setIsLoading(false);
        setLoadingStep('');
      }
      return;
    }

    // Respuesta inmediata con Motor Local TF-IDF + BM25 Ultra
    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: 'assistant',
        narrative: localResponse.narrative,
        visual: localResponse.visual,
        syncAction: localResponse.syncAction,
        analysis,
        engineUsed: 'tfidf',
      },
    ]);
  };

  if (!isOpen) return null;

  return (
    <aside
      className={`w-full lg:w-[440px] xl:w-[465px] shrink-0 border-l flex flex-col h-[calc(100vh-112px)] sticky top-[112px] transition-colors ${
        darkMode
          ? 'bg-slate-900/95 border-slate-800 text-slate-100'
          : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Header del Copiloto */}
      <div
        className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${
          darkMode ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50/80'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-bold tracking-tight">Copiloto B2B</h3>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                  engineMode === 'toqan' && toqanApiKey.trim()
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : darkMode
                    ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                    : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                }`}
              >
                {engineMode === 'toqan' && toqanApiKey.trim() ? 'Toqan Agent' : 'TF-IDF · BM25 Ultra'}
              </span>
            </div>
            <p className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Generative UI · 12 intenciones · Fuzzy & Memoria
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setShowToqanPromptModal(!showToqanPromptModal);
              setShowSettings(false);
              setShowPrompts(false);
            }}
            title="Ver y copiar System Prompt para Agente Toqan"
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
              showToqanPromptModal
                ? 'bg-emerald-600 text-white border-emerald-500'
                : darkMode
                ? 'bg-slate-900 border-slate-800 text-emerald-400 hover:bg-slate-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Prompt</span>
          </button>
          <button
            onClick={() => {
              setShowPrompts(!showPrompts);
              setShowToqanPromptModal(false);
            }}
            title="Explorar casos de uso y abreviaturas"
            className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
              showPrompts
                ? 'bg-indigo-600 text-white border-indigo-500'
                : darkMode
                ? 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              setShowSettings(!showSettings);
              setShowToqanPromptModal(false);
            }}
            title="Configurar Motor (TF-IDF / Toqan API)"
            className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
              showSettings
                ? 'bg-indigo-600 text-white border-indigo-500'
                : darkMode
                ? 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onClose}
            title="Ocultar Copiloto"
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer lg:hidden ${
              darkMode
                ? 'bg-slate-900 border-slate-800 text-slate-400'
                : 'bg-white border-slate-200 text-slate-500'
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Panel Desplegable: System Prompt Oficial para Toqan Space */}
      {showToqanPromptModal && (
        <div
          className={`p-3.5 border-b text-xs space-y-2.5 ${
            darkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-bold text-emerald-400">📄 System Prompt Oficial · Toqan Agent Space</span>
              <p className="text-[10px] text-slate-400">
                Pegalo en la configuración de instrucciones de tu agente en Toqan para que entienda las métricas, abreviaturas y contrato JSON del tablero.
              </p>
            </div>
            <button
              onClick={handleCopyToqanPrompt}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] shrink-0 cursor-pointer"
            >
              {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPrompt ? '¡Copiado!' : 'Copiar Prompt'}
            </button>
          </div>
          <pre
            className={`p-2.5 rounded-xl border text-[10px] font-mono max-h-56 overflow-y-auto whitespace-pre-wrap leading-relaxed ${
              darkMode ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-white border-slate-200 text-slate-700'
            }`}
          >
            {getToqanSystemPrompt()}
          </pre>
        </div>
      )}

      {/* Panel de Configuración del Motor (TF-IDF Local vs Toqan API) */}
      {showSettings && (
        <div
          className={`p-3.5 border-b text-xs space-y-3 ${
            darkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-[11px] uppercase tracking-wider text-indigo-400">
              Motor del Copiloto B2B
            </span>
            <button onClick={() => setShowSettings(false)} className="text-slate-400 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setEngineMode('tfidf')}
              className={`px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                engineMode === 'tfidf'
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : darkMode
                  ? 'bg-slate-900 border-slate-800 text-slate-300'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <div className="font-bold text-[11px]">TF-IDF · BM25 Local</div>
              <div className="text-[10px] opacity-80">Instantáneo · Sin API Key</div>
            </button>

            <button
              type="button"
              onClick={() => setEngineMode('toqan')}
              className={`px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                engineMode === 'toqan'
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : darkMode
                  ? 'bg-slate-900 border-slate-800 text-slate-300'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <div className="font-bold text-[11px]">Agente Toqan API</div>
              <div className="text-[10px] opacity-80">Usa tu X-Api-Key</div>
            </button>
          </div>

          {engineMode === 'toqan' && (
            <div className="space-y-2 pt-1">
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                  Toqan X-Api-Key
                </label>
                <div className="relative">
                  <Key className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="password"
                    value={toqanApiKey}
                    onChange={(e) => setToqanApiKey(e.target.value)}
                    placeholder="Pegá tu X-Api-Key vinculada al Space..."
                    className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs outline-none ${
                      darkMode
                        ? 'bg-slate-900 border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={toqanBaseUrl}
                  onChange={(e) => setToqanBaseUrl(e.target.value)}
                  className={`flex-1 px-2.5 py-1 rounded-lg border text-[11px] font-mono outline-none ${
                    darkMode
                      ? 'bg-slate-900 border-slate-800 text-slate-300'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                />
                {toqanConvId && (
                  <button
                    type="button"
                    onClick={() => setToqanConvId(null)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-[10px] cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Nueva sesión
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Explorador Categorizado de Prompts */}
      {showPrompts && (
        <div
          className={`p-3 border-b text-xs max-h-64 overflow-y-auto space-y-2.5 ${
            darkMode ? 'bg-slate-950/95 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-[11px] uppercase tracking-wider text-indigo-400">
              Catálogo de Consultas Analíticas
            </span>
            <button onClick={() => setShowPrompts(false)} className="text-slate-400 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {PROMPT_CATEGORIES.map((group) => (
            <div key={group.cat}>
              <div className="text-[10px] font-semibold text-slate-400 mb-1">{group.cat}</div>
              <div className="flex flex-wrap gap-1.5">
                {group.prompts.map((p) => (
                  <button
                    key={p}
                    onClick={() => handleSendQuery(p)}
                    className={`text-left text-[11px] px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                      darkMode
                        ? 'bg-slate-900 border-slate-800 hover:border-indigo-500/50 text-slate-200'
                        : 'bg-white border-slate-200 hover:border-indigo-400 text-slate-700'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Barra de Memoria Conversacional Activa */}
      <div
        className={`px-3.5 py-1.5 border-b flex items-center justify-between text-[10px] ${
          darkMode ? 'bg-slate-950/40 border-slate-800/80 text-slate-400' : 'bg-slate-50 border-slate-200/70 text-slate-500'
        }`}
      >
        <div className="flex items-center gap-1.5 truncate">
          <Brain className="w-3 h-3 text-indigo-400 shrink-0" />
          <span className="truncate">
            Contexto: <strong>{sessionMemory.countries.join(', ')}</strong> ·{' '}
            <strong>{sessionMemory.metrics.map((m) => METRIC_META[m]?.short).join(', ')}</strong> ·{' '}
            {sessionMemory.timeframe}
          </span>
        </div>
        <button
          onClick={() =>
            setSessionMemory({
              countries: ['Total'],
              metrics: ['gb'],
              timeframe: 'YTD',
              lastIntent: 'MONTHLY_EVOLUTION',
            })
          }
          className="text-indigo-400 hover:underline shrink-0 ml-2 cursor-pointer"
        >
          Reset
        </button>
      </div>

      {/* Historial de Mensajes + Generative UI */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {messages.map((msg) =>
          msg.role === 'user' ? (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-sm px-3.5 py-2 text-xs font-medium bg-indigo-600 text-white shadow-sm">
                {msg.text}
              </div>
            </div>
          ) : (
            <div key={msg.id} className="flex flex-col items-start">
              <div
                className={`w-full rounded-2xl rounded-tl-sm border p-3.5 text-xs leading-relaxed shadow-xs ${
                  darkMode
                    ? 'bg-slate-900 border-slate-800 text-slate-200'
                    : 'bg-white border-slate-200/90 text-slate-800'
                }`}
              >
                {msg.analysis?.slots?.inheritedFromMemory && (
                  <div className="mb-1.5">
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        darkMode
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      <Brain className="w-2.5 h-2.5" /> Contexto heredado ({msg.analysis.slots.countries.join(', ')})
                    </span>
                  </div>
                )}

                <div className="whitespace-pre-line">{renderMarkdownBold(msg.narrative)}</div>

                <CopilotVisualCard
                  visual={msg.visual}
                  syncAction={msg.syncAction}
                  onSyncDashboard={onSyncDashboard}
                  darkMode={darkMode}
                />

                <TelemetryDebugDrawer
                  analysis={msg.analysis}
                  engineUsed={msg.engineUsed}
                  darkMode={darkMode}
                />
              </div>
            </div>
          )
        )}

        {isLoading && (
          <div
            className={`rounded-2xl border p-3 text-xs flex items-center gap-2.5 ${
              darkMode
                ? 'bg-slate-900 border-slate-800 text-slate-300'
                : 'bg-white border-slate-200 text-slate-700'
            }`}
          >
            <Loader2 className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />
            <span>{loadingStep || 'Consultando agente Toqan...'}</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Live Query Inspector en tiempo real (Abreviaturas + Fuzzy + Intención) */}
      <div
        className={`p-3 border-t ${
          darkMode ? 'bg-slate-950/90 border-slate-800' : 'bg-slate-50/90 border-slate-200'
        }`}
      >
        {livePreview && (
          <div className="mb-2 flex flex-wrap items-center gap-1 text-[10px]">
            <span
              className={`px-1.5 py-0.5 rounded font-semibold ${
                darkMode ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-100 text-indigo-700'
              }`}
            >
              {livePreview.intentLabel} ({Math.round(livePreview.confidence * 100)}%)
            </span>
            {livePreview.slots.countries.length > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded ${
                  darkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700'
                }`}
              >
                📍 {livePreview.slots.regionGroupLabel || livePreview.slots.countries.join(' vs ')}
              </span>
            )}
            <span
              className={`px-1.5 py-0.5 rounded ${
                darkMode ? 'bg-cyan-500/15 text-cyan-300' : 'bg-cyan-50 text-cyan-700'
              }`}
            >
              📊 {livePreview.slots.metrics.map((m) => METRIC_META[m]?.short).join(' + ')}
            </span>
            {livePreview.telemetry.expansions.slice(0, 4).map((ex, idx) => (
              <span
                key={`ex-${idx}`}
                className={`px-1.5 py-0.5 rounded font-medium ${
                  darkMode ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                ⚡ {ex.from} → {ex.to}
              </span>
            ))}
            {livePreview.telemetry.corrections.map((c, idx) => (
              <span
                key={`cor-${idx}`}
                className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-medium"
              >
                ✨ {c.from} → {c.to}
              </span>
            ))}
          </div>
        )}

        {/* Sugerencias rápidas con abreviaturas reales */}
        {!livePreview && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 no-scrollbar">
            {[
              'tr y mg d br vs mx',
              'cono sur vs andinos',
              'sim +80 bps tr arg',
              'embudo p&l mx',
              'pareto 80/20 ags',
              'perf kams y s/kam',
            ].map((chip) => (
              <button
                key={chip}
                onClick={() => handleSendQuery(chip)}
                className={`text-[10px] font-medium px-2 py-1 rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                  darkMode
                    ? 'bg-slate-900 border-slate-800 text-slate-300 hover:border-indigo-500/50'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-300'
                }`}
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendQuery();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            placeholder='Ej: "tr y mg d br vs mx", "sim +80 bps tr arg", "s/kam", "q2 col"...'
            className={`flex-1 px-3 py-2 rounded-xl border text-xs outline-none transition-colors ${
              darkMode
                ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500 focus:border-indigo-500'
                : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-indigo-600'
            }`}
          />
          <button
            type="submit"
            disabled={!inputVal.trim() || isLoading}
            className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </aside>
  );
};

// ============================================================================
// 10. COMPONENTE RAÍZ DE LA APLICACIÓN
// ============================================================================
// 9. BARRA INTELIGENTE TF-IDF LOCAL (PESTAÑAS 1 A 6 · SIN AGENTE TOQAN)
//    + PÁGINA INICIAL COMPLETA COPILOTO B2B (CON AGENTE TOQAN)
//    + COMPONENTES COMPLETOS DE PESTAÑAS 2, 3, 4, 5 Y 6
// ============================================================================

const TAB_TFIDF_HINTS = {
  1: ['oc d arg', 'ordenes mx', 'rojos', 'tr br'],
  2: ['ags br', 'cvc', 's/kam', 'almundo arg'],
  3: ['pix br', 'cuotas arg', 'tc mx'],
  4: ['vuelos mx', 'hoteles br', 'actividades arg', 'iata'],
  5: ['s/kam', 'lucas br', 'sofia mx'],
  6: ['comis br', 'cvc', 'almundo'],
};

const TfIdfTabFilterBar = ({
  activeTab,
  selectedCountry,
  onApplyFilter,
  tableSearch,
  onClearSearch,
  onResetFilters,
  manualFilters = [],
  darkMode,
}) => {
  const [query, setQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRef = useRef(null);
  useEffect(() => {
    if (!filtersOpen) return undefined;
    const close = (e) => {
      if (filtersRef.current && !filtersRef.current.contains(e.target)) setFiltersOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [filtersOpen]);
  const activeManualCount = manualFilters.filter((mf) => mf.value !== mf.defaultValue).length;
  const [lastAppliedMsg, setLastAppliedMsg] = useState(null);

  const liveAnalysis = useMemo(() => {
    if (!query || query.trim().length < 2) return null;
    return classifyQueryHybrid(query);
  }, [query]);

  // Filtrado en vivo: al dejar de tipear (450 ms) aplica país / métrica / vertical a las 6 pestañas sin esperar Enter.
  // El debounce evita saltos con prefijos parciales (ej. "co" mientras se escribe "comisiones").
  useEffect(() => {
    if (!liveAnalysis) return undefined;
    const t = setTimeout(() => {
      const { slots, telemetry } = liveAnalysis;
      const country =
        slots.explicitCountries.length >= 1 && COUNTRIES.includes(slots.explicitCountries[0])
          ? slots.explicitCountries[0]
          : null;
      const metric =
        slots.explicitMetrics.length >= 1 && ['gb', 'nr', 'oc', 'ord'].includes(slots.explicitMetrics[0])
          ? slots.explicitMetrics[0]
          : null;
      const words = [...telemetry.stems, ...telemetry.tokens].join(' ');
      const vertical = /\b(vuel|flt|aere|iata|rut)\b/.test(words)
        ? 'Vuelos'
        : /\b(activ|actv|parqu|excurs|disney|xcaret)\b/.test(words)
        ? 'Actividades'
        : /\b(hotel|htl|resort|all)\b/.test(words)
        ? 'Hoteles'
        : null;
      if (!country && !metric && !vertical) return;
      if (country === selectedCountry && !metric && !vertical) return;
      onApplyFilter({ country, metric, productVertical: vertical });
      const parts = [];
      if (country) parts.push(`País → ${country}`);
      if (metric) parts.push(`Métrica → ${METRIC_META[metric].short}`);
      if (vertical) parts.push(`Detalle → ${vertical}`);
      setLastAppliedMsg(`${parts.join(' · ')} (en vivo · 6 pestañas)`);
    }, 450);
    return () => clearTimeout(t);
  }, [liveAnalysis]); // eslint-disable-line react-hooks/exhaustive-deps

  const executeLocalTfIdfFilter = (rawText) => {
    const q = (rawText ?? query).trim();
    if (!q) return;

    const analysis = classifyQueryHybrid(q);
    const { slots, telemetry } = analysis;
    const normStr = telemetry.tokens.join(' ').toLowerCase();
    const appliedActions = [];

    // 1. País detectado
    let nextCountry = null;
    if (slots.explicitCountries.length >= 1 && COUNTRIES.includes(slots.explicitCountries[0])) {
      nextCountry = slots.explicitCountries[0];
      appliedActions.push(`País → ${nextCountry}`);
    }

    // 2. Métrica en Tab 1
    let nextMetric = null;
    if (slots.explicitMetrics.length >= 1 && ['gb', 'nr', 'oc', 'ord'].includes(slots.explicitMetrics[0])) {
      nextMetric = slots.explicitMetrics[0];
      appliedActions.push(`Métrica → ${METRIC_META[nextMetric].short}`);
    }

    // 3. Vertical de producto en Tab 4
    let nextVertical = null;
    if (/\b(vuel|flt|aere|iata|rut)\b/.test([...telemetry.stems, ...telemetry.tokens].join(' '))) {
      nextVertical = 'Vuelos';
      appliedActions.push('Detalle → Vuelos');
    } else if (/\b(activ|actv|parqu|excurs|disney|xcaret)\b/.test([...telemetry.stems, ...telemetry.tokens].join(' '))) {
      nextVertical = 'Actividades';
      appliedActions.push('Detalle → Actividades');
    } else if (/\b(hotel|htl|resort|all)\b/.test([...telemetry.stems, ...telemetry.tokens].join(' '))) {
      nextVertical = 'Hoteles';
      appliedActions.push('Detalle → Hoteles');
    }

    // 4. Término residual para filtrar tablas en vivo (nombre de agencia, KAM, hotel, aerolínea, SIN KAM, método pago)
    let residualSearch = '';
    if (/\bsin_kam\b|\bs\/kam\b|\bsin\s+kam\b/i.test(q) || telemetry.stems.includes('sin_kam')) {
      residualSearch = 'SIN KAM';
      appliedActions.push('Filtro Tabla → "SIN KAM"');
    } else {
      const ignoredWords = new Set([
        'br', 'bra', 'brasil', 'mx', 'mex', 'mexico', 'ar', 'arg', 'argentina',
        'co', 'col', 'colombia', 'cl', 'chi', 'chile', 'pe', 'per', 'peru', 'otros', 'total',
        'gb', 'nr', 'oc', 'ord', 'ordenes', 'tr', 'mg', 'filtrar', 'ver', 'solo', 'mostrar',
        'agencias', 'ags', 'vuelos', 'flt', 'hoteles', 'htl', 'actividades', 'actv',
        'comisiones', 'comis', 'pagos', 'mp', 'kams', 'kam', 'de', 'd', 'en', 'por', 'x',
      ]);
      const leftover = q
        .replace(/[^\w\sáéíóúñÁÉÍÓÚÑ/-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !ignoredWords.has(stripAccents(w)));
      if (leftover.length > 0 && activeTab >= 2) {
        residualSearch = leftover.join(' ');
        appliedActions.push(`Búsqueda Tabla → "${residualSearch}"`);
      }
    }

    // 5. Navegación cruzada opcional si pide explícitamente otra sección
    let jumpTab = null;
    if (slots.crossTabTopic === 'agencies' && activeTab !== 2 && !residualSearch) jumpTab = 2;
    else if (slots.crossTabTopic === 'payments' && activeTab !== 3 && !residualSearch) jumpTab = 3;
    else if (slots.crossTabTopic === 'products' && activeTab !== 4 && !residualSearch) jumpTab = 4;
    else if (slots.crossTabTopic === 'kams' && activeTab !== 5 && !residualSearch) jumpTab = 5;
    else if (slots.crossTabTopic === 'commissions' && activeTab !== 6 && !residualSearch) jumpTab = 6;
    if (jumpTab) appliedActions.push(`Sección → Pestaña ${jumpTab}`);

    if (appliedActions.length === 0 && normStr) {
      residualSearch = q;
      appliedActions.push(`Filtro texto → "${q}"`);
    }

    onApplyFilter({
      country: nextCountry,
      metric: nextMetric,
      productVertical: nextVertical,
      search: residualSearch,
      tab: jumpTab,
    });

    setLastAppliedMsg(appliedActions.join(' · '));
    // El texto queda visible: al borrarlo se vuelve al estado inicial
    setQuery(q);
  };

  return (
    <div
      className={`mb-5 rounded-2xl border p-3 transition-colors ${
        darkMode
          ? 'bg-slate-900/90 border-slate-800 shadow-sm'
          : 'bg-white border-slate-200/90 shadow-xs'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeLocalTfIdfFilter();
          }}
          className="flex-1 flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                const v = e.target.value;
                setQuery(v);
                // Al vaciar la barra se restablece el estado inicial (Total · GB · Hoteles · sin búsqueda)
                if (!v.trim() && query.trim()) {
                  onResetFilters?.();
                  setLastAppliedMsg(null);
                }
              }}
              placeholder='Filtrá escribiendo: "br ordenes", "vuelos mx", "s/kam"…'
              className={`w-full pl-10 pr-3 py-3 rounded-xl border text-sm outline-none transition-colors ${
                darkMode
                  ? 'bg-slate-950 border-slate-800 text-white placeholder:text-slate-500 focus:border-indigo-500'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-indigo-500'
              }`}
            />
          </div>
        </form>

        {/* Filtros manuales */}
        <div ref={filtersRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
            className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
              filtersOpen || activeManualCount
                ? 'border-indigo-500 text-indigo-300 bg-indigo-500/10'
                : darkMode
                  ? 'bg-slate-950 border-slate-800 text-slate-200 hover:border-indigo-500/50'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-300'
            }`}
          >
            <Filter className="w-4 h-4" />
            Filtros
            {activeManualCount > 0 && (
              <span className="min-w-5 h-5 px-1 rounded-full bg-indigo-600 text-white text-[10px] flex items-center justify-center">
                {activeManualCount}
              </span>
            )}
          </button>
          {filtersOpen && (
            <div
              className={`absolute right-0 top-full mt-2 z-40 w-80 rounded-2xl border p-4 shadow-2xl space-y-3 ${
                darkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'
              }`}
            >
              {manualFilters.map((mf) => (
                <div key={mf.key}>
                  <div className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    {mf.label}
                  </div>
                  {mf.type === 'text' ? (
                    <input
                      type="text"
                      value={mf.value}
                      onChange={(e) => mf.onChange(e.target.value)}
                      placeholder={mf.placeholder}
                      className={`w-full px-3 py-2 rounded-lg border text-xs outline-none focus:border-indigo-500 ${
                        darkMode ? 'bg-slate-950 border-slate-800 text-white placeholder:text-slate-500' : 'bg-slate-50 border-slate-200 text-slate-900'
                      }`}
                    />
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {mf.options.map((op) => (
                        <button
                          key={op.value}
                          type="button"
                          onClick={() => mf.onChange(op.value)}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                            mf.value === op.value
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : darkMode
                                ? 'bg-slate-950 border-slate-800 text-slate-300 hover:border-indigo-500/50'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-indigo-300'
                          }`}
                        >
                          {op.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  onResetFilters?.();
                  setQuery('');
                  setLastAppliedMsg(null);
                }}
                className={`w-full mt-1 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  darkMode ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Restablecer filtros
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Expansión TF-IDF en vivo o filtro activo */}
      {(liveAnalysis || tableSearch || lastAppliedMsg) && (
        <div className="mt-2 pt-2 border-t border-slate-800/40 flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {liveAnalysis && (
              <>
                <span className="text-indigo-400 font-semibold">
                  TF-IDF detecta: {liveAnalysis.intentLabel} ({Math.round(liveAnalysis.confidence * 100)}%)
                </span>
                {liveAnalysis.telemetry.expansions.map((ex, i) => (
                  <span
                    key={i}
                    className={`px-1.5 py-0.5 rounded font-mono ${
                      darkMode ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {ex.from} → {ex.to}
                  </span>
                ))}
                {liveAnalysis.telemetry.corrections.map((c, i) => (
                  <span key={i} className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono">
                    {c.from} → {c.to}
                  </span>
                ))}
              </>
            )}

            {!liveAnalysis && lastAppliedMsg && (
              <span className={darkMode ? 'text-emerald-400' : 'text-emerald-700'}>
                ✓ Aplicado: <strong>{lastAppliedMsg}</strong> (País activo: {selectedCountry})
              </span>
            )}
          </div>

          {tableSearch && (
            <button
              type="button"
              onClick={() => {
                onClearSearch();
                setLastAppliedMsg(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 font-semibold cursor-pointer"
            >
              Filtro tabla: &ldquo;{tableSearch}&rdquo; <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 9-B. PÁGINA INICIAL DE ENTRADA (TAB 0): COPILOTO B2B + AGENTE TOQAN FULL PAGE
// ============================================================================

const HOME_PROMPT_CATEGORIES = [
  {
    cat: 'Finanzas & P&L (Tab 1)',
    prompts: [
      'tr y mg d br vs mx',
      'xq subio el oc vs ly (wf)',
      'cono sur vs andinos en gb y oc',
      'rojos y quien pierde plata',
      'sim +80 bps de tr en arg',
    ],
  },
  {
    cat: 'Agencias & Pareto 80/20 (Tab 2)',
    prompts: [
      'pareto 80/20 y top ags',
      'concentracion de agencias activas',
    ],
  },
  {
    cat: 'Pagos, Producto, KAMs y Comisiones (Tabs 3–6)',
    prompts: [
      'mix mp, tc, pix y cuotas',
      'mix prod htl, flt y paq',
      'perf kams y % gb s/kam',
      'comis pagadas a ags y % gb',
    ],
  },
];

const CopilotoHomeView = ({
  dataset,
  tabsData,
  selectedCountry,
  chartMetric,
  onNavigateTab,
  onSyncDashboard,
  toqanConfig,
  setToqanConfig,
  messages,
  setMessages,
  sessionMemory,
  setSessionMemory,
  outputMode,
  setOutputMode,
  darkMode,
}) => {
  const { apiKey, baseUrl, convId, useToqan, serverKey } = toqanConfig;
  // Hay key si el usuario la pegó en la UI o si el proxy de Vite tiene TOQAN_API_KEY en .env.local
  const hasKey = Boolean(apiKey.trim() || serverKey);
  const [showSettings, setShowSettings] = useState(false);
  const [showToqanPromptModal, setShowToqanPromptModal] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [inputVal, setInputVal] = useState('');

  // Los mensajes persistidos no traen `visual` (contiene funciones): se reconstruye desde `analysis`.
  const rebuiltVisuals = useMemo(() => {
    const out = {};
    messages.forEach((m) => {
      if (m.role === 'assistant' && !m.visual && !m.deck && m.analysis) {
        try {
          out[m.id] = buildCopilotResponse(m.analysis, dataset).visual;
        } catch {
          // análisis persistido inválido: se omite la visual
        }
      }
    });
    return out;
  }, [messages, dataset]);

  const handleNewConversation = () => {
    if (isLoading) return;
    if (messages.length > 0 && !window.confirm('¿Borrar todo el chat? Se pierde la conversación y el hilo de Toqan.')) return;
    setMessages([]);
    setSessionMemory({ ...DEFAULT_SESSION_MEMORY });
    setToqanConfig((prev) => ({ ...prev, convId: null }));
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // storage no disponible
    }
  };

  const messagesEndRef = useRef(null);
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const livePreview = useMemo(() => {
    if (!inputVal || inputVal.trim().length < 2) return null;
    return classifyQueryHybrid(inputVal, sessionMemory);
  }, [inputVal, sessionMemory]);

  const handleCopyPrompt = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(getToqanSystemPrompt());
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2200);
    }
  };

  const callToqanAgentFull = async (userQuery, localFallbackResponse, mode = 'adhoc') => {
    const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'html-world' };   // el proxy rechaza (403) sin este header
    // Sin key en la UI, el proxy de Vite inyecta la del servidor
    if (apiKey.trim()) headers['X-Api-Key'] = apiKey.trim();

    // Contexto integral de las 6 pestañas para que Toqan tenga visibilidad 360°
    const fullContext = {
      baseDeFecha: LIVE_MODE ? BASE_FECHA_LIVE_TXT : 'Gestión date (DEMO mock)',
      paisFiltrado: selectedCountry,
      tab1_PnL_YTD: {
        gb: formatUSD(dataset.activeKpis.gb27),
        yoyGB: formatYoY(dataset.activeKpis.yoyGB),
        nr: formatUSD(dataset.activeKpis.nr27),
        takeRate: formatPct(dataset.activeKpis.takeRate),
        oc: formatUSD(dataset.activeKpis.oc27),
        ocMargin: formatPct(dataset.activeKpis.ocMargin),
        orders: Math.round(dataset.activeKpis.ord27),
      },
      mercadosYTD: dataset.marketRows.map((r) => ({
        pais: r.country,
        gb: formatUSD(r.gb27),
        yoyGB: formatYoY(r.yoyGB),
        nr: formatUSD(r.nr27),
        oc: formatUSD(r.oc27),
      })),
      fuenteTabs2a6: tabsData.live
        ? 'ecosystem: agencias/KAM/FVM/medios de pago/cuotas/top productos/rutas = html_world (fecha de reconocimiento); OC por agencia = estimado (OC contable × share de FVM); mix producto y comisiones = P&L contable'
        : 'DEMO (mock): no citar como cifras reales',
      tab2_Agencias: tabsData.tab2.empty ? { sinDato: tabsData.tab2.reason } : {
        activasYTD: tabsData.tab2.activeAgenciesYTD,
        yoy: formatYoY(tabsData.tab2.activeAgenciesYoY),
        pareto80Agencias: tabsData.tab2.pareto80Count,
        paretoPctBase: formatPct(tabsData.tab2.paretoPctBase),
        top5: tabsData.tab2.top60Agencies.slice(0, 5).map((a) => ({ agencia: a.name, gb: formatUSD(a.gb27), yoy: formatYoY(a.yoy), fvm: fmtUsdN(a.fvm27), ocEstimado: fmtUsdN(a.ocEst27) })),
        fvmYTD: fmtUsdN(tabsData.tab2.fvmYtd27), fvmYoY: formatYoY(tabsData.tab2.fvmYoY), ocEstimadoYTD: fmtUsdN(tabsData.tab2.ocEstYtd27),
      },
      tab4_TopRutas: (tabsData.tab4.routesTop || []).slice(0, 10).map((r) => ({ ruta: r.name, gb: formatUSD(r.gb27), gbLY: fmtUsdN(r.gb26), yoy: formatYoY(r.yoy), ordenes: r.orders })),
      tab4_TopAerolineas: ((tabsData.tab4.productDetails && tabsData.tab4.productDetails.Vuelos && tabsData.tab4.productDetails.Vuelos.listA) || []).slice(0, 5).map((r) => ({ aerolinea: r.name, gb: formatUSD(r.gb27), yoy: formatYoY(r.yoy) })),
      basesDisponibles: { gestionFechaReserva: !!LIVE_ALT.gestion, organic: !!LIVE_ALT.organic, cierreP_L: DATA_STATE.meta && DATA_STATE.meta.cierre ? DATA_STATE.meta.cierre.fuente : null },
      tab3_Pagos: tabsData.tab3.empty ? { sinDato: tabsData.tab3.reason } : tabsData.tab3.paymentsYTD.map((p) => ({
        metodo: p.method,
        share: formatPct(p.share),
        deltaPP: p.deltaPP === null ? null : Number(p.deltaPP.toFixed(1)),
      })),
      tab4_Productos: tabsData.tab4.productsYTD
        ? tabsData.tab4.productsYTD.map((p) => ({
            producto: p.prod,
            gb: formatUSD(p.gb27),
            share: formatPct(p.share),
            yoy: formatYoY(p.yoy),
          }))
        : { sinDato: 'El mix por producto del P&L llega solo para el Total' },
      tab5_KAMs: tabsData.tab5.empty ? { sinDato: tabsData.tab5.reason } : {
        periodo: tabsData.live ? `YTD ${YTD_TXT}` : 'último mes cerrado',
        kamsActivos: tabsData.tab5.kpisNov.activeKamsNov,
        agenciasPorKam: Math.round(tabsData.tab5.kpisNov.agPerKamNov || 0),
        gbPorKam: formatUSD(tabsData.tab5.kpisNov.gbPerKamNov),
        pctSinKam: formatPct(tabsData.tab5.kpisNov.noKamShare),
      },
      tab6_Comisiones_YTD: tabsData.tab6.empty ? { sinDato: tabsData.tab6.reason } : {
        comisionUSD: formatUSD(tabsData.tab6.kpis.commTotal27),
        pctSobreGB: `${(tabsData.tab6.kpis.commRateYTD * 100).toFixed(2)}%`,
        pctSobreGB_LY: `${(tabsData.tab6.kpis.commRateLY * 100).toFixed(2)}%`,
        top10Share: formatPct(tabsData.tab6.kpis.top10CommShare),
      },
      // Números crudos (USD y unidades) para construir gráficos de slides sin recalcular
      series_mensuales: (() => {
        const sr = dataset.getCountrySeries(selectedCountry);
        const r0 = (arr) => arr.map((v) => Math.round(v));
        return {
          pais: selectedCountry,
          unidad: 'USD (órdenes en unidades)',
          meses: MONTHS.map((m) => m.label),
          nota: `Índices 0–${CLOSED_N - 1} (${YTD_TXT}) = real YTD; índices ${CLOSED_N}–11 (${RR_TXT}) = Run Rate proyectado. FY27 = año actual, FY26 = LY.`,
          rrFromIndex: CLOSED_N,
          gb_fy27: r0(sr.gb27),
          gb_fy26: r0(sr.gb26),
          nr_fy27: r0(sr.nr27),
          nr_fy26: r0(sr.nr26),
          oc_fy27: r0(sr.oc27),
          oc_fy26: r0(sr.oc26),
          ordenes_fy27: r0(sr.ord27),
          ordenes_fy26: r0(sr.ord26),
        };
      })(),
      mercados: dataset.marketRows.map((r) => ({
        pais: r.country,
        gb_fy27: Math.round(r.gb27),
        gb_fy26: Math.round(r.gb26),
        nr_fy27: Math.round(r.nr27),
        nr_fy26: Math.round(r.nr26),
        oc_fy27: Math.round(r.oc27),
        oc_fy26: Math.round(r.oc26),
        ord_fy27: Math.round(r.ord27),
        ord_fy26: Math.round(r.ord26),
      })),
    };

    const modeTag = (OUTPUT_MODES.find((m) => m.id === mode) || OUTPUT_MODES[0]).tag;
    const enrichedPrompt = `${userQuery}\n\n[MODO_SALIDA: ${modeTag}]\n\n[CONTEXTO_TABLERO_B2B_HTML_FY27_YTD: ${JSON.stringify(
      fullContext
    )}]`;

    const cleanUrl = baseUrl.replace(/\/+$/, '');
    const endpoint = convId ? `${cleanUrl}/continue_conversation` : `${cleanUrl}/create_conversation`;
    const payload = convId
      ? { conversation_id: convId, user_message: enrichedPrompt }
      : { user_message: enrichedPrompt };

    setLoadingStep(convId ? 'Consultando Agente Toqan (/continue_conversation)...' : 'Iniciando sesión en Toqan (/create_conversation)...');

    const initRes = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!initRes.ok) throw new Error(`Toqan HTTP ${initRes.status}`);

    const initJson = await initRes.json();
    const activeConvId = initJson.conversation_id || convId;
    const reqId = initJson.request_id;
    if (activeConvId && activeConvId !== convId) {
      setToqanConfig((prev) => ({ ...prev, convId: activeConvId }));
    }

    let attempts = 0;
    // Polling a /get_answer cada 5 s, hasta 2 minutos (24 intentos)
    const POLL_MS = 5000;
    const MAX_POLLS = 24;
    while (attempts < MAX_POLLS) {
      attempts += 1;
      setLoadingStep(`Esperando respuesta del Agente Toqan (/get_answer · ${attempts * 5}s)...`);
      await new Promise((r) => setTimeout(r, POLL_MS));

      const pollRes = await fetch(
        `${cleanUrl}/get_answer?conversation_id=${encodeURIComponent(
          activeConvId
        )}&request_id=${encodeURIComponent(reqId)}`,
        { method: 'GET', headers }
      );
      if (!pollRes.ok) throw new Error(`Error /get_answer (${pollRes.status})`);

      const pollData = await pollRes.json();
      if (pollData.status === 'finished') {
        const raw = pollData.answer || '';
        const pr = parseToqanAnswer(raw, mode);
        if (mode !== 'adhoc' && !pr.deck) console.warn('[Copiloto] Toqan sin deck válido:', pr.error, raw);
        const customSync = pr.sync?.country ? pr.sync : localFallbackResponse.syncAction;
        return {
          narrative: pr.narrative || (mode === 'adhoc' ? localFallbackResponse.narrative : ''),
          visual: mode === 'adhoc' ? localFallbackResponse.visual : null,
          syncAction: customSync,
          deck: pr.deck,
          deckError: pr.error,
          // respuesta cruda solo cuando falló el deck, para diagnosticar desde el chat
          toqanRaw: mode !== 'adhoc' && !pr.deck ? raw.slice(0, 20000) : null,
          engineUsed: 'toqan',
        };
      }
      if (pollData.status === 'error') throw new Error('Toqan devolvió status=error');
    }
    throw new Error('Tiempo de espera agotado en Toqan API');
  };

  const handleSend = async (customText = null) => {
    const q = (customText ?? inputVal).trim();
    if (!q || isLoading) return;
    if (!customText) setInputVal('');

    const mode = outputMode;
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: q, mode }]);

    const analysis = classifyQueryHybrid(q, sessionMemory);
    const localResp = buildCopilotResponse(analysis, dataset);

    setSessionMemory({
      countries: analysis.slots.countries.length > 0 ? analysis.slots.countries : sessionMemory.countries,
      metrics: analysis.slots.metrics.length > 0 ? analysis.slots.metrics : sessionMemory.metrics,
      timeframe: analysis.slots.timeframe || sessionMemory.timeframe,
      lastIntent: analysis.intent,
    });

    const targetTabJump =
      analysis.slots.crossTabTopic === 'agencies'
        ? 2
        : analysis.slots.crossTabTopic === 'payments'
        ? 3
        : analysis.slots.crossTabTopic === 'products'
        ? 4
        : analysis.slots.crossTabTopic === 'kams'
        ? 5
        : analysis.slots.crossTabTopic === 'commissions'
        ? 6
        : 1;

    const makeLocalDeck = () =>
      buildLocalDeck({ mode, analysis, localResp, dataset, tabsData, selectedCountry });

    // Mensaje del asistente según el modo: adhoc = visual local; slide/deck = narrativa corta + SlideDeckCard
    const pushAssistant = ({ narrative, syncAction, deck, engineUsed, toqanRaw = null, deckError = null }) =>
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mode,
          narrative,
          visual: mode === 'adhoc' || !deck ? localResp.visual : null,
          deck: deck || null,
          syncAction,
          targetTabJump,
          analysis,
          engineUsed,
          toqanRaw,
          deckError,
        },
      ]);

    if (useToqan && hasKey) {
      setIsLoading(true);
      try {
        const tResp = await callToqanAgentFull(q, localResp, mode);
        if (mode === 'adhoc') {
          pushAssistant({ narrative: tResp.narrative, syncAction: tResp.syncAction, deck: null, engineUsed: 'toqan' });
        } else if (tResp.deck) {
          pushAssistant({
            narrative: tResp.narrative || 'Armé las slides con los datos del tablero.',
            syncAction: tResp.syncAction,
            deck: tResp.deck,
            engineUsed: 'toqan',
          });
        } else {
          const localDeck = makeLocalDeck();
          const notice = `*(Toqan no devolvió slides válidas${tResp.deckError ? ` [${tResp.deckError}]` : ''} · deck armado con motor local)*`;
          pushAssistant({
            narrative: `${tResp.narrative ? `${tResp.narrative}\n\n` : ''}${notice}`,
            syncAction: tResp.syncAction,
            deck: localDeck,
            engineUsed: 'tfidf',
            toqanRaw: tResp.toqanRaw,
            deckError: tResp.deckError,
          });
        }
      } catch (err) {
        const localDeck = mode === 'adhoc' ? null : makeLocalDeck();
        pushAssistant({
          narrative: `*(Aviso Toqan API: ${err.message} · Respaldo local activo)*\n\n${
            localDeck ? buildDeckNarrative(mode, localDeck, localResp) : localResp.narrative
          }`,
          syncAction: localResp.syncAction,
          deck: localDeck,
          engineUsed: 'tfidf',
        });
      } finally {
        setIsLoading(false);
        setLoadingStep('');
      }
      return;
    }

    if (mode === 'adhoc') {
      pushAssistant({ narrative: localResp.narrative, syncAction: localResp.syncAction, deck: null, engineUsed: 'tfidf' });
      return;
    }
    const localDeck = makeLocalDeck();
    pushAssistant({
      narrative: localDeck
        ? buildDeckNarrative(mode, localDeck, localResp)
        : localResp.narrative,
      syncAction: localResp.syncAction,
      deck: localDeck,
      engineUsed: 'tfidf',
    });
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* COLUMNA PRINCIPAL (IZQUIERDA / CENTRO): WORKSPACE CONVERSACIONAL TOQAN */}
      <div
        className={`xl:col-span-8 rounded-2xl border flex flex-col h-[calc(100vh-148px)] min-h-[620px] overflow-hidden transition-colors ${
          darkMode
            ? 'bg-slate-900/90 border-slate-800 shadow-xl shadow-black/25'
            : 'bg-white border-slate-200/90 shadow-sm'
        }`}
      >
        {/* Topbar del Workspace Toqan */}
        <div
          className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 ${
            darkMode ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50/90 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white shadow-md">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold tracking-tight">
                  Copiloto Ejecutivo B2B · Agente Toqan
                </h2>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    useToqan && hasKey
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : darkMode
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {useToqan && hasKey
                    ? '● Conectado a Toqan Agent API'
                    : '○ Esperando X-Api-Key Toqan (Previsualización Activa)'}
                </span>
              </div>
              <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Puerta de entrada conversacional con contexto 360° de las 6 pestañas ({selectedCountry})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleNewConversation}
              disabled={isLoading || (messages.length === 0 && !convId)}
              title="Borra la conversación, la memoria de sesión y el hilo de Toqan"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                darkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Borrar chat
            </button>
          </div>
        </div>

        {/* Input Conversacional Principal */}
        <div
          className={`p-4 border-b ${
            darkMode ? 'bg-slate-950/90 border-slate-800' : 'bg-slate-50/90 border-slate-200'
          }`}
        >
          {livePreview && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className={`px-2 py-0.5 rounded-md font-semibold ${
                  darkMode ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-100 text-indigo-700'
                }`}
              >
                {livePreview.intentLabel}
              </span>
              {livePreview.telemetry.expansions.slice(0, 5).map((ex, i) => (
                <span
                  key={i}
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                    darkMode ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  ⚡ {ex.from} → {ex.to}
                </span>
              ))}
            </div>
          )}

          <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
            <div
              role="tablist"
              aria-label="Modo de salida"
              className={`inline-flex rounded-xl border p-0.5 ${
                darkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-300'
              }`}
            >
              {OUTPUT_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={outputMode === m.id}
                  onClick={() => setOutputMode(m.id)}
                  className={`px-3 py-1.5 rounded-[10px] text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                    outputMode === m.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : darkMode
                      ? 'text-slate-300 hover:bg-slate-800'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {outputMode !== 'adhoc' && (
              <span className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                {outputMode === 'slide'
                  ? 'Responde con 1 slide lista para presentar y exportar a PPTX'
                  : 'Responde con un deck de 3–6 slides (situación → complicación → resolución)'}
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2.5"
          >
            <input
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder={
                outputMode === 'slide'
                  ? 'Pedí 1 slide: ej. "puente YoY de GB por mercado" o "ficha de Brasil"...'
                  : outputMode === 'deck'
                  ? 'Pedí un deck: ej. "deck ejecutivo de Brasil YTD" o "resumen del canal para el comité"...'
                  : 'Preguntale al Agente Toqan sobre P&L, Agencias, Pagos, Productos, KAMs o Comisiones...'
              }
              className={`flex-1 px-4 py-3 rounded-xl border text-xs sm:text-sm outline-none transition-colors ${
                darkMode
                  ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500 focus:border-indigo-500'
                  : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-indigo-600'
              }`}
            />
            <button
              type="submit"
              disabled={!inputVal.trim() || isLoading}
              className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              <span>Consultar</span>
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Stream de Mensajes */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((msg) =>
            msg.role === 'user' ? (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[78%] rounded-2xl rounded-br-sm px-4 py-2.5 text-xs sm:text-sm font-medium bg-indigo-600 text-white shadow-sm">
                  {msg.text}
                </div>
              </div>
            ) : (
              <div key={msg.id} className={`flex flex-col items-start ${msg.deck ? 'w-full max-w-4xl' : 'max-w-3xl'}`}>
                <div
                  className={`w-full rounded-2xl rounded-tl-sm border p-4 text-xs sm:text-[13px] leading-relaxed shadow-xs ${
                    darkMode
                      ? 'bg-slate-950/70 border-slate-800 text-slate-200'
                      : 'bg-slate-50/70 border-slate-200/90 text-slate-800'
                  }`}
                >
                  <div className="whitespace-pre-line">{renderMarkdownBold(msg.narrative)}</div>
                  {msg.toqanRaw && (
                    <details className="mt-2 text-[11px]">
                      <summary className="cursor-pointer text-amber-400 font-semibold">Ver respuesta cruda de Toqan (diagnóstico)</summary>
                      <pre className={`mt-1.5 p-2.5 rounded-lg border max-h-64 overflow-auto whitespace-pre-wrap font-mono text-[10.5px] ${darkMode ? 'bg-slate-950 border-slate-800 text-slate-300' : 'bg-white border-slate-200 text-slate-700'}`}>
                        {msg.toqanRaw}
                      </pre>
                    </details>
                  )}

                  {msg.deck && <SlideDeckCard deck={msg.deck} darkMode={darkMode} />}
                  {msg.deck && msg.syncAction && (
                    <button
                      onClick={() => {
                        onSyncDashboard(msg.syncAction);
                        onNavigateTab(msg.targetTabJump || 1);
                      }}
                      className={`mt-2 inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                        darkMode
                          ? 'bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                          : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                      }`}
                    >
                      <Pin className="w-3 h-3" />
                      Sincronizar Tablero ({msg.syncAction.country} · {METRIC_META[msg.syncAction.metric]?.short})
                    </button>
                  )}

                  <CopilotVisualCard
                    visual={msg.deck ? null : msg.visual || rebuiltVisuals[msg.id]}
                    syncAction={msg.syncAction}
                    onSyncDashboard={(act) => {
                      onSyncDashboard(act);
                      onNavigateTab(msg.targetTabJump || 1);
                    }}
                    darkMode={darkMode}
                  />

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <TelemetryDebugDrawer
                      analysis={msg.analysis}
                      engineUsed={msg.engineUsed}
                      darkMode={darkMode}
                    />
                    {msg.targetTabJump && (
                      <button
                        onClick={() => onNavigateTab(msg.targetTabJump)}
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                          darkMode
                            ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/25'
                            : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                        }`}
                      >
                        Ir a Pestaña {msg.targetTabJump} completa →
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          )}

          {isLoading && (
            <div
              className={`rounded-2xl border p-3.5 text-xs flex items-center gap-2.5 max-w-md ${
                darkMode ? 'bg-slate-950 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <Loader2 className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />
              <span>{loadingStep}</span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

      </div>

      {/* COLUMNA DERECHA: CATÁLOGO DE PROMPTS */}
      <div className="xl:col-span-4 space-y-5">
        <div
          className={`rounded-2xl border p-5 space-y-3 ${
            darkMode ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200/90 shadow-sm'
          }`}
        >
          <div className="text-xs font-bold uppercase tracking-wider text-indigo-400">
            Consultas Sugeridas para el Agente
          </div>
          {HOME_PROMPT_CATEGORIES.map((group) => (
            <div key={group.cat}>
              <div className="text-[11px] font-semibold text-slate-400 mb-1.5">{group.cat}</div>
              <div className="flex flex-wrap gap-1.5">
                {group.prompts.map((p) => (
                  <button
                    key={p}
                    onClick={() => handleSend(p)}
                    className={`text-left text-[11px] px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                      darkMode
                        ? 'bg-slate-950 border-slate-800 hover:border-indigo-500/60 text-slate-300'
                        : 'bg-slate-50 border-slate-200 hover:border-indigo-400 text-slate-700'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 9-C. PESTAÑA 2: DEMANDA · AGENCIAS AFILIADAS
// ============================================================================

// Estado vacío explícito (data live sin ese dato): nunca se completa con mock
const LiveEmpty = ({ title, text, darkMode, className = '' }) => (
  <div
    className={`rounded-xl border border-dashed p-4 text-xs ${
      darkMode ? 'border-slate-700 text-slate-400 bg-slate-950/30' : 'border-slate-300 text-slate-500 bg-slate-50'
    } ${className}`}
  >
    {title && <div className={`font-semibold mb-1 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>{title}</div>}
    {text}
  </div>
);
const LiveEmptyTab = ({ data, darkMode }) => (
  <LiveEmpty title="Sin data real para esta vista" text={`${data.reason} No se muestran cifras de ejemplo.`} darkMode={darkMode} />
);
// Envuelve una pestaña: si la data live no trae el bloque, estado vacío (sin romper el orden de hooks del componente interno)
const withLiveEmpty = (Inner) => (props) => (props.data && props.data.empty ? <LiveEmptyTab data={props.data} darkMode={props.darkMode} /> : <Inner {...props} />);

const Tab2AgenciesView = withLiveEmpty(({ data, selectedCountry, tableSearch, setTableSearch, darkMode }) => {
  const {
    activeAgenciesYTD,
    activeAgenciesYoY,
    pareto80Count,
    paretoPctBase,
    agenciesMonthly,
    paretoCurve,
    top8Agencies,
    top8Colors,
    top8Monthly,
    top60Agencies,
  } = data;

  const filteredAgencies = useMemo(() => {
    if (!tableSearch.trim()) return top60Agencies;
    const q = stripAccents(tableSearch.trim());
    return top60Agencies.filter(
      (a) =>
        stripAccents(a.name).includes(q) ||
        stripAccents(a.code).includes(q) ||
        stripAccents(a.kam).includes(q) ||
        stripAccents(a.country).includes(q)
    );
  }, [top60Agencies, tableSearch]);

  const maxGB = top60Agencies[0]?.gb27 || 1;
  const cardCls = `rounded-2xl border p-5 transition-colors ${
    darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'
  }`;

  return (
    <div className="space-y-6">
      {/* Banner Texto Insight Dinámico */}
      <div
        className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-4 ${
          darkMode
            ? 'bg-gradient-to-r from-indigo-950/60 to-slate-900 border-indigo-500/30'
            : 'bg-gradient-to-r from-indigo-50 to-white border-indigo-200'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5">
            <Building2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-indigo-400">
              Insight de Concentración Comercial · {selectedCountry} (YTD {YTD_TXT})
            </div>
            <p className="text-xs sm:text-sm mt-0.5">
              En el acumulado YTD operaron{' '}
              <strong>{activeAgenciesYTD.toLocaleString('es-AR')} agencias activas</strong> (
              <strong className={activeAgenciesYoY >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {formatYoY(activeAgenciesYoY)} YoY
              </strong>
              ). Por efecto Pareto, apenas{' '}
              <strong>{pareto80Count.toLocaleString('es-AR')} agencias</strong> (el{' '}
              <strong>{formatPct(paretoPctBase, 1)}</strong> de la base activa) explican el{' '}
              <strong>80.0% del Gross Bookings</strong> del período.
              {data.live && data.fvmYtd27 !== null && data.fvmYtd27 !== undefined && (
                <span title={FVM_TIP + ' ' + OC_EST_TIP}>
                  {' '}FVM YTD de agencias: <strong>{formatUSD(data.fvmYtd27)}</strong> (<strong className={data.fvmYoY >= 0 ? 'text-emerald-400' : 'text-rose-400'}>{formatYoY(data.fvmYoY)} YoY</strong>)
                  {data.ocEstYtd27 !== null && data.ocEstYtd27 !== undefined ? <> · OC est.: <strong>{formatUSD(data.ocEstYtd27)}</strong></> : null}.
                </span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Fila 1 de Gráficos: Agencias con Compra Mensual + Agencias que hacen el 80% (Doble eje) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className={cardCls}>
          <h3 className="text-base font-semibold">Agencias con Compra Mensual (≥1 venta)</h3>
          <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {data.live
              ? `Agencias distintas con venta por mes · barras = meses cerrados FY27 (sin Run Rate: no hay proyección por agencia) · Línea = FY26`
              : `Cantidad de agencias distintas activas por mes · Gris = Run Rate (${RR_TXT}) · Línea = FY26`}
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={agenciesMonthly}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatOrders(v, true)} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v, k) => [
                    Number(v).toLocaleString('es-AR'),
                    k === 'active27' ? 'Agencias FY27' : 'Agencias FY26 (LY)',
                  ]}
                  {...tipProps(darkMode)}
                />
                {rrStartLabel() && <ReferenceLine x={rrStartLabel()} stroke="#6366f1" strokeDasharray="4 4" />}
                <Bar dataKey="active27" radius={[4, 4, 0, 0]} maxBarSize={30}>
                  {agenciesMonthly.map((e, i) => (
                    <Cell key={i} fill={e.isRR ? (darkMode ? '#475569' : '#cbd5e1') : '#6366f1'} />
                  ))}
                </Bar>
                <Line type="monotone" dataKey="active26" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={cardCls}>
          <h3 className="text-base font-semibold">Agencias que Concentran el 80% de la Venta</h3>
          <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {data.live
              ? `Corte Pareto del YTD ${YTD_TXT} (agencias ordenadas por GB)`
              : 'Barras (Eje Izq.) = N° Agencias al 80% GB · Línea (Eje Der.) = % sobre agencias activas'}
          </p>
          {data.live ? (
            <div className="h-64 flex flex-col justify-center gap-4">
              <div className="grid grid-cols-3 gap-3 text-center">
                {[
                  { l: 'Agencias = 80% GB', v: formatOrders(pareto80Count) },
                  { l: '% de la base activa', v: formatPct(paretoPctBase, 1) },
                  { l: 'Agencias activas YTD', v: formatOrders(activeAgenciesYTD) },
                ].map((x) => (
                  <div key={x.l}>
                    <div className="text-2xl font-bold tabular-nums">{x.v}</div>
                    <div className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>{x.l}</div>
                  </div>
                ))}
              </div>
              <LiveEmpty
                title="Pareto mes a mes: sin dato"
                text="El ecosystem calcula el Pareto solo sobre el acumulado YTD; no trae el corte del 80% por mes."
                darkMode={darkMode}
              />
            </div>
          ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={agenciesMonthly}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
                <YAxis yAxisId="left" tickFormatter={(v) => formatOrders(v, true)} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="right" orientation="right" domain={[15, 40]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#10b981' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v, k) => [
                    k === 'paretoPct' ? `${v}%` : Number(v).toLocaleString('es-AR'),
                    k === 'paretoPct' ? '% Base Activa' : 'N° Agencias (80% GB)',
                  ]}
                  {...tipProps(darkMode)}
                />
                {rrStartLabel() && <ReferenceLine yAxisId="left" x={rrStartLabel()} stroke="#06b6d4" strokeDasharray="4 4" />}
                <Bar yAxisId="left" dataKey="paretoCount" radius={[4, 4, 0, 0]} maxBarSize={30}>
                  {agenciesMonthly.map((e, i) => (
                    <Cell key={i} fill={e.isRR ? (darkMode ? '#475569' : '#cbd5e1') : '#06b6d4'} />
                  ))}
                </Bar>
                <Line yAxisId="right" type="monotone" dataKey="paretoPct" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          )}
        </div>
      </div>

      {/* Fila 2: Curva de Concentración Pareto YTD + Evolución Mensual Top 8 Agencias */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className={`xl:col-span-5 ${cardCls}`}>
          <h3 className="text-base font-semibold">Curva de Concentración (Pareto) YTD</h3>
          <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Eje X = N° agencias ordenadas por GB · Guía en 80% GB ({pareto80Count.toLocaleString('es-AR')} ags)
            {data.live ? ' · puntos reales: Top 60, corte del 80% y total de agencias (tramos intermedios unidos en línea recta)' : ''}
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={paretoCurve} margin={{ top: 10, right: 14, left: 0, bottom: 4 }}>
                <defs>
                  <linearGradient id="paretoGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                <XAxis
                  dataKey="agencies"
                  type="number"
                  domain={[0, activeAgenciesYTD]}
                  tickFormatter={(v) => formatOrders(v, true)}
                  tick={{ fontSize: 10, fill: darkMode ? '#94a3b8' : '#64748b' }}
                />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v) => [`${v}%`, '% GB Acumulado']}
                  labelFormatter={(lbl) => `Top ${Number(lbl).toLocaleString('es-AR')} agencias`}
                  {...tipProps(darkMode)}
                />
                <ReferenceLine
                  y={80}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{ value: '80% GB', position: 'insideBottomRight', fill: '#f59e0b', fontSize: 11, fontWeight: 700 }}
                />
                <ReferenceLine
                  x={pareto80Count}
                  stroke="#10b981"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{
                    value: `${pareto80Count.toLocaleString('es-AR')} ags`,
                    position: 'insideTopRight',
                    fill: '#10b981',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                />
                <Area type={data.live ? 'linear' : 'monotone'} dataKey="cumGB" stroke="#6366f1" strokeWidth={2.5} fill="url(#paretoGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`xl:col-span-7 ${cardCls}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-base font-semibold">Evolución Mensual · Top 8 Agencias</h3>
              <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Gross Bookings mensual (USD) de las 8 principales agencias en {selectedCountry}
                {data.live ? ` · solo meses cerrados (${YTD_TXT})` : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 mb-3 text-[11px]">
            {top8Agencies.map((ag, idx) => (
              <span key={ag.code} className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: top8Colors[idx] }} />
                <span className="truncate max-w-[140px]">{ag.name}</span>
              </span>
            ))}
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={top8Monthly}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatUSD(v)} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v, key) => {
                    const idx = parseInt(key.replace('ag', ''), 10);
                    return [formatUSD(v), top8Agencies[idx]?.name || key];
                  }}
                  {...tipProps(darkMode)}
                />
                {rrStartLabel() && <ReferenceLine x={rrStartLabel()} stroke="#6366f1" strokeDasharray="4 4" />}
                {top8Agencies.map((ag, idx) => (
                  <Line
                    key={ag.code}
                    type="monotone"
                    dataKey={`ag${idx}`}
                    stroke={top8Colors[idx]}
                    strokeWidth={2}
                    dot={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tabla Ranking Top 60 Agencias YTD */}
      <div className={cardCls}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold">
              Ranking de Agencias YTD · Top 60 ({selectedCountry})
            </h3>
            <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {data.live
                ? `Código de agencia, KAM de la cartera actual, GB YTD ${YTD_TXT} vs mismo período FY26, share sobre el GB de agencias, órdenes y ticket (GB/orden)`
                : 'Incluye código de agencia afiliada, ejecutivo comercial KAM asignado y barra proporcional de GB'}
            </p>
          </div>
          <input
            type="text"
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
            placeholder="Buscar agencia, código AG- o KAM..."
            className={`px-3 py-1.5 rounded-xl border text-xs outline-none w-full sm:w-64 ${
              darkMode ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}
          />
        </div>

        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead className={`sticky top-0 z-10 ${darkMode ? 'bg-slate-900' : 'bg-white'}`}>
              <tr className={`border-b text-[11px] uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                <th className="py-2.5 px-2 text-left">#</th>
                <th className="py-2.5 px-2 text-left">Agencia (Código · Ejecutivo KAM)</th>
                <th className="py-2.5 px-2 text-right min-w-[160px]">GB YTD</th>
                <th className="py-2.5 px-2 text-right">GB LY</th>
                <th className="py-2.5 px-2 text-right">YoY</th>
                <th className="py-2.5 px-2 text-right">Share</th>
                <th className="py-2.5 px-2 text-right">Acum.</th>
                <th className="py-2.5 px-2 text-right">Órdenes</th>
                {data.live && <th className="py-2.5 px-2 text-right">Ticket</th>}
                {data.live && data.fvmYtd27 !== null && data.fvmYtd27 !== undefined && <th className="py-2.5 px-2 text-right" title={FVM_TIP}>FVM YTD</th>}
                {data.live && data.fvmYtd27 !== null && data.fvmYtd27 !== undefined && <th className="py-2.5 px-2 text-right cursor-help" title={OC_EST_TIP}>OC est. ⓘ</th>}
              </tr>
            </thead>
            <tbody className={`divide-y ${darkMode ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
              {filteredAgencies.map((ag) => (
                <tr key={ag.code} className={darkMode ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50'}>
                  <td className="py-2.5 px-2 font-semibold text-slate-400">{ag.rank}</td>
                  <td className="py-2.5 px-2">
                    <div className="font-semibold truncate max-w-[260px]">{ag.name}</div>
                    <div className={`text-[10.5px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      {ag.code} · {ag.country} ·{' '}
                      <span className={ag.kam === 'SIN KAM' ? 'text-amber-400 font-semibold' : ''}>
                        KAM: {ag.kam}
                      </span>
                      {data.live && ag.grupo && ag.grupo !== ag.name ? ` · Grupo: ${ag.grupo}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <div className="font-bold">{formatUSD(ag.gb27)}</div>
                    <div className="w-full h-1.5 rounded-full bg-slate-800/40 overflow-hidden mt-1">
                      <div
                        className="h-full bg-indigo-500 rounded-full"
                        style={{ width: `${Math.max(3, (ag.gb27 / maxGB) * 100)}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right text-slate-400">{formatUSD(ag.gb26)}</td>
                  <td className="py-2.5 px-2 text-right">
                    <YoYBadge value={ag.yoy} darkMode={darkMode} size="xs" />
                  </td>
                  <td className="py-2.5 px-2 text-right">{formatPct(ag.share, 2)}</td>
                  <td className="py-2.5 px-2 text-right text-slate-400">{formatPct(ag.cumShare, 1)}</td>
                  <td className="py-2.5 px-2 text-right">{formatOrders(ag.orders)}</td>
                  {data.live && <td className="py-2.5 px-2 text-right">{formatUSD(ag.ticket, false)}</td>}
                  {data.live && data.fvmYtd27 !== null && data.fvmYtd27 !== undefined && (
                    <td className="py-2.5 px-2 text-right" title={ag.fvm26 !== null ? 'FVM LY: ' + fmtUsdN(ag.fvm26) + ' · YoY ' + formatYoY(ag.fvmYoY) : undefined}>{fmtUsdN(ag.fvm27)}</td>
                  )}
                  {data.live && data.fvmYtd27 !== null && data.fvmYtd27 !== undefined && <td className="py-2.5 px-2 text-right text-slate-400" title={OC_EST_TIP}>{fmtUsdN(ag.ocEst27)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
});

// ============================================================================
// 9-D. PESTAÑA 3: MÉTODOS DE PAGO Y FINANCIACIÓN
// ============================================================================

const Tab3PaymentsView = withLiveEmpty(({ data, selectedCountry, tableSearch, darkMode }) => {
  const { paymentsYTD, paymentsMonthly100, installmentsData } = data;
  const cardCls = `rounded-2xl border p-5 transition-colors ${
    darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'
  }`;

  const q = stripAccents(tableSearch.trim());

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Barras 100% Apiladas Mensuales */}
        <div className={`xl:col-span-7 ${cardCls}`}>
          <h3 className="text-base font-semibold">
            Mix de GB por Método de Pago · 100% Apilado ({selectedCountry})
          </h3>
          <p className={`text-xs mt-0.5 mb-3 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {data.live
              ? `Participación mensual sobre Gross Bookings · solo meses cerrados (${YTD_TXT}) · base: fecha de reconocimiento (GB reconocido; las reservas "Reservá y pagá después" que se cancelan no figuran) · fuente html_world`
              : `Participación mensual sobre Gross Bookings · ${RR_TXT} corresponde a Run Rate`}
          </p>
          <div className="flex flex-wrap gap-4 mb-3 text-xs">
            {paymentsYTD.map((p) => (
              <span key={p.key} className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: p.color }} />
                <span>{p.method}</span>
              </span>
            ))}
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentsMonthly100}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v, k) => {
                    const found = paymentsYTD.find((p) => p.key === k);
                    return [`${v}%`, found?.method || k];
                  }}
                  {...tipProps(darkMode)}
                />
                {rrStartLabel() && <ReferenceLine x={rrStartLabel()} stroke="#fff" strokeDasharray="3 3" />}
                {paymentsYTD.map((p, i) => (
                  <Bar key={p.key} dataKey={p.key} stackId="a" fill={p.color} radius={i === paymentsYTD.length - 1 ? [4, 4, 0, 0] : undefined} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Tabla YTD Métodos de Pago */}
        <div className={`xl:col-span-5 ${cardCls}`}>
          <h3 className="text-base font-semibold">Detalle por Método de Pago · YTD</h3>
          <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Volumen acumulado {YTD_TXT}, Share y diferencia en puntos porcentuales (Δ pp vs LY)
            {data.live && ' · base: fecha de reconocimiento (GB reconocido; las reservas "Reservá y pagá después" que se cancelan no figuran)'}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead>
                <tr className={`border-b text-[11px] uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2.5 px-2 text-left">Método</th>
                  <th className="py-2.5 px-2 text-right">GB YTD</th>
                  <th className="py-2.5 px-2 text-right">Share</th>
                  <th className="py-2.5 px-2 text-right">Δ pp vs LY</th>
                  <th className="py-2.5 px-2 text-right">YoY</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${darkMode ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
                {paymentsYTD.map((row) => {
                  const highlighted = q && stripAccents(row.method).includes(q);
                  return (
                    <tr
                      key={row.key}
                      className={
                        highlighted
                          ? 'bg-indigo-600/20 font-semibold'
                          : darkMode
                          ? 'hover:bg-slate-800/40'
                          : 'hover:bg-slate-50'
                      }
                    >
                      <td className="py-3 px-2 font-semibold flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: row.color }} />
                        {row.method}
                      </td>
                      <td className="py-3 px-2 text-right font-bold">{formatUSD(row.gb27)}</td>
                      <td className="py-3 px-2 text-right">{formatPct(row.share, 1)}</td>
                      <td
                        className={`py-3 px-2 text-right font-semibold ${
                          row.deltaPP >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {row.deltaPP === null || row.deltaPP === undefined ? '–' : `${row.deltaPP >= 0 ? '+' : ''}${row.deltaPP.toFixed(1)} pp`}
                      </td>
                      <td className="py-3 px-2 text-right">
                        <YoYBadge value={row.yoy} darkMode={darkMode} size="xs" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Cuotas · Pagos con Tarjeta */}
      <div className={cardCls}>
        <h3 className="text-base font-semibold">
          {data.live ? `Cuotas · Share del GB según plazo (${selectedCountry})` : `Cuotas · Pagos con Tarjeta de Crédito (${selectedCountry})`}
        </h3>
        <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
          {data.live
            ? `YTD ${YTD_TXT} · base: fecha de reconocimiento (GB reconocido; las reservas "Reservá y pagá después" que se cancelan no figuran) · denominador = todo el GB del canal (todos los medios de pago; "1 pago" incluye efectivo, transferencia, etc.) · barra violeta = FY27, ámbar = mismo período FY26 · "s/d" = sin dato`
            : 'Share de GB con tarjeta según plazo de financiación (“s/d” = sin dato reportado por adquirente)'}
        </p>
        {!installmentsData ? (
          <LiveEmpty title="Cuotas: sin dato" text={`El endpoint no trae cuotas para ${selectedCountry}.`} darkMode={darkMode} />
        ) : (
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={installmentsData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
              <XAxis dataKey="tramo" tick={{ fontSize: 12, fill: darkMode ? '#cbd5e1' : '#334155', fontWeight: 600 }} tickLine={false} />
              <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
              <Tooltip
                formatter={(v, k) => [`${v}% ${data.live ? 'del GB' : 'del GB Tarjeta'}`, k === 'shareLY' ? 'FY26 (LY)' : 'Participación']}
                {...tipProps(darkMode)}
              />
              <Bar dataKey="share" radius={[6, 6, 0, 0]} maxBarSize={54}>
                {installmentsData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.tramo === 's/d' ? '#64748b' : '#8b5cf6'} />
                ))}
              </Bar>
              {data.live && <Bar dataKey="shareLY" fill="#f59e0b" fillOpacity={0.75} radius={[6, 6, 0, 0]} maxBarSize={30} />}
            </BarChart>
          </ResponsiveContainer>
        </div>
        )}
      </div>
    </div>
  );
});

// ============================================================================
// 9-E. PESTAÑA 4: QUÉ VENDEMOS (PRODUCTO + DUAL TOP 25 POR VERTICAL)
// ============================================================================

// ¿En qué vendemos? País · Destino · Producto: tres tablas con filtrado cruzado (click en una fila filtra las otras dos; chips para limpiar).
// Base GESTIÓN (fecha de reserva, P&L operativo), canal HTML, USD nominal: html_world.json.destinos (Daily_Dashboard/html_world_sync.py).
const DESTINO_METRICAS = [
  { key: 'gb', label: 'GB', i: 0, tip: 'Gross Bookings por fecha de gestión' },
  { key: 'nr', label: 'NR', i: 1, tip: 'Net Revenue por fecha de gestión' },
  { key: 'fvm', label: 'FVM', i: 2, tip: 'FVM (margen) por fecha de gestión' },
];
const DestinosCruce = ({ data, selectedCountry, tableSearch, darkMode }) => {
  const [metric, setMetric] = useState('gb');
  const [destMode, setDestMode] = useState('ciudad');
  const [sel, setSel] = useState({ pais: null, destino: null, producto: null });
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  const cardCls = `rounded-2xl border p-5 transition-colors ${darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'}`;
  const m = DESTINO_METRICAS.find((x) => x.key === metric) || DESTINO_METRICAS[0];
  const q = stripAccents((tableSearch || '').trim());
  const rows = data ? data.rows : [];
  // Métricas disponibles: NR / FVM solo si el json las trae con valores
  const hay = useMemo(() => [0, 1, 2].map((i) => rows.some((r) => Number(r[3 + i]) !== 0 || Number(r[6 + i]) !== 0)), [rows]);
  const dispo = (x) => hay[x.i];
  const base = useMemo(() => rows.filter((r) => selectedCountry === 'Total' || r[0] === selectedCountry), [rows, selectedCountry]);
  const cat = (data && data.cat) || {};
  const destKey = (r) => {
    const c = cat[r[2]];
    if (destMode === 'ciudad') return r[2];
    return c ? (c[1] === '?' ? '?' : c[1]) : '?';
  };
  const destLabel = (k) => {
    if (k === '?') return 'Sin destino';
    if (destMode === 'ciudad') { const c = cat[k]; return c ? c[0] : k; }
    const hit = Object.values(cat).find((c) => c[1] === k);
    return hit ? hit[2] : k;
  };
  const prodLabel = (p) => PRODUCT_LABELS[String(p).toLowerCase()] || p;
  const keyOf = { pais: (r) => r[0], destino: destKey, producto: (r) => r[1] };
  const labelOf = { pais: (k) => k, destino: destLabel, producto: prodLabel };
  const tabla = (dim) => {
    const acc = new Map();
    for (const r of base) {
      if ((dim !== 'pais' && sel.pais && r[0] !== sel.pais) || (dim !== 'destino' && sel.destino && destKey(r) !== sel.destino) || (dim !== 'producto' && sel.producto && r[1] !== sel.producto)) continue;
      const k = keyOf[dim](r);
      const o = acc.get(k) || [0, 0];
      o[0] += Number(r[3 + m.i]) || 0; o[1] += Number(r[6 + m.i]) || 0;
      acc.set(k, o);
    }
    const total = [...acc.values()].reduce((s, o) => s + o[0], 0);
    const total26 = [...acc.values()].reduce((s, o) => s + o[1], 0);
    let list = [...acc.entries()].map(([k, o]) => ({ k, name: labelOf[dim](k), v27: o[0], v26: o[1], share: total > 0 ? o[0] / total : null, yoy: calcYoY(o[0], o[1]) }))
      .filter((x) => x.v27 !== 0 || x.v26 !== 0).sort((a, b) => b.v27 - a.v27);
    return { list, total, total26 };
  };
  const tPais = tabla('pais'), tDest = tabla('destino'), tProd = tabla('producto');
  const toggle = (dim, k) => setSel((s) => ({ ...s, [dim]: s[dim] === k ? null : k }));
  const chips = [['pais', 'País', sel.pais && sel.pais], ['destino', destMode === 'ciudad' ? 'Destino' : 'País destino', sel.destino && destLabel(sel.destino)], ['producto', 'Producto', sel.producto && prodLabel(sel.producto)]].filter((c) => c[2]);
  const btn = (on, dis) => `px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${dis ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'} ${on ? 'bg-indigo-600 text-white shadow-xs' : darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'}`;
  const seg = `inline-flex p-1 rounded-xl border ${darkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'}`;
  const panels = [
    { dim: 'pais', title: 'País (de la agencia)', t: tPais, max: 12 },
    { dim: 'destino', title: destMode === 'ciudad' ? 'Destino (ciudad)' : 'País destino', t: tDest, max: 25 },
    { dim: 'producto', title: 'Producto', t: tProd, max: 12 },
  ];
  return (
    <div className={cardCls}>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3">
        <div>
          <h3 className="text-base font-semibold">¿En qué vendemos? · País · Destino · Producto</h3>
          <p className={`text-xs mt-0.5 ${muted}`}>
            {m.label} YTD {YTD_TXT} por fecha de gestión (P&L operativo) · canal HTML · USD nominal · click en una fila para filtrar las otras dos tablas
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className={seg} role="group" aria-label="Métrica">
            {DESTINO_METRICAS.map((x) => (
              <button key={x.key} type="button" disabled={!dispo(x)} aria-pressed={metric === x.key} onClick={() => setMetric(x.key)} className={btn(metric === x.key, !dispo(x))}
                title={dispo(x) ? x.tip : `${x.label} deshabilitado: html_world.json no trae ${x.label} a nivel destino (correr "Actualizar reales")`}>
                {x.label}
              </button>
            ))}
          </div>
          <div className={seg} role="group" aria-label="Nivel de destino">
            {[['ciudad', 'Ciudad destino'], ['pais', 'País destino']].map(([k, l]) => (
              <button key={k} type="button" aria-pressed={destMode === k} onClick={() => { setDestMode(k); setSel((s) => ({ ...s, destino: null })); }} className={btn(destMode === k, false)}>{l}</button>
            ))}
          </div>
        </div>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {chips.map(([dim, l, v]) => (
            <button key={dim} type="button" onClick={() => setSel((s) => ({ ...s, [dim]: null }))} title="Quitar este filtro"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${darkMode ? 'bg-indigo-500/15 border-indigo-400/40 text-indigo-200' : 'bg-indigo-50 border-indigo-200 text-indigo-700'}`}>
              {l}: {v} <span aria-hidden="true">×</span>
            </button>
          ))}
          <button type="button" onClick={() => setSel({ pais: null, destino: null, producto: null })} className={`text-[11px] underline cursor-pointer ${muted}`}>Limpiar todo</button>
        </div>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {panels.map(({ dim, title, t, max }) => {
          const vis = t.list.filter((x) => !q || stripAccents(x.name).includes(q));
          const shown = vis.slice(0, max);
          const resto = vis.length - shown.length;
          const maxV = (t.list[0] && t.list[0].v27) || 1;
          return (
            <div key={dim} className={`rounded-xl border p-3.5 ${darkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50/70 border-slate-200'}`}>
              <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-2">{title} <span className={`font-normal normal-case ${muted}`}>· {m.label} {formatUSD(t.total)} · YoY <YoYBadge value={calcYoY(t.total, t.total26)} darkMode={darkMode} size="xs" /></span></h4>
              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-xs border-collapse tabular-nums">
                  <thead className={`sticky top-0 ${darkMode ? 'bg-slate-950' : 'bg-slate-50'}`}>
                    <tr className={`border-b text-[10.5px] uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                      <th className="py-2 px-1.5 text-left">{dim === 'pais' ? 'País' : dim === 'producto' ? 'Producto' : destMode === 'ciudad' ? 'Ciudad' : 'País'}</th>
                      <th className="py-2 px-1.5 text-right min-w-[100px]">{m.label} YTD</th>
                      <th className="py-2 px-1.5 text-right">Share</th>
                      <th className="py-2 px-1.5 text-right">YoY</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${darkMode ? 'divide-slate-800/60' : 'divide-slate-200/60'}`}>
                    {shown.map((x) => {
                      const on = sel[dim] === x.k;
                      return (
                        <tr key={x.k} onClick={() => toggle(dim, x.k)} aria-selected={on}
                          className={`cursor-pointer ${on ? (darkMode ? 'bg-indigo-500/20' : 'bg-indigo-100') : darkMode ? 'hover:bg-slate-900' : 'hover:bg-white'}`}>
                          <td className={`py-1.5 px-1.5 ${on ? 'font-bold' : 'font-semibold'}`}><div className="truncate max-w-[170px]" title={x.name}>{x.name}</div></td>
                          <td className="py-1.5 px-1.5 text-right">
                            <div className="font-bold">{formatUSD(x.v27)}</div>
                            <div className="w-full h-1.5 rounded-full bg-slate-800/40 overflow-hidden mt-0.5">
                              <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${Math.max(3, Math.max(0, x.v27 / maxV) * 100)}%` }} />
                            </div>
                          </td>
                          <td className="py-1.5 px-1.5 text-right">{x.share === null ? '–' : formatPct(x.share, 1)}</td>
                          <td className="py-1.5 px-1.5 text-right"><YoYBadge value={x.yoy} darkMode={darkMode} size="xs" /></td>
                        </tr>
                      );
                    })}
                    {shown.length === 0 && (<tr><td colSpan={4} className={`py-3 text-center ${muted}`}>Sin filas con esta combinación.</td></tr>)}
                  </tbody>
                </table>
              </div>
              {resto > 0 && (<div className={`text-[10.5px] mt-2 ${muted}`}>+ {resto} más fuera del Top {max} (el total de arriba los incluye)</div>)}
            </div>
          );
        })}
      </div>
      <p className={`text-[10.5px] mt-3 ${muted}`}>
        Destino = ciudad destino del producto (en un paquete, la de cada componente); las ciudades fuera del Top 300 se agrupan en «Otras ciudades · país». «Sin destino» = productos sin ciudad (p. ej. seguros).
        FVM sin ajuste RG. Hasta el último mes cerrado vs mismo tramo FY26. Distinta base que el resto de la pestaña (reconocimiento).
      </p>
    </div>
  );
};

const Tab4ProductsView = ({
  data,
  selectedCountry,
  productVertical,
  setProductVertical,
  tableSearch,
  setTableSearch,
  darkMode,
}) => {
  const { productsYTD, productsMonthly, productDetails } = data;
  const cardCls = `rounded-2xl border p-5 transition-colors ${
    darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'
  }`;

  const activeDetail = productDetails[productVertical] || productDetails.Hoteles;
  const q = stripAccents(tableSearch.trim());

  const filterList = (list) =>
    !q ? list : list.filter((it) => stripAccents(it.name).includes(q) || stripAccents(it.sub).includes(q));

  const listA = filterList(activeDetail.listA);
  const listB = activeDetail.listB ? filterList(activeDetail.listB) : null;
  const maxA = activeDetail.listA[0]?.gb27 || 1;
  const maxB = activeDetail.listB?.[0]?.gb27 || 1;
  const liveTitles = { Hoteles: 'Top 25 hoteles', Vuelos: 'Top 25 aerolíneas · Nombre (IATA)', Actividades: 'Top 25 actividades' };
  const routes = data.live ? filterList(data.routesTop || []) : [];
  const conRutas = data.live && (data.routesTop || []).length > 0;
  const liveMissing = { Hoteles: 'destinos hoteleros (ciudad)', Vuelos: conRutas ? null : 'rutas aéreas', Actividades: 'destinos de actividades' };
  const panels = data.live
    ? [{ title: liveTitles[productVertical], rows: listA, maxVal: maxA },
        ...(productVertical === 'Vuelos' && conRutas
          ? [{ title: 'Top 25 rutas (Origen–Destino) · no sumar con aerolíneas: son los mismos vuelos', rows: routes, maxVal: (data.routesTop[0] && data.routesTop[0].gb27) || 1, otros: data.routesOtros }]
          : [])]
    : [
        { title: titlesByVertical[productVertical].a, rows: listA, maxVal: maxA },
        { title: titlesByVertical[productVertical].b, rows: listB, maxVal: maxB },
      ];

  const titlesByVertical = {
    Hoteles: { a: 'Top 25 Hoteles (con Ciudad)', b: 'Top 25 Destinos Hoteleros (Ciudad, País)' },
    Vuelos: { a: 'Top 25 Rutas Aéreas (Origen–Destino · Tipo)', b: 'Top 25 Aerolíneas (Código IATA)' },
    Actividades: { a: 'Top 25 Actividades y Parques (con Ciudad)', b: 'Top 25 Destinos de Actividades' },
  };

  return (
    <div className="space-y-6">
      {data.live && (data.destinos
        ? <DestinosCruce data={data.destinos} selectedCountry={selectedCountry} tableSearch={tableSearch} darkMode={darkMode} />
        : <LiveEmpty title="¿En qué vendemos? sin dato" text='html_world.json todavía no trae el bloque de destinos por fecha de gestión (país × destino × producto). Se completa con "Actualizar reales" (Daily_Dashboard/html_world_sync.py).' darkMode={darkMode} />)}
      {!productsYTD ? (
        <div className={cardCls}>
          <h3 className="text-base font-semibold">Mix de Producto · YTD ({selectedCountry})</h3>
          <LiveEmpty
            className="mt-3"
            title="Mix por producto: sin dato por país"
            text="El GB, órdenes y ticket por producto salen del P&L contable, que llega solo para el Total del canal HTML. Elegí Total en el filtro de país para verlo. Los rankings de abajo sí son del país."
            darkMode={darkMode}
          />
        </div>
      ) : (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Gráfico Mensual Apilado de GB por Producto */}
        <div className={`xl:col-span-7 ${cardCls}`}>
          <h3 className="text-base font-semibold">GB Mensual por Producto ({selectedCountry})</h3>
          <p className={`text-xs mt-0.5 mb-3 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Barras apiladas en USD · {YTD_TXT} Real | {RR_TXT} Run Rate
          </p>
          <div className="flex flex-wrap gap-4 mb-3 text-xs">
            {productsYTD.map((p) => (
              <span key={p.key} className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: p.color }} />
                <span>{p.prod}</span>
              </span>
            ))}
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={productsMonthly}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatUSD(v)} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v, k) => {
                    const found = productsYTD.find((p) => p.key === k);
                    return [formatUSD(v), found?.prod || k];
                  }}
                  {...tipProps(darkMode)}
                />
                {rrStartLabel() && <ReferenceLine x={rrStartLabel()} stroke="#6366f1" strokeDasharray="4 4" />}
                {productsYTD.map((p, i) => (
                  <Bar key={p.key} dataKey={p.key} stackId="p" fill={p.color} radius={i === productsYTD.length - 1 ? [4, 4, 0, 0] : undefined}>
                    {productsMonthly.map((d, j) => (
                      <Cell key={j} fill={p.color} fillOpacity={d.isRR ? 0.4 : 1} />
                    ))}
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Tabla Resumen Producto YTD */}
        <div className={`xl:col-span-5 ${cardCls}`}>
          <h3 className="text-base font-semibold">Mix de Producto · YTD ({YTD_TXT})</h3>
          <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {data.live
              ? 'P&L contable del canal HTML (Total) · volumen, participación, YoY, órdenes y ticket (GB/orden)'
              : 'Volumen, participación, crecimiento YoY, reservas y ticket promedio (GB/orden)'}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead>
                <tr className={`border-b text-[11px] uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2.5 px-2 text-left">Producto</th>
                  <th className="py-2.5 px-2 text-right">GB YTD</th>
                  <th className="py-2.5 px-2 text-right">Share</th>
                  <th className="py-2.5 px-2 text-right">YoY</th>
                  <th className="py-2.5 px-2 text-right">Órdenes</th>
                  <th className="py-2.5 px-2 text-right">GB/orden</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${darkMode ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
                {productsYTD.map((p) => (
                  <tr key={p.key} className={darkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                    <td className="py-3 px-2 font-semibold flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                      {p.prod}
                    </td>
                    <td className="py-3 px-2 text-right font-bold">{formatUSD(p.gb27)}</td>
                    <td className="py-3 px-2 text-right">{formatPct(p.share, 1)}</td>
                    <td className="py-3 px-2 text-right">
                      <YoYBadge value={p.yoy} darkMode={darkMode} size="xs" />
                    </td>
                    <td className="py-3 px-2 text-right">{formatOrders(p.orders, true)}</td>
                    <td className="py-3 px-2 text-right font-medium">{formatUSD(p.gbPerOrder, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      )}

      {/* Selector Toggle Hoteles / Vuelos / Actividades + Dos Tablas Top 25 */}
      <div className={cardCls}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="text-base font-semibold">
              Detalle de Productos Principales · Rankings Top 25 YTD
            </h3>
            <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {data.live
                ? `YTD ${YTD_TXT} · html_world (fecha de reconocimiento) · sin YoY: el ranking FY26 del endpoint es del año completo, no del mismo período`
                : 'Seleccioná la vertical para inspeccionar inventario, rutas, aerolíneas y destinos'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder={`Filtrar en ${productVertical}...`}
              className={`px-3 py-1.5 rounded-xl border text-xs outline-none w-44 ${
                darkMode ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            />
            <div
              className={`inline-flex p-1 rounded-xl border ${
                darkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'
              }`}
            >
              {['Hoteles', 'Vuelos', 'Actividades'].map((v) => (
                <button
                  key={v}
                  onClick={() => setProductVertical(v)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    productVertical === v
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : darkMode
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        </div>

        {data.live && !data.topAvailable && (
          <LiveEmpty title="Rankings: sin dato" text={`El endpoint no trae el Top de productos para ${selectedCountry}.`} darkMode={darkMode} />
        )}
        {data.live && data.topAvailable && (
          <div className={`text-[11px] mb-3 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {activeDetail.otros
              ? `Resto fuera del Top 25: ${formatUSD(activeDetail.otros.gb27)} · ${formatOrders(activeDetail.otros.ordenes27)} órdenes. `
              : ''}
            {liveMissing[productVertical] ? `Sin dato de ${liveMissing[productVertical]} en el endpoint. ` : ''}
            YTD {YTD_TXT} vs mismo período FY26 · html_world.json (fecha de reconocimiento).
          </div>
        )}
        <div className={`grid grid-cols-1 ${panels.length > 1 ? 'xl:grid-cols-2' : ''} gap-6`}>
          {panels.map((panel, pIdx) => (
            <div
              key={pIdx}
              className={`rounded-xl border p-3.5 ${
                darkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50/70 border-slate-200'
              }`}
            >
              <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-3">
                {panel.title}
              </h4>
              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-xs border-collapse tabular-nums">
                  <thead className={`sticky top-0 ${darkMode ? 'bg-slate-950' : 'bg-slate-50'}`}>
                    <tr className={`border-b text-[10.5px] uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                      <th className="py-2 px-1.5 text-left">#</th>
                      <th className="py-2 px-1.5 text-left">Ítem</th>
                      <th className="py-2 px-1.5 text-right min-w-[125px]">GB YTD</th>
                      {data.live && <th className="py-2 px-1.5 text-right">GB LY</th>}
                      <th className="py-2 px-1.5 text-right">{data.live ? 'Ticket' : 'YoY'}</th>
                      {data.live && panel.rows.some((r) => r.yoy !== null && r.yoy !== undefined) && <th className="py-2 px-1.5 text-right">YoY</th>}
                      <th className="py-2 px-1.5 text-right">Órdenes</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${darkMode ? 'divide-slate-800/60' : 'divide-slate-200/60'}`}>
                    {panel.rows.map((it) => (
                      <tr key={it.rank} className={darkMode ? 'hover:bg-slate-900' : 'hover:bg-white'}>
                        <td className="py-2 px-1.5 text-slate-400 font-semibold">{it.rank}</td>
                        <td className="py-2 px-1.5">
                          <div className="font-semibold truncate max-w-[210px]">{it.name}</div>
                          <div className="text-[10px] text-slate-400">{it.sub}</div>
                        </td>
                        <td className="py-2 px-1.5 text-right">
                          <div className="font-bold">{formatUSD(it.gb27)}</div>
                          <div className="w-full h-1.5 rounded-full bg-slate-800/40 overflow-hidden mt-0.5">
                            <div
                              className="h-full bg-indigo-500 rounded-full"
                              style={{ width: `${Math.max(4, (it.gb27 / panel.maxVal) * 100)}%` }}
                            />
                          </div>
                        </td>
                        {data.live && <td className="py-2 px-1.5 text-right text-slate-400">{fmtUsdN(it.gb26)}</td>}
                        <td className="py-2 px-1.5 text-right">
                          {data.live ? formatUSD(it.ticket, false) : <YoYBadge value={it.yoy} darkMode={darkMode} size="xs" />}
                        </td>
                        {data.live && panel.rows.some((r) => r.yoy !== null && r.yoy !== undefined) && (
                          <td className="py-2 px-1.5 text-right"><YoYBadge value={it.yoy ?? null} darkMode={darkMode} size="xs" /></td>
                        )}
                        <td className="py-2 px-1.5 text-right">{formatOrders(it.orders)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {panel.otros && (
                <div className={`text-[10.5px] mt-2 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  Resto fuera del Top 25: {formatUSD(panel.otros.gb27)} · {formatOrders(panel.otros.ordenes27)} órdenes
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 9-F. PESTAÑA 5: EJECUTIVOS COMERCIALES (KAM)
// ============================================================================

const Tab5KamsView = withLiveEmpty(({ data, selectedCountry, tableSearch, setTableSearch, darkMode }) => {
  const { kpisNov, kamMonthly, kamRows } = data;
  const live = !!data.live;
  const kamChart = data.kamChart || [];
  const directorRows = data.directorRows || [];
  const lyTxt = (txt) => (txt === null || txt === undefined ? null : txt);
  const cardCls = `rounded-2xl border p-5 transition-colors ${
    darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'
  }`;

  const filteredKams = useMemo(() => {
    if (!tableSearch.trim()) return kamRows;
    const q = stripAccents(tableSearch.trim());
    return kamRows.filter(
      (r) =>
        stripAccents(r.kam).includes(q) ||
        stripAccents(r.mainAgency).includes(q) ||
        stripAccents(r.country).includes(q)
    );
  }, [kamRows, tableSearch]);

  const maxKamGB = Math.max(...kamRows.map((k) => k.gb27), 1);
  const conFvmKam = !!data.live && kamRows.some((k) => k.fvm27 !== null && k.fvm27 !== undefined);

  return (
    <div className="space-y-6">
      {/* 4 KPIs: mock = último mes real cerrado vs mismo mes LY; live = YTD vs mismo período LY */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className={cardCls}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-400">Ejecutivos Cartera Activa</span>
            <YoYBadge value={kpisNov.activeKamsYoY} darkMode={darkMode} />
          </div>
          <div className="text-2xl font-bold mt-2 tabular-nums">{kpisNov.activeKamsNov}</div>
          <div className="text-xs text-slate-400 mt-2 pt-2 border-t border-slate-800/50">
            {live ? `KAMs con venta · YTD ${YTD_TXT}` : `Corte Nov Real · Nov LY: ${kpisNov.activeKamsNovLY} KAMs`}
          </div>
        </div>

        <div className={cardCls}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-400">Agencias Activas / KAM</span>
            <YoYBadge value={kpisNov.agPerKamYoY} darkMode={darkMode} />
          </div>
          <div className="text-2xl font-bold mt-2 tabular-nums">
            {kpisNov.agPerKamNov === null || kpisNov.agPerKamNov === undefined ? '–' : live ? Math.round(kpisNov.agPerKamNov) : kpisNov.agPerKamNov}
          </div>
          <div className="text-xs text-slate-400 mt-2 pt-2 border-t border-slate-800/50">
            {live ? `Agencias activas por KAM · YTD ${YTD_TXT}` : `Corte Nov Real · Nov LY: ${kpisNov.agPerKamNovLY} ags/KAM`}
          </div>
        </div>

        <div className={cardCls}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-400">{live ? 'GB YTD / Ejecutivo' : 'GB Mensual / Ejecutivo'}</span>
            <YoYBadge value={kpisNov.gbPerKamYoY} darkMode={darkMode} />
          </div>
          <div className="text-2xl font-bold mt-2 tabular-nums">{formatUSD(kpisNov.gbPerKamNov)}</div>
          <div className="text-xs text-slate-400 mt-2 pt-2 border-t border-slate-800/50">
            {live ? `YTD ${YTD_TXT} · mismo período LY: ${formatUSD(kpisNov.gbPerKamNovLY)}` : `Corte Nov Real · Nov LY: ${formatUSD(kpisNov.gbPerKamNovLY)}`}
          </div>
        </div>

        <div className={cardCls}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-400">% GB SIN KAM Asignado</span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
              {formatPP(kpisNov.noKamShare, kpisNov.noKamShareLY)}
            </span>
          </div>
          <div className="text-2xl font-bold mt-2 tabular-nums">{formatPct(kpisNov.noKamShare, 1)}</div>
          <div className="text-xs text-slate-400 mt-2 pt-2 border-t border-slate-800/50">
            {live ? `Agencias sin ejecutivo · YTD ${YTD_TXT}` : 'Agencias sin ejecutivo'}
            {lyTxt(kpisNov.noKamShareLY) !== null ? ` · ${live ? 'LY' : 'Nov LY'}: ${formatPct(kpisNov.noKamShareLY, 1)}` : ''}
          </div>
        </div>
      </section>

      {/* Live: no hay serie mensual por KAM; se muestra el YTD por KAM (top 12) y por director */}
      {live && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className={cardCls}>
            <h3 className="text-base font-semibold">GB YTD por Ejecutivo KAM · Top {kamChart.length}</h3>
            <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              GB YTD {YTD_TXT} FY27 vs mismo período FY26 · excluye agencias SIN KAM · sin serie mensual por KAM en la fuente
            </p>
            {kamChart.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs text-slate-400">Sin KAMs con venta en el período.</div>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={kamChart} margin={{ bottom: 40 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                    <XAxis dataKey="kam" interval={0} angle={-35} textAnchor="end" height={60} tick={{ fontSize: 10, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
                    <YAxis tickFormatter={(v) => formatUSD(v)} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(v, k) => [formatUSD(v), k === 'gb27' ? `GB YTD FY27` : 'GB mismo período FY26']}
                      {...tipProps(darkMode)}
                    />
                    <Bar dataKey="gb27" fill="#6366f1" radius={[4, 4, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="gb26" fill={darkMode ? '#64748b' : '#cbd5e1'} radius={[4, 4, 0, 0]} maxBarSize={26} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className={cardCls}>
            <h3 className="text-base font-semibold">Cartera por Director · YTD {YTD_TXT}</h3>
            <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              GB YTD FY27 vs mismo período FY26, KAMs con venta y agencias de cada director (incluye agencias SIN KAM)
            </p>
            {directorRows.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs text-slate-400">Sin datos por director.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse tabular-nums">
                  <thead>
                    <tr className={`border-b text-[11px] uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                      <th className="py-2.5 px-2 text-left">Director</th>
                      <th className="py-2.5 px-2 text-right">GB FY27</th>
                      <th className="py-2.5 px-2 text-right">GB FY26</th>
                      <th className="py-2.5 px-2 text-right">YoY</th>
                      <th className="py-2.5 px-2 text-right">KAMs</th>
                      <th className="py-2.5 px-2 text-right">Agencias</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${darkMode ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
                    {directorRows.map((d) => (
                      <tr key={d.director} className={darkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                        <td className="py-2.5 px-2 font-semibold">{d.director}</td>
                        <td className="py-2.5 px-2 text-right font-bold">{formatUSD(d.gb27)}</td>
                        <td className="py-2.5 px-2 text-right">{formatUSD(d.gb26)}</td>
                        <td className="py-2.5 px-2 text-right"><YoYBadge value={d.yoy} darkMode={darkMode} size="xs" /></td>
                        <td className="py-2.5 px-2 text-right">{d.kams}</td>
                        <td className="py-2.5 px-2 text-right">{(d.agencies || 0).toLocaleString('es-AR')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Gráficos Mensuales KAM (mock: 2 gráficos; live: solo "Agencias Activas por Ejecutivo + Cantidad de KAMs", meses cerrados, si el server manda kamMensual) */}
      {kamMonthly && kamMonthly.length > 0 && (
      <div className={`grid grid-cols-1 ${live ? '' : 'xl:grid-cols-2'} gap-6`}>
        <div className={cardCls}>
          <h3 className="text-base font-semibold">Agencias Activas por Ejecutivo + Cantidad de KAMs</h3>
          <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {live
              ? 'Barras (Izq.) = Agencias activas / KAM · Línea (Der.) = Ejecutivos con cartera activa · solo meses cerrados · punteadas = mismo mes FY26'
              : 'Barras (Izq.) = Agencias activas / KAM · Línea (Der.) = Ejecutivos con cartera activa'}
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={kamMonthly}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#f59e0b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v, k) => [
                    v === null || v === undefined ? 's/d' : v,
                    k === 'kamsCount' ? 'Ejecutivos KAM' : k === 'kamsCountLY' ? 'Ejecutivos KAM (FY26)' : k === 'agPerKamLY' ? 'Agencias / KAM (FY26)' : 'Agencias / KAM',
                  ]}
                  {...tipProps(darkMode)}
                />
                {!live && rrStartLabel() && <ReferenceLine yAxisId="left" x={rrStartLabel()} stroke="#6366f1" strokeDasharray="4 4" />}
                <Bar yAxisId="left" dataKey="agPerKam" radius={[4, 4, 0, 0]} maxBarSize={30}>
                  {kamMonthly.map((e, i) => (
                    <Cell key={i} fill={e.isRR ? (darkMode ? '#475569' : '#cbd5e1') : '#6366f1'} />
                  ))}
                </Bar>
                <Line yAxisId="right" type="monotone" dataKey="kamsCount" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
                {live && <Line yAxisId="left" type="monotone" dataKey="agPerKamLY" stroke={darkMode ? '#94a3b8' : '#64748b'} strokeWidth={1.5} strokeDasharray="5 3" dot={false} connectNulls />}
                {live && <Line yAxisId="right" type="monotone" dataKey="kamsCountLY" stroke="#f59e0b" strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="5 3" dot={false} connectNulls />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {!live && (
        <div className={cardCls}>
          <h3 className="text-base font-semibold">GB Mensual Promedio por Ejecutivo KAM</h3>
          <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Productividad comercial mensual en USD (excluye agencias SIN KAM) · Línea = FY26
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={kamMonthly}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatUSD(v)} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v, k) => [formatUSD(v), k === 'gbPerKam' ? 'GB/KAM FY27' : 'GB/KAM FY26 (LY)']}
                  {...tipProps(darkMode)}
                />
                {rrStartLabel() && <ReferenceLine x={rrStartLabel()} stroke="#10b981" strokeDasharray="4 4" />}
                <Bar dataKey="gbPerKam" radius={[4, 4, 0, 0]} maxBarSize={30}>
                  {kamMonthly.map((e, i) => (
                    <Cell key={i} fill={e.isRR ? (darkMode ? '#475569' : '#cbd5e1') : '#10b981'} />
                  ))}
                </Bar>
                <Line type="monotone" dataKey="gbPerKamLY" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
        )}
      </div>
      )}

      {/* Tabla Cartera por Ejecutivo YTD */}
      <div className={cardCls}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold">Cartera por Ejecutivo Comercial · YTD ({selectedCountry})</h3>
            <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Incluye agencia principal gestionada, productividad GB/agencia y bolsa SIN KAM{data.live ? ' · cada agencia × mes va al KAM de ese mes · FVM y OC estimado (OC contable × share de FVM)' : ''}
            </p>
          </div>
          <input
            type="text"
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
            placeholder='Filtrar ejecutivo o "SIN KAM"...'
            className={`px-3 py-1.5 rounded-xl border text-xs outline-none w-full sm:w-64 ${
              darkMode ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead>
              <tr className={`border-b text-[11px] uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                <th className="py-2.5 px-2 text-left">Ejecutivo (Agencia Principal)</th>
                <th className="py-2.5 px-2 text-right">Agencias</th>
                <th className="py-2.5 px-2 text-right min-w-[160px]">GB YTD</th>
                <th className="py-2.5 px-2 text-right">Share</th>
                <th className="py-2.5 px-2 text-right">GB / Agencia</th>
                <th className="py-2.5 px-2 text-right">YoY</th>
                {conFvmKam && <th className="py-2.5 px-2 text-right" title={FVM_TIP}>FVM YTD</th>}
                {conFvmKam && <th className="py-2.5 px-2 text-right cursor-help" title={OC_EST_TIP}>OC est. ⓘ</th>}
              </tr>
            </thead>
            <tbody className={`divide-y ${darkMode ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
              {filteredKams.map((r) => (
                <tr
                  key={r.kam}
                  className={
                    r.isNoKam
                      ? darkMode
                        ? 'bg-amber-500/10 font-semibold'
                        : 'bg-amber-50 font-semibold'
                      : darkMode
                      ? 'hover:bg-slate-800/40'
                      : 'hover:bg-slate-50'
                  }
                >
                  <td className="py-2.5 px-2">
                    <div className={`font-bold ${r.isNoKam ? 'text-amber-400' : ''}`}>
                      {r.kam} {!r.isNoKam && <span className="text-[10px] font-normal text-slate-400">({r.country})</span>}
                    </div>
                    <div className="text-[10.5px] text-slate-400 truncate max-w-[260px]">
                      Principal: {r.mainAgency}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right">{r.agencies.toLocaleString('es-AR')}</td>
                  <td className="py-2.5 px-2 text-right">
                    <div className="font-bold">{formatUSD(r.gb27)}</div>
                    <div className="w-full h-1.5 rounded-full bg-slate-800/40 overflow-hidden mt-1">
                      <div
                        className={`h-full rounded-full ${r.isNoKam ? 'bg-amber-500' : 'bg-indigo-500'}`}
                        style={{ width: `${Math.max(4, (r.gb27 / maxKamGB) * 100)}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right">{formatPct(r.share, 1)}</td>
                  <td className="py-2.5 px-2 text-right">{formatUSD(r.gbPerAgency)}</td>
                  <td className="py-2.5 px-2 text-right">
                    <YoYBadge value={r.yoy} darkMode={darkMode} size="xs" />
                  </td>
                  {conFvmKam && <td className="py-2.5 px-2 text-right" title={r.fvm26 !== null ? 'FVM LY: ' + fmtUsdN(r.fvm26) + ' · YoY ' + formatYoY(calcYoY(r.fvm27 || 0, r.fvm26)) : undefined}>{fmtUsdN(r.fvm27)}</td>}
                  {conFvmKam && <td className="py-2.5 px-2 text-right text-slate-400" title={OC_EST_TIP}>{fmtUsdN(r.ocEst27)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
});

// ============================================================================
// 9-G. PESTAÑA 6: COMISIONES A AGENCIAS
// ============================================================================

const Tab6CommissionsView = withLiveEmpty(({ data, selectedCountry, tableSearch, setTableSearch, darkMode }) => {
  const { kpis, commissionsMonthly, scatterAgencies, top60Agencies } = data;
  const live = !!data.live;
  const num = (v, d = 2) => (v === null || v === undefined || Number.isNaN(v) ? '–' : Number(v).toFixed(d));
  const cardCls = `rounded-2xl border p-5 transition-colors ${
    darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'
  }`;

  const filteredRows = useMemo(() => {
    if (!tableSearch.trim()) return top60Agencies;
    const q = stripAccents(tableSearch.trim());
    return top60Agencies.filter(
      (a) => stripAccents(a.name).includes(q) || stripAccents(a.kam).includes(q) || stripAccents(a.country).includes(q)
    );
  }, [top60Agencies, tableSearch]);

  const maxComm = top60Agencies[0]?.commUSD || 1;
  const avgPct = Number((kpis.commRateYTD * 100).toFixed(2));

  return (
    <div className="space-y-6">
      {/* 4 KPIs Comisiones YTD */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className={cardCls}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-400">Comisión YTD FY27</span>
            <YoYBadge value={kpis.commYoY} darkMode={darkMode} />
          </div>
          <div className="text-2xl font-bold mt-2 tabular-nums">{formatUSD(kpis.commTotal27)}</div>
          <div className="text-xs text-slate-400 mt-2 pt-2 border-t border-slate-800/50">
            Pagado a agencias · LY: {formatUSD(kpis.commTotal26)}
          </div>
        </div>

        <div className={cardCls}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-400">% Comisión sobre GB</span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400">
              {(() => {
                const bps = Math.round((kpis.commRateYTD - kpis.commRateLY) * 10000);
                return Number.isFinite(bps) ? `${bps >= 0 ? '+' : ''}${bps} bps` : '–';
              })()}
            </span>
          </div>
          <div className="text-2xl font-bold mt-2 tabular-nums">
            {num(kpis.commRateYTD * 100)}%
          </div>
          <div className="text-xs text-slate-400 mt-2 pt-2 border-t border-slate-800/50">
            Formato 2 decimales · LY: {num(kpis.commRateLY * 100)}%
          </div>
        </div>

        <div className={cardCls}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-400">Agencias Comisionadas</span>
            <YoYBadge value={kpis.commissionedYoY} darkMode={darkMode} />
          </div>
          <div className="text-2xl font-bold mt-2 tabular-nums">
            {kpis.commissionedAgencies === null || kpis.commissionedAgencies === undefined
              ? (top60Agencies || []).length ? `Top ${(top60Agencies || []).length}` : '–'
              : kpis.commissionedAgencies.toLocaleString('es-AR')}
          </div>
          <div className="text-xs text-slate-400 mt-2 pt-2 border-t border-slate-800/50">
            {kpis.commissionedAgencies === null || kpis.commissionedAgencies === undefined
              ? 'Agencias comisionadas en el ranking · conteo total no disponible en la fuente'
              : 'Agencias con comisión > $0 en el YTD'}
          </div>
        </div>

        <div className={cardCls}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-400">Concentración Top 10</span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400">
              Top 10 Ags
            </span>
          </div>
          <div className="text-2xl font-bold mt-2 tabular-nums">{formatPct(kpis.top10CommShare, 1)}</div>
          <div className="text-xs text-slate-400 mt-2 pt-2 border-t border-slate-800/50">
            % de la comisión total cobrada por el Top 10
          </div>
        </div>
      </section>

      {/* Fila Gráficos: Comisión Mensual Doble Eje + Scatter GB vs % Comisión */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className={cardCls}>
          <h3 className="text-base font-semibold">Comisión Mensual (USD) y % sobre GB</h3>
          <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Barras (Izq.) = Monto USD comisión · Línea (Der.) = % Comisión / GB (2 decimales)
          </p>
          <div className="h-68">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={commissionsMonthly}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#475569' }} tickLine={false} />
                <YAxis yAxisId="left" tickFormatter={(v) => formatUSD(v)} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="right" orientation="right" domain={live ? ['auto', 'auto'] : [6.5, 10]} tickFormatter={(v) => `${Number(v).toFixed(1)}%`} tick={{ fontSize: 11, fill: '#f59e0b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v, k) => [
                    k === 'commPct' ? `${Number(v).toFixed(2)}%` : formatUSD(v),
                    k === 'commPct' ? '% Comisión / GB' : 'Comisión USD',
                  ]}
                  {...tipProps(darkMode)}
                />
                {rrStartLabel() && <ReferenceLine yAxisId="left" x={rrStartLabel()} stroke="#8b5cf6" strokeDasharray="4 4" />}
                <Bar yAxisId="left" dataKey="commUSD" radius={[4, 4, 0, 0]} maxBarSize={30}>
                  {commissionsMonthly.map((e, i) => (
                    <Cell key={i} fill={e.isRR ? (darkMode ? '#475569' : '#cbd5e1') : '#8b5cf6'} />
                  ))}
                </Bar>
                <Line yAxisId="right" type="monotone" dataKey="commPct" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={cardCls}>
          <h3 className="text-base font-semibold">GB vs % de Comisión por Agencia (Top 60)</h3>
          <p className={`text-xs mt-0.5 mb-4 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Eje X = GB YTD ($M) · Eje Y = % Comisión · Tamaño de burbuja = Monto USD comisión
          </p>
          <div className="h-68">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={darkMode ? '#1e293b' : '#f1f5f9'} />
                <XAxis type="number" dataKey="gbM" name="GB YTD" tickFormatter={(v) => `$${v}M`} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} />
                <YAxis type="number" dataKey="commPct" name="% Comisión" domain={live ? ['auto', 'auto'] : [6.8, 10.6]} tickFormatter={(v) => `${Number(v).toFixed(1)}%`} tick={{ fontSize: 11, fill: darkMode ? '#94a3b8' : '#64748b' }} />
                <ZAxis type="number" dataKey="commUSD" range={[35, 340]} />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload;
                    return (
                      <div
                        className={`p-2.5 rounded-xl border text-xs tabular-nums shadow-lg ${
                          darkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
                        }`}
                      >
                        <div className="font-bold">{p.name}</div>
                        <div className="text-[11px] text-slate-400 mb-1">KAM: {p.kam}</div>
                        <div>GB YTD: <strong>${p.gbM}M</strong></div>
                        <div>% Comisión: <strong>{p.commPct.toFixed(2)}%</strong></div>
                        <div>Comisión Pagada: <strong>{formatUSD(p.commUSD)}</strong></div>
                      </div>
                    );
                  }}
                />
                <ReferenceLine
                  y={avgPct}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{ value: `Prom ${avgPct}%`, position: 'insideTopRight', fill: '#f59e0b', fontSize: 10 }}
                />
                <Scatter data={scatterAgencies} fill="#6366f1" fillOpacity={0.72} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tabla Comisiones por Agencia YTD */}
      <div className={cardCls}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold">Comisiones por Agencia YTD · Top 60 ({selectedCountry})</h3>
            <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Detalle de monto comisionado en USD y tasa efectiva sobre GB con 2 decimales
            </p>
          </div>
          <input
            type="text"
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
            placeholder="Filtrar agencia en comisiones..."
            className={`px-3 py-1.5 rounded-xl border text-xs outline-none w-full sm:w-64 ${
              darkMode ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}
          />
        </div>

        <div className="overflow-x-auto max-h-[460px]">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead className={`sticky top-0 z-10 ${darkMode ? 'bg-slate-900' : 'bg-white'}`}>
              <tr className={`border-b text-[11px] uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                <th className="py-2.5 px-2 text-left">Agencia</th>
                <th className="py-2.5 px-2 text-right">GB YTD</th>
                <th className="py-2.5 px-2 text-right min-w-[165px]">Comisión Pagada</th>
                <th className="py-2.5 px-2 text-right">% GB</th>
                <th className="py-2.5 px-2 text-right">YoY</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${darkMode ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
              {filteredRows.map((ag) => (
                <tr key={ag.code} className={darkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                  <td className="py-2.5 px-2">
                    <div className="font-semibold">{ag.name}</div>
                    <div className="text-[10.5px] text-slate-400">
                      {ag.code} · {ag.country} · KAM: {ag.kam}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-medium">{formatUSD(ag.gb27)}</td>
                  <td className="py-2.5 px-2 text-right">
                    <div className="font-bold">{formatUSD(ag.commUSD)}</div>
                    <div className="w-full h-1.5 rounded-full bg-slate-800/40 overflow-hidden mt-1">
                      <div
                        className="h-full bg-violet-500 rounded-full"
                        style={{ width: `${Math.max(4, (ag.commUSD / maxComm) * 100)}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-semibold text-amber-400">
                    {ag.commPct === null || ag.commPct === undefined ? '–' : `${ag.commPct.toFixed(2)}%`}
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <YoYBadge value={ag.yoy} darkMode={darkMode} size="xs" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
});

// ============================================================================
// 10. COMPONENTE RAÍZ DE LA APLICACIÓN (COPILOTO COMO HOME + 6 PESTAÑAS BI)
// ============================================================================

// ============================================================================
// INTRO DE CARGA (2 s): un avión viene de frente por la pista, despega por encima
// de la pantalla y aparece "B2B HTML · The best business". Click o tecla la saltea;
// con prefers-reduced-motion no se muestra.
// ============================================================================
// Foto del avión para la intro: public/intro/avion.png (fondo negro liso).
// El fondo se recorta en el navegador con un flood-fill desde los bordes (solo el negro conectado al borde
// se vuelve transparente: las partes oscuras dentro del avión, como tomas de aire, se conservan).
// Si el archivo no existe, la intro usa el avión vectorial.
const HW_BASE = (typeof window !== 'undefined' && window.__HW_BASE__) || '';   // lo inyecta el server de Ownia: <BASE_PATH>/html-world
const PLANE_PHOTO_SRC = HW_BASE + '/intro/avion.png';
let planePhotoCache;
const keyOutBlackBackground = (img) => {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  const lum = (i) => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const BG = 42; // umbral de "negro de fondo"
  const isBg = new Uint8Array(w * h);
  const stack = [];
  const push = (x, y) => {
    const i = y * w + x;
    if (!isBg[i] && lum(i) < BG) {
      isBg[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x += 1) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    push(0, y);
    push(w - 1, y);
  }
  while (stack.length) {
    const i = stack.pop();
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  for (let i = 0; i < w * h; i += 1) {
    if (isBg[i]) {
      d[i * 4 + 3] = 0;
    } else {
      // borde suave: píxeles oscuros pegados al fondo quedan semitransparentes
      const x = i % w;
      const nearBg =
        (x > 0 && isBg[i - 1]) || (x < w - 1 && isBg[i + 1]) || (i >= w && isBg[i - w]) || (i < w * (h - 1) && isBg[i + w]);
      if (nearBg) d[i * 4 + 3] = Math.min(255, Math.round((lum(i) / 110) * 255));
    }
  }
  ctx.putImageData(im, 0, 0);
  return canvas.toDataURL('image/png');
};
const usePlanePhoto = () => {
  const [url, setUrl] = useState(planePhotoCache || null);
  useEffect(() => {
    if (planePhotoCache !== undefined) return undefined;
    let alive = true;
    const img = new Image();
    img.onload = () => {
      try {
        planePhotoCache = keyOutBlackBackground(img);
      } catch {
        planePhotoCache = null;
      }
      if (alive) setUrl(planePhotoCache);
    };
    img.onerror = () => {
      planePhotoCache = null;
    };
    img.src = PLANE_PHOTO_SRC;
    return () => {
      alive = false;
    };
  }, []);
  return url;
};

const INTRO_MS = 2000;
const IntroSplash = ({ onDone }) => {
  const planePhoto = usePlanePhoto();
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      onDone();
      return undefined;
    }
    // Modo revisión: ?introAt=1.2 congela la intro en ese segundo (no se cierra sola)
    const freezeAt = Number(new URLSearchParams(window.location.search).get('introAt'));
    if (Number.isFinite(freezeAt) && freezeAt > 0) {
      requestAnimationFrame(() =>
        document.getAnimations().forEach((an) => {
          an.pause();
          an.currentTime = freezeAt * 1000;
        })
      );
      return undefined;
    }
    const done = setTimeout(onDone, INTRO_MS);
    const skip = () => onDone();
    window.addEventListener('keydown', skip, { once: true });
    return () => {
      clearTimeout(done);
      window.removeEventListener('keydown', skip);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className="intro-overlay fixed inset-0 z-[100] overflow-hidden bg-[#050816] cursor-pointer select-none"
      onClick={onDone}
      role="presentation"
      aria-hidden="true"
    >
      {/* Cielo: horizonte con brillo índigo y estrellas */}
      <div className="intro-sky absolute inset-0">
        <div className="absolute left-1/2 top-[48%] -translate-x-1/2 w-[140vw] h-[60vh] rounded-[50%] bg-[radial-gradient(ellipse_at_center,rgba(99,102,241,0.45)_0%,rgba(76,29,149,0.18)_40%,transparent_70%)]" />
        {Array.from({ length: 40 }, (_, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-white"
            style={{
              left: `${(i * 37) % 100}%`,
              top: `${(i * 53) % 45}%`,
              width: i % 5 === 0 ? 2 : 1,
              height: i % 5 === 0 ? 2 : 1,
              opacity: 0.25 + ((i * 7) % 10) / 20,
            }}
          />
        ))}
      </div>

      {/* Pista en perspectiva: trapecio fijo y marcas centrales que vienen hacia vos */}
      <div className="intro-runway absolute inset-x-0 bottom-0 h-[50vh]">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
          <defs>
            <linearGradient id="runwayFade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f172a" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#1e293b" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <polygon points="48.5,0 51.5,0 92,100 8,100" fill="url(#runwayFade)" />
          <line x1="48.5" y1="0" x2="8" y2="100" stroke="#94a3b8" strokeOpacity="0.7" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
          <line x1="51.5" y1="0" x2="92" y2="100" stroke="#94a3b8" strokeOpacity="0.7" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
        </svg>
        {Array.from({ length: 5 }, (_, i) => (
          <span
            key={i}
            className="intro-dash absolute left-1/2 w-[6px] h-[34px] rounded-sm bg-white/90"
            style={{ animationDelay: `${i * 0.14}s`, transformOrigin: '50% 0%' }}
          />
        ))}
      </div>

      {/* Sombra proyectada en la pista: acompaña la aproximación y se despega al despegar */}
      <div className="intro-plane-shadow absolute left-1/2 top-1/2 w-[190px] h-[190px] will-change-transform">
        <svg viewBox="0 0 200 200" className="w-full h-full overflow-visible">
          <defs>
            <filter id="rpShadowBlur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.5" /></filter>
          </defs>
          <g fill="#000" opacity="0.55" filter="url(#rpShadowBlur)">
            <path d="M100 3 C107.5 3 110 14 110 30 L110 140 C110 160 106 180 100 196 C94 180 90 160 90 140 L90 30 C90 14 92.5 3 100 3 Z" />
            <path d="M110 68 L186 114 L190 125 L138 113 L110 109 Z M90 68 L14 114 L10 125 L62 113 L90 109 Z" />
            <path d="M106 160 L141 180 L141 184 L106 177 Z M94 160 L59 180 L59 184 L94 177 Z" />
          </g>
        </svg>
      </div>

      {/* Avión de línea tipo A320 (vista superior, nariz hacia arriba) */}
      <div className="intro-plane absolute left-1/2 top-1/2 w-[190px] h-[190px] will-change-transform">
        {planePhoto ? (
          <img src={planePhoto} alt="" draggable="false" className="w-full h-full object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.5)]" />
        ) : (
        <svg viewBox="0 0 200 200" className="w-full h-full overflow-visible drop-shadow-[0_2px_2px_rgba(0,0,0,0.45)]">
          <defs>
            {/* chapa: textura de ruido muy sutil sobre el metal */}
            <filter id="rpTex" x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" />
              <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.48  0 0 0 0 0.55  0 0 0 0.09 0" result="nc" />
              <feComposite in="nc" in2="SourceAlpha" operator="in" result="nm" />
              <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="nm" /></feMerge>
            </filter>
            {/* fuselaje: cilindro iluminado desde arriba-izquierda */}
            <linearGradient id="rpBody" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#8a93a6" />
              <stop offset="14%" stopColor="#d9dee7" />
              <stop offset="36%" stopColor="#fbfcfd" />
              <stop offset="50%" stopColor="#ffffff" />
              <stop offset="70%" stopColor="#e4e8ee" />
              <stop offset="90%" stopColor="#a9b1c0" />
              <stop offset="100%" stopColor="#6b7385" />
            </linearGradient>
            <linearGradient id="rpBodyLen" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
              <stop offset="40%" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="85%" stopColor="#1e293b" stopOpacity="0" />
              <stop offset="100%" stopColor="#1e293b" stopOpacity="0.25" />
            </linearGradient>
            {/* alas: aluminio gris con borde de ataque más claro */}
            <linearGradient id="rpWingR" x1="0" y1="0" x2="0.25" y2="1">
              <stop offset="0%" stopColor="#e9ecf1" />
              <stop offset="30%" stopColor="#c9ced8" />
              <stop offset="80%" stopColor="#b3b9c5" />
              <stop offset="100%" stopColor="#9aa1af" />
            </linearGradient>
            <linearGradient id="rpWingL" x1="1" y1="0" x2="0.75" y2="1">
              <stop offset="0%" stopColor="#dfe3ea" />
              <stop offset="30%" stopColor="#c2c8d3" />
              <stop offset="80%" stopColor="#adb3c0" />
              <stop offset="100%" stopColor="#939aa8" />
            </linearGradient>
            <linearGradient id="rpNacelle" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#7d8597" />
              <stop offset="30%" stopColor="#eef1f5" />
              <stop offset="55%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#6e7688" />
            </linearGradient>
            <radialGradient id="rpIntake" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0%" stopColor="#4b5563" />
              <stop offset="55%" stopColor="#1f2430" />
              <stop offset="100%" stopColor="#0b0e14" />
            </radialGradient>
            <linearGradient id="rpFin" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4f46e5" />
              <stop offset="100%" stopColor="#312e81" />
            </linearGradient>
            <radialGradient id="rpAO" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0%" stopColor="#0f172a" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="rpHeat" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fde68a" stopOpacity="0.55" />
              <stop offset="35%" stopColor="#fb923c" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#fb923c" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="rpLand"><stop offset="0%" stopColor="#fff" /><stop offset="20%" stopColor="#fff" stopOpacity="0.9" /><stop offset="100%" stopColor="#e0f2fe" stopOpacity="0" /></radialGradient>
            <radialGradient id="rpRed"><stop offset="0%" stopColor="#fff1f2" /><stop offset="30%" stopColor="#ef4444" /><stop offset="100%" stopColor="#ef4444" stopOpacity="0" /></radialGradient>
            <radialGradient id="rpGreen"><stop offset="0%" stopColor="#f0fdf4" /><stop offset="30%" stopColor="#22c55e" /><stop offset="100%" stopColor="#22c55e" stopOpacity="0" /></radialGradient>
            <radialGradient id="rpWhite"><stop offset="0%" stopColor="#fff" /><stop offset="40%" stopColor="#fff" stopOpacity="0.8" /><stop offset="100%" stopColor="#fff" stopOpacity="0" /></radialGradient>
            <filter id="rpGlow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="1.6" /></filter>
            <filter id="rpHeatBlur" x="-50%" y="-20%" width="200%" height="140%"><feGaussianBlur stdDeviation="1.4" /></filter>
          </defs>

          {/* calor de los escapes */}
          <g className="intro-engine" filter="url(#rpHeatBlur)">
            <path d="M136.5 100 L143.5 100 L146 132 L134 132 Z" fill="url(#rpHeat)" />
            <path d="M56.5 100 L63.5 100 L66 132 L54 132 Z" fill="url(#rpHeat)" />
          </g>

          {/* turbinas (van debajo del ala: el ala las tapa en parte) */}
          <g filter="url(#rpTex)">
            <rect x="133.5" y="70" width="13" height="31" rx="6.2" fill="url(#rpNacelle)" />
            <rect x="53.5" y="70" width="13" height="31" rx="6.2" fill="url(#rpNacelle)" />
          </g>
          {/* franja de livery en la góndola */}
          <rect x="133.5" y="76" width="13" height="3" fill="#4f46e5" opacity="0.85" />
          <rect x="53.5" y="76" width="13" height="3" fill="#4f46e5" opacity="0.85" />
          {/* toma de aire con labio cromado */}
          <ellipse cx="140" cy="71.6" rx="6" ry="2.3" fill="url(#rpIntake)" stroke="#e5e7eb" strokeWidth="0.7" />
          <ellipse cx="60" cy="71.6" rx="6" ry="2.3" fill="url(#rpIntake)" stroke="#e5e7eb" strokeWidth="0.7" />
          <ellipse cx="140" cy="71.6" rx="1.3" ry="0.6" fill="#9ca3af" />
          <ellipse cx="60" cy="71.6" rx="1.3" ry="0.6" fill="#9ca3af" />
          {/* cono de escape */}
          <ellipse cx="140" cy="100.4" rx="3" ry="1.6" fill="#3f4555" />
          <ellipse cx="60" cy="100.4" rx="3" ry="1.6" fill="#3f4555" />

          {/* estabilizadores horizontales */}
          <g filter="url(#rpTex)">
            <path d="M106 160 L138 177 Q141 178.5 141 180.5 L141 184 L131.5 184 L106 177 Z" fill="url(#rpWingR)" />
            <path d="M94 160 L62 177 Q59 178.5 59 180.5 L59 184 L68.5 184 L94 177 Z" fill="url(#rpWingL)" />
          </g>
          <path d="M108 163 L139 179.5 M92 163 L61 179.5" stroke="#8b93a3" strokeWidth="0.35" opacity="0.8" />
          <path d="M110 177.6 L131 183.2 M90 177.6 L69 183.2" stroke="#6b7280" strokeWidth="0.35" opacity="0.7" />

          {/* alas en flecha (25°) con quiebre de borde de fuga */}
          <g filter="url(#rpTex)">
            <path d="M110 68 L186 114 Q190 116.2 190 119 L190 125 L176 125 L138 113 L110 109 Z" fill="url(#rpWingR)" />
            <path d="M90 68 L14 114 Q10 116.2 10 119 L10 125 L24 125 L62 113 L90 109 Z" fill="url(#rpWingL)" />
          </g>
          {/* slats (borde de ataque) */}
          <path d="M112 71.8 L185.5 116.4 M88 71.8 L14.5 116.4" stroke="#8f97a6" strokeWidth="0.45" />
          <path d="M126 80.3 L127.3 79 M146 92.4 L147.3 91.1 M166 104.5 L167.3 103.2 M74 80.3 L72.7 79 M54 92.4 L52.7 91.1 M34 104.5 L32.7 103.2" stroke="#8f97a6" strokeWidth="0.45" />
          {/* flaps, alerones y spoilers */}
          <path d="M111 105.2 L137 109.3 L174 121.2 M89 105.2 L63 109.3 L26 121.2" stroke="#7b8394" strokeWidth="0.45" fill="none" />
          <path d="M114 100 L120 101 L120 104.5 L114 103.5 Z M122 101.4 L128 102.4 L128 105.8 L122 104.8 Z M130 102.8 L136 103.8 L136 107.2 L130 106.2 Z" fill="none" stroke="#8f97a6" strokeWidth="0.35" />
          <path d="M86 100 L80 101 L80 104.5 L86 103.5 Z M78 101.4 L72 102.4 L72 105.8 L78 104.8 Z M70 102.8 L64 103.8 L64 107.2 L70 106.2 Z" fill="none" stroke="#8f97a6" strokeWidth="0.35" />
          {/* carenados de rieles de flap */}
          {[124, 150, 166].map((x) => (
            <ellipse key={`fr${x}`} cx={x} cy={x < 138 ? 110.5 + (x - 110) * 0.14 : 113 + (x - 138) * 0.315} rx="1.1" ry="3.6" fill="#a3aab8" stroke="#7b8394" strokeWidth="0.3" />
          ))}
          {[76, 50, 34].map((x) => (
            <ellipse key={`fl${x}`} cx={x} cy={x > 62 ? 110.5 + (90 - x) * 0.14 : 113 + (62 - x) * 0.315} rx="1.1" ry="3.6" fill="#a3aab8" stroke="#7b8394" strokeWidth="0.3" />
          ))}
          {/* sharklets */}
          <path d="M186.5 114.5 L192.6 104.8 Q193.6 103.6 194.2 105 L191.2 125 L190 125 L190 119 Z" fill="#9aa1af" />
          <path d="M13.5 114.5 L7.4 104.8 Q6.4 103.6 5.8 105 L8.8 125 L10 125 L10 119 Z" fill="#8b92a0" />
          {/* oclusión ambiental en las raíces alares */}
          <ellipse cx="111" cy="88" rx="7" ry="22" fill="url(#rpAO)" />
          <ellipse cx="89" cy="88" rx="7" ry="22" fill="url(#rpAO)" />

          {/* fuselaje */}
          <g filter="url(#rpTex)">
            <path d="M100 3 C107.5 3 110 14 110 30 L110 140 C110 160 106 180 100 196 C94 180 90 160 90 140 L90 30 C90 14 92.5 3 100 3 Z" fill="url(#rpBody)" />
          </g>
          <path d="M100 3 C107.5 3 110 14 110 30 L110 140 C110 160 106 180 100 196 C94 180 90 160 90 140 L90 30 C90 14 92.5 3 100 3 Z" fill="url(#rpBodyLen)" />
          {/* carenado ala-fuselaje (belly fairing que asoma) */}
          <path d="M90.6 66 Q89.4 88 90.6 112 M109.4 66 Q110.6 88 109.4 112" stroke="#9aa3b5" strokeWidth="0.5" fill="none" />
          {/* brillo especular sobre el lomo */}
          <rect x="96.2" y="14" width="2.2" height="150" rx="1.1" fill="#ffffff" opacity="0.55" />
          {/* líneas de paneles (cuadernas) */}
          {[22, 40, 58, 116, 134, 150].map((y) => (
            <path key={`pl${y}`} d={`M90.6 ${y} Q100 ${y + 1.6} 109.4 ${y}`} stroke="#9aa3b5" strokeWidth="0.3" fill="none" opacity="0.7" />
          ))}
          {/* parabrisas */}
          <path d="M94.3 15.8 Q100 11.4 105.7 15.8 L105.2 17.6 Q100 14.6 94.8 17.6 Z" fill="#111827" />
          <path d="M96.4 15.2 L96.9 16.4 M99.2 14.2 L99.3 15.5 M100.8 14.2 L100.7 15.5 M103.6 15.2 L103.1 16.4" stroke="#cbd5e1" strokeWidth="0.35" />
          <path d="M95.6 15.2 Q100 12.4 104.4 15.2" stroke="#93c5fd" strokeWidth="0.35" fill="none" opacity="0.7" />
          {/* ventanillas */}
          {Array.from({ length: 24 }, (_, i) => (
            <g key={`w${i}`} fill="#2b3442">
              <rect x="90.9" y={27 + i * 5.1 + (i > 11 ? 3 : 0)} width="1" height="1.9" rx="0.45" />
              <rect x="108.1" y={27 + i * 5.1 + (i > 11 ? 3 : 0)} width="1" height="1.9" rx="0.45" />
            </g>
          ))}
          {/* puertas y salidas sobre ala */}
          <path d="M90.8 21.5 h1.6 v4.2 h-1.6 Z M107.6 21.5 h1.6 v4.2 h-1.6 Z M90.8 147 h1.6 v4.2 h-1.6 Z M107.6 147 h1.6 v4.2 h-1.6 Z M90.8 86.5 h1.5 v3.4 h-1.5 Z M107.7 86.5 h1.5 v3.4 h-1.5 Z" fill="none" stroke="#7b8394" strokeWidth="0.35" />
          {/* antenas sobre el lomo */}
          <path d="M100 48 l0 2.4 M100 124 l0 2.2" stroke="#4b5563" strokeWidth="0.9" strokeLinecap="round" />

          {/* deriva con livery (vista superior) */}
          <path d="M98.5 146 L101.5 146 L101.3 192 Q100 197 98.7 192 Z" fill="url(#rpFin)" />
          <path d="M99.4 148 L99.4 190" stroke="#a5b4fc" strokeWidth="0.35" opacity="0.6" />

          {/* luces: aterrizaje en raíces alares, navegación (rojo izq. / verde der.), strobes y beacon */}
          <g filter="url(#rpGlow)">
            <circle className="intro-landing" cx="113.5" cy="71" r="4.2" fill="url(#rpLand)" />
            <circle className="intro-landing" cx="86.5" cy="71" r="4.2" fill="url(#rpLand)" />
          </g>
          <circle cx="113.5" cy="71" r="0.9" fill="#ffffff" />
          <circle cx="86.5" cy="71" r="0.9" fill="#ffffff" />
          <circle cx="9.8" cy="121" r="2.6" fill="url(#rpRed)" />
          <circle cx="190.2" cy="121" r="2.6" fill="url(#rpGreen)" />
          <circle className="intro-strobe" cx="9.8" cy="121" r="5" fill="url(#rpWhite)" />
          <circle className="intro-strobe" cx="190.2" cy="121" r="5" fill="url(#rpWhite)" />
          <circle className="intro-strobe" cx="100" cy="196" r="4" fill="url(#rpWhite)" />
          <circle className="intro-beacon" cx="100" cy="94" r="2.6" fill="url(#rpRed)" />
        </svg>
        )}
      </div>

      {/* Flash al pasar por encima */}
      <div className="intro-flash absolute inset-0 bg-white pointer-events-none" />

      {/* Marca */}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
        <h1 className="intro-title text-6xl sm:text-8xl font-black text-transparent bg-clip-text bg-gradient-to-br from-white via-indigo-200 to-violet-400 drop-shadow-[0_6px_30px_rgba(99,102,241,0.55)]">
          B2B HTML
        </h1>
        <p className="intro-sub mt-3 text-xs sm:text-sm font-semibold uppercase text-indigo-200">
          The best business
        </p>
      </div>
    </div>
  );
};

// ============================================================================
// 9. PESTAÑA 7 · ONE PAGER POR PAÍS
// Resume en una sola pantalla las pestañas 1-6 para el país seleccionado.
// Fuentes: `dataset` (Tab 1, base Gestión date) y `tabsData` (Tabs 2-6): son las MISMAS
// estructuras que alimentan cada pestaña, por lo que los números coinciden exactamente.
// ============================================================================

const OP_COUNTRY_CODE = {
  Total: 'TOT',
  Brasil: 'BR',
  México: 'MX',
  Colombia: 'CO',
  Argentina: 'AR',
  Chile: 'CL',
  Perú: 'PE',
  Otros: 'OT',
};
const OP_RR_FROM = MONTHS.find((m) => m.isRR)?.label || 'Dic';
const OP_RR_TO = MONTHS[MONTHS.length - 1].label;

const OpSection = ({ n, title, subtitle, darkMode, className = '', children }) => (
  <section
    className={`rounded-2xl border p-4 ${
      darkMode ? 'bg-slate-900/90 border-slate-800 shadow-lg shadow-black/20' : 'bg-white border-slate-200/90 shadow-sm'
    } ${className}`}
    style={{ breakInside: 'avoid' }}
  >
    <div className="flex items-center justify-between gap-2 mb-3">
      <h3 className="text-sm font-bold flex items-center gap-2">
        <span className="w-5 h-5 rounded-md bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center">
          {n}
        </span>
        {title}
      </h3>
      {subtitle && <span className="text-[10.5px] text-slate-400 text-right">{subtitle}</span>}
    </div>
    {children}
  </section>
);

// Estilo único de tooltips Recharts, dark-aware: fondo slate-900, texto claro (también el color de cada ítem, que por
// defecto toma el de la serie y puede quedar oscuro sobre oscuro), borde sutil y cursor translúcido.
const tipProps = (darkMode) => ({
  contentStyle: {
    backgroundColor: darkMode ? '#0f172a' : '#ffffff',
    borderColor: darkMode ? '#334155' : '#cbd5e1',
    color: darkMode ? '#e2e8f0' : '#0f172a',
    fontSize: '11px',
    borderRadius: '8px',
    padding: '6px 8px',
    boxShadow: darkMode ? '0 4px 14px rgba(0,0,0,0.5)' : '0 4px 14px rgba(15,23,42,0.12)',
  },
  labelStyle: { color: darkMode ? '#f1f5f9' : '#0f172a', fontWeight: 600 },
  itemStyle: { color: darkMode ? '#e2e8f0' : '#334155' },
  cursor: { fill: darkMode ? 'rgba(148,163,184,0.12)' : 'rgba(100,116,139,0.08)', stroke: darkMode ? '#475569' : '#cbd5e1' },
});
const opTooltipStyle = (darkMode) => tipProps(darkMode).contentStyle;

// Mini gráfico mensual: barras FY27 (Real sólido · RR translúcido con borde punteado) + línea LY opcional
const OpMiniChart = ({ data: dataIn, k27, k26, color, fmt, darkMode, height = 104, label27 = 'FY27', label26 = 'FY26' }) => {
  const data = dataIn || [];
  return (
  <ResponsiveContainer width="100%" height={height}>
    <ComposedChart data={data} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
      <CartesianGrid vertical={false} stroke={darkMode ? '#1e293b' : '#e2e8f0'} />
      <XAxis dataKey="month" tick={{ fontSize: 9, fill: '#94a3b8' }} axisLine={false} tickLine={false} interval={0} />
      <YAxis hide domain={[0, 'auto']} />
      <ReferenceArea
        x1={OP_RR_FROM}
        x2={OP_RR_TO}
        fill={darkMode ? '#64748b' : '#94a3b8'}
        fillOpacity={darkMode ? 0.1 : 0.14}
      />
      <Tooltip
        {...tipProps(darkMode)}
        formatter={(v, name, p) => [fmt(v), name === label27 && p?.payload?.isRR ? `${name} (RR)` : name]}
      />
      <Bar dataKey={k27} name={label27} radius={[3, 3, 0, 0]} isAnimationActive={false}>
        {data.map((d, i) => (
          <Cell
            key={i}
            fill={color}
            fillOpacity={d.isRR ? 0.32 : 1}
            stroke={d.isRR ? color : 'none'}
            strokeDasharray={d.isRR ? '3 2' : undefined}
          />
        ))}
      </Bar>
      {k26 && (
        <Line
          type="monotone"
          dataKey={k26}
          name={label26}
          stroke="#94a3b8"
          strokeWidth={1.5}
          strokeDasharray="4 3"
          dot={false}
          isAnimationActive={false}
        />
      )}
    </ComposedChart>
  </ResponsiveContainer>
  );
};

const OpSparkline = ({ data, dataKey, color }) => (
  <ResponsiveContainer width="100%" height={26}>
    <LineChart data={data} margin={{ top: 3, right: 2, left: 2, bottom: 3 }}>
      <YAxis hide domain={['dataMin', 'dataMax']} />
      <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={1.6} dot={false} isAnimationActive={false} />
    </LineChart>
  </ResponsiveContainer>
);

// Fila compacta de ranking (nombre + sub, GB, YoY)
const OpRankList = ({ title, rows, darkMode, limit = 4 }) => !Array.isArray(rows) ? null : (
  <div>
    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">{title}</div>
    {rows.length === 0 && <div className="text-[10.5px] text-slate-400">Sin dato</div>}
    <ul className="space-y-1">
      {rows.slice(0, limit).map((r) => (
        <li key={r.rank + r.name} className="flex items-center gap-2 text-[11.5px]">
          <span className="w-4 text-slate-400 tabular-nums">{r.rank}</span>
          <span className="flex-1 min-w-0">
            <span className="block truncate font-medium">{r.name}</span>
            <span className="block truncate text-[10px] text-slate-400">{r.sub}</span>
          </span>
          <span className="tabular-nums font-semibold">{formatUSD(r.gb27)}</span>
          <YoYBadge value={r.yoy} darkMode={darkMode} size="xs" />
        </li>
      ))}
    </ul>
  </div>
);

const OnePagerPais = ({ dataset, tabsData, selectedCountry, darkMode, fxMode = 'nominal', basis = 'gestion', tableSearch = '' }) => {
  const { monthlySeries, activeKpis } = dataset;
  const { tab2, tab3, tab4, tab5, tab6 } = tabsData;
  const code = OP_COUNTRY_CODE[selectedCountry] || selectedCountry.slice(0, 3).toUpperCase();
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  const rowBorder = darkMode ? 'border-slate-800' : 'border-slate-100';
  const tableHead = `text-[10px] uppercase tracking-wider ${muted}`;

  // 1. KPIs YTD (Abr–Nov = índices 0..7) y cierre proyectado FY (YTD + Run Rate)
  const kpiDefs = [
    { key: 'gb', label: 'GB', color: '#6366f1' },
    { key: 'nr', label: 'NR', color: '#8b5cf6' },
    { key: 'oc', label: basis === 'gestion_real' ? 'FVM' : 'OC', color: '#10b981' },
  ].map((d) => {
    const rows = monthlySeries[d.key];
    const ytd27 = sumYTD(rows.map((r) => r.fy27));
    const ytd26 = sumYTD(rows.map((r) => r.fy26));
    const fy27 = sumFY(rows.map((r) => r.fy27));
    return { ...d, rows, ytd27, ytd26, yoy: calcYoY(ytd27, ytd26), fy27 };
  });
  const ratioOf = { gb: null, nr: ['Take rate', 'nr', 'gb'], oc: [basis === 'gestion_real' ? 'Margen FVM/NR' : 'Margen OC/NR', 'oc', 'nr'] };

  // 2. Venta de agencias: agencias con compra y agencias que concentran el 80% (Pareto), mensual (Tab 2)
  // En live (ecosystem) algunos bloques pueden venir vacíos ({ empty, reason }) o con campos null: todo con fallback.
  const live = !!tabsData.live;
  const emptyNote = (t) => (
    <div className={`text-[11.5px] py-6 text-center ${muted}`}>Sin data real para este bloque. {t.reason || ''}</div>
  );
  const agMonthly = tab2.agenciesMonthly || [];
  // Búsqueda global del tablero ("Búsqueda en tablas"): filtra los rankings de agencias, KAM y comisiones de esta hoja
  const sq = stripAccents((tableSearch || '').trim());
  const hit = (...vals) => !sq || vals.some((v) => stripAccents(v || '').includes(sq));
  const top5 = (tab2.top60Agencies || []).filter((a) => hit(a.name, a.code, a.kam, a.country)).slice(0, 5);
  const top5Spark = (tab2.top8Monthly || []).slice(0, CLOSED_N); // solo meses reales (meses reales)
  const top5Colors = tab2.top8Colors || [];
  const hasPareto = agMonthly.some((d) => d.paretoCount !== null && d.paretoCount !== undefined);

  // 3. Métodos de pago (Tab 3)
  const payRows = tab3.paymentsYTD || [];
  const payMonthly = tab3.paymentsMonthly100 || [];
  const payColors = Object.fromEntries(payRows.map((p) => [p.key, p.color]));

  // 4. Productos (Tab 4): en live el desglose mensual/por producto solo existe para el Total
  const prodRows = tab4.productsYTD || [];
  const prodMonthly = tab4.productsMonthly || [];
  const pd = tab4.productDetails || {};
  const pdList = (k, l) => (pd[k] && pd[k][l]) || null;

  // 5. Ejecutivos (Tab 5): KPIs al cierre de Nov (MTD) y evolución mensual; en live: YTD y sin serie mensual por KAM
  const kpiK = tab5.kpisNov || {};
  const kamTop = (tab5.kamRows || []).filter((k) => !k.isNoKam && hit(k.kam, k.mainAgency, k.country)).sort((a, b) => b.gb27 - a.gb27).slice(0, 3);
  const kamChartRows = tab5.kamChart || [];

  // 6. Comisiones (Tab 6): top agencias por comisión, % sobre GB con 2 decimales
  const commTop = [...(tab6.top60Agencies || [])].filter((a) => hit(a.name, a.kam, a.country)).sort((a, b) => b.commUSD - a.commUSD).slice(0, 6);
  const ck = tab6.kpis || {};
  const pct2 = (v) => (v === null || v === undefined || Number.isNaN(v) ? '–' : `${(v * 100).toFixed(2)}%`);

  const axisTick = { fontSize: 9, fill: '#94a3b8' };

  return (
    <div className="op-root space-y-4">
      <style>{`@media print {
        header, .no-print, main > *:not(.op-root) { display: none !important; }
        .op-root { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      }`}</style>

      {/* ENCABEZADO */}
      <div
        className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-4 ${
          darkMode
            ? 'bg-gradient-to-r from-indigo-950/70 to-slate-900 border-indigo-900/60'
            : 'bg-gradient-to-r from-indigo-50 to-white border-indigo-100'
        }`}
      >
        <div className="flex items-center gap-4">
          <span className="text-6xl font-black tracking-tight leading-none text-indigo-500">{code}</span>
          <div>
            <div className="text-lg font-bold">
              {activeKpis.flag} {selectedCountry === 'Total' ? 'Total Despegar B2B · Canal HTML' : selectedCountry}
            </div>
            <div className={`text-xs mt-0.5 ${muted}`}>
              One Pager · FY27 YTD {YTD_TXT} (Real) · Run Rate {RR_TXT} (RR) · {LIVE_MODE ? (fxMode === 'organic' ? 'USD organic (TC Budget FY27)' : 'USD nominal (sin organic para esta base)') : 'USD'} · {basis === 'gestion_real' ? 'Fecha de gestión (reserva) · FVM en lugar de OC' : LIVE_MODE ? 'P&L contable (≈ fecha de reconocimiento)' : basis === 'recognition' ? 'Recognition date' : 'Gestión date'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className={`no-print inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
            darkMode
              ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          Imprimir / PDF
        </button>
      </div>

      {/* 1. EVOLUCIÓN GB · NR · OC */}
      <OpSection n="1" title={basis === 'gestion_real' ? 'Evolución GB · NR · FVM' : 'Evolución GB · NR · OC'} subtitle={`YTD ${YTD_TXT} vs LY · barras translúcidas = Run Rate · línea = FY26`} darkMode={darkMode}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {kpiDefs.map((k) => {
            const rt = ratioOf[k.key];
            const num = rt ? kpiDefs.find((x) => x.key === rt[1]) : null;
            const den = rt ? kpiDefs.find((x) => x.key === rt[2]) : null;
            return (
              <div key={k.key} className={`rounded-xl border p-3 ${darkMode ? 'border-slate-800 bg-slate-950/40' : 'border-slate-100 bg-slate-50/60'}`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{k.label} YTD</span>
                  <YoYBadge value={k.yoy} darkMode={darkMode} />
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold tabular-nums">{formatUSD(k.ytd27)}</span>
                  <span className={`text-[11px] tabular-nums ${muted}`}>LY {formatUSD(k.ytd26)}</span>
                </div>
                <div className={`text-[10.5px] tabular-nums ${muted}`}>
                  {rt
                    ? `${rt[0]} ${formatPct(num.ytd27 / den.ytd27, 1)} (LY ${formatPct(num.ytd26 / den.ytd26, 1)}) · `
                    : ''}
                  Cierre FY27 YTD+RR {formatUSD(k.fy27)}
                </div>
                <div className="mt-2">
                  <OpMiniChart
                    data={k.rows}
                    k27="fy27"
                    k26="fy26"
                    color={k.color}
                    fmt={(v) => formatUSD(v)}
                    darkMode={darkMode}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </OpSection>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* 2. DEMANDA */}
        <OpSection
          n="2"
          title="Venta de agencias"
          subtitle="Agencias con compra y concentración 80% de la venta"
          darkMode={darkMode}
          className="xl:col-span-7"
        >
          {tab2.empty ? emptyNote(tab2) : (<>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Agencias con compra</span>
                <YoYBadge value={tab2.activeAgenciesYoY} darkMode={darkMode} size="xs" />
              </div>
              <div className="text-xl font-bold tabular-nums">{formatOrders(tab2.activeAgenciesYTD)}</div>
              <OpMiniChart data={agMonthly} k27="active27" k26="active26" color="#6366f1" fmt={(v) => formatOrders(v)} darkMode={darkMode} />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Agencias = 80% de la venta</span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400">
                  {formatPct(tab2.paretoPctBase, 1)} del total
                </span>
              </div>
              <div className="text-xl font-bold tabular-nums">{formatOrders(tab2.pareto80Count)}</div>
              {hasPareto ? (
                <OpMiniChart data={agMonthly} k27="paretoCount" color="#8b5cf6" fmt={(v) => formatOrders(v)} darkMode={darkMode} />
              ) : (
                <div className={`text-[10.5px] mt-2 ${muted}`}>Sin serie mensual del Pareto en la fuente (solo corte YTD).</div>
              )}
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-[11.5px]">
              <thead>
                <tr className={`${tableHead} text-left`}>
                  <th className="py-1 font-semibold">Top 5 agencias</th>
                  <th className="py-1 font-semibold text-right">GB YTD</th>
                  <th className="py-1 font-semibold text-right">% total</th>
                  <th className="py-1 font-semibold text-right">YoY</th>
                  <th className="py-1 font-semibold w-24">{YTD_TXT}</th>
                </tr>
              </thead>
              <tbody>
                {top5.map((a, i) => (
                  <tr key={a.code} className={`border-t ${rowBorder}`}>
                    <td className="py-1 pr-2">
                      <span className="text-slate-400 tabular-nums mr-1.5">{a.rank}</span>
                      <span className="font-medium">{a.name}</span>
                    </td>
                    <td className="py-1 text-right tabular-nums font-semibold">{formatUSD(a.gb27)}</td>
                    <td className={`py-1 text-right tabular-nums ${muted}`}>{formatPct(a.share, 1)}</td>
                    <td className="py-1 text-right">
                      <YoYBadge value={a.yoy} darkMode={darkMode} size="xs" />
                    </td>
                    <td className="py-1 w-24">
                      <OpSparkline data={top5Spark} dataKey={`ag${i}`} color={top5Colors[i] || '#6366f1'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>)}
        </OpSection>

        {/* 3. MÉTODOS DE PAGO */}
        <OpSection
          n="3"
          title="Métodos de pago"
          subtitle="Mix mensual % del GB · franja gris = RR"
          darkMode={darkMode}
          className="xl:col-span-5"
        >
          {tab3.empty ? emptyNote(tab3) : (<>
          <ResponsiveContainer width="100%" height={118}>
            <AreaChart data={payMonthly} margin={{ top: 4, right: 2, left: 2, bottom: 0 }} stackOffset="expand">
              <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} interval={0} />
              <YAxis hide />
              <ReferenceArea
                x1={OP_RR_FROM}
                x2={OP_RR_TO}
                fill={darkMode ? '#0f172a' : '#ffffff'}
                fillOpacity={0.45}
              />
              <Tooltip
                {...tipProps(darkMode)}
                formatter={(v, name) => [`${Number(v).toFixed(1)}%`, name]}
              />
              {payRows.map((p) => (
                <Area
                  key={p.key}
                  type="monotone"
                  dataKey={p.key}
                  name={p.method}
                  stackId="pay"
                  stroke={payColors[p.key]}
                  fill={payColors[p.key]}
                  fillOpacity={0.75}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
          <table className="w-full text-[11.5px] mt-2">
            <thead>
              <tr className={`${tableHead} text-left`}>
                <th className="py-1 font-semibold">Método</th>
                <th className="py-1 font-semibold text-right">GB YTD</th>
                <th className="py-1 font-semibold text-right">Mix</th>
                <th className="py-1 font-semibold text-right">Δ pp</th>
                <th className="py-1 font-semibold text-right">YoY</th>
              </tr>
            </thead>
            <tbody>
              {payRows.map((p) => (
                <tr key={p.key} className={`border-t ${rowBorder}`}>
                  <td className="py-1">
                    <span className="inline-block w-2 h-2 rounded-sm mr-1.5" style={{ background: p.color }} />
                    {p.method}
                  </td>
                  <td className="py-1 text-right tabular-nums font-semibold">{formatUSD(p.gb27)}</td>
                  <td className="py-1 text-right tabular-nums">{formatPct(p.share, 1)}</td>
                  <td className={`py-1 text-right tabular-nums ${p.deltaPP === null || p.deltaPP === undefined ? muted : p.deltaPP >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {p.deltaPP === null || p.deltaPP === undefined ? '–' : `${p.deltaPP >= 0 ? '+' : ''}${p.deltaPP.toFixed(1)}`}
                  </td>
                  <td className="py-1 text-right">
                    <YoYBadge value={p.yoy} darkMode={darkMode} size="xs" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </>)}
        </OpSection>
      </div>

      {/* 4. QUÉ VENDEMOS */}
      <OpSection n="4" title="Venta por producto · ¿Qué vendemos?" subtitle="GB mensual por producto · franja gris = RR · detalle Top 4 YTD" darkMode={darkMode}>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-4">
            {prodRows.length === 0 && (
              <div className={`text-[11px] py-3 ${muted}`}>Sin desglose mensual por producto para {selectedCountry} en la fuente (solo Total).</div>
            )}
            <ResponsiveContainer width="100%" height={prodRows.length ? 130 : 1}>
              <BarChart data={prodMonthly} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} interval={0} />
                <YAxis hide />
                <ReferenceArea
                  x1={OP_RR_FROM}
                  x2={OP_RR_TO}
                  fill={darkMode ? '#64748b' : '#94a3b8'}
                  fillOpacity={darkMode ? 0.12 : 0.16}
                />
                <Tooltip
                  {...tipProps(darkMode)}
                  formatter={(v, name) => [formatUSD(v), name]}
                />
                {prodRows.map((p) => (
                  <Bar key={p.key} dataKey={p.key} name={p.prod} stackId="prod" fill={p.color} isAnimationActive={false}>
                    {prodMonthly.map((d, i) => (
                      <Cell key={i} fill={p.color} fillOpacity={d.isRR ? 0.4 : 1} />
                    ))}
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
            <table className="w-full text-[11.5px] mt-2">
              <thead>
                <tr className={`${tableHead} text-left`}>
                  <th className="py-1 font-semibold">Producto</th>
                  <th className="py-1 font-semibold text-right">GB YTD</th>
                  <th className="py-1 font-semibold text-right">Mix</th>
                  <th className="py-1 font-semibold text-right">YoY</th>
                </tr>
              </thead>
              <tbody>
                {prodRows.map((p) => (
                  <tr key={p.key} className={`border-t ${rowBorder}`}>
                    <td className="py-1">
                      <span className="inline-block w-2 h-2 rounded-sm mr-1.5" style={{ background: p.color }} />
                      {p.prod}
                    </td>
                    <td className="py-1 text-right tabular-nums font-semibold">{formatUSD(p.gb27)}</td>
                    <td className="py-1 text-right tabular-nums">{formatPct(p.share, 0)}</td>
                    <td className="py-1 text-right">
                      <YoYBadge value={p.yoy} darkMode={darkMode} size="xs" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="xl:col-span-8 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-3 content-start">
            <OpRankList title="Hoteles (ciudad)" rows={pdList('Hoteles', 'listA')} darkMode={darkMode} />
            <OpRankList title="Destinos hoteleros" rows={pdList('Hoteles', 'listB')} darkMode={darkMode} />
            <OpRankList title={tab4.routesTop && tab4.routesTop.length ? "Vuelos · rutas" : "Vuelos · aerolíneas"} rows={tab4.routesTop && tab4.routesTop.length ? tab4.routesTop : pdList("Vuelos", "listA")} darkMode={darkMode} />
            <OpRankList title="Aerolíneas" rows={pdList('Vuelos', 'listB')} darkMode={darkMode} />
            <OpRankList title="Actividades" rows={pdList('Actividades', 'listA')} darkMode={darkMode} />
            <OpRankList title="Destinos de actividades" rows={pdList('Actividades', 'listB')} darkMode={darkMode} />
          </div>
        </div>
      </OpSection>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* 5. EJECUTIVOS */}
        <OpSection
          n="5"
          title="Ejecutivos (KAM)"
          subtitle={live ? `KPIs YTD ${YTD_TXT} · mismo período LY` : 'KPIs a Nov (MTD) vs LY'}
          darkMode={darkMode}
          className="xl:col-span-5"
        >
          {tab5.empty ? emptyNote(tab5) : (<>
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Ejecutivos', val: formatOrders(kpiK.activeKamsNov), yoy: kpiK.activeKamsYoY },
              { label: 'Agencias / ejec.', val: formatOrders(kpiK.agPerKamNov === null || kpiK.agPerKamNov === undefined ? null : Math.round(kpiK.agPerKamNov)), yoy: kpiK.agPerKamYoY },
              { label: 'GB / ejec.', val: formatUSD(kpiK.gbPerKamNov), yoy: kpiK.gbPerKamYoY },
            ].map((x) => (
              <div key={x.label}>
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">{x.label}</div>
                <div className="text-xl font-bold tabular-nums">{x.val}</div>
                <YoYBadge value={x.yoy} darkMode={darkMode} size="xs" />
              </div>
            ))}
          </div>
          {tab5.kamMonthly && tab5.kamMonthly.length ? (
            <div className="mt-2">
              <div className={`text-[10.5px] ${muted}`}>
                {live ? 'Agencias activas por ejecutivo, meses cerrados (línea = LY)' : 'GB por ejecutivo mensual (línea = LY)'}
              </div>
              <OpMiniChart
                data={tab5.kamMonthly}
                k27={live ? 'agPerKam' : 'gbPerKam'}
                k26={live ? 'agPerKamLY' : 'gbPerKamLY'}
                color="#06b6d4"
                fmt={live ? (v) => (v === null || v === undefined ? 's/d' : Math.round(v).toLocaleString('es-AR')) : (v) => formatUSD(v)}
                darkMode={darkMode}
                height={92}
              />
            </div>
          ) : (
            <div className="mt-2">
              <div className={`text-[10.5px] ${muted}`}>
                GB YTD por ejecutivo (FY27 vs mismo período FY26) · sin serie mensual por KAM en la fuente
              </div>
              {kamChartRows.length ? (
                <ResponsiveContainer width="100%" height={92}>
                  <BarChart data={kamChartRows.slice(0, 8)} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                    <XAxis dataKey="kam" tick={{ fontSize: 8, fill: '#94a3b8' }} axisLine={false} tickLine={false} interval={0} tickFormatter={(v) => String(v).split(' ')[0]} />
                    <YAxis hide />
                    <Tooltip {...tipProps(darkMode)} formatter={(v, name) => [formatUSD(v), name === 'gb27' ? 'FY27' : 'FY26']} />
                    <Bar dataKey="gb27" fill="#06b6d4" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="gb26" fill="#94a3b8" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className={`text-[10.5px] py-2 ${muted}`}>Sin KAMs con venta en el período.</div>
              )}
            </div>
          )}
          <table className="w-full text-[11.5px] mt-1">
            <thead>
              <tr className={`${tableHead} text-left`}>
                <th className="py-1 font-semibold">Top ejecutivos</th>
                <th className="py-1 font-semibold text-right">Ag.</th>
                <th className="py-1 font-semibold text-right">GB YTD</th>
                <th className="py-1 font-semibold text-right">YoY</th>
              </tr>
            </thead>
            <tbody>
              {kamTop.map((k) => (
                <tr key={k.kam} className={`border-t ${rowBorder}`}>
                  <td className="py-1 font-medium">{k.kam}</td>
                  <td className="py-1 text-right tabular-nums">{formatOrders(k.agencies)}</td>
                  <td className="py-1 text-right tabular-nums font-semibold">{formatUSD(k.gb27)}</td>
                  <td className="py-1 text-right">
                    <YoYBadge value={k.yoy} darkMode={darkMode} size="xs" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className={`text-[10.5px] mt-1.5 ${muted}`}>Venta sin KAM asignado: {formatPct(kpiK.noKamShare, 1)} del GB</div>
          </>)}
        </OpSection>

        {/* 6. COMISIONES */}
        <OpSection
          n="6"
          title="Comisiones a agencias"
          subtitle="% comisión sobre GB (2 decimales)"
          darkMode={darkMode}
          className="xl:col-span-7"
        >
          {tab6.empty ? emptyNote(tab6) : (<>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Comisión YTD</div>
              <div className="text-xl font-bold tabular-nums">{formatUSD(ck.commTotal27)}</div>
              <YoYBadge value={ck.commYoY} darkMode={darkMode} size="xs" />
            </div>
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">% sobre GB</div>
              <div className="text-xl font-bold tabular-nums">{pct2(ck.commRateYTD)}</div>
              <span className={`text-[11px] tabular-nums ${muted}`}>LY {pct2(ck.commRateLY)}</span>
            </div>
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">Agencias comisionadas</div>
              <div className="text-xl font-bold tabular-nums">{ck.commissionedAgencies === null || ck.commissionedAgencies === undefined ? '–' : formatOrders(ck.commissionedAgencies)}</div>
              <span className={`text-[11px] tabular-nums ${muted}`}>Top 10 = {formatPct(ck.top10CommShare, 1)}</span>
            </div>
          </div>
          <div className="mt-2">
            <div className={`text-[10.5px] ${muted}`}>Comisión mensual USD (RR translúcido)</div>
            <OpMiniChart
              data={tab6.commissionsMonthly || []}
              k27="commUSD"
              color="#f59e0b"
              fmt={(v) => formatUSD(v)}
              darkMode={darkMode}
              height={84}
            />
          </div>
          <table className="w-full text-[11.5px] mt-1">
            <thead>
              <tr className={`${tableHead} text-left`}>
                <th className="py-1 font-semibold">Top agencias por comisión</th>
                <th className="py-1 font-semibold text-right">GB YTD</th>
                <th className="py-1 font-semibold text-right">Comisión</th>
                <th className="py-1 font-semibold text-right">% s/GB</th>
              </tr>
            </thead>
            <tbody>
              {commTop.map((a) => (
                <tr key={a.code} className={`border-t ${rowBorder}`}>
                  <td className="py-1 font-medium">{a.name}</td>
                  <td className="py-1 text-right tabular-nums">{formatUSD(a.gb27)}</td>
                  <td className="py-1 text-right tabular-nums font-semibold">{formatUSD(a.commUSD)}</td>
                  <td className="py-1 text-right tabular-nums">{a.commPct === null || a.commPct === undefined ? '–' : `${a.commPct.toFixed(2)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </>)}
        </OpSection>
      </div>

      <p className={`text-[10.5px] ${muted}`}>
        Fuente: The Hub (P&amp;L) &amp; Datalake B2B · Año fiscal Abr–Mar · YTD real {YTD_TXT}, Run Rate {RR_TXT} · USD.
      </p>
    </div>
  );
};

// 'AAAA-MM' → 'Dic-26'
const ymLabel = (ym) => {
  if (!ym) return 's/d';
  const m = Number(String(ym).slice(5, 7));
  const mm = MONTHS.find((x) => x.idx === (m + 8) % 12);
  return (mm ? mm.label : ym) + '-' + String(ym).slice(2, 4);
};
const ddmm = (d) => (d ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(2, 4)}` : 's/d');

// Nota de la base elegida en la Pestaña 1 (live): de dónde sale, hasta cuándo hay real y qué es Run Rate
const baseFechaNota = (basis, fx) => {
  const fxTxt = fx === 'organic' ? ' · USD organic (TC Budget FY27: USD × TC real / TC Budget, por país; sin TC = nominal)' : ' · nominal (sin organic para esta base)';
  if (basis !== 'gestion_real' || !LIVE_ALT.gestion) return 'Serie del P&L contable (AS REPORTED): se comporta como fecha de reconocimiento' + fxTxt + '.';
  const m = LIVE_ALT.gestion.meta || {};
  const cov = (k) => { const a = (m.escenarios || {})[k] || []; return a.length ? ymLabel(a[0]) + '–' + ymLabel(a[a.length - 1]) : 's/d'; };
  const fuera = Object.keys(m.realFueraDeCorte || {});
  const parcial = m.parcial ? ` ${ymLabel(m.parcial.mes)} en curso: real parcial hasta el ${ddmm(m.parcial.hasta)}.` : '';
  const fueraTxt = fuera.length ? ` Real de gestión de ${fuera.map(ymLabel).join(', ')} disponible pero el gráfico muestra el Run Rate (${RR_TXT}) hasta el cierre del P&L.` : '';
  return `Gestión (fecha de reserva) · Daily b2b_gd canal HTML · real hasta el ${ddmm(m.hasta)}${fxTxt}. Sin OC por fecha de reserva: se muestra el FVM (margen) en su lugar. `
    + `Meses abiertos = Run Rate del Daily (si no hay, FC1). Escenarios del Daily: BGT ${cov('bgt')}, FC1 ${cov('fc1')}, RR ${cov('rr')}, LRR ${cov('lrr')}.${parcial}${fueraTxt}`;
};

// Toggle de base de fecha (Pestañas 1 y 7): P&L contable (≈ reconocimiento) vs Gestión (fecha de reserva); en demo, Gestión / Recognition.
function DateBasisToggle({ value, onChange, darkMode }) {
  const opts = LIVE_MODE
    ? [
        { id: 'gestion', label: 'P&L contable (≈ fecha de reconocimiento)' },
        { id: 'gestion_real', label: 'Gestión date (reserva)', disabled: !LIVE_ALT.gestion, motivo: LIVE_ALT.gestionMotivo },
      ]
    : [
        { id: 'gestion', label: 'Gestión date' },
        { id: 'recognition', label: 'Recognition date' },
      ];
  return (
    <div role="group" aria-label="Base de fecha" className={`inline-flex p-1 rounded-xl border ${darkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200/80'}`}>
      {opts.map((opt) => (
        <button key={opt.id} type="button" disabled={!!opt.disabled}
          title={opt.disabled ? 'No disponible: ' + (opt.motivo || 'sin data') : undefined}
          aria-pressed={value === opt.id}
          onClick={() => { if (!opt.disabled) onChange(opt.id); }}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${opt.disabled ? 'opacity-40 cursor-not-allowed ' : 'cursor-pointer '}${
            value === opt.id ? 'bg-indigo-600 text-white shadow-sm' : darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'}`}>
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// Rótulo fijo de moneda (Pestañas 1 y 7, live): el tablero se ve siempre organic (USD a TC Budget FY27); sin toggle nominal.
function FxBadge({ organic, motivo, darkMode }) {
  return (
    <span
      title={organic ? 'USD nominal × TC real del mes / TC Budget FY27 del mes, por país (FX del consolidador). Países sin TC (Otros) quedan nominales' : 'No hay organic para esta base: ' + motivo}
      className={`inline-flex items-center rounded-xl border px-3 py-1.5 text-xs font-semibold ${organic
        ? (darkMode ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200' : 'border-indigo-200 bg-indigo-50 text-indigo-700')
        : (darkMode ? 'border-amber-500/30 bg-amber-500/10 text-amber-200' : 'border-amber-300 bg-amber-50 text-amber-800')}`}>
      {organic ? 'USD organic (TC Budget FY27)' : 'USD nominal (sin organic para esta base)'}
    </span>
  );
}

// Franja de estado de la data: qué es real (ecosystem) y qué sigue siendo demo en la pestaña abierta.
const TAB_DISP_KEY = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7 };
function DataStatusBar({ activeTab, darkMode }) {
  const st = DATA_STATE;
  const disp = st.disponibilidad[TAB_DISP_KEY[activeTab]];
  let tone = 'amber'; let text;
  if (st.mode !== 'live') text = 'Modo demo: no se pudo leer la data del ecosystem' + (st.error ? ' (' + st.error + ')' : '') + '. Todo lo que ves es de ejemplo.';
  else if (activeTab === 0) { tone = 'emerald'; text = 'Copiloto con la data real del canal HTML (P&L contable + html_world.json).'; }
  else if (disp === 'real') { tone = 'emerald'; text = 'Data real del ecosystem · P&L contable canal HTML (MIN) · USD organic (TC Budget FY27) · AS REPORTED' + (st.meta ? ' · último mes cerrado: ' + st.meta.ultimoCerrado.slice(0, 7) : '') + '.'; }
  else if (disp === 'parcial') text = 'Data parcial: esta pestaña todavía muestra cifras demo; el ecosystem ya tiene una parte real.';
  else text = 'Sin data real en el ecosystem para esta pestaña: las cifras son DEMO.';
  const cls = tone === 'emerald'
    ? (darkMode ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-emerald-300 bg-emerald-50 text-emerald-800')
    : (darkMode ? 'border-amber-500/30 bg-amber-500/10 text-amber-200' : 'border-amber-300 bg-amber-50 text-amber-800');
  return (
    <div className={'mb-3 rounded-lg border px-3 py-2 text-xs ' + cls}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{st.mode === 'live' ? '● En vivo' : '○ Demo'}</span>
        <span className="flex-1">{text}</span>
      </div>
    </div>
  );
}

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [showIntro, setShowIntro] = useState(true);
  // Página Inicial de entrada (Tab 0) = Copiloto B2B con Agente Toqan
  const [activeTab, setActiveTab] = useState(1);
  const [selectedCountry, setSelectedCountry] = useState('Total');
  const [chartMetric, setChartMetric] = useState('gb');
  const [productVertical, setProductVertical] = useState('Hoteles');
  const [tableSearch, setTableSearch] = useState('');

  // Sesión del Copiloto (sobrevive al cambio de pestaña y al refresh dentro de la misma pestaña del navegador).
  // Se hidrata UNA vez desde sessionStorage; la apiKey nunca se guarda.
  const [hydrated] = useState(() => loadCopilotSession());
  const [messages, setMessages] = useState(() => hydrated?.messages ?? []);
  const [sessionMemory, setSessionMemory] = useState(() => hydrated?.sessionMemory ?? { ...DEFAULT_SESSION_MEMORY });
  const [outputMode, setOutputMode] = useState(() => hydrated?.outputMode ?? 'adhoc');

  // Configuración centralizada del Agente Toqan (exclusiva para la página inicial Copiloto B2B)
  const [toqanConfig, setToqanConfig] = useState({
    apiKey: '',
    baseUrl: HW_BASE + '/toqan-api', // proxy de Vite -> https://api.toqan.ai/api (evita CORS en local)
    convId: hydrated?.convId ?? null,
    useToqan: false,
    serverKey: false, // true si el proxy de Vite tiene TOQAN_API_KEY (.env.local); el valor nunca llega al navegador
  });

  useEffect(() => {
    fetch(HW_BASE + '/__toqan_status')
      .then((r) => (r.ok ? r.json() : null))
      .then((st) => {
        if (st?.serverKey) setToqanConfig((prev) => ({ ...prev, serverKey: true, useToqan: true }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    saveCopilotSession({ messages, sessionMemory, outputMode, convId: toqanConfig.convId });
  }, [messages, sessionMemory, outputMode, toqanConfig.convId]);

  const TABS = [
    { id: 1, label: '1. Evolución GB · NR · OC', icon: BarChart3 },
    { id: 2, label: '2. Venta de agencias', icon: Building2 },
    { id: 3, label: '3. Métodos de pago', icon: CreditCard },
    { id: 4, label: '4. Qué vendemos', icon: Layers },
    { id: 5, label: '5. Ejecutivos (KAM)', icon: UserCheck },
    { id: 6, label: '6. Comisiones', icon: Percent },
    { id: 7, label: '7. One Pager país', icon: FileText },
    { id: 0, label: 'Copiloto B2B', icon: Sparkles, isHome: true },
  ];

  // Dataset financiero centralizado y reconciliado (Tab 1 · The Hub)
  // Función pura: arma el dataset reconciliado para el país seleccionado
  const computeDataset = (selectedCountry, dateBasis = 'gestion', fxMode = 'organic') => {
    // Base de fecha: Gestión (fecha de reserva) o Recognition (fecha de consumo); incluye escenarios BGT/FC1/LRR. fxMode: nominal | organic (live)
    const MK = basisData(dateBasis, fxMode).markets;
    const OPS = basisData(dateBasis, fxMode).ops;
    const countryKeys = Object.keys(MK);

    const getCountrySeries = (cName) => {
      if (cName && cName !== 'Total' && MK[cName]) {
        return MK[cName];
      }
      // Total = suma de países (+ OPS + RG en las series que tiene: NR y OC), para real, LY y escenarios
      // (solo las series que tienen TODOS los países: si a un país le falta BGT/FC1/LRR real, el Total de ese escenario queda s/d)
      const seriesKeys = Object.keys(MK[countryKeys[0]]).filter((k) => countryKeys.every((c) => Array.isArray(MK[c][k])));
      return Object.fromEntries(
        seriesKeys.map((k) => [
          k,
          Array.from(
            { length: 12 },
            (_, i) => countryKeys.reduce((acc, c) => acc + MK[c][k][i], 0) + (Array.isArray(OPS[k]) ? OPS[k][i] : 0)
          ),
        ])
      );
    };

    const marketRows = countryKeys.map((country) => {
      const m = MK[country];
      const gb27 = sumYTD(m.gb27);
      const gb26 = sumYTD(m.gb26);
      const nr27 = sumYTD(m.nr27);
      const nr26 = sumYTD(m.nr26);
      const oc27 = sumYTD(m.oc27);
      const oc26 = sumYTD(m.oc26);
      const ord27 = sumYTD(m.ord27);
      const ord26 = sumYTD(m.ord26);

      return {
        country,
        flag: m.flag,
        gb27,
        gb26,
        yoyGB: calcYoY(gb27, gb26),
        nr27,
        nr26,
        yoyNR: calcYoY(nr27, nr26),
        takeRate: gb27 !== 0 ? nr27 / gb27 : null,
        takeRateLY: gb26 !== 0 ? nr26 / gb26 : null,
        oc27,
        oc26,
        yoyOC: calcYoY(oc27, oc26),
        ocMargin: nr27 !== 0 ? oc27 / nr27 : null,
        ocMarginLY: nr26 !== 0 ? oc26 / nr26 : null,
        ord27,
        ord26,
        yoyOrd: calcYoY(ord27, ord26),
      };
    });

    const opsNr27 = sumYTD(OPS.nr27);
    const opsNr26 = sumYTD(OPS.nr26);
    const opsOc27 = sumYTD(OPS.oc27);
    const opsOc26 = sumYTD(OPS.oc26);
    const opsRgRow = {
      na: !Array.isArray(OPS.nr27) && !Array.isArray(OPS.oc27),   // live sin OPS+RG: la UI oculta el bloque / lo rotula s/d
      nr27: opsNr27,
      nr26: opsNr26,
      yoyNR: calcYoY(opsNr27, opsNr26),
      oc27: opsOc27,
      oc26: opsOc26,
      yoyOC: calcYoY(opsOc27, opsOc26),
    };

    const sumCountries = marketRows.reduce(
      (acc, r) => ({
        gb27: acc.gb27 + r.gb27,
        gb26: acc.gb26 + r.gb26,
        nr27: acc.nr27 + r.nr27,
        nr26: acc.nr26 + r.nr26,
        oc27: acc.oc27 + r.oc27,
        oc26: acc.oc26 + r.oc26,
        ord27: acc.ord27 + r.ord27,
        ord26: acc.ord26 + r.ord26,
      }),
      { gb27: 0, gb26: 0, nr27: 0, nr26: 0, oc27: 0, oc26: 0, ord27: 0, ord26: 0 }
    );

    const totalRow = {
      country: 'Total',
      flag: '🌎',
      gb27: sumCountries.gb27,
      gb26: sumCountries.gb26,
      yoyGB: calcYoY(sumCountries.gb27, sumCountries.gb26),
      nr27: sumCountries.nr27 + opsNr27,
      nr26: sumCountries.nr26 + opsNr26,
      yoyNR: calcYoY(sumCountries.nr27 + opsNr27, sumCountries.nr26 + opsNr26),
      takeRate: (sumCountries.nr27 + opsNr27) / sumCountries.gb27,
      takeRateLY: (sumCountries.nr26 + opsNr26) / sumCountries.gb26,
      oc27: sumCountries.oc27 + opsOc27,
      oc26: sumCountries.oc26 + opsOc26,
      yoyOC: calcYoY(sumCountries.oc27 + opsOc27, sumCountries.oc26 + opsOc26),
      ocMargin: (sumCountries.oc27 + opsOc27) / (sumCountries.nr27 + opsNr27),
      ocMarginLY: (sumCountries.oc26 + opsOc26) / (sumCountries.nr26 + opsNr26),
      ord27: sumCountries.ord27,
      ord26: sumCountries.ord26,
      yoyOrd: calcYoY(sumCountries.ord27, sumCountries.ord26),
    };

    const activeKpis =
      selectedCountry === 'Total'
        ? totalRow
        : marketRows.find((r) => r.country === selectedCountry) || totalRow;

    const monthlySource = getCountrySeries(selectedCountry);
    const buildMonthly = (a27, a26, k) => {
      const arr27 = a27 || [];   // tolerante a series ausentes (live)
      const arr26 = a26 || [];
      return MONTHS.map((m, idx) => ({
        month: m.label,
        fullMonth: m.full,
        isRR: m.isRR,
        fy27: arr27[idx],
        fy26: arr26[idx],
        // escenarios para comparar en el gráfico (RR = serie FY27: real + run rate)
        bgt: monthlySource[`${k}_bgt`]?.[idx] ?? null,
        fc1: monthlySource[`${k}_fc1`]?.[idx] ?? null,
        lrr: monthlySource[`${k}_lrr`]?.[idx] ?? null,
        rr: arr27[idx],
        yoy: calcYoY(arr27[idx], arr26[idx]),
        delta: arr27[idx] - arr26[idx],
      }));
    };

    const monthlySeries = {
      gb: buildMonthly(monthlySource.gb27, monthlySource.gb26, 'gb'),
      nr: buildMonthly(monthlySource.nr27, monthlySource.nr26, 'nr'),
      oc: buildMonthly(monthlySource.oc27, monthlySource.oc26, 'oc'),
      ord: buildMonthly(monthlySource.ord27, monthlySource.ord26, 'ord'),
    };

    return {
      marketRows,
      opsRgRow,
      totalRow,
      activeKpis,
      monthlySeries,
      getCountrySeries,
    };
  };
  const dataset = useMemo(() => computeDataset(selectedCountry, 'gestion', 'organic'), [selectedCountry]);
  // Base de fecha de la Pestaña 1 (Gestión / Recognition): solo afecta a la vista de evolución
  const [dateBasis, setDateBasis] = useState('gestion');
  // Nominal / Organic (TC Budget FY27) de las Pestañas 1 y 7 (solo live). Si la base elegida no tiene organic, se cae a nominal.
  // Moneda: se ve siempre organic (TC Budget FY27); si la base elegida no tiene organic, cae a nominal y se rotula. La base de fecha es común a las Pestañas 1 y 7.
  const fxMode = !organicMotivo(dateBasis) ? 'organic' : 'nominal';
  const tab1Dataset = useMemo(() => computeDataset(selectedCountry, dateBasis, fxMode), [selectedCountry, dateBasis, fxMode]);
  // Base gestión: no hay OC por fecha de reserva, la serie "oc" trae el FVM → se rotula así en la Pestaña 1 (se restaura en el resto)
  const fvmEnOc = (activeTab === 1 || activeTab === 7) && dateBasis === 'gestion_real';
  METRIC_META.oc.short = fvmEnOc ? 'FVM' : 'OC';
  METRIC_META.oc.label = fvmEnOc ? 'FVM (margen) · gestión' : 'Operating Contribution (OC)';

  // Dataset dinámico de las Pestañas 2 a 6 recalculado al cambiar País
  const tabsData = useMemo(
    () => buildAnalyticalTabsDataset(selectedCountry, dataset),
    [selectedCountry, dataset]
  );

  const handleSyncFromCopilot = ({ country, metric }) => {
    if (country && COUNTRIES.includes(country)) setSelectedCountry(country);
    if (metric && ['gb', 'nr', 'oc', 'ord'].includes(metric)) setChartMetric(metric);
  };

  const handleApplyLocalTfIdfFilter = ({ country, metric, productVertical: pv, search, tab }) => {
    if (country && COUNTRIES.includes(country)) setSelectedCountry(country);
    if (metric && ['gb', 'nr', 'oc', 'ord'].includes(metric)) setChartMetric(metric);
    if (pv) setProductVertical(pv);
    if (search !== undefined) setTableSearch(search);
    if (tab) setActiveTab(tab);
  };

  const { activeKpis, monthlySeries, marketRows, opsRgRow, totalRow } = tab1Dataset;

  return (
    <>
    {showIntro && (
      <IntroSplash onDone={() => setShowIntro(false)} />
    )}
    <div
      className={`min-h-screen transition-colors duration-200 ${
        darkMode ? 'dark bg-slate-950 text-slate-100' : 'bg-slate-50/90 text-slate-900'
      }`}
    >
      {/* HEADER PERSISTENTE GLOBAL */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-md transition-colors ${
          darkMode ? 'bg-slate-950/90 border-slate-800' : 'bg-white/90 border-slate-200/90'
        }`}
      >
        <div className="max-w-[1750px] mx-auto px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-3">
              <div
                onClick={() => setActiveTab(0)}
                className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-700 flex items-center justify-center text-white font-bold text-base shadow-sm cursor-pointer"
              >
                D
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight">
                    Tablero B2B · Canal HTML
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                      darkMode
                        ? 'bg-slate-900 border-slate-700 text-slate-300'
                        : 'bg-slate-100 border-slate-200 text-slate-700'
                    }`}
                  >
                    <Calendar className="w-3 h-3 text-indigo-400" />
                    FY27 · YTD: {YTD_TXT} | RR: {RR_TXT}
                  </span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                      darkMode
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                    }`}
                  >
                    USD
                  </span>
                </div>
                <p className={`text-xs mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  Agencias afiliadas portal web · Fuentes: The Hub (P&amp;L) &amp; Datalake B2B
                </p>
              </div>
            </div>

            {/* Filtro Global País + Modo Claro/Oscuro */}
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="flex items-center gap-1 overflow-x-auto max-w-[78vw] sm:max-w-none py-0.5">
                <Globe className={`w-4 h-4 shrink-0 mr-1 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`} />
                <div
                  className={`inline-flex p-1 rounded-xl border ${
                    darkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200/80'
                  }`}
                >
                  {COUNTRIES.map((country) => {
                    const isActive = selectedCountry === country;
                    return (
                      <button
                        key={country}
                        onClick={() => setSelectedCountry(country)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                          isActive
                            ? darkMode
                              ? 'bg-indigo-600 text-white shadow-sm'
                              : 'bg-white text-indigo-700 shadow-sm'
                            : darkMode
                            ? 'text-slate-400 hover:text-slate-200'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {country}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                onClick={() => setDarkMode(!darkMode)}
                aria-label="Cambiar modo claro/oscuro"
                className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                  darkMode
                    ? 'bg-slate-900 border-slate-800 text-amber-400 hover:bg-slate-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Navegación Principal: Página Inicial Copiloto B2B (Toqan) + 6 Pestañas BI */}
          <nav className="flex items-center gap-1 overflow-x-auto pt-0.5 -mb-px">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setTableSearch('');
                  }}
                  className={`group flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? tab.isHome
                        ? darkMode
                          ? 'border-violet-400 text-violet-300 bg-violet-500/10'
                          : 'border-violet-600 text-violet-700 bg-violet-50'
                        : darkMode
                        ? 'border-indigo-500 text-indigo-300 bg-indigo-500/5'
                        : 'border-indigo-600 text-indigo-700 bg-indigo-50/50'
                      : darkMode
                      ? 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 ${
                      isActive ? (tab.isHome ? 'text-violet-400' : 'text-indigo-400') : 'opacity-70'
                    }`}
                  />
                  <span>{tab.label}</span>
                  {tab.isHome && (
                    <span
                      className={`text-[9.5px] px-1.5 py-0.5 rounded font-bold uppercase ${
                        darkMode ? 'bg-violet-500/20 text-violet-300' : 'bg-violet-100 text-violet-700'
                      }`}
                    >
                      Toqan AI
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* CONTENIDO PRINCIPAL */}
      <main className="max-w-[1750px] mx-auto px-4 sm:px-6 py-6">
        {/* En las Pestañas 1 a 6 mostramos la Barra Local TF-IDF (sin Toqan) */}
        {activeTab >= 1 && (
          <TfIdfTabFilterBar
            activeTab={activeTab}
            selectedCountry={selectedCountry}
            onApplyFilter={handleApplyLocalTfIdfFilter}
            tableSearch={tableSearch}
            onClearSearch={() => setTableSearch('')}
            onResetFilters={() => {
              setSelectedCountry('Total');
              setChartMetric('gb');
              setProductVertical('Hoteles');
              setTableSearch('');
              setDateBasis('gestion');
            }}
            manualFilters={[
              { key: 'country', label: 'País', value: selectedCountry, defaultValue: 'Total', onChange: setSelectedCountry,
                options: COUNTRIES.map((c) => ({ value: c, label: c })) },
              { key: 'metric', label: 'Métrica', value: chartMetric, defaultValue: 'gb', onChange: setChartMetric,
                options: [{ value: 'gb', label: 'GB' }, { value: 'nr', label: 'NR' }, { value: 'oc', label: METRIC_META.oc.short }, { value: 'ord', label: 'Órdenes' }] },
              { key: 'vertical', label: 'Vertical', value: productVertical, defaultValue: 'Hoteles', onChange: setProductVertical,
                options: ['Hoteles', 'Vuelos', 'Actividades'].map((v) => ({ value: v, label: v })) },
              { key: 'basis', label: 'Base de fecha', value: dateBasis, defaultValue: 'gestion', onChange: setDateBasis,
                options: LIVE_MODE
                  ? [{ value: 'gestion', label: 'P&L contable (≈ reconocimiento)' }, ...(LIVE_ALT.gestion ? [{ value: 'gestion_real', label: 'Gestión (fecha de reserva)' }] : [])]
                  : [{ value: 'gestion', label: 'Gestión date' }, { value: 'recognition', label: 'Recognition date' }] },
              { key: 'search', label: 'Búsqueda en tablas', type: 'text', value: tableSearch, defaultValue: '', onChange: setTableSearch,
                placeholder: 'Agencia, KAM, método de pago…' },
            ]}
            darkMode={darkMode}
          />
        )}

        {/* TAB 0 (PÁGINA DE ENTRADA): COPILOTO B2B CON AGENTE TOQAN */}
        <DataStatusBar activeTab={activeTab} darkMode={darkMode} />
        {LIVE_MODE && activeTab >= 2 && activeTab <= 6 && dateBasis === 'gestion_real' && (
          <div className={`mb-3 rounded-lg border px-3 py-2 text-xs ${darkMode ? 'border-slate-700 bg-slate-900 text-slate-300' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
            El filtro «Base de fecha: gestión» aplica a las Pestañas 1 y 7 (P&L). Esta pestaña sale de html_world.json por fecha de reconocimiento (la tabla «¿En qué vendemos?» de la Pestaña 4 es siempre por fecha de gestión); País y Búsqueda en tablas sí se aplican (Vertical, solo en la Pestaña 4).
          </div>
        )}
        {activeTab === 0 && (
          <CopilotoHomeView
            dataset={dataset}
            tabsData={tabsData}
            selectedCountry={selectedCountry}
            chartMetric={chartMetric}
            onNavigateTab={(t) => setActiveTab(t)}
            onSyncDashboard={handleSyncFromCopilot}
            toqanConfig={toqanConfig}
            setToqanConfig={setToqanConfig}
            messages={messages}
            setMessages={setMessages}
            sessionMemory={sessionMemory}
            setSessionMemory={setSessionMemory}
            outputMode={outputMode}
            setOutputMode={setOutputMode}
            darkMode={darkMode}
          />
        )}

        {/* TAB 1: EVOLUCIÓN GB · NR · OC */}
        {activeTab === 1 && (
          <div className="space-y-6">
            {/* Base de fecha: Gestión date (reserva) vs Recognition date (consumo del viaje) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <DateBasisToggle value={dateBasis} onChange={setDateBasis} darkMode={darkMode} />
              {LIVE_MODE && (<FxBadge organic={fxMode === 'organic'} motivo={organicMotivo(dateBasis)} darkMode={darkMode} />)}
              <span className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                {LIVE_MODE
                  ? baseFechaNota(dateBasis, fxMode)
                  : dateBasis === 'gestion'
                  ? 'Ventas imputadas a la fecha de reserva'
                  : 'Ventas imputadas a la fecha de consumo del viaje'}
              </span>
            </div>

            <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {['gb', 'nr', 'oc'].map((m) => (
                <KpiPeriodCard key={m} metric={m} monthlySeries={monthlySeries} darkMode={darkMode} />
              ))}
            </section>

            <MonthlyEvolutionChart
              monthlySeries={monthlySeries}
              metric={chartMetric}
              onMetricChange={setChartMetric}
              darkMode={darkMode}
              countryLabel={selectedCountry}
            />

            <section className="grid grid-cols-1 2xl:grid-cols-12 gap-6 items-stretch">
              <div className="2xl:col-span-5 flex flex-col">
                <MarketYoYChart
                  marketRows={marketRows}
                  selectedCountry={selectedCountry}
                  onSelectCountry={setSelectedCountry}
                  darkMode={darkMode}
                />
              </div>
              <div className="2xl:col-span-7 flex flex-col">
                <MarketDetailTable
                  marketRows={marketRows}
                  opsRgRow={opsRgRow}
                  totalRow={totalRow}
                  selectedCountry={selectedCountry}
                  onSelectCountry={setSelectedCountry}
                  darkMode={darkMode}
                />
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: DEMANDA · AGENCIAS */}
        {activeTab === 2 && (
          <Tab2AgenciesView
            data={tabsData.tab2}
            selectedCountry={selectedCountry}
            tableSearch={tableSearch}
            setTableSearch={setTableSearch}
            darkMode={darkMode}
          />
        )}

        {/* TAB 3: MÉTODOS DE PAGO */}
        {activeTab === 3 && (
          <Tab3PaymentsView
            data={tabsData.tab3}
            selectedCountry={selectedCountry}
            tableSearch={tableSearch}
            darkMode={darkMode}
          />
        )}

        {/* TAB 4: QUÉ VENDEMOS (PRODUCTO) */}
        {activeTab === 4 && (
          <Tab4ProductsView
            data={tabsData.tab4}
            selectedCountry={selectedCountry}
            productVertical={productVertical}
            setProductVertical={setProductVertical}
            tableSearch={tableSearch}
            setTableSearch={setTableSearch}
            darkMode={darkMode}
          />
        )}

        {/* TAB 5: EJECUTIVOS COMERCIALES (KAM) */}
        {activeTab === 5 && (
          <Tab5KamsView
            data={tabsData.tab5}
            selectedCountry={selectedCountry}
            tableSearch={tableSearch}
            setTableSearch={setTableSearch}
            darkMode={darkMode}
          />
        )}

        {/* TAB 6: COMISIONES A AGENCIAS */}
        {activeTab === 6 && (
          <Tab6CommissionsView
            data={tabsData.tab6}
            selectedCountry={selectedCountry}
            tableSearch={tableSearch}
            setTableSearch={setTableSearch}
            darkMode={darkMode}
          />
        )}
        {/* TAB 7: ONE PAGER POR PAÍS */}
        {activeTab === 7 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 no-print">
              <DateBasisToggle value={dateBasis} onChange={setDateBasis} darkMode={darkMode} />
              {LIVE_MODE && (<FxBadge organic={fxMode === 'organic'} motivo={organicMotivo(dateBasis)} darkMode={darkMode} />)}
              {LIVE_MODE && dateBasis === 'gestion_real' && (<span className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Fecha de gestión: no hay OC por fecha de reserva, se muestra el FVM (margen) en su lugar.</span>)}
              {tableSearch.trim() && (<span className={`text-[11px] ${darkMode ? 'text-indigo-300' : 'text-indigo-700'}`}>Búsqueda «{tableSearch.trim()}» aplicada a los rankings de agencias, KAM y comisiones.</span>)}
            </div>
            <OnePagerPais dataset={tab1Dataset} tabsData={tabsData} selectedCountry={selectedCountry} darkMode={darkMode} fxMode={fxMode} basis={dateBasis} tableSearch={tableSearch} />
          </div>
        )}
      </main>
    </div>
    </>
  );
}
