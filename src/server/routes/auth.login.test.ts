import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { withCsrf } from '../testing/csrf.ts';

// Server-side enforcement of sign-in / registration protections. Simulates attackers who call
// Firebase Auth directly (skipping the app's login/register checks) and then present the
// resulting ID token to the API. Needs a DISPOSABLE Postgres (DATABASE_URL).
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(4).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const STRONG_PW = 'Correct-Horse-Battery-9';
const tokens = new Map<string, Record<string, unknown>>();
const createdUids: string[] = [];
let base = '';
let server: http.Server | null = null;
let ipCounter = 10;

const nextIp = () => `203.0.113.${ipCounter++}`;
const nowSec = () => Math.floor(Date.now() / 1000);

function idToken(uid: string, email: string, opts: { authTime?: number; provider?: string } = {}) {
  createdUids.push(uid);
  const t = `tok-${crypto.randomBytes(8).toString('hex')}`;
  const authTime = opts.authTime ?? nowSec();
  tokens.set(t, {
    uid,
    email,
    email_verified: true,
    auth_time: authTime,
    iat: authTime,
    exp: authTime + 3600,
    firebase: { sign_in_provider: opts.provider ?? 'password' },
  });
  return t;
}

async function call(path: string, opts: { bearer?: string; cookie?: string; method?: string; body?: unknown; ip?: string } = {}) {
  const headers: Record<string, string> = {
    'User-Agent': UA,
    'X-Requested-With': 'XMLHttpRequest',
    'X-Forwarded-For': opts.ip ?? '198.51.100.1',
  };
  if (opts.bearer) headers.Authorization = `Bearer ${opts.bearer}`;
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + path, {
    method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
    headers: withCsrf(headers),
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const sc = (res.headers.getSetCookie?.() ?? []).map((c) => /^satly_session=([^;]+)/.exec(c)?.[1]).find(Boolean);
  return { status: res.status, json, cookie: sc ? `satly_session=${sc}` : null };
}

async function userByUid(uid: string) {
  const { db } = await import('../../db/index.ts');
  const { users } = await import('../../db/schema.ts');
  const { eq } = await import('drizzle-orm');
  const [u] = await db.select().from(users).where(eq(users.uid, uid));
  return u;
}

async function liveSessions(userId: number) {
  const { db } = await import('../../db/index.ts');
  const { userSessions } = await import('../../db/schema.ts');
  const { and, eq, isNull } = await import('drizzle-orm');
  return db.select().from(userSessions).where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
}

/** Legit UI registration: server checks, then Firebase sign-up, then /session with the ticket. */
async function registerViaUi(label: string, ip = nextIp()) {
  const email = `${label}.${run}@example.com`;
  const reg = await call('/api/auth/register-attempt', { body: { email, password: STRONG_PW }, ip });
  assert.equal(reg.status, 200, JSON.stringify(reg.json));
  const uid = `test-${run}-${label}`;
  const tok = idToken(uid, email);
  const minted = await call('/api/auth/session', { bearer: tok, body: { forceNew: true, authTicket: reg.json.registrationTicket }, ip });
  assert.equal(minted.status, 200, JSON.stringify(minted.json));
  return { email, uid, tok, cookie: minted.cookie, user: await userByUid(uid) };
}

before(async () => {
  if (!hasDb) return;
  for (const k of ['RESEND_API_KEY', 'SENDGRID_API_KEY', 'SMTP_HOST', 'SMTP_USER', 'EMAIL_WEBHOOK_URL',
    'TURNSTILE_SECRET_KEY', 'VITE_TURNSTILE_SITE_KEY', 'TURNSTILE_SITE_KEY']) delete process.env[k];
  const { adminAuth } = await import('../../lib/firebase-admin.ts');
  (adminAuth as unknown as { verifyIdToken: (t: string) => Promise<unknown> }).verifyIdToken = async (t: string) => {
    const d = tokens.get(t);
    if (!d) throw new Error('invalid token');
    return d;
  };
  const express = (await import('express')).default;
  const { requireAuth } = await import('../../middleware/auth.ts');
  const authRouter = (await import('./auth.ts')).default;
  const app = express();
  app.set('trust proxy', true); // tests simulate distinct client IPs via X-Forwarded-For
  app.use(express.json());
  app.use('/api/auth', authRouter);
  app.get('/api/me-area', requireAuth, (_req, res) => res.json({ ok: true }));
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db } = await import('../../db/index.ts');
  const { users } = await import('../../db/schema.ts');
  const { inArray } = await import('drizzle-orm');
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
});

