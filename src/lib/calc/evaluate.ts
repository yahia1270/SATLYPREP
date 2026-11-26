import { CONSTANTS, type Node } from './parser.ts';
import { DIST_NAMES, makeDist } from './dist.ts';

export type Scope = Record<string, number>;
export type NumFn = (scope: Scope) => number;

export interface UserFunction {
  params: string[];
  body: Node;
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

/**
 * Compiles a node to a function of the scope (x, y and variables). Lists inside variadic
 * functions are flattened: mean([1,2,3]) == mean(1,2,3).
 */
export function compile(node: Node, env: EvalEnv, active: ReadonlySet<string> = new Set()): NumFn {
  const toRad = env.angleMode === 'deg' ? Math.PI / 180 : 1;
  const fromRad = env.angleMode === 'deg' ? 180 / Math.PI : 1;

  const compileMany = (args: Node[]): Array<(s: Scope) => number[]> =>
    args.map((a) => {
      if (a.type === 'var' && env.lists && a.name in env.lists) {
        const values = env.lists[a.name];
        return () => values;
      }
      if (a.type === 'list') {
        const items = a.items.map((i) => compile(i, env, active));
        return (s: Scope) => items.map((f) => f(s));
      }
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
    case 'member': {
      const o = node.obj;
      const dn = o.type === 'var' ? env.dists?.[o.name] : o.type === 'call' && DIST_NAMES.has(o.name) ? o : undefined;
      if (!dn || dn.type !== 'call') return () => NaN;
      const params = dn.args.map((a) => compile(a, env, active));
      const args = node.args.map((a) => compile(a, env, active));
      const name = node.name;
      return (s) => {
        const d = makeDist(dn.name, params.map((f) => f(s)));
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
        const argFns = node.args.map((a) => compile(a, env, active));
        const body = compile(user.body, env, new Set([...active, node.name]));
        const params = user.params;
        return (s) => {
          const inner: Scope = Object.create(s);
          for (let i = 0; i < params.length; i++) inner[params[i]] = argFns[i] ? argFns[i](s) : NaN;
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
        case 'nthroot': return (s) => realPow(one(s), 1 / two(s));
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
export function compileList(node: Node, env: EvalEnv): ((s: Scope) => number[]) | null {
  if (node.type === 'var' && env.lists && node.name in env.lists) {
    const v = env.lists[node.name];
    return () => v;
  }
  if (node.type === 'list' && node.items.every((i) => i.type !== 'tuple')) {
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
