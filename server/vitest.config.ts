import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
    // One in-memory MongoDB per worker is wasteful; run files sequentially.
    fileParallelism: false,
    testTimeout: 30_000,
    // The first run may need to download the MongoDB binary.
    hookTimeout: 300_000,
  },
});
