import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultPasskeyName,
  fromBase64Url,
  resolveWebAuthnRp,
  sanitizePasskeyName,
  toBase64Url,
  webauthnUserHandle,
} from './passkeys.ts';

const req = (headers: Record<string, string>) => ({ headers });

test('resolveWebAuthnRp: falls back to the request host over https', () => {
  const rp = resolveWebAuthnRp(req({ host: 'satlyprep.com' }), {});
  assert.deepEqual(rp, { rpID: 'satlyprep.com', origins: ['https://satlyprep.com'] });
});

test('resolveWebAuthnRp: prefers x-forwarded-host and strips the port from the rpID', () => {
  const rp = resolveWebAuthnRp(req({ host: 'internal:8080', 'x-forwarded-host': 'App.Example.com:8443' }), {});
  assert.deepEqual(rp, { rpID: 'app.example.com', origins: ['https://app.example.com:8443'] });
});

test('resolveWebAuthnRp: localhost also allows http', () => {
  const rp = resolveWebAuthnRp(req({ host: 'localhost:3000' }), {});
  assert.equal(rp?.rpID, 'localhost');
  assert.deepEqual(rp?.origins, ['https://localhost:3000', 'http://localhost:3000']);
});

test('resolveWebAuthnRp: explicit env wins and drops non-https origins', () => {
  const rp = resolveWebAuthnRp(req({ host: 'evil.test' }), {
    WEBAUTHN_RP_ID: 'satlyprep.com',
    WEBAUTHN_ORIGINS: 'https://satlyprep.com, http://satlyprep.com, not a url, https://www.satlyprep.com/path',
  });
  assert.deepEqual(rp, {
    rpID: 'satlyprep.com',
    origins: ['https://satlyprep.com', 'https://www.satlyprep.com'],
  });
});

test('resolveWebAuthnRp: refuses a missing or malformed host', () => {
  assert.equal(resolveWebAuthnRp(req({}), {}), null);
  assert.equal(resolveWebAuthnRp(req({ host: 'bad host/<x>' }), {}), null);
});

test('webauthnUserHandle: stable, 32 bytes, differs per user', () => {
  const a = webauthnUserHandle(1);
  assert.equal(a.length, 32);
  assert.deepEqual(a, webauthnUserHandle(1));
  assert.notDeepEqual(a, webauthnUserHandle(2));
});

test('sanitizePasskeyName: trims, strips control chars, caps length, falls back', () => {
  assert.equal(sanitizePasskeyName('  Office\u0000  PC \n', 'x'), 'Office PC');
  assert.equal(sanitizePasskeyName('', 'Passkey'), 'Passkey');
  assert.equal(sanitizePasskeyName(undefined, 'Passkey'), 'Passkey');
  assert.equal(sanitizePasskeyName('a'.repeat(100), 'x').length, 60);
});

test('defaultPasskeyName: names the OS from the user agent', () => {
  assert.equal(defaultPasskeyName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Passkey on Windows');
  assert.equal(defaultPasskeyName('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'Passkey on iPhone/iPad');
  assert.equal(defaultPasskeyName(''), 'Passkey');
});

test('base64url round trip', () => {
  const bytes = new Uint8Array([0, 1, 250, 255, 62, 63]);
  assert.deepEqual(fromBase64Url(toBase64Url(bytes)), bytes);
});
