import type { ReactNode } from 'react';

/**
 * The top of every page: one H1, one sentence of context, and any actions.
 *
 * Having a single component for this is what keeps heading sizes and spacing
 * identical across twenty screens (docs/UI-UX.md §1).
 */
interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Small label above the title — section, breadcrumb or status. */
  eyebrow?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, description, eyebrow, actions }: PageHeaderProps) {
  return (
    <header className="animate-rise flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-2">
        {eyebrow && (
          <div className="flex items-center gap-2 font-mono text-[0.6875rem] font-medium tracking-[0.14em] text-accent uppercase">
            <span aria-hidden="true" className="h-px w-4 bg-accent/60" />
            {eyebrow}
          </div>
        )}
        <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] text-balance text-ink sm:text-[2.125rem]">
          {title}
        </h1>
        {description && (
          <p className="max-w-2xl text-sm leading-relaxed text-muted sm:text-[0.9375rem]">
            {description}
          </p>
        )}
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
    </header>
  );
}
