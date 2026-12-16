// "HTML WORLD" (2026-12-16): el tablero ejecutivo B2B · canal HTML (React + Vite, código en html-world/) servido desde el ecosystem.
// El build estático vive en public/html-world (npm run build:html-world). El server inyecta el base path (window.__HW_BASE__) en el
// index.html, sirve los assets y hace de proxy de Toqan con la key del servidor (TOQAN_API_KEY; nunca llega al navegador).
// La data sale de GET <base>/html-world/data (server/html-world-data.js), armada con las mismas fuentes que el resto del ecosystem.
const fs = require('fs');
const path = require('path');
const https = require('https');

const MIME = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.map': 'application/json' };

function distDir(appRoot) { return path.join(appRoot, 'public', 'html-world'); }

function indexHtml(appRoot, basePath) {
  const file = path.join(distDir(appRoot), 'index.html');
  if (!fs.existsSync(file)) return null;
  const base = `${basePath}/html-world`;
  const inject = `<script>window.__HW_BASE__=${JSON.stringify(base)};</script>`;
  return fs.readFileSync(file, 'utf8').replace('<head>', `<head>\n    ${inject}`).replace(/(src|href)="\.\/(assets\/)/g, `$1="${base}/$2`);
}

// Devuelve { status, headers, body } para un archivo estático dentro del build (sin salir de la carpeta).
function asset(appRoot, rel) {
  const root = distDir(appRoot);
  const file = path.resolve(root, rel);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
  const hashed = /^assets\//.test(rel);
  return { status: 200, headers: { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'public, max-age=3600' }, body: fs.readFileSync(file) };
}

// ── Proxy a Toqan ────────────────────────────────────────────────────────────────────────────────────────────
// Reenvía /html-world/toqan-api/<endpoint> a https://api.toqan.ai/api/<endpoint>. Solo los 3 endpoints que usa el front, con su método;
// la key del usuario (X-Api-Key) tiene prioridad sobre la del servidor. Anti-CSRF: X-Requested-With: html-world (el front lo manda en
// todos sus fetch a toqan-api) + same-origin; rate limit por usuario; timeout al upstream.
const TOQAN_ENDPOINTS = { create_conversation: 'POST', continue_conversation: 'POST', get_answer: 'GET' };
const TOQAN_ID = /^[A-Za-z0-9_.-]{1,128}$/;
const TOQAN_TIMEOUT_MS = 60 * 1000;
const TOQAN_BODY_MAX = 256 * 1024;
const TOQAN_REQUESTED_WITH = 'html-world';

// Valida método + endpoint + query. Devuelve null si está bien o { status, error }.
function validarToqan(method, rest, search) {
  const esperado = Object.prototype.hasOwnProperty.call(TOQAN_ENDPOINTS, rest) ? TOQAN_ENDPOINTS[rest] : null;
  if (!esperado) return { status: 404, error: 'Endpoint de Toqan no permitido' };
  if (method !== esperado) return { status: 405, error: 'Método no permitido' };
  const qs = String(search || '');
  if (rest !== 'get_answer') return qs ? { status: 400, error: 'Query no permitida' } : null;
  if (qs[0] !== '?') return { status: 400, error: 'Faltan conversation_id y request_id' };
  const p = new URLSearchParams(qs.slice(1));
  const keys = [...p.keys()].sort().join(',');
  if (keys !== 'conversation_id,request_id') return { status: 400, error: 'Query inválida' };
  if (!TOQAN_ID.test(p.get('conversation_id')) || !TOQAN_ID.test(p.get('request_id'))) return { status: 400, error: 'Query inválida' };
  return null;
}

// Ventana deslizante en memoria: permite(user) → true/false.
function crearLimitador(max, ventanaMs, now = Date.now) {
  const hits = new Map();
  return (user) => {
    const t = now(), k = String(user || '?');
    const arr = (hits.get(k) || []).filter((x) => t - x < ventanaMs);
    if (arr.length >= max) { hits.set(k, arr); return false; }
    arr.push(t); hits.set(k, arr);
    if (hits.size > 500) for (const [u, a] of hits) if (!a.length || t - a[a.length - 1] >= ventanaMs) hits.delete(u);
    return true;
  };
}
// create/continue: ~20 por minuto. get_answer (polling cada 1-5 s mientras Toqan piensa): holgado, ~120 por minuto.
const limitaEscritura = crearLimitador(20, 60 * 1000);
const limitaPolling = crearLimitador(120, 60 * 1000);

function toqanError(res, status, error, resolve) {
  if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error }));
  resolve();
}

function toqanProxy(req, res, rest, search, serverKey, readBody, user, limiters = {}) {
  return new Promise((resolve) => {
    const bad = validarToqan(req.method, rest, search);
    if (bad) return toqanError(res, bad.status, bad.error, resolve);
    const site = req.headers['sec-fetch-site'];
    if (req.headers['x-requested-with'] !== TOQAN_REQUESTED_WITH || (site && site !== 'same-origin')) return toqanError(res, 403, 'Llamada rechazada', resolve);
    const permite = rest === 'get_answer' ? (limiters.polling || limitaPolling) : (limiters.escritura || limitaEscritura);
    if (!permite(user)) return toqanError(res, 429, 'Demasiadas consultas a Toqan: esperá un momento.', resolve);
    const key = String(req.headers['x-api-key'] || serverKey || '').trim();
    if (key && !/^[\x21-\x7e]{1,512}$/.test(key)) return toqanError(res, 400, 'X-Api-Key inválida', resolve);
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (key) headers['X-Api-Key'] = key;
    const go = (body) => {
      let timer;
      let r;
      try {
        r = https.request({ hostname: 'api.toqan.ai', path: '/api/' + rest + (rest === 'get_answer' ? search : ''), method: req.method, headers }, (up) => {
          res.writeHead(up.statusCode || 502, { 'Content-Type': up.headers['content-type'] || 'application/json', 'Cache-Control': 'no-store' });
          up.pipe(res);
          up.on('end', () => { clearTimeout(timer); resolve(); });
          up.on('error', () => { clearTimeout(timer); res.end(); resolve(); });
        });
      } catch (e) { return toqanError(res, 502, 'Toqan no responde', resolve); }
      timer = setTimeout(() => r.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })), TOQAN_TIMEOUT_MS);
      r.on('error', (e) => { clearTimeout(timer); toqanError(res, e && e.code === 'ETIMEDOUT' ? 504 : 502, e && e.code === 'ETIMEDOUT' ? 'Toqan no respondió a tiempo' : 'Toqan no responde', resolve); });
      res.on('close', () => { clearTimeout(timer); if (!r.destroyed && !res.writableEnded) r.destroy(); });
      if (body) r.write(body);
      r.end();
    };
    if (req.method === 'GET') return go(null);
    readBody(req, TOQAN_BODY_MAX).then(go, () => toqanError(res, 413, 'Pedido demasiado grande', resolve));
  });
}

module.exports = { indexHtml, asset, toqanProxy, distDir, validarToqan, crearLimitador, TOQAN_REQUESTED_WITH };
