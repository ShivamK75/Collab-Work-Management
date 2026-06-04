import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useUiStore } from '../stores/uiStore';
import { useOptimisticStore } from '../stores/optimisticStore';
import type {
  Task,
  TasksListResponse,
  TaskStatus,
  CreateTaskPayload,
  TaskDependenciesResponse,
} from '../types/api';

export interface TaskPagination {
  pageIndex: number;
  pageSize: number;
  sortBy: string;
  sortDir: string;
}

export interface ProjectMember {
  id: string;
  display_name: string;
}

export function useProjectMembers(projectId: string | undefined) {
  return useQuery({
    queryKey: ['projectMembers', projectId],
    queryFn: () => api<{ members: ProjectMember[] }>(`/api/projects/${projectId}/members`),
    enabled: !!projectId,
    staleTime: 60_000,
  });
}

export function useTasks(projectId: string | undefined, pagination: TaskPagination) {
  const filters = useUiStore((s) => s.tableFilters);
  const params = new URLSearchParams({
    page: String(pagination.pageIndex + 1),
    pageSize: String(pagination.pageSize),
    sortBy: pagination.sortBy,
    sortDir: pagination.sortDir,
  });
  if (filters.status) params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);
  if (filters.assigneeId) params.set('assigneeId', filters.assigneeId);
  if (filters.priorityMin) params.set('priorityMin', filters.priorityMin);

  return useQuery({
    queryKey: ['tasks', projectId, pagination, filters],
    queryFn: () => api<TasksListResponse>(`/api/projects/${projectId}/tasks?${params}`),
    enabled: !!projectId,
    placeholderData: (prev) => prev,
  });
}

export function useProjectTasksPicker(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['tasks', projectId, 'picker'],
    queryFn: () =>
      api<TasksListResponse>(
        `/api/projects/${projectId}/tasks?page=1&pageSize=100&sortBy=title&sortDir=asc`
      ),
    enabled: !!projectId && enabled,
  });
}

export function useTaskDependencies(projectId: string, taskId: string | null) {
  return useQuery({
    queryKey: ['dependencies', projectId, taskId],
    queryFn: () =>
      api<TaskDependenciesResponse>(
        `/api/projects/${projectId}/tasks/${taskId}/dependencies`
      ),
    enabled: !!projectId && !!taskId,
  });
}

export function useCreateTask(projectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateTaskPayload) =>
      api(`/api/projects/${projectId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: payload.title,
          description: payload.description,
          status: payload.status ?? 'todo',
          priorityWeight: payload.priorityWeight ?? 1,
          dueDate: payload.dueDate || undefined,
          parentId: payload.parentId || undefined,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks', projectId] });
    },
  });
}

interface UpdateTaskVars {
  taskId: string;
  version: number;
  patch: Partial<Task>;
  previousTask: Task;
}

export function useUpdateTask(projectId: string) {
  const queryClient = useQueryClient();
  const { startOptimistic, confirmOptimistic, rollbackOptimistic } = useOptimisticStore();

  return useMutation({
    mutationFn: ({ taskId, version, patch }: UpdateTaskVars) =>
      api(`/api/projects/${projectId}/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ version, ...patch }),
      }),
    onMutate: async ({ taskId, patch, previousTask }) => {
      await queryClient.cancelQueries({ queryKey: ['tasks', projectId] });
      const optimistic: Task = { ...previousTask, ...patch, version: previousTask.version + 1 };
      startOptimistic(taskId, previousTask, optimistic);
      queryClient.setQueriesData<TasksListResponse>({ queryKey: ['tasks', projectId] }, (old) => {
        if (!old?.tasks) return old;
        return {
          ...old,
          tasks: old.tasks.map((t) => (t.id === taskId ? optimistic : t)),
        };
      });
      return { previousTask };
    },
    onError: (_err, { taskId }, ctx) => {
      const rolled = rollbackOptimistic(taskId) || ctx?.previousTask;
      if (rolled) {
        queryClient.setQueriesData<TasksListResponse>({ queryKey: ['tasks', projectId] }, (old) => {
          if (!old?.tasks) return old;
          return {
            ...old,
            tasks: old.tasks.map((t) => (t.id === taskId ? rolled : t)),
          };
        });
      }
    },
    onSuccess: (_data, { taskId }) => {
      confirmOptimistic(taskId);
      queryClient.invalidateQueries({ queryKey: ['tasks', projectId] });
    },
  });
}
