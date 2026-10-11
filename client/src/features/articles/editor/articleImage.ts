import Image from '@tiptap/extension-image';
import { mergeAttributes } from '@tiptap/core';

/**
 * An image uploaded to Core Coding Club: the API's `/images/<media id>` URL.
 * The server is the authority (it accepts only uploads it has a record of);
 * this only stops the editor from offering anything else.
 */
const C3_MEDIA_URL = /^https?:\/\/[^\s?#]+\/images\/[a-f0-9]{24}$/i;

export function isC3MediaUrl(src: string | null | undefined): boolean {
  return typeof src === 'string' && C3_MEDIA_URL.test(src);
}

/** Does pasted or dropped HTML carry images from anywhere else? */
export function hasExternalImages(html: string): boolean {
  if (!html.includes('<img')) return false;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return Array.from(doc.querySelectorAll('img')).some(
    (img) => !isC3MediaUrl(img.getAttribute('src')),
  );
}

/**
 * Article images (docs/PRD.md §15.1, §15.3).
 *
 * TipTap's image node, with one addition: a caption. The caption is the
 * node's `title` attribute — already on the server's allow-list, plain text,
 * capped at 300 characters — rendered as a visible `<figcaption>`. ProseMirror
 * writes it as a text node, so it can never become markup. `alt` stays the
 * accessible description.
 *
 * Images are block nodes, never base64. Pasted or dropped HTML keeps only
 * images already uploaded to Core Coding Club; an `<img>` from another
 * website is dropped, because the server would refuse it (and hotlinking would
 * hand every reader's IP address to that site).
 */
export const ArticleImage = Image.extend({
  parseHTML() {
    return [
      // A captioned image copied from another article keeps its caption.
      {
        tag: 'figure.article-figure',
        getAttrs: (element) => {
          const img = element.querySelector('img');
          const src = img?.getAttribute('src');
          if (!img || !src || !isC3MediaUrl(src)) return false;
          return {
            src,
            alt: img.getAttribute('alt'),
            title: element.querySelector('figcaption')?.textContent ?? null,
          };
        },
      },
      {
        tag: 'img[src]',
        getAttrs: (element) => (isC3MediaUrl(element.getAttribute('src')) ? null : false),
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const { title, ...attributes } = HTMLAttributes as Record<string, unknown>;
    const img = [
      'img',
      mergeAttributes(this.options.HTMLAttributes, attributes, {
        loading: 'lazy',
        decoding: 'async',
      }),
    ] as const;

    if (typeof title !== 'string' || title.trim() === '') return img;

    return ['figure', { class: 'article-figure' }, img, ['figcaption', {}, title]];
  },
}).configure({ allowBase64: false, inline: false });
