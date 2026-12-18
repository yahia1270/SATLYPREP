import type { Request } from 'express';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  checkoutOrders,
  paymentEvents,
  payments,
  subscriptionHistory,
  subscriptions,
} from '../../db/schema.ts';
import { resolveSubscriptionPlan, type ResolvedSubscriptionPlan } from '../../lib/subscriptionPlans.ts';
import {
  finalizeDiscountForPaidOrder,
  releaseOrderReservation,
  type DiscountFinalizeOutcome,
} from '../helpers/discounts.ts';
import { logSecurityEvent } from '../helpers/securityAudit.ts';
import { redactWebhookPayloadForStorage } from '../helpers/recurringBilling.ts';

/**
 * Shared Premium bookkeeping used by the Paddle checkout and the free-trial flow: subscription
 * history, the per-user subscription lock, and the atomic "grant Premium for a verified payment"
 * step. (These lived in the retired Paymob module; Paddle is now the only payment provider.)
 */

export function resolvePublicAppOrigin(req: Request): string {
  const configuredAppUrl = process.env.APP_URL?.trim();
  if (configuredAppUrl) {
    try {
      return new URL(configuredAppUrl).origin;
    } catch {
      // Fall through to request host resolution
    }
  }
  const forwardedHost = String(req.headers['x-forwarded-host'] || '')
    .split(',')[0]
    .trim();
  const host = forwardedHost || String(req.headers.host || '').trim() || 'localhost:3000';
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = forwardedProto === 'https' || req.secure ? 'https' : 'http';
  return `${proto}://${host}`;
}

export async function recordSubscriptionHistoryEntry(
  txDb: Pick<typeof db, 'insert'>,
  params: {
    userId: number;
    subscriptionId?: number | null;
    paymentId?: number | null;
    planId: string;
    billingType: 'one_time' | 'recurring';
    status: string;
    eventType: string;
    startsAt?: Date | null;
    expiresAt?: Date | null;
    details?: Record<string, unknown>;
  }
) {
  await txDb.insert(subscriptionHistory).values({
    userId: params.userId,
    subscriptionId: params.subscriptionId ?? null,
    paymentId: params.paymentId ?? null,
    planId: params.planId,
    billingType: params.billingType,
    status: params.status,
    eventType: params.eventType,
    startsAt: params.startsAt ?? null,
    expiresAt: params.expiresAt ?? null,
    detailsJson: params.details ?? {},
  });
}

function getDurationDaysForPlan(planId: string, resolved: ResolvedSubscriptionPlan | null): number {
  if (resolved) return Math.max(1, resolved.durationDays);
  if (planId === 'recurring_yearly' || planId === '12m') return 365;
  if (planId === '6m') return 180;
  if (planId === '3m') return 90;
  return 30;
}

export interface WebhookProcessResult {
  httpStatus: number;
  body: Record<string, unknown>;
}

/**
 * Locks the user's subscription row FOR UPDATE. Every transaction that activates, extends or
 * revokes Premium takes this lock first (webhook and reconcile alike), giving one consistent lock
 * order so concurrent payment notifications neither overwrite each other nor deadlock.
 */
export async function lockUserSubscription(
  txDb: Parameters<Parameters<typeof db.transaction>[0]>[0],
  userId: number
) {
  await txDb
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .for('update');
}

/** payment_events type recorded when a paid order was NOT activated because its discount was invalid. */
export const DISCOUNT_REJECTED_EVENT_TYPE = 'transaction.discount_rejected';

/**
 * True when this payment was paid but never activated because its discount reservation was not
 * valid (status 'refund_required', or a recorded discount rejection). Refunding such a payment must
 * not revoke Premium the student holds from OTHER payments.
 */
export async function wasActivationRejected(
  txDb: Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db,
  payment: { id: number; status: string }
): Promise<boolean> {
  if (payment.status === 'refund_required') return true;
  const [ev] = await txDb
    .select({ id: paymentEvents.id })
    .from(paymentEvents)
    .where(and(eq(paymentEvents.paymentId, payment.id), eq(paymentEvents.eventType, DISCOUNT_REJECTED_EVENT_TYPE)))
    .limit(1);
  return Boolean(ev);
}

