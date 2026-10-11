import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import { UserModel } from '../users/user.model.js';
import { ArticleModel } from '../articles/article.model.js';
import { ArticleVersionModel } from '../articles/articleVersion.model.js';
import { ReviewModel } from './review.model.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport, STUDENT_REGISTRATION, findCookie } from '../../test/helpers.js';
import type { UserRole } from '../users/user.types.js';
import type { TipTapNode } from '../articles/tiptapContent.js';
import {
  QUOTE_CONTEXT_LENGTH,
  anchorInlineComment,
  indexDocument,
  normalizeQuote,
  textBetween,
} from './inlineAnchor.js';

/**
 * Inline review annotations (docs/DATABASE.md §5, docs/PRD.md §20).
 *
 * The server never trusts a comment's offsets on their own: the passage they
 * enclose in the stored version must be the text the reviewer selected, and
 * the server derives the surrounding context used to re-find the passage in
 * later versions. Reviews remain append-only.
 */

// ---------------------------------------------------------------------------
// Unit: the position and text model
// ---------------------------------------------------------------------------

const p = (...content: TipTapNode[]): TipTapNode => ({ type: 'paragraph', content });
const t = (text: string): TipTapNode => ({ type: 'text', text });
const docOf = (...content: TipTapNode[]): TipTapNode => ({ type: 'doc', content });

