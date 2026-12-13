# Trial abuse and bots: Turnstile, household limit, throwaway emails

Three layers stop people from farming free trials and bots from creating accounts. All three are
watched from **Admin > Overview > "Sign-up and trial abuse (last 7 days)"**.

| Layer | What it does | Where |
| --- | --- | --- |
| Cloudflare Turnstile | Bot check on sign-in, sign-up and free-trial start, verified on the server | `src/server/helpers/turnstile.ts`, `AuthModal.tsx`, `TrialActivationModal.tsx` |
| Household limit | At most 3 free trials per device **and** network in 30 days | `src/server/helpers/trialService.ts` (`TRIAL_HOUSEHOLD_LIMIT`) |
| Throwaway emails | Sign-ups (email/password and Google) on disposable email domains are refused | `src/lib/emailCanonical.ts`, list in `src/lib/disposableEmailDomains.generated.ts` |

## 1. Turn on Turnstile (owner, once)

The code is already in place. Until both keys are set, the bot check is **skipped** (the site keeps
working, the server logs a `[SECURITY]` warning at start-up, and the overview card shows "Off").
Once the keys are set, a missing or failed check is refused, and if Cloudflare cannot be reached the
check is refused too (students see "Please try again").

1. Sign in at dash.cloudflare.com (a free account is enough; no domain is needed for Turnstile).
2. Go to **Turnstile > Add widget**.
   - Widget name: `SatlyPrep`
   - Hostnames: `satlyprep.ai.studio` (add your own domain too if you later map one, and `localhost`
     only on a separate widget for local development)
   - Widget mode: **Managed**. Pre-clearance: **No**.
3. Create it, then copy the **Site Key** and the **Secret Key**.
4. Google Cloud console > Cloud Run > the SatlyPrep service > **Edit & deploy new revision** >
   **Variables & Secrets**, add:
   - `VITE_TURNSTILE_SITE_KEY` = the Site Key (public, safe as a plain variable)
   - `TURNSTILE_SECRET_KEY` = the Secret Key

   Deploy. Then run `bash scripts/cloud-run/move-secrets.sh` again (see
   `CLOUD_RUN_HARDENING.md`): it moves `TURNSTILE_SECRET_KEY` into Secret Manager.
5. Check: open the site signed out, choose Sign up, and the Cloudflare check appears above the
   button. Admin > Overview > the abuse card shows a number under "Bot checks failed" instead of "Off".

The keys are read at run time (`GET /api/auth/security-config`), so no rebuild is needed. If you
deploy from AI Studio, check after each deploy that both variables are still set: the overview card
says "Off" when they are not.

## 2. Watch the household limit

Every trial refused by the household rule records `TRIAL_HOUSEHOLD_LIMIT_HIT` (warning) in
`security_audit_logs`, with the student's id and email, at most once per student every 30 minutes.

- **Admin overview:** "Household limit hits" (and how many different students) for the last 7 days.
  A steady trickle is families sharing a laptop; a jump, or the same few students again and again,
  is trial farming. "Trials started" next to it gives the scale.
- **Security logs** (Admin > Security & Settings) list the individual events.
- **Cloud Run logs** (Logs Explorer), for alerts:
  ```
  resource.type="cloud_run_revision"
  textPayload:"event=TRIAL_HOUSEHOLD_LIMIT_HIT"
  ```
  The same query works for `event=SIGNUP_DISPOSABLE_EMAIL_BLOCKED` and `event=TURNSTILE_CHECK_FAILED`.
  To be emailed, use **Actions > Create log alert** on that query.

## 3. Throwaway email domains

`isDisposableEmailDomain` checks the address's domain and its parent domains against about 11,000
known throwaway domains from the community list github.com/disposable-email-domains/disposable-email-domains
(CC0, the list PyPI uses), plus our own extras. Big real providers (Gmail, Outlook, Yahoo, iCloud,
Proton and others in `NEVER_DISPOSABLE_DOMAINS`) are never blocked, whatever the list says.

- Refused at `POST /api/auth/register-attempt` (email and password) and, for **new** accounts only,
  at `POST /api/auth/session` (Google and other providers). The student sees: "Temporary or throwaway
  email addresses can't be used on SatlyPrep. Please sign up with the email you use every day, like
  Gmail or Outlook."
- **Existing accounts are untouched:** they keep signing in and keep their plan. As before, an
  account on a listed domain cannot start a *free trial*.
- Each refusal records `SIGNUP_DISPOSABLE_EMAIL_BLOCKED` (domain and sign-in method only).

Refresh the list every month or two, or when a throwaway provider gets through:

```bash
node scripts/update-disposable-domains.mjs   # rewrites src/lib/disposableEmailDomains.generated.ts
npm test                                     # emailCanonical.test.ts checks the big providers still pass
```

Commit the diff. To block one domain right away, add it to `EXTRA_DISPOSABLE_DOMAINS` in
`src/lib/emailCanonical.ts`; to unblock a real provider, add it to `NEVER_DISPOSABLE_DOMAINS`.
