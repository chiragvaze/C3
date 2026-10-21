import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import {
  EditorContent,
  useEditor,
  type AnyExtension,
  type Editor,
  type JSONContent,
} from '@tiptap/react';
import { buildExtensions } from './editorExtensions';
import type { SlashMenuState } from './slashCommands';
import { EditorToolbar } from './EditorToolbar';
import { ImageInsertDialog } from './ImageInsertDialog';
import { hasExternalImages } from './articleImage';

const EXTERNAL_IMAGE_NOTICE =
  'Images from other websites were not added. Upload your own copy with Insert image.';

/** A pending image insertion: where it goes, and a file if one was dropped. */
interface ImageRequest {
  pos: number;
  file: File | null;
}

function firstImageFile(files: FileList | null | undefined): File | null {
  if (!files) return null;
  return Array.from(files).find((file) => file.type.startsWith('image/')) ?? null;
}

interface ArticleEditorProps {
  initialContent: JSONContent | null;
  onChange: (content: JSONContent) => void;
  /** Presentation-only extensions, e.g. review annotation highlights. */
  extensions?: AnyExtension[];
  /** Receives the editor instance once it exists. */
  onEditor?: (editor: Editor | null) => void;
  /** Rendered over the body, inside a positioned wrapper. */
  overlay?: ReactNode;
  overlayRef?: RefObject<HTMLDivElement | null>;
}

/**
 * The TipTap editing surface (docs/PRD.md §15.1, docs/UI-UX.md §7).
 *
 * Content is held as structured JSON throughout; no HTML string is produced or
 * consumed, which is what keeps the body safe by construction
 * (docs/CODING-RULES.md §14).
 */
export function ArticleEditor({
  initialContent,
  onChange,
  extensions,
  onEditor,
  overlay,
  overlayRef,
}: ArticleEditorProps) {
  const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);
  const [imageRequest, setImageRequest] = useState<ImageRequest | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const editor = useEditor({
    extensions: buildExtensions({
      editable: true,
      onSlashStateChange: setSlashMenu,
      ...(extensions ? { extra: extensions } : {}),
    }),
    content: initialContent ?? undefined,
    editorProps: {
      attributes: {
        class: 'prose-editor min-h-[28rem] px-5 py-6 focus:outline-none sm:px-8 sm:py-8',
        'aria-label': 'Article body',
      },
      // An image file dropped or pasted into the body opens the insert
      // dialog at that spot; it is uploaded like any other, never inlined.
      handleDrop: (view, event, _slice, moved) => {
        if (!moved && hasExternalImages(event.dataTransfer?.getData('text/html') ?? '')) {
          setNotice(EXTERNAL_IMAGE_NOTICE);
        }
        const file = moved ? null : firstImageFile(event.dataTransfer?.files);
        if (!file) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        setImageRequest({ pos: at?.pos ?? view.state.selection.to, file });
        return true;
      },
      handlePaste: (view, event) => {
        // The rest of the pasted content still goes in; the parser drops the
        // external images (`articleImage.ts`). Say so rather than lose them
        // silently.
        if (hasExternalImages(event.clipboardData?.getData('text/html') ?? '')) {
          setNotice(EXTERNAL_IMAGE_NOTICE);
        }
        const file = firstImageFile(event.clipboardData?.files);
        if (!file) return false;
        event.preventDefault();
        setImageRequest({ pos: view.state.selection.to, file });
        return true;
      },
    },
    onUpdate: ({ editor: instance }) => {
      onChange(instance.getJSON());
    },
  });

  useEffect(() => {
    onEditor?.(editor);
  }, [editor, onEditor]);

  if (!editor) {
    return (
      <div
        className="skeleton min-h-[28rem] rounded-2xl border border-line"
        role="status"
        aria-label="Loading editor"
      />
    );
  }

  return (
    <div className="overflow-clip rounded-2xl border border-line bg-surface shadow-card transition-[border-color,box-shadow] duration-200 focus-within:border-accent/40 focus-within:shadow-raised">
      <EditorToolbar
        editor={editor}
        onInsertImage={() => {
          // Captured now: the dialog takes focus, and the image must land
          // where the author was writing, not wherever focus ends up.
          setImageRequest({ pos: editor.state.selection.to, file: null });
        }}
      />
      <div ref={overlayRef} className="relative">
        <EditorContent editor={editor} />
        {overlay}
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 border-t border-line bg-subtle px-4 py-2 text-sm text-muted"
        >
          <span>{notice}</span>
          <button
            type="button"
            className="shrink-0 font-medium text-accent hover:underline"
            onClick={() => {
              setNotice(null);
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {imageRequest && (
        <ImageInsertDialog
          initialFile={imageRequest.file}
          onClose={() => {
            setImageRequest(null);
            editor.commands.focus();
          }}
          onInsert={(image) => {
            const pos = Math.min(imageRequest.pos, editor.state.doc.content.size);
            editor.chain().focus().insertContentAt(pos, { type: 'image', attrs: image }).run();
            setImageRequest(null);
          }}
        />
      )}

      {slashMenu && (
        <ul
          role="listbox"
          aria-label="Insert block"
          style={{ top: slashMenu.top, left: slashMenu.left }}
          className="popover animate-pop absolute z-50 w-64 overflow-hidden rounded-xl border p-1"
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