describe('inline anchor model', () => {
  it('uses ProseMirror positions: a paragraph opens at 0 and its text starts at 1', () => {
    const index = indexDocument(docOf(p(t('Hello world'))));

    expect(textBetween(index, 1, 6)).toBe('Hello');
    expect(textBetween(index, 7, 12)).toBe('world');
    // paragraph(open) + 11 characters + paragraph(close)
    expect(index.size).toBe(13);
  });

  it('counts nested blocks, marks-split text, leaves and hard breaks', () => {
    // doc
    //   heading(open 0) "Title" 1–5 (close 6)
    //   bulletList(open 7) listItem(open 8) paragraph(open 9) "One" 10–12 (close 13)
    //     (listItem close 14) (bulletList close 15)
    //   horizontalRule 16
    //   paragraph(open 17) "Bold" 18–21, "end" 22–24, hardBreak 25, "next" 26–29 (close 30)
    const doc = docOf(
      { type: 'heading', attrs: { level: 2 }, content: [t('Title')] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('One'))] }] },
      { type: 'horizontalRule' },
      p(
        { type: 'text', text: 'Bold', marks: [{ type: 'bold' }] },
        t('end'),
        { type: 'hardBreak' },
        t('next'),
      ),
    );
    const index = indexDocument(doc);

    expect(textBetween(index, 1, 6)).toBe('Title');
    expect(textBetween(index, 10, 13)).toBe('One');
    expect(textBetween(index, 18, 25)).toBe('Boldend');
    expect(textBetween(index, 22, 30)).toBe('end next');
    expect(index.size).toBe(31);
  });

  it('reads a selection across blocks with the words separated, whatever the separator', () => {
    const index = indexDocument(docOf(p(t('First para.')), p(t('Second para.'))));
    // "para." in the first block through "Second" in the next.
    const passage = textBetween(index, 7, 21);

    expect(passage).toBe('para. Second');
    expect(normalizeQuote('para.\n\nSecond')).toBe(passage);
    expect(normalizeQuote('para.Second')).not.toBe(passage);
  });

  it('accepts a matching comment and derives bounded context either side', () => {
    const body = 'Technology is changing the world very fast. Everyone agrees on that point.';
    const index = indexDocument(docOf(p(t(body))));
    const start = body.indexOf('changing') + 1;

    const result = anchorInlineComment(index, {
      from: start,
      to: start + 'changing the world'.length,
      selectedText: 'changing the world',
    });

    expect(result).toEqual({
      ok: true,
      quotePrefix: 'Technology is',
      quoteSuffix: 'very fast. Everyone agrees on th',
    });
    if (result.ok) expect(result.quoteSuffix).toHaveLength(QUOTE_CONTEXT_LENGTH);
  });

  it.each([
    ['an empty range', { from: 5, to: 5, selectedText: 'x' }],
    ['a reversed range', { from: 6, to: 2, selectedText: 'x' }],
    ['a range past the end', { from: 1, to: 999, selectedText: 'Hello' }],
    ['text that is not at that range', { from: 1, to: 6, selectedText: 'world' }],
    ['a range that encloses only block boundaries', { from: 12, to: 13, selectedText: ' ' }],
  ])('rejects %s', (_label, input) => {
    const index = indexDocument(docOf(p(t('Hello world'))));
    expect(anchorInlineComment(index, input).ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Integration
// ---------------------------------------------------------------------------

const mailbox = new CapturingEmailTransport();
let app: Express;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(async () => {
  mailbox.reset();
  await seedCategories();
});

async function signInAs(role: UserRole, overrides: Record<string, unknown>): Promise<string> {
  const registration = { ...STUDENT_REGISTRATION, ...overrides };
  await request(app).post('/api/auth/register').send(registration).expect(201);
  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);
  if (role !== 'STUDENT') {
    await UserModel.updateOne({ email: registration['email'] }, { $set: { role } });
  }
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: registration['email'], password: registration['password'] })
    .expect(200);
  return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

const BODY_ONE = 'Technology is changing the world very fast.';
const BODY_TWO = 'Every student should learn to program by the end of first year.';
const CONTENT = docOf(p(t(BODY_ONE)), p(t(BODY_TWO)));

/** ProseMirror range of `phrase` inside the paragraph that starts at `paraStart`. */
function range(body: string, phrase: string, paraStart: number) {
  const offset = body.indexOf(phrase);
  return { from: paraStart + 1 + offset, to: paraStart + 1 + offset + phrase.length };
}
// Paragraph one opens at 0; it is BODY_ONE.length + 2 positions long.
const PARA_TWO_START = BODY_ONE.length + 2;

interface Setup {
  author: string;
  reviewer: string;
  other: string;
  admin: string;
  stranger: string;
  articleId: string;
}

async function underReview(): Promise<Setup> {
  const author = await signInAs('STUDENT', {});
  const reviewer = await signInAs('REVIEWER', {
    email: 'rev.one@vcet.edu.in',
    username: 'rev.one',
    collegeId: 'R1',
  });
  const other = await signInAs('REVIEWER', {
    email: 'rev.two@vcet.edu.in',
    username: 'rev.two',
    collegeId: 'R2',
  });
  const admin = await signInAs('ADMIN', {
    email: 'admin.one@vcet.edu.in',
    username: 'admin.one',
    collegeId: 'A1',
  });
  const stranger = await signInAs('STUDENT', {
    email: 'stranger@vcet.edu.in',
    username: 'stranger',
    collegeId: 'S9',
  });

  const created = await request(app)
    .post('/api/articles')
    .set('Cookie', author)
    .send({ title: 'Annotated Article', content: CONTENT })
    .expect(201);
  const articleId = created.body.data.article.id as string;
  await request(app).post(`/api/articles/${articleId}/submit`).set('Cookie', author).expect(200);
  await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewer).expect(200);

  return { author, reviewer, other, admin, stranger, articleId };
}

function annotation(phrase: string, comment: string, body = BODY_ONE, paraStart = 0) {
  return { ...range(body, phrase, paraStart), selectedText: phrase, comment, errorType: 'FACTUAL' };
}

