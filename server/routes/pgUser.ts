import crypto from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { USER_COOKIE_NAME, asyncHandler, createRateLimiter } from '../http.ts';
import { getPgPool, pgGetSettingsMap, pgLogActivity, pgQuery } from '../pg.ts';
import {
  clearSessionCookie,
  generatePublicId,
  generateReferralCode,
  generateToken,
  getClientIp,
  hashPassword,
  hashToken,
  isExpiredDate,
  maskSecretCode,
  parseCookies,
  safeCompareStrings,
  setSessionCookie,
  todayDateString,
  verifyPassword,
  verifySameOriginOrHeader,
} from '../security.ts';

interface PgUserRow {
  id: number;
  public_id: string;
  username: string;
  email: string;
  password_hash?: string;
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

interface PgUserSessionRow {
  id: number;
  csrf_token: string;
  principal_id: number;
  expires_at: string;
}

declare global {
  namespace Express {
    interface Request {
      pgUser?: PgUserRow;
      pgUserSession?: PgUserSessionRow;
    }
  }
}

const router = Router();
const authLimiter = createRateLimiter('pg-user-auth', 20, 15 * 60 * 1000);
const rollLimiter = createRateLimiter('pg-generator-roll', 15, 60 * 1000);
const claimLimiter = createRateLimiter('pg-redeem-claim', 20, 60 * 1000);

function getEffectiveDailyLimit(user: PgUserRow, defaultLimit: number): number {
  const base = user.custom_daily_limit !== null ? user.custom_daily_limit : defaultLimit;
  return Math.max(0, base + (user.bonus_daily_limit || 0));
}

function extractUserToken(req: Request): string | null {
  const custom = req.headers['x-user-token'];
  if (typeof custom === 'string' && custom.trim().length > 10) return custom.trim();
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const tok = authHeader.slice(7).trim();
    if (tok.length > 10) return tok;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[USER_COOKIE_NAME] || null;
}

function verifyCsrf(req: Request, session: PgUserSessionRow): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (!verifySameOriginOrHeader(req)) return false;
  const csrfHeader = req.headers['x-csrf-token'];
  if (typeof csrfHeader === 'string' && csrfHeader.length > 0) {
    return safeCompareStrings(csrfHeader, session.csrf_token);
  }
  const hasBearer =
    (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')) ||
    typeof req.headers['x-user-token'] === 'string';
  return hasBearer && req.headers['x-requested-with'] === 'XMLHttpRequest';
}

async function resetDailyCounterIfNeeded(user: PgUserRow): Promise<PgUserRow> {
  const today = todayDateString();
  if (user.daily_reset_date !== today) {
    const { rows } = await pgQuery<PgUserRow>(
      `UPDATE users SET daily_used_count = 0, daily_reset_date = $1 WHERE id = $2 RETURNING *`,
      [today, user.id]
    );
    return rows[0] || user;
  }
  return user;
}

async function serializeUser(user: PgUserRow) {
  const settings = await pgGetSettingsMap();
  const defaultLimit = Math.max(0, parseInt(settings.default_daily_limit || '5', 10) || 5);
  const dailyLimit = getEffectiveDailyLimit(user, defaultLimit);
  const [refRes, notifRes] = await Promise.all([
    pgQuery<{ c: string }>('SELECT COUNT(*)::text AS c FROM referrals WHERE referrer_user_id = $1', [user.id]),
    pgQuery<{ c: string }>(
      `SELECT COUNT(*)::text AS c FROM notifications
       WHERE ((audience = 'user' AND user_id = $1) OR audience = 'all_users') AND is_read = 0`,
      [user.id]
    ),
  ]);
  return {
    publicId: user.public_id,
    username: user.username,
    email: user.email,
    avatarUrl: user.avatar_url,
    referralCode: user.referral_code,
    referralCount: Number(refRes.rows[0]?.c || 0),
    dailyUsedCount: user.daily_used_count,
    dailyLimit,
    dailyRemaining: Math.max(0, dailyLimit - user.daily_used_count),
    bonusDailyLimit: user.bonus_daily_limit,
    totalGenerations: user.total_generations,
    totalRedemptions: user.total_redemptions,
    streakDays: user.streak_days,
    dailyRewardClaimedToday: user.last_daily_reward_date === todayDateString(),
    rewardPoints: user.reward_points,
    unreadNotifications: Number(notifRes.rows[0]?.c || 0),
    isBlocked: Boolean(user.is_blocked),
    createdAt: user.created_at,
    lastActiveAt: user.last_active_at,
  };
}

async function attachOptionalPgUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const raw = extractUserToken(req);
    if (raw) {
      const { rows: sRows } = await pgQuery<PgUserSessionRow>(
        `SELECT id, csrf_token, principal_id, expires_at
         FROM sessions WHERE token_hash = $1 AND principal_type = 'user' AND expires_at > NOW()`,
        [hashToken(raw)]
      );
      if (sRows[0]) {
        const { rows: uRows } = await pgQuery<PgUserRow>(
          `SELECT id, public_id, username, email, avatar_url, referral_code, referred_by_user_id,
                  bonus_daily_limit, custom_daily_limit, daily_used_count, daily_reset_date,
                  total_generations, total_redemptions, streak_days, last_daily_reward_date,
                  reward_points, is_blocked, blocked_reason, created_at, last_active_at
           FROM users WHERE id = $1`,
          [sRows[0].principal_id]
        );
        if (uRows[0]) {
          req.pgUser = await resetDailyCounterIfNeeded(uRows[0]);
          req.pgUserSession = sRows[0];
        }
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

async function requirePgUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  await attachOptionalPgUser(req, res, (err) => {
    if (err) {
      next(err);
      return;
    }
    if (!req.pgUser || !req.pgUserSession) {
      res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
      return;
    }
    if (req.pgUser.is_blocked) {
      res.status(403).json({
        error: req.pgUser.blocked_reason
          ? `Your account has been suspended: ${req.pgUser.blocked_reason}`
          : 'Your account has been suspended by an administrator.',
      });
      return;
    }
    if (!verifyCsrf(req, req.pgUserSession)) {
      res.status(403).json({ error: 'Invalid security token. Please refresh and try again.' });
      return;
    }
    void pgQuery('UPDATE users SET last_active_at = NOW() WHERE id = $1', [req.pgUser.id]);
    next();
  });
}

async function createUserSession(userId: number, ip: string, userAgent: string) {
  const rawToken = generateToken(32);
  const csrfToken = generateToken(24);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await pgQuery(
    `INSERT INTO sessions (token_hash, csrf_token, principal_type, principal_id, ip_address, user_agent, expires_at)
     VALUES ($1, $2, 'user', $3, $4, $5, $6)`,
    [hashToken(rawToken), csrfToken, userId, ip, userAgent.slice(0, 240), expiresAt]
  );
  return { rawToken, csrfToken, expiresAt };
}

router.post(
  '/auth/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const referralInput =
      typeof req.body?.referralCode === 'string' ? req.body.referralCode.trim().toUpperCase() : '';

    if (!/^[a-zA-Z0-9_.-]{3,28}$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3–28 characters (letters, numbers, _, ., -).' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const { rows: dup } = await pgQuery(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2) LIMIT 1',
      [email, username]
    );
    if (dup[0]) {
      res.status(409).json({ error: 'An account with that email or username already exists.' });
      return;
    }

    const ip = getClientIp(req);
    const settings = await pgGetSettingsMap();
    const referralBonusGens = Math.max(0, parseInt(settings.referral_bonus_gens || '2', 10) || 2);
    const referralPoints = Math.max(0, parseInt(settings.referral_points || '50', 10) || 50);

    let referrerId: number | null = null;
    if (referralInput) {
      const { rows: refRows } = await pgQuery<{ id: number; is_blocked: number }>(
        'SELECT id, is_blocked FROM users WHERE UPPER(referral_code) = $1 LIMIT 1',
        [referralInput]
      );
      if (refRows[0] && !refRows[0].is_blocked) referrerId = refRows[0].id;
    }

    const publicId = generatePublicId('USR');
    const { rows: created } = await pgQuery<PgUserRow>(
      `INSERT INTO users (public_id, username, email, password_hash, referral_code, referred_by_user_id, daily_reset_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [publicId, username, email, hashPassword(password), generateReferralCode(), referrerId, todayDateString()]
    );
    const user = created[0];

    if (referrerId) {
      await pgQuery(
        'INSERT INTO referrals (referrer_user_id, referred_user_id, bonus_awarded, points_awarded) VALUES ($1, $2, $3, $4)',
        [referrerId, user.id, referralBonusGens, referralPoints]
      );
      await pgQuery(
        'UPDATE users SET bonus_daily_limit = bonus_daily_limit + $1, reward_points = reward_points + $2 WHERE id = $3',
        [referralBonusGens, referralPoints, referrerId]
      );
    }

    const { rawToken, csrfToken } = await createUserSession(user.id, ip, req.headers['user-agent'] || '');
    setSessionCookie(res, req, USER_COOKIE_NAME, rawToken, 7 * 24 * 60 * 60);

    await pgLogActivity({
      actorType: 'user',
      actorId: user.id,
      actorLabel: `${username} (${publicId})`,
      action: 'USER_REGISTERED',
      entityType: 'user',
      entityId: publicId,
      ipAddress: ip,
    });

    res.status(201).json({
      user: await serializeUser(user),
      sessionToken: rawToken,
      csrfToken,
    });
  })
);

router.post(
  '/auth/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const ip = getClientIp(req);

    if (!identifier || !password) {
      res.status(400).json({ error: 'Please enter your email/username and password.' });
      return;
    }

    const { rows: failRows } = await pgQuery<{ c: string }>(
      `SELECT COUNT(*)::text AS c FROM login_attempts
       WHERE scope = 'user' AND ip_address = $1 AND succeeded = 0
         AND created_at >= NOW() - INTERVAL '15 minutes'`,
      [ip]
    );
    if (Number(failRows[0]?.c || 0) >= 8) {
      res.status(429).json({ error: 'Too many failed login attempts. Please wait 15 minutes.' });
      return;
    }

    const { rows } = await pgQuery<PgUserRow & { password_hash: string }>(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1) LIMIT 1',
      [identifier]
    );
    const user = rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      await pgQuery(
        'INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES ($1, $2, $3, 0)',
        ['user', identifier.slice(0, 100), ip]
      );
      res.status(401).json({ error: 'Invalid credentials. Please check your username/email and password.' });
      return;
    }
    if (user.is_blocked) {
      res.status(403).json({
        error: user.blocked_reason
          ? `Account suspended: ${user.blocked_reason}`
          : 'Your account has been suspended.',
      });
      return;
    }

    await pgQuery(
      'INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES ($1, $2, $3, 1)',
      ['user', identifier.slice(0, 100), ip]
    );
    const refreshed = await resetDailyCounterIfNeeded(user);
    await pgQuery('UPDATE users SET last_active_at = NOW() WHERE id = $1', [user.id]);
    const { rawToken, csrfToken } = await createUserSession(user.id, ip, req.headers['user-agent'] || '');
    setSessionCookie(res, req, USER_COOKIE_NAME, rawToken, 7 * 24 * 60 * 60);

    res.json({
      user: await serializeUser(refreshed),
      sessionToken: rawToken,
      csrfToken,
    });
  })
);

router.post(
  '/auth/logout',
  asyncHandler(async (req, res) => {
    const raw = extractUserToken(req);
    if (raw) {
      await pgQuery("DELETE FROM sessions WHERE token_hash = $1 AND principal_type = 'user'", [hashToken(raw)]);
    }
    clearSessionCookie(res, req, USER_COOKIE_NAME);
    res.json({ ok: true });
  })
);

router.get(
  '/auth/me',
  requirePgUser,
  asyncHandler(async (req, res) => {
    res.json({
      user: await serializeUser(req.pgUser!),
      csrfToken: req.pgUserSession!.csrf_token,
    });
  })
);

router.patch(
  '/user/profile',
  requirePgUser,
  asyncHandler(async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    if (!/^[a-zA-Z0-9_.-]{3,28}$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3–28 characters.' });
      return;
    }
    const { rows: dup } = await pgQuery(
      'SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND id != $2 LIMIT 1',
      [username, req.pgUser!.id]
    );
    if (dup[0]) {
      res.status(409).json({ error: 'That username is already in use.' });
      return;
    }
    const { rows } = await pgQuery<PgUserRow>(
      'UPDATE users SET username = $1, last_active_at = NOW() WHERE id = $2 RETURNING *',
      [username, req.pgUser!.id]
    );
    res.json({ user: await serializeUser(rows[0]) });
  })
);

router.post(
  '/user/daily-reward',
  requirePgUser,
  asyncHandler(async (req, res) => {
    const user = req.pgUser!;
    const today = todayDateString();
    if (user.last_daily_reward_date === today) {
      res.status(409).json({ error: 'You have already claimed today’s daily reward.' });
      return;
    }
    const settings = await pgGetSettingsMap();
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const newStreak = user.last_daily_reward_date === yesterday ? user.streak_days + 1 : 1;
    const bonusGens = Math.max(1, parseInt(settings.daily_reward_bonus_gens || '1', 10) || 1);
    const basePoints = Math.max(5, parseInt(settings.daily_reward_points || '25', 10) || 25);
    const pointsAwarded = basePoints + Math.min(50, (newStreak - 1) * 5);

    await pgQuery(
      `INSERT INTO daily_rewards (user_id, claim_date, bonus_generations, points_awarded, streak_day)
       VALUES ($1, $2, $3, $4, $5)`,
      [user.id, today, bonusGens, pointsAwarded, newStreak]
    );
    const { rows } = await pgQuery<PgUserRow>(
      `UPDATE users SET bonus_daily_limit = bonus_daily_limit + $1, reward_points = reward_points + $2,
       streak_days = $3, last_daily_reward_date = $4 WHERE id = $5 RETURNING *`,
      [bonusGens, pointsAwarded, newStreak, today, user.id]
    );
    res.json({
      reward: { bonusGens, pointsAwarded, streakDay: newStreak },
      user: await serializeUser(rows[0]),
    });
  })
);

router.get('/user/referrals', requirePgUser, asyncHandler(async (req, res) => {
  const { rows } = await pgQuery(
    `SELECT r.id, r.bonus_awarded, r.points_awarded, r.created_at,
            u.public_id AS referred_public_id, u.username AS referred_username
     FROM referrals r JOIN users u ON u.id = r.referred_user_id
     WHERE r.referrer_user_id = $1 ORDER BY r.created_at DESC`,
    [req.pgUser!.id]
  );
  res.json({ referralCode: req.pgUser!.referral_code, referrals: rows });
}));

router.get('/user/notifications', requirePgUser, asyncHandler(async (req, res) => {
  const { rows } = await pgQuery(
    `SELECT id, title, message, severity, is_read, audience, created_at
     FROM notifications WHERE (audience = 'user' AND user_id = $1) OR audience = 'all_users'
     ORDER BY created_at DESC LIMIT 50`,
    [req.pgUser!.id]
  );
  res.json({ notifications: rows });
}));

router.post('/user/notifications/read-all', requirePgUser, asyncHandler(async (req, res) => {
  await pgQuery("UPDATE notifications SET is_read = 1 WHERE audience = 'user' AND user_id = $1", [req.pgUser!.id]);
  res.json({ ok: true });
}));

router.get('/user/generations', requirePgUser, asyncHandler(async (req, res) => {
  const { rows } = await pgQuery(
    `SELECT public_id, reward_title, category_name, code_snapshot, redeem_instructions, created_at
     FROM generation_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [req.pgUser!.id]
  );
  res.json({ generations: rows });
}));

