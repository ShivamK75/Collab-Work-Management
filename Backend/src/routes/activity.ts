import express, { type Request } from 'express';
import { prisma } from '../config/db';
import { requireAuth } from '../middleware/auth';

interface ProjectParams {
  projectId: string;
}

const router = express.Router({ mergeParams: true });
router.use(requireAuth);

router.get('/', async (req: Request<ProjectParams>, res, next) => {
  try {
    const limit = Math.min(parseInt(String(req.query.limit || '50'), 10), 200);
    const activities = await prisma.activityLog.findMany({
      where: { project_id: req.params.projectId },
      orderBy: { created_at: 'desc' },
      take: limit,
      include: { actor: { select: { display_name: true } } },
    });
    res.json({
      activities: activities.map(({ actor, ...al }) => ({
        ...al,
        actor_name: actor?.display_name ?? null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
