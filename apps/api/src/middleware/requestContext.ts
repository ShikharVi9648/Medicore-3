import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { recordHttpMetric } from '../lib/metrics';

export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const incomingId = req.header('x-request-id');
  const requestId =
    incomingId && /^[a-zA-Z0-9_-]{8,64}$/.test(incomingId)
      ? incomingId
      : crypto.randomUUID();

  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    recordHttpMetric(res.statusCode);
    if (process.env.NODE_ENV !== 'test') {
      const durationMs = Date.now() - startedAt;
      // Structured request log without query tokens, headers, or sensitive payloads
      console.info(
        JSON.stringify({
          level: 'info',
          requestId,
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs,
        }),
      );
    }
  });

  next();
}
