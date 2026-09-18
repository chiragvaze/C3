import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env, isProduction } from './config/env.js';
import { apiRouter } from './routes/index.js';
import { healthRouter } from './modules/health/health.routes.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { verifyOrigin } from './middleware/verifyOrigin.js';

const JSON_BODY_LIMIT = '1mb';

export function createApp(): Express {
  const app = express();

  // Do not advertise the framework.
  app.disable('x-powered-by');

  // Behind a reverse proxy in production, trust exactly one hop so rate
  // limiting keys on the real client IP rather than the proxy's.
  if (isProduction) app.set('trust proxy', 1);

  // Baseline security headers. CSP/HSTS tuning is Phase 13.
  app.use(helmet());

  // Explicit single-origin allow-list. A wildcard origin is not permitted
  // alongside credentials (docs/SECURITY.md §13).
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    }),
  );

  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: JSON_BODY_LIMIT }));

  // Required before any route that reads the session cookie.
  app.use(cookieParser());

  // Second half of the documented CSRF strategy, alongside SameSite cookies.
  app.use(verifyOrigin);

  // Documented API surface.
  app.use('/api', apiRouter);

  // Bare alias for infrastructure probes, matching the Phase 0 acceptance
  // criterion in docs/DEVELOPMENT-PLAN.md.
  app.use('/health', healthRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
