import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after } from 'node:test';
import type { Request } from 'express';

// Paddle (USD checkout) security tests: checkout creation, signed webhooks, activation,
// idempotency, tampering and refunds. Webhooks are signed with a TEST-ONLY secret the same way
// Paddle signs them. Paddle's API is replaced by a local fake; no network calls are made.
// Needs a DISPOSABLE Postgres (DATABASE_URL); skipped otherwise.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const SECRET = 'pdl_ntfset_test_only_secret';
const MONTHLY_USD = 10;
process.env.PADDLE_ENV = 'sandbox';
process.env.PADDLE_API_KEY = 'pdl_sdbx_test_only_key';
process.env.PADDLE_CLIENT_TOKEN = 'test_only_client_token';
process.env.PADDLE_WEBHOOK_SECRET = SECRET;
process.env.PADDLE_PRODUCT_ID = 'pro_01testproduct';
process.env.PADDLE_MONTHLY_PRICE_USD = String(MONTHLY_USD);

const run = crypto.randomBytes(4).toString('hex');
const createdUids: string[] = [];
let seq = 0;
const noReq = undefined as unknown as Request;

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  const paddle = await import('./paddle.ts');
  return { db, ...schema, ...orm, ...paddle };
}

async function makeUser(label: string) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const uid = `test-paddle-${run}-${label}`;
  createdUids.push(uid);
  return getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
}

