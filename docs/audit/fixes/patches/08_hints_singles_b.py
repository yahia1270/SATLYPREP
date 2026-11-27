# Batch 08b: the rest of the single boilerplate hints.
import re
from fractions import Fraction as Fr
import sympy as sp
P = {}
SKIPPED = []
W = 'Remaining boilerplate hint replaced: distractor now comes from a named slip (or gets a concrete check).'
def L_of(code):
    ls = [L for L in 'ABCD' if CUR[code]['hint' + L].startswith('This value is too')]
    return ls[0] if ls else None
def ex(code): return {CUR[code]['choice' + L].strip('$') for L in 'ABCD'}
def R(code, cands):
    L = L_of(code)
    if not L: return
    for v, h in cands:
        if v is None or v not in ex(code):
            fix(CUR, P, code, {L: (v, h)}, W); return
    SKIPPED.append(code)
def T(q):
    q = Fr(q); return str(q.numerator) if q.denominator == 1 else ('-' if q < 0 else '') + rf'\frac{{{abs(q.numerator)}}}{{{q.denominator}}}'
def cur(code): return CUR[code]['choice' + L_of(code)].strip('$') if L_of(code) else None

R('M-LAT-035', [('135', r'$135^\circ$ is $180^\circ - 45^\circ$, the supplement of angle $P$. The exterior angle $PRS$ equals $P + Q = 45 + 36 = 81$.')])
R('M-LAT-036', [('120', r'$120^\circ$ is $180^\circ - 60^\circ$, the supplement of angle $P$. The exterior angle $PRS$ equals $P + Q = 60 + 56 = 116$.')])
R('M-LAT-058', [('144', r'This uses $(n - 1) \cdot 180$ for the angle sum. The sum is $(5 - 2) \cdot 180 = 540$, so each angle is $\frac{540}{5} = 108$.')])
R('M-LEIOV-275', [(None, r'Check: with $k = -4$, the $x$-coefficient on the left is $k + 6 = 2$, not $3$, so the equation has exactly one solution. No solution needs $k + 6 = 3$.')])
R('M-LEIOV-286', [('330', r'This multiplies by $1.2$ instead of dividing. Undo the steps in reverse: $275 + 13 = 288$, then $288 \div 1.2 = 240$.')])
R('M-LEITV-245', [(r'-\frac{3}{13}', r'This is the reciprocal. Set $y = 0$: $3x = -13$, so $x = -\frac{13}{3}$.')])
R('M-LF-269', [(None, r'Check: $f(1) = 1 - 8 = -7$, and then $f(-7) = -7 - 8 = -15$. A result of $-17$ would need $f(1) = -9$.')])
R('M-LF-279', [('-1', r'$-1$ is $a - b$. With $a = -6$ and $b = -5$, the question asks for $b - a = -5 - (-6) = 1$.')])
R('M-PCT-018', [(r'\$75', r'This adds $25$ dollars. A $25\%$ increase is $0.25 \times 50 = 12.50$ dollars, so the new price is $\$62.50$.')])
R('M-PCT-022', [(r'85\%', r'$\frac{170}{200} = 85\%$ is the new value as a percent of the old one. The decrease is $100\% - 85\% = 15\%$.')])
R('M-PCT-024', [(r'160\%', r'$\frac{32}{20} = 160\%$ is the new value as a percent of the old one. The increase is $160\% - 100\% = 60\%$.')])
R('M-PCT-050', [('24', r'$24$ is $40\%$ of $60$, the right side. Solve $0.30x = 24$: $x = 80$.')])
R('M-PCT-052', [('30', r'$30$ is $25\%$ of $120$, the right side. Solve $0.75x = 30$: $x = 40$.')])
for code, a, b in [('M-PCT-055', 45, 150), ('M-PCT-057', 54, 72), ('M-PCT-060', 6, 40), ('M-PCT-062', 12, 80)]:
    R(code, [(f'{float(Fr(100*b, a)):.4g}\\%', rf'This is $\frac{{{b}}}{{{a}}}$, the ratio upside down. Use $\frac{{\text{{part}}}}{{\text{{whole}}}} = \frac{{{a}}}{{{b}}} = {float(Fr(100*a, b)):g}\%$.'),
             (f'{float(Fr(100*(b-a), b)):g}\\%', rf'This is the percent that is not ${a}$: $\frac{{{b - a}}}{{{b}}}$. The question asks what percent ${a}$ is: $\frac{{{a}}}{{{b}}} = {float(Fr(100*a, b)):g}\%$.'),
             (None, rf'Use $\frac{{\text{{part}}}}{{\text{{whole}}}} = \frac{{{a}}}{{{b}}} = {float(Fr(100*a, b)):g}\%$.')])

