import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { AUTH_COOKIE_NAME } from '../utils/cookies.js';
import { setEmailTransport } from '../modules/email/email.service.js';
import {
  buildTestApp,
  CapturingEmailTransport,
  findCookie,
  STUDENT_REGISTRATION,
  TEACHER_REGISTRATION,
} from './helpers.js';
import { doc, socialActors, type SocialActors } from './socialHelpers.js';
import { UserModel } from '../modules/users/user.model.js';

/**
 * Full user journeys (Phase 14).
 *
 * Every module suite proves its own feature works in isolation; nothing in
 * the existing 690-test baseline reads as a single narrative that starts at
 * "nobody has an account yet" and ends at the outcome a real person cares
 * about. This file is that layer: each test is one HTTP-only journey,
 * through real middleware (auth, CSRF/origin, rate limits, validation) and a
 * real database, asserting the state that matters at every hop rather than
 * only the final status code.
 *
 * This is the API-level substitute for browser e2e (see docs/TESTING.md for
 * why no browser automation framework was added this phase) — the same
 * journeys a Playwright suite would drive through the UI, driven here
 * directly at the HTTP boundary the UI itself calls through
 * `client/src/services/apiClient.ts`.
 */

const mailbox = new CapturingEmailTransport();
let app: Express;

beforeAll(async () => {
  app = await buildTestApp();
  setEmailTransport(mailbox);
});

beforeEach(() => {
  mailbox.reset();
});

describe('journey: registration → verification → login', () => {
  it('a new student cannot sign in until their email is verified, then can', async () => {
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);

    const registered = await UserModel.findOne({ email: STUDENT_REGISTRATION.email }).exec();
    expect(registered?.emailVerified).toBe(false);

    const tooEarly = await request(app)
      .post('/api/auth/login')
      .send({ email: STUDENT_REGISTRATION.email, password: STUDENT_REGISTRATION.password })
      .expect(403);
    expect(tooEarly.body.error.code).toBe('AUTH_EMAIL_NOT_VERIFIED');

    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: STUDENT_REGISTRATION.email, password: STUDENT_REGISTRATION.password })
      .expect(200);

    const cookie = findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME);
    expect(cookie).toBeDefined();

    const me = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookie ?? '')
      .expect(200);
    expect(me.body.data.user.email).toBe(STUDENT_REGISTRATION.email);
  });

  it('a teacher cannot sign in while approval is pending, even after verifying', async () => {
    await request(app).post('/api/auth/register').send(TEACHER_REGISTRATION).expect(201);
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);

    const blocked = await request(app)
      .post('/api/auth/login')
      .send({ email: TEACHER_REGISTRATION.email, password: TEACHER_REGISTRATION.password })
      .expect(403);
    expect(blocked.body.error.code).toBe('AUTH_TEACHER_PENDING_APPROVAL');

    // No API grants the approval (docs/API.md §13 — not implemented); the
    // only path to APPROVED today is direct promotion, exactly as
    // `grant:role` does in development.
    await UserModel.updateOne(
      { email: TEACHER_REGISTRATION.email },
      { $set: { teacherApprovalStatus: 'APPROVED' } },
    );

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: TEACHER_REGISTRATION.email, password: TEACHER_REGISTRATION.password })
      .expect(200);
    expect(login.body.data.user.role).toBe('TEACHER');
  });
});

