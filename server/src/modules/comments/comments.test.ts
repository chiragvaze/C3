import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { ArticleModel } from '../articles/article.model.js';
import { UserModel } from '../users/user.model.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import {
  AUTHOR,
  engagementOf,
  postComment,
  publishedArticle,
  socialActors,
  type SocialActors,
} from '../../test/socialHelpers.js';
import { CommentModel, COMMENT_MAX_LENGTH } from './comment.model.js';
import { CommentLikeModel } from '../interactions/interaction.model.js';

/**
 * Phase 8 — comments, replies and comment likes (docs/PRD.md §25).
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
// Creating and reading
// ---------------------------------------------------------------------------

describe('POST /api/articles/:id/comments', () => {
  it('posts a comment and counts it', async () => {
    const { id } = await publishedArticle(app, people);

    const response = await request(app)
      .post(`/api/articles/${id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: 'A thoughtful first comment.' })
      .expect(201);

    expect(response.body.data.comment.content).toBe('A thoughtful first comment.');
    expect(response.body.data.comment.edited).toBe(false);
    expect(response.body.data.comment.parentCommentId).toBeNull();
    expect((await engagementOf(id)).commentCount).toBe(1);
  });

  it('lets an author comment on their own article', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${id}/comments`)
      .set('Cookie', people.author)
      .send({ content: 'Thanks for reading, everyone.' })
      .expect(201);
  });

  it('rejects empty and whitespace-only content', async () => {
    const { id } = await publishedArticle(app, people);

    for (const content of ['', '   ', '\n\n']) {
      await request(app)
        .post(`/api/articles/${id}/comments`)
        .set('Cookie', people.reader)
        .send({ content })
        .expect(400);
    }

    expect((await engagementOf(id)).commentCount).toBe(0);
  });

  it('rejects content past the maximum length', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: 'x'.repeat(COMMENT_MAX_LENGTH + 1) })
      .expect(400);

    await request(app)
      .post(`/api/articles/${id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: 'x'.repeat(COMMENT_MAX_LENGTH) })
      .expect(201);
  });

  it('rejects unknown body fields', async () => {
    const { id } = await publishedArticle(app, people);

    // Mass-assignment defence: `deleted` and `likeCount` are unreachable.
    await request(app)
      .post(`/api/articles/${id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: 'Hello', likeCount: 99 })
      .expect(400);
  });

  it('refuses an anonymous caller and a non-published article', async () => {
    const { id } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${id}/comments`)
      .send({ content: 'Anonymous' })
      .expect(401);

    await ArticleModel.updateOne({ _id: id }, { $set: { status: 'UNPUBLISHED' } }).exec();
    const response = await request(app)
      .post(`/api/articles/${id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: 'Too late' })
      .expect(409);
    expect(response.body.error.code).toBe('ARTICLE_NOT_INTERACTABLE');
  });
});

describe('GET /api/articles/:id/comments', () => {
  it('is readable by anonymous visitors, with no personal state', async () => {
    const { id } = await publishedArticle(app, people);
    await postComment(app, people.reader, id, 'Public discussion.');

    const response = await request(app).get(`/api/articles/${id}/comments`).expect(200);

    expect(response.body.data.comments).toHaveLength(1);
    expect(response.body.data.comments[0].viewerHasLiked).toBeNull();
    expect(response.body.data.comments[0].viewerIsAuthor).toBe(false);
    expect(response.body.data.comments[0].author.username).toBe('reader.one');
  });

  it('marks the caller’s own comments', async () => {
    const { id } = await publishedArticle(app, people);
    await postComment(app, people.reader, id, 'Mine.');

    const response = await request(app)
      .get(`/api/articles/${id}/comments`)
      .set('Cookie', people.reader)
      .expect(200);

    expect(response.body.data.comments[0].viewerIsAuthor).toBe(true);
    expect(response.body.data.comments[0].viewerHasLiked).toBe(false);
  });

  it('paginates top-level comments', async () => {
    const { id } = await publishedArticle(app, people);
    await postComment(app, people.reader, id, 'First.');
    await postComment(app, people.reader, id, 'Second.');

    const response = await request(app)
      .get(`/api/articles/${id}/comments?page=1&limit=1`)
      .expect(200);

    expect(response.body.data.comments).toHaveLength(1);
    expect(response.body.data.total).toBe(2);
    expect(response.body.data.comments[0].content).toBe('First.');

    await request(app).get(`/api/articles/${id}/comments?limit=0`).expect(400);
  });

  it('keeps comments from an archived author, marked as a former member', async () => {
    const { id } = await publishedArticle(app, people);
    await postComment(app, people.reader, id, 'Written before archival.');

    await UserModel.updateOne(
      { email: 'reader.one@vcet.edu.in' },
      { $set: { accountStatus: 'ARCHIVED', archivedAt: new Date() } },
    ).exec();

    const response = await request(app).get(`/api/articles/${id}/comments`).expect(200);

    // Archiving an account must not rewrite discussion history (decision A13).
    expect(response.body.data.comments).toHaveLength(1);
    expect(response.body.data.comments[0].content).toBe('Written before archival.');
    expect(response.body.data.comments[0].author.isFormerMember).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Editing and deleting
// ---------------------------------------------------------------------------

describe('PATCH /api/comments/:id', () => {
  it('edits your own comment and flags it', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'First thought.');

    const response = await request(app)
      .patch(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .send({ content: 'Second thought.' })
      .expect(200);

    expect(response.body.data.comment.content).toBe('Second thought.');
    expect(response.body.data.comment.edited).toBe(true);
    expect(response.body.data.comment.editedAt).not.toBeNull();
  });

  it('refuses to edit another user’s comment', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Not yours.');

    const response = await request(app)
      .patch(`/api/comments/${commentId}`)
      .set('Cookie', people.admin)
      .send({ content: 'Hijacked.' })
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
    const stored = await CommentModel.findById(commentId).exec();
    expect(stored?.content).toBe('Not yours.');
  });

  it('refuses to edit a removed comment', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Soon gone.');

    await request(app)
      .delete(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .expect(200);

    const response = await request(app)
      .patch(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .send({ content: 'Back again.' })
      .expect(409);

    expect(response.body.error.code).toBe('COMMENT_DELETED');
  });
});

describe('DELETE /api/comments/:id', () => {
  it('soft-deletes, leaving a tombstone', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Withdrawn later.');

    await request(app)
      .delete(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .expect(200);

    const stored = await CommentModel.findById(commentId).exec();
    expect(stored).not.toBeNull();
    expect(stored?.deleted).toBe(true);
    expect(stored?.deletedAt).toBeInstanceOf(Date);

    // The tombstone is visible but discloses neither content nor author.
    const response = await request(app).get(`/api/articles/${id}/comments`).expect(200);
    expect(response.body.data.comments[0].deleted).toBe(true);
    expect(response.body.data.comments[0].content).toBe('');
    expect(response.body.data.comments[0].author).toBeNull();
    expect(JSON.stringify(response.body)).not.toContain('Withdrawn later');
  });

  it('refuses to delete another user’s comment', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Mine alone.');

    await request(app).delete(`/api/comments/${commentId}`).set('Cookie', people.admin).expect(403);

    expect((await CommentModel.findById(commentId).exec())?.deleted).toBe(false);
  });

  it('decrements the comment count exactly once', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Counted once.');
    expect((await engagementOf(id)).commentCount).toBe(1);

    await request(app)
      .delete(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .delete(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .expect(200);

    expect((await engagementOf(id)).commentCount).toBe(0);
  });

  it('does not double-decrement under concurrent deletes', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Raced.');

    await Promise.all([
      request(app).delete(`/api/comments/${commentId}`).set('Cookie', people.reader),
      request(app).delete(`/api/comments/${commentId}`).set('Cookie', people.reader),
      request(app).delete(`/api/comments/${commentId}`).set('Cookie', people.reader),
    ]);

    expect((await engagementOf(id)).commentCount).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Replies — two levels, never three
// ---------------------------------------------------------------------------

describe('replies', () => {
  it('attaches a reply to a top-level comment', async () => {
    const { id } = await publishedArticle(app, people);
    const parentId = await postComment(app, people.reader, id, 'Top level.');

    const replyId = await postComment(app, people.admin, id, 'A reply.', parentId);

    const stored = await CommentModel.findById(replyId).exec();
    expect(stored?.parentCommentId?.toString()).toBe(parentId);

    const response = await request(app).get(`/api/articles/${id}/comments`).expect(200);
    expect(response.body.data.comments).toHaveLength(1);
    expect(response.body.data.comments[0].replies).toHaveLength(1);
    expect(response.body.data.comments[0].replies[0].id).toBe(replyId);
  });

  it('flattens a reply-to-a-reply onto the same top-level comment', async () => {
    const { id } = await publishedArticle(app, people);
    const topId = await postComment(app, people.reader, id, 'Top.');
    const replyId = await postComment(app, people.admin, id, 'Reply.', topId);

    // Replying to the reply must join the same thread, not start a third
    // level (decision A2).
    const grandchildId = await postComment(app, people.reader, id, 'Reply to reply.', replyId);

    const stored = await CommentModel.findById(grandchildId).exec();
    expect(stored?.parentCommentId?.toString()).toBe(topId);
  });

  it('never stores a comment deeper than two levels', async () => {
    const { id } = await publishedArticle(app, people);
    const topId = await postComment(app, people.reader, id, 'Top.');

    let latest = await postComment(app, people.admin, id, 'Level two.', topId);
    for (let i = 0; i < 4; i += 1) {
      latest = await postComment(app, people.reader, id, `Attempt ${String(i)}.`, latest);
    }

    // Every reply's parent must itself be top-level.
    const all = await CommentModel.find({ articleId: id }).exec();
    for (const comment of all) {
      if (!comment.parentCommentId) continue;
      const parent = await CommentModel.findById(comment.parentCommentId).exec();
      expect(parent?.parentCommentId).toBeNull();
    }

    const response = await request(app).get(`/api/articles/${id}/comments`).expect(200);
    expect(response.body.data.comments).toHaveLength(1);
    expect(response.body.data.comments[0].replies).toHaveLength(5);
  });

  it('rejects a parent belonging to a different article', async () => {
    const first = await publishedArticle(app, people, 'Article One');
    const second = await publishedArticle(app, people, 'Article Two');
    const parentId = await postComment(app, people.reader, first.id, 'On article one.');

    const response = await request(app)
      .post(`/api/articles/${second.id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: 'Wrong thread.', parentCommentId: parentId })
      .expect(400);

    expect(response.body.error.fields.parentCommentId).toBeDefined();
  });

  it('rejects a reply to a removed comment', async () => {
    const { id } = await publishedArticle(app, people);
    const parentId = await postComment(app, people.reader, id, 'Going away.');
    await request(app).delete(`/api/comments/${parentId}`).set('Cookie', people.reader).expect(200);

    const response = await request(app)
      .post(`/api/articles/${id}/comments`)
      .set('Cookie', people.admin)
      .send({ content: 'Too late.', parentCommentId: parentId })
      .expect(409);

    expect(response.body.error.code).toBe('COMMENT_DELETED');
  });

  it('rejects an unknown parent', async () => {
    const { id } = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: 'Orphan.', parentCommentId: '507f1f77bcf86cd799439011' })
      .expect(400);
  });

  it('keeps replies visible when their parent is removed', async () => {
    const { id } = await publishedArticle(app, people);
    const parentId = await postComment(app, people.reader, id, 'Parent.');
    await postComment(app, people.admin, id, 'Child survives.', parentId);

    await request(app).delete(`/api/comments/${parentId}`).set('Cookie', people.reader).expect(200);

    const response = await request(app).get(`/api/articles/${id}/comments`).expect(200);
    expect(response.body.data.comments[0].deleted).toBe(true);
    expect(response.body.data.comments[0].replies[0].content).toBe('Child survives.');
  });

  it('counts replies toward the article comment count', async () => {
    const { id } = await publishedArticle(app, people);
    const parentId = await postComment(app, people.reader, id, 'One.');
    await postComment(app, people.admin, id, 'Two.', parentId);

    expect((await engagementOf(id)).commentCount).toBe(2);
  });

  it('reports threads and contributions as separate totals', async () => {
    const { id } = await publishedArticle(app, people);
    const parentId = await postComment(app, people.reader, id, 'One thread.');
    await postComment(app, people.admin, id, 'A reply.', parentId);

    const response = await request(app).get(`/api/articles/${id}/comments`).expect(200);

    // `total` paginates threads; `totalComments` is what a reader counts and
    // is the number the article card shows.
    expect(response.body.data.total).toBe(1);
    expect(response.body.data.totalComments).toBe(2);
    expect(response.body.data.totalComments).toBe((await engagementOf(id)).commentCount);
  });

  it('drops a removed comment from the contribution total', async () => {
    const { id } = await publishedArticle(app, people);
    const first = await postComment(app, people.reader, id, 'Stays.');
    const second = await postComment(app, people.reader, id, 'Goes.');
    void first;

    await request(app).delete(`/api/comments/${second}`).set('Cookie', people.reader).expect(200);

    const response = await request(app).get(`/api/articles/${id}/comments`).expect(200);

    // The tombstone is still listed, but it is no longer a contribution.
    expect(response.body.data.total).toBe(2);
    expect(response.body.data.totalComments).toBe(1);
    expect(response.body.data.totalComments).toBe((await engagementOf(id)).commentCount);
  });
});

// ---------------------------------------------------------------------------
// Comment likes
// ---------------------------------------------------------------------------

describe('POST /api/comments/:id/like', () => {
  it('likes and unlikes a comment', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Likeable.');

    const liked = await request(app)
      .post(`/api/comments/${commentId}/like`)
      .set('Cookie', people.admin)
      .expect(200);
    expect(liked.body.data).toEqual({ active: true, count: 1 });

    const unliked = await request(app)
      .post(`/api/comments/${commentId}/like`)
      .set('Cookie', people.admin)
      .expect(200);
    expect(unliked.body.data).toEqual({ active: false, count: 0 });

    expect((await CommentModel.findById(commentId).exec())?.likeCount).toBe(0);
  });

  it('lets a user like their own comment', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Self-approved.');

    await request(app)
      .post(`/api/comments/${commentId}/like`)
      .set('Cookie', people.reader)
      .expect(200);
  });

  it('counts a concurrent duplicate exactly once', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Raced.');

    await Promise.all([
      request(app).post(`/api/comments/${commentId}/like`).set('Cookie', people.admin),
      request(app).post(`/api/comments/${commentId}/like`).set('Cookie', people.admin),
    ]);

    const records = await CommentLikeModel.countDocuments({ commentId });
    expect((await CommentModel.findById(commentId).exec())?.likeCount).toBe(records);
  });

  it('refuses to like a removed comment', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Gone.');
    await request(app)
      .delete(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .expect(200);

    const response = await request(app)
      .post(`/api/comments/${commentId}/like`)
      .set('Cookie', people.admin)
      .expect(409);

    expect(response.body.error.code).toBe('COMMENT_DELETED');
  });

  it('reports the caller’s like state when reading the thread', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Tracked.');
    await request(app)
      .post(`/api/comments/${commentId}/like`)
      .set('Cookie', people.admin)
      .expect(200);

    const liker = await request(app)
      .get(`/api/articles/${id}/comments`)
      .set('Cookie', people.admin)
      .expect(200);
    expect(liker.body.data.comments[0].viewerHasLiked).toBe(true);

    const other = await request(app)
      .get(`/api/articles/${id}/comments`)
      .set('Cookie', people.reader)
      .expect(200);
    expect(other.body.data.comments[0].viewerHasLiked).toBe(false);
    expect(other.body.data.comments[0].likeCount).toBe(1);
  });

  it('refuses an anonymous caller', async () => {
    const { id } = await publishedArticle(app, people);
    const commentId = await postComment(app, people.reader, id, 'Protected.');

    await request(app).post(`/api/comments/${commentId}/like`).expect(401);
  });

  it('never leaks a private email through the comment payload', async () => {
    const { id } = await publishedArticle(app, people);
    await postComment(app, people.reader, id, 'Check the payload.');

    const response = await request(app).get(`/api/articles/${id}/comments`).expect(200);
    expect(JSON.stringify(response.body)).not.toContain(AUTHOR.email);
    expect(JSON.stringify(response.body)).not.toContain('reader.one@vcet.edu.in');
  });
});
