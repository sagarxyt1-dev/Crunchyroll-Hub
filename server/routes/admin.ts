import { Router } from 'express';
import {
  cleanupExpiredCodes,
  db,
  getAvailableRewardCount,
  getSetting,
  getSettingsMap,
  logActivity,
  logError,
  setSetting,
} from '../db.ts';
import {
  ADMIN_COOKIE_NAME,
  createRateLimiter,
  requireAdmin,
  requireAdminRole,
  type AuthAdmin,
} from '../middleware.ts';
import {
  clearSessionCookie,
  generatePublicId,
  generateToken,
  getClientIp,
  getEnvAdminConfig,
  hashPassword,
  hashToken,
  isExpiredDate,
  isSafeHttpOrRelativeUrl,
  parseCookies,
  parseCsvLines,
  safeCompareStrings,
  sanitizeCsvCell,
  setSessionCookie,
  verifyPassword,
} from '../security.ts';

const router = Router();
const adminAuthLimiter = createRateLimiter('admin-auth', 15, 15 * 60 * 1000);

function serializeAdmin(a: AuthAdmin) {
  return {
    id: a.id,
    publicId: a.public_id,
    username: a.username,
    email: a.email,
    role: a.role,
    isActive: Boolean(a.is_active),
    createdAt: a.created_at,
    lastLoginAt: a.last_login_at,
  };
}

