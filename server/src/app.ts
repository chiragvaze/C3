import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { apiRouter } from './routes/index.js';
import { healthRouter } from './modules/health/health.routes.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const JSON_BODY_LIMIT = '1mb';

export function createApp(): Express {
  const app = express();

  // Do not advertise the framework.
  app.disable('x-powered-by');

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

  // Documented API surface.
  app.use('/api', apiRouter);

  // Bare alias for infrastructure probes, matching the Phase 0 acceptance
  // criterion in docs/DEVELOPMENT-PLAN.md.
  app.use('/health', healthRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
