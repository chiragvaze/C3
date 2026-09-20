/**
 * Trending constants (docs/ARCHITECTURE.md §13, Phase 9 decisions BD-2/BD-4,
 * Phase 10 decision BD-8).
 *
 * Weights and the candidate window are configuration, not database fields —
 * trending is computed on read from `articles.engagement.*` and
 * `articles.viewStats.totalViews`, never stored.
 *
 * Views joined the formula in Phase 10, once there was a view counter the
 * server actually maintains. They carry the same weight as a like: a view is
 * the cheapest signal a reader can give, so it must not outweigh a
 * deliberate one.
 */
export const TRENDING_WINDOW_DAYS = 14;
export const TRENDING_VIEW_WEIGHT = 1;
export const TRENDING_LIKE_WEIGHT = 1;
export const TRENDING_COMMENT_WEIGHT = 2;
export const TRENDING_REPOST_WEIGHT = 3;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Search bounds (Phase 9 resolved item). */
export const SEARCH_QUERY_MIN_LENGTH = 2;
export const SEARCH_QUERY_MAX_LENGTH = 100;
