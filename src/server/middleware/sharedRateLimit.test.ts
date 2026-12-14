import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after } from 'node:test';

// Shared rate limits: counters in Postgres so the limit holds across Cloud Run instances.
// "Another instance" is simulated by wiping this process's in-memory counters, which is exactly
// what a different instance looks like: same database, empty memory.
// Tests marked { skip } need a DISPOSABLE Postgres (DATABASE_URL) with the rate_limit_buckets table.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const rl = await import('./rateLimit.ts');
const store = await import('./sharedRateLimitStore.ts');

const run = crypto.randomBytes(4).toString('hex');
const key = (name: string) => `${run}:${name}`;

/** Empties this process's in-memory counters, as if the next request reached another instance. */
function switchInstance(bucket: string, k: string) {
  // clearRateLimit with shared:false only touches the local store.
  void rl.clearRateLimit(bucket, k, { shared: false });
}

after(async () => {
  if (!hasDb) return;
  const { pool } = await import('../../db/index.ts');
  await pool.end();
});

test('shared limit holds when attempts land on different instances', { skip }, async () => {
  const bucket = 'test-shared-cross-instance';
  const k = key('a');
  const params = { bucket, key: k, windowMs: 60_000, maxAttempts: 3 };
  for (let i = 0; i < 3; i++) {
    switchInstance(bucket, k);
    const s = await rl.consumeRateLimit(params);
    assert.equal(s.allowed, true, `attempt ${i + 1}`);
    assert.equal(s.remaining, 2 - i);
  }
  switchInstance(bucket, k);
  const blocked = await rl.consumeRateLimit(params);
  assert.equal(blocked.allowed, false, 'the 4th attempt is refused although this instance saw none');
  assert.ok(blocked.retryAfterSeconds >= 1 && blocked.retryAfterSeconds <= 60);
});

test('an unshared limit still resets per instance (old behaviour, kept for per-request limits)', async () => {
  const bucket = 'test-local-only';
  const k = key('b');
  const params = { bucket, key: k, windowMs: 60_000, maxAttempts: 2, shared: false };
  assert.equal((await rl.consumeRateLimit(params)).allowed, true);
  assert.equal((await rl.consumeRateLimit(params)).allowed, true);
  assert.equal((await rl.consumeRateLimit(params)).allowed, false);
  switchInstance(bucket, k);
  assert.equal((await rl.consumeRateLimit(params)).allowed, true);
});

test('parallel hits from many instances never go over the limit', { skip }, async () => {
  const bucket = 'test-shared-race';
  const k = key('race');
  // Straight at the database, with no in-memory pre-check, as 25 instances at once would be.
  const results = await Promise.all(
    Array.from({ length: 25 }, () => store.sharedHit({ bucket, key: k, windowMs: 60_000, maxAttempts: 5 }))
  );
  assert.equal(results.filter((r) => r.allowed).length, 5);
  const peek = await store.sharedPeek({ bucket, key: k, windowMs: 60_000 });
  assert.equal(peek.count, 5, 'blocked attempts are not stored');
});

test('old hits slide out of the window', { skip }, async () => {
  const bucket = 'test-shared-window';
  const k = key('window');
  const t0 = 1_700_000_000_000;
  const hit = (now: number) => store.sharedHit({ bucket, key: k, windowMs: 10_000, maxAttempts: 2, now });
  assert.equal((await hit(t0)).allowed, true);
  assert.equal((await hit(t0 + 5_000)).allowed, true);
  const blocked = await hit(t0 + 6_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.oldestMs, t0);
  assert.equal((await hit(t0 + 10_001)).allowed, true, 'the first hit has left the window');
  assert.equal((await hit(t0 + 10_002)).allowed, false);
});

test('peek (increment: false) reads the shared count without adding to it', { skip }, async () => {
  const bucket = 'test-shared-peek';
  const k = key('peek');
  const params = { bucket, key: k, windowMs: 60_000, maxAttempts: 2 };
  await rl.consumeRateLimit(params);
  await rl.consumeRateLimit(params);
  switchInstance(bucket, k);
  const peek = await rl.consumeRateLimit({ ...params, increment: false });
  assert.equal(peek.allowed, false, 'another instance sees the lockout');
  assert.equal((await store.sharedPeek({ bucket, key: k, windowMs: 60_000 })).count, 2);
});

