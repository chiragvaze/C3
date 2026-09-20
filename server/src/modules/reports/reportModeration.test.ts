import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import {
  postComment,
  publishedArticle,
  socialActors,
  type SocialActors,
} from '../../test/socialHelpers.js';
import { ArticleModel } from '../articles/article.model.js';
import { CommentModel } from '../comments/comment.model.js';
import { ReportModel } from './report.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';

/**
 * Phase 11 — admin report moderation (docs/API.md §11, docs/PRD.md §25, §26).
 *
 * Phase 8's `reports.test.ts` covers filing; this covers the queue and every
 * resolution outcome.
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

describe('GET /api/admin/reports', () => {
  it('is reachable by an admin', async () => {
    await request(app).get('/api/admin/reports').set('Cookie', people.admin).expect(200);
  });

  it('is forbidden for a reviewer and an ordinary reader', async () => {
    await request(app).get('/api/admin/reports').set('Cookie', people.reviewer).expect(403);
    await request(app).get('/api/admin/reports').set('Cookie', people.reader).expect(403);
  });

  it('requires authentication', async () => {
    await request(app).get('/api/admin/reports').expect(401);
  });

  it('lists a filed report with reporter and target summaries, never the reporter email', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.author, articleId, 'Nice piece.');

    await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'INAPPROPRIATE' })
      .expect(201);

    const response = await request(app)
      .get('/api/admin/reports')
      .set('Cookie', people.admin)
      .expect(200);

    expect(response.body.data.total).toBe(1);
    const [report] = response.body.data.reports;
    expect(report.status).toBe('OPEN');
    expect(report.targetType).toBe('COMMENT');
    expect(report.reason).toBe('INAPPROPRIATE');
    expect(report.reporter.username).toBeTruthy();
    expect(JSON.stringify(response.body)).not.toContain('@vcet.edu.in');
    expect(report.target.type).toBe('COMMENT');
    expect(report.target.content).toBe('Nice piece.');
  });

  it('paginates and filters by status and targetType', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.author, articleId, 'Filter me.');

    await request(app)
      .post(`/api/articles/${articleId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);
    await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);

    const commentOnly = await request(app)
      .get('/api/admin/reports')
      .query({ targetType: 'COMMENT' })
      .set('Cookie', people.admin)
      .expect(200);
    expect(commentOnly.body.data.total).toBe(1);
    expect(commentOnly.body.data.reports[0].targetType).toBe('COMMENT');

    const pageOne = await request(app)
      .get('/api/admin/reports')
      .query({ page: 1, limit: 1 })
      .set('Cookie', people.admin)
      .expect(200);
    expect(pageOne.body.data.reports).toHaveLength(1);
    expect(pageOne.body.data.total).toBe(2);

    const openOnly = await request(app)
      .get('/api/admin/reports')
      .query({ status: 'DISMISSED' })
      .set('Cookie', people.admin)
      .expect(200);
    expect(openOnly.body.data.total).toBe(0);
  });
});

describe('PATCH /api/admin/reports/:id — DISMISS', () => {
  it('dismisses a report without touching the reported content', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.author, articleId, 'Keep me.');
    await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'OTHER' })
      .expect(201);
    const report = await ReportModel.findOne({ targetId: commentId }).exec();

    const response = await request(app)
      .patch(`/api/admin/reports/${report?.id as string}`)
      .set('Cookie', people.admin)
      .send({ action: 'DISMISS' })
      .expect(200);

    expect(response.body.data.report.status).toBe('DISMISSED');
    expect(response.body.data.report.adminAction).toBe('DISMISS');

    const comment = await CommentModel.findById(commentId).exec();
    expect(comment?.deleted).toBe(false);
    expect(comment?.content).toBe('Keep me.');

    const audit = await AuditLogModel.findOne({ action: 'REPORT_DISMISSED' }).exec();
    expect(audit).not.toBeNull();
    expect(audit?.targetType).toBe('REPORT');
  });

  it('dismisses an article report the same way', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${articleId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);
    const report = await ReportModel.findOne({ targetId: articleId }).exec();

    await request(app)
      .patch(`/api/admin/reports/${report?.id as string}`)
      .set('Cookie', people.admin)
      .send({ action: 'DISMISS' })
      .expect(200);

    const article = await ArticleModel.findById(articleId).exec();
    expect(article?.status).toBe('PUBLISHED');
  });
});

describe('PATCH /api/admin/reports/:id — DELETE_CONTENT', () => {
  it('soft-deletes the reported comment and decrements the article comment count', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.author, articleId, 'Spam content here.');
    await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);
    const report = await ReportModel.findOne({ targetId: commentId }).exec();

    const response = await request(app)
      .patch(`/api/admin/reports/${report?.id as string}`)
      .set('Cookie', people.admin)
      .send({ action: 'DELETE_CONTENT' })
      .expect(200);

    expect(response.body.data.report.status).toBe('ACTION_TAKEN');

    const comment = await CommentModel.findById(commentId).exec();
    expect(comment?.deleted).toBe(true);
    expect(comment?.content).toBe('');

    const article = await ArticleModel.findById(articleId).exec();
    expect(article?.engagement?.commentCount).toBe(0);

    const audit = await AuditLogModel.findOne({ action: 'REPORT_ACTION_TAKEN' }).exec();
    expect(audit).not.toBeNull();
  });

  it('is refused for an article report', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${articleId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);
    const report = await ReportModel.findOne({ targetId: articleId }).exec();

    const response = await request(app)
      .patch(`/api/admin/reports/${report?.id as string}`)
      .set('Cookie', people.admin)
      .send({ action: 'DELETE_CONTENT' })
      .expect(400);

    expect(response.body.error.code).toBe('REPORT_ACTION_UNSUPPORTED');

    const article = await ArticleModel.findById(articleId).exec();
    expect(article?.status).toBe('PUBLISHED');
    const stillOpen = await ReportModel.findById(report?.id as string).exec();
    expect(stillOpen?.status).toBe('OPEN');
  });
});

describe('PATCH /api/admin/reports/:id — WARN', () => {
  it('resolves the report and records a warning without deleting the comment', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.author, articleId, 'Borderline comment.');
    await request(app)
      .post(`/api/comments/${commentId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'INAPPROPRIATE' })
      .expect(201);
    const report = await ReportModel.findOne({ targetId: commentId }).exec();
    const comment = await CommentModel.findById(commentId).exec();

    const response = await request(app)
      .patch(`/api/admin/reports/${report?.id as string}`)
      .set('Cookie', people.admin)
      .send({ action: 'WARN' })
      .expect(200);

    expect(response.body.data.report.status).toBe('ACTION_TAKEN');
    expect(response.body.data.report.adminAction).toBe('WARN');

    const stillThere = await CommentModel.findById(commentId).exec();
    expect(stillThere?.deleted).toBe(false);

    const warned = await AuditLogModel.findOne({ action: 'USER_WARNED' }).exec();
    expect(warned).not.toBeNull();
    expect(warned?.targetId.toString()).toBe(comment?.authorId.toString());
  });

  it('is refused for an article report', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${articleId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'OTHER' })
      .expect(201);
    const report = await ReportModel.findOne({ targetId: articleId }).exec();

    await request(app)
      .patch(`/api/admin/reports/${report?.id as string}`)
      .set('Cookie', people.admin)
      .send({ action: 'WARN' })
      .expect(400);
  });
});

describe('report resolution — state and concurrency', () => {
  it('refuses to resolve an already-resolved report', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${articleId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);
    const report = await ReportModel.findOne({ targetId: articleId }).exec();

    await request(app)
      .patch(`/api/admin/reports/${report?.id as string}`)
      .set('Cookie', people.admin)
      .send({ action: 'DISMISS' })
      .expect(200);

    const response = await request(app)
      .patch(`/api/admin/reports/${report?.id as string}`)
      .set('Cookie', people.admin)
      .send({ action: 'DISMISS' })
      .expect(409);

    expect(response.body.error.code).toBe('REPORT_ALREADY_RESOLVED');
  });

  it('lets exactly one of two concurrent resolutions win', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${articleId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);
    const report = await ReportModel.findOne({ targetId: articleId }).exec();

    const results = await Promise.all([
      request(app)
        .patch(`/api/admin/reports/${report?.id as string}`)
        .set('Cookie', people.admin)
        .send({ action: 'DISMISS' }),
      request(app)
        .patch(`/api/admin/reports/${report?.id as string}`)
        .set('Cookie', people.admin)
        .send({ action: 'DISMISS' }),
    ]);

    const statuses = results.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('returns 404 for an unknown report', async () => {
    await request(app)
      .patch('/api/admin/reports/000000000000000000000000')
      .set('Cookie', people.admin)
      .send({ action: 'DISMISS' })
      .expect(404);
  });
});
