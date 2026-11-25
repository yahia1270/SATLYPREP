/** Numeric analysis for the calculator: zeros, extrema, intersections, equation solving, regression. */

export type Fn1 = (x: number) => number;

export interface KeyPoint {
  x: number;
  y: number;
  kind: 'zero' | 'y-intercept' | 'max' | 'min' | 'intersection';
}

const finite = (v: number) => Number.isFinite(v);

function bisect(f: Fn1, a: number, b: number, fa: number): number {
  for (let i = 0; i < 80; i++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (!finite(fm)) return NaN;
    if (fm === 0) return m;
    if (Math.sign(fm) === Math.sign(fa)) {
      a = m;
      fa = fm;
    } else {
      b = m;
    }
    if (Math.abs(b - a) < 1e-12 * Math.max(1, Math.abs(m))) break;
  }
  return (a + b) / 2;
}

/** Golden-section search for a local extremum of f on [a, b]. */
function golden(f: Fn1, a: number, b: number, findMax: boolean): number {
  const g = (Math.sqrt(5) - 1) / 2;
  const sign = findMax ? -1 : 1;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  let fc = sign * f(c);
  let fd = sign * f(d);
  for (let i = 0; i < 100 && Math.abs(b - a) > 1e-11 * Math.max(1, Math.abs(c)); i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = sign * f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = sign * f(d);
    }
  }
  return (a + b) / 2;
}

/** Zeros of f on [a, b]: sign changes, plus touching zeros (like x² at 0). */
export function findZeros(f: Fn1, a: number, b: number, samples = 800): number[] {
  const out: number[] = [];
  const step = (b - a) / samples;
  let px = a;
  let pv = f(a);
  if (pv === 0) out.push(a);
  for (let i = 1; i <= samples; i++) {
    const x = a + i * step;
    const v = f(x);
    if (finite(v) && finite(pv)) {
      if (v === 0) out.push(x);
      else if (pv !== 0 && Math.sign(v) !== Math.sign(pv)) {
        const r = bisect(f, px, x, pv);
        // reject sign changes across asymptotes (|f| huge near the "root")
        if (finite(r) && Math.abs(f(r)) < 1e-6 * Math.max(1, Math.abs(pv), Math.abs(v))) out.push(r);
      }
    }
    px = x;
    pv = v;
  }
  // touching zeros: local extrema with value ~0
  for (const e of findExtrema(f, a, b, samples)) {
    if (Math.abs(e.y) < 1e-9) out.push(e.x);
  }
  return dedupe(out, (b - a) * 1e-7);
}

export function findExtrema(f: Fn1, a: number, b: number, samples = 800): Array<{ x: number; y: number; kind: 'max' | 'min' }> {
  const out: Array<{ x: number; y: number; kind: 'max' | 'min' }> = [];
  const step = (b - a) / samples;
  const ys: number[] = [];
  for (let i = 0; i <= samples; i++) ys.push(f(a + i * step));
  for (let i = 1; i < samples; i++) {
    const [y0, y1, y2] = [ys[i - 1], ys[i], ys[i + 1]];
    if (!finite(y0) || !finite(y1) || !finite(y2)) continue;
    const isMax = y1 > y0 && y1 >= y2;
    const isMin = y1 < y0 && y1 <= y2;
    if (!isMax && !isMin) continue;
    const x = golden(f, a + (i - 1) * step, a + (i + 1) * step, isMax);
    const y = f(x);
    // skip "extrema" that are really jumps (e.g. floor) or spikes at asymptotes
    if (!finite(y) || Math.abs(y - y1) > Math.max(1, Math.abs(y1)) * 0.5) continue;
    out.push({ x, y, kind: isMax ? 'max' : 'min' });
  }
  return out;
}

function dedupe(xs: number[], tol: number): number[] {
  const s = [...xs].sort((p, q) => p - q);
  const out: number[] = [];
  for (const x of s) if (!out.length || Math.abs(x - out[out.length - 1]) > tol) out.push(x);
  return out;
}

/** Key points of y = f(x) within [xmin, xmax]. */
export function keyPoints(f: Fn1, xmin: number, xmax: number): KeyPoint[] {
  const pts: KeyPoint[] = [];
  for (const x of findZeros(f, xmin, xmax)) pts.push({ x, y: 0, kind: 'zero' });
  for (const e of findExtrema(f, xmin, xmax)) {
    if (Math.abs(e.y) < 1e-9) continue; // already a zero
    pts.push({ x: e.x, y: e.y, kind: e.kind });
  }
  if (xmin <= 0 && xmax >= 0) {
    const y0 = f(0);
    if (finite(y0) && !pts.some((p) => Math.abs(p.x) < 1e-9)) pts.push({ x: 0, y: y0, kind: 'y-intercept' });
  }
  return pts;
}

