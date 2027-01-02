import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { GET, POST } from '../api/whatsapp/webhook.mjs';
import { POST as sendPOST } from '../api/whatsapp/send.mjs';
import { messageText } from '../lib/whatsapp.mjs';

process.env.WHATSAPP_APP_SECRET = 'test-app-secret';
process.env.WHATSAPP_VERIFY_TOKEN = 'test-verify-token';
process.env.WHATSAPP_PHONE_NUMBER_ID = '12345';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-server-key';

test('webhook challenge requires the configured token', async () => {
  const good = await GET(new Request('https://example.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=42'));
  assert.equal(await good.text(), '42');
  assert.equal((await GET(new Request('https://example.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong'))).status, 403);
});
test('signed inbound messages are stored and unsigned requests rejected', async () => {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ value: {
    metadata: { phone_number_id: '12345' }, contacts: [{ wa_id: '919999999999', profile: { name: 'Test' } }],
    messages: [{ id: 'test-id', from: '919999999999', timestamp: '1700000000', type: 'text', text: { body: 'Hello' } }]
  } }] }] });
  const url = 'https://example.test/api/whatsapp/webhook';
  assert.equal((await POST(new Request(url, { method: 'POST', body }))).status, 403);
  const signature = 'sha256=' + createHmac('sha256', process.env.WHATSAPP_APP_SECRET).update(body).digest('hex');
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    assert.match(url, /\/rest\/v1\/rpc\/clinic_record_whatsapp$/);
    assert.equal(JSON.parse(options.body).message_body, 'Hello');
    calls++;
    return new Response(null, { status: 204 });
  };
  try {
    assert.equal((await POST(new Request(url, { method: 'POST', body, headers: { 'x-hub-signature-256': signature } }))).status, 200);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});
test('unsupported media is represented without downloading it', () => {
  assert.equal(messageText({ type: 'image' }), '[image received]');
});
test('business app echoes are saved as outbound messages', async () => {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{
    field: 'smb_message_echoes', value: { metadata: { phone_number_id: '12345' },
      message_echoes: [{ id: 'echo-id', to: '919999999999', type: 'text', text: { body: 'Clinic reply' } }] }
  }] }] });
  const signature = 'sha256=' + createHmac('sha256', process.env.WHATSAPP_APP_SECRET).update(body).digest('hex');
  const original = globalThis.fetch;
  let sent;
  globalThis.fetch = async (_url, options) => { sent = JSON.parse(options.body); return new Response(null, { status: 204 }); };
  try {
    const response = await POST(new Request('https://example.test/api/whatsapp/webhook', {
      method: 'POST', body, headers: { 'x-hub-signature-256': signature }
    }));
    assert.equal(response.status, 200);
    assert.equal(sent.direction, 'outbound');
    assert.equal(sent.phone, '919999999999');
    assert.equal(sent.message_body, 'Clinic reply');
  } finally { globalThis.fetch = original; }
});
test('webhook status updates sync sent, delivered, read and failed notifications', async () => {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ value: {
    metadata: { phone_number_id: '12345' },
    statuses: [
      { id: 'wamid-1', status: 'delivered' },
      { id: 'wamid-2', status: 'failed' }
    ]
  } }] }] });
  const signature = 'sha256=' + createHmac('sha256', process.env.WHATSAPP_APP_SECRET).update(body).digest('hex');
  const original = globalThis.fetch;
  const patches = [];
  globalThis.fetch = async (url, options) => {
    patches.push({ url, body: JSON.parse(options.body) });
    return new Response(null, { status: 204 });
  };
  try {
    const response = await POST(new Request('https://example.test/api/whatsapp/webhook', {
      method: 'POST', body, headers: { 'x-hub-signature-256': signature }
    }));
    assert.equal(response.status, 200);
    assert.equal(patches.length, 2);
    assert.match(patches[0].url, /wa_message_id=eq\.wamid-1/);
    assert.deepEqual(patches[0].body, { status: 'delivered', error: '' });
    assert.match(patches[1].url, /wa_message_id=eq\.wamid-2/);
    assert.equal(patches[1].body.status, 'failed');
  } finally { globalThis.fetch = original; }
});
test('staff can reply via WhatsApp Cloud API in clinic appointment conversations', async () => {
  process.env.WHATSAPP_ACCESS_TOKEN = 'test-access-token';
  const original = globalThis.fetch;
  let graphSent = null;
  let recorded = null;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'staff-1' });
    if (url.endsWith('/rpc/is_clinic_staff')) return Response.json(true);
    if (url.includes('/rest/v1/chat_sessions?id=eq.phone%3A919999999999')) {
      return Response.json([{ state: JSON.stringify({ channel: 'clinic', phone: '919999999999' }) }]);
    }
    if (url.includes('graph.facebook.com')) {
      graphSent = JSON.parse(options.body);
      return Response.json({ messages: [{ id: 'wamid-out-1' }] });
    }
    if (url.endsWith('/rpc/clinic_record_whatsapp')) {
      recorded = JSON.parse(options.body);
      return new Response(null, { status: 204 });
    }
    throw new Error('Unexpected URL: ' + url);
  };
  try {
    const response = await sendPOST(new Request('https://example.test/api/whatsapp/send', {
      method: 'POST',
      headers: { Authorization: 'Bearer staff-jwt', 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'phone:919999999999', body: 'Your slot is confirmed!' })
    }));
    assert.equal(response.status, 200);
    assert.equal(graphSent.to, '919999999999');
    assert.equal(graphSent.text.body, 'Your slot is confirmed!');
    assert.equal(recorded.direction, 'outbound');
    assert.equal(recorded.message_id, 'wamid-out-1');
  } finally {
    globalThis.fetch = original;
    delete process.env.WHATSAPP_ACCESS_TOKEN;
  }
});
