# Batch 08a: the remaining single boilerplate hints ("This value is too small/large... Recheck"),
# in items the audit did not flag (only one such hint each). Arbitrary distractors become slip-based values.
import re
from fractions import Fraction as Fr
P = {}
SKIPPED = []
W = 'Remaining boilerplate hint replaced: distractor now comes from a named slip (or gets a concrete check).'
def L_of(code): return [L for L in 'ABCD' if CUR[code]['hint' + L].startswith('This value is too')][0]
def ex(code): return {CUR[code]['choice' + L].strip('$') for L in 'ABCD'}
def R(code, cands):
    """cands: list of (value_or_None, hint). First candidate whose value is not already a choice wins."""
    L = L_of(code)
    for v, h in cands:
        if v is None or v not in ex(code):
            fix(CUR, P, code, {L: (v, h)}, W); return
    SKIPPED.append(code)
def T(q):
    q = Fr(q); return str(q.numerator) if q.denominator == 1 else ('-' if q < 0 else '') + rf'\frac{{{abs(q.numerator)}}}{{{q.denominator}}}'

R('M-ARV-002', [('702', r'This uses $80 - 2(27) = 26$ as the width, forgetting to split it between the two widths. The width is $13$, so the area is $27 \cdot 13 = 351$.')])
R('M-ARV-008', [('480', r'This uses $64 - 2(20) = 24$ as the width, forgetting to split it between the two widths. The width is $12$, so the area is $20 \cdot 12 = 240$.')])
R('M-ARV-011', [('37', r'$37$ is the base plus the height. The area of a triangle is $\frac{1}{2}(15)(22) = 165$.')])
for code, C, r in [('M-ARV-017', 14, 7), ('M-ARV-019', 26, 13), ('M-ARV-020', 24, 12), ('M-ARV-022', 28, 14)]:
    R(code, [(rf'{r}\pi', rf'${r}\pi$ is $\pi r$; the radius was not squared. From $2\pi r = {C}\pi$, $r = {r}$, so the area is $\pi({r})^2 = {r*r}\pi$.'),
             (rf'{C}\pi', rf'${C}\pi$ is the circumference itself. Find $r = {r}$ first; the area is $\pi r^2 = {r*r}\pi$.'),
             (None, rf'From $2\pi r = {C}\pi$, the radius is $r = {r}$, so the area is $\pi({r})^2 = {r*r}\pi$.')])
R('M-ARV-028', [('81', r'$81$ is the base area, $9 \cdot 9$. Divide the volume by it: $243 \div 81 = 3$.')])
for code, r, h in [('M-ARV-031', 6, 16), ('M-ARV-034', 4, 9), ('M-ARV-037', 4, 14)]:
    R(code, [(rf'{2*r*h}\pi', rf'${2*r*h}\pi$ is $2\pi rh$, the area of the curved side. Volume is $\pi r^2 h = \pi({r})^2({h}) = {r*r*h}\pi$.')])
R('M-ARV-040', [('73', r'$73$ adds $25$ to the area. Scaling each side by $5$ multiplies the area by $5^2 = 25$: $48 \cdot 25 = 1200$.')])
R('M-ARV-045', [('64', r'$64 = 4^3$ is the factor the volume is multiplied by, not the new volume. Multiply: $8 \cdot 64 = 512$.')])
R('M-ARV-046', [('27', r'$27 = 3^3$ is the factor the volume is multiplied by, not the new volume. Multiply: $8 \cdot 27 = 216$.')])
R('M-ARV-048', [('144', r'$144$ is the area of one face, $864 \div 6$. The side is $\sqrt{144} = 12$, so the volume is $12^3 = 1728$.')])
R('M-ARV-050', [('49', r'$49$ is the area of one face, $294 \div 6$. The side is $\sqrt{49} = 7$, so the volume is $7^3 = 343$.')])
R('M-ARV-056', [(r'\frac{100\pi}{3}', r'This uses $r^2 = 25$. The formula has $r^3 = 125$: $\frac{4}{3}\pi(125) = \frac{500\pi}{3}$.')])
R('M-CIR-007', [('4', r'$4$ comes from $(y - 4)$; it is the $y$-coordinate of the center. The radius is $\sqrt{49} = 7$.')])
R('M-CIR-025', [(r'\frac{13\pi}{2}', r'$\frac{13\pi}{2}$ is a quarter of the circumference. A $180^\circ$ angle intercepts half: $\frac{1}{2} \cdot 2\pi(13) = 13\pi$.')])
for code, d in [('M-CIR-038', 28), ('M-CIR-041', 12)]:
    R(code, [(rf'{d}\pi', rf'${d}\pi$ is $\pi d$, the circumference. The area uses the radius $r = {d//2}$: $\pi({d//2})^2 = {(d//2)**2}\pi$.')])
