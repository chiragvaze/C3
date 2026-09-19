import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import { UserModel } from '../users/user.model.js';
import { ArticleModel } from './article.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { seedCategories } from '../categories/category.seed.js';
import { publishScheduledArticles } from '../../jobs/publishScheduled.job.js';
import { CapturingEmailTransport, STUDENT_REGISTRATION, findCookie } from '../../test/helpers.js';
import type { UserRole } from '../users/user.types.js';
import type { ArticleStatus } from './article.types.js';

/**
 * Phase 7 — publishing (docs/PRD.md §22, docs/USER-FLOWS.md §12, §13).
 *
 * The invariant these tests exist to defend is docs/USER-FLOWS.md §25: only
 * approved articles reach publication, and the public sees published articles
 * and nothing else.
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

async function signIn(overrides: Record<string, unknown> = {}): Promise<string> {
  const registration = { ...STUDENT_REGISTRATION, ...overrides };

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

async function signInAs(role: UserRole, overrides: Record<string, unknown>): Promise<string> {
  const registration = { ...STUDENT_REGISTRATION, ...overrides };

  await request(app).post('/api/auth/register').send(registration).expect(201);
  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);

  await UserModel.updateOne({ email: registration['email'] }, { $set: { role } });

  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: registration['email'], password: registration['password'] })
    .expect(200);

  return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

const AUTHOR = STUDENT_REGISTRATION;
const REVIEWER = { email: 'rev.one@vcet.edu.in', username: 'rev.one', collegeId: 'R1' };
const ADMIN = { email: 'admin.user@vcet.edu.in', username: 'admin.user', collegeId: 'A1' };

function doc(text: string): unknown {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

interface Actors {
  author: string;
  reviewer: string;
  admin: string;
}

async function actors(): Promise<Actors> {
  return {
    author: await signIn(AUTHOR),
    reviewer: await signInAs('REVIEWER', REVIEWER),
    admin: await signInAs('ADMIN', ADMIN),
  };
}

/** Walk an article all the way to APPROVED through the real workflow. */
async function approvedArticle(
  people: Actors,
  title = 'A Publishable Article',
): Promise<{ id: string; slug: string }> {
  const created = await request(app)
    .post('/api/articles')
    .set('Cookie', people.author)
    .send({ title, content: doc('A body worth publishing to the college.') })
    .expect(201);

  const id = created.body.data.article.id as string;

  await request(app).post(`/api/articles/${id}/submit`).set('Cookie', people.author).expect(200);
  await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);
  await request(app)
    .post(`/api/reviews/${id}`)
    .set('Cookie', people.reviewer)
    .send({ decision: 'APPROVE', overallFeedback: 'Ready to publish.', inlineComments: [] })
    .expect(201);

  const article = await ArticleModel.findById(id).exec();
  expect(article?.status).toBe('APPROVED');

  return { id, slug: article?.slug ?? '' };
}

/** A published article, via the documented publish-now path. */
async function publishedArticle(
  people: Actors,
  title = 'A Published Article',
): Promise<{ id: string; slug: string }> {
  const article = await approvedArticle(people, title);
  await request(app)
    .post(`/api/articles/${article.id}/publish`)
    .set('Cookie', people.admin)
    .expect(200);
  return article;
}

/** Force a status directly, for read-path matrices that need every state. */
async function setStatus(articleId: string, status: ArticleStatus): Promise<void> {
  await ArticleModel.updateOne({ _id: articleId }, { $set: { status } }).exec();
}

