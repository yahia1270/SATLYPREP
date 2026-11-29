# Batch 05-02: linear-function / line families. Each '?' distractor gets either a slip-based
# replacement value or a concrete substitution check, computed from the item's own numbers.
import re
from fractions import Fraction as Fr
P = {}
W = 'Boilerplate hint replaced with an item-specific hint (slip-based distractor or a concrete check).'
F = lambda code, repl: fix(CUR, P, code, repl, W)
gen = lambda r, L: r['hint' + L].strip().startswith(('This value is too', 'Find the rate of change from the two', 'Slope is the change', "The slope's sign"))
def need(code):
    r = CUR[code]; return [L for L in 'ABCD' if L != r['correctChoice'] and gen(r, L)]
def T(q):
    q = Fr(q)
    if q.denominator == 1: return str(q.numerator)
    return ('-' if q < 0 else '') + rf'\frac{{{abs(q.numerator)}}}{{{q.denominator}}}'
def fm(a, b):
    return f'{a} - {b}' if b >= 0 else f'{a} + {-b}'
def lin(m, b):
    ms = '' if m == 1 else ('-' if m == -1 else T(m))
    bs = '' if b == 0 else (f' + {T(b)}' if b > 0 else f' - {T(-b)}')
    return f'y = {ms}x{bs}'
def fill(code, cands):
    r = CUR[code]; ns = need(code)
    existing = {r['choice' + L].strip('$') for L in 'ABCD' if L not in ns}
    out = {}
    for c in cands:
        if len(out) == len(ns): break
        if c[0] in existing or c[0] in [o[0] for o in out.values()]: continue
        out[ns[len(out)]] = c
    assert len(out) == len(ns), (code, cands)
    F(code, out)

# Line through two points
for code, r in list(CUR.items()):
    m_ = re.search(r'passes through the points \$\((-?\d+), (-?\d+)\)\$ and \$\((-?\d+), (-?\d+)\)\$\. Which equation represents the line\?', r['promptText'])
    if not m_ or not need(code): continue
    x1, y1, x2, y2 = map(int, m_.groups()); m = Fr(y2 - y1, x2 - x1); b = y1 - m * x1
    fill(code, [(lin(-m, b), rf'The slope has the wrong sign. As $x$ goes from ${x1}$ to ${x2}$, $y$ goes from ${y1}$ to ${y2}$, so the slope is $\frac{{{fm(y2, y1)}}}{{{fm(x2, x1)}}} = {T(m)}$.'),
                (lin(1 / m, b), rf'This slope is $\frac{{\Delta x}}{{\Delta y}}$. Slope is the change in $y$ over the change in $x$: $\frac{{{y2-y1}}}{{{x2-x1}}} = {T(m)}$.'),
                (lin(m, y1), rf'${y1}$ is the $y$-value at $x = {x1}$, not at $x = 0$. Use $b = {y1} - ({T(m)})({x1}) = {T(b)}$.'),
                (lin(m, y2), rf'${y2}$ is the $y$-value at $x = {x2}$, not at $x = 0$. Use $b = {y2} - ({T(m)})({x2}) = {T(b)}$.')])

# f(x) = ax + b, value at n
for code, r in list(CUR.items()):
    m_ = re.search(r'f\(x\) = (-?\d*)x ([+-]) (\d+)\$\. What is the value of \$f\((-?\d+)\)\$', r['promptText'])
    if not m_ or not need(code) or r['questionType'] != 'multiple_choice': continue
    a = m_.group(1); a = 1 if a == '' else (-1 if a == '-' else int(a)); b = int(m_.group(3)) * (1 if m_.group(2) == '+' else -1); n = int(m_.group(4))
    v = a * n + b; ax = f'{a}' if a not in (1, -1) else ('' if a == 1 else '-')
    fill(code, [(str(a * n), rf'${a*n}$ is ${a}({n})$ only. Add the constant term too: $f({n}) = {a}({n}) {"+" if b>=0 else "-"} {abs(b)} = {v}$.'),
                (str(-a * n + b), rf'Check the sign of the product: ${a}({n}) = {a*n}$, so $f({n}) = {a*n} {"+" if b>=0 else "-"} {abs(b)} = {v}$.'),
                (str(a + n + b), rf'This adds ${a}$, ${n}$ and ${b}$. The term ${ax}x$ means ${a}$ times the input: ${a}({n}) = {a*n}$.'),
                (str(a * (n + b)), rf'This multiplies ${a}$ by $({n} {"+" if b>=0 else "-"} {abs(b)})$. Multiply first, then add the constant: ${a*n} {"+" if b>=0 else "-"} {abs(b)} = {v}$.')])

