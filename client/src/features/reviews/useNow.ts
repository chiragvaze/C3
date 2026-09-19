import { useEffect, useState } from 'react';

/**
 * A clock that ticks, for countdowns against a review lock deadline.
 *
 * Reading `Date.now()` during render would be impure and could produce a
 * value that never updates; this keeps the current time in state and refreshes
 * it on an interval instead.
 */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, intervalMs);

    return () => {
      clearInterval(timer);
    };
  }, [intervalMs]);

  return now;
}

/** Minutes remaining until `isoDeadline`, relative to `now`. */
export function minutesRemaining(isoDeadline: string, now: number): number {
  return Math.round((new Date(isoDeadline).getTime() - now) / 60_000);
}
