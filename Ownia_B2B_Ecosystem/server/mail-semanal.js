// Mail del "Resumen semanal" (2026-12-14, Gregorio): manda por mail la página de la última semana cerrada (hoy solo B2B2C, sin
// "Para mirar" ni el gráfico) con los mismos números (getResumenSemanal del Daily), sin depender de nadie: lo dispara el reloj de la app (como la
// actualización automática de reales) o el POST /api/resumen-semanal/mail del equipo.
//
// Envío: Gmail API (users.messages.send) con el refresh token de una cuenta, guardado en APP_SECRETS. El mail sale de esa cuenta.
// Secretos (todos opcionales; sin RESUMEN_MAIL_TO o sin credenciales de Gmail no se manda nada):
//   RESUMEN_MAIL_TO         destinatarios, separados por coma
//   GMAIL_REFRESH_TOKEN     refresh token con el alcance gmail.send (scripts/gmail-token.js lo obtiene)
//   GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET   cliente OAuth (si faltan, DRIVE_CLIENT_ID / DRIVE_CLIENT_SECRET)
//   RESUMEN_MAIL_DIA        día de la semana ISO (1 = lunes ... 7 = domingo), por defecto 1
//   RESUMEN_MAIL_HORA       "HH:MM" (hora de Argentina): activa el envío automático. Sin él solo se manda a mano.
// El reloj manda una vez por semana ISO: a la hora (y hasta 2 h después) del día elegido. El marcador de "ya mandé" vive en
// memoria: un redeploy dentro de esa ventana, después del envío, lo repite una vez.
const TZ = 'America/Argentina/Buenos_Aires';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const BIZ_LABEL = { b2b2c: 'B2B2C', api: 'B2B API', html: 'B2B HTML' };
const VENTANA_MIN = 120;
const GRACIA_MS = 5 * 60 * 1000;   // arranque / rolling deploy
const MAX_TO = 10;
const MAX_PAISES = 8;
const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

// ── Números: las mismas reglas que server/resumen-semanal-page.js (la página arma esto en el navegador; un mail no puede correr JS) ──
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const NAME = { Mexico: 'México', Peru: 'Perú', 'Other Countries': 'Otros países', RG: 'Ajuste COI Brasil' };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const z = () => ({ gb: 0, rev: 0, fvm: 0 });
const add = (a, b) => { a.gb += (b && b.gb) || 0; a.rev += (b && b.rev) || 0; a.fvm += (b && b.fvm) || 0; return a; };
const tot = (byPais) => { const t = z(); Object.keys(byPais || {}).forEach((p) => add(t, byPais[p])); return t; };
const pct = (a, b) => (b ? ((a - b) / Math.abs(b)) * 100 : null);   // sobre |b|, como el Daily
const share = (v) => (v.gb ? (v.fvm / v.gb) * 100 : null);
const val = (o, m) => (m === 'sh' ? share(o) : o[m]);
const dlt = (a, b, m) => { const x = val(a, m), y = val(b, m); return x == null || y == null ? null : m === 'sh' ? x - y : pct(x, y); };
function money(v) {
  const a = Math.abs(v), s = v < 0 ? '-$' : '$';
  if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M';
  if (a >= 1e3) return s + Math.round(a / 1e3) + 'K';
  return s + Math.round(a);
}
const fmtM = (m, v) => (v == null || !isFinite(v) ? '—' : m === 'sh' ? v.toFixed(1) + '%' : money(v));
const sgnMoney = (v) => (v > 0 ? '+' : '') + money(v);
const fp = (v, d) => { if (v == null || !isFinite(v)) return '—'; d = d == null ? (Math.abs(v) < 10 ? 1 : 0) : d; return (v > 0 ? '+' : '') + v.toFixed(d) + '%'; };
const fpp = (v) => (v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + 'pp');
const fd = (m, v) => (m === 'sh' ? fpp(v) : fp(v));
// Semáforo: verde ≥ 0, ámbar hasta −5 %, rojo debajo (en pp: 1 pp ≈ 5 %)
const state = (v) => (v == null || !isFinite(v) ? '' : v >= 0 ? 'g' : v >= -5 ? 'a' : 'r');
const cname = (p) => NAME[p] || p;
const MET = { gb: 'Gross Bookings', rev: 'Net Revenues', fvm: 'FVM', sh: 'FVM % GB' };

