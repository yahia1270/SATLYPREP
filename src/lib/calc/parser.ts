/**
 * SatlyPrep calculator: expression parser.
 *
 * Accepts the plain-text math students type, e.g.
 *   y = 2x^2 - 3x + 1     f(x) = |x - 2|      (x-1)^2 + (y+2)^2 = 9
 *   y < 3x + 2            a = 4               (2, 5)        sqrt(16) + 3!
 * Supports implicit multiplication (2x, 3(x+1), (x+1)(x-1), xy), |abs|, π, √, ≤ ≥ and
 * function calls with or without parentheses (sin x).
 */

export type Node = (
  | { type: 'num'; value: number }
  | { type: 'var'; name: string }
  | { type: 'neg'; arg: Node }
  | { type: 'bin'; op: '+' | '-' | '*' | '/' | '^'; left: Node; right: Node; explicit?: boolean }
  | { type: 'call'; name: string; args: Node[]; prime?: number }
  | { type: 'big'; kind: 'sum' | 'prod' | 'int'; v: string; lo: Node; hi: Node; body: Node }
  | { type: 'deriv'; v: string; body: Node }
  | { type: 'member'; obj: Node; name: string; args: Node[] }
  | { type: 'range'; first: Node; second?: Node; end: Node }
  | { type: 'index'; obj: Node; idx: Node }
  | { type: 'fact'; arg: Node }
  | { type: 'pct'; arg: Node }
  | { type: 'tuple'; items: Node[] }
  | { type: 'list'; items: Node[] }
) & { paren?: boolean };

export type RelOp = '=' | '<' | '>' | '<=' | '>=' | '~';

/** A domain restriction such as {0 < x < 5}: a chain of comparisons. */
export interface Condition {
  nodes: Node[];
  ops: RelOp[];
  /** `a or b`: the restriction also holds when this alternative holds. */
  or?: Condition;
}

export interface ParsedLine {
  lhs: Node;
  op: RelOp | null;
  rhs: Node | null;
  restrict?: Condition[];
}

/** Built-in functions (name → arity: number, or -1 for variadic). */
export const BUILTIN_FUNCTIONS: Record<string, number> = {
  sin: 1, cos: 1, tan: 1, sec: 1, csc: 1, cot: 1,
  arcsin: 1, arccos: 1, arctan: 1, asin: 1, acos: 1, atan: 1,
  sqrt: 1, cbrt: 1, nthroot: 2, abs: 1, ln: 1, log: -1, exp: 1,
  floor: 1, ceil: 1, round: -1, sign: 1,
  min: -1, max: -1, mean: -1, median: -1, sum: -1, stdev: -1, stdevp: -1, count: -1,
  mod: 2, gcd: -1, lcm: -1, nCr: 2, nPr: 2,
  sinh: 1, cosh: 1, tanh: 1, csch: 1, sech: 1, coth: 1,
  arccsc: 1, arcsec: 1, arccot: 1,
  var: -1, varp: -1, total: -1, mad: -1,
  quartile: 2, quantile: 2, cov: 2, covp: 2, corr: 2, spearman: 2,
  sort: -1, unique: -1, shuffle: -1, join: -1, random: -1, repeat: 2, stats: -1,
  distance: 2, midpoint: 2, polygon: -1,
  histogram: -1, dotplot: -1, boxplot: -1,
  det: 1, trace: 1, rank: 1, rref: 1, rows: 1, columns: 1,
  ztest: -1, ttest: -1, zproptest: 2, chisqtest: 1, chisqgof: -1,
  normaldist: 2, tdist: 1, chisqdist: 1, uniformdist: 2, binomialdist: 2, poissondist: 1, geodist: 1, discretedist: -1,
};
export const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI, infinity: Infinity, ans: NaN };

const RESERVED = Object.keys(BUILTIN_FUNCTIONS).concat(Object.keys(CONSTANTS), ['theta']).sort(
  (a, b) => b.length - a.length
);

type Tok =
  | { t: 'num'; v: number }
  | { t: 'id'; v: string }
  | { t: 'op'; v: string }
  | { t: 'logbase'; v: string }
  | { t: 'big'; kind: 'sum' | 'prod' | 'int'; lower: string; upper: string };

export class ParseError extends Error {}

/** Marker for the text cursor while editing (rendered as a caret) and for missing operands. */
export const CARET = '‸';
export const SEL_START = '\uE001';
export const SEL_END = '\uE002';
export const PLACEHOLDER = '□';
const MARKER_RE_CHARS = `${CARET}${SEL_START}${SEL_END}`;

