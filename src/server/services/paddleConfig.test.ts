import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  getPaddleConfig,
  getPaddlePublicConfig,
  isPaddleConfigured,
  logPaddleConfigStatus,
  signPaddleBodyForTest,
  verifyPaddleSignature,
} from './paddleConfig.ts';
import { buildEnforcedCsp, buildReportOnlyCsp, paddleCspOrigins } from '../middleware/contentSecurityPolicy.ts';
import { formatUsd, getUsdPriceTable, parseMonthlyPriceUsd, resolveUsdPlan } from '../../lib/paddlePricing.ts';
import { getDurationPlans } from '../../lib/subscriptionPlans.ts';

// Pure tests for the Paddle (USD) checkout: settings, webhook signatures, CSP and USD prices.
// No database and no calls to Paddle.

const SECRET = 'pdl_ntfset_test_only_secret';

const fullEnv = {
  PADDLE_ENV: 'sandbox',
  PADDLE_API_KEY: 'pdl_sdbx_apikey_test',
  PADDLE_CLIENT_TOKEN: 'test_clienttoken',
  PADDLE_WEBHOOK_SECRET: SECRET,
  PADDLE_PRODUCT_ID: 'pro_01testproduct',
  PADDLE_MONTHLY_PRICE_USD: '10',
} as NodeJS.ProcessEnv;

// ------------------------------------------------------------------ settings

test('config: Paddle is off when nothing is set, and the public config says only that', () => {
  const cfg = getPaddleConfig({} as NodeJS.ProcessEnv);
  assert.equal(cfg.enabled, false);
  assert.equal(isPaddleConfigured({} as NodeJS.ProcessEnv), false);
  assert.deepEqual(getPaddlePublicConfig({} as NodeJS.ProcessEnv), { enabled: false });
});

test('config: on only when every setting is present and valid', () => {
  assert.equal(isPaddleConfigured(fullEnv), true);
  for (const key of Object.keys(fullEnv)) {
    const env = { ...fullEnv, [key]: '' };
    assert.equal(isPaddleConfigured(env), false, `${key} missing should turn Paddle off`);
    // Without the old one-time price, the missing plan price ids are what keeps checkout off.
    const named = key === 'PADDLE_MONTHLY_PRICE_USD' ? 'PADDLE_PRICE_ID_1M' : key;
    assert.ok(getPaddleConfig(env).problems.some((p) => p.includes(named)), `${named} named as the problem`);
  }
});

test('config: PADDLE_ENV is never guessed: missing or unknown means off, with no environment', () => {
  const subEnv = { ...fullEnv, PADDLE_MONTHLY_PRICE_USD: '', PADDLE_PRICE_ID_1M: 'pri_01testmonthly' } as NodeJS.ProcessEnv;
  assert.equal(getPaddleConfig(subEnv).enabled, true);
  for (const value of ['', 'live', 'prod', 'test', 'unknown']) {
    const cfg = getPaddleConfig({ ...subEnv, PADDLE_ENV: value });
    assert.equal(cfg.enabled, false, `PADDLE_ENV=${value || '(empty)'} must keep checkout off`);
    assert.equal(cfg.environment, null);
    assert.equal(cfg.apiBaseUrl, '');
    assert.ok(cfg.problems.includes('PADDLE_ENV'));
  }
  assert.equal(getPaddleConfig({ ...subEnv, PADDLE_ENV: 'SANDBOX' }).environment, 'sandbox');
});

test('config: auto-renewing plans need a price id; a bad one is named', () => {
  const base = { ...fullEnv, PADDLE_MONTHLY_PRICE_USD: '' } as NodeJS.ProcessEnv;
  const none = getPaddleConfig(base);
  assert.equal(none.enabled, false);
  assert.ok(none.problems.some((p) => p.includes('PADDLE_PRICE_ID_1M') && p.includes('PADDLE_PRICE_ID_12M')));
  const bad = getPaddleConfig({ ...base, PADDLE_PRICE_ID_1M: 'pri_01ok', PADDLE_PRICE_ID_3M: 'not-a-price' });
  assert.equal(bad.enabled, false);
  assert.ok(bad.problems.includes('PADDLE_PRICE_ID_3M'));
  const ok = getPaddleConfig({ ...base, PADDLE_PRICE_ID_1M: 'pri_01ok', PADDLE_PRICE_ID_12M: 'pri_01year' });
  assert.equal(ok.enabled, true);
  assert.equal(ok.mode, 'subscription');
  assert.deepEqual(ok.subscriptionPriceIds, { '1m': 'pri_01ok', '12m': 'pri_01year' });
});

