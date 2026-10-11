import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Client unit/component test configuration (Phase 14).
 *
 * A separate config from `vite.config.ts` rather than merging the two: the
 * dev server has no reason to know about `test`, and vitest has no reason to
 * know about `server.port`. Same plugin set so component tests see the same
 * Tailwind/JSX pipeline the real build uses.
 */
/**
 * Test files that mount the full TipTap/ProseMirror editor. Each one builds
 * real editor instances in jsdom and is CPU-bound: about 2 s for the heaviest
 * test on its own, but 2.5× that when it shares the machine with every other
 * file's worker — enough to cross the 5 s per-test limit intermittently, and a
 * timed-out test's still-running simulated input then breaks the next test in
 * the file. They run as their own group, after everything else and one file at
 * a time, so they never compete for CPU. No timeout is raised.
 */
const EDITOR_INTEGRATION_TESTS = [
  'src/pages/articles/WriteArticlePage.test.tsx',
  'src/features/articles/editor/ImageInsert.test.tsx',
  'src/pages/reviews/ReviewPages.olderApi.test.tsx',
];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: EDITOR_INTEGRATION_TESTS,
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: {
          name: 'editor',
          include: EDITOR_INTEGRATION_TESTS,
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/vite-env.d.ts'],
    },
  },
});