/**
 * Grants or extends Premium for a payment the caller has ALREADY verified as paid in full (signed
 * webhook or an authenticated provider API read). Idempotent: the payment row is claimed
 * (pending/failed -> succeeded) inside the transaction, so a second call changes nothing.
 * `externalTransactionId` is the provider's transaction id (Paddle: txn_...), stored as the
 * payment's external invoice id. The old Paymob columns are never written.
 */
export async function executeAtomicPaymentActivation(params: {
  payment: typeof payments.$inferSelect;
  receivedAmountCents: number;
  receivedCurrency: string;
  externalTransactionId: string;
  sourceTag: string;
  rawPayload: Record<string, unknown>;
  req?: Request;
  provider?: 'paddle';
}): Promise<{
  payment: typeof payments.$inferSelect;
  subscription: typeof subscriptions.$inferSelect;
  /** Set when the payment was NOT activated because its discount reservation was not valid. */
  discountRejected?: string;
}> {
  try {
    return await activatePaymentTransaction(params);
  } catch (err) {
    if (!(err instanceof ReconcileDiscountRejected)) throw err;
    const rejection = err.discount;
    const payment = params.payment;
    const userId = payment.userId!;
    const now = new Date();
    const updated = await db.transaction(async (txDb) => {
      await lockUserSubscription(txDb, userId);
      const [row] = await txDb
        .update(payments)
        .set({
          status: 'refund_required',
          externalInvoiceId: params.externalTransactionId || payment.externalInvoiceId,
          updatedAt: now,
        })
        .where(and(eq(payments.id, payment.id), inArray(payments.status, ['pending', 'failed'])))
        .returning();
      await txDb
        .insert(paymentEvents)
        .values({
          eventId: `reconcile:${payment.id}:discount_rejected`,
          paymentId: payment.id,
          eventType: DISCOUNT_REJECTED_EVENT_TYPE,
          payload: redactWebhookPayloadForStorage(params.rawPayload),
        })
        .onConflictDoNothing({ target: paymentEvents.eventId });
      if (payment.specialReference) {
        await txDb
          .update(checkoutOrders)
          .set({ status: 'refund_required', updatedAt: now })
          .where(
            and(
              eq(checkoutOrders.merchantOrderId, payment.specialReference),
              inArray(checkoutOrders.status, ['pending', 'failed'])
            )
          );
        if (rejection.redemptionUserId === userId) {
          await releaseOrderReservation(txDb, payment.specialReference, userId);
        }
      }
      return row;
    });
    void logSecurityEvent({
      eventType: 'DISCOUNT_PAYMENT_REJECTED_REFUND_REQUIRED',
      severity: 'alert',
      req: params.req,
      userId,
      endpoint: 'executeAtomicPaymentActivation',
      details: {
        reason: rejection.reason,
        paymentId: payment.id,
        redemptionId: rejection.redemptionId,
        discountCodeId: rejection.discountCodeId,
        source: params.sourceTag,
      },
    });
    const [current] = await db.select().from(payments).where(eq(payments.id, payment.id)).limit(1);
    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1);
    return {
      payment: updated ?? current ?? payment,
      subscription: sub as typeof subscriptions.$inferSelect,
      discountRejected: rejection.reason,
    };
  }
}

class ReconcileDiscountRejected extends Error {
  constructor(readonly discount: Extract<DiscountFinalizeOutcome, { kind: 'rejected' }>) {
    super('discount_rejected');
  }
}

