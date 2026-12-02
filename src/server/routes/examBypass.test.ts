import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = (f: string) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const qb = read('./questionBank.ts');
const rush = read('./rush.ts');

function handlerBody(src: string, signature: string): string {
  const start = src.indexOf(signature);
  assert.ok(start >= 0, `missing handler ${signature}`);
  const next = src.indexOf('\nrouter.', start + signature.length);
  return src.slice(start, next < 0 ? undefined : next);
}

test('every endpoint that returns answers/explanations checks the active-exam lock', () => {
  const lock = /isQuestionInActiveExam|getExamLockedQuestionIds/;
  for (const sig of [
    "router.post('/practice/:sessionId/submit'",
    "router.post('/practice/:sessionId/reveal'",
    "router.get('/questions/:questionId/explanation'",
    "router.get('/mistakes'",
  ]) {
    assert.match(handlerBody(qb, sig), lock, sig);
  }
  for (const sig of ["router.post('/:sessionId/answer'", "router.get('/:sessionId',"]) {
    assert.match(handlerBody(rush, sig), lock, sig);
  }
});

test('bookmarks use the answer-permission helper, which excludes exam-locked questions', () => {
  assert.match(handlerBody(qb, "router.get('/bookmarks'"), /getPermittedAnswerQuestionIds/);
  const perms = read('../helpers/dbPermissions.ts');
  const fn = perms.slice(perms.indexOf('export async function getPermittedAnswerQuestionIds'));
  assert.match(fn.slice(0, fn.indexOf('\nexport ')), /getExamLockedQuestionIds/);
});

test('practice and FLASH start refuse or skip questions of an in-progress exam', () => {
  assert.match(handlerBody(qb, "router.post('/practice/start'"), /getExamLockedQuestionIds[\s\S]*sendExamQuestionLocked/);
  assert.match(handlerBody(rush, "router.post('/start'"), /getExamLockedQuestionIds[\s\S]*sendExamQuestionLocked/);
});

test('diagram and Desmos media routes use the authorising handler, with no blanket public cache', () => {
  assert.match(qb, /router\.get\('\/diagrams\/:id', optionalAuth, createQuestionMediaHandler\('diagram'/);
  assert.match(qb, /router\.get\('\/desmos-media\/:id', optionalAuth, createQuestionMediaHandler\('desmos'/);
  assert.equal(qb.includes("'public, max-age=86400, immutable'"), false);
});
