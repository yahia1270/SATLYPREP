/**
 * Top web attacks, tried against SatlyPrep (Dec 15 2026 attack run).
 *
 * The app is assembled here the way server.ts assembles it (security headers, CORS, CSRF, global
 * rate limit, JSON parser, firewall, hidden-tab guard, real routers, JSON 404, error handler, and
 * the production frontend), then attacked. Each test names the attack it tries.
 *
 * Static checks always run. Live attacks need a DISPOSABLE Postgres in DATABASE_URL (as in CI);
 * they create their own throw-away users and delete them afterwards.
 *
 * Covered elsewhere and not repeated here: SQL injection (sqlInjection.db.test.ts), Paymob
 * webhook forgery and replay in depth (services/paymob*.test.ts), sign-in bypass through Firebase
 * (routes/auth.login.test.ts), logout and token reuse (middleware/auth.logout.test.ts), exam
 * answer leaks (routes/examLeak.test.ts), framing in a real browser
 * (middleware/securityHeaders.test.ts).
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { withCsrf } from './testing/csrf.ts';
import { rateLimitIpKey } from './middleware/rateLimit.ts';

// ------------------------------------------------------------------ static checks (always run)

function walk(dir: string, exts = /\.(ts|tsx|mjs|js)$/): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === 'node_modules' ? [] : walk(p, exts);
    return exts.test(d.name) && !/\.test\.ts$/.test(d.name) ? [p] : [];
  });
}
const rel = (f: string) => f.split(path.sep).join('/');

test('XSS (static): raw HTML only ever comes from KaTeX with trust off', () => {
  const offenders: string[] = [];
  for (const file of walk('src')) {
    const text = fs.readFileSync(file, 'utf8');
    if (/trust\s*:\s*(true|\(|[a-z])/i.test(text) && /katex/i.test(text)) offenders.push(`${rel(file)}: KaTeX trust enabled`);
    if (text.includes('dangerouslySetInnerHTML') && !/katex\.renderToString\(/.test(text)) {
      offenders.push(`${rel(file)}: dangerouslySetInnerHTML without KaTeX`);
    }
    for (const m of text.matchAll(/\.innerHTML\s*=\s*([^;\n]+)/g)) {
      const rhs = m[1].trim();
      const ok = rhs === "''" || rhs === '""' || (rel(file) === 'src/components/calculator/MathRow.tsx' && rhs === 'rendered');
      if (!ok) offenders.push(`${rel(file)}: innerHTML = ${rhs}`);
    }
    if (/\bv-html\b|insertAdjacentHTML|document\.write\(/.test(text)) offenders.push(`${rel(file)}: raw HTML sink`);
  }
  assert.deepEqual(offenders, []);
});

test('SSRF (static): the server only fetches fixed or configured addresses', () => {
  // Every server file that calls fetch(), and why its URL is not attacker-controlled.
  const ALLOWED: Record<string, string> = {
    'src/server/services/paymob.ts': 'PAYMOB_BASE_URL (env) + fixed paths',
    'src/server/services/email.ts': 'Resend/SendGrid constants; EMAIL_WEBHOOK_URL (env, https, private hosts refused)',
    'src/server/services/sms.ts': 'SMS provider URL from env',
    'src/server/services/exchangeRates.ts': 'constant SOURCE_URL',
  };
  const files = [...walk('src/server'), ...walk('src/db'), ...walk('src/middleware'), 'server.ts'];
  const found: string[] = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    if (/(?<![.\w])fetch\(/.test(text)) found.push(rel(file));
    assert.doesNotMatch(text, /fetch\(\s*(?:String\()?req\./, `${rel(file)} fetches a request-supplied URL`);
  }
  assert.deepEqual(found.filter((f) => !ALLOWED[f]), [], 'new server-side fetch(): review it for SSRF, then allowlist it');
});

test('Command injection / code injection (static): no shell, eval or dynamic code at runtime', () => {
  const files = [...walk('src/server'), ...walk('src/db'), ...walk('src/middleware'), ...walk('src/lib'), 'server.ts'];
  const hits: string[] = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    if (/from ['"](?:node:)?child_process['"]|require\(['"](?:node:)?child_process/.test(text)) hits.push(`${rel(file)}: child_process`);
    if (/(?<![.\w])eval\(|new Function\(|\bvm\.run/.test(text)) hits.push(`${rel(file)}: eval`);
  }
  assert.deepEqual(hits, []);
});

test('NoSQL (Firebase): Firestore and Storage rules deny every client read and write', () => {
  for (const f of ['firestore.rules', 'storage.rules']) {
    const text = fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '');
    const allows = [...text.matchAll(/allow\s+[^;]+;/g)].map((m) => m[0].replace(/\s+/g, ' '));
    assert.ok(allows.length > 0, `${f}: no rules`);
    for (const a of allows) assert.match(a, /if false;$/, `${f}: ${a}`);
  }
});

test('Rate-limit bypass: IPv6 clients are counted per /64, IPv4 per address', () => {
  assert.equal(rateLimitIpKey('2001:db8:1:2::1'), '2001:db8:1:2::/64');
  assert.equal(rateLimitIpKey('2001:0db8:0001:0002:ffff:eeee:dddd:cccc'), '2001:db8:1:2::/64');
  assert.equal(rateLimitIpKey('2001:db8::5'), '2001:db8:0:0::/64');
  assert.equal(rateLimitIpKey('64:ff9b::192.0.2.1'), '64:ff9b:0:0::/64');
  assert.equal(rateLimitIpKey('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(rateLimitIpKey('203.0.113.9'), '203.0.113.9');
  assert.equal(rateLimitIpKey('not-an-ip'), 'unknown');
});

// ------------------------------------------------------------------ app under attack

const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(3).toString('hex');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const EVIL = 'https://evil.example';
const tokens = new Map<string, Record<string, unknown>>();
const createdUids: string[] = [];
const tmpDirs: string[] = [];
let base = '';
let port = 0;
let server: http.Server | null = null;

async function mods() {
  const { db } = await import('../db/index.ts');
  const schema = await import('../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function makeUser(
  label: string,
  opts: { emailVerified?: boolean; role?: string; ip?: string; emailLoginVerified?: boolean } = {}
) {
  const { getOrCreateUser } = await import('../db/users.ts');
  const { createDbSession } = await import('./helpers/sessions.ts');
  const { db, users, eq } = await mods();
  const uid = `atk-${run}-${label}`;
  createdUids.push(uid);
  const u = await getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: opts.emailVerified ?? true });
  if (opts.role) await db.update(users).set({ role: opts.role }).where(eq(users.id, u.id));
  const { rawToken, session } = await createDbSession({
    userId: u.id,
    userAgent: UA,
    ipAddress: opts.ip ?? '198.51.100.1',
    emailLoginVerified: opts.emailLoginVerified ?? true,
  });
  return { user: u, sessionId: session.id, cookie: `satly_session=${rawToken}` };
}

interface CallOpts {
  method?: string;
  cookie?: string;
  body?: unknown;
  headers?: Record<string, string>;
  ip?: string;
  csrf?: boolean; // default true: behave like the real app
  xrw?: boolean; // default true
}

async function call(urlPath: string, o: CallOpts = {}) {
  let headers: Record<string, string> = { 'User-Agent': UA, 'X-Forwarded-For': o.ip ?? '198.51.100.1' };
  if (o.xrw !== false) headers['X-Requested-With'] = 'XMLHttpRequest';
  if (o.cookie) headers.Cookie = o.cookie;
  if (o.body !== undefined) headers['Content-Type'] = 'application/json';
  if (o.csrf !== false) headers = withCsrf(headers);
  Object.assign(headers, o.headers ?? {});
  const res = await fetch(base + urlPath, {
    method: o.method || (o.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: o.body === undefined ? undefined : typeof o.body === 'string' ? o.body : JSON.stringify(o.body),
    redirect: 'manual',
  });
  const text = await res.text();
  let json: Record<string, any> = {};
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text, headers: res.headers };
}

/** Raw request: the path is sent byte for byte (fetch would normalise "\" and "..") */
function raw(rawPath: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: rawPath, method: 'GET', headers: { 'User-Agent': UA, ...headers } },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

