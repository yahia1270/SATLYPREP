import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after, before } from 'node:test';

// Discount-code redemption under concurrency. Paymob is mocked in-process: any request that is not
// the mocked intention endpoint throws, so no real payment can ever be created.
// Needs a DISPOSABLE Postgres (DATABASE_URL).
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';
const run = crypto.randomBytes(3).toString('hex').toUpperCase();
const HMAC_SECRET = 'test-only-hmac-secret';

Object.assign(process.env, {
  PAYMOB_SECRET_KEY: 'egy_sk_test_mock', PAYMOB_PUBLIC_KEY: 'egy_pk_test_mock', PAYMOB_HMAC_SECRET: HMAC_SECRET,
  PAYMOB_INTEGRATION_ID: '4242', PAYMOB_CURRENCY: 'EGP', PAYMOB_BASE_URL: 'https://accept.paymob.com',
});

const createdUids: string[] = [];
const codeIds: number[] = [];
let intentionSeq = 0;
const realFetch = globalThis.fetch;

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function student(label: string) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const uid = `test-${run}-${label}-${crypto.randomBytes(3).toString('hex')}`;
  createdUids.push(uid);
  return getOrCreateUser({ uid, email: `${uid}@example.com`, emailVerified: true });
}

async function code(opts: { percent?: number; maxUses?: number | null; perUser?: number | null; expired?: boolean; notStarted?: boolean; firstPurchaseOnly?: boolean }) {
  const { db, discountCodes } = await mods();
  const now = Date.now();
  const [row] = await db.insert(discountCodes).values({
    code: `T${run}${codeIds.length}X`.slice(0, 20),
    description: 'test',
    discountType: 'percent',
    discountValue: opts.percent ?? 50,
    maxUses: opts.maxUses ?? null,
    maxUsesPerUser: opts.perUser === undefined ? 1 : opts.perUser,
    firstPurchaseOnly: opts.firstPurchaseOnly ?? false,
    isActive: true,
    startsAt: new Date(opts.notStarted ? now + 3_600_000 : now - 60_000),
    expiresAt: new Date(opts.expired ? now - 60_000 : now + 86_400_000),
  }).returning();
  codeIds.push(row.id);
  return row;
}

const fakeReq = () =>
  ({ headers: { host: 'localhost:3000', 'user-agent': 'test' }, ip: '127.0.0.1', socket: { remoteAddress: '127.0.0.1' }, path: '/test', originalUrl: '/test', secure: false } as never);

async function checkout(user: { id: number; email: string; displayName: string }, planId: string, discountCode: string) {
  const { createPaymentCheckoutForUser } = await import('./billingService.ts');
  return createPaymentCheckoutForUser({ req: fakeReq(), user, planId, discountCode, endpointLabel: 'test' });
}

async function activeRedemptions(codeId: number) {
  const { db, discountRedemptions, and, eq, inArray } = await mods();
  return db.select().from(discountRedemptions).where(and(eq(discountRedemptions.discountCodeId, codeId), inArray(discountRedemptions.status, ['pending', 'failed', 'redeemed'])));
}

before(async () => {
  if (!hasDb) return;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === 'https://accept.paymob.com/v1/intention/') {
      intentionSeq += 1;
      await new Promise((r) => setTimeout(r, 20)); // widen the race window like a real network call
      return new Response(JSON.stringify({
        id: `pi_test_${run}_${intentionSeq}`,
        client_secret: `egy_csk_test_${run}_${intentionSeq}`,
        intention_order_id: Number(`${Date.now() % 1e8}${intentionSeq}`),
      }), { status: 201 });
    }
    if (url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost')) return realFetch(input, init);
    throw new Error(`Blocked outbound request in test: ${url}`);
  }) as typeof fetch;
  const { ensureSeeded } = await import('../../db/seed.ts');
  await ensureSeeded();
});

after(async () => {
  globalThis.fetch = realFetch;
  if (!hasDb) return;
  const { db, users, payments, checkoutOrders, discountCodes, inArray } = await mods();
  const rows = await db.select({ id: users.id }).from(users).where(inArray(users.uid, createdUids));
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await db.delete(payments).where(inArray(payments.userId, ids)).catch(() => {});
    await db.delete(checkoutOrders).where(inArray(checkoutOrders.userId, ids)).catch(() => {});
    await db.delete(users).where(inArray(users.id, ids)).catch(() => {});
  }
  if (codeIds.length) await db.delete(discountCodes).where(inArray(discountCodes.id, codeIds)).catch(() => {});
});

test('two simultaneous checkouts by one student cannot both get a once-per-student discount', { skip }, async () => {
  const c = await code({ perUser: 1 });
  const u = await student('same');
  const results = await Promise.all([checkout(u, '1m', c.code), checkout(u, '3m', c.code), checkout(u, '6m', c.code)]);
  assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results.map((r) => (r.ok ? 'ok' : r.error))));
  assert.equal((await activeRedemptions(c.id)).length, 1);
});

test('a second checkout while the first discounted one is still pending is refused', { skip }, async () => {
  const c = await code({ perUser: 1 });
  const u = await student('sequential');
  assert.equal((await checkout(u, '1m', c.code)).ok, true);
  const second = await checkout(u, '3m', c.code);
  assert.equal(second.ok, false);
});

