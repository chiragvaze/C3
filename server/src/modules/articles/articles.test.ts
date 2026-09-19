import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import { ArticleModel } from './article.model.js';
import { ArticleVersionModel } from './articleVersion.model.js';
import { CategoryModel } from '../categories/category.model.js';
import { TagModel } from '../tags/tag.model.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport, STUDENT_REGISTRATION, findCookie } from '../../test/helpers.js';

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

async function signIn(overrides: Record<string, unknown> = {}): Promise<string> {
  const registration = { ...STUDENT_REGISTRATION, ...overrides };

  await request(app).post('/api/auth/register').send(registration).expect(201);
  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);

  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: registration['email'], password: registration['password'] })
    .expect(200);

  return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

function doc(text: string): unknown {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

async function createDraft(cookie: string, body: Record<string, unknown> = {}) {
  const response = await request(app)
    .post('/api/articles')
    .set('Cookie', cookie)
    .send({ title: 'My first article', content: doc('Hello world.'), ...body })
    .expect(201);

  return response.body.data.article as { id: string; slug: string; [key: string]: unknown };
}

// ---------------------------------------------------------------------------
// Categories and tags
// ---------------------------------------------------------------------------

describe('categories and tags', () => {
  it('serves the documented initial categories publicly', async () => {
    const response = await request(app).get('/api/categories').expect(200);

    const names = (response.body.data.categories as Array<{ name: string }>).map((c) => c.name);
    expect(names).toContain('Technology');
    expect(names).toContain('Campus Life');
    expect(names).toHaveLength(15);
  });

  it('seeds categories idempotently', async () => {
    await seedCategories();
    expect(await CategoryModel.countDocuments()).toBe(15);
  });

  it('requires authentication to create a tag', async () => {
    await request(app).post('/api/tags').send({ name: 'compilers' }).expect(401);
  });

  it('normalises tags so duplicates are not created', async () => {
    const cookie = await signIn();

    const first = await request(app)
      .post('/api/tags')
      .set('Cookie', cookie)
      .send({ name: 'AI' })
      .expect(201);

    const second = await request(app)
      .post('/api/tags')
      .set('Cookie', cookie)
      .send({ name: '  ai ' })
      .expect(201);

    expect(second.body.data.tag.id).toBe(first.body.data.tag.id);
    expect(await TagModel.countDocuments()).toBe(1);
  });

  it('rejects an unusable tag name', async () => {
    const cookie = await signIn();
    await request(app).post('/api/tags').set('Cookie', cookie).send({ name: '!!' }).expect(400);
  });
});

// ---------------------------------------------------------------------------
// Draft creation
// ---------------------------------------------------------------------------

describe('POST /api/articles', () => {
  it('rejects an anonymous caller', async () => {
    const response = await request(app)
      .post('/api/articles')
      .send({ title: 'Nope', content: doc('x') })
      .expect(401);

    expect(response.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('creates a draft with its first version', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    expect(article.status).toBe('DRAFT');
    expect(article.versionNumber).toBe(1);
    expect(article.slug).toMatch(/^my-first-article-[a-f0-9]{8}$/);

    const versions = await ArticleVersionModel.find({ articleId: article.id });
    expect(versions).toHaveLength(1);
    expect(versions[0]?.versionNumber).toBe(1);
  });

  it('creates an empty draft when no content is supplied', async () => {
    const cookie = await signIn();
    const response = await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({})
      .expect(201);

    expect(response.body.data.article.status).toBe('DRAFT');
    expect(response.body.data.article.content).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph' }],
    });
  });

  it('cannot set status, author, or slug through the request body', async () => {
    const cookie = await signIn();

    for (const payload of [
      { status: 'PUBLISHED' },
      { authorId: '000000000000000000000000' },
      { slug: 'chosen-by-client' },
      { currentVersionId: '000000000000000000000000' },
      { engagement: { likeCount: 99 } },
      { publication: { publishedAt: new Date().toISOString() } },
    ]) {
      await request(app)
        .post('/api/articles')
        .set('Cookie', cookie)
        .send({ title: 'Test', ...payload })
        .expect(400);
    }

    expect(await ArticleModel.countDocuments()).toBe(0);
  });

  it('rejects an unknown category', async () => {
    const cookie = await signIn();

    const response = await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({ title: 'Test', categoryId: '000000000000000000000000' })
      .expect(400);

    expect(response.body.error.fields.categoryId).toBeDefined();
  });

  it('accepts a valid category and tags', async () => {
    const cookie = await signIn();
    const categories = await request(app).get('/api/categories').expect(200);
    const categoryId = categories.body.data.categories[0].id as string;

    const tag = await request(app)
      .post('/api/tags')
      .set('Cookie', cookie)
      .send({ name: 'compilers' })
      .expect(201);

    const article = await createDraft(cookie, {
      categoryId,
      tagIds: [tag.body.data.tag.id as string],
    });

    expect((article['category'] as { id: string }).id).toBe(categoryId);
    expect(article['tags']).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// TipTap content validation (docs/SECURITY.md §9)
// ---------------------------------------------------------------------------

describe('article content validation', () => {
  it('rejects a javascript: link', async () => {
    const cookie = await signIn();

    const response = await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({
        title: 'XSS attempt',
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'click',
                  marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
                },
              ],
            },
          ],
        },
      })
      .expect(400);

    expect(response.body.error.fields.content).toMatch(/http/i);
    expect(await ArticleModel.countDocuments()).toBe(0);
  });

  it('rejects a data: image source', async () => {
    const cookie = await signIn();

    await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({
        title: 'Bad image',
        content: {
          type: 'doc',
          content: [{ type: 'image', attrs: { src: 'data:text/html;base64,PHNjcmlwdD4=' } }],
        },
      })
      .expect(400);
  });

  it('rejects an unknown node type', async () => {
    const cookie = await signIn();

    await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({
        title: 'Injection',
        content: { type: 'doc', content: [{ type: 'script', content: [] }] },
      })
      .expect(400);
  });

  it('rejects an unknown mark', async () => {
    const cookie = await signIn();

    await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({
        title: 'Injection',
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'x', marks: [{ type: 'onclick' }] }],
            },
          ],
        },
      })
      .expect(400);
  });

  it('rejects raw HTML supplied instead of a document', async () => {
    const cookie = await signIn();

    await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({ title: 'HTML', content: '<script>alert(1)</script>' })
      .expect(400);
  });

  it('rejects content nested beyond the depth limit', async () => {
    const cookie = await signIn();

    let node: Record<string, unknown> = { type: 'paragraph' };
    for (let i = 0; i < 40; i += 1) {
      node = { type: 'blockquote', content: [node] };
    }

    await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({ title: 'Deep', content: { type: 'doc', content: [node] } })
      .expect(400);
  });

  it('strips unknown attributes and hardens link rel', async () => {
    const cookie = await signIn();

    const article = await createDraft(cookie, {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'link',
                marks: [
                  {
                    type: 'link',
                    attrs: { href: 'https://example.com', onclick: 'steal()', target: '_self' },
                  },
                ],
              },
            ],
          },
        ],
      },
    });

    const content = article['content'] as {
      content: Array<{ content: Array<{ marks: Array<{ attrs: Record<string, string> }> }> }>;
    };
    const linkAttrs = content.content[0]?.content[0]?.marks[0]?.attrs;

    expect(linkAttrs).toEqual({
      href: 'https://example.com',
      target: '_blank',
      rel: 'noopener noreferrer nofollow',
    });
    expect(linkAttrs?.['onclick']).toBeUndefined();
  });

  it('preserves valid formatting', async () => {
    const cookie = await signIn();

    const article = await createDraft(cookie, {
      content: {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Title' }] },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'bold', marks: [{ type: 'bold' }] }],
          },
          { type: 'codeBlock', attrs: { language: 'ts' }, content: [{ type: 'text', text: 'x' }] },
        ],
      },
    });

    const content = article['content'] as { content: Array<{ type: string }> };
    expect(content.content.map((n) => n.type)).toEqual(['heading', 'paragraph', 'codeBlock']);
  });

  it('rejects an invalid heading level', async () => {
    const cookie = await signIn();

    await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({
        title: 'Bad heading',
        content: {
          type: 'doc',
          content: [{ type: 'heading', attrs: { level: 9 }, content: [] }],
        },
      })
      .expect(400);
  });
});

