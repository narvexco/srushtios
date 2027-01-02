import { accessToken, configurationStatus, staffToken, reply } from '../../lib/whatsapp.mjs';
import { cacheGet, cacheSet, rateLimit, clientIp } from '../../lib/redis.mjs';

// Read-only checks against Meta. Never return tokens or raw Graph error bodies.
export async function verifyMeta() {
  const config = configurationStatus();
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
  const wabaId = process.env.WHATSAPP_WABA_ID || '';
  const appId = process.env.WHATSAPP_APP_ID || '';
  const version = process.env.WHATSAPP_GRAPH_VERSION || 'v23.0';
  const result = { phone: 'not_configured', businessAccount: 'not_configured', appSubscription: 'not_configured',
    webhookCredentials: config.webhookConfigured ? 'set' : 'missing', phoneAppDelivery: 'unverified' };
  if (!accessToken() || !/^\d+$/.test(phoneId) || !/^v\d+\.\d+$/.test(version)) return result;
  async function graph(path) {
    try {
      const response = await fetch('https://graph.facebook.com/' + version + '/' + path, {
        headers: { Authorization: 'Bearer ' + accessToken() }, redirect: 'error', signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) return null;
      return await response.json();
    } catch (_) { return null; }
  }
  const phone = await graph(phoneId + '?fields=id');
  result.phone = phone?.id === phoneId ? 'verified' : 'failed';
  if (!/^\d+$/.test(wabaId)) return result;
  const account = await graph(wabaId + '/phone_numbers?fields=id');
  result.businessAccount = !Array.isArray(account?.data) ? 'failed'
    : account.data.some(p => p.id === phoneId) ? 'verified' : account.paging?.next ? 'unknown' : 'mismatch';
  const apps = await graph(wabaId + '/subscribed_apps');
  if (!Array.isArray(apps?.data)) result.appSubscription = 'failed';
  else if (!/^\d+$/.test(appId)) result.appSubscription = 'app_id_required';
  else result.appSubscription = apps.data.some(a => String(a.whatsapp_business_api_data?.id || a.id || '') === appId)
    ? 'verified' : apps.paging?.next ? 'unknown' : 'not_subscribed';
  return result;
}

export async function POST(request) {
  const rl = await rateLimit('wa:verify:' + clientIp(request), 12, 60);
  if (!rl.allowed) return reply({ error: 'Too many verification attempts. Please wait a minute.' }, 429);
  if (!await staffToken(request)) return reply({ error: 'Staff sign-in required.' }, 401);
  const cached = await cacheGet('wa:verify:v1');
  if (cached) return reply(cached);
  const result = await verifyMeta();
  await cacheSet('wa:verify:v1', result, 45);
  return reply(result);
}