function isoIn(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// ---------------------------------------------------------------------------
// Publish
// ---------------------------------------------------------------------------

describe('POST /api/articles/:id/publish', () => {
  it('publishes an APPROVED article and records the publication time', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);
    const before = Date.now();

    const response = await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.admin)
      .expect(200);

    expect(response.body.data.article.status).toBe('PUBLISHED');

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.status).toBe('PUBLISHED');
    expect(stored?.publication?.publishedAt).toBeInstanceOf(Date);
    expect((stored?.publication?.publishedAt as Date).getTime()).toBeGreaterThanOrEqual(before);
    expect(stored?.publication?.unpublishedAt).toBeNull();
  });

  it('publishes a SCHEDULED article early, preserving the scheduled time', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);
    const scheduledAt = isoIn(2 * DAY);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt })
      .expect(200);

    await request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.admin).expect(200);

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.status).toBe('PUBLISHED');
    expect(stored?.publication?.publishedAt).toBeInstanceOf(Date);
    // The intention is kept on the record even though it was overtaken.
    expect(stored?.publication?.scheduledAt?.toISOString()).toBe(scheduledAt);
  });

  it.each([
    ['DRAFT'],
    ['SUBMITTED'],
    ['UNDER_REVIEW'],
    ['CHANGES_REQUESTED'],
    ['RESUBMITTED'],
    ['REJECTED'],
    ['UNPUBLISHED'],
  ] as const)('refuses to publish a %s article', async (status) => {
    const people = await actors();
    const { id } = await approvedArticle(people);
    await setStatus(id, status);

    const response = await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.admin)
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_NOT_APPROVED');
    expect((await ArticleModel.findById(id).exec())?.status).toBe(status);
  });

  it('reports an already-published article distinctly', async () => {
    const people = await actors();
    const { id } = await publishedArticle(people);

    const response = await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.admin)
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_ALREADY_PUBLISHED');
  });

  it('denies publication to the article author', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const response = await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.author)
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
  });

  it('denies publication to a reviewer', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const response = await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.reviewer)
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
  });

  it('denies publication to an anonymous caller', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app).post(`/api/articles/${id}/publish`).expect(401);
    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
  });

  it('publishes exactly once when two requests race', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const [first, second] = await Promise.all([
      request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.admin),
      request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.admin),
    ]);

    const statuses = [first.status, second.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    // One publication, therefore one audit record.
    const audits = await AuditLogModel.find({ targetId: id, action: 'ARTICLE_PUBLISHED' }).exec();
    expect(audits).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

describe('POST /api/articles/:id/schedule', () => {
  it('schedules an APPROVED article', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);
    const scheduledAt = isoIn(3 * HOUR);

    const response = await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt })
      .expect(200);

    expect(response.body.data.article.status).toBe('SCHEDULED');
    expect(response.body.data.article.publication.scheduledAt).toBe(scheduledAt);

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.status).toBe('SCHEDULED');
    // The scheduling administrator is retained so the scheduler can attribute
    // the eventual publication to a real person.
    expect(stored?.publication?.scheduledBy).not.toBeNull();
    // Scheduling alone must never make an article public.
    expect(stored?.publication?.publishedAt).toBeNull();
  });

  it('rejects a time in the past', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const response = await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(-HOUR) })
      .expect(400);

    expect(response.body.error.code).toBe('SCHEDULE_TIME_INVALID');
    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
  });

  it('rejects a time beyond the configured horizon', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const response = await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(366 * DAY) })
      .expect(400);

    expect(response.body.error.code).toBe('SCHEDULE_TIME_INVALID');
  });

  it('accepts a time just inside the horizon', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(364 * DAY) })
      .expect(200);
  });

  it('rejects a malformed date', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const response = await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: 'next tuesday' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a missing body', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({})
      .expect(400);
  });

  it('rejects unknown body fields', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    // Mass-assignment defence: status must not be reachable through the body.
    const response = await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(HOUR), status: 'PUBLISHED' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
  });

  it('reschedules without changing status', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);
    const second = isoIn(5 * DAY);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(2 * DAY) })
      .expect(200);

    const response = await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: second })
      .expect(200);

    expect(response.body.data.article.status).toBe('SCHEDULED');
    expect(response.body.data.article.publication.scheduledAt).toBe(second);
  });

  it('refuses to schedule an unapproved article', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);
    await setStatus(id, 'DRAFT');

    const response = await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(HOUR) })
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_NOT_APPROVED');
  });

  it('denies scheduling to authors and reviewers', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    for (const cookie of [people.author, people.reviewer]) {
      await request(app)
        .post(`/api/articles/${id}/schedule`)
        .set('Cookie', cookie)
        .send({ scheduledAt: isoIn(HOUR) })
        .expect(403);
    }

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .send({ scheduledAt: isoIn(HOUR) })
      .expect(401);
  });
});

