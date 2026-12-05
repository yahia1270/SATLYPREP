import crypto from 'crypto';
import type { Request } from 'express';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  checkoutOrders,
  discountCodes,
  discountRedemptions,
  paymentEvents,
  payments,
  subscriptionHistory,
  subscriptions,
  users,
} from '../../db/schema.ts';
import { resolveSubscriptionPlan, type ResolvedSubscriptionPlan } from '../../lib/subscriptionPlans.ts';
import {
  finalizeDiscountForPaidOrder,
  releaseOrderReservation,
  type DiscountFinalizeOutcome,
} from '../helpers/discounts.ts';
import { logSecurityEvent, monitorEmitter } from '../helpers/securityAudit.ts';
import { checkRepeatedPaymentFailures } from '../helpers/securityMonitor.ts';

export const REQUIRED_PAYMOB_ENV_VARS = [
  'PAYMOB_API_KEY',
  'PAYMOB_PUBLIC_KEY',
  'PAYMOB_SECRET_KEY',
  'PAYMOB_HMAC_SECRET',
  'PAYMOB_INTEGRATION_ID',
  'PAYMOB_BASE_URL',
] as const;

export interface PaymobEnvValidationResult {
  configured: boolean;
  unifiedCheckoutConfigured: boolean;
  recurringConfigured: boolean;
  legacyConfigured: boolean;
  hmacConfigured: boolean;
  missingVars: string[];
  warnings: string[];
  baseUrl: string;
  integrationId: number | null;
  subscriptionIntegrationId: number | null;
  iframeId: string | null;
  currency: string;
  gracePeriodDays: number;
}

function normalizePaymobBaseUrl(raw?: string | null): { url: string; valid: boolean } {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { url: 'https://accept.paymob.com', valid: false };
  }
  try {
    const parsed = new URL(trimmed);
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      return { url: 'https://accept.paymob.com', valid: false };
    }
    return { url: parsed.origin, valid: true };
  } catch {
    return { url: 'https://accept.paymob.com', valid: false };
  }
}

export function validatePaymobEnv(opts: { strict?: boolean; log?: boolean } = {}): PaymobEnvValidationResult {
  const missingVars: string[] = [];
  const warnings: string[] = [];

  for (const key of REQUIRED_PAYMOB_ENV_VARS) {
    if (!process.env[key] || !process.env[key]!.trim()) {
      missingVars.push(key);
    }
  }

  const baseCheck = normalizePaymobBaseUrl(process.env.PAYMOB_BASE_URL);
  if (process.env.PAYMOB_BASE_URL?.trim() && !baseCheck.valid) {
    warnings.push('PAYMOB_BASE_URL must be a valid HTTPS origin (e.g. https://accept.paymob.com).');
  }

  const rawIntId = process.env.PAYMOB_INTEGRATION_ID?.trim();
  const parsedIntId = rawIntId ? Number(rawIntId) : NaN;
  const integrationId =
    Number.isInteger(parsedIntId) && parsedIntId > 0 ? parsedIntId : null;
  if (rawIntId && !integrationId) {
    warnings.push('PAYMOB_INTEGRATION_ID must be a positive integer.');
  }

  const rawSubIntId = process.env.PAYMOB_SUBSCRIPTION_INTEGRATION_ID?.trim();
  const parsedSubIntId = rawSubIntId ? Number(rawSubIntId) : NaN;
  const subscriptionIntegrationId =
    Number.isInteger(parsedSubIntId) && parsedSubIntId > 0
      ? parsedSubIntId
      : integrationId;
  if (rawSubIntId && (!Number.isInteger(parsedSubIntId) || parsedSubIntId <= 0)) {
    warnings.push('PAYMOB_SUBSCRIPTION_INTEGRATION_ID must be a positive integer.');
  }

  const apiKey = process.env.PAYMOB_API_KEY?.trim() || '';
  const publicKey = process.env.PAYMOB_PUBLIC_KEY?.trim() || '';
  const secretKey = process.env.PAYMOB_SECRET_KEY?.trim() || '';
  const hmacSecret = process.env.PAYMOB_HMAC_SECRET?.trim() || '';
  const iframeId = process.env.PAYMOB_IFRAME_ID?.trim() || null;

  const secretMode = secretKey.includes('_live_') ? 'Live' : secretKey.includes('_test_') ? 'Test' : null;
  const publicMode = publicKey.includes('_live_') ? 'Live' : publicKey.includes('_test_') ? 'Test' : null;
  if (secretMode && publicMode && secretMode !== publicMode) {
    warnings.push(
      `Paymob mode mismatch: PAYMOB_SECRET_KEY is in ${secretMode} mode, but PAYMOB_PUBLIC_KEY is in ${publicMode} mode. Both keys and PAYMOB_INTEGRATION_ID must be from the same mode (either all Test or all Live).`
    );
  }

  const hmacConfigured = Boolean(hmacSecret);
  const unifiedCheckoutConfigured = Boolean(
    publicKey && secretKey && hmacSecret && integrationId && baseCheck.valid
  );
  const recurringConfigured = Boolean(
    unifiedCheckoutConfigured && apiKey && subscriptionIntegrationId
  );
  const legacyConfigured = Boolean(apiKey && integrationId && iframeId && hmacSecret);
  const configured = unifiedCheckoutConfigured || legacyConfigured;

  const currency = (process.env.PAYMOB_CURRENCY || 'EGP').trim().toUpperCase() || 'EGP';
  const rawGrace = Number(process.env.PAYMOB_GRACE_PERIOD_DAYS);
  const gracePeriodDays =
    Number.isInteger(rawGrace) && rawGrace >= 0 && rawGrace <= 30 ? rawGrace : 3;

  const result: PaymobEnvValidationResult = {
    configured,
    unifiedCheckoutConfigured,
    recurringConfigured,
    legacyConfigured,
    hmacConfigured,
    missingVars,
    warnings,
    baseUrl: baseCheck.url,
    integrationId,
    subscriptionIntegrationId,
    iframeId,
    currency,
    gracePeriodDays,
  };

  if (opts.log) {
    if (missingVars.length === 0 && warnings.length === 0) {
      console.info(
        `[PAYMOB] Credentials validated (baseUrl=${result.baseUrl}, unifiedCheckout=ready, recurring=ready, currency=${result.currency})`
      );
    } else {
      console.warn(
        `[PAYMOB] Startup env check: missing=[${missingVars.join(', ')}] warnings=[${warnings.join(
          '; '
        )}] (unifiedCheckout=${unifiedCheckoutConfigured}, legacy=${legacyConfigured})`
      );
    }
  }

  if (opts.strict && (missingVars.length > 0 || warnings.length > 0)) {
    throw new Error(
      `Paymob startup validation failed. Missing: ${missingVars.join(', ')}. Warnings: ${warnings.join('; ')}`
    );
  }

  return result;
}

export function isPaymobConfigured(): boolean {
  return validatePaymobEnv().configured;
}

export function isPaymobRecurringConfigured(): boolean {
  return validatePaymobEnv().recurringConfigured;
}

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

/**
 * Computes Paymob's canonical 20-field concatenation string for Transaction Processed webhooks.
 */
export function getPaymobTransactionHmacString(obj: Record<string, unknown>): string {
  const order = (obj.order && typeof obj.order === 'object' ? obj.order : {}) as Record<
    string,
    unknown
  >;
  const sourceData = (
    obj.source_data && typeof obj.source_data === 'object' ? obj.source_data : {}
  ) as Record<string, unknown>;

  const fields: unknown[] = [
    obj.amount_cents,
    obj.created_at,
    obj.currency,
    obj.error_occured,
    obj.has_parent_transaction,
    obj.id,
    obj.integration_id,
    obj.is_3d_secure,
    obj.is_auth,
    obj.is_capture,
    obj.is_refunded,
    obj.is_standalone_payment,
    obj.is_voided,
    order.id,
    obj.owner,
    obj.pending,
    sourceData.pan,
    sourceData.sub_type,
    sourceData.type,
    obj.success,
  ];

  return fields.map((v) => (v === null || v === undefined ? '' : String(v))).join('');
}

function timingSafeEqualHex(expectedHex: string, incomingHex: string): boolean {
  const expected = expectedHex.trim().toLowerCase();
  const incoming = incomingHex.trim().toLowerCase();
  if (!expected || !incoming || expected.length !== incoming.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(incoming, 'utf8'));
}

export function verifyPaymobTransactionHmac(
  obj: Record<string, unknown>,
  incomingHmac: string,
  secret: string
): boolean {
  if (!incomingHmac || !secret) return false;
  const computed = crypto
    .createHmac('sha512', secret)
    .update(getPaymobTransactionHmacString(obj))
    .digest('hex');
  return timingSafeEqualHex(computed, incomingHmac);
}

/**
 * Verifies Paymob Subscription Module webhooks using `{trigger_type}for{subscription_data.id}` (HMAC-SHA512).
 */
export function verifyPaymobSubscriptionHmac(
  triggerType: string,
  subscriptionId: string | number,
  incomingHmac: string,
  secret: string
): boolean {
  if (!triggerType || !subscriptionId || !incomingHmac || !secret) return false;
  const message = `${triggerType}for${String(subscriptionId)}`;
  const computed = crypto.createHmac('sha512', secret).update(message).digest('hex');
  return timingSafeEqualHex(computed, incomingHmac);
}

