import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { UserModel } from './user.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import {
  CapturingEmailTransport,
  STUDENT_REGISTRATION,
  TEACHER_REGISTRATION,
  findCookie,
} from '../../test/helpers.js';
import { ADMIN, socialActors, type SocialActors } from '../../test/socialHelpers.js';

/**
 * Admin user management (docs/API.md §13, docs/SECURITY.md §6.2).
 *
 * Everything runs through the real HTTP stack — registration, email
 * verification, login, the auth and role guards — so "a teacher can now sign
 * in" and "an archived session stops working" are demonstrated, not assumed.
 */

const mailbox = new CapturingEmailTransport();
let app: Express;
let people: SocialActors;
let adminId: string;

const PASSWORD = STUDENT_REGISTRATION.password;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(async () => {
  mailbox.reset();
  people = await socialActors(app, mailbox);
  adminId = String((await UserModel.findOne({ email: ADMIN.email }).exec())?._id);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// --- helpers -----------------------------------------------------------------

let counter = 0;

/** Register an account; returns its id. Verified unless told otherwise. */
async function registerAccount(
  kind: 'STUDENT' | 'TEACHER',
  { verify = true }: { verify?: boolean } = {},
): Promise<{ id: string; email: string }> {
  counter += 1;
  const base = kind === 'TEACHER' ? TEACHER_REGISTRATION : STUDENT_REGISTRATION;
  const email = `${kind.toLowerCase()}.${String(counter)}@vcet.edu.in`;
  await request(app)
    .post('/api/auth/register')
    .send({
      ...base,
      email,
      username: `${kind.toLowerCase()}.${String(counter)}`,
      collegeId: `X${String(counter)}`,
    })
    .expect(201);

  if (verify) {
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);
  }

  const user = await UserModel.findOne({ email }).exec();
  return { id: String(user?._id), email };
}

function login(email: string) {
  return request(app).post('/api/auth/login').send({ email, password: PASSWORD });
}

async function signIn(email: string): Promise<string> {
  const response = await login(email).expect(200);
  return findCookie(response.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

function asAdmin(method: 'get' | 'patch', path: string) {
  return request(app)[method](path).set('Cookie', people.admin);
}

function teacherApproval(id: string, status: string, cookie = people.admin) {
  return request(app)
    .patch(`/api/admin/users/${id}/teacher-approval`)
    .set('Cookie', cookie)
    .send({ status });
}

function reviewer(id: string, value: unknown, cookie = people.admin) {
  return request(app)
    .patch(`/api/admin/users/${id}/reviewer`)
    .set('Cookie', cookie)
    .send({ reviewer: value });
}

function accountStatus(id: string, status: string, cookie = people.admin) {
  return request(app).patch(`/api/admin/users/${id}/status`).set('Cookie', cookie).send({ status });
}

async function stored(id: string) {
  return UserModel.findById(id).lean().exec();
}

async function auditCount(action: string): Promise<number> {
  return AuditLogModel.countDocuments({ action }).exec();
}

// --- authentication and authorization -----------------------------------------

describe('authorization', () => {
  it('rejects every endpoint without a session', async () => {
    const { id } = await registerAccount('STUDENT');

    await request(app).get('/api/admin/users').expect(401);
    await request(app)
      .patch(`/api/admin/users/${id}/teacher-approval`)
      .send({ status: 'APPROVED' })
      .expect(401);
    await request(app)
      .patch(`/api/admin/users/${id}/reviewer`)
      .send({ reviewer: true })
      .expect(401);
    await request(app)
      .patch(`/api/admin/users/${id}/status`)
      .send({ status: 'ARCHIVED' })
      .expect(401);
  });

  it('rejects Student, Teacher and Reviewer sessions with 403, and allows Admin', async () => {
    const target = await registerAccount('STUDENT');
    const teacher = await registerAccount('TEACHER');
    await UserModel.updateOne({ _id: teacher.id }, { teacherApprovalStatus: 'APPROVED' }).exec();
    const teacherCookie = await signIn(teacher.email);

    for (const cookie of [people.author, teacherCookie, people.reviewer]) {
      await request(app).get('/api/admin/users').set('Cookie', cookie).expect(403);
      await teacherApproval(target.id, 'APPROVED', cookie).expect(403);
      await reviewer(target.id, true, cookie).expect(403);
      await accountStatus(target.id, 'ARCHIVED', cookie).expect(403);
    }
    expect((await stored(target.id))?.role).toBe('STUDENT');
    expect((await stored(target.id))?.accountStatus).toBe('ACTIVE');

    await asAdmin('get', '/api/admin/users').expect(200);
  });

  it('gives no one a way to grant themselves a role', async () => {
    const author = await UserModel.findOne({ email: STUDENT_REGISTRATION.email }).exec();
    const authorId = String(author?._id);

    await reviewer(authorId, true, people.author).expect(403);
    await request(app)
      .patch(`/api/admin/users/${authorId}/reviewer`)
      .set('Cookie', people.author)
      .send({ reviewer: true, role: 'ADMIN' })
      .expect(403);
    expect((await stored(authorId))?.role).toBe('STUDENT');
  });

  it('still refuses ADMIN and REVIEWER at registration', async () => {
    for (const role of ['ADMIN', 'REVIEWER']) {
      await request(app)
        .post('/api/auth/register')
        .send({ ...STUDENT_REGISTRATION, email: `r.${role}@vcet.edu.in`, role })
        .expect(400);
    }
  });

  it('answers an unknown or malformed id with 404', async () => {
    await teacherApproval('000000000000000000000001', 'APPROVED').expect(404);
    await reviewer('not-an-id', true).expect(404);
    await accountStatus('000000000000000000000001', 'ARCHIVED').expect(404);
  });
});

// --- teacher approval ---------------------------------------------------------

describe('teacher approval', () => {
  it('approves a pending, verified teacher, who can then sign in', async () => {
    const teacher = await registerAccount('TEACHER');
    await login(teacher.email).expect(403); // awaiting approval

    const response = await teacherApproval(teacher.id, 'APPROVED').expect(200);

    expect(response.body.data.changed).toBe(true);
    expect(response.body.data.user.teacherApprovalStatus).toBe('APPROVED');
    expect(response.body.data.user.role).toBe('TEACHER');
    expect((await stored(teacher.id))?.teacherApprovalStatus).toBe('APPROVED');
    await login(teacher.email).expect(200);
  });

  it('rejects a pending teacher, who then sees the rejection at sign-in', async () => {
    const teacher = await registerAccount('TEACHER');

    await teacherApproval(teacher.id, 'REJECTED').expect(200);

    const attempt = await login(teacher.email).expect(403);
    expect(attempt.body.error.code).toBe('AUTH_TEACHER_REJECTED');
  });

  it('refuses a teacher who has not verified their email', async () => {
    const teacher = await registerAccount('TEACHER', { verify: false });

    const response = await teacherApproval(teacher.id, 'APPROVED').expect(409);

    expect(response.body.error.code).toBe('CONFLICT');
    expect((await stored(teacher.id))?.teacherApprovalStatus).toBe('PENDING');
  });

  it('refuses an account that is not a teacher registration', async () => {
    const student = await registerAccount('STUDENT');

    await teacherApproval(student.id, 'APPROVED').expect(409);
    expect((await stored(student.id))?.teacherApprovalStatus).toBe('NOT_APPLICABLE');
  });

  it('treats a repeated decision as a no-op and refuses the opposite one', async () => {
    const teacher = await registerAccount('TEACHER');
    await teacherApproval(teacher.id, 'APPROVED').expect(200);

    const again = await teacherApproval(teacher.id, 'APPROVED').expect(200);
    expect(again.body.data.changed).toBe(false);

    await teacherApproval(teacher.id, 'REJECTED').expect(409);
    expect((await stored(teacher.id))?.teacherApprovalStatus).toBe('APPROVED');
    expect(await auditCount('TEACHER_APPROVED')).toBe(1);
  });

  it('refuses an archived teacher until restored', async () => {
    const teacher = await registerAccount('TEACHER');
    await accountStatus(teacher.id, 'ARCHIVED').expect(200);

    await teacherApproval(teacher.id, 'APPROVED').expect(409);
    expect((await stored(teacher.id))?.teacherApprovalStatus).toBe('PENDING');
  });

  it('is safe under concurrent approvals: one change, one audit entry', async () => {
    const teacher = await registerAccount('TEACHER');

    const results = await Promise.all(
      Array.from({ length: 5 }, () => teacherApproval(teacher.id, 'APPROVED')),
    );

    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(results.filter((r) => r.body.data.changed === true)).toHaveLength(1);
    expect(await auditCount('TEACHER_APPROVED')).toBe(1);
  });

  it('never lets approve and reject race to different outcomes', async () => {
    const teacher = await registerAccount('TEACHER');

    const results = await Promise.all([
      teacherApproval(teacher.id, 'APPROVED'),
      teacherApproval(teacher.id, 'REJECTED'),
    ]);

    const winners = results.filter((r) => r.status === 200 && r.body.data.changed === true);
    expect(winners).toHaveLength(1);
    const finalStatus = (await stored(teacher.id))?.teacherApprovalStatus;
    expect(finalStatus).toBe(winners[0]?.body.data.user.teacherApprovalStatus);
    expect((await auditCount('TEACHER_APPROVED')) + (await auditCount('TEACHER_REJECTED'))).toBe(1);
  });
});

// --- reconsidering a rejected teacher --------------------------------------------

describe('reconsidering a rejected teacher', () => {
  async function rejectedTeacher(): Promise<{ id: string; email: string }> {
    const teacher = await registerAccount('TEACHER');
    await teacherApproval(teacher.id, 'REJECTED').expect(200);
    return teacher;
  }

  it('approves a previously rejected teacher, who can then sign in', async () => {
    const teacher = await rejectedTeacher();
    await login(teacher.email).expect(403);

    const response = await teacherApproval(teacher.id, 'APPROVED').expect(200);

    expect(response.body.data.changed).toBe(true);
    expect(response.body.data.user.teacherApprovalStatus).toBe('APPROVED');
    expect(response.body.data.user.role).toBe('TEACHER');
    await login(teacher.email).expect(200);
  });

  it('records the reconsideration as TEACHER_APPROVED from REJECTED', async () => {
    const teacher = await rejectedTeacher();

    await teacherApproval(teacher.id, 'APPROVED').expect(200);

    const logs = await AuditLogModel.find({ targetId: teacher.id })
      .sort({ createdAt: 1, _id: 1 })
      .lean()
      .exec();
    expect(logs.map((log) => [log.action, log.metadata])).toEqual([
      ['TEACHER_REJECTED', { previousStatus: 'PENDING' }],
      ['TEACHER_APPROVED', { previousStatus: 'REJECTED' }],
    ]);
    expect(String(logs[1]?.actorId)).toBe(adminId);
  });

  it('refuses a rejected teacher whose email is not verified', async () => {
    // Only reachable through data created outside this API; the rule must
    // hold anyway.
    const teacher = await registerAccount('TEACHER', { verify: false });
    await UserModel.updateOne({ _id: teacher.id }, { teacherApprovalStatus: 'REJECTED' }).exec();

    const response = await teacherApproval(teacher.id, 'APPROVED').expect(409);

    expect(response.body.error.code).toBe('CONFLICT');
    expect((await stored(teacher.id))?.teacherApprovalStatus).toBe('REJECTED');
  });

  it('refuses an archived rejected teacher until restored', async () => {
    const teacher = await rejectedTeacher();
    await accountStatus(teacher.id, 'ARCHIVED').expect(200);

    await teacherApproval(teacher.id, 'APPROVED').expect(409);
    expect((await stored(teacher.id))?.teacherApprovalStatus).toBe('REJECTED');
  });

  it('refuses non-admins', async () => {
    const teacher = await rejectedTeacher();

    await request(app)
      .patch(`/api/admin/users/${teacher.id}/teacher-approval`)
      .send({ status: 'APPROVED' })
      .expect(401);
    for (const cookie of [people.author, people.reader, people.reviewer]) {
      await teacherApproval(teacher.id, 'APPROVED', cookie).expect(403);
    }
    // The rejected teacher cannot approve themselves either: they cannot even
    // sign in, and a forged admin-only call without a session is a 401 above.
    expect((await stored(teacher.id))?.teacherApprovalStatus).toBe('REJECTED');
    expect(await auditCount('TEACHER_APPROVED')).toBe(0);
  });

  it('is safe under concurrent reconsiderations: one change, one audit entry', async () => {
    const teacher = await rejectedTeacher();

    const results = await Promise.all(
      Array.from({ length: 5 }, () => teacherApproval(teacher.id, 'APPROVED')),
    );

    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(results.filter((r) => r.body.data.changed === true)).toHaveLength(1);
    expect(await auditCount('TEACHER_APPROVED')).toBe(1);
    expect((await stored(teacher.id))?.teacherApprovalStatus).toBe('APPROVED');
  });

  it('still refuses to reject an approved teacher', async () => {
    const teacher = await rejectedTeacher();
    await teacherApproval(teacher.id, 'APPROVED').expect(200);

    await teacherApproval(teacher.id, 'REJECTED').expect(409);
    expect((await stored(teacher.id))?.teacherApprovalStatus).toBe('APPROVED');
  });

  it('keeps an approval against PENDING from overriding a rejection that landed first', async () => {
    // Compare-and-set on the prior status: the approval below was decided
    // against PENDING, so it must not apply to a registration that has since
    // been rejected — even though REJECTED → APPROVED is now a legal move.
    const teacher = await registerAccount('TEACHER');
    const { decideTeacherApproval } = await import('./user.repository.js');
    await teacherApproval(teacher.id, 'REJECTED').expect(200);

    const { Types } = await import('mongoose');
    const stale = await decideTeacherApproval(
      new Types.ObjectId(teacher.id),
      'PENDING',
      'APPROVED',
    );

    expect(stale).toBeNull();
    expect((await stored(teacher.id))?.teacherApprovalStatus).toBe('REJECTED');
  });
});

// --- reviewer grant / revoke --------------------------------------------------

describe('reviewer management', () => {
  it('grants REVIEWER to a student, enabling reviewer routes, and revokes it back to STUDENT', async () => {
    const student = await registerAccount('STUDENT');
    const cookie = await signIn(student.email);
    await request(app).get('/api/reviews/available').set('Cookie', cookie).expect(403);

    const granted = await reviewer(student.id, true).expect(200);
    expect(granted.body.data.user.role).toBe('REVIEWER');
    // Same session — roles are read from the database on every request.
    await request(app).get('/api/reviews/available').set('Cookie', cookie).expect(200);

    const revoked = await reviewer(student.id, false).expect(200);
    expect(revoked.body.data.user.role).toBe('STUDENT');
    await request(app).get('/api/reviews/available').set('Cookie', cookie).expect(403);
  });

  it('keeps a teacher a teacher: grant then revoke returns to TEACHER', async () => {
    const teacher = await registerAccount('TEACHER');
    await teacherApproval(teacher.id, 'APPROVED').expect(200);

    await reviewer(teacher.id, true).expect(200);
    const revoked = await reviewer(teacher.id, false).expect(200);

    expect(revoked.body.data.user.role).toBe('TEACHER');
    expect(revoked.body.data.user.teacherApprovalStatus).toBe('APPROVED');
  });

  it('refuses a pending teacher, an unverified account and an archived account', async () => {
    const pending = await registerAccount('TEACHER');
    const unverified = await registerAccount('STUDENT', { verify: false });
    const archived = await registerAccount('STUDENT');
    await accountStatus(archived.id, 'ARCHIVED').expect(200);

    await reviewer(pending.id, true).expect(409);
    await reviewer(unverified.id, true).expect(409);
    await reviewer(archived.id, true).expect(409);

    for (const { id } of [pending, unverified, archived]) {
      expect((await stored(id))?.role).not.toBe('REVIEWER');
    }
  });

  it('never touches an ADMIN — another admin or the caller', async () => {
    const other = await registerAccount('STUDENT');
    await UserModel.updateOne({ _id: other.id }, { role: 'ADMIN' }).exec();

    for (const id of [other.id, adminId]) {
      await reviewer(id, true).expect(403);
      await reviewer(id, false).expect(403);
      expect((await stored(id))?.role).toBe('ADMIN');
    }
  });

  it('accepts only a boolean — never a role name', async () => {
    const student = await registerAccount('STUDENT');

    await reviewer(student.id, 'ADMIN').expect(400);
    await asAdmin('patch', `/api/admin/users/${student.id}/reviewer`)
      .send({ reviewer: true, role: 'ADMIN' })
      .expect(400);
    await asAdmin('patch', `/api/admin/users/${student.id}/reviewer`)
      .send({ role: 'ADMIN' })
      .expect(400);
    expect((await stored(student.id))?.role).toBe('STUDENT');
  });

  it('is idempotent and safe under concurrent grants', async () => {
    const student = await registerAccount('STUDENT');

    const results = await Promise.all(Array.from({ length: 4 }, () => reviewer(student.id, true)));

    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(results.filter((r) => r.body.data.changed === true)).toHaveLength(1);
    expect(await auditCount('REVIEWER_GRANTED')).toBe(1);

    const again = await reviewer(student.id, false).expect(200);
    expect(again.body.data.changed).toBe(true);
    const noop = await reviewer(student.id, false).expect(200);
    expect(noop.body.data.changed).toBe(false);
    expect(await auditCount('REVIEWER_REVOKED')).toBe(1);
  });
});

// --- account status -----------------------------------------------------------

describe('account status', () => {
  it('archives an account: its live session stops working and it cannot sign in', async () => {
    const student = await registerAccount('STUDENT');
    const cookie = await signIn(student.email);
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);

    const response = await accountStatus(student.id, 'ARCHIVED').expect(200);

    expect(response.body.data.user.accountStatus).toBe('ARCHIVED');
    expect(response.body.data.user.archivedAt).not.toBeNull();
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
    const attempt = await login(student.email).expect(403);
    expect(attempt.body.error.code).toBe('AUTH_ACCOUNT_ARCHIVED');
  });

  it('restores an archived account, which can sign in again', async () => {
    const student = await registerAccount('STUDENT');
    await accountStatus(student.id, 'ARCHIVED').expect(200);

    const response = await accountStatus(student.id, 'ACTIVE').expect(200);

    expect(response.body.data.user.accountStatus).toBe('ACTIVE');
    expect(response.body.data.user.archivedAt).toBeNull();
    await login(student.email).expect(200);
  });

  it('prevents self-lockout and never archives an administrator', async () => {
    const other = await registerAccount('STUDENT');
    await UserModel.updateOne({ _id: other.id }, { role: 'ADMIN' }).exec();

    await accountStatus(adminId, 'ARCHIVED').expect(403);
    await accountStatus(other.id, 'ARCHIVED').expect(403);

    expect((await stored(adminId))?.accountStatus).toBe('ACTIVE');
    expect((await stored(other.id))?.accountStatus).toBe('ACTIVE');
    await request(app).get('/api/auth/me').set('Cookie', people.admin).expect(200);
  });

  it('is idempotent and safe under concurrent archives', async () => {
    const student = await registerAccount('STUDENT');

    const results = await Promise.all(
      Array.from({ length: 4 }, () => accountStatus(student.id, 'ARCHIVED')),
    );

    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(results.filter((r) => r.body.data.changed === true)).toHaveLength(1);
    expect(await auditCount('USER_ARCHIVED')).toBe(1);
  });

  it('rejects an invalid status value', async () => {
    const student = await registerAccount('STUDENT');
    await accountStatus(student.id, 'DELETED').expect(400);
    await accountStatus(student.id, 'PENDING').expect(400);
  });
});

// --- listing and data exposure --------------------------------------------------

describe('listing users', () => {
  it('returns only the allow-listed fields — no password hash, tokens or secrets', async () => {
    await registerAccount('TEACHER', { verify: false });
    const unusedToken = mailbox.tokenFromLast();

    const response = await asAdmin('get', '/api/admin/users?limit=50').expect(200);
    const users = response.body.data.users as Array<Record<string, unknown>>;

    expect(users.length).toBeGreaterThan(0);
    for (const user of users) {
      expect(Object.keys(user).sort()).toEqual(
        [
          'accountStatus',
          'archivedAt',
          'createdAt',
          'email',
          'emailVerified',
          'id',
          'lastLoginAt',
          'profile',
          // Reviewer publishing permission (docs/SECURITY.md §6.3).
          'publishing',
          'role',
          'teacherApprovalStatus',
        ].sort(),
      );
      expect(Object.keys(user['publishing'] as object).sort()).toEqual(
        ['canPublish', 'grantedAt', 'grantedBy'].sort(),
      );
    }
    const raw = JSON.stringify(response.body);
    expect(raw).not.toMatch(/passwordHash|tokenHash|\$argon2/);
    expect(raw).not.toContain(PASSWORD);
    expect(raw).not.toContain(unusedToken);
  });

  it('filters by role, status and approval, searches name/username/email, and pages', async () => {
    const pending = await registerAccount('TEACHER');
    await registerAccount('TEACHER');
    await teacherApproval(pending.id, 'APPROVED').expect(200);

    const teachers = await asAdmin('get', '/api/admin/users?role=TEACHER').expect(200);
    expect(teachers.body.data.total).toBe(2);

    const stillPending = await asAdmin(
      'get',
      '/api/admin/users?teacherApprovalStatus=PENDING',
    ).expect(200);
    expect(stillPending.body.data.total).toBe(1);

    const byEmail = await asAdmin('get', `/api/admin/users?q=${pending.email}`).expect(200);
    expect(byEmail.body.data.users.map((u: { id: string }) => u.id)).toEqual([pending.id]);

    const paged = await asAdmin('get', '/api/admin/users?limit=2&page=1').expect(200);
    expect(paged.body.data.users).toHaveLength(2);
    expect(paged.body.data.total).toBeGreaterThan(2);
  });

  it('treats search input as text, not a pattern', async () => {
    const response = await asAdmin('get', '/api/admin/users?q=.*').expect(200);
    expect(response.body.data.total).toBe(0);
  });

  it('rejects unknown or invalid query parameters', async () => {
    await asAdmin('get', '/api/admin/users?role=OWNER').expect(400);
    await asAdmin('get', '/api/admin/users?limit=500').expect(400);
    await asAdmin('get', '/api/admin/users?password=x').expect(400);
  });
});

// --- audit ----------------------------------------------------------------------

describe('audit', () => {
  it('records actor, target, action and state for every change — nothing sensitive', async () => {
    const teacher = await registerAccount('TEACHER');
    await teacherApproval(teacher.id, 'APPROVED').expect(200);
    await reviewer(teacher.id, true).expect(200);
    await reviewer(teacher.id, false).expect(200);
    await accountStatus(teacher.id, 'ARCHIVED').expect(200);
    await accountStatus(teacher.id, 'ACTIVE').expect(200);
    const rejected = await registerAccount('TEACHER');
    await teacherApproval(rejected.id, 'REJECTED').expect(200);

    const logs = await AuditLogModel.find({ targetType: 'USER' })
      .sort({ createdAt: 1, _id: 1 })
      .lean()
      .exec();

    expect(logs.map((log) => log.action)).toEqual([
      'TEACHER_APPROVED',
      'REVIEWER_GRANTED',
      'REVIEWER_REVOKED',
      'USER_ARCHIVED',
      'USER_RESTORED',
      'TEACHER_REJECTED',
    ]);
    for (const log of logs) {
      expect(String(log.actorId)).toBe(adminId);
      expect(log.createdAt).toBeInstanceOf(Date);
    }
    expect(logs.slice(0, 5).every((log) => String(log.targetId) === teacher.id)).toBe(true);
    expect(logs[1]?.metadata).toEqual({ previousRole: 'TEACHER', newRole: 'REVIEWER' });
    expect(logs[2]?.metadata).toEqual({
      previousRole: 'REVIEWER',
      newRole: 'TEACHER',
      // The account held no publishing permission, so none ended.
      publishingPermissionRevoked: false,
      // …and it had scheduled nothing that needed withdrawing.
      withdrawnSchedules: [],
    });
    expect(logs[3]?.metadata).toEqual({ previousStatus: 'ACTIVE', withdrawnSchedules: [] });
    expect(logs[4]?.metadata).toEqual({ previousStatus: 'ARCHIVED' });

    const raw = JSON.stringify(logs);
    expect(raw).not.toContain(teacher.email);
    expect(raw).not.toContain(PASSWORD);
  });

  it('writes no audit entry for a refused or no-op request', async () => {
    const student = await registerAccount('STUDENT');

    await reviewer(student.id, true, people.reviewer).expect(403);
    await accountStatus(adminId, 'ARCHIVED').expect(403);
    await reviewer(student.id, false).expect(200); // already not a reviewer

    expect(await AuditLogModel.countDocuments({ targetType: 'USER' })).toBe(0);
  });

  it('never writes an email address, password or token to the server log', async () => {
    vi.stubEnv('LOG_LEVEL', 'debug');
    const lines: string[] = [];
    for (const method of ['error', 'warn', 'info', 'debug', 'log'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(' '));
      });
    }

    const teacher = await registerAccount('TEACHER');
    const token = mailbox.tokenFromLast();
    lines.length = 0; // only what the admin actions log
    await teacherApproval(teacher.id, 'APPROVED').expect(200);
    await reviewer(teacher.id, true).expect(200);
    await accountStatus(teacher.id, 'ARCHIVED').expect(200);
    await reviewer(teacher.id, true, people.reviewer).expect(403);

    const output = lines.join('\n');
    expect(output).toContain(teacher.id);
    expect(output).not.toContain(teacher.email);
    expect(output).not.toContain(PASSWORD);
    expect(output).not.toContain(token);
  });
});
