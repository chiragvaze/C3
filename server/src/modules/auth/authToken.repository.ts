import type { Types } from 'mongoose';
import { AuthTokenModel, type AuthTokenDocument, type AuthTokenType } from './authToken.model.js';
import { hashToken } from '../../utils/tokens.js';

/**
 * Persistence for one-time authentication tokens.
 */

export async function createAuthToken(params: {
  userId: Types.ObjectId;
  type: AuthTokenType;
  tokenHash: string;
  expiresAt: Date;
}): Promise<void> {
  await AuthTokenModel.create(params);
}

/**
 * Look up an unused, unexpired token by its raw value.
 *
 * The lookup is by digest, so the raw token never reaches the database layer
 * in a storable form.
 */
export function findUsableToken(
  rawToken: string,
  type: AuthTokenType,
): Promise<AuthTokenDocument | null> {
  return AuthTokenModel.findOne({
    tokenHash: hashToken(rawToken),
    type,
    usedAt: null,
    expiresAt: { $gt: new Date() },
  }).exec();
}

/**
 * Atomically mark a token as used.
 *
 * The `usedAt: null` condition is part of the filter, so two concurrent
 * requests carrying the same token cannot both succeed — exactly one update
 * matches.
 */
export async function consumeToken(tokenId: Types.ObjectId): Promise<boolean> {
  const result = await AuthTokenModel.updateOne(
    { _id: tokenId, usedAt: null },
    { $set: { usedAt: new Date() } },
  ).exec();

  return result.modifiedCount === 1;
}

/**
 * Invalidate any outstanding tokens of a type for a user.
 *
 * Used when issuing a new token and after a successful password reset, so an
 * older link cannot be replayed.
 */
export async function invalidateTokensForUser(
  userId: Types.ObjectId,
  type: AuthTokenType,
): Promise<void> {
  await AuthTokenModel.updateMany(
    { userId, type, usedAt: null },
    { $set: { usedAt: new Date() } },
  ).exec();
}
