import crypto from 'crypto';
import { prisma } from '../config/db';
import { getRedis, keys, TTL } from '../redis/client';

function hashQuery(obj: Record<string, unknown>): string {
  return crypto.createHash('md5').update(JSON.stringify(obj || {})).digest('hex').slice(0, 12);
}

interface CachedPayload<T> {
  data: T;
  stale?: boolean;
}

async function getCached<T>(key: string): Promise<CachedPayload<T> | null> {
  const redis = await getRedis();
  const raw = await redis.get(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { data: T; staleAt: number | null };
    if (parsed.staleAt && Date.now() > parsed.staleAt) {
      return { data: parsed.data, stale: true };
    }
    return { data: parsed.data, stale: false };
  } catch {
    return null;
  }
}

async function setCached<T>(key: string, data: T, ttlSeconds: number, staleAfterSeconds?: number): Promise<void> {
  const redis = await getRedis();
  const payload = {
    data,
    staleAt: staleAfterSeconds ? Date.now() + staleAfterSeconds * 1000 : null,
  };
  await redis.setEx(key, ttlSeconds, JSON.stringify(payload));
}

/** Stale-while-revalidate: return stale data immediately, refresh in background */
async function getOrLoad<T>(
  key: string,
  ttl: number,
  staleAfter: number,
  loader: () => Promise<T>
): Promise<T> {
  const cached = await getCached<T>(key);
  if (cached && !cached.stale) return cached.data;
  if (cached?.stale) {
    revalidateInBackground(key, ttl, staleAfter, loader);
    return cached.data;
  }
  return loadWithStampedeProtection(key, ttl, staleAfter, loader);
}

async function revalidateInBackground<T>(
  key: string,
  ttl: number,
  staleAfter: number,
  loader: () => Promise<T>
): Promise<void> {
  try {
    await loadWithStampedeProtection(key, ttl, staleAfter, loader);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Cache revalidate failed:', message);
  }
}

/** Single-flight lock to prevent cache stampede */
async function loadWithStampedeProtection<T>(
  key: string,
  ttl: number,
  staleAfter: number,
  loader: () => Promise<T>
): Promise<T> {
  const redis = await getRedis();
  const lockKey = keys.cacheLock(key);
  const acquired = await redis.set(lockKey, '1', { NX: true, EX: TTL.LOCK });
  if (!acquired) {
    const waitMs = 50;
    const maxAttempts = 5;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await new Promise((r) => setTimeout(r, waitMs * (attempt + 1)));
      const retry = await getCached<T>(key);
      if (retry) return retry.data;
    }
  }
  try {
    const data = await loader();
    await setCached(key, data, ttl, staleAfter);
    return data;
  } finally {
    if (acquired) await redis.del(lockKey);
  }
}

async function invalidateProjectCaches(userId?: string, projectId?: string): Promise<void> {
  const redis = await getRedis();
  if (projectId) {
    await redis.del(keys.analytics(projectId, 'summary'));
    const members = await prisma.projectMember.findMany({
      where: { project_id: projectId },
      select: { user_id: true },
    });
    const memberIds = new Set(members.map((m) => m.user_id));
    if (userId) memberIds.add(userId);
    await Promise.all([...memberIds].map((id) => redis.del(keys.projectList(id))));
    const pattern = `collab:cache:tasks:${projectId}:*`;
    const iter = redis.scanIterator({ MATCH: pattern, COUNT: 50 });
    for await (const k of iter) await redis.del(k);
  } else if (userId) {
    await redis.del(keys.projectList(userId));
  }
}

export {
  hashQuery,
  getOrLoad,
  setCached,
  invalidateProjectCaches,
  keys,
  TTL,
};
