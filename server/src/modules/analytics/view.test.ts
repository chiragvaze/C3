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
import { bucketStartFor } from './analytics.repository.js';
import { ANALYTICS_COOKIE_NAME, VIEW_DEDUP_WINDOW_MS } from './analytics.constants.js';

/**
 * View tracking (docs/API.md §7, docs/PRD.md §28, Phase 10 decisions BD-2,
 * BD-3, BD-5, BD-12).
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

async function viewsOf(articleId: string): Promise<number> {
  const article = await ArticleModel.findById(articleId).exec();
  return article?.viewStats?.totalViews ?? 0;
}

function eventCount(articleId: string): Promise<number> {
  return ArticleViewEventModel.countDocuments({ articleId }).exec();
}

describe('POST /api/articles/:id/view — recording', () => {
  it('records an anonymous view and increments the lifetime counter once', async () => {
    const article = await publishedArticle(app, people);

    const response = await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    expect(response.body.data).toEqual({ recorded: true });
    expect(await viewsOf(article.id)).toBe(1);
    expect(await eventCount(article.id)).toBe(1);
  });

  it('issues an HttpOnly analytics cookie to an anonymous reader', async () => {
    const article = await publishedArticle(app, people);

    const response = await request(app).post(`/api/articles/${article.id}/view`).expect(200);
    const setCookie = (response.headers['set-cookie'] as unknown as string[]) ?? [];
    const analyticsCookie = setCookie.find((cookie) =>
      cookie.startsWith(`${ANALYTICS_COOKIE_NAME}=`),
    );

    expect(analyticsCookie).toBeDefined();
    expect(analyticsCookie).toContain('HttpOnly');
  });

  it('records a signed-in reader’s view', async () => {
    const article = await publishedArticle(app, people);

    const response = await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    expect(response.body.data.recorded).toBe(true);
    expect(await viewsOf(article.id)).toBe(1);
  });

  it('counts a reviewer and an admin like any other reader', async () => {
    const article = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reviewer)
      .expect(200);
    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.admin)
      .expect(200);

    expect(await viewsOf(article.id)).toBe(2);
  });

  it('counts two different anonymous visitors separately', async () => {
    const article = await publishedArticle(app, people);

    // Two bare requests carry no shared analytics cookie, so they are two
    // visitors rather than one refreshing.
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    expect(await viewsOf(article.id)).toBe(2);
  });

  it('never returns the article’s view count', async () => {
    const article = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    const response = await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    expect(Object.keys(response.body.data)).toEqual(['recorded']);
    expect(JSON.stringify(response.body)).not.toContain('totalViews');
  });

  it('applies a rate limiter to the endpoint', async () => {
    const article = await publishedArticle(app, people);

    const response = await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    // `express-rate-limit` advertises its policy in standard headers, so
    // their presence proves the limiter middleware actually ran.
    const headers = response.headers as Record<string, string | undefined>;
    const advertised = headers['ratelimit'] ?? headers['ratelimit-limit'];
    expect(advertised).toBeDefined();
  });
});

describe('POST /api/articles/:id/view — deduplication', () => {
  it('ignores a repeat view from the same anonymous visitor inside the window', async () => {
    const article = await publishedArticle(app, people);
    const visitor = request.agent(app);

    const first = await visitor.post(`/api/articles/${article.id}/view`).expect(200);
    const second = await visitor.post(`/api/articles/${article.id}/view`).expect(200);

    expect(first.body.data.recorded).toBe(true);
    expect(second.body.data.recorded).toBe(false);
    expect(await viewsOf(article.id)).toBe(1);
    expect(await eventCount(article.id)).toBe(1);
  });

  it('ignores a repeat view from the same signed-in reader inside the window', async () => {
    const article = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);
    const second = await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    expect(second.body.data.recorded).toBe(false);
    expect(await viewsOf(article.id)).toBe(1);
  });

  it('counts the same reader again once the 24-hour window has passed', async () => {
    const article = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    // Age the stored event past the window, exactly as the passage of a day
    // would: both the timestamp and the bucket it was filed under move back.
    const aged = new Date(Date.now() - VIEW_DEDUP_WINDOW_MS - 60_000);
    await ArticleViewEventModel.updateMany(
      { articleId: article.id },
      { $set: { timestamp: aged, bucketStart: bucketStartFor(aged) } },
    ).exec();

    const second = await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    expect(second.body.data.recorded).toBe(true);
    expect(await viewsOf(article.id)).toBe(2);
    expect(await eventCount(article.id)).toBe(2);
  });

  it('deduplicates per article: the same reader counts once on each article', async () => {
    const first = await publishedArticle(app, people, 'First Article');
    const second = await publishedArticle(app, people, 'Second Article');

    await request(app)
      .post(`/api/articles/${first.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .post(`/api/articles/${second.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    expect(await viewsOf(first.id)).toBe(1);
    expect(await viewsOf(second.id)).toBe(1);
  });

  it('never increments twice under concurrent duplicate requests', async () => {
    const article = await publishedArticle(app, people);

    const responses = await Promise.all([
      request(app).post(`/api/articles/${article.id}/view`).set('Cookie', people.reader),
      request(app).post(`/api/articles/${article.id}/view`).set('Cookie', people.reader),
      request(app).post(`/api/articles/${article.id}/view`).set('Cookie', people.reader),
    ]);

    const recorded = responses.filter((response) => response.body.data.recorded === true);

    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(recorded).toHaveLength(1);
    expect(await eventCount(article.id)).toBe(1);
    expect(await viewsOf(article.id)).toBe(1);
  });
});

describe('POST /api/articles/:id/view — self views (BD-5)', () => {
  it('does not count the author viewing their own article', async () => {
    const article = await publishedArticle(app, people);

    const response = await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.author)
      .expect(200);

    expect(response.body.data.recorded).toBe(false);
    expect(await viewsOf(article.id)).toBe(0);
    expect(await eventCount(article.id)).toBe(0);
  });

  it('still counts other readers on an article whose author has viewed it', async () => {
    const article = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.author)
      .expect(200);
    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    expect(await viewsOf(article.id)).toBe(1);
  });
});

describe('POST /api/articles/:id/view — non-published articles (BD-12)', () => {
  it('refuses a view on a draft and records nothing', async () => {
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Unpublished Draft' })
      .expect(201);

    const id = created.body.data.article.id as string;

    const response = await request(app).post(`/api/articles/${id}/view`).expect(409);

    expect(response.body.error.code).toBe('ARTICLE_NOT_INTERACTABLE');
    expect(await viewsOf(id)).toBe(0);
    expect(await eventCount(id)).toBe(0);
  });

  it.each([
    'SUBMITTED',
    'UNDER_REVIEW',
    'CHANGES_REQUESTED',
    'RESUBMITTED',
    'REJECTED',
    'APPROVED',
    'SCHEDULED',
    'UNPUBLISHED',
  ])('refuses a view while the article is %s', async (status) => {
    const article = await publishedArticle(app, people);
    await ArticleModel.updateOne({ _id: article.id }, { $set: { status } }).exec();

    await request(app).post(`/api/articles/${article.id}/view`).expect(409);

    expect(await viewsOf(article.id)).toBe(0);
    expect(await eventCount(article.id)).toBe(0);
  });

  it('stops counting once an article is unpublished', async () => {
    const article = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    await request(app)
      .post(`/api/articles/${article.id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    await request(app).post(`/api/articles/${article.id}/view`).expect(409);

    // The lifetime figure keeps the view it legitimately earned.
    expect(await viewsOf(article.id)).toBe(1);
  });

  it('returns 404 for an unknown or malformed article id', async () => {
    await request(app).post('/api/articles/000000000000000000000000/view').expect(404);
    await request(app).post('/api/articles/not-an-id/view').expect(404);
  });
});
