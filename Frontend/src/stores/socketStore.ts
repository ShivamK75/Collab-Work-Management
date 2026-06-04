import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';

const SOCKET_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

interface SocketState {
  socket: Socket | null;
  connected: boolean;
  currentProjectId: string | null;
  connect: (token: string) => Socket;
  disconnect: () => void;
  joinProject: (projectId: string) => void;
}

export const useSocketStore = create<SocketState>((set, get) => ({
  socket: null,
  connected: false,
  currentProjectId: null,

  connect: (token) => {
    const existing = get().socket;
    if (existing?.connected) return existing;

    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => set({ connected: true }));
    socket.on('disconnect', () => set({ connected: false }));

    set({ socket });
    return socket;
  },

  disconnect: () => {
    const { socket, currentProjectId } = get();
    if (currentProjectId) socket?.emit('project:leave', currentProjectId);
    socket?.disconnect();
    set({ socket: null, connected: false, currentProjectId: null });
  },

  joinProject: (projectId) => {
    const { socket, currentProjectId } = get();
    if (!socket) return;
    if (currentProjectId) socket.emit('project:leave', currentProjectId);
    socket.emit('project:join', projectId);
    set({ currentProjectId: projectId });
  },
}));
