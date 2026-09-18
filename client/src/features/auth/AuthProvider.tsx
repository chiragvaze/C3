import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AuthContext, type AuthContextValue, type AuthStatus } from './AuthContext';
import * as authApi from './auth.api';
import type { AuthUser } from './auth.types';

/**
 * Holds the current session for the app.
 *
 * The session itself lives in an HTTP-only cookie the browser sends
 * automatically; this only mirrors *who* is signed in, by asking the server.
 * Nothing security-relevant is stored in JavaScript, and no token is ever
 * written to localStorage (docs/SECURITY.md §3).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    authApi
      .fetchCurrentUser(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setUser(result.user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        // A 401 here is the normal anonymous case, not an error worth showing.
        setUser(null);
        setStatus('anonymous');
      });

    return () => {
      controller.abort();
    };
  }, []);

  const signIn = useCallback(
    async (email: string, password: string, rememberMe: boolean): Promise<AuthUser> => {
      const result = await authApi.login(email, password, rememberMe);
      setUser(result.user);
      setStatus('authenticated');
      return result.user;
    },
    [],
  );

  const signOut = useCallback(async (): Promise<void> => {
    try {
      await authApi.logout();
    } finally {
      // Clear locally even if the request failed, so the UI cannot keep
      // showing a session the user asked to end.
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const result = await authApi.fetchCurrentUser();
      setUser(result.user);
      setStatus('authenticated');
    } catch {
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, signIn, signOut, refresh }),
    [status, user, signIn, signOut, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