function createAdminSession(adminId: number, ip: string, userAgent: string) {
  const rawToken = generateToken(32);
  const csrfToken = generateToken(24);
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(); // 12-hour admin session expiry
  db.prepare(
    `INSERT INTO sessions (token_hash, csrf_token, principal_type, principal_id, ip_address, user_agent, expires_at)
     VALUES (?, ?, 'admin', ?, ?, ?, ?)`
  ).run(hashToken(rawToken), csrfToken, adminId, ip, userAgent.slice(0, 240), expiresAt);
  return { rawToken, csrfToken, expiresAt };
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

// -----------------------------------------------------------------------------
// ADMIN AUTHENTICATION & FIRST-RUN SETUP
// -----------------------------------------------------------------------------

router.get('/auth/status', (_req, res) => {
  const envCfg = getEnvAdminConfig();
  const adminCount = (db.prepare('SELECT COUNT(*) as c FROM admins').get() as { c: number }).c;
  res.json({
    needsSetup: adminCount === 0 && !envCfg.configured,
    envPasscodeConfigured: envCfg.configured,
    hasAdmins: adminCount > 0,
    databaseDriver: 'sqlite',
    databaseConfigured: true,
  });
});

router.post('/auth/setup', adminAuthLimiter, (req, res) => {
  const envCfg = getEnvAdminConfig();
  if (envCfg.configured) {
    res.status(403).json({
      error: 'Administrator credentials are configured via server environment variables. Please sign in directly.',
    });
    return;
  }

  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
    res.status(400).json({ error: 'Username must be 3–32 characters (letters, numbers, _, ., -).' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please provide a valid administrator email address.' });
    return;
  }
  if (password.length < 10 || password.length > 128) {
    res.status(400).json({ error: 'Administrator password must be at least 10 characters long.' });
    return;
  }

  let createdAdminId = 0;
  let alreadyClaimed = false;

  const setupTx = db.transaction(() => {
    const count = (db.prepare('SELECT COUNT(*) as c FROM admins').get() as { c: number }).c;
    if (count > 0) {
      alreadyClaimed = true;
      return;
    }
    const publicId = generatePublicId('ADM');
    const hash = hashPassword(password);
    const info = db
      .prepare(
        `INSERT INTO admins (public_id, username, email, password_hash, role, is_active, last_login_at)
         VALUES (?, ?, ?, ?, 'super_admin', 1, datetime('now'))`
      )
      .run(publicId, username, email, hash);
    createdAdminId = Number(info.lastInsertRowid);
  });
  setupTx();

  if (alreadyClaimed) {
    res.status(409).json({ error: 'Initial administrator account has already been claimed.' });
    return;
  }

  const ip = getClientIp(req);
  const { rawToken, csrfToken, expiresAt } = createAdminSession(createdAdminId, ip, req.headers['user-agent'] || '');
  setSessionCookie(res, req, ADMIN_COOKIE_NAME, rawToken, 12 * 60 * 60);

  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(createdAdminId) as AuthAdmin;
  logActivity({
    actorType: 'admin',
    actorId: admin.id,
    actorLabel: `${admin.username} (${admin.public_id})`,
    action: 'INITIAL_ADMIN_SETUP',
    entityType: 'admin',
    entityId: admin.public_id,
    details: 'Claimed initial super_admin account',
    ipAddress: ip,
  });

  res.status(201).json({
    admin: serializeAdmin(admin),
    sessionToken: rawToken,
    csrfToken,
    expiresAt,
  });
});

router.post('/auth/login', adminAuthLimiter, (req, res) => {
  const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const ip = getClientIp(req);

  if (!password) {
    res.status(400).json({ error: 'Password is required.' });
    return;
  }

  // Brute-force protection: lock IP after 5 failed admin login attempts in 15 minutes
  const recentFails = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM login_attempts
         WHERE scope = 'admin' AND ip_address = ? AND succeeded = 0
         AND datetime(created_at) >= datetime('now', '-15 minutes')`
      )
      .get(ip) as { c: number }
  ).c;

  if (recentFails >= 5) {
    logActivity({
      actorType: 'system',
      actorLabel: 'Security Guard',
      action: 'ADMIN_LOGIN_LOCKOUT',
      details: `Locked out IP ${ip} after ${recentFails} failed attempts`,
      ipAddress: ip,
    });
    res.status(429).json({
      error: 'Too many failed administrator login attempts. Access is temporarily locked for 15 minutes.',
    });
    return;
  }

  const envCfg = getEnvAdminConfig();

  let authenticatedAdmin: AuthAdmin | null = null;

  // Check environment-configured credentials first (ADMIN_PASSWORD / ADMIN_PASSCODE)
  if (envCfg.configured && safeCompareStrings(password, envCfg.password)) {
    const idLower = identifier.toLowerCase();
    const matchesEnv =
      !idLower ||
      idLower === envCfg.username.toLowerCase() ||
      idLower === envCfg.email ||
      idLower === 'admin';
    if (matchesEnv) {
      let existing = db
        .prepare('SELECT * FROM admins WHERE lower(email) = lower(?) OR lower(username) = lower(?)')
        .get(envCfg.email, envCfg.username) as AuthAdmin | undefined;
      if (!existing) {
        const publicId = generatePublicId('ADM');
        const info = db
          .prepare(
            `INSERT INTO admins (public_id, username, email, password_hash, role, is_active, last_login_at)
             VALUES (?, ?, ?, ?, 'super_admin', 1, datetime('now'))`
          )
          .run(publicId, envCfg.username, envCfg.email, hashPassword(envCfg.password));
        existing = db.prepare('SELECT * FROM admins WHERE id = ?').get(Number(info.lastInsertRowid)) as AuthAdmin;
      } else {
        db.prepare("UPDATE admins SET is_active = 1, role = 'super_admin', last_login_at = datetime('now') WHERE id = ?").run(
          existing.id
        );
      }
      authenticatedAdmin = existing;
    }
  }

  // Otherwise check DB admin accounts
  if (!authenticatedAdmin && identifier) {
    const record = db
      .prepare('SELECT * FROM admins WHERE lower(email) = lower(?) OR lower(username) = lower(?)')
      .get(identifier, identifier) as (AuthAdmin & { password_hash: string }) | undefined;

    if (record && record.is_active && verifyPassword(password, record.password_hash)) {
      db.prepare("UPDATE admins SET last_login_at = datetime('now') WHERE id = ?").run(record.id);
      authenticatedAdmin = record;
    }
  }

  if (!authenticatedAdmin) {
    db.prepare(
      'INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES (?, ?, ?, 0)'
    ).run('admin', identifier.slice(0, 100) || 'empty', ip);
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  db.prepare(
    'INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES (?, ?, ?, 1)'
  ).run('admin', authenticatedAdmin.email, ip);

  const { rawToken, csrfToken, expiresAt } = createAdminSession(
    authenticatedAdmin.id,
    ip,
    req.headers['user-agent'] || ''
  );
  setSessionCookie(res, req, ADMIN_COOKIE_NAME, rawToken, 12 * 60 * 60);

  logActivity({
    actorType: 'admin',
    actorId: authenticatedAdmin.id,
    actorLabel: `${authenticatedAdmin.username} (${authenticatedAdmin.public_id})`,
    action: 'ADMIN_LOGIN',
    entityType: 'admin',
    entityId: authenticatedAdmin.public_id,
    ipAddress: ip,
  });

  res.json({
    admin: serializeAdmin(authenticatedAdmin),
    sessionToken: rawToken,
    csrfToken,
    expiresAt,
  });
});

router.post('/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization;
  const cookies = parseCookies(req.headers.cookie);
  const raw =
    (typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null) ||
    (typeof req.headers['x-admin-token'] === 'string' ? req.headers['x-admin-token'].trim() : null) ||
    cookies[ADMIN_COOKIE_NAME] ||
    null;
  if (raw) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ? AND principal_type = 'admin'").run(hashToken(raw));
  }
  clearSessionCookie(res, req, ADMIN_COOKIE_NAME);
  res.json({ ok: true });
});

// Everything below requires valid admin session + CSRF check
router.use(requireAdmin);

router.get('/auth/me', (req, res) => {
  res.json({
    admin: serializeAdmin(req.admin!),
    csrfToken: req.adminSession!.csrf_token,
    expiresAt: req.adminSession!.expires_at,
  });
});

router.get('/system/status', (_req, res) => {
  const start = Date.now();
  let dbConnected = false;
  let dbError: string | null = null;
  try {
    db.prepare('SELECT 1').get();
    dbConnected = true;
  } catch (err) {
    dbError = err instanceof Error ? err.message : 'Unable to reach SQLite database.';
  }
  const envCfg = getEnvAdminConfig();
  res.json({
    backendStatus: 'operational',
    databaseDriver: 'sqlite',
    databaseStatus: dbConnected ? 'connected' : 'error',
    databaseLatencyMs: Date.now() - start,
    databaseError: dbError,
    authStatus: envCfg.configured ? 'env_provisioned' : 'db_managed',
    environment: process.env.NODE_ENV || 'development',
    envChecks: {
      databaseUrlConfigured: false,
      adminPasswordEnvConfigured: envCfg.configured,
      sessionSecretConfigured: Boolean(process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16),
    },
    checkedAt: new Date().toISOString(),
  });
});

// -----------------------------------------------------------------------------
// ANALYTICS & DASHBOARD OVERVIEW
// -----------------------------------------------------------------------------

router.get('/analytics', (_req, res) => {
  cleanupExpiredCodes();

  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const blockedUsers = (db.prepare('SELECT COUNT(*) as c FROM users WHERE is_blocked = 1').get() as { c: number }).c;
  const totalGenerations = (db.prepare('SELECT COUNT(*) as c FROM generation_history').get() as { c: number }).c;
  const totalRewardRecords = (
    db.prepare('SELECT COUNT(*) as c FROM rewards WHERE is_deleted = 0').get() as { c: number }
  ).c;
  const totalRedemptions = (db.prepare('SELECT COUNT(*) as c FROM redemption_history').get() as { c: number }).c;
  const activeInventory = getAvailableRewardCount();
  const threshold = Math.max(1, parseInt(getSetting('low_stock_threshold', '5'), 10) || 5);

  const dailyGenCount = (
    db
      .prepare("SELECT COUNT(*) as c FROM generation_history WHERE datetime(created_at) >= datetime('now', '-1 day')")
      .get() as { c: number }
  ).c;
  const weeklyGenCount = (
    db
      .prepare("SELECT COUNT(*) as c FROM generation_history WHERE datetime(created_at) >= datetime('now', '-7 days')")
      .get() as { c: number }
  ).c;
  const monthlyGenCount = (
    db
      .prepare("SELECT COUNT(*) as c FROM generation_history WHERE datetime(created_at) >= datetime('now', '-30 days')")
      .get() as { c: number }
  ).c;

  // Build real 14-day activity series from SQLite
  const dailyGenRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
       FROM generation_history
       WHERE datetime(created_at) >= datetime('now', '-13 days')
       GROUP BY day`
    )
    .all() as Array<{ day: string; count: number }>;

  const dailyRedeemRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
       FROM redemption_history
       WHERE datetime(created_at) >= datetime('now', '-13 days')
       GROUP BY day`
    )
    .all() as Array<{ day: string; count: number }>;

  const dailyUserRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
       FROM users
       WHERE datetime(created_at) >= datetime('now', '-13 days')
       GROUP BY day`
    )
    .all() as Array<{ day: string; count: number }>;

  const genMap = new Map(dailyGenRows.map((r) => [r.day, r.count]));
  const redMap = new Map(dailyRedeemRows.map((r) => [r.day, r.count]));
  const usrMap = new Map(dailyUserRows.map((r) => [r.day, r.count]));

  const activitySeries: Array<{ date: string; label: string; generations: number; redemptions: number; users: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    activitySeries.push({
      date: iso,
      label,
      generations: genMap.get(iso) || 0,
      redemptions: redMap.get(iso) || 0,
      users: usrMap.get(iso) || 0,
    });
  }

  // Reward stock & usage by category
  const categoryStats = db
    .prepare(
      `SELECT c.name,
              COUNT(r.id) as entries,
              COALESCE(SUM(CASE WHEN r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses THEN (r.max_uses - r.used_count) ELSE 0 END), 0) as available,
              COALESCE(SUM(r.used_count), 0) as used
       FROM reward_categories c
       LEFT JOIN rewards r ON r.category_id = c.id AND r.is_deleted = 0
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`
    )
    .all();

  const recentActivity = db
    .prepare(
      `SELECT id, actor_type, actor_label, action, entity_type, entity_id, details, created_at
       FROM activity_logs
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all();

  const adminAlerts = db
    .prepare(
      `SELECT id, title, message, severity, is_read, created_at
       FROM notifications
       WHERE audience = 'admin'
       ORDER BY created_at DESC
       LIMIT 15`
    )
    .all();

  const activeRewardRecords = (
    db.prepare('SELECT COUNT(*) as c FROM rewards WHERE is_deleted = 0 AND is_enabled = 1').get() as { c: number }
  ).c;
  const disabledRewardRecords = (
    db.prepare('SELECT COUNT(*) as c FROM rewards WHERE is_deleted = 0 AND is_enabled = 0').get() as { c: number }
  ).c;
  const recentAdminActions = db
    .prepare(
      `SELECT id, actor_type, actor_label, action, entity_type, entity_id, details, created_at
       FROM activity_logs
       WHERE actor_type = 'admin'
       ORDER BY created_at DESC
       LIMIT 12`
    )
    .all();

  res.json({
    totals: {
      totalUsers,
      blockedUsers,
      totalGenerations,
      totalRewardRecords,
      activeRewardRecords,
      disabledRewardRecords,
      totalRedemptions,
      activeInventory,
      dailyGenCount,
      weeklyGenCount,
      monthlyGenCount,
      lowStockThreshold: threshold,
      isLowStock: activeInventory <= threshold,
    },
    activitySeries,
    categoryStats,
    recentActivity,
    recentAdminActions,
    adminAlerts,
  });
});

router.post('/alerts/read-all', (_req, res) => {
  db.prepare("UPDATE notifications SET is_read = 1 WHERE audience = 'admin'").run();
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// CATEGORIES CRUD
// -----------------------------------------------------------------------------

router.get('/categories', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, COUNT(CASE WHEN r.is_deleted = 0 THEN r.id END) as reward_count
       FROM reward_categories c
       LEFT JOIN rewards r ON r.category_id = c.id
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`
    )
    .all();
  res.json({ categories: rows });
});

