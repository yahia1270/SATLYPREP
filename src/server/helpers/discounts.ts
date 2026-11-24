import { and, count, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { discountCodes, discountRedemptions, payments } from '../../db/schema.ts';
import {
  computeDiscountedPrice,
  isValidDiscountCodeFormat,
  normalizeDiscountCode,
  type DiscountCalculationResult,
  type DiscountScope,
  type DiscountType,
} from '../../lib/discountCodes.ts';
import type { ResolvedSubscriptionPlan } from '../../lib/subscriptionPlans.ts';

export type DiscountEvaluationResult =
  | {
      ok: true;
      discount: typeof discountCodes.$inferSelect;
      pricing: DiscountCalculationResult;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export async function evaluateDiscountCodeForPlan(params: {
  codeRaw: string;
  userId: number;
  plan: ResolvedSubscriptionPlan;
}): Promise<DiscountEvaluationResult> {
  const cleanCode = normalizeDiscountCode(params.codeRaw);
  if (!cleanCode || !isValidDiscountCodeFormat(cleanCode)) {
    return { ok: false, status: 400, error: 'Please enter a valid discount code.' };
  }

  const [row] = await db
    .select()
    .from(discountCodes)
    .where(eq(discountCodes.code, cleanCode))
    .limit(1);

  if (!row) {
    return { ok: false, status: 404, error: 'Discount code not found.' };
  }

  if (!row.isActive) {
    return { ok: false, status: 400, error: 'This discount code is currently paused.' };
  }

  const now = new Date();
  if (row.startsAt && new Date(row.startsAt).getTime() > now.getTime()) {
    return { ok: false, status: 400, error: 'This discount code is not active yet.' };
  }
  if (row.expiresAt && new Date(row.expiresAt).getTime() < now.getTime()) {
    return { ok: false, status: 400, error: 'This discount code has expired.' };
  }

  if (row.maxUses !== null && row.maxUses !== undefined && row.usedCount >= row.maxUses) {
    return { ok: false, status: 400, error: 'This discount code has reached its usage limit.' };
  }

  if (
    row.minOrderEgp !== null &&
    row.minOrderEgp !== undefined &&
    params.plan.priceEgp < row.minOrderEgp
  ) {
    return {
      ok: false,
      status: 400,
      error: `This code requires a plan of at least ${row.minOrderEgp.toLocaleString()} EGP.`,
    };
  }

  const scope = (row.applicableScope || 'all') as DiscountScope;
  if (scope === 'duration_only' && params.plan.kind !== 'duration') {
    return {
      ok: false,
      status: 400,
      error: 'This discount code applies only to 1, 3, 6, or 12-month duration packs.',
    };
  }
  if (scope === 'exam_only' && params.plan.kind !== 'exam') {
    return {
      ok: false,
      status: 400,
      error: 'This discount code applies only to Approved SAT Exam-Date passes.',
    };
  }
  if (scope === 'specific') {
    const allowed = Array.isArray(row.applicablePlanKeysJson) ? row.applicablePlanKeysJson : [];
    if (!allowed.includes(params.plan.key)) {
      return {
        ok: false,
        status: 400,
        error: `This discount code does not apply to ${params.plan.label}.`,
      };
    }
  }

  if (row.maxUsesPerUser !== null && row.maxUsesPerUser !== undefined && row.maxUsesPerUser > 0) {
    const [{ value: userRedemptions }] = await db
      .select({ value: count() })
      .from(discountRedemptions)
      .where(
        and(
          eq(discountRedemptions.discountCodeId, row.id),
          eq(discountRedemptions.userId, params.userId),
          eq(discountRedemptions.status, 'redeemed')
        )
      );
    if (Number(userRedemptions) >= row.maxUsesPerUser) {
      return {
        ok: false,
        status: 400,
        error: 'You have already redeemed this discount code the maximum allowed times.',
      };
    }
  }

  if (row.firstPurchaseOnly) {
    const [priorPayment] = await db
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.userId, params.userId), eq(payments.status, 'succeeded')))
      .limit(1);
    if (priorPayment) {
      return {
        ok: false,
        status: 400,
        error: 'This discount code is valid for first-time subscribers only.',
      };
    }
  }

  const pricing = computeDiscountedPrice({
    originalPriceEgp: params.plan.priceEgp,
    discountType: (row.discountType === 'fixed' ? 'fixed' : 'percent') as DiscountType,
    discountValue: row.discountValue,
    maxDiscountEgp: row.maxDiscountEgp,
  });

  return {
    ok: true,
    discount: row,
    pricing,
  };
}
