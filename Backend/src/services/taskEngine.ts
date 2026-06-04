import { Prisma, type Task, type TaskStatus } from '@prisma/client';
import { prisma, withTransaction, type PrismaTx } from '../config/db';
import type { HttpError } from '../types/errors';

export type { TaskStatus };

const STATUS_FLOW: Record<TaskStatus, TaskStatus[]> = {
  todo: ['in_progress', 'blocked'],
  in_progress: ['review', 'blocked', 'todo'],
  review: ['done', 'in_progress'],
  blocked: ['todo', 'in_progress'],
  done: [],
};

type TaskRow = Task;

function dbClient(tx?: PrismaTx): PrismaTx | typeof prisma {
  return tx ?? prisma;
}

function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return STATUS_FLOW[from]?.includes(to) ?? false;
}

async function detectCycle(taskId: string, dependsOnId: string, tx?: PrismaTx): Promise<boolean> {
  const db = dbClient(tx);
  const visited = new Set([taskId]);
  let frontier = [dependsOnId];
  while (frontier.length) {
    const next: string[] = [];
    for (const id of frontier) {
      if (id === taskId) return true;
      if (visited.has(id)) continue;
      visited.add(id);
      const deps = await db.taskDependency.findMany({
        where: { task_id: id },
        select: { depends_on_task_id: true },
      });
      for (const row of deps) {
        next.push(row.depends_on_task_id);
      }
    }
    frontier = next;
  }
  return false;
}

async function addDependency(taskId: string, dependsOnId: string): Promise<void> {
  if (taskId === dependsOnId) throw new Error('Task cannot depend on itself');
  const [task, dependsOn] = await Promise.all([
    prisma.task.findUnique({ where: { id: taskId }, select: { project_id: true } }),
    prisma.task.findUnique({ where: { id: dependsOnId }, select: { project_id: true } }),
  ]);
  if (!task || !dependsOn) throw new Error('Task not found');
  if (task.project_id !== dependsOn.project_id) {
    throw new Error('Dependencies must be within the same project');
  }
  if (await detectCycle(taskId, dependsOnId)) {
    throw new Error('Circular dependency detected');
  }
  await prisma.taskDependency.create({
    data: { task_id: taskId, depends_on_task_id: dependsOnId },
  });
  await recomputeBlockedState(taskId);
}

async function removeDependency(taskId: string, dependsOnId: string): Promise<void> {
  const deleted = await prisma.taskDependency.deleteMany({
    where: { task_id: taskId, depends_on_task_id: dependsOnId },
  });
  if (deleted.count === 0) throw new Error('Dependency not found');
  await recomputeBlockedState(taskId);
}

async function recomputeBlockedState(
  taskId: string,
  tx?: PrismaTx
): Promise<{ blocked: boolean; reason: string | null }> {
  const db = dbClient(tx);
  const incomplete = await db.taskDependency.findMany({
    where: {
      task_id: taskId,
      depends_on: { status: { not: 'done' } },
    },
    include: { depends_on: { select: { title: true } } },
  });
  const blocked = incomplete.length > 0;
  const reason = blocked
    ? `Waiting on: ${incomplete.map((r) => r.depends_on.title).join(', ')}`
    : null;

  const current = await db.task.findUnique({
    where: { id: taskId },
    select: { status: true },
  });
  const data: Prisma.TaskUpdateInput = { is_blocked: blocked, blocked_reason: reason };
  if (current && current.status !== 'done') {
    if (blocked) {
      data.status = 'blocked';
    } else if (current.status === 'blocked') {
      data.status = 'todo';
    }
  }

  await db.task.update({ where: { id: taskId }, data });
  return { blocked, reason };
}

async function recomputeAllBlockedForProject(projectId: string): Promise<void> {
  const tasks = await prisma.task.findMany({
    where: { project_id: projectId },
    select: { id: true },
  });
  for (const row of tasks) await recomputeBlockedState(row.id);
}

async function checkParentAutoComplete(parentId: string | null, tx?: PrismaTx): Promise<string[]> {
  const db = dbClient(tx);
  const completed: string[] = [];
  let current = parentId;
  while (current) {
    const subs = await db.task.findMany({
      where: { parent_id: current },
      select: { status: true },
    });
    if (subs.length === 0) break;
    const allDone = subs.every((s) => s.status === 'done');
    if (!allDone) break;
    await db.task.updateMany({
      where: { id: current, status: { not: 'done' } },
      data: { status: 'done', version: { increment: 1 } },
    });
    completed.push(current);
    const parent = await db.task.findUnique({
      where: { id: current },
      select: { parent_id: true },
    });
    current = parent?.parent_id ?? null;
  }
  return completed;
}

async function escalateOverduePriorities(): Promise<{ id: string; project_id: string }[]> {
  return prisma.$queryRaw<{ id: string; project_id: string }[]>`
    UPDATE tasks
    SET priority_weight = LEAST(priority_weight + 1, 10), updated_at = NOW()
    WHERE due_date < NOW() AND status::text NOT IN ('done') AND priority_weight < 10
    RETURNING id, project_id
  `;
}

interface TaskUpdates {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority_weight?: number;
  due_date?: Date | string | null;
  assignee_id?: string | null;
  parent_id?: string | null;
}

async function updateTaskWithVersion(
  taskId: string,
  expectedVersion: number,
  updates: TaskUpdates,
  _userId: string
): Promise<{ task: TaskRow; completedParents: string[] }> {
  return withTransaction(async (tx) => {
    const task = await tx.task.findUnique({ where: { id: taskId } });
    if (!task) throw new Error('Task not found');
    if (task.version !== expectedVersion) {
      const err = new Error('Version conflict — task was modified by another user') as HttpError;
      err.statusCode = 409;
      err.current = task;
      throw err;
    }
    if (updates.status && !canTransition(task.status, updates.status)) {
      throw new Error(`Invalid status transition: ${task.status} -> ${updates.status}`);
    }
    if (task.is_blocked && updates.status === 'in_progress') {
      throw new Error('Task is blocked by incomplete dependencies');
    }

    const data: Prisma.TaskUpdateInput = {
      version: task.version + 1,
    };
    if (updates.title !== undefined) data.title = updates.title;
    if (updates.description !== undefined) data.description = updates.description;
    if (updates.status !== undefined) data.status = updates.status;
    if (updates.priority_weight !== undefined) data.priority_weight = updates.priority_weight;
    if (updates.due_date !== undefined) {
      data.due_date = updates.due_date ? new Date(updates.due_date) : null;
    }
    if (updates.assignee_id !== undefined) {
      data.assignee = updates.assignee_id
        ? { connect: { id: updates.assignee_id } }
        : { disconnect: true };
    }
    if (updates.parent_id !== undefined) {
      data.parent = updates.parent_id
        ? { connect: { id: updates.parent_id } }
        : { disconnect: true };
    }

    const updated = await tx.task.update({ where: { id: taskId }, data });

    if (updates.status === 'done') {
      const dependents = await tx.taskDependency.findMany({
        where: { depends_on_task_id: taskId },
        select: { task_id: true },
      });
      for (const d of dependents) await recomputeBlockedState(d.task_id, tx);
    }
    const completedParents = await checkParentAutoComplete(task.parent_id, tx);
    return { task: updated, completedParents };
  });
}

export {
  canTransition,
  detectCycle,
  addDependency,
  removeDependency,
  recomputeBlockedState,
  recomputeAllBlockedForProject,
  checkParentAutoComplete,
  escalateOverduePriorities,
  updateTaskWithVersion,
};
