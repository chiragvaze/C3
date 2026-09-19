import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { ArticleModel } from '../articles/article.model.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import {
  postComment,
  publishedArticle,
  socialActors,
  type SocialActors,
} from '../../test/socialHelpers.js';
import { ReportModel, REPORT_REASONS } from './report.model.js';

/**
 * Phase 8 — reporting (docs/PRD.md §26, docs/USER-FLOWS.md §20).
 *
 * This phase only files reports. Resolution and the moderation queue belong to
 * a later phase, and these tests assert that nothing here starts on them.
 */

const mailbox = new CapturingEmailTransport();
let app: Express;
let people: SocialActors;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(async () => {
  mailbox.reset();
  await seedCategories();
  people = await socialActors(app, mailbox);
});

describe('POST /api/articles/:id/report', () => {
  it.each(REPORT_REASONS)('accepts the reason %s', async (reason) => {
    const { id } = await publishedArticle(app, people);

    const response = await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason })
      .expect(201);

    expect(response.body.data.report).toEqual({ status: 'OPEN', created: true });

    const stored = await ReportModel.findOne({ targetId: id }).exec();
    expect(stored?.reason).toBe(reason);
    expect(stored?.targetType).toBe('ARTICLE');
    expect(stored?.status).toBe('OPEN');
    // Resolution fields belong to the moderation phase and stay untouched.
    expect(stored?.adminAction).toBeNull();
    expect(stored?.resolvedBy).toBeNull();
    expect(stored?.resolvedAt).toBeNull();
  });

  it('rejects an unknown reason', async () => {
    const { id } = await publishedArticle(app, people);

    const response = await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'I_JUST_DISLIKE_IT' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await ReportModel.countDocuments({})).toBe(0);
  });

  it('rejects a missing reason and unknown fields', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({})
      .expect(400);

    // The documented report shape has no free-text field, so none is accepted.
    await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM', details: 'extra prose' })
      .expect(400);

    // `status` must not be reachable from the client.
    await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM', status: 'ACTION_TAKEN' })
      .expect(400);
  });

  it('refuses a self-report', async () => {
    const { id } = await publishedArticle(app, people);

    const response = await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.author)
      .send({ reason: 'SPAM' })
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(await ReportModel.countDocuments({})).toBe(0);
  });

  it('is idempotent for a repeat open report', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);

    const second = await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'INAPPROPRIATE' })
      .expect(200);

    expect(second.body.data.report).toEqual({ status: 'OPEN', created: false });
    expect(await ReportModel.countDocuments({ targetId: id })).toBe(1);
  });

  it('collapses a concurrent duplicate submission to exactly one OPEN report', async () => {
    const { id } = await publishedArticle(app, people);

    // No unique index arbitrates this race (decision A10); both requests may
    // each see no existing report and attempt to file one at the same time.
    const [first, second] = await Promise.all([
      request(app)
        .post(`/api/articles/${id}/report`)
        .set('Cookie', people.reader)
        .send({ reason: 'SPAM' }),
      request(app)
        .post(`/api/articles/${id}/report`)
        .set('Cookie', people.reader)
        .send({ reason: 'INAPPROPRIATE' }),
    ]);

    expect(first.body.data.report.status).toBe('OPEN');
    expect(second.body.data.report.status).toBe('OPEN');

    // Whatever interleaving occurred, exactly one OPEN report survives —
    // never zero (the reporter was heard) and never two (no duplicate noise
    // reaches the moderation queue).
    expect(await ReportModel.countDocuments({ targetId: id, status: 'OPEN' })).toBe(1);
    expect(await ReportModel.countDocuments({ targetId: id })).toBe(1);
  });

  it('lets a different reporter file their own report', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);
    await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.admin)
      .send({ reason: 'SPAM' })
      .expect(201);

    expect(await ReportModel.countDocuments({ targetId: id })).toBe(2);
  });

  it('allows a fresh report once the earlier one is resolved', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);

    // Stand in for the moderation phase closing the report.
    await ReportModel.updateOne({ targetId: id }, { $set: { status: 'DISMISSED' } }).exec();

    await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'COPYRIGHT' })
      .expect(201);

    expect(await ReportModel.countDocuments({ targetId: id })).toBe(2);
    expect(await ReportModel.countDocuments({ targetId: id, status: 'OPEN' })).toBe(1);
  });

  it('refuses an anonymous caller and a non-published article', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app).post(`/api/articles/${id}/report`).send({ reason: 'SPAM' }).expect(401);

    await ArticleModel.updateOne({ _id: id }, { $set: { status: 'UNPUBLISHED' } }).exec();
    const response = await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_NOT_INTERACTABLE');
    expect(await ReportModel.countDocuments({})).toBe(0);
  });

  it('returns 404 for an unknown article', async () => {
    await request(app)
      .post('/api/articles/507f1f77bcf86cd799439011/report')
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(404);
  });
});

