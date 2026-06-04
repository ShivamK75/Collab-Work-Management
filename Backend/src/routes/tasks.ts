import express, { type Request } from 'express';
import { Prisma, type TaskStatus } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../config/db';
import { requireAuth } from '../middleware/auth';
import { hashQuery, getOrLoad, invalidateProjectCaches, keys, TTL } from '../services/cacheService';
import * as taskEngine from '../services/taskEngine';
import { logActivity } from '../services/activityService';
import { bus, Events } from '../events/eventBus';

interface ProjectTaskParams {
  projectId: string;
  taskId?: string;
}

const router = express.Router({ mergeParams: true });
router.use(requireAuth);

interface TaskListQuery {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortDir?: string;
  status?: string;
  assigneeId?: string;
  search?: string;
  priorityMin?: string;
}

const SORT_FIELDS = ['title', 'status', 'priority_weight', 'due_date', 'updated_at', 'created_at'] as const;

function buildTaskWhere(
  projectId: string,
  { status, assigneeId, search, priorityMin }: TaskListQuery
): Prisma.TaskWhereInput {
  const where: Prisma.TaskWhereInput = { project_id: projectId };
  if (status) where.status = status as Prisma.EnumTaskStatusFilter['equals'];
  if (assigneeId) where.assignee_id = assigneeId;
  if (priorityMin) where.priority_weight = { gte: parseInt(priorityMin, 10) };
  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
    ];
  }
  return where;
}

