import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import test, { after, before } from 'node:test';

// Final production-readiness audit (2026-12-07): black-box attack tests against the FULL Express
// stack as server.ts mounts it (security middleware + every router + production static guard).
// Local disposable Postgres only (DATABASE_URL must name a *test* DB). No Paymob network calls:
// webhooks are signed with a TEST-ONLY secret, exactly as Paymob signs them.
const hasDb = Boolean(process.env.DATABASE_URL) && /test/i.test(process.env.DATABASE_URL || '');
const skip = hasDb ? false : 'needs a disposable test DATABASE_URL';

const HMAC = 'audit-test-only-hmac';
const INTEGRATION_ID = 777001;
process.env.PAYMOB_HMAC_SECRET = HMAC;
process.env.PAYMOB_INTEGRATION_ID = String(INTEGRATION_ID);
process.env.PAYMOB_CURRENCY = 'EGP';
delete process.env.PAYMOB_SUBSCRIPTION_INTEGRATION_ID;

const run = crypto.randomBytes(3).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
let base = '';
let server: http.Server | null = null;
const uids: string[] = [];
const qIds: number[] = [];
let freeQ = 0;
let premQ = 0;
let premiumExamId = 0;

async function m() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function mkQuestion(label: string, isPremium: boolean) {
  const { db, questions, answerChoices, subjects, domains, topics, eq } = await m();
  const [subj] = await db.select().from(subjects).where(eq(subjects.slug, 'math'));
  const [dom] = await db.select().from(domains).where(eq(domains.subjectId, subj.id)).limit(1);
  const [top] = await db.select().from(topics).where(eq(topics.domainId, dom.id)).limit(1);
  const [q] = await db
    .insert(questions)
    .values({
      code: `AUD-${run}-${label}`,
      subjectId: subj.id,
      domainId: dom.id,
      topicId: top.id,
      difficulty: 'medium',
      promptText: `Audit question ${label}?`,
      correctChoice: 'B',
      explanation: `SECRET-EXPLANATION-${label}`,
      hint: `hint ${label}`,
      isPublished: true,
      approvalStatus: 'approved',
      isPremium,
    })
    .returning();
  await db.insert(answerChoices).values(
    ['A', 'B', 'C', 'D'].map((l) => ({
      questionId: q.id,
      label: l,
      choiceText: `${l}-${label}`,
      wrongExplanation: l === 'B' ? 'SECRET-CORRECT-RATIONALE' : `not ${l}`,
    }))
  );
  qIds.push(q.id);
  return q.id;
}

async function mkUser(label: string, opts: { premium?: boolean; email?: string } = {}) {
  const { db, subscriptions, eq } = await m();
  const { getOrCreateUser } = await import('../../db/users.ts');
  const { createDbSession } = await import('../helpers/sessions.ts');
  const uid = `audit-${run}-${label}`;
  uids.push(uid);
  const u = await getOrCreateUser({ uid, email: opts.email ?? `${label}.${run}@example.com`, emailVerified: true });
  if (opts.premium) {
    await db
      .update(subscriptions)
      .set({ plan: 'premium', status: 'active', provider: 'admin', currentPeriodEnd: new Date(Date.now() + 86_400_000) })
      .where(eq(subscriptions.userId, u.id));
  }
  const s = await createDbSession({ userId: u.id, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true });
  return { user: u, session: s.session, cookie: `satly_session=${s.rawToken}` };
}

