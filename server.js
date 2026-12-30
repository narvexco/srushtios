#!/usr/bin/env node
/* ==========================================================================
   Click Srushti — local clinic server (zero npm dependencies, Node 22.5+/26)
   Static website + JSON API + SQLite CRM + admin panel + WhatsApp outbox.

   Run:   node server.js [port]          (default 8124, HOST 127.0.0.1)
   Env:   PORT, HOST, ADMIN_USER, ADMIN_PASSWORD,
          WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET,
          WHATSAPP_VERIFY_TOKEN, WHATSAPP_TEMPLATE_LANG, TRUST_PROXY=1
   ========================================================================== */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { db, tx, nowIso, getSetting, setSetting, settingsMap, siteConfig, logAudit, verifyPassword, hashPassword, adminSeed, ROOT } = require('./server/db');
const slots = require('./server/slots');
const appts = require('./server/appointments');
const chat = require('./server/chat-engine');
const wa = require('./server/whatsapp');
const automation = require('./server/automation');
const content = require('./server/content');
const library = require('./server/library');

const PORT = Number(process.env.PORT || (process.argv[2] && /^\d+$/.test(process.argv[2]) ? process.argv[2] : 0) || 8124);
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_HOURS = 12;
const MAX_BODY = 64 * 1024;
const MAX_PROFILE_PHOTO = 8 * 1024 * 1024;

/* ------------------------------------------------------------------ static files */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.glb': 'model/gltf-binary'
};
const PUBLIC_FILES = new Set(['/index.html', '/privacy.html', '/admin.html', '/favicon.svg', '/favicon.ico', '/robots.txt', '/sitemap.xml']);
const PUBLIC_DIRS = ['/css/', '/js/', '/assets/', '/public/'];

function isPublicStatic(pathname) {
  if (PUBLIC_FILES.has(pathname)) return true;
  if (pathname.indexOf('/assets/source/') === 0) return false;
  for (const d of PUBLIC_DIRS) if (pathname.indexOf(d) === 0) return true;
  return false;
}

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com https://fonts.googleapis.com data:",
  "img-src 'self' data: blob: https://*.supabase.co https://*.supabase.in",
  "connect-src 'self' https://cdn.jsdelivr.net https://*.supabase.co wss://*.supabase.co https://*.supabase.in wss://*.supabase.in",
  "media-src 'self'",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"
].join('; ');

function baseHeaders(extra) {
  return Object.assign({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Content-Security-Policy': CSP
  }, extra || {});
}

function send(res, status, body, headers) {
  res.writeHead(status, baseHeaders(Object.assign({ 'Cache-Control': 'no-store' }, headers || {})));
  res.end(body);
}
function sendJson(res, status, obj, headers) {
  send(res, status, JSON.stringify(obj), Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, headers || {}));
}
function sendError(res, status, code, message) {
  sendJson(res, status, { ok: false, code: code || 'error', message: message || 'Request failed' });
}

/* ------------------------------------------------------------------ helpers */
function clientIp(req) {
  if (process.env.TRUST_PROXY === '1') {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (fwd) return fwd;
  }
  return String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}
function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > (limit || MAX_BODY)) { reject(Object.assign(new Error('too_large'), { code: 'too_large' })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const ct = String(req.headers['content-type'] || '');
  if (ct.indexOf('application/json') !== 0) throw Object.assign(new Error('json_required'), { code: 'json_required', status: 415 });
  const buf = await readBody(req, MAX_BODY);
  if (!buf.length) return {};
  try { const o = JSON.parse(buf.toString('utf8')); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; }
  catch (e) { throw Object.assign(new Error('bad_json'), { code: 'bad_json', status: 400 }); }
}

function doctorProfile() {
  const cfg = siteConfig();
  const clinic = cfg.clinic || {};
  const assets = cfg.assets || {};
  const s = settingsMap();
  return {
    name: s.doctor_profile_name || clinic.doctor || 'Dr. Sejal More',
    degree: s.doctor_profile_degree || clinic.credentials || '',
    specialization: s.doctor_profile_specialization || '',
    experience: s.doctor_profile_experience || '',
    qualifications: s.doctor_profile_qualifications || '',
    focusAreas: s.doctor_profile_focus_areas || '',
    bio: s.doctor_profile_bio || '',
    approach: s.doctor_profile_approach || '',
    googleProfileUrl: s.google_profile_url || '',
    photo: s.doctor_profile_photo || assets.doctorPhoto || 'public/images/dr-sejal-profile.webp'
  };
}

const PROFILE_FIELDS = {
  name: 100, degree: 160, specialization: 200, experience: 120,
  qualifications: 1200, focusAreas: 700, bio: 1800, approach: 1400
};
function saveDoctorProfile(body) {
  let count = 0;
  for (const [field, max] of Object.entries(PROFILE_FIELDS)) {
    if (!Object.prototype.hasOwnProperty.call(body || {}, field)) continue;
    const value = String(body[field] || '').replace(/\r\n?/g, '\n').trim().slice(0, max);
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) return 'Profile text contains unsupported control characters.';
    setSetting('doctor_profile_' + field.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()), value);
    count++;
  }
  if (Object.prototype.hasOwnProperty.call(body || {}, 'googleProfileUrl')) {
    const value = String(body.googleProfileUrl || '').trim().slice(0, 500);
    if (value && !/^https:\/\/(?:g\.page|maps\.app\.goo\.gl|www\.google\.com|maps\.google\.com)\//i.test(value)) return 'Use a secure Google Business Profile link (g.page or Google Maps).';
    setSetting('google_profile_url', value);
    count++;
  }
  return count ? null : 'Nothing to update.';
}

function dueAppointmentReminders() {
  if (getSetting('wa_reminders', '1') === '0') return 0;
  const now = slots.istNow();
  const nowMin = Date.UTC(Number(now.date.slice(0, 4)), Number(now.date.slice(5, 7)) - 1, Number(now.date.slice(8, 10))) / 60000 + now.minutes;
  const rows = db.prepare("SELECT * FROM appointments WHERE request_type = 'appointment' AND status = 'confirmed' AND date >= ? ORDER BY date, time").all(now.date);
  let scheduled = 0;
  for (const a of rows) {
    const apptMin = Date.UTC(Number(a.date.slice(0, 4)), Number(a.date.slice(5, 7)) - 1, Number(a.date.slice(8, 10))) / 60000 + slots.parseHM(a.time);
    const delta = apptMin - nowMin;
    if (delta <= 0 || delta > 24 * 60) continue;
    const kind = delta > 2 * 60 ? 'appointment_reminder_24h' : 'appointment_reminder_2h';
    const prettyDate = slots.prettyDate(a.date, 'en-IN');
    const prettyTime = slots.fmt12(slots.parseHM(a.time));
    const prior = db.prepare('SELECT template_params FROM notifications WHERE appointment_id = ? AND kind = ? ORDER BY id DESC LIMIT 1').get(a.id, kind);
    if (prior) {
      try {
        const params = JSON.parse(prior.template_params || '[]');
        if (params[0] === prettyDate && params[1] === prettyTime) continue;
      } catch (_) {}
    }
    scheduled++;
    void wa.notify({ appointmentId: a.id, template: kind, recipient: a.phone, params: [prettyDate, prettyTime, a.ref] })
      .catch((e) => console.error('[reminder]', a.ref, e && e.message || e));
  }
  return scheduled;
}
const reminderTimer = setInterval(dueAppointmentReminders, 60 * 1000);
if (reminderTimer.unref) reminderTimer.unref();

