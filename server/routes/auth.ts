import { Router } from 'express';
import { db, getSetting, logActivity, resetUserDailyCounterIfNeeded } from '../db.ts';
import {
  USER_COOKIE_NAME,
  createRateLimiter,
  getEffectiveDailyLimit,
  requireUser,
  type AuthUser,
} from '../middleware.ts';
import {
  clearSessionCookie,
  generatePublicId,
  generateReferralCode,
  generateToken,
  getClientIp,
  hashPassword,
  hashToken,
  isExpiredDate,
  parseCookies,
  setSessionCookie,
  todayDateString,
  verifyPassword,
} from '../security.ts';

const router = Router();
const authLimiter = createRateLimiter('user-auth', 20, 15 * 60 * 1000);

function serializeUser(user: AuthUser) {
  const defaultLimit = Math.max(0, parseInt(getSetting('default_daily_limit', '5'), 10) || 5);
  const dailyLimit = getEffectiveDailyLimit(user, defaultLimit);
  const referralCount = (
    db.prepare('SELECT COUNT(*) as c FROM referrals WHERE referrer_user_id = ?').get(user.id) as { c: number }
  ).c;
  const unreadNotifications = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM notifications
         WHERE ((audience = 'user' AND user_id = ?) OR audience = 'all_users') AND is_read = 0`
      )
      .get(user.id) as { c: number }
  ).c;

  const today = todayDateString();
  return {
    publicId: user.public_id,
    username: user.username,
    email: user.email,
    avatarUrl: user.avatar_url,
    referralCode: user.referral_code,
    referralCount,
    dailyUsedCount: user.daily_used_count,
    dailyLimit,
    dailyRemaining: Math.max(0, dailyLimit - user.daily_used_count),
    bonusDailyLimit: user.bonus_daily_limit,
    totalGenerations: user.total_generations,
    totalRedemptions: user.total_redemptions,
    streakDays: user.streak_days,
    dailyRewardClaimedToday: user.last_daily_reward_date === today,
    rewardPoints: user.reward_points,
    unreadNotifications,
    isBlocked: Boolean(user.is_blocked),
    createdAt: user.created_at,
    lastActiveAt: user.last_active_at,
  };
}

function createUserSession(userId: number, ip: string, userAgent: string) {
  const rawToken = generateToken(32);
  const csrfToken = generateToken(24);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO sessions (token_hash, csrf_token, principal_type, principal_id, ip_address, user_agent, expires_at)
     VALUES (?, ?, 'user', ?, ?, ?, ?)`
  ).run(hashToken(rawToken), csrfToken, userId, ip, userAgent.slice(0, 240), expiresAt);
  return { rawToken, csrfToken, expiresAt };
}

