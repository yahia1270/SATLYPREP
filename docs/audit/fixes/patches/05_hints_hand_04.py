# Batch 05-04: budgets, compound inequalities, rational equations, data sets.
import re
from fractions import Fraction as Fr
P = {}
W = 'Boilerplate hint replaced with an item-specific hint (slip-based distractor or a concrete check).'
F = lambda code, repl: fix(CUR, P, code, repl, W)
GEN = ('This value is too', 'Check whether one more still fits', 'Undo the constant term with the opposite operation in all',
       'A compound inequality of the form', 'After finding the value of the denominator', 'Cross-multiply carefully')
def need(code):
    r = CUR[code]; return [L for L in 'ABCD' if L != r['correctChoice'] and r['hint' + L].strip().startswith(GEN)]
def T(q):
    q = Fr(q)
    return str(q.numerator) if q.denominator == 1 else ('-' if q < 0 else '') + rf'\frac{{{abs(q.numerator)}}}{{{q.denominator}}}'
def num(s):
    s = s.strip().strip('$').replace('{,}', '').replace('\\$', '')
    m = re.fullmatch(r'(-?)\\frac\{(\d+)\}\{(\d+)\}', s)
    return Fr(int(m.group(2)), int(m.group(3))) * (-1 if m.group(1) else 1) if m else Fr(s)
def checks(code, fn):
    d = {L: (None, fn(num(CUR[code]['choice' + L]))) for L in need(code)}
    if d: F(code, d)

for code, r in list(CUR.items()):
    m = re.search(r'one-time fee of \\\$(\d+) plus \\\$(\d+) for each of the (.+?)\. The customer can spend at most \\\$(\d+)', r['promptText'])
    if not m or not need(code): continue
    fee, rate, M = int(m.group(1)), int(m.group(2)), int(m.group(4)); n = (M - fee) // rate
    checks(code, lambda v: (rf'Check one more: ${fee} + {rate}({T(v+1)}) = {T(fee + rate*(v+1))}$, which is still at most ${M}$, so ${T(v)}$ is not the greatest number.' if v < n
                            else rf'Check: ${fee} + {rate}({T(v)}) = {T(fee + rate*v)}$, which is more than ${M}$.'))

for code, r in list(CUR.items()):
    m = re.search(r'A club must buy exactly \$(\d+)\$ items, choosing between .+? that cost \\\$(\d+) each and .+? that cost \\\$(\d+) each\. The club can spend at most \\\$(\d+)', r['promptText'])
    if not m or not need(code): continue
    Tn, c, p, M = map(int, m.groups()); n = (M - c * Tn) // (p - c)
    checks(code, lambda v: (rf'Check one more: with ${T(v+1)}$ of the \${p} items and ${T(Tn - v - 1)}$ of the \${c} items, the cost is ${T(p*(v+1) + c*(Tn-v-1))}$, still at most ${M}$.' if v < n
                            else rf'Check: ${T(v)}$ of the \${p} items and ${T(Tn - v)}$ of the \${c} items cost ${T(p*v + c*(Tn-v))}$, which is more than ${M}$.'))

for code, r in list(CUR.items()):
    m = re.search(r'equivalent to \$(-?\d+) < (-?\d*)x ([+-]) (\d+) < (-?\d+)\$', r['promptText'])
    if not m or not need(code): continue
    lo, a, b, hi = int(m.group(1)), m.group(2), int(m.group(4)) * (1 if m.group(3) == '+' else -1), int(m.group(5))
    a = 1 if a == '' else (-1 if a == '-' else int(a))
    l2, h2 = sorted([Fr(lo - b, a), Fr(hi - b, a)])
    step = rf'Subtract ${b}$ from all three parts: ${lo - b} < {a}x < {hi - b}$' if b >= 0 else rf'Add ${-b}$ to all three parts: ${lo - b} < {a}x < {hi - b}$'
    d = {}
    for L in need(code):
        ch = r['choice' + L]
        if 'or' in ch:
            d[L] = (None, rf'"$p < \ldots < q$" means the expression is between two numbers, so $x$ is between two bounds too: ${T(l2)} < x < {T(h2)}$, not "or".')
        else:
            d[L] = (None, rf'{step}. Then divide by ${a}$' + (', which reverses both symbols' if a < 0 else '') + rf': ${T(l2)} < x < {T(h2)}$.')
    F(code, d)