test('startup log: checkout off is logged as an error naming settings, never values', () => {
  const lines: Array<[string, string]> = [];
  const log = {
    log: (m: string) => lines.push(['log', m]),
    warn: (m: string) => lines.push(['warn', m]),
    error: (m: string) => lines.push(['error', m]),
  };
  logPaddleConfigStatus({ ...fullEnv, PADDLE_ENV: '' }, log);
  assert.equal(lines.length, 1);
  assert.equal(lines[0][0], 'error');
  assert.match(lines[0][1], /Checkout is OFF/);
  assert.match(lines[0][1], /PADDLE_ENV/);
  assert.ok(!lines[0][1].includes(fullEnv.PADDLE_API_KEY!));
  assert.ok(!lines[0][1].includes(SECRET));

  lines.length = 0;
  logPaddleConfigStatus({ ...fullEnv, PADDLE_MONTHLY_PRICE_USD: '', PADDLE_PRICE_ID_1M: 'pri_01ok' }, log);
  assert.deepEqual(lines.map((l) => l[0]), ['log', 'warn']);
  assert.match(lines[0][1], /Checkout is on \(sandbox/);
  assert.match(lines[1][1], /PADDLE_PRICE_ID_3M, PADDLE_PRICE_ID_6M, PADDLE_PRICE_ID_12M/);
  assert.ok(!lines.some((l) => l[1].includes('pri_01ok') || l[1].includes('test_clienttoken')));
});

test('config: bad values keep Paddle off', () => {
  assert.equal(isPaddleConfigured({ ...fullEnv, PADDLE_ENV: 'live' }), false);
  assert.equal(isPaddleConfigured({ ...fullEnv, PADDLE_PRODUCT_ID: 'pri_123' }), false);
  assert.equal(isPaddleConfigured({ ...fullEnv, PADDLE_MONTHLY_PRICE_USD: '9.99' }), false);
  assert.equal(isPaddleConfigured({ ...fullEnv, PADDLE_MONTHLY_PRICE_USD: '0' }), false);
  assert.equal(isPaddleConfigured({ ...fullEnv, PADDLE_MONTHLY_PRICE_USD: 'abc' }), false);
});

test('config: a sandbox key with PADDLE_ENV=production (or a live key in sandbox) is refused', () => {
  assert.equal(isPaddleConfigured({ ...fullEnv, PADDLE_ENV: 'production' }), false);
  assert.equal(isPaddleConfigured({ ...fullEnv, PADDLE_API_KEY: 'pdl_live_apikey' }), false);
  assert.equal(
    isPaddleConfigured({
      ...fullEnv,
      PADDLE_ENV: 'production',
      PADDLE_API_KEY: 'pdl_live_apikey',
      PADDLE_CLIENT_TOKEN: 'live_token',
    }),
    true
  );
});

test('config: the public config carries the client token and price, never the API key or secret', () => {
  const pub = getPaddlePublicConfig(fullEnv);
  assert.equal(pub.enabled, true);
  const text = JSON.stringify(pub);
  assert.ok(!text.includes(fullEnv.PADDLE_API_KEY!));
  assert.ok(!text.includes(SECRET));
  assert.ok(text.includes('test_clienttoken'));
  assert.ok(text.includes('"monthlyPriceUsd":10'));
});

// ------------------------------------------------------------------ webhook signature

const body = JSON.stringify({ event_id: 'evt_01abc', event_type: 'transaction.completed', data: { id: 'txn_01' } });
const now = 1_800_000_000;

test('signature: a correctly signed body passes', () => {
  const header = signPaddleBodyForTest(body, SECRET, now);
  assert.equal(verifyPaddleSignature(body, header, SECRET, { nowSeconds: now }), true);
  assert.equal(verifyPaddleSignature(Buffer.from(body), header, SECRET, { nowSeconds: now + 30 }), true);
});

test('signature: a changed body, wrong secret or missing header fails', () => {
  const header = signPaddleBodyForTest(body, SECRET, now);
  assert.equal(verifyPaddleSignature(body.replace('txn_01', 'txn_02'), header, SECRET, { nowSeconds: now }), false);
  assert.equal(verifyPaddleSignature(body, header, 'another-secret', { nowSeconds: now }), false);
  assert.equal(verifyPaddleSignature(body, undefined, SECRET, { nowSeconds: now }), false);
  assert.equal(verifyPaddleSignature(body, '', SECRET, { nowSeconds: now }), false);
  assert.equal(verifyPaddleSignature(body, header, '', { nowSeconds: now }), false);
});

test('signature: an old or future timestamp is refused (replay window)', () => {
  const header = signPaddleBodyForTest(body, SECRET, now);
  assert.equal(verifyPaddleSignature(body, header, SECRET, { nowSeconds: now + 61 }), false);
  assert.equal(verifyPaddleSignature(body, header, SECRET, { nowSeconds: now - 61 }), false);
});

test('signature: a re-signed timestamp without the secret fails', () => {
  const header = signPaddleBodyForTest(body, SECRET, now - 3600);
  const forged = header.replace(`ts=${now - 3600}`, `ts=${now}`);
  assert.equal(verifyPaddleSignature(body, forged, SECRET, { nowSeconds: now }), false);
});

test('signature: any one matching h1 passes (Paddle sends two while a secret is rotated)', () => {
  const good = crypto.createHmac('sha256', SECRET).update(`${now}:${body}`).digest('hex');
  const header = `ts=${now};h1=${'0'.repeat(64)};h1=${good}`;
  assert.equal(verifyPaddleSignature(body, header, SECRET, { nowSeconds: now }), true);
});

test('signature: malformed headers fail without throwing', () => {
  for (const header of ['garbage', 'ts=abc;h1=00', `ts=${now}`, `h1=${'a'.repeat(64)}`, `ts=${now};h1=zz`, 'x'.repeat(2000)]) {
    assert.equal(verifyPaddleSignature(body, header, SECRET, { nowSeconds: now }), false, header.slice(0, 30));
  }
});

// ------------------------------------------------------------------ CSP

test('csp: nothing from Paddle is allowed when Paddle is off', () => {
  const ctx = {
    frameAncestors: ["'self'"],
    allowInlineScripts: false,
    realtimeOrigins: [],
    paddle: paddleCspOrigins(null),
  };
  assert.ok(!buildEnforcedCsp(ctx).includes('paddle.com'));
  assert.ok(!buildReportOnlyCsp(ctx).includes('paddle.com'));
  const withoutField = { frameAncestors: ["'self'"], allowInlineScripts: false, realtimeOrigins: [] };
  assert.ok(!buildEnforcedCsp(withoutField).includes('paddle.com'));
});

test('csp: sandbox allows the Paddle script and the sandbox checkout frame only', () => {
  const csp = buildEnforcedCsp({
    frameAncestors: ["'self'"],
    allowInlineScripts: false,
    realtimeOrigins: [],
    paddle: paddleCspOrigins('sandbox'),
  });
  const directive = (name: string) => csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? '';
  assert.ok(directive('script-src').includes('https://cdn.paddle.com'));
  assert.ok(directive('frame-src').includes('https://sandbox-buy.paddle.com'));
  assert.ok(!directive('frame-src').includes('https://buy.paddle.com'));
  assert.ok(!directive('frame-ancestors').includes('paddle'));
});

test('csp: production allows the live checkout frame', () => {
  const origins = paddleCspOrigins('production');
  assert.deepEqual(origins.frame, ['https://buy.paddle.com']);
  assert.ok(origins.connect.includes('https://checkout-service.paddle.com'));
});

// ------------------------------------------------------------------ USD prices

test('usd prices: the setting must be a whole number of dollars between 1 and 1000', () => {
  assert.equal(parseMonthlyPriceUsd('12'), 12);
  assert.equal(parseMonthlyPriceUsd(' 12 '), 12);
  for (const bad of [undefined, null, '', '0', '-5', '12.5', '1001', 'ten']) {
    assert.equal(parseMonthlyPriceUsd(bad), null, String(bad));
  }
});

test('usd prices: packs use the same formulas as the EGP prices', () => {
  const egp = getDurationPlans(10);
  const table = getUsdPriceTable(10, new Date('2027-01-05T12:00:00Z'));
  for (const plan of egp) assert.equal(table[plan.key], plan.priceEgp, plan.key);
  const oneMonth = resolveUsdPlan('1m', 10);
  assert.ok(oneMonth);
  assert.equal(oneMonth!.priceUsd, 10);
  assert.equal(oneMonth!.amountCents, 1000);
  assert.equal(resolveUsdPlan('not-a-plan', 10), null);
});

test('usd prices: formatting', () => {
  assert.equal(formatUsd(10), '$10');
  assert.equal(formatUsd(6.5), '$6.50');
  assert.equal(formatUsd(1234), '$1,234');
});