router.post('/auth/register', authLimiter, (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const referralInput = typeof req.body?.referralCode === 'string' ? req.body.referralCode.trim().toUpperCase() : '';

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

  const existing = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?)')
    .get(email, username);
  if (existing) {
    res.status(409).json({ error: 'An account with that email or username already exists.' });
    return;
  }

  const ip = getClientIp(req);
  const passwordHash = hashPassword(password);
  const publicId = generatePublicId('USR');
  const referralCode = generateReferralCode();
  const today = todayDateString();

  let referrerId: number | null = null;
  if (referralInput) {
    const referrer = db
      .prepare('SELECT id, username, is_blocked FROM users WHERE upper(referral_code) = ?')
      .get(referralInput) as { id: number; username: string; is_blocked: number } | undefined;
    if (referrer && !referrer.is_blocked) {
      referrerId = referrer.id;
    }
  }

  const referralBonusGens = Math.max(0, parseInt(getSetting('referral_bonus_gens', '2'), 10) || 2);
  const referralPoints = Math.max(0, parseInt(getSetting('referral_points', '50'), 10) || 50);

  let createdUserId = 0;
  const tx = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO users (public_id, username, email, password_hash, referral_code, referred_by_user_id, daily_reset_date)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(publicId, username, email, passwordHash, referralCode, referrerId, today);
    createdUserId = Number(result.lastInsertRowid);

    if (referrerId) {
      db.prepare(
        `INSERT INTO referrals (referrer_user_id, referred_user_id, bonus_awarded, points_awarded)
         VALUES (?, ?, ?, ?)`
      ).run(referrerId, createdUserId, referralBonusGens, referralPoints);
      db.prepare(
        `UPDATE users SET bonus_daily_limit = bonus_daily_limit + ?, reward_points = reward_points + ? WHERE id = ?`
      ).run(referralBonusGens, referralPoints, referrerId);
      db.prepare(
        `INSERT INTO notifications (audience, user_id, title, message, severity)
         VALUES ('user', ?, 'Referral Bonus Unlocked', ?, 'success')`
      ).run(
        referrerId,
        `${username} joined with your referral code! You earned +${referralBonusGens} daily generations and +${referralPoints} points.`
      );
    }

    db.prepare(
      `INSERT INTO notifications (audience, user_id, title, message, severity)
       VALUES ('user', ?, 'Welcome to Crunchyroll Hub', ?, 'info')`
    ).run(createdUserId, `Your unique Member ID is ${publicId}. Claim your daily reward bonus to boost your quota.`);
  });
  tx();

  const { rawToken, csrfToken } = createUserSession(createdUserId, ip, req.headers['user-agent'] || '');
  setSessionCookie(res, req, USER_COOKIE_NAME, rawToken, 7 * 24 * 60 * 60);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(createdUserId) as AuthUser;
  logActivity({
    actorType: 'user',
    actorId: createdUserId,
    actorLabel: `${username} (${publicId})`,
    action: 'USER_REGISTERED',
    entityType: 'user',
    entityId: publicId,
    details: referrerId ? `Referred by user #${referrerId}` : 'Direct registration',
    ipAddress: ip,
  });

  res.status(201).json({
    user: serializeUser(user),
    sessionToken: rawToken,
    csrfToken,
  });
});

