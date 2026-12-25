import type { NextFunction, Request, Response } from 'express';
import { checkRateLimit, getClientIp, isAllowedCorsOrigin } from './security.ts';

export const USER_COOKIE_NAME = 'ch_user_session';
export const ADMIN_COOKIE_NAME = 'ch_admin_session';

export function createRateLimiter(scope: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const result = checkRateLimit(`${scope}:${ip}`, maxRequests, windowMs);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        error: `Too many requests. Please wait ${result.retryAfterSec} seconds and try again.`,
      });
      return;
    }
    next();
  };
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export function strictCorsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : undefined) || req.headers.host;

  res.setHeader('Vary', 'Origin');

  if (origin && isAllowedCorsOrigin(origin, host)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-CSRF-Token, X-Requested-With, X-Admin-Token, X-User-Token'
    );
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (req.method.toUpperCase() === 'OPTIONS') {
    if (origin && !isAllowedCorsOrigin(origin, host)) {
      res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
      return;
    }
    res.status(204).end();
    return;
  }

  next();
}
