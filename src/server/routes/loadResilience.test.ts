import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { withCsrf } from '../testing/csrf.ts';

// Behaviour found by the 100-students-at-once load test (2026-12-07):
// - starting practice read the whole question bank per request and exhausted the DB pool;
// - a failed session lookup in requireAuth became an unhandled rejection and the request hung;
// - sign-in limits keyed only on IP refused students who share a school / carrier IP.
// The cache unit tests need no database; the rest need a DISPOSABLE Postgres (DATABASE_URL).
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(3).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
let base = '';
let server: http.Server | null = null;
const createdUids: string[] = [];
const createdQuestionIds: number[] = [];
const tokens = new Map<string, Record<string, unknown>>();
let taxonomy = { subjectId: 0, domainId: 0, topicId: 0 };

// ---------- Cache unit tests (no database) ----------

test('catalog cache: concurrent misses share one load (single flight)', async () => {
  const { __testing } = await import('../helpers/questionCatalogCache.ts');
  let loads = 0;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const loader = __testing.createCachedLoader(async () => {
    loads += 1;
    await gate;
    return [loads];
  }, (v) => v);
  const pending = Array.from({ length: 100 }, () => loader.get());
  release();
  const results = await Promise.all(pending);
  assert.equal(loads, 1, '100 concurrent requests cause one load');
  assert.ok(results.every((r) => r === results[0]));
  await loader.get();
  assert.equal(loads, 1, 'a warm cache does not reload');
});

test('catalog cache: entries expire after the TTL', async () => {
  const { __testing, CATALOG_TTL_MS } = await import('../helpers/questionCatalogCache.ts');
  let loads = 0;
  let now = 1_000_000;
  const loader = __testing.createCachedLoader(async () => ++loads, (v) => v);
  assert.equal(await loader.get(() => now), 1);
  now += CATALOG_TTL_MS - 1;
  assert.equal(await loader.get(() => now), 1);
  now += 2;
  assert.equal(await loader.get(() => now), 2);
});

test('catalog cache: an invalidation during a load is not overwritten by the stale result', async () => {
  const { __testing } = await import('../helpers/questionCatalogCache.ts');
  let version = 1;
  let release!: () => void;
  let gate = new Promise<void>((r) => (release = r));
  const loader = __testing.createCachedLoader(async () => {
    const v = version;
    await gate;
    return v;
  }, (v) => v);
  const stale = loader.get();
  version = 2;
  loader.invalidate();
  release();
  assert.equal(await stale, 1, 'the in-flight caller still gets its result');
  gate = Promise.resolve();
  assert.equal(await loader.get(), 2, 'the next caller reloads instead of reading the stale value');
});

test('catalog cache: a failed load is not cached', async () => {
  const { __testing } = await import('../helpers/questionCatalogCache.ts');
  let calls = 0;
  const loader = __testing.createCachedLoader(async () => {
    calls += 1;
    if (calls === 1) throw new Error('pool timeout');
    return 'ok';
  }, (v) => v);
  await assert.rejects(loader.get(), /pool timeout/);
  assert.equal(await loader.get(), 'ok');
});

// ---------- DB-backed tests ----------

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function makeQuestion(label: string, opts: { published: boolean }) {
  const { db, questions, answerChoices } = await mods();
  const [q] = await db
    .insert(questions)
    .values({
      code: `LR-${run}-${label}`,
      subjectId: taxonomy.subjectId,
      domainId: taxonomy.domainId,
      topicId: taxonomy.topicId,
      difficulty: 'medium',
      promptText: `Load resilience question ${label} ${run}?`,
      correctChoice: 'B',
      explanation: `Because B (${label}).`,
      isPublished: opts.published,
      approvalStatus: 'approved',
      isPremium: false,
    })
    .returning();
  await db.insert(answerChoices).values(
    ['A', 'B', 'C', 'D'].map((l) => ({ questionId: q.id, label: l, choiceText: `${l} ${label}` }))
  );
  createdQuestionIds.push(q.id);
  return q.id;
}

async function student(label: string) {
  const { db, subscriptions, eq } = await mods();
  const { getOrCreateUser } = await import('../../db/users.ts');
  const { createDbSession } = await import('../helpers/sessions.ts');
  const uid = `test-${run}-${label}`;
  createdUids.push(uid);
  const u = await getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
  await db
    .update(subscriptions)
    .set({ plan: 'premium', status: 'active', provider: 'admin', currentPeriodEnd: new Date(Date.now() + 86_400_000) })
    .where(eq(subscriptions.userId, u.id));
  const s = await createDbSession({ userId: u.id, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true });
  return { user: u, cookie: `satly_session=${s.rawToken}` };
}

