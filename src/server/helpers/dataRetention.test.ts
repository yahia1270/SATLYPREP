import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { withCsrf } from '../testing/csrf.ts';

// Data cleanup after account deletion, the scheduled retention cleanup, and the checkout
// "start access now" step, through the real routes. Needs a DISPOSABLE Postgres (DATABASE_URL).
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

async function account(email: string) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const { createDbSession } = await import('./sessions.ts');
  const uid = `test-ret-${run}-${++seq}`;
  createdUids.push(uid);
  let u = await getOrCreateUser({ uid, email, emailVerified: true });
  if (u.role !== 'student') {
    const { db, users, eq } = await mods();
    [u] = await db.update(users).set({ role: 'student' }).where(eq(users.id, u.id)).returning();
  }
  const s = await createDbSession({ userId: u.id, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true });
  const device = `dev-${run}-${crypto.randomBytes(8).toString('hex')}`;
  return { user: u, cookie: `satly_session=${s.rawToken}; satly_device=${device}` };
}

async function call(cookie: string, path: string, body?: unknown, ip = '198.51.100.7') {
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

before(async () => {
  if (!hasDb) return;
  for (const k of ['TURNSTILE_SECRET_KEY', 'VITE_TURNSTILE_SITE_KEY']) delete process.env[k];
  process.env.SITE_TRIAL_ENABLED = 'true'; // these tests cover the no-card site trial's abuse checks
  const { ensureSeeded } = await import('../../db/seed.ts');
  await ensureSeeded();
  const { ensureSchemaColumns } = await import('../../db/ensureSchema.ts');
  await ensureSchemaColumns();
  const express = (await import('express')).default;
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());
  app.use('/api/account', (await import('../routes/account.ts')).default);
  app.use('/api/payments', (await import('../routes/payments.ts')).default);
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db, users, inArray } = await mods();
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
});

test('deleting an account removes its email from trial, invite, security and sign-in records', { skip }, async () => {
  const { db, trialClaims, referrals, securityAuditLogs, authTickets, trialPhoneClaims, users, eq } = await mods();
  const email = `leaver.${run}@example.com`;
  const a = await account(email);
  const referrer = await account(`referrer.${run}@example.com`);

  assert.equal((await call(a.cookie, '/api/account/trial/start', {})).status, 200);
  await db.insert(referrals).values({
    referrerUserId: referrer.user.id,
    referredUserId: a.user.id,
    referredEmail: email,
    referredDisplayName: 'Leaver Name',
    referralCodeUsed: `CODE${run}`,
  });
  const [log] = await db
    .insert(securityAuditLogs)
    .values({ eventType: 'test_event', userId: a.user.id, userEmail: email, ipAddress: '198.51.100.7', endpoint: 'test' })
    .returning();
  await db.insert(trialPhoneClaims).values({
    phoneNormalized: `+2010${run}${seq}`,
    phoneMasked: '+20***',
    userId: a.user.id,
    userEmail: email,
  });
  const { issueAuthTicket } = await import('./authTickets.ts');
  await issueAuthTicket({ kind: 'login', email });

  const { deleteAccountWithCleanup, ERASED_EMAIL_PREFIX } = await import('./dataRetention.ts');
  await deleteAccountWithCleanup({ id: a.user.id, email: a.user.email, canonicalEmail: a.user.canonicalEmail });

  assert.equal((await db.select().from(users).where(eq(users.id, a.user.id))).length, 0, 'account gone');

  const claims = await db.select().from(trialClaims).where(eq(trialClaims.canonicalEmail, email));
  assert.equal(claims.length, 0, 'no trial record keeps the email');
  const erased = await db
    .select()
    .from(trialClaims)
    .where(eq(trialClaims.email, ''));
  assert.ok(erased.some((c) => c.canonicalEmail.startsWith(ERASED_EMAIL_PREFIX)), 'trial record kept as a one-way code');

  const [ref] = await db.select().from(referrals).where(eq(referrals.referrerUserId, referrer.user.id));
  assert.ok(ref.referredEmail.startsWith(ERASED_EMAIL_PREFIX));
  assert.equal(ref.referredDisplayName, 'Deleted account');

  const [logAfter] = await db.select().from(securityAuditLogs).where(eq(securityAuditLogs.id, log.id));
  assert.equal(logAfter.userEmail, null);
  assert.equal(logAfter.userId, null);

  assert.equal((await db.select().from(authTickets).where(eq(authTickets.email, email))).length, 0);
  assert.equal((await db.select().from(trialPhoneClaims).where(eq(trialPhoneClaims.userEmail, email))).length, 0);
});