# f(x) = ax + b; for what x is f(x) = v
for code, r in list(CUR.items()):
    m_ = re.search(r'f\(x\) = (-?\d*)x ([+-]) (\d+)\$\. For what value of \$x\$ is \$f\(x\) = (-?\d+)\$', r['promptText'])
    if not m_ or not need(code): continue
    a = m_.group(1); a = 1 if a == '' else (-1 if a == '-' else int(a)); b = int(m_.group(3)) * (1 if m_.group(2) == '+' else -1); v = int(m_.group(4))
    xs = Fr(v - b, a)
    fill(code, [(T(Fr(v + b, a)), rf'Undo the constant with the opposite operation: ${a}x = {v} {"-" if b>=0 else "+"} {abs(b)} = {v-b}$, so $x = {T(xs)}$.'),
                (T(Fr(v, a)), rf'${T(Fr(v,a))}$ is ${v} \div {a}$, which skips subtracting ${b}$ first. Check: $f({T(Fr(v,a))}) \ne {v}$.'),
                (str(a * v + b), rf'${a*v+b}$ is $f({v})$. The question gives the output, ${v}$, and asks for the input $x$.'),
                (T(Fr(v - b)), rf'${v-b}$ is ${a}x$. Divide by ${a}$ to get $x = {T(xs)}$.')])

# f(x+p) - f(x-q) for linear f
for code, r in list(CUR.items()):
    m_ = re.search(r'f\(x\) = (-?\d*)x ([+-]) (\d+)\$, what is the value of \$f\(x \+ (\d+)\) - f\(x - (\d+)\)\$', r['promptText'])
    if not m_ or not need(code): continue
    a = m_.group(1); a = 1 if a == '' else (-1 if a == '-' else int(a)); p, q = int(m_.group(4)), int(m_.group(5))
    v = a * (p + q)
    fill(code, [(str(a * (p - q)), rf'$f(x - {q})$ has input $x - {q}$, so the inputs differ by ${p} - (-{q}) = {p+q}$, not ${p} - {q}$. The difference is ${a}({p+q}) = {v}$.'),
                (str(p + q), rf'The inputs differ by ${p+q}$, but each unit of input changes $f$ by the slope ${a}$: ${a}({p+q}) = {v}$.'),
                (str(-v), rf'Check the order: $f(x + {p}) - f(x - {q}) = {a}(x + {p}) - ({a})(x - {q}) = {v}$.'),
                (str(a * p), rf'${a*p}$ is ${a}({p})$, which ignores the $-{q}$ in the second input. The constant terms cancel, leaving ${a}({p} + {q}) = {v}$.')])

# Linear function / model from two given values: concrete checks
def two_point_check(code, pts, target_x=None, find_x_for=None):
    (xa, ya), (xb, yb) = pts[:2]; m = Fr(yb - ya, xb - xa); c0 = ya - m * xa
    r = CUR[code]; d = {}
    for L in need(code):
        try: v = Fr(r['choice' + L].strip('$').replace('\\frac{', '').replace('}{', '/').replace('}', '').replace('{,}', ''))
        except Exception: return
        if target_x is not None:
            rate = (v - ya) / (target_x - xa)
            d[L] = (None, rf'Check the rate: from $({xa}, {ya})$ to $({target_x}, {T(v)})$ the change is $\frac{{{T(v - ya)}}}{{{target_x - xa}}} = {T(rate)}$ per unit, but the given values change at $\frac{{{yb - ya}}}{{{xb - xa}}} = {T(m)}$ per unit.')
        else:
            out = m * v + c0
            d[L] = (None, rf'Check: the rate is $\frac{{{yb - ya}}}{{{xb - xa}}} = {T(m)}$, so at $x = {T(v)}$ the value is ${T(ya)} + ({T(m)})({T(v - xa)}) = {T(out)}$, not ${find_x_for}$.')
    F(code, d)