router.post('/categories', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const sortOrder = Number.isFinite(Number(req.body?.sortOrder)) ? Number(req.body.sortOrder) : 0;
  if (!name || name.length > 60) {
    res.status(400).json({ error: 'Category name is required (max 60 characters).' });
    return;
  }
  const slug = slugify(name);
  const exists = db
    .prepare('SELECT id FROM reward_categories WHERE lower(name) = lower(?) OR slug = ?')
    .get(name, slug);
  if (exists) {
    res.status(409).json({ error: 'A category with that name already exists.' });
    return;
  }
  const info = db
    .prepare('INSERT INTO reward_categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)')
    .run(name, slug, description || null, sortOrder);
  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'CATEGORY_CREATED',
    entityType: 'category',
    entityId: String(info.lastInsertRowid),
    details: name,
    ipAddress: getClientIp(req),
  });
  res.status(201).json({ id: Number(info.lastInsertRowid), name, slug, description, sort_order: sortOrder });
});

router.delete('/categories/:id', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid category ID.' });
    return;
  }
  db.prepare('DELETE FROM reward_categories WHERE id = ?').run(id);
  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'CATEGORY_DELETED',
    entityType: 'category',
    entityId: String(id),
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// REWARDS INVENTORY CRUD + BULK + CSV IMPORT/EXPORT + CLEANUP
// -----------------------------------------------------------------------------

router.get('/rewards', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';

  const rows = db
    .prepare(
      `SELECT r.*, c.name as category_name
       FROM rewards r
       LEFT JOIN reward_categories c ON c.id = r.category_id
       WHERE r.is_deleted = 0
       ORDER BY r.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const enriched = rows.map((r): Record<string, unknown> & { is_expired: boolean; is_depleted: boolean; remaining_uses: number } => {
    const expired = isExpiredDate(r.expires_at as string | null);
    const depleted = Number(r.used_count) >= Number(r.max_uses);
    return {
      ...r,
      is_expired: expired,
      is_depleted: depleted,
      remaining_uses: Math.max(0, Number(r.max_uses) - Number(r.used_count)),
    };
  });

  const stats = {
    total: enriched.length,
    active: enriched.filter((r) => Boolean(r.is_enabled) && !r.is_expired && !r.is_depleted).length,
    disabled: enriched.filter((r) => !r.is_enabled).length,
    depleted: enriched.filter((r) => r.is_depleted).length,
    expired: enriched.filter((r) => r.is_expired).length,
  };

  const filtered = enriched.filter((r) => {
    if (status === 'available' && (!r.is_enabled || r.is_expired || r.is_depleted)) return false;
    if (status === 'disabled' && Boolean(r.is_enabled)) return false;
    if (status === 'depleted' && !r.is_depleted) return false;
    if (status === 'expired' && !r.is_expired) return false;
    if (q) {
      const hay = `${String(r.title || '')} ${String(r.code || '')} ${String(r.category_name || '')} ${String(r.public_id || '')}`.toLowerCase();
      return hay.includes(q);
    }
    return true;
  });

  res.json({ rewards: filtered, stats });
});

router.post('/rewards', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const redeemInstructions =
    typeof req.body?.redeemInstructions === 'string' ? req.body.redeemInstructions.trim() : '';
  const categoryId = req.body?.categoryId ? parseInt(String(req.body.categoryId), 10) : null;
  const usageType = req.body?.usageType === 'reusable' ? 'reusable' : 'single_use';
  const maxUses =
    usageType === 'single_use'
      ? 1
      : Math.max(1, Math.min(100000, parseInt(String(req.body?.maxUses || 10), 10) || 10));
  const expiresAt = typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
  const isEnabled = req.body?.isEnabled === false ? 0 : 1;

  if (!title || !code) {
    res.status(400).json({ error: 'Reward title and authorized code are required.' });
    return;
  }

  const dup = db.prepare('SELECT id, is_deleted FROM rewards WHERE lower(code) = lower(?)').get(code) as
    | { id: number; is_deleted: number }
    | undefined;
  if (dup) {
    res.status(409).json({
      error: dup.is_deleted
        ? 'This code already existed in archived records (duplicate detected).'
        : 'Duplicate reward code detected. That code is already in inventory.',
    });
    return;
  }

  const publicId = generatePublicId('RWD');
  db.prepare(
    `INSERT INTO rewards (public_id, title, description, category_id, code, redeem_instructions, usage_type, max_uses, is_enabled, expires_at, created_by_admin_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    publicId,
    title,
    description || null,
    Number.isFinite(categoryId) ? categoryId : null,
    code,
    redeemInstructions || null,
    usageType,
    maxUses,
    isEnabled,
    expiresAt,
    req.admin!.id
  );

  // Auto-resolve low-stock admin alerts if inventory is healthy again
  if (getAvailableRewardCount() > (parseInt(getSetting('low_stock_threshold', '5'), 10) || 5)) {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE audience = 'admin' AND title = 'Low Inventory Alert'").run();
  }

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'REWARD_ADDED',
    entityType: 'reward',
    entityId: publicId,
    details: `Added "${title}" (${usageType}, max ${maxUses})`,
    ipAddress: getClientIp(req),
  });

  res.status(201).json({ publicId });
});

