// Subida de las capturas semanales (capturas-job.js) a Drive, con la API REST v3 y el token de clasp de "Actualizar reales"
// (DRIVE_CLIENT_ID / DRIVE_CLIENT_SECRET / DRIVE_REFRESH_TOKEN; scope drive.file, el mismo con el que los pipelines suben a Drive desde acá).
// Busca o crea la subcarpeta del día dentro de la carpeta padre y sube cada PNG; si ya hay uno con el mismo nombre en esa subcarpeta
// (otra corrida del mismo día), lo reemplaza en vez de duplicarlo.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const ALL = 'supportsAllDrives=true';

async function accessToken(secrets, fetchFn) {
  if (!secrets.DRIVE_CLIENT_ID || !secrets.DRIVE_CLIENT_SECRET || !secrets.DRIVE_REFRESH_TOKEN) {
    throw new Error('Faltan las credenciales de Drive en la app (DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET, DRIVE_REFRESH_TOKEN).');
  }
  const r = await fetchFn(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: secrets.DRIVE_CLIENT_ID, client_secret: secrets.DRIVE_CLIENT_SECRET, refresh_token: secrets.DRIVE_REFRESH_TOKEN, grant_type: 'refresh_token' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('Google no dio un access token (' + (j.error_description || j.error || r.status) + ').');
  return j.access_token;
}

const qStr = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

// El cliente OAuth de clasp comparte cupo por minuto ("Total Query Cost"): ante 429 / 403 de cupo se espera y se reintenta.
const ESPERAS_MS = [20000, 40000, 60000];
const esCupo = (status, msg) => status === 429 || (status === 403 && /quota|rate ?limit/i.test(msg || ''));

async function call(fetchFn, token, url, init = {}, esperas = ESPERAS_MS, dormir = (ms) => new Promise((ok) => setTimeout(ok, ms))) {
  for (let i = 0; ; i++) {
    const r = await fetchFn(url, { ...init, headers: { ...(init.headers || {}), Authorization: 'Bearer ' + token } });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const msg = (j.error && j.error.message) || 'sin detalle';
    if (esCupo(r.status, msg) && i < esperas.length) { await dormir(esperas[i]); continue; }
    throw new Error(`Drive respondió ${r.status}: ${msg}`);
  }
}

async function buscar(fetchFn, token, parent, name, mime) {
  const q = `${qStr(parent)} in parents and name = ${qStr(name)} and trashed = false` + (mime ? ` and mimeType = ${qStr(mime)}` : '');
  const url = `${FILES}?${ALL}&includeItemsFromAllDrives=true&fields=files(id,name)&q=${encodeURIComponent(q)}`;
  const j = await call(fetchFn, token, url);
  return (j.files || [])[0] || null;
}

function multipart(meta, data, mime) {
  const boundary = 'capturas' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  return { body, type: `multipart/related; boundary=${boundary}` };
}

/**
 * @param {object} o { secrets, carpetaPadre, nombreCarpeta, archivos: [{ nombre, data: Buffer }], fetchFn }
 * @returns {Promise<{ carpetaId, carpetaUrl, archivos: [{ nombre, id }] }>}
 */
async function raizPropia(fetchFn, token, nombre, compartir) {
  const prev = await buscar(fetchFn, token, 'root', nombre, FOLDER);
  if (prev) return prev.id;
  const f = await call(fetchFn, token, `${FILES}?${ALL}&fields=id`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nombre, mimeType: FOLDER }),
  });
  for (const email of compartir || []) {
    await call(fetchFn, token, `${FILES}/${f.id}/permissions?${ALL}&sendNotificationEmail=false`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'user', role: 'writer', emailAddress: email }),
    }).catch(() => {});   // un mail que no se puede compartir no frena la subida
  }
  return f.id;
}

async function subirCapturas({ secrets, carpetaPadre, raiz = 'Capturas semanales B2B', compartir = [], nombreCarpeta, archivos, fetchFn = fetch }) {
  const token = await accessToken(secrets || {}, fetchFn);
  if (!carpetaPadre) carpetaPadre = await raizPropia(fetchFn, token, raiz, compartir);
  let carpeta = await buscar(fetchFn, token, carpetaPadre, nombreCarpeta, FOLDER);
  if (!carpeta) {
    carpeta = await call(fetchFn, token, `${FILES}?${ALL}&fields=id`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: nombreCarpeta, mimeType: FOLDER, parents: [carpetaPadre] }),
    });
  }
  // Una sola consulta por los archivos que ya hay en la subcarpeta (antes era una por archivo y agotaba el cupo).
  const q = `${qStr(carpeta.id)} in parents and trashed = false`;
  const ya = await call(fetchFn, token, `${FILES}?${ALL}&includeItemsFromAllDrives=true&pageSize=100&fields=files(id,name)&q=${encodeURIComponent(q)}`);
  const porNombre = new Map((ya.files || []).map((f) => [f.name, f]));
  const out = [];
  for (const a of archivos) {
    const prev = porNombre.get(a.nombre) || null;
    const f = prev
      ? await call(fetchFn, token, `${UPLOAD}/${prev.id}?uploadType=media&${ALL}&fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'image/png' }, body: a.data })
      : await (async () => {
        const mp = multipart({ name: a.nombre, parents: [carpeta.id], mimeType: 'image/png' }, a.data, 'image/png');
        return call(fetchFn, token, `${UPLOAD}?uploadType=multipart&${ALL}&fields=id`, { method: 'POST', headers: { 'Content-Type': mp.type }, body: mp.body });
      })();
    out.push({ nombre: a.nombre, id: f.id });
  }
  return { carpetaId: carpeta.id, carpetaUrl: `https://drive.google.com/drive/folders/${carpeta.id}`, archivos: out };
}

module.exports = { subirCapturas, multipart, call };