// ---------- Attacks that bypass the app by calling Firebase directly ----------

test('direct Firebase sign-up cannot create an app account without passing server registration checks', { skip }, async () => {
  const uid = `test-${run}-bot`;
  const r = await call('/api/auth/session', { bearer: idToken(uid, `bot.${run}@example.com`), body: { forceNew: true } });
  assert.equal(r.status, 403, JSON.stringify(r.json));
  assert.equal(r.json.code, 'REGISTRATION_VERIFICATION_REQUIRED');
  assert.equal(await userByUid(uid), undefined, 'no app account is created');
});

test('direct Firebase password sign-in cannot open an app session without passing server login checks', { skip }, async () => {
  const acct = await registerViaUi('direct-login');
  const before = (await liveSessions(acct.user.id)).length;
  const attackerTok = idToken(acct.uid, acct.email, { authTime: nowSec() + 5 });
  const r = await call('/api/auth/session', { bearer: attackerTok, body: { forceNew: true }, ip: nextIp() });
  assert.equal(r.status, 403, JSON.stringify(r.json));
  assert.equal(r.json.code, 'SIGN_IN_VERIFICATION_REQUIRED');
  assert.equal((await liveSessions(acct.user.id)).length, before, 'no session is created');
});

test('direct Firebase password sign-in cannot call the API with a Bearer token (no email code configured)', { skip }, async () => {
  const acct = await registerViaUi('direct-bearer');
  const r = await call('/api/me-area', { bearer: idToken(acct.uid, acct.email, { authTime: nowSec() + 7 }) });
  assert.equal(r.status, 401, JSON.stringify(r.json));
  assert.equal(r.json.code, 'SIGN_IN_VERIFICATION_REQUIRED');
});

test('tickets are single-use, email-bound and must precede the sign-in', { skip }, async () => {
  const acct = await registerViaUi('ticket-rules');
  const ip = nextIp();
  const check = await call('/api/auth/login-attempt', { body: { email: acct.email, action: 'check' }, ip });
  assert.equal(check.status, 200);
  const ticket = check.json.loginTicket as string;
  assert.ok(ticket && ticket.length >= 40);

  // Another user's ticket does not work for this account.
  const other = await registerViaUi('ticket-other');
  const otherCheck = await call('/api/auth/login-attempt', { body: { email: other.email, action: 'check' }, ip });
  const wrongEmail = await call('/api/auth/session', { bearer: idToken(acct.uid, acct.email, { authTime: nowSec() + 2 }), body: { authTicket: otherCheck.json.loginTicket }, ip });
  assert.equal(wrongEmail.status, 403);

  // A token from a sign-in that happened well before the ticket was issued is refused.
  const stale = await call('/api/auth/session', { bearer: idToken(acct.uid, acct.email, { authTime: nowSec() - 600 }), body: { authTicket: ticket }, ip });
  assert.equal(stale.status, 403);

  // Valid once...
  const ok = await call('/api/auth/session', { bearer: idToken(acct.uid, acct.email, { authTime: nowSec() + 3 }), body: { authTicket: ticket }, ip });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  // ...never twice.
  const replay = await call('/api/auth/session', { bearer: idToken(acct.uid, acct.email, { authTime: nowSec() + 4 }), body: { authTicket: ticket }, ip });
  assert.equal(replay.status, 403);
});

