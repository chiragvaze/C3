/**
 * Last-line guard for user-supplied links (docs/SECURITY.md §9).
 *
 * The server already rejects anything that is not an absolute http(s) URL
 * before it can be stored — `user.validation.ts` for profile links,
 * `tiptapContent.ts` for links and images inside an article. This repeats the
 * check at the point of rendering, so a value that reached the database by any
 * other route (a direct write, a restored backup, a future endpoint that
 * forgets the rule) still cannot become a `javascript:` href.
 *
 * Returns `undefined` for anything unsafe, which omits the attribute entirely
 * rather than rendering a broken or dangerous link.
 */
export function safeExternalUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;

  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}