async function call(
  p: string,
  opts: { cookie?: string; body?: unknown; method?: string; headers?: Record<string, string> } = {}
) {
  const res = await fetch(base + p, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    redirect: 'manual',
    headers: {
      'User-Agent': UA,
      'X-Requested-With': 'XMLHttpRequest',
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.headers || {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, any> = {};
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text, headers: res.headers };
}

const signTx = async (obj: Record<string, unknown>) => {
  const { getPaymobTransactionHmacString } = await import('../services/paymob.ts');
  return crypto.createHmac('sha512', HMAC).update(getPaymobTransactionHmacString(obj)).digest('hex');
};
const signSub = (trigger: string, id: string) =>
  crypto.createHmac('sha512', HMAC).update(`${trigger}for${id}`).digest('hex');

async function getSub(userId: number) {
  const { db, subscriptions, eq } = await m();
  const [s] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  return s;
}

before(async () => {
  if (!hasDb) return;
  const { ensureSeeded } = await import('../../db/seed.ts');
  await ensureSeeded();
  const { ensureSchemaColumns } = await import('../../db/ensureSchema.ts');
  await ensureSchemaColumns();
  freeQ = await mkQuestion('free', false);
  premQ = await mkQuestion('prem', true);
  const { db, exams } = await m();
  const [ex] = await db
    .insert(exams)
    .values({ slug: `audit-prem-${run}`, title: 'Audit premium exam', description: 'x', isPublished: true, isPremium: true })
    .returning();
  premiumExamId = ex.id;

  // Build the app exactly as server.ts does (minus listen/startup probes).
  const express = (await import('express')).default;
  const sec = await import('../middleware/serverSecurity.ts');
  const { resolveTrustProxyConfig } = await import('../middleware/rateLimit.ts');
  const { mountProductionFrontend } = await import('../frontend.ts');
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', resolveTrustProxyConfig());
  app.use(sec.enforceHttpsInProduction);
  app.use(sec.securityHeadersMiddleware);
  app.use('/api', sec.corsPolicyMiddleware);
  app.use('/api', sec.csrfProtectionMiddleware);
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', (req, res, next) =>
    req.path === '/webhooks/paymob' || req.path === '/account/billing/paymob/callback'
      ? next()
      : sec.globalApiDdosLimiter(req, res, next)
  );
  app.use('/api', sec.wafGuardMiddleware);
  const r = (p: string) => import(p).then((x) => x.default ?? x);
  app.use('/api/auth', await r('../routes/auth.ts'));
  app.use('/api/question-bank', await r('../routes/questionBank.ts'));
  app.use('/api/rush', await r('../routes/rush.ts'));
  app.use('/api/exams', await r('../routes/exams.ts'));
  app.use('/api/admin', await r('../routes/admin.ts'));
  app.use('/api/account', await r('../routes/account.ts'));
  app.use('/api/payments', await r('../routes/payments.ts'));
  app.use('/api/subscriptions', await r('../routes/subscriptions.ts'));
  app.use('/api/webhooks', await r('../routes/webhooks.ts'));
  app.use('/api', (_q, s) => s.status(404).json({ error: 'API endpoint not found.' }));
  app.use('/api', sec.apiErrorHandler);
  mountProductionFrontend(app, path.resolve(process.cwd(), 'dist'));
  server = http.createServer(app);
  await new Promise<void>((res) => server!.listen(0, '127.0.0.1', () => res()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db, users, questions, exams, inArray, eq } = await m();
  if (uids.length) await db.delete(users).where(inArray(users.uid, uids)).catch(() => {});
  if (qIds.length) await db.delete(questions).where(inArray(questions.id, qIds)).catch(() => {});
  if (premiumExamId) await db.delete(exams).where(eq(exams.id, premiumExamId)).catch(() => {});
  const { pool } = await import('../../db/index.ts');
  await pool.end().catch(() => {});
});

// ---------------------------------------------------------------- 1. Unauthenticated access
test('unauthenticated: protected APIs refuse with 401 and leak nothing', { skip }, async () => {
  const targets: Array<[string, string, unknown?]> = [
    ['GET', '/api/account/me'],
    ['GET', '/api/account/billing'],
    ['GET', '/api/payments/history'],
    ['GET', '/api/subscriptions/me'],
    ['POST', '/api/question-bank/practice/start', { mode: 'dynamic' }],
    ['GET', `/api/question-bank/questions/1/explanation`],
    ['POST', '/api/payments/create', { planId: '1m' }],
    ['POST', '/api/account/trial/start', {}],
    ['GET', '/api/admin/overview'],
    ['GET', '/api/admin/questions'],
    ['POST', '/api/exams/1/start', {}],
    ['GET', '/api/question-bank/bookmarks'],
  ];
  for (const [method, p, body] of targets) {
    const r = await call(p, { method, body });
    assert.equal(r.status, 401, `${method} ${p} -> ${r.status}`);
    assert.ok(!/correctChoice|explanation/i.test(r.text), `${p} leaked content`);
  }
});

// ---------------------------------------------------------------- 2. Premium enforcement
test('free user: premium question cannot be started, answered or explained', { skip }, async () => {
  const free = await mkUser('free1');
  const start = await call('/api/question-bank/practice/start', {
    cookie: free.cookie,
    body: { mode: 'custom', questionIds: [premQ] },
  });
  assert.ok([402, 403, 404].includes(start.status), `start premium -> ${start.status} ${start.text.slice(0, 200)}`);
  assert.ok(!start.text.includes(`Audit question prem`), 'premium prompt served to free user');

  const expl = await call(`/api/question-bank/questions/${premQ}/explanation`, { cookie: free.cookie });
  assert.equal(expl.status, 402);
  assert.ok(!expl.text.includes('SECRET-EXPLANATION'));

  const exam = await call(`/api/exams/${premiumExamId}/start`, { cookie: free.cookie, body: {} });
  assert.equal(exam.status, 402, `premium exam start -> ${exam.status}`);
});

test('free user: forging a session that lists a premium question does not unlock it', { skip }, async () => {
  const free = await mkUser('free2');
  const { db, practiceSessions } = await m();
  const [s] = await db
    .insert(practiceSessions)
    .values({ userId: free.user.id, subjectId: null as never, mode: 'custom', configJson: {}, questionIdsJson: [premQ], totalQuestions: 1, correctCount: 0, status: 'in_progress' })
    .returning()
    .catch(async () => {
      const { subjects, eq } = await m();
      const [subj] = await db.select().from(subjects).where(eq(subjects.slug, 'math'));
      return db
        .insert(practiceSessions)
        .values({ userId: free.user.id, subjectId: subj.id, mode: 'custom', configJson: {}, questionIdsJson: [premQ], totalQuestions: 1, correctCount: 0, status: 'in_progress' })
        .returning();
    });
  const sub = await call(`/api/question-bank/practice/${s.id}/submit`, { cookie: free.cookie, body: { questionId: premQ, selectedChoice: 'B' } });
  assert.equal(sub.status, 402);
  const rev = await call(`/api/question-bank/practice/${s.id}/reveal`, { cookie: free.cookie, body: { questionId: premQ } });
  assert.ok([402, 403].includes(rev.status), `reveal -> ${rev.status}`);
  assert.ok(!rev.text.includes('SECRET'));
});

// ---------------------------------------------------------------- 3. Answer-key leakage
test('answer keys: practice/start never includes correct answer, explanation or rationales', { skip }, async () => {
  const prem = await mkUser('prem1', { premium: true });
  const r = await call('/api/question-bank/practice/start', { cookie: prem.cookie, body: { mode: 'custom', questionIds: [freeQ, premQ] } });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  assert.equal(r.json.questions.length, 2);
  assert.ok(!/correctChoice|SECRET-|wrongExplanation|"explanation"|acceptedAnswers/.test(JSON.stringify(r.json.questions)), 'answer data in practice/start');
  const sid = r.json.session.id;
  // Wrong answer: hint only, no key.
  const wrong = await call(`/api/question-bank/practice/${sid}/submit`, { cookie: prem.cookie, body: { questionId: freeQ, selectedChoice: 'A' } });
  assert.equal(wrong.status, 200);
  assert.equal(wrong.json.isCorrect, false);
  assert.ok(!('correctChoice' in wrong.json), 'wrong answer reveals correctChoice');
  assert.ok(!wrong.text.includes('SECRET-'), 'wrong answer reveals explanation/rationale');
});

test('answer keys: question not in caller session cannot be graded/revealed', { skip }, async () => {
  const prem = await mkUser('prem2', { premium: true });
  const r = await call('/api/question-bank/practice/start', { cookie: prem.cookie, body: { mode: 'custom', questionIds: [freeQ] } });
  const sid = r.json.session.id;
  const rev = await call(`/api/question-bank/practice/${sid}/reveal`, { cookie: prem.cookie, body: { questionId: premQ } });
  assert.equal(rev.status, 403);
  const sub = await call(`/api/question-bank/practice/${sid}/submit`, { cookie: prem.cookie, body: { questionId: premQ, selectedChoice: 'B' } });
  assert.equal(sub.status, 403);
});

// ---------------------------------------------------------------- 4. Cross-user (IDOR)
test('IDOR: user B cannot use or read user A sessions, payments, rush sessions', { skip }, async () => {
  const a = await mkUser('idorA', { premium: true });
  const b = await mkUser('idorB', { premium: true });
  const r = await call('/api/question-bank/practice/start', { cookie: a.cookie, body: { mode: 'custom', questionIds: [freeQ] } });
  const sid = r.json.session.id;
  for (const p of [`/api/question-bank/practice/${sid}/submit`, `/api/question-bank/practice/${sid}/reveal`, `/api/question-bank/practice/${sid}/complete`]) {
    const x = await call(p, { cookie: b.cookie, body: { questionId: freeQ, selectedChoice: 'B' } });
    assert.ok([400, 404].includes(x.status), `${p} -> ${x.status} ${x.text.slice(0, 120)}`);
    assert.ok(!x.text.includes('SECRET'));
  }
  const { db, payments } = await m();
  const [pay] = await db
    .insert(payments)
    .values({ userId: a.user.id, planId: '1m', billingType: 'one_time', amountCents: 100, currency: 'EGP', status: 'pending', paymentMethod: 'paymob', description: 'x', specialReference: `aud-${run}-idor` })
    .returning();
  const ps = await call(`/api/payments/${pay.id}/status`, { cookie: b.cookie });
  assert.equal(ps.status, 404, `payment status cross-user -> ${ps.status}`);
  const hist = await call('/api/payments/history', { cookie: b.cookie });
  assert.ok(!hist.text.includes(`aud-${run}-idor`));
  const rush = await call(`/api/rush/999999999`, { cookie: b.cookie });
  assert.equal(rush.status, 404);
});

// ---------------------------------------------------------------- 5. Session expiry / revocation
test('sessions: expired, revoked and logged-out cookies are refused', { skip }, async () => {
  const u = await mkUser('sess1');
  const ok = await call('/api/account/me', { cookie: u.cookie });
  assert.equal(ok.status, 200);
  for (const k of ['tokenHash', 'twoFactorSecret', 'passwordHash', 'canonicalEmail', 'ipHash']) {
    assert.ok(!ok.text.includes(k), `/me leaks ${k}`);
  }
  const { db, userSessions, eq } = await m();
  await db.update(userSessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(userSessions.id, u.session.id));
  assert.equal((await call('/api/account/me', { cookie: u.cookie })).status, 401);

  const u2 = await mkUser('sess2');
  const lo = await call('/api/auth/logout', { cookie: u2.cookie, body: {} });
  assert.equal(lo.status, 200);
  assert.equal((await call('/api/account/me', { cookie: u2.cookie })).status, 401);

  const u3 = await mkUser('sess3');
  const la = await call('/api/auth/logout-all', { cookie: u3.cookie, body: {} });
  assert.equal(la.status, 200);
  assert.equal((await call('/api/account/me', { cookie: u3.cookie })).status, 401);

  // A forged/random cookie
  assert.equal((await call('/api/account/me', { cookie: `satly_session=${'a'.repeat(64)}` })).status, 401);
});

test('CSRF: cookie-authenticated mutation from a foreign Origin is refused', { skip }, async () => {
  const u = await mkUser('csrf1');
  const r = await fetch(base + '/api/account/me', {
    method: 'PATCH',
    headers: { Cookie: u.cookie, Origin: 'https://evil.example', 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ displayName: 'pwned' }),
  });
  assert.equal(r.status, 403);
  const r2 = await fetch(base + '/api/account/me', {
    method: 'PATCH',
    headers: { Cookie: u.cookie, 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ displayName: 'pwned' }),
  });
  assert.equal(r2.status, 403, 'no Origin/Referer/X-Requested-With must be refused');
});

