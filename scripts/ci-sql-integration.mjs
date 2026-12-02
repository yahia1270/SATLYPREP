// Creates the schema in the database named by TEST_DATABASE_URL (name must contain "test") and runs
// the PostgreSQL integration test. Used by CI with a throw-away service container.
import { spawnSync } from 'node:child_process';

const url = process.env.TEST_DATABASE_URL ?? '';
if (!/^postgres(ql)?:\/\//.test(url) || !/test/i.test(new URL(url).pathname)) {
  console.error('TEST_DATABASE_URL must point at a database whose name contains "test".');
  process.exit(2);
}
const run = (args, env = {}) =>
  spawnSync('npx', args, { stdio: 'inherit', shell: true, env: { ...process.env, ...env } });
let r = run(['drizzle-kit', 'push', '--force', '--config', 'src/db/drizzle.config.ts'], { DATABASE_URL: url });
if (r.status !== 0) process.exit(r.status ?? 1);
r = run(['tsx', '--test', 'src/server/helpers/mediaSql.integration.test.ts']);
process.exit(r.status ?? 1);
