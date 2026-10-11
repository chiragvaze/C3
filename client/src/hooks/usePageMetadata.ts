import { useEffect } from 'react';

const PRODUCT = 'Core Coding Club';

/**
 * Per-page document metadata: the tab title plus the description, canonical
 * URL, Open Graph / Twitter tags and robots directive in `index.html`.
 *
 * Only the fields given are changed, and every change is undone when the page
 * unmounts or its metadata changes, so the next page starts from the site-wide
 * defaults again.
 *
 * This is a client-rendered SPA: these tags exist only after JavaScript runs.
 * Search engines that render pages see them; link-preview bots that read the
 * raw HTML (most chat and social apps) still see the defaults in `index.html`
 * (docs/DEPLOYMENT.md — "Article metadata and link previews").
 */
export interface PageMetadata {
  /** Shown as "Title · Core Coding Club"; null for the product name alone. */
  title: string | null;
  description?: string;
  /** Path on this site, e.g. `/articles/some-slug`; made absolute here. */
  canonicalPath?: string;
  /** Absolute or root-relative image URL for link previews. */
  image?: string;
  imageAlt?: string;
  type?: 'website' | 'article';
  /** Ask search engines not to index this page. */
  noIndex?: boolean;
}

type Selector = { attr: 'name' | 'property'; key: string } | { rel: 'canonical' };

/** Set one tag's value; returns how to put it back. */
function apply(selector: Selector, value: string): () => void {
  const isLink = 'rel' in selector;
  const query = isLink ? `link[rel="${selector.rel}"]` : `meta[${selector.attr}="${selector.key}"]`;
  const valueAttr = isLink ? 'href' : 'content';

  let element = document.head.querySelector<HTMLElement>(query);
  const created = !element;
  if (!element) {
    element = document.createElement(isLink ? 'link' : 'meta');
    if (isLink) element.setAttribute('rel', selector.rel);
    else element.setAttribute(selector.attr, selector.key);
    document.head.appendChild(element);
  }
  const previous = element.getAttribute(valueAttr);
  element.setAttribute(valueAttr, value);

  const target = element;
  return () => {
    if (created) target.remove();
    else if (previous === null) target.removeAttribute(valueAttr);
    else target.setAttribute(valueAttr, previous);
  };
}

function absolute(url: string): string {
  return new URL(url, window.location.origin).toString();
}

export function usePageMetadata(metadata: PageMetadata): void {
  const { title, description, canonicalPath, image, imageAlt, type, noIndex } = metadata;

  useEffect(() => {
    const restore: (() => void)[] = [];
    const set = (selector: Selector, value: string | undefined) => {
      if (value !== undefined) restore.push(apply(selector, value));
    };

    const previousTitle = document.title;
    const fullTitle = title ? `${title} · ${PRODUCT}` : PRODUCT;
    document.title = fullTitle;

    // Sharing tags describe only a page with a public canonical address, and
    // carry the page title alone (the site name has its own tag).
    const socialTitle = canonicalPath !== undefined && !noIndex ? (title ?? undefined) : undefined;
    set({ attr: 'property', key: 'og:title' }, socialTitle);
    set({ attr: 'name', key: 'twitter:title' }, socialTitle);
    set({ attr: 'name', key: 'description' }, description);
    set({ attr: 'property', key: 'og:description' }, description);
    set({ attr: 'name', key: 'twitter:description' }, description);
    set({ attr: 'property', key: 'og:type' }, type);
    if (canonicalPath !== undefined) {
      const url = absolute(canonicalPath);
      set({ rel: 'canonical' }, url);
      set({ attr: 'property', key: 'og:url' }, url);
    }
    if (image !== undefined) {
      const url = absolute(image);
      set({ attr: 'property', key: 'og:image' }, url);
      set({ attr: 'name', key: 'twitter:image' }, url);
      set({ attr: 'property', key: 'og:image:alt' }, imageAlt ?? '');
    }
    if (noIndex) set({ attr: 'name', key: 'robots' }, 'noindex');

    return () => {
      document.title = previousTitle;
      for (const undo of restore.reverse()) undo();
    };
  }, [title, description, canonicalPath, image, imageAlt, type, noIndex]);
}
