import { MongoServerError } from 'mongodb';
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
  PUBLIC_STATUS,
  SUBMISSION_TARGET,
  VERSIONABLE_STATUSES,
  WITHDRAWABLE_STATUSES,
  assertTransition,
  humanStatus,
  isSubmittable,
} from './articleState.js';
import {
  toArticleDetail,
  toArticleEditorial,
  toArticleSummary,
  toPublicArticleDetail,
  toPublicArticleSummary,
  toVersionDto,
} from './article.dto.js';
import {
  ARTICLE_STATUSES,
  AUTHOR_DELETABLE_STATUSES,
  AUTHOR_EDITABLE_STATUSES,
  type ArticleDetailDto,
  type ArticleEditorialDto,
  type ArticleStatus,
  type ArticleSummaryDto,
  type ArticleVersionDto,
  type PublicArticleDetailDto,
  type PublicArticleSummaryDto,
} from './article.types.js';
import { existsReviewForVersion } from '../reviews/review.repository.js';
import { findById as findUserById } from '../users/user.repository.js';
import * as userRepository from '../users/user.repository.js';
import { buildViewerState, buildViewerStateMap } from '../interactions/interaction.service.js';
import type { ArticleDocument } from './article.model.js';
import type { ArticleVersionDocument } from './articleVersion.model.js';
import type {
  CreateArticleInput,
  ListMyArticlesInput,
  PublicArticleListInput,
  UpdateArticleInput,
} from './article.validation.js';
import { assertImageSourcesAllowed, markImagesReferenced } from '../media/media.service.js';

const FIRST_VERSION = 1;
const UNTITLED = 'Untitled draft';
const MONGO_DUPLICATE_KEY = 11000;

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
    // A submitted, approved or published article moves through the workflow,
    // not the editor.
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      'This article can no longer be edited directly.',
    );
  }
}

/**
 * Has the author cut a revision the reviewer has not seen?
 *
 * The version a review was written against is immutable (docs/DATABASE.md §4,
 * docs/PRD.md §18). A review is bound to whatever `currentVersionId` held at
 * decision time, so straight after `CHANGES_REQUESTED` the current version is
 * the reviewed one and is frozen. `POST /:id/versions` appends version N+1 and
 * repoints `currentVersionId`, which is what opens the editor again.
 */
async function hasUnreviewedCurrentVersion(article: ArticleDocument): Promise<boolean> {
  if (!article.currentVersionId) return false;
  return !(await existsReviewForVersion(article._id, article.currentVersionId));
}

/**
 * Guard every write to an article's body.
 *
 * Refuses when the current version has already been reviewed, so no code path
 * — manual save, autosave or metadata edit — can alter content a reviewer has
 * judged.
 */
async function assertVersionWritable(article: ArticleDocument): Promise<void> {
  if (await hasUnreviewedCurrentVersion(article)) return;

  throw new ApiError(
    409,
    ERROR_CODES.ARTICLE_INVALID_STATE,
    'A reviewer has already read this version. Start a new version to make changes.',
  );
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
  // Images must be the author's own uploads (or already public) — never an
  // arbitrary URL (docs/SECURITY.md §22.7).
  await assertImageSourcesAllowed(user, content, null);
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
  await markImagesReferenced(content, article._id);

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
  await assertVersionWritable(article);

  const content = input.content === undefined ? undefined : validateContentOrThrow(input.content);
  if (content !== undefined) {
    // Images already in the stored version stay allowed; only additions are
    // checked (docs/SECURITY.md §22.7).
    const current = article.currentVersionId
      ? await articleRepository.findVersionById(article.currentVersionId)
      : null;
    await assertImageSourcesAllowed(
      user,
      content,
      (current?.content as TipTapNode | undefined) ?? null,
    );
  }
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
    // The slug tracks the title only while the article is unpublished — a
    // draft or a revision — so a published URL never moves
    // (docs/PRD.md §23.3).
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
  if (content !== undefined) await markImagesReferenced(content, updated._id);

  return buildDetail(updated);
}

/**
 * Delete a draft (docs/PRD.md §27 — drafts only).
 *
 * Deliberately narrower than editing: an article that has been through review
 * carries editorial history, so deletion stops at `DRAFT` even though
 * `CHANGES_REQUESTED` is editable.
 */
