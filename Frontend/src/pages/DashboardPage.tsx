import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { useAuthStore } from "../stores/authStore";
import AppLayout from "../components/AppLayout";
import type { ProjectsResponse } from "../types/api";

export default function DashboardPage() {
  const logout = useAuthStore((s) => s.logout);
  const queryClient = useQueryClient();
  const [projectName, setProjectName] = useState("");

  const { data } = useQuery({
    queryKey: ["projects"],
    queryFn: () => api<ProjectsResponse>("/api/projects"),
  });

  const createProject = useMutation({
    mutationFn: (name: string) =>
      api("/api/projects", { method: "POST", body: JSON.stringify({ name }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["projects"] }),
  });

  const forceLogoutAll = useMutation({
    mutationFn: () => api("/api/auth/force-logout-all", { method: "POST" }),
    onSuccess: () => logout(),
  });

  const projects = data?.projects ?? [];

  return (
    <AppLayout
      title="Projects"
      subtitle="Create and open workspaces"
      headerActions={
        <button
          type="button"
          className="btn-ghost btn-danger-ghost"
          onClick={() => forceLogoutAll.mutate()}
          disabled={forceLogoutAll.isPending}
        >
          Sign out all devices
        </button>
      }
    >
      <div className="page-toolbar">
        <input
          className="grow"
          placeholder="New project name…"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && projectName.trim()) {
              createProject.mutate(projectName.trim());
              setProjectName("");
            }
          }}
        />
        <button
          type="button"
          className="btn"
          onClick={() => {
            createProject.mutate(projectName.trim());
            setProjectName("");
          }}
          disabled={!projectName.trim() || createProject.isPending}
        >
          {createProject.isPending ? "Creating…" : "Create project"}
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="empty-state">
          No projects yet. Create one above to get started.
        </div>
      ) : (
        <div className="project-grid">
          {projects.map((p) => {
            const health = p.health_score ?? 0;
            return (
              <Link
                key={p.id}
                to={`/projects/${p.id}`}
                className="card card-interactive project-card"
              >
                <h3>{p.name}</h3>
                <p
                  style={{
                    color: "var(--muted)",
                    fontSize: "0.85rem",
                    margin: 0,
                  }}
                >
                  Health score
                </p>
                <p className="stat-value" style={{ fontSize: "1.75rem" }}>
                  {health}%
                </p>
                <div className="health-bar" aria-hidden>
                  <div
                    className="health-bar-fill"
                    style={{ width: `${Math.min(100, health)}%` }}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </AppLayout>
  );
}
