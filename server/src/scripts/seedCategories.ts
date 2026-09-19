import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { seedCategories } from '../modules/categories/category.seed.js';
import { logger } from '../utils/logger.js';

/**
 * One-off seed for the documented initial categories (docs/PRD.md §12).
 *
 * Run with `npm run seed:categories`. Safe to run repeatedly.
 */
async function main(): Promise<void> {
  await connectDatabase();
  try {
    await seedCategories();
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error: unknown) => {
  logger.error(`Category seed failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
