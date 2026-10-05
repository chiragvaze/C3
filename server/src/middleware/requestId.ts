import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Correlates log lines for one request across instances. Never trusted for anything else. */
      requestId?: string;
    }
  }
}

export const REQUEST_ID_HEADER = 'X-Request-Id';

/**
 * An id a load balancer may already have assigned.
 *
 * Accepted only in this conservative shape: the value ends up in log lines,
 * so anything that could forge a line break or a fake log field is replaced
 * with a fresh id instead.
 */
const INCOMING_ID_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

/**
 * Give every request an id (docs/SCALABILITY.md).
 *
 * Reuses a well-formed `X-Request-Id` from the proxy in front, so the proxy's
 * access log and this instance's log share one id, and otherwise mints one.
 * Echoed on the response so a reported failure can be matched to its log line.
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.get(REQUEST_ID_HEADER);
  const id = incoming !== undefined && INCOMING_ID_PATTERN.test(incoming) ? incoming : randomUUID();

  req.requestId = id;
  res.setHeader(REQUEST_ID_HEADER, id);
  next();
}

/** Log-line prefix for a request, e.g. `[req 3f2c…] `; empty when no id was assigned. */
export function requestTag(req: Request): string {
  return req.requestId === undefined ? '' : `[req ${req.requestId}] `;
}
