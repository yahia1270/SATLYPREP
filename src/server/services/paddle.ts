import crypto from 'crypto';
import type { Request } from 'express';
import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { checkoutOrders, paymentEvents, payments, subscriptions } from '../../db/schema.ts';
import { PADDLE_CURRENCY, resolveUsdPlan } from '../../lib/paddlePricing.ts';
import {
  getPaddleConfig,
  verifyPaddleSignature,
  type PaddleConfig,
} from './paddleConfig.ts';
import { logSecurityEvent } from '../helpers/securityAudit.ts';
import { PaddleApiError, paddleRequest, type FetchLike } from './paddleApi.ts';
import {
  cancelPaddleSubscriptionImmediately,
  handlePaddleRenewalTransaction,
  handlePaddleSubscriptionEvent,
  handleSubscriptionCheckoutCompleted,
  PADDLE_SUBSCRIPTION_EVENTS,
} from './paddleSubscriptions.ts';
import { handlePaddleCustomerEvent, PADDLE_CUSTOMER_EVENTS } from './paddleCustomers.ts';
import { redactWebhookPayloadForStorage } from '../helpers/recurringBilling.ts';
import {
  executeAtomicPaymentActivation,
  lockUserSubscription,
  recordSubscriptionHistoryEntry,
  wasActivationRejected,
} from './paymentActivation.ts';

/**
 * Paddle Billing: the site's checkout. Paddle is the merchant of record, so it handles each
 * country's sales tax and VAT. Pro plans are sold as auto-renewing subscriptions
 * (paddleSubscriptions.ts); this file holds the webhook handling, refunds and reconciliation they
 * share, plus the older one-time US$ pass code below, which no route uses any more.
 *
 * Flow:
 *  1. POST /api/payments/create with provider 'paddle': the server prices the plan in USD, writes a
 *     pending payment + checkout order, and creates a Paddle transaction through the API with that
 *     exact price (quantity fixed at 1). The browser opens Paddle.js overlay checkout on it.
 *  2. Paddle calls POST /api/webhooks/paddle. The Paddle-Signature header is checked against the raw
 *     body (HMAC-SHA256, timestamp window). Only a signed `transaction.completed` for a transaction
 *     this server created, with the expected price, currency and no Paddle discount, grants Premium,
 *     through the shared activation code (paymentActivation.ts).
 *  3. The payment-result page also asks the server, which reads the transaction from Paddle's API
 *     (authenticated) if the webhook has not arrived yet.
 *  4. An approved full refund or a chargeback (adjustment webhooks) revokes Premium like any
 *     refund does. Partial refunds are logged for an admin and change nothing.
 *
 * Customer events (customer.created / customer.updated) are mirrored into paddle_customers
 * (paddleCustomers.ts). Event types not listed here get a 200 and change nothing.
 *
 * Everything is off unless PADDLE_ENV, PADDLE_API_KEY, PADDLE_CLIENT_TOKEN, PADDLE_WEBHOOK_SECRET,
 * PADDLE_PRODUCT_ID and at least one PADDLE_PRICE_ID_* are set (docs/PADDLE.md).
 */

export {
  getPaddleConfig,
  getPaddlePublicConfig,
  isPaddleConfigured,
  logPaddleConfigStatus,
  PADDLE_API_BASE,
  PADDLE_WEBHOOK_TOLERANCE_SECONDS,
  signPaddleBodyForTest,
  verifyPaddleSignature,
  type PaddleConfig,
  type PaddleEnvironment,
} from './paddleConfig.ts';

// ---------------------------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------------------------

export { PaddleApiError, paddleRequest, type FetchLike } from './paddleApi.ts';

export interface PaddleTransactionLike {
  id?: unknown;
  status?: unknown;
  currency_code?: unknown;
  custom_data?: unknown;
  discount_id?: unknown;
  items?: unknown;
  details?: unknown;
}

/** Body of the API call that opens a Paddle transaction for one SatlyPrep pass. */
export function buildPaddleTransactionBody(params: {
  productId: string;
  planLabel: string;
  planKey: string;
  amountCents: number;
  paymentId: number;
  userId: number;
  specialReference: string;
}) {
  return {
    currency_code: PADDLE_CURRENCY,
    collection_mode: 'automatic',
    custom_data: {
      satlyprep_payment_id: String(params.paymentId),
      satlyprep_user_id: String(params.userId),
      satlyprep_reference: params.specialReference,
    },
    items: [
      {
        quantity: 1,
        price: {
          name: params.planLabel,
          description: `SatlyPrep Pro ${params.planKey} (${params.specialReference})`,
          product_id: params.productId,
          tax_mode: 'account_setting',
          billing_cycle: null,
          unit_price: { amount: String(params.amountCents), currency_code: PADDLE_CURRENCY },
          quantity: { minimum: 1, maximum: 1 },
        },
      },
    ],
  };
}

