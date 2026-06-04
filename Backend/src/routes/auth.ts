import express from 'express';
import { Prisma } from '@prisma/client';
import * as authService from '../services/authService';
import { requireAuth } from '../middleware/auth';
import { requireFields } from '../middleware/validate';

const router = express.Router();

router.post('/register', requireFields(['email', 'password', 'displayName']), async (req, res, next) => {
  try {
    const user = await authService.register({
      email: req.body.email,
      password: req.body.password,
      displayName: req.body.displayName,
    });
    res.status(201).json({ user });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }
    next(err);
  }
});

router.post('/login', requireFields(['email', 'password', 'deviceId']), async (req, res, next) => {
  try {
    const result = await authService.login({
      email: req.body.email,
      password: req.body.password,
      deviceId: req.body.deviceId,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', requireFields(['refreshToken', 'deviceId']), async (req, res, next) => {
  try {
    const result = await authService.refresh(req.body.refreshToken, req.body.deviceId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    await authService.logout(req.user!.id, req.deviceId, req.user!.jti);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/force-logout-all', requireAuth, async (req, res, next) => {
  try {
    await authService.forceLogoutAll(req.user!.id);
    res.json({ ok: true, message: 'All sessions invalidated' });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions', requireAuth, async (req, res, next) => {
  try {
    const sessions = await authService.getActiveSessions(req.user!.id);
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

export default router;
