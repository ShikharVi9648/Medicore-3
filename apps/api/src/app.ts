import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { getApiMetricsSnapshot } from './lib/metrics';
import { sendSuccess } from './lib/response';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requestContext } from './middleware/requestContext';
import { authRouter } from './routes/authRoutes';
import { docsRouter } from './routes/docsRoutes';
import { fhirRouter } from './routes/fhirRoutes';
import { notificationsRouter } from './routes/notificationsRoutes';
import { portalRouter } from './routes/portalRoutes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '256kb' }));
  app.use(requestContext);

  app.get('/api/v1/health', (_req, res) => {
    sendSuccess(res, {
      service: 'medicore-api',
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/ready', (_req, res) => {
    sendSuccess(res, {
      service: 'medicore-api',
      ready: true,
      storeMode: 'synthetic-in-memory',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/metrics', (_req, res) => {
    sendSuccess(res, getApiMetricsSnapshot());
  });

  app.use('/api/v1', docsRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1', fhirRouter);
  app.use('/api/v1', notificationsRouter);
  app.use('/api/v1', portalRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
