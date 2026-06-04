import { Prisma } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import type { Server as SocketServer } from 'socket.io';
import { prisma } from '../config/db';
import { getRedis, keys } from '../redis/client';

interface EnqueueParams {
  userId: string;
  type: string;
  title: string;
  body: string;
  payload?: Record<string, unknown>;
  dedupeKey?: string;
}

function isDedupeUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

async function findUnreadByDedupe(userId: string, dedupeKey: string): Promise<string | null> {
  const existing = await prisma.notification.findFirst({
    where: { user_id: userId, dedupe_key: dedupeKey, is_read: false },
    select: { id: true },
  });
  return existing?.id ?? null;
}

/**
 * Enqueue in-app notification. Unread dedupe is enforced by DB partial unique index
 * (idx_notifications_dedupe); races fall back to the existing row.
 * Optional worker: BRPOP collab:notif:queue:{userId} for email/push (not implemented).
 */
async function enqueueNotification(
  io: SocketServer | undefined,
  { userId, type, title, body, payload, dedupeKey }: EnqueueParams
): Promise<string> {
  const redis = await getRedis();

  if (dedupeKey) {
    const existingId = await findUnreadByDedupe(userId, dedupeKey);
    if (existingId) return existingId;
  }

  const id = uuidv4();
  try {
    await prisma.notification.create({
      data: {
        id,
        user_id: userId,
        type,
        title,
        body,
        payload: (payload || {}) as Prisma.InputJsonValue,
        dedupe_key: dedupeKey ?? null,
      },
    });
  } catch (err) {
    if (dedupeKey && isDedupeUniqueViolation(err)) {
      const existingId = await findUnreadByDedupe(userId, dedupeKey);
      if (existingId) return existingId;
    }
    throw err;
  }

  const item = JSON.stringify({ id, type, title, body, payload, createdAt: new Date().toISOString() });
  await redis.lPush(keys.notifQueue(userId), item);
  await redis.lTrim(keys.notifQueue(userId), 0, 99);

  if (io) io.to(`user:${userId}`).emit('notification:new', { id, type, title, body, payload });
  return id;
}

async function markRead(userId: string, notificationIds: string[]): Promise<void> {
  await prisma.notification.updateMany({
    where: { user_id: userId, id: { in: notificationIds } },
    data: { is_read: true },
  });
  const redis = await getRedis();
  await redis.publish(`collab:notif:read:${userId}`, JSON.stringify({ ids: notificationIds }));
}

async function listNotifications(
  userId: string,
  { limit = 50, unreadOnly = false }: { limit?: number; unreadOnly?: boolean } = {}
) {
  return prisma.notification.findMany({
    where: {
      user_id: userId,
      ...(unreadOnly ? { is_read: false } : {}),
    },
    orderBy: { created_at: 'desc' },
    take: limit,
  });
}

export {
  enqueueNotification,
  markRead,
  listNotifications,
  isDedupeUniqueViolation,
  findUnreadByDedupe,
};
