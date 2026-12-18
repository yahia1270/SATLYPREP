import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { REDACTED, redactSecretParamsInText, redactUrlForLog } from './logRedaction.ts';

// Payment providers can send signatures in the query string (Paymob did, and old log rows still
// hold such URLs). Nothing the server writes to its logs (console lines or security_audit_logs)
// may contain them.

const SIG = 'ab12'.repeat(32); // 128 hex chars, the shape of a Paymob SHA-512 HMAC

// ---------------------------------------------------------------------------------------------
// Pure helpers (no database)
// ---------------------------------------------------------------------------------------------

test('redactUrlForLog removes the Paymob signature from webhook and redirect URLs', () => {
  assert.equal(
    redactUrlForLog(`/api/webhooks/paymob?hmac=${SIG}`),
    `/api/webhooks/paymob?hmac=${REDACTED}`
  );
  const redirect =
    `/api/account/billing/paymob/response?id=123&pending=false&success=true&amount_cents=49900` +
    `&source_data.pan=2346&order=987&hmac=${SIG}&merchant_order_id=satlyd-1-30-1`;
  const out = redactUrlForLog(redirect);
  assert.ok(!out.includes(SIG));
  assert.ok(out.includes(`hmac=${REDACTED}`));
  // Useful, non-secret values stay for investigations.
  assert.ok(out.startsWith('/api/account/billing/paymob/response?id=123&pending=false&success=true'));
  assert.ok(out.includes('merchant_order_id=satlyd-1-30-1'));
  assert.ok(out.includes('order=987'));
});

test('redactUrlForLog handles case, encoding, nesting, fragments and other secret names', () => {
  assert.equal(redactUrlForLog(`/x?HMAC=${SIG}`), `/x?HMAC=${REDACTED}`);
  assert.equal(redactUrlForLog(`/x?obj%5Bhmac%5D=${SIG}`), `/x?obj%5Bhmac%5D=${REDACTED}`);
  assert.equal(redactUrlForLog(`/x?obj[hmac]=${SIG}&a=1`), `/x?obj[hmac]=${REDACTED}&a=1`);
  assert.equal(redactUrlForLog(`/x?a=1&hmac=${SIG}#top`), `/x?a=1&hmac=${REDACTED}#top`);
  for (const name of ['token', 'signature', 'sig', 'payment_token', 'client_secret', 'code', 'oobCode', 'otp', 'password', 'X-Goog-Signature']) {
    const out = redactUrlForLog(`/x?${name}=s3cr3tValue&keep=yes`);
    assert.equal(out, `/x?${name}=${REDACTED}&keep=yes`, name);
  }
  // Not a secret: kept as is.
  assert.equal(redactUrlForLog('/api/vocab?search=hmac&status=all'), '/api/vocab?search=hmac&status=all');
  assert.equal(redactUrlForLog('/api/vocab/words'), '/api/vocab/words');
  assert.equal(redactUrlForLog('/x?flag&hmac'), '/x?flag&hmac');
  assert.equal(redactUrlForLog(undefined), '');
});

test('redactSecretParamsInText catches name=value pairs inside free text', () => {
  const text = `POST /api/webhooks/paymob?id=5&hmac=${SIG} failed; retry token=abc123 later`;
  const out = redactSecretParamsInText(text);
  assert.ok(!out.includes(SIG));
  assert.ok(!out.includes('abc123'));
  assert.ok(out.includes('id=5'));
});

// ---------------------------------------------------------------------------------------------
// Real logging paths (need a disposable Postgres, like the other security tests)
// ---------------------------------------------------------------------------------------------

const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';
const run = crypto.randomBytes(3).toString('hex');
const startedAt = new Date();
let base = '';
let server: http.Server | null = null;

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}
const settle = () => new Promise((r) => setTimeout(r, 300)); // audit writes are fire-and-forget

/** Captures everything printed to the console while fn runs. */
async function captureConsole(fn: () => Promise<void>): Promise<string> {
  const printed: string[] = [];
  const names = ['log', 'info', 'warn', 'error'] as const;
  const originals = names.map((n) => console[n]);
  for (const n of names) {
    console[n] = (...a: unknown[]) => {
      printed.push(a.map((x) => (typeof x === 'string' ? x : x instanceof Error ? `${x.message}\n${x.stack}` : JSON.stringify(x))).join(' '));
    };
  }
  try {
    await fn();
  } finally {
    names.forEach((n, i) => (console[n] = originals[i]));
  }
  return printed.join('\n');
}

