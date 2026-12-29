/* Click Srushti — WhatsApp delivery layer.
   Two modes:
     • cloud  : WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID set → sends approved templates via Meta WhatsApp Cloud API.
     • outbox : no credentials yet → every notification is queued in SQLite with a wa.me draft link that staff
                can open and send in one tap from the admin panel (nothing is reported as sent until it is). */
'use strict';

const crypto = require('crypto');
const { db, nowIso, getSetting, setSetting, logAudit } = require('./db');

const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || 'v21.0';
const SECRET_KEYS = { token: ['WHATSAPP_TOKEN', 'wa_token'], phoneId: ['WHATSAPP_PHONE_NUMBER_ID', 'wa_phone_number_id'], appSecret: ['WHATSAPP_APP_SECRET', 'wa_app_secret'], verifyToken: ['WHATSAPP_VERIFY_TOKEN', 'wa_verify_token'], wabaId: ['WHATSAPP_WABA_ID', 'wa_waba_id'], templateLang: ['WHATSAPP_TEMPLATE_LANG', 'wa_template_lang'] };

/* Credentials resolve from environment variables first, then from values saved in the CRM (server-side SQLite). */
function resolve(key) {
  const [envKey, settingKey] = SECRET_KEYS[key];
  const envVal = process.env[envKey] || '';
  if (envVal) return { value: envVal, source: 'env' };
  const dbVal = getSetting(settingKey, '') || '';
  return { value: dbVal, source: dbVal ? 'db' : 'none' };
}
function cfg() {
  const token = resolve('token').value;
  const phoneId = resolve('phoneId').value;
  const appSecret = resolve('appSecret').value;
  const verifyToken = resolve('verifyToken').value;
  const wabaId = resolve('wabaId').value;
  const mode = (token && phoneId) ? 'cloud' : 'outbox';
  return {
    mode, token, phoneId, appSecret, verifyToken, wabaId,
    cloudConfigured: mode === 'cloud',
    webhookConfigured: !!(appSecret && verifyToken),
    templateLang: resolve('templateLang').value || 'en'
  };
}

/* Safe subset for admin screens; API credentials must stay server-side. */
function status() {
  const c = cfg();
  return {
    mode: c.mode, cloudConfigured: c.cloudConfigured, webhookConfigured: c.webhookConfigured,
    doctorRecipientConfigured: !!clinicRecipient(),
    doctorTemplateApproved: !!(getTemplate('doctor_new_booking') || {}).approved,
    templateLang: c.templateLang, autoConfirm: getSetting('wa_auto_confirm', '0') === '1',
    businessNumber: getSetting('wa_business_number', '') || '', remindersEnabled: getSetting('wa_reminders', '1') !== '0'
  };
}

/* True only when auto-confirm can really deliver a confirmation template to the patient. */
function autoConfirmReady() {
  return getSetting('wa_auto_confirm', '0') === '1' && cfg().cloudConfigured && !!(getTemplate('appointment_confirmed') || {}).approved;
}

/* Richer status for the CRM WhatsApp panel (still no secret values). */
function adminStatus() {
  const c = cfg();
  const src = {};
  for (const k of Object.keys(SECRET_KEYS)) src[k] = resolve(k).source;
  const tok = c.token;
  return Object.assign(status(), {
    phoneNumberId: c.phoneId, wabaId: c.wabaId,
    tokenMasked: tok ? '••••' + tok.slice(-4) : '', tokenSource: src.token, phoneIdSource: src.phoneId,
    wabaIdSource: src.wabaId, appSecretSource: src.appSecret, verifyTokenSource: src.verifyToken, langSource: src.templateLang,
    autoConfirmReady: autoConfirmReady(), graphVersion: GRAPH_VERSION,
    doctorWhatsapp: clinicRecipient(), notifyDoctor: getSetting('notify_doctor', '1') !== '0',
    webhookUrl: '/api/whatsapp/webhook', cronSecretConfigured: !!process.env.CRON_SECRET
  });
}

function listTemplates() {
  return db.prepare('SELECT name, category, body, approved, edited, meta_status, updated_at FROM templates ORDER BY id').all().map((t) => {
    const nums = [];
    String(t.body).replace(/\{\{(\d+)\}\}/g, (m, n) => { nums.push(parseInt(n, 10)); return m; });
    t.params = nums.length ? Math.max.apply(null, nums) : 0;
    return t;
  });
}

