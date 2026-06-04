/**
 * Redis client — connection pooling via the official node-redis driver.
 * Used for: sessions, JWT blacklist, API cache, notification queue, analytics cache.
 */
import { createClient, type RedisClientType } from 'redis';
import config from '../config/env';

let client: RedisClientType | null = null;
let connectPromise: Promise<RedisClientType> | null = null;

function formatRedisTarget(redisUrl: string): string {
  try {
    const url = new URL(redisUrl);
    const port = url.port || '6379';
    return `${url.hostname}:${port}`;
  } catch {
    return 'configured Redis host';
  }
}

async function getRedis(): Promise<RedisClientType> {
  if (client?.isOpen) return client;
  if (!connectPromise) {
    client = createClient({
      url: config.redisUrl,
      socket: {
        connectTimeout: 5000,
        reconnectStrategy: (retries: number) => Math.min(retries * 100, 3000),
      },
    });
    client.on('error', (err: Error) => console.error('Redis error:', err.message));
    connectPromise = client
      .connect()
      .then(() => {
        console.log(`Redis connected at ${formatRedisTarget(config.redisUrl)}`);
        return client as RedisClientType;
      })
      .catch((err: Error) => {
        connectPromise = null;
        client = null;
        console.error('Redis connection failed:', err.message);
        throw err;
      });
  }
  return connectPromise;
}

/** Key naming: collab:{domain}:{id} — keeps keys grouped in Redis Insight */
const keys = {
  session: (userId: string, deviceId: string) => `collab:session:${userId}:${deviceId}`,
  userSessions: (userId: string) => `collab:sessions:${userId}`,
  tokenBlacklist: (jti: string) => `collab:blacklist:${jti}`,
  projectList: (userId: string) => `collab:cache:projects:${userId}`,
  taskList: (projectId: string, queryHash: string) => `collab:cache:tasks:${projectId}:${queryHash}`,
  cacheLock: (key: string) => `collab:lock:${key}`,
  notifQueue: (userId: string) => `collab:notif:queue:${userId}`,
  analytics: (projectId: string, metric: string) => `collab:analytics:${projectId}:${metric}`,
  suspicious: (userId: string) => `collab:auth:suspicious:${userId}`,
};

const TTL = {
  SESSION: 7 * 24 * 60 * 60,
  BLACKLIST: 24 * 60 * 60,
  PROJECT_CACHE: 120,
  TASK_CACHE: 60,
  ANALYTICS: 300,
  LOCK: 10,
};

export { getRedis, keys, TTL };
