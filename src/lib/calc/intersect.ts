/**
 * Automatic intersection detection for plotted graphs. Pure numerics — no UI, no code execution.
 *
 * Every plotted item is one of three curve shapes:
 *   y-curve   y = f(x)          (lines, parabolas, exponentials, inequalities' boundaries, fits)
 *   x-curve   x = g(y)          (vertical lines, sideways parabolas)
 *   xy-curve  H(x, y) = 0       (x + y = 6, circles, anything implicit)
 *
 * A pair of curves is reduced to the cheapest sound problem:
 *   - at least one explicit curve → ONE-dimensional root finding of a residual φ(t) (the other
 *     curve is evaluated *along* the explicit one, e.g. H(x, f(x)) or x − g(f(x))): dense
 *     sampling, sign-change bracketing, bisection to machine precision, tangency detection by
 *     extremum refinement, and rejection of poles / jumps / domain gaps.
 *   - two implicit curves (circle ∩ circle) → a coarse grid finds the cells both curves cross,
 *     then damped Newton (with a least-squares fallback for tangency) polishes each candidate.
 * Results from every pair are merged so three curves through one point give a single marker.
 */
import type { ModelItem } from './model.ts';

export interface Curve {
  id: string;
  color: string;
  fx?: (x: number) => number;
  fy?: (y: number) => number;
  hxy?: (x: number, y: number) => number;
}

export interface Intersection {
  x: number;
  y: number;
  /** Ids of every curve passing through this point (≥ 2). */
  ids: string[];
  /** The curves touch without crossing. */
  tangent: boolean;
}

export interface IntersectionResult {
  points: Intersection[];
  /** Pairs of curve ids that coincide (infinitely many common points — never listed as points). */
  coincident: Array<[string, string]>;
}

export interface Window {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
}

const finite = (v: number) => Number.isFinite(v);

// ---------------------------------------------------------------------------
// Building curves from the model
// ---------------------------------------------------------------------------

