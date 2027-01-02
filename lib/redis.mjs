// Redis caching and sliding-window rate limiting helper.
// Uses Upstash Redis REST API when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN
// are set in Vercel Environment Variables; falls back to a bounded in-memory map
// per serverless instance when Redis is not configured yet.

const memoryCache = new Map();
const memoryLimits = new Map();
const MAX_MEMORY_ENTRIES = 500;

export function redisConfigured() {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

async function redisCommand(command) {
  const url = String(process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
  const token = String(process.env.UPSTASH_REDIS_REST_TOKEN || '');
  if (!url.startsWith('https://') || !token) return null;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(2500)
    });
    if (!response.ok) return null;
    const data = await response.json().catch(() => null);
    return data && Object.prototype.hasOwnProperty.call(data, 'result') ? data.result : null;
  } catch (_) {
    return null;
  }
}

function pruneMap(map) {
  if (map.size < MAX_MEMORY_ENTRIES) return;
  const now = Date.now();
  for (const [k, v] of map) {
    if (!v || v.expiresAt <= now) map.delete(k);
  }
  while (map.size >= MAX_MEMORY_ENTRIES) {
    const first = map.keys().next().value;
    if (first === undefined) break;
    map.delete(first);
  }
}

export async function cacheGet(key) {
  const k = String(key || '').slice(0, 200);
  if (!k) return null;
  if (redisConfigured()) {
    const raw = await redisCommand(['GET', k]);
    if (raw == null) return null;
    try { return JSON.parse(raw); } catch (_) { return raw; }
  }
  const hit = memoryCache.get(k);
  if (!hit || hit.expiresAt <= Date.now()) {
    if (hit) memoryCache.delete(k);
    return null;
  }
  return hit.value;
}

export async function cacheSet(key, value, ttlSeconds = 60) {
  const k = String(key || '').slice(0, 200);
  const ttl = Math.max(1, Math.min(86400, Math.floor(Number(ttlSeconds) || 60)));
  if (!k) return false;
  if (redisConfigured()) {
    const res = await redisCommand(['SET', k, JSON.stringify(value), 'EX', String(ttl)]);
    return res === 'OK';
  }
  pruneMap(memoryCache);
  memoryCache.set(k, { value, expiresAt: Date.now() + ttl * 1000 });
  return true;
}

export async function cacheDel(key) {
  const k = String(key || '').slice(0, 200);
  if (!k) return false;
  memoryCache.delete(k);
  if (redisConfigured()) {
    const res = await redisCommand(['DEL', k]);
    return res !== null;
  }
  return true;
}

export function clientIp(request) {
  const fwd = request.headers.get('x-forwarded-for') || '';
  const first = fwd.split(',')[0].trim();
  return (first || request.headers.get('x-real-ip') || 'unknown').slice(0, 64);
}

export async function rateLimit(key, limit = 30, windowSeconds = 60) {
  const k = 'rl:' + String(key || 'global').slice(0, 180);
  const max = Math.max(1, Math.floor(Number(limit) || 30));
  const winSec = Math.max(1, Math.floor(Number(windowSeconds) || 60));

  if (redisConfigured()) {
    const count = await redisCommand(['INCR', k]);
    if (typeof count === 'number') {
      if (count === 1) await redisCommand(['EXPIRE', k, String(winSec)]);
      return {
        allowed: count <= max,
        remaining: Math.max(0, max - count),
        source: 'redis'
      };
    }
  }

  const now = Date.now();
  let entry = memoryLimits.get(k);
  if (!entry || entry.expiresAt <= now) {
    pruneMap(memoryLimits);
    entry = { count: 0, expiresAt: now + winSec * 1000 };
  }
  entry.count += 1;
  memoryLimits.set(k, entry);
  return {
    allowed: entry.count <= max,
    remaining: Math.max(0, max - entry.count),
    source: 'memory'
  };
}

export function resetSecurityMemory() {
  memoryCache.clear();
  memoryLimits.clear();
}
