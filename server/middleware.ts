import type { NextFunction, Request, Response } from 'express';
import { db, resetUserDailyCounterIfNeeded } from './db.ts';
import {
  checkRateLimit,
  getClientIp,
  hashToken,
  parseCookies,
  safeCompareStrings,
  verifySameOriginOrHeader,
} from './security.ts';

export const USER_COOKIE_NAME = 'ch_user_session';
export const ADMIN_COOKIE_NAME = 'ch_admin_session';

export interface AuthUser {
  id: number;
  public_id: string;
  username: string;
  email: string;
  avatar_url: string | null;
  referral_code: string;
  referred_by_user_id: number | null;
  bonus_daily_limit: number;
  custom_daily_limit: number | null;
  daily_used_count: number;
  daily_reset_date: string;
  total_generations: number;
  total_redemptions: number;
  streak_days: number;
  last_daily_reward_date: string | null;
  reward_points: number;
  is_blocked: number;
  blocked_reason: string | null;
  created_at: string;
  last_active_at: string;
}

export interface AuthAdmin {
  id: number;
  public_id: string;
  username: string;
  email: string;
  role: 'super_admin' | 'manager' | 'moderator';
  is_active: number;
  created_at: string;
  last_login_at: string | null;
}

export interface SessionRecord {
  id: number;
  csrf_token: string;
  principal_type: 'user' | 'admin';
  principal_id: number;
  expires_at: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      userSession?: SessionRecord;
      admin?: AuthAdmin;
      adminSession?: SessionRecord;
    }
  }
}

function extractToken(req: Request, cookieName: string, customHeader?: string): string | null {
  if (customHeader) {
    const val = req.headers[customHeader.toLowerCase()];
    if (typeof val === 'string' && val.trim().length > 10) return val.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const tok = authHeader.slice(7).trim();
    if (tok.length > 10) return tok;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[cookieName]) return cookies[cookieName];
  return null;
}

function findValidSession(rawToken: string, principalType: 'user' | 'admin'): SessionRecord | null {
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT id, csrf_token, principal_type, principal_id, expires_at
       FROM sessions
       WHERE token_hash = ? AND principal_type = ? AND datetime(expires_at) > datetime('now')`
    )
    .get(tokenHash, principalType) as SessionRecord | undefined;
  return row ?? null;
}

export function attachOptionalUser(req: Request, _res: Response, next: NextFunction): void {
  const raw = extractToken(req, USER_COOKIE_NAME, 'x-user-token');
  if (raw) {
    const session = findValidSession(raw, 'user');
    if (session) {
      resetUserDailyCounterIfNeeded(session.principal_id);
      const user = db
        .prepare(
          `SELECT id, public_id, username, email, avatar_url, referral_code, referred_by_user_id,
                  bonus_daily_limit, custom_daily_limit, daily_used_count, daily_reset_date,
                  total_generations, total_redemptions, streak_days, last_daily_reward_date,
                  reward_points, is_blocked, blocked_reason, created_at, last_active_at
           FROM users WHERE id = ?`
        )
        .get(session.principal_id) as AuthUser | undefined;
      if (user) {
        req.user = user;
        req.userSession = session;
      }
    }
  }
  next();
}

export function requireUser(req: Request, res: Response, next: NextFunction): void {
  attachOptionalUser(req, res, () => {
    if (!req.user || !req.userSession) {
      res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
      return;
    }
    if (req.user.is_blocked) {
      res.status(403).json({
        error: req.user.blocked_reason
          ? `Your account has been suspended: ${req.user.blocked_reason}`
          : 'Your account has been suspended by an administrator.',
      });
      return;
    }
    if (!verifyCsrfForSession(req, req.userSession)) {
      res.status(403).json({ error: 'Invalid security token. Please refresh and try again.' });
      return;
    }
    db.prepare("UPDATE users SET last_active_at = datetime('now') WHERE id = ?").run(req.user.id);
    next();
  });
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const raw = extractToken(req, ADMIN_COOKIE_NAME, 'x-admin-token');
  if (!raw) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  const session = findValidSession(raw, 'admin');
  if (!session) {
    res.status(401).json({ error: 'Admin session expired or invalid. Please sign in again.' });
    return;
  }
  const admin = db
    .prepare(
      `SELECT id, public_id, username, email, role, is_active, created_at, last_login_at
       FROM admins WHERE id = ?`
    )
    .get(session.principal_id) as AuthAdmin | undefined;
  if (!admin || !admin.is_active) {
    res.status(403).json({ error: 'Administrator account is disabled or no longer exists.' });
    return;
  }
  if (!verifyCsrfForSession(req, session)) {
    res.status(403).json({ error: 'Invalid CSRF token. Please refresh and sign in again.' });
    return;
  }
  req.admin = admin;
  req.adminSession = session;
  next();
}

export function requireAdminRole(roles: Array<'super_admin' | 'manager' | 'moderator'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.admin || !roles.includes(req.admin.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

function verifyCsrfForSession(req: Request, session: SessionRecord): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (!verifySameOriginOrHeader(req)) return false;

  const csrfHeader = req.headers['x-csrf-token'];
  if (typeof csrfHeader === 'string' && csrfHeader.length > 0) {
    return safeCompareStrings(csrfHeader, session.csrf_token);
  }
  // If Bearer token header was explicitly used (not cookie-only ambient auth), allow X-Requested-With check
  const hasExplicitBearer =
    (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')) ||
    typeof req.headers['x-admin-token'] === 'string' ||
    typeof req.headers['x-user-token'] === 'string';
  return hasExplicitBearer && req.headers['x-requested-with'] === 'XMLHttpRequest';
}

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

export function getEffectiveDailyLimit(user: AuthUser, defaultLimit: number): number {
  const base = user.custom_daily_limit !== null ? user.custom_daily_limit : defaultLimit;
  return Math.max(0, base + (user.bonus_daily_limit || 0));
}
