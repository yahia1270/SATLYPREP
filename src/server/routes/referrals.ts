import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { referralCodes, referrals, subscriptions, users } from '../../db/schema.ts';
import {
  REFERRAL_NEW_USER_WINDOW_MS,
  REFERRAL_REWARD_DAYS,
  isValidReferralCodeFormat,
  maskReferredEmail,
  normalizeReferralCode,
} from '../../lib/referrals.ts';
import { AuthRequest, requireAuth } from '../../middleware/auth.ts';
import { getEffectiveSubscription } from '../helpers/analytics.ts';

const router = Router();

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function createRandomInviteCode(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `SATLY-${suffix}`;
}

async function generateUniqueInviteCodeForUser(
  userId: number,
  forceRegenerate: boolean
): Promise<string> {
  return db.transaction(async (tx) => {
    if (!forceRegenerate) {
      const [existing] = await tx
        .select({ code: referralCodes.code })
        .from(referralCodes)
        .where(and(eq(referralCodes.userId, userId), eq(referralCodes.isActive, true)))
        .orderBy(desc(referralCodes.id))
        .limit(1);
      if (existing?.code) {
        return existing.code;
      }
    }

    await tx
      .update(referralCodes)
      .set({ isActive: false })
      .where(and(eq(referralCodes.userId, userId), eq(referralCodes.isActive, true)));

    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = createRandomInviteCode();
      const [collision] = await tx
        .select({ id: referralCodes.id })
        .from(referralCodes)
        .where(eq(referralCodes.code, candidate))
        .limit(1);
      if (collision) continue;

      const [inserted] = await tx
        .insert(referralCodes)
        .values({
          userId,
          code: candidate,
          isActive: true,
        })
        .returning({ code: referralCodes.code });

      if (inserted?.code) {
        return inserted.code;
      }
    }

    throw new Error('Could not allocate a unique referral code.');
  });
}

// Public preview endpoint for validating an invite code before sign-in
router.get('/validate/:code', async (req, res) => {
  try {
    const cleanCode = normalizeReferralCode(req.params.code);
    if (!isValidReferralCodeFormat(cleanCode)) {
      return res.status(404).json({ valid: false, error: 'Invalid invite code format.' });
    }

    const [row] = await db
      .select({
        code: referralCodes.code,
        isActive: referralCodes.isActive,
        referrerDisplayName: users.displayName,
        isBanned: users.isBanned,
      })
      .from(referralCodes)
      .innerJoin(users, eq(referralCodes.userId, users.id))
      .where(eq(referralCodes.code, cleanCode))
      .limit(1);

    if (!row || !row.isActive || row.isBanned) {
      return res.status(404).json({ valid: false, error: 'Invite link is inactive or not found.' });
    }

    res.json({
      valid: true,
      code: row.code,
      referrerDisplayName: row.referrerDisplayName,
      rewardDaysPerSignup: REFERRAL_REWARD_DAYS,
    });
  } catch (error) {
    console.error('Error in GET /api/account/referrals/validate/:code:', error);
    res.status(500).json({ error: 'Failed to validate invite link.' });
  }
});

// Get authenticated user's referral dashboard stats, active code, and tracked signups
router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const currentUser = req.dbUser!;
    const normEmail = currentUser.email.trim().toLowerCase();

    const [[activeCodeRow], referralRows, [myReferralRecord], effectiveSub] = await Promise.all([
      db
        .select({ code: referralCodes.code, createdAt: referralCodes.createdAt })
        .from(referralCodes)
        .where(and(eq(referralCodes.userId, currentUser.id), eq(referralCodes.isActive, true)))
        .orderBy(desc(referralCodes.id))
        .limit(1),
      db
        .select()
        .from(referrals)
        .where(eq(referrals.referrerUserId, currentUser.id))
        .orderBy(desc(referrals.createdAt), desc(referrals.id)),
      db
        .select()
        .from(referrals)
        .where(
          or(eq(referrals.referredUserId, currentUser.id), eq(referrals.referredEmail, normEmail))
        )
        .limit(1),
      getEffectiveSubscription(currentUser.id),
    ]);

    const accountAgeMs = Date.now() - new Date(currentUser.createdAt).getTime();
    const canClaimReferral = !myReferralRecord && accountAgeMs <= REFERRAL_NEW_USER_WINDOW_MS;

    const totalDaysEarned = referralRows.reduce(
      (sum, row) => sum + (Number(row.rewardDaysGranted) || 0),
      0
    );

    res.json({
      activeCode: activeCodeRow?.code || null,
      codeCreatedAt: activeCodeRow?.createdAt ? activeCodeRow.createdAt.toISOString() : null,
      rewardDaysPerSignup: REFERRAL_REWARD_DAYS,
      totalSignups: referralRows.length,
      totalDaysEarned,
      alreadyReferred: Boolean(myReferralRecord),
      canClaimReferral,
      referredBy: myReferralRecord
        ? {
            codeUsed: myReferralRecord.referralCodeUsed,
            joinedAt: myReferralRecord.createdAt.toISOString(),
          }
        : null,
      subscription: effectiveSub,
      signups: referralRows.map((r) => ({
        id: r.id,
        displayName: r.referredDisplayName,
        maskedEmail: maskReferredEmail(r.referredEmail),
        codeUsed: r.referralCodeUsed,
        rewardDaysGranted: r.rewardDaysGranted,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/account/referrals:', error);
    res.status(500).json({ error: 'Failed to load referral dashboard.' });
  }
});

// Generate (or rotate) a unique referral link for the current user
router.post('/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      regenerate: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid generate request.' });
    }

    const activeCode = await generateUniqueInviteCodeForUser(
      req.dbUser!.id,
      parsed.data.regenerate
    );

    res.json({
      activeCode,
      rewardDaysPerSignup: REFERRAL_REWARD_DAYS,
    });
  } catch (error) {
    console.error('Error in POST /api/account/referrals/generate:', error);
    res.status(500).json({ error: 'Failed to generate unique invite link.' });
  }
});