for code, r in list(CUR.items()):
    m = re.search(r'How many integers \$x\$ satisfy \$(-?\d+) < (-?\d*)x ([+-]) (\d+) \\leq (-?\d+)\$', r['promptText'])
    if not m or not need(code): continue
    lo, a, b, hi = int(m.group(1)), int(m.group(2) or 1), int(m.group(4)) * (1 if m.group(3) == '+' else -1), int(m.group(5))
    L1, H1 = Fr(lo - b, a), Fr(hi - b, a)
    import math
    first, last = math.floor(L1) + 1, math.floor(H1); cnt = last - first + 1
    checks(code, lambda v: rf'Solve: ${T(L1)} < x \leq {T(H1)}$. The integers are ${first}, {first+1}, \ldots, {last}$, which is ${cnt}$ integers, not ${T(v)}$.')

for code, r in list(CUR.items()):
    m = re.search(r'equation \$\\dfrac\{(\d+)\}\{x ([+-]) (\d+)\} = \\dfrac\{(\d+)\}\{(\d+)\}\$', r['promptText'])
    if not m or not need(code): continue
    a, h, p, q = int(m.group(1)), int(m.group(3)) * (1 if m.group(2) == '+' else -1), int(m.group(4)), int(m.group(5))
    den = Fr(a * q, p); xv = den - h
    hs = f'x + {h}' if h >= 0 else f'x - {-h}'
    def hint(v):
        if v == den + h: return rf'Cross-multiplying gives ${hs} = {T(den)}$. To isolate $x$, {"subtract" if h>=0 else "add"} ${abs(h)}$: $x = {T(xv)}$.'
        if v == Fr(a * p, q) - h: return rf'Cross-multiply each numerator by the other denominator: ${a} \cdot {q} = {p}({hs})$, so ${hs} = {T(den)}$.'
        if v == den: return rf'${T(den)}$ is the value of ${hs}$. Solve for $x$ itself: $x = {T(xv)}$.'
        return rf'Check: with $x = {T(v)}$, the left side is $\frac{{{a}}}{{{T(v + h)}}}$, which does not equal $\frac{{{p}}}{{{q}}}$. Cross-multiplying gives ${hs} = {T(den)}$.'
    checks(code, hint)

# Means of listed values
for code, r in list(CUR.items()):
    m = re.search(r'over \$(\d+)\$ (?:days|games|hours): \$([\d, ]+)\$\. What is the mean of the list\?', r['promptText']) or \
        re.search(r'in \$(\d+)\$ games: \$([\d, ]+)\$\. What is the mean of the list\?', r['promptText'])
    if not m or not need(code): continue
    vals = [int(v) for v in m.group(2).split(',')]; S = sum(vals); n = len(vals)
    checks(code, lambda v: rf'Check: a mean of ${T(v)}$ for ${n}$ values needs a sum of ${T(v*n)}$, but the values add to ${S}$. The mean is $\frac{{{S}}}{{{n}}} = {T(Fr(S, n))}$.')
for code, r in list(CUR.items()):
    m = re.search(r'A data set consists of the values \$([\d, ]+)\$\. What is the median of the data set\?', r['promptText'])
    if not m or not need(code): continue
    vals = sorted(int(v) for v in m.group(1).split(',')); n = len(vals)
    med = Fr(vals[n // 2]) if n % 2 else Fr(vals[n // 2 - 1] + vals[n // 2], 2)
    srt = ', '.join(map(str, vals))
    mid = rf'the middle value is ${T(med)}$' if n % 2 else rf'the two middle values are ${vals[n//2-1]}$ and ${vals[n//2]}$, so the median is their average, ${T(med)}$'
    checks(code, lambda v: rf'Put the values in order first: ${srt}$. With ${n}$ values, {mid}.')
for code, r in list(CUR.items()):
    m = re.search(r'The mean of \$(\d+)\$ numbers is \$(\d+)\$\. \$(\d+)\$ of the numbers are \$([\d, ]+)\$\. What is the remaining number\?', r['promptText'])
    if not m or not need(code): continue
    n, mean = int(m.group(1)), int(m.group(2)); vals = [int(v) for v in m.group(4).split(',')]
    checks(code, lambda v: rf'Check: with ${T(v)}$ the sum is ${T(sum(vals) + v)}$, but ${n}$ numbers with mean ${mean}$ must add to ${n * mean}$. The remaining number is ${n*mean} - {sum(vals)} = {n*mean - sum(vals)}$.')
for code, r in list(CUR.items()):
    m = re.search(r'The mean of a data set of \$(\d+)\$ values is \$(\d+)\$\. A new value of \$(\d+)\$ is added', r['promptText'])
    if not m or not need(code): continue
    n, mean, nv = map(int, m.groups())
    checks(code, lambda v: rf'The original sum is ${n}({mean}) = {n*mean}$. Adding ${nv}$ gives ${n*mean + nv}$, and $\frac{{{n*mean+nv}}}{{{n+1}}} = {T(Fr(n*mean+nv, n+1))}$, not ${T(v)}$.')
