import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canTransition } from '../src/services/taskEngine';

describe('taskEngine', () => {
  it('allows valid status transitions', () => {
    assert.equal(canTransition('todo', 'in_progress'), true);
    assert.equal(canTransition('in_progress', 'review'), true);
    assert.equal(canTransition('review', 'done'), true);
  });

  it('rejects invalid status transitions', () => {
    assert.equal(canTransition('todo', 'done'), false);
    assert.equal(canTransition('done', 'todo'), false);
  });
});
