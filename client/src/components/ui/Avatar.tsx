/**
 * A reader's face in a list.
 *
 * Profile photos are optional (docs/PRD.md §7.2), so the fallback is initials
 * on a tinted surface rather than a generic silhouette — it keeps author
 * attribution legible everywhere a photo is missing.
 */

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZES: Record<AvatarSize, string> = {
  xs: 'h-6 w-6 text-[0.625rem]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-24 w-24 text-2xl sm:h-28 sm:w-28 sm:text-3xl',
};

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: AvatarSize;
  className?: string;
}

export function Avatar({ name, src, size = 'sm', className = '' }: AvatarProps) {
  const shared = `${SIZES[size]} shrink-0 rounded-full object-cover ${className}`;

  if (src) {
    // Decorative: the author's name is always rendered next to the avatar.
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className={`${shared} bg-subtle ring-1 ring-line`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${shared} inline-flex items-center justify-center bg-linear-to-br from-accent-soft to-subtle font-semibold tracking-tight text-accent ring-1 ring-accent/20 ring-inset`}
    >
      {initialsOf(name)}
    </span>
  );
}
