import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isWaitingForHomeDecision, landingPricing, shouldShowLanding } from './landingPage.ts';

const root = path.resolve(import.meta.dirname, '../..');

test('signed-out visitors on the bare home address see the landing page', () => {
  for (const hash of ['', '#', '#main-content', '#menu']) {
    assert.equal(
      shouldShowLanding({ authResolved: true, signedIn: false, route: 'dashboard', hash }),
      true,
      `hash "${hash}"`
    );
  }
});

test('signed-in students and explicit screens never get the landing page', () => {
  assert.equal(
    shouldShowLanding({ authResolved: true, signedIn: true, route: 'dashboard', hash: '' }),
    false
  );
  // The in-app Home link (#dashboard) keeps the dashboard for signed-out visitors.
  assert.equal(
    shouldShowLanding({ authResolved: true, signedIn: false, route: 'dashboard', hash: '#dashboard' }),
    false
  );
  for (const route of ['terms', 'privacy', 'refund-policy', 'contact', 'subscribe', 'not-found']) {
    assert.equal(
      shouldShowLanding({ authResolved: true, signedIn: false, route, hash: `#${route}` }),
      false,
      route
    );
  }
});

test('nothing is decided until sign-in state is known', () => {
  assert.equal(
    shouldShowLanding({ authResolved: false, signedIn: false, route: 'dashboard', hash: '' }),
    false
  );
  assert.equal(isWaitingForHomeDecision({ authResolved: false, route: 'dashboard', hash: '' }), true);
  assert.equal(isWaitingForHomeDecision({ authResolved: true, route: 'dashboard', hash: '' }), false);
  // Other screens render straight away, as before.
  assert.equal(
    isWaitingForHomeDecision({ authResolved: false, route: 'dashboard', hash: '#dashboard' }),
    false
  );
  assert.equal(isWaitingForHomeDecision({ authResolved: false, route: 'terms', hash: '#terms' }), false);
});

test('landing prices are the plans the server sells, with Paddle\'s formatted totals as they are', () => {
  const pricing = landingPricing({
    plans: [
      { key: '12m', priceId: 'pri_year' },
      { key: '1m', priceId: 'pri_month' },
      { key: '3m', priceId: 'pri_quarter' },
    ],
    pricesByPriceId: { pri_month: '£8.00', pri_quarter: '£22.00', pri_year: '£62.00' },
  });
  // Order and labels come from src/lib/proPlans.ts; a plan with no price id (6m) is left out.
  assert.deepEqual(
    pricing.plans.map((p) => [p.key, p.title, p.price]),
    [
      ['1m', 'Monthly', '£8.00'],
      ['3m', '3 months', '£22.00'],
      ['12m', 'Yearly', '£62.00'],
    ]
  );
  assert.equal(pricing.monthlyPrice, '£8.00');
  assert.equal(pricing.plans.find((p) => p.key === '12m')?.badge, 'Best value');
});

test('landing prices stay empty (never made up) until Paddle answers, and with checkout off', () => {
  const loading = landingPricing({ plans: [{ key: '1m', priceId: 'pri_month' }], pricesByPriceId: {} });
  assert.equal(loading.plans[0].price, null);
  assert.equal(loading.monthlyPrice, null);
  assert.deepEqual(landingPricing({ plans: null, pricesByPriceId: {} }), { plans: [], monthlyPrice: null });
});

test('the landing page links the legal pages and makes no unchecked claims', () => {
  const src = fs.readFileSync(path.join(root, 'src/pages/LandingPage.tsx'), 'utf8');
  for (const route of ['terms', 'privacy', 'refund-policy', 'contact']) {
    assert.ok(src.includes(`route: '${route}'`), `footer has no link to #${route}`);
  }
  assert.match(src, /not affiliated with/);
  // No invented social proof or score promises.
  for (const phrase of [/\d[\d,]*\+?\s+students/i, /guarantee/i, /official (SAT|College Board) questions/i, /testimonial/i]) {
    assert.doesNotMatch(src, phrase);
  }
  // Prices come from Paddle through landingPricing, not typed into the page, and Egypt and EGP
  // are not mentioned.
  assert.doesNotMatch(src, /\d+\s*EGP|\bEGP\b|Egypt/);
  assert.doesNotMatch(src, /\$\d/);
});
