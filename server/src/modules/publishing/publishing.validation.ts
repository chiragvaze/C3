import { z } from 'zod';

/**
 * Request schemas for the publishing endpoints (docs/CODING-RULES.md §7).
 *
 * `strictObject` is the mass-assignment defence: `status`, `publishedAt`,
 * `isFeatured` and the rest are absent, so no client can reach them
 * (docs/SECURITY.md §1). Publish, unpublish and cancel take no body at all —
 * the target state is derived by the server from the article's stored status.
 */

export const scheduleArticleSchema = z.strictObject({
  scheduledAt: z
    .string()
    .min(1, 'Choose a publication date and time.')
    .refine((value) => !Number.isNaN(Date.parse(value)), 'Enter a valid date and time.'),
});

export const setFeaturedSchema = z.strictObject({
  featured: z.boolean(),
});

/** Pagination shared by the publishing list endpoints (docs/API.md §14). */
export const publishingListSchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

/** The administrator's queue additionally accepts a status filter. */
export const adminArticleListSchema = z.strictObject({
  status: z.string().max(30).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ScheduleArticleInput = z.infer<typeof scheduleArticleSchema>;
export type SetFeaturedInput = z.infer<typeof setFeaturedSchema>;
export type PublishingListInput = z.infer<typeof publishingListSchema>;
export type AdminArticleListInput = z.infer<typeof adminArticleListSchema>;