# Probability tables
def table(code):
    pr = CUR[code]['promptText']
    hdr = re.search(r'\\text\{\} & \\text\{([^}]*)\} & \\text\{([^}]*)\} & \\text\{Total\}', pr)
    rows = re.findall(r'\\text\{([^}]*)\} & (\d+) & (\d+) & (\d+) \\\\', pr)
    cols = [hdr.group(1), hdr.group(2)]
    data = {r[0]: [int(r[1]), int(r[2]), int(r[3])] for r in rows}
    return cols, data
for code in ['M-PRB-003', 'M-PRB-004', 'M-PRB-005', 'M-PRB-013', 'M-PRB-019', 'M-PRB-020', 'M-PRB-024', 'M-PRB-025']:
    cols, data = table(code); pr = CUR[code]['promptText']; G = data['Total'][2]
    m = re.search(r'in the group "([^"]+)" and answered "([^"]+)"', pr)
    fr = lambda a, b: T(Fr(a, b))
    if m:
        g, a = m.groups(); j = cols.index(a); cell = data[g][j]
        cands = [(fr(cell, data[g][2]), rf'This divides by the "{g}" total. The person is chosen from everyone, so divide by ${G}$: $\frac{{{cell}}}{{{G}}}$.'),
                 (fr(cell, data['Total'][j]), rf'This divides by the "{a}" total. The person is chosen from everyone, so divide by ${G}$.'),
                 (fr(data[g][2], G), rf'This counts everyone in "{g}". The question also requires "{a}": $\frac{{{cell}}}{{{G}}}$.')]
    else:
        m1 = re.search(r'Given that the person is in the group "([^"]+)", what is the probability that the person answered "([^"]+)"', pr)
        m2 = re.search(r'Given that the person answered "([^"]+)", what is the probability that the person is in the group "([^"]+)"', pr)
        if m1:
            g, a = m1.groups(); j = cols.index(a); cell = data[g][j]; other = data[g][1 - j]
            cands = [(fr(cell, data['Total'][j]), rf'This is the probability of "{g}" given "{a}." Here the condition is "{g}," so divide by its total, ${data[g][2]}$.'),
                     (fr(cell, G), rf'This divides by everyone surveyed. Given "{g}," divide by that group\'s total, ${data[g][2]}$.'.replace("\\'", "'")),
                     (fr(other, data[g][2]), rf'This is the probability of "{cols[1-j]}" in that group. The question asks for "{a}": $\frac{{{cell}}}{{{data[g][2]}}}$.')]
        else:
            a, g = m2.groups(); j = cols.index(a); cell = data[g][j]; ctot = data['Total'][j]
            og = [k for k in data if k not in (g, 'Total')][0]
            cands = [(fr(cell, data[g][2]), rf'This is the probability of "{a}" given "{g}." Here the condition is "{a}," so divide by the "{a}" total, ${ctot}$.'),
                     (fr(cell, G), rf'This divides by everyone surveyed. Given "{a}," divide by the "{a}" total, ${ctot}$.'),
                     (fr(data[og][j], ctot), rf'This is the probability of "{og}" among "{a}." The question asks for "{g}": $\frac{{{cell}}}{{{ctot}}}$.')]
    R(code, cands)
