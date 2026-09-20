import { z } from 'zod';
import { usernameSchema } from './username.validation.js';

/**
 * Request schemas for profile endpoints.
 *
 * `strictObject` is the mass-assignment defence: only the keys listed here
 * survive validation, so a caller cannot reach `role`, `email`,
 * `accountStatus`, `emailVerified`, `teacherApprovalStatus` or `passwordHash`
 * through the profile endpoint (docs/SECURITY.md §1, §6).
 *
 * `collegeId` is intentionally absent — the documentation lists it as a
 * registration field and never as a user-editable one, so it is preserved
 * rather than overwritten.
 */

const MAX_SOCIAL_LINKS = 8;
const SOCIAL_LABEL_PATTERN = /^[a-z0-9][a-z0-9 _-]{0,29}$/i;

/** C0 and DEL control characters, excluding tab/newline/carriage return. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const LINE_BREAKS = /[\r\n\t]+/g;

/** Collapses a value to a single trimmed line with no control characters. */
function singleLine(value: string): string {
  return value.replace(CONTROL_CHARS, '').replace(LINE_BREAKS, ' ').replace(/ {2,}/g, ' ').trim();
}

/** Strips control characters but keeps newlines, for free-text fields. */
function multiLine(value: string): string {
  return value.replace(CONTROL_CHARS, '').replace(/\r\n?/g, '\n').trim();
}

/**
 * Only absolute http(s) URLs are accepted.
 *
 * This rejects `javascript:`, `data:` and other scheme-based injection
 * vectors before the value can ever be rendered as a link
 * (docs/SECURITY.md §9).
 */
const socialUrlSchema = z
  .string()
  .trim()
  .min(1, 'Enter a link or remove the entry.')
  .max(200, 'Links must be at most 200 characters.')
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Links must be a full http(s) address.');

const socialLinksSchema = z
  .record(
    z.string().trim().regex(SOCIAL_LABEL_PATTERN, 'Use a short plain-text label for each link.'),
    socialUrlSchema,
  )
  .refine(
    (links) => Object.keys(links).length <= MAX_SOCIAL_LINKS,
    `Add at most ${MAX_SOCIAL_LINKS} links.`,
  );

export const updateProfileSchema = z
  .strictObject({
    fullName: z
      .string()
      .transform(singleLine)
      .pipe(
        z.string().min(2, 'Enter your full name.').max(120, 'Name must be at most 120 characters.'),
      )
      .optional(),

    department: z
      .string()
      .transform(singleLine)
      .pipe(
        z
          .string()
          .min(2, 'Enter your department.')
          .max(120, 'Department must be at most 120 characters.'),
      )
      .optional(),

    // Students only. The service rejects it for teachers, matching
    // registration (docs/PRD.md §7.2). No range is documented, so none is
    // enforced. `null` clears the value.
    year: z
      .preprocess(
        (value) => (typeof value === 'string' && value.trim() !== '' ? Number(value) : value),
        z.number({ error: 'Year must be a number.' }).nullable(),
      )
      .optional(),

    bio: z
      .string()
      .transform(multiLine)
      .pipe(z.string().max(500, 'Bio must be at most 500 characters.'))
      .nullable()
      .optional(),

    socialLinks: socialLinksSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update.');

export const updateUsernameSchema = z.strictObject({
  username: usernameSchema,
});

/**
 * `GET /api/users/search` (docs/API.md §8, docs/PRD.md §11, Phase 9).
 *
 * Same `q` bounds as Explore (2–100 characters, trimmed first) — a resolved
 * Phase 9 item, kept in sync with `discovery/discovery.validation.ts`.
 */
export const searchUsersSchema = z.strictObject({
  q: z
    .string()
    .transform((value) => value.trim())
    .pipe(
      z
        .string()
        .min(2, 'Search text must be at least 2 characters.')
        .max(100, 'Search text is too long.'),
    ),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateUsernameInput = z.infer<typeof updateUsernameSchema>;
export type SearchUsersInput = z.infer<typeof searchUsersSchema>;
