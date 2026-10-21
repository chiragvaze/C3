import { useEffect, useRef, useState, type RefObject } from 'react';
import { Icon } from '../../../components/ui/Icon';
import { bodyImages } from './bodyElements';
import { copyText } from '../../../utils/clipboard';

/**
 * Contextual controls over the rendered article body: a language label and a
 * copy button on every code block, and an expand button on every image.
 *
 * Nothing is written into the ProseMirror DOM. This component is an overlay
 * laid exactly over the body (`absolute inset-0` in the same positioned
 * wrapper); it measures the body's `pre` and `img` elements and places real
 * buttons over them. Measurements are redone when the body changes size
 * (fonts loading, an image arriving, the reader changing text size) — never
 * on scroll, because the overlay scrolls with the text.
 *
 * Images also open on click or tap directly; the button is the keyboard and
 * discoverability path. On a touch screen the expand button is always shown,
 * since there is no hover to reveal it.
 */
interface Spot {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface CodeSpot extends Spot {
  language: string | null;
  lines: number;
}

interface ArticleBodyToolsProps {
  /** The element the article body renders into. */
  body: RefObject<HTMLElement | null>;
  onOpenImage: (index: number) => void;
}

const COPIED_FOR_MS = 2000;

function languageOf(pre: HTMLElement): string | null {
  const code = pre.querySelector('code');
  const match = /(?:^|\s)language-([\w#+.-]+)/.exec(code?.className ?? '');
  return match?.[1] ?? null;
}

function sameSpots(a: readonly Spot[], b: readonly Spot[]): boolean {
  return (
    a.length === b.length &&
    a.every((spot, index) => {
      const other = b[index];
      return (
        other !== undefined &&
        spot.top === other.top &&
        spot.left === other.left &&
        spot.width === other.width &&
        spot.height === other.height
      );
    })
  );
}

export function ArticleBodyTools({ body, onOpenImage }: ArticleBodyToolsProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [codes, setCodes] = useState<CodeSpot[]>([]);
  const [images, setImages] = useState<Spot[]>([]);
  const [hovered, setHovered] = useState(-1);
  const [copied, setCopied] = useState(-1);

  // Measure.
  useEffect(() => {
    const root = body.current;
    const layer = layerRef.current;
    if (!root || !layer) return;

    let frame = 0;

    function measure() {
      frame = 0;
      if (!root || !layer) return;
      const base = layer.getBoundingClientRect();
      const spotOf = (element: Element): Spot => {
        const rect = element.getBoundingClientRect();
        return {
          top: Math.round(rect.top - base.top),
          left: Math.round(rect.left - base.left),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      };

      const nextCodes = [...root.querySelectorAll<HTMLElement>('.prose-editor pre')].map((pre) => ({
        ...spotOf(pre),
        language: languageOf(pre),
        lines: (pre.textContent ?? '').replace(/\n$/, '').split('\n').length,
      }));
      const nextImages = bodyImages(root).map(spotOf);

      setCodes((current) => (sameSpots(current, nextCodes) ? current : nextCodes));
      setImages((current) => (sameSpots(current, nextImages) ? current : nextImages));
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }

    schedule();
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    // The read-only editor renders its content a tick after mounting.
    const mutation = new MutationObserver(schedule);
    mutation.observe(root, { childList: true, subtree: true });
    // `load` does not bubble, but it can be caught on the way down.
    root.addEventListener('load', schedule, true);
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      root.removeEventListener('load', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [body]);

  // Hover and click on the images themselves.
  useEffect(() => {
    const root = body.current;
    if (!root) return;

    function imageIndex(target: EventTarget | null): number {
      return target instanceof HTMLImageElement ? bodyImages(root).indexOf(target) : -1;
    }

    function handleOver(event: PointerEvent) {
      const index = imageIndex(event.target);
      if (index >= 0) setHovered(index);
    }
    function handleOut(event: PointerEvent) {
      if (imageIndex(event.target) < 0) return;
      // Moving onto the expand button keeps it visible.
      if (layerRef.current?.contains(event.relatedTarget as Node | null)) return;
      setHovered(-1);
    }
    function handleClick(event: MouseEvent) {
      const index = imageIndex(event.target);
      if (index >= 0) onOpenImage(index);
    }

    root.addEventListener('pointerover', handleOver);
    root.addEventListener('pointerout', handleOut);
    root.addEventListener('click', handleClick);
    return () => {
      root.removeEventListener('pointerover', handleOver);
      root.removeEventListener('pointerout', handleOut);
      root.removeEventListener('click', handleClick);
    };
  }, [body, onOpenImage]);

  useEffect(() => {
    if (copied < 0) return;
    const timer = setTimeout(() => {
      setCopied(-1);
    }, COPIED_FOR_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);

  async function copyCode(index: number) {
    const pre = body.current?.querySelectorAll<HTMLElement>('.prose-editor pre')[index];
    if (!pre) return;
    // If both copy paths are refused the code is still selectable by hand.
    if (await copyText(pre.textContent ?? '')) setCopied(index);
  }

  return (
    <div ref={layerRef} className="pointer-events-none absolute inset-0">
      {codes.map((code, index) => (
        <div
          key={`code-${String(index)}`}
          className="absolute flex h-[2.1rem] items-center justify-between gap-2 px-3"
          style={{ top: code.top, left: code.left, width: code.width }}
        >
          <span className="flex items-center gap-2 font-mono text-[0.625rem] font-medium tracking-[0.14em] text-muted uppercase">
            <span aria-hidden="true" className="flex gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />
              <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />
              <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />
            </span>
            {code.language ?? 'Code'}
            <span className="tracking-normal normal-case">
              · {code.lines} {code.lines === 1 ? 'line' : 'lines'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void copyCode(index)}
            aria-label={copied === index ? 'Code copied' : 'Copy code'}
            className={`pointer-events-auto flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 font-mono text-[0.6875rem] font-medium transition-colors duration-150 pointer-coarse:h-10 ${
              copied === index ? 'text-positive' : 'text-muted hover:bg-surface hover:text-ink'
            }`}
          >
            <Icon name={copied === index ? 'check' : 'copy'} className="h-3.5 w-3.5" />
            <span aria-hidden="true">{copied === index ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      ))}

      {images.map((image, index) => (
        <button
          key={`image-${String(index)}`}
          type="button"
          onClick={() => {
            onOpenImage(index);
          }}
          onPointerEnter={() => {
            setHovered(index);
          }}
          onPointerLeave={() => {
            setHovered(-1);
          }}
          aria-label={`Expand image ${String(index + 1)}`}
          className={`floating pointer-events-auto absolute flex h-9 w-9 -translate-x-full pointer-coarse:h-11 pointer-coarse:w-11 cursor-pointer items-center justify-center rounded-lg border text-ink transition-[opacity,transform] duration-200 ease-out-quint focus-visible:scale-100 focus-visible:opacity-100 pointer-coarse:scale-100 pointer-coarse:opacity-100 ${
            hovered === index ? 'scale-100 opacity-100' : 'scale-90 opacity-0'
          }`}
          // Anchored by its right edge, 10px inside the image, whatever its size.
          style={{ top: image.top + 10, left: image.left + image.width - 10 }}
        >
          <Icon name="maximize" className="h-4 w-4" />
        </button>
      ))}

      <span className="sr-only" aria-live="polite">
        {copied >= 0 ? 'Code copied to the clipboard' : ''}
      </span>
    </div>
  );
}
