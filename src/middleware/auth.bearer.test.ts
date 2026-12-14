import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { withCsrf } from '../server/testing/csrf.ts';

// HTTP-level tests for the Bearer (Firebase ID token) authentication path, run through the real
// middleware and the real /api/auth router against a disposable Postgres (DATABASE_URL).
// Only Firebase's verifyIdToken is stubbed, and outbound email is intercepted in-process.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(4).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const HOOK = 'https://email-hook.test/send';
const tokens = new Map<string, Record<string, unknown>>();
const sentEmails: Array<{ to: string; text: string }> = [];
const createdUids: string[] = [];

let base = '';
let server: http.Server | null = null;
const realFetch = globalThis.fetch;

function token(uid: string, email: string, authTime: number, provider = 'password') {
  const t = `tok-${crypto.randomBytes(8).toString('hex')}`;
  tokens.set(t, {
    uid,
    email,
    email_verified: true,
    auth_time: authTime,
    iat: authTime,
    exp: authTime + 3600,
    firebase: { sign_in_provider: provider },
  });
  return t;
}

async function call(path: string, opts: { bearer?: string; cookie?: string; method?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest' };
  if (opts.bearer) headers.Authorization = `Bearer ${opts.bearer}`;
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await realFetch(base + path, {
    method: opts.method || 'GET',
    headers: withCsrf(headers),
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json, setCookie: res.headers.getSetCookie?.() ?? [] };
}

async function makeUser(label: string, opts: { admin?: boolean; twoFactor?: boolean } = {}) {
  const { db } = await import('../db/index.ts');
  const { users } = await import('../db/schema.ts');
  const { getOrCreateUser } = await import('../db/users.ts');
  const { eq } = await import('drizzle-orm');
  const uid = `test-${run}-${label}`;
  createdUids.push(uid);
  const email = `${label}.${run}@example.com`;
  let user = await getOrCreateUser({ uid, email, emailVerified: true });
  if (opts.admin || opts.twoFactor) {
    [user] = await db
      .update(users)
      .set({ role: opts.admin ? 'admin' : user.role, twoFactorEnabled: Boolean(opts.twoFactor) })
      .where(eq(users.id, user.id))
      .returning();
  }
  return { ...user, uid, email };
}

async function makeSession(userId: number, opts: Record<string, unknown>) {
  const { createDbSession } = await import('../server/helpers/sessions.ts');
  return createDbSession({ userId, userAgent: UA, ipAddress: '127.0.0.1', ...opts });
}

before(async () => {
  if (!hasDb) return;
  for (const k of ['RESEND_API_KEY', 'SENDGRID_API_KEY', 'SMTP_HOST', 'SMTP_USER']) delete process.env[k];
  process.env.EMAIL_WEBHOOK_URL = HOOK;

  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === HOOK) {
      const body = JSON.parse(String(init?.body || '{}'));
      sentEmails.push({ to: body.to, text: body.text });
      return new Response('{}', { status: 200 });
    }
    return realFetch(input, init);
  }) as typeof fetch;

  const { adminAuth } = await import('../lib/firebase-admin.ts');
  (adminAuth as unknown as { verifyIdToken: (t: string) => Promise<unknown> }).verifyIdToken = async (t: string) => {
    const decoded = tokens.get(t);
    if (!decoded) throw new Error('invalid token');
    return decoded;
  };

  const express = (await import('express')).default;
  const { requireAuth, requireAdmin } = await import('./auth.ts');
  const authRouter = (await import('../server/routes/auth.ts')).default;
  const app = express();
  app.set('trust proxy', ['loopback']);
  app.use(express.json());
  app.use('/api/auth', authRouter);
  app.get('/api/student-area', requireAuth, (req, res) =>
    res.json({ ok: true, sessionId: (req as { dbSession?: { id: number } }).dbSession?.id ?? null })
  );
  app.get('/api/admin-area', requireAuth, requireAdmin, (_req, res) => res.json({ ok: true }));
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  globalThis.fetch = realFetch;
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db } = await import('../db/index.ts');
  const { users } = await import('../db/schema.ts');
  const { inArray } = await import('drizzle-orm');
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
});

test('student: a fresh password sign-in cannot borrow another device\'s verified session (email OTP bypass)', { skip }, async () => {
  const victim = await makeUser('stu-victim');
  const T1 = 1_900_000_000;
  await makeSession(victim.id, { emailLoginVerified: true, firebaseAuthTime: T1 });
  const attackerToken = token(victim.uid, victim.email, T1 + 500); // stolen password, new sign-in
  const r = await call('/api/student-area', { bearer: attackerToken });
  // Refused before reaching the email-code check: this sign-in never opened its own session
  // (which needs a server login ticket; see P1-2).
  assert.equal(r.status, 401, `expected 401, got ${r.status} ${JSON.stringify(r.json)}`);
  assert.equal(r.json.code, 'SIGN_IN_VERIFICATION_REQUIRED');
});

test('student: Bearer with no session at all requires the email code (was: treated as verified)', { skip }, async () => {
  const u = await makeUser('stu-nosession');
  const r = await call('/api/student-area', { bearer: token(u.uid, u.email, 1_900_000_100) });
  assert.equal(r.status, 401);
  assert.equal(r.json.code, 'SIGN_IN_VERIFICATION_REQUIRED');
});

test('student: the same sign-in whose cookie is unavailable keeps working (legit Bearer)', { skip }, async () => {
  const u = await makeUser('stu-legit');
  const T = 1_900_000_200;
  const s = await makeSession(u.id, { emailLoginVerified: true, firebaseAuthTime: T });
  const r = await call('/api/student-area', { bearer: token(u.uid, u.email, T) });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.sessionId, s.session.id);
});

