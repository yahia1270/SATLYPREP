/**
 * Dedicated regression engine for the calculator, reproducing Desmos-style '~' behavior.
 * Supports:
 * - Scalar parameter regressions: Y ~ 2, m ~ 9, 5k ~ 5, 3a + 2 ~ 11, etc.
 * - Table / list regressions: y_1 ~ m x_1 + b, y_1 ~ a x_1^2 + b x_1 + c, y_1 ~ a*e^(b*x_1), etc.
 * - Desmos-accurate reserved identifier validation (x, y, theta, built-in constants, functions).
 * - Missing data, mismatched list lengths, and invalid data type checks.
 * - Underdetermined and singular system detection (both linear and nonlinear).
 * - Exact linear least-squares for linear parameter models.
 * - Multi-start Levenberg-Marquardt optimization with exponential/power initialization.
 * - Full statistics (RMSE, R², r, residuals, residualIndex).
 */

import {
  freeVariables,
  substitute,
  CONSTANTS,
  BUILTIN_FUNCTIONS,
  type Condition,
  type Node,
} from './parser.ts';
import {
  compile,
  compileList,
  compileMatrix,
  compilePoint,
  type EvalEnv,
  type Scope,
} from './evaluate.ts';

export interface RegressionStats {
  params: Record<string, number>;
  rmse: number;
  r2?: number;
  r?: number;
  residuals: number[];
  isScalar: boolean;
  table?: number;
  residualIndex?: number;
  depVar?: string;
  indepVar?: string;
  /** Name of the 1-arg user function f(x) being directly fit (e.g. f(x) ~ y_1). */
  targetFunc?: string;
}

export type RegressionResult =
  | { success: true; stats: RegressionStats; predict?: (x: number) => number }
  | { success: false; error: string };

/** Lowercase coordinate/polar variables that may NEVER be used as regression parameters in Desmos. */
const RESERVED_REGRESSION_VARS = new Set(['x', 'y', 'theta']);

/** Solves A·x = b (square) by Gaussian elimination with partial pivoting; null if singular. */
function solveSquareLinear(A: number[][], b: number[], pivotTol = 1e-13): number[] | null {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) {
      if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    }
    if (Math.abs(m[p][c]) < pivotTol) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** Collects all bare variable / constant names used as `var` nodes (excluding bound loop vars). */
function collectConstantsUsed(node: Node, out = new Set<string>()): Set<string> {
  switch (node.type) {
    case 'var':
      if (node.name in CONSTANTS) out.add(node.name);
      break;
    case 'neg':
    case 'fact':
    case 'pct':
      collectConstantsUsed(node.arg, out);
      break;
    case 'bin':
      collectConstantsUsed(node.left, out);
      if (!(node.op === '^' && node.right.type === 'var' && node.right.name === 'T')) {
        collectConstantsUsed(node.right, out);
      }
      break;
    case 'call':
    case 'tuple':
    case 'list':
      for (const a of node.type === 'call' ? node.args : node.items) collectConstantsUsed(a, out);
      break;
    case 'big':
      collectConstantsUsed(node.lo, out);
      collectConstantsUsed(node.hi, out);
      collectConstantsUsed(node.body, out);
      break;
    case 'range':
      collectConstantsUsed(node.first, out);
      if (node.second) collectConstantsUsed(node.second, out);
      collectConstantsUsed(node.end, out);
      break;
    case 'index':
      collectConstantsUsed(node.obj, out);
      collectConstantsUsed(node.idx, out);
      break;
    case 'deriv':
      collectConstantsUsed(node.body, out);
      break;
    case 'member':
      if (node.obj.type !== 'var') collectConstantsUsed(node.obj, out);
      node.args.forEach((a) => collectConstantsUsed(a, out));
      break;
  }
  return out;
}

function collectConditionVars(
  cond: Condition,
  env: EvalEnv,
  visitedFuncs: ReadonlySet<string>,
  out: Set<string>
): void {
  for (const n of cond.nodes) collectRegressionVars(n, env, visitedFuncs, out);
  if (cond.or) collectConditionVars(cond.or, env, visitedFuncs, out);
}

/**
 * Collects free variables directly in `node` and transitively inside any called user functions,
 * stripping each function's own formal parameter names.
 */
