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
export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/vite-env.d.ts'],
    },
  },
});
