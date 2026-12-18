import assert from 'node:assert/strict';
import test from 'node:test';
import { getPaddleConfig, getPaddlePublicConfig, isPaddleConfigured } from './paddleConfig.ts';
import {
  buildPaddleSubscriptionTransactionBody,
  checkSubscriptionCheckoutTransaction,
  clearPaddleCatalogCacheForTest,
  getPaddlePublicPricing,
  computeAccessFromPaddleSubscription,
  isPaddlePortalUrl,
  paddleSubscriptionMirror,
  PADDLE_PAST_DUE_GRACE_MS,
  PADDLE_RENEWAL_BUFFER_MS,
  paddleRenewalDate,
  planKeyFromPaddleSubscription,
  validateCatalogPrice,
} from './paddleSubscriptions.ts';
import { PADDLE_CUSTOMER_EVENTS, parsePaddleCustomer } from './paddleCustomers.ts';

// Pure tests for auto-renewing Paddle plans: settings, catalog checks, the checkout body,
// subscription state -> access, and the portal link check. No database and no calls to Paddle.

const PRODUCT = 'pro_01testproduct';
const baseEnv = {
  PADDLE_ENV: 'sandbox',
  PADDLE_API_KEY: 'pdl_sdbx_apikey_test',
  PADDLE_CLIENT_TOKEN: 'test_clienttoken',
  PADDLE_WEBHOOK_SECRET: 'pdl_ntfset_test_only_secret',
  PADDLE_PRODUCT_ID: PRODUCT,
} as NodeJS.ProcessEnv;

function catalogPrice(over: Record<string, unknown> = {}) {
  return {
    id: 'pri_01monthly',
    product_id: PRODUCT,
    status: 'active',
    name: 'Monthly',
    description: 'SatlyPrep Pro monthly',
    tax_mode: 'account_setting',
    billing_cycle: { interval: 'month', frequency: 1 },
    trial_period: { interval: 'day', frequency: 3, requires_payment_method: true },
    unit_price: { amount: '1000', currency_code: 'USD' },
    unit_price_overrides: [{ country_codes: ['GB'], unit_price: { amount: '800', currency_code: 'GBP' } }],
    quantity: { minimum: 1, maximum: 1 },
    ...over,
  };
}

// ------------------------------------------------------------------ settings

test('config: price ids switch Paddle to auto-renewing plans without a monthly USD price', () => {
  const env = { ...baseEnv, PADDLE_PRICE_ID_1M: 'pri_01monthly', PADDLE_PRICE_ID_12M: 'pri_01yearly' };
  const cfg = getPaddleConfig(env);
  assert.equal(cfg.enabled, true, cfg.problems.join('; '));
  assert.equal(cfg.mode, 'subscription');
  assert.deepEqual(cfg.subscriptionPriceIds, { '1m': 'pri_01monthly', '12m': 'pri_01yearly' });
  // The old one-time public config is not used in this mode.
  assert.deepEqual(getPaddlePublicConfig(env), { enabled: false });
});

test('config: without price ids it stays one-time and still needs the monthly USD price', () => {
  assert.equal(getPaddleConfig({ ...baseEnv, PADDLE_MONTHLY_PRICE_USD: '10' }).mode, 'one_time');
  assert.equal(isPaddleConfigured({ ...baseEnv, PADDLE_MONTHLY_PRICE_USD: '10' }), true);
  assert.equal(isPaddleConfigured(baseEnv), false);
});

test('config: a malformed price id keeps Paddle off and names the setting', () => {
  const env = { ...baseEnv, PADDLE_PRICE_ID_3M: 'pro_wrongkind' };
  const cfg = getPaddleConfig(env);
  assert.equal(cfg.enabled, false);
  assert.ok(cfg.problems.some((p) => p.startsWith('PADDLE_PRICE_ID_3M')));
});

// ------------------------------------------------------------------ catalog checks

test('catalog: a correct monthly price is accepted with its trial and country prices', () => {
  const r = validateCatalogPrice('1m', 'pri_01monthly', catalogPrice(), PRODUCT);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.price.amountCents, 1000);
  assert.equal(r.price.trialDays, 3);
  assert.equal(r.price.months, 1);
  assert.equal(r.price.unitPriceOverrides.length, 1);
});

