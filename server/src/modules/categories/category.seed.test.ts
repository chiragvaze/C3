import { describe, expect, it } from 'vitest';
import { ensureInitialCategories, seedCategories } from './category.seed.js';
import { CategoryModel } from './category.model.js';

/**
 * Category initialisation on a fresh database (docs/PRD.md §12).
 *
 * A new production cluster starts with no categories, and the editor cannot
 * file an article without one. These pin the two guarantees that make running
 * the initialisation on every startup safe: it fills an empty collection, and
 * it never overwrites or resurrects anything once the collection has data.
 */

describe('ensureInitialCategories', () => {
  it('seeds the documented set into an empty collection', async () => {
    expect(await ensureInitialCategories()).toBe(true);

    const names = (await CategoryModel.find({}).sort({ displayOrder: 1 }).exec()).map(
      (category) => category.name,
    );
    expect(names).toHaveLength(15);
    expect(names[0]).toBe('Technology');
    expect(names).toContain('AI & Machine Learning');
  });

  it('is a no-op on every later startup', async () => {
    await ensureInitialCategories();
    const before = await CategoryModel.find({}).sort({ slug: 1 }).lean().exec();

    expect(await ensureInitialCategories()).toBe(false);
    expect(await ensureInitialCategories()).toBe(false);

    const after = await CategoryModel.find({}).sort({ slug: 1 }).lean().exec();
    expect(after).toEqual(before);
  });

  it('does not bring back a category an administrator removed', async () => {
    await ensureInitialCategories();
    await CategoryModel.deleteOne({ slug: 'gaming' }).exec();

    expect(await ensureInitialCategories()).toBe(false);
    expect(await CategoryModel.exists({ slug: 'gaming' })).toBeNull();
    expect(await CategoryModel.countDocuments()).toBe(14);
  });

  it('leaves a database that already has its own categories untouched', async () => {
    await CategoryModel.create({ name: 'Robotics', slug: 'robotics', displayOrder: 0 });

    expect(await ensureInitialCategories()).toBe(false);
    expect(await CategoryModel.countDocuments()).toBe(1);
  });

  it('is safe when several instances start at the same moment', async () => {
    // Repeated because the race is timing-dependent: a single attempt passed
    // most of the time even while losers of the race were still throwing.
    for (let round = 0; round < 25; round += 1) {
      await CategoryModel.deleteMany({});
      await expect(
        Promise.all([
          ensureInitialCategories(),
          ensureInitialCategories(),
          ensureInitialCategories(),
        ]),
      ).resolves.toBeDefined();
      expect(await CategoryModel.countDocuments()).toBe(15);
    }
  });
});

describe('seedCategories', () => {
  it('adds only missing categories and never overwrites an edited one', async () => {
    await seedCategories();
    await CategoryModel.updateOne(
      { slug: 'technology' },
      { $set: { description: 'Edited by an administrator', displayOrder: 99, isActive: false } },
    ).exec();
    await CategoryModel.deleteOne({ slug: 'photography' }).exec();

    const result = await seedCategories();

    expect(result).toEqual({ inserted: 1, existing: 14 });
    const technology = await CategoryModel.findOne({ slug: 'technology' }).lean().exec();
    expect(technology).toMatchObject({
      description: 'Edited by an administrator',
      displayOrder: 99,
      isActive: false,
    });
    expect(await CategoryModel.exists({ slug: 'photography' })).not.toBeNull();
  });

  it('treats a documented name already used under another slug as present', async () => {
    // The same duplicate-key path a concurrent seed takes, made deterministic.
    await CategoryModel.create({ name: 'Technology', slug: 'tech', displayOrder: 7 });

    const result = await seedCategories();

    expect(result).toEqual({ inserted: 14, existing: 1 });
    expect(await CategoryModel.countDocuments()).toBe(15);
    expect(await CategoryModel.findOne({ name: 'Technology' }).lean().exec()).toMatchObject({
      slug: 'tech',
      displayOrder: 7,
    });
  });
});
