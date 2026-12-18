// Runs the whole unit suite (every src/**/*.test.ts) and fails on any failed or cancelled test.
//   node scripts/run-tests.mjs                 # DB-backed tests are skipped
//   TEST_DATABASE_URL=postgres://.../x_test node scripts/run-tests.mjs
//   REQUIRE_ALL_TESTS=1 ...                     # CI: a skipped test is also a failure
//
// Safety: DB-backed tests write rows. They only ever see a database named in TEST_DATABASE_URL
// whose name contains "test"; any DATABASE_URL already in the environment is removed for the run.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const env = { ...process.env };
for (const k of ['DATABASE_URL', 'DATABASE_URL_UNPOOLED', 'SQL_HOST', 'ALLOW_LEGACY_CLOUDSQL_FALLBACK']) delete env[k];
const testUrl = process.env.TEST_DATABASE_URL ?? '';
if (testUrl) {
  let ok = false;
  try {
    ok = /^postgres(ql)?:$/.test(new URL(testUrl).protocol) && /test/i.test(new URL(testUrl).pathname);
  } catch {}
  if (!ok) {
    console.error('TEST_DATABASE_URL must be a postgres URL whose database name contains "test".');
    process.exit(2);
  }
  env.DATABASE_URL = testUrl;
}

// Find the files ourselves and pass them explicitly: no shell or glob dialect can silently drop
// nested folders (CI previously ran only src/*/*.test.ts, 10 of 31 files).
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === 'node_modules' ? [] : walk(p);
    return d.name.endsWith('.test.ts') ? [p] : [];
  });
}
const expectedFiles = walk('src');

// No --test-force-exit: it can end a file before all of its tests are reported (seen: 10 of 239
// tests silently missing). Test files close their own servers and DB pools instead.
// --test-concurrency=1: DB-backed files share one database, and mediaSql.integration.test.ts
// truncates users/subjects/exams (CASCADE), which would delete rows other files are using if
// they ran at the same time. One file at a time keeps the run deterministic.
const run = spawnSync(
  process.execPath,
  ['--import', 'tsx', '--test', '--test-concurrency=1', '--test-reporter=spec', ...expectedFiles],
  { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 }
);
const out = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
process.stdout.write(out);

const stat = (name) => {
  const m = out.match(new RegExp(`^ℹ ${name} (\\d+)`, 'm'));
  return m ? Number(m[1]) : null;
};
const s = {
  tests: stat('tests'),
  pass: stat('pass'),
  fail: stat('fail'),
  cancelled: stat('cancelled'),
  skipped: stat('skipped'),
};

const problems = [];
if (s.tests === null) problems.push('the test run produced no summary');
if (run.status !== 0) problems.push(`the test runner exited with ${run.status ?? run.signal}`);
if (s.fail) problems.push(`${s.fail} failed`);
if (s.cancelled) problems.push(`${s.cancelled} cancelled (a test file ended before its tests ran)`);
if (process.env.REQUIRE_ALL_TESTS === '1' && s.skipped) problems.push(`${s.skipped} skipped`);
if (expectedFiles.length === 0) problems.push('no test files found');

console.log(
  `\nTest files: ${expectedFiles.length}. Tests: ${s.tests} (pass ${s.pass}, fail ${s.fail}, cancelled ${s.cancelled}, skipped ${s.skipped}).` +
    (env.DATABASE_URL ? ' Database tests: enabled.' : ' Database tests: skipped (set TEST_DATABASE_URL).')
);
if (problems.length) {
  console.error(`FAILED: ${problems.join('; ')}.`);
  // exitCode, not process.exit(): exiting at once can cut off the test report still being
  // written to a pipe (CI then showed "1 failed" without saying which test).
  process.exitCode = 1;
}
