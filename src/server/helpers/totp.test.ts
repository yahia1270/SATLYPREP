import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  verifyTotpCode,
} from './totp.ts';

test('TOTP secrets round-trip through encrypt/decrypt', () => {
  const secret = generateTotpSecret();
  assert.equal(decryptTotpSecret(encryptTotpSecret(secret)), secret);
});

test('a secret encrypted with TWO_FACTOR_ENCRYPTION_KEY stays readable after a "restart"', async () => {
  const previous = process.env.TWO_FACTOR_ENCRYPTION_KEY;
  process.env.TWO_FACTOR_ENCRYPTION_KEY = 'a-stable-test-key-of-32-characters!';
  try {
    const secret = generateTotpSecret();
    const stored = encryptTotpSecret(secret);
    // A fresh module instance simulates a new server process reading the same stored value.
    const fresh = await import(`./totp.ts?restart=${Date.now()}`);
    assert.equal(fresh.decryptTotpSecret(stored), secret);
  } finally {
    if (previous === undefined) delete process.env.TWO_FACTOR_ENCRYPTION_KEY;
    else process.env.TWO_FACTOR_ENCRYPTION_KEY = previous;
  }
});

test('a tampered or foreign ciphertext is rejected instead of throwing', () => {
  const stored = encryptTotpSecret(generateTotpSecret());
  const [iv, tag, data] = stored.split('.');
  const tampered = `${iv}.${tag}.${data.slice(0, -2)}00`;
  assert.equal(decryptTotpSecret(tampered), null);
});

test('verifyTotpCode rejects malformed codes', () => {
  const secret = generateTotpSecret();
  assert.equal(verifyTotpCode(secret, ''), false);
  assert.equal(verifyTotpCode(secret, '12345'), false);
  assert.equal(verifyTotpCode(secret, 'abcdef'), false);
});
