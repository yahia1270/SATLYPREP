import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';

// Security monitoring: suspicious-activity detectors and log hygiene.
// Needs a DISPOSABLE Postgres (DATABASE_URL). External services are mocked.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';
const run = crypto.randomBytes(3).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const HMAC_SECRET = 'test-only-hmac-secret';
process.env.PAYMOB_HMAC_SECRET = HMAC_SECRET;
process.env.PAYMOB_INTEGRATION_ID = '4242';
process.env.PAYMOB_CURRENCY = 'EGP';
process.env.TWO_FACTOR_ENCRYPTION_KEY ||= 'test-only-two-factor-key-of-32-chars!!';

let base = '';
let server: http.Server | null = null;
const createdUids: string[] = [];
let seq = 0;
const startedAt = new Date();

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function events(type: string) {
  const { db, securityAuditLogs, and, eq, gte } = await mods();
  return db.select().from(securityAuditLogs).where(and(eq(securityAuditLogs.eventType, type), gte(securityAuditLogs.createdAt, startedAt)));
}
const settle = () => new Promise((r) => setTimeout(r, 300)); // audit writes are fire-and-forget

async function user(label: string, opts: { admin?: boolean } = {}) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const { db, users, eq } = await mods();
  const uid = `test-${run}-${label}-${++seq}`;
  createdUids.push(uid);
  let u = await getOrCreateUser({ uid, email: `${label}.${run}.${seq}@example.com`, emailVerified: true });
  [u] = await db.update(users).set({ role: opts.admin ? 'admin' : 'student', twoFactorEnabled: Boolean(opts.admin) }).where(eq(users.id, u.id)).returning();
  return u;
}

async function call(path: string, opts: { body?: unknown; ip?: string; cookie?: string; method?: string } = {}) {
  const res = await fetch(base + path, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: {
      'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest', 'X-Forwarded-For': opts.ip ?? '198.51.100.9',
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

before(async () => {
  if (!hasDb) return;
  for (const k of ['TURNSTILE_SECRET_KEY', 'VITE_TURNSTILE_SITE_KEY']) delete process.env[k];
  const { ensureSeeded } = await import('../../db/seed.ts');
  await ensureSeeded();
  const express = (await import('express')).default;
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());
  app.use('/api/auth', (await import('../routes/auth.ts')).default);
  app.use('/api/account', (await import('../routes/account.ts')).default);
  app.use('/api/admin', (await import('../routes/admin.ts')).default);
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db, users, payments, checkoutOrders, inArray } = await mods();
  const rows = await db.select({ id: users.id }).from(users).where(inArray(users.uid, createdUids));
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await db.delete(payments).where(inArray(payments.userId, ids)).catch(() => {});
    await db.delete(checkoutOrders).where(inArray(checkoutOrders.userId, ids)).catch(() => {});
    await db.delete(users).where(inArray(users.id, ids)).catch(() => {});
  }
});

