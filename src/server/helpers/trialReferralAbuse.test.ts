import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { withCsrf } from '../testing/csrf.ts';

// Free-trial and referral abuse prevention, through the real /api/account routes.
// Client networks are simulated with X-Forwarded-For; devices with the server-issued
// `satly_device` cookie. Needs a DISPOSABLE Postgres (DATABASE_URL).
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(3).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
let base = '';
let server: http.Server | null = null;
const createdUids: string[] = [];
let seq = 0;

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

/** A device = a stable `satly_device` cookie value. */
const newDevice = () => `dev-${run}-${crypto.randomBytes(8).toString('hex')}`;

async function account(email: string, device: string) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const { createDbSession } = await import('./sessions.ts');
  const uid = `test-${run}-${++seq}`;
  createdUids.push(uid);
  let u = await getOrCreateUser({ uid, email, emailVerified: true });
  if (u.role !== 'student') {
    // On an empty test DB the first account becomes admin; these scenarios are about students.
    const { db, users, eq } = await mods();
    [u] = await db.update(users).set({ role: 'student' }).where(eq(users.id, u.id)).returning();
  }
  let deviceIdHash: string | null = null;
  try {
    deviceIdHash = (await import('./deviceId.ts')).hashDeviceId(device);
  } catch {
    // pre-fix code has no device ids
  }
  const s = await createDbSession({
    userId: u.id, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true,
    ...(deviceIdHash ? { deviceIdHash } : {}),
  } as Parameters<typeof createDbSession>[0]);
  return { user: u, cookie: `satly_session=${s.rawToken}; satly_device=${device}`, device };
}