test('client-supplied signupRiskScore is ignored (server computes it)', { skip }, async () => {
  const email = `riskscore.${run}@example.com`;
  const reg = await call('/api/auth/register-attempt', { body: { email, password: STRONG_PW }, ip: nextIp() });
  const uid = `test-${run}-riskscore`;
  const r = await call('/api/auth/session', {
    bearer: idToken(uid, email),
    body: { authTicket: reg.json.registrationTicket, signupRiskScore: 99 },
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await userByUid(uid)).signupRiskScore, Number(reg.json.riskScore ?? 0));
});

test('registration enforces the password policy server-side', { skip }, async () => {
  const weak = await call('/api/auth/register-attempt', { body: { email: `weakpw.${run}@example.com`, password: 'password1' }, ip: nextIp() });
  assert.equal(weak.status, 400, JSON.stringify(weak.json));
  assert.equal(weak.json.code, 'WEAK_PASSWORD');
  const missing = await call('/api/auth/register-attempt', { body: { email: `nopw.${run}@example.com` }, ip: nextIp() });
  assert.equal(missing.status, 400);
});

test('rate limits are per client IP + email, so an attacker cannot lock out the real user', { skip }, async () => {
  const acct = await registerViaUi('lockout');
  const attackerIp = nextIp();
  let last = 0;
  for (let i = 0; i < 20; i++) {
    last = (await call('/api/auth/login-attempt', { body: { email: acct.email, action: 'check' }, ip: attackerIp })).status;
    await call('/api/auth/login-attempt', { body: { email: acct.email, action: 'failure' }, ip: attackerIp });
  }
  assert.equal(last, 429, 'attacker is throttled');
  const victim = await call('/api/auth/login-attempt', { body: { email: acct.email, action: 'check' }, ip: nextIp() });
  assert.equal(victim.status, 200, 'the real user from their own network can still sign in');
  assert.ok(victim.json.loginTicket);
});

test('Turnstile is verified server-side before any ticket is issued (when configured)', { skip }, async () => {
  const acct = await registerViaUi('turnstile');
  process.env.TURNSTILE_SECRET_KEY = 'test-secret';
  process.env.VITE_TURNSTILE_SITE_KEY = 'test-site';
  const realFetch = globalThis.fetch;
  let verdict = false;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('challenges.cloudflare.com')) {
      return new Response(JSON.stringify({ success: verdict, action: 'signin', hostname: 'localhost' }), { status: 200 });
    }
    return realFetch(input, init);
  }) as typeof fetch;
  try {
    const none = await call('/api/auth/login-attempt', { body: { email: acct.email, action: 'check' }, ip: nextIp() });
    assert.notEqual(none.status, 200);
    assert.equal(none.json.loginTicket, undefined);
    const bad = await call('/api/auth/login-attempt', { body: { email: acct.email, action: 'check', turnstileToken: `bad-token-${run}-1` }, ip: nextIp() });
    assert.notEqual(bad.status, 200);
    verdict = true;
    const good = await call('/api/auth/login-attempt', { body: { email: acct.email, action: 'check', turnstileToken: `good-token-${run}-1` }, ip: nextIp() });
    assert.equal(good.status, 200, JSON.stringify(good.json));
    assert.ok(good.json.loginTicket);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.VITE_TURNSTILE_SITE_KEY;
  }
});

// ---------- Legitimate flows that must keep working ----------

test('legit email sign-up and sign-in through the app work end to end', { skip }, async () => {
  const acct = await registerViaUi('legit');
  assert.ok(acct.user, 'account created');
  assert.equal((await call('/api/me-area', { cookie: acct.cookie! })).status, 200);
  const ip = nextIp();
  const check = await call('/api/auth/login-attempt', { body: { email: acct.email, action: 'check' }, ip });
  const tok = idToken(acct.uid, acct.email, { authTime: nowSec() + 1 });
  const s = await call('/api/auth/session', { bearer: tok, body: { forceNew: true, authTicket: check.json.loginTicket }, ip });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal((await call('/api/me-area', { cookie: s.cookie! })).status, 200);
  assert.equal((await call('/api/me-area', { bearer: tok })).status, 200, 'same sign-in via Bearer works');
});

