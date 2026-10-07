import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Reveal } from '../../components/ui/Reveal';
import { Icon } from '../../components/ui/Icon';
import { loadReadingHistory } from '../../features/articles/reading/readingHistory';
import { SectionHeading } from './SectionHeading';

/**
 * "Continue reading": articles this reader opened on this device and left
 * part-way through, with how far they got. Read from `readingHistory`
 * (browser-local, per account); renders nothing until there is something to
 * continue.
 */
const UNFINISHED_BELOW = 90;

export function ContinueReading({ userId }: { userId: string }) {
  const [entries] = useState(() =>
    loadReadingHistory(userId)
      .filter((entry) => entry.progress < UNFINISHED_BELOW)
      .slice(0, 3),
  );

  if (entries.length === 0) return null;

  return (
    <section aria-labelledby="continue-reading-heading">
      <SectionHeading
        id="continue-reading-heading"
        eyebrow="On this device"
        title="Continue reading"
      />
      <ul className="grid gap-3 md:grid-cols-3">
        {entries.map((entry, index) => (
          <Reveal as="li" key={entry.slug} delay={index * 60} variant="left">
            <Link
              to={`/articles/${encodeURIComponent(entry.slug)}`}
              className="group flex h-full flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-card transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-raised"
            >
              <p className="flex items-center justify-between gap-2 font-mono text-[0.625rem] font-medium tracking-[0.12em] text-faint uppercase">
                <span className="truncate">{entry.category ?? 'Article'}</span>
                <span className="text-accent tabular-nums">{entry.progress}%</span>
              </p>
              <p className="line-clamp-2 font-semibold tracking-tight text-ink transition-colors group-hover:text-accent">
                {entry.title}
              </p>
              {entry.authorName && <p className="text-xs text-muted">{entry.authorName}</p>}
              <div className="mt-auto space-y-2">
                <span
                  aria-hidden="true"
                  className="block h-1 overflow-hidden rounded-full bg-subtle"
                >
                  <span
                    className="block h-full origin-left rounded-full bg-linear-to-r from-accent to-signal"
                    style={{ transform: `scaleX(${String(Math.max(0.04, entry.progress / 100))})` }}
                  />
                </span>
                <span className="flex items-center gap-1 text-xs font-medium text-muted">
                  <span className="sr-only">{entry.progress}% read. </span>
                  Resume
                  <Icon
                    name="arrowRight"
                    className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  />
                </span>
              </div>
            </Link>
          </Reveal>
        ))}
      </ul>
    </section>
  );
}