router.patch('/rewards/:id', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM rewards WHERE id = ? AND is_deleted = 0').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Reward not found.' });
    return;
  }

  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : String(existing.title);
  const description =
    req.body?.description !== undefined ? String(req.body.description || '').trim() || null : existing.description;
  const redeemInstructions =
    req.body?.redeemInstructions !== undefined
      ? String(req.body.redeemInstructions || '').trim() || null
      : existing.redeem_instructions;
  const categoryId =
    req.body?.categoryId !== undefined
      ? req.body.categoryId
        ? parseInt(String(req.body.categoryId), 10)
        : null
      : existing.category_id;
  const usageType = req.body?.usageType === 'reusable' ? 'reusable' : req.body?.usageType === 'single_use' ? 'single_use' : existing.usage_type;
  const maxUses =
    usageType === 'single_use'
      ? 1
      : req.body?.maxUses !== undefined
      ? Math.max(1, parseInt(String(req.body.maxUses), 10) || 1)
      : Number(existing.max_uses);
  const isEnabled = req.body?.isEnabled !== undefined ? (req.body.isEnabled ? 1 : 0) : Number(existing.is_enabled);
  const expiresAt =
    req.body?.expiresAt !== undefined
      ? String(req.body.expiresAt || '').trim() || null
      : existing.expires_at;

  db.prepare(
    `UPDATE rewards
     SET title = ?, description = ?, category_id = ?, redeem_instructions = ?,
         usage_type = ?, max_uses = ?, is_enabled = ?, expires_at = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(title, description, categoryId, redeemInstructions, usageType, maxUses, isEnabled, expiresAt, id);

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'REWARD_UPDATED',
    entityType: 'reward',
    entityId: String(existing.public_id),
    details: `Updated "${title}" (enabled=${isEnabled})`,
    ipAddress: getClientIp(req),
  });

  res.json({ ok: true });
});

router.delete('/rewards/:id', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT public_id, title FROM rewards WHERE id = ?').get(id) as
    | { public_id: string; title: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Reward not found.' });
    return;
  }
  db.prepare("UPDATE rewards SET is_deleted = 1, is_enabled = 0, updated_at = datetime('now') WHERE id = ?").run(id);
  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'REWARD_DELETED',
    entityType: 'reward',
    entityId: existing.public_id,
    details: `Soft-deleted "${existing.title}"`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

router.post('/rewards/bulk', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const redeemInstructions =
    typeof req.body?.redeemInstructions === 'string' ? req.body.redeemInstructions.trim() : '';
  const categoryId = req.body?.categoryId ? parseInt(String(req.body.categoryId), 10) : null;
  const usageType = req.body?.usageType === 'reusable' ? 'reusable' : 'single_use';
  const maxUses = usageType === 'single_use' ? 1 : Math.max(1, parseInt(String(req.body?.maxUses || 10), 10) || 10);
  const expiresAt = typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
  const rawCodes = typeof req.body?.codesText === 'string' ? req.body.codesText : '';

  const lines = rawCodes
    .split(/\r?\n/)
    .map((l: string) => l.trim())
    .filter((l: string) => l.length > 0);

  if (!title || lines.length === 0) {
    res.status(400).json({ error: 'Provide a reward title and at least one code per line.' });
    return;
  }

  let added = 0;
  const duplicates: string[] = [];
  const seenInBatch = new Set<string>();
  const checkDup = db.prepare('SELECT id FROM rewards WHERE lower(code) = lower(?)');
  const insert = db.prepare(
    `INSERT INTO rewards (public_id, title, description, category_id, code, redeem_instructions, usage_type, max_uses, is_enabled, expires_at, created_by_admin_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );

  const tx = db.transaction(() => {
    for (const code of lines.slice(0, 1000)) {
      const lower = code.toLowerCase();
      if (seenInBatch.has(lower) || checkDup.get(code)) {
        duplicates.push(code);
        continue;
      }
      seenInBatch.add(lower);
      insert.run(
        generatePublicId('RWD'),
        title,
        description || null,
        Number.isFinite(categoryId) ? categoryId : null,
        code,
        redeemInstructions || null,
        usageType,
        maxUses,
        expiresAt,
        req.admin!.id
      );
      added++;
    }
  });
  tx();

  if (added > 0 && getAvailableRewardCount() > (parseInt(getSetting('low_stock_threshold', '5'), 10) || 5)) {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE audience = 'admin' AND title = 'Low Inventory Alert'").run();
  }

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'REWARDS_BULK_ADDED',
    entityType: 'reward',
    details: `Imported ${added} codes for "${title}", skipped ${duplicates.length} duplicates`,
    ipAddress: getClientIp(req),
  });

  res.json({ added, skippedDuplicates: duplicates.length, duplicates: duplicates.slice(0, 20) });
});