R('M-PRB-032', [(r'\frac{1}{3}', r'The three colors are not equally likely. There are $6$ red marbles out of $4 + 6 + 11 = 21$.'),
                (r'\frac{4}{21}', r'$\frac{4}{21}$ is the probability of yellow. Red has $6$ marbles: $\frac{6}{21} = \frac{2}{7}$.')])
for code, p, N in [('M-PRB-038', Fr(2, 10), 500), ('M-PRB-039', Fr(2, 10), 300), ('M-PRB-040', Fr(3, 10), 600), ('M-PRB-042', Fr(8, 100), 400), ('M-PRB-044', Fr(5, 100), 1200)]:
    R(code, [(T(N * (1 - p)), rf'This is the expected number without the outcome: ${N} \times {float(1 - p):g}$. The question asks for the outcome: ${N} \times {float(p):g} = {T(N * p)}$.'),
             (T(Fr(N, int(p * 100))) if (N % int(p * 100) == 0) else None, rf'This divides ${N}$ by ${int(p*100)}$. Multiply by the probability instead: ${N} \times {float(p):g} = {T(N * p)}$.')])
R('M-RRP-004', [('17', r'$17$ adds the $12$ extra cookies to the $5$ cups. Use the rate: $\frac{5}{24} = \frac{x}{36}$, so $x = \frac{15}{2}$.')])
R('M-RRP-005', [('1', r'This scales the wrong way. Twice as many loaves need twice as much water: $2 \times 2 = 4$ cups.')])
for code, d, t, t2 in [('M-RRP-009', 155, 5, 14), ('M-RRP-012', 336, 6, 11), ('M-RRP-013', 220, 4, 14)]:
    rt = d // t
    R(code, [(str(rt * (t2 - t)), rf'This uses only the extra ${t2 - t}$ hours. The rate is ${rt}$ miles per hour for all ${t2}$ hours: ${rt} \times {t2} = {rt * t2}$.')])
R('M-RRP-017', [(r'\frac{45}{2}', r'This multiplies $\frac{9}{2}$ by $5$ as if $1$ inch were $5$ miles. Here $\frac{3}{2}$ inches is $5$ miles; $\frac{9}{2}$ inches is $3$ times as far: $15$.')])
R('M-RRP-019', [('12', r'$12$ adds $7$ and $5$. Each inch is $5$ miles, so multiply: $7 \times 5 = 35$.')])
R('M-RRP-020', [('24', r'$24$ adds $4$ and $20$. Each inch is $20$ miles, so multiply: $4 \times 20 = 80$.')])
for code, k in [('M-RRP-025', 144), ('M-RRP-027', 18), ('M-RRP-030', 36)]:
    R(code, [(str(k * 1000), rf'This converts kilometers to meters but not hours to seconds. Divide by $3{{,}}600$: $\frac{{{k * 1000}}}{{3{{,}}600}} = {T(Fr(k * 1000, 3600))}$.')])
for code, a, b, N, want in [('M-RRP-032', 2, 7, 36, 'b'), ('M-RRP-033', 4, 5, 108, 'b'), ('M-RRP-035', 7, 4, 44, 'b'), ('M-RRP-034', 3, 4, 84, 'b'), ('M-RRP-037', 7, 4, 66, 'b')]:
    part = N // (a + b)
    R(code, [(str(a * part), rf'${a * part}$ is the number of the other type ({a} parts). The question asks for the {b}-part group: ${b} \times {part} = {b * part}$.'),
             (str(part), rf'${part}$ is the size of one part, $\frac{{{N}}}{{{a + b}}}$. The group asked about has ${b}$ parts: ${b * part}$.'),
             (str(b), rf'${b}$ is the number of parts in the ratio, not the count. Each part is $\frac{{{N}}}{{{a + b}}} = {part}$, so there are ${b * part}$.')])