/* Save CRM-entered connection settings. Environment-managed values are skipped (env always wins). */
function saveConfig(body) {
  body = body || {};
  const phoneOk = (v) => v === '' || /^(\+?91|0)?[6-9]\d{9}$/.test(String(v).replace(/[\s()-]/g, ''));
  const rules = {
    token: { key: 'wa_token', ok: (v) => v === '' || /^[A-Za-z0-9._~+/=-]{20,512}$/.test(v), err: 'Access token looks invalid.' },
    phoneNumberId: { key: 'wa_phone_number_id', ok: (v) => v === '' || /^\d{5,30}$/.test(v), err: 'Phone number ID must be digits only.' },
    wabaId: { key: 'wa_waba_id', ok: (v) => v === '' || /^\d{5,30}$/.test(v), err: 'WhatsApp Business Account ID must be digits only.' },
    appSecret: { key: 'wa_app_secret', ok: (v) => v === '' || /^[a-fA-F0-9]{16,128}$/.test(v), err: 'App secret must be the hexadecimal App Secret from Meta.' },
    verifyToken: { key: 'wa_verify_token', ok: (v) => v === '' || /^[A-Za-z0-9_-]{16,128}$/.test(v), err: 'Verify token must be 16–128 letters, digits, - or _.' },
    templateLang: { key: 'wa_template_lang', ok: (v) => v === '' || /^[a-z]{2,3}(_[A-Za-z]{2,4})?$/.test(v), err: 'Template language must look like en or en_US.' },
    businessNumber: { key: 'wa_business_number', ok: phoneOk, err: 'Enter a valid WhatsApp business number.' },
    doctorWhatsapp: { key: 'doctor_whatsapp', ok: phoneOk, err: 'Enter a valid doctor WhatsApp number.' }
  };
  let count = 0;
  for (const field of Object.keys(rules)) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
    const value = String(body[field] == null ? '' : body[field]).trim();
    if (!rules[field].ok(value)) return rules[field].err;
    const envKey = field === 'doctorWhatsapp' ? '' : SECRET_KEYS[field] && SECRET_KEYS[field][0];
    if (envKey && process.env[envKey]) continue; /* env-managed */
    if (value === '') db.prepare('DELETE FROM settings WHERE key = ?').run(rules[field].key);
    else setSetting(rules[field].key, value);
    count++;
  }
  for (const [field, key] of [['notifyDoctor', 'notify_doctor'], ['autoConfirm', 'wa_auto_confirm'], ['remindersEnabled', 'wa_reminders']]) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
    setSetting(key, String(body[field]) === '1' || body[field] === true ? '1' : '0');
    count++;
  }
  return count ? null : 'Nothing to update.';
}

function generateVerifyToken() {
  if (process.env.WHATSAPP_VERIFY_TOKEN) return { ok: false, error: 'WHATSAPP_VERIFY_TOKEN is set in the server environment; change it there instead.' };
  const token = crypto.randomBytes(24).toString('base64url');
  setSetting('wa_verify_token', token);
  return { ok: true, token };
}

/* Real connection test: call Meta Graph API for the configured phone number. */
async function verifyConnection() {
  const c = cfg();
  if (!c.cloudConfigured) return { ok: false, error: 'Add a Meta access token and phone number ID first.' };
  try {
    const res = await fetch('https://graph.facebook.com/' + GRAPH_VERSION + '/' + encodeURIComponent(c.phoneId) + '?fields=display_phone_number,verified_name,quality_rating', {
      headers: { Authorization: 'Bearer ' + c.token }
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: (json.error && json.error.message) || ('Meta API responded ' + res.status) };
    return { ok: true, phone: { displayPhoneNumber: json.display_phone_number || '', verifiedName: json.verified_name || '', qualityRating: json.quality_rating || '' } };
  } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 240) }; }
}

