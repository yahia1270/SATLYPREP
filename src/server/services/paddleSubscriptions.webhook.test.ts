import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after } from 'node:test';

// Auto-renewing Paddle plans, end to end against a disposable database: checkout (with and
// without the free trial), linking through signed webhooks, renewals, failed payments, cancel,
// keep, the billing portal, duplicates and unknown subscriptions. Paddle's API is replaced by a
// local fake and webhooks are signed with a TEST-ONLY secret; no network calls are made.
// Needs a DISPOSABLE Postgres (DATABASE_URL); skipped otherwise.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const SECRET = 'pdl_ntfset_test_only_secret';
const PRODUCT = 'pro_01testproduct';
const PRICE_1M = 'pri_01testmonthly';
const PRICE_3M = 'pri_01testquarterly';
process.env.PADDLE_ENV = 'sandbox';
process.env.PADDLE_API_KEY = 'pdl_sdbx_test_only_key';
process.env.PADDLE_CLIENT_TOKEN = 'test_only_client_token';
process.env.PADDLE_WEBHOOK_SECRET = SECRET;
process.env.PADDLE_PRODUCT_ID = PRODUCT;
process.env.PADDLE_PRICE_ID_1M = PRICE_1M;
process.env.PADDLE_PRICE_ID_3M = PRICE_3M;
delete process.env.PADDLE_MONTHLY_PRICE_USD;

const run = crypto.randomBytes(4).toString('hex');
const createdUids: string[] = [];
let seq = 0;
const nextId = (prefix: string) => `${prefix}_${run}${(seq += 1)}x${Date.now()}`;

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  const paddle = await import('./paddle.ts');
  const subs = await import('./paddleSubscriptions.ts');
  return { db, ...schema, ...orm, ...paddle, ...subs };
}

async function makeUser(label: string) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const uid = `test-paddlesub-${run}-${label}`;
  createdUids.push(uid);
  return getOrCreateUser({ uid, email: `satlypaddlesub${run}${label}@gmail.com`, emailVerified: true });
}

const cycle = (months: number) => (months === 12 ? { interval: 'year', frequency: 1 } : { interval: 'month', frequency: months });

function catalogPrice(id: string, months: number, cents: number) {
  return {
    id,
    product_id: PRODUCT,
    status: 'active',
    name: `Plan ${months}`,
    description: `SatlyPrep Pro ${months}`,
    tax_mode: 'account_setting',
    billing_cycle: cycle(months),
    trial_period: { interval: 'day', frequency: 3, requires_payment_method: true },
    unit_price: { amount: String(cents), currency_code: 'USD' },
    unit_price_overrides: [],
    quantity: { minimum: 1, maximum: 1 },
  };
}

/** A fake Paddle API: catalog prices, created transactions, and subscriptions the test controls. */
function fakePaddle() {
  const prices: Record<string, unknown> = {
    [PRICE_1M]: catalogPrice(PRICE_1M, 1, 1000),
    [PRICE_3M]: catalogPrice(PRICE_3M, 3, 2700),
  };
  const subscriptions = new Map<string, Record<string, any>>();
  const transactions = new Map<string, Record<string, any>>();
  const created: Array<Record<string, any>> = [];
  const calls: string[] = [];
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify({ data }), { status, headers: { 'Content-Type': 'application/json' } });
  const fetchImpl = (async (input: string | URL | globalThis.Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const path = url.pathname;
    calls.push(`${method} ${path}`);
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, any>) : {};
    let m: RegExpMatchArray | null;
    if (method === 'GET' && (m = path.match(/^\/prices\/(.+)$/))) {
      return prices[m[1]] ? json(prices[m[1]]) : json(null, 404);
    }
    if (method === 'POST' && path === '/transactions') {
      created.push(body);
      const id = nextId('txn');
      transactions.set(id, { id, status: 'ready', ...body });
      return json({ id, status: 'ready' }, 201);
    }
    if (method === 'GET' && (m = path.match(/^\/transactions\/(.+)$/))) {
      const tx = transactions.get(m[1]);
      return tx ? json(tx) : json(null, 404);
    }
    if ((m = path.match(/^\/subscriptions\/([^/]+)\/cancel$/)) && method === 'POST') {
      const sub = subscriptions.get(m[1]);
      if (!sub) return json(null, 404);
      if (body.effective_from === 'immediately') {
        sub.status = 'canceled';
        sub.canceled_at = new Date().toISOString();
        sub.scheduled_change = null;
      } else {
        sub.scheduled_change = { action: 'cancel', effective_at: sub.current_billing_period.ends_at, resume_at: null };
      }
      return json(sub);
    }
    if ((m = path.match(/^\/subscriptions\/([^/]+)$/))) {
      const sub = subscriptions.get(m[1]);
      if (!sub) return json(null, 404);
      if (method === 'PATCH' && 'scheduled_change' in body) sub.scheduled_change = body.scheduled_change;
      return json(sub);
    }
    if (method === 'POST' && (m = path.match(/^\/customers\/([^/]+)\/portal-sessions$/))) {
      return json({ id: 'cpls_01test', urls: { general: { overview: `https://sandbox-customer-portal.paddle.com/cpl_01test?token=${run}` } } }, 201);
    }
    return json(null, 404);
  }) as typeof fetch;
  return { fetchImpl, prices, subscriptions, transactions, created, calls };
}