test('catalog: yearly and 3/6-month cycles map to the right plans', () => {
  assert.equal(validateCatalogPrice('12m', 'pri_01y', catalogPrice({ id: 'pri_01y', billing_cycle: { interval: 'year', frequency: 1 } }), PRODUCT).ok, true);
  assert.equal(validateCatalogPrice('3m', 'pri_01q', catalogPrice({ id: 'pri_01q', billing_cycle: { interval: 'month', frequency: 3 } }), PRODUCT).ok, true);
  assert.equal(validateCatalogPrice('6m', 'pri_01h', catalogPrice({ id: 'pri_01h', billing_cycle: { interval: 'month', frequency: 6 } }), PRODUCT).ok, true);
});

test('catalog: prices that are not ours or not right are refused', () => {
  const reason = (key: '1m' | '3m', raw: unknown) => {
    const r = validateCatalogPrice(key, 'pri_01monthly', raw, PRODUCT);
    return r.ok ? 'ok' : r.reason;
  };
  assert.equal(reason('1m', catalogPrice({ id: 'pri_other' })), 'price_id_mismatch');
  assert.equal(reason('1m', catalogPrice({ product_id: 'pro_someoneelse' })), 'wrong_product');
  assert.equal(reason('1m', catalogPrice({ status: 'archived' })), 'price_not_active');
  assert.equal(reason('3m', catalogPrice()), 'billing_cycle_mismatch');
  assert.equal(reason('1m', catalogPrice({ billing_cycle: null })), 'billing_cycle_mismatch');
  assert.equal(reason('1m', catalogPrice({ unit_price: { amount: '1000', currency_code: 'EUR' } })), 'base_currency_not_usd');
  assert.equal(reason('1m', catalogPrice({ unit_price: { amount: '0', currency_code: 'USD' } })), 'bad_amount');
  assert.equal(reason('1m', catalogPrice({ quantity: { minimum: 1, maximum: 100 } })), 'quantity_not_fixed');
  assert.equal(reason('1m', catalogPrice({ trial_period: { interval: 'month', frequency: 1 } })), 'trial_too_long');
  assert.equal(reason('1m', catalogPrice({ trial_period: { interval: 'day', frequency: 14 } })), 'trial_too_long');
  assert.equal(reason('1m', catalogPrice({ trial_period: null })), 'ok');
});

// ------------------------------------------------------------------ checkout body

function checkedPrice() {
  const r = validateCatalogPrice('1m', 'pri_01monthly', catalogPrice(), PRODUCT);
  if (!r.ok) throw new Error(r.reason);
  return r.price;
}

test('checkout body: trial-eligible students get the catalog price (with its trial)', () => {
  const body = buildPaddleSubscriptionTransactionBody({
    price: checkedPrice(),
    productId: PRODUCT,
    withTrial: true,
    paymentId: 7,
    userId: 3,
    specialReference: 'satlyps-3-1m-x',
  });
  assert.deepEqual(body.items, [{ price_id: 'pri_01monthly', quantity: 1 }]);
  assert.equal(body.collection_mode, 'automatic');
  assert.equal((body as Record<string, unknown>).currency_code, undefined, 'local prices must apply');
  assert.deepEqual(body.custom_data, {
    satlyprep_payment_id: '7',
    satlyprep_user_id: '3',
    satlyprep_reference: 'satlyps-3-1m-x',
    satlyprep_plan: '1m',
  });
});

test('checkout body: everyone else gets the same price with no trial, so they pay now', () => {
  const body = buildPaddleSubscriptionTransactionBody({
    price: checkedPrice(),
    productId: PRODUCT,
    withTrial: false,
    paymentId: 7,
    userId: 3,
    specialReference: 'satlyps-3-1m-x',
  });
  const item = body.items[0] as { quantity: number; price: Record<string, any> };
  assert.equal(item.quantity, 1);
  assert.equal(item.price.trial_period, null);
  assert.equal(item.price.product_id, PRODUCT);
  assert.deepEqual(item.price.billing_cycle, { interval: 'month', frequency: 1 });
  assert.deepEqual(item.price.unit_price, { amount: '1000', currency_code: 'USD' });
  assert.equal(item.price.unit_price_overrides.length, 1);
  assert.deepEqual(item.price.quantity, { minimum: 1, maximum: 1 });
});

// ------------------------------------------------------------------ subscription -> access

const NOW = new Date('2027-01-10T12:00:00Z');
const period = { starts_at: '2027-01-01T00:00:00Z', ends_at: '2027-02-01T00:00:00Z' };

