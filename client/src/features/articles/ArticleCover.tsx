import { C3Mark } from '../../components/brand/Logo';

/**
 * The cover shown for an article that has no image of its own.
 *
 * Deterministic: the same article always gets the same treatment, picked from
 * a small set of brand-adjacent hues by hashing its id. A quiet grid, one
 * glow and the category name in mono — enough to give a grid of cards rhythm
 * without pretending to be a photograph. Purely decorative.
 */

const HUES = [274, 255, 205, 290, 185, 240] as const;

function hashOf(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

interface ArticleCoverProps {
  seed: string;
  label?: string | null;
  className?: string;
}

export function ArticleCover({ seed, label, className = '' }: ArticleCoverProps) {
  const hash = hashOf(seed);
  const hue = HUES[hash % HUES.length] ?? 274;
  const x = 20 + (hash % 60);

  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden bg-elevated ${className}`}
      style={{
        backgroundImage: [
          `radial-gradient(120% 90% at ${String(x)}% 0%, oklch(0.62 0.17 ${String(hue)} / 0.38), transparent 60%)`,
          `radial-gradient(80% 70% at ${String(100 - x)}% 110%, oklch(0.72 0.12 ${String((hue + 60) % 360)} / 0.22), transparent 60%)`,
          'linear-gradient(var(--c3-line) 1px, transparent 1px)',
          'linear-gradient(90deg, var(--c3-line) 1px, transparent 1px)',
        ].join(', '),
        backgroundSize: '100% 100%, 100% 100%, 28px 28px, 28px 28px',
      }}
    >
      <C3Mark
        tone="mono"
        className="absolute -right-6 -bottom-8 h-36 w-36 text-ink opacity-[0.07] transition-transform duration-500 ease-out-quint group-hover:scale-105 group-hover:-rotate-6"
      />
      {label && (
        <span className="absolute bottom-3 left-3.5 font-mono text-[0.625rem] font-medium tracking-[0.16em] text-ink/70 uppercase">
          {label}
        </span>
      )}
    </div>
  );
}
