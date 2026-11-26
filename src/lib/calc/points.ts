/**
 * Interactive points on graphs: nearest-point probing, snapping, and "anchors" that keep a point
 * attached to its parent graph(s) as expressions and sliders change. Pure numerics — no UI.
 *
 * A point row in the calculator is a normal expression like `(6, 0)`. If it was created by
 * clicking a graph it also carries a PointAnchor:
 *   - curve:        "on curve X, at this x (y-curves) / y (x-curves) / near here (implicit)"
 *   - intersection: "the k-th intersection of curves A, B, …"
 * After every model rebuild the anchor is re-resolved against the *current* curves, so a point on
 * y = 6 − x stays on that line when a slider moves it, and an intersection stays at the
 * intersection. If the anchor can no longer be resolved the point is reported as unresolved
 * (hidden) instead of showing invalid coordinates.
 */
import { findIntersections, findRoots, isectIdsKey, sampleGrid, type Curve, type Intersection, type Window } from './intersect.ts';
import { keyPoints } from './analysis.ts';
import { formatNumber } from './evaluate.ts';
import type { Model, ModelItem } from './model.ts';

export type PointAnchor =
  | { kind: 'curve'; curveId: string; x: number; y: number }
  | { kind: 'intersection'; ids: string[]; x: number; y: number; rank: number; count: number };

export interface Probe {
  x: number;
  y: number;
  /** What the pointer is on: an existing point row, an intersection, a special point (axis crossing,
   *  vertex, …) of a curve, or an ordinary spot on a curve. */
  kind: 'point' | 'intersection' | 'special' | 'curve';
  /** Distance from the pointer in pixels. */
  distPx: number;
  rowId?: string;
  anchor?: PointAnchor;
}

const finite = (v: number) => Number.isFinite(v);

// ---------------------------------------------------------------------------
// Nearest point on a curve
// ---------------------------------------------------------------------------

function goldenMin(g: (t: number) => number, a: number, b: number): number {
  const r = (Math.sqrt(5) - 1) / 2;
  let c = b - r * (b - a), d = a + r * (b - a);
  let gc = g(c), gd = g(d);
  for (let i = 0; i < 80 && Math.abs(b - a) > 1e-13 * Math.max(1, Math.abs(c)); i++) {
    if (gc < gd) { b = d; d = c; gd = gc; c = b - r * (b - a); gc = g(c); }
    else { a = c; c = d; gc = gd; d = a + r * (b - a); gd = g(d); }
  }
  return (a + b) / 2;
}

/**
 * The point of curve `c` closest to the world position (wx, wy), measured in screen pixels
 * (`ux`, `uy` = world units per pixel). Returns null when nothing is within `reachPx`.
 */
