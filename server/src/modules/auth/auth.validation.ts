import { z } from 'zod';
import { env } from '../../config/env.js';

/**
 * Request schemas for the auth endpoints (docs/CODING-RULES.md §7).
 *
 * Every field the client can send is declared here; anything else is stripped
 * before it reaches a service, so a caller cannot smuggle in `role`,
 * `emailVerified` or `accountStatus`.
 */

const PASSWORD_MIN = 12;
// Bounded so an attacker cannot force expensive Argon2 hashing of huge inputs.
const PASSWORD_MAX = 128;

const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

/**
 * Usernames that must not be claimed by users because they collide with
 * platform routes or imply authority (docs/PRD.md §7.3).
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

/** Server-side college domain check (docs/SECURITY.md §5). */
export function isCollegeEmail(email: string): boolean {
  const atIndex = email.lastIndexOf('@');
  if (atIndex === -1) return false;
  const domain = email.slice(atIndex + 1).toLowerCase();
  return env.COLLEGE_EMAIL_DOMAINS.includes(domain);
}

const collegeEmailSchema = z
  .email('Enter a valid email address.')
  .max(254)
  .transform((value) => value.trim().toLowerCase())
  .refine(isCollegeEmail, {
    message: `Registration is limited to official college email addresses (${env.COLLEGE_EMAIL_DOMAINS.join(', ')}).`,
  });

/** Login accepts any syntactically valid email so the error stays generic. */
const loginEmailSchema = z
  .email('Enter a valid email address.')
  .max(254)
  .transform((value) => value.trim().toLowerCase());

const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Password must be at most ${PASSWORD_MAX} characters.`)
  .refine((value) => /[a-z]/.test(value), 'Password must include a lowercase letter.')
  .refine((value) => /[A-Z]/.test(value), 'Password must include an uppercase letter.')
  .refine((value) => /[0-9]/.test(value), 'Password must include a number.');

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters.')
  .max(30, 'Username must be at most 30 characters.')
  .refine(
    (value) => USERNAME_PATTERN.test(value),
    'Username may use lowercase letters, numbers, dots, hyphens and underscores, and must start and end with a letter or number.',
  )
  .refine((value) => !RESERVED_USERNAMES.has(value), 'That username is reserved.');

const fullNameSchema = z.string().trim().min(2, 'Enter your full name.').max(120);
const collegeIdSchema = z.string().trim().min(1, 'Enter your college ID.').max(60);
const departmentSchema = z.string().trim().min(2, 'Enter your department.').max(120);

const baseRegistrationFields = {
  email: collegeEmailSchema,
  password: passwordSchema,
  fullName: fullNameSchema,
  username: usernameSchema,
  collegeId: collegeIdSchema,
  department: departmentSchema,
};

/**
 * Registration is a discriminated union on `role`.
 *
 * Only STUDENT and TEACHER are accepted — a client sending REVIEWER or ADMIN
 * fails validation outright (docs/SECURITY.md §6). `year` is a student field
 * and is rejected for teachers (docs/PRD.md §7.2).
 */
export const registerSchema = z.discriminatedUnion('role', [
  z.strictObject({
    ...baseRegistrationFields,
    role: z.literal('STUDENT'),
    // The documentation names `year` as a required student field but says
    // nothing about its permitted values. Presence and numeric type are
    // therefore the only checks: no range, sign or integer rule is invented.
    //
    // Numeric strings are converted so form submissions work, but the
    // conversion is deliberately narrower than `z.coerce.number()`, which
    // would turn `null` and `''` into 0 and silently accept a missing value.
    year: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() !== '' ? Number(value) : value),
      z.number({ error: 'Year must be a number.' }),
    ),
  }),
  z.strictObject({
    ...baseRegistrationFields,
    role: z.literal('TEACHER'),
  }),
]);

export const verifyEmailSchema = z.strictObject({
  token: z.string().min(1, 'Verification token is required.').max(512),
});

export const loginSchema = z.strictObject({
  email: loginEmailSchema,
  password: z.string().min(1, 'Enter your password.').max(PASSWORD_MAX),
  rememberMe: z.boolean().default(false),
});

export const forgotPasswordSchema = z.strictObject({
  email: loginEmailSchema,
});

export const resetPasswordSchema = z.strictObject({
  token: z.string().min(1, 'Reset token is required.').max(512),
  password: passwordSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
