import { and, count, eq, gte, inArray, isNull, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { subscriptions, trialClaims, users } from '../../db/schema.ts';
import { canonicalizeEmail, isDisposableEmailDomain } from '../../lib/emailCanonical.ts';
import { computeSubscriptionEntitlement, getEffectiveSubscription } from './analytics.ts';
import { evaluateAbuseRiskScore, hashAntiAbuseSignal } from './antiAbuse.ts';
import { recordSubscriptionHistoryEntry } from '../services/paymentActivation.ts';
import { emailLookupKeys } from './dataRetention.ts';

export const TRIAL_DURATION_HOURS = 72;
export const TRIAL_DURATION_MS = TRIAL_DURATION_HOURS * 60 * 60 * 1000;

export function computeTrialWindow(start: Date = new Date()) {
  const startedAt = new Date(start.getTime());
  const expiresAt = new Date(startedAt.getTime() + TRIAL_DURATION_MS);
  return { startedAt, expiresAt };
}

export function isTrialWindowActive(
  trialStartedAt: Date | string | null | undefined,
  trialExpiresAt: Date | string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!trialStartedAt || !trialExpiresAt) return false;
  const startMs = new Date(trialStartedAt).getTime();
  const endMs = new Date(trialExpiresAt).getTime();
  const nowMs = now.getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false;
  return nowMs >= startMs && nowMs < endMs;
}

export type TrialIneligibleCode =
  | 'USER_NOT_FOUND'
  | 'EMAIL_NOT_VERIFIED'
  | 'ALREADY_PREMIUM'
  | 'TRIAL_ALREADY_USED'
  | 'DISPOSABLE_EMAIL_NOT_ALLOWED'
  | 'TRIAL_ALREADY_CLAIMED_FOR_EMAIL'
  | 'TRIAL_HOUSEHOLD_LIMIT';

export interface ServerTrialEligibility {
  eligible: boolean;
  code?: TrialIneligibleCode;
  reason?: string;
  canonicalEmail: string;
  trialUsed: boolean;
  trialStartedAt: string | null;
  trialExpiresAt: string | null;
  riskScore: number;
  riskLevel: 'low' | 'elevated' | 'high';
  riskReasons: string[];
}

/**
 * Household allowance: trials already claimed from the SAME device AND the SAME network in the
 * last 30 days. Families/siblings sharing one laptop and Wi-Fi get this many; a shared network
 * alone (schools, cafes) or a shared device alone (travel, phones) never blocks.
 */
