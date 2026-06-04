import type { ActivityLog } from '../types/api';

const FIELD_LABELS: Record<string, string> = {
  title: 'title',
  description: 'description',
  status: 'status',
  priority_weight: 'priority',
  due_date: 'due date',
  assignee_id: 'assignee',
  name: 'name',
  body: 'comment',
};

function formatValue(key: string, val: unknown): string {
  if (val == null || val === '') return 'none';
  if (key === 'due_date' && typeof val === 'string') {
    return new Date(val).toLocaleDateString();
  }
  if (key === 'status' && typeof val === 'string') {
    return val.replace(/_/g, ' ');
  }
  return String(val);
}

function taskTitle(diff?: ActivityLog['diff']): string | undefined {
  const title = diff?.title;
  if (!title) return undefined;
  const value = title.after ?? title.before;
  return typeof value === 'string' && value ? value : undefined;
}

export function formatActivityMessage(activity: ActivityLog): string {
  const { action, entity_type: entityType, diff } = activity;

  if (action === 'created') {
    if (entityType === 'task') {
      const title = taskTitle(diff);
      return title ? `created task "${title}"` : 'created a task';
    }
    if (entityType === 'comment') {
      const body = diff?.body?.after;
      if (typeof body === 'string' && body.trim()) {
        const preview = body.length > 60 ? `${body.slice(0, 60)}…` : body;
        return `commented "${preview}"`;
      }
      return 'added a comment';
    }
    if (entityType === 'project') {
      const name = diff?.name?.after;
      return typeof name === 'string' ? `created project "${name}"` : 'created a project';
    }
    return `created ${entityType}`;
  }

  if (action === 'updated' && diff) {
    const changes = Object.entries(diff)
      .filter(([key]) => FIELD_LABELS[key])
      .map(([key, entry]) => {
        const label = FIELD_LABELS[key];
        return `${label} from ${formatValue(key, entry.before)} to ${formatValue(key, entry.after)}`;
      });

    if (changes.length === 0) {
      return entityType === 'task' ? 'updated a task' : `updated ${entityType}`;
    }

    const title = entityType === 'task' ? taskTitle(diff) : undefined;
    const subject = title ? `"${title}"` : entityType === 'project' ? 'project' : 'task';
    return `updated ${subject}: ${changes.join(', ')}`;
  }

  return `${action.replace(/_/g, ' ')} on ${entityType.replace(/_/g, ' ')}`;
}