export function nearestOnCurve(c: Curve, wx: number, wy: number, ux: number, uy: number, reachPx = 14): { x: number; y: number; distPx: number } | null {
  const px = (x: number, y: number) => Math.hypot((x - wx) / ux, (y - wy) / uy);

  // explicit curves: scan the parameter within reach, then refine the best sample
  const scan = (at: (t: number) => [number, number], t0: number, tPerPx: number) => {
    const N = 120;
    const span = reachPx * tPerPx;
    const dist = (t: number) => {
      const [x, y] = at(t);
      return finite(x) && finite(y) ? px(x, y) : Infinity;
    };
    let bi = -1, bd = Infinity;
    for (let i = 0; i <= N; i++) {
      const d = dist(t0 - span + (2 * span * i) / N);
      if (d < bd) { bd = d; bi = i; }
    }
    if (bi < 0 || !finite(bd)) return null;
    const lo = t0 - span + (2 * span * Math.max(0, bi - 1)) / N;
    const hi = t0 - span + (2 * span * Math.min(N, bi + 1)) / N;
    const t = goldenMin(dist, lo, hi);
    const [x, y] = at(t);
    const d = dist(t);
    return finite(d) && d <= reachPx ? { x, y, distPx: d } : null;
  };

  if (c.fx) {
    const f = c.fx;
    return scan((t) => [t, f(t)], wx, ux);
  }
  if (c.fy) {
    const g = c.fy;
    return scan((t) => [g(t), t], wy, uy);
  }
  if (!c.hxy) return null;

  // implicit curves: Newton projection onto H = 0 from a few starting points around the pointer
  const h = c.hxy;
  let best: { x: number; y: number; distPx: number } | null = null;
  const starts: Array<[number, number]> = [[wx, wy], [wx + 9 * ux, wy], [wx - 9 * ux, wy], [wx, wy + 9 * uy], [wx, wy - 9 * uy]];
  for (const [sx, sy] of starts) {
    let x = sx, y = sy;
    let ok = false;
    for (let it = 0; it < 50; it++) {
      const v = h(x, y);
      if (!finite(v)) break;
      const ex = Math.max(1e-7 * Math.max(1, Math.abs(x)), 1e-9), ey = Math.max(1e-7 * Math.max(1, Math.abs(y)), 1e-9);
      const gx = (h(x + ex, y) - h(x - ex, y)) / (2 * ex), gy = (h(x, y + ey) - h(x, y - ey)) / (2 * ey);
      const g2 = gx * gx + gy * gy;
      if (!finite(g2) || g2 === 0) break;
      let dx = (v * gx) / g2, dy = (v * gy) / g2;
      const stepPx = Math.hypot(dx / ux, dy / uy);
      if (stepPx > 60) { dx *= 60 / stepPx; dy *= 60 / stepPx; }
      x -= dx; y -= dy;
      if (stepPx < 1e-10) { ok = true; break; }
    }
    if (!ok) {
      const v = h(x, y);
      if (!finite(v)) continue;
      const ex = Math.max(1e-7 * Math.max(1, Math.abs(x)), 1e-9), ey = Math.max(1e-7 * Math.max(1, Math.abs(y)), 1e-9);
      const g = Math.hypot((h(x + ex, y) - h(x - ex, y)) / (2 * ex), (h(x, y + ey) - h(x, y - ey)) / (2 * ey));
      if (!(g > 0) || Math.abs(v) / g > 1e-6 * (1 + Math.abs(x) + Math.abs(y))) continue;
    }
    const d = px(x, y);
    if (d <= reachPx && (!best || d < best.distPx)) best = { x, y, distPx: d };
  }
  return best;
}

// ---------------------------------------------------------------------------
// Special points of one curve (axis crossings, vertices) — what a click snaps to
// ---------------------------------------------------------------------------

