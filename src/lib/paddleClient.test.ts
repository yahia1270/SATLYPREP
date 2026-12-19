import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCheckoutSettings,
  buildPricePreviewRequest,
  formattedTotalsByPriceId,
  loadPaddle,
  paymentLinkTransactionId,
} from './paddleClient.ts';

// Pure tests for the browser side of Paddle checkout. Paddle.js itself is never loaded here.

test('checkout opens as an overlay with the one-page variant, no discount box and no logout', () => {
  assert.deepEqual(buildCheckoutSettings(), {
    displayMode: 'overlay',
    variant: 'one-page',
    allowLogout: false,
    showAddDiscounts: false,
  });
  const withReturn = buildCheckoutSettings({ successUrl: 'https://example.test/payment-result/7', theme: 'dark' });
  assert.equal(withReturn.displayMode, 'overlay');
  assert.equal(withReturn.variant, 'one-page');
  assert.equal(withReturn.successUrl, 'https://example.test/payment-result/7');
  assert.equal(withReturn.theme, 'dark');
});

test('price preview sends only the price ids, quantity 1, and never a country or address', () => {
  const request = buildPricePreviewRequest(['pri_01a', 'pri_01b']);
  assert.deepEqual(request, {
    items: [
      { priceId: 'pri_01a', quantity: 1 },
      { priceId: 'pri_01b', quantity: 1 },
    ],
  });
  const text = JSON.stringify(request);
  assert.doesNotMatch(text, /address|country|countryCode|unknown/i);
});

test("prices are Paddle's own formatted totals, keyed by price id, with no math or re-formatting", () => {
  const totals = formattedTotalsByPriceId({
    data: {
      currencyCode: 'GBP',
      details: {
        lineItems: [
          { price: { id: 'pri_01month' }, formattedTotals: { total: '£8.00', subtotal: '£6.67', tax: '£1.33' } },
          { price: { id: 'pri_01year' }, formattedTotals: { total: '£62.00' } },
          { price: { id: 'pri_01broken' }, formattedTotals: { total: '' } },
          { formattedTotals: { total: '£1.00' } },
        ],
      },
    },
  });
  assert.deepEqual(totals, { pri_01month: '£8.00', pri_01year: '£62.00' });
  assert.deepEqual(formattedTotalsByPriceId({}), {});
});

test('a Paddle payment link transaction id is read only when it looks like one', () => {
  assert.equal(paymentLinkTransactionId('?_ptxn=txn_01abcdefghijk'), 'txn_01abcdefghijk');
  assert.equal(paymentLinkTransactionId('?a=1&_ptxn=txn_01ABCDEFGHIJK'), 'txn_01ABCDEFGHIJK');
  assert.equal(paymentLinkTransactionId(''), null);
  assert.equal(paymentLinkTransactionId('?_ptxn=txn_short'), null);
  assert.equal(paymentLinkTransactionId('?_ptxn=javascript:alert(1)'), null);
  assert.equal(paymentLinkTransactionId('?_ptxn=txn_01abcdefghijk%22onload'), null);
});

test('Paddle.js is never loaded with a missing or unknown environment', async () => {
  for (const env of ['', 'unknown', 'live'] as const) {
    await assert.rejects(() => loadPaddle(env as never, 'test_token'), /not set up correctly/);
  }
});

test('retainCustomer: only a Paddle customer id becomes pwCustomer', async () => {
  const { retainCustomer } = await import('./paddleClient.ts');
  assert.deepEqual(retainCustomer('ctm_01abc'), { id: 'ctm_01abc' });
  assert.equal(retainCustomer('student@example.com'), undefined);
  assert.equal(retainCustomer('42'), undefined);
  assert.equal(retainCustomer(null), undefined);
});
