import { MongoServerError } from 'mongodb';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { logger } from '../../utils/logger.js';
import * as userRepository from './user.repository.js';
import { toPublicUser, toSelfUser, toUserSearchResult } from './user.dto.js';
import type { UserDocument } from './user.model.js';
import type { ProfileLookupDto, SelfUserDto, UserSearchResult } from './user.types.js';
import { listPublishedByAuthor } from '../articles/article.service.js';
import { listRepostedArticles } from '../interactions/saved.service.js';
import { containsPattern } from '../../utils/searchQuery.js';
import type {
  SearchUsersInput,
  UpdateProfileInput,
  UpdateUsernameInput,
} from './user.validation.js';

const MONGO_DUPLICATE_KEY = 11000;

/** First page of an author's published work; the profile is not a feed. */
const PROFILE_ARTICLES_PAGE = 1;
const PROFILE_ARTICLES_LIMIT = 20;

/**
 * Resolve a public profile by username (docs/PRD.md §29, §30).
 *
 * Old usernames stay resolvable, and the response reports the canonical name
 * so the caller can move to the current URL. The canonical value is a
 * username, never a caller-supplied URL, so this cannot be used as an open
 * redirect.
 */
export async function getPublicProfile(
  requestedUsername: string,
  viewer?: UserDocument | undefined,
): Promise<ProfileLookupDto> {
  const user = await userRepository.findByCurrentOrPastUsername(requestedUsername);

  if (!user) {
    throw ApiError.notFound('No profile found for that username.');
  }

  const canonicalUsername = user.profile.username;
  const normalizedRequest = requestedUsername.trim().toLowerCase();

  // Published work only (docs/PRD.md §29). An archived author keeps theirs,
  // because published content stays part of the college archive.
  //
  // Reposts appear alongside it (docs/PRD.md §23.2). A repost references the
  // original article, so these summaries carry the original author's
  // attribution rather than this profile's owner.
  const [published, reposted] = await Promise.all([
    listPublishedByAuthor(
      user.id as string,
      { page: PROFILE_ARTICLES_PAGE, limit: PROFILE_ARTICLES_LIMIT },
      viewer,
    ),
    listRepostedArticles(user.id as string, viewer, {
      page: PROFILE_ARTICLES_PAGE,
      limit: PROFILE_ARTICLES_LIMIT,
    }),
  ]);

  return {
    user: toPublicUser(user),
    requestedUsername: normalizedRequest,
    canonicalUsername,
    isRedirect: normalizedRequest !== canonicalUsername,
    articles: published.articles,
    articleTotal: published.total,
    reposts: reposted.articles,
    repostTotal: reposted.total,
  };
}

/**
 * Update the signed-in user's own profile.
 *
 * Identity comes from the authenticated session, never from the request body
 * or a path parameter, so one user cannot reach another's profile
 * (docs/SECURITY.md §7).
 */
export async function updateOwnProfile(
  user: UserDocument,
  input: UpdateProfileInput,
): Promise<SelfUserDto> {
  // `year` is a student field; teachers have none (docs/PRD.md §7.2).
  if (input.year !== undefined && input.year !== null && user.role !== 'STUDENT') {
    throw ApiError.validation('Please correct the highlighted fields.', {
      year: 'Year applies to student accounts only.',
    });
  }

  const updated = await userRepository.updateProfile(user._id, input);

  if (!updated) {
    throw ApiError.notFound('Profile not found.');
  }

  logger.info(`Profile updated for user ${updated.id as string}.`);
  return toSelfUser(updated);
}

/**
 * Change the signed-in user's username, preserving the previous one.
 *
 * Uniqueness is guaranteed by the unique index, not by the pre-check: the
 * friendly early return below is a convenience, and the duplicate-key handler
 * is what actually closes the race (docs/DATABASE.md §16).
 */
export async function changeOwnUsername(
  user: UserDocument,
  input: UpdateUsernameInput,
): Promise<SelfUserDto> {
  const currentUsername = user.profile.username;
  const nextUsername = input.username;

  if (currentUsername === nextUsername) {
    // Nothing to do; do not write a history entry for a no-op.
    return toSelfUser(user);
  }

  if (await userRepository.usernameExists(nextUsername)) {
    throw usernameTaken();
  }

  let updated: UserDocument | null;
  try {
    updated = await userRepository.swapUsername(user._id, currentUsername, nextUsername);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === MONGO_DUPLICATE_KEY) {
      // Lost the race to another account claiming the same name.
      throw usernameTaken();
    }
    throw error;
  }

  if (!updated) {
    // The compare-and-swap filter did not match: this account was renamed by a
    // concurrent request, so this change is stale rather than applied blindly.
    throw new ApiError(
      409,
      ERROR_CODES.CONFLICT,
      'Your username changed in another session. Reload and try again.',
    );
  }

  logger.info(`Username changed for user ${updated.id as string}.`);
  return toSelfUser(updated);
}

/** Search public users by name or username (docs/API.md §8, Phase 9). */
export async function searchUsers(query: SearchUsersInput): Promise<UserSearchResult> {
  const { users, total } = await userRepository.searchUsers(containsPattern(query.q), {
    page: query.page,
    limit: query.limit,
  });

  return {
    users: users.map(toUserSearchResult),
    total,
    page: query.page,
    limit: query.limit,
  };
}

function usernameTaken(): ApiError {
  return ApiError.conflict('That username is already taken.', {
    username: 'That username is already taken.',
  });
}
