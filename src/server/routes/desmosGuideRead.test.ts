import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import test, { after, before } from 'node:test';
import express from 'express';
import { createFakeGcs, GcsRejection } from '../testing/fakeGcs.ts';
import { createGcsUrlSigner, createMediaStorage } from '../services/mediaStorage.ts';
import { createDesmosGuideHandler, type GuideQuestion } from './desmosGuideRead.ts';

const gcs = createFakeGcs('satlyprep.firebasestorage.app');
const clock = Date.now();
const storage = createMediaStorage({
  bucketName: gcs.bucketName,
  signer: createGcsUrlSigner(gcs.bucket, () => clock),
  ops: gcs.ops,
});

const NAME = 'desmos-guides/m-alg-001-0123456789abcdef01234567.webp';
const base: GuideQuestion = {
  id: 1,
  code: 'M-ALG-001',
  isPublished: true,
  isPremium: false,
  approvalStatus: 'approved',
  desmosImageUrl: `/media/${NAME}`,
  desmosGuideMediaUrl: `/media/${NAME}`,
  desmosGuideMediaType: 'image',
  desmosGuideText: 'steps',
};
const questions = new Map<number, GuideQuestion>();
const examLocks = new Set<string>();
const premiumUsers = new Set<number>();

let server: ReturnType<express.Application['listen']>;
let url = '';

before(async () => {
  gcs.objects.set(NAME, { data: Buffer.from('x'), contentType: 'image/webp', downloadTokens: null });
  const app = express();
  app.use((req, res, next) => {
    const raw = req.headers['x-test-user'];
    if (!raw) return res.status(401).json({ error: 'auth' });
    const u = JSON.parse(String(raw));
    const r = req as unknown as Record<string, unknown>;
    r.dbUser = { id: u.id, role: u.role ?? 'student', twoFactorEnabled: true };
    r.twoFactorVerified = true;
    r.adminGateVerified = u.gate ?? true;
    next();
  });
  app.get(
    '/q/:questionId/desmos-guide',
    createDesmosGuideHandler({
      storage,
      now: () => clock,
      loadQuestion: async (id) => questions.get(id) ?? null,
      hasPremium: async (r) => premiumUsers.has(r.dbUser!.id) || r.dbUser!.role === 'admin',
      isAdmin: (r) => r.dbUser?.role === 'admin' && r.adminGateVerified === true,
      isExamLocked: async (userId, questionId) => examLocks.has(`${userId}:${questionId}`),
    })
  );
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/q`;
});
after(() => server?.close());

async function get(id: number, user: object | null) {
  const res = await fetch(`${url}/${id}/desmos-guide`, {
    headers: user ? { 'x-test-user': JSON.stringify(user) } : {},
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any>, headers: res.headers };
}
const student = (id = 10) => ({ id, role: 'student' });
function setQ(over: Partial<GuideQuestion> = {}, id = 1) {
  questions.set(id, { ...base, id, ...over });
}

test('anonymous users get nothing', async () => {
  setQ();
  assert.equal((await get(1, null)).status, 401);
});

test('unknown, unpublished and unapproved questions are not served', async () => {
  assert.equal((await get(999, student())).status, 404);
  setQ({ isPublished: false });
  assert.equal((await get(1, student())).status, 403);
  setQ({ approvalStatus: 'pending' });
  assert.equal((await get(1, student())).status, 403);
});

test('premium guides are denied without entitlement, including expired subscriptions', async () => {
  setQ({ isPremium: true });
  premiumUsers.clear(); // an expired or never-subscribed user: hasPremium() is false
  const r = await get(1, student(10));
  assert.equal(r.status, 402);
  assert.equal(r.json.code, 'PREMIUM_REQUIRED');
  assert.equal(JSON.stringify(r.json).includes('storage.googleapis'), false);
  assert.equal(r.json.desmosImageUrl, undefined);
});

test('an entitled student gets a short-lived signed read URL that works until it expires', async () => {
  setQ({ isPremium: true });
  premiumUsers.add(11);
  const r = await get(1, student(11));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const signed = r.json.desmosImageUrl as string;
  assert.equal(r.json.desmosGuideMediaUrl, signed);
  const u = new URL(signed);
  assert.equal(u.host, 'storage.googleapis.com');
  const expires = Number(u.searchParams.get('X-Goog-Expires'));
  assert.ok(expires > 0 && expires <= 600, `expires ${expires}`);
  assert.equal(r.json.desmosGuideText, 'steps');
  assert.ok(gcs.get(signed, clock));
  assert.ok(gcs.get(signed, clock + (expires - 1) * 1000));
  assert.throws(() => gcs.get(signed, clock + (expires + 1) * 1000), (e: unknown) => (e as GcsRejection).reason === 'ExpiredToken');
});

test('a signed read URL cannot be used for a different object', async () => {
  setQ();
  const r = await get(1, student());
  const tampered = new URL(r.json.desmosImageUrl);
  tampered.pathname = '/satlyprep.firebasestorage.app/desmos-guides/premium-secret-000000000000000000000000.mp4';
  assert.throws(() => gcs.get(tampered.toString(), clock), GcsRejection);
});

test('free questions also use signed URLs for stored media (no public object access)', async () => {
  setQ({ isPremium: false });
  const r = await get(1, student(12));
  assert.equal(r.status, 200);
  assert.match(r.json.desmosImageUrl, /X-Goog-Signature=/);
});

test('no permanent Firebase download-token URL is ever returned, even for legacy stored URLs', async () => {
  const legacy = `https://firebasestorage.googleapis.com/v0/b/${gcs.bucketName}/o/${encodeURIComponent(NAME)}?alt=media&token=permanent-token`;
  setQ({ desmosImageUrl: legacy, desmosGuideMediaUrl: legacy });
  const r = await get(1, student());
  assert.equal(r.status, 200);
  const body = JSON.stringify(r.json);
  assert.equal(body.includes('permanent-token'), false);
  assert.equal(body.includes('firebasestorage.googleapis.com'), false);
  assert.equal(body.includes('alt=media'), false);
  assert.match(r.json.desmosImageUrl, /X-Goog-Signature=/);
});

