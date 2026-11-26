// Evaluation-engine tests: roots, fractions, exponents, nesting, variables/sliders, tables,
// invalid syntax, empty input and friendly errors. (The visual editor is tested in editor.test.ts.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, type ModelItem } from './model.ts';

const rows = (lines: string[], mode: 'rad' | 'deg' = 'rad', lists: Record<string, number[]> = {}, complex = false): ModelItem[] =>
  buildModel(lines.map((t, i) => ({ id: String(i), text: t, color: '#000' })), mode, lists, complex).items;
const one = (t: string, mode: 'rad' | 'deg' = 'rad') => rows([t], mode)[0];
const near = (a: number | undefined, b: number, tol = 1e-9) => assert.ok(a !== undefined && Math.abs(a - b) < tol, `${a} !≈ ${b}`);

test('square roots: typed, symbol, nested, with expressions', () => {
  assert.equal(one('sqrt(25)').value, 5);
  assert.equal(one('√25').value, 5);
  assert.equal(one('√(25)').value, 5);
  assert.equal(one('sqrt(sqrt(16))').value, 2);
  assert.equal(one('√(√(81))').value, 3);
  near(one('sqrt(2)*sqrt(2)').value, 2);
  assert.equal(one('sqrt(9+16)').value, 5);
  const g = one('y=sqrt(x+4)');
  assert.equal(g.kind, 'explicit-y');
  assert.equal(g.fx!(5), 3);
  assert.ok(Number.isNaN(g.fx!(-5)), 'outside the domain is NaN (a gap), not a crash');
  const g2 = one('y=sqrt(2x+1)');
  assert.equal(g2.fx!(4), 3);
});

test('square roots: negative radicand and empty radical are clear errors', () => {
  assert.match(one('sqrt(-4)').error!, /negative/);
  assert.match(one('sqrt()').error!, /needs one input/);
  for (const t of ['√', 'sqrt(', '√(']) {
    const it = one(t);
    assert.equal(it.kind, 'error', t);
    assert.equal(it.incomplete, true, `${t} is "incomplete" (shown only after leaving the row)`);
    assert.match(it.error!, /square root/);
  }
});

test('nthroot(n, x): index first, cube and higher roots, odd roots of negatives', () => {
  assert.equal(one('nthroot(3,8)').value, 2);
  assert.equal(one('nthroot(4,16)').value, 2);
  assert.equal(one('nthroot(3,-8)').value, -2);
  assert.equal(one('nthroot(5,-32)').value, -2);
  near(one('nthroot(3,27)').value, 3);
  near(one('nthroot(6,64)').value, 2);
  const g = one('y=nthroot(3,x)');
  assert.equal(g.kind, 'explicit-y');
  near(g.fx!(8), 2);
  near(g.fx!(-27), -3);
});

test('nthroot: invalid inputs give specific errors', () => {
  assert.match(one('nthroot(2,-16)').error!, /even root/i);
  assert.match(one('nthroot(0,5)').error!, /index can’t be 0/);
  assert.match(one('nthroot(3)').error!, /nthroot\(n, x\)/);
  for (const t of ['nthroot', 'nthroot(', 'nthroot(3', 'nthroot(3,']) {
    const it = one(t);
    assert.equal(it.kind, 'error', t);
    assert.match(it.error!, /Finish the root|incomplete/i, t);
    assert.equal(it.incomplete, true, t);
  }
});

test('fractions, exponents and nested expressions', () => {
  near(one('1/2+1/3').value, 5 / 6);
  near(one('(1+2)/(3+4)').value, 3 / 7);
  assert.equal(one('2^3^2').value, 512, 'right-associative');
  assert.equal(one('(-2)^2').value, 4);
  assert.equal(one('-2^2').value, -4);
  assert.equal(one('2^-2').value, 0.25);
  assert.equal(one('2^(1+2)').value, 8);
  near(one('((2+3)*(4-1))/5').value, 3);
  near(one('sqrt((3^2+4^2))/(1+1)').value, 2.5);
  assert.equal(one('|3-8|').value, 5);
  assert.equal(one('abs(-2)^3').value, 8);
  assert.equal(one('5!/(3!*2!)').value, 10);
  near(one('log(1000)+ln(e)').value, 4);
});

