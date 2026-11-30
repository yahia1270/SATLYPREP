import { and, count, eq, inArray, lt } from 'drizzle-orm';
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
          // Completed uses only: a repeated request for the same checkout must still be able to
          // reuse its pending payment. In-progress checkouts are enforced atomically by
          // reserveDiscountRedemption().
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

/** Unpaid checkouts keep their discount reserved this long, then the slot is released. */
export const DISCOUNT_RESERVATION_TTL_MS = 2 * 60 * 60 * 1000;
const ACTIVE_REDEMPTION_STATUSES = ['pending', 'failed', 'redeemed'];

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type DiscountReservationResult =
  | { ok: true; redemption: typeof discountRedemptions.$inferSelect }
  | { ok: false; status: number; code: 'DISCOUNT_NOT_ACTIVE' | 'DISCOUNT_LIMIT_REACHED' | 'DISCOUNT_USER_LIMIT_REACHED'; error: string };

const firstFreeSlot = (taken: Set<number>, max: number) => {
  for (let i = 1; i <= max; i += 1) if (!taken.has(i)) return i;
  return null;
};

/**
 * Atomically reserves one use of a discount code for a student, inside the caller's transaction.
 * - Locks the code row (FOR UPDATE), so reservations for the same code are serialized.
 * - Re-validates active/start/expiry at reservation time.
 * - Releases stale unpaid reservations (older than DISCOUNT_RESERVATION_TTL_MS).
 * - Counts pending/failed/redeemed redemptions against the per-student and global limits and
 *   claims a numbered slot; partial unique indexes on the slots enforce the limits in the database.
 */
export async function reserveDiscountRedemption(
  tx: Tx,
  params: {
    discountCodeId: number;
    userId: number;
    status: 'pending' | 'redeemed';
    values: {
      codeUsed: string;
      planKey: string;
      originalPriceEgp: number;
      discountAmountEgp: number;
      finalPriceEgp: number;
      merchantOrderId: string | null;
    };
    now?: Date;
  }
): Promise<DiscountReservationResult> {
  const now = params.now ?? new Date();
  const [codeRow] = await tx
    .select()
    .from(discountCodes)
    .where(eq(discountCodes.id, params.discountCodeId))
    .for('update')
    .limit(1);
  if (
    !codeRow ||
    !codeRow.isActive ||
    (codeRow.startsAt && new Date(codeRow.startsAt).getTime() > now.getTime()) ||
    (codeRow.expiresAt && new Date(codeRow.expiresAt).getTime() < now.getTime())
  ) {
    return { ok: false, status: 400, code: 'DISCOUNT_NOT_ACTIVE', error: 'This discount code is not active.' };
  }

  await tx
    .update(discountRedemptions)
    .set({ status: 'expired' })
    .where(
      and(
        eq(discountRedemptions.discountCodeId, codeRow.id),
        inArray(discountRedemptions.status, ['pending', 'failed']),
        lt(discountRedemptions.createdAt, new Date(now.getTime() - DISCOUNT_RESERVATION_TTL_MS))
      )
    );

  const active = await tx
    .select({
      userId: discountRedemptions.userId,
      userSlot: discountRedemptions.userSlot,
      globalSlot: discountRedemptions.globalSlot,
      status: discountRedemptions.status,
    })
    .from(discountRedemptions)
    .where(
      and(
        eq(discountRedemptions.discountCodeId, codeRow.id),
        inArray(discountRedemptions.status, ACTIVE_REDEMPTION_STATUSES)
      )
    );

  let userSlot: number | null = null;
  if (codeRow.maxUsesPerUser !== null && codeRow.maxUsesPerUser !== undefined && codeRow.maxUsesPerUser > 0) {
    const mine = active.filter((r) => r.userId === params.userId);
    const takenSlots = new Set(mine.map((r) => r.userSlot).filter((v): v is number => v !== null));
    userSlot = mine.length < codeRow.maxUsesPerUser ? firstFreeSlot(takenSlots, codeRow.maxUsesPerUser) : null;
    if (userSlot === null) {
      return {
        ok: false,
        status: 400,
        code: 'DISCOUNT_USER_LIMIT_REACHED',
        error: 'You have already used this discount code (or have a checkout in progress with it) the maximum allowed times.',
      };
    }
  }

  let globalSlot: number | null = null;
  if (codeRow.maxUses !== null && codeRow.maxUses !== undefined) {
    // Redeemed uses from before slots existed have no slot: count them via usedCount.
    const pendingLike = active.filter((r) => r.status !== 'redeemed').length;
    const occupied = Math.max(active.length, codeRow.usedCount + pendingLike);
    const takenSlots = new Set(active.map((r) => r.globalSlot).filter((v): v is number => v !== null));
    globalSlot = occupied < codeRow.maxUses ? firstFreeSlot(takenSlots, codeRow.maxUses) : null;
    if (globalSlot === null) {
      return { ok: false, status: 400, code: 'DISCOUNT_LIMIT_REACHED', error: 'This discount code has reached its usage limit.' };
    }
  }

  const [redemption] = await tx
    .insert(discountRedemptions)
    .values({
      discountCodeId: codeRow.id,
      userId: params.userId,
      ...params.values,
      status: params.status,
      userSlot,
      globalSlot,
      createdAt: now,
      redeemedAt: params.status === 'redeemed' ? now : null,
    })
    .returning();
  return { ok: true, redemption };
}
