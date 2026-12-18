# Security monitoring — SatlyPrep

All events are stored in the `security_audit_logs` table (admin dashboard → Security logs, API
`GET /api/admin/security-logs`). Warnings and alerts are also printed to the server log with the
prefix `[SECURITY_AUDIT]`. Monitor-generated alerts are de-duplicated: one event per pattern and
key every 30 minutes.

## What is never logged
`logSecurityEvent` sanitizes every `details` object before storing or printing it
(`sanitizeAuditDetails`, `src/server/helpers/securityMonitor.ts`):
- values under keys such as password, token, ticket, secret, authorization, cookie, otp, hmac,
  signature, card, pan, cvv, iban, api key, access/backup code → `[REDACTED]`;
- JWTs, `Bearer …` values, `token=`/`password=`-style pairs, 13–19 digit card-like numbers, long hex
  strings and random-looking 32+ character tokens → redacted wherever they appear;
- email addresses inside details are masked (`J***@example.com`).
The `endpoint` column and the `[SLOW]`/`[API_ERROR]` log lines never keep query-string secrets such as
Paymob's `?hmac=` (see `LOG_REDACTION.md`, which also covers Cloud Run's own request logs).
The `user_email` and `ip_address` columns are kept for investigations and are only visible to admins.
Request bodies of admin actions are never logged.

## Detectors

| Event | Severity | Trigger | Where |
|---|---|---|---|
| `SUSPICIOUS_LOGIN_ACTIVITY` · `many_accounts_one_network` | alert | ≥10 different accounts with failed sign-ins from one network in 15 min (credential stuffing) | `/api/auth/login-attempt` |
| `SUSPICIOUS_LOGIN_ACTIVITY` · `many_networks_one_account` | alert | one account failing from ≥5 networks in 15 min (distributed guessing) | same |
| `SUSPICIOUS_LOGIN_ACTIVITY` · `direct_firebase_signins` | alert | ≥5 sign-ins from one network that skipped the server checks (no ticket) in 15 min | `/api/auth/session` |
| `AUTH_TICKET_MISSING_OR_INVALID` | warning | a single such refused sign-in/registration | `/api/auth/session` |
| `REPEATED_PAYMENT_FAILURES` | warning | ≥3 failed payments for one student in 24 h | payment webhook (Paymob, now removed) |
| `PAYMENT_WEBHOOK_ORDER_BINDING_REJECTED`, `PAYMENT_WEBHOOK_INVALID_SIGNATURE`, `PAYMENT_AMOUNT_MISMATCH` | alert | tampered / unmatched / forged payment notifications | payment webhook (Paymob, now removed) |
| `PAYMENT_SUBSCRIPTION_WEBHOOK_IGNORED` | warning | a correctly signed Paymob Subscription Module webhook arrived while recurring billing is disabled (it changes nothing; unexpected volume means someone is replaying or recurring was set up in Paymob by mistake). See `RECURRING_BILLING_WEBHOOKS.md` | payment webhook (Paymob, now removed) |
| `ABNORMAL_TRIAL_VOLUME` | alert | trials started in the last hour ≥ `TRIAL_ALERT_PER_HOUR` (default 50) | `/api/account/trial/start` |
| `TRIAL_HOUSEHOLD_LIMIT_HIT` | warning | a trial refused by the household rule (at most once per student per 30 min); counted on the admin overview | same |
| `SIGNUP_DISPOSABLE_EMAIL_BLOCKED` | warning | a sign-up refused for a throwaway email domain (details: domain, sign-in method); counted on the admin overview | `/api/auth/register-attempt`, `/api/auth/session` |
| `TURNSTILE_CHECK_FAILED` | warning | a missing, failed, replayed or wrong-action Turnstile token, or Cloudflare unreachable (details: action, code); counted on the admin overview | `/api/auth/login-attempt`, `/api/auth/register-attempt`, `/api/account/trial/start` |
| `REFERRAL_REWARD_HELD_SAME_DEVICE` | warning | referral claimed on the referrer's own device | `/api/account/referrals/claim` |
| `ADMIN_ACTION` | info / warning (deletes, roles, bans, subscriptions, refunds, security settings, discounts) | every state-changing admin request: method, route, target id, HTTP status | `/api/admin/*` |
| `ADMIN_2FA_ENABLED` / `ADMIN_2FA_DISABLED` / `ADMIN_2FA_BACKUP_CODES_REGENERATED` | warning / alert | admin 2FA lifecycle | `/api/auth/2fa/*` |
| `ADMIN_GATE_*`, `ADMIN_SESSION_BINDING_MISMATCH`, `ADMIN_2FA_RESET_BY_OPERATOR` | various | access-code and admin session events (pre-existing / P0) | auth |
| `EXAM_LATE_ANSWER_REJECTED` | info | answer after a timed module's deadline | exams |

Not emitted yet on main (the code paths arrive with other pending security PRs):
`direct_firebase_signins` and `AUTH_TICKET_MISSING_OR_INVALID` need the server sign-in tickets from
P1-2 (PR #62; call `recordDirectFirebaseRefusal` from its refusal path when both are merged).

See `TRIAL_ABUSE.md` for turning on Turnstile and watching these three events.

## Limitations
- Sign-in pattern counters are kept in memory per server instance (reset on restart, not shared
  between instances). Payment, trial and admin detectors are database-backed.
- Failed sign-ins are only seen when reported by the app's sign-in form; guesses sent straight to
  Firebase are invisible to the server (see FIREBASE_SECURITY_CONFIG.md: App Check, Firebase usage alerts).
- There is no outbound alerting (email/SMS/pager) yet: review the Security logs tab, or forward the
  `[SECURITY_AUDIT] severity=alert` log lines from the hosting platform's log explorer to an alert channel.
