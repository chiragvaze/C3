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
    // Phase 14: coverage is a diagnostic to find genuinely untested code, not
    // a gate — no threshold is enforced here (docs/TESTING.md).
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/test/**',
        'src/server.ts',
        'src/scripts/**',
        'src/types/**',
      ],
    },
  },
});