// Escenarios de un negocio (por país) → totales. Sin organic (curL / curN / l4wL ausentes) se usan los nominales, como la página.
function viewOf(b) {
  const FB = { curL: 'cur', curN: 'cur', l4wL: 'l4w' };
  const by = {}, T = {};
  ['cur', 'bud', 'ly', 'rr', 'l4w', 'l4wLy', 'curL', 'curN', 'l4wL'].forEach((sc) => { by[sc] = b[sc] || b[FB[sc]] || {}; T[sc] = tot(by[sc]); });
  return { by, T };
}

// Titular: la lectura de FVM en una frase → { pre, em, post, s } (em va resaltado)
function headline(T, week) {
  const p = pct(T.cur.fvm, T.bud.fvm), y = pct(T.curL.fvm, T.ly.fvm);
  if (p == null) return { pre: `La semana ${week}, `, em: 'de un vistazo', post: '.', s: '' };
  if (p >= 0) return { pre: 'FVM ', em: `${fp(p, 0)} arriba`, post: ' del Budget.', s: 'g' };
  if (p >= -5) return { pre: 'FVM ', em: 'cerca del Budget', post: y != null && y > 0 ? ' y creciendo vs LY.' : '.', s: 'a' };
  return { pre: 'FVM ', em: fp(p, 0), post: ' vs Budget' + (y != null && y > 0 ? `, pero ${fp(y, 0)} vs LY.` : '.'), s: 'r' };
}

function weekRange(w) {
  const a = w.from.split('-'), c = w.to.split('-');
  return `${+a[2]}${a[1] === c[1] ? '' : ' ' + MES[+a[1] - 1]}–${+c[2]} ${MES[+c[1] - 1]} ${c[0]}`;
}

// ── Piezas HTML (tablas y estilos en línea: Gmail y Outlook no soportan JS, SVG ni grid/flex). Paleta = tema claro de la página. ──
const FONT = "'Poppins','Segoe UI',Helvetica,Arial,sans-serif";
const INK = '#14171c', MUTED = '#6b7280', LINE = '#e6e8ec', SOFT = '#f4f5f7';
const GOOD = '#13803f', WARN = '#a86400', CRIT = '#c5221f', ACT = '#2a78d6';
const CH = { g: ['#e4f2ea', GOOD], a: ['#f7efe2', WARN], r: ['#f9e7e7', CRIT], n: ['#f1f2f4', '#5f6672'] };
const FILL = { g: '#2f9e5f', a: '#e8a23a', r: '#e0534f' };
const TRACK = '#eceef1', TICK = '#2b2f36';
const txtCol = (v) => (v == null || !isFinite(v) ? MUTED : v < 0 ? CRIT : GOOD);

// Degradado del titular (azul → violeta → rosa, como el de la página): Gmail no soporta texto con degradado, va letra por letra.
const STOPS = [[0, [42, 120, 214]], [0.55, [139, 92, 246]], [1, [228, 139, 255]]];
function gradColor(t) {
  const i = t <= STOPS[1][0] ? 0 : 1, [a, ca] = STOPS[i], [b, cb] = STOPS[i + 1], k = (t - a) / (b - a);
  return '#' + ca.map((c, j) => Math.round(c + (cb[j] - c) * k).toString(16).padStart(2, '0')).join('');
}
function gradText(s) {
  const chars = Array.from(s), n = Math.max(1, chars.length - 1);
  return chars.map((ch, i) => (ch === ' ' ? ' ' : `<span style="color:${gradColor(i / n)}">${esc(ch)}</span>`)).join('');
}

