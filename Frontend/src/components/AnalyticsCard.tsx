import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { ProjectMetrics } from "../types/api";

interface AnalyticsCardProps {
  projectId: string;
}

export default function AnalyticsCard({ projectId }: AnalyticsCardProps) {
  const { data, isLoading } = useQuery({
    queryKey: ["analytics", projectId],
    queryFn: () =>
      api<{ metrics: ProjectMetrics }>(`/api/projects/${projectId}/analytics`),
    enabled: !!projectId,
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <div className="card">
        <p style={{ color: "var(--muted)", margin: 0 }}>Loading analytics…</p>
      </div>
    );
  }

  const m = data?.metrics;
  if (!m) return null;

  return (
    <div className="card">
      <h3 className="section-heading">Project health</h3>
      <p className="stat-value">{m.health}%</p>
      <div className="health-bar" aria-hidden>
        <div
          className="health-bar-fill"
          style={{ width: `${Math.min(100, m.health)}%` }}
        />
      </div>
      <div className="metrics-row">
        <div className="metric-item">
          <strong>{m.completionRate}%</strong>
          <span>Completion</span>
        </div>
        <div className="metric-item">
          <strong>{m.overdueCount}</strong>
          <span>Overdue</span>
        </div>
        <div className="metric-item">
          <strong>{m.productivity?.length ?? 0}</strong>
          <span>Contributors</span>
        </div>
      </div>
      {m.productivity?.length > 0 && (
        <>
          <h4 className="section-heading" style={{ marginTop: "1.25rem" }}>
            Productivity
          </h4>
          <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.85rem" }}>
            {m.productivity.map((p) => (
              <li key={p.userId}>
                Score {p.score}{" "}
                <span style={{ color: "var(--muted)" }}>
                  ({p.openTasks} open)
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
