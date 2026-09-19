import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { logger } from '../../utils/logger.js';
import type { UserDocument } from '../users/user.model.js';
import * as articleRepository from './article.repository.js';
import * as categoryService from '../categories/category.service.js';
import * as tagService from '../tags/tag.service.js';
import { findTagsByIds } from '../tags/tag.service.js';
import { findCategoryById } from '../categories/category.service.js';
import { buildSlug } from './slug.js';
import {
  ContentValidationError,
  emptyDocument,
  extractPlainText,
  validateArticleContent,
  type TipTapNode,
} from './tiptapContent.js';
import {
  SUBMITTABLE_STATUSES,
  VERSIONABLE_STATUSES,
  WITHDRAWABLE_STATUSES,
  assertTransition,
} from './articleState.js';
import { toArticleDetail, toArticleSummary, toVersionDto } from './article.dto.js';
import {
  ARTICLE_STATUSES,
  AUTHOR_EDITABLE_STATUSES,
  type ArticleDetailDto,
  type ArticleStatus,
  type ArticleSummaryDto,
  type ArticleVersionDto,
} from './article.types.js';
import type { ArticleDocument } from './article.model.js';
import type {
  CreateArticleInput,
  ListMyArticlesInput,
  UpdateArticleInput,
} from './article.validation.js';

const FIRST_VERSION = 1;
const UNTITLED = 'Untitled draft';

/** Translate a content-shape failure into a field-level validation error. */
function validateContentOrThrow(raw: unknown): TipTapNode {
  try {
    return validateArticleContent(raw);
  } catch (error) {
    if (error instanceof ContentValidationError) {
      throw ApiError.validation('Please correct the highlighted fields.', {
        content: error.message,
      });
    }
    throw error;
  }
}

/**
 * Load an article the caller is allowed to edit.
 *
 * Ownership is resolved from the session user, never from the request, and a
 * non-owner gets the same 404 as a missing article so drafts are not
 * enumerable (docs/SECURITY.md §7).
 */
async function loadOwnedArticle(articleId: string, user: UserDocument): Promise<ArticleDocument> {
  const article = await articleRepository.findArticleById(articleId);

  if (!article || article.authorId.toString() !== (user.id as string)) {
    throw ApiError.notFound('Article not found.');
  }

  return article;
}

function assertEditable(article: ArticleDocument): void {
  if (!AUTHOR_EDITABLE_STATUSES.includes(article.status as ArticleStatus)) {
    // Editing a submitted or published article runs through the workflow
    // introduced in later phases, not the editor.
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      'This article can no longer be edited directly.',
    );
  }
}

async function buildDetail(article: ArticleDocument): Promise<ArticleDetailDto> {
  const version = article.currentVersionId
    ? await articleRepository.findVersionById(article.currentVersionId)
    : null;
  const category = article.categoryId ? await findCategoryById(article.categoryId) : null;
  const tags = await findTagsByIds(article.tagIds);

  return toArticleDetail(article, version, category, tags);
}

/**
 * Create a draft (docs/USER-FLOWS.md §6).
 *
 * The article and its first version are created together, so a draft always
 * has somewhere to hold its body.
 */
export async function createDraft(
  user: UserDocument,
  input: CreateArticleInput,
): Promise<ArticleDetailDto> {
  const content =
    input.content === undefined ? emptyDocument() : validateContentOrThrow(input.content);
  const title = input.title?.trim() ?? '';
  const categoryId = await categoryService.resolveCategoryId(input.categoryId ?? null);
  const tagIds = await tagService.resolveTagIds(input.tagIds ?? []);

  const article = await articleRepository.createArticle({
    authorId: user._id,
    title: title.length > 0 ? title : UNTITLED,
    slug: buildSlug(title.length > 0 ? title : UNTITLED),
    categoryId,
    tagIds,
  });

  const version = await articleRepository.createVersion({
    articleId: article._id,
    versionNumber: FIRST_VERSION,
    title: article.title,
    content,
    categoryId,
    tagIds,
    createdBy: user._id,
  });

  await articleRepository.setCurrentVersion(article._id, version._id);
  article.currentVersionId = version._id;

  logger.info(`Draft ${article.id as string} created by user ${user.id as string}.`);

  return buildDetail(article);
}

/**
 * Update a draft — the same path serves manual save and autosave
 * (docs/PRD.md §16).
 *
 * While the article is a DRAFT its current version is edited in place. A new
 * frozen version is cut at submission, which is Phase 4.
 */
