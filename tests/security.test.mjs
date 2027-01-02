import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cacheGet, cacheSet, cacheDel, rateLimit, resetSecurityMemory } from '../lib/redis.mjs';
import { POST as webhookPOST } from '../api/whatsapp/webhook.mjs';
import { POST as sendPOST } from '../api/whatsapp/send.mjs';

test('no private server secrets are bundled in client HTML or JS', () => {
  const files = ['index.html', 'admin.html', ...readdirSync('js').filter(f => f.endsWith('.js')).map(f => join('js', f))];
  const secretPatterns = [
    /sb_secret_[A-Za-z0-9_-]{10,}/,
    /EAAG[A-Za-z0-9]{20,}/,
    /"role"\s*:\s*"service_role"/i
  ];
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    for (const pattern of secretPatterns) {
      assert.doesNotMatch(content, pattern, `Unexpected secret pattern in ${file}`);
    }
  }
});

test('redis cache helper stores, reads and deletes values cleanly', async () => {
  resetSecurityMemory();
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  assert.equal(await cacheGet('test:key'), null);
  assert.equal(await cacheSet('test:key', { ok: true, n: 7 }, 30), true);
  assert.deepEqual(await cacheGet('test:key'), { ok: true, n: 7 });
  assert.equal(await cacheDel('test:key'), true);
  assert.equal(await cacheGet('test:key'), null);
});

test('rate limiter blocks excess requests within the window', async () => {
  resetSecurityMemory();
  assert.equal((await rateLimit('login:1.2.3.4', 3, 60)).allowed, true);
  assert.equal((await rateLimit('login:1.2.3.4', 3, 60)).allowed, true);
  assert.equal((await rateLimit('login:1.2.3.4', 3, 60)).allowed, true);
  const blocked = await rateLimit('login:1.2.3.4', 3, 60);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
});

test('webhook rejects missing or tampered HMAC signatures', async () => {
  process.env.WHATSAPP_APP_SECRET = 'sec-test-secret';
  process.env.WHATSAPP_PHONE_NUMBER_ID = '99999';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sec-db-key';
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  assert.equal((await webhookPOST(new Request('https://example.test/api/whatsapp/webhook', { method: 'POST', body }))).status, 403);
  assert.equal((await webhookPOST(new Request('https://example.test/api/whatsapp/webhook', {
    method: 'POST', body, headers: { 'x-hub-signature-256': 'sha256=' + 'a'.repeat(64) }
  }))).status, 403);
});

test('send endpoint requires verified staff auth and validates input', async () => {
  process.env.WHATSAPP_ACCESS_TOKEN = 'sec-token';
  process.env.WHATSAPP_PHONE_NUMBER_ID = '99999';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sec-db-key';
  assert.equal((await sendPOST(new Request('https://example.test/api/whatsapp/send', {
    method: 'POST', body: JSON.stringify({ sessionId: 'phone:919999999999', body: 'Hi' })
  }))).status, 401);
});

test('vercel.json sets core HTTP security headers', () => {
  const cfg = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const allHeaders = (cfg.headers || []).flatMap(h => h.headers || []);
  const names = new Set(allHeaders.map(h => h.key));
  for (const required of ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Strict-Transport-Security']) {
    assert.equal(names.has(required), true, `Missing header: ${required}`);
  }
});
