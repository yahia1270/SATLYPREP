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
    if (Math.abs(e.y) < 1e-9) out.push(snapTouchingRoot(f, e.x));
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

/**
 * A touching (double) root found by a minimiser is only accurate to ~1e-8 (the function is flat
 * there). If a nearby small-denominator rational is an essentially exact zero, return that.
 */
function snapTouchingRoot(f: Fn1, x: number): number {
  for (let den = 1; den <= 64; den++) {
    const r = Math.round(x * den) / den;
    if (Math.abs(r - x) < 1e-6 && Math.abs(f(r)) < 1e-12) return r;
  }
  return x;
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
  for (const e of findExtrema(h, -100, 100, 20000)) if (Math.abs(e.y) < 1e-9) roots.push(snapTouchingRoot(h, e.x));
  return dedupe(roots, 1e-7).map((r) => (Math.abs(r - Math.round(r)) < 1e-9 ? Math.round(r) : r));
}

// ---------------------------------------------------------------------------
// Regression
// ---------------------------------------------------------------------------

export type RegressionKind =
  | 'linear'
  | 'quadratic'
  | 'cubic'
  | 'quartic'
  | 'exponential'
  | 'logarithmic'
  | 'power'
  | 'logistic'
  | 'sinusoidal';

export const REGRESSION_LABELS: Record<RegressionKind, string> = {
  linear: 'Linear Regression',
  quadratic: 'Quadratic Regression',
  cubic: 'Cubic Regression',
  quartic: 'Quartic Regression',
  exponential: 'Exponential Regression',
  logarithmic: 'Logarithmic Regression',
  power: 'Power Regression',
  logistic: 'Logistic Regression',
  sinusoidal: 'Sinusoidal Regression',
};

export interface RegressionResult {
  kind: RegressionKind;
  params: Record<string, number>;
  r2: number;
  /** Correlation coefficient (linear regression only). */
  r?: number;
  predict: Fn1;
  /** Plain text "y = 2x + 1" and LaTeX version. */
  equation: string;
  latex: string;
  residuals: number[];
}

function rSquared(xs: number[], ys: number[], predict: Fn1): number {
  const mu = ys.reduce((a, b) => a + b, 0) / ys.length;
  const ssTot = ys.reduce((a, y) => a + (y - mu) ** 2, 0);
  const ssRes = ys.reduce((a, y, i) => a + (y - predict(xs[i])) ** 2, 0);
  return ssTot === 0 ? (ssRes < 1e-20 ? 1 : 0) : 1 - ssRes / ssTot;
}

/** Solves A·x = b (square) by Gaussian elimination with partial pivoting; null if singular. */
function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-14) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** Polynomial least squares of the given degree; coefficients from highest power to constant. */
function polyFit(xs: number[], ys: number[], degree: number): number[] | null {
  const n = xs.length;
  if (n === 0) return null;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  const uniqueX = new Set(xs).size;
  if (uniqueX === 1) {
    const x0 = xs[0];
    const out = new Array(degree + 1).fill(0);
    if (degree > 0 && x0 !== 0) out[0] = meanY / x0 ** degree;
    else out[degree] = meanY;
    return out;
  }
  if (uniqueX < degree + 1) {
    const sub = polyFit(xs, ys, uniqueX - 1);
    if (!sub) return null;
    return [...new Array(degree + 1 - sub.length).fill(0), ...sub];
  }
  const mu = xs.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - mu) ** 2, 0) / n) || 1;
  const u = xs.map((x) => (x - mu) / sd);
  const k = degree + 1;
  const A: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  const b: number[] = new Array(k).fill(0);
  for (let i = 0; i < n; i++) {
    const pw: number[] = [1];
    for (let j = 1; j < 2 * k; j++) pw.push(pw[j - 1] * u[i]);
    for (let r = 0; r < k; r++) {
      b[r] += pw[r] * ys[i];
      for (let c = 0; c < k; c++) A[r][c] += pw[r + c];
    }
  }
  const sol = solveLinear(A, b); // sol[j] multiplies u^j
  if (!sol) {
    return degree > 0 ? [...new Array(degree).fill(0), meanY] : [meanY];
  }
  // expand Σ sol[j] ((x-mu)/sd)^j into powers of x
  const out = new Array(k).fill(0); // out[j] multiplies x^j
  let binom: number[] = [1];
  for (let j = 0; j < k; j++) {
    if (j > 0) {
      const next = new Array(j + 1).fill(0);
      for (let i = 0; i <= j; i++) next[i] = (binom[i - 1] ?? 0) + (binom[i] ?? 0);
      binom = next;
    }
    // ((x - mu)/sd)^j = sd^-j Σ_i C(j,i) x^i (-mu)^(j-i)
    for (let i = 0; i <= j; i++) out[i] += (sol[j] * binom[i] * (-mu) ** (j - i)) / sd ** j;
  }
  return out.reverse();
}

