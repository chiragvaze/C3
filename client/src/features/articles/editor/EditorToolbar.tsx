import type { Editor } from '@tiptap/react';
import { Icon, type IconName } from '../../../components/ui/Icon';

interface ToolbarButton {
  label: string;
  /** Shown instead of `label` when present. */
  icon?: IconName;
  /** Starts a new visual group in the toolbar. */
  group?: boolean;
  title: string;
  isActive: () => boolean;
  run: () => void;
}

/**
 * Formatting controls for the capabilities listed in docs/PRD.md §15.1.
 *
 * Every control maps to a TipTap command, so the toolbar and the slash menu
 * can only produce the same allow-listed node and mark types.
 */
export function EditorToolbar({
  editor,
  onInsertImage,
}: {
  editor: Editor;
  /** Opens the image dialog at the current cursor position. */
  onInsertImage?: () => void;
}) {
  const buttons: ToolbarButton[] = [
    {
      label: 'B',
      icon: 'bold',
      title: 'Bold',
      isActive: () => editor.isActive('bold'),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: 'I',
      icon: 'italic',
      title: 'Italic',
      isActive: () => editor.isActive('italic'),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: 'H1',
      group: true,
      title: 'Heading 1',
      isActive: () => editor.isActive('heading', { level: 1 }),
      run: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
    },
    {
      label: 'H2',
      title: 'Heading 2',
      isActive: () => editor.isActive('heading', { level: 2 }),
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      label: 'H3',
      title: 'Heading 3',
      isActive: () => editor.isActive('heading', { level: 3 }),
      run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    {
      label: '• List',
      icon: 'list',
      group: true,
      title: 'Bullet list',
      isActive: () => editor.isActive('bulletList'),
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      label: '1. List',
      icon: 'listOrdered',
      title: 'Numbered list',
      isActive: () => editor.isActive('orderedList'),
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      label: '❝',
      icon: 'quote',
      group: true,
      title: 'Quote',
      isActive: () => editor.isActive('blockquote'),
      run: () => editor.chain().focus().toggleBlockquote().run(),
    },
    {
      label: '</>',
      icon: 'code',
      title: 'Code block',
      isActive: () => editor.isActive('codeBlock'),
      run: () => editor.chain().focus().toggleCodeBlock().run(),
    },
  ];

  function handleLink() {
    const previous = editor.getAttributes('link')['href'] as string | undefined;
    const input = window.prompt('Link URL (http or https)', previous ?? 'https://');

    if (input === null) return;

    if (input.trim() === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }

    // The server rejects anything that is not http(s); check here too so the
    // author gets immediate feedback rather than a failed save.
    let parsed: URL;
    try {
      parsed = new URL(input.trim());
    } catch {
      window.alert('Enter a full address starting with http:// or https://');
      return;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      window.alert('Only http and https links are allowed.');
      return;
    }

    editor.chain().focus().extendMarkRange('link').setLink({ href: parsed.toString() }).run();
  }

  const itemClass = (active: boolean) =>
    `flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-md px-1.5 text-xs font-semibold transition-[background-color,color] duration-100 pointer-coarse:h-11 pointer-coarse:min-w-11 ${
      active ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-subtle hover:text-ink'
    }`;

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      // Sticks under the editor's action bar while a long draft scrolls, so
      // formatting is never a scroll away; scrolls sideways on a phone.
      className="no-scrollbar sticky top-[7.9rem] z-20 flex items-center gap-0.5 overflow-x-auto border-b border-line bg-surface/95 px-2 py-1.5 backdrop-blur-sm"
    >
      {buttons.map((button) => (
        <span key={button.title} className="flex shrink-0 items-center gap-0.5">
          {button.group && <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />}
          <button
            type="button"
            title={button.title}
            aria-label={button.title}
            aria-pressed={button.isActive()}
            onClick={button.run}
            className={itemClass(button.isActive())}
          >
            {button.icon ? (
              <Icon name={button.icon} className="h-4 w-4" />
            ) : (
              <span className="font-mono">{button.label}</span>
            )}
          </button>
        </span>
      ))}

      <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-line" />
      <button
        type="button"
        title="Link"
        aria-label="Link"
        aria-pressed={editor.isActive('link')}
        onClick={handleLink}
        className={`${itemClass(editor.isActive('link'))} shrink-0`}
      >
        <Icon name="link" className="h-4 w-4" />
      </button>

      {onInsertImage && (
        <button
          type="button"
          title="Insert image"
          aria-label="Insert image"
          onClick={onInsertImage}
          className={`${itemClass(false)} shrink-0 gap-1.5 px-2`}
        >
          <Icon name="image" className="h-4 w-4" />
          <span className="hidden text-xs font-medium sm:inline">Image</span>
        </button>
      )}

      <span className="ml-auto hidden shrink-0 items-center gap-1.5 pl-3 text-[0.6875rem] text-faint md:flex">
        Type
        <kbd className="rounded border border-line bg-subtle px-1 font-mono text-[0.625rem]">/</kbd>
        for blocks
      </span>
    </div>
  );
}