test('access: active gives Pro through the paid period plus a small renewal buffer', () => {
  const a = computeAccessFromPaddleSubscription({ status: 'active', current_billing_period: period }, { now: NOW });
  assert.ok(a);
  assert.equal(a.plan, 'premium');
  assert.equal(a.status, 'active');
  assert.equal(a.autoRenew, true);
  assert.equal(a.currentPeriodEnd?.getTime(), new Date(period.ends_at).getTime() + PADDLE_RENEWAL_BUFFER_MS);
});

test('access: a scheduled cancel keeps Pro until exactly that date and stops renewing', () => {
  const a = computeAccessFromPaddleSubscription(
    { status: 'active', current_billing_period: period, scheduled_change: { action: 'cancel', effective_at: period.ends_at } },
    { now: NOW }
  );
  assert.ok(a);
  assert.equal(a.plan, 'premium');
  assert.equal(a.autoRenew, false);
  assert.equal(a.cancelAtPeriodEnd, true);
  assert.equal(a.currentPeriodEnd?.toISOString(), new Date(period.ends_at).toISOString());
});

test('access: trialing gives Pro until the trial ends, capped by an earlier site trial', () => {
  const trial = { starts_at: '2027-01-10T00:00:00Z', ends_at: '2027-01-13T00:00:00Z' };
  const a = computeAccessFromPaddleSubscription({ status: 'trialing', current_billing_period: trial }, { now: NOW });
  assert.equal(a?.status, 'trialing');
  assert.equal(a?.plan, 'premium');
  const cap = new Date('2027-01-11T00:00:00Z');
  const capped = computeAccessFromPaddleSubscription({ status: 'trialing', current_billing_period: trial }, { now: NOW, siteTrialCap: cap });
  assert.equal(capped?.currentPeriodEnd?.toISOString(), cap.toISOString());
});

test('access: past_due keeps Pro for a short grace and does not restart it on each event', () => {
  const first = computeAccessFromPaddleSubscription({ status: 'past_due', current_billing_period: period }, { now: NOW });
  assert.equal(first?.status, 'past_due');
  assert.equal(first?.gracePeriodEndsAt?.getTime(), NOW.getTime() + PADDLE_PAST_DUE_GRACE_MS);
  const later = new Date(NOW.getTime() + 24 * 3600_000);
  const again = computeAccessFromPaddleSubscription(
    { status: 'past_due', current_billing_period: period },
    { now: later, existingGraceEndsAt: first!.gracePeriodEndsAt }
  );
  assert.equal(again?.gracePeriodEndsAt?.getTime(), first!.gracePeriodEndsAt!.getTime());
});

test('access: paused and canceled end Pro; unknown states change nothing', () => {
  assert.equal(computeAccessFromPaddleSubscription({ status: 'paused', current_billing_period: period }, { now: NOW })?.plan, 'free');
  assert.equal(computeAccessFromPaddleSubscription({ status: 'paused', current_billing_period: period }, { now: NOW })?.status, 'suspended');
  const c = computeAccessFromPaddleSubscription({ status: 'canceled', canceled_at: '2027-01-09T00:00:00Z' }, { now: NOW });
  assert.equal(c?.plan, 'free');
  assert.equal(c?.status, 'canceled');
  assert.equal(c?.autoRenew, false);
  assert.equal(computeAccessFromPaddleSubscription({ status: 'something_new' }, { now: NOW }), null);
  assert.equal(computeAccessFromPaddleSubscription({ status: 'active' }, { now: NOW }), null);
});

test('access: a scheduled pause keeps Pro until that date too; trialing with one also keeps Pro', () => {
  const pause = computeAccessFromPaddleSubscription(
    { status: 'active', current_billing_period: period, scheduled_change: { action: 'pause', effective_at: period.ends_at } },
    { now: NOW }
  );
  assert.equal(pause?.plan, 'premium');
  assert.equal(pause?.status, 'active');
  assert.equal(pause?.currentPeriodEnd?.toISOString(), new Date(period.ends_at).toISOString());
  const trial = { starts_at: '2027-01-10T00:00:00Z', ends_at: '2027-01-13T00:00:00Z' };
  const trialCancel = computeAccessFromPaddleSubscription(
    { status: 'trialing', current_billing_period: trial, scheduled_change: { action: 'cancel', effective_at: trial.ends_at } },
    { now: NOW }
  );
  assert.equal(trialCancel?.plan, 'premium');
  assert.equal(trialCancel?.status, 'trialing');
});

