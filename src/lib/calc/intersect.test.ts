// Intersection detection: every case asserts real coordinates, not just "a marker appeared".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildModel } from './model.ts';
import { curvesFrom, findIntersections, type Window } from './intersect.ts';

const VIEW: Window = { xmin: -10, xmax: 10, ymin: -10, ymax: 10 };
const run = (lines: string[], view: Window = VIEW, mode: 'rad' | 'deg' = 'rad') => {
  const items = buildModel(lines.map((t, i) => ({ id: `r${i}`, text: t, color: '#000' })), mode).items;
  return findIntersections(curvesFrom(items), view);
};
const pts = (lines: string[], view?: Window) =>
  run(lines, view).points.map((p) => [p.x, p.y] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const same = (got: Array<[number, number]>, want: Array<[number, number]>, tol = 1e-9) => {
  assert.equal(got.length, want.length, `expected ${JSON.stringify(want)} but got ${JSON.stringify(got)}`);
  got.forEach((p, i) => {
    assert.ok(Math.abs(p[0] - want[i][0]) <= tol * Math.max(1, Math.abs(want[i][0])), `x: ${p[0]} vs ${want[i][0]}`);
    assert.ok(Math.abs(p[1] - want[i][1]) <= tol * Math.max(1, Math.abs(want[i][1])), `y: ${p[1]} vs ${want[i][1]}`);
  });
};

// --- the six examples from the spec -----------------------------------------------------------
test('example 1: x+y=6 and x=4 → (4, 2)', () => same(pts(['x+y=6', 'x=4']), [[4, 2]]));
test('example 2: y=x^2 and y=4 → (-2, 4), (2, 4)', () => same(pts(['y=x^2', 'y=4']), [[-2, 4], [2, 4]]));
test('example 3: y=2x+1 and y=-x+7 → (2, 5)', () => same(pts(['y=2x+1', 'y=-x+7']), [[2, 5]]));
test('example 4: y=x^2 and y=x^2+2 → none', () => {
  const r = run(['y=x^2', 'y=x^2+2']);
  assert.equal(r.points.length, 0);
  assert.equal(r.coincident.length, 0);
});
test('example 5: y=x^2 and y=2x → (0, 0), (2, 4)', () => same(pts(['y=x^2', 'y=2x']), [[0, 0], [2, 4]]));
test('example 6: x=3 and y=5 → (3, 5)', () => same(pts(['x=3', 'y=5']), [[3, 5]]));

// --- families ---------------------------------------------------------------------------------
test('three lines through one point give ONE marker listing all three curves', () => {
  const r = run(['y=x', 'y=-x+4', 'y=2x-2']);
  assert.equal(r.points.length, 1);
  same(r.points.map((p) => [p.x, p.y]), [[2, 2]]);
  assert.deepEqual([...r.points[0].ids].sort(), ['r0', 'r1', 'r2']);
});

test('two parabolas intersect twice', () => same(pts(['y=x^2', 'y=-x^2+8']), [[-2, 4], [2, 4]]));
test('parabola vs parabola with irrational points', () => {
  const p = pts(['y=x^2', 'y=-x^2+3']);
  assert.equal(p.length, 2);
  assert.ok(Math.abs(p[0][0] + Math.sqrt(1.5)) < 1e-12 && Math.abs(p[1][0] - Math.sqrt(1.5)) < 1e-12);
  assert.ok(Math.abs(p[0][1] - 1.5) < 1e-12);
});

test('tangent graphs: parabola and line touch at one point', () => {
  const r = run(['y=x^2', 'y=2x-1']);
  assert.equal(r.points.length, 1);
  assert.ok(Math.abs(r.points[0].x - 1) < 1e-9 && Math.abs(r.points[0].y - 1) < 1e-9);
  assert.equal(r.points[0].tangent, true);
  const r2 = run(['y=-(x-3)^2', 'y=0']);
  assert.equal(r2.points.length, 1);
  assert.ok(Math.abs(r2.points[0].x - 3) < 1e-8);
});

test('tangent circle and line', () => {
  const r = run(['x^2+y^2=25', 'y=5']);
  assert.equal(r.points.length, 1);
  assert.ok(Math.abs(r.points[0].x) < 1e-6 && Math.abs(r.points[0].y - 5) < 1e-9);
  const r2 = run(['x^2+y^2=25', 'x+y=5*sqrt(2)']);
  assert.equal(r2.points.length, 1);
  assert.ok(Math.abs(r2.points[0].x - 5 / Math.sqrt(2)) < 1e-6, String(r2.points[0].x));
});

test('no intersection: parallel lines, separated circles', () => {
  assert.equal(run(['y=2x+1', 'y=2x+5']).points.length, 0);
  assert.equal(run(['x^2+y^2=1', '(x-5)^2+y^2=1']).points.length, 0);
});

test('vertical and horizontal lines (and two vertical lines never meet)', () => {
  same(pts(['x=-2', 'y=3']), [[-2, 3]]);
  same(pts(['x=-2', 'y=2x+1']), [[-2, -3]]);
  assert.equal(run(['x=1', 'x=2']).points.length, 0);
  assert.equal(run(['y=1', 'y=2']).points.length, 0);
  same(pts(['x=1/3', 'y=x']), [[1 / 3, 1 / 3]]);
});

test('identical graphs are reported as coincident, never as points', () => {
  for (const pair of [['y=x^2', 'y=x^2'], ['y=2x+1', '2x+1=y'], ['x+y=6', 'y=6-x'], ['x^2+y^2=4', 'x^2+y^2=4']]) {
    const r = run(pair);
    assert.equal(r.points.length, 0, pair.join(' & '));
    assert.equal(r.coincident.length, 1, pair.join(' & '));
  }
});

test('nearly identical graphs: a 1e-6 gap is separate, a 1e-12 gap is the same graph', () => {
  const far = run(['y=x^2', 'y=x^2+0.000001']);
  assert.equal(far.points.length, 0);
  assert.equal(far.coincident.length, 0);
  const same12 = run(['y=x^2', 'y=x^2+0.000000000001']);
  assert.equal(same12.points.length, 0);
  assert.equal(same12.coincident.length, 1);
});

test('circle and line; circle and circle', () => {
  same(pts(['x^2+y^2=25', 'y=3']), [[-4, 3], [4, 3]]);
  same(pts(['x^2+y^2=25', 'x+y=7']), [[3, 4], [4, 3]]);
  same(pts(['x^2+y^2=4', '(x-2)^2+y^2=4']), [[1, -Math.sqrt(3)], [1, Math.sqrt(3)]], 1e-8);
  same(pts(['(x-1)^2+(y+2)^2=9', 'x=1']), [[1, -5], [1, 1]]);
});

test('polynomial, exponential, logarithmic and trigonometric intersections', () => {
  same(pts(['y=x^3-x', 'y=0']), [[-1, 0], [0, 0], [1, 0]]);
  same(pts(['y=2^x', 'y=8']), [[3, 8]]);
  const e = pts(['y=2^x', 'y=x+2']);
  assert.equal(e.length, 2);
  for (const [x, y] of e) { assert.ok(Math.abs(2 ** x - (x + 2)) < 1e-12 && Math.abs(y - (x + 2)) < 1e-12); }
  assert.ok(Math.abs(e[1][0] - 2) < 1e-12 && Math.abs(e[1][1] - 4) < 1e-12 && Math.abs(e[0][0] + 1.690093067619) < 1e-9);
  same(pts(['y=ln(x)', 'y=1']), [[Math.E, 1]], 1e-12);
  same(pts(['y=log(x)', 'y=2']), [[100, 2]]);
  const s = pts(['y=sin(x)', 'y=0'], { xmin: -4, xmax: 4, ymin: -2, ymax: 2 }).filter((p) => Math.abs(p[0]) < 7);
  assert.ok(s.some((p) => Math.abs(p[0] + Math.PI) < 1e-12) && s.some((p) => Math.abs(p[0]) < 1e-12) && s.some((p) => Math.abs(p[0] - Math.PI) < 1e-12));
  const c = pts(['y=sin(x)', 'y=cos(x)'], { xmin: 0, xmax: 6, ymin: -2, ymax: 2 }).filter((p) => p[0] > 0 && p[0] < 7);
  assert.ok(c.some((p) => Math.abs(p[0] - Math.PI / 4) < 1e-12 && Math.abs(p[1] - Math.SQRT1_2) < 1e-12));
  assert.ok(c.some((p) => Math.abs(p[0] - (5 * Math.PI) / 4) < 1e-12));
});

test('absolute value, piecewise and domain restrictions', () => {
  same(pts(['y=|x|', 'y=3']), [[-3, 3], [3, 3]]);
  same(pts(['y=|x-2|', 'y=x']), [[1, 1]]);
  // restricted: only the right half exists, so only (2,4) remains
  same(pts(['y=x^2 {x>0}', 'y=4']), [[2, 4]]);
});

test('false intersections are rejected: asymptotes, jumps, undefined domains', () => {
  assert.equal(run(['y=1/x', 'y=0']).points.length, 0, 'asymptote ≠ root');
  const tn = run(['y=tan(x)', 'y=100']).points.filter((p) => Math.abs(p.x) < 1e4);
  assert.ok(tn.length >= 5 && tn.every((p) => Math.abs(p.y - 100) < 1e-9 && Math.abs(Math.tan(p.x) - 100) < 1e-6), 'every reported root really is a root (no pole artefacts)');
  assert.ok(tn.some((p) => Math.abs(p.x - Math.atan(100)) < 1e-12));
  assert.equal(run(['y=floor(x)', 'y=0.5']).points.length, 0, 'a jump is not a crossing');
  assert.equal(run(['y=sqrt(x)', 'y=-1']).points.length, 0);
  same(pts(['y=ln(x)', 'y=-20']), [[Math.exp(-20), -20]], 1e-9);
  same(pts(['y=1/x', 'y=x']), [[-1, -1], [1, 1]]);
  same(pts(['y=sqrt(x)', 'y=x']), [[0, 0], [1, 1]]);
});

test('negative, fractional, very large and very small coordinates', () => {
  same(pts(['y=3x+7', 'y=-2x-3']), [[-2, 1]]);
  same(pts(['y=2x', 'y=-x+1']), [[1 / 3, 2 / 3]]);
  same(pts(['y=x', 'y=1000000']), [[1e6, 1e6]]);
  same(pts(['y=x', 'y=123456789']), [[123456789, 123456789]]);
  same(pts(['y=x', 'y=0.000000001']), [[1e-9, 1e-9]], 1e-6);
  same(pts(['y=x^2', 'y=1000000']), [[-1000, 1e6], [1000, 1e6]]);
  same(pts(['y=0.001x', 'y=0.002']), [[2, 0.002]]);
});

test('intersections outside the viewport are still found (so panning reveals them)', () => {
  same(pts(['y=x', 'y=x^2-20x+100+x'], { xmin: -1, xmax: 1, ymin: -1, ymax: 1 }), [[10, 10]]);
  same(pts(['x+y=100', 'x=50'], { xmin: -2, xmax: 2, ymin: -2, ymax: 2 }), [[50, 50]]);
});

test('zooming in: a tiny viewport still resolves precisely', () => {
  const tiny: Window = { xmin: 1.9999, xmax: 2.0001, ymin: 4.9999, ymax: 5.0001 };
  same(pts(['y=2x+1', 'y=-x+7'], tiny), [[2, 5]]);
  same(pts(['x^2+y^2=25', 'y=3'], { xmin: 3.99, xmax: 4.01, ymin: 2.99, ymax: 3.01 }).filter((p) => p[0] > 0), [[4, 3]]);
});

test('resizing the view (different aspect ratios) does not change the coordinates', () => {
  for (const v of [{ xmin: -20, xmax: 20, ymin: -5, ymax: 5 }, { xmin: -3, xmax: 3, ymin: -30, ymax: 30 }, { xmin: 0, xmax: 40, ymin: 0, ymax: 40 }]) {
    same(pts(['y=x^2', 'y=2x'], v), [[0, 0], [2, 4]]);
  }
});

test('sliders: intersections follow the slider value', () => {
  const at = (k: number) => {
    const items = buildModel([{ id: 's', text: `k=${k}`, color: '#000' }, { id: 'a', text: 'y=x^2', color: '#000' }, { id: 'b', text: 'y=k', color: '#000' }], 'rad').items;
    return findIntersections(curvesFrom(items), VIEW).points.map((p) => [p.x, p.y] as [number, number]).sort((a, b) => a[0] - b[0]);
  };
  same(at(4), [[-2, 4], [2, 4]]);
  same(at(9), [[-3, 9], [3, 9]]);
  same(at(0).map((p) => [p[0], p[1]] as [number, number]), [[0, 0]], 1e-6);
  assert.equal(at(-1).length, 0);
  const m = buildModel([{ id: 's', text: 'm=2', color: '#000' }, { id: 'a', text: 'y=mx', color: '#000' }, { id: 'b', text: 'x+y=9', color: '#000' }], 'rad').items;
  same(findIntersections(curvesFrom(m), VIEW).points.map((p) => [p.x, p.y] as [number, number]), [[3, 6]]);
});

test('hidden and broken expressions are ignored; nothing throws', () => {
  const items = buildModel([
    { id: 'a', text: 'y=x', color: '#000' },
    { id: 'b', text: 'y=2', color: '#000', hidden: true },
    { id: 'c', text: 'y=', color: '#000' },
    { id: 'd', text: 'y=sqrt(x', color: '#000' },
    { id: 'e', text: 'y=3', color: '#000' },
  ], 'rad').items;
  const r = findIntersections(curvesFrom(items), VIEW);
  assert.deepEqual(r.points.map((p) => [p.x, p.y]), [[3, 3]]);
});

test('inequality boundaries and regression-style extra curves intersect too', () => {
  same(pts(['y<2x+1', 'y=-x+7']), [[2, 5]]);
  same(pts(['y>=x^2', 'y=4']), [[-2, 4], [2, 4]]);
  const items = buildModel([{ id: 'a', text: 'y=x', color: '#000' }], 'rad').items;
  const r = findIntersections(curvesFrom(items, [{ id: 'fit', color: '#f00', fx: (x) => 2 * x - 3 }]), VIEW);
  same(r.points.map((p) => [p.x, p.y] as [number, number]), [[3, 3]]);
});

test('many curves stay fast', () => {
  const lines = Array.from({ length: 12 }, (_, i) => `y=${i + 1}x-${i}`);
  const t0 = Date.now();
  const r = run(lines);
  assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0}ms`);
  same(r.points.map((p) => [p.x, p.y] as [number, number]), [[1, 1]]); // all pass through (1,1)
  assert.equal(r.points[0].ids.length, 12);
  const t1 = Date.now();
  run(['x^2+y^2=25', '(x-3)^2+y^2=16', 'x^2/4+y^2/9=1', 'y=sin(x)', 'y=x^3/10', 'x+y=2']);
  assert.ok(Date.now() - t1 < 2500, `mixed set took ${Date.now() - t1}ms`);
});

test('infinitely many crossings are capped, nearest the viewport first', () => {
  const r = run(['y=sin(x)', 'y=2^x', 'y=0.001']);
  assert.ok(r.points.length <= 300);
  const near = r.points.filter((p) => Math.abs(p.x) < 10);
  assert.ok(near.length >= 3, 'the visible crossings are kept');
});

test('tangency flags: touching graphs are tangent, crossing graphs are not', () => {
  const tan = run(['y=x^2', 'y=2x-1']).points[0];
  assert.equal(tan.tangent, true);
  const cross = run(['y=x^2', 'y=2x']).points;
  assert.ok(cross.every((p) => !p.tangent));
  assert.equal(run(['x^2+y^2=25', 'y=5']).points[0].tangent, true);
});
