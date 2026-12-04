import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after, before } from 'node:test';

// Paymob transaction webhook security tests. Payloads are signed with a TEST-ONLY HMAC secret
// exactly like Paymob signs them; attacks only tamper with fields outside the signature.
// Needs a DISPOSABLE Postgres (DATABASE_URL). No network calls to Paymob are made.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const HMAC_SECRET = 'test-only-hmac-secret';
const INTEGRATION_ID = 4242;
process.env.PAYMOB_HMAC_SECRET = HMAC_SECRET;
process.env.PAYMOB_INTEGRATION_ID = String(INTEGRATION_ID);
process.env.PAYMOB_CURRENCY = 'EGP';
delete process.env.PAYMOB_SUBSCRIPTION_INTEGRATION_ID;

const run = crypto.randomBytes(4).toString('hex');
const createdUids: string[] = [];
let seq = 0;

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  const paymob = await import('./paymob.ts');
  return { db, ...schema, ...orm, ...paymob };
}

async function makeUser(label: string) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const uid = `test-${run}-${label}`;
  createdUids.push(uid);
  return getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
}

/** Mirrors what createPaymentCheckoutForUser writes for a one-time duration pass. */
async function makeOrder(userId: number, opts: { amountCents?: number; days?: number; paymobOrderId?: string | null } = {}) {
  const { db, payments, checkoutOrders } = await mods();
  seq += 1;
  const amountCents = opts.amountCents ?? 49_900;
  const days = opts.days ?? 30;
  const ref = `satlyd-${userId}-${days}-${Date.now()}${run}${seq}`;
  const paymobOrderId = opts.paymobOrderId === undefined ? `9${run.replace(/\D/g, '')}${seq}${userId}` : opts.paymobOrderId;
  const [payment] = await db
    .insert(payments)
    .values({
      userId,
      planId: days === 365 ? '12m' : '1m',
      billingType: 'one_time',
      amountCents,
      currency: 'EGP',
      status: 'pending',
      paymentMethod: 'paymob',
      description: 'test pass',
      specialReference: ref,
      paymobOrderId,
    })
    .returning();
  await db.insert(checkoutOrders).values({
    merchantOrderId: ref,
    paymobOrderId,
    userId,
    planKey: days === 365 ? '12m' : '1m',
    planKind: 'duration',
    planLabel: `${days} days`,
    durationDays: days,
    expectedAmountCents: amountCents,
    currency: 'EGP',
    status: 'pending',
  });
  return { payment, ref, paymobOrderId, amountCents };
}

function signedTx(fields: {
  txId: string | number;
  orderId: string | number | null;
  amountCents: number;
  success?: boolean;
  pending?: boolean;
  refunded?: boolean;
  currency?: string;
  integrationId?: number | null;
}) {
  const obj: Record<string, unknown> = {
    amount_cents: fields.amountCents,
    created_at: '2026-11-30T10:00:00.000000',
    currency: fields.currency ?? 'EGP',
    error_occured: false,
    has_parent_transaction: Boolean(fields.refunded),
    id: fields.txId,
    integration_id: fields.integrationId === undefined ? INTEGRATION_ID : fields.integrationId,
    is_3d_secure: true,
    is_auth: false,
    is_capture: false,
    is_refunded: Boolean(fields.refunded),
    is_standalone_payment: true,
    is_voided: false,
    order: { id: fields.orderId },
    owner: 1,
    pending: Boolean(fields.pending),
    source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
    success: fields.success ?? true,
  };
  return obj;
}

async function deliver(obj: Record<string, unknown>, unsigned: Record<string, unknown> = {}) {
  const { getPaymobTransactionHmacString, processPaymobWebhook } = await mods();
  const hmac = crypto.createHmac('sha512', HMAC_SECRET).update(getPaymobTransactionHmacString(obj)).digest('hex');
  // Unsigned fields are merged AFTER signing: they are exactly what an attacker can change.
  const order = { ...(obj.order as Record<string, unknown>), ...(unsigned.order as Record<string, unknown> | undefined) };
  const tampered = { ...obj, ...unsigned, order };
  return processPaymobWebhook({ body: { type: 'TRANSACTION', obj: tampered }, queryHmac: hmac, endpoint: 'test' });
}

async function state(userId: number, paymentId: number) {
  const { db, payments, subscriptions, eq } = await mods();
  const [p] = await db.select().from(payments).where(eq(payments.id, paymentId));
  const [s] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  return { payment: p, sub: s };
}

const txid = () => Number(`7${Date.now() % 1e9}${++seq}`);

