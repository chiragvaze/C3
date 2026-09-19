import { z } from 'zod';
import { REPORT_REASONS } from './report.model.js';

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
