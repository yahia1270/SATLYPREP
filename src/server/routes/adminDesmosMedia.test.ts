import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test, { after, before } from 'node:test';
import express from 'express';
import { createFakeGcs, GcsRejection } from '../testing/fakeGcs.ts';
import { createGcsUrlSigner, createMediaStorage } from '../services/mediaStorage.ts';
import { createAdminDesmosMediaRouter } from './adminDesmosMedia.ts';

const gcs = createFakeGcs('test-bucket');
const audits: Array<{ eventType: string; details: Record<string, unknown> }> = [];
let clock = Date.now();

const storage = createMediaStorage({
  bucketName: gcs.bucketName,
  signer: createGcsUrlSigner(gcs.bucket, () => clock),
  ops: gcs.ops,
});

let server: ReturnType<express.Application['listen']>;
let base = '';

before(async () => {
  const app = express();
  app.use(express.json());
  // Stand-in for requireAuth: builds the same request fields from a header.
  app.use((req, res, next) => {
    const raw = req.headers['x-test-user'];
    if (!raw) return res.status(401).json({ error: 'auth' });
    const u = JSON.parse(String(raw));
    const r = req as unknown as Record<string, unknown>;
    r.dbUser = { id: u.id ?? 1, role: u.role, twoFactorEnabled: u.twoFactorEnabled ?? true };
    r.dbSession = u.session === false ? undefined : { id: 7 };
    r.twoFactorVerified = u.twoFactorVerified ?? true;
    r.adminGateVerified = u.gate ?? true;
    next();
  });
  app.use(
    '/api/admin/desmos-media',
    createAdminDesmosMediaRouter({
      storage,
      now: () => clock,
      audit: async (e) => {
        audits.push({ eventType: e.eventType, details: e.details });
      },
    })
  );
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/admin/desmos-media`;
});
after(() => server?.close());

const ADMIN = { role: 'admin' };
const webp = (n = 64) => {
  const b = Buffer.alloc(n);
  b.write('RIFF', 0);
  b.write('WEBP', 8);
  return b;
};
async function call(path: string, user: object | null, body: object) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': JSON.stringify(user) } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}
const reqUpload = (user: object | null, over: Record<string, unknown> = {}) =>
  call('/upload-url', user, { questionCode: 'M-ALG-001', contentType: 'image/webp', size: 64, ...over });

test('anonymous requests are rejected', async () => {
  assert.equal((await reqUpload(null)).status, 401);
});

test('a student cannot request an upload URL', async () => {
  const r = await reqUpload({ role: 'student' });
  assert.equal(r.status, 403);
  assert.equal(r.json.uploadUrl, undefined);
});

test('an admin without completed 2FA cannot request an upload URL', async () => {
  const notVerified = await reqUpload({ ...ADMIN, twoFactorEnabled: true, twoFactorVerified: false });
  assert.equal(notVerified.status, 403);
  assert.equal(notVerified.json.code, 'TWO_FACTOR_REQUIRED');
  // 2FA is mandatory for uploads: an admin who never enabled it is also refused.
  const notEnabled = await reqUpload({ ...ADMIN, twoFactorEnabled: false, twoFactorVerified: false });
  assert.equal(notEnabled.status, 403);
});

test('an admin without the access-code gate cannot request an upload URL', async () => {
  const r = await reqUpload({ ...ADMIN, gate: false });
  assert.equal(r.status, 403);
  assert.equal(r.json.code, 'ADMIN_GATE_REQUIRED');
});

test('an admin without a valid session cannot request an upload URL', async () => {
  assert.equal((await reqUpload({ ...ADMIN, session: false })).status, 403);
});

test('refused requests are audited and never reveal a URL', async () => {
  audits.length = 0;
  await reqUpload({ role: 'student' });
  assert.ok(audits.some((a) => a.eventType === 'DESMOS_UPLOAD_URL_DENIED'));
});

test('an authorised admin gets a short-lived V4 URL for one unique desmos-guides object', async () => {
  const r = await reqUpload(ADMIN);
  assert.equal(r.status, 200);
  const { uploadUrl, headers, objectName, ref, expiresAt } = r.json;
  assert.match(objectName, /^desmos-guides\/m-alg-001-[a-f0-9]{24}\.webp$/);
  assert.equal(ref, `/media/${objectName}`);
  const u = new URL(uploadUrl);
  assert.equal(u.host, 'storage.googleapis.com');
  assert.equal(u.pathname, `/test-bucket/${encodeURI(objectName)}`);
  assert.equal(u.searchParams.get('X-Goog-Algorithm'), 'GOOG4-RSA-SHA256');
  const expires = Number(u.searchParams.get('X-Goog-Expires'));
  assert.ok(expires > 0 && expires <= 300, `expires ${expires}`);
  assert.equal(new Date(expiresAt).getTime(), clock + expires * 1000);
  const signed = (u.searchParams.get('X-Goog-SignedHeaders') ?? '').split(';');
  for (const h of ['content-type', 'host', 'x-goog-content-length-range', 'x-goog-if-generation-match']) {
    assert.ok(signed.includes(h), `signed headers missing ${h}: ${signed}`);
  }
  assert.equal(headers['x-goog-if-generation-match'], '0');
  assert.equal(headers['x-goog-content-length-range'], '64,64');
  assert.equal(headers['Content-Type'], 'image/webp');
  assert.equal(JSON.stringify(r.json).includes('private_key'), false);
  assert.equal(uploadUrl.includes('token='), false);
  const second = await reqUpload(ADMIN);
  assert.notEqual(second.json.objectName, objectName);
});

test('wrong MIME types, oversize and malformed requests are rejected before signing', async () => {
  for (const over of [
    { contentType: 'text/html' },
    { contentType: 'image/svg+xml' },
    { contentType: 'image/webp', size: 2 * 1024 * 1024 + 1 },
    { contentType: 'video/mp4', size: 20 * 1024 * 1024 + 1 },
    { size: 0 },
    { size: 'big' },
    { questionCode: 123 },
  ]) {
    const r = await reqUpload(ADMIN, over);
    assert.equal(r.status, 400, JSON.stringify(over));
    assert.equal(r.json.uploadUrl, undefined);
  }
});

test('the signed URL accepts exactly the declared upload and nothing else', async () => {
  const r = await reqUpload(ADMIN, { size: 64 });
  const { uploadUrl, headers, objectName } = r.json;
  // Wrong content type: signature no longer matches.
  assert.throws(() => gcs.put(uploadUrl, { ...headers, 'Content-Type': 'text/html' }, webp(), clock), GcsRejection);
  // Oversized and undersized bodies violate the signed length range.
  assert.throws(() => gcs.put(uploadUrl, headers, webp(65), clock), (e: unknown) => (e as GcsRejection).status === 400);
  assert.throws(() => gcs.put(uploadUrl, headers, webp(63), clock), (e: unknown) => (e as GcsRejection).status === 400);
  // A client that drops the create-only precondition header is refused: it is a signed header.
  const { 'x-goog-if-generation-match': _drop, ...noPrecondition } = headers;
  assert.throws(() => gcs.put(uploadUrl, noPrecondition, webp(), clock), GcsRejection);
  // Correct upload succeeds once.
  assert.equal(gcs.put(uploadUrl, headers, webp(), clock), objectName);
});

test('the same signed URL cannot overwrite the object it created', async () => {
  const r = await reqUpload(ADMIN);
  gcs.put(r.json.uploadUrl, r.json.headers, webp(), clock);
  assert.throws(
    () => gcs.put(r.json.uploadUrl, r.json.headers, webp(), clock),
    (e: unknown) => (e as GcsRejection).status === 412
  );
});

test('a signed URL cannot be redirected to another path or bucket', async () => {
  const r = await reqUpload(ADMIN);
  const u = new URL(r.json.uploadUrl);
  const otherPath = new URL(u);
  otherPath.pathname = '/test-bucket/desmos-guides/other-object-000000000000000000000000.webp';
  assert.throws(() => gcs.put(otherPath.toString(), r.json.headers, webp(), clock), GcsRejection);
  const otherFolder = new URL(u);
  otherFolder.pathname = '/test-bucket/private/secret.webp';
  assert.throws(() => gcs.put(otherFolder.toString(), r.json.headers, webp(), clock), GcsRejection);
  const otherBucket = new URL(u);
  otherBucket.pathname = u.pathname.replace('/test-bucket/', '/other-bucket/');
  assert.throws(() => gcs.put(otherBucket.toString(), r.json.headers, webp(), clock), GcsRejection);
});

test('an expired signed upload URL is rejected', async () => {
  const r = await reqUpload(ADMIN);
  const expires = Number(new URL(r.json.uploadUrl).searchParams.get('X-Goog-Expires'));
  assert.throws(
    () => gcs.put(r.json.uploadUrl, r.json.headers, webp(), clock + (expires + 1) * 1000),
    (e: unknown) => (e as GcsRejection).reason === 'ExpiredToken'
  );
  assert.equal(gcs.put(r.json.uploadUrl, r.json.headers, webp(), clock + (expires - 1) * 1000), r.json.objectName);
});

test('finalize accepts a genuine upload, strips download tokens and returns a signed preview', async () => {
  const r = await reqUpload(ADMIN);
  gcs.put(r.json.uploadUrl, r.json.headers, webp(), clock);
  gcs.objects.get(r.json.objectName)!.downloadTokens = 'leaked-token';
  const f = await call('/finalize', ADMIN, { objectName: r.json.objectName });
  assert.equal(f.status, 200);
  assert.equal(f.json.ref, `/media/${r.json.objectName}`);
  assert.equal(gcs.objects.get(r.json.objectName)!.downloadTokens, null);
  const preview = new URL(f.json.previewUrl);
  assert.equal(preview.searchParams.has('token'), false);
  assert.ok(Number(preview.searchParams.get('X-Goog-Expires')) <= 600);
  assert.ok(gcs.get(f.json.previewUrl, clock));
});

test('finalize deletes uploads whose bytes do not match the declared type', async () => {
  const r = await reqUpload(ADMIN);
  gcs.put(r.json.uploadUrl, r.json.headers, Buffer.alloc(64, 0x3c), clock); // HTML-ish bytes, not WebP
  const f = await call('/finalize', ADMIN, { objectName: r.json.objectName });
  assert.equal(f.status, 422);
  assert.equal(gcs.objects.has(r.json.objectName), false);
  assert.ok(gcs.deleted.includes(r.json.objectName));
});

test('finalize refuses invalid names, missing objects and non-admin callers', async () => {
  assert.equal((await call('/finalize', ADMIN, { objectName: '../x.webp' })).status, 400);
  assert.equal((await call('/finalize', ADMIN, { objectName: 'private/x.webp' })).status, 400);
  assert.equal(
    (await call('/finalize', ADMIN, { objectName: 'desmos-guides/nothing-000000000000000000000000.webp' })).status,
    404
  );
  assert.equal((await call('/finalize', { role: 'student' }, { objectName: 'desmos-guides/a.webp' })).status, 403);
  assert.equal((await call('/finalize', { ...ADMIN, gate: false }, { objectName: 'desmos-guides/a.webp' })).status, 403);
});
