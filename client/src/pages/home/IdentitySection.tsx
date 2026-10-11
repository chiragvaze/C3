import { useId } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon';
import { Reveal } from '../../components/ui/Reveal';
import { PILLARS } from './ecosystem';

/**
 * "Built by developers. For developers." — what Core Coding Club is, in one section.
 *
 * On the left, the mark explained: three segments — Core, Coding, Club —
 * around one node, the Community. On the right, six pillars, each tied to
 * something the product already does and linked to where it happens.
 */
export function IdentitySection() {
  return (
    <section
      aria-labelledby="identity-heading"
      className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14"
    >
      <Reveal variant="left" className="space-y-6 lg:sticky lg:top-28 lg:self-start">
        <p className="font-mono text-[0.6875rem] font-medium tracking-[0.14em] text-accent uppercase">
          The Core Coding Club ecosystem
        </p>
        <h2
          id="identity-heading"
          className="text-3xl leading-[1.08] font-semibold tracking-[-0.035em] text-balance text-ink sm:text-[2.5rem]"
        >
          Built by developers.
          <br />
          <span className="text-muted">For developers.</span>
        </h2>
        <p className="max-w-md text-sm leading-relaxed text-muted sm:text-base">
          Core Coding Club is the college's technical publication. Students and faculty write about
          what they build, club reviewers review it, and the college reads it — one loop, organised
          around the people in it.
        </p>
        <AnnotatedMark />
      </Reveal>

      <ul className="grid gap-3 sm:grid-cols-2">
        {PILLARS.map((pillar, index) => (
          <Reveal as="li" key={pillar.key} delay={(index % 2) * 70 + Math.floor(index / 2) * 50}>
            <Link
              to={pillar.to}
              className="group relative flex h-full flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-card transition-[transform,border-color,box-shadow] duration-300 ease-out-quint hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-raised"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-elevated text-accent transition-[transform,border-color] duration-300 ease-spring group-hover:-rotate-6 group-hover:border-accent/30">
                  <Icon name={pillar.icon} className="h-4 w-4" />
                </span>
                <span className="font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase">
                  {String(index + 1).padStart(2, '0')} / {pillar.label}
                </span>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-semibold tracking-tight text-ink">{pillar.title}</h3>
                <p className="text-sm leading-relaxed text-muted">{pillar.body}</p>
              </div>
              <span className="mt-auto flex items-center gap-1 text-xs font-medium text-accent">
                {pillar.linkLabel}
                <Icon
                  name="arrowRight"
                  className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                />
              </span>
            </Link>
          </Reveal>
        ))}
      </ul>
    </section>
  );
}

/**
 * The mark with its meaning written beside it. The geometry is the logo's own
 * (see `C3Mark`), scaled ×5 and offset, so the labels point at the real
 * segments.
 */
function AnnotatedMark() {
  const gradientId = useId();

  const label = 'fill-faint font-mono text-[8.5px] font-medium tracking-[0.18em]';
  const leader = 'stroke-line-strong';

  return (
    <svg
      viewBox="0 0 300 180"
      role="img"
      aria-labelledby={`${gradientId}-title`}
      className="w-full max-w-sm"
      fill="none"
    >
      <title id={`${gradientId}-title`}>
        The Core Coding Club mark: three segments — Core, Coding and Club — around a central node,
        the Community.
      </title>
      <defs>
        <linearGradient
          id={gradientId}
          x1="90"
          y1="40"
          x2="195"
          y2="145"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="var(--c3-accent)" />
          <stop offset="0.55" stopColor="var(--c3-brand)" />
          <stop offset="1" stopColor="var(--c3-signal)" />
        </linearGradient>
      </defs>

      <g transform="translate(60 10) scale(5)">
        <path
          d="M23.07 23.07A10 10 0 0 1 10.55 24.39"
          stroke={`url(#${gradientId})`}
          strokeWidth="4.6"
        />
        <path
          d="M8.23 22.29A10 10 0 0 1 8.23 9.71"
          stroke={`url(#${gradientId})`}
          strokeWidth="4.6"
        />
        <path
          d="M10.55 7.61A10 10 0 0 1 23.07 8.93"
          stroke={`url(#${gradientId})`}
          strokeWidth="4.6"
        />
        <circle cx="16" cy="16" r="3.1" className="fill-ink" />
      </g>

      {/* Core — the top segment. */}
      <path d="M180 46 L216 28" className={leader} strokeWidth="0.75" />
      <circle cx="216" cy="28" r="1.6" className="fill-line-strong" />
      <text x="222" y="31" className={label}>
        CORE
      </text>

      {/* Coding — the left segment. */}
      <path d="M76 90 L56 90" className={leader} strokeWidth="0.75" />
      <circle cx="56" cy="90" r="1.6" className="fill-line-strong" />
      <text x="50" y="93" textAnchor="end" className={label}>
        CODING
      </text>

      {/* Club — the bottom segment. */}
      <path d="M180 134 L216 152" className={leader} strokeWidth="0.75" />
      <circle cx="216" cy="152" r="1.6" className="fill-line-strong" />
      <text x="222" y="155" className={label}>
        CLUB
      </text>

      {/* Community — the node, reached through the opening of the C. */}
      <path
        d="M148 90 L226 90"
        className="stroke-accent"
        strokeWidth="0.75"
        strokeDasharray="2 2"
      />
      <circle cx="226" cy="90" r="1.8" className="fill-accent" />
      <text
        x="232"
        y="93"
        className="fill-accent font-mono text-[8.5px] font-semibold tracking-[0.18em]"
      >
        COMMUNITY
      </text>
    </svg>
  );
}
