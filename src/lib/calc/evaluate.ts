import { CONSTANTS, type Condition, type Node, type RelOp } from './parser.ts';
import { DIST_NAMES, makeDist, makeDiscrete, type Dist } from './dist.ts';
import { runTest, TEST_NAMES, type TestResult } from './infer.ts';
import { det, inverse, isRect, multiply, power, rref, transpose, type Matrix } from './linalg.ts';

export type Scope = Record<string, number>;
export type NumFn = (scope: Scope) => number;

export interface UserFunction {
  params: string[];
  body: Node;
  restrict?: Condition[];
}

export interface EvalEnv {
  angleMode: 'rad' | 'deg';
  functions: Record<string, UserFunction>;
  /** Table columns (x_1, y_1, …) usable inside statistics functions: mean(y_1). */
  lists?: Record<string, number[]>;
  /** Points defined as variables: A = (2, 3). */
  points?: Record<string, [number, number]>;
  /** Distributions defined as variables: D = normaldist(0, 1). */
  dists?: Record<string, Node>;
  /** Matrices defined as variables: M = [[1, 2], [3, 4]]. */
  matrices?: Record<string, Matrix>;
  /** Hypothesis tests defined as variables: T = ttest(L). */
  tests?: Record<string, Node>;
}

const tidy = (v: number) => (Number.isFinite(v) ? Number(v.toPrecision(11)) : v);
/** Numerical derivative (5-point stencil) of a one-variable function. */
function derivative(f: (t: number) => number, a: number, order = 1): number {
  if (order === 2) {
    const h = 1e-2 * Math.max(1, Math.abs(a));
    return tidy((-f(a + 2 * h) + 16 * f(a + h) - 30 * f(a) + 16 * f(a - h) - f(a - 2 * h)) / (12 * h * h));
  }
  const h = 1e-3 * Math.max(1, Math.abs(a));
  return tidy((8 * (f(a + h) - f(a - h)) - (f(a + 2 * h) - f(a - 2 * h))) / (12 * h));
}
/** Simpson's rule, with a change of variable for infinite limits. */
function integrate(f: (t: number) => number, lo: number, hi: number): number {
  if (Number.isNaN(lo) || Number.isNaN(hi)) return NaN;
  if (lo === hi) return 0;
  if (lo > hi) return -integrate(f, hi, lo);
  let g = f, a = lo, b = hi;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    a = 0;
    b = 1 - 1e-9;
    if (Number.isFinite(lo)) g = (t) => f(lo + t / (1 - t)) / (1 - t) ** 2;
    else if (Number.isFinite(hi)) g = (t) => f(hi - t / (1 - t)) / (1 - t) ** 2;
    else {
      a = -b;
      g = (t) => f(t / (1 - t * t)) * ((1 + t * t) / (1 - t * t) ** 2);
    }
  }
  const n = 4000;
  const h = (b - a) / n;
  let sum = g(a) + g(b);
  for (let i = 1; i < n; i++) sum += g(a + i * h) * (i % 2 ? 4 : 2);
  return tidy((sum * h) / 3);
}

/** Points: (2, 3), a variable holding a point, or midpoint(A, B). */
export function compilePoint(node: Node, env: EvalEnv): ((s: Scope) => [number, number]) | null {
  if (node.type === 'tuple' && node.items.length === 2) {
    const [fx, fy] = node.items.map((i) => compile(i, env));
    return (s) => [fx(s), fy(s)];
  }
  if (node.type === 'var' && env.points && node.name in env.points) {
    const pt = env.points[node.name];
    return () => pt;
  }
  if (node.type === 'call' && node.name === 'midpoint' && node.args.length === 2) {
    const a = compilePoint(node.args[0], env);
    const b = compilePoint(node.args[1], env);
    if (a && b) return (s) => { const p = a(s), q = b(s); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
  }
  return null;
}

const MAX_CALL_DEPTH = 64;

/** Approximates x as p/q with a small denominator (used for real odd roots of negatives). */
function smallFraction(x: number): [number, number] | null {
  for (let q = 1; q <= 64; q++) {
    const p = Math.round(x * q);
    if (Math.abs(p / q - x) < 1e-9) return [p, q];
  }
  return null;
}

/** x^y over the reals: (-8)^(1/3) = -2, (-8)^(2/3) = 4. */
export function realPow(x: number, y: number): number {
  const r = Math.pow(x, y);
  if (!Number.isNaN(r) || x >= 0) return r;
  const frac = smallFraction(y);
  if (!frac) return NaN;
  const [p, q] = frac;
  if (q % 2 === 0) return NaN;
  const mag = Math.pow(-x, p / q);
  return p % 2 === 0 ? mag : -mag;
}

export function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) return NaN;
  if (n > 170) return Infinity;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function gcd2(a: number, b: number): number {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) [a, b] = [b, a % b];
  return a;
}

