import type { ReactNode } from 'react';
import { C3Mark } from '../brand/Logo';

/**
 * A full-page status screen (404, 403): a large monospaced code over the
 * brand mark, a plain-language explanation and a way forward.
 */
interface StatusPageProps {
  code: string;
  title: string;
  children: ReactNode;
  actions: ReactNode;
}

export function StatusPage({ code, title, children, actions }: StatusPageProps) {
  return (
    <div className="relative mx-auto flex max-w-xl flex-col items-center gap-6 py-16 text-center sm:py-24">
      <div aria-hidden="true" className="relative flex items-center justify-center">
        <span className="absolute h-56 w-56 rounded-full bg-accent/15 blur-3xl" />
        <C3Mark tone="mono" className="absolute h-48 w-48 text-ink opacity-[0.05]" />
        <p className="text-gradient relative font-mono text-7xl font-bold tracking-tight sm:text-8xl">
          {code}
        </p>
      </div>

      <div className="animate-rise space-y-2">
        <h1 className="text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">{title}</h1>
        <p className="mx-auto max-w-md text-sm leading-relaxed text-muted sm:text-base">
          {children}
        </p>
      </div>

      <div className="flex flex-wrap justify-center gap-2.5">{actions}</div>
    </div>
  );
}