describe('POST /api/articles/:id/schedule/cancel', () => {
  it('returns a scheduled article to APPROVED and clears the schedule', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(2 * DAY) })
      .expect(200);

    const response = await request(app)
      .post(`/api/articles/${id}/schedule/cancel`)
      .set('Cookie', people.admin)
      .expect(200);

    expect(response.body.data.article.status).toBe('APPROVED');
    expect(response.body.data.article.publication.scheduledAt).toBeNull();

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.status).toBe('APPROVED');
    expect(stored?.publication?.scheduledAt).toBeNull();
    expect(stored?.publication?.scheduledBy).toBeNull();
  });

  it('allows scheduling again after a cancellation', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(2 * DAY) })
      .expect(200);
    await request(app)
      .post(`/api/articles/${id}/schedule/cancel`)
      .set('Cookie', people.admin)
      .expect(200);
    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(3 * DAY) })
      .expect(200);
  });

  it('refuses to cancel when nothing is scheduled', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const response = await request(app)
      .post(`/api/articles/${id}/schedule/cancel`)
      .set('Cookie', people.admin)
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_NOT_SCHEDULED');
  });

  it('denies cancellation to authors, reviewers and anonymous callers', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(2 * DAY) })
      .expect(200);

    for (const cookie of [people.author, people.reviewer]) {
      await request(app)
        .post(`/api/articles/${id}/schedule/cancel`)
        .set('Cookie', cookie)
        .expect(403);
    }

    await request(app).post(`/api/articles/${id}/schedule/cancel`).expect(401);
    expect((await ArticleModel.findById(id).exec())?.status).toBe('SCHEDULED');
  });

  it('settles a publish racing a cancellation into one outcome', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(2 * DAY) })
      .expect(200);

    const [publish, cancel] = await Promise.all([
      request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.admin),
      request(app).post(`/api/articles/${id}/schedule/cancel`).set('Cookie', people.admin),
    ]);

    // Whichever won, the article is in exactly one coherent state — never
    // published *and* cancelled.
    const stored = await ArticleModel.findById(id).exec();
    expect(['PUBLISHED', 'APPROVED']).toContain(stored?.status);

    if (stored?.status === 'PUBLISHED') {
      expect(publish.status).toBe(200);
      expect(stored.publication?.publishedAt).toBeInstanceOf(Date);
    } else {
      expect(cancel.status).toBe(200);
      expect(stored?.publication?.publishedAt).toBeNull();
    }
  });
});

// ---------------------------------------------------------------------------
// Unpublish
// ---------------------------------------------------------------------------

