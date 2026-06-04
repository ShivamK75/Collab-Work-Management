import { useEffect, type ReactNode } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "./stores/authStore";
import { useSocketStore } from "./stores/socketStore";
import { useUiStore } from "./stores/uiStore";
import { useNotificationSync } from "./hooks/useNotificationSync";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import ProjectPage from "./pages/ProjectPage";

function PrivateRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  return user ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const setTheme = useUiStore((s) => s.setTheme);
  const theme = useUiStore((s) => s.theme);
  const socket = useSocketStore((s) => s.socket);
  const queryClient = useQueryClient();

  useNotificationSync();

  useEffect(() => {
    const normalized =
      theme === "dark"
        ? "dim"
        : theme === "light" || theme === "dim"
          ? theme
          : "light";
    if (normalized !== theme) setTheme(normalized);
    else setTheme(theme);
  }, [setTheme, theme]);

  useEffect(() => {
    if (accessToken) useSocketStore.getState().connect(accessToken);
    else useSocketStore.getState().disconnect();
  }, [accessToken]);

  useEffect(() => {
    if (!socket || !accessToken) return;

    const invalidateProjects = () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    };

    socket.on("project:updated", invalidateProjects);

    return () => {
      socket.off("project:updated", invalidateProjects);
    };
  }, [socket, accessToken, queryClient]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <PrivateRoute>
              <DashboardPage />
            </PrivateRoute>
          }
        />
        <Route
          path="/projects/:projectId"
          element={
            <PrivateRoute>
              <ProjectPage />
            </PrivateRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
