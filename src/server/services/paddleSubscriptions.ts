import crypto from 'crypto';
import type { Request } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { checkoutOrders, paymentEvents, payments, subscriptions, trialClaims, users } from '../../db/schema.ts';
import { canonicalizeEmail } from '../../lib/emailCanonical.ts';
import { computeSubscriptionEntitlement, getEffectiveSubscription } from '../helpers/analytics.ts';
import { redactWebhookPayloadForStorage } from '../helpers/recurringBilling.ts';
import { logSecurityEvent } from '../helpers/securityAudit.ts';
import { evaluateServerTrialEligibility } from '../helpers/trialService.ts';
import { asRecord, PaddleApiError, PADDLE_UNAVAILABLE_MESSAGE, paddleRequest, type FetchLike } from './paddleApi.ts';
import {
  getPaddleConfig,
  PADDLE_SUBSCRIPTION_PLAN_KEYS,
  type PaddleConfig,
  type PaddleSubscriptionPlanKey,
} from './paddleConfig.ts';
import { lockUserSubscription, recordSubscriptionHistoryEntry } from './paymentActivation.ts';
import { linkPaddleCustomerToUser } from './paddleCustomers.ts';
import { discountedCents, getSaleDiscountId } from './paddleDiscounts.ts';

/**
 * Auto-renewing SatlyPrep Pro plans sold through Paddle Billing (1, 3, 6 and 12 months).
 *
 * - Prices live in Paddle's catalog. Their ids come from PADDLE_PRICE_ID_1M/3M/6M/12M (never
 *   hard-coded: sandbox and live ids differ). The server reads each price from Paddle's API and
 *   checks it belongs to PADDLE_PRODUCT_ID and bills on the expected cycle.
 * - One free trial per person: the catalog prices carry Paddle's 3-day trial, and the server only
 *   sends the catalog price to someone who pressed the free-trial button and could still take the
 *   site's own 72-hour trial. Everyone else gets a copy of the same price without a trial, so they
 *   pay at checkout. A Paddle trial
 *   marks the site trial as used, so the two never add up.
 * - A Paddle subscription is linked to a student only through a transaction this server created
 *   for them. Every later webhook re-reads the subscription from Paddle's API and applies its
 *   current state, so events that arrive late or out of order can't leave access wrong.
 */

export interface PaddleSubscriptionPlanInfo {
  key: PaddleSubscriptionPlanKey;
  months: number;
  label: string;
}

export const PADDLE_SUBSCRIPTION_PLANS: Record<PaddleSubscriptionPlanKey, PaddleSubscriptionPlanInfo> = {
  '1m': { key: '1m', months: 1, label: 'SatlyPrep Pro, monthly' },
  '3m': { key: '3m', months: 3, label: 'SatlyPrep Pro, every 3 months' },
  '6m': { key: '6m', months: 6, label: 'SatlyPrep Pro, every 6 months' },
  '12m': { key: '12m', months: 12, label: 'SatlyPrep Pro, yearly' },
};

/** Access runs a little past the billing date so a renewal that is a few minutes late never locks anyone out. */
export const PADDLE_RENEWAL_BUFFER_MS = 6 * 60 * 60 * 1000;
/** How long Pro stays on after a renewal payment fails, while Paddle retries the card. */
export const PADDLE_PAST_DUE_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

const SUB_ID = /^sub_[a-z0-9]+$/i;
const TXN_ID = /^txn_[a-z0-9]+$/i;
const CTM_ID = /^ctm_[a-z0-9]+$/i;

// ---------------------------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------------------------

export interface PaddleCatalogPrice {
  key: PaddleSubscriptionPlanKey;
  priceId: string;
  months: number;
  amountCents: number;
  currency: 'USD';
  trialDays: number;
  taxMode: string;
  billingCycle: { interval: 'month' | 'year'; frequency: number };
  unitPriceOverrides: unknown[];
  name: string;
  description: string;
}

function cycleMonths(cycle: Record<string, unknown>): number | null {
  const interval = String(cycle.interval || '');
  const frequency = Number(cycle.frequency);
  if (!Number.isInteger(frequency) || frequency < 1) return null;
  if (interval === 'month') return frequency;
  if (interval === 'year') return frequency * 12;
  return null;
}

/** Checks a price read from Paddle's API before it is sold: our product, active, the right cycle, a USD base price. */
export function validateCatalogPrice(
  key: PaddleSubscriptionPlanKey,
  expectedPriceId: string,
  raw: unknown,
  productId: string
): { ok: true; price: PaddleCatalogPrice } | { ok: false; reason: string } {
  const p = asRecord(raw);
  if (p.id !== expectedPriceId) return { ok: false, reason: 'price_id_mismatch' };
  if (p.product_id !== productId) return { ok: false, reason: 'wrong_product' };
  if (p.status !== 'active') return { ok: false, reason: 'price_not_active' };
  const cycle = asRecord(p.billing_cycle);
  const months = cycleMonths(cycle);
  if (months !== PADDLE_SUBSCRIPTION_PLANS[key].months) return { ok: false, reason: 'billing_cycle_mismatch' };
  const unit = asRecord(p.unit_price);
  if (String(unit.currency_code || '').toUpperCase() !== 'USD') return { ok: false, reason: 'base_currency_not_usd' };
  if (!/^\d+$/.test(String(unit.amount ?? '')) || Number(unit.amount) <= 0) return { ok: false, reason: 'bad_amount' };
  const qty = asRecord(p.quantity);
  if (qty.maximum !== undefined && Number(qty.maximum) !== 1) return { ok: false, reason: 'quantity_not_fixed' };
  const trial = asRecord(p.trial_period);
  let trialDays = 0;
  if (p.trial_period) {
    const freq = Number(trial.frequency);
    const interval = String(trial.interval || '');
    if (!Number.isInteger(freq) || freq < 1) return { ok: false, reason: 'bad_trial' };
    trialDays = interval === 'day' ? freq : interval === 'week' ? freq * 7 : -1;
    // A long trial would hand out far more free access than the site's own 72 hours.
    if (trialDays < 1 || trialDays > 7) return { ok: false, reason: 'trial_too_long' };
  }
  return {
    ok: true,
    price: {
      key,
      priceId: expectedPriceId,
      months,
      amountCents: Number(unit.amount),
      currency: 'USD',
      trialDays,
      taxMode: String(p.tax_mode || 'account_setting'),
      billingCycle: { interval: String(cycle.interval) as 'month' | 'year', frequency: Number(cycle.frequency) },
      unitPriceOverrides: Array.isArray(p.unit_price_overrides) ? p.unit_price_overrides : [],
      name: typeof p.name === 'string' && p.name ? p.name : PADDLE_SUBSCRIPTION_PLANS[key].label,
      description:
        typeof p.description === 'string' && p.description ? p.description : PADDLE_SUBSCRIPTION_PLANS[key].label,
    },
  };
}

