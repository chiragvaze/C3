import { createContext } from 'react';

/**
 * Opens the ⌘K / Ctrl+K command palette from anywhere in the shell — the
 * header search field, the mobile search button, or the keyboard shortcut.
 */
export interface CommandPaletteApi {
  open: () => void;
}

export const CommandPaletteContext = createContext<CommandPaletteApi | null>(null);
