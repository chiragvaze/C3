import { useEffect, type ReactNode, type RefObject } from 'react';
import {
  EditorContent,
  useEditor,
  type AnyExtension,
  type Editor,
  type JSONContent,
} from '@tiptap/react';
import { buildExtensions } from './editorExtensions';

/**
 * Read-only renderer for article content, used by Preview.
 *
 * Rendering goes through TipTap from the stored JSON rather than injecting an
 * HTML string, so there is no `dangerouslySetInnerHTML` anywhere in the
 * article path (docs/SECURITY.md §9).
 */
export function ArticleContent({
  content,
  extensions,
  onEditor,
  overlay,
  overlayRef,
}: {
  content: JSONContent | null;
  /** Presentation-only extensions, e.g. review annotation highlights. */
  extensions?: AnyExtension[];
  /** Receives the editor instance whenever it is (re)created. */
  onEditor?: (editor: Editor | null) => void;
  /** Rendered over the content, inside a positioned wrapper. */
  overlay?: ReactNode;
  overlayRef?: RefObject<HTMLDivElement | null>;
}) {
  const editor = useEditor(
    {
      extensions: buildExtensions({
        editable: false,
        ...(extensions ? { extra: extensions } : {}),
      }),
      content: content ?? undefined,
      editable: false,
      editorProps: {
        attributes: { class: 'prose-editor text-ink leading-relaxed' },
      },
    },
    [content],
  );

  useEffect(() => {
    onEditor?.(editor);
  }, [editor, onEditor]);

  if (!editor) return null;

  if (overlay === undefined) return <EditorContent editor={editor} />;

  return (
    <div ref={overlayRef} className="relative">
      <EditorContent editor={editor} />
      {overlay}
    </div>
  );
}
