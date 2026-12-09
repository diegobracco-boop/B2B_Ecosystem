'use strict';
// Fuente del P&L Accounting desde el consolidador, lista para el código GAS: mantiene EN MEMORIA los 8 JSON canónicos
// armados desde la tabla compartido.app_b2b_ecosystem (pnl-consolidador.js). El código GAS es sincrónico y la lectura de la
// base no lo es, así que acá se refresca por afuera: `listo()` espera a que haya datos antes de atender un pedido y `canon()`
// se lee sin esperar desde adentro del módulo (gas-extras/pnl-accounting-consolidador.js).
//
// - Se revisa la versión publicada como mucho cada CHECK_MS (la consulta es chica); si cambió, se rearma (unos 10 s).
// - Si cambia la versión, `onChange` avisa para que se invalide el módulo y sus caches (igual que cuando cambia un archivo de Drive).
// - Sin datos o con error NO se cae a Drive en silencio: el pedido falla con 503 y el motivo.
const { buildCanonicals, buildManagerialActuals, buildHubCanonicals, mesAnterior } = require('./pnl-consolidador');
const { fxParaOrganic } = require('./pnl-fx');
const FX_CHECK_MS = 10 * 60 * 1000;   // la tabla de FX se relee como mucho cada 10 minutos (y cada vez que cambia la del P&L)

const CHECK_MS = 60 * 1000;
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

  async function refrescar() {
    const v = await consolidador.leer('versiones');
    if (!v.ok) throw Object.assign(new Error(v.error), { status: v.code });
    if (!v.data) throw Object.assign(new Error('La tabla del consolidador no está publicada (o no hay permiso): revisar APP_SECRETS.CONSOLIDADOR_DATASET'), { status: 503 });
    st.revisadoEn = now();
    if (st.canon && now() - st.fxLeidoEn >= FX_CHECK_MS) await cargarFx(true);
    // (si el actuals del Managerial había fallado, se reintenta aunque la versión sea la misma)
    if (st.canon && !st.errorMgr && !st.errorHub && v.data.version === st.version && v.data.publicado_en === st.publicadoEn) return;
    const c = await consolidador.leer('cubo');
    if (!c.ok) throw Object.assign(new Error(c.error), { status: c.code });
    const { canon, sinMapear } = buildCanonicals(c.data, { ultimoCerrado, lrrHasta, ajustes });
    // Actuals con N1 a N5 para el P&L Managerial. Si esta consulta falla NO se tumba el P&L Accounting (que ya está en producción para todos):
    // queda el error en el estado y solo el Managerial responde con el motivo (gas-extras/pnl-managerial-consolidador.js).
    let mgr = null; let errorMgr = null;
    try {
      const cm = await consolidador.leer('cubo_mgr');
      if (!cm.ok) throw new Error(cm.error);
      mgr = buildManagerialActuals(cm.data, { ultimoCerrado, ajustes });
    } catch (e) { errorMgr = e.message || String(e); log({ level: 'error', msg: 'pnl-fuente: no se pudo armar el actuals del Managerial', error: errorMgr }); }
    // Las 7 series del Hub (con B2C, N1/N3/N5 y la vista gestional). Mismo criterio: si falla, solo el Hub responde con el motivo.
    let hub = null; let errorHub = null;
    try {
      const ch = await consolidador.leer('cubo_hub');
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
    if (!st.hub) return null;
    if (key !== 'ac') return st.hub[key] || null;
    const bl = st.hub.bl;
    if (!bl) return null;
    const iF = bl.cols.indexOf('Fecha');
    const rows = bl.rows.filter((r) => r[iF] <= ultimoCerrado);
    const fechas = [...new Set(rows.map((r) => r[iF]))].sort();
    return { meta: { ...bl.meta, concepto: 'ac', fechas, filas: rows.length }, cols: bl.cols, rows };
  }

  return {
    ultimoCerrado,
    lrrHasta,
    serie,
    listo,
    /** Lo que ve el código GAS (sincrónico): null mientras no haya datos. `modificado` cambia con cada versión publicada. */
    canon: () => (st.canon ? { canon: st.canon, modificado: Date.parse(st.publicadoEn) || st.construidoEn, actualsMgr: st.mgr, errorMgr: st.errorMgr, hub: st.hub, errorHub: st.errorHub, fx: st.fx, errorFx: st.errorFx, fxVersion: st.fxVersion } : null),
    estado: () => ({ tieneColumnaVersion: st.tieneColumnaVersion,
      advertencia: st.tieneColumnaVersion === false ? 'La tabla no abre la columna version: si el pedido incluye varias versiones (AS REPORTED, BIMO, PPA) sus montos se suman entre sí.' : null,
      listo: !!st.canon, ultimoCerrado, lrrHasta, version: st.version, publicadoEn: st.publicadoEn,
      construidoEn: st.construidoEn ? new Date(st.construidoEn).toISOString() : null, error: st.error, filas: st.filas, sinMapear: st.sinMapear,
      managerial: { listo: !!st.mgr, error: st.errorMgr, filas: st.mgr ? st.mgr.rows.length : 0, sinMapear: st.sinMapearMgr },
      fx: { listo: !!st.fx, error: st.errorFx, version: st.fxVersion, claves: st.fx ? Object.fromEntries(Object.entries(st.fx).map(([k, m]) => [k, Object.keys(m).length])) : {} },
      hub: { listo: !!st.hub, error: st.errorHub, filas: st.hub ? Object.fromEntries(Object.entries(st.hub).map(([k, j]) => [k, j.rows.length])) : {}, sinMapear: st.sinMapearHub } }),
  };
}

module.exports = { createPnlFuente, ULTIMO_CERRADO_DEFAULT };