test('signing up again with a deleted account’s email does not get a second free trial', { skip }, async () => {
  const email = `again.${run}@example.com`;
  const first = await account(email);
  assert.equal((await call(first.cookie, '/api/account/trial/start', {}, '198.51.100.20')).status, 200);
  const { deleteAccountWithCleanup } = await import('./dataRetention.ts');
  await deleteAccountWithCleanup({ id: first.user.id, email: first.user.email, canonicalEmail: first.user.canonicalEmail });

  const second = await account(email);
  const r = await call(second.cookie, '/api/account/trial/start', {}, '198.51.100.21');
  assert.notEqual(r.status, 200, `second trial must be refused: ${JSON.stringify(r.json)}`);
  const elig = await call(second.cookie, '/api/account/trial/eligibility');
  assert.equal(elig.json.trialUsed ?? elig.json.eligibility?.trialUsed, true, JSON.stringify(elig.json));
});

test('the account delete route uses the cleanup', { skip }, async () => {
  const { db, securityAuditLogs, eq } = await mods();
  const email = `selfdelete.${run}@example.com`;
  const a = await account(email);
  const [log] = await db
    .insert(securityAuditLogs)
    .values({ eventType: 'test_event', userId: a.user.id, userEmail: email, ipAddress: '198.51.100.8', endpoint: 'test' })
    .returning();
  const res = await fetch(`${base}/api/account/me`, {
    method: 'DELETE',
    headers: withCsrf({ 'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest', Cookie: a.cookie }),
  });
  assert.equal(res.status, 200, await res.text());
  const [after] = await db.select().from(securityAuditLogs).where(eq(securityAuditLogs.id, log.id));
  assert.equal(after.userEmail, null);
  assert.equal(after.userId, null);
});

test('old security logs and trial records are deleted after the stated periods', { skip }, async () => {
  const { db, securityAuditLogs, trialClaims, eq } = await mods();
  const { DATA_RETENTION_DAYS } = await import('../../lib/legal.ts');
  const day = 24 * 60 * 60 * 1000;
  const now = new Date();
  const [oldLog] = await db
    .insert(securityAuditLogs)
    .values({ eventType: 'old', ipAddress: '198.51.100.9', endpoint: 'test', createdAt: new Date(now.getTime() - (DATA_RETENTION_DAYS.securityLogs + 1) * day) })
    .returning();
  const [newLog] = await db
    .insert(securityAuditLogs)
    .values({ eventType: 'new', ipAddress: '198.51.100.9', endpoint: 'test', createdAt: new Date(now.getTime() - 10 * day) })
    .returning();
  const oldStart = new Date(now.getTime() - (DATA_RETENTION_DAYS.trialRecords + 1) * day);
  const [oldClaim] = await db
    .insert(trialClaims)
    .values({ canonicalEmail: `oldtrial.${run}@example.com`, email: `oldtrial.${run}@example.com`, trialStartedAt: oldStart, trialExpiresAt: oldStart, createdAt: oldStart })
    .returning();

  const { runDataRetentionCleanup } = await import('./dataRetention.ts');
  const r = await runDataRetentionCleanup(now);
  assert.ok(r.securityLogsDeleted >= 1);
  assert.ok(r.trialClaimsDeleted >= 1);
  assert.equal((await db.select().from(securityAuditLogs).where(eq(securityAuditLogs.id, oldLog.id))).length, 0);
  assert.equal((await db.select().from(securityAuditLogs).where(eq(securityAuditLogs.id, newLog.id))).length, 1);
  assert.equal((await db.select().from(trialClaims).where(eq(trialClaims.id, oldClaim.id))).length, 0);
  await db.delete(securityAuditLogs).where(eq(securityAuditLogs.id, newLog.id));
});

test('checkout without the "start access now" box is refused', { skip }, async () => {
  const a = await account(`buyer.${run}@example.com`);
  for (const p of ['/api/payments/create']) {
    const r = await call(a.cookie, p, { planId: '1m', billingType: 'one_time' });
    assert.equal(r.status, 400, `${p}: ${JSON.stringify(r.json)}`);
    assert.equal(r.json.code, 'IMMEDIATE_ACCESS_CONSENT_REQUIRED');
    const ok = await call(a.cookie, p, { planId: '1m', billingType: 'one_time', immediateAccessConsent: true });
    assert.notEqual(ok.json.code, 'IMMEDIATE_ACCESS_CONSENT_REQUIRED', `${p}: ${JSON.stringify(ok.json)}`);
  }
});

test('with SITE_TRIAL_ENABLED off, the no-card trial is refused and points to checkout', { skip }, async () => {
  const a = await account(`cardtrial.${run}@example.com`);
  process.env.SITE_TRIAL_ENABLED = 'false';
  try {
    const r = await call(a.cookie, '/api/account/trial/start', {});
    assert.equal(r.status, 410);
    assert.equal(r.json.code, 'SITE_TRIAL_DISABLED');
  } finally {
    process.env.SITE_TRIAL_ENABLED = 'true';
  }
});