for code, r in list(CUR.items()):
    if r['subjectSlug'] != 'math' or r['questionType'] != 'multiple_choice' or not need(code): continue
    p = r['promptText']
    pts = [(int(a), int(b)) for a, b in re.findall(r'[fgh]\((-?\d+)\) = (-?\d+)', p)]
    m1 = re.search(r'What is (?:the value of )?\$[fgh]\((-?\d+)\)\$', p)
    if len(pts) >= 2 and m1 and not re.search(r'f\(x\) =', p):
        two_point_check(code, pts, target_x=int(m1.group(1))); continue
    m2 = re.search(r'f\(4\) = k', p)
    if len(pts) >= 2 and m2:
        two_point_check(code, pts, target_x=4); continue
    m3 = re.search(r'when \$x = (\d+)\$, \$h\(x\) = (-?\d+)\$; when \$x = (\d+)\$, \$h\(x\) = (-?\d+)\$.*What is \$h\((\d+)\)\$', p)
    if m3:
        a1, b1, a2, b2, t = map(int, m3.groups()); two_point_check(code, [(a1, b1), (a2, b2)], target_x=t); continue
    m4 = re.search(r'recorded as \$(-?\d+)\$ at \$(\d+)\$ minutes, \$(-?\d+)\$ at \$(\d+)\$ minutes.*after \$(\d+)\$ minutes', p)
    if m4:
        b1, a1, b2, a2, t = map(int, m4.groups()); two_point_check(code, [(a1, b1), (a2, b2)], target_x=t); continue
    m5 = re.search(r'altitude is (\d+) meters at (\d+) minutes, (\d+) meters at (\d+) minutes.*after (\d+) minutes', p)
    if m5:
        b1, a1, b2, a2, t = map(int, m5.groups()); two_point_check(code, [(a1, b1), (a2, b2)], target_x=t); continue
    m6 = re.search(r'For what value of \$x\$ does \$f\(x\) = (-?\d+)\$', p)
    if len(pts) >= 2 and m6:
        two_point_check(code, pts, find_x_for=m6.group(1)); continue
    m7 = re.search(r'R\((\d+)\) = (\d+)\$ and \$R\((\d+)\) = (\d+)\$\. After how many hours will the remaining fuel be (\d+) liters', p)
    if m7:
        a1, b1, a2, b2, t = map(int, m7.groups()); two_point_check(code, [(a1, b1), (a2, b2)], find_x_for=str(t)); continue

# ax + by = c with x given: substitution checks
for code, r in list(CUR.items()):
    m_ = re.search(r'The equation \$(\d+)x \+ (\d+)y = (\d+)\$ represents .* If \$x = (\d+)\$, what is the value of \$y\$\?', r['promptText'])
    if not m_ or not need(code): continue
    a, b, c, xv = map(int, m_.groups()); d = {}
    for L in need(code):
        yv = int(r['choice' + L].strip('$'))
        d[L] = (None, rf'Check: ${a}({xv}) + {b}({yv}) = {a*xv + b*yv}$, not ${c}$. Substitute $x = {xv}$ first: ${b}y = {c} - {a*xv} = {c - a*xv}$.')
    F(code, d)

# Parallel / perpendicular line through a point: y-intercept
for code, r in list(CUR.items()):
    m_ = re.search(r'Line \$k\$ is (parallel|perpendicular) to the line \$(-?\d*)x ([+-]) (\d*)y = (-?\d+)\$ and passes through the point \$\((-?\d+), (-?\d+)\)\$', r['promptText'])
    if not m_ or not need(code): continue
    kind = m_.group(1); A = m_.group(2); A = 1 if A == '' else (-1 if A == '-' else int(A))
    Bc = m_.group(4); Bc = 1 if Bc == '' else int(Bc); Bc *= (1 if m_.group(3) == '+' else -1)
    px, py = int(m_.group(6)), int(m_.group(7))
    s0 = Fr(-A, Bc); s = s0 if kind == 'parallel' else -1 / s0
    b = py - s * px
    bi = lambda sl: py - sl * px
    if kind == 'parallel':
        cands = [(T(bi(-s0)), rf'The slope of ${A}x {m_.group(3)} {abs(Bc) if abs(Bc)!=1 else ""}y = {m_.group(5)}$ is $-\frac{{A}}{{B}} = {T(s0)}$; check its sign. Then $b = {py} - ({T(s0)})({px}) = {T(b)}$.'),
                 (T(bi(1 / s0)), rf'Parallel lines have equal slopes, ${T(s0)}$, not reciprocal slopes. Then $b = {py} - ({T(s0)})({px}) = {T(b)}$.'),
                 (T(Fr(int(m_.group(5)), Bc)), rf'${T(Fr(int(m_.group(5)), Bc))}$ is the $y$-intercept of the given line. Line $k$ passes through $({px}, {py})$, so $b = {py} - ({T(s0)})({px}) = {T(b)}$.'),
                 (T(py + s * px), rf'Check the sign when solving for $b$: ${py} = ({T(s)})({px}) + b$, so $b = {T(b)}$.')]
    else:
        cands = [(T(bi(s0)), rf'Perpendicular lines have slopes that are negative reciprocals. The given slope is ${T(s0)}$, so line $k$ has slope ${T(s)}$, not ${T(s0)}$.'),
                 (T(bi(1 / s0)), rf'Take the negative reciprocal of ${T(s0)}$: the slope is ${T(s)}$. The reciprocal alone gives the wrong sign.'),
                 (T(bi(-s0)), rf'The perpendicular slope is the negative reciprocal, ${T(s)}$, not just the opposite, ${T(-s0)}$.'),
                 (T(py + s * px), rf'Check the sign when solving for $b$: ${py} = ({T(s)})({px}) + b$, so $b = {T(b)}$.')]
    fill(code, cands)

