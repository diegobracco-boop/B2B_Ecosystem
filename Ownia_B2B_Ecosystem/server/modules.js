// Registro de módulos del ecosistema. `ownia: true` = se sirve desde esta app (corre el
// código GAS del módulo con los shims de gas-runtime). El resto se linkea a su landing GAS,
// que sigue siendo la productiva: la migración es progresiva y Apps Script no se toca.
//
// `validating: true` = corre en Ownia EN PARALELO a Apps Script, para comparar: la portada
// muestra los dos links y la productiva sigue siendo la de GAS. Lee los archivos de Drive
// espejados por mirror/ownia_mirror.py (ver CONTEXT.md, "Datos").
//
// `requiresIdentity` (default true): sin usuario @despegar.com identificado → 401. Solo se
// apaga en módulos sin datos (el Manual). Ojo: varias guardas del código GAS (p.ej.
// requireOwner_ del Daily) dejan pasar si el usuario activo viene vacío — por eso la
// identidad se exige acá y no se deja en manos del módulo.
//
// Los deployment IDs de gasUrl son una copia más (también están en manual.html,
// CONTEXT-MAP.md y /clasp-push): al cambiar uno, actualizar todos.
//
// Para migrar un módulo: poner `ownia: true`, verificar que no use servicios todavía no
// shimeados (ver CONTEXT.md, "Servicios GAS soportados"), correr `npm test`, sincronizar
// el repo de Ownia y redeployar.

const GAS_EXEC = 'https://script.google.com/a/macros/despegar.com/s/';

// Equipo B2B: los únicos que pueden abrir un módulo "en validación" (datos del P&L) mientras
// corre en paralelo a GAS, y los únicos que ven el botón "Actualizar reales" de la portada. Todas las apps de Ownia comparten el dominio ownia.despegar.io
// (aceptado por el equipo, 2026-10-21); limitar a estas cuentas acota la exposición. Un módulo
// puede definir su propia lista con `allowedUsers`.
const EQUIPO_B2B = [
  'gregorio.minetti@despegar.com',
  'diego.bracco@despegar.com',
  'tiago.harari@despegar.com',
  'tomas.rombola@despegar.com',
  'antonella.difranco@despegar.com',
];

// Capa visual del Hub: la comparten `hub` y su respaldo con Drive (`hub-drive`).
// oc-bridge.js: bridge de OC del P&L Accounting como lógica pura (sección B2B del Flow mensual, 2026-11-25); va antes de hub-slides.js.
// hub-krs-rr.js (2026-11-27; contable desde 2026-11-30): botón "Ver detalle" del OKR Status → ventana slide "KRs HTML" (backend Dashboard_B2B_WLs/Codigo_krs_rr.js).
const HUB_LAYOUT = ['filter-aliases.js', 'portal-ask.js', 'hub-layout.js', 'hub-h2h1.js', 'oc-bridge.js', 'hub-slides.js', 'hub-cierre.js', 'hub-builder.js', 'hub-mkt-story.js', 'hub-krs-rr.js', 'hub-evo-om.js', 'hub-historia.js'];   // hub-historia.js: evolutivo FY23→hoy desde el consolidador (2026-12-21)

// Caja "Filtrar…" (2026-12-07, Diego): el diccionario de filtros, el intérprete de la portada y la caja compartida (public/filter-box.js).
// Cada tablero agrega su adaptador después (daily-filterbox.js, pnl-managerial-filterbox.js; el Accounting lo tiene en su capa).
const FILTER_BOX = ['filter-aliases.js', 'portal-ask.js', 'filter-box.js'];
const MGR_LAYOUT = FILTER_BOX.concat(['pnl-managerial-filterbox.js', 'pnl-managerial-panel.js']);   // panel de controles como el Accounting (2026-12-07)
const ACC_LAYOUT = FILTER_BOX.concat(['pnl-accounting-layout.js']);

