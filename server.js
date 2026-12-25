var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server/security.ts
import crypto from "crypto";
function getEnvAdminConfig() {
  const password = (process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSCODE || "").trim();
  const username = (process.env.ADMIN_USERNAME || "admin").trim();
  const email = (process.env.ADMIN_EMAIL || "admin@crunchyrollhub.local").trim().toLowerCase();
  return {
    configured: password.length > 0,
    username,
    email,
    password
  };
}
function isAllowedCorsOrigin(origin, hostHeader) {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    if (hostHeader && parsed.host === hostHeader) return true;
    const allowed = /* @__PURE__ */ new Set([
      "https://crunchyrollhub.vercel.app"
    ]);
    if (process.env.APP_URL) {
      try {
        allowed.add(new URL(process.env.APP_URL.trim()).origin);
      } catch {
      }
    }
    if (process.env.VERCEL_URL) {
      allowed.add(`https://${process.env.VERCEL_URL.trim().replace(/^https?:\/\//, "")}`);
    }
    if (process.env.ALLOWED_ORIGINS) {
      for (const item of process.env.ALLOWED_ORIGINS.split(",")) {
        const trimmed = item.trim();
        if (!trimmed) continue;
        try {
          allowed.add(new URL(trimmed).origin);
        } catch {
        }
      }
    }
    return allowed.has(parsed.origin);
  } catch {
    return false;
  }
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}
function safeCompareStrings(a, b) {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}
function generateToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("hex");
}
function hashToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}
function generatePublicId(prefix) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return `${prefix}-${out.slice(0, 4)}-${out.slice(4)}`;
}
function generateReferralCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let out = "CRH";
  for (let i = 0; i < 6; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}
function maskSecretCode(code) {
  const trimmed = code.trim();
  if (trimmed.length <= 4) return "\u2022\u2022\u2022\u2022";
  const head = trimmed.slice(0, Math.min(3, Math.floor(trimmed.length / 4)));
  const tail = trimmed.slice(-2);
  return `${head}\u2022\u2022\u2022\u2022\u2022\u2022${tail}`;
}
function sanitizeCsvCell(value) {
  const str = String(value ?? "");
  const trimmed = str.replace(/\r?\n/g, " ");
  const formulaSafe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}
function parseCsvLines(csvText) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cell.trim());
        cell = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && next === "\n") i++;
        row.push(cell.trim());
        if (row.some((c) => c.length > 0)) {
          rows.push(row);
        }
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}
function isSafeHttpOrRelativeUrl(url) {
  if (!url || !url.trim()) return true;
  const trimmed = url.trim();
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  if (trimmed.startsWith("data:image/svg+xml") || trimmed.startsWith("data:image/png")) {
    return trimmed.length < 16384 && !/<script/i.test(trimmed) && !/on\w+\s*=/i.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}
function isHttpsRequest(req) {
  const forwarded = req.headers["x-forwarded-proto"];
  if (typeof forwarded === "string" && forwarded.split(",")[0].trim() === "https") {
    return true;
  }
  return req.secure;
}
function setSessionCookie(res, req, name, value, maxAgeSeconds) {
  const secure = isHttpsRequest(req);
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    `Max-Age=${Math.floor(maxAgeSeconds)}`,
    "HttpOnly",
    secure ? "SameSite=None" : "SameSite=Lax"
  ];
  if (secure) {
    parts.push("Secure", "Partitioned");
  }
  res.append("Set-Cookie", parts.join("; "));
}
function clearSessionCookie(res, req, name) {
  const secure = isHttpsRequest(req);
  const parts = [
    `${name}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    secure ? "SameSite=None" : "SameSite=Lax"
  ];
  if (secure) {
    parts.push("Secure", "Partitioned");
  }
  res.append("Set-Cookie", parts.join("; "));
}
function getClientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    return xff.split(",")[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || "unknown").slice(0, 64);
}
function checkRateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const cutoff = now - windowMs;
  const entries = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);
  if (entries.length >= maxRequests) {
    const oldest = entries[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1e3));
    rateBuckets.set(key, entries);
    return { allowed: false, retryAfterSec };
  }
  entries.push(now);
  rateBuckets.set(key, entries);
  return { allowed: true, retryAfterSec: 0 };
}
function verifySameOriginOrHeader(req) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  const xRequestedWith = req.headers["x-requested-with"];
  const origin = req.headers.origin;
  const host = req.headers["x-forwarded-host"]?.split(",")[0].trim() || req.headers.host;
  if (typeof origin === "string" && origin.length > 0) {
    return isAllowedCorsOrigin(origin, host);
  }
  return xRequestedWith === "XMLHttpRequest" || Boolean(req.headers.authorization);
}
function todayDateString() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function isExpiredDate(isoDate) {
  if (!isoDate) return false;
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim())) {
    return Date.now() > ts + 864e5 - 1;
  }
  return Date.now() > ts;
}
var EPHEMERAL_SECRET, rateBuckets;
var init_security = __esm({
  "server/security.ts"() {
    EPHEMERAL_SECRET = crypto.randomBytes(32).toString("hex");
    rateBuckets = /* @__PURE__ */ new Map();
  }
});

// server/http.ts
function createRateLimiter(scope, maxRequests, windowMs) {
  return (req, res, next) => {
    const ip = getClientIp(req);
    const result = checkRateLimit(`${scope}:${ip}`, maxRequests, windowMs);
    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSec));
      res.status(429).json({
        error: `Too many requests. Please wait ${result.retryAfterSec} seconds and try again.`
      });
      return;
    }
    next();
  };
}
function asyncHandler(fn) {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}
function strictCorsMiddleware(req, res, next) {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : void 0;
  const host = (typeof req.headers["x-forwarded-host"] === "string" ? req.headers["x-forwarded-host"].split(",")[0].trim() : void 0) || req.headers.host;
  res.setHeader("Vary", "Origin");
  if (origin && isAllowedCorsOrigin(origin, host)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-CSRF-Token, X-Requested-With, X-Admin-Token, X-User-Token"
    );
    res.setHeader("Access-Control-Max-Age", "600");
  }
  if (req.method.toUpperCase() === "OPTIONS") {
    if (origin && !isAllowedCorsOrigin(origin, host)) {
      res.status(403).json({ error: "Origin not allowed by CORS policy." });
      return;
    }
    res.status(204).end();
    return;
  }
  next();
}
var USER_COOKIE_NAME, ADMIN_COOKIE_NAME;
var init_http = __esm({
  "server/http.ts"() {
    init_security();
    USER_COOKIE_NAME = "ch_user_session";
    ADMIN_COOKIE_NAME = "ch_admin_session";
  }
});

// server/pg.ts
import pg from "pg";
function isPostgresConfigured() {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && (url.startsWith("postgres://") || url.startsWith("postgresql://")));
}
function shouldUseSsl(connectionString) {
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      return false;
    }
    if (parsed.searchParams.get("sslmode") === "disable") {
      return false;
    }
    return { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}
function getPgPool() {
  if (!isPostgresConfigured()) {
    throw new Error("DATABASE_URL is not configured for PostgreSQL.");
  }
  if (!poolInstance) {
    const connectionString = process.env.DATABASE_URL.trim();
    const isServerless = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
    poolInstance = new Pool({
      connectionString,
      ssl: shouldUseSsl(connectionString),
      max: isServerless ? 5 : 10,
      idleTimeoutMillis: 2e4,
      connectionTimeoutMillis: 1e4
    });
    poolInstance.on("error", (err) => {
      console.error("PostgreSQL pool background error:", err.message);
    });
  }
  return poolInstance;
}
async function pgQuery(text, params) {
  await ensurePgSchema();
  return getPgPool().query(text, params);
}
async function ensurePgSchema() {
  if (!isPostgresConfigured()) return;
  if (!schemaInitPromise) {
    schemaInitPromise = runSchemaInit().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }
  return schemaInitPromise;
}
async function runSchemaInit() {
  const pool = getPgPool();
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        public_id TEXT UNIQUE NOT NULL,
        username TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        avatar_url TEXT,
        referral_code TEXT UNIQUE NOT NULL,
        referred_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        bonus_daily_limit INTEGER NOT NULL DEFAULT 0,
        custom_daily_limit INTEGER,
        daily_used_count INTEGER NOT NULL DEFAULT 0,
        daily_reset_date TEXT NOT NULL,
        total_generations INTEGER NOT NULL DEFAULT 0,
        total_redemptions INTEGER NOT NULL DEFAULT 0,
        streak_days INTEGER NOT NULL DEFAULT 0,
        last_daily_reward_date TEXT,
        reward_points INTEGER NOT NULL DEFAULT 0,
        is_blocked INTEGER NOT NULL DEFAULT 0,
        blocked_reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS admins (
        id SERIAL PRIMARY KEY,
        public_id TEXT UNIQUE NOT NULL,
        username TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'super_admin' CHECK(role IN ('super_admin', 'manager', 'moderator')),
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_login_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id SERIAL PRIMARY KEY,
        token_hash TEXT UNIQUE NOT NULL,
        csrf_token TEXT NOT NULL,
        principal_type TEXT NOT NULL CHECK(principal_type IN ('user', 'admin')),
        principal_id INTEGER NOT NULL,
        ip_address TEXT,
        user_agent TEXT,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
      CREATE INDEX IF NOT EXISTS idx_sessions_principal ON sessions(principal_type, principal_id);

      CREATE TABLE IF NOT EXISTS login_attempts (
        id SERIAL PRIMARY KEY,
        scope TEXT NOT NULL,
        identifier TEXT NOT NULL,
        ip_address TEXT NOT NULL,
        succeeded INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_login_attempts_lookup ON login_attempts(scope, ip_address, created_at);

      CREATE TABLE IF NOT EXISTS reward_categories (
        id SERIAL PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        description TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS rewards (
        id SERIAL PRIMARY KEY,
        public_id TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        category_id INTEGER REFERENCES reward_categories(id) ON DELETE SET NULL,
        code TEXT UNIQUE NOT NULL,
        redeem_instructions TEXT,
        usage_type TEXT NOT NULL DEFAULT 'single_use' CHECK(usage_type IN ('single_use', 'reusable')),
        max_uses INTEGER NOT NULL DEFAULT 1,
        used_count INTEGER NOT NULL DEFAULT 0,
        is_enabled INTEGER NOT NULL DEFAULT 1,
        is_deleted INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT,
        created_by_admin_id INTEGER REFERENCES admins(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS redeem_codes (
        id SERIAL PRIMARY KEY,
        public_id TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        code TEXT UNIQUE NOT NULL,
        redeem_instructions TEXT,
        usage_type TEXT NOT NULL DEFAULT 'reusable' CHECK(usage_type IN ('single_use', 'reusable')),
        max_claims INTEGER NOT NULL DEFAULT 100,
        claim_count INTEGER NOT NULL DEFAULT 0,
        is_enabled INTEGER NOT NULL DEFAULT 1,
        is_deleted INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT,
        created_by_admin_id INTEGER REFERENCES admins(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS generation_history (
        id SERIAL PRIMARY KEY,
        public_id TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reward_id INTEGER REFERENCES rewards(id) ON DELETE SET NULL,
        reward_title TEXT NOT NULL,
        category_name TEXT,
        code_snapshot TEXT NOT NULL,
        redeem_instructions TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS redemption_history (
        id SERIAL PRIMARY KEY,
        public_id TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        redeem_code_id INTEGER REFERENCES redeem_codes(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        code_snapshot TEXT NOT NULL,
        usage_type TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        audience TEXT NOT NULL DEFAULT 'user' CHECK(audience IN ('user', 'all_users', 'admin')),
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'info' CHECK(severity IN ('info', 'success', 'warning', 'error')),
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS announcements (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        tone TEXT NOT NULL DEFAULT 'info' CHECK(tone IN ('info', 'promo', 'warning')),
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS faqs (
        id SERIAL PRIMARY KEY,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        id SERIAL PRIMARY KEY,
        actor_type TEXT NOT NULL CHECK(actor_type IN ('admin', 'user', 'system')),
        actor_id INTEGER,
        actor_label TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT,
        entity_id TEXT,
        details TEXT,
        ip_address TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC);

      CREATE TABLE IF NOT EXISTS error_logs (
        id SERIAL PRIMARY KEY,
        source TEXT NOT NULL,
        message TEXT NOT NULL,
        stack TEXT,
        path TEXT,
        method TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS referrals (
        id SERIAL PRIMARY KEY,
        referrer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        referred_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        bonus_awarded INTEGER NOT NULL DEFAULT 0,
        points_awarded INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS daily_rewards (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        claim_date TEXT NOT NULL,
        bonus_generations INTEGER NOT NULL DEFAULT 1,
        points_awarded INTEGER NOT NULL DEFAULT 25,
        streak_day INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, claim_date)
      );

      CREATE TABLE IF NOT EXISTS copy_history (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        source_type TEXT NOT NULL,
        label TEXT NOT NULL,
        code_preview TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    const defaultSettings = {
      site_name: "Crunchyroll Hub",
      site_tagline: "Official-grade reward vault and promotional code platform.",
      logo_url: "",
      favicon_url: "",
      announcement_banner: "",
      support_username: "@ruhiiiii00",
      support_url: "https://t.me/ruhiiiii00",
      maintenance_mode: "false",
      maintenance_message: "We are performing scheduled maintenance and restocking inventory. Contact @ruhiiiii00 on Telegram.",
      redeem_section_enabled: "true",
      generator_animation_ms: "2600",
      default_daily_limit: "5",
      daily_reward_bonus_gens: "1",
      daily_reward_points: "25",
      referral_bonus_gens: "2",
      referral_points: "50",
      low_stock_threshold: "5",
      homepage_sections: JSON.stringify({
        hero: true,
        stats: true,
        recent_rewards: true,
        announcements: true,
        faq: true
      }),
      terms_content: "All reward codes and promotional passes distributed through Crunchyroll Hub are provided subject to availability, expiration dates, and usage limits configured by platform administrators.",
      privacy_content: "Crunchyroll Hub stores only the account details required to authenticate your session, enforce daily generation limits, record your reward history, and prevent duplicate single-use redemptions."
    };
    for (const [k, v] of Object.entries(defaultSettings)) {
      await client.query(
        "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING",
        [k, v]
      );
    }
    const { rows } = await client.query("SELECT COUNT(*)::text AS c FROM reward_categories");
    if (Number(rows[0]?.c || 0) === 0) {
      const defaults = [
        ["Fan Passes", "fan-passes", "Short-term and trial Crunchyroll Fan memberships.", 1],
        ["Mega Fan", "mega-fan", "Enhanced tier access codes with offline viewing perks.", 2],
        ["Store Perks", "store-perks", "Promotional discounts and store voucher codes.", 3],
        ["Event Specials", "event-specials", "Seasonal drops and limited promotional releases.", 4]
      ];
      for (const [name, slug, desc, order] of defaults) {
        await client.query(
          "INSERT INTO reward_categories (name, slug, description, sort_order) VALUES ($1, $2, $3, $4) ON CONFLICT (slug) DO NOTHING",
          [name, slug, desc, order]
        );
      }
    }
    await client.query("DELETE FROM sessions WHERE expires_at <= NOW()");
  } finally {
    client.release();
  }
}
async function checkPgHealth() {
  if (!isPostgresConfigured()) {
    return { connected: false, latencyMs: 0, error: "DATABASE_URL not configured." };
  }
  const start = Date.now();
  try {
    await ensurePgSchema();
    await getPgPool().query("SELECT 1");
    return { connected: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      connected: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Unable to connect to PostgreSQL."
    };
  }
}
async function pgGetSettingsMap() {
  const { rows } = await pgQuery("SELECT key, value FROM settings");
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}
async function pgSetSetting(key, value) {
  await pgQuery(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, value]
  );
}
async function pgLogActivity(params) {
  try {
    await pgQuery(
      `INSERT INTO activity_logs (actor_type, actor_id, actor_label, action, entity_type, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        params.actorType,
        params.actorId ?? null,
        params.actorLabel.slice(0, 120),
        params.action.slice(0, 120),
        params.entityType ?? null,
        params.entityId ?? null,
        params.details ? params.details.slice(0, 600) : null,
        params.ipAddress ?? null
      ]
    );
  } catch {
  }
}
async function pgLogError(source, err, reqPath, method) {
  try {
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack?.slice(0, 2e3) ?? null : null;
    await pgQuery(
      "INSERT INTO error_logs (source, message, stack, path, method) VALUES ($1, $2, $3, $4, $5)",
      [source.slice(0, 100), message.slice(0, 500), stack, reqPath ?? null, method ?? null]
    );
  } catch {
  }
}
var Pool, poolInstance, schemaInitPromise;
var init_pg = __esm({
  "server/pg.ts"() {
    ({ Pool } = pg);
    poolInstance = null;
    schemaInitPromise = null;
  }
});