test('when only one use remains, two students racing for it: exactly one wins', { skip }, async () => {
  const c = await code({ maxUses: 1 });
  const [a, b] = await Promise.all([student('race-a'), student('race-b')]);
  const results = await Promise.all([checkout(a, '1m', c.code), checkout(b, '1m', c.code)]);
  assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results.map((r) => (r.ok ? 'ok' : r.error))));
});

test('global usage limit holds under concurrent checkouts by many students', { skip }, async () => {
  const c = await code({ maxUses: 3 });
  const users = await Promise.all(Array.from({ length: 10 }, (_, i) => student(`many${i}`)));
  const results = await Promise.all(users.map((u) => checkout(u, '1m', c.code)));
  assert.equal(results.filter((r) => r.ok).length, 3);
  assert.equal((await activeRedemptions(c.id)).length, 3);
});

test('100%-off codes: repeated simultaneous redemption by one student activates once', { skip }, async () => {
  const c = await code({ percent: 100, perUser: 1 });
  const u = await student('free100');
  const results = await Promise.all(Array.from({ length: 5 }, () => checkout(u, '1m', c.code)));
  assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results.map((r) => (r.ok ? 'ok' : r.error))));
  const { db, discountCodes, eq } = await mods();
  const [row] = await db.select().from(discountCodes).where(eq(discountCodes.id, c.id));
  assert.equal(row.usedCount, 1);
});

test('expired and not-yet-started codes are refused; nothing is reserved', { skip }, async () => {
  const u = await student('dates');
  for (const c of [await code({ expired: true }), await code({ notStarted: true })]) {
    const r = await checkout(u, '1m', c.code);
    assert.equal(r.ok, false);
    assert.equal((await activeRedemptions(c.id)).length, 0);
  }
});

test('database rejects a duplicate active redemption slot even if application checks are bypassed', { skip }, async () => {
  const c = await code({ perUser: 1 });
  const u = await student('dbguard');
  const { db, discountRedemptions } = await mods();
  const row = { discountCodeId: c.id, userId: u.id, codeUsed: c.code, planKey: '1m', originalPriceEgp: 100, discountAmountEgp: 50, finalPriceEgp: 50, status: 'pending', userSlot: 1 } as never;
  await db.insert(discountRedemptions).values(row);
  await assert.rejects(db.insert(discountRedemptions).values(row));
});

test('legit flow: discounted checkout, payment succeeds, use counted once; a failed checkout frees the slot', { skip }, async () => {
  const c = await code({ perUser: 1, maxUses: 5 });
  const u = await student('legit');
  const first = await checkout(u, '1m', c.code);
  assert.equal(first.ok, true);
  if (!first.ok || first.activatedDirectly) throw new Error('unexpected');
  assert.ok(first.amountCents < 100 * 100 * 1000, 'discounted amount');
  // Duplicate request (same plan) reuses the same pending checkout: still one reservation.
  const dup = await checkout(u, '1m', c.code);
  assert.equal(dup.ok && !dup.activatedDirectly ? dup.paymentId : -1, first.paymentId);
  assert.equal((await activeRedemptions(c.id)).length, 1);

  // The card is declined: Paymob reports a failed transaction, then the order expires unpaid.
  const { db, payments, discountRedemptions, discountCodes, eq, sql } = await mods();
  const [pay] = await db.select().from(payments).where(eq(payments.id, first.paymentId));
  const { getPaymobTransactionHmacString, processPaymobWebhook } = await import('../services/paymob.ts');
  const sign = (obj: Record<string, unknown>) => crypto.createHmac('sha512', HMAC_SECRET).update(getPaymobTransactionHmacString(obj)).digest('hex');
  const tx = (success: boolean) => ({
    amount_cents: pay.amountCents, created_at: '2026-11-30T10:00:00', currency: 'EGP', error_occured: false, has_parent_transaction: false,
    id: Number(`9${Date.now() % 1e8}${success ? 1 : 0}`), integration_id: 4242, is_3d_secure: true, is_auth: false, is_capture: false,
    is_refunded: false, is_standalone_payment: true, is_voided: false, order: { id: pay.paymobOrderId }, owner: 1, pending: false,
    source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' }, success,
  });
  // A retry on the same checkout succeeds: the use is counted exactly once.
  const failed = tx(false);
  await processPaymobWebhook({ body: { obj: failed }, queryHmac: sign(failed), endpoint: 'test' });
  const ok = tx(true);
  const res = await processPaymobWebhook({ body: { obj: ok }, queryHmac: sign(ok), endpoint: 'test' });
  assert.equal(res.body.activated, true, JSON.stringify(res));
  const [codeRow] = await db.select().from(discountCodes).where(eq(discountCodes.id, c.id));
  assert.equal(codeRow.usedCount, 1);
  const [red] = await db.select().from(discountRedemptions).where(eq(discountRedemptions.merchantOrderId, pay.specialReference!));
  assert.equal(red.status, 'redeemed');

  // Another student's abandoned checkout releases its reservation after it goes stale.
  const v = await student('abandon');
  const c2 = await code({ maxUses: 1 });
  assert.equal((await checkout(v, '1m', c2.code)).ok, true);
  const w = await student('next');
  assert.equal((await checkout(w, '1m', c2.code)).ok, false, 'held while the first checkout may still be paid');
  await db.execute(sql`update discount_redemptions set created_at = now() - interval '3 hours' where discount_code_id = ${c2.id}`);
  assert.equal((await checkout(w, '1m', c2.code)).ok, true, 'stale reservation released');
});
