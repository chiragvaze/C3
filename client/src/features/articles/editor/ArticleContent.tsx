import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import { buildExtensions } from './editorExtensions';

/**
 * Read-only renderer for article content, used by Preview.
 *
 * Rendering goes through TipTap from the stored JSON rather than injecting an
 * HTML string, so there is no `dangerouslySetInnerHTML` anywhere in the
 * article path (docs/SECURITY.md §9).
 */
export function ArticleContent({ content }: { content: JSONContent | null }) {
  const editor = useEditor(
    {
      extensions: buildExtensions({ editable: false }),
      content: content ?? undefined,
      editable: false,
      editorProps: {
        attributes: { class: 'prose-editor text-slate-800 leading-relaxed' },
      },
    },
    [content],
  );

  if (!editor) return null;

  return <EditorContent editor={editor} />;
}