test('validation: empty, incomplete, parentheses, operators', () => {
  assert.equal(one('').kind, 'empty');
  assert.equal(one('   ').kind, 'empty');
  assert.equal(one('2+').incomplete, true);
  const open = one('(2+3');
  assert.match(open.error!, /parenthesis is missing/);
  assert.equal(open.incomplete, true);
  assert.match(one('3)').error!, /without a matching \(/);
  assert.match(one('2+*3').error!, /needs a number or expression on both sides/);
  assert.match(one('sin(').error!, /./);
  assert.ok(!one('2+*3').incomplete, 'a wrong operator is not "incomplete"');
});

test('validation: division by zero and invalid arguments', () => {
  assert.match(one('1/0').error!, /Division by zero/);
  assert.match(one('5/(3-3)').error!, /Division by zero/);
  assert.match(one('0/0').error!, /0 ÷ 0/);
  assert.match(one('ln(0)').error!, /positive/);
  assert.match(one('log(-5)').error!, /positive/);
  assert.match(one('asin(2)').error!, /between −1 and 1/);
  assert.match(one('(-4)!').error!, /Factorials/);
  assert.match(one('2.5!').error!, /whole numbers/);
  assert.match(one('0^(-1)').error!, /negative power/);
  assert.match(one('(-8)^(1/2)').error!, /no real value/);
  // graphs with holes are fine: only constant expressions are rejected
  assert.equal(one('y=1/x').kind, 'explicit-y');
});

test('validation: undefined variables', () => {
  const it = one('y=kx+1');
  assert.equal(it.kind, 'error');
  assert.deepEqual(it.missing, ['k']);
  assert.match(it.error!, /Define k/);
  assert.deepEqual(one('a+1').missing, ['a']);
});

test('sliders: automatic variable detection', () => {
  assert.deepEqual(one('y=ax+b').missing, ['a', 'b']);
  assert.deepEqual(one('y=x^2+k').missing, ['k']);
  assert.deepEqual(one('y=a*x^2+b*x+c').missing, ['a', 'b', 'c']);
  // function names and constants are never slider variables
  for (const t of ['y=2^x', 'y=sin(x)', 'y=e^x', 'y=pi*x', 'y=ln(x)', 'y=sqrt(x)', 'y=abs(x)', 'y=nthroot(3,x)', 'y=tau*x', 'y=cos(x)+tan(x)']) {
    assert.deepEqual(one(t).missing, [], t);
    assert.equal(one(t).kind, 'explicit-y', t);
  }
});

test('sliders: defining the variable updates the graph immediately', () => {
  const at = (a: number) => rows([`a=${a}`, 'y=a*x+1'])[1];
  assert.equal(at(2).fx!(3), 7);
  assert.equal(at(-1).fx!(3), -2);
  const all = rows(['a=2', 'b=3', 'c=1', 'y=a*x^2+b*x+c'])[3];
  assert.equal(all.fx!(2), 15);
  assert.equal(rows(['a=2', 'y=ax'])[0].isSlider, true);
  assert.equal(rows(['b=2a', 'a=1'])[0].isSlider, false, 'a computed value is not a slider');
});

test('sliders: removing the definition brings the slider prompt back', () => {
  assert.deepEqual(rows(['y=ax'])[0].missing, ['a']);
  assert.deepEqual(rows(['', 'y=ax'])[1].missing, ['a']);
});

test('tables: the word "table" is not a math expression', () => {
  const it = one('table');
  assert.equal(it.kind, 'error');
  assert.equal(it.hint, 'table');
  assert.deepEqual(it.missing, [], 'no t, a, b, l sliders offered');
  assert.match(it.error!, /press \+ and choose Table/);
  assert.equal(one('Table').hint, 'table');
  assert.equal(one('abcd').hint, undefined);
  assert.deepEqual(one('abcd').missing, []);
  // short words still work as products of variables
  assert.deepEqual(one('tab').missing, ['t', 'a', 'b']);
});

test('tables: data lists feed statistics, regression and plotting', () => {
  const lists = { x_1: [1, 2, 3, 4], y_1: [2, 4, 6, 8] };
  const r = rows(['mean(y_1)', 'y_1 ~ m x_1 + b', 'x_1+y_1'], 'rad', lists);
  assert.equal(r[0].value, 5);
  assert.equal(r[1].kind, 'fit');
  near(r[1].fit!.params.m, 2, 1e-6);
  assert.deepEqual(r[2].list, [3, 6, 9, 12]);
  // two tables at once
  const two = rows(['mean(y_2)'], 'rad', { ...lists, x_2: [0, 1], y_2: [10, 20] });
  assert.equal(two[0].value, 15);
});

test('safety: input is parsed, never executed', () => {
  const g = globalThis as Record<string, unknown>;
  g.__x = 0;
  for (const evil of ['globalThis.__x=1', 'constructor', '(()=>{globalThis.__x=1})()', 'sqrt(`${globalThis.__x=1}`)']) rows([evil]);
  assert.equal(g.__x, 0);
  delete g.__x;
});
