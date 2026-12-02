import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DESMOS_PREFIX,
  buildObjectName,
  isValidObjectName,
  parseMediaRef,
  toInternalRef,
  validateUploadRequest,
} from './desmosMediaRefs.ts';

const BUCKET = 'satlyprep.firebasestorage.app';

test('object names are unique, confined to desmos-guides/, and match the fixed pattern', () => {
  const a = buildObjectName('M-ALG-001', 'image/webp');
  const b = buildObjectName('M-ALG-001', 'image/webp');
  assert.notEqual(a, b);
  assert.ok(a.startsWith(DESMOS_PREFIX));
  assert.ok(isValidObjectName(a));
  assert.match(a, /^desmos-guides\/m-alg-001-[a-f0-9]{24}\.webp$/);
});

test('hostile question codes cannot escape the folder or produce invalid names', () => {
  for (const code of ['../../etc/passwd', 'a/b\\c', '  ', '', 'X'.repeat(500), 'é中文 %2e%2e', '\u0000x']) {
    const n = buildObjectName(code, 'video/mp4');
    assert.ok(isValidObjectName(n), n);
    assert.equal(n.split('/').length, 2);
  }
});

test('isValidObjectName rejects traversal, other folders and bad extensions', () => {
  for (const bad of [
    'desmos-guides/../x.webp',
    'other/x.webp',
    'desmos-guides/x.svg',
    'desmos-guides/X.webp',
    'desmos-guides/a/b.webp',
    'desmos-guides/x.webp?alt=media',
    '/desmos-guides/x.webp',
  ]) {
    assert.equal(isValidObjectName(bad), false, bad);
  }
});

test('validateUploadRequest enforces the MIME allow-list and per-type size caps', () => {
  assert.equal(validateUploadRequest({ contentType: 'image/webp', size: 1024 }).ok, true);
  assert.equal(validateUploadRequest({ contentType: 'image/webp', size: 2 * 1024 * 1024 }).ok, true);
  assert.equal(validateUploadRequest({ contentType: 'image/webp', size: 2 * 1024 * 1024 + 1 }).ok, false);
  assert.equal(validateUploadRequest({ contentType: 'video/mp4', size: 20 * 1024 * 1024 }).ok, true);
  assert.equal(validateUploadRequest({ contentType: 'video/mp4', size: 20 * 1024 * 1024 + 1 }).ok, false);
  for (const ct of ['text/html', 'image/svg+xml', 'application/pdf', 'image/webp; charset=x', '']) {
    assert.equal(validateUploadRequest({ contentType: ct, size: 100 }).ok, false, ct);
  }
  for (const size of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(validateUploadRequest({ contentType: 'image/png', size }).ok, false, String(size));
  }
});

test('parseMediaRef recognises internal refs and every legacy bucket URL form', () => {
  const name = 'desmos-guides/m-alg-001-0123456789abcdef01234567.webp';
  const enc = encodeURIComponent(name);
  assert.equal(parseMediaRef(toInternalRef(name), BUCKET), name);
  assert.equal(parseMediaRef(`gs://${BUCKET}/${name}`, BUCKET), name);
  assert.equal(parseMediaRef(`https://storage.googleapis.com/${BUCKET}/${name}`, BUCKET), name);
  assert.equal(
    parseMediaRef(`https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${enc}?alt=media&token=abc`, BUCKET),
    name
  );
  assert.equal(
    parseMediaRef(`https://storage.googleapis.com/${BUCKET}/${name}?X-Goog-Signature=zz&X-Goog-Expires=600`, BUCKET),
    name
  );
});

test('parseMediaRef ignores other buckets, hosts, folders and external video links', () => {
  const name = 'desmos-guides/m-alg-001-0123456789abcdef01234567.webp';
  assert.equal(parseMediaRef(`https://storage.googleapis.com/other-bucket/${name}`, BUCKET), null);
  assert.equal(parseMediaRef(`https://evil.example/v0/b/${BUCKET}/o/${encodeURIComponent(name)}?alt=media`, BUCKET), null);
  assert.equal(parseMediaRef(`https://storage.googleapis.com/${BUCKET}/private/x.webp`, BUCKET), null);
  assert.equal(parseMediaRef('https://youtu.be/dQw4w9WgXcQ', BUCKET), null);
  assert.equal(parseMediaRef('/api/question-bank/desmos-media/12', BUCKET), null);
  assert.equal(parseMediaRef('/media/desmos-guides/../../x.webp', BUCKET), null);
  assert.equal(parseMediaRef(null, BUCKET), null);
  assert.equal(parseMediaRef('', BUCKET), null);
});
