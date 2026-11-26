/**
 * Student-friendly explanations for expressions that parse but can't produce a number, and for
 * parse errors. Pure functions over the AST — no UI, no code execution.
 */
import { BUILTIN_FUNCTIONS, CONSTANTS, type Node } from './parser.ts';
import { compile, type EvalEnv, type Scope } from './evaluate.ts';

const SQRT_HELP = 'Finish the square root: type what goes under the radical, like √(x + 4).';
const NTH_HELP = 'Finish the root: nthroot(n, x) takes the index first, like nthroot(3, 8) for the cube root of 8.';

/** True when a parse error just means "the student isn't done typing yet". */
export function isIncompleteError(message: string): boolean {
  return /ends too early|Expected "[)\]}]"|Empty parentheses|Missing "}"|Incomplete|requires parentheses/.test(message);
}

/** Rewrites a raw parser message into plain language. `text` is the row's source. */
export function friendlyParseError(text: string, message: string): string {
  const t = text.replace(/\s+/g, '');
  if (/ends too early|Expected "\)"|Empty parentheses/.test(message)) {
    if (/(sqrt|√)(\(?|\(\)?)$/.test(t)) return SQRT_HELP;
    if (/nthroot\(?[^)]*$/.test(t) && /nthroot/.test(t)) return NTH_HELP;
    if (/Expected "\)"/.test(message)) return 'A parenthesis is missing: every ( needs a matching ).';
    if (/Empty parentheses/.test(message)) return 'There is nothing inside the parentheses yet.';
    return 'This expression is incomplete — something is missing at the end.';
  }
  const unexpected = /^Unexpected "(.+)"$/.exec(message);
  if (unexpected) {
    const tok = unexpected[1];
    if (tok === ')') return 'There is a ) without a matching ( before it.';
    if (/^[*/^+]$/.test(tok)) return `“${tok}” needs a number or expression on both sides.`;
    return `“${tok}” can’t go here — check what comes before it.`;
  }
  const bad = /^Unexpected character "(.+)"$/.exec(message);
  if (bad) return `The character “${bad[1]}” isn’t supported in expressions.`;
  const needsParens = /^Function “(.+)” requires parentheses$/.exec(message);
  if (needsParens) {
    return needsParens[1] === 'nthroot' ? NTH_HELP : `Write ${needsParens[1]} with its input in parentheses, like ${needsParens[1]}(x).`;
  }
  return message;
}

function* children(n: Node): Generator<Node> {
  switch (n.type) {
    case 'neg': case 'fact': case 'pct': yield n.arg; break;
    case 'bin': yield n.left; yield n.right; break;
    case 'call': yield* n.args; break;
    case 'big': yield n.lo; yield n.hi; yield n.body; break;
    case 'deriv': yield n.body; break;
    case 'member': yield n.obj; yield* n.args; break;
    case 'range': yield n.first; if (n.second) yield n.second; yield n.end; break;
    case 'index': yield n.obj; yield n.idx; break;
    case 'tuple': case 'list': yield* n.items; break;
    default: break;
  }
}

/** The first call with the wrong number of inputs, as a message (or null). */
export function checkArity(n: Node, userFunctions: ReadonlySet<string>): string | null {
  if (n.type === 'call' && !userFunctions.has(n.name)) {
    const want = BUILTIN_FUNCTIONS[n.name];
    if (want !== undefined) {
      if (want > 0 && n.args.length !== want) {
        if (n.name === 'nthroot') return NTH_HELP;
        return `${n.name} needs ${want === 1 ? 'one input' : `${want} inputs`}, like ${n.name}(${want === 1 ? 'x' : 'a, b'}).`;
      }
      if (want < 0 && n.args.length === 0) return `${n.name} needs at least one input.`;
    }
  }
  for (const c of children(n)) {
    const r = checkArity(c, userFunctions);
    if (r) return r;
  }
  return null;
}

const num = (n: Node, env: EvalEnv, scope: Scope): number => {
  try {
    return compile(n, env)(scope);
  } catch {
    return NaN;
  }
};

/**
 * Why did this expression evaluate to NaN / ±Infinity? Finds the innermost operation that
 * produced the non-finite number from finite inputs and explains it. Null if nothing to say.
 */
export function explainNonFinite(n: Node, env: EvalEnv, scope: Scope): string | null {
  for (const c of children(n)) {
    const r = explainNonFinite(c, env, scope);
    if (r) return r;
  }
  const out = num(n, env, scope);
  if (Number.isFinite(out)) return null;
  const isInfConst = n.type === 'var' && CONSTANTS[n.name] === Infinity;
  if (isInfConst) return null;
  const arg = (i: number) => (n.type === 'call' ? num(n.args[i], env, scope) : NaN);
  switch (n.type) {
    case 'bin': {
      const a = num(n.left, env, scope);
      const b = num(n.right, env, scope);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
      if (n.op === '/' && b === 0) return a === 0 ? '0 ÷ 0 is undefined.' : 'Division by zero is undefined.';
      if (n.op === '^') {
        if (a === 0 && b < 0) return '0 raised to a negative power is undefined (it means dividing by zero).';
        if (a < 0 && !Number.isInteger(b)) return 'A negative number to a fractional power has no real value. Try Complex mode, or check the base.';
      }
      return 'This operation has no real value.';
    }
    case 'fact':
      return 'Factorials are only defined for whole numbers that are 0 or more.';
    case 'call': {
      const a = arg(0);
      switch (n.name) {
        case 'sqrt':
          return a < 0 ? 'The square root of a negative number isn’t a real number.' : null;
        case 'cbrt':
          return null;
        case 'nthroot': {
          const idx = arg(0), x = arg(1);
          if (idx === 0) return 'The root index can’t be 0.';
          if (x < 0 && !(Number.isInteger(idx) && idx % 2 !== 0)) return 'An even root of a negative number isn’t a real number.';
          if (x === 0 && idx < 0) return '0 to a negative power is undefined.';
          return 'This root has no real value.';
        }
        case 'ln': case 'log':
          return a <= 0 ? 'Logarithms need a positive input.' : 'This logarithm has no real value (check the base).';
        case 'arcsin': case 'arccos': case 'asin': case 'acos':
          return 'arcsin and arccos need a value between −1 and 1.';
        case 'tan': case 'sec': case 'csc': case 'cot':
          return `${n.name} is undefined at this angle.`;
        case 'nCr': case 'nPr':
          return `${n.name} needs whole numbers, with 0 ≤ r ≤ n.`;
        case 'mod':
          return 'mod by 0 is undefined.';
        default:
          return `${n.name} isn’t defined for this input.`;
      }
    }
    default:
      return null;
  }
}
