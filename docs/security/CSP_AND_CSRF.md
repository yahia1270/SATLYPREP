# Content Security Policy and CSRF protection

## Why both matter here

On https the session cookie is `SameSite=None` (so the app also works inside an AI Studio
preview frame). That means a browser sends it with requests that *other* sites start, so the
server has to tell real app requests from forged ones (CSRF). The Content Security Policy (CSP)
limits what a page can run if someone manages to inject HTML (for example through question
content), so injected markup cannot run script.

## CSRF (`src/server/helpers/csrf.ts`)

Applied to every `POST`, `PUT`, `PATCH` and `DELETE` under `/api` by `csrfProtectionMiddleware`,
and again inside `requireAuth` for cookie sessions:

1. If the request's `Origin` (or, without one, `Referer`) is another site, or `null`, it is
   refused. This holds whether or not the user is signed in.
2. With neither header, it must carry `X-Requested-With: XMLHttpRequest`, which another site's page
   cannot add without passing the CORS preflight. **New:** this used to apply only to requests with
   a session cookie.
3. A request that relies on the session cookie (no `Authorization: Bearer`) must send the
   `satly_csrf` cookie's value in `X-CSRF-Token`. **New:** the check used to be skipped whenever the
   `satly_csrf` cookie was missing. Every sign-in sets that cookie, so real users always have it; if
   it is ever gone, the app calls `GET /api/auth/csrf` for a fresh one and retries once.

Exempt: `/api/webhooks/*` (they verify the provider's signature) and
`/api/csp-report` (it only logs). Blocked requests return `403 {code: "CSRF_FAILED"}` and are
logged as `CSRF_BLOCKED` (once per network and reason every 10 minutes).

## CSP (`src/server/middleware/contentSecurityPolicy.ts`)

Two headers on every response:

- **`Content-Security-Policy` (enforced).** Inline `<script>` and inline event handlers
  (`onclick=`, `onerror=`) are refused in production. **New:** `'unsafe-inline'` used to be
  allowed for scripts. The only inline script the app had, the dark-mode switch in `index.html`,
  moved to `public/theme-init.js`. `'unsafe-eval'` stays allowed for now (Desmos and Google
  sign-in run on the page). Scripts may come only from this site, Google/Firebase sign-in,
  Cloudflare Turnstile and Desmos; frames from Paddle checkout (when it is on), Google, Turnstile, Desmos and
  the video players; form posts only to this site. `object-src 'none'`, `base-uri 'self'` and `frame-ancestors` (clickjacking)
  are unchanged.
- **`Content-Security-Policy-Report-Only` (the next step, nothing is blocked).** The same policy
  without `'unsafe-eval'`, with connections limited to this site, Google APIs, Firebase,
  Turnstile, Desmos and the Neon realtime URL, and without Google Fonts (the fonts are bundled).
  Browsers report what it *would* block.

Reports from both go to `POST /api/csp-report` and appear in the security log as `CSP_VIOLATION`
(`warning` for the enforced policy, meaning something was really blocked; `info` for report-only).
Each distinct directive + blocked origin is logged at most once an hour per instance. Only origins
and page paths are kept, never full URLs or query strings.

### After deploying

1. Sign in with Google and with email, start a checkout until Paddle's checkout opens, open the
   Desmos calculator, and play a lesson video. Each should work as before.
2. Watch the security log for `CSP_VIOLATION` with severity `warning`. One means the enforced
   policy blocked something real: set `CSP_ALLOW_INLINE_SCRIPTS=true` on Cloud Run to restore the
   old behaviour while it is fixed, if the blocked item is an inline script.
3. After a week or two, look at the `info` reports. If none come from real pages (browser
   extensions also cause reports; their blocked origin is `chrome-extension` or similar), the
   report-only policy can replace the enforced one.

Local development (`npm run dev`) still allows inline script, because Vite's hot reload needs it,
and sends no report-only header.
