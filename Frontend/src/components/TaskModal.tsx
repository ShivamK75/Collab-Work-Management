import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { useUiStore } from "../stores/uiStore";
import {
  useCreateTask,
  useProjectTasksPicker,
  useTaskDependencies,
  useUpdateTask,
} from "../hooks/useTasks";
import type { Comment, Task } from "../types/api";

interface TaskModalProps {
  projectId: string;
}

function toDateInputValue(iso?: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

function TaskFieldsForm({
  dueDate,
  priorityWeight,
  parentId,
  parentOptions,
  excludeTaskId,
  onDueDateChange,
  onPriorityWeightChange,
  onParentIdChange,
}: {
  dueDate: string;
  priorityWeight: number;
  parentId: string;
  parentOptions: Task[];
  excludeTaskId?: string;
  onDueDateChange: (v: string) => void;
  onPriorityWeightChange: (v: number) => void;
  onParentIdChange: (v: string) => void;
}) {
  const candidates = parentOptions.filter((t) => t.id !== excludeTaskId);

  return (
    <>
      <div className="form-group">
        <label htmlFor="task-due-date">Due date</label>
        <input
          id="task-due-date"
          type="date"
          value={dueDate}
          onChange={(e) => onDueDateChange(e.target.value)}
        />
      </div>
      <div className="form-group">
        <label htmlFor="task-priority">Priority weight (1–10)</label>
        <input
          id="task-priority"
          type="number"
          min={1}
          max={10}
          value={priorityWeight}
          onChange={(e) =>
            onPriorityWeightChange(
              Math.min(10, Math.max(1, Number(e.target.value) || 1)),
            )
          }
        />
      </div>
      <div className="form-group">
        <label htmlFor="task-parent">Parent task (subtask of)</label>
        <select
          id="task-parent"
          value={parentId}
          onChange={(e) => onParentIdChange(e.target.value)}
        >
          <option value="">None</option>
          {candidates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

export default function TaskModal({ projectId }: TaskModalProps) {
  const { taskModalOpen, taskModalTaskId, closeTaskModal } = useUiStore();
  const queryClient = useQueryClient();
  const [comment, setComment] = useState("");
  const [title, setTitle] = useState("");
  const [dependsOn, setDependsOn] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priorityWeight, setPriorityWeight] = useState(1);
  const [parentId, setParentId] = useState("");

  const isEdit = !!taskModalTaskId;

  const { data: pickerData } = useProjectTasksPicker(projectId, taskModalOpen);
  const projectTasks = pickerData?.tasks ?? [];

  const task = isEdit
    ? projectTasks.find((t) => t.id === taskModalTaskId)
    : undefined;

  const { data: depsData, isLoading: depsLoading } = useTaskDependencies(
    projectId,
    taskModalTaskId,
  );

  const { data: commentsData } = useQuery({
    queryKey: ["comments", taskModalTaskId],
    queryFn: () =>
      api<{ comments: Comment[] }>(
        `/api/projects/${projectId}/tasks/${taskModalTaskId}/comments`,
      ),
    enabled: !!taskModalTaskId,
  });

  const createTask = useCreateTask(projectId);
  const updateTask = useUpdateTask(projectId);

  useEffect(() => {
    if (!taskModalOpen) return;
    if (task) {
      setDueDate(toDateInputValue(task.due_date));
      setPriorityWeight(task.priority_weight ?? 1);
      setParentId(task.parent_id || "");
    } else if (!taskModalTaskId) {
      setTitle("");
      setDueDate("");
      setPriorityWeight(1);
      setParentId("");
      setDependsOn("");
    }
  }, [task, taskModalOpen, taskModalTaskId]);

  const addComment = useMutation({
    mutationFn: (body: string) =>
      api(`/api/projects/${projectId}/tasks/${taskModalTaskId}/comments`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    onSuccess: () => {
      setComment("");
      queryClient.invalidateQueries({
        queryKey: ["comments", taskModalTaskId],
      });
    },
  });

  const addDependency = useMutation({
    mutationFn: (dependsOnTaskId: string) =>
      api(`/api/projects/${projectId}/tasks/${taskModalTaskId}/dependencies`, {
        method: "POST",
        body: JSON.stringify({ dependsOnTaskId }),
      }),
    onSuccess: () => {
      setDependsOn("");
      queryClient.invalidateQueries({
        queryKey: ["dependencies", projectId, taskModalTaskId],
      });
      queryClient.invalidateQueries({ queryKey: ["tasks", projectId] });
    },
  });

  const buildSmartFieldsPatch = () => ({
    priority_weight: priorityWeight,
    due_date: dueDate ? dueDate : null,
    parent_id: parentId || null,
  });

  const handleCreate = () => {
    createTask.mutate(
      {
        title: title.trim(),
        status: "todo",
        priorityWeight,
        dueDate: dueDate || null,
        parentId: parentId || null,
      },
      { onSuccess: () => closeTaskModal() },
    );
  };

  const handleSave = () => {
    if (!task || !taskModalTaskId) return;
    updateTask.mutate({
      taskId: taskModalTaskId,
      version: task.version,
      patch: buildSmartFieldsPatch(),
      previousTask: task,
    });
  };

  if (!taskModalOpen) return null;

  return (
    <div className="modal-backdrop" onClick={closeTaskModal}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {isEdit && !task ? (
          <p style={{ color: "var(--muted)" }}>Loading task…</p>
        ) : isEdit && task ? (
          <>
            <h2>{task.title}</h2>
            <p style={{ color: "var(--muted)" }}>
              v{task.version} · {task.status}
            </p>
            {task.is_blocked && (
              <div className="alert warning">
                {task.blocked_reason || "Blocked by dependencies"}
              </div>
            )}

            <TaskFieldsForm
              dueDate={dueDate}
              priorityWeight={priorityWeight}
              parentId={parentId}
              parentOptions={projectTasks}
              excludeTaskId={task.id}
              onDueDateChange={setDueDate}
              onPriorityWeightChange={setPriorityWeight}
              onParentIdChange={setParentId}
            />
            <button
              type="button"
              className="btn"
              onClick={handleSave}
              disabled={updateTask.isPending}
            >
              {updateTask.isPending ? "Saving…" : "Save changes"}
            </button>
            {updateTask.isError && (
              <div className="alert error">
                {updateTask.error instanceof Error
                  ? updateTask.error.message
                  : "Failed to save"}
              </div>
            )}
            {updateTask.isSuccess && (
              <div className="alert success">Task updated</div>
            )}

            <h3>Dependencies</h3>
            {depsLoading ? (
              <p style={{ color: "var(--muted)" }}>Loading dependencies…</p>
            ) : (depsData?.dependencies?.length ?? 0) > 0 ? (
              <ul>
                {depsData!.dependencies.map((d) => (
                  <li key={d.depends_on_task_id}>
                    <strong>{d.depends_on_title}</strong>
                    <span className="badge" style={{ marginLeft: "0.5rem" }}>
                      {d.depends_on_status}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ color: "var(--muted)" }}>No dependencies yet</p>
            )}

            <div className="form-group">
              <label>Add dependency</label>
              <select
                value={dependsOn}
                onChange={(e) => setDependsOn(e.target.value)}
              >
                <option value="">Select task…</option>
                {projectTasks
                  .filter((t) => t.id !== task.id)
                  .filter(
                    (t) =>
                      !depsData?.dependencies?.some(
                        (d) => d.depends_on_task_id === t.id,
                      ),
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.5rem" }}
                disabled={!dependsOn}
                onClick={() => addDependency.mutate(dependsOn)}
              >
                Add dependency
              </button>
              {addDependency.isError && (
                <div className="alert error">
                  {addDependency.error instanceof Error
                    ? addDependency.error.message
                    : "Failed"}
                </div>
              )}
            </div>

            <h3>Comments</h3>
            <ul>
              {(commentsData?.comments || []).map((c) => (
                <li key={c.id}>
                  <strong>{c.display_name}</strong>: {c.body}
                </li>
              ))}
            </ul>
            <div className="form-group">
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
              />
              <button
                type="button"
                className="btn"
                onClick={() => addComment.mutate(comment)}
                disabled={!comment.trim()}
              >
                Post comment
              </button>
            </div>
            <div className="form-group">
              <label>Attachment</label>
              <input
                type="file"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const form = new FormData();
                  form.append("file", file);
                  const token = localStorage.getItem("accessToken");
                  const deviceId = localStorage.getItem("deviceId");
                  await fetch(
                    `${import.meta.env.VITE_API_URL || ""}/api/projects/${projectId}/tasks/${taskModalTaskId}/attachments`,
                    {
                      method: "POST",
                      headers: {
                        Authorization: `Bearer ${token}`,
                        "X-Device-Id": deviceId || "",
                      },
                      body: form,
                    },
                  );
                  alert("File uploaded");
                }}
              />
            </div>
          </>
        ) : (
          <>
            <h2>New task</h2>
            <div className="form-group">
              <label htmlFor="task-title">Title</label>
              <input
                id="task-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title"
              />
            </div>
            <TaskFieldsForm
              dueDate={dueDate}
              priorityWeight={priorityWeight}
              parentId={parentId}
              parentOptions={projectTasks}
              onDueDateChange={setDueDate}
              onPriorityWeightChange={setPriorityWeight}
              onParentIdChange={setParentId}
            />
            <button
              type="button"
              className="btn"
              onClick={handleCreate}
              disabled={!title.trim() || createTask.isPending}
            >
              {createTask.isPending ? "Creating…" : "Create"}
            </button>
            {createTask.isError && (
              <div className="alert error">
                {createTask.error instanceof Error
                  ? createTask.error.message
                  : "Failed to create"}
              </div>
            )}
          </>
        )}
        <button
          type="button"
          className="btn-ghost"
          style={{ marginTop: "1rem" }}
          onClick={closeTaskModal}
        >
          Close
        </button>
      </div>
    </div>
  );
}
