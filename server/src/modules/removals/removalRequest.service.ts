import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { logger } from '../../utils/logger.js';
import type { UserDocument } from '../users/user.model.js';
import { findById as findUserById, findByIds as findUsersByIds } from '../users/user.repository.js';
import * as articleRepository from '../articles/article.repository.js';
import { loadInteractableArticle } from '../interactions/interaction.service.js';
import { recordAudit } from '../audit/audit.service.js';
import * as removalRequestRepository from './removalRequest.repository.js';
import { toRemovalRequestDto, type RemovalRequestDto } from './removalRequest.dto.js';
import type {
  CreateRemovalRequestInput,
  ListRemovalRequestsInput,
  ResolveRemovalRequestInput,
} from './removalRequest.validation.js';
import type { RemovalRequestDocument } from './removalRequest.model.js';
import { invalidateDiscoveryCache } from '../discovery/discovery.cache.js';

/**
 * Removal requests (docs/PRD.md §27, docs/DATABASE.md §12, Phase 11).
 *
 * An author cannot delete a published article directly. They request its
 * removal here; an Admin decides whether to approve (unpublish) or reject
 * (the article stays published).
 */

/**
 * File a removal request for the caller's own published article.
 *
 * Idempotent like reporting (Phase 8 decision A10): resubmitting while a
 * request is already `PENDING` returns that same request rather than erroring
 * or creating a second row — the unique partial index makes a second row
 * impossible under concurrency, so this only needs to handle the read-back.
 */
export async function createRemovalRequest(
  user: UserDocument,
  articleId: string,
  input: CreateRemovalRequestInput,
): Promise<{ request: RemovalRequestDto; created: boolean }> {
  const article = await loadInteractableArticle(articleId);

  if (article.authorId.toString() !== (user.id as string)) {
    throw ApiError.forbidden('Only the article author can request its removal.');
  }

  const { request, created } = await removalRequestRepository.createOrGetPending({
    articleId: article._id,
    requesterId: user._id,
    reason: input.reason,
  });

  if (created) {
    await articleRepository.setRemovalRequested(article._id, request._id);
    logger.info(`Removal requested for article ${articleId} by ${user.id as string}.`);
  }

  return { request: toRemovalRequestDto(request, article, user), created };
}

export interface RemovalRequestListResult {
  requests: RemovalRequestDto[];
  total: number;
  page: number;
  limit: number;
}

/** The admin removal-requests queue (docs/API.md §12, docs/UI-UX.md §9). */
export async function listRemovalRequestsForAdmin(
  query: ListRemovalRequestsInput,
): Promise<RemovalRequestListResult> {
  const { requests, total } = await removalRequestRepository.listRemovalRequests(query);

  const articleIds = requests.map((request) => request.articleId);
  const requesterIds = requests.map((request) => request.requesterId);

  // Batched — Phase 15: this previously ran one `findById` per request row.
  const [articles, requesters] = await Promise.all([
    articleRepository.findArticlesByIds(articleIds),
    findUsersByIds(requesterIds),
  ]);

  const articleMap = new Map(articles.map((article) => [article.id as string, article]));
  const requesterMap = new Map(requesters.map((user) => [user.id as string, user]));

  return {
    requests: requests.map((request) =>
      toRemovalRequestDto(
        request,
        articleMap.get(request.articleId.toString()) ?? null,
        requesterMap.get(request.requesterId.toString()) ?? null,
      ),
    ),
    total,
    page: query.page,
    limit: query.limit,
  };
}

async function buildResolvedDto(request: RemovalRequestDocument): Promise<RemovalRequestDto> {
  const [article, requester] = await Promise.all([
    articleRepository.findArticleById(request.articleId.toString()),
    findUserById(request.requesterId.toString()),
  ]);

  return toRemovalRequestDto(request, article, requester);
}

/**
 * Resolve a removal request (docs/PRD.md §27, Phase 11 binding rule).
 *
 * Approval unpublishes the article through the existing repository
 * transition (`ARTICLE_UNPUBLISHED`-worthy, but recorded here as
 * `REMOVAL_REQUEST_APPROVED` so the audit trail names the actual decision).
 * If the article was already moved off `PUBLISHED` by some other action in
 * the meantime, the unpublish call is a no-op — the request still resolves,
 * because the author's underlying concern (their article should not be
 * public) is already satisfied.
 */
export async function resolveRemovalRequest(
  admin: UserDocument,
  requestId: string,
  input: ResolveRemovalRequestInput,
): Promise<RemovalRequestDto> {
  const existing = await removalRequestRepository.findById(requestId);

  if (!existing) {
    throw new ApiError(404, ERROR_CODES.REMOVAL_REQUEST_NOT_FOUND, 'Removal request not found.');
  }

  if (existing.status !== 'PENDING') {
    throw new ApiError(
      409,
      ERROR_CODES.REMOVAL_REQUEST_ALREADY_RESOLVED,
      'This removal request has already been resolved.',
    );
  }

  const now = new Date();
  const adminComment = input.adminComment ?? null;

  const resolved = await removalRequestRepository.resolve({
    requestId: existing._id,
    status: input.status,
    adminId: admin._id,
    adminComment,
    now,
  });

  if (!resolved) {
    throw new ApiError(
      409,
      ERROR_CODES.REMOVAL_REQUEST_ALREADY_RESOLVED,
      'This removal request has already been resolved.',
    );
  }

  if (input.status === 'APPROVED') {
    await articleRepository.unpublishArticle({ articleId: existing.articleId, now });
    await invalidateDiscoveryCache('removal request approved');
  }

  await articleRepository.clearRemovalRequested(existing.articleId);

  await recordAudit({
    actorId: admin._id,
    action: input.status === 'APPROVED' ? 'REMOVAL_REQUEST_APPROVED' : 'REMOVAL_REQUEST_REJECTED',
    targetType: 'REMOVAL_REQUEST',
    targetId: existing._id,
    metadata: { articleId: existing.articleId.toString(), adminComment },
  });

  logger.info(
    `Removal request ${requestId} resolved (${input.status}) by admin ${admin.id as string}.`,
  );

  return buildResolvedDto(resolved);
}
