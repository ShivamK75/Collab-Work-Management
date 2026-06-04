import { create } from 'zustand';
import type { Task } from '../types/api';

interface OptimisticEntry {
  previous: Task;
  optimistic: Task;
}

interface OptimisticState {
  pending: Record<string, OptimisticEntry>;
  startOptimistic: (taskId: string, previous: Task, optimistic: Task) => Task;
  confirmOptimistic: (taskId: string) => void;
  rollbackOptimistic: (taskId: string) => Task | null;
}

/**
 * Tracks in-flight optimistic task updates for rollback on failure.
 * Key: taskId -> { previous, pending }
 */
export const useOptimisticStore = create<OptimisticState>((set, get) => ({
  pending: {},

  startOptimistic: (taskId, previous, optimistic) => {
    set((s) => ({
      pending: { ...s.pending, [taskId]: { previous, optimistic } },
    }));
    return optimistic;
  },

  confirmOptimistic: (taskId) => {
    const copy = { ...get().pending };
    delete copy[taskId];
    set({ pending: copy });
  },

  rollbackOptimistic: (taskId) => {
    const entry = get().pending[taskId];
    const copy = { ...get().pending };
    delete copy[taskId];
    set({ pending: copy });
    return entry?.previous ?? null;
  },
}));
