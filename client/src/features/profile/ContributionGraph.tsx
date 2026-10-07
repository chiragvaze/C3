import { useEffect, useMemo, useRef, useState } from 'react';
import { contributionWeeks } from './contributions';

/**
 * Publishing activity: one square per day for the last year, filled by the
 * number of articles this author published that day.
 *
 * The data is exactly the publication dates the profile already lists. When
 * the profile carries only the most recent articles (the endpoint returns a
 * page, not the full archive), the caption says so instead of pretending the
 * grid is complete.
 *
 * Each day is announced by its tooltip; for assistive technology the grid is
 * one image with a plain-language summary, since 371 squares read aloud help
 * nobody.
 */
interface ContributionGraphProps {
  publishedAt: ReadonlyArray<string | null>;
  /** How many published articles the author has in total. */
  total: number;
}

const WEEKS = 53;
const LEVELS = ['bg-subtle', 'bg-accent/35', 'bg-accent/65', 'bg-accent'] as const;

function levelOf(count: number): string {
  return LEVELS[Math.min(count, LEVELS.length - 1)] ?? LEVELS[0];
}

export function ContributionGraph({ publishedAt, total }: ContributionGraphProps) {
  const [today] = useState(() => new Date());
  const scrollerRef = useRef<HTMLDivElement>(null);
  const weeks = useMemo(() => contributionWeeks(publishedAt, today, WEEKS), [publishedAt, today]);

  const days = weeks.flat();
  const inWindow = days.reduce((sum, day) => sum + day.count, 0);
  const activeDays = days.filter((day) => day.count > 0).length;
  const partial = publishedAt.length < total;

  // On a narrow screen the grid scrolls; start at the most recent weeks.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollLeft = scroller.scrollWidth;
  }, []);

  // Month labels sit above the first week that starts in that month.
  const months = weeks.map((week, index) => {
    const first = week[0];
    if (!first) return null;
    const date = new Date(`${first.date}T00:00:00`);
    const previous = weeks[index - 1]?.[0];
    const previousMonth = previous ? new Date(`${previous.date}T00:00:00`).getMonth() : -1;
    return date.getMonth() !== previousMonth && index > 0
      ? date.toLocaleDateString(undefined, { month: 'short' })
      : null;
  });

  const columns = { gridTemplateColumns: `repeat(${String(WEEKS)}, minmax(0, 1fr))` };

  const summary = `${String(inWindow)} ${inWindow === 1 ? 'article' : 'articles'} published in the last year, on ${String(activeDays)} ${activeDays === 1 ? 'day' : 'days'}.`;

  return (
    <div className="space-y-3">
      <div ref={scrollerRef} className="no-scrollbar -mx-1 overflow-x-auto px-1 pb-1">
        <div role="img" aria-label={summary} className="flex min-w-[40rem] flex-col gap-1.5">
          <div aria-hidden="true" className="grid gap-[3px]" style={columns}>
            {months.map((month, index) => (
              <span
                key={`m-${String(index)}`}
                className="font-mono text-[0.5625rem] whitespace-nowrap text-faint"
              >
                {month ?? ''}
              </span>
            ))}
          </div>
          <div aria-hidden="true" className="grid gap-[3px]" style={columns}>
            {weeks.map((week, index) => (
              <div key={`w-${String(index)}`} className="grid gap-[3px]">
                {week.map((day) => (
                  <span
                    key={day.date}
                    title={
                      day.inRange
                        ? `${day.count === 0 ? 'No articles' : `${String(day.count)} ${day.count === 1 ? 'article' : 'articles'}`} on ${new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
                        : undefined
                    }
                    className={`aspect-square w-full rounded-[3px] ${
                      day.inRange ? levelOf(day.count) : 'bg-transparent'
                    } ${day.count > 0 ? 'ring-1 ring-accent/20 ring-inset' : ''}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted">
        <p>
          {summary}
          {partial && (
            <span className="text-faint">
              {' '}
              Based on the {publishedAt.length} most recent of {total}.
            </span>
          )}
        </p>
        <span
          aria-hidden="true"
          className="flex items-center gap-1 font-mono text-[0.625rem] text-faint"
        >
          Less
          {LEVELS.map((level) => (
            <span key={level} className={`h-[11px] w-[11px] rounded-[3px] ${level}`} />
          ))}
          More
        </span>
      </div>
    </div>
  );
}
