/** The platform's modifier key, for shortcut hints: ⌘ on Apple devices, Ctrl elsewhere. */
export function modifierKeyLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl';
  return /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent) ? '⌘' : 'Ctrl';
}
