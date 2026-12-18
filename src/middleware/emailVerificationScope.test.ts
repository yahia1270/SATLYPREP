import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';

// Email verification is only required to start the free trial and to buy Premium.
// Unverified students must be able to sign in and use everything else.
// Runs the real middleware and the real payments/account routers against a disposable Postgres.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(4).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const tokens = new Map<string, Record<string, unknown>>();
const createdUids: string[] = [];
let base = '';
let server: http.Server | null = null;

function token(uid: string, email: string, verified: boolean) {
  const t = `tok-${crypto.randomBytes(8).toString('hex')}`;
  const now = Math.floor(Date.now() / 1000);
  tokens.set(t, {
    uid,
    email,
    email_verified: verified,
    auth_time: now,
    iat: now,
    exp: now + 3600,
    firebase: { sign_in_provider: 'google.com' },
  });
  return t;
}

async function call(path: string, bearer: string, method = 'GET', body?: unknown) {
  const headers: Record<string, string> = {
    'User-Agent': UA,
    'X-Requested-With': 'XMLHttpRequest',
    Authorization: `Bearer ${bearer}`,
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

before(async () => {
  if (!hasDb) return;
  const { adminAuth } = await import('../lib/firebase-admin.ts');
  (adminAuth as unknown as { verifyIdToken: (t: string) => Promise<unknown> }).verifyIdToken = async (t: string) => {
    const decoded = tokens.get(t);
    if (!decoded) throw new Error('invalid token');
    return decoded;
  };
  const express = (await import('express')).default;
  const { requireAuth } = await import('./auth.ts');
  const paymentsRouter = (await import('../server/routes/payments.ts')).default;
  const accountRouter = (await import('../server/routes/account.ts')).default;
  const app = express();
  app.set('trust proxy', ['loopback']);
  app.use(express.json());
  app.use('/api/payments', paymentsRouter);
  app.use('/api/account', accountRouter);
  app.get('/api/student-area', requireAuth, (_req, res) => res.json({ ok: true }));
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db } = await import('../db/index.ts');
  const { users } = await import('../db/schema.ts');
  const { inArray } = await import('drizzle-orm');
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
});

async function makeUser(label: string, verified: boolean) {
  const { getOrCreateUser } = await import('../db/users.ts');
  const uid = `test-${run}-${label}`;
  createdUids.push(uid);
  const email = `${label}.${run}@example.com`;
  await getOrCreateUser({ uid, email, emailVerified: verified });
  return { uid, email };
}

test('unverified student can use normal authenticated endpoints', { skip }, async () => {
  const u = await makeUser('unver-normal', false);
  const r = await call('/api/student-area', token(u.uid, u.email, false));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
});

test('unverified student cannot create a Premium checkout', { skip }, async () => {
  const u = await makeUser('unver-pay', false);
  const t = token(u.uid, u.email, false);
  const r = await call('/api/payments/create', t, 'POST', { planId: '1m' });
  assert.equal(r.status, 403, JSON.stringify(r.json));
  assert.equal(r.json.code, 'EMAIL_NOT_VERIFIED');
  // The old Paymob checkout route is gone.
  const old = await call('/api/account/billing/checkout', t, 'POST', { planId: '1m' });
  assert.equal(old.status, 404, JSON.stringify(old.json));
});

test('unverified student cannot start the free trial', { skip }, async () => {
  const u = await makeUser('unver-trial', false);
  const r = await call('/api/account/trial/start', token(u.uid, u.email, false), 'POST', {});
  assert.equal(r.status, 403, JSON.stringify(r.json));
  assert.equal(r.json.code, 'EMAIL_NOT_VERIFIED');
});

test('verified student passes the verification check on checkout', { skip }, async () => {
  const u = await makeUser('ver-pay', true);
  const r = await call('/api/payments/create', token(u.uid, u.email, true), 'POST', { planId: '1m' });
  assert.notEqual(r.json.code, 'EMAIL_NOT_VERIFIED', JSON.stringify(r.json));
});
