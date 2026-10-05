import type { Server } from 'node:http';
import { markShuttingDown } from '../modules/health/health.service.js';
import { logger } from './logger.js';

/**
 * Graceful shutdown on SIGTERM/SIGINT (docs/SCALABILITY.md).
 *
 * When a platform replaces or scales down an instance it sends SIGTERM and,
 * after a grace period, SIGKILL. In between this process:
 *
 *   1. fails readiness, so a load balancer stops sending it new requests;
 *   2. stops listening, and closes keep-alive connections as they fall idle;
 *   3. lets in-flight requests and the scheduler's current tick finish —
 *      for at most `drainTimeoutMs`, after which lingering connections are
 *      closed so a hung request cannot hold the instance hostage;
 *   4. closes MongoDB, then Redis, only once nothing can still be using them;
 *   5. exits.
 *
 * Each step logs and swallows its own failure: a step that throws must not
 * stop the ones after it, or the process would hang until it is killed.
 * Dependencies are injected so the sequence is testable without signals.
 */

export interface ShutdownDependencies {
  /** The HTTP server, once it exists; shutdown can begin during startup. */
  getServer: () => Server | undefined;
  /** Stop timers/jobs this process owns, waiting for any run in progress. */
  stopBackgroundWork: () => Promise<void>;
  closeDatabase: () => Promise<void>;
  /** Shared rate-limit/cache connection; closed last. Optional: Redis is optional. */
  closeRedis?: () => Promise<void>;
  exit: (code: number) => void;
  drainTimeoutMs: number;
}

/** Extra time, past the drain deadline, before giving up and exiting anyway. */
const HARD_EXIT_MARGIN_MS = 2_000;

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function closeHttpServer(server: Server, drainTimeoutMs: number): Promise<void> {
  return new Promise<void>((resolve) => {
    if (!server.listening) {
      resolve();
      return;
    }

    // A request that still arrives on an open keep-alive connection is
    // answered, and the client is told to reconnect — which the balancer
    // sends to another instance.
    server.prependListener('request', (_req, res) => {
      if (!res.headersSent) res.setHeader('Connection', 'close');
    });

    // Node keeps a keep-alive connection open for `keepAliveTimeout` after its
    // last response. While draining, close each one as soon as it falls idle
    // instead, so a finished request does not hold shutdown for seconds.
    const sweep = setInterval(() => {
      server.closeIdleConnections();
    }, 250);
    sweep.unref();

    const deadline = setTimeout(() => {
      logger.warn(
        `Requests still open after ${String(drainTimeoutMs)}ms; closing remaining connections.`,
      );
      server.closeAllConnections();
    }, drainTimeoutMs);
    deadline.unref();

    // Stops accepting connections; the callback fires once every open one has ended.
    server.close(() => {
      clearInterval(sweep);
      clearTimeout(deadline);
      resolve();
    });
    server.closeIdleConnections();
  });
}

export function createShutdown(
  deps: ShutdownDependencies,
): (reason: string, exitCode: number) => Promise<void> {
  let started = false;
  let exited = false;

  const exitOnce = (code: number): void => {
    if (exited) return;
    exited = true;
    deps.exit(code);
  };

  return async function shutdown(reason, exitCode) {
    if (started) return;
    started = true;

    markShuttingDown();
    logger.info(
      `Shutting down (${reason}); draining for up to ${String(deps.drainTimeoutMs)}ms...`,
    );

    // Last resort if a step never settles (e.g. a scheduler tick stuck on a
    // database call): exit before the platform's SIGKILL rather than hang.
    const hardExit = setTimeout(() => {
      logger.error('Shutdown did not complete in time; exiting anyway.');
      exitOnce(exitCode === 0 ? 1 : exitCode);
    }, deps.drainTimeoutMs + HARD_EXIT_MARGIN_MS);
    hardExit.unref();

    const server = deps.getServer();

    await Promise.all([
      deps.stopBackgroundWork().catch((error: unknown) => {
        logger.error(`Error while stopping background work: ${describe(error)}`);
      }),
      server
        ? closeHttpServer(server, deps.drainTimeoutMs).then(() => {
            logger.info('HTTP server closed.');
          })
        : Promise.resolve(),
    ]);

    try {
      await deps.closeDatabase();
    } catch (error) {
      logger.error(`Error while closing the database connection: ${describe(error)}`);
    }

    if (deps.closeRedis) {
      try {
        await deps.closeRedis();
      } catch (error) {
        logger.error(`Error while closing the Redis connection: ${describe(error)}`);
      }
    }

    clearTimeout(hardExit);
    logger.info('Shutdown complete.');
    exitOnce(exitCode);
  };
}