router.get('/', async (req: Request<ProjectTaskParams>, res, next) => {
  try {
    const projectId = req.params.projectId;
    const q: TaskListQuery = {
      page: parseInt(String(req.query.page || '1'), 10),
      pageSize: parseInt(String(req.query.pageSize || '20'), 10),
      sortBy: req.query.sortBy as string | undefined,
      sortDir: req.query.sortDir as string | undefined,
      status: req.query.status as string | undefined,
      assigneeId: req.query.assigneeId as string | undefined,
      search: req.query.search as string | undefined,
      priorityMin: req.query.priorityMin as string | undefined,
    };
    const cacheKey = keys.taskList(projectId, hashQuery(q as Record<string, unknown>));
    const data = await getOrLoad(cacheKey, TTL.TASK_CACHE, TTL.TASK_CACHE / 2, async () => {
      const where = buildTaskWhere(projectId, q);
      const sortField = SORT_FIELDS.includes(q.sortBy as (typeof SORT_FIELDS)[number])
        ? q.sortBy!
        : 'updated_at';
      const orderBy = { [sortField]: q.sortDir === 'asc' ? 'asc' : 'desc' } as Prisma.TaskOrderByWithRelationInput;
      const [total, tasks] = await Promise.all([
        prisma.task.count({ where }),
        prisma.task.findMany({
          where,
          orderBy,
          skip: (q.page! - 1) * q.pageSize!,
          take: q.pageSize!,
          include: { assignee: { select: { display_name: true } } },
        }),
      ]);
      return {
        tasks: tasks.map(({ assignee, ...task }) => ({
          ...task,
          assignee_name: assignee?.display_name ?? null,
        })),
        total,
        page: q.page!,
        pageSize: q.pageSize!,
      };
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req: Request<ProjectTaskParams>, res, next) => {
  try {
    const projectId = req.params.projectId;
    const id = uuidv4();
    const { title, description, status, priorityWeight, dueDate, assigneeId, parentId } = req.body;
    const requestedStatus = (status || 'todo') as TaskStatus;
    const initialStatus =
      requestedStatus === 'todo' || taskEngine.canTransition('todo', requestedStatus)
        ? requestedStatus
        : 'todo';
    const task = await prisma.task.create({
      data: {
        id,
        project_id: projectId,
        title,
        description: description || null,
        status: initialStatus,
        priority_weight: priorityWeight || 1,
        due_date: dueDate ? new Date(dueDate) : null,
        assignee_id: assigneeId || null,
        parent_id: parentId || null,
        created_by: req.user!.id,
      },
    });
    await invalidateProjectCaches(req.user!.id, projectId);
    logActivity({
      projectId,
      entityType: 'task',
      entityId: id,
      action: 'created',
      actorId: req.user!.id,
      after: task as unknown as Record<string, unknown>,
    });
    req.io?.to(`project:${projectId}`).emit('task:updated', task);
    if (assigneeId) {
      bus.emit(Events.TASK_ASSIGNED, {
        task,
        assigneeId,
        actorId: req.user!.id,
      });
    }
    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
});

router.patch('/:taskId', async (req: Request<ProjectTaskParams & { taskId: string }>, res, next) => {
  try {
    const { taskId, projectId } = req.params;
    const before = await prisma.task.findUnique({ where: { id: taskId } });
    const { task, completedParents } = await taskEngine.updateTaskWithVersion(
      taskId,
      parseInt(String(req.body.version), 10),
      {
        title: req.body.title,
        description: req.body.description,
        status: req.body.status,
        priority_weight: req.body.priorityWeight ?? req.body.priority_weight,
        due_date: req.body.dueDate ?? req.body.due_date,
        assignee_id: req.body.assigneeId ?? req.body.assignee_id,
        parent_id: req.body.parentId ?? req.body.parent_id,
      },
      req.user!.id
    );
    await invalidateProjectCaches(req.user!.id, projectId);
    logActivity({
      projectId,
      entityType: 'task',
      entityId: taskId,
      action: 'updated',
      actorId: req.user!.id,
      before: before as unknown as Record<string, unknown>,
      after: task as unknown as Record<string, unknown>,
    });
    if (before && before.status !== task.status) {
      bus.emit(Events.TASK_STATUS_CHANGED, {
        task,
        before: before.status,
        after: task.status,
        actorId: req.user!.id,
      });
    }
    const newAssignee = task.assignee_id;
    if (before && before.assignee_id !== newAssignee && newAssignee) {
      bus.emit(Events.TASK_ASSIGNED, {
        task,
        assigneeId: newAssignee,
        actorId: req.user!.id,
      });
    }
    bus.emit(Events.TASK_UPDATED, { task, actorId: req.user!.id });
    req.io?.to(`project:${projectId}`).emit('task:updated', task);
    for (const parentId of completedParents) {
      logActivity({
        projectId,
        entityType: 'task',
        entityId: parentId,
        action: 'auto_completed',
        actorId: null,
        after: { reason: 'all_subtasks_done' },
      });
      const parent = await prisma.task.findUnique({ where: { id: parentId } });
      if (parent) req.io?.to(`project:${projectId}`).emit('task:updated', parent);
    }
    res.json({ task, completedParents });
  } catch (err) {
    next(err);
  }
});

router.post('/:taskId/dependencies', async (req: Request<ProjectTaskParams & { taskId: string }>, res, next) => {
  try {
    const { taskId, projectId } = req.params;
    const { dependsOnTaskId } = req.body;
    await taskEngine.addDependency(taskId, dependsOnTaskId);
    await invalidateProjectCaches(req.user!.id, projectId);
    logActivity({
      projectId,
      entityType: 'task',
      entityId: taskId,
      action: 'dependency_added',
      actorId: req.user!.id,
      after: { depends_on_task_id: dependsOnTaskId },
    });
    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (task) {
      bus.emit(Events.TASK_UPDATED, { task, actorId: req.user!.id });
      req.io?.to(`project:${projectId}`).emit('task:updated', task);
    }
    res.json({ task });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Circular') || err.message.includes('same project'))
    ) {
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  }
});

router.delete(
  '/:taskId/dependencies/:dependsOnTaskId',
  async (req: Request<ProjectTaskParams & { taskId: string; dependsOnTaskId: string }>, res, next) => {
    try {
      const { taskId, dependsOnTaskId, projectId } = req.params;
      await taskEngine.removeDependency(taskId, dependsOnTaskId);
      await invalidateProjectCaches(req.user!.id, projectId);
      logActivity({
        projectId,
        entityType: 'task',
        entityId: taskId,
        action: 'dependency_removed',
        actorId: req.user!.id,
        after: { depends_on_task_id: dependsOnTaskId },
      });
      const task = await prisma.task.findUnique({ where: { id: taskId } });
      if (task) {
        bus.emit(Events.TASK_UPDATED, { task, actorId: req.user!.id });
        req.io?.to(`project:${projectId}`).emit('task:updated', task);
      }
      res.json({ task });
    } catch (err) {
      if (err instanceof Error && err.message === 'Dependency not found') {
        res.status(404).json({ error: err.message });
        return;
      }
      next(err);
    }
  }
);

router.get('/:taskId/dependencies', async (req, res, next) => {
  try {
    const dependencies = await prisma.taskDependency.findMany({
      where: { task_id: req.params.taskId },
      include: {
        depends_on: { select: { title: true, status: true } },
      },
    });
    res.json({
      dependencies: dependencies.map((d) => ({
        task_id: d.task_id,
        depends_on_task_id: d.depends_on_task_id,
        depends_on_title: d.depends_on.title,
        depends_on_status: d.depends_on.status,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
