import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import { UserModel } from '../users/user.model.js';
import { ArticleModel } from '../articles/article.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport, STUDENT_REGISTRATION, findCookie } from '../../test/helpers.js';
import type { UserRole } from '../users/user.types.js';
import type { ArticleStatus } from '../articles/article.types.js';
import { publishScheduledArticles } from '../../jobs/publishScheduled.job.js';
import * as articleRepository from '../articles/article.repository.js';
import { publishDueArticle } from './publishing.service.js';

/**
 * Reviewer publishing permission (docs/SECURITY.md §6.3).
 *
 * An administrator can grant a REVIEWER the single capability to publish,
 * schedule or cancel the schedule of an already-approved article. These tests
 * pin down the grant/revoke lifecycle, that the grant is a capability and not
 * a role, and that it never lets anyone skip review.
 */

const mailbox = new CapturingEmailTransport();
let app: Express;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(async () => {
  mailbox.reset();
  await seedCategories();
});

async function signInAs(role: UserRole, overrides: Record<string, unknown>): Promise<string> {
  const registration = { ...STUDENT_REGISTRATION, ...overrides };

  await request(app).post('/api/auth/register').send(registration).expect(201);
  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);

  if (role !== 'STUDENT') {
    await UserModel.updateOne({ email: registration['email'] }, { $set: { role } });
  }

  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: registration['email'], password: registration['password'] })
    .expect(200);

  return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

const AUTHOR = STUDENT_REGISTRATION;
const REVIEWER = { email: 'rev.one@vcet.edu.in', username: 'rev.one', collegeId: 'R1' };
const PUBLISHER = { email: 'rev.pub@vcet.edu.in', username: 'rev.pub', collegeId: 'R2' };
const ADMIN = { email: 'admin.user@vcet.edu.in', username: 'admin.user', collegeId: 'A1' };

interface Actors {
  author: string;
  reviewer: string;
  publisher: string;
  admin: string;
}

async function actors(): Promise<Actors> {
  return {
    author: await signInAs('STUDENT', AUTHOR),
    reviewer: await signInAs('REVIEWER', REVIEWER),
    publisher: await signInAs('REVIEWER', PUBLISHER),
    admin: await signInAs('ADMIN', ADMIN),
  };
}

async function userId(email: string): Promise<string> {
  const user = await UserModel.findOne({ email }).exec();
  return user?.id as string;
}

function doc(text: string): unknown {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

async function setPublishing(admin: string, email: string, canPublish: boolean, status = 200) {
  return request(app)
    .patch(`/api/admin/users/${await userId(email)}/publishing`)
    .set('Cookie', admin)
    .send({ canPublish })
    .expect(status);
}

/** Walk an article to APPROVED through the real workflow. */
async function approvedArticle(people: Actors, authorCookie = people.author): Promise<string> {
  const created = await request(app)
    .post('/api/articles')
    .set('Cookie', authorCookie)
    .send({ title: 'A Publishable Article', content: doc('A body worth publishing.') })
    .expect(201);
  const id = created.body.data.article.id as string;

  await request(app).post(`/api/articles/${id}/submit`).set('Cookie', authorCookie).expect(200);
  await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);
  await request(app)
    .post(`/api/reviews/${id}`)
    .set('Cookie', people.reviewer)
    .send({ decision: 'APPROVE', overallFeedback: '', inlineComments: [] })
    .expect(201);

  return id;
}