const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = sorted(xs);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function ranks(xs: number[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
export function quantileOf(xs: number[], p: number): number {
  const v = sorted(xs);
  if (!v.length || !(p >= 0 && p <= 1)) return NaN;
  const pos = p * (v.length - 1);
  const lo = Math.floor(pos);
  return v[lo] + (pos - lo) * ((v[Math.min(lo + 1, v.length - 1)] ?? v[lo]) - v[lo]);
}
function variance(xs: number[], sample: boolean): number {
  const n = xs.length;
  if (n < (sample ? 2 : 1)) return NaN;
  const mu = mean(xs);
  return xs.reduce((a, x) => a + (x - mu) ** 2, 0) / (sample ? n - 1 : n);
}

const holdsOp = (a: number, op: RelOp, b: number) =>
  op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b + 1e-12 : op === '>=' ? a >= b - 1e-12 : Math.abs(a - b) < 1e-9;

function compileConditions(
  conds: Condition[],
  env: EvalEnv,
  active: ReadonlySet<string>
): (s: Scope) => boolean {
  type Compiled = { fs: Array<(s: Scope) => number>; ops: RelOp[]; or?: Compiled };
  const comp = (c: Condition): Compiled => ({
    fs: c.nodes.map((n) => compile(n, env, active)),
    ops: c.ops,
    or: c.or && comp(c.or),
  });
  const orHolds = (t: Compiled | undefined, sc: Scope): boolean => {
    if (!t) return false;
    const v = t.fs.map((f) => f(sc));
    return t.ops.every((op, i) => holdsOp(v[i], op, v[i + 1])) || orHolds(t.or, sc);
  };
  const tests = conds.map((c) => comp(c));
  return (sc: Scope) =>
    tests.every((t) => {
      const v = t.fs.map((f) => f(sc));
      return t.ops.every((op, i) => holdsOp(v[i], op, v[i + 1])) || orHolds(t.or, sc);
    });
}

/**
 * Compiles a node to a function of the scope (x, y and variables). Lists inside variadic
 * functions are flattened: mean([1,2,3]) == mean(1,2,3).
 */
export function compile(node: Node, env: EvalEnv, active: ReadonlySet<string> = new Set()): NumFn {
  const toRad = env.angleMode === 'deg' ? Math.PI / 180 : 1;
  const fromRad = env.angleMode === 'deg' ? 180 / Math.PI : 1;

  const compileMany = (args: Node[]): Array<(s: Scope) => number[]> =>
    args.map((a) => {
      const lf = compileList(a, env);
      if (lf) return lf;
      const f = compile(a, env, active);
      return (s: Scope) => [f(s)];
    });

  switch (node.type) {
    case 'num': {
      const v = node.value;
      return () => v;
    }
    case 'var': {
      const name = node.name;
      if (name in CONSTANTS) {
        const v = CONSTANTS[name];
        return (s) => (name in s ? s[name] : v);
      }
      return (s) => (name in s ? s[name] : NaN);
    }
    case 'neg': {
      const a = compile(node.arg, env, active);
      return (s) => -a(s);
    }
    case 'fact': {
      const a = compile(node.arg, env, active);
      return (s) => factorial(a(s));
    }
    case 'pct': {
      const a = compile(node.arg, env, active);
      return (s) => a(s) / 100;
    }
    case 'bin': {
      const l = compile(node.left, env, active);
      const r = compile(node.right, env, active);
      switch (node.op) {
        case '+':
          return (s) => l(s) + r(s);
        case '-':
          return (s) => l(s) - r(s);
        case '*':
          return (s) => l(s) * r(s);
        case '/':
          return (s) => l(s) / r(s);
        case '^':
          return (s) => realPow(l(s), r(s));
      }
      break;
    }
    case 'big': {
      const lo = compile(node.lo, env, active);
      const hi = compile(node.hi, env, active);
      const body = compile(node.body, env, active);
      const v = node.v;
      const at = (s: Scope, t: number) => body(Object.assign(Object.create(s), { [v]: t }));
      if (node.kind === 'int') return (s) => integrate((t) => at(s, t), lo(s), hi(s));
      return (s) => {
        const a = Math.round(lo(s)), b = Math.round(hi(s));
        if (!Number.isFinite(a) || !Number.isFinite(b) || b - a > 1e6) return NaN;
        let acc = node.kind === 'sum' ? 0 : 1;
        for (let k = a; k <= b; k++) acc = node.kind === 'sum' ? acc + at(s, k) : acc * at(s, k);
        return tidy(acc);
      };
    }
    case 'deriv': {
      const body = compile(node.body, env, active);
      const v = node.v;
      return (s) => (v in s ? derivative((t) => body(Object.assign(Object.create(s), { [v]: t })), s[v]) : NaN);
    }
    case 'index': {
      const lf = compileList(node.obj, env);
      if (!lf || compileList(node.idx, env)) return () => NaN;
      const k = compile(node.idx, env, active);
      return (s) => lf(s)[Math.round(k(s)) - 1] ?? NaN;
    }
    case 'range':
      return () => NaN;
    case 'member': {
      const o = node.obj;
      // confidence interval bounds: T.conf(0.95).lower
      if (o.type === 'member' && o.name === 'conf' && (node.name === 'lower' || node.name === 'upper')) {
        const spec = testSpec(o.obj, env);
        const level = o.args[0] ? compile(o.args[0], env, active) : () => 0.95;
        if (!spec) return () => NaN;
        return (s) => {
          const r = evalTestSpec(spec, env, s);
          return r ? tidy(r.conf(level(s))[node.name === 'lower' ? 0 : 1]) : NaN;
        };
      }
      const spec = testSpec(o, env);
      if (spec) {
        const key = node.name === 'pvalue' ? 'p' : node.name;
        return (s) => {
          const r = evalTestSpec(spec, env, s);
          const v = r ? (r as unknown as Record<string, unknown>)[key] : NaN;
          return typeof v === 'number' ? tidy(v) : NaN;
        };
      }
      const dn = o.type === 'var' ? env.dists?.[o.name] : o.type === 'call' && DIST_NAMES.has(o.name) ? o : undefined;
      if (!dn || dn.type !== 'call') return () => NaN;
      const build = buildDist(dn, env);
      const args = node.args.map((a) => compile(a, env, active));
      const name = node.name;
      return (s) => {
        const d = build(s);
        if (!d) return NaN;
        const a0 = args[0] ? args[0](s) : NaN;
        switch (name) {
          case 'pdf': return d.pdf(a0);
          case 'cdf': return args[1] ? d.cdf(args[1](s)) - d.cdf(a0) : d.cdf(a0);
          case 'inversecdf': return d.inv(a0);
          case 'mean': return d.mean;
          case 'stdev': return d.stdev;
          case 'variance': return d.stdev ** 2;
          case 'median': return d.inv(0.5);
        }
        return NaN;
      };
    }
    case 'tuple':
    case 'list':
      return () => NaN; // points/lists aren't numbers
    case 'call': {
      if (node.prime && env.functions[node.name]) {
        const arg = compile(node.args[0], env, active);
        const inner = compile({ type: 'call', name: node.name, args: [{ type: 'var', name: '__t' }] }, env, active);
        const order = node.prime;
        return (s) => derivative((t) => inner(Object.assign(Object.create(s), { __t: t })), arg(s), order);
      }
      const user = env.functions[node.name];
      if (user) {
        // Recursive definitions (f calls f) aren't supported: they'd never finish.
        if (active.has(node.name) || active.size > MAX_CALL_DEPTH) return () => NaN;
        const nextActive = new Set([...active, node.name]);
        const argFns = node.args.map((a) => compile(a, env, active));
        const body = compile(user.body, env, nextActive);
        const check = user.restrict && user.restrict.length > 0 ? compileConditions(user.restrict, env, nextActive) : null;
        const params = user.params;
        return (s) => {
          const inner: Scope = Object.create(s);
          for (let i = 0; i < params.length; i++) inner[params[i]] = argFns[i] ? argFns[i](s) : NaN;
          if (check && !check(inner)) return NaN;
          return body(inner);
        };
      }
      const many = compileMany(node.args);
      const all = (s: Scope) => many.flatMap((f) => f(s));
      const one = (s: Scope) => (many[0] ? many[0](s)[0] : NaN);
      const two = (s: Scope) => (many[1] ? many[1](s)[0] : NaN);
      switch (node.name) {
        case 'sin': return (s) => Math.sin(one(s) * toRad);
        case 'cos': return (s) => Math.cos(one(s) * toRad);
        case 'tan': return (s) => Math.tan(one(s) * toRad);
        case 'sec': return (s) => 1 / Math.cos(one(s) * toRad);
        case 'csc': return (s) => 1 / Math.sin(one(s) * toRad);
        case 'cot': return (s) => 1 / Math.tan(one(s) * toRad);
        case 'arcsin': case 'asin': return (s) => Math.asin(one(s)) * fromRad;
        case 'arccos': case 'acos': return (s) => Math.acos(one(s)) * fromRad;
        case 'arctan': case 'atan': return (s) => Math.atan(one(s)) * fromRad;
        case 'sinh': return (s) => Math.sinh(one(s));
        case 'cosh': return (s) => Math.cosh(one(s));
        case 'tanh': return (s) => Math.tanh(one(s));
        case 'csch': return (s) => 1 / Math.sinh(one(s));
        case 'sech': return (s) => 1 / Math.cosh(one(s));
        case 'coth': return (s) => 1 / Math.tanh(one(s));
        case 'arccsc': return (s) => Math.asin(1 / one(s)) * fromRad;
        case 'arcsec': return (s) => Math.acos(1 / one(s)) * fromRad;
        case 'arccot': return (s) => Math.atan(1 / one(s)) * fromRad;
        case 'var': return (s) => variance(all(s), true);
        case 'varp': return (s) => variance(all(s), false);
        case 'total': return (s) => all(s).reduce((a, b) => a + b, 0);
        case 'mad': return (s) => { const v = all(s); const m = mean(v); return v.reduce((a, x) => a + Math.abs(x - m), 0) / v.length; };
        case 'det': case 'trace': case 'rank': case 'rows': case 'columns': {
          const m = compileMatrix(node.args[0], env);
          if (!m) return () => NaN;
          const name = node.name;
          return (s) => {
            const M = m(s);
            if (!isRect(M)) return NaN;
            if (name === 'det') return det(M);
            if (name === 'rank') return rref(M).rank;
            if (name === 'rows') return M.length;
            if (name === 'columns') return M[0].length;
            return M.length === M[0].length ? M.reduce((a, r, i) => a + r[i], 0) : NaN;
          };
        }
        case 'distance': {
          const a = compilePoint(node.args[0], env);
          const b = compilePoint(node.args[1], env);
          if (!a || !b) return () => NaN;
          return (s) => Math.hypot(a(s)[0] - b(s)[0], a(s)[1] - b(s)[1]);
        }
        case 'quantile': case 'quartile': {
          const isQ = node.name === 'quartile';
          return (s) => {
            const v = sorted(many[0] ? many[0](s) : []);
            const p = isQ ? two(s) / 4 : two(s);
            if (!v.length || !(p >= 0 && p <= 1)) return NaN;
            const pos = p * (v.length - 1);
            const lo = Math.floor(pos);
            return v[lo] + (pos - lo) * ((v[Math.min(lo + 1, v.length - 1)] ?? v[lo]) - v[lo]);
          };
        }
        case 'cov': case 'covp': case 'corr': case 'spearman': {
          const name = node.name;
          return (s) => {
            let a = many[0] ? many[0](s) : [];
            let b = many[1] ? many[1](s) : [];
            if (a.length !== b.length || a.length < 2) return NaN;
            if (name === 'spearman') { a = ranks(a); b = ranks(b); }
            const ma = mean(a), mb = mean(b);
            let sab = 0, saa = 0, sbb = 0;
            for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
            if (name === 'cov') return sab / (a.length - 1);
            if (name === 'covp') return sab / a.length;
            return sab / Math.sqrt(saa * sbb);
          };
        }
        case 'random': return () => Math.random();
        case 'sqrt': return (s) => Math.sqrt(one(s));
        case 'cbrt': return (s) => Math.cbrt(one(s));
        case 'nthroot': return (s) => realPow(two(s), 1 / one(s)); // nthroot(n, x), index first like Desmos
        case 'abs': return (s) => Math.abs(one(s));
        case 'ln': return (s) => Math.log(one(s));
        case 'log':
          return (s) => (many.length > 1 ? Math.log(one(s)) / Math.log(two(s)) : Math.log10(one(s)));
        case 'exp': return (s) => Math.exp(one(s));
        case 'floor': return (s) => Math.floor(one(s));
        case 'ceil': return (s) => Math.ceil(one(s));
        case 'sign': return (s) => Math.sign(one(s));
        case 'round':
          return (s) => {
            const digits = many.length > 1 ? two(s) : 0;
            const f = 10 ** digits;
            return Math.round(one(s) * f) / f;
          };
        case 'min': return (s) => Math.min(...all(s));
        case 'max': return (s) => Math.max(...all(s));
        case 'sum': return (s) => all(s).reduce((a, b) => a + b, 0);
        case 'count': return (s) => all(s).length;
        case 'mean': return (s) => mean(all(s));
        case 'median': return (s) => median(all(s));
        case 'stdev': return (s) => Math.sqrt(variance(all(s), true));
        case 'stdevp': return (s) => Math.sqrt(variance(all(s), false));
        case 'mod': return (s) => { const a = one(s), b = two(s); return ((a % b) + b) % b; };
        case 'gcd': return (s) => all(s).reduce((a, b) => gcd2(a, b));
        case 'lcm': return (s) => all(s).reduce((a, b) => (a && b ? Math.abs(a * b) / gcd2(a, b) : 0));
        case 'nCr': return (s) => { const n = one(s), k = two(s); return factorial(n) / (factorial(k) * factorial(n - k)); };
        case 'nPr': return (s) => { const n = one(s), k = two(s); return factorial(n) / factorial(n - k); };
      }
      return () => NaN;
    }
  }
  return () => NaN;
}

/** Formats a number for display: up to 10 significant digits, no float noise. */
export function formatNumber(v: number, maxDigits = 10): string {
  if (Number.isNaN(v)) return 'undefined';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '-∞';
  if (Math.abs(v) < 1e-12) return '0';
  const abs = Math.abs(v);
  if (abs >= 1e12 || abs < 1e-6) {
    const [m, e] = v.toExponential(maxDigits - 1).split('e');
    return `${String(Number(m))} × 10^${Number(e)}`;
  }
  return String(Number(v.toPrecision(maxDigits)));
}

/** Desmos Scientific groups the integer part of long numbers with thin spaces: 5588 -> "5 588". */
export function groupDigits(s: string, sep = '\u2009'): string {
  const m = /^(-?)(\d{4,})(\.\d+)?$/.exec(s);
  if (!m) return s;
  return m[1] + m[2].replace(/\B(?=(\d{3})+(?!\d))/g, sep) + (m[3] ?? '');
}

export type Complex = [number, number];
export type ComplexFn = (scope: Scope, complexVars?: Record<string, Complex>) => Complex;

const cAdd = (a: Complex, b: Complex): Complex => [a[0] + b[0], a[1] + b[1]];
const cSub = (a: Complex, b: Complex): Complex => [a[0] - b[0], a[1] - b[1]];
const cMul = (a: Complex, b: Complex): Complex => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cDiv = (a: Complex, b: Complex): Complex => {
  const d = b[0] * b[0] + b[1] * b[1];
  return d === 0 ? [NaN, NaN] : [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const cExp = (a: Complex): Complex => {
  const r = Math.exp(a[0]);
  return [r * Math.cos(a[1]), r * Math.sin(a[1])];
};
const cLn = (a: Complex): Complex => [Math.log(Math.hypot(a[0], a[1])), Math.atan2(a[1], a[0])];
const cPow = (a: Complex, b: Complex): Complex => {
  if (a[0] === 0 && a[1] === 0) {
    if (b[1] !== 0 || b[0] < 0) return [NaN, NaN];
    return b[0] === 0 ? [1, 0] : [0, 0];
  }
  if (Math.abs(a[1]) < 1e-13 && Math.abs(b[1]) < 1e-13 && a[0] >= 0) {
    return [Math.pow(a[0], b[0]), 0];
  }
  return cExp(cMul(b, cLn(a)));
};
const cSqrt = (a: Complex): Complex => {
  const r = Math.hypot(a[0], a[1]);
  if (r === 0) return [0, 0];
  const re = Math.sqrt((r + a[0]) / 2);
  const im = (a[1] < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (r - a[0]) / 2));
  return [re, im];
};
const cSin = (a: Complex): Complex => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])];
const cCos = (a: Complex): Complex => [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])];

