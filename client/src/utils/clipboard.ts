/**
 * Copy text to the clipboard.
 *
 * The async Clipboard API first; where a browser or an embedding context
 * refuses it, the older selection-based copy, which still works inside the
 * click that triggered it. Resolves `true` only when one of them succeeded,
 * so the caller can say "Copied" truthfully.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fall through to the legacy path.
  }

  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  field.style.pointerEvents = 'none';
  document.body.append(field);
  const previous = document.activeElement as HTMLElement | null;
  field.select();

  let copied = false;
  try {
    // Deprecated but still the only fallback for a refused Clipboard API.
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }

  field.remove();
  previous?.focus();
  return copied;
}
