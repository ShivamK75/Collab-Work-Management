export interface User {
  id: string;
  email: string;
  displayName?: string;
  display_name?: string;
}

export interface AuthSession {
  user: User;
  accessToken: string;
  refreshToken: string;
  jti?: string;
  suspicious?: boolean;
}

export interface Project {
  id: string;
  name: string;
  description?: string | null;
  owner_id: string;
  health_score?: number;
  updated_at?: string;
}

export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'blocked' | 'done';

export interface Task {
  id: string;
  project_id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority_weight: number;
  due_date?: string | null;
  assignee_id?: string | null;
  assignee_name?: string | null;
  parent_id?: string | null;
  version: number;
  is_blocked: boolean;
  blocked_reason?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface TasksListResponse {
  tasks: Task[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProjectsResponse {
  projects: Project[];
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  payload?: Record<string, unknown>;
  is_read?: boolean;
  created_at?: string;
}

export interface ActivityDiffEntry {
  before: unknown;
  after: unknown;
}

export interface ActivityLog {
  id: string;
  action: string;
  entity_type: string;
  entity_id?: string;
  actor_name?: string | null;
  diff?: Record<string, ActivityDiffEntry>;
  created_at: string;
}

export interface ProjectMetrics {
  completionRate: number;
  overdueCount: number;
  productivity: { userId: string; openTasks: number; score: number }[];
  health: number;
  memberCount?: number;
}

export interface Comment {
  id: string;
  body: string;
  display_name?: string;
  user_id: string;
  task_id: string;
  created_at?: string;
}

export interface TaskDependency {
  task_id: string;
  depends_on_task_id: string;
  depends_on_title: string;
  depends_on_status: TaskStatus;
}

export interface TaskDependenciesResponse {
  dependencies: TaskDependency[];
}

export interface CreateTaskPayload {
  title: string;
  description?: string;
  status?: TaskStatus;
  priorityWeight?: number;
  dueDate?: string | null;
  parentId?: string | null;
}

/** Socket `comment:created` payload (includes taskId for cache invalidation). */
export interface CommentCreatedSocketPayload extends Omit<Comment, 'task_id'> {
  task_id?: string;
  taskId: string;
}

export interface ApiError extends Error {
  status?: number;
  data?: { error?: string; current?: Task };
}
