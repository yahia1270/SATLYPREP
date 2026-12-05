import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after, before } from 'node:test';

// V-13 follow-up: a discount reservation must hold a real, in-limit use of the code when its payment
// is confirmed. Covers late (expired) payments, released reservations, retries, concurrent and
// duplicate webhooks, refunds, cross-user reservations and the database guards.
// Real PostgreSQL (DATABASE_URL, disposable). Paymob is mocked in-process: any request other than
// the mocked endpoints throws, so no real payment or refund can ever be created.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';
const run = crypto.randomBytes(3).toString('hex').toUpperCase();
const HMAC_SECRET = 'test-only-hmac-secret';
const TTL_MS = 2 * 60 * 60 * 1000;

Object.assign(process.env, {
  PAYMOB_SECRET_KEY: 'egy_sk_test_mock', PAYMOB_PUBLIC_KEY: 'egy_pk_test_mock', PAYMOB_HMAC_SECRET: HMAC_SECRET,
  PAYMOB_INTEGRATION_ID: '4242', PAYMOB_CURRENCY: 'EGP', PAYMOB_BASE_URL: 'https://accept.paymob.com',
});
delete process.env.PAYMOB_SUBSCRIPTION_INTEGRATION_ID;

const createdUids: string[] = [];
const codeIds: number[] = [];
let seq = 0;
const realFetch = globalThis.fetch;
/** Intention element responses for the reconcile test, keyed by client secret. */
const paidElements = new Map<string, Record<string, unknown>>();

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

async function code(opts: { maxUses?: number | null; perUser?: number | null; percent?: number } = {}) {
  const { db, discountCodes } = await mods();
  const now = Date.now();
  const [row] = await db.insert(discountCodes).values({
    code: `L${run}${codeIds.length}Z`.slice(0, 20),
    description: 'test',
    discountType: 'percent',
    discountValue: opts.percent ?? 50,
    maxUses: opts.maxUses === undefined ? 1 : opts.maxUses,
    maxUsesPerUser: opts.perUser === undefined ? 1 : opts.perUser,
    isActive: true,
    startsAt: new Date(now - 60_000),
    expiresAt: new Date(now + 86_400_000),
  }).returning();
  codeIds.push(row.id);
  return row;
}

const fakeReq = () =>
  ({ headers: { host: 'localhost:3000', 'user-agent': 'test' }, ip: '127.0.0.1', socket: { remoteAddress: '127.0.0.1' }, path: '/test', originalUrl: '/test', secure: false } as never);

type User = Awaited<ReturnType<typeof student>>;

async function checkout(user: User, codeStr: string | undefined, planId = '1m') {
  const { createPaymentCheckoutForUser } = await import('./billingService.ts');
  return createPaymentCheckoutForUser({ req: fakeReq(), user, planId, discountCode: codeStr, endpointLabel: 'test' });
}

/** Checks out and returns the pending payment row (asserts success). */
async function checkoutPayment(user: User, codeStr: string | undefined, planId = '1m') {
  const res = await checkout(user, codeStr, planId);
  assert.equal(res.ok, true, JSON.stringify(res));
  if (!res.ok || res.activatedDirectly) throw new Error('expected a Paymob checkout');
  const { db, payments, eq } = await mods();
  const [pay] = await db.select().from(payments).where(eq(payments.id, res.paymentId));
  return pay;
}

function signedObj(pay: { amountCents: number; paymobOrderId: string | null }, opts: { success?: boolean; refunded?: boolean; txId?: number } = {}) {
  seq += 1;
  return {
    amount_cents: pay.amountCents, created_at: '2026-12-04T10:00:00', currency: 'EGP', error_occured: false,
    has_parent_transaction: Boolean(opts.refunded),
    id: opts.txId ?? Number(`7${(Date.now() % 1e7).toString().padStart(7, '0')}${String(seq).padStart(3, '0')}`),
    integration_id: 4242, is_3d_secure: true, is_auth: false, is_capture: false,
    is_refunded: Boolean(opts.refunded), is_standalone_payment: true, is_voided: false,
    order: { id: Number(pay.paymobOrderId) }, owner: 1, pending: false,
    source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' }, success: opts.success ?? true,
  };
}