export function formatComplex(re: number, im: number, maxDigits = 10): string {
  if (!Number.isFinite(re) || !Number.isFinite(im)) return 'undefined';
  const r = Math.abs(re) < 1e-12 ? 0 : re;
  const m = Math.abs(im) < 1e-12 ? 0 : im;
  if (m === 0) return formatNumber(r, maxDigits);
  const imAbs = Math.abs(m);
  const imPart = Math.abs(imAbs - 1) < 1e-12 ? 'i' : `${formatNumber(imAbs, maxDigits)}i`;
  if (r === 0) return m < 0 ? `-${imPart}` : imPart;
  return `${formatNumber(r, maxDigits)} ${m < 0 ? '−' : '+'} ${imPart}`;
}

export function compileComplex(node: Node, env: EvalEnv, active: ReadonlySet<string> = new Set()): ComplexFn {
  const toRad = env.angleMode === 'deg' ? Math.PI / 180 : 1;
  switch (node.type) {
    case 'num': {
      const v = node.value;
      return () => [v, 0];
    }
    case 'var': {
      const name = node.name;
      if (name === 'i') {
        return (s, cv) => (cv && 'i' in cv ? cv.i : 'i' in s ? [s.i, 0] : [0, 1]);
      }
      if (name in CONSTANTS) {
        const v = CONSTANTS[name];
        return (s, cv) => (cv && name in cv ? cv[name] : name in s ? [s[name], 0] : [v, 0]);
      }
      return (s, cv) => (cv && name in cv ? cv[name] : name in s ? [s[name], 0] : [NaN, NaN]);
    }
    case 'neg': {
      const a = compileComplex(node.arg, env, active);
      return (s, cv) => { const v = a(s, cv); return [-v[0], -v[1]]; };
    }
    case 'pct': {
      const a = compileComplex(node.arg, env, active);
      return (s, cv) => { const v = a(s, cv); return [v[0] / 100, v[1] / 100]; };
    }
    case 'fact': {
      const a = compileComplex(node.arg, env, active);
      return (s, cv) => {
        const v = a(s, cv);
        return Math.abs(v[1]) < 1e-12 ? [factorial(v[0]), 0] : [NaN, NaN];
      };
    }
    case 'bin': {
      const l = compileComplex(node.left, env, active);
      const r = compileComplex(node.right, env, active);
      switch (node.op) {
        case '+': return (s, cv) => cAdd(l(s, cv), r(s, cv));
        case '-': return (s, cv) => cSub(l(s, cv), r(s, cv));
        case '*': return (s, cv) => cMul(l(s, cv), r(s, cv));
        case '/': return (s, cv) => cDiv(l(s, cv), r(s, cv));
        case '^': return (s, cv) => cPow(l(s, cv), r(s, cv));
      }
      break;
    }
    case 'call': {
      const user = env.functions[node.name];
      if (user && !active.has(node.name) && active.size <= MAX_CALL_DEPTH) {
        const nextActive = new Set([...active, node.name]);
        const argFns = node.args.map((a) => compileComplex(a, env, active));
        const body = compileComplex(user.body, env, nextActive);
        const check = user.restrict && user.restrict.length > 0 ? compileConditions(user.restrict, env, nextActive) : null;
        const params = user.params;
        return (s, cv) => {
          const nextCv: Record<string, Complex> = { ...(cv ?? {}) };
          const innerScope: Scope | null = check ? Object.create(s) : null;
          for (let k = 0; k < params.length; k++) {
            const val = argFns[k] ? argFns[k](s, cv) : ([NaN, NaN] as Complex);
            nextCv[params[k]] = val;
            if (innerScope) {
              innerScope[params[k]] = Math.abs(val[1]) < 1e-12 ? val[0] : NaN;
            }
          }
          if (check && innerScope && !check(innerScope)) return [NaN, NaN];
          return body(s, nextCv);
        };
      }
      const a0 = node.args[0] ? compileComplex(node.args[0], env, active) : () => [NaN, NaN] as Complex;
      const a1 = node.args[1] ? compileComplex(node.args[1], env, active) : () => [NaN, NaN] as Complex;
      switch (node.name) {
        case 'sqrt': return (s, cv) => cSqrt(a0(s, cv));
        case 'cbrt': return (s, cv) => cPow(a0(s, cv), [1 / 3, 0]);
        case 'nthroot': return (s, cv) => cPow(a1(s, cv), cDiv([1, 0], a0(s, cv)));
        case 'abs': return (s, cv) => { const v = a0(s, cv); return [Math.hypot(v[0], v[1]), 0]; };
        case 'exp': return (s, cv) => cExp(a0(s, cv));
        case 'ln': return (s, cv) => cLn(a0(s, cv));
        case 'log':
          return (s, cv) =>
            node.args.length > 1
              ? cDiv(cLn(a0(s, cv)), cLn(a1(s, cv)))
              : cDiv(cLn(a0(s, cv)), [Math.LN10, 0]);
        case 'sin': return (s, cv) => { const v = a0(s, cv); return cSin([v[0] * toRad, v[1] * toRad]); };
        case 'cos': return (s, cv) => { const v = a0(s, cv); return cCos([v[0] * toRad, v[1] * toRad]); };
        case 'tan': return (s, cv) => { const v = a0(s, cv); const z: Complex = [v[0] * toRad, v[1] * toRad]; return cDiv(cSin(z), cCos(z)); };
      }
      const realFn = compile(node, env, active);
      return (s) => [realFn(s), 0];
    }
  }
  const realFn = compile(node, env, active);
  return (s) => [realFn(s), 0];
}

