import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test, { after, before } from 'node:test';
import express from 'express';
import { createQuestionMediaHandler, type MediaRefQuestion } from './questionMedia.ts';

type Ref = MediaRefQuestion;
const refs = new Map<string, Ref[]>(); // key kind:id
const premium = new Set<number>();
const locked = new Set<string>(); // userId:questionId
const files = new Set<string>(['diagram:1', 'diagram:2', 'diagram:3', 'diagram:9', 'desmos:1', 'desmos:2']);

const free: Ref = { id: 10, isPublished: true, isPremium: false, approvalStatus: 'approved' };
const prem: Ref = { id: 11, isPublished: true, isPremium: true, approvalStatus: 'approved' };
const draft: Ref = { id: 12, isPublished: false, isPremium: false, approvalStatus: 'approved' };
const draftPrem: Ref = { id: 13, isPublished: false, isPremium: true, approvalStatus: 'approved' };
const pending: Ref = { id: 14, isPublished: true, isPremium: false, approvalStatus: 'pending' };

let server: ReturnType<express.Application['listen']>;
let base = '';

function deps() {
  return {
    loadMedia: async (kind: string, id: number) =>
      files.has(`${kind}:${id}`) ? { mimeType: 'image/png', data: Buffer.from('PNGDATA') } : null,
    findReferencingQuestions: async (kind: string, id: number) => refs.get(`${kind}:${id}`) ?? [],
    hasPremium: async (r: any) => premium.has(r.dbUser.id),
    isAdmin: (r: any) => r.dbUser?.role === 'admin' && r.adminGateVerified === true,
    lockedQuestionIds: async (userId: number, ids: number[]) =>
      new Set(ids.filter((q) => locked.has(`${userId}:${q}`))),
  };
}