// server/routes/pgPublic.ts
var pgPublic_exports = {};
__export(pgPublic_exports, {
  default: () => pgPublic_default
});
import { Router } from "express";
var router, pgPublic_default;
var init_pgPublic = __esm({
  "server/routes/pgPublic.ts"() {
    init_pg();
    init_security();
    router = Router();
    router.get("/health", async (_req, res) => {
      const health = await checkPgHealth();
      if (!health.connected) {
        res.status(503).json({ status: "degraded", database: "unavailable", driver: "postgresql" });
        return;
      }
      const s = await pgGetSettingsMap();
      res.json({
        status: s.maintenance_mode === "true" ? "maintenance" : "operational",
        database: "connected",
        driver: "postgresql",
        latencyMs: health.latencyMs,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    });
    router.get("/public/config", async (_req, res, next) => {
      try {
        const [s, genRes, usrRes, redRes, catRes, rwRes, annRes, faqRes, redeemRes] = await Promise.all([
          pgGetSettingsMap(),
          pgQuery("SELECT COUNT(*)::text AS c FROM generation_history"),
          pgQuery("SELECT COUNT(*)::text AS c FROM users"),
          pgQuery("SELECT COUNT(*)::text AS c FROM redemption_history"),
          pgQuery(
            "SELECT id, name, slug, description, sort_order FROM reward_categories ORDER BY sort_order ASC, name ASC"
          ),
          pgQuery(`
        SELECT r.public_id, r.title, r.description, r.category_id, r.usage_type, r.expires_at,
               r.created_at, r.max_uses, r.used_count, c.name AS category_name, c.slug AS category_slug
        FROM rewards r
        LEFT JOIN reward_categories c ON c.id = r.category_id
        WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses
        ORDER BY r.created_at DESC
        LIMIT 24
      `),
          pgQuery("SELECT id, title, message, tone, created_at FROM announcements WHERE is_active = 1 ORDER BY created_at DESC LIMIT 10"),
          pgQuery("SELECT id, question, answer, sort_order FROM faqs WHERE is_active = 1 ORDER BY sort_order ASC, id ASC"),
          pgQuery(
            "SELECT expires_at FROM redeem_codes WHERE is_enabled = 1 AND is_deleted = 0 AND claim_count < max_claims"
          )
        ]);
        let homepageSections = { hero: true, stats: true, recent_rewards: true, announcements: true, faq: true };
        try {
          if (s.homepage_sections) homepageSections = { ...homepageSections, ...JSON.parse(s.homepage_sections) };
        } catch {
        }
        const catStock = {};
        let availableRewards = 0;
        const validRewards = rwRes.rows.filter((r) => !isExpiredDate(r.expires_at));
        for (const r of validRewards) {
          const rem = Math.max(0, r.max_uses - r.used_count);
          availableRewards += rem;
          if (r.category_id) catStock[r.category_id] = (catStock[r.category_id] || 0) + rem;
        }
        res.json({
          site: {
            name: s.site_name || "Crunchyroll Hub",
            tagline: s.site_tagline || "",
            logoUrl: isSafeHttpOrRelativeUrl(s.logo_url) ? s.logo_url : "",
            faviconUrl: isSafeHttpOrRelativeUrl(s.favicon_url) ? s.favicon_url : "",
            announcementBanner: s.announcement_banner || "",
            supportUsername: s.support_username || "@ruhiiiii00",
            supportUrl: isSafeHttpOrRelativeUrl(s.support_url) ? s.support_url : "https://t.me/ruhiiiii00",
            maintenanceMode: s.maintenance_mode === "true",
            maintenanceMessage: s.maintenance_message || "",
            redeemSectionEnabled: s.redeem_section_enabled !== "false",
            generatorAnimationMs: Math.min(8e3, Math.max(800, parseInt(s.generator_animation_ms || "2600", 10) || 2600)),
            defaultDailyLimit: Math.max(0, parseInt(s.default_daily_limit || "5", 10) || 5),
            dailyRewardBonusGens: Math.max(0, parseInt(s.daily_reward_bonus_gens || "1", 10) || 1),
            dailyRewardPoints: Math.max(0, parseInt(s.daily_reward_points || "25", 10) || 25),
            referralBonusGens: Math.max(0, parseInt(s.referral_bonus_gens || "2", 10) || 2),
            referralPoints: Math.max(0, parseInt(s.referral_points || "50", 10) || 50),
            homepageSections,
            termsContent: s.terms_content || "",
            privacyContent: s.privacy_content || "",
            status: s.maintenance_mode === "true" ? "maintenance" : "operational"
          },
          stats: {
            availableRewards,
            availableRedeemCodes: redeemRes.rows.filter((r) => !isExpiredDate(r.expires_at)).length,
            totalGenerations: Number(genRes.rows[0]?.c || 0),
            totalUsers: Number(usrRes.rows[0]?.c || 0),
            totalRedemptions: Number(redRes.rows[0]?.c || 0)
          },
          categories: catRes.rows.map((c) => ({ ...c, availableCount: catStock[c.id] || 0 })),
          recentRewards: validRewards.slice(0, 8).map((r) => ({
            id: r.public_id,
            title: r.title,
            description: r.description,
            usageType: r.usage_type,
            remainingUses: Math.max(0, r.max_uses - r.used_count),
            categoryName: r.category_name || "General",
            categorySlug: r.category_slug || "general",
            expiresAt: r.expires_at,
            createdAt: r.created_at
          })),
          announcements: annRes.rows,
          faqs: faqRes.rows
        });
      } catch (err) {
        next(err);
      }
    });
    router.get("/rewards/browse", async (req, res, next) => {
      try {
        const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
        const cat = typeof req.query.category === "string" ? req.query.category.trim().toLowerCase() : "";
        const { rows } = await pgQuery(`
      SELECT r.public_id, r.title, r.description, r.usage_type, r.max_uses, r.used_count,
             r.expires_at, r.created_at, c.name AS category_name, c.slug AS category_slug
      FROM rewards r
      LEFT JOIN reward_categories c ON c.id = r.category_id
      WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses
      ORDER BY r.created_at DESC
    `);
        const filtered = rows.filter((r) => !isExpiredDate(r.expires_at)).filter((r) => !cat || cat === "all" || (r.category_slug || "general") === cat).filter((r) => !q || `${r.title} ${r.description || ""} ${r.category_name || ""}`.toLowerCase().includes(q)).map((r) => ({
          id: r.public_id,
          title: r.title,
          description: r.description,
          usageType: r.usage_type,
          remainingUses: Math.max(0, r.max_uses - r.used_count),
          categoryName: r.category_name || "General",
          categorySlug: r.category_slug || "general",
          expiresAt: r.expires_at,
          createdAt: r.created_at
        }));
        res.json({ rewards: filtered });
      } catch (err) {
        next(err);
      }
    });
    pgPublic_default = router;
  }
});

// server/routes/pgUser.ts
var pgUser_exports = {};
__export(pgUser_exports, {
  default: () => pgUser_default
});
import crypto2 from "crypto";
import { Router as Router2 } from "express";
function getEffectiveDailyLimit(user, defaultLimit) {
  const base = user.custom_daily_limit !== null ? user.custom_daily_limit : defaultLimit;
  return Math.max(0, base + (user.bonus_daily_limit || 0));
}
function extractUserToken(req) {
  const custom = req.headers["x-user-token"];
  if (typeof custom === "string" && custom.trim().length > 10) return custom.trim();
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const tok = authHeader.slice(7).trim();
    if (tok.length > 10) return tok;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[USER_COOKIE_NAME] || null;
}
function verifyCsrf(req, session) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  if (!verifySameOriginOrHeader(req)) return false;
  const csrfHeader = req.headers["x-csrf-token"];
  if (typeof csrfHeader === "string" && csrfHeader.length > 0) {
    return safeCompareStrings(csrfHeader, session.csrf_token);
  }
  const hasBearer = typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Bearer ") || typeof req.headers["x-user-token"] === "string";
  return hasBearer && req.headers["x-requested-with"] === "XMLHttpRequest";
}
async function resetDailyCounterIfNeeded(user) {
  const today = todayDateString();
  if (user.daily_reset_date !== today) {
    const { rows } = await pgQuery(
      `UPDATE users SET daily_used_count = 0, daily_reset_date = $1 WHERE id = $2 RETURNING *`,
      [today, user.id]
    );
    return rows[0] || user;
  }
  return user;
}
async function serializeUser(user) {
  const settings = await pgGetSettingsMap();
  const defaultLimit = Math.max(0, parseInt(settings.default_daily_limit || "5", 10) || 5);
  const dailyLimit = getEffectiveDailyLimit(user, defaultLimit);
  const [refRes, notifRes] = await Promise.all([
    pgQuery("SELECT COUNT(*)::text AS c FROM referrals WHERE referrer_user_id = $1", [user.id]),
    pgQuery(
      `SELECT COUNT(*)::text AS c FROM notifications
       WHERE ((audience = 'user' AND user_id = $1) OR audience = 'all_users') AND is_read = 0`,
      [user.id]
    )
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
    lastActiveAt: user.last_active_at
  };
}
async function attachOptionalPgUser(req, _res, next) {
  try {
    const raw = extractUserToken(req);
    if (raw) {
      const { rows: sRows } = await pgQuery(
        `SELECT id, csrf_token, principal_id, expires_at
         FROM sessions WHERE token_hash = $1 AND principal_type = 'user' AND expires_at > NOW()`,
        [hashToken(raw)]
      );
      if (sRows[0]) {
        const { rows: uRows } = await pgQuery(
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
async function requirePgUser(req, res, next) {
  await attachOptionalPgUser(req, res, (err) => {
    if (err) {
      next(err);
      return;
    }
    if (!req.pgUser || !req.pgUserSession) {
      res.status(401).json({ error: "Authentication required. Please sign in to continue." });
      return;
    }
    if (req.pgUser.is_blocked) {
      res.status(403).json({
        error: req.pgUser.blocked_reason ? `Your account has been suspended: ${req.pgUser.blocked_reason}` : "Your account has been suspended by an administrator."
      });
      return;
    }
    if (!verifyCsrf(req, req.pgUserSession)) {
      res.status(403).json({ error: "Invalid security token. Please refresh and try again." });
      return;
    }
    void pgQuery("UPDATE users SET last_active_at = NOW() WHERE id = $1", [req.pgUser.id]);
    next();
  });
}
async function createUserSession(userId, ip, userAgent) {
  const rawToken = generateToken(32);
  const csrfToken = generateToken(24);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1e3).toISOString();
  await pgQuery(
    `INSERT INTO sessions (token_hash, csrf_token, principal_type, principal_id, ip_address, user_agent, expires_at)
     VALUES ($1, $2, 'user', $3, $4, $5, $6)`,
    [hashToken(rawToken), csrfToken, userId, ip, userAgent.slice(0, 240), expiresAt]
  );
  return { rawToken, csrfToken, expiresAt };
}
async function handlePgRedeem(req, res, whereSql, whereVal, notFoundMsg) {
  const client = await getPgPool().connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(`SELECT * FROM redeem_codes WHERE ${whereSql} AND is_deleted = 0 FOR UPDATE`, [whereVal]);
    const item = rows[0];
    if (!item || !item.is_enabled) {
      await client.query("ROLLBACK");
      res.status(404).json({ error: notFoundMsg });
      return;
    }
    if (isExpiredDate(item.expires_at)) {
      await client.query("UPDATE redeem_codes SET is_enabled = 0, updated_at = NOW() WHERE id = $1", [item.id]);
      await client.query("COMMIT");
      res.status(410).json({ error: "This redeem code has expired. Contact @ruhiiiii00 on Telegram." });
      return;
    }
    const { rows: existing } = await client.query(
      "SELECT public_id FROM redemption_history WHERE redeem_code_id = $1 AND user_id = $2 LIMIT 1",
      [item.id, req.pgUser.id]
    );
    if (existing[0] && item.usage_type === "single_use") {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "You have already redeemed this single-use code." });
      return;
    }
    if (existing[0] && item.usage_type === "reusable") {
      await client.query("COMMIT");
      res.json({
        redemptionId: existing[0].public_id,
        title: item.title,
        code: item.code,
        redeemInstructions: item.redeem_instructions || "Open the Crunchyroll redeem page and paste this code.",
        usageType: item.usage_type,
        alreadyClaimed: true
      });
      return;
    }
    if (item.claim_count >= item.max_claims) {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "This redeem code has reached its maximum claim limit." });
      return;
    }
    await client.query("UPDATE redeem_codes SET claim_count = claim_count + 1, updated_at = NOW() WHERE id = $1", [item.id]);
    const redemptionId = generatePublicId("RDM");
    await client.query(
      `INSERT INTO redemption_history (public_id, user_id, redeem_code_id, title, code_snapshot, usage_type)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [redemptionId, req.pgUser.id, item.id, item.title, item.code, item.usage_type]
    );
    await client.query(
      "UPDATE users SET total_redemptions = total_redemptions + 1, last_active_at = NOW() WHERE id = $1",
      [req.pgUser.id]
    );
    await client.query("COMMIT");
    res.json({
      redemptionId,
      title: item.title,
      code: item.code,
      redeemInstructions: item.redeem_instructions || "Open the Crunchyroll redeem page and paste this code.",
      usageType: item.usage_type,
      alreadyClaimed: false
    });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
var router2, authLimiter, rollLimiter, claimLimiter, pgUser_default;
var init_pgUser = __esm({
  "server/routes/pgUser.ts"() {
    init_http();
    init_pg();
    init_security();
    router2 = Router2();
    authLimiter = createRateLimiter("pg-user-auth", 20, 15 * 60 * 1e3);
    rollLimiter = createRateLimiter("pg-generator-roll", 15, 60 * 1e3);
    claimLimiter = createRateLimiter("pg-redeem-claim", 20, 60 * 1e3);
    router2.post(
      "/auth/register",
      authLimiter,
      asyncHandler(async (req, res) => {
        const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
        const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        const referralInput = typeof req.body?.referralCode === "string" ? req.body.referralCode.trim().toUpperCase() : "";
        if (!/^[a-zA-Z0-9_.-]{3,28}$/.test(username)) {
          res.status(400).json({ error: "Username must be 3\u201328 characters (letters, numbers, _, ., -)." });
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          res.status(400).json({ error: "Please enter a valid email address." });
          return;
        }
        if (password.length < 8 || password.length > 128) {
          res.status(400).json({ error: "Password must be between 8 and 128 characters." });
          return;
        }
        const { rows: dup } = await pgQuery(
          "SELECT id FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2) LIMIT 1",
          [email, username]
        );
        if (dup[0]) {
          res.status(409).json({ error: "An account with that email or username already exists." });
          return;
        }
        const ip = getClientIp(req);
        const settings = await pgGetSettingsMap();
        const referralBonusGens = Math.max(0, parseInt(settings.referral_bonus_gens || "2", 10) || 2);
        const referralPoints = Math.max(0, parseInt(settings.referral_points || "50", 10) || 50);
        let referrerId = null;
        if (referralInput) {
          const { rows: refRows } = await pgQuery(
            "SELECT id, is_blocked FROM users WHERE UPPER(referral_code) = $1 LIMIT 1",
            [referralInput]
          );
          if (refRows[0] && !refRows[0].is_blocked) referrerId = refRows[0].id;
        }
        const publicId = generatePublicId("USR");
        const { rows: created } = await pgQuery(
          `INSERT INTO users (public_id, username, email, password_hash, referral_code, referred_by_user_id, daily_reset_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
          [publicId, username, email, hashPassword(password), generateReferralCode(), referrerId, todayDateString()]
        );
        const user = created[0];
        if (referrerId) {
          await pgQuery(
            "INSERT INTO referrals (referrer_user_id, referred_user_id, bonus_awarded, points_awarded) VALUES ($1, $2, $3, $4)",
            [referrerId, user.id, referralBonusGens, referralPoints]
          );
          await pgQuery(
            "UPDATE users SET bonus_daily_limit = bonus_daily_limit + $1, reward_points = reward_points + $2 WHERE id = $3",
            [referralBonusGens, referralPoints, referrerId]
          );
        }
        const { rawToken, csrfToken } = await createUserSession(user.id, ip, req.headers["user-agent"] || "");
        setSessionCookie(res, req, USER_COOKIE_NAME, rawToken, 7 * 24 * 60 * 60);
        await pgLogActivity({
          actorType: "user",
          actorId: user.id,
          actorLabel: `${username} (${publicId})`,
          action: "USER_REGISTERED",
          entityType: "user",
          entityId: publicId,
          ipAddress: ip
        });
        res.status(201).json({
          user: await serializeUser(user),
          sessionToken: rawToken,
          csrfToken
        });
      })
    );
    router2.post(
      "/auth/login",
      authLimiter,
      asyncHandler(async (req, res) => {
        const identifier = typeof req.body?.identifier === "string" ? req.body.identifier.trim() : "";
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        const ip = getClientIp(req);
        if (!identifier || !password) {
          res.status(400).json({ error: "Please enter your email/username and password." });
          return;
        }
        const { rows: failRows } = await pgQuery(
          `SELECT COUNT(*)::text AS c FROM login_attempts
       WHERE scope = 'user' AND ip_address = $1 AND succeeded = 0
         AND created_at >= NOW() - INTERVAL '15 minutes'`,
          [ip]
        );
        if (Number(failRows[0]?.c || 0) >= 8) {
          res.status(429).json({ error: "Too many failed login attempts. Please wait 15 minutes." });
          return;
        }
        const { rows } = await pgQuery(
          "SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1) LIMIT 1",
          [identifier]
        );
        const user = rows[0];
        if (!user || !verifyPassword(password, user.password_hash)) {
          await pgQuery(
            "INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES ($1, $2, $3, 0)",
            ["user", identifier.slice(0, 100), ip]
          );
          res.status(401).json({ error: "Invalid credentials. Please check your username/email and password." });
          return;
        }
        if (user.is_blocked) {
          res.status(403).json({
            error: user.blocked_reason ? `Account suspended: ${user.blocked_reason}` : "Your account has been suspended."
          });
          return;
        }
        await pgQuery(
          "INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES ($1, $2, $3, 1)",
          ["user", identifier.slice(0, 100), ip]
        );
        const refreshed = await resetDailyCounterIfNeeded(user);
        await pgQuery("UPDATE users SET last_active_at = NOW() WHERE id = $1", [user.id]);
        const { rawToken, csrfToken } = await createUserSession(user.id, ip, req.headers["user-agent"] || "");
        setSessionCookie(res, req, USER_COOKIE_NAME, rawToken, 7 * 24 * 60 * 60);
        res.json({
          user: await serializeUser(refreshed),
          sessionToken: rawToken,
          csrfToken
        });
      })
    );
    router2.post(
      "/auth/logout",
      asyncHandler(async (req, res) => {
        const raw = extractUserToken(req);
        if (raw) {
          await pgQuery("DELETE FROM sessions WHERE token_hash = $1 AND principal_type = 'user'", [hashToken(raw)]);
        }
        clearSessionCookie(res, req, USER_COOKIE_NAME);
        res.json({ ok: true });
      })
    );
    router2.get(
      "/auth/me",
      requirePgUser,
      asyncHandler(async (req, res) => {
        res.json({
          user: await serializeUser(req.pgUser),
          csrfToken: req.pgUserSession.csrf_token
        });
      })
    );
    router2.patch(
      "/user/profile",
      requirePgUser,
      asyncHandler(async (req, res) => {
        const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
        if (!/^[a-zA-Z0-9_.-]{3,28}$/.test(username)) {
          res.status(400).json({ error: "Username must be 3\u201328 characters." });
          return;
        }
        const { rows: dup } = await pgQuery(
          "SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND id != $2 LIMIT 1",
          [username, req.pgUser.id]
        );
        if (dup[0]) {
          res.status(409).json({ error: "That username is already in use." });
          return;
        }
        const { rows } = await pgQuery(
          "UPDATE users SET username = $1, last_active_at = NOW() WHERE id = $2 RETURNING *",
          [username, req.pgUser.id]
        );
        res.json({ user: await serializeUser(rows[0]) });
      })
    );
    router2.post(
      "/user/daily-reward",
      requirePgUser,
      asyncHandler(async (req, res) => {
        const user = req.pgUser;
        const today = todayDateString();
        if (user.last_daily_reward_date === today) {
          res.status(409).json({ error: "You have already claimed today\u2019s daily reward." });
          return;
        }
        const settings = await pgGetSettingsMap();
        const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
        const newStreak = user.last_daily_reward_date === yesterday ? user.streak_days + 1 : 1;
        const bonusGens = Math.max(1, parseInt(settings.daily_reward_bonus_gens || "1", 10) || 1);
        const basePoints = Math.max(5, parseInt(settings.daily_reward_points || "25", 10) || 25);
        const pointsAwarded = basePoints + Math.min(50, (newStreak - 1) * 5);
        await pgQuery(
          `INSERT INTO daily_rewards (user_id, claim_date, bonus_generations, points_awarded, streak_day)
       VALUES ($1, $2, $3, $4, $5)`,
          [user.id, today, bonusGens, pointsAwarded, newStreak]
        );
        const { rows } = await pgQuery(
          `UPDATE users SET bonus_daily_limit = bonus_daily_limit + $1, reward_points = reward_points + $2,
       streak_days = $3, last_daily_reward_date = $4 WHERE id = $5 RETURNING *`,
          [bonusGens, pointsAwarded, newStreak, today, user.id]
        );
        res.json({
          reward: { bonusGens, pointsAwarded, streakDay: newStreak },
          user: await serializeUser(rows[0])
        });
      })
    );
    router2.get("/user/referrals", requirePgUser, asyncHandler(async (req, res) => {
      const { rows } = await pgQuery(
        `SELECT r.id, r.bonus_awarded, r.points_awarded, r.created_at,
            u.public_id AS referred_public_id, u.username AS referred_username
     FROM referrals r JOIN users u ON u.id = r.referred_user_id
     WHERE r.referrer_user_id = $1 ORDER BY r.created_at DESC`,
        [req.pgUser.id]
      );
      res.json({ referralCode: req.pgUser.referral_code, referrals: rows });
    }));
    router2.get("/user/notifications", requirePgUser, asyncHandler(async (req, res) => {
      const { rows } = await pgQuery(
        `SELECT id, title, message, severity, is_read, audience, created_at
     FROM notifications WHERE (audience = 'user' AND user_id = $1) OR audience = 'all_users'
     ORDER BY created_at DESC LIMIT 50`,
        [req.pgUser.id]
      );
      res.json({ notifications: rows });
    }));
    router2.post("/user/notifications/read-all", requirePgUser, asyncHandler(async (req, res) => {
      await pgQuery("UPDATE notifications SET is_read = 1 WHERE audience = 'user' AND user_id = $1", [req.pgUser.id]);
      res.json({ ok: true });
    }));
    router2.get("/user/generations", requirePgUser, asyncHandler(async (req, res) => {
      const { rows } = await pgQuery(
        `SELECT public_id, reward_title, category_name, code_snapshot, redeem_instructions, created_at
     FROM generation_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [req.pgUser.id]
      );
      res.json({ generations: rows });
    }));
    router2.get("/user/redemptions", requirePgUser, asyncHandler(async (req, res) => {
      const { rows } = await pgQuery(
        `SELECT public_id, title, code_snapshot, usage_type, created_at
     FROM redemption_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [req.pgUser.id]
      );
      res.json({ redemptions: rows });
    }));
    router2.get("/user/copy-history", requirePgUser, asyncHandler(async (req, res) => {
      const { rows } = await pgQuery(
        `SELECT id, source_type, label, code_preview, created_at
     FROM copy_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [req.pgUser.id]
      );
      res.json({ history: rows });
    }));
    router2.post("/user/copy-history", requirePgUser, asyncHandler(async (req, res) => {
      const sourceType = req.body?.sourceType;
      const label = typeof req.body?.label === "string" ? req.body.label.trim().slice(0, 100) : "";
      const codePreview = typeof req.body?.codePreview === "string" ? req.body.codePreview.trim().slice(0, 80) : "";
      if (!["generation", "redeem", "referral"].includes(sourceType) || !label || !codePreview) {
        res.status(400).json({ error: "Invalid copy event payload." });
        return;
      }
      await pgQuery(
        "INSERT INTO copy_history (user_id, source_type, label, code_preview) VALUES ($1, $2, $3, $4)",
        [req.pgUser.id, sourceType, label, codePreview]
      );
      res.json({ ok: true });
    }));
    router2.post(
      "/generator/roll",
      requirePgUser,
      rollLimiter,
      asyncHandler(async (req, res) => {
        const settings = await pgGetSettingsMap();
        if (settings.maintenance_mode === "true") {
          res.status(503).json({
            error: settings.maintenance_message || "The generator is currently paused for maintenance."
          });
          return;
        }
        const categorySlug = typeof req.body?.category === "string" && req.body.category.trim() !== "all" ? req.body.category.trim().toLowerCase() : null;
        const defaultLimit = Math.max(0, parseInt(settings.default_daily_limit || "5", 10) || 5);
        const client = await getPgPool().connect();
        try {
          await client.query("BEGIN");
          const { rows: uRows } = await client.query("SELECT * FROM users WHERE id = $1 FOR UPDATE", [
            req.pgUser.id
          ]);
          const freshUser = uRows[0];
          if (!freshUser || freshUser.is_blocked) {
            await client.query("ROLLBACK");
            res.status(403).json({ error: "Your account is not eligible to generate rewards." });
            return;
          }
          const dailyLimit = getEffectiveDailyLimit(freshUser, defaultLimit);
          if (freshUser.daily_used_count >= dailyLimit) {
            await client.query("ROLLBACK");
            res.status(429).json({
              error: `Daily generation limit reached (${freshUser.daily_used_count}/${dailyLimit}).`
            });
            return;
          }
          const { rows: candidates } = await client.query(`
        SELECT r.id, r.title, r.code, r.redeem_instructions, r.usage_type, r.max_uses, r.used_count,
               r.expires_at, c.name AS category_name, c.slug AS category_slug
        FROM rewards r
        LEFT JOIN reward_categories c ON c.id = r.category_id
        WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses
        FOR UPDATE OF r SKIP LOCKED
      `);
          const valid = candidates.filter(
            (r) => !isExpiredDate(r.expires_at) && (!categorySlug || (r.category_slug || "general") === categorySlug)
          );
          if (valid.length === 0) {
            await client.query("ROLLBACK");
            res.status(409).json({
              error: "Inventory is currently empty. Please check back once administrators restock."
            });
            return;
          }
          const chosen = valid[valid.length === 1 ? 0 : crypto2.randomInt(0, valid.length)];
          await client.query("UPDATE rewards SET used_count = used_count + 1, updated_at = NOW() WHERE id = $1", [
            chosen.id
          ]);
          const genPublicId = generatePublicId("GEN");
          const createdAt = (/* @__PURE__ */ new Date()).toISOString();
          const categoryName = chosen.category_name || "General";
          const redeemInstructions = chosen.redeem_instructions || "Visit the official Crunchyroll redemption portal, sign in, enter this code, and confirm activation.";
          await client.query(
            `INSERT INTO generation_history (public_id, user_id, reward_id, reward_title, category_name, code_snapshot, redeem_instructions, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [genPublicId, freshUser.id, chosen.id, chosen.title, categoryName, chosen.code, redeemInstructions, createdAt]
          );
          await client.query(
            `UPDATE users SET daily_used_count = daily_used_count + 1, total_generations = total_generations + 1, last_active_at = NOW() WHERE id = $1`,
            [freshUser.id]
          );
          const { rows: remRows } = await client.query(
            `SELECT COALESCE(SUM(max_uses - used_count), 0)::text AS c FROM rewards WHERE is_enabled = 1 AND is_deleted = 0 AND used_count < max_uses`
          );
          await client.query("COMMIT");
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
            totalGenerations: freshUser.total_generations + 1
          });
        } catch (err) {
          await client.query("ROLLBACK");
          throw err;
        } finally {
          client.release();
        }
      })
    );
    router2.get("/redeem/codes", attachOptionalPgUser, asyncHandler(async (req, res) => {
      const settings = await pgGetSettingsMap();
      if (settings.redeem_section_enabled === "false") {
        res.json({ enabled: false, codes: [] });
        return;
      }
      const { rows } = await pgQuery("SELECT * FROM redeem_codes WHERE is_enabled = 1 AND is_deleted = 0 ORDER BY created_at DESC");
      const claimed = /* @__PURE__ */ new Set();
      if (req.pgUser) {
        const { rows: cRows } = await pgQuery(
          "SELECT redeem_code_id FROM redemption_history WHERE user_id = $1 AND redeem_code_id IS NOT NULL",
          [req.pgUser.id]
        );
        for (const c of cRows) claimed.add(c.redeem_code_id);
      }
      res.json({
        enabled: true,
        codes: rows.filter((r) => !isExpiredDate(r.expires_at)).filter((r) => r.claim_count < r.max_claims || claimed.has(r.id)).map((r) => {
          const claimedByUser = claimed.has(r.id);
          const showPlain = r.usage_type === "reusable" || claimedByUser;
          return {
            id: r.public_id,
            title: r.title,
            description: r.description,
            displayCode: showPlain ? r.code : maskSecretCode(r.code),
            isRevealed: showPlain,
            redeemInstructions: r.redeem_instructions || "Open the Crunchyroll redeem page, paste this code, and confirm.",
            usageType: r.usage_type,
            maxClaims: r.max_claims,
            claimCount: r.claim_count,
            remainingClaims: Math.max(0, r.max_claims - r.claim_count),
            expiresAt: r.expires_at,
            claimedByUser,
            isDepleted: r.claim_count >= r.max_claims,
            createdAt: r.created_at
          };
        })
      });
    }));
    router2.post("/redeem/claim", requirePgUser, claimLimiter, asyncHandler(async (req, res) => {
      const id = typeof req.body?.id === "string" ? req.body.id.trim() : "";
      if (!id) {
        res.status(400).json({ error: "Invalid promotional code identifier." });
        return;
      }
      await handlePgRedeem(req, res, "public_id = $1", id, "This promotional code is no longer available.");
    }));
    router2.post("/redeem/submit", requirePgUser, claimLimiter, asyncHandler(async (req, res) => {
      const rawCode = typeof req.body?.code === "string" ? req.body.code.trim() : "";
      if (!rawCode || rawCode.length < 3 || rawCode.length > 100) {
        res.status(400).json({ error: "Please enter a valid redeem code." });
        return;
      }
      await handlePgRedeem(
        req,
        res,
        "LOWER(code) = LOWER($1)",
        rawCode,
        "Invalid or inactive redeem code. Contact @ruhiiiii00 on Telegram to get a valid code."
      );
    }));
    pgUser_default = router2;
  }
});

// server/routes/pgAdmin.ts
var pgAdmin_exports = {};
__export(pgAdmin_exports, {
  default: () => pgAdmin_default
});
import { Router as Router3 } from "express";
function serializeAdmin(a) {
  return {
    id: a.id,
    publicId: a.public_id,
    username: a.username,
    email: a.email,
    role: a.role,
    isActive: Boolean(a.is_active),
    createdAt: a.created_at,
    lastLoginAt: a.last_login_at
  };
}
function slugify(input) {
  return input.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}