let catalogCache: { cacheKey: string; at: number; prices: PaddleCatalogPrice[] } | null = null;
const CATALOG_TTL_MS = 10 * 60 * 1000;

/** Reads and checks every configured plan's price from Paddle (cached for 10 minutes). */
export async function getPaddleSubscriptionCatalog(
  cfg: PaddleConfig = getPaddleConfig(),
  fetchImpl: FetchLike = fetch
): Promise<PaddleCatalogPrice[]> {
  if (!cfg.enabled || cfg.mode !== 'subscription') return [];
  const cacheKey = JSON.stringify([cfg.environment, cfg.productId, cfg.subscriptionPriceIds]);
  if (catalogCache && catalogCache.cacheKey === cacheKey && Date.now() - catalogCache.at < CATALOG_TTL_MS) {
    return catalogCache.prices;
  }
  const prices: PaddleCatalogPrice[] = [];
  for (const key of PADDLE_SUBSCRIPTION_PLAN_KEYS) {
    const priceId = cfg.subscriptionPriceIds[key];
    if (!priceId) continue;
    const data = await paddleRequest(cfg, `/prices/${encodeURIComponent(priceId)}`, {}, fetchImpl);
    const checked = validateCatalogPrice(key, priceId, data.data, cfg.productId);
    if (!checked.ok) {
      console.error(`[PADDLE] Price for plan ${key} can't be sold: ${checked.reason}. Check ${priceId} in Paddle.`);
      continue;
    }
    prices.push(checked.price);
  }
  catalogCache = { cacheKey, at: Date.now(), prices };
  return prices;
}

export function clearPaddleCatalogCacheForTest(): void {
  catalogCache = null;
}

/** One plan as the browser sees it: which Paddle price to preview and subscribe to. */
export interface PaddlePublicPlan {
  key: PaddleSubscriptionPlanKey;
  priceId: string;
  months: number;
  trialDays: number | null;
}

export type PaddlePublicPricing =
  | { enabled: false }
  | {
      enabled: true;
      environment: 'sandbox' | 'production';
      /** Public client-side token (test_... or live_...). Never the API key. */
      clientToken: string;
      plans: PaddlePublicPlan[];
    };

/**
 * What the browser needs for checkout: the environment, the public client token and each plan's
 * price id. No amounts: the page asks Paddle.js (PricePreview) for prices in the visitor's own
 * currency. { enabled: false } when Paddle is off or its prices can't be read.
 */
export async function getPaddlePublicPricing(fetchImpl: FetchLike = fetch): Promise<PaddlePublicPricing> {
  const cfg = getPaddleConfig();
  if (!cfg.enabled || !cfg.environment || cfg.mode !== 'subscription') return { enabled: false };
  let catalog: PaddleCatalogPrice[] = [];
  try {
    catalog = await getPaddleSubscriptionCatalog(cfg, fetchImpl);
  } catch {
    catalog = [];
  }
  if (catalog.length === 0) return { enabled: false };
  return {
    enabled: true,
    environment: cfg.environment,
    clientToken: cfg.clientToken,
    plans: catalog.map((p) => ({ key: p.key, priceId: p.priceId, months: p.months, trialDays: p.trialDays })),
  };
}

// ---------------------------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------------------------

/**
 * The transaction that opens a subscription. With a trial it uses the catalog price as is; without
 * one it sends a copy of that price with no trial (same amount, cycle and country prices), so a
 * student who already had a free trial pays at checkout.
 */
export function buildPaddleSubscriptionTransactionBody(params: {
  price: PaddleCatalogPrice;
  productId: string;
  withTrial: boolean;
  paymentId: number;
  userId: number;
  specialReference: string;
  /** Paddle discount id of the automatic sale (first payment only), when one applies. */
  discountId?: string | null;
}) {
  const custom_data = {
    satlyprep_payment_id: String(params.paymentId),
    satlyprep_user_id: String(params.userId),
    satlyprep_reference: params.specialReference,
    satlyprep_plan: params.price.key,
    // The webhook accepts a discount on the transaction only when it is exactly this one.
    ...(params.discountId ? { satlyprep_discount_id: params.discountId } : {}),
  };
  const item =
    params.withTrial && params.price.trialDays > 0
      ? { price_id: params.price.priceId, quantity: 1 }
      : {
          quantity: 1,
          price: {
            name: params.price.name,
            description: `${PADDLE_SUBSCRIPTION_PLANS[params.price.key].label} (${params.specialReference})`,
            product_id: params.productId,
            billing_cycle: params.price.billingCycle,
            trial_period: null,
            tax_mode: params.price.taxMode,
            unit_price: { amount: String(params.price.amountCents), currency_code: 'USD' },
            unit_price_overrides: params.price.unitPriceOverrides,
            quantity: { minimum: 1, maximum: 1 },
            custom_data: { satlyprep_plan: params.price.key },
          },
        };
  // No currency_code: Paddle picks the buyer's local price from the overrides (GB, IE, AU), else USD.
  return {
    collection_mode: 'automatic',
    custom_data,
    items: [item],
    ...(params.discountId ? { discount_id: params.discountId } : {}),
  };
}

export type PaddleSubscriptionCheckoutResult =
  | {
      ok: true;
      paymentId: number;
      specialReference: string;
      transactionId: string;
      planId: PaddleSubscriptionPlanKey;
      amountCents: number;
      currency: string;
      trialDays: number;
    }
  | { ok: false; status: number; error: string; code?: string };

async function hadPaidPaddleSubscription(userId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: payments.id })
    .from(payments)
    .where(
      and(
        eq(payments.userId, userId),
        eq(payments.paymentMethod, 'paddle'),
        eq(payments.billingType, 'recurring'),
        inArray(payments.status, ['succeeded', 'refunded'])
      )
    )
    .limit(1);
  return Boolean(row);
}

/** True when this student may still get Paddle's free trial (same rules as the site's 72-hour trial). */
export async function isEligibleForPaddleTrial(params: {
  userId: number;
  ipAddress?: string | null;
  deviceIdHash?: string | null;
  now?: Date;
}): Promise<boolean> {
  const eligibility = await evaluateServerTrialEligibility({
    userId: params.userId,
    ipAddress: params.ipAddress ?? null,
    deviceIdHash: params.deviceIdHash ?? null,
    now: params.now,
  });
  if (!eligibility.eligible) return false;
  return !(await hadPaidPaddleSubscription(params.userId));
}