function normalize(src: string): string {
  return src
    .replace(/[−–—]/g, '-')
    .replace(/[×·⋅]/g, '*')
    .replace(/÷/g, '/')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/π/g, ' pi ')
    .replace(/τ/g, ' tau ')
    .replace(/θ/g, ' theta ')
    .replace(/∞/g, ' infinity ')
    .replace(/∑/g, ' sum ')
    .replace(/∏/g, ' prod ')
    .replace(/∫/g, ' int ')
    .replace(/√/g, ' sqrt ')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    // subscript digits (x₁ → x_1)
    .replace(/[₀-₉]+/g, (m) => '_' + [...m].map((c) => String(c.charCodeAt(0) - 0x2080)).join(''))
    .replace(/\*\*/g, '^');
}

/** Splits a run of letters into known names (sin, pi, …), user functions and single letters. */
export function splitIdentifier(run: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < run.length) {
    const rest = run.slice(i);
    // Longest built-in name first (sqrt, sin, pi, …); anything else is one letter at a time,
    // so "xy" means x·y and "2ab" means 2·a·b. Case-sensitive so e.g. Y/E/PI stay distinct from y/e/pi.
    const match = RESERVED.find((name) => name.length > 1 && rest.startsWith(name));
    if (match) {
      out.push(match);
      i += match.length;
    } else {
      out.push(run[i]);
      i += 1;
    }
  }
  return out;
}

export function tokenize(src: string): Tok[] {
  const s = normalize(src);
  const toks: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] ?? ''))) {
      let j = i;
      while (j < s.length && /[0-9]/.test(s[j])) j++;
      if (s[j] === '.' && s[j + 1] !== '.') {
        j++;
        while (j < s.length && /[0-9]/.test(s[j])) j++;
      }
      const text = s.slice(i, j);
      if (text === '.') throw new ParseError(`Bad number "${text}"`);
      toks.push({ t: 'num', v: Number(text) });
      i = j;
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      let j = i;
      while (j < s.length && /[A-Za-z]/.test(s[j])) j++;
      const run = s.slice(i, j);
      if ((run === 'with' || run === 'and' || run === 'or') && toks.length > 0) {
        toks.push({ t: 'op', v: run });
        i = j;
        continue;
      }
      if (s[j] === '_' && (run === 'int' || run === 'prod' || run.endsWith('sum') || run.endsWith('log'))) {
        const head = run === 'int' || run === 'prod' ? '' : run.slice(0, run.length - 3);
        for (const name of splitIdentifier(head)) toks.push({ t: 'id', v: name });
        const kindName = run === 'int' ? 'int' : run === 'prod' ? 'prod' : run.slice(-3);
        const grab = (str: string): [string, number] => {
          if (str[0] === '{') {
            const close = str.indexOf('}');
            if (close < 0) throw new ParseError('Missing "}"');
            return [str.slice(1, close), close + 1];
          }
          const m = /^[-+]?(?:[0-9]+(?:\.[0-9]+)?|[A-Za-z])/.exec(str);
          if (!m) throw new ParseError('Bad subscript');
          return [m[0], m[0].length];
        };
        const [lower, used] = grab(s.slice(j + 1));
        let k = j + 1 + used;
        if (kindName === 'log') {
          toks.push({ t: 'id', v: 'log' });
          toks.push({ t: 'logbase', v: lower });
          i = k;
          continue;
        }
        let upper = '';
        if (s[k] === '^') {
          const [u, usedU] = grab(s.slice(k + 1));
          upper = u;
          k += 1 + usedU;
        }
        toks.push({ t: 'big', kind: kindName as 'sum' | 'prod' | 'int', lower, upper });
        i = k;
        continue;
      }
      for (const name of splitIdentifier(run)) toks.push({ t: 'id', v: name });
      i = j;
      // subscript on the last letter: x_1, y_12, a_{1} or direct x1, y12
      const last = toks[toks.length - 1];
      if (last && last.t === 'id') {
        if (s[i] === '_' || (last.v.length === 1 && /[0-9]/.test(s[i]))) {
          const m = s[i] === '_'
            ? new RegExp(`^_(?:\\{([A-Za-z0-9${MARKER_RE_CHARS}]+)\\}|([0-9${MARKER_RE_CHARS}]+|[A-Za-z]))`).exec(s.slice(i))
            : new RegExp(`^([0-9${MARKER_RE_CHARS}]+)`).exec(s.slice(i));
          if (m && last.v.length === 1) {
            const sub = s[i] === '_' ? (m[1] ?? m[2]) : m[1];
            last.v = `${last.v}_${sub}`;
            i += m[0].length;
          } else if (s[i] === '_') {
            const restSub = s.slice(i + 1);
            const marker = restSub[0];
            if (marker === CARET || marker === SEL_START || marker === SEL_END) {
              last.v = `${last.v}_${marker}`;
              i += 2;
            } else {
              throw new ParseError('Bad subscript');
            }
          }
        }
      } else if (s[i] === '_') {
        throw new ParseError('Bad subscript');
      }
      continue;
    }
    if (c === CARET || c === SEL_START || c === SEL_END) {
      toks.push({ t: 'id', v: c });
      i++;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (two === '<=' || two === '>=') {
      toks.push({ t: 'op', v: two });
      i += 2;
      continue;
    }
    if (s.startsWith('...', i)) {
      toks.push({ t: 'op', v: '...' });
      i += 3;
      continue;
    }
    if (c === '.' && /[A-Za-z]/.test(s[i + 1] ?? '')) {
      toks.push({ t: 'op', v: '.' });
      i++;
      let j = i;
      while (j < s.length && /[A-Za-z]/.test(s[j])) j++;
      toks.push({ t: 'id', v: s.slice(i, j) });
      i = j;
      continue;
    }
    if ("+-*/^()[],|!=<>~{}'%".includes(c)) {
      toks.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new ParseError(`Unexpected character "${c}"`);
  }
  return toks;
}

