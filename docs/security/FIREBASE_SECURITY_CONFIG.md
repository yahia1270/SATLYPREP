# Firebase security configuration — SatlyPrep

Project: `satlyprep` (see `firebase-applet-config.json`). This document lists what the application
code already enforces, the Firebase / Google Cloud console settings that **cannot** be enforced from
code, and how to deploy and verify them. Console menu names change over time: if a setting is not
where described, search the current Firebase documentation for its name.

Status legend: **CODE** = enforced by this repository · **CONSOLE** = must be set by a project owner ·
**DEPLOY** = rules file in this repo that must be deployed.

---

## 1. What the application already enforces (CODE)

| Control | Where |
|---|---|
| Email/password accounts are only created after server checks (rate limit, Turnstile, disposable/ban, password policy) via single-use registration tickets | `src/server/routes/auth.ts` (`/register-attempt`, `/session`), `src/server/helpers/authTickets.ts` |
| Fresh password sign-ins need a server login ticket; direct Firebase sign-ins get no app session or API access | same + `src/middleware/auth.ts` |
| Per IP + email throttling (no global per-account lockout, so attackers cannot lock users out) | `/login-attempt` |
| Email sign-in one-time code (when email delivery is configured) | `/session`, `/email-login/verify` |
| Verified email required for app access and free trials | `requireAuth`, `trialService.ts` |
| Exact (non-wildcard) email matching for account linking | `src/db/users.ts` |
| Mandatory admin 2FA + access code | `src/middleware/auth.ts`, `adminGateConfig.ts` |

The server **cannot** see or count password guesses that are sent straight to Firebase Auth with
the public web API key. Limiting those is done by the console settings below.

---

## 2. Required console settings

### 2.1 Email enumeration protection — CONSOLE (required)
Firebase console → Authentication → Settings → User actions → **Email enumeration protection: ON**.
- Effect: sign-in/sign-up/reset errors no longer reveal whether an email has an account.
- App compatibility: the sign-in form already treats `auth/invalid-credential` as a wrong
  email/password (`mapFirebaseAuthError`, `AuthContext.tsx`), so no code change is needed.

### 2.2 Password policy — CONSOLE (required; needs Firebase Authentication with Identity Platform)
Authentication → Settings → Password policy. Mirror the app's policy (`src/lib/passwordPolicy.ts`):
- Minimum length **12**, maximum 128 (or the highest allowed).
- Require uppercase, lowercase, numeric and non-alphanumeric characters.
- Enforcement: start in **Notify** (existing users are told to update), switch to **Require** after
  about two weeks. Under *Require*, users with old weak passwords must reset at their next sign-in.
- Why it matters: `/register-attempt` enforces the policy for sign-ups made through the app, but a
  Firebase account created directly with the API key would otherwise accept a 6-character password.

### 2.3 Sign-in providers — CONSOLE
Authentication → Sign-in method:
- Keep **Email/Password** and **Google** only. Disable Anonymous, Phone, Email link (passwordless)
  and any other provider the app does not use (each is extra attack surface).
- Settings → User account linking: keep **"Link accounts that use the same email"** (one account
  per email). The database also enforces one account per normalized email (unique index on
  `lower(email)`, added in commit P2-5).

### 2.4 Authorized domains — CONSOLE
Authentication → Settings → Authorized domains: only the production domain(s) (e.g.
`satlyprep.ai.studio`, the custom domain) and, if development uses this same project, `localhost`.
Remove stale preview domains. Prefer a separate Firebase project for development.

### 2.5 Browser API key restrictions — CONSOLE (defence in depth)
Google Cloud console → APIs & Services → Credentials → the "Browser key" used in
`firebase-applet-config.json`:
- **Application restrictions:** HTTP referrers = production domains (+ dev domains if needed).
- **API restrictions:** only Identity Toolkit API, Token Service API, Firebase Installations API,
  Cloud Storage for Firebase API (and Firebase App Check API if App Check is enabled).
- Note: referrer checks stop casual reuse of the key from other websites, not determined scripts
  (they can forge the header). App Check (below) is the stronger control.

### 2.6 App Check — evaluation and recommendation
**What it does:** attests that requests to Firebase come from the real SatlyPrep web app (using
reCAPTCHA Enterprise on the web), so scripts using the public API key directly are rejected.

