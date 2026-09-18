import { MongoServerError } from 'mongodb';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { logger } from '../../utils/logger.js';
import {
  hashPassword,
  simulatePasswordVerification,
  verifyPassword,
} from '../../utils/password.js';
import { generateToken } from '../../utils/tokens.js';
import { signSessionToken, type SessionKind } from '../../utils/jwt.js';
import * as userRepository from '../users/user.repository.js';
import { toSelfUser } from '../users/user.dto.js';
import type { UserDocument } from '../users/user.model.js';
import * as tokenRepository from './authToken.repository.js';
import {
  sendPasswordResetEmail,
  sendQuietly,
  sendVerificationEmail,
} from '../email/email.service.js';
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from './auth.validation.js';
import type { LoginResult, RegistrationResult, VerificationResult } from './auth.types.js';

const MONGO_DUPLICATE_KEY = 11000;

function minutesFromNow(minutes: number): Date {
  return new Date(Date.now() + minutes * 60 * 1000);
}

/**
 * Register a Student or Teacher (docs/USER-FLOWS.md §2, §3).
 *
 * The role comes from a validated literal union, so a client can only ever
 * create a STUDENT or TEACHER. Teachers additionally enter PENDING approval,
 * which is applied here on the server — never taken from the request.
 */
export async function registerUser(input: RegisterInput): Promise<RegistrationResult> {
  const isTeacher = input.role === 'TEACHER';

  // Friendly, field-level errors for the common case. The unique indexes below
  // remain the actual guarantee against a concurrent duplicate.
  if (await userRepository.emailExists(input.email)) {
    throw ApiError.conflict('An account with this email already exists.', {
      email: 'An account with this email already exists.',
    });
  }
  if (await userRepository.usernameExists(input.username)) {
    throw ApiError.conflict('That username is already taken.', {
      username: 'That username is already taken.',
    });
  }

  const passwordHash = await hashPassword(input.password);

  let user: UserDocument;
  try {
    user = await userRepository.createUser({
      email: input.email,
      passwordHash,
      role: input.role,
      teacherApprovalStatus: isTeacher ? 'PENDING' : 'NOT_APPLICABLE',
      fullName: input.fullName,
      username: input.username,
      collegeId: input.collegeId,
      department: input.department,
      year: input.role === 'STUDENT' ? input.year : null,
    });
  } catch (error) {
    // Lost a race against a concurrent registration.
    if (error instanceof MongoServerError && error.code === MONGO_DUPLICATE_KEY) {
      const onUsername = JSON.stringify(error.keyPattern ?? {}).includes('username');
      throw ApiError.conflict(
        onUsername
          ? 'That username is already taken.'
          : 'An account with this email already exists.',
        onUsername
          ? { username: 'That username is already taken.' }
          : { email: 'An account with this email already exists.' },
      );
    }
    throw error;
  }

  await issueVerificationEmail(user);

  return {
    user: toSelfUser(user),
    requiresAdminApproval: isTeacher,
  };
}

async function issueVerificationEmail(user: UserDocument): Promise<void> {
  // Any earlier link stops working as soon as a new one is issued.
  await tokenRepository.invalidateTokensForUser(user._id, 'EMAIL_VERIFICATION');

  const { rawToken, tokenHash } = generateToken();

  await tokenRepository.createAuthToken({
    userId: user._id,
    type: 'EMAIL_VERIFICATION',
    tokenHash,
    expiresAt: minutesFromNow(env.EMAIL_VERIFICATION_TTL_HOURS * 60),
  });

  await sendQuietly(sendVerificationEmail(user.email, rawToken), 'verification');
}

/**
 * Confirm a college email address (docs/USER-FLOWS.md §2, §3).
 *
 * Students become able to log in immediately. Teachers move on to the Admin
 * approval queue.
 */
export async function verifyEmail(input: VerifyEmailInput): Promise<VerificationResult> {
  const tokenDocument = await tokenRepository.findUsableToken(input.token, 'EMAIL_VERIFICATION');

  if (!tokenDocument) {
    throw new ApiError(
      400,
      ERROR_CODES.TOKEN_INVALID_OR_EXPIRED,
      'This verification link is invalid or has expired.',
    );
  }

  // Atomic: a replayed link finds the token already consumed.
  const consumed = await tokenRepository.consumeToken(tokenDocument._id);
  if (!consumed) {
    throw new ApiError(
      400,
      ERROR_CODES.TOKEN_INVALID_OR_EXPIRED,
      'This verification link is invalid or has expired.',
    );
  }

  const user = await userRepository.findById(tokenDocument.userId.toString());
  if (!user) {
    throw new ApiError(
      400,
      ERROR_CODES.TOKEN_INVALID_OR_EXPIRED,
      'This verification link is invalid or has expired.',
    );
  }

  if (!user.emailVerified) {
    await userRepository.markEmailVerified(user._id);
  }

  const requiresAdminApproval =
    user.role === 'TEACHER' && user.teacherApprovalStatus !== 'APPROVED';

  logger.info(`Email verified for user ${user.id as string}.`);

  return {
    canLogIn: !requiresAdminApproval,
    requiresAdminApproval,
  };
}