class Parser {
  private pos = 0;
  private absDepth = 0;
  private stopD = 0;
  constructor(
    private toks: Tok[],
    private userFunctions: Set<string>,
    /** Lenient: tolerate half-typed input (missing operands/closers) for live display. */
    private lenient = false
  ) {}

  peek(): Tok | undefined {
    return this.toks[this.pos];
  }
  isOp(v: string) {
    const t = this.peek();
    return t?.t === 'op' && t.v === v;
  }
  expectOp(v: string) {
    if (!this.isOp(v)) {
      if (this.lenient && this.pos >= this.toks.length) return; // auto-close at the end
      throw new ParseError(`Expected "${v}"`);
    }
    this.pos++;
  }

  parseLine(): ParsedLine {
    let lhs = this.parseExpr();
    let op: RelOp | null = null;
    let rhs: Node | null = null;
    const t = this.peek();
    if (t?.t === 'op' && ['=', '<', '>', '<=', '>=', '~'].includes(t.v)) {
      op = t.v as RelOp;
      this.pos++;
      rhs = this.parseExpr();
    }
    if (this.isOp('with')) {
      this.pos++;
      const subs = new Map<string, Node>();
      for (;;) {
        const nameTok = this.peek();
        if (nameTok?.t !== 'id') throw new ParseError('Write “with a = 2”');
        this.pos++;
        if (!this.isOp('=')) throw new ParseError('Write “with a = 2”');
        this.pos++;
        subs.set(nameTok.v, this.parseExpr());
        if (this.isOp(',')) {
          this.pos++;
          continue;
        }
        break;
      }
      lhs = substitute(lhs, subs);
      if (rhs) rhs = substitute(rhs, subs);
    }
    let restrict: Condition[] | undefined;
    if (this.isOp('{')) {
      this.pos++;
      restrict = [];
      for (;;) {
        const chain = (): Condition => {
          const nodes: Node[] = [this.parseExpr()];
          const ops: RelOp[] = [];
          for (;;) {
            const t2 = this.peek();
            if (t2?.t === 'op' && ['=', '<', '>', '<=', '>='].includes(t2.v)) {
              ops.push(t2.v as RelOp);
              this.pos++;
              nodes.push(this.parseExpr());
            } else break;
          }
          if (ops.length === 0) throw new ParseError('Restrictions need a comparison, like {x > 0}');
          return { nodes, ops };
        };
        const first = chain();
        let cur = first;
        while (this.isOp('or')) {
          this.pos++;
          cur.or = chain();
          cur = cur.or;
        }
        restrict.push(first);
        if (this.isOp(',') || this.isOp('and')) {
          this.pos++;
          continue;
        }
        this.expectOp('}');
        break;
      }
    }
    if (this.pos < this.toks.length) {
      const extra = this.peek()!;
      throw new ParseError(`Unexpected "${'v' in extra ? extra.v : extra.t}"`);
    }
    return { lhs, op, rhs, restrict };
  }