async function deliver(obj: Record<string, unknown>) {
  const { getPaymobTransactionHmacString, processPaymobWebhook } = await import('../services/paymob.ts');
  const hmac = crypto.createHmac('sha512', HMAC_SECRET).update(getPaymobTransactionHmacString(obj)).digest('hex');
  return processPaymobWebhook({ body: { obj }, queryHmac: hmac, endpoint: 'test' });
}

async function redemptionFor(pay: { specialReference: string | null }) {
  const { db, discountRedemptions, eq, desc } = await mods();
  const [r] = await db.select().from(discountRedemptions).where(eq(discountRedemptions.merchantOrderId, pay.specialReference!)).orderBy(desc(discountRedemptions.id));
  return r;
}

async function setReservationAge(pay: { specialReference: string | null }, ageMs: number) {
  const { db, discountRedemptions, eq } = await mods();
  await db.update(discountRedemptions).set({ createdAt: new Date(Date.now() - ageMs) }).where(eq(discountRedemptions.merchantOrderId, pay.specialReference!));
}

async function paymentStatus(id: number) {
  const { db, payments, eq } = await mods();
  const [p] = await db.select().from(payments).where(eq(payments.id, id));
  return p.status;
}

async function isPremium(userId: number) {
  const { db, subscriptions, eq } = await mods();
  const [s] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  return Boolean(s && s.plan === 'premium' && s.status === 'active' && s.currentPeriodEnd && new Date(s.currentPeriodEnd) > new Date());
}

/** Scenario 14: usedCount equals the redeemed rows, and active uses never exceed the limits. */
async function assertCountersConsistent(codeId: number) {
  const { db, discountCodes, discountRedemptions, eq } = await mods();
  const [c] = await db.select().from(discountCodes).where(eq(discountCodes.id, codeId));
  const rows = await db.select().from(discountRedemptions).where(eq(discountRedemptions.discountCodeId, codeId));
  const redeemed = rows.filter((r) => r.status === 'redeemed');
  const active = rows.filter((r) => ['pending', 'failed', 'redeemed'].includes(r.status));
  assert.equal(c.usedCount, redeemed.length, `usedCount ${c.usedCount} vs ${redeemed.length} redeemed rows`);
  if (c.maxUses !== null) assert.ok(active.length <= c.maxUses, `${active.length} active uses > maxUses ${c.maxUses}`);
  if (c.maxUsesPerUser) {
    const perUser = new Map<number | null, number>();
    for (const r of active) perUser.set(r.userId, (perUser.get(r.userId) ?? 0) + 1);
    for (const n of perUser.values()) assert.ok(n <= c.maxUsesPerUser);
  }
  return { usedCount: c.usedCount, redeemed: redeemed.length, active: active.length, rows };
}

before(async () => {
  if (!hasDb) return;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === 'https://accept.paymob.com/v1/intention/') {
      seq += 1;
      return new Response(JSON.stringify({
        id: `pi_test_${run}_${seq}`,
        client_secret: `egy_csk_test_${run}_${seq}`,
        intention_order_id: Number(`${(Date.now() % 1e7)}${String(seq).padStart(3, '0')}`),
      }), { status: 201 });
    }
    const el = /\/v1\/intention\/element\/[^/]+\/([^/]+)\/$/.exec(url);
    if (el && paidElements.has(decodeURIComponent(el[1]))) {
      return new Response(JSON.stringify(paidElements.get(decodeURIComponent(el[1]))), { status: 200 });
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
  const { db, users, payments, checkoutOrders, discountCodes, discountRedemptions, subscriptions, inArray } = await mods();
  const rows = await db.select({ id: users.id }).from(users).where(inArray(users.uid, createdUids));
  const ids = rows.map((r) => r.id);
  if (codeIds.length) await db.delete(discountRedemptions).where(inArray(discountRedemptions.discountCodeId, codeIds)).catch(() => {});
  if (ids.length) {
    await db.delete(payments).where(inArray(payments.userId, ids)).catch(() => {});
    await db.delete(checkoutOrders).where(inArray(checkoutOrders.userId, ids)).catch(() => {});
    await db.delete(subscriptions).where(inArray(subscriptions.userId, ids)).catch(() => {});
    await db.delete(users).where(inArray(users.id, ids)).catch(() => {});
  }
  if (codeIds.length) await db.delete(discountCodes).where(inArray(discountCodes.id, codeIds)).catch(() => {});
  const { pool } = await import('../../db/index.ts');
  await pool.end().catch(() => {});
});

