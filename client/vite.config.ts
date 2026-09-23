import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { visualizer } from 'rollup-plugin-visualizer';

// This config file runs under Node, not the browser; declared inline rather
// than pulling in `@types/node` for the one flag below.
declare const process: { env: Record<string, string | undefined> };

/**
 * `ANALYZE=1 npm run build` writes `dist/stats.html` (git-ignored, dev-only
 * tooling) so bundle contributors can be inspected on demand (Phase 15,
 * docs/PRD.md §43). It never runs during a normal build, so it changes
 * nothing about what ships.
 */
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    ...(process.env['ANALYZE']
      ? [visualizer({ filename: 'dist/stats.html', gzipSize: true, brotliSize: true })]
      : []),
  ],
  server: {
    port: 5173,
    strictPort: true,
  },
});
