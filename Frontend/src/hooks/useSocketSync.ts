import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSocketStore } from '../stores/socketStore';
import { useAuthStore } from '../stores/authStore';
import type { CommentCreatedSocketPayload, Task, TasksListResponse } from '../types/api';

export function useSocketSync(projectId: string | undefined): void {
  const queryClient = useQueryClient();
  const socket = useSocketStore((s) => s.socket);
  const accessToken = useAuthStore((s) => s.accessToken);

  useEffect(() => {
    if (!accessToken) return;
    const { connect, joinProject } = useSocketStore.getState();
    connect(accessToken);
    if (projectId) joinProject(projectId);
  }, [accessToken, projectId]);

  useEffect(() => {
    if (!socket || !projectId) return;

    const invalidateActivity = () => {
      queryClient.invalidateQueries({ queryKey: ['activity', projectId] });
    };

    const invalidateTasks = () => {
      queryClient.invalidateQueries({ queryKey: ['tasks', projectId] });
    };

    const onTaskUpdated = (task: Task) => {
      let patched = false;
      if (task?.id) {
        queryClient.setQueriesData<TasksListResponse>({ queryKey: ['tasks', projectId] }, (old) => {
          if (!old?.tasks) return old;
          const idx = old.tasks.findIndex((t) => t.id === task.id);
          if (idx === -1) return old;
          patched = true;
          const tasks = [...old.tasks];
          tasks[idx] = task;
          return { ...old, tasks };
        });
      }
      if (!patched) invalidateTasks();
      invalidateActivity();
    };

    const onCommentCreated = (payload: CommentCreatedSocketPayload) => {
      const taskId = payload.taskId ?? payload.task_id;
      if (taskId) {
        queryClient.invalidateQueries({ queryKey: ['comments', taskId] });
      }
      invalidateTasks();
      invalidateActivity();
    };

    socket.on('task:updated', onTaskUpdated);
    socket.on('comment:created', onCommentCreated);

    return () => {
      socket.off('task:updated', onTaskUpdated);
      socket.off('comment:created', onCommentCreated);
    };
  }, [socket, projectId, queryClient]);
}
