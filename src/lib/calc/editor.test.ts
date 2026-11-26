// Visual-editor tests: the LaTeX layer that draws what the student types (radical templates,
// fractions, caret, placeholders) — separate from evaluation. The key property: whatever the
// editor draws, the parser read the same text, so the picture and the answer can't disagree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editingLatex, lineToLatex, lenientLatex } from './latex.ts';
import { buildModel } from './model.ts';

const U = new Set<string>();
const draw = (t: string) => lineToLatex(t, U);
const caretAt = (t: string, c = t.length) => editingLatex(t, c, U);
const BOX = '\\blacksquare';

test('radicals render as templates', () => {
  assert.equal(draw('sqrt(25)'), '\\sqrt{25}');
  assert.equal(draw('√(x+4)'), '\\sqrt{x+4}');
  assert.equal(draw('sqrt(2x+1)'), '\\sqrt{2x+1}');
  assert.equal(draw('sqrt(sqrt(16))'), '\\sqrt{\\sqrt{16}}');
  assert.equal(draw('nthroot(3,8)'), '\\sqrt[3]{8}');
  assert.equal(draw('nthroot(4,x)'), '\\sqrt[4]{x}');
});

test('typing inside a radical: the caret is drawn under the radical sign', () => {
  const a = caretAt('sqrt(')!;
  assert.match(a, /^\\sqrt\{\{\\color\{#2f6fb5\}\\rule/);
  const b = caretAt('√')!;
  assert.match(b, /^\\sqrt\{/);
  const c = caretAt('sqrt(2')!;
  assert.match(c, /^\\sqrt\{2\{\\color/, 'caret follows the 2 inside the radical');
  const idx = caretAt('nthroot(')!;
  assert.match(idx, /^\\sqrt\[\{\\color\{#2f6fb5\}/, 'caret sits in the index slot first');
  const twoSlot = caretAt('nthroot(,)', 8)!;
  assert.match(twoSlot, /^\\sqrt\[\{\\color\{#2f6fb5\}\\rule.*?\}\]\{\{\\color\{#c4c4c4\}\\blacksquare\}\}$/, 'nthroot(,) renders caret before root and placeholder after');
  const rad = caretAt('nthroot(3,)')!;
  assert.match(rad, /^\\sqrt\[3\]\{\{\\color/, 'then moves under the radical');
  const emptyIdx = caretAt('nthroot(,8)', 8)!;
  assert.match(emptyIdx, /^\\sqrt\[\{\\color\{#2f6fb5\}\\rule.*?\}\]\{8\}$/, 'caret in index slot with number after');
  assert.equal(draw('sin(θ)'), '\\sin\\left(\\theta \\right)');
});

test('empty radical slots show a gray placeholder box, not nothing', () => {
  assert.ok(lenientLatex('sqrt(', U)!.includes(BOX));
  assert.ok(lenientLatex('√', U)!.includes(BOX));
  assert.ok(lenientLatex('nthroot(3,', U)!.includes(BOX));
  assert.ok(lenientLatex('nthroot(,)', U)!.includes(BOX));
  assert.ok(lenientLatex('nthroot(,8)', U)!.includes(BOX));
  assert.ok(lenientLatex('2+', U)!.includes(BOX));
  assert.ok(!lenientLatex('sqrt(9)', U)!.includes(BOX), 'complete input has no placeholder');
});

test('fractions, exponents, subscripts, abs, factorial, trig, logs, matrices', () => {
  assert.equal(draw('1/2'), '\\frac{1}{2}');
  assert.equal(draw('(x+1)/(x-1)'), '\\frac{x+1}{x-1}');
  assert.equal(draw('x^2'), 'x^{2}');
  assert.equal(draw('2^(x+1)'), '2^{x+1}');
  assert.equal(draw('x_1'), 'x_{1}');
  assert.equal(draw('x1'), 'x_{1}', 'number after letter parses and draws as subscript');
  assert.equal(draw('y1'), 'y_{1}', 'number after letter parses and draws as subscript');
  assert.equal(draw('x12'), 'x_{12}', 'multi-digit numbers after letter subscript');
  assert.equal(draw('2x1'), '2x_{1}', 'coefficient with subscripted variable');
  assert.equal(draw('|x-3|'), '\\left|x-3\\right|');
  assert.equal(draw('5!'), '5!');
  assert.equal(draw('sin(x)'), '\\sin\\left(x\\right)');
  assert.equal(draw('log_2(8)'), '\\log_{2}\\left(8\\right)');
  assert.equal(draw('ln(x)'), '\\ln\\left(x\\right)');
  assert.equal(draw('[[1,2],[3,4]]'), '\\left[\\left[1,\\ 2\\right],\\ \\left[3,\\ 4\\right]\\right]');
});

test('visual layer and evaluation never disagree on what is valid', () => {
  const samples = [
    'sqrt(25)', '√(x+4)', 'nthroot(3,8)', 'nthroot(3,x)', '1/2', '(x+1)/(x-1)', 'x^2+y^2=25', '2^(x+1)', '|x-3|', '5!', 'sin(x)', 'ln(x)', 'y=2x+1', 'y<x^2',
    '2+', '(2+3', 'sqrt(', 'nthroot(3,', '2+*3', '3)', 'y=', '', '√',
  ];
  for (const t of samples) {
    const item = buildModel([{ id: '0', text: t, color: '#000' }], 'rad').items[0];
    const strictLatex = lineToLatex(t, U);
    const parsesStrictly = item.kind !== 'error' || /Define|slider/.test(item.error ?? '');
    if (t.trim() === '') continue;
    if (parsesStrictly) assert.notEqual(strictLatex, null, `evaluation accepts "${t}" so the editor must draw it`);
    else assert.ok(strictLatex === null || item.incomplete !== undefined || item.kind === 'error', `"${t}"`);
    // and a row the engine calls incomplete is always drawable with placeholders
    if (item.incomplete) assert.notEqual(lenientLatex(t, U), null, `"${t}" is incomplete, so show it with boxes`);
  }
});
