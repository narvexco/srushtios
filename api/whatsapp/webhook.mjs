import { equalSecret, validSignature, messageText, recordMessage, reply, db, databaseKey } from '../../lib/whatsapp.mjs';
import { rateLimit, clientIp } from '../../lib/redis.mjs';

export async function GET(request) {
  const rl = await rateLimit('wa:webhook-get:' + clientIp(request), 60, 60);
  if (!rl.allowed) return reply({ error: 'Too many requests.' }, 429);
  const q = new URL(request.url).searchParams;
  if (q.get('hub.mode') === 'subscribe' && equalSecret(q.get('hub.verify_token'), process.env.WHATSAPP_VERIFY_TOKEN)) {
    return new Response(q.get('hub.challenge') || '', { headers: { 'Cache-Control': 'no-store' } });
  }
  return reply({ error: 'Verification failed.' }, 403);
}

export async function POST(request) {
  const rl = await rateLimit('wa:webhook:' + clientIp(request), 120, 60);
  if (!rl.allowed) return reply({ error: 'Too many requests.' }, 429);
  if (!process.env.WHATSAPP_APP_SECRET || !process.env.WHATSAPP_PHONE_NUMBER_ID || !databaseKey())
    return reply({ error: 'Webhook is not configured.' }, 503);
  if (Number(request.headers.get('content-length') || 0) > 1048576) return reply({ error: 'Payload too large.' }, 413);
  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length > 1048576) return reply({ error: 'Payload too large.' }, 413);
  if (!validSignature(raw, request.headers.get('x-hub-signature-256'))) return reply({ error: 'Invalid signature.' }, 403);
  let payload;
  try { payload = JSON.parse(raw.toString('utf8')); } catch (_) { return reply({ error: 'Invalid JSON.' }, 400); }
  if (payload.object !== 'whatsapp_business_account') return reply({ ok: true });
  try {
    for (const entry of payload.entry || []) for (const change of entry.changes || []) {
      const value = change.value || {};
      if (String(value.metadata?.phone_number_id || '') !== process.env.WHATSAPP_PHONE_NUMBER_ID) continue;
      const names = new Map((value.contacts || []).map(c => [String(c.wa_id), c.profile?.name || '']));
      for (const m of value.messages || []) {
        if (!m.id || !/^\d{8,15}$/.test(String(m.from || ''))) continue;
        const seconds = Number(m.timestamp);
        const time = Number.isFinite(seconds) && seconds > 0 && seconds < 8640000000000
          ? new Date(seconds * 1000).toISOString() : new Date().toISOString();
        await recordMessage(m.id, m.from, names.get(String(m.from)) || '', messageText(m).slice(0, 4096), time, 'inbound');
      }
      // WhatsApp Business app coexistence sends these for messages sent on the phone.
      if (change.field === 'smb_message_echoes') for (const m of value.message_echoes || []) {
        const phone = String(m.to || '').replace(/\D/g, '');
        if (!m.id || !/^\d{11,15}$/.test(phone)) continue;
        if (m.type === 'edit' || m.type === 'revoke') {
          const original = m[m.type]?.original_message_id;
          if (!original) continue;
          const body = m.type === 'revoke' ? '[Message deleted on WhatsApp]'
            : messageText(m.edit?.message || {}).slice(0, 4096);
          await db('/rest/v1/messages?source_key=eq.' + encodeURIComponent('whatsapp:' + original) +
            '&session_id=eq.' + encodeURIComponent('phone:' + phone), { method: 'PATCH', body: { body } });
          continue;
        }
        const seconds = Number(m.timestamp);
        const time = Number.isFinite(seconds) && seconds > 0 && seconds < 8640000000000
          ? new Date(seconds * 1000).toISOString() : new Date().toISOString();
        await recordMessage(m.id, phone, names.get(phone) || '', messageText(m).slice(0, 4096), time, 'outbound');
      }
      for (const s of value.statuses || []) {
        if (!s.id || !['sent', 'delivered', 'read', 'failed'].includes(s.status)) continue;
        const patch = s.status === 'failed'
          ? { status: 'failed', error: 'WhatsApp reported delivery failure.' }
          : { status: s.status, error: '' };
        await db('/rest/v1/notifications?wa_message_id=eq.' + encodeURIComponent(s.id), {
          method: 'PATCH', body: patch
        });
      }
    }
    return reply({ ok: true });
  } catch (_) { return reply({ error: 'Temporary storage failure.' }, 503); }
}
