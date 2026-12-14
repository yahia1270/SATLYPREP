import crypto from 'node:crypto';

/**
 * Rate-limit counters kept in Postgres (Neon), so every Cloud Run instance reads and writes the
 * same numbers. Without this, each instance keeps its own in-memory counters and a client that
 * lands on a different instance gets a fresh budget (3 instances = 3x the allowed attempts).
 *
 * One row per (bucket, key): the timestamps (ms) of the allowed hits still inside the window.
 * A hit is one INSERT ... ON CONFLICT DO UPDATE: Postgres locks the row for the update, so
 * parallel requests for the same key on different instances are counted one after another and
 * the limit is exact (no "both read 4, both write 5" race). Blocked hits are not stored, so the
 * array never grows past maxAttempts.
 *
 * Keys are stored as a SHA-256 hash because many keys contain an IP address and an email.
 */

export interface SharedHitResult {
  allowed: boolean;
  /** Allowed hits inside the window after this call. */
  count: number;
  /** Oldest allowed hit inside the window (ms), or null when there are none. */
  oldestMs: number | null;
}

type QueryFn = (text: string, values: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;

const TABLE = 'rate_limit_buckets';
const CLEANUP_EVERY_MS = 5 * 60 * 1000;
const CLEANUP_BATCH = 5000;

let queryOverride: QueryFn | null = null;
let poolQuery: QueryFn | null = null;
let lastCleanupAt = 0;

/**
 * Namespace mixed into every key hash. Empty in production. Under `node --test` each test file
 * runs in its own process, and before this store existed each one started with empty counters;
 * a per-process namespace keeps that isolation while still exercising the database path.
 */
const namespace =
  process.env.RATE_LIMIT_NAMESPACE ??
  (process.env.NODE_TEST_CONTEXT ? `test:${process.pid}:${crypto.randomBytes(4).toString('hex')}` : '');

export function hashRateLimitKey(bucket: string, key: string): string {
  return crypto.createHash('sha256').update(`${namespace}\u0000${bucket}\u0000${key}`).digest('hex');
}

/** Same rules as src/db/index.ts: a usable database URL, or the explicit legacy Cloud SQL fallback. */
function databaseConfigured(): boolean {
  const usable = (raw: string | undefined) => /^\s*['"]?postgres(ql)?:\/\//.test(raw ?? '');
  return (
    usable(process.env.DATABASE_URL) ||
    usable(process.env.DATABASE_URL_UNPOOLED) ||
    (process.env.ALLOW_LEGACY_CLOUDSQL_FALLBACK === 'true' && Boolean(process.env.SQL_HOST))
  );
}

/**
 * Whether shared counting is on. RATE_LIMIT_SHARED=off turns it off (every instance falls back to
 * its own in-memory counters, as before) without a code change.
 */
export function isSharedRateLimitEnabled(): boolean {
  if (queryOverride) return true;
  const flag = (process.env.RATE_LIMIT_SHARED ?? '').trim().toLowerCase();
  if (flag === 'off' || flag === 'false' || flag === '0' || flag === 'no') return false;
  return databaseConfigured();
}

async function getQuery(): Promise<QueryFn> {
  if (queryOverride) return queryOverride;
  if (!poolQuery) {
    // Loaded lazily so importing the rate limiter never opens a database pool by itself.
    const { pool } = await import('../../db/index.ts');
    poolQuery = (text, values) => pool.query(text, values);
  }
  return poolQuery;
}

function toMsArray(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((v) => Number(v)).filter((v) => Number.isFinite(v));
}

function maybeCleanup(query: QueryFn, now: number) {
  if (now - lastCleanupAt < CLEANUP_EVERY_MS) return;
  lastCleanupAt = now;
  void query(
    `DELETE FROM ${TABLE} WHERE ctid IN (SELECT ctid FROM ${TABLE} WHERE expires_at_ms < $1 LIMIT ${CLEANUP_BATCH})`,
    [now]
  ).catch(() => {
    // Expired rows are harmless (they are pruned on the next hit); try again next round.
  });
}

/** Records one hit if the key is under its limit. Throws if the database is unreachable. */
export async function sharedHit(params: {
  bucket: string;
  key: string;
  windowMs: number;
  maxAttempts: number;
  now?: number;
}): Promise<SharedHitResult> {
  const query = await getQuery();
  const now = params.now ?? Date.now();
  const cutoff = now - params.windowMs;
  const recent = `ARRAY(SELECT h FROM unnest(r.hits) AS h WHERE h > $4 ORDER BY h)`;
  const { rows } = await query(
    `INSERT INTO ${TABLE} AS r (bucket, key_hash, hits, last_allowed, expires_at_ms)
       VALUES ($1, $2, ARRAY[$3::bigint], true, $5)
     ON CONFLICT (bucket, key_hash) DO UPDATE SET
       hits = CASE WHEN cardinality(${recent}) >= $6 THEN ${recent} ELSE ${recent} || $3::bigint END,
       last_allowed = cardinality(${recent}) < $6,
       expires_at_ms = GREATEST(r.expires_at_ms, EXCLUDED.expires_at_ms)
     RETURNING hits, last_allowed`,
    [
      params.bucket,
      hashRateLimitKey(params.bucket, params.key),
      now,
      cutoff,
      now + params.windowMs,
      params.maxAttempts,
    ]
  );
  maybeCleanup(query, now);
  const row = rows[0] ?? {};
  const hits = toMsArray(row.hits).filter((h) => h > cutoff).sort((a, b) => a - b);
  return { allowed: row.last_allowed !== false, count: hits.length, oldestMs: hits[0] ?? null };
}

/** Reads the current count without recording a hit. */
export async function sharedPeek(params: {
  bucket: string;
  key: string;
  windowMs: number;
  now?: number;
}): Promise<{ count: number; oldestMs: number | null }> {
  const query = await getQuery();
  const now = params.now ?? Date.now();
  const cutoff = now - params.windowMs;
  const { rows } = await query(`SELECT hits FROM ${TABLE} WHERE bucket = $1 AND key_hash = $2`, [
    params.bucket,
    hashRateLimitKey(params.bucket, params.key),
  ]);
  const hits = toMsArray(rows[0]?.hits).filter((h) => h > cutoff).sort((a, b) => a - b);
  return { count: hits.length, oldestMs: hits[0] ?? null };
}

/** Gives back the most recent hit for a key. */
export async function sharedRefund(bucket: string, key: string): Promise<void> {
  const query = await getQuery();
  await query(
    `UPDATE ${TABLE} SET hits = hits[1:cardinality(hits) - 1]
      WHERE bucket = $1 AND key_hash = $2 AND cardinality(hits) > 0`,
    [bucket, hashRateLimitKey(bucket, key)]
  );
}

/** Forgets every hit for a key (e.g. after a successful sign-in). */
export async function sharedClear(bucket: string, key: string): Promise<void> {
  const query = await getQuery();
  await query(`DELETE FROM ${TABLE} WHERE bucket = $1 AND key_hash = $2`, [
    bucket,
    hashRateLimitKey(bucket, key),
  ]);
}

export const __testing = {
  /** Replaces the database query function (null restores the real pool). */
  setQuery(fn: QueryFn | null) {
    queryOverride = fn;
  },
  namespace,
};
