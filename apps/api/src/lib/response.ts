import { Response } from 'express';
import { ApiErrorResponse, ApiSuccessResponse } from '@medicore/shared';

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  meta?: Omit<NonNullable<ApiSuccessResponse<T>['meta']>, 'requestId'>,
): void {
  const payload: ApiSuccessResponse<T> = {
    success: true,
    data,
    meta: {
      requestId: res.locals.requestId ?? 'unknown',
      ...meta,
    },
  };
  res.status(statusCode).json(payload);
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: Record<string, string[]>,
): void {
  const payload: ApiErrorResponse = {
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
    meta: {
      requestId: res.locals.requestId ?? 'unknown',
    },
  };
  res.status(statusCode).json(payload);
}