describe('POST /api/comments/:id/report', () => {
  it('files a comment report', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Reportable.');

    const response = await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.admin)
      .send({ reason: 'INAPPROPRIATE' })
      .expect(201);

    expect(response.body.data.report.status).toBe('OPEN');

    const stored = await ReportModel.findOne({ targetId: commentId }).exec();
    expect(stored?.targetType).toBe('COMMENT');
    expect(stored?.reason).toBe('INAPPROPRIATE');
  });

  it('refuses a self-report on your own comment', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'My own words.');

    await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(403);

    expect(await ReportModel.countDocuments({})).toBe(0);
  });

  it('is idempotent for a repeat open report', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Reported twice.');

    await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.admin)
      .send({ reason: 'SPAM' })
      .expect(201);
    const second = await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.admin)
      .send({ reason: 'SPAM' })
      .expect(200);

    expect(second.body.data.report.created).toBe(false);
    expect(await ReportModel.countDocuments({ targetId: commentId })).toBe(1);
  });

  it('refuses to report a removed comment', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Already gone.');
    await request(app)
      .delete(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .expect(200);

    const response = await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.admin)
      .send({ reason: 'SPAM' })
      .expect(409);

    expect(response.body.error.code).toBe('COMMENT_DELETED');
  });

  it('refuses an anonymous caller', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Protected.');

    await request(app)
      .post(`/api/comments/${commentId}/report`)
      .send({ reason: 'SPAM' })
      .expect(401);
  });

  it('refuses to report a comment once its article is no longer published', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Discussed while live.');

    // The rule mirrors article reporting: reporting requires the discussion
    // to still be publicly readable, not merely that the comment itself
    // survives (docs/PRD.md §26).
    await ArticleModel.updateOne({ _id: id }, { $set: { status: 'UNPUBLISHED' } }).exec();

    const response = await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.admin)
      .send({ reason: 'SPAM' })
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_NOT_INTERACTABLE');
    expect(await ReportModel.countDocuments({ targetId: commentId })).toBe(0);
  });

  it('collapses a concurrent duplicate submission to exactly one OPEN report', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Reported at once.');

    const [first, second] = await Promise.all([
      request(app)
        .post(`/api/comments/${commentId}/report`)
        .set('Cookie', people.admin)
        .send({ reason: 'SPAM' }),
      request(app)
        .post(`/api/comments/${commentId}/report`)
        .set('Cookie', people.admin)
        .send({ reason: 'OTHER' }),
    ]);

    expect(first.body.data.report.status).toBe('OPEN');
    expect(second.body.data.report.status).toBe('OPEN');
    expect(await ReportModel.countDocuments({ targetId: commentId, status: 'OPEN' })).toBe(1);
    expect(await ReportModel.countDocuments({ targetId: commentId })).toBe(1);
  });
});

describe('report management is out of scope for this phase', () => {
  it('exposes no queue or resolution endpoint', async () => {
    const { id } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);

    const report = await ReportModel.findOne({}).exec();

    // Moderation arrives in a later phase; nothing here may read or resolve.
    await request(app).get('/api/admin/reports').set('Cookie', people.admin).expect(404);
    await request(app)
      .patch(`/api/admin/reports/${report?.id as string}`)
      .set('Cookie', people.admin)
      .send({ status: 'DISMISSED' })
      .expect(404);
  });
});