describe('submitting a review with inline annotations', () => {
  it('stores each annotation with its passage, comment and server-derived context', async () => {
    const s = await underReview();

    const response = await request(app)
      .post(`/api/reviews/${s.articleId}`)
      .set('Cookie', s.reviewer)
      .send({
        decision: 'REQUEST_CHANGES',
        overallFeedback: 'Good start; please support the claims.',
        inlineComments: [
          annotation(
            'Technology is changing the world very fast.',
            'Please provide a credible source and a specific example.',
          ),
          // Overlaps the first.
          annotation('changing the world', 'Changing it how?'),
          annotation('learn to program', 'Which language?', BODY_TWO, PARA_TWO_START),
        ],
      })
      .expect(201);

    const comments = response.body.data.review.inlineComments;
    expect(comments).toHaveLength(3);
    expect(comments[0]).toMatchObject({
      selectedText: 'Technology is changing the world very fast.',
      comment: 'Please provide a credible source and a specific example.',
      quotePrefix: '',
      quoteSuffix: 'Every student should learn to pr',
    });
    expect(comments[1]).toMatchObject({
      quotePrefix: 'Technology is',
      quoteSuffix: 'very fast. Every student should',
    });
    expect(comments[2]).toMatchObject({
      selectedText: 'learn to program',
      quotePrefix: 'very fast. Every student should',
      quoteSuffix: 'by the end of first year.',
    });
    // General feedback is untouched and separate.
    expect(response.body.data.review.overallFeedback).toBe(
      'Good start; please support the claims.',
    );
  });

  it('leaves the article content exactly as it was', async () => {
    const s = await underReview();
    const article = await ArticleModel.findById(s.articleId).exec();
    const before = await ArticleVersionModel.findById(article?.currentVersionId).lean().exec();

    await request(app)
      .post(`/api/reviews/${s.articleId}`)
      .set('Cookie', s.reviewer)
      .send({
        decision: 'REQUEST_CHANGES',
        overallFeedback: 'Changes, please.',
        inlineComments: [annotation('changing the world', '<b>not markup</b>')],
      })
      .expect(201);

    const after = await ArticleVersionModel.findById(article?.currentVersionId).lean().exec();
    expect(after?.content).toEqual(before?.content);
    expect(after?.content).toEqual(CONTENT);

    // The comment is stored as the plain text it was sent as.
    const review = await ReviewModel.findOne({ articleId: s.articleId }).lean().exec();
    expect(review?.inlineComments[0]?.comment).toBe('<b>not markup</b>');
  });

  it.each([
    ['offsets past the end of the article', { from: 400, to: 410, selectedText: 'nowhere' }],
    [
      'offsets that enclose different text',
      { ...range(BODY_ONE, 'changing', 0), selectedText: 'very' },
    ],
    ['an empty passage', { from: 3, to: 3, selectedText: 'x' }],
  ])('rejects %s without applying the decision', async (_label, bad) => {
    const s = await underReview();

    const response = await request(app)
      .post(`/api/reviews/${s.articleId}`)
      .set('Cookie', s.reviewer)
      .send({
        decision: 'REJECT',
        overallFeedback: 'No.',
        inlineComments: [
          annotation('changing the world', 'Fine.'),
          { ...bad, comment: 'Broken.', errorType: 'OTHER' },
        ],
      })
      .expect(400);

    expect(response.body.error.fields).toHaveProperty(['inlineComments.1']);
    expect(response.body.error.fields).not.toHaveProperty(['inlineComments.0']);

    // Nothing happened: still under review, still locked to this reviewer.
    const article = await ArticleModel.findById(s.articleId).exec();
    expect(article?.status).toBe('UNDER_REVIEW');
    expect(await ReviewModel.countDocuments({ articleId: s.articleId }).exec()).toBe(0);
  });

  it('rejects malformed annotation payloads at the boundary', async () => {
    const s = await underReview();
    const base = annotation('changing the world', 'ok');

    for (const bad of [
      { ...base, from: -1 },
      { ...base, to: 2_000_000 },
      { ...base, from: 1.5 },
      { ...base, comment: 'x'.repeat(2001) },
      { ...base, selectedText: 'x'.repeat(2001) },
      { ...base, quotePrefix: 'client-supplied context is not accepted' },
      { ...base, articleId: s.articleId },
    ]) {
      await request(app)
        .post(`/api/reviews/${s.articleId}`)
        .set('Cookie', s.reviewer)
        .send({ decision: 'APPROVE', overallFeedback: '', inlineComments: [bad] })
        .expect(400);
    }
  });

  it('refuses anyone but the reviewer holding the lock', async () => {
    const s = await underReview();
    const payload = {
      decision: 'REQUEST_CHANGES',
      overallFeedback: 'Hijack.',
      inlineComments: [annotation('changing the world', 'Not mine to make.')],
    };

    await request(app).post(`/api/reviews/${s.articleId}`).send(payload).expect(401);
    await request(app)
      .post(`/api/reviews/${s.articleId}`)
      .set('Cookie', s.author)
      .send(payload)
      .expect(403);
    await request(app)
      .post(`/api/reviews/${s.articleId}`)
      .set('Cookie', s.stranger)
      .send(payload)
      .expect(403);
    await request(app)
      .post(`/api/reviews/${s.articleId}`)
      .set('Cookie', s.other)
      .send(payload)
      .expect(403);

    expect(await ReviewModel.countDocuments({ articleId: s.articleId }).exec()).toBe(0);
  });
});