export async function createPaddleTransaction(
  params: Parameters<typeof buildPaddleTransactionBody>[0],
  cfg = getPaddleConfig(),
  fetchImpl: FetchLike = fetch
): Promise<{ transactionId: string }> {
  const data = await paddleRequest(cfg, '/transactions', { method: 'POST', body: buildPaddleTransactionBody(params) }, fetchImpl);
  const tx = (data.data && typeof data.data === 'object' ? data.data : {}) as Record<string, unknown>;
  const transactionId = typeof tx.id === 'string' ? tx.id : '';
  if (!/^txn_[a-z0-9]+$/i.test(transactionId)) {
    throw new PaddleApiError(
      'Card checkout is unavailable right now. For payment issues, contact satlysupport@gmail.com.',
      502,
      'PADDLE_BAD_RESPONSE'
    );
  }
  return { transactionId };
}

export async function fetchPaddleTransaction(
  transactionId: string,
  cfg = getPaddleConfig(),
  fetchImpl: FetchLike = fetch
): Promise<PaddleTransactionLike> {
  if (!/^txn_[a-z0-9]+$/i.test(transactionId)) throw new Error('Invalid Paddle transaction id.');
  const data = await paddleRequest(cfg, `/transactions/${encodeURIComponent(transactionId)}`, {}, fetchImpl);
  return (data.data && typeof data.data === 'object' ? data.data : {}) as PaddleTransactionLike;
}

// ---------------------------------------------------------------------------------------------
// Verifying a completed transaction against our own order
// ---------------------------------------------------------------------------------------------

export type PaddleTransactionCheck =
  | { ok: true; amountCents: number; currency: string }
  | { ok: false; reason: string };

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/**
 * True only when a Paddle transaction is exactly the order this server created: same transaction
 * id, status completed, one item at quantity 1 priced at the expected amount in the expected
 * currency, no Paddle discount, and our own reference in its custom data.
 */
export function checkPaddleTransactionAgainstPayment(
  tx: PaddleTransactionLike,
  payment: Pick<typeof payments.$inferSelect, 'id' | 'externalInvoiceId' | 'amountCents' | 'currency' | 'specialReference'>
): PaddleTransactionCheck {
  if (typeof tx.id !== 'string' || !payment.externalInvoiceId || tx.id !== payment.externalInvoiceId) {
    return { ok: false, reason: 'transaction_mismatch' };
  }
  if (tx.status !== 'completed') return { ok: false, reason: 'not_completed' };

  const currency = String(tx.currency_code || '').toUpperCase();
  if (currency !== String(payment.currency || '').toUpperCase()) return { ok: false, reason: 'currency_mismatch' };

  const custom = asRecord(tx.custom_data);
  if (
    String(custom.satlyprep_payment_id ?? '') !== String(payment.id) ||
    !payment.specialReference ||
    String(custom.satlyprep_reference ?? '') !== payment.specialReference
  ) {
    return { ok: false, reason: 'reference_mismatch' };
  }

  if (tx.discount_id !== null && tx.discount_id !== undefined && tx.discount_id !== '') {
    return { ok: false, reason: 'discount_applied' };
  }
  const totals = asRecord(asRecord(tx.details).totals);
  if (totals.discount !== undefined && String(totals.discount) !== '0') {
    return { ok: false, reason: 'discount_applied' };
  }

  const items = Array.isArray(tx.items) ? tx.items : [];
  if (items.length !== 1) return { ok: false, reason: 'item_mismatch' };
  const item = asRecord(items[0]);
  const price = asRecord(item.price);
  const unit = asRecord(price.unit_price);
  if (Number(item.quantity) !== 1) return { ok: false, reason: 'quantity_mismatch' };
  if (String(unit.currency_code || '').toUpperCase() !== currency) return { ok: false, reason: 'currency_mismatch' };
  if (!/^\d+$/.test(String(unit.amount ?? '')) || Number(unit.amount) !== payment.amountCents) {
    return { ok: false, reason: 'amount_mismatch' };
  }

  return { ok: true, amountCents: payment.amountCents, currency };
}

