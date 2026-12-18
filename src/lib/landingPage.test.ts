import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isWaitingForHomeDecision, landingPricing, shouldShowLanding } from './landingPage.ts';
import { getDurationPlans } from './subscriptionPlans.ts';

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

test('landing prices match the Subscribe screen plans (EGP)', () => {
  const pricing = landingPricing({
    monthlyPriceEgp: 250,
    monthlyPriceUsd: null,
    visitorCurrency: 'EGP',
    formatEgp: (n) => `${n} EGP`,
    egpIsConverted: false,
  });
  const plans = getDurationPlans(250);
  assert.equal(pricing.currency, 'EGP');
  assert.equal(pricing.isEstimate, false);
  assert.deepEqual(
    pricing.plans.map((p) => [p.key, p.price, p.savingsPct]),
    plans.map((p) => [p.key, `${p.priceEgp} EGP`, p.savingsPct])
  );
});

test('visitors outside Egypt see USD when Paddle is set up, else converted EGP marked as an estimate', () => {
  const usd = landingPricing({
    monthlyPriceEgp: 250,
    monthlyPriceUsd: 10,
    visitorCurrency: 'USD',
    formatEgp: (n) => `${n} EGP`,
    egpIsConverted: true,
  });
  assert.equal(usd.currency, 'USD');
  assert.equal(usd.isEstimate, false);
  assert.equal(usd.plans[0].price, '$10');

  const egyptWithPaddle = landingPricing({
    monthlyPriceEgp: 250,
    monthlyPriceUsd: 10,
    visitorCurrency: 'EGP',
    formatEgp: (n) => `${n} EGP`,
    egpIsConverted: false,
  });
  assert.equal(egyptWithPaddle.currency, 'EGP');

  const converted = landingPricing({
    monthlyPriceEgp: 250,
    monthlyPriceUsd: null,
    visitorCurrency: 'USD',
    formatEgp: () => '≈ $5',
    egpIsConverted: true,
  });
  assert.equal(converted.currency, 'EGP');
  assert.equal(converted.isEstimate, true);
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
  // Prices come from landingPricing, not typed into the page.
  assert.doesNotMatch(src, /\d+\s*EGP/);
});

test('with auto-renewing Paddle plans, USD visitors see the catalog prices and savings', () => {
  const pricing = landingPricing({
    monthlyPriceEgp: 250,
    monthlyPriceUsd: 10,
    usdSubscriptionPlans: [
      { key: '1m', months: 1, amountCents: 1000 },
      { key: '3m', months: 3, amountCents: 2700 },
      { key: '12m', months: 12, amountCents: 7800 },
    ],
    visitorCurrency: 'USD',
    formatEgp: (n) => `${n} EGP`,
    egpIsConverted: true,
  });
  assert.equal(pricing.currency, 'USD');
  assert.equal(pricing.recurring, true);
  assert.deepEqual(
    pricing.plans.map((p) => [p.key, p.price, p.savingsPct]),
    [
      ['1m', '$10', 0],
      ['3m', '$27', 10],
      ['12m', '$78', 35],
    ]
  );
});
