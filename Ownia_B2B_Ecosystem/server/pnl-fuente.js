'use strict';
// Fuente del P&L Accounting desde el consolidador, lista para el código GAS: mantiene EN MEMORIA los 8 JSON canónicos
// armados desde la tabla compartido.app_b2b_ecosystem (pnl-consolidador.js). El código GAS es sincrónico y la lectura de la
// base no lo es, así que acá se refresca por afuera: `listo()` espera a que haya datos antes de atender un pedido y `canon()`
// se lee sin esperar desde adentro del módulo (gas-extras/pnl-accounting-consolidador.js).
//
// - Se revisa la versión publicada como mucho cada CHECK_MS (la consulta es chica); si cambió, se rearma (unos 10 s).
// - Si cambia la versión, `onChange` avisa para que se invalide el módulo y sus caches (igual que cuando cambia un archivo de Drive).
// - Sin datos o con error NO se cae a Drive en silencio: el pedido falla con 503 y el motivo.
const { buildCanonicals, buildManagerialActuals, buildHubCanonicals, buildHubHistorico, buildLyAnterior, aniosNucleo, fyMas, mesAnterior } = require('./pnl-consolidador');
const { fxParaOrganic } = require('./pnl-fx');
const FX_CHECK_MS = 10 * 60 * 1000;   // la tabla de FX se relee como mucho cada 10 minutos (y cada vez que cambia la del P&L)

const CHECK_MS = 60 * 1000;
// Memoria (2026-12-21): el pedido #397 trae FY23 a FY27, BIMO/PPA y las medidas organic. En memoria queda SOLO el núcleo (FY en curso y LY,
// AS REPORTED), filtrado en SQL. Lo demás se lee al pedirlo y se guarda acotado, y se tira cuando conso publica una versión nueva:
//   - histórico del Hub ('fy25', 'fy24'…; sin producto) para Fixed Cost y /ingest/canon;
//   - LY-2 / LY-3 del Accounting (un año por vez, como máximo LY_ANT_MAX);
//   - consultas sumadas de /consolidador/historia (evolutivo del Hub), como máximo HIST_MAX.
const ANIOS_ATRAS = 6;     // años anteriores al LY que se piden al armar el histórico (los que la tabla no trae vuelven vacíos)
const LY_ANT_MAX = 2;      // LY-2 y LY-3
const HIST_MAX = 20;       // consultas sumadas guardadas
const HIST_MAX_FILAS = 50000;   // una consulta de historia más grande se rechaza: hay que agrupar o filtrar más
const ULTIMO_CERRADO_DEFAULT = '2026-10-01';   // último mes con actuals cerrados: se mueve a mano en cada cierre (APP_SECRETS.PNL_ULTIMO_CERRADO)

const FX_ACT_HASTA_DEFAULT = '2026-11-01';   // TC de noviembre = ACT (real); dic–mar siguen con RR

