import { Types } from 'mongoose';
import { UserModel, type UserDocument } from './user.model.js';
import type { AccountStatus, TeacherApprovalStatus, UserRole } from './user.types.js';

/**
 * Persistence for the `users` collection.
 *
 * Every filter is constructed explicitly from primitives. User-supplied
 * objects are never spread into a query, which is what prevents operator
 * injection such as `{ email: { $ne: null } }` (docs/SECURITY.md §16).
 */

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function findById(userId: string): Promise<UserDocument | null> {
  if (!Types.ObjectId.isValid(userId)) return Promise.resolve(null);
  return UserModel.findById(userId).exec();
}

/**
 * Load a batch of users by id, for building a page of public summaries.
 *
 * Used instead of one `findById` per article author (docs/PRD.md §43,
 * Phase 9 decision BD-9).
 */
export function findByIds(userIds: Types.ObjectId[]): Promise<UserDocument[]> {
  if (userIds.length === 0) return Promise.resolve([]);
  return UserModel.find({ _id: { $in: userIds } }).exec();
}

export function findByEmail(email: string): Promise<UserDocument | null> {
  return UserModel.findOne({ email: normalizeEmail(email) }).exec();
}

/** Includes the normally-excluded password hash. Use only for login. */
export function findByEmailWithPassword(email: string): Promise<UserDocument | null> {
  return UserModel.findOne({ email: normalizeEmail(email) })
    .select('+passwordHash')
    .exec();
}

export function findByUsername(username: string): Promise<UserDocument | null> {
  return UserModel.findOne({ 'profile.username': normalizeUsername(username) }).exec();
}

export interface UserSearchOptions {
  page: number;
  limit: number;
}

/**
 * Search users by name or username (docs/API.md §8, docs/PRD.md §11, Phase 9
 * decision BD-8).
 *
 * `pattern` must already be an escaped, case-insensitive `RegExp` built by the
 * caller (`discovery/searchQuery.ts`) — never a raw string passed straight
 * into a query (docs/SECURITY.md §16). Email is never part of the filter, so
 * it can never be a match target (docs/SECURITY.md §19).
 *
 * Archived accounts are included by design (Phase 9 decision BD-8); the
 * caller marks them `isFormerMember` rather than excluding them.
 */
export async function searchUsers(
  pattern: RegExp,
  options: UserSearchOptions,
): Promise<{ users: UserDocument[]; total: number }> {
  const filter = {
    $or: [{ 'profile.fullName': pattern }, { 'profile.username': pattern }],
  };

  const [users, total] = await Promise.all([
    UserModel.find(filter)
      .sort({ 'profile.fullName': 1, _id: 1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    UserModel.countDocuments(filter).exec(),
  ]);

  return { users, total };
}

export async function emailExists(email: string): Promise<boolean> {
  const existing = await UserModel.exists({ email: normalizeEmail(email) });
  return existing !== null;
}

export async function usernameExists(username: string): Promise<boolean> {
  const existing = await UserModel.exists({ 'profile.username': normalizeUsername(username) });
  return existing !== null;
}

export function createUser(data: {
  email: string;
  passwordHash: string;
  role: 'STUDENT' | 'TEACHER';
  teacherApprovalStatus: 'NOT_APPLICABLE' | 'PENDING';
  fullName: string;
  username: string;
  collegeId: string;
  department: string;
  year: number | null;
}): Promise<UserDocument> {
  return UserModel.create({
    email: normalizeEmail(data.email),
    passwordHash: data.passwordHash,
    role: data.role,
    accountStatus: 'ACTIVE',
    teacherApprovalStatus: data.teacherApprovalStatus,
    emailVerified: false,
    profile: {
      fullName: data.fullName,
      username: normalizeUsername(data.username),
      collegeId: data.collegeId,
      department: data.department,
      year: data.year,
    },
  });
}

export async function markEmailVerified(userId: Types.ObjectId): Promise<void> {
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } }).exec();
}

export async function updatePasswordHash(
  userId: Types.ObjectId,
  passwordHash: string,
): Promise<void> {
  await UserModel.updateOne({ _id: userId }, { $set: { passwordHash } }).exec();
}

export async function recordLogin(userId: Types.ObjectId): Promise<void> {
  await UserModel.updateOne({ _id: userId }, { $set: { lastLoginAt: new Date() } }).exec();
}

/**
 * Find a user by a username they hold now, or held previously.
 *
 * A current username always wins over a historical one, so a name that has
 * been released and re-registered resolves to its present owner.
 */
export async function findByCurrentOrPastUsername(username: string): Promise<UserDocument | null> {
  const normalized = normalizeUsername(username);

  const current = await UserModel.findOne({ 'profile.username': normalized }).exec();
  if (current) return current;

  return UserModel.findOne({ 'profile.usernameHistory': normalized }).exec();
}

