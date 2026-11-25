import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { questionAttempts, referrals, rushSettings, subscriptions } from '../../db/schema.ts';
import { REFERRAL_REQUIRED_QUESTIONS, REFERRAL_REWARD_DAYS } from '../../lib/referrals.ts';

type DbRunner = Pick<typeof db, 'select' | 'insert' | 'update'>;

export interface ReferralPolicy {
  rewardDays: number;
  requiredQuestions: number;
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

export async function creditReferrerSubscription(
  runner: DbRunner,
  referrerUserId: number,
  rewardDays: number
): Promise<void> {
  if (rewardDays <= 0) return;

  const [referrerSub] = await runner
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, referrerUserId))
    .limit(1);

  const now = new Date();
  const isLifetimeUnlimited =
    referrerSub &&
    referrerSub.plan === 'premium' &&
    referrerSub.status === 'active' &&
    referrerSub.currentPeriodEnd === null;

  if (isLifetimeUnlimited) return;

  const rewardMs = rewardDays * 24 * 60 * 60 * 1000;
  const hasActiveTimedPeriod =
    referrerSub &&
    referrerSub.plan === 'premium' &&
    (referrerSub.status === 'active' || referrerSub.status === 'trialing') &&
    referrerSub.currentPeriodEnd &&
    new Date(referrerSub.currentPeriodEnd).getTime() > now.getTime();

  const baseDate = hasActiveTimedPeriod ? new Date(referrerSub.currentPeriodEnd!) : now;
  const newPeriodEnd = new Date(baseDate.getTime() + rewardMs);

  const nextProvider =
    referrerSub?.provider &&
    referrerSub.provider !== 'free' &&
    referrerSub.provider !== 'trial'
      ? referrerSub.provider
      : 'referral';

  await runner
    .insert(subscriptions)
    .values({
      userId: referrerUserId,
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

export async function evaluateReferralQualificationForUser(
  referredUserId: number
): Promise<{
  qualified: boolean;
  creditedNow: boolean;
  rewardDays?: number;
  solvedCount?: number;
  requiredQuestions?: number;
}> {
  const [pending] = await db
    .select({ id: referrals.id })
    .from(referrals)
    .where(and(eq(referrals.referredUserId, referredUserId), eq(referrals.status, 'pending')))
    .limit(1);

  if (!pending) {
    return { qualified: false, creditedNow: false };
  }

  return db.transaction(async (tx) => {
    const policy = await getReferralPolicy(tx);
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

    await creditReferrerSubscription(tx, creditedRow.referrerUserId, policy.rewardDays);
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