/**
 * Authenticate a user (docs/USER-FLOWS.md §4).
 *
 * Checks run in the documented order: credentials, then email verification,
 * then account status, then teacher approval.
 */
export async function loginUser(input: LoginInput): Promise<LoginResult> {
  const user = await userRepository.findByEmailWithPassword(input.email);

  if (!user) {
    // Spend comparable time so a missing account is not detectably faster.
    await simulatePasswordVerification(input.password);
    throw invalidCredentials();
  }

  const passwordMatches = await verifyPassword(user.passwordHash, input.password);
  if (!passwordMatches) {
    throw invalidCredentials();
  }

  if (!user.emailVerified) {
    throw new ApiError(
      403,
      ERROR_CODES.AUTH_EMAIL_NOT_VERIFIED,
      'Verify your college email address before signing in.',
    );
  }

  if (user.accountStatus !== 'ACTIVE') {
    throw new ApiError(403, ERROR_CODES.AUTH_ACCOUNT_ARCHIVED, 'This account is no longer active.');
  }

  if (user.role === 'TEACHER') {
    if (user.teacherApprovalStatus === 'PENDING') {
      throw new ApiError(
        403,
        ERROR_CODES.AUTH_TEACHER_PENDING_APPROVAL,
        'Your teacher account is awaiting administrator approval.',
      );
    }
    if (user.teacherApprovalStatus === 'REJECTED') {
      throw new ApiError(
        403,
        ERROR_CODES.AUTH_TEACHER_REJECTED,
        'Your teacher registration was not approved.',
      );
    }
  }

  await userRepository.recordLogin(user._id);

  const sessionKind: SessionKind = input.rememberMe ? 'remember' : 'session';
  const token = signSessionToken(user.id as string, sessionKind);

  logger.info(`User ${user.id as string} signed in.`);

  return { user: toSelfUser(user), token, sessionKind };
}

function invalidCredentials(): ApiError {
  // Identical for unknown email and wrong password — no account enumeration.
  return new ApiError(401, ERROR_CODES.AUTH_INVALID_CREDENTIALS, 'Incorrect email or password.');
}

/**
 * Begin password recovery (docs/USER-FLOWS.md §5).
 *
 * Always resolves successfully. The caller returns the same response whether
 * or not the address exists, as required by docs/SECURITY.md §4.
 */
export async function requestPasswordReset(input: ForgotPasswordInput): Promise<void> {
  const user = await userRepository.findByEmail(input.email);

  if (!user) {
    logger.debug('Password reset requested for an address with no account.');
    return;
  }

  // Archived accounts cannot sign in, so there is nothing to reset.
  if (user.accountStatus !== 'ACTIVE') return;

  await tokenRepository.invalidateTokensForUser(user._id, 'PASSWORD_RESET');

  const { rawToken, tokenHash } = generateToken();

  await tokenRepository.createAuthToken({
    userId: user._id,
    type: 'PASSWORD_RESET',
    tokenHash,
    expiresAt: minutesFromNow(env.PASSWORD_RESET_TTL_MINUTES),
  });

  await sendQuietly(sendPasswordResetEmail(user.email, rawToken), 'password reset');
}

/** Complete password recovery using a single-use token. */
export async function resetPassword(input: ResetPasswordInput): Promise<void> {
  const tokenDocument = await tokenRepository.findUsableToken(input.token, 'PASSWORD_RESET');

  if (!tokenDocument) {
    throw new ApiError(
      400,
      ERROR_CODES.TOKEN_INVALID_OR_EXPIRED,
      'This reset link is invalid or has expired.',
    );
  }

  const consumed = await tokenRepository.consumeToken(tokenDocument._id);
  if (!consumed) {
    throw new ApiError(
      400,
      ERROR_CODES.TOKEN_INVALID_OR_EXPIRED,
      'This reset link is invalid or has expired.',
    );
  }

  const user = await userRepository.findById(tokenDocument.userId.toString());
  if (!user) {
    throw new ApiError(
      400,
      ERROR_CODES.TOKEN_INVALID_OR_EXPIRED,
      'This reset link is invalid or has expired.',
    );
  }

  const passwordHash = await hashPassword(input.password);
  await userRepository.updatePasswordHash(user._id, passwordHash);

  // Any other outstanding reset link is now void.
  await tokenRepository.invalidateTokensForUser(user._id, 'PASSWORD_RESET');

  logger.info(`Password reset completed for user ${user.id as string}.`);
}
