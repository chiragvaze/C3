import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import { createApp } from '../../app.js';
import { UserModel } from '../users/user.model.js';
import { AuthTokenModel } from './authToken.model.js';
import { setEmailTransport } from '../email/email.service.js';
import { requireAuth } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import {
  CapturingEmailTransport,
  STUDENT_REGISTRATION,
  TEACHER_REGISTRATION,
  findCookie,
} from '../../test/helpers.js';

const mailbox = new CapturingEmailTransport();
let app: Express;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(() => {
  mailbox.reset();
});

/** Register a student and complete email verification. */
async function createVerifiedStudent(overrides: Record<string, unknown> = {}): Promise<void> {
  await request(app)
    .post('/api/auth/register')
    .send({ ...STUDENT_REGISTRATION, ...overrides })
    .expect(201);

  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);
}

async function loginAsStudent(rememberMe = false): Promise<request.Response> {
  return request(app).post('/api/auth/login').send({
    email: STUDENT_REGISTRATION.email,
    password: STUDENT_REGISTRATION.password,
    rememberMe,
  });
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

describe('POST /api/auth/register', () => {
  it('rejects a non-college email domain', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...STUDENT_REGISTRATION, email: 'someone@gmail.com' })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.fields.email).toMatch(/college email/i);
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('rejects a role the client is not allowed to self-assign', async () => {
    for (const role of ['ADMIN', 'REVIEWER']) {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ ...STUDENT_REGISTRATION, role })
        .expect(400);

      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('ignores privilege fields smuggled into the request body', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({
        ...STUDENT_REGISTRATION,
        emailVerified: true,
        accountStatus: 'ACTIVE',
        teacherApprovalStatus: 'APPROVED',
      })
      .expect(400); // strict schema rejects unknown keys outright

    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('rejects a password that is too weak', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...STUDENT_REGISTRATION, password: 'short' })
      .expect(400);

    expect(response.body.error.fields.password).toBeDefined();
  });

  it('requires a year for students and rejects one for teachers', async () => {
    const { year: _year, ...studentWithoutYear } = STUDENT_REGISTRATION;
    await request(app).post('/api/auth/register').send(studentWithoutYear).expect(400);

    await request(app)
      .post('/api/auth/register')
      .send({ ...TEACHER_REGISTRATION, year: 3 })
      .expect(400);
  });

  it('accepts any numeric year, imposing no range, sign or integer rule', async () => {
    // The specification names `year` as a student field without defining
    // permitted values, so numeric type is the only thing that may be enforced.
    const accepted = [12, 0, -1, 2.5];

    for (const [index, year] of accepted.entries()) {
      await request(app)
        .post('/api/auth/register')
        .send({
          ...STUDENT_REGISTRATION,
          email: `year.case${String(index)}@vcet.edu.in`,
          username: `year.case${String(index)}`,
          year,
        })
        .expect(201);
    }
  });

  it('rejects a year that is not numeric', async () => {
    // `null` and `''` are included because a naive coercion turns both into 0,
    // which would silently accept a missing value for a required field.
    for (const [index, year] of ['second', null, '', true].entries()) {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          ...STUDENT_REGISTRATION,
          email: `bad.year${String(index)}@vcet.edu.in`,
          username: `bad.year${String(index)}`,
          year,
        })
        .expect(400);

      expect(response.body.error.fields.year).toBeDefined();
    }
  });

  it('accepts a numeric year submitted as a string', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ ...STUDENT_REGISTRATION, year: '3' })
      .expect(201);
  });

  it('creates a student who is unverified and needs no admin approval', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send(STUDENT_REGISTRATION)
      .expect(201);

    expect(response.body.data.requiresAdminApproval).toBe(false);
    expect(response.body.data.user.role).toBe('STUDENT');
    expect(response.body.data.user.emailVerified).toBe(false);
    expect(response.body.data.user.teacherApprovalStatus).toBe('NOT_APPLICABLE');
    expect(mailbox.sent).toHaveLength(1);
  });

  it('puts a teacher into PENDING approval', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send(TEACHER_REGISTRATION)
      .expect(201);

    expect(response.body.data.requiresAdminApproval).toBe(true);
    expect(response.body.data.user.teacherApprovalStatus).toBe('PENDING');
  });

  it('never returns the password hash', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send(STUDENT_REGISTRATION)
      .expect(201);

    const serialised = JSON.stringify(response.body);
    expect(serialised).not.toMatch(/passwordHash/i);
    expect(serialised).not.toContain(STUDENT_REGISTRATION.password);
  });

  it('stores the password only as an Argon2id hash', async () => {
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);

    const user = await UserModel.findOne({ email: STUDENT_REGISTRATION.email })
      .select('+passwordHash')
      .orFail();

    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.passwordHash).not.toContain(STUDENT_REGISTRATION.password);
  });

  it('rejects a duplicate email', async () => {
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);

    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...STUDENT_REGISTRATION, username: 'different.name' })
      .expect(409);

    expect(response.body.error.code).toBe('CONFLICT');
    expect(response.body.error.fields.email).toBeDefined();
  });

  it('rejects a duplicate username', async () => {
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);

    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...STUDENT_REGISTRATION, email: 'other.person@vcet.edu.in' })
      .expect(409);

    expect(response.body.error.fields.username).toBeDefined();
  });

  it('rejects a reserved username', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ ...STUDENT_REGISTRATION, username: 'admin' })
      .expect(400);
  });
});

