import crypto from 'crypto';
import { Router } from 'express';
import {
  checkAndNotifyLowStock,
  cleanupExpiredCodes,
  db,
  getAvailableRewardCount,
  getSetting,
  logActivity,
} from '../db.ts';
import {
  createRateLimiter,
  getEffectiveDailyLimit,
  requireUser,
  type AuthUser,
} from '../middleware.ts';
import { generatePublicId, getClientIp, isExpiredDate } from '../security.ts';

const router = Router();
const rollLimiter = createRateLimiter('generator-roll', 15, 60 * 1000);

router.post('/generator/roll', requireUser, rollLimiter, (req, res) => {
  const maintenanceMode = getSetting('maintenance_mode', 'false') === 'true';
  if (maintenanceMode) {
    res.status(503).json({
      error: getSetting('maintenance_message', 'The generator is currently paused for maintenance.'),
    });
    return;
  }

  cleanupExpiredCodes();

  const categorySlug =
    typeof req.body?.category === 'string' && req.body.category.trim() !== 'all'
      ? req.body.category.trim().toLowerCase()
      : null;

  const ip = getClientIp(req);
  const defaultLimit = Math.max(0, parseInt(getSetting('default_daily_limit', '5'), 10) || 5);

  let resultPayload: {
    generationId: string;
    rewardTitle: string;
    categoryName: string;
    code: string;
    redeemInstructions: string;
    usageType: string;
    createdAt: string;
    remainingInventory: number;
    dailyUsedCount: number;
    dailyLimit: number;
    totalGenerations: number;
  } | null = null;

  let errorStatus = 0;
  let errorMessage = '';

  const rollTx = db.transaction(() => {
    const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as AuthUser | undefined;
    if (!freshUser || freshUser.is_blocked) {
      errorStatus = 403;
      errorMessage = 'Your account is not eligible to generate rewards.';
      return;
    }

    const dailyLimit = getEffectiveDailyLimit(freshUser, defaultLimit);
    if (freshUser.daily_used_count >= dailyLimit) {
      errorStatus = 429;
      errorMessage = `Daily generation limit reached (${freshUser.daily_used_count}/${dailyLimit}). Claim your daily reward or invite a friend to earn extra spins.`;
      return;
    }

    const candidates = db
      .prepare(
        `SELECT r.id, r.public_id, r.title, r.code, r.redeem_instructions, r.usage_type,
                r.max_uses, r.used_count, r.expires_at,
                c.name as category_name, c.slug as category_slug
         FROM rewards r
         LEFT JOIN reward_categories c ON c.id = r.category_id
         WHERE r.is_enabled = 1 AND r.is_deleted = 0 AND r.used_count < r.max_uses`
      )
      .all() as Array<{
      id: number;
      public_id: string;
      title: string;
      code: string;
      redeem_instructions: string | null;
      usage_type: string;
      max_uses: number;
      used_count: number;
      expires_at: string | null;
      category_name: string | null;
      category_slug: string | null;
    }>;

    const valid = candidates.filter((r) => {
      if (isExpiredDate(r.expires_at)) return false;
      if (categorySlug && (r.category_slug || 'general') !== categorySlug) return false;
      return true;
    });

    if (valid.length === 0) {
      errorStatus = 409;
      errorMessage = categorySlug
        ? 'No reward codes are currently available in this category. Try another category or check back after the next restock.'
        : 'Inventory is currently empty. Please check back once administrators restock authorized reward codes.';
      return;
    }

    // Cryptographically fair random selection (single reward automatically picked if length === 1)
    const chosenIndex = valid.length === 1 ? 0 : crypto.randomInt(0, valid.length);
    const chosen = valid[chosenIndex];

    const newUsedCount = chosen.used_count + 1;
    db.prepare(
      `UPDATE rewards SET used_count = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(newUsedCount, chosen.id);

    const genPublicId = generatePublicId('GEN');
    const createdAt = new Date().toISOString();
    const categoryName = chosen.category_name || 'General';
    const redeemInstructions =
      chosen.redeem_instructions ||
      'Visit the official Crunchyroll redemption portal, sign in to your account, enter this code exactly as shown, and confirm activation.';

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
      totalGenerations: freshUser.total_generations + 1,
    };
  });

  rollTx();

  if (errorStatus) {
    res.status(errorStatus).json({ error: errorMessage });
    return;
  }

  checkAndNotifyLowStock();

  logActivity({
    actorType: 'user',
    actorId: req.user!.id,
    actorLabel: `${req.user!.username} (${req.user!.public_id})`,
    action: 'REWARD_GENERATED',
    entityType: 'generation',
    entityId: resultPayload!.generationId,
    details: `Generated "${resultPayload!.rewardTitle}" (${resultPayload!.categoryName})`,
    ipAddress: ip,
  });

  res.json(resultPayload);
});

export default router;
