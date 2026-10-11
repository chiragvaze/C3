import type { ReactNode } from 'react';

/** Renders an unconfirmed fact as a visible, highlighted placeholder. */
export function Placeholder({ children }: { children: ReactNode }) {
  return (
    <mark className="policy-placeholder" title="To be confirmed before this policy is adopted">
      [{children}]
    </mark>
  );
}