const CHIP = 'display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;';
function chipHtml(v, m, neutral) {
  if (v == null || !isFinite(v)) return `<span style="${CHIP}background:${CH.n[0]};color:${CH.n[1]}">—</span>`;
  const [bg, fg] = CH[neutral ? 'n' : state(m === 'sh' ? v * 5 : v)];
  return `<span style="${CHIP}background:${bg};color:${fg}">${v >= 0 ? '↗' : '↘'} ${esc(fd(m, v).replace(/^\+/, ''))}</span>`;
}

// Barra del real (relleno con el color del semáforo) con la marca del Budget, armada con celdas de ancho en %.
function barHtml(c, b, mx, s) {
  const f = Math.min(100, (Math.max(0, c || 0) / mx) * 100), tick = 1.2, t = Math.min(100 - tick, (Math.max(0, b || 0) / mx) * 100), col = FILL[s] || FILL.g;
  const segs = f <= t
    ? [[f, col], [t - f, TRACK], [tick, TICK], [100 - t - tick, TRACK]]
    : [[t, col], [tick, TICK], [Math.max(0, f - t - tick), col], [100 - Math.max(f, t + tick), TRACK]];
  return '<div style="border-radius:999px;overflow:hidden"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse"><tr>' +
    segs.filter((x) => x[0] > 0.05).map(([w, bg]) => `<td width="${w.toFixed(1)}%" bgcolor="${bg}" style="width:${w.toFixed(1)}%;height:8px;font-size:0;line-height:0">&nbsp;</td>`).join('') + '</tr></table></div>';
}

// Sparkline de las últimas semanas: una columna por semana, la última en el azul de la página.
function sparkHtml(trend, m) {
  const tr = (trend || []).filter((w) => w && w.cur);
  if (tr.length < 2) return '';
  const ys = [];
  tr.forEach((w) => { ys.push(val(w.cur, m)); if (w.bud) ys.push(val(w.bud, m)); });
  const clean = ys.filter((y) => y != null && isFinite(y));
  if (!clean.length) return '';
  let lo = Math.min(...clean), hi = Math.max(...clean);
  const pad = (hi - lo) * 0.15 || 1; lo -= pad; hi += pad;
  const H = 34;
  const cells = tr.map((w, i) => {
    const v = val(w.cur, m), h = v == null || !isFinite(v) ? 2 : Math.max(2, Math.round(((v - lo) / (hi - lo)) * H));
    return `<td valign="bottom" height="${H}" style="padding:0 1px;height:${H}px"><div style="height:${h}px;background:${i === tr.length - 1 ? ACT : '#cfe0f8'};border-radius:3px 3px 0 0;font-size:0;line-height:0">&nbsp;</div></td>`;
  }).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;margin:8px 0 6px"><tr>${cells}</tr></table>`;
}

function kpiHtml(m, T, trend, i) {
  const v = val(T.cur, m);
  const foot = (lbl, d) => `<span style="display:inline-block;white-space:nowrap;margin:0 8px 0 0">${lbl} <b style="color:${txtCol(d)}">${esc(fd(m, d))}</b></span>`;
  return `<td width="25%" valign="top" style="padding:${i === 0 ? "0 5px 0 0" : i === 3 ? "0 0 0 5px" : "0 5px"}"><div style="background:#ffffff;border:1px solid ${LINE};border-radius:16px;padding:14px 14px 12px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:12.5px;color:${MUTED}">${MET[m]}</td><td align="right">${chipHtml(dlt(T.cur, T.bud, m), m)}</td></tr></table>` +
    `<div style="font-size:28px;font-weight:600;letter-spacing:-0.03em;line-height:1.1;color:${INK};margin:6px 0 0">${esc(fmtM(m, v))}</div>` +
    sparkHtml(trend, m) +
    `<div style="font-size:11px;line-height:1.7;color:${MUTED}">${foot('LY', dlt(T.curL, T.ly, m))}${foot('L4W', dlt(T.cur, T.l4w, m))}${foot('RR', dlt(T.curN, T.rr, m))}</div></div></td>`;
}

