import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { useUiStore } from "../stores/uiStore";
import { useSocketSync } from "../hooks/useSocketSync";
import AppLayout from "../components/AppLayout";
import TaskTable from "../components/TaskTable";
import TaskModal from "../components/TaskModal";
import AnalyticsCard from "../components/AnalyticsCard";
import ActivityFeed from "../components/ActivityFeed";
import type { ProjectsResponse } from "../types/api";

export default function ProjectPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const openTaskModal = useUiStore((s) => s.openTaskModal);

  const { data } = useQuery({
    queryKey: ["projects"],
    queryFn: () => api<ProjectsResponse>("/api/projects"),
  });

  const project = data?.projects?.find((p) => p.id === projectId);

  useSocketSync(projectId);

  return (
    <AppLayout
      title={project?.name ?? "Project"}
      subtitle="Tasks, analytics, and activity"
      headerActions={
        <button
          type="button"
          className="btn"
          onClick={() => openTaskModal(null)}
        >
          + New task
        </button>
      }
    >
      <div className="project-layout-grid">
        <AnalyticsCard projectId={projectId!} />
        <ActivityFeed projectId={projectId!} />
      </div>
      <TaskTable projectId={projectId!} />
      <TaskModal projectId={projectId!} />
    </AppLayout>
  );
}
