import assert from 'node:assert/strict';
import test from 'node:test';
import { getProPlan, PRO_PLAN_PERIODS, PRO_PLANS, renewalPeriodLabel } from './proPlans.ts';
import { parsePaddlePublicConfig } from './paddlePublicConfig.ts';

test('the four Pro plans: monthly, 3, 6 and 12 months, each with its own price setting', () => {
  assert.deepEqual(PRO_PLAN_PERIODS, ['1m', '3m', '6m', '12m']);
  assert.deepEqual(
    PRO_PLANS.map((p) => [p.label, p.months, p.priceEnvVar]),
    [
      ['Monthly', 1, 'PADDLE_PRICE_ID_1M'],
      ['3 months', 3, 'PADDLE_PRICE_ID_3M'],
      ['6 months', 6, 'PADDLE_PRICE_ID_6M'],
      ['Yearly', 12, 'PADDLE_PRICE_ID_12M'],
    ]
  );
  for (const plan of PRO_PLANS) assert.ok(plan.features.length > 0, `${plan.period} lists its features`);
  assert.equal(getProPlan('6m')?.label, '6 months');
  assert.equal(getProPlan('exam_2027-03-13'), undefined);
});

test('the plans file holds no prices and no price ids', () => {
  const text = JSON.stringify(PRO_PLANS);
  assert.doesNotMatch(text, /pri_|\$|£|€|EGP|\d+\.\d\d/);
});

test('renewal wording', () => {
  assert.equal(renewalPeriodLabel(1), 'month');
  assert.equal(renewalPeriodLabel(3), '3 months');
  assert.equal(renewalPeriodLabel(6), '6 months');
  assert.equal(renewalPeriodLabel(12), 'year');
});

test('public checkout config: read strictly, the environment is never guessed', () => {
  const good = {
    enabled: true,
    environment: 'sandbox',
    clientToken: 'test_token',
    plans: [
      { key: '12m', priceId: 'pri_01year', months: 12, trialDays: 3 },
      { key: '1m', priceId: 'pri_01month', months: 1, trialDays: null },
    ],
  };
  assert.deepEqual(parsePaddlePublicConfig(good), {
    enabled: true,
    environment: 'sandbox',
    clientToken: 'test_token',
    plans: [
      { key: '1m', priceId: 'pri_01month', months: 1, trialDays: null },
      { key: '12m', priceId: 'pri_01year', months: 12, trialDays: 3 },
    ],
  });
  for (const environment of [undefined, '', 'unknown', 'live']) {
    assert.deepEqual(parsePaddlePublicConfig({ ...good, environment }), { enabled: false });
  }
  assert.deepEqual(parsePaddlePublicConfig({ ...good, clientToken: '' }), { enabled: false });
  assert.deepEqual(parsePaddlePublicConfig({ ...good, plans: [] }), { enabled: false });
  assert.deepEqual(parsePaddlePublicConfig(null), { enabled: false });
  assert.deepEqual(parsePaddlePublicConfig({ enabled: false }), { enabled: false });
});

test('public checkout config: unknown plans, bad price ids and repeats are dropped', () => {
  const parsed = parsePaddlePublicConfig({
    enabled: true,
    environment: 'production',
    clientToken: 'live_token',
    plans: [
      { key: '1m', priceId: 'pri_01month', months: 1 },
      { key: '1m', priceId: 'pri_01other', months: 1 },
      { key: 'exam_2027', priceId: 'pri_01exam', months: 1 },
      { key: '3m', priceId: 'javascript:alert(1)', months: 3 },
      { key: '6m', priceId: 'pri_01six', months: 0 },
    ],
  });
  assert.ok(parsed.enabled);
  if (parsed.enabled) assert.deepEqual(parsed.plans.map((p) => p.priceId), ['pri_01month']);
});

test('public checkout config: customerId for Paddle Retain is kept only when it is a ctm_ id', () => {
  const base = {
    enabled: true,
    environment: 'production',
    clientToken: 'live_token',
    plans: [{ key: '1m', priceId: 'pri_01month', months: 1, trialDays: 3 }],
  };
  const withId = parsePaddlePublicConfig({ ...base, customerId: 'ctm_01abc' });
  assert.equal(withId.enabled && withId.customerId, 'ctm_01abc');
  for (const customerId of ['student@example.com', '42', '', null]) {
    const cfg = parsePaddlePublicConfig({ ...base, customerId });
    assert.equal(cfg.enabled && 'customerId' in cfg, false);
  }
});
