import pg from 'pg';

const { Pool } = pg;

let poolInstance: pg.Pool | null = null;
let schemaInitPromise: Promise<void> | null = null;

export function isPostgresConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && (url.startsWith('postgres://') || url.startsWith('postgresql://')));
}

function shouldUseSsl(connectionString: string): boolean | { rejectUnauthorized: boolean } {
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return false;
    }
    if (parsed.searchParams.get('sslmode') === 'disable') {
      return false;
    }
    return { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}

export function getPgPool(): pg.Pool {
  if (!isPostgresConfigured()) {
    throw new Error('DATABASE_URL is not configured for PostgreSQL.');
  }
  if (!poolInstance) {
    const connectionString = process.env.DATABASE_URL!.trim();
    const isServerless = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
    poolInstance = new Pool({
      connectionString,
      ssl: shouldUseSsl(connectionString),
      max: isServerless ? 5 : 10,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
    });
    poolInstance.on('error', (err) => {
      console.error('PostgreSQL pool background error:', err.message);
    });
  }
  return poolInstance;
}

export async function pgQuery<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<pg.QueryResult<T>> {
  await ensurePgSchema();
  return getPgPool().query<T>(text, params);
}

export async function ensurePgSchema(): Promise<void> {
  if (!isPostgresConfigured()) return;
  if (!schemaInitPromise) {
    schemaInitPromise = runSchemaInit().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }
  return schemaInitPromise;
}

async function runSchemaInit(): Promise<void> {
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

    const defaultSettings: Record<string, string> = {
      site_name: 'Crunchyroll Hub',
      site_tagline: 'Official-grade reward vault and promotional code platform.',
      logo_url: '',
      favicon_url: '',
      announcement_banner: '',
      support_username: '@ruhiiiii00',
      support_url: 'https://t.me/ruhiiiii00',
      maintenance_mode: 'false',
      maintenance_message: 'We are performing scheduled maintenance and restocking inventory. Contact @ruhiiiii00 on Telegram.',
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
        'All reward codes and promotional passes distributed through Crunchyroll Hub are provided subject to availability, expiration dates, and usage limits configured by platform administrators.',
      privacy_content:
        'Crunchyroll Hub stores only the account details required to authenticate your session, enforce daily generation limits, record your reward history, and prevent duplicate single-use redemptions.',
    };

    for (const [k, v] of Object.entries(defaultSettings)) {
      await client.query(
        'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
        [k, v]
      );
    }

    const { rows } = await client.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM reward_categories');
    if (Number(rows[0]?.c || 0) === 0) {
      const defaults = [
        ['Fan Passes', 'fan-passes', 'Short-term and trial Crunchyroll Fan memberships.', 1],
        ['Mega Fan', 'mega-fan', 'Enhanced tier access codes with offline viewing perks.', 2],
        ['Store Perks', 'store-perks', 'Promotional discounts and store voucher codes.', 3],
        ['Event Specials', 'event-specials', 'Seasonal drops and limited promotional releases.', 4],
      ];
      for (const [name, slug, desc, order] of defaults) {
        await client.query(
          'INSERT INTO reward_categories (name, slug, description, sort_order) VALUES ($1, $2, $3, $4) ON CONFLICT (slug) DO NOTHING',
          [name, slug, desc, order]
        );
      }
    }

    await client.query('DELETE FROM sessions WHERE expires_at <= NOW()');
  } finally {
    client.release();
  }
}

export async function checkPgHealth(): Promise<{ connected: boolean; latencyMs: number; error?: string }> {
  if (!isPostgresConfigured()) {
    return { connected: false, latencyMs: 0, error: 'DATABASE_URL not configured.' };
  }
  const start = Date.now();
  try {
    await ensurePgSchema();
    await getPgPool().query('SELECT 1');
    return { connected: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      connected: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Unable to connect to PostgreSQL.',
    };
  }
}

export async function pgGetSettingsMap(): Promise<Record<string, string>> {
  const { rows } = await pgQuery<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

export async function pgSetSetting(key: string, value: string): Promise<void> {
  await pgQuery(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, value]
  );
}

export async function pgLogActivity(params: {
  actorType: 'admin' | 'user' | 'system';
  actorId?: number | null;
  actorLabel: string;
  action: string;
  entityType?: string;
  entityId?: string;
  details?: string;
  ipAddress?: string;
}): Promise<void> {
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
        params.ipAddress ?? null,
      ]
    );
  } catch {
    // Non-blocking audit logging
  }
}

export async function pgLogError(
  source: string,
  err: unknown,
  reqPath?: string,
  method?: string
): Promise<void> {
  try {
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack?.slice(0, 2000) ?? null : null;
    await pgQuery(
      'INSERT INTO error_logs (source, message, stack, path, method) VALUES ($1, $2, $3, $4, $5)',
      [source.slice(0, 100), message.slice(0, 500), stack, reqPath ?? null, method ?? null]
    );
  } catch {
    // Non-blocking error logging
  }
}
