import crypto from 'crypto';
import { PADDLE_CURRENCY, parseMonthlyPriceUsd } from '../../lib/paddlePricing.ts';

/**
 * Paddle settings and webhook signature checks. Kept free of database imports so the security
 * middleware (CSP) and pure tests can use it. See paddle.ts for the checkout flow.
 */
export type PaddleEnvironment = 'sandbox' | 'production';

export interface PaddleConfig {
  enabled: boolean;
  environment: PaddleEnvironment;
  apiBaseUrl: string;
  apiKey: string;
  clientToken: string;
  webhookSecret: string;
  productId: string;
  monthlyPriceUsd: number | null;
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
  const environment: PaddleEnvironment = rawEnv === 'production' ? 'production' : 'sandbox';
  const apiKey = String(env.PADDLE_API_KEY || '').trim();
  const clientToken = String(env.PADDLE_CLIENT_TOKEN || '').trim();
  const webhookSecret = String(env.PADDLE_WEBHOOK_SECRET || '').trim();
  const productId = String(env.PADDLE_PRODUCT_ID || '').trim();
  const monthlyPriceUsd = parseMonthlyPriceUsd(env.PADDLE_MONTHLY_PRICE_USD);

  const problems: string[] = [];
  if (rawEnv !== 'sandbox' && rawEnv !== 'production') problems.push('PADDLE_ENV');
  if (!apiKey) problems.push('PADDLE_API_KEY');
  if (!clientToken) problems.push('PADDLE_CLIENT_TOKEN');
  if (!webhookSecret) problems.push('PADDLE_WEBHOOK_SECRET');
  if (!/^pro_[a-z0-9]+$/i.test(productId)) problems.push('PADDLE_PRODUCT_ID');
  if (monthlyPriceUsd === null) problems.push('PADDLE_MONTHLY_PRICE_USD');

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
    apiBaseUrl: PADDLE_API_BASE[environment],
    apiKey,
    clientToken,
    webhookSecret,
    productId,
    monthlyPriceUsd,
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
  if (!cfg.enabled || cfg.monthlyPriceUsd === null) return { enabled: false };
  return {
    enabled: true,
    environment: cfg.environment,
    clientToken: cfg.clientToken,
    monthlyPriceUsd: cfg.monthlyPriceUsd,
    currency: PADDLE_CURRENCY,
  };
}

/** Startup log: say whether Paddle is on, and if partly set up, which settings are missing. */
export function logPaddleConfigStatus(env: NodeJS.ProcessEnv = process.env): void {
  const cfg = getPaddleConfig(env);
  const anySet = ['PADDLE_ENV', 'PADDLE_API_KEY', 'PADDLE_CLIENT_TOKEN', 'PADDLE_WEBHOOK_SECRET', 'PADDLE_PRODUCT_ID', 'PADDLE_MONTHLY_PRICE_USD'].some(
    (k) => String(env[k] || '').trim() !== ''
  );
  if (cfg.enabled) {
    console.log(`[PADDLE] USD checkout is on (${cfg.environment}).`);
  } else if (anySet) {
    console.warn(`[PADDLE] USD checkout is off: missing or invalid ${cfg.problems.join(', ')}. See docs/PADDLE.md.`);
  }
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
