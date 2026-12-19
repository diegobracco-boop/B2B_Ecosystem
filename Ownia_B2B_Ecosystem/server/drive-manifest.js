// Lista de archivos de Drive que lee cada módulo (drive-manifest.json). La usan:
//  - /ingest: solo acepta subir archivos de esta lista, de módulos servidos en Ownia;
//  - mirror/ownia_mirror.py: qué copiar de Drive;
//  - test/manifest.test.js: que coincida con los *_FILE_ID / *_FOLDER_ID del código GAS.
const fs = require('fs');
const path = require('path');

const MANIFEST_PATH = path.join(__dirname, 'drive-manifest.json');

function loadManifest() {
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
}

/** { files: Set<id> (archivos + Sheets), folders: Set<"folderId/nombre"> } de los módulos con ownia: true. */
function ingestAllowlist(modules, manifest = loadManifest()) {
  const files = new Set();
  const folders = new Set();
  for (const m of modules.filter((x) => x.ownia)) {
    const spec = manifest.modules[m.slug];
    if (!spec) continue;
    // Las Google Sheets (sheets) se espejan exportadas a .xlsx con su mismo id.
    for (const id of [...Object.keys(spec.files || {}), ...Object.keys(spec.sheets || {})]) files.add(id);
    for (const [folder, names] of Object.entries(spec.folders || {})) for (const n of names) folders.add(`${folder}/${n}`);
  }
  // Archivos que viven solo en Ownia (no en Drive, p.ej. el detalle de Fixed Cost): se suben por /ingest y el mirror no los toca.
  for (const id of Object.keys(manifest.ownia_only || {})) files.add(id);
  return { files, folders };
}

module.exports = { loadManifest, ingestAllowlist, MANIFEST_PATH };
