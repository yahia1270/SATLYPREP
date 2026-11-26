import { makeDist } from './dist.ts';

export const TEST_NAMES = new Set(['ztest', 'ttest', 'zproptest', 'chisqtest', 'chisqgof']);

export interface TestResult {
  score: number;
  pleft: number;
  pright: number;
  p: number;
  dof: number;
  stderr: number;
  estimate: number;
  conf: (level: number) => [number, number];
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const svar = (v: number[]) => {
  const m = mean(v);
  return v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1);
};

export interface TestData {
  lists: number[][];
  scalars: number[];
  matrix?: number[][];
}

/** Evaluates a Desmos-style hypothesis test. `nullValue` is the hypothesized mean / proportion / difference. */
export function runTest(name: string, d: TestData, nullValue?: number): TestResult | null {
  const normal = makeDist('normaldist', [0, 1])!;
  const fromStat = (est: number, se: number, scoreSe: number, dist: 'z' | 't', df: number, null0: number): TestResult | null => {
    if (!(se > 0) || !(scoreSe > 0) || Number.isNaN(est)) return null;
    const dd = dist === 'z' ? normal : makeDist('tdist', [df])!;
    const score = (est - null0) / scoreSe;
    const pleft = dd.cdf(score);
    const pright = 1 - pleft;
    return {
      score, pleft, pright, p: 2 * Math.min(pleft, pright), dof: dist === 'z' ? NaN : df, stderr: se, estimate: est,
      conf: (level) => {
        const crit = dd.inv(1 - (1 - level) / 2);
        return [est - crit * se, est + crit * se];
      },
    };
  };
  switch (name) {
    case 'ztest': {
      const [a, b] = d.lists;
      if (!a || a.length < 1) return null;
      if (b && d.scalars.length >= 2) {
        const se = Math.sqrt(d.scalars[0] ** 2 / a.length + d.scalars[1] ** 2 / b.length);
        return fromStat(mean(a) - mean(b), se, se, 'z', NaN, nullValue ?? 0);
      }
      const se = d.scalars[0] / Math.sqrt(a.length);
      return fromStat(mean(a), se, se, 'z', NaN, nullValue ?? 0);
    }
    case 'ttest': {
      const [a, b] = d.lists;
      if (!a || a.length < 2) return null;
      if (b) {
        if (b.length < 2) return null;
        const v1 = svar(a) / a.length, v2 = svar(b) / b.length;
        const se = Math.sqrt(v1 + v2);
        const df = (v1 + v2) ** 2 / (v1 ** 2 / (a.length - 1) + v2 ** 2 / (b.length - 1));
        return fromStat(mean(a) - mean(b), se, se, 't', df, nullValue ?? 0);
      }
      const se = Math.sqrt(svar(a) / a.length);
      return fromStat(mean(a), se, se, 't', a.length - 1, nullValue ?? 0);
    }
    case 'zproptest': {
      const [x, n] = d.scalars;
      if (!(n > 0) || x < 0 || x > n) return null;
      const p0 = nullValue ?? 0.5;
      const est = x / n;
      const seNull = Math.sqrt((p0 * (1 - p0)) / n);
      const r = fromStat(est, Math.sqrt((est * (1 - est)) / n) || 1e-12, seNull, 'z', NaN, p0);
      if (r) r.stderr = seNull;
      return r;
    }
    case 'chisqtest': {
      const m = d.matrix;
      if (!m || m.length < 2 || m[0].length < 2) return null;
      const rowT = m.map((r) => r.reduce((a, b) => a + b, 0));
      const colT = m[0].map((_, j) => m.reduce((a, r) => a + r[j], 0));
      const tot = rowT.reduce((a, b) => a + b, 0);
      let chi = 0;
      m.forEach((r, i) => r.forEach((o, j) => { const e = (rowT[i] * colT[j]) / tot; chi += (o - e) ** 2 / e; }));
      return chiResult(chi, (m.length - 1) * (m[0].length - 1));
    }
    case 'chisqgof': {
      const [o, e] = d.lists;
      if (!o || !e || o.length !== e.length || o.length < 2) return null;
      const df = d.scalars[0] ?? o.length - 1;
      return chiResult(o.reduce((a, v, i) => a + (v - e[i]) ** 2 / e[i], 0), df);
    }
  }
  return null;
}

function chiResult(chi: number, df: number): TestResult | null {
  const dist = makeDist('chisqdist', [df]);
  if (!dist || Number.isNaN(chi)) return null;
  const pleft = dist.cdf(chi);
  return { score: chi, pleft, pright: 1 - pleft, p: 1 - pleft, dof: df, stderr: NaN, estimate: NaN, conf: () => [NaN, NaN] };
}
