import { useEffect, useState, type RefObject } from 'react';
import type { OutlineHeading } from './readingMeta';
import { Icon } from '../../components/ui/Icon';
import { prefersReducedMotion } from '../../hooks/motion';

/** Script-driven scrolls ignore the stylesheet, so honour reduced motion here. */
function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}

/**
 * "On this page" for a long article.
 *
 * Headings come from the stored JSON (`outlineOf`); the matching elements are
 * found by position inside the rendered body, so nothing is written into the
 * ProseMirror DOM. The current section is tracked with an
 * IntersectionObserver rather than a scroll handler.
 */
interface TableOfContentsProps {
  headings: OutlineHeading[];
  /** The element that contains the rendered article body. */
  container: RefObject<HTMLElement | null>;
  /** How far through the article the reader is, 0–100. */
  percent?: number;
}

export function TableOfContents({ headings, container, percent }: TableOfContentsProps) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const root = container.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;

    // The body renders after its editor instance initialises; wait a frame.
    let observer: IntersectionObserver | null = null;
    const frame = requestAnimationFrame(() => {
      const elements = [...root.querySelectorAll<HTMLElement>('h1, h2, h3')];
      if (elements.length === 0) return;

      observer = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((entry) => entry.isIntersecting)
            .map((entry) => elements.indexOf(entry.target as HTMLElement))
            .filter((index) => index >= 0);
          if (visible.length > 0) setActive(Math.min(...visible));
        },
        { rootMargin: '-15% 0px -70% 0px' },
      );
      elements.forEach((element) => observer?.observe(element));
    });

    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [container, headings]);

  function jumpTo(index: number) {
    const element = container.current?.querySelectorAll<HTMLElement>('h1, h2, h3')[index];
    if (!element) return;
    element.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    setActive(index);
  }

  const minLevel = Math.min(...headings.map((heading) => heading.level));

  return (
    <nav aria-label="On this page" className="space-y-3">
      <p className="flex items-center justify-between font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase">
        On this page
        {percent !== undefined && (
          <span className="tracking-normal text-muted tabular-nums">{percent}%</span>
        )}
      </p>
      <ol className="relative space-y-0.5 border-l border-line">
        {headings.map((heading, index) => {
          const current = index === active;
          return (
            <li key={`${String(index)}-${heading.text}`}>
              <button
                type="button"
                onClick={() => {
                  jumpTo(index);
                }}
                aria-current={current ? 'location' : undefined}
                className={`-ml-px block w-full cursor-pointer border-l py-1 text-left text-[0.8125rem] leading-snug transition-colors duration-150 ${
                  heading.level > minLevel ? 'pl-6' : 'pl-3'
                } ${
                  current
                    ? 'border-accent font-medium text-ink'
                    : 'border-transparent text-muted hover:border-line-strong hover:text-ink'
                }`}
              >
                {heading.text}
              </button>
            </li>
          );
        })}
      </ol>
      {percent !== undefined && percent > 15 && (
        <button
          type="button"
          onClick={() => {
            window.scrollTo({ top: 0, behavior: scrollBehavior() });
          }}
          className="animate-fade-in flex cursor-pointer items-center gap-1.5 pt-1 text-xs text-faint transition-colors hover:text-ink"
        >
          <Icon name="arrowUp" className="h-3.5 w-3.5" />
          Back to top
        </button>
      )}
    </nav>
  );
}
