import { CARET, PLACEHOLDER, SEL_END, SEL_START, parseLine, type Condition, type Node, type RelOp } from './parser.ts';
import { groupDigits } from './evaluate.ts';

const CARET_TEX = '{\\color{#2f6fb5}\\rule[-0.25em]{0.07em}{1.15em}}';
const SUB_CARET_TEX = '{\\color{#2f6fb5}\\rule[-0.10em]{0.06em}{0.54em}}';
const SEL_START_TEX = '{\\color{#010101}\\rule{0em}{1em}}';
const SEL_END_TEX = '{\\color{#010102}\\rule{0em}{1em}}';
const SUB_SEL_START_TEX = '{\\color{#010101}\\rule{0em}{0.43em}}';
const SUB_SEL_END_TEX = '{\\color{#010102}\\rule{0em}{0.43em}}';

const isMarker = (n: Node): boolean =>
  n.type === 'var' && (n.name === CARET || n.name === SEL_START || n.name === SEL_END);

const endsWithMarker = (n: Node): boolean =>
  isMarker(n) ||
  (n.type === 'bin' &&
    !n.paren &&
    (n.op === '*' || n.op === '^' || n.op === '/' || n.op === '+' || n.op === '-') &&
    endsWithMarker(n.right));

const startsWithMarker = (n: Node): boolean =>
  isMarker(n) || (n.type === 'bin' && n.op === '*' && !n.paren && startsWithMarker(n.left));

/** Precedence used to decide where parentheses are needed when printing. */
const PREC = { add: 1, mul: 2, neg: 3, pow: 4, atom: 5 } as const;

const TRIG_LIKE = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'ln', 'log', 'exp', 'min', 'max']);
const ARC: Record<string, string> = {
  arcsin: '\\arcsin', asin: '\\arcsin', arccos: '\\arccos', acos: '\\arccos', arctan: '\\arctan', atan: '\\arctan',
};

function prec(n: Node): number {
  switch (n.type) {
    case 'bin':
      return n.op === '+' || n.op === '-' ? PREC.add : n.op === '^' ? PREC.pow : n.op === '/' ? PREC.atom : PREC.mul;
    case 'neg':
      return PREC.neg;
    default:
      return PREC.atom;
  }
}

const paren = (s: string) => `\\left(${s}\\right)`;

function wrap(n: Node, min: number): string {
  const s = toLatex(n);
  // typed parentheses are already included by toLatex
  return !n.paren && prec(n) < min ? paren(s) : s;
}

/** Does printing `n` start with a digit (so "2·3" needs an explicit dot)? */
function startsWithNumber(n: Node): boolean {
  if (n.type === 'num') return true;
  if (n.type === 'bin' && n.op !== '/') return startsWithNumber(n.left);
  if (n.type === 'fact' || n.type === 'pct') return startsWithNumber(n.arg);
  return false;
}

/** Set while rendering a Scientific row so long numbers read "5 555" like Desmos Scientific. */
let groupNumbers = false;
function withGrouping<T>(group: boolean, fn: () => T): T {
  const prev = groupNumbers;
  groupNumbers = group;
  try {
    return fn();
  } finally {
    groupNumbers = prev;
  }
}

function formatNum(v: number): string {
  const s = String(v);
  return groupNumbers ? groupDigits(s, '\\,') : s;
}

/** LaTeX for n without the parentheses the user typed around it (inside fractions, roots, …). */
function inner(n: Node): string {
  return toLatexCore(n);
}

export function toLatex(n: Node): string {
  const body = toLatexCore(n);
  return n.paren ? paren(body) : body;
}