// Layout del módulo `krs` (tarjeta propia de KRs): las imágenes de la portada y la vista (public/hub-krs.js, solo actúa en /krs).
const KRS_LAYOUT = ['hub-krs-img.js', 'hub-krs.js', 'hub-krs-info.js'];

const MODULES = [
  {
    slug: 'manual',
    dir: 'Manual_B2B_WLs',
    title: 'Manual B2B WLs',
    desc: 'Manual técnico del ecosistema (solo lectura).',
    ownia: true,
    requiresIdentity: false, // estático, sin datos
    // Solo Ownia (2026-10-28): diseño Apple-style y tareas propias del Gantt (public/manual-layout.js). El manual de Apps Script no cambia.
    layout: 'manual-layout.js',
    // Sección "Vista por usuario" (filtros de país y canal con los que abre cada persona): la edita solo esta lista; sumar mails acá cuando Diego dé permisos.
    noteEditors: { vistas: ['diego.bracco@despegar.com'] },
    quickViews: [['gantt', 'Gantt']],
    quickInList: true,   // el acceso rápido se ve también en la lista "Más tableros" del menú
    gasUrl: GAS_EXEC + 'AKfycbwq2nohZ-c3w-OqvO1H_op4yATn6yDN4qRO9mI8gs1VkO9Jn9lCcQeTsNAceCpydJiHzg/exec',
  },
  {
    slug: 'hub',
    dir: 'Dashboard_B2B_WLs',
    title: 'P&L Dashboard',
    desc: 'El P&L contable por negocio: B2B2C, B2B, HTML y API.',
    // En validación: corre acá en paralelo a GAS (datos del P&L → solo el equipo B2B, como Managerial y
    // Accounting). "Slides cierre de mes" (SlidesApp + Slides API) y los triggers (preComputeAll) siguen en GAS.
    ownia: true,
    validating: true,
    hideGasLink: true,   // 2026-10-28: sin el link "Versión Apps Script" en la tarjeta del menú (Diego)
    // Abierto a cualquier @despegar.com desde 2026-11-03 (Diego), como P&L Accounting / Managerial: antes solo EQUIPO_B2B y al
    // resto el menú lo mandaba a Apps Script (sin pills). Escribir sigue siendo del equipo: los textos del Flow mensual
    // (slides-AAAA-MM) y qué slides de "Mis slides" van al final del Flow mensual (flow). "Mis slides" (builder): cada uno las suyas.
    noteEditors: { 'slides-*': EQUIPO_B2B, flow: EQUIPO_B2B },
    quickViews: [['all', 'Consolidado'], ['b2b2c', 'B2B2C'], ['b2b', 'B2B'], ['html', 'HTML'], ['api', 'API']],   // ?view=<negocio>: lo lee public/hub-layout.js
    // Presentación propia de Ownia (public/hub-layout.js): barra fija con el selector de LoB y las
    // secciones en vez del menú hamburguesa; precarga de los otros LoB. El HTML de GAS no cambia.
    // Vista "H2 Budget vs H1" para dirección (public/hub-h2h1.js) y el deck "Slides mensuales"
    // (public/hub-slides.js, textos en /notes/hub/…), 2026-10-26. "Mis slides" (public/hub-builder.js, ?builder=1, 2026-10-29):
    // armador de slides propias con los datos del P&L; las recetas en /notes/hub/builder. Lo embebe Presentaciones.
    // portal-ask.js: el intérprete del buscador de la portada también lee la barra "Filtrar…" (2026-10-31).
    // hub-marketing.js (lectura "¿se paga el marketing?") y su gasExtra hub-marketing-canal.js se desactivaron el 2026-11-03: el
    // gráfico + tabla de "Marketing & Media Investment" vuelven a ser los originales de Apps Script. Los archivos quedan en el repo.
    // hub-mkt-story.js (2026-11-05): rediseño de "Marketing & Media Investment" (Fondos = Media Revenue + Overs vs Marketing Cost,
    // contra el Goal del filtro). Si falla, vuelve la sección original de Apps Script.
    layout: HUB_LAYOUT,
    // getSlidesEvo (Slides mensuales y Mis slides) depende solo de sus parámetros y de los JSON del espejo: se calcula una vez por
    // combinación y día y se reparte comprimida (server/api-cache.js; se invalida cuando cambia un archivo que lee el Hub). 2026-10-30.
    cacheFns: ['getSlidesEvo', 'getFvmOcBridge'],   // getFvmOcBridge: slide FVM vs OC del Flow mensual (2026-11-03)
    // Las 7 series del P&L (baseline, budget, runrate, forecast, forecastbtb, lastrunrate, LY) salen del consolidador en vez de los JSON de Drive
    // (server/pnl-fuente.js + gas-extras/hub-consolidador.js). OKR y FX siguen en Drive. Sin datos de conso responde 503 con el motivo (no cae a
    // Drive); el respaldo con Drive es `hub-drive`.
    fuente: 'consolidador',
    gasExtras: ['hub-consolidador.js', 'fx-consolidador.js'],
    gasUrl: GAS_EXEC + 'AKfycbz52txFQy-5YM2Nil_KxULzPoeZpKyA4z5LUWMGoP_8IilcwSduuwZqPF8ut_LmtceM/exec',
  },
  {
    // Respaldo con Drive del Hub: el MISMO módulo leyendo los JSON de Drive como antes, con su propio contexto y sus propios caches, solo para el
    // equipo B2B y fuera del menú. Sirve para comparar con `hub` y como salida si hubiera que volver atrás. Se borra cuando el equipo dé por
    // validado el cambio (junto con `pnl-accounting-drive` y `pnl-managerial-drive`).
    slug: 'hub-drive',
    dir: 'Dashboard_B2B_WLs',
    title: 'P&L Dashboard (respaldo con Drive)',
    desc: 'Respaldo: el P&L contable leyendo los JSON de Drive, como antes.',
    ownia: true,
    allowedUsers: EQUIPO_B2B,
    quickViews: [['all', 'Consolidado'], ['b2b2c', 'B2B2C'], ['b2b', 'B2B'], ['html', 'HTML'], ['api', 'API']],
    layout: HUB_LAYOUT,
    cacheFns: ['getSlidesEvo', 'getFvmOcBridge'],
    gasUrl: '',
  },
  {
    // KRs de H2 (2026-12-02, pedido de antonella.difranco): tarjeta propia en el menú, fuera del P&L Dashboard. Es el MISMO código GAS del Hub
    // (dir Dashboard_B2B_WLs, con su propio contexto y caches, como hub-drive) pero public/hub-krs.js esconde toda la interfaz del Hub y deja solo
    // la portada de iniciativas + las láminas de KRs (getOKRData / getOKRByPais del OKR Status). Misma fuente y gasExtras que `hub`, así los números
    // (OKR_H2 de Drive + NR / OC contables del consolidador) son los del OKR Status del P&L Dashboard. ?view=b2b2c|b2b|global abre directo una iniciativa.
    slug: 'krs',
    dir: 'Dashboard_B2B_WLs',
    title: 'B2B Strategic Map',
    desc: 'Los KRs de H2 por iniciativa: B2B2C, B2B y Global B2B.',
    ownia: true,
    hideGasLink: true,
    quickViews: [['b2b2c', 'Grow B2B2C'], ['b2b', 'Grow B2B'], ['global', 'Global B2B']],
    layout: KRS_LAYOUT,
    cacheFns: ['getSlidesEvo', 'getFvmOcBridge'],
    fuente: 'consolidador',
    gasExtras: ['hub-consolidador.js', 'fx-consolidador.js', 'krs-yoy.js'],
    gasUrl: '',
  },
  {
    slug: 'flow',
    dir: 'Flow_B2B',
    title: 'Presentaciones',
    desc: 'Presentación semanal (gestional) y mensual (contable) para revisar y comentar.',
    // Solo Ownia (2026-10-27): junta el Flow semanal del Daily (gestional) y las Slides mensuales del Hub (contable) en una entrada
    // propia del menú principal, con cuadro de comentarios por slide y envío por mail. Sin allowedUsers: cualquier @despegar.com
    // (Diego, 2026-10-27). El Flow mensual lee los datos del Hub: desde 2026-11-03 el Hub también es para cualquier @despegar.com
    // (antes solo EQUIPO_B2B y el resto veía un aviso en el mensual; el aviso sigue si el Hub vuelve a restringirse).
    ownia: true,
    // Accesos directos del menú: abren esa pestaña del Flow (?view=, lo lee Flow_B2B/flow.html).
    quickViews: [['semanal', 'Semanal'], ['mensual', 'Mensual'], ['cierre', 'Cierre de mes'], ['builder', 'Mis slides']],
    gasUrl: '',
  },
  {
    slug: 'daily',
    dir: 'Daily_Dashboard',
    title: 'Daily Dashboard B2B2C + B2B',
    desc: 'Performance diaria de WLs y B2B (GD + RI).',
    // En validación: corre acá en paralelo a GAS. Exportar a Slides y mandar el mail del Daily
    // no están en Ownia (SlidesApp / MailApp): siguen en Apps Script, que es el productivo.
    // Sin allowedUsers: cualquier @despegar.com, igual que el webapp GAS (access DOMAIN). Se abrió
    // el 2026-10-23 para que el equipo comercial use "OKR Detail" (KRs H2 por país, sección B2B).
    ownia: true,
    validating: true,
    hideGasLink: true,   // 2026-10-28: sin el link "Versión Apps Script" en la tarjeta del menú (Diego)
    // Solo Ownia (2026-10-24): solapa "Industry events tracker" (public/daily-layout.js) y su función de
    // servidor getIndustryEvents (server/gas-extras/daily-industry.js). El código GAS del Daily no cambia.
    // daily-embed.js: ?embed=b2b2c-cover muestra sola la portada B2B2C del Flow (la usa "Slides mensuales" del Hub).
    // daily-flow-tier.js: tabla de las slides OKR L2 (NR y FVM) del Flow por Región → Tier → Partner con YoY.
    // daily-flow-slides.js: recuadro Organic y nota COI Brasil en cada slide del Flow; portada OC con tablas H1 / H2.
    // daily-ceo-weekly.js: "Weekly · vs B2C" (vista CEO) arriba del Benchmark y como slide del Flow; va antes de daily-embed.js (agrega la slide al deck).
    // daily-flow-yoy.js: slide B2B2C "NR y FVM: evolutivo mensual y YoY" (total y Farming) pegada a la portada mensual del Flow (2026-11-23).
    // daily-flow-yoy-seg.js: slide B2B2C "Crecimiento YoY por segmento" (Existentes / Onboarding / TBD, NR y FVM vs LY y vs el crecimiento del Budget), después de la de YoY (2026-11-25).
    // daily-flow-nrq.js: slide "NR por trimestre según origen de la cuenta" (Total / Hispa / Brasil / México-US) para el Flow mensual del Hub;
    // solo con ?embed=flow (no entra al Flow semanal), 2026-11-27. Va antes de daily-embed.js: suma sus slides al deck antes de que este las busque.
    // daily-flow-minto.js (va última: toma el deck ya armado): en Presentaciones, resumen "La semana en 3 líneas", vista Ejecutiva /
    // Completa y títulos con la conclusión (Barbara Minto, 2026-10-30).
    // daily-excel.js: botón "Descargar Excel" de la solapa Daily (B2B2C diario por mes / país / partner), 2026-11-04.
    // daily-adhoc.js: solapa "Tabla adhoc" (foto de un día de B2B2C / B2B MAY / B2B MIN vs Budget, Run Rate y LY), 2026-11-27; va antes de daily-filtros.js (su pill queda al lado de Benchmark).
    // daily-filtros.js (va última: envuelve renderBenchmark_ después de daily-ceo-weekly.js): botón "+ Filtros" con Organic y COI Brasil, 2026-11-05.
    // daily-numfmt.js (después de daily-filtros.js: agrega su fila a "+ Filtros"): unidad y decimales de los montos, 2026-11-24.
    // daily-tracker-capturas.js (después de daily-tracker-weekly.js: va al lado de su botón): "📸 Capturas semanales" del Tracker, solo el equipo B2B (server/capturas-job.js), 2026-12-14.
    layout: ['daily-layout.js', 'daily-ceo-weekly.js', 'daily-flow-nrq.js', 'daily-embed.js', 'daily-flow-tier.js', 'daily-flow-slides.js', 'daily-flowdeck.js', 'daily-tracker-gslides.js', 'daily-tracker-weekly.js', 'daily-tracker-capturas.js', 'daily-tracker-krgb.js', 'daily-flow-b2b.js', 'daily-flow-yoy.js', 'daily-flow-yoy-seg.js', 'daily-flow-minto.js', 'daily-excel.js', 'daily-adhoc.js', 'daily-filtros.js', 'daily-numfmt.js'].concat(FILTER_BOX, ['daily-filterbox.js']),
    // daily-resumen-semanal.js: getResumenSemanal, datos de la página "Resumen semanal" (server/resumen-semanal-page.js), 2026-11-02.
    gasExtras: ['daily-industry.js', 'daily-b2c-budget.js', 'daily-weekly-fvm.js', 'daily-resumen-semanal.js'],
    // Funciones que solo leen un JSON del espejo y devuelven lo mismo para todos: se cachea la respuesta ya comprimida (server/api-cache.js).
    // Agregar acá solo funciones que NO dependan del usuario ni de parámetros ocultos.
    // Las …Text son las que pide dashboard.html al abrir (getRawB2BCText ~8 MB comprimido): sin cache se releía y recomprimía en cada visita
    // (~0,7 s de hilo bloqueado). getWeeklySummaryData depende solo de sus parámetros (lob, vista, canal, organic, COI BR) y del día. 2026-10-30.
    cacheFns: ['getRawB2BC', 'getRawB2B', 'getB2BData', 'getRawOKRH2', 'getRawRecurrencia', 'getRecurTargets',
      'getRawB2BCText', 'getRawB2BText', 'getRawOKRH2Text', 'getRawRecurrenciaText', 'getWeeklySummaryData', 'getFxTable', 'getOKRManualB2B2C', 'getResumenSemanal'],
    gasUrl: GAS_EXEC + 'AKfycbwMR3zk1r4uwui8vGtcmz0OwmeehC5JM8cuJRE3H-GQMfvxXWGTkYQ3R2nVjMyeAdX_1A/exec',
  },
  {
    slug: 'pnl-accounting',
    dir: 'P&L_Accounting',
    title: 'P&L Accounting',
    desc: 'Vista contable del P&L.',
    // Productivo en Ownia desde 2026-10-30 (Tiago): la landing de Apps Script solo muestra el aviso "se mudó" con el
    // link acá (doGet de Codigo.js). Sin allowedUsers: cualquier @despegar.com, igual que tenía el webapp GAS (access DOMAIN).
    ownia: true,
    // Sin la portada propia del módulo: entra directo a esta vista (goToView del dashboard) y
    // se navega con los selectores del header. Ver public/ownia-nav.js.
    startView: 'contable-combined',
    // Accesos rápidos de la tarjeta del menú: abren directo esa vista (?view=, ver public/ownia-nav.js).
    quickViews: [['contable-combined', 'B2B + B2B2C'], ['contable-b2b', 'B2B'], ['contable-b2b2c', 'B2B2C']],
    // Solo Ownia (2026-10-26): escenario "Forecast - Bridge to budget" (botón "vs Forecast BTB").
    // El código GAS del módulo no cambia.
    layout: ACC_LAYOUT,
    // pnl-accounting-byprod.js: getEPMBreakdown, columnas por país / producto de la tabla Baseline vs Goal (2026-10-30). Va después de fbtb.
    // Desde 2026-11-17 lee del consolidador (compartido.<CONSOLIDADOR_DATASET>) en vez de los JSON de Drive: ver server/pnl-fuente.js.
    // Sin datos de conso responde 503 con el motivo (no cae a Drive en silencio); el respaldo con Drive es `pnl-accounting-drive`.
    fuente: 'consolidador',
    // pnl-accounting-historico.js (2026-12-21): goals "vs LY-2" / "vs LY-3" con el ACT de años anteriores, leído de la tabla al elegirlos.
    gasExtras: ['pnl-accounting-fbtb.js', 'pnl-accounting-byprod.js', 'pnl-accounting-consolidador.js', 'fx-consolidador.js', 'pnl-accounting-historico.js'],
    // getEPMBaselineGoalData: la carga principal (en frío ~13 s en producción); depende solo de los filtros y de los canónicos, igual que getEPMBreakdown
    // getEPMB2BCountryDetail: la vista B2B y el OC Bridge de la sección B2B del Flow mensual (2026-11-25); depende solo de sus parámetros
    cacheFns: ['getEPMBaselineGoalData', 'getEPMBreakdown', 'getEPMB2BCountryDetail'],   // (se invalidan cuando cambia un archivo que lee el módulo)
    gasUrl: GAS_EXEC + 'AKfycby9WZK2HfAWx25M5pEMV3nntzJfEvsiT9feMn01zJQkQaI3t2GjTzOIjbFXWexnMuzklQ/exec',
  },
  {
    // Respaldo con Drive del P&L Accounting (2026-11-17): el MISMO módulo leyendo los JSON canónicos de Drive como antes, con su propio
    // contexto y sus propios caches, solo para el equipo B2B y fuera del menú. Sirve para comparar lado a lado con `pnl-accounting` (que desde
    // hoy lee del consolidador) y como salida si hubiera que volver atrás. Se borra cuando el equipo dé por validado el cambio y Drive deje de
    // alimentar estos archivos (ver "Consolidador del P&L" en CONTEXT.md).
    slug: 'pnl-accounting-drive',
    dir: 'P&L_Accounting',
    title: 'P&L Accounting (respaldo con Drive)',
    desc: 'Respaldo: la vista contable leyendo los JSON de Drive, como antes.',
    ownia: true,
    allowedUsers: EQUIPO_B2B,
    startView: 'contable-combined',
    quickViews: [['contable-combined', 'B2B + B2B2C'], ['contable-b2b', 'B2B'], ['contable-b2b2c', 'B2B2C']],
    layout: ACC_LAYOUT,
    gasExtras: ['pnl-accounting-fbtb.js', 'pnl-accounting-byprod.js'],
    cacheFns: ['getEPMBaselineGoalData', 'getEPMBreakdown', 'getEPMB2BCountryDetail'],
    gasUrl: '',
  },
  {
    slug: 'pnl-managerial',
    dir: 'P&L_Managerial',
    title: 'P&L Managerial',
    desc: 'Vista gestional (FVM) B2B2C y B2B.',
    // Productivo en Ownia desde 2026-10-30 (Tiago), como P&L Accounting: Apps Script solo muestra el aviso con el link.
    // Sin allowedUsers: cualquier @despegar.com (el webapp GAS era access DOMAIN).
    ownia: true,
    // Sin vista consolidada B2B + B2B2C (el módulo no la tiene): el tercer acceso es Managerial vs Accounting.
    quickViews: [['b2b', 'B2B'], ['b2b2c', 'B2B2C'], ['vsacc', 'Managerial vs Accounting']],
    layout: MGR_LAYOUT,
    // Desde 2026-11-17 la parte contable ("Managerial vs Accounting") lee del consolidador en vez de actuals.json de Drive (los reales
    // gestionales siguen saliendo del Datalake): ver server/pnl-fuente.js y gas-extras/pnl-managerial-consolidador.js. Sin datos de conso
    // responde 503 con el motivo (no cae a Drive); el respaldo con Drive es `pnl-managerial-drive`.
    fuente: 'consolidador',
    // pnl-managerial-breakdown.js: getMGBreakdown, "Abrir por: País / Producto" del panel (2026-12-07). Va después del consolidador.
    gasExtras: ['pnl-managerial-consolidador.js', 'fx-consolidador.js', 'pnl-managerial-breakdown.js', 'pnl-managerial-oc.js'],
    cacheFns: ['getWeeklyData', 'getDailyData', 'getMGBreakdown'],   // aperturas semanal, diaria y por país / producto: dependen solo de los filtros y de su JSON
    gasUrl: GAS_EXEC + 'AKfycbxHyP4uIh02zTQbQ7ZFbyByCVIYuREuiMJ74PnKhQbNGbWknCG2jxOtt_onafQcg5g4/exec',
  },
  {
    // Respaldo con Drive del P&L Managerial (2026-11-17): el MISMO módulo leyendo actuals.json de Drive como antes, con su propio contexto
    // y sus propios caches, solo para el equipo B2B y fuera del menú. Sirve para comparar lado a lado con `pnl-managerial` y como salida
    // si hubiera que volver atrás. Se borra junto con `pnl-accounting-drive` cuando el equipo dé por validado el cambio.
    slug: 'pnl-managerial-drive',
    dir: 'P&L_Managerial',
    title: 'P&L Managerial (respaldo con Drive)',
    desc: 'Respaldo: la vista gestional con la parte contable leyendo Drive, como antes.',
    ownia: true,
    allowedUsers: EQUIPO_B2B,
    quickViews: [['b2b', 'B2B'], ['b2b2c', 'B2B2C'], ['vsacc', 'Managerial vs Accounting']],
    layout: MGR_LAYOUT,
    gasExtras: ['pnl-managerial-breakdown.js'],
    cacheFns: ['getWeeklyData', 'getDailyData', 'getMGBreakdown'],
    gasUrl: '',
  },
  {
    slug: 'fvm-negativo',
    dir: 'FVM_Negativo',
    title: 'FVM Negativo',
    desc: 'Transacciones B2B / B2B2C con FVM < 0.',
    // En validación: corre acá en paralelo a GAS. Solo lee fvm_negativo.json de la carpeta del Daily.
    // Sin allowedUsers: cualquier @despegar.com, igual que el webapp GAS (access DOMAIN).
    ownia: true,
    validating: true,
    hideGasLink: true,   // 2026-10-28: sin el link "Versión Apps Script" en la tarjeta del menú (Diego)
    // Solo Ownia (2026-11-24): "¿En qué transacciones perdemos?" — FVM negativo por medio de pago, cuotas, aerolínea y
    // hotel (bloque `aperturas` del JSON, daily_sync.py). public/fvm-aperturas.js; el dashboard.html de GAS no cambia.
    layout: 'fvm-aperturas.js',
    gasUrl: GAS_EXEC + 'AKfycbzGXCpL9_p70Xx7P640YgU-zOzoLG1018HG9N_pzQvrCJPHTPsUuryD_tDH1HNO41hOIg/exec',
  },
  {
    slug: 'okr-b2b2c',
    dir: 'OKR_Producto_B2B2C',
    title: 'OKR Producto B2B2C',
    desc: 'OKRs de la tribu Producto B2B2C.',
    // En validación (2026-10-30): corre acá en paralelo a GAS. Sin allowedUsers: cualquier @despegar.com, igual que
    // el webapp GAS (access DOMAIN). Los datos: okr_tribu_producto.json, que okr_sync.py sube a Drive y a Ownia
    // (server/gas-extras/okr-payload.js reemplaza la lectura de okr_data.js). Mismas secciones y formatos que en
    // GAS, con el diseño de Ownia (public/okr-layout.js). El código GAS del módulo no cambia.
    ownia: true,
    validating: true,
    hideGasLink: true,
    layout: 'okr-layout.js',
    gasExtras: ['okr-payload.js'],
    quickViews: [['q', 'Trimestral'], ['m', 'Mensual']],
    gasUrl: GAS_EXEC + 'AKfycbz1KVq_b2V8UBEaXvcqJmlvS8e-gd2FAwQOcBV91rABnK7Lm33fTcYMPr_f7pdqNiCI/exec',
  },
  {
    slug: 'profit-sharing',
    dir: 'P&L_Profit_Sharing',
    title: 'Profit Sharing',
    desc: 'P&L de partners con profit sharing.',
    ownia: false,
    // 2026-11-06: el botón lleva a la app pnl-hispa de Ownia (antes, la landing de Apps Script de gasUrl).
    url: 'https://ownia.despegar.io/pnl-hispa/',
    gasUrl: GAS_EXEC + 'AKfycbyfhSHt3k0wJS39TlHYOAuRYicAy0M1pGfnarSM1RXOKECa4p1cBSlFjXU5ZXQKsYCj/exec',
  },
];

