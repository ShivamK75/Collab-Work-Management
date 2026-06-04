import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Notification } from "../types/api";

export default function NotificationsPanel() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["notifications"],
    queryFn: () =>
      api<{ notifications: Notification[] }>(
        "/api/notifications?unreadOnly=true",
      ),
    refetchInterval: 60_000,
  });

  const markRead = useMutation({
    mutationFn: (ids: string[]) =>
      api("/api/notifications/read", {
        method: "POST",
        body: JSON.stringify({ ids }),
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const items = data?.notifications ?? [];
  if (items.length === 0) {
    return (
      <p
        style={{
          color: "var(--muted)",
          fontSize: "0.8rem",
          padding: "0 0.5rem",
          margin: 0,
        }}
      >
        All caught up
      </p>
    );
  }

  return (
    <ul style={{ listStyle: "none", padding: "0 0.25rem", margin: 0 }}>
      {items.slice(0, 5).map((n) => (
        <li key={n.id} className="notification-item">
          <strong>{n.title}</strong>
          <p>{n.body}</p>
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: "0.3rem 0.5rem", fontSize: "0.75rem" }}
            onClick={() => markRead.mutate([n.id])}
          >
            Mark read
          </button>
        </li>
      ))}
    </ul>
  );
}