function isoIn(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

const DAY = 24 * 60 * 60 * 1000;

describe('granting and revoking publishing permission', () => {
  it('lets an admin grant it, recording who granted it and when, with an audit entry', async () => {
    const people = await actors();
    const before = Date.now();

    const response = await setPublishing(people.admin, PUBLISHER.email, true, 200);

    expect(response.body.data.changed).toBe(true);
    const row = response.body.data.user;
    expect(row.role).toBe('REVIEWER');
    expect(row.publishing.canPublish).toBe(true);
    expect(row.publishing.grantedBy).toMatchObject({ username: ADMIN.username });
    expect(Date.parse(row.publishing.grantedAt as string)).toBeGreaterThanOrEqual(before - 1000);

    const audit = await AuditLogModel.findOne({ action: 'PUBLISHING_PERMISSION_GRANTED' })
      .lean()
      .exec();
    expect(audit?.actorId.toString()).toBe(await userId(ADMIN.email));
    expect(audit?.targetId.toString()).toBe(await userId(PUBLISHER.email));
    expect(audit?.metadata).toMatchObject({ previousValue: false, newValue: true });
  });

  it('lets an admin revoke it, with an audit entry recording old and new values', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true, 200);

    const response = await setPublishing(people.admin, PUBLISHER.email, false, 200);

    expect(response.body.data.changed).toBe(true);
    expect(response.body.data.user.publishing).toEqual({
      canPublish: false,
      grantedAt: null,
      grantedBy: null,
    });
    // Still a reviewer: the permission is a capability, not a role.
    expect(response.body.data.user.role).toBe('REVIEWER');

    const audit = await AuditLogModel.findOne({ action: 'PUBLISHING_PERMISSION_REVOKED' })
      .lean()
      .exec();
    expect(audit?.metadata).toMatchObject({ previousValue: true, newValue: false });
  });

  it('is idempotent: repeating a grant changes nothing and writes no second audit entry', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true, 200);

    const again = await setPublishing(people.admin, PUBLISHER.email, true, 200);
    expect(again.body.data.changed).toBe(false);
    expect(
      await AuditLogModel.countDocuments({ action: 'PUBLISHING_PERMISSION_GRANTED' }).exec(),
    ).toBe(1);
  });

  it('records exactly one change when concurrent grants race', async () => {
    const people = await actors();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => setPublishing(people.admin, PUBLISHER.email, true)),
    );

    expect(results.every((result) => result.status === 200)).toBe(true);
    expect(results.filter((result) => result.body.data.changed === true)).toHaveLength(1);
    expect(
      await AuditLogModel.countDocuments({ action: 'PUBLISHING_PERMISSION_GRANTED' }).exec(),
    ).toBe(1);
  });

  it('refuses to grant it to anyone who is not a reviewer', async () => {
    const people = await actors();

    const response = await setPublishing(people.admin, AUTHOR.email, true, 409);
    expect(response.body.error.message).toMatch(/only be granted to a reviewer/i);

    const author = await UserModel.findOne({ email: AUTHOR.email }).exec();
    expect(author?.publishing?.canPublish).toBe(false);
  });

  it('refuses to change an administrator account or the caller’s own account', async () => {
    const people = await actors();
    await signInAs('ADMIN', {
      email: 'admin.two@vcet.edu.in',
      username: 'admin.two',
      collegeId: 'A2',
    });

    await setPublishing(people.admin, 'admin.two@vcet.edu.in', true, 403);
    await setPublishing(people.admin, ADMIN.email, true, 403);
  });

  it('rejects any body other than { canPublish: boolean }', async () => {
    const people = await actors();
    const id = await userId(PUBLISHER.email);

    for (const body of [{}, { canPublish: 'yes' }, { canPublish: true, role: 'ADMIN' }]) {
      await request(app)
        .patch(`/api/admin/users/${id}/publishing`)
        .set('Cookie', people.admin)
        .send(body)
        .expect(400);
    }

    const stored = await UserModel.findById(id).exec();
    expect(stored?.role).toBe('REVIEWER');
    expect(stored?.publishing?.canPublish).toBe(false);
  });

  it('cannot be changed by a reviewer — including the reviewer granting it to themselves', async () => {
    const people = await actors();

    await setPublishing(people.publisher, PUBLISHER.email, true, 403);
    await setPublishing(people.reviewer, PUBLISHER.email, true, 403);

    const stored = await UserModel.findOne({ email: PUBLISHER.email }).exec();
    expect(stored?.publishing?.canPublish).toBe(false);
  });

  it('cannot be changed by an author or an anonymous caller', async () => {
    const people = await actors();
    const id = await userId(PUBLISHER.email);

    await setPublishing(people.author, PUBLISHER.email, true, 403);
    await request(app)
      .patch(`/api/admin/users/${id}/publishing`)
      .send({ canPublish: true })
      .expect(401);
  });

  it('ends together with the reviewer role', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true, 200);

    await request(app)
      .patch(`/api/admin/users/${await userId(PUBLISHER.email)}/reviewer`)
      .set('Cookie', people.admin)
      .send({ reviewer: false })
      .expect(200);

    const stored = await UserModel.findOne({ email: PUBLISHER.email }).exec();
    expect(stored?.role).toBe('STUDENT');
    expect(stored?.publishing?.canPublish).toBe(false);

    const audit = await AuditLogModel.findOne({ action: 'REVIEWER_REVOKED' }).lean().exec();
    expect(audit?.metadata).toMatchObject({ publishingPermissionRevoked: true });
  });

  it('is reported to the account itself through /api/auth/me', async () => {
    const people = await actors();

    const before = await request(app)
      .get('/api/auth/me')
      .set('Cookie', people.publisher)
      .expect(200);
    expect(before.body.data.user.permissions).toEqual({ canPublish: false });

    await setPublishing(people.admin, PUBLISHER.email, true, 200);

    const after = await request(app)
      .get('/api/auth/me')
      .set('Cookie', people.publisher)
      .expect(200);
    expect(after.body.data.user.permissions).toEqual({ canPublish: true });

    const admin = await request(app).get('/api/auth/me').set('Cookie', people.admin).expect(200);
    expect(admin.body.data.user.permissions).toEqual({ canPublish: true });

    const author = await request(app).get('/api/auth/me').set('Cookie', people.author).expect(200);
    expect(author.body.data.user.permissions).toEqual({ canPublish: false });
  });
});

