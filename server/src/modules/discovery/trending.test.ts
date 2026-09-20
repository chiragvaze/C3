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
  setViews,
} from '../../test/discoveryHelpers.js';

/**
 * Trending (docs/ARCHITECTURE.md §13, Phase 9 decisions BD-2/BD-4, Phase 10
 * decision BD-8):
 *
 *   score = (totalViews + likes + 2*comments + 3*reposts) / (1 + ageInDays)
 *
 * Views joined the formula in Phase 10, using the lifetime
 * `viewStats.totalViews` counter rather than a count of events inside the
 * window, so ranking never depends on when retention last pruned the stream.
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

  it('ignores shareCount, which nothing increments', async () => {
    const now = new Date();
    const genuine = await publishedArticleWithMeta(app, people, { title: 'Genuine Engagement' });
    const shared = await publishedArticleWithMeta(app, people, { title: 'Shares Only' });
    await setPublishedAt(genuine.id, now);
    await setPublishedAt(shared.id, now);
    await setEngagement(genuine.id, { likeCount: 3 });
    await ArticleModel.updateOne(
      { _id: shared.id },
      { $set: { 'engagement.shareCount': 10_000 } },
    ).exec();

    const response = await request(app).get('/api/trending').expect(200);
    expect(titles(response)).toEqual(['Genuine Engagement', 'Shares Only']);
  });

  it('counts views towards the score (Phase 10 decision BD-8)', async () => {
    const now = new Date();
    const read = await publishedArticleWithMeta(app, people, { title: 'Widely Read' });
    const liked = await publishedArticleWithMeta(app, people, { title: 'Lightly Liked' });
    await setPublishedAt(read.id, now);
    await setPublishedAt(liked.id, now);
    await setViews(read.id, 10);
    await setEngagement(liked.id, { likeCount: 3 });

    const response = await request(app).get('/api/trending').expect(200);
    expect(titles(response)).toEqual(['Widely Read', 'Lightly Liked']);
  });

  it('weighs one view the same as one like, and below a comment or a repost', async () => {
    const now = new Date();
    const viewed = await publishedArticleWithMeta(app, people, { title: 'Six Views' });
    const liked = await publishedArticleWithMeta(app, people, { title: 'Six Likes' });
    const commented = await publishedArticleWithMeta(app, people, { title: 'Four Comments' });
    const reposted = await publishedArticleWithMeta(app, people, { title: 'Three Reposts' });

    for (const article of [viewed, liked, commented, reposted]) {
      await setPublishedAt(article.id, now);
    }

    // 6 views = 6; 6 likes = 6; 4 comments = 8; 3 reposts = 9.
    await setViews(viewed.id, 6);
    await setEngagement(liked.id, { likeCount: 6 });
    await setEngagement(commented.id, { commentCount: 4 });
    await setEngagement(reposted.id, { repostCount: 3 });

    const response = await request(app).get('/api/trending').expect(200);
    const ranked = titles(response);

    expect(ranked[0]).toBe('Three Reposts');
    expect(ranked[1]).toBe('Four Comments');
    // Six views and six likes score identically, so the `_id` tiebreak
    // decides — what matters is that both sit below the weighted signals.
    expect(ranked.slice(2).sort()).toEqual(['Six Likes', 'Six Views']);
  });

  it('combines views with engagement in one score', async () => {
    const now = new Date();
    const mixed = await publishedArticleWithMeta(app, people, { title: 'Mixed Signals' });
    const single = await publishedArticleWithMeta(app, people, { title: 'One Repost' });
    await setPublishedAt(mixed.id, now);
    await setPublishedAt(single.id, now);

    // 2 views + 2 likes = 4, against a single repost worth 3.
    await setViews(mixed.id, 2);
    await setEngagement(mixed.id, { likeCount: 2 });
    await setEngagement(single.id, { repostCount: 1 });

    const response = await request(app).get('/api/trending').expect(200);
    expect(titles(response)).toEqual(['Mixed Signals', 'One Repost']);
  });

  it('excludes a heavily viewed article published outside the 14-day window', async () => {
    const recent = await publishedArticleWithMeta(app, people, { title: 'Recent Piece' });
    const stale = await publishedArticleWithMeta(app, people, { title: 'Stale But Viewed' });
    await setPublishedAt(recent.id, new Date(Date.now() - 2 * DAY_MS));
    await setPublishedAt(stale.id, new Date(Date.now() - 15 * DAY_MS));
    await setViews(stale.id, 5_000);

    const response = await request(app).get('/api/trending').expect(200);
    expect(titles(response)).toEqual(['Recent Piece']);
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