before(async () => {
  if (!hasDb) return;
  // Silence audit-log noise from rejected webhooks.
  const { db } = await mods();
  await db.execute((await import('drizzle-orm')).sql`select 1`);
});

after(async () => {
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

test('legit: signed success for the server-created order activates exactly once', { skip }, async () => {
  const u = await makeUser('legit');
  const o = await makeOrder(u.id);
  const tx = signedTx({ txId: txid(), orderId: o.paymobOrderId, amountCents: o.amountCents });
  const r1 = await deliver(tx, { order: { merchant_order_id: o.ref } });
  assert.equal(r1.body.activated, true, JSON.stringify(r1));
  const s1 = await state(u.id, o.payment.id);
  assert.equal(s1.payment.status, 'succeeded');
  assert.equal(s1.sub.plan, 'premium');
  const end1 = new Date(s1.sub.currentPeriodEnd!).getTime();

  const r2 = await deliver(tx, { order: { merchant_order_id: o.ref } }); // Paymob retry
  assert.equal(r2.body.duplicate, true);
  const s2 = await state(u.id, o.payment.id);
  assert.equal(new Date(s2.sub.currentPeriodEnd!).getTime(), end1, 'period not extended twice');
});

test('legit: works when Paymob omits merchant_order_id (signed order.id is enough)', { skip }, async () => {
  const u = await makeUser('nomerchant');
  const o = await makeOrder(u.id);
  const r = await deliver(signedTx({ txId: txid(), orderId: o.paymobOrderId, amountCents: o.amountCents }));
  assert.equal(r.body.activated, true, JSON.stringify(r));
});

test('attack: a payment cannot be reassigned to another order by editing merchant_order_id', { skip }, async () => {
  const victim = await makeUser('reassign-victim');
  const attacker = await makeUser('reassign-attacker');
  const victimOrder = await makeOrder(victim.id);
  const attackerOrder = await makeOrder(attacker.id);
  // Attacker's own signed transaction, re-pointed at the victim's pending order.
  const r = await deliver(
    signedTx({ txId: txid(), orderId: attackerOrder.paymobOrderId, amountCents: attackerOrder.amountCents }),
    { order: { merchant_order_id: victimOrder.ref } }
  );
  assert.notEqual(r.body.activated, true, JSON.stringify(r));
  const v = await state(victim.id, victimOrder.payment.id);
  assert.equal(v.payment.status, 'pending', 'victim order untouched');
  assert.notEqual(v.sub?.plan, 'premium');
});

test('attack: an unmatched signed transaction cannot activate a user named in an unsigned reference', { skip }, async () => {
  const attacker = await makeUser('unmatched');
  // Cheap transaction from some other order, with a forged reference for a 12-month pass.
  const r = await deliver(signedTx({ txId: txid(), orderId: 'unknown-order-1', amountCents: 100 }), {
    order: { merchant_order_id: `satlyd-${attacker.id}-365-forged` },
    subscription_id: 'forged-sub',
  });
  assert.notEqual(r.body.activated, true, JSON.stringify(r));
  const { db, subscriptions, payments, eq } = await mods();
  const [s] = await db.select().from(subscriptions).where(eq(subscriptions.userId, attacker.id));
  assert.notEqual(s?.plan, 'premium');
  const pays = await db.select().from(payments).where(eq(payments.userId, attacker.id));
  assert.equal(pays.length, 0, 'no payment row is fabricated');
});

test('attack: amount must equal the order total exactly; currency must match', { skip }, async () => {
  const u = await makeUser('amount');
  const o = await makeOrder(u.id, { amountCents: 49_900 });
  for (const amountCents of [100, 49_899, 49_901]) {
    const r = await deliver(signedTx({ txId: txid(), orderId: o.paymobOrderId, amountCents }));
    assert.notEqual(r.body.activated, true, `amount ${amountCents}: ${JSON.stringify(r)}`);
  }
  const wrongCurrency = await deliver(signedTx({ txId: txid(), orderId: o.paymobOrderId, amountCents: 49_900, currency: 'USD' }));
  assert.notEqual(wrongCurrency.body.activated, true);
  assert.equal((await state(u.id, o.payment.id)).payment.status, 'pending');
});

test('attack: a signed FAILED transaction cannot fail another user\'s pending order', { skip }, async () => {
  const victim = await makeUser('fail-victim');
  const attacker = await makeUser('fail-attacker');
  const victimOrder = await makeOrder(victim.id);
  const attackerOrder = await makeOrder(attacker.id);
  await deliver(
    signedTx({ txId: txid(), orderId: attackerOrder.paymobOrderId, amountCents: attackerOrder.amountCents, success: false }),
    { order: { merchant_order_id: victimOrder.ref } }
  );
  assert.equal((await state(victim.id, victimOrder.payment.id)).payment.status, 'pending');
});

test('attack: a signed REFUND for one order cannot revoke another user\'s subscription', { skip }, async () => {
  const victim = await makeUser('refund-victim');
  const attacker = await makeUser('refund-attacker');
  const victimOrder = await makeOrder(victim.id);
  const attackerOrder = await makeOrder(attacker.id);
  await deliver(signedTx({ txId: txid(), orderId: victimOrder.paymobOrderId, amountCents: victimOrder.amountCents }));
  await deliver(signedTx({ txId: txid(), orderId: attackerOrder.paymobOrderId, amountCents: attackerOrder.amountCents }));

  // Attacker gets their own payment refunded, then re-points the signed refund at the victim.
  const r = await deliver(
    signedTx({ txId: txid(), orderId: attackerOrder.paymobOrderId, amountCents: attackerOrder.amountCents, refunded: true }),
    { order: { merchant_order_id: victimOrder.ref }, parent_transaction: 'x' }
  );
  assert.equal(r.httpStatus, 200);
  const v = await state(victim.id, victimOrder.payment.id);
  assert.equal(v.payment.status, 'succeeded', 'victim payment stays succeeded');
  assert.equal(v.sub.plan, 'premium', 'victim keeps premium');
  // A tampered notification is ignored entirely (Paymob never sends a mismatched reference)...
  assert.equal(r.body.ignored, true, JSON.stringify(r));
  assert.equal((await state(attacker.id, attackerOrder.payment.id)).payment.status, 'succeeded');
  // ...while Paymob's genuine refund notification applies to the attacker's own order only.
  const genuine = await deliver(
    signedTx({ txId: txid(), orderId: attackerOrder.paymobOrderId, amountCents: attackerOrder.amountCents, refunded: true }),
    { order: { merchant_order_id: attackerOrder.ref } }
  );
  assert.equal(genuine.body.refunded, true, JSON.stringify(genuine));
  const a = await state(attacker.id, attackerOrder.payment.id);
  assert.equal(a.payment.status, 'refunded');
  assert.equal(a.sub.plan, 'free');
});

test('attack: transactions without the configured integration id are rejected', { skip }, async () => {
  const u = await makeUser('integration');
  const o = await makeOrder(u.id);
  const missing = await deliver(signedTx({ txId: txid(), orderId: o.paymobOrderId, amountCents: o.amountCents, integrationId: null }));
  assert.equal(missing.httpStatus, 403, JSON.stringify(missing));
  const other = await deliver(signedTx({ txId: txid(), orderId: o.paymobOrderId, amountCents: o.amountCents, integrationId: 999 }));
  assert.equal(other.httpStatus, 403);
});

test('invalid HMAC is rejected', { skip }, async () => {
  const { processPaymobWebhook } = await mods();
  const r = await processPaymobWebhook({
    body: { obj: signedTx({ txId: txid(), orderId: '1', amountCents: 1 }) },
    queryHmac: 'a'.repeat(128),
    endpoint: 'test',
  });
  assert.equal(r.httpStatus, 403);
});

test('race: concurrent deliveries and a second transaction for the same order activate once', { skip }, async () => {
  const u = await makeUser('race');
  const o = await makeOrder(u.id);
  const tx1 = signedTx({ txId: txid(), orderId: o.paymobOrderId, amountCents: o.amountCents });
  const tx2 = signedTx({ txId: txid(), orderId: o.paymobOrderId, amountCents: o.amountCents });
  const results = await Promise.all([tx1, tx1, tx1, tx2, tx2, tx1, tx2, tx1, tx2, tx1, tx2, tx1].map((t) => deliver(t)));
  assert.equal(results.filter((r) => r.body.activated === true).length, 1, JSON.stringify(results.map((r) => r.body)));
  const { db, subscriptionHistory, eq } = await mods();
  const history = await db.select().from(subscriptionHistory).where(eq(subscriptionHistory.userId, u.id));
  assert.equal(history.filter((h) => h.eventType === 'activated').length, 1);
  const s = await state(u.id, o.payment.id);
  const days = (new Date(s.sub.currentPeriodEnd!).getTime() - Date.now()) / 86_400_000;
  assert.ok(days > 29 && days < 31, `one 30-day period, got ${days.toFixed(2)}`);
});

test('race: two different paid orders for the same user both extend the period', { skip }, async () => {
  const u = await makeUser('two-orders');
  const a = await makeOrder(u.id);
  const b = await makeOrder(u.id);
  const results = await Promise.all([
    deliver(signedTx({ txId: txid(), orderId: a.paymobOrderId, amountCents: a.amountCents })),
    deliver(signedTx({ txId: txid(), orderId: b.paymobOrderId, amountCents: b.amountCents })),
  ]);
  assert.equal(results.filter((r) => r.body.activated === true).length, 2);
  const s = await state(u.id, a.payment.id);
  const days = (new Date(s.sub.currentPeriodEnd!).getTime() - Date.now()) / 86_400_000;
  assert.ok(days > 59 && days < 61, `two 30-day passes should give ~60 days, got ${days.toFixed(2)}`);
});

test('order without a stored Paymob order id is not activated from the webhook (reconcile handles it)', { skip }, async () => {
  const u = await makeUser('noorderid');
  const o = await makeOrder(u.id, { paymobOrderId: null });
  const r = await deliver(signedTx({ txId: txid(), orderId: 'some-order', amountCents: o.amountCents }), {
    order: { merchant_order_id: o.ref },
  });
  assert.notEqual(r.body.activated, true);
  assert.equal((await state(u.id, o.payment.id)).payment.status, 'pending');
});

// ---- Server-side reconcile path (Paymob status API mocked in-process; no network) ----

async function withMockedPaymobStatus<T>(fn: () => Promise<T>): Promise<T> {
  const realFetch = globalThis.fetch;
  process.env.PAYMOB_PUBLIC_KEY = 'egy_pk_test_mock';
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('/v1/intention/element/')) {
      return new Response(JSON.stringify({ paid: true, status: 'confirmed', payment_keys: [{ id: `elem-${Date.now()}` }] }), { status: 200 });
    }
    return realFetch(input, init);
  }) as typeof fetch;
  try {
    return await fn();
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.PAYMOB_PUBLIC_KEY;
  }
}

