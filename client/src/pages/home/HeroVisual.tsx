import { useEffect, useRef } from 'react';
import { C3Mark } from '../../components/brand/Logo';
import { Avatar } from '../../components/ui/Avatar';
import { Icon } from '../../components/ui/Icon';
import { hasFinePointer, prefersReducedMotion } from '../../hooks/motion';
import type { Category, PublicArticleSummary } from '../../features/articles/article.types';

/**
 * The hero illustration: the C3 mark drawing itself in at the centre of a few
 * orbit rings, with three floating cards that show what the platform is made
 * of — a real recent article, the review pipeline, and real topics.
 *
 * The cards drift a few pixels with the pointer on desktop (transform only,
 * one rAF per frame at most). No continuous animation runs; with reduced
 * motion or a touch screen the scene is simply static.
 */
interface HeroVisualProps {
  latest: PublicArticleSummary | null;
  categories: Category[];
}

export function HeroVisual({ latest, categories }: HeroVisualProps) {
  const sceneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || prefersReducedMotion() || !hasFinePointer()) return;

    let frame = 0;
    function handleMove(event: PointerEvent) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!scene) return;
        const rect = scene.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        scene.style.setProperty('--px', x.toFixed(3));
        scene.style.setProperty('--py', y.toFixed(3));
      });
    }

    window.addEventListener('pointermove', handleMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handleMove);
      cancelAnimationFrame(frame);
    };
  }, []);

  const parallax = (depth: number) => ({
    transform: `translate3d(calc(var(--px, 0) * ${String(depth)}px), calc(var(--py, 0) * ${String(depth)}px), 0)`,
  });

  return (
    <div
      ref={sceneRef}
      aria-hidden="true"
      className="relative mx-auto aspect-square w-full max-w-[30rem] select-none"
    >
      {/* Orbit rings and core glow. */}
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="absolute h-[92%] w-[92%] rounded-full border border-line opacity-50" />
        <span className="absolute h-[68%] w-[68%] rounded-full border border-dashed border-line-strong opacity-50" />
        <span className="absolute h-[44%] w-[44%] rounded-full border border-line" />
        <span className="absolute h-40 w-40 rounded-full bg-accent/25 blur-3xl" />
        <span className="absolute h-24 w-24 translate-x-10 translate-y-6 rounded-full bg-signal/20 blur-2xl" />
        <div
          className="glass relative flex h-28 w-28 items-center justify-center rounded-[1.75rem] border transition-transform duration-700 ease-out-quint"
          style={parallax(-10)}
        >
          <C3Mark animated className="h-16 w-16 text-ink" />
        </div>
      </div>

      {/* Card: a real recent article. */}
      {latest && (
        <div
          className="absolute top-[4%] left-0 w-60 transition-transform duration-700 ease-out-quint"
          style={parallax(22)}
        >
          <div className="glass animate-rise rounded-xl border p-3.5 [animation-delay:300ms] [animation-fill-mode:both]">
            <p className="flex items-center gap-1.5 font-mono text-[0.625rem] font-medium tracking-[0.14em] text-accent uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-positive" />
              Just published
            </p>
            <p className="mt-2 line-clamp-2 text-[0.8125rem] leading-snug font-semibold text-ink">
              {latest.title}
            </p>
            {latest.author && (
              <p className="mt-2.5 flex items-center gap-2 text-xs text-muted">
                <Avatar name={latest.author.fullName} src={latest.author.profilePhoto} size="xs" />
                <span className="truncate">{latest.author.fullName}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Card: the editorial pipeline every article goes through. */}
      <div
        className="absolute bottom-[3%] left-[8%] w-56 transition-transform duration-700 ease-out-quint"
        style={parallax(30)}
      >
        <div className="glass animate-rise rounded-xl border p-3.5 [animation-delay:450ms] [animation-fill-mode:both]">
          <p className="font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase">
            Review pipeline
          </p>
          <ol className="mt-3 space-y-2.5">
            {[
              { label: 'Draft', icon: 'pen' as const, tone: 'text-muted', done: true },
              {
                label: 'Committee review',
                icon: 'check' as const,
                tone: 'text-accent',
                done: true,
              },
              { label: 'Published', icon: 'send' as const, tone: 'text-positive', done: true },
            ].map((step, index) => (
              <li key={step.label} className="flex items-center gap-2.5 text-xs">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-md border border-line bg-surface ${step.tone}`}
                >
                  <Icon name={step.icon} className="h-3.5 w-3.5" />
                </span>
                <span className="flex-1 font-medium text-ink">{step.label}</span>
                <span className="font-mono text-[0.625rem] text-faint">0{index + 1}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {/* Card: real topics. */}
      {categories.length > 0 && (
        <div
          className="absolute top-[20%] -right-2 w-48 transition-transform duration-700 ease-out-quint xl:-right-6"
          style={parallax(14)}
        >
          <div className="glass animate-rise rounded-xl border p-3 [animation-delay:600ms] [animation-fill-mode:both]">
            <p className="font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase">
              Topics
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {categories.slice(0, 4).map((category) => (
                <span
                  key={category.id}
                  className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-[0.6875rem] text-muted"
                >
                  {category.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
