import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { ArticleModel } from '../articles/article.model.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import { socialActors, publishedArticle, type SocialActors } from '../../test/socialHelpers.js';
import { ArticleViewEventModel } from './articleViewEvent.model.js';
import { VIEW_EVENT_RETENTION_SECONDS } from './analytics.constants.js';

/**
 * Retention (docs/DATABASE.md §13, Phase 10 decision BD-7).
 *
 * MongoDB's TTL monitor runs on its own schedule, so expiry itself is not
 * something a test can wait for. What is tested is what actually matters:
 * the index exists with the documented lifetime, and losing events does not
 * disturb the lifetime counter.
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

interface IndexInfo {
  name: string;
  key: Record<string, number>;
  unique?: boolean;
  expireAfterSeconds?: number;
}

async function indexes(): Promise<IndexInfo[]> {
  return (await ArticleViewEventModel.collection.indexes()) as unknown as IndexInfo[];
}

describe('article_view_events indexes', () => {
  it('expires raw events after 90 days', async () => {
    const ttl = (await indexes()).find((index) => index.expireAfterSeconds !== undefined);

    expect(ttl).toBeDefined();
    expect(ttl?.key).toEqual({ timestamp: 1 });
    expect(ttl?.expireAfterSeconds).toBe(VIEW_EVENT_RETENTION_SECONDS);
    expect(VIEW_EVENT_RETENTION_SECONDS).toBe(90 * 24 * 60 * 60);
  });

  it('enforces deduplication with a unique index', async () => {
    const unique = (await indexes()).find((index) => index.unique === true);

    expect(unique).toBeDefined();
    expect(unique?.key).toEqual({ articleId: 1, identityKey: 1, bucketStart: 1 });
  });

  it('indexes the stream by article and time', async () => {
    const byArticle = (await indexes()).find(
      (index) => index.key['articleId'] === 1 && index.key['timestamp'] === -1,
    );

    expect(byArticle).toBeDefined();
  });

  it('orders articles by lifetime views for the admin table', async () => {
    const articleIndexes = (await ArticleModel.collection.indexes()) as unknown as IndexInfo[];
    const byViews = articleIndexes.find((index) => index.key['viewStats.totalViews'] === -1);

    expect(byViews).toBeDefined();
  });
});

describe('expiry and the lifetime counter', () => {
  it('leaves viewStats.totalViews untouched when events are pruned', async () => {
    const article = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reviewer)
      .expect(200);

    expect(await ArticleViewEventModel.countDocuments({ articleId: article.id }).exec()).toBe(2);

    // Simulate the TTL monitor having swept the window.
    await ArticleViewEventModel.deleteMany({ articleId: article.id }).exec();

    const stored = await ArticleModel.findById(article.id).exec();
    expect(stored?.viewStats?.totalViews).toBe(2);

    // And the author still sees the lifetime figure.
    const analytics = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.author)
      .expect(200);
    expect(analytics.body.data.totals.totalViews).toBe(2);
  });

  it('counts a returning reader again once their event has been pruned', async () => {
    const article = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);
    await ArticleViewEventModel.deleteMany({ articleId: article.id }).exec();

    const second = await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    expect(second.body.data.recorded).toBe(true);
    const stored = await ArticleModel.findById(article.id).exec();
    expect(stored?.viewStats?.totalViews).toBe(2);
  });
});
