export type Matrix = number[][];

export const isRect = (m: Matrix) => m.length > 0 && m.every((r) => r.length === m[0].length && r.length > 0);

export function multiply(a: Matrix, b: Matrix): Matrix | null {
  if (!isRect(a) || !isRect(b) || a[0].length !== b.length) return null;
  return a.map((row) => b[0].map((_, j) => row.reduce((s, v, k) => s + v * b[k][j], 0)));
}
export const transpose = (m: Matrix): Matrix => m[0].map((_, j) => m.map((r) => r[j]));

/** Reduced row echelon form (partial pivoting); also returns the rank. */
export function rref(m: Matrix): { r: Matrix; rank: number } {
  const a = m.map((r) => [...r]);
  const rows = a.length, cols = a[0].length;
  let lead = 0;
  for (let r = 0; r < rows && lead < cols; ) {
    let piv = r;
    for (let i = r + 1; i < rows; i++) if (Math.abs(a[i][lead]) > Math.abs(a[piv][lead])) piv = i;
    if (Math.abs(a[piv][lead]) < 1e-10) {
      lead++;
      continue;
    }
    [a[r], a[piv]] = [a[piv], a[r]];
    const d = a[r][lead];
    a[r] = a[r].map((v) => v / d);
    for (let i = 0; i < rows; i++) {
      if (i === r) continue;
      const f = a[i][lead];
      if (f) a[i] = a[i].map((v, j) => v - f * a[r][j]);
    }
    r++;
    lead++;
  }
  const clean = a.map((row) => row.map((v) => (Math.abs(v) < 1e-10 ? 0 : Number(v.toPrecision(12)))));
  return { r: clean, rank: clean.filter((row) => row.some((v) => v !== 0)).length };
}

export function det(m: Matrix): number {
  if (!isRect(m) || m.length !== m[0].length) return NaN;
  const a = m.map((r) => [...r]);
  const n = a.length;
  let d = 1;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(a[i][c]) > Math.abs(a[piv][c])) piv = i;
    if (Math.abs(a[piv][c]) < 1e-12) return 0;
    if (piv !== c) { [a[piv], a[c]] = [a[c], a[piv]]; d = -d; }
    d *= a[c][c];
    for (let i = c + 1; i < n; i++) {
      const f = a[i][c] / a[c][c];
      for (let j = c; j < n; j++) a[i][j] -= f * a[c][j];
    }
  }
  return Number(d.toPrecision(12));
}

export function inverse(m: Matrix): Matrix | null {
  if (!isRect(m) || m.length !== m[0].length || Math.abs(det(m)) < 1e-12) return null;
  const n = m.length;
  const aug = m.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  const { r } = rref(aug);
  return r.map((row) => row.slice(n));
}

export function power(m: Matrix, k: number): Matrix | null {
  if (!Number.isInteger(k) || m.length !== m[0].length) return null;
  if (k < 0) {
    const inv = inverse(m);
    return inv ? power(inv, -k) : null;
  }
  let result: Matrix = m.map((_, i) => m.map((__, j) => (i === j ? 1 : 0)));
  for (let i = 0; i < k; i++) result = multiply(result, m)!;
  return result;
}