// Claim a referral code as a newly signed-up user, crediting extra Premium days to the referrer
router.post('/claim', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      code: z.string().min(4).max(32),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid invite code.' });
    }

    const cleanCode = normalizeReferralCode(parsed.data.code);
    if (!isValidReferralCodeFormat(cleanCode)) {
      return res.status(400).json({ error: 'Invalid invite code format.' });
    }

    const currentUser = req.dbUser!;
    const normEmail = currentUser.email.trim().toLowerCase();

    const result = await db.transaction(async (tx) => {
      const [codeRow] = await tx
        .select()
        .from(referralCodes)
        .where(and(eq(referralCodes.code, cleanCode), eq(referralCodes.isActive, true)))
        .limit(1);

      if (!codeRow) {
        return { status: 404 as const, error: 'Invite code not found or no longer active.' };
      }

      const [referrer] = await tx
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          displayName: users.displayName,
          isBanned: users.isBanned,
        })
        .from(users)
        .where(eq(users.id, codeRow.userId))
        .limit(1);

      if (!referrer || referrer.isBanned) {
        return { status: 404 as const, error: 'This invite link is no longer active.' };
      }

      if (
        referrer.id === currentUser.id ||
        referrer.uid === currentUser.uid ||
        referrer.email.trim().toLowerCase() === normEmail
      ) {
        return { status: 400 as const, error: 'You cannot use your own referral invite link.' };
      }

      const accountAgeMs = Date.now() - new Date(currentUser.createdAt).getTime();
      if (accountAgeMs > REFERRAL_NEW_USER_WINDOW_MS) {
        return {
          status: 409 as const,
          error: 'Invite codes can only be applied to newly created accounts within 24 hours of signup.',
        };
      }

      const [existingAttribution] = await tx
        .select({ id: referrals.id })
        .from(referrals)
        .where(
          or(eq(referrals.referredUserId, currentUser.id), eq(referrals.referredEmail, normEmail))
        )
        .limit(1);

      if (existingAttribution) {
        return { status: 409 as const, error: 'This account has already claimed a referral invite.' };
      }

      await tx.insert(referrals).values({
        referrerUserId: referrer.id,
        referredUserId: currentUser.id,
        referredEmail: normEmail,
        referredDisplayName: currentUser.displayName,
        referralCodeUsed: cleanCode,
        rewardDaysGranted: REFERRAL_REWARD_DAYS,
        status: 'credited',
      });

      const [referrerSub] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, referrer.id))
        .limit(1);

      const now = new Date();
      const isLifetimeUnlimited =
        referrerSub &&
        referrerSub.plan === 'premium' &&
        referrerSub.status === 'active' &&
        referrerSub.currentPeriodEnd === null;

      if (!isLifetimeUnlimited) {
        const rewardMs = REFERRAL_REWARD_DAYS * 24 * 60 * 60 * 1000;
        const hasActiveTimedPeriod =
          referrerSub &&
          referrerSub.plan === 'premium' &&
          (referrerSub.status === 'active' || referrerSub.status === 'trialing') &&
          referrerSub.currentPeriodEnd &&
          new Date(referrerSub.currentPeriodEnd).getTime() > now.getTime();

        const baseDate = hasActiveTimedPeriod
          ? new Date(referrerSub.currentPeriodEnd!)
          : now;
        const newPeriodEnd = new Date(baseDate.getTime() + rewardMs);

        const nextProvider =
          referrerSub?.provider &&
          referrerSub.provider !== 'free' &&
          referrerSub.provider !== 'trial'
            ? referrerSub.provider
            : 'referral';

        await tx
          .insert(subscriptions)
          .values({
            userId: referrer.id,
            plan: 'premium',
            status: 'active',
            provider: nextProvider,
            currentPeriodStart: referrerSub?.currentPeriodStart ?? now,
            currentPeriodEnd: newPeriodEnd,
            cancelAtPeriodEnd: false,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: subscriptions.userId,
            set: {
              plan: 'premium',
              status: 'active',
              provider: nextProvider,
              currentPeriodStart: referrerSub?.currentPeriodStart ?? now,
              currentPeriodEnd: newPeriodEnd,
              cancelAtPeriodEnd: false,
              updatedAt: now,
            },
          });
      }

      return {
        status: 200 as const,
        claimed: true,
        rewardDaysGranted: REFERRAL_REWARD_DAYS,
        referrerDisplayName: referrer.displayName,
      };
    });

    if (result.status !== 200) {
      return res.status(result.status).json({ error: result.error });
    }

    res.json({
      claimed: result.claimed,
      rewardDaysGranted: result.rewardDaysGranted,
      referrerDisplayName: result.referrerDisplayName,
    });
  } catch (error: unknown) {
    const pgCode =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (pgCode === '23505') {
      return res.status(409).json({ error: 'This account has already claimed a referral invite.' });
    }
    console.error('Error in POST /api/account/referrals/claim:', error);
    res.status(500).json({ error: 'Failed to claim referral code.' });
  }
});

export default router;
