# Secrets in logged URLs (Paymob `?hmac=`)

> **Update (2026-12-18):** Paymob has been removed; Paddle is the only checkout (see `docs/PADDLE.md`). The Paymob routes and code described here no longer exist. This note is kept for the history of the fix.


Paymob puts its payment signature in the query string:

- `POST /api/webhooks/paymob?hmac=…` (and the legacy `POST /api/account/billing/paymob/callback?hmac=…`)
- `GET /api/account/billing/paymob/response?…&hmac=…` (the browser redirect after paying)

Anyone who can read a log line with that value can see a valid signature for that transaction.
Webhooks are idempotent and the redirect never activates Premium, so a copied signature cannot
grant access by itself, but signatures should still never be kept.

## What the app logs now

`src/server/helpers/logRedaction.ts` replaces the value of secret query parameters with
`[REDACTED]` (hmac, signature/sig, token and its variants, payment_token, client_secret, code,
oobCode, otp, password, secret, key, ticket, session, signed-URL signatures). Other parameters and
the path are kept. It is applied to:

| Where | Before | Now |
|---|---|---|
| `[SLOW]` request log (`server.ts`, calls over 800 ms; a Paymob webhook doing several database writes can take that long) | full `req.originalUrl` | redacted |
| `[API_ERROR]` log (`apiErrorHandler`) | full `req.originalUrl` | redacted |
| `security_audit_logs.endpoint` and the `[SECURITY_AUDIT]` line (`logSecurityEvent`) | as passed; rate-limit, CSRF and server-error events pass `req.originalUrl` | redacted for every caller |
| Free-text details (`sanitizeAuditDetails`) | `token=`/`code=`… pairs redacted | also `hmac=`, `signature=`, `sig=` |

Request handlers still read `req.query.hmac`, so Paymob signature checks are unchanged
(covered by `logRedaction.test.ts`). Webhook bodies were already stored without `hmac`
(`RECURRING_BILLING_WEBHOOKS.md`).

## What the app cannot redact: Cloud Run request logs

Cloud Run writes its own log line for every request (log `run.googleapis.com/requests`) with the
full URL, query string included, in `httpRequest.requestUrl`. No app change affects it, so every
Paymob webhook and redirect has been logged there with its signature.

**Stop new ones (optional):** add an exclusion to the `_Default` sink (Logging → Log Router →
`_Default` → Edit → Add exclusion) with this filter:

```
resource.type="cloud_run_revision"
logName:"run.googleapis.com%2Frequests"
httpRequest.requestUrl:"hmac="
```

Those request lines are then not stored at all (status and latency for Paymob calls are lost from
the request log; the app's own payment events and audit rows still record the outcome).

**Find old ones:** in Logs Explorer, with the time range set to the bucket's retention, run

```
resource.type="cloud_run_revision"
(httpRequest.requestUrl:"hmac=" OR textPayload:"hmac=")
```

**Remove old ones:** Cloud Logging cannot delete or edit single entries. Either

- wait: entries in the `_Default` bucket expire after its retention period (30 days unless it was
  changed; Logging → Logs Storage shows it), or lower the retention to make them expire sooner; or
- delete the whole request log: `gcloud logging logs delete run.googleapis.com%2Frequests
  --project=PROJECT_ID`. This removes **every** Cloud Run request entry, not only Paymob ones, and
  cannot be undone.

If a sink exports logs to BigQuery, Cloud Storage or another project, copies live there too and
follow that destination's own retention.

## Old rows in the database

Audit rows written before this change may hold query-string secrets in
`security_audit_logs.endpoint` (rate-limit, CSRF and server-error events stored the full URL).
The Paymob routes handle their own errors and rate limits without writing an audit row, so a
Paymob signature is unlikely to be there, but other secrets could be. Count and clean them, after
taking a Neon branch or backup:

```
DATABASE_URL=... npx tsx scripts/redact-logged-url-secrets.ts          # dry run: counts rows
DATABASE_URL=... npx tsx scripts/redact-logged-url-secrets.ts --apply  # rewrites the endpoints
```