router.post('/rewards/import-csv', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
  if (!csvText.trim()) {
    res.status(400).json({ error: 'CSV content is empty.' });
    return;
  }

  const rows = parseCsvLines(csvText);
  if (rows.length < 2) {
    res.status(400).json({ error: 'CSV must include a header row and at least one data row.' });
    return;
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const idx = (name: string) => headers.indexOf(name);
  const titleIdx = idx('title');
  const codeIdx = idx('code');
  if (titleIdx === -1 || codeIdx === -1) {
    res.status(400).json({ error: 'CSV header must include at least "title" and "code" columns.' });
    return;
  }

  const catIdx = idx('category');
  const descIdx = idx('description');
  const instrIdx = idx('instructions');
  const typeIdx = idx('usage_type');
  const maxIdx = idx('max_uses');
  const expIdx = idx('expires_at');

  const findCat = db.prepare('SELECT id FROM reward_categories WHERE lower(name) = lower(?) OR slug = ?');
  const checkDup = db.prepare('SELECT id FROM rewards WHERE lower(code) = lower(?)');
  const insert = db.prepare(
    `INSERT INTO rewards (public_id, title, description, category_id, code, redeem_instructions, usage_type, max_uses, is_enabled, expires_at, created_by_admin_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );

  let added = 0;
  let skipped = 0;

  const tx = db.transaction(() => {
    for (let i = 1; i < Math.min(rows.length, 2001); i++) {
      const r = rows[i];
      const title = (r[titleIdx] || '').trim();
      const code = (r[codeIdx] || '').trim();
      if (!title || !code || checkDup.get(code)) {
        skipped++;
        continue;
      }
      const catName = catIdx >= 0 ? (r[catIdx] || '').trim() : '';
      let catId: number | null = null;
      if (catName) {
        const c = findCat.get(catName, slugify(catName)) as { id: number } | undefined;
        if (c) catId = c.id;
      }
      const usageType = typeIdx >= 0 && r[typeIdx]?.toLowerCase() === 'reusable' ? 'reusable' : 'single_use';
      const maxUses =
        usageType === 'single_use'
          ? 1
          : Math.max(1, parseInt(maxIdx >= 0 ? r[maxIdx] || '10' : '10', 10) || 10);
      const expiresAt = expIdx >= 0 && r[expIdx]?.trim() ? r[expIdx].trim() : null;

      insert.run(
        generatePublicId('RWD'),
        title,
        descIdx >= 0 ? r[descIdx] || null : null,
        catId,
        code,
        instrIdx >= 0 ? r[instrIdx] || null : null,
        usageType,
        maxUses,
        expiresAt,
        req.admin!.id
      );
      added++;
    }
  });
  tx();

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'REWARDS_CSV_IMPORTED',
    details: `Imported ${added} rows, skipped ${skipped}`,
    ipAddress: getClientIp(req),
  });

  res.json({ added, skipped });
});

router.get('/rewards/export-csv', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const rows = db
    .prepare(
      `SELECT r.public_id, r.title, c.name as category, r.code, r.description,
              r.redeem_instructions, r.usage_type, r.max_uses, r.used_count,
              r.is_enabled, r.expires_at, r.created_at
       FROM rewards r
       LEFT JOIN reward_categories c ON c.id = r.category_id
       WHERE r.is_deleted = 0
       ORDER BY r.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const header = [
    'public_id',
    'title',
    'category',
    'code',
    'description',
    'instructions',
    'usage_type',
    'max_uses',
    'used_count',
    'is_enabled',
    'expires_at',
    'created_at',
  ];
  const lines = [
    header.join(','),
    ...rows.map((r) =>
      [
        r.public_id,
        r.title,
        r.category || '',
        r.code,
        r.description || '',
        r.redeem_instructions || '',
        r.usage_type,
        r.max_uses,
        r.used_count,
        r.is_enabled ? 'true' : 'false',
        r.expires_at || '',
        r.created_at,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    ),
  ];

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'REWARDS_CSV_EXPORTED',
    details: `Exported ${rows.length} inventory records`,
    ipAddress: getClientIp(req),
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="crunchyroll-hub-inventory.csv"');
  res.send(lines.join('\n'));
});

router.post('/rewards/cleanup-expired', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const result = cleanupExpiredCodes();
  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'EXPIRED_CODES_CLEANED',
    details: `Disabled ${result.rewardsDisabled} reward codes and ${result.redeemsDisabled} redeem codes`,
    ipAddress: getClientIp(req),
  });
  res.json(result);
});

// -----------------------------------------------------------------------------
// PROMOTIONAL REDEEM CODES CRUD + BULK + HISTORY
// -----------------------------------------------------------------------------

router.get('/redeem-codes', (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM redeem_codes WHERE is_deleted = 0 ORDER BY created_at DESC')
    .all() as Array<Record<string, unknown>>;
  res.json({
    codes: rows.map((r) => ({
      ...r,
      is_expired: isExpiredDate(r.expires_at as string | null),
      remaining_claims: Math.max(0, Number(r.max_claims) - Number(r.claim_count)),
    })),
    sectionEnabled: getSetting('redeem_section_enabled', 'true') !== 'false',
  });
});

router.post('/redeem-codes', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const redeemInstructions =
    typeof req.body?.redeemInstructions === 'string' ? req.body.redeemInstructions.trim() : '';
  const usageType = req.body?.usageType === 'single_use' ? 'single_use' : 'reusable';
  const maxClaims =
    usageType === 'single_use' ? 1 : Math.max(1, parseInt(String(req.body?.maxClaims || 100), 10) || 100);
  const expiresAt = typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;

  if (!title || !code) {
    res.status(400).json({ error: 'Title and promotional code are required.' });
    return;
  }

  const dup = db.prepare('SELECT id FROM redeem_codes WHERE lower(code) = lower(?)').get(code);
  if (dup) {
    res.status(409).json({ error: 'Duplicate promotional code detected.' });
    return;
  }

  const publicId = generatePublicId('PRM');
  db.prepare(
    `INSERT INTO redeem_codes (public_id, title, description, code, redeem_instructions, usage_type, max_claims, is_enabled, expires_at, created_by_admin_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).run(
    publicId,
    title,
    description || null,
    code,
    redeemInstructions || null,
    usageType,
    maxClaims,
    expiresAt,
    req.admin!.id
  );

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'REDEEM_CODE_ADDED',
    entityType: 'redeem_code',
    entityId: publicId,
    details: `Added promo "${title}" (${usageType})`,
    ipAddress: getClientIp(req),
  });
  res.status(201).json({ publicId });
});

router.post('/redeem-codes/bulk', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const redeemInstructions =
    typeof req.body?.redeemInstructions === 'string' ? req.body.redeemInstructions.trim() : '';
  const usageType = req.body?.usageType === 'single_use' ? 'single_use' : 'reusable';
  const maxClaims =
    usageType === 'single_use' ? 1 : Math.max(1, parseInt(String(req.body?.maxClaims || 100), 10) || 100);
  const expiresAt = typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
  const rawCodes = typeof req.body?.codesText === 'string' ? req.body.codesText : '';
  const lines = rawCodes
    .split(/\r?\n/)
    .map((l: string) => l.trim())
    .filter(Boolean);

  if (!title || lines.length === 0) {
    res.status(400).json({ error: 'Provide a title and at least one promotional code.' });
    return;
  }

  let added = 0;
  let skipped = 0;
  const checkDup = db.prepare('SELECT id FROM redeem_codes WHERE lower(code) = lower(?)');
  const insert = db.prepare(
    `INSERT INTO redeem_codes (public_id, title, description, code, redeem_instructions, usage_type, max_claims, is_enabled, expires_at, created_by_admin_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );

  const tx = db.transaction(() => {
    for (const code of lines.slice(0, 500)) {
      if (checkDup.get(code)) {
        skipped++;
        continue;
      }
      insert.run(
        generatePublicId('PRM'),
        title,
        description || null,
        code,
        redeemInstructions || null,
        usageType,
        maxClaims,
        expiresAt,
        req.admin!.id
      );
      added++;
    }
  });
  tx();

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'REDEEM_BULK_ADDED',
    details: `Added ${added} promo codes, skipped ${skipped} duplicates`,
    ipAddress: getClientIp(req),
  });
  res.json({ added, skipped });
});

