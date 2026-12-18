import crypto from 'crypto';
import { PADDLE_CURRENCY, parseMonthlyPriceUsd } from '../../lib/paddlePricing.ts';
import { PRO_PLANS, type PlanPeriod } from '../../lib/proPlans.ts';

/**
 * Paddle settings and webhook signature checks. Kept free of database imports so the security
 * middleware (CSP) and pure tests can use it. See paddle.ts for the checkout flow.
 */
export type PaddleEnvironment = 'sandbox' | 'production';

/** Auto-renewing plans sold through Paddle (src/lib/proPlans.ts). Each one's price id comes from its own env var. */
export const PADDLE_SUBSCRIPTION_PLAN_KEYS: readonly PlanPeriod[] = PRO_PLANS.map((p) => p.period);
export type PaddleSubscriptionPlanKey = PlanPeriod;
export const PADDLE_PRICE_ID_ENV = Object.fromEntries(PRO_PLANS.map((p) => [p.period, p.priceEnvVar])) as Record<
  PaddleSubscriptionPlanKey,
  string
>;

export interface PaddleConfig {
  enabled: boolean;
  /** null when PADDLE_ENV is missing or not 'sandbox'/'production': it is never guessed. */
  environment: PaddleEnvironment | null;
  /** '' when environment is null. */
  apiBaseUrl: string;
  apiKey: string;
  clientToken: string;
  webhookSecret: string;
  productId: string;
  monthlyPriceUsd: number | null;
  /**
   * 'subscription' when at least one PADDLE_PRICE_ID_* is set: USD checkout then sells only the
   * auto-renewing plans. 'one_time' keeps the older one-time passes priced from
   * PADDLE_MONTHLY_PRICE_USD.
   */
  mode: 'subscription' | 'one_time';
  /** Catalog price ids per auto-renewing plan (only the ones that are set). */
  subscriptionPriceIds: Partial<Record<PaddleSubscriptionPlanKey, string>>;
  /** Why Paddle is off (names of missing or invalid settings; never their values). */
  problems: string[];
}

export const PADDLE_API_BASE: Record<PaddleEnvironment, string> = {
  sandbox: 'https://sandbox-api.paddle.com',
  production: 'https://api.paddle.com',
};

/** Signed webhooks older or newer than this are refused (replay protection). */
export const PADDLE_WEBHOOK_TOLERANCE_SECONDS = 60;

export function getPaddleConfig(env: NodeJS.ProcessEnv = process.env): PaddleConfig {
  const rawEnv = String(env.PADDLE_ENV || '').trim().toLowerCase();
  const environment: PaddleEnvironment | null =
    rawEnv === 'production' ? 'production' : rawEnv === 'sandbox' ? 'sandbox' : null;
  const apiKey = String(env.PADDLE_API_KEY || '').trim();
  const clientToken = String(env.PADDLE_CLIENT_TOKEN || '').trim();
  const webhookSecret = String(env.PADDLE_WEBHOOK_SECRET || '').trim();
  const productId = String(env.PADDLE_PRODUCT_ID || '').trim();
  const monthlyPriceUsd = parseMonthlyPriceUsd(env.PADDLE_MONTHLY_PRICE_USD);

  const problems: string[] = [];
  const subscriptionPriceIds: Partial<Record<PaddleSubscriptionPlanKey, string>> = {};
  for (const key of PADDLE_SUBSCRIPTION_PLAN_KEYS) {
    const name = PADDLE_PRICE_ID_ENV[key];
    const value = String(env[name] || '').trim();
    if (!value) continue;
    if (/^pri_[a-z0-9]+$/i.test(value)) subscriptionPriceIds[key] = value;
    else problems.push(name);
  }
  // Auto-renewing plans are the default. The older one-time passes are only used when no price id
  // is set and PADDLE_MONTHLY_PRICE_USD is (kept for payments made that way; the page no longer sells them).
  const noPriceIds = Object.keys(subscriptionPriceIds).length === 0 && problems.length === 0;
  const mode: PaddleConfig['mode'] = noPriceIds && monthlyPriceUsd !== null ? 'one_time' : 'subscription';
  if (mode === 'subscription' && noPriceIds) {
    problems.push(PRO_PLANS.map((p) => p.priceEnvVar).join('/'));
  }

  if (environment === null) problems.push('PADDLE_ENV');
  if (!apiKey) problems.push('PADDLE_API_KEY');
  if (!clientToken) problems.push('PADDLE_CLIENT_TOKEN');
  if (!webhookSecret) problems.push('PADDLE_WEBHOOK_SECRET');
  if (!/^pro_[a-z0-9]+$/i.test(productId)) problems.push('PADDLE_PRODUCT_ID');

  // Keys say which environment they belong to; a sandbox key with PADDLE_ENV=production (or the
  // other way round) would fail at checkout, so refuse to turn on instead.
  if (problems.length === 0) {
    const live = environment === 'production';
    const keyMode = /^pdl_live_/i.test(apiKey) ? 'live' : /^pdl_sdbx_/i.test(apiKey) ? 'sandbox' : null;
    const tokenMode = /^live_/i.test(clientToken) ? 'live' : /^test_/i.test(clientToken) ? 'sandbox' : null;
    if (keyMode && (keyMode === 'live') !== live) problems.push('PADDLE_API_KEY (does not match PADDLE_ENV)');
    if (tokenMode && (tokenMode === 'live') !== live) problems.push('PADDLE_CLIENT_TOKEN (does not match PADDLE_ENV)');
  }

  return {
    enabled: problems.length === 0,
    environment,
    apiBaseUrl: environment ? PADDLE_API_BASE[environment] : '',
    apiKey,
    clientToken,
    webhookSecret,
    productId,
    monthlyPriceUsd,
    mode,
    subscriptionPriceIds,
    problems,
  };
}