export async function createPaddleSubscriptionCheckoutForUser(params: {
  req?: Request;
  user: { id: number; email: string };
  planId: string;
  discountCode?: string;
  /**
   * True only when the student pressed the free-trial button. Picking a plan alone starts that plan
   * (charged at checkout); the trial is never added unasked.
   */
  startTrial?: boolean;
  /** The automatic sale for this student (percent off the first payment), from getActiveSaleForUser. */
  sale?: { percent: number; endsAt: Date | null } | null;
  immediateAccessConsentAt?: Date | null;
  ipAddress?: string | null;
  deviceIdHash?: string | null;
  endpointLabel: string;
  fetchImpl?: FetchLike;
}): Promise<PaddleSubscriptionCheckoutResult> {
  const cfg = getPaddleConfig();
  const fetchImpl = params.fetchImpl ?? fetch;
  if (!cfg.enabled || cfg.mode !== 'subscription') {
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
  const key = String(params.planId || '').trim() as PaddleSubscriptionPlanKey;
  if (!PADDLE_SUBSCRIPTION_PLAN_KEYS.includes(key)) {
    return { ok: false, status: 400, error: 'Invalid subscription plan. Please choose a valid plan option.', code: 'INVALID_PLAN' };
  }

  let catalog: PaddleCatalogPrice[];
  try {
    catalog = await getPaddleSubscriptionCatalog(cfg, fetchImpl);
  } catch (err) {
    if (err instanceof PaddleApiError) return { ok: false, status: err.status, error: err.message, code: err.code };
    throw err;
  }
  const price = catalog.find((p) => p.key === key);
  if (!price) {
    return { ok: false, status: 400, error: 'This plan isn’t available right now. Please choose another plan.', code: 'INVALID_PLAN' };
  }

  const user = params.user;
  const current = await getEffectiveSubscription(user.id);
  const { isPremium } = computeSubscriptionEntitlement(current);
  if (isPremium && current.provider === 'paddle' && current.billingType === 'recurring') {
    return {
      ok: false,
      status: 409,
      error: 'You already have an auto-renewing plan. You can change or cancel it in Account settings.',
      code: 'ALREADY_SUBSCRIBED',
    };
  }
  // A paid pass still running would be replaced by the new plan; ask them to wait for it to end.
  // A site trial in progress is fine: the plan starts now, without a second free trial.
  if (isPremium && current.provider !== 'trial') {
    return {
      ok: false,
      status: 409,
      error: 'You already have Pro. You can start an auto-renewing plan once your current access ends.',
      code: 'ALREADY_PREMIUM',
    };
  }

  const now = new Date();
  let withTrial = false;
  if (params.startTrial === true) {
    withTrial =
      price.trialDays > 0 &&
      (await isEligibleForPaddleTrial({ userId: user.id, ipAddress: params.ipAddress, deviceIdHash: params.deviceIdHash, now }));
    if (!withTrial) {
      return {
        ok: false,
        status: 409,
        error: 'The free trial isn’t available for this account. Choose a plan to subscribe instead.',
        code: 'TRIAL_NOT_AVAILABLE',
      };
    }
  }
  const sale = params.sale ?? null;
  const amountCents = withTrial ? 0 : sale ? discountedCents(price.amountCents, sale.percent) : price.amountCents;

  // Reuse a recent unpaid checkout for the same plan and terms instead of opening another one.
  const recentCutoff = new Date(now.getTime() - 15 * 60_000);
  const recent = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.userId, user.id),
        eq(payments.planId, key),
        eq(payments.billingType, 'recurring'),
        eq(payments.amountCents, amountCents),
        eq(payments.paymentMethod, 'paddle'),
        eq(payments.status, 'pending')
      )
    )
    .orderBy(desc(payments.id))
    .limit(1);
  const existing = recent[0];
  if (existing && existing.createdAt > recentCutoff && existing.externalInvoiceId && existing.specialReference) {
    return {
      ok: true,
      paymentId: existing.id,
      specialReference: existing.specialReference,
      transactionId: existing.externalInvoiceId,
      planId: key,
      amountCents,
      currency: 'USD',
      trialDays: withTrial ? price.trialDays : 0,
    };
  }

  const specialReference = `satlyps-${user.id}-${key}-${Date.now()}${crypto.randomBytes(5).toString('hex')}`;
  const description = withTrial
    ? `${PADDLE_SUBSCRIPTION_PLANS[key].label} (${price.trialDays}-day free trial, then renews automatically)`
    : sale
    ? `${PADDLE_SUBSCRIPTION_PLANS[key].label} (${sale.percent}% off the first payment, then renews automatically)`
    : `${PADDLE_SUBSCRIPTION_PLANS[key].label} (renews automatically)`;
  const [pending] = await db
    .insert(payments)
    .values({
      userId: user.id,
      planId: key,
      billingType: 'recurring',
      amountCents,
      currency: 'USD',
      status: 'pending',
      paymentMethod: 'paddle',
      description,
      specialReference,
    })
    .returning();

  try {
    const discountId = sale ? await getSaleDiscountId(cfg, { percent: sale.percent, endsAt: sale.endsAt }, fetchImpl) : null;
    const body = buildPaddleSubscriptionTransactionBody({
      price,
      productId: cfg.productId,
      withTrial,
      paymentId: pending.id,
      userId: user.id,
      specialReference,
      discountId,
    });
    const data = await paddleRequest(cfg, '/transactions', { method: 'POST', body }, fetchImpl);
    const transactionId = String(asRecord(data.data).id || '');
    if (!TXN_ID.test(transactionId)) throw new PaddleApiError(PADDLE_UNAVAILABLE_MESSAGE, 502, 'PADDLE_BAD_RESPONSE');

    await db.update(payments).set({ externalInvoiceId: transactionId, updatedAt: new Date() }).where(eq(payments.id, pending.id));
    await db.insert(checkoutOrders).values({
      merchantOrderId: specialReference,
      paymobOrderId: null,
      userId: user.id,
      planKey: key,
      planKind: 'subscription',
      planLabel: PADDLE_SUBSCRIPTION_PLANS[key].label,
      durationDays: price.months * 30,
      examDate: null,
      expectedAmountCents: amountCents,
      currency: 'USD',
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
      details: { provider: 'paddle', recurring: true, paymentId: pending.id, specialReference, planId: key, withTrial, salePercent: sale?.percent ?? null },
    });

    return {
      ok: true,
      paymentId: pending.id,
      specialReference,
      transactionId,
      planId: key,
      amountCents,
      currency: 'USD',
      trialDays: withTrial ? price.trialDays : 0,
    };
  } catch (err) {
    await db.update(payments).set({ status: 'failed', updatedAt: new Date() }).where(eq(payments.id, pending.id));
    if (err instanceof PaddleApiError) return { ok: false, status: err.status, error: err.message, code: err.code };
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------
// Subscription state -> access
// ---------------------------------------------------------------------------------------------

export interface PaddleSubscriptionLike {
  id?: unknown;
  status?: unknown;
  customer_id?: unknown;
  current_billing_period?: unknown;
  next_billed_at?: unknown;
  scheduled_change?: unknown;
  canceled_at?: unknown;
  paused_at?: unknown;
  started_at?: unknown;
  billing_cycle?: unknown;
  items?: unknown;
}

export interface PaddleAccessState {
  plan: 'premium' | 'free';
  status: 'trialing' | 'active' | 'past_due' | 'suspended' | 'canceled';
  autoRenew: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  gracePeriodEndsAt: Date | null;
  cancelledAt: Date | null;
}

function toDate(v: unknown): Date | null {
  if (typeof v !== 'string' || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Maps a subscription read from Paddle's API to SatlyPrep access. Pure, so the rules are tested
 * directly.
 * - trialing: Pro until the trial ends (never past the site trial's end if one was already used).
 * - active: Pro through the paid period; a short buffer covers a renewal that lands a little late.
 * - past_due: Pro for a few more days while Paddle retries the card.
 * - paused / canceled: no Pro.
 */
export function computeAccessFromPaddleSubscription(
  sub: PaddleSubscriptionLike,
  opts: { now: Date; existingGraceEndsAt?: Date | null; siteTrialCap?: Date | null }
): PaddleAccessState | null {
  const status = String(sub.status || '');
  const period = asRecord(sub.current_billing_period);
  const periodStart = toDate(period.starts_at);
  const periodEnd = toDate(period.ends_at);
  const change = asRecord(sub.scheduled_change);
  const changeAction = String(change.action || '');
  const stopsAtPeriodEnd = changeAction === 'cancel' || changeAction === 'pause';
  const changeAt = toDate(change.effective_at);
  const now = opts.now;

  if (status === 'trialing' || status === 'active') {
    if (!periodEnd) return null;
    let end = stopsAtPeriodEnd ? changeAt ?? periodEnd : new Date(periodEnd.getTime() + PADDLE_RENEWAL_BUFFER_MS);
    if (status === 'trialing' && opts.siteTrialCap && opts.siteTrialCap < end) end = opts.siteTrialCap;
    return {
      plan: 'premium',
      status,
      autoRenew: !stopsAtPeriodEnd,
      cancelAtPeriodEnd: stopsAtPeriodEnd,
      currentPeriodStart: periodStart,
      currentPeriodEnd: end,
      gracePeriodEndsAt: null,
      cancelledAt: stopsAtPeriodEnd ? now : null,
    };
  }
  if (status === 'past_due') {
    const grace =
      opts.existingGraceEndsAt && opts.existingGraceEndsAt > now
        ? opts.existingGraceEndsAt
        : new Date(now.getTime() + PADDLE_PAST_DUE_GRACE_MS);
    return {
      plan: 'premium',
      status: 'past_due',
      autoRenew: !stopsAtPeriodEnd,
      cancelAtPeriodEnd: stopsAtPeriodEnd,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      gracePeriodEndsAt: grace,
      cancelledAt: null,
    };
  }
  if (status === 'paused') {
    const at = toDate(sub.paused_at) ?? now;
    return {
      plan: 'free',
      status: 'suspended',
      autoRenew: false,
      cancelAtPeriodEnd: false,
      currentPeriodStart: periodStart,
      currentPeriodEnd: at,
      gracePeriodEndsAt: null,
      cancelledAt: null,
    };
  }
  if (status === 'canceled') {
    const at = toDate(sub.canceled_at) ?? now;
    return {
      plan: 'free',
      status: 'canceled',
      autoRenew: false,
      cancelAtPeriodEnd: false,
      currentPeriodStart: periodStart,
      currentPeriodEnd: at,
      gracePeriodEndsAt: null,
      cancelledAt: at,
    };
  }
  return null;
}

/** The renewal date to show a student (without the late-renewal buffer). */
export function paddleRenewalDate(sub: {
  provider?: string | null;
  billingType?: string | null;
  autoRenew?: boolean | null;
  cancelAtPeriodEnd?: boolean | null;
  status?: string | null;
  currentPeriodEnd?: Date | string | null;
}): string | null {
  if (sub.provider !== 'paddle' || sub.billingType !== 'recurring' || !sub.autoRenew || sub.cancelAtPeriodEnd) return null;
  if ((sub.status !== 'active' && sub.status !== 'trialing') || !sub.currentPeriodEnd) return null;
  return new Date(new Date(sub.currentPeriodEnd).getTime() - PADDLE_RENEWAL_BUFFER_MS).toISOString();
}

/** Which plan a Paddle subscription is on, from its items (only our product counts). */
export function planKeyFromPaddleSubscription(sub: PaddleSubscriptionLike, productId: string): PaddleSubscriptionPlanKey | null {
  const items = Array.isArray(sub.items) ? sub.items : [];
  for (const raw of items) {
    const price = asRecord(asRecord(raw).price);
    if (price.product_id !== productId) continue;
    const months = cycleMonths(asRecord(price.billing_cycle));
    const match = PADDLE_SUBSCRIPTION_PLAN_KEYS.find((k) => PADDLE_SUBSCRIPTION_PLANS[k].months === months);
    if (match) return match;
  }
  return null;
}

/**
 * What we mirror from a Paddle subscription besides access: the price and product of our item, and
 * the change Paddle has scheduled (if any). A scheduled cancel or pause is only recorded here; it
 * never takes Pro away before its date (see computeAccessFromPaddleSubscription).
 */
export function paddleSubscriptionMirror(
  sub: PaddleSubscriptionLike,
  productId: string
): { externalPriceId: string | null; externalProductId: string | null; scheduledChangeAction: string | null; scheduledChangeAt: Date | null } {
  let externalPriceId: string | null = null;
  let externalProductId: string | null = null;
  for (const raw of Array.isArray(sub.items) ? sub.items : []) {
    const price = asRecord(asRecord(raw).price);
    if (price.product_id !== productId) continue;
    externalProductId = productId;
    externalPriceId = typeof price.id === 'string' && /^pri_[a-z0-9]+$/i.test(price.id) ? price.id : null;
    break;
  }
  const change = asRecord(sub.scheduled_change);
  const action = typeof change.action === 'string' && /^(cancel|pause|resume)$/.test(change.action) ? change.action : null;
  return {
    externalPriceId,
    externalProductId,
    scheduledChangeAction: action,
    scheduledChangeAt: action ? toDate(change.effective_at) : null,
  };
}

// ---------------------------------------------------------------------------------------------
// Syncing a subscription into the database
// ---------------------------------------------------------------------------------------------

export async function fetchPaddleSubscription(
  subscriptionId: string,
  cfg: PaddleConfig = getPaddleConfig(),
  fetchImpl: FetchLike = fetch
): Promise<PaddleSubscriptionLike> {
  if (!SUB_ID.test(subscriptionId)) throw new Error('Invalid Paddle subscription id.');
  const data = await paddleRequest(cfg, `/subscriptions/${encodeURIComponent(subscriptionId)}`, {}, fetchImpl);
  return asRecord(data.data) as PaddleSubscriptionLike;
}

function historyEventFor(
  prev: { status?: string | null; plan?: string | null; cancelAtPeriodEnd?: boolean | null; currentPeriodStart?: Date | null; externalSubscriptionId?: string | null } | undefined,
  next: PaddleAccessState,
  subscriptionId: string
): string | null {
  const sameSub = prev?.externalSubscriptionId === subscriptionId;
  if (next.status === 'trialing') return sameSub && prev?.status === 'trialing' ? (next.cancelAtPeriodEnd && !prev?.cancelAtPeriodEnd ? 'cancel_scheduled' : null) : 'trial_started';
  if (next.status === 'active') {
    if (!sameSub || prev?.status !== 'active' || prev?.plan !== 'premium') return 'activated';
    if (next.cancelAtPeriodEnd && !prev?.cancelAtPeriodEnd) return 'cancel_scheduled';
    const prevStart = prev?.currentPeriodStart ? new Date(prev.currentPeriodStart).getTime() : 0;
    if (next.currentPeriodStart && next.currentPeriodStart.getTime() !== prevStart) return 'renewed';
    return null;
  }
  if (next.status === 'past_due') return sameSub && prev?.status === 'past_due' ? null : 'payment_failed';
  if (next.status === 'suspended') return sameSub && prev?.status === 'suspended' ? null : 'suspended';
  if (next.status === 'canceled') return sameSub && prev?.status === 'canceled' ? null : 'canceled';
  return null;
}

/**
 * Writes a Paddle subscription's current state to the student's subscription row.
 * `bind` is set only from a transaction this server created for that student; without it the row
 * must already belong to this Paddle subscription.
 */
async function applyPaddleSubscription(params: {
  userId: number;
  sub: PaddleSubscriptionLike;
  cfg: PaddleConfig;
  bind?: { paymentId: number };
  now?: Date;
}): Promise<{ applied: boolean; reason?: string }> {
  const { sub, cfg, userId } = params;
  const subscriptionId = String(sub.id || '');
  if (!SUB_ID.test(subscriptionId)) return { applied: false, reason: 'bad_subscription' };
  const planKey = planKeyFromPaddleSubscription(sub, cfg.productId);
  if (!planKey) return { applied: false, reason: 'not_our_product' };
  const customerId = CTM_ID.test(String(sub.customer_id || '')) ? String(sub.customer_id) : null;
  const now = params.now ?? new Date();

  return db.transaction(async (txDb) => {
    await lockUserSubscription(txDb, userId);
    const [row] = await txDb.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1);
    if (!params.bind && (!row || row.provider !== 'paddle' || row.externalSubscriptionId !== subscriptionId)) {
      return { applied: false, reason: 'not_bound' };
    }
    const [user] = await txDb.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) return { applied: false, reason: 'no_user' };

    const period = asRecord(sub.current_billing_period);
    const periodStart = toDate(period.starts_at);
    const periodEnd = toDate(period.ends_at);
    const status = String(sub.status || '');

    // A Paddle trial uses up the site's free trial too, so the two never add up. A site trial
    // used earlier (any other start time) caps how long a Paddle trial can give Pro.
    let siteTrialCap: Date | null = null;
    if (status === 'trialing' && periodStart && periodEnd) {
      if (!user.trialStartedAt) {
        await txDb
          .update(users)
          .set({ trialUsed: true, trialStartedAt: periodStart, trialExpiresAt: periodEnd, updatedAt: now })
          .where(eq(users.id, userId));
        const canonical = user.canonicalEmail || canonicalizeEmail(user.email);
        if (canonical) {
          await txDb
            .insert(trialClaims)
            .values({
              canonicalEmail: canonical,
              email: user.email,
              userId,
              trialStartedAt: periodStart,
              trialExpiresAt: periodEnd,
              riskReasonsJson: ['paddle_trial'],
            })
            .onConflictDoNothing({ target: trialClaims.canonicalEmail });
        }
      } else if (Math.abs(new Date(user.trialStartedAt).getTime() - periodStart.getTime()) > 1000) {
        siteTrialCap = user.trialExpiresAt ? new Date(user.trialExpiresAt) : periodStart;
      }
    }

    const next = computeAccessFromPaddleSubscription(sub, {
      now,
      existingGraceEndsAt: row?.externalSubscriptionId === subscriptionId ? row?.gracePeriodEndsAt : null,
      siteTrialCap,
    });
    if (!next) return { applied: false, reason: `unhandled_status_${status}` };
    // A refund already took Pro away; a later cancel from Paddle keeps the row marked refunded.
    const keepRefunded = row?.status === 'refunded' && row.externalSubscriptionId === subscriptionId && next.plan === 'free';

    const values = {
      plan: next.plan,
      planId: planKey,
      billingType: 'recurring' as const,
      status: keepRefunded ? 'refunded' : next.status,
      provider: 'paddle',
      externalCustomerId: customerId,
      externalSubscriptionId: subscriptionId,
      autoRenew: next.autoRenew,
      currentPeriodStart: next.currentPeriodStart,
      currentPeriodEnd: next.currentPeriodEnd,
      cancelAtPeriodEnd: next.cancelAtPeriodEnd,
      cancelledAt: next.cancelledAt ?? (row?.externalSubscriptionId === subscriptionId ? row?.cancelledAt ?? null : null),
      gracePeriodEndsAt: next.gracePeriodEndsAt,
      ...paddleSubscriptionMirror(sub, cfg.productId),
      updatedAt: now,
    };
    const [saved] = row
      ? await txDb.update(subscriptions).set(values).where(eq(subscriptions.userId, userId)).returning()
      : await txDb.insert(subscriptions).values({ userId, ...values }).returning();

    if (customerId) await linkPaddleCustomerToUser(txDb, customerId, userId, now);

    const eventType = historyEventFor(row, next, subscriptionId);
    if (eventType && saved) {
      await recordSubscriptionHistoryEntry(txDb, {
        userId,
        subscriptionId: saved.id,
        paymentId: params.bind?.paymentId ?? null,
        planId: planKey,
        billingType: 'recurring',
        status: saved.status,
        eventType,
        startsAt: next.currentPeriodStart,
        expiresAt: next.currentPeriodEnd,
        details: { provider: 'paddle', subscriptionId, paddleStatus: status },
      });
    }
    return { applied: true };
  });
}

/** Re-reads a subscription that already belongs to a student and applies its state. */
export async function syncBoundPaddleSubscription(
  subscriptionId: string,
  cfg: PaddleConfig = getPaddleConfig(),
  fetchImpl: FetchLike = fetch
): Promise<{ applied: boolean; reason?: string }> {
  if (!SUB_ID.test(subscriptionId)) return { applied: false, reason: 'bad_subscription' };
  const [row] = await db
    .select({ userId: subscriptions.userId })
    .from(subscriptions)
    .where(and(eq(subscriptions.provider, 'paddle'), eq(subscriptions.externalSubscriptionId, subscriptionId)))
    .limit(1);
  if (!row) return { applied: false, reason: 'not_bound' };
  const sub = await fetchPaddleSubscription(subscriptionId, cfg, fetchImpl);
  return applyPaddleSubscription({ userId: row.userId, sub, cfg });
}

// ---------------------------------------------------------------------------------------------
// Webhook handlers
// ---------------------------------------------------------------------------------------------

/** True when a completed checkout transaction is exactly the subscription order this server opened. */
export function checkSubscriptionCheckoutTransaction(
  tx: Record<string, unknown>,
  payment: Pick<typeof payments.$inferSelect, 'id' | 'externalInvoiceId' | 'specialReference' | 'planId'>,
  productId: string
): { ok: true; subscriptionId: string } | { ok: false; reason: string } {
  if (typeof tx.id !== 'string' || !payment.externalInvoiceId || tx.id !== payment.externalInvoiceId) {
    return { ok: false, reason: 'transaction_mismatch' };
  }
  if (tx.status !== 'completed') return { ok: false, reason: 'not_completed' };
  const custom = asRecord(tx.custom_data);
  if (
    String(custom.satlyprep_payment_id ?? '') !== String(payment.id) ||
    !payment.specialReference ||
    String(custom.satlyprep_reference ?? '') !== payment.specialReference
  ) {
    return { ok: false, reason: 'reference_mismatch' };
  }
  // Paddle's own discounts are never accepted, except the one this server attached when it
  // opened the checkout (named in custom_data, which only the server can set).
  if (tx.discount_id !== null && tx.discount_id !== undefined && tx.discount_id !== '') {
    const attached = String(custom.satlyprep_discount_id ?? '');
    if (!attached || String(tx.discount_id) !== attached) {
      return { ok: false, reason: 'discount_applied' };
    }
  }
  const items = Array.isArray(tx.items) ? tx.items : [];
  if (items.length !== 1) return { ok: false, reason: 'item_mismatch' };
  const item = asRecord(items[0]);
  if (Number(item.quantity) !== 1) return { ok: false, reason: 'quantity_mismatch' };
  const price = asRecord(item.price);
  if (price.product_id !== productId) return { ok: false, reason: 'wrong_product' };
  const key = payment.planId as PaddleSubscriptionPlanKey;
  if (!PADDLE_SUBSCRIPTION_PLAN_KEYS.includes(key) || cycleMonths(asRecord(price.billing_cycle)) !== PADDLE_SUBSCRIPTION_PLANS[key].months) {
    return { ok: false, reason: 'billing_cycle_mismatch' };
  }
  const subscriptionId = String(tx.subscription_id || '');
  if (!SUB_ID.test(subscriptionId)) return { ok: false, reason: 'no_subscription' };
  return { ok: true, subscriptionId };
}

function txTotalCents(tx: Record<string, unknown>): { amountCents: number; currency: string } | null {
  const totals = asRecord(asRecord(tx.details).totals);
  const raw = totals.grand_total ?? totals.total;
  const currency = String(tx.currency_code || totals.currency_code || '').toUpperCase();
  if (!/^\d+$/.test(String(raw ?? '')) || !/^[A-Z]{3}$/.test(currency)) return null;
  return { amountCents: Number(raw), currency };
}

export type PaddleHandlerResult = { httpStatus: number; body: Record<string, unknown> };

/** Our own checkout transaction completed: link the new subscription to the student and give access. */
export async function handleSubscriptionCheckoutCompleted(params: {
  payment: typeof payments.$inferSelect;
  tx: Record<string, unknown>;
  eventId: string;
  event: Record<string, unknown>;
  req?: Request;
  endpoint: string;
  fetchImpl?: FetchLike;
}): Promise<PaddleHandlerResult> {
  const cfg = getPaddleConfig();
  const { payment, tx } = params;
  const check = checkSubscriptionCheckoutTransaction(tx, payment, cfg.productId);
  if (!check.ok) {
    if (check.reason !== 'not_completed') {
      void logSecurityEvent({
        eventType: 'PAYMENT_WEBHOOK_ORDER_BINDING_REJECTED',
        severity: 'alert',
        req: params.req,
        userId: payment.userId,
        endpoint: params.endpoint,
        details: { provider: 'paddle', recurring: true, reason: check.reason, paymentId: payment.id },
      });
    }
    return { httpStatus: 200, body: { received: true, activated: false, reason: check.reason } };
  }
  return bindSubscriptionFromPayment({ ...params, subscriptionId: check.subscriptionId, cfg });
}

async function bindSubscriptionFromPayment(params: {
  payment: typeof payments.$inferSelect;
  tx?: Record<string, unknown>;
  subscriptionId: string;
  eventId: string;
  event: Record<string, unknown>;
  cfg: PaddleConfig;
  req?: Request;
  endpoint: string;
  fetchImpl?: FetchLike;
}): Promise<PaddleHandlerResult> {
  const { payment, cfg } = params;
  const fetchImpl = params.fetchImpl ?? fetch;
  if (payment.status === 'refunded' || payment.status === 'canceled') {
    return { httpStatus: 200, body: { received: true, activated: false, reason: `payment_${payment.status}` } };
  }
  const sub = await fetchPaddleSubscription(params.subscriptionId, cfg, fetchImpl);
  if (payment.userId === null) {
    // The account was deleted before Paddle finished: stop billing a subscription nobody can use.
    await paddleRequest(cfg, `/subscriptions/${encodeURIComponent(params.subscriptionId)}/cancel`, {
      method: 'POST',
      body: { effective_from: 'immediately' },
    }, fetchImpl).catch(() => {});
    return { httpStatus: 200, body: { received: true, activated: false, reason: 'account_deleted' } };
  }

  const result = await applyPaddleSubscription({ userId: payment.userId, sub, cfg, bind: { paymentId: payment.id } });
  if (!result.applied) {
    void logSecurityEvent({
      eventType: 'PAYMENT_WEBHOOK_ORDER_BINDING_REJECTED',
      severity: 'alert',
      req: params.req,
      userId: payment.userId,
      endpoint: params.endpoint,
      details: { provider: 'paddle', recurring: true, reason: result.reason, paymentId: payment.id },
    });
    return { httpStatus: 200, body: { received: true, activated: false, reason: result.reason } };
  }

  const now = new Date();
  const totals = params.tx ? txTotalCents(params.tx) : null;
  const [subRow] = await db.select({ id: subscriptions.id }).from(subscriptions).where(eq(subscriptions.userId, payment.userId)).limit(1);
  await db
    .update(payments)
    .set({
      status: 'succeeded',
      paidAt: payment.paidAt ?? now,
      subscriptionId: subRow?.id ?? null,
      ...(totals ? { amountCents: totals.amountCents, currency: totals.currency } : {}),
      updatedAt: now,
    })
    .where(and(eq(payments.id, payment.id), eq(payments.status, 'pending')));
  if (payment.specialReference) {
    await db
      .update(checkoutOrders)
      .set({ status: 'paid', updatedAt: now })
      .where(and(eq(checkoutOrders.merchantOrderId, payment.specialReference), eq(checkoutOrders.status, 'pending')));
  }
  await db
    .insert(paymentEvents)
    .values({
      eventId: `paddle:${params.eventId}`,
      paymentId: payment.id,
      eventType: `paddle.${String(params.event.event_type || 'event')}`,
      payload: redactWebhookPayloadForStorage(params.event),
    })
    .onConflictDoNothing({ target: paymentEvents.eventId });
  if (payment.status === 'pending') {
    void logSecurityEvent({
      eventType: 'PAYMENT_ACTIVATED',
      severity: 'info',
      req: params.req,
      userId: payment.userId,
      endpoint: params.endpoint,
      details: { provider: 'paddle', recurring: true, paymentId: payment.id, subscriptionId: params.subscriptionId },
    });
  }
  return { httpStatus: 200, body: { received: true, activated: true } };
}

/** A renewal charge (or any later charge) on a subscription that already belongs to a student. */
export async function handlePaddleRenewalTransaction(params: {
  tx: Record<string, unknown>;
  eventId: string;
  event: Record<string, unknown>;
  req?: Request;
  endpoint: string;
  fetchImpl?: FetchLike;
}): Promise<PaddleHandlerResult> {
  const cfg = getPaddleConfig();
  const { tx } = params;
  const transactionId = String(tx.id || '');
  const subscriptionId = String(tx.subscription_id || '');
  if (!TXN_ID.test(transactionId) || !SUB_ID.test(subscriptionId)) {
    return { httpStatus: 200, body: { received: true, ignored: true, reason: 'unmatched_transaction' } };
  }
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.provider, 'paddle'), eq(subscriptions.externalSubscriptionId, subscriptionId)))
    .limit(1);
  if (!row) {
    void logSecurityEvent({
      eventType: 'PAYMENT_WEBHOOK_ORDER_BINDING_REJECTED',
      severity: 'warning',
      req: params.req,
      endpoint: params.endpoint,
      details: { provider: 'paddle', reason: 'unbound_subscription', eventId: params.eventId },
    });
    return { httpStatus: 200, body: { received: true, ignored: true, reason: 'unbound_subscription' } };
  }

  const totals = txTotalCents(tx);
  const now = new Date();
  // The reference is unique, so a repeated webhook can't record the same charge twice.
  await db
    .insert(payments)
    .values({
      userId: row.userId,
      subscriptionId: row.id,
      planId: row.planId,
      billingType: 'recurring',
      amountCents: totals?.amountCents ?? 0,
      currency: totals?.currency ?? 'USD',
      status: 'succeeded',
      paymentMethod: 'paddle',
      description: `SatlyPrep Pro renewal (${row.planId || 'plan'})`,
      externalInvoiceId: transactionId,
      specialReference: `satlypr-${transactionId}`,
      paidAt: now,
    })
    .onConflictDoNothing({ target: payments.specialReference });

  const result = await syncBoundPaddleSubscription(subscriptionId, cfg, params.fetchImpl ?? fetch);
  await db
    .insert(paymentEvents)
    .values({
      eventId: `paddle:${params.eventId}`,
      subscriptionId: row.id,
      eventType: 'paddle.transaction.completed',
      payload: redactWebhookPayloadForStorage(params.event),
    })
    .onConflictDoNothing({ target: paymentEvents.eventId });
  return { httpStatus: 200, body: { received: true, renewed: result.applied } };
}