for code, A, r in [('M-CIR-043', 49, 7), ('M-CIR-044', 64, 8)]:
    R(code, [(rf'{2*A}\pi', rf'${2*A}\pi$ doubles the area. Find the radius first, $r = \sqrt{{{A}}} = {r}$; the circumference is $2\pi({r}) = {2*r}\pi$.'),
             (rf'{r}\pi', rf'${r}\pi$ is $\pi r$. The circumference is $2\pi r = {2*r}\pi$.')])
for code, r, num, den in [('M-CIR-046', 15, 3, 2), ('M-CIR-047', 6, 3, 2), ('M-CIR-049', 8, 5, 4), ('M-CIR-052', 14, 3, 2)]:
    th = rf'\frac{{{num}\pi}}{{{den}}}'
    arc = Fr(r*num, den); arcs = (rf'{T(arc)}\pi' if arc.denominator == 1 else rf'\frac{{{arc.numerator}\pi}}{{{arc.denominator}}}')
    R(code, [(th, rf'${th}$ is the angle itself. Arc length is $r\theta = {r} \cdot {th} = {arcs}$.'),
             (rf'{2*r}\pi', rf'${2*r}\pi$ is the whole circumference. With the angle in radians, the arc length is $r\theta = {r} \cdot {th} = {arcs}$.'),
             (None, rf'With the angle in radians, the arc length is $r\theta = {r} \cdot {th} = {arcs}$.')])
for code, ins in [('M-CIR-054', 26), ('M-CIR-056', 85), ('M-CIR-057', 46)]:
    R(code, [(rf'{T(Fr(ins,2))}^\circ', rf'This halves the inscribed angle. The central angle is twice the inscribed angle: $2({ins}^\circ) = {2*ins}^\circ$.'),
             (rf'{ins}^\circ', rf'The central angle is not equal to the inscribed angle; it is twice as large: ${2*ins}^\circ$.'),
             (None, rf'The central angle is twice the inscribed angle that intercepts the same arc: $2({ins}^\circ) = {2*ins}^\circ$.')])
for code, cen in [('M-CIR-058', 68), ('M-CIR-059', 170), ('M-CIR-060', 166)]:
    R(code, [(rf'{2*cen}^\circ', rf'This doubles the central angle. The inscribed angle is half of it: $\frac{{{cen}^\circ}}{{2}} = {cen//2}^\circ$.'),
             (rf'{cen}^\circ', rf'The inscribed angle is half of the central angle, not equal to it: ${cen//2}^\circ$.'),
             (None, rf'An inscribed angle is half of the central angle that intercepts the same arc: $\frac{{{cen}^\circ}}{{2}} = {cen//2}^\circ$.')])
