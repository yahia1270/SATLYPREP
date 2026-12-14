# Signing out ends the sign-in, not just the cookie

## The problem this fixes

Signing in has two parts: Firebase gives the browser an ID token (valid for an hour) plus a refresh
token that keeps minting new ID tokens, and the server gives a `satly_session` cookie.

Logging out used to revoke only the cookie's session row. The Firebase tokens from that sign-in
kept passing Firebase's own check, so anyone who had copied them could still:

- call the API with `Authorization: Bearer <token>` (accepted for Google sign-ins with no session), and
- call `POST /api/auth/session` with it and get a brand-new 7-day session cookie (Google sign-ins;
  password sign-ins already needed a one-time login ticket).

A refresh token never expires on its own, so a copied one could do this again and again.

## How it works now

A Firebase sign-in is identified by the user and its Firebase `auth_time` (the moment that sign-in
happened; it stays the same on every token refresh). When a sign-in ends, a row goes into the
`ended_sign_ins` table (`src/db/schema.ts`, created at startup by `src/db/ensureSchema.ts`, SQL in
`migrations/2026-12-14_ended_sign_ins.sql`).

A sign-in ends when:

| Action | What happens |
| --- | --- |
| Log out (`POST /api/auth/logout`) | The cookie's session is revoked and its sign-in ended. The client also sends its Bearer token, so the sign-in is ended even without a cookie or for sessions made before `firebase_auth_time` existed. |
| "Sign Out" / "Revoke" on the Security page (`DELETE /api/auth/sessions/:id`) | That device's session is revoked and its sign-in ended. |
| Password change (`POST /api/auth/password-changed`, called by the Security page after Firebase `updatePassword`) | Every other device's session is revoked and its sign-in ended. This device stays signed in and is re-bound to the new sign-in created by re-entering the password. |
| Log out of all devices (`POST /api/auth/logout-all`) | Unchanged: `users.session_invalidated_before` already refuses every older sign-in, and Firebase refresh tokens are revoked. |

A token from an ended sign-in is refused with `401 SESSION_REVOKED` by:

- `requireAuth` / `optionalAuth` on the Bearer path (`src/middleware/auth.ts`), and
- `POST /api/auth/session` (`src/server/routes/auth.ts`), which no longer mints a session for it.

Signing in again creates a new Firebase sign-in with a new `auth_time`, so it works as normal.

Not counted as signing out: session rotation (`forceNew` on `/session`, or a fresh sign-in on the
same device) and the admin device/network binding check. Both still only retire the old row.

## Limits

- Resetting a forgotten password happens on Firebase's own page, so the server is not told. Firebase
  revokes the refresh tokens itself; existing `satly_session` cookies on other devices keep working
  until they expire (7 days) or the user uses "Log out of all devices".
- Two sign-ins of the same account in the same second share an `auth_time`; signing one out would
  also stop the other's token (its cookie keeps working). This is very unlikely and fails safe.
- Rows are kept (one small row per sign-out) because a refresh token has no expiry date. They are
  deleted with the account. `ended_at` is indexed if a clean-up is ever wanted.

## Tests

`src/middleware/auth.logout.test.ts` runs the real middleware and routes against the test database:
signed-out tokens are refused by cookie, by Bearer and by re-minting; other devices stay signed in;
revoking a device and changing the password end those sign-ins; rotation does not.
