import express, { type Request } from 'express';

interface ProjectParams {
  projectId: string;
}
import { requireAuth } from '../middleware/auth';
import * as analyticsService from '../services/analyticsService';

const router = express.Router({ mergeParams: true });
router.use(requireAuth);

router.get('/', async (req: Request<ProjectParams>, res, next) => {
  try {
    const metrics = await analyticsService.getProjectAnalytics(req.params.projectId);
    res.json({ metrics });
  } catch (err) {
    next(err);
  }
});

export default router;