R('M-RRP-058', [('16', r'$16$ adds the two times. Add the rates instead: $\frac{1}{4} + \frac{1}{12} = \frac{1}{3}$ job per hour, so $3$ hours.')])
R('M-RTT-034', [(r'\frac{25}{7}', r'This is $\frac{AB}{AC}$, the reciprocal of $\cos A$. Cosine is adjacent over hypotenuse: $\frac{14}{50} = \frac{7}{25}$.')])
R('M-RTT-037', [(r'\frac{3}{5}', r'$\frac{3}{5} = \frac{AC}{AB}$ is $\cos A$. Sine is opposite over hypotenuse: $\frac{8}{10}$.'),
                (r'\frac{4}{3}', r'$\frac{4}{3} = \frac{BC}{AC}$ is $\tan A$. Sine is opposite over hypotenuse: $\frac{8}{10}$.')])
R('M-RTT-038', [(r'\frac{15}{8}', r'$\frac{15}{8}$ is $\tan X$. For complementary angles, $\cos Y = \sin X = \frac{15}{17}$.'),
                (r'\frac{17}{15}', r'This is the reciprocal of $\sin X$. For complementary angles, $\cos Y = \sin X$.')])
R('M-RTT-043', [(r'\frac{15}{17}', r'$\frac{15}{17}$ is $\cos X$. For complementary angles, $\cos Y = \sin X = \frac{8}{17}$.'),
                (r'\frac{8}{15}', r'$\frac{8}{15}$ is $\tan X$. For complementary angles, $\cos Y = \sin X$.')])
R('M-RTT-039', [('75', r'$x - 5 = 80$, so add $5$: $x = 85$, not $80 - 5$.')])
R('M-RTT-058', [(r'240\pi', r'This forgets to divide by $180$. Multiply by $\frac{\pi}{180}$: $240 \cdot \frac{\pi}{180} = \frac{4\pi}{3}$.')])
R('M-RTT-060', [(r'30^\circ', r'$30^\circ$ is $\frac{\pi}{6}$ radians. Since $\pi$ radians is $180^\circ$, $\frac{\pi}{3}$ is $\frac{180}{3} = 60^\circ$.')])
R('M-RTT-061', [(r'\frac{\pi}{2}', r'$\frac{\pi}{2}$ is $90^\circ$. Multiply by $\frac{\pi}{180}$: $45 \cdot \frac{\pi}{180} = \frac{\pi}{4}$.')])
R('M-RTT-065', [(r'\pi', r'$\pi$ radians is $180^\circ$. Multiply by $\frac{\pi}{180}$: $90 \cdot \frac{\pi}{180} = \frac{\pi}{2}$.'),
                (r'2\pi', r'$2\pi$ radians is $360^\circ$. $90^\circ$ is a quarter of that: $\frac{\pi}{2}$.')])
for code, num, den, hyp, side in [('M-RTT-066', 20, 29, 232, 'adj'), ('M-RTT-067', 5, 13, 78, 'adj'), ('M-RTT-068', 8, 17, 85, 'adj'), ('M-RTT-072', 3, 5, 25, 'adj'), ('M-RTT-075', 8, 17, 68, 'opp')]:
    import math
    oth = int(math.isqrt(den * den - num * num)); k = hyp // den
    want, other = num * k, oth * k
    fn = 'cos' if side == 'adj' else 'sin'
    R(code, [(str(other), rf'${other}$ is the other leg. ${fn} R = \frac{{{num}}}{{{den}}}$ means the side you want is $\frac{{{num}}}{{{den}}}$ of the hypotenuse: $\frac{{{num}}}{{{den}}}({hyp}) = {want}$.'),
             (str(hyp - want), rf'${hyp - want}$ is ${hyp} - {want}$. Multiply instead: $\frac{{{num}}}{{{den}}}({hyp}) = {want}$.')])
