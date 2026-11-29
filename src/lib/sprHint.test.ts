import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSprHint, detectSprMistakeHint, extractSafeMethodClue } from './sprHint.ts';

test('prioritizes admin custom hint when present', () => {
  const hint = buildSprHint({
    customHint: 'Isolate $2x$ first, then divide both sides by $2$.',
    promptText: 'If 2x = 1, what is the value of x?',
    explanation: 'Divide both sides by 2 to get x = 1/2.',
    correctChoice: '1/2|0.5',
    wrongResponse: '4',
  });
  assert.equal(hint, 'Isolate $2x$ first, then divide both sides by $2$.');
});

test('combines numeric mistake diagnostic with custom hint when sign flip occurs', () => {
  const hint = buildSprHint({
    customHint: 'Substitute $x = 3$ back into the first equation.',
    promptText: 'What is the value of y?',
    explanation: 'Solving gives y = 5.',
    correctChoice: '5',
    wrongResponse: '-5',
  });
  assert.match(hint, /sign flip/i);
  assert.match(hint, /Substitute \$x = 3\$/);
});

test('detects reciprocal, percent factor-of-100, and early rounding traps', () => {
  assert.match(detectSprMistakeHint('4/3', '3/4|.75') ?? '', /reciprocal/i);
  assert.match(detectSprMistakeHint('25', '0.25') ?? '', /factor of 100/i);
  assert.match(detectSprMistakeHint('0.25', '25') ?? '', /factor of 100/i);
  assert.match(detectSprMistakeHint('0.67', '2/3|.6667') ?? '', /fill all 5 answer characters/i);
});

test('extracts first-step method clue from explanation without leaking the answer', () => {
  const clue = extractSafeMethodClue(
    'Divide both sides of 2x = 1 by 2 to get x = 1/2.',
    '1/2|0.5'
  );
  assert.equal(clue, 'Divide both sides of 2x = 1 by 2.');

  const multiStep = extractSafeMethodClue(
    'Step 1: Add the two equations to eliminate y. Step 2: Divide by 4 to find x = 7/4.',
    '7/4|1.75'
  );
  assert.equal(multiStep, 'Add the two equations to eliminate y.');
});

test('never leaks LaTeX fraction answers when extracting safe clues', () => {
  const leaked = extractSafeMethodClue(
    'Therefore, the slope is $\\frac{3}{4}$. Use point-slope form to check.',
    '3/4|0.75'
  );
  assert.equal(leaked, 'Use point-slope form to check.');
});

test('falls back to prompt-based SAT strategy hint if explanation only states the answer', () => {
  const hint = buildSprHint({
    customHint: null,
    promptText: 'What is the vertex x-coordinate of the parabola y = x^2 - 6x + 5?',
    explanation: 'The correct answer is 3.',
    correctChoice: '3',
    wrongResponse: null,
  });
  assert.match(hint, /vertex formula/i);
  assert.doesNotMatch(hint, /\b3\b/);
});
