# Firebase admin claims and Storage authorization

Status: implemented on branch `feat/firebase-admin-claims`. Nothing described here has been
deployed, and Firebase Storage has not been enabled.

## 1. Three different things

| Layer | What it proves | Enforced by |
|---|---|---|
| Firebase authorization | The Firebase account carries `admin: true` and a verified email. | `storage.rules` |
| SATlyPrep administrator authentication | The PostgreSQL role is `admin`, the session is bound to the device/network, and the admin gate was passed. | `src/middleware/auth.ts`, `adminSecurity.ts` |
| 2FA and access code | The administrator proved the second factor and the access code recently. | `isAdminGateFresh`, `requireAdmin2faForSensitive` |

The `admin` claim is **only the first layer**. It is derived from PostgreSQL by the server and is
never evidence that 2FA or the access code succeeded. Storage rules cannot see sessions, 2FA or the
access code. Any operation that must be protected by those (role changes, exports, refunds) stays on
the backend and is not delegated to Firebase claims.

Note: with the earlier claim-based Storage rules, a stolen administrator Firebase token could have created guide
files without passing the SATlyPrep admin gate. That path is closed: Storage rules now deny all client access
(section 4).

## 2. Source of truth and synchronisation

- PostgreSQL `users.role` is the source of truth. `users.uid` is the Firebase UID.
- `src/server/helpers/adminClaims.ts` is the only code that writes the claim (Admin SDK, server side).
  Clients cannot set claims.
- Authorised means all of: PostgreSQL role `admin`, PostgreSQL email verified, Firebase email
  verified, Firebase account enabled, Firebase email equal to the PostgreSQL email.
- Grant sets `admin: true` and preserves every other claim. Revoke removes the `admin` key (other claims
  survive) and revokes refresh tokens.
- Failures never throw and never roll back the role change. They are logged as
  `ADMIN_CLAIM_SYNC_FAILED` (ids and error codes only: no emails, tokens or messages) and retried
  with backoff (5 s, 30 s, 2 min, 10 min).

Where synchronisation runs (all after the PostgreSQL write completed):

| Path | Source label |
|---|---|
| `PATCH /api/admin/users/:id/role` | `admin_role_change` (awaited; result returned as `adminClaimSync`) |
| Permanent/configured admin auto-promotion in `getOrCreateUser`, `getUserWithSubscription`, `getUserByIdWithSubscription` | `auto_promotion`, `first_sign_in`, `relink` |
| Drift detected in `requireAuth` (token claim differs from the PostgreSQL role, 5 min cooldown per user) | `self_heal` |
| `scripts/admin-claims-reconcile.ts` | `reconcile` |

Role changes only happen in `src/db/users.ts` and the admin role route. Re-check this list when adding
a role-changing code path.

Known limits:
- A relink that moves an administrator to a new Firebase UID leaves the old UID's claim in place until
  reconciliation runs. Run the reconcile script after any account merge.
- After a grant, the administrator must refresh the ID token (`getIdToken(true)`) before the claim is
  visible to Storage. Revocation takes effect when the current ID token expires (at most one hour);
  rules cannot check revocation. In an emergency, redeploy a deny-all `storage.rules`.
- Existing custom claims in SATlyPrep: none were found. Only `admin` is used.

## 3. Operations (run by an owner, never from the app)

Both scripts use Application Default Credentials and print ids/UIDs only.

```
# Bootstrap exactly one administrator (validate first, then write):
npx tsx scripts/admin-claims-bootstrap.ts --uid <firebaseUid>
npx tsx scripts/admin-claims-bootstrap.ts --uid <firebaseUid> --write --confirm satlyprep

# Reconcile (dry run is the default and changes nothing):
npx tsx scripts/admin-claims-reconcile.ts
npx tsx scripts/admin-claims-reconcile.ts --apply --confirm satlyprep
```

Bootstrap never promotes anyone: the PostgreSQL user must already be `admin` with a verified email and
the Firebase account must exist with the same verified email. It is audited as `ADMIN_CLAIM_BOOTSTRAP`.

## 4. Storage rules and media access (superseded by signed URLs)

`storage.rules` now denies every client read, write and listing, including for accounts holding the `admin` claim.
Uploads and reads go through backend-issued signed URLs that enforce the SATlyPrep admin gate (session, mandatory 2FA,
access code), Premium entitlement and exam locks. See [SIGNED_MEDIA_URLS.md](SIGNED_MEDIA_URLS.md).

The claim machinery in sections 2-3 is therefore **not required for Storage any more**. It is kept as defence in depth
for any future direct-Firebase feature. Firebase download-token URLs bypass rules and are no longer issued or returned.

## 5. Evaluation: signed upload URLs (decided)

Implemented. The original residual risk (a stolen admin Firebase token uploading without the admin gate) no longer
applies because client uploads are denied by the rules and signed upload URLs require the full backend admin checks.

## 6. Deployment checklist (not executed)

See section 9 of [SIGNED_MEDIA_URLS.md](SIGNED_MEDIA_URLS.md).
