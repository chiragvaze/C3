import { hostname } from 'node:os';

/**
 * Identifies this process when several API instances run side by side
 * (docs/SCALABILITY.md).
 *
 * Host name plus process id: inside a container the host name is the
 * container id, so log lines from two replicas can be told apart. Used in
 * logs only — never returned to clients.
 */
export const INSTANCE_ID = `${hostname()}:${String(process.pid)}`;
