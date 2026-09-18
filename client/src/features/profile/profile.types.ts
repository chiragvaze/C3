import type { AuthUser, UserRole } from '../auth/auth.types';

/** Public view of a user. Never carries email or any auth data. */
export interface PublicUser {
  id: string;
  role: UserRole;
  accountStatus: 'ACTIVE' | 'ARCHIVED';
  isFormerMember: boolean;
  profile: {
    fullName: string;
    username: string;
    profilePhoto: string | null;
    department: string;
    year: number | null;
    bio: string | null;
    socialLinks: Record<string, string>;
  };
}

/**
 * Result of a profile lookup.
 *
 * `canonicalUsername` is a username chosen by the server, not a URL, so
 * navigating to it cannot be turned into an open redirect.
 */
export interface ProfileLookup {
  user: PublicUser;
  requestedUsername: string;
  canonicalUsername: string;
  isRedirect: boolean;
}

export interface UpdateProfilePayload {
  fullName?: string;
  department?: string;
  year?: number | null;
  bio?: string | null;
  socialLinks?: Record<string, string>;
}

export interface ProfileMutationResponse {
  user: AuthUser;
}
