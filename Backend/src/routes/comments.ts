import express, { type Request } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../config/db';
import { requireAuth } from '../middleware/auth';
import { invalidateProjectCaches } from '../services/cacheService';
import { logActivity } from '../services/activityService';
import { enqueueNotification } from '../services/notificationService';
import { bus, Events } from '../events/eventBus';

interface CommentParams {
  projectId: string;
  taskId: string;
}

const router = express.Router({ mergeParams: true });
router.use(requireAuth);

router.get('/:taskId/comments', async (req, res, next) => {
  try {
    const comments = await prisma.comment.findMany({
      where: { task_id: req.params.taskId },
      orderBy: { created_at: 'asc' },
      include: { user: { select: { display_name: true } } },
    });
    res.json({
      comments: comments.map(({ user, ...c }) => ({
        ...c,
        display_name: user.display_name,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:taskId/comments', async (req: Request<CommentParams>, res, next) => {
  try {
    const id = uuidv4();
    const { body } = req.body;
    const task = await prisma.task.findUniqueOrThrow({
      where: { id: req.params.taskId },
      select: { assignee_id: true, title: true },
    });
    const created = await prisma.comment.create({
      data: {
        id,
        task_id: req.params.taskId,
        user_id: req.user!.id,
        body,
      },
    });
    await invalidateProjectCaches(req.user!.id, req.params.projectId);
    const comment = { ...created, display_name: req.user!.email };
    logActivity({
      projectId: req.params.projectId,
      entityType: 'comment',
      entityId: id,
      action: 'created',
      actorId: req.user!.id,
      after: comment as Record<string, unknown>,
    });
    bus.emit(Events.COMMENT_CREATED, {
      comment: comment as Record<string, unknown> & { id: string },
      projectId: req.params.projectId,
      actorId: req.user!.id,
    });
    req.io?.to(`project:${req.params.projectId}`).emit('comment:created', {
      ...comment,
      taskId: req.params.taskId,
    });
    if (task.assignee_id && task.assignee_id !== req.user!.id) {
      await enqueueNotification(req.io, {
        userId: task.assignee_id,
        type: 'comment',
        title: 'New comment on your task',
        body: body.slice(0, 80),
        dedupeKey: `comment:${req.params.taskId}:${req.user!.id}`,
        payload: { taskId: req.params.taskId },
      });
    }
    res.status(201).json({ comment });
  } catch (err) {
    next(err);
  }
});

export default router;
