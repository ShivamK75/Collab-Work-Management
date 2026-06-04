import { EventEmitter } from 'events';

const bus = new EventEmitter();
bus.setMaxListeners(50);

const Events = {
  TASK_UPDATED: 'task:updated',
  TASK_STATUS_CHANGED: 'task:status_changed',
  TASK_ASSIGNED: 'task:assigned',
  COMMENT_CREATED: 'comment:created',
  PROJECT_UPDATED: 'project:updated',
} as const;

export { bus, Events };
