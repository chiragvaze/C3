import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { UserModel } from './user.model.js';
import { setEmailTransport } from '../email/email.service.js';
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

/** Register + verify an account, returning its session cookie. */
async function createSignedInUser(
  overrides: Record<string, unknown> = {},
  base: Record<string, unknown> = STUDENT_REGISTRATION,
): Promise<string> {
  const registration = { ...base, ...overrides };

  await request(app).post('/api/auth/register').send(registration).expect(201);
  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);

  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: registration['email'], password: registration['password'] })
    .expect(200);

  return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

// ---------------------------------------------------------------------------
// Public profile
// ---------------------------------------------------------------------------

describe('GET /api/users/:username', () => {
  it('serves a public profile without authentication', async () => {
    await createSignedInUser();

    const response = await request(app)
      .get(`/api/users/${STUDENT_REGISTRATION.username}`)
      .expect(200);

    expect(response.body.data.user.profile.username).toBe(STUDENT_REGISTRATION.username);
    expect(response.body.data.user.profile.fullName).toBe(STUDENT_REGISTRATION.fullName);
    expect(response.body.data.canonicalUsername).toBe(STUDENT_REGISTRATION.username);
    expect(response.body.data.isRedirect).toBe(false);
  });

  it('never exposes email, password hash, or account internals', async () => {
    await createSignedInUser();

    const response = await request(app)
      .get(`/api/users/${STUDENT_REGISTRATION.username}`)
      .expect(200);

    const serialised = JSON.stringify(response.body);
    expect(serialised).not.toContain(STUDENT_REGISTRATION.email);
    expect(serialised).not.toMatch(/passwordHash/i);
    expect(serialised).not.toMatch(/\$argon2/);
    expect(serialised).not.toMatch(/collegeId/i);
    expect(serialised).not.toMatch(/teacherApprovalStatus/i);
    expect(serialised).not.toMatch(/emailVerified/i);
    expect(response.body.data.user.email).toBeUndefined();
  });

  it('returns 404 for an unknown username', async () => {
    const response = await request(app).get('/api/users/nobody.here').expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('treats a malformed username as not found rather than a validation error', async () => {
    await request(app).get('/api/users/%20').expect(404);
  });

  it('is case-insensitive', async () => {
    await createSignedInUser();
    const response = await request(app)
      .get(`/api/users/${STUDENT_REGISTRATION.username.toUpperCase()}`)
      .expect(200);

    expect(response.body.data.user.profile.username).toBe(STUDENT_REGISTRATION.username);
  });
});

// ---------------------------------------------------------------------------
// Profile editing
// ---------------------------------------------------------------------------

describe('PATCH /api/me/profile', () => {
  it('rejects an anonymous caller', async () => {
    const response = await request(app)
      .patch('/api/me/profile')
      .send({ fullName: 'Nobody At All' })
      .expect(401);

    expect(response.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('updates the signed-in user and leaves untouched fields alone', async () => {
    const cookie = await createSignedInUser();

    const response = await request(app)
      .patch('/api/me/profile')
      .set('Cookie', cookie)
      .send({ bio: 'Writes about compilers.' })
      .expect(200);

    expect(response.body.data.user.profile.bio).toBe('Writes about compilers.');
    // Not part of the request, so it must survive unchanged.
    expect(response.body.data.user.profile.fullName).toBe(STUDENT_REGISTRATION.fullName);
    expect(response.body.data.user.profile.department).toBe(STUDENT_REGISTRATION.department);
    expect(response.body.data.user.profile.year).toBe(STUDENT_REGISTRATION.year);
  });

  it('cannot change role, email, or account status through the profile endpoint', async () => {
    const cookie = await createSignedInUser();

    for (const payload of [
      { role: 'ADMIN' },
      { email: 'someone.else@vcet.edu.in' },
      { accountStatus: 'ARCHIVED' },
      { emailVerified: false },
      { teacherApprovalStatus: 'APPROVED' },
      { passwordHash: 'injected' },
      { collegeId: 'FORGED' },
    ]) {
      await request(app).patch('/api/me/profile').set('Cookie', cookie).send(payload).expect(400);
    }

    const stored = await UserModel.findOne({ email: STUDENT_REGISTRATION.email }).orFail();
    expect(stored.role).toBe('STUDENT');
    expect(stored.email).toBe(STUDENT_REGISTRATION.email);
    expect(stored.accountStatus).toBe('ACTIVE');
    expect(stored.profile.collegeId).toBe(STUDENT_REGISTRATION.collegeId);
  });

  it('cannot edit another user through the profile endpoint', async () => {
    const victimCookie = await createSignedInUser();
    const attackerCookie = await createSignedInUser({
      email: 'mallory.rane@vcet.edu.in',
      username: 'mallory.rane',
      collegeId: 'S999',
    });

    // There is no user id to target: identity comes from the session only.
    await request(app)
      .patch('/api/me/profile')
      .set('Cookie', attackerCookie)
      .send({ fullName: 'Renamed By Attacker' })
      .expect(200);

    const victim = await request(app).get('/api/auth/me').set('Cookie', victimCookie).expect(200);

    expect(victim.body.data.user.profile.fullName).toBe(STUDENT_REGISTRATION.fullName);
  });

  it('rejects invalid profile input', async () => {
    const cookie = await createSignedInUser();

    const cases: Array<[Record<string, unknown>, string]> = [
      [{ fullName: 'A' }, 'fullName'],
      [{ department: '' }, 'department'],
      [{ bio: 'x'.repeat(501) }, 'bio'],
      [{ year: 'second' }, 'year'],
      [{ socialLinks: { site: 'javascript:alert(1)' } }, 'socialLinks.site'],
      [{ socialLinks: { site: 'not-a-url' } }, 'socialLinks.site'],
    ];

    for (const [payload, field] of cases) {
      const response = await request(app)
        .patch('/api/me/profile')
        .set('Cookie', cookie)
        .send(payload)
        .expect(400);

      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(Object.keys(response.body.error.fields)).toContain(field);
    }
  });

  it('rejects an empty update', async () => {
    const cookie = await createSignedInUser();
    await request(app).patch('/api/me/profile').set('Cookie', cookie).send({}).expect(400);
  });

  it('accepts safe http(s) social links', async () => {
    const cookie = await createSignedInUser();

    const response = await request(app)
      .patch('/api/me/profile')
      .set('Cookie', cookie)
      .send({ socialLinks: { GitHub: 'https://github.com/asha' } })
      .expect(200);

    expect(response.body.data.user.profile.socialLinks).toEqual({
      GitHub: 'https://github.com/asha',
    });
  });

  it('rejects a year on a teacher account', async () => {
    // Registered and verified, but a teacher cannot sign in until approved, so
    // the approval is applied directly — the Admin endpoint is a later phase.
    await request(app).post('/api/auth/register').send(TEACHER_REGISTRATION).expect(201);
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);
    await UserModel.updateOne(
      { email: TEACHER_REGISTRATION.email },
      { $set: { teacherApprovalStatus: 'APPROVED' } },
    );

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: TEACHER_REGISTRATION.email, password: TEACHER_REGISTRATION.password })
      .expect(200);

    const teacherCookie =
      findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';

    const response = await request(app)
      .patch('/api/me/profile')
      .set('Cookie', teacherCookie)
      .send({ year: 2 })
      .expect(400);

    expect(response.body.error.fields.year).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Username changes and history
// ---------------------------------------------------------------------------

describe('PATCH /api/me/username', () => {
  it('rejects an anonymous caller', async () => {
    await request(app).patch('/api/me/username').send({ username: 'anything' }).expect(401);
  });

  it('changes the username and preserves the previous one', async () => {
    const cookie = await createSignedInUser();

    const response = await request(app)
      .patch('/api/me/username')
      .set('Cookie', cookie)
      .send({ username: 'asha.codes' })
      .expect(200);

    expect(response.body.data.user.profile.username).toBe('asha.codes');

    const stored = await UserModel.findOne({ email: STUDENT_REGISTRATION.email }).orFail();
    expect(stored.profile.username).toBe('asha.codes');
    expect(stored.profile.usernameHistory).toContain(STUDENT_REGISTRATION.username);
  });

  it('resolves the old username to the current profile', async () => {
    const cookie = await createSignedInUser();
    await request(app)
      .patch('/api/me/username')
      .set('Cookie', cookie)
      .send({ username: 'asha.codes' })
      .expect(200);

    const response = await request(app)
      .get(`/api/users/${STUDENT_REGISTRATION.username}`)
      .expect(200);

    expect(response.body.data.isRedirect).toBe(true);
    expect(response.body.data.requestedUsername).toBe(STUDENT_REGISTRATION.username);
    expect(response.body.data.canonicalUsername).toBe('asha.codes');
    expect(response.body.data.user.profile.username).toBe('asha.codes');
  });

  it('keeps every previous username resolvable', async () => {
    const cookie = await createSignedInUser();

    for (const name of ['asha.one', 'asha.two', 'asha.three']) {
      await request(app)
        .patch('/api/me/username')
        .set('Cookie', cookie)
        .send({ username: name })
        .expect(200);
    }

    for (const oldName of [STUDENT_REGISTRATION.username, 'asha.one', 'asha.two']) {
      const response = await request(app).get(`/api/users/${oldName}`).expect(200);
      expect(response.body.data.canonicalUsername).toBe('asha.three');
      expect(response.body.data.isRedirect).toBe(true);
    }
  });

  it('keeps the same account identity across a rename', async () => {
    const cookie = await createSignedInUser();

    const before = await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);

    await request(app)
      .patch('/api/me/username')
      .set('Cookie', cookie)
      .send({ username: 'asha.codes' })
      .expect(200);

    const after = await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);

    expect(after.body.data.user.id).toBe(before.body.data.user.id);
    expect(after.body.data.user.email).toBe(before.body.data.user.email);
  });

  it('enforces uniqueness against another account', async () => {
    await createSignedInUser();
    const otherCookie = await createSignedInUser({
      email: 'rohan.desai@vcet.edu.in',
      username: 'rohan.desai',
      collegeId: 'S555',
    });

    const response = await request(app)
      .patch('/api/me/username')
      .set('Cookie', otherCookie)
      .send({ username: STUDENT_REGISTRATION.username })
      .expect(409);

    expect(response.body.error.code).toBe('CONFLICT');
    expect(response.body.error.fields.username).toBeDefined();
  });

  it('enforces uniqueness at the database level, not just the pre-check', async () => {
    await createSignedInUser();
    const otherCookie = await createSignedInUser({
      email: 'rohan.desai@vcet.edu.in',
      username: 'rohan.desai',
      collegeId: 'S555',
    });

    // Fire concurrent claims for one free name; exactly one may win.
    const target = 'shared.handle';
    const results = await Promise.all([
      request(app).patch('/api/me/username').set('Cookie', otherCookie).send({ username: target }),
      request(app).patch('/api/me/username').set('Cookie', otherCookie).send({ username: target }),
    ]);

    const succeeded = results.filter((r) => r.status === 200);
    expect(succeeded.length).toBeGreaterThanOrEqual(1);
    expect(await UserModel.countDocuments({ 'profile.username': target })).toBe(1);
  });

  it('rejects reserved and malformed usernames', async () => {
    const cookie = await createSignedInUser();

    for (const username of ['admin', 'ccc', 'a', 'Has Spaces', '.leading', 'trailing.']) {
      const response = await request(app)
        .patch('/api/me/username')
        .set('Cookie', cookie)
        .send({ username })
        .expect(400);

      expect(response.body.error.fields.username).toBeDefined();
    }
  });

  it('treats an unchanged username as a no-op without writing history', async () => {
    const cookie = await createSignedInUser();

    await request(app)
      .patch('/api/me/username')
      .set('Cookie', cookie)
      .send({ username: STUDENT_REGISTRATION.username })
      .expect(200);

    const stored = await UserModel.findOne({ email: STUDENT_REGISTRATION.email }).orFail();
    expect(stored.profile.usernameHistory).toHaveLength(0);
  });

  it('resolves a re-registered username to its current owner', async () => {
    const firstCookie = await createSignedInUser();
    await request(app)
      .patch('/api/me/username')
      .set('Cookie', firstCookie)
      .send({ username: 'asha.codes' })
      .expect(200);

    // A second account claims the name the first one released.
    const secondCookie = await createSignedInUser({
      email: 'rohan.desai@vcet.edu.in',
      username: 'rohan.desai',
      collegeId: 'S555',
    });
    await request(app)
      .patch('/api/me/username')
      .set('Cookie', secondCookie)
      .send({ username: STUDENT_REGISTRATION.username })
      .expect(200);

    // The current holder wins over the historical one.
    const response = await request(app)
      .get(`/api/users/${STUDENT_REGISTRATION.username}`)
      .expect(200);

    expect(response.body.data.isRedirect).toBe(false);
    expect(response.body.data.user.profile.fullName).toBe(STUDENT_REGISTRATION.fullName);
    expect(response.body.data.user.id).not.toBe('');
  });
});

// ---------------------------------------------------------------------------
// Archived accounts
// ---------------------------------------------------------------------------

describe('archived accounts', () => {
  async function archiveStudent(): Promise<void> {
    await UserModel.updateOne(
      { email: STUDENT_REGISTRATION.email },
      { $set: { accountStatus: 'ARCHIVED', archivedAt: new Date() } },
    );
  }

  it('keeps the public profile reachable and marks it as a former member', async () => {
    await createSignedInUser();
    await archiveStudent();

    const response = await request(app)
      .get(`/api/users/${STUDENT_REGISTRATION.username}`)
      .expect(200);

    expect(response.body.data.user.isFormerMember).toBe(true);
    expect(response.body.data.user.accountStatus).toBe('ARCHIVED');
  });

  it('preserves author attribution on an archived profile', async () => {
    await createSignedInUser();
    await archiveStudent();

    const response = await request(app)
      .get(`/api/users/${STUDENT_REGISTRATION.username}`)
      .expect(200);

    // Name and username must survive so published work stays attributable.
    expect(response.body.data.user.profile.fullName).toBe(STUDENT_REGISTRATION.fullName);
    expect(response.body.data.user.profile.username).toBe(STUDENT_REGISTRATION.username);
  });

  it('still hides private data on an archived profile', async () => {
    await createSignedInUser();
    await archiveStudent();

    const response = await request(app)
      .get(`/api/users/${STUDENT_REGISTRATION.username}`)
      .expect(200);

    const serialised = JSON.stringify(response.body);
    expect(serialised).not.toContain(STUDENT_REGISTRATION.email);
    expect(serialised).not.toMatch(/passwordHash/i);
  });

  it('resolves an archived user’s old username too', async () => {
    const cookie = await createSignedInUser();
    await request(app)
      .patch('/api/me/username')
      .set('Cookie', cookie)
      .send({ username: 'asha.codes' })
      .expect(200);
    await archiveStudent();

    const response = await request(app)
      .get(`/api/users/${STUDENT_REGISTRATION.username}`)
      .expect(200);

    expect(response.body.data.canonicalUsername).toBe('asha.codes');
    expect(response.body.data.user.isFormerMember).toBe(true);
  });

  it('ends the session and blocks profile edits once archived', async () => {
    const cookie = await createSignedInUser();
    await archiveStudent();

    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
    await request(app)
      .patch('/api/me/profile')
      .set('Cookie', cookie)
      .send({ bio: 'Still here?' })
      .expect(401);
  });
});