test('legit page reloads need no new ticket (cookie, and cookie-less Bearer)', { skip }, async () => {
  const acct = await registerViaUi('reload');
  const withCookie = await call('/api/auth/session', { bearer: acct.tok, cookie: acct.cookie!, body: {} });
  assert.equal(withCookie.status, 200, JSON.stringify(withCookie.json));
  const cookieless = await call('/api/auth/session', { bearer: acct.tok, body: {} });
  assert.equal(cookieless.status, 200, JSON.stringify(cookieless.json));
  assert.equal((await call('/api/me-area', { bearer: acct.tok })).status, 200);
});

test('Google sign-up and sign-in are unchanged', { skip }, async () => {
  const uid = `test-${run}-google`;
  const tok = idToken(uid, `google.${run}@example.com`, { provider: 'google.com' });
  const s = await call('/api/auth/session', { bearer: tok, body: { forceNew: true } });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.ok(await userByUid(uid));
  assert.equal((await call('/api/me-area', { bearer: tok })).status, 200);
});

test('Sign in with Apple is refused while APPLE_SIGN_IN_ENABLED is off', { skip }, async () => {
  const prev = process.env.APPLE_SIGN_IN_ENABLED;
  delete process.env.APPLE_SIGN_IN_ENABLED;
  try {
    const uid = `test-${run}-apple-off`;
    const tok = idToken(uid, `apple.off.${run}@example.com`, { provider: 'apple.com' });
    const s = await call('/api/auth/session', { bearer: tok, body: { forceNew: true } });
    assert.equal(s.status, 403, JSON.stringify(s.json));
    assert.equal(s.json.code, 'SIGN_IN_METHOD_NOT_ALLOWED');
    assert.equal(await userByUid(uid), undefined);
  } finally {
    if (prev === undefined) delete process.env.APPLE_SIGN_IN_ENABLED;
    else process.env.APPLE_SIGN_IN_ENABLED = prev;
  }
});

test('Sign in with Apple creates an account when turned on, including with a private relay email', { skip }, async () => {
  const prev = process.env.APPLE_SIGN_IN_ENABLED;
  process.env.APPLE_SIGN_IN_ENABLED = 'true';
  try {
    const uid = `test-${run}-apple`;
    // "Hide my email" on Apple gives a private relay address; it is a real inbox, not a throwaway.
    const tok = idToken(uid, `relay${run}@privaterelay.appleid.com`, { provider: 'apple.com' });
    const s = await call('/api/auth/session', { bearer: tok, body: { forceNew: true } });
    assert.equal(s.status, 200, JSON.stringify(s.json));
    assert.ok(await userByUid(uid));
    assert.equal((await call('/api/me-area', { bearer: tok })).status, 200);
  } finally {
    if (prev === undefined) delete process.env.APPLE_SIGN_IN_ENABLED;
    else process.env.APPLE_SIGN_IN_ENABLED = prev;
  }
});

// ---------- Trial abuse: throwaway emails and logged bot-check failures ----------

async function auditRows(eventType: string, email: string) {
  const { db } = await import('../../db/index.ts');
  const { securityAuditLogs } = await import('../../db/schema.ts');
  const { and, eq } = await import('drizzle-orm');
  // logSecurityEvent is fire-and-forget; give the insert a moment.
  for (let i = 0; i < 20; i += 1) {
    const rows = await db
      .select()
      .from(securityAuditLogs)
      .where(and(eq(securityAuditLogs.eventType, eventType), eq(securityAuditLogs.userEmail, email)));
    if (rows.length > 0) return rows;
    await new Promise((r) => setTimeout(r, 50));
  }
  return [];
}

