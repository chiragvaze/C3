import { Types } from 'mongoose';
import { UserModel, type UserDocument } from './user.model.js';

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