export class PaymobApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 502, code = 'PAYMOB_API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function getPaymobAuthToken(env = validatePaymobEnv()): Promise<string> {
  const apiKey = process.env.PAYMOB_API_KEY?.trim();
  if (!apiKey) {
    throw new PaymobApiError(
      'PAYMOB_API_KEY is required for this Paymob API operation.',
      503,
      'PAYMOB_NOT_CONFIGURED'
    );
  }

  const resp = await fetch(`${env.baseUrl}/api/auth/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    token?: string;
    detail?: string;
    message?: string;
  };
  if (!resp.ok || !data.token) {
    throw new PaymobApiError(
      data.detail || data.message || 'Paymob API authentication failed.',
      resp.status >= 400 && resp.status < 500 ? 502 : 502,
      'PAYMOB_AUTH_FAILED'
    );
  }
  return data.token;
}

interface PaymobPlanRecord {
  id: number;
  name?: string;
  amount_cents?: number;
  frequency?: number;
  is_active?: boolean;
  is_live?: boolean;
  integration?: number;
  webhook_url?: string;
}

export async function ensurePaymobSubscriptionPlan(params: {
  plan: ResolvedSubscriptionPlan;
  amountCents: number;
  currency: string;
  webhookUrl: string;
}): Promise<{ paymobPlanId: string; frequencyDays: number }> {
  const env = validatePaymobEnv();
  const integrationId = env.subscriptionIntegrationId || env.integrationId;
  if (!integrationId) {
    throw new PaymobApiError(
      'PAYMOB_INTEGRATION_ID (or PAYMOB_SUBSCRIPTION_INTEGRATION_ID) is required for recurring plans.',
      503,
      'PAYMOB_NOT_CONFIGURED'
    );
  }

  const frequencyDays = params.plan.paymobFrequencyDays || (params.plan.durationDays >= 360 ? 360 : 30);
  const authToken = await getPaymobAuthToken(env);

  const planName = `SatlyPrep ${params.plan.key} ${params.amountCents} ${params.currency}`;

  // Attempt to reuse an existing matching Paymob Subscription Plan
  try {
    const listResp = await fetch(`${env.baseUrl}/api/acceptance/subscription-plans`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
    });
    if (listResp.ok) {
      const listJson = (await listResp.json().catch(() => ({}))) as
        | PaymobPlanRecord[]
        | { results?: PaymobPlanRecord[] };
      const records = Array.isArray(listJson)
        ? listJson
        : Array.isArray(listJson?.results)
        ? listJson.results
        : [];
      const matching = records.find(
        (r) =>
          r &&
          Number(r.amount_cents) === params.amountCents &&
          Number(r.frequency) === frequencyDays &&
          r.is_active !== false &&
          (!r.integration || Number(r.integration) === integrationId) &&
          (!r.webhook_url || r.webhook_url === params.webhookUrl)
      );
      if (matching?.id) {
        return { paymobPlanId: String(matching.id), frequencyDays };
      }
    }
  } catch {
    // Non-fatal: proceed to create subscription plan
  }

  const createPayload = {
    frequency: frequencyDays,
    name: planName,
    amount_cents: params.amountCents,
    currency: params.currency,
    integration: integrationId,
    webhook_url: params.webhookUrl,
    reminder_days: 3,
    retrial_days: Math.max(1, env.gracePeriodDays),
    plan_type: 'rent',
    use_transaction_amount: false,
    is_live: true,
  };

  const createResp = await fetch(`${env.baseUrl}/api/acceptance/subscription-plans`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(createPayload),
  });

  const createData = (await createResp.json().catch(() => ({}))) as {
    id?: number;
    detail?: string;
    message?: string;
    error?: string;
  };

  if (!createResp.ok || !createData.id) {
    const detail =
      createData.detail ||
      createData.message ||
      createData.error ||
      `Paymob returned HTTP ${createResp.status}`;
    const isPermissionError =
      createResp.status === 401 ||
      createResp.status === 403 ||
      /moto|subscription|permission|enable/i.test(detail);
    throw new PaymobApiError(
      isPermissionError
        ? `Paymob recurring subscription plan setup requires the Paymob Subscriptions Module & MOTO integration enabled on your merchant account (${detail}).`
        : `Failed to initialize Paymob recurring subscription plan: ${detail}`,
      isPermissionError ? 502 : 502,
      isPermissionError ? 'PAYMOB_RECURRING_NOT_ENABLED' : 'PAYMOB_SUBSCRIPTION_PLAN_FAILED'
    );
  }

  return { paymobPlanId: String(createData.id), frequencyDays };
}

export async function createPaymobUnifiedIntention(params: {
  amountCents: number;
  currency: string;
  itemName: string;
  itemDescription: string;
  userEmail: string;
  userDisplayName: string;
  specialReference: string;
  notificationUrl: string;
  redirectionUrl: string;
  billingType: 'one_time' | 'recurring';
  subscriptionPlanId?: string;
  extras?: Record<string, unknown>;
}): Promise<{
  intentionId: string;
  clientSecret: string;
  paymobOrderId: string | null;
  checkoutUrl: string;
}> {
  const env = validatePaymobEnv();
  const secretKey = process.env.PAYMOB_SECRET_KEY?.trim();
  const publicKey = process.env.PAYMOB_PUBLIC_KEY?.trim();

  if (!secretKey || !publicKey) {
    throw new PaymobApiError(
      'PAYMOB_SECRET_KEY and PAYMOB_PUBLIC_KEY are required for Unified Checkout.',
      503,
      'PAYMOB_NOT_CONFIGURED'
    );
  }

  const integrationId =
    params.billingType === 'recurring'
      ? env.subscriptionIntegrationId || env.integrationId
      : env.integrationId;

  if (!integrationId) {
    throw new PaymobApiError(
      'PAYMOB_INTEGRATION_ID is required to create a Paymob payment intention.',
      503,
      'PAYMOB_NOT_CONFIGURED'
    );
  }

  const nameParts = (params.userDisplayName || 'SatlyPrep Student').trim().split(/\s+/);
  const firstName = (nameParts[0] || 'SatlyPrep').slice(0, 40);
  const lastName = (nameParts.slice(1).join(' ') || 'Student').slice(0, 40);

  const intentionBody: Record<string, unknown> = {
    amount: params.amountCents,
    currency: params.currency,
    payment_methods: [integrationId],
    items: [
      {
        name: params.itemName.slice(0, 100),
        amount: params.amountCents,
        description: params.itemDescription.slice(0, 200),
        quantity: 1,
      },
    ],
    billing_data: {
      apartment: 'NA',
      first_name: firstName,
      last_name: lastName,
      street: 'NA',
      building: 'NA',
      phone_number: '+201000000000',
      city: 'NA',
      country: 'EG',
      email: params.userEmail,
      floor: 'NA',
      state: 'NA',
    },
    customer: {
      first_name: firstName,
      last_name: lastName,
      email: params.userEmail,
    },
    special_reference: params.specialReference,
    notification_url: params.notificationUrl,
    redirection_url: params.redirectionUrl,
  };

  if (params.extras) {
    intentionBody.extras = params.extras;
  }

  if (params.billingType === 'recurring' && params.subscriptionPlanId) {
    const numericPlanId = Number(params.subscriptionPlanId);
    intentionBody.subscription_plan_id = Number.isInteger(numericPlanId)
      ? numericPlanId
      : params.subscriptionPlanId;
  }

  const resp = await fetch(`${env.baseUrl}/v1/intention/`, {
    method: 'POST',
    headers: {
      Authorization: `Token ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(intentionBody),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    id?: string;
    client_secret?: string;
    intention_order_id?: number | string;
    payment_keys?: Array<{ order_id?: number | string }>;
    detail?: string;
    message?: string;
    error?: string;
  };

  if (!resp.ok || !data.client_secret) {
    const detail =
      data.detail ||
      data.message ||
      data.error ||
      `Paymob Intention API failed (HTTP ${resp.status})`;

    if (/integration/i.test(String(detail)) && /(not exist|invalid|not found|unknown)/i.test(String(detail))) {
      const secretMode = secretKey.includes('_live_') ? 'Live' : secretKey.includes('_test_') ? 'Test' : 'current';
      const publicMode = publicKey.includes('_live_') ? 'Live' : publicKey.includes('_test_') ? 'Test' : 'current';
      let message = `Paymob rejected Integration ID ${integrationId}: integration does not exist under your Secret Key (${secretMode} mode).`;
      if (secretMode !== 'current' && publicMode !== 'current' && secretMode !== publicMode) {
        message += ` Notice: your Secret Key is in ${secretMode} mode, but your Public Key is in ${publicMode} mode.`;
      }
      message += ` In Paymob Dashboard → Developers → Payment Integrations, switch to ${secretMode} mode and copy the numeric ID of your active Online Card integration into PAYMOB_INTEGRATION_ID.`;
      console.error(
        `[PAYMOB] Integration ID ${integrationId} was rejected by ${env.baseUrl}: "${detail}". ` +
          `Set ${params.billingType === 'recurring' ? 'PAYMOB_SUBSCRIPTION_INTEGRATION_ID' : 'PAYMOB_INTEGRATION_ID'} ` +
          `to the numeric ID of an ONLINE CARD integration from the same Paymob account and mode ` +
          `(${secretMode}) as PAYMOB_SECRET_KEY / PAYMOB_PUBLIC_KEY (Paymob Dashboard → Developers → Payment Integrations).`
      );
      throw new PaymobApiError(
        message,
        400,
        'PAYMOB_INTEGRATION_INVALID'
      );
    }

    throw new PaymobApiError(detail, 502, 'PAYMOB_INTENTION_FAILED');
  }

  const paymobOrderIdRaw =
    data.intention_order_id ?? data.payment_keys?.[0]?.order_id ?? null;

  const checkoutUrl = `${env.baseUrl}/unifiedcheckout/?publicKey=${encodeURIComponent(
    publicKey
  )}&clientSecret=${encodeURIComponent(data.client_secret)}`;

  return {
    intentionId: String(data.id || ''),
    clientSecret: data.client_secret,
    paymobOrderId: paymobOrderIdRaw !== null && paymobOrderIdRaw !== undefined ? String(paymobOrderIdRaw) : null,
    checkoutUrl,
  };
}

export async function cancelPaymobRemoteSubscription(
  paymobSubscriptionId: string
): Promise<{ ok: boolean; status?: string; detail?: string }> {
  const env = validatePaymobEnv();
  const authToken = await getPaymobAuthToken(env);

  const resp = await fetch(
    `${env.baseUrl}/api/acceptance/subscriptions/${encodeURIComponent(paymobSubscriptionId)}/cancel`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
    }
  );
  const data = (await resp.json().catch(() => ({}))) as {
    state?: string;
    status?: string;
    detail?: string;
    message?: string;
  };

  if (!resp.ok) {
    return {
      ok: false,
      detail: data.detail || data.message || `Paymob HTTP ${resp.status}`,
    };
  }

  return {
    ok: true,
    status: String(data.state || data.status || 'canceled'),
  };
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
  return Math.max(1, Math.round(Number(process.env.PAYMOB_PREMIUM_DAYS) || 30));
}