// Países (los 8 con más NR) con FVM y NR: barra = real, marca = Budget, color = semáforo vs Budget; y la fila Total.
function paisesRows(V) {
  const by = V.by;
  const rows = Object.keys(by.cur).concat(Object.keys(by.bud)).filter((p, i, a) => a.indexOf(p) === i && p !== 'RG')
    .map((p) => ({ n: cname(p), c: by.cur[p] || z(), b: by.bud[p] || z() }));
  rows.sort((a, b) => (b.c.rev || 0) - (a.c.rev || 0));
  const more = Math.max(0, rows.length - MAX_PAISES);
  return { rows: rows.slice(0, MAX_PAISES), more };
}

const ALL_BIZ = ['b2b2c', 'api', 'html'];

// Bloque de UN negocio (titular, desvío de FVM, tarjetas GB / NR / FVM / FVM %GB con su sparkline, "Dónde se explica" por país): la misma
// lectura de la página, sin "Para mirar" ni el gráfico grande. null si el negocio no trae datos de la semana.
function lobSection(res, biz) {
  const b = res.biz[biz];
  if (!b || !b.cur || !Object.keys(b.cur).length) return null;
  const V = viewOf(b), T = V.T, lob = BIZ_LABEL[biz] || biz;
  const H = headline(T, res.week.week), dev = T.cur.fvm - T.bud.fvm;
  const { rows, more } = paisesRows(V);
  const MX = { fvm: 0, rev: 0 };
  rows.forEach((r) => ['fvm', 'rev'].forEach((k) => { MX[k] = Math.max(MX[k], r.c[k] || 0, r.b[k] || 0); }));
  ['fvm', 'rev'].forEach((k) => { MX[k] = MX[k] * 1.04 || 1; });

  // Texto plano (para clientes sin HTML)
  const text = [`${lob} · ${H.pre}${H.em}${H.post}`, `Desvío de FVM vs Budget: ${sgnMoney(dev)} (${fp(pct(T.cur.fvm, T.bud.fvm))})`, ''];
  for (const m of ['gb', 'rev', 'fvm', 'sh']) {
    text.push(`${MET[m]}: ${fmtM(m, val(T.cur, m))} (${fd(m, dlt(T.cur, T.bud, m))} vs Budget) · LY ${fd(m, dlt(T.curL, T.ly, m))} · L4W ${fd(m, dlt(T.cur, T.l4w, m))} · RR ${fd(m, dlt(T.curN, T.rr, m))}`);
  }
  text.push('', 'Dónde se explica (FVM y NR por país, vs Budget)');
  rows.forEach((r) => text.push(`  ${r.n}: FVM ${money(r.c.fvm)} (${fp(pct(r.c.fvm, r.b.fvm))}) · NR ${money(r.c.rev)} (${fp(pct(r.c.rev, r.b.rev))})`));
  if (more) text.push(`  y ${more} más en la página`);
  text.push(`  Total: FVM ${money(T.cur.fvm)} de ${money(T.bud.fvm)} de Budget · NR ${money(T.cur.rev)} de ${money(T.bud.rev)} de Budget`);

  // Tabla de países: [nombre | FVM: barra, valor, chip | NR: barra, valor, chip]. El chip va pegado al valor, como en la página.
  const cell = `padding:9px 4px;border-top:1px solid ${LINE};font-size:13.5px;color:${INK};vertical-align:middle`;
  const row = (r, tot_) => {
    const sub = (k) => {
      const c = r.c[k], bd = r.b[k], d = pct(c, bd);
      return (tot_
        ? `<td style="${cell};color:${MUTED};font-size:11.5px">${esc(money(bd))} de Budget</td>`
        : `<td style="${cell}">${barHtml(c, bd, MX[k], state(d) || 'g')}</td>`) +
        `<td align="right" style="${cell};font-weight:${tot_ ? 700 : 600}">${esc(money(c))}</td><td align="left" style="${cell};padding-left:6px">${chipHtml(d, k)}</td>`;
    };
    return `<tr><td style="${cell};font-weight:${tot_ ? 700 : 500}">${esc(r.n)}</td>${sub('fvm')}<td style="${cell}"></td>${sub('rev')}</tr>`;
  };
  const colgroup = '<colgroup><col width="14%"><col width="22%"><col width="8%"><col width="11%"><col width="3%"><col width="21%"><col width="8%"><col width="13%"></colgroup>';
  const hd = `font-size:11px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:${MUTED}`;

  // Desvío de FVM: pista con marca en el centro; el relleno sale del centro hacia el lado del desvío (verde ≥ 0, rojo < 0)
  const devCol = dev < 0 ? CRIT : GOOD;
  const hlf = (on) => `<td width="49%" height="8" bgcolor="${on ? devCol : TRACK}" style="height:8px;font-size:0;line-height:0">&nbsp;</td>`;
  const barDev = `<div style="border-radius:999px;overflow:hidden"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse"><tr>${hlf(dev < 0)}<td width="2%" height="8" bgcolor="${TICK}" style="height:8px;font-size:0;line-height:0">&nbsp;</td>${hlf(dev >= 0)}</tr></table></div>`;

  const html = [
    `<h1 style="font-size:32px;line-height:1.18;letter-spacing:-0.03em;margin:14px 0 12px;font-weight:600;color:${INK}"><span style="display:inline-block;font-size:19px;letter-spacing:0;background:${SOFT};color:#4b5563;border-radius:999px;padding:2px 12px;margin-right:8px;vertical-align:3px">${esc(lob)}</span>` +
      `${esc(H.pre)}${gradText(H.em)}${esc(H.post)}</h1>`,
    `<div style="max-width:540px;margin-bottom:18px"><div style="font-size:11.5px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:#8a909b;padding-bottom:6px">Desvío de FVM vs Budget <b style="color:${INK};letter-spacing:0;text-transform:none;font-size:13px;margin-left:4px">${esc(sgnMoney(dev))}</b></div>` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="22%" style="font-size:12.5px;color:#4b5563">FVM (${esc(fp(pct(T.cur.fvm, T.bud.fvm), 0))})</td><td width="62%">${barDev}</td><td width="16%" align="right" style="font-size:12.5px;font-weight:600;color:${devCol}">${esc(sgnMoney(dev))}</td></tr></table></div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;margin:0 0 20px"><tr>${['gb', 'rev', 'fvm', 'sh'].map((m, i) => kpiHtml(m, T, b.trend, i)).join('')}</tr></table>`,
    `<div style="background:#ffffff;border:1px solid ${LINE};border-radius:20px;padding:18px 20px">`,
    `<div style="${hd}">Dónde se explica · FVM y NR por país · ${esc(lob)}</div>`,
    `<div style="font-size:12.5px;color:${MUTED};margin:3px 0 10px">Net Revenues de la semana ${res.week.week} · la marca oscura es el Budget${more ? ` · ${more} más en la página` : ''}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-collapse:collapse">${colgroup}` +
      `<tr><td></td><td colspan="3" style="${hd};padding:0 0 6px 0">FVM</td><td></td><td colspan="3" style="${hd};padding:0 0 6px 0">NR</td></tr>` +
      rows.map((r) => row(r, false)).join('') + row({ n: 'Total', c: T.cur, b: T.bud }, true) + '</table></div>',
  ].join('');
  return { text, html };
}

