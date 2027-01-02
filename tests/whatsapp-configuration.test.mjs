import test from 'node:test';
import assert from 'node:assert/strict';
import { accessToken, configurationStatus, staffToken } from '../lib/whatsapp.mjs';
import { GET } from '../api/whatsapp/status.mjs';

test('sending and webhook configuration are reported independently without secrets', () => {
  const names = ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY', 'WHATSAPP_PHONE_NUMBER_ID',
    'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'];
  const saved = Object.fromEntries(names.map(n => [n, process.env[n]]));
  try {
    for (const name of names) delete process.env[name];
    assert.equal(configurationStatus().configured, false);
    process.env.SUPABASE_SECRET_KEY = 'private-database-value';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '12345';
    process.env.WHATSAPP_TOKEN = 'private-access-value';
    assert.equal(accessToken(), 'private-access-value');
    assert.equal(configurationStatus().cloudConfigured, true);
    assert.equal(configurationStatus().webhookConfigured, false);
    process.env.WHATSAPP_APP_SECRET = 'private-app-value';
    process.env.WHATSAPP_VERIFY_TOKEN = 'private-verify-value';
    assert.equal(configurationStatus().configured, true);
    assert.doesNotMatch(JSON.stringify(configurationStatus()), /private-/);
  } finally {
    for (const name of names) saved[name] === undefined ? delete process.env[name] : process.env[name] = saved[name];
  }
});

test('status requires a verified staff session even without a database secret', async () => {
  const request = new Request('https://example.test/api/whatsapp/status');
  assert.equal(await staffToken(request), null);
  assert.equal((await GET(request)).status, 401);
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test-user-token');
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'test-user' });
    if (url.endsWith('/rpc/is_clinic_staff')) return Response.json(true);
    throw new Error('Unexpected request');
  };
  try {
    const authorized = new Request(request.url, { headers: { Authorization: 'Bearer test-user-token' } });
    assert.equal(await staffToken(authorized), 'test-user-token');
    assert.equal((await GET(authorized)).status, 200);
  } finally { globalThis.fetch = original; }
});