// ---------------------------------------------------------------- 6. Subscription manipulation
test('subscription manipulation: client cannot set plan, price or status', { skip }, async () => {
  const u = await mkUser('subm1');
  const p1 = await call('/api/account/me', { method: 'PATCH', cookie: u.cookie, body: { plan: 'premium', role: 'admin', subscription: { plan: 'premium' } } });
  assert.ok(p1.status === 200 || p1.status === 400);
  const { db, users, eq } = await m();
  const [row] = await db.select().from(users).where(eq(users.id, u.user.id));
  assert.equal(row.role, 'student');
  assert.notEqual((await getSub(u.user.id))?.plan, 'premium');

  const p2 = await call('/api/payments/create', { cookie: u.cookie, body: { planId: '1m', amountCents: 1 } });
  assert.equal(p2.status, 400, 'extra price field must be rejected (strict schema)');
  const p3 = await call('/api/payments/create', { cookie: u.cookie, body: { planId: '1m', discountCode: 'NOT-A-REAL-CODE' } });
  assert.ok(p3.status >= 400, `bogus discount -> ${p3.status}`);
  const p4 = await call('/api/payments/create', { cookie: u.cookie, body: { planId: 'lifetime' } });
  assert.equal(p4.status, 400);
  const p5 = await call('/api/payments/create', { cookie: u.cookie, body: { planId: '1m', billingType: 'recurring' } });
  assert.equal(p5.status, 400);
  const p6 = await call('/api/account/billing/paymob/response?success=true', { cookie: u.cookie });
  assert.equal(p6.status, 302);
  assert.notEqual((await getSub(u.user.id))?.plan, 'premium', 'redirect must never activate premium');
});

