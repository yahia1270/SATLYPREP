import { and, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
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
/** Statuses that occupy one use of a code (per-student and global). */
export const ACTIVE_REDEMPTION_STATUSES = ['pending', 'failed', 'redeemed'];

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type DiscountCodeRow = typeof discountCodes.$inferSelect;
type RedemptionRow = typeof discountRedemptions.$inferSelect;

export type DiscountReservationResult =
  | { ok: true; redemption: RedemptionRow }
  | { ok: false; status: number; code: 'DISCOUNT_NOT_ACTIVE' | 'DISCOUNT_LIMIT_REACHED' | 'DISCOUNT_USER_LIMIT_REACHED'; error: string };

type SlotAllocation =
  | { ok: true; userSlot: number | null; globalSlot: number | null }
  | Extract<DiscountReservationResult, { ok: false }>;

const firstFreeSlot = (taken: Set<number>, max: number) => {
  for (let i = 1; i <= max; i += 1) if (!taken.has(i)) return i;
  return null;
};

/** True while an unpaid reservation still holds its use (pending/failed and younger than the TTL). */
export function isReservationLive(row: Pick<RedemptionRow, 'status' | 'createdAt'>, now: Date): boolean {
  return (
    (row.status === 'pending' || row.status === 'failed') &&
    new Date(row.createdAt).getTime() >= now.getTime() - DISCOUNT_RESERVATION_TTL_MS
  );
}

function isCodeRedeemableNow(codeRow: DiscountCodeRow | undefined, now: Date): codeRow is DiscountCodeRow {
  return Boolean(
    codeRow &&
      codeRow.isActive &&
      !(codeRow.startsAt && new Date(codeRow.startsAt).getTime() > now.getTime()) &&
      !(codeRow.expiresAt && new Date(codeRow.expiresAt).getTime() < now.getTime())
  );
}

/** Locks the code row. Every path that allocates or consumes a use of a code takes this lock first. */
async function lockDiscountCode(tx: Tx, discountCodeId: number) {
  const [codeRow] = await tx
    .select()
    .from(discountCodes)
    .where(eq(discountCodes.id, discountCodeId))
    .for('update')
    .limit(1);
  return codeRow;
}

/** Releases unpaid reservations of this code older than the TTL (caller holds the code lock). */
async function expireStaleReservations(tx: Tx, discountCodeId: number, now: Date) {
  await tx
    .update(discountRedemptions)
    .set({ status: 'expired' })
    .where(
      and(
        eq(discountRedemptions.discountCodeId, discountCodeId),
        inArray(discountRedemptions.status, ['pending', 'failed']),
        lt(discountRedemptions.createdAt, new Date(now.getTime() - DISCOUNT_RESERVATION_TTL_MS))
      )
    );
}

/**
 * Picks free per-student and global slots for one more use of `codeRow` by `userId`, counting every
 * other active redemption. Caller holds the code lock and has expired stale reservations.
 */
async function allocateSlots(
  tx: Tx,
  codeRow: DiscountCodeRow,
  userId: number,
  excludeRedemptionId: number | null
): Promise<SlotAllocation> {
  const active = (
    await tx
      .select({
        id: discountRedemptions.id,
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
      )
  ).filter((r) => r.id !== excludeRedemptionId);

  let userSlot: number | null = null;
  if (codeRow.maxUsesPerUser !== null && codeRow.maxUsesPerUser !== undefined && codeRow.maxUsesPerUser > 0) {
    const mine = active.filter((r) => r.userId === userId);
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
    // Redeemed uses from before slots existed may have no row: count them via usedCount.
    const pendingLike = active.filter((r) => r.status !== 'redeemed').length;
    const occupied = Math.max(active.length, codeRow.usedCount + pendingLike);
    const takenSlots = new Set(active.map((r) => r.globalSlot).filter((v): v is number => v !== null));
    globalSlot = occupied < codeRow.maxUses ? firstFreeSlot(takenSlots, codeRow.maxUses) : null;
    if (globalSlot === null) {
      return { ok: false, status: 400, code: 'DISCOUNT_LIMIT_REACHED', error: 'This discount code has reached its usage limit.' };
    }
  }
  return { ok: true, userSlot, globalSlot };
}

/**
 * Atomically reserves one use of a discount code for a student, inside the caller's transaction.
 * - Locks the code row (FOR UPDATE), so reservations for the same code are serialized.
 * - Re-validates active/start/expiry at reservation time.
 * - Releases stale unpaid reservations (older than DISCOUNT_RESERVATION_TTL_MS).
 * - Counts pending/failed/redeemed redemptions against the per-student and global limits and
 *   claims a numbered slot; partial unique indexes and a trigger enforce the limits in the database.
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
  const codeRow = await lockDiscountCode(tx, params.discountCodeId);
  if (!isCodeRedeemableNow(codeRow, now)) {
    return { ok: false, status: 400, code: 'DISCOUNT_NOT_ACTIVE', error: 'This discount code is not active.' };
  }

  await expireStaleReservations(tx, codeRow.id, now);
  const slots = await allocateSlots(tx, codeRow, params.userId, null);
  if (!slots.ok) return slots;

  const [redemption] = await tx
    .insert(discountRedemptions)
    .values({
      discountCodeId: codeRow.id,
      userId: params.userId,
      ...params.values,
      status: params.status,
      userSlot: slots.userSlot,
      globalSlot: slots.globalSlot,
      createdAt: now,
      redeemedAt: params.status === 'redeemed' ? now : null,
    })
    .returning();
  return { ok: true, redemption };
}

export type DiscountRejectionReason =
  | 'RESERVATION_EXPIRED_LIMIT_REACHED'
  | 'RESERVATION_EXPIRED_CODE_INACTIVE'
  | 'RESERVATION_USER_MISMATCH'
  | 'RESERVATION_ALREADY_CONSUMED';

export type DiscountFinalizeOutcome =
  /** The order carries no discount reservation: nothing to consume. */
  | { kind: 'none' }
  | {
      kind: 'redeemed';
      redemptionId: number;
      discountCodeId: number;
      codeUsed: string;
      finalPriceEgp: number;
      /** The reservation had expired; the use was re-allocated within the limits at payment time. */
      lateReallocated: boolean;
    }
  | {
      kind: 'rejected';
      reason: DiscountRejectionReason;
      redemptionId: number;
      discountCodeId: number;
      redemptionUserId: number | null;
    };

/**
 * Consumes the discount reservation of a PAID order, inside the activation transaction (after the
 * payment/order row has been claimed, so it runs at most once per payment).
 *
 * The discounted price was fixed at checkout, so the payment only qualifies for activation if the
 * order's reservation still legitimately holds one use of the code:
 *  - live reservation (pending/failed, younger than the TTL) of the paying user → redeemed, counted;
 *  - expired / released / stale reservation → re-allocated ONLY if a use is still free right now
 *    (same checks and limits as a new reservation), otherwise rejected;
 *  - another user's reservation, or one already redeemed or refunded → rejected.
 * A rejected payment must not be activated; the caller records it for refund.
 *
 * Lock order (same as every payment path): subscription → payment/order (caller) → code → redemption.
 */
export async function finalizeDiscountForPaidOrder(
  tx: Tx,
  params: { orderRef: string | null | undefined; userId: number; now?: Date }
): Promise<DiscountFinalizeOutcome> {
  const now = params.now ?? new Date();
  if (!params.orderRef) return { kind: 'none' };

  const candidates = await tx
    .select({ id: discountRedemptions.id, discountCodeId: discountRedemptions.discountCodeId })
    .from(discountRedemptions)
    .where(eq(discountRedemptions.merchantOrderId, params.orderRef))
    .orderBy(desc(discountRedemptions.id));
  if (candidates.length === 0) return { kind: 'none' };

  // Lock the code first (global lock order), then the redemption rows, then re-read them.
  await lockDiscountCode(tx, candidates[0].discountCodeId);
  const rows = await tx
    .select()
    .from(discountRedemptions)
    .where(eq(discountRedemptions.merchantOrderId, params.orderRef))
    .orderBy(desc(discountRedemptions.id))
    .for('update');
  const row =
    rows.find((r) => ACTIVE_REDEMPTION_STATUSES.includes(r.status)) ?? rows[0];
  if (!row) return { kind: 'none' };
  // Re-entrant when it is the code locked above; returns the code's committed state.
  const codeRow = await lockDiscountCode(tx, row.discountCodeId);

  const reject = (reason: DiscountRejectionReason): DiscountFinalizeOutcome => ({
    kind: 'rejected',
    reason,
    redemptionId: row.id,
    discountCodeId: row.discountCodeId,
    redemptionUserId: row.userId,
  });

  if (row.userId !== params.userId) return reject('RESERVATION_USER_MISMATCH');
  if (row.status === 'redeemed' || row.status === 'refunded') return reject('RESERVATION_ALREADY_CONSUMED');

  let lateReallocated = false;
  if (isReservationLive(row, now)) {
    const [consumed] = await tx
      .update(discountRedemptions)
      .set({ status: 'redeemed', redeemedAt: now })
      .where(and(eq(discountRedemptions.id, row.id), inArray(discountRedemptions.status, ['pending', 'failed'])))
      .returning({ id: discountRedemptions.id });
    if (!consumed) return reject('RESERVATION_ALREADY_CONSUMED');
  } else {
    // Late payment: the reservation no longer holds a use. Re-allocate only within the limits.
    if (!isCodeRedeemableNow(codeRow, now)) return reject('RESERVATION_EXPIRED_CODE_INACTIVE');
    await expireStaleReservations(tx, row.discountCodeId, now);
    const slots = await allocateSlots(tx, codeRow, params.userId, row.id);
    if (!slots.ok) return reject('RESERVATION_EXPIRED_LIMIT_REACHED');
    const [consumed] = await tx
      .update(discountRedemptions)
      .set({ status: 'redeemed', redeemedAt: now, userSlot: slots.userSlot, globalSlot: slots.globalSlot })
      .where(eq(discountRedemptions.id, row.id))
      .returning({ id: discountRedemptions.id });
    if (!consumed) return reject('RESERVATION_ALREADY_CONSUMED');
    lateReallocated = true;
  }

  await tx
    .update(discountCodes)
    .set({ usedCount: sql`${discountCodes.usedCount} + 1`, updatedAt: now })
    .where(eq(discountCodes.id, row.discountCodeId));

  return {
    kind: 'redeemed',
    redemptionId: row.id,
    discountCodeId: row.discountCodeId,
    codeUsed: row.codeUsed,
    finalPriceEgp: row.finalPriceEgp,
    lateReallocated,
  };
}

/**
 * After a rejected discounted payment: releases the order's reservation if it is still pending or
 * failed (it can no longer be paid), so it stops holding a use. Caller holds the code lock order.
 */
export async function releaseOrderReservation(tx: Tx, orderRef: string, userId: number) {
  const [row] = await tx
    .select({ id: discountRedemptions.id, discountCodeId: discountRedemptions.discountCodeId })
    .from(discountRedemptions)
    .where(
      and(
        eq(discountRedemptions.merchantOrderId, orderRef),
        eq(discountRedemptions.userId, userId),
        inArray(discountRedemptions.status, ['pending', 'failed'])
      )
    )
    .limit(1);
  if (!row) return;
  await lockDiscountCode(tx, row.discountCodeId);
  await tx
    .update(discountRedemptions)
    .set({ status: 'expired' })
    .where(and(eq(discountRedemptions.id, row.id), inArray(discountRedemptions.status, ['pending', 'failed'])));
}