function period(startOffsetDays: number, lengthDays: number) {
  const start = new Date(Date.now() + startOffsetDays * 86_400_000);
  const end = new Date(start.getTime() + lengthDays * 86_400_000);
  return { starts_at: start.toISOString(), ends_at: end.toISOString() };
}

function paddleSub(id: string, months: number, status: string, p = period(0, 3)) {
  return {
    id,
    status,
    customer_id: `ctm_${run}01`,
    current_billing_period: p,
    scheduled_change: null,
    canceled_at: null,
    paused_at: null,
    items: [{ quantity: 1, price: { id: 'pri_x', product_id: PRODUCT, billing_cycle: cycle(months) } }],
  };
}

let evt = 0;
async function deliver(api: ReturnType<typeof fakePaddle>, eventType: string, data: Record<string, unknown>, opts: { secret?: string; eventId?: string } = {}) {
  const { processPaddleWebhook } = await mods();
  evt += 1;
  const body = JSON.stringify({
    event_id: opts.eventId ?? `evt_${run}${evt}x${Date.now()}`,
    event_type: eventType,
    occurred_at: new Date().toISOString(),
    notification_id: `ntf_${run}${evt}`,
    data,
  });
  const ts = Math.floor(Date.now() / 1000);
  const h1 = crypto.createHmac('sha256', opts.secret ?? SECRET).update(`${ts}:${body}`).digest('hex');
  return processPaddleWebhook({
    rawBody: Buffer.from(body),
    signatureHeader: `ts=${ts};h1=${h1}`,
    endpoint: 'test',
    fetchImpl: api.fetchImpl,
  });
}

async function checkout(api: ReturnType<typeof fakePaddle>, user: { id: number; email: string | null }, planId = '1m', startTrial = false) {
  const { createPaddleSubscriptionCheckoutForUser } = await mods();
  return createPaddleSubscriptionCheckoutForUser({
    user: { id: user.id, email: user.email! },
    planId,
    startTrial,
    immediateAccessConsentAt: new Date(),
    endpointLabel: 'test',
    fetchImpl: api.fetchImpl,
  });
}

/** The completed checkout transaction Paddle sends for an order this server created. */
function completedCheckout(c: { paymentId: number; specialReference: string; transactionId: string }, subId: string, months: number, cents: number) {
  return {
    id: c.transactionId,
    status: 'completed',
    origin: 'web',
    subscription_id: subId,
    customer_id: `ctm_${run}01`,
    currency_code: 'USD',
    discount_id: null,
    custom_data: { satlyprep_payment_id: String(c.paymentId), satlyprep_reference: c.specialReference },
    items: [{ quantity: 1, price: { product_id: PRODUCT, billing_cycle: cycle(months) } }],
    details: { totals: { grand_total: String(cents), total: String(cents), currency_code: 'USD' } },
  };
}

async function subRow(userId: number) {
  const { db, subscriptions, eq } = await mods();
  const [s] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  return s;
}