describe('journey: author writes, submits, is reviewed, published, and read', () => {
  let people: SocialActors;

  beforeEach(async () => {
    people = await socialActors(app, mailbox);
  });

  it('carries one article from a blank draft to a publicly readable, engageable page', async () => {
    // Write.
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'The Journey Article', content: doc('A body worth reading.') })
      .expect(201);
    const id = created.body.data.article.id as string;
    expect(created.body.data.article.status).toBe('DRAFT');

    // Edit before submitting — the draft is still theirs to change.
    await request(app)
      .patch(`/api/articles/${id}`)
      .set('Cookie', people.author)
      .send({ title: 'The Journey Article (revised title)' })
      .expect(200);

    // Submit.
    const submitted = await request(app)
      .post(`/api/articles/${id}/submit`)
      .set('Cookie', people.author)
      .expect(200);
    expect(submitted.body.data.article.status).toBe('SUBMITTED');

    // Appears in the reviewer's available queue.
    const available = await request(app)
      .get('/api/reviews/available')
      .set('Cookie', people.reviewer)
      .expect(200);
    expect(
      (available.body.data.articles as Array<{ articleId: string }>).map((a) => a.articleId),
    ).toContain(id);

    // Claim.
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);

    // A second reviewer cannot also claim it.
    const secondReviewer = await request(app)
      .post(`/api/reviews/${id}/claim`)
      .set('Cookie', people.admin) // admin also passes the REVIEWER|ADMIN gate
      .expect(409);
    expect(secondReviewer.body.error.code).toBe('ARTICLE_ALREADY_CLAIMED');

    // Approve.
    await request(app)
      .post(`/api/reviews/${id}`)
      .set('Cookie', people.reviewer)
      .send({ decision: 'APPROVE', overallFeedback: 'Solid work.', inlineComments: [] })
      .expect(201);

    // Publish.
    const published = await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.admin)
      .expect(200);
    expect(published.body.data.article.status).toBe('PUBLISHED');
    const slug = published.body.data.article.slug as string;

    // Publicly readable, anonymously, with no session at all.
    const publicRead = await request(app).get(`/api/articles/${slug}`).expect(200);
    expect(publicRead.body.data.article.title).toBe('The Journey Article (revised title)');
    expect(JSON.stringify(publicRead.body)).not.toContain('viewCount');

    // A reader can now like, comment on and bookmark it.
    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader).expect(200);
    const comment = await request(app)
      .post(`/api/articles/${id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: 'Great read.' })
      .expect(201);
    await request(app)
      .post(`/api/articles/${id}/bookmark`)
      .set('Cookie', people.reader)
      .expect(200);

    const afterEngagement = await request(app).get(`/api/articles/${slug}`).expect(200);
    expect(afterEngagement.body.data.article.engagement.likeCount).toBe(1);
    expect(afterEngagement.body.data.article.engagement.commentCount).toBe(1);

    // It now appears in the reader's saved list.
    const saved = await request(app).get('/api/me/saved').set('Cookie', people.reader).expect(200);
    expect((saved.body.data.articles as Array<{ id: string }>).map((a) => a.id)).toContain(id);

    // The author sees it in their own analytics; the reader does not own it.
    const authorAnalytics = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.author)
      .expect(200);
    expect(authorAnalytics.body.data.totals.publishedArticles).toBeGreaterThanOrEqual(1);

    expect(comment.body.data.comment.content).toBe('Great read.');
  });
});

describe('journey: reviewer requests changes, author revises, resubmits, is approved', () => {
  let people: SocialActors;

  beforeEach(async () => {
    people = await socialActors(app, mailbox);
  });

  it('preserves the original version while a revised one goes back through review', async () => {
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Needs Work', content: doc('A rough first draft.') })
      .expect(201);
    const id = created.body.data.article.id as string;

    await request(app).post(`/api/articles/${id}/submit`).set('Cookie', people.author).expect(200);
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);

    const decision = await request(app)
      .post(`/api/reviews/${id}`)
      .set('Cookie', people.reviewer)
      .send({
        decision: 'REQUEST_CHANGES',
        overallFeedback: 'Needs a stronger introduction.',
        inlineComments: [],
      })
      .expect(201);
    expect(decision.body.data.review.decision).toBe('REQUEST_CHANGES');

    const afterDecision = await request(app)
      .get(`/api/articles/${id}/versions`)
      .set('Cookie', people.author)
      .expect(200);
    expect(afterDecision.body.data.versions).toHaveLength(1);

    // Author cuts a new version with the fix.
    const newVersion = await request(app)
      .post(`/api/articles/${id}/versions`)
      .set('Cookie', people.author)
      .expect(201);
    expect(newVersion.body.data.version.versionNumber).toBe(2);

    // The original version is untouched.
    const versions = await request(app)
      .get(`/api/articles/${id}/versions`)
      .set('Cookie', people.author)
      .expect(200);
    expect(versions.body.data.versions).toHaveLength(2);
    // Newest first.
    expect(versions.body.data.versions[0].versionNumber).toBe(2);
    expect(versions.body.data.versions[1].versionNumber).toBe(1);

    // Resubmit — lands on RESUBMITTED, not SUBMITTED (a first-time-vs-revision
    // distinction the state machine itself makes).
    const resubmitted = await request(app)
      .post(`/api/articles/${id}/submit`)
      .set('Cookie', people.author)
      .expect(200);
    expect(resubmitted.body.data.article.status).toBe('RESUBMITTED');

    // Someone must claim again — the previous claim does not carry over.
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);
    const approved = await request(app)
      .post(`/api/reviews/${id}`)
      .set('Cookie', people.reviewer)
      .send({ decision: 'APPROVE', overallFeedback: 'Much better.', inlineComments: [] })
      .expect(201);
    expect(approved.body.data.review.decision).toBe('APPROVE');

    const finalArticle = await request(app)
      .get(`/api/articles/${id}/versions`)
      .set('Cookie', people.author)
      .expect(200);
    expect(finalArticle.body.data.versions).toHaveLength(2);

    // Full review history for the article shows both decisions, oldest first.
    const history = await request(app)
      .get(`/api/reviews/${id}`)
      .set('Cookie', people.author)
      .expect(200);
    const decisions = (history.body.data.reviews as Array<{ decision: string }>).map(
      (r) => r.decision,
    );
    // Newest first.
    expect(decisions).toEqual(['APPROVE', 'REQUEST_CHANGES']);
  });
});

describe('journey: a reader reports a comment and an admin moderates it', () => {
  let people: SocialActors;

  beforeEach(async () => {
    people = await socialActors(app, mailbox);
  });

  it('takes a report from filing through to a visible tombstone and an audited warning', async () => {
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Discussion Piece', content: doc('Talk amongst yourselves.') })
      .expect(201);
    const id = created.body.data.article.id as string;
    await request(app).post(`/api/articles/${id}/submit`).set('Cookie', people.author).expect(200);
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);
    await request(app)
      .post(`/api/reviews/${id}`)
      .set('Cookie', people.reviewer)
      .send({ decision: 'APPROVE', overallFeedback: 'Fine.', inlineComments: [] })
      .expect(201);
    await request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.admin).expect(200);

    const comment = await request(app)
      .post(`/api/articles/${id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: 'This is spam content.' })
      .expect(201);
    const commentId = comment.body.data.comment.id as string;

    await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.author)
      .send({ reason: 'SPAM' })
      .expect(201);

    const queue = await request(app)
      .get('/api/admin/reports?status=OPEN')
      .set('Cookie', people.admin)
      .expect(200);
    const reportId = (queue.body.data.reports as Array<{ id: string; targetId: string }>).find(
      (r) => r.targetId === commentId,
    )?.id;
    expect(reportId).toBeDefined();

    await request(app)
      .patch(`/api/admin/reports/${reportId}`)
      .set('Cookie', people.admin)
      .send({ action: 'WARN' })
      .expect(200);

    // The comment is untouched by a WARN (only DELETE_CONTENT tombstones it).
    const commentsAfterWarn = await request(app).get(`/api/articles/${id}/comments`).expect(200);
    expect(
      (commentsAfterWarn.body.data.comments as Array<{ id: string; deleted: boolean }>).find(
        (c) => c.id === commentId,
      )?.deleted,
    ).toBe(false);

    // A second report against the same already-resolved comment, resolved
    // with DELETE_CONTENT, does tombstone it. Report creation returns no id
    // of its own (`ReportResultDto` is just `{ status, created }` — the
    // reporter files and moves on); the id is only surfaced through the
    // admin queue, exactly like the first report above.
    await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.reviewer)
      .send({ reason: 'INAPPROPRIATE' })
      .expect(201);

    const secondQueue = await request(app)
      .get('/api/admin/reports?status=OPEN')
      .set('Cookie', people.admin)
      .expect(200);
    const secondReportId = (
      secondQueue.body.data.reports as Array<{ id: string; targetId: string }>
    ).find((r) => r.targetId === commentId)?.id;
    expect(secondReportId).toBeDefined();

    await request(app)
      .patch(`/api/admin/reports/${secondReportId}`)
      .set('Cookie', people.admin)
      .send({ action: 'DELETE_CONTENT' })
      .expect(200);

    const commentsAfterDelete = await request(app).get(`/api/articles/${id}/comments`).expect(200);
    const tombstoned = (
      commentsAfterDelete.body.data.comments as Array<{
        id: string;
        deleted: boolean;
        content: string;
      }>
    ).find((c) => c.id === commentId);
    expect(tombstoned?.deleted).toBe(true);

    // Both actions are audited, readable only by an admin.
    const auditLog = await request(app)
      .get('/api/admin/audit-logs')
      .set('Cookie', people.admin)
      .expect(200);
    const actions = (auditLog.body.data.logs as Array<{ action: string }>).map((l) => l.action);
    expect(actions).toContain('USER_WARNED');
    expect(actions).toContain('REPORT_ACTION_TAKEN');

    await request(app).get('/api/admin/audit-logs').set('Cookie', people.reader).expect(403);
  });
});