test('audit logs never contain passwords, tokens, payment credentials or raw email addresses', { skip }, async () => {
  const { logSecurityEvent } = await import('./securityAudit.ts');
  const printed: string[] = [];
  const origWarn = console.warn;
  console.warn = (...a: unknown[]) => printed.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
  try {
    await logSecurityEvent({
      eventType: `REDACTION_PROBE_${run}`,
      severity: 'alert',
      endpoint: 'test',
      details: {
        password: 'Hunter2-Secret!',
        idToken: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJlc2lnbmF0dXJl',
        authTicket: 'A'.repeat(43),
        hmac: 'f'.repeat(128),
        cardNumber: '4111111111111111',
        nested: { otp: '493817', authorization: 'Bearer abc.def.ghi', cvv: '123' },
        contact: 'reach me at Jane.Doe@Example.com please',
        list: ['token=supersecretvalue1234567890abcdef'],
        reason: 'unmatched_order',
        merchantOrderId: 'satlye-12-20261205-1796043936618217a0bdc30ab',
        rawTicketValue: 'Xk3_pQ9vLm2-Rt7wYz4aB8cD1eF6gH0iJ5kL2mN9oP3',
        code: 'TRIAL_HOUSEHOLD_LIMIT',
      },
    });
  } finally {
    console.warn = origWarn;
  }
  const [row] = await events(`REDACTION_PROBE_${run}`);
  const stored = JSON.stringify(row.detailsJson);
  for (const secret of ['Xk3_pQ9vLm2', 'Hunter2', 'eyJhbGci', 'AAAAAAAAAAAAAAAA', 'ffffffffffffffff', '4111111111111111', '493817', 'abc.def.ghi', '"123"', 'Jane.Doe@Example.com', 'supersecretvalue']) {
    assert.ok(!stored.includes(secret), `stored details leak ${secret}: ${stored}`);
    assert.ok(!printed.join('\n').includes(secret), `console output leaks ${secret}`);
  }
  assert.match(stored, /unmatched_order/, 'non-sensitive context is kept');
  assert.match(stored, /TRIAL_HOUSEHOLD_LIMIT/, 'error codes are kept');
  assert.match(stored, /satlye-12-20261205-1796043936618217a0bdc30ab/, 'payment references are kept for investigations');
  assert.ok(!stored.includes('Xk3_pQ9vLm2'), 'random token-shaped values are removed even under innocent keys');
  assert.match(stored, /J\*\*\*@example\.com/i, 'emails are masked, not dropped');
});

test('credential stuffing (one network, many accounts) raises an alert without storing the emails', { skip }, async () => {
  const ip = '203.0.113.77';
  for (let i = 0; i < 12; i++) {
    await call('/api/auth/login-attempt', { body: { email: `victim${i}.${run}@example.com`, action: 'failure' }, ip });
  }
  await settle();
  const alerts = (await events('SUSPICIOUS_LOGIN_ACTIVITY')).filter((e) => (e.detailsJson as any).pattern === 'many_accounts_one_network');
  assert.equal(alerts.length, 1, 'one alert (deduplicated)');
  assert.ok(!JSON.stringify(alerts[0].detailsJson).includes('@'), 'no email addresses in details');
});

test('one account attacked from many networks raises an alert', { skip }, async () => {
  const email = `target.${run}@example.com`;
  for (let i = 0; i < 6; i++) {
    await call('/api/auth/login-attempt', { body: { email, action: 'failure' }, ip: `198.18.${i}.10` });
  }
  await settle();
  const alerts = (await events('SUSPICIOUS_LOGIN_ACTIVITY')).filter((e) => (e.detailsJson as any).pattern === 'many_networks_one_account');
  assert.equal(alerts.length, 1);
});

test('normal sign-in activity does not raise alerts', { skip }, async () => {
  const before = (await events('SUSPICIOUS_LOGIN_ACTIVITY')).length;
  for (let i = 0; i < 3; i++) {
    await call('/api/auth/login-attempt', { body: { email: `normal${i}.${run}@example.com`, action: 'failure' }, ip: `192.0.2.${i + 1}` });
  }
  await settle();
  assert.equal((await events('SUSPICIOUS_LOGIN_ACTIVITY')).length, before);
});

