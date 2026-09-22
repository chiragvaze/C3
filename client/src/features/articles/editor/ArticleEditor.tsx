import { useState } from 'react';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import { buildExtensions } from './editorExtensions';
import type { SlashMenuState } from './slashCommands';
import { EditorToolbar } from './EditorToolbar';

interface ArticleEditorProps {
  initialContent: JSONContent | null;
  onChange: (content: JSONContent) => void;
}

/**
 * The TipTap editing surface (docs/PRD.md §15.1, docs/UI-UX.md §7).
 *
 * Content is held as structured JSON throughout; no HTML string is produced or
 * consumed, which is what keeps the body safe by construction
 * (docs/CODING-RULES.md §14).
 */
export function ArticleEditor({ initialContent, onChange }: ArticleEditorProps) {
  const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);

  const editor = useEditor({
    extensions: buildExtensions({ editable: true, onSlashStateChange: setSlashMenu }),
    content: initialContent ?? undefined,
    editorProps: {
      attributes: {
        class: 'prose-editor min-h-[26rem] px-4 py-5 focus:outline-none sm:px-6',
        'aria-label': 'Article body',
      },
    },
    onUpdate: ({ editor: instance }) => {
      onChange(instance.getJSON());
    },
  });

  if (!editor) {
    return (
      <div
        className="min-h-[26rem] animate-shimmer rounded-xl border border-line bg-subtle"
        role="status"
        aria-label="Loading editor"
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <EditorToolbar editor={editor} />
      <EditorContent editor={editor} />

      {slashMenu && (
        <ul
          role="listbox"
          aria-label="Insert block"
          style={{ top: slashMenu.top, left: slashMenu.left }}
          className="absolute z-50 w-64 overflow-hidden rounded-xl border border-line bg-elevated p-1 shadow-pop"
        >
          {slashMenu.items.map((item, index) => (
            <li key={item.title}>
              <button
                type="button"
                role="option"
                aria-selected={index === slashMenu.selectedIndex}
                onMouseDown={(event) => {
                  // mousedown, not click: the editor must not lose selection
                  // before the command runs.
                  event.preventDefault();
                  slashMenu.select(index);
                }}
                className={`flex w-full flex-col items-start rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                  index === slashMenu.selectedIndex ? 'bg-subtle' : 'hover:bg-subtle'
                }`}
              >
                <span className="font-medium text-ink">{item.title}</span>
                <span className="text-xs text-muted">{item.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