R('M-INF-012', [(r'3{,}100', r'This is the estimated number who do not work from home: $5{,}000 - 1{,}900$. The question asks for those who do: $\frac{19}{50} \times 5{,}000 = 1{,}900$.')])
for code, e1, e2 in [('M-LAT-001', (3, 2), (1, 80)), ('M-LAT-002', (5, 17), (4, 41)), ('M-LAT-007', (6, 1), (1, 26)), ('M-LAT-009', (4, 30), (3, 58))]:
    v = Fr(CUR[code]['choice' + L_of(code)].strip('$'))
    R(code, [(None, rf'Check: with $x = {T(v)}$, the angles are ${T(e1[0]*v + e1[1])}^\circ$ and ${T(e2[0]*v + e2[1])}^\circ$. Vertical angles are equal, so set the two expressions equal.')])
v = Fr(CUR['M-LAT-010']['choice' + L_of('M-LAT-010')].strip('$'))
R('M-LAT-010', [(None, rf'Check: with $x = {T(v)}$, the angles are ${T(5*v + 10)}^\circ$ and ${T(2*v + 37)}^\circ$, which add to ${T(7*v + 47)}^\circ$. Adjacent angles formed by two lines add to $180^\circ$.')])
for code, a, b in [('M-LAT-013', 70, 79), ('M-LAT-015', 73, 34), ('M-LAT-016', 38, 58)]:
    R(code, [(str(a + b), rf'${a + b}$ is the sum of the two given angles. Subtract it from $180^\circ$: $180 - {a + b} = {180 - a - b}$.')])
for code, p, q in [('M-LAT-033', 61, 32), ('M-LAT-035', 45, 36), ('M-LAT-036', 60, 56)]:
    R(code, [(str(180 - p - q), rf'${180 - p - q}$ is angle $PRQ$, the interior angle at $R$. The exterior angle $PRS$ equals the sum of the two remote interior angles: ${p} + {q} = {p + q}$.')])
