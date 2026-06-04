import cron from 'node-cron';
import type { Server as SocketServer } from 'socket.io';
import { prisma } from '../config/db';
import * as taskEngine from '../services/taskEngine';
import * as analyticsService from '../services/analyticsService';

function startCronJobs(io?: SocketServer): void {
  cron.schedule('*/15 * * * *', async () => {
    try {
      const escalated = await taskEngine.escalateOverduePriorities();
      if (escalated.length) {
        console.log(`Escalated priority for ${escalated.length} overdue tasks`);
        if (io) {
          const byProject = new Map<string, string[]>();
          for (const row of escalated) {
            const ids = byProject.get(row.project_id) ?? [];
            ids.push(row.id);
            byProject.set(row.project_id, ids);
          }
          for (const [projectId, taskIds] of byProject) {
            const tasks = await prisma.task.findMany({ where: { id: { in: taskIds } } });
            for (const task of tasks) {
              io.to(`project:${projectId}`).emit('task:updated', task);
            }
          }
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Deadline escalation job failed:', message);
    }
  });

  cron.schedule('0 * * * *', async () => {
    try {
      const projects = await prisma.project.findMany({ select: { id: true } });
      for (const row of projects) {
        await analyticsService.computeProjectMetrics(row.id);
      }
      console.log('Analytics precompute completed');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Analytics cron failed:', message);
    }
  });

  cron.schedule('0 3 * * *', async () => {
    try {
      const result = await prisma.refreshToken.deleteMany({
        where: { expires_at: { lt: new Date() } },
      });
      console.log(`Expired refresh tokens cleaned (${result.count})`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Session cleanup failed:', message);
    }
  });
}

export { startCronJobs };