async function paymentRows(userId: number) {
  const { db, payments, eq } = await mods();
  return db.select().from(payments).where(eq(payments.userId, userId));
}

/** Checkout + signed transaction.completed: the student ends up with a linked Paddle subscription. */
async function subscribedUser(api: ReturnType<typeof fakePaddle>, label: string, status = 'trialing') {
  const u = await makeUser(label);
  const c = await checkout(api, u, '1m', status === 'trialing');
  assert.equal(c.ok, true, JSON.stringify(c));
  if (!c.ok) throw new Error('checkout failed');
  const subId = nextId('sub');
  api.subscriptions.set(subId, paddleSub(subId, 1, status, status === 'trialing' ? period(0, 3) : period(0, 30)));
  const r = await deliver(api, 'transaction.completed', completedCheckout(c, subId, 1, c.amountCents));
  assert.equal(r.httpStatus, 200);
  assert.equal(r.body.activated, true, JSON.stringify(r.body));
  return { user: u, checkout: c, subId };
}

const createdCustomers: string[] = [];

after(async () => {
  if (!hasDb) return;
  const { db, users, payments, checkoutOrders, trialClaims, paddleCustomers, inArray } = await mods();
  if (createdCustomers.length) {
    await db.delete(paddleCustomers).where(inArray(paddleCustomers.customerId, createdCustomers)).catch(() => {});
  }
  const rows = await db.select({ id: users.id }).from(users).where(inArray(users.uid, createdUids));
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await db.delete(payments).where(inArray(payments.userId, ids)).catch(() => {});
    await db.delete(checkoutOrders).where(inArray(checkoutOrders.userId, ids)).catch(() => {});
    await db.delete(trialClaims).where(inArray(trialClaims.userId, ids)).catch(() => {});
    await db.delete(users).where(inArray(users.id, ids)).catch(() => {});
  }
  const { pool } = await import('../../db/index.ts');
  await pool.end().catch(() => {});
});

test('checkout: a new student gets the catalog price with Paddle’s free trial', { skip }, async () => {
  const { clearPaddleCatalogCacheForTest } = await mods();
  clearPaddleCatalogCacheForTest();
  const api = fakePaddle();
  const u = await makeUser('trial');
  const c = await checkout(api, u, '1m', true);
  assert.equal(c.ok, true, JSON.stringify(c));
  if (!c.ok) return;
  assert.equal(c.trialDays, 3);
  assert.equal(c.amountCents, 0);
  assert.deepEqual(api.created[0].items, [{ price_id: PRICE_1M, quantity: 1 }]);
  assert.equal(api.created[0].custom_data.satlyprep_payment_id, String(c.paymentId));
  const [p] = await paymentRows(u.id);
  assert.equal(p.billingType, 'recurring');
  assert.equal(p.status, 'pending');
});

test('checkout: choosing a plan starts it now, with no free trial unless asked', { skip }, async () => {
  const api = fakePaddle();
  const u = await makeUser('plainplan');
  const c = await checkout(api, u, '1m');
  assert.equal(c.ok, true, JSON.stringify(c));
  if (!c.ok) return;
  assert.equal(c.trialDays, 0);
  assert.equal(c.amountCents, 1000);
  assert.equal(api.created[0].items[0].price.trial_period, null);
});

test('checkout: a student who already had the site trial pays now (no second trial)', { skip }, async () => {
  const { db, users, eq } = await mods();
  const api = fakePaddle();
  const u = await makeUser('notrial');
  await db.update(users).set({ trialUsed: true, trialStartedAt: new Date(Date.now() - 10 * 86_400_000), trialExpiresAt: new Date(Date.now() - 7 * 86_400_000) }).where(eq(users.id, u.id));
  const c = await checkout(api, u, '3m');
  assert.equal(c.ok, true, JSON.stringify(c));
  if (!c.ok) return;
  assert.equal(c.trialDays, 0);
  assert.equal(c.amountCents, 2700);
  const item = api.created[0].items[0];
  assert.equal(item.price.trial_period, null);
  assert.deepEqual(item.price.billing_cycle, { interval: 'month', frequency: 3 });
  assert.equal(item.price.product_id, PRODUCT);
});

