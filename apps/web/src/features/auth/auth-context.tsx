import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { LoginResponse } from '@employee-registry/shared';
import { api, onSessionChange, refreshSession, setAccessToken } from '../../shared/api/http.ts';
import { AuthContext, type AuthContextValue, type AuthState } from './auth-store.ts';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null });
  const queryClient = useQueryClient();

  const apply = useCallback(
    (session: LoginResponse | null) => {
      if (session) {
        setAccessToken(session.accessToken);
        setState({ status: 'authenticated', user: session.user });
      } else {
        setAccessToken(null);
        // Данные прежнего пользователя не должны остаться в кэше вкладки.
        queryClient.clear();
        setState({ status: 'anonymous', user: null });
      }
    },
    [queryClient],
  );

  // При открытии страницы сеанс восстанавливается по httpOnly cookie.
  useEffect(() => {
    let cancelled = false;
    void refreshSession().then((session) => {
      if (!cancelled) apply(session);
    });
    const unsubscribe = onSessionChange((session) => {
      if (!cancelled) apply(session);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [apply]);

  const login = useCallback(
    async (username: string, password: string) => {
      const session = await api.post<LoginResponse>('/auth/login', { username, password });
      apply(session);
      return session.user;
    },
    [apply],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      apply(null);
    }
  }, [apply]);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const session = await api.post<LoginResponse>('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      apply(session);
    },
    [apply],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      login,
      logout,
      changePassword,
      can: (permission) =>
        state.status === 'authenticated' && state.user.permissions.includes(permission),
    }),
    [state, login, logout, changePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