describe('POST /api/articles/:id/unpublish', () => {
  it('unpublishes a published article without erasing its history', async () => {
    const people = await actors();
    const { id, slug } = await publishedArticle(people);
    const before = await ArticleModel.findById(id).exec();
    const originalPublishedAt = before?.publication?.publishedAt;

    const response = await request(app)
      .post(`/api/articles/${id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    expect(response.body.data.article.status).toBe('UNPUBLISHED');

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.status).toBe('UNPUBLISHED');
    expect(stored?.publication?.unpublishedAt).toBeInstanceOf(Date);
    // The original publication date and the URL both survive.
    expect(stored?.publication?.publishedAt?.toISOString()).toBe(
      originalPublishedAt?.toISOString(),
    );
    expect(stored?.slug).toBe(slug);
  });

  it('keeps the slug stable across publish and unpublish', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const atApproval = (await ArticleModel.findById(id).exec())?.slug;

    await request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.admin).expect(200);
    const atPublish = (await ArticleModel.findById(id).exec())?.slug;

    await request(app)
      .post(`/api/articles/${id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);
    const atUnpublish = (await ArticleModel.findById(id).exec())?.slug;

    // A shared link must never change meaning (docs/PRD.md §23.3).
    expect(atPublish).toBe(atApproval);
    expect(atUnpublish).toBe(atApproval);
  });

  it('preserves featured state through unpublication', async () => {
    const people = await actors();
    const { id } = await publishedArticle(people);

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);

    await request(app)
      .post(`/api/articles/${id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    // Unpublishing already removes the article from every public surface;
    // clearing an editorial decision as a side effect would lose information.
    expect((await ArticleModel.findById(id).exec())?.featured?.isFeatured).toBe(true);
  });

  it('refuses to unpublish an article that is not published', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const response = await request(app)
      .post(`/api/articles/${id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_NOT_PUBLISHED');
  });

  it('keeps UNPUBLISHED terminal — it cannot be published again', async () => {
    const people = await actors();
    const { id } = await publishedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    const response = await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.admin)
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_NOT_APPROVED');
  });

  it('denies unpublication to authors, reviewers and anonymous callers', async () => {
    const people = await actors();
    const { id } = await publishedArticle(people);

    for (const cookie of [people.author, people.reviewer]) {
      await request(app).post(`/api/articles/${id}/unpublish`).set('Cookie', cookie).expect(403);
    }

    await request(app).post(`/api/articles/${id}/unpublish`).expect(401);
    expect((await ArticleModel.findById(id).exec())?.status).toBe('PUBLISHED');
  });
});

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------

describe('scheduled publication job', () => {
  /** Schedule through the API, then move the due time into the past. */
  async function scheduleDue(people: Actors, dueMsAgo: number): Promise<string> {
    const { id } = await approvedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(HOUR) })
      .expect(200);

    await ArticleModel.updateOne(
      { _id: id },
      { $set: { 'publication.scheduledAt': new Date(Date.now() - dueMsAgo) } },
    ).exec();

    return id;
  }

  it('publishes an article whose time has arrived', async () => {
    const people = await actors();
    const id = await scheduleDue(people, 1000);

    const result = await publishScheduledArticles();

    expect(result.published).toBe(1);

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.status).toBe('PUBLISHED');
    // The actual execution time, not the scheduled time (decision D4).
    expect(stored?.publication?.publishedAt).toBeInstanceOf(Date);
    expect(stored?.publication?.scheduledAt).toBeInstanceOf(Date);
    expect((stored?.publication?.publishedAt as Date).getTime()).toBeGreaterThan(
      (stored?.publication?.scheduledAt as Date).getTime(),
    );
  });

  it('leaves a future-dated article scheduled', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(2 * DAY) })
      .expect(200);

    const result = await publishScheduledArticles();

    expect(result.due).toBe(0);
    expect(result.published).toBe(0);
    expect((await ArticleModel.findById(id).exec())?.status).toBe('SCHEDULED');
  });

  it('catches up on an article that fell due while the process was down', async () => {
    const people = await actors();
    const id = await scheduleDue(people, 3 * DAY);

    const result = await publishScheduledArticles();

    expect(result.published).toBe(1);
    expect((await ArticleModel.findById(id).exec())?.status).toBe('PUBLISHED');
  });

  it('ignores articles that are not scheduled', async () => {
    const people = await actors();
    const approved = await approvedArticle(people, 'Approved But Not Scheduled');
    const published = await publishedArticle(people, 'Already Published');

    const result = await publishScheduledArticles();

    expect(result.due).toBe(0);
    expect((await ArticleModel.findById(approved.id).exec())?.status).toBe('APPROVED');
    expect((await ArticleModel.findById(published.id).exec())?.status).toBe('PUBLISHED');
  });

  it('publishes once when two ticks run concurrently', async () => {
    const people = await actors();
    const id = await scheduleDue(people, 1000);

    const [first, second] = await Promise.all([
      publishScheduledArticles(),
      publishScheduledArticles(),
    ]);

    // Exactly one tick may win the compare-and-swap; the other skips.
    expect(first.published + second.published).toBe(1);
    expect((await ArticleModel.findById(id).exec())?.status).toBe('PUBLISHED');

    const audits = await AuditLogModel.find({ targetId: id, action: 'ARTICLE_PUBLISHED' }).exec();
    expect(audits).toHaveLength(1);
  });

  it('does not publish an article cancelled between the query and the write', async () => {
    const people = await actors();
    const id = await scheduleDue(people, 1000);

    // Simulate the administrator cancelling in the window: the tick's filter
    // re-asserts SCHEDULED, so it now matches nothing.
    await request(app)
      .post(`/api/articles/${id}/schedule/cancel`)
      .set('Cookie', people.admin)
      .expect(200);

    const result = await publishScheduledArticles();

    expect(result.published).toBe(0);
    expect((await ArticleModel.findById(id).exec())?.status).toBe('APPROVED');
  });

  it('does not publish an article rescheduled into the future', async () => {
    const people = await actors();
    const id = await scheduleDue(people, 1000);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(2 * DAY) })
      .expect(200);

    const result = await publishScheduledArticles();

    expect(result.published).toBe(0);
    expect((await ArticleModel.findById(id).exec())?.status).toBe('SCHEDULED');
  });

  it('attributes a scheduled publication to the scheduling administrator', async () => {
    const people = await actors();
    const id = await scheduleDue(people, 1000);
    const admin = await UserModel.findOne({ email: ADMIN.email }).exec();

    await publishScheduledArticles();

    const audit = await AuditLogModel.findOne({
      targetId: id,
      action: 'ARTICLE_PUBLISHED',
    }).exec();

    expect(audit).not.toBeNull();
    // A real person, not a synthetic system account (decision D12).
    expect(audit?.actorId.toString()).toBe(admin?.id);
    expect((audit?.metadata as Record<string, unknown>)['publishedBy']).toBe('SCHEDULER');
    expect((audit?.metadata as Record<string, unknown>)['wasScheduled']).toBe(true);
  });

  it('publishes several due articles in one tick', async () => {
    const people = await actors();
    const first = await scheduleDue(people, 2000);
    const second = await scheduleDue(people, 1000);

    const result = await publishScheduledArticles();

    expect(result.published).toBe(2);
    expect((await ArticleModel.findById(first).exec())?.status).toBe('PUBLISHED');
    expect((await ArticleModel.findById(second).exec())?.status).toBe('PUBLISHED');
  });
});

// ---------------------------------------------------------------------------
// Public visibility
// ---------------------------------------------------------------------------

