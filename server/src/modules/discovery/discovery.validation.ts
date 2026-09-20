import { z } from 'zod';
import { EXPLORE_SORTS } from './discovery.types.js';
import { SEARCH_QUERY_MAX_LENGTH, SEARCH_QUERY_MIN_LENGTH } from './discovery.constants.js';

/**
 * Request schemas for discovery endpoints (docs/CODING-RULES.md §7).
 *
 * `strictObject` rejects unknown query parameters with 400, so there is no
 * request shape that can widen a discovery read beyond what is documented
 * (docs/API.md §15, Phase 9 decision BD-5/BD-6).
 */

const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9-]+$/i, 'Invalid identifier.');

/**
 * Search text.
 *
 * Trimmed first, so surrounding whitespace never counts toward the bound.
 * An absent or empty/whitespace-only value means "browse, no search applied"
 * (Phase 9 resolved item) — only a *non-empty* value under the minimum is a
 * validation failure.
 */
const qSchema = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().max(SEARCH_QUERY_MAX_LENGTH, 'Search text is too long.'))
  .refine(
    (value) => value.length === 0 || value.length >= SEARCH_QUERY_MIN_LENGTH,
    `Search text must be at least ${String(SEARCH_QUERY_MIN_LENGTH)} characters.`,
  )
  .optional();

const pageSchema = z.coerce.number().int().min(1).default(1);
const limitSchema = z.coerce.number().int().min(1).max(50).default(20);

export const exploreQuerySchema = z.strictObject({
  q: qSchema,
  category: slugSchema.optional(),
  tag: slugSchema.optional(),
  sort: z.enum(EXPLORE_SORTS).default('latest'),
  page: pageSchema,
  limit: limitSchema,
});

export const trendingQuerySchema = z.strictObject({
  page: pageSchema,
  limit: limitSchema,
});

export const featuredQuerySchema = z.strictObject({
  page: pageSchema,
  limit: limitSchema,
});

export const feedQuerySchema = z.strictObject({
  page: pageSchema,
  limit: limitSchema,
});

export type ExploreQueryInput = z.infer<typeof exploreQuerySchema>;
export type TrendingQueryInput = z.infer<typeof trendingQuerySchema>;
export type FeaturedQueryInput = z.infer<typeof featuredQuerySchema>;
export type FeedQueryInput = z.infer<typeof feedQuerySchema>;
