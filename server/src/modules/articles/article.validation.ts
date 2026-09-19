import { z } from 'zod';

/**
 * Request schemas for article endpoints (docs/CODING-RULES.md §7).
 *
 * `strictObject` is the mass-assignment defence: `status`, `authorId`, `slug`,
 * `currentVersionId`, `publication`, `engagement` and the rest are absent, so
 * a client cannot reach them through the editor (docs/SECURITY.md §1).
 *
 * The body is accepted as `unknown` here and validated structurally by
 * `validateArticleContent`, which is the allow-list that actually guards it.
 */

const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.');

const titleSchema = z
  .string()
  // eslint-disable-next-line no-control-regex -- stripping control characters is the intent
  .transform((value) => value.replace(/[\u0000-\u001F\u007F]/g, '').trim())
  .pipe(z.string().max(200, 'Title must be at most 200 characters.'));

const MAX_TAGS = 10;

export const createArticleSchema = z.strictObject({
  title: titleSchema.optional(),
  content: z.unknown().optional(),
  categoryId: objectIdSchema.nullable().optional(),
  tagIds: z.array(objectIdSchema).max(MAX_TAGS, `Use at most ${MAX_TAGS} tags.`).optional(),
});

export const updateArticleSchema = z
  .strictObject({
    title: titleSchema.optional(),
    content: z.unknown().optional(),
    categoryId: objectIdSchema.nullable().optional(),
    tagIds: z.array(objectIdSchema).max(MAX_TAGS, `Use at most ${MAX_TAGS} tags.`).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update.');

export const listMyArticlesSchema = z.strictObject({
  status: z.string().max(30).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

/**
 * The public listing accepts pagination and nothing else.
 *
 * No `status` parameter exists on purpose — the filter is a literal in the
 * repository, so there is no request shape that can widen the listing beyond
 * published articles (docs/API.md §3).
 */
export const publicArticleListSchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const createTagSchema = z.strictObject({
  name: z
    .string()
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(
      z
        .string()
        .min(2, 'Tags must be at least 2 characters.')
        .max(40, 'Tags must be at most 40 characters.')
        .regex(
          /^[a-z0-9][a-z0-9 .+#_-]*$/i,
          'Tags may use letters, numbers, spaces and . + # _ - only.',
        ),
    ),
});

export type CreateArticleInput = z.infer<typeof createArticleSchema>;
export type UpdateArticleInput = z.infer<typeof updateArticleSchema>;
export type ListMyArticlesInput = z.infer<typeof listMyArticlesSchema>;
export type PublicArticleListInput = z.infer<typeof publicArticleListSchema>;
export type CreateTagInput = z.infer<typeof createTagSchema>;
