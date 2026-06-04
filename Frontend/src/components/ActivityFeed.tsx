import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { ActivityLog } from "../types/api";
import { formatActivityMessage } from "../utils/formatActivity";

interface ActivityFeedProps {
  projectId: string;
}

export default function ActivityFeed({ projectId }: ActivityFeedProps) {
  const { data, isLoading } = useQuery({
    queryKey: ["activity", projectId],
    queryFn: () =>
      api<{ activities: ActivityLog[] }>(
        `/api/projects/${projectId}/activity?limit=20`,
      ),
    enabled: !!projectId,
    refetchInterval: 30_000,
  });

  const activities = (data?.activities ?? []).filter(
    (a) => a.action !== "socket_sync",
  );

  return (
    <div className="card">
      <h3 className="section-heading">Activity</h3>
      {isLoading ? (
        <p style={{ color: "var(--muted)", fontSize: "0.85rem", margin: 0 }}>
          Loading…
        </p>
      ) : activities.length === 0 ? (
        <p style={{ color: "var(--muted)", fontSize: "0.85rem", margin: 0 }}>
          No activity yet
        </p>
      ) : (
        <ul className="activity-list">
          {activities.map((a) => (
            <li key={a.id} className="activity-item">
              <strong>{a.actor_name || "System"}</strong> —{" "}
              {formatActivityMessage(a)}
              <br />
              <span style={{ color: "var(--muted)", fontSize: "0.78rem" }}>
                {new Date(a.created_at).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
