import { useRef, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { C3Mark } from '../../components/brand/Logo';
import { Avatar } from '../../components/ui/Avatar';
import { Icon } from '../../components/ui/Icon';
import { usePointerGlow } from '../../hooks/usePointerGlow';
import type { PublicArticleSummary } from '../../features/articles/article.types';
import { ECOSYSTEM } from './ecosystem';

/**
 * The hero illustration: the Core Coding Club ecosystem as an orbit.
 *
 * The mark sits at the centre — the Community node the whole product is
 * organised around — and the five stages a piece of writing moves through
 * sit on one ring around it: Write → Review → Collaborate → Publish → Grow.
 * Faint spokes tie every stage back to the centre. On load the ring traces
 * itself in once and the stages arrive in order; after that nothing moves
 * unless the pointer does (a soft highlight and a couple of pixels of
 * parallax, desktop only). Reduced motion gets the finished picture.
 *
 * Beneath it, one real fact: the most recently published article.
 */

interface HeroVisualProps {
  latest: PublicArticleSummary | null;
}

/** Ring radius in the 0–100 viewBox, and the angle of the first stage. */
const RADIUS = 38;
const START_DEG = -90;

function positionOf(index: number, total: number) {
  const angle = ((START_DEG + (360 / total) * index) * Math.PI) / 180;
  return { x: 50 + RADIUS * Math.cos(angle), y: 50 + RADIUS * Math.sin(angle) };
}

export function HeroVisual({ latest }: HeroVisualProps) {
  const sceneRef = useRef<HTMLDivElement>(null);
  usePointerGlow(sceneRef);

  const total = ECOSYSTEM.length;
  const drift = (depth: number): CSSProperties => ({
    transform: `translate3d(calc(var(--px, 0) * ${String(depth)}px), calc(var(--py, 0) * ${String(depth)}px), 0)`,
  });

  return (
    <div className="space-y-5">
      <div
        ref={sceneRef}
        aria-hidden="true"
        className="pointer-glow relative mx-auto aspect-square w-full max-w-[29rem] rounded-full select-none"
      >
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" fill="none">
          <defs>
            <linearGradient
              id="c3-ring"
              x1="0"
              y1="0"
              x2="100"
              y2="100"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0" stopColor="var(--c3-accent)" />
              <stop offset="0.6" stopColor="var(--c3-brand)" />
              <stop offset="1" stopColor="var(--c3-signal)" />
            </linearGradient>
          </defs>

          {/* Outer hairline and the faint inner orbit. */}
          <circle cx="50" cy="50" r="48" stroke="var(--c3-line)" strokeWidth="0.25" />
          <circle
            cx="50"
            cy="50"
            r="24"
            stroke="var(--c3-line-strong)"
            strokeWidth="0.25"
            strokeDasharray="0.6 1.4"
          />

          {/* Spokes: every stage leads back to the community at the centre. */}
          {ECOSYSTEM.map((stage, index) => {
            const { x, y } = positionOf(index, total);
            return (
              <line
                key={stage.key}
                x1="50"
                y1="50"
                x2={x}
                y2={y}
                stroke="var(--c3-line-strong)"
                strokeWidth="0.25"
                strokeDasharray="0.8 1.2"
                className="animate-fade-in [animation-fill-mode:both]"
                style={{ animationDelay: `${String(700 + index * 80)}ms` }}
              />
            );
          })}

          {/* The ring itself, traced in once, clockwise from Write. */}
          <circle cx="50" cy="50" r={RADIUS} stroke="var(--c3-line)" strokeWidth="0.35" />
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            stroke="url(#c3-ring)"
            strokeWidth="0.55"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            transform="rotate(-90 50 50)"
            style={{
              strokeDashoffset: 1,
              animation: 'trace 1400ms var(--ease-out-quint) 250ms forwards',
            }}
          />
        </svg>

        {/* The core. */}
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="absolute h-40 w-40 rounded-full bg-accent/20 blur-3xl" />
          <span className="absolute h-20 w-20 translate-x-8 translate-y-5 rounded-full bg-signal/15 blur-2xl" />
          <div
            className="glass relative flex h-[5.5rem] w-[5.5rem] items-center justify-center rounded-[1.6rem] border transition-transform duration-700 ease-out-quint"
            style={drift(-6)}
          >
            <C3Mark animated className="h-12 w-12 text-ink" />
          </div>
          <span className="absolute translate-y-[3.9rem] font-mono text-[0.5625rem] font-medium tracking-[0.2em] text-faint uppercase">
            Community
          </span>
        </div>

        {/* The five stages on the ring. */}
        {ECOSYSTEM.map((stage, index) => {
          const { x, y } = positionOf(index, total);
          return (
            <div
              key={stage.key}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${x.toFixed(2)}%`, top: `${y.toFixed(2)}%` }}
            >
              <div
                className="transition-transform duration-700 ease-out-quint"
                style={drift(10 + index * 3)}
              >
                <div
                  className="glass animate-rise flex items-center gap-2 rounded-xl border py-1.5 pr-3 pl-1.5 [animation-fill-mode:both]"
                  style={{ animationDelay: `${String(350 + index * 120)}ms` }}
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-surface text-accent">
                    <Icon name={stage.icon} className="h-3.5 w-3.5" />
                  </span>
                  <span className="leading-none">
                    <span className="block font-mono text-[0.5625rem] tracking-[0.14em] text-faint">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="mt-0.5 block text-xs font-semibold text-ink">
                      {stage.label}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {latest && (
        <Link
          to={`/articles/${encodeURIComponent(latest.slug)}`}
          className="glass animate-rise group mx-auto flex max-w-sm items-center gap-3 rounded-xl border p-2.5 pr-3.5 transition-[border-color] duration-200 [animation-delay:1100ms] [animation-fill-mode:both] hover:border-line-strong"
        >
          {latest.author && (
            <Avatar name={latest.author.fullName} src={latest.author.profilePhoto} size="sm" />
          )}
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-mono text-[0.5625rem] font-medium tracking-[0.14em] text-accent uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-positive" aria-hidden="true" />
              Just published
            </span>
            <span className="mt-0.5 block truncate text-[0.8125rem] font-semibold text-ink transition-colors group-hover:text-accent">
              {latest.title}
            </span>
          </span>
          <Icon
            name="arrowUpRight"
            className="h-4 w-4 shrink-0 text-faint transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          />
        </Link>
      )}
    </div>
  );
}
