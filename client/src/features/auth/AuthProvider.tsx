import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AuthContext, type AuthContextValue, type AuthStatus } from './AuthContext';
import * as authApi from './auth.api';
import { ApiRequestError } from '../../services/apiClient';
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

  /**
   * Sign in, then confirm the browser actually kept the session.
   *
   * A successful login response proves the password, not the session: the
   * session is the cookie, and a browser may refuse to store it (a cross-site
   * API with a `SameSite=Lax` cookie, blocked cookies). Trusting the response
   * body alone left the header showing a signed-in user while every
   * authenticated request failed with 401. Asking `/auth/me` — which succeeds
   * only when the cookie comes back — makes "signed in" mean the same thing
   * here as it does to the server.
   */
  const signIn = useCallback(
    async (email: string, password: string, rememberMe: boolean): Promise<AuthUser> => {
      await authApi.login(email, password, rememberMe);

      let confirmed: { user: AuthUser };
      try {
        confirmed = await authApi.fetchCurrentUser();
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 401) {
          throw new ApiRequestError(
            'AUTH_REQUIRED',
            'Your password was accepted, but this browser did not keep the sign-in cookie, so you are still signed out. Allow cookies for this site and try again.',
            401,
          );
        }
        throw error;
      }

      setUser(confirmed.user);
      setStatus('authenticated');
      return confirmed.user;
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
