import { createClient } from 'redis';

/**
 * Redis cache layer for the backend.
 * Falls back to an in-memory noop cache when Redis is unavailable, so
 * the server still starts without Redis running.
 */

let redisClient: ReturnType<typeof createClient> | null = null;

async function getRedisClient() {
  if (redisClient?.isReady) return redisClient;

  try {
    const client = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379',
      socket: { connectTimeout: 2000, reconnectStrategy: (retries: number) => Math.min(retries * 100, 3000) }
    });

    client.on('error', (err: Error) => {
      if (process.env.NODE_ENV !== 'test') {
        console.warn('[Cache] Redis error (cache disabled):', err.message);
      }
    });

    await client.connect();
    redisClient = client;
    console.log('[Cache] Redis connected ✓');
    return client;
  } catch {
    return null;
  }
}

// ─── In-memory fallback (when Redis is down) ────────────────────────────────
const memCache = new Map<string, { value: string; expiresAt: number }>();

function memGet(key: string): string | null {
  const entry = memCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { memCache.delete(key); return null; }
  return entry.value;
}

function memSet(key: string, value: string, ttlSeconds: number) {
  memCache.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  // Simple cleanup — evict oldest entries when map exceeds 500 items
  if (memCache.size > 500) {
    const firstKey = memCache.keys().next().value;
    if (firstKey) memCache.delete(firstKey);
  }
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Get a cached value. Returns null on miss or error.
 */
export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const client = await getRedisClient();
    const raw = client ? await client.get(key) : memGet(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Set a cached value with a TTL in seconds.
 */
export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  try {
    const raw = JSON.stringify(value);
    const client = await getRedisClient();
    if (client) {
      await client.set(key, raw, { EX: ttlSeconds });
    } else {
      memSet(key, raw, ttlSeconds);
    }
  } catch {
    // Silently ignore cache write failures — the app still works
  }
}

/**
 * Invalidate one or more cache keys.
 */
export async function cacheDel(...keys: string[]): Promise<void> {
  try {
    const client = await getRedisClient();
    if (client) {
      await client.del(keys);
    } else {
      keys.forEach(k => memCache.delete(k));
    }
  } catch {/* noop */}
}

/**
 * Cache-aside pattern helper — returns cached value or calls `fn` once and caches the result.
 */
export async function cacheAside<T>(
  key: string,
  ttlSeconds: number,
  fn: () => Promise<T>
): Promise<T> {
  const cached = await cacheGet<T>(key);
  if (cached !== null) return cached;
  const value = await fn();
  await cacheSet(key, value, ttlSeconds);
  return value;
}

// Namespace helpers
export const CacheKeys = {
  meeting:        (id: string)                  => `meeting:${id}`,
  meetings:       (userId: string, page: number) => `meetings:${userId}:p${page}`,
  aiAnalysis:     (meetingId: string)           => `ai:${meetingId}`,
  search:         (userId: string, q: string)   => `search:${userId}:${q}`,
  orgMembers:     (orgId: string)               => `org:${orgId}:members`,
};