function extractAdminToken(req) {
  const custom = req.headers["x-admin-token"];
  if (typeof custom === "string" && custom.trim().length > 10) return custom.trim();
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const tok = authHeader.slice(7).trim();
    if (tok.length > 10) return tok;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[ADMIN_COOKIE_NAME]) return cookies[ADMIN_COOKIE_NAME];
  return null;
}
function verifyCsrf2(req, session) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  if (!verifySameOriginOrHeader(req)) return false;
  const csrfHeader = req.headers["x-csrf-token"];
  if (typeof csrfHeader === "string" && csrfHeader.length > 0) {
    return safeCompareStrings(csrfHeader, session.csrf_token);
  }
  const hasBearer = typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Bearer ") || typeof req.headers["x-admin-token"] === "string";
  return hasBearer && req.headers["x-requested-with"] === "XMLHttpRequest";
}
async function createAdminSession(adminId, ip, userAgent) {
  const rawToken = generateToken(32);
  const csrfToken = generateToken(24);
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1e3).toISOString();
  await pgQuery(
    `INSERT INTO sessions (token_hash, csrf_token, principal_type, principal_id, ip_address, user_agent, expires_at)
     VALUES ($1, $2, 'admin', $3, $4, $5, $6)`,
    [hashToken(rawToken), csrfToken, adminId, ip, userAgent.slice(0, 240), expiresAt]
  );
  return { rawToken, csrfToken, expiresAt };
}
async function requirePgAdmin(req, res, next) {
  try {
    const raw = extractAdminToken(req);
    if (!raw) {
      res.status(401).json({ error: "Administrator authentication required." });
      return;
    }
    const { rows: sessRows } = await pgQuery(
      `SELECT id, csrf_token, principal_id, expires_at
       FROM sessions
       WHERE token_hash = $1 AND principal_type = 'admin' AND expires_at > NOW()`,
      [hashToken(raw)]
    );
    const session = sessRows[0];
    if (!session) {
      res.status(401).json({ error: "Admin session expired or invalid. Please sign in again." });
      return;
    }
    const { rows: adminRows } = await pgQuery(
      `SELECT id, public_id, username, email, role, is_active, created_at, last_login_at
       FROM admins WHERE id = $1`,
      [session.principal_id]
    );
    const admin = adminRows[0];
    if (!admin || !admin.is_active) {
      res.status(403).json({ error: "Administrator account is disabled or no longer exists." });
      return;
    }
    if (!verifyCsrf2(req, session)) {
      res.status(403).json({ error: "Invalid CSRF token. Please refresh and sign in again." });
      return;
    }
    req.pgAdmin = admin;
    req.pgAdminSession = session;
    next();
  } catch (err) {
    await pgLogError("pg_require_admin", err, req.path, req.method);
    res.status(500).json({ error: "Unable to verify administrator session." });
  }
}
function requireRole(roles) {
  return (req, res, next) => {
    if (!req.pgAdmin || !roles.includes(req.pgAdmin.role)) {
      res.status(403).json({ error: "You do not have permission to perform this action." });
      return;
    }
    next();
  };
}
function asyncHandler2(fn) {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}
async function getPgAvailableRewardCount() {
  const { rows } = await pgQuery(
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
var router3, adminAuthLimiter, pgAdmin_default;
var init_pgAdmin = __esm({
  "server/routes/pgAdmin.ts"() {
    init_pg();
    init_http();
    init_security();
    router3 = Router3();
    adminAuthLimiter = createRateLimiter("pg-admin-auth", 15, 15 * 60 * 1e3);
    router3.get(
      "/auth/status",
      asyncHandler2(async (_req, res) => {
        await ensurePgSchema();
        const envCfg = getEnvAdminConfig();
        const { rows } = await pgQuery("SELECT COUNT(*)::text AS c FROM admins");
        const adminCount = Number(rows[0]?.c || 0);
        res.json({
          needsSetup: adminCount === 0 && !envCfg.configured,
          envPasscodeConfigured: envCfg.configured,
          hasAdmins: adminCount > 0,
          databaseDriver: "postgresql",
          databaseConfigured: true
        });
      })
    );
    router3.post(
      "/auth/setup",
      adminAuthLimiter,
      asyncHandler2(async (req, res) => {
        const envCfg = getEnvAdminConfig();
        if (envCfg.configured) {
          res.status(403).json({
            error: "Initial admin credentials are configured via server environment variables. Sign in directly."
          });
          return;
        }
        const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
        const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
          res.status(400).json({ error: "Username must be 3\u201332 characters (letters, numbers, _, ., -)." });
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          res.status(400).json({ error: "Please provide a valid administrator email address." });
          return;
        }
        if (password.length < 10 || password.length > 128) {
          res.status(400).json({ error: "Administrator password must be at least 10 characters long." });
          return;
        }
        await ensurePgSchema();
        const { rows: existing } = await pgQuery("SELECT COUNT(*)::text AS c FROM admins");
        if (Number(existing[0]?.c || 0) > 0) {
          res.status(409).json({ error: "Initial administrator account has already been claimed." });
          return;
        }
        const publicId = generatePublicId("ADM");
        const hash = hashPassword(password);
        const { rows: inserted } = await pgQuery(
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
          req.headers["user-agent"] || ""
        );
        setSessionCookie(res, req, ADMIN_COOKIE_NAME, rawToken, 12 * 60 * 60);
        await pgLogActivity({
          actorType: "admin",
          actorId: admin.id,
          actorLabel: `${admin.username} (${admin.public_id})`,
          action: "INITIAL_ADMIN_SETUP",
          entityType: "admin",
          entityId: admin.public_id,
          details: "Claimed initial super_admin account in PostgreSQL",
          ipAddress: ip
        });
        res.status(201).json({
          admin: serializeAdmin(admin),
          sessionToken: rawToken,
          csrfToken,
          expiresAt
        });
      })
    );
    router3.post(
      "/auth/login",
      adminAuthLimiter,
      asyncHandler2(async (req, res) => {
        const identifier = typeof req.body?.identifier === "string" ? req.body.identifier.trim() : "";
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        const ip = getClientIp(req);
        if (!password) {
          res.status(400).json({ error: "Password is required." });
          return;
        }
        await ensurePgSchema();
        const { rows: failRows } = await pgQuery(
          `SELECT COUNT(*)::text AS c FROM login_attempts
       WHERE scope = 'admin' AND ip_address = $1 AND succeeded = 0
         AND created_at >= NOW() - INTERVAL '15 minutes'`,
          [ip]
        );
        if (Number(failRows[0]?.c || 0) >= 5) {
          await pgLogActivity({
            actorType: "system",
            actorLabel: "Security Guard",
            action: "ADMIN_LOGIN_LOCKOUT",
            details: `Locked out IP ${ip} after repeated failed login attempts`,
            ipAddress: ip
          });
          res.status(429).json({
            error: "Too many failed administrator login attempts. Access is temporarily locked for 15 minutes."
          });
          return;
        }
        const envCfg = getEnvAdminConfig();
        let authenticated = null;
        if (envCfg.configured && safeCompareStrings(password, envCfg.password)) {
          const idLower = identifier.toLowerCase();
          const matchesEnv = !idLower || idLower === envCfg.username.toLowerCase() || idLower === envCfg.email || idLower === "admin";
          if (matchesEnv) {
            const { rows } = await pgQuery(
              `SELECT id, public_id, username, email, role, is_active, created_at, last_login_at
           FROM admins WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2) LIMIT 1`,
              [envCfg.email, envCfg.username]
            );
            if (rows[0]) {
              const { rows: updated } = await pgQuery(
                `UPDATE admins SET is_active = 1, role = 'super_admin', last_login_at = NOW()
             WHERE id = $1
             RETURNING id, public_id, username, email, role, is_active, created_at, last_login_at`,
                [rows[0].id]
              );
              authenticated = updated[0];
            } else {
              const publicId = generatePublicId("ADM");
              const { rows: created } = await pgQuery(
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
          const { rows } = await pgQuery(
            `SELECT id, public_id, username, email, password_hash, role, is_active, created_at, last_login_at
         FROM admins
         WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1)
         LIMIT 1`,
            [identifier]
          );
          const record = rows[0];
          if (record && record.is_active && verifyPassword(password, record.password_hash)) {
            const { rows: updated } = await pgQuery(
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
            "INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES ($1, $2, $3, 0)",
            ["admin", identifier.slice(0, 100) || "empty", ip]
          );
          res.status(401).json({ error: "Invalid administrator username or password." });
          return;
        }
        await pgQuery(
          "INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES ($1, $2, $3, 1)",
          ["admin", authenticated.email, ip]
        );
        const { rawToken, csrfToken, expiresAt } = await createAdminSession(
          authenticated.id,
          ip,
          req.headers["user-agent"] || ""
        );
        setSessionCookie(res, req, ADMIN_COOKIE_NAME, rawToken, 12 * 60 * 60);
        await pgLogActivity({
          actorType: "admin",
          actorId: authenticated.id,
          actorLabel: `${authenticated.username} (${authenticated.public_id})`,
          action: "ADMIN_LOGIN",
          entityType: "admin",
          entityId: authenticated.public_id,
          ipAddress: ip
        });
        res.json({
          admin: serializeAdmin(authenticated),
          sessionToken: rawToken,
          csrfToken,
          expiresAt
        });
      })
    );
    router3.post(
      "/auth/logout",
      asyncHandler2(async (req, res) => {
        const raw = extractAdminToken(req);
        if (raw) {
          await pgQuery("DELETE FROM sessions WHERE token_hash = $1 AND principal_type = 'admin'", [
            hashToken(raw)
          ]);
        }
        clearSessionCookie(res, req, ADMIN_COOKIE_NAME);
        res.json({ ok: true });
      })
    );
    router3.use(requirePgAdmin);
    router3.get("/auth/me", (req, res) => {
      res.json({
        admin: serializeAdmin(req.pgAdmin),
        csrfToken: req.pgAdminSession.csrf_token,
        expiresAt: req.pgAdminSession.expires_at
      });
    });
    router3.get(
      "/system/status",
      asyncHandler2(async (_req, res) => {
        const health = await checkPgHealth();
        const envCfg = getEnvAdminConfig();
        res.json({
          backendStatus: "operational",
          databaseDriver: "postgresql",
          databaseStatus: health.connected ? "connected" : "error",
          databaseLatencyMs: health.latencyMs,
          databaseError: health.error || null,
          authStatus: envCfg.configured ? "env_provisioned" : "db_managed",
          environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "development",
          envChecks: {
            databaseUrlConfigured: true,
            adminPasswordEnvConfigured: envCfg.configured,
            sessionSecretConfigured: Boolean(process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16)
          },
          checkedAt: (/* @__PURE__ */ new Date()).toISOString()
        });
      })
    );
    router3.get(
      "/analytics",
      asyncHandler2(async (_req, res) => {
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
          alertsRes
        ] = await Promise.all([
          pgQuery("SELECT COUNT(*)::text AS c FROM users"),
          pgQuery("SELECT COUNT(*)::text AS c FROM users WHERE is_blocked = 1"),
          pgQuery(`
        SELECT
          COUNT(*)::text AS total,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 day')::text AS day,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::text AS week,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::text AS month
        FROM generation_history
      `),
          pgQuery("SELECT COUNT(*)::text AS c FROM redemption_history"),
          pgQuery(`
        SELECT
          COUNT(*) FILTER (WHERE is_deleted = 0)::text AS total,
          COUNT(*) FILTER (WHERE is_deleted = 0 AND is_enabled = 1)::text AS active,
          COUNT(*) FILTER (WHERE is_deleted = 0 AND is_enabled = 0)::text AS disabled
        FROM rewards
      `),
          pgGetSettingsMap(),
          pgQuery(`
        SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*)::text AS count
        FROM generation_history
        WHERE created_at >= NOW() - INTERVAL '13 days'
        GROUP BY day
      `),
          pgQuery(`
        SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*)::text AS count
        FROM redemption_history
        WHERE created_at >= NOW() - INTERVAL '13 days'
        GROUP BY day
      `),
          pgQuery(`
        SELECT c.name,
               COUNT(r.id)::text AS entries,
               COALESCE(SUM(CASE WHEN r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses THEN (r.max_uses - r.used_count) ELSE 0 END), 0)::text AS available,
               COALESCE(SUM(r.used_count), 0)::text AS used
        FROM reward_categories c
        LEFT JOIN rewards r ON r.category_id = c.id AND r.is_deleted = 0
        GROUP BY c.id
        ORDER BY c.sort_order ASC, c.name ASC
      `),
          pgQuery("SELECT id, actor_type, actor_label, action, entity_type, entity_id, details, created_at FROM activity_logs ORDER BY created_at DESC LIMIT 20"),
          pgQuery("SELECT id, actor_type, actor_label, action, entity_type, entity_id, details, created_at FROM activity_logs WHERE actor_type = 'admin' ORDER BY created_at DESC LIMIT 12"),
          pgQuery("SELECT id, title, message, severity, is_read, created_at FROM notifications WHERE audience = 'admin' ORDER BY created_at DESC LIMIT 15")
        ]);
        const activeInventory = await getPgAvailableRewardCount();
        const threshold = Math.max(1, parseInt(settingsMap.low_stock_threshold || "5", 10) || 5);
        const genMap = new Map(genDaysRes.rows.map((r) => [r.day, Number(r.count)]));
        const redMap = new Map(redDaysRes.rows.map((r) => [r.day, Number(r.count)]));
        const activitySeries = [];
        for (let i = 13; i >= 0; i--) {
          const d = new Date(Date.now() - i * 864e5);
          const iso = d.toISOString().slice(0, 10);
          activitySeries.push({
            date: iso,
            label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
            generations: genMap.get(iso) || 0,
            redemptions: redMap.get(iso) || 0,
            users: 0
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
            isLowStock: activeInventory <= threshold
          },
          activitySeries,
          categoryStats: catStatsRes.rows.map((c) => ({
            name: c.name,
            entries: Number(c.entries),
            available: Number(c.available),
            used: Number(c.used)
          })),
          recentActivity: recentActRes.rows,
          recentAdminActions: recentAdminRes.rows,
          adminAlerts: alertsRes.rows
        });
      })
    );
    router3.post(
      "/alerts/read-all",
      asyncHandler2(async (_req, res) => {
        await pgQuery("UPDATE notifications SET is_read = 1 WHERE audience = 'admin'");
        res.json({ ok: true });
      })
    );
    router3.get(
      "/categories",
      asyncHandler2(async (_req, res) => {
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
    router3.post(
      "/categories",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
        const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
        const sortOrder = Number.isFinite(Number(req.body?.sortOrder)) ? Number(req.body.sortOrder) : 0;
        if (!name || name.length > 60) {
          res.status(400).json({ error: "Category name is required (max 60 characters)." });
          return;
        }
        const slug = slugify(name);
        const { rows: dup } = await pgQuery(
          "SELECT id FROM reward_categories WHERE LOWER(name) = LOWER($1) OR slug = $2 LIMIT 1",
          [name, slug]
        );
        if (dup[0]) {
          res.status(409).json({ error: "A category with that name already exists." });
          return;
        }
        const { rows } = await pgQuery(
          "INSERT INTO reward_categories (name, slug, description, sort_order) VALUES ($1, $2, $3, $4) RETURNING id",
          [name, slug, description || null, sortOrder]
        );
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "CATEGORY_CREATED",
          entityType: "category",
          entityId: String(rows[0].id),
          details: name,
          ipAddress: getClientIp(req)
        });
        res.status(201).json({ id: rows[0].id, name, slug, description, sort_order: sortOrder });
      })
    );
    router3.delete(
      "/categories/:id",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id)) {
          res.status(400).json({ error: "Invalid category ID." });
          return;
        }
        await pgQuery("DELETE FROM reward_categories WHERE id = $1", [id]);
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "CATEGORY_DELETED",
          entityType: "category",
          entityId: String(id),
          ipAddress: getClientIp(req)
        });
        res.json({ ok: true });
      })
    );
    router3.get(
      "/rewards",
      asyncHandler2(async (req, res) => {
        const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
        const status = typeof req.query.status === "string" ? req.query.status : "all";
        const { rows } = await pgQuery(`
      SELECT r.*, c.name AS category_name
      FROM rewards r
      LEFT JOIN reward_categories c ON c.id = r.category_id
      WHERE r.is_deleted = 0
      ORDER BY r.created_at DESC
    `);
        const enriched = rows.map(
          (r) => {
            const expired = isExpiredDate(r.expires_at);
            const depleted = Number(r.used_count) >= Number(r.max_uses);
            return {
              ...r,
              is_expired: expired,
              is_depleted: depleted,
              remaining_uses: Math.max(0, Number(r.max_uses) - Number(r.used_count))
            };
          }
        );
        const stats = {
          total: enriched.length,
          active: enriched.filter((r) => Boolean(r.is_enabled) && !r.is_expired && !r.is_depleted).length,
          disabled: enriched.filter((r) => !r.is_enabled).length,
          depleted: enriched.filter((r) => r.is_depleted).length,
          expired: enriched.filter((r) => r.is_expired).length
        };
        const filtered = enriched.filter((r) => {
          if (status === "available" && (!r.is_enabled || r.is_expired || r.is_depleted)) return false;
          if (status === "disabled" && Boolean(r.is_enabled)) return false;
          if (status === "depleted" && !r.is_depleted) return false;
          if (status === "expired" && !r.is_expired) return false;
          if (q) {
            const hay = `${String(r.title || "")} ${String(r.code || "")} ${String(r.category_name || "")} ${String(r.public_id || "")}`.toLowerCase();
            return hay.includes(q);
          }
          return true;
        });
        res.json({ rewards: filtered, stats });
      })
    );
    router3.post(
      "/rewards",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
        const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
        const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
        const redeemInstructions = typeof req.body?.redeemInstructions === "string" ? req.body.redeemInstructions.trim() : "";
        const categoryId = req.body?.categoryId ? parseInt(String(req.body.categoryId), 10) : null;
        const usageType = req.body?.usageType === "reusable" ? "reusable" : "single_use";
        const maxUses = usageType === "single_use" ? 1 : Math.max(1, Math.min(1e5, parseInt(String(req.body?.maxUses || 10), 10) || 10));
        const expiresAt = typeof req.body?.expiresAt === "string" && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
        const isEnabled = req.body?.isEnabled === false ? 0 : 1;
        if (!title || !code) {
          res.status(400).json({ error: "Record title and code/identifier are required." });
          return;
        }
        const { rows: dup } = await pgQuery(
          "SELECT is_deleted FROM rewards WHERE LOWER(code) = LOWER($1) LIMIT 1",
          [code]
        );
        if (dup[0]) {
          res.status(409).json({
            error: dup[0].is_deleted ? "This code already existed in archived records." : "Duplicate code detected in inventory."
          });
          return;
        }
        const publicId = generatePublicId("RWD");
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
            req.pgAdmin.id
          ]
        );
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "REWARD_ADDED",
          entityType: "reward",
          entityId: publicId,
          details: `Added "${title}" (${usageType}, max ${maxUses})`,
          ipAddress: getClientIp(req)
        });
        res.status(201).json({ publicId });
      })
    );
    router3.patch(
      "/rewards/:id",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const id = parseInt(req.params.id, 10);
        const { rows } = await pgQuery(
          "SELECT * FROM rewards WHERE id = $1 AND is_deleted = 0",
          [id]
        );
        const existing = rows[0];
        if (!existing) {
          res.status(404).json({ error: "Record not found." });
          return;
        }
        const title = typeof req.body?.title === "string" ? req.body.title.trim() : String(existing.title);
        const description = req.body?.description !== void 0 ? String(req.body.description || "").trim() || null : existing.description;
        const redeemInstructions = req.body?.redeemInstructions !== void 0 ? String(req.body.redeemInstructions || "").trim() || null : existing.redeem_instructions;
        const categoryId = req.body?.categoryId !== void 0 ? req.body.categoryId ? parseInt(String(req.body.categoryId), 10) : null : existing.category_id;
        const usageType = req.body?.usageType === "reusable" ? "reusable" : req.body?.usageType === "single_use" ? "single_use" : existing.usage_type;
        const maxUses = usageType === "single_use" ? 1 : req.body?.maxUses !== void 0 ? Math.max(1, parseInt(String(req.body.maxUses), 10) || 1) : Number(existing.max_uses);
        const isEnabled = req.body?.isEnabled !== void 0 ? req.body.isEnabled ? 1 : 0 : Number(existing.is_enabled);
        const expiresAt = req.body?.expiresAt !== void 0 ? String(req.body.expiresAt || "").trim() || null : existing.expires_at;
        await pgQuery(
          `UPDATE rewards
       SET title = $1, description = $2, category_id = $3, redeem_instructions = $4,
           usage_type = $5, max_uses = $6, is_enabled = $7, expires_at = $8, updated_at = NOW()
       WHERE id = $9`,
          [title, description, categoryId, redeemInstructions, usageType, maxUses, isEnabled, expiresAt, id]
        );
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "REWARD_UPDATED",
          entityType: "reward",
          entityId: String(existing.public_id),
          details: `Updated "${title}" (enabled=${isEnabled})`,
          ipAddress: getClientIp(req)
        });
        res.json({ ok: true });
      })
    );
    router3.delete(
      "/rewards/:id",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const id = parseInt(req.params.id, 10);
        const { rows } = await pgQuery(
          "SELECT public_id, title FROM rewards WHERE id = $1",
          [id]
        );
        if (!rows[0]) {
          res.status(404).json({ error: "Record not found." });
          return;
        }
        await pgQuery(
          "UPDATE rewards SET is_deleted = 1, is_enabled = 0, updated_at = NOW() WHERE id = $1",
          [id]
        );
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "REWARD_DELETED",
          entityType: "reward",
          entityId: rows[0].public_id,
          details: `Soft-deleted "${rows[0].title}"`,
          ipAddress: getClientIp(req)
        });
        res.json({ ok: true });
      })
    );
    router3.post(
      "/rewards/bulk",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
        const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
        const redeemInstructions = typeof req.body?.redeemInstructions === "string" ? req.body.redeemInstructions.trim() : "";
        const categoryId = req.body?.categoryId ? parseInt(String(req.body.categoryId), 10) : null;
        const usageType = req.body?.usageType === "reusable" ? "reusable" : "single_use";
        const maxUses = usageType === "single_use" ? 1 : Math.max(1, parseInt(String(req.body?.maxUses || 10), 10) || 10);
        const expiresAt = typeof req.body?.expiresAt === "string" && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
        const lines = String(req.body?.codesText || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (!title || lines.length === 0) {
          res.status(400).json({ error: "Provide a title and at least one code per line." });
          return;
        }
        let added = 0;
        const duplicates = [];
        const seen = /* @__PURE__ */ new Set();
        for (const code of lines.slice(0, 1e3)) {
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
              generatePublicId("RWD"),
              title,
              description || null,
              Number.isFinite(categoryId) ? categoryId : null,
              code,
              redeemInstructions || null,
              usageType,
              maxUses,
              expiresAt,
              req.pgAdmin.id
            ]
          );
          if (rowCount && rowCount > 0) added++;
          else duplicates.push(code);
        }
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "REWARDS_BULK_ADDED",
          entityType: "reward",
          details: `Imported ${added} records for "${title}", skipped ${duplicates.length} duplicates`,
          ipAddress: getClientIp(req)
        });
        res.json({ added, skippedDuplicates: duplicates.length, duplicates: duplicates.slice(0, 20) });
      })
    );
    router3.post(
      "/rewards/import-csv",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const csvText = typeof req.body?.csvText === "string" ? req.body.csvText : "";
        const rows = parseCsvLines(csvText);
        if (rows.length < 2) {
          res.status(400).json({ error: "CSV must include a header row and at least one data row." });
          return;
        }
        const headers = rows[0].map((h) => h.toLowerCase().trim());
        const idx = (n) => headers.indexOf(n);
        const titleIdx = idx("title");
        const codeIdx = idx("code");
        if (titleIdx === -1 || codeIdx === -1) {
          res.status(400).json({ error: 'CSV header must include at least "title" and "code" columns.' });
          return;
        }
        const catIdx = idx("category");
        const descIdx = idx("description");
        const instrIdx = idx("instructions");
        const typeIdx = idx("usage_type");
        const maxIdx = idx("max_uses");
        const expIdx = idx("expires_at");
        const { rows: catRows } = await pgQuery(
          "SELECT id, name, slug FROM reward_categories"
        );
        const catByKey = /* @__PURE__ */ new Map();
        for (const c of catRows) {
          catByKey.set(c.name.toLowerCase(), c.id);
          catByKey.set(c.slug, c.id);
        }
        let added = 0;
        let skipped = 0;
        for (let i = 1; i < Math.min(rows.length, 2001); i++) {
          const r = rows[i];
          const title = (r[titleIdx] || "").trim();
          const code = (r[codeIdx] || "").trim();
          if (!title || !code) {
            skipped++;
            continue;
          }
          const catName = catIdx >= 0 ? (r[catIdx] || "").trim() : "";
          const catId = catName ? catByKey.get(catName.toLowerCase()) || catByKey.get(slugify(catName)) || null : null;
          const usageType = typeIdx >= 0 && r[typeIdx]?.toLowerCase() === "reusable" ? "reusable" : "single_use";
          const maxUses = usageType === "single_use" ? 1 : Math.max(1, parseInt(maxIdx >= 0 ? r[maxIdx] || "10" : "10", 10) || 10);
          const expiresAt = expIdx >= 0 && r[expIdx]?.trim() ? r[expIdx].trim() : null;
          const { rowCount } = await pgQuery(
            `INSERT INTO rewards (public_id, title, description, category_id, code, redeem_instructions, usage_type, max_uses, is_enabled, expires_at, created_by_admin_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9, $10)
         ON CONFLICT (code) DO NOTHING`,
            [
              generatePublicId("RWD"),
              title,
              descIdx >= 0 ? r[descIdx] || null : null,
              catId,
              code,
              instrIdx >= 0 ? r[instrIdx] || null : null,
              usageType,
              maxUses,
              expiresAt,
              req.pgAdmin.id
            ]
          );
          if (rowCount && rowCount > 0) added++;
          else skipped++;
        }
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "REWARDS_CSV_IMPORTED",
          details: `Imported ${added} rows, skipped ${skipped}`,
          ipAddress: getClientIp(req)
        });
        res.json({ added, skipped });
      })
    );
    router3.get(
      "/rewards/export-csv",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const { rows } = await pgQuery(`
      SELECT r.public_id, r.title, c.name AS category, r.code, r.description,
             r.redeem_instructions, r.usage_type, r.max_uses, r.used_count,
             r.is_enabled, r.expires_at, r.created_at
      FROM rewards r
      LEFT JOIN reward_categories c ON c.id = r.category_id
      WHERE r.is_deleted = 0
      ORDER BY r.created_at DESC
    `);
        const header = [
          "public_id",
          "title",
          "category",
          "code",
          "description",
          "instructions",
          "usage_type",
          "max_uses",
          "used_count",
          "is_enabled",
          "expires_at",
          "created_at"
        ];
        const lines = [
          header.join(","),
          ...rows.map(
            (r) => [
              r.public_id,
              r.title,
              r.category || "",
              r.code,
              r.description || "",
              r.redeem_instructions || "",
              r.usage_type,
              r.max_uses,
              r.used_count,
              r.is_enabled ? "true" : "false",
              r.expires_at || "",
              r.created_at
            ].map(sanitizeCsvCell).join(",")
          )
        ];
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "REWARDS_CSV_EXPORTED",
          details: `Exported ${rows.length} inventory records`,
          ipAddress: getClientIp(req)
        });
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", 'attachment; filename="crunchyroll-hub-inventory.csv"');
        res.send(lines.join("\n"));
      })
    );
    router3.post(
      "/rewards/cleanup-expired",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const { rows: rw } = await pgQuery(
          "SELECT id, expires_at FROM rewards WHERE is_enabled = 1 AND is_deleted = 0 AND expires_at IS NOT NULL"
        );
        let rewardsDisabled = 0;
        for (const r of rw) {
          if (isExpiredDate(r.expires_at)) {
            await pgQuery("UPDATE rewards SET is_enabled = 0, updated_at = NOW() WHERE id = $1", [r.id]);
            rewardsDisabled++;
          }
        }
        const { rows: rc } = await pgQuery(
          "SELECT id, expires_at FROM redeem_codes WHERE is_enabled = 1 AND is_deleted = 0 AND expires_at IS NOT NULL"
        );
        let redeemsDisabled = 0;
        for (const c of rc) {
          if (isExpiredDate(c.expires_at)) {
            await pgQuery("UPDATE redeem_codes SET is_enabled = 0, updated_at = NOW() WHERE id = $1", [c.id]);
            redeemsDisabled++;
          }
        }
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "EXPIRED_CODES_CLEANED",
          details: `Disabled ${rewardsDisabled} inventory records and ${redeemsDisabled} promo codes`,
          ipAddress: getClientIp(req)
        });
        res.json({ rewardsDisabled, redeemsDisabled });
      })
    );
    router3.get(
      "/redeem-codes",
      asyncHandler2(async (_req, res) => {
        const [{ rows }, settings] = await Promise.all([
          pgQuery(
            "SELECT * FROM redeem_codes WHERE is_deleted = 0 ORDER BY created_at DESC"
          ),
          pgGetSettingsMap()
        ]);
        res.json({
          codes: rows.map((r) => ({
            ...r,
            is_expired: isExpiredDate(r.expires_at),
            remaining_claims: Math.max(0, Number(r.max_claims) - Number(r.claim_count))
          })),
          sectionEnabled: settings.redeem_section_enabled !== "false"
        });
      })
    );
    router3.post(
      "/redeem-codes",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
        const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
        const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
        const redeemInstructions = typeof req.body?.redeemInstructions === "string" ? req.body.redeemInstructions.trim() : "";
        const usageType = req.body?.usageType === "single_use" ? "single_use" : "reusable";
        const maxClaims = usageType === "single_use" ? 1 : Math.max(1, parseInt(String(req.body?.maxClaims || 100), 10) || 100);
        const expiresAt = typeof req.body?.expiresAt === "string" && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
        if (!title || !code) {
          res.status(400).json({ error: "Title and promotional code are required." });
          return;
        }
        const { rows: dup } = await pgQuery(
          "SELECT id FROM redeem_codes WHERE LOWER(code) = LOWER($1) LIMIT 1",
          [code]
        );
        if (dup[0]) {
          res.status(409).json({ error: "Duplicate promotional code detected." });
          return;
        }
        const publicId = generatePublicId("PRM");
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
            req.pgAdmin.id
          ]
        );
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "REDEEM_CODE_ADDED",
          entityType: "redeem_code",
          entityId: publicId,
          details: `Added promo "${title}" (${usageType})`,
          ipAddress: getClientIp(req)
        });
        res.status(201).json({ publicId });
      })
    );
    router3.post(
      "/redeem-codes/bulk",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
        const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
        const redeemInstructions = typeof req.body?.redeemInstructions === "string" ? req.body.redeemInstructions.trim() : "";
        const usageType = req.body?.usageType === "single_use" ? "single_use" : "reusable";
        const maxClaims = usageType === "single_use" ? 1 : Math.max(1, parseInt(String(req.body?.maxClaims || 100), 10) || 100);
        const expiresAt = typeof req.body?.expiresAt === "string" && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
        const lines = String(req.body?.codesText || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (!title || lines.length === 0) {
          res.status(400).json({ error: "Provide a title and at least one promotional code." });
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
              generatePublicId("PRM"),
              title,
              description || null,
              code,
              redeemInstructions || null,
              usageType,
              maxClaims,
              expiresAt,
              req.pgAdmin.id
            ]
          );
          if (rowCount && rowCount > 0) added++;
          else skipped++;
        }
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "REDEEM_BULK_ADDED",
          details: `Added ${added} promo codes, skipped ${skipped} duplicates`,
          ipAddress: getClientIp(req)
        });
        res.json({ added, skipped });
      })
    );
    router3.patch(
      "/redeem-codes/:id",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const id = parseInt(req.params.id, 10);
        const { rows } = await pgQuery(
          "SELECT * FROM redeem_codes WHERE id = $1 AND is_deleted = 0",
          [id]
        );
        const existing = rows[0];
        if (!existing) {
          res.status(404).json({ error: "Promotional code not found." });
          return;
        }
        const title = typeof req.body?.title === "string" ? req.body.title.trim() : String(existing.title);
        const description = req.body?.description !== void 0 ? String(req.body.description || "").trim() || null : existing.description;
        const redeemInstructions = req.body?.redeemInstructions !== void 0 ? String(req.body.redeemInstructions || "").trim() || null : existing.redeem_instructions;
        const usageType = req.body?.usageType === "single_use" ? "single_use" : req.body?.usageType === "reusable" ? "reusable" : existing.usage_type;
        const maxClaims = usageType === "single_use" ? 1 : req.body?.maxClaims !== void 0 ? Math.max(1, parseInt(String(req.body.maxClaims), 10) || 1) : Number(existing.max_claims);
        const isEnabled = req.body?.isEnabled !== void 0 ? req.body.isEnabled ? 1 : 0 : Number(existing.is_enabled);
        const expiresAt = req.body?.expiresAt !== void 0 ? String(req.body.expiresAt || "").trim() || null : existing.expires_at;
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
    router3.delete(
      "/redeem-codes/:id",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const id = parseInt(req.params.id, 10);
        await pgQuery("UPDATE redeem_codes SET is_deleted = 1, is_enabled = 0, updated_at = NOW() WHERE id = $1", [id]);
        res.json({ ok: true });
      })
    );
    router3.get(
      "/redemption-history",
      asyncHandler2(async (_req, res) => {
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
    router3.get(
      "/users",
      asyncHandler2(async (req, res) => {
        const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
        const settings = await pgGetSettingsMap();
        const defaultLimit = Math.max(0, parseInt(settings.default_daily_limit || "5", 10) || 5);
        const { rows } = await pgQuery(`
      SELECT id, public_id, username, email, referral_code, bonus_daily_limit, custom_daily_limit,
             daily_used_count, total_generations, total_redemptions, streak_days, reward_points,
             is_blocked, blocked_reason, created_at, last_active_at
      FROM users ORDER BY created_at DESC
    `);
        const filtered = rows.filter((u) => !q || `${u.public_id} ${u.username} ${u.email}`.toLowerCase().includes(q)).map((u) => ({
          ...u,
          effective_daily_limit: (u.custom_daily_limit !== null ? Number(u.custom_daily_limit) : defaultLimit) + Number(u.bonus_daily_limit || 0)
        }));
        res.json({ users: filtered, defaultDailyLimit: defaultLimit });
      })
    );
    router3.get(
      "/users/:id/activity",
      asyncHandler2(async (req, res) => {
        const id = parseInt(req.params.id, 10);
        const { rows: uRows } = await pgQuery(
          "SELECT id, public_id, username, email FROM users WHERE id = $1",
          [id]
        );
        if (!uRows[0]) {
          res.status(404).json({ error: "User not found." });
          return;
        }
        const [g, r, l] = await Promise.all([
          pgQuery("SELECT public_id, reward_title, category_name, created_at FROM generation_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30", [id]),
          pgQuery("SELECT public_id, title, usage_type, created_at FROM redemption_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30", [id]),
          pgQuery("SELECT action, details, ip_address, created_at FROM activity_logs WHERE actor_type = 'user' AND actor_id = $1 ORDER BY created_at DESC LIMIT 30", [id])
        ]);
        res.json({ user: uRows[0], generations: g.rows, redemptions: r.rows, logs: l.rows });
      })
    );
    router3.patch(
      "/users/:id",
      requireRole(["super_admin", "manager", "moderator"]),
      asyncHandler2(async (req, res) => {
        const id = parseInt(req.params.id, 10);
        const { rows } = await pgQuery("SELECT * FROM users WHERE id = $1", [id]);
        if (!rows[0]) {
          res.status(404).json({ error: "User not found." });
          return;
        }
        if (req.body?.isBlocked !== void 0) {
          const blocked = req.body.isBlocked ? 1 : 0;
          const reason = typeof req.body?.blockedReason === "string" ? req.body.blockedReason.trim().slice(0, 200) : null;
          await pgQuery("UPDATE users SET is_blocked = $1, blocked_reason = $2 WHERE id = $3", [blocked, reason, id]);
          if (blocked) {
            await pgQuery("DELETE FROM sessions WHERE principal_type = 'user' AND principal_id = $1", [id]);
          }
        }
        if (req.body?.customDailyLimit !== void 0) {
          const val = req.body.customDailyLimit === null || req.body.customDailyLimit === "" ? null : Math.max(0, Math.min(1e3, parseInt(String(req.body.customDailyLimit), 10) || 0));
          await pgQuery("UPDATE users SET custom_daily_limit = $1 WHERE id = $2", [val, id]);
        }
        if (req.body?.resetDailyUsage) {
          await pgQuery("UPDATE users SET daily_used_count = 0 WHERE id = $1", [id]);
        }
        res.json({ ok: true });
      })
    );
    router3.get(
      "/settings",
      asyncHandler2(async (_req, res) => {
        res.json({ settings: await pgGetSettingsMap() });
      })
    );
    router3.put(
      "/settings",
      requireRole(["super_admin", "manager"]),
      asyncHandler2(async (req, res) => {
        const allowedKeys = [
          "site_name",
          "site_tagline",
          "logo_url",
          "favicon_url",
          "announcement_banner",
          "support_username",
          "support_url",
          "maintenance_mode",
          "maintenance_message",
          "redeem_section_enabled",
          "generator_animation_ms",
          "default_daily_limit",
          "daily_reward_bonus_gens",
          "daily_reward_points",
          "referral_bonus_gens",
          "referral_points",
          "low_stock_threshold",
          "homepage_sections",
          "terms_content",
          "privacy_content"
        ];
        const payload = req.body?.settings;
        if (!payload || typeof payload !== "object") {
          res.status(400).json({ error: "Invalid settings object." });
          return;
        }
        for (const key of allowedKeys) {
          if (payload[key] === void 0) continue;
          const val = String(payload[key]);
          if (["logo_url", "favicon_url", "support_url"].includes(key) && val && !isSafeHttpOrRelativeUrl(val)) {
            res.status(400).json({ error: `Invalid or unsafe URL for ${key}.` });
            return;
          }
          await pgSetSetting(key, val);
        }
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "SETTINGS_UPDATED",
          details: Object.keys(payload).filter((k) => allowedKeys.includes(k)).join(", "),
          ipAddress: getClientIp(req)
        });
        res.json({ settings: await pgGetSettingsMap() });
      })
    );
    router3.get("/announcements", asyncHandler2(async (_req, res) => {
      const { rows } = await pgQuery("SELECT * FROM announcements ORDER BY created_at DESC");
      res.json({ announcements: rows });
    }));
    router3.post("/announcements", requireRole(["super_admin", "manager"]), asyncHandler2(async (req, res) => {
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
      const tone = ["info", "promo", "warning"].includes(req.body?.tone) ? req.body.tone : "info";
      if (!title || !message) {
        res.status(400).json({ error: "Title and message are required." });
        return;
      }
      const { rows } = await pgQuery("INSERT INTO announcements (title, message, tone, is_active) VALUES ($1, $2, $3, 1) RETURNING id", [title, message, tone]);
      res.status(201).json({ id: rows[0].id });
    }));
    router3.delete("/announcements/:id", requireRole(["super_admin", "manager"]), asyncHandler2(async (req, res) => {
      await pgQuery("DELETE FROM announcements WHERE id = $1", [parseInt(req.params.id, 10)]);
      res.json({ ok: true });
    }));
    router3.get("/faqs", asyncHandler2(async (_req, res) => {
      const { rows } = await pgQuery("SELECT * FROM faqs ORDER BY sort_order ASC, id ASC");
      res.json({ faqs: rows });
    }));
    router3.post("/faqs", requireRole(["super_admin", "manager"]), asyncHandler2(async (req, res) => {
      const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
      const answer = typeof req.body?.answer === "string" ? req.body.answer.trim() : "";
      const sortOrder = parseInt(String(req.body?.sortOrder || 0), 10) || 0;
      if (!question || !answer) {
        res.status(400).json({ error: "Question and answer are required." });
        return;
      }
      const { rows } = await pgQuery("INSERT INTO faqs (question, answer, sort_order, is_active) VALUES ($1, $2, $3, 1) RETURNING id", [question, answer, sortOrder]);
      res.status(201).json({ id: rows[0].id });
    }));
    router3.delete("/faqs/:id", requireRole(["super_admin", "manager"]), asyncHandler2(async (req, res) => {
      await pgQuery("DELETE FROM faqs WHERE id = $1", [parseInt(req.params.id, 10)]);
      res.json({ ok: true });
    }));
    router3.post("/notifications/broadcast", requireRole(["super_admin", "manager"]), asyncHandler2(async (req, res) => {
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
      const severity = ["info", "success", "warning", "error"].includes(req.body?.severity) ? req.body.severity : "info";
      if (!title || !message) {
        res.status(400).json({ error: "Notification title and message are required." });
        return;
      }
      await pgQuery("INSERT INTO notifications (audience, title, message, severity) VALUES ('all_users', $1, $2, $3)", [title, message, severity]);
      res.status(201).json({ ok: true });
    }));
    router3.get("/logs", asyncHandler2(async (req, res) => {
      const actorType = typeof req.query.actorType === "string" ? req.query.actorType : "all";
      const [actRes, errRes] = await Promise.all([
        actorType === "admin" || actorType === "user" || actorType === "system" ? pgQuery("SELECT * FROM activity_logs WHERE actor_type = $1 ORDER BY created_at DESC LIMIT 200", [actorType]) : pgQuery("SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 200"),
        pgQuery("SELECT * FROM error_logs ORDER BY created_at DESC LIMIT 100")
      ]);
      res.json({ activityLogs: actRes.rows, errorLogs: errRes.rows });
    }));
    router3.post(
      "/security/change-password",
      asyncHandler2(async (req, res) => {
        const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
        const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
        if (!currentPassword || newPassword.length < 10 || newPassword.length > 128) {
          res.status(400).json({ error: "Provide your current password and a new password (10\u2013128 characters)." });
          return;
        }
        const { rows } = await pgQuery(
          "SELECT password_hash FROM admins WHERE id = $1",
          [req.pgAdmin.id]
        );
        const envCfg = getEnvAdminConfig();
        const matchesDb = rows[0] ? verifyPassword(currentPassword, rows[0].password_hash) : false;
        const matchesEnv = envCfg.configured && safeCompareStrings(currentPassword, envCfg.password);
        if (!matchesDb && !matchesEnv) {
          res.status(401).json({ error: "Current password is incorrect." });
          return;
        }
        await pgQuery("UPDATE admins SET password_hash = $1 WHERE id = $2", [
          hashPassword(newPassword),
          req.pgAdmin.id
        ]);
        await pgQuery(
          "DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = $1 AND id != $2",
          [req.pgAdmin.id, req.pgAdminSession.id]
        );
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "ADMIN_PASSWORD_CHANGED",
          entityType: "admin",
          entityId: req.pgAdmin.public_id,
          details: "Updated admin password hash and revoked other sessions",
          ipAddress: getClientIp(req)
        });
        res.json({
          ok: true,
          envOverrideWarning: envCfg.configured ? "Note: ADMIN_PASSWORD/ADMIN_PASSCODE is set in environment variables and still overrides login until updated in your hosting dashboard." : null
        });
      })
    );
    router3.get(
      "/security/sessions",
      asyncHandler2(async (req, res) => {
        const { rows } = await pgQuery(
          `SELECT id, ip_address, user_agent, expires_at, created_at
       FROM sessions
       WHERE principal_type = 'admin' AND principal_id = $1 AND expires_at > NOW()
       ORDER BY created_at DESC`,
          [req.pgAdmin.id]
        );
        res.json({
          sessions: rows.map((s) => ({
            ...s,
            is_current: s.id === req.pgAdminSession.id
          }))
        });
      })
    );
    router3.delete(
      "/security/sessions/:id",
      asyncHandler2(async (req, res) => {
        const id = parseInt(req.params.id, 10);
        await pgQuery(
          "DELETE FROM sessions WHERE id = $1 AND principal_type = 'admin' AND principal_id = $2",
          [id, req.pgAdmin.id]
        );
        res.json({ ok: true });
      })
    );
    router3.post(
      "/security/sessions/revoke-others",
      asyncHandler2(async (req, res) => {
        await pgQuery(
          "DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = $1 AND id != $2",
          [req.pgAdmin.id, req.pgAdminSession.id]
        );
        await pgLogActivity({
          actorType: "admin",
          actorId: req.pgAdmin.id,
          actorLabel: req.pgAdmin.username,
          action: "ADMIN_SESSIONS_REVOKED",
          details: "Revoked all other active admin sessions",
          ipAddress: getClientIp(req)
        });
        res.json({ ok: true });
      })
    );
    router3.get(
      "/security/attempts",
      asyncHandler2(async (_req, res) => {
        const { rows } = await pgQuery(
          "SELECT id, identifier, ip_address, succeeded, created_at FROM login_attempts WHERE scope = 'admin' ORDER BY created_at DESC LIMIT 50"
        );
        res.json({ attempts: rows });
      })
    );
    router3.get("/admins", requireRole(["super_admin"]), asyncHandler2(async (_req, res) => {
      const { rows } = await pgQuery("SELECT id, public_id, username, email, role, is_active, created_at, last_login_at FROM admins ORDER BY created_at ASC");
      res.json({ admins: rows });
    }));
    router3.post("/admins", requireRole(["super_admin"]), asyncHandler2(async (req, res) => {
      const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const role = ["super_admin", "manager", "moderator"].includes(req.body?.role) ? req.body.role : "moderator";
      if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10) {
        res.status(400).json({ error: "Valid username, email, and password (min 10 chars) are required." });
        return;
      }
      const { rows: dup } = await pgQuery("SELECT id FROM admins WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2) LIMIT 1", [email, username]);
      if (dup[0]) {
        res.status(409).json({ error: "An admin with that username or email already exists." });
        return;
      }
      const publicId = generatePublicId("ADM");
      await pgQuery("INSERT INTO admins (public_id, username, email, password_hash, role, is_active) VALUES ($1, $2, $3, $4, $5, 1)", [publicId, username, email, hashPassword(password), role]);
      res.status(201).json({ publicId });
    }));
    router3.delete("/admins/:id", requireRole(["super_admin"]), asyncHandler2(async (req, res) => {
      const id = parseInt(req.params.id, 10);
      if (id === req.pgAdmin.id) {
        res.status(400).json({ error: "You cannot delete your own active administrator account." });
        return;
      }
      await pgQuery("DELETE FROM admins WHERE id = $1", [id]);
      await pgQuery("DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = $1", [id]);
      res.json({ ok: true });
    }));
    router3.get("/system/backup", requireRole(["super_admin"]), asyncHandler2(async (req, res) => {
      const [cats, rw, rc, ann, faqs, sets] = await Promise.all([
        pgQuery("SELECT * FROM reward_categories"),
        pgQuery("SELECT * FROM rewards"),
        pgQuery("SELECT * FROM redeem_codes"),
        pgQuery("SELECT * FROM announcements"),
        pgQuery("SELECT * FROM faqs"),
        pgQuery("SELECT * FROM settings")
      ]);
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Disposition", `attachment; filename="crunchyroll-hub-backup-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json"`);
      res.send(JSON.stringify({
        version: 2,
        engine: "postgresql",
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        exportedBy: req.pgAdmin.username,
        tables: {
          reward_categories: cats.rows,
          rewards: rw.rows,
          redeem_codes: rc.rows,
          announcements: ann.rows,
          faqs: faqs.rows,
          settings: sets.rows
        }
      }, null, 2));
    }));
    pgAdmin_default = router3;
  }
});

