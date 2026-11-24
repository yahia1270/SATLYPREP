/**
 * Validates one writer's chunk files for a topic part.
 * Usage: npx tsx scripts/check-rw-part.ts <topicSlug> <part letter> <nStart> <nEnd>
 * Checks every file matching src/db/questionBank/readingWriting/generated/<topicSlug>/<part>*.ts
 */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateBank, READING_WRITING_BANK } from '../src/db/questionBank/readingWriting/index.ts';
import type { RWQuestionDef } from '../src/db/questionBank/readingWriting/types.ts';

const [topicSlug, part, startRaw, endRaw] = process.argv.slice(2);
const nStart = Number(startRaw);
const nEnd = Number(endRaw);
const base = READING_WRITING_BANK.find((b) => b.topicSlug === topicSlug);
if (!base || !part || !nStart || !nEnd) {
  console.error('Usage: npx tsx scripts/check-rw-part.ts <topicSlug> <part> <nStart> <nEnd>');
  process.exit(2);
}

const dir = resolve('src/db/questionBank/readingWriting/generated', topicSlug);
const files = readdirSync(dir).filter((f) => f.startsWith(part) && f.endsWith('.ts')).sort();
const all: RWQuestionDef[] = [];
for (const f of files) {
  const mod = await import(pathToFileURL(resolve(dir, f)).href);
  if (!Array.isArray(mod.questions)) {
    console.error(`${f}: must export "questions" array`);
    process.exit(1);
  }
  all.push(...mod.questions);
}

const problems = validateBank([{ ...base, questions: all }]);
const ns = all.map((q) => q.n);
for (let n = nStart; n <= nEnd; n++) if (!ns.includes(n)) problems.push(`missing n=${n}`);
for (const n of ns) if (n < nStart || n > nEnd) problems.push(`n=${n} outside ${nStart}-${nEnd}`);
const seenPassages = new Map<string, number>();
for (const q of all) {
  const key = q.passage.slice(0, 80).toLowerCase();
  if (seenPassages.has(key)) problems.push(`n=${q.n} passage starts like n=${seenPassages.get(key)}`);
  seenPassages.set(key, q.n);
}

const count = (k: (q: RWQuestionDef) => string) =>
  all.reduce<Record<string, number>>((a, q) => ((a[k(q)] = (a[k(q)] ?? 0) + 1), a), {});
console.log(`files: ${files.join(', ')}`);
console.log(`questions: ${all.length}`, 'difficulty:', count((q) => q.difficulty), 'answers:', count((q) => q.answer));
if (problems.length) {
  console.error(`${problems.length} problem(s):\n` + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log('OK');