| Service | Value for SatlyPrep | Recommendation |
|---|---|---|
| Cloud Storage | Blocks scripted uploads/downloads outside the app | Enable, monitor 1–2 weeks, then **enforce** |
| Authentication (Identity Platform) | Blocks direct sign-up/sign-in/password-guessing scripts — the gap the server cannot close | Enable in **monitor** mode; enforce once metrics show ~100% verified traffic. Check the current Firebase docs for availability of Auth enforcement on this plan |
| Firestore | Unused (rules deny all) | Not needed |

Costs and caveats:
- reCAPTCHA Enterprise is score-based (normally invisible) but has a free tier limit; beyond it, it's billed.
- Requires a small client change (not yet implemented because it needs a site key):
  `initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(<site key>), isTokenAutoRefreshEnabled: true })`
  in `src/lib/firebase.ts`, with the key in a `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY` variable.
- Local development needs App Check **debug tokens**.
- Enforcing too early locks out users of older cached app versions: always monitor first.

### 2.7 Admin SDK credentials — CONSOLE + secret (recommended)
The server initializes the Admin SDK with only the project id, which is enough to verify ID tokens.
A service account (role: *Firebase Authentication Admin*, stored as a deployment secret, never in
the repo) would additionally allow:
- `verifyIdToken(token, true)` revocation checks (P0 remaining risk);
- `revokeRefreshTokens` on "log out of all devices" (currently best-effort);
- setting the `admin: true` custom claim used by `storage.rules` instead of the email allow-list.

### 2.8 Monitoring — CONSOLE
- Google Cloud → Logging: enable **Data Access audit logs** for Identity Toolkit (admin reads)
  and review Admin Activity logs for provider/setting changes.
- Firebase → Usage and billing: budget alerts, so abuse that spikes Auth/Storage usage is noticed.
- Authentication → Users: periodically review new accounts with unverified emails (direct
  sign-ups that never reached the app).

---

## 3. Rules files (DEPLOY)

| File | Purpose | Tested by |
|---|---|---|
| `storage.rules` | Public read of `desmos-guides/`; **create-only** uploads by verified admins (`admin` custom claim or allow-listed verified email), safe file names, image/video types and size caps; everything else denied | `scripts/storage-rules.test.mjs` (Storage emulator, 7 tests) |
| `firestore.rules` | Firestore is unused: deny all client access (default and named database) | `scripts/firestore-rules.test.mjs` (Firestore emulator) |
| `firebase.json` | Maps the rules files for deployment | — |

Deploy (from a machine logged in to the project with `firebase login`):
```bash
firebase deploy --only storage,firestore:rules --project satlyprep
```
When adding an administrator, add their verified email to the list in `storage.rules` (or set the
`admin` custom claim) and redeploy, otherwise their Desmos-guide uploads are refused (they can
still paste an externally hosted URL).

Running the rules tests (scratch folder; no project dependencies are added):
```bash
npm i firebase-tools@13 @firebase/rules-unit-testing@3 firebase@10
cp <repo>/storage.rules <repo>/firestore.rules <repo>/scripts/*-rules.test.mjs .
echo '{"storage":{"rules":"storage.rules"},"emulators":{"storage":{"port":9199}}}' > firebase.json
npx firebase emulators:exec --only storage --project demo-satly "node --test storage-rules.test.mjs"
```

---

## 4. Requirements that cannot be enforced by application code

1. Limiting password guesses sent directly to Firebase Auth → App Check (Auth) + Firebase's own throttling.
2. Password strength for accounts created directly through Firebase → Password policy (2.2).
3. Hiding whether an email is registered at the Firebase level → Email enumeration protection (2.1).
4. Which providers/domains can sign in → 2.3 and 2.4.
5. Rule deployment for Storage/Firestore → section 3 (rules in this repo are only effective once deployed).
6. Token revocation checks and custom claims → Admin SDK credentials (2.7).

## 5. Verification checklist (after configuring)
- [ ] Firebase sign-up with an existing email returns a generic error (enumeration protection).
- [ ] Creating an account directly with a 6-character password is refused by Firebase.
- [ ] Only Email/Password and Google appear as enabled providers.
- [ ] `firebase deploy --only storage,firestore:rules` succeeded; a student account cannot upload to `desmos-guides/`.
- [ ] App Check dashboard shows verified requests before any enforcement is switched on.