/* Pull approval state of our named templates from Meta WhatsApp Manager. */
async function syncTemplates() {
  const c = cfg();
  if (!c.cloudConfigured || !c.wabaId) return { ok: false, error: 'Save the access token, phone number ID and WhatsApp Business Account ID first.' };
  try {
    const res = await fetch('https://graph.facebook.com/' + GRAPH_VERSION + '/' + encodeURIComponent(c.wabaId) + '/message_templates?fields=name,status,language&limit=100', {
      headers: { Authorization: 'Bearer ' + c.token }
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: (json.error && json.error.message) || ('Meta API responded ' + res.status) };
    const list = Array.isArray(json.data) ? json.data : [];
    const langBase = String(c.templateLang || 'en').split('_')[0];
    let updated = 0;
    for (const tpl of listTemplates()) {
      const matches = list.filter((x) => x.name === tpl.name && (String(x.language || '') === c.templateLang || String(x.language || '').split('_')[0] === langBase));
      if (!matches.length) continue;
      const best = matches.find((x) => x.language === c.templateLang) || matches[0];
      const approved = best.status === 'APPROVED' ? 1 : 0;
      if (approved !== tpl.approved || (best.status || '') !== (tpl.meta_status || '')) {
        db.prepare('UPDATE templates SET approved = ?, meta_status = ?, updated_at = ? WHERE name = ?').run(approved, String(best.status || ''), nowIso(), tpl.name);
        updated++;
      }
    }
    const doc = getTemplate('doctor_new_booking');
    setSetting('doctor_template_approved', doc && doc.approved ? '1' : '0');
    return { ok: true, updated, metaCount: list.length };
  } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 240) }; }
}

function markTemplate(name, patch) {
  const tpl = getTemplate(name);
  if (!tpl) return { ok: false, error: 'Unknown template.' };
  const nextBody = Object.prototype.hasOwnProperty.call(patch || {}, 'body') ? String(patch.body).replace(/\r\n?/g, '\n').slice(0, 1100) : tpl.body;
  if (!nextBody.trim()) return { ok: false, error: 'Template wording cannot be empty.' };
  const nums = [];
  nextBody.replace(/\{\{(\d+)\}\}/g, (m, n) => { nums.push(parseInt(n, 10)); return m; });
  const max = nums.length ? Math.max.apply(null, nums) : 0;
  for (let i = 1; i <= max; i++) if (nums.indexOf(i) < 0) return { ok: false, error: 'Placeholders must be numbered {{1}}…{{' + max + '}} without gaps.' };
  const approved = Object.prototype.hasOwnProperty.call(patch || {}, 'approved') ? (patch.approved === true || patch.approved === 1 || patch.approved === '1' ? 1 : 0) : tpl.approved;
  db.prepare('UPDATE templates SET body = ?, approved = ?, edited = 1, updated_at = ? WHERE name = ?').run(nextBody, approved, nowIso(), name);
  if (name === 'doctor_new_booking') setSetting('doctor_template_approved', approved ? '1' : '0');
  return { ok: true };
}

/* Send one real sample confirmation to a staff phone to verify templates end to end. */
async function sendTest(to) {
  if (!/^(?:\+?91|0)?[6-9]\d{9}$/.test(String(to || '').replace(/[\s()-]/g, ''))) return { ok: false, error: 'Enter a valid 10-digit Indian mobile number.' };
  const c = cfg();
  if (!c.cloudConfigured) return { ok: false, error: 'WhatsApp Cloud API is not configured yet.' };
  const tpl = getTemplate('appointment_confirmed');
  if (!tpl || !tpl.approved) return { ok: false, error: 'Mark the appointment_confirmed template as approved (or sync from Meta) before sending a test.' };
  const today = new Date().toISOString().slice(0, 10);
  const r = await sendCloud(to, 'appointment_confirmed', ['Test Patient', today, '7:00 PM', 'TEST-001']);
  if (!r.ok) return { ok: false, error: r.error };
  logAudit('whatsapp', 'test_message', 'whatsapp', toWaNumber(to), 'template appointment_confirmed');
  return { ok: true, id: r.id || '' };
}

function digits(p) { return String(p || '').replace(/\D/g, ''); }
function toWaNumber(phone) {
  let d = digits(phone);
  if (d.length === 10) d = '91' + d;
  if (d.length === 11 && d.charAt(0) === '0') d = '91' + d.slice(1);
  return d;
}

function getTemplate(name) {
  return db.prepare('SELECT * FROM templates WHERE name = ?').get(name) || null;
}
function clinicRecipient() {
  return getSetting('doctor_whatsapp', process.env.WHATSAPP_DOCTOR_NUMBER || '');
}
function renderBody(tpl, params) {
  return String(tpl || '').replace(/\{\{(\d+)\}\}/g, (m, n) => {
    const i = parseInt(n, 10) - 1;
    return params && params[i] != null ? String(params[i]) : '';
  });
}
function waLink(phone, text) {
  const n = toWaNumber(phone);
  if (n.length < 10) return '';
  return 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '');
}

