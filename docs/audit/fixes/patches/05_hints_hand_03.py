# Batch 05-03: angles, one-variable equations, slopes, plans, compositions, inequalities.
import re
from fractions import Fraction as Fr
P = {}
W = 'Boilerplate hint replaced with an item-specific hint (slip-based distractor or a concrete check).'
F = lambda code, repl: fix(CUR, P, code, repl, W)
GEN = ('This value is too', 'Slope is the change', "The slope's sign", 'Dividing by a negative number reverses', 'Undo the constant term with the opposite operation.',
       'Set the two costs equal', 'Solve the system for both', 'The hypotenuse is not the sum', 'This is the square of the hypotenuse')
def need(code):
    r = CUR[code]; return [L for L in 'ABCD' if L != r['correctChoice'] and r['hint' + L].strip().startswith(GEN)]
def T(q):
    q = Fr(q)
    return str(q.numerator) if q.denominator == 1 else ('-' if q < 0 else '') + rf'\frac{{{abs(q.numerator)}}}{{{q.denominator}}}'
def num(s):
    s = s.strip().strip('$').replace('{,}', '').replace('^\\circ', '')
    m = re.fullmatch(r'(-?)\\frac\{(\d+)\}\{(\d+)\}', s)
    return Fr(int(m.group(2)), int(m.group(3))) * (-1 if m.group(1) else 1) if m else Fr(s)
def checks(code, fn):
    d = {L: (None, fn(num(CUR[code]['choice' + L]))) for L in need(code)}
    if d: F(code, d)
def lin_expr(s):
    m = re.fullmatch(r'\s*(-?\d*)x\s*([+-])\s*(\d+)\s*', s)
    a = m.group(1); a = 1 if a == '' else (-1 if a == '-' else int(a))
    return a, int(m.group(3)) * (1 if m.group(2) == '+' else -1)
def ev(a, b, v): return a * v + b

# Angle pairs on parallel lines
for code, r in list(CUR.items()):
    m = re.search(r'Two (same-side interior|alternate interior) angles .* measures \$\(([^)]*)\)\^\\circ\$ and \$\(([^)]*)\)\^\\circ\$', r['promptText'])
    if not m or not need(code): continue
    a1, b1 = lin_expr(m.group(2)); a2, b2 = lin_expr(m.group(3))
    if m.group(1).startswith('same'):
        checks(code, lambda v: rf'Check: with $x = {T(v)}$, the angles are ${T(ev(a1,b1,v))}^\circ$ and ${T(ev(a2,b2,v))}^\circ$, which add to ${T(ev(a1,b1,v)+ev(a2,b2,v))}^\circ$. Same-side interior angles must add to $180^\circ$.')
    else:
        checks(code, lambda v: rf'Check: with $x = {T(v)}$, the angles are ${T(ev(a1,b1,v))}^\circ$ and ${T(ev(a2,b2,v))}^\circ$. Alternate interior angles must be equal, so set $({m.group(2)}) = ({m.group(3)})$.')

# Isosceles triangle base angle
for code, r in list(CUR.items()):
    m = re.search(r'isosceles triangle \$ABC\$, \$AB = AC\$ and the measure of angle \$A\$ is \$(\d+)\^\\circ\$', r['promptText'])
    if not m or not need(code): continue
    A = int(m.group(1))
    checks(code, lambda v: rf'Since $AB = AC$, angles $B$ and $C$ are equal. With $B = C = {T(v)}^\circ$, the angles add to ${A} + 2({T(v)}) = {T(A + 2*v)}^\circ$, not $180^\circ$.')

# Similar triangles
for code, r in list(CUR.items()):
    m = re.search(r'If \$AB = (\d+)\$, \$BC = (\d+)\$, and \$DE = (\d+)\$, what is the length of \$EF\$', r['promptText'])
    if not m or not need(code): continue
    AB, BC, DE = map(int, m.groups()); k = Fr(DE, AB)
    checks(code, lambda v: rf'The scale factor is $\frac{{DE}}{{AB}} = \frac{{{DE}}}{{{AB}}} = {T(k)}$. With $EF = {T(v)}$, $\frac{{EF}}{{BC}} = \frac{{{T(v)}}}{{{BC}}} = {T(v/BC)}$, which does not match.')

