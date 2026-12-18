import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePublicSale } from './paddlePublicConfig.ts';
import { landingPricing } from './landingPage.ts';
import { formatTimeLeft } from '../components/SaleUi.tsx';

const soon = new Date(Date.now() + 23 * 3_600_000).toISOString();

test('parsePublicSale reads a valid sale and drops anything odd', () => {
  const ok = parsePublicSale({ percent: 50, discountId: 'dsc_01abc', endsAt: soon, title: 'Sale' });
  assert.equal(ok?.percent, 50);
  assert.equal(ok?.discountId, 'dsc_01abc');
  assert.equal(parsePublicSale(null), null);
  assert.equal(parsePublicSale({ percent: 0, discountId: 'dsc_01abc', endsAt: soon }), null);
  assert.equal(parsePublicSale({ percent: 50, discountId: 'nope', endsAt: soon }), null);
  assert.equal(parsePublicSale({ percent: 50, discountId: 'dsc_01abc', endsAt: new Date(Date.now() - 1000).toISOString() }), null, 'an ended sale is not shown');
  assert.equal(parsePublicSale({ percent: 50, discountId: 'dsc_01abc', endsAt: null })?.endsAt, null);
});

test('the landing page lists the sale price next to the normal one', () => {
  const p = landingPricing({
    plans: [{ key: '1m', priceId: 'pri_m' }],
    pricesByPriceId: { pri_m: '$10.00' },
    salePricesByPriceId: { pri_m: '$5.00' },
  });
  assert.equal(p.plans[0].price, '$10.00');
  assert.equal(p.plans[0].salePrice, '$5.00');
  assert.equal(p.monthlySalePrice, '$5.00');
  const none = landingPricing({ plans: [{ key: '1m', priceId: 'pri_m' }], pricesByPriceId: { pri_m: '$10.00' } });
  assert.equal('salePrice' in none.plans[0], false);
});

test('the countdown reads like "23h 12m"', () => {
  assert.equal(formatTimeLeft({ hours: 23, minutes: 12, seconds: 5 }), '23h 12m');
  assert.equal(formatTimeLeft({ hours: 0, minutes: 12, seconds: 4 }), '12m 04s');
  assert.equal(formatTimeLeft({ hours: 53, minutes: 0, seconds: 0 }), '2d 5h');
});
