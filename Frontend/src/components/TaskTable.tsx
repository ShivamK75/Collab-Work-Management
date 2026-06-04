import { useEffect, useMemo, useState } from "react";
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import {
  useTasks,
  useUpdateTask,
  useProjectMembers,
  type TaskPagination,
} from "../hooks/useTasks";
import { useUiStore } from "../stores/uiStore";
import type { Task, TaskStatus } from "../types/api";
import type { ApiError } from "../types/api";

const SORTABLE_COLUMNS = new Set([
  "title",
  "status",
  "priority_weight",
  "due_date",
  "updated_at",
  "created_at",
]);

interface TaskTableProps {
  projectId: string;
}

function SortIndicator({
  columnId,
  sortBy,
  sortDir,
}: {
  columnId: string;
  sortBy: string;
  sortDir: string;
}) {
  if (sortBy !== columnId)
    return <span className="sort-indicator muted">↕</span>;
  return (
    <span className="sort-indicator">{sortDir === "asc" ? "↑" : "↓"}</span>
  );
}

export default function TaskTable({ projectId }: TaskTableProps) {
  const tableFilters = useUiStore((s) => s.tableFilters);
  const setTableFilters = useUiStore((s) => s.setTableFilters);
  const tablePageIndex = useUiStore((s) => s.tablePageIndex);
  const tablePageSize = useUiStore((s) => s.tablePageSize);
  const setTablePageIndex = useUiStore((s) => s.setTablePageIndex);
  const setTablePageSize = useUiStore((s) => s.setTablePageSize);
  const openTaskModal = useUiStore((s) => s.openTaskModal);

  const [searchInput, setSearchInput] = useState(tableFilters.search);
  const [sortBy, setSortBy] = useState("updated_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchInput !== tableFilters.search) {
        setTableFilters({ search: searchInput });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, tableFilters.search, setTableFilters]);

  const pagination = useMemo<TaskPagination>(
    () => ({
      pageIndex: tablePageIndex,
      pageSize: tablePageSize,
      sortBy,
      sortDir,
    }),
    [tablePageIndex, tablePageSize, sortBy, sortDir],
  );

  const sorting = useMemo<SortingState>(
    () => [{ id: sortBy, desc: sortDir === "desc" }],
    [sortBy, sortDir],
  );

  const { data, isLoading, isFetching } = useTasks(projectId, pagination);
  const { data: membersData } = useProjectMembers(projectId);
  const updateTask = useUpdateTask(projectId);

  const columns = useMemo<ColumnDef<Task>[]>(
    () => [
      {
        accessorKey: "title",
        header: "Title",
        enableSorting: true,
        cell: ({ row }) => (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => openTaskModal(row.original.id)}
          >
            {row.original.title}
          </button>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        enableSorting: true,
        cell: ({ getValue }) => {
          const status = getValue() as string;
          return (
            <span className={`badge status-${status}`}>
              {status.replace("_", " ")}
            </span>
          );
        },
      },
      {
        accessorKey: "priority_weight",
        header: "Priority",
        enableSorting: true,
        cell: ({ getValue }) => (
          <span className="badge">{getValue() as number}</span>
        ),
      },
      {
        accessorKey: "is_blocked",
        header: "Blocked",
        enableSorting: false,
        cell: ({ row }) =>
          row.original.is_blocked ? (
            <span
              className="badge blocked"
              title={row.original.blocked_reason || undefined}
            >
              Yes
            </span>
          ) : (
            "—"
          ),
      },
      {
        accessorKey: "assignee_name",
        header: "Assignee",
        enableSorting: false,
      },
      {
        accessorKey: "due_date",
        header: "Due",
        enableSorting: true,
        cell: ({ getValue }) => {
          const v = getValue() as string | null;
          return v ? new Date(v).toLocaleDateString() : "—";
        },
      },
      {
        id: "actions",
        header: "Quick status",
        enableSorting: false,
        cell: ({ row }) => (
          <select
            value={row.original.status}
            onChange={(e) => {
              const status = e.target.value as TaskStatus;
              updateTask.mutate({
                taskId: row.original.id,
                version: row.original.version,
                patch: { status },
                previousTask: row.original,
              });
            }}
          >
            <option value="todo">todo</option>
            <option value="in_progress">in_progress</option>
            <option value="review">review</option>
            <option value="done">done</option>
            <option value="blocked">blocked</option>
          </select>
        ),
      },
    ],
    [openTaskModal, updateTask],
  );

  const table = useReactTable({
    data: data?.tasks ?? [],
    columns,
    pageCount: data ? Math.ceil(data.total / pagination.pageSize) : 0,
    state: {
      pagination: {
        pageIndex: pagination.pageIndex,
        pageSize: pagination.pageSize,
      },
      sorting,
    },
    manualPagination: true,
    manualSorting: true,
    getCoreRowModel: getCoreRowModel(),
  });

  const toggleSort = (col: string) => {
    if (!SORTABLE_COLUMNS.has(col)) return;
    setSortDir(sortBy === col && sortDir === "desc" ? "asc" : "desc");
    setSortBy(col);
    setTablePageIndex(0);
  };

  if (isLoading) return <p>Loading tasks…</p>;

  const updateError = updateTask.error as ApiError | null;
  const pageCount = Math.max(1, table.getPageCount());

  return (
    <div className="card">
      <div
        style={{
          display: "flex",
          gap: "0.75rem",
          marginBottom: "1rem",
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <input
          placeholder="Search tasks…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <select
          value={tableFilters.status}
          onChange={(e) => setTableFilters({ status: e.target.value })}
        >
          <option value="">All statuses</option>
          <option value="todo">todo</option>
          <option value="in_progress">in_progress</option>
          <option value="review">review</option>
          <option value="done">done</option>
          <option value="blocked">blocked</option>
        </select>
        <select
          value={tableFilters.assigneeId}
          onChange={(e) => setTableFilters({ assigneeId: e.target.value })}
        >
          <option value="">All assignees</option>
          {(membersData?.members ?? []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.display_name}
            </option>
          ))}
        </select>
        <label
          style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}
        >
          Min priority
          <select
            value={tableFilters.priorityMin}
            onChange={(e) => setTableFilters({ priorityMin: e.target.value })}
          >
            <option value="">Any</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={String(n)}>
                {n}+
              </option>
            ))}
          </select>
        </label>
        <label
          style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}
        >
          Per page
          <select
            value={tablePageSize}
            onChange={(e) => setTablePageSize(Number(e.target.value))}
          >
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>
        </label>
        {isFetching && (
          <span style={{ color: "var(--muted)" }}>Refreshing…</span>
        )}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const canSort = h.column.getCanSort();
                  return (
                    <th
                      key={h.id}
                      className={canSort ? "sortable" : undefined}
                      onClick={() => canSort && toggleSort(h.column.id)}
                    >
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      {canSort && (
                        <SortIndicator
                          columnId={h.column.id}
                          sortBy={sortBy}
                          sortDir={sortDir}
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div
        style={{
          marginTop: "1rem",
          display: "flex",
          gap: "0.5rem",
          alignItems: "center",
        }}
      >
        <button
          type="button"
          className="btn-ghost"
          disabled={pagination.pageIndex === 0}
          onClick={() => setTablePageIndex(pagination.pageIndex - 1)}
        >
          Prev
        </button>
        <span>
          Page {pagination.pageIndex + 1} of {pageCount} ({data?.total ?? 0}{" "}
          tasks)
        </span>
        <button
          type="button"
          className="btn-ghost"
          disabled={
            (pagination.pageIndex + 1) * pagination.pageSize >=
            (data?.total ?? 0)
          }
          onClick={() => setTablePageIndex(pagination.pageIndex + 1)}
        >
          Next
        </button>
      </div>

      {updateTask.isError && updateError && (
        <div className="alert error" style={{ marginTop: "1rem" }}>
          {updateError.message}
          {updateError.status === 409 &&
            " — another user edited this task. Data was rolled back."}
        </div>
      )}
    </div>
  );
}