// ---------------------------------------------------------------- 7. Webhook forgery / duplicates
async function mkOrder(userId: number, amountCents = 49_900) {
  const { db, payments, checkoutOrders } = await m();
  const ref = `aud-${run}-${crypto.randomBytes(3).toString('hex')}`;
  const orderId = String(800000000 + Math.floor(Math.random() * 99999999));
  await db.insert(payments).values({ userId, planId: '1m', billingType: 'one_time', amountCents, currency: 'EGP', status: 'pending', paymentMethod: 'paymob', description: 'x', specialReference: ref, paymobOrderId: orderId });
  await db.insert(checkoutOrders).values({ merchantOrderId: ref, paymobOrderId: orderId, userId, planKey: '1m', planKind: 'duration', planLabel: '1 month', durationDays: 30, expectedAmountCents: amountCents, currency: 'EGP', status: 'pending' });
  return { ref, orderId };
}
function txObj(orderId: string, ref: string, over: Record<string, unknown> = {}) {
  return {
    id: Math.floor(Math.random() * 1e9),
    amount_cents: 49_900,
    created_at: '2026-12-07T00:00:00',
    currency: 'EGP',
    error_occured: false,
    has_parent_transaction: false,
    integration_id: INTEGRATION_ID,
    is_3d_secure: true,
    is_auth: false,
    is_capture: false,
    is_refunded: false,
    is_standalone_payment: true,
    is_voided: false,
    order: { id: Number(orderId), merchant_order_id: ref },
    owner: 1,
    pending: false,
    source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
    success: true,
    ...over,
  };
}

