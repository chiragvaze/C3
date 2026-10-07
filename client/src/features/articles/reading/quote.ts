/**
 * Quote sharing, shared by both ways in: the floating "Share quote" action
 * over a mouse/touch selection, and the keyboard-reachable "Share a quote"
 * item in the article's Share menu.
 *
 * Sharing is entirely client-side (there is no share endpoint). The shared
 * link is the article's own address plus a text fragment (`#:~:text=`), so a
 * browser that supports it opens the article at the quoted passage; others
 * simply open the article. The quote is always exactly what the reader
 * selected — nothing is ever filled in for them.
 */

/** Shorter than this is a stray click-drag, not a quote. */
export const MIN_QUOTE_LENGTH = 12;
const MAX_QUOTE_LENGTH = 280;

/** Text-fragment encoding: `-`, `,` and `&` are syntax there, so encode them too. */
function encodeFragment(text: string): string {
  return encodeURIComponent(text).replace(/-/g, '%2D').replace(/,/g, '%2C');
}

/** A `text=` directive: the whole quote, or its first and last words. */
export function fragmentFor(text: string): string {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 8) return encodeFragment(words.join(' '));
  return `${encodeFragment(words.slice(0, 4).join(' '))},${encodeFragment(words.slice(-4).join(' '))}`;
}

export function clipQuote(text: string): string {
  return text.length > MAX_QUOTE_LENGTH
    ? `${text.slice(0, MAX_QUOTE_LENGTH - 1).trimEnd()}…`
    : text;
}

/** The article's own URL, pointed at the quoted passage. */
export function quoteLink(articleUrl: string, text: string): string {
  return `${articleUrl.split('#')[0] ?? articleUrl}#:~:text=${fragmentFor(text)}`;
}

export interface BodySelection {
  text: string;
  range: Range;
}

/**
 * The current selection, if it is a quotable passage inside `root`: not
 * collapsed, at least `MIN_QUOTE_LENGTH` characters once whitespace is
 * normalised, and wholly within the article body.
 */
export function selectionWithin(
  root: HTMLElement | null,
  selection: Selection | null,
): BodySelection | null {
  if (!root || !selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const text = selection.toString().replace(/\s+/g, ' ').trim();
  return text.length >= MIN_QUOTE_LENGTH ? { text, range } : null;
}
