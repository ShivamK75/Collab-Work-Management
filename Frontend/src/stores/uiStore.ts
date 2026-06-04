import { create } from 'zustand';

export interface TableFilters {
  status: string;
  search: string;
  assigneeId: string;
  priorityMin: string;
}

interface UiState {
  theme: string;
  taskModalOpen: boolean;
  taskModalTaskId: string | null;
  tableFilters: TableFilters;
  tablePageIndex: number;
  tablePageSize: number;
  setTheme: (theme: string) => void;
  openTaskModal: (taskId?: string | null) => void;
  closeTaskModal: () => void;
  setTableFilters: (patch: Partial<TableFilters>) => void;
  setTablePageIndex: (pageIndex: number) => void;
  setTablePageSize: (pageSize: number) => void;
}

function normalizeTheme(stored: string | null): string {
  if (!stored || stored === 'dark') return stored === 'dark' ? 'dim' : 'light';
  if (stored === 'dim' || stored === 'light') return stored;
  return 'light';
}

/** UI-only state: modals, filters, theme — not server data */
export const useUiStore = create<UiState>((set) => ({
  theme: normalizeTheme(localStorage.getItem('theme')),
  taskModalOpen: false,
  taskModalTaskId: null,
  tableFilters: {
    status: '',
    search: '',
    assigneeId: '',
    priorityMin: '',
  },
  tablePageIndex: 0,
  tablePageSize: 10,

  setTheme: (theme) => {
    localStorage.setItem('theme', theme);
    document.documentElement.setAttribute('data-theme', theme === 'dim' ? 'dim' : 'light');
    set({ theme });
  },

  openTaskModal: (taskId = null) => set({ taskModalOpen: true, taskModalTaskId: taskId }),
  closeTaskModal: () => set({ taskModalOpen: false, taskModalTaskId: null }),

  setTableFilters: (patch) =>
    set((s) => ({
      tableFilters: { ...s.tableFilters, ...patch },
      tablePageIndex: 0,
    })),

  setTablePageIndex: (tablePageIndex) => set({ tablePageIndex }),

  setTablePageSize: (tablePageSize) => set({ tablePageSize, tablePageIndex: 0 }),
}));