router.get('/user/redemptions', requirePgUser, asyncHandler(async (req, res) => {
  const { rows } = await pgQuery(
    `SELECT public_id, title, code_snapshot, usage_type, created_at
     FROM redemption_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [req.pgUser!.id]
  );
  res.json({ redemptions: rows });
}));

router.get('/user/copy-history', requirePgUser, asyncHandler(async (req, res) => {
  const { rows } = await pgQuery(
    `SELECT id, source_type, label, code_preview, created_at
     FROM copy_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [req.pgUser!.id]
  );
  res.json({ history: rows });
}));

router.post('/user/copy-history', requirePgUser, asyncHandler(async (req, res) => {
  const sourceType = req.body?.sourceType;
  const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 100) : '';
  const codePreview = typeof req.body?.codePreview === 'string' ? req.body.codePreview.trim().slice(0, 80) : '';
  if (!['generation', 'redeem', 'referral'].includes(sourceType) || !label || !codePreview) {
    res.status(400).json({ error: 'Invalid copy event payload.' });
    return;
  }
  await pgQuery(
    'INSERT INTO copy_history (user_id, source_type, label, code_preview) VALUES ($1, $2, $3, $4)',
    [req.pgUser!.id, sourceType, label, codePreview]
  );
  res.json({ ok: true });
}));

