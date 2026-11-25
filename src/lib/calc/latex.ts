import { parseLine, type Node, type RelOp } from './parser.ts';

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
  return prec(n) < min ? paren(s) : s;
}

/** Does printing `n` start with a digit (so "2·3" needs an explicit dot)? */
function startsWithNumber(n: Node): boolean {
  if (n.type === 'num') return true;
  if (n.type === 'bin' && n.op !== '/') return startsWithNumber(n.left);
  if (n.type === 'fact') return startsWithNumber(n.arg);
  return false;
}

function formatNum(v: number): string {
  return String(v);
}

export function toLatex(n: Node): string {
  switch (n.type) {
    case 'num':
      return formatNum(n.value);
    case 'var':
      if (n.name === 'pi') return '\\pi';
      return n.name;
    case 'neg':
      return `-${wrap(n.arg, PREC.neg)}`;
    case 'fact':
      return `${wrap(n.arg, PREC.atom)}!`;
    case 'tuple':
      return paren(n.items.map(toLatex).join(',\\ '));
    case 'list':
      return `\\left[${n.items.map(toLatex).join(',\\ ')}\\right]`;
    case 'bin': {
      const { op, left, right } = n;
      if (op === '/') return `\\frac{${toLatex(left)}}{${toLatex(right)}}`;
      if (op === '^') {
        const base = left.type === 'call' && left.name !== 'abs' ? paren(toLatex(left)) : wrap(left, PREC.atom);
        return `${base}^{${toLatex(right)}}`;
      }
      if (op === '+') return `${wrap(left, PREC.add)}+${wrap(right, PREC.add)}`;
      if (op === '-') return `${wrap(left, PREC.add)}-${wrap(right, PREC.mul)}`;
      // multiplication: juxtapose (2x, 3(x+1)) unless two numbers meet (2·3)
      const l = wrap(left, PREC.mul);
      const r = right.type === 'neg' ? paren(toLatex(right)) : wrap(right, PREC.mul);
      const rightIsParenthesized = right.type === 'neg' || prec(right) < PREC.mul;
      const needDot = !rightIsParenthesized && (startsWithNumber(right) || left.type === 'fact');
      return needDot ? `${l}\\cdot ${r}` : `${l}${r}`;
    }
    case 'call': {
      const args = n.args.map(toLatex);
      switch (n.name) {
        case 'sqrt':
          return `\\sqrt{${args[0] ?? ''}}`;
        case 'cbrt':
          return `\\sqrt[3]{${args[0] ?? ''}}`;
        case 'nthroot':
          return `\\sqrt[${args[1] ?? 'n'}]{${args[0] ?? ''}}`;
        case 'abs':
          return `\\left|${args[0] ?? ''}\\right|`;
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

const REL_LATEX: Record<RelOp, string> = { '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge' };

/** LaTeX for a whole calculator line, or null if it can't be parsed (show the raw text then). */
export function lineToLatex(text: string, userFunctions: Set<string>): string | null {
  try {
    const line = parseLine(text, userFunctions);
    const lhs = toLatex(line.lhs);
    return line.op && line.rhs ? `${lhs}${REL_LATEX[line.op]}${toLatex(line.rhs)}` : lhs;
  } catch {
    return null;
  }
}