before(async () => {
  if (!hasDb) return;
  process.env.PAYMOB_HMAC_SECRET = process.env.PAYMOB_HMAC_SECRET || `test-hmac-${run}`;
  for (const k of ['RESEND_API_KEY', 'SENDGRID_API_KEY', 'SMTP_HOST', 'SMTP_USER', 'EMAIL_WEBHOOK_URL',
    'TURNSTILE_SECRET_KEY', 'VITE_TURNSTILE_SITE_KEY', 'TURNSTILE_SITE_KEY', 'FRAME_ANCESTORS', 'APP_URL',
    'CORS_ALLOWED_ORIGIN']) delete process.env[k];

  const { ensureSeeded } = await import('../db/seed.ts');
  await ensureSeeded();
  const { initTwoFactorKey } = await import('./helpers/totp.ts');
  await initTwoFactorKey();

  // Firebase ID tokens: only tokens this test issued are "valid"; anything else is a forgery.
  const { adminAuth } = await import('../lib/firebase-admin.ts');
  (adminAuth as unknown as { verifyIdToken: (t: string) => Promise<unknown> }).verifyIdToken = async (t: string) => {
    const d = tokens.get(t);
    if (!d) throw new Error('invalid token');
    return d;
  };

  const express = (await import('express')).default;
  const sec = await import('./middleware/serverSecurity.ts');
  const { createCspReportRouter } = await import('./middleware/contentSecurityPolicy.ts');
  const { createHiddenTabGuard } = await import('./middleware/hiddenTabGuard.ts');
  const { getHiddenTabs } = await import('./helpers/uiSettings.ts');
  const { mountProductionFrontend } = await import('./frontend.ts');

  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'satly-atk-dist-'));
  tmpDirs.push(dist);
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.mkdirSync(path.join(dist, 'diagrams'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
  fs.writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log(1)');
  fs.writeFileSync(path.join(dist, '.env'), `SECRET=${run}`);
  fs.writeFileSync(path.join(path.dirname(dist), `outside-${run}.txt`), `OUTSIDE-${run}`);
  tmpDirs.push(path.join(path.dirname(dist), `outside-${run}.txt`));

  const app = express();
  app.disable('x-powered-by');
  // Like production: only the platform proxy (here: loopback) is trusted, so the client address
  // is the LAST X-Forwarded-For entry and anything a client writes before it is ignored.
  app.set('trust proxy', ['loopback']);
  app.use(sec.enforceHttpsInProduction);
  app.use(sec.securityHeadersMiddleware);
  app.use('/api', sec.apiNoStoreMiddleware);
  app.use('/api', sec.corsPolicyMiddleware);
  app.use('/api', sec.csrfProtectionMiddleware);
  app.use('/api', (req, res, next) => (req.path === '/webhooks/paymob' ? next() : sec.globalApiDdosLimiter(req, res, next)));
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', sec.wafGuardMiddleware);
  app.use(createCspReportRouter());
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/__boom', () => {
    throw new Error(`internal detail ${run} at /srv/app/secret.ts`);
  });
  app.use('/api', createHiddenTabGuard({ getHiddenTabs }));
  app.use('/api/auth', (await import('./routes/auth.ts')).default);
  app.use('/api/question-bank', (await import('./routes/questionBank.ts')).default);
  app.use('/api/admin', (await import('./routes/admin.ts')).default);
  app.use('/api/account', (await import('./routes/account.ts')).default);
  app.use('/api/payments', (await import('./routes/payments.ts')).default);
  app.use('/api/webhooks', (await import('./routes/webhooks.ts')).default);
  app.use('/api/vocab', (await import('./routes/vocab.ts')).default);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
  app.use('/api', sec.apiErrorHandler);
  mountProductionFrontend(app, dist);

  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  port = (server.address() as { port: number }).port;
  base = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
  if (!hasDb) return;
  const { db, users, inArray } = await mods();
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
  const { pool } = await import('../db/index.ts');
  await pool.end().catch(() => {});
});

