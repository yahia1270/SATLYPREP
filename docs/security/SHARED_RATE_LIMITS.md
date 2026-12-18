# Shared rate limits

Cloud Run runs up to `MAX_INSTANCES` copies of the server. Rate limits used to live only in each
copy's memory, so a client that reached another copy got a fresh budget: with 3 instances, 3x the
allowed sign-in guesses, OTP sends or checkouts.

Sensitive limits are now counted in Postgres (Neon), in the `rate_limit_buckets` table, so every
instance sees the same count.

## How it works

- `consumeRateLimit()` in `src/server/middleware/rateLimit.ts` first checks the instance's own
  in-memory counter. That counter can never be higher than the shared one, so when it already says
  "blocked" the database is not asked.
- Otherwise one `INSERT ... ON CONFLICT DO UPDATE` (`src/server/middleware/sharedRateLimitStore.ts`)
  records the attempt. Postgres locks the row while it updates it, so parallel attempts on different
  instances are counted one after another and the limit is exact. Blocked attempts are not stored.
- Keys are stored as SHA-256 hashes, so the table holds no IP addresses or emails.
- Rows past their window are deleted in batches of 5,000, at most every 5 minutes per instance.
- If the database is slow (over 1.5 s) or down, the instance falls back to its own counters, which
  is how every limit worked before. A warning is logged at most once a minute:
  `[SECURITY] Shared rate limit unavailable ...`.

## Which limits are shared

Shared (the default): every sign-in, sign-up, password reset, verification resend, 2FA, admin
access code and email sign-in code limit; checkout; free-trial activation; starting an exam, a
practice session or a Rush session; question reports.

Per instance only (`shared: false`): limits that run on (almost) every request, where a database
write per request would add load exactly when the site is busiest: the global API flood guard,
catalog and review reads, answer submissions, exam and Rush actions, billing status checks, payment
webhooks, the skill report and the verified-admin allowance. Cloudflare's WAF rate limit
(`CLOUD_RUN_HARDENING.md`, step 4) and the instance cap are the real defence against floods.

## Settings

- `RATE_LIMIT_SHARED=off` on Cloud Run turns sharing off (every instance uses its own counters
  again) without a code change.
- The table is created at startup by `src/db/ensureSchema.ts`; the same SQL is in
  `migrations/2026-12-14_shared_rate_limits.sql`.
