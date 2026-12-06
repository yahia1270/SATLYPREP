import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import test, { after, before } from 'node:test';

// Regression tests for final-audit finding F-01 (2026-12-07) and the related signature-storage and
// health-endpoint fixes. Paymob Subscription Module webhooks are signed over
// `${trigger_type}for${subscription_data.id}` only, so these tests sign exactly that with a
// TEST-ONLY secret and put attacker-chosen values in every other field.
// Needs a DISPOSABLE Postgres (DATABASE_URL). No network calls to Paymob are made.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const HMAC_SECRET = 'test-only-subscription-hmac-secret';
const INTEGRATION_ID = 5151;
process.env.PAYMOB_HMAC_SECRET = HMAC_SECRET;
process.env.PAYMOB_INTEGRATION_ID = String(INTEGRATION_ID);
process.env.PAYMOB_CURRENCY = 'EGP';
delete process.env.PAYMOB_SUBSCRIPTION_INTEGRATION_ID;

const run = crypto.randomBytes(4).toString('hex');
const createdUids: string[] = [];
let seq = 0;
let server: http.Server | null = null;
let base = '';

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  const paymob = await import('./paymob.ts');
  return { db, ...schema, ...orm, ...paymob };
}

async function makeUser(label: string) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const uid = `subwh-${run}-${label}`;
  createdUids.push(uid);
  return getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
}

const subSig = (trigger: string, subId: string | number) =>
  crypto.createHmac('sha512', HMAC_SECRET).update(`${trigger}for${subId}`).digest('hex');

function subBody(trigger: string, subId: string, data: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  return {
    trigger_type: trigger,
    hmac: subSig(trigger, subId),
    paymob_request_id: `req-${run}-${++seq}`,
    subscription_data: { id: Number(subId), ...data },
    ...extra,
  };
}

/** Everything a subscription webhook could have touched for this user. */
async function snapshot(userId: number) {
  const { db, subscriptions, payments, subscriptionHistory, paymentEvents, eq, count } = await mods();
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  const [{ value: paymentRows }] = await db.select({ value: count() }).from(payments).where(eq(payments.userId, userId));
  const [{ value: historyRows }] = await db
    .select({ value: count() })
    .from(subscriptionHistory)
    .where(eq(subscriptionHistory.userId, userId));
  const [{ value: eventRows }] = await db.select({ value: count() }).from(paymentEvents);
  return { sub, paymentRows: Number(paymentRows), historyRows: Number(historyRows), eventRows: Number(eventRows) };
}

async function deliverSub(body: Record<string, unknown>, queryHmac = '') {
  const { processPaymobWebhook } = await mods();
  return processPaymobWebhook({ body, queryHmac, endpoint: 'test' });
}

/** A user whose (legacy) local subscription is linked to Paymob subscription `subId`. */
async function linkedUser(label: string, periodEnd = new Date(Date.now() + 86_400_000)) {
  const { db, subscriptions, eq } = await mods();
  const u = await makeUser(label);
  const subId = `6${Date.now() % 1e8}${++seq}`;
  await db
    .update(subscriptions)
    .set({
      plan: 'premium',
      status: 'active',
      provider: 'paymob',
      billingType: 'recurring',
      planId: 'recurring_monthly',
      paymobSubscriptionId: subId,
      autoRenew: true,
      currentPeriodEnd: periodEnd,
    })
    .where(eq(subscriptions.userId, u.id));
  return { user: u, subId };
}

// ---------- one-time order helpers (same shape as paymob.webhook.test.ts) ----------
async function makeOrder(userId: number) {
  const { db, payments, checkoutOrders } = await mods();
  seq += 1;
  const ref = `satlyd-${userId}-30-${Date.now()}${run}${seq}`;
  const paymobOrderId = `5${Date.now() % 1e8}${seq}${userId}`;
  const [payment] = await db
    .insert(payments)
    .values({ userId, planId: '1m', billingType: 'one_time', amountCents: 49_900, currency: 'EGP', status: 'pending', paymentMethod: 'paymob', description: 'test pass', specialReference: ref, paymobOrderId })
    .returning();
  await db.insert(checkoutOrders).values({ merchantOrderId: ref, paymobOrderId, userId, planKey: '1m', planKind: 'duration', planLabel: '30 days', durationDays: 30, expectedAmountCents: 49_900, currency: 'EGP', status: 'pending' });
  return { payment, ref, paymobOrderId };
}

