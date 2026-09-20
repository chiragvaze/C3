import { z } from 'zod';

/**
 * Request schemas for analytics endpoints (docs/CODING-RULES.md §7).
 *
 * `strictObject` rejects unknown query parameters with 400, so no request
 * shape can widen an analytics read. Neither endpoint takes a body, and
 * neither takes an owner — that always comes from the session
 * (docs/SECURITY.md §7).
 */
export const analyticsListSchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type AnalyticsListInput = z.infer<typeof analyticsListSchema>;
