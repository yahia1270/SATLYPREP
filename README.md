# SatlyPrep

Digital SAT prep platform: practice questions, full-length prediction tests, a built-in graphing calculator, and an admin panel for managing content.

🌐 Live site: [satlyprep.ai.studio](https://satlyprep.ai.studio)

## Why SatlyPrep?

Quality SAT prep is often expensive and locked behind paywalls, especially for students in Egypt and the wider region. SatlyPrep gives students realistic practice that matches the format of the Digital SAT.

## Features

- **Question bank:** SAT Math and Reading & Writing questions, organized by domain and skill.
- **Prediction tests:** full-length tests modeled on the real Digital SAT structure.
- **Student view:** practice sets, timed drills, vocabulary and tests in a clean, exam-style interface.
- **Calculator:** a local graphing calculator with no third-party API, see [docs/CALCULATOR.md](docs/CALCULATOR.md).
- **Admin panel:** add, edit, import and manage questions, tests, users, discounts and payments.

## Tech stack

| Part | What it uses |
|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS 4, KaTeX |
| Server | Node.js and Express (`server.ts`, run with `tsx`), hosted on Google Cloud Run |
| Database | PostgreSQL on Neon, through `pg` and Drizzle ORM |
| Sign-in | Firebase Authentication (client SDK, plus `firebase-admin` on the server) |
| Payments | Paymob (EGP) and Paddle (USD), see [docs/PADDLE.md](docs/PADDLE.md) |
| Tests | Node's built-in test runner, PostgreSQL in CI, Playwright for browser checks |

## Getting started

### Prerequisites

- Node.js 22 (the version CI uses; Vite 8 needs 20.19 or newer)
- npm
- A PostgreSQL database (a Neon branch works) for anything that signs in or saves data

### Run locally

```bash
git clone https://github.com/yahia1270/satlyprep.git
cd satlyprep
npm install
cp .env.example .env   # then fill in the values you need
npm run dev
```

`npm run dev` starts the Express server with the Vite dev server inside it. Every setting is described in [`.env.example`](.env.example); at minimum set `DATABASE_URL`. Never commit `.env`.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Server and Vite dev server with hot reload |
| `npm run build` | Production build of the frontend into `dist/` |
| `npm start` | Production server (serves `dist/`, so run `npm run build` first) |
| `npm run lint` | Type check (`tsc --noEmit`) |
| `npm test` | Every `src/**/*.test.ts` file. Database tests run only when `TEST_DATABASE_URL` points at a database whose name contains `test` |
| `npm run test:e2e` | Calculator browser tests (skipped when Playwright's Chromium isn't installed) |
| `npm run test:sql` | Creates the schema in the test database and runs the SQL integration test |
| `npm run test:storage-rules` | Firebase Storage rules in the emulator (needs Java) |

CI (`.github/workflows/ci.yml`) runs the dependency check, type check, full test suite with PostgreSQL, and build on every pull request.

## Project layout

```text
server.ts              Express entry point: security middleware, API routes, frontend
src/
  main.tsx, App.tsx    React entry and app shell
  pages/               One file per screen
  components/          Shared UI (calculator/ and vocab/ have their own folders)
  context/             Auth and theme React contexts
  lib/                 Code shared by browser and server (pricing, legal text, calculator engine in calc/)
  db/                  Drizzle schema, connection pool, seeds, start-up schema checks
  server/
    routes/            API routes, one file per area (admin, auth, exams, payments, ...)
    helpers/           Server logic used by the routes
    middleware/        Rate limits, CSP/CSRF, security headers, hidden-tab guard
    services/          Paymob, Paddle, email, media storage
    testing/           Fakes used by tests
migrations/            SQL migration files, in date order
scripts/               One-off admin and maintenance scripts, plus CI helpers
docs/                  How things work (see below)
public/                Static files copied as-is into the build (icons, fonts, diagrams)
e2e/                   Browser test harness for the calculator
data/, question-bank-audit/, docs/audit/
                       Notes and tools from past question-bank audits (answer files are not in git)
```

## Docs

- Security: [docs/security/](docs/security/) has one page per protection (rate limits, CSP and CSRF, sign-out, log redaction, answer files, and more).
- Payments: [docs/PADDLE.md](docs/PADDLE.md)
- Share image, sitemap and robots.txt: [docs/SEO.md](docs/SEO.md)
- Accessibility and the 404 page: [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)
- Calculator: [docs/CALCULATOR.md](docs/CALCULATOR.md)

Question banks, prediction tests and other files with correct answers are kept out of git on purpose; see [docs/security/ANSWER_FILES.md](docs/security/ANSWER_FILES.md).

## Contributing

Contributions are welcome! You can help by:

- Reporting bugs or wrong answers in the question bank (open an Issue)
- Suggesting better questions or explanations
- Improving the UI or adding new features

To contribute code:

1. Fork the repo
2. Create a branch: `git checkout -b feature/your-feature`
3. Check that `npm run lint` and `npm test` pass
4. Commit, push and open a pull request

## Roadmap

- ☐ Adaptive practice based on student weak areas
- ☐ Detailed score analytics
- ☐ More prediction tests

## Author

Yahya Ahmed ([@yahia1270](https://github.com/yahia1270))

## License

This project is licensed under the MIT License.

SAT® is a registered trademark of the College Board, which is not affiliated with and does not endorse this project.