/** Fields a user is permitted to change on their own profile. */
export interface ProfileUpdate {
  fullName?: string;
  department?: string;
  year?: number | null;
  bio?: string | null;
  socialLinks?: Record<string, string>;
}

/**
 * Apply a partial profile update.
 *
 * Only the keys present in `update` are written, so untouched fields are
 * preserved rather than overwritten with undefined. The `$set` document is
 * built explicitly from known keys — a caller-supplied object is never spread
 * into the query (docs/SECURITY.md §16).
 */
export async function updateProfile(
  userId: Types.ObjectId,
  update: ProfileUpdate,
): Promise<UserDocument | null> {
  const fields: Record<string, unknown> = {};

  if (update.fullName !== undefined) fields['profile.fullName'] = update.fullName;
  if (update.department !== undefined) fields['profile.department'] = update.department;
  if (update.year !== undefined) fields['profile.year'] = update.year;
  if (update.bio !== undefined) fields['profile.bio'] = update.bio;
  if (update.socialLinks !== undefined) fields['profile.socialLinks'] = update.socialLinks;

  if (Object.keys(fields).length === 0) return findById(userId.toString());

  return UserModel.findOneAndUpdate(
    { _id: userId },
    { $set: fields },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Atomically move a user to a new username, preserving the old one.
 *
 * The filter pins the document's *current* username, making this a
 * compare-and-swap: if a concurrent request already renamed the account, this
 * update matches nothing instead of clobbering it. Cross-user collisions are
 * caught by the unique index on `profile.username`, which the caller maps to a
 * conflict — there is no check-then-save race (docs/SECURITY.md §7).
 */
export function swapUsername(
  userId: Types.ObjectId,
  currentUsername: string,
  nextUsername: string,
): Promise<UserDocument | null> {
  return UserModel.findOneAndUpdate(
    { _id: userId, 'profile.username': normalizeUsername(currentUsername) },
    {
      $set: { 'profile.username': normalizeUsername(nextUsername) },
      // The previous name is kept so its old profile URL keeps resolving.
      $addToSet: { 'profile.usernameHistory': normalizeUsername(currentUsername) },
    },
    { new: true, runValidators: true },
  ).exec();
}

// --- Admin user management (docs/API.md §13) --------------------------------

export interface AdminUserListOptions {
  /** Escaped, case-insensitive pattern built by the caller — never a raw string. */
  pattern?: RegExp;
  role?: UserRole;
  accountStatus?: AccountStatus;
  teacherApprovalStatus?: TeacherApprovalStatus;
  page: number;
  limit: number;
}

/**
 * The admin user list, newest accounts first.
 *
 * Unlike the public search, email is a match target here: this is an
 * ADMIN-only surface, and an address is how an administrator recognises a
 * college account. Every filter value is a validated enum or a pre-escaped
 * pattern.
 */
export async function listUsersForAdmin(
  options: AdminUserListOptions,
): Promise<{ users: UserDocument[]; total: number }> {
  const filter: Record<string, unknown> = {};
  if (options.role) filter['role'] = options.role;
  if (options.accountStatus) filter['accountStatus'] = options.accountStatus;
  if (options.teacherApprovalStatus) {
    filter['teacherApprovalStatus'] = options.teacherApprovalStatus;
  }
  if (options.pattern) {
    filter['$or'] = [
      { email: options.pattern },
      { 'profile.fullName': options.pattern },
      { 'profile.username': options.pattern },
    ];
  }

  const [users, total] = await Promise.all([
    UserModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    UserModel.countDocuments(filter).exec(),
  ]);

  return { users, total };
}

/*
 * Admin state transitions.
 *
 * Each is one conditional `findOneAndUpdate` whose filter carries every
 * precondition — the same pattern as reviewer claiming — so two concurrent
 * requests cannot both apply a change: the loser matches nothing and gets
 * `null`. No filter can match an ADMIN account: teacher approval matches only
 * TEACHER, reviewer grant only STUDENT or approved TEACHER, revoke only
 * REVIEWER, and the status changes exclude ADMIN explicitly.
 */

/**
 * Decide a teacher registration, compare-and-set style.
 *
 * `from` is the status the caller just read, and the update applies only if it
 * is still that status. Allowed moves are PENDING → APPROVED/REJECTED and
 * REJECTED → APPROVED (reconsideration); the service never passes anything
 * else. Matching the exact prior status — rather than "PENDING or REJECTED" —
 * is what stops an approval issued against a PENDING registration from
 * silently overriding a rejection that landed first.
 */
export function decideTeacherApproval(
  userId: Types.ObjectId,
  from: 'PENDING' | 'REJECTED',
  decision: 'APPROVED' | 'REJECTED',
): Promise<UserDocument | null> {
  return UserModel.findOneAndUpdate(
    {
      _id: userId,
      role: 'TEACHER' satisfies UserRole,
      teacherApprovalStatus: from satisfies TeacherApprovalStatus,
      emailVerified: true,
      accountStatus: 'ACTIVE' satisfies AccountStatus,
    },
    { $set: { teacherApprovalStatus: decision } },
    { new: true, runValidators: true },
  ).exec();
}

export function grantReviewerRole(userId: Types.ObjectId): Promise<UserDocument | null> {
  return UserModel.findOneAndUpdate(
    {
      _id: userId,
      accountStatus: 'ACTIVE' satisfies AccountStatus,
      emailVerified: true,
      $or: [
        { role: 'STUDENT' satisfies UserRole },
        {
          role: 'TEACHER' satisfies UserRole,
          teacherApprovalStatus: 'APPROVED' satisfies TeacherApprovalStatus,
        },
      ],
    },
    { $set: { role: 'REVIEWER' satisfies UserRole } },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Return a REVIEWER to the identity they registered with.
 *
 * `teacherApprovalStatus` is the record of that identity: registration sets
 * `NOT_APPLICABLE` for a student and `PENDING` (later `APPROVED`) for a
 * teacher, and nothing changes it for a REVIEWER. It is part of the filter so
 * the role written is always the one derived from the document being updated.
 */
export function revokeReviewerRole(
  userId: Types.ObjectId,
  teacherApprovalStatus: TeacherApprovalStatus,
): Promise<UserDocument | null> {
  const baseRole: UserRole = teacherApprovalStatus === 'NOT_APPLICABLE' ? 'STUDENT' : 'TEACHER';
  return UserModel.findOneAndUpdate(
    { _id: userId, role: 'REVIEWER' satisfies UserRole, teacherApprovalStatus },
    // Publishing permission is a reviewer capability: it ends with the role,
    // in the same write, so no window exists where it outlives it.
    { $set: { role: baseRole, ...CLEARED_PUBLISHING } },
    { new: true, runValidators: true },
  ).exec();
}

const CLEARED_PUBLISHING = {
  'publishing.canPublish': false,
  'publishing.grantedBy': null,
  'publishing.grantedAt': null,
} as const;

/**
 * Grant publishing permission (docs/SECURITY.md §6.3).
 *
 * Every precondition is in the filter: an active, verified REVIEWER that does
 * not already hold it. A document without the `publishing` subdocument
 * (created before it existed) matches `$ne: true` and is granted normally.
 */
export function grantPublishingPermission(
  userId: Types.ObjectId,
  grantedBy: Types.ObjectId,
  now: Date,
): Promise<UserDocument | null> {
  return UserModel.findOneAndUpdate(
    {
      _id: userId,
      role: 'REVIEWER' satisfies UserRole,
      accountStatus: 'ACTIVE' satisfies AccountStatus,
      emailVerified: true,
      'publishing.canPublish': { $ne: true },
    },
    {
      $set: {
        'publishing.canPublish': true,
        'publishing.grantedBy': grantedBy,
        'publishing.grantedAt': now,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

/** Revoke publishing permission. Matches only an account that holds it. */
export function revokePublishingPermission(userId: Types.ObjectId): Promise<UserDocument | null> {
  return UserModel.findOneAndUpdate(
    { _id: userId, role: { $ne: 'ADMIN' satisfies UserRole }, 'publishing.canPublish': true },
    { $set: CLEARED_PUBLISHING },
    { new: true, runValidators: true },
  ).exec();
}

export function archiveUser(userId: Types.ObjectId, now: Date): Promise<UserDocument | null> {
  return UserModel.findOneAndUpdate(
    {
      _id: userId,
      accountStatus: 'ACTIVE' satisfies AccountStatus,
      role: { $ne: 'ADMIN' satisfies UserRole },
    },
    { $set: { accountStatus: 'ARCHIVED' satisfies AccountStatus, archivedAt: now } },
    { new: true, runValidators: true },
  ).exec();
}

export function restoreUser(userId: Types.ObjectId): Promise<UserDocument | null> {
  return UserModel.findOneAndUpdate(
    {
      _id: userId,
      accountStatus: 'ARCHIVED' satisfies AccountStatus,
      role: { $ne: 'ADMIN' satisfies UserRole },
    },
    { $set: { accountStatus: 'ACTIVE' satisfies AccountStatus, archivedAt: null } },
    { new: true, runValidators: true },
  ).exec();
}
