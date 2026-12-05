import { and, count, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { questionAttempts, referrals, rushSettings, subscriptions, users } from '../../db/schema.ts';
import {
  REFERRAL_MAX_PER_USER,
  REFERRAL_REQUIRED_QUESTIONS,
  REFERRAL_REWARD_DAYS,
} from '../../lib/referrals.ts';

type DbRunner = Pick<typeof db, 'select' | 'insert' | 'update'>;

export interface ReferralPolicy {
  rewardDays: number;
  requiredQuestions: number;
  maxReferralsPerUser: number;
}

export function normalizeReferralPolicy(raw?: {
  referralRewardDays?: number | null;
  referralRequiredQuestions?: number | null;
}): ReferralPolicy {
  const daysNum = Number(raw?.referralRewardDays);
  const reqNum = Number(raw?.referralRequiredQuestions);
  return {
    rewardDays:
      Number.isFinite(daysNum) && daysNum >= 1 && daysNum <= 90
        ? Math.round(daysNum)
        : REFERRAL_REWARD_DAYS,
    requiredQuestions:
      Number.isFinite(reqNum) && reqNum >= 0 && reqNum <= 500
        ? Math.round(reqNum)
        : REFERRAL_REQUIRED_QUESTIONS,
    maxReferralsPerUser: REFERRAL_MAX_PER_USER,
  };
}

export function hasReachedReferralCap(
  creditedCount: number,
  maxReferrals: number = REFERRAL_MAX_PER_USER
): boolean {
  return creditedCount >= maxReferrals;
}

export function computeExtendedProPeriodEnd(
  existingSub: {
    plan: string;
    status: string;
    currentPeriodEnd: Date | string | null;
  } | null | undefined,
  rewardDays: number,
  now: Date = new Date()
): { skipLifetime: boolean; newPeriodEnd: Date | null } {
  const isLifetimeUnlimited =
    existingSub &&
    existingSub.plan === 'premium' &&
    existingSub.status === 'active' &&
    existingSub.currentPeriodEnd === null;

  if (isLifetimeUnlimited) {
    return { skipLifetime: true, newPeriodEnd: null };
  }

  const rewardMs = rewardDays * 24 * 60 * 60 * 1000;
  const hasActiveTimedPeriod =
    existingSub &&
    existingSub.plan === 'premium' &&
    (existingSub.status === 'active' || existingSub.status === 'trialing') &&
    existingSub.currentPeriodEnd &&
    new Date(existingSub.currentPeriodEnd).getTime() > now.getTime();

  const baseDate = hasActiveTimedPeriod ? new Date(existingSub.currentPeriodEnd!) : now;
  return {
    skipLifetime: false,
    newPeriodEnd: new Date(baseDate.getTime() + rewardMs),
  };
}

export async function getReferralPolicy(runner: DbRunner = db): Promise<ReferralPolicy> {
  const [settings] = await runner
    .select({
      referralRewardDays: rushSettings.referralRewardDays,
      referralRequiredQuestions: rushSettings.referralRequiredQuestions,
    })
    .from(rushSettings)
    .limit(1);
  return normalizeReferralPolicy(settings);
}

export async function getCreditedReferralCountForReferrer(
  referrerUserId: number,
  runner: DbRunner = db
): Promise<number> {
  const [row] = await runner
    .select({ total: count() })
    .from(referrals)
    .where(and(eq(referrals.referrerUserId, referrerUserId), eq(referrals.status, 'credited')));
  return Number(row?.total ?? 0);
}

export async function getSolvedQuestionCountForUser(
  userId: number,
  runner: DbRunner = db
): Promise<number> {
  const [row] = await runner
    .select({
      solved: sql<number>`count(distinct ${questionAttempts.questionId})`,
    })
    .from(questionAttempts)
    .where(eq(questionAttempts.userId, userId));
  return Number(row?.solved ?? 0);
}

export async function getSolvedQuestionCountMapForUsers(
  userIds: number[]
): Promise<Map<number, number>> {
  const uniqueIds = Array.from(new Set(userIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (uniqueIds.length === 0) return new Map();

  const rows = await db
    .select({
      userId: questionAttempts.userId,
      solved: sql<number>`count(distinct ${questionAttempts.questionId})`,
    })
    .from(questionAttempts)
    .where(inArray(questionAttempts.userId, uniqueIds))
    .groupBy(questionAttempts.userId);

  return new Map(rows.map((r) => [r.userId, Number(r.solved ?? 0)]));
}

export async function creditReferralProDays(
  runner: DbRunner,
  userId: number,
  rewardDays: number
): Promise<void> {
  if (rewardDays <= 0) return;

  const [existingSub] = await runner
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1);

  const now = new Date();
  const { skipLifetime, newPeriodEnd } = computeExtendedProPeriodEnd(existingSub, rewardDays, now);
  if (skipLifetime || !newPeriodEnd) return;

  const preserveProvider =
    existingSub?.provider &&
    existingSub.provider !== 'free' &&
    existingSub.provider !== 'trial'
      ? existingSub.provider
      : 'referral';

  const preservePlanId =
    existingSub?.planId &&
    existingSub.planId !== 'free' &&
    existingSub.planId !== 'trial'
      ? existingSub.planId
      : 'referral';

  await runner
    .insert(subscriptions)
    .values({
      userId,
      plan: 'premium',
      planId: preservePlanId,
      billingType: 'one_time',
      status: 'active',
      provider: preserveProvider,
      autoRenew: false,
      currentPeriodStart: existingSub?.currentPeriodStart ?? now,
      currentPeriodEnd: newPeriodEnd,
      cancelAtPeriodEnd: false,
      gracePeriodEndsAt: null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: subscriptions.userId,
      set: {
        plan: 'premium',
        planId: preservePlanId,
        billingType: 'one_time',
        status: 'active',
        provider: preserveProvider,
        autoRenew: false,
        currentPeriodStart: existingSub?.currentPeriodStart ?? now,
        currentPeriodEnd: newPeriodEnd,
        cancelAtPeriodEnd: false,
        gracePeriodEndsAt: null,
        updatedAt: now,
      },
    });
}

// Backwards-compatible alias
export const creditReferrerSubscription = creditReferralProDays;

export async function evaluateReferralQualificationForUser(
  referredUserId: number
): Promise<{
  qualified: boolean;
  creditedNow: boolean;
  limitReached?: boolean;
  rewardDays?: number;
  solvedCount?: number;
  requiredQuestions?: number;
}> {
  const [pending] = await db
    .select({ id: referrals.id, referrerUserId: referrals.referrerUserId })
    .from(referrals)
    .where(and(eq(referrals.referredUserId, referredUserId), eq(referrals.status, 'pending')))
    .limit(1);

  if (!pending) {
    return { qualified: false, creditedNow: false };
  }

  return db.transaction(async (tx) => {
    // Serialize concurrent qualifications targeting the same referrer to enforce max 5 cap
    await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, pending.referrerUserId))
      .for('update');

    const policy = await getReferralPolicy(tx);
    const creditedCount = await getCreditedReferralCountForReferrer(pending.referrerUserId, tx);

    if (hasReachedReferralCap(creditedCount, policy.maxReferralsPerUser)) {
      await tx
        .update(referrals)
        .set({
          status: 'capped',
          rewardDaysGranted: 0,
          creditedAt: null,
        })
        .where(and(eq(referrals.id, pending.id), eq(referrals.status, 'pending')));

      return {
        qualified: false,
        creditedNow: false,
        limitReached: true,
        requiredQuestions: policy.requiredQuestions,
      };
    }

    const solvedCount = await getSolvedQuestionCountForUser(referredUserId, tx);

    if (solvedCount < policy.requiredQuestions) {
      return {
        qualified: false,
        creditedNow: false,
        solvedCount,
        requiredQuestions: policy.requiredQuestions,
      };
    }

    const now = new Date();
    const [creditedRow] = await tx
      .update(referrals)
      .set({
        status: 'credited',
        rewardDaysGranted: policy.rewardDays,
        requiredQuestionsSnapshot: policy.requiredQuestions,
        creditedAt: now,
      })
      .where(and(eq(referrals.id, pending.id), eq(referrals.status, 'pending')))
      .returning();

    if (!creditedRow) {
      return {
        qualified: true,
        creditedNow: false,
        solvedCount,
        requiredQuestions: policy.requiredQuestions,
      };
    }

    // Invited user always receives Pro days; the inviter too unless the reward is held because the
    // invited account was created on the inviter's own device.
    if (!creditedRow.referrerRewardHeld) {
      await creditReferralProDays(tx, creditedRow.referrerUserId, policy.rewardDays);
    }
    await creditReferralProDays(tx, referredUserId, policy.rewardDays);

    return {
      qualified: true,
      creditedNow: true,
      rewardDays: policy.rewardDays,
      solvedCount,
      requiredQuestions: policy.requiredQuestions,
    };
  });
}

export async function evaluateAllPendingReferralsForReferrer(
  referrerUserId: number
): Promise<void> {
  const pendingRows = await db
    .select({ referredUserId: referrals.referredUserId })
    .from(referrals)
    .where(
      and(
        eq(referrals.referrerUserId, referrerUserId),
        eq(referrals.status, 'pending'),
        isNotNull(referrals.referredUserId)
      )
    );

  for (const row of pendingRows) {
    if (row.referredUserId) {
      await evaluateReferralQualificationForUser(row.referredUserId);
    }
  }
}

export async function evaluateAllPendingReferralsGlobal(): Promise<void> {
  const pendingRows = await db
    .select({ referredUserId: referrals.referredUserId })
    .from(referrals)
    .where(and(eq(referrals.status, 'pending'), isNotNull(referrals.referredUserId)));

  for (const row of pendingRows) {
    if (row.referredUserId) {
      await evaluateReferralQualificationForUser(row.referredUserId);
    }
  }
}
