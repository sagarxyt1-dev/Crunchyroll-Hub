import { Router } from 'express';
import { cleanupExpiredCodes, db, getSetting, logActivity } from '../db.ts';
import { attachOptionalUser, createRateLimiter, requireUser } from '../middleware.ts';
import { generatePublicId, getClientIp, isExpiredDate, maskSecretCode } from '../security.ts';

const router = Router();
const claimLimiter = createRateLimiter('redeem-claim', 20, 60 * 1000);

router.get('/redeem/codes', attachOptionalUser, (req, res) => {
  const enabled = getSetting('redeem_section_enabled', 'true') !== 'false';
  if (!enabled) {
    res.json({ enabled: false, codes: [] });
    return;
  }

  cleanupExpiredCodes();

  const rows = db
    .prepare(
      `SELECT id, public_id, title, description, code, redeem_instructions, usage_type,
              max_claims, claim_count, expires_at, created_at
       FROM redeem_codes
       WHERE is_enabled = 1 AND is_deleted = 0
       ORDER BY created_at DESC`
    )
    .all() as Array<{
    id: number;
    public_id: string;
    title: string;
    description: string | null;
    code: string;
    redeem_instructions: string | null;
    usage_type: 'single_use' | 'reusable';
    max_claims: number;
    claim_count: number;
    expires_at: string | null;
    created_at: string;
  }>;

  const userClaimedMap = new Map<number, string>();
  if (req.user) {
    const claims = db
      .prepare('SELECT redeem_code_id, code_snapshot FROM redemption_history WHERE user_id = ? AND redeem_code_id IS NOT NULL')
      .all(req.user.id) as Array<{ redeem_code_id: number; code_snapshot: string }>;
    for (const c of claims) {
      userClaimedMap.set(c.redeem_code_id, c.code_snapshot);
    }
  }

  const visibleCodes = rows
    .filter((r) => !isExpiredDate(r.expires_at))
    .filter((r) => r.claim_count < r.max_claims || userClaimedMap.has(r.id))
    .map((r) => {
      const claimedByUser = userClaimedMap.has(r.id);
      const isDepleted = r.claim_count >= r.max_claims;
      // Reusable promotional codes are intentionally public; single-use codes stay masked until claimed!
      const showPlainCode = r.usage_type === 'reusable' || claimedByUser;
      return {
        id: r.public_id,
        title: r.title,
        description: r.description,
        displayCode: showPlainCode ? r.code : maskSecretCode(r.code),
        isRevealed: showPlainCode,
        redeemInstructions:
          r.redeem_instructions ||
          'Open the Crunchyroll redeem page, sign in, paste this code, and confirm your reward.',
        usageType: r.usage_type,
        maxClaims: r.max_claims,
        claimCount: r.claim_count,
        remainingClaims: Math.max(0, r.max_claims - r.claim_count),
        expiresAt: r.expires_at,
        claimedByUser,
        isDepleted,
        createdAt: r.created_at,
      };
    });

  res.json({ enabled: true, codes: visibleCodes });
});