async function call(cookie: string, path: string, body?: unknown, ip = '198.51.100.1') {
  const res = await fetch(base + path, {
    method: body !== undefined ? 'POST' : 'GET',
    headers: withCsrf({
      'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest', 'X-Forwarded-For': ip, Cookie: cookie,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    }),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

const startTrial = (a: { cookie: string }, ip: string, fingerprint?: string) =>
  call(a.cookie, '/api/account/trial/start', fingerprint ? { deviceFingerprintHash: fingerprint } : {}, ip);

async function referralCode(a: { cookie: string }) {
  const r = await call(a.cookie, '/api/account/referrals/generate', {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const c = r.json.activeCode;
  return String(typeof c === 'string' ? c : c?.code);
}

async function premiumEnd(userId: number) {
  const { db, subscriptions, eq } = await mods();
  const [s] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  return s?.plan === 'premium' && s.currentPeriodEnd ? new Date(s.currentPeriodEnd).getTime() : 0;
}

before(async () => {
  if (!hasDb) return;
  for (const k of ['TURNSTILE_SECRET_KEY', 'VITE_TURNSTILE_SITE_KEY']) delete process.env[k];
  process.env.SITE_TRIAL_ENABLED = 'true'; // these tests cover the no-card site trial's abuse checks
  const { ensureSeeded } = await import('../../db/seed.ts');
  await ensureSeeded();
  const { db, rushSettings } = await mods();
  await db.update(rushSettings).set({ referralRequiredQuestions: 0 }); // referrals qualify at once
  const express = (await import('express')).default;
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());
  app.use('/api/account', (await import('../routes/account.ts')).default);
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db, users, rushSettings, inArray } = await mods();
  await db.update(rushSettings).set({ referralRequiredQuestions: 25 }).catch(() => {});
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
});

// ---------------- Trials ----------------

test('trial farming from one device on one network is stopped after a household allowance', { skip }, async () => {
  const device = newDevice();
  const ip = `203.0.113.${10 + (seq % 50)}`;
  const results: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = await account(`farm${i}.${run}@example.com`, device);
    results.push((await startTrial(a, ip)).status);
  }
  assert.deepEqual(results.slice(0, 3), [200, 200, 200], 'a household (3 people, one laptop, one Wi-Fi) is fine');
  assert.equal(results[3], 403, `4th trial on the same device+network is refused (got ${results})`);
  assert.equal(results[4], 403);
});

test('a refused trial explains why and leaves the account usable', { skip }, async () => {
  const device = newDevice();
  const ip = '203.0.113.200';
  for (let i = 0; i < 3; i++) await startTrial(await account(`hh${i}.${run}@example.com`, device), ip);
  const a = await account(`hh-extra.${run}@example.com`, device);
  const r = await startTrial(a, ip);
  assert.equal(r.status, 403);
  assert.equal(r.json.code, 'TRIAL_HOUSEHOLD_LIMIT');
  assert.match(String(r.json.error), /support|subscribe|Pro/i);
  assert.equal((await call(a.cookie, '/api/account/trial/eligibility')).status, 200);
});

test('shared networks alone never block trials (schools, cafes, families)', { skip }, async () => {
  const ip = '203.0.113.150';
  for (let i = 0; i < 6; i++) {
    const a = await account(`school${i}.${run}@example.com`, newDevice());
    assert.equal((await startTrial(a, ip)).status, 200, `student ${i} on the school network`);
  }
});

test('a shared device alone never blocks trials (fingerprint/device on different networks)', { skip }, async () => {
  const device = newDevice();
  for (let i = 0; i < 5; i++) {
    const a = await account(`travel${i}.${run}@example.com`, device);
    assert.equal((await startTrial(a, `198.18.${i}.7`, 'same-fingerprint-hash')).status, 200);
  }
});

test('one trial per canonical email still holds (Gmail dots / +tags)', { skip }, async () => {
  const a = await account(`trial.alias${run}@gmail.com`, newDevice());
  assert.equal((await startTrial(a, '198.51.100.31')).status, 200);
  const b = await account(`trialalias${run}+x@gmail.com`, newDevice());
  const r = await startTrial(b, '198.51.100.32');
  assert.equal(r.status, 409);
});

// ---------------- Referrals ----------------

test('self-referral through a Gmail alias of the same inbox is refused', { skip }, async () => {
  const referrer = await account(`jane.doe${run}@gmail.com`, newDevice());
  const code = await referralCode(referrer);
  const alias = await account(`janedoe${run}+ref@gmail.com`, newDevice());
  const r = await call(alias.cookie, '/api/account/referrals/claim', { code }, '198.51.100.40');
  assert.equal(r.status, 400, JSON.stringify(r.json));
});

test('one inbox cannot claim several referrals through aliases', { skip }, async () => {
  const referrer = await account(`ref.owner.${run}@example.com`, newDevice());
  const code = await referralCode(referrer);
  const first = await account(`multi.claim${run}@gmail.com`, newDevice());
  assert.equal((await call(first.cookie, '/api/account/referrals/claim', { code }, '198.51.100.41')).status, 200);
  const second = await account(`multiclaim${run}+2@gmail.com`, newDevice());
  const r = await call(second.cookie, '/api/account/referrals/claim', { code }, '198.51.100.42');
  assert.equal(r.status, 409, JSON.stringify(r.json));
});

test('referral from the referrer\'s own device: new user rewarded, referrer reward held', { skip }, async () => {
  const device = newDevice();
  const referrer = await account(`sameDev.owner.${run}@example.com`, device);
  const code = await referralCode(referrer);
  const referrerBefore = await premiumEnd(referrer.user.id);
  const sock = await account(`sameDev.sock.${run}@example.com`, device);
  const r = await call(sock.cookie, '/api/account/referrals/claim', { code }, '198.51.100.43');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok((await premiumEnd(sock.user.id)) > Date.now(), 'the invited user still gets their days');
  assert.equal(await premiumEnd(referrer.user.id), referrerBefore, 'referrer is not credited for their own device');
  const { db, referrals, eq } = await mods();
  const [row] = await db.select().from(referrals).where(eq(referrals.referredUserId, sock.user.id));
  assert.equal(row.referrerRewardHeld, true);
});

test('legit referral from another device credits both people exactly once', { skip }, async () => {
  const referrer = await account(`legit.owner.${run}@example.com`, newDevice());
  const code = await referralCode(referrer);
  const friend = await account(`legit.friend.${run}@example.com`, newDevice());
  const r = await call(friend.cookie, '/api/account/referrals/claim', { code }, '198.51.100.44'); // same network is fine
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const end = await premiumEnd(referrer.user.id);
  assert.ok(end > Date.now());
  assert.ok((await premiumEnd(friend.user.id)) > Date.now());
  const { evaluateReferralQualificationForUser } = await import('./referralRewards.ts');
  await Promise.all([1, 2, 3, 4, 5].map(() => evaluateReferralQualificationForUser(friend.user.id)));
  assert.equal(await premiumEnd(referrer.user.id), end, 'no duplicate reward');
  const again = await call(friend.cookie, '/api/account/referrals/claim', { code }, '198.51.100.44');
  assert.equal(again.status, 409);
});