function parseBoolFlag(val: unknown): boolean {
  return val === true || val === 'true' || val === 1 || val === '1';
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
async function lockUserSubscription(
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

export async function processPaymobWebhook(params: {
  body: Record<string, unknown>;
  queryHmac?: string;
  req?: Request;
  endpoint: string;
}): Promise<WebhookProcessResult> {
  const env = validatePaymobEnv();
  const hmacSecret = process.env.PAYMOB_HMAC_SECRET?.trim() || '';
  if (!hmacSecret) {
    return {
      httpStatus: 503,
      body: { error: 'Paymob HMAC secret is not configured.' },
    };
  }

  const rawBody = params.body || {};

  // Case A: Paymob Subscription Module Webhook (`subscription_data` + `trigger_type`)
  if (
    rawBody.subscription_data &&
    typeof rawBody.subscription_data === 'object' &&
    typeof rawBody.trigger_type === 'string'
  ) {
    return handleSubscriptionModuleWebhook({
      rawBody,
      queryHmac: params.queryHmac,
      hmacSecret,
      gracePeriodDays: env.gracePeriodDays,
      req: params.req,
      endpoint: params.endpoint,
    });
  }

  // Case B: Paymob Transaction Processed Webhook (`obj`)
  const obj = rawBody.obj;
  const incomingHmac = String(params.queryHmac || rawBody.hmac || '');
  if (!obj || typeof obj !== 'object') {
    return {
      httpStatus: 400,
      body: { error: 'Invalid Paymob webhook payload.' },
    };
  }

  const tx = obj as Record<string, unknown>;
  if (!verifyPaymobTransactionHmac(tx, incomingHmac, hmacSecret)) {
    void logSecurityEvent({
      eventType: 'PAYMENT_WEBHOOK_INVALID_SIGNATURE',
      severity: 'alert',
      req: params.req,
      endpoint: params.endpoint,
      details: { hasHmac: Boolean(incomingHmac), webhookKind: 'transaction' },
    });
    return {
      httpStatus: 403,
      body: { error: 'Invalid Paymob HMAC signature.' },
    };
  }

  const allowedIntegrationIds = new Set<number>(
    [env.integrationId, env.subscriptionIntegrationId].filter(
      (id): id is number => typeof id === 'number' && id > 0
    )
  );
  // integration_id is covered by the HMAC: require it and require it to be ours (fail closed).
  if (
    allowedIntegrationIds.size === 0 ||
    tx.integration_id === undefined ||
    tx.integration_id === null ||
    !allowedIntegrationIds.has(Number(tx.integration_id))
  ) {
    void logSecurityEvent({
      eventType: 'PAYMENT_WEBHOOK_INTEGRATION_MISMATCH',
      severity: 'alert',
      req: params.req,
      endpoint: params.endpoint,
      details: { receivedIntegrationId: tx.integration_id },
    });
    return {
      httpStatus: 403,
      body: { error: 'Unrecognized Paymob integration ID.' },
    };
  }

  const success = parseBoolFlag(tx.success);
  const pending = parseBoolFlag(tx.pending);
  const errorOccured = parseBoolFlag(tx.error_occured);
  const isVoided = parseBoolFlag(tx.is_voided);
  const isRefunded = parseBoolFlag(tx.is_refunded);
  const txId = tx.id !== undefined && tx.id !== null ? String(tx.id).trim() : '';
  const parentTxId =
    tx.parent_transaction !== undefined && tx.parent_transaction !== null
      ? String(tx.parent_transaction).trim()
      : '';

  const orderObj =
    tx.order && typeof tx.order === 'object' ? (tx.order as Record<string, unknown>) : {};
  const merchantOrderId = String(
    orderObj.merchant_order_id || tx.special_reference || ''
  ).trim();
  const paymobOrderId = orderObj.id !== undefined && orderObj.id !== null ? String(orderObj.id).trim() : '';

  const paymentKioskOrSource =
    tx.source_data && typeof tx.source_data === 'object'
      ? (tx.source_data as Record<string, unknown>)
      : {};
  const paymentMethodLabel = String(
    paymentKioskOrSource.type || paymentKioskOrSource.sub_type || 'paymob'
  )
    .trim()
    .toLowerCase();

  // subscription_id / subscription_plan_id / payment_key_claims are NOT covered by the HMAC and are
  // deliberately ignored; subscription metadata comes only from our own records.

  // Bind the transaction to the server-created order using ONLY the HMAC-covered `order.id`.
  // merchant_order_id / special_reference / subscription_id are NOT covered by Paymob's HMAC and
  // are used solely as a consistency cross-check, never to choose which order or user to credit.
  const [matchedPayment] = paymobOrderId
    ? await db.select().from(payments).where(eq(payments.paymobOrderId, paymobOrderId)).limit(1)
    : [];
  const [checkoutOrder] = paymobOrderId
    ? await db
        .select()
        .from(checkoutOrders)
        .where(eq(checkoutOrders.paymobOrderId, paymobOrderId))
        .limit(1)
    : [];

  const bindingProblem = !matchedPayment && !checkoutOrder
    ? 'unmatched_order'
    : matchedPayment &&
      checkoutOrder &&
      (checkoutOrder.merchantOrderId !== matchedPayment.specialReference ||
        checkoutOrder.userId !== matchedPayment.userId)
    ? 'inconsistent_local_records'
    : merchantOrderId &&
      merchantOrderId !== (matchedPayment?.specialReference ?? checkoutOrder?.merchantOrderId)
    ? 'reference_mismatch'
    : null;

  if (bindingProblem) {
    void logSecurityEvent({
      eventType: 'PAYMENT_WEBHOOK_ORDER_BINDING_REJECTED',
      severity: 'alert',
      req: params.req,
      userId: matchedPayment?.userId ?? checkoutOrder?.userId ?? null,
      endpoint: params.endpoint,
      details: {
        reason: bindingProblem,
        paymobOrderId: paymobOrderId || null,
        merchantOrderId: merchantOrderId || null,
        txId: txId || null,
        success,
        isRefunded,
        isVoided,
      },
    });
    // 200 so Paymob does not retry forever; nothing is changed. Legit orders whose order id was not
    // stored at checkout are still finalized by the authenticated server-side reconcile flow.
    return {
      httpStatus: 200,
      body: { received: true, activated: false, ignored: true, reason: bindingProblem },
    };
  }

  // The only user this transaction can ever affect.
  const boundUserId: number | null = matchedPayment?.userId ?? checkoutOrder?.userId ?? null;
  // Subscription id comes from our own records, never from the unsigned payload.
  const boundSubscriptionId = matchedPayment?.paymobSubscriptionId || '';
  // Server-created reference of the bound order (used for discount redemption bookkeeping).
  const orderRef = matchedPayment?.specialReference ?? checkoutOrder?.merchantOrderId ?? '';

  /**
   * First statement of every webhook transaction: lock the bound order's row so concurrent
   * notifications for the same order (Paymob retries, multiple transactions, reconcile) are
   * processed one at a time in a consistent lock order (no lost updates, no deadlocks).
   */
  type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
  const lockBoundOrder = async (txDb: Tx) => {
    // Global lock order for payment processing: user's subscription row, then the order row.
    // (payment_events rows reference the subscription, so taking it later would deadlock.)
    if (boundUserId) await lockUserSubscription(txDb, boundUserId);
    if (matchedPayment) {
      await txDb.select({ id: payments.id }).from(payments).where(eq(payments.id, matchedPayment.id)).for('update');
    } else if (checkoutOrder) {
      await txDb
        .select({ id: checkoutOrders.id })
        .from(checkoutOrders)
        .where(eq(checkoutOrders.id, checkoutOrder.id))
        .for('update');
    }
  };

  // Event ID for webhook deduplication
  const statusTag = isRefunded
    ? 'refunded'
    : isVoided
    ? 'voided'
    : pending
    ? 'pending'
    : success && !errorOccured
    ? 'succeeded'
    : 'failed';
  const baseEventKey = txId || `${merchantOrderId || paymobOrderId || 'unknown'}:${tx.created_at || ''}`;
  const eventId = `tx:${baseEventKey}:${statusTag}`;

  // 1. Handle Refunds, Voids, and Chargebacks
  if (isRefunded || isVoided) {
    // Only the payment of the signed order is refunded; only its owner is affected.
    const invoiceCandidates: string[] = [];
    const resolvedUserId: number | null = boundUserId;

    const now = new Date();
    const nextSubStatus = isRefunded ? 'refunded' : 'canceled';
    const nextOrderStatus = isRefunded ? 'refunded' : 'voided';
    let remoteSubToCancel: string | null = null;

    const refundTxResult = await db.transaction(async (txDb) => {
      await lockBoundOrder(txDb);
      const insertedEvent = await txDb
        .insert(paymentEvents)
        .values({
          eventId,
          paymentId: matchedPayment?.id ?? null,
          eventType: isRefunded ? 'transaction.refunded' : 'transaction.voided',
          payload: rawBody,
        })
        .onConflictDoNothing({ target: paymentEvents.eventId })
        .returning({ id: paymentEvents.id });

      if (insertedEvent.length === 0) {
        return { duplicate: true as const };
      }

      if (checkoutOrder) {
        await txDb
          .update(checkoutOrders)
          .set({ status: nextOrderStatus, updatedAt: now })
          .where(eq(checkoutOrders.id, checkoutOrder.id));
      }

      // A paid order that was never activated (invalid discount, recorded for refund) gave no
      // Premium, so its refund must not revoke Premium bought with other payments.
      const [lockedPayment] = matchedPayment
        ? await txDb.select().from(payments).where(eq(payments.id, matchedPayment.id)).limit(1)
        : [];
      const neverActivated = lockedPayment ? await wasActivationRejected(txDb, lockedPayment) : false;

      if (matchedPayment) {
        await txDb
          .update(payments)
          .set({ status: 'refunded', updatedAt: now })
          .where(eq(payments.id, matchedPayment.id));
      }

      if (resolvedUserId && !neverActivated) {
        const [existingSub] = await txDb
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.userId, resolvedUserId))
          .limit(1);

        if (existingSub?.paymobSubscriptionId && existingSub.autoRenew) {
          remoteSubToCancel = existingSub.paymobSubscriptionId;
        }

        const [revokedSub] = await txDb
          .update(subscriptions)
          .set({
            plan: 'free',
            status: nextSubStatus,
            autoRenew: false,
            cancelAtPeriodEnd: false,
            cancelledAt: now,
            currentPeriodEnd: now,
            gracePeriodEndsAt: null,
            updatedAt: now,
          })
          .where(
            and(
              eq(subscriptions.userId, resolvedUserId),
              or(
                eq(subscriptions.provider, 'paymob'),
                eq(subscriptions.provider, 'discount'),
                ...(paymobOrderId ? [eq(subscriptions.externalCustomerId, paymobOrderId)] : []),
                ...(invoiceCandidates.length > 0
                  ? [inArray(subscriptions.externalSubscriptionId, invoiceCandidates)]
                  : [])
              )
            )
          )
          .returning();

        if (revokedSub) {
          await recordSubscriptionHistoryEntry(txDb, {
            userId: resolvedUserId,
            subscriptionId: revokedSub.id,
            paymentId: matchedPayment?.id ?? null,
            planId: revokedSub.planId || 'free',
            billingType: revokedSub.billingType === 'recurring' ? 'recurring' : 'one_time',
            status: nextSubStatus,
            eventType: isRefunded ? 'refunded' : 'canceled',
            startsAt: revokedSub.currentPeriodStart,
            expiresAt: now,
            details: { txId, parentTxId, merchantOrderId },
          });
        }
      }

      if (orderRef) {
        const [redeemedRow] = await txDb
          .select()
          .from(discountRedemptions)
          .where(
            and(
              eq(discountRedemptions.merchantOrderId, orderRef),
              eq(discountRedemptions.status, 'redeemed')
            )
          )
          .limit(1);

        if (redeemedRow) {
          await txDb
            .update(discountRedemptions)
            .set({ status: 'refunded' })
            .where(eq(discountRedemptions.id, redeemedRow.id));

          await txDb
            .update(discountCodes)
            .set({
              usedCount: sql`GREATEST(0, ${discountCodes.usedCount} - 1)`,
              updatedAt: now,
            })
            .where(eq(discountCodes.id, redeemedRow.discountCodeId));
        }
      }

      return { duplicate: false as const };
    });

    if (refundTxResult.duplicate) {
      return {
        httpStatus: 200,
        body: { received: true, duplicate: true, activated: false },
      };
    }

    if (remoteSubToCancel) {
      await cancelPaymobRemoteSubscription(remoteSubToCancel).catch(() => {});
    }

    void logSecurityEvent({
      eventType: isRefunded ? 'PAYMENT_REFUNDED' : 'PAYMENT_VOIDED',
      severity: 'warning',
      req: params.req,
      userId: resolvedUserId,
      endpoint: params.endpoint,
      details: {
        merchantOrderId: merchantOrderId || null,
        paymobOrderId: paymobOrderId || null,
        txId: txId || null,
        parentTxId: parentTxId || null,
      },
    });

    return {
      httpStatus: 200,
      body: {
        received: true,
        activated: false,
        refunded: isRefunded,
        voided: isVoided,
      },
    };
  }

  // 2. Pending transactions never activate Premium
  if (pending) {
    await db
      .insert(paymentEvents)
      .values({
        eventId,
        paymentId: matchedPayment?.id ?? null,
        eventType: 'transaction.pending',
        payload: rawBody,
      })
      .onConflictDoNothing({ target: paymentEvents.eventId });
    return {
      httpStatus: 200,
      body: { received: true, activated: false, pending: true },
    };
  }

  // 3. Failed or errored transactions mark payment failed and apply grace-period policy on recurring renewals
  if (!success || errorOccured) {
    const now = new Date();
    const result = await db.transaction(async (txDb) => {
      await lockBoundOrder(txDb);
      const inserted = await txDb
        .insert(paymentEvents)
        .values({
          eventId,
          paymentId: matchedPayment?.id ?? null,
          eventType: 'transaction.failed',
          payload: rawBody,
        })
        .onConflictDoNothing({ target: paymentEvents.eventId })
        .returning({ id: paymentEvents.id });

      if (inserted.length === 0) {
        return { duplicate: true as const, userId: matchedPayment?.userId ?? checkoutOrder?.userId ?? null };
      }

      if (matchedPayment && matchedPayment.status === 'pending') {
        await txDb
          .update(payments)
          .set({
            status: 'failed',
            paymobOrderId: paymobOrderId || matchedPayment.paymobOrderId,
            paymobTransactionId: txId || matchedPayment.paymobTransactionId,
            paymentMethod: paymentMethodLabel,
            updatedAt: now,
          })
          .where(and(eq(payments.id, matchedPayment.id), eq(payments.status, 'pending')));
      }

      if (checkoutOrder && checkoutOrder.status === 'pending') {
        await txDb
          .update(checkoutOrders)
          .set({
            status: 'failed',
            paymobTransactionId: txId || null,
            updatedAt: now,
          })
          .where(and(eq(checkoutOrders.id, checkoutOrder.id), eq(checkoutOrders.status, 'pending')));
      }

      if (orderRef) {
        await txDb
          .update(discountRedemptions)
          .set({ status: 'failed' })
          .where(
            and(
              eq(discountRedemptions.merchantOrderId, orderRef),
              eq(discountRedemptions.status, 'pending')
            )
          );
      }

      // If this failure came from an automated recurring renewal cycle, mark subscription past_due with grace period
      let affectedUserId = boundUserId;
      if (boundSubscriptionId) {
        const [recurringSub] = await txDb
          .select()
          .from(subscriptions)
          .where(
            and(
              eq(subscriptions.paymobSubscriptionId, boundSubscriptionId),
              eq(subscriptions.userId, boundUserId ?? -1)
            )
          )
          .limit(1);

        if (recurringSub) {
          affectedUserId = recurringSub.userId;
          const graceEnd = new Date(
            now.getTime() + Math.max(1, env.gracePeriodDays) * 24 * 60 * 60 * 1000
          );

          const [failedRenewalPayment] = matchedPayment
            ? [matchedPayment]
            : await txDb
                .insert(payments)
                .values({
                  userId: recurringSub.userId,
                  subscriptionId: recurringSub.id,
                  planId: recurringSub.planId || 'recurring_monthly',
                  billingType: 'recurring',
                  amountCents: Math.max(0, Math.round(Number(tx.amount_cents) || 0)),
                  currency: String(tx.currency || env.currency).toUpperCase(),
                  status: 'failed',
                  paymentMethod: paymentMethodLabel,
                  description: `SatlyPrep Pro Recurring Renewal Failed`,
                  externalInvoiceId: txId || null,
                  paymobOrderId: paymobOrderId || null,
                  paymobTransactionId: txId || null,
                  paymobSubscriptionId: boundSubscriptionId,
                  specialReference: orderRef || null,
                })
                .returning();

          await txDb
            .update(subscriptions)
            .set({
              status: 'past_due',
              gracePeriodEndsAt: recurringSub.gracePeriodEndsAt || graceEnd,
              updatedAt: now,
            })
            .where(eq(subscriptions.id, recurringSub.id));

          await recordSubscriptionHistoryEntry(txDb, {
            userId: recurringSub.userId,
            subscriptionId: recurringSub.id,
            paymentId: failedRenewalPayment?.id ?? null,
            planId: recurringSub.planId || 'recurring_monthly',
            billingType: 'recurring',
            status: 'past_due',
            eventType: 'past_due_grace',
            startsAt: recurringSub.currentPeriodStart,
            expiresAt: recurringSub.gracePeriodEndsAt || graceEnd,
            details: { txId, paymobSubscriptionId: boundSubscriptionId },
          });
        }
      }

      return { duplicate: false as const, userId: affectedUserId };
    });

    if (result.duplicate) {
      return { httpStatus: 200, body: { received: true, duplicate: true, activated: false } };
    }

    void checkRepeatedPaymentFailures(
      result.userId,
      monitorEmitter({ req: params.req, userId: result.userId })
    ).catch(() => {});
    void logSecurityEvent({
      eventType: 'PAYMENT_FAILED',
      severity: 'info',
      req: params.req,
      userId: result.userId,
      endpoint: params.endpoint,
      details: {
        merchantOrderId: merchantOrderId || null,
        txId: txId || null,
        errorOccured,
      },
    });

    return {
      httpStatus: 200,
      body: { received: true, activated: false },
    };
  }

  // 4. Confirmed Succeeded Transaction: resolve user, verify currency & amount, activate/renew atomically
  // The credited user can only be the owner of the order bound via the signed order.id.
  const resolvedUserId: number | null = boundUserId;

  if (!resolvedUserId) {
    return {
      httpStatus: 400,
      body: { error: 'Paymob order is not linked to an account.' },
    };
  }

  const [targetUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, resolvedUserId))
    .limit(1);

  if (!targetUser) {
    return {
      httpStatus: 404,
      body: { error: 'User not found for Paymob order.' },
    };
  }

  if (
    matchedPayment?.status === 'refunded' ||
    checkoutOrder?.status === 'refunded' ||
    checkoutOrder?.status === 'voided'
  ) {
    return {
      httpStatus: 200,
      body: { received: true, activated: false, alreadyRefunded: true },
    };
  }

  const receivedAmountCents = Math.max(0, Math.round(Number(tx.amount_cents) || 0));
  const expectedCurrency = (
    matchedPayment?.currency ||
    checkoutOrder?.currency ||
    env.currency ||
    'EGP'
  )
    .trim()
    .toUpperCase();
  const receivedCurrency = String(tx.currency || '').trim().toUpperCase();

  if (receivedCurrency !== expectedCurrency) {
    void logSecurityEvent({
      eventType: 'PAYMENT_CURRENCY_MISMATCH',
      severity: 'alert',
      req: params.req,
      userId: resolvedUserId,
      endpoint: params.endpoint,
      details: {
        merchantOrderId: merchantOrderId || null,
        expectedCurrency,
        receivedCurrency,
      },
    });
    return {
      httpStatus: 400,
      body: { error: 'Payment currency does not match order currency.' },
    };
  }

  const expectedAmountCents = matchedPayment
    ? matchedPayment.amountCents
    : checkoutOrder
    ? checkoutOrder.expectedAmountCents
    : null;

  // Paymob charges exactly the intention amount: anything else is not this order's payment.
  if (expectedAmountCents === null || receivedAmountCents !== expectedAmountCents) {
    void logSecurityEvent({
      eventType: 'PAYMENT_AMOUNT_MISMATCH',
      severity: 'alert',
      req: params.req,
      userId: resolvedUserId,
      endpoint: params.endpoint,
      details: {
        merchantOrderId: merchantOrderId || null,
        expectedAmountCents,
        receivedAmountCents,
      },
    });
    return {
      httpStatus: 400,
      body: { error: 'Payment amount does not match the order total.' },
    };
  }

  const now = new Date();
  const [existingSub] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, resolvedUserId))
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

  const effectivePlanId =
    matchedPayment?.planId ||
    checkoutOrder?.planKey ||
    (boundSubscriptionId ? 'recurring_monthly' : '1m');

  const resolvedPlan = resolveSubscriptionPlan(
    effectivePlanId,
    now,
    undefined,
    matchedPayment?.billingType === 'recurring' || Boolean(boundSubscriptionId)
      ? 'recurring'
      : 'one_time'
  );

  const billingType: 'one_time' | 'recurring' =
    matchedPayment?.billingType === 'recurring' ||
    Boolean(boundSubscriptionId) ||
    effectivePlanId === 'recurring_monthly' ||
    effectivePlanId === 'recurring_yearly'
      ? 'recurring'
      : 'one_time';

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
    planDescription = matchedPayment?.description || `SatlyPrep Pro — Exam Pass (${datePart})`;
  } else {
    const days = checkoutOrder
      ? Math.max(1, checkoutOrder.durationDays)
      : getDurationDaysForPlan(effectivePlanId, resolvedPlan);
    periodEnd = new Date(activeBaseMs + days * 24 * 60 * 60 * 1000);
    planDescription =
      matchedPayment?.description ||
      (billingType === 'recurring'
        ? `SatlyPrep Pro — ${effectivePlanId === 'recurring_yearly' ? 'Yearly Auto-Renew' : 'Monthly Auto-Renew'}`
        : `SatlyPrep Pro (${days} days)`);
  }

  // Renewals arrive with a new Paymob order id and are handled by the signed subscription webhook.
  const isRenewal = false;
  // Exam passes end on a fixed date; duration passes extend from the (locked, re-read) current end.
  const isFixedEndPlan =
    Boolean(checkoutOrder?.planKind === 'exam' && checkoutOrder.examDate) ||
    effectivePlanId.startsWith('exam:');
  const durationMs = periodEnd.getTime() - activeBaseMs;

  class ActivationAborted extends Error {
    constructor(
      readonly outcome: 'duplicate' | 'underpaid' | 'discount_rejected',
      readonly discount?: Extract<DiscountFinalizeOutcome, { kind: 'rejected' }>
    ) {
      super(outcome);
    }
  }

  let activationResult:
    | { status: 'duplicate' }
    | { status: 'underpaid' }
    | { status: 'discount_rejected'; discount: Extract<DiscountFinalizeOutcome, { kind: 'rejected' }> }
    | { status: 'activated'; paymentId: number | null; subscription: typeof subscriptions.$inferSelect | undefined };
  try {
  activationResult = await db.transaction(async (txDb) => {
    await lockBoundOrder(txDb);
    const insertedEvent = await txDb
      .insert(paymentEvents)
      .values({
        eventId,
        paymentId: matchedPayment?.id ?? null,
        subscriptionId: existingSub?.id ?? null,
        eventType: isRenewal ? 'subscription.renewal_succeeded' : 'transaction.succeeded',
        payload: rawBody,
      })
      .onConflictDoNothing({ target: paymentEvents.eventId })
      .returning({ id: paymentEvents.id });

    if (insertedEvent.length === 0) {
      return { status: 'duplicate' as const };
    }

    if (txId) {
      const [dupByTx] = await txDb
        .select({ id: payments.id })
        .from(payments)
        .where(
          and(
            or(eq(payments.paymobTransactionId, txId), eq(payments.externalInvoiceId, txId)),
            eq(payments.status, 'succeeded')
          )
        )
        .limit(1);
      if (dupByTx) {
        return { status: 'duplicate' as const };
      }
    }

    if (checkoutOrder) {
      const [claimedOrder] = await txDb
        .update(checkoutOrders)
        .set({
          status: 'paid',
          paymobTransactionId: txId || null,
          updatedAt: now,
        })
        .where(
          and(
            eq(checkoutOrders.id, checkoutOrder.id),
            // A declined card marks the order 'failed' but Paymob lets the customer retry on the
            // same checkout, so a later successful transaction must still be able to claim it.
            inArray(checkoutOrders.status, ['pending', 'failed'])
          )
        )
        .returning({ id: checkoutOrders.id });
      if (!claimedOrder) {
        return { status: 'duplicate' as const };
      }
    }

    // Claim the payment row BEFORE touching the subscription. If another delivery or the
    // reconcile flow already claimed it, roll back everything (including the order claim).
    let claimedPayment: typeof payments.$inferSelect | undefined;
    if (matchedPayment) {
      [claimedPayment] = await txDb
        .update(payments)
        .set({
          status: 'succeeded',
          paymentMethod: paymentMethodLabel,
          paymobOrderId: paymobOrderId || matchedPayment.paymobOrderId,
          paymobTransactionId: txId || matchedPayment.paymobTransactionId,
          externalInvoiceId: txId || matchedPayment.externalInvoiceId,
          paidAt: now,
          updatedAt: now,
        })
        .where(
          and(eq(payments.id, matchedPayment.id), inArray(payments.status, ['pending', 'failed']))
        )
        .returning();
      if (!claimedPayment) throw new ActivationAborted('duplicate');
    }

    // Consume the order's discount reservation now that this payment/order is claimed (runs once per
    // payment). An expired, released, foreign or already-used reservation never grants the discount:
    // abort (rolling back the claims above) and record the payment for refund instead (V-13).
    const discount = await finalizeDiscountForPaidOrder(txDb, { orderRef, userId: resolvedUserId!, now });
    if (discount.kind === 'rejected') throw new ActivationAborted('discount_rejected', discount);
    if (discount.kind === 'redeemed' && receivedAmountCents < discount.finalPriceEgp * 100) {
      // Throw (not return) so the claims above are rolled back.
      throw new ActivationAborted('underpaid');
    }

    // Lock the subscription row and recompute the period from its committed state, so two
    // concurrent payments for the same user both extend the period instead of overwriting it.
    const [lockedSub] = await txDb
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, resolvedUserId!))
      .for('update')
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
            durationMs
        );
    const finalPeriodStart = lockedActivePremium ? lockedSub!.currentPeriodStart ?? now : now;

    const finalDescription =
      discount.kind === 'redeemed' ? `${planDescription} · Code: ${discount.codeUsed}` : planDescription;

    const nextPaymobSubId =
      boundSubscriptionId || (billingType === 'recurring' ? existingSub?.paymobSubscriptionId || null : null);
    const nextPaymobPlanId =
      billingType === 'recurring' ? existingSub?.paymobPlanId || null : null;

    const [updatedSub] = await txDb
      .insert(subscriptions)
      .values({
        userId: resolvedUserId!,
        plan: 'premium',
        planId: effectivePlanId,
        billingType,
        status: 'active',
        provider: 'paymob',
        externalCustomerId: paymobOrderId || null,
        externalSubscriptionId: nextPaymobSubId || txId || null,
        paymobSubscriptionId: nextPaymobSubId,
        paymobPlanId: nextPaymobPlanId,
        autoRenew: billingType === 'recurring',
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
          billingType,
          status: 'active',
          provider: 'paymob',
          externalCustomerId: paymobOrderId || null,
          externalSubscriptionId: nextPaymobSubId || txId || null,
          paymobSubscriptionId: nextPaymobSubId,
          paymobPlanId: nextPaymobPlanId,
          autoRenew: billingType === 'recurring',
          currentPeriodStart: finalPeriodStart,
          currentPeriodEnd: finalPeriodEnd,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          gracePeriodEndsAt: null,
          updatedAt: now,
        },
      })
      .returning();

    let finalPaymentRow: typeof payments.$inferSelect | undefined;
    if (matchedPayment && claimedPayment) {
      const [updatedPay] = await txDb
        .update(payments)
        .set({
          subscriptionId: updatedSub?.id ?? matchedPayment.subscriptionId,
          paymobSubscriptionId: nextPaymobSubId || matchedPayment.paymobSubscriptionId,
        })
        .where(eq(payments.id, claimedPayment.id))
        .returning();
      finalPaymentRow = updatedPay ?? claimedPayment;
    } else {
      const [insertedPay] = await txDb
        .insert(payments)
        .values({
          userId: resolvedUserId!,
          subscriptionId: updatedSub?.id ?? null,
          planId: effectivePlanId,
          billingType,
          amountCents: receivedAmountCents,
          currency: receivedCurrency,
          status: 'succeeded',
          paymentMethod: paymentMethodLabel,
          description: finalDescription,
          externalInvoiceId: txId || null,
          paymobOrderId: paymobOrderId || null,
          paymobTransactionId: txId || null,
          paymobSubscriptionId: nextPaymobSubId,
          specialReference: orderRef || null,
          paidAt: now,
        })
        .returning();
      finalPaymentRow = insertedPay;
    }

    if (finalPaymentRow || updatedSub) {
      await txDb
        .update(paymentEvents)
        .set({
          paymentId: finalPaymentRow?.id ?? null,
          subscriptionId: updatedSub?.id ?? null,
        })
        .where(eq(paymentEvents.eventId, eventId));
    }

    if (updatedSub) {
      await recordSubscriptionHistoryEntry(txDb, {
        userId: resolvedUserId!,
        subscriptionId: updatedSub.id,
        paymentId: finalPaymentRow?.id ?? null,
        planId: effectivePlanId,
        billingType,
        status: 'active',
        eventType: isRenewal ? 'renewed' : 'activated',
        startsAt: updatedSub.currentPeriodStart,
        expiresAt: updatedSub.currentPeriodEnd,
        details: {
          txId: txId || null,
          paymobOrderId: paymobOrderId || null,
          paymobSubscriptionId: nextPaymobSubId,
          amountCents: receivedAmountCents,
          currency: receivedCurrency,
        },
      });
    }

    if (discount.kind === 'redeemed' && discount.lateReallocated) {
      void logSecurityEvent({
        eventType: 'DISCOUNT_LATE_PAYMENT_REALLOCATED',
        severity: 'warning',
        req: params.req,
        userId: resolvedUserId,
        endpoint: params.endpoint,
        details: { orderRef, redemptionId: discount.redemptionId, discountCodeId: discount.discountCodeId, txId: txId || null },
      });
    }

    return {
      status: 'activated' as const,
      paymentId: finalPaymentRow?.id ?? null,
      subscription: updatedSub,
    };
  });
  } catch (err) {
    if (err instanceof ActivationAborted) {
      activationResult =
        err.outcome === 'discount_rejected' && err.discount
          ? { status: 'discount_rejected', discount: err.discount }
          : { status: err.outcome === 'discount_rejected' ? 'duplicate' : err.outcome };
    } else {
      throw err;
    }
  }

  if (activationResult.status === 'duplicate') {
    return {
      httpStatus: 200,
      body: { received: true, duplicate: true },
    };
  }
  if (activationResult.status === 'underpaid') {
    return {
      httpStatus: 400,
      body: { error: 'Payment amount does not match discounted order total.' },
    };
  }
  if (activationResult.status === 'discount_rejected') {
    const rejection = activationResult.discount;
    // Nothing was activated. Record the paid-but-not-activated order so it is refunded (never
    // charged again, never silently granted), and make Paymob retries idempotent via the event id.
    await db.transaction(async (txDb) => {
      await lockBoundOrder(txDb);
      await txDb
        .insert(paymentEvents)
        .values({
          eventId,
          paymentId: matchedPayment?.id ?? null,
          eventType: DISCOUNT_REJECTED_EVENT_TYPE,
          payload: rawBody,
        })
        .onConflictDoNothing({ target: paymentEvents.eventId });
      if (matchedPayment) {
        await txDb
          .update(payments)
          .set({
            status: 'refund_required',
            paymobOrderId: paymobOrderId || matchedPayment.paymobOrderId,
            paymobTransactionId: txId || matchedPayment.paymobTransactionId,
            externalInvoiceId: txId || matchedPayment.externalInvoiceId,
            updatedAt: now,
          })
          .where(and(eq(payments.id, matchedPayment.id), inArray(payments.status, ['pending', 'failed'])));
      }
      if (checkoutOrder) {
        await txDb
          .update(checkoutOrders)
          .set({ status: 'refund_required', paymobTransactionId: txId || null, updatedAt: now })
          .where(and(eq(checkoutOrders.id, checkoutOrder.id), inArray(checkoutOrders.status, ['pending', 'failed'])));
      }
      if (orderRef && rejection.redemptionUserId === resolvedUserId) {
        await releaseOrderReservation(txDb, orderRef, resolvedUserId);
      }
    });
    void logSecurityEvent({
      eventType: 'DISCOUNT_PAYMENT_REJECTED_REFUND_REQUIRED',
      severity: 'alert',
      req: params.req,
      userId: resolvedUserId,
      endpoint: params.endpoint,
      details: {
        reason: rejection.reason,
        orderRef,
        redemptionId: rejection.redemptionId,
        discountCodeId: rejection.discountCodeId,
        paymentId: matchedPayment?.id ?? null,
        txId: txId || null,
        amountCents: receivedAmountCents,
      },
    });
    return {
      httpStatus: 200,
      body: { received: true, activated: false, refundRequired: true, reason: rejection.reason },
    };
  }

  void logSecurityEvent({
    eventType: 'PAYMENT_SUCCEEDED',
    severity: 'info',
    req: params.req,
    userId: resolvedUserId,
    endpoint: params.endpoint,
    details: {
      merchantOrderId: merchantOrderId || null,
      txId: txId || null,
      amountCents: receivedAmountCents,
      currency: receivedCurrency,
      billingType,
    },
  });

  return {
    httpStatus: 200,
    body: {
      received: true,
      activated: true,
      paymentId: activationResult.paymentId,
    },
  };
}