// 1. Broken access control (IDOR + admin functions)

test('#1 Broken access control: one student cannot read or change another student\'s data (IDOR)', { skip }, async () => {
  const { db, payments, userSessions, vocabCollections, eq } = await mods();
  const a = await makeUser('idor-a');
  const b = await makeUser('idor-b');

  const made = await call('/api/vocab/collections', { cookie: a.cookie, body: { name: `mine-${run}` } });
  assert.equal(made.status, 201, made.text);
  const colId = made.json.collection?.id ?? made.json.id;
  assert.ok(colId, made.text);
  for (const [method, body] of [['PATCH', { name: 'stolen' }], ['DELETE', undefined]] as const) {
    const r = await call(`/api/vocab/collections/${colId}`, { method, cookie: b.cookie, body });
    assert.equal(r.status, 404, `${method} another user's collection -> ${r.status}`);
  }
  const [col] = await db.select().from(vocabCollections).where(eq(vocabCollections.id, colId));
  assert.equal(col?.name, `mine-${run}`, 'collection untouched');

  const [pay] = await db
    .insert(payments)
    .values({ userId: a.user.id, amountCents: 100, description: `atk ${run}`, planId: '1m', status: 'failed' })
    .returning({ id: payments.id });
  assert.equal((await call(`/api/payments/${pay.id}/status`, { cookie: b.cookie })).status, 404);
  const rec = await call(`/api/payments/${pay.id}/reconcile`, { method: 'POST', cookie: b.cookie, body: {} });
  assert.ok(rec.status === 403 || rec.status === 404, `reconcile another user's payment -> ${rec.status}`);

  const kill = await call(`/api/auth/sessions/${a.sessionId}`, { method: 'DELETE', cookie: b.cookie });
  assert.equal(kill.status, 404, 'B cannot sign A out');
  const [sess] = await db.select().from(userSessions).where(eq(userSessions.id, a.sessionId));
  assert.equal(sess.revokedAt, null);
  await db.delete(payments).where(eq(payments.id, pay.id));
});

