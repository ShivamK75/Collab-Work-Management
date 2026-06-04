import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../config/db';
import { requireAuth } from '../middleware/auth';
import { getOrLoad, invalidateProjectCaches, keys, TTL } from '../services/cacheService';
import { bus, Events } from '../events/eventBus';
import { logActivity } from '../services/activityService';

const router = express.Router();

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const cacheKey = keys.projectList(req.user!.id);
    const projects = await getOrLoad(
      cacheKey,
      TTL.PROJECT_CACHE,
      TTL.PROJECT_CACHE / 2,
      async () =>
        prisma.project.findMany({
          where: {
            OR: [{ owner_id: req.user!.id }, { members: { some: { user_id: req.user!.id } } }],
          },
          orderBy: { updated_at: 'desc' },
        })
    );
    res.json({ projects });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const id = uuidv4();
    const { name, description } = req.body;
    const project = await prisma.project.create({
      data: {
        id,
        name,
        description: description || null,
        owner_id: req.user!.id,
        members: {
          create: { user_id: req.user!.id, role: 'owner' },
        },
      },
    });
    await invalidateProjectCaches(req.user!.id);
    logActivity({
      projectId: id,
      entityType: 'project',
      entityId: id,
      action: 'created',
      actorId: req.user!.id,
      after: project as unknown as Record<string, unknown>,
    });
    req.io?.to(`project:${id}`).emit('project:updated', project);
    bus.emit(Events.PROJECT_UPDATED, { project, actorId: req.user!.id });
    res.status(201).json({ project });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/members', async (req, res, next) => {
  try {
    const projectId = req.params.id;
    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        OR: [{ owner_id: req.user!.id }, { members: { some: { user_id: req.user!.id } } }],
      },
    });
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const rows = await prisma.projectMember.findMany({
      where: { project_id: projectId },
      include: { user: { select: { id: true, display_name: true } } },
      orderBy: { user: { display_name: 'asc' } },
    });
    res.json({
      members: rows.map((m) => ({ id: m.user.id, display_name: m.user.display_name })),
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const before = await prisma.project.findUnique({ where: { id: req.params.id } });
    const project = await prisma.project.update({
      where: { id: req.params.id },
      data: {
        ...(req.body.name !== undefined && { name: req.body.name }),
        ...(req.body.description !== undefined && { description: req.body.description }),
      },
    });
    await invalidateProjectCaches(req.user!.id, req.params.id);
    logActivity({
      projectId: project.id,
      entityType: 'project',
      entityId: project.id,
      action: 'updated',
      actorId: req.user!.id,
      before: before as unknown as Record<string, unknown>,
      after: project as unknown as Record<string, unknown>,
    });
    req.io?.to(`project:${project.id}`).emit('project:updated', project);
    res.json({ project });
  } catch (err) {
    next(err);
  }
});

export default router;