X, Y = sp.symbols('x y')
for code, eqs, expr in [('M-SOTLE-220', [2*X + 5*Y - 25, 2*X - 5*Y + 5], Y), ('M-SOTLE-225', [6*X + 3*Y + 63, 6*X - 3*Y + 45], X),
                        ('M-SOTLE-226', [4*X + 3*Y - 43, 4*X - 3*Y - 13], X), ('M-SOTLE-227', [5*X + 6*Y + 32, 5*X - 6*Y - 52], Y),
                        ('M-SOTLE-269', [6*X + 5*Y + 11, 5*X + 4*Y + 8], X + Y), ('M-SOTLE-272', [5*X + 4*Y - 38, 4*X + 3*Y - 30], X + Y),
                        ('M-SOTLE-274', [3*X + Y + 16, 2*X + 2*Y + 8], X - Y), ('M-SOTLE-275', [3*X + 2*Y + 9, 2*X + Y + 4], X + Y)]:
    if not L_of(code): continue
    s = sp.solve(eqs, [X, Y], dict=True)[0]; v = sp.nsimplify(cur(code))
    if v == s[X] and expr != X: h = rf'${sp.latex(v)}$ is $x$ alone. The question asks for ${sp.latex(expr)}$; with $x = {sp.latex(s[X])}$ and $y = {sp.latex(s[Y])}$ it is ${sp.latex(expr.subs(s))}$.'
    elif v == s[Y] and expr != Y: h = rf'${sp.latex(v)}$ is $y$ alone. The question asks for ${sp.latex(expr)}$; with $x = {sp.latex(s[X])}$ and $y = {sp.latex(s[Y])}$ it is ${sp.latex(expr.subs(s))}$.'
    else: h = rf'Solving gives $x = {sp.latex(s[X])}$ and $y = {sp.latex(s[Y])}$; check both in each equation. Then ${sp.latex(expr)} = {sp.latex(expr.subs(s))}$, not ${sp.latex(v)}$.'
    R(code, [(None, h)])
for code, n, tot, kind in [('M-SOTLE-233', 20, 260, 'q'), ('M-SOTLE-234', 23, 84, 'g'), ('M-SOTLE-243', 32, 102, 'g')]:
    if not L_of(code): continue
    v = int(cur(code))
    R(code, [(None, rf'Check: ${v}$ quarters and ${n - v}$ dimes are worth ${25*v + 10*(n-v)}$ cents, not ${tot}$.' if kind == 'q' else rf'Check: ${v}$ goats and ${n - v}$ chickens have ${4*v + 2*(n-v)}$ legs, not ${tot}$.')])
if L_of('M-SOTLE-237'): R('M-SOTLE-237', [(None, rf'Check: ${cur("M-SOTLE-237")}$ mugs at \$17 and ${12 - int(cur("M-SOTLE-237"))}$ plates at \$13 total ${17*int(cur("M-SOTLE-237")) + 13*(12 - int(cur("M-SOTLE-237")))}$ dollars, not $172$.')])
if L_of('M-SOTLE-241'): R('M-SOTLE-241', [(None, rf'Check: ${cur("M-SOTLE-241")}$ adult tickets at \$11 and ${33 - int(cur("M-SOTLE-241"))}$ student tickets at \$7 total ${11*int(cur("M-SOTLE-241")) + 7*(33 - int(cur("M-SOTLE-241")))}$ dollars, not $283$.')])
for code, k, c in [('M-SOTLE-260', 3, 12), ('M-SOTLE-261', 2, 8), ('M-SOTLE-263', 2, 7)]:
    if L_of(code): R(code, [(None, rf'The second equation\'s coefficients are ${k}$ times the first\'s, so for infinitely many solutions $r = {k}({c}) = {k*c}$. With $r = {cur(code)}$ the lines are parallel and there is no solution.'.replace("\\'", "'"))])
