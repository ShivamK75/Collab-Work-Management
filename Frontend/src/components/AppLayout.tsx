import type { ReactNode } from "react";
import { NavLink, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { useAuthStore } from "../stores/authStore";
import { useUiStore } from "../stores/uiStore";
import { useSocketStore } from "../stores/socketStore";
import NotificationsPanel from "./NotificationsPanel";
import type { ProjectsResponse } from "../types/api";

interface AppLayoutProps {
  title: string;
  subtitle?: string;
  headerActions?: ReactNode;
  children: ReactNode;
}

function initials(name?: string | null, email?: string): string {
  if (name?.trim()) {
    const parts = name.trim().split(/\s+/);
    return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
  }
  return (email?.[0] ?? "?").toUpperCase();
}

export default function AppLayout({
  title,
  subtitle,
  headerActions,
  children,
}: AppLayoutProps) {
  const { projectId } = useParams<{ projectId?: string }>();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const connected = useSocketStore((s) => s.connected);

  const { data } = useQuery({
    queryKey: ["projects"],
    queryFn: () => api<ProjectsResponse>("/api/projects"),
  });

  const projects = data?.projects ?? [];
  const isDim = theme === "dim";

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="sidebar-brand">
          <h1>Collab Work</h1>
          <span>Task management</span>
        </div>

        <nav className="sidebar-nav">
          <p className="nav-section-label">Menu</p>
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `nav-link${isActive && !projectId ? " active" : ""}`
            }
          >
            <span aria-hidden>◫</span> Dashboard
          </NavLink>

          <p className="nav-section-label" style={{ marginTop: "1.25rem" }}>
            Projects
          </p>
          {projects.length === 0 ? (
            <p
              style={{
                fontSize: "0.85rem",
                color: "var(--muted)",
                padding: "0 0.5rem",
              }}
            >
              No projects yet
            </p>
          ) : (
            projects.map((p) => (
              <NavLink
                key={p.id}
                to={`/projects/${p.id}`}
                className={({ isActive }) =>
                  `nav-link${isActive ? " active" : ""}`
                }
              >
                <span aria-hidden>◇</span> {p.name}
              </NavLink>
            ))
          )}

          <p className="nav-section-label" style={{ marginTop: "1.25rem" }}>
            Notifications
          </p>
          <NotificationsPanel />
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="btn-ghost"
            style={{ width: "100%", marginBottom: "0.5rem" }}
            onClick={() => setTheme(isDim ? "light" : "dim")}
          >
            {isDim ? "☀ Light mode" : "◐ Warm dim"}
          </button>
          <button
            type="button"
            className="btn-ghost btn-danger-ghost"
            style={{ width: "100%" }}
            onClick={() => logout()}
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="app-main-wrap">
        <header className="app-header">
          <div className="header-title-block">
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <div className="header-actions">
            {headerActions}
            <span className={`status-pill${connected ? " online" : ""}`}>
              <span className="dot" />
              {connected ? "Live" : "Offline"}
            </span>
            <div className="user-chip" title={user?.email}>
              <span className="user-avatar">
                {initials(user?.displayName, user?.email)}
              </span>
              <span>{user?.displayName || user?.email}</span>
            </div>
          </div>
        </header>
        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}