// ---------------------------------------------------------------------------
// Editing, ownership and autosave
// ---------------------------------------------------------------------------

describe('PATCH /api/articles/:id', () => {
  it('rejects an anonymous caller', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    await request(app).patch(`/api/articles/${article.id}`).send({ title: 'Hijack' }).expect(401);
  });

  it('updates the draft in place without creating a new version', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    const updated = await request(app)
      .patch(`/api/articles/${article.id}`)
      .set('Cookie', cookie)
      .send({ content: doc('Revised body.') })
      .expect(200);

    expect(updated.body.data.article.versionNumber).toBe(1);
    expect(await ArticleVersionModel.countDocuments({ articleId: article.id })).toBe(1);
  });

  it('supports repeated autosaves', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    for (let i = 0; i < 5; i += 1) {
      await request(app)
        .patch(`/api/articles/${article.id}`)
        .set('Cookie', cookie)
        .send({ content: doc(`Autosave ${String(i)}`) })
        .expect(200);
    }

    expect(await ArticleVersionModel.countDocuments({ articleId: article.id })).toBe(1);

    const version = await ArticleVersionModel.findOne({ articleId: article.id }).orFail();
    expect(JSON.stringify(version.content)).toContain('Autosave 4');
  });

  it('updates the slug when the title changes while still a draft', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    const updated = await request(app)
      .patch(`/api/articles/${article.id}`)
      .set('Cookie', cookie)
      .send({ title: 'A completely new title' })
      .expect(200);

    expect(updated.body.data.article.slug).toMatch(/^a-completely-new-title-[a-f0-9]{8}$/);
  });

  it('does not let another user edit the article', async () => {
    const ownerCookie = await signIn();
    const article = await createDraft(ownerCookie);

    const attackerCookie = await signIn({
      email: 'mallory.rane@vcet.edu.in',
      username: 'mallory.rane',
      collegeId: 'S999',
    });

    // 404 rather than 403, so a draft's existence is not disclosed.
    const response = await request(app)
      .patch(`/api/articles/${article.id}`)
      .set('Cookie', attackerCookie)
      .send({ title: 'Stolen' })
      .expect(404);

    expect(response.body.error.code).toBe('NOT_FOUND');

    const stored = await ArticleModel.findById(article.id).orFail();
    expect(stored.title).toBe('My first article');
  });

  it('cannot change status or author through an update', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    for (const payload of [
      { status: 'PUBLISHED' },
      { authorId: '000000000000000000000000' },
      { slug: 'client-chosen' },
    ]) {
      await request(app)
        .patch(`/api/articles/${article.id}`)
        .set('Cookie', cookie)
        .send(payload)
        .expect(400);
    }

    const stored = await ArticleModel.findById(article.id).orFail();
    expect(stored.status).toBe('DRAFT');
  });

  it('rejects an empty update and a malformed id', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    await request(app)
      .patch(`/api/articles/${article.id}`)
      .set('Cookie', cookie)
      .send({})
      .expect(400);

    await request(app)
      .patch('/api/articles/not-an-id')
      .set('Cookie', cookie)
      .send({ title: 'x' })
      .expect(404);
  });

  it('refuses to edit an article that has left DRAFT', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    // Simulates the Phase 4 submission transition.
    await ArticleModel.updateOne({ _id: article.id }, { $set: { status: 'SUBMITTED' } });

    const response = await request(app)
      .patch(`/api/articles/${article.id}`)
      .set('Cookie', cookie)
      .send({ title: 'Late edit' })
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
  });
});