if L_of('M-SOTLE-265'): R('M-SOTLE-265', [(None, r'No solution needs proportional $x$- and $y$-coefficients: $\frac{4}{2} = 2$, so $q = 2(7) = 14$ (and $2(8) = 16 \ne 18$). With $q = 16$ the lines intersect once.')])
for code, px, py, a, rhs1, bcoef, rhs2 in [('M-SOTLE-277', 4, -5, 5, 0, -6, 10), ('M-SOTLE-278', -5, -1, 6, -35, -3, -27), ('M-SOTLE-280', 6, 2, 4, 14, -2, 8),
                                          ('M-SOTLE-281', 4, -2, 5, 10, -6, 0), ('M-SOTLE-283', -1, -5, 6, -16, -5, 24)]:
    if not L_of(code): continue
    p = Fr(rhs1 - a * px, py); q = Fr(rhs2 - bcoef * py, px)
    R(code, [(None, rf'Substitute $({px}, {py})$: ${a}({px}) + p({py}) = {rhs1}$ gives $p = {T(p)}$, and $q({px}) {"-" if bcoef<0 else "+"} {abs(bcoef)}({py}) = {rhs2}$ gives $q = {T(q)}$. So $p + q = {T(p+q)}$, not ${cur(code)}$.')])
for code, m_, b_, xv in [('M-TVD-001', -5, 91, 9), ('M-TVD-002', Fr(-6, 10), 32, 10), ('M-TVD-003', -4, 99, 10), ('M-TVD-005', -4, 87, 2),
                         ('M-TVD-007', -4, 97, 2), ('M-TVD-008', -3, 87, 6), ('M-TVD-012', 6, 79, 6)]:
    pred = m_ * xv + b_
    R(code, [(T(b_ - m_ * xv), rf'Check the sign of the slope: ${T(m_)}({xv}) = {T(m_*xv)}$, so $y = {T(m_*xv)} + {b_} = {T(pred)}$.'),
             (T(m_ * xv), rf'${T(m_*xv)}$ is ${T(m_)}({xv})$ alone. Add the $y$-intercept: ${T(m_*xv)} + {b_} = {T(pred)}$.'),
             (str(b_), rf'${b_}$ is the $y$-intercept, the prediction at $x = 0$. At $x = {xv}$: ${T(m_)}({xv}) + {b_} = {T(pred)}$.')])
R('M-TVD-033', [('4', r'This is predicted minus actual. The residual is actual minus predicted: $28 - (4 \cdot 4 + 16) = 28 - 32 = -4$.'),
                ('32', r'$32$ is the predicted value. The residual is actual minus predicted: $28 - 32 = -4$.')])
if L_of('M-TVD-060'): R('M-TVD-060', [(None, rf'Check: at $x = {cur("M-TVD-060")}$, Store A predicts $5({cur("M-TVD-060")}) + 21 = {5*int(cur("M-TVD-060")) + 21}$ and Store B predicts $2({cur("M-TVD-060")}) + 69 = {2*int(cur("M-TVD-060")) + 69}$; they are not equal.')])
if SKIPPED: print('08b skipped:', SKIPPED)
R('M-PCT-050', [(None, r'Check: $0.30 \times 88 = 26.4$, but $40\%$ of $60$ is $24$. Solve $0.30x = 24$: $x = 80$.')])
R('M-RTT-061', [(None, r'$\frac{3\pi}{4}$ radians is $135^\circ$. Multiply by $\frac{\pi}{180}$: $45 \cdot \frac{\pi}{180} = \frac{\pi}{4}$.')])
R('M-RTT-065', [(None, r'$\frac{3\pi}{2}$ radians is $270^\circ$. Multiply by $\frac{\pi}{180}$: $90 \cdot \frac{\pi}{180} = \frac{\pi}{2}$.')])