export function curveFromItem(it: ModelItem): Curve | null {
  if (it.hidden || it.suppressGraph) return null;
  switch (it.kind) {
    case 'explicit-y':
    case 'funcdef':
    case 'fit':
    case 'ineq-y': // the boundary of an inequality is a curve too
      return it.fx ? { id: it.id, color: it.color, fx: it.fx } : null;
    case 'explicit-x':
      return it.fy ? { id: it.id, color: it.color, fy: it.fy } : null;
    case 'relation':
      return it.hxy ? { id: it.id, color: it.color, hxy: it.hxy } : null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// 1-D root finding
// ---------------------------------------------------------------------------

/** Sorted sample positions: dense uniform around the window plus a wide asinh sweep (±1e9). */
export function sampleGrid(lo: number, hi: number, uniform = 1600, wide = 2600): number[] {
  const span = Math.max(hi - lo, 1e-12);
  const a = lo - span;
  const b = hi + span;
  const xs: number[] = [];
  for (let i = 0; i <= uniform; i++) xs.push(a + ((b - a) * i) / uniform);
  const T = Math.asinh(1e9);
  for (let i = 0; i <= wide; i++) xs.push(Math.sinh(-T + (2 * T * i) / wide));
  // Geometric samples hugging zero on both sides: domain edges (ln, sqrt, 1/x) and tiny roots.
  for (let e = -15; e <= 0; e += 0.125) { const m = 10 ** e; xs.push(m, -m); }
  xs.push(0);
  xs.sort((p, q) => p - q);
  const out: number[] = [];
  for (const x of xs) if (!out.length || x > out[out.length - 1]) out.push(x);
  return out;
}

function bisect(phi: (t: number) => number, a: number, b: number, fa: number): number {
  for (let i = 0; i < 200; i++) {
    const m = a + (b - a) / 2;
    if (m === a || m === b) return m;
    const fm = phi(m);
    if (!finite(fm)) return NaN;
    if (fm === 0) return m;
    if (Math.sign(fm) === Math.sign(fa)) {
      a = m;
      fa = fm;
    } else {
      b = m;
    }
  }
  return a + (b - a) / 2;
}

function goldenMin(g: (t: number) => number, a: number, b: number): number {
  const r = (Math.sqrt(5) - 1) / 2;
  let c = b - r * (b - a);
  let d = a + r * (b - a);
  let gc = g(c);
  let gd = g(d);
  for (let i = 0; i < 200 && Math.abs(b - a) > 1e-15 * Math.max(1, Math.abs(c)); i++) {
    if (gc < gd) {
      b = d; d = c; gd = gc;
      c = b - r * (b - a);
      gc = g(c);
    } else {
      a = c; c = d; gc = gd;
      d = a + r * (b - a);
      gd = g(d);
    }
  }
  return (a + b) / 2;
}

interface RootSet {
  roots: Array<{ t: number; tangent: boolean }>;
  coincident: boolean;
}

/**
 * All real zeros of φ over the sample positions `ts`.
 * `mag(t)` is the natural size of the quantities being compared (for relative tolerances).
 */
/**
 * Adaptive sampling: a root and a pole (or two close roots) can hide inside one sample interval
 * whose endpoints have the SAME sign. Intervals where φ varies steeply while staying small
 * relative to the size of the terms are subdivided (bounded depth and evaluation budget, closest
 * to zero first so growth far from the origin cannot starve the interesting regions).
 */
function refineSamples(phi: (t: number) => number, mag: (t: number) => number, ts: number[], vals: number[]): { ts: number[]; vals: number[] } {
  let T = ts, V = vals;
  for (let depth = 0; depth < 3; depth++) {
    const cand: Array<{ i: number; score: number }> = [];
    for (let i = 0; i < T.length - 1; i++) {
      const a = V[i], b = V[i + 1];
      if (!finite(a) || !finite(b) || a === 0 || b === 0 || Math.sign(a) !== Math.sign(b)) continue;
      const lo = Math.min(Math.abs(a), Math.abs(b)), hi = Math.max(Math.abs(a), Math.abs(b));
      if (hi < 3 * lo) continue; // gently varying: no hidden feature
      const score = lo / Math.max(1, mag((T[i] + T[i + 1]) / 2));
      if (score < 0.9) cand.push({ i, score });
    }
    if (!cand.length) break;
    cand.sort((p, q) => p.score - q.score);
    const chosen = new Set(cand.slice(0, 500).map((c) => c.i));
    const nt: number[] = [];
    const nv: number[] = [];
    for (let i = 0; i < T.length; i++) {
      nt.push(T[i]);
      nv.push(V[i]);
      if (chosen.has(i)) {
        for (let k = 1; k < 8; k++) {
          const t = T[i] + ((T[i + 1] - T[i]) * k) / 8;
          nt.push(t);
          nv.push(phi(t));
        }
      }
    }
    T = nt;
    V = nv;
  }
  return { ts: T, vals: V };
}

export function findRoots(phi: (t: number) => number, mag: (t: number) => number, ts0: number[]): RootSet {
  const first = new Array<number>(ts0.length);
  for (let i = 0; i < ts0.length; i++) first[i] = phi(ts0[i]);
  const { ts, vals } = refineSamples(phi, mag, ts0, first);
  const n = ts.length;
  const v = vals;

  const tol = (t: number) => 1e-9 * Math.max(1, mag(t));
  let finiteCount = 0;
  let nearZero = 0;
  for (let i = 0; i < n; i++) {
    if (!finite(v[i])) continue;
    finiteCount++;
    if (Math.abs(v[i]) <= tol(ts[i])) nearZero++;
  }
  // Identical graphs: φ is ~0 everywhere it is defined → infinitely many points, report none.
  if (finiteCount >= 20 && nearZero >= 0.9 * finiteCount) return { roots: [], coincident: true };

  const roots: Array<{ t: number; tangent: boolean }> = [];
  const accept = (t: number) => {
    if (!finite(t)) return false;
    const f = phi(t);
    // A genuine root has φ ≈ 0 relative to the size of the terms. A pole or a jump does not.
    return finite(f) && Math.abs(f) <= 1e-7 * Math.max(1, mag(t));
  };

  // Classify each sample as "real" (clearly non-zero) or "noise" (|φ| within floating-point noise
  // of the terms, e.g. x² + 25 − 25 for |x| < 1e-7, or x² − (x² + 2) at x = 1e9). A run of noise
  // samples is ONE zone: bounded by real values of opposite sign it is a crossing, of the same
  // sign it is a tangent touch, and with no real value on a side it is just noise.
  const noiseAt = (i: number) => 1e-12 * mag(ts[i]) + 1e-300;
  let prev = -1; // index of the last real sample (−1 after a gap)
  let runStart = 0; // first sample after the last gap
  // A zone touching a domain edge (√x − x at x = 0) has a real value on one side only. It counts
  // when it holds an exact zero where the terms themselves vanish (not cancellation at huge |x|).
  const edgeRoot = (from: number, to: number) => {
    for (let k = from; k <= to; k++) {
      if (v[k] === 0 && mag(ts[k]) <= 1e-9) { roots.push({ t: ts[k], tangent: false }); return; }
    }
  };
  for (let j = 0; j < n; j++) {
    const val = v[j];
    if (!finite(val)) {
      if (prev >= 0 && prev + 1 <= j - 1) edgeRoot(prev + 1, j - 1);
      prev = -1;
      runStart = j + 1;
      continue;
    }
    if (Math.abs(val) <= noiseAt(j)) continue; // inside a (possible) zone
    if (prev < 0 && runStart <= j - 1) edgeRoot(runStart, j - 1);
    if (prev >= 0) {
      const sa = Math.sign(v[prev]), sb = Math.sign(val);
      if (j === prev + 1) {
        if (sa !== sb) {
          const r = bisect(phi, ts[prev], ts[j], v[prev]);
          if (accept(r)) roots.push({ t: r, tangent: false });
        }
      } else {
        // zone of noise samples strictly between prev and j
        const first = ts[prev + 1], last = ts[j - 1];
        const centre = first === last ? first : (first + last) / 2;
        if (sa !== sb) {
          // crossing: prefer an exactly-zero sample, else the zone centre
          let t = centre;
          for (let k = prev + 1; k < j; k++) if (v[k] === 0) { t = ts[k]; break; }
          roots.push({ t, tangent: false });
        } else {
          roots.push({ t: centre, tangent: true });
        }
      }
    }
    prev = j;
  }
  if (prev >= 0 && prev + 1 <= n - 1) edgeRoot(prev + 1, n - 1);

  // Tangency and close root pairs: local minima of |φ| that never cross zero between samples.
  for (let i = 1; i < n - 1; i++) {
    const a = v[i - 1], b = v[i], c = v[i + 1];
    if (!finite(a) || !finite(b) || !finite(c) || b === 0) continue;
    const s = Math.sign(b);
    if (Math.sign(a) !== s || Math.sign(c) !== s) continue;
    if (!(Math.abs(b) <= Math.abs(a) && Math.abs(b) <= Math.abs(c))) continue;
    // Only worth refining when it is small relative to the size of the terms being compared,
    // and not just numerical noise on a flat difference.
    if (Math.abs(b) > 1e-2 * Math.max(1, mag(ts[i]))) continue;
    if (Math.abs(a - b) <= noiseAt(i) && Math.abs(c - b) <= noiseAt(i)) continue;
    const lo = ts[i - 1], hi = ts[i + 1];
    const g = (t: number) => {
      const f = phi(t);
      return finite(f) ? s * f : Infinity;
    };
    const m = goldenMin(g, lo, hi);
    const gm = g(m);
    if (!finite(gm)) continue;
    if (gm < 0) {
      // φ dips through zero between two samples → two close crossings.
      const r1 = bisect(phi, lo, m, phi(lo));
      const r2 = bisect(phi, m, hi, phi(hi));
      if (accept(r1)) roots.push({ t: r1, tangent: false });
      if (accept(r2)) roots.push({ t: r2, tangent: false });
    } else if (gm <= 1e-10 * Math.max(1, mag(m))) {
      // Touching. Sharpen the location by bisecting the sign of a central difference.
      let t = m;
      const h = Math.max(1e-9, 1e-3 * Math.max(Math.abs(m), 0.5 * (hi - lo), 1e-6));
      const D = (u: number) => phi(u + h) - phi(u - h);
      const da = D(m - 2 * h), db = D(m + 2 * h);
      if (finite(da) && finite(db) && Math.sign(da) !== Math.sign(db) && da !== 0 && db !== 0) {
        const r = bisect(D, m - 2 * h, m + 2 * h, da);
        if (finite(r) && Math.abs(phi(r)) <= Math.abs(phi(m)) + 1e-11 * Math.max(1, mag(r))) t = r;
      }
      roots.push({ t, tangent: true });
    }
  }

  // Merge duplicates (same root reached from neighbouring intervals / both detectors).
  roots.sort((p, q) => p.t - q.t);
  const out: Array<{ t: number; tangent: boolean }> = [];
  for (const r of roots) {
    const last = out[out.length - 1];
    const near = (r.tangent || (last && last.tangent) ? 1e-6 : 1e-9) * Math.max(1, Math.abs(r.t));
    if (last && Math.abs(r.t - last.t) <= near) {
      last.tangent = last.tangent && r.tangent;
    } else out.push({ ...r });
  }
  return { roots: out, coincident: false };
}

// ---------------------------------------------------------------------------
// Snapping to "nice" values (so (2, 5) is exactly (2, 5), not 2.0000000000000004)
// ---------------------------------------------------------------------------

export function snapValue(v: number, ref = 1): number {
  if (!finite(v)) return v;
  const tolAbs = 1e-12 * Math.max(1, ref);
  if (Math.abs(v) < tolAbs) return 0;
  for (const k of [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 25, 32, 50, 64, 100]) {
    const r = Math.round(v * k) / k;
    if (Math.abs(r - v) <= 1e-10 * Math.max(1, Math.abs(v))) return r;
  }
  return v;
}

// ---------------------------------------------------------------------------
// Pair solving
// ---------------------------------------------------------------------------

type Pt = { x: number; y: number; tangent: boolean };

function pairExplicit(a: Curve, b: Curve, win: Window): { pts: Pt[]; coincident: boolean } {
  const xGrid = () => sampleGrid(win.xmin, win.xmax);
  const yGrid = () => sampleGrid(win.ymin, win.ymax);
  const toPts = (set: RootSet, at: (t: number) => [number, number]) => ({
    coincident: set.coincident,
    pts: set.roots.map((r) => ({ ...(([x, y]) => ({ x, y }))(at(r.t)), tangent: r.tangent })),
  });

  // y-curve vs y-curve:  f(x) − g(x) = 0
  if (a.fx && b.fx) {
    const f = a.fx, g = b.fx;
    const set = findRoots((x) => f(x) - g(x), (x) => Math.abs(f(x)) + Math.abs(g(x)), xGrid());
    return toPts(set, (x) => [x, f(x)]);
  }
  // x-curve vs x-curve:  f(y) − g(y) = 0
  if (a.fy && b.fy) {
    const f = a.fy, g = b.fy;
    const set = findRoots((y) => f(y) - g(y), (y) => Math.abs(f(y)) + Math.abs(g(y)), yGrid());
    return toPts(set, (y) => [f(y), y]);
  }
  // y-curve vs x-curve:  the point is (x, f(x)) and must satisfy x = g(f(x))
  const [yc, xc] = a.fx ? [a, b] : [b, a];
  if (yc.fx && xc.fy) {
    const f = yc.fx, g = xc.fy;
    const set = findRoots((x) => x - g(f(x)), (x) => Math.abs(x) + Math.abs(g(f(x))), xGrid());
    return toPts(set, (x) => [x, f(x)]);
  }
  // y-curve vs implicit:  H(x, f(x)) = 0
  const imp = a.hxy ? a : b.hxy ? b : null;
  const other = imp === a ? b : a;
  if (imp?.hxy && other.fx) {
    const h = imp.hxy, f = other.fx;
    const set = findRoots((x) => h(x, f(x)), (x) => hMag(h, x, f(x)), xGrid());
    return toPts(set, (x) => [x, f(x)]);
  }
  // x-curve vs implicit:  H(g(y), y) = 0
  if (imp?.hxy && other.fy) {
    const h = imp.hxy, g = other.fy;
    const set = findRoots((y) => h(g(y), y), (y) => hMag(h, g(y), y), yGrid());
    return toPts(set, (y) => [g(y), y]);
  }
  return { pts: [], coincident: false };
}

/** Natural size of an implicit function's terms at (x, y): used for relative tolerances. */
function hMag(h: (x: number, y: number) => number, x: number, y: number): number {
  // |H(x,y)| alone is useless near a root, so compare with H at the origin-shifted point.
  const m = Math.abs(h(0, 0));
  const s = Math.abs(h(x, 0)) + Math.abs(h(0, y));
  return (finite(m) ? m : 0) + (finite(s) ? s : 0) + Math.abs(x) + Math.abs(y);
}

/** Two implicit curves: grid candidates → damped Newton → least-squares fallback for tangency. */
function pairImplicit(a: Curve, b: Curve, win: Window): { pts: Pt[]; coincident: boolean } {
  const h1 = a.hxy!, h2 = b.hxy!;
  const N = 110;
  const wx = win.xmax - win.xmin, wy = win.ymax - win.ymin;
  const x0 = win.xmin - wx, y0 = win.ymin - wy;
  const dx = (3 * wx) / N, dy = (3 * wy) / N;
  const stride = N + 1;
  const A = new Float64Array(stride * stride);
  const B = new Float64Array(stride * stride);
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = x0 + i * dx, y = y0 + j * dy;
      A[j * stride + i] = h1(x, y);
      B[j * stride + i] = h2(x, y);
    }
  }
  const crosses = (F: Float64Array, i: number, j: number) => {
    const c = [F[j * stride + i], F[j * stride + i + 1], F[(j + 1) * stride + i], F[(j + 1) * stride + i + 1]];
    if (c.some((v) => !finite(v))) return false;
    let lo = Infinity, hi = -Infinity;
    for (const v of c) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return lo <= 0 && hi >= 0;
  };
  // Identical curves: points of curve 1 (found on grid cells it crosses) all lie on curve 2.
  const gradOf = (h: (x: number, y: number) => number, x: number, y: number) => {
    const ex = Math.max(1e-7 * Math.max(1, Math.abs(x)), 1e-9);
    const ey = Math.max(1e-7 * Math.max(1, Math.abs(y)), 1e-9);
    return [(h(x + ex, y) - h(x - ex, y)) / (2 * ex), (h(x, y + ey) - h(x, y - ey)) / (2 * ey)];
  };
  const onCurve1: Array<[number, number]> = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (crosses(A, i, j)) onCurve1.push([x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy]);
  if (onCurve1.length >= 12) {
    const step = Math.max(1, Math.floor(onCurve1.length / 40));
    let tested = 0, matched = 0;
    for (let k = 0; k < onCurve1.length; k += step) {
      let [px, py] = onCurve1[k];
      for (let it = 0; it < 40; it++) {
        const v = h1(px, py);
        const [gx, gy] = gradOf(h1, px, py);
        const g2 = gx * gx + gy * gy;
        if (!finite(v) || !finite(g2) || g2 === 0) break;
        px -= (v * gx) / g2;
        py -= (v * gy) / g2;
      }
      const v1 = h1(px, py), [g1x, g1y] = gradOf(h1, px, py), v2 = h2(px, py), [g2x, g2y] = gradOf(h2, px, py);
      const d1 = Math.abs(v1) / Math.hypot(g1x, g1y), d2 = Math.abs(v2) / Math.hypot(g2x, g2y);
      if (!(d1 < 1e-9 * (1 + Math.abs(px) + Math.abs(py)))) continue; // projection failed: skip sample
      tested++;
      if (d2 < 1e-9 * (1 + Math.abs(px) + Math.abs(py))) matched++;
    }
    if (tested >= 8 && matched >= 0.9 * tested) return { pts: [], coincident: true };
  }
  const cells: Array<[number, number]> = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (crosses(A, i, j) && crosses(B, i, j)) cells.push([i, j]);
  // Two different curves share only a handful of cells. A long run means they coincide.
  if (cells.length > 6 * N) return { pts: [], coincident: true };

  const grad = (h: (x: number, y: number) => number, x: number, y: number) => {
    const ex = Math.max(1e-7 * Math.max(1, Math.abs(x)), 1e-9);
    const ey = Math.max(1e-7 * Math.max(1, Math.abs(y)), 1e-9);
    return [(h(x + ex, y) - h(x - ex, y)) / (2 * ex), (h(x, y + ey) - h(x, y - ey)) / (2 * ey)];
  };
  /** Distance-like residual: |H| / |∇H| is scale-free, unlike |H|. */
  const dist = (h: (x: number, y: number) => number, x: number, y: number) => {
    const v = h(x, y);
    const [gx, gy] = grad(h, x, y);
    const g = Math.hypot(gx, gy);
    return finite(v) && g > 0 && finite(g) ? Math.abs(v) / g : finite(v) && v === 0 ? 0 : Infinity;
  };

  const out: Pt[] = [];
  const cell = Math.max(dx, dy);
  for (const [ci, cj] of cells) {
    let x = x0 + (ci + 0.5) * dx, y = y0 + (cj + 0.5) * dy;
    let ok = false;
    for (let it = 0; it < 60; it++) {
      const f1 = h1(x, y), f2 = h2(x, y);
      if (!finite(f1) || !finite(f2)) break;
      const [a11, a12] = grad(h1, x, y);
      const [a21, a22] = grad(h2, x, y);
      const det = a11 * a22 - a12 * a21;
      if (!finite(det) || Math.abs(det) < 1e-14 * (Math.hypot(a11, a12) * Math.hypot(a21, a22) || 1)) break;
      let sx = (f1 * a22 - f2 * a12) / det;
      let sy = (a11 * f2 - a21 * f1) / det;
      // damping: never jump more than a couple of cells; halve if the residual grows
      const len = Math.hypot(sx, sy);
      if (len > 2 * cell) { sx *= (2 * cell) / len; sy *= (2 * cell) / len; }
      const before = Math.hypot(f1 / (Math.hypot(a11, a12) || 1), f2 / (Math.hypot(a21, a22) || 1));
      let k = 1;
      let nx = x - sx, ny = y - sy;
      for (let tries = 0; tries < 12; tries++) {
        nx = x - k * sx; ny = y - k * sy;
        const g1 = h1(nx, ny), g2 = h2(nx, ny);
        if (finite(g1) && finite(g2) && Math.hypot(g1 / (Math.hypot(a11, a12) || 1), g2 / (Math.hypot(a21, a22) || 1)) <= before) break;
        k /= 2;
      }
      const moved = Math.hypot(nx - x, ny - y);
      x = nx; y = ny;
      if (moved <= 1e-14 * Math.max(1, Math.abs(x) + Math.abs(y))) { ok = true; break; }
    }
    const ref = 1 + Math.abs(x) + Math.abs(y);
    if (ok || Math.max(dist(h1, x, y), dist(h2, x, y)) < 1e-9 * ref) {
      if (Math.max(dist(h1, x, y), dist(h2, x, y)) < 1e-8 * ref) {
        const [p1, q1] = grad(h1, x, y), [p2, q2] = grad(h2, x, y);
        const sin = Math.abs(p1 * q2 - q1 * p2) / (Math.hypot(p1, q1) * Math.hypot(p2, q2) || 1);
        out.push({ x, y, tangent: sin < 1e-3 });
        continue;
      }
    }
    // Tangency (singular Jacobian): minimise the squared distances with Nelder–Mead.
    const S = (p: number[]) => {
      const d1 = dist(h1, p[0], p[1]), d2 = dist(h2, p[0], p[1]);
      return finite(d1) && finite(d2) ? d1 * d1 + d2 * d2 : Infinity;
    };
    const c0 = [x0 + (ci + 0.5) * dx, y0 + (cj + 0.5) * dy];
    const best = nelderMead(S, c0, cell);
    if (Math.sqrt(S(best)) < 1e-7 * (1 + Math.abs(best[0]) + Math.abs(best[1]))) {
      out.push({ x: best[0], y: best[1], tangent: true });
    }
  }
  return { pts: out, coincident: false };
}

