import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSixDigitOtp, hashOtpCode, verifyOtpCodeHash } from './otp.ts';

test('generateSixDigitOtp produces 6-digit numeric strings', () => {
  for (let i = 0; i < 20; i++) {
    const code = generateSixDigitOtp();
    assert.match(code, /^\d{6}$/);
  }
});

test('hashOtpCode and verifyOtpCodeHash validate matching 6-digit codes and reject wrong or malformed codes', () => {
  const code = '482915';
  const stored = hashOtpCode(code);

  assert.equal(verifyOtpCodeHash(code, stored), true);
  assert.equal(verifyOtpCodeHash(`  ${code}  `, stored), true);
  assert.equal(verifyOtpCodeHash('482916', stored), false);
  assert.equal(verifyOtpCodeHash('48291', stored), false);
  assert.equal(verifyOtpCodeHash('abcdef', stored), false);
  assert.equal(verifyOtpCodeHash(code, 'malformed-hash'), false);
  assert.equal(verifyOtpCodeHash(code, `${'a'.repeat(32)}:nothex`), false);
});

test('hashOtpCode uses random salts so identical codes yield distinct hashes', () => {
  const h1 = hashOtpCode('123456');
  const h2 = hashOtpCode('123456');
  assert.notEqual(h1, h2);
  assert.equal(verifyOtpCodeHash('123456', h1), true);
  assert.equal(verifyOtpCodeHash('123456', h2), true);
});