export function specialPointsOn(c: Curve, win: Window): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  const wx = win.xmax - win.xmin, wy = win.ymax - win.ymin;
  const xs = () => sampleGrid(win.xmin - wx, win.xmax + wx, 500, 700);
  const ys = () => sampleGrid(win.ymin - wy, win.ymax + wy, 500, 700);
  if (c.fx) {
    for (const k of keyPoints(c.fx, win.xmin - wx, win.xmax + wx)) out.push({ x: k.x, y: k.y });
  } else if (c.fy) {
    const g = c.fy;
    const x0 = g(0);
    if (finite(x0)) out.push({ x: x0, y: 0 });
    for (const r of findRoots(g, (y) => Math.abs(g(y)) + Math.abs(y), ys()).roots) out.push({ x: 0, y: r.t });
  } else if (c.hxy) {
    const h = c.hxy;
    for (const r of findRoots((x) => h(x, 0), (x) => Math.abs(h(x, 0)) + Math.abs(h(0, 0)) + Math.abs(x), xs()).roots) out.push({ x: r.t, y: 0 });
    for (const r of findRoots((y) => h(0, y), (y) => Math.abs(h(0, y)) + Math.abs(h(0, 0)) + Math.abs(y), ys()).roots) out.push({ x: 0, y: r.t });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rounding a clicked point to the precision the screen can show
// ---------------------------------------------------------------------------

/** Round to a multiple of the largest power of ten not above one pixel (so 4.381925 → 4.38). */
export function roundToPixel(v: number, unitsPerPx: number): number {
  if (!finite(v) || !(unitsPerPx > 0)) return v;
  const step = 10 ** Math.floor(Math.log10(unitsPerPx));
  const r = Math.round(v / step) * step;
  return Number(r.toFixed(Math.max(0, Math.min(12, -Math.floor(Math.log10(step))))));
}

/** A point on `c` near (x, y) with its driving coordinate rounded to pixel precision. */
export function roundedCurvePoint(c: Curve, x: number, y: number, ux: number, uy: number): { x: number; y: number } {
  if (c.fx) {
    const rx = roundToPixel(x, ux), ry = c.fx(rx);
    return finite(ry) ? { x: rx, y: ry } : { x, y };
  }
  if (c.fy) {
    const ry = roundToPixel(y, uy), rx = c.fy(ry);
    return finite(rx) ? { x: rx, y: ry } : { x, y };
  }
  if (c.hxy) {
    const h = c.hxy;
    const rx = roundToPixel(x, ux);
    // solve H(rx, y) = 0 for y by Newton from the unrounded y
    let yy = y;
    for (let i = 0; i < 40; i++) {
      const v = h(rx, yy);
      if (!finite(v)) return { x, y };
      const e = Math.max(1e-7 * Math.max(1, Math.abs(yy)), 1e-9);
      const d = (h(rx, yy + e) - h(rx, yy - e)) / (2 * e);
      if (!finite(d) || d === 0) return { x, y };
      const step = v / d;
      yy -= step;
      if (Math.abs(step) < 1e-13 * Math.max(1, Math.abs(yy))) break;
    }
    if (finite(yy) && Math.abs(h(rx, yy)) < 1e-9 * (1 + Math.abs(rx) + Math.abs(yy)) && Math.abs(yy - y) < 4 * uy) return { x: rx, y: yy };
  }
  return { x, y };
}

// ---------------------------------------------------------------------------
// Resolving anchors
// ---------------------------------------------------------------------------

export type IntersectionCache = Map<string, Intersection[]>;

/** Current coordinates of an anchored point, or null when its parent graph(s) no longer allow it. */
export function resolveAnchor(a: PointAnchor, curves: Map<string, Curve>, win: Window, cache: IntersectionCache = new Map()): [number, number] | null {
  if (a.kind === 'curve') {
    const c = curves.get(a.curveId);
    if (!c) return null;
    if (c.fx) {
      const y = c.fx(a.x);
      return finite(y) ? [a.x, y] : null;
    }
    if (c.fy) {
      const x = c.fy(a.y);
      return finite(x) ? [x, a.y] : null;
    }
    if (c.hxy) {
      const h = c.hxy;
      let x = a.x, y = a.y;
      for (let i = 0; i < 80; i++) {
        const v = h(x, y);
        if (!finite(v)) return null;
        const ex = Math.max(1e-7 * Math.max(1, Math.abs(x)), 1e-9), ey = Math.max(1e-7 * Math.max(1, Math.abs(y)), 1e-9);
        const gx = (h(x + ex, y) - h(x - ex, y)) / (2 * ex), gy = (h(x, y + ey) - h(x, y - ey)) / (2 * ey);
        const g2 = gx * gx + gy * gy;
        if (!finite(g2) || g2 === 0) return null;
        const dx = (v * gx) / g2, dy = (v * gy) / g2;
        x -= dx; y -= dy;
        if (Math.hypot(dx, dy) < 1e-13 * (1 + Math.abs(x) + Math.abs(y))) break;
      }
      const v = h(x, y);
      const ex = Math.max(1e-7 * Math.max(1, Math.abs(x)), 1e-9), ey = Math.max(1e-7 * Math.max(1, Math.abs(y)), 1e-9);
      const g = Math.hypot((h(x + ex, y) - h(x - ex, y)) / (2 * ex), (h(x, y + ey) - h(x, y - ey)) / (2 * ey));
      return finite(v) && g > 0 && Math.abs(v) / g < 1e-7 * (1 + Math.abs(x) + Math.abs(y)) ? [x, y] : null;
    }
    return null;
  }
  // intersection of the listed curves
  const list: Curve[] = [];
  for (const id of a.ids) {
    const c = curves.get(id);
    if (!c) return null;
    list.push(c);
  }
  const key = [...a.ids].sort().join('+');
  let pts = cache.get(key);
  if (!pts) {
    pts = findIntersections(list, win).points.filter((p) => a.ids.every((id) => p.ids.includes(id)));
    cache.set(key, pts);
  }
  if (!pts.length) return null;
  const sorted = [...pts].sort((p, q) => p.x - q.x || p.y - q.y);
  // same number of intersections as when the point was made → keep its rank (tracks sliders);
  // otherwise fall back to the one nearest where it was.
  if (sorted.length === a.count) return [sorted[a.rank].x, sorted[a.rank].y];
  let best = sorted[0], bd = Infinity;
  for (const p of sorted) {
    const d = Math.hypot(p.x - a.x, p.y - a.y);
    if (d < bd) { bd = d; best = p; }
  }
  return [best.x, best.y];
}

/** Anchor for an intersection marker returned by findIntersections (rank among its peers). */
export function intersectionAnchor(p: Intersection, all: Intersection[]): PointAnchor {
  const key = isectIdsKey(p);
  const peers = all.filter((q) => isectIdsKey(q) === key).sort((u, v) => u.x - v.x || u.y - v.y);
  const rank = Math.max(0, peers.findIndex((q) => q.x === p.x && q.y === p.y));
  return { kind: 'intersection', ids: [...p.ids], x: p.x, y: p.y, rank, count: peers.length };
}

// ---------------------------------------------------------------------------
// Row integration
// ---------------------------------------------------------------------------

export interface PointRowInfo {
  id: string;
  text: string;
  point?: PointAnchor;
  label?: boolean;
  labelText?: string;
}

const LITERAL_POINT = /^\s*\(\s*-?\d*\.?\d+(?:e[-+]?\d+)?\s*,\s*-?\d*\.?\d+(?:e[-+]?\d+)?\s*\)\s*$/i;

/** Text shown in a point row (coordinates to 10 significant digits). */
export function formatPoint(x: number, y: number, digits = 10): string {
  return `(${formatNumber(x, digits)}, ${formatNumber(y, digits)})`;
}

/**
 * Re-resolves anchored point rows against the current curves and flags every single-point row
 * (label on/off, draggable). Pure: returns a new Model; the input is untouched.
 */
export function applyPointAnchors(model: Model, rows: PointRowInfo[], curves: Map<string, Curve>, win: Window): Model {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const cache: IntersectionCache = new Map();
  let changed = false;
  const items = model.items.map((it): ModelItem => {
    const row = byId.get(it.id);
    if (!row) return it;
    if (row.point) {
      const at = resolveAnchor(row.point, curves, win, cache);
      changed = true;
      if (!at) return { ...it, kind: 'points', error: undefined, missing: [], points: [], unresolved: true, showLabel: Boolean(row.label), labelText: row.labelText, draggable: false };
      return { ...it, kind: 'points', error: undefined, missing: [], points: [at], unresolved: false, showLabel: Boolean(row.label), labelText: row.labelText, draggable: row.point.kind === 'curve', pointRow: true };
    }
    if (it.kind === 'points' && it.points && it.points.length === 1) {
      changed = true;
      return { ...it, showLabel: Boolean(row.label), labelText: row.labelText, draggable: LITERAL_POINT.test(row.text), pointRow: true };
    }
    if (it.kind === 'points') {
      changed = true;
      return { ...it, showLabel: Boolean(row.label), labelText: row.labelText };
    }
    return it;
  });
  return changed ? { ...model, items } : model;
}

/** Where a dragged point lands: the pointer's position projected onto the parent curve (pixel-rounded). */
export function dragOnCurve(c: Curve, wx: number, wy: number, ux: number, uy: number): { x: number; y: number } | null {
  if (c.fx) {
    const x = roundToPixel(wx, ux), y = c.fx(x);
    return finite(y) ? { x, y } : null;
  }
  if (c.fy) {
    const y = roundToPixel(wy, uy), x = c.fy(y);
    return finite(x) ? { x, y } : null;
  }
  const hit = nearestOnCurve(c, wx, wy, ux, uy, 120);
  return hit ? roundedCurvePoint(c, hit.x, hit.y, ux, uy) : null;
}
