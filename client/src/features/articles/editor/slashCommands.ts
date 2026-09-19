import { Extension, type Editor, type Range } from '@tiptap/react';
import Suggestion, { type SuggestionProps } from '@tiptap/suggestion';

/**
 * Slash-command menu (docs/PRD.md §15.1).
 *
 * Typing `/` at the start of a block offers the block types the editor
 * supports. Every item runs an ordinary TipTap command, so the menu cannot
 * insert a node the server-side allow-list would reject.
 */

export interface SlashCommandItem {
  title: string;
  hint: string;
  run: (editor: Editor, range: Range) => void;
}

export const SLASH_COMMAND_ITEMS: readonly SlashCommandItem[] = [
  {
    title: 'Heading 1',
    hint: 'Large section heading',
    run: (editor, range) =>
      editor.chain().focus().deleteRange(range).setNode('heading', { level: 1 }).run(),
  },
  {
    title: 'Heading 2',
    hint: 'Medium section heading',
    run: (editor, range) =>
      editor.chain().focus().deleteRange(range).setNode('heading', { level: 2 }).run(),
  },
  {
    title: 'Heading 3',
    hint: 'Small section heading',
    run: (editor, range) =>
      editor.chain().focus().deleteRange(range).setNode('heading', { level: 3 }).run(),
  },
  {
    title: 'Paragraph',
    hint: 'Plain text',
    run: (editor, range) => editor.chain().focus().deleteRange(range).setParagraph().run(),
  },
  {
    title: 'Bullet list',
    hint: 'Unordered list',
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    title: 'Numbered list',
    hint: 'Ordered list',
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    title: 'Quote',
    hint: 'Block quotation',
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
  },
  {
    title: 'Code block',
    hint: 'Preformatted code',
    run: (editor, range) => editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
  },
  {
    title: 'Divider',
    hint: 'Horizontal rule',
    run: (editor, range) => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
];

/** Menu state handed to the host component for rendering. */
export interface SlashMenuState {
  items: readonly SlashCommandItem[];
  selectedIndex: number;
  top: number;
  left: number;
  select: (index: number) => void;
}

export interface SlashCommandsOptions {
  onStateChange: (state: SlashMenuState | null) => void;
}

/**
 * Wires TipTap's suggestion plugin to a React-rendered menu.
 *
 * The plugin owns matching and key handling; the host component owns
 * presentation, keeping the menu inside the existing design system.
 */
export const SlashCommands = Extension.create<SlashCommandsOptions>({
  name: 'slashCommands',

  addOptions() {
    return { onStateChange: () => undefined };
  },

  addProseMirrorPlugins() {
    const { onStateChange } = this.options;

    let selectedIndex = 0;
    let latest: SuggestionProps<SlashCommandItem> | null = null;

    function publish(): void {
      if (!latest || latest.items.length === 0) {
        onStateChange(null);
        return;
      }

      const rect = latest.clientRect?.();
      const props = latest;

      onStateChange({
        items: props.items,
        selectedIndex,
        top: rect ? rect.bottom + window.scrollY + 6 : 0,
        left: rect ? rect.left + window.scrollX : 0,
        select: (index: number) => {
          const item = props.items[index];
          if (item) props.command(item);
        },
      });
    }

    return [
      Suggestion<SlashCommandItem>({
        editor: this.editor,
        char: '/',
        startOfLine: true,
        allowSpaces: false,

        items: ({ query }) =>
          SLASH_COMMAND_ITEMS.filter((item) =>
            item.title.toLowerCase().startsWith(query.toLowerCase()),
          ).slice(0, 9),

        command: ({ editor, range, props }) => {
          props.run(editor, range);
        },

        render: () => ({
          onStart: (props) => {
            selectedIndex = 0;
            latest = props;
            publish();
          },

          onUpdate: (props) => {
            latest = props;
            // Keep the highlight inside the newly filtered list.
            if (selectedIndex >= props.items.length) selectedIndex = 0;
            publish();
          },

          onKeyDown: ({ event }) => {
            if (!latest || latest.items.length === 0) return false;

            if (event.key === 'ArrowDown') {
              selectedIndex = (selectedIndex + 1) % latest.items.length;
              publish();
              return true;
            }

            if (event.key === 'ArrowUp') {
              selectedIndex = (selectedIndex - 1 + latest.items.length) % latest.items.length;
              publish();
              return true;
            }

            if (event.key === 'Enter') {
              const item = latest.items[selectedIndex];
              if (item) {
                latest.command(item);
                return true;
              }
              return false;
            }

            if (event.key === 'Escape') {
              onStateChange(null);
              return true;
            }

            return false;
          },

          onExit: () => {
            selectedIndex = 0;
            latest = null;
            onStateChange(null);
          },
        }),
      }),
    ];
  },
});