router.patch('/redeem-codes/:id', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM redeem_codes WHERE id = ? AND is_deleted = 0').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Promotional code not found.' });
    return;
  }

  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : String(existing.title);
  const description =
    req.body?.description !== undefined ? String(req.body.description || '').trim() || null : existing.description;
  const redeemInstructions =
    req.body?.redeemInstructions !== undefined
      ? String(req.body.redeemInstructions || '').trim() || null
      : existing.redeem_instructions;
  const usageType =
    req.body?.usageType === 'single_use'
      ? 'single_use'
      : req.body?.usageType === 'reusable'
      ? 'reusable'
      : existing.usage_type;
  const maxClaims =
    usageType === 'single_use'
      ? 1
      : req.body?.maxClaims !== undefined
      ? Math.max(1, parseInt(String(req.body.maxClaims), 10) || 1)
      : Number(existing.max_claims);
  const isEnabled = req.body?.isEnabled !== undefined ? (req.body.isEnabled ? 1 : 0) : Number(existing.is_enabled);
  const expiresAt =
    req.body?.expiresAt !== undefined
      ? String(req.body.expiresAt || '').trim() || null
      : existing.expires_at;

  db.prepare(
    `UPDATE redeem_codes
     SET title = ?, description = ?, redeem_instructions = ?, usage_type = ?,
         max_claims = ?, is_enabled = ?, expires_at = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(title, description, redeemInstructions, usageType, maxClaims, isEnabled, expiresAt, id);

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'REDEEM_CODE_UPDATED',
    entityType: 'redeem_code',
    entityId: String(existing.public_id),
    details: `Updated "${title}"`,
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

router.delete('/redeem-codes/:id', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare("UPDATE redeem_codes SET is_deleted = 1, is_enabled = 0, updated_at = datetime('now') WHERE id = ?").run(id);
  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'REDEEM_CODE_DELETED',
    entityType: 'redeem_code',
    entityId: String(id),
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

router.get('/redemption-history', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT rh.public_id, rh.title, rh.code_snapshot, rh.usage_type, rh.created_at,
              u.public_id as user_public_id, u.username
       FROM redemption_history rh
       JOIN users u ON u.id = rh.user_id
       ORDER BY rh.created_at DESC
       LIMIT 200`
    )
    .all();
  res.json({ history: rows });
});

// -----------------------------------------------------------------------------
// USER MANAGEMENT
// -----------------------------------------------------------------------------

