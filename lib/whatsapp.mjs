import { createHmac, timingSafeEqual } from 'node:crypto';
import '../js/supabase-config.js';

export const projectUrl = () => (process.env.SUPABASE_URL || 'https://apldkidoxyncwsjkgldv.supabase.co').replace(/\/$/, '');
export const databaseKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
export const accessToken = () => process.env.WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_TOKEN || '';
export function configurationStatus() {
  const fields = { database: Boolean(databaseKey()), phoneId: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID),
    accessToken: Boolean(accessToken()), appSecret: Boolean(process.env.WHATSAPP_APP_SECRET),
    verifyToken: Boolean(process.env.WHATSAPP_VERIFY_TOKEN) };
  const cloudConfigured = fields.database && fields.phoneId && fields.accessToken;
  const webhookConfigured = fields.database && fields.phoneId && fields.appSecret && fields.verifyToken;
  return { fields, cloudConfigured, webhookConfigured, configured: cloudConfigured && webhookConfigured };
}
export const configured = () => configurationStatus().cloudConfigured;
export function equalSecret(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}
export function validSignature(raw, header) {
  if (!process.env.WHATSAPP_APP_SECRET || !/^sha256=[a-f0-9]{64}$/i.test(header || '')) return false;
  const expected = 'sha256=' + createHmac('sha256', process.env.WHATSAPP_APP_SECRET).update(raw).digest('hex');
  return equalSecret(expected, header);
}
export function reply(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}
export async function db(path, { token, method = 'GET', body, prefer } = {}) {
  const key = databaseKey();
  if (!key) throw new Error('Database is not configured.');
  const headers = { apikey: key };
  if (token) headers.Authorization = 'Bearer ' + token;
  else if (!key.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + key;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(projectUrl() + path, { method, headers, redirect: 'error',
    body: body === undefined ? undefined : JSON.stringify(body) });
  if (!response.ok) throw new Error('Database request failed (' + response.status + ').');
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
export async function staffToken(request) {
  const match = /^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization') || '');
  if (!match) return null;
  try {
    const publicConfig = globalThis.CS_SUPABASE_CONFIG || {};
    const key = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY ||
      (projectUrl() === publicConfig.url ? publicConfig.anonKey : '');
    if (!key) return null;
    const headers = { apikey: key, Authorization: 'Bearer ' + match[1], 'Content-Type': 'application/json' };
    const userResponse = await fetch(projectUrl() + '/auth/v1/user', { headers, redirect: 'error' });
    if (!userResponse.ok || !(await userResponse.json())?.id) return null;
    const staffResponse = await fetch(projectUrl() + '/rest/v1/rpc/is_clinic_staff', {
      method: 'POST', headers, body: '{}', redirect: 'error'
    });
    return staffResponse.ok && await staffResponse.json() === true ? match[1] : null;
  } catch (_) { return null; }
}
export function messageText(message) {
  const t = message.type;
  if (t === 'text') return message.text?.body || '';
  if (t === 'button') return message.button?.text || '[Button response]';
  if (t === 'interactive') return message.interactive?.button_reply?.title || message.interactive?.list_reply?.title || '[Interactive response]';
  if (t === 'location') return '[Location shared]';
  if (message[t]?.caption) return '[' + String(t).slice(0, 30) + '] ' + String(message[t].caption).slice(0, 4000);
  return '[' + String(t || 'message').slice(0, 30) + ' received]';
}
export async function recordMessage(id, phone, name, body, time, direction) {
  return db('/rest/v1/rpc/clinic_record_whatsapp', { method: 'POST', body: {
    message_id: id, phone, patient_name: name || '', message_body: body, message_time: time, direction
  } });
}
