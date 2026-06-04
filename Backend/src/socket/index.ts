import jwt from 'jsonwebtoken';
import type { Server, Socket } from 'socket.io';
import config from '../config/env';
import { getRedis } from '../redis/client';
import { isTokenBlacklisted } from '../services/authService';

interface AuthSocket extends Socket {
  userId: string;
  data: { projectId?: string };
}

function initSocket(io: Server): void {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error('Authentication required'));
      const payload = jwt.verify(token, config.jwt.accessSecret) as { sub: string; jti?: string };
      if (payload.jti && (await isTokenBlacklisted(payload.jti))) {
        return next(new Error('Token revoked'));
      }
      (socket as AuthSocket).userId = payload.sub;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const authSocket = socket as AuthSocket;
    socket.join(`user:${authSocket.userId}`);

    socket.on('project:join', (projectId: string) => {
      socket.join(`project:${projectId}`);
      authSocket.data.projectId = projectId;
    });

    socket.on('project:leave', (projectId: string) => {
      socket.leave(`project:${projectId}`);
    });

    socket.on('disconnect', () => {});
  });
}

/** Relay mark-read across tabs/devices via Redis pub/sub (single-node or multi-instance). */
async function initNotifReadRelay(io: Server): Promise<void> {
  const redis = await getRedis();
  const sub = redis.duplicate();
  sub.on('error', (err: Error) => console.error('Redis notif-read subscriber error:', err.message));
  await sub.connect();
  await sub.pSubscribe('collab:notif:read:*', (message, channel) => {
    const prefix = 'collab:notif:read:';
    if (!channel.startsWith(prefix)) return;
    const userId = channel.slice(prefix.length);
    try {
      const { ids } = JSON.parse(message) as { ids: string[] };
      io.to(`user:${userId}`).emit('notification:read', { ids });
    } catch {
      console.error('Invalid notif:read payload on', channel);
    }
  });
}

export { initSocket, initNotifReadRelay };
