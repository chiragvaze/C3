/** Engagement contracts (docs/API.md §6, §7). Mirrors the server DTOs. */

/**
 * Public engagement counts.
 *
 * No share count and no bookmark count: nothing increments the former in this
 * phase, and bookmarks are private (docs/PRD.md §24).
 */
export interface ArticleEngagement {
  likeCount: number;
  commentCount: number;
  repostCount: number;
}

/** The signed-in reader's own state; `null` when nobody is signed in. */
export interface ViewerInteraction {
  liked: boolean;
  bookmarked: boolean;
  reposted: boolean;
}

/** Server-confirmed result of a toggle. */
export interface ToggleResult {
  active: boolean;
  count: number;
}

export interface BookmarkResult {
  active: boolean;
}

export const REPORT_REASONS = [
  'SPAM',
  'INAPPROPRIATE',
  'COPYRIGHT',
  'FALSE_INFORMATION',
  'OTHER',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

/** Reader-facing wording for the documented reasons (docs/PRD.md §26). */
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  SPAM: 'Spam',
  INAPPROPRIATE: 'Inappropriate content',
  COPYRIGHT: 'Copyright or plagiarism',
  FALSE_INFORMATION: 'False or misleading information',
  OTHER: 'Something else',
};

export interface ReportResult {
  status: 'OPEN';
  created: boolean;
}