/** Simple fraction for a decimal when one exists with a small denominator (0.6666… → "2/3"). */
export function toFraction(v: number, maxDen = 1000): string | null {
  if (!Number.isFinite(v) || Number.isInteger(v)) return null;
  // continued fractions
  let h1 = 1, h0 = 0, k1 = 0, k0 = 1, x = v;
  for (let i = 0; i < 25; i++) {
    const a = Math.floor(x);
    [h1, h0] = [a * h1 + h0, h1];
    [k1, k0] = [a * k1 + k0, k1];
    if (k1 > maxDen) return null;
    if (Math.abs(v - h1 / k1) < 1e-9 * Math.max(1, Math.abs(v))) {
      return k1 === 1 ? null : `${h1}/${k1}`;
    }
    const frac = x - a;
    if (frac < 1e-12) break;
    x = 1 / frac;
  }
  return null;
}


/** Functions whose result is a list (shown as [a, b, c]). */
export const LIST_FUNCS = new Set(['sort', 'unique', 'shuffle', 'join', 'random', 'repeat']);

/** Compiles a list-valued expression, or returns null when the node isn't one. */
export function compileList(node: Node | undefined, env: EvalEnv): ((s: Scope) => number[]) | null {
  if (!node) return null;
  if (node.type === 'var' && env.lists && node.name in env.lists) {
    const v = env.lists[node.name];
    return () => v;
  }
  if (node.type === 'range') {
    const f = compile(node.first, env);
    const sec = node.second ? compile(node.second, env) : null;
    const e = compile(node.end, env);
    return (s) => {
      const a = f(s), end = e(s);
      const step = sec ? sec(s) - a : 1;
      if (!Number.isFinite(a) || !Number.isFinite(end) || !step || (end - a) / step < 0) return [];
      const n = Math.min(10000, Math.floor((end - a) / step + 1e-9) + 1);
      return Array.from({ length: n }, (_, i) => a + i * step);
    };
  }
  if (node.type === 'index') {
    const idx = compileList(node.idx, env);
    const lf = compileList(node.obj, env);
    if (!idx || !lf) return null;
    return (s) => idx(s).map((k) => lf(s)[Math.round(k) - 1] ?? NaN);
  }
  if (node.type === 'neg') {
    const l = compileList(node.arg, env);
    return l ? (s) => l(s).map((v) => -v) : null;
  }
  if (node.type === 'bin') {
    const l = compileList(node.left, env);
    const r = compileList(node.right, env);
    if (!l && !r) return null;
    const lf = l ?? ((f) => (s: Scope) => [f(s)])(compile(node.left, env));
    const rf = r ?? ((f) => (s: Scope) => [f(s)])(compile(node.right, env));
    const op = node.op;
    const apply = (a: number, b: number) => (op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '/' ? a / b : realPow(a, b));
    return (s) => {
      const A = lf(s), B = rf(s);
      const n = !l ? B.length : !r ? A.length : Math.min(A.length, B.length);
      return Array.from({ length: n }, (_, i) => apply(l ? A[i] : A[0], r ? B[i] : B[0]));
    };
  }
  if (node.type === 'call' && node.args.length === 1 && SCALAR1.has(node.name) && !env.functions[node.name]) {
    const la = compileList(node.args[0], env);
    if (la) {
      const inner = compile({ type: 'call', name: node.name, args: [{ type: 'var', name: '__e' }] }, env);
      return (s) => la(s).map((v) => inner(Object.assign(Object.create(s), { __e: v })));
    }
  }
  if (node.type === 'list' && node.items.every((i) => i.type !== 'tuple' && i.type !== 'list')) {
    const items = node.items.map((i) => compile(i, env));
    return (s) => items.map((f) => f(s));
  }
  if (node.type === 'call' && LIST_FUNCS.has(node.name) && !(node.name in env.functions)) {
    if (node.name === 'random' && node.args.length === 0) return null;
    const parts = node.args.map((a) => compileList(a, env) ?? ((f) => (s: Scope) => [f(s)])(compile(a, env)));
    if (node.name === 'repeat' && node.args.length !== 2) return null;
    const flat = (s: Scope) => parts.flatMap((p) => p(s));
    switch (node.name) {
      case 'sort': return (s) => [...(parts[0] ? parts[0](s) : [])].sort((a, b) => a - b);
      case 'unique': return (s) => [...new Set(flat(s))].sort((a, b) => a - b);
      case 'join': return flat;
      case 'repeat': {
        const n = compile(node.args[1], env);
        return (s) => {
          const base = parts[0] ? parts[0](s) : [];
          const k = Math.max(0, Math.min(1000, Math.floor(n(s))));
          return Array.from({ length: k }, () => base).flat();
        };
      }
      case 'shuffle':
        return (s) => {
          const a = [...flat(s)];
          for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
          return a;
        };
      case 'random': {
        const n = compile(node.args[0], env);
        return (s) => Array.from({ length: Math.max(0, Math.min(1000, Math.floor(n(s)))) }, () => Math.random());
      }
    }
  }
  return null;
}