for code, n in [('M-LAT-055', 15), ('M-LAT-058', 5), ('M-LAT-061', 20), ('M-LAT-062', 18)]:
    R(code, [(str(360 // n), rf'${360 // n}$ is each exterior angle, $\frac{{360}}{{{n}}}$. The interior angle is $180 - {360 // n} = {180 - 360 // n}$.')])
R('M-LAT-076', [('27', r'$27$ adds $DB$ to $DE$. The triangles are similar with ratio $\frac{AB}{AD} = \frac{15}{12}$, so $BC = 24 \cdot \frac{15}{12} = 30$.')])
R('M-LAT-081', [('15', r'$15^\circ$ is the exterior angle ($180^\circ \div 12$). The number of sides is $\frac{360}{15} = 24$.')])
R('M-LEIOV-247', [('147', r'This adds the denominators, as if $\frac{x}{5} + \frac{x}{2} = \frac{x}{7}$. Use the common denominator: $\frac{2x + 5x}{10} = \frac{7x}{10} = 21$.')])
R('M-LEIOV-250', [('98', r'This adds the denominators, as if $\frac{x}{4} + \frac{x}{3} = \frac{x}{7}$. Use the common denominator: $\frac{7x}{12} = 14$.')])
R('M-LEIOV-275', [('9', r'No solution requires equal $x$-coefficients: $k + 6 = 3$. Subtract $6$, do not add it: $k = -3$.')])
R('M-LEIOV-276', [('-17', r'After distributing, $3(x - 4) + 5 = 3x - 12 + 5$. The constant is $-12 + 5 = -7$, not $-12 - 5$.')])
for code, p, s, f in [('M-LEIOV-282', 25, 21, 104), ('M-LEIOV-285', 30, 8, 44), ('M-LEIOV-286', 20, 13, 275), ('M-LEIOV-287', 30, 29, 49)]:
    R(code, [(str(f + s), rf'${f + s}$ is the value after the ${p}\%$ increase. Undo the increase too: ${f + s} \div {1 + p/100:g} = {T(Fr(f + s) / Fr(100 + p, 100))}$.')])
R('M-LEITV-240', [(r'\frac{7}{11}', r'This is the reciprocal. Set $y = 0$: $7x = 11$, so $x = \frac{11}{7}$.')])
R('M-LEITV-243', [('-1', r'$-1$ is the $y$-intercept (set $x = 0$). For the $x$-intercept, set $y = 0$: $2x = -1$, so $x = -\frac{1}{2}$.'),
                  ('-2', r'Divide by $2$, do not multiply: $2x = -1$ gives $x = -\frac{1}{2}$.')])
R('M-LEITV-245', [(r'\frac{13}{7}', r'$\frac{13}{7}$ is the $y$-intercept (set $x = 0$). For the $x$-intercept, set $y = 0$: $3x = -13$, so $x = -\frac{13}{3}$.')])
R('M-LEITV-246', [(r'-\frac{9}{8}', r'Check the sign: set $x = 0$, so $-8y = -9$ and $y = \frac{9}{8}$.')])
R('M-LF-269', [('-7', r'$-7$ is $f(1)$. Use it as the input of $f$ again: $f(-7) = -7 - 8 = -15$.')])
R('M-LF-277', [('8', r'$8$ is $b$ alone. The slope is $a = \frac{0 - 16}{2 - (-2)} = -4$, so $a + b = 4$.')])
R('M-LF-279', [('-11', r'$-11$ is $a + b = f(1)$. The question asks for $b - a$: with $a = -6$ and $b = -5$, $b - a = 1$.')])
for code in ['M-LF-286', 'M-LF-287', 'M-LF-288', 'M-LF-289', 'M-LF-290', 'M-LF-291', 'M-LF-292']:
    pr = CUR[code]['promptText']
    xs = re.search(r'\\hline x & ([^\\]+)\\\\', pr).group(1).split('&'); fs = re.search(r'\\hline f\(x\) & ([^\\]+)\\\\', pr).group(1).split('&')
    pts = [(int(a), int(b)) for a, b in zip(xs, fs) if b.strip() != 'k']; xk = [int(a) for a, b in zip(xs, fs) if b.strip() == 'k'][0]
    (x1, y1), (x2, y2) = pts[:2]; m = Fr(y2 - y1, x2 - x1); kv = y1 + m * (xk - x1)
    v = Fr(CUR[code]['choice' + L_of(code)].strip('$'))
    R(code, [(None, rf'The rate is $\frac{{{y2} - ({y1})}}{{{x2} - ({x1})}} = {T(m)}$ per unit. From $x = {x1}$ to $x = {xk}$, $f$ changes by ${T(m)}({xk - x1}) = {T(m*(xk-x1))}$, so $k = {T(kv)}$, not ${T(v)}$.')])
R('M-OVD-007', [(None, r'Check: a mean of $12$ for $6$ values needs a sum of $72$, but $7 + 8 + 20 + 9 + 30 + 4 = 78$, so the mean is $\frac{78}{6} = 13$.')])
for code in ['M-OVD-039', 'M-OVD-044', 'M-OVD-047']:
    pr = CUR[code]['promptText']; rows = [(int(a), int(b)) for a, b in re.findall(r'\\hline (\d+) & (\d+) \\\\', pr)]
    S = sum(a * b for a, b in rows); n = sum(b for a, b in rows); v = CUR[code]['choice' + L_of(code)].strip('$')
    R(code, [(None, rf'Weight each value by its frequency: the total is ${" + ".join(f"{a}({b})" for a, b in rows)} = {S}$ for ${n}$ data points, so the mean is $\frac{{{S}}}{{{n}}} = {float(Fr(S, n)):g}$, not ${v}$.')])
for code, n, m1, m2 in [('M-OVD-060', 6, 38, 36), ('M-OVD-062', 11, 44, 43)]:
    v = CUR[code]['choice' + L_of(code)].strip('$')
    R(code, [(None, rf'The original sum is ${n}({m1}) = {n*m1}$ and the remaining sum is ${n-1}({m2}) = {(n-1)*m2}$, so the removed number is ${n*m1 - (n-1)*m2}$, not ${v}$.')])
for code in ['M-OVD-064', 'M-OVD-065', 'M-OVD-067']:
    pr = CUR[code]['promptText']
    nums = [int(x) for x in re.findall(r'\$(\d+)\$', pr)]
    n1, m1, n2, m2 = nums[0], nums[1], nums[2], nums[3]
    v = CUR[code]['choice' + L_of(code)].strip('$')
    lo, hi = sorted([m1, m2])
    R(code, [(None, rf'A combined mean must lie between the two group means, ${lo}$ and ${hi}$. Weight each mean by its group size: $\frac{{{n1}({m1}) + {n2}({m2})}}{{{n1 + n2}}} = {float(Fr(n1*m1 + n2*m2, n1 + n2)):g}$.')])
for code in ['M-OVD-069', 'M-OVD-070']:
    pr = CUR[code]['promptText']; rows = [(int(a), int(b)) for a, b in re.findall(r'\\hline (\d+) & (\d+) \\\\', pr)]
    data = [a for a, b in rows for _ in range(b)]; n = len(data)
    med = Fr(data[n // 2]) if n % 2 else Fr(data[n // 2 - 1] + data[n // 2], 2)
    pos = f'the {n//2 + 1}th value' if n % 2 else f'the average of the {n//2}th and {n//2 + 1}th values'
    R(code, [(None, rf'There are ${n}$ data points, so the median is {pos} when they are listed in order, which is ${float(med):g}$. Count through the frequencies to find it.')])
R('M-PCT-006', [(None, r'$35\%$ means $0.35$: $0.35 \times 120 = 42$. ($10\%$ of $120$ is $12$, so $35\%$ is $3.5 \times 12 = 42$.)')])
R('M-PCT-010', [(r'\$70', r'This adds $30$ dollars. A $30\%$ increase is $0.30 \times 40 = 12$ dollars, so the new price is $\$52$.')])
R('M-PCT-013', [(r'\$52.50', r'$\$52.50$ is the amount of the decrease, $0.35 \times 150$. Subtract it from the original price: $150 - 52.50 = 97.50$.')])
R('M-PCT-018', [(r'\$12.50', r'$\$12.50$ is the amount of the increase, $0.25 \times 50$. Add it to the original price: $50 + 12.50 = 62.50$.')])
R('M-PCT-022', [(r'30\%', r'$30$ is the change in visitors, not a percent. Divide it by the original value: $\frac{30}{200} = 15\%$.')])
R('M-PCT-024', [(r'12\%', r'$12$ is the change in members, not a percent. Divide it by the original value: $\frac{12}{20} = 60\%$.')])
R('M-PCT-026', [(r'110\%', r'$\frac{55}{50} = 110\%$ gives the new value as a percent of the old one. The increase is $110\% - 100\% = 10\%$.')])
R('M-PCT-027', [(r'37.5\%', r'$\frac{15}{40} = 37.5\%$ divides by the new value. Percent change divides by the original value: $\frac{15}{25} = 60\%$.'),
                (r'160\%', r'$\frac{40}{25} = 160\%$ is the new value as a percent of the old one. The increase is $60\%$.')])
R('M-PCT-030', [(r'\$93.75', r'This adds $25\%$ of $\$75$. The sale price is $75\%$ of the original, so the original is $75 \div 0.75 = 100$.'),
                (r'\$18.75', r'$\$18.75$ is $25\%$ of the sale price. The sale price is $75\%$ of the original: $75 \div 0.75 = 100$.')])
R('M-PCT-038', [(None, r'$\$90$ is the sale price itself. It is $90\%$ of the original, so the original price is $90 \div 0.90 = \$100$.')])
R('M-PCT-049', [('60', r'$60$ is $40\%$ of $150$. The equation is $0.40x = 0.20(150) = 30$, so $x = 75$.')])

if SKIPPED: print('08a skipped (value collision):', SKIPPED)
