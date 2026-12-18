import assert from 'node:assert/strict';
import test from 'node:test';
import { getPaddleConfig } from './paddleConfig.ts';
import { buildPaddleSubscriptionTransactionBody, checkSubscriptionCheckoutTransaction, type PaddleCatalogPrice } from './paddleSubscriptions.ts';
import { clearPaddleDiscountCacheForTest, discountedCents, getSaleDiscountId, isSalePercent } from './paddleDiscounts.ts';

const PRODUCT = 'pro_01testproduct';
const cfg = getPaddleConfig({
  PADDLE_ENV: 'sandbox',
  PADDLE_API_KEY: 'pdl_sdbx_apikey_test',
  PADDLE_CLIENT_TOKEN: 'test_clienttoken',
  PADDLE_WEBHOOK_SECRET: 'pdl_ntfset_test_only_secret',
  PADDLE_PRODUCT_ID: PRODUCT,
  PADDLE_PRICE_ID_1M: 'pri_01monthly',
} as NodeJS.ProcessEnv);

test('sale percentages: whole numbers from 1 to 90 only', () => {
  assert.equal(isSalePercent(50), true);
  assert.equal(isSalePercent(0), false);
  assert.equal(isSalePercent(95), false);
  assert.equal(isSalePercent(12.5), false);
  assert.equal(isSalePercent('50'), false);
});

test('discountedCents: $10 at 50% off is $5', () => {
  assert.equal(discountedCents(1000, 50), 500);
  assert.equal(discountedCents(999, 50), 500);
  assert.equal(discountedCents(2700, 20), 2160);
});

test('the sale discount is created once as a first-payment-only percentage discount', async () => {
  clearPaddleDiscountCacheForTest();
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ data: { id: 'dsc_01sale' } }), { status: 201 });
  }) as unknown as typeof fetch;
  const ends = new Date(Date.now() + 23 * 3_600_000);
  const a = await getSaleDiscountId(cfg, { percent: 50, endsAt: ends }, fetchImpl);
  const b = await getSaleDiscountId(cfg, { percent: 50, endsAt: ends }, fetchImpl);
  assert.equal(a, 'dsc_01sale');
  assert.equal(b, 'dsc_01sale');
  assert.equal(calls.length, 1, 'the second ask is answered from memory');
  assert.match(calls[0].url, /\/discounts$/);
  assert.equal(calls[0].body.type, 'percentage');
  assert.equal(calls[0].body.amount, '50');
  assert.equal(calls[0].body.enabled_for_checkout, false, 'no code box: it is never typed in');
  assert.equal(calls[0].body.maximum_recurring_intervals, 1, 'renewals are not discounted');
  assert.equal(calls[0].body.expires_at, ends.toISOString());
});

test('a bad percentage never reaches Paddle', async () => {
  clearPaddleDiscountCacheForTest();
  let called = false;
  const fetchImpl = (async () => {
    called = true;
    return new Response('{}');
  }) as unknown as typeof fetch;
  await assert.rejects(getSaleDiscountId(cfg, { percent: 100, endsAt: null }, fetchImpl));
  assert.equal(called, false);
});

const price = {
  key: '1m',
  priceId: 'pri_01monthly',
  name: 'Monthly',
  trialDays: 3,
  amountCents: 1000,
  months: 1,
  billingCycle: { interval: 'month', frequency: 1 },
  taxMode: 'account_setting',
  unitPriceOverrides: [],
} as unknown as PaddleCatalogPrice;

test('the checkout transaction carries the sale discount, named in custom_data', () => {
  const body = buildPaddleSubscriptionTransactionBody({
    price,
    productId: PRODUCT,
    withTrial: false,
    paymentId: 7,
    userId: 3,
    specialReference: 'satlyps-3-1m-x',
    discountId: 'dsc_01sale',
  });
  assert.equal((body as Record<string, unknown>).discount_id, 'dsc_01sale');
  assert.equal(body.custom_data.satlyprep_discount_id, 'dsc_01sale');
  const none = buildPaddleSubscriptionTransactionBody({
    price,
    productId: PRODUCT,
    withTrial: false,
    paymentId: 7,
    userId: 3,
    specialReference: 'satlyps-3-1m-x',
  });
  assert.equal('discount_id' in none, false);
  assert.equal('satlyprep_discount_id' in none.custom_data, false);
});

const payment = { id: 11, externalInvoiceId: 'txn_01abc', specialReference: 'satlyps-3-1m-x', planId: '1m' };
function tx(discountId: string | null, attached?: string) {
  return {
    id: 'txn_01abc',
    status: 'completed',
    subscription_id: 'sub_01xyz',
    discount_id: discountId,
    custom_data: {
      satlyprep_payment_id: '11',
      satlyprep_reference: 'satlyps-3-1m-x',
      ...(attached ? { satlyprep_discount_id: attached } : {}),
    },
    items: [{ quantity: 1, price: { product_id: PRODUCT, billing_cycle: { interval: 'month', frequency: 1 } } }],
  };
}

test('the webhook accepts only the discount the server attached, never another', () => {
  assert.equal(checkSubscriptionCheckoutTransaction(tx('dsc_01sale', 'dsc_01sale'), payment, PRODUCT).ok, true);
  const other = checkSubscriptionCheckoutTransaction(tx('dsc_01other', 'dsc_01sale'), payment, PRODUCT);
  assert.equal(other.ok, false);
  const unattached = checkSubscriptionCheckoutTransaction(tx('dsc_01sale'), payment, PRODUCT);
  assert.equal(unattached.ok, false);
  assert.equal(checkSubscriptionCheckoutTransaction(tx(null), payment, PRODUCT).ok, true);
});