export const PADDLE_SUBSCRIPTION_EVENTS = new Set([
  'subscription.created',
  'subscription.activated',
  'subscription.trialing',
  'subscription.updated',
  'subscription.past_due',
  'subscription.paused',
  'subscription.resumed',
  'subscription.canceled',
]);

/** subscription.* webhooks: link (created, from our own transaction) or re-read and apply. */
export async function handlePaddleSubscriptionEvent(params: {
  eventType: string;
  eventId: string;
  data: Record<string, unknown>;
  event: Record<string, unknown>;
  req?: Request;
  endpoint: string;
  fetchImpl?: FetchLike;
}): Promise<PaddleHandlerResult> {
  const cfg = getPaddleConfig();
  const fetchImpl = params.fetchImpl ?? fetch;
  const subscriptionId = String(params.data.id || '');
  if (!SUB_ID.test(subscriptionId)) {
    return { httpStatus: 400, body: { error: 'Invalid Paddle webhook payload.' } };
  }
  const [seen] = await db
    .select({ id: paymentEvents.id })
    .from(paymentEvents)
    .where(eq(paymentEvents.eventId, `paddle:${params.eventId}`))
    .limit(1);
  if (seen) return { httpStatus: 200, body: { received: true, duplicate: true } };

  let result = await syncBoundPaddleSubscription(subscriptionId, cfg, fetchImpl);
  if (!result.applied && result.reason === 'not_bound') {
    // Not linked yet: only the transaction this server created for a student can link it.
    const transactionId = String(params.data.transaction_id || '');
    const [payment] = TXN_ID.test(transactionId)
      ? await db
          .select()
          .from(payments)
          .where(
            and(
              eq(payments.externalInvoiceId, transactionId),
              eq(payments.paymentMethod, 'paddle'),
              eq(payments.billingType, 'recurring')
            )
          )
          .orderBy(desc(payments.id))
          .limit(1)
      : [];
    if (!payment) {
      void logSecurityEvent({
        eventType: 'PAYMENT_WEBHOOK_ORDER_BINDING_REJECTED',
        severity: 'warning',
        req: params.req,
        endpoint: params.endpoint,
        details: { provider: 'paddle', reason: 'unbound_subscription', eventType: params.eventType, eventId: params.eventId },
      });
      return { httpStatus: 200, body: { received: true, ignored: true, reason: 'unbound_subscription' } };
    }
    // The transaction itself must still be ours and completed before access is given.
    const txData = await paddleRequest(cfg, `/transactions/${encodeURIComponent(transactionId)}`, {}, fetchImpl);
    const tx = asRecord(txData.data);
    const check = checkSubscriptionCheckoutTransaction(tx, payment, cfg.productId);
    if (!check.ok || check.subscriptionId !== subscriptionId) {
      return { httpStatus: 200, body: { received: true, activated: false, reason: check.ok ? 'subscription_mismatch' : check.reason } };
    }
    return bindSubscriptionFromPayment({
      payment,
      tx,
      subscriptionId,
      eventId: params.eventId,
      event: params.event,
      cfg,
      req: params.req,
      endpoint: params.endpoint,
      fetchImpl,
    });
  }

  if (result.applied) {
    const [row] = await db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(eq(subscriptions.externalSubscriptionId, subscriptionId))
      .limit(1);
    await db
      .insert(paymentEvents)
      .values({
        eventId: `paddle:${params.eventId}`,
        subscriptionId: row?.id ?? null,
        eventType: `paddle.${params.eventType}`,
        payload: redactWebhookPayloadForStorage(params.event),
      })
      .onConflictDoNothing({ target: paymentEvents.eventId });
  } else {
    result = { applied: false, reason: result.reason };
  }
  return { httpStatus: 200, body: { received: true, applied: result.applied, ...(result.reason ? { reason: result.reason } : {}) } };
}