describe('after submission', () => {
  async function reviewed(): Promise<Setup> {
    const s = await underReview();
    await request(app)
      .post(`/api/reviews/${s.articleId}`)
      .set('Cookie', s.reviewer)
      .send({
        decision: 'REQUEST_CHANGES',
        overallFeedback: 'See the inline notes.',
        inlineComments: [annotation('changing the world', 'Source?')],
      })
      .expect(201);
    return s;
  }

  it('is readable by the author and an admin, and not by other users', async () => {
    const s = await reviewed();

    // Once decided, the lock is gone; the deciding reviewer reads their own
    // reviews through GET /api/reviews/my, as before.
    for (const cookie of [s.author, s.admin]) {
      const response = await request(app)
        .get(`/api/reviews/${s.articleId}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(response.body.data.reviews[0].inlineComments[0]).toMatchObject({
        selectedText: 'changing the world',
        comment: 'Source?',
      });
    }

    await request(app).get(`/api/reviews/${s.articleId}`).set('Cookie', s.stranger).expect(403);
    await request(app).get(`/api/reviews/${s.articleId}`).set('Cookie', s.other).expect(403);
    await request(app).get(`/api/reviews/${s.articleId}`).expect(401);

    const mine = await request(app).get('/api/reviews/my').set('Cookie', s.reviewer).expect(200);
    expect(mine.body.data.reviews[0].inlineComments[0]).toMatchObject({ comment: 'Source?' });
  });

  it('cannot be edited or deleted by anyone — reviews are append-only', async () => {
    const s = await reviewed();

    for (const cookie of [s.reviewer, s.other, s.admin]) {
      await request(app)
        .patch(`/api/reviews/${s.articleId}`)
        .set('Cookie', cookie)
        .send({ inlineComments: [] })
        .expect(404);
      await request(app).delete(`/api/reviews/${s.articleId}`).set('Cookie', cookie).expect(404);
      await request(app)
        .put(`/api/reviews/${s.articleId}`)
        .set('Cookie', cookie)
        .send({ inlineComments: [] })
        .expect(404);
    }

    const review = await ReviewModel.findOne({ articleId: s.articleId }).lean().exec();
    expect(review?.inlineComments).toHaveLength(1);
  });

  it('serves comments written before context was recorded with empty context', async () => {
    const s = await reviewed();
    await ReviewModel.updateOne(
      { articleId: s.articleId },
      { $unset: { 'inlineComments.0.quotePrefix': '', 'inlineComments.0.quoteSuffix': '' } },
    ).exec();

    const response = await request(app)
      .get(`/api/reviews/${s.articleId}`)
      .set('Cookie', s.author)
      .expect(200);
    expect(response.body.data.reviews[0].inlineComments[0]).toMatchObject({
      quotePrefix: '',
      quoteSuffix: '',
    });
  });
});
