import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

/**
 * Test bootstrap for the client suite (Phase 14).
 *
 * Unmounts every component after each test so effects (event listeners,
 * portals, the `dark` class on `<html>`) from one test cannot leak into the
 * next — the same isolation principle the server suite's `afterEach` applies
 * to database collections.
 */
afterEach(() => {
  cleanup();
  document.documentElement.classList.remove('dark');
});