describe('journey: an author requests removal of their own published article', () => {
  let people: SocialActors;

  beforeEach(async () => {
    people = await socialActors(app, mailbox);
  });

  it('takes a removal request from filing to the article leaving public view', async () => {
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Second Thoughts', content: doc('I want this taken down.') })
      .expect(201);
    const id = created.body.data.article.id as string;
    await request(app).post(`/api/articles/${id}/submit`).set('Cookie', people.author).expect(200);
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);
    await request(app)
      .post(`/api/reviews/${id}`)
      .set('Cookie', people.reviewer)
      .send({ decision: 'APPROVE', overallFeedback: 'Fine.', inlineComments: [] })
      .expect(201);
    const published = await request(app)
      .post(`/api/articles/${id}/publish`)
      .set('Cookie', people.admin)
      .expect(200);
    const slug = published.body.data.article.slug as string;

    // A reader cannot request removal of someone else's article.
    await request(app)
      .post(`/api/articles/${id}/removal-request`)
      .set('Cookie', people.reader)
      .send({ reason: 'Not mine to remove.' })
      .expect(403);

    await request(app)
      .post(`/api/articles/${id}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'I no longer want this published.' })
      .expect(201);

    // A second request while one is pending is idempotent, not duplicated —
    // 200 (returns the existing row) rather than 201 (nothing new created).
    const duplicate = await request(app)
      .post(`/api/articles/${id}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Still want it gone.' })
      .expect(200);

    const queue = await request(app)
      .get('/api/admin/removal-requests?status=PENDING')
      .set('Cookie', people.admin)
      .expect(200);
    expect(queue.body.data.requests).toHaveLength(1);
    const requestId = queue.body.data.requests[0].id as string;
    expect(requestId).toBe(duplicate.body.data.request.id);

    await request(app)
      .patch(`/api/admin/removal-requests/${requestId}`)
      .set('Cookie', people.admin)
      .send({ status: 'APPROVED', adminComment: "Honoured the author's request." })
      .expect(200);

    // Public read now fails — the article left PUBLISHED.
    await request(app).get(`/api/articles/${slug}`).expect(404);

    // Still visible to its author, with the correct terminal-ish status —
    // carried on the editorial block, not the public article payload.
    const authorView = await request(app)
      .get(`/api/articles/${slug}`)
      .set('Cookie', people.author)
      .expect(200);
    expect(authorView.body.data.editorial.status).toBe('UNPUBLISHED');
  });
});

