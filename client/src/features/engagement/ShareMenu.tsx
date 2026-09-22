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

export function ShareMenu({ title, url }: ShareMenuProps) {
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
        onClick={() => {
          setOpen((current) => !current);
        }}
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-muted transition-colors hover:border-line-strong hover:text-ink"
      >
        <Icon name="share" className="h-4 w-4" />
        <span>Share</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Share this article"
          className="animate-rise absolute right-0 z-30 mt-1.5 w-56 rounded-xl border border-line bg-elevated p-1.5 shadow-pop"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleCopy()}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-ink transition-colors hover:bg-subtle"
          >
            <Icon
              name={copied ? 'check' : 'externalLink'}
              className={`h-4 w-4 ${copied ? 'text-positive' : 'text-faint'}`}
            />
            {copied ? 'Link copied' : 'Copy link'}
          </button>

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
              className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink transition-colors hover:bg-subtle"
            >
              {target.label}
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
