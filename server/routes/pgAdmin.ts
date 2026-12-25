import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  checkPgHealth,
  ensurePgSchema,
  pgGetSettingsMap,
  pgLogActivity,
  pgLogError,
  pgQuery,
  pgSetSetting,
} from '../pg.ts';
import { ADMIN_COOKIE_NAME, createRateLimiter } from '../http.ts';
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
  verifySameOriginOrHeader,
} from '../security.ts';

interface PgAdminRow {
  id: number;
  public_id: string;
  username: string;
  email: string;
  password_hash?: string;
  role: 'super_admin' | 'manager' | 'moderator';
  is_active: number;
  created_at: string;
  last_login_at: string | null;
}

interface PgSessionRow {
  id: number;
  csrf_token: string;
  principal_id: number;
  expires_at: string;
}

declare global {
  namespace Express {
    interface Request {
      pgAdmin?: PgAdminRow;
      pgAdminSession?: PgSessionRow;
    }
  }
}

const router = Router();
const adminAuthLimiter = createRateLimiter('pg-admin-auth', 15, 15 * 60 * 1000);

function serializeAdmin(a: PgAdminRow) {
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

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function extractAdminToken(req: Request): string | null {
  const custom = req.headers['x-admin-token'];
  if (typeof custom === 'string' && custom.trim().length > 10) return custom.trim();
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const tok = authHeader.slice(7).trim();
    if (tok.length > 10) return tok;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[ADMIN_COOKIE_NAME]) return cookies[ADMIN_COOKIE_NAME];
  return null;
}

function verifyCsrf(req: Request, session: PgSessionRow): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (!verifySameOriginOrHeader(req)) return false;

  const csrfHeader = req.headers['x-csrf-token'];
  if (typeof csrfHeader === 'string' && csrfHeader.length > 0) {
    return safeCompareStrings(csrfHeader, session.csrf_token);
  }
  const hasBearer =
    (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')) ||
    typeof req.headers['x-admin-token'] === 'string';
  return hasBearer && req.headers['x-requested-with'] === 'XMLHttpRequest';
}

async function createAdminSession(adminId: number, ip: string, userAgent: string) {
  const rawToken = generateToken(32);
  const csrfToken = generateToken(24);
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
  await pgQuery(
    `INSERT INTO sessions (token_hash, csrf_token, principal_type, principal_id, ip_address, user_agent, expires_at)
     VALUES ($1, $2, 'admin', $3, $4, $5, $6)`,
    [hashToken(rawToken), csrfToken, adminId, ip, userAgent.slice(0, 240), expiresAt]
  );
  return { rawToken, csrfToken, expiresAt };
}

async function requirePgAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const raw = extractAdminToken(req);
    if (!raw) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }
    const { rows: sessRows } = await pgQuery<PgSessionRow>(
      `SELECT id, csrf_token, principal_id, expires_at
       FROM sessions
       WHERE token_hash = $1 AND principal_type = 'admin' AND expires_at > NOW()`,
      [hashToken(raw)]
    );
    const session = sessRows[0];
    if (!session) {
      res.status(401).json({ error: 'Admin session expired or invalid. Please sign in again.' });
      return;
    }
    const { rows: adminRows } = await pgQuery<PgAdminRow>(
      `SELECT id, public_id, username, email, role, is_active, created_at, last_login_at
       FROM admins WHERE id = $1`,
      [session.principal_id]
    );
    const admin = adminRows[0];
    if (!admin || !admin.is_active) {
      res.status(403).json({ error: 'Administrator account is disabled or no longer exists.' });
      return;
    }
    if (!verifyCsrf(req, session)) {
      res.status(403).json({ error: 'Invalid CSRF token. Please refresh and sign in again.' });
      return;
    }
    req.pgAdmin = admin;
    req.pgAdminSession = session;
    next();
  } catch (err) {
    await pgLogError('pg_require_admin', err, req.path, req.method);
    res.status(500).json({ error: 'Unable to verify administrator session.' });
  }
}