export async function updateDraft(
  user: UserDocument,
  articleId: string,
  input: UpdateArticleInput,
): Promise<ArticleDetailDto> {
  const article = await loadOwnedArticle(articleId, user);
  assertEditable(article);

  const content = input.content === undefined ? undefined : validateContentOrThrow(input.content);
  const categoryId =
    input.categoryId === undefined
      ? undefined
      : await categoryService.resolveCategoryId(input.categoryId);
  const tagIds =
    input.tagIds === undefined ? undefined : await tagService.resolveTagIds(input.tagIds);

  const metadata: articleRepository.ArticleMetadataUpdate = {};

  if (input.title !== undefined) {
    const title = input.title.trim();
    metadata.title = title.length > 0 ? title : UNTITLED;
    // The slug tracks the title only while the article is a draft, so a
    // published URL never moves (docs/PRD.md §23.3).
    metadata.slug = buildSlug(metadata.title);
  }
  if (categoryId !== undefined) metadata.categoryId = categoryId;
  if (tagIds !== undefined) metadata.tagIds = tagIds;

  const updated = await articleRepository.updateArticleMetadata(article._id, user._id, metadata);

  if (!updated) {
    throw ApiError.notFound('Article not found.');
  }

  if (updated.currentVersionId) {
    await articleRepository.updateVersion(updated.currentVersionId, {
      ...(metadata.title !== undefined ? { title: metadata.title } : {}),
      ...(content !== undefined ? { content } : {}),
      ...(categoryId !== undefined ? { categoryId } : {}),
      ...(tagIds !== undefined ? { tagIds } : {}),
    });
  }

  return buildDetail(updated);
}

/** Delete a draft (docs/PRD.md §27 — drafts only). */
export async function deleteDraft(user: UserDocument, articleId: string): Promise<void> {
  const article = await loadOwnedArticle(articleId, user);
  assertEditable(article);

  const deleted = await articleRepository.deleteOwnedArticle(
    article._id,
    user._id,
    AUTHOR_EDITABLE_STATUSES,
  );

  if (!deleted) {
    throw ApiError.notFound('Article not found.');
  }

  logger.info(`Draft ${articleId} deleted by user ${user.id as string}.`);
}

/** The author's own articles, for the dashboard. */
export async function listOwnArticles(
  user: UserDocument,
  query: ListMyArticlesInput,
): Promise<{ articles: ArticleSummaryDto[]; total: number; page: number; limit: number }> {
  let status: ArticleStatus | undefined;

  if (query.status !== undefined) {
    const candidate = query.status.toUpperCase();
    if (!(ARTICLE_STATUSES as readonly string[]).includes(candidate)) {
      throw ApiError.validation('Please correct the highlighted fields.', {
        status: 'Unknown article status.',
      });
    }
    status = candidate as ArticleStatus;
  }

  const { articles, total } = await articleRepository.listArticlesByAuthor({
    authorId: user._id,
    ...(status ? { status } : {}),
    page: query.page,
    limit: query.limit,
  });

  const summaries = await Promise.all(
    articles.map(async (article) => {
      const category = article.categoryId ? await findCategoryById(article.categoryId) : null;
      const tags = await findTagsByIds(article.tagIds);
      return toArticleSummary(article, category, tags);
    }),
  );

  return { articles: summaries, total, page: query.page, limit: query.limit };
}

/**
 * Load a single article by slug, for editing or preview.
 *
 * `docs/API.md` §3 states that only published articles are public. Until the
 * publishing phase exists, that means this endpoint serves an article to its
 * author only; anyone else receives 404 rather than a 403, so the existence of
 * a draft is not disclosed.
 */
export async function getArticleBySlug(
  slug: string,
  viewer: UserDocument | undefined,
): Promise<ArticleDetailDto> {
  const article = await articleRepository.findArticleBySlug(slug);

  if (!article) {
    throw ApiError.notFound('Article not found.');
  }

  const isOwner = viewer !== undefined && article.authorId.toString() === (viewer.id as string);
  const isPublished = article.status === 'PUBLISHED';

  if (!isPublished && !isOwner) {
    throw ApiError.notFound('Article not found.');
  }

  return buildDetail(article);
}

/** Version history for an article the caller owns. */
export async function listVersions(
  user: UserDocument,
  articleId: string,
): Promise<ArticleVersionDto[]> {
  const article = await loadOwnedArticle(articleId, user);
  const versions = await articleRepository.findVersionsForArticle(article._id);
  return versions.map(toVersionDto);
}