// ---------------------------------------------------------------------------
// Email verification
// ---------------------------------------------------------------------------

describe('POST /api/auth/verify-email', () => {
  it('verifies a student and allows them to sign in', async () => {
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);

    const response = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);

    expect(response.body.data.canLogIn).toBe(true);
    expect(response.body.data.requiresAdminApproval).toBe(false);

    const user = await UserModel.findOne({ email: STUDENT_REGISTRATION.email }).orFail();
    expect(user.emailVerified).toBe(true);
  });

  it('still requires admin approval for a verified teacher', async () => {
    await request(app).post('/api/auth/register').send(TEACHER_REGISTRATION).expect(201);

    const response = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);

    expect(response.body.data.canLogIn).toBe(false);
    expect(response.body.data.requiresAdminApproval).toBe(true);
  });

  it('rejects an unknown token', async () => {
    const response = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: 'not-a-real-token' })
      .expect(400);

    expect(response.body.error.code).toBe('TOKEN_INVALID_OR_EXPIRED');
  });

  it('accepts a verification token only once', async () => {
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);
    const token = mailbox.tokenFromLast();

    await request(app).post('/api/auth/verify-email').send({ token }).expect(200);

    const response = await request(app).post('/api/auth/verify-email').send({ token }).expect(400);
    expect(response.body.error.code).toBe('TOKEN_INVALID_OR_EXPIRED');
  });

  it('rejects an expired verification token', async () => {
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);
    const token = mailbox.tokenFromLast();

    await AuthTokenModel.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    const response = await request(app).post('/api/auth/verify-email').send({ token }).expect(400);
    expect(response.body.error.code).toBe('TOKEN_INVALID_OR_EXPIRED');
  });

  it('stores only a hash of the token, never the raw value', async () => {
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);
    const token = mailbox.tokenFromLast();

    const stored = await AuthTokenModel.findOne({ type: 'EMAIL_VERIFICATION' }).orFail();
    expect(stored.tokenHash).not.toBe(token);
    expect(stored.tokenHash).toMatch(/^[a-f0-9]{64}$/);
  });
});

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

