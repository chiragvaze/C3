/**
 * Interaction contracts (docs/DATABASE.md §7, docs/API.md §6, §7).
 */

/** Engagement counts shown to everyone, including anonymous readers. */
export interface ArticleEngagementDto {
  likeCount: number;
  commentCount: number;
  repostCount: number;
  // `shareCount` is deliberately absent: nothing in this phase increments it
  // (Phase 8 decision A7), so publishing it would be a promise the server
  // cannot keep. There is no bookmark count at all — bookmarks are private
  // (docs/PRD.md §24, decision A6).
}

/**
 * The calling user's own interaction state.
 *
 * `null` for an anonymous caller, which is what tells the client there is no
 * personal state to render — the same privacy-by-default shape Phase 7 used
 * for `editorial`.
 */
export interface ViewerInteractionDto {
  liked: boolean;
  bookmarked: boolean;
  reposted: boolean;
}

/** Result of a toggle, so the client can render server-confirmed state. */
export interface ToggleResultDto {
  /** Whether the interaction exists after this call. */
  active: boolean;
  /** The target's count after this call. */
  count: number;
}

/**
 * Outcome of one toggle attempt.
 *
 * `changed` is false when the request was a duplicate that the unique index
 * absorbed — the interaction is active either way, but no counter may move.
 */
export interface ToggleOutcome {
  active: boolean;
  changed: boolean;
}