router.get('/users', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const defaultLimit = Math.max(0, parseInt(getSetting('default_daily_limit', '5'), 10) || 5);

  const rows = db
    .prepare(
      `SELECT id, public_id, username, email, referral_code, bonus_daily_limit, custom_daily_limit,
              daily_used_count, total_generations, total_redemptions, streak_days, reward_points,
              is_blocked, blocked_reason, created_at, last_active_at
       FROM users
       ORDER BY created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const filtered = rows
    .filter((u) => {
      if (!q) return true;
      const hay = `${u.public_id} ${u.username} ${u.email}`.toLowerCase();
      return hay.includes(q);
    })
    .map((u) => ({
      ...u,
      effective_daily_limit:
        (u.custom_daily_limit !== null ? Number(u.custom_daily_limit) : defaultLimit) + Number(u.bonus_daily_limit || 0),
    }));

  res.json({ users: filtered, defaultDailyLimit: defaultLimit });
});

router.get('/users/:id/activity', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const user = db
    .prepare('SELECT id, public_id, username, email FROM users WHERE id = ?')
    .get(id) as { id: number; public_id: string; username: string; email: string } | undefined;
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const generations = db
    .prepare('SELECT public_id, reward_title, category_name, created_at FROM generation_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(id);
  const redemptions = db
    .prepare('SELECT public_id, title, usage_type, created_at FROM redemption_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(id);
  const logs = db
    .prepare("SELECT action, details, ip_address, created_at FROM activity_logs WHERE actor_type = 'user' AND actor_id = ? ORDER BY created_at DESC LIMIT 30")
    .all(id);
  res.json({ user, generations, redemptions, logs });
});

router.patch('/users/:id', requireAdminRole(['super_admin', 'manager', 'moderator']), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (req.body?.isBlocked !== undefined) {
    const blocked = req.body.isBlocked ? 1 : 0;
    const reason = typeof req.body?.blockedReason === 'string' ? req.body.blockedReason.trim().slice(0, 200) : null;
    db.prepare('UPDATE users SET is_blocked = ?, blocked_reason = ? WHERE id = ?').run(blocked, reason, id);
    if (blocked) {
      db.prepare("DELETE FROM sessions WHERE principal_type = 'user' AND principal_id = ?").run(id);
    }
    logActivity({
      actorType: 'admin',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: blocked ? 'USER_BLOCKED' : 'USER_UNBLOCKED',
      entityType: 'user',
      entityId: String(existing.public_id),
      details: reason || undefined,
      ipAddress: getClientIp(req),
    });
  }

  if (req.body?.customDailyLimit !== undefined) {
    const val =
      req.body.customDailyLimit === null || req.body.customDailyLimit === ''
        ? null
        : Math.max(0, Math.min(1000, parseInt(String(req.body.customDailyLimit), 10) || 0));
    db.prepare('UPDATE users SET custom_daily_limit = ? WHERE id = ?').run(val, id);
    logActivity({
      actorType: 'admin',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'USER_LIMIT_UPDATED',
      entityType: 'user',
      entityId: String(existing.public_id),
      details: `Set custom daily limit to ${val === null ? 'default' : val}`,
      ipAddress: getClientIp(req),
    });
  }

  if (req.body?.resetDailyUsage) {
    db.prepare('UPDATE users SET daily_used_count = 0 WHERE id = ?').run(id);
    logActivity({
      actorType: 'admin',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'USER_LIMIT_RESET',
      entityType: 'user',
      entityId: String(existing.public_id),
      details: 'Reset today usage counter to 0',
      ipAddress: getClientIp(req),
    });
  }

  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// WEBSITE MANAGEMENT (SETTINGS, ANNOUNCEMENTS, FAQS, BROADCAST NOTIFICATIONS)
// -----------------------------------------------------------------------------

router.get('/settings', (_req, res) => {
  res.json({ settings: getSettingsMap() });
});

router.put('/settings', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const allowedKeys = [
    'site_name',
    'site_tagline',
    'logo_url',
    'favicon_url',
    'announcement_banner',
    'support_username',
    'support_url',
    'maintenance_mode',
    'maintenance_message',
    'redeem_section_enabled',
    'generator_animation_ms',
    'default_daily_limit',
    'daily_reward_bonus_gens',
    'daily_reward_points',
    'referral_bonus_gens',
    'referral_points',
    'low_stock_threshold',
    'homepage_sections',
    'terms_content',
    'privacy_content',
  ];

  const payload = req.body?.settings;
  if (!payload || typeof payload !== 'object') {
    res.status(400).json({ error: 'Invalid settings object.' });
    return;
  }

  for (const key of allowedKeys) {
    if (payload[key] === undefined) continue;
    const val = String(payload[key]);
    if (['logo_url', 'favicon_url', 'support_url'].includes(key) && val && !isSafeHttpOrRelativeUrl(val)) {
      res.status(400).json({ error: `Invalid or unsafe URL for ${key}.` });
      return;
    }
    setSetting(key, val);
  }

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'SETTINGS_UPDATED',
    details: Object.keys(payload).filter((k) => allowedKeys.includes(k)).join(', '),
    ipAddress: getClientIp(req),
  });

  res.json({ settings: getSettingsMap() });
});

router.get('/announcements', (_req, res) => {
  res.json({ announcements: db.prepare('SELECT * FROM announcements ORDER BY created_at DESC').all() });
});

router.post('/announcements', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const tone = ['info', 'promo', 'warning'].includes(req.body?.tone) ? req.body.tone : 'info';
  if (!title || !message) {
    res.status(400).json({ error: 'Title and message are required.' });
    return;
  }
  const info = db
    .prepare('INSERT INTO announcements (title, message, tone, is_active) VALUES (?, ?, ?, 1)')
    .run(title, message, tone);
  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'ANNOUNCEMENT_CREATED',
    details: title,
    ipAddress: getClientIp(req),
  });
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

router.delete('/announcements/:id', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  db.prepare('DELETE FROM announcements WHERE id = ?').run(parseInt(req.params.id, 10));
  res.json({ ok: true });
});

router.get('/faqs', (_req, res) => {
  res.json({ faqs: db.prepare('SELECT * FROM faqs ORDER BY sort_order ASC, id ASC').all() });
});

router.post('/faqs', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
  const sortOrder = parseInt(String(req.body?.sortOrder || 0), 10) || 0;
  if (!question || !answer) {
    res.status(400).json({ error: 'Question and answer are required.' });
    return;
  }
  const info = db
    .prepare('INSERT INTO faqs (question, answer, sort_order, is_active) VALUES (?, ?, ?, 1)')
    .run(question, answer, sortOrder);
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

router.delete('/faqs/:id', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  db.prepare('DELETE FROM faqs WHERE id = ?').run(parseInt(req.params.id, 10));
  res.json({ ok: true });
});

router.post('/notifications/broadcast', requireAdminRole(['super_admin', 'manager']), (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const severity = ['info', 'success', 'warning', 'error'].includes(req.body?.severity)
    ? req.body.severity
    : 'info';
  if (!title || !message) {
    res.status(400).json({ error: 'Notification title and message are required.' });
    return;
  }
  db.prepare(
    "INSERT INTO notifications (audience, title, message, severity) VALUES ('all_users', ?, ?, ?)"
  ).run(title, message, severity);
  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'NOTIFICATION_BROADCAST',
    details: title,
    ipAddress: getClientIp(req),
  });
  res.status(201).json({ ok: true });
});

// -----------------------------------------------------------------------------
// SECURITY: PASSWORD CHANGE, ACTIVE SESSIONS, LOGIN ATTEMPTS
// -----------------------------------------------------------------------------

router.post('/security/change-password', (req, res) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!currentPassword || newPassword.length < 10 || newPassword.length > 128) {
    res.status(400).json({ error: 'Provide your current password and a new password (10–128 characters).' });
    return;
  }

  const row = db.prepare('SELECT password_hash FROM admins WHERE id = ?').get(req.admin!.id) as
    | { password_hash: string }
    | undefined;
  const envCfg = getEnvAdminConfig();
  const matchesDb = row ? verifyPassword(currentPassword, row.password_hash) : false;
  const matchesEnv = envCfg.configured && safeCompareStrings(currentPassword, envCfg.password);
  if (!matchesDb && !matchesEnv) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.admin!.id);
  db.prepare("DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = ? AND id != ?").run(
    req.admin!.id,
    req.adminSession!.id
  );
  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'ADMIN_PASSWORD_CHANGED',
    entityType: 'admin',
    entityId: req.admin!.public_id,
    details: 'Updated admin password hash and revoked other sessions',
    ipAddress: getClientIp(req),
  });

  res.json({
    ok: true,
    envOverrideWarning: envCfg.configured
      ? 'Note: ADMIN_PASSWORD/ADMIN_PASSCODE is set in environment variables and still overrides login until updated in your hosting dashboard.'
      : null,
  });
});

router.get('/security/sessions', (req, res) => {
  const rows = db
    .prepare(
      `SELECT id, ip_address, user_agent, expires_at, created_at
       FROM sessions
       WHERE principal_type = 'admin' AND principal_id = ? AND datetime(expires_at) > datetime('now')
       ORDER BY created_at DESC`
    )
    .all(req.admin!.id) as Array<{ id: number; ip_address: string | null; user_agent: string | null; expires_at: string; created_at: string }>;
  res.json({
    sessions: rows.map((s) => ({
      ...s,
      is_current: s.id === req.adminSession!.id,
    })),
  });
});

router.delete('/security/sessions/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare("DELETE FROM sessions WHERE id = ? AND principal_type = 'admin' AND principal_id = ?").run(
    id,
    req.admin!.id
  );
  res.json({ ok: true });
});

router.post('/security/sessions/revoke-others', (req, res) => {
  db.prepare("DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = ? AND id != ?").run(
    req.admin!.id,
    req.adminSession!.id
  );
  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'ADMIN_SESSIONS_REVOKED',
    details: 'Revoked all other active admin sessions',
    ipAddress: getClientIp(req),
  });
  res.json({ ok: true });
});

router.get('/security/attempts', (_req, res) => {
  const rows = db
    .prepare(
      "SELECT id, identifier, ip_address, succeeded, created_at FROM login_attempts WHERE scope = 'admin' ORDER BY created_at DESC LIMIT 50"
    )
    .all();
  res.json({ attempts: rows });
});

// -----------------------------------------------------------------------------
// ROLE-BASED ADMIN MANAGEMENT (super_admin only)
// -----------------------------------------------------------------------------

router.get('/admins', requireAdminRole(['super_admin']), (_req, res) => {
  const rows = db
    .prepare('SELECT id, public_id, username, email, role, is_active, created_at, last_login_at FROM admins ORDER BY created_at ASC')
    .all();
  res.json({ admins: rows });
});

router.post('/admins', requireAdminRole(['super_admin']), (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const role = ['super_admin', 'manager', 'moderator'].includes(req.body?.role) ? req.body.role : 'moderator';

  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10) {
    res.status(400).json({ error: 'Valid username, email, and password (min 10 chars) are required.' });
    return;
  }

  const dup = db.prepare('SELECT id FROM admins WHERE lower(email) = lower(?) OR lower(username) = lower(?)').get(email, username);
  if (dup) {
    res.status(409).json({ error: 'An admin with that username or email already exists.' });
    return;
  }

  const publicId = generatePublicId('ADM');
  db.prepare(
    'INSERT INTO admins (public_id, username, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, 1)'
  ).run(publicId, username, email, hashPassword(password), role);

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'ADMIN_CREATED',
    entityType: 'admin',
    entityId: publicId,
    details: `Created ${role} "${username}"`,
    ipAddress: getClientIp(req),
  });
  res.status(201).json({ publicId });
});

router.delete('/admins/:id', requireAdminRole(['super_admin']), (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.admin!.id) {
    res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
    return;
  }
  db.prepare('DELETE FROM admins WHERE id = ?').run(id);
  db.prepare("DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = ?").run(id);
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// LOGS, AUDIT HISTORY, BACKUP & RESTORE
// -----------------------------------------------------------------------------

router.get('/logs', (req, res) => {
  const actorType = typeof req.query.actorType === 'string' ? req.query.actorType : 'all';
  const rows =
    actorType === 'admin' || actorType === 'user' || actorType === 'system'
      ? db
          .prepare('SELECT * FROM activity_logs WHERE actor_type = ? ORDER BY created_at DESC LIMIT 200')
          .all(actorType)
      : db.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 200').all();
  const errorLogs = db.prepare('SELECT * FROM error_logs ORDER BY created_at DESC LIMIT 100').all();
  res.json({ activityLogs: rows, errorLogs });
});

router.get('/system/backup', requireAdminRole(['super_admin']), (req, res) => {
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    exportedBy: req.admin!.username,
    tables: {
      reward_categories: db.prepare('SELECT * FROM reward_categories').all(),
      rewards: db.prepare('SELECT * FROM rewards').all(),
      redeem_codes: db.prepare('SELECT * FROM redeem_codes').all(),
      announcements: db.prepare('SELECT * FROM announcements').all(),
      faqs: db.prepare('SELECT * FROM faqs').all(),
      settings: db.prepare('SELECT * FROM settings').all(),
      users: db
        .prepare(
          `SELECT id, public_id, username, email, password_hash, referral_code, bonus_daily_limit,
                  custom_daily_limit, daily_used_count, daily_reset_date, total_generations,
                  total_redemptions, streak_days, last_daily_reward_date, reward_points,
                  is_blocked, blocked_reason, created_at, last_active_at
           FROM users`
        )
        .all(),
      generation_history: db.prepare('SELECT * FROM generation_history').all(),
      redemption_history: db.prepare('SELECT * FROM redemption_history').all(),
    },
  };

  logActivity({
    actorType: 'admin',
    actorId: req.admin!.id,
    actorLabel: req.admin!.username,
    action: 'DATABASE_BACKUP_EXPORTED',
    ipAddress: getClientIp(req),
  });

  res.setHeader('Content-Type', 'application/json');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="crunchyroll-hub-backup-${new Date().toISOString().slice(0, 10)}.json"`
  );
  res.send(JSON.stringify(backup, null, 2));
});