# Regular polygons
for code, n, nm in [('M-LAT-056', 9, 'nonagon'), ('M-LAT-057', 12, '12-sided polygon')]:
    s = (n - 2) * 180
    F(code, {need(code)[0]: (str(s), rf'${s}$ is the sum of all the interior angles, $({n} - 2) \cdot 180$. Divide by the ${n}$ angles: ${s} \div {n} = {s // n}$.'),
             need(code)[1]: (T(Fr((n - 1) * 180, n)), rf'The angle sum is $(n - 2) \cdot 180$, not $(n - 1) \cdot 180$: $\frac{{({n} - 2)(180)}}{{{n}}} = {s // n}$.')})
F('M-LAT-073', {'B': ('98', r'$98^\circ$ is $180^\circ - 82^\circ$, which leaves out angle $ABC$. Angle $ABC = 37^\circ$ (alternate interior with angle $PAB$), so angle $BAC = 180 - 37 - 82 = 61$.'),
                'C': ('143', r'$143^\circ$ is $180^\circ - 37^\circ$, which leaves out angle $ACB = 82^\circ$. Subtract both: $180 - 37 - 82 = 61$.')})
F('M-LAT-079', {'B': ('62', r'$62^\circ$ is angle $ACB = 180^\circ - 118^\circ$, which also equals angle $ABC$. Then angle $BAC = 180 - 2(62) = 56$.'),
                'C': ('118', r'$118^\circ$ is the exterior angle $ACD$ itself. First find angle $ACB = 180 - 118 = 62$, then $BAC = 180 - 2(62) = 56$.')})
F('M-LAT-084', {'B': (r'\frac{80}{7}', r'This scales by the ratio of the areas, $\frac{16}{49}$. Lengths scale by the square root of that ratio: $\sqrt{\frac{16}{49}} = \frac{4}{7}$, so $ST = 35 \cdot \frac{4}{7}$.'),
                'C': (None, r'Check: if $ST = 24$, the side ratio is $\frac{24}{35}$, and its square, $\frac{576}{1225}$, does not equal the area ratio $\frac{16}{49}$.')})

# One-variable linear equations: substitution checks
for code, r in list(CUR.items()):
    if not code.startswith('M-LEIOV') or not need(code): continue
    m = re.search(r'\$([^$=]+) = ([^$=]+)\$', r['promptText'])
    if not m or 'c' in m.group(0) or 'k' in m.group(0): continue
    try:
        import sympy as sp
        X = sp.Symbol('x')
        cv = lambda t: sp.sympify(re.sub(r'(\d)\s*(x|\()', r'\1*\2', t.replace('\\frac{x}{', '(x)/(').replace('}', ')')), locals={'x': X})
        Lx, Rx = cv(m.group(1)), cv(m.group(2))
    except Exception:
        continue
    checks(code, lambda v, Lx=Lx, Rx=Rx, m=m: rf'Check: with $x = {T(v)}$, the left side ${m.group(1).strip()}$ is ${T(Fr(str(Lx.subs(X, sp.Rational(v.numerator, v.denominator)))))}$ and the right side is ${T(Fr(str(Rx.subs(X, sp.Rational(v.numerator, v.denominator)))))}$, so they are not equal.')

# Linear growth word problems
for code, r in list(CUR.items()):
    p = r['promptText']; m = None
    for pat in [r'has (\d+) members and gains (\d+) new members each month\. After how many months will the club have (\d+)',
                r'setup fee of \\\$(\d+) plus \\\$(\d+) per month\. A customer has paid \\\$(\d+)',
                r'contains (\d+) liters of water\. Water is added at a rate of (\d+) liters per minute\. After how many minutes will the tank contain (\d+)',
                r'has \\\$(\d+) in savings and adds \\\$(\d+) each week\. After how many weeks will she have \\\$(\d+)']:
        m = re.search(pat, p)
        if m: break
    if not m or not need(code): continue
    s0, rate, tot = map(int, m.groups())
    checks(code, lambda v: rf'Check: ${s0} + {rate}({T(v)}) = {T(s0 + rate*v)}$, not ${tot}$. Subtract the starting amount first: $\frac{{{tot} - {s0}}}{{{rate}}} = {T(Fr(tot - s0, rate))}$.')