/**
 * Submit a draft for review (docs/USER-FLOWS.md §7).
 *
 * `DRAFT → SUBMITTED`. The current version is frozen by this move: from here
 * on `assertEditable` refuses edits, so a reviewer sees exactly what was sent
 * (docs/DATABASE.md §4).
 */
export async function submitArticle(
  user: UserDocument,
  articleId: string,
): Promise<ArticleDetailDto> {
  const article = await loadOwnedArticle(articleId, user);

  assertTransition(article.status as ArticleStatus, 'SUBMITTED');
  await assertReadyForReview(article);

  const updated = await articleRepository.transitionStatus({
    articleId: article._id,
    authorId: user._id,
    fromStatuses: SUBMITTABLE_STATUSES,
    toStatus: 'SUBMITTED',
  });

  if (!updated) {
    // Lost a race: the article moved out of a submittable state in between.
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      'This article is no longer in a state that can be submitted.',
    );
  }

  logger.info(`Article ${updated.id as string} submitted by user ${user.id as string}.`);
  return buildDetail(updated);
}

/**
 * An article must actually contain something before it reaches a reviewer.
 *
 * The documentation does not state submission preconditions, so this checks
 * only the minimum that makes a review possible: a real title and a body with
 * text in it.
 */
async function assertReadyForReview(article: ArticleDocument): Promise<void> {
  const fields: Record<string, string> = {};

  if (article.title.trim().length === 0 || article.title === UNTITLED) {
    fields['title'] = 'Give your article a title before submitting it.';
  }

  const version = article.currentVersionId
    ? await articleRepository.findVersionById(article.currentVersionId)
    : null;

  const bodyText = version ? extractPlainText(version.content as TipTapNode).trim() : '';
  if (bodyText.length === 0) {
    fields['content'] = 'Write some content before submitting it.';
  }

  if (Object.keys(fields).length > 0) {
    throw ApiError.validation('This article is not ready to submit.', fields);
  }
}

/**
 * Withdraw a submission (docs/PRD.md §27).
 *
 * The documentation permits withdrawal from "Submitted/Under Review" but does
 * not name the resulting state; returning the article to `DRAFT` is the only
 * outcome that hands control back to the author.
 */
export async function withdrawArticle(
  user: UserDocument,
  articleId: string,
): Promise<ArticleDetailDto> {
  const article = await loadOwnedArticle(articleId, user);

  assertTransition(article.status as ArticleStatus, 'DRAFT');

  const updated = await articleRepository.transitionStatus({
    articleId: article._id,
    authorId: user._id,
    fromStatuses: WITHDRAWABLE_STATUSES,
    toStatus: 'DRAFT',
    clearReviewLock: true,
  });

  if (!updated) {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      'This article is no longer in a state that can be withdrawn.',
    );
  }

  logger.info(`Article ${updated.id as string} withdrawn by user ${user.id as string}.`);
  return buildDetail(updated);
}

/**
 * Cut the next version of an article (docs/PRD.md §18).
 *
 * Previous versions are never touched: this appends version N+1, copying the
 * current content as its starting point, and repoints `currentVersionId`.
 *
 * Permitted only where the documentation places a new version — after reviewer
 * feedback. The edit-and-resubmit loop that follows belongs to the revisions
 * phase, so this does not change the article's status.
 */
export async function createNextVersion(
  user: UserDocument,
  articleId: string,
): Promise<ArticleVersionDto> {
  const article = await loadOwnedArticle(articleId, user);

  if (!VERSIONABLE_STATUSES.includes(article.status as ArticleStatus)) {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      'A new version can only be started once changes have been requested.',
    );
  }

  const current = article.currentVersionId
    ? await articleRepository.findVersionById(article.currentVersionId)
    : null;

  if (!current) {
    throw ApiError.notFound('Article not found.');
  }

  const nextNumber = (await articleRepository.latestVersionNumber(article._id)) + 1;

  const version = await articleRepository.createVersion({
    articleId: article._id,
    versionNumber: nextNumber,
    title: current.title,
    content: current.content,
    categoryId: current.categoryId ?? null,
    tagIds: [...current.tagIds],
    createdBy: user._id,
  });

  await articleRepository.setCurrentVersion(article._id, version._id);

  logger.info(
    `Version ${String(nextNumber)} created for article ${article.id as string} by user ${user.id as string}.`,
  );

  return toVersionDto(version);
}

export function isValidObjectId(value: string): boolean {
  return Types.ObjectId.isValid(value);
}
