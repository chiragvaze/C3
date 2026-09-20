/** Discovery contracts (docs/API.md §15). Mirrors the server DTOs. */

export const EXPLORE_SORTS = ['latest', 'popular', 'discussed'] as const;
export type ExploreSort = (typeof EXPLORE_SORTS)[number];

export const SORT_LABELS: Record<ExploreSort, string> = {
  latest: 'Latest',
  popular: 'Popular',
  discussed: 'Most discussed',
};

/** A row in `GET /api/users/search`. Never carries an email address. */
export interface UserSearchResult {
  id: string;
  fullName: string;
  username: string;
  profilePhoto: string | null;
  isFormerMember: boolean;
}

export interface UserSearchResponse {
  users: UserSearchResult[];
  total: number;
  page: number;
  limit: number;
}
