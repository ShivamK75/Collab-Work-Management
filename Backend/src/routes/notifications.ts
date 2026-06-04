import express from 'express';
import { requireAuth } from '../middleware/auth';
import * as notificationService from '../services/notificationService';

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const notifications = await notificationService.listNotifications(req.user!.id, {
      limit: parseInt(String(req.query.limit || '50'), 10),
      unreadOnly: req.query.unreadOnly === 'true',
    });
    res.json({ notifications });
  } catch (err) {
    next(err);
  }
});

router.post('/read', async (req, res, next) => {
  try {
    const ids = (req.body.ids || []) as string[];
    await notificationService.markRead(req.user!.id, ids);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