before(async () => {
  if (!hasDb) return;
  const express = (await import('express')).default;
  const { apiErrorHandler } = await import('../middleware/serverSecurity.ts');
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());
  app.use('/api/webhooks', (await import('../routes/webhooks.ts')).default);
  app.use('/api/account', (await import('../routes/account.ts')).default);
  app.post('/api/test-boom', () => {
    throw new Error('boom');
  });
  app.use(apiErrorHandler);
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
});

async function auditRowsSinceStart() {
  const { db, securityAuditLogs, gte } = await mods();
  return db.select().from(securityAuditLogs).where(gte(securityAuditLogs.createdAt, startedAt));
}

test('security audit log stores and prints endpoints without query-string secrets', { skip }, async () => {
  const { logSecurityEvent } = await import('./securityAudit.ts');
  const eventType = `URL_REDACTION_PROBE_${run}`;
  const printed = await captureConsole(() =>
    logSecurityEvent({
      eventType,
      severity: 'warning',
      endpoint: `/api/webhooks/paymob?hmac=${SIG}&id=77`,
      details: { note: `seen /x?hmac=${SIG}` },
    })
  );
  assert.ok(!printed.includes(SIG), 'console line has no signature');
  assert.ok(printed.includes(`hmac=${REDACTED}`));
  const rows = (await auditRowsSinceStart()).filter((r) => r.eventType === eventType);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].endpoint, `/api/webhooks/paymob?hmac=${REDACTED}&id=77`);
  assert.ok(!JSON.stringify(rows[0].detailsJson).includes(SIG));
});

test('server error log line and audit row do not keep query-string secrets', { skip }, async () => {
  const printed = await captureConsole(async () => {
    const res = await fetch(`${base}/api/test-boom?hmac=${SIG}&n=1`, { method: 'POST' });
    assert.equal(res.status, 500);
    await settle();
  });
  assert.ok(printed.includes('[API_ERROR] POST /api/test-boom?hmac=[REDACTED]&n=1'), printed);
  assert.ok(!printed.includes(SIG));
  const rows = (await auditRowsSinceStart()).filter((r) => r.eventType === 'SERVER_ERROR' && r.endpoint.startsWith('/api/test-boom'));
  assert.ok(rows.length >= 1);
  for (const r of rows) assert.ok(!r.endpoint.includes(SIG));
});

test('cleanup script redacts secrets from audit rows written before this fix', { skip }, async () => {
  const { db, securityAuditLogs, eq } = await mods();
  const { redactStoredAuditEndpoints } = await import('./logRedaction.ts');
  const [old] = await db
    .insert(securityAuditLogs)
    .values({ eventType: `OLD_URL_ROW_${run}`, severity: 'warning', ipAddress: '203.0.113.5', endpoint: `/api/webhooks/paymob?hmac=${SIG}&id=9`, questionCount: 0, detailsJson: {} })
    .returning();
  const [plain] = await db
    .insert(securityAuditLogs)
    .values({ eventType: `PLAIN_URL_ROW_${run}`, severity: 'info', ipAddress: '203.0.113.5', endpoint: '/api/vocab?search=a&status=all', questionCount: 0, detailsJson: {} })
    .returning();

  const dry = await redactStoredAuditEndpoints({ apply: false });
  assert.ok(dry.rowsWithSecret >= 1);
  const [stillOld] = await db.select().from(securityAuditLogs).where(eq(securityAuditLogs.id, old.id));
  assert.ok(stillOld.endpoint.includes(SIG), 'dry run changes nothing');

  await redactStoredAuditEndpoints({ apply: true });
  const [after1] = await db.select().from(securityAuditLogs).where(eq(securityAuditLogs.id, old.id));
  assert.equal(after1.endpoint, `/api/webhooks/paymob?hmac=${REDACTED}&id=9`);
  assert.equal(after1.eventType, old.eventType);
  const [after2] = await db.select().from(securityAuditLogs).where(eq(securityAuditLogs.id, plain.id));
  assert.equal(after2.endpoint, '/api/vocab?search=a&status=all', 'rows without secrets are untouched');
  assert.equal((await redactStoredAuditEndpoints({ apply: false })).rowsWithSecret, 0);
});