  parseExpr(): Node {
    let left = this.parseTerm();
    while (this.isOp('+') || this.isOp('-')) {
      const op = (this.peek() as { v: '+' | '-' }).v;
      this.pos++;
      left = { type: 'bin', op, left, right: this.parseTerm() };
    }
    return left;
  }

  /** Can the next token start a factor (for implicit multiplication)? */
  startsFactor(): boolean {
    const t = this.peek();
    if (!t) return false;
    if (t.t === 'id' && this.stopD > 0 && t.v === 'd' && this.toks[this.pos + 1]?.t === 'id') return false;
    if (t.t === 'num' || t.t === 'id' || t.t === 'big') return true;
    if (t.t === 'op') {
      if (t.v === '(' || t.v === '[') return true;
      if (t.v === '|') return this.absDepth === 0;
    }
    return false;
  }

  parseTerm(): Node {
    let left = this.parseUnary();
    for (;;) {
      if (this.isOp('*') || this.isOp('/')) {
        const op = (this.peek() as { v: '*' | '/' }).v;
        this.pos++;
        left = op === '*' ? { type: 'bin', op, left, right: this.parseUnary(), explicit: true } : { type: 'bin', op, left, right: this.parseUnary() };
      } else if (this.startsFactor()) {
        left = { type: 'bin', op: '*', left, right: this.parsePower() };
      } else {
        return left;
      }
    }
  }

  parseUnary(): Node {
    if (this.isOp('-')) {
      this.pos++;
      return { type: 'neg', arg: this.parseUnary() };
    }
    if (this.isOp('+')) {
      this.pos++;
      return this.parseUnary();
    }
    return this.parsePower();
  }

  parsePower(): Node {
    const base = this.parsePostfix();
    if (this.isOp('^')) {
      this.pos++;
      // right-associative; exponent may be negative: 2^-x
      const exp = this.isOp('-') ? (this.pos++, { type: 'neg' as const, arg: this.parsePower() }) : this.parsePower();
      return { type: 'bin', op: '^', left: base, right: exp };
    }
    return base;
  }

  parsePostfix(): Node {
    let node = this.parsePrimary();
    for (;;) {
      if (this.isOp('[') && (node.type === 'var' || node.type === 'member') && !(node.type === 'var' && node.name in CONSTANTS)) {
        this.pos++;
        const idx = this.parseExpr();
        this.expectOp(']');
        node = { type: 'index', obj: node, idx };
      } else if (this.isOp('!')) {
        this.pos++;
        node = { type: 'fact', arg: node };
      } else if (this.isOp('%')) {
        this.pos++;
        node = { type: 'pct', arg: node };
      } else if (this.isOp('.') && this.toks[this.pos + 1]?.t === 'id') {
        this.pos++;
        const name = (this.toks[this.pos++] as { v: string }).v;
        let args: Node[] = [];
        if (this.isOp('(')) {
          this.pos++;
          args = this.parseArgs(')');
        }
        node = { type: 'member', obj: node, name, args };
      } else return node;
    }
  }

  parseArgs(close: string): Node[] {
    const args: Node[] = [];
    if (this.isOp(close)) {
      this.pos++;
      return args;
    }
    for (;;) {
      if (this.lenient && (this.isOp(',') || this.isOp(close))) {
        args.push({ type: 'var', name: PLACEHOLDER });
      } else {
        args.push(this.parseExpr());
      }
      if (this.isOp(',')) {
        this.pos++;
        continue;
      }
      this.expectOp(close);
      return args;
    }
  }