/** A fake Paddle API that records the transaction it was asked to create. */
function fakePaddleApi() {
  const created: Array<Record<string, unknown>> = [];
  const fetchImpl = (async (_url: string | URL | globalThis.Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    created.push(body);
    seq += 1;
    return new Response(JSON.stringify({ data: { id: `txn_${run}${seq}${Date.now()}`, status: 'draft' } }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  return { fetchImpl, created };
}

async function checkout(userId: number, email: string, planId = '1m') {
  const { createPaddleCheckoutForUser } = await mods();
  const api = fakePaddleApi();
  const result = await createPaddleCheckoutForUser({
    req: noReq,
    user: { id: userId, email, displayName: 'Test' },
    planId,
    immediateAccessConsentAt: new Date(),
    endpointLabel: 'test',
    fetchImpl: api.fetchImpl,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) throw new Error('checkout failed');
  return { ...result, sentBody: api.created[0] };
}

/** The transaction Paddle would send back for a checkout this server created. */
function completedTx(c: { paymentId: number; specialReference: string; transactionId: string; amountCents: number }, over: Record<string, unknown> = {}) {
  return {
    id: c.transactionId,
    status: 'completed',
    currency_code: 'USD',
    discount_id: null,
    custom_data: {
      satlyprep_payment_id: String(c.paymentId),
      satlyprep_user_id: '0',
      satlyprep_reference: c.specialReference,
    },
    items: [{ quantity: 1, price: { unit_price: { amount: String(c.amountCents), currency_code: 'USD' } } }],
    details: { totals: { subtotal: String(c.amountCents), discount: '0', tax: '0', total: String(c.amountCents), currency_code: 'USD' } },
    ...over,
  };
}

let evt = 0;
async function deliver(eventType: string, data: Record<string, unknown>, opts: { secret?: string; eventId?: string; nowSkew?: number } = {}) {
  const { processPaddleWebhook } = await mods();
  evt += 1;
  const body = JSON.stringify({
    event_id: opts.eventId ?? `evt_${run}${evt}${Date.now()}`,
    event_type: eventType,
    occurred_at: new Date().toISOString(),
    notification_id: `ntf_${run}${evt}`,
    data,
  });
  const ts = Math.floor(Date.now() / 1000) + (opts.nowSkew ?? 0);
  const h1 = crypto.createHmac('sha256', opts.secret ?? SECRET).update(`${ts}:${body}`).digest('hex');
  return processPaddleWebhook({
    rawBody: Buffer.from(body),
    signatureHeader: `ts=${ts};h1=${h1}`,
    endpoint: 'test',
  });
}

async function state(userId: number, paymentId: number) {
  const { db, payments, subscriptions, eq } = await mods();
  const [p] = await db.select().from(payments).where(eq(payments.id, paymentId));
  const [s] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  return { payment: p, sub: s };
}

const daysLeft = (end: Date | string | null | undefined) => (new Date(end!).getTime() - Date.now()) / 86_400_000;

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
  const { pool } = await import('../../db/index.ts');
  await pool.end().catch(() => {});
});

test('checkout: the server prices the plan in USD from the setting and fixes quantity at 1', { skip }, async () => {
  const u = await makeUser('price');
  const c = await checkout(u.id, u.email!);
  assert.equal(c.amountCents, MONTHLY_USD * 100);
  assert.equal(c.currency, 'USD');
  const items = c.sentBody.items as Array<Record<string, any>>;
  assert.equal(items.length, 1);
  assert.equal(items[0].quantity, 1);
  assert.equal(items[0].price.unit_price.amount, String(MONTHLY_USD * 100));
  assert.equal(items[0].price.unit_price.currency_code, 'USD');
  assert.deepEqual(items[0].price.quantity, { minimum: 1, maximum: 1 });
  assert.equal((c.sentBody.custom_data as Record<string, string>).satlyprep_reference, c.specialReference);
  const s = await state(u.id, c.paymentId);
  assert.equal(s.payment.status, 'pending');
  assert.equal(s.payment.paymentMethod, 'paddle');
  assert.equal(s.payment.externalInvoiceId, c.transactionId);
  const { db, checkoutOrders, eq } = await mods();
  const [order] = await db.select().from(checkoutOrders).where(eq(checkoutOrders.merchantOrderId, c.specialReference));
  assert.ok(order?.immediateAccessConsentAt, 'the buyer\'s immediate-access request is stored');
  assert.equal(order.currency, 'USD');
});

test('checkout: discount codes are refused for USD checkout', { skip }, async () => {
  const u = await makeUser('discount');
  const { createPaddleCheckoutForUser } = await mods();
  const r = await createPaddleCheckoutForUser({
    req: noReq,
    user: { id: u.id, email: u.email!, displayName: 'Test' },
    planId: '1m',
    discountCode: 'WELCOME50',
    endpointLabel: 'test',
    fetchImpl: fakePaddleApi().fetchImpl,
  });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, 'DISCOUNT_EGP_ONLY');
});

test('legit: a signed transaction.completed grants Premium exactly once', { skip }, async () => {
  const u = await makeUser('legit');
  const c = await checkout(u.id, u.email!);
  const tx = completedTx(c);
  const eventId = `evt_${run}legit`;
  const r1 = await deliver('transaction.completed', tx, { eventId });
  assert.equal(r1.httpStatus, 200);
  assert.equal(r1.body.activated, true, JSON.stringify(r1));
  const s1 = await state(u.id, c.paymentId);
  assert.equal(s1.payment.status, 'succeeded');
  assert.equal(s1.sub.plan, 'premium');
  assert.equal(s1.sub.provider, 'paddle');
  const d = daysLeft(s1.sub.currentPeriodEnd);
  assert.ok(d > 29 && d < 31, `got ${d.toFixed(2)} days`);

  // Paddle retries the same event, and a second event for the same transaction arrives.
  await deliver('transaction.completed', tx, { eventId });
  await deliver('transaction.completed', tx);
  const s2 = await state(u.id, c.paymentId);
  assert.equal(new Date(s2.sub.currentPeriodEnd!).getTime(), new Date(s1.sub.currentPeriodEnd!).getTime(), 'not extended twice');
});

test('legit: a second paid pass extends from the current end date', { skip }, async () => {
  const u = await makeUser('extend');
  const a = await checkout(u.id, u.email!);
  await deliver('transaction.completed', completedTx(a));
  const b = await checkout(u.id, u.email!, '3m');
  assert.notEqual(b.paymentId, a.paymentId);
  await deliver('transaction.completed', completedTx(b));
  const s = await state(u.id, b.paymentId);
  const d = daysLeft(s.sub.currentPeriodEnd);
  assert.ok(d > 115, `1 + 3 months expected, got ${d.toFixed(2)} days`);
});

test('attack: an unsigned, wrongly signed or stale webhook changes nothing', { skip }, async () => {
  const u = await makeUser('badsig');
  const c = await checkout(u.id, u.email!);
  const r1 = await deliver('transaction.completed', completedTx(c), { secret: 'not-the-secret' });
  assert.equal(r1.httpStatus, 403);
  const r2 = await deliver('transaction.completed', completedTx(c), { nowSkew: -600 });
  assert.equal(r2.httpStatus, 403);
  const { processPaddleWebhook } = await mods();
  const r3 = await processPaddleWebhook({
    rawBody: Buffer.from(JSON.stringify({ event_id: 'evt_x', event_type: 'transaction.completed', data: completedTx(c) })),
    signatureHeader: undefined,
    endpoint: 'test',
  });
  assert.equal(r3.httpStatus, 403);
  const s = await state(u.id, c.paymentId);
  assert.equal(s.payment.status, 'pending');
  assert.notEqual(s.sub?.plan, 'premium');
});

test('attack: price, currency, quantity, discount or reference changes are refused', { skip }, async () => {
  const u = await makeUser('tamper');
  const c = await checkout(u.id, u.email!, '12m');
  const cheap = { quantity: 1, price: { unit_price: { amount: '100', currency_code: 'USD' } } };
  const cases: Array<[string, Record<string, unknown>]> = [
    ['amount', { items: [cheap] }],
    ['currency', { currency_code: 'EUR' }],
    ['quantity', { items: [{ quantity: 2, price: { unit_price: { amount: String(c.amountCents), currency_code: 'USD' } } }] }],
    ['discount', { discount_id: 'dsc_01' }],
    ['reference', { custom_data: { satlyprep_payment_id: String(c.paymentId), satlyprep_reference: 'satlypd-forged' } }],
    ['not completed', { status: 'billed' }],
  ];
  for (const [label, over] of cases) {
    const r = await deliver('transaction.completed', completedTx(c, over));
    assert.notEqual(r.body.activated, true, `${label}: ${JSON.stringify(r)}`);
  }
  const s = await state(u.id, c.paymentId);
  assert.equal(s.payment.status, 'pending');
  assert.notEqual(s.sub?.plan, 'premium');
});

test('attack: a signed transaction this server did not create grants nothing', { skip }, async () => {
  const u = await makeUser('unmatched');
  const c = await checkout(u.id, u.email!);
  const r = await deliver('transaction.completed', completedTx(c, { id: `txn_${run}notours` }));
  assert.equal(r.httpStatus, 200);
  assert.equal(r.body.activated, false);
  const s = await state(u.id, c.paymentId);
  assert.equal(s.payment.status, 'pending');
  assert.notEqual(s.sub?.plan, 'premium');
});

test('attack: one user cannot use another user\'s paid transaction', { skip }, async () => {
  const victim = await makeUser('victim');
  const attacker = await makeUser('attacker');
  const v = await checkout(victim.id, victim.email!);
  const a = await checkout(attacker.id, attacker.email!);
  // The victim's real payment, re-pointed at the attacker's order through custom data.
  const r = await deliver(
    'transaction.completed',
    completedTx(v, { custom_data: { satlyprep_payment_id: String(a.paymentId), satlyprep_reference: a.specialReference } })
  );
  assert.notEqual(r.body.activated, true);
  const sa = await state(attacker.id, a.paymentId);
  assert.notEqual(sa.sub?.plan, 'premium');
});

test('refund: an approved full refund takes Premium away; a partial refund does not', { skip }, async () => {
  const u = await makeUser('refund');
  const c = await checkout(u.id, u.email!);
  await deliver('transaction.completed', completedTx(c));
  assert.equal((await state(u.id, c.paymentId)).sub.plan, 'premium');

  const partial = await deliver('adjustment.created', {
    id: `adj_${run}p`,
    action: 'refund',
    type: 'partial',
    status: 'approved',
    transaction_id: c.transactionId,
  });
  assert.equal(partial.body.partialRefund, true);
  assert.equal((await state(u.id, c.paymentId)).sub.plan, 'premium');

  const pendingApproval = await deliver('adjustment.created', {
    id: `adj_${run}f`,
    action: 'refund',
    type: 'full',
    status: 'pending_approval',
    transaction_id: c.transactionId,
  });
  assert.equal(pendingApproval.httpStatus, 200);
  assert.equal((await state(u.id, c.paymentId)).sub.plan, 'premium', 'not revoked before Paddle approves');

  const approved = { id: `adj_${run}f`, action: 'refund', type: 'full', status: 'approved', transaction_id: c.transactionId };
  const full = await deliver('adjustment.updated', approved);
  assert.equal(full.body.refunded, true, JSON.stringify(full));
  const s = await state(u.id, c.paymentId);
  assert.equal(s.payment.status, 'refunded');
  assert.notEqual(s.sub.plan, 'premium');

  const again = await deliver('adjustment.updated', approved);
  assert.equal(again.body.duplicate, true);

  // A late completed event for the refunded transaction does not bring Premium back.
  await deliver('transaction.completed', completedTx(c));
  assert.notEqual((await state(u.id, c.paymentId)).sub.plan, 'premium');
});

test('cancel: transaction.canceled closes the pending checkout', { skip }, async () => {
  const u = await makeUser('cancel');
  const c = await checkout(u.id, u.email!);
  await deliver('transaction.canceled', { id: c.transactionId, status: 'canceled' });
  assert.equal((await state(u.id, c.paymentId)).payment.status, 'canceled');
});

test('off: with no webhook secret the endpoint behaves as if it did not exist', { skip }, async () => {
  const saved = process.env.PADDLE_WEBHOOK_SECRET;
  delete process.env.PADDLE_WEBHOOK_SECRET;
  try {
    const { processPaddleWebhook } = await mods();
    const r = await processPaddleWebhook({ rawBody: Buffer.from('{}'), signatureHeader: 'ts=1;h1=00', endpoint: 'test' });
    assert.equal(r.httpStatus, 404);
  } finally {
    process.env.PADDLE_WEBHOOK_SECRET = saved;
  }
});