router.post('/system/restore', requireAdminRole(['super_admin']), (req, res) => {
  const data = req.body?.backup;
  if (!data || typeof data !== 'object' || !data.tables || typeof data.tables !== 'object') {
    res.status(400).json({ error: 'Invalid backup JSON file format.' });
    return;
  }

  try {
    const t = data.tables as Record<string, Array<Record<string, unknown>>>;
    const tx = db.transaction(() => {
      if (Array.isArray(t.settings)) {
        const up = db.prepare(
          `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
        );
        for (const s of t.settings) {
          if (typeof s.key === 'string' && s.value !== undefined) up.run(s.key, String(s.value));
        }
      }
      if (Array.isArray(t.reward_categories)) {
        const ins = db.prepare(
          'INSERT OR IGNORE INTO reward_categories (id, name, slug, description, sort_order) VALUES (?, ?, ?, ?, ?)'
        );
        for (const c of t.reward_categories) {
          ins.run(c.id, String(c.name), String(c.slug), c.description ?? null, Number(c.sort_order || 0));
        }
      }
      if (Array.isArray(t.rewards)) {
        const ins = db.prepare(
          `INSERT OR IGNORE INTO rewards
           (public_id, title, description, category_id, code, redeem_instructions, usage_type, max_uses, used_count, is_enabled, is_deleted, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const r of t.rewards) {
          ins.run(
            String(r.public_id || generatePublicId('RWD')),
            String(r.title),
            r.description ?? null,
            r.category_id ?? null,
            String(r.code),
            r.redeem_instructions ?? null,
            r.usage_type === 'reusable' ? 'reusable' : 'single_use',
            Math.max(1, Number(r.max_uses || 1)),
            Math.max(0, Number(r.used_count || 0)),
            r.is_enabled ? 1 : 0,
            r.is_deleted ? 1 : 0,
            r.expires_at ?? null
          );
        }
      }
      if (Array.isArray(t.redeem_codes)) {
        const ins = db.prepare(
          `INSERT OR IGNORE INTO redeem_codes
           (public_id, title, description, code, redeem_instructions, usage_type, max_claims, claim_count, is_enabled, is_deleted, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const r of t.redeem_codes) {
          ins.run(
            String(r.public_id || generatePublicId('PRM')),
            String(r.title),
            r.description ?? null,
            String(r.code),
            r.redeem_instructions ?? null,
            r.usage_type === 'single_use' ? 'single_use' : 'reusable',
            Math.max(1, Number(r.max_claims || 1)),
            Math.max(0, Number(r.claim_count || 0)),
            r.is_enabled ? 1 : 0,
            r.is_deleted ? 1 : 0,
            r.expires_at ?? null
          );
        }
      }
      if (Array.isArray(t.announcements)) {
        const ins = db.prepare('INSERT OR IGNORE INTO announcements (id, title, message, tone, is_active) VALUES (?, ?, ?, ?, ?)');
        for (const a of t.announcements) {
          ins.run(a.id, String(a.title), String(a.message), ['info', 'promo', 'warning'].includes(String(a.tone)) ? a.tone : 'info', a.is_active ? 1 : 0);
        }
      }
      if (Array.isArray(t.faqs)) {
        const ins = db.prepare('INSERT OR IGNORE INTO faqs (id, question, answer, sort_order, is_active) VALUES (?, ?, ?, ?, ?)');
        for (const f of t.faqs) {
          ins.run(f.id, String(f.question), String(f.answer), Number(f.sort_order || 0), f.is_active ? 1 : 0);
        }
      }
    });
    tx();

    logActivity({
      actorType: 'admin',
      actorId: req.admin!.id,
      actorLabel: req.admin!.username,
      action: 'DATABASE_RESTORED',
      details: 'Merged backup tables into active SQLite database',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, message: 'Backup restored successfully.' });
  } catch (err) {
    logError('db_restore', err, req.path, req.method);
    res.status(500).json({ error: 'Failed to restore backup. Please verify the file format.' });
  }
});

export default router;