router.post(
  '/generator/roll',
  requirePgUser,
  rollLimiter,
  asyncHandler(async (req, res) => {
    const settings = await pgGetSettingsMap();
    if (settings.maintenance_mode === 'true') {
      res.status(503).json({
        error: settings.maintenance_message || 'The generator is currently paused for maintenance.',
      });
      return;
    }

    const categorySlug =
      typeof req.body?.category === 'string' && req.body.category.trim() !== 'all'
        ? req.body.category.trim().toLowerCase()
        : null;
    const defaultLimit = Math.max(0, parseInt(settings.default_daily_limit || '5', 10) || 5);

    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const { rows: uRows } = await client.query<PgUserRow>('SELECT * FROM users WHERE id = $1 FOR UPDATE', [
        req.pgUser!.id,
      ]);
      const freshUser = uRows[0];
      if (!freshUser || freshUser.is_blocked) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: 'Your account is not eligible to generate rewards.' });
        return;
      }

      const dailyLimit = getEffectiveDailyLimit(freshUser, defaultLimit);
      if (freshUser.daily_used_count >= dailyLimit) {
        await client.query('ROLLBACK');
        res.status(429).json({
          error: `Daily generation limit reached (${freshUser.daily_used_count}/${dailyLimit}).`,
        });
        return;
      }

      const { rows: candidates } = await client.query<{
        id: number;
        title: string;
        code: string;
        redeem_instructions: string | null;
        usage_type: string;
        max_uses: number;
        used_count: number;
        expires_at: string | null;
        category_name: string | null;
        category_slug: string | null;
      }>(`
        SELECT r.id, r.title, r.code, r.redeem_instructions, r.usage_type, r.max_uses, r.used_count,
               r.expires_at, c.name AS category_name, c.slug AS category_slug
        FROM rewards r
        LEFT JOIN reward_categories c ON c.id = r.category_id
        WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses
        FOR UPDATE OF r SKIP LOCKED
      `);

      const valid = candidates.filter(
        (r) => !isExpiredDate(r.expires_at) && (!categorySlug || (r.category_slug || 'general') === categorySlug)
      );
      if (valid.length === 0) {
        await client.query('ROLLBACK');
        res.status(409).json({
          error: 'Inventory is currently empty. Please check back once administrators restock.',
        });
        return;
      }

      const chosen = valid[valid.length === 1 ? 0 : crypto.randomInt(0, valid.length)];
      await client.query('UPDATE rewards SET used_count = used_count + 1, updated_at = NOW() WHERE id = $1', [
        chosen.id,
      ]);

      const genPublicId = generatePublicId('GEN');
      const createdAt = new Date().toISOString();
      const categoryName = chosen.category_name || 'General';
      const redeemInstructions =
        chosen.redeem_instructions ||
        'Visit the official Crunchyroll redemption portal, sign in, enter this code, and confirm activation.';

      await client.query(
        `INSERT INTO generation_history (public_id, user_id, reward_id, reward_title, category_name, code_snapshot, redeem_instructions, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [genPublicId, freshUser.id, chosen.id, chosen.title, categoryName, chosen.code, redeemInstructions, createdAt]
      );
      await client.query(
        `UPDATE users SET daily_used_count = daily_used_count + 1, total_generations = total_generations + 1, last_active_at = NOW() WHERE id = $1`,
        [freshUser.id]
      );
      const { rows: remRows } = await client.query<{ c: string }>(
        `SELECT COALESCE(SUM(max_uses - used_count), 0)::text AS c FROM rewards WHERE is_enabled = 1 AND is_deleted = 0 AND used_count < max_uses`
      );
      await client.query('COMMIT');

      res.json({
        generationId: genPublicId,
        rewardTitle: chosen.title,
        categoryName,
        code: chosen.code,
        redeemInstructions,
        usageType: chosen.usage_type,
        createdAt,
        remainingInventory: Number(remRows[0]?.c || 0),
        dailyUsedCount: freshUser.daily_used_count + 1,
        dailyLimit,
        totalGenerations: freshUser.total_generations + 1,
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  })
);

router.get('/redeem/codes', attachOptionalPgUser, asyncHandler(async (req, res) => {
  const settings = await pgGetSettingsMap();
  if (settings.redeem_section_enabled === 'false') {
    res.json({ enabled: false, codes: [] });
    return;
  }
  const { rows } = await pgQuery<{
    id: number; public_id: string; title: string; description: string | null; code: string;
    redeem_instructions: string | null; usage_type: 'single_use' | 'reusable';
    max_claims: number; claim_count: number; expires_at: string | null; created_at: string;
  }>('SELECT * FROM redeem_codes WHERE is_enabled = 1 AND is_deleted = 0 ORDER BY created_at DESC');

  const claimed = new Set<number>();
  if (req.pgUser) {
    const { rows: cRows } = await pgQuery<{ redeem_code_id: number }>(
      'SELECT redeem_code_id FROM redemption_history WHERE user_id = $1 AND redeem_code_id IS NOT NULL',
      [req.pgUser.id]
    );
    for (const c of cRows) claimed.add(c.redeem_code_id);
  }

  res.json({
    enabled: true,
    codes: rows
      .filter((r) => !isExpiredDate(r.expires_at))
      .filter((r) => r.claim_count < r.max_claims || claimed.has(r.id))
      .map((r) => {
        const claimedByUser = claimed.has(r.id);
        const showPlain = r.usage_type === 'reusable' || claimedByUser;
        return {
          id: r.public_id,
          title: r.title,
          description: r.description,
          displayCode: showPlain ? r.code : maskSecretCode(r.code),
          isRevealed: showPlain,
          redeemInstructions: r.redeem_instructions || 'Open the Crunchyroll redeem page, paste this code, and confirm.',
          usageType: r.usage_type,
          maxClaims: r.max_claims,
          claimCount: r.claim_count,
          remainingClaims: Math.max(0, r.max_claims - r.claim_count),
          expiresAt: r.expires_at,
          claimedByUser,
          isDepleted: r.claim_count >= r.max_claims,
          createdAt: r.created_at,
        };
      }),
  });
}));

async function handlePgRedeem(
  req: Request,
  res: Response,
  whereSql: string,
  whereVal: string,
  notFoundMsg: string
) {
  const client = await getPgPool().connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{
      id: number; public_id: string; title: string; code: string; redeem_instructions: string | null;
      usage_type: 'single_use' | 'reusable'; max_claims: number; claim_count: number;
      is_enabled: number; expires_at: string | null;
    }>(`SELECT * FROM redeem_codes WHERE ${whereSql} AND is_deleted = 0 FOR UPDATE`, [whereVal]);
    const item = rows[0];
    if (!item || !item.is_enabled) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: notFoundMsg });
      return;
    }
    if (isExpiredDate(item.expires_at)) {
      await client.query('UPDATE redeem_codes SET is_enabled = 0, updated_at = NOW() WHERE id = $1', [item.id]);
      await client.query('COMMIT');
      res.status(410).json({ error: 'This redeem code has expired. Contact @ruhiiiii00 on Telegram.' });
      return;
    }
    const { rows: existing } = await client.query<{ public_id: string }>(
      'SELECT public_id FROM redemption_history WHERE redeem_code_id = $1 AND user_id = $2 LIMIT 1',
      [item.id, req.pgUser!.id]
    );
    if (existing[0] && item.usage_type === 'single_use') {
      await client.query('ROLLBACK');
      res.status(409).json({ error: 'You have already redeemed this single-use code.' });
      return;
    }
    if (existing[0] && item.usage_type === 'reusable') {
      await client.query('COMMIT');
      res.json({
        redemptionId: existing[0].public_id,
        title: item.title,
        code: item.code,
        redeemInstructions: item.redeem_instructions || 'Open the Crunchyroll redeem page and paste this code.',
        usageType: item.usage_type,
        alreadyClaimed: true,
      });
      return;
    }
    if (item.claim_count >= item.max_claims) {
      await client.query('ROLLBACK');
      res.status(409).json({ error: 'This redeem code has reached its maximum claim limit.' });
      return;
    }

    await client.query('UPDATE redeem_codes SET claim_count = claim_count + 1, updated_at = NOW() WHERE id = $1', [item.id]);
    const redemptionId = generatePublicId('RDM');
    await client.query(
      `INSERT INTO redemption_history (public_id, user_id, redeem_code_id, title, code_snapshot, usage_type)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [redemptionId, req.pgUser!.id, item.id, item.title, item.code, item.usage_type]
    );
    await client.query(
      'UPDATE users SET total_redemptions = total_redemptions + 1, last_active_at = NOW() WHERE id = $1',
      [req.pgUser!.id]
    );
    await client.query('COMMIT');

    res.json({
      redemptionId,
      title: item.title,
      code: item.code,
      redeemInstructions: item.redeem_instructions || 'Open the Crunchyroll redeem page and paste this code.',
      usageType: item.usage_type,
      alreadyClaimed: false,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

router.post('/redeem/claim', requirePgUser, claimLimiter, asyncHandler(async (req, res) => {
  const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  if (!id) {
    res.status(400).json({ error: 'Invalid promotional code identifier.' });
    return;
  }
  await handlePgRedeem(req, res, 'public_id = $1', id, 'This promotional code is no longer available.');
}));

router.post('/redeem/submit', requirePgUser, claimLimiter, asyncHandler(async (req, res) => {
  const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!rawCode || rawCode.length < 3 || rawCode.length > 100) {
    res.status(400).json({ error: 'Please enter a valid redeem code.' });
    return;
  }
  await handlePgRedeem(
    req,
    res,
    'LOWER(code) = LOWER($1)',
    rawCode,
    'Invalid or inactive redeem code. Contact @ruhiiiii00 on Telegram to get a valid code.'
  );
}));

export default router;
