// Menú de mapas estratégicos de Despegar (public/ownia-maps.js): una sola copia del script para todas las páginas del ecosistema.
// Los módulos de Apps Script lo reciben de server/index.js (después de nav.js) y las páginas propias, de shell() en index-page.js.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'ownia-maps.js'), 'utf8');
const version = crypto.createHash('sha1').update(js).digest('hex').slice(0, 10);

/** <script> del menú; `basePath` = BASE_PATH de la app (p. ej. /b2b-ecosystem). */
function tag(basePath) { return `<script src="${basePath}/_gas/maps.js?v=${version}"></script>`; }

module.exports = { js, version, tag };