test('clear and refund reach every instance', { skip }, async () => {
  const bucket = 'test-shared-clear';
  const k = key('clear');
  const params = { bucket, key: k, windowMs: 60_000, maxAttempts: 2 };
  await rl.consumeRateLimit(params);
  await rl.consumeRateLimit(params);
  await rl.refundRateLimit(bucket, k);
  switchInstance(bucket, k);
  assert.equal((await rl.consumeRateLimit(params)).allowed, true, 'refund gave one attempt back');
  assert.equal((await rl.consumeRateLimit(params)).allowed, false);
  await rl.clearRateLimit(bucket, k);
  assert.equal((await rl.consumeRateLimit(params)).allowed, true, 'clear forgot every attempt');
});

test('keys are stored hashed, not as IPs or emails', { skip }, async () => {
  const bucket = 'test-shared-hash';
  const k = `203.0.113.5:student.${run}@example.com`;
  await rl.consumeRateLimit({ bucket, key: k, windowMs: 60_000, maxAttempts: 5 });
  const { pool } = await import('../../db/index.ts');
  const { rows } = await pool.query(`SELECT key_hash FROM rate_limit_buckets WHERE bucket = $1`, [bucket]);
  assert.ok(rows.length >= 1);
  for (const r of rows) {
    assert.match(r.key_hash, /^[0-9a-f]{64}$/);
    assert.ok(!String(r.key_hash).includes('@'));
  }
});

test('database down: each instance falls back to its own counters', async () => {
  const calls: string[] = [];
  store.__testing.setQuery(async (text) => {
    calls.push(text);
    throw new Error('connection refused');
  });
  try {
    const bucket = 'test-shared-db-down';
    const k = key('down');
    const params = { bucket, key: k, windowMs: 60_000, maxAttempts: 2 };
    assert.equal((await rl.consumeRateLimit(params)).allowed, true);
    assert.equal((await rl.consumeRateLimit(params)).allowed, true);
    const blocked = await rl.consumeRateLimit(params);
    assert.equal(blocked.allowed, false, 'the local limit still applies');
    assert.equal(calls.length, 2, 'a local block does not ask the database');
  } finally {
    store.__testing.setQuery(null);
  }
});

test('database slow: the check gives up after the timeout and uses local counters', async () => {
  store.__testing.setQuery(() => new Promise(() => {}));
  try {
    const started = Date.now();
    const s = await rl.consumeRateLimit({ bucket: 'test-shared-slow', key: key('slow'), windowMs: 60_000, maxAttempts: 5 });
    const took = Date.now() - started;
    assert.equal(s.allowed, true);
    assert.ok(took >= rl.SHARED_RATE_LIMIT_TIMEOUT_MS - 50 && took < rl.SHARED_RATE_LIMIT_TIMEOUT_MS + 1000, `took ${took} ms`);
  } finally {
    store.__testing.setQuery(null);
  }
});

test('RATE_LIMIT_SHARED=off turns sharing off without a code change', async () => {
  const before = process.env.RATE_LIMIT_SHARED;
  process.env.RATE_LIMIT_SHARED = 'off';
  try {
    assert.equal(store.isSharedRateLimitEnabled(), false);
  } finally {
    if (before === undefined) delete process.env.RATE_LIMIT_SHARED;
    else process.env.RATE_LIMIT_SHARED = before;
  }
});

test('middleware: a shared limiter answers 429 with the usual headers on another instance', { skip }, async () => {
  const express = (await import('express')).default;
  const bucket = `test-shared-mw-${run}`;
  const limiter = rl.createRateLimiter({ bucket, windowMs: 60_000, maxAttempts: 2, keyFn: () => 'one-client' });
  const app = express();
  app.get('/x', limiter, (_req, res) => res.json({ ok: true }));
  const srv = http.createServer(app);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}/x`;
  try {
    assert.equal((await fetch(url)).status, 200);
    assert.equal((await fetch(url)).status, 200);
    switchInstance(bucket, 'one-client');
    const res = await fetch(url);
    assert.equal(res.status, 429);
    assert.equal(res.headers.get('ratelimit-limit'), '2');
    assert.equal(res.headers.get('ratelimit-remaining'), '0');
    assert.ok(Number(res.headers.get('retry-after')) >= 1);
    assert.equal((await res.json()).code, 'RATE_LIMITED');
  } finally {
    await new Promise<void>((r) => srv.close(() => r()));
  }
});