function toLatexCore(n: Node): string {
  switch (n.type) {
    case 'num':
      return formatNum(n.value);
    case 'var': {
      if (n.name === 'pi') return '\\pi ';
      if (n.name === 'tau') return '\\tau ';
      if (n.name === 'theta') return '\\theta ';
      if (n.name === 'infinity') return '\\infty ';
      if (n.name === PLACEHOLDER) return '{\\color{#c4c4c4}\\blacksquare}';
      if (n.name === CARET) return CARET_TEX;
      if (n.name === SEL_START) return SEL_START_TEX;
      if (n.name === SEL_END) return SEL_END_TEX;
      if (TRIG_LIKE.has(n.name)) return `\\${n.name}\\ `;
      const sub = /^([A-Za-zπθτ]|pi|tau|theta)_(.+)$/.exec(n.name);
      if (sub) {
        const base =
          sub[1] === 'pi' || sub[1] === 'π'
            ? '\\pi '
            : sub[1] === 'theta' || sub[1] === 'θ'
            ? '\\theta '
            : sub[1] === 'tau' || sub[1] === 'τ'
            ? '\\tau '
            : sub[1];
        const body = sub[2]
          .replace(new RegExp(CARET, 'g'), SUB_CARET_TEX)
          .replace(new RegExp(SEL_START, 'g'), SUB_SEL_START_TEX)
          .replace(new RegExp(SEL_END, 'g'), SUB_SEL_END_TEX);
        return `${base}_{${body}}`;
      }
      return n.name.length > 1 ? `\\operatorname{${n.name}}\\ ` : n.name;
    }
    case 'neg':
      return `-${wrap(n.arg, PREC.neg)}`;
    case 'fact':
      return `${wrap(n.arg, PREC.atom)}!`;
    case 'pct':
      return `${wrap(n.arg, PREC.atom)}\\%`;
    case 'tuple':
      return paren(n.items.map(toLatex).join(',\\ '));
    case 'list':
      return `\\left[${n.items.map(toLatex).join(',\\ ')}\\right]`;
    case 'bin': {
      const { op, left, right } = n;
      if (op === '/') return `\\frac{${inner(left)}}{${inner(right)}}`;
      if (op === '^') {
        const base = left.type === 'call' && left.name !== 'abs' ? paren(toLatex(left)) : wrap(left, PREC.atom);
        return `${base}^{${inner(right)}}`;
      }
      if (op === '+') return `${wrap(left, PREC.add)}+${wrap(right, PREC.add)}`;
      if (op === '-') return `${wrap(left, PREC.add)}-${wrap(right, PREC.mul)}`;
      // multiplication: juxtapose (2x, 3(x+1)) unless two numbers meet (2·3) or explicit '*'
      const l = wrap(left, PREC.mul);
      const r = right.type === 'neg' ? paren(toLatex(right)) : wrap(right, PREC.mul);
      const rightIsParenthesized = right.type === 'neg' || prec(right) < PREC.mul;
      const explicitMul = Boolean(n.explicit);
      const needDot =
        !rightIsParenthesized &&
        ((startsWithNumber(right) && (explicitMul || !endsWithMarker(left))) ||
          left.type === 'fact' ||
          (explicitMul && startsWithMarker(right) && startsWithNumber(left)));
      return needDot ? `${l}\\cdot ${r}` : `${l}${r}`;
    }
    case 'big': {
      const op = n.kind === 'sum' ? '\\sum' : n.kind === 'prod' ? '\\prod' : '\\int';
      const lower = n.kind === 'int' ? inner(n.lo) : `${n.v}=${inner(n.lo)}`;
      const tail = n.kind === 'int' ? `\\,d${n.v}` : '';
      return `${op}_{${lower}}^{${inner(n.hi)}}${wrap(n.body, PREC.mul)}${tail}`;
    }
    case 'range':
      return `\\left[${toLatex(n.first)}${n.second ? ',\\ ' + toLatex(n.second) : ''}...${toLatex(n.end)}\\right]`;
    case 'index':
      return `${toLatex(n.obj)}\\left[${toLatex(n.idx)}\\right]`;
    case 'deriv':
      return `\\frac{d}{d${n.v}}${wrap(n.body, PREC.atom)}`;
    case 'member':
      return `${toLatex(n.obj)}.\\operatorname{${n.name}}${n.args.length ? paren(n.args.map(toLatex).join(',\\ ')) : ''}`;
    case 'call': {
      const args = n.args.map(toLatex);
      if (n.prime) return `${n.name}${"'".repeat(n.prime)}${paren(args.join(',\\ '))}`;
      switch (n.name) {
        case 'sqrt':
          return `\\sqrt{${n.args[0] ? inner(n.args[0]) : '{\\color{#c4c4c4}\\blacksquare}'}}`;
        case 'cbrt':
          return `\\sqrt[3]{${n.args[0] ? inner(n.args[0]) : '{\\color{#c4c4c4}\\blacksquare}'}}`;
        case 'nthroot':
          return `\\sqrt[${n.args[0] ? inner(n.args[0]) : '{\\color{#c4c4c4}\\blacksquare}'}]{${n.args[1] ? inner(n.args[1]) : '{\\color{#c4c4c4}\\blacksquare}'}}`;
        case 'abs':
          return `\\left|${n.args[0] ? inner(n.args[0]) : '{\\color{#c4c4c4}\\blacksquare}'}\\right|`;
        case 'log':
          return args.length > 1 ? `\\log_{${args[1]}}${paren(args[0])}` : `\\log${paren(args[0] ?? '')}`;
      }
      if (ARC[n.name]) return `${ARC[n.name]}${paren(args.join(','))}`;
      const fname = TRIG_LIKE.has(n.name)
        ? `\\${n.name}`
        : n.name.length > 1
        ? `\\operatorname{${n.name}}`
        : n.name;
      return `${fname}${paren(args.join(',\\ '))}`;
    }
  }
}

