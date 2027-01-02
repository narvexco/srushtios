import { configured, accessToken, staffToken, db, recordMessage, reply } from '../../lib/whatsapp.mjs';
import { rateLimit, clientIp } from '../../lib/redis.mjs';

export async function POST(request) {
  const rl = await rateLimit('wa:send:' + clientIp(request), 30, 60);
  if (!rl.allowed) return reply({ error: 'Rate limit reached. Please wait a moment.' }, 429);
  if (!configured()) return reply({ error: 'WhatsApp Cloud API is not configured.' }, 503);
  const token = await staffToken(request);
  if (!token) return reply({ error: 'Staff sign-in required.' }, 401);
  if (Number(request.headers.get('content-length') || 0) > 10000) return reply({ error: 'Request too large.' }, 413);
  let input;
  try { input = await request.json(); } catch (_) { return reply({ error: 'Invalid request.' }, 400); }
  let payload, notification, phone, text, renderedTemplate;
  try {
    if (Number.isSafeInteger(input.notificationId) && input.notificationId > 0) {
      const id = input.notificationId;
      const rows = await db('/rest/v1/notifications?id=eq.' + id + '&select=*', { token });
      notification = rows?.[0];
      if (!notification || notification.status !== 'queued') return reply({ error: 'Notification is unavailable or already processed.' }, 409);
      phone = String(notification.recipient || '').replace(/\D/g, '');
      if (phone.length === 10) phone = '91' + phone;
      if (!/^\d{11,15}$/.test(phone)) return reply({ error: 'Invalid recipient.' }, 422);
      const templates = await db('/rest/v1/templates?name=eq.' + encodeURIComponent(notification.kind) + '&approved=eq.1&select=name,body', { token });
      if (!templates?.length) return reply({ error: 'Approve this WhatsApp template in the CRM first.' }, 422);
      const localPhone = phone.length === 12 && phone.startsWith('91') ? phone.slice(2) : phone;
      if (notification.kind === 'doctor_new_booking') {
        const docSettings = await db('/rest/v1/settings?key=eq.doctor_whatsapp&select=value', { token });
        const docDigits = String(docSettings?.[0]?.value || '').replace(/\D/g, '').slice(-10);
        if (!docDigits || docDigits !== localPhone) return reply({ error: 'Doctor alert number does not match CRM settings.' }, 422);
      } else {
        const patients = await db('/rest/v1/patients?phone=eq.' + encodeURIComponent(localPhone) + '&select=opt_in,stopped', { token });
        if (!patients?.[0]?.opt_in || patients[0].stopped) return reply({ error: 'Patient WhatsApp consent is required.' }, 422);
      }
      let params;
      try { params = JSON.parse(notification.template_params || '[]'); } catch (_) { params = []; }
      if (!Array.isArray(params)) return reply({ error: 'Invalid template parameters.' }, 422);
      renderedTemplate = String(templates[0].body || '').replace(/\{\{\s*(\d+)\s*\}\}/g,
        (match, n) => params[Number(n) - 1] == null ? match : String(params[Number(n) - 1]));
      payload = { type: 'template', template: { name: notification.kind,
        language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
        ...(params.length ? { components: [{ type: 'body', parameters: params.map(p => ({ type: 'text', text: String(p).slice(0, 1024) })) }] } : {}) } };
      const claim = await db('/rest/v1/notifications?id=eq.' + id + '&status=eq.queued', {
        token, method: 'PATCH', body: { status: 'sending', error: '' }, prefer: 'return=representation'
      });
      if (!claim?.length) return reply({ error: 'Notification is already being processed.' }, 409);
    } else {
      const sid = String(input.sessionId || '');
      text = String(input.body || '').trim();
      if (!/^phone:\d{11,15}$/.test(sid) || !text || text.length > 2000) return reply({ error: 'Invalid conversation or message.' }, 422);
      const sessions = await db('/rest/v1/chat_sessions?id=eq.' + encodeURIComponent(sid) + '&select=state', { token });
      let state;
      try { state = JSON.parse(sessions?.[0]?.state || '{}'); } catch (_) { state = {}; }
      phone = sid.slice(6);
      if ((state.channel !== 'whatsapp' && state.channel !== 'clinic') || state.phone !== phone) return reply({ error: 'This is not a connected WhatsApp conversation.' }, 422);
      payload = { type: 'text', text: { body: text } };
    }
    const version = process.env.WHATSAPP_GRAPH_VERSION || 'v23.0';
    if (!/^v\d+\.\d+$/.test(version)) throw new Error('Invalid API version.');
    let response;
    try {
      response = await fetch('https://graph.facebook.com/' + version + '/' + encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID) + '/messages', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { Authorization: 'Bearer ' + accessToken(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: phone, ...payload })
      });
    } catch (_) {
      if (notification) await db('/rest/v1/notifications?id=eq.' + notification.id, { method: 'PATCH', body: { status: 'unknown', error: 'Delivery outcome unknown. Check WhatsApp before retrying.' } });
      return reply({ error: 'Delivery outcome unknown. Check WhatsApp before retrying.' }, 502);
    }
    const result = await response.json().catch(() => ({}));
    const id = result.messages?.[0]?.id;
    if (!response.ok || !id) {
      if (notification) await db('/rest/v1/notifications?id=eq.' + notification.id, { method: 'PATCH', body: { status: 'failed', error: 'WhatsApp rejected the message.' } });
      return reply({ error: 'WhatsApp rejected the message. Check the template and messaging window.' }, 422);
    }
    const time = new Date().toISOString();
    try {
      if (notification) await db('/rest/v1/notifications?id=eq.' + notification.id, { method: 'PATCH', body: {
        status: 'sent', sent_at: time, wa_message_id: id, error: '', ...(renderedTemplate ? { body: renderedTemplate } : {})
      } });
      else await recordMessage(id, phone, '', text, time, 'outbound');
    } catch (_) { return reply({ error: 'WhatsApp accepted the message, but the CRM could not save it. Do not resend.' }, 502); }
    return reply({ ok: true, messageId: id });
  } catch (_) { return reply({ error: 'Could not process the WhatsApp request.' }, 503); }
}