F('M-LEIOV-268', {L: c for L, c in zip(need('M-LEIOV-268'), [
    ('49', r'$49$ is the value of $7x + 7$. Notice $28x + 28 = 4(7x + 7)$, so multiply by $4$.'),
    ('6', r'$6$ is the value of $x$. The question asks for $28x + 28 = 28(6) + 28$.'),
    ('168', r'$168$ is $28 \cdot 6$; the $+28$ is missing. $28x + 28 = 4(7x + 7) = 4(49) = 196$.')])})
for code, a, h, k, sg in [('M-LEIOV-269', 6, -6, -5, 1), ('M-LEIOV-271', 5, -6, -6, 1), ('M-LEIOV-273', 4, 8, 7, 1), ('M-LEIOV-274', 8, -6, -8, 1)]:
    c = a * h + k
    cands = [(str(a * h - k), rf'Distributing gives ${a}x {"+" if a*h>=0 else "-"} {abs(a*h)}$; then the ${k:+d}$ is added as is, not with its sign flipped. So $c = {a*h} {"+" if k>=0 else "-"} {abs(k)} = {c}$.'),
             (str(a * h), rf'${a*h}$ is ${a}({h})$ alone. Include the constant ${k:+d}$ too: $c = {a*h} {"+" if k>=0 else "-"} {abs(k)} = {c}$.'),
             (str(h + k), rf'Distribute ${a}$ to both terms in the parentheses: ${a}({h}) = {a*h}$, then $c = {a*h} {"+" if k>=0 else "-"} {abs(k)} = {c}$.')]
    ex = {CUR[code]['choice' + L].strip('$') for L in 'ABCD' if L not in need(code)}
    cands = [x for x in cands if x[0] not in ex]
    F(code, {L: x for L, x in zip(need(code), cands)})

# Point (n, k) on a line
for code, r in list(CUR.items()):
    m = re.search(r'the point \$\((-?\d+), k\)\$ lies on the line \$([^$]+)\$', r['promptText'])
    if not m or not need(code): continue
    xv = int(m.group(1)); eq = m.group(2)
    checks(code, lambda v: rf'Check: substitute $({xv}, {T(v)})$ into ${eq}$; the two sides are not equal. Substitute $x = {xv}$ first, then solve for $k$.')

# Slope from two points
for code, r in list(CUR.items()):
    m = re.search(r'passes through the points \$\((-?\d+), (-?\d+)\)\$ and \$\((-?\d+), (-?\d+)\)\$\. What is the slope of the line\?', r['promptText'])
    if not m or not need(code): continue
    x1, y1, x2, y2 = map(int, m.groups()); s = Fr(y2 - y1, x2 - x1)
    def sh(v):
        if s != 0 and v == 1 / s: return rf'This is $\frac{{\Delta x}}{{\Delta y}}$. Slope is the change in $y$ over the change in $x$: $\frac{{{y2} - ({y1})}}{{{x2} - ({x1})}} = {T(s)}$.'
        if v == -s: return rf'Check the sign: $\frac{{{y2} - ({y1})}}{{{x2} - ({x1})}} = \frac{{{y2-y1}}}{{{x2-x1}}} = {T(s)}$.'
        return rf'The slope is $\frac{{\Delta y}}{{\Delta x}} = \frac{{{y2} - ({y1})}}{{{x2} - ({x1})}} = \frac{{{y2-y1}}}{{{x2-x1}}} = {T(s)}$, not ${T(v)}$.'
    checks(code, sh)

