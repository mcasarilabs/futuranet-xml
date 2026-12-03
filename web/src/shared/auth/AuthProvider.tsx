import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { ApiError, apiGet, apiSend } from '../api/client';
import { AUTH_ME_KEY } from '../api/query-client';
import type { AuthUserView, MeResponse } from '../api/types';

interface AuthContextValue {
  user: AuthUserView | null;
  status: 'loading' | 'authenticated' | 'anonymous';
  isAdmin: boolean;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useQuery<AuthUserView | null>({
    queryKey: AUTH_ME_KEY,
    queryFn: async () => {
      try {
        return (await apiGet<MeResponse>('/auth/me')).user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: Infinity,
  });

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiSend<MeResponse>('POST', '/auth/login', { email, password });
      queryClient.setQueryData(AUTH_ME_KEY, res.user);
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await apiSend('POST', '/auth/logout');
    } catch {
      // The session is dropped locally either way.
    }
    queryClient.setQueryData(AUTH_ME_KEY, null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
  }, [queryClient]);

  const user = me.data ?? null;
  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status: me.isPending ? 'loading' : user ? 'authenticated' : 'anonymous',
      isAdmin: user?.role === 'admin',
      login,
      logout,
    }),
    [user, me.isPending, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
