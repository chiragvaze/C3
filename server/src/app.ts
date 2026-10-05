import express, { type Express } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env, isProduction } from './config/env.js';
import { apiRouter } from './routes/index.js';
import { healthRouter } from './modules/health/health.routes.js';
import { getReadiness } from './modules/health/health.controller.js';
import { requestId } from './middleware/requestId.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { verifyOrigin } from './middleware/verifyOrigin.js';
import { apiResponsePolicy, securityHeaders } from './middleware/securityHeaders.js';

const JSON_BODY_LIMIT = '1mb';

export function createApp(): Express {
  const app = express();

  // Do not advertise the framework.
  app.disable('x-powered-by');

  /*
   * Flat query parsing: `?status=DRAFT` is a string and nothing else.
   *
   * This is already Express 5's default, but it is stated explicitly because
   * it is load-bearing — the `extended` parser would turn `?status[$ne]=DRAFT`
   * into an object, and an object reaching a Mongo filter is the whole shape
   * of operator injection (docs/SECURITY.md §16). Every query schema would
   * still reject it, but the property is worth pinning rather than inheriting.
   */
  app.set('query parser', 'simple');

  // Behind a reverse proxy in production, trust exactly one hop so rate
  // limiting keys on the real client IP rather than the proxy's.
  if (isProduction) app.set('trust proxy', 1);

  // First, so every response — including errors and 404s — carries an id that
  // matches this instance's log lines (docs/SCALABILITY.md).
  app.use(requestId);

  app.use(securityHeaders);

  /*
   * Explicit single-origin allow-list (docs/SECURITY.md §13). A wildcard is
   * not permitted alongside credentials, and none is used.
   *
   * The allow-list is a callback rather than the bare string it used to be:
   * given a string, the `cors` package echoes that value back to *every*
   * caller, so an attacker's origin received a header naming the real client.
   * The browser rejected it on mismatch, so nothing was exploitable — but a
   * response that answers "allowed: someone else" instead of staying silent is
   * a confusing thing to hand an auditor. An unlisted origin now receives no
   * CORS headers at all.
   */
  const allowedOrigin = new URL(env.CLIENT_URL).origin;

  app.use(
    cors({
      origin: (origin, callback) => {
        // No `Origin` header: same-origin or a non-browser client. CORS has
        // nothing to say about it.
        callback(null, origin === undefined || origin === allowedOrigin);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      // The client sends no custom headers; accepting only these keeps a
      // preflight from blessing anything the application does not use.
      allowedHeaders: ['Content-Type', 'Accept'],
      maxAge: 600,
    }),
  );

  /*
   * JSON only. `express.urlencoded` is deliberately absent: no endpoint
   * accepts a form body, and a form body is the one request a cross-site page
   * can send without a CORS preflight. Leaving the parser out means such a
   * request arrives with nothing the application can read.
   */
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  // Required before any route that reads the session cookie.
  app.use(cookieParser());

  // Second half of the documented CSRF strategy, alongside SameSite cookies.
  app.use(verifyOrigin);

  // Documented API surface.
  app.use('/api', apiResponsePolicy, apiRouter);

  // Bare alias for infrastructure probes, matching the Phase 0 acceptance
  // criterion in docs/DEVELOPMENT-PLAN.md.
  app.use('/health', healthRouter);

  // Readiness probe for a load balancer in front of several instances
  // (docs/SCALABILITY.md). Also served as /health/ready and /api/health/ready.
  app.get('/ready', getReadiness);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