test('checkout: unknown plans, discount codes and plans not in the catalog are refused', { skip }, async () => {
  const api = fakePaddle();
  const u = await makeUser('refuse');
  const bad = await checkout(api, u, '2m');
  assert.equal(bad.ok, false);
  const { createPaddleSubscriptionCheckoutForUser } = await mods();
  const withCode = await createPaddleSubscriptionCheckoutForUser({
    user: { id: u.id, email: u.email! },
    planId: '1m',
    discountCode: 'WELCOME50',
    endpointLabel: 'test',
    fetchImpl: api.fetchImpl,
  });
  assert.equal(withCode.ok, false);
  const sixMonths = await checkout(api, u, '6m');
  assert.equal(sixMonths.ok, false, 'no PADDLE_PRICE_ID_6M set');
  assert.equal(api.created.length, 0);
});

test('webhook: our completed checkout links the subscription, starts the trial and uses up the site trial', { skip }, async () => {
  const { db, users, trialClaims, eq } = await mods();
  const api = fakePaddle();
  const { user, checkout: c, subId } = await subscribedUser(api, 'bind');
  const s = await subRow(user.id);
  assert.equal(s.plan, 'premium');
  assert.equal(s.status, 'trialing');
  assert.equal(s.provider, 'paddle');
  assert.equal(s.billingType, 'recurring');
  assert.equal(s.externalSubscriptionId, subId);
  assert.equal(s.autoRenew, true);
  const [u] = await db.select().from(users).where(eq(users.id, user.id));
  assert.equal(u.trialUsed, true);
  const claims = await db.select().from(trialClaims).where(eq(trialClaims.userId, user.id));
  assert.equal(claims.length, 1);
  const [p] = (await paymentRows(user.id)).filter((x) => x.id === c.paymentId);
  assert.equal(p.status, 'succeeded');

  const { createPaddleSubscriptionCheckoutForUser } = await mods();
  const second = await createPaddleSubscriptionCheckoutForUser({
    user: { id: user.id, email: user.email! },
    planId: '3m',
    endpointLabel: 'test',
    fetchImpl: api.fetchImpl,
  });
  assert.equal(second.ok, false);
  if (!second.ok) assert.equal(second.code, 'ALREADY_SUBSCRIBED');
});

test('webhook: a bad signature or a subscription we did not start changes nothing', { skip }, async () => {
  const api = fakePaddle();
  const u = await makeUser('stranger');
  const subId = nextId('sub');
  api.subscriptions.set(subId, paddleSub(subId, 1, 'active', period(0, 30)));
  const forged = await deliver(api, 'subscription.activated', { id: subId, transaction_id: nextId('txn') }, { secret: 'wrong_secret' });
  assert.ok(forged.httpStatus >= 400);
  const unknown = await deliver(api, 'subscription.activated', { id: subId, transaction_id: nextId('txn') });
  assert.equal(unknown.httpStatus, 200);
  assert.equal(unknown.body.ignored, true);
  const renewal = await deliver(api, 'transaction.completed', { id: nextId('txn'), status: 'completed', subscription_id: subId });
  assert.equal(renewal.body.ignored, true);
  // A new account already has its free plan row; it must stay free and unlinked.
  const row = await subRow(u.id);
  assert.ok(!row || (row.provider !== 'paddle' && row.externalSubscriptionId == null && row.plan === 'free'));
  const { db, subscriptions, eq } = await mods();
  const linked = await db.select().from(subscriptions).where(eq(subscriptions.externalSubscriptionId, subId));
  assert.equal(linked.length, 0);
  assert.equal((await paymentRows(u.id)).length, 0);
});

test('webhook: subscription.created naming our transaction links it too', { skip }, async () => {
  const api = fakePaddle();
  const u = await makeUser('created');
  const c = await checkout(api, u);
  assert.equal(c.ok, true);
  if (!c.ok) return;
  const subId = nextId('sub');
  api.subscriptions.set(subId, paddleSub(subId, 1, 'trialing'));
  api.transactions.set(c.transactionId, completedCheckout(c, subId, 1, 0));
  const r = await deliver(api, 'subscription.created', { id: subId, transaction_id: c.transactionId, status: 'trialing' });
  assert.equal(r.body.activated, true, JSON.stringify(r.body));
  assert.equal((await subRow(u.id)).externalSubscriptionId, subId);
});

