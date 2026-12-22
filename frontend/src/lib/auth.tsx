import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, type SessionResponse } from './api';
import { disconnectLive } from './live';
import type { User } from './types';
import { forgetAnswers } from './useApi';

export interface AuthState {
  user: User | null;
  loading: boolean;
  login(username: string, password: string): Promise<User>;
  logout(): Promise<void>;
  reload(): Promise<void>;
}

const RESTORE_RETRY_MS = 3000;

/** Exported so tests can provide a signed-in user without a server. */
export const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  /** Set once there is nothing more to restore: someone logged in or out by hand, or the page is closing. */
  const restoreDone = useRef(false);

  useEffect(() => {
    api.onSessionChange((session) => {
      if (!session) forgetAnswers();
      setUser(session ? (session.user as User) : null);
    });
    restoreDone.current = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The refresh cookie restores the session after a reload. A server in trouble has not ended the
    // session, so keep trying rather than ask for a password that isn't needed.
    const restore = async () => {
      if (restoreDone.current) return;
      const restored = await api.refresh().catch(() => false);
      if (restoreDone.current) return;
      if (!restored && api.refreshMayStillWork()) timer = setTimeout(restore, RESTORE_RETRY_MS);
      else setLoading(false);
    };
    void restore();
    return () => {
      restoreDone.current = true;
      clearTimeout(timer);
    };
  }, []);

  const stopRestoring = useCallback(() => {
    restoreDone.current = true;
    setLoading(false);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const session = await api.post<SessionResponse<User>>('/api/auth/login', { username, password });
    forgetAnswers();
    api.setAccessToken(session.accessToken);
    setUser(session.user);
    stopRestoring();
    return session.user;
  }, [stopRestoring]);

  /** Always signs out here, even when the server has already ended the session (after a password change, say). */
  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Nothing left to end on the server.
    } finally {
      disconnectLive();
      forgetAnswers();
      api.setAccessToken(null);
      setUser(null);
      stopRestoring();
    }
  }, [stopRestoring]);

  const reload = useCallback(async () => {
    setUser(await api.get<User>('/api/users/me'));
  }, []);

  const value = useMemo(() => ({ user, loading, login, logout, reload }), [user, loading, login, logout, reload]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