router.post('/redeem/claim', requireUser, claimLimiter, (req, res) => {
  const enabled = getSetting('redeem_section_enabled', 'true') !== 'false';
  if (!enabled) {
    res.status(403).json({ error: 'The Redeem Code section is currently disabled by an administrator.' });
    return;
  }

  const codePublicId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  if (!codePublicId) {
    res.status(400).json({ error: 'Invalid promotional code identifier.' });
    return;
  }

  let errorStatus = 0;
  let errorMessage = '';
  let claimedPayload: {
    redemptionId: string;
    title: string;
    code: string;
    redeemInstructions: string;
    usageType: string;
    alreadyClaimed: boolean;
  } | null = null;

  const tx = db.transaction(() => {
    const item = db
      .prepare('SELECT * FROM redeem_codes WHERE public_id = ? AND is_deleted = 0')
      .get(codePublicId) as
      | {
          id: number;
          public_id: string;
          title: string;
          code: string;
          redeem_instructions: string | null;
          usage_type: 'single_use' | 'reusable';
          max_claims: number;
          claim_count: number;
          is_enabled: number;
          expires_at: string | null;
        }
      | undefined;

    if (!item || !item.is_enabled) {
      errorStatus = 404;
      errorMessage = 'This promotional code is no longer available.';
      return;
    }

    if (isExpiredDate(item.expires_at)) {
      db.prepare("UPDATE redeem_codes SET is_enabled = 0, updated_at = datetime('now') WHERE id = ?").run(item.id);
      errorStatus = 410;
      errorMessage = 'This promotional code has expired.';
      return;
    }

    const existingClaim = db
      .prepare('SELECT public_id, code_snapshot FROM redemption_history WHERE redeem_code_id = ? AND user_id = ?')
      .get(item.id, req.user!.id) as { public_id: string; code_snapshot: string } | undefined;

    if (existingClaim && item.usage_type === 'single_use') {
      errorStatus = 409;
      errorMessage = 'You have already claimed this single-use code.';
      return;
    }

    if (existingClaim && item.usage_type === 'reusable') {
      claimedPayload = {
        redemptionId: existingClaim.public_id,
        title: item.title,
        code: item.code,
        redeemInstructions:
          item.redeem_instructions ||
          'Open the Crunchyroll redeem page, sign in, paste this code, and confirm your reward.',
        usageType: item.usage_type,
        alreadyClaimed: true,
      };
      return;
    }

    if (item.claim_count >= item.max_claims) {
      errorStatus = 409;
      errorMessage = 'This promotional code has reached its maximum claim limit.';
      return;
    }

    db.prepare("UPDATE redeem_codes SET claim_count = claim_count + 1, updated_at = datetime('now') WHERE id = ?").run(
      item.id
    );

    const redemptionId = generatePublicId('RDM');
    db.prepare(
      `INSERT INTO redemption_history (public_id, user_id, redeem_code_id, title, code_snapshot, usage_type)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(redemptionId, req.user!.id, item.id, item.title, item.code, item.usage_type);

    db.prepare(
      `UPDATE users SET total_redemptions = total_redemptions + 1, last_active_at = datetime('now') WHERE id = ?`
    ).run(req.user!.id);

    claimedPayload = {
      redemptionId,
      title: item.title,
      code: item.code,
      redeemInstructions:
        item.redeem_instructions ||
        'Open the Crunchyroll redeem page, sign in, paste this code, and confirm your reward.',
      usageType: item.usage_type,
      alreadyClaimed: false,
    };
  });

  tx();

  if (errorStatus) {
    res.status(errorStatus).json({ error: errorMessage });
    return;
  }

  if (!claimedPayload!.alreadyClaimed) {
    logActivity({
      actorType: 'user',
      actorId: req.user!.id,
      actorLabel: `${req.user!.username} (${req.user!.public_id})`,
      action: 'PROMO_CODE_CLAIMED',
      entityType: 'redeem_code',
      entityId: codePublicId,
      details: `Claimed "${claimedPayload!.title}"`,
      ipAddress: getClientIp(req),
    });
  }

  res.json(claimedPayload);
});

router.post('/redeem/submit', requireUser, claimLimiter, (req, res) => {
  const enabled = getSetting('redeem_section_enabled', 'true') !== 'false';
  if (!enabled) {
    res.status(403).json({ error: 'The Redeem Code section is currently disabled by an administrator.' });
    return;
  }

  const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!rawCode || rawCode.length < 3 || rawCode.length > 100) {
    res.status(400).json({ error: 'Please enter a valid redeem code.' });
    return;
  }

  let errorStatus = 0;
  let errorMessage = '';
  let claimedPayload: {
    redemptionId: string;
    title: string;
    code: string;
    redeemInstructions: string;
    usageType: string;
    alreadyClaimed: boolean;
  } | null = null;

  const tx = db.transaction(() => {
    const item = db
      .prepare('SELECT * FROM redeem_codes WHERE lower(code) = lower(?) AND is_deleted = 0')
      .get(rawCode) as
      | {
          id: number;
          public_id: string;
          title: string;
          code: string;
          redeem_instructions: string | null;
          usage_type: 'single_use' | 'reusable';
          max_claims: number;
          claim_count: number;
          is_enabled: number;
          expires_at: string | null;
        }
      | undefined;

    if (!item || !item.is_enabled) {
      errorStatus = 404;
      errorMessage = 'Invalid or inactive redeem code. Contact @ruhiiiii00 on Telegram to get a valid code.';
      return;
    }

    if (isExpiredDate(item.expires_at)) {
      db.prepare("UPDATE redeem_codes SET is_enabled = 0, updated_at = datetime('now') WHERE id = ?").run(item.id);
      errorStatus = 410;
      errorMessage = 'This redeem code has expired. Contact @ruhiiiii00 on Telegram for a fresh code.';
      return;
    }

    const existingClaim = db
      .prepare('SELECT public_id FROM redemption_history WHERE redeem_code_id = ? AND user_id = ?')
      .get(item.id, req.user!.id) as { public_id: string } | undefined;

    if (existingClaim && item.usage_type === 'single_use') {
      errorStatus = 409;
      errorMessage = 'You have already redeemed this single-use code.';
      return;
    }

    if (existingClaim && item.usage_type === 'reusable') {
      claimedPayload = {
        redemptionId: existingClaim.public_id,
        title: item.title,
        code: item.code,
        redeemInstructions:
          item.redeem_instructions ||
          'Open the Crunchyroll redeem page, sign in, paste this code, and confirm activation.',
        usageType: item.usage_type,
        alreadyClaimed: true,
      };
      return;
    }

    if (item.claim_count >= item.max_claims) {
      errorStatus = 409;
      errorMessage = 'This redeem code has reached its maximum claim limit.';
      return;
    }

    db.prepare("UPDATE redeem_codes SET claim_count = claim_count + 1, updated_at = datetime('now') WHERE id = ?").run(
      item.id
    );

    const redemptionId = generatePublicId('RDM');
    db.prepare(
      `INSERT INTO redemption_history (public_id, user_id, redeem_code_id, title, code_snapshot, usage_type)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(redemptionId, req.user!.id, item.id, item.title, item.code, item.usage_type);

    db.prepare(
      `UPDATE users SET total_redemptions = total_redemptions + 1, last_active_at = datetime('now') WHERE id = ?`
    ).run(req.user!.id);

    claimedPayload = {
      redemptionId,
      title: item.title,
      code: item.code,
      redeemInstructions:
        item.redeem_instructions ||
        'Open the Crunchyroll redeem page, sign in, paste this code, and confirm activation.',
      usageType: item.usage_type,
      alreadyClaimed: false,
    };
  });

  tx();

  if (errorStatus) {
    res.status(errorStatus).json({ error: errorMessage });
    return;
  }

  if (!claimedPayload!.alreadyClaimed) {
    logActivity({
      actorType: 'user',
      actorId: req.user!.id,
      actorLabel: `${req.user!.username} (${req.user!.public_id})`,
      action: 'REDEEM_CODE_ENTERED',
      entityType: 'redeem_code',
      entityId: claimedPayload!.redemptionId,
      details: `Redeemed "${claimedPayload!.title}" via manual code entry`,
      ipAddress: getClientIp(req),
    });
  }

  res.json(claimedPayload);
});

export default router;