function requireRole(roles: Array<'super_admin' | 'manager' | 'moderator'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.pgAdmin || !roles.includes(req.pgAdmin.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

async function getPgAvailableRewardCount(): Promise<number> {
  const { rows } = await pgQuery<{ expires_at: string | null; max_uses: number; used_count: number }>(
    `SELECT expires_at, max_uses, used_count
     FROM rewards
     WHERE is_enabled = 1 AND is_deleted = 0 AND used_count < max_uses`
  );
  let total = 0;
  for (const r of rows) {
    if (!isExpiredDate(r.expires_at)) total += Math.max(0, r.max_uses - r.used_count);
  }
  return total;
}

// -----------------------------------------------------------------------------
// PUBLIC ADMIN AUTH ENDPOINTS
// -----------------------------------------------------------------------------

router.get(
  '/auth/status',
  asyncHandler(async (_req, res) => {
    await ensurePgSchema();
    const envCfg = getEnvAdminConfig();
    const { rows } = await pgQuery<{ c: string }>('SELECT COUNT(*)::text AS c FROM admins');
    const adminCount = Number(rows[0]?.c || 0);
    res.json({
      needsSetup: adminCount === 0 && !envCfg.configured,
      envPasscodeConfigured: envCfg.configured,
      hasAdmins: adminCount > 0,
      databaseDriver: 'postgresql',
      databaseConfigured: true,
    });
  })
);

router.post(
  '/auth/setup',
  adminAuthLimiter,
  asyncHandler(async (req, res) => {
    const envCfg = getEnvAdminConfig();
    if (envCfg.configured) {
      res.status(403).json({
        error: 'Initial admin credentials are configured via server environment variables. Sign in directly.',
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

    await ensurePgSchema();
    const { rows: existing } = await pgQuery<{ c: string }>('SELECT COUNT(*)::text AS c FROM admins');
    if (Number(existing[0]?.c || 0) > 0) {
      res.status(409).json({ error: 'Initial administrator account has already been claimed.' });
      return;
    }

    const publicId = generatePublicId('ADM');
    const hash = hashPassword(password);
    const { rows: inserted } = await pgQuery<PgAdminRow>(
      `INSERT INTO admins (public_id, username, email, password_hash, role, is_active, last_login_at)
       VALUES ($1, $2, $3, $4, 'super_admin', 1, NOW())
       RETURNING id, public_id, username, email, role, is_active, created_at, last_login_at`,
      [publicId, username, email, hash]
    );
    const admin = inserted[0];
    const ip = getClientIp(req);
    const { rawToken, csrfToken, expiresAt } = await createAdminSession(
      admin.id,
      ip,
      req.headers['user-agent'] || ''
    );
    setSessionCookie(res, req, ADMIN_COOKIE_NAME, rawToken, 12 * 60 * 60);

    await pgLogActivity({
      actorType: 'admin',
      actorId: admin.id,
      actorLabel: `${admin.username} (${admin.public_id})`,
      action: 'INITIAL_ADMIN_SETUP',
      entityType: 'admin',
      entityId: admin.public_id,
      details: 'Claimed initial super_admin account in PostgreSQL',
      ipAddress: ip,
    });

    res.status(201).json({
      admin: serializeAdmin(admin),
      sessionToken: rawToken,
      csrfToken,
      expiresAt,
    });
  })
);

router.post(
  '/auth/login',
  adminAuthLimiter,
  asyncHandler(async (req, res) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const ip = getClientIp(req);

    if (!password) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }

    await ensurePgSchema();

    const { rows: failRows } = await pgQuery<{ c: string }>(
      `SELECT COUNT(*)::text AS c FROM login_attempts
       WHERE scope = 'admin' AND ip_address = $1 AND succeeded = 0
         AND created_at >= NOW() - INTERVAL '15 minutes'`,
      [ip]
    );
    if (Number(failRows[0]?.c || 0) >= 5) {
      await pgLogActivity({
        actorType: 'system',
        actorLabel: 'Security Guard',
        action: 'ADMIN_LOGIN_LOCKOUT',
        details: `Locked out IP ${ip} after repeated failed login attempts`,
        ipAddress: ip,
      });
      res.status(429).json({
        error: 'Too many failed administrator login attempts. Access is temporarily locked for 15 minutes.',
      });
      return;
    }

    const envCfg = getEnvAdminConfig();
    let authenticated: PgAdminRow | null = null;

    if (envCfg.configured && safeCompareStrings(password, envCfg.password)) {
      const idLower = identifier.toLowerCase();
      const matchesEnv =
        !idLower ||
        idLower === envCfg.username.toLowerCase() ||
        idLower === envCfg.email ||
        idLower === 'admin';
      if (matchesEnv) {
        const { rows } = await pgQuery<PgAdminRow>(
          `SELECT id, public_id, username, email, role, is_active, created_at, last_login_at
           FROM admins WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2) LIMIT 1`,
          [envCfg.email, envCfg.username]
        );
        if (rows[0]) {
          const { rows: updated } = await pgQuery<PgAdminRow>(
            `UPDATE admins SET is_active = 1, role = 'super_admin', last_login_at = NOW()
             WHERE id = $1
             RETURNING id, public_id, username, email, role, is_active, created_at, last_login_at`,
            [rows[0].id]
          );
          authenticated = updated[0];
        } else {
          const publicId = generatePublicId('ADM');
          const { rows: created } = await pgQuery<PgAdminRow>(
            `INSERT INTO admins (public_id, username, email, password_hash, role, is_active, last_login_at)
             VALUES ($1, $2, $3, $4, 'super_admin', 1, NOW())
             RETURNING id, public_id, username, email, role, is_active, created_at, last_login_at`,
            [publicId, envCfg.username, envCfg.email, hashPassword(envCfg.password)]
          );
          authenticated = created[0];
        }
      }
    }

    if (!authenticated && identifier) {
      const { rows } = await pgQuery<PgAdminRow & { password_hash: string }>(
        `SELECT id, public_id, username, email, password_hash, role, is_active, created_at, last_login_at
         FROM admins
         WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1)
         LIMIT 1`,
        [identifier]
      );
      const record = rows[0];
      if (record && record.is_active && verifyPassword(password, record.password_hash)) {
        const { rows: updated } = await pgQuery<PgAdminRow>(
          `UPDATE admins SET last_login_at = NOW()
           WHERE id = $1
           RETURNING id, public_id, username, email, role, is_active, created_at, last_login_at`,
          [record.id]
        );
        authenticated = updated[0];
      }
    }

    if (!authenticated) {
      await pgQuery(
        'INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES ($1, $2, $3, 0)',
        ['admin', identifier.slice(0, 100) || 'empty', ip]
      );
      res.status(401).json({ error: 'Invalid administrator username or password.' });
      return;
    }

    await pgQuery(
      'INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES ($1, $2, $3, 1)',
      ['admin', authenticated.email, ip]
    );

    const { rawToken, csrfToken, expiresAt } = await createAdminSession(
      authenticated.id,
      ip,
      req.headers['user-agent'] || ''
    );
    setSessionCookie(res, req, ADMIN_COOKIE_NAME, rawToken, 12 * 60 * 60);

    await pgLogActivity({
      actorType: 'admin',
      actorId: authenticated.id,
      actorLabel: `${authenticated.username} (${authenticated.public_id})`,
      action: 'ADMIN_LOGIN',
      entityType: 'admin',
      entityId: authenticated.public_id,
      ipAddress: ip,
    });

    res.json({
      admin: serializeAdmin(authenticated),
      sessionToken: rawToken,
      csrfToken,
      expiresAt,
    });
  })
);

router.post(
  '/auth/logout',
  asyncHandler(async (req, res) => {
    const raw = extractAdminToken(req);
    if (raw) {
      await pgQuery("DELETE FROM sessions WHERE token_hash = $1 AND principal_type = 'admin'", [
        hashToken(raw),
      ]);
    }
    clearSessionCookie(res, req, ADMIN_COOKIE_NAME);
    res.json({ ok: true });
  })
);

// All routes below require authenticated PostgreSQL admin session + CSRF
router.use(requirePgAdmin);

router.get('/auth/me', (req, res) => {
  res.json({
    admin: serializeAdmin(req.pgAdmin!),
    csrfToken: req.pgAdminSession!.csrf_token,
    expiresAt: req.pgAdminSession!.expires_at,
  });
});

// -----------------------------------------------------------------------------
// SYSTEM STATUS & ANALYTICS OVERVIEW
// -----------------------------------------------------------------------------

router.get(
  '/system/status',
  asyncHandler(async (_req, res) => {
    const health = await checkPgHealth();
    const envCfg = getEnvAdminConfig();
    res.json({
      backendStatus: 'operational',
      databaseDriver: 'postgresql',
      databaseStatus: health.connected ? 'connected' : 'error',
      databaseLatencyMs: health.latencyMs,
      databaseError: health.error || null,
      authStatus: envCfg.configured ? 'env_provisioned' : 'db_managed',
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
      envChecks: {
        databaseUrlConfigured: true,
        adminPasswordEnvConfigured: envCfg.configured,
        sessionSecretConfigured: Boolean(process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16),
      },
      checkedAt: new Date().toISOString(),
    });
  })
);

router.get(
  '/analytics',
  asyncHandler(async (_req, res) => {
    const [
      usersRes,
      blockedRes,
      genRes,
      redRes,
      rewardCountsRes,
      settingsMap,
      genDaysRes,
      redDaysRes,
      catStatsRes,
      recentActRes,
      recentAdminRes,
      alertsRes,
    ] = await Promise.all([
      pgQuery<{ c: string }>('SELECT COUNT(*)::text AS c FROM users'),
      pgQuery<{ c: string }>('SELECT COUNT(*)::text AS c FROM users WHERE is_blocked = 1'),
      pgQuery<{ total: string; day: string; week: string; month: string }>(`
        SELECT
          COUNT(*)::text AS total,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 day')::text AS day,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::text AS week,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::text AS month
        FROM generation_history
      `),
      pgQuery<{ c: string }>('SELECT COUNT(*)::text AS c FROM redemption_history'),
      pgQuery<{ total: string; active: string; disabled: string }>(`
        SELECT
          COUNT(*) FILTER (WHERE is_deleted = 0)::text AS total,
          COUNT(*) FILTER (WHERE is_deleted = 0 AND is_enabled = 1)::text AS active,
          COUNT(*) FILTER (WHERE is_deleted = 0 AND is_enabled = 0)::text AS disabled
        FROM rewards
      `),
      pgGetSettingsMap(),
      pgQuery<{ day: string; count: string }>(`
        SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*)::text AS count
        FROM generation_history
        WHERE created_at >= NOW() - INTERVAL '13 days'
        GROUP BY day
      `),
      pgQuery<{ day: string; count: string }>(`
        SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*)::text AS count
        FROM redemption_history
        WHERE created_at >= NOW() - INTERVAL '13 days'
        GROUP BY day
      `),
      pgQuery<{ name: string; entries: string; available: string; used: string }>(`
        SELECT c.name,
               COUNT(r.id)::text AS entries,
               COALESCE(SUM(CASE WHEN r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses THEN (r.max_uses - r.used_count) ELSE 0 END), 0)::text AS available,
               COALESCE(SUM(r.used_count), 0)::text AS used
        FROM reward_categories c
        LEFT JOIN rewards r ON r.category_id = c.id AND r.is_deleted = 0
        GROUP BY c.id
        ORDER BY c.sort_order ASC, c.name ASC
      `),
      pgQuery('SELECT id, actor_type, actor_label, action, entity_type, entity_id, details, created_at FROM activity_logs ORDER BY created_at DESC LIMIT 20'),
      pgQuery("SELECT id, actor_type, actor_label, action, entity_type, entity_id, details, created_at FROM activity_logs WHERE actor_type = 'admin' ORDER BY created_at DESC LIMIT 12"),
      pgQuery("SELECT id, title, message, severity, is_read, created_at FROM notifications WHERE audience = 'admin' ORDER BY created_at DESC LIMIT 15"),
    ]);

    const activeInventory = await getPgAvailableRewardCount();
    const threshold = Math.max(1, parseInt(settingsMap.low_stock_threshold || '5', 10) || 5);
    const genMap = new Map(genDaysRes.rows.map((r) => [r.day, Number(r.count)]));
    const redMap = new Map(redDaysRes.rows.map((r) => [r.day, Number(r.count)]));

    const activitySeries = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      activitySeries.push({
        date: iso,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        generations: genMap.get(iso) || 0,
        redemptions: redMap.get(iso) || 0,
        users: 0,
      });
    }

    res.json({
      totals: {
        totalUsers: Number(usersRes.rows[0]?.c || 0),
        blockedUsers: Number(blockedRes.rows[0]?.c || 0),
        totalGenerations: Number(genRes.rows[0]?.total || 0),
        totalRewardRecords: Number(rewardCountsRes.rows[0]?.total || 0),
        activeRewardRecords: Number(rewardCountsRes.rows[0]?.active || 0),
        disabledRewardRecords: Number(rewardCountsRes.rows[0]?.disabled || 0),
        totalRedemptions: Number(redRes.rows[0]?.c || 0),
        activeInventory,
        dailyGenCount: Number(genRes.rows[0]?.day || 0),
        weeklyGenCount: Number(genRes.rows[0]?.week || 0),
        monthlyGenCount: Number(genRes.rows[0]?.month || 0),
        lowStockThreshold: threshold,
        isLowStock: activeInventory <= threshold,
      },
      activitySeries,
      categoryStats: catStatsRes.rows.map((c) => ({
        name: c.name,
        entries: Number(c.entries),
        available: Number(c.available),
        used: Number(c.used),
      })),
      recentActivity: recentActRes.rows,
      recentAdminActions: recentAdminRes.rows,
      adminAlerts: alertsRes.rows,
    });
  })
);

router.post(
  '/alerts/read-all',
  asyncHandler(async (_req, res) => {
    await pgQuery("UPDATE notifications SET is_read = 1 WHERE audience = 'admin'");
    res.json({ ok: true });
  })
);

// -----------------------------------------------------------------------------
// CATEGORIES CRUD
// -----------------------------------------------------------------------------

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const { rows } = await pgQuery(`
      SELECT c.*, COUNT(CASE WHEN r.is_deleted = 0 THEN r.id END)::int AS reward_count
      FROM reward_categories c
      LEFT JOIN rewards r ON r.category_id = c.id
      GROUP BY c.id
      ORDER BY c.sort_order ASC, c.name ASC
    `);
    res.json({ categories: rows });
  })
);

