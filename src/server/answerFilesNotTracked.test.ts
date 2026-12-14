import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

// Question banks and prediction tests carry the correct answer to every question, so they must
// never be committed. See docs/security/ANSWER_FILES.md.
const SPREADSHEET = /\.(csv|tsv|xlsx|xls)$/i;
const ALLOWED = new Set<string>([
  // Add a path here only for a spreadsheet that holds no answers.
]);

test('no answer spreadsheets are tracked in git', () => {
  const r = spawnSync('git', ['ls-files', '-z'], { encoding: 'utf8' });
  // Outside a git checkout (e.g. an unpacked source upload) there is nothing to check.
  if (r.status !== 0) return;
  const tracked = r.stdout.split('\0').filter((f) => SPREADSHEET.test(f) && !ALLOWED.has(f));
  assert.deepEqual(tracked, [], `Answer files must stay out of git (docs/security/ANSWER_FILES.md): ${tracked.join(', ')}`);
});

test('the audit issue list is not tracked in git', () => {
  const r = spawnSync('git', ['ls-files', 'docs/audit/fixes/issues.json'], { encoding: 'utf8' });
  if (r.status !== 0) return;
  assert.equal(r.stdout.trim(), '');
});