async function handleSubscriptionModuleWebhook(params: {
  rawBody: Record<string, unknown>;
  queryHmac?: string;
  hmacSecret: string;
  gracePeriodDays: number;
  req?: Request;
  endpoint: string;
}): Promise<WebhookProcessResult> {
  const { rawBody, hmacSecret } = params;
  const triggerType = String(rawBody.trigger_type || '').trim();
  const subData = rawBody.subscription_data as Record<string, unknown>;
  const paymobSubId = subData.id !== undefined && subData.id !== null ? String(subData.id).trim() : '';
  const incomingHmac = String(rawBody.hmac || params.queryHmac || '').trim();

  if (!verifyPaymobSubscriptionHmac(triggerType, paymobSubId, incomingHmac, hmacSecret)) {
    void logSecurityEvent({
      eventType: 'PAYMENT_WEBHOOK_INVALID_SIGNATURE',
      severity: 'alert',
      req: params.req,
      endpoint: params.endpoint,
      details: {
        hasHmac: Boolean(incomingHmac),
        webhookKind: 'subscription_module',
        triggerType,
      },
    });
    return {
      httpStatus: 403,
      body: { error: 'Invalid Paymob subscription HMAC signature.' },
    };
  }

  const requestId = String(rawBody.paymob_request_id || '').trim();
  const eventId = requestId
    ? `subreq:${requestId}`
    : `sub:${paymobSubId}:${triggerType}:${String(subData.updated_at || subData.next_billing || '')}`;

  const initialTxId =
    subData.initial_transaction !== undefined && subData.initial_transaction !== null
      ? String(subData.initial_transaction).trim()
      : '';
  const paymobPlanId =
    subData.plan_id !== undefined && subData.plan_id !== null ? String(subData.plan_id).trim() : '';
  const clientInfo =
    subData.client_info && typeof subData.client_info === 'object'
      ? (subData.client_info as Record<string, unknown>)
      : {};
  const clientEmail = String(clientInfo.email || '').trim().toLowerCase();

  // Locate local subscription via paymobSubscriptionId, initialTransactionId, or user email fallback
  let [localSub] = paymobSubId
    ? await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.paymobSubscriptionId, paymobSubId))
        .limit(1)
    : [];

  if (!localSub && initialTxId) {
    const [matchedPay] = await db
      .select({ userId: payments.userId })
      .from(payments)
      .where(
        or(eq(payments.paymobTransactionId, initialTxId), eq(payments.externalInvoiceId, initialTxId))
      )
      .limit(1);
    if (matchedPay?.userId) {
      [localSub] = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, matchedPay.userId!))
        .limit(1);
    }
  }

  if (!localSub && clientEmail) {
    const [userByEmail] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${clientEmail}`)
      .limit(1);
    if (userByEmail) {
      [localSub] = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, userByEmail.id))
        .limit(1);
    }
  }

  if (!localSub) {
    // Store event idempotently so unknown/out-of-order test pings succeed cleanly without fabricating access
    await db
      .insert(paymentEvents)
      .values({
        eventId,
        eventType: `subscription.${triggerType}`,
        payload: rawBody,
      })
      .onConflictDoNothing({ target: paymentEvents.eventId });
    return {
      httpStatus: 200,
      body: { received: true, matched: false, triggerType },
    };
  }

  const now = new Date();
  const normalizedTrigger = triggerType.toLowerCase();
  const frequencyDays = Number(subData.frequency) >= 360 ? 365 : Math.max(1, Number(subData.frequency) || 30);
  const nextBillingRaw = subData.next_billing ? new Date(String(subData.next_billing)) : null;
  const validNextBilling =
    nextBillingRaw && !Number.isNaN(nextBillingRaw.getTime()) ? nextBillingRaw : null;

  const subOutcome = await db.transaction(async (txDb) => {
    const insertedEvent = await txDb
      .insert(paymentEvents)
      .values({
        eventId,
        subscriptionId: localSub!.id,
        eventType: `subscription.${triggerType}`,
        payload: rawBody,
      })
      .onConflictDoNothing({ target: paymentEvents.eventId })
      .returning({ id: paymentEvents.id });

    if (insertedEvent.length === 0) {
      return { duplicate: true as const };
    }

    // Bind Paymob subscription IDs if not already linked
    if (normalizedTrigger === 'subscription created' || normalizedTrigger === 'created') {
      const nextPeriodEnd =
        validNextBilling && validNextBilling.getTime() > now.getTime()
          ? validNextBilling
          : localSub!.currentPeriodEnd || new Date(now.getTime() + frequencyDays * 86400_000);

      await txDb
        .update(subscriptions)
        .set({
          plan: 'premium',
          billingType: 'recurring',
          status: 'active',
          provider: 'paymob',
          paymobSubscriptionId: paymobSubId || localSub!.paymobSubscriptionId,
          paymobPlanId: paymobPlanId || localSub!.paymobPlanId,
          externalSubscriptionId: paymobSubId || localSub!.externalSubscriptionId,
          autoRenew: true,
          cancelAtPeriodEnd: false,
          currentPeriodEnd: nextPeriodEnd,
          gracePeriodEndsAt: null,
          updatedAt: now,
        })
        .where(eq(subscriptions.id, localSub!.id));

      await recordSubscriptionHistoryEntry(txDb, {
        userId: localSub!.userId,
        subscriptionId: localSub!.id,
        planId: localSub!.planId || (frequencyDays >= 360 ? 'recurring_yearly' : 'recurring_monthly'),
        billingType: 'recurring',
        status: 'active',
        eventType: 'activated',
        startsAt: localSub!.currentPeriodStart || now,
        expiresAt: nextPeriodEnd,
        details: { triggerType, paymobSubId, paymobPlanId },
      });
      return { duplicate: false as const, action: 'created' };
    }

    if (normalizedTrigger === 'successful transaction') {
      const baseMs =
        localSub!.currentPeriodEnd && new Date(localSub!.currentPeriodEnd).getTime() > now.getTime()
          ? new Date(localSub!.currentPeriodEnd).getTime()
          : now.getTime();
      const nextPeriodEnd =
        validNextBilling && validNextBilling.getTime() > now.getTime()
          ? validNextBilling
          : new Date(baseMs + frequencyDays * 86400_000);

      const renewalAmountCents = Math.max(0, Math.round(Number(subData.amount_cents) || 0));
      const [renewalPayment] = await txDb
        .insert(payments)
        .values({
          userId: localSub!.userId,
          subscriptionId: localSub!.id,
          planId: localSub!.planId || (frequencyDays >= 360 ? 'recurring_yearly' : 'recurring_monthly'),
          billingType: 'recurring',
          amountCents: renewalAmountCents,
          currency: 'EGP',
          status: 'succeeded',
          paymentMethod: 'card',
          description: `SatlyPrep Pro Recurring Renewal (${String(subData.name || 'Auto-Renew')})`,
          paymobSubscriptionId: paymobSubId || localSub!.paymobSubscriptionId,
          externalInvoiceId: requestId || `sub-renew-${paymobSubId}-${now.getTime()}`,
          paidAt: now,
        })
        .returning();

      await txDb
        .update(subscriptions)
        .set({
          plan: 'premium',
          billingType: 'recurring',
          status: 'active',
          provider: 'paymob',
          paymobSubscriptionId: paymobSubId || localSub!.paymobSubscriptionId,
          paymobPlanId: paymobPlanId || localSub!.paymobPlanId,
          autoRenew: true,
          cancelAtPeriodEnd: false,
          currentPeriodEnd: nextPeriodEnd,
          gracePeriodEndsAt: null,
          updatedAt: now,
        })
        .where(eq(subscriptions.id, localSub!.id));

      await recordSubscriptionHistoryEntry(txDb, {
        userId: localSub!.userId,
        subscriptionId: localSub!.id,
        paymentId: renewalPayment?.id ?? null,
        planId: localSub!.planId || (frequencyDays >= 360 ? 'recurring_yearly' : 'recurring_monthly'),
        billingType: 'recurring',
        status: 'active',
        eventType: 'renewed',
        startsAt: now,
        expiresAt: nextPeriodEnd,
        details: { triggerType, paymobSubId, requestId },
      });
      return { duplicate: false as const, action: 'renewed' };
    }

    if (
      normalizedTrigger === 'failed transaction' ||
      normalizedTrigger === 'failed overdue transaction'
    ) {
      const graceEnd =
        localSub!.gracePeriodEndsAt && new Date(localSub!.gracePeriodEndsAt).getTime() > now.getTime()
          ? new Date(localSub!.gracePeriodEndsAt)
          : new Date(now.getTime() + Math.max(1, params.gracePeriodDays) * 86400_000);

      const failedAmountCents = Math.max(0, Math.round(Number(subData.amount_cents) || 0));
      const [failedPay] = await txDb
        .insert(payments)
        .values({
          userId: localSub!.userId,
          subscriptionId: localSub!.id,
          planId: localSub!.planId || 'recurring_monthly',
          billingType: 'recurring',
          amountCents: failedAmountCents,
          currency: 'EGP',
          status: 'failed',
          paymentMethod: 'card',
          description: `SatlyPrep Pro Recurring Charge Failed`,
          paymobSubscriptionId: paymobSubId || localSub!.paymobSubscriptionId,
          externalInvoiceId: requestId || null,
        })
        .returning();

      await txDb
        .update(subscriptions)
        .set({
          status: 'past_due',
          gracePeriodEndsAt: graceEnd,
          updatedAt: now,
        })
        .where(eq(subscriptions.id, localSub!.id));

      await recordSubscriptionHistoryEntry(txDb, {
        userId: localSub!.userId,
        subscriptionId: localSub!.id,
        paymentId: failedPay?.id ?? null,
        planId: localSub!.planId || 'recurring_monthly',
        billingType: 'recurring',
        status: 'past_due',
        eventType: 'past_due_grace',
        startsAt: localSub!.currentPeriodStart,
        expiresAt: graceEnd,
        details: { triggerType, paymobSubId, graceEnd: graceEnd.toISOString() },
      });
      return { duplicate: false as const, action: 'past_due_grace' };
    }

    if (normalizedTrigger === 'suspended') {
      await txDb
        .update(subscriptions)
        .set({
          plan: 'free',
          status: 'suspended',
          autoRenew: false,
          cancelAtPeriodEnd: false,
          gracePeriodEndsAt: null,
          updatedAt: now,
        })
        .where(eq(subscriptions.id, localSub!.id));

      await recordSubscriptionHistoryEntry(txDb, {
        userId: localSub!.userId,
        subscriptionId: localSub!.id,
        planId: localSub!.planId || 'recurring_monthly',
        billingType: 'recurring',
        status: 'suspended',
        eventType: 'suspended',
        startsAt: localSub!.currentPeriodStart,
        expiresAt: now,
        details: { triggerType, paymobSubId },
      });
      return { duplicate: false as const, action: 'suspended' };
    }

    if (normalizedTrigger === 'canceled' || normalizedTrigger === 'cancelled') {
      await txDb
        .update(subscriptions)
        .set({
          autoRenew: false,
          cancelAtPeriodEnd: true,
          cancelledAt: localSub!.cancelledAt || now,
          updatedAt: now,
        })
        .where(eq(subscriptions.id, localSub!.id));

      await recordSubscriptionHistoryEntry(txDb, {
        userId: localSub!.userId,
        subscriptionId: localSub!.id,
        planId: localSub!.planId || 'recurring_monthly',
        billingType: 'recurring',
        status: localSub!.status,
        eventType: 'canceled',
        startsAt: localSub!.currentPeriodStart,
        expiresAt: localSub!.currentPeriodEnd,
        details: { triggerType, paymobSubId },
      });
      return { duplicate: false as const, action: 'canceled' };
    }

    if (normalizedTrigger === 'resumed' || normalizedTrigger === 'updated') {
      const nextPeriodEnd =
        validNextBilling && validNextBilling.getTime() > now.getTime()
          ? validNextBilling
          : localSub!.currentPeriodEnd;
      const isActiveState = String(subData.state || '').toLowerCase() === 'active';
      await txDb
        .update(subscriptions)
        .set({
          ...(isActiveState ? { plan: 'premium', status: 'active', autoRenew: true, cancelAtPeriodEnd: false, gracePeriodEndsAt: null } : {}),
          ...(nextPeriodEnd ? { currentPeriodEnd: nextPeriodEnd } : {}),
          paymobSubscriptionId: paymobSubId || localSub!.paymobSubscriptionId,
          paymobPlanId: paymobPlanId || localSub!.paymobPlanId,
          updatedAt: now,
        })
        .where(eq(subscriptions.id, localSub!.id));

      await recordSubscriptionHistoryEntry(txDb, {
        userId: localSub!.userId,
        subscriptionId: localSub!.id,
        planId: localSub!.planId || 'recurring_monthly',
        billingType: 'recurring',
        status: isActiveState ? 'active' : localSub!.status,
        eventType: normalizedTrigger,
        startsAt: localSub!.currentPeriodStart,
        expiresAt: nextPeriodEnd,
        details: { triggerType, paymobSubId, state: subData.state },
      });
      return { duplicate: false as const, action: normalizedTrigger };
    }

    return { duplicate: false as const, action: 'logged' };
  });

  return {
    httpStatus: 200,
    body: {
      received: true,
      webhookKind: 'subscription_module',
      action: subOutcome.action,
    },
  };
}

export interface PaymentReconciliationResult {
  ok: boolean;
  status: string;
  source: 'cache' | 'paymob_element' | 'paymob_inquiry' | 'local_unverifiable';
  message: string;
  payment: typeof payments.$inferSelect;
  isPremium: boolean;
  activated: boolean;
}

const DISCOUNT_REJECTED_MESSAGE =
  'Your discount reservation expired before this payment completed, so Premium was not activated. This payment will be refunded; please contact satlysupport@gmail.com if you have questions.';

function discountRejectedReconcileResult(
  payment: typeof payments.$inferSelect,
  source: 'paymob_element' | 'paymob_inquiry'
): PaymentReconciliationResult {
  return {
    ok: true,
    status: 'refund_required',
    source,
    message: DISCOUNT_REJECTED_MESSAGE,
    payment,
    isPremium: false,
    activated: false,
  };
}

export async function reconcilePaymentWithPaymob(
  paymentId: number,
  req?: Request
): Promise<PaymentReconciliationResult> {
  const [payment] = await db
    .select()
    .from(payments)
    .where(eq(payments.id, paymentId))
    .limit(1);

  if (!payment) {
    throw new Error('Payment record not found.');
  }
  if (payment.userId === null) {
    // The student deleted their account; the payment is kept only as a financial record.
    throw new Error('This payment belongs to a deleted account and can no longer be reconciled.');
  }

  const [currentSub] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, payment.userId))
    .limit(1);

  const now = new Date();
  const isCurrentlyPremium =
    currentSub &&
    currentSub.plan === 'premium' &&
    (currentSub.status === 'active' || currentSub.status === 'trialing') &&
    (!currentSub.currentPeriodEnd || new Date(currentSub.currentPeriodEnd).getTime() > now.getTime());

  // Final terminal states never need re-querying. A recent 'failed' payment is the exception:
  // a declined card can be retried on the same Paymob checkout and succeed afterwards.
  const recentlyFailed =
    payment.status === 'failed' &&
    now.getTime() - new Date(payment.createdAt).getTime() < 24 * 60 * 60 * 1000;
  if (payment.status !== 'pending' && !recentlyFailed) {
    return {
      ok: true,
      status: payment.status,
      source: 'cache',
      message: `Payment is already finalized as ${payment.status}.`,
      payment,
      isPremium: Boolean(isCurrentlyPremium),
      activated: false,
    };
  }

  const env = validatePaymobEnv();
  const pubKey = process.env.PAYMOB_PUBLIC_KEY?.trim() || '';
  const candidateSecret = (payment.externalInvoiceId || '').trim();

  // Strategy 1: Check Paymob Modern Unified Checkout Intention Element status
  if (pubKey && (candidateSecret.startsWith('egy_csk_') || candidateSecret.startsWith('csk_'))) {
    try {
      const elementUrl = `${env.baseUrl}/v1/intention/element/${encodeURIComponent(pubKey)}/${encodeURIComponent(candidateSecret)}/`;
      const elemRes = await fetch(elementUrl);
      if (elemRes.ok) {
        const elemData = (await elemRes.json().catch(() => ({}))) as Record<string, unknown>;
        const isPaid = elemData.paid === true;
        const isConfirmed = String(elemData.status || '').toLowerCase() === 'confirmed';
        const isFailed =
          String(elemData.status || '').toLowerCase() === 'failed' ||
          String(elemData.status || '').toLowerCase() === 'canceled';

        if (isPaid || isConfirmed) {
          const paymentKeys = Array.isArray(elemData.payment_keys) ? elemData.payment_keys : [];
          const firstKeyObj =
            paymentKeys[0] && typeof paymentKeys[0] === 'object'
              ? (paymentKeys[0] as Record<string, unknown>)
              : {};
          const txId = String(firstKeyObj.id || elemData.id || payment.paymobIntentionId || `elem-${payment.id}`);
          const paymobOrderId = String(elemData.order_id || payment.paymobOrderId || '');

          const activated = await executeAtomicPaymentActivation({
            payment,
            receivedAmountCents: payment.amountCents,
            receivedCurrency: payment.currency,
            paymobTransactionId: txId,
            paymobOrderId,
            sourceTag: 'paymob_element',
            rawPayload: elemData,
            req,
          });

          if (activated.discountRejected) {
            return discountRejectedReconcileResult(activated.payment, 'paymob_element');
          }
          return {
            ok: true,
            status: 'succeeded',
            source: 'paymob_element',
            message: 'Payment verified and SatlyPrep Pro activated.',
            payment: activated.payment,
            isPremium: true,
            activated: true,
          };
        }

        if (isFailed) {
          await db
            .update(payments)
            .set({ status: 'failed', updatedAt: now })
            .where(eq(payments.id, payment.id));
          const [updated] = await db.select().from(payments).where(eq(payments.id, payment.id)).limit(1);

          void logSecurityEvent({
            eventType: 'PAYMENT_FAILED',
            severity: 'info',
            req,
            userId: payment.userId,
            endpoint: 'reconcilePaymentWithPaymob',
            details: { paymentId: payment.id, reason: 'paymob_element_failed' },
          });

          return {
            ok: true,
            status: 'failed',
            source: 'paymob_element',
            message: 'Payment was cancelled or failed. For payment issues, contact satlysupport@gmail.com.',
            payment: updated || payment,
            isPremium: Boolean(isCurrentlyPremium),
            activated: false,
          };
        }

        return {
          ok: true,
          status: payment.status === 'failed' ? 'failed' : 'pending',
          source: 'paymob_element',
          message: 'Waiting for your card payment to complete. For payment issues, contact satlysupport@gmail.com.',
          payment,
          isPremium: Boolean(isCurrentlyPremium),
          activated: false,
        };
      }
    } catch (elemErr) {
      console.warn('[PAYMOB] Intention element inquiry failed:', elemErr);
    }
  }

  // Strategy 2: Check Legacy Order Inquiry API if API key is configured
  const apiKey = process.env.PAYMOB_API_KEY?.trim() || '';
  if (apiKey && apiKey !== '1' && payment.paymobOrderId) {
    try {
      const token = await getPaymobAuthToken(env);
      const inqRes = await fetch(`${env.baseUrl}/api/ecommerce/orders/transaction_inquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          auth_token: token,
          order_id: Number(payment.paymobOrderId),
        }),
      });

      if (inqRes.ok) {
        const inqData = (await inqRes.json().catch(() => ({}))) as Record<string, unknown>;
        const inqSuccess = parseBoolFlag(inqData.success);
        const inqPending = parseBoolFlag(inqData.pending);
        const inqError = parseBoolFlag(inqData.error_occured);

        if (inqSuccess && !inqError) {
          const txId = String(inqData.id || `inq-${payment.id}`);
          const paymobOrderId = String(inqData.order || payment.paymobOrderId || '');

          const activated = await executeAtomicPaymentActivation({
            payment,
            receivedAmountCents: Math.round(Number(inqData.amount_cents) || payment.amountCents),
            receivedCurrency: String(inqData.currency || payment.currency).toUpperCase(),
            paymobTransactionId: txId,
            paymobOrderId,
            sourceTag: 'paymob_inquiry',
            rawPayload: inqData,
            req,
          });

          if (activated.discountRejected) {
            return discountRejectedReconcileResult(activated.payment, 'paymob_inquiry');
          }
          return {
            ok: true,
            status: 'succeeded',
            source: 'paymob_inquiry',
            message: 'Payment verified and SatlyPrep Pro activated.',
            payment: activated.payment,
            isPremium: true,
            activated: true,
          };
        }

        if (!inqSuccess && !inqPending) {
          await db
            .update(payments)
            .set({ status: 'failed', updatedAt: now })
            .where(eq(payments.id, payment.id));
          const [updated] = await db.select().from(payments).where(eq(payments.id, payment.id)).limit(1);

          void logSecurityEvent({
            eventType: 'PAYMENT_FAILED',
            severity: 'info',
            req,
            userId: payment.userId,
            endpoint: 'reconcilePaymentWithPaymob',
            details: { paymentId: payment.id, reason: 'paymob_inquiry_failed' },
          });

          return {
            ok: true,
            status: 'failed',
            source: 'paymob_inquiry',
            message: 'Payment was not approved. For payment issues, contact satlysupport@gmail.com.',
            payment: updated || payment,
            isPremium: Boolean(isCurrentlyPremium),
            activated: false,
          };
        }
      }
    } catch (inqErr) {
      console.warn('[PAYMOB] Order transaction inquiry failed:', inqErr);
    }
  }

  // Strategy 3: No terminal evidence confirmed at Paymob; do NOT mark failed based on age
  return {
    ok: true,
    status: payment.status === 'failed' ? 'failed' : 'pending',
    source: 'local_unverifiable',
    message: 'Payment is pending confirmation. For payment issues, contact satlysupport@gmail.com.',
    payment,
    isPremium: Boolean(isCurrentlyPremium),
    activated: false,
  };
}

