import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import { Dialog } from '../../../components/ui/Dialog';
import { Button } from '../../../components/ui/Button';
import { Alert } from '../../../components/ui/Alert';
import { Icon } from '../../../components/ui/Icon';
import { ApiRequestError } from '../../../services/apiClient';
import {
  ACCEPT_ATTRIBUTE,
  MAX_IMAGE_BYTES,
  checkImageFile,
  uploadImage,
  type UploadedImage,
} from '../../media/media.api';

/**
 * Insert an image into the article (docs/PRD.md §15.1, §15.3).
 *
 * Choose or drop a JPEG, PNG or WebP file, describe it, optionally caption
 * it, and insert. The upload happens on "Insert" — not on selection — so
 * browsing files never leaves stray uploads behind. The editor's cursor
 * position is captured by the caller when the dialog opens, so the image
 * lands where the author was writing.
 *
 * Alt text is required unless the author marks the image as decorative, in
 * which case it is stored empty — the accessible way to tell screen readers
 * to skip it.
 *
 * Only uploads are offered. Inserting an image by external URL is not: the
 * app has no image proxy, so a third-party image would leak every reader's IP
 * address to that host, and could change after review.
 */

export const MAX_ALT_LENGTH = 300;
export const MAX_CAPTION_LENGTH = 300;

interface Props {
  /** A file already chosen by dropping or pasting it into the editor. */
  initialFile?: File | null;
  onInsert: (image: { src: string; alt: string; title: string | null }) => void;
  onClose: () => void;
}

