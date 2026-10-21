import { toneFor } from './tone';

/**
 * The cover shown for an article that has no image of its own.
 *
 * Deterministic: the same article always gets the same treatment, picked from
 * the palette's quiet tones by hashing its id — a flat tinted paper with the
 * category set in the title serif above a short rule, like the plain cover
 * of a journal issue. Without a label (a profile's cover band) it is just the
 * tint. Enough to give a grid of cards rhythm without
 * pretending to be a photograph. Purely decorative.
 */

interface ArticleCoverProps {
  seed: string;
  label?: string | null;
  className?: string;
  /** `sm` for a list thumbnail: a tighter frame and a smaller label. */
  size?: 'sm' | 'md';
}

export function ArticleCover({ seed, label, className = '', size = 'md' }: ArticleCoverProps) {
  const small = size === 'sm';
  const tone = toneFor(seed);

  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden ${className}`}
      style={{
        backgroundColor: `color-mix(in srgb, var(${tone}) 16%, var(--c3-surface))`,
      }}
    >
      {label && (
        <>
          <span
            className={`absolute rounded-sm border ${small ? 'inset-1.5 sm:inset-2' : 'inset-3'}`}
            style={{ borderColor: `color-mix(in srgb, var(${tone}) 35%, transparent)` }}
          />
          <span
            className={`absolute space-y-1.5 ${
              small ? 'right-3 bottom-3 left-3 sm:right-4 sm:left-4' : 'right-6 bottom-5 left-6'
            }`}
          >
            <span
              className={`block h-0.5 ${small ? 'w-5' : 'w-8'}`}
              style={{ backgroundColor: `color-mix(in srgb, var(${tone}) 70%, var(--c3-ink))` }}
            />
            <span
              className={`block truncate font-display leading-tight font-medium text-ink/80 ${
                small ? 'text-xs sm:text-sm' : 'text-lg'
              }`}
            >
              {label}
            </span>
          </span>
        </>
      )}
    </div>
  );
}