describe('POST /api/auth/login', () => {
  it('refuses an unverified account', async () => {
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);

    const response = await loginAsStudent();
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('AUTH_EMAIL_NOT_VERIFIED');
  });

  it('refuses a teacher awaiting admin approval', async () => {
    await request(app).post('/api/auth/register').send(TEACHER_REGISTRATION).expect(201);
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: TEACHER_REGISTRATION.email, password: TEACHER_REGISTRATION.password })
      .expect(403);

    expect(response.body.error.code).toBe('AUTH_TEACHER_PENDING_APPROVAL');
  });

  it('gives an identical response for a wrong password and an unknown account', async () => {
    await createVerifiedStudent();

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: STUDENT_REGISTRATION.email, password: 'TotallyWrong123' })
      .expect(401);

    const unknownAccount = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@vcet.edu.in', password: 'TotallyWrong123' })
      .expect(401);

    expect(wrongPassword.body).toEqual(unknownAccount.body);
    expect(wrongPassword.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
  });

  it('refuses an archived account', async () => {
    await createVerifiedStudent();
    await UserModel.updateOne(
      { email: STUDENT_REGISTRATION.email },
      { $set: { accountStatus: 'ARCHIVED' } },
    );

    const response = await loginAsStudent();
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('AUTH_ACCOUNT_ARCHIVED');
  });

  it('signs in a verified student and sets a hardened HTTP-only cookie', async () => {
    await createVerifiedStudent();

    const response = await loginAsStudent();
    expect(response.status).toBe(200);

    const cookie = findCookie(
      response.headers['set-cookie'] as unknown as string[],
      AUTH_COOKIE_NAME,
    );
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//i);
  });

  it('never puts the session token or password hash in the response body', async () => {
    await createVerifiedStudent();

    const response = await loginAsStudent();
    const serialised = JSON.stringify(response.body);

    expect(serialised).not.toMatch(/passwordHash/i);
    expect(serialised).not.toMatch(/token/i);
    expect(response.body.data.user.email).toBe(STUDENT_REGISTRATION.email);
  });

  it('issues a persistent cookie only when Remember Me is selected', async () => {
    await createVerifiedStudent();

    const withoutRemember = await loginAsStudent(false);
    const sessionCookie = findCookie(
      withoutRemember.headers['set-cookie'] as unknown as string[],
      AUTH_COOKIE_NAME,
    );
    expect(sessionCookie).not.toMatch(/Max-Age/i);

    const withRemember = await loginAsStudent(true);
    const persistentCookie = findCookie(
      withRemember.headers['set-cookie'] as unknown as string[],
      AUTH_COOKIE_NAME,
    );
    expect(persistentCookie).toMatch(/Max-Age=\d+/i);
  });

  it('issues session lifetimes matching the configured TTLs', async () => {
    await createVerifiedStudent();

    /** Seconds between a session JWT's `iat` and `exp`. */
    function lifetimeSeconds(cookie: string): number {
      const jwtValue = cookie.split(';')[0]?.split('=')[1] ?? '';
      const payloadSegment = jwtValue.split('.')[1] ?? '';
      const payload = JSON.parse(Buffer.from(payloadSegment, 'base64url').toString()) as {
        iat: number;
        exp: number;
      };
      return payload.exp - payload.iat;
    }

    const normal = await loginAsStudent(false);
    const normalCookie = findCookie(
      normal.headers['set-cookie'] as unknown as string[],
      AUTH_COOKIE_NAME,
    );
    // ACCESS_TOKEN_TTL_MINUTES = 15
    expect(lifetimeSeconds(normalCookie ?? '')).toBe(15 * 60);

    const remembered = await loginAsStudent(true);
    const rememberedCookie = findCookie(
      remembered.headers['set-cookie'] as unknown as string[],
      AUTH_COOKIE_NAME,
    );
    // REMEMBER_ME_TTL_DAYS = 30
    expect(lifetimeSeconds(rememberedCookie ?? '')).toBe(30 * 24 * 60 * 60);
    expect(rememberedCookie).toMatch(/Max-Age=2592000/);
  });

  it('records the login timestamp', async () => {
    await createVerifiedStudent();
    await loginAsStudent();

    const user = await UserModel.findOne({ email: STUDENT_REGISTRATION.email }).orFail();
    expect(user.lastLoginAt).toBeInstanceOf(Date);
  });
});

// ---------------------------------------------------------------------------
// Session: /me and logout
// ---------------------------------------------------------------------------