// Del payload de getResumenSemanal arma asunto, texto y HTML del mail: un bloque por negocio (por defecto B2B2C, B2B API y B2B HTML, uno debajo del otro).
// Un negocio sin datos de la semana queda con un aviso; si ninguno trae datos, falla (nunca se manda un resumen vacío).
function buildSummary(res, { link = '', biz = ALL_BIZ } = {}) {
  if (!res || !res.week || !res.biz) throw new Error('getResumenSemanal no devolvió la semana.');
  const list = Array.isArray(biz) ? biz : [biz];
  const secs = list.map((k) => ({ k, lob: BIZ_LABEL[k] || k, s: lobSection(res, k) }));
  if (!secs.some((x) => x.s)) throw new Error(`Sin datos de la semana ${res.week.week} para ${secs.map((x) => x.lob).join(', ')}.`);
  const rango = weekRange(res.week), eyebrow = `Semana ${res.week.week} · ${rango} · semana cerrada`;
  const subject = `Resumen semanal ${list.length === 1 ? secs[0].lob : 'B2B'} · Semana ${res.week.week} (${rango.replace(/ \d{4}$/, '')})`;
  const nota = 'Montos en USD, a TC Budget (organic); LY a TC del año anterior. L4W = promedio de las 4 semanas anteriores; RR = Run Rate. Semana ISO, lunes a domingo, fecha de gestión.';

  const text = [eyebrow];
  secs.forEach((x, i) => {
    text.push('', ...(i ? ['────────────────────', ''] : []), ...(x.s ? x.s.text : [`${x.lob}: sin datos de esta semana.`]));
  });
  text.push('', nota);
  if (link) text.push('', `Detalle (partners, tendencia de 13 semanas): ${link}`);

  const html = [
    `<div style="font-family:${FONT};color:${INK};max-width:820px;margin:0 auto;padding:4px">`,
    `<div style="display:inline-block;font-size:12.5px;color:#4b5563;border:1px solid ${LINE};border-radius:999px;padding:5px 12px 5px 10px"><span style="color:${GOOD}">●</span>&nbsp; ${esc(eyebrow)}</div>`,
    ...secs.map((x, i) => `<div style="${i ? `margin-top:34px;padding-top:6px;border-top:1px solid ${LINE}` : ''}">${x.s ? x.s.html : `<p style="color:${MUTED};font-size:13px;margin:18px 0">${esc(x.lob)}: sin datos de esta semana.</p>`}</div>`),
    `<p style="color:${MUTED};font-size:12px;line-height:1.5;margin:18px 2px 4px">${esc(nota)}</p>`,
    link ? `<p style="margin:4px 2px"><a href="${esc(link)}" style="color:${ACT};font-weight:600">Ver el detalle en Ownia →</a> <span style="color:${MUTED};font-size:12px">(partners, tendencia de 13 semanas)</span></p>` : '',
    '</div>',
  ].join('');
  return { subject, text: text.join('\n'), html };
}

