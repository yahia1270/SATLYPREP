# Batch 05: hand-written hints. Arbitrary "near" distractors (key x 1.1, x 1.2) with boilerplate
# "too small / too large" hints are replaced by values that come from a real slip, each with a hint naming it.
import re
P = {}
W = 'Boilerplate hint ("This value is too small/large... Recheck") replaced; arbitrary distractors replaced with slip-based values and specific hints.'
F = lambda code, repl: fix(CUR, P, code, repl, W)

F('M-ARV-003', {'A': ('136', r'Width $= \frac{42 - 2(17)}{2} = 4$. Using $42 - 34 = 8$ as the width forgets that it is shared by two sides; $17 \cdot 8 = 136$.'),
                'C': ('357', r'$357 = 17 \cdot 21$, but $21$ is half the perimeter (length plus width), not the width. The width is $21 - 17 = 4$, so the area is $17 \cdot 4 = 68$.')})
F('M-ARV-004', {'B': ('782', r'Width $= \frac{80 - 2(23)}{2} = 17$. Using $80 - 46 = 34$ as the width forgets to split it between the two widths.'),
                'C': ('920', r'$920 = 23 \cdot 40$, but $40$ is half the perimeter (length plus width), not the width. The width is $40 - 23 = 17$, so the area is $23 \cdot 17 = 391$.')})
for code, b, h, area in [('M-ARV-009', 28, 19, 266), ('M-ARV-012', 10, 9, 45), ('M-ARV-013', 28, 5, 70), ('M-ARV-014', 4, 10, 20)]:
    r = CUR[code]; need = [L for L in 'ABCD' if L != r['correctChoice'] and r['hint' + L].startswith('This value is too')]
    F(code, {need[0]: (str(b + h), rf'${b + h}$ is the base plus the height. The area of a triangle is $\frac{{1}}{{2}} \cdot {b} \cdot {h} = {area}$.'),
             need[1]: (str(2 * b * h), rf'${2*b*h}$ is $2 \cdot {b} \cdot {h}$. The formula multiplies by $\frac{{1}}{{2}}$, not by $2$: $\frac{{1}}{{2}}({b})({h}) = {area}$.')})
