import { CategoryModel } from './category.model.js';
import { logger } from '../../utils/logger.js';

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

  for (const [index, name] of INITIAL_CATEGORIES.entries()) {
    const slug = toSlug(name);

    const result = await CategoryModel.updateOne(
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

    if (result.upsertedCount > 0) inserted += 1;
    else existing += 1;
  }

  logger.info(`Category seed complete: ${inserted} inserted, ${existing} already present.`);
  return { inserted, existing };
}
