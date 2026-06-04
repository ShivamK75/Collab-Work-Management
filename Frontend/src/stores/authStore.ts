import { create } from 'zustand';
import { api, getDeviceId } from '../api/client';
import type { AuthSession, User } from '../types/api';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  suspicious: boolean;
  setSession: (session: AuthSession) => void;
  clearSession: () => void;
  login: (email: string, password: string) => Promise<AuthSession>;
  register: (email: string, password: string, displayName: string) => Promise<AuthSession>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: JSON.parse(localStorage.getItem('user') || 'null') as User | null,
  accessToken: localStorage.getItem('accessToken'),
  refreshToken: localStorage.getItem('refreshToken'),
  suspicious: false,

  setSession: ({ user, accessToken, refreshToken, suspicious }) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('accessToken', accessToken);
    localStorage.setItem('refreshToken', refreshToken);
    set({ user, accessToken, refreshToken, suspicious: !!suspicious });
  },

  clearSession: () => {
    localStorage.removeItem('user');
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    set({ user: null, accessToken: null, refreshToken: null, suspicious: false });
  },

  login: async (email: string, password: string): Promise<AuthSession> => {
    const data = await api<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, deviceId: getDeviceId() }),
    });
    useAuthStore.getState().setSession(data);
    return data;
  },

  register: async (email: string, password: string, displayName: string): Promise<AuthSession> => {
    await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName }),
    });
    const { login } = useAuthStore.getState();
    return login(email, password);
  },

  logout: async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    useAuthStore.getState().clearSession();
  },
}));
