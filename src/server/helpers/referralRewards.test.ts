import test from 'node:test';
import assert from 'node:assert/strict';
import { REFERRAL_MAX_PER_USER, REFERRAL_REQUIRED_QUESTIONS, REFERRAL_REWARD_DAYS } from '../../lib/referrals.ts';
import {
  computeExtendedProPeriodEnd,
  hasReachedReferralCap,
  normalizeReferralPolicy,
} from './referralRewards.ts';

test('hasReachedReferralCap enforces max 5 referrals per user', () => {
  assert.equal(REFERRAL_MAX_PER_USER, 5);
  for (let count = 0; count < 5; count += 1) {
    assert.equal(hasReachedReferralCap(count), false);
  }
  assert.equal(hasReachedReferralCap(5), true);
  assert.equal(hasReachedReferralCap(6), true);
  assert.equal(hasReachedReferralCap(2, 2), true);
  assert.equal(hasReachedReferralCap(1, 2), false);
});

test('normalizeReferralPolicy always exposes maxReferralsPerUser = 5 and clamps rules', () => {
  const defaults = normalizeReferralPolicy();
  assert.equal(defaults.rewardDays, REFERRAL_REWARD_DAYS);
  assert.equal(defaults.requiredQuestions, REFERRAL_REQUIRED_QUESTIONS);
  assert.equal(defaults.maxReferralsPerUser, 5);

  const custom = normalizeReferralPolicy({
    referralRewardDays: 7,
    referralRequiredQuestions: 10,
  });
  assert.equal(custom.rewardDays, 7);
  assert.equal(custom.requiredQuestions, 10);
  assert.equal(custom.maxReferralsPerUser, 5);

  const outOfRange = normalizeReferralPolicy({
    referralRewardDays: 120,
    referralRequiredQuestions: -5,
  });
  assert.equal(outOfRange.rewardDays, REFERRAL_REWARD_DAYS);
  assert.equal(outOfRange.requiredQuestions, REFERRAL_REQUIRED_QUESTIONS);
  assert.equal(outOfRange.maxReferralsPerUser, 5);
});

test('computeExtendedProPeriodEnd grants Pro from now for free or expired accounts', () => {
  const now = new Date('2026-06-01T00:00:00.000Z');
  const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

  const newUser = computeExtendedProPeriodEnd(null, 3, now);
  assert.equal(newUser.skipLifetime, false);
  assert.equal(newUser.newPeriodEnd?.getTime(), now.getTime() + threeDaysMs);

  const freeUser = computeExtendedProPeriodEnd(
    { plan: 'free', status: 'active', currentPeriodEnd: null },
    3,
    now
  );
  assert.equal(freeUser.skipLifetime, false);
  assert.equal(freeUser.newPeriodEnd?.getTime(), now.getTime() + threeDaysMs);

  const expiredUser = computeExtendedProPeriodEnd(
    { plan: 'premium', status: 'active', currentPeriodEnd: '2026-05-20T00:00:00.000Z' },
    3,
    now
  );
  assert.equal(expiredUser.skipLifetime, false);
  assert.equal(expiredUser.newPeriodEnd?.getTime(), now.getTime() + threeDaysMs);
});

test('computeExtendedProPeriodEnd extends active timed/trialing Pro and skips lifetime unlimited', () => {
  const now = new Date('2026-06-01T00:00:00.000Z');
  const existingEnd = new Date('2026-06-11T00:00:00.000Z');
  const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

  const activePro = computeExtendedProPeriodEnd(
    { plan: 'premium', status: 'active', currentPeriodEnd: existingEnd },
    3,
    now
  );
  assert.equal(activePro.skipLifetime, false);
  assert.equal(activePro.newPeriodEnd?.getTime(), existingEnd.getTime() + threeDaysMs);

  const trialingPro = computeExtendedProPeriodEnd(
    { plan: 'premium', status: 'trialing', currentPeriodEnd: existingEnd },
    3,
    now
  );
  assert.equal(trialingPro.skipLifetime, false);
  assert.equal(trialingPro.newPeriodEnd?.getTime(), existingEnd.getTime() + threeDaysMs);

  const lifetimePro = computeExtendedProPeriodEnd(
    { plan: 'premium', status: 'active', currentPeriodEnd: null },
    3,
    now
  );
  assert.equal(lifetimePro.skipLifetime, true);
  assert.equal(lifetimePro.newPeriodEnd, null);
});
