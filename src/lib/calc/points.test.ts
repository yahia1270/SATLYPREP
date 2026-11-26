// Interactive points: probing, snapping, rounding, anchors that follow sliders. All numeric.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildModel } from './model.ts';
import { curvesFrom, findIntersections, type Window } from './intersect.ts';
import { applyPointAnchors, formatPoint, intersectionAnchor, nearestOnCurve, resolveAnchor, roundToPixel, roundedCurvePoint, specialPointsOn, type PointAnchor } from './points.ts';
import { PALETTE } from '../../components/calculator/types.ts';

const WIN: Window = { xmin: -10, xmax: 10, ymin: -10, ymax: 10 };
const U = 20 / 600; // world units per pixel for a 600 px wide view
const build = (lines: string[]) => buildModel(lines.map((t, i) => ({ id: `r${i}`, text: t, color: '#000' })), 'rad');
const curveMap = (lines: string[]) => new Map(curvesFrom(build(lines).items).map((c) => [c.id, c]));
const near = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

test('hovering y = 6 − x at x ≈ 4.38 gives ≈ (4.38, 1.62)', () => {
  const c = curveMap(['y=6-x']).get('r0')!;
  // pointer 6 px off the line, perpendicular to it, over the point x = 4.38
  const off = (6 * U) / Math.SQRT2;
  const p = nearestOnCurve(c, 4.38 + off, 1.62 + off, U, U)!;
  assert.ok(p, 'found');
  assert.ok(Math.abs(p.x + p.y - 6) < 1e-9, 'the result lies exactly on the line');
  const r = roundedCurvePoint(c, p.x, p.y, U, U);
  near(r.x, 4.38, 1e-6); near(r.y, 1.62, 1e-6);
  // and a pointer directly above the line finds the perpendicular foot, still on the line
  const q = nearestOnCurve(c, 4.38, 1.62 + 6 * U, U, U)!;
  assert.ok(Math.abs(q.x + q.y - 6) < 1e-9);
  assert.ok(Math.abs(p.distPx - 6) < 1e-6, 'perpendicular distance in pixels');
});

test('nearest point works for implicit equations, vertical lines, circles and curves', () => {
  const m = curveMap(['x+y=6', 'x=4', 'x^2+y^2=25', 'y=x^2']);
  // x+y=6 is implicit: perpendicular projection
  const a = nearestOnCurve(m.get('r0')!, 3.1, 3.1, U, U)!;
  near(a.x, 3, 1e-9); near(a.y, 3, 1e-9);
  // x = 4 (explicit in y)
  const b = nearestOnCurve(m.get('r1')!, 4.1, 1, U, U)!;
  near(b.x, 4); near(b.y, 1, 1e-7);
  // circle: radial projection → (3, 4) direction
  const c = nearestOnCurve(m.get('r2')!, 3.15, 4.2, U, U)!;
  near(Math.hypot(c.x, c.y), 5, 1e-9);
  near(c.x / c.y, 3 / 4, 1e-9);
  // parabola
  const d = nearestOnCurve(m.get('r3')!, 2.02, 4.1, U, U)!;
  near(d.y, d.x * d.x, 1e-9);
});

test('far from every graph there is nothing to probe', () => {
  const c = curveMap(['y=x'])!.get('r0')!;
  assert.equal(nearestOnCurve(c, 3, -5, U, U), null);
});

test('probing respects zoom: the same pointer pixels cover less world distance when zoomed in', () => {
  const c = curveMap(['y=x^2']).get('r0')!;
  const zoomedU = 0.001;
  const p = nearestOnCurve(c, 2.0002, 4.0004 + 5 * zoomedU, zoomedU, zoomedU)!;
  near(p.y, p.x * p.x, 1e-9);
  assert.ok(Math.abs(p.x - 2) < 0.01);
});

test('rounding to pixel precision', () => {
  near(roundToPixel(4.381925, 0.0333), 4.38);
  near(roundToPixel(4.381925, 0.0033), 4.382);
  near(roundToPixel(123.456, 0.5), 123.5, 1e-9);
  near(roundToPixel(1234.56, 3), 1235, 1e-9);
});

