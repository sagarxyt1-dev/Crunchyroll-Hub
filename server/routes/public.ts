import { Router } from 'express';
import {
  cleanupExpiredCodes,
  db,
  getAvailableRewardCount,
  getSettingsMap,
} from '../db.ts';
import { isExpiredDate, isSafeHttpOrRelativeUrl } from '../security.ts';

const router = Router();

router.get('/health', (_req, res) => {
  try {
    db.prepare('SELECT 1').get();
    const maintenanceMode = getSettingsMap().maintenance_mode === 'true';
    res.json({
      status: maintenanceMode ? 'maintenance' : 'operational',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
});

router.get('/public/config', (_req, res) => {
  cleanupExpiredCodes();
  const s = getSettingsMap();
  let homepageSections = {
    hero: true,
    stats: true,
    recent_rewards: true,
    announcements: true,
    faq: true,
  };
  try {
    if (s.homepage_sections) {
      homepageSections = { ...homepageSections, ...JSON.parse(s.homepage_sections) };
    }
  } catch {
    // Keep defaults
  }

  const totalGenerations = (
    db.prepare('SELECT COUNT(*) as c FROM generation_history').get() as { c: number }
  ).c;
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const totalRedemptions = (
    db.prepare('SELECT COUNT(*) as c FROM redemption_history').get() as { c: number }
  ).c;
  const availableRewards = getAvailableRewardCount();
  const activeRedeemRows = db
    .prepare(
      `SELECT id, expires_at FROM redeem_codes
       WHERE is_enabled = 1 AND is_deleted = 0 AND claim_count < max_claims`
    )
    .all() as Array<{ id: number; expires_at: string | null }>;
  const availableRedeemCodes = activeRedeemRows.filter((r) => !isExpiredDate(r.expires_at)).length;

  const categories = db
    .prepare(
      `SELECT c.id, c.name, c.slug, c.description, c.sort_order
       FROM reward_categories c
       ORDER BY c.sort_order ASC, c.name ASC`
    )
    .all() as Array<{ id: number; name: string; slug: string; description: string | null; sort_order: number }>;

  const availRewardsByCat = db
    .prepare(
      `SELECT category_id, expires_at, max_uses, used_count
       FROM rewards
       WHERE is_enabled = 1 AND is_deleted = 0 AND used_count < max_uses`
    )
    .all() as Array<{ category_id: number | null; expires_at: string | null; max_uses: number; used_count: number }>;

  const catStock: Record<number, number> = {};
  for (const r of availRewardsByCat) {
    if (r.category_id && !isExpiredDate(r.expires_at)) {
      catStock[r.category_id] = (catStock[r.category_id] || 0) + Math.max(0, r.max_uses - r.used_count);
    }
  }

  // Only non-sensitive metadata for recently added rewards (NEVER include the code column!)
  const recentRaw = db
    .prepare(
      `SELECT r.public_id, r.title, r.description, r.usage_type, r.expires_at, r.created_at,
              r.max_uses, r.used_count, c.name as category_name, c.slug as category_slug
       FROM rewards r
       LEFT JOIN reward_categories c ON c.id = r.category_id
       WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses
       ORDER BY r.created_at DESC
       LIMIT 16`
    )
    .all() as Array<{
    public_id: string;
    title: string;
    description: string | null;
    usage_type: string;
    expires_at: string | null;
    created_at: string;
    max_uses: number;
    used_count: number;
    category_name: string | null;
    category_slug: string | null;
  }>;

  const recentRewards = recentRaw
    .filter((r) => !isExpiredDate(r.expires_at))
    .slice(0, 8)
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

  const announcements = db
    .prepare(
      `SELECT id, title, message, tone, created_at
       FROM announcements
       WHERE is_active = 1
       ORDER BY created_at DESC
       LIMIT 10`
    )
    .all();

  const faqs = db
    .prepare(
      `SELECT id, question, answer, sort_order
       FROM faqs
       WHERE is_active = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all();

  const logoUrl = isSafeHttpOrRelativeUrl(s.logo_url) ? s.logo_url : '';
  const faviconUrl = isSafeHttpOrRelativeUrl(s.favicon_url) ? s.favicon_url : '';
  const supportUrl = isSafeHttpOrRelativeUrl(s.support_url) ? s.support_url : '';

  res.json({
    site: {
      name: s.site_name || 'Crunchyroll Hub',
      tagline: s.site_tagline || '',
      logoUrl,
      faviconUrl,
      announcementBanner: s.announcement_banner || '',
      supportUsername: s.support_username || '',
      supportUrl,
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
      availableRedeemCodes,
      totalGenerations,
      totalUsers,
      totalRedemptions,
    },
    categories: categories.map((c) => ({
      ...c,
      availableCount: catStock[c.id] || 0,
    })),
    recentRewards,
    announcements,
    faqs,
  });
});

export default router;