async function executeAtomicPaymentActivation(params: {
  payment: typeof payments.$inferSelect;
  receivedAmountCents: number;
  receivedCurrency: string;
  paymobTransactionId: string;
  paymobOrderId: string;
  sourceTag: string;
  rawPayload: Record<string, unknown>;
  req?: Request;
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
          paymobOrderId: params.paymobOrderId || payment.paymobOrderId,
          paymobTransactionId: params.paymobTransactionId || payment.paymobTransactionId,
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
          payload: params.rawPayload,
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
      endpoint: 'reconcilePaymentWithPaymob',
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
  const { receivedAmountCents, receivedCurrency, paymobTransactionId, paymobOrderId } = params;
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

  const eventId = `reconcile:${payment.id}:${paymobTransactionId || now.getTime()}`;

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
        payload: params.rawPayload,
      })
      .onConflictDoNothing({ target: paymentEvents.eventId });

    if (checkoutOrder && (checkoutOrder.status === 'pending' || checkoutOrder.status === 'failed')) {
      await txDb
        .update(checkoutOrders)
        .set({
          status: 'paid',
          paymobTransactionId: paymobTransactionId || null,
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
        provider: 'paymob',
        externalCustomerId: paymobOrderId || null,
        externalSubscriptionId: paymobTransactionId || null,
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
          provider: 'paymob',
          externalCustomerId: paymobOrderId || null,
          externalSubscriptionId: paymobTransactionId || null,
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
        paymobOrderId: paymobOrderId || payment.paymobOrderId,
        paymobTransactionId: paymobTransactionId || payment.paymobTransactionId,
        externalInvoiceId: paymobTransactionId || payment.externalInvoiceId,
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
        paymobTransactionId,
        paymobOrderId,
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
        endpoint: 'reconcilePaymentWithPaymob',
        details: { paymentId: payment.id, redemptionId: discount.redemptionId, discountCodeId: discount.discountCodeId },
      });
    }

    void logSecurityEvent({
      eventType: 'PAYMENT_SUCCEEDED',
      severity: 'info',
      req: params.req,
      userId: payment.userId,
      endpoint: 'reconcilePaymentWithPaymob',
      details: {
        paymentId: payment.id,
        paymobTransactionId,
        paymobOrderId,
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

export async function refundPaymobTransaction(params: {
  transactionId: string | number;
  amountCents: number;
}): Promise<{ ok: boolean; data?: unknown; detail?: string }> {
  const env = validatePaymobEnv();
  const authToken = await getPaymobAuthToken(env);

  const resp = await fetch(`${env.baseUrl}/api/acceptance/void_refund/refund`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      transaction_id: Number(params.transactionId),
      amount_cents: params.amountCents,
    }),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    success?: boolean;
    detail?: string;
    message?: string;
    error?: string;
  };

  if (!resp.ok) {
    return {
      ok: false,
      detail: data.detail || data.message || data.error || `Paymob HTTP ${resp.status}`,
    };
  }

  return { ok: true, data };
}

