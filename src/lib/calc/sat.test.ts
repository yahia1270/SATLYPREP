// SAT compatibility suite: representative Digital SAT Math tasks run through the real engine.
// Run with: npm test   (node:test via tsx — no extra dependencies)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildModel } from './model.ts';
import { solveEquation, keyPoints, intersections, regress } from './analysis.ts';

const M = (lines: string[], mode: 'rad' | 'deg' = 'rad', lists: Record<string, number[]> = {}) =>
  buildModel(lines.map((t, i) => ({ id: String(i), text: t, color: '#000' })), mode, lists).items;
const near = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b}`);

test('systems of equations: intersection of two lines', () => {
  // 3x + y = 7, x - y = 1  →  (2, 1)
  const [a, b] = M(['y=7-3x', 'y=x-1']);
  const pts = intersections(a.fx!, b.fx!, -20, 20);
  assert.equal(pts.length, 1);
  near(pts[0].x, 2);
  near(pts[0].y, 1);
});

test('systems: line meets parabola in two points', () => {
  const [a, b] = M(['y=x+2', 'y=x^2']);
  const xs = intersections(a.fx!, b.fx!, -20, 20).map((p) => p.x).sort((p, q) => p - q);
  assert.equal(xs.length, 2);
  near(xs[0], -1);
  near(xs[1], 2);
});

test('systems: parallel lines have no intersection', () => {
  const [a, b] = M(['y=2x+1', 'y=2x+5']);
  assert.equal(intersections(a.fx!, b.fx!, -20, 20).length, 0);
});

test('quadratic equations: roots, double root, no real root', () => {
  const root = (t: string) => {
    const it = M([t])[0];
    return solveEquation((x) => it.hxy!(x, 0));
  };
  assert.deepEqual(root('2x^2-8x+6=0'), [1, 3]);
  assert.deepEqual(root('x^2-6x+9=0'), [3]);
  assert.deepEqual(root('x^2+1=0'), []);
});

test('vertex and roots of y = -(x-2)^2 + 9', () => {
  const f = M(['y=-(x-2)^2+9'])[0].fx!;
  const kp = keyPoints(f, -20, 20);
  const vertex = kp.find((p) => p.kind === 'max')!;
  near(vertex.x, 2);
  near(vertex.y, 9);
  const zeros = kp.filter((p) => p.kind === 'zero').map((p) => p.x).sort((p, q) => p - q);
  near(zeros[0], -1);
  near(zeros[1], 5);
  near(kp.find((p) => p.kind === 'y-intercept')!.y, 5);
});

test('exponential functions: growth model and evaluation', () => {
  const [def, v1, v2] = M(['f(x)=500*(1.04)^x', 'f(10)', 'f(0)']);
  assert.equal(def.kind, 'funcdef');
  near(v1.value!, 500 * 1.04 ** 10, 1e-9);
  assert.equal(v2.value, 500);
  // doubling time: 2^(t/5) = 8  →  t = 15
  const eq = M(['2^(x/5)=8'])[0];
  const roots = solveEquation((x) => eq.hxy!(x, 0));
  assert.equal(roots.length, 1);
  near(roots[0], 15);
});

test('linear models: slope-intercept from two points via regression', () => {
  const r = regress('linear', [2, 6], [11, 19])!;
  near(r.params.m, 2);
  near(r.params.b, 7);
});

test('regression: quadratic, exponential, logarithmic, power recover exact models', () => {
  const xs = [1, 2, 3, 4, 5];
  const q = regress('quadratic', xs, xs.map((x) => 2 * x * x - 3 * x + 1))!;
  near(q.params.a, 2); near(q.params.b, -3); near(q.params.c, 1);
  const e = regress('exponential', xs, xs.map((x) => 4 * Math.exp(0.5 * x)))!;
  near(e.params.a, 4, 1e-5); near(e.params.b, 0.5, 1e-6);
  const l = regress('logarithmic', xs, xs.map((x) => 3 + 2 * Math.log(x)))!;
  near(l.r2, 1, 1e-9);
  const p = regress('power', xs, xs.map((x) => 2 * x ** 1.5))!;
  near(p.params.a, 2, 1e-6); near(p.params.b, 1.5, 1e-6);
});

test('regression: noisy linear data reports a sensible r', () => {
  const r = regress('linear', [1, 2, 3, 4, 5], [2.1, 3.9, 6.2, 7.8, 10.1])!;
  assert.ok(r.r! > 0.99 && r.r! <= 1);
});

test('inequalities: shading side, strictness, flipped form', () => {
  const lt = M(['y<2x-3'])[0];
  assert.equal(lt.kind, 'ineq-y');
  assert.equal(lt.shade, 'below');
  assert.equal(lt.strict, true);
  const ge = M(['y>=-x+4'])[0];
  assert.equal(ge.shade, 'above');
  assert.equal(ge.strict, false);
});

test('inequalities: a point satisfying a system is in the shared region', () => {
  const [a, b] = M(['y>x+1', 'y<=-x+7']);
  assert.ok(a.fx!(2) < 5 && b.fx!(2) >= 5); // y = 5 at x = 2 lies strictly above line 1, on line 2
});

test('circle equations: recognised, centre/radius via evaluation', () => {
  const c = M(['(x-3)^2+(y+1)^2=25'])[0];
  assert.equal(c.kind, 'relation');
  near(c.hxy!(8, -1), 0);   // (8,-1) on circle
  near(c.hxy!(3, 4), 0);    // (3,4) on circle
  assert.ok(c.hxy!(3, -1) < 0); // centre is inside
  assert.ok(c.hxy!(10, 10) > 0); // far point is outside
});

test('circle: expanded form x^2+y^2-6x+2y-15=0 matches the same circle', () => {
  const c = M(['x^2+y^2-6x+2y-15=0'])[0];
  near(c.hxy!(8, -1), 0);
  near(c.hxy!(3, 4), 0);
});

test('distance and midpoint', () => {
  const d = M(['A=(-2,3)', 'B=(4,-5)', 'distance(A,B)', 'midpoint(A,B)']);
  near(d[2].value!, 10);
  near(d[3].points![0][0], 1);
  near(d[3].points![0][1], -1);
});

test('tables and statistics: mean, median, stdev, min, max', () => {
  const lists = { x_1: [4, 8, 6, 5, 3, 9] };
  const v = (t: string) => M([t], 'rad', lists)[0].value!;
  near(v('mean(x_1)'), 35 / 6);
  near(v('median(x_1)'), 5.5);
  assert.equal(v('min(x_1)'), 3);
  assert.equal(v('max(x_1)'), 9);
  near(v('stdevp(x_1)'), Math.sqrt(((4 - 35 / 6) ** 2 + (8 - 35 / 6) ** 2 + (6 - 35 / 6) ** 2 + (5 - 35 / 6) ** 2 + (3 - 35 / 6) ** 2 + (9 - 35 / 6) ** 2) / 6));
});

test('scientific calculator: trig modes, inverse trig, logs, factorial, sci notation', () => {
  const v = (t: string, mode: 'rad' | 'deg' = 'rad') => M([t], mode)[0].value!;
  near(v('sin(90)', 'deg'), 1);
  near(v('cos(pi)'), -1);
  near(v('arcsin(0.5)', 'deg'), 30);
  near(v('arctan(1)', 'deg'), 45);
  near(v('log(1000)'), 3);
  near(v('ln(e^2)'), 2);
  assert.equal(v('5!'), 120);
  near(v('3.2*10^4'), 32000);
  near(v('sqrt(2)^2'), 2);
});

test('trig: SAT right-triangle and radian conversions', () => {
  near(M(['sin(30)'], 'deg')[0].value!, 0.5);
  near(M(['180*pi/pi'], 'rad')[0].value!, 180);
  near(M(['cos(pi/3)'], 'rad')[0].value!, 0.5);
});

test('piecewise and domain restrictions', () => {
  const f = M(['y=x {x<0}'])[0].fx!;
  assert.equal(f(-2), -2);
  assert.ok(Number.isNaN(f(2)));
  const abs = M(['y=|x-3|'])[0].fx!;
  assert.equal(abs(0), 3);
  assert.equal(abs(3), 0);
});

test('robustness: invalid input never throws and reports an error', () => {
  for (const bad of ['', '2+', '((', 'y=', 'f(x)=', 'sin(', '1/0', '√', 'x^^2', '=', 'abc(1)', '1e999999']) {
    assert.doesNotThrow(() => M([bad]), `threw on ${JSON.stringify(bad)}`);
  }
  assert.equal(M(['2+'])[0].kind, 'error');
});

test('safety: user text is never executed as JavaScript', () => {
  const g = globalThis as Record<string, unknown>;
  g.__pwned = false;
  for (const evil of ['alert(1)', 'process.exit(1)', 'constructor.constructor("globalThis.__pwned=true")()', '__proto__', 'this', 'globalThis.__pwned=true']) {
    assert.doesNotThrow(() => M([evil]));
  }
  assert.equal(g.__pwned, false);
  delete g.__pwned;
});

test('performance: pathological expressions evaluate quickly', () => {
  const t0 = Date.now();
  const it = M(['y=sin(1/x)*tan(x^3)'])[0];
  for (let i = 0; i < 20000; i++) it.fx!(-10 + i * 0.001);
  assert.ok(Date.now() - t0 < 2000, 'sampling 20k points should take < 2s');
});
