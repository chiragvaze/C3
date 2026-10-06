import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/ui/Icon';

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
  /** `rail`: icon-only trigger, menu opens upward on phones and sideways on desktop. */
  variant?: 'pill' | 'rail';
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

export function ShareMenu({ title, url, variant = 'pill' }: ShareMenuProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close on Escape or on a click outside, like any menu.
  useEffect(() => {
    if (!open) return;

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    function handleClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClick);

    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClick);
    };
  }, [open]);

  const canShareNatively = typeof navigator !== 'undefined' && 'share' in navigator;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      // Clipboard permission can be refused; the address bar still shows the
      // URL, so this is not worth an error banner.
      setCopied(false);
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
            : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
        } ${
          variant === 'rail'
            ? 'h-10 w-10 justify-center rounded-full lg:h-11 lg:w-11 lg:rounded-xl'
            : 'h-9 gap-1.5 rounded-full px-3.5 text-sm'
        }`}
      >
        <Icon name="share" className="h-4 w-4" />
        {variant === 'pill' && <span>Share</span>}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Share this article"
          className={`glass animate-pop absolute z-50 w-56 rounded-xl border p-1.5 ${
            variant === 'rail'
              ? 'right-0 bottom-full mb-2 lg:top-0 lg:right-auto lg:bottom-auto lg:left-full lg:mb-0 lg:ml-2'
              : 'right-0 mt-1.5'
          }`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleCopy()}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-ink transition-colors hover:bg-subtle"
          >
            <Icon
              name={copied ? 'check' : 'link'}
              className={`h-4 w-4 ${copied ? 'text-positive' : 'text-faint'}`}
            />
            <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
          </button>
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
              className="group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm text-ink transition-colors hover:bg-subtle"
            >
              {target.label}
              <Icon
                name="arrowUpRight"
                className="h-3.5 w-3.5 text-faint opacity-0 transition-opacity group-hover:opacity-100"
              />
            </a>
          ))}

          {canShareNatively && (
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleNativeShare()}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-ink transition-colors hover:bg-subtle"
            >
              More… (includes Instagram)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
