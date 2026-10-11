import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Editor, JSONContent } from '@tiptap/react';
import * as mediaApi from '../../media/media.api';
import { ApiRequestError } from '../../../services/apiClient';
import { ArticleEditor } from './ArticleEditor';
import { ArticleContent } from './ArticleContent';

/**
 * The editor's image button (docs/PRD.md §15.1). The upload itself is mocked;
 * the editor, toolbar and dialog are real.
 */

vi.mock('../../media/media.api', async (importOriginal) => {
  const actual = await importOriginal<typeof mediaApi>();
  return { ...actual, uploadImage: vi.fn() };
});
const upload = vi.mocked(mediaApi.uploadImage);

const UPLOADED = {
  id: 'm1',
  url: 'https://res.cloudinary.com/test/image/upload/c3/articles/abc.png',
  mimeType: 'image/png' as const,
  width: 800,
  height: 600,
  bytes: 1234,
};

const CONTENT: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Before ', marks: [{ type: 'bold' }] },
        { type: 'text', text: 'the image.' },
      ],
    },
    { type: 'paragraph', content: [{ type: 'text', text: 'After the image.' }] },
  ],
};

function png(name = 'diagram.png', size = 2048): File {
  return new File([new Uint8Array(size)], name, { type: 'image/png' });
}

beforeEach(() => {
  upload.mockReset();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function mountEditor() {
  let instance: Editor | null = null;
  const onChange = vi.fn();
  render(
    <ArticleEditor
      initialContent={CONTENT}
      onChange={onChange}
      onEditor={(editor) => {
        instance = editor;
      }}
    />,
  );
  return { getEditor: () => instance as unknown as Editor, onChange };
}

async function openDialogAtEndOfFirstParagraph(user: ReturnType<typeof userEvent.setup>) {
  const { getEditor, onChange } = mountEditor();
  const editor = getEditor();
  // Cursor at the end of "the image." in the first paragraph.
  act(() => {
    editor.commands.setTextSelection('Before the image.'.length + 1);
  });
  await user.click(screen.getByRole('button', { name: 'Insert image' }));
  return { editor, onChange, dialog: screen.getByRole('dialog', { name: 'Insert image' }) };
}

describe('Insert image', () => {
  it('shows an Insert image button in the toolbar', () => {
    mountEditor();
    expect(screen.getByRole('button', { name: 'Insert image' })).toBeInTheDocument();
  });

  it('uploads the file and inserts it, with alt text and caption, at the cursor position', async () => {
    const user = userEvent.setup();
    upload.mockResolvedValue(UPLOADED);
    const { editor, onChange, dialog } = await openDialogAtEndOfFirstParagraph(user);

    await user.upload(within(dialog).getByLabelText('Image file'), png());
    await user.type(within(dialog).getByLabelText(/Alt text/), 'Club members by year');
    await user.type(within(dialog).getByLabelText(/Caption/), 'Figure 1. Membership');
    await user.click(within(dialog).getByRole('button', { name: 'Insert image' }));

    expect(upload).toHaveBeenCalledTimes(1);
    const json = editor.getJSON();
    expect(json.content?.map((node) => node.type)).toEqual(['paragraph', 'image', 'paragraph']);
    expect(json.content?.[1]?.attrs).toMatchObject({
      src: UPLOADED.url,
      alt: 'Club members by year',
      title: 'Figure 1. Membership',
    });
    // Existing formatting is untouched.
    expect(json.content?.[0]).toEqual(CONTENT.content?.[0]);
    expect(json.content?.[2]).toEqual(CONTENT.content?.[1]);
    // The change reaches autosave like any other edit.
    expect(onChange).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('requires alt text unless the image is marked decorative', async () => {
    const user = userEvent.setup();
    upload.mockResolvedValue(UPLOADED);
    const { editor, dialog } = await openDialogAtEndOfFirstParagraph(user);

    await user.upload(within(dialog).getByLabelText('Image file'), png());
    await user.click(within(dialog).getByRole('button', { name: 'Insert image' }));
    expect(within(dialog).getByText(/Describe the image for readers/)).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();

    await user.click(within(dialog).getByLabelText(/Decorative only/));
    await user.click(within(dialog).getByRole('button', { name: 'Insert image' }));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(editor.getJSON().content?.[1]?.attrs).toMatchObject({ alt: '', title: null });
  });

  it.each([
    [
      'an SVG',
      new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }),
      'Choose a JPEG, PNG or WebP image.',
    ],
    [
      'a GIF',
      new File([new Uint8Array(10)], 'anim.gif', { type: 'image/gif' }),
      'Choose a JPEG, PNG or WebP image.',
    ],
    [
      'a PNG named .jpg',
      new File([new Uint8Array(10)], 'photo.jpg', { type: 'image/png' }),
      'Choose a JPEG, PNG or WebP image.',
    ],
    [
      'an oversized file',
      png('huge.png', mediaApi.MAX_IMAGE_BYTES + 1),
      'Images must be 4 MB or smaller.',
    ],
  ])('rejects %s before uploading', async (_label, file, message) => {
    const user = userEvent.setup({ applyAccept: false });
    const { dialog } = await openDialogAtEndOfFirstParagraph(user);

    await user.upload(within(dialog).getByLabelText('Image file'), file);

    expect(within(dialog).getByText(message)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Insert image' })).toBeDisabled();
    expect(upload).not.toHaveBeenCalled();
  });

  it('shows the server’s error and leaves the article unchanged when the upload fails', async () => {
    const user = userEvent.setup();
    upload.mockRejectedValue(
      new ApiRequestError(
        'MEDIA_UNSUPPORTED_TYPE',
        'The file content does not match its image type.',
        415,
      ),
    );
    const { editor, dialog } = await openDialogAtEndOfFirstParagraph(user);
    const before = JSON.stringify(editor.getJSON());

    await user.upload(within(dialog).getByLabelText('Image file'), png());
    await user.type(within(dialog).getByLabelText(/Alt text/), 'Chart');
    await user.click(within(dialog).getByRole('button', { name: 'Insert image' }));

    expect(
      await within(dialog).findByText('The file content does not match its image type.'),
    ).toBeInTheDocument();
    expect(JSON.stringify(editor.getJSON())).toBe(before);
  });

  it('renders an inserted image with its alt text and caption in preview', () => {
    render(
      <ArticleContent
        content={{
          type: 'doc',
          content: [
            { type: 'image', attrs: { src: UPLOADED.url, alt: 'A diagram', title: 'Figure 2' } },
            { type: 'image', attrs: { src: UPLOADED.url, alt: 'No caption' } },
          ],
        }}
      />,
    );

    const captioned = screen.getByRole('img', { name: 'A diagram' });
    expect(captioned).toHaveAttribute('src', UPLOADED.url);
    expect(captioned.closest('figure')?.querySelector('figcaption')?.textContent).toBe('Figure 2');
    expect(screen.getByRole('img', { name: 'No caption' }).closest('figure')).toBeNull();
  });
});