// "B2B2C Tracker" (2026-11-10, Diego): página propia de la app (server/b2b2c-tracker-page.js), no un módulo GAS. Va en "Más tableros".
// Abierto a cualquier @despegar.com desde 2026-11-11 (Diego), con cartel "WIP" en la página y en el menú. Para volver a
// restringirlo, agregar allowedUsers: sin permiso no aparece en el menú y la ruta da 403.
const B2B2C_TRACKER = {
  slug: 'b2b2c-tracker',
  title: 'B2B2C Tracker',
  desc: 'WIP · WLs semana a semana y mes a mes: funnel de tráfico y resultados, vs año pasado y vs tendencia.',
  internal: 'b2b2c-tracker',
};

// "Cosechas B2B" (2026-11-17, Diego; se llamó "Embudo B2B" hasta el mismo día): página propia (server/embudo-b2b-page.js): lo vendido → cancelado / pendiente → reconocido
// (RI), y por qué GD y RI no coinciden en un mismo mes. Va en "Más tableros", debajo del B2B2C Tracker. Abierto a cualquier
// dominio permitido desde 2026-11-17 (Diego); para restringirlo de nuevo, agregar allowedUsers: EQUIPO_B2B.
const EMBUDO_B2B = {
  slug: 'cosechas-b2b',
  title: 'Cosechas B2B',
  desc: 'WIP · Ventas, cancelaciones y reconocimiento de B2B: cosechas por mes de venta y por qué GD y RI no coinciden.',
  internal: 'cosechas-b2b',
};

