import { createContext } from 'react';
import type { AuthUser } from './auth.types';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  signIn: (email: string, password: string, rememberMe: boolean) => Promise<AuthUser>;
  signOut: () => Promise<void>;
  /** Re-read the session from the server. */
  refresh: () => Promise<void>;
}

/**
 * Split from the provider component so the module exports only non-components,
 * which keeps React Fast Refresh working correctly.
 */
export const AuthContext = createContext<AuthContextValue | undefined>(undefined);
