import test from 'node:test';
import assert from 'node:assert/strict';
import { maskPhoneE164, normalizePhoneE164 } from './phone.ts';

test('normalizePhoneE164 canonicalizes Egyptian formatting variants to the exact same key', () => {
  const variants = [
    ['01012345678', '+20'],
    ['1012345678', '+20'],
    ['+201012345678', undefined],
    ['+20 101 234 5678', undefined],
    ['0020-101-234-5678', undefined],
    ['+2001012345678', undefined],
    ['201012345678', '+20'],
  ] as const;

  for (const [raw, dial] of variants) {
    const res = normalizePhoneE164(raw, dial);
    assert.equal(res.valid, true, `Expected valid for ${raw}`);
    if (res.valid) {
      assert.equal(res.e164, '+201012345678');
    }
  }
});

test('normalizePhoneE164 supports international numbers and rejects invalid ones', () => {
  const us = normalizePhoneE164('(415) 555-2671', '+1');
  assert.equal(us.valid, true);
  if (us.valid) {
    assert.equal(us.e164, '+14155552671');
  }

  const ksa = normalizePhoneE164('+966 50 123 4567');
  assert.equal(ksa.valid, true);
  if (ksa.valid) {
    assert.equal(ksa.e164, '+966501234567');
  }

  assert.equal(normalizePhoneE164('').valid, false);
  assert.equal(normalizePhoneE164('123').valid, false);
  assert.equal(normalizePhoneE164('+201912345678').valid, false);
  assert.equal(normalizePhoneE164('5551234567', 'other').valid, false);
});

test('maskPhoneE164 hides middle digits while keeping prefix and suffix', () => {
  assert.equal(maskPhoneE164('+201012345678'), '+201****678');
});
