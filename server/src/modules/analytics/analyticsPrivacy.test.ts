import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import { socialActors, publishedArticle, type SocialActors } from '../../test/socialHelpers.js';
import { ArticleViewEventModel } from './articleViewEvent.model.js';
import { ANALYTICS_COOKIE_NAME } from './analytics.constants.js';

/**
 * Privacy regressions (docs/PRD.md §4, §10, §28; docs/SECURITY.md §19;
 * docs/UI-UX.md §5).
 *
 * Two promises are under test: the public never learns an article's view
 * count, and nobody — author or Admin — ever learns who did the viewing.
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

/** Field names that exist only inside `article_view_events`. */
const PRIVATE_VIEW_FIELDS = [
  'viewerUserId',
  'anonymousVisitorKey',
  'sessionKey',
  'identityKey',
  'bucketStart',
];

function assertNoPrivateViewData(body: unknown): void {
  const serialised = JSON.stringify(body);
  for (const field of PRIVATE_VIEW_FIELDS) {
    expect(serialised).not.toContain(field);
  }
  expect(serialised).not.toContain('@vcet.edu.in');
}

describe('view counts never reach a public surface', () => {
  it.each([
    ['the public article list', '/api/articles'],
    ['Explore', '/api/explore'],
    ['Trending', '/api/trending'],
    ['Featured', '/api/featured'],
  ])('%s exposes no viewStats', async (_label, path) => {
    const article = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    const response = await request(app).get(path).expect(200);

    expect(JSON.stringify(response.body)).not.toContain('viewStats');
    expect(JSON.stringify(response.body)).not.toContain('totalViews');
    assertNoPrivateViewData(response.body);
  });

  it('the by-slug article read exposes no viewStats, even to its author', async () => {
    const article = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    const anonymous = await request(app).get(`/api/articles/${article.slug}`).expect(200);
    const asAuthor = await request(app)
      .get(`/api/articles/${article.slug}`)
      .set('Cookie', people.author)
      .expect(200);

    for (const response of [anonymous, asAuthor]) {
      expect(JSON.stringify(response.body)).not.toContain('viewStats');
      expect(JSON.stringify(response.body)).not.toContain('totalViews');
      assertNoPrivateViewData(response.body);
    }
  });

  it('the personalized feed and saved list expose no viewStats', async () => {
    const article = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);
    await request(app)
      .post(`/api/articles/${article.id}/bookmark`)
      .set('Cookie', people.reader)
      .expect(200);

    const feed = await request(app).get('/api/me/feed').set('Cookie', people.reader).expect(200);
    const saved = await request(app).get('/api/me/saved').set('Cookie', people.reader).expect(200);

    for (const response of [feed, saved]) {
      expect(JSON.stringify(response.body)).not.toContain('viewStats');
      assertNoPrivateViewData(response.body);
    }
  });

  it('a public profile exposes no viewStats', async () => {
    const article = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    const response = await request(app).get('/api/users/asha.patil').expect(200);

    expect(JSON.stringify(response.body)).not.toContain('viewStats');
    assertNoPrivateViewData(response.body);
  });
});

describe('viewer identities never leave the database', () => {
  it('stores no IP address and no user-agent fingerprint', async () => {
    const article = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('User-Agent', 'PrivacyProbe/1.0')
      .set('X-Forwarded-For', '203.0.113.7')
      .expect(200);

    const event = await ArticleViewEventModel.findOne({ articleId: article.id }).lean().exec();
    const serialised = JSON.stringify(event);

    expect(event).not.toBeNull();
    expect(serialised).not.toContain('203.0.113.7');
    expect(serialised).not.toContain('PrivacyProbe');
    expect(Object.keys(event ?? {}).sort()).toEqual([
      '__v',
      '_id',
      'anonymousVisitorKey',
      'articleId',
      'bucketStart',
      'identityKey',
      'sessionKey',
      'timestamp',
      'viewerUserId',
    ]);
  });

  it('never echoes the analytics cookie value in a response body', async () => {
    const article = await publishedArticle(app, people);

    const first = await request(app).post(`/api/articles/${article.id}/view`).expect(200);
    const setCookie = (first.headers['set-cookie'] as unknown as string[]) ?? [];
    const cookie = setCookie.find((value) => value.startsWith(`${ANALYTICS_COOKIE_NAME}=`)) ?? '';
    const visitorKey = cookie.split(';')[0]?.split('=')[1] ?? '';

    expect(visitorKey.length).toBeGreaterThan(0);
    expect(JSON.stringify(first.body)).not.toContain(visitorKey);

    const analytics = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.author)
      .expect(200);

    expect(JSON.stringify(analytics.body)).not.toContain(visitorKey);
  });

  it('author analytics carry no viewer identity and no email', async () => {
    const article = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    const response = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.author)
      .expect(200);

    assertNoPrivateViewData(response.body);
  });

  it('admin analytics carry no viewer identity and no email', async () => {
    const article = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    const overview = await request(app)
      .get('/api/admin/analytics/overview')
      .set('Cookie', people.admin)
      .expect(200);
    const articles = await request(app)
      .get('/api/admin/analytics/articles')
      .set('Cookie', people.admin)
      .expect(200);

    assertNoPrivateViewData(overview.body);
    assertNoPrivateViewData(articles.body);
  });

  it('exposes no raw view events through any analytics endpoint', async () => {
    const article = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    const author = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.author)
      .expect(200);
    const admin = await request(app)
      .get('/api/admin/analytics/articles')
      .set('Cookie', people.admin)
      .expect(200);

    for (const response of [author, admin]) {
      expect(JSON.stringify(response.body)).not.toContain('events');
      expect(JSON.stringify(response.body)).not.toContain('timestamp');
    }
  });
});