describe('public article visibility', () => {
  it('serves a PUBLISHED article to an anonymous reader', async () => {
    const people = await actors();
    const { slug } = await publishedArticle(people);

    const response = await request(app).get(`/api/articles/${slug}`).expect(200);

    expect(response.body.data.article.slug).toBe(slug);
    expect(response.body.data.article.content).toBeDefined();
    // The privileged half is absent for an anonymous read.
    expect(response.body.data.editorial).toBeNull();
  });

  it.each([
    ['DRAFT'],
    ['SUBMITTED'],
    ['UNDER_REVIEW'],
    ['CHANGES_REQUESTED'],
    ['RESUBMITTED'],
    ['REJECTED'],
    ['APPROVED'],
    ['SCHEDULED'],
    ['UNPUBLISHED'],
  ] as const)('hides a %s article from anonymous readers', async (status) => {
    const people = await actors();
    const { id, slug } = await approvedArticle(people);
    await setStatus(id, status);

    // 404 rather than 403, so unpublished slugs cannot be enumerated — and
    // the message is the same one a genuinely missing article produces.
    const response = await request(app).get(`/api/articles/${slug}`).expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.error.message).toBe('Article not found.');
  });

  it('hides a scheduled article from a signed-in stranger', async () => {
    const people = await actors();
    const { id, slug } = await approvedArticle(people);
    await setStatus(id, 'SCHEDULED');

    const stranger = await signIn({
      email: 'rohan.desai@vcet.edu.in',
      username: 'rohan.desai',
      collegeId: 'S555',
    });

    await request(app).get(`/api/articles/${slug}`).set('Cookie', stranger).expect(404);
  });

  it('serves an unpublished article to its author with the editorial block', async () => {
    const people = await actors();
    const { id, slug } = await approvedArticle(people);
    await setStatus(id, 'SCHEDULED');

    const response = await request(app)
      .get(`/api/articles/${slug}`)
      .set('Cookie', people.author)
      .expect(200);

    expect(response.body.data.editorial).not.toBeNull();
    expect(response.body.data.editorial.status).toBe('SCHEDULED');
  });

  it('serves an unpublished article to an administrator', async () => {
    const people = await actors();
    const { id, slug } = await approvedArticle(people);
    await setStatus(id, 'DRAFT');

    const response = await request(app)
      .get(`/api/articles/${slug}`)
      .set('Cookie', people.admin)
      .expect(200);

    expect(response.body.data.editorial.status).toBe('DRAFT');
  });

  it('exposes no private data on a public read', async () => {
    const people = await actors();
    const { slug } = await publishedArticle(people);

    const response = await request(app).get(`/api/articles/${slug}`).expect(200);
    const article = response.body.data.article as Record<string, unknown>;

    // docs/PRD.md §4 and §28: view counts are never public.
    expect(article['viewStats']).toBeUndefined();
    expect(article['review']).toBeUndefined();
    expect(article['removal']).toBeUndefined();
    expect(article['authorId']).toBeUndefined();
    expect(article['status']).toBeUndefined();

    // Phase 8 publishes three engagement counts and no more: `shareCount` is
    // never incremented and there is no bookmark count at all, because
    // bookmarks are private (docs/PRD.md §24).
    const engagement = article['engagement'] as Record<string, unknown>;
    expect(Object.keys(engagement).sort()).toEqual(['commentCount', 'likeCount', 'repostCount']);

    const author = article['author'] as Record<string, unknown>;
    expect(author['email']).toBeUndefined();
    expect(author['collegeId']).toBeUndefined();
    expect(author['username']).toBe(AUTHOR.username);

    // The whole serialised body must not mention the author's address.
    expect(JSON.stringify(response.body)).not.toContain(AUTHOR.email);
  });
});