async function sendCloud(to, templateName, params) {
  const c = cfg();
  if (!c.cloudConfigured) return { ok: false, error: 'cloud_not_configured' };
  const tpl = getTemplate(templateName);
  if (!tpl) return { ok: false, error: 'unknown_template' };
  if (!tpl.approved) {
    /* Meta only delivers pre-approved templates for business-initiated messages */
    return { ok: false, error: 'template_not_approved_in_meta' };
  }
  const body = {
    messaging_product: 'whatsapp',
    to: toWaNumber(to),
    type: 'template',
    template: {
      name: templateName,
      language: { code: c.templateLang },
      components: [{ type: 'body', parameters: (params || []).map((p) => ({ type: 'text', text: String(p) })) }]
    }
  };
  try {
    const res = await fetch('https://graph.facebook.com/' + GRAPH_VERSION + '/' + encodeURIComponent(c.phoneId) + '/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: (json.error && json.error.message) || ('http_' + res.status) };
    const id = (json.messages && json.messages[0] && json.messages[0].id) || '';
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: String(e.message || e).slice(0, 200) };
  }
}

async function sendClinicAlert(templateName, params) {
  if (templateName !== 'doctor_new_booking') return { ok: false, error: 'unsupported_clinic_template' };
  const recipient = clinicRecipient();
  if (!recipient) return { ok: false, error: 'doctor_whatsapp_not_configured' };
  return sendCloud(recipient, templateName, params);
}

/* Free-form reply to a user message received inside WhatsApp's service window. */
async function sendTextCloud(to, text) {
  const c = cfg();
  if (!c.cloudConfigured) return { ok: false, error: 'cloud_not_configured' };
  const body = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toWaNumber(to),
    type: 'text',
    text: { preview_url: false, body: String(text || '').slice(0, 3500) }
  };
  try {
    const res = await fetch('https://graph.facebook.com/' + GRAPH_VERSION + '/' + encodeURIComponent(c.phoneId) + '/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: (json.error && json.error.message) || ('http_' + res.status) };
    return { ok: true, id: (json.messages && json.messages[0] && json.messages[0].id) || '' };
  } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 200) }; }
}

async function autoReply(to, text) {
  const recipient = toWaNumber(to);
  const message = String(text || '').slice(0, 3500);
  const r = db.prepare('INSERT INTO notifications(appointment_id, kind, template_params, recipient, body, status, wa_link, created_at) VALUES(NULL,?,?,?,?,?,?,?)')
    .run('chat_auto_reply', '[]', recipient, message, 'queued', '', nowIso());
  const id = Number(r.lastInsertRowid);
  const out = await sendTextCloud(recipient, message);
  if (out.ok) db.prepare("UPDATE notifications SET status = 'sent', sent_at = ?, wa_message_id = ? WHERE id = ?").run(nowIso(), out.id || '', id);
  else db.prepare('UPDATE notifications SET error = ? WHERE id = ?').run(out.error || 'send_failed', id);
  return Object.assign({ id, status: out.ok ? 'sent' : 'failed' }, out);
}

/* Queue (and when possible send) a templated notification. Never throws. */
async function notify(opts) {
  const tpl = getTemplate(opts.template);
  const body = opts.body || renderBody(tpl ? tpl.body : '', opts.params || []);
  const templateParams = Array.isArray(opts.params) ? opts.params.map((p) => String(p == null ? '' : p)) : [];
  const recipient = opts.recipient || (opts.to ? toWaNumber(opts.to) : 'clinic');
  const isPatient = recipient !== 'clinic' && recipient !== 'doctor';
  const linkRecipient = recipient === 'clinic' ? clinicRecipient() : recipient;
  const link = (isPatient || recipient === 'clinic') && opts.waLink !== false ? waLink(linkRecipient, body) : '';
  const r = db.prepare(
    'INSERT INTO notifications(appointment_id, kind, template_params, recipient, body, status, wa_link, created_at) VALUES(?,?,?,?,?,?,?,?)'
  ).run(opts.appointmentId || null, opts.template || opts.kind || 'note', JSON.stringify(templateParams), recipient, body, 'queued', link, nowIso());
  const id = Number(r.lastInsertRowid);
  const out = { id, kind: opts.template || opts.kind || 'note', status: 'queued', mode: cfg().mode, recipient, body, waLink: link, error: '' };

  if (cfg().cloudConfigured && opts.template && (isPatient || (recipient === 'clinic' && opts.template === 'doctor_new_booking'))) {
    const sent = recipient === 'clinic'
      ? await sendClinicAlert(opts.template, opts.params || [])
      : await sendCloud(recipient, opts.template, opts.params || []);
    if (sent.ok) {
      db.prepare("UPDATE notifications SET status = 'sent', sent_at = ?, wa_message_id = ? WHERE id = ?").run(nowIso(), sent.id || '', id);
      out.status = 'sent';
    } else {
      db.prepare('UPDATE notifications SET error = ? WHERE id = ?').run(sent.error || 'send_failed', id);
      out.error = sent.error || 'send_failed';
    }
  }
  return out;
}

