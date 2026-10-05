import { MongoServerError } from 'mongodb';
import { CategoryModel } from './category.model.js';
import { logger } from '../../utils/logger.js';
import { invalidateCategoryCache } from './category.service.js';

const MONGO_DUPLICATE_KEY = 11000;

/**
 * The initial category set documented in `docs/PRD.md` §12.
 *
 * Categories must exist before an author can file an article, and Admin
 * management of them is a later phase, so the documented list is seeded here.
 * Seeding is idempotent and never edits a category an administrator has since
 * changed — it only inserts ones that are missing.
 */
const INITIAL_CATEGORIES: readonly string[] = [
  'Technology',
  'AI & Machine Learning',
  'Cybersecurity',
  'Education',
  'Campus Life',
  'College News',
  'Innovation',
  'Career',
  'Science',
  'Arts & Culture',
  'Gaming',
  'Environment',
  'Opinion',
  'Photography',
  'Others',
];

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function seedCategories(): Promise<{ inserted: number; existing: number }> {
  let inserted = 0;
  let existing = 0;

  // The unique `name`/`slug` indexes are what make concurrent seeding safe, and
  // Mongoose builds them asynchronously after connecting. On a brand-new
  // database, several instances starting together would otherwise upsert
  // before the indexes exist, insert duplicates — and the duplicates would
  // then stop the unique indexes from ever being built (docs/SCALABILITY.md).
  await CategoryModel.init();

  for (const [index, name] of INITIAL_CATEGORIES.entries()) {
    const slug = toSlug(name);

    let result;
    try {
      result = await CategoryModel.updateOne(
        { slug },
        {
          $setOnInsert: {
            name,
            slug,
            description: null,
            displayOrder: index,
            isActive: true,
          },
        },
        { upsert: true },
      ).exec();
    } catch (error) {
      // The unique `name` index rejected the insert: another instance seeding
      // at the same moment got there first, or a category of this name exists
      // under a different slug. Either way it is present, and nothing is
      // overwritten. (MongoDB only retries a racing upsert itself when the
      // duplicate is on the queried field — `slug` — not on `name`.)
      if (error instanceof MongoServerError && error.code === MONGO_DUPLICATE_KEY) {
        existing += 1;
        continue;
      }
      throw error;
    }

    if (result.upsertedCount > 0) inserted += 1;
    else existing += 1;
  }

  // Another instance may already have cached the list from before this seed.
  if (inserted > 0) await invalidateCategoryCache();

  logger.info(`Category seed complete: ${inserted} inserted, ${existing} already present.`);
  return { inserted, existing };
}

/**
 * First-boot initialisation, run at server startup.
 *
 * A fresh database (a new production cluster) has no categories, and an
 * article cannot be filed without one, so the documented set is seeded — but
 * only while the collection is completely empty. Once any category exists the
 * set belongs to its administrators: a category they later remove or rename
 * is not brought back by the next restart. `npm run seed:categories` remains
 * the explicit way to add back any documented category that is missing.
 *
 * Concurrent instances starting together are safe: each category is an upsert
 * on its unique slug, and a duplicate-key loss of the race is counted as
 * "already present" rather than failing the startup step.
 */
export async function ensureInitialCategories(): Promise<boolean> {
  if (await CategoryModel.exists({})) return false;
  await seedCategories();
  return true;
}