# Two plans: equal cost
for code, r in list(CUR.items()):
    m = re.search(r'Plan A costs \\\$(\d+) plus \\\$(\d+) per visit\. Plan B costs \\\$(\d+) plus \\\$(\d+) per visit', r['promptText'])
    if not m or not need(code): continue
    fa, ra, fb, rb = map(int, m.groups())
    checks(code, lambda v: rf'Check: at ${T(v)}$ visits, Plan A costs ${fa} + {ra}({T(v)}) = {T(fa + ra*v)}$ and Plan B costs ${fb} + {rb}({T(v)}) = {T(fb + rb*v)}$, which are not equal.')

# f(f(n)) compositions
for code, a, b, n in [('M-LF-270', -5, 7, -4), ('M-LF-272', -4, 3, -3), ('M-LF-274', -1, -6, 4), ('M-LF-276', 2, -4, -2)]:
    f1 = a * n + b; f2 = a * f1 + b
    cands = [(str(a * f1), rf'In the second step the constant is missing: $f({f1}) = {a}({f1}) {"+" if b>=0 else "-"} {abs(b)} = {f2}$.'),
             (str(f1), rf'${f1}$ is $f({n})$. Use it as the input of $f$ again: $f({f1}) = {f2}$.'),
             (str(a * (a * n) + b), rf'In the first step the constant is missing: $f({n}) = {a}({n}) {"+" if b>=0 else "-"} {abs(b)} = {f1}$, and then $f({f1}) = {f2}$.'),
             (str(-a * f1 + b), rf'Check the sign in the second step: $f({f1}) = {a}({f1}) {"+" if b>=0 else "-"} {abs(b)} = {f2}$.')]
    ex = {CUR[code]['choice' + L].strip('$') for L in 'ABCD' if L not in need(code)}
    seen = set(); cc = []
    for x in cands:
        if x[0] not in ex and x[0] not in seen and x[0] != str(f2): cc.append(x); seen.add(x[0])
    F(code, {L: x for L, x in zip(need(code), cc)})
F('M-LF-278', {'A': ('4', r'$4$ is $a - b$. With $a = -1$ and $b = -5$, $a + b = -6$ (which is also $f(1)$).'),
               'B': ('-5', r'$-5$ is $b$ alone. The slope is $a = \frac{-8 - (-6)}{3 - 1} = -1$, so $a + b = -6$.'),
               'C': ('-1', r'$-1$ is $a$ alone. Then $b = -6 - (-1)(1) = -5$, so $a + b = -6$.')})
F('M-LF-284', {'B': ('5', r'$5$ is $b = f(0)$ alone. The slope is $a = \frac{-7 - 5}{4 - 0} = -3$, so $a + b = 2$.'),
               'C': ('-3', r'$-3$ is $a$ alone. Add $b = f(0) = 5$: $a + b = 2$.')})

# Linear inequalities ax + b (op) c
OPS = {'<': '>', '>': '<', '\\leq': '\\geq', '\\geq': '\\leq'}
for code, r in list(CUR.items()):
    m = re.search(r'equivalent to \$(-?\d*)x ([+-]) (\d+) (<|>|\\leq|\\geq) (-?\d+)\$', r['promptText'])
    if not m or not need(code): continue
    a = m.group(1); a = 1 if a == '' else (-1 if a == '-' else int(a)); b = int(m.group(3)) * (1 if m.group(2) == '+' else -1)
    op, c = m.group(4), int(m.group(5)); bound = Fr(c - b, a); fop = OPS[op] if a < 0 else op
    def hh(L):
        ch = CUR[code]['choice' + L].strip('$')
        mm = re.fullmatch(r'x\s*(<|>|\\leq|\\geq)\s*(.+)', ch)
        cop, cb = mm.group(1), num(mm.group(2))
        step = rf'${a}x {op} {c} {"-" if b>=0 else "+"} {abs(b)} = {c-b}$'
        if cb == bound and cop != fop:
            return (None, rf'{step}. Dividing by ${a}$ ' + ('reverses' if a < 0 else 'does not reverse') + rf' the inequality symbol, so $x {fop} {T(bound)}$.')
        return (None, rf'Undo the constant first: {step}. Then divide by ${a}$' + (' and reverse the symbol' if a < 0 else '') + rf': $x {fop} {T(bound)}$, not $x {cop} {T(cb)}$.')
    F(code, {L: hh(L) for L in need(code)})