export function isPaddleConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return getPaddleConfig(env).enabled;
}

/** What the browser needs to show USD prices and open the overlay (client tokens are public). */
export function getPaddlePublicConfig(env: NodeJS.ProcessEnv = process.env):
  | { enabled: false }
  | { enabled: true; environment: PaddleEnvironment; clientToken: string; monthlyPriceUsd: number; currency: string } {
  const cfg = getPaddleConfig(env);
  // Auto-renewing plans are priced from Paddle's catalog (see paddleSubscriptions.ts).
  if (!cfg.enabled || !cfg.environment || cfg.mode !== 'one_time' || cfg.monthlyPriceUsd === null) {
    return { enabled: false };
  }
  return {
    enabled: true,
    environment: cfg.environment,
    clientToken: cfg.clientToken,
    monthlyPriceUsd: cfg.monthlyPriceUsd,
    currency: PADDLE_CURRENCY,
  };
}

/**
 * Startup log. Paddle is the site's only checkout, so when it is off this says so loudly, naming
 * the settings that are missing or invalid (never their values). The server still starts, so the
 * rest of the site keeps working while checkout shows "not available".
 */
export function logPaddleConfigStatus(env: NodeJS.ProcessEnv = process.env, log: Pick<Console, 'log' | 'error' | 'warn'> = console): void {
  const cfg = getPaddleConfig(env);
  if (cfg.enabled) {
    const what =
      cfg.mode === 'subscription'
        ? `auto-renewing plans ${Object.keys(cfg.subscriptionPriceIds).join(', ')}`
        : 'one-time passes';
    log.log(`[PADDLE] Checkout is on (${cfg.environment}, ${what}).`);
    if (cfg.mode === 'subscription') {
      const missing = PADDLE_SUBSCRIPTION_PLAN_KEYS.filter((k) => !cfg.subscriptionPriceIds[k]).map((k) => PADDLE_PRICE_ID_ENV[k]);
      if (missing.length > 0) log.warn(`[PADDLE] These plans are hidden until their price id is set: ${missing.join(', ')}.`);
    }
    return;
  }
  log.error(
    `[PADDLE] Checkout is OFF: missing or invalid ${cfg.problems.join(', ')}. Students can't subscribe until these are set. See docs/PADDLE.md.`
  );
}

// ---------------------------------------------------------------------------------------------
// Webhook signature
// ---------------------------------------------------------------------------------------------

/**
 * Checks a Paddle-Signature header ("ts=<unix seconds>;h1=<hex>[;h1=<hex>]") against the raw
 * request body: HMAC-SHA256 of `${ts}:${rawBody}` keyed with the notification destination's secret,
 * compared in constant time, and only within the timestamp window.
 */
export function verifyPaddleSignature(
  rawBody: Buffer | string,
  header: string | undefined | null,
  secret: string,
  opts: { nowSeconds?: number; toleranceSeconds?: number } = {}
): boolean {
  if (!secret || !header || typeof header !== 'string' || header.length > 1024) return false;
  let ts = '';
  const h1s: string[] = [];
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (key === 'ts') ts = value;
    else if (key === 'h1') h1s.push(value);
  }
  if (!/^\d{1,12}$/.test(ts) || h1s.length === 0) return false;

  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = opts.toleranceSeconds ?? PADDLE_WEBHOOK_TOLERANCE_SECONDS;
  if (Math.abs(now - Number(ts)) > tolerance) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${ts}:`)
    .update(typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody)
    .digest();

  return h1s.some((h1) => {
    if (!/^[0-9a-f]{64}$/i.test(h1)) return false;
    const given = Buffer.from(h1, 'hex');
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
}

/** Builds a valid header for a body (tests and local tools only). */
export function signPaddleBodyForTest(rawBody: string, secret: string, ts = Math.floor(Date.now() / 1000)): string {
  const h1 = crypto.createHmac('sha256', secret).update(`${ts}:${rawBody}`).digest('hex');
  return `ts=${ts};h1=${h1}`;
}