# Triangle formed with the axes
for code, r in list(CUR.items()):
    m_ = re.search(r'graph of \$(\d+)x \+ (\d+)y = (\d+)\$ in the \$xy\$-plane, together with the \$x\$-axis and the \$y\$-axis, forms a triangle', r['promptText'])
    if not m_ or not need(code): continue
    a, b, c = map(int, m_.groups()); xi, yi = Fr(c, a), Fr(c, b); area = xi * yi / 2
    fill(code, [(T(xi * yi), rf"${T(xi*yi)}$ is ${T(xi)} \cdot {T(yi)}$, the product of the intercepts. A triangle's area is half of that: $\frac{{1}}{{2}}({T(xi)})({T(yi)}) = {T(area)}$."),
                (T(xi + yi), rf'${T(xi+yi)}$ adds the intercepts. The legs are ${T(xi)}$ and ${T(yi)}$, and the area is $\frac{{1}}{{2}}({T(xi)})({T(yi)}) = {T(area)}$.'),
                (str(c), rf'${c}$ is the constant in the equation. Find the intercepts, $x = {T(xi)}$ and $y = {T(yi)}$, then take half their product.'),
                (T(Fr(c, a + b)), rf'This divides ${c}$ by ${a} + {b}$. Find each intercept separately: $x = \frac{{{c}}}{{{a}}} = {T(xi)}$ and $y = \frac{{{c}}}{{{b}}} = {T(yi)}$.')])

F('M-LEITV-242', {'B': (r'-\frac{7}{3}', r'This is the reciprocal of the slope. Solve for $y$: $y = -\frac{3}{7}x - \frac{15}{7}$, so the slope is $-\frac{3}{7}$.'),
                  'C': (r'-\frac{15}{7}', r'$-\frac{15}{7}$ is the $y$-intercept. The slope is the coefficient of $x$ after solving for $y$: $-\frac{3}{7}$.')})
F('M-LEITV-248', {'B': (r'-\frac{10}{3}', r'$-\frac{10}{3}$ is the $y$-intercept (set $x = 0$). For the $x$-intercept, set $y = 0$: $8x = 20$, so $x = \frac{5}{2}$.'),
                  'C': (r'\frac{10}{3}', r'This divides $20$ by $6$, the $y$-coefficient. Set $y = 0$: $8x = 20$, so $x = \frac{5}{2}$.')})
F('M-LF-063', {'C': ('11', r'The slope is $\frac{0 - 6}{3 - 0} = -2$, so $f(x) = -2x + 6$ and $f(-2) = -2(-2) + 6 = 10$; $11$ does not fit this rate.'),
               'D': ('6', r'$6$ is the $y$-intercept, $f(0)$. The question asks for $f(-2)$: $-2(-2) + 6 = 10$.')})
F('M-LF-100', {'B': ('1', r'The slope is $\frac{8 - (-2)}{8 - (-2)} = 1$, so $f(x) = x$ and $f(3) = 3$. A value of $1$ would need a different rate.'),
               'C': ('8', r'$8$ is $f(8)$. The function is $f(x) = x$, so $f(3) = 3$.')})
F('M-LF-098', {'C': ('15', r'$15$ is the number of liters used between $t = 2$ and $t = 5$. The fuel drops $5$ liters per hour, so $90 - 5(t - 2) = 45$ gives $t = 11$.'),
               'D': ('9', r'$9$ hours is how long it takes to use $45$ liters, counted from $t = 2$. Add the starting $2$ hours: $t = 11$.')})