// "HTML WORLD" (2026-12-16): el tablero ejecutivo B2B · canal HTML (GB / NR / OC, agencias, pagos, productos, KAMs, comisiones, one-pager país y
// Copiloto). Código en html-world/ (React + Vite), servido por server/html-world.js; la data sale de server/html-world-data.js. Va primero en "Coming soon".
const HTML_WORLD = {
  slug: 'html-world',
  title: 'HTML WORLD',
  desc: 'WIP · El tablero del canal HTML: GB, NR y OC por país, agencias, pagos, productos, KAMs, comisiones y Copiloto.',
  internal: 'html-world',
  // Abierto a cualquier @despegar.com (2026-12-18); para restringirlo de nuevo, agregar allowedUsers: EQUIPO_B2B.
};

// "Fixed Cost" (2026-12-18, Diego): página propia (server/fixed-cost-page.js, datos en server/fixed-cost.js) que reemplaza al tablero de Apps Script
// del menú. Trae sueldos: solo estas cuentas. Al resto no le aparece el botón y la ruta responde "No tenés acceso a esta sección".
const FIXED_COST = {
  slug: 'fixed-cost',
  title: 'Fixed Cost',
  desc: 'Costos fijos de B2B y B2B2C: por línea, país y tipo de gasto, y su peso sobre el NR y el FVM.',
  internal: 'fixed-cost',
  allowedUsers: ['diego.bracco@despegar.com', 'martin.modarelli@despegar.com'],
};

module.exports = { MODULES, EQUIPO_B2B, B2B2C_TRACKER, EMBUDO_B2B, HTML_WORLD, FIXED_COST };
