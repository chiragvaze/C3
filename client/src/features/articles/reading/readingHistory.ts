/**
 * "Continue reading" — the articles a signed-in reader has opened on this
 * device and how far they got.
 *
 * Kept in this browser only, under the reader's own account id, so two people
 * sharing a computer never see each other's list. Nothing here is sent to the
 * server: there is no reading-history endpoint, and this is not one — it is a
 * bookmark of where the reader left off, the same kind of state as their theme
 * or text size. Only public article fields are stored.
 */

export interface ReadingEntry {
  slug: string;
  title: string;
  category: string | null;
  authorName: string | null;
  /** 0–100. */
  progress: number;
  /** ISO timestamp of the last visit. */
  readAt: string;
}

const MAX_ENTRIES = 8;

function keyFor(userId: string): string {
  return `c3.reading.history.${userId}`;
}

function isEntry(value: unknown): value is ReadingEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry['slug'] === 'string' &&
    typeof entry['title'] === 'string' &&
    typeof entry['progress'] === 'number' &&
    typeof entry['readAt'] === 'string'
  );
}

export function loadReadingHistory(userId: string): ReadingEntry[] {
  try {
    const raw = window.localStorage.getItem(keyFor(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    return [];
  }
}

export function recordReading(userId: string, entry: ReadingEntry): void {
  try {
    const rest = loadReadingHistory(userId).filter((item) => item.slug !== entry.slug);
    window.localStorage.setItem(
      keyFor(userId),
      JSON.stringify([entry, ...rest].slice(0, MAX_ENTRIES)),
    );
  } catch {
    // Storage unavailable: the list simply is not kept.
  }
}