// ---------------------------------------------------------------------------------------------
// Managing a plan (cancel, keep, billing portal)
// ---------------------------------------------------------------------------------------------

type ManageResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string; code?: string };

async function getManagedRow(userId: number) {
  const [row] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1);
  if (!row || row.provider !== 'paddle' || row.billingType !== 'recurring' || !row.externalSubscriptionId) return null;
  if (!SUB_ID.test(row.externalSubscriptionId)) return null;
  return row;
}

function manageError(err: unknown): { ok: false; status: number; error: string; code?: string } {
  if (err instanceof PaddleApiError) return { ok: false, status: err.status, error: err.message, code: err.code };
  throw err;
}

/** Stops future renewals; Pro stays on until the end of the period already paid for (or the trial). */
export async function cancelPaddleSubscriptionForUser(
  userId: number,
  fetchImpl: FetchLike = fetch
): Promise<ManageResult<{ alreadyScheduled: boolean }>> {
  const cfg = getPaddleConfig();
  const row = await getManagedRow(userId);
  if (!row || !cfg.enabled) return { ok: false, status: 400, error: 'No auto-renewing plan to cancel.', code: 'NO_PADDLE_SUBSCRIPTION' };
  if (row.cancelAtPeriodEnd && !row.autoRenew) return { ok: true, value: { alreadyScheduled: true } };
  try {
    const data = await paddleRequest(
      cfg,
      `/subscriptions/${encodeURIComponent(row.externalSubscriptionId!)}/cancel`,
      { method: 'POST', body: { effective_from: 'next_billing_period' } },
      fetchImpl
    );
    await applyPaddleSubscription({ userId, sub: asRecord(data.data) as PaddleSubscriptionLike, cfg });
    return { ok: true, value: { alreadyScheduled: false } };
  } catch (err) {
    return manageError(err);
  }
}