test('mirror: price, product and scheduled change come from our own item only', () => {
  const m = paddleSubscriptionMirror(
    {
      items: [
        { price: { id: 'pri_01other', product_id: 'pro_01other' } },
        { price: { id: 'pri_01monthly', product_id: PRODUCT } },
      ],
      scheduled_change: { action: 'cancel', effective_at: '2027-02-01T00:00:00Z', resume_at: null },
    },
    PRODUCT
  );
  assert.equal(m.externalPriceId, 'pri_01monthly');
  assert.equal(m.externalProductId, PRODUCT);
  assert.equal(m.scheduledChangeAction, 'cancel');
  assert.equal(m.scheduledChangeAt?.toISOString(), '2027-02-01T00:00:00.000Z');

  const none = paddleSubscriptionMirror({ items: [{ price: { id: 'pri_01other', product_id: 'pro_01other' } }], scheduled_change: null }, PRODUCT);
  assert.deepEqual(none, { externalPriceId: null, externalProductId: null, scheduledChangeAction: null, scheduledChangeAt: null });
  const odd = paddleSubscriptionMirror({ items: [], scheduled_change: { action: 'drop_tables', effective_at: 'x' } }, PRODUCT);
  assert.equal(odd.scheduledChangeAction, null);
});

test('customers: only customer.created and customer.updated are customer events; ids and fields are checked', () => {
  assert.deepEqual([...PADDLE_CUSTOMER_EVENTS].sort(), ['customer.created', 'customer.updated']);
  const c = parsePaddleCustomer({ id: 'ctm_01abc', email: ' a@example.com ', status: 'active', updated_at: '2027-01-01T00:00:00Z' });
  assert.deepEqual(c, { customerId: 'ctm_01abc', email: 'a@example.com', status: 'active', paddleUpdatedAt: new Date('2027-01-01T00:00:00Z') });
  assert.equal(parsePaddleCustomer({ id: 'sub_01abc', email: 'a@example.com' }), null);
  assert.equal(parsePaddleCustomer({ email: 'a@example.com' }), null);
  const noEmail = parsePaddleCustomer({ id: 'ctm_01abc' });
  assert.equal(noEmail?.email, null);
  assert.equal(noEmail?.paddleUpdatedAt, null);
});

test('renewal date: shown without the buffer, only while the plan renews', () => {
  const end = new Date(new Date(period.ends_at).getTime() + PADDLE_RENEWAL_BUFFER_MS);
  const row = { provider: 'paddle', billingType: 'recurring', autoRenew: true, cancelAtPeriodEnd: false, status: 'active', currentPeriodEnd: end };
  assert.equal(paddleRenewalDate(row), new Date(period.ends_at).toISOString());
  assert.equal(paddleRenewalDate({ ...row, cancelAtPeriodEnd: true }), null);
  assert.equal(paddleRenewalDate({ ...row, autoRenew: false }), null);
  assert.equal(paddleRenewalDate({ ...row, provider: 'paymob' }), null);
  assert.equal(paddleRenewalDate({ ...row, status: 'canceled' }), null);
});

test('plan key: read from our product only', () => {
  const items = (interval: string, frequency: number, product = PRODUCT) => [
    { price: { product_id: product, billing_cycle: { interval, frequency } } },
  ];
  assert.equal(planKeyFromPaddleSubscription({ items: items('month', 1) }, PRODUCT), '1m');
  assert.equal(planKeyFromPaddleSubscription({ items: items('month', 6) }, PRODUCT), '6m');
  assert.equal(planKeyFromPaddleSubscription({ items: items('year', 1) }, PRODUCT), '12m');
  assert.equal(planKeyFromPaddleSubscription({ items: items('month', 1, 'pro_other') }, PRODUCT), null);
  assert.equal(planKeyFromPaddleSubscription({ items: items('week', 1) }, PRODUCT), null);
});

// ------------------------------------------------------------------ checkout transaction check

const payment = { id: 11, externalInvoiceId: 'txn_01abc', specialReference: 'satlyps-3-3m-x', planId: '3m' };
function tx(over: Record<string, unknown> = {}) {
  return {
    id: 'txn_01abc',
    status: 'completed',
    subscription_id: 'sub_01xyz',
    discount_id: null,
    custom_data: { satlyprep_payment_id: '11', satlyprep_reference: 'satlyps-3-3m-x' },
    items: [{ quantity: 1, price: { product_id: PRODUCT, billing_cycle: { interval: 'month', frequency: 3 } } }],
    ...over,
  };
}