before(async () => {
  const app = express();
  app.use((req, _res, next) => {
    const raw = req.headers['x-test-user'];
    if (raw) {
      const u = JSON.parse(String(raw));
      const r = req as any;
      r.dbUser = { id: u.id, role: u.role ?? 'student' };
      r.adminGateVerified = u.gate ?? true;
    }
    next();
  });
  app.get('/diagrams/:id', createQuestionMediaHandler('diagram', deps() as any));
  app.get('/desmos-media/:id', createQuestionMediaHandler('desmos', deps() as any));
  await new Promise<void>((r) => {
    server = app.listen(0, '127.0.0.1', r);
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server?.close());

async function get(path: string, user?: object) {
  const res = await fetch(base + path, { headers: user ? { 'x-test-user': JSON.stringify(user) } : {} });
  return { status: res.status, cc: res.headers.get('cache-control'), body: await res.text() };
}
const S = (id: number) => ({ id, role: 'student' });
const ADMIN = { id: 1, role: 'admin' };

test('free published diagram stays public and cacheable, anonymous included', async () => {
  refs.set('diagram:1', [free]);
  const r = await get('/diagrams/1');
  assert.equal(r.status, 200);
  assert.match(r.cc ?? '', /^public/);
  assert.doesNotMatch(r.cc ?? '', /immutable/);
});

test('premium diagram: anonymous and non-premium get 404, never 402/403', async () => {
  refs.set('diagram:2', [prem]);
  assert.equal((await get('/diagrams/2')).status, 404);
  assert.equal((await get('/diagrams/2', S(5))).status, 404);
});

test('premium diagram: active subscriber gets it with private, no-store', async () => {
  refs.set('diagram:2', [prem]);
  premium.add(6);
  const r = await get('/diagrams/2', S(6));
  assert.equal(r.status, 200);
  assert.equal(r.cc, 'private, no-store');
});

test('expired subscription loses access immediately', async () => {
  refs.set('diagram:2', [prem]);
  premium.add(7);
  assert.equal((await get('/diagrams/2', S(7))).status, 200);
  premium.delete(7);
  assert.equal((await get('/diagrams/2', S(7))).status, 404);
});

test('draft, unpublished and unapproved questions: 404 for students, even Premium ones', async () => {
  premium.add(8);
  for (const r of [draft, draftPrem, pending]) {
    refs.set('diagram:3', [r]);
    assert.equal((await get('/diagrams/3')).status, 404);
    assert.equal((await get('/diagrams/3', S(8))).status, 404);
  }
});

test('admin (gate verified) can load draft and unreferenced media; unverified admin cannot', async () => {
  refs.set('diagram:3', [draftPrem]);
  assert.equal((await get('/diagrams/3', ADMIN)).status, 200);
  refs.delete('diagram:9');
  assert.equal((await get('/diagrams/9', ADMIN)).status, 200);
  assert.equal((await get('/diagrams/3', { ...ADMIN, gate: false })).status, 404);
  assert.equal((await get('/diagrams/9', { ...ADMIN, gate: false })).status, 404);
});

test('unreferenced (orphan) media is 404 for everyone but admins', async () => {
  refs.delete('diagram:9');
  assert.equal((await get('/diagrams/9')).status, 404);
  assert.equal((await get('/diagrams/9', S(5))).status, 404);
});

test('media shared by a free and a Premium question follows the free question, without leaking Premium or drafts', async () => {
  refs.set('diagram:2', [prem, free]);
  const r = await get('/diagrams/2');
  assert.equal(r.status, 200);
  assert.match(r.cc ?? '', /^public/);
  refs.set('diagram:2', [prem, draft]);
  assert.equal((await get('/diagrams/2')).status, 404);
  refs.set('diagram:2', [draft, free]);
  assert.equal((await get('/diagrams/2')).status, 200);
});

test('sequential id enumeration yields identical 404s and no existence oracle', async () => {
  refs.set('diagram:2', [prem]);
  const real = await get('/diagrams/2');
  const missing = await get('/diagrams/999');
  const junk = await get('/diagrams/abc');
  const zero = await get('/diagrams/0');
  for (const r of [real, missing, junk, zero]) assert.equal(r.status, 404);
  assert.equal(real.body, missing.body);
  assert.equal(real.body, junk.body);
});

test('desmos media needs a login even for free questions, and is never publicly cached', async () => {
  refs.set('desmos:1', [free]);
  assert.equal((await get('/desmos-media/1')).status, 404);
  const r = await get('/desmos-media/1', S(5));
  assert.equal(r.status, 200);
  assert.equal(r.cc, 'private, no-store');
});

test('desmos media: premium entitlement, drafts and expiry are enforced', async () => {
  refs.set('desmos:2', [prem]);
  assert.equal((await get('/desmos-media/2', S(5))).status, 404);
  premium.add(20);
  assert.equal((await get('/desmos-media/2', S(20))).status, 200);
  premium.delete(20);
  assert.equal((await get('/desmos-media/2', S(20))).status, 404);
  refs.set('desmos:2', [draft]);
  assert.equal((await get('/desmos-media/2', S(5))).status, 404);
});

test('desmos media is withheld while the student has an active exam containing the referencing question', async () => {
  refs.set('desmos:1', [free]);
  locked.add('30:10');
  assert.equal((await get('/desmos-media/1', S(30))).status, 404);
  assert.equal((await get('/desmos-media/1', S(31))).status, 200);
  assert.equal((await get('/desmos-media/1', ADMIN)).status, 200);
  locked.clear();
  assert.equal((await get('/desmos-media/1', S(30))).status, 200);
});

test('exam lock does not apply to question diagrams (they are part of the exam itself)', async () => {
  refs.set('diagram:1', [free]);
  locked.add('30:10');
  assert.equal((await get('/diagrams/1', S(30))).status, 200);
  locked.clear();
});

test('responses never carry download tokens or Firebase hosts', async () => {
  refs.set('diagram:1', [free]);
  const r = await get('/diagrams/1');
  assert.equal(/token=|firebasestorage|X-Goog/.test(r.body), false);
});

test('entitlement comes from the server session, not from client-supplied query or headers', async () => {
  refs.set('diagram:2', [prem]);
  const res = await fetch(`${base}/diagrams/2?premium=true&questionId=10&isPremium=1`, {
    headers: { 'x-premium': 'true', 'x-test-user': JSON.stringify(S(5)) },
  });
  assert.equal(res.status, 404);
});