test('sign-up with a throwaway email is refused with a clear message and logged', { skip }, async () => {
  const email = `bot.${run}@0-mail.com`;
  const r = await call('/api/auth/register-attempt', { body: { email, password: STRONG_PW }, ip: nextIp() });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.code, 'DISPOSABLE_EMAIL_NOT_ALLOWED');
  assert.match(String(r.json.error), /Gmail or Outlook/);
  assert.equal(r.json.registrationTicket, undefined);
  const rows = await auditRows('SIGNUP_DISPOSABLE_EMAIL_BLOCKED', email);
  assert.equal(rows.length, 1);
  assert.equal((rows[0].detailsJson as { domain?: string }).domain, '0-mail.com');
});

test('a new Google account on a throwaway domain gets no app account; existing ones still sign in', { skip }, async () => {
  const uid = `test-${run}-google-throwaway`;
  const email = `g.${run}@mailinator.com`;
  const refused = await call('/api/auth/session', {
    bearer: idToken(uid, email, { provider: 'google.com' }),
    body: { forceNew: true },
    ip: nextIp(),
  });
  assert.equal(refused.status, 403, JSON.stringify(refused.json));
  assert.equal(refused.json.code, 'DISPOSABLE_EMAIL_NOT_ALLOWED');
  assert.equal(await userByUid(uid), undefined, 'no app account is created');
  assert.equal((await auditRows('SIGNUP_DISPOSABLE_EMAIL_BLOCKED', email)).length, 1);

  // An account that already exists on such a domain is left alone.
  const existingUid = `test-${run}-google-throwaway-old`;
  const existingEmail = `old.${run}@mailinator.com`;
  const { getOrCreateUser } = await import('../../db/users.ts');
  createdUids.push(existingUid);
  await getOrCreateUser({ uid: existingUid, email: existingEmail, emailVerified: true });
  const ok = await call('/api/auth/session', {
    bearer: idToken(existingUid, existingEmail, { provider: 'google.com' }),
    body: { forceNew: true },
    ip: nextIp(),
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
});

test('refused Turnstile checks are logged and counted on the admin overview', { skip }, async () => {
  const acct = await registerViaUi('turnstile-log');
  process.env.TURNSTILE_SECRET_KEY = 'test-secret';
  process.env.VITE_TURNSTILE_SITE_KEY = 'test-site';
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('challenges.cloudflare.com')) {
      return new Response(JSON.stringify({ success: false }), { status: 200 });
    }
    return realFetch(input, init);
  }) as typeof fetch;
  try {
    const none = await call('/api/auth/login-attempt', { body: { email: acct.email, action: 'check' }, ip: nextIp() });
    assert.equal(none.json.code, 'TURNSTILE_REQUIRED');
    const bad = await call('/api/auth/login-attempt', {
      body: { email: acct.email, action: 'check', turnstileToken: `bad-token-${run}-log` },
      ip: nextIp(),
    });
    assert.equal(bad.json.code, 'TURNSTILE_FAILED');
    // Wait for both fire-and-forget inserts.
    let rows = await auditRows('TURNSTILE_CHECK_FAILED', acct.email);
    for (let i = 0; i < 20 && rows.length < 2; i += 1) {
      await new Promise((r) => setTimeout(r, 50));
      rows = await auditRows('TURNSTILE_CHECK_FAILED', acct.email);
    }
    const codes = rows.map((r) => (r.detailsJson as { code?: string }).code).sort();
    assert.deepEqual(codes, ['TURNSTILE_FAILED', 'TURNSTILE_REQUIRED']);

    const { loadTrialAbuseSummary } = await import('../helpers/trialAbuseSummary.ts');
    const summary = await loadTrialAbuseSummary(7);
    assert.equal(summary.turnstileEnabled, true);
    assert.ok(summary.turnstileFailures >= 2);
    assert.ok(summary.disposableEmailBlocked >= 0);
    assert.ok(summary.disposableDomainCount > 5000);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.VITE_TURNSTILE_SITE_KEY;
  }
  const { loadTrialAbuseSummary } = await import('../helpers/trialAbuseSummary.ts');
  assert.equal((await loadTrialAbuseSummary(7)).turnstileEnabled, false);
});