test('webhook: a renewal records one payment and moves access to the new period', { skip }, async () => {
  const api = fakePaddle();
  const { user, subId } = await subscribedUser(api, 'renew', 'active');
  const next = period(30, 30);
  api.subscriptions.get(subId)!.current_billing_period = next;
  const txnId = nextId('txn');
  const renewalTx = {
    id: txnId,
    status: 'completed',
    origin: 'subscription_recurring',
    subscription_id: subId,
    currency_code: 'GBP',
    items: [{ quantity: 1, price: { product_id: PRODUCT, billing_cycle: cycle(1) } }],
    details: { totals: { grand_total: '800', currency_code: 'GBP' } },
  };
  const first = await deliver(api, 'transaction.completed', renewalTx);
  assert.equal(first.body.renewed, true, JSON.stringify(first.body));
  await deliver(api, 'transaction.completed', renewalTx);
  const renewals = (await paymentRows(user.id)).filter((p) => p.specialReference === `satlypr-${txnId}`);
  assert.equal(renewals.length, 1, 'a repeated webhook records the charge once');
  assert.equal(renewals[0].amountCents, 800);
  assert.equal(renewals[0].currency, 'GBP');
  const s = await subRow(user.id);
  assert.equal(s.status, 'active');
  assert.ok(new Date(s.currentPeriodEnd!).getTime() > new Date(next.ends_at).getTime(), 'access runs past the new billing date');
});

test('webhook: past_due keeps a short grace, canceled ends Pro, repeats are ignored', { skip }, async () => {
  const api = fakePaddle();
  const { user, subId } = await subscribedUser(api, 'pastdue', 'active');
  api.subscriptions.get(subId)!.status = 'past_due';
  const pd = await deliver(api, 'subscription.past_due', { id: subId });
  assert.equal(pd.body.applied, true, JSON.stringify(pd.body));
  let s = await subRow(user.id);
  assert.equal(s.status, 'past_due');
  assert.equal(s.plan, 'premium');
  assert.ok(s.gracePeriodEndsAt && new Date(s.gracePeriodEndsAt).getTime() > Date.now());

  const sub = api.subscriptions.get(subId)!;
  sub.status = 'canceled';
  sub.canceled_at = new Date().toISOString();
  const eventId = `evt_${run}cancelonce`;
  const c1 = await deliver(api, 'subscription.canceled', { id: subId }, { eventId });
  assert.equal(c1.body.applied, true);
  const c2 = await deliver(api, 'subscription.canceled', { id: subId }, { eventId });
  assert.equal(c2.body.duplicate, true);
  s = await subRow(user.id);
  assert.equal(s.plan, 'free');
  assert.equal(s.status, 'canceled');
  assert.equal(s.autoRenew, false);
});

