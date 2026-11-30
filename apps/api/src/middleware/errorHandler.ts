import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors';
import { sendError } from '../lib/response';

export function notFoundHandler(_req: Request, res: Response): void {
  sendError(res, 404, 'ROUTE_NOT_FOUND', 'The requested endpoint does not exist');
}

function isZodError(err: unknown): err is ZodError {
  return (
    err instanceof ZodError ||
    (err instanceof Error &&
      err.name === 'ZodError' &&
      Array.isArray((err as Partial<ZodError>).issues))
  );
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (isZodError(err)) {
    const details: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || 'body';
      details[key] = details[key] ?? [];
      details[key].push(issue.message);
    }
    sendError(res, 422, 'VALIDATION_ERROR', 'Input validation failed', details);
    return;
  }

  if (err instanceof AppError) {
    sendError(res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    sendError(res, 400, 'INVALID_JSON', 'Malformed JSON request body');
    return;
  }

  if (process.env.NODE_ENV !== 'test') {
    console.error(
      JSON.stringify({
        level: 'error',
        requestId: res.locals.requestId ?? 'unknown',
        message: err instanceof Error ? err.message : 'Unexpected server error',
      }),
    );
  }

  // Never expose internal error messages or stack traces to end users
  sendError(res, 500, 'INTERNAL_SERVER_ERROR', 'An unexpected internal error occurred');
}