describe('publishing as a reviewer with permission', () => {
  it('publishes an approved article, audited as a reviewer publication', async () => {
    const people = await actors();
    const id = await approvedArticle(people);
    await setPublishing(people.admin, PUBLISHER.email, true, 200);

    const response = await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.publisher)
      .expect(200);

    expect(response.body.data.article.status).toBe('PUBLISHED');
    expect((await ArticleModel.findById(id).exec())?.status).toBe('PUBLISHED');

    const audit = await AuditLogModel.findOne({ action: 'ARTICLE_PUBLISHED' }).lean().exec();
    expect(audit?.actorId.toString()).toBe(await userId(PUBLISHER.email));
    expect(audit?.metadata).toMatchObject({ previousStatus: 'APPROVED', publishedBy: 'REVIEWER' });

    // The article is now public.
    await request(app)
      .get(`/api/articles/${response.body.data.article.slug as string}`)
      .expect(200);
  });

  it('schedules and cancels a schedule, audited with the reviewer role', async () => {
    const people = await actors();
    const id = await approvedArticle(people);
    await setPublishing(people.admin, PUBLISHER.email, true, 200);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.publisher)
      .send({ scheduledAt: isoIn(2 * DAY) })
      .expect(200);

    const scheduled = await ArticleModel.findById(id).exec();
    expect(scheduled?.status).toBe('SCHEDULED');
    expect(scheduled?.publication?.scheduledBy?.toString()).toBe(await userId(PUBLISHER.email));

    await request(app)
      .post(`/api/articles/${id}/schedule/cancel`)
      .set('Cookie', people.publisher)
      .expect(200);
    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');

    const scheduleAudit = await AuditLogModel.findOne({ action: 'ARTICLE_SCHEDULED' })
      .lean()
      .exec();
    expect(scheduleAudit?.metadata).toMatchObject({ scheduledByRole: 'REVIEWER' });
    const cancelAudit = await AuditLogModel.findOne({ action: 'ARTICLE_SCHEDULE_CANCELLED' })
      .lean()
      .exec();
    expect(cancelAudit?.metadata).toMatchObject({ cancelledByRole: 'REVIEWER' });
  });

  it.each([
    ['DRAFT'],
    ['SUBMITTED'],
    ['UNDER_REVIEW'],
    ['CHANGES_REQUESTED'],
    ['RESUBMITTED'],
    ['REJECTED'],
    ['UNPUBLISHED'],
  ] as const)('cannot publish or schedule a %s article', async (status: ArticleStatus) => {
    const people = await actors();
    const id = await approvedArticle(people);
    await ArticleModel.updateOne({ _id: id }, { $set: { status } }).exec();
    await setPublishing(people.admin, PUBLISHER.email, true, 200);

    await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.publisher)
      .expect(409);
    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.publisher)
      .send({ scheduledAt: isoIn(DAY) })
      .expect(409);

    expect((await ArticleModel.findById(id).exec())?.status).toBe(status);
  });

  it('cannot publish their own article', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true, 200);
    // The reviewer wrote this one; another reviewer approved it.
    const id = await approvedArticle(people, people.publisher);

    const response = await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.publisher)
      .expect(403);
    expect(response.body.error.message).toMatch(/your own article/i);
    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.publisher)
      .send({ scheduledAt: isoIn(DAY) })
      .expect(403);

    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
  });

  it('cannot unpublish — that stays an administrator decision', async () => {
    const people = await actors();
    const id = await approvedArticle(people);
    await setPublishing(people.admin, PUBLISHER.email, true, 200);
    await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.publisher)
      .expect(200);

    await request(app)
      .post(`/api/articles/${id}/unpublish`)
      .set('Cookie', people.publisher)
      .expect(403);
    expect((await ArticleModel.findById(id).exec())?.status).toBe('PUBLISHED');
  });

  it('gains no access to admin-only endpoints', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true, 200);
    const id = await approvedArticle(people);
    const reviewerId = await userId(REVIEWER.email);

    const gets = [
      '/api/admin/users',
      '/api/admin/articles',
      '/api/admin/analytics/overview',
      '/api/admin/audit-logs',
      '/api/admin/reports',
      '/api/admin/removal-requests',
    ];
    for (const path of gets) {
      const response = await request(app).get(path).set('Cookie', people.publisher);
      expect(response.status, `GET ${path}`).toBe(403);
    }

    const patches: Array<[string, Record<string, unknown>]> = [
      [`/api/admin/users/${reviewerId}/reviewer`, { reviewer: false }],
      [`/api/admin/users/${reviewerId}/status`, { status: 'ARCHIVED' }],
      [`/api/admin/users/${reviewerId}/publishing`, { canPublish: true }],
    ];
    for (const [path, body] of patches) {
      const response = await request(app).patch(path).set('Cookie', people.publisher).send(body);
      expect(response.status, `PATCH ${path}`).toBe(403);
    }

    const reassign = await request(app)
      .post(`/api/admin/reviews/${id}/reassign`)
      .set('Cookie', people.publisher)
      .send({ reviewerId });
    expect(reassign.status).toBe(403);

    // Featured stays a nomination for this reviewer too.
    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.publisher)
      .send({ featured: false })
      .expect(403);
  });

  it('lists approved and scheduled articles for the publishing queue', async () => {
    const people = await actors();
    const approved = await approvedArticle(people);
    await setPublishing(people.admin, PUBLISHER.email, true, 200);

    const list = await request(app)
      .get('/api/reviews/publishable')
      .set('Cookie', people.publisher)
      .expect(200);
    expect(list.body.data.articles.map((a: { id: string }) => a.id)).toEqual([approved]);
    // A list row, never a body.
    expect(list.body.data.articles[0]).not.toHaveProperty('content');

    await request(app)
      .get('/api/reviews/publishable?status=DRAFT')
      .set('Cookie', people.publisher)
      .expect(400);
  });
});