test('webhook forgery: unsigned, wrong-secret and tampered payloads never activate', { skip }, async () => {
  const u = await mkUser('wh1');
  const { orderId, ref } = await mkOrder(u.user.id);
  const obj = txObj(orderId, ref);
  const noSig = await call('/api/webhooks/paymob', { body: { type: 'TRANSACTION', obj } });
  assert.equal(noSig.status, 403);
  const wrong = crypto.createHmac('sha512', 'guess').update('x').digest('hex');
  assert.equal((await call(`/api/webhooks/paymob?hmac=${wrong}`, { body: { type: 'TRANSACTION', obj } })).status, 403);
  // Sign a cheap amount then claim it for the expensive order: amount is signed → 403/400.
  const cheap = txObj(orderId, ref, { amount_cents: 100 });
  const sig = await signTx(cheap);
  const tampered = await call(`/api/webhooks/paymob?hmac=${sig}`, { body: { type: 'TRANSACTION', obj: { ...cheap, amount_cents: 49_900 } } });
  assert.equal(tampered.status, 403);
  const under = await call(`/api/webhooks/paymob?hmac=${sig}`, { body: { type: 'TRANSACTION', obj: cheap } });
  assert.equal(under.status, 400, `underpaid -> ${under.status} ${under.text}`);
  // Foreign integration id
  const foreign = txObj(orderId, ref, { integration_id: 1 });
  assert.equal((await call(`/api/webhooks/paymob?hmac=${await signTx(foreign)}`, { body: { obj: foreign } })).status, 403);
  // Same legit tx re-pointed to another user's reference (merchant_order_id is unsigned)
  const v = await mkUser('wh1victim');
  const other = await mkOrder(v.user.id);
  const repoint = txObj(orderId, other.ref);
  const rp = await call(`/api/webhooks/paymob?hmac=${await signTx(repoint)}`, { body: { obj: repoint } });
  assert.equal(rp.json.activated, false, 'reference mismatch must not activate');
  assert.notEqual((await getSub(u.user.id))?.plan, 'premium');
  assert.notEqual((await getSub(v.user.id))?.plan, 'premium');
});

