import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useToast } from '../../../components/ui/toast/useToast';
import { hasFinePointer } from '../../../hooks/motion';
import { copyText } from '../../../utils/clipboard';
import { clipQuote, quoteLink, selectionWithin } from './quote';

/**
 * The state behind quote sharing on the article page.
 *
 * - `live` is the passage selected right now, with its on-screen position —
 *   what the floating "Share quote" action follows.
 * - `quote` is the passage the reader most recently selected in the body. It
 *   survives focus moving to the Share menu (on some browsers activating a
 *   button collapses the selection), so a keyboard or screen-reader user can
 *   select text and then reach "Share a quote" with Tab. It is forgotten as
 *   soon as the reader presses inside the body again, so it never outlives the
 *   selection it came from.
 */
export interface LiveSelection {
  text: string;
  /** Viewport coordinates of the selection's bounding box. */
  rect: { top: number; bottom: number; left: number; width: number };
}

export interface QuoteShareState {
  live: LiveSelection | null;
  quote: string | null;
  /** Shares `quote`, or explains how to choose one when there is none. */
  share: () => Promise<void>;
}

function rectOf(range: Range): LiveSelection['rect'] {
  const rect = range.getBoundingClientRect();
  return { top: rect.top, bottom: rect.bottom, left: rect.left, width: rect.width };
}

export function useQuoteShare(body: RefObject<HTMLElement | null>, title: string): QuoteShareState {
  const toast = useToast();
  const [live, setLive] = useState<LiveSelection | null>(null);
  const [quote, setQuote] = useState<string | null>(null);
  const rangeRef = useRef<Range | null>(null);

  useEffect(() => {
    let frame = 0;

    function read() {
      frame = 0;
      const found = selectionWithin(body.current, window.getSelection());
      rangeRef.current = found?.range ?? null;
      if (!found) {
        setLive(null);
        return;
      }
      setLive({ text: found.text, rect: rectOf(found.range) });
      setQuote(found.text);
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(read);
    }

    // Follow the selection while the page scrolls, so the action stays put.
    function follow() {
      const range = rangeRef.current;
      if (!range) return;
      setLive((current) => (current ? { ...current, rect: rectOf(range) } : current));
    }

    // A press inside the body starts a new selection (or clears it): the
    // remembered quote goes with it.
    function forget(event: PointerEvent) {
      if (body.current?.contains(event.target as Node)) setQuote(null);
    }

    document.addEventListener('selectionchange', schedule);
    document.addEventListener('pointerdown', forget);
    window.addEventListener('scroll', follow, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', schedule);
      document.removeEventListener('pointerdown', forget);
      window.removeEventListener('scroll', follow);
    };
  }, [body]);

  const share = useCallback(async () => {
    if (!quote) {
      toast.show('Select a passage to quote', {
        tone: 'info',
        description:
          'Select text in the article — by mouse, touch, or Shift + arrow keys with caret browsing (F7) — then choose Share a quote.',
        duration: 8000,
      });
      return;
    }

    const text = clipQuote(quote);
    const link = quoteLink(window.location.href, quote);

    // A phone has a native share sheet; a desktop gets the clipboard.
    if (!hasFinePointer() && 'share' in navigator) {
      try {
        await navigator.share({ title, text: `“${text}”`, url: link });
      } catch {
        // Dismissed — nothing to report.
      }
      return;
    }

    if (await copyText(`“${text}”\n— ${title}\n${link}`)) {
      toast.show('Quote copied', {
        description: 'With a link that opens the article at this passage.',
      });
      window.getSelection()?.removeAllRanges();
      setQuote(null);
    } else {
      toast.show('Could not copy the quote', {
        tone: 'error',
        description: 'Your browser refused clipboard access.',
      });
    }
  }, [quote, title, toast]);

  return { live, quote, share };
}
