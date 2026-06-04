import { Prisma } from '@prisma/client';
import { prisma } from '../config/db';
import { keys, TTL } from '../redis/client';
import { getOrLoad, setCached } from './cacheService';

export interface ProjectMetrics {
  completionRate: number;
  overdueCount: number;
  productivity: { userId: string; openTasks: number; score: number }[];
  health: number;
  memberCount: number;
  computedAt: string;
}

async function computeProjectMetrics(projectId: string): Promise<ProjectMetrics> {
  const [doneCount, totalCount, overdueCount, memberCount, productivityRows] = await Promise.all([
    prisma.task.count({ where: { project_id: projectId, status: 'done' } }),
    prisma.task.count({ where: { project_id: projectId } }),
    prisma.task.count({
      where: {
        project_id: projectId,
        status: { not: 'done' },
        due_date: { lt: new Date() },
      },
    }),
    prisma.projectMember.count({ where: { project_id: projectId } }),
    prisma.task.groupBy({
      by: ['assignee_id'],
      where: {
        project_id: projectId,
        status: { not: 'done' },
        assignee_id: { not: null },
      },
      _count: { _all: true },
    }),
  ]);

  const completionRate = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const productivity = productivityRows
    .filter((r): r is typeof r & { assignee_id: string } => r.assignee_id != null)
    .map((r) => ({
      userId: r.assignee_id,
      openTasks: r._count._all,
      score: Math.max(0, 100 - r._count._all * 5),
    }));

  const health = Math.max(0, Math.min(100, completionRate - overdueCount * 5));

  await prisma.project.update({
    where: { id: projectId },
    data: { health_score: health },
  });

  const metrics: ProjectMetrics = {
    completionRate,
    overdueCount,
    productivity,
    health,
    memberCount,
    computedAt: new Date().toISOString(),
  };

  await prisma.analyticsSnapshot.create({
    data: {
      project_id: projectId,
      metric_key: 'summary',
      metric_value: metrics as unknown as Prisma.InputJsonValue,
    },
  });

  await setCached(keys.analytics(projectId, 'summary'), metrics, TTL.ANALYTICS, TTL.ANALYTICS / 2);

  return metrics;
}

async function getProjectAnalytics(projectId: string): Promise<ProjectMetrics> {
  return getOrLoad(
    keys.analytics(projectId, 'summary'),
    TTL.ANALYTICS,
    TTL.ANALYTICS / 2,
    () => computeProjectMetrics(projectId)
  );
}

export { computeProjectMetrics, getProjectAnalytics };