test('checkout transaction: only our own completed order links a subscription', () => {
  const ok = checkSubscriptionCheckoutTransaction(tx(), payment, PRODUCT);
  assert.deepEqual(ok, { ok: true, subscriptionId: 'sub_01xyz' });
  const reason = (over: Record<string, unknown>) => {
    const r = checkSubscriptionCheckoutTransaction(tx(over), payment, PRODUCT);
    return r.ok ? 'ok' : r.reason;
  };
  assert.equal(reason({ id: 'txn_other' }), 'transaction_mismatch');
  assert.equal(reason({ status: 'paid' }), 'not_completed');
  assert.equal(reason({ custom_data: { satlyprep_payment_id: '12', satlyprep_reference: 'satlyps-3-3m-x' } }), 'reference_mismatch');
  assert.equal(reason({ discount_id: 'dsc_01' }), 'discount_applied');
  assert.equal(reason({ items: [] }), 'item_mismatch');
  assert.equal(reason({ items: [{ quantity: 2, price: { product_id: PRODUCT, billing_cycle: { interval: 'month', frequency: 3 } } }] }), 'quantity_mismatch');
  assert.equal(reason({ items: [{ quantity: 1, price: { product_id: 'pro_x', billing_cycle: { interval: 'month', frequency: 3 } } }] }), 'wrong_product');
  assert.equal(reason({ items: [{ quantity: 1, price: { product_id: PRODUCT, billing_cycle: { interval: 'month', frequency: 1 } } }] }), 'billing_cycle_mismatch');
  assert.equal(reason({ subscription_id: null }), 'no_subscription');
});

// ------------------------------------------------------------------ portal link

test('portal link: only https links on paddle.com are handed to the browser', () => {
  assert.equal(isPaddlePortalUrl('https://customer-portal.paddle.com/cpl_01abc?token=x'), true);
  assert.equal(isPaddlePortalUrl('https://sandbox-customer-portal.paddle.com/cpl_01abc'), true);
  assert.equal(isPaddlePortalUrl('http://customer-portal.paddle.com/x'), false);
  assert.equal(isPaddlePortalUrl('https://paddle.com.evil.example/x'), false);
  assert.equal(isPaddlePortalUrl('https://evilpaddle.com/x'), false);
  assert.equal(isPaddlePortalUrl('https://user:pw@customer-portal.paddle.com/x'), false);
  assert.equal(isPaddlePortalUrl('javascript:alert(1)'), false);
  assert.equal(isPaddlePortalUrl(null), false);
});

// ------------------------------------------------------------------ public pricing (what the browser gets)

test('public pricing: environment, public token and price ids only; no amounts, API key or secret', async () => {
  const keys = ['PADDLE_ENV', 'PADDLE_API_KEY', 'PADDLE_CLIENT_TOKEN', 'PADDLE_WEBHOOK_SECRET', 'PADDLE_PRODUCT_ID', 'PADDLE_PRICE_ID_1M', 'PADDLE_PRICE_ID_12M', 'PADDLE_MONTHLY_PRICE_USD'];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  Object.assign(process.env, baseEnv, { PADDLE_PRICE_ID_1M: 'pri_01monthly', PADDLE_PRICE_ID_12M: 'pri_01yearly', PADDLE_MONTHLY_PRICE_USD: '' });
  clearPaddleCatalogCacheForTest();
  try {
    const fakeFetch = (async (url: string) => {
      const yearly = String(url).includes('pri_01yearly');
      const body = yearly
        ? catalogPrice({ id: 'pri_01yearly', billing_cycle: { interval: 'year', frequency: 1 }, unit_price: { amount: '7800', currency_code: 'USD' } })
        : catalogPrice();
      return new Response(JSON.stringify({ data: body }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as unknown as typeof fetch;
    const pricing = await getPaddlePublicPricing(fakeFetch);
    assert.deepEqual(pricing, {
      enabled: true,
      environment: 'sandbox',
      clientToken: 'test_clienttoken',
      plans: [
        { key: '1m', priceId: 'pri_01monthly', months: 1, trialDays: 3 },
        { key: '12m', priceId: 'pri_01yearly', months: 12, trialDays: 3 },
      ],
    });
    const text = JSON.stringify(pricing);
    assert.ok(!text.includes('pdl_sdbx_apikey_test'));
    assert.ok(!text.includes('pdl_ntfset_test_only_secret'));
    assert.doesNotMatch(text, /amount|1000|7800/);

    clearPaddleCatalogCacheForTest();
    process.env.PADDLE_ENV = '';
    assert.deepEqual(await getPaddlePublicPricing(fakeFetch), { enabled: false });
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    clearPaddleCatalogCacheForTest();
  }
});
