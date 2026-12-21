'use strict';
// Comisiones de HTML WORLD sobre Parquet (DuckDB): mismos resultados que consultarComisiones (html-world-comisiones.js, JSON), sin cargar el
// html_world.json de ~35 MB. Archivos que escribe Daily_Dashboard/html_world_sync.py --parquet-dir: hw_agencias_prod.parquet, hw_cartera.parquet y
// hw_meta.parquet (hasta). Sin esos archivos devuelve null y el caller cae al JSON.
const pq = require('./parquet-store');
const { ultimoCerrado } = require('./html-world-comisiones');

const CARRITO = 'Packages General';
const tasa = (c, g) => (g > 0 ? c / g : null);
const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * @param fileStore store de archivos (o null con HTML_WORLD_PARQUET_DIR)
 * @param f { pais, producto, componente, agencia, viaje, kam, q } igual que la versión JSON
 */
async function consultarComisionesPq(fileStore, f = {}) {
  const pAp = pq.rutaParquet(fileStore, 'hw_agencias_prod.parquet');
  const pCar = pq.rutaParquet(fileStore, 'hw_cartera.parquet');
  const pMeta = pq.rutaParquet(fileStore, 'hw_meta.parquet');
  if (!pAp || !pCar || !pMeta) return null;

  const meta = (await pq.consultar(`SELECT CAST(hasta AS VARCHAR) AS hasta FROM read_parquet(${pq.lit(pMeta)}) LIMIT 1`))[0];
  const cierre = ultimoCerrado(String(meta.hasta));
  const componente = f.componente || null;
  const producto = componente ? CARRITO : (f.producto || null);   // un componente es una cortada del Carrito
  const pais = f.pais && f.pais !== 'Total' ? f.pais : null;
  const agencia = f.agencia || null, kam = f.kam || null;
  const viaje = f.viaje === 'Nac' || f.viaje === 'Int' ? f.viaje : null;

  // CTE base: país, agencia, viaje y mes cerrado, con KAM / nombre de la cartera. Los parámetros van en el mismo orden en todas las consultas.
  const baseParams = [cierre];
  const baseWhere = ['a.mes <= $1'];
  const addBase = (cond, v) => { baseParams.push(v); baseWhere.push(cond.replace('?', '$' + baseParams.length)); };
  if (pais) addBase('a.pais = ?', pais);
  if (agencia) addBase('a.agency_code = ?', agencia);
  if (viaje) addBase('a.viaje = ?', viaje);
  const base = `b AS (SELECT a.*, COALESCE(c.kam, 'SIN KAM') AS kam, COALESCE(c.agency_name, a.agency_code) AS nombre, c.grupo AS grupo, -a.comision AS com
      FROM read_parquet(${pq.lit(pAp)}) a LEFT JOIN read_parquet(${pq.lit(pCar)}) c USING (agency_code) WHERE ${baseWhere.join(' AND ')})`;

  // Filtros encadenados, en el mismo orden que la versión JSON: el KAM, el producto y el componente no restringen sus propias opciones.
  const run = (sql, extra) => {
    const p = [...baseParams]; const w = [];
    for (const [c, v] of extra) { p.push(v); w.push(c.replace('?', '$' + p.length)); }
    return pq.consultar(sql.replace('@W', w.length ? ' WHERE ' + w.join(' AND ') : ''), p);
  };
  const kamF = kam ? [['kam = ?', kam]] : [];
  const prodF = producto ? [['producto = ?', producto]] : [];
  const compF = componente ? [['componente = ?', componente]] : [];
  const F4 = [...kamF, ...prodF, ...compF];

  const [opKam, opProd, comps, tot, mens, porProd, top, buscadas] = await Promise.all([
    run(`WITH ${base} SELECT kam AS k, SUM(com) AS c FROM b GROUP BY 1 ORDER BY c DESC, k`, []),
    run(`WITH ${base} SELECT producto AS k, SUM(com) AS c FROM b@W GROUP BY 1 ORDER BY c DESC, k`, kamF),
    // componentes: solo del Carrito; si se pidió otro producto, ninguno
    run(`WITH ${base} SELECT componente AS k, SUM(com) AS c, SUM(gb) AS gb FROM b@W GROUP BY 1 ORDER BY c DESC, k`,
      producto && producto !== CARRITO ? [...kamF, ['producto = ?', '__ninguno__']] : [...kamF, ['producto = ?', CARRITO]]),
    run(`WITH ${base} SELECT SUM(com) AS com, SUM(gb) AS gb, SUM(nr) AS nr FROM b@W`, F4),
    run(`WITH ${base} SELECT mes, SUM(com) AS com, SUM(gb) AS gb FROM b@W GROUP BY 1 ORDER BY 1`, F4),
    run(`WITH ${base} SELECT producto AS k, SUM(com) AS com, SUM(gb) AS gb FROM b@W GROUP BY 1 ORDER BY com DESC, k`, F4),
    run(`WITH ${base}, t AS (SELECT agency_code AS code, ANY_VALUE(nombre) AS name, ANY_VALUE(grupo) AS grupo, ANY_VALUE(kam) AS kam,
            STRING_AGG(DISTINCT pais, ' / ') AS pais, SUM(com) AS com, SUM(gb) AS gb FROM b@W GROUP BY 1)
         SELECT *, (SELECT COUNT(*) FROM t WHERE com > 0) AS n_com FROM t ORDER BY com DESC, code LIMIT 60`, F4),
    f.q ? run(`WITH ${base}, t AS (SELECT agency_code AS code, ANY_VALUE(nombre) AS name, SUM(com) AS com FROM b@W GROUP BY 1)
         SELECT code, name, com FROM t ORDER BY com DESC, code`, F4) : Promise.resolve(null),
  ]);

  const t0 = tot[0] || {};
  const out = {
    disponible: true,
    hasta: meta.hasta, ultimoCerrado: cierre,
    filtros: { pais: pais || 'Total', producto, componente, agencia, viaje, kam },
    conViaje: true,
    opcionesKam: opKam.map((r) => r.k),
    kpis: { comision: t0.com || 0, gb: t0.gb || 0, nr: t0.nr || 0, tasa: tasa(t0.com, t0.gb), agencias: top.length ? top[0].n_com : 0 },
    mensual: mens.map((r) => ({ mes: r.mes, comision: r.com, gb: r.gb, tasa: tasa(r.com, r.gb) })),
    porProducto: porProd.map((r) => ({ producto: r.k, comision: r.com, gb: r.gb, tasa: tasa(r.com, r.gb) })),
    opcionesProducto: opProd.map((r) => r.k),
    componentesCarrito: comps.filter((r) => r.k !== '-').map((r) => ({ componente: r.k, comision: r.c, gb: r.gb, tasa: tasa(r.c, r.gb) })),
    topAgencias: top.map((r) => ({ code: r.code, name: r.name || r.code, grupo: r.grupo || null, kam: r.kam || 'SIN KAM', pais: r.pais, comision: r.com, gb: r.gb, tasa: tasa(r.com, r.gb) })),
    nota: 'Comisión = affiliates (en positivo), base reconocimiento, canal HTML, USD nominales, YTD FY27 cerrado. Sin LY: agencias_prod cubre solo FY27.',
  };
  if (buscadas) {   // búsqueda de agencia por nombre / código, sin acentos ni mayúsculas (se filtra en JS: son pocas filas)
    const q = norm(f.q);
    out.agenciasBuscadas = buscadas.filter((a) => norm(a.name).includes(q) || norm(a.code).includes(q)).slice(0, 15)
      .map((a) => ({ code: a.code, name: a.name, comision: a.com }));
  }
  return out;
}

module.exports = { consultarComisionesPq };