function collectRegressionVars(
  node: Node,
  env: EvalEnv,
  visitedFuncs: ReadonlySet<string> = new Set(),
  out = new Set<string>()
): Set<string> {
  switch (node.type) {
    case 'var':
      if (!(node.name in CONSTANTS)) out.add(node.name);
      break;
    case 'neg':
    case 'fact':
    case 'pct':
      collectRegressionVars(node.arg, env, visitedFuncs, out);
      break;
    case 'bin':
      collectRegressionVars(node.left, env, visitedFuncs, out);
      if (!(node.op === '^' && node.right.type === 'var' && node.right.name === 'T')) {
        collectRegressionVars(node.right, env, visitedFuncs, out);
      }
      break;
    case 'call': {
      for (const a of node.args) collectRegressionVars(a, env, visitedFuncs, out);
      const fn = env.functions[node.name];
      if (fn && !visitedFuncs.has(node.name)) {
        const nextVisited = new Set(visitedFuncs);
        nextVisited.add(node.name);
        const fnVars = collectRegressionVars(fn.body, env, nextVisited, new Set<string>());
        if (fn.restrict) {
          for (const c of fn.restrict) collectConditionVars(c, env, nextVisited, fnVars);
        }
        for (const p of fn.params) fnVars.delete(p);
        for (const v of fnVars) out.add(v);
      }
      break;
    }
    case 'tuple':
    case 'list':
      for (const a of node.items) collectRegressionVars(a, env, visitedFuncs, out);
      break;
    case 'big': {
      const inner = collectRegressionVars(node.body, env, visitedFuncs, new Set<string>());
      inner.delete(node.v);
      for (const v of inner) out.add(v);
      collectRegressionVars(node.lo, env, visitedFuncs, out);
      collectRegressionVars(node.hi, env, visitedFuncs, out);
      break;
    }
    case 'range':
      collectRegressionVars(node.first, env, visitedFuncs, out);
      if (node.second) collectRegressionVars(node.second, env, visitedFuncs, out);
      collectRegressionVars(node.end, env, visitedFuncs, out);
      break;
    case 'index':
      collectRegressionVars(node.obj, env, visitedFuncs, out);
      collectRegressionVars(node.idx, env, visitedFuncs, out);
      break;
    case 'deriv':
      collectRegressionVars(node.body, env, visitedFuncs, out);
      break;
    case 'member':
      if (node.obj.type !== 'var') collectRegressionVars(node.obj, env, visitedFuncs, out);
      for (const a of node.args) collectRegressionVars(a, env, visitedFuncs, out);
      break;
  }
  return out;
}

/** True if `node` calls a defined user function with an argument referencing `varName`. */
function hasUserFuncWithVar(node: Node, env: EvalEnv, varName: string): boolean {
  switch (node.type) {
    case 'call':
      if (node.name in env.functions && node.args.some((a) => freeVariables(a).has(varName))) {
        return true;
      }
      return node.args.some((a) => hasUserFuncWithVar(a, env, varName));
    case 'neg':
    case 'fact':
    case 'pct':
      return hasUserFuncWithVar(node.arg, env, varName);
    case 'bin':
      return hasUserFuncWithVar(node.left, env, varName) || hasUserFuncWithVar(node.right, env, varName);
    case 'tuple':
    case 'list':
      return node.items.some((a) => hasUserFuncWithVar(a, env, varName));
    case 'big':
      return hasUserFuncWithVar(node.lo, env, varName) || hasUserFuncWithVar(node.hi, env, varName) || (node.v !== varName && hasUserFuncWithVar(node.body, env, varName));
    case 'range':
      return hasUserFuncWithVar(node.first, env, varName) || (node.second ? hasUserFuncWithVar(node.second, env, varName) : false) || hasUserFuncWithVar(node.end, env, varName);
    case 'index':
      return hasUserFuncWithVar(node.obj, env, varName) || hasUserFuncWithVar(node.idx, env, varName);
    case 'deriv':
      return hasUserFuncWithVar(node.body, env, varName);
    case 'member':
      return (node.obj.type !== 'var' && hasUserFuncWithVar(node.obj, env, varName)) || node.args.some((a) => hasUserFuncWithVar(a, env, varName));
    default:
      return false;
  }
}

