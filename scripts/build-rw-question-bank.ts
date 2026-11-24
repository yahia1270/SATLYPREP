/**
 * Validates the Reading & Writing question bank and writes import-ready files:
 *   question-banks/reading-writing-qb.csv   -> Admin Dashboard > Questions > Import (CSV)
 *   question-banks/reading-writing-qb.json  -> Admin Dashboard > Questions > Import (JSON)
 *
 * Usage: npm run qb:rw:build
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  READING_WRITING_BANK,
  toImportRows,
  validateBank,
  type RWImportRow,
} from '../src/db/questionBank/readingWriting/index.ts';

const HEADERS: (keyof RWImportRow)[] = [
  'code', 'subjectSlug', 'domainSlug', 'topicSlug', 'difficulty', 'passageText', 'promptText',
  'choiceA', 'choiceB', 'choiceC', 'choiceD', 'correctChoice', 'explanation',
  'hintA', 'hintB', 'hintC', 'hintD', 'isPublished', 'isPremium', 'subtopic', 'sourceInfo',
];

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const problems = validateBank();
if (problems.length) {
  console.error(`Question bank failed validation (${problems.length} problem(s)):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

const rows = toImportRows();
const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'question-banks');
mkdirSync(outDir, { recursive: true });

const csv = [HEADERS.join(','), ...rows.map((r) => HEADERS.map((h) => csvCell(r[h])).join(','))].join('\r\n');
writeFileSync(resolve(outDir, 'reading-writing-qb.csv'), `﻿${csv}\r\n`, 'utf8');
writeFileSync(resolve(outDir, 'reading-writing-qb.json'), `${JSON.stringify(rows, null, 2)}\n`, 'utf8');

const tally = (key: (r: RWImportRow) => string) =>
  rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [key(r)]: (acc[key(r)] ?? 0) + 1 }), {});

console.log(`Wrote ${rows.length} questions across ${READING_WRITING_BANK.length} topics to ${outDir}`);
console.log('By topic:', tally((r) => r.topicSlug));
console.log('By difficulty:', tally((r) => r.difficulty));
console.log('By answer:', tally((r) => r.correctChoice));
