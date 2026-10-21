import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../../components/ui/Icon';

/**
 * A focused viewer for an article's images.
 *
 * Shows the same image the body already displays (the same `src`, from the
 * sanitised article content) at the largest size the screen allows, with its
 * alt text as the caption. Arrow keys or the side buttons move between the
 * article's images; Escape, the close button or a click on the backdrop
 * closes it and returns focus to whatever opened it.
 */
export interface LightboxImage {
  src: string;
  alt: string;
}

interface ImageLightboxProps {
  images: LightboxImage[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

export function ImageLightbox({ images, index, onIndexChange, onClose }: ImageLightboxProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const image = images[index];
  const count = images.length;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (event.key === 'ArrowRight' && count > 1) {
        onIndexChange((index + 1) % count);
      } else if (event.key === 'ArrowLeft' && count > 1) {
        onIndexChange((index - 1 + count) % count);
      } else if (event.key === 'Tab') {
        // Keep focus inside the viewer.
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button');
        if (!focusable || focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('keydown', handleKey, true);
    };
  }, [count, index, onClose, onIndexChange]);

  if (!image) return null;

  const navButton =
    'floating absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border text-ink transition-transform duration-150 hover:scale-105 active:scale-95';

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 bg-black/80 backdrop-blur-md"
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={count > 1 ? `Image ${String(index + 1)} of ${String(count)}` : 'Image'}
        className="pointer-events-none relative flex h-full w-full flex-col items-center justify-center px-3 pt-16 pb-6 sm:px-16"
      >
        <div className="pointer-events-auto absolute top-3 right-3 left-3 flex items-center justify-between gap-3 pt-[env(safe-area-inset-top)]">
          <p className="font-mono text-xs text-white/70 tabular-nums">
            {count > 1 ? `${String(index + 1)} / ${String(count)}` : ''}
          </p>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close image"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        <figure className="pointer-events-auto flex max-h-full min-h-0 flex-col items-center gap-3">
          <img
            key={image.src}
            src={image.src}
            alt={image.alt}
            className="animate-zoom-in max-h-[calc(100dvh-9rem)] max-w-full rounded-xl object-contain shadow-pop"
          />
          {image.alt && (
            <figcaption className="max-w-2xl text-center text-sm text-white/75">
              {image.alt}
            </figcaption>
          )}
        </figure>

        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => {
                onIndexChange((index - 1 + count) % count);
              }}
              aria-label="Previous image"
              className={`${navButton} pointer-events-auto left-3 sm:left-5`}
            >
              <Icon name="chevronLeft" className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onIndexChange((index + 1) % count);
              }}
              aria-label="Next image"
              className={`${navButton} pointer-events-auto right-3 sm:right-5`}
            >
              <Icon name="chevronRight" className="h-5 w-5" />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
