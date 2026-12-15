// Obtiene el refresh token de Gmail (alcance gmail.send) para el mail semanal del Resumen (server/mail-semanal.js).
// Se corre una sola vez, en tu PC, con la cuenta desde la que va a salir el mail:
//   GMAIL_CLIENT_ID=... GMAIL_CLIENT_SECRET=... node scripts/gmail-token.js [archivo-de-salida]
// El cliente OAuth tiene que ser de tipo "Aplicación de escritorio" (o web con http://127.0.0.1:8765/ como redirect) en un
// proyecto de Google Cloud con la Gmail API habilitada. Abre el link, aceptás el permiso y el refresh token se guarda
// en el archivo (por defecto credenciales/gmail_refresh_token.txt, gitignoreado): NO se imprime en pantalla.
// Después se carga como secreto de la app: manage_app_secrets → GMAIL_REFRESH_TOKEN (y GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET).
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const id = process.env.GMAIL_CLIENT_ID, secret = process.env.GMAIL_CLIENT_SECRET;
if (!id || !secret) { console.error('Falta GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET en el entorno.'); process.exit(1); }
const out = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'credenciales', 'gmail_refresh_token.txt'));
const PORT = 8765, redirect = `http://127.0.0.1:${PORT}/`, state = crypto.randomBytes(16).toString('hex');

const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  client_id: id, redirect_uri: redirect, response_type: 'code', scope: 'https://www.googleapis.com/auth/gmail.send',
  access_type: 'offline', prompt: 'consent', state,
});

const server = http.createServer(async (req, res) => {
  const q = new URL(req.url, redirect).searchParams;
  if (!q.get('code') && !q.get('error')) { res.writeHead(404); return res.end(); }
  const fin = (code, msg) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }); res.end(msg); setTimeout(() => server.close(() => process.exit(code === 200 ? 0 : 1)), 200); };
  if (q.get('state') !== state) return fin(400, 'State inválido.');
  if (q.get('error')) return fin(400, 'Google devolvió: ' + q.get('error'));
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: q.get('code'), client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code' }) });
    const j = await r.json();
    if (!j.refresh_token) { console.error('Google no devolvió refresh_token:', j.error || 'sin error', j.error_description || ''); return fin(500, 'No se obtuvo el refresh token (mirá la terminal).'); }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, j.refresh_token, { mode: 0o600 });
    console.log('Listo: refresh token guardado en', out);
    return fin(200, 'Listo, ya podés cerrar esta pestaña.');
  } catch (e) { console.error(e.message); return fin(500, 'Falló el intercambio (mirá la terminal).'); }
});
server.listen(PORT, '127.0.0.1', () => console.log('Abrí este link con la cuenta que va a mandar el mail:\n\n' + url + '\n'));
