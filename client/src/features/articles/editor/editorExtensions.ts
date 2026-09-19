import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import type { AnyExtension } from '@tiptap/react';
import { SlashCommands, type SlashMenuState } from './slashCommands';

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

    // Rendering only. There is no insertion path until image uploads exist.
    Image.configure({ allowBase64: false }),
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

  return extensions;
}
