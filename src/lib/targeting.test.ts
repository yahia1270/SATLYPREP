import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isUserTargetedByNews,
  isUserTargetedBySurvey,
  normalizeTargetUserIds,
} from './targeting.ts';

test('normalizeTargetUserIds keeps only unique positive integers', () => {
  assert.deepEqual(normalizeTargetUserIds(null), []);
  assert.deepEqual(normalizeTargetUserIds([5, '12', 5, -1, 0, 3.5, 'abc', 9]), [5, 12, 9]);
});

test('isUserTargetedBySurvey enforces strict specific_users targeting', () => {
  const targetedSurvey = {
    targetAudience: 'specific_users',
    targetUserIdsJson: [10, 25],
  };

  assert.equal(isUserTargetedBySurvey(targetedSurvey, { id: 10, role: 'student' }), true);
  assert.equal(isUserTargetedBySurvey(targetedSurvey, { id: 25, role: 'admin' }), true);
  assert.equal(isUserTargetedBySurvey(targetedSurvey, { id: 99, role: 'student' }), false);
  assert.equal(isUserTargetedBySurvey(targetedSurvey, { id: 99, role: 'admin' }), false);
  assert.equal(
    isUserTargetedBySurvey(targetedSurvey, { id: 10, role: 'admin' }, { forPopup: true }),
    true
  );

  // Empty target list excludes everyone
  assert.equal(
    isUserTargetedBySurvey(
      { targetAudience: 'specific_users', targetUserIdsJson: [] },
      { id: 10, role: 'student' }
    ),
    false
  );
});

test('isUserTargetedByNews blocks guests and untargeted users for specific_users', () => {
  const targetedNews = {
    targetAudience: 'specific_users',
    targetUserIdsJson: [42],
    showToGuests: true, // even if true, guests must not see specific_users popouts
  };

  assert.equal(isUserTargetedByNews(targetedNews, null), false);
  assert.equal(
    isUserTargetedByNews(targetedNews, {
      id: 42,
      role: 'student',
      isNewUser: false,
      isPremiumUser: false,
    }),
    true
  );
  assert.equal(
    isUserTargetedByNews(targetedNews, {
      id: 7,
      role: 'student',
      isNewUser: true,
      isPremiumUser: true,
    }),
    false
  );
  assert.equal(
    isUserTargetedByNews(targetedNews, {
      id: 1,
      role: 'admin',
      isNewUser: false,
      isPremiumUser: true,
    }),
    false
  );
});

test('isUserTargetedByNews preserves existing segment audiences', () => {
  const newUserPromo = {
    targetAudience: 'new_users',
    targetUserIdsJson: [],
    showToGuests: true,
    category: 'promo',
    promoCode: 'WELCOME50',
    ctaRoute: 'subscribe',
  };
  assert.equal(isUserTargetedByNews(newUserPromo, null), true);
  assert.equal(
    isUserTargetedByNews(newUserPromo, {
      id: 2,
      role: 'student',
      isNewUser: true,
      isPremiumUser: false,
    }),
    true
  );
  assert.equal(
    isUserTargetedByNews(newUserPromo, {
      id: 3,
      role: 'student',
      isNewUser: false,
      isPremiumUser: false,
    }),
    false
  );
});

test('isUserTargetedByNews hides free-plan and upgrade promos from Pro users and admins', () => {
  const freePromo = {
    targetAudience: 'free_users',
    showToGuests: true,
    category: 'promo',
    promoCode: 'SAVE30',
    ctaRoute: 'subscribe',
  };
  const allUsersPromo = {
    targetAudience: 'all',
    showToGuests: true,
    category: 'promo',
    promoCode: 'WELCOME50',
    ctaRoute: 'subscribe',
  };
  const newUsersPromo = {
    targetAudience: 'new_users',
    showToGuests: true,
    category: 'promo',
    promoCode: 'WELCOME50',
    ctaRoute: 'subscribe',
  };
  const generalUpdate = {
    targetAudience: 'all',
    showToGuests: false,
    category: 'update',
    promoCode: null,
    ctaRoute: 'question-bank',
  };
  const proExclusive = {
    targetAudience: 'premium_users',
    showToGuests: false,
    category: 'promo',
    promoCode: 'PROPERK',
    ctaRoute: 'none',
  };

  const proStudent = { id: 10, role: 'student', isNewUser: false, isPremiumUser: true };
  const adminUser = { id: 1, role: 'admin', isNewUser: false, isPremiumUser: true };
  const freeStudent = { id: 11, role: 'student', isNewUser: false, isPremiumUser: false };

  for (const promo of [freePromo, allUsersPromo, newUsersPromo]) {
    assert.equal(isUserTargetedByNews(promo, proStudent), false);
    assert.equal(isUserTargetedByNews(promo, adminUser), false);
  }

  assert.equal(isUserTargetedByNews(freePromo, freeStudent), true);
  assert.equal(isUserTargetedByNews(allUsersPromo, freeStudent), true);
  assert.equal(isUserTargetedByNews(generalUpdate, proStudent), true);
  assert.equal(isUserTargetedByNews(proExclusive, proStudent), true);
  assert.equal(isUserTargetedByNews(proExclusive, freeStudent), false);
});