router.post(
  '/categories',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const sortOrder = Number.isFinite(Number(req.body?.sortOrder)) ? Number(req.body.sortOrder) : 0;
    if (!name || name.length > 60) {
      res.status(400).json({ error: 'Category name is required (max 60 characters).' });
      return;
    }
    const slug = slugify(name);
    const { rows: dup } = await pgQuery(
      'SELECT id FROM reward_categories WHERE LOWER(name) = LOWER($1) OR slug = $2 LIMIT 1',
      [name, slug]
    );
    if (dup[0]) {
      res.status(409).json({ error: 'A category with that name already exists.' });
      return;
    }
    const { rows } = await pgQuery(
      'INSERT INTO reward_categories (name, slug, description, sort_order) VALUES ($1, $2, $3, $4) RETURNING id',
      [name, slug, description || null, sortOrder]
    );
    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'CATEGORY_CREATED',
      entityType: 'category',
      entityId: String(rows[0].id),
      details: name,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ id: rows[0].id, name, slug, description, sort_order: sortOrder });
  })
);

router.delete(
  '/categories/:id',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid category ID.' });
      return;
    }
    await pgQuery('DELETE FROM reward_categories WHERE id = $1', [id]);
    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'CATEGORY_DELETED',
      entityType: 'category',
      entityId: String(id),
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  })
);

