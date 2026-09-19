import type { Editor } from '@tiptap/react';

interface ToolbarButton {
  label: string;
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
export function EditorToolbar({ editor }: { editor: Editor }) {
  const buttons: ToolbarButton[] = [
    {
      label: 'B',
      title: 'Bold',
      isActive: () => editor.isActive('bold'),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: 'I',
      title: 'Italic',
      isActive: () => editor.isActive('italic'),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: 'H1',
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
      title: 'Bullet list',
      isActive: () => editor.isActive('bulletList'),
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      label: '1. List',
      title: 'Numbered list',
      isActive: () => editor.isActive('orderedList'),
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      label: '❝',
      title: 'Quote',
      isActive: () => editor.isActive('blockquote'),
      run: () => editor.chain().focus().toggleBlockquote().run(),
    },
    {
      label: '</>',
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

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex flex-wrap items-center gap-1 border-b border-slate-200 px-3 py-2"
    >
      {buttons.map((button) => (
        <button
          key={button.title}
          type="button"
          title={button.title}
          aria-label={button.title}
          aria-pressed={button.isActive()}
          onClick={button.run}
          className={`rounded px-2 py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
            button.isActive() ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          {button.label}
        </button>
      ))}

      <button
        type="button"
        title="Link"
        aria-label="Link"
        aria-pressed={editor.isActive('link')}
        onClick={handleLink}
        className={`rounded px-2 py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
          editor.isActive('link') ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
        }`}
      >
        Link
      </button>
    </div>
  );
}