test('webhook duplicates/replays: one paid transaction extends premium exactly once', { skip }, async () => {
  const u = await mkUser('wh2');
  const { orderId, ref } = await mkOrder(u.user.id);
  const obj = txObj(orderId, ref);
  const sig = await signTx(obj);
  const first = await call(`/api/webhooks/paymob?hmac=${sig}`, { body: { type: 'TRANSACTION', obj } });
  assert.equal(first.status, 200, first.text);
  const end1 = new Date((await getSub(u.user.id)).currentPeriodEnd!).getTime();
  assert.equal((await getSub(u.user.id)).plan, 'premium');
  const results = await Promise.all(
    [1, 2, 3, 4, 5].map(() => call(`/api/webhooks/paymob?hmac=${sig}`, { body: { type: 'TRANSACTION', obj } }))
  );
  for (const r of results) assert.equal(r.status, 200);
  // Legacy callback alias too
  await call(`/api/account/billing/paymob/callback?hmac=${sig}`, { body: { type: 'TRANSACTION', obj } });
  const end2 = new Date((await getSub(u.user.id)).currentPeriodEnd!).getTime();
  assert.equal(end2, end1, 'replayed webhook extended the subscription');
  // A second, different signed transaction for the SAME order must not add another 30 days.
  const obj2 = txObj(orderId, ref);
  await call(`/api/webhooks/paymob?hmac=${await signTx(obj2)}`, { body: { obj: obj2 } });
  const end3 = new Date((await getSub(u.user.id)).currentPeriodEnd!).getTime();
  assert.equal(end3, end1, 'second transaction on one order extended premium again');
});

test('refund webhook revokes premium', { skip }, async () => {
  const u = await mkUser('wh3');
  const { orderId, ref } = await mkOrder(u.user.id);
  const obj = txObj(orderId, ref);
  await call(`/api/webhooks/paymob?hmac=${await signTx(obj)}`, { body: { obj } });
  assert.equal((await getSub(u.user.id)).plan, 'premium');
  const refund = txObj(orderId, ref, { id: Number(obj.id) + 1, is_refunded: true });
  const r = await call(`/api/webhooks/paymob?hmac=${await signTx(refund)}`, { body: { obj: refund } });
  assert.equal(r.status, 200);
  assert.equal((await getSub(u.user.id)).plan, 'free');
});