test('#1 Broken access control: students and half-set-up admins cannot use admin functions', { skip }, async () => {
  const s = await makeUser('fn-student');
  for (const p of ['/api/admin/overview', '/api/admin/users', '/api/vocab/admin/words', '/api/admin/student-grades']) {
    const r = await call(p, { cookie: s.cookie });
    assert.equal(r.status, 403, `${p} -> ${r.status}`);
  }
  const upload = await call('/api/admin/student-grades', {
    cookie: s.cookie,
    body: { imageDataUrl: `data:image/png;base64,${'A'.repeat(60)}`, privacyConfirmed: true },
  });
  assert.equal(upload.status, 403, 'file upload is admin-only');

  // Role admin in the database, but no 2FA and no access code on this session.
  const half = await makeUser('fn-admin', { role: 'admin' });
  const r = await call('/api/admin/overview', { cookie: half.cookie });
  assert.equal(r.status, 403);
  assert.equal(r.json.code, 'ADMIN_2FA_REQUIRED');
});

// 2. Cross-site scripting

test('#2 XSS (reflected): payloads in URLs come back as JSON text or are blocked, never as HTML', { skip }, async () => {
  const payloads = ['<svg onload=alert(1)>', '"><img src=x onerror=alert(1)>', '<script>alert(1)</script>', 'javascript:alert(1)'];
  for (const p of payloads) {
    for (const url of [`/api/vocab/words?search=${encodeURIComponent(p)}`, `/api/nope/${encodeURIComponent(p)}`]) {
      const r = await call(url);
      const type = r.headers.get('content-type') || '';
      assert.match(type, /application\/json/, `${url} -> ${type}`);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    }
    const page = await raw(`/${encodeURIComponent(p)}`);
    assert.ok(!page.body.includes(p), 'page does not echo the payload');
  }
});

test('#2 XSS (stored): script in a profile field is stored as plain text and the page CSP blocks inline script', { skip }, async () => {
  const s = await makeUser('xss-store');
  const goal = '<img src=x onerror=alert(1)>';
  const r = await call('/api/account/me', { method: 'PATCH', cookie: s.cookie, body: { studyGoal: goal } });
  assert.equal(r.status, 200, r.text);
  assert.match(r.headers.get('content-type') || '', /application\/json/);
  assert.equal(r.json.user.studyGoal, goal, 'kept as data; React prints it as text');
  const page = await raw('/');
  const csp = String(page.headers['content-security-policy'] || '');
  const scriptSrc = /script-src([^;]*)/.exec(csp)?.[1] ?? '';
  assert.ok(scriptSrc.length > 0, 'script-src present');
  assert.doesNotMatch(scriptSrc, /'unsafe-inline'|\s\*(\s|$)/);
});

// 3. Credential stuffing / brute force, and 15. rate-limit bypass

test('#3 Brute force: 5 failed sign-ins lock that email, even when the attacker forges X-Forwarded-For', { skip }, async () => {
  const email = `victim.${run}@example.com`;
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) {
    // The attacker writes a new fake address first; the platform appends the real one last.
    const r = await call('/api/auth/login-attempt', {
      body: { email, action: 'failure' },
      headers: { 'X-Forwarded-For': `10.${i}.0.1, 203.0.113.50` },
    });
    statuses.push(r.status);
  }
  assert.deepEqual(statuses.slice(0, 5), [200, 200, 200, 200, 200]);
  assert.equal(statuses[5], 429, `forged XFF reset the counter: ${statuses}`);
  const check = await call('/api/auth/login-attempt', {
    body: { email, action: 'check' },
    headers: { 'X-Forwarded-For': '203.0.113.50' },
  });
  assert.equal(check.status, 429, 'no sign-in ticket while locked');
});

test('#15 Rate-limit bypass: rotating IPv6 addresses inside one /64 does not reset the counter', { skip }, async () => {
  const email = `v6victim.${run}@example.com`;
  const statuses: number[] = [];
  for (let i = 1; i <= 7; i++) {
    const r = await call('/api/auth/login-attempt', { body: { email, action: 'failure' }, ip: `2001:db8:77:${run.slice(0, 4)}::${i.toString(16)}` });
    statuses.push(r.status);
  }
  assert.equal(statuses[5], 429, `each IPv6 address got its own budget: ${statuses}`);
  const other = await call('/api/auth/login-attempt', { body: { email, action: 'failure' }, ip: '2001:db8:78::1' });
  assert.equal(other.status, 200, 'a different network is counted separately');
});