/* ------------------------------------------------------------------ rate limiting (in-memory sliding window) */
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let arr = buckets.get(key);
  if (!arr) { arr = []; buckets.set(key, arr); }
  while (arr.length && arr[0] <= now - windowMs) arr.shift();
  if (arr.length >= max) return { ok: false, retryAfter: Math.ceil((arr[0] + windowMs - now) / 1000) };
  arr.push(now);
  return { ok: true };
}
setInterval(() => {
  const now = Date.now();
  for (const [k, arr] of buckets) { if (!arr.length || arr[arr.length - 1] < now - 3600000) buckets.delete(k); }
}, 600000).unref();

const loginFails = new Map(); /* ip -> {count, first, lockedUntil} */
function loginBlocked(ip) {
  const f = loginFails.get(ip);
  if (f && f.lockedUntil && f.lockedUntil > Date.now()) return Math.ceil((f.lockedUntil - Date.now()) / 1000);
  return 0;
}
function noteLoginFail(ip) {
  const now = Date.now(); let f = loginFails.get(ip);
  if (!f || now - f.first > 15 * 60000) f = { count: 0, first: now, lockedUntil: 0 };
  f.count++; if (f.count >= 5) f.lockedUntil = now + 10 * 60000;
  loginFails.set(ip, f);
}

/* ------------------------------------------------------------------ admin sessions */
function sha256(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function createSession(staffId) {
  const token = crypto.randomBytes(32).toString('hex');
  const exp = Date.now() + SESSION_HOURS * 3600000;
  db.prepare('INSERT INTO admin_sessions(token_hash, staff_id, expires_at, created_at) VALUES(?,?,?,?)').run(sha256(token), staffId, exp, nowIso());
  return { token, exp };
}
function getStaff(req) {
  const token = parseCookies(req).cs_admin;
  if (!token) return null;
  const row = db.prepare(
    'SELECT s.token_hash, s.expires_at, u.id, u.username, u.display_name, u.role FROM admin_sessions s JOIN staff u ON u.id = s.staff_id WHERE s.token_hash = ?'
  ).get(sha256(token));
  if (!row) return null;
  if (row.expires_at < Date.now()) { db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(row.token_hash); return null; }
  return row;
}
function cookieHeader(req, token, maxAgeSec) {
  const secure = (req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted) ? '; Secure' : '';
  return 'cs_admin=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAgeSec + secure;
}
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch (e) { return false; }
}

/* ------------------------------------------------------------------ public API */
async function apiSlots(req, res, url) {
  const date = url.searchParams.get('date') || slots.istNow().date;
  if (!slots.isDateStr(date)) return sendError(res, 400, 'bad_date', 'Use date=YYYY-MM-DD');
  const info = slots.dayInfo(date);
  sendJson(res, 200, {
    ok: true, date: info.date, today: info.today, weekday: info.weekday, closed: info.closed, closedReason: info.closedReason,
    holiday: info.closedReason === 'holiday', slots: info.slots, freeCount: info.freeCount, nextAvailableDate: info.nextAvailableDate,
    label: slots.prettyDate(date, 'en-IN'), policy: info.policy
  });
}

async function apiCreateAppointment(req, res) {
  const ip = clientIp(req);
  const rl = rateLimit('appt:' + ip, 8, 10 * 60000);
  if (!rl.ok) return sendJson(res, 429, { ok: false, code: 'rate', message: 'Too many requests. Please try again in a few minutes.' }, { 'Retry-After': String(rl.retryAfter) });
  let body;
  try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, e.code === 'json_required' ? 'JSON required' : 'Invalid request'); }
  if (body.company) return sendJson(res, 200, { ok: false, code: 'spam', message: 'Request could not be processed.' }); /* honeypot */
  if (body.consent !== true) return sendError(res, 400, 'consent', 'Please accept to be contacted about this request.');
  if (!appts.validPhone(body.phone)) return sendError(res, 400, 'phone', 'Enter a valid 10-digit mobile number.');
  const requestType = String(body.availability || '').trim() ? 'availability' : 'appointment';
  const resv = await appts.createAppointment({
    name: body.name, phone: body.phone, concern: body.concern, date: body.date, time: body.time,
    requestType: requestType, availability: body.availability,
    source: body.source === 'chat' ? 'chat' : 'web', lang: body.lang, notes: body.notes, ip: ip, actor: 'public', consent: body.consent === true
  });
  if (!resv.ok) {
    const out = { ok: false, code: resv.code, message: resv.message };
    if (resv.info) out.slots = resv.info.slots;
    return sendJson(res, resv.code === 'taken' ? 409 : 422, out);
  }
  const a = resv.appointment;
  const cfg = siteConfig();
  const waDigits = wa.toWaNumber((cfg.clinic && cfg.clinic.whatsapp) || '918421441704');
  const msg = requestType === 'availability'
    ? 'Hello Srushti Clinic, this is ' + a.name + '. I sent consultation request ' + a.ref + '. I am generally available: ' + a.availability + '. Please let me know an open consultation time.'
    : 'Hello Srushti Clinic, this is ' + a.name + '. My appointment request reference is ' + a.ref + ' for ' + slots.prettyDate(a.date, 'en-IN') + ' at ' + appts.timeLabel(a.time) + '.';
  const doctorNote = resv.notifications.find((n) => n.recipient === 'clinic');
  sendJson(res, 201, {
    ok: true, ref: a.ref, status: a.status,
    appointment: { ref: a.ref, name: a.name, phone: a.phone, concern: a.concern, requestType: a.request_type, availability: a.availability, date: a.date, time: a.time, timeLabel: requestType === 'appointment' ? appts.timeLabel(a.time) : '', dateLabel: requestType === 'appointment' ? slots.prettyDate(a.date, 'en-IN') : '', status: a.status },
    message: requestType === 'availability'
      ? 'Consultation request received. The clinic will check your availability and contact you with an open time. This is not yet an appointment.'
      : 'Request received. Your slot is NOT confirmed yet — the clinic will confirm it on WhatsApp.',
    clinicNotified: !!(doctorNote && doctorNote.status === 'queued'),
    patientWhatsApp: resv.notifications.some((n) => n.recipient === a.phone && n.status === 'sent') ? 'sent' : 'queued',
    whatsapp: { number: waDigits, url: 'https://wa.me/' + waDigits + '?text=' + encodeURIComponent(msg) }
  }, { 'X-Content-Type-Options': 'nosniff' });
}