for code, V, l, w in [('M-ARV-024', 400, 10, 10), ('M-ARV-025', 1848, 14, 12), ('M-ARV-026', 336, 14, 2), ('M-ARV-027', 192, 8, 2), ('M-ARV-029', 420, 5, 12)]:
    r = CUR[code]; need = [L for L in 'ABCD' if L != r['correctChoice'] and r['hint' + L].startswith('This value is too')]
    hgt = V // (l * w)
    opts = []
    opts.append((str(V // l), rf'${V // l}$ is ${V} \div {l}$, which divides by the length only. Divide by the base area, ${l} \cdot {w} = {l*w}$: ${V} \div {l*w} = {hgt}$.'))
    if w != l:
        opts.append((str(V // w), rf'${V // w}$ is ${V} \div {w}$, which divides by the width only. Divide by the base area, ${l} \cdot {w} = {l*w}$.'))
    s = l + w
    if V % s == 0:
        opts.append((str(V // s), rf'${V // s}$ is ${V} \div ({l} + {w})$. Volume is length times width times height, so divide by ${l} \cdot {w} = {l*w}$, not by their sum.'))
    opts.append((str(V - s), rf'${V - s}$ is ${V} - {l} - {w}$. Volume is a product, so undo it by dividing: ${V} \div ({l} \cdot {w}) = {hgt}$.'))
    existing = {r['choice' + L].strip('$') for L in 'ABCD' if L not in need}
    opts = [o for o in opts if o[0] not in existing]
    F(code, {L: o for L, o in zip(need, opts)})
for code, A0, k in [('M-ARV-041', 8, 5), ('M-ARV-042', 16, 2)]:
    r = CUR[code]; need = [L for L in 'ABCD' if L != r['correctChoice'] and r['hint' + L].startswith('This value is too')]
    F(code, {need[0]: (str(A0 * k), rf'${A0*k}$ multiplies the area by ${k}$. When each side is multiplied by ${k}$, the area is multiplied by ${k}^2 = {k*k}$: ${A0} \cdot {k*k} = {A0*k*k}$.'),
             need[1]: (str(A0 + k * k), rf'${A0 + k*k}$ adds ${k*k}$ to the area. Scaling sides by ${k}$ multiplies the area by ${k*k}$; it does not add to it.')})
for code, rr in [('M-ARV-055', 10), ('M-ARV-057', 3), ('M-ARV-058', 8)]:
    r = CUR[code]; need = [L for L in 'ABCD' if L != r['correctChoice'] and r['hint' + L].startswith('This value is too')]
    sq = 4 * rr * rr; sqs = rf'\frac{{{sq}\pi}}{{3}}' if sq % 3 else rf'{sq // 3}\pi'
    F(code, {need[0]: (sqs, rf'This uses $r^2 = {rr*rr}$. The formula has $r^3 = {rr**3}$: $V = \frac{{4}}{{3}}\pi({rr})^3$.'),
             need[1]: (rf'{rr**3}\pi', rf'${rr**3}\pi$ is $\pi r^3$ without the factor $\frac{{4}}{{3}}$. Multiply by $\frac{{4}}{{3}}$.')})
F('M-CIR-009', {'B': (None, r'$5$ is the distance from the center $(-3, -4)$ to the origin. The radius is the square root of the right side: $\sqrt{49} = 7$.'),
                'C': ('49', r'$49$ is $r^2$. The radius is $\sqrt{49} = 7$.')})
F('M-CIR-021', {'B': (r'\frac{80\pi}{3}', r'$\frac{80\pi}{3}$ is the sector area, $\frac{150}{360}\pi(8)^2$. Arc length uses the circumference: $\frac{150}{360} \cdot 2\pi(8)$.'),
                'C': (r'16\pi', r'$16\pi$ is the whole circumference. The arc is only $\frac{150}{360} = \frac{5}{12}$ of it.')})
F('M-CIR-022', {'B': (r'108\pi', r'$108\pi$ is the sector area, $\frac{270}{360}\pi(12)^2$. Arc length uses the circumference: $\frac{270}{360} \cdot 2\pi(12)$.'),
                'C': (r'24\pi', r'$24\pi$ is the whole circumference. The arc is only $\frac{270}{360} = \frac{3}{4}$ of it.')})
F('M-CIR-024', {'A': (r'\frac{9\pi}{4}', r'$\frac{9\pi}{4}$ is the sector area, $\frac{90}{360}\pi(3)^2$. Arc length uses the circumference: $\frac{90}{360} \cdot 2\pi(3)$.'),
                'C': (r'6\pi', r'$6\pi$ is the whole circumference. The arc is only $\frac{90}{360} = \frac{1}{4}$ of it.')})
F('M-CIR-034', {'A': (r'4\pi', r'$4\pi$ is the area of the whole circle. The sector is only $\frac{40}{360} = \frac{1}{9}$ of it.'),
                'C': (r'\frac{16\pi}{9}', r'This uses the diameter, $4$, as the radius. With $r = 2$: $\frac{40}{360}\pi(2)^2 = \frac{4\pi}{9}$.')})
F('M-CIR-045', {'B': (r'162\pi', r'$162\pi$ doubles the area. First find the radius: $\pi r^2 = 81\pi$ gives $r = 9$, so the circumference is $2\pi(9)$.'),
                'C': (r'81\pi', r'$81\pi$ is the area itself. The circumference is $2\pi r$ with $r = \sqrt{81} = 9$.')})
F('M-CIR-050', {'B': (r'\frac{25\pi}{4}', r'$\frac{25\pi}{4}$ is the sector area, $\frac{1}{2}r^2\theta$. Arc length is $r\theta = 5 \cdot \frac{\pi}{2}$.'),
                'C': (r'10\pi', r'$10\pi$ is the whole circumference. With the angle in radians, the arc length is $r\theta = 5 \cdot \frac{\pi}{2}$.')})
F('M-CIR-061', {'A': (r'50^\circ', r'An inscribed angle is half of the central angle that intercepts the same arc, not equal to it: $\frac{50^\circ}{2}$.'),
                'B': (r'100^\circ', r'This doubles the central angle. The inscribed angle is half of it: $\frac{50^\circ}{2} = 25^\circ$.'),
                'C': (r'130^\circ', r'$130^\circ$ is $180^\circ - 50^\circ$. Inscribed and central angles on the same arc are not supplementary; the inscribed angle is half the central angle.')})

def inf_count(code, n, N, s, repl_letters):
    r = CUR[code]; est = s * N // n
    f = lambda v: f'{v:,}'.replace(',', '{,}')
    cand = [(f(N - s), rf'This subtracts the sample count from the population. Scale the sample proportion instead: $\frac{{{s}}}{{{n}}} \times {f(N)} = {f(est)}$.'),
            (f(N - est), rf'This is the estimated number who did not answer yes: ${f(N)} - {f(est)}$. The question asks for those who did.'),
            (f(s * n), rf'This multiplies by the sample size. Each sampled person represents $\frac{{{f(N)}}}{{{n}}} = {N // n}$ people, so multiply ${s}$ by ${N // n}$.')]
    existing = {r['choice' + L].strip('$') for L in 'ABCD' if L not in repl_letters}
    cand = [c for c in cand if c[0] not in existing]
    F(code, {L: c for L, c in zip(repl_letters, cand)})
for code, n, N, s, Ls in [('M-INF-001', 50, 2000, 21, 'BC'), ('M-INF-003', 50, 5000, 29, 'BCD'), ('M-INF-004', 100, 2400, 68, 'BC'), ('M-INF-006', 100, 1500, 76, 'BC'),
                          ('M-INF-007', 80, 6000, 39, 'BD'), ('M-INF-008', 80, 8000, 60, 'BCD'), ('M-INF-011', 50, 3000, 13, 'BD')]:
    inf_count(code, n, N, s, Ls)

def moe(code):
    r = CUR[code]; m = re.search(r'\$(\d+)\\%\$ said .*margin of error for this estimate is \$(\d+)\\%\$', r['promptText'])
    p, e = int(m.group(1)), int(m.group(2)); d = {}
    for L in 'ABCD':
        if L == r['correctChoice']: continue
        c = r['choice' + L]
        if c.startswith('Exactly'):
            d['hint' + L] = rf'A sample gives an estimate, not an exact value. With a margin of error of ${e}\%$, plausible values run from ${p-e}\%$ to ${p+e}\%$.'
        else:
            lo, hi = map(int, re.findall(r'\$(\d+)\\%\$', c)[:2])
            if lo == p: d['hint' + L] = rf'The margin of error extends in both directions: from ${p}\% - {e}\% = {p-e}\%$ up to ${p}\% + {e}\% = {p+e}\%$, not only above ${p}\%$.'
            elif hi - lo == 4 * e: d['hint' + L] = rf'This interval uses twice the margin of error. Add and subtract ${e}\%$ once: ${p-e}\%$ to ${p+e}\%$.'
            else: d['hint' + L] = rf'Plausible values are the estimate plus or minus the margin of error: ${p}\% \pm {e}\%$, which is ${p-e}\%$ to ${p+e}\%$.'
    d['_why'] = 'Template hint made item-specific with the estimate and margin of error.'
    P[code] = d
for i in range(15, 25):
    moe(f'M-INF-{i:03d}')

F('M-LAT-014', {'B': ('45', r'$45^\circ$ is the smallest angle, $3 \cdot 15^\circ$. The largest angle is $5$ parts: $5 \cdot 15^\circ = 75^\circ$.'),
                'C': ('60', r'$60^\circ$ is the middle angle, $4 \cdot 15^\circ$. The largest angle is $5$ parts.'),
                'D': (None, r'The angles of a triangle add to $180^\circ$, not $360^\circ$. Each part is $\frac{180}{3 + 4 + 5} = 15^\circ$.')})
F('M-LAT-019', {'B': ('109', r'$109^\circ$ is $180^\circ - 71^\circ$, which ignores angle $B$. Subtract both: $180 - 71 - 47 = 62$.'),
                'D': (None, r'$242$ is $360 - 118$. The angles of a triangle add to $180^\circ$: $180 - 71 - 47 = 62$.')})
F('M-LAT-020', {'B': ('40', r'$40^\circ$ is the smallest angle, $2 \cdot 20^\circ$. The largest angle is $4$ parts: $4 \cdot 20^\circ = 80^\circ$.'),
                'C': ('60', r'$60^\circ$ is the middle angle, $3 \cdot 20^\circ$. The largest angle is $4$ parts.'),
                'D': (None, r'The angles of a triangle add to $180^\circ$, not $360^\circ$. Each part is $\frac{180}{2 + 3 + 4} = 20^\circ$.')})
F('M-LAT-021', {'A': ('48', r'Same-side interior angles are supplementary, so their sum is $180$, not $360$: $(3x + 12) + (2x + 108) = 180$.'),
                'B': ('60', r'$5x = 60$ is the right equation; divide both sides by $5$ to get $x = 12$.')})
