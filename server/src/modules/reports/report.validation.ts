import { z } from 'zod';
import { REPORT_REASONS, REPORT_STATUSES, REPORT_TARGET_TYPES } from './report.model.js';

/**
 * Report request schema (docs/DATABASE.md §11, docs/PRD.md §26).
 *
 * A reason and nothing else. The documented `reports` shape has no free-text
 * field, so none is accepted — there is no user prose to validate, store or
 * sanitise, and `strictObject` rejects any attempt to introduce one.
 */
export const createReportSchema = z.strictObject({
  reason: z.enum(REPORT_REASONS, { message: 'Choose one of the listed reasons.' }),
});

export type CreateReportInput = z.infer<typeof createReportSchema>;

/**
 * Admin resolution actions (docs/PRD.md §25, §26, Phase 11).
 *
 * `DELETE_CONTENT` and `WARN` only make sense for a `COMMENT` report — PRD.md
 * §25 ties both to comment moderation, and an article is instead handled
 * through the existing unpublish/removal-request workflow. The service
 * enforces that restriction; validation only checks the action is one of the
 * three documented outcomes.
 */
export const RESOLVE_REPORT_ACTIONS = ['DISMISS', 'DELETE_CONTENT', 'WARN'] as const;

export const resolveReportSchema = z.strictObject({
  action: z.enum(RESOLVE_REPORT_ACTIONS, { message: 'Choose one of the listed actions.' }),
});

export type ResolveReportInput = z.infer<typeof resolveReportSchema>;

/** The admin reports queue (docs/API.md §11). */
export const listReportsQuerySchema = z.strictObject({
  status: z.enum(REPORT_STATUSES).optional(),
  targetType: z.enum(REPORT_TARGET_TYPES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListReportsInput = z.infer<typeof listReportsQuerySchema>;