describe('GET /api/auth/me', () => {
  it('rejects an anonymous request', async () => {
    const response = await request(app).get('/api/auth/me').expect(401);
    expect(response.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('rejects a forged session cookie', async () => {
    await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE_NAME}=not.a.valid.jwt`)
      .expect(401);
  });

  it('returns the signed-in user without sensitive fields', async () => {
    await createVerifiedStudent();
    const login = await loginAsStudent();
    const cookie = findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME);

    const response = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookie ?? '')
      .expect(200);

    expect(response.body.data.user.email).toBe(STUDENT_REGISTRATION.email);
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash/i);
  });

  it('stops accepting a session once the account is archived', async () => {
    await createVerifiedStudent();
    const login = await loginAsStudent();
    const cookie = findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME);

    await UserModel.updateOne(
      { email: STUDENT_REGISTRATION.email },
      { $set: { accountStatus: 'ARCHIVED' } },
    );

    await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookie ?? '')
      .expect(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('clears the session cookie', async () => {
    await createVerifiedStudent();
    const login = await loginAsStudent();
    const cookie = findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME);

    const response = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookie ?? '')
      .expect(200);

    const cleared = findCookie(
      response.headers['set-cookie'] as unknown as string[],
      AUTH_COOKIE_NAME,
    );
    expect(cleared).toBeDefined();
    expect(cleared).toMatch(/ccc_session=;/);
  });

  it('succeeds for an anonymous caller', async () => {
    await request(app).post('/api/auth/logout').expect(200);
  });
});

// ---------------------------------------------------------------------------
// Password reset
// ---------------------------------------------------------------------------

describe('password reset', () => {
  it('does not reveal whether an address is registered', async () => {
    await createVerifiedStudent();
    mailbox.reset();

    const known = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: STUDENT_REGISTRATION.email })
      .expect(200);

    const unknown = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@vcet.edu.in' })
      .expect(200);

    expect(known.body).toEqual(unknown.body);
    // Only the registered address actually receives mail.
    expect(mailbox.sent).toHaveLength(1);
  });

  it('changes the password and invalidates the old one', async () => {
    await createVerifiedStudent();
    mailbox.reset();

    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: STUDENT_REGISTRATION.email })
      .expect(200);

    await request(app)
      .post('/api/auth/reset-password')
      .send({ token: mailbox.tokenFromLast(), password: 'BrandNewSecret456' })
      .expect(200);

    const staleLogin = await loginAsStudent();
    expect(staleLogin.status).toBe(401);
    expect(staleLogin.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');

    await request(app)
      .post('/api/auth/login')
      .send({ email: STUDENT_REGISTRATION.email, password: 'BrandNewSecret456' })
      .expect(200);
  });

  it('accepts a reset token only once', async () => {
    await createVerifiedStudent();
    mailbox.reset();

    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: STUDENT_REGISTRATION.email })
      .expect(200);
    const token = mailbox.tokenFromLast();

    await request(app)
      .post('/api/auth/reset-password')
      .send({ token, password: 'BrandNewSecret456' })
      .expect(200);

    const response = await request(app)
      .post('/api/auth/reset-password')
      .send({ token, password: 'AnotherSecret789' })
      .expect(400);

    expect(response.body.error.code).toBe('TOKEN_INVALID_OR_EXPIRED');
  });

  it('rejects an expired reset token', async () => {
    await createVerifiedStudent();
    mailbox.reset();

    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: STUDENT_REGISTRATION.email })
      .expect(200);
    const token = mailbox.tokenFromLast();

    await AuthTokenModel.updateMany(
      { type: 'PASSWORD_RESET' },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );

    const response = await request(app)
      .post('/api/auth/reset-password')
      .send({ token, password: 'BrandNewSecret456' })
      .expect(400);

    expect(response.body.error.code).toBe('TOKEN_INVALID_OR_EXPIRED');
  });

  it('will not accept a verification token as a reset token', async () => {
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);
    const verificationToken = mailbox.tokenFromLast();

    await request(app)
      .post('/api/auth/reset-password')
      .send({ token: verificationToken, password: 'BrandNewSecret456' })
      .expect(400);
  });

  it('enforces the password policy on reset', async () => {
    await createVerifiedStudent();
    mailbox.reset();

    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: STUDENT_REGISTRATION.email })
      .expect(200);

    const response = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: mailbox.tokenFromLast(), password: 'weak' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

// ---------------------------------------------------------------------------
// RBAC foundation
// ---------------------------------------------------------------------------

describe('requireRole', () => {
  /**
   * A throwaway app exposing a route behind the real auth middleware.
   *
   * Phase 1 ships the RBAC mechanism but no role-restricted routes yet, so the
   * guard is exercised here rather than through a product endpoint.
   */
  function probeApp(allowed: 'STUDENT' | 'ADMIN'): Express {
    const probe = express();
    probe.use(cookieParser());
    probe.get('/guarded', requireAuth, requireRole(allowed), (_req, res) => {
      res.json({ success: true, data: { ok: true } });
    });
    probe.use(errorHandler);
    return probe;
  }

  async function signedInCookie(): Promise<string> {
    await createVerifiedStudent();
    const login = await loginAsStudent();
    return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
  }

  it('allows a user whose role is permitted', async () => {
    const cookie = await signedInCookie();
    await request(probeApp('STUDENT')).get('/guarded').set('Cookie', cookie).expect(200);
  });

  it('denies a user whose role is not permitted', async () => {
    const cookie = await signedInCookie();

    const response = await request(probeApp('ADMIN'))
      .get('/guarded')
      .set('Cookie', cookie)
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('denies an anonymous caller before any role check', async () => {
    const response = await request(probeApp('ADMIN')).get('/guarded').expect(401);
    expect(response.body.error.code).toBe('AUTH_REQUIRED');
  });
});
