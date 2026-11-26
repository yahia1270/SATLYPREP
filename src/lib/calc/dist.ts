/** Probability distributions used by normaldist(), tdist(), … and their .pdf / .cdf / .inversecdf. */

const LG = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function lgamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - lgamma(1 - z);
  z -= 1;
  let a = 0.99999999999980993;
  const t = z + 7.5;
  for (let i = 0; i < 8; i++) a += LG[i] / (z + i + 1);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regularized lower incomplete gamma P(a, x). */
function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let sum = 1 / a, term = sum;
    for (let n = 1; n < 500; n++) {
      term *= x / (a + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-16) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-16) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

/** Regularized incomplete beta I_x(a, b). */
function betaI(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number) => {
    let c = 1, d = 1 - ((aa + bb) * xx) / (aa + 1);
    if (Math.abs(d) < 1e-300) d = 1e-300;
    d = 1 / d;
    let h = d;
    for (let m = 1; m < 500; m++) {
      const m2 = 2 * m;
      let an = (m * (bb - m) * xx) / ((aa + m2 - 1) * (aa + m2));
      d = 1 + an * d; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = 1 + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; h *= d * c;
      an = (-(aa + m) * (aa + bb + m) * xx) / ((aa + m2) * (aa + m2 + 1));
      d = 1 + an * d; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = 1 + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

export const normalCdf = (z: number) => {
  const p = gammaP(0.5, (z * z) / 2);
  return z >= 0 ? 0.5 + p / 2 : 0.5 - p / 2;
};

function normalInv(p: number): number {
  if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  let x: number;
  if (p < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p > 1 - 0.02425) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else {
    const q = p - 0.5, r = q * q;
    x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  for (let i = 0; i < 2; i++) {
    const e = normalCdf(x) - p;
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
    x -= u / (1 + (x * u) / 2);
  }
  return x;
}

export interface Dist {
  pdf: (x: number) => number;
  cdf: (x: number) => number;
  inv: (p: number) => number;
  mean: number;
  stdev: number;
}

function bisect(cdf: (x: number) => number, p: number, lo: number, hi: number): number {
  if (!(p > 0 && p < 1)) return p === 0 ? lo : p === 1 ? hi : NaN;
  let a = lo, b = hi;
  if (!Number.isFinite(a)) { a = -1; while (cdf(a) > p) a *= 2; }
  if (!Number.isFinite(b)) { b = 1; while (cdf(b) < p) b *= 2; }
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2;
    if (cdf(m) < p) a = m; else b = m;
  }
  return (a + b) / 2;
}

function discreteInv(cdf: (k: number) => number, p: number, start: number, maxK: number): number {
  if (!(p >= 0 && p <= 1)) return NaN;
  for (let k = start; k <= maxK; k++) if (cdf(k) >= p - 1e-14) return k;
  return maxK;
}

/** Builds a distribution from its Desmos name and parameters, or null if the arguments are invalid. */
export function makeDist(name: string, p: number[]): Dist | null {
  if (p.some((v) => Number.isNaN(v))) return null;
  switch (name) {
    case 'normaldist': {
      const mu = p[0] ?? 0, sd = p[1] ?? 1;
      if (!(sd > 0)) return null;
      return {
        pdf: (x) => Math.exp(-0.5 * ((x - mu) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI)),
        cdf: (x) => normalCdf((x - mu) / sd),
        inv: (q) => mu + sd * normalInv(q),
        mean: mu,
        stdev: sd,
      };
    }
    case 'tdist': {
      const v = p[0];
      if (!(v > 0)) return null;
      const cdf = (t: number) => {
        const tail = 0.5 * betaI(v / (v + t * t), v / 2, 0.5);
        return t > 0 ? 1 - tail : tail;
      };
      return {
        pdf: (t) => Math.exp(lgamma((v + 1) / 2) - lgamma(v / 2) - 0.5 * Math.log(v * Math.PI) - ((v + 1) / 2) * Math.log(1 + (t * t) / v)),
        cdf,
        inv: (q) => bisect(cdf, q, -Infinity, Infinity),
        mean: v > 1 ? 0 : NaN,
        stdev: v > 2 ? Math.sqrt(v / (v - 2)) : NaN,
      };
    }
    case 'chisqdist': {
      const k = p[0];
      if (!(k > 0)) return null;
      const cdf = (x: number) => (x <= 0 ? 0 : gammaP(k / 2, x / 2));
      return {
        pdf: (x) => (x < 0 ? 0 : Math.exp((k / 2 - 1) * Math.log(x) - x / 2 - (k / 2) * Math.log(2) - lgamma(k / 2))),
        cdf,
        inv: (q) => bisect(cdf, q, 0, Infinity),
        mean: k,
        stdev: Math.sqrt(2 * k),
      };
    }
    case 'uniformdist': {
      const [a, b] = p;
      if (!(b > a)) return null;
      return {
        pdf: (x) => (x >= a && x <= b ? 1 / (b - a) : 0),
        cdf: (x) => (x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a)),
        inv: (q) => (q >= 0 && q <= 1 ? a + q * (b - a) : NaN),
        mean: (a + b) / 2,
        stdev: (b - a) / Math.sqrt(12),
      };
    }
    case 'binomialdist': {
      const n = Math.round(p[0]), pr = p[1];
      if (!(n >= 0) || !(pr >= 0 && pr <= 1)) return null;
      const pmf = (k: number) =>
        !Number.isInteger(k) || k < 0 || k > n
          ? 0
          : pr === 0 ? (k === 0 ? 1 : 0) : pr === 1 ? (k === n ? 1 : 0)
          : Math.exp(lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1) + k * Math.log(pr) + (n - k) * Math.log(1 - pr));
      const cdf = (x: number) => {
        let s = 0;
        for (let k = 0; k <= Math.min(Math.floor(x), n); k++) s += pmf(k);
        return Math.min(1, s);
      };
      return { pdf: pmf, cdf, inv: (q) => discreteInv(cdf, q, 0, n), mean: n * pr, stdev: Math.sqrt(n * pr * (1 - pr)) };
    }
    case 'poissondist': {
      const l = p[0];
      if (!(l > 0)) return null;
      const pmf = (k: number) => (!Number.isInteger(k) || k < 0 ? 0 : Math.exp(k * Math.log(l) - l - lgamma(k + 1)));
      const cdf = (x: number) => {
        let s = 0;
        for (let k = 0; k <= Math.floor(x); k++) s += pmf(k);
        return Math.min(1, s);
      };
      return { pdf: pmf, cdf, inv: (q) => discreteInv(cdf, q, 0, 1e5), mean: l, stdev: Math.sqrt(l) };
    }
    case 'geodist': {
      const pr = p[0];
      if (!(pr > 0 && pr <= 1)) return null;
      const pmf = (k: number) => (!Number.isInteger(k) || k < 1 ? 0 : (1 - pr) ** (k - 1) * pr);
      const cdf = (x: number) => (x < 1 ? 0 : 1 - (1 - pr) ** Math.floor(x));
      return { pdf: pmf, cdf, inv: (q) => discreteInv(cdf, q, 1, 1e6), mean: 1 / pr, stdev: Math.sqrt(1 - pr) / pr };
    }
  }
  return null;
}

