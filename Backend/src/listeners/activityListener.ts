import type { Server as SocketServer } from 'socket.io';
import { bus, Events } from '../events/eventBus';
import { logActivity } from '../services/activityService';
import { enqueueNotification } from '../services/notificationService';

interface TaskPayload {
  id: string;
  project_id: string;
  title: string;
  assignee_id?: string | null;
  [key: string]: unknown;
}

function registerActivityListeners(io: SocketServer): void {
  bus.on(
    Events.TASK_ASSIGNED,
    async ({
      task,
      assigneeId,
      actorId,
      previousAssigneeId,
    }: {
      task: TaskPayload;
      assigneeId: string;
      actorId: string;
      previousAssigneeId?: string | null;
    }) => {
      logActivity({
        projectId: task.project_id,
        entityType: 'task',
        entityId: task.id,
        action: 'assigned',
        actorId,
        before: { assignee_id: previousAssigneeId ?? null },
        after: { assignee_id: assigneeId },
      });
      if (assigneeId && assigneeId !== actorId) {
        await enqueueNotification(io, {
          userId: assigneeId,
          type: 'task_assigned',
          title: 'Task assigned to you',
          body: task.title,
          dedupeKey: `assign:${task.id}`,
          payload: { taskId: task.id, projectId: task.project_id },
        });
      }
    }
  );

  bus.on(
    Events.TASK_STATUS_CHANGED,
    ({
      task,
      before,
      after,
      actorId,
    }: {
      task: TaskPayload;
      before: string;
      after: string;
      actorId: string;
    }) => {
      logActivity({
        projectId: task.project_id,
        entityType: 'task',
        entityId: task.id,
        action: 'status_changed',
        actorId,
        before: { status: before },
        after: { status: after },
      });
    }
  );

  bus.on(
    Events.COMMENT_CREATED,
    ({
      comment,
      projectId,
      actorId,
    }: {
      comment: Record<string, unknown> & { id: string };
      projectId: string;
      actorId: string;
    }) => {
      logActivity({
        projectId,
        entityType: 'comment',
        entityId: comment.id,
        action: 'created',
        actorId,
        after: comment,
      });
    }
  );
}

export { registerActivityListeners };