router.post('/auth/login', authLimiter, (req, res) => {
  const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const ip = getClientIp(req);

  if (!identifier || !password) {
    res.status(400).json({ error: 'Please enter your email/username and password.' });
    return;
  }

  const recentFails = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM login_attempts
         WHERE scope = 'user' AND ip_address = ? AND succeeded = 0
         AND datetime(created_at) >= datetime('now', '-15 minutes')`
      )
      .get(ip) as { c: number }
  ).c;

  if (recentFails >= 8) {
    res.status(429).json({ error: 'Too many failed login attempts. Please wait 15 minutes.' });
    return;
  }

  const user = db
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?)')
    .get(identifier, identifier) as (AuthUser & { password_hash: string }) | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    db.prepare(
      'INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES (?, ?, ?, 0)'
    ).run('user', identifier.slice(0, 100), ip);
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

  db.prepare(
    'INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES (?, ?, ?, 1)'
  ).run('user', identifier.slice(0, 100), ip);

  resetUserDailyCounterIfNeeded(user.id);
  const refreshed = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as AuthUser;
  const { rawToken, csrfToken } = createUserSession(user.id, ip, req.headers['user-agent'] || '');
  setSessionCookie(res, req, USER_COOKIE_NAME, rawToken, 7 * 24 * 60 * 60);

  db.prepare("UPDATE users SET last_active_at = datetime('now') WHERE id = ?").run(user.id);
  logActivity({
    actorType: 'user',
    actorId: user.id,
    actorLabel: `${user.username} (${user.public_id})`,
    action: 'USER_LOGIN',
    entityType: 'user',
    entityId: user.public_id,
    ipAddress: ip,
  });

  res.json({
    user: serializeUser(refreshed),
    sessionToken: rawToken,
    csrfToken,
  });
});

router.post('/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization;
  const cookies = parseCookies(req.headers.cookie);
  const raw =
    (typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null) ||
    (typeof req.headers['x-user-token'] === 'string' ? req.headers['x-user-token'].trim() : null) ||
    cookies[USER_COOKIE_NAME] ||
    null;
  if (raw) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ? AND principal_type = 'user'").run(hashToken(raw));
  }
  clearSessionCookie(res, req, USER_COOKIE_NAME);
  res.json({ ok: true });
});

router.get('/auth/me', requireUser, (req, res) => {
  res.json({
    user: serializeUser(req.user!),
    csrfToken: req.userSession!.csrf_token,
  });
});

router.patch('/user/profile', requireUser, (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  if (!/^[a-zA-Z0-9_.-]{3,28}$/.test(username)) {
    res.status(400).json({ error: 'Username must be 3–28 characters (letters, numbers, _, ., -).' });
    return;
  }
  const taken = db
    .prepare('SELECT id FROM users WHERE lower(username) = lower(?) AND id != ?')
    .get(username, req.user!.id);
  if (taken) {
    res.status(409).json({ error: 'That username is already in use.' });
    return;
  }
  db.prepare("UPDATE users SET username = ?, last_active_at = datetime('now') WHERE id = ?").run(
    username,
    req.user!.id
  );
  logActivity({
    actorType: 'user',
    actorId: req.user!.id,
    actorLabel: `${username} (${req.user!.public_id})`,
    action: 'PROFILE_UPDATED',
    entityType: 'user',
    entityId: req.user!.public_id,
    details: `Changed username to ${username}`,
    ipAddress: getClientIp(req),
  });
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as AuthUser;
  res.json({ user: serializeUser(updated) });
});

router.post('/user/daily-reward', requireUser, (req, res) => {
  const user = req.user!;
  const today = todayDateString();
  if (user.last_daily_reward_date === today) {
    res.status(409).json({ error: 'You have already claimed today’s daily reward. Come back tomorrow!' });
    return;
  }

  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const newStreak = user.last_daily_reward_date === yesterday ? user.streak_days + 1 : 1;
  const bonusGens = Math.max(1, parseInt(getSetting('daily_reward_bonus_gens', '1'), 10) || 1);
  const basePoints = Math.max(5, parseInt(getSetting('daily_reward_points', '25'), 10) || 25);
  const pointsAwarded = basePoints + Math.min(50, (newStreak - 1) * 5);

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO daily_rewards (user_id, claim_date, bonus_generations, points_awarded, streak_day)
       VALUES (?, ?, ?, ?, ?)`
    ).run(user.id, today, bonusGens, pointsAwarded, newStreak);

    db.prepare(
      `UPDATE users
       SET bonus_daily_limit = bonus_daily_limit + ?,
           reward_points = reward_points + ?,
           streak_days = ?,
           last_daily_reward_date = ?
       WHERE id = ?`
    ).run(bonusGens, pointsAwarded, newStreak, today, user.id);

    db.prepare(
      `INSERT INTO notifications (audience, user_id, title, message, severity)
       VALUES ('user', ?, 'Daily Reward Claimed', ?, 'success')`
    ).run(user.id, `Day ${newStreak} streak! Added +${bonusGens} daily generation and +${pointsAwarded} points.`);
  });
  tx();

  logActivity({
    actorType: 'user',
    actorId: user.id,
    actorLabel: `${user.username} (${user.public_id})`,
    action: 'DAILY_REWARD_CLAIMED',
    entityType: 'user',
    entityId: user.public_id,
    details: `Streak day ${newStreak}, +${bonusGens} gens, +${pointsAwarded} pts`,
    ipAddress: getClientIp(req),
  });

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as AuthUser;
  res.json({
    reward: { bonusGens, pointsAwarded, streakDay: newStreak },
    user: serializeUser(updated),
  });
});

