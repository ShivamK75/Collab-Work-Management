import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSocketStore } from '../stores/socketStore';
import { useAuthStore } from '../stores/authStore';

/** User-room events (no project join required). */
export function useNotificationSync(): void {
  const queryClient = useQueryClient();
  const socket = useSocketStore((s) => s.socket);
  const accessToken = useAuthStore((s) => s.accessToken);

  useEffect(() => {
    if (!accessToken) return;
    useSocketStore.getState().connect(accessToken);
  }, [accessToken]);

  useEffect(() => {
    if (!socket) return;

    const invalidateNotifications = () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    };

    socket.on('notification:new', invalidateNotifications);
    socket.on('notification:read', invalidateNotifications);

    return () => {
      socket.off('notification:new', invalidateNotifications);
      socket.off('notification:read', invalidateNotifications);
    };
  }, [socket, queryClient]);
}