describe('publishing without permission', () => {
  it('refuses a reviewer who was never granted it', async () => {
    const people = await actors();
    const id = await approvedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.publisher)
      .expect(403);
    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.publisher)
      .send({ scheduledAt: isoIn(DAY) })
      .expect(403);
    await request(app).get('/api/reviews/publishable').set('Cookie', people.publisher).expect(403);

    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
  });

  it('refuses authors, including on their own approved article', async () => {
    const people = await actors();
    const id = await approvedArticle(people);

    await request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.author).expect(403);
    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.author)
      .send({ scheduledAt: isoIn(DAY) })
      .expect(403);
    await request(app).post(`/api/articles/${id}/publish`).expect(401);

    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
  });

  it('ignores a stale grant flag on an account that is no longer a reviewer', async () => {
    const people = await actors();
    const id = await approvedArticle(people);
    // Simulate a flag that outlived the role through some out-of-band write.
    await UserModel.updateOne(
      { email: AUTHOR.email },
      { $set: { 'publishing.canPublish': true } },
    ).exec();

    await request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.author).expect(403);
  });

  it('takes effect immediately when revoked, without signing the reviewer out', async () => {
    const people = await actors();
    const first = await approvedArticle(people);
    const second = await approvedArticle(people);
    await setPublishing(people.admin, PUBLISHER.email, true, 200);

    await request(app)
      .post(`/api/articles/${first}/publish`)
      .set('Cookie', people.publisher)
      .expect(200);

    await setPublishing(people.admin, PUBLISHER.email, false, 200);

    // Same session cookie, very next request.
    await request(app)
      .post(`/api/articles/${second}/publish`)
      .set('Cookie', people.publisher)
      .expect(403);
    expect((await ArticleModel.findById(second).exec())?.status).toBe('APPROVED');

    // Still signed in and still a reviewer.
    const me = await request(app).get('/api/auth/me').set('Cookie', people.publisher).expect(200);
    expect(me.body.data.user.role).toBe('REVIEWER');
    expect(me.body.data.user.permissions.canPublish).toBe(false);
    await request(app).get('/api/reviews/available').set('Cookie', people.publisher).expect(200);
  });
});

