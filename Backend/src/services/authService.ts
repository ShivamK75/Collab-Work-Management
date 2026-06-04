import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../config/db';
import config from '../config/env';
import { getRedis, keys, TTL } from '../redis/client';
import { httpError } from '../types/errors';

interface DbUser {
  id: string;
  email: string;
  display_name: string;
  password_hash?: string;
}

const accessSignOptions: SignOptions = { expiresIn: config.jwt.accessExpires as SignOptions['expiresIn'] };
const refreshSignOptions: SignOptions = { expiresIn: config.jwt.refreshExpires as SignOptions['expiresIn'] };

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccess(user: DbUser, jti: string): string {
  return jwt.sign({ sub: user.id, email: user.email, jti }, config.jwt.accessSecret, accessSignOptions);
}

function signRefresh(user: DbUser, deviceId: string): string {
  return jwt.sign(
    { sub: user.id, deviceId, type: 'refresh' },
    config.jwt.refreshSecret,
    refreshSignOptions
  );
}

async function register({
  email,
  password,
  displayName,
}: {
  email: string;
  password: string;
  displayName: string;
}): Promise<DbUser> {
  const hash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: {
      email: email.toLowerCase(),
      password_hash: hash,
      display_name: displayName,
    },
    select: { id: true, email: true, display_name: true },
  });
  return user;
}

async function login({
  email,
  password,
  deviceId,
  ip,
  userAgent,
}: {
  email: string;
  password: string;
  deviceId: string;
  ip?: string;
  userAgent?: string;
}) {
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    select: { id: true, email: true, display_name: true, password_hash: true },
  });
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw httpError('Invalid credentials', 401);
  }
  return createSession(user, deviceId, ip, userAgent);
}

async function createSession(
  user: DbUser,
  deviceId: string,
  ip?: string | null,
  userAgent?: string | null
) {
  const jti = uuidv4();
  const accessToken = signAccess(user, jti);
  const refreshToken = signRefresh(user, deviceId);
  const refreshHash = hashToken(refreshToken);
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await prisma.refreshToken.create({
    data: {
      user_id: user.id,
      token_hash: refreshHash,
      device_id: deviceId,
      ip_address: ip ?? null,
      user_agent: userAgent ?? null,
      expires_at: expires,
    },
  });

  const redis = await getRedis();
  const sessionKey = keys.session(user.id, deviceId);
  await redis.setEx(
    sessionKey,
    TTL.SESSION,
    JSON.stringify({ jti, ip, userAgent, deviceId, loginAt: Date.now() })
  );
  await redis.sAdd(keys.userSessions(user.id), deviceId);
  await redis.expire(keys.userSessions(user.id), TTL.SESSION);

  const suspicious = await checkSuspiciousLogin(user.id, ip, userAgent);

  return {
    user: { id: user.id, email: user.email, displayName: user.display_name },
    accessToken,
    refreshToken,
    jti,
    suspicious,
  };
}

async function checkSuspiciousLogin(
  userId: string,
  ip?: string | null,
  userAgent?: string | null
): Promise<boolean> {
  const redis = await getRedis();
  const prev = await redis.get(keys.suspicious(userId));
  let suspicious = false;
  if (prev) {
    const data = JSON.parse(prev) as { ip?: string; userAgent?: string };
    if (data.ip !== ip || data.userAgent !== userAgent) suspicious = true;
  }
  await redis.setEx(keys.suspicious(userId), TTL.SESSION, JSON.stringify({ ip, userAgent }));
  return suspicious;
}

async function refresh(refreshToken: string, deviceId: string) {
  let payload: { sub: string; deviceId: string };
  try {
    payload = jwt.verify(refreshToken, config.jwt.refreshSecret) as { sub: string; deviceId: string };
  } catch {
    throw httpError('Invalid refresh token', 401);
  }
  if (payload.deviceId !== deviceId) {
    throw httpError('Device mismatch', 401);
  }
  const tokenHash = hashToken(refreshToken);
  const stored = await prisma.refreshToken.findFirst({
    where: {
      user_id: payload.sub,
      token_hash: tokenHash,
      device_id: deviceId,
      expires_at: { gt: new Date() },
    },
    select: { id: true },
  });
  if (!stored) {
    throw httpError('Refresh token revoked', 401);
  }
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: payload.sub },
    select: { id: true, email: true, display_name: true },
  });
  return createSession(user, deviceId, null, null);
}

async function logout(userId: string, deviceId: string | undefined, accessJti?: string): Promise<void> {
  const redis = await getRedis();
  if (accessJti) {
    await redis.setEx(keys.tokenBlacklist(accessJti), TTL.BLACKLIST, '1');
  }
  if (deviceId) {
    await redis.del(keys.session(userId, deviceId));
    await redis.sRem(keys.userSessions(userId), deviceId);
    await prisma.refreshToken.deleteMany({ where: { user_id: userId, device_id: deviceId } });
  }
}

async function forceLogoutAll(userId: string): Promise<void> {
  const redis = await getRedis();
  const devices = await redis.sMembers(keys.userSessions(userId));
  for (const deviceId of devices) {
    await redis.del(keys.session(userId, deviceId));
  }
  await redis.del(keys.userSessions(userId));
  await prisma.refreshToken.deleteMany({ where: { user_id: userId } });
}

async function isTokenBlacklisted(jti: string): Promise<boolean> {
  const redis = await getRedis();
  return !!(await redis.get(keys.tokenBlacklist(jti)));
}

async function getActiveSessions(userId: string) {
  const redis = await getRedis();
  const devices = await redis.sMembers(keys.userSessions(userId));
  const sessions: Array<{ deviceId: string; jti?: string; ip?: string; userAgent?: string; loginAt?: number }> = [];
  for (const deviceId of devices) {
    const raw = await redis.get(keys.session(userId, deviceId));
    if (raw) sessions.push({ deviceId, ...JSON.parse(raw) });
  }
  return sessions;
}

export {
  register,
  login,
  refresh,
  logout,
  forceLogoutAll,
  isTokenBlacklisted,
  getActiveSessions,
  hashToken,
};