test('1. one-use code: two simultaneous reservations, exactly one succeeds', { skip }, async () => {
  const c = await code({ maxUses: 1 });
  const [a, b] = [await student('r1a'), await student('r1b')];
  const results = await Promise.all([checkout(a, c.code), checkout(b, c.code)]);
  assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results));
  const s = await assertCountersConsistent(c.id);
  assert.equal(s.active, 1);
});

test('3. original exploit: reservation expires, another student takes the use, the late payment gets NO discount', { skip }, async () => {
  const c = await code({ maxUses: 1 });
  const [a, b] = [await student('x3a'), await student('x3b')];
  const payA = await checkoutPayment(a, c.code);
  await setReservationAge(payA, TTL_MS + 60 * 60 * 1000); // 3 hours old
  const payB = await checkoutPayment(b, c.code); // releases A's stale reservation, takes the only use
  assert.equal((await redemptionFor(payA)).status, 'expired');

  const resA = await deliver(signedObj(payA));
  assert.equal(resA.body.activated, false, JSON.stringify(resA));
  assert.equal(resA.body.refundRequired, true);
  assert.equal(resA.body.reason, 'RESERVATION_EXPIRED_LIMIT_REACHED');
  const resB = await deliver(signedObj(payB));
  assert.equal(resB.body.activated, true, JSON.stringify(resB));

  assert.equal(await isPremium(a.id), false, 'late payer must not be activated');
  assert.equal(await isPremium(b.id), true);
  assert.equal(await paymentStatus(payA.id), 'refund_required');
  assert.equal(await paymentStatus(payB.id), 'succeeded');
  const s = await assertCountersConsistent(c.id);
  assert.deepEqual([s.usedCount, s.redeemed], [1, 1], 'exactly one student received the one-use discount');

  // Paymob retries the rejected delivery: still nothing activated, nothing counted.
  const { db, paymentEvents, eq } = await mods();
  const events = await db.select().from(paymentEvents).where(eq(paymentEvents.paymentId, payA.id));
  assert.ok(events.some((e) => e.eventType === 'transaction.discount_rejected'), 'rejection recorded for audit/support');
});

test('2. one-use code: two payment confirmations at the same moment, only one is discounted', { skip }, async () => {
  const c = await code({ maxUses: 1 });
  const [a, b] = [await student('p2a'), await student('p2b')];
  const payA = await checkoutPayment(a, c.code);
  await setReservationAge(payA, TTL_MS + 60_000);
  const payB = await checkoutPayment(b, c.code);
  const [resA, resB] = await Promise.all([deliver(signedObj(payA)), deliver(signedObj(payB))]);
  assert.equal([resA, resB].filter((r) => r.body.activated === true).length, 1, JSON.stringify([resA.body, resB.body]));
  assert.equal(resB.body.activated, true);
  assert.equal(await isPremium(a.id), false);
  const s = await assertCountersConsistent(c.id);
  assert.equal(s.usedCount, 1);
});

test('4. payment just before the reservation expires is honoured normally', { skip }, async () => {
  const c = await code({ maxUses: 1 });
  const a = await student('t4');
  const pay = await checkoutPayment(a, c.code);
  await setReservationAge(pay, TTL_MS - 10_000);
  const res = await deliver(signedObj(pay));
  assert.equal(res.body.activated, true, JSON.stringify(res));
  assert.equal((await redemptionFor(pay)).status, 'redeemed');
  assert.equal((await assertCountersConsistent(c.id)).usedCount, 1);
});