// server/db.ts
var db_exports = {};
__export(db_exports, {
  checkAndNotifyLowStock: () => checkAndNotifyLowStock,
  cleanupExpiredCodes: () => cleanupExpiredCodes,
  db: () => db,
  getActiveRewardEntriesCount: () => getActiveRewardEntriesCount,
  getAvailableRewardCount: () => getAvailableRewardCount,
  getDbPath: () => getDbPath,
  getSetting: () => getSetting,
  getSettingsMap: () => getSettingsMap,
  initDatabase: () => initDatabase,
  logActivity: () => logActivity,
  logError: () => logError,
  resetUserDailyCounterIfNeeded: () => resetUserDailyCounterIfNeeded,
  setSetting: () => setSetting
});
import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_id TEXT UNIQUE NOT NULL,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_url TEXT,
      referral_code TEXT UNIQUE NOT NULL,
      referred_by_user_id INTEGER,
      bonus_daily_limit INTEGER NOT NULL DEFAULT 0,
      custom_daily_limit INTEGER,
      daily_used_count INTEGER NOT NULL DEFAULT 0,
      daily_reset_date TEXT NOT NULL,
      total_generations INTEGER NOT NULL DEFAULT 0,
      total_redemptions INTEGER NOT NULL DEFAULT 0,
      streak_days INTEGER NOT NULL DEFAULT 0,
      last_daily_reward_date TEXT,
      reward_points INTEGER NOT NULL DEFAULT 0,
      is_blocked INTEGER NOT NULL DEFAULT 0,
      blocked_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (referred_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_id TEXT UNIQUE NOT NULL,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'super_admin' CHECK(role IN ('super_admin', 'manager', 'moderator')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT UNIQUE NOT NULL,
      csrf_token TEXT NOT NULL,
      principal_type TEXT NOT NULL CHECK(principal_type IN ('user', 'admin')),
      principal_id INTEGER NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_principal ON sessions(principal_type, principal_id);

    CREATE TABLE IF NOT EXISTS login_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scope TEXT NOT NULL,
      identifier TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      succeeded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_login_attempts_lookup ON login_attempts(scope, ip_address, created_at);

    CREATE TABLE IF NOT EXISTS reward_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_id TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      category_id INTEGER,
      code TEXT UNIQUE NOT NULL,
      redeem_instructions TEXT,
      usage_type TEXT NOT NULL DEFAULT 'single_use' CHECK(usage_type IN ('single_use', 'reusable')),
      max_uses INTEGER NOT NULL DEFAULT 1,
      used_count INTEGER NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      created_by_admin_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (category_id) REFERENCES reward_categories(id) ON DELETE SET NULL,
      FOREIGN KEY (created_by_admin_id) REFERENCES admins(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_rewards_available ON rewards(is_enabled, is_deleted, usage_type, used_count, max_uses);

    CREATE TABLE IF NOT EXISTS redeem_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_id TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      code TEXT UNIQUE NOT NULL,
      redeem_instructions TEXT,
      usage_type TEXT NOT NULL DEFAULT 'reusable' CHECK(usage_type IN ('single_use', 'reusable')),
      max_claims INTEGER NOT NULL DEFAULT 100,
      claim_count INTEGER NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      created_by_admin_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (created_by_admin_id) REFERENCES admins(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS generation_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_id TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      reward_id INTEGER,
      reward_title TEXT NOT NULL,
      category_name TEXT,
      code_snapshot TEXT NOT NULL,
      redeem_instructions TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (reward_id) REFERENCES rewards(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gen_history_user ON generation_history(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS redemption_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_id TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      redeem_code_id INTEGER,
      title TEXT NOT NULL,
      code_snapshot TEXT NOT NULL,
      usage_type TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (redeem_code_id) REFERENCES redeem_codes(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_redeem_history_user ON redemption_history(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_redeem_history_code_user ON redemption_history(redeem_code_id, user_id);

    CREATE TABLE IF NOT EXISTS daily_rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      claim_date TEXT NOT NULL,
      bonus_generations INTEGER NOT NULL DEFAULT 1,
      points_awarded INTEGER NOT NULL DEFAULT 25,
      streak_day INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, claim_date),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS referrals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_user_id INTEGER NOT NULL,
      referred_user_id INTEGER UNIQUE NOT NULL,
      bonus_awarded INTEGER NOT NULL DEFAULT 1,
      points_awarded INTEGER NOT NULL DEFAULT 50,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (referrer_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (referred_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS copy_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      source_type TEXT NOT NULL CHECK(source_type IN ('generation', 'redeem', 'referral')),
      label TEXT NOT NULL,
      code_preview TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      audience TEXT NOT NULL DEFAULT 'user' CHECK(audience IN ('user', 'all_users', 'admin')),
      user_id INTEGER,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info' CHECK(severity IN ('info', 'success', 'warning', 'error')),
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      tone TEXT NOT NULL DEFAULT 'info' CHECK(tone IN ('info', 'promo', 'warning')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS faqs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_type TEXT NOT NULL CHECK(actor_type IN ('admin', 'user', 'system')),
      actor_id INTEGER,
      actor_label TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      details TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS error_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      message TEXT NOT NULL,
      stack TEXT,
      path TEXT,
      method TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  const defaultSettings = {
    site_name: "Crunchyroll Hub",
    site_tagline: "Official-grade reward vault and promotional code platform.",
    logo_url: "",
    favicon_url: "",
    announcement_banner: "",
    support_username: "@ruhiiiii00",
    support_url: "https://t.me/ruhiiiii00",
    maintenance_mode: "false",
    maintenance_message: "We are performing scheduled maintenance and restocking inventory. Please check back shortly.",
    redeem_section_enabled: "true",
    generator_animation_ms: "2600",
    default_daily_limit: "5",
    daily_reward_bonus_gens: "1",
    daily_reward_points: "25",
    referral_bonus_gens: "2",
    referral_points: "50",
    low_stock_threshold: "5",
    homepage_sections: JSON.stringify({
      hero: true,
      stats: true,
      recent_rewards: true,
      announcements: true,
      faq: true
    }),
    terms_content: "All reward codes and promotional passes distributed through Crunchyroll Hub are provided subject to availability, expiration dates, and usage limits configured by platform administrators. Attempting to bypass daily limits, automate requests, or exploit single-use codes may result in account suspension. Accounts are strictly non-transferable.",
    privacy_content: "Crunchyroll Hub stores only the account details required to authenticate your session, enforce daily generation limits, record your reward history, and prevent duplicate single-use redemptions. Passwords are stored exclusively as salted cryptographic hashes, and session cookies are protected with HttpOnly attributes. We never sell or share user data with third parties."
  };
  const upsertSetting = db.prepare(
    "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)"
  );
  const seedTx = db.transaction(() => {
    for (const [k, v] of Object.entries(defaultSettings)) {
      upsertSetting.run(k, v);
    }
    const categoryCount = db.prepare("SELECT COUNT(*) as c FROM reward_categories").get().c;
    if (categoryCount === 0) {
      const insCat = db.prepare("INSERT INTO reward_categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)");
      insCat.run("Fan Passes", "fan-passes", "Short-term and trial Crunchyroll Fan memberships.", 1);
      insCat.run("Mega Fan", "mega-fan", "Enhanced tier access codes with offline viewing perks.", 2);
      insCat.run("Store Perks", "store-perks", "Promotional discounts and store voucher codes.", 3);
      insCat.run("Event Specials", "event-specials", "Seasonal drops and limited promotional releases.", 4);
    }
  });
  seedTx();
  db.prepare("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')").run();
}
function getSettingsMap() {
  const rows = db.prepare("SELECT key, value FROM settings").all();
  const map = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}
function getSetting(key, fallback = "") {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  return row ? row.value : fallback;
}
function setSetting(key, value) {
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value);
}
function logActivity(params) {
  try {
    db.prepare(
      `INSERT INTO activity_logs (actor_type, actor_id, actor_label, action, entity_type, entity_id, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.actorType,
      params.actorId ?? null,
      params.actorLabel.slice(0, 120),
      params.action.slice(0, 120),
      params.entityType ?? null,
      params.entityId ?? null,
      params.details ? params.details.slice(0, 600) : null,
      params.ipAddress ?? null
    );
  } catch {
  }
}
function logError(source, err, reqPath, method) {
  try {
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack?.slice(0, 2e3) ?? null : null;
    db.prepare(
      `INSERT INTO error_logs (source, message, stack, path, method) VALUES (?, ?, ?, ?, ?)`
    ).run(source.slice(0, 100), message.slice(0, 500), stack, reqPath ?? null, method ?? null);
  } catch {
  }
}
function cleanupExpiredCodes() {
  const rewards = db.prepare("SELECT id, expires_at FROM rewards WHERE is_enabled = 1 AND is_deleted = 0 AND expires_at IS NOT NULL").all();
  const redeems = db.prepare("SELECT id, expires_at FROM redeem_codes WHERE is_enabled = 1 AND is_deleted = 0 AND expires_at IS NOT NULL").all();
  let rewardsDisabled = 0;
  let redeemsDisabled = 0;
  const disableReward = db.prepare("UPDATE rewards SET is_enabled = 0, updated_at = datetime('now') WHERE id = ?");
  const disableRedeem = db.prepare("UPDATE redeem_codes SET is_enabled = 0, updated_at = datetime('now') WHERE id = ?");
  const tx = db.transaction(() => {
    for (const r of rewards) {
      if (isExpiredDate(r.expires_at)) {
        disableReward.run(r.id);
        rewardsDisabled++;
      }
    }
    for (const c of redeems) {
      if (isExpiredDate(c.expires_at)) {
        disableRedeem.run(c.id);
        redeemsDisabled++;
      }
    }
    db.prepare("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')").run();
  });
  tx();
  return { rewardsDisabled, redeemsDisabled };
}
function getAvailableRewardCount() {
  const rows = db.prepare(
    `SELECT id, expires_at, usage_type, max_uses, used_count
       FROM rewards
       WHERE is_enabled = 1 AND is_deleted = 0 AND used_count < max_uses`
  ).all();
  let total = 0;
  for (const r of rows) {
    if (isExpiredDate(r.expires_at)) continue;
    total += Math.max(0, r.max_uses - r.used_count);
  }
  return total;
}
function getActiveRewardEntriesCount() {
  const rows = db.prepare(
    `SELECT id, expires_at
       FROM rewards
       WHERE is_enabled = 1 AND is_deleted = 0 AND used_count < max_uses`
  ).all();
  return rows.filter((r) => !isExpiredDate(r.expires_at)).length;
}
function checkAndNotifyLowStock() {
  const threshold = Math.max(1, parseInt(getSetting("low_stock_threshold", "5"), 10) || 5);
  const available = getAvailableRewardCount();
  if (available <= threshold) {
    const existing = db.prepare(
      `SELECT id FROM notifications
         WHERE audience = 'admin' AND title = 'Low Inventory Alert' AND is_read = 0
         LIMIT 1`
    ).get();
    if (!existing) {
      db.prepare(
        `INSERT INTO notifications (audience, title, message, severity)
         VALUES ('admin', 'Low Inventory Alert', ?, 'warning')`
      ).run(
        available === 0 ? "Reward inventory is empty (0 available codes). Users cannot generate rewards until new codes are added." : `Only ${available} reward code${available === 1 ? "" : "s"} remain in active inventory (threshold: ${threshold}).`
      );
    }
  }
}
function resetUserDailyCounterIfNeeded(userId) {
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const row = db.prepare("SELECT daily_reset_date, bonus_daily_limit FROM users WHERE id = ?").get(userId);
  if (!row) return;
  if (row.daily_reset_date !== today) {
    db.prepare(
      `UPDATE users SET daily_used_count = 0, bonus_daily_limit = 0, daily_reset_date = ? WHERE id = ?`
    ).run(today, userId);
  }
}
function getDbPath() {
  return DB_PATH;
}
var configuredPath, isVercel, DB_PATH, dbDir, db;
var init_db = __esm({
  "server/db.ts"() {
    init_security();
    configuredPath = process.env.DATABASE_PATH?.trim();
    isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
    DB_PATH = configuredPath ? path.resolve(configuredPath) : isVercel ? path.join("/tmp", "crunchyroll_hub.sqlite") : path.resolve(process.cwd(), "data", "crunchyroll_hub.sqlite");
    dbDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    db.pragma("busy_timeout = 5000");
  }
});

// server/routes/public.ts
var public_exports = {};
__export(public_exports, {
  default: () => public_default
});
import { Router as Router4 } from "express";
var router4, public_default;
var init_public = __esm({
  "server/routes/public.ts"() {
    init_db();
    init_security();
    router4 = Router4();
    router4.get("/health", (_req, res) => {
      try {
        db.prepare("SELECT 1").get();
        const maintenanceMode = getSettingsMap().maintenance_mode === "true";
        res.json({
          status: maintenanceMode ? "maintenance" : "operational",
          database: "connected",
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch {
        res.status(503).json({ status: "degraded", database: "unavailable" });
      }
    });
    router4.get("/public/config", (_req, res) => {
      cleanupExpiredCodes();
      const s = getSettingsMap();
      let homepageSections = {
        hero: true,
        stats: true,
        recent_rewards: true,
        announcements: true,
        faq: true
      };
      try {
        if (s.homepage_sections) {
          homepageSections = { ...homepageSections, ...JSON.parse(s.homepage_sections) };
        }
      } catch {
      }
      const totalGenerations = db.prepare("SELECT COUNT(*) as c FROM generation_history").get().c;
      const totalUsers = db.prepare("SELECT COUNT(*) as c FROM users").get().c;
      const totalRedemptions = db.prepare("SELECT COUNT(*) as c FROM redemption_history").get().c;
      const availableRewards = getAvailableRewardCount();
      const activeRedeemRows = db.prepare(
        `SELECT id, expires_at FROM redeem_codes
       WHERE is_enabled = 1 AND is_deleted = 0 AND claim_count < max_claims`
      ).all();
      const availableRedeemCodes = activeRedeemRows.filter((r) => !isExpiredDate(r.expires_at)).length;
      const categories = db.prepare(
        `SELECT c.id, c.name, c.slug, c.description, c.sort_order
       FROM reward_categories c
       ORDER BY c.sort_order ASC, c.name ASC`
      ).all();
      const availRewardsByCat = db.prepare(
        `SELECT category_id, expires_at, max_uses, used_count
       FROM rewards
       WHERE is_enabled = 1 AND is_deleted = 0 AND used_count < max_uses`
      ).all();
      const catStock = {};
      for (const r of availRewardsByCat) {
        if (r.category_id && !isExpiredDate(r.expires_at)) {
          catStock[r.category_id] = (catStock[r.category_id] || 0) + Math.max(0, r.max_uses - r.used_count);
        }
      }
      const recentRaw = db.prepare(
        `SELECT r.public_id, r.title, r.description, r.usage_type, r.expires_at, r.created_at,
              r.max_uses, r.used_count, c.name as category_name, c.slug as category_slug
       FROM rewards r
       LEFT JOIN reward_categories c ON c.id = r.category_id
       WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses
       ORDER BY r.created_at DESC
       LIMIT 16`
      ).all();
      const recentRewards = recentRaw.filter((r) => !isExpiredDate(r.expires_at)).slice(0, 8).map((r) => ({
        id: r.public_id,
        title: r.title,
        description: r.description,
        usageType: r.usage_type,
        remainingUses: Math.max(0, r.max_uses - r.used_count),
        categoryName: r.category_name || "General",
        categorySlug: r.category_slug || "general",
        expiresAt: r.expires_at,
        createdAt: r.created_at
      }));
      const announcements = db.prepare(
        `SELECT id, title, message, tone, created_at
       FROM announcements
       WHERE is_active = 1
       ORDER BY created_at DESC
       LIMIT 10`
      ).all();
      const faqs = db.prepare(
        `SELECT id, question, answer, sort_order
       FROM faqs
       WHERE is_active = 1
       ORDER BY sort_order ASC, id ASC`
      ).all();
      const logoUrl = isSafeHttpOrRelativeUrl(s.logo_url) ? s.logo_url : "";
      const faviconUrl = isSafeHttpOrRelativeUrl(s.favicon_url) ? s.favicon_url : "";
      const supportUrl = isSafeHttpOrRelativeUrl(s.support_url) ? s.support_url : "";
      res.json({
        site: {
          name: s.site_name || "Crunchyroll Hub",
          tagline: s.site_tagline || "",
          logoUrl,
          faviconUrl,
          announcementBanner: s.announcement_banner || "",
          supportUsername: s.support_username || "",
          supportUrl,
          maintenanceMode: s.maintenance_mode === "true",
          maintenanceMessage: s.maintenance_message || "",
          redeemSectionEnabled: s.redeem_section_enabled !== "false",
          generatorAnimationMs: Math.min(8e3, Math.max(800, parseInt(s.generator_animation_ms || "2600", 10) || 2600)),
          defaultDailyLimit: Math.max(0, parseInt(s.default_daily_limit || "5", 10) || 5),
          dailyRewardBonusGens: Math.max(0, parseInt(s.daily_reward_bonus_gens || "1", 10) || 1),
          dailyRewardPoints: Math.max(0, parseInt(s.daily_reward_points || "25", 10) || 25),
          referralBonusGens: Math.max(0, parseInt(s.referral_bonus_gens || "2", 10) || 2),
          referralPoints: Math.max(0, parseInt(s.referral_points || "50", 10) || 50),
          homepageSections,
          termsContent: s.terms_content || "",
          privacyContent: s.privacy_content || "",
          status: s.maintenance_mode === "true" ? "maintenance" : "operational"
        },
        stats: {
          availableRewards,
          availableRedeemCodes,
          totalGenerations,
          totalUsers,
          totalRedemptions
        },
        categories: categories.map((c) => ({
          ...c,
          availableCount: catStock[c.id] || 0
        })),
        recentRewards,
        announcements,
        faqs
      });
    });
    public_default = router4;
  }
});

// server/middleware.ts
function extractToken(req, cookieName, customHeader) {
  if (customHeader) {
    const val = req.headers[customHeader.toLowerCase()];
    if (typeof val === "string" && val.trim().length > 10) return val.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const tok = authHeader.slice(7).trim();
    if (tok.length > 10) return tok;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[cookieName]) return cookies[cookieName];
  return null;
}
function findValidSession(rawToken, principalType) {
  const tokenHash = hashToken(rawToken);
  const row = db.prepare(
    `SELECT id, csrf_token, principal_type, principal_id, expires_at
       FROM sessions
       WHERE token_hash = ? AND principal_type = ? AND datetime(expires_at) > datetime('now')`
  ).get(tokenHash, principalType);
  return row ?? null;
}
function attachOptionalUser(req, _res, next) {
  const raw = extractToken(req, USER_COOKIE_NAME2, "x-user-token");
  if (raw) {
    const session = findValidSession(raw, "user");
    if (session) {
      resetUserDailyCounterIfNeeded(session.principal_id);
      const user = db.prepare(
        `SELECT id, public_id, username, email, avatar_url, referral_code, referred_by_user_id,
                  bonus_daily_limit, custom_daily_limit, daily_used_count, daily_reset_date,
                  total_generations, total_redemptions, streak_days, last_daily_reward_date,
                  reward_points, is_blocked, blocked_reason, created_at, last_active_at
           FROM users WHERE id = ?`
      ).get(session.principal_id);
      if (user) {
        req.user = user;
        req.userSession = session;
      }
    }
  }
  next();
}
function requireUser(req, res, next) {
  attachOptionalUser(req, res, () => {
    if (!req.user || !req.userSession) {
      res.status(401).json({ error: "Authentication required. Please sign in to continue." });
      return;
    }
    if (req.user.is_blocked) {
      res.status(403).json({
        error: req.user.blocked_reason ? `Your account has been suspended: ${req.user.blocked_reason}` : "Your account has been suspended by an administrator."
      });
      return;
    }
    if (!verifyCsrfForSession(req, req.userSession)) {
      res.status(403).json({ error: "Invalid security token. Please refresh and try again." });
      return;
    }
    db.prepare("UPDATE users SET last_active_at = datetime('now') WHERE id = ?").run(req.user.id);
    next();
  });
}
function requireAdmin(req, res, next) {
  const raw = extractToken(req, ADMIN_COOKIE_NAME2, "x-admin-token");
  if (!raw) {
    res.status(401).json({ error: "Administrator authentication required." });
    return;
  }
  const session = findValidSession(raw, "admin");
  if (!session) {
    res.status(401).json({ error: "Admin session expired or invalid. Please sign in again." });
    return;
  }
  const admin = db.prepare(
    `SELECT id, public_id, username, email, role, is_active, created_at, last_login_at
       FROM admins WHERE id = ?`
  ).get(session.principal_id);
  if (!admin || !admin.is_active) {
    res.status(403).json({ error: "Administrator account is disabled or no longer exists." });
    return;
  }
  if (!verifyCsrfForSession(req, session)) {
    res.status(403).json({ error: "Invalid CSRF token. Please refresh and sign in again." });
    return;
  }
  req.admin = admin;
  req.adminSession = session;
  next();
}
function requireAdminRole(roles) {
  return (req, res, next) => {
    if (!req.admin || !roles.includes(req.admin.role)) {
      res.status(403).json({ error: "You do not have permission to perform this action." });
      return;
    }
    next();
  };
}
function verifyCsrfForSession(req, session) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  if (!verifySameOriginOrHeader(req)) return false;
  const csrfHeader = req.headers["x-csrf-token"];
  if (typeof csrfHeader === "string" && csrfHeader.length > 0) {
    return safeCompareStrings(csrfHeader, session.csrf_token);
  }
  const hasExplicitBearer = typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Bearer ") || typeof req.headers["x-admin-token"] === "string" || typeof req.headers["x-user-token"] === "string";
  return hasExplicitBearer && req.headers["x-requested-with"] === "XMLHttpRequest";
}
function createRateLimiter2(scope, maxRequests, windowMs) {
  return (req, res, next) => {
    const ip = getClientIp(req);
    const result = checkRateLimit(`${scope}:${ip}`, maxRequests, windowMs);
    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSec));
      res.status(429).json({
        error: `Too many requests. Please wait ${result.retryAfterSec} seconds and try again.`
      });
      return;
    }
    next();
  };
}
function getEffectiveDailyLimit2(user, defaultLimit) {
  const base = user.custom_daily_limit !== null ? user.custom_daily_limit : defaultLimit;
  return Math.max(0, base + (user.bonus_daily_limit || 0));
}
var USER_COOKIE_NAME2, ADMIN_COOKIE_NAME2;
var init_middleware = __esm({
  "server/middleware.ts"() {
    init_db();
    init_security();
    USER_COOKIE_NAME2 = "ch_user_session";
    ADMIN_COOKIE_NAME2 = "ch_admin_session";
  }
});

// server/routes/auth.ts
var auth_exports = {};
__export(auth_exports, {
  default: () => auth_default
});
import { Router as Router5 } from "express";
function serializeUser2(user) {
  const defaultLimit = Math.max(0, parseInt(getSetting("default_daily_limit", "5"), 10) || 5);
  const dailyLimit = getEffectiveDailyLimit2(user, defaultLimit);
  const referralCount = db.prepare("SELECT COUNT(*) as c FROM referrals WHERE referrer_user_id = ?").get(user.id).c;
  const unreadNotifications = db.prepare(
    `SELECT COUNT(*) as c FROM notifications
         WHERE ((audience = 'user' AND user_id = ?) OR audience = 'all_users') AND is_read = 0`
  ).get(user.id).c;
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
    lastActiveAt: user.last_active_at
  };
}
function createUserSession2(userId, ip, userAgent) {
  const rawToken = generateToken(32);
  const csrfToken = generateToken(24);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1e3).toISOString();
  db.prepare(
    `INSERT INTO sessions (token_hash, csrf_token, principal_type, principal_id, ip_address, user_agent, expires_at)
     VALUES (?, ?, 'user', ?, ?, ?, ?)`
  ).run(hashToken(rawToken), csrfToken, userId, ip, userAgent.slice(0, 240), expiresAt);
  return { rawToken, csrfToken, expiresAt };
}
var router5, authLimiter2, auth_default;
var init_auth = __esm({
  "server/routes/auth.ts"() {
    init_db();
    init_middleware();
    init_security();
    router5 = Router5();
    authLimiter2 = createRateLimiter2("user-auth", 20, 15 * 60 * 1e3);
    router5.post("/auth/register", authLimiter2, (req, res) => {
      const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const referralInput = typeof req.body?.referralCode === "string" ? req.body.referralCode.trim().toUpperCase() : "";
      if (!/^[a-zA-Z0-9_.-]{3,28}$/.test(username)) {
        res.status(400).json({ error: "Username must be 3\u201328 characters (letters, numbers, _, ., -)." });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: "Please enter a valid email address." });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: "Password must be between 8 and 128 characters." });
        return;
      }
      const existing = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?)").get(email, username);
      if (existing) {
        res.status(409).json({ error: "An account with that email or username already exists." });
        return;
      }
      const ip = getClientIp(req);
      const passwordHash = hashPassword(password);
      const publicId = generatePublicId("USR");
      const referralCode = generateReferralCode();
      const today = todayDateString();
      let referrerId = null;
      if (referralInput) {
        const referrer = db.prepare("SELECT id, username, is_blocked FROM users WHERE upper(referral_code) = ?").get(referralInput);
        if (referrer && !referrer.is_blocked) {
          referrerId = referrer.id;
        }
      }
      const referralBonusGens = Math.max(0, parseInt(getSetting("referral_bonus_gens", "2"), 10) || 2);
      const referralPoints = Math.max(0, parseInt(getSetting("referral_points", "50"), 10) || 50);
      let createdUserId = 0;
      const tx = db.transaction(() => {
        const result = db.prepare(
          `INSERT INTO users (public_id, username, email, password_hash, referral_code, referred_by_user_id, daily_reset_date)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(publicId, username, email, passwordHash, referralCode, referrerId, today);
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
      const { rawToken, csrfToken } = createUserSession2(createdUserId, ip, req.headers["user-agent"] || "");
      setSessionCookie(res, req, USER_COOKIE_NAME2, rawToken, 7 * 24 * 60 * 60);
      const user = db.prepare("SELECT * FROM users WHERE id = ?").get(createdUserId);
      logActivity({
        actorType: "user",
        actorId: createdUserId,
        actorLabel: `${username} (${publicId})`,
        action: "USER_REGISTERED",
        entityType: "user",
        entityId: publicId,
        details: referrerId ? `Referred by user #${referrerId}` : "Direct registration",
        ipAddress: ip
      });
      res.status(201).json({
        user: serializeUser2(user),
        sessionToken: rawToken,
        csrfToken
      });
    });
    router5.post("/auth/login", authLimiter2, (req, res) => {
      const identifier = typeof req.body?.identifier === "string" ? req.body.identifier.trim() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const ip = getClientIp(req);
      if (!identifier || !password) {
        res.status(400).json({ error: "Please enter your email/username and password." });
        return;
      }
      const recentFails = db.prepare(
        `SELECT COUNT(*) as c FROM login_attempts
         WHERE scope = 'user' AND ip_address = ? AND succeeded = 0
         AND datetime(created_at) >= datetime('now', '-15 minutes')`
      ).get(ip).c;
      if (recentFails >= 8) {
        res.status(429).json({ error: "Too many failed login attempts. Please wait 15 minutes." });
        return;
      }
      const user = db.prepare("SELECT * FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?)").get(identifier, identifier);
      if (!user || !verifyPassword(password, user.password_hash)) {
        db.prepare(
          "INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES (?, ?, ?, 0)"
        ).run("user", identifier.slice(0, 100), ip);
        res.status(401).json({ error: "Invalid credentials. Please check your username/email and password." });
        return;
      }
      if (user.is_blocked) {
        res.status(403).json({
          error: user.blocked_reason ? `Account suspended: ${user.blocked_reason}` : "Your account has been suspended."
        });
        return;
      }
      db.prepare(
        "INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES (?, ?, ?, 1)"
      ).run("user", identifier.slice(0, 100), ip);
      resetUserDailyCounterIfNeeded(user.id);
      const refreshed = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
      const { rawToken, csrfToken } = createUserSession2(user.id, ip, req.headers["user-agent"] || "");
      setSessionCookie(res, req, USER_COOKIE_NAME2, rawToken, 7 * 24 * 60 * 60);
      db.prepare("UPDATE users SET last_active_at = datetime('now') WHERE id = ?").run(user.id);
      logActivity({
        actorType: "user",
        actorId: user.id,
        actorLabel: `${user.username} (${user.public_id})`,
        action: "USER_LOGIN",
        entityType: "user",
        entityId: user.public_id,
        ipAddress: ip
      });
      res.json({
        user: serializeUser2(refreshed),
        sessionToken: rawToken,
        csrfToken
      });
    });
    router5.post("/auth/logout", (req, res) => {
      const authHeader = req.headers.authorization;
      const cookies = parseCookies(req.headers.cookie);
      const raw = (typeof authHeader === "string" && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null) || (typeof req.headers["x-user-token"] === "string" ? req.headers["x-user-token"].trim() : null) || cookies[USER_COOKIE_NAME2] || null;
      if (raw) {
        db.prepare("DELETE FROM sessions WHERE token_hash = ? AND principal_type = 'user'").run(hashToken(raw));
      }
      clearSessionCookie(res, req, USER_COOKIE_NAME2);
      res.json({ ok: true });
    });
    router5.get("/auth/me", requireUser, (req, res) => {
      res.json({
        user: serializeUser2(req.user),
        csrfToken: req.userSession.csrf_token
      });
    });
    router5.patch("/user/profile", requireUser, (req, res) => {
      const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
      if (!/^[a-zA-Z0-9_.-]{3,28}$/.test(username)) {
        res.status(400).json({ error: "Username must be 3\u201328 characters (letters, numbers, _, ., -)." });
        return;
      }
      const taken = db.prepare("SELECT id FROM users WHERE lower(username) = lower(?) AND id != ?").get(username, req.user.id);
      if (taken) {
        res.status(409).json({ error: "That username is already in use." });
        return;
      }
      db.prepare("UPDATE users SET username = ?, last_active_at = datetime('now') WHERE id = ?").run(
        username,
        req.user.id
      );
      logActivity({
        actorType: "user",
        actorId: req.user.id,
        actorLabel: `${username} (${req.user.public_id})`,
        action: "PROFILE_UPDATED",
        entityType: "user",
        entityId: req.user.public_id,
        details: `Changed username to ${username}`,
        ipAddress: getClientIp(req)
      });
      const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
      res.json({ user: serializeUser2(updated) });
    });
    router5.post("/user/daily-reward", requireUser, (req, res) => {
      const user = req.user;
      const today = todayDateString();
      if (user.last_daily_reward_date === today) {
        res.status(409).json({ error: "You have already claimed today\u2019s daily reward. Come back tomorrow!" });
        return;
      }
      const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      const newStreak = user.last_daily_reward_date === yesterday ? user.streak_days + 1 : 1;
      const bonusGens = Math.max(1, parseInt(getSetting("daily_reward_bonus_gens", "1"), 10) || 1);
      const basePoints = Math.max(5, parseInt(getSetting("daily_reward_points", "25"), 10) || 25);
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
        actorType: "user",
        actorId: user.id,
        actorLabel: `${user.username} (${user.public_id})`,
        action: "DAILY_REWARD_CLAIMED",
        entityType: "user",
        entityId: user.public_id,
        details: `Streak day ${newStreak}, +${bonusGens} gens, +${pointsAwarded} pts`,
        ipAddress: getClientIp(req)
      });
      const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
      res.json({
        reward: { bonusGens, pointsAwarded, streakDay: newStreak },
        user: serializeUser2(updated)
      });
    });
    router5.get("/user/referrals", requireUser, (req, res) => {
      const rows = db.prepare(
        `SELECT r.id, r.bonus_awarded, r.points_awarded, r.created_at,
              u.public_id as referred_public_id, u.username as referred_username
       FROM referrals r
       JOIN users u ON u.id = r.referred_user_id
       WHERE r.referrer_user_id = ?
       ORDER BY r.created_at DESC`
      ).all(req.user.id);
      res.json({
        referralCode: req.user.referral_code,
        referrals: rows
      });
    });
    router5.get("/user/notifications", requireUser, (req, res) => {
      const rows = db.prepare(
        `SELECT id, title, message, severity, is_read, audience, created_at
       FROM notifications
       WHERE (audience = 'user' AND user_id = ?) OR audience = 'all_users'
       ORDER BY created_at DESC
       LIMIT 50`
      ).all(req.user.id);
      res.json({ notifications: rows });
    });
    router5.post("/user/notifications/read-all", requireUser, (req, res) => {
      db.prepare("UPDATE notifications SET is_read = 1 WHERE audience = 'user' AND user_id = ?").run(req.user.id);
      res.json({ ok: true });
    });
    router5.get("/user/generations", requireUser, (req, res) => {
      const rows = db.prepare(
        `SELECT public_id, reward_title, category_name, code_snapshot, redeem_instructions, created_at
       FROM generation_history
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
      ).all(req.user.id);
      res.json({ generations: rows });
    });
    router5.get("/user/redemptions", requireUser, (req, res) => {
      const rows = db.prepare(
        `SELECT public_id, title, code_snapshot, usage_type, created_at
       FROM redemption_history
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
      ).all(req.user.id);
      res.json({ redemptions: rows });
    });
    router5.get("/user/copy-history", requireUser, (req, res) => {
      const rows = db.prepare(
        `SELECT id, source_type, label, code_preview, created_at
       FROM copy_history
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
      ).all(req.user.id);
      res.json({ history: rows });
    });
    router5.post("/user/copy-history", requireUser, (req, res) => {
      const sourceType = req.body?.sourceType;
      const label = typeof req.body?.label === "string" ? req.body.label.trim().slice(0, 100) : "";
      const codePreview = typeof req.body?.codePreview === "string" ? req.body.codePreview.trim().slice(0, 80) : "";
      if (!["generation", "redeem", "referral"].includes(sourceType) || !label || !codePreview) {
        res.status(400).json({ error: "Invalid copy event payload." });
        return;
      }
      db.prepare(
        "INSERT INTO copy_history (user_id, source_type, label, code_preview) VALUES (?, ?, ?, ?)"
      ).run(req.user.id, sourceType, label, codePreview);
      res.json({ ok: true });
    });
    router5.get("/rewards/browse", (req, res) => {
      const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
      const categorySlug = typeof req.query.category === "string" ? req.query.category.trim().toLowerCase() : "";
      const rows = db.prepare(
        `SELECT r.public_id, r.title, r.description, r.redeem_instructions, r.usage_type,
              r.max_uses, r.used_count, r.expires_at, r.created_at,
              c.name as category_name, c.slug as category_slug
       FROM rewards r
       LEFT JOIN reward_categories c ON c.id = r.category_id
       WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses
       ORDER BY r.created_at DESC`
      ).all();
      const filtered = rows.filter((r) => !isExpiredDate(r.expires_at)).filter((r) => {
        if (categorySlug && categorySlug !== "all" && (r.category_slug || "general") !== categorySlug) {
          return false;
        }
        if (q) {
          const hay = `${r.title} ${r.description || ""} ${r.category_name || ""}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      }).map((r) => ({
        id: r.public_id,
        title: r.title,
        description: r.description,
        redeemInstructions: r.redeem_instructions,
        usageType: r.usage_type,
        remainingUses: Math.max(0, r.max_uses - r.used_count),
        categoryName: r.category_name || "General",
        categorySlug: r.category_slug || "general",
        expiresAt: r.expires_at,
        createdAt: r.created_at
      }));
      res.json({ rewards: filtered });
    });
    auth_default = router5;
  }
});

// server/routes/generator.ts
var generator_exports = {};
__export(generator_exports, {
  default: () => generator_default
});
import crypto3 from "crypto";
import { Router as Router6 } from "express";
var router6, rollLimiter2, generator_default;
var init_generator = __esm({
  "server/routes/generator.ts"() {
    init_db();
    init_middleware();
    init_security();
    router6 = Router6();
    rollLimiter2 = createRateLimiter2("generator-roll", 15, 60 * 1e3);
    router6.post("/generator/roll", requireUser, rollLimiter2, (req, res) => {
      const maintenanceMode = getSetting("maintenance_mode", "false") === "true";
      if (maintenanceMode) {
        res.status(503).json({
          error: getSetting("maintenance_message", "The generator is currently paused for maintenance.")
        });
        return;
      }
      cleanupExpiredCodes();
      const categorySlug = typeof req.body?.category === "string" && req.body.category.trim() !== "all" ? req.body.category.trim().toLowerCase() : null;
      const ip = getClientIp(req);
      const defaultLimit = Math.max(0, parseInt(getSetting("default_daily_limit", "5"), 10) || 5);
      let resultPayload = null;
      let errorStatus = 0;
      let errorMessage = "";
      const rollTx = db.transaction(() => {
        const freshUser = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
        if (!freshUser || freshUser.is_blocked) {
          errorStatus = 403;
          errorMessage = "Your account is not eligible to generate rewards.";
          return;
        }
        const dailyLimit = getEffectiveDailyLimit2(freshUser, defaultLimit);
        if (freshUser.daily_used_count >= dailyLimit) {
          errorStatus = 429;
          errorMessage = `Daily generation limit reached (${freshUser.daily_used_count}/${dailyLimit}). Claim your daily reward or invite a friend to earn extra spins.`;
          return;
        }
        const candidates = db.prepare(
          `SELECT r.id, r.public_id, r.title, r.code, r.redeem_instructions, r.usage_type,
                r.max_uses, r.used_count, r.expires_at,
                c.name as category_name, c.slug as category_slug
         FROM rewards r
         LEFT JOIN reward_categories c ON c.id = r.category_id
         WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses`
        ).all();
        const valid = candidates.filter((r) => {
          if (isExpiredDate(r.expires_at)) return false;
          if (categorySlug && (r.category_slug || "general") !== categorySlug) return false;
          return true;
        });
        if (valid.length === 0) {
          errorStatus = 409;
          errorMessage = categorySlug ? "No reward codes are currently available in this category. Try another category or check back after the next restock." : "Inventory is currently empty. Please check back once administrators restock authorized reward codes.";
          return;
        }
        const chosenIndex = valid.length === 1 ? 0 : crypto3.randomInt(0, valid.length);
        const chosen = valid[chosenIndex];
        const newUsedCount = chosen.used_count + 1;
        db.prepare(
          `UPDATE rewards SET used_count = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(newUsedCount, chosen.id);
        const genPublicId = generatePublicId("GEN");
        const createdAt = (/* @__PURE__ */ new Date()).toISOString();
        const categoryName = chosen.category_name || "General";
        const redeemInstructions = chosen.redeem_instructions || "Visit the official Crunchyroll redemption portal, sign in to your account, enter this code exactly as shown, and confirm activation.";
        db.prepare(
          `INSERT INTO generation_history (public_id, user_id, reward_id, reward_title, category_name, code_snapshot, redeem_instructions, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          genPublicId,
          freshUser.id,
          chosen.id,
          chosen.title,
          categoryName,
          chosen.code,
          redeemInstructions,
          createdAt
        );
        db.prepare(
          `UPDATE users
       SET daily_used_count = daily_used_count + 1,
           total_generations = total_generations + 1,
           last_active_at = datetime('now')
       WHERE id = ?`
        ).run(freshUser.id);
        db.prepare(
          `INSERT INTO notifications (audience, user_id, title, message, severity)
       VALUES ('user', ?, 'Reward Generated', ?, 'success')`
        ).run(freshUser.id, `You unlocked "${chosen.title}". View or copy it anytime from your History page.`);
        const remainingInventory = getAvailableRewardCount();
        resultPayload = {
          generationId: genPublicId,
          rewardTitle: chosen.title,
          categoryName,
          code: chosen.code,
          redeemInstructions,
          usageType: chosen.usage_type,
          createdAt,
          remainingInventory,
          dailyUsedCount: freshUser.daily_used_count + 1,
          dailyLimit,
          totalGenerations: freshUser.total_generations + 1
        };
      });
      rollTx();
      if (errorStatus) {
        res.status(errorStatus).json({ error: errorMessage });
        return;
      }
      checkAndNotifyLowStock();
      logActivity({
        actorType: "user",
        actorId: req.user.id,
        actorLabel: `${req.user.username} (${req.user.public_id})`,
        action: "REWARD_GENERATED",
        entityType: "generation",
        entityId: resultPayload.generationId,
        details: `Generated "${resultPayload.rewardTitle}" (${resultPayload.categoryName})`,
        ipAddress: ip
      });
      res.json(resultPayload);
    });
    generator_default = router6;
  }
});

// server/routes/redeem.ts
var redeem_exports = {};
__export(redeem_exports, {
  default: () => redeem_default
});
import { Router as Router7 } from "express";
var router7, claimLimiter2, redeem_default;
var init_redeem = __esm({
  "server/routes/redeem.ts"() {
    init_db();
    init_middleware();
    init_security();
    router7 = Router7();
    claimLimiter2 = createRateLimiter2("redeem-claim", 20, 60 * 1e3);
    router7.get("/redeem/codes", attachOptionalUser, (req, res) => {
      const enabled = getSetting("redeem_section_enabled", "true") !== "false";
      if (!enabled) {
        res.json({ enabled: false, codes: [] });
        return;
      }
      cleanupExpiredCodes();
      const rows = db.prepare(
        `SELECT id, public_id, title, description, code, redeem_instructions, usage_type,
              max_claims, claim_count, expires_at, created_at
       FROM redeem_codes
       WHERE is_enabled = 1 AND is_deleted = 0
       ORDER BY created_at DESC`
      ).all();
      const userClaimedMap = /* @__PURE__ */ new Map();
      if (req.user) {
        const claims = db.prepare("SELECT redeem_code_id, code_snapshot FROM redemption_history WHERE user_id = ? AND redeem_code_id IS NOT NULL").all(req.user.id);
        for (const c of claims) {
          userClaimedMap.set(c.redeem_code_id, c.code_snapshot);
        }
      }
      const visibleCodes = rows.filter((r) => !isExpiredDate(r.expires_at)).filter((r) => r.claim_count < r.max_claims || userClaimedMap.has(r.id)).map((r) => {
        const claimedByUser = userClaimedMap.has(r.id);
        const isDepleted = r.claim_count >= r.max_claims;
        const showPlainCode = r.usage_type === "reusable" || claimedByUser;
        return {
          id: r.public_id,
          title: r.title,
          description: r.description,
          displayCode: showPlainCode ? r.code : maskSecretCode(r.code),
          isRevealed: showPlainCode,
          redeemInstructions: r.redeem_instructions || "Open the Crunchyroll redeem page, sign in, paste this code, and confirm your reward.",
          usageType: r.usage_type,
          maxClaims: r.max_claims,
          claimCount: r.claim_count,
          remainingClaims: Math.max(0, r.max_claims - r.claim_count),
          expiresAt: r.expires_at,
          claimedByUser,
          isDepleted,
          createdAt: r.created_at
        };
      });
      res.json({ enabled: true, codes: visibleCodes });
    });
    router7.post("/redeem/claim", requireUser, claimLimiter2, (req, res) => {
      const enabled = getSetting("redeem_section_enabled", "true") !== "false";
      if (!enabled) {
        res.status(403).json({ error: "The Redeem Code section is currently disabled by an administrator." });
        return;
      }
      const codePublicId = typeof req.body?.id === "string" ? req.body.id.trim() : "";
      if (!codePublicId) {
        res.status(400).json({ error: "Invalid promotional code identifier." });
        return;
      }
      let errorStatus = 0;
      let errorMessage = "";
      let claimedPayload = null;
      const tx = db.transaction(() => {
        const item = db.prepare("SELECT * FROM redeem_codes WHERE public_id = ? AND is_deleted = 0").get(codePublicId);
        if (!item || !item.is_enabled) {
          errorStatus = 404;
          errorMessage = "This promotional code is no longer available.";
          return;
        }
        if (isExpiredDate(item.expires_at)) {
          db.prepare("UPDATE redeem_codes SET is_enabled = 0, updated_at = datetime('now') WHERE id = ?").run(item.id);
          errorStatus = 410;
          errorMessage = "This promotional code has expired.";
          return;
        }
        const existingClaim = db.prepare("SELECT public_id, code_snapshot FROM redemption_history WHERE redeem_code_id = ? AND user_id = ?").get(item.id, req.user.id);
        if (existingClaim && item.usage_type === "single_use") {
          errorStatus = 409;
          errorMessage = "You have already claimed this single-use code.";
          return;
        }
        if (existingClaim && item.usage_type === "reusable") {
          claimedPayload = {
            redemptionId: existingClaim.public_id,
            title: item.title,
            code: item.code,
            redeemInstructions: item.redeem_instructions || "Open the Crunchyroll redeem page, sign in, paste this code, and confirm your reward.",
            usageType: item.usage_type,
            alreadyClaimed: true
          };
          return;
        }
        if (item.claim_count >= item.max_claims) {
          errorStatus = 409;
          errorMessage = "This promotional code has reached its maximum claim limit.";
          return;
        }
        db.prepare("UPDATE redeem_codes SET claim_count = claim_count + 1, updated_at = datetime('now') WHERE id = ?").run(
          item.id
        );
        const redemptionId = generatePublicId("RDM");
        db.prepare(
          `INSERT INTO redemption_history (public_id, user_id, redeem_code_id, title, code_snapshot, usage_type)
       VALUES (?, ?, ?, ?, ?, ?)`
        ).run(redemptionId, req.user.id, item.id, item.title, item.code, item.usage_type);
        db.prepare(
          `UPDATE users SET total_redemptions = total_redemptions + 1, last_active_at = datetime('now') WHERE id = ?`
        ).run(req.user.id);
        claimedPayload = {
          redemptionId,
          title: item.title,
          code: item.code,
          redeemInstructions: item.redeem_instructions || "Open the Crunchyroll redeem page, sign in, paste this code, and confirm your reward.",
          usageType: item.usage_type,
          alreadyClaimed: false
        };
      });
      tx();
      if (errorStatus) {
        res.status(errorStatus).json({ error: errorMessage });
        return;
      }
      if (!claimedPayload.alreadyClaimed) {
        logActivity({
          actorType: "user",
          actorId: req.user.id,
          actorLabel: `${req.user.username} (${req.user.public_id})`,
          action: "PROMO_CODE_CLAIMED",
          entityType: "redeem_code",
          entityId: codePublicId,
          details: `Claimed "${claimedPayload.title}"`,
          ipAddress: getClientIp(req)
        });
      }
      res.json(claimedPayload);
    });
    router7.post("/redeem/submit", requireUser, claimLimiter2, (req, res) => {
      const enabled = getSetting("redeem_section_enabled", "true") !== "false";
      if (!enabled) {
        res.status(403).json({ error: "The Redeem Code section is currently disabled by an administrator." });
        return;
      }
      const rawCode = typeof req.body?.code === "string" ? req.body.code.trim() : "";
      if (!rawCode || rawCode.length < 3 || rawCode.length > 100) {
        res.status(400).json({ error: "Please enter a valid redeem code." });
        return;
      }
      let errorStatus = 0;
      let errorMessage = "";
      let claimedPayload = null;
      const tx = db.transaction(() => {
        const item = db.prepare("SELECT * FROM redeem_codes WHERE lower(code) = lower(?) AND is_deleted = 0").get(rawCode);
        if (!item || !item.is_enabled) {
          errorStatus = 404;
          errorMessage = "Invalid or inactive redeem code. Contact @ruhiiiii00 on Telegram to get a valid code.";
          return;
        }
        if (isExpiredDate(item.expires_at)) {
          db.prepare("UPDATE redeem_codes SET is_enabled = 0, updated_at = datetime('now') WHERE id = ?").run(item.id);
          errorStatus = 410;
          errorMessage = "This redeem code has expired. Contact @ruhiiiii00 on Telegram for a fresh code.";
          return;
        }
        const existingClaim = db.prepare("SELECT public_id FROM redemption_history WHERE redeem_code_id = ? AND user_id = ?").get(item.id, req.user.id);
        if (existingClaim && item.usage_type === "single_use") {
          errorStatus = 409;
          errorMessage = "You have already redeemed this single-use code.";
          return;
        }
        if (existingClaim && item.usage_type === "reusable") {
          claimedPayload = {
            redemptionId: existingClaim.public_id,
            title: item.title,
            code: item.code,
            redeemInstructions: item.redeem_instructions || "Open the Crunchyroll redeem page, sign in, paste this code, and confirm activation.",
            usageType: item.usage_type,
            alreadyClaimed: true
          };
          return;
        }
        if (item.claim_count >= item.max_claims) {
          errorStatus = 409;
          errorMessage = "This redeem code has reached its maximum claim limit.";
          return;
        }
        db.prepare("UPDATE redeem_codes SET claim_count = claim_count + 1, updated_at = datetime('now') WHERE id = ?").run(
          item.id
        );
        const redemptionId = generatePublicId("RDM");
        db.prepare(
          `INSERT INTO redemption_history (public_id, user_id, redeem_code_id, title, code_snapshot, usage_type)
       VALUES (?, ?, ?, ?, ?, ?)`
        ).run(redemptionId, req.user.id, item.id, item.title, item.code, item.usage_type);
        db.prepare(
          `UPDATE users SET total_redemptions = total_redemptions + 1, last_active_at = datetime('now') WHERE id = ?`
        ).run(req.user.id);
        claimedPayload = {
          redemptionId,
          title: item.title,
          code: item.code,
          redeemInstructions: item.redeem_instructions || "Open the Crunchyroll redeem page, sign in, paste this code, and confirm activation.",
          usageType: item.usage_type,
          alreadyClaimed: false
        };
      });
      tx();
      if (errorStatus) {
        res.status(errorStatus).json({ error: errorMessage });
        return;
      }
      if (!claimedPayload.alreadyClaimed) {
        logActivity({
          actorType: "user",
          actorId: req.user.id,
          actorLabel: `${req.user.username} (${req.user.public_id})`,
          action: "REDEEM_CODE_ENTERED",
          entityType: "redeem_code",
          entityId: claimedPayload.redemptionId,
          details: `Redeemed "${claimedPayload.title}" via manual code entry`,
          ipAddress: getClientIp(req)
        });
      }
      res.json(claimedPayload);
    });
    redeem_default = router7;
  }
});

// server/routes/admin.ts
var admin_exports = {};
__export(admin_exports, {
  default: () => admin_default
});
import { Router as Router8 } from "express";
function serializeAdmin2(a) {
  return {
    id: a.id,
    publicId: a.public_id,
    username: a.username,
    email: a.email,
    role: a.role,
    isActive: Boolean(a.is_active),
    createdAt: a.created_at,
    lastLoginAt: a.last_login_at
  };
}
function createAdminSession2(adminId, ip, userAgent) {
  const rawToken = generateToken(32);
  const csrfToken = generateToken(24);
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1e3).toISOString();
  db.prepare(
    `INSERT INTO sessions (token_hash, csrf_token, principal_type, principal_id, ip_address, user_agent, expires_at)
     VALUES (?, ?, 'admin', ?, ?, ?, ?)`
  ).run(hashToken(rawToken), csrfToken, adminId, ip, userAgent.slice(0, 240), expiresAt);
  return { rawToken, csrfToken, expiresAt };
}
function slugify2(input) {
  return input.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}
var router8, adminAuthLimiter2, admin_default;
var init_admin = __esm({
  "server/routes/admin.ts"() {
    init_db();
    init_middleware();
    init_security();
    router8 = Router8();
    adminAuthLimiter2 = createRateLimiter2("admin-auth", 15, 15 * 60 * 1e3);
    router8.get("/auth/status", (_req, res) => {
      const envCfg = getEnvAdminConfig();
      const adminCount = db.prepare("SELECT COUNT(*) as c FROM admins").get().c;
      res.json({
        needsSetup: adminCount === 0 && !envCfg.configured,
        envPasscodeConfigured: envCfg.configured,
        hasAdmins: adminCount > 0,
        databaseDriver: "sqlite",
        databaseConfigured: true
      });
    });
    router8.post("/auth/setup", adminAuthLimiter2, (req, res) => {
      const envCfg = getEnvAdminConfig();
      if (envCfg.configured) {
        res.status(403).json({
          error: "Administrator credentials are configured via server environment variables. Please sign in directly."
        });
        return;
      }
      const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
        res.status(400).json({ error: "Username must be 3\u201332 characters (letters, numbers, _, ., -)." });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: "Please provide a valid administrator email address." });
        return;
      }
      if (password.length < 10 || password.length > 128) {
        res.status(400).json({ error: "Administrator password must be at least 10 characters long." });
        return;
      }
      let createdAdminId = 0;
      let alreadyClaimed = false;
      const setupTx = db.transaction(() => {
        const count = db.prepare("SELECT COUNT(*) as c FROM admins").get().c;
        if (count > 0) {
          alreadyClaimed = true;
          return;
        }
        const publicId = generatePublicId("ADM");
        const hash = hashPassword(password);
        const info = db.prepare(
          `INSERT INTO admins (public_id, username, email, password_hash, role, is_active, last_login_at)
         VALUES (?, ?, ?, ?, 'super_admin', 1, datetime('now'))`
        ).run(publicId, username, email, hash);
        createdAdminId = Number(info.lastInsertRowid);
      });
      setupTx();
      if (alreadyClaimed) {
        res.status(409).json({ error: "Initial administrator account has already been claimed." });
        return;
      }
      const ip = getClientIp(req);
      const { rawToken, csrfToken, expiresAt } = createAdminSession2(createdAdminId, ip, req.headers["user-agent"] || "");
      setSessionCookie(res, req, ADMIN_COOKIE_NAME2, rawToken, 12 * 60 * 60);
      const admin = db.prepare("SELECT * FROM admins WHERE id = ?").get(createdAdminId);
      logActivity({
        actorType: "admin",
        actorId: admin.id,
        actorLabel: `${admin.username} (${admin.public_id})`,
        action: "INITIAL_ADMIN_SETUP",
        entityType: "admin",
        entityId: admin.public_id,
        details: "Claimed initial super_admin account",
        ipAddress: ip
      });
      res.status(201).json({
        admin: serializeAdmin2(admin),
        sessionToken: rawToken,
        csrfToken,
        expiresAt
      });
    });
    router8.post("/auth/login", adminAuthLimiter2, (req, res) => {
      const identifier = typeof req.body?.identifier === "string" ? req.body.identifier.trim() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const ip = getClientIp(req);
      if (!password) {
        res.status(400).json({ error: "Password is required." });
        return;
      }
      const recentFails = db.prepare(
        `SELECT COUNT(*) as c FROM login_attempts
         WHERE scope = 'admin' AND ip_address = ? AND succeeded = 0
         AND datetime(created_at) >= datetime('now', '-15 minutes')`
      ).get(ip).c;
      if (recentFails >= 5) {
        logActivity({
          actorType: "system",
          actorLabel: "Security Guard",
          action: "ADMIN_LOGIN_LOCKOUT",
          details: `Locked out IP ${ip} after ${recentFails} failed attempts`,
          ipAddress: ip
        });
        res.status(429).json({
          error: "Too many failed administrator login attempts. Access is temporarily locked for 15 minutes."
        });
        return;
      }
      const envCfg = getEnvAdminConfig();
      let authenticatedAdmin = null;
      if (envCfg.configured && safeCompareStrings(password, envCfg.password)) {
        const idLower = identifier.toLowerCase();
        const matchesEnv = !idLower || idLower === envCfg.username.toLowerCase() || idLower === envCfg.email || idLower === "admin";
        if (matchesEnv) {
          let existing = db.prepare("SELECT * FROM admins WHERE lower(email) = lower(?) OR lower(username) = lower(?)").get(envCfg.email, envCfg.username);
          if (!existing) {
            const publicId = generatePublicId("ADM");
            const info = db.prepare(
              `INSERT INTO admins (public_id, username, email, password_hash, role, is_active, last_login_at)
             VALUES (?, ?, ?, ?, 'super_admin', 1, datetime('now'))`
            ).run(publicId, envCfg.username, envCfg.email, hashPassword(envCfg.password));
            existing = db.prepare("SELECT * FROM admins WHERE id = ?").get(Number(info.lastInsertRowid));
          } else {
            db.prepare("UPDATE admins SET is_active = 1, role = 'super_admin', last_login_at = datetime('now') WHERE id = ?").run(
              existing.id
            );
          }
          authenticatedAdmin = existing;
        }
      }
      if (!authenticatedAdmin && identifier) {
        const record = db.prepare("SELECT * FROM admins WHERE lower(email) = lower(?) OR lower(username) = lower(?)").get(identifier, identifier);
        if (record && record.is_active && verifyPassword(password, record.password_hash)) {
          db.prepare("UPDATE admins SET last_login_at = datetime('now') WHERE id = ?").run(record.id);
          authenticatedAdmin = record;
        }
      }
      if (!authenticatedAdmin) {
        db.prepare(
          "INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES (?, ?, ?, 0)"
        ).run("admin", identifier.slice(0, 100) || "empty", ip);
        res.status(401).json({ error: "Invalid administrator credentials." });
        return;
      }
      db.prepare(
        "INSERT INTO login_attempts (scope, identifier, ip_address, succeeded) VALUES (?, ?, ?, 1)"
      ).run("admin", authenticatedAdmin.email, ip);
      const { rawToken, csrfToken, expiresAt } = createAdminSession2(
        authenticatedAdmin.id,
        ip,
        req.headers["user-agent"] || ""
      );
      setSessionCookie(res, req, ADMIN_COOKIE_NAME2, rawToken, 12 * 60 * 60);
      logActivity({
        actorType: "admin",
        actorId: authenticatedAdmin.id,
        actorLabel: `${authenticatedAdmin.username} (${authenticatedAdmin.public_id})`,
        action: "ADMIN_LOGIN",
        entityType: "admin",
        entityId: authenticatedAdmin.public_id,
        ipAddress: ip
      });
      res.json({
        admin: serializeAdmin2(authenticatedAdmin),
        sessionToken: rawToken,
        csrfToken,
        expiresAt
      });
    });
    router8.post("/auth/logout", (req, res) => {
      const authHeader = req.headers.authorization;
      const cookies = parseCookies(req.headers.cookie);
      const raw = (typeof authHeader === "string" && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null) || (typeof req.headers["x-admin-token"] === "string" ? req.headers["x-admin-token"].trim() : null) || cookies[ADMIN_COOKIE_NAME2] || null;
      if (raw) {
        db.prepare("DELETE FROM sessions WHERE token_hash = ? AND principal_type = 'admin'").run(hashToken(raw));
      }
      clearSessionCookie(res, req, ADMIN_COOKIE_NAME2);
      res.json({ ok: true });
    });
    router8.use(requireAdmin);
    router8.get("/auth/me", (req, res) => {
      res.json({
        admin: serializeAdmin2(req.admin),
        csrfToken: req.adminSession.csrf_token,
        expiresAt: req.adminSession.expires_at
      });
    });
    router8.get("/system/status", (_req, res) => {
      const start = Date.now();
      let dbConnected = false;
      let dbError = null;
      try {
        db.prepare("SELECT 1").get();
        dbConnected = true;
      } catch (err) {
        dbError = err instanceof Error ? err.message : "Unable to reach SQLite database.";
      }
      const envCfg = getEnvAdminConfig();
      res.json({
        backendStatus: "operational",
        databaseDriver: "sqlite",
        databaseStatus: dbConnected ? "connected" : "error",
        databaseLatencyMs: Date.now() - start,
        databaseError: dbError,
        authStatus: envCfg.configured ? "env_provisioned" : "db_managed",
        environment: process.env.NODE_ENV || "development",
        envChecks: {
          databaseUrlConfigured: false,
          adminPasswordEnvConfigured: envCfg.configured,
          sessionSecretConfigured: Boolean(process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16)
        },
        checkedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    });
    router8.get("/analytics", (_req, res) => {
      cleanupExpiredCodes();
      const totalUsers = db.prepare("SELECT COUNT(*) as c FROM users").get().c;
      const blockedUsers = db.prepare("SELECT COUNT(*) as c FROM users WHERE is_blocked = 1").get().c;
      const totalGenerations = db.prepare("SELECT COUNT(*) as c FROM generation_history").get().c;
      const totalRewardRecords = db.prepare("SELECT COUNT(*) as c FROM rewards WHERE is_deleted = 0").get().c;
      const totalRedemptions = db.prepare("SELECT COUNT(*) as c FROM redemption_history").get().c;
      const activeInventory = getAvailableRewardCount();
      const threshold = Math.max(1, parseInt(getSetting("low_stock_threshold", "5"), 10) || 5);
      const dailyGenCount = db.prepare("SELECT COUNT(*) as c FROM generation_history WHERE datetime(created_at) >= datetime('now', '-1 day')").get().c;
      const weeklyGenCount = db.prepare("SELECT COUNT(*) as c FROM generation_history WHERE datetime(created_at) >= datetime('now', '-7 days')").get().c;
      const monthlyGenCount = db.prepare("SELECT COUNT(*) as c FROM generation_history WHERE datetime(created_at) >= datetime('now', '-30 days')").get().c;
      const dailyGenRows = db.prepare(
        `SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
       FROM generation_history
       WHERE datetime(created_at) >= datetime('now', '-13 days')
       GROUP BY day`
      ).all();
      const dailyRedeemRows = db.prepare(
        `SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
       FROM redemption_history
       WHERE datetime(created_at) >= datetime('now', '-13 days')
       GROUP BY day`
      ).all();
      const dailyUserRows = db.prepare(
        `SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
       FROM users
       WHERE datetime(created_at) >= datetime('now', '-13 days')
       GROUP BY day`
      ).all();
      const genMap = new Map(dailyGenRows.map((r) => [r.day, r.count]));
      const redMap = new Map(dailyRedeemRows.map((r) => [r.day, r.count]));
      const usrMap = new Map(dailyUserRows.map((r) => [r.day, r.count]));
      const activitySeries = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date(Date.now() - i * 864e5);
        const iso = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
        activitySeries.push({
          date: iso,
          label,
          generations: genMap.get(iso) || 0,
          redemptions: redMap.get(iso) || 0,
          users: usrMap.get(iso) || 0
        });
      }
      const categoryStats = db.prepare(
        `SELECT c.name,
              COUNT(r.id) as entries,
              COALESCE(SUM(CASE WHEN r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses THEN (r.max_uses - r.used_count) ELSE 0 END), 0) as available,
              COALESCE(SUM(r.used_count), 0) as used
       FROM reward_categories c
       LEFT JOIN rewards r ON r.category_id = c.id AND r.is_deleted = 0
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`
      ).all();
      const recentActivity = db.prepare(
        `SELECT id, actor_type, actor_label, action, entity_type, entity_id, details, created_at
       FROM activity_logs
       ORDER BY created_at DESC
       LIMIT 20`
      ).all();
      const adminAlerts = db.prepare(
        `SELECT id, title, message, severity, is_read, created_at
       FROM notifications
       WHERE audience = 'admin'
       ORDER BY created_at DESC
       LIMIT 15`
      ).all();
      const activeRewardRecords = db.prepare("SELECT COUNT(*) as c FROM rewards WHERE is_deleted = 0 AND is_enabled = 1").get().c;
      const disabledRewardRecords = db.prepare("SELECT COUNT(*) as c FROM rewards WHERE is_deleted = 0 AND is_enabled = 0").get().c;
      const recentAdminActions = db.prepare(
        `SELECT id, actor_type, actor_label, action, entity_type, entity_id, details, created_at
       FROM activity_logs
       WHERE actor_type = 'admin'
       ORDER BY created_at DESC
       LIMIT 12`
      ).all();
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
          isLowStock: activeInventory <= threshold
        },
        activitySeries,
        categoryStats,
        recentActivity,
        recentAdminActions,
        adminAlerts
      });
    });
    router8.post("/alerts/read-all", (_req, res) => {
      db.prepare("UPDATE notifications SET is_read = 1 WHERE audience = 'admin'").run();
      res.json({ ok: true });
    });
    router8.get("/categories", (_req, res) => {
      const rows = db.prepare(
        `SELECT c.*, COUNT(CASE WHEN r.is_deleted = 0 THEN r.id END) as reward_count
       FROM reward_categories c
       LEFT JOIN rewards r ON r.category_id = c.id
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`
      ).all();
      res.json({ categories: rows });
    });
    router8.post("/categories", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
      const sortOrder = Number.isFinite(Number(req.body?.sortOrder)) ? Number(req.body.sortOrder) : 0;
      if (!name || name.length > 60) {
        res.status(400).json({ error: "Category name is required (max 60 characters)." });
        return;
      }
      const slug = slugify2(name);
      const exists = db.prepare("SELECT id FROM reward_categories WHERE lower(name) = lower(?) OR slug = ?").get(name, slug);
      if (exists) {
        res.status(409).json({ error: "A category with that name already exists." });
        return;
      }
      const info = db.prepare("INSERT INTO reward_categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)").run(name, slug, description || null, sortOrder);
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "CATEGORY_CREATED",
        entityType: "category",
        entityId: String(info.lastInsertRowid),
        details: name,
        ipAddress: getClientIp(req)
      });
      res.status(201).json({ id: Number(info.lastInsertRowid), name, slug, description, sort_order: sortOrder });
    });
    router8.delete("/categories/:id", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const id = parseInt(req.params.id, 10);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: "Invalid category ID." });
        return;
      }
      db.prepare("DELETE FROM reward_categories WHERE id = ?").run(id);
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "CATEGORY_DELETED",
        entityType: "category",
        entityId: String(id),
        ipAddress: getClientIp(req)
      });
      res.json({ ok: true });
    });
    router8.get("/rewards", (req, res) => {
      const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
      const status = typeof req.query.status === "string" ? req.query.status : "all";
      const rows = db.prepare(
        `SELECT r.*, c.name as category_name
       FROM rewards r
       LEFT JOIN reward_categories c ON c.id = r.category_id
       WHERE r.is_deleted = 0
       ORDER BY r.created_at DESC`
      ).all();
      const enriched = rows.map((r) => {
        const expired = isExpiredDate(r.expires_at);
        const depleted = Number(r.used_count) >= Number(r.max_uses);
        return {
          ...r,
          is_expired: expired,
          is_depleted: depleted,
          remaining_uses: Math.max(0, Number(r.max_uses) - Number(r.used_count))
        };
      });
      const stats = {
        total: enriched.length,
        active: enriched.filter((r) => Boolean(r.is_enabled) && !r.is_expired && !r.is_depleted).length,
        disabled: enriched.filter((r) => !r.is_enabled).length,
        depleted: enriched.filter((r) => r.is_depleted).length,
        expired: enriched.filter((r) => r.is_expired).length
      };
      const filtered = enriched.filter((r) => {
        if (status === "available" && (!r.is_enabled || r.is_expired || r.is_depleted)) return false;
        if (status === "disabled" && Boolean(r.is_enabled)) return false;
        if (status === "depleted" && !r.is_depleted) return false;
        if (status === "expired" && !r.is_expired) return false;
        if (q) {
          const hay = `${String(r.title || "")} ${String(r.code || "")} ${String(r.category_name || "")} ${String(r.public_id || "")}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      });
      res.json({ rewards: filtered, stats });
    });
    router8.post("/rewards", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
      const redeemInstructions = typeof req.body?.redeemInstructions === "string" ? req.body.redeemInstructions.trim() : "";
      const categoryId = req.body?.categoryId ? parseInt(String(req.body.categoryId), 10) : null;
      const usageType = req.body?.usageType === "reusable" ? "reusable" : "single_use";
      const maxUses = usageType === "single_use" ? 1 : Math.max(1, Math.min(1e5, parseInt(String(req.body?.maxUses || 10), 10) || 10));
      const expiresAt = typeof req.body?.expiresAt === "string" && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
      const isEnabled = req.body?.isEnabled === false ? 0 : 1;
      if (!title || !code) {
        res.status(400).json({ error: "Reward title and authorized code are required." });
        return;
      }
      const dup = db.prepare("SELECT id, is_deleted FROM rewards WHERE lower(code) = lower(?)").get(code);
      if (dup) {
        res.status(409).json({
          error: dup.is_deleted ? "This code already existed in archived records (duplicate detected)." : "Duplicate reward code detected. That code is already in inventory."
        });
        return;
      }
      const publicId = generatePublicId("RWD");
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
        req.admin.id
      );
      if (getAvailableRewardCount() > (parseInt(getSetting("low_stock_threshold", "5"), 10) || 5)) {
        db.prepare("UPDATE notifications SET is_read = 1 WHERE audience = 'admin' AND title = 'Low Inventory Alert'").run();
      }
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "REWARD_ADDED",
        entityType: "reward",
        entityId: publicId,
        details: `Added "${title}" (${usageType}, max ${maxUses})`,
        ipAddress: getClientIp(req)
      });
      res.status(201).json({ publicId });
    });
    router8.patch("/rewards/:id", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const id = parseInt(req.params.id, 10);
      const existing = db.prepare("SELECT * FROM rewards WHERE id = ? AND is_deleted = 0").get(id);
      if (!existing) {
        res.status(404).json({ error: "Reward not found." });
        return;
      }
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : String(existing.title);
      const description = req.body?.description !== void 0 ? String(req.body.description || "").trim() || null : existing.description;
      const redeemInstructions = req.body?.redeemInstructions !== void 0 ? String(req.body.redeemInstructions || "").trim() || null : existing.redeem_instructions;
      const categoryId = req.body?.categoryId !== void 0 ? req.body.categoryId ? parseInt(String(req.body.categoryId), 10) : null : existing.category_id;
      const usageType = req.body?.usageType === "reusable" ? "reusable" : req.body?.usageType === "single_use" ? "single_use" : existing.usage_type;
      const maxUses = usageType === "single_use" ? 1 : req.body?.maxUses !== void 0 ? Math.max(1, parseInt(String(req.body.maxUses), 10) || 1) : Number(existing.max_uses);
      const isEnabled = req.body?.isEnabled !== void 0 ? req.body.isEnabled ? 1 : 0 : Number(existing.is_enabled);
      const expiresAt = req.body?.expiresAt !== void 0 ? String(req.body.expiresAt || "").trim() || null : existing.expires_at;
      db.prepare(
        `UPDATE rewards
     SET title = ?, description = ?, category_id = ?, redeem_instructions = ?,
         usage_type = ?, max_uses = ?, is_enabled = ?, expires_at = ?, updated_at = datetime('now')
     WHERE id = ?`
      ).run(title, description, categoryId, redeemInstructions, usageType, maxUses, isEnabled, expiresAt, id);
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "REWARD_UPDATED",
        entityType: "reward",
        entityId: String(existing.public_id),
        details: `Updated "${title}" (enabled=${isEnabled})`,
        ipAddress: getClientIp(req)
      });
      res.json({ ok: true });
    });
    router8.delete("/rewards/:id", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const id = parseInt(req.params.id, 10);
      const existing = db.prepare("SELECT public_id, title FROM rewards WHERE id = ?").get(id);
      if (!existing) {
        res.status(404).json({ error: "Reward not found." });
        return;
      }
      db.prepare("UPDATE rewards SET is_deleted = 1, is_enabled = 0, updated_at = datetime('now') WHERE id = ?").run(id);
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "REWARD_DELETED",
        entityType: "reward",
        entityId: existing.public_id,
        details: `Soft-deleted "${existing.title}"`,
        ipAddress: getClientIp(req)
      });
      res.json({ ok: true });
    });
    router8.post("/rewards/bulk", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
      const redeemInstructions = typeof req.body?.redeemInstructions === "string" ? req.body.redeemInstructions.trim() : "";
      const categoryId = req.body?.categoryId ? parseInt(String(req.body.categoryId), 10) : null;
      const usageType = req.body?.usageType === "reusable" ? "reusable" : "single_use";
      const maxUses = usageType === "single_use" ? 1 : Math.max(1, parseInt(String(req.body?.maxUses || 10), 10) || 10);
      const expiresAt = typeof req.body?.expiresAt === "string" && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
      const rawCodes = typeof req.body?.codesText === "string" ? req.body.codesText : "";
      const lines = rawCodes.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
      if (!title || lines.length === 0) {
        res.status(400).json({ error: "Provide a reward title and at least one code per line." });
        return;
      }
      let added = 0;
      const duplicates = [];
      const seenInBatch = /* @__PURE__ */ new Set();
      const checkDup = db.prepare("SELECT id FROM rewards WHERE lower(code) = lower(?)");
      const insert = db.prepare(
        `INSERT INTO rewards (public_id, title, description, category_id, code, redeem_instructions, usage_type, max_uses, is_enabled, expires_at, created_by_admin_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      );
      const tx = db.transaction(() => {
        for (const code of lines.slice(0, 1e3)) {
          const lower = code.toLowerCase();
          if (seenInBatch.has(lower) || checkDup.get(code)) {
            duplicates.push(code);
            continue;
          }
          seenInBatch.add(lower);
          insert.run(
            generatePublicId("RWD"),
            title,
            description || null,
            Number.isFinite(categoryId) ? categoryId : null,
            code,
            redeemInstructions || null,
            usageType,
            maxUses,
            expiresAt,
            req.admin.id
          );
          added++;
        }
      });
      tx();
      if (added > 0 && getAvailableRewardCount() > (parseInt(getSetting("low_stock_threshold", "5"), 10) || 5)) {
        db.prepare("UPDATE notifications SET is_read = 1 WHERE audience = 'admin' AND title = 'Low Inventory Alert'").run();
      }
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "REWARDS_BULK_ADDED",
        entityType: "reward",
        details: `Imported ${added} codes for "${title}", skipped ${duplicates.length} duplicates`,
        ipAddress: getClientIp(req)
      });
      res.json({ added, skippedDuplicates: duplicates.length, duplicates: duplicates.slice(0, 20) });
    });
    router8.post("/rewards/import-csv", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const csvText = typeof req.body?.csvText === "string" ? req.body.csvText : "";
      if (!csvText.trim()) {
        res.status(400).json({ error: "CSV content is empty." });
        return;
      }
      const rows = parseCsvLines(csvText);
      if (rows.length < 2) {
        res.status(400).json({ error: "CSV must include a header row and at least one data row." });
        return;
      }
      const headers = rows[0].map((h) => h.toLowerCase().trim());
      const idx = (name) => headers.indexOf(name);
      const titleIdx = idx("title");
      const codeIdx = idx("code");
      if (titleIdx === -1 || codeIdx === -1) {
        res.status(400).json({ error: 'CSV header must include at least "title" and "code" columns.' });
        return;
      }
      const catIdx = idx("category");
      const descIdx = idx("description");
      const instrIdx = idx("instructions");
      const typeIdx = idx("usage_type");
      const maxIdx = idx("max_uses");
      const expIdx = idx("expires_at");
      const findCat = db.prepare("SELECT id FROM reward_categories WHERE lower(name) = lower(?) OR slug = ?");
      const checkDup = db.prepare("SELECT id FROM rewards WHERE lower(code) = lower(?)");
      const insert = db.prepare(
        `INSERT INTO rewards (public_id, title, description, category_id, code, redeem_instructions, usage_type, max_uses, is_enabled, expires_at, created_by_admin_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      );
      let added = 0;
      let skipped = 0;
      const tx = db.transaction(() => {
        for (let i = 1; i < Math.min(rows.length, 2001); i++) {
          const r = rows[i];
          const title = (r[titleIdx] || "").trim();
          const code = (r[codeIdx] || "").trim();
          if (!title || !code || checkDup.get(code)) {
            skipped++;
            continue;
          }
          const catName = catIdx >= 0 ? (r[catIdx] || "").trim() : "";
          let catId = null;
          if (catName) {
            const c = findCat.get(catName, slugify2(catName));
            if (c) catId = c.id;
          }
          const usageType = typeIdx >= 0 && r[typeIdx]?.toLowerCase() === "reusable" ? "reusable" : "single_use";
          const maxUses = usageType === "single_use" ? 1 : Math.max(1, parseInt(maxIdx >= 0 ? r[maxIdx] || "10" : "10", 10) || 10);
          const expiresAt = expIdx >= 0 && r[expIdx]?.trim() ? r[expIdx].trim() : null;
          insert.run(
            generatePublicId("RWD"),
            title,
            descIdx >= 0 ? r[descIdx] || null : null,
            catId,
            code,
            instrIdx >= 0 ? r[instrIdx] || null : null,
            usageType,
            maxUses,
            expiresAt,
            req.admin.id
          );
          added++;
        }
      });
      tx();
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "REWARDS_CSV_IMPORTED",
        details: `Imported ${added} rows, skipped ${skipped}`,
        ipAddress: getClientIp(req)
      });
      res.json({ added, skipped });
    });
    router8.get("/rewards/export-csv", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const rows = db.prepare(
        `SELECT r.public_id, r.title, c.name as category, r.code, r.description,
              r.redeem_instructions, r.usage_type, r.max_uses, r.used_count,
              r.is_enabled, r.expires_at, r.created_at
       FROM rewards r
       LEFT JOIN reward_categories c ON c.id = r.category_id
       WHERE r.is_deleted = 0
       ORDER BY r.created_at DESC`
      ).all();
      const header = [
        "public_id",
        "title",
        "category",
        "code",
        "description",
        "instructions",
        "usage_type",
        "max_uses",
        "used_count",
        "is_enabled",
        "expires_at",
        "created_at"
      ];
      const lines = [
        header.join(","),
        ...rows.map(
          (r) => [
            r.public_id,
            r.title,
            r.category || "",
            r.code,
            r.description || "",
            r.redeem_instructions || "",
            r.usage_type,
            r.max_uses,
            r.used_count,
            r.is_enabled ? "true" : "false",
            r.expires_at || "",
            r.created_at
          ].map(sanitizeCsvCell).join(",")
        )
      ];
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "REWARDS_CSV_EXPORTED",
        details: `Exported ${rows.length} inventory records`,
        ipAddress: getClientIp(req)
      });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="crunchyroll-hub-inventory.csv"');
      res.send(lines.join("\n"));
    });
    router8.post("/rewards/cleanup-expired", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const result = cleanupExpiredCodes();
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "EXPIRED_CODES_CLEANED",
        details: `Disabled ${result.rewardsDisabled} reward codes and ${result.redeemsDisabled} redeem codes`,
        ipAddress: getClientIp(req)
      });
      res.json(result);
    });
    router8.get("/redeem-codes", (_req, res) => {
      const rows = db.prepare("SELECT * FROM redeem_codes WHERE is_deleted = 0 ORDER BY created_at DESC").all();
      res.json({
        codes: rows.map((r) => ({
          ...r,
          is_expired: isExpiredDate(r.expires_at),
          remaining_claims: Math.max(0, Number(r.max_claims) - Number(r.claim_count))
        })),
        sectionEnabled: getSetting("redeem_section_enabled", "true") !== "false"
      });
    });
    router8.post("/redeem-codes", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
      const redeemInstructions = typeof req.body?.redeemInstructions === "string" ? req.body.redeemInstructions.trim() : "";
      const usageType = req.body?.usageType === "single_use" ? "single_use" : "reusable";
      const maxClaims = usageType === "single_use" ? 1 : Math.max(1, parseInt(String(req.body?.maxClaims || 100), 10) || 100);
      const expiresAt = typeof req.body?.expiresAt === "string" && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
      if (!title || !code) {
        res.status(400).json({ error: "Title and promotional code are required." });
        return;
      }
      const dup = db.prepare("SELECT id FROM redeem_codes WHERE lower(code) = lower(?)").get(code);
      if (dup) {
        res.status(409).json({ error: "Duplicate promotional code detected." });
        return;
      }
      const publicId = generatePublicId("PRM");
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
        req.admin.id
      );
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "REDEEM_CODE_ADDED",
        entityType: "redeem_code",
        entityId: publicId,
        details: `Added promo "${title}" (${usageType})`,
        ipAddress: getClientIp(req)
      });
      res.status(201).json({ publicId });
    });
    router8.post("/redeem-codes/bulk", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
      const redeemInstructions = typeof req.body?.redeemInstructions === "string" ? req.body.redeemInstructions.trim() : "";
      const usageType = req.body?.usageType === "single_use" ? "single_use" : "reusable";
      const maxClaims = usageType === "single_use" ? 1 : Math.max(1, parseInt(String(req.body?.maxClaims || 100), 10) || 100);
      const expiresAt = typeof req.body?.expiresAt === "string" && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;
      const rawCodes = typeof req.body?.codesText === "string" ? req.body.codesText : "";
      const lines = rawCodes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!title || lines.length === 0) {
        res.status(400).json({ error: "Provide a title and at least one promotional code." });
        return;
      }
      let added = 0;
      let skipped = 0;
      const checkDup = db.prepare("SELECT id FROM redeem_codes WHERE lower(code) = lower(?)");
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
            generatePublicId("PRM"),
            title,
            description || null,
            code,
            redeemInstructions || null,
            usageType,
            maxClaims,
            expiresAt,
            req.admin.id
          );
          added++;
        }
      });
      tx();
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "REDEEM_BULK_ADDED",
        details: `Added ${added} promo codes, skipped ${skipped} duplicates`,
        ipAddress: getClientIp(req)
      });
      res.json({ added, skipped });
    });
    router8.patch("/redeem-codes/:id", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const id = parseInt(req.params.id, 10);
      const existing = db.prepare("SELECT * FROM redeem_codes WHERE id = ? AND is_deleted = 0").get(id);
      if (!existing) {
        res.status(404).json({ error: "Promotional code not found." });
        return;
      }
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : String(existing.title);
      const description = req.body?.description !== void 0 ? String(req.body.description || "").trim() || null : existing.description;
      const redeemInstructions = req.body?.redeemInstructions !== void 0 ? String(req.body.redeemInstructions || "").trim() || null : existing.redeem_instructions;
      const usageType = req.body?.usageType === "single_use" ? "single_use" : req.body?.usageType === "reusable" ? "reusable" : existing.usage_type;
      const maxClaims = usageType === "single_use" ? 1 : req.body?.maxClaims !== void 0 ? Math.max(1, parseInt(String(req.body.maxClaims), 10) || 1) : Number(existing.max_claims);
      const isEnabled = req.body?.isEnabled !== void 0 ? req.body.isEnabled ? 1 : 0 : Number(existing.is_enabled);
      const expiresAt = req.body?.expiresAt !== void 0 ? String(req.body.expiresAt || "").trim() || null : existing.expires_at;
      db.prepare(
        `UPDATE redeem_codes
     SET title = ?, description = ?, redeem_instructions = ?, usage_type = ?,
         max_claims = ?, is_enabled = ?, expires_at = ?, updated_at = datetime('now')
     WHERE id = ?`
      ).run(title, description, redeemInstructions, usageType, maxClaims, isEnabled, expiresAt, id);
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "REDEEM_CODE_UPDATED",
        entityType: "redeem_code",
        entityId: String(existing.public_id),
        details: `Updated "${title}"`,
        ipAddress: getClientIp(req)
      });
      res.json({ ok: true });
    });
    router8.delete("/redeem-codes/:id", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const id = parseInt(req.params.id, 10);
      db.prepare("UPDATE redeem_codes SET is_deleted = 1, is_enabled = 0, updated_at = datetime('now') WHERE id = ?").run(id);
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "REDEEM_CODE_DELETED",
        entityType: "redeem_code",
        entityId: String(id),
        ipAddress: getClientIp(req)
      });
      res.json({ ok: true });
    });
    router8.get("/redemption-history", (_req, res) => {
      const rows = db.prepare(
        `SELECT rh.public_id, rh.title, rh.code_snapshot, rh.usage_type, rh.created_at,
              u.public_id as user_public_id, u.username
       FROM redemption_history rh
       JOIN users u ON u.id = rh.user_id
       ORDER BY rh.created_at DESC
       LIMIT 200`
      ).all();
      res.json({ history: rows });
    });
    router8.get("/users", (req, res) => {
      const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
      const defaultLimit = Math.max(0, parseInt(getSetting("default_daily_limit", "5"), 10) || 5);
      const rows = db.prepare(
        `SELECT id, public_id, username, email, referral_code, bonus_daily_limit, custom_daily_limit,
              daily_used_count, total_generations, total_redemptions, streak_days, reward_points,
              is_blocked, blocked_reason, created_at, last_active_at
       FROM users
       ORDER BY created_at DESC`
      ).all();
      const filtered = rows.filter((u) => {
        if (!q) return true;
        const hay = `${u.public_id} ${u.username} ${u.email}`.toLowerCase();
        return hay.includes(q);
      }).map((u) => ({
        ...u,
        effective_daily_limit: (u.custom_daily_limit !== null ? Number(u.custom_daily_limit) : defaultLimit) + Number(u.bonus_daily_limit || 0)
      }));
      res.json({ users: filtered, defaultDailyLimit: defaultLimit });
    });
    router8.get("/users/:id/activity", (req, res) => {
      const id = parseInt(req.params.id, 10);
      const user = db.prepare("SELECT id, public_id, username, email FROM users WHERE id = ?").get(id);
      if (!user) {
        res.status(404).json({ error: "User not found." });
        return;
      }
      const generations = db.prepare("SELECT public_id, reward_title, category_name, created_at FROM generation_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 30").all(id);
      const redemptions = db.prepare("SELECT public_id, title, usage_type, created_at FROM redemption_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 30").all(id);
      const logs = db.prepare("SELECT action, details, ip_address, created_at FROM activity_logs WHERE actor_type = 'user' AND actor_id = ? ORDER BY created_at DESC LIMIT 30").all(id);
      res.json({ user, generations, redemptions, logs });
    });
    router8.patch("/users/:id", requireAdminRole(["super_admin", "manager", "moderator"]), (req, res) => {
      const id = parseInt(req.params.id, 10);
      const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
      if (!existing) {
        res.status(404).json({ error: "User not found." });
        return;
      }
      if (req.body?.isBlocked !== void 0) {
        const blocked = req.body.isBlocked ? 1 : 0;
        const reason = typeof req.body?.blockedReason === "string" ? req.body.blockedReason.trim().slice(0, 200) : null;
        db.prepare("UPDATE users SET is_blocked = ?, blocked_reason = ? WHERE id = ?").run(blocked, reason, id);
        if (blocked) {
          db.prepare("DELETE FROM sessions WHERE principal_type = 'user' AND principal_id = ?").run(id);
        }
        logActivity({
          actorType: "admin",
          actorId: req.admin.id,
          actorLabel: req.admin.username,
          action: blocked ? "USER_BLOCKED" : "USER_UNBLOCKED",
          entityType: "user",
          entityId: String(existing.public_id),
          details: reason || void 0,
          ipAddress: getClientIp(req)
        });
      }
      if (req.body?.customDailyLimit !== void 0) {
        const val = req.body.customDailyLimit === null || req.body.customDailyLimit === "" ? null : Math.max(0, Math.min(1e3, parseInt(String(req.body.customDailyLimit), 10) || 0));
        db.prepare("UPDATE users SET custom_daily_limit = ? WHERE id = ?").run(val, id);
        logActivity({
          actorType: "admin",
          actorId: req.admin.id,
          actorLabel: req.admin.username,
          action: "USER_LIMIT_UPDATED",
          entityType: "user",
          entityId: String(existing.public_id),
          details: `Set custom daily limit to ${val === null ? "default" : val}`,
          ipAddress: getClientIp(req)
        });
      }
      if (req.body?.resetDailyUsage) {
        db.prepare("UPDATE users SET daily_used_count = 0 WHERE id = ?").run(id);
        logActivity({
          actorType: "admin",
          actorId: req.admin.id,
          actorLabel: req.admin.username,
          action: "USER_LIMIT_RESET",
          entityType: "user",
          entityId: String(existing.public_id),
          details: "Reset today usage counter to 0",
          ipAddress: getClientIp(req)
        });
      }
      res.json({ ok: true });
    });
    router8.get("/settings", (_req, res) => {
      res.json({ settings: getSettingsMap() });
    });
    router8.put("/settings", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const allowedKeys = [
        "site_name",
        "site_tagline",
        "logo_url",
        "favicon_url",
        "announcement_banner",
        "support_username",
        "support_url",
        "maintenance_mode",
        "maintenance_message",
        "redeem_section_enabled",
        "generator_animation_ms",
        "default_daily_limit",
        "daily_reward_bonus_gens",
        "daily_reward_points",
        "referral_bonus_gens",
        "referral_points",
        "low_stock_threshold",
        "homepage_sections",
        "terms_content",
        "privacy_content"
      ];
      const payload = req.body?.settings;
      if (!payload || typeof payload !== "object") {
        res.status(400).json({ error: "Invalid settings object." });
        return;
      }
      for (const key of allowedKeys) {
        if (payload[key] === void 0) continue;
        const val = String(payload[key]);
        if (["logo_url", "favicon_url", "support_url"].includes(key) && val && !isSafeHttpOrRelativeUrl(val)) {
          res.status(400).json({ error: `Invalid or unsafe URL for ${key}.` });
          return;
        }
        setSetting(key, val);
      }
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "SETTINGS_UPDATED",
        details: Object.keys(payload).filter((k) => allowedKeys.includes(k)).join(", "),
        ipAddress: getClientIp(req)
      });
      res.json({ settings: getSettingsMap() });
    });
    router8.get("/announcements", (_req, res) => {
      res.json({ announcements: db.prepare("SELECT * FROM announcements ORDER BY created_at DESC").all() });
    });
    router8.post("/announcements", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
      const tone = ["info", "promo", "warning"].includes(req.body?.tone) ? req.body.tone : "info";
      if (!title || !message) {
        res.status(400).json({ error: "Title and message are required." });
        return;
      }
      const info = db.prepare("INSERT INTO announcements (title, message, tone, is_active) VALUES (?, ?, ?, 1)").run(title, message, tone);
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "ANNOUNCEMENT_CREATED",
        details: title,
        ipAddress: getClientIp(req)
      });
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    });
    router8.delete("/announcements/:id", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      db.prepare("DELETE FROM announcements WHERE id = ?").run(parseInt(req.params.id, 10));
      res.json({ ok: true });
    });
    router8.get("/faqs", (_req, res) => {
      res.json({ faqs: db.prepare("SELECT * FROM faqs ORDER BY sort_order ASC, id ASC").all() });
    });
    router8.post("/faqs", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
      const answer = typeof req.body?.answer === "string" ? req.body.answer.trim() : "";
      const sortOrder = parseInt(String(req.body?.sortOrder || 0), 10) || 0;
      if (!question || !answer) {
        res.status(400).json({ error: "Question and answer are required." });
        return;
      }
      const info = db.prepare("INSERT INTO faqs (question, answer, sort_order, is_active) VALUES (?, ?, ?, 1)").run(question, answer, sortOrder);
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    });
    router8.delete("/faqs/:id", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      db.prepare("DELETE FROM faqs WHERE id = ?").run(parseInt(req.params.id, 10));
      res.json({ ok: true });
    });
    router8.post("/notifications/broadcast", requireAdminRole(["super_admin", "manager"]), (req, res) => {
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
      const severity = ["info", "success", "warning", "error"].includes(req.body?.severity) ? req.body.severity : "info";
      if (!title || !message) {
        res.status(400).json({ error: "Notification title and message are required." });
        return;
      }
      db.prepare(
        "INSERT INTO notifications (audience, title, message, severity) VALUES ('all_users', ?, ?, ?)"
      ).run(title, message, severity);
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "NOTIFICATION_BROADCAST",
        details: title,
        ipAddress: getClientIp(req)
      });
      res.status(201).json({ ok: true });
    });
    router8.post("/security/change-password", (req, res) => {
      const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
      const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
      if (!currentPassword || newPassword.length < 10 || newPassword.length > 128) {
        res.status(400).json({ error: "Provide your current password and a new password (10\u2013128 characters)." });
        return;
      }
      const row = db.prepare("SELECT password_hash FROM admins WHERE id = ?").get(req.admin.id);
      const envCfg = getEnvAdminConfig();
      const matchesDb = row ? verifyPassword(currentPassword, row.password_hash) : false;
      const matchesEnv = envCfg.configured && safeCompareStrings(currentPassword, envCfg.password);
      if (!matchesDb && !matchesEnv) {
        res.status(401).json({ error: "Current password is incorrect." });
        return;
      }
      db.prepare("UPDATE admins SET password_hash = ? WHERE id = ?").run(hashPassword(newPassword), req.admin.id);
      db.prepare("DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = ? AND id != ?").run(
        req.admin.id,
        req.adminSession.id
      );
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "ADMIN_PASSWORD_CHANGED",
        entityType: "admin",
        entityId: req.admin.public_id,
        details: "Updated admin password hash and revoked other sessions",
        ipAddress: getClientIp(req)
      });
      res.json({
        ok: true,
        envOverrideWarning: envCfg.configured ? "Note: ADMIN_PASSWORD/ADMIN_PASSCODE is set in environment variables and still overrides login until updated in your hosting dashboard." : null
      });
    });
    router8.get("/security/sessions", (req, res) => {
      const rows = db.prepare(
        `SELECT id, ip_address, user_agent, expires_at, created_at
       FROM sessions
       WHERE principal_type = 'admin' AND principal_id = ? AND datetime(expires_at) > datetime('now')
       ORDER BY created_at DESC`
      ).all(req.admin.id);
      res.json({
        sessions: rows.map((s) => ({
          ...s,
          is_current: s.id === req.adminSession.id
        }))
      });
    });
    router8.delete("/security/sessions/:id", (req, res) => {
      const id = parseInt(req.params.id, 10);
      db.prepare("DELETE FROM sessions WHERE id = ? AND principal_type = 'admin' AND principal_id = ?").run(
        id,
        req.admin.id
      );
      res.json({ ok: true });
    });
    router8.post("/security/sessions/revoke-others", (req, res) => {
      db.prepare("DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = ? AND id != ?").run(
        req.admin.id,
        req.adminSession.id
      );
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "ADMIN_SESSIONS_REVOKED",
        details: "Revoked all other active admin sessions",
        ipAddress: getClientIp(req)
      });
      res.json({ ok: true });
    });
    router8.get("/security/attempts", (_req, res) => {
      const rows = db.prepare(
        "SELECT id, identifier, ip_address, succeeded, created_at FROM login_attempts WHERE scope = 'admin' ORDER BY created_at DESC LIMIT 50"
      ).all();
      res.json({ attempts: rows });
    });
    router8.get("/admins", requireAdminRole(["super_admin"]), (_req, res) => {
      const rows = db.prepare("SELECT id, public_id, username, email, role, is_active, created_at, last_login_at FROM admins ORDER BY created_at ASC").all();
      res.json({ admins: rows });
    });
    router8.post("/admins", requireAdminRole(["super_admin"]), (req, res) => {
      const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
      const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const role = ["super_admin", "manager", "moderator"].includes(req.body?.role) ? req.body.role : "moderator";
      if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10) {
        res.status(400).json({ error: "Valid username, email, and password (min 10 chars) are required." });
        return;
      }
      const dup = db.prepare("SELECT id FROM admins WHERE lower(email) = lower(?) OR lower(username) = lower(?)").get(email, username);
      if (dup) {
        res.status(409).json({ error: "An admin with that username or email already exists." });
        return;
      }
      const publicId = generatePublicId("ADM");
      db.prepare(
        "INSERT INTO admins (public_id, username, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, 1)"
      ).run(publicId, username, email, hashPassword(password), role);
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "ADMIN_CREATED",
        entityType: "admin",
        entityId: publicId,
        details: `Created ${role} "${username}"`,
        ipAddress: getClientIp(req)
      });
      res.status(201).json({ publicId });
    });
    router8.delete("/admins/:id", requireAdminRole(["super_admin"]), (req, res) => {
      const id = parseInt(req.params.id, 10);
      if (id === req.admin.id) {
        res.status(400).json({ error: "You cannot delete your own active administrator account." });
        return;
      }
      db.prepare("DELETE FROM admins WHERE id = ?").run(id);
      db.prepare("DELETE FROM sessions WHERE principal_type = 'admin' AND principal_id = ?").run(id);
      res.json({ ok: true });
    });
    router8.get("/logs", (req, res) => {
      const actorType = typeof req.query.actorType === "string" ? req.query.actorType : "all";
      const rows = actorType === "admin" || actorType === "user" || actorType === "system" ? db.prepare("SELECT * FROM activity_logs WHERE actor_type = ? ORDER BY created_at DESC LIMIT 200").all(actorType) : db.prepare("SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 200").all();
      const errorLogs = db.prepare("SELECT * FROM error_logs ORDER BY created_at DESC LIMIT 100").all();
      res.json({ activityLogs: rows, errorLogs });
    });
    router8.get("/system/backup", requireAdminRole(["super_admin"]), (req, res) => {
      const backup = {
        version: 1,
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        exportedBy: req.admin.username,
        tables: {
          reward_categories: db.prepare("SELECT * FROM reward_categories").all(),
          rewards: db.prepare("SELECT * FROM rewards").all(),
          redeem_codes: db.prepare("SELECT * FROM redeem_codes").all(),
          announcements: db.prepare("SELECT * FROM announcements").all(),
          faqs: db.prepare("SELECT * FROM faqs").all(),
          settings: db.prepare("SELECT * FROM settings").all(),
          users: db.prepare(
            `SELECT id, public_id, username, email, password_hash, referral_code, bonus_daily_limit,
                  custom_daily_limit, daily_used_count, daily_reset_date, total_generations,
                  total_redemptions, streak_days, last_daily_reward_date, reward_points,
                  is_blocked, blocked_reason, created_at, last_active_at
           FROM users`
          ).all(),
          generation_history: db.prepare("SELECT * FROM generation_history").all(),
          redemption_history: db.prepare("SELECT * FROM redemption_history").all()
        }
      };
      logActivity({
        actorType: "admin",
        actorId: req.admin.id,
        actorLabel: req.admin.username,
        action: "DATABASE_BACKUP_EXPORTED",
        ipAddress: getClientIp(req)
      });
      res.setHeader("Content-Type", "application/json");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="crunchyroll-hub-backup-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json"`
      );
      res.send(JSON.stringify(backup, null, 2));
    });
    router8.post("/system/restore", requireAdminRole(["super_admin"]), (req, res) => {
      const data = req.body?.backup;
      if (!data || typeof data !== "object" || !data.tables || typeof data.tables !== "object") {
        res.status(400).json({ error: "Invalid backup JSON file format." });
        return;
      }
      try {
        const t = data.tables;
        const tx = db.transaction(() => {
          if (Array.isArray(t.settings)) {
            const up = db.prepare(
              `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
            );
            for (const s of t.settings) {
              if (typeof s.key === "string" && s.value !== void 0) up.run(s.key, String(s.value));
            }
          }
          if (Array.isArray(t.reward_categories)) {
            const ins = db.prepare(
              "INSERT OR IGNORE INTO reward_categories (id, name, slug, description, sort_order) VALUES (?, ?, ?, ?, ?)"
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
                String(r.public_id || generatePublicId("RWD")),
                String(r.title),
                r.description ?? null,
                r.category_id ?? null,
                String(r.code),
                r.redeem_instructions ?? null,
                r.usage_type === "reusable" ? "reusable" : "single_use",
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
                String(r.public_id || generatePublicId("PRM")),
                String(r.title),
                r.description ?? null,
                String(r.code),
                r.redeem_instructions ?? null,
                r.usage_type === "single_use" ? "single_use" : "reusable",
                Math.max(1, Number(r.max_claims || 1)),
                Math.max(0, Number(r.claim_count || 0)),
                r.is_enabled ? 1 : 0,
                r.is_deleted ? 1 : 0,
                r.expires_at ?? null
              );
            }
          }
          if (Array.isArray(t.announcements)) {
            const ins = db.prepare("INSERT OR IGNORE INTO announcements (id, title, message, tone, is_active) VALUES (?, ?, ?, ?, ?)");
            for (const a of t.announcements) {
              ins.run(a.id, String(a.title), String(a.message), ["info", "promo", "warning"].includes(String(a.tone)) ? a.tone : "info", a.is_active ? 1 : 0);
            }
          }
          if (Array.isArray(t.faqs)) {
            const ins = db.prepare("INSERT OR IGNORE INTO faqs (id, question, answer, sort_order, is_active) VALUES (?, ?, ?, ?, ?)");
            for (const f of t.faqs) {
              ins.run(f.id, String(f.question), String(f.answer), Number(f.sort_order || 0), f.is_active ? 1 : 0);
            }
          }
        });
        tx();
        logActivity({
          actorType: "admin",
          actorId: req.admin.id,
          actorLabel: req.admin.username,
          action: "DATABASE_RESTORED",
          details: "Merged backup tables into active SQLite database",
          ipAddress: getClientIp(req)
        });
        res.json({ ok: true, message: "Backup restored successfully." });
      } catch (err) {
        logError("db_restore", err, req.path, req.method);
        res.status(500).json({ error: "Failed to restore backup. Please verify the file format." });
      }
    });
    admin_default = router8;
  }
});

// server.ts
import express2 from "express";
import fs2 from "fs";
import path2 from "path";

// server/app.ts
init_http();
init_pg();
import "dotenv/config";
import express from "express";
var app = express();
app.set("trust proxy", 1);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use(strictCorsMiddleware);
app.use(express.json({ limit: "6mb" }));
app.use("/api", createRateLimiter("global-api", 180, 60 * 1e3));
var initialized = false;
var initPromise = null;
var errorLogger = null;
async function ensureRoutesMounted() {
  if (initialized) return;
  if (!initPromise) {
    initPromise = (async () => {
      if (isPostgresConfigured()) {
        const [{ default: pgPublicRouter }, { default: pgUserRouter }, { default: pgAdminRouter }] = await Promise.all([
          Promise.resolve().then(() => (init_pgPublic(), pgPublic_exports)),
          Promise.resolve().then(() => (init_pgUser(), pgUser_exports)),
          Promise.resolve().then(() => (init_pgAdmin(), pgAdmin_exports))
        ]);
        app.use("/api", pgPublicRouter);
        app.use("/api", pgUserRouter);
        app.use("/api/admin", pgAdminRouter);
        errorLogger = (source, err, reqPath, method) => {
          void pgLogError(source, err, reqPath, method);
        };
      } else if (process.env.VERCEL || process.env.VERCEL_ENV) {
        const missingMsg = "PostgreSQL database is not configured. Set DATABASE_URL in Vercel Environment Variables and redeploy.";
        app.get("/api/health", (_req, res) => {
          res.status(503).json({ status: "unconfigured", database: "missing_database_url", driver: "none", error: missingMsg });
        });
        app.get("/api/admin/auth/status", (_req, res) => {
          res.status(503).json({
            needsSetup: false,
            envPasscodeConfigured: false,
            hasAdmins: false,
            databaseDriver: "none",
            databaseConfigured: false,
            error: missingMsg
          });
        });
        app.use("/api", (_req, res) => {
          res.status(503).json({ error: missingMsg, databaseConfigured: false });
        });
      } else {
        const [
          { initDatabase: initDatabase2, logError: logError2 },
          { default: publicRouter },
          { default: authRouter },
          { default: generatorRouter },
          { default: redeemRouter },
          { default: adminRouter }
        ] = await Promise.all([
          Promise.resolve().then(() => (init_db(), db_exports)),
          Promise.resolve().then(() => (init_public(), public_exports)),
          Promise.resolve().then(() => (init_auth(), auth_exports)),
          Promise.resolve().then(() => (init_generator(), generator_exports)),
          Promise.resolve().then(() => (init_redeem(), redeem_exports)),
          Promise.resolve().then(() => (init_admin(), admin_exports))
        ]);
        initDatabase2();
        app.use("/api", publicRouter);
        app.use("/api", authRouter);
        app.use("/api", generatorRouter);
        app.use("/api", redeemRouter);
        app.use("/api/admin", adminRouter);
        errorLogger = logError2;
      }
      app.use("/api", (_req, res) => {
        res.status(404).json({ error: "API endpoint not found." });
      });
      app.use((err, req, res, _next) => {
        if (errorLogger) {
          errorLogger("express", err, req.path, req.method);
        } else {
          console.error("Server error:", err);
        }
        if (!res.headersSent) {
          res.status(500).json({ error: "An unexpected server error occurred. Please try again." });
        }
      });
      initialized = true;
    })();
  }
  return initPromise;
}
var bootReady = ensureRoutesMounted();
app.use("/api", async (_req, _res, next) => {
  try {
    await ensureRoutesMounted();
    next();
  } catch (err) {
    next(err);
  }
});
var app_default = app;

// server.ts
var PORT = Number(process.env.PORT || 3e3);
var isProduction = process.env.NODE_ENV === "production";
async function startServer() {
  await bootReady;
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app_default.use(vite.middlewares);
  } else {
    const distPath = path2.resolve(process.cwd(), "dist");
    if (fs2.existsSync(distPath)) {
      app_default.use(express2.static(distPath));
      app_default.get("*", (_req, res) => {
        res.sendFile(path2.join(distPath, "index.html"));
      });
    }
  }
  app_default.listen(PORT, "0.0.0.0", () => {
    console.log(`Crunchyroll Hub server running at http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
