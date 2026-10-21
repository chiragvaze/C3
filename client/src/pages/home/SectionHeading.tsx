import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon';

/** A home-page section title with an optional "see all" link. */
interface SectionHeadingProps {
  id: string;
  title: string;
  eyebrow?: string;
  description?: string;
  to?: string;
  linkLabel?: string;
  compact?: boolean;
}

export function SectionHeading({
  id,
  title,
  eyebrow,
  description,
  to,
  linkLabel,
  compact = false,
}: SectionHeadingProps) {
  return (
    <div
      className={`flex items-end justify-between gap-4 border-b border-line ${
        compact ? 'pb-3' : 'mb-2 pb-4'
      }`}
    >
      <div className="min-w-0 space-y-1.5">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2
          id={id}
          className={`leading-tight font-medium text-ink ${
            compact ? 'text-xl' : 'text-[1.75rem] sm:text-[2rem]'
          }`}
        >
          {title}
        </h2>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>

      {to && linkLabel && (
        <Link
          to={to}
          className="group hit-area flex shrink-0 items-center gap-1 rounded-md pb-1 text-sm font-medium text-muted transition-colors hover:text-accent"
        >
          {linkLabel}
          <Icon
            name="arrowRight"
            className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
          />
        </Link>
      )}
    </div>
  );
}