async function activatePaymentTransaction(params: Parameters<typeof executeAtomicPaymentActivation>[0]): Promise<{
  payment: typeof payments.$inferSelect;
  subscription: typeof subscriptions.$inferSelect;
}> {
  const { receivedAmountCents, receivedCurrency, externalTransactionId } = params;
  const provider = params.provider ?? 'paddle';
  if (params.payment.userId === null) {
    throw new Error('Cannot activate a payment whose account was deleted.');
  }
  const payment = { ...params.payment, userId: params.payment.userId };
  const now = new Date();

  const [existingSub] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, payment.userId))
    .limit(1);

  const isExistingActivePremium =
    existingSub &&
    existingSub.plan === 'premium' &&
    (existingSub.status === 'active' || existingSub.status === 'trialing') &&
    existingSub.currentPeriodEnd &&
    new Date(existingSub.currentPeriodEnd).getTime() > now.getTime();

  const activeBaseMs = isExistingActivePremium
    ? new Date(existingSub!.currentPeriodEnd!).getTime()
    : now.getTime();

  const [checkoutOrder] = payment.specialReference
    ? await db
        .select()
        .from(checkoutOrders)
        .where(eq(checkoutOrders.merchantOrderId, payment.specialReference))
        .limit(1)
    : [];

  const effectivePlanId = payment.planId || checkoutOrder?.planKey || '1m';
  const resolvedPlan = resolveSubscriptionPlan(effectivePlanId, now);

  let periodEnd: Date;
  let planDescription: string;

  if (checkoutOrder?.planKind === 'exam' && checkoutOrder.examDate) {
    const [yr, mo, dy] = checkoutOrder.examDate.split('-').map(Number);
    periodEnd = new Date(Date.UTC(yr, (mo || 1) - 1, dy || 1, 23, 59, 59, 999));
    planDescription = `${checkoutOrder.planLabel}`;
  } else if (effectivePlanId.startsWith('exam:')) {
    const datePart = effectivePlanId.slice('exam:'.length);
    const [yr, mo, dy] = datePart.split('-').map(Number);
    periodEnd = new Date(Date.UTC(yr, (mo || 1) - 1, dy || 1, 23, 59, 59, 999));
    planDescription = payment.description || `SatlyPrep Pro — Exam Pass (${datePart})`;
  } else {
    const days = checkoutOrder
      ? Math.max(1, checkoutOrder.durationDays)
      : getDurationDaysForPlan(effectivePlanId, resolvedPlan);
    periodEnd = new Date(activeBaseMs + days * 24 * 60 * 60 * 1000);
    planDescription = payment.description || `SatlyPrep Pro (${days} days)`;
  }

  const eventId = `reconcile:${payment.id}:${externalTransactionId || now.getTime()}`;

  return await db.transaction(async (txDb) => {
    // Same lock order as the webhook: subscription row first, then the payment row.
    await lockUserSubscription(txDb, payment.userId);
    // Recompute the period from the committed (now locked) subscription, not the earlier read.
    const isFixedEndPlan =
      Boolean(checkoutOrder?.planKind === 'exam' && checkoutOrder.examDate) ||
      effectivePlanId.startsWith('exam:');
    const [lockedSub] = await txDb
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, payment.userId))
      .limit(1);
    const lockedActivePremium = Boolean(
      lockedSub &&
        lockedSub.plan === 'premium' &&
        (lockedSub.status === 'active' || lockedSub.status === 'trialing') &&
        lockedSub.currentPeriodEnd &&
        new Date(lockedSub.currentPeriodEnd).getTime() > now.getTime()
    );
    const finalPeriodEnd = isFixedEndPlan
      ? periodEnd
      : new Date(
          (lockedActivePremium ? new Date(lockedSub!.currentPeriodEnd!).getTime() : now.getTime()) +
            (periodEnd.getTime() - activeBaseMs)
        );
    const finalPeriodStart = lockedActivePremium ? lockedSub!.currentPeriodStart ?? now : now;
    // Claim the payment first. If the webhook (or another reconcile call) already activated it,
    // do nothing: otherwise the subscription period would be extended twice for one payment.
    const [claimedPayment] = await txDb
      .update(payments)
      .set({ status: 'succeeded', updatedAt: now })
      .where(and(eq(payments.id, payment.id), inArray(payments.status, ['pending', 'failed'])))
      .returning({ id: payments.id });
    if (!claimedPayment) {
      const [current] = await txDb.select().from(payments).where(eq(payments.id, payment.id)).limit(1);
      return {
        payment: current ?? params.payment,
        subscription: existingSub as typeof subscriptions.$inferSelect,
      };
    }

    // Same discount rule as the webhook: only a still-valid reservation grants the discounted price.
    const discount = await finalizeDiscountForPaidOrder(txDb, {
      orderRef: payment.specialReference,
      userId: payment.userId,
      now,
    });
    if (discount.kind === 'rejected') throw new ReconcileDiscountRejected(discount);

    await txDb
      .insert(paymentEvents)
      .values({
        eventId,
        paymentId: payment.id,
        subscriptionId: existingSub?.id ?? null,
        eventType: `transaction.reconciled_${params.sourceTag}`,
        payload: redactWebhookPayloadForStorage(params.rawPayload),
      })
      .onConflictDoNothing({ target: paymentEvents.eventId });

    if (checkoutOrder && (checkoutOrder.status === 'pending' || checkoutOrder.status === 'failed')) {
      await txDb
        .update(checkoutOrders)
        .set({
          status: 'paid',
          updatedAt: now,
        })
        .where(eq(checkoutOrders.id, checkoutOrder.id));
    }

    const [updatedSub] = await txDb
      .insert(subscriptions)
      .values({
        userId: payment.userId,
        plan: 'premium',
        planId: effectivePlanId,
        billingType: 'one_time',
        status: 'active',
        provider,
        externalCustomerId: null,
        externalSubscriptionId: externalTransactionId || null,
        paymobSubscriptionId: null,
        paymobPlanId: null,
        autoRenew: false,
        currentPeriodStart: now,
        currentPeriodEnd: finalPeriodEnd,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        gracePeriodEndsAt: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: subscriptions.userId,
        set: {
          plan: 'premium',
          planId: effectivePlanId,
          billingType: 'one_time',
          status: 'active',
          provider,
          externalCustomerId: null,
          externalSubscriptionId: externalTransactionId || null,
          paymobSubscriptionId: null,
          paymobPlanId: null,
          autoRenew: false,
          currentPeriodStart: finalPeriodStart,
          currentPeriodEnd: finalPeriodEnd,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          gracePeriodEndsAt: null,
          updatedAt: now,
        },
      })
      .returning();

    const [updatedPay] = await txDb
      .update(payments)
      .set({
        subscriptionId: updatedSub.id,
        status: 'succeeded',
        amountCents: receivedAmountCents,
        currency: receivedCurrency,
        externalInvoiceId: externalTransactionId || payment.externalInvoiceId,
        paidAt: payment.paidAt || now,
        description: planDescription,
        updatedAt: now,
      })
      .where(eq(payments.id, payment.id))
      .returning();

    await recordSubscriptionHistoryEntry(txDb, {
      userId: payment.userId,
      subscriptionId: updatedSub.id,
      paymentId: updatedPay?.id ?? payment.id,
      planId: effectivePlanId,
      billingType: 'one_time',
      status: 'active',
      eventType: 'reconciled_activated',
      startsAt: updatedSub.currentPeriodStart,
      expiresAt: updatedSub.currentPeriodEnd,
      details: {
        externalTransactionId,
        amountCents: receivedAmountCents,
        currency: receivedCurrency,
        source: params.sourceTag,
      },
    });

    if (discount.kind === 'redeemed' && discount.lateReallocated) {
      void logSecurityEvent({
        eventType: 'DISCOUNT_LATE_PAYMENT_REALLOCATED',
        severity: 'warning',
        req: params.req,
        userId: payment.userId,
        endpoint: 'executeAtomicPaymentActivation',
        details: { paymentId: payment.id, redemptionId: discount.redemptionId, discountCodeId: discount.discountCodeId },
      });
    }

    void logSecurityEvent({
      eventType: 'PAYMENT_SUCCEEDED',
      severity: 'info',
      req: params.req,
      userId: payment.userId,
      endpoint: 'executeAtomicPaymentActivation',
      details: {
        paymentId: payment.id,
        externalTransactionId,
        amountCents: receivedAmountCents,
        currency: receivedCurrency,
        source: params.sourceTag,
      },
    });

    return {
      payment: updatedPay || payment,
      subscription: updatedSub,
    };
  });
}

