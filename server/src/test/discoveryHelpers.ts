import request from 'supertest';
import type { Express } from 'express';
import { ArticleModel } from '../modules/articles/article.model.js';
import { doc, type SocialActors } from './socialHelpers.js';

/**
 * Shared setup for the Phase 9 discovery suites.
 *
 * Every test needs published articles with controlled category, tags,
 * publication date and engagement counts — reaching that state means walking
 * the real publishing workflow and then adjusting timestamps/counters
 * directly, exactly like `socialHelpers.ts` does for engagement.
 */

export interface ArticleMeta {
  title?: string;
  categoryId?: string;
  tagIds?: string[];
}

/** Walk an article to PUBLISHED, optionally under a chosen category/tags. */
export async function publishedArticleWithMeta(
  app: Express,
  people: SocialActors,
  meta: ArticleMeta = {},
): Promise<{ id: string; slug: string }> {
  const created = await request(app)
    .post('/api/articles')
    .set('Cookie', people.author)
    .send({
      title: meta.title ?? 'An Article Worth Discussing',
      content: doc('A body the college can argue about.'),
      ...(meta.categoryId !== undefined ? { categoryId: meta.categoryId } : {}),
      ...(meta.tagIds !== undefined ? { tagIds: meta.tagIds } : {}),
    })
    .expect(201);

  const id = created.body.data.article.id as string;

  await request(app).post(`/api/articles/${id}/submit`).set('Cookie', people.author).expect(200);
  await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);
  await request(app)
    .post(`/api/reviews/${id}`)
    .set('Cookie', people.reviewer)
    .send({ decision: 'APPROVE', overallFeedback: 'Ready.', inlineComments: [] })
    .expect(201);
  await request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.admin).expect(200);

  const article = await ArticleModel.findById(id).exec();
  return { id, slug: article?.slug ?? '' };
}

/** Back-date a published article, for trending-window and sort tests. */
export async function setPublishedAt(articleId: string, publishedAt: Date): Promise<void> {
  await ArticleModel.updateOne(
    { _id: articleId },
    { $set: { 'publication.publishedAt': publishedAt } },
  ).exec();
}

/** Set engagement counters directly, so ranking tests do not depend on the toggle endpoints. */
export async function setEngagement(
  articleId: string,
  counts: Partial<{ likeCount: number; commentCount: number; repostCount: number }>,
): Promise<void> {
  const fields: Record<string, number> = {};
  for (const [key, value] of Object.entries(counts)) {
    if (value !== undefined) fields[`engagement.${key}`] = value;
  }
  await ArticleModel.updateOne({ _id: articleId }, { $set: fields }).exec();
}

/**
 * Set the lifetime view counter directly (Phase 10).
 *
 * Trending reads `viewStats.totalViews`, so ranking tests set the counter
 * rather than replaying hundreds of deduplicated view pings.
 */
export async function setViews(articleId: string, totalViews: number): Promise<void> {
  await ArticleModel.updateOne(
    { _id: articleId },
    { $set: { 'viewStats.totalViews': totalViews } },
  ).exec();
}

export async function createTag(app: Express, cookie: string, name: string): Promise<string> {
  const response = await request(app)
    .post('/api/tags')
    .set('Cookie', cookie)
    .send({ name })
    .expect(201);

  return response.body.data.tag.id as string;
}
