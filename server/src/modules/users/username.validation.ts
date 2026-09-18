import { z } from 'zod';

/**
 * Username rules, shared by registration and the rename endpoint.
 *
 * These live in one place so the two entry points cannot drift apart
 * (docs/CODING-RULES.md §1 — do not duplicate business rules).
 */

const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;

/**
 * Usernames that must not be claimed because they collide with platform
 * routes or imply authority (docs/PRD.md §7.3).
 */
const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'ccc',
  'moderator',
  'reviewer',
  'root',
  'staff',
  'support',
  'system',
  'official',
  'me',
  'null',
  'undefined',
  'api',
  'login',
  'logout',
  'register',
  'settings',
  'dashboard',
  'u',
]);

export function isReservedUsername(value: string): boolean {
  return RESERVED_USERNAMES.has(value.trim().toLowerCase());
}

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(USERNAME_MIN_LENGTH, `Username must be at least ${USERNAME_MIN_LENGTH} characters.`)
  .max(USERNAME_MAX_LENGTH, `Username must be at most ${USERNAME_MAX_LENGTH} characters.`)
  .refine(
    (value) => USERNAME_PATTERN.test(value),
    'Username may use lowercase letters, numbers, dots, hyphens and underscores, and must start and end with a letter or number.',
  )
  .refine((value) => !isReservedUsername(value), 'That username is reserved.');

/**
 * Loose shape check for a username used as a lookup key.
 *
 * Public profile lookups must not 400 on an oddly-shaped username — they
 * should simply not find anything — but the value still has to be bounded
 * before it reaches a query.
 */
export const usernameLookupSchema = z.string().trim().toLowerCase().min(1).max(USERNAME_MAX_LENGTH);