export const TRIAL_HOUSEHOLD_LIMIT = 3;
const HOUSEHOLD_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export async function evaluateServerTrialEligibility(params: {
  userId: number;
  ipAddress?: string | null;
  deviceFingerprintHash?: string | null;
  /** Keyed hash of the server-issued device cookie (see deviceId.ts). */
  deviceIdHash?: string | null;
  now?: Date;
}): Promise<ServerTrialEligibility> {
  const now = params.now ?? new Date();
  const [user] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);

  if (!user) {
    return {
      eligible: false,
      code: 'USER_NOT_FOUND',
      reason: 'Account not found.',
      canonicalEmail: '',
      trialUsed: false,
      trialStartedAt: null,
      trialExpiresAt: null,
      riskScore: 0,
      riskLevel: 'low',
      riskReasons: [],
    };
  }

  const canonicalEmail = user.canonicalEmail || canonicalizeEmail(user.email);
  const ipHash = hashAntiAbuseSignal('ip', params.ipAddress);
  const fpHash = hashAntiAbuseSignal('device', params.deviceFingerprintHash);

  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  let recentSameIpClaims = 0;
  let recentSameDeviceClaims = 0;

  if (ipHash) {
    const [ipRow] = await db
      .select({ cnt: count() })
      .from(trialClaims)
      .where(and(eq(trialClaims.ipHash, ipHash), gte(trialClaims.createdAt, dayAgo)));
    recentSameIpClaims = Number(ipRow?.cnt ?? 0);
  }

  if (fpHash) {
    const [fpRow] = await db
      .select({ cnt: count() })
      .from(trialClaims)
      .where(
        and(eq(trialClaims.deviceFingerprintHash, fpHash), gte(trialClaims.createdAt, weekAgo))
      );
    recentSameDeviceClaims = Number(fpRow?.cnt ?? 0);
  }

  const risk = evaluateAbuseRiskScore({
    email: user.email,
    recentSameIpClaims,
    recentSameDeviceClaims,
    hasDeviceFingerprint: Boolean(fpHash),
  });

  const [existingClaim] = await db
    .select()
    .from(trialClaims)
    // A deleted account's trial record keeps only a keyed hash of the email, so deleting the
    // account and signing up again with the same address still counts as a used trial.
    .where(inArray(trialClaims.canonicalEmail, emailLookupKeys(canonicalEmail)))
    .limit(1);

  const effectiveStart = user.trialStartedAt || existingClaim?.trialStartedAt || null;
  const effectiveEnd = user.trialExpiresAt || existingClaim?.trialExpiresAt || null;
  const effectiveTrialUsed = Boolean(user.trialUsed || existingClaim);

  const baseResult = {
    canonicalEmail,
    trialUsed: effectiveTrialUsed,
    trialStartedAt: effectiveStart ? new Date(effectiveStart).toISOString() : null,
    trialExpiresAt: effectiveEnd ? new Date(effectiveEnd).toISOString() : null,
    riskScore: risk.riskScore,
    riskLevel: risk.riskLevel,
    riskReasons: risk.riskReasons,
  };

  if (!user.emailVerified) {
    return {
      ...baseResult,
      eligible: false,
      code: 'EMAIL_NOT_VERIFIED',
      reason: 'Please verify your email address before activating your 72-hour free trial.',
    };
  }

  const effectiveSub = await getEffectiveSubscription(user.id);
  const entitlement = computeSubscriptionEntitlement(effectiveSub);
  if (entitlement.isPremium) {
    return {
      ...baseResult,
      eligible: false,
      code: 'ALREADY_PREMIUM',
      reason: 'Your account already has active Pro access.',
    };
  }

  if (user.trialUsed || user.trialStartedAt) {
    return {
      ...baseResult,
      eligible: false,
      code: 'TRIAL_ALREADY_USED',
      reason: 'Your 72-hour free trial has already been used on this account.',
    };
  }

  if (isDisposableEmailDomain(user.email)) {
    return {
      ...baseResult,
      eligible: false,
      code: 'DISPOSABLE_EMAIL_NOT_ALLOWED',
      reason:
        'Temporary or disposable email addresses are not eligible for a free trial. Please register with a permanent email address.',
    };
  }

  if (existingClaim) {
    return {
      ...baseResult,
      eligible: false,
      code: 'TRIAL_ALREADY_CLAIMED_FOR_EMAIL',
      reason: 'A 72-hour free trial has already been claimed for this email address.',
    };
  }

  // Note: shared IP or device fingerprint NEVER blocks eligibility on its own. Only the
  // combination of the same device (server cookie or fingerprint) AND the same network counts.
  const deviceIdHash = params.deviceIdHash ?? null;
  if (ipHash && (deviceIdHash || fpHash)) {
    const deviceMatch = or(
      ...(deviceIdHash ? [eq(trialClaims.deviceIdHash, deviceIdHash)] : []),
      ...(fpHash ? [eq(trialClaims.deviceFingerprintHash, fpHash)] : [])
    );
    const [householdRow] = await db
      .select({ cnt: count() })
      .from(trialClaims)
      .where(
        and(
          eq(trialClaims.ipHash, ipHash),
          deviceMatch,
          gte(trialClaims.createdAt, new Date(now.getTime() - HOUSEHOLD_WINDOW_MS))
        )
      );
    if (Number(householdRow?.cnt ?? 0) >= TRIAL_HOUSEHOLD_LIMIT) {
      return {
        ...baseResult,
        eligible: false,
        code: 'TRIAL_HOUSEHOLD_LIMIT',
        reason:
          'Free trials on this device and network have reached the household limit. You can subscribe to SatlyPrep Pro, or contact satlysupport@gmail.com if you think this is a mistake.',
      };
    }
  }

  return {
    ...baseResult,
    eligible: true,
  };
}