export async function deleteDraft(user: UserDocument, articleId: string): Promise<void> {
  const article = await loadOwnedArticle(articleId, user);

  if (!AUTHOR_DELETABLE_STATUSES.includes(article.status as ArticleStatus)) {
    throw new ApiError(409, ERROR_CODES.ARTICLE_INVALID_STATE, 'Only a draft can be deleted.');
  }

  const deleted = await articleRepository.deleteOwnedArticle(
    article._id,
    user._id,
    AUTHOR_DELETABLE_STATUSES,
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
 * Load a single article by slug (docs/API.md §3).
 *
 * Only a `PUBLISHED` article is public (docs/USER-FLOWS.md §25 invariant 1).
 * Anything else resolves for its author and for administrators only, and
 * everyone else receives 404 rather than 403 so unpublished slugs are not
 * enumerable.
 *
 * The response is the public shape by default. `editorial` is added only for
 * the author or an administrator, which makes privacy the baseline: a field
 * has to be deliberately placed in the privileged half to be exposed at all.
 */
export async function getArticleBySlug(
  slug: string,
  viewer: UserDocument | undefined,
): Promise<{ article: PublicArticleDetailDto; editorial: ArticleEditorialDto | null }> {
  const article = await articleRepository.findArticleBySlug(slug);

  if (!article) {
    throw ApiError.notFound('Article not found.');
  }

  const isOwner = viewer !== undefined && article.authorId.toString() === (viewer.id as string);
  const isAdmin = viewer !== undefined && viewer.role === 'ADMIN';
  const isPublished = article.status === PUBLIC_STATUS;

  if (!isPublished && !isOwner && !isAdmin) {
    throw ApiError.notFound('Article not found.');
  }

  const version = article.currentVersionId
    ? await articleRepository.findVersionById(article.currentVersionId)
    : null;

  return {
    article: await buildPublicDetail(article, version, viewer),
    editorial: isOwner || isAdmin ? toArticleEditorial(article, version) : null,
  };
}

async function buildPublicDetail(
  article: ArticleDocument,
  version: ArticleVersionDocument | null,
  viewer: UserDocument | undefined,
): Promise<PublicArticleDetailDto> {
  const [category, tags, author, viewerState] = await Promise.all([
    article.categoryId ? findCategoryById(article.categoryId) : Promise.resolve(null),
    findTagsByIds(article.tagIds),
    findUserById(article.authorId.toString()),
    buildViewerState(viewer, article._id),
  ]);

  return toPublicArticleDetail(article, version, category, tags, author, viewerState);
}

/**
 * Build public summaries for a page of articles.
 *
 * Every lookup a summary needs — version, category, tags, author, viewer
 * state — is batched into one `$in` query for the whole page rather than
 * issued once per article, so listing a page of 20 articles costs a fixed
 * handful of queries instead of ~80 (docs/PRD.md §43, Phase 9 decision BD-9).
 * The per-article mapping in `toPublicArticleSummary` is unchanged, so the
 * output is identical to the previous per-article implementation.
 */
export async function buildPublicSummaries(
  articles: ArticleDocument[],
  viewer: UserDocument | undefined,
): Promise<PublicArticleSummaryDto[]> {
  const versionIds = articles
    .map((article) => article.currentVersionId)
    .filter((id): id is Types.ObjectId => id !== null && id !== undefined);

  const categoryIds = articles
    .map((article) => article.categoryId)
    .filter((id): id is Types.ObjectId => id !== null && id !== undefined);

  const tagIdStrings = new Set<string>();
  for (const article of articles) {
    for (const tagId of article.tagIds) tagIdStrings.add(tagId.toString());
  }
  const tagIds = [...tagIdStrings].map((id) => new Types.ObjectId(id));

  const authorIdStrings = new Set(articles.map((article) => article.authorId.toString()));
  const authorIds = [...authorIdStrings].map((id) => new Types.ObjectId(id));

  const [viewerMap, versions, categories, tags, authors] = await Promise.all([
    buildViewerStateMap(
      viewer,
      articles.map((article) => article._id),
    ),
    articleRepository.findVersionsByIds(versionIds),
    categoryService.findCategoriesByIds(categoryIds),
    findTagsByIds(tagIds),
    userRepository.findByIds(authorIds),
  ]);

  const versionById = new Map(versions.map((version) => [version.id as string, version]));
  const categoryById = new Map(categories.map((category) => [category.id as string, category]));
  const tagById = new Map(tags.map((tag) => [tag.id as string, tag]));
  const authorById = new Map(authors.map((author) => [author.id as string, author]));

  return articles.map((article) => {
    const version = article.currentVersionId
      ? (versionById.get(article.currentVersionId.toString()) ?? null)
      : null;
    const category = article.categoryId
      ? (categoryById.get(article.categoryId.toString()) ?? null)
      : null;
    const articleTags = article.tagIds
      .map((tagId) => tagById.get(tagId.toString()))
      .filter((tag): tag is NonNullable<typeof tag> => tag !== undefined);
    const author = authorById.get(article.authorId.toString()) ?? null;
    const viewerState = viewerMap?.get(article.id as string) ?? null;

    return toPublicArticleSummary(article, version, category, articleTags, author, viewerState);
  });
}

export interface PublicArticleListResult {
  articles: PublicArticleSummaryDto[];
  total: number;
  page: number;
  limit: number;
}

/**
 * The public article list (docs/API.md §3).
 *
 * Published articles, newest first. Deliberately offers no search, filter or
 * sort parameters — Explore is a later phase, and widening this query is how a
 * listing endpoint accidentally becomes a way to enumerate drafts.
 */
export async function listPublishedArticles(
  query: PublicArticleListInput,
  viewer: UserDocument | undefined,
): Promise<PublicArticleListResult> {
  const { articles, total } = await articleRepository.listPublished({
    page: query.page,
    limit: query.limit,
  });

  return {
    articles: await buildPublicSummaries(articles, viewer),
    total,
    page: query.page,
    limit: query.limit,
  };
}

/** One author's published articles, for their public profile (docs/PRD.md §29). */
export async function listPublishedByAuthor(
  authorId: string,
  query: PublicArticleListInput,
  viewer?: UserDocument | undefined,
): Promise<PublicArticleListResult> {
  const id = articleRepository.toObjectId(authorId);

  if (!id) {
    return { articles: [], total: 0, page: query.page, limit: query.limit };
  }

  const { articles, total } = await articleRepository.listPublishedByAuthor(id, {
    page: query.page,
    limit: query.limit,
  });

  return {
    articles: await buildPublicSummaries(articles, viewer),
    total,
    page: query.page,
    limit: query.limit,
  };
}

/**
 * Version history (docs/API.md §3).
 *
 * Readable by the author, by the reviewer currently assigned to the article,
 * and by administrators. The reviewer needs it to compare versions
 * (docs/PRD.md §18); nobody else has any documented claim on unpublished
 * content, and they get the same 404 as a missing article rather than a 403,
 * so drafts are not enumerable.
 */
export async function listVersions(
  user: UserDocument,
  articleId: string,
): Promise<ArticleVersionDto[]> {
  const article = await articleRepository.findArticleById(articleId);

  if (!article) {
    throw ApiError.notFound('Article not found.');
  }

  const viewerId = user.id as string;
  const isAuthor = article.authorId.toString() === viewerId;
  const isAssignedReviewer = (article.review?.reviewerId?.toString() ?? null) === viewerId;

  if (!isAuthor && !isAssignedReviewer && user.role !== 'ADMIN') {
    throw ApiError.notFound('Article not found.');
  }

  const versions = await articleRepository.findVersionsForArticle(article._id);
  return versions.map(toVersionDto);
}

/**
 * Submit an article for review (docs/USER-FLOWS.md §7 and §9).
 *
 * One endpoint serves both moves, because `docs/API.md` §3 defines no separate
 * resubmit route: `DRAFT → SUBMITTED` for a first submission and
 * `CHANGES_REQUESTED → RESUBMITTED` for a revision. The target is looked up
 * from the article's stored status and never read from the request.
 *
 * The current version is frozen by this move: from here on the version is
 * unwritable, so a reviewer sees exactly what was sent (docs/DATABASE.md §4).
 */
export async function submitArticle(
  user: UserDocument,
  articleId: string,
): Promise<ArticleDetailDto> {
  const article = await loadOwnedArticle(articleId, user);
  const from = article.status as ArticleStatus;

  if (!isSubmittable(from)) {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      `An article that is ${humanStatus(from)} cannot be sent for review.`,
    );
  }

  const toStatus: ArticleStatus = SUBMISSION_TARGET[from];
  assertTransition(from, toStatus);
  await assertReadyForReview(article);

  if (from === 'CHANGES_REQUESTED') {
    // Resubmitting the very version the reviewer judged would bind a second
    // review to the same version and make the history ambiguous, so a fresh
    // version is required (docs/PRD.md §18).
    if (!(await hasUnreviewedCurrentVersion(article))) {
      throw new ApiError(
        409,
        ERROR_CODES.ARTICLE_INVALID_STATE,
        'Start a new version before resubmitting this article.',
      );
    }
  }

  const updated = await articleRepository.transitionStatus({
    articleId: article._id,
    authorId: user._id,
    // Exactly the status this call decided on, so two simultaneous submissions
    // cannot both apply: the loser matches nothing.
    fromStatuses: [from],
    toStatus,
  });

  if (!updated) {
    // Lost a race: the article moved out of a submittable state in between.
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      'This article is no longer in a state that can be submitted.',
    );
  }

  logger.info(
    `Article ${updated.id as string} sent for review by user ${user.id as string}: ${from} → ${toStatus}.`,
  );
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
 * feedback. This does not change the article's status: the article stays
 * `CHANGES_REQUESTED` until the author resubmits.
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

  // Reading the highest number and then inserting is a read-then-write; the
  // unique (articleId, versionNumber) index is the actual guarantee, so a
  // concurrent second revision loses on the index rather than duplicating a
  // version number (docs/DATABASE.md §4). There is no cap on how many versions
  // an author may cut — each one is preserved.
  let version;
  try {
    version = await articleRepository.createVersion({
      articleId: article._id,
      versionNumber: nextNumber,
      title: current.title,
      content: current.content,
      categoryId: current.categoryId ?? null,
      tagIds: [...current.tagIds],
      createdBy: user._id,
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === MONGO_DUPLICATE_KEY) {
      throw new ApiError(
        409,
        ERROR_CODES.ARTICLE_INVALID_STATE,
        'Another version of this article was created at the same moment. Try again.',
      );
    }
    throw error;
  }

  await articleRepository.setCurrentVersion(article._id, version._id);

  logger.info(
    `Version ${String(nextNumber)} created for article ${article.id as string} by user ${user.id as string}.`,
  );

  return toVersionDto(version);
}

export function isValidObjectId(value: string): boolean {
  return Types.ObjectId.isValid(value);
}
