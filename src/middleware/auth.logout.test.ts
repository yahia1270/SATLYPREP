import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { withCsrf } from '../server/testing/csrf.ts';

// Signing out must end the sign-in, not just delete the cookie: a Firebase ID token (and the
// refresh token that mints new ones) from a signed-out sign-in must no longer call the API with a
// Bearer header or open a brand-new session through POST /api/auth/session.
// Runs the real middleware and /api/auth router against a disposable Postgres (DATABASE_URL);
// only Firebase's verifyIdToken is stubbed.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(4).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const tokens = new Map<string, Record<string, unknown>>();
const createdUids: string[] = [];

let base = '';
let server: http.Server | null = null;
let authTimeSeq = 1_910_000_000 + Math.floor(Math.random() * 1_000_000);

function nextAuthTime() {
  authTimeSeq += 10;
  return authTimeSeq;
}

function token(uid: string, email: string, authTime: number, provider = 'google.com') {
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

async function call(
  path: string,
  opts: { bearer?: string; cookie?: string; method?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = { 'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest' };
  if (opts.bearer) headers.Authorization = `Bearer ${opts.bearer}`;
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + path, {
    method: opts.method || 'GET',
    headers: withCsrf(headers),
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json, setCookie: res.headers.getSetCookie?.() ?? [] };
}

function sessionCookieFrom(setCookie: string[]): string {
  const raw = setCookie.find((c) => c.startsWith('satly_session=') && !c.startsWith('satly_session=;'));
  assert.ok(raw, `expected a session cookie, got ${JSON.stringify(setCookie)}`);
  return raw!.split(';')[0];
}

async function makeUser(label: string) {
  const { getOrCreateUser } = await import('../db/users.ts');
  const uid = `test-${run}-${label}`;
  createdUids.push(uid);
  const email = `${label}.${run}@example.com`;
  const user = await getOrCreateUser({ uid, email, emailVerified: true });
  return { ...user, uid, email };
}

/** Signs in on one "device" the way the app does: a Firebase token, then POST /api/auth/session. */
async function signIn(user: { uid: string; email: string }) {
  const authTime = nextAuthTime();
  const tok = token(user.uid, user.email, authTime);
  const minted = await call('/api/auth/session', { bearer: tok, method: 'POST', body: {} });
  assert.equal(minted.status, 200, JSON.stringify(minted.json));
  return { tok, authTime, cookie: sessionCookieFrom(minted.setCookie), sessionId: minted.json.sessionId as number };
}

before(async () => {
  if (!hasDb) return;
  const { ensureSchemaColumns } = await import('../db/ensureSchema.ts');
  await ensureSchemaColumns();
  const { adminAuth } = await import('../lib/firebase-admin.ts');
  (adminAuth as unknown as { verifyIdToken: (t: string) => Promise<unknown> }).verifyIdToken = async (t: string) => {
    const decoded = tokens.get(t);
    if (!decoded) throw new Error('invalid token');
    return decoded;
  };

  const express = (await import('express')).default;
  const { requireAuth } = await import('./auth.ts');
  const authRouter = (await import('../server/routes/auth.ts')).default;
  const app = express();
  app.set('trust proxy', ['loopback']);
  app.use(express.json());
  app.use('/api/auth', authRouter);
  app.get('/api/student-area', requireAuth, (req, res) =>
    res.json({ ok: true, sessionId: (req as { dbSession?: { id: number } }).dbSession?.id ?? null })
  );
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db } = await import('../db/index.ts');
  const { users } = await import('../db/schema.ts');
  const { inArray } = await import('drizzle-orm');
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
  const { pool } = await import('../db/index.ts');
  await pool.end().catch(() => {});
});

test('logout: the signed-out token can no longer call the API or open a new session', { skip }, async () => {
  const u = await makeUser('logout-google');
  const device = await signIn(u);
  assert.equal((await call('/api/student-area', { cookie: device.cookie })).status, 200);
  assert.equal((await call('/api/student-area', { bearer: device.tok })).status, 200);

  const out = await call('/api/auth/logout', { method: 'POST', cookie: device.cookie });
  assert.equal(out.status, 200);

  const viaCookie = await call('/api/student-area', { cookie: device.cookie });
  assert.equal(viaCookie.status, 401);
  // Before the fix this returned 200: a Google sign-in without a session was accepted.
  const viaBearer = await call('/api/student-area', { bearer: device.tok });
  assert.equal(viaBearer.status, 401, JSON.stringify(viaBearer.json));
  assert.equal(viaBearer.json.code, 'SESSION_REVOKED');
  // Before the fix this minted a fresh 7-day session cookie from the leftover token.
  const remint = await call('/api/auth/session', { bearer: device.tok, method: 'POST', body: {} });
  assert.equal(remint.status, 401, JSON.stringify(remint.json));
  assert.equal(remint.json.code, 'SESSION_REVOKED');
  assert.ok(!remint.setCookie.some((c) => /^satly_session=[^;]+/.test(c)), 'no new session cookie');

  // Signing in again (a new Firebase sign-in) works as normal.
  const again = await signIn(u);
  assert.equal((await call('/api/student-area', { cookie: again.cookie })).status, 200);
  assert.equal((await call('/api/student-area', { bearer: again.tok })).status, 200);
});

test('logout with only the Bearer token (no cookie) still ends the sign-in and its session', { skip }, async () => {
  const u = await makeUser('logout-bearer');
  const device = await signIn(u);
  const out = await call('/api/auth/logout', { method: 'POST', bearer: device.tok });
  assert.equal(out.status, 200);
  assert.equal((await call('/api/student-area', { bearer: device.tok })).status, 401);
  assert.equal((await call('/api/student-area', { cookie: device.cookie })).status, 401);
  assert.equal((await call('/api/auth/session', { bearer: device.tok, method: 'POST', body: {} })).status, 401);
});

test('logout on one device leaves the user\'s other devices signed in', { skip }, async () => {
  const u = await makeUser('logout-two');
  const phone = await signIn(u);
  const laptop = await signIn(u);
  await call('/api/auth/logout', { method: 'POST', cookie: phone.cookie, bearer: phone.tok });
  assert.equal((await call('/api/student-area', { cookie: phone.cookie })).status, 401);
  assert.equal((await call('/api/student-area', { cookie: laptop.cookie })).status, 200);
  assert.equal((await call('/api/student-area', { bearer: laptop.tok })).status, 200);
  assert.equal((await call('/api/auth/session', { bearer: laptop.tok, method: 'POST', body: {} })).status, 200);
});

test('revoking a device on the Security page ends that device\'s sign-in too', { skip }, async () => {
  const u = await makeUser('revoke-device');
  const mine = await signIn(u);
  const stolen = await signIn(u);
  const r = await call(`/api/auth/sessions/${stolen.sessionId}`, { method: 'DELETE', cookie: mine.cookie });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((await call('/api/student-area', { cookie: stolen.cookie })).status, 401);
  assert.equal((await call('/api/student-area', { bearer: stolen.tok })).status, 401);
  assert.equal((await call('/api/auth/session', { bearer: stolen.tok, method: 'POST', body: {} })).status, 401);
  assert.equal((await call('/api/student-area', { cookie: mine.cookie })).status, 200);
});

test('a session refresh (rotation) does not count as signing out', { skip }, async () => {
  const u = await makeUser('rotate');
  const device = await signIn(u);
  const rotated = await call('/api/auth/session', {
    bearer: device.tok,
    cookie: device.cookie,
    method: 'POST',
    body: { forceNew: true },
  });
  assert.equal(rotated.status, 200, JSON.stringify(rotated.json));
  const newCookie = sessionCookieFrom(rotated.setCookie);
  assert.equal((await call('/api/student-area', { cookie: newCookie })).status, 200);
  assert.equal((await call('/api/student-area', { bearer: device.tok })).status, 200);
});

test('password change signs out every other device and keeps this one', { skip }, async () => {
  const u = await makeUser('pw-change');
  const here = await signIn(u);
  const other = await signIn(u);
  // Re-entering the current password starts a new Firebase sign-in on this device.
  const reauthTime = nextAuthTime();
  const reauthTok = token(u.uid, u.email, reauthTime);

  const r = await call('/api/auth/password-changed', { method: 'POST', cookie: here.cookie, bearer: reauthTok });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.signedOutOtherDevices, 1);

  // The other device is out, by cookie, by token and by re-minting.
  assert.equal((await call('/api/student-area', { cookie: other.cookie })).status, 401);
  assert.equal((await call('/api/student-area', { bearer: other.tok })).status, 401);
  assert.equal((await call('/api/auth/session', { bearer: other.tok, method: 'POST', body: {} })).status, 401);

  // This device keeps working, now bound to its new sign-in.
  assert.equal((await call('/api/student-area', { cookie: here.cookie })).status, 200);
  const bearerNow = await call('/api/student-area', { bearer: reauthTok });
  assert.equal(bearerNow.status, 200, JSON.stringify(bearerNow.json));
  assert.equal(bearerNow.json.sessionId, here.sessionId);
  // The token from before the password was re-entered is over.
  assert.equal((await call('/api/student-area', { bearer: here.tok })).status, 401);
});

test('password change needs a signed-in caller', { skip }, async () => {
  const r = await call('/api/auth/password-changed', { method: 'POST' });
  assert.equal(r.status, 401);
});
