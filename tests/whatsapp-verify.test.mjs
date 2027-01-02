import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyMeta, POST } from '../api/whatsapp/verify.mjs';

test('live verification checks the configured account and app without returning secrets', async () => {
  const names = ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_WABA_ID', 'WHATSAPP_APP_ID'];
  const saved = Object.fromEntries(names.map(n => [n, process.env[n]]));
  const original = globalThis.fetch;
  Object.assign(process.env, { WHATSAPP_ACCESS_TOKEN: 'private-test-token', WHATSAPP_PHONE_NUMBER_ID: '123',
    WHATSAPP_WABA_ID: '456', WHATSAPP_APP_ID: '789' });
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer private-test-token');
    if (url.endsWith('/123?fields=id')) return Response.json({ id: '123' });
    if (url.endsWith('/456/phone_numbers?fields=id')) return Response.json({ data: [{ id: '123' }] });
    if (url.endsWith('/456/subscribed_apps')) return Response.json({ data: [{ whatsapp_business_api_data: { id: '789' } }] });
    throw new Error('Unexpected request');
  };
  try {
    const result = await verifyMeta();
    assert.equal(result.phone, 'verified');
    assert.equal(result.businessAccount, 'verified');
    assert.equal(result.appSubscription, 'verified');
    assert.equal(result.phoneAppDelivery, 'unverified');
    assert.doesNotMatch(JSON.stringify(result), /private-test-token/);
    assert.equal((await POST(new Request('https://example.test/api/whatsapp/verify', { method: 'POST' }))).status, 401);
  } finally {
    globalThis.fetch = original;
    for (const name of names) saved[name] === undefined ? delete process.env[name] : process.env[name] = saved[name];
  }
});
