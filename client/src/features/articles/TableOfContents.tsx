import { useEffect, useState, type RefObject } from 'react';
import type { OutlineHeading } from './readingMeta';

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
}

export function TableOfContents({ headings, container }: TableOfContentsProps) {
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
    element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActive(index);
  }

  const minLevel = Math.min(...headings.map((heading) => heading.level));

  return (
    <nav aria-label="On this page" className="space-y-3">
      <p className="font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase">
        On this page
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
    </nav>
  );
}