// ---------------------------------------------------------------------------
// Scheduled publications and revocation (docs/SECURITY.md §6.3)
// ---------------------------------------------------------------------------

describe('scheduled publications when publishing authority ends', () => {
  /** A reviewer-created schedule, optionally already due. */
  async function reviewerSchedule(people: Actors, due = false): Promise<string> {
    const id = await approvedArticle(people);
    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.publisher)
      .send({ scheduledAt: isoIn(DAY) })
      .expect(200);
    if (due) await makeDue(id);
    return id;
  }

  async function makeDue(id: string): Promise<void> {
    await ArticleModel.updateOne(
      { _id: id },
      { $set: { 'publication.scheduledAt': new Date(Date.now() - 1000) } },
    ).exec();
  }

  async function audits(action: string, targetId: string) {
    return AuditLogModel.find({ action, targetId }).lean().exec();
  }

  it('withdraws a reviewer’s pending schedule when the permission is revoked', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true);
    const id = await reviewerSchedule(people);

    await setPublishing(people.admin, PUBLISHER.email, false);

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.status).toBe('APPROVED');
    expect(stored?.publication?.scheduledAt ?? null).toBeNull();
    expect(stored?.publication?.scheduledBy ?? null).toBeNull();

    const [cancel] = await audits('ARTICLE_SCHEDULE_CANCELLED', id);
    expect(cancel?.actorId.toString()).toBe(await userId(ADMIN.email));
    expect(cancel?.metadata).toMatchObject({
      cancelledByRole: 'ADMIN',
      reason: 'PUBLISHING_PERMISSION_REVOKED',
      scheduledBy: await userId(PUBLISHER.email),
    });
    expect(typeof cancel?.metadata?.['cancelledScheduledAt']).toBe('string');

    const revoke = await AuditLogModel.findOne({ action: 'PUBLISHING_PERMISSION_REVOKED' })
      .lean()
      .exec();
    expect(revoke?.metadata).toMatchObject({ withdrawnSchedules: [id] });

    // History is kept: the original scheduling decision is still on record.
    expect(await audits('ARTICLE_SCHEDULED', id)).toHaveLength(1);
  });

  it('never publishes a withdrawn schedule, even once its time has passed', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true);
    const id = await reviewerSchedule(people, true);

    await setPublishing(people.admin, PUBLISHER.email, false);
    const tick = await publishScheduledArticles();

    expect(tick).toMatchObject({ due: 0, published: 0 });
    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
    expect(await audits('ARTICLE_PUBLISHED', id)).toHaveLength(0);
  });

  it('leaves the article approved so an administrator can schedule it again', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true);
    const id = await reviewerSchedule(people);
    await setPublishing(people.admin, PUBLISHER.email, false);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(DAY) })
      .expect(200);
    await makeDue(id);

    expect(await publishScheduledArticles()).toMatchObject({ published: 1, cancelled: 0 });
    expect((await ArticleModel.findById(id).exec())?.status).toBe('PUBLISHED');
  });

  it('does not touch administrator schedules or schedules an administrator took over', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true);

    const adminScheduled = await approvedArticle(people);
    await request(app)
      .post(`/api/articles/${adminScheduled}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(DAY) })
      .expect(200);

    // Scheduled by the reviewer, then rescheduled by the administrator.
    const takenOver = await reviewerSchedule(people);
    await request(app)
      .post(`/api/articles/${takenOver}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(2 * DAY) })
      .expect(200);

    await setPublishing(people.admin, PUBLISHER.email, false);

    for (const id of [adminScheduled, takenOver]) {
      const stored = await ArticleModel.findById(id).exec();
      expect(stored?.status).toBe('SCHEDULED');
      expect(stored?.publication?.scheduledBy?.toString()).toBe(await userId(ADMIN.email));
    }
    expect(await AuditLogModel.countDocuments({ action: 'ARTICLE_SCHEDULE_CANCELLED' })).toBe(0);

    // Both still publish when due.
    await makeDue(adminScheduled);
    await makeDue(takenOver);
    expect(await publishScheduledArticles()).toMatchObject({ published: 2, cancelled: 0 });
  });

  it('withdraws schedules when the reviewer role is revoked or the account archived', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true);
    const first = await reviewerSchedule(people);

    await request(app)
      .patch(`/api/admin/users/${await userId(PUBLISHER.email)}/reviewer`)
      .set('Cookie', people.admin)
      .send({ reviewer: false })
      .expect(200);
    expect((await ArticleModel.findById(first).exec())?.status).toBe('APPROVED');
    expect((await audits('ARTICLE_SCHEDULE_CANCELLED', first))[0]?.metadata).toMatchObject({
      reason: 'REVIEWER_ROLE_REVOKED',
    });
    const roleAudit = await AuditLogModel.findOne({ action: 'REVIEWER_REVOKED' }).lean().exec();
    expect(roleAudit?.metadata).toMatchObject({ withdrawnSchedules: [first] });

    // Archive: a second reviewer with the grant and a pending schedule.
    await setPublishing(people.admin, REVIEWER.email, true);
    const second = await approvedArticle(people);
    await request(app)
      .post(`/api/articles/${second}/schedule`)
      .set('Cookie', people.reviewer)
      .send({ scheduledAt: isoIn(DAY) })
      .expect(200);

    await request(app)
      .patch(`/api/admin/users/${await userId(REVIEWER.email)}/status`)
      .set('Cookie', people.admin)
      .send({ status: 'ARCHIVED' })
      .expect(200);
    expect((await ArticleModel.findById(second).exec())?.status).toBe('APPROVED');
    expect((await audits('ARTICLE_SCHEDULE_CANCELLED', second))[0]?.metadata).toMatchObject({
      reason: 'ACCOUNT_ARCHIVED',
    });
    const archiveAudit = await AuditLogModel.findOne({ action: 'USER_ARCHIVED' }).lean().exec();
    expect(archiveAudit?.metadata).toMatchObject({ withdrawnSchedules: [second] });
  });

  it('re-checks authority at publication time and holds back an unauthorized schedule', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true);
    const id = await reviewerSchedule(people, true);

    // The permission disappears without going through revocation — an
    // out-of-band write, or a schedule left over from before this rule.
    await UserModel.updateOne(
      { email: PUBLISHER.email },
      { $set: { 'publishing.canPublish': false } },
    ).exec();

    const tick = await publishScheduledArticles();
    expect(tick).toMatchObject({ due: 1, published: 0, cancelled: 1, failed: 0 });

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.status).toBe('APPROVED');
    expect(await audits('ARTICLE_PUBLISHED', id)).toHaveLength(0);

    const [cancel] = await audits('ARTICLE_SCHEDULE_CANCELLED', id);
    expect(cancel?.actorId.toString()).toBe(await userId(PUBLISHER.email));
    expect(cancel?.metadata).toMatchObject({
      cancelledByRole: 'SCHEDULER',
      reason: 'PUBLISHING_PERMISSION_NOT_HELD',
    });

    // Idempotent: nothing left to do on the next tick.
    expect(await publishScheduledArticles()).toMatchObject({ due: 0, cancelled: 0 });
  });

  it('still publishes a due schedule whose reviewer keeps the permission', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true);
    const id = await reviewerSchedule(people, true);

    expect(await publishScheduledArticles()).toMatchObject({ published: 1, cancelled: 0 });
    expect((await ArticleModel.findById(id).exec())?.status).toBe('PUBLISHED');
    const [published] = await audits('ARTICLE_PUBLISHED', id);
    expect(published?.metadata).toMatchObject({ publishedBy: 'SCHEDULER' });
  });

  it('closes the window between a scheduler read and a revocation', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true);
    const id = await reviewerSchedule(people, true);

    // The scheduler has read the due article — and so has its permission
    // check, which still passes — when the revocation lands.
    const [snapshot] = await articleRepository.findDueScheduled(new Date(), 10);
    expect(snapshot?.id).toBe(id);
    await setPublishing(people.admin, PUBLISHER.email, false);

    // Its write, carried out on the stale snapshot, now matches nothing…
    const late = await articleRepository.publishDueScheduled({
      articleId: snapshot!._id,
      scheduledBy: snapshot!.publication!.scheduledBy ?? null,
      now: new Date(),
    });
    expect(late).toBeNull();
    // …and the full path, re-checking authority, reports nothing published.
    expect(await publishDueArticle(snapshot!, new Date())).toBe('skipped');

    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
    expect(await audits('ARTICLE_PUBLISHED', id)).toHaveLength(0);
    expect(await audits('ARTICLE_SCHEDULE_CANCELLED', id)).toHaveLength(1);
  });

  it('resolves a revocation racing a scheduler tick to exactly one outcome', async () => {
    const people = await actors();

    for (let round = 0; round < 5; round += 1) {
      await setPublishing(people.admin, PUBLISHER.email, true);
      const id = await reviewerSchedule(people, true);

      await Promise.all([
        setPublishing(people.admin, PUBLISHER.email, false),
        publishScheduledArticles(),
        publishScheduledArticles(),
      ]);

      const status = (await ArticleModel.findById(id).exec())?.status;
      const published = await audits('ARTICLE_PUBLISHED', id);
      const cancelled = await audits('ARTICLE_SCHEDULE_CANCELLED', id);

      // Either it went out before the revocation took hold, or it was
      // withdrawn — never both, never twice, never left scheduled.
      if (status === 'PUBLISHED') {
        expect(published).toHaveLength(1);
        expect(cancelled).toHaveLength(0);
      } else {
        expect(status).toBe('APPROVED');
        expect(published).toHaveLength(0);
        expect(cancelled).toHaveLength(1);
      }
    }
  });

  it('cannot publish an article that is not scheduled, whatever its stale schedule says', async () => {
    const people = await actors();
    await setPublishing(people.admin, PUBLISHER.email, true);
    const id = await approvedArticle(people);

    // An approved article carrying leftover schedule fields: not SCHEDULED,
    // so the scheduler must not publish it.
    await ArticleModel.updateOne(
      { _id: id },
      {
        $set: {
          'publication.scheduledAt': new Date(Date.now() - 1000),
          'publication.scheduledBy': await userId(PUBLISHER.email),
        },
      },
    ).exec();

    expect(await publishScheduledArticles()).toMatchObject({ due: 0, published: 0 });
    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
  });
});
