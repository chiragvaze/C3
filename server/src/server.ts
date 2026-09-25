import type { Server } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { startScheduler, stopScheduler } from './jobs/scheduler.js';
import { ensureInitialCategories } from './modules/categories/category.seed.js';
import { reportAdminBootstrapStatus } from './modules/bootstrap/bootstrap.service.js';
import { logger } from './utils/logger.js';

const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM'] as const;

let httpServer: Server | undefined;
let shuttingDown = false;

async function shutdown(reason: string, exitCode: number): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info(`Shutting down (${reason})...`);

  // Stop accepting new scheduled publications and let any tick already in
  // progress finish before the database connection closes underneath it.
  try {
    await stopScheduler();
  } catch (error) {
    logger.error(
      `Error while stopping the scheduler: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  if (httpServer) {
    await new Promise<void>((resolve) => {
      httpServer?.close(() => {
        resolve();
      });
    });
    logger.info('HTTP server closed.');
  }

  try {
    await disconnectDatabase();
  } catch (error) {
    logger.error(
      `Error while closing the database connection: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  process.exit(exitCode);
}

function registerProcessHandlers(): void {
  for (const signal of SHUTDOWN_SIGNALS) {
    process.on(signal, () => {
      void shutdown(signal, 0);
    });
  }

  process.on('unhandledRejection', (reason: unknown) => {
    logger.error(
      `Unhandled promise rejection: ${reason instanceof Error ? reason.message : String(reason)}`,
    );
    void shutdown('unhandledRejection', 1);
  });

  process.on('uncaughtException', (error: Error) => {
    logger.error(`Uncaught exception: ${error.message}`);
    void shutdown('uncaughtException', 1);
  });
}

async function start(): Promise<void> {
  registerProcessHandlers();

  try {
    await connectDatabase();
  } catch (error) {
    // Fail fast: starting without a database would only produce confusing
    // runtime failures later.
    logger.error(
      `Could not connect to MongoDB: ${error instanceof Error ? error.message : String(error)}`,
    );
    logger.error('Check MONGODB_URI in server/.env and that MongoDB is reachable.');
    process.exit(1);
  }

  // A brand-new database gets the documented initial categories; an existing
  // one is left exactly as it is. Not fatal: the API is still useful without
  // them, and the failure is logged for the operator.
  try {
    await ensureInitialCategories();
  } catch (error) {
    logger.error(
      `Could not initialise categories: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  // An open Admin bootstrap is meant to be temporary; say so on every start.
  try {
    await reportAdminBootstrapStatus();
  } catch (error) {
    logger.error(
      `Could not check admin bootstrap status: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  // Only once the database is reachable: the scheduler's first action is a
  // query, and `createApp()` deliberately does not start it.
  startScheduler();

  const app = createApp();

  httpServer = app.listen(env.PORT, () => {
    logger.info(`CCC API listening on port ${env.PORT} (${env.NODE_ENV}).`);
    logger.info(`Health check: http://localhost:${env.PORT}/api/health`);
    logger.info(`Allowed CORS origin: ${env.CLIENT_URL}`);
  });

  httpServer.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      logger.error(`Port ${env.PORT} is already in use.`);
      process.exit(1);
    }
    logger.error(`HTTP server error: ${error.message}`);
    process.exit(1);
  });
}

void start();
