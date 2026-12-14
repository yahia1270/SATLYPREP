-- Shared rate limits: counters every Cloud Run instance reads and writes, so a client cannot get a
-- fresh budget by landing on another instance. Used by src/server/middleware/sharedRateLimitStore.ts.
-- Additive only. Also applied automatically at startup by src/db/ensureSchema.ts.
-- Keys are SHA-256 hashes (no IPs or emails stored); rows expire and are deleted by the app.
CREATE TABLE IF NOT EXISTS "rate_limit_buckets" (
  "bucket" text NOT NULL,
  "key_hash" text NOT NULL,
  "hits" bigint[] DEFAULT '{}'::bigint[] NOT NULL,
  "last_allowed" boolean DEFAULT true NOT NULL,
  "expires_at_ms" bigint NOT NULL,
  CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("bucket", "key_hash")
);
CREATE INDEX IF NOT EXISTS "rate_limit_buckets_expires_idx" ON "rate_limit_buckets" ("expires_at_ms");