// -----------------------------------------------------------------------------
// REWARDS INVENTORY CRUD + BULK + CSV IMPORT/EXPORT
// -----------------------------------------------------------------------------

router.get(
  '/rewards',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const { rows } = await pgQuery<Record<string, unknown>>(`
      SELECT r.*, c.name AS category_name
      FROM rewards r
      LEFT JOIN reward_categories c ON c.id = r.category_id
      WHERE r.is_deleted = 0
      ORDER BY r.created_at DESC
    `);

    const enriched = rows.map(
      (r): Record<string, unknown> & { is_expired: boolean; is_depleted: boolean; remaining_uses: number } => {
        const expired = isExpiredDate(r.expires_at as string | null);
        const depleted = Number(r.used_count) >= Number(r.max_uses);
        return {
          ...r,
          is_expired: expired,
          is_depleted: depleted,
          remaining_uses: Math.max(0, Number(r.max_uses) - Number(r.used_count)),
        };
      }
    );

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
  })
);

router.post(
  '/rewards',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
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
    const expiresAt =
      typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim()
        ? req.body.expiresAt.trim()
        : null;
    const isEnabled = req.body?.isEnabled === false ? 0 : 1;

    if (!title || !code) {
      res.status(400).json({ error: 'Record title and code/identifier are required.' });
      return;
    }

    const { rows: dup } = await pgQuery<{ is_deleted: number }>(
      'SELECT is_deleted FROM rewards WHERE LOWER(code) = LOWER($1) LIMIT 1',
      [code]
    );
    if (dup[0]) {
      res.status(409).json({
        error: dup[0].is_deleted
          ? 'This code already existed in archived records.'
          : 'Duplicate code detected in inventory.',
      });
      return;
    }

    const publicId = generatePublicId('RWD');
    await pgQuery(
      `INSERT INTO rewards (public_id, title, description, category_id, code, redeem_instructions, usage_type, max_uses, is_enabled, expires_at, created_by_admin_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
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
        req.pgAdmin!.id,
      ]
    );

    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'REWARD_ADDED',
      entityType: 'reward',
      entityId: publicId,
      details: `Added "${title}" (${usageType}, max ${maxUses})`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ publicId });
  })
);

router.patch(
  '/rewards/:id',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const { rows } = await pgQuery<Record<string, unknown>>(
      'SELECT * FROM rewards WHERE id = $1 AND is_deleted = 0',
      [id]
    );
    const existing = rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : String(existing.title);
    const description =
      req.body?.description !== undefined
        ? String(req.body.description || '').trim() || null
        : existing.description;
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
    const usageType =
      req.body?.usageType === 'reusable'
        ? 'reusable'
        : req.body?.usageType === 'single_use'
        ? 'single_use'
        : existing.usage_type;
    const maxUses =
      usageType === 'single_use'
        ? 1
        : req.body?.maxUses !== undefined
        ? Math.max(1, parseInt(String(req.body.maxUses), 10) || 1)
        : Number(existing.max_uses);
    const isEnabled =
      req.body?.isEnabled !== undefined ? (req.body.isEnabled ? 1 : 0) : Number(existing.is_enabled);
    const expiresAt =
      req.body?.expiresAt !== undefined
        ? String(req.body.expiresAt || '').trim() || null
        : existing.expires_at;

    await pgQuery(
      `UPDATE rewards
       SET title = $1, description = $2, category_id = $3, redeem_instructions = $4,
           usage_type = $5, max_uses = $6, is_enabled = $7, expires_at = $8, updated_at = NOW()
       WHERE id = $9`,
      [title, description, categoryId, redeemInstructions, usageType, maxUses, isEnabled, expiresAt, id]
    );

    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'REWARD_UPDATED',
      entityType: 'reward',
      entityId: String(existing.public_id),
      details: `Updated "${title}" (enabled=${isEnabled})`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  })
);

router.delete(
  '/rewards/:id',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const { rows } = await pgQuery<{ public_id: string; title: string }>(
      'SELECT public_id, title FROM rewards WHERE id = $1',
      [id]
    );
    if (!rows[0]) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    await pgQuery(
      'UPDATE rewards SET is_deleted = 1, is_enabled = 0, updated_at = NOW() WHERE id = $1',
      [id]
    );
    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'REWARD_DELETED',
      entityType: 'reward',
      entityId: rows[0].public_id,
      details: `Soft-deleted "${rows[0].title}"`,
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  })
);

router.post(
  '/rewards/bulk',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const redeemInstructions =
      typeof req.body?.redeemInstructions === 'string' ? req.body.redeemInstructions.trim() : '';
    const categoryId = req.body?.categoryId ? parseInt(String(req.body.categoryId), 10) : null;
    const usageType = req.body?.usageType === 'reusable' ? 'reusable' : 'single_use';
    const maxUses =
      usageType === 'single_use'
        ? 1
        : Math.max(1, parseInt(String(req.body?.maxUses || 10), 10) || 10);
    const expiresAt =
      typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim()
        ? req.body.expiresAt.trim()
        : null;
    const lines = String(req.body?.codesText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (!title || lines.length === 0) {
      res.status(400).json({ error: 'Provide a title and at least one code per line.' });
      return;
    }

    let added = 0;
    const duplicates: string[] = [];
    const seen = new Set<string>();
    for (const code of lines.slice(0, 1000)) {
      const lower = code.toLowerCase();
      if (seen.has(lower)) {
        duplicates.push(code);
        continue;
      }
      seen.add(lower);
      const { rowCount } = await pgQuery(
        `INSERT INTO rewards (public_id, title, description, category_id, code, redeem_instructions, usage_type, max_uses, is_enabled, expires_at, created_by_admin_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9, $10)
         ON CONFLICT (code) DO NOTHING`,
        [
          generatePublicId('RWD'),
          title,
          description || null,
          Number.isFinite(categoryId) ? categoryId : null,
          code,
          redeemInstructions || null,
          usageType,
          maxUses,
          expiresAt,
          req.pgAdmin!.id,
        ]
      );
      if (rowCount && rowCount > 0) added++;
      else duplicates.push(code);
    }

    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'REWARDS_BULK_ADDED',
      entityType: 'reward',
      details: `Imported ${added} records for "${title}", skipped ${duplicates.length} duplicates`,
      ipAddress: getClientIp(req),
    });

    res.json({ added, skippedDuplicates: duplicates.length, duplicates: duplicates.slice(0, 20) });
  })
);

router.post(
  '/rewards/import-csv',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
    const rows = parseCsvLines(csvText);
    if (rows.length < 2) {
      res.status(400).json({ error: 'CSV must include a header row and at least one data row.' });
      return;
    }
    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const idx = (n: string) => headers.indexOf(n);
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

    const { rows: catRows } = await pgQuery<{ id: number; name: string; slug: string }>(
      'SELECT id, name, slug FROM reward_categories'
    );
    const catByKey = new Map<string, number>();
    for (const c of catRows) {
      catByKey.set(c.name.toLowerCase(), c.id);
      catByKey.set(c.slug, c.id);
    }

    let added = 0;
    let skipped = 0;
    for (let i = 1; i < Math.min(rows.length, 2001); i++) {
      const r = rows[i];
      const title = (r[titleIdx] || '').trim();
      const code = (r[codeIdx] || '').trim();
      if (!title || !code) {
        skipped++;
        continue;
      }
      const catName = catIdx >= 0 ? (r[catIdx] || '').trim() : '';
      const catId = catName ? catByKey.get(catName.toLowerCase()) || catByKey.get(slugify(catName)) || null : null;
      const usageType = typeIdx >= 0 && r[typeIdx]?.toLowerCase() === 'reusable' ? 'reusable' : 'single_use';
      const maxUses =
        usageType === 'single_use'
          ? 1
          : Math.max(1, parseInt(maxIdx >= 0 ? r[maxIdx] || '10' : '10', 10) || 10);
      const expiresAt = expIdx >= 0 && r[expIdx]?.trim() ? r[expIdx].trim() : null;

      const { rowCount } = await pgQuery(
        `INSERT INTO rewards (public_id, title, description, category_id, code, redeem_instructions, usage_type, max_uses, is_enabled, expires_at, created_by_admin_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9, $10)
         ON CONFLICT (code) DO NOTHING`,
        [
          generatePublicId('RWD'),
          title,
          descIdx >= 0 ? r[descIdx] || null : null,
          catId,
          code,
          instrIdx >= 0 ? r[instrIdx] || null : null,
          usageType,
          maxUses,
          expiresAt,
          req.pgAdmin!.id,
        ]
      );
      if (rowCount && rowCount > 0) added++;
      else skipped++;
    }

    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'REWARDS_CSV_IMPORTED',
      details: `Imported ${added} rows, skipped ${skipped}`,
      ipAddress: getClientIp(req),
    });
    res.json({ added, skipped });
  })
);

router.get(
  '/rewards/export-csv',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const { rows } = await pgQuery<Record<string, unknown>>(`
      SELECT r.public_id, r.title, c.name AS category, r.code, r.description,
             r.redeem_instructions, r.usage_type, r.max_uses, r.used_count,
             r.is_enabled, r.expires_at, r.created_at
      FROM rewards r
      LEFT JOIN reward_categories c ON c.id = r.category_id
      WHERE r.is_deleted = 0
      ORDER BY r.created_at DESC
    `);
    const header = [
      'public_id', 'title', 'category', 'code', 'description', 'instructions',
      'usage_type', 'max_uses', 'used_count', 'is_enabled', 'expires_at', 'created_at',
    ];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.public_id, r.title, r.category || '', r.code, r.description || '',
          r.redeem_instructions || '', r.usage_type, r.max_uses, r.used_count,
          r.is_enabled ? 'true' : 'false', r.expires_at || '', r.created_at,
        ]
          .map(sanitizeCsvCell)
          .join(',')
      ),
    ];
    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'REWARDS_CSV_EXPORTED',
      details: `Exported ${rows.length} inventory records`,
      ipAddress: getClientIp(req),
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="crunchyroll-hub-inventory.csv"');
    res.send(lines.join('\n'));
  })
);

router.post(
  '/rewards/cleanup-expired',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const { rows: rw } = await pgQuery<{ id: number; expires_at: string }>(
      'SELECT id, expires_at FROM rewards WHERE is_enabled = 1 AND is_deleted = 0 AND expires_at IS NOT NULL'
    );
    let rewardsDisabled = 0;
    for (const r of rw) {
      if (isExpiredDate(r.expires_at)) {
        await pgQuery('UPDATE rewards SET is_enabled = 0, updated_at = NOW() WHERE id = $1', [r.id]);
        rewardsDisabled++;
      }
    }
    const { rows: rc } = await pgQuery<{ id: number; expires_at: string }>(
      'SELECT id, expires_at FROM redeem_codes WHERE is_enabled = 1 AND is_deleted = 0 AND expires_at IS NOT NULL'
    );
    let redeemsDisabled = 0;
    for (const c of rc) {
      if (isExpiredDate(c.expires_at)) {
        await pgQuery('UPDATE redeem_codes SET is_enabled = 0, updated_at = NOW() WHERE id = $1', [c.id]);
        redeemsDisabled++;
      }
    }
    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'EXPIRED_CODES_CLEANED',
      details: `Disabled ${rewardsDisabled} inventory records and ${redeemsDisabled} promo codes`,
      ipAddress: getClientIp(req),
    });
    res.json({ rewardsDisabled, redeemsDisabled });
  })
);

// -----------------------------------------------------------------------------
// PROMOTIONAL REDEEM CODES CRUD + BULK + HISTORY
// -----------------------------------------------------------------------------

router.get(
  '/redeem-codes',
  asyncHandler(async (_req, res) => {
    const [{ rows }, settings] = await Promise.all([
      pgQuery<Record<string, unknown>>(
        'SELECT * FROM redeem_codes WHERE is_deleted = 0 ORDER BY created_at DESC'
      ),
      pgGetSettingsMap(),
    ]);
    res.json({
      codes: rows.map((r) => ({
        ...r,
        is_expired: isExpiredDate(r.expires_at as string | null),
        remaining_claims: Math.max(0, Number(r.max_claims) - Number(r.claim_count)),
      })),
      sectionEnabled: settings.redeem_section_enabled !== 'false',
    });
  })
);

router.post(
  '/redeem-codes',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const redeemInstructions =
      typeof req.body?.redeemInstructions === 'string' ? req.body.redeemInstructions.trim() : '';
    const usageType = req.body?.usageType === 'single_use' ? 'single_use' : 'reusable';
    const maxClaims =
      usageType === 'single_use'
        ? 1
        : Math.max(1, parseInt(String(req.body?.maxClaims || 100), 10) || 100);
    const expiresAt =
      typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim()
        ? req.body.expiresAt.trim()
        : null;

    if (!title || !code) {
      res.status(400).json({ error: 'Title and promotional code are required.' });
      return;
    }

    const { rows: dup } = await pgQuery(
      'SELECT id FROM redeem_codes WHERE LOWER(code) = LOWER($1) LIMIT 1',
      [code]
    );
    if (dup[0]) {
      res.status(409).json({ error: 'Duplicate promotional code detected.' });
      return;
    }

    const publicId = generatePublicId('PRM');
    await pgQuery(
      `INSERT INTO redeem_codes (public_id, title, description, code, redeem_instructions, usage_type, max_claims, is_enabled, expires_at, created_by_admin_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8, $9)`,
      [
        publicId,
        title,
        description || null,
        code,
        redeemInstructions || null,
        usageType,
        maxClaims,
        expiresAt,
        req.pgAdmin!.id,
      ]
    );
    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'REDEEM_CODE_ADDED',
      entityType: 'redeem_code',
      entityId: publicId,
      details: `Added promo "${title}" (${usageType})`,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ publicId });
  })
);

router.post(
  '/redeem-codes/bulk',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const redeemInstructions =
      typeof req.body?.redeemInstructions === 'string' ? req.body.redeemInstructions.trim() : '';
    const usageType = req.body?.usageType === 'single_use' ? 'single_use' : 'reusable';
    const maxClaims =
      usageType === 'single_use'
        ? 1
        : Math.max(1, parseInt(String(req.body?.maxClaims || 100), 10) || 100);
    const expiresAt =
      typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim()
        ? req.body.expiresAt.trim()
        : null;
    const lines = String(req.body?.codesText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (!title || lines.length === 0) {
      res.status(400).json({ error: 'Provide a title and at least one promotional code.' });
      return;
    }

    let added = 0;
    let skipped = 0;
    for (const code of lines.slice(0, 500)) {
      const { rowCount } = await pgQuery(
        `INSERT INTO redeem_codes (public_id, title, description, code, redeem_instructions, usage_type, max_claims, is_enabled, expires_at, created_by_admin_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8, $9)
         ON CONFLICT (code) DO NOTHING`,
        [
          generatePublicId('PRM'),
          title,
          description || null,
          code,
          redeemInstructions || null,
          usageType,
          maxClaims,
          expiresAt,
          req.pgAdmin!.id,
        ]
      );
      if (rowCount && rowCount > 0) added++;
      else skipped++;
    }
    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'REDEEM_BULK_ADDED',
      details: `Added ${added} promo codes, skipped ${skipped} duplicates`,
      ipAddress: getClientIp(req),
    });
    res.json({ added, skipped });
  })
);

router.patch(
  '/redeem-codes/:id',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const { rows } = await pgQuery<Record<string, unknown>>(
      'SELECT * FROM redeem_codes WHERE id = $1 AND is_deleted = 0',
      [id]
    );
    const existing = rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Promotional code not found.' });
      return;
    }
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : String(existing.title);
    const description =
      req.body?.description !== undefined
        ? String(req.body.description || '').trim() || null
        : existing.description;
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
    const isEnabled =
      req.body?.isEnabled !== undefined ? (req.body.isEnabled ? 1 : 0) : Number(existing.is_enabled);
    const expiresAt =
      req.body?.expiresAt !== undefined
        ? String(req.body.expiresAt || '').trim() || null
        : existing.expires_at;

    await pgQuery(
      `UPDATE redeem_codes
       SET title = $1, description = $2, redeem_instructions = $3, usage_type = $4,
           max_claims = $5, is_enabled = $6, expires_at = $7, updated_at = NOW()
       WHERE id = $8`,
      [title, description, redeemInstructions, usageType, maxClaims, isEnabled, expiresAt, id]
    );
    res.json({ ok: true });
  })
);

router.delete(
  '/redeem-codes/:id',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    await pgQuery('UPDATE redeem_codes SET is_deleted = 1, is_enabled = 0, updated_at = NOW() WHERE id = $1', [id]);
    res.json({ ok: true });
  })
);

router.get(
  '/redemption-history',
  asyncHandler(async (_req, res) => {
    const { rows } = await pgQuery(`
      SELECT rh.public_id, rh.title, rh.code_snapshot, rh.usage_type, rh.created_at,
             u.public_id AS user_public_id, u.username
      FROM redemption_history rh
      JOIN users u ON u.id = rh.user_id
      ORDER BY rh.created_at DESC
      LIMIT 200
    `);
    res.json({ history: rows });
  })
);

// -----------------------------------------------------------------------------
// USERS, SETTINGS, ANNOUNCEMENTS, FAQS, LOGS
// -----------------------------------------------------------------------------

router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const settings = await pgGetSettingsMap();
    const defaultLimit = Math.max(0, parseInt(settings.default_daily_limit || '5', 10) || 5);
    const { rows } = await pgQuery<Record<string, unknown>>(`
      SELECT id, public_id, username, email, referral_code, bonus_daily_limit, custom_daily_limit,
             daily_used_count, total_generations, total_redemptions, streak_days, reward_points,
             is_blocked, blocked_reason, created_at, last_active_at
      FROM users ORDER BY created_at DESC
    `);
    const filtered = rows
      .filter((u) => !q || `${u.public_id} ${u.username} ${u.email}`.toLowerCase().includes(q))
      .map((u) => ({
        ...u,
        effective_daily_limit:
          (u.custom_daily_limit !== null ? Number(u.custom_daily_limit) : defaultLimit) +
          Number(u.bonus_daily_limit || 0),
      }));
    res.json({ users: filtered, defaultDailyLimit: defaultLimit });
  })
);

router.get(
  '/users/:id/activity',
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const { rows: uRows } = await pgQuery(
      'SELECT id, public_id, username, email FROM users WHERE id = $1',
      [id]
    );
    if (!uRows[0]) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const [g, r, l] = await Promise.all([
      pgQuery('SELECT public_id, reward_title, category_name, created_at FROM generation_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30', [id]),
      pgQuery('SELECT public_id, title, usage_type, created_at FROM redemption_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30', [id]),
      pgQuery("SELECT action, details, ip_address, created_at FROM activity_logs WHERE actor_type = 'user' AND actor_id = $1 ORDER BY created_at DESC LIMIT 30", [id]),
    ]);
    res.json({ user: uRows[0], generations: g.rows, redemptions: r.rows, logs: l.rows });
  })
);

router.patch(
  '/users/:id',
  requireRole(['super_admin', 'manager', 'moderator']),
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const { rows } = await pgQuery<Record<string, unknown>>('SELECT * FROM users WHERE id = $1', [id]);
    if (!rows[0]) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (req.body?.isBlocked !== undefined) {
      const blocked = req.body.isBlocked ? 1 : 0;
      const reason = typeof req.body?.blockedReason === 'string' ? req.body.blockedReason.trim().slice(0, 200) : null;
      await pgQuery('UPDATE users SET is_blocked = $1, blocked_reason = $2 WHERE id = $3', [blocked, reason, id]);
      if (blocked) {
        await pgQuery("DELETE FROM sessions WHERE principal_type = 'user' AND principal_id = $1", [id]);
      }
    }
    if (req.body?.customDailyLimit !== undefined) {
      const val =
        req.body.customDailyLimit === null || req.body.customDailyLimit === ''
          ? null
          : Math.max(0, Math.min(1000, parseInt(String(req.body.customDailyLimit), 10) || 0));
      await pgQuery('UPDATE users SET custom_daily_limit = $1 WHERE id = $2', [val, id]);
    }
    if (req.body?.resetDailyUsage) {
      await pgQuery('UPDATE users SET daily_used_count = 0 WHERE id = $1', [id]);
    }
    res.json({ ok: true });
  })
);

router.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    res.json({ settings: await pgGetSettingsMap() });
  })
);

router.put(
  '/settings',
  requireRole(['super_admin', 'manager']),
  asyncHandler(async (req, res) => {
    const allowedKeys = [
      'site_name', 'site_tagline', 'logo_url', 'favicon_url', 'announcement_banner',
      'support_username', 'support_url', 'maintenance_mode', 'maintenance_message',
      'redeem_section_enabled', 'generator_animation_ms', 'default_daily_limit',
      'daily_reward_bonus_gens', 'daily_reward_points', 'referral_bonus_gens',
      'referral_points', 'low_stock_threshold', 'homepage_sections', 'terms_content', 'privacy_content',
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
      await pgSetSetting(key, val);
    }
    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'SETTINGS_UPDATED',
      details: Object.keys(payload).filter((k) => allowedKeys.includes(k)).join(', '),
      ipAddress: getClientIp(req),
    });
    res.json({ settings: await pgGetSettingsMap() });
  })
);

router.get('/announcements', asyncHandler(async (_req, res) => {
  const { rows } = await pgQuery('SELECT * FROM announcements ORDER BY created_at DESC');
  res.json({ announcements: rows });
}));

router.post('/announcements', requireRole(['super_admin', 'manager']), asyncHandler(async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const tone = ['info', 'promo', 'warning'].includes(req.body?.tone) ? req.body.tone : 'info';
  if (!title || !message) {
    res.status(400).json({ error: 'Title and message are required.' });
    return;
  }
  const { rows } = await pgQuery('INSERT INTO announcements (title, message, tone, is_active) VALUES ($1, $2, $3, 1) RETURNING id', [title, message, tone]);
  res.status(201).json({ id: rows[0].id });
}));

router.delete('/announcements/:id', requireRole(['super_admin', 'manager']), asyncHandler(async (req, res) => {
  await pgQuery('DELETE FROM announcements WHERE id = $1', [parseInt(req.params.id, 10)]);
  res.json({ ok: true });
}));

router.get('/faqs', asyncHandler(async (_req, res) => {
  const { rows } = await pgQuery('SELECT * FROM faqs ORDER BY sort_order ASC, id ASC');
  res.json({ faqs: rows });
}));

router.post('/faqs', requireRole(['super_admin', 'manager']), asyncHandler(async (req, res) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
  const sortOrder = parseInt(String(req.body?.sortOrder || 0), 10) || 0;
  if (!question || !answer) {
    res.status(400).json({ error: 'Question and answer are required.' });
    return;
  }
  const { rows } = await pgQuery('INSERT INTO faqs (question, answer, sort_order, is_active) VALUES ($1, $2, $3, 1) RETURNING id', [question, answer, sortOrder]);
  res.status(201).json({ id: rows[0].id });
}));

router.delete('/faqs/:id', requireRole(['super_admin', 'manager']), asyncHandler(async (req, res) => {
  await pgQuery('DELETE FROM faqs WHERE id = $1', [parseInt(req.params.id, 10)]);
  res.json({ ok: true });
}));

router.post('/notifications/broadcast', requireRole(['super_admin', 'manager']), asyncHandler(async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const severity = ['info', 'success', 'warning', 'error'].includes(req.body?.severity) ? req.body.severity : 'info';
  if (!title || !message) {
    res.status(400).json({ error: 'Notification title and message are required.' });
    return;
  }
  await pgQuery("INSERT INTO notifications (audience, title, message, severity) VALUES ('all_users', $1, $2, $3)", [title, message, severity]);
  res.status(201).json({ ok: true });
}));

router.get('/logs', asyncHandler(async (req, res) => {
  const actorType = typeof req.query.actorType === 'string' ? req.query.actorType : 'all';
  const [actRes, errRes] = await Promise.all([
    actorType === 'admin' || actorType === 'user' || actorType === 'system'
      ? pgQuery('SELECT * FROM activity_logs WHERE actor_type = $1 ORDER BY created_at DESC LIMIT 200', [actorType])
      : pgQuery('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 200'),
    pgQuery('SELECT * FROM error_logs ORDER BY created_at DESC LIMIT 100'),
  ]);
  res.json({ activityLogs: actRes.rows, errorLogs: errRes.rows });
}));

// -----------------------------------------------------------------------------
// SECURITY: PASSWORD CHANGE, ACTIVE SESSIONS, LOGIN ATTEMPTS, RBAC
// -----------------------------------------------------------------------------

router.post(
  '/security/change-password',
  asyncHandler(async (req, res) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!currentPassword || newPassword.length < 10 || newPassword.length > 128) {
      res.status(400).json({ error: 'Provide your current password and a new password (10–128 characters).' });
      return;
    }

    const { rows } = await pgQuery<{ password_hash: string }>(
      'SELECT password_hash FROM admins WHERE id = $1',
      [req.pgAdmin!.id]
    );
    const envCfg = getEnvAdminConfig();
    const matchesDb = rows[0] ? verifyPassword(currentPassword, rows[0].password_hash) : false;
    const matchesEnv = envCfg.configured && safeCompareStrings(currentPassword, envCfg.password);
    if (!matchesDb && !matchesEnv) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    await pgQuery('UPDATE admins SET password_hash = $1 WHERE id = $2', [
      hashPassword(newPassword),
      req.pgAdmin!.id,
    ]);
    await pgQuery(
      "DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = $1 AND id != $2",
      [req.pgAdmin!.id, req.pgAdminSession!.id]
    );
    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'ADMIN_PASSWORD_CHANGED',
      entityType: 'admin',
      entityId: req.pgAdmin!.public_id,
      details: 'Updated admin password hash and revoked other sessions',
      ipAddress: getClientIp(req),
    });

    res.json({
      ok: true,
      envOverrideWarning: envCfg.configured
        ? 'Note: ADMIN_PASSWORD/ADMIN_PASSCODE is set in environment variables and still overrides login until updated in your hosting dashboard.'
        : null,
    });
  })
);

router.get(
  '/security/sessions',
  asyncHandler(async (req, res) => {
    const { rows } = await pgQuery<{
      id: number;
      ip_address: string | null;
      user_agent: string | null;
      expires_at: string;
      created_at: string;
    }>(
      `SELECT id, ip_address, user_agent, expires_at, created_at
       FROM sessions
       WHERE principal_type = 'admin' AND principal_id = $1 AND expires_at > NOW()
       ORDER BY created_at DESC`,
      [req.pgAdmin!.id]
    );
    res.json({
      sessions: rows.map((s) => ({
        ...s,
        is_current: s.id === req.pgAdminSession!.id,
      })),
    });
  })
);

router.delete(
  '/security/sessions/:id',
  asyncHandler(async (req, res) => {
    const id = parseInt(req.params.id, 10);
    await pgQuery(
      "DELETE FROM sessions WHERE id = $1 AND principal_type = 'admin' AND principal_id = $2",
      [id, req.pgAdmin!.id]
    );
    res.json({ ok: true });
  })
);

router.post(
  '/security/sessions/revoke-others',
  asyncHandler(async (req, res) => {
    await pgQuery(
      "DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = $1 AND id != $2",
      [req.pgAdmin!.id, req.pgAdminSession!.id]
    );
    await pgLogActivity({
      actorType: 'admin',
      actorId: req.pgAdmin!.id,
      actorLabel: req.pgAdmin!.username,
      action: 'ADMIN_SESSIONS_REVOKED',
      details: 'Revoked all other active admin sessions',
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  })
);

router.get(
  '/security/attempts',
  asyncHandler(async (_req, res) => {
    const { rows } = await pgQuery(
      "SELECT id, identifier, ip_address, succeeded, created_at FROM login_attempts WHERE scope = 'admin' ORDER BY created_at DESC LIMIT 50"
    );
    res.json({ attempts: rows });
  })
);

router.get('/admins', requireRole(['super_admin']), asyncHandler(async (_req, res) => {
  const { rows } = await pgQuery('SELECT id, public_id, username, email, role, is_active, created_at, last_login_at FROM admins ORDER BY created_at ASC');
  res.json({ admins: rows });
}));

router.post('/admins', requireRole(['super_admin']), asyncHandler(async (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const role = ['super_admin', 'manager', 'moderator'].includes(req.body?.role) ? req.body.role : 'moderator';
  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10) {
    res.status(400).json({ error: 'Valid username, email, and password (min 10 chars) are required.' });
    return;
  }
  const { rows: dup } = await pgQuery('SELECT id FROM admins WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2) LIMIT 1', [email, username]);
  if (dup[0]) {
    res.status(409).json({ error: 'An admin with that username or email already exists.' });
    return;
  }
  const publicId = generatePublicId('ADM');
  await pgQuery('INSERT INTO admins (public_id, username, email, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, 1)', [publicId, username, email, hashPassword(password), role]);
  res.status(201).json({ publicId });
}));

router.delete('/admins/:id', requireRole(['super_admin']), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.pgAdmin!.id) {
    res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
    return;
  }
  await pgQuery('DELETE FROM admins WHERE id = $1', [id]);
  await pgQuery("DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = $1", [id]);
  res.json({ ok: true });
}));

router.get('/system/backup', requireRole(['super_admin']), asyncHandler(async (req, res) => {
  const [cats, rw, rc, ann, faqs, sets] = await Promise.all([
    pgQuery('SELECT * FROM reward_categories'),
    pgQuery('SELECT * FROM rewards'),
    pgQuery('SELECT * FROM redeem_codes'),
    pgQuery('SELECT * FROM announcements'),
    pgQuery('SELECT * FROM faqs'),
    pgQuery('SELECT * FROM settings'),
  ]);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="crunchyroll-hub-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.send(JSON.stringify({
    version: 2,
    engine: 'postgresql',
    exportedAt: new Date().toISOString(),
    exportedBy: req.pgAdmin!.username,
    tables: {
      reward_categories: cats.rows,
      rewards: rw.rows,
      redeem_codes: rc.rows,
      announcements: ann.rows,
      faqs: faqs.rows,
      settings: sets.rows,
    },
  }, null, 2));
}));

export default router;
