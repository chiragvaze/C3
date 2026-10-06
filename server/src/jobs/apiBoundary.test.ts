import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The API process must never start a worker (docs/SCALABILITY.md, Phase 3).
 *
 * Proven structurally: every module reachable from the API entry point
 * (`server.ts`) is collected by following its relative imports, and neither
 * the worker entry nor the worker runtime — the only code that constructs a
 * BullMQ `Worker` — may be among them.
 */

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IMPORT =
  /(?:import|export)\s[^'"]*?from\s+['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;

function reachableFrom(entry: string): Set<string> {
  const seen = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(IMPORT)) {
      const specifier = match[1] ?? match[2];
      if (!specifier) continue;
      pending.push(resolve(dirname(file), specifier.replace(/\.js$/, '.ts')));
    }
  }
  return seen;
}

describe('API / worker boundary', () => {
  it('nothing the API process loads constructs or starts a worker', () => {
    const api = reachableFrom(resolve(SRC, 'server.ts'));

    expect(api.size).toBeGreaterThan(50);
    expect(api.has(resolve(SRC, 'worker.ts'))).toBe(false);
    expect(api.has(resolve(SRC, 'jobs/workerRuntime.ts'))).toBe(false);
    for (const file of api) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/new Worker\(/);
    }
  });

  it('the worker process does load the worker runtime', () => {
    const worker = reachableFrom(resolve(SRC, 'worker.ts'));
    expect(worker.has(resolve(SRC, 'jobs/workerRuntime.ts'))).toBe(true);
  });
});