async function findPaddlePayment(transactionId: string) {
  if (!/^txn_[a-z0-9]+$/i.test(transactionId)) return undefined;
  const [payment] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.externalInvoiceId, transactionId), eq(payments.paymentMethod, 'paddle')))
    .orderBy(desc(payments.id))
    .limit(1);
  return payment;
}

// ---------------------------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------------------------

export type PaddleCheckoutResult =
  | {
      ok: true;
      paymentId: number;
      specialReference: string;
      transactionId: string;
      planId: string;
      amountCents: number;
      currency: string;
    }
  | { ok: false; status: number; error: string; code?: string };

export async function createPaddleCheckoutForUser(params: {
  req: Request;
  user: { id: number; email: string; displayName: string };
  planId: string;
  discountCode?: string;
  /** When the buyer asked for access to start right away (checkout cancellation step). */
  immediateAccessConsentAt?: Date | null;
  endpointLabel: string;
  fetchImpl?: FetchLike;
}): Promise<PaddleCheckoutResult> {
  const cfg = getPaddleConfig();
  // With auto-renewing plans set up, one-time USD passes are no longer sold (paddleSubscriptions.ts).
  if (!cfg.enabled || cfg.mode !== 'one_time' || cfg.monthlyPriceUsd === null) {
    return {
      ok: false,
      status: 503,
      error: 'Card checkout in US dollars is not available yet. For payment issues, contact satlysupport@gmail.com.',
      code: 'PADDLE_NOT_CONFIGURED',
    };
  }
  if (params.discountCode && params.discountCode.trim()) {
    return {
      ok: false,
      status: 400,
      error: 'Discount codes can’t be used with US dollar checkout yet. Remove the code to continue.',
      code: 'DISCOUNT_EGP_ONLY',
    };
  }

  const now = new Date();
  const planKey = String(params.planId || '').trim();
  const plan = resolveUsdPlan(planKey, cfg.monthlyPriceUsd, now);
  if (!plan) {
    return planKey.startsWith('exam:')
      ? {
          ok: false,
          status: 400,
          error:
            'Registration for this SAT date has closed, so its Exam Pass is no longer available. Please choose an upcoming exam date or a duration pass.',
          code: 'EXAM_PLAN_EXPIRED',
        }
      : { ok: false, status: 400, error: 'Invalid subscription plan. Please choose a valid plan option.', code: 'INVALID_PLAN' };
  }

  const amountCents = plan.amountCents;
  const user = params.user;

  // Reuse a recent unpaid checkout for the same plan and price instead of opening another one.
  const recentCutoff = new Date(now.getTime() - 15 * 60_000);
  const [existing] = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.userId, user.id),
        eq(payments.planId, plan.key),
        eq(payments.amountCents, amountCents),
        eq(payments.currency, PADDLE_CURRENCY),
        eq(payments.paymentMethod, 'paddle'),
        eq(payments.status, 'pending'),
        sql`${payments.createdAt} > ${recentCutoff}`
      )
    )
    .orderBy(desc(payments.id))
    .limit(1);
  if (existing?.externalInvoiceId && existing.specialReference) {
    if (params.immediateAccessConsentAt) {
      await db
        .update(checkoutOrders)
        .set({ immediateAccessConsentAt: params.immediateAccessConsentAt, updatedAt: new Date() })
        .where(
          and(
            eq(checkoutOrders.merchantOrderId, existing.specialReference),
            isNull(checkoutOrders.immediateAccessConsentAt)
          )
        );
    }
    return {
      ok: true,
      paymentId: existing.id,
      specialReference: existing.specialReference,
      transactionId: existing.externalInvoiceId,
      planId: plan.key,
      amountCents,
      currency: PADDLE_CURRENCY,
    };
  }

  const ts = Date.now();
  const nonce = crypto.randomBytes(5).toString('hex');
  const specialReference =
    plan.kind === 'exam' && plan.examDate
      ? `satlype-${user.id}-${plan.examDate.replace(/-/g, '')}-${ts}${nonce}`
      : `satlypd-${user.id}-${plan.durationDays}-${ts}${nonce}`;

  const [pending] = await db
    .insert(payments)
    .values({
      userId: user.id,
      planId: plan.key,
      billingType: 'one_time',
      amountCents,
      currency: PADDLE_CURRENCY,
      status: 'pending',
      paymentMethod: 'paddle',
      description: plan.description,
      specialReference,
    })
    .returning();

  try {
    const { transactionId } = await createPaddleTransaction(
      {
        productId: cfg.productId,
        planLabel: plan.label,
        planKey: plan.key,
        amountCents,
        paymentId: pending.id,
        userId: user.id,
        specialReference,
      },
      cfg,
      params.fetchImpl
    );

    await db
      .update(payments)
      .set({ externalInvoiceId: transactionId, updatedAt: new Date() })
      .where(eq(payments.id, pending.id));

    await db.insert(checkoutOrders).values({
      merchantOrderId: specialReference,
      paymobOrderId: null,
      userId: user.id,
      planKey: plan.key,
      planKind: plan.kind,
      planLabel: plan.label,
      durationDays: plan.durationDays,
      examDate: plan.examDate ?? null,
      expectedAmountCents: amountCents,
      currency: PADDLE_CURRENCY,
      discountCodeId: null,
      discountCodeUsed: null,
      discountAmountEgp: 0,
      immediateAccessConsentAt: params.immediateAccessConsentAt ?? null,
      status: 'pending',
    });

    void logSecurityEvent({
      eventType: 'CHECKOUT_INITIATED',
      severity: 'info',
      req: params.req,
      userId: user.id,
      endpoint: params.endpointLabel,
      details: {
        provider: 'paddle',
        paymentId: pending.id,
        specialReference,
        planId: plan.key,
        expectedAmountCents: amountCents,
        currency: PADDLE_CURRENCY,
      },
    });

    return {
      ok: true,
      paymentId: pending.id,
      specialReference,
      transactionId,
      planId: plan.key,
      amountCents,
      currency: PADDLE_CURRENCY,
    };
  } catch (err) {
    await db.update(payments).set({ status: 'failed', updatedAt: new Date() }).where(eq(payments.id, pending.id));
    if (err instanceof PaddleApiError) {
      return { ok: false, status: err.status, error: err.message, code: err.code };
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------
// Activation (webhook and API read share this)
// ---------------------------------------------------------------------------------------------

async function activateFromVerifiedTransaction(params: {
  payment: typeof payments.$inferSelect;
  tx: PaddleTransactionLike;
  sourceTag: 'paddle_webhook' | 'paddle_api';
  req?: Request;
  endpoint: string;
}): Promise<{ activated: boolean; reason?: string }> {
  const { payment, tx } = params;
  // Auto-renewing plans are activated through the subscription flow (paddleSubscriptions.ts).
  if (payment.billingType === 'recurring') return { activated: false, reason: 'recurring_payment' };
  if (payment.userId === null) return { activated: false, reason: 'account_deleted' };
  if (payment.status === 'refunded' || payment.status === 'canceled') {
    return { activated: false, reason: `payment_${payment.status}` };
  }
  const check = checkPaddleTransactionAgainstPayment(tx, payment);
  if (!check.ok) {
    if (check.reason !== 'not_completed') {
      void logSecurityEvent({
        eventType: 'PAYMENT_WEBHOOK_ORDER_BINDING_REJECTED',
        severity: 'alert',
        req: params.req,
        userId: payment.userId,
        endpoint: params.endpoint,
        details: { provider: 'paddle', reason: check.reason, paymentId: payment.id, source: params.sourceTag },
      });
    }
    return { activated: false, reason: check.reason };
  }
  if (payment.status === 'succeeded') return { activated: false, reason: 'already_active' };

  const result = await executeAtomicPaymentActivation({
    payment,
    receivedAmountCents: check.amountCents,
    receivedCurrency: check.currency,
    externalTransactionId: payment.externalInvoiceId || '',
    sourceTag: params.sourceTag,
    rawPayload: tx as Record<string, unknown>,
    req: params.req,
    provider: 'paddle',
  });
  return { activated: result.payment.status === 'succeeded' && !result.discountRejected };
}

// ---------------------------------------------------------------------------------------------
// Refunds and chargebacks
// ---------------------------------------------------------------------------------------------

async function revokeForAdjustment(params: {
  payment: typeof payments.$inferSelect;
  eventId: string;
  kind: 'refunded' | 'chargeback';
  adjustmentId: string;
  rawBody: Record<string, unknown>;
}): Promise<{ duplicate: boolean }> {
  const { payment } = params;
  const userId = payment.userId;
  const transactionId = payment.externalInvoiceId || '';
  const now = new Date();

  return db.transaction(async (txDb) => {
    // Same lock order as every payment path: subscription row, then the payment row.
    if (userId) await lockUserSubscription(txDb, userId);
    await txDb.select({ id: payments.id }).from(payments).where(eq(payments.id, payment.id)).for('update');

    const inserted = await txDb
      .insert(paymentEvents)
      .values({
        eventId: params.eventId,
        paymentId: payment.id,
        eventType: params.kind === 'refunded' ? 'paddle.refunded' : 'paddle.chargeback',
        payload: redactWebhookPayloadForStorage(params.rawBody),
      })
      .onConflictDoNothing({ target: paymentEvents.eventId })
      .returning({ id: paymentEvents.id });
    if (inserted.length === 0) return { duplicate: true };

    const [locked] = await txDb.select().from(payments).where(eq(payments.id, payment.id)).limit(1);
    const neverActivated = locked ? await wasActivationRejected(txDb, locked) : false;

    await txDb.update(payments).set({ status: 'refunded', updatedAt: now }).where(eq(payments.id, payment.id));
    if (payment.specialReference) {
      await txDb
        .update(checkoutOrders)
        .set({ status: 'refunded', updatedAt: now })
        .where(eq(checkoutOrders.merchantOrderId, payment.specialReference));
    }

    // Only a payment that actually granted Premium takes it away, and only Premium that came from
    // Paddle (or this very transaction): Premium from another provider stays.
    if (userId && !neverActivated && locked?.status === 'succeeded') {
      const nextStatus = 'refunded';
      const [revoked] = await txDb
        .update(subscriptions)
        .set({
          plan: 'free',
          status: nextStatus,
          autoRenew: false,
          cancelAtPeriodEnd: false,
          cancelledAt: now,
          currentPeriodEnd: now,
          gracePeriodEndsAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(subscriptions.userId, userId),
            or(
              eq(subscriptions.provider, 'paddle'),
              ...(transactionId ? [eq(subscriptions.externalSubscriptionId, transactionId)] : [])
            )
          )
        )
        .returning();
      if (revoked) {
        await recordSubscriptionHistoryEntry(txDb, {
          userId,
          subscriptionId: revoked.id,
          paymentId: payment.id,
          planId: revoked.planId || 'free',
          billingType: payment.billingType === 'recurring' ? 'recurring' : 'one_time',
          status: nextStatus,
          eventType: params.kind === 'refunded' ? 'refunded' : 'chargeback',
          startsAt: revoked.currentPeriodStart,
          expiresAt: now,
          details: { provider: 'paddle', transactionId, adjustmentId: params.adjustmentId },
        });
      }
    }
    return { duplicate: false };
  });
}

// ---------------------------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------------------------

export interface PaddleWebhookResult {
  httpStatus: number;
  body: Record<string, unknown>;
}

export async function processPaddleWebhook(params: {
  rawBody: Buffer;
  signatureHeader: string | undefined;
  req?: Request;
  endpoint: string;
  nowSeconds?: number;
  /** Paddle API client (tests pass a fake). */
  fetchImpl?: FetchLike;
}): Promise<PaddleWebhookResult> {
  const cfg = getPaddleConfig();
  if (!cfg.webhookSecret) {
    // Paddle is not set up: behave as if this endpoint did not exist.
    return { httpStatus: 404, body: { error: 'API endpoint not found.' } };
  }

  if (!verifyPaddleSignature(params.rawBody, params.signatureHeader, cfg.webhookSecret, { nowSeconds: params.nowSeconds })) {
    void logSecurityEvent({
      eventType: 'PAYMENT_WEBHOOK_INVALID_SIGNATURE',
      severity: 'alert',
      req: params.req,
      endpoint: params.endpoint,
      details: { provider: 'paddle', hasSignature: Boolean(params.signatureHeader) },
    });
    return { httpStatus: 403, body: { error: 'Invalid Paddle signature.' } };
  }

  let event: Record<string, unknown>;
  try {
    event = asRecord(JSON.parse(params.rawBody.toString('utf8')));
  } catch {
    return { httpStatus: 400, body: { error: 'Invalid Paddle webhook payload.' } };
  }
  const eventType = String(event.event_type || '');
  const eventId = String(event.event_id || '');
  const data = asRecord(event.data);
  if (!/^evt_[a-z0-9]+$/i.test(eventId) || !eventType) {
    return { httpStatus: 400, body: { error: 'Invalid Paddle webhook payload.' } };
  }

  // Paddle customers (email, status), mirrored by customer id.
  if (PADDLE_CUSTOMER_EVENTS.has(eventType)) {
    return handlePaddleCustomerEvent({ data });
  }

  // Auto-renewing plans: subscription events, our own subscription checkouts, and renewals.
  try {
    if (PADDLE_SUBSCRIPTION_EVENTS.has(eventType)) {
      return await handlePaddleSubscriptionEvent({
        eventType,
        eventId,
        data,
        event,
        req: params.req,
        endpoint: params.endpoint,
        fetchImpl: params.fetchImpl,
      });
    }
    if (eventType === 'transaction.completed') {
      const payment = await findPaddlePayment(String(data.id || ''));
      const isRecordedRenewal = Boolean(payment?.specialReference?.startsWith('satlypr-'));
      if (payment && payment.billingType === 'recurring' && !isRecordedRenewal) {
        return await handleSubscriptionCheckoutCompleted({
          payment,
          tx: data,
          eventId,
          event,
          req: params.req,
          endpoint: params.endpoint,
          fetchImpl: params.fetchImpl,
        });
      }
      if ((!payment || isRecordedRenewal) && typeof data.subscription_id === 'string' && data.subscription_id) {
        return await handlePaddleRenewalTransaction({
          tx: data,
          eventId,
          event,
          req: params.req,
          endpoint: params.endpoint,
          fetchImpl: params.fetchImpl,
        });
      }
    }
  } catch (err) {
    if (err instanceof PaddleApiError) {
      // Paddle's API could not be read just now: a non-2xx answer makes Paddle send the event again.
      return { httpStatus: 503, body: { error: 'Temporarily unable to process this event.' } };
    }
    throw err;
  }

  if (eventType === 'transaction.completed') {
    const transactionId = String(data.id || '');
    const payment = await findPaddlePayment(transactionId);
    if (!payment) {
      void logSecurityEvent({
        eventType: 'PAYMENT_WEBHOOK_ORDER_BINDING_REJECTED',
        severity: 'alert',
        req: params.req,
        endpoint: params.endpoint,
        details: { provider: 'paddle', reason: 'unmatched_transaction', eventId },
      });
      // 200 so Paddle stops retrying; nothing changes.
      return { httpStatus: 200, body: { received: true, activated: false, ignored: true, reason: 'unmatched_transaction' } };
    }
    const outcome = await activateFromVerifiedTransaction({
      payment,
      tx: data,
      sourceTag: 'paddle_webhook',
      req: params.req,
      endpoint: params.endpoint,
    });
    await db
      .insert(paymentEvents)
      .values({
        eventId: `paddle:${eventId}`,
        paymentId: payment.id,
        eventType: 'paddle.transaction.completed',
        payload: redactWebhookPayloadForStorage(event),
      })
      .onConflictDoNothing({ target: paymentEvents.eventId });
    return {
      httpStatus: 200,
      body: { received: true, activated: outcome.activated, ...(outcome.reason ? { reason: outcome.reason } : {}) },
    };
  }

  if (eventType === 'transaction.canceled') {
    const payment = await findPaddlePayment(String(data.id || ''));
    if (payment && payment.status === 'pending') {
      const now = new Date();
      await db
        .update(payments)
        .set({ status: 'canceled', updatedAt: now })
        .where(and(eq(payments.id, payment.id), eq(payments.status, 'pending')));
      if (payment.specialReference) {
        await db
          .update(checkoutOrders)
          .set({ status: 'canceled', updatedAt: now })
          .where(and(eq(checkoutOrders.merchantOrderId, payment.specialReference), eq(checkoutOrders.status, 'pending')));
      }
    }
    return { httpStatus: 200, body: { received: true, activated: false } };
  }

  if (eventType === 'adjustment.created' || eventType === 'adjustment.updated') {
    const action = String(data.action || '');
    const status = String(data.status || '');
    const adjustmentId = String(data.id || '');
    const payment = await findPaddlePayment(String(data.transaction_id || ''));
    if (!payment) {
      return { httpStatus: 200, body: { received: true, ignored: true, reason: 'unmatched_transaction' } };
    }
    const revokes = (action === 'refund' || action === 'chargeback') && status === 'approved';
    if (!revokes) {
      if (action === 'refund' || action === 'chargeback' || action === 'chargeback_reverse') {
        void logSecurityEvent({
          eventType: 'PAYMENT_ADJUSTMENT_RECEIVED',
          severity: 'info',
          req: params.req,
          userId: payment.userId,
          endpoint: params.endpoint,
          details: { provider: 'paddle', action, status, paymentId: payment.id, adjustmentId },
        });
      }
      return { httpStatus: 200, body: { received: true, activated: false } };
    }
    // A partial refund keeps the pass: an admin decides (logged). Full refunds and chargebacks revoke.
    const type = String(data.type || 'partial');
    if (action === 'refund' && type !== 'full') {
      void logSecurityEvent({
        eventType: 'PAYMENT_PARTIAL_REFUND',
        severity: 'warning',
        req: params.req,
        userId: payment.userId,
        endpoint: params.endpoint,
        details: { provider: 'paddle', paymentId: payment.id, adjustmentId },
      });
      return { httpStatus: 200, body: { received: true, partialRefund: true } };
    }
    const kind = action === 'refund' ? 'refunded' : 'chargeback';
    const result = await revokeForAdjustment({
      payment,
      eventId: `paddle:adj:${adjustmentId || eventId}:${status}`,
      kind,
      adjustmentId,
      rawBody: event,
    });
    if (result.duplicate) return { httpStatus: 200, body: { received: true, duplicate: true } };
    // A refunded or charged-back plan stops renewing at once, so the card isn't charged again.
    if (payment.billingType === 'recurring' && payment.userId) {
      await cancelPaddleSubscriptionImmediately(payment.userId, params.fetchImpl);
    }
    void logSecurityEvent({
      eventType: kind === 'refunded' ? 'PAYMENT_REFUNDED' : 'PAYMENT_CHARGEBACK',
      severity: 'warning',
      req: params.req,
      userId: payment.userId,
      endpoint: params.endpoint,
      details: { provider: 'paddle', paymentId: payment.id, adjustmentId },
    });
    return { httpStatus: 200, body: { received: true, refunded: kind === 'refunded', chargeback: kind === 'chargeback' } };
  }

  // Other event types are not used.
  return { httpStatus: 200, body: { received: true, ignored: true } };
}

// ---------------------------------------------------------------------------------------------
// Reconcile (payment-result page polling)
// ---------------------------------------------------------------------------------------------

export async function reconcilePaymentWithPaddle(
  paymentId: number,
  req?: Request,
  fetchImpl: FetchLike = fetch
): Promise<{ status: string; payment: typeof payments.$inferSelect; source: string; activated: boolean }> {
  const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!payment) throw new Error('Payment record not found.');
  if (payment.status !== 'pending' || !payment.externalInvoiceId) {
    return { status: payment.status, payment, source: 'cache', activated: false };
  }
  const cfg = getPaddleConfig();
  if (!cfg.enabled) return { status: payment.status, payment, source: 'local_unverifiable', activated: false };

  const tx = await fetchPaddleTransaction(payment.externalInvoiceId, cfg, fetchImpl);
  if (payment.billingType === 'recurring') {
    let activated = false;
    if (tx.status === 'completed') {
      const result = await handleSubscriptionCheckoutCompleted({
        payment,
        tx: tx as Record<string, unknown>,
        eventId: `api_${payment.externalInvoiceId}`,
        event: { event_type: 'transaction.completed', source: 'paddle_api' },
        req,
        endpoint: 'reconcilePaymentWithPaddle',
        fetchImpl,
      });
      activated = result.body.activated === true;
    }
    const [current] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
    const latest = current ?? payment;
    return { status: latest.status, payment: latest, source: 'paddle_api', activated };
  }
  const outcome = await activateFromVerifiedTransaction({
    payment,
    tx,
    sourceTag: 'paddle_api',
    req,
    endpoint: 'reconcilePaymentWithPaddle',
  });
  const [current] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  const latest = current ?? payment;
  return { status: latest.status, payment: latest, source: 'paddle_api', activated: outcome.activated };
}

/** Payment rows created by the Paddle checkout. */
export function isPaddlePayment(payment: Pick<typeof payments.$inferSelect, 'paymentMethod'>): boolean {
  return payment.paymentMethod === 'paddle';
}

