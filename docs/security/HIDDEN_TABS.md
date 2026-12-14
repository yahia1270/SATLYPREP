# Hidden tabs are enforced on the server

Admin → Site settings can hide tabs for everyone. The browser sends people away from a hidden tab
(`App.tsx`, `isRouteHidden`), and since Dec 2026 the API behind the tab refuses too, with
`404 { code: "FEATURE_HIDDEN", tab }`. A change in Admin takes effect within 30 seconds
(the hidden-tab list is cached per server instance).

| Tab | Refused when hidden | Left open on purpose |
| --- | --- | --- |
| Vocabulary | all of `/api/vocab/*` | `/api/vocab/admin/*` (admin tools) |
| FLASH | all of `/api/rush/*` | |
| Full-Length Tests | all of `/api/exams/*` | `/api/exams/availability` (a count on the dashboard) |
| My Progress | `GET /api/account/skill-report` | `/api/account/analytics` (also on the dashboard) |
| Saved Questions | `GET /api/question-bank/bookmarks`, `GET /api/question-bank/mistakes`, practice in `saved` / `mistakes` mode | bookmark toggles inside any practice session |
| Study Planner | `/api/account/study-plan` | |
| Referral | `GET /api/account/referrals`, `POST .../generate`, `GET .../validate/:code` | `POST .../claim` (part of sign-up) |
| Upgrade | `POST /api/payments/create`, `POST /api/account/billing/checkout`, `POST /api/account/billing/validate-discount` | payment status, reconcile, history, cancellation, Paymob callbacks and webhooks |
| Question Bank | practice in `dynamic` / `all_topics` mode and `custom` practice with any question the student has never attempted | `overview`, `subject/:slug`, `difficulty-counts`, daily questions (shared with the dashboard and FLASH); retries of already-attempted questions; the admin Review Bank |
| Student Results | (already checked inside `studentGrades.ts`; admins can still preview) | |

Code: `src/server/middleware/hiddenTabGuard.ts` (mounted on `/api` in `server.ts` before the
routers) and the check in `POST /api/question-bank/practice/start`.
Tests: `src/server/middleware/hiddenTabGuard.test.ts`.

Everything else on the list "is this page protected on the server" was already in place: every
`/api` route that touches a student's data requires sign-in, Premium questions, explanations and
exams check the subscription on the server, and every admin endpoint requires the admin role,
two-factor and the access code (`requireAdmin`).