/** Levenberg–Marquardt least squares for y ≈ f(x; p). Returns refined parameters. */
export function levenbergMarquardt(
  f: (x: number, p: number[]) => number,
  xs: number[],
  ys: number[],
  start: number[],
  iterations = 300
): number[] {
  let p = [...start];
  const sse = (q: number[]) => {
    let t = 0;
    for (let i = 0; i < xs.length; i++) {
      const r = ys[i] - f(xs[i], q);
      t += r * r;
    }
    return Number.isFinite(t) ? t : Infinity;
  };
  let cost = sse(p);
  let lambda = 1e-3;
  for (let it = 0; it < iterations; it++) {
    const m = p.length;
    const JtJ: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
    const Jtr: number[] = new Array(m).fill(0);
    for (let i = 0; i < xs.length; i++) {
      const base = f(xs[i], p);
      const r = ys[i] - base;
      const row: number[] = [];
      for (let j = 0; j < m; j++) {
        const h = 1e-6 * Math.max(1, Math.abs(p[j]));
        const q1 = [...p];
        q1[j] += h;
        const q2 = [...p];
        q2[j] -= h;
        row.push((f(xs[i], q1) - f(xs[i], q2)) / (2 * h));
      }
      for (let a = 0; a < m; a++) {
        Jtr[a] += row[a] * r;
        for (let c = 0; c < m; c++) JtJ[a][c] += row[a] * row[c];
      }
    }
    let improved = false;
    for (let tries = 0; tries < 12; tries++) {
      const A = JtJ.map((row, i) => row.map((v, j) => (i === j ? v + lambda * (v || 1) : v)));
      const delta = solveLinear(A, Jtr);
      if (!delta) {
        lambda *= 10;
        continue;
      }
      const q = p.map((v, i) => v + delta[i]);
      const c2 = sse(q);
      if (c2 < cost) {
        const gain = cost - c2;
        p = q;
        cost = c2;
        lambda = Math.max(lambda / 5, 1e-12);
        improved = true;
        if (gain < 1e-14 * Math.max(1, cost)) return p;
        break;
      }
      lambda *= 5;
    }
    if (!improved) break;
  }
  return p;
}

const sig = (v: number, digits = 6) => {
  if (!Number.isFinite(v)) return 'undefined';
  if (Math.abs(v) < 1e-10) return '0';
  return String(Number(v.toPrecision(digits)));
};

const num = (v: number) => (Math.abs(v) < 1e-10 ? '0' : sig(v));

/** "−0.101x⁴ + 0.577x³ + 0x² …" as LaTeX with explicit signs. */
function polyLatex(coeffs: number[]): string {
  const deg = coeffs.length - 1;
  return coeffs
    .map((c, i) => {
      const power = deg - i;
      const body = power === 0 ? num(Math.abs(c)) : `${num(Math.abs(c))}x${power === 1 ? '' : `^{${power}}`}`;
      const neg = c < 0 && num(c) !== '0';
      if (i === 0) return `${neg ? '-' : ''}${body}`;
      return `${neg ? '-' : '+'}${body}`;
    })
    .join('');
}
const polyText = (coeffs: number[]) => polyLatex(coeffs).replace(/\^\{(\d)\}/g, '^$1').replace(/([+-])/g, ' $1 ').replace(/^ - /, '-').trim();

const DEGREE: Partial<Record<RegressionKind, number>> = { linear: 1, quadratic: 2, cubic: 3, quartic: 4 };

export function minPointsFor(_kind: RegressionKind): number {
  return 2;
}

