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

Residual risk: a stolen Firebase ID token of an administrator account can create new guide files
(create-only, image/video types, 2 MB / 20 MB caps) without passing the SATlyPrep admin gate, for the
lifetime of the token (at most one hour after the claim is revoked). Section 5 evaluates removing it.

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

## 4. Storage rules

- Only `desmos-guides/<name>` is writable, by `admin: true` + verified email, create-only
  (`resource == null`), names `^[a-z0-9_-]{1,120}\.(webp|png|jpg|gif|mp4|webm)$`, image/webp|png|jpeg|gif up
  to 2 MB, video/mp4|webm up to 20 MB. Overwrite, delete, metadata update and listing are denied for everyone.
- There is no email allow-list and no public read rule.
- `contentType` is the client-declared type. Rules cannot inspect file bytes.

### Download URLs (premium media)

`getDownloadURL()` returns a URL with a long-lived token. **Token URLs bypass security rules**, so anyone
who has the URL can fetch the file regardless of `storage.rules`. Therefore:

- The rules no longer grant public `get`, so media cannot be fetched by guessing a bucket path.
- Premium protection relies on the backend returning the URL only to entitled users
  (`GET /api/question-bank/questions/:id/desmos-guide` checks premium entitlement) and on the unguessable
  token. A URL that was shared is still valid until its token is revoked (Firebase console, or Admin SDK).
- Stronger option (not implemented): see section 5.

Do not return `desmosGuideMediaUrl` or `desmosImageUrl` in list endpoints or to unentitled users.

## 5. Evaluation: short-lived signed upload URLs

Alternative: the backend issues a V4 signed upload URL after the existing admin gate (session binding,
2FA freshness, access code), Storage rules deny all client writes, and no claim is needed for uploads.

| | Admin claim + rules (implemented) | Signed upload URL via backend |
|---|---|---|
| Admin 2FA / access code enforced at upload | No | Yes |
| Revocation latency | up to 1 hour | immediate |
| Moving parts | claim sync, reconcile, bootstrap | endpoint, `signBlob` permission, client change |
| Size / type limits | rules | signed headers (`content-length-range`, content type) + server validation |
| Reads | tokenized URLs (bearer) | can also issue short-lived signed read URLs, which fixes the premium bearer-URL gap |

Recommendation: ship the claim architecture first (done here), then replace direct uploads with signed
upload and read URLs as a follow-up. That change needs the Cloud Run service account to hold
`roles/iam.serviceAccountTokenCreator` on itself, new endpoints under the admin gate, and a change in
`src/lib/desmosStorageUpload.ts`. It would let `storage.rules` deny everything. Until then, the claim is not
treated as an admin-gate substitute.

## 6. Deployment checklist (not executed)

1. Review and merge this branch.
2. Enable Storage (console, production mode) and set a budget alert. Check bucket IAM for public principals.
3. `firebase deploy --only storage` from a clean checkout (never `--only firestore`, never from an older branch:
   the old `storage.rules` on `main` before this change allowed any signed-in user to write).
4. Run `admin-claims-bootstrap.ts` for the first administrator, then sign in again.
5. Run the manual matrix in the implementation report (admin upload, student denied, overwrite/list denied).
