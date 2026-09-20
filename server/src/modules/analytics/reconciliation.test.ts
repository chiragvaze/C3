import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { Types } from 'mongoose';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { ArticleModel } from '../articles/article.model.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import {
  socialActors,
  publishedArticle,
  postComment,
  engagementOf,
  type SocialActors,
} from '../../test/socialHelpers.js';
import { reconcileArticleCounters, reconcileArticles } from './reconciliation.service.js';

/**
 * Engagement reconciliation (docs/DATABASE.md §7, Phase 10 decision BD-9).
 *
 * Phase 8's write paths are untouched by this: every test below drives
 * engagement through the ordinary endpoints and then measures, rather than
 * changing how a like or a comment is recorded.
 */

const mailbox = new CapturingEmailTransport();
let app: Express;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

let people: SocialActors;

beforeEach(async () => {
  mailbox.reset();
  await seedCategories();
  people = await socialActors(app, mailbox);
});

function objectId(id: string): Types.ObjectId {
  return new Types.ObjectId(id);
}

describe('reconcileArticleCounters — measuring', () => {
  it('reports an article with no engagement as in sync', async () => {
    const article = await publishedArticle(app, people);

    const report = await reconcileArticleCounters(objectId(article.id));

    expect(report?.inSync).toBe(true);
    expect(report?.stored).toEqual({ likeCount: 0, commentCount: 0, repostCount: 0 });
    expect(report?.actual).toEqual({ likeCount: 0, commentCount: 0, repostCount: 0 });
    expect(report?.corrected).toBe(false);
  });

  it('agrees with the counters Phase 8 maintains', async () => {
    const article = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${article.id}/like`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .post(`/api/articles/${article.id}/repost`)
      .set('Cookie', people.reviewer)
      .expect(200);
    await postComment(app, people.reader, article.id, 'One counted comment.');

    const report = await reconcileArticleCounters(objectId(article.id));

    expect(report?.inSync).toBe(true);
    expect(report?.actual).toEqual({ likeCount: 1, commentCount: 1, repostCount: 1 });
    expect(report?.stored).toEqual(report?.actual);
  });

  it('ignores soft-deleted comments, matching the Phase 8 counter', async () => {
    const article = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, article.id, 'Soon removed.');
    await postComment(app, people.reader, article.id, 'Still here.');

    await request(app)
      .delete(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .expect(200);

    const report = await reconcileArticleCounters(objectId(article.id));

    expect(report?.actual.commentCount).toBe(1);
    expect(report?.inSync).toBe(true);
  });

  it('detects drift when a counter disagrees with the records', async () => {
    const article = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${article.id}/like`)
      .set('Cookie', people.reader)
      .expect(200);

    // Corrupt the counter directly — the drift this is designed to surface.
    await ArticleModel.updateOne(
      { _id: article.id },
      { $set: { 'engagement.likeCount': 47, 'engagement.commentCount': 3 } },
    ).exec();

    const report = await reconcileArticleCounters(objectId(article.id));

    expect(report?.inSync).toBe(false);
    expect(report?.stored.likeCount).toBe(47);
    expect(report?.actual.likeCount).toBe(1);
    expect(report?.drift).toEqual({ likeCount: -46, commentCount: -3, repostCount: 0 });
  });

  it('does not write anything while merely measuring', async () => {
    const article = await publishedArticle(app, people);
    await ArticleModel.updateOne(
      { _id: article.id },
      { $set: { 'engagement.likeCount': 12 } },
    ).exec();

    await reconcileArticleCounters(objectId(article.id));

    expect((await engagementOf(article.id)).likeCount).toBe(12);
  });

  it('returns null for an unknown article', async () => {
    const report = await reconcileArticleCounters(new Types.ObjectId());
    expect(report).toBeNull();
  });
});

describe('reconcileArticleCounters — correcting', () => {
  it('rewrites drifted counters to the measured values when asked', async () => {
    const article = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${article.id}/like`)
      .set('Cookie', people.reader)
      .expect(200);
    await ArticleModel.updateOne(
      { _id: article.id },
      { $set: { 'engagement.likeCount': 99, 'engagement.repostCount': 5 } },
    ).exec();

    const report = await reconcileArticleCounters(objectId(article.id), { apply: true });

    expect(report?.corrected).toBe(true);

    const engagement = await engagementOf(article.id);
    expect(engagement.likeCount).toBe(1);
    expect(engagement.repostCount).toBe(0);
  });

  it('leaves an in-sync article alone', async () => {
    const article = await publishedArticle(app, people);

    const report = await reconcileArticleCounters(objectId(article.id), { apply: true });

    expect(report?.corrected).toBe(false);
    expect(report?.inSync).toBe(true);
  });

  it('never touches shareCount', async () => {
    const article = await publishedArticle(app, people);
    await ArticleModel.updateOne(
      { _id: article.id },
      { $set: { 'engagement.likeCount': 42 } },
    ).exec();

    const report = await reconcileArticleCounters(objectId(article.id), { apply: true });

    expect(JSON.stringify(report)).not.toContain('shareCount');
    expect((await engagementOf(article.id)).shareCount).toBe(0);
  });

  it('leaves Phase 8 behaviour working afterwards', async () => {
    const article = await publishedArticle(app, people);
    await ArticleModel.updateOne(
      { _id: article.id },
      { $set: { 'engagement.likeCount': 8 } },
    ).exec();

    await reconcileArticleCounters(objectId(article.id), { apply: true });

    const like = await request(app)
      .post(`/api/articles/${article.id}/like`)
      .set('Cookie', people.reader)
      .expect(200);

    expect(like.body.data).toEqual({ active: true, count: 1 });
    expect((await engagementOf(article.id)).likeCount).toBe(1);
  });
});

describe('reconcileArticles — batches', () => {
  it('reports one result per existing article and skips unknown ids', async () => {
    const first = await publishedArticle(app, people, 'First Reconciled');
    const second = await publishedArticle(app, people, 'Second Reconciled');

    const reports = await reconcileArticles([
      objectId(first.id),
      objectId(second.id),
      new Types.ObjectId(),
    ]);

    expect(reports).toHaveLength(2);
    expect(reports.every((report) => report.inSync)).toBe(true);
  });
});
