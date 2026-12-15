/**
 * SQL injection attack test.
 *
 * 1. Static guard (always runs): fails if code builds raw SQL text out of interpolated values
 *    (sql.raw(`...${x}...`) or pool/client.query(`...${x}...`)). Values must go through
 *    drizzle's sql`` template or $1 parameters so Postgres receives them as data, never as SQL.
 * 2. Live attack (needs a DISPOSABLE Postgres in DATABASE_URL, as in CI): mounts the real
 *    routers with no firewall in front and sends classic injection payloads (boolean, stacked
 *    DROP TABLE, time-based pg_sleep, quote breaking) to the inputs that reach the database.
 *    Each one must come back as plain data: no extra rows, no 500, no delay, tables intact.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { withCsrf } from './testing/csrf.ts';

// ---------------------------------------------------------------- static guard

// Files allowed to interpolate into raw SQL, and why. Keep this list short and constant-only.
const RAW_SQL_ALLOWLIST: Record<string, string> = {
  'src/db/emailUniqueness.ts': 'interpolates the constant USER_EMAIL_UNIQUE_INDEX only',
};

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === 'node_modules' ? [] : walk(p);
    return /\.(ts|tsx|mjs|js)$/.test(d.name) && !/\.test\.ts$/.test(d.name) ? [p] : [];
  });
}

test('no raw SQL is built from interpolated values', () => {
  const files = [...walk('src'), 'server.ts'].filter((f) => fs.existsSync(f));
  const risky = /(?:sql\.raw|\b(?:pool|client|db|tx)\.query)\(\s*`[^`]*\$\{/g;
  const hits: string[] = [];
  for (const file of files) {
    const rel = file.split(path.sep).join('/');
    if (RAW_SQL_ALLOWLIST[rel]) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(risky)) {
      const line = text.slice(0, m.index).split('\n').length;
      hits.push(`${rel}:${line}`);
    }
  }
  assert.deepEqual(
    hits,
    [],
    'Raw SQL built with ${...}. Use drizzle sql`` (values become parameters) or $1 placeholders.'
  );
});

// ---------------------------------------------------------------- live attack

const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(3).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const SLEEP_LIMIT_MS = 2500; // every sleep payload asks for 3 s or more

const BOOLEAN_PAYLOADS = [
  `' OR '1'='1`,
  `' OR 1=1 --`,
  `") OR ("1"="1`,
  `x' OR 'x'='x' /*`,
  `%' OR '%'='`,
];
const STACKED_PAYLOADS = [`x'); DROP TABLE users; --`, `x'; TRUNCATE vocab_words CASCADE; --`];
const SLEEP_PAYLOADS = [
  `x' AND pg_sleep(3) IS NOT NULL --`,
  `x'; SELECT pg_sleep(3); --`,
  `x' || (SELECT pg_sleep(3))::text || '`,
  `1 AND (SELECT 1 FROM pg_sleep(3)) = 1`,
];
const ALL_PAYLOADS = [...BOOLEAN_PAYLOADS, ...STACKED_PAYLOADS, ...SLEEP_PAYLOADS];

let base = '';
let server: http.Server | null = null;
const createdUids: string[] = [];
const banEmails: string[] = [];

async function mods() {
  const { db } = await import('../db/index.ts');
  const schema = await import('../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function student(label: string) {
  const { getOrCreateUser } = await import('../db/users.ts');
  const { createDbSession } = await import('./helpers/sessions.ts');
  const uid = `sqli-${run}-${label}`;
  createdUids.push(uid);
  const u = await getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
  const s = await createDbSession({ userId: u.id, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true });
  return { user: u, cookie: `satly_session=${s.rawToken}` };
}

async function call(method: 'GET' | 'POST', urlPath: string, cookie = '', body?: unknown) {
  const started = Date.now();
  const headers: Record<string, string> = { 'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest' };
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + urlPath, {
    method,
    headers: withCsrf(headers),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, json, ms: Date.now() - started };
}

async function tableCounts() {
  const { db, sql } = await mods();
  const r = await db.execute(
    sql`SELECT (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM vocab_words)::int AS words`
  );
  return (r as unknown as { rows: Array<{ users: number; words: number }> }).rows[0];
}

before(async () => {
  if (!hasDb) return;
  const { ensureSeeded } = await import('../db/seed.ts');
  await ensureSeeded();

  const express = (await import('express')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/vocab', (await import('./routes/vocab.ts')).default);
  app.use('/api/question-bank', (await import('./routes/questionBank.ts')).default);
  app.use('/api/account/referrals', (await import('./routes/referrals.ts')).default);
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db, users, bannedAccounts, inArray } = await mods();
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
  if (banEmails.length) await db.delete(bannedAccounts).where(inArray(bannedAccounts.email, banEmails)).catch(() => {});
  const { pool } = await import('../db/index.ts');
  await pool.end().catch(() => {});
});

test('vocab word search treats payloads as text (public input)', { skip }, async () => {
  const before = await tableCounts();
  const all = await call('GET', '/api/vocab/words');
  assert.equal(all.status, 200);
  assert.ok(all.json.words.length > 0, 'seeded vocabulary expected');

  for (const p of ALL_PAYLOADS) {
    const r = await call('GET', `/api/vocab/words?search=${encodeURIComponent(p)}`);
    assert.equal(r.status, 200, `${p} -> ${r.status}`);
    assert.equal(r.json.words.length, 0, `payload widened the search: ${p}`);
    assert.ok(r.ms < SLEEP_LIMIT_MS, `payload delayed the response (${r.ms} ms): ${p}`);
  }
  assert.deepEqual(await tableCounts(), before);
});

test('vocab collection name is stored as text, never run (signed-in input)', { skip }, async () => {
  const { db, vocabCollections, eq } = await mods();
  const s = await student('collector');
  const before = await tableCounts();

  // The duplicate check is `lower(name) = lower($1)`. If the name were spliced into the SQL,
  // "' OR '1'='1" would match the first collection and return 409.
  const names = [`plain-${run}`, ...BOOLEAN_PAYLOADS, ...STACKED_PAYLOADS, ...SLEEP_PAYLOADS].map((n) =>
    n.slice(0, 60)
  );
  for (const name of names) {
    const r = await call('POST', '/api/vocab/collections', s.cookie, { name });
    assert.equal(r.status, 201, `${name} -> ${r.status} ${JSON.stringify(r.json)}`);
    assert.ok(r.ms < SLEEP_LIMIT_MS, `payload delayed the response (${r.ms} ms): ${name}`);
  }
  const stored = await db
    .select({ name: vocabCollections.name })
    .from(vocabCollections)
    .where(eq(vocabCollections.userId, s.user.id));
  assert.deepEqual(stored.map((c) => c.name).sort(), [...new Set(names.map((n) => n.trim()))].sort());

  const listed = await call('GET', '/api/vocab/collections', s.cookie);
  assert.equal(listed.status, 200);
  assert.equal(listed.json.collections.length, names.length);
  assert.deepEqual(await tableCounts(), before);
});

test('referral code lookup rejects payloads (public input)', { skip }, async () => {
  for (const p of ALL_PAYLOADS) {
    const r = await call('GET', `/api/account/referrals/validate/${encodeURIComponent(p)}`);
    assert.equal(r.status, 404, `${p} -> ${r.status}`);
    assert.equal(r.json.valid, false);
    assert.ok(r.ms < SLEEP_LIMIT_MS, `payload delayed the response (${r.ms} ms): ${p}`);
  }
});

test('question bank filters reject payloads (public input)', { skip }, async () => {
  for (const p of ALL_PAYLOADS) {
    const q = encodeURIComponent(p);
    for (const urlPath of [
      `/api/question-bank/subject/${q}`,
      `/api/question-bank/subject/math?order=${q}`,
      `/api/question-bank/subject/math?domainId=${q}`,
      `/api/question-bank/subject/math?difficulty=${q}`,
      `/api/question-bank/diagrams/${q}`,
    ]) {
      const r = await call('GET', urlPath);
      assert.ok(r.status === 400 || r.status === 404, `${urlPath} -> ${r.status}`);
      assert.ok(r.ms < SLEEP_LIMIT_MS, `payload delayed the response (${r.ms} ms): ${urlPath}`);
    }
  }
});

test('ban lookup by email cannot be tricked into matching another row', { skip }, async () => {
  const { db, bannedAccounts } = await mods();
  const { findBanRecord } = await import('../db/users.ts');
  const banned = `banned.${run}@example.com`;
  banEmails.push(banned);
  await db.insert(bannedAccounts).values({ email: banned, reason: 'test' });

  assert.ok(await findBanRecord(null, banned), 'the real banned email must still match');
  for (const p of ALL_PAYLOADS) {
    const started = Date.now();
    assert.equal(await findBanRecord(null, p), null, `payload matched a ban row: ${p}`);
    assert.equal(await findBanRecord(p, null), null, `payload matched a ban row by uid: ${p}`);
    assert.ok(Date.now() - started < SLEEP_LIMIT_MS, `payload delayed the lookup: ${p}`);
  }
});

test('admin question stats ignore a payload subject', { skip }, async () => {
  const { getQuestionStats } = await import('./helpers/questionStats.ts');
  for (const p of ALL_PAYLOADS) {
    const started = Date.now();
    const r = await getQuestionStats({ subjectSlug: p as never });
    assert.equal(r.rows.length, 0, `payload widened the stats: ${p}`);
    assert.ok(Date.now() - started < SLEEP_LIMIT_MS, `payload delayed the stats query: ${p}`);
  }
});
