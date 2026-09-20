import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { ArticleModel } from '../articles/article.model.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import { socialActors, type SocialActors } from '../../test/socialHelpers.js';
import {
  publishedArticleWithMeta,
  setEngagement,
  setPublishedAt,
} from '../../test/discoveryHelpers.js';

/**
 * Trending (docs/ARCHITECTURE.md §13, Phase 9 decisions BD-2/BD-4):
 *
 *   score = (likes + 2*comments + 3*reposts) / (1 + ageInDays)
 */

const mailbox = new CapturingEmailTransport();
let app: Express;
const DAY_MS = 24 * 60 * 60 * 1000;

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

function titles(response: { body: { data: { articles: { title: string }[] } } }): string[] {
  return response.body.data.articles.map((a) => a.title);
}

describe('GET /api/trending', () => {
  it('ranks higher engagement above lower engagement at equal recency', async () => {
    const now = new Date();
    const low = await publishedArticleWithMeta(app, people, { title: 'Low Engagement' });
    const high = await publishedArticleWithMeta(app, people, { title: 'High Engagement' });
    await setPublishedAt(low.id, now);
    await setPublishedAt(high.id, now);
    await setEngagement(low.id, { likeCount: 1 });
    await setEngagement(high.id, { likeCount: 20 });

    const response = await request(app).get('/api/trending').expect(200);
    expect(titles(response)).toEqual(['High Engagement', 'Low Engagement']);
  });

  it('ranks newer above older at equal engagement', async () => {
    const older = await publishedArticleWithMeta(app, people, { title: 'Older' });
    const newer = await publishedArticleWithMeta(app, people, { title: 'Newer' });
    await setEngagement(older.id, { likeCount: 5 });
    await setEngagement(newer.id, { likeCount: 5 });
    await setPublishedAt(older.id, new Date(Date.now() - 10 * DAY_MS));
    await setPublishedAt(newer.id, new Date(Date.now() - 1 * DAY_MS));

    const response = await request(app).get('/api/trending').expect(200);
    expect(titles(response)).toEqual(['Newer', 'Older']);
  });

  it('honours the documented weights: reposts > comments > likes at equal age', async () => {
    const now = new Date();
    const reposted = await publishedArticleWithMeta(app, people, { title: 'One Repost' });
    const commented = await publishedArticleWithMeta(app, people, { title: 'One Comment' });
    const liked = await publishedArticleWithMeta(app, people, { title: 'One Like' });

    for (const article of [reposted, commented, liked]) await setPublishedAt(article.id, now);
    await setEngagement(reposted.id, { repostCount: 1 });
    await setEngagement(commented.id, { commentCount: 1 });
    await setEngagement(liked.id, { likeCount: 1 });

    const response = await request(app).get('/api/trending').expect(200);
    expect(titles(response)).toEqual(['One Repost', 'One Comment', 'One Like']);
  });

  it('excludes articles published more than 14 days ago', async () => {
    const recent = await publishedArticleWithMeta(app, people, { title: 'Recent' });
    const stale = await publishedArticleWithMeta(app, people, { title: 'Stale' });
    await setPublishedAt(recent.id, new Date(Date.now() - 13 * DAY_MS));
    await setPublishedAt(stale.id, new Date(Date.now() - 15 * DAY_MS));
    await setEngagement(stale.id, { likeCount: 100 });

    const response = await request(app).get('/api/trending').expect(200);
    expect(titles(response)).toEqual(['Recent']);
  });

  it('excludes non-published articles', async () => {
    await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Still a Draft' })
      .expect(201);

    const response = await request(app).get('/api/trending').expect(200);
    expect(response.body.data.articles).toEqual([]);
  });

  it('ignores shareCount and viewStats entirely', async () => {
    const now = new Date();
    const genuine = await publishedArticleWithMeta(app, people, { title: 'Genuine Engagement' });
    const inflated = await publishedArticleWithMeta(app, people, { title: 'Inflated Only' });
    await setPublishedAt(genuine.id, now);
    await setPublishedAt(inflated.id, now);
    await setEngagement(genuine.id, { likeCount: 3 });
    await ArticleModel.updateOne(
      { _id: inflated.id },
      { $set: { 'engagement.shareCount': 10_000, 'viewStats.totalViews': 1_000_000 } },
    ).exec();

    const response = await request(app).get('/api/trending').expect(200);
    expect(titles(response)).toEqual(['Genuine Engagement', 'Inflated Only']);
  });

  it('is deterministic across repeated calls, tiebreaking on _id when scores tie', async () => {
    const now = new Date();
    const a = await publishedArticleWithMeta(app, people, { title: 'Tie A' });
    const b = await publishedArticleWithMeta(app, people, { title: 'Tie B' });
    await setPublishedAt(a.id, now);
    await setPublishedAt(b.id, now);
    await setEngagement(a.id, { likeCount: 4 });
    await setEngagement(b.id, { likeCount: 4 });

    const first = await request(app).get('/api/trending').expect(200);
    const second = await request(app).get('/api/trending').expect(200);

    expect(titles(first)).toEqual(titles(second));
    const expectedFirst = a.id > b.id ? 'Tie A' : 'Tie B';
    expect(titles(first)[0]).toBe(expectedFirst);
  });

  it('never exposes shareCount, viewStats, or email on a trending payload', async () => {
    await publishedArticleWithMeta(app, people);

    const response = await request(app).get('/api/trending').expect(200);
    const article = response.body.data.articles[0];

    expect(article).not.toHaveProperty('viewStats');
    expect(Object.keys(article.engagement).sort()).toEqual([
      'commentCount',
      'likeCount',
      'repostCount',
    ]);
    expect(JSON.stringify(article)).not.toContain('@vcet.edu.in');
  });
});