// ---------------------------------------------------------------------------
// Deletion
// ---------------------------------------------------------------------------

describe('DELETE /api/articles/:id', () => {
  it('deletes the author’s own draft and its versions', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    await request(app).delete(`/api/articles/${article.id}`).set('Cookie', cookie).expect(200);

    expect(await ArticleModel.countDocuments({ _id: article.id })).toBe(0);
    expect(await ArticleVersionModel.countDocuments({ articleId: article.id })).toBe(0);
  });

  it('does not let another user delete the article', async () => {
    const ownerCookie = await signIn();
    const article = await createDraft(ownerCookie);

    const attackerCookie = await signIn({
      email: 'mallory.rane@vcet.edu.in',
      username: 'mallory.rane',
      collegeId: 'S999',
    });

    await request(app)
      .delete(`/api/articles/${article.id}`)
      .set('Cookie', attackerCookie)
      .expect(404);

    expect(await ArticleModel.countDocuments({ _id: article.id })).toBe(1);
  });

  it('refuses to delete an article that has left DRAFT', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);
    await ArticleModel.updateOne({ _id: article.id }, { $set: { status: 'SUBMITTED' } });

    await request(app).delete(`/api/articles/${article.id}`).set('Cookie', cookie).expect(409);
    expect(await ArticleModel.countDocuments({ _id: article.id })).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Reading: dashboard, slug lookup, versions
// ---------------------------------------------------------------------------

describe('GET /api/me/articles', () => {
  it('rejects an anonymous caller', async () => {
    await request(app).get('/api/me/articles').expect(401);
  });

  it('lists only the caller’s own articles', async () => {
    const ownerCookie = await signIn();
    await createDraft(ownerCookie);
    await createDraft(ownerCookie, { title: 'Second draft' });

    const otherCookie = await signIn({
      email: 'rohan.desai@vcet.edu.in',
      username: 'rohan.desai',
      collegeId: 'S555',
    });
    await createDraft(otherCookie, { title: 'Someone else' });

    const response = await request(app)
      .get('/api/me/articles')
      .set('Cookie', ownerCookie)
      .expect(200);

    expect(response.body.data.total).toBe(2);
    const titles = (response.body.data.articles as Array<{ title: string }>).map((a) => a.title);
    expect(titles).not.toContain('Someone else');
  });

  it('filters by status and rejects an unknown one', async () => {
    const cookie = await signIn();
    await createDraft(cookie);

    const drafts = await request(app)
      .get('/api/me/articles?status=DRAFT')
      .set('Cookie', cookie)
      .expect(200);
    expect(drafts.body.data.total).toBe(1);

    await request(app).get('/api/me/articles?status=NONSENSE').set('Cookie', cookie).expect(400);
  });

  it('omits the article body from the list', async () => {
    const cookie = await signIn();
    await createDraft(cookie);

    const response = await request(app).get('/api/me/articles').set('Cookie', cookie).expect(200);

    expect(response.body.data.articles[0].content).toBeUndefined();
  });
});

describe('GET /api/articles/:slug', () => {
  it('serves an unpublished draft to its author', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    const response = await request(app)
      .get(`/api/articles/${article.slug}`)
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body.data.article.id).toBe(article.id);
    expect(response.body.data.article.content).toBeDefined();
  });

  it('hides an unpublished draft from anonymous and other users', async () => {
    const ownerCookie = await signIn();
    const article = await createDraft(ownerCookie);

    await request(app).get(`/api/articles/${article.slug}`).expect(404);

    const otherCookie = await signIn({
      email: 'rohan.desai@vcet.edu.in',
      username: 'rohan.desai',
      collegeId: 'S555',
    });

    await request(app).get(`/api/articles/${article.slug}`).set('Cookie', otherCookie).expect(404);
  });

  it('returns 404 for an unknown slug', async () => {
    await request(app).get('/api/articles/no-such-article').expect(404);
  });
});

describe('GET /api/articles/:id/versions', () => {
  it('returns the version history to the author', async () => {
    const cookie = await signIn();
    const article = await createDraft(cookie);

    const response = await request(app)
      .get(`/api/articles/${article.id}/versions`)
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body.data.versions).toHaveLength(1);
    expect(response.body.data.versions[0].versionNumber).toBe(1);
  });

  it('does not expose another author’s version history', async () => {
    const ownerCookie = await signIn();
    const article = await createDraft(ownerCookie);

    const otherCookie = await signIn({
      email: 'rohan.desai@vcet.edu.in',
      username: 'rohan.desai',
      collegeId: 'S555',
    });

    await request(app)
      .get(`/api/articles/${article.id}/versions`)
      .set('Cookie', otherCookie)
      .expect(404);
  });
});
