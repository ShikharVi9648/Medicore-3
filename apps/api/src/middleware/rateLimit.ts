import { NextFunction, Request, Response } from 'express';
import { TooManyRequestsError } from '../lib/errors';

interface BucketEntry {
  count: number;
  resetAtMs: number;
}

const buckets = new Map<string, BucketEntry>();

export function clearRateLimits(): void {
  buckets.clear();
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const key = `${options.keyPrefix}:${req.ip ?? 'unknown'}`;
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || now >= existing.resetAtMs) {
      buckets.set(key, { count: 1, resetAtMs: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      next(new TooManyRequestsError('Too many authentication attempts; try again shortly'));
      return;
    }

    existing.count += 1;
    next();
  };
}