test('#20 2FA brute force: guessing an admin authenticator code from many addresses hits a per-account cap', { skip }, async () => {
  const { db, users, eq } = await mods();
  const { encryptTotpSecret, generateTotpSecret, verifyTotpCode } = await import('./helpers/totp.ts');
  const { TWO_FACTOR_PER_ACCOUNT_PER_HOUR } = await import('./routes/auth.ts');
  const secret = generateTotpSecret();
  // Admin sessions are bound to the sign-in network (/16), so the attacker rotates inside it.
  const adm = await makeUser('totp-admin', { role: 'admin', ip: '198.51.100.1' });
  await db
    .update(users)
    .set({ twoFactorEnabled: true, twoFactorSecretEnc: encryptTotpSecret(secret), twoFactorBackupHashesJson: [] })
    .where(eq(users.id, adm.user.id));
  const wrong = ['000000', '111111', '222222'].find((c) => !verifyTotpCode(secret, c))!;

  const statuses: number[] = [];
  for (let i = 0; i < TWO_FACTOR_PER_ACCOUNT_PER_HOUR + 3; i++) {
    const r = await call('/api/auth/2fa/verify', {
      cookie: adm.cookie,
      body: { code: wrong },
      ip: `198.51.${Math.floor(i / 200) + 101}.${(i % 200) + 1}`, // new address every guess
    });
    statuses.push(r.status);
  }
  assert.ok(statuses.slice(0, TWO_FACTOR_PER_ACCOUNT_PER_HOUR).every((s) => s === 400), `${statuses}`);
  assert.equal(statuses[TWO_FACTOR_PER_ACCOUNT_PER_HOUR], 429, `no account-wide cap: ${statuses}`);
});

// 5. Security misconfiguration, 9. sensitive data exposure, 18. clickjacking

test('#5/#18 Misconfiguration and clickjacking: security headers on pages and API, no framework banner', { skip }, async () => {
  for (const p of ['/', '/api/health']) {
    const r = await raw(p, { 'X-Forwarded-Proto': 'https' });
    const h = r.headers;
    assert.equal(h['x-powered-by'], undefined, `${p} leaks X-Powered-By`);
    assert.equal(h['x-content-type-options'], 'nosniff');
    assert.equal(h['x-frame-options'], 'SAMEORIGIN', `${p}: framing`);
    assert.match(String(h['content-security-policy']), /frame-ancestors 'self'(;|$)/);
    assert.match(String(h['strict-transport-security']), /max-age=\d{7,}/);
    assert.ok(h['referrer-policy'], 'Referrer-Policy');
  }
});

