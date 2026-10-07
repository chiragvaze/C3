import { useId, type CSSProperties } from 'react';

/**
 * The C3 mark and its lockups.
 *
 * The symbol is a "C" built from three separate segments around a central
 * node: the three segments are the three C's — Core, Coding, Committee — and
 * the node is the core they are organised around. The gaps carry the idea,
 * not the colour, so the mark survives in a single ink (favicons, print,
 * monochrome contexts) as well as in the brand gradient.
 *
 * Geometry: a 32-unit square, ring radius 10 around (16, 16), the opening
 * centred on the right. Three 78° arcs separated by 18° gaps.
 */

const SEGMENTS = [
  // Bottom, left, top — drawn clockwise from the lower lip of the opening.
  'M23.07 23.07A10 10 0 0 1 10.55 24.39',
  'M8.23 22.29A10 10 0 0 1 8.23 9.71',
  'M10.55 7.61A10 10 0 0 1 23.07 8.93',
] as const;

/**
 * Where each segment starts its entrance from: a few units outward along the
 * direction of its own midpoint, so the three arrive from three sides and
 * close in on the node.
 */
const ASSEMBLE_FROM = [
  { dx: '0.5px', dy: '5px' },
  { dx: '-5px', dy: '0px' },
  { dx: '0.5px', dy: '-5px' },
] as const;

interface MarkProps {
  className?: string;
  /** `brand` uses the indigo→cyan gradient; `mono` inherits `currentColor`. */
  tone?: 'brand' | 'mono';
  /**
   * Assembles the mark once on mount: Core, Coding and Committee rotate in
   * around the centre, then the Community node lands with a single halo.
   * ~850ms in total. For brand moments only — the loading screen, the hero,
   * the auth pages and the header's first paint. Reduced motion skips straight
   * to the final frame (the global rule in index.css).
   */
  animated?: boolean;
  /** Accessible name. Omit when a visible "C3" sits beside the mark. */
  title?: string;
}

export function C3Mark({
  className = 'h-7 w-7',
  tone = 'brand',
  animated = false,
  title,
}: MarkProps) {
  const gradientId = useId();
  const stroke = tone === 'brand' ? `url(#${gradientId})` : 'currentColor';

  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      fill="none"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      overflow="visible"
    >
      {title && <title>{title}</title>}
      {tone === 'brand' && (
        <defs>
          <linearGradient
            id={gradientId}
            x1="6"
            y1="6"
            x2="27"
            y2="27"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="var(--c3-accent)" />
            <stop offset="0.55" stopColor="var(--c3-brand)" />
            <stop offset="1" stopColor="var(--c3-signal)" />
          </linearGradient>
        </defs>
      )}

      {SEGMENTS.map((d, index) => {
        const from = ASSEMBLE_FROM[index] ?? ASSEMBLE_FROM[0];
        return (
          <path
            key={d}
            d={d}
            stroke={stroke}
            strokeWidth={4.6}
            strokeLinecap="butt"
            style={
              animated
                ? ({
                    '--c3-dx': from.dx,
                    '--c3-dy': from.dy,
                    transformOrigin: '16px 16px',
                    opacity: 0,
                    animation: `c3-segment-in 560ms var(--ease-out-quint) ${String(index * 90)}ms forwards`,
                  } as CSSProperties)
                : undefined
            }
          />
        );
      })}

      {animated && (
        <circle
          cx="16"
          cy="16"
          r="3.1"
          fill="none"
          stroke="var(--c3-accent)"
          strokeWidth={0.8}
          style={{
            transformOrigin: '16px 16px',
            opacity: 0,
            animation: 'c3-halo 700ms var(--ease-out-quint) 600ms forwards',
          }}
        />
      )}

      <circle
        cx="16"
        cy="16"
        r="3.1"
        fill="currentColor"
        style={
          animated
            ? {
                transformOrigin: '16px 16px',
                opacity: 0,
                animation: 'c3-node-in 380ms var(--ease-out-quint) 470ms forwards',
              }
            : undefined
        }
      />
    </svg>
  );
}

interface LogoProps {
  /**
   * - `mark`: the symbol alone (compact navbar, favicon-sized slots).
   * - `wordmark`: symbol + "C3" (default navbar, footer).
   * - `lockup`: symbol + "C3" + "Core Coding Committee" (auth, landing, footer).
   */
  variant?: 'mark' | 'wordmark' | 'lockup';
  size?: 'sm' | 'md' | 'lg';
  tone?: 'brand' | 'mono';
  animated?: boolean;
  className?: string;
}

const MARK_SIZES = { sm: 'h-6 w-6', md: 'h-7 w-7', lg: 'h-10 w-10' } as const;
const WORD_SIZES = { sm: 'text-base', md: 'text-lg', lg: 'text-2xl' } as const;

export function Logo({
  variant = 'wordmark',
  size = 'md',
  tone = 'brand',
  animated = false,
  className = '',
}: LogoProps) {
  if (variant === 'mark') {
    return (
      <C3Mark
        className={`${MARK_SIZES[size]} text-ink ${className}`}
        tone={tone}
        animated={animated}
        title="C3"
      />
    );
  }

  return (
    <span className={`inline-flex items-center gap-2 text-ink ${className}`}>
      <C3Mark className={MARK_SIZES[size]} tone={tone} animated={animated} />
      <span
        className={`font-display leading-none font-bold tracking-[-0.04em] ${WORD_SIZES[size]}`}
      >
        C3
      </span>
      {variant === 'lockup' && (
        <>
          <span aria-hidden="true" className="h-4 w-px bg-line-strong" />
          <span className="text-[0.8125rem] leading-tight font-medium tracking-tight text-muted">
            Core Coding Committee
          </span>
        </>
      )}
    </span>
  );
}
