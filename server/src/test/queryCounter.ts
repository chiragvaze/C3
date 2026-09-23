import mongoose from 'mongoose';

/**
 * Count MongoDB operations issued through Mongoose during a scope (Phase 15).
 *
 * This is what makes an N+1 provable rather than asserted: `mongoose.set('debug', ...)`
 * fires once per operation actually sent to the driver, so a list-building
 * function that queries once per row shows up as a query count that scales
 * with the row count, and a batched one shows up as a small, constant number.
 *
 * Deliberately narrow — it counts, it does not inspect query shape or timing,
 * because the property that matters here is "does this scale with N."
 */
export async function countQueries<T>(fn: () => Promise<T>): Promise<{ result: T; count: number }> {
  let count = 0;
  const previous = mongoose.get('debug') as unknown;

  mongoose.set('debug', () => {
    count += 1;
  });

  try {
    const result = await fn();
    return { result, count };
  } finally {
    mongoose.set('debug', previous ?? false);
  }
}
