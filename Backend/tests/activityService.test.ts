import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDiff } from '../src/services/activityService';
import { isDedupeUniqueViolation } from '../src/services/notificationService';
import { Prisma } from '@prisma/client';

describe('buildDiff', () => {
  it('returns empty diff when before and after match', () => {
    assert.deepEqual(buildDiff({ a: 1 }, { a: 1 }), {});
  });

  it('records changed fields only', () => {
    const diff = buildDiff({ status: 'todo', title: 'A' }, { status: 'done', title: 'A' });
    assert.deepEqual(diff, {
      status: { before: 'todo', after: 'done' },
    });
  });

  it('includes keys added or removed', () => {
    const diff = buildDiff({ x: 1 }, { x: 1, y: 2 });
    assert.deepEqual(diff.y, { before: undefined, after: 2 });
  });
});

describe('notification dedupe helper', () => {
  it('detects Prisma unique constraint errors', () => {
    const err = new Prisma.PrismaClientKnownRequestError('Unique', {
      code: 'P2002',
      clientVersion: 'test',
    });
    assert.equal(isDedupeUniqueViolation(err), true);
    assert.equal(isDedupeUniqueViolation(new Error('other')), false);
  });
});
