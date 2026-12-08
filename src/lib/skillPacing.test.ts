import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSkillReport,
  defaultExpectedTimeSec,
  normalizeSkillTag,
  parseExpectedTimeSec,
  resolveExpectedTimeSec,
  resolveSkillLabel,
  type SkillAttemptInput,
} from './skillPacing.ts';

const att = (over: Partial<SkillAttemptInput>): SkillAttemptInput => ({
  skill: 'Linear equations',
  subjectSlug: 'math',
  topicName: 'Linear equations in one variable',
  isCorrect: true,
  timeSpentSec: 90,
  expectedTimeSec: 95,
  ...over,
});
const many = (n: number, over: Partial<SkillAttemptInput>) => Array.from({ length: n }, () => att(over));

test('default expected time follows SAT pace per subject and difficulty', () => {
  assert.equal(defaultExpectedTimeSec('math', 'medium'), 95);
  assert.equal(defaultExpectedTimeSec('reading-writing', 'medium'), 70);
  assert.ok(defaultExpectedTimeSec('math', 'easy') < defaultExpectedTimeSec('math', 'hard'));
  assert.equal(defaultExpectedTimeSec('reading-writing', 'weird'), 70, 'unknown difficulty -> medium');
});

test('resolveExpectedTimeSec prefers a sane per-question value', () => {
  assert.equal(resolveExpectedTimeSec({ expectedTimeSec: 120, subjectSlug: 'math', difficulty: 'easy' }), 120);
  assert.equal(resolveExpectedTimeSec({ expectedTimeSec: null, subjectSlug: 'math', difficulty: 'easy' }), 70);
  assert.equal(resolveExpectedTimeSec({ expectedTimeSec: 5, subjectSlug: 'math', difficulty: 'easy' }), 70, 'too small ignored');
  assert.equal(resolveExpectedTimeSec({ expectedTimeSec: 9999, subjectSlug: 'math', difficulty: 'easy' }), 70);
});

test('normalizeSkillTag cleans and rejects bad tags', () => {
  assert.equal(normalizeSkillTag('  Linear   equations  '), 'Linear equations');
  assert.equal(normalizeSkillTag(''), null);
  assert.equal(normalizeSkillTag(null), null);
  assert.equal(normalizeSkillTag('Systems of 2 linear equations (graphs)'), 'Systems of 2 linear equations (graphs)');
  assert.equal(normalizeSkillTag('<script>alert(1)</script>'), undefined);
  assert.equal(normalizeSkillTag('x'.repeat(121)), undefined);
  assert.equal(normalizeSkillTag(42), undefined);
});

test('parseExpectedTimeSec accepts whole seconds in range only', () => {
  assert.equal(parseExpectedTimeSec('90'), 90);
  assert.equal(parseExpectedTimeSec(90), 90);
  assert.equal(parseExpectedTimeSec(''), null);
  assert.equal(parseExpectedTimeSec(undefined), null);
  assert.equal(parseExpectedTimeSec('9'), undefined);
  assert.equal(parseExpectedTimeSec('601'), undefined);
  assert.equal(parseExpectedTimeSec('1.5'), undefined);
  assert.equal(parseExpectedTimeSec('-30'), undefined);
});

test('resolveSkillLabel falls back to the topic name', () => {
  assert.equal(resolveSkillLabel(null, 'Ratios'), 'Ratios');
  assert.equal(resolveSkillLabel('  ', 'Ratios'), 'Ratios');
  assert.equal(resolveSkillLabel('Unit conversion', 'Ratios'), 'Unit conversion');
});

test('empty input gives an empty report', () => {
  const r = buildSkillReport([]);
  assert.equal(r.totalAttempts, 0);
  assert.deepEqual(r.skills, []);
  assert.equal(r.pacing.status, 'not_enough_data');
});

test('low accuracy marks a skill weak and lists it first', () => {
  const r = buildSkillReport([
    ...many(4, { skill: 'Strong skill', isCorrect: true }),
    ...many(1, { skill: 'Weak skill', isCorrect: true }),
    ...many(4, { skill: 'Weak skill', isCorrect: false }),
  ]);
  assert.equal(r.skills[0].skill, 'Weak skill');
  assert.equal(r.skills[0].mastery, 'weak');
  assert.equal(r.skills[0].accuracyPct, 20);
  assert.equal(r.skills[1].mastery, 'strong');
  assert.deepEqual(r.weakAreas.map((s) => s.skill), ['Weak skill']);
});

test('fewer than 3 answers is not enough data and never a weak area', () => {
  const r = buildSkillReport(many(2, { skill: 'Tiny', isCorrect: false }));
  assert.equal(r.skills[0].mastery, 'not_enough_data');
  assert.equal(r.weakAreas.length, 0);
});

test('slow pacing is detected against the expected time', () => {
  const r = buildSkillReport(many(5, { skill: 'Slow', timeSpentSec: 200, expectedTimeSec: 95 }));
  assert.equal(r.skills[0].pacing, 'slow');
  assert.equal(r.pacing.status, 'slow');
  assert.deepEqual(r.pacing.slowSkills, ['Slow']);
  assert.match(r.pacing.advice, /more time/);
});

test('fast and accurate is on pace, fast and inaccurate is rushing', () => {
  const fastGood = buildSkillReport(many(5, { timeSpentSec: 30, isCorrect: true }));
  assert.equal(fastGood.skills[0].pacing, 'on_pace');
  const fastBad = buildSkillReport([
    ...many(2, { timeSpentSec: 30, isCorrect: true }),
    ...many(3, { timeSpentSec: 30, isCorrect: false }),
  ]);
  assert.equal(fastBad.skills[0].pacing, 'rushing');
  assert.equal(fastBad.weakAreas.length, 1);
});

test('untimed answers count for accuracy but not for pacing', () => {
  const r = buildSkillReport(many(5, { timeSpentSec: null }));
  assert.equal(r.skills[0].attempts, 5);
  assert.equal(r.skills[0].avgTimeSec, null);
  assert.equal(r.skills[0].pacing, 'not_enough_data');
});

test('same skill name in two subjects stays separate', () => {
  const r = buildSkillReport([
    ...many(3, { skill: 'Inferences', subjectSlug: 'math' }),
    ...many(3, { skill: 'Inferences', subjectSlug: 'reading-writing' }),
  ]);
  assert.equal(r.skills.length, 2);
});