test('manage: cancel keeps Pro to the end of the period, keep undoes it, portal gives a Paddle link', { skip }, async () => {
  const { cancelPaddleSubscriptionForUser, resumePaddleSubscriptionForUser, createPaddlePortalLinkForUser, paddleRenewalDate } = await mods();
  const api = fakePaddle();
  const { user, subId } = await subscribedUser(api, 'manage', 'active');
  assert.ok(paddleRenewalDate(await subRow(user.id)));

  const cancel = await cancelPaddleSubscriptionForUser(user.id, api.fetchImpl);
  assert.equal(cancel.ok, true, JSON.stringify(cancel));
  assert.ok(api.calls.includes(`POST /subscriptions/${subId}/cancel`));
  let s = await subRow(user.id);
  assert.equal(s.plan, 'premium');
  assert.equal(s.cancelAtPeriodEnd, true);
  assert.equal(s.autoRenew, false);
  assert.equal(paddleRenewalDate(s), null);

  const resume = await resumePaddleSubscriptionForUser(user.id, api.fetchImpl);
  assert.equal(resume.ok, true, JSON.stringify(resume));
  s = await subRow(user.id);
  assert.equal(s.cancelAtPeriodEnd, false);
  assert.equal(s.autoRenew, true);

  const portal = await createPaddlePortalLinkForUser(user.id, api.fetchImpl);
  assert.equal(portal.ok, true);
  if (portal.ok) assert.match(portal.value.url, /^https:\/\/sandbox-customer-portal\.paddle\.com\//);

  const stranger = await makeUser('nosub');
  const none = await cancelPaddleSubscriptionForUser(stranger.id, api.fetchImpl);
  assert.equal(none.ok, false);
});

test('mirror: a linked plan keeps its price, product and scheduled cancel; Pro stays until that date', { skip }, async () => {
  const { cancelPaddleSubscriptionForUser } = await mods();
  const api = fakePaddle();
  const { user, subId } = await subscribedUser(api, 'mirror', 'active');
  let s = await subRow(user.id);
  assert.equal(s.externalPriceId, 'pri_x');
  assert.equal(s.externalProductId, PRODUCT);
  assert.equal(s.scheduledChangeAction, null);

  const cancel = await cancelPaddleSubscriptionForUser(user.id, api.fetchImpl);
  assert.equal(cancel.ok, true);
  s = await subRow(user.id);
  assert.equal(s.scheduledChangeAction, 'cancel');
  assert.equal(s.scheduledChangeAt?.toISOString(), new Date(api.subscriptions.get(subId)!.current_billing_period.ends_at).toISOString());
  assert.equal(s.plan, 'premium', 'a scheduled cancel does not take Pro away early');
  assert.equal(s.status, 'active');
});

test('customers: created/updated upsert by Paddle id, ignore older events, and link through a linked plan', { skip }, async () => {
  const { db, paddleCustomers, eq } = await mods();
  const api = fakePaddle();
  const customerId = `ctm_${run}cust${Date.now()}`;
  createdCustomers.push(customerId);
  const read = async () => (await db.select().from(paddleCustomers).where(eq(paddleCustomers.customerId, customerId)))[0];

  // Out of order: the update (newer) lands before the create (older).
  const newer = await deliver(api, 'customer.updated', { id: customerId, email: 'new@example.com', status: 'active', updated_at: '2027-01-02T00:00:00Z' });
  assert.equal(newer.httpStatus, 200, JSON.stringify(newer.body));
  const older = await deliver(api, 'customer.created', { id: customerId, email: 'old@example.com', status: 'active', updated_at: '2027-01-01T00:00:00Z' });
  assert.equal(older.httpStatus, 200);
  let c = await read();
  assert.equal(c.email, 'new@example.com', 'an older event never overwrites a newer one');
  assert.equal(c.userId, null, 'never linked by email');

  // Repeated delivery of the same event: same single row.
  await deliver(api, 'customer.updated', { id: customerId, email: 'new@example.com', status: 'active', updated_at: '2027-01-02T00:00:00Z' });
  assert.equal((await db.select().from(paddleCustomers).where(eq(paddleCustomers.customerId, customerId))).length, 1);

  // A newer event without an email keeps the stored one.
  await deliver(api, 'customer.updated', { id: customerId, status: 'archived', updated_at: '2027-01-03T00:00:00Z' });
  c = await read();
  assert.equal(c.email, 'new@example.com');
  assert.equal(c.status, 'archived');

  // Once a plan linked to a student names this customer, the customer is linked to that student.
  const { user, subId } = await subscribedUser(api, 'custlink', 'active');
  api.subscriptions.get(subId)!.customer_id = customerId;
  const upd = await deliver(api, 'subscription.updated', { id: subId });
  assert.equal(upd.body.applied, true, JSON.stringify(upd.body));
  c = await read();
  assert.equal(c.userId, user.id);
  assert.equal((await subRow(user.id)).externalCustomerId, customerId);

  // Bad payloads and forged signatures are refused with a non-2xx answer.
  const bad = await deliver(api, 'customer.updated', { id: 'not_a_customer' });
  assert.equal(bad.httpStatus, 400);
  const forged = await deliver(api, 'customer.updated', { id: customerId, email: 'evil@example.com', updated_at: '2030-01-01T00:00:00Z' }, { secret: 'wrong_secret' });
  assert.ok(forged.httpStatus >= 400);
  assert.equal((await read()).email, 'new@example.com');
});