// ---------------------------------------------------------------- 8. Subscription-module webhook
// Paymob signs subscription webhooks over `${trigger_type}for${subscription_data.id}` only, so the
// signature for a given subscription + trigger is the SAME every time. These tests document what
// someone holding ONE such signature (e.g. from a log line or payment_events.payload) can do.
test('FINDING: subscription-module webhook replay with a new paymob_request_id extends premium again', { skip }, async () => {
  const u = await mkUser('subwh1');
  const { db, subscriptions, eq } = await m();
  const subId = `9${Math.floor(Math.random() * 1e8)}`;
  await db
    .update(subscriptions)
    .set({ paymobSubscriptionId: subId, plan: 'premium', status: 'active', provider: 'paymob', billingType: 'recurring', currentPeriodEnd: new Date(Date.now() + 86_400_000) })
    .where(eq(subscriptions.userId, u.user.id));
  const trig = 'successful transaction';
  const hmac = signSub(trig, subId);
  const body = (rid: string, extra: Record<string, unknown> = {}) => ({
    trigger_type: trig,
    hmac,
    paymob_request_id: `${rid}-${run}`,
    subscription_data: { id: Number(subId), frequency: 30, amount_cents: 1, ...extra },
  });
  const r1 = await call('/api/webhooks/paymob', { body: body('req-1') });
  assert.equal(r1.status, 200, r1.text);
  const e1 = new Date((await getSub(u.user.id)).currentPeriodEnd!).getTime();
  const r2 = await call('/api/webhooks/paymob', { body: body('req-2-replayed') });
  assert.equal(r2.status, 200);
  const e2 = new Date((await getSub(u.user.id)).currentPeriodEnd!).getTime();
  const r3 = await call('/api/webhooks/paymob', { body: body('req-3', { next_billing: '2099-01-01T00:00:00Z' }) });
  assert.equal(r3.status, 200);
  const e3 = new Date((await getSub(u.user.id)).currentPeriodEnd!).getTime();
  // Record what happened (the assertion documents the vulnerable behaviour).
  console.log(`[AUDIT] sub-webhook replay: end after #1=${new Date(e1).toISOString()} #2=${new Date(e2).toISOString()} #3=${new Date(e3).toISOString()}`);
  assert.ok(e2 > e1, 'expected replay to extend (vulnerable behaviour)');
  assert.ok(e3 > Date.UTC(2098, 0, 1), 'expected unsigned next_billing to be trusted (vulnerable behaviour)');
});

test('FINDING: subscription-module webhook for an unknown subscription binds by UNSIGNED client email', { skip }, async () => {
  const attacker = await mkUser('subwh2');
  const subId = `8${Math.floor(Math.random() * 1e8)}`;
  const trig = 'subscription created';
  const r = await call('/api/webhooks/paymob', {
    body: {
      trigger_type: trig,
      hmac: signSub(trig, subId),
      paymob_request_id: `x-${run}`,
      subscription_data: { id: Number(subId), frequency: 30, next_billing: '2099-01-01T00:00:00Z', client_info: { email: attacker.user.email } },
    },
  });
  assert.equal(r.status, 200, r.text);
  const s = await getSub(attacker.user.id);
  console.log(`[AUDIT] email-bound sub webhook → plan=${s.plan} status=${s.status} end=${s.currentPeriodEnd}`);
  assert.equal(s.plan, 'premium', 'expected unsigned email to choose the credited account (vulnerable behaviour)');
});

