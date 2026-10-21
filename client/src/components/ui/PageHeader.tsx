import type { ReactNode } from 'react';
import { LazyCampusScene } from '../brand/LazyCampusScene';

/**
 * The top of every page: one H1, one sentence of context, and any actions.
 *
 * Having a single component for this is what keeps heading sizes and spacing
 * identical across twenty screens (docs/UI-UX.md §1).
 *
 * Public discovery pages (Explore, Categories) pass `illustrated`: the campus
 * scene then sits behind the right half of the header, faded out towards the
 * text, the way the publication's section fronts are drawn. Decoration only,
 * and only from `md` up, where there is room beside the title.
 */
interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Small label above the title — section, breadcrumb or status. */
  eyebrow?: ReactNode;
  actions?: ReactNode;
  illustrated?: boolean;
}

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  illustrated = false,
}: PageHeaderProps) {
  return (
    <header
      className={`relative flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between ${
        illustrated ? 'md:min-h-56 md:pt-6' : ''
      }`}
    >
      {illustrated && (
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[58%] md:block">
          <LazyCampusScene variant="banner" className="h-full w-full" />
        </div>
      )}

      <div className={`relative min-w-0 space-y-2 ${illustrated ? 'md:max-w-[55%]' : ''}`}>
        {eyebrow && <div className="eyebrow flex items-center gap-2">{eyebrow}</div>}
        <h1 className="text-[2rem] leading-[1.1] font-medium text-balance text-ink sm:text-[2.625rem]">
          {title}
        </h1>
        {description && (
          <p className="max-w-2xl text-sm leading-relaxed text-muted sm:text-[0.9375rem]">
            {description}
          </p>
        )}
      </div>

      {actions && (
        <div className="relative flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>
      )}
    </header>
  );
}