const weekKey = (w) => `${w.year}-W${String(w.week).padStart(2, "0")}`;

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const wrap76 = (s) => s.replace(/.{1,76}/g, '$&\r\n').trimEnd();

// Mensaje RFC 822 (multipart/alternative, UTF-8) en base64url, el formato que pide users.messages.send. Sin From: Gmail pone el de la cuenta.
function rawMessage({ to, subject, text, html }) {
  const boundary = `b2b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const msg = [
    `To: ${to.join(', ')}`,
    `Subject: =?UTF-8?B?${b64(subject)}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`, 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', wrap76(b64(text)),
    `--${boundary}`, 'Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', wrap76(b64(html)),
    `--${boundary}--`, '',
  ].join('\r\n');
  return Buffer.from(msg, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function parseTo(raw) {
  const list = String(raw || '').split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  const bad = list.filter((a) => !EMAIL_RE.test(a));
  if (bad.length) throw new Error('RESUMEN_MAIL_TO tiene una dirección inválida.');
  if (list.length > MAX_TO) throw new Error(`RESUMEN_MAIL_TO admite hasta ${MAX_TO} destinatarios.`);
  return list;
}

// Día ISO (1 = lunes), minutos desde medianoche y fecha, en hora de Argentina.
function arParts(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  const dow = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) + 1;
  return { dow, min: +p.hour * 60 + +p.minute, day: `${p.year}-${p.month}-${p.day}` };
}

function createResumenMail({ secrets, fetchData, fetchFn, log = () => {}, now = () => new Date(), baseUrl = '', graceMs = GRACIA_MS } = {}) {
  const doFetch = fetchFn || ((...a) => fetch(...a));
  const cfg = () => (typeof secrets === 'function' ? secrets() : secrets) || {};
  const val = (k) => String(cfg()[k] || '').trim();
  const creadoMs = now().getTime();
  let enviadaSemana = null, enCurso = false, timer = null;

  const cred = () => ({ id: val('GMAIL_CLIENT_ID') || val('DRIVE_CLIENT_ID'), secret: val('GMAIL_CLIENT_SECRET') || val('DRIVE_CLIENT_SECRET'), refresh: val('GMAIL_REFRESH_TOKEN') });
  const missing = () => {
    const c = cred(), out = [];
    if (!val('RESUMEN_MAIL_TO')) out.push('RESUMEN_MAIL_TO');
    if (!c.id) out.push('GMAIL_CLIENT_ID');
    if (!c.secret) out.push('GMAIL_CLIENT_SECRET');
    if (!c.refresh) out.push('GMAIL_REFRESH_TOKEN');
    return out;
  };
  const enabled = () => missing().length === 0;

  async function accessToken() {
    const c = cred();
    const r = await doFetch(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, refresh_token: c.refresh, grant_type: 'refresh_token' }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error(`Google no dio el token para Gmail (${j.error || r.status}${j.error_description ? ': ' + j.error_description : ''}).`);
    return j.access_token;
  }

  /** Arma y manda el resumen de la última semana cerrada (o de `params`: { year, week }) a RESUMEN_MAIL_TO. */
  async function send(params = {}) {
    const falta = missing();
    if (falta.length) throw Object.assign(new Error(`Falta configurar: ${falta.join(', ')}`), { status: 503 });
    const to = parseTo(val('RESUMEN_MAIL_TO'));
    const { biz, ...q } = params;
    const res = await fetchData(q);
    const link = baseUrl ? `${baseUrl}/resumen-semanal?semana=${weekKey(res.week)}` : '';
    const mail = buildSummary(res, biz ? { link, biz } : { link });
    const token = await accessToken();
    const r = await doFetch(SEND_URL, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ raw: rawMessage({ to, subject: mail.subject, text: mail.text, html: mail.html }) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`Gmail no mandó el mail (${(j.error && (j.error.message || j.error.status)) || r.status}).`), { status: 502 });
    log({ level: 'info', msg: 'resumen-mail: enviado', semana: weekKey(res.week), destinatarios: to.length, id: j.id });
    return { id: j.id, semana: weekKey(res.week), to, subject: mail.subject };
  }

  const horaMin = () => { const m = /^(\d{1,2}):(\d{2})$/.exec(val('RESUMEN_MAIL_HORA')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
  const diaSemana = () => { const n = parseInt(val('RESUMEN_MAIL_DIA') || '1', 10); return n >= 1 && n <= 7 ? n : 1; };

  // Un tick del reloj: el día y la hora elegidos (y hasta 2 h después) manda la última semana cerrada, una sola vez por semana.
  async function revisarHora() {
    const objetivo = horaMin();
    if (objetivo === null || enCurso || now().getTime() - creadoMs < graceMs || !enabled()) return null;
    const p = arParts(now());
    const delta = p.min - objetivo;
    if (p.dow !== diaSemana() || delta < 0 || delta >= VENTANA_MIN) return null;
    const clave = `${p.day}`;
    if (enviadaSemana === clave) return null;
    enCurso = true;
    try {
      const r = await send({});
      enviadaSemana = clave;
      return r;
    } catch (e) {
      log({ level: 'warn', msg: 'resumen-mail: el envío automático falló; se reintenta en el próximo tick', error: e.message });
      return null;
    } finally { enCurso = false; }
  }

  function programar() {
    const hora = val('RESUMEN_MAIL_HORA');
    if (!hora) return null;
    if (horaMin() === null) { log({ level: 'warn', msg: 'resumen-mail: RESUMEN_MAIL_HORA inválida (usar HH:MM), no se programa', hora }); return null; }
    if (!enabled()) { log({ level: 'warn', msg: 'resumen-mail: faltan secretos, no se programa', falta: missing() }); return null; }
    log({ level: 'info', msg: 'resumen-mail: envío semanal programado', dia: diaSemana(), hora, tz: TZ });
    timer = setInterval(() => { revisarHora().catch(() => {}); }, 60 * 1000);
    timer.unref();
    return timer;
  }

  return { send, programar, revisarHora, enabled, missing };
}

module.exports = { createResumenMail, buildSummary, rawMessage, parseTo, arParts };