  parsePrimary(): Node {
    const t = this.peek();
    if (!t) {
      if (this.lenient) return { type: 'var', name: PLACEHOLDER };
      throw new ParseError('Expression ends too early');
    }
    if (t.t === 'num') {
      this.pos++;
      return { type: 'num', value: t.v };
    }
    if (t.t === 'big') {
      this.pos++;
      const lowerLine = parseLine(t.lower, this.userFunctions, this.lenient);
      if (t.kind === 'int') {
        const hi = t.upper ? parseLine(t.upper, this.userFunctions, this.lenient).lhs : ({ type: 'var', name: PLACEHOLDER } as Node);
        this.stopD++;
        const body = this.parseTerm();
        this.stopD--;
        let v = 'x';
        const d = this.peek();
        if (d?.t === 'id' && d.v === 'd' && this.toks[this.pos + 1]?.t === 'id') {
          this.pos++;
          v = (this.toks[this.pos++] as { v: string }).v;
        }
        return { type: 'big', kind: 'int', v, lo: lowerLine.lhs, hi, body };
      }
      if (lowerLine.op !== '=' || !lowerLine.rhs || lowerLine.lhs.type !== 'var') throw new ParseError(`Write the start like ${t.kind}_{n=1}^{5}`);
      const hi = t.upper ? parseLine(t.upper, this.userFunctions, this.lenient).lhs : ({ type: 'var', name: PLACEHOLDER } as Node);
      const body = this.parseTerm();
      return { type: 'big', kind: t.kind, v: lowerLine.lhs.name, lo: lowerLine.rhs, hi, body };
    }
    if (t.t === 'id') {
      this.pos++;
      const name = t.v;
      // d/dx expression
      const t1 = this.toks[this.pos];
      const t2 = this.toks[this.pos + 1];
      const t3 = this.toks[this.pos + 2];
      if (name === 'd' && t1?.t === 'op' && t1.v === '/' && t2?.t === 'id' && t2.v === 'd' && t3?.t === 'id') {
        this.pos += 3;
        return { type: 'deriv', v: t3.v, body: this.parsePower() };
      }
      if (name === 'log' && this.peek()?.t === 'logbase') {
        const base = (this.peek() as { v: string }).v;
        this.pos++;
        const baseNode = parseLine(base, this.userFunctions).lhs;
        const arg = this.isOp('(') ? (this.pos++, this.parseArgs(')')) : [this.parsePower()];
        return { type: 'call', name: 'log', args: [arg[0], baseNode] };
      }
      if (this.userFunctions.has(name) && this.isOp("'")) {
        let prime = 0;
        while (this.isOp("'")) {
          this.pos++;
          prime++;
        }
        if (!this.isOp('(')) throw new ParseError('Write f\'(x) with the input in parentheses');
        this.pos++;
        return { type: 'call', name, args: this.parseArgs(')'), prime };
      }
      if (name in CONSTANTS && !this.userFunctions.has(name)) return { type: 'var', name };
      const isBuiltin = name in BUILTIN_FUNCTIONS;
      const isUser = this.userFunctions.has(name);
      if (isBuiltin || isUser) {
        if (this.isOp('(')) {
          this.pos++;
          return { type: 'call', name, args: this.parseArgs(')') };
        }
        if (isBuiltin && (BUILTIN_FUNCTIONS[name] === 1 || name === 'log')) {
          // sin x, sqrt 2, ln x^2 → function of the next power term
          return { type: 'call', name, args: [this.parsePower()] };
        }
        if (isBuiltin) {
          if (this.lenient) return { type: 'var', name };
          throw new ParseError(`Function “${name}” requires parentheses`);
        }
      }
      return { type: 'var', name };
    }
    if (t.v === '(') {
      this.pos++;
      const items = this.parseArgs(')');
      if (items.length === 0) throw new ParseError('Empty parentheses');
      if (items.length > 1) return { type: 'tuple', items };
      // remember the typed parentheses so they can be shown again (they don't change the math)
      return { ...items[0], paren: true } as Node;
    }
    if (t.v === '[') {
      this.pos++;
      const items: Node[] = [];
      if (this.isOp(']')) {
        this.pos++;
        return { type: 'list', items };
      }
      for (;;) {
        items.push(this.parseExpr());
        if (this.isOp('...')) {
          this.pos++;
          const end = this.parseExpr();
          this.expectOp(']');
          if (items.length > 2) throw new ParseError('Ranges look like [1...10] or [1, 3...11]');
          return { type: 'range', first: items[0], second: items[1], end };
        }
        if (this.isOp(',')) {
          this.pos++;
          continue;
        }
        this.expectOp(']');
        return { type: 'list', items };
      }
    }
    if (t.v === '|') {
      this.pos++;
      this.absDepth++;
      const inner = this.parseExpr();
      this.absDepth--;
      this.expectOp('|');
      return { type: 'call', name: 'abs', args: [inner] };
    }
    throw new ParseError(`Unexpected "${t.v}"`);
  }
}

export function parseLine(
  src: string,
  userFunctions: Set<string> = new Set(),
  lenient = false
): ParsedLine {
  const toks = tokenize(src);
  if (toks.length === 0) throw new ParseError('Empty');
  return new Parser(toks, userFunctions, lenient).parseLine();
}

