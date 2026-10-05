import { Agent, createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createShutdown, type ShutdownDependencies } from './gracefulShutdown.js';
import { isShuttingDown, resetReadinessState } from '../modules/health/health.service.js';

/**
 * Graceful shutdown sequence (docs/SCALABILITY.md).
 *
 * Exercised against a real HTTP server with a request held open, because
 * "lets in-flight requests finish" is a claim about sockets, not about which
 * functions get called.
 */

interface Harness {
  server: Server;
  port: number;
  /** Lets the held `/slow` request respond. */
  release: () => void;
  /** Resolves once `/slow` has been received by the server. */
  slowReceived: Promise<void>;
  events: string[];
  exitCodes: number[];
}

async function startHarness(): Promise<Harness> {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markReceived: () => void = () => undefined;
  const slowReceived = new Promise<void>((resolve) => {
    markReceived = resolve;
  });

  const server = createServer((req, res) => {
    if (req.url === '/slow') {
      markReceived();
      void released.then(() => {
        res.end('finished');
      });
      return;
    }
    res.end('fast');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return { server, port, release, slowReceived, events: [], exitCodes: [] };
}

function get(
  port: number,
  path: string,
  agent: Agent | false = false,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, agent }, (res) => {
      let body = '';
      res.on('data', (chunk: Buffer) => (body += chunk.toString()));
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, body });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function deps(
  harness: Harness,
  overrides: Partial<ShutdownDependencies> = {},
): ShutdownDependencies {
  return {
    getServer: () => harness.server,
    stopBackgroundWork: () => {
      harness.events.push('background stopped');
      return Promise.resolve();
    },
    closeDatabase: () => {
      harness.events.push(
        `database closed (server listening: ${String(harness.server.listening)})`,
      );
      return Promise.resolve();
    },
    exit: (code) => {
      harness.events.push('exit');
      harness.exitCodes.push(code);
    },
    drainTimeoutMs: 5_000,
    ...overrides,
  };
}

let harness: Harness | undefined;

afterEach(() => {
  resetReadinessState();
  harness?.server.closeAllConnections();
  harness?.server.close();
  harness = undefined;
});

describe('graceful shutdown', () => {
  it('fails readiness, refuses new connections, finishes the in-flight request, then closes the database and exits', async () => {
    harness = await startHarness();
    const h = harness;

    const inFlight = get(h.port, '/slow');
    await h.slowReceived;

    const done = createShutdown(deps(h))('SIGTERM', 0);

    // Readiness flips immediately, before anything has drained.
    expect(isShuttingDown()).toBe(true);

    // No new connections are accepted.
    await expect(get(h.port, '/fast')).rejects.toMatchObject({ code: 'ECONNREFUSED' });

    // Nothing has closed underneath the request that is still running.
    expect(h.events).toEqual(['background stopped']);

    h.release();
    await expect(inFlight).resolves.toEqual({ status: 200, body: 'finished' });
    await done;

    expect(h.events).toEqual([
      'background stopped',
      'database closed (server listening: false)',
      'exit',
    ]);
    expect(h.exitCodes).toEqual([0]);
  });

  it('does not wait for the deadline on a keep-alive connection once its response is sent', async () => {
    harness = await startHarness();
    const h = harness;
    const agent = new Agent({ keepAlive: true, maxSockets: 1 });

    try {
      // An idle keep-alive connection, plus a busy one on the same agent.
      await get(h.port, '/fast', agent);
      const inFlight = get(h.port, '/slow', agent);
      await h.slowReceived;

      const done = createShutdown(deps(h, { drainTimeoutMs: 5_000 }))('SIGTERM', 0);
      h.release();
      const released = Date.now();

      await expect(inFlight).resolves.toEqual({ status: 200, body: 'finished' });
      await done;

      // Well inside the 5s deadline: the connection closed with its response.
      expect(Date.now() - released).toBeLessThan(1_000);
      expect(h.exitCodes).toEqual([0]);
    } finally {
      agent.destroy();
    }
  });

  it('closes a request that outlives the drain deadline instead of hanging', async () => {
    harness = await startHarness();
    const h = harness;

    const inFlight = get(h.port, '/slow');
    await h.slowReceived;

    const started = Date.now();
    await createShutdown(deps(h, { drainTimeoutMs: 100 }))('SIGTERM', 0);

    expect(Date.now() - started).toBeLessThan(2_000);
    await expect(inFlight).rejects.toThrow();
    expect(h.exitCodes).toEqual([0]);
  });

  it('runs once, however many signals arrive', async () => {
    harness = await startHarness();
    const shutdown = createShutdown(deps(harness));

    await Promise.all([shutdown('SIGTERM', 0), shutdown('SIGINT', 0), shutdown('SIGTERM', 0)]);

    expect(harness.exitCodes).toEqual([0]);
  });

  it('still closes the database and exits when a step fails', async () => {
    harness = await startHarness();
    const h = harness;

    await createShutdown(
      deps(h, {
        stopBackgroundWork: () => Promise.reject(new Error('scheduler exploded')),
        closeDatabase: () => {
          h.events.push('database close attempted');
          return Promise.reject(new Error('already gone'));
        },
      }),
    )('uncaughtException', 1);

    expect(h.events).toEqual(['database close attempted', 'exit']);
    expect(h.exitCodes).toEqual([1]);
  });

  it('closes Redis last — after HTTP has drained and MongoDB has closed — even if MongoDB fails', async () => {
    harness = await startHarness();
    const h = harness;

    await createShutdown(
      deps(h, {
        closeDatabase: () => {
          h.events.push('database close attempted');
          return Promise.reject(new Error('already gone'));
        },
        closeRedis: () => {
          h.events.push(`redis closed (server listening: ${String(h.server.listening)})`);
          return Promise.resolve();
        },
      }),
    )('SIGTERM', 0);

    expect(h.events).toEqual([
      'background stopped',
      'database close attempted',
      'redis closed (server listening: false)',
      'exit',
    ]);
    expect(h.exitCodes).toEqual([0]);
  });

  it('copes with a shutdown that begins before the HTTP server exists', async () => {
    harness = await startHarness();
    const h = harness;

    await createShutdown(deps(h, { getServer: () => undefined }))('SIGTERM', 0);

    expect(h.exitCodes).toEqual([0]);
  });
});