test('5. payment just after expiry: re-allocated only because a use is still free (audited), never beyond the limit', { skip }, async () => {
  const c = await code({ maxUses: 1 });
  const a = await student('t5');
  const pay = await checkoutPayment(a, c.code);
  await setReservationAge(pay, TTL_MS + 10_000);
  const res = await deliver(signedObj(pay));
  assert.equal(res.body.activated, true, JSON.stringify(res));
  const r = await redemptionFor(pay);
  assert.equal(r.status, 'redeemed');
  assert.ok(r.globalSlot === 1 && r.userSlot === 1, 're-allocated within the limit');
  assert.equal((await assertCountersConsistent(c.id)).usedCount, 1);
  // The use is now consumed: nobody else can reserve it.
  const other = await student('t5b');
  assert.equal((await checkout(other, c.code)).ok, false);
});

test('6. duplicate webhook delivery activates and counts once', { skip }, async () => {
  const c = await code({ maxUses: 5 });
  const a = await student('t6');
  const pay = await checkoutPayment(a, c.code);
  const obj = signedObj(pay);
  const first = await deliver(obj);
  const second = await deliver(obj);
  assert.equal(first.body.activated, true);
  assert.equal(second.body.duplicate, true, JSON.stringify(second));
  assert.equal((await assertCountersConsistent(c.id)).usedCount, 1);
});

test('7. the same webhook delivered concurrently activates and counts once', { skip }, async () => {
  const c = await code({ maxUses: 5 });
  const a = await student('t7');
  const pay = await checkoutPayment(a, c.code);
  const obj = signedObj(pay);
  const results = await Promise.all([deliver(obj), deliver(obj), deliver(obj)]);
  assert.equal(results.filter((r) => r.body.activated === true).length, 1, JSON.stringify(results.map((r) => r.body)));
  assert.equal((await assertCountersConsistent(c.id)).usedCount, 1);
});

test('8. released reservation followed by a late webhook: no discount once the use is gone', { skip }, async () => {
  const c = await code({ maxUses: 1 });
  const [a, b] = [await student('t8a'), await student('t8b')];
  const payA = await checkoutPayment(a, c.code);
  const { db, discountRedemptions, eq } = await mods();
  await db.update(discountRedemptions).set({ status: 'canceled' }).where(eq(discountRedemptions.merchantOrderId, payA.specialReference!));
  const payB = await checkoutPayment(b, c.code); // the released use goes to B
  const resA = await deliver(signedObj(payA));
  assert.equal(resA.body.activated, false, JSON.stringify(resA));
  assert.equal(resA.body.refundRequired, true);
  assert.equal((await deliver(signedObj(payB))).body.activated, true);
  assert.equal((await assertCountersConsistent(c.id)).usedCount, 1);
});

test('9. failed payment followed by a successful retry on the same checkout counts once', { skip }, async () => {
  const c = await code({ maxUses: 1 });
  const a = await student('t9');
  const pay = await checkoutPayment(a, c.code);
  const failed = await deliver(signedObj(pay, { success: false }));
  assert.equal(failed.body.activated ?? false, false);
  assert.equal((await redemptionFor(pay)).status, 'failed');
  const other = await student('t9b');
  assert.equal((await checkout(other, c.code)).ok, false, 'a failed attempt still holds the use while retry is possible');
  const ok = await deliver(signedObj(pay));
  assert.equal(ok.body.activated, true, JSON.stringify(ok));
  assert.equal((await redemptionFor(pay)).status, 'redeemed');
  assert.equal((await assertCountersConsistent(c.id)).usedCount, 1);
});

