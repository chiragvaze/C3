/**
 * A stable palette tone for something without an image of its own — an
 * article's cover, a category's tile. Hashing the id means the same thing
 * always gets the same tone, and nobody's choice is involved.
 */
const TONES = ['--c3-warm', '--c3-accent', '--c3-grove', '--c3-sun', '--c3-signal'] as const;

function hashOf(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

/** The CSS custom property name of the tone, e.g. `--c3-grove`. */
export function toneFor(seed: string): string {
  return TONES[hashOf(seed) % TONES.length] ?? '--c3-accent';
}