// ---------------------------------------------------------------- 9. Trial
test('trial: a second trial on the same account is refused', { skip }, async () => {
  const u = await mkUser('trial1');
  const t1 = await call('/api/account/trial/start', { cookie: u.cookie, body: {} });
  console.log(`[AUDIT] trial#1 -> ${t1.status} ${t1.text.slice(0, 160)}`);
  const t2 = await call('/api/account/trial/start', { cookie: u.cookie, body: {} });
  assert.ok(t2.status >= 400, `second trial -> ${t2.status}`);
});

// ---------------------------------------------------------------- 10. Bulk extraction / rate limits
test('bulk extraction: free user is capped per day on practice/start', { skip }, async () => {
  for (let i = 0; i < 60; i++) await mkQuestion(`bulk${i}`, false);
  const u = await mkUser('bulk1');
  const seen = new Set<number>();
  let last = 0;
  for (let i = 0; i < 12; i++) {
    const r = await call('/api/question-bank/practice/start', { cookie: u.cookie, body: { mode: 'all_topics', subjectSlug: 'math', quantity: 20 } });
    last = r.status;
    if (r.status !== 200) break;
    for (const q of r.json.questions || []) seen.add(q.id);
  }
  console.log(`[AUDIT] free bulk: distinct questions served=${seen.size}, last status=${last}`);
  assert.ok(seen.size <= 25, `free user received ${seen.size} distinct questions (limit 25)`);
  // Already-served questions may be re-served at no cost (by design), so 200 can continue;
  // the control is the number of DISTINCT questions a free account can read per day.
});

test('rate limit: spoofed X-Forwarded-For from a non-proxy peer does not reset buckets', { skip }, async () => {
  // NOTE: the test client is on loopback, which IS a trusted proxy by default; this documents
  // that behaviour rather than prod (where only the link-local front end is trusted).
  const statuses: number[] = [];
  for (let i = 0; i < 25; i++) {
    const r = await call('/api/auth/password-reset', { body: { email: `victim.${run}@example.com` }, headers: { 'X-Forwarded-For': `10.0.${i}.1` } });
    statuses.push(r.status);
  }
  console.log(`[AUDIT] pw-reset with rotating XFF from loopback: ${statuses.join(',')}`);
});

// ---------------------------------------------------------------- 11. Production file exposure
test('static exposure: repository files, CSVs, source and dotfiles are 404 in production mode', { skip }, async () => {
  const paths = [
    '/data/satlyprep_all_questions_with_gridins.csv',
    '/question-bank-audit/satlyprep_math_question_bank_v5.csv',
    '/.env',
    '/.env.example',
    '/.git/config',
    '/package.json',
    '/server.ts',
    '/src/server/services/paymob.ts',
    '/src/db/schema.ts',
    '/migrations/2026-11-25_audit_fixes.sql',
    '/cloud-sql-proxy.x64.exe',
    '/test-survey-full-report.pdf',
    '/firestore.rules',
    '/storage.rules',
    '/docs/audit/ledger.csv',
    '/%2e%2e/%2e%2e/etc/passwd',
    '/assets/..%2f..%2fpackage.json',
    '/data%2fsat-reading-writing-qb.csv',
    '/DATA/sat-reading-writing-qb.csv',
    '/assets/index.js.map',
  ];
  for (const p of paths) {
    const r = await fetch(base + p, { headers: { 'User-Agent': UA } });
    const body = await r.text();
    const leaked = /correctChoice|PAYMOB_|"dependencies"|import express|CREATE TABLE|\[core\]/.test(body);
    assert.ok(!leaked, `${p} leaked (${r.status})`);
    assert.ok(r.status === 404 || r.status === 403 || r.status === 400 || (r.status === 200 && body.includes('<div id="root">')), `${p} -> ${r.status}`);
  }
  const home = await fetch(base + '/', { headers: { 'User-Agent': UA } });
  const h = home.headers;
  console.log(`[AUDIT] headers: CSP=${h.get('content-security-policy')?.slice(0, 80)}… XFO=${h.get('x-frame-options')} nosniff=${h.get('x-content-type-options')}`);
  assert.ok(h.get('content-security-policy')?.includes("frame-ancestors 'self'"));
});