async function withClientSecret(paymentId: number) {
  const { db, payments, eq } = await mods();
  await db.update(payments).set({ externalInvoiceId: `egy_csk_test_${run}_${paymentId}` }).where(eq(payments.id, paymentId));
}

test('reconcile: verified server-side status activates the order once', { skip }, async () => {
  const u = await makeUser('reconcile');
  const o = await makeOrder(u.id);
  await withClientSecret(o.payment.id);
  const { reconcilePaymentWithPaymob } = await mods();
  await withMockedPaymobStatus(async () => {
    const r = await reconcilePaymentWithPaymob(o.payment.id);
    assert.equal(r.status, 'succeeded');
    const again = await reconcilePaymentWithPaymob(o.payment.id);
    assert.equal(again.source, 'cache');
  });
  const s = await state(u.id, o.payment.id);
  const days = (new Date(s.sub.currentPeriodEnd!).getTime() - Date.now()) / 86_400_000;
  assert.ok(days > 29 && days < 31, `got ${days.toFixed(2)}`);
});

test('race: webhook and reconcile for the SAME order activate exactly once', { skip }, async () => {
  const u = await makeUser('race-recon-same');
  const o = await makeOrder(u.id);
  await withClientSecret(o.payment.id);
  const { reconcilePaymentWithPaymob } = await mods();
  await withMockedPaymobStatus(() =>
    Promise.all([
      deliver(signedTx({ txId: txid(), orderId: o.paymobOrderId, amountCents: o.amountCents })),
      reconcilePaymentWithPaymob(o.payment.id),
      reconcilePaymentWithPaymob(o.payment.id),
    ])
  );
  const s = await state(u.id, o.payment.id);
  assert.equal(s.payment.status, 'succeeded');
  const days = (new Date(s.sub.currentPeriodEnd!).getTime() - Date.now()) / 86_400_000;
  assert.ok(days > 29 && days < 31, `one activation expected, got ${days.toFixed(2)} days`);
});

test('race: webhook for order A and reconcile for order B both extend the period', { skip }, async () => {
  const u = await makeUser('race-recon-two');
  const a = await makeOrder(u.id);
  const b = await makeOrder(u.id);
  await withClientSecret(b.payment.id);
  const { reconcilePaymentWithPaymob } = await mods();
  await withMockedPaymobStatus(() =>
    Promise.all([
      deliver(signedTx({ txId: txid(), orderId: a.paymobOrderId, amountCents: a.amountCents })),
      reconcilePaymentWithPaymob(b.payment.id),
    ])
  );
  const s = await state(u.id, a.payment.id);
  const days = (new Date(s.sub.currentPeriodEnd!).getTime() - Date.now()) / 86_400_000;
  assert.ok(days > 59 && days < 61, `two passes should give ~60 days, got ${days.toFixed(2)}`);
});
