import { friendlyParseError, isIncompleteError, checkArity, explainNonFinite } from './diagnose.ts';
import {
  calledFunctions,
  freeVariables,
  parseLine,
  ParseError,
  BUILTIN_FUNCTIONS,
  CONSTANTS,
  type Node,
  type Condition,
  type ParsedLine,
  type RelOp,
} from './parser.ts';
import { DIST_NAMES } from './dist.ts';
import { TEST_NAMES } from './infer.ts';
import { compile, compileComplex, compileList, compileMatrix, compilePoint, compileStats, compileTestLabels, type Complex, type EvalEnv, type NumFn, type Scope, type UserFunction } from './evaluate.ts';
import { solveRegression, type RegressionResult, type RegressionStats } from './regression.ts';
import { splitIdentifier } from './parser.ts';

export interface ExpressionInput {
  id: string;
  text: string;
  color: string;
  hidden?: boolean;
  /** Slider range for variable definitions like "a = 2". */
  slider?: { min: number; max: number; step?: number };
}

export type ItemKind =
  | 'empty'
  | 'error'
  | 'value' // 2+3, f(4), mean(1,2,3)
  | 'vardef' // a = 3 (slider when the right side is a plain number)
  | 'funcdef' // f(x) = ...  (graphed when it has the single parameter x)
  | 'explicit-y' // y = f(x)
  | 'explicit-x' // x = g(y)
  | 'ineq-y' // y < f(x), y >= f(x)
  | 'relation' // implicit: (x-1)^2 + y^2 = 4, x + y < 3, 3x + 5 = 20
  | 'points' // (2, 3) or [(1,2), (3,4)]
  | 'polygon' // polygon(A, B, C)
  | 'plot' // histogram(L), dotplot(L), boxplot(L)
  | 'fit'; // custom regression: y_1 ~ m x_1 + b

export interface ModelItem {
  id: string;
  kind: ItemKind;
  color: string;
  hidden: boolean;
  error?: string;
  /** The error only means the student isn't finished typing (show it once they leave the row). */
  incomplete?: boolean;
  /** Point rows: draw a permanent label (the row's Label checkbox). */
  showLabel?: boolean;
  /** Point rows: custom text for the permanent label (defaults to coordinates when empty). */
  labelText?: string;
  /** Point rows: can be dragged (on its parent graph, or freely for a literal point). */
  draggable?: boolean;
  /** An anchored point whose parent graph(s) no longer define it (e.g. the intersection vanished). */
  unresolved?: boolean;
  /** This item is a single point that lives in its own expression row. */
  pointRow?: boolean;
  /** A hint button for the UI (e.g. the student typed the word "table"). */
  hint?: 'table';
  /** Undefined variables the user could create sliders for. */
  missing: string[];
  value?: number;
  complex?: [number, number];
  /** A list result like sort([3,1,2]). */
  list?: number[];
  /** stats(L): named results. */
  labeled?: Array<[string, number]>;
  matrix?: number[][];
  /** A point computed by midpoint(A, B) or a point variable (shown as a result). */
  pointLabel?: boolean;
  polygon?: Array<[number, number]>;
  plot?: { type: 'histogram' | 'dotplot' | 'boxplot'; values: number[] };
  varName?: string;
  isSlider?: boolean;
  /** y as a function of x (explicit-y, ineq-y, funcdef of x). */
  fx?: (x: number) => number;
  /** x as a function of y (explicit-x). */
  fy?: (y: number) => number;
  /** Implicit relation H(x, y) compared with 0. */
  hxy?: (x: number, y: number) => number;
  op?: RelOp | null;
  /** For ineq-y: shade above (y > f) or below (y < f). */
  shade?: 'above' | 'below';
  strict?: boolean;
  /** Equations in x only (3x + 5 = 20): solved numerically. */
  solveFor?: 'x';
  points?: Array<[number, number]>;
  /** Custom regression results. */
  fit?: RegressionStats;
  /** True when this curve is already plotted by its target funcdef (e.g. f(x) ~ y_1 when f(x) is graphed). */
  suppressGraph?: boolean;
}

export interface Model {
  items: ModelItem[];
  scope: Scope;
  env: EvalEnv;
}

