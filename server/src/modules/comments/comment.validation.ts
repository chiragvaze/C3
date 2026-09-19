import { z } from 'zod';
import { COMMENT_MAX_LENGTH } from './comment.model.js';

/**
 * Request schemas for comment endpoints (docs/CODING-RULES.md §7).
 *
 * `strictObject` is the mass-assignment defence: `authorId`, `likeCount`,
 * `deleted` and `edited` are absent, so no client can reach them
 * (docs/SECURITY.md §1).
 */

const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.');

const TAB = 9;
const NEWLINE = 10;
const CARRIAGE_RETURN = 13;
const FIRST_PRINTABLE = 32;
const DELETE_CHAR = 127;

/**
 * Remove control characters from comment text.
 *
 * Tabs, newlines and carriage returns survive so a comment can have
 * paragraphs; everything else below the printable range is dropped, so
 * invisible characters cannot be used to pad an otherwise empty comment past
 * the minimum length.
 */
function stripControlCharacters(value: string): string {
  let result = '';

  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    const isAllowedWhitespace = code === TAB || code === NEWLINE || code === CARRIAGE_RETURN;

    if (isAllowedWhitespace || (code >= FIRST_PRINTABLE && code !== DELETE_CHAR)) {
      result += character;
    }
  }

  return result;
}

/** Comment text: plain, trimmed, bounded. */
const contentSchema = z
  .string()
  .transform((value) => stripControlCharacters(value).trim())
  .pipe(
    z
      .string()
      .min(1, 'Write something before posting.')
      .max(
        COMMENT_MAX_LENGTH,
        `Comments must be at most ${String(COMMENT_MAX_LENGTH)} characters.`,
      ),
  );

export const createCommentSchema = z.strictObject({
  content: contentSchema,
  /** Omitted for a top-level comment. */
  parentCommentId: objectIdSchema.nullable().optional(),
});

export const updateCommentSchema = z.strictObject({
  content: contentSchema,
});

export const listCommentsSchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;
export type ListCommentsInput = z.infer<typeof listCommentsSchema>;