async function call(path: string, opts: { cookie?: string; bearer?: string; body?: unknown; ip?: string } = {}) {
  const res = await fetch(base + path, {
    method: opts.body !== undefined ? 'POST' : 'GET',
    headers: withCsrf({
      'User-Agent': UA,
      'X-Requested-With': 'XMLHttpRequest',
      'X-Forwarded-For': opts.ip ?? '198.51.100.7',
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
      ...(opts.bearer ? { Authorization: `Bearer ${opts.bearer}` } : {}),
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    }),
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

before(async () => {
  if (!hasDb) return;
  for (const k of ['RESEND_API_KEY', 'SENDGRID_API_KEY', 'SMTP_HOST', 'SMTP_USER', 'EMAIL_WEBHOOK_URL',
    'TURNSTILE_SECRET_KEY', 'VITE_TURNSTILE_SITE_KEY', 'TURNSTILE_SITE_KEY']) delete process.env[k];
  const { ensureSeeded } = await import('../../db/seed.ts');
  await ensureSeeded();
  const { db, subjects, domains, topics, eq } = await mods();
  const [subj] = await db.select().from(subjects).where(eq(subjects.slug, 'math')).limit(1);
  const [dom] = await db.select().from(domains).where(eq(domains.subjectId, subj.id)).limit(1);
  const [top] = await db.select().from(topics).where(eq(topics.domainId, dom.id)).limit(1);
  taxonomy = { subjectId: subj.id, domainId: dom.id, topicId: top.id };

  const { adminAuth } = await import('../../lib/firebase-admin.ts');
  (adminAuth as unknown as { verifyIdToken: (t: string) => Promise<unknown> }).verifyIdToken = async (t: string) => {
    const d = tokens.get(t);
    if (!d) throw new Error('invalid token');
    return d;
  };

  const express = (await import('express')).default;
  const qbRouter = (await import('./questionBank.ts')).default;
  const authRouter = (await import('./auth.ts')).default;
  const { requireAuth } = await import('../../middleware/auth.ts');
  const app = express();
  app.set('trust proxy', true); // tests simulate distinct client IPs via X-Forwarded-For
  app.use(express.json());
  app.use('/api/auth', authRouter);
  app.use('/api/question-bank', qbRouter);
  app.get('/api/me-area', requireAuth, (_req, res) => res.json({ ok: true }));
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db, users, questions, inArray } = await mods();
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
  if (createdQuestionIds.length) await db.delete(questions).where(inArray(questions.id, createdQuestionIds)).catch(() => {});
  // Close the pool so this file ends as soon as its tests do (open sockets keep Node running).
  const { pool } = await import('../../db/index.ts');
  await pool.end().catch(() => {});
});

test('practice start: a burst of students sharing one IP all get questions', { skip }, async () => {
  const qid = await makeQuestion('burst', { published: true });
  const { invalidateQuestionCatalog } = await import('../helpers/questionCatalogCache.ts');
  invalidateQuestionCatalog();
  const students = await Promise.all(Array.from({ length: 40 }, (_, i) => student(`burst${i}`)));
  const results = await Promise.all(
    students.map((s) =>
      call('/api/question-bank/practice/start', { cookie: s.cookie, body: { mode: 'custom', questionIds: [qid] }, ip: '203.0.113.50' })
    )
  );
  const statuses = results.map((r) => r.status);
  assert.ok(statuses.every((s) => s === 200), `all 200, got ${JSON.stringify(statuses)}`);
  for (const r of results) {
    const q = (r.json.questions as any[])[0];
    assert.equal(q.id, qid);
    assert.equal(q.correctChoice, undefined, 'no answer key in practice start');
    assert.equal(q.explanation, undefined, 'no explanation in practice start');
    assert.equal(q.topicName.length > 0, true, 'taxonomy names still resolved');
  }
});

test('practice start: the cached catalog never serves unpublished questions', { skip }, async () => {
  const hidden = await makeQuestion('hidden', { published: false });
  const { invalidateQuestionCatalog } = await import('../helpers/questionCatalogCache.ts');
  invalidateQuestionCatalog();
  const s = await student('hidden');
  const r = await call('/api/question-bank/practice/start', { cookie: s.cookie, body: { mode: 'custom', questionIds: [hidden] } });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.ok(!JSON.stringify(r.json).includes(`hidden ${run}`));
});

test('practice start: a newly published question appears after invalidation', { skip }, async () => {
  const s = await student('fresh');
  const { invalidateQuestionCatalog } = await import('../helpers/questionCatalogCache.ts');
  // Warm the cache.
  await call('/api/question-bank/practice/start', { cookie: s.cookie, body: { mode: 'dynamic', quantity: 1 } });
  const fresh = await makeQuestion('fresh', { published: true });
  invalidateQuestionCatalog(); // what the admin router does after every write
  const r = await call('/api/question-bank/practice/start', { cookie: s.cookie, body: { mode: 'custom', questionIds: [fresh] } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((r.json.questions as any[])[0].id, fresh);
});

test('requireAuth answers 503 instead of hanging when the session lookup fails', { skip }, async () => {
  const s = await student('dbdown');
  const { db } = await import('../../db/index.ts');
  const original = db.select;
  (db as unknown as { select: unknown }).select = () => {
    throw new Error('timeout exceeded when trying to connect');
  };
  try {
    const started = Date.now();
    const r = await call('/api/me-area', { cookie: s.cookie });
    assert.equal(r.status, 503, JSON.stringify(r.json));
    assert.equal(r.json.code, 'AUTH_UNAVAILABLE');
    assert.ok(Date.now() - started < 5_000, 'fails fast');
  } finally {
    (db as unknown as { select: unknown }).select = original;
  }
  const ok = await call('/api/me-area', { cookie: s.cookie });
  assert.equal(ok.status, 200);
});

function idToken(uid: string, email: string) {
  createdUids.push(uid);
  const t = `tok-${crypto.randomBytes(8).toString('hex')}`;
  const now = Math.floor(Date.now() / 1000);
  tokens.set(t, { uid, email, email_verified: true, auth_time: now, iat: now, exp: now + 3600, firebase: { sign_in_provider: 'google.com' } });
  return t;
}

test('sign-in: 60 students on one shared IP can all sign in', { skip }, async () => {
  const ip = '203.0.113.77';
  const results = [];
  for (let i = 0; i < 60; i++) {
    const tok = idToken(`test-${run}-shared${i}`, `shared${i}.${run}@example.com`);
    const check = await call('/api/auth/login-attempt', { body: { email: `shared${i}.${run}@example.com`, action: 'check' }, ip });
    assert.equal(check.status, 200, `login-attempt ${i}: ${JSON.stringify(check.json)}`);
    results.push((await call('/api/auth/session', { bearer: tok, body: { forceNew: true }, ip })).status);
  }
  assert.ok(results.every((s) => s === 200), JSON.stringify(results));
});

test('sign-in: one account is still limited per account, whatever the IP', { skip }, async () => {
  const { SESSION_MINT_PER_ACCOUNT } = await import('./auth.ts');
  const uid = `test-${run}-hammer`;
  const tok = idToken(uid, `hammer.${run}@example.com`);
  const statuses: number[] = [];
  for (let i = 0; i < SESSION_MINT_PER_ACCOUNT + 2; i++) {
    statuses.push((await call('/api/auth/session', { bearer: tok, body: { forceNew: true }, ip: `198.18.${i}.9` })).status);
  }
  assert.ok(statuses.slice(0, SESSION_MINT_PER_ACCOUNT).every((s) => s === 200), JSON.stringify(statuses));
  assert.deepEqual(statuses.slice(SESSION_MINT_PER_ACCOUNT), [429, 429]);
});

test('sign-in: forged tokens from one IP are still capped per IP', { skip }, async () => {
  const { SESSION_MINT_PER_IP } = await import('./auth.ts');
  const ip = '203.0.113.99';
  let lastStatus = 0;
  for (let i = 0; i <= SESSION_MINT_PER_IP; i++) {
    lastStatus = (await call('/api/auth/session', { bearer: `forged-${i}`, body: { forceNew: true }, ip })).status;
  }
  assert.equal(lastStatus, 429);
});

// ---------- Global API limiter (no database) ----------

async function globalLimiterApp() {
  const express = (await import('express')).default;
  const { globalApiDdosLimiter } = await import('../middleware/serverSecurity.ts');
  const app = express();
  app.set('trust proxy', true);
  app.use('/api', globalApiDdosLimiter);
  app.get('/api/ping', (_req, res) => res.json({ ok: true }));
  const srv = http.createServer(app);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}/api/ping`;
  const hit = async (ip: string, cookie?: string) =>
    (await fetch(url, { headers: { 'X-Forwarded-For': ip, ...(cookie ? { Cookie: cookie } : {}) } })).status;
  return { srv, hit };
}

test('global API limiter: 100 signed-in students on one IP are not throttled by each other', async () => {
  const { GLOBAL_API_PER_CLIENT_PER_MIN } = await import('../middleware/serverSecurity.ts');
  const { srv, hit } = await globalLimiterApp();
  try {
    const ip = '203.0.113.150';
    const cookies = Array.from({ length: 100 }, () => `satly_session=${crypto.randomBytes(32).toString('hex')}`);
    // 100 students x 6 requests = 600 from one IP: far above the old 240-per-IP budget.
    const statuses = await Promise.all(cookies.flatMap((c) => Array.from({ length: 6 }, () => hit(ip, c))));
    assert.ok(statuses.every((s) => s === 200), `got ${statuses.filter((s) => s !== 200).length} non-200`);
    // One client is still capped on its own.
    const one = cookies[0];
    let last = 200;
    for (let i = 0; i < GLOBAL_API_PER_CLIENT_PER_MIN; i++) last = await hit(ip, one);
    assert.equal(last, 429);
  } finally {
    await new Promise<void>((r) => srv.close(() => r()));
  }
});

test('global API limiter: rotating fake session cookies cannot exceed the per-network cap', async () => {
  const { GLOBAL_API_PER_NETWORK_PER_MIN } = await import('../middleware/serverSecurity.ts');
  const { srv, hit } = await globalLimiterApp();
  try {
    const ip = '203.0.113.151';
    let blocked = 0;
    for (let i = 0; i < GLOBAL_API_PER_NETWORK_PER_MIN + 5; i++) {
      const status = await hit(ip, `satly_session=${crypto.randomBytes(32).toString('hex')}`);
      if (status === 429) blocked += 1;
    }
    assert.equal(blocked, 5);
  } finally {
    await new Promise<void>((r) => srv.close(() => r()));
  }
});
