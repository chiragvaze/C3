import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { buildExtensions } from './editorExtensions';
import { hasExternalImages, isC3MediaUrl } from './articleImage';

/**
 * Pasted HTML may only bring in images already uploaded to Core Coding Club
 * (docs/SECURITY.md §22.7). The server enforces this on save; the editor
 * stops offering anything else.
 */

const C3_IMAGE = 'https://corecodingcommittee.vercel.app/api/media/images/6acb7ce97d9bada28ee5a41c';
const DEV_IMAGE = 'http://localhost:5000/api/media/images/6acb7ce97d9bada28ee5a41c';
const EXTERNAL = 'https://instagram.example.net/v/t51/photo.jpg?oe=6ACE3ED0';

describe('isC3MediaUrl', () => {
  it.each([C3_IMAGE, DEV_IMAGE])('accepts %s', (src) => {
    expect(isC3MediaUrl(src)).toBe(true);
  });

  it.each([
    EXTERNAL,
    'https://res.cloudinary.com/dg65hipuk/image/upload/v1/c3/articles/x.png',
    'data:image/png;base64,AAAA',
    'https://evil.example/api/media/images/not-an-id',
    `${C3_IMAGE}?x=1`,
    '',
    null,
  ])('refuses %s', (src) => {
    expect(isC3MediaUrl(src)).toBe(false);
  });
});

describe('hasExternalImages', () => {
  it('spots an external image among others', () => {
    expect(hasExternalImages(`<p>Hi</p><img src="${C3_IMAGE}"><img src="${EXTERNAL}">`)).toBe(true);
  });

  it('is quiet for uploaded images and image-free HTML', () => {
    expect(
      hasExternalImages(`<figure class="article-figure"><img src="${C3_IMAGE}"></figure>`),
    ).toBe(false);
    expect(hasExternalImages('<p>Just text</p>')).toBe(false);
  });
});

describe('parsing pasted HTML', () => {
  let editor: Editor | null = null;

  afterEach(() => {
    editor?.destroy();
    editor = null;
  });

  it('keeps uploaded images (with captions) and drops external ones', () => {
    editor = new Editor({ extensions: buildExtensions({ editable: true }) });
    editor.commands.setContent(
      `<p>Intro</p>` +
        `<img src="${EXTERNAL}" alt="hotlinked">` +
        `<figure class="article-figure"><img src="${C3_IMAGE}" alt="ours"><figcaption>Figure 1</figcaption></figure>` +
        `<figure class="article-figure"><img src="${EXTERNAL}"><figcaption>Theirs</figcaption></figure>`,
    );

    const images = (editor.getJSON().content ?? []).filter((node) => node.type === 'image');
    expect(images).toHaveLength(1);
    expect(images[0]?.attrs).toMatchObject({ src: C3_IMAGE, alt: 'ours', title: 'Figure 1' });
    expect(editor.getText()).toContain('Intro');
  });
});