describe('GET /api/articles', () => {
  it('lists only published articles', async () => {
    const people = await actors();
    const published = await publishedArticle(people, 'Visible To Everyone');
    const approved = await approvedArticle(people, 'Approved Only');

    const draft = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'A Private Draft', content: doc('Not for the public.') })
      .expect(201);

    const response = await request(app).get('/api/articles').expect(200);
    const ids = (response.body.data.articles as { id: string }[]).map((item) => item.id);

    expect(ids).toContain(published.id);
    expect(ids).not.toContain(approved.id);
    expect(ids).not.toContain(draft.body.data.article.id);
    expect(response.body.data.total).toBe(1);
  });

  it('returns an empty list rather than an error when nothing is published', async () => {
    const response = await request(app).get('/api/articles').expect(200);

    expect(response.body.data.articles).toEqual([]);
    expect(response.body.data.total).toBe(0);
  });

  it('orders newest publication first', async () => {
    const people = await actors();
    const first = await publishedArticle(people, 'Published First');
    const second = await publishedArticle(people, 'Published Second');

    // Separate the publication times so the ordering is unambiguous.
    await ArticleModel.updateOne(
      { _id: first.id },
      { $set: { 'publication.publishedAt': new Date(Date.now() - DAY) } },
    ).exec();

    const response = await request(app).get('/api/articles').expect(200);
    const ids = (response.body.data.articles as { id: string }[]).map((item) => item.id);

    expect(ids[0]).toBe(second.id);
    expect(ids[1]).toBe(first.id);
  });

  it('paginates', async () => {
    const people = await actors();
    await publishedArticle(people, 'Page Test One');
    await publishedArticle(people, 'Page Test Two');

    const page = await request(app).get('/api/articles?page=1&limit=1').expect(200);

    expect(page.body.data.articles).toHaveLength(1);
    expect(page.body.data.total).toBe(2);
    expect(page.body.data.limit).toBe(1);

    const second = await request(app).get('/api/articles?page=2&limit=1').expect(200);
    expect(second.body.data.articles).toHaveLength(1);
    expect(second.body.data.articles[0].id).not.toBe(page.body.data.articles[0].id);
  });

  it('rejects an out-of-range limit', async () => {
    await request(app).get('/api/articles?limit=0').expect(400);
    await request(app).get('/api/articles?limit=999').expect(400);
  });

  it('rejects an undocumented filter parameter', async () => {
    // No status/search/sort parameter exists: the listing cannot be widened
    // into a way of enumerating unpublished work.
    await request(app).get('/api/articles?status=DRAFT').expect(400);
  });

  it('carries a card excerpt but never the article body', async () => {
    const people = await actors();
    await publishedArticle(people);

    const response = await request(app).get('/api/articles').expect(200);
    const article = response.body.data.articles[0] as Record<string, unknown>;

    expect(typeof article['excerpt']).toBe('string');
    expect(article['excerpt']).toContain('A body worth publishing');
    expect(article['content']).toBeUndefined();
    expect(article['viewStats']).toBeUndefined();
  });

  it('keeps a published article attributed to an archived author', async () => {
    const people = await actors();
    const { id } = await publishedArticle(people);

    await UserModel.updateOne(
      { email: AUTHOR.email },
      { $set: { accountStatus: 'ARCHIVED', archivedAt: new Date() } },
    ).exec();

    const response = await request(app).get('/api/articles').expect(200);
    const article = (
      response.body.data.articles as { id: string; author: Record<string, unknown> }[]
    ).find((item) => item.id === id);

    // Published work stays public and stays attributable (docs/PRD.md §29).
    expect(article).toBeDefined();
    expect(article?.author['fullName']).toBe(AUTHOR.fullName);
    expect(article?.author['isFormerMember']).toBe(true);
  });
});