function txObj(orderId: string, over: Record<string, unknown> = {}) {
  return {
    amount_cents: 49_900,
    created_at: '2026-12-07T10:00:00.000000',
    currency: 'EGP',
    error_occured: false,
    has_parent_transaction: false,
    id: Number(`4${Date.now() % 1e8}${++seq}`),
    integration_id: INTEGRATION_ID,
    is_3d_secure: true,
    is_auth: false,
    is_capture: false,
    is_refunded: false,
    is_standalone_payment: true,
    is_voided: false,
    order: { id: orderId },
    owner: 1,
    pending: false,
    source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
    success: true,
    ...over,
  };
}

async function deliverTx(obj: Record<string, unknown>, opts: { hmacInBody?: boolean } = {}) {
  const { getPaymobTransactionHmacString, processPaymobWebhook } = await mods();
  const hmac = crypto.createHmac('sha512', HMAC_SECRET).update(getPaymobTransactionHmacString(obj)).digest('hex');
  return opts.hmacInBody
    ? processPaymobWebhook({ body: { type: 'TRANSACTION', obj, hmac }, endpoint: 'test' })
    : processPaymobWebhook({ body: { type: 'TRANSACTION', obj }, queryHmac: hmac, endpoint: 'test' });
}

before(async () => {
  if (!hasDb) return;
  const { ensureSchemaColumns } = await import('../../db/ensureSchema.ts');
  await ensureSchemaColumns();
  const express = (await import('express')).default;
  const webhooks = (await import('../routes/webhooks.ts')).default;
  const account = (await import('../routes/account.ts')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/webhooks', webhooks);
  app.use('/api/account', account);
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
  const { pool } = await import('../../db/index.ts');
  await pool.end().catch(() => {});
});

// ------------------------------------------------------------------ pure units (no DB)
test('recurring billing is disabled in code', async () => {
  const { RECURRING_BILLING_ENABLED } = await import('../helpers/recurringBilling.ts');
  assert.equal(RECURRING_BILLING_ENABLED, false);
});

test('redactWebhookPayloadForStorage drops signatures at any depth and keeps everything else', async () => {
  const { redactWebhookPayloadForStorage } = await import('../helpers/recurringBilling.ts');
  const input = { hmac: 'x', HMAC: 'y', obj: { id: 1, hmac: 'z', order: { id: 2 } }, list: [{ Hmac: 'q', a: 1 }], n: null };
  const out = redactWebhookPayloadForStorage(input);
  assert.deepEqual(out, { obj: { id: 1, order: { id: 2 } }, list: [{ a: 1 }], n: null });
  assert.equal(input.hmac, 'x', 'input must not be mutated');
  assert.ok(!/hmac/i.test(JSON.stringify(out)));
});

test('health payload exposes no infrastructure details', async () => {
  const { buildHealthPayload } = await import('../health.ts');
  assert.deepEqual(buildHealthPayload({ configured: true }), { status: 'ok', app: 'SatlyPrep' });
  assert.deepEqual(buildHealthPayload({ configured: false }), { status: 'degraded', app: 'SatlyPrep' });
  const serverSrc = fs.readFileSync('server.ts', 'utf8');
  const route = serverSrc.slice(serverSrc.indexOf("app.get('/api/health'"), serverSrc.indexOf("app.get('/api/health'") + 300);
  assert.ok(route.includes('buildHealthPayload()'), '/api/health must use buildHealthPayload');
  assert.ok(!/databaseHost|databaseName|databasePooled|info\.host|info\.provider/.test(route));
});

// ------------------------------------------------------------------ F-01 exploit 1: replay
test('F-01 replay: re-sending a signed "successful transaction" with new request ids changes nothing', { skip }, async () => {
  const { user, subId } = await linkedUser('replay');
  const before = await snapshot(user.id);
  for (let i = 0; i < 4; i++) {
    const r = await deliverSub(subBody('successful transaction', subId, { frequency: 30, amount_cents: 1 }));
    assert.equal(r.httpStatus, 200);
    assert.equal((r.body as Record<string, unknown>).ignored, true);
  }
  const afterSnap = await snapshot(user.id);
  assert.deepEqual(afterSnap.sub, before.sub, 'subscription row changed');
  assert.equal(afterSnap.paymentRows, before.paymentRows, 'renewal payment rows were created');
  assert.equal(afterSnap.historyRows, before.historyRows, 'history rows were created');
  assert.equal(afterSnap.eventRows, before.eventRows, 'payment_events rows (with payload) were stored');
});

// ------------------------------------------------------------------ F-01 exploit 2: unsigned expiry
test('F-01 unsigned expiry: next_billing / frequency / state cannot move the period end', { skip }, async () => {
  const { user, subId } = await linkedUser('expiry');
  const before = await snapshot(user.id);
  for (const trigger of ['successful transaction', 'subscription created', 'created', 'resumed', 'updated']) {
    const r = await deliverSub(
      subBody(trigger, subId, { next_billing: '2099-01-01T00:00:00Z', frequency: 365, state: 'active', plan_id: 999 })
    );
    assert.equal(r.httpStatus, 200, trigger);
  }
  const afterSnap = await snapshot(user.id);
  assert.deepEqual(afterSnap.sub, before.sub);
  assert.ok(new Date(afterSnap.sub.currentPeriodEnd!).getTime() < Date.UTC(2027, 0, 1));
});

// ------------------------------------------------------------------ F-01 exploit 3: unsigned email binding
test('F-01 unsigned email: an unknown subscription id cannot be bound to an account by client_info.email', { skip }, async () => {
  const attacker = await makeUser('emailbind');
  const before = await snapshot(attacker.id);
  const unknownSubId = `7${Date.now() % 1e8}${++seq}`;
  const r = await deliverSub(
    subBody('subscription created', unknownSubId, {
      next_billing: '2099-01-01T00:00:00Z',
      client_info: { email: attacker.email },
    })
  );
  assert.equal(r.httpStatus, 200);
  const afterSnap = await snapshot(attacker.id);
  assert.deepEqual(afterSnap.sub, before.sub);
  assert.notEqual(afterSnap.sub?.plan, 'premium');
  assert.equal(afterSnap.eventRows, before.eventRows);
});

test('F-01 unsigned metadata: initial_transaction cannot bind a subscription to another user', { skip }, async () => {
  const victimOrAttacker = await makeUser('initialtx');
  const order = await makeOrder(victimOrAttacker.id);
  const { db, payments, eq } = await mods();
  await db.update(payments).set({ paymobTransactionId: `tx-${run}-init` }).where(eq(payments.id, order.payment.id));
  const before = await snapshot(victimOrAttacker.id);
  const r = await deliverSub(
    subBody('subscription created', `3${Date.now() % 1e8}${++seq}`, { initial_transaction: `tx-${run}-init`, next_billing: '2099-01-01T00:00:00Z' })
  );
  assert.equal(r.httpStatus, 200);
  assert.deepEqual((await snapshot(victimOrAttacker.id)).sub, before.sub);
});

test('subscription webhooks cannot downgrade either: suspended / failed / canceled are ignored too', { skip }, async () => {
  const { user, subId } = await linkedUser('downgrade');
  const before = await snapshot(user.id);
  for (const trigger of ['suspended', 'failed transaction', 'failed overdue transaction', 'canceled', 'cancelled', 'something new']) {
    const r = await deliverSub(subBody(trigger, subId));
    assert.equal(r.httpStatus, 200, trigger);
  }
  assert.deepEqual((await snapshot(user.id)).sub, before.sub);
});

test('subscription webhook signature is still checked: missing, wrong or mismatched HMAC → 403', { skip }, async () => {
  const { user, subId } = await linkedUser('badsig');
  const before = await snapshot(user.id);
  const noSig = { trigger_type: 'successful transaction', subscription_data: { id: Number(subId) } };
  assert.equal((await deliverSub(noSig)).httpStatus, 403);
  assert.equal((await deliverSub({ ...noSig, hmac: 'f'.repeat(128) })).httpStatus, 403);
  // A real signature for one trigger cannot be reused for another trigger or another subscription.
  const createdSig = subSig('subscription created', subId);
  assert.equal((await deliverSub({ ...noSig, hmac: createdSig })).httpStatus, 403);
  assert.equal(
    (await deliverSub({ trigger_type: 'subscription created', hmac: createdSig, subscription_data: { id: Number(subId) + 1 } })).httpStatus,
    403
  );
  assert.deepEqual((await snapshot(user.id)).sub, before.sub);
});

test('both webhook URLs (current and legacy alias) ignore signed subscription events over HTTP', { skip }, async () => {
  const { user, subId } = await linkedUser('http');
  const before = await snapshot(user.id);
  for (const path of ['/api/webhooks/paymob', '/api/account/billing/paymob/callback']) {
    const body = subBody('successful transaction', subId, { next_billing: '2099-01-01T00:00:00Z' });
    const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = (await res.json()) as Record<string, unknown>;
    assert.equal(res.status, 200, path);
    assert.equal(json.ignored, true, path);
    assert.ok(!JSON.stringify(json).toLowerCase().includes('hmac'), 'response echoes a signature');
  }
  assert.deepEqual((await snapshot(user.id)).sub, before.sub);
});

// ------------------------------------------------------------------ one-time payments unaffected
test('one-time payment still activates exactly once, and its stored payload has no signature', { skip }, async () => {
  const { db, paymentEvents, eq } = await mods();
  const u = await makeUser('onetime');
  const order = await makeOrder(u.id);
  const obj = txObj(order.paymobOrderId);
  const first = await deliverTx(obj, { hmacInBody: true });
  assert.equal(first.httpStatus, 200, JSON.stringify(first.body));
  const s1 = await snapshot(u.id);
  assert.equal(s1.sub.plan, 'premium');
  const end1 = new Date(s1.sub.currentPeriodEnd!).getTime();
  assert.ok(end1 > Date.now() + 29 * 86_400_000);
  // Replays of the same signed transaction: still once.
  for (let i = 0; i < 3; i++) await deliverTx(obj);
  assert.equal(new Date((await snapshot(u.id)).sub.currentPeriodEnd!).getTime(), end1);
  const events = await db.select().from(paymentEvents).where(eq(paymentEvents.paymentId, order.payment.id));
  assert.ok(events.length >= 1);
  for (const ev of events) assert.ok(!/hmac/i.test(JSON.stringify(ev.payload)), 'signature persisted in payment_events');
});

test('refund webhook still revokes Premium and stores no signature', { skip }, async () => {
  const { db, paymentEvents, eq } = await mods();
  const u = await makeUser('refund');
  const order = await makeOrder(u.id);
  const paid = txObj(order.paymobOrderId);
  await deliverTx(paid);
  assert.equal((await snapshot(u.id)).sub.plan, 'premium');
  const refund = txObj(order.paymobOrderId, { is_refunded: true, has_parent_transaction: true });
  const r = await deliverTx(refund, { hmacInBody: true });
  assert.equal(r.httpStatus, 200);
  const s = (await snapshot(u.id)).sub;
  assert.equal(s.plan, 'free');
  assert.equal(s.status, 'refunded');
  const events = await db.select().from(paymentEvents).where(eq(paymentEvents.paymentId, order.payment.id));
  for (const ev of events) assert.ok(!/hmac/i.test(JSON.stringify(ev.payload)));
});

test('checkout still refuses recurring billing', { skip }, async () => {
  const u = await makeUser('checkout');
  const { createPaymentCheckoutForUser } = await import('../helpers/billingService.ts');
  const r = await createPaymentCheckoutForUser({
    req: undefined as never,
    user: { id: u.id, email: u.email, displayName: null },
    planId: 'recurring_monthly',
    billingType: 'recurring',
    endpointLabel: 'test',
  } as never);
  assert.equal(r.ok, false);
  assert.equal((r as { code?: string }).code, 'RECURRING_DISABLED');
});

// ------------------------------------------------------------------ cleanup of previously stored signatures
test('cleanup: dry run counts stored signatures without changing them; --apply removes only the signature', { skip }, async () => {
  const { db, paymentEvents, eq } = await mods();
  const { redactStoredWebhookSignatures } = await import('../helpers/webhookSignatureCleanup.ts');
  const legacyPayload = { trigger_type: 'successful transaction', hmac: 'deadbeef', subscription_data: { id: 1, nested: { HMAC: 'x' } } };
  const [row] = await db
    .insert(paymentEvents)
    .values({ eventId: `legacy-${run}`, eventType: 'subscription.successful transaction', payload: legacyPayload })
    .returning();
  const dry = await redactStoredWebhookSignatures({ apply: false });
  assert.ok(dry.rowsWithSignature >= 1);
  assert.equal(dry.redacted, 0);
  const [still] = await db.select().from(paymentEvents).where(eq(paymentEvents.id, row.id));
  assert.equal((still.payload as Record<string, unknown>).hmac, 'deadbeef', 'dry run modified data');

  const applied = await redactStoredWebhookSignatures({ apply: true });
  assert.ok(applied.redacted >= 1);
  const [clean] = await db.select().from(paymentEvents).where(eq(paymentEvents.id, row.id));
  assert.deepEqual(clean.payload, { trigger_type: 'successful transaction', subscription_data: { id: 1, nested: {} } });
  assert.equal(clean.eventId, `legacy-${run}`, 'idempotency key must be kept');
  assert.equal((await redactStoredWebhookSignatures({ apply: false })).rowsWithSignature, 0);
  await db.delete(paymentEvents).where(eq(paymentEvents.id, row.id));
});