test('10. refund after a successful redemption releases the use and keeps counters exact', { skip }, async () => {
  const c = await code({ maxUses: 1 });
  const a = await student('t10');
  const pay = await checkoutPayment(a, c.code);
  assert.equal((await deliver(signedObj(pay))).body.activated, true);
  const refund = await deliver(signedObj(pay, { refunded: true }));
  assert.equal(refund.body.refunded, true, JSON.stringify(refund));
  assert.equal((await redemptionFor(pay)).status, 'refunded');
  assert.equal(await isPremium(a.id), false);
  assert.equal((await assertCountersConsistent(c.id)).usedCount, 0);
  const b = await student('t10b');
  const payB = await checkoutPayment(b, c.code); // the refunded use is available again
  assert.equal((await deliver(signedObj(payB))).body.activated, true);
  assert.equal((await assertCountersConsistent(c.id)).usedCount, 1);
});

test('11. two different students racing for the final available use: exactly one gets it', { skip }, async () => {
  const c = await code({ maxUses: 3 });
  for (const label of ['t11a', 't11b']) {
    const u = await student(label);
    const p = await checkoutPayment(u, c.code);
    assert.equal((await deliver(signedObj(p))).body.activated, true);
  }
  const [x, y] = [await student('t11x'), await student('t11y')];
  const results = await Promise.all([checkout(x, c.code), checkout(y, c.code)]);
  assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results));
  const winner = results.find((r) => r.ok);
  if (!winner?.ok || winner.activatedDirectly) throw new Error('unexpected');
  const { db, payments, eq } = await mods();
  const [p] = await db.select().from(payments).where(eq(payments.id, winner.paymentId));
  assert.equal((await deliver(signedObj(p))).body.activated, true);
  const s = await assertCountersConsistent(c.id);
  assert.deepEqual([s.usedCount, s.active], [3, 3]);
});

test("12. a payment bound to a different student's reservation is not discounted", { skip }, async () => {
  const c = await code({ maxUses: 5 });
  const [a, b] = [await student('t12a'), await student('t12b')];
  const payA = await checkoutPayment(a, c.code);
  const { db, discountRedemptions, eq } = await mods();
  // Simulate a reservation that belongs to someone else (e.g. a crafted or corrupted binding).
  await db.update(discountRedemptions).set({ userId: b.id }).where(eq(discountRedemptions.merchantOrderId, payA.specialReference!));
  const res = await deliver(signedObj(payA));
  assert.equal(res.body.activated, false, JSON.stringify(res));
  assert.equal(res.body.reason, 'RESERVATION_USER_MISMATCH');
  assert.equal(await isPremium(a.id), false);
  assert.equal(await isPremium(b.id), false);
  assert.equal((await redemptionFor(payA)).status, 'pending', "the other student's reservation is left untouched");
  await assertCountersConsistent(c.id);
});

test('13. a second payment cannot reuse an already consumed reservation', { skip }, async () => {
  const c = await code({ maxUses: 5, perUser: 3 });
  const a = await student('t13');
  const pay = await checkoutPayment(a, c.code);
  assert.equal((await deliver(signedObj(pay))).body.activated, true);
  // The database refuses a second payment carrying the same order reference.
  const { db, payments, eq } = await mods();
  await assert.rejects(
    db.insert(payments).values({
      userId: a.id, planId: pay.planId, billingType: 'one_time', amountCents: pay.amountCents, currency: 'EGP',
      status: 'pending', paymentMethod: 'paymob', description: 'copy', specialReference: pay.specialReference,
    })
  );
  // Even if the same payment row were re-opened (inconsistent state) and a NEW signed transaction
  // arrived for it, the already consumed reservation is not used a second time.
  // Normally the payment/order claim already stops this as a duplicate:
  await db.update(payments).set({ status: 'pending' }).where(eq(payments.id, pay.id));
  assert.equal((await deliver(signedObj(pay))).body.duplicate, true);
  // With the order re-opened as well, the reservation check itself refuses it.
  const { checkoutOrders } = await mods();
  await db.update(checkoutOrders).set({ status: 'pending' }).where(eq(checkoutOrders.merchantOrderId, pay.specialReference!));
  const res = await deliver(signedObj(pay));
  assert.equal(res.body.activated, false, JSON.stringify(res));
  assert.equal(res.body.reason, 'RESERVATION_ALREADY_CONSUMED');
  assert.equal((await assertCountersConsistent(c.id)).usedCount, 1);
});