const GRAPH_VARS = new Set(['x', 'y']);
const FUNC_DEF_RE = /^\s*([A-Za-wz])\s*\(\s*([A-Za-z](?:\s*,\s*[A-Za-z])*)\s*\)\s*=(?![=<>])/;

const isVar = (n: Node, name?: string): n is { type: 'var'; name: string } =>
  n.type === 'var' && (name === undefined || n.name === name);

function flipOp(op: RelOp): RelOp {
  return op === '<' ? '>' : op === '>' ? '<' : op === '<=' ? '>=' : op === '>=' ? '<=' : op;
}

function conditionNodes(conds?: Condition[]): Node[] {
  if (!conds) return [];
  const out: Node[] = [];
  const walk = (c: Condition) => {
    out.push(...c.nodes);
    if (c.or) walk(c.or);
  };
  for (const c of conds) walk(c);
  return out;
}

function checkUserCallArity(node: Node, functions: Record<string, UserFunction>): string | null {
  const walk = (n: Node): string | null => {
    if (n.type === 'call' && n.name in functions) {
      const want = functions[n.name].params.length;
      if (n.args.length !== want) {
        return `${n.name} expects ${want === 1 ? '1 input' : `${want} inputs`}, got ${n.args.length}.`;
      }
    }
    switch (n.type) {
      case 'neg': case 'fact': case 'pct': return walk(n.arg);
      case 'bin': return walk(n.left) ?? walk(n.right);
      case 'call':
        for (const a of n.args) { const r = walk(a); if (r) return r; }
        return null;
      case 'tuple': case 'list':
        for (const a of n.items) { const r = walk(a); if (r) return r; }
        return null;
      case 'big': return walk(n.lo) ?? walk(n.hi) ?? walk(n.body);
      case 'deriv': return walk(n.body);
      case 'member': {
        const r = walk(n.obj);
        if (r) return r;
        for (const a of n.args) { const ar = walk(a); if (ar) return ar; }
        return null;
      }
      case 'range': return walk(n.first) ?? (n.second ? walk(n.second) : null) ?? walk(n.end);
      case 'index': return walk(n.obj) ?? walk(n.idx);
      default: return null;
    }
  };
  return walk(node);
}

