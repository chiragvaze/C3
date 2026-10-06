import { useContext } from 'react';
import { CommandPaletteContext, type CommandPaletteApi } from './CommandPaletteContext';

export function useCommandPalette(): CommandPaletteApi {
  const api = useContext(CommandPaletteContext);

  if (!api) {
    throw new Error('useCommandPalette must be used inside <CommandPaletteProvider>.');
  }

  return api;
}