export function ImageInsertDialog({ initialFile = null, onInsert, onClose }: Props) {
  const fileId = useId();
  const altId = useId();
  const altHintId = useId();
  const captionId = useId();
  const decorativeId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const [file, setFile] = useState<File | null>(() =>
    initialFile && checkImageFile(initialFile) === null ? initialFile : null,
  );
  const [fileError, setFileError] = useState<string | null>(() =>
    initialFile ? checkImageFile(initialFile) : null,
  );
  const [alt, setAlt] = useState('');
  const [decorative, setDecorative] = useState(false);
  const [caption, setCaption] = useState('');
  const [altError, setAltError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  // `Dialog` re-runs its focus handling whenever `onClose` changes identity,
  // so it gets one stable callback that always calls the latest prop.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const close = useCallback(() => {
    controllerRef.current?.abort();
    onCloseRef.current();
  }, []);

  // A local preview of the chosen file; released when it changes or closes.
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // Derived from an external resource (an object URL), not React state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // Closing mid-upload cancels it.
  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  function choose(next: File | undefined) {
    setUploadError(null);
    if (!next) return;
    const problem = checkImageFile(next);
    setFileError(problem);
    setFile(problem ? null : next);
    if (problem) setPreview(null);
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) {
      setFileError('Choose an image to insert.');
      return;
    }
    const description = alt.trim();
    if (!decorative && description === '') {
      setAltError('Describe the image for readers who cannot see it, or mark it as decorative.');
      return;
    }
    setAltError(null);
    setUploadError(null);
    setProgress(0);

    const controller = new AbortController();
    controllerRef.current = controller;
    let uploaded: UploadedImage;
    try {
      uploaded = await uploadImage(file, {
        onProgress: setProgress,
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      setProgress(null);
      setUploadError(
        error instanceof ApiRequestError ? error.message : 'The image could not be uploaded.',
      );
      return;
    }

    onInsert({
      src: uploaded.url,
      alt: decorative ? '' : description.slice(0, MAX_ALT_LENGTH),
      title: caption.trim() === '' ? null : caption.trim().slice(0, MAX_CAPTION_LENGTH),
    });
  }

  const uploading = progress !== null;

  return (
    <Dialog
      title="Insert image"
      description="JPEG, PNG or WebP, up to 4 MB. Location and camera details are removed when it is uploaded."
      onClose={close}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon="image"
            form={`${fileId}-form`}
            pending={uploading}
            disabled={!file || uploading}
          >
            {uploading ? 'Uploading…' : 'Insert image'}
          </Button>
        </>
      }
    >
      <form id={`${fileId}-form`} onSubmit={(event) => void submit(event)} className="space-y-4">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => {
            setDragging(false);
          }}
          onDrop={onDrop}
          className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
            dragging ? 'border-accent bg-accent-soft' : 'border-line bg-subtle/50'
          }`}
        >
          {preview && file ? (
            <div className="space-y-3">
              <img
                src={preview}
                alt=""
                className="mx-auto max-h-56 max-w-full rounded-lg border border-line object-contain"
              />
              <p className="text-xs text-muted">
                {(file.size / 1024).toFixed(0)} KB ·{' '}
                <button
                  type="button"
                  className="font-medium text-accent underline-offset-2 hover:underline"
                  disabled={uploading}
                  onClick={() => inputRef.current?.click()}
                >
                  Choose a different image
                </button>
              </p>
            </div>
          ) : (
            <div className="space-y-2 py-4">
              <Icon name="image" className="mx-auto h-8 w-8 text-faint" />
              <p className="text-sm text-ink">Drag an image here, or</p>
              <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
                Choose a file
              </Button>
            </div>
          )}
          <label htmlFor={fileId} className="sr-only">
            Image file
          </label>
          <input
            ref={inputRef}
            id={fileId}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            disabled={uploading}
            onChange={(event) => {
              choose(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>

        {fileError && <Alert tone="error">{fileError}</Alert>}

        <div className="space-y-1.5">
          <label htmlFor={altId} className="block text-sm font-medium text-ink">
            Alt text {decorative ? '' : <span className="text-danger">*</span>}
          </label>
          <input
            id={altId}
            value={alt}
            maxLength={MAX_ALT_LENGTH}
            disabled={decorative || uploading}
            aria-invalid={altError ? true : undefined}
            aria-describedby={altHintId}
            placeholder="What the image shows, e.g. “Bar chart of club members by year”"
            onChange={(event) => {
              setAlt(event.target.value);
              setAltError(null);
            }}
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-faint disabled:opacity-60"
          />
          <p
            id={altHintId}
            className={`text-xs ${altError ? 'font-medium text-danger' : 'text-muted'}`}
          >
            {altError ?? 'Read aloud by screen readers and shown if the image cannot load.'}
          </p>
          <label htmlFor={decorativeId} className="flex items-center gap-2 text-xs text-muted">
            <input
              id={decorativeId}
              type="checkbox"
              checked={decorative}
              disabled={uploading}
              onChange={(event) => {
                setDecorative(event.target.checked);
                setAltError(null);
              }}
            />
            Decorative only — it adds no information
          </label>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={captionId} className="block text-sm font-medium text-ink">
            Caption <span className="font-normal text-faint">(optional)</span>
          </label>
          <input
            id={captionId}
            value={caption}
            maxLength={MAX_CAPTION_LENGTH}
            disabled={uploading}
            placeholder="Shown under the image"
            onChange={(event) => {
              setCaption(event.target.value);
            }}
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-faint"
          />
        </div>

        {uploading && (
          <div className="space-y-1" role="status" aria-live="polite">
            <div
              className="h-2 overflow-hidden rounded-full bg-subtle"
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round((progress ?? 0) * 100)}
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-150"
                style={{ width: `${String(Math.round((progress ?? 0) * 100))}%` }}
              />
            </div>
            <p className="text-xs text-muted">Uploading… {Math.round((progress ?? 0) * 100)}%</p>
          </div>
        )}

        {uploadError && <Alert tone="error">{uploadError}</Alert>}

        <p className="text-xs text-faint">
          Maximum {String(MAX_IMAGE_BYTES / (1024 * 1024))} MB. Only upload images you have the
          right to publish.
        </p>
      </form>
    </Dialog>
  );
}