test('repeated payment failures for one student raise a single alert', { skip }, async () => {
  const u = await user('payfail');
  const { db, payments, checkoutOrders } = await mods();
  const { getPaymobTransactionHmacString, processPaymobWebhook } = await import('../services/paymob.ts');
  for (let i = 0; i < 4; i++) {
    const ref = `satlyd-${u.id}-30-${Date.now()}${run}${i}`;
    const orderId = `ord-${run}-${u.id}-${i}`;
    await db.insert(payments).values({ userId: u.id, planId: '1m', billingType: 'one_time', amountCents: 49900, currency: 'EGP', status: 'pending', paymentMethod: 'paymob', description: 't', specialReference: ref, paymobOrderId: orderId });
    await db.insert(checkoutOrders).values({ merchantOrderId: ref, paymobOrderId: orderId, userId: u.id, planKey: '1m', planKind: 'duration', planLabel: '30 days', durationDays: 30, expectedAmountCents: 49900, currency: 'EGP', status: 'pending' });
    const obj = {
      amount_cents: 49900, created_at: '2026-11-30T10:00:00', currency: 'EGP', error_occured: false, has_parent_transaction: false,
      id: Number(`8${Date.now() % 1e8}${i}`), integration_id: 4242, is_3d_secure: true, is_auth: false, is_capture: false, is_refunded: false,
      is_standalone_payment: true, is_voided: false, order: { id: orderId }, owner: 1, pending: false,
      source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' }, success: false,
    };
    const hmac = crypto.createHmac('sha512', HMAC_SECRET).update(getPaymobTransactionHmacString(obj)).digest('hex');
    await processPaymobWebhook({ body: { obj }, queryHmac: hmac, endpoint: 'test' });
  }
  await settle();
  const alerts = (await events('REPEATED_PAYMENT_FAILURES')).filter((e) => e.userId === u.id);
  assert.equal(alerts.length, 1, 'alerted once (deduplicated)');
  assert.ok(Number((alerts[0].detailsJson as any).failuresIn24h) >= 3);
  assert.ok(!JSON.stringify(alerts[0].detailsJson).includes('2346'), 'no card data');
});

test('abnormal trial volume and household-limit hits are recorded', { skip }, async () => {
  process.env.TRIAL_ALERT_PER_HOUR = '2';
  try {
    const { createDbSession } = await import('./sessions.ts');
    const device = `dev-${run}-${crypto.randomBytes(6).toString('hex')}`;
    for (let i = 0; i < 4; i++) {
      const u = await user(`trialvol${i}`);
      const s = await createDbSession({ userId: u.id, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true });
      await call('/api/account/trial/start', { body: {}, ip: '203.0.113.88', cookie: `satly_session=${s.rawToken}; satly_device=${device}` });
    }
    await settle();
    assert.ok((await events('ABNORMAL_TRIAL_VOLUME')).length >= 1, 'volume alert');
    assert.ok((await events('TRIAL_HOUSEHOLD_LIMIT_HIT')).length >= 1, 'household limit hit recorded');
  } finally {
    delete process.env.TRIAL_ALERT_PER_HOUR;
  }
});

test('administrative changes are recorded with route, target and outcome (no request bodies)', { skip }, async () => {
  const admin = await user('auditadmin', { admin: true });
  const target = await user('audittarget');
  const { createDbSession } = await import('./sessions.ts');
  const s = await createDbSession({ userId: admin.id, userAgent: UA, ipAddress: '198.51.100.9', emailLoginVerified: true, twoFactorVerified: true, adminGateVerified: true });
  const cookie = `satly_session=${s.rawToken}`;
  const r = await call(`/api/admin/users/${target.id}/profile`, { cookie, method: 'PATCH', body: { displayName: 'Secret Name 123' } });
  assert.ok(r.status < 500, JSON.stringify(r.json));
  await settle();
  const rows = (await events('ADMIN_ACTION')).filter((e) => e.userId === admin.id);
  assert.equal(rows.length, 1);
  const d = rows[0].detailsJson as any;
  assert.equal(d.method, 'PATCH');
  assert.equal(d.route, '/users/:id/profile');
  assert.equal(String(d.targetId), String(target.id));
  assert.equal(typeof d.status, 'number');
  assert.ok(!JSON.stringify(d).includes('Secret Name'), 'request body not logged');
  // Reads are not logged as admin changes.
  await call('/api/admin/users', { cookie });
  await settle();
  assert.equal((await events('ADMIN_ACTION')).filter((e) => e.userId === admin.id).length, 1);
});
