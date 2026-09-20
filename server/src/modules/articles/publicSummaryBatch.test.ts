import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Types } from 'mongoose';
import { ArticleModel } from './article.model.js';
import { ArticleVersionModel } from './articleVersion.model.js';
import { CategoryModel } from '../categories/category.model.js';
import { TagModel } from '../tags/tag.model.js';
import { UserModel } from '../users/user.model.js';
import type * as ArticleRepository from './article.repository.js';
import type * as CategoryService from '../categories/category.service.js';
import type * as TagService from '../tags/tag.service.js';
import type * as UserRepository from '../users/user.repository.js';

/**
 * N+1 regression for `buildPublicSummaries` (docs/PRD.md §43, Phase 9
 * decision BD-9).
 *
 * Before this phase, `buildPublicSummary` looked up the version, category,
 * tags and author once *per article*. This mocks the four batched lookups to
 * prove each is called exactly once for a whole page, however many articles
 * it contains, while the mapped output stays correct per article.
 */

const callCounts = {
  findVersionsByIds: 0,
  findCategoriesByIds: 0,
  findTagsByIds: 0,
  findByIds: 0,
};

vi.mock('./article.repository.js', async (importOriginal) => {
  const actual = await importOriginal<typeof ArticleRepository>();
  return {
    ...actual,
    findVersionsByIds: (...args: Parameters<typeof actual.findVersionsByIds>) => {
      callCounts.findVersionsByIds += 1;
      return actual.findVersionsByIds(...args);
    },
  };
});

vi.mock('../categories/category.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof CategoryService>();
  return {
    ...actual,
    findCategoriesByIds: (...args: Parameters<typeof actual.findCategoriesByIds>) => {
      callCounts.findCategoriesByIds += 1;
      return actual.findCategoriesByIds(...args);
    },
  };
});

vi.mock('../tags/tag.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof TagService>();
  return {
    ...actual,
    findTagsByIds: (...args: Parameters<typeof actual.findTagsByIds>) => {
      callCounts.findTagsByIds += 1;
      return actual.findTagsByIds(...args);
    },
  };
});

vi.mock('../users/user.repository.js', async (importOriginal) => {
  const actual = await importOriginal<typeof UserRepository>();
  return {
    ...actual,
    findByIds: (...args: Parameters<typeof actual.findByIds>) => {
      callCounts.findByIds += 1;
      return actual.findByIds(...args);
    },
  };
});

const { buildPublicSummaries } = await import('./article.service.js');

beforeEach(() => {
  callCounts.findVersionsByIds = 0;
  callCounts.findCategoriesByIds = 0;
  callCounts.findTagsByIds = 0;
  callCounts.findByIds = 0;
});

interface Fixture {
  title: string;
  categoryName: string;
  tagName: string;
  authorName: string;
}

const FIXTURES: Fixture[] = [
  {
    title: 'Piece One',
    categoryName: 'Category One',
    tagName: 'tag-one',
    authorName: 'Author One',
  },
  {
    title: 'Piece Two',
    categoryName: 'Category Two',
    tagName: 'tag-two',
    authorName: 'Author Two',
  },
  {
    title: 'Piece Three',
    categoryName: 'Category Three',
    tagName: 'tag-three',
    authorName: 'Author Three',
  },
];

async function seedPage() {
  const articles = [];

  for (const [index, fixture] of FIXTURES.entries()) {
    const category = await CategoryModel.create({
      name: fixture.categoryName,
      slug: `category-${String(index)}`,
      displayOrder: index,
      isActive: true,
    });
    const tag = await TagModel.create({
      name: fixture.tagName,
      normalizedName: fixture.tagName,
      slug: fixture.tagName,
      usageCount: 0,
    });
    const author = await UserModel.create({
      email: `author${String(index)}@vcet.edu.in`,
      passwordHash: 'irrelevant-hash-value-not-checked-here',
      role: 'STUDENT',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      profile: {
        fullName: fixture.authorName,
        username: `author-${String(index)}`,
        collegeId: `S${String(index)}`,
        department: 'Computer Engineering',
      },
    });

    const article = await ArticleModel.create({
      authorId: author._id,
      title: fixture.title,
      slug: `piece-${String(index)}`,
      categoryId: category._id,
      tagIds: [tag._id],
      status: 'PUBLISHED',
      publication: { publishedAt: new Date() },
    });

    const version = await ArticleVersionModel.create({
      articleId: article._id,
      versionNumber: 1,
      title: fixture.title,
      content: { type: 'doc', content: [{ type: 'paragraph', content: [] }] },
      categoryId: category._id,
      tagIds: [tag._id],
      createdBy: author._id,
    });

    article.currentVersionId = version._id as Types.ObjectId;
    await article.save();

    articles.push(article);
  }

  return articles;
}

describe('buildPublicSummaries — N+1 batching', () => {
  it('resolves versions, categories, tags and authors in one call each, for any page size', async () => {
    const articles = await seedPage();

    const summaries = await buildPublicSummaries(articles, undefined);

    expect(callCounts.findVersionsByIds).toBe(1);
    expect(callCounts.findCategoriesByIds).toBe(1);
    expect(callCounts.findTagsByIds).toBe(1);
    expect(callCounts.findByIds).toBe(1);
    expect(summaries).toHaveLength(FIXTURES.length);
  });

  it('maps each article to its own category, tags and author — nothing is crossed', async () => {
    const articles = await seedPage();
    const summaries = await buildPublicSummaries(articles, undefined);

    for (const fixture of FIXTURES) {
      const summary = summaries.find((s) => s.title === fixture.title);
      expect(summary?.category?.name).toBe(fixture.categoryName);
      expect(summary?.tags.map((t) => t.name)).toEqual([fixture.tagName]);
      expect(summary?.author?.fullName).toBe(fixture.authorName);
    }
  });
});
