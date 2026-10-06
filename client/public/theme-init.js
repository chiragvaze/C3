/*
 * Applies the stored theme before first paint so a dark-mode reader never
 * sees a white flash. Mirrors ThemeProvider's storage key and fallback.
 * Kept as an external file, not an inline script: the client ships no inline
 * scripts, so a strict `script-src 'self'` policy stays possible
 * (docs/SECURITY.md §22.8).
 */
(function () {
  try {
    var stored = localStorage.getItem('ccc.theme');
    var explicit = stored === 'light' || stored === 'dark';
    var dark = explicit
      ? stored === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (dark) document.documentElement.classList.add('dark');
  } catch {
    /* Storage unavailable: ThemeProvider resolves the theme after mount. */
  }
})();
