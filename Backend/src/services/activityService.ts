import { Prisma } from '@prisma/client';
import { prisma } from '../config/db';

interface ActivityLogEntry {
  projectId: string;
  entityType: string;
  entityId: string;
  action: string;
  actorId: string | null;
  diff?: Record<string, unknown>;
}

interface PendingLog extends ActivityLogEntry {
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

let pendingLogs: PendingLog[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const BATCH_SIZE = 20;
const FLUSH_MS = 500;

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushBatch().catch((e) => console.error('Activity flush error:', e));
  }, FLUSH_MS);
}

async function flushBatch(): Promise<void> {
  flushTimer = null;
  if (pendingLogs.length === 0) return;
  const batch = pendingLogs.splice(0, BATCH_SIZE);
  await prisma.activityLog.createMany({
    data: batch.map((log) => ({
      project_id: log.projectId,
      entity_type: log.entityType,
      entity_id: log.entityId,
      action: log.action,
      actor_id: log.actorId,
      diff: (log.diff || {}) as Prisma.InputJsonValue,
    })),
  });
  if (pendingLogs.length > 0) scheduleFlush();
}

function buildDiff(
  before?: Record<string, unknown>,
  after?: Record<string, unknown>
): Record<string, { before: unknown; after: unknown }> {
  const diff: Record<string, { before: unknown; after: unknown }> = {};
  const keysSet = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const k of keysSet) {
    if (JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k])) {
      diff[k] = { before: before?.[k], after: after?.[k] };
    }
  }
  return diff;
}

function logActivity({
  projectId,
  entityType,
  entityId,
  action,
  actorId,
  before,
  after,
}: ActivityLogEntry & { before?: Record<string, unknown>; after?: Record<string, unknown> }): void {
  pendingLogs.push({
    projectId,
    entityType,
    entityId,
    action,
    actorId,
    diff: buildDiff(before, after),
  });
  if (pendingLogs.length >= BATCH_SIZE) {
    flushBatch().catch((e) => console.error('Activity flush error:', e));
  } else {
    scheduleFlush();
  }
}

export { logActivity, buildDiff, flushBatch };