function restrictLatex(r?: Condition[]): string {
  if (!r || r.length === 0) return '';
  const chain = (c: Condition): string =>
    c.nodes.map((nd, i) => `${toLatex(nd)}${i < c.ops.length ? REL_LATEX[c.ops[i]] : ''}`).join('') +
    (c.or ? `\\ \\text{or}\\ ${chain(c.or)}` : '');
  const body = r.map(chain).join(',\\ ');
  return `\\ \\left\\{${body}\\right\\}`;
}

const REL_LATEX: Record<RelOp, string> = { '=': '=', '<': '<', '>': '>', '<=': '\\le ', '>=': '\\ge ', '~': '\\sim ' };

/** LaTeX for a whole calculator line, or null if it can't be parsed (show the raw text then). */
export function lineToLatex(text: string, userFunctions: Set<string>, group = false): string | null {
  try {
    return withGrouping(group, () => {
      const line = parseLine(text, userFunctions);
      const lhs = toLatex(line.lhs);
      return (line.op && line.rhs ? `${lhs}${REL_LATEX[line.op]}${toLatex(line.rhs)}` : lhs) + restrictLatex(line.restrict);
    });
  } catch {
    return null;
  }
}

/**
 * LaTeX for the row being edited: half-typed input is shown as far as it goes (missing operands
 * become gray boxes) and the text cursor is drawn at its position inside the math.
 * Returns null if even the lenient parse fails (the raw text is shown instead).
 */
export function editingLatex(text: string, caret: number, userFunctions: Set<string>, group = false): string | null {
  const at = Math.max(0, Math.min(text.length, caret));
  const withCaret = text.slice(0, at) + CARET + text.slice(at);
  try {
    return withGrouping(group, () => {
      const line = parseLine(withCaret, userFunctions, true);
      const lhs = toLatex(line.lhs);
      return (line.op && line.rhs ? `${lhs}${REL_LATEX[line.op]}${toLatex(line.rhs)}` : lhs) + restrictLatex(line.restrict);
    });
  } catch {
    return null;
  }
}

/** Lenient version of lineToLatex for rows that are only partly valid (shows gray boxes). */
export function lenientLatex(text: string, userFunctions: Set<string>, group = false): string | null {
  try {
    return withGrouping(group, () => {
      const line = parseLine(text, userFunctions, true);
      const lhs = toLatex(line.lhs);
      return (line.op && line.rhs ? `${lhs}${REL_LATEX[line.op]}${toLatex(line.rhs)}` : lhs) + restrictLatex(line.restrict);
    });
  } catch {
    return null;
  }
}

/** LaTeX for a row with a visible selection range [start, end] marked by zero-width color rules. */
export function selectionLatex(
  text: string,
  start: number,
  end: number,
  userFunctions: Set<string>,
  group = false
): string | null {
  const s = Math.max(0, Math.min(text.length, Math.min(start, end)));
  const e = Math.max(s, Math.min(text.length, Math.max(start, end)));
  if (s === e) return editingLatex(text, s, userFunctions, group);
  const marked = text.slice(0, s) + SEL_START + text.slice(s, e) + SEL_END + text.slice(e);
  try {
    return withGrouping(group, () => {
      const line = parseLine(marked, userFunctions, true);
      const lhs = toLatex(line.lhs);
      return (line.op && line.rhs ? `${lhs}${REL_LATEX[line.op]}${toLatex(line.rhs)}` : lhs) + restrictLatex(line.restrict);
    });
  } catch {
    return null;
  }
}
