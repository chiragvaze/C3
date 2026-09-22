import { createContext } from 'react';

/**
 * Light/dark mode (docs/UI-UX.md §14, docs/PRD.md §34).
 *
 * Three settings, not two: `system` follows the operating system and is the
 * default, so a reader who has already expressed a preference there is not
 * asked again.
 */
export type ThemePreference = 'light' | 'dark' | 'system';

export interface ThemeApi {
  /** What the reader chose. */
  preference: ThemePreference;
  /** What is actually on screen once `system` is resolved. */
  resolved: 'light' | 'dark';
  setPreference: (preference: ThemePreference) => void;
}

export const ThemeContext = createContext<ThemeApi | null>(null);