/** Undoes a scheduled cancel, so the plan renews again. */
export async function resumePaddleSubscriptionForUser(
  userId: number,
  fetchImpl: FetchLike = fetch
): Promise<ManageResult<{ resumed: boolean }>> {
  const cfg = getPaddleConfig();
  const row = await getManagedRow(userId);
  if (!row || !cfg.enabled || row.plan !== 'premium') {
    return { ok: false, status: 400, error: 'No auto-renewing plan to keep.', code: 'NO_PADDLE_SUBSCRIPTION' };
  }
  if (!row.cancelAtPeriodEnd) return { ok: true, value: { resumed: false } };
  try {
    const data = await paddleRequest(
      cfg,
      `/subscriptions/${encodeURIComponent(row.externalSubscriptionId!)}`,
      { method: 'PATCH', body: { scheduled_change: null } },
      fetchImpl
    );
    await applyPaddleSubscription({ userId, sub: asRecord(data.data) as PaddleSubscriptionLike, cfg });
    return { ok: true, value: { resumed: true } };
  } catch (err) {
    return manageError(err);
  }
}

/** Only links that really point at Paddle are handed to the browser. */
export function isPaddlePortalUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 2048) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && (u.hostname === 'paddle.com' || u.hostname.endsWith('.paddle.com')) && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** A one-time link to Paddle's customer portal (payment method, invoices, cancel). */
export async function createPaddlePortalLinkForUser(
  userId: number,
  fetchImpl: FetchLike = fetch
): Promise<ManageResult<{ url: string }>> {
  const cfg = getPaddleConfig();
  const row = await getManagedRow(userId);
  if (!row || !cfg.enabled || !row.externalCustomerId || !CTM_ID.test(row.externalCustomerId)) {
    return { ok: false, status: 400, error: 'No auto-renewing plan to manage.', code: 'NO_PADDLE_SUBSCRIPTION' };
  }
  try {
    const data = await paddleRequest(
      cfg,
      `/customers/${encodeURIComponent(row.externalCustomerId)}/portal-sessions`,
      { method: 'POST', body: { subscription_ids: [row.externalSubscriptionId] } },
      fetchImpl
    );
    const urls = asRecord(asRecord(data.data).urls);
    const overview = asRecord(urls.general).overview;
    if (!isPaddlePortalUrl(overview)) throw new PaddleApiError(PADDLE_UNAVAILABLE_MESSAGE, 502, 'PADDLE_BAD_RESPONSE');
    return { ok: true, value: { url: overview } };
  } catch (err) {
    return manageError(err);
  }
}

/** Account deletion (and refunds): stop the Paddle subscription right away. Best effort. */
export async function cancelPaddleSubscriptionImmediately(
  userId: number,
  fetchImpl: FetchLike = fetch
): Promise<boolean> {
  const cfg = getPaddleConfig();
  if (!cfg.enabled) return false;
  const row = await getManagedRow(userId);
  if (!row || row.status === 'canceled') return false;
  try {
    await paddleRequest(
      cfg,
      `/subscriptions/${encodeURIComponent(row.externalSubscriptionId!)}/cancel`,
      { method: 'POST', body: { effective_from: 'immediately' } },
      fetchImpl
    );
    return true;
  } catch (err) {
    console.error('[PADDLE] Could not cancel a subscription right away:', err instanceof Error ? err.message : err);
    return false;
  }
}