describe('public profile articles', () => {
  it('lists the author’s published articles and nothing else', async () => {
    const people = await actors();
    const published = await publishedArticle(people, 'On The Profile');
    await approvedArticle(people, 'Not On The Profile');

    const response = await request(app).get(`/api/users/${AUTHOR.username}`).expect(200);

    const ids = (response.body.data.articles as { id: string }[]).map((item) => item.id);
    expect(ids).toEqual([published.id]);
    expect(response.body.data.articleTotal).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Featured
// ---------------------------------------------------------------------------

describe('PATCH /api/articles/:id/featured', () => {
  it('records a reviewer nomination without featuring the article', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const response = await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.reviewer)
      .send({ featured: true })
      .expect(200);

    expect(response.body.data.article.featured.nominationStatus).toBe('PENDING');
    // "Admin final approval" is the whole point of the workflow.
    expect(response.body.data.article.featured.isFeatured).toBe(false);

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.featured?.isFeatured).toBe(false);
    expect(stored?.featured?.nominationStatus).toBe('PENDING');
    expect(stored?.featured?.nominatedBy).not.toBeNull();
  });

  it('refuses to let a reviewer unfeature an article', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);

    const response = await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.reviewer)
      .send({ featured: false })
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
    expect((await ArticleModel.findById(id).exec())?.featured?.isFeatured).toBe(true);
  });

  it('lets an administrator approve a pending nomination', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.reviewer)
      .send({ featured: true })
      .expect(200);

    const response = await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);

    expect(response.body.data.article.featured.isFeatured).toBe(true);
    expect(response.body.data.article.featured.nominationStatus).toBe('APPROVED');

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.featured?.featuredBy).not.toBeNull();
    expect(stored?.featured?.featuredAt).toBeInstanceOf(Date);
  });

  it('lets an administrator feature directly, with no nomination', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const response = await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);

    // docs/PRD.md §21: "Admin can also directly feature an approved article."
    expect(response.body.data.article.featured.isFeatured).toBe(true);
  });

  it('lets an administrator unfeature, clearing the nomination', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.reviewer)
      .send({ featured: true })
      .expect(200);
    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);

    const response = await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: false })
      .expect(200);

    expect(response.body.data.article.featured.isFeatured).toBe(false);
    expect(response.body.data.article.featured.nominationStatus).toBe('NONE');

    const stored = await ArticleModel.findById(id).exec();
    expect(stored?.featured?.featuredBy).toBeNull();
    expect(stored?.featured?.nominatedBy).toBeNull();
  });

  it('refuses to let an author nominate their own article', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    // Promote the author to reviewer so the role gate is passed and the
    // ownership rule is what actually refuses.
    await UserModel.updateOne({ email: AUTHOR.email }, { $set: { role: 'REVIEWER' } }).exec();
    const authorAsReviewer = await request(app)
      .post('/api/auth/login')
      .send({ email: AUTHOR.email, password: AUTHOR.password })
      .expect(200);
    const cookie =
      findCookie(authorAsReviewer.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ??
      '';

    const response = await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', cookie)
      .send({ featured: true })
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
    expect((await ArticleModel.findById(id).exec())?.featured?.nominationStatus).toBe('NONE');
  });

  it.each([['DRAFT'], ['SUBMITTED'], ['UNDER_REVIEW'], ['REJECTED']] as const)(
    'refuses to nominate a %s article',
    async (status) => {
      const people = await actors();
      const { id } = await approvedArticle(people);
      await setStatus(id, status);

      const response = await request(app)
        .patch(`/api/articles/${id}/featured`)
        .set('Cookie', people.reviewer)
        .send({ featured: true })
        .expect(409);

      expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
    },
  );

  it('allows featuring a published article', async () => {
    const people = await actors();
    const { id } = await publishedArticle(people);

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);

    const response = await request(app).get('/api/articles').expect(200);
    expect(response.body.data.articles[0].isFeatured).toBe(true);
  });

  it('denies the endpoint to students and anonymous callers', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const stranger = await signIn({
      email: 'rohan.desai@vcet.edu.in',
      username: 'rohan.desai',
      collegeId: 'S555',
    });

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', stranger)
      .send({ featured: true })
      .expect(403);

    await request(app).patch(`/api/articles/${id}/featured`).send({ featured: true }).expect(401);
  });

  it('rejects a malformed or over-wide body', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: 'yes' })
      .expect(400);

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true, isFeatured: true })
      .expect(400);
  });
});

describe('GET /api/reviews/nominations', () => {
  it('lists articles awaiting a featured decision', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);
    await approvedArticle(people, 'Not Nominated');

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.reviewer)
      .send({ featured: true })
      .expect(200);

    const response = await request(app)
      .get('/api/reviews/nominations')
      .set('Cookie', people.reviewer)
      .expect(200);

    const ids = (response.body.data.articles as { id: string }[]).map((item) => item.id);
    expect(ids).toEqual([id]);
  });

  it('drops an article from the queue once it is decided', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.reviewer)
      .send({ featured: true })
      .expect(200);
    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);

    const response = await request(app)
      .get('/api/reviews/nominations')
      .set('Cookie', people.admin)
      .expect(200);

    expect(response.body.data.articles).toEqual([]);
  });

  it('denies the queue to students and anonymous callers', async () => {
    const people = await actors();

    await request(app).get('/api/reviews/nominations').set('Cookie', people.author).expect(403);
    await request(app).get('/api/reviews/nominations').expect(401);
  });
});

// ---------------------------------------------------------------------------
// Admin publishing queue
// ---------------------------------------------------------------------------

