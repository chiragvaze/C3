import { z } from 'zod';
import {
  REMOVAL_REQUEST_REASON_MAX_LENGTH,
  REMOVAL_REQUEST_STATUSES,
} from './removalRequest.model.js';

/**
 * Request schemas for removal requests (docs/CODING-RULES.md §7, Phase 11).
 *
 * `strictObject` throughout: `status`, `adminId` and `resolvedAt` are never
 * client-supplied (docs/SECURITY.md §1).
 */

export const createRemovalRequestSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .min(1, 'Explain why this article should be removed.')
    .max(
      REMOVAL_REQUEST_REASON_MAX_LENGTH,
      `Reason must be at most ${String(REMOVAL_REQUEST_REASON_MAX_LENGTH)} characters.`,
    ),
});

export type CreateRemovalRequestInput = z.infer<typeof createRemovalRequestSchema>;

/** Only the two resolution outcomes — `PENDING` is not a target state. */
const RESOLVABLE_STATUSES = ['APPROVED', 'REJECTED'] as const;

export const resolveRemovalRequestSchema = z.strictObject({
  status: z.enum(RESOLVABLE_STATUSES, { message: 'Choose APPROVED or REJECTED.' }),
  adminComment: z.string().trim().max(500).optional(),
});

export type ResolveRemovalRequestInput = z.infer<typeof resolveRemovalRequestSchema>;

export const listRemovalRequestsQuerySchema = z.strictObject({
  status: z.enum(REMOVAL_REQUEST_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListRemovalRequestsInput = z.infer<typeof listRemovalRequestsQuerySchema>;