export async function activateServerTrialForUser(params: {
  userId: number;
  ipAddress?: string | null;
  deviceFingerprintHash?: string | null;
  deviceIdHash?: string | null;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const eligibility = await evaluateServerTrialEligibility({
    userId: params.userId,
    ipAddress: params.ipAddress,
    deviceFingerprintHash: params.deviceFingerprintHash,
    deviceIdHash: params.deviceIdHash,
    now,
  });

  if (!eligibility.eligible) {
    return {
      ok: false as const,
      status:
        eligibility.code === 'EMAIL_NOT_VERIFIED' || eligibility.code === 'TRIAL_HOUSEHOLD_LIMIT'
          ? 403
          : eligibility.code === 'ALREADY_PREMIUM'
          ? 400
          : 409,
      code: eligibility.code!,
      error: eligibility.reason || 'Your account is not eligible for a free trial.',
      eligibility,
    };
  }

  const { startedAt, expiresAt } = computeTrialWindow(now);
  const ipHash = hashAntiAbuseSignal('ip', params.ipAddress);
  const fpHash = hashAntiAbuseSignal('device', params.deviceFingerprintHash);

  try {
    const result = await db.transaction(async (tx) => {
      const [lockedUser] = await tx
        .update(users)
        .set({
          canonicalEmail: eligibility.canonicalEmail,
          trialUsed: true,
          trialStartedAt: startedAt,
          trialExpiresAt: expiresAt,
          updatedAt: now,
        })
        .where(
          and(
            eq(users.id, params.userId),
            eq(users.trialUsed, false),
            eq(users.emailVerified, true),
            isNull(users.trialStartedAt)
          )
        )
        .returning();

      if (!lockedUser) {
        throw new Error('TRIAL_ALREADY_USED');
      }

      const [claimed] = await tx
        .insert(trialClaims)
        .values({
          canonicalEmail: eligibility.canonicalEmail,
          email: lockedUser.email.trim().toLowerCase(),
          userId: lockedUser.id,
          ipHash,
          deviceFingerprintHash: fpHash,
          deviceIdHash: params.deviceIdHash ?? null,
          riskScore: eligibility.riskScore,
          riskReasonsJson: eligibility.riskReasons,
          trialStartedAt: startedAt,
          trialExpiresAt: expiresAt,
          createdAt: now,
        })
        .onConflictDoNothing({ target: trialClaims.canonicalEmail })
        .returning({ id: trialClaims.id });

      if (!claimed) {
        throw new Error('TRIAL_ALREADY_CLAIMED_FOR_EMAIL');
      }

      const [subRow] = await tx
        .insert(subscriptions)
        .values({
          userId: lockedUser.id,
          plan: 'premium',
          planId: 'trial',
          billingType: 'one_time',
          status: 'trialing',
          provider: 'trial',
          autoRenew: false,
          currentPeriodStart: startedAt,
          currentPeriodEnd: expiresAt,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          gracePeriodEndsAt: null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: subscriptions.userId,
          set: {
            plan: 'premium',
            planId: 'trial',
            billingType: 'one_time',
            status: 'trialing',
            provider: 'trial',
            autoRenew: false,
            currentPeriodStart: startedAt,
            currentPeriodEnd: expiresAt,
            cancelAtPeriodEnd: false,
            cancelledAt: null,
            gracePeriodEndsAt: null,
            updatedAt: now,
          },
        })
        .returning();

      if (subRow) {
        await recordSubscriptionHistoryEntry(tx, {
          userId: lockedUser.id,
          subscriptionId: subRow.id,
          planId: 'trial',
          billingType: 'one_time',
          status: 'trialing',
          eventType: 'trial_started',
          startsAt: startedAt,
          expiresAt,
        });
      }

      return { user: lockedUser, subscription: subRow };
    });

    return {
      ok: true as const,
      user: result.user,
      subscription: result.subscription,
      trialStartedAt: startedAt.toISOString(),
      trialExpiresAt: expiresAt.toISOString(),
      riskScore: eligibility.riskScore,
      riskLevel: eligibility.riskLevel,
      riskReasons: eligibility.riskReasons,
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'TRIAL_ALREADY_USED') {
        return {
          ok: false as const,
          status: 409,
          code: 'TRIAL_ALREADY_USED' as const,
          error: 'Your 72-hour free trial has already been used on this account.',
          eligibility,
        };
      }
      if (err.message === 'TRIAL_ALREADY_CLAIMED_FOR_EMAIL') {
        return {
          ok: false as const,
          status: 409,
          code: 'TRIAL_ALREADY_CLAIMED_FOR_EMAIL' as const,
          error: 'A 72-hour free trial has already been claimed for this email address.',
          eligibility,
        };
      }
    }
    throw err;
  }
}