export const DIST_NAMES = new Set(['discretedist', 'normaldist', 'tdist', 'chisqdist', 'uniformdist', 'binomialdist', 'poissondist', 'geodist']);

/** discretedist(values, probabilities?): equal probabilities when only values are given. */
export function makeDiscrete(values: number[], probs?: number[]): Dist | null {
  if (!values.length) return null;
  const pr = probs && probs.length === values.length ? probs : values.map(() => 1 / values.length);
  const total = pr.reduce((a, b) => a + b, 0);
  if (!(total > 0) || pr.some((q) => q < 0)) return null;
  const pairs = values.map((v, i) => [v, pr[i] / total] as const).sort((a, b) => a[0] - b[0]);
  const mean = pairs.reduce((a, [v, q]) => a + v * q, 0);
  const variance = pairs.reduce((a, [v, q]) => a + q * (v - mean) ** 2, 0);
  const cdf = (x: number) => pairs.reduce((a, [v, q]) => (v <= x ? a + q : a), 0);
  return {
    pdf: (x) => pairs.filter(([v]) => v === x).reduce((a, [, q]) => a + q, 0),
    cdf,
    inv: (q) => (q >= 0 && q <= 1 ? (pairs.find(([v]) => cdf(v) >= q - 1e-14) ?? pairs[pairs.length - 1])[0] : NaN),
    mean,
    stdev: Math.sqrt(variance),
  };
}