export function buildModel(
  inputs: ExpressionInput[],
  angleMode: 'rad' | 'deg',
  lists: Record<string, number[]> = {},
  complexMode = false
): Model {
  // 1. Which single letters are user functions (f(x) = …)?
  const userFunctionNames = new Set<string>();
  for (const inp of inputs) {
    const m = FUNC_DEF_RE.exec(inp.text);
    if (m) userFunctionNames.add(m[1]);
  }

  // 2. Parse every line.
  const parsed: Array<{ input: ExpressionInput; line?: ParsedLine; error?: string; incomplete?: boolean; hint?: 'table' }> = inputs.map(
    (input) => {
      if (!input.text.trim()) return { input };
      // A word of 4+ separate letters followed by "(" is an unknown function, not x·y·z·w(…).
      const word = /(?<![.A-Za-z_])([A-Za-z]{4,})\s*\(/.exec(input.text);
      if (word && splitIdentifier(word[1]).every((p) => p.length === 1) && !userFunctionNames.has(word[1])) {
        return { input, error: `Unknown function “${word[1]}”` };
      }
      const lone = /^\s*([A-Za-z]{4,})\s*$/.exec(input.text);
      if (lone && !(lone[1] in BUILTIN_FUNCTIONS) && !(lone[1] in CONSTANTS) && !(lone[1] in lists) && !userFunctionNames.has(lone[1])) {
        const w = lone[1];
        return {
          input,
          error: w.toLowerCase() === 'table'
            ? '“table” isn’t a math expression. To add a table, press + and choose Table.'
            : `“${w}” isn’t a function or constant here. Use single letters like a, b, k for variables.`,
          hint: w.toLowerCase() === 'table' ? ('table' as const) : undefined,
        };
      }
      try {
        const line = parseLine(input.text, userFunctionNames);
        for (const n of [line.lhs, line.rhs]) {
          const bad = n && checkArity(n, userFunctionNames);
          if (bad) return { input, error: bad };
        }
        return { input, line };
      } catch (err) {
        const raw = err instanceof ParseError ? err.message : 'Can’t read this expression';
        return { input, error: friendlyParseError(input.text, raw), incomplete: isIncompleteError(raw) };
      }
    }
  );

  // 3. Function definitions & circular dependency analysis.
  const functions: Record<string, UserFunction> = {};
  const functionErrors = new Map<string, string>();
  for (const p of parsed) {
    const l = p.line;
    if (l && l.op === '=' && l.lhs.type === 'call' && userFunctionNames.has(l.lhs.name) && l.rhs) {
      const params = l.lhs.args.filter((a) => isVar(a)).map((a) => (a as { name: string }).name);
      if (params.length === l.lhs.args.length) {
        if (new Set(params).size !== params.length) {
          functionErrors.set(l.lhs.name, `Duplicate parameter name in '${l.lhs.name}'.`);
        }
        functions[l.lhs.name] = { params, body: l.rhs, restrict: l.restrict };
      }
    }
  }

  const fnDeps = new Map<string, Set<string>>();
  for (const [name, fn] of Object.entries(functions)) {
    const deps = new Set<string>();
    calledFunctions(fn.body, deps);
    for (const cn of conditionNodes(fn.restrict)) calledFunctions(cn, deps);
    const userDeps = new Set<string>();
    for (const d of deps) if (d in functions) userDeps.add(d);
    fnDeps.set(name, userDeps);
  }
  const directCycles = new Set<string>();
  for (const name of Object.keys(functions)) {
    const seen = new Set<string>();
    const stack = [...(fnDeps.get(name) ?? [])];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (cur === name) {
        directCycles.add(name);
        break;
      }
      if (!seen.has(cur)) {
        seen.add(cur);
        for (const nxt of fnDeps.get(cur) ?? []) stack.push(nxt);
      }
    }
  }
  for (const name of directCycles) {
    functionErrors.set(name, `Circular definition: '${name}' cannot reference itself.`);
  }
  for (const name of Object.keys(functions)) {
    if (functionErrors.has(name)) continue;
    const seen = new Set<string>();
    const stack = [...(fnDeps.get(name) ?? [])];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (directCycles.has(cur)) {
        functionErrors.set(name, `Circular definition involving '${cur}'.`);
        break;
      }
      if (!seen.has(cur)) {
        seen.add(cur);
        for (const nxt of fnDeps.get(cur) ?? []) stack.push(nxt);
      }
    }
  }
  const env: EvalEnv = { angleMode, functions, lists };

  // 4. Variable definitions (a = 3, b = 2a), resolved in dependency order.
  const varDefs = new Map<string, Node>();
  for (const p of parsed) {
    const l = p.line;
    if (l && l.op === '=' && l.rhs && isVar(l.lhs) && !GRAPH_VARS.has(l.lhs.name)) {
      if (!freeVariables(l.rhs).has(l.lhs.name)) varDefs.set(l.lhs.name, l.rhs);
    }
  }
  const scope: Scope = {};
  const complexScope: Record<string, Complex> = {};
  const points: Record<string, [number, number]> = {};
  const matrices: Record<string, number[][]> = {};
  const tests: Record<string, Node> = {};
  const userLists: Record<string, number[]> = {};
  const allLists: Record<string, number[]> = { ...lists };
  const dists: Record<string, Node> = {};
  env.points = points;
  env.dists = dists;
  env.matrices = matrices;
  env.tests = tests;
  env.lists = allLists;
  for (const [name, rhs] of varDefs) {
    if (rhs.type === 'call' && DIST_NAMES.has(rhs.name)) dists[name] = rhs;
    else if (rhs.type === 'call' && TEST_NAMES.has(rhs.name)) tests[name] = rhs;
    else if (rhs.type === 'member' && rhs.name === 'null') tests[name] = rhs;
  }
  const resolveVarDefs = () => {
    for (let pass = 0; pass < varDefs.size + 1; pass++) {
      let progressed = false;
      for (const [name, rhs] of varDefs) {
        if (name in scope || name in complexScope || name in points || name in dists || name in tests || name in matrices || name in userLists) continue;
        const deps = [...freeVariables(rhs)].filter((v) => !GRAPH_VARS.has(v) && !(complexMode && v === 'i'));
        if (deps.every((d) => d in scope || d in complexScope || d in points || d in dists || d in tests || d in matrices || d in userLists || d in lists || d in allLists)) {
          const pf = compilePoint(rhs, env);
          const mf = pf ? null : compileMatrix(rhs, env);
          const lf = pf || mf ? null : compileList(rhs, env);
          if (pf) points[name] = pf(scope);
          else if (mf) matrices[name] = mf(scope);
          else if (lf) {
            userLists[name] = lf(scope);
            allLists[name] = userLists[name];
          } else if (complexMode) {
            const z = compileComplex(rhs, env)(scope, complexScope);
            if (Math.abs(z[1]) >= 1e-12) {
              complexScope[name] = z;
            } else {
              scope[name] = z[0];
            }
          } else scope[name] = compile(rhs, env)(scope);
          progressed = true;
        }
      }
      if (!progressed) break;
    }
  };
  resolveVarDefs();

  // Pre-resolve regressions so fitted parameters & residuals are available to expressions both above and below,
  // and each valid regression gets a sequential residual index (e_1, e_2, ...).
  let nextResidualIdx = 0;
  const precomputedFits = new Map<string, RegressionResult>();
  for (const p of parsed) {
    if (p.error || !p.line || p.line.op !== '~') continue;
    const { lhs, rhs, restrict } = p.line;
    if (!rhs) {
      precomputedFits.set(p.input.id, { success: false, error: 'Incomplete regression expression' });
      continue;
    }
    const called = new Set<string>();
    for (const n of [lhs, rhs, ...conditionNodes(restrict)]) calledFunctions(n, called);
    const badFn = [...called].find((fnName) => functionErrors.has(fnName));
    if (badFn) {
      precomputedFits.set(p.input.id, { success: false, error: functionErrors.get(badFn)! });
      continue;
    }
    const arityErr = [lhs, rhs, ...conditionNodes(restrict)].map((n) => checkUserCallArity(n, functions)).find(Boolean);
    if (arityErr) {
      precomputedFits.set(p.input.id, { success: false, error: arityErr });
      continue;
    }
    const res = solveRegression(lhs, rhs, env, scope, complexMode);
    if (res.success) {
      const resIdx = ++nextResidualIdx;
      res.stats.residualIndex = resIdx;
      Object.assign(scope, res.stats.params);
      allLists[`e_${resIdx}`] = res.stats.residuals;
    }
    precomputedFits.set(p.input.id, res);
  }
  if (precomputedFits.size > 0) {
    resolveVarDefs();
  }

  // Variables a graph may use without being "missing": x, y, defined vars, function params.
  const missingIn = (nodes: Node[], extra: string[] = []) => {
    const vars = new Set<string>();
    nodes.forEach((n) => freeVariables(n, vars));
    const known = new Set([...GRAPH_VARS, ...Object.keys(scope), ...Object.keys(complexScope), ...Object.keys(points), ...Object.keys(dists), ...Object.keys(tests), ...Object.keys(matrices), ...Object.keys(userLists), 'ans', ...(complexMode ? ['i'] : []), ...extra]);
    // variables used inside called user functions are bound by their params
    // in order of first appearance, like the slider suggestions students see
    return [...vars].filter((v) => !known.has(v) && !(v in functions) && !(v in allLists));
  };

  const buildItem = ({ input, line, error, incomplete, hint }: (typeof parsed)[number]): ModelItem => {
    const base: ModelItem = {
      id: input.id,
      kind: 'empty',
      color: input.color,
      hidden: Boolean(input.hidden),
      missing: [],
    };
    if (error) return { ...base, kind: 'error', error, incomplete, hint };
    if (!line) return base;

    const { lhs, op, rhs } = line;
    const all = rhs ? [lhs, rhs] : [lhs];
    const vars = new Set<string>();
    all.forEach((n) => freeVariables(n, vars));

    // Desmos-style regression operator: lhs ~ rhs
    if (op === '~') {
      if (!rhs) return { ...base, kind: 'error', error: 'Incomplete regression expression' };
      const res = precomputedFits.get(input.id) ?? solveRegression(lhs, rhs, env, scope, complexMode);
      if (!res.success) {
        return { ...base, kind: 'error', error: res.error };
      }
      return {
        ...base,
        kind: 'fit',
        fx: res.predict,
        fit: res.stats,
      };
    }

    // Function definition
    if (op === '=' && lhs.type === 'call' && lhs.name in functions && rhs) {
      if (functionErrors.has(lhs.name)) {
        return { ...base, kind: 'error', varName: lhs.name, error: functionErrors.get(lhs.name)! };
      }
      const rhsAndRestrict = [rhs, ...conditionNodes(line.restrict)];
      const arityErr = rhsAndRestrict.map((n) => checkUserCallArity(n, functions)).find(Boolean);
      if (arityErr) {
        return { ...base, kind: 'error', varName: lhs.name, error: arityErr };
      }
      const fn = functions[lhs.name];
      const missing = missingIn(rhsAndRestrict, fn.params);
      if (missing.length > 0) {
        const eqIdx = input.text.indexOf('=');
        const rhsText = eqIdx >= 0 ? input.text.slice(eqIdx + 1) : input.text;
        const looksLikeFuncCall = missing.some((v) => new RegExp(`(?:^|[^A-Za-z0-9_])${v}\\s*\\(`).test(rhsText));
        return {
          ...base,
          kind: 'error',
          varName: lhs.name,
          missing,
          error: looksLikeFuncCall
            ? `Undefined function or variable: ${missing.join(', ')}. Define it or add a slider.`
            : `Define ${missing.join(', ')} or add a slider`,
        };
      }
      if (fn.params.length === 1 && fn.params[0] === 'x') {
        const f = compile(rhs, env);
        return { ...base, kind: 'funcdef', varName: lhs.name, fx: (x) => f(Object.assign(Object.create(scope), { x })) };
      }
      return { ...base, kind: 'funcdef', varName: lhs.name };
    }

    const rowNodes = [...all, ...conditionNodes(line.restrict)];
    const calledInRow = new Set<string>();
    rowNodes.forEach((n) => calledFunctions(n, calledInRow));
    const badCalled = [...calledInRow].find((fnName) => functionErrors.has(fnName));
    if (badCalled) {
      return { ...base, kind: 'error', error: functionErrors.get(badCalled)! };
    }
    const rowArityErr = rowNodes.map((n) => checkUserCallArity(n, functions)).find(Boolean);
    if (rowArityErr) {
      return { ...base, kind: 'error', error: rowArityErr };
    }

    // Point and distribution variables
    if (op === '=' && rhs && isVar(lhs) && lhs.name in points && varDefs.get(lhs.name) === rhs) {
      return { ...base, kind: 'points', points: [points[lhs.name]], varName: lhs.name, missing: missingIn([rhs]) };
    }
    if (op === '=' && rhs && isVar(lhs) && lhs.name in dists && varDefs.get(lhs.name) === rhs) {
      return { ...base, varName: lhs.name };
    }

    if (op === '=' && rhs && isVar(lhs) && varDefs.get(lhs.name) === rhs) {
      if (lhs.name in tests) return { ...base, varName: lhs.name };
      if (lhs.name in matrices) return { ...base, kind: 'value', matrix: matrices[lhs.name], varName: lhs.name };
      if (lhs.name in userLists) return { ...base, kind: 'value', list: userLists[lhs.name], varName: lhs.name };
    }

    // Variable definition
    if (op === '=' && rhs && isVar(lhs) && !GRAPH_VARS.has(lhs.name) && varDefs.get(lhs.name) === rhs) {
      const missing = missingIn([rhs]);
      const cz = complexScope[lhs.name];
      return {
        ...base,
        kind: 'vardef',
        varName: lhs.name,
        value: cz ? undefined : scope[lhs.name],
        complex: cz,
        points: cz ? [cz] : undefined,
        isSlider: rhs.type === 'num' || (rhs.type === 'neg' && rhs.arg.type === 'num'),
        missing,
      };
    }

    // Points: (a, b) or [(a,b), (c,d)]
    if (!op && (lhs.type === 'tuple' || (lhs.type === 'list' && lhs.items.every((i) => i.type === 'tuple')))) {
      const tuples = lhs.type === 'tuple' ? [lhs] : (lhs.items as Array<Extract<Node, { type: 'tuple' }>>);
      if (tuples.some((t) => t.items.length !== 2)) return { ...base, kind: 'error', error: 'Points need two coordinates, like (2, 3)' };
      const missing = missingIn(all).filter((v) => !GRAPH_VARS.has(v));
      if (vars.has('x') || vars.has('y')) return { ...base, kind: 'error', error: 'Point coordinates can’t use x or y' };
      const pts = tuples.map((t) => {
        const fx = compile(t.items[0], env);
        const fy = compile(t.items[1], env);
        return [fx(scope), fy(scope)] as [number, number];
      });
      return { ...base, kind: 'points', points: pts, missing };
    }

    const missing = missingIn(rowNodes);
    if (missing.length > 0) {
      const looksLikeFuncCall = missing.some((v) => new RegExp(`(?:^|[^A-Za-z0-9_])${v}\\s*\\(`).test(input.text));
      return {
        ...base,
        kind: 'error',
        missing,
        error: looksLikeFuncCall
          ? `Undefined function or variable: ${missing.join(', ')}. Define ${missing.join(', ')} or add a slider.`
          : `Define ${missing.join(', ')} or add a slider`,
      };
    }

    const withXY = (f: NumFn) => (x: number, y: number) => f(Object.assign(Object.create(scope), { x, y }));
    const withX = (f: NumFn) => (x: number) => f(Object.assign(Object.create(scope), { x }));
    const withY = (f: NumFn) => (y: number) => f(Object.assign(Object.create(scope), { y }));

    // Plain expression
    if (!op) {
      const tf = compileTestLabels(lhs, env);
      if (tf) return { ...base, kind: 'value', labeled: tf(scope) };
      const mf = compileMatrix(lhs, env);
      if (mf) return { ...base, kind: 'value', matrix: mf(scope) };
      const sf = compileStats(lhs, env);
      if (sf) return { ...base, kind: 'value', labeled: sf(scope) };
      if (lhs.type === 'call' && lhs.name === 'polygon') {
        const pts = lhs.args.map((a) => compilePoint(a, env));
        if (pts.length < 3 || pts.some((q) => !q)) return { ...base, kind: 'error', error: 'polygon needs at least three points' };
        return { ...base, kind: 'polygon', polygon: pts.map((q) => q!(scope)) };
      }
      if (lhs.type === 'call' && (lhs.name === 'histogram' || lhs.name === 'dotplot' || lhs.name === 'boxplot')) {
        const lf = compileList(lhs.args[0] ?? lhs, env) ?? undefined;
        const arr = lhs.args.length === 1 && lhs.args[0].type === 'var' && lists[lhs.args[0].name] ? lists[lhs.args[0].name] : lf ? lf(scope) : lhs.args.map((a) => compile(a, env)(scope));
        return { ...base, kind: 'plot', plot: { type: lhs.name, values: arr.filter(Number.isFinite) } };
      }
      const pointFn = lhs.type === 'tuple' ? null : compilePoint(lhs, env);
      if (pointFn) return { ...base, kind: 'points', points: [pointFn(scope)], pointLabel: true };
      const lf = compileList(lhs, env);
      if (lf) return { ...base, kind: 'value', list: lf(scope) };
      if (vars.has('y') && !vars.has('x')) {
        return { ...base, kind: 'error', error: 'To graph this, write it as an equation, e.g. x = …' };
      }
      if (vars.has('x') || vars.has('y')) {
        if (vars.has('y')) return { ...base, kind: 'error', error: 'Add “= …” or “< …” to graph an expression in x and y' };
        return { ...base, kind: 'explicit-y', fx: withX(compile(lhs, env)) };
      }
      if (complexMode) {
        const z = compileComplex(lhs, env)(scope, complexScope);
        if (Math.abs(z[1]) >= 1e-12) {
          return {
            ...base,
            kind: 'value',
            complex: z,
            points: Number.isFinite(z[0]) && Number.isFinite(z[1]) ? [z] : undefined,
          };
        }
        return { ...base, kind: 'value', value: z[0] };
      }
      const value = compile(lhs, env)(scope);
      if (!Number.isFinite(value)) {
        const why = explainNonFinite(lhs, env, scope);
        if (why) return { ...base, kind: 'error', error: why };
      }
      return { ...base, kind: 'value', value };
    }

    if (!rhs) return { ...base, kind: 'error', error: 'Incomplete equation' };
    const lhsVars = freeVariables(lhs);
    const rhsVars = freeVariables(rhs);

    // y = f(x)  /  f(x) = y  /  y < f(x)
    const yAlone = (side: Node, other: Set<string>) => isVar(side, 'y') && !other.has('y');
    if (yAlone(lhs, rhsVars) || yAlone(rhs, lhsVars)) {
      const flipped = !yAlone(lhs, rhsVars);
      const expr = flipped ? lhs : rhs;
      const effOp = flipped ? flipOp(op) : op;
      const fx = withX(compile(expr, env));
      if (effOp === '=') return { ...base, kind: 'explicit-y', fx };
      return {
        ...base,
        kind: 'ineq-y',
        fx,
        op: effOp,
        shade: effOp === '>' || effOp === '>=' ? 'above' : 'below',
        strict: effOp === '<' || effOp === '>',
      };
    }

    // x = g(y)
    const xAlone = (side: Node, other: Set<string>) => isVar(side, 'x') && !other.has('x');
    if (op === '=' && (xAlone(lhs, rhsVars) || xAlone(rhs, lhsVars))) {
      const expr = xAlone(lhs, rhsVars) ? rhs : lhs;
      return { ...base, kind: 'explicit-x', fy: withY(compile(expr, env)) };
    }

    // Anything else: implicit relation H(x, y) = lhs - rhs compared with 0.
    const l = compile(lhs, env);
    const r = compile(rhs, env);
    const h = withXY((s) => l(s) - r(s));
    const onlyX = !vars.has('y') && vars.has('x');
    if (!vars.has('x') && !vars.has('y')) {
      // e.g. "2 + 2 = 4": just check it
      const diff = h(0, 0);
      return { ...base, kind: 'value', value: diff, op };
    }
    return {
      ...base,
      kind: 'relation',
      hxy: h,
      op,
      strict: op === '<' || op === '>',
      solveFor: onlyX && op === '=' ? 'x' : undefined,
    };
  };

  const holdsOp = (a: number, op: RelOp, b: number) =>
    op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b + 1e-12 : op === '>=' ? a >= b - 1e-12 : Math.abs(a - b) < 1e-9;
  const restrictItem = (it: ModelItem, conds?: Condition[]): ModelItem => {
    if (!conds || conds.length === 0 || it.kind === 'error' || it.kind === 'empty') return it;
    type Compiled = { fs: Array<(s: Scope) => number>; ops: RelOp[]; or?: Compiled };
    const comp = (c: Condition): Compiled => ({ fs: c.nodes.map((n) => compile(n, env)), ops: c.ops, or: c.or && comp(c.or) });
    const orHolds = (t: Compiled | undefined, sc: Scope): boolean => {
      if (!t) return false;
      const v = t.fs.map((f) => f(sc));
      return t.ops.every((op, i) => holdsOp(v[i], op, v[i + 1])) || orHolds(t.or, sc);
    };
    const tests = conds.map((c) => comp(c));
    const holds = (x: number, y: number) =>
      tests.every((t) => {
        const sc: Scope = Object.assign(Object.create(scope), { x, y });
        const v = t.fs.map((f) => f(sc));
        return t.ops.every((op, i) => holdsOp(v[i], op, v[i + 1])) || orHolds(t.or, sc);
      });
    const out = { ...it };
    if (it.fx) {
      const f = it.fx;
      out.fx = (x) => {
        const y = f(x);
        return holds(x, y) ? y : NaN;
      };
    }
    if (it.fy) {
      const f = it.fy;
      out.fy = (y) => {
        const x = f(y);
        return holds(x, y) ? x : NaN;
      };
    }
    if (it.hxy) {
      const h = it.hxy;
      out.hxy = (x, y) => (holds(x, y) ? h(x, y) : NaN);
      out.solveFor = undefined;
    }
    if (it.points) out.points = it.points.filter(([x, y]) => holds(x, y));
    return out;
  };
  scope.ans = NaN;
  const items: ModelItem[] = [];
  for (const p of parsed) {
    const raw = buildItem(p);
    const it = restrictItem(raw, p.line?.restrict);
    if (it.kind === 'value' && it.value !== undefined && !it.op && !Number.isNaN(it.value)) {
      scope.ans = it.value;
    }
    items.push(it);
  }

  const graphedFuncs = new Set<string>();
  for (const it of items) {
    if (it.kind === 'funcdef' && it.varName && it.fx) {
      graphedFuncs.add(it.varName);
    }
  }
  for (const it of items) {
    if (it.kind === 'fit' && it.fit?.targetFunc && graphedFuncs.has(it.fit.targetFunc)) {
      it.suppressGraph = true;
    }
  }

  return { items, scope, env };
}