router.get('/user/referrals', requireUser, (req, res) => {
  const rows = db
    .prepare(
      `SELECT r.id, r.bonus_awarded, r.points_awarded, r.created_at,
              u.public_id as referred_public_id, u.username as referred_username
       FROM referrals r
       JOIN users u ON u.id = r.referred_user_id
       WHERE r.referrer_user_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(req.user!.id);
  res.json({
    referralCode: req.user!.referral_code,
    referrals: rows,
  });
});

router.get('/user/notifications', requireUser, (req, res) => {
  const rows = db
    .prepare(
      `SELECT id, title, message, severity, is_read, audience, created_at
       FROM notifications
       WHERE (audience = 'user' AND user_id = ?) OR audience = 'all_users'
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all(req.user!.id);
  res.json({ notifications: rows });
});

router.post('/user/notifications/read-all', requireUser, (req, res) => {
  db.prepare("UPDATE notifications SET is_read = 1 WHERE audience = 'user' AND user_id = ?").run(req.user!.id);
  res.json({ ok: true });
});

router.get('/user/generations', requireUser, (req, res) => {
  const rows = db
    .prepare(
      `SELECT public_id, reward_title, category_name, code_snapshot, redeem_instructions, created_at
       FROM generation_history
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all(req.user!.id);
  res.json({ generations: rows });
});

router.get('/user/redemptions', requireUser, (req, res) => {
  const rows = db
    .prepare(
      `SELECT public_id, title, code_snapshot, usage_type, created_at
       FROM redemption_history
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all(req.user!.id);
  res.json({ redemptions: rows });
});

router.get('/user/copy-history', requireUser, (req, res) => {
  const rows = db
    .prepare(
      `SELECT id, source_type, label, code_preview, created_at
       FROM copy_history
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all(req.user!.id);
  res.json({ history: rows });
});

router.post('/user/copy-history', requireUser, (req, res) => {
  const sourceType = req.body?.sourceType;
  const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 100) : '';
  const codePreview = typeof req.body?.codePreview === 'string' ? req.body.codePreview.trim().slice(0, 80) : '';
  if (!['generation', 'redeem', 'referral'].includes(sourceType) || !label || !codePreview) {
    res.status(400).json({ error: 'Invalid copy event payload.' });
    return;
  }
  db.prepare(
    'INSERT INTO copy_history (user_id, source_type, label, code_preview) VALUES (?, ?, ?, ?)'
  ).run(req.user!.id, sourceType, label, codePreview);
  res.json({ ok: true });
});

// Safe metadata browsing/search for rewards (NEVER exposes secret codes!)
router.get('/rewards/browse', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const categorySlug = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';

  const rows = db
    .prepare(
      `SELECT r.public_id, r.title, r.description, r.redeem_instructions, r.usage_type,
              r.max_uses, r.used_count, r.expires_at, r.created_at,
              c.name as category_name, c.slug as category_slug
       FROM rewards r
       LEFT JOIN reward_categories c ON c.id = r.category_id
       WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses
       ORDER BY r.created_at DESC`
    )
    .all() as Array<{
    public_id: string;
    title: string;
    description: string | null;
    redeem_instructions: string | null;
    usage_type: string;
    max_uses: number;
    used_count: number;
    expires_at: string | null;
    created_at: string;
    category_name: string | null;
    category_slug: string | null;
  }>;

  const filtered = rows
    .filter((r) => !isExpiredDate(r.expires_at))
    .filter((r) => {
      if (categorySlug && categorySlug !== 'all' && (r.category_slug || 'general') !== categorySlug) {
        return false;
      }
      if (q) {
        const hay = `${r.title} ${r.description || ''} ${r.category_name || ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    })
    .map((r) => ({
      id: r.public_id,
      title: r.title,
      description: r.description,
      redeemInstructions: r.redeem_instructions,
      usageType: r.usage_type,
      remainingUses: Math.max(0, r.max_uses - r.used_count),
      categoryName: r.category_name || 'General',
      categorySlug: r.category_slug || 'general',
      expiresAt: r.expires_at,
      createdAt: r.created_at,
    }));

  res.json({ rewards: filtered });
});

export default router;
