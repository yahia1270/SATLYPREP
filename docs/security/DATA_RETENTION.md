# Data retention and cleanup after account deletion

The Privacy Policy (section 7) promises these periods. The code that keeps the promise is
`src/server/helpers/dataRetention.ts`; the periods live in `DATA_RETENTION_DAYS` in
`src/lib/legal.ts`. Change both the constant and the policy text together (a policy change also
needs a new `LEGAL_DOCUMENTS_VERSION`).

## When an account is deleted

`deleteAccountWithCleanup()` runs in one transaction, for the student's own delete
(`DELETE /api/account/me`) and both admin deletes:

| Table | What happens |
| --- | --- |
| `users` and everything that cascades from it | deleted |
| `trial_claims` | email cleared; `canonical_email` replaced by `erased:` + keyed hash, so the same address can't take a second free trial |
| `referrals` (as the invited student) | email replaced by the same keyed hash, name set to "Deleted account" |
| `trial_phone_claims` | deleted (phone numbers are no longer collected) |
| `security_audit_logs` | `user_email` cleared (IP stays until the entry ages out) |
| `auth_tickets` for that email | deleted |
| `payments`, `checkout_orders` | kept, unlinked, for tax and accounting |
| `banned_accounts` | kept, so a banned person can't return by deleting |

The keyed hash uses `ANTI_ABUSE_HASH_SECRET` (or `TWO_FACTOR_ENCRYPTION_KEY`). If neither is set,
a random key is used per server start, which still removes the email but stops the repeat-trial
check from matching across restarts. Set one of them on Cloud Run.

## Scheduled cleanup

`scheduleDataRetentionCleanup()` runs at server start and every 6 hours while an instance is up:

- security log entries older than 12 months: deleted
- free-trial and old phone-trial records older than 24 months: deleted
- sign-in tickets expired more than a day ago: deleted

`RETENTION_CLEANUP=off` turns it off.