export function regress(kind: RegressionKind, xs: number[], ys: number[]): RegressionResult | null {
  const n = xs.length;
  if (n < 2 || ys.length !== n) return null;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  const finish = (
    predict: Fn1,
    params: Record<string, number>,
    equation: string,
    latex: string,
    extra: Partial<RegressionResult> = {}
  ): RegressionResult | null => {
    if (![...xs.map(predict)].every(Number.isFinite)) return null;
    return {
      kind,
      params,
      r2: rSquared(xs, ys, predict),
      predict,
      equation,
      latex,
      residuals: ys.map((y, i) => y - predict(xs[i])),
      ...extra,
    };
  };

  const degree = DEGREE[kind];
  if (degree) {
    const c = polyFit(xs, ys, degree);
    if (!c) return null;
    const predict = (x: number) => c.reduce((acc, k) => acc * x + k, 0);
    const names = ['a', 'b', 'c', 'd', 'e'];
    const params: Record<string, number> =
      degree === 1 ? { m: c[0], b: c[1] } : Object.fromEntries(c.map((v, i) => [names[i], v]));
    const res = finish(predict, params, `y = ${polyText(c)}`, `y=${polyLatex(c)}`);
    if (res && degree === 1) {
      const sign = c[0] < 0 ? -1 : 1;
      res.r = c[0] === 0 ? 0 : sign * Math.sqrt(Math.max(0, res.r2));
    }
    return res;
  }

  if (kind === 'logarithmic') {
    if (xs.some((x) => x <= 0)) return null;
    const logXs = xs.map(Math.log);
    const c = new Set(logXs).size === 1 ? [0, meanY] : polyFit(logXs, ys, 1);
    if (!c) return null;
    const [b, a] = c;
    return finish((x) => a + b * Math.log(x), { a, b }, `y = ${num(a)} + ${num(b)} ln(x)`, `y=${num(a)}${b < 0 ? '-' : '+'}${num(Math.abs(b))}\\ln\\left(x\\right)`);
  }

  if (kind === 'exponential') {
    const sign = ys.every((y) => y > 0) ? 1 : ys.every((y) => y < 0) ? -1 : 0;
    let start: [number, number] = [meanY || 1, 0];
    if (sign && new Set(xs).size >= 2) {
      const lin = polyFit(xs, ys.map((y) => Math.log(sign * y)), 1);
      if (lin) start = [sign * Math.exp(lin[1]), lin[0]];
    }
    const [a, b] = levenbergMarquardt((x, p) => p[0] * Math.exp(p[1] * x), xs, ys, start);
    return finish((x) => a * Math.exp(b * x), { a, b }, `y = ${num(a)}e^(${num(b)}x)`, `y=${num(a)}e^{${num(b)}x}`);
  }

  if (kind === 'power') {
    if (xs.some((x) => x <= 0)) return null;
    const logXs = xs.map(Math.log);
    const sign = ys.every((y) => y > 0) ? 1 : ys.every((y) => y < 0) ? -1 : 0;
    let start: [number, number] = [meanY || 1, 0];
    if (sign && new Set(logXs).size >= 2) {
      const lin = polyFit(logXs, ys.map((y) => Math.log(sign * y)), 1);
      if (lin) start = [sign * Math.exp(lin[1]), lin[0]];
    }
    const [a, b] = levenbergMarquardt((x, p) => p[0] * x ** p[1], xs, ys, start);
    return finish((x) => a * x ** b, { a, b }, `y = ${num(a)}x^${num(b)}`, `y=${num(a)}x^{${num(b)}}`);
  }

  if (kind === 'logistic') {
    // y = c / (1 + a·e^(−b·x))
    const maxY = Math.max(...ys);
    const minY = Math.min(...ys);
    const c0 = maxY + 0.1 * (maxY - minY || 1);
    const z = ys.map((y) => Math.log(Math.max(1e-9, c0 / Math.max(y, 1e-9) - 1)));
    const lin = new Set(xs).size >= 2 ? polyFit(xs, z, 1) : null;
    const start = lin ? [c0, Math.exp(lin[1]), -lin[0]] : [meanY * 2 || 1, 1, 0];
    const [c, a, b] = levenbergMarquardt((x, p) => p[0] / (1 + p[1] * Math.exp(-p[2] * x)), xs, ys, start, 600);
    const pred = (x: number) => c / (1 + a * Math.exp(-b * x));
    if ([...xs.map(pred)].every(Number.isFinite)) {
      return finish(pred, { c, a, b }, `y = ${num(c)} / (1 + ${num(a)}e^(−${num(b)}x))`, `y=\\frac{${num(c)}}{1+${num(a)}e^{-${num(b)}x}}`);
    }
    const fc = meanY * 2;
    return finish((x) => fc / (1 + Math.exp(0 * x)), { c: fc, a: 1, b: 0 }, `y = ${num(fc)} / (1 + 1e^(−0x))`, `y=\\frac{${num(fc)}}{1+1e^{-0x}}`);
  }

  // sinusoidal: y = a·sin(b(x − c)) + d
  const uniqueX = new Set(xs).size;
  if (uniqueX === 1) {
    return finish((_x) => meanY, { a: 0, b: 1, c: 0, d: meanY }, `y = 0 sin(1(x − 0)) + ${num(meanY)}`, `y=0\\sin\\left(1\\left(x-0\\right)\\right)+${num(meanY)}`);
  }
  const range = Math.max(...xs) - Math.min(...xs) || 1;
  type Cand = { b: number; A: number; B: number; d: number; err: number };
  const cands: Cand[] = [];
  if (uniqueX >= 3) {
    for (let k = 1; k <= 400; k++) {
      const b = (k * Math.PI) / range / 4; // up to ~100 half-cycles over the range
      // linear LS for A·sin(bx) + B·cos(bx) + d
      const M: number[][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const v = [0, 0, 0];
      xs.forEach((x, i) => {
        const row = [Math.sin(b * x), Math.cos(b * x), 1];
        for (let r = 0; r < 3; r++) {
          v[r] += row[r] * ys[i];
          for (let c = 0; c < 3; c++) M[r][c] += row[r] * row[c];
        }
      });
      const sol = solveLinear(M, v);
      if (!sol) continue;
      const err = xs.reduce((a, x, i) => a + (ys[i] - (sol[0] * Math.sin(b * x) + sol[1] * Math.cos(b * x) + sol[2])) ** 2, 0);
      cands.push({ b, A: sol[0], B: sol[1], d: sol[2], err });
    }
  }
  let start: [number, number, number, number];
  if (cands.length > 0) {
    // Prefer the lowest frequency among (near-)equally good fits: higher ones are aliases
    // of the same samples.
    const minErr = Math.min(...cands.map((c) => c.err));
    const best = cands.find((c) => c.err <= minErr * (1 + 1e-6) + 1e-9)!;
    const amp0 = Math.hypot(best.A, best.B);
    const phase0 = Math.atan2(best.B, best.A); // A sin + B cos = amp·sin(bx + phase)
    start = [amp0, best.b, -phase0 / best.b, best.d];
  } else {
    // Two distinct x values (e.g. 2-point dataset): fit a half-period sine curve through both group means
    const grouped = new Map<number, number[]>();
    xs.forEach((x, i) => grouped.set(x, [...(grouped.get(x) ?? []), ys[i]]));
    const pts = [...grouped.entries()]
      .sort((p, q) => p[0] - q[0])
      .map(([x, vals]) => [x, vals.reduce((s, v) => s + v, 0) / vals.length] as const);
    const [x1, y1] = pts[0];
    const [x2, y2] = pts[pts.length - 1];
    const d0 = (y1 + y2) / 2;
    const a0 = Math.abs(y2 - y1) / 2;
    const b0 = Math.PI / (x2 - x1);
    const xm = (x1 + x2) / 2;
    const c0 = y2 >= y1 ? xm : xm + (x2 - x1);
    start = [a0, b0, c0, d0];
  }
  let [a, b, c, d] = levenbergMarquardt((x, p) => p[0] * Math.sin(p[1] * (x - p[2])) + p[3], xs, ys, start, 400);
  if (a < 0) {
    a = -a;
    c += Math.PI / b;
  }
  const period = (2 * Math.PI) / Math.abs(b || 1);
  c = ((c % period) + period) % period; // tidy phase into one period
  return finish((x) => a * Math.sin(b * (x - c)) + d, { a, b, c, d }, `y = ${num(a)} sin(${num(b)}(x − ${num(c)})) + ${num(d)}`, `y=${num(a)}\\sin\\left(${num(b)}\\left(x-${num(c)}\\right)\\right)+${num(d)}`);
}
