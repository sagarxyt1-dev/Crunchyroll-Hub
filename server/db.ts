import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { isExpiredDate } from './security.ts';

const configuredPath = process.env.DATABASE_PATH?.trim();
const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const DB_PATH = configuredPath
  ? path.resolve(configuredPath)
  : isVercel
  ? path.join('/tmp', 'crunchyroll_hub.sqlite')
  : path.resolve(process.cwd(), 'data', 'crunchyroll_hub.sqlite');

const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

export function initDatabase(): void {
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

  // Seed ONLY structural default configuration settings (no demo codes, no fake users, no fake analytics)
  const defaultSettings: Record<string, string> = {
    site_name: 'Crunchyroll Hub',
    site_tagline: 'Official-grade reward vault and promotional code platform.',
    logo_url: '',
    favicon_url: '',
    announcement_banner: '',
    support_username: '@ruhiiiii00',
    support_url: 'https://t.me/ruhiiiii00',
    maintenance_mode: 'false',
    maintenance_message: 'We are performing scheduled maintenance and restocking inventory. Please check back shortly.',
    redeem_section_enabled: 'true',
    generator_animation_ms: '2600',
    default_daily_limit: '5',
    daily_reward_bonus_gens: '1',
    daily_reward_points: '25',
    referral_bonus_gens: '2',
    referral_points: '50',
    low_stock_threshold: '5',
    homepage_sections: JSON.stringify({
      hero: true,
      stats: true,
      recent_rewards: true,
      announcements: true,
      faq: true,
    }),
    terms_content:
      'All reward codes and promotional passes distributed through Crunchyroll Hub are provided subject to availability, expiration dates, and usage limits configured by platform administrators. Attempting to bypass daily limits, automate requests, or exploit single-use codes may result in account suspension. Accounts are strictly non-transferable.',
    privacy_content:
      'Crunchyroll Hub stores only the account details required to authenticate your session, enforce daily generation limits, record your reward history, and prevent duplicate single-use redemptions. Passwords are stored exclusively as salted cryptographic hashes, and session cookies are protected with HttpOnly attributes. We never sell or share user data with third parties.',
  };

  const upsertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  const seedTx = db.transaction(() => {
    for (const [k, v] of Object.entries(defaultSettings)) {
      upsertSetting.run(k, v);
    }
    // Clean default categories so admin can immediately start organizing inventory
    const categoryCount = (db.prepare('SELECT COUNT(*) as c FROM reward_categories').get() as { c: number }).c;
    if (categoryCount === 0) {
      const insCat = db.prepare('INSERT INTO reward_categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)');
      insCat.run('Fan Passes', 'fan-passes', 'Short-term and trial Crunchyroll Fan memberships.', 1);
      insCat.run('Mega Fan', 'mega-fan', 'Enhanced tier access codes with offline viewing perks.', 2);
      insCat.run('Store Perks', 'store-perks', 'Promotional discounts and store voucher codes.', 3);
      insCat.run('Event Specials', 'event-specials', 'Seasonal drops and limited promotional releases.', 4);
    }
  });
  seedTx();

  // Remove any expired sessions on boot
  db.prepare("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')").run();
}

export function getSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}

export function getSetting(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value);
}

export function logActivity(params: {
  actorType: 'admin' | 'user' | 'system';
  actorId?: number | null;
  actorLabel: string;
  action: string;
  entityType?: string;
  entityId?: string;
  details?: string;
  ipAddress?: string;
}): void {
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
    // Non-blocking audit logging
  }
}

export function logError(source: string, err: unknown, reqPath?: string, method?: string): void {
  try {
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack?.slice(0, 2000) ?? null : null;
    db.prepare(
      `INSERT INTO error_logs (source, message, stack, path, method) VALUES (?, ?, ?, ?, ?)`
    ).run(source.slice(0, 100), message.slice(0, 500), stack, reqPath ?? null, method ?? null);
  } catch {
    // Non-blocking error logging
  }
}

export function cleanupExpiredCodes(): { rewardsDisabled: number; redeemsDisabled: number } {
  const rewards = db
    .prepare('SELECT id, expires_at FROM rewards WHERE is_enabled = 1 AND is_deleted = 0 AND expires_at IS NOT NULL')
    .all() as Array<{ id: number; expires_at: string }>;

  const redeems = db
    .prepare('SELECT id, expires_at FROM redeem_codes WHERE is_enabled = 1 AND is_deleted = 0 AND expires_at IS NOT NULL')
    .all() as Array<{ id: number; expires_at: string }>;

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

export function getAvailableRewardCount(): number {
  const rows = db
    .prepare(
      `SELECT id, expires_at, usage_type, max_uses, used_count
       FROM rewards
       WHERE is_enabled = 1 AND is_deleted = 0 AND used_count < max_uses`
    )
    .all() as Array<{ id: number; expires_at: string | null; usage_type: string; max_uses: number; used_count: number }>;

  let total = 0;
  for (const r of rows) {
    if (isExpiredDate(r.expires_at)) continue;
    total += Math.max(0, r.max_uses - r.used_count);
  }
  return total;
}

export function getActiveRewardEntriesCount(): number {
  const rows = db
    .prepare(
      `SELECT id, expires_at
       FROM rewards
       WHERE is_enabled = 1 AND is_deleted = 0 AND used_count < max_uses`
    )
    .all() as Array<{ id: number; expires_at: string | null }>;
  return rows.filter((r) => !isExpiredDate(r.expires_at)).length;
}

export function checkAndNotifyLowStock(): void {
  const threshold = Math.max(1, parseInt(getSetting('low_stock_threshold', '5'), 10) || 5);
  const available = getAvailableRewardCount();
  if (available <= threshold) {
    const existing = db
      .prepare(
        `SELECT id FROM notifications
         WHERE audience = 'admin' AND title = 'Low Inventory Alert' AND is_read = 0
         LIMIT 1`
      )
      .get();
    if (!existing) {
      db.prepare(
        `INSERT INTO notifications (audience, title, message, severity)
         VALUES ('admin', 'Low Inventory Alert', ?, 'warning')`
      ).run(
        available === 0
          ? 'Reward inventory is empty (0 available codes). Users cannot generate rewards until new codes are added.'
          : `Only ${available} reward code${available === 1 ? '' : 's'} remain in active inventory (threshold: ${threshold}).`
      );
    }
  }
}

export function resetUserDailyCounterIfNeeded(userId: number): void {
  const today = new Date().toISOString().slice(0, 10);
  const row = db
    .prepare('SELECT daily_reset_date, bonus_daily_limit FROM users WHERE id = ?')
    .get(userId) as { daily_reset_date: string; bonus_daily_limit: number } | undefined;
  if (!row) return;
  if (row.daily_reset_date !== today) {
    db.prepare(
      `UPDATE users SET daily_used_count = 0, bonus_daily_limit = 0, daily_reset_date = ? WHERE id = ?`
    ).run(today, userId);
  }
}

export function getDbPath(): string {
  return DB_PATH;
}