/* Verify Meta webhook signature: X-Hub-Signature-256 = sha256=<hmac of raw body with app secret> */
function verifySignature(rawBody, header) {
  const c = cfg();
  if (!c.appSecret) return false;
  const sig = String(header || '');
  if (!sig.startsWith('sha256=')) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', c.appSecret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
  } catch (e) { return false; }
}

/* Handle a verified webhook payload: dedupe by message/status id, record inbound messages, update delivery status */
function handleWebhook(payload) {
  const summary = { inbound: 0, statuses: 0, duplicates: 0, inboundMessages: [] };
  const entries = Array.isArray(payload && payload.entry) ? payload.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const ch of changes) {
      const v = ch && ch.value ? ch.value : {};
      const messages = Array.isArray(v.messages) ? v.messages : [];
      for (const m of messages) {
        const id = String(m.id || '');
        if (!id) continue;
        if (db.prepare('SELECT 1 AS x FROM webhook_events WHERE id = ?').get('msg:' + id)) { summary.duplicates++; continue; }
        db.prepare('INSERT INTO webhook_events(id, received_at) VALUES(?, ?)').run('msg:' + id, nowIso());
        const from = String(m.from || '');
        const contact = (v.contacts || []).find((x) => String(x.wa_id || '') === from) || {};
        const text = (m.text && m.text.body) || (m.image && m.image.caption) || '';
        const sessId = 'wa:' + from;
        if (!db.prepare('SELECT 1 AS x FROM chat_sessions WHERE id = ?').get(sessId)) {
          db.prepare('INSERT INTO chat_sessions(id, state, created_at, updated_at) VALUES(?,?,?,?)').run(sessId, JSON.stringify({ channel: 'whatsapp', phone: from, contactName: contact.profile && contact.profile.name || '' }), nowIso(), nowIso());
        }
        summary.inbound++;
        if (text) {
          db.prepare('INSERT INTO messages(session_id, role, body, created_at) VALUES(?,?,?,?)').run(sessId, 'user', text.slice(0, 400), nowIso());
          summary.inboundMessages.push({ from: from, text: text.slice(0, 400), sessionId: sessId, id: id });
        }
      }
      const statuses = Array.isArray(v.statuses) ? v.statuses : [];
      for (const st of statuses) {
        const id = String(st.id || '');
        const key = 'st:' + id + ':' + String(st.status || '');
        if (!id) continue;
        if (db.prepare('SELECT 1 AS x FROM webhook_events WHERE id = ?').get(key)) { summary.duplicates++; continue; }
        db.prepare('INSERT INTO webhook_events(id, received_at) VALUES(?, ?)').run(key, nowIso());
        if (st.status === 'delivered' || st.status === 'read') {
          db.prepare("UPDATE notifications SET status = ? WHERE wa_message_id = ?").run(st.status, id);
        } else if (st.status === 'failed') {
          const err = (st.errors && st.errors[0] && st.errors[0].title) || 'delivery_failed';
          db.prepare("UPDATE notifications SET status = 'failed', error = ? WHERE wa_message_id = ?").run(err, id);
        }
        summary.statuses++;
      }
    }
  }
  logAudit('whatsapp', 'webhook', 'webhook', '', JSON.stringify({ inbound: summary.inbound, statuses: summary.statuses, duplicates: summary.duplicates }));
  return summary;
}

module.exports = {
  cfg, status, toWaNumber, digits, waLink, notify, renderBody, getTemplate, verifySignature, handleWebhook, sendCloud, sendClinicAlert, sendTextCloud, autoReply,
  adminStatus, autoConfirmReady, listTemplates, saveConfig, generateVerifyToken, verifyConnection, syncTemplates, markTemplate, sendTest
};
