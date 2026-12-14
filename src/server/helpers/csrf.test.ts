import assert from 'node:assert/strict';
import http from 'node:http';
import test, { after } from 'node:test';
import express from 'express';
import { csrfProtectionMiddleware } from '../middleware/serverSecurity.ts';
import { classifyRequestOrigin, decideCsrf } from './csrf.ts';

// The /api CSRF middleware, run for real in an Express app. The session cookie is SameSite=None
// on https, so these checks are what keep another site from acting as a signed-in student.

const servers: http.Server[] = [];
after(async () => {
  for (const s of servers) await new Promise<void>((r) => s.close(() => r()));
});

async function startApp() {
  const app = express();
  app.use('/api', csrfProtectionMiddleware);
  app.all('/api/*', (_req, res) => res.json({ ok: true }));
  const s = http.createServer(app);
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()));
  const port = (s.address() as { port: number }).port;
  return { base: `http://127.0.0.1:${port}`, self: `http://127.0.0.1:${port}` };
}

const SESSION = 'satly_session=' + 'a'.repeat(64);
const CSRF = 'satly_csrf=' + 'b'.repeat(48);

async function post(base: string, path: string, headers: Record<string, string>, method = 'POST') {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: method === 'GET' ? undefined : '{}' });
  const body = await r.json().catch(() => ({}));
  return { status: r.status, code: (body as { code?: string }).code };
}

test('another site cannot post to the API, signed in or not', async () => {
  const { base } = await startApp();
  for (const cookie of ['', SESSION, `${SESSION}; ${CSRF}`]) {
    const r = await post(base, '/api/account/billing/cancel', {
      Origin: 'https://evil.example',
      ...(cookie ? { Cookie: cookie } : {}),
      'X-Requested-With': 'XMLHttpRequest',
      'X-CSRF-Token': 'b'.repeat(48),
    });
    assert.equal(r.status, 403, `cookie=${cookie || 'none'}`);
    assert.equal(r.code, 'CSRF_FAILED');
  }
  // A cross-site Referer (no Origin) is refused too.
  const viaReferer = await post(base, '/api/auth/logout', { Referer: 'https://evil.example/page', Cookie: SESSION });
  assert.equal(viaReferer.status, 403);
});

test('Origin "null" (sandboxed frames, data: URLs) is refused', async () => {
  const { base } = await startApp();
  const r = await post(base, '/api/auth/login-attempt', { Origin: 'null', 'X-Requested-With': 'XMLHttpRequest' });
  assert.equal(r.status, 403);
});

test('a request with no Origin, no Referer and no X-Requested-With is refused even without a session', async () => {
  const { base } = await startApp();
  // Previously only cookie-session requests needed one of the three.
  assert.equal((await post(base, '/api/auth/login-attempt', {})).status, 403);
  assert.equal((await post(base, '/api/auth/login-attempt', { 'X-Requested-With': 'XMLHttpRequest' })).status, 200);
});

test('a cookie session must echo the CSRF token, even when the token cookie is missing', async () => {
  const { base, self } = await startApp();
  // Used to pass: the token check was skipped whenever satly_csrf was absent.
  const noTokenCookie = await post(base, '/api/account/profile', { Origin: self, Cookie: SESSION });
  assert.equal(noTokenCookie.status, 403);
  assert.equal(noTokenCookie.code, 'CSRF_FAILED');

  const missingHeader = await post(base, '/api/account/profile', { Origin: self, Cookie: `${SESSION}; ${CSRF}` });
  assert.equal(missingHeader.status, 403);

  const wrongHeader = await post(base, '/api/account/profile', {
    Origin: self,
    Cookie: `${SESSION}; ${CSRF}`,
    'X-CSRF-Token': 'c'.repeat(48),
  });
  assert.equal(wrongHeader.status, 403);

  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const good = await post(
      base,
      '/api/account/profile',
      { Origin: self, Cookie: `${SESSION}; ${CSRF}`, 'X-CSRF-Token': 'b'.repeat(48) },
      method
    );
    assert.equal(good.status, 200, method);
  }
});

test('Bearer requests from this site do not need the cookie token; reads are never blocked', async () => {
  const { base, self } = await startApp();
  const bearer = await post(base, '/api/account/profile', { Origin: self, Cookie: SESSION, Authorization: 'Bearer abc.def.ghi' });
  assert.equal(bearer.status, 200);
  const get = await fetch(base + '/api/account/me', { headers: { Origin: 'https://evil.example', Cookie: SESSION } });
  assert.equal(get.status, 200);
});

test('payment webhooks and CSP reports are exempt (they verify themselves or only log)', async () => {
  const { base } = await startApp();
  assert.equal((await post(base, '/api/webhooks/paymob', {})).status, 200);
  assert.equal((await post(base, '/api/account/billing/paymob/callback', {})).status, 200);
  assert.equal((await post(base, '/api/csp-report', { Origin: 'https://evil.example' })).status, 200);
});

test('classifyRequestOrigin and decideCsrf', () => {
  const allowed = (o: string) => o === 'https://satlyprep.com';
  const h = (headers: Record<string, string>) => ({ headers, method: 'POST' });
  assert.equal(classifyRequestOrigin(h({ origin: 'https://satlyprep.com' }), allowed), 'trusted');
  assert.equal(classifyRequestOrigin(h({ origin: 'https://satlyprep.com.evil.example' }), allowed), 'untrusted');
  assert.equal(classifyRequestOrigin(h({ referer: 'https://satlyprep.com/dashboard?x=1' }), allowed), 'trusted');
  assert.equal(classifyRequestOrigin(h({ origin: 'javascript:alert(1)' }), allowed), 'malformed');
  assert.equal(classifyRequestOrigin(h({}), allowed), 'absent');
  // Origin wins over a same-site Referer.
  assert.equal(
    classifyRequestOrigin(h({ origin: 'https://evil.example', referer: 'https://satlyprep.com/' }), allowed),
    'untrusted'
  );
  assert.deepEqual(decideCsrf({ headers: {}, method: 'GET' }, allowed), { ok: true });
  const d = decideCsrf(h({ origin: 'https://satlyprep.com', cookie: SESSION }), allowed);
  assert.equal(d.ok, false);
  assert.equal(d.ok === false && d.reason, 'missing_or_wrong_token');
});