test('refunding a rejected (never activated) payment does not revoke Premium from another payment', { skip }, async () => {
  const one = await code({ maxUses: 1 });
  const [a, b] = [await student('t15a'), await student('t15b')];
  const full = await checkoutPayment(a, undefined); // full-price purchase gives A Premium
  assert.equal((await deliver(signedObj(full))).body.activated, true);
  const late = await checkoutPayment(a, one.code, '3m');
  await setReservationAge(late, TTL_MS + 60_000);
  await checkoutPayment(b, one.code);
  assert.equal((await deliver(signedObj(late))).body.refundRequired, true);
  assert.equal(await isPremium(a.id), true);
  const refund = await deliver(signedObj(late, { refunded: true }));
  assert.equal(refund.body.refunded, true);
  assert.equal(await paymentStatus(late.id), 'refunded');
  assert.equal(await isPremium(a.id), true, 'Premium from the full-price payment survives');
  await assertCountersConsistent(one.id);
});

test('reconcile (student-triggered status check) applies the same rule to a late payment', { skip }, async () => {
  const c = await code({ maxUses: 1 });
  const [a, b] = [await student('t16a'), await student('t16b')];
  const payA = await checkoutPayment(a, c.code);
  await setReservationAge(payA, TTL_MS + 60_000);
  await checkoutPayment(b, c.code);
  paidElements.set(payA.externalInvoiceId!, { paid: true, status: 'confirmed', payment_keys: [{ id: 990000 + seq }], order_id: payA.paymobOrderId });
  const { reconcilePaymentWithPaymob } = await import('../services/paymob.ts');
  const res = await reconcilePaymentWithPaymob(payA.id);
  assert.equal(res.activated, false, JSON.stringify(res));
  assert.equal(res.status, 'refund_required');
  assert.equal(await isPremium(a.id), false);
  assert.equal(await paymentStatus(payA.id), 'refund_required');
  // A later webhook for the same payment changes nothing.
  assert.notEqual((await deliver(signedObj(payA))).body.activated, true);
  assert.equal(await isPremium(a.id), false);
  await assertCountersConsistent(c.id);
});

test('database guards: limit trigger and one active redemption per order hold even if the application is bypassed', { skip }, async () => {
  const c = await code({ maxUses: 1, perUser: null });
  const [a, b] = [await student('g1'), await student('g2')];
  const { db, discountRedemptions, eq } = await mods();
  const base = { discountCodeId: c.id, codeUsed: c.code, planKey: '1m', originalPriceEgp: 100, discountAmountEgp: 50, finalPriceEgp: 50 };
  await db.insert(discountRedemptions).values({ ...base, userId: a.id, status: 'redeemed', merchantOrderId: `g-${run}-1` });
  await assert.rejects(
    db.insert(discountRedemptions).values({ ...base, userId: b.id, status: 'pending', merchantOrderId: `g-${run}-2` }),
    (e: { cause?: { constraint?: string }; constraint?: string }) =>
      (e.cause?.constraint ?? e.constraint) === 'discount_redemptions_limit_guard'
  );
  // Re-activating an expired row is checked too.
  const [expired] = await db.insert(discountRedemptions).values({ ...base, userId: b.id, status: 'expired', merchantOrderId: `g-${run}-3` }).returning();
  await assert.rejects(db.update(discountRedemptions).set({ status: 'redeemed' }).where(eq(discountRedemptions.id, expired.id)));

  const c2 = await code({ maxUses: null, perUser: null });
  const base2 = { ...base, discountCodeId: c2.id, codeUsed: c2.code };
  await db.insert(discountRedemptions).values({ ...base2, userId: a.id, status: 'pending', merchantOrderId: `g-${run}-order` });
  await assert.rejects(
    db.insert(discountRedemptions).values({ ...base2, userId: a.id, status: 'pending', merchantOrderId: `g-${run}-order` }),
    (e: { cause?: { constraint?: string }; constraint?: string }) =>
      (e.cause?.constraint ?? e.constraint) === 'discount_redemptions_active_order_idx'
  );
});
