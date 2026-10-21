import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Icon } from '../../components/ui/Icon';
import { copyText } from '../../utils/clipboard';

/**
 * Share an article (docs/PRD.md §23.3).
 *
 * Entirely client-side. There is no share endpoint and no share counter: a
 * client can claim a share that never happened, so counting them would record
 * a number the server cannot stand behind. `engagement.shareCount` stays at
 * its default for a future analytics phase (Phase 8 decision A7).
 *
 * The URL shared is the article's own canonical address, which Phase 7
 * guarantees is stable across publish and unpublish.
 */

interface ShareMenuProps {
  title: string;
  /** Absolute, shareable URL for the article. */
  url: string;
  /** `rail`: icon-only trigger; the menu opens upward from the phone action bar and drops down from the desktop byline. */
  variant?: 'pill' | 'rail';
  /**
   * Adds "Share a quote": the keyboard-reachable way to share a passage the
   * reader has selected (the floating action over a selection is the pointer
   * shortcut). `text` is the selected passage, or `null` when there is none —
   * the item then explains how to select one rather than sharing anything.
   */
  quote?: { text: string | null; onShare: () => void };
}

interface ShareTarget {
  label: string;
  href: (url: string, title: string) => string;
}

/**
 * The documented targets.
 *
 * Instagram has no public web share URL — it accepts shared links only from a
 * device's native share sheet — so it is served by the native option below
 * rather than by a link that would silently do nothing.
 */
const TARGETS: readonly ShareTarget[] = [
  {
    label: 'WhatsApp',
    href: (url, title) => `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`,
  },
  {
    label: 'X',
    href: (url, title) =>
      `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`,
  },
  {
    label: 'Facebook',
    href: (url) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
  },
  {
    label: 'LinkedIn',
    href: (url) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
  },
  {
    label: 'Email',
    href: (url, title) =>
      `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`,
  },
];

const ITEM =
  'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-ink transition-colors hover:bg-subtle focus-visible:bg-subtle pointer-coarse:py-3';

/**
 * A menu button in the ARIA sense: opening it moves focus to the first item,
 * arrow keys (and Home/End) move between items, Escape closes it and puts
 * focus back on the trigger, and Tab closes it and carries on.
 */
export function ShareMenu({ title, url, variant = 'pill', quote }: ShareMenuProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const quoteHintId = useId();

  const items = () => [
    ...(menuRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? []),
  ];

  // Move focus into the menu when it opens.
  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);

  // Close on a press outside, like any menu.
  useEffect(() => {
    if (!open) return;

    function handlePointer(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener('pointerdown', handlePointer);
    return () => {
      document.removeEventListener('pointerdown', handlePointer);
    };
  }, [open]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  function handleMenuKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const move = (next: number) => {
      event.preventDefault();
      list[(next + list.length) % list.length]?.focus();
    };

    switch (event.key) {
      case 'ArrowDown':
        move(index + 1);
        break;
      case 'ArrowUp':
        move(index - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(list.length - 1);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        close(true);
        break;
      case 'Tab':
        setOpen(false);
        break;
      default:
        break;
    }
  }

  const canShareNatively = typeof navigator !== 'undefined' && 'share' in navigator;

  async function handleCopy() {
    // Clipboard access can be refused outright; the address bar still shows
    // the URL, so that is not worth an error banner.
    if (await copyText(url)) {
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    }
  }

  async function handleNativeShare() {
    try {
      await navigator.share({ title, url });
      setOpen(false);
    } catch {
      // The reader dismissed the sheet. Nothing to report.
    }
  }

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={variant === 'rail' ? 'Share this article' : undefined}
        onClick={() => {
          setOpen((current) => !current);
        }}
        className={`inline-flex cursor-pointer items-center border font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out-quint active:scale-95 ${
          open
            ? 'border-accent/40 bg-accent-soft text-accent'
            : `border-line bg-surface text-muted hover:border-line-strong hover:text-ink ${
                variant === 'rail'
                  ? 'lg:border-transparent lg:bg-transparent lg:hover:bg-subtle'
                  : ''
              }`
        } ${
          variant === 'rail'
            ? 'h-11 w-11 justify-center rounded-full lg:h-9 lg:w-9 lg:rounded-lg'
            : 'h-9 gap-1.5 rounded-full px-3.5 text-sm'
        }`}
      >
        <Icon name="share" className="h-4 w-4" />
        {variant === 'pill' && <span>Share</span>}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Share this article"
          onKeyDown={handleMenuKey}
          className={`popover animate-pop absolute z-50 w-64 rounded-xl border p-1.5 ${
            variant === 'rail'
              ? 'right-0 bottom-full mb-2 lg:top-full lg:bottom-auto lg:mt-2 lg:mb-0'
              : 'right-0 mt-1.5'
          }`}
        >
          <button type="button" role="menuitem" onClick={() => void handleCopy()} className={ITEM}>
            <Icon
              name={copied ? 'check' : 'link'}
              className={`h-4 w-4 shrink-0 ${copied ? 'text-positive' : 'text-faint'}`}
            />
            <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
          </button>

          {quote && (
            <button
              type="button"
              role="menuitem"
              aria-describedby={quoteHintId}
              onClick={() => {
                close(true);
                quote.onShare();
              }}
              className={`${ITEM} items-start`}
            >
              <Icon name="quote" className="mt-0.5 h-4 w-4 shrink-0 text-faint" />
              <span className="min-w-0">
                <span className="block">Share a quote</span>
                {/* What will be shared, or how to choose it — never a guess. */}
                <span id={quoteHintId} className="block truncate text-xs text-muted">
                  {quote.text ? `“${quote.text}”` : 'Select a passage in the article first'}
                </span>
              </span>
            </button>
          )}

          <div className="my-1 h-px bg-line" />

          {TARGETS.map((target) => (
            <a
              key={target.label}
              role="menuitem"
              href={target.href(url, title)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                setOpen(false);
              }}
              className={`group justify-between ${ITEM}`}
            >
              {target.label}
              <Icon
                name="arrowUpRight"
                className="h-3.5 w-3.5 text-faint opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              />
            </a>
          ))}

          {canShareNatively && (
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleNativeShare()}
              className={ITEM}
            >
              More… (includes Instagram)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