async function apiChat(req, res) {
  const ip = clientIp(req);
  const rl = rateLimit('chat:' + ip, 40, 5 * 60000);
  if (!rl.ok) return sendJson(res, 429, { ok: false, code: 'rate', message: 'Too many messages. Please wait a moment.' }, { 'Retry-After': String(rl.retryAfter) });
  let body;
  try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
  const msg = String(body.message || '').trim();
  if (!msg) return sendError(res, 400, 'empty', 'Message required');
  if (msg.length > 400) return sendError(res, 400, 'long', 'Message too long');
  let sessionId = typeof body.sessionId === 'string' && /^[a-z0-9\-]{6,64}$/i.test(body.sessionId) ? body.sessionId : null;
  const out = await chat.handleChat({ sessionId: sessionId, message: msg, lang: body.lang, ip: ip });
  const cfg = siteConfig();
  const waDigits = wa.toWaNumber((cfg.clinic && cfg.clinic.whatsapp) || '918421441704');
  const last = out.replies[out.replies.length - 1] || {};
  const waText = last.waText || 'Hello Srushti Clinic, I have a question from the website.';
  sendJson(res, 200, {
    ok: true, sessionId: out.sessionId, replies: out.replies.map((r) => ({ text: r.text, actions: r.actions || [] })),
    appointment: out.appointment || null, state: out.state,
    whatsapp: { number: waDigits, url: 'https://wa.me/' + waDigits + '?text=' + encodeURIComponent(waText) }
  });
}