test('special points: axis crossings of x+y=6 and x=4 and a parabola vertex', () => {
  const m = curveMap(['x+y=6', 'x=4', 'y=(x-2)^2-1']);
  const sp = (id: string) => specialPointsOn(m.get(id)!, WIN).map((p) => [Number(p.x.toFixed(9)), Number(p.y.toFixed(9))]);
  const has = (arr: number[][], x: number, y: number) => arr.some((p) => Math.abs(p[0] - x) < 1e-7 && Math.abs(p[1] - y) < 1e-7);
  assert.ok(has(sp('r0'), 6, 0) && has(sp('r0'), 0, 6), 'x+y=6 crosses the axes at (6,0) and (0,6)');
  assert.ok(has(sp('r1'), 4, 0), 'x=4 crosses the x-axis at (4,0)');
  const par = sp('r2');
  assert.ok(has(par, 2, -1) && has(par, 1, 0) && has(par, 3, 0) && has(par, 0, 3), 'vertex, roots, y-intercept');
});

test('anchors: a point on y = 6 − x stays on the line; on x = 4 stays on that vertical line', () => {
  const lines = ['y=6-x', 'x=4'];
  const cm = curveMap(lines);
  const onLine: PointAnchor = { kind: 'curve', curveId: 'r0', x: 6, y: 0 };
  const onVert: PointAnchor = { kind: 'curve', curveId: 'r1', x: 4, y: 0 };
  assert.deepEqual(resolveAnchor(onLine, cm, WIN), [6, 0]);
  assert.deepEqual(resolveAnchor(onVert, cm, WIN), [4, 0]);
  // change the vertical line with a slider: k = 7
  const cm2 = curveMap(['y=6-x', 'x=k', 'k=7']);
  const moved = resolveAnchor({ kind: 'curve', curveId: 'r1', x: 4, y: 0 }, cm2, WIN)!;
  assert.deepEqual(moved, [7, 0], 'point on x = k follows the vertical line');
  // implicit x+y=6 becomes x+y=a with a slider: point projects perpendicularly and stays on it
  const cm3 = curveMap(['x+y=a', 'a=10']);
  const q = resolveAnchor({ kind: 'curve', curveId: 'r0', x: 6, y: 0 }, cm3, WIN)!;
  near(q[0] + q[1], 10, 1e-9);
});

test('intersection anchor: snaps EXACTLY to (4, 2) and follows the slider', () => {
  const lines = ['x+y=6', 'x=4'];
  const items = build(lines).items;
  const cs = curvesFrom(items);
  const found = findIntersections(cs, WIN).points;
  assert.equal(found.length, 1);
  assert.deepEqual([found[0].x, found[0].y], [4, 2], 'exact, not (3.98, 2.02)');
  const anchor = intersectionAnchor(found[0], found);
  const cm = new Map(cs.map((c) => [c.id, c]));
  assert.deepEqual(resolveAnchor(anchor, cm, WIN), [4, 2]);
  // vertical line slider changes 4 → 1 → −3
  for (const k of [1, -3, 5.5]) {
    const m2 = curveMap(['x+y=6', 'x=k', `k=${k}`]);
    // ids: r0 and r1 are unchanged, so the same anchor works
    const at = resolveAnchor(anchor, m2, WIN)!;
    near(at[0], k); near(at[1], 6 - k);
  }
});

test('intersection anchors: parabola ∩ line keeps its rank as a slider moves both points', () => {
  const base = ['y=x^2', 'y=k', 'k=4'];
  const cs = curvesFrom(build(base).items);
  const pts = findIntersections(cs, WIN).points;
  assert.equal(pts.length, 2);
  const right = intersectionAnchor(pts.find((p) => p.x > 0)!, pts);
  const left = intersectionAnchor(pts.find((p) => p.x < 0)!, pts);
  for (const k of [1, 9, 6.25]) {
    const cm = curveMap(['y=x^2', 'y=k', `k=${k}`]);
    const r = resolveAnchor(right, cm, WIN)!, l = resolveAnchor(left, cm, WIN)!;
    near(r[0], Math.sqrt(k)); near(r[1], k);
    near(l[0], -Math.sqrt(k)); near(l[1], k);
  }
});