export function parseExpression(src: string, userFunctions: Set<string> = new Set()): Node {
  const line = parseLine(src, userFunctions);
  if (line.op) throw new ParseError('Expected an expression, not an equation');
  return line.lhs;
}

/** Free variable names used in a node (excluding constants). */
export function freeVariables(node: Node, out = new Set<string>()): Set<string> {
  switch (node.type) {
    case 'var':
      if (!(node.name in CONSTANTS) && node.name !== CARET && node.name !== SEL_START && node.name !== SEL_END && node.name !== PLACEHOLDER) out.add(node.name);
      break;
    case 'neg':
    case 'fact':
    case 'pct':
      freeVariables(node.arg, out);
      break;
    case 'bin':
      freeVariables(node.left, out);
      // M^T is a transpose, not a variable
      if (!(node.op === '^' && node.right.type === 'var' && node.right.name === 'T')) freeVariables(node.right, out);
      break;
    case 'call':
    case 'tuple':
    case 'list':
      for (const a of node.type === 'call' ? node.args : node.items) freeVariables(a, out);
      break;
    case 'big': {
      const inner = freeVariables(node.body);
      inner.delete(node.v);
      inner.forEach((v) => out.add(v));
      freeVariables(node.lo, out);
      freeVariables(node.hi, out);
      break;
    }
    case 'range':
      freeVariables(node.first, out);
      if (node.second) freeVariables(node.second, out);
      freeVariables(node.end, out);
      break;
    case 'index':
      freeVariables(node.obj, out);
      freeVariables(node.idx, out);
      break;
    case 'deriv':
      // the derivative is taken at the current value of its variable
      freeVariables(node.body, out);
      break;
    case 'member':
      if (node.obj.type !== 'var') freeVariables(node.obj, out);
      node.args.forEach((a) => freeVariables(a, out));
      break;
  }
  return out;
}

/** Names of user functions called in a node. */
export function calledFunctions(node: Node, out = new Set<string>()): Set<string> {
  switch (node.type) {
    case 'call':
      out.add(node.name);
      node.args.forEach((a) => calledFunctions(a, out));
      break;
    case 'neg':
    case 'fact':
    case 'pct':
      calledFunctions(node.arg, out);
      break;
    case 'bin':
      calledFunctions(node.left, out);
      calledFunctions(node.right, out);
      break;
    case 'tuple':
    case 'list':
      node.items.forEach((a) => calledFunctions(a, out));
      break;
    case 'big':
      calledFunctions(node.lo, out);
      calledFunctions(node.hi, out);
      calledFunctions(node.body, out);
      break;
    case 'range':
      calledFunctions(node.first, out);
      if (node.second) calledFunctions(node.second, out);
      calledFunctions(node.end, out);
      break;
    case 'index':
      calledFunctions(node.obj, out);
      calledFunctions(node.idx, out);
      break;
    case 'deriv':
      calledFunctions(node.body, out);
      break;
    case 'member':
      calledFunctions(node.obj, out);
      node.args.forEach((a) => calledFunctions(a, out));
      break;
  }
  return out;
}


/** Replaces variables by expressions (used by “… with a = 2”). */
export function substitute(node: Node, map: Map<string, Node>): Node {
  const sub = (n: Node) => substitute(n, map);
  let out: Node;
  switch (node.type) {
    case 'var': out = map.get(node.name) ?? node; break;
    case 'neg': out = { ...node, arg: sub(node.arg) }; break;
    case 'fact': out = { ...node, arg: sub(node.arg) }; break;
    case 'pct': out = { ...node, arg: sub(node.arg) }; break;
    case 'bin': out = { ...node, left: sub(node.left), right: sub(node.right) }; break;
    case 'call': out = { ...node, args: node.args.map(sub) }; break;
    case 'tuple': case 'list': out = { ...node, items: node.items.map(sub) }; break;
    case 'member': out = { ...node, obj: sub(node.obj), args: node.args.map(sub) }; break;
    case 'index': out = { ...node, obj: sub(node.obj), idx: sub(node.idx) }; break;
    case 'range': out = { ...node, first: sub(node.first), second: node.second && sub(node.second), end: sub(node.end) }; break;
    case 'big': { const inner = new Map(map); inner.delete(node.v); out = { ...node, lo: sub(node.lo), hi: sub(node.hi), body: substitute(node.body, inner) }; break; }
    case 'deriv': out = { ...node, body: sub(node.body) }; break;
    default: out = node;
  }
  return node.paren ? { ...out, paren: true } : out;
}
