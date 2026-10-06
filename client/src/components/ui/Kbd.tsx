import type { ReactNode } from 'react';

/** A keyboard key, for shortcut hints ("⌘ K", "Esc", "↵"). */
export function Kbd({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line bg-subtle px-1.5 font-mono text-[0.6875rem] leading-none font-medium text-muted shadow-[inset_0_-1px_0_0_var(--c3-line)] ${className}`}
    >
      {children}
    </kbd>
  );
}