test('when the intersection disappears the anchor is unresolved, never invalid coordinates', () => {
  const cs = curvesFrom(build(['y=x^2', 'y=k', 'k=4']).items);
  const pts = findIntersections(cs, WIN).points;
  const a = intersectionAnchor(pts[0], pts);
  const gone = curveMap(['y=x^2', 'y=k', 'k=-3']);
  assert.equal(resolveAnchor(a, gone, WIN), null);
  const model = build(['y=x^2', 'y=k', 'k=-3', '(4, 4)']);
  const rows = [{ id: 'r3', text: '(4, 4)', point: a }];
  const out = applyPointAnchors(model, rows, new Map(curvesFrom(model.items).map((c) => [c.id, c])), WIN);
  const item = out.items[3];
  assert.equal(item.unresolved, true);
  assert.deepEqual(item.points, [], 'no coordinates are produced');
  // deleted parent graph
  assert.equal(resolveAnchor({ kind: 'curve', curveId: 'zzz', x: 1, y: 1 }, new Map(), WIN), null);
});

test('a curve anchor goes unresolved where the function is undefined', () => {
  const cm = curveMap(['y=sqrt(x)']);
  assert.equal(resolveAnchor({ kind: 'curve', curveId: 'r0', x: -4, y: 0 }, cm, WIN), null);
  assert.deepEqual(resolveAnchor({ kind: 'curve', curveId: 'r0', x: 9, y: 3 }, cm, WIN), [9, 3]);
});

test('applyPointAnchors: flags labels, draggability, and resolves coordinates for anchored rows', () => {
  const model = build(['x+y=6', 'x=4', '(6, 0)', '(4, 2)', '(1, 1)']);
  const cs = curvesFrom(model.items);
  const cm = new Map(cs.map((c) => [c.id, c]));
  const ix = findIntersections(cs, WIN).points;
  const rows = [
    { id: 'r2', text: '(6, 0)', point: { kind: 'curve', curveId: 'r0', x: 6, y: 0 } as PointAnchor, label: true },
    { id: 'r3', text: '(4, 2)', point: intersectionAnchor(ix[0], ix) },
    { id: 'r4', text: '(1, 1)' },
  ];
  const out = applyPointAnchors(model, rows, cm, WIN).items;
  assert.deepEqual(out[2].points, [[6, 0]]);
  assert.equal(out[2].showLabel, true);
  assert.equal(out[2].draggable, true, 'curve points can be dragged along their graph');
  assert.deepEqual(out[3].points, [[4, 2]]);
  assert.equal(out[3].draggable, false, 'intersections are fixed');
  assert.equal(out[3].showLabel, false);
  assert.equal(out[4].draggable, true, 'a literal point can be dragged freely');
  assert.equal(formatPoint(6, 0), '(6, 0)');
  assert.equal(formatPoint(4.38, 1.62), '(4.38, 1.62)');
});

test('applyPointAnchors preserves custom labelText', () => {
  const model = build(['(0, 4)', '(4, 0)']);
  const rows = [
    { id: 'r0', text: '(0, 4)', label: true, labelText: 'yhaia' },
    { id: 'r1', text: '(4, 0)', label: false },
  ];
  const out = applyPointAnchors(model, rows, new Map(), WIN).items;
  assert.equal(out[0].showLabel, true);
  assert.equal(out[0].labelText, 'yhaia');
  assert.equal(out[1].showLabel, false);
  assert.equal(out[1].labelText, undefined);
});

test('PALETTE has exactly the 5 Desmos colors and repeats after 5 points', () => {
  assert.deepEqual(PALETTE, ['#c74440', '#2d70b3', '#388c46', '#6042a6', '#000000']);
  assert.equal(PALETTE[5 % PALETTE.length], '#c74440');
});

test('performance: probing ten mixed graphs stays well under a frame', () => {
  const cm = curveMap(['y=x', 'y=x^2', 'y=sin(x)', 'x^2+y^2=25', 'x+y=6', 'x=4', 'y=2^x', 'y=ln(x)', 'x^2/4+y^2/9=1', 'y=|x|']);
  const t0 = performance.now();
  for (let i = 0; i < 100; i++) for (const c of cm.values()) nearestOnCurve(c, 3 + (i % 7) * 0.1, 2 + (i % 5) * 0.1, U, U);
  const per = (performance.now() - t0) / 100;
  assert.ok(per < 16, `one pointer move took ${per.toFixed(2)} ms`);
});