function nelderMead(f: (p: number[]) => number, start: number[], step: number): number[] {
  let simplex = [start, [start[0] + step, start[1]], [start[0], start[1] + step]];
  let vals = simplex.map(f);
  for (let it = 0; it < 400; it++) {
    const idx = [0, 1, 2].sort((p, q) => vals[p] - vals[q]);
    simplex = idx.map((i) => simplex[i]);
    vals = idx.map((i) => vals[i]);
    if (Math.abs(vals[2] - vals[0]) < 1e-32 || Math.hypot(simplex[2][0] - simplex[0][0], simplex[2][1] - simplex[0][1]) < 1e-14) break;
    const cx = (simplex[0][0] + simplex[1][0]) / 2, cy = (simplex[0][1] + simplex[1][1]) / 2;
    const refl = [cx + (cx - simplex[2][0]), cy + (cy - simplex[2][1])];
    const fr = f(refl);
    if (fr < vals[0]) {
      const exp = [cx + 2 * (cx - simplex[2][0]), cy + 2 * (cy - simplex[2][1])];
      const fe = f(exp);
      if (fe < fr) { simplex[2] = exp; vals[2] = fe; } else { simplex[2] = refl; vals[2] = fr; }
    } else if (fr < vals[1]) {
      simplex[2] = refl; vals[2] = fr;
    } else {
      const con = [cx + 0.5 * (simplex[2][0] - cx), cy + 0.5 * (simplex[2][1] - cy)];
      const fc = f(con);
      if (fc < vals[2]) { simplex[2] = con; vals[2] = fc; }
      else {
        for (let i = 1; i < 3; i++) {
          simplex[i] = [simplex[0][0] + 0.5 * (simplex[i][0] - simplex[0][0]), simplex[0][1] + 0.5 * (simplex[i][1] - simplex[0][1])];
          vals[i] = f(simplex[i]);
        }
      }
    }
  }
  return simplex[0];
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/** Max number of implicit×implicit pairs solved with the (more expensive) 2-D method. */
const MAX_IMPLICIT_PAIRS = 24;
/** Most intersections ever returned. */
const MAX_POINTS = 300;

export function findIntersections(curves: Curve[], win: Window): IntersectionResult {
  const raw: Array<{ x: number; y: number; tangent: boolean; ids: string[] }> = [];
  const coincident: Array<[string, string]> = [];
  let implicitPairs = 0;

  for (let i = 0; i < curves.length; i++) {
    for (let j = i + 1; j < curves.length; j++) {
      const a = curves[i], b = curves[j];
      let res: { pts: Pt[]; coincident: boolean };
      try {
        if (a.hxy && b.hxy) {
          if (++implicitPairs > MAX_IMPLICIT_PAIRS) continue;
          res = pairImplicit(a, b, win);
        } else {
          res = pairExplicit(a, b, win);
        }
      } catch {
        continue; // a broken user function must never take the whole graph down
      }
      if (res.coincident) {
        coincident.push([a.id, b.id]);
        continue;
      }
      for (const p of res.pts) {
        if (!finite(p.x) || !finite(p.y)) continue;
        const ref = Math.max(Math.abs(p.x), Math.abs(p.y), 1);
        raw.push({ x: snapValue(p.x, ref), y: snapValue(p.y, ref), tangent: p.tangent, ids: [a.id, b.id] });
      }
    }
  }

  // Merge points that coincide (three lines through one point → one marker with three ids).
  raw.sort((p, q) => p.x - q.x || p.y - q.y);
  const points: Intersection[] = [];
  for (const r of raw) {
    const tol = 1e-7 * (1 + Math.abs(r.x) + Math.abs(r.y));
    const hit = points.find((p) => Math.abs(p.x - r.x) <= tol && Math.abs(p.y - r.y) <= tol);
    if (hit) {
      for (const id of r.ids) if (!hit.ids.includes(id)) hit.ids.push(id);
      hit.tangent = hit.tangent && r.tangent;
    } else points.push({ x: r.x, y: r.y, ids: [...r.ids], tangent: r.tangent });
  }
  // Periodic or oscillating graphs can cross infinitely often (sin x vs 2^x as x → −∞). Keep the
  // points nearest the viewport; everything beyond is unreachable by panning in practice.
  if (points.length > MAX_POINTS) {
    const cx = (win.xmin + win.xmax) / 2, cy = (win.ymin + win.ymax) / 2;
    const wx = Math.max(win.xmax - win.xmin, 1e-12), wy = Math.max(win.ymax - win.ymin, 1e-12);
    points.sort((a, b) => Math.hypot((a.x - cx) / wx, (a.y - cy) / wy) - Math.hypot((b.x - cx) / wx, (b.y - cy) / wy));
    points.length = MAX_POINTS;
  }
  return { points, coincident };
}

/** Convenience for the UI: curves from model items plus extra explicit curves (regression fits). */
export function curvesFrom(items: ModelItem[], extras: Array<{ id: string; color: string; fx?: (x: number) => number }> = []): Curve[] {
  const list: Curve[] = [];
  for (const it of items) {
    const c = curveFromItem(it);
    if (c) list.push(c);
  }
  for (const e of extras) if (e.fx) list.push({ id: e.id, color: e.color, fx: e.fx });
  return list;
}

/** Stable identity of a curve set, e.g. "r0+r2". */
export const isectIdsKey = (p: Intersection) => [...p.ids].sort().join('+');

/** Per-point keys that survive small changes (slider motion): curve-set key + rank among its peers. */
export function intersectionKeys(points: Intersection[]): string[] {
  const seen = new Map<string, number>();
  return [...points]
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.x - b.p.x || a.p.y - b.p.y)
    .reduce<string[]>((keys, { p, i }) => {
      const k = isectIdsKey(p);
      const rank = seen.get(k) ?? 0;
      seen.set(k, rank + 1);
      keys[i] = `${k}#${rank}`;
      return keys;
    }, new Array<string>(points.length));
}