/** stats(L): five-number summary plus mean, standard deviation and count. */
export function compileStats(node: Node, env: EvalEnv): ((s: Scope) => Array<[string, number]>) | null {
  if (node.type !== 'call' || node.name !== 'stats' || env.functions['stats']) return null;
  const parts = node.args.map((a) => compileList(a, env) ?? ((f) => (s: Scope) => [f(s)])(compile(a, env)));
  return (s) => {
    const v = parts.flatMap((p) => p(s));
    return [
      ['mean', mean(v)],
      ['min', Math.min(...v)],
      ['Q1', quantileOf(v, 0.25)],
      ['median', median(v)],
      ['Q3', quantileOf(v, 0.75)],
      ['max', Math.max(...v)],
      ['stdev', Math.sqrt(variance(v, true))],
      ['n', v.length],
    ];
  };
}

const SCALAR1 = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan', 'arccsc', 'arcsec', 'arccot', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'csch', 'sech', 'coth', 'sqrt', 'cbrt', 'abs', 'ln', 'exp', 'floor', 'ceil', 'sign', 'round', 'log']);

/** Matrices: [[1,2],[3,4]], matrix variables and +, −, ×, powers, ^T, ^-1 and rref(). */
export function compileMatrix(node: Node | undefined, env: EvalEnv): ((s: Scope) => Matrix) | null {
  if (!node) return null;
  if (node.type === 'list' && node.items.length > 0 && node.items.every((r) => r.type === 'list')) {
    const rows = node.items.map((r) => (r as Extract<Node, { type: 'list' }>).items.map((c) => compile(c, env)));
    return (s) => rows.map((r) => r.map((f) => f(s)));
  }
  if (node.type === 'var' && env.matrices && node.name in env.matrices) {
    const m = env.matrices[node.name];
    return () => m;
  }
  if (node.type === 'neg') {
    const m = compileMatrix(node.arg, env);
    return m ? (s) => m(s).map((r) => r.map((v) => -v)) : null;
  }
  if (node.type === 'call' && node.name === 'rref' && node.args.length === 1) {
    const m = compileMatrix(node.args[0], env);
    return m ? (s) => { const M = m(s); return isRect(M) ? rref(M).r : [[NaN]]; } : null;
  }
  if (node.type === 'bin') {
    const l = compileMatrix(node.left, env);
    if (node.op === '^' && l) {
      const r = node.right;
      if (r.type === 'var' && r.name === 'T') return (s) => { const M = l(s); return isRect(M) ? transpose(M) : [[NaN]]; };
      const k = compile(r, env);
      return (s) => {
        const M = l(s);
        const kk = k(s);
        const out = isRect(M) ? (kk === -1 ? inverse(M) : power(M, kk)) : null;
        return out ?? [[NaN]];
      };
    }
    const rm = compileMatrix(node.right, env);
    if (!l && !rm) return null;
    const bad: Matrix = [[NaN]];
    if (node.op === '+' || node.op === '-') {
      if (!l || !rm) return null;
      const sign = node.op === '+' ? 1 : -1;
      return (s) => {
        const A = l(s), B = rm(s);
        return A.length === B.length && A.every((r, i) => r.length === B[i].length) ? A.map((r, i) => r.map((v, j) => v + sign * B[i][j])) : bad;
      };
    }
    if (node.op === '*') {
      if (l && rm) return (s) => multiply(l(s), rm(s)) ?? bad;
      if (l) { const k = compile(node.right, env); return (s) => l(s).map((r) => r.map((v) => v * k(s))); }
      const k = compile(node.left, env);
      return (s) => rm!(s).map((r) => r.map((v) => v * k(s)));
    }
    if (node.op === '/' && l) { const k = compile(node.right, env); return (s) => l(s).map((r) => r.map((v) => v / k(s))); }
  }
  return null;
}

