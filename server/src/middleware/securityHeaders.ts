import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { isProduction } from '../config/env.js';

/**
 * HTTP security headers (docs/SECURITY.md §14).
 *
 * This process serves one thing: JSON. It renders no HTML, loads no scripts,
 * embeds no frames and submits no forms, so the policy below is written for
 * that reality rather than copied from a generic web-app template — a
 * `script-src`/`style-src` allow-list would only describe resources that can
 * never be requested from here.
 *
 * The React application is served by a different host (Vite in development, a
 * static host in production). Its own CSP belongs to that host and is
 * documented in docs/SECURITY.md §22 rather than emitted here, because a
 * header on an API response cannot govern a page it does not serve.
 */
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      // Nothing may be loaded from a JSON response. If a browser is ever
      // tricked into treating one as a document, it has no way to fetch a
      // script, a style or an image to go with it.
      'default-src': ["'none'"],
      // Belt and braces alongside X-Frame-Options, which older browsers use.
      'frame-ancestors': ["'none'"],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
    },
  },

  // Nothing here is meant to be framed.
  xFrameOptions: { action: 'deny' },

  // API responses carry ids in their paths; never send them to a third party.
  referrerPolicy: { policy: 'no-referrer' },

  /*
   * HSTS is meaningful only over TLS — browsers ignore the header on a plain
   * HTTP connection — but it is still scoped to production so a local
   * development origin can never pick up a pin from a misconfigured proxy.
   */
  ...(isProduction
    ? { strictTransportSecurity: { maxAge: 63_072_000, includeSubDomains: true } }
    : { strictTransportSecurity: false }),

  /*
   * `same-site` rather than helmet's `same-origin` default: the client is a
   * different origin on the same site (`localhost:5173` → `localhost:5000` in
   * development, `app.` → `api.` in production). CORS, not CORP, is what
   * governs the cross-origin reads this API is designed for.
   */
  crossOriginResourcePolicy: { policy: 'same-site' },
});

/**
 * Two headers helmet does not emit.
 *
 * `Permissions-Policy` denies the powerful browser features outright — none of
 * them has any meaning for a JSON endpoint, and denying them costs nothing.
 *
 * `Cache-Control: no-store` is the more important one: almost every response
 * under `/api` varies by session cookie (an article carries the caller's own
 * like/bookmark state, `/api/me/*` is entirely private), and without an
 * explicit directive a shared proxy is free to cache a GET heuristically and
 * hand one reader's response to another (docs/SECURITY.md §19).
 */
const PERMISSIONS_POLICY = [
  'accelerometer=()',
  'autoplay=()',
  'camera=()',
  'display-capture=()',
  'encrypted-media=()',
  'fullscreen=()',
  'geolocation=()',
  'gyroscope=()',
  'magnetometer=()',
  'microphone=()',
  'midi=()',
  'payment=()',
  'usb=()',
  'xr-spatial-tracking=()',
].join(', ');

export function apiResponsePolicy(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Permissions-Policy', PERMISSIONS_POLICY);
  res.setHeader('Cache-Control', 'no-store');
  next();
}
