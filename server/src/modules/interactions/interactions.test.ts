import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { ArticleModel } from '../articles/article.model.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import {
  ADMIN,
  engagementOf,
  publishedArticle,
  socialActors,
  type SocialActors,
} from '../../test/socialHelpers.js';
import { ArticleLikeModel, BookmarkModel, RepostModel } from './interaction.model.js';

/**
 * Phase 8 — likes, reposts and bookmarks (docs/PRD.md §23, §24).
 *
 * The property these tests defend is that a counter never disagrees with the
 * interaction records behind it, however the requests arrive.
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

// ---------------------------------------------------------------------------
// Article likes
// ---------------------------------------------------------------------------

describe('POST /api/articles/:id/like', () => {
  it('likes an article on the first call', async () => {
    const { id } = await publishedArticle(app, people);

    const response = await request(app)
      .post(`/api/articles/${id}/like`)
      .set('Cookie', people.reader)
      .expect(200);

    expect(response.body.data).toEqual({ active: true, count: 1 });
    expect(await ArticleLikeModel.countDocuments({ articleId: id })).toBe(1);
    expect((await engagementOf(id)).likeCount).toBe(1);
  });

  it('removes the like on the second call', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader).expect(200);
    const response = await request(app)
      .post(`/api/articles/${id}/like`)
      .set('Cookie', people.reader)
      .expect(200);

    expect(response.body.data).toEqual({ active: false, count: 0 });
    expect(await ArticleLikeModel.countDocuments({ articleId: id })).toBe(0);
    expect((await engagementOf(id)).likeCount).toBe(0);
  });

  it('counts two different users separately', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader).expect(200);
    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.admin).expect(200);

    expect((await engagementOf(id)).likeCount).toBe(2);
  });

  it('lets an author like their own article', async () => {
    const { id } = await publishedArticle(app, people);

    // No document forbids this, and the documentation states self-action
    // prohibitions where it wants them (Phase 8 decision A1).
    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.author).expect(200);
    expect((await engagementOf(id)).likeCount).toBe(1);
  });

  it('counts a concurrent duplicate like exactly once', async () => {
    const { id } = await publishedArticle(app, people);

    await Promise.all([
      request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader),
      request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader),
      request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader),
    ]);

    // Whatever order they interleaved in, the count must match the records.
    const records = await ArticleLikeModel.countDocuments({ articleId: id });
    expect((await engagementOf(id)).likeCount).toBe(records);
    expect(records).toBeLessThanOrEqual(1);
  });

  it('keeps the counter in step under a like/unlike storm', async () => {
    const { id } = await publishedArticle(app, people);

    await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader),
      ),
    );

    const records = await ArticleLikeModel.countDocuments({ articleId: id });
    expect((await engagementOf(id)).likeCount).toBe(records);
  });

  it('enforces the unique index at the database level', async () => {
    const { id } = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader).expect(200);

    const existing = await ArticleLikeModel.findOne({ articleId: id }).exec();

    // docs/PRD.md §23.1: "Prevent duplicate likes at database level."
    await expect(
      ArticleLikeModel.create({ articleId: id, userId: existing?.userId }),
    ).rejects.toThrow();
  });

  it('refuses an anonymous caller', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app).post(`/api/articles/${id}/like`).expect(401);
    expect((await engagementOf(id)).likeCount).toBe(0);
  });

  it.each([['APPROVED'], ['DRAFT'], ['UNPUBLISHED'], ['SUBMITTED']] as const)(
    'refuses to like a %s article',
    async (status) => {
      const { id } = await publishedArticle(app, people);
      await ArticleModel.updateOne({ _id: id }, { $set: { status } }).exec();

      const response = await request(app)
        .post(`/api/articles/${id}/like`)
        .set('Cookie', people.reader)
        .expect(409);

      expect(response.body.error.code).toBe('ARTICLE_NOT_INTERACTABLE');
      expect(await ArticleLikeModel.countDocuments({ articleId: id })).toBe(0);
    },
  );

  it('returns 404 for an unknown article', async () => {
    await request(app)
      .post('/api/articles/507f1f77bcf86cd799439011/like')
      .set('Cookie', people.reader)
      .expect(404);
  });
});

// ---------------------------------------------------------------------------
// Reposts
// ---------------------------------------------------------------------------

describe('POST /api/articles/:id/repost', () => {
  it('reposts and un-reposts', async () => {
    const { id } = await publishedArticle(app, people);

    const first = await request(app)
      .post(`/api/articles/${id}/repost`)
      .set('Cookie', people.reader)
      .expect(200);
    expect(first.body.data).toEqual({ active: true, count: 1 });
    expect((await engagementOf(id)).repostCount).toBe(1);

    const second = await request(app)
      .post(`/api/articles/${id}/repost`)
      .set('Cookie', people.reader)
      .expect(200);
    expect(second.body.data).toEqual({ active: false, count: 0 });
    expect((await engagementOf(id)).repostCount).toBe(0);
  });

  it('stores a reference, never a copy of the article', async () => {
    const { id } = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${id}/repost`).set('Cookie', people.reader).expect(200);

    const repost = await RepostModel.findOne({ articleId: id }).lean().exec();

    // docs/PRD.md §23.2: a repost references the original rather than
    // duplicating its content.
    expect(Object.keys(repost ?? {}).sort()).toEqual(
      ['_id', '__v', 'articleId', 'createdAt', 'userId'].sort(),
    );
  });

  it('counts a concurrent duplicate repost exactly once', async () => {
    const { id } = await publishedArticle(app, people);

    await Promise.all([
      request(app).post(`/api/articles/${id}/repost`).set('Cookie', people.reader),
      request(app).post(`/api/articles/${id}/repost`).set('Cookie', people.reader),
    ]);

    const records = await RepostModel.countDocuments({ articleId: id });
    expect((await engagementOf(id)).repostCount).toBe(records);
  });

  it('refuses a non-published article and an anonymous caller', async () => {
    const { id } = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${id}/repost`).expect(401);

    await ArticleModel.updateOne({ _id: id }, { $set: { status: 'UNPUBLISHED' } }).exec();
    await request(app).post(`/api/articles/${id}/repost`).set('Cookie', people.reader).expect(409);
  });

  it('shows the repost on the profile with the original author intact', async () => {
    const { id } = await publishedArticle(app, people, 'A Repostable Piece');
    await request(app).post(`/api/articles/${id}/repost`).set('Cookie', people.reader).expect(200);

    const response = await request(app).get('/api/users/reader.one').expect(200);

    expect(response.body.data.repostTotal).toBe(1);
    expect(response.body.data.reposts[0].id).toBe(id);
    // Attribution stays with whoever wrote it (docs/PRD.md §23.2).
    expect(response.body.data.reposts[0].author.username).toBe('asha.patil');
  });
});

// ---------------------------------------------------------------------------
// Bookmarks
// ---------------------------------------------------------------------------

describe('POST /api/articles/:id/bookmark', () => {
  it('saves and unsaves', async () => {
    const { id } = await publishedArticle(app, people);

    const saved = await request(app)
      .post(`/api/articles/${id}/bookmark`)
      .set('Cookie', people.reader)
      .expect(200);
    expect(saved.body.data).toEqual({ active: true });

    const unsaved = await request(app)
      .post(`/api/articles/${id}/bookmark`)
      .set('Cookie', people.reader)
      .expect(200);
    expect(unsaved.body.data).toEqual({ active: false });
    expect(await BookmarkModel.countDocuments({ articleId: id })).toBe(0);
  });

  it('publishes no bookmark count anywhere', async () => {
    const { id, slug } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${id}/bookmark`)
      .set('Cookie', people.reader)
      .expect(200);

    const response = await request(app).get(`/api/articles/${slug}`).expect(200);

    // Bookmarks are private (docs/PRD.md §24, decision A6).
    expect(JSON.stringify(response.body)).not.toContain('bookmarkCount');
    expect((await engagementOf(id)).likeCount).toBe(0);
  });

  it('handles concurrent duplicates without creating two records', async () => {
    const { id } = await publishedArticle(app, people);

    await Promise.all([
      request(app).post(`/api/articles/${id}/bookmark`).set('Cookie', people.reader),
      request(app).post(`/api/articles/${id}/bookmark`).set('Cookie', people.reader),
    ]);

    expect(await BookmarkModel.countDocuments({ articleId: id })).toBeLessThanOrEqual(1);
  });

  it('refuses a non-published article and an anonymous caller', async () => {
    const { id } = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${id}/bookmark`).expect(401);

    await ArticleModel.updateOne({ _id: id }, { $set: { status: 'APPROVED' } }).exec();
    await request(app)
      .post(`/api/articles/${id}/bookmark`)
      .set('Cookie', people.reader)
      .expect(409);
  });
});

describe('GET /api/me/saved', () => {
  it('returns only the calling user’s saved articles', async () => {
    const mine = await publishedArticle(app, people, 'Saved By Reader');
    const theirs = await publishedArticle(app, people, 'Saved By Admin');

    await request(app)
      .post(`/api/articles/${mine.id}/bookmark`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .post(`/api/articles/${theirs.id}/bookmark`)
      .set('Cookie', people.admin)
      .expect(200);

    const response = await request(app)
      .get('/api/me/saved')
      .set('Cookie', people.reader)
      .expect(200);

    const ids = (response.body.data.articles as { id: string }[]).map((a) => a.id);
    expect(ids).toEqual([mine.id]);
  });

  it('hides an article that is no longer published', async () => {
    const { id } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${id}/bookmark`)
      .set('Cookie', people.reader)
      .expect(200);

    await request(app)
      .post(`/api/articles/${id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    const response = await request(app)
      .get('/api/me/saved')
      .set('Cookie', people.reader)
      .expect(200);

    // Saved Articles must not become a way to keep reading withdrawn content.
    expect(response.body.data.articles).toEqual([]);
    // The bookmark record itself survives the unpublication.
    expect(await BookmarkModel.countDocuments({ articleId: id })).toBe(1);
  });

  it('paginates', async () => {
    const first = await publishedArticle(app, people, 'Saved One');
    const second = await publishedArticle(app, people, 'Saved Two');

    for (const article of [first, second]) {
      await request(app)
        .post(`/api/articles/${article.id}/bookmark`)
        .set('Cookie', people.reader)
        .expect(200);
    }

    const page = await request(app)
      .get('/api/me/saved?page=1&limit=1')
      .set('Cookie', people.reader)
      .expect(200);

    expect(page.body.data.articles).toHaveLength(1);
    expect(page.body.data.total).toBe(2);
    // Newest save first.
    expect(page.body.data.articles[0].id).toBe(second.id);

    await request(app).get('/api/me/saved?limit=0').set('Cookie', people.reader).expect(400);
    await request(app).get('/api/me/saved?limit=999').set('Cookie', people.reader).expect(400);
  });

  it('is unreachable without a session', async () => {
    await request(app).get('/api/me/saved').expect(401);
  });
});

// ---------------------------------------------------------------------------
// Viewer state on public payloads
// ---------------------------------------------------------------------------

describe('viewer interaction state', () => {
  it('is null for an anonymous reader but counts are present', async () => {
    const { id, slug } = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader).expect(200);

    const detail = await request(app).get(`/api/articles/${slug}`).expect(200);
    expect(detail.body.data.article.viewer).toBeNull();
    expect(detail.body.data.article.engagement.likeCount).toBe(1);

    const list = await request(app).get('/api/articles').expect(200);
    expect(list.body.data.articles[0].viewer).toBeNull();
    expect(list.body.data.articles[0].engagement.likeCount).toBe(1);
  });

  it('reflects only the calling user’s own interactions', async () => {
    const { id, slug } = await publishedArticle(app, people);

    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader).expect(200);
    await request(app)
      .post(`/api/articles/${id}/bookmark`)
      .set('Cookie', people.reader)
      .expect(200);

    const reader = await request(app)
      .get(`/api/articles/${slug}`)
      .set('Cookie', people.reader)
      .expect(200);
    expect(reader.body.data.article.viewer).toEqual({
      liked: true,
      bookmarked: true,
      reposted: false,
    });

    // A different signed-in user sees the same counts but their own state.
    const other = await request(app)
      .get(`/api/articles/${slug}`)
      .set('Cookie', people.admin)
      .expect(200);
    expect(other.body.data.article.viewer).toEqual({
      liked: false,
      bookmarked: false,
      reposted: false,
    });
    expect(other.body.data.article.engagement.likeCount).toBe(1);
  });

  it('never publishes shareCount, bookmarkCount or viewStats', async () => {
    const { id, slug } = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader).expect(200);

    for (const path of [`/api/articles/${slug}`, '/api/articles', '/api/users/asha.patil']) {
      const response = await request(app).get(path).expect(200);
      const body = JSON.stringify(response.body);

      expect(body).not.toContain('shareCount');
      expect(body).not.toContain('bookmarkCount');
      expect(body).not.toContain('viewStats');
      expect(body).not.toContain('totalViews');
      expect(body).not.toContain('removalRequested');
      expect(body).not.toContain('reviewerId');
      expect(body).not.toContain(ADMIN.email);
    }
  });

  it('leaves shareCount untouched on the document', async () => {
    const { id } = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${id}/like`).set('Cookie', people.reader).expect(200);

    // Sharing is client-only in this phase (decision A7): the field stays at
    // its default for a future analytics phase.
    expect((await engagementOf(id)).shareCount).toBe(0);
  });
});
