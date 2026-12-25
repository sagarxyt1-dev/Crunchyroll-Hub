import { Router } from 'express';
import { checkPgHealth, pgGetSettingsMap, pgQuery } from '../pg.ts';
import { isExpiredDate, isSafeHttpOrRelativeUrl } from '../security.ts';

const router = Router();

router.get('/health', async (_req, res) => {
  const health = await checkPgHealth();
  if (!health.connected) {
    res.status(503).json({ status: 'degraded', database: 'unavailable', driver: 'postgresql' });
    return;
  }
  const s = await pgGetSettingsMap();
  res.json({
    status: s.maintenance_mode === 'true' ? 'maintenance' : 'operational',
    database: 'connected',
    driver: 'postgresql',
    latencyMs: health.latencyMs,
    timestamp: new Date().toISOString(),
  });
});

router.get('/public/config', async (_req, res, next) => {
  try {
    const [s, genRes, usrRes, redRes, catRes, rwRes, annRes, faqRes, redeemRes] = await Promise.all([
      pgGetSettingsMap(),
      pgQuery<{ c: string }>('SELECT COUNT(*)::text AS c FROM generation_history'),
      pgQuery<{ c: string }>('SELECT COUNT(*)::text AS c FROM users'),
      pgQuery<{ c: string }>('SELECT COUNT(*)::text AS c FROM redemption_history'),
      pgQuery<{ id: number; name: string; slug: string; description: string | null; sort_order: number }>(
        'SELECT id, name, slug, description, sort_order FROM reward_categories ORDER BY sort_order ASC, name ASC'
      ),
      pgQuery<{
        public_id: string;
        title: string;
        description: string | null;
        category_id: number | null;
        usage_type: string;
        expires_at: string | null;
        created_at: string;
        max_uses: number;
        used_count: number;
        category_name: string | null;
        category_slug: string | null;
      }>(`
        SELECT r.public_id, r.title, r.description, r.category_id, r.usage_type, r.expires_at,
               r.created_at, r.max_uses, r.used_count, c.name AS category_name, c.slug AS category_slug
        FROM rewards r
        LEFT JOIN reward_categories c ON c.id = r.category_id
        WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses
        ORDER BY r.created_at DESC
        LIMIT 24
      `),
      pgQuery('SELECT id, title, message, tone, created_at FROM announcements WHERE is_active = 1 ORDER BY created_at DESC LIMIT 10'),
      pgQuery('SELECT id, question, answer, sort_order FROM faqs WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'),
      pgQuery<{ expires_at: string | null }>(
        'SELECT expires_at FROM redeem_codes WHERE is_enabled = 1 AND is_deleted = 0 AND claim_count < max_claims'
      ),
    ]);

    let homepageSections = { hero: true, stats: true, recent_rewards: true, announcements: true, faq: true };
    try {
      if (s.homepage_sections) homepageSections = { ...homepageSections, ...JSON.parse(s.homepage_sections) };
    } catch {
      // Keep defaults
    }

    const catStock: Record<number, number> = {};
    let availableRewards = 0;
    const validRewards = rwRes.rows.filter((r) => !isExpiredDate(r.expires_at));
    for (const r of validRewards) {
      const rem = Math.max(0, r.max_uses - r.used_count);
      availableRewards += rem;
      if (r.category_id) catStock[r.category_id] = (catStock[r.category_id] || 0) + rem;
    }

    res.json({
      site: {
        name: s.site_name || 'Crunchyroll Hub',
        tagline: s.site_tagline || '',
        logoUrl: isSafeHttpOrRelativeUrl(s.logo_url) ? s.logo_url : '',
        faviconUrl: isSafeHttpOrRelativeUrl(s.favicon_url) ? s.favicon_url : '',
        announcementBanner: s.announcement_banner || '',
        supportUsername: s.support_username || '@ruhiiiii00',
        supportUrl: isSafeHttpOrRelativeUrl(s.support_url) ? s.support_url : 'https://t.me/ruhiiiii00',
        maintenanceMode: s.maintenance_mode === 'true',
        maintenanceMessage: s.maintenance_message || '',
        redeemSectionEnabled: s.redeem_section_enabled !== 'false',
        generatorAnimationMs: Math.min(8000, Math.max(800, parseInt(s.generator_animation_ms || '2600', 10) || 2600)),
        defaultDailyLimit: Math.max(0, parseInt(s.default_daily_limit || '5', 10) || 5),
        dailyRewardBonusGens: Math.max(0, parseInt(s.daily_reward_bonus_gens || '1', 10) || 1),
        dailyRewardPoints: Math.max(0, parseInt(s.daily_reward_points || '25', 10) || 25),
        referralBonusGens: Math.max(0, parseInt(s.referral_bonus_gens || '2', 10) || 2),
        referralPoints: Math.max(0, parseInt(s.referral_points || '50', 10) || 50),
        homepageSections,
        termsContent: s.terms_content || '',
        privacyContent: s.privacy_content || '',
        status: s.maintenance_mode === 'true' ? 'maintenance' : 'operational',
      },
      stats: {
        availableRewards,
        availableRedeemCodes: redeemRes.rows.filter((r) => !isExpiredDate(r.expires_at)).length,
        totalGenerations: Number(genRes.rows[0]?.c || 0),
        totalUsers: Number(usrRes.rows[0]?.c || 0),
        totalRedemptions: Number(redRes.rows[0]?.c || 0),
      },
      categories: catRes.rows.map((c) => ({ ...c, availableCount: catStock[c.id] || 0 })),
      recentRewards: validRewards.slice(0, 8).map((r) => ({
        id: r.public_id,
        title: r.title,
        description: r.description,
        usageType: r.usage_type,
        remainingUses: Math.max(0, r.max_uses - r.used_count),
        categoryName: r.category_name || 'General',
        categorySlug: r.category_slug || 'general',
        expiresAt: r.expires_at,
        createdAt: r.created_at,
      })),
      announcements: annRes.rows,
      faqs: faqRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/rewards/browse', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const cat = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
    const { rows } = await pgQuery<{
      public_id: string;
      title: string;
      description: string | null;
      usage_type: string;
      max_uses: number;
      used_count: number;
      expires_at: string | null;
      created_at: string;
      category_name: string | null;
      category_slug: string | null;
    }>(`
      SELECT r.public_id, r.title, r.description, r.usage_type, r.max_uses, r.used_count,
             r.expires_at, r.created_at, c.name AS category_name, c.slug AS category_slug
      FROM rewards r
      LEFT JOIN reward_categories c ON c.id = r.category_id
      WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses
      ORDER BY r.created_at DESC
    `);
    const filtered = rows
      .filter((r) => !isExpiredDate(r.expires_at))
      .filter((r) => !cat || cat === 'all' || (r.category_slug || 'general') === cat)
      .filter((r) => !q || `${r.title} ${r.description || ''} ${r.category_name || ''}`.toLowerCase().includes(q))
      .map((r) => ({
        id: r.public_id,
        title: r.title,
        description: r.description,
        usageType: r.usage_type,
        remainingUses: Math.max(0, r.max_uses - r.used_count),
        categoryName: r.category_name || 'General',
        categorySlug: r.category_slug || 'general',
        expiresAt: r.expires_at,
        createdAt: r.created_at,
      }));
    res.json({ rewards: filtered });
  } catch (err) {
    next(err);
  }
});

export default router;
