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
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        {eyebrow && (
          <div className="text-xs font-medium tracking-wide text-faint uppercase">{eyebrow}</div>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[1.75rem]">
          {title}
        </h1>
        {description && <p className="max-w-2xl text-sm text-muted">{description}</p>}
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
    </header>
  );
}