test('guides for questions in an exam the student is taking are withheld', async () => {
  setQ();
  examLocks.add('13:1');
  const r = await get(1, student(13));
  assert.equal(r.status, 403);
  assert.equal(r.json.code, 'EXAM_QUESTION_LOCKED');
  assert.equal(JSON.stringify(r.json).includes('X-Goog'), false);
  // Another student, or the same student once the exam is over, is unaffected.
  assert.equal((await get(1, student(14))).status, 200);
  examLocks.delete('13:1');
  assert.equal((await get(1, student(13))).status, 200);
});

test('unaffected media: external video links and legacy database-served media pass through', async () => {
  setQ({ desmosGuideMediaUrl: 'https://youtu.be/dQw4w9WgXcQ', desmosImageUrl: null, desmosGuideMediaType: 'video' });
  assert.equal((await get(1, student())).json.desmosGuideMediaUrl, 'https://youtu.be/dQw4w9WgXcQ');
  setQ({ desmosImageUrl: '/api/question-bank/desmos-media/12', desmosGuideMediaUrl: '/api/question-bank/desmos-media/12' });
  assert.equal((await get(1, student())).json.desmosImageUrl, '/api/question-bank/desmos-media/12');
});

test('verified administrators can preview guides regardless of exam locks', async () => {
  setQ({ isPremium: true });
  examLocks.add('1:1');
  const r = await get(1, { id: 1, role: 'admin' });
  assert.equal(r.status, 200);
  assert.match(r.json.desmosImageUrl, /X-Goog-Signature=/);
  examLocks.clear();
});

test('legitimate public free-question diagrams stay public (no auth on /diagrams/:id)', () => {
  const src = fs.readFileSync(new URL('./questionBank.ts', import.meta.url), 'utf8');
  const line = src.split('\n').find((l) => l.includes("router.get('/diagrams/:id'"));
  assert.ok(line, 'diagram route exists');
  assert.equal(/requireAuth/.test(line!), false);
});