function createPnlFuente(cfg, { consolidador, log = () => {}, onChange = () => {}, now = () => Date.now(), ajustes } = {}) {
  const secretos = (cfg && cfg.secrets) || {};
  const pedido = secretos.PNL_ULTIMO_CERRADO;
  const ultimoCerrado = /^\d{4}-\d{2}-01$/.test(pedido || '') ? pedido : ULTIMO_CERRADO_DEFAULT;
  // Hasta qué mes el Last RR es actual (el resto sale del LRR de la tabla). Por defecto el mes anterior al último cerrado; se pisa con
  // APP_SECRETS.PNL_LRR_HASTA si conso carga una ronda de LRR hecha con otro corte.
  const lrrHasta = /^\d{4}-\d{2}-01$/.test(secretos.PNL_LRR_HASTA || '') ? secretos.PNL_LRR_HASTA : mesAnterior(ultimoCerrado);
  // Último mes cuyo TC organic sale de ACT (el real), aunque el P&L siga con el mes abierto; después, RR. Se pisa con APP_SECRETS.PNL_FX_ACT_HASTA.
  const fxActHasta = /^\d{4}-\d{2}-01$/.test(secretos.PNL_FX_ACT_HASTA || '') ? secretos.PNL_FX_ACT_HASTA : FX_ACT_HASTA_DEFAULT;
  const st = { mgr: null, errorMgr: null, sinMapearMgr: null, hub: null, errorHub: null, sinMapearHub: null, tieneColumnaVersion: null, fx: null, errorFx: null, fxVersion: null, fxLeidoEn: 0, canon: null, sinMapear: null, version: null, publicadoEn: null, construidoEn: null, revisadoEn: 0, error: null, filas: {} };
  let enCurso = null;
  const [FY, LY] = aniosNucleo(ultimoCerrado);
  // Lo que se carga al pedirlo. `version` = versión de la tabla con la que se armó: si cambia, se descarta.
  const extra = { version: null, hub: null, hubEnCurso: null, hubError: null, ly: new Map(), lyEnCurso: new Map(), hist: new Map() };
  function vaciarExtra() {
    extra.version = st.version; extra.hub = null; extra.hubError = null; extra.ly.clear(); extra.hist.clear();
  }

  async function refrescar() {
    const v = await consolidador.leer('versiones');
    if (!v.ok) throw Object.assign(new Error(v.error), { status: v.code });
    if (!v.data) throw Object.assign(new Error('La tabla del consolidador no está publicada (o no hay permiso): revisar APP_SECRETS.CONSOLIDADOR_DATASET'), { status: 503 });
    st.revisadoEn = now();
    if (st.canon && now() - st.fxLeidoEn >= FX_CHECK_MS) await cargarFx(true);
    // (si el actuals del Managerial había fallado, se reintenta aunque la versión sea la misma)
    if (st.canon && !st.errorMgr && !st.errorHub && v.data.version === st.version && v.data.publicado_en === st.publicadoEn) return;
    const c = await consolidador.leer('cubo', { years: [FY, LY] });
    if (!c.ok) throw Object.assign(new Error(c.error), { status: c.code });
    const { canon, sinMapear } = buildCanonicals(c.data, { ultimoCerrado, lrrHasta, ajustes });
    // Actuals con N1 a N5 para el P&L Managerial. Si esta consulta falla NO se tumba el P&L Accounting (que ya está en producción para todos):
    // queda el error en el estado y solo el Managerial responde con el motivo (gas-extras/pnl-managerial-consolidador.js).
    let mgr = null; let errorMgr = null;
    try {
      const cm = await consolidador.leer('cubo_mgr', { years: [FY] });
      if (!cm.ok) throw new Error(cm.error);
      mgr = buildManagerialActuals(cm.data, { ultimoCerrado, ajustes });
    } catch (e) { errorMgr = e.message || String(e); log({ level: 'error', msg: 'pnl-fuente: no se pudo armar el actuals del Managerial', error: errorMgr }); }
    // Las 7 series del Hub (con B2C, N1/N3/N5 y la vista gestional). Mismo criterio: si falla, solo el Hub responde con el motivo.
    let hub = null; let errorHub = null;
    try {
      const ch = await consolidador.leer('cubo_hub', { years: [FY, LY] });
      if (!ch.ok) throw new Error(ch.error);
      hub = buildHubCanonicals(ch.data, { ultimoCerrado, lrrHasta, ajustes });
    } catch (e) { errorHub = e.message || String(e); log({ level: 'error', msg: 'pnl-fuente: no se pudieron armar las series del Hub', error: errorHub }); }
    await cargarFx(false);
    const cambio = st.canon !== null;
    st.mgr = mgr ? mgr.canon : null; st.errorMgr = errorMgr; st.sinMapearMgr = mgr ? mgr.sinMapear : null;
    st.hub = hub ? hub.canon : null; st.errorHub = errorHub; st.sinMapearHub = hub ? hub.sinMapear : null;
    st.tieneColumnaVersion = c.data.tieneColumnaVersion === undefined ? null : !!c.data.tieneColumnaVersion;
    st.canon = canon; st.sinMapear = sinMapear; st.version = v.data.version; st.publicadoEn = v.data.publicado_en; st.construidoEn = now();
    st.filas = Object.fromEntries(Object.entries(canon).map(([k, j]) => [k, j.rows.length]));
    vaciarExtra();   // versión nueva: lo cargado al pedirlo se vuelve a leer la próxima vez
    log({ level: 'info', msg: 'pnl-fuente: canónicos armados desde el consolidador', version: st.version, publicadoEn: st.publicadoEn, ultimoCerrado, lrrHasta });
    if (cambio) onChange(st.version);
  }

  // Tipos de cambio para el organic (gas-extras/fx-consolidador.js). Si fallan NO se tumba el P&L: el organic responde con el motivo.
  async function cargarFx(avisar) {
    st.fxLeidoEn = now();
    try {
      const r = await consolidador.leer('fx');
      if (!r.ok) throw new Error(r.error);
      const antes = st.fxVersion;
      st.fx = fxParaOrganic(r.data.rows, { ultimoCerrado, lrrHasta, actHasta: fxActHasta }).fx; st.errorFx = null; st.fxVersion = r.data.version;
      if (avisar && antes !== null && antes !== st.fxVersion) onChange(st.version);
    } catch (e) { st.errorFx = e.message || String(e); log({ level: 'error', msg: 'pnl-fuente: no se pudo leer el FX del consolidador', error: st.errorFx }); }
  }

  /** Espera a que haya datos frescos. Lanza (status 503) si no se pudo armar: no hay respaldo en Drive. */
  async function listo() {
    if (st.canon && now() - st.revisadoEn < CHECK_MS) return;
    if (!enCurso) {
      enCurso = refrescar().then(() => { st.error = null; }, (e) => { st.error = e.message || String(e); if (!st.canon) throw e; })
        .finally(() => { enCurso = null; });
    }
    try { await enCurso; } catch (e) {
      log({ level: 'error', msg: 'pnl-fuente: no se pudo leer el consolidador', error: e.message || String(e) });
      throw Object.assign(new Error(`P&L desde el consolidador: ${e.message || e}`), { status: 503 });
    }
  }

  /**
   * Una serie canónica para los scripts Python (OKR, FCA, flow_oc, organic), con el MISMO formato y vocabulario que los JSON de Drive que
   * leían antes (ver /ingest/canon en index.js). Es la del Hub: trae también N1, N2, N3, N5 y la vista gestional.
   * 'ac' (actuals cerrados) no se guarda aparte: es el baseline (ACT del FY27) hasta el último mes cerrado, igual que en buildCanonicals.
   * @returns {{meta:object, cols:string[], rows:any[][]}|null} null si no hay datos de esa serie
   */
  function serie(key) {
    if (/^fy\d\d$/.test(key)) {   // histórico: antes, await historicoHub(). Un año que la tabla no trae va vacío (como antes del pedido #397)
      if (!extra.hub || extra.version !== st.version) return null;
      return extra.hub[key] || { meta: { concepto: key, fuente: 'sin datos en la tabla', fechas: [], filas: 0 }, cols: (st.hub && st.hub.bl && st.hub.bl.cols) || [], rows: [] };
    }
    if (!st.hub) return null;
    if (key !== 'ac') return st.hub[key] || null;
    const bl = st.hub.bl;
    if (!bl) return null;
    const iF = bl.cols.indexOf('Fecha');
    const rows = bl.rows.filter((r) => r[iF] <= ultimoCerrado);
    const fechas = [...new Set(rows.map((r) => r[iF]))].sort();
    return { meta: { ...bl.meta, concepto: 'ac', fechas, filas: rows.length }, cols: bl.cols, rows };
  }

  /** Arma (una vez por versión) las series 'fyNN' de los años anteriores al LY, sin producto. Si falla, queda el error y las series vacías. */
  async function historicoHub() {
    await listo();
    if (extra.version !== st.version) vaciarExtra();
    if (extra.hub || extra.hubError) return extra.hub;
    if (!extra.hubEnCurso) {
      const anios = Array.from({ length: ANIOS_ATRAS }, (_, i) => fyMas(LY, -(i + 1)));
      extra.hubEnCurso = (async () => {
        try {
          const r = await consolidador.leer('cubo_hub', { years: anios, scenarios: ['ACT'], sin_producto: true });
          if (!r.ok) throw new Error(r.error);
          extra.hub = buildHubHistorico(r.data, { ultimoCerrado }).canon;
        } catch (e) { extra.hubError = e.message || String(e); log({ level: 'error', msg: 'pnl-fuente: no se pudo armar el histórico', error: extra.hubError }); }
      })().finally(() => { extra.hubEnCurso = null; });
    }
    await extra.hubEnCurso;
    return extra.hub;
  }

  /** El ACT de un año anterior al LY con formato de LY (fechas corridas), para los goals LY-2 / LY-3 del Accounting. */
  async function lyAnterior(anio) {
    if (!/^FY\d\d$/.test(anio || '') || anio >= LY) throw Object.assign(new Error(`Año inválido para LY anterior: ${anio}`), { status: 400 });
    await listo();
    if (extra.version !== st.version) vaciarExtra();
    if (extra.ly.has(anio)) return extra.ly.get(anio);
    if (!extra.lyEnCurso.has(anio)) {
      extra.lyEnCurso.set(anio, (async () => {
        const r = await consolidador.leer('cubo', { years: [anio], scenarios: ['ACT'] });
        if (!r.ok) throw Object.assign(new Error(r.error), { status: r.code });
        const j = buildLyAnterior(r.data, anio, ultimoCerrado).canon;
        while (extra.ly.size >= LY_ANT_MAX) extra.ly.delete(extra.ly.keys().next().value);
        extra.ly.set(anio, j);
        return j;
      })().finally(() => extra.lyEnCurso.delete(anio)));
    }
    return extra.lyEnCurso.get(anio);
  }

  /** Consulta sumada bajo demanda (cualquier año, versión, escenario y medida del pedido). Guarda las últimas HIST_MAX por versión. */
  async function historia(pedido) {
    await listo();
    if (extra.version !== st.version) vaciarExtra();
    const key = JSON.stringify(pedido);
    if (extra.hist.has(key)) { const v = extra.hist.get(key); extra.hist.delete(key); extra.hist.set(key, v); return v; }
    const r = await consolidador.leer('historia', pedido);
    if (!r.ok) throw Object.assign(new Error(r.error), { status: r.code === 502 && /ValueError/.test(r.error) ? 400 : r.code });
    if (r.data.rows.length > HIST_MAX_FILAS) throw Object.assign(new Error(`La consulta trae ${r.data.rows.length} filas: agrupá por menos columnas o filtrá más`), { status: 400 });
    while (extra.hist.size >= HIST_MAX) extra.hist.delete(extra.hist.keys().next().value);
    extra.hist.set(key, r.data);
    return r.data;
  }

  /** Lo que pide el código GAS cuando necesita algo que no está en memoria (error NecesitaConsolidador, ver index.js). */
  async function cargar(pedido) {
    if (pedido && pedido.ly) return lyAnterior(pedido.ly);
    if (pedido && pedido.historico) return historicoHub();
    throw Object.assign(new Error('Pedido al consolidador desconocido'), { status: 400 });
  }

  function filasDe(obj) { return obj ? Object.fromEntries(Object.entries(obj).map(([k, j]) => [k, j.rows.length])) : {}; }

  return {
    ultimoCerrado,
    lrrHasta,
    anios: { fy: FY, ly: LY },
    serie,
    listo,
    historicoHub,
    lyAnterior,
    historia,
    cargar,
    /** Lo que ve el código GAS (sincrónico): null mientras no haya datos. `modificado` cambia con cada versión publicada. */
    canon: () => (st.canon ? { canon: st.canon, modificado: Date.parse(st.publicadoEn) || st.construidoEn, actualsMgr: st.mgr, errorMgr: st.errorMgr, hub: st.hub, errorHub: st.errorHub, fx: st.fx, errorFx: st.errorFx, fxVersion: st.fxVersion,
      anios: { fy: FY, ly: LY }, lyAnterior: (anio) => (extra.version === st.version && extra.ly.get(anio)) || null } : null),
    estado: () => ({ tieneColumnaVersion: st.tieneColumnaVersion,
      advertencia: st.tieneColumnaVersion === false ? 'La tabla no abre la columna version: si el pedido incluye varias versiones (AS REPORTED, BIMO, PPA) sus montos se suman entre sí.' : null,
      listo: !!st.canon, ultimoCerrado, lrrHasta, version: st.version, publicadoEn: st.publicadoEn,
      construidoEn: st.construidoEn ? new Date(st.construidoEn).toISOString() : null, error: st.error, filas: st.filas, sinMapear: st.sinMapear,
      managerial: { listo: !!st.mgr, error: st.errorMgr, filas: st.mgr ? st.mgr.rows.length : 0, sinMapear: st.sinMapearMgr },
      fx: { listo: !!st.fx, error: st.errorFx, version: st.fxVersion, claves: st.fx ? Object.fromEntries(Object.entries(st.fx).map(([k, m]) => [k, Object.keys(m).length])) : {} },
      hub: { listo: !!st.hub, error: st.errorHub, filas: st.hub ? Object.fromEntries(Object.entries(st.hub).map(([k, j]) => [k, j.rows.length])) : {}, sinMapear: st.sinMapearHub },
      nucleo: { anios: [FY, LY], version: 'AS REPORTED' },
      bajoDemanda: { historico: { cargado: !!extra.hub, error: extra.hubError, filas: filasDe(extra.hub) },
        lyAnterior: Object.fromEntries([...extra.ly].map(([a, j]) => [a, j.rows.length])),
        consultas: { guardadas: extra.hist.size, max: HIST_MAX, filas: [...extra.hist.values()].reduce((n, d) => n + d.rows.length, 0) } } }),
  };
}

module.exports = { createPnlFuente, ULTIMO_CERRADO_DEFAULT };
