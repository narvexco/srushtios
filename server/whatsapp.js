/* Click Srushti — WhatsApp delivery layer.
   Two modes:
     • cloud  : WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID set → sends approved templates via Meta WhatsApp Cloud API.
     • outbox : no credentials yet → every notification is queued in SQLite with a wa.me draft link that staff
                can open and send in one tap from the admin panel (nothing is reported as sent until it is). */
'use strict';

const crypto = require('crypto');
const { db, nowIso, getSetting, logAudit } = require('./db');

const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || 'v21.0';

function cfg() {
  const token = process.env.WHATSAPP_TOKEN || '';
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
  const appSecret = process.env.WHATSAPP_APP_SECRET || '';
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN || '';
  const mode = (token && phoneId) ? 'cloud' : 'outbox';
  return {
    mode, token, phoneId, appSecret, verifyToken,
    cloudConfigured: mode === 'cloud',
    webhookConfigured: !!(appSecret && verifyToken),
    templateLang: process.env.WHATSAPP_TEMPLATE_LANG || 'en'
  };
}

/* Safe subset for admin screens; API credentials must stay server-side. */
function status() {
  const c = cfg();
  return {
    mode: c.mode, cloudConfigured: c.cloudConfigured, webhookConfigured: c.webhookConfigured,
    doctorRecipientConfigured: !!clinicRecipient(),
    doctorTemplateApproved: !!(getTemplate('doctor_new_booking') || {}).approved,
    templateLang: c.templateLang
  };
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

module.exports = { cfg, status, toWaNumber, digits, waLink, notify, renderBody, getTemplate, verifySignature, handleWebhook, sendCloud, sendClinicAlert, sendTextCloud, autoReply };