test('#9 Sensitive data exposure: errors hide internals and the account API hides secrets', { skip }, async () => {
  const boom = await call('/api/__boom');
  assert.equal(boom.status, 500);
  assert.ok(!boom.text.includes(run) && !/secret\.ts|at \//.test(boom.text), 'no message or stack trace');
  const unknown = await call('/api/definitely-not-here');
  assert.equal(unknown.status, 404);

  const { db, users, eq } = await mods();
  const s = await makeUser('leak');
  await db.update(users).set({ twoFactorSecretEnc: 'enc-secret', twoFactorBackupHashesJson: ['h1'] }).where(eq(users.id, s.user.id));
  const me = await call('/api/account/me', { cookie: s.cookie });
  assert.equal(me.status, 200, me.text);
  assert.doesNotMatch(me.text, /enc-secret|twoFactorSecretEnc|BackupHashes|tokenHash/);
});

// 7. CSRF and 13. CORS

test('#7 CSRF: a forged cross-site request cannot act as a signed-in student', { skip }, async () => {
  const s = await makeUser('csrf');
  const body = { name: `csrf-${run}` };
  const cases: Array<[string, CallOpts]> = [
    ['other site Origin', { headers: { Origin: EVIL } }],
    ['other site Referer', { headers: { Referer: `${EVIL}/page` }, xrw: false }],
    ['sandboxed frame (Origin: null)', { headers: { Origin: 'null' } }],
    ['no token', { csrf: false }],
    ['wrong token', { headers: { 'X-CSRF-Token': 'x'.repeat(40) } }],
    ['plain HTML form (no headers)', { csrf: false, xrw: false }],
    ['junk Bearer next to the cookie, other site', { headers: { Origin: EVIL, Authorization: 'Bearer junk' } }],
  ];
  for (const [label, o] of cases) {
    const r = await call('/api/vocab/collections', { cookie: s.cookie, body, ...o });
    assert.equal(r.status, 403, `${label} -> ${r.status} ${r.text}`);
  }
  const ok = await call('/api/vocab/collections', { cookie: s.cookie, body });
  assert.equal(ok.status, 201, 'the real app still works');
});

test('#13 CORS: other sites get no permission to read API responses with cookies', { skip }, async () => {
  const pre = await call('/api/account/me', {
    method: 'OPTIONS',
    headers: { Origin: EVIL, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'x-csrf-token' },
  });
  assert.equal(pre.status, 403);
  assert.equal(pre.headers.get('access-control-allow-origin'), null);
  for (const origin of [EVIL, 'null', `http://127.0.0.1:${port}.evil.example`]) {
    const r = await call('/api/health', { headers: { Origin: origin } });
    assert.equal(r.headers.get('access-control-allow-origin'), null, origin);
  }
  const same = await call('/api/health', { headers: { Origin: base } });
  assert.equal(same.headers.get('access-control-allow-origin'), base);
});

// 8. Session and token tampering

test('#8 Session attacks: forged, guessed and revoked credentials are refused', { skip }, async () => {
  const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const claims = Buffer.from(JSON.stringify({ sub: 'x', user_id: 'x', email: 'a@b.c', role: 'admin' })).toString('base64url');
  const attempts: CallOpts[] = [
    { cookie: `satly_session=${crypto.randomBytes(32).toString('hex')}` },
    { cookie: 'satly_session=short' },
    { headers: { Authorization: `Bearer ${none}.${claims}.` } },
    { headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.e30.ZRrHA1JJJW8opsbCGfG_HACGpVUMN_a9IV7pAx_Zmeo' } },
  ];
  for (const o of attempts) {
    const r = await call('/api/account/me', o);
    assert.equal(r.status, 401, `${JSON.stringify(o)} -> ${r.status}`);
  }
  const { revokeSingleSession } = await import('./helpers/sessions.ts');
  const s = await makeUser('revoked');
  assert.equal((await call('/api/account/me', { cookie: s.cookie })).status, 200);
  await revokeSingleSession(s.sessionId, s.user.id);
  assert.equal((await call('/api/account/me', { cookie: s.cookie })).status, 401);
});

// 10. Mass assignment

test('#10 Mass assignment: extra fields cannot make a student admin, verified or Premium', { skip }, async () => {
  const { db, users, subscriptions, eq } = await mods();
  const s = await makeUser('mass', { emailVerified: false });
  const r = await call('/api/account/me', {
    method: 'PATCH',
    cookie: s.cookie,
    body: {
      studyGoal: 'Score 1500 on the SAT',
      role: 'admin',
      emailVerified: true,
      twoFactorEnabled: true,
      isBanned: false,
      sessionInvalidatedBefore: null,
      subscription: { plan: 'premium', status: 'active' },
      id: 1,
      uid: 'someone-else',
    },
  });
  assert.equal(r.status, 200, r.text);
  const [u] = await db.select().from(users).where(eq(users.id, s.user.id));
  assert.equal(u.role, 'student');
  assert.equal(u.emailVerified, false);
  assert.equal(u.twoFactorEnabled, false);
  assert.equal(u.uid, `atk-${run}-mass`);
  const subs = await db.select().from(subscriptions).where(eq(subscriptions.userId, s.user.id));
  assert.ok(subs.every((x) => x.plan !== 'premium' || x.status !== 'active'), 'no Premium granted');
});

// 11. Business logic (payments, discounts, referrals)

test('#11 Business logic: own referral code, made-up plans and unverified checkout are refused', { skip }, async () => {
  const s = await makeUser('biz');
  const gen = await call('/api/account/referrals/generate', { cookie: s.cookie, body: {} });
  assert.equal(gen.status, 200, gen.text);
  const code = gen.json.activeCode?.code ?? gen.json.activeCode;
  const self = await call('/api/account/referrals/claim', { cookie: s.cookie, body: { code } });
  assert.equal(self.status, 400, `self-referral -> ${self.status} ${self.text}`);

  for (const planKey of ['0m', '-1m', '999m', 'exam:2099-01-01', "1m' OR '1'='1"]) {
    const r = await call('/api/account/billing/validate-discount', { cookie: s.cookie, body: { code: 'ANYCODE', planKey } });
    assert.ok(r.status === 400 || r.status === 404, `plan ${planKey} -> ${r.status}`);
    assert.equal(r.json.pricing, undefined);
  }

  const unverified = await makeUser('biz-unverified', { emailVerified: false });
  const pay = await call('/api/payments/create', { cookie: unverified.cookie, body: { planId: '1m', amountCents: 1 } });
  assert.equal(pay.status, 403);
  assert.equal(pay.json.code, 'EMAIL_NOT_VERIFIED');
});

// 14. Path traversal and 16b. open redirect

test('#14 Path traversal: encoded ../ tricks never read files outside the site folder or dotfiles', { skip }, async () => {
  const paths = [
    `/../outside-${run}.txt`,
    `/..%2foutside-${run}.txt`,
    `/%2e%2e/outside-${run}.txt`,
    `/%2e%2e%2foutside-${run}.txt`,
    `/assets/..%2f..%2foutside-${run}.txt`,
    `/assets/%252e%252e/%252e%252e/outside-${run}.txt`,
    `/..\\outside-${run}.txt`,
    '/.env',
    '/assets/../.env',
    '/%2eenv',
    '/assets/..%5c.env',
    '/api/..%2f..%2fpackage.json',
    '/api/question-bank/diagrams/..%2f..%2f..%2fetc%2fpasswd',
  ];
  for (const p of paths) {
    const r = await raw(p);
    assert.ok(!r.body.includes(`OUTSIDE-${run}`) && !r.body.includes(`SECRET=${run}`), `${p} leaked a file`);
    assert.ok(!/"dependencies"|root:x:0:0/.test(r.body), `${p} leaked a server file`);
  }
});

test('#16 Open redirect: crafted paths never send the browser to another site', { skip }, async () => {
  for (const p of ['//evil.example/', '//evil.example/%2e%2e', '/\\evil.example', '/%2fevil.example', '/assets', '//evil.example/assets', '/subscribe', '/%5Cevil.example/']) {
    const r = await raw(p);
    const loc = r.headers.location;
    if (!loc) continue;
    assert.ok(loc.startsWith('/') && !loc.startsWith('//') && !loc.startsWith('/\\'), `${p} -> Location: ${loc}`);
  }
  const back = await call('/api/account/billing/paymob/response?redirect=https://evil.example&next=//evil.example');
  const loc = back.headers.get('location');
  if (loc) assert.ok(loc.startsWith('/') && !loc.startsWith('//'), `payment return -> ${loc}`);
});

// 17. Webhook forgery, 19. prototype pollution

test('#17 Webhook forgery: unsigned or wrongly signed Paymob callbacks change nothing', { skip }, async () => {
  const obj = { id: 1, amount_cents: 100, currency: 'EGP', success: true, order: { id: 1 }, integration_id: 1 };
  for (const [label, url, body] of [
    ['no signature', '/api/webhooks/paymob', { obj }],
    ['made-up signature', `/api/webhooks/paymob?hmac=${'a'.repeat(128)}`, { obj }],
    ['signature in body', '/api/webhooks/paymob', { obj, hmac: 'b'.repeat(128) }],
    ['subscription event, no signature', '/api/webhooks/paymob', { trigger_type: 'Successful Transaction', subscription_data: { id: 5 } }],
  ] as const) {
    const r = await call(url, { body, csrf: false, xrw: false });
    assert.ok(r.status === 403 || r.status === 401 || r.status === 400, `${label} -> ${r.status} ${r.text}`);
  }
});

test('#19 Prototype pollution: __proto__ / constructor keys in JSON are refused and pollute nothing', { skip }, async () => {
  const s = await makeUser('proto');
  for (const body of [
    '{"__proto__":{"isAdmin":true},"name":"p"}',
    '{"constructor":{"prototype":{"isAdmin":true}},"name":"p"}',
    '{"name":"p","nested":{"__proto__":{"role":"admin"}}}',
  ]) {
    const r = await call('/api/vocab/collections', { cookie: s.cookie, body });
    assert.equal(r.status, 400, `${body} -> ${r.status}`);
    assert.equal(r.json.code, 'WAF_BLOCKED');
  }
  const q = await call('/api/vocab/words?__proto__[role]=admin&constructor[prototype][x]=1');
  assert.ok(q.status < 500, `query pollution -> ${q.status}`);
  assert.equal(({} as Record<string, unknown>).isAdmin, undefined);
  assert.equal(({} as Record<string, unknown>).role, undefined);
});

// ------------------------------------------------------------------ full sweep (round 2)

test('CSV formula injection (static): survey answers that start with = + @ are neutralised on export', async () => {
  const { CSV_FORMULA_PATTERN, neutralizeCsvFormula } = await import('../lib/csvSafety.ts');
  for (const evil of ['=HYPERLINK("https://evil.example","x")', '+1+cmd|calc', '@SUM(A1)', '\t=1', '-2+3+cmd|x']) {
    assert.ok(CSV_FORMULA_PATTERN.test(evil), evil);
    assert.equal(neutralizeCsvFormula(evil), `'${evil}`);
  }
  for (const ok of ['Ali', '-5', '-0.5', '42', 'I like math = fun']) assert.equal(neutralizeCsvFormula(ok), ok);
  const survey = fs.readFileSync(path.join(process.cwd(), 'src/components/AdminSurveysTab.tsx'), 'utf8');
  assert.match(survey, /Papa\.unparse\(rows, \{ escapeFormulae: CSV_FORMULA_PATTERN \}\)/);
});

test('Race on the emailed sign-in code: 30 parallel guesses from 30 networks get at most 5 tries', { skip }, async () => {
  const { db, emailLoginChallenges, eq } = await mods();
  const { hashOtpCode } = await import('./helpers/otp.ts');
  const v = await makeUser('otprace', { emailLoginVerified: false });
  const [ch] = await db
    .insert(emailLoginChallenges)
    .values({
      userId: v.user.id,
      sessionId: v.sessionId,
      otpHash: hashOtpCode('246810'),
      expiresAt: new Date(Date.now() + 10 * 60_000),
    })
    .returning();
  const guesses = Array.from({ length: 30 }, (_, i) =>
    call('/api/auth/email-login/verify', {
      cookie: v.cookie,
      body: { code: String(100000 + i) },
      ip: `203.0.113.${10 + i}`,
    })
  );
  const results = await Promise.all(guesses);
  const checked = results.filter((r) => r.status === 400).length;
  assert.ok(checked <= 5, `only 5 wrong codes may be checked, got ${checked}`);
  assert.ok(results.every((r) => [400, 429].includes(r.status)), JSON.stringify(results.map((r) => r.status)));
  const [after] = await db.select().from(emailLoginChallenges).where(eq(emailLoginChallenges.id, ch.id));
  assert.ok(after.attempts <= 5, `attempts ${after.attempts}`);
  // The real code no longer works once the 5 tries are used up (even with the network limits reset).
  const { clearRateLimit } = await import('./middleware/rateLimit.ts');
  await clearRateLimit('auth-email-login-verify-account', `user:${v.user.id}`);
  const right = await call('/api/auth/email-login/verify', { cookie: v.cookie, body: { code: '246810' }, ip: '203.0.113.200' });
  assert.equal(right.status, 429);
  assert.equal(after.consumedAt, null);
});

test('Sign-in method abuse: tokens from methods the app does not offer cannot create accounts', { skip }, async () => {
  const now = Math.floor(Date.now() / 1000);
  const mint = (uid: string, email: string | undefined, provider: string) => {
    createdUids.push(uid);
    const t = `tok-${uid}`;
    tokens.set(t, { uid, email, email_verified: Boolean(email), auth_time: now, iat: now, exp: now + 3600, firebase: { sign_in_provider: provider } });
    return { Authorization: `Bearer ${t}` };
  };
  const anon = await call('/api/account/me', { headers: mint(`atk-${run}-anon`, undefined, 'anonymous') });
  assert.equal(anon.status, 403);
  assert.equal(anon.json.code, 'SIGN_IN_METHOD_NOT_ALLOWED');
  const phone = await call('/api/auth/session', { headers: mint(`atk-${run}-phone`, undefined, 'phone'), body: {} });
  assert.equal(phone.status, 403);
  assert.equal(phone.json.code, 'SIGN_IN_METHOD_NOT_ALLOWED');
  // A bare bearer token on a throwaway domain gets the same refusal as the sign-in route.
  const throwaway = await call('/api/account/me', { headers: mint(`atk-${run}-tmp`, `x.${run}@mailinator.com`, 'google.com') });
  assert.equal(throwaway.status, 403);
  assert.equal(throwaway.json.code, 'DISPOSABLE_EMAIL_NOT_ALLOWED');
  // Normal Google sign-ins still work.
  const google = await call('/api/account/me', { headers: mint(`atk-${run}-gog`, `gog.${run}@example.com`, 'google.com') });
  assert.equal(google.status, 200, google.text);
  const { db, users, eq } = await mods();
  const made = await db.select({ id: users.id }).from(users).where(eq(users.uid, `atk-${run}-anon`));
  assert.equal(made.length, 0);
});

test('Cache attacks: personal API answers tell browsers and proxies not to keep a copy', { skip }, async () => {
  const s = await makeUser('cache');
  const me = await call('/api/account/me', { cookie: s.cookie });
  assert.equal(me.status, 200);
  assert.equal(me.headers.get('cache-control'), 'no-store');
  const missing = await call('/api/nope');
  assert.equal(missing.headers.get('cache-control'), 'no-store');
  const counts = await call('/api/question-bank/difficulty-counts');
  if (counts.status === 200) assert.equal(counts.headers.get('cache-control'), 'public, max-age=300');
});
