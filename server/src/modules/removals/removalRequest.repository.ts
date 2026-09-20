import { Types } from 'mongoose';
import {
  RemovalRequestModel,
  type RemovalRequestDocument,
  type RemovalRequestStatus,
} from './removalRequest.model.js';

/** Persistence for removal requests (docs/DATABASE.md §12, Phase 11). */

export function toObjectId(value: string): Types.ObjectId | null {
  return Types.ObjectId.isValid(value) ? new Types.ObjectId(value) : null;
}

export function findById(requestId: string): Promise<RemovalRequestDocument | null> {
  const id = toObjectId(requestId);
  if (!id) return Promise.resolve(null);
  return RemovalRequestModel.findById(id).exec();
}

export function findPendingByArticle(
  articleId: Types.ObjectId,
): Promise<RemovalRequestDocument | null> {
  return RemovalRequestModel.findOne({ articleId, status: 'PENDING' as const }).exec();
}

const DUPLICATE_KEY_ERROR_CODE = 11000;

/**
 * Create a removal request, or return the existing pending one.
 *
 * The unique partial index (`removalRequest.model.ts`) is what actually stops
 * two concurrent submissions from both creating a row: whichever loses the
 * race catches the duplicate-key error and reads back the survivor, so the
 * caller always gets a real, persisted request either way.
 */
export async function createOrGetPending(params: {
  articleId: Types.ObjectId;
  requesterId: Types.ObjectId;
  reason: string;
}): Promise<{ request: RemovalRequestDocument; created: boolean }> {
  try {
    const request = await RemovalRequestModel.create({
      articleId: params.articleId,
      requesterId: params.requesterId,
      reason: params.reason,
    });
    return { request, created: true };
  } catch (error) {
    const isDuplicate =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: number }).code === DUPLICATE_KEY_ERROR_CODE;

    if (!isDuplicate) throw error;

    const existing = await findPendingByArticle(params.articleId);
    if (!existing) throw error; // Should not happen: the index just fired.

    return { request: existing, created: false };
  }
}

export interface ListRemovalRequestsOptions {
  status?: RemovalRequestStatus;
  page: number;
  limit: number;
}

/** Newest first, matching the reports queue's convention. */
export async function listRemovalRequests(
  options: ListRemovalRequestsOptions,
): Promise<{ requests: RemovalRequestDocument[]; total: number }> {
  const filter: Record<string, unknown> = {};
  if (options.status) filter['status'] = options.status;

  const [requests, total] = await Promise.all([
    RemovalRequestModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    RemovalRequestModel.countDocuments(filter).exec(),
  ]);

  return { requests, total };
}

/**
 * Resolve a request, atomically.
 *
 * `status: 'PENDING'` in the filter is what stops two admins from resolving
 * the same request differently: the second update matches nothing.
 */
export function resolve(params: {
  requestId: Types.ObjectId;
  status: RemovalRequestStatus;
  adminId: Types.ObjectId;
  adminComment: string | null;
  now: Date;
}): Promise<RemovalRequestDocument | null> {
  return RemovalRequestModel.findOneAndUpdate(
    { _id: params.requestId, status: 'PENDING' as const },
    {
      $set: {
        status: params.status,
        adminId: params.adminId,
        adminComment: params.adminComment,
        resolvedAt: params.now,
      },
    },
    { new: true },
  ).exec();
}
