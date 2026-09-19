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
        class:
          'prose-editor min-h-[24rem] px-4 py-4 focus:outline-none text-slate-900 leading-relaxed',
        'aria-label': 'Article body',
      },
    },
    onUpdate: ({ editor: instance }) => {
      onChange(instance.getJSON());
    },
  });

  if (!editor) {
    return (
      <div className="rounded-lg border border-slate-200 p-4 text-sm text-slate-500" role="status">
        Loading editor…
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-200">
      <EditorToolbar editor={editor} />
      <EditorContent editor={editor} />

      {slashMenu && (
        <ul
          role="listbox"
          aria-label="Insert block"
          style={{ top: slashMenu.top, left: slashMenu.left }}
          className="absolute z-50 w-64 overflow-hidden rounded-md border border-slate-200 bg-white shadow-lg"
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
                className={`flex w-full flex-col items-start px-3 py-2 text-left text-sm ${
                  index === slashMenu.selectedIndex ? 'bg-slate-100' : 'hover:bg-slate-50'
                }`}
              >
                <span className="font-medium text-slate-900">{item.title}</span>
                <span className="text-xs text-slate-500">{item.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
