import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import type { AnyExtension } from '@tiptap/react';
import { SlashCommands, type SlashMenuState } from './slashCommands';
import { ArticleImage } from './articleImage';

/**
 * The editor's node and mark set (docs/PRD.md §15.1).
 *
 * This must stay a subset of the server's allow-list in
 * `server/src/modules/articles/tiptapContent.ts` — the server is the authority,
 * and anything it rejects would fail to save.
 */
export function buildExtensions(options: {
  editable: boolean;
  onSlashStateChange?: (state: SlashMenuState | null) => void;
  /**
   * Presentation-only extensions — e.g. review annotation highlights, which
   * draw decorations and never add nodes or marks, so the document still
   * matches the server's allow-list.
   */
  extra?: AnyExtension[];
}): AnyExtension[] {
  const extensions: AnyExtension[] = [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      // Supplied separately so link behaviour can be hardened below.
      link: false,
    }),

    Link.configure({
      openOnClick: false,
      autolink: false,
      // Mirrors the server: anything else is stripped on save anyway.
      protocols: ['http', 'https'],
      HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
    }),

    // Uploaded images only (see `ImageInsertDialog`); a caption renders as
    // a <figcaption>.
    ArticleImage,
  ];

  if (options.editable) {
    extensions.push(
      Placeholder.configure({
        placeholder: "Write your article. Press '/' for blocks.",
      }),
    );

    if (options.onSlashStateChange) {
      extensions.push(SlashCommands.configure({ onStateChange: options.onSlashStateChange }));
    }
  }

  if (options.extra) extensions.push(...options.extra);

  return extensions;
}
