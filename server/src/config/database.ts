import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

/** Mongoose `readyState` values, named for readability. */
export const CONNECTION_STATE = {
  DISCONNECTED: 0,
  CONNECTED: 1,
  CONNECTING: 2,
  DISCONNECTING: 3,
} as const;

export type DatabaseStatus = 'connected' | 'connecting' | 'disconnecting' | 'disconnected';

let listenersRegistered = false;

function registerConnectionListeners(): void {
  if (listenersRegistered) return;
  listenersRegistered = true;

  const connection = mongoose.connection;

  connection.on('connected', () => {
    // Log the database name only — the URI can embed credentials.
    logger.info(`MongoDB connected (database: ${connection.name}).`);
  });
  connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected.');
  });
  connection.on('reconnected', () => {
    logger.info('MongoDB reconnected.');
  });
  connection.on('error', (error: Error) => {
    logger.error(`MongoDB connection error: ${error.message}`);
  });
}

/** Current connection state, used by the health endpoint. */
export function getDatabaseStatus(): DatabaseStatus {
  switch (mongoose.connection.readyState) {
    case CONNECTION_STATE.CONNECTED:
      return 'connected';
    case CONNECTION_STATE.CONNECTING:
      return 'connecting';
    case CONNECTION_STATE.DISCONNECTING:
      return 'disconnecting';
    default:
      return 'disconnected';
  }
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === CONNECTION_STATE.CONNECTED;
}

/**
 * Establish the MongoDB connection.
 *
 * Throws if the initial connection cannot be made; the caller decides whether
 * that is fatal.
 */
export async function connectDatabase(): Promise<void> {
  // Reject unknown fields in query filters rather than silently ignoring them.
  mongoose.set('strictQuery', true);

  registerConnectionListeners();

  // One connection (pool) per process, opened once at startup and shared by
  // every request — never per request.
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10_000,
    ...(env.MONGODB_MAX_POOL_SIZE === undefined ? {} : { maxPoolSize: env.MONGODB_MAX_POOL_SIZE }),
  });
}

/**
 * Round-trip to MongoDB, for the readiness probe.
 *
 * `readyState` alone only says the driver believes it is connected; a ping
 * proves the cluster is answering. Resolves `false` rather than throwing, and
 * never waits longer than `timeoutMs`.
 */
export async function pingDatabase(timeoutMs: number): Promise<boolean> {
  const db = mongoose.connection.db;
  if (!isDatabaseConnected() || !db) return false;

  let timer: NodeJS.Timeout | undefined;
  const timedOut = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      resolve(false);
    }, timeoutMs);
    timer.unref();
  });

  try {
    return await Promise.race([db.command({ ping: 1 }).then(() => true), timedOut]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Close the connection cleanly during shutdown. */
export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === CONNECTION_STATE.DISCONNECTED) return;
  await mongoose.disconnect();
  logger.info('MongoDB connection closed.');
}