function buildDist(dn: Extract<Node, { type: 'call' }>, env: EvalEnv): (s: Scope) => Dist | null {
  if (dn.name === 'discretedist') {
    const lists = dn.args.map((a) => compileList(a, env));
    if (!lists[0]) return () => null;
    return (s) => makeDiscrete(lists[0]!(s), lists[1]?.(s));
  }
  const params = dn.args.map((a) => compile(a, env));
  return (s) => makeDist(dn.name, params.map((f) => f(s)));
}

interface TestSpec {
  call: Extract<Node, { type: 'call' }>;
  nullArg?: Node;
}
function testSpec(obj: Node, env: EvalEnv): TestSpec | null {
  if (obj.type === 'var' && env.tests && obj.name in env.tests) return testSpec(env.tests[obj.name], env);
  if (obj.type === 'call' && TEST_NAMES.has(obj.name)) return { call: obj };
  if (obj.type === 'member' && obj.name === 'null') {
    const inner = testSpec(obj.obj, env);
    return inner ? { call: inner.call, nullArg: obj.args[0] } : null;
  }
  return null;
}
function evalTestSpec(spec: TestSpec, env: EvalEnv, s: Scope): TestResult | null {
  const lists: number[][] = [];
  const scalars: number[] = [];
  let matrix: Matrix | undefined;
  for (const a of spec.call.args) {
    const m = compileMatrix(a, env);
    if (m) { matrix = m(s); continue; }
    const lf = compileList(a, env);
    if (lf) { lists.push(lf(s)); continue; }
    scalars.push(compile(a, env)(s));
  }
  const nv = spec.nullArg ? compile(spec.nullArg, env)(s) : undefined;
  return runTest(spec.call.name, { lists, scalars, matrix }, nv);
}

/** A bare test like ttest(L): its main results as labeled numbers. */
export function compileTestLabels(node: Node, env: EvalEnv): ((s: Scope) => Array<[string, number]>) | null {
  const spec = testSpec(node, env);
  if (!spec) return null;
  return (s) => {
    const r = evalTestSpec(spec, env, s);
    if (!r) return [['error', NaN]];
    return (
      [['score', r.score], ['p', r.p], ['dof', r.dof], ['estimate', r.estimate], ['stderr', r.stderr]] as Array<[string, number]>
    ).filter(([, v]) => !Number.isNaN(v)).map(([k, v]) => [k, tidy(v)]);
  };
}
