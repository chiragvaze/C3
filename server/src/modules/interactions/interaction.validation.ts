import { z } from 'zod';

/**
 * Query schemas for the private interaction lists.
 *
 * Pagination only, matching the convention the rest of the API already uses
 * (docs/API.md §14).
 */
export const savedListSchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type SavedListInput = z.infer<typeof savedListSchema>;