/* ------------------------------------------------------------------ WhatsApp webhook */
function webhookVerify(req, res, url) {
  const c = wa.cfg();
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge') || '';
  if (mode === 'subscribe' && c.verifyToken && token === c.verifyToken) {
    res.writeHead(200, baseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
    return res.end(challenge);
  }
  return send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain' });
}
async function webhookReceive(req, res) {
  let buf;
  try { buf = await readBody(req, 512 * 1024); } catch (e) { return send(res, 413, 'Payload too large'); }
  if (!wa.verifySignature(buf, req.headers['x-hub-signature-256'])) {
    logAudit('whatsapp', 'webhook.rejected', 'webhook', '', 'bad signature', clientIp(req));
    return send(res, 403, 'Invalid signature', { 'Content-Type': 'text/plain' });
  }
  let payload = {};
  try { payload = JSON.parse(buf.toString('utf8')); } catch (e) { return send(res, 400, 'Bad JSON'); }
  let summary = { inboundMessages: [] };
  try { summary = wa.handleWebhook(payload); } catch (e) { logAudit('whatsapp', 'webhook.error', 'webhook', '', String(e.message || e)); }
  send(res, 200, 'EVENT_RECEIVED', { 'Content-Type': 'text/plain' });
  for (const incoming of summary.inboundMessages || []) {
    setImmediate(async () => {
      try {
        const reply = await chat.handleChat({ sessionId: incoming.sessionId, message: incoming.text, phone: incoming.from, channel: 'whatsapp', skipUserLog: true, lang: 'en', ip: '' });
        const text = (reply.replies || []).map((x) => x.text).filter(Boolean).join('\n\n');
        if (text) await wa.autoReply(incoming.from, text);
      } catch (e) {
        logAudit('whatsapp', 'auto_reply.error', 'message', incoming.id || '', String(e.message || e));
        console.error('[whatsapp auto reply]', e && e.stack || e);
      }
    });
  }
}

/* ------------------------------------------------------------------ admin API */
const ADMIN_STATUSES = appts.STATUSES;

async function handleAdmin(req, res, url, method) {
  const pathname = url.pathname;
  const ip = clientIp(req);

  /* ---- login (unauthenticated) ---- */
  if (pathname === '/api/admin/login' && method === 'POST') {
    const blocked = loginBlocked(ip);
    if (blocked) return sendJson(res, 429, { ok: false, code: 'locked', message: 'Too many attempts. Try again in ' + Math.ceil(blocked / 60) + ' min.' }, { 'Retry-After': String(blocked) });
    let body;
    try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'JSON required'); }
    const username = String(body.username || '').trim().slice(0, 60);
    const password = String(body.password || '').slice(0, 200);
    const staff = db.prepare('SELECT * FROM staff WHERE username = ?').get(username);
    if (!staff || !verifyPassword(password, staff.password_hash)) {
      noteLoginFail(ip);
      logAudit('admin', 'login.failed', 'staff', username, '', ip);
      await new Promise((r) => setTimeout(r, 350));
      return sendError(res, 401, 'bad_credentials', 'Wrong username or password.');
    }
    loginFails.delete(ip);
    const sess = createSession(staff.id);
    logAudit('staff:' + staff.username, 'login', 'staff', String(staff.id), '', ip);
    return sendJson(res, 200, { ok: true, staff: { username: staff.username, name: staff.display_name, role: staff.role }, expiresAt: sess.exp }, { 'Set-Cookie': cookieHeader(req, sess.token, SESSION_HOURS * 3600) });
  }

  /* ---- everything else requires a session ---- */
  const staff = getStaff(req);
  if (!staff) return sendError(res, 401, 'auth', 'Please sign in.');
  const actor = 'staff:' + staff.username;

  if (method !== 'GET' && method !== 'HEAD') {
    /* CSRF: JSON content type + custom header + same-origin check */
    if (req.headers['x-csrf'] !== '1' || !sameOrigin(req)) return sendError(res, 403, 'csrf', 'Request blocked (CSRF).');
  }

  if (pathname === '/api/admin/logout' && method === 'POST') {
    const token = parseCookies(req).cs_admin;
    if (token) db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(sha256(token));
    logAudit(actor, 'logout', 'staff', String(staff.id), '', ip);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', 0) });
  }
  if (pathname === '/api/admin/me' && method === 'GET') {
    return sendJson(res, 200, { ok: true, staff: { username: staff.username, name: staff.display_name, role: staff.role }, wa: wa.status() });
  }
  if (pathname === '/api/admin/overview' && method === 'GET') {
    const date = url.searchParams.get('date') && slots.isDateStr(url.searchParams.get('date')) ? url.searchParams.get('date') : slots.istNow().date;
    const schedule = buildSchedule(date);
    const recent = appts.listAppointments({ limit: 12 });
    const today = appts.listAppointments({ date: date, limit: 100 });
    const outbox = db.prepare("SELECT n.*, a.ref AS ref FROM notifications n LEFT JOIN appointments a ON a.id = n.appointment_id WHERE n.status = 'queued' ORDER BY n.id DESC LIMIT 12").all();
    const conversations = chat.listSessions(8);
    return sendJson(res, 200, { ok: true, stats: appts.stats(), date: date, schedule: schedule, today: today, recent: recent, outbox: outbox, conversations: conversations, whatsapp: wa.status(), settings: safeAdminSettings() });
  }
  if (pathname === '/api/admin/schedule' && method === 'GET') {
    const date = url.searchParams.get('date') && slots.isDateStr(url.searchParams.get('date')) ? url.searchParams.get('date') : slots.istNow().date;
    return sendJson(res, 200, { ok: true, schedule: buildSchedule(date) });
  }
  if (pathname === '/api/admin/appointments' && method === 'GET') {
    return sendJson(res, 200, { ok: true, appointments: appts.listAppointments({ status: url.searchParams.get('status'), date: url.searchParams.get('date'), q: url.searchParams.get('q') }) });
  }
  if (pathname === '/api/admin/appointments' && method === 'POST') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const out = await appts.createByStaff(body, staff.username, ip);
    if (!out.ok) return sendJson(res, out.code === 'taken' ? 409 : 422, out);
    return sendJson(res, 201, { ok: true, appointment: out.appointment, notifications: out.notifications });
  }
  let m;
  if ((m = /^\/api\/admin\/appointments\/(\d+)$/.exec(pathname))) {
    const id = parseInt(m[1], 10);
    if (method === 'GET') {
      const a = appts.getById(id); if (!a) return sendError(res, 404, 'not_found', 'Not found');
      const notes = db.prepare('SELECT * FROM notifications WHERE appointment_id = ? ORDER BY id DESC').all(id);
      const sittings = db.prepare('SELECT * FROM sittings WHERE patient_id = ? ORDER BY sitting_date DESC').all(a.patient_id);
      return sendJson(res, 200, { ok: true, appointment: a, notifications: notes, sittings: sittings });
    }
    if (method === 'PATCH') {
      let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
      const out = await appts.updateAppointment(id, body, actor, ip);
      if (!out.ok) return sendJson(res, out.code === 'not_found' ? 404 : 409, out);
      const a = out.appointment;
      const notes = db.prepare('SELECT * FROM notifications WHERE appointment_id = ? ORDER BY id DESC').all(id);
      return sendJson(res, 200, { ok: true, appointment: a, notifications: out.notifications, log: notes });
    }
  }
  if (pathname === '/api/admin/patients' && method === 'GET') {
    const q = String(url.searchParams.get('q') || '').trim();
    const like = '%' + q.slice(0, 40) + '%';
    const rows = q
      ? db.prepare('SELECT * FROM patients WHERE name LIKE ? OR phone LIKE ? ORDER BY updated_at DESC LIMIT 100').all(like, like)
      : db.prepare('SELECT * FROM patients ORDER BY updated_at DESC LIMIT 100').all();
    return sendJson(res, 200, { ok: true, patients: rows });
  }
  if ((m = /^\/api\/admin\/patients\/(\d+)$/.exec(pathname)) && method === 'GET') {
    const id = parseInt(m[1], 10);
    const p = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
    if (!p) return sendError(res, 404, 'not_found', 'Not found');
    const list = db.prepare('SELECT * FROM appointments WHERE patient_id = ? ORDER BY date DESC, time DESC LIMIT 50').all(id);
    const sittings = db.prepare('SELECT * FROM sittings WHERE patient_id = ? ORDER BY sitting_date DESC LIMIT 50').all(id);
    return sendJson(res, 200, { ok: true, patient: p, appointments: list, sittings: sittings });
  }
  if (pathname === '/api/admin/sittings' && method === 'POST') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const pid = parseInt(body.patientId, 10); const date = String(body.date || '');
    const p = db.prepare('SELECT id FROM patients WHERE id = ?').get(pid);
    if (!p) return sendError(res, 404, 'not_found', 'Patient not found');
    if (!slots.isDateStr(date)) return sendError(res, 400, 'date', 'Use YYYY-MM-DD');
    const r = db.prepare('INSERT INTO sittings(patient_id, appointment_id, sitting_date, notes, created_at) VALUES(?,?,?,?,?)')
      .run(pid, body.appointmentId || null, date, String(body.notes || '').slice(0, 300), nowIso());
    logAudit(actor, 'sitting.create', 'patient', String(pid), date, ip);
    return sendJson(res, 201, { ok: true, sitting: db.prepare('SELECT * FROM sittings WHERE id = ?').get(Number(r.lastInsertRowid)) });
  }
  if (pathname === '/api/admin/settings' && method === 'GET') {
    return sendJson(res, 200, { ok: true, settings: safeAdminSettings(), integrations: { n8n: automation.config(), whatsapp: wa.status() }, profile: doctorProfile(), staff: { username: staff.username, name: staff.display_name } });
  }
  if (pathname === '/api/admin/settings' && method === 'PUT') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const err = saveSettings(body);
    if (err) return sendError(res, 422, 'settings', err);
    const auditBody = Object.assign({}, body || {});
    if (Object.prototype.hasOwnProperty.call(auditBody, 'n8n_webhook_secret')) auditBody.n8n_webhook_secret = '[redacted]';
    if (Object.prototype.hasOwnProperty.call(auditBody, 'n8n_webhook_url')) auditBody.n8n_webhook_url = auditBody.n8n_webhook_url ? '[configured]' : '';
    logAudit(actor, 'settings.update', 'settings', '', JSON.stringify(auditBody).slice(0, 300), ip);
    return sendJson(res, 200, { ok: true, settings: safeAdminSettings(), integrations: { n8n: automation.config(), whatsapp: wa.status() } });
  }
  /* ---- website content manager ---- */
  if (pathname === '/api/admin/site-content' && method === 'GET') {
    return sendJson(res, 200, { ok: true, content: content.all(), registryCount: content.registryMap().size });
  }
  if (pathname === '/api/admin/site-content' && method === 'PUT') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const out = content.save(body, actor, ip);
    if (!out.ok) return sendError(res, 422, 'content', out.error);
    return sendJson(res, 200, { ok: true, changed: out.changed, content: content.all() });
  }
  if (pathname === '/api/admin/site-content/upload' && method === 'POST') {
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    let image; try { image = await readBody(req, MAX_PROFILE_PHOTO); } catch (e) { return sendError(res, 413, 'too_large', 'Image must be 8 MB or smaller.'); }
    const out = content.saveImage(mime, image, actor, ip);
    if (!out.ok) return sendError(res, out.status || 400, 'image', out.error);
    return sendJson(res, 200, { ok: true, url: out.url });
  }
  /* ---- consent-gated before/after photos & authentic reviews ---- */
  if (pathname === '/api/admin/library' && method === 'GET') {
    return sendJson(res, 200, { ok: true, cases: library.listAdminCases(), reviews: library.listAdminReviews(), googleReviewUrl: library.googleReviewUrl() });
  }
  if (pathname === '/api/admin/library/cases' && method === 'POST') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const out = library.createCase(body, actor, ip);
    if (!out.ok) return sendError(res, out.status || 422, 'case', out.error);
    return sendJson(res, 201, out);
  }
  if ((m = /^\/api\/admin\/library\/cases\/(\d+)$/.exec(pathname))) {
    const id = parseInt(m[1], 10);
    if (method === 'PATCH') {
      let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
      const out = library.updateCase(id, body, actor, ip);
      if (!out.ok) return sendError(res, out.status || 422, 'case', out.error);
      return sendJson(res, 200, out);
    }
    if (method === 'DELETE') {
      const out = library.deleteCase(id, actor, ip);
      if (!out.ok) return sendError(res, out.status || 404, 'case', out.error);
      return sendJson(res, 200, out);
    }
  }
  if ((m = /^\/api\/admin\/library\/cases\/(\d+)\/image\/(before|after)$/.exec(pathname))) {
    const id = parseInt(m[1], 10);
    const kind = m[2];
    if (method === 'GET') {
      const img = library.getCaseImage(id, kind, true);
      if (!img) return sendError(res, 404, 'not_found', 'Image not found');
      return send(res, 200, img.buffer, { 'Content-Type': img.mime, 'Cache-Control': 'private, no-store' });
    }
    if (method === 'POST') {
      const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      let image; try { image = await readBody(req, MAX_PROFILE_PHOTO); } catch (e) { return sendError(res, 413, 'too_large', 'Image must be 8 MB or smaller.'); }
      const out = library.saveCaseImage(id, kind, mime, image, actor, ip);
      if (!out.ok) return sendError(res, out.status || 422, 'image', out.error);
      return sendJson(res, 200, out);
    }
  }
  if (pathname === '/api/admin/library/google-review' && method === 'PUT') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const out = library.saveGoogleReviewUrl(body && body.url, actor, ip);
    if (!out.ok) return sendError(res, out.status || 422, 'google_review', out.error);
    return sendJson(res, 200, out);
  }
  if (pathname === '/api/admin/library/reviews' && method === 'POST') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const out = library.createReview(body, actor, ip);
    if (!out.ok) return sendError(res, out.status || 422, 'review', out.error);
    return sendJson(res, 201, out);
  }
  if ((m = /^\/api\/admin\/library\/reviews\/(\d+)$/.exec(pathname))) {
    const id = parseInt(m[1], 10);
    if (method === 'PATCH') {
      let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
      const out = library.updateReview(id, body, actor, ip);
      if (!out.ok) return sendError(res, out.status || 422, 'review', out.error);
      return sendJson(res, 200, out);
    }
    if (method === 'DELETE') {
      const out = library.deleteReview(id, actor, ip);
      if (!out.ok) return sendError(res, out.status || 404, 'review', out.error);
      return sendJson(res, 200, out);
    }
  }
  /* ---- WhatsApp Cloud API connection + templates ---- */
  if (pathname === '/api/admin/whatsapp' && method === 'GET') {
    return sendJson(res, 200, { ok: true, status: wa.adminStatus(), templates: wa.listTemplates() });
  }
  if (pathname === '/api/admin/whatsapp' && method === 'PUT') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const err = wa.saveConfig(body);
    if (err) return sendError(res, 422, 'whatsapp', err);
    logAudit(actor, 'whatsapp.config', 'settings', '', Object.keys(body || {}).join(', ').slice(0, 300), ip);
    return sendJson(res, 200, { ok: true, status: wa.adminStatus(), templates: wa.listTemplates() });
  }
  if (pathname === '/api/admin/whatsapp/verify' && method === 'POST') {
    const result = await wa.verifyConnection();
    if (!result.ok) return sendError(res, 502, 'verify_failed', result.error || 'Could not reach Meta.');
    logAudit(actor, 'whatsapp.verify', 'whatsapp', result.phone && result.phone.displayPhoneNumber || '', 'ok', ip);
    return sendJson(res, 200, { ok: true, phone: result.phone, status: wa.adminStatus() });
  }
  if (pathname === '/api/admin/whatsapp/verify-token' && method === 'POST') {
    const result = wa.generateVerifyToken();
    if (!result.ok) return sendError(res, 409, 'verify_token', result.error);
    logAudit(actor, 'whatsapp.verify_token', 'whatsapp', '', 'generated', ip);
    return sendJson(res, 200, { ok: true, token: result.token, status: wa.adminStatus() });
  }
  if (pathname === '/api/admin/whatsapp/sync-templates' && method === 'POST') {
    const result = await wa.syncTemplates();
    if (!result.ok) return sendError(res, 502, 'sync_failed', result.error || 'Could not sync templates.');
    logAudit(actor, 'whatsapp.sync_templates', 'whatsapp', '', 'updated ' + result.updated, ip);
    return sendJson(res, 200, { ok: true, updated: result.updated, metaCount: result.metaCount, status: wa.adminStatus(), templates: wa.listTemplates() });
  }
  if (pathname === '/api/admin/whatsapp/test' && method === 'POST') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const result = await wa.sendTest(body.to);
    if (!result.ok) return sendError(res, 502, 'test_failed', result.error || 'Test message failed.');
    return sendJson(res, 200, { ok: true, id: result.id || '' });
  }
  if ((m = /^\/api\/admin\/templates\/([a-z0-9_]{2,60})$/.exec(pathname)) && method === 'PUT') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const result = wa.markTemplate(m[1], body);
    if (!result.ok) return sendError(res, 422, 'template', result.error);
    logAudit(actor, 'template.update', 'templates', m[1], Object.keys(body || {}).join(', ').slice(0, 120), ip);
    return sendJson(res, 200, { ok: true, templates: wa.listTemplates(), status: wa.adminStatus() });
  }
  if (pathname === '/api/admin/integrations/n8n/test' && method === 'POST') {
    const result = await automation.test();
    if (!result.ok) return sendError(res, 502, 'n8n_test_failed', result.error || 'The n8n webhook did not accept the test event.');
    return sendJson(res, 200, { ok: true, status: result.status });
  }
  if (pathname === '/api/admin/profile' && method === 'PUT') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const err = saveDoctorProfile(body);
    if (err) return sendError(res, 422, 'profile', err);
    logAudit(actor, 'profile.update', 'doctor_profile', '', JSON.stringify(body).slice(0, 400), ip);
    return sendJson(res, 200, { ok: true, profile: doctorProfile() });
  }
  if (pathname === '/api/admin/profile/photo' && method === 'POST') {
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const extByMime = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
    if (!extByMime[mime]) return sendError(res, 415, 'image_type', 'Choose a PNG, JPG or WebP photo.');
    let image; try { image = await readBody(req, MAX_PROFILE_PHOTO); } catch (e) { return sendError(res, 413, 'too_large', 'Photo must be 8 MB or smaller.'); }
    const valid = mime === 'image/png' ? image.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
      : mime === 'image/jpeg' ? image.length > 3 && image[0] === 255 && image[1] === 216 && image[image.length - 2] === 255 && image[image.length - 1] === 217
      : image.length > 12 && image.toString('ascii', 0, 4) === 'RIFF' && image.toString('ascii', 8, 12) === 'WEBP';
    if (!valid) return sendError(res, 415, 'image_data', 'The uploaded file does not match its image type.');
    const filename = 'doctor-profile-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex') + '.' + extByMime[mime];
    const filepath = path.join(ROOT, 'assets', filename);
    fs.writeFileSync(filepath, image, { flag: 'wx' });
    setSetting('doctor_profile_photo', 'assets/' + filename);
    logAudit(actor, 'profile.photo', 'doctor_profile', filename, mime + ' · ' + image.length + ' bytes', ip);
    return sendJson(res, 200, { ok: true, profile: doctorProfile() });
  }
  if (pathname === '/api/admin/holidays' && method === 'GET') {
    return sendJson(res, 200, { ok: true, holidays: db.prepare('SELECT * FROM holidays ORDER BY date').all() });
  }
  if (pathname === '/api/admin/holidays' && method === 'POST') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    if (!slots.isDateStr(body.date)) return sendError(res, 400, 'date', 'Use YYYY-MM-DD');
    db.prepare('INSERT INTO holidays(date, reason, created_at) VALUES(?,?,?) ON CONFLICT(date) DO UPDATE SET reason = excluded.reason').run(body.date, String(body.reason || '').slice(0, 120), nowIso());
    logAudit(actor, 'holiday.add', 'holiday', body.date, String(body.reason || ''), ip);
    return sendJson(res, 200, { ok: true, holidays: db.prepare('SELECT * FROM holidays ORDER BY date').all() });
  }
  if ((m = /^\/api\/admin\/holidays\/(\d{4}-\d{2}-\d{2})$/.exec(pathname)) && method === 'DELETE') {
    db.prepare('DELETE FROM holidays WHERE date = ?').run(m[1]);
    logAudit(actor, 'holiday.remove', 'holiday', m[1], '', ip);
    return sendJson(res, 200, { ok: true, holidays: db.prepare('SELECT * FROM holidays ORDER BY date').all() });
  }
  if (pathname === '/api/admin/slots/block' && method === 'POST') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    if (!slots.isDateStr(body.date) || !/^\d{2}:\d{2}$/.test(body.time || '')) return sendError(res, 400, 'slot', 'date + time required');
    db.prepare('INSERT INTO slot_blocks(date, time, reason, created_at) VALUES(?,?,?,?) ON CONFLICT(date, time) DO UPDATE SET reason = excluded.reason').run(body.date, body.time, String(body.reason || 'Blocked').slice(0, 120), nowIso());
    logAudit(actor, 'slot.block', 'slot', body.date + ' ' + body.time, String(body.reason || ''), ip);
    return sendJson(res, 200, { ok: true, schedule: buildSchedule(body.date) });
  }
  if (pathname === '/api/admin/slots/block' && method === 'DELETE') {
    const date = url.searchParams.get('date'), time = url.searchParams.get('time');
    if (!date || !time) return sendError(res, 400, 'slot', 'date + time required');
    db.prepare('DELETE FROM slot_blocks WHERE date = ? AND time = ?').run(date, time);
    logAudit(actor, 'slot.unblock', 'slot', date + ' ' + time, '', ip);
    return sendJson(res, 200, { ok: true, schedule: buildSchedule(date) });
  }
  if (pathname === '/api/admin/outbox' && method === 'GET') {
    const status = url.searchParams.get('status') || '';
    const rows = status && ['queued', 'sent', 'delivered', 'read', 'failed'].indexOf(status) !== -1
      ? db.prepare('SELECT n.*, a.ref AS ref, a.phone AS appt_phone, a.name AS appt_name FROM notifications n LEFT JOIN appointments a ON a.id = n.appointment_id WHERE n.status = ? ORDER BY n.id DESC LIMIT 200').all(status)
      : db.prepare('SELECT n.*, a.ref AS ref, a.phone AS appt_phone, a.name AS appt_name FROM notifications n LEFT JOIN appointments a ON a.id = n.appointment_id ORDER BY n.id DESC LIMIT 200').all();
    return sendJson(res, 200, { ok: true, items: rows, wa: wa.status() });
  }
  if ((m = /^\/api\/admin\/outbox\/(\d+)\/(sent|send)$/.exec(pathname)) && method === 'POST') {
    const id = parseInt(m[1], 10);
    const n = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
    if (!n) return sendError(res, 404, 'not_found', 'Not found');
    if (m[2] === 'sent') {
      db.prepare("UPDATE notifications SET status = 'sent', sent_at = ?, error = '' WHERE id = ?").run(nowIso(), id);
      logAudit(actor, 'outbox.mark_sent', 'notification', String(id), n.kind, ip);
      return sendJson(res, 200, { ok: true, item: db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) });
    }
    if (!wa.cfg().cloudConfigured) return sendError(res, 409, 'cloud_off', 'WhatsApp Cloud API is not configured. Open the wa.me draft from the outbox and mark it sent.');
    const tpl = n.kind;
    let templateParams = [];
    try { templateParams = JSON.parse(n.template_params || '[]'); } catch (_) {}
    if (!Array.isArray(templateParams)) templateParams = [];
    const sent = n.recipient === 'clinic'
      ? await wa.sendClinicAlert(tpl, templateParams)
      : await wa.sendCloud(n.recipient, tpl, templateParams);
    if (!sent.ok) {
      db.prepare('UPDATE notifications SET error = ? WHERE id = ?').run(sent.error, id);
      return sendError(res, 502, 'send_failed', sent.error);
    }
    db.prepare("UPDATE notifications SET status = 'sent', sent_at = ?, wa_message_id = ?, error = '' WHERE id = ?").run(nowIso(), sent.id || '', id);
    return sendJson(res, 200, { ok: true, item: db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) });
  }
  if (pathname === '/api/admin/conversations' && method === 'GET') {
    return sendJson(res, 200, { ok: true, conversations: chat.listSessions(url.searchParams.get('limit') || 80) });
  }
  if ((m = /^\/api\/admin\/conversations\/([a-z0-9\-_:]{4,80})$/i.exec(pathname)) && method === 'GET') {
    return sendJson(res, 200, { ok: true, sessionId: m[1], messages: chat.getMessages(m[1]) });
  }
  if ((m = /^\/api\/admin\/conversations\/([a-z0-9\-_:]{4,80})\/messages$/i.exec(pathname)) && method === 'POST') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'JSON required'); }
    const text = String(body.body || '').trim().slice(0, 2000);
    if (!text) return sendError(res, 422, 'message', 'Write a message first.');
    const sid = m[1];
    const sess = db.prepare('SELECT id FROM chat_sessions WHERE id = ?').get(sid);
    if (!sess) return sendError(res, 404, 'not_found', 'Conversation not found.');
    const now = nowIso();
    const inserted = db.prepare('INSERT INTO messages (session_id, role, body, created_at) VALUES (?,?,?,?)').run(sid, 'assistant', text, now);
    db.prepare('UPDATE chat_sessions SET updated_at = ? WHERE id = ?').run(now, sid);
    logAudit(actor, 'conversation.reply', 'session', sid, 'staff reply saved', ip);
    const message = db.prepare('SELECT id, session_id, role, body, appointment_id, created_at FROM messages WHERE id = ?').get(Number(inserted.lastInsertRowid));
    return sendJson(res, 200, { ok: true, message });
  }
  if (pathname === '/api/admin/audit' && method === 'GET') {
    return sendJson(res, 200, { ok: true, entries: db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 120').all() });
  }
  if (pathname === '/api/admin/password' && method === 'POST') {
    let body; try { body = await readJson(req); } catch (e) { return sendError(res, e.status || 400, e.code, 'Invalid request'); }
    const row = db.prepare('SELECT * FROM staff WHERE id = ?').get(staff.id);
    if (!verifyPassword(String(body.current || ''), row.password_hash)) return sendError(res, 401, 'bad_credentials', 'Current password is incorrect.');
    const next = String(body.next || '');
    if (next.length < 12 || next.length > 200) return sendError(res, 422, 'weak', 'Use a new password between 12 and 200 characters.');
    db.prepare('UPDATE staff SET password_hash = ? WHERE id = ?').run(hashPassword(next), staff.id);
    db.prepare('DELETE FROM admin_sessions WHERE staff_id = ? AND token_hash != ?').run(staff.id, sha256(parseCookies(req).cs_admin || ''));
    logAudit(actor, 'password.change', 'staff', String(staff.id), '', ip);
    return sendJson(res, 200, { ok: true });
  }
  if (pathname === '/api/admin/export' && method === 'GET') {
    const type = url.searchParams.get('type') || 'appointments';
    if (type !== 'appointments') return sendError(res, 400, 'type', 'Unsupported export');
    const rows = appts.listAppointments({ all: true });
    const head = ['ref', 'name', 'phone', 'concern', 'request_type', 'availability', 'date', 'time', 'status', 'source', 'notes', 'created_at'];
    const csvCell = (value) => {
      let s = String(value == null ? '' : value).replace(/[\r\n]+/g, ' ');
      if (/^[\s]*[=+\-@]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const csv = [head.map(csvCell).join(',')].concat(rows.map((r) => head.map((h) => csvCell(r[h])).join(','))).join('\r\n');
    logAudit(actor, 'export.appointments', 'appointments', '', String(rows.length), ip);
    return send(res, 200, '\ufeff' + csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="click-srushti-appointments.csv"' });
  }
  return sendError(res, 404, 'not_found', 'Unknown admin endpoint');
}

function buildSchedule(date) {
  const info = slots.dayInfo(date);
  const apptsByTime = {};
  for (const a of db.prepare("SELECT * FROM appointments WHERE date = ? AND request_type = 'appointment' AND status IN ('new','confirmed','in_consult','visited','follow_up','no_show')").all(date)) apptsByTime[a.time] = a;
  const blocks = {};
  for (const b of db.prepare('SELECT * FROM slot_blocks WHERE date = ?').all(date)) blocks[b.time] = b;
  const rows = info.slots.map((s) => {
    const a = apptsByTime[s.time] || null;
    if (a) return { time: s.time, label: s.label, state: 'booked', appointment: { id: a.id, ref: a.ref, name: a.name, phone: a.phone, status: a.status, concern: a.concern } };
    if (blocks[s.time]) return { time: s.time, label: s.label, state: 'blocked', blockId: null, reason: blocks[s.time].reason };
    return { time: s.time, label: s.label, state: s.status === 'past' ? 'past' : 'free' };
  });
  return { date: date, label: slots.prettyDate(date, 'en-IN'), weekday: info.weekday, today: info.today, closed: info.closed, closedReason: info.closedReason, slots: rows, freeCount: rows.filter((r) => r.state === 'free').length, total: rows.length };
}

const SETTING_RULES = {
  opd_start: (v) => validClock(v),
  opd_end: (v) => validClock(v),
  slot_minutes: (v) => /^\d{2}$/.test(v) && parseInt(v, 10) >= 10 && parseInt(v, 10) <= 120,
  working_days: (v) => v === '' || (/^[0-6](,[0-6]){0,6}$/.test(v) && new Set(v.split(',')).size === v.split(',').length),
  max_days_ahead: (v) => /^\d{1,2}$/.test(v) && parseInt(v, 10) >= 1 && parseInt(v, 10) <= 90,
  lead_minutes: (v) => /^\d{1,3}$/.test(v) && parseInt(v, 10) >= 0 && parseInt(v, 10) <= 240,
  notify_doctor: (v) => v === '0' || v === '1',
  doctor_whatsapp: (v) => v === '' || /^(?:\+91|91)?[6-9]\d{9}$/.test(v.replace(/[\s()-]/g, '')),
  doctor_template_approved: (v) => v === '0' || v === '1',
  n8n_enabled: (v) => v === '0' || v === '1',
  n8n_webhook_url: (v) => automation.safeWebhookUrl(v),
  n8n_webhook_secret: (v) => v === '' || (v.length >= 24 && v.length <= 200)
};
function safeAdminSettings() {
  const out = settingsMap();
  delete out.n8n_webhook_secret;
  out.n8n_secret_set = automation.config().secretSet ? '1' : '0';
  return out;
}
function validClock(value) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(value));
  return !!m && Number(m[1]) <= 23 && Number(m[2]) <= 59;
}
function saveSettings(body) {
  const keys = Object.keys(body || {});
  const merged = Object.assign({}, settingsMap());
  const updates = [];
  for (const k of keys) {
    if (!SETTING_RULES[k]) continue;
    const v = String(body[k]);
    if (!SETTING_RULES[k](v)) return 'Invalid value for ' + k;
    if (k === 'n8n_webhook_secret' && v === '') continue;
    merged[k] = v;
    updates.push([k, v]);
  }
  if (Object.prototype.hasOwnProperty.call(body || {}, 'n8n_enabled') && String(body.n8n_enabled) === '1' && !String(merged.n8n_webhook_url || '').trim()) {
    return 'Add your n8n webhook URL before enabling delivery.';
  }
  if (!updates.length) return 'Nothing to update';
  /* validate the complete merged state BEFORE writing anything (atomic) */
  const scheduleKeys = ['opd_start', 'opd_end', 'slot_minutes', 'working_days'];
  const scheduleTouched = updates.some(([k]) => scheduleKeys.indexOf(k) !== -1);
  const configured = getSetting('schedule_configured', '0') === '1';
  if (scheduleTouched && !configured && !scheduleKeys.every((k) => Object.prototype.hasOwnProperty.call(body, k))) {
    return 'Set OPD start, OPD end, slot length and working days together before enabling booking.';
  }
  if ((scheduleTouched || configured) && !merged.working_days) return 'Choose at least one working day.';
  if (slots.parseHM(merged.opd_start) >= slots.parseHM(merged.opd_end)) return 'OPD start must be before OPD end';
  if (parseInt(merged.slot_minutes, 10) > (slots.parseHM(merged.opd_end) - slots.parseHM(merged.opd_start))) return 'Slot length is longer than the OPD window';
  for (const [k, v] of updates) setSetting(k, v);
  if (updates.some(([k]) => k === 'doctor_template_approved')) {
    db.prepare("UPDATE templates SET approved = ?, updated_at = ? WHERE name = 'doctor_new_booking'")
      .run(merged.doctor_template_approved === '1' ? 1 : 0, nowIso());
  }
  if (scheduleTouched) setSetting('schedule_configured', '1');
  return null;
}

/* ------------------------------------------------------------------ static */
function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  if (rel.indexOf('\0') !== -1 || rel.indexOf('..') !== -1) return send(res, 400, 'Bad request', { 'Content-Type': 'text/plain' });
  if (!isPublicStatic(rel)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT)) return send(res, 400, 'Bad request', { 'Content-Type': 'text/plain' });
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    const ext = path.extname(file).toLowerCase();
    const etag = 'W/"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"';
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300', 'ETag': etag, 'Last-Modified': st.mtime.toUTCString() };
    if (ext === '.html' && rel === '/admin.html') headers['X-Robots-Tag'] = 'noindex, nofollow';
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, baseHeaders(headers)); return res.end(); }
    res.writeHead(200, baseHeaders(headers));
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