describe('journey: discovery — a reader finds an article through Explore and it shows up trending', () => {
  it('a newly published article is findable by search and appears once engaged with', async () => {
    const people = await socialActors(app, mailbox);
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'A Uniquely Findable Title Xyzzy', content: doc('Body.') })
      .expect(201);
    const id = created.body.data.article.id as string;
    await request(app).post(`/api/articles/${id}/submit`).set('Cookie', people.author).expect(200);
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);
    await request(app)
      .post(`/api/reviews/${id}`)
      .set('Cookie', people.reviewer)
      .send({ decision: 'APPROVE', overallFeedback: 'Fine.', inlineComments: [] })
      .expect(201);
    await request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.admin).expect(200);

    const found = await request(app).get('/api/explore?q=Xyzzy').expect(200);
    expect((found.body.data.articles as Array<{ id: string }>).map((a) => a.id)).toContain(id);

    // Engage, then it shows up in trending (a real Mongo aggregation, not a
    // mock — trending.test.ts owns the scoring formula itself in depth).
    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader).expect(200);
    await request(app).post(`/api/articles/${id}/repost`).set('Cookie', people.reader).expect(200);

    const trending = await request(app).get('/api/trending').expect(200);
    expect((trending.body.data.articles as Array<{ id: string }>).map((a) => a.id)).toContain(id);
  });
});
