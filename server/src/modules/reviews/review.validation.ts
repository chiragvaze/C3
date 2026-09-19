import { z } from 'zod';
import { INLINE_ERROR_TYPES, REVIEW_DECISIONS } from './review.types.js';

/**
 * Request schemas for the review endpoints (docs/CODING-RULES.md §7).
 *
 * `strictObject` keeps a reviewer from reaching `articleId`, `reviewerId`,
 * `articleVersionId` or any status field — every one of those is derived
 * server-side from the session and the article's current lock.
 */

const MAX_INLINE_COMMENTS = 200;

const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.');

/** Plain text only: inline feedback is never rendered as markup. */
const plainText = (max: number, label: string) =>
  z
    .string()
    // eslint-disable-next-line no-control-regex -- stripping control characters is the intent
    .transform((value) => value.replace(/[\u0000-\u001F\u007F]/g, '').trim())
    .pipe(z.string().min(1, `${label} is required.`).max(max, `${label} is too long.`));

const inlineCommentSchema = z
  .strictObject({
    // ProseMirror offsets. Bounded so a crafted payload cannot carry absurd
    // numbers into storage.
    from: z.number().int().min(0).max(1_000_000),
    to: z.number().int().min(0).max(1_000_000),
    selectedText: plainText(2000, 'Selected text'),
    comment: plainText(2000, 'Comment'),
    errorType: z.enum(INLINE_ERROR_TYPES),
  })
  .refine((value) => value.to >= value.from, {
    message: 'Comment range is invalid.',
    path: ['to'],
  });

export const submitReviewSchema = z
  .strictObject({
    decision: z.enum(REVIEW_DECISIONS),
    overallFeedback: z
      .string()
      // eslint-disable-next-line no-control-regex -- stripping control characters is the intent
      .transform((value) => value.replace(/[\u0000-\u001F\u007F]/g, '').trim())
      .pipe(z.string().max(10_000, 'Feedback is too long.')),
    inlineComments: z
      .array(inlineCommentSchema)
      .max(MAX_INLINE_COMMENTS, `Add at most ${MAX_INLINE_COMMENTS} inline comments.`)
      .default([]),
  })
  .refine(
    (value) =>
      // A rejection must carry a reason (docs/PRD.md §20 — "must provide a
      // reason"). Requesting changes is equally useless without one.
      (value.decision !== 'REJECT' && value.decision !== 'REQUEST_CHANGES') ||
      value.overallFeedback.length > 0,
    { message: 'Explain your decision in the overall feedback.', path: ['overallFeedback'] },
  );

export const reassignReviewSchema = z.strictObject({
  reviewerId: objectIdSchema,
});

export type SubmitReviewInput = z.infer<typeof submitReviewSchema>;
export type ReassignReviewInput = z.infer<typeof reassignReviewSchema>;