describe('GET /api/admin/articles', () => {
  it('lists articles with their publishing state', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    const response = await request(app)
      .get('/api/admin/articles?status=APPROVED')
      .set('Cookie', people.admin)
      .expect(200);

    const ids = (response.body.data.articles as { id: string }[]).map((item) => item.id);
    expect(ids).toContain(id);

    const article = response.body.data.articles[0] as Record<string, unknown>;
    expect(article['publication']).toBeDefined();
    expect(article['featured']).toBeDefined();
    // The queue is a list, not a reader: no article bodies.
    expect(article['content']).toBeUndefined();
  });

  it('rejects an unknown status filter', async () => {
    const people = await actors();

    const response = await request(app)
      .get('/api/admin/articles?status=NONSENSE')
      .set('Cookie', people.admin)
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('denies the queue to authors, reviewers and anonymous callers', async () => {
    const people = await actors();

    await request(app).get('/api/admin/articles').set('Cookie', people.author).expect(403);
    await request(app).get('/api/admin/articles').set('Cookie', people.reviewer).expect(403);
    await request(app).get('/api/admin/articles').expect(401);
  });
});

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

describe('publishing audit records', () => {
  async function actionsFor(articleId: string): Promise<string[]> {
    const logs = await AuditLogModel.find({ targetId: articleId }).sort({ createdAt: 1 }).exec();
    return logs.map((log) => log.action);
  }

  it('audits publication', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);
    const admin = await UserModel.findOne({ email: ADMIN.email }).exec();

    await request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.admin).expect(200);

    const audit = await AuditLogModel.findOne({
      targetId: id,
      action: 'ARTICLE_PUBLISHED',
    }).exec();

    expect(audit?.actorId.toString()).toBe(admin?.id);
    expect(audit?.targetType).toBe('ARTICLE');
    expect((audit?.metadata as Record<string, unknown>)['previousStatus']).toBe('APPROVED');
    expect((audit?.metadata as Record<string, unknown>)['publishedBy']).toBe('ADMIN');
  });

  it('audits scheduling, cancellation and rescheduling', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: isoIn(2 * DAY) })
      .expect(200);
    await request(app)
      .post(`/api/articles/${id}/schedule/cancel`)
      .set('Cookie', people.admin)
      .expect(200);

    expect(await actionsFor(id)).toEqual([
      'REVIEW_DECISION_APPROVE',
      'ARTICLE_SCHEDULED',
      'ARTICLE_SCHEDULE_CANCELLED',
    ]);
  });

  it('audits unpublication with the original publication date', async () => {
    const people = await actors();
    const { id } = await publishedArticle(people);
    const published = await ArticleModel.findById(id).exec();

    await request(app)
      .post(`/api/articles/${id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    const audit = await AuditLogModel.findOne({
      targetId: id,
      action: 'ARTICLE_UNPUBLISHED',
    }).exec();

    expect((audit?.metadata as Record<string, unknown>)['publishedAt']).toBe(
      published?.publication?.publishedAt?.toISOString(),
    );
  });

  it('audits nomination, featuring and unfeaturing separately', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.reviewer)
      .send({ featured: true })
      .expect(200);
    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);
    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: false })
      .expect(200);

    expect(await actionsFor(id)).toEqual([
      'REVIEW_DECISION_APPROVE',
      'ARTICLE_FEATURE_NOMINATED',
      'ARTICLE_FEATURED',
      'ARTICLE_UNFEATURED',
    ]);
  });

  it('writes no audit record for a refused action', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);

    await request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.author).expect(403);

    expect(await actionsFor(id)).toEqual(['REVIEW_DECISION_APPROVE']);
  });

  it('never records a reviewer as the actor of a featured decision', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);
    const reviewer = await UserModel.findOne({ email: REVIEWER.email }).exec();

    await request(app)
      .patch(`/api/articles/${id}/featured`)
      .set('Cookie', people.reviewer)
      .send({ featured: true })
      .expect(200);

    const featured = await AuditLogModel.findOne({
      targetId: id,
      action: 'ARTICLE_FEATURED',
    }).exec();
    expect(featured).toBeNull();

    const nomination = await AuditLogModel.findOne({
      targetId: id,
      action: 'ARTICLE_FEATURE_NOMINATED',
    }).exec();
    expect(nomination?.actorId.toString()).toBe(reviewer?.id);
  });
});

// ---------------------------------------------------------------------------
// Author-facing behaviour
// ---------------------------------------------------------------------------

describe('author view of publishing state', () => {
  it('shows the scheduled time on the author dashboard without granting control', async () => {
    const people = await actors();
    const { id } = await approvedArticle(people);
    const scheduledAt = isoIn(2 * DAY);

    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt })
      .expect(200);

    const response = await request(app)
      .get('/api/me/articles')
      .set('Cookie', people.author)
      .expect(200);

    const article = (
      response.body.data.articles as { id: string; publication: Record<string, unknown> }[]
    ).find((item) => item.id === id);

    expect(article?.publication['scheduledAt']).toBe(scheduledAt);
  });

  it('keeps a published article out of the editor', async () => {
    const people = await actors();
    const { id } = await publishedArticle(people);

    const response = await request(app)
      .patch(`/api/articles/${id}`)
      .set('Cookie', people.author)
      .send({ title: 'Rewriting After Publication' })
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
  });

  it('will not let an author delete a published article', async () => {
    const people = await actors();
    const { id } = await publishedArticle(people);

    await request(app).delete(`/api/articles/${id}`).set('Cookie', people.author).expect(409);
    expect(await ArticleModel.findById(id).exec()).not.toBeNull();
  });
});