export function intersections(f: Fn1, g: Fn1, xmin: number, xmax: number): KeyPoint[] {
  return findZeros((x) => f(x) - g(x), xmin, xmax).map((x) => ({ x, y: f(x), kind: 'intersection' as const }));
}

/**
 * Solves h(x) = 0 over a wide range (±1,000,000), sampling densely near 0 so typical SAT
 * answers (small integers and fractions) are found exactly.
 */
export function solveEquation(h: Fn1): number[] {
  const roots: number[] = [];
  const T = Math.asinh(1e6);
  const N = 40000;
  let pt = -T;
  let px = Math.sinh(pt);
  let pv = h(px);
  for (let i = 1; i <= N; i++) {
    const t = -T + (2 * T * i) / N;
    const x = Math.sinh(t);
    const v = h(x);
    if (finite(v) && finite(pv)) {
      if (v === 0) roots.push(x);
      else if (pv !== 0 && Math.sign(v) !== Math.sign(pv)) {
        const r = bisect(h, px, x, pv);
        if (finite(r) && Math.abs(h(r)) < 1e-6 * Math.max(1, Math.abs(pv), Math.abs(v))) roots.push(r);
      }
    }
    pt = t;
    px = x;
    pv = v;
  }
  // touching roots near small values
  for (const e of findExtrema(h, -100, 100, 20000)) if (Math.abs(e.y) < 1e-9) roots.push(e.x);
  return dedupe(roots, 1e-7).map((r) => (Math.abs(r - Math.round(r)) < 1e-9 ? Math.round(r) : r));
}

// ---------------------------------------------------------------------------
// Regression
// ---------------------------------------------------------------------------

export type RegressionKind = 'linear' | 'quadratic' | 'exponential';

export interface RegressionResult {
  kind: RegressionKind;
  params: Record<string, number>;
  r2: number;
  predict: Fn1;
  equation: string;
}

function rSquared(xs: number[], ys: number[], predict: Fn1): number {
  const mu = ys.reduce((a, b) => a + b, 0) / ys.length;
  const ssTot = ys.reduce((a, y) => a + (y - mu) ** 2, 0);
  const ssRes = ys.reduce((a, y, i) => a + (y - predict(xs[i])) ** 2, 0);
  return ssTot === 0 ? 1 : 1 - ssRes / ssTot;
}

function solve3(m: number[][], v: number[]): number[] | null {
  // Gaussian elimination for 3x3
  const a = m.map((row, i) => [...row, v[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-12) return null;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k < 4; k++) a[r][k] -= f * a[c][k];
    }
  }
  return [a[0][3] / a[0][0], a[1][3] / a[1][1], a[2][3] / a[2][2]];
}

const fmt = (v: number) => String(Number(v.toPrecision(6)));

export function regress(kind: RegressionKind, xs: number[], ys: number[]): RegressionResult | null {
  const n = xs.length;
  if (n < (kind === 'quadratic' ? 3 : 2)) return null;
  if (kind === 'linear') {
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    if (sxx === 0) return null;
    const m = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx;
    const b = my - m * mx;
    const predict = (x: number) => m * x + b;
    return { kind, params: { m, b }, r2: rSquared(xs, ys, predict), predict, equation: `y = ${fmt(m)}x + ${fmt(b)}` };
  }
  if (kind === 'quadratic') {
    const S = (p: number) => xs.reduce((acc, x) => acc + x ** p, 0);
    const T = (p: number) => xs.reduce((acc, x, i) => acc + x ** p * ys[i], 0);
    const sol = solve3(
      [
        [S(4), S(3), S(2)],
        [S(3), S(2), S(1)],
        [S(2), S(1), n],
      ],
      [T(2), T(1), T(0)]
    );
    if (!sol) return null;
    const [a, b, c] = sol;
    const predict = (x: number) => a * x * x + b * x + c;
    return { kind, params: { a, b, c }, r2: rSquared(xs, ys, predict), predict, equation: `y = ${fmt(a)}x² + ${fmt(b)}x + ${fmt(c)}` };
  }
  // exponential y = a·b^x, fitted on ln(y) (needs y > 0)
  if (ys.some((y) => y <= 0)) return null;
  const lin = regress('linear', xs, ys.map(Math.log));
  if (!lin) return null;
  const a = Math.exp(lin.params.b);
  const b = Math.exp(lin.params.m);
  const predict = (x: number) => a * b ** x;
  return { kind, params: { a, b }, r2: rSquared(xs, ys, predict), predict, equation: `y = ${fmt(a)}·${fmt(b)}^x` };
}
