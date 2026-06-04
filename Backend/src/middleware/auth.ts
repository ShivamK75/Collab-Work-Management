import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import config from '../config/env';
import { isTokenBlacklisted } from '../services/authService';
import { getRedis, keys } from '../redis/client';

async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing authorization token' });
    return;
  }
  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, config.jwt.accessSecret) as {
      sub: string;
      email: string;
      jti?: string;
    };
    if (payload.jti && (await isTokenBlacklisted(payload.jti))) {
      res.status(401).json({ error: 'Token revoked' });
      return;
    }
    const redis = await getRedis();
    const deviceId = req.headers['x-device-id'] as string | undefined;
    if (deviceId) {
      const session = await redis.get(keys.session(payload.sub, deviceId));
      if (!session) {
        res.status(401).json({ error: 'Session expired or logged out' });
        return;
      }
    }
    req.user = { id: payload.sub, email: payload.email, jti: payload.jti };
    req.deviceId = deviceId;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

export { requireAuth };