test('student: Google sign-in without a session still works (no email code required for OAuth)', { skip }, async () => {
  const u = await makeUser('stu-google');
  const r = await call('/api/student-area', { bearer: token(u.uid, u.email, 1_900_000_300, 'google.com') });
  assert.equal(r.status, 200, JSON.stringify(r.json));
});

test('student: full cookie-less flow — /session, email code, then Bearer access', { skip }, async () => {
  const u = await makeUser('stu-flow');
  // The real sign-in form first passes the server checks and receives a login ticket.
  const check = await call('/api/auth/login-attempt', { method: 'POST', body: { email: u.email, action: 'check' } });
  assert.equal(check.status, 200, JSON.stringify(check.json));
  const tok = token(u.uid, u.email, Math.floor(Date.now() / 1000));
  sentEmails.length = 0;
  const minted = await call('/api/auth/session', { bearer: tok, method: 'POST', body: { authTicket: check.json.loginTicket } });
  assert.equal(minted.status, 200, JSON.stringify(minted.json));
  assert.equal((minted.json.security as Record<string, unknown>).requiresEmailLoginVerify, true);

  // Still blocked before the code is entered.
  assert.equal((await call('/api/student-area', { bearer: tok })).status, 403);

  const mail = sentEmails.find((m) => m.to === u.email);
  assert.ok(mail, 'sign-in code email should be sent');
  const code = /\b(\d{6})\b/.exec(mail!.text)?.[1];
  assert.ok(code);
  const wrong = await call('/api/auth/email-login/verify', { bearer: tok, method: 'POST', body: { code: code === '000000' ? '111111' : '000000' } });
  assert.equal(wrong.status, 400);
  const ok = await call('/api/auth/email-login/verify', { bearer: tok, method: 'POST', body: { code } });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));

  const after = await call('/api/student-area', { bearer: tok });
  assert.equal(after.status, 200, JSON.stringify(after.json));
});

test('cookie sessions are unaffected', { skip }, async () => {
  const u = await makeUser('stu-cookie');
  const s = await makeSession(u.id, { emailLoginVerified: true, firebaseAuthTime: null });
  const r = await call('/api/student-area', { cookie: `satly_session=${s.rawToken}` });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const pending = await makeSession(u.id, { emailLoginVerified: false, firebaseAuthTime: null });
  const r2 = await call('/api/student-area', { cookie: `satly_session=${pending.rawToken}` });
  assert.equal(r2.status, 403);
  assert.equal(r2.json.code, 'EMAIL_LOGIN_VERIFY_REQUIRED');
});

test('admin: a new sign-in on the same device/network cannot inherit 2FA + access-code unlock', { skip }, async () => {
  const admin = await makeUser('adm-victim', { admin: true, twoFactor: true });
  const T1 = 1_900_001_000;
  await makeSession(admin.id, {
    emailLoginVerified: true,
    twoFactorVerified: true,
    adminGateVerified: true,
    firebaseAuthTime: T1,
  });
  // Legit: the admin's own sign-in (cookie unavailable) still works.
  const legit = await call('/api/admin-area', { bearer: token(admin.uid, admin.email, T1) });
  assert.equal(legit.status, 200, JSON.stringify(legit.json));

  // Attacker: same UA + same network, different sign-in → nothing inherited.
  const attacker = await call('/api/admin-area', { bearer: token(admin.uid, admin.email, T1 + 77, 'google.com') });
  assert.equal(attacker.status, 403, JSON.stringify(attacker.json));
  assert.equal(attacker.json.code, 'TWO_FACTOR_REQUIRED');
});

test('admin: access-code unlock requires the caller\'s own session (never mints a verified one)', { skip }, async () => {
  const admin = await makeUser('adm-gate');
  const { db } = await import('../db/index.ts');
  const { users } = await import('../db/schema.ts');
  const { eq } = await import('drizzle-orm');
  await db.update(users).set({ role: 'admin' }).where(eq(users.id, admin.id));
  const r = await call('/api/auth/admin-gate/verify', {
    bearer: token(admin.uid, admin.email, 1_900_002_000, 'google.com'),
    method: 'POST',
    body: { code: '12345678' },
  });
  assert.equal(r.status, 401, JSON.stringify(r.json));
  assert.equal(r.json.code, 'SESSION_REQUIRED');
});

test('selectBearerBoundSession only returns a session from the same user and sign-in', { skip: false }, async () => {
  const { selectBearerBoundSession } = await import('../server/helpers/sessions.ts');
  const sessions = [
    { id: 3, userId: 1, firebaseAuthTime: 200 },
    { id: 2, userId: 1, firebaseAuthTime: 100 },
    { id: 1, userId: 1, firebaseAuthTime: null },
  ];
  const pick = (authTime: number | undefined, isAdmin = false, bindingOk = () => true) =>
    selectBearerBoundSession(sessions, { userId: 1, authTime, isAdmin, bindingOk })?.id;
  assert.equal(pick(100), 2);
  assert.equal(pick(200), 3);
  assert.equal(pick(300), undefined);
  assert.equal(pick(undefined), undefined);
  assert.equal(selectBearerBoundSession(sessions, { userId: 2, authTime: 100, isAdmin: false, bindingOk: () => true }), undefined);
  assert.equal(pick(100, true, () => false), undefined, 'admin sessions also need device binding');
  assert.equal(pick(100, true, () => true), 2);
});
