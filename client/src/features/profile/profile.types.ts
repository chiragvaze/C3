import type { AuthUser, UserRole } from '../auth/auth.types';
import type { PublicArticleSummary } from '../articles/article.types';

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
  /**
   * The author's published articles (docs/PRD.md §29).
   *
   * Published only — a profile never discloses drafts or work in review — and
   * preserved for archived accounts.
   */
  articles: PublicArticleSummary[];
  articleTotal: number;
  /**
   * Articles this user has reposted (docs/PRD.md §23.2).
   *
   * References to the originals — each carries its own author's attribution,
   * not this profile's owner.
   */
  reposts: PublicArticleSummary[];
  repostTotal: number;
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