/* ------------------------------------------------------------------ router */
const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://' + (req.headers.host || 'localhost')); } catch (e) { return send(res, 400, 'Bad request', { 'Content-Type': 'text/plain' }); }
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/admin' || pathname === '/admin/') pathname = '/admin.html';
  const method = req.method || 'GET';
  let m;
  try {
    if (pathname.indexOf('/api/') === 0) {
      if (pathname === '/api/health' && method === 'GET') {
        return sendJson(res, 200, { ok: true, name: 'Srushti Clinic local server', time: nowIso(), crm: true, whatsapp: wa.status(), scheduleConfigured: getSetting('schedule_configured', '0') === '1' });
      }
      if (pathname === '/api/slots' && method === 'GET') return await apiSlots(req, res, url);
      if (pathname === '/api/profile' && method === 'GET') return sendJson(res, 200, { ok: true, profile: doctorProfile() });
      if (pathname === '/api/appointments' && method === 'POST') return await apiCreateAppointment(req, res);
      if (pathname === '/api/chat' && method === 'POST') return await apiChat(req, res);
      if (pathname === '/api/site-content' && method === 'GET') return sendJson(res, 200, content.publicPayload());
      if (pathname === '/api/cases' && method === 'GET') return sendJson(res, 200, { ok: true, cases: library.listPublicCases() });
      if ((m = /^\/api\/cases\/(\d+)\/(before|after)$/.exec(pathname)) && method === 'GET') {
        const img = library.getCaseImage(parseInt(m[1], 10), m[2], false);
        if (!img) return sendError(res, 404, 'not_found', 'Photo not available');
        return send(res, 200, img.buffer, { 'Content-Type': img.mime, 'Cache-Control': 'no-store, private' });
      }
      if (pathname === '/api/reviews' && method === 'GET') return sendJson(res, 200, { ok: true, reviews: library.listPublicReviews(), googleReviewUrl: library.googleReviewUrl() });
      if (pathname === '/api/whatsapp/webhook' && method === 'GET') return webhookVerify(req, res, url);
      if (pathname === '/api/whatsapp/webhook' && method === 'POST') return await webhookReceive(req, res);
      if (pathname === '/api/internal/reminders' && method === 'POST') {
        const secret = String(req.headers['x-cron-secret'] || '');
        const expected = process.env.CRON_SECRET || '';
        let ok = false;
        if (expected && secret) {
          const a = Buffer.from(secret), b = Buffer.from(expected);
          ok = a.length === b.length && crypto.timingSafeEqual(a, b);
        }
        if (!ok) {
          const member = getStaff(req);
          if (member && sameOrigin(req)) ok = true;
        }
        if (!ok) return sendError(res, 401, 'cron_auth', 'Send x-cron-secret or sign in as staff.');
        const scheduled = dueAppointmentReminders();
        return sendJson(res, 200, { ok: true, scheduled: scheduled, time: nowIso() });
      }
      if (pathname.indexOf('/api/admin/') === 0) return await handleAdmin(req, res, url, method);
      return sendError(res, 404, 'not_found', 'Unknown API endpoint');
    }
    if (method !== 'GET' && method !== 'HEAD') return send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain' });
    return serveStatic(req, res, pathname === '/' ? '/' : pathname);
  } catch (e) {
    if (e && (e.code === 'too_large' || e.code === 'bad_json' || e.code === 'json_required')) return sendError(res, e.status || 400, e.code, 'Invalid request');
    console.error('[error]', method, pathname, e && e.stack || e);
    try { return sendError(res, 500, 'server_error', 'Something went wrong on the server.'); } catch (_) {}
  }
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    dueAppointmentReminders();
    console.log('Srushti Clinic server running:  http://' + HOST + ':' + PORT + '/');
    console.log('Admin panel:                   http://' + HOST + ':' + PORT + '/admin');
    console.log('WhatsApp mode:                 ' + wa.cfg().mode + (wa.cfg().cloudConfigured ? '' : ' (outbox — add WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID to send via Cloud API)'));
    adminSeed.initialCredentials.forEach((c) => console.log('One-time admin password for ' + c.username + ': ' + c.password + ' (save it now; change it in Admin → Settings → Password)'));
  });
}

module.exports = { server, buildSchedule, saveSettings };