/** Pretty-formats a parameter or statistic value with clean decimal representation. */
export function formatParam(val: number): string {
  if (!Number.isFinite(val)) return 'undefined';
  if (Math.abs(val) < 1e-12) return '0';
  if (Math.abs(val - Math.round(val)) < 1e-9) {
    return String(Math.round(val));
  }
  const p10 = Number(val.toPrecision(10));
  if (Math.abs(p10 - Math.round(p10)) < 1e-9) {
    return String(Math.round(p10));
  }
  return String(p10);
}

/** Suggests a valid alternative variable name for a reserved identifier. */
function suggestAlternative(reserved: string, envLists: Record<string, number[]>): string {
  if (reserved === 'x') return 'x_1' in envLists ? 'x_1' : 'X';
  if (reserved === 'y') return 'y_1' in envLists ? 'y_1' : 'Y';
  if (reserved === 'e') return 'E';
  if (reserved === 'theta') return 'k';
  return 'k';
}

/**
 * Solves lhs ~ rhs by minimizing sum of squared residuals:
 *   SSE = Σ (lhs(obs_i, p) - rhs(obs_i, p))²
 */
export function solveRegression(
  lhs: Node,
  rhs: Node,
  env: EvalEnv,
  scope: Scope,
  complexMode = false
): RegressionResult {
  const envLists = env.lists ?? {};

  // 0. Check invalid top-level data types (points, matrices, ranges, non-numeric lists)
  if (
    lhs.type === 'tuple' ||
    rhs.type === 'tuple' ||
    compilePoint(lhs, env) ||
    compilePoint(rhs, env) ||
    compileMatrix(lhs, env) ||
    compileMatrix(rhs, env) ||
    lhs.type === 'range' ||
    rhs.type === 'range'
  ) {
    return {
      success: false,
      error: 'Invalid data type: points, matrices, and ranges cannot be used directly in a regression.',
    };
  }

  // Inline list literals on either side without named list syntax
  if (lhs.type === 'list' || rhs.type === 'list') {
    const lList = lhs.type === 'list' ? compileList(lhs, env) : null;
    const rList = rhs.type === 'list' ? compileList(rhs, env) : null;
    if ((lhs.type === 'list' && !lList) || (rhs.type === 'list' && !rList)) {
      return {
        success: false,
        error: 'Invalid data type: regression requires numeric values or numeric lists.',
      };
    }
  }

  // 0b. Pair user function regressions (e.g. f(x) ~ y_1, y_1 ~ f(x)) and validate table columns
  let effLhs: Node = lhs;
  let effRhs: Node = rhs;

  const directVars = freeVariables(lhs);
  freeVariables(rhs, directVars);

  const usesFuncX = hasUserFuncWithVar(lhs, env, 'x') || hasUserFuncWithVar(rhs, env, 'x');
  const yCol = [...directVars].find((v) => /^y_(\d+)$/.test(v));

  if (usesFuncX) {
    let targetX: string | undefined;
    if (yCol) {
      const idx = yCol.slice(2);
      targetX = `x_${idx}`;
      if (!(yCol in envLists)) {
        return {
          success: false,
          error: `Missing table column '${yCol}'. Add a table with columns '${targetX}' and '${yCol}'.`,
        };
      }
      if (!(targetX in envLists)) {
        return {
          success: false,
          error: `Missing table column '${targetX}' to pair with '${yCol}'.`,
        };
      }
    } else {
      const otherList = [...directVars].find((v) => v in envLists && Array.isArray(envLists[v]));
      if (otherList && 'x_1' in envLists) {
        targetX = 'x_1';
      }
    }
    if (targetX) {
      const subMap = new Map<string, Node>([['x', { type: 'var', name: targetX }]]);
      effLhs = substitute(effLhs, subMap);
      effRhs = substitute(effRhs, subMap);
    }
  } else {
    // Missing table column checks while preserving standalone scalar subscripted params like `x_1 ~ 56`
    for (const v of directVars) {
      const ym = /^y_(\d+)$/.exec(v);
      if (ym) {
        const partnerX = `x_${ym[1]}`;
        if (!(v in envLists) && (directVars.has(partnerX) || partnerX in envLists)) {
          return {
            success: false,
            error: `Missing table column '${v}'. Add a table with columns '${partnerX}' and '${v}'.`,
          };
        }
      }
      const xm = /^x_(\d+)$/.exec(v);
      if (xm) {
        const partnerY = `y_${xm[1]}`;
        if (!(v in envLists) && (directVars.has(partnerY) || partnerY in envLists)) {
          return {
            success: false,
            error: `Missing table column '${v}'. Add a table with columns '${v}' and '${partnerY}'.`,
          };
        }
      }
    }
  }

  // 1. Identify all free variables in LHS and RHS (including transitive parameters inside called user functions)
  const allVars = collectRegressionVars(effLhs, env);
  collectRegressionVars(effRhs, env, new Set(), allVars);

  // 2. Separate into data lists vs potential parameters / reserved identifiers
  const listVars: string[] = [];
  const emptyListVars: string[] = [];
  for (const v of allVars) {
    if (v in envLists && Array.isArray(envLists[v])) {
      if (envLists[v].length > 0) {
        listVars.push(v);
      } else {
        emptyListVars.push(v);
      }
    }
  }

  if (emptyListVars.length > 0) {
    return {
      success: false,
      error: `Missing data: '${emptyListVars[0]}' has no data points.`,
    };
  }

  // Check mismatched list lengths
  if (listVars.length > 1) {
    const lengths = listVars.map((v) => envLists[v].length);
    if (new Set(lengths).size > 1) {
      return {
        success: false,
        error: `Mismatched data lengths: ${listVars.map((v, i) => `${v} (${lengths[i]})`).join(' vs ')}.`,
      };
    }
  }

  // Determine valid finite observation indices when lists are present
  const isScalar = listVars.length === 0;
  let validIndices: number[] = [0];
  if (!isScalar) {
    const rawLen = Math.min(...listVars.map((v) => envLists[v].length));
    validIndices = [];
    for (let i = 0; i < rawLen; i++) {
      if (listVars.every((lv) => Number.isFinite(envLists[lv][i]))) {
        validIndices.push(i);
      }
    }
    if (validIndices.length === 0) {
      return {
        success: false,
        error: 'Missing or invalid data: no valid numeric data points found.',
      };
    }
  }
  const N = isScalar ? 1 : validIndices.length;

  // 3. Validate reserved identifiers & non-numeric named values BEFORE solving
  for (const v of allVars) {
    if (listVars.includes(v)) continue;

    if (RESERVED_REGRESSION_VARS.has(v)) {
      const display = v === 'theta' ? 'θ' : v;
      const alt = suggestAlternative(v, envLists);
      return {
        success: false,
        error: `'${display}' may not be used as a regression parameter. Try using a different variable name (for example, '${alt}').`,
      };
    }

    if (complexMode && v === 'i') {
      return {
        success: false,
        error: `'i' represents the imaginary unit in Complex mode and may not be used as a regression parameter. Try using a different variable name.`,
      };
    }

    if ((env.points && v in env.points) || (env.matrices && v in env.matrices) || (env.dists && v in env.dists) || (env.tests && v in env.tests)) {
      return {
        success: false,
        error: `Invalid data type: '${v}' is not a number or numeric list and cannot be used in a regression.`,
      };
    }

    if (v in env.functions) {
      return {
        success: false,
        error: `'${v}' is already defined as a function and may not be used as a regression parameter. Try using a different variable name.`,
      };
    }

    if (v in BUILTIN_FUNCTIONS) {
      return {
        success: false,
        error: `'${v}' is a built-in function and may not be used as a regression parameter. Try using a different variable name.`,
      };
    }
  }

  // Parameters to fit: free variables not in lists, constants, functions, or already bound in scope
  const candidateVars = [...allVars].filter(
    (v) =>
      !listVars.includes(v) &&
      !(v in CONSTANTS) &&
      !(v in BUILTIN_FUNCTIONS) &&
      !(v in env.functions)
  );

  if (candidateVars.length === 0) {
    const usedConsts = collectConstantsUsed(effLhs);
    collectConstantsUsed(effRhs, usedConsts);
    if (usedConsts.size > 0 && listVars.length === 0) {
      const c = [...usedConsts][0];
      const alt = suggestAlternative(c, envLists);
      return {
        success: false,
        error: `'${c}' is a built-in constant and may not be used as a regression parameter. Try using a different variable name (for example, '${alt}').`,
      };
    }
    return {
      success: false,
      error: 'Add at least one unknown parameter to fit (like k, m, or a).',
    };
  }

  const paramVars = candidateVars.filter((v) => !(v in scope));
  if (paramVars.length === 0) {
    return {
      success: false,
      error: `'${candidateVars[0]}' is already defined. Remove its definition or use a different variable name.`,
    };
  }

  const P = paramVars.length;

  // Check underdetermined system: P > N
  if (P > N) {
    return {
      success: false,
      error:
        N === 1
          ? `Too many parameters: this model has ${P} parameters for 1 observation.`
          : `Too many parameters: this model has ${P} parameters for ${N} observations (need at least ${P} points).`,
    };
  }

  // Identify table number if present (e.g. from y_1 or x_1)
  let tableNumber: number | undefined;
  for (const lv of listVars) {
    const m = /^[xy]_(\d+)$/.exec(lv);
    if (m) {
      tableNumber = Number(m[1]);
      break;
    }
  }

  // Compile LHS and RHS
  const fLhs = compile(effLhs, env);
  const fRhs = compile(effRhs, env);

  const evalResidual = (obsIdx: number, p: number[]): number => {
    const sc: Scope = Object.create(scope);
    for (let j = 0; j < P; j++) {
      sc[paramVars[j]] = p[j];
    }
    if (!isScalar) {
      const rowIdx = validIndices[obsIdx];
      for (const lv of listVars) {
        sc[lv] = envLists[lv][rowIdx];
      }
    }
    const l = fLhs(sc);
    const r = fRhs(sc);
    return l - r;
  };

  const evalResiduals = (p: number[]): number[] => {
    const res: number[] = new Array(N);
    for (let i = 0; i < N; i++) {
      res[i] = evalResidual(i, p);
    }
    return res;
  };

  // Identify dependent and independent variables early (used for smart nonlinear starts + R^2)
  let depVar: string | undefined;
  let indepVar: string | undefined;
  if (effLhs.type === 'var' && listVars.includes(effLhs.name)) {
    depVar = effLhs.name;
  } else if (effRhs.type === 'var' && listVars.includes(effRhs.name)) {
    depVar = effRhs.name;
  } else {
    depVar = listVars.find((v) => /^y(_\d+)?$/.test(v));
  }
  indepVar = listVars.find((v) => v !== depVar);

  // Detect if regression directly fits a 1-arg user function f(x) (e.g. f(x) ~ y_1 or y_1 ~ f(x))
  let targetFunc: string | undefined;
  if (depVar && indepVar) {
    const modelSide =
      effLhs.type === 'var' && effLhs.name === depVar
        ? effRhs
        : effRhs.type === 'var' && effRhs.name === depVar
        ? effLhs
        : null;
    if (
      modelSide?.type === 'call' &&
      modelSide.args.length === 1 &&
      modelSide.args[0].type === 'var' &&
      modelSide.args[0].name === indepVar &&
      env.functions[modelSide.name]?.params.length === 1 &&
      env.functions[modelSide.name].params[0] === 'x'
    ) {
      targetFunc = modelSide.name;
    }
  }

  // 4. Check for linear parameter model:
  // If r(p) = A p + r(0), then r(k e_j) - r(0) == k * (r(e_j) - r(0)) for k in {0.5, 2}.
  const p0 = new Array(P).fill(0);
  const r0 = evalResiduals(p0);
  let isLinear = r0.every(Number.isFinite);

  const A: number[][] = Array.from({ length: N }, () => new Array(P).fill(0));

  if (isLinear) {
    for (let j = 0; j < P; j++) {
      const ej = [...p0];
      ej[j] = 1;
      const rEj = evalResiduals(ej);
      if (!rEj.every(Number.isFinite)) {
        isLinear = false;
        break;
      }

      const eHalf = [...p0];
      eHalf[j] = 0.5;
      const rHalf = evalResiduals(eHalf);
      if (!rHalf.every(Number.isFinite)) {
        isLinear = false;
        break;
      }

      const e2j = [...p0];
      e2j[j] = 2;
      const r2Ej = evalResiduals(e2j);
      if (!r2Ej.every(Number.isFinite)) {
        isLinear = false;
        break;
      }

      for (let i = 0; i < N; i++) {
        const d1 = rEj[i] - r0[i];
        const dHalf = rHalf[i] - r0[i];
        const d2 = r2Ej[i] - r0[i];
        const tol = 1e-7 * Math.max(1, Math.abs(d1));
        if (Math.abs(d2 - 2 * d1) > tol || Math.abs(dHalf - 0.5 * d1) > tol) {
          isLinear = false;
          break;
        }
        A[i][j] = d1;
      }
      if (!isLinear) break;
    }

    // Check pairwise bilinear terms
    if (isLinear && P > 1) {
      for (let j = 0; j < P && isLinear; j++) {
        for (let k = j + 1; k < P; k++) {
          const ejk = [...p0];
          ejk[j] = 1;
          ejk[k] = 1;
          const rEjk = evalResiduals(ejk);
          for (let i = 0; i < N; i++) {
            const cross = rEjk[i] - r0[i];
            const sum = A[i][j] + A[i][k];
            if (Math.abs(cross - sum) > 1e-7 * Math.max(1, Math.abs(sum))) {
              isLinear = false;
              break;
            }
          }
          if (!isLinear) break;
        }
      }
    }
  }

  let bestParams: number[] | null = null;

  if (isLinear) {
    // Normal equations for A p = -r0:
    // (A^T A) p = A^T (-r0)
    const AtA: number[][] = Array.from({ length: P }, () => new Array(P).fill(0));
    const Atb: number[] = new Array(P).fill(0);
    const b = r0.map((v) => -v);

    for (let i = 0; i < N; i++) {
      for (let j = 0; j < P; j++) {
        Atb[j] += A[i][j] * b[i];
        for (let k = 0; k < P; k++) {
          AtA[j][k] += A[i][j] * A[i][k];
        }
      }
    }

    const sol = solveSquareLinear(AtA, Atb);
    if (!sol || !sol.every(Number.isFinite)) {
      return {
        success: false,
        error: 'Cannot uniquely determine parameters (the system is singular or underdetermined).',
      };
    }

    bestParams = sol.map((v) => {
      if (Math.abs(v - Math.round(v)) < 1e-9) return Math.round(v);
      const r = Math.round(v * 1e8) / 1e8;
      if (Math.abs(v - r) < 1e-12) return r;
      return v;
    });
  } else {
    // Nonlinear optimization via multi-start Levenberg-Marquardt
    const starts: number[][] = [
      new Array(P).fill(1),
      new Array(P).fill(0),
      new Array(P).fill(0.1),
      new Array(P).fill(-1),
      new Array(P).fill(2),
      new Array(P).fill(5),
      new Array(P).fill(-2),
    ];

    if (!isScalar && depVar && envLists[depVar]) {
      const ys = validIndices.map((idx) => envLists[depVar!][idx]);
      const yMean = ys.reduce((a, b) => a + b, 0) / (ys.length || 1);
      const yMin = Math.min(...ys);
      starts.push(new Array(P).fill(yMean || 1));
      starts.push([yMean || 1, ...new Array(P - 1).fill(0)]);
      starts.push([yMean || 1, ...new Array(P - 1).fill(0.1)]);
      starts.push([yMean || 1, ...new Array(P - 1).fill(-0.1)]);
      starts.push([1, ...new Array(P - 1).fill(0.05)]);
      starts.push([1, ...new Array(P - 1).fill(-0.05)]);

      // Smart exponential/power initialization when y values share sign
      if (indepVar && envLists[indepVar] && N >= 2) {
        const xs = validIndices.map((idx) => envLists[indepVar!][idx]);
        const sign = ys.every((y) => y > 0) ? 1 : ys.every((y) => y < 0) ? -1 : 0;
        if (sign !== 0) {
          const lnYs = ys.map((y) => Math.log(sign * y));
          const xMean = xs.reduce((a, b) => a + b, 0) / N;
          const lnMean = lnYs.reduce((a, b) => a + b, 0) / N;
          let sxx = 0;
          let sxy = 0;
          for (let i = 0; i < N; i++) {
            const dx = xs[i] - xMean;
            sxx += dx * dx;
            sxy += dx * (lnYs[i] - lnMean);
          }
          if (sxx > 0) {
            const bExp = sxy / sxx;
            const aExp = sign * Math.exp(lnMean - bExp * xMean);
            const baseExp = Math.exp(bExp);
            if (Number.isFinite(aExp) && Number.isFinite(bExp)) {
              if (P === 2) {
                starts.unshift([aExp, bExp], [bExp, aExp]);
                if (Number.isFinite(baseExp)) {
                  starts.unshift([aExp, baseExp], [baseExp, aExp]);
                }
              } else if (P === 3) {
                starts.push([aExp, bExp, 0], [yMin, aExp, bExp]);
                if (Number.isFinite(baseExp)) {
                  starts.push([aExp, baseExp, 0]);
                }
              }
            }
          }
        }
      }
    }

    const costOf = (p: number[]) => {
      const res = evalResiduals(p);
      let s = 0;
      for (let i = 0; i < N; i++) {
        const r = res[i];
        if (!Number.isFinite(r)) return Infinity;
        s += r * r;
      }
      return Number.isFinite(s) ? s : Infinity;
    };

    let minCost = Infinity;

    for (const start of starts) {
      if (!start.every(Number.isFinite)) continue;
      let p = [...start];
      let cost = costOf(p);
      if (!Number.isFinite(cost)) continue;

      let lambda = 1e-3;
      for (let it = 0; it < 300; it++) {
        const baseRes = evalResiduals(p);
        const J: number[][] = Array.from({ length: N }, () => new Array(P).fill(0));
        let badJ = false;

        for (let j = 0; j < P; j++) {
          const h = 1e-6 * Math.max(1, Math.abs(p[j]));
          const qPlus = [...p];
          qPlus[j] += h;
          const qMinus = [...p];
          qMinus[j] -= h;
          const rPlus = evalResiduals(qPlus);
          const rMinus = evalResiduals(qMinus);

          for (let i = 0; i < N; i++) {
            const diff = rPlus[i] - rMinus[i];
            if (!Number.isFinite(diff)) {
              badJ = true;
              break;
            }
            J[i][j] = diff / (2 * h);
          }
          if (badJ) break;
        }

        if (badJ) break;

        const JtJ: number[][] = Array.from({ length: P }, () => new Array(P).fill(0));
        const Jtr: number[] = new Array(P).fill(0);

        for (let i = 0; i < N; i++) {
          const r = baseRes[i];
          for (let a = 0; a < P; a++) {
            Jtr[a] += J[i][a] * r;
            for (let c = 0; c < P; c++) {
              JtJ[a][c] += J[i][a] * J[i][c];
            }
          }
        }

        const gradNorm = Math.max(...Jtr.map(Math.abs));
        if (gradNorm < 1e-10) break;

        let improved = false;
        let converged = false;
        for (let tries = 0; tries < 12; tries++) {
          const M = JtJ.map((row, i) =>
            row.map((v, j) => (i === j ? v + lambda * (Math.abs(v) || 1) : v))
          );
          const delta = solveSquareLinear(M, Jtr.map((v) => -v));
          if (!delta) {
            lambda *= 10;
            continue;
          }

          const q = p.map((v, i) => v + delta[i]);
          const c2 = costOf(q);
          if (c2 < cost) {
            const gain = cost - c2;
            p = q;
            cost = c2;
            lambda = Math.max(lambda / 5, 1e-12);
            improved = true;
            if (gain < 1e-14 * Math.max(1, cost)) {
              converged = true;
            }
            break;
          }
          lambda *= 5;
        }
        if (!improved || converged) break;
      }

      if (cost < minCost) {
        minCost = cost;
        bestParams = p.map((v) => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v));
      }
    }

    // Nonlinear singularity / identifiability check for multi-parameter models (P >= 2)
    if (bestParams && bestParams.every(Number.isFinite) && P >= 2) {
      const J: number[][] = Array.from({ length: N }, () => new Array(P).fill(0));
      let validJ = true;
      for (let j = 0; j < P; j++) {
        const h = 1e-6 * Math.max(1, Math.abs(bestParams[j]));
        const qPlus = [...bestParams];
        qPlus[j] += h;
        const qMinus = [...bestParams];
        qMinus[j] -= h;
        const rPlus = evalResiduals(qPlus);
        const rMinus = evalResiduals(qMinus);
        for (let i = 0; i < N; i++) {
          const d = rPlus[i] - rMinus[i];
          if (!Number.isFinite(d)) {
            validJ = false;
            break;
          }
          J[i][j] = d / (2 * h);
        }
        if (!validJ) break;
      }

      if (validJ) {
        const JtJ: number[][] = Array.from({ length: P }, () => new Array(P).fill(0));
        for (let i = 0; i < N; i++) {
          for (let a = 0; a < P; a++) {
            for (let c = 0; c < P; c++) {
              JtJ[a][c] += J[i][a] * J[i][c];
            }
          }
        }
        const diags = JtJ.map((row, i) => row[i]);
        // Normalize Jacobian correlation matrix; if any column has nonzero sensitivity yet
        // normalized JtJ is singular, parameters are collinear / non-identifiable (e.g. a*b*x_1).
        if (diags.every((d) => d > 1e-10)) {
          const normJtJ = JtJ.map((row, i) =>
            row.map((v, j) => v / Math.sqrt(diags[i] * diags[j]))
          );
          if (!solveSquareLinear(normJtJ, new Array(P).fill(1), 1e-10)) {
            return {
              success: false,
              error: 'Cannot uniquely determine parameters (the system is singular or parameters are non-identifiable).',
            };
          }
        }
      }
    }
  }

  if (!bestParams || !bestParams.every(Number.isFinite)) {
    return {
      success: false,
      error: 'Regression did not converge to valid numeric values. Check your model or data.',
    };
  }

  // 5. Compute final statistics and residuals
  const rawResiduals = evalResiduals(bestParams);
  if (!rawResiduals.every(Number.isFinite)) {
    return {
      success: false,
      error: 'Regression produced undefined values. Check domain restrictions or division by zero.',
    };
  }

  const finalResiduals = rawResiduals.map((r) => (Math.abs(r) < 1e-10 ? 0 : r));
  let sse = finalResiduals.reduce((sum, r) => sum + r * r, 0);
  if (sse < 1e-13) sse = 0;
  const rmse = sse === 0 ? 0 : Math.sqrt(sse / N);

  if (!Number.isFinite(rmse)) {
    return {
      success: false,
      error: 'Regression produced invalid statistics.',
    };
  }

  const paramsRecord: Record<string, number> = {};
  for (let j = 0; j < P; j++) {
    paramsRecord[paramVars[j]] = bestParams[j];
  }

  let r2: number | undefined;
  let r: number | undefined;

  if (!isScalar && depVar && envLists[depVar]) {
    const ys = validIndices.map((idx) => envLists[depVar!][idx]);
    const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
    const ssTot = ys.reduce((a, y) => a + (y - meanY) ** 2, 0);
    if (ssTot === 0) {
      r2 = sse < 1e-12 ? 1 : 0;
    } else {
      r2 = Math.max(0, 1 - sse / ssTot);
      if (r2 > 0.9999999999) r2 = 1;
    }

    if (isLinear && indepVar && envLists[indepVar]) {
      const xs = validIndices.map((idx) => envLists[indepVar!][idx]);
      if (xs.length >= 2) {
        const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
        let sxx = 0;
        let syy = 0;
        let sxy = 0;
        for (let i = 0; i < xs.length; i++) {
          const dx = xs[i] - meanX;
          const dy = ys[i] - meanY;
          sxx += dx * dx;
          syy += dy * dy;
          sxy += dx * dy;
        }
        if (sxx > 0 && syy > 0) {
          r = sxy / Math.sqrt(sxx * syy);
          if (Math.abs(Math.abs(r) - 1) < 1e-10) r = Math.sign(r);
        } else {
          r = 0;
        }
      }
    }
  }

  // Predictor function for graphing on Cartesian plane y = f(x)
  let predict: ((x: number) => number) | undefined;
  if (indepVar || (depVar && freeVariables(effRhs).has('x'))) {
    const xKey = indepVar ?? 'x';
    const targetExpr =
      effLhs.type === 'var' && effLhs.name === depVar
        ? effRhs
        : effRhs.type === 'var' && effRhs.name === depVar
        ? effLhs
        : effRhs;
    const compiledPredict = compile(targetExpr, env);
    predict = (x: number) => {
      const sc: Scope = Object.create(scope);
      for (const [k, v] of Object.entries(paramsRecord)) {
        sc[k] = v;
      }
      sc[xKey] = x;
      sc.x = x;
      return compiledPredict(sc);
    };
  }

  return {
    success: true,
    stats: {
      params: paramsRecord,
      rmse,
      r2,
      r,
      residuals: finalResiduals,
      isScalar,
      table: tableNumber,
      depVar,
      indepVar,
      targetFunc,
    },
    predict,
  };
}
