/* Optional n8n webhook bridge. Patient data leaves this CRM only after an admin
   configures a webhook and enables delivery in Admin → Settings. */
'use strict';

const crypto = require('crypto');
const { getSetting, logAudit, nowIso } = require('./db');

function config() {
  const url = String(getSetting('n8n_webhook_url', '') || '').trim();
  const secret = String(getSetting('n8n_webhook_secret', '') || '');
  return {
    enabled: getSetting('n8n_enabled', '0') === '1',
    configured: !!url,
    url,
    secretSet: !!secret
  };
}

function safeWebhookUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return true;
  if (raw.length > 500) return false;
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.hash) return false;
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].indexOf(url.hostname) !== -1;
  } catch (_) { return false; }
}

async function publish(event, data) {
  const c = config();
  if (!c.enabled || !c.configured) return { ok: false, skipped: true, reason: 'disabled' };
  const secret = String(getSetting('n8n_webhook_secret', '') || '');
  const body = JSON.stringify({
    source: 'click-srushti-crm',
    event: String(event || 'unknown').slice(0, 80),
    occurredAt: nowIso(),
    data: data || {}
  });
  const headers = { 'content-type': 'application/json', 'x-click-srushti-event': String(event || 'unknown').slice(0, 80) };
  if (secret) headers['x-click-srushti-signature'] = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(c.url, { method: 'POST', headers, body, signal: controller.signal, redirect: 'error' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    logAudit('n8n', 'webhook.delivered', 'integration', String(event || ''), 'HTTP ' + response.status, '');
    return { ok: true, status: response.status };
  } catch (error) {
    const reason = error && error.name === 'AbortError' ? 'timeout' : String(error && error.message || 'request failed').slice(0, 120);
    logAudit('n8n', 'webhook.failed', 'integration', String(event || ''), reason, '');
    return { ok: false, error: reason };
  } finally {
    clearTimeout(timer);
  }
}

function appointmentData(a) {
  return {
    ref: a.ref,
    name: a.name,
    phone: a.phone,
    concern: a.concern,
    requestType: a.request_type,
    availability: a.availability,
    date: a.date,
    time: a.time,
    status: a.status,
    source: a.source
  };
}

async function test() {
  const c = config();
  if (!c.enabled || !c.configured) return { ok: false, error: 'Save a webhook URL and enable n8n first.' };
  return publish('integration.test', { message: 'Srushti Clinic test event. No patient data is included.' });
}

module.exports = { config, safeWebhookUrl, publish, appointmentData, test };
