import type { ReactNode } from 'react';

/**
 * A full-page status screen (404, 403): the code set large in the title
 * serif, a plain-language explanation and a way forward.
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
      <p
        aria-hidden="true"
        className="font-display text-8xl leading-none font-medium tracking-tight text-warm sm:text-9xl"
      >
        {code}
      </p>

      <div className="space-y-2">
        <h1 className="text-[1.75rem] leading-tight font-medium text-ink sm:text-[2.25rem]">
          {title}
        </h1>
        <p className="mx-auto max-w-md text-sm leading-relaxed text-muted sm:text-base">
          {children}
        </p>
      </div>

      <div className="flex flex-wrap justify-center gap-2.5">{actions}</div>
    </div>
  );
}
