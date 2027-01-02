import { configurationStatus, staffToken, reply } from '../../lib/whatsapp.mjs';
import { cacheGet, cacheSet, rateLimit, clientIp } from '../../lib/redis.mjs';

export async function GET(request) {
  const rl = await rateLimit('wa:status:' + clientIp(request), 60, 60);
  if (!rl.allowed) return reply({ error: 'Too many requests. Please wait a moment.' }, 429);
  if (!await staffToken(request)) return reply({ error: 'Staff sign-in required.' }, 401);
  const cached = await cacheGet('wa:status:v1');
  if (cached) return reply(cached);
  const status = configurationStatus();
  await cacheSet('wa:status:v1', status, 20);
  return reply(status);
}
