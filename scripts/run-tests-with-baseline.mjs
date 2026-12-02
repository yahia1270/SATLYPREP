// Runs the whole unit suite and compares failures with scripts/known-test-failures.txt.
//   node scripts/run-tests-with-baseline.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const baseline = new Set(
  fs
    .readFileSync(new URL('./known-test-failures.txt', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
);

const run = spawnSync('npx', ['tsx', '--test', 'src/**/*.test.ts'], {
  encoding: 'utf8',
  shell: true,
  maxBuffer: 64 * 1024 * 1024,
});
const out = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
process.stdout.write(out);

// Top-level failures are printed unindented as "✖ <name> (<ms>ms)".
const failed = new Set(
  [...out.matchAll(/^✖ (.+?) \(\d[\d.]*ms\)\s*$/gm)].map((m) => m[1]).filter((n) => n !== 'failing tests:')
);
const unexpected = [...failed].filter((n) => !baseline.has(n));
const fixed = [...baseline].filter((n) => !failed.has(n));

console.log(`\nBaseline check: ${failed.size} failing, ${baseline.size} known.`);
if (unexpected.length) {
  console.error('NEW failures:\n - ' + unexpected.join('\n - '));
}
if (fixed.length) {
  console.error('Known failures now PASS (remove from scripts/known-test-failures.txt):\n - ' + fixed.join('\n - '));
}
if (!/^ℹ tests \d+/m.test(out)) {
  console.error('Test run produced no summary: treating as failure.');
  process.exit(1);
}
process.exit(unexpected.length || fixed.length ? 1 : 0);
