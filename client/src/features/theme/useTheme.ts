import { useContext } from 'react';
import { ThemeContext, type ThemeApi } from './ThemeContext';

export function useTheme(): ThemeApi {
  const theme = useContext(ThemeContext);

  if (!theme) {
    throw new Error('useTheme must be used inside <ThemeProvider>.');
  }

  return theme;
}
