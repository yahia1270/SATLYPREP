# Batch 05-05: right triangles, trig, systems, residuals, probability tables, percents, rates.
import re, math
from fractions import Fraction as Fr
import sympy as sp
P = {}
W = 'Boilerplate hint replaced; arbitrary or impossible distractors (e.g. probabilities of 1 or more) replaced with slip-based values and specific hints.'
F = lambda code, repl: fix(CUR, P, code, repl, W)
GEN = ('This value is too', 'The hypotenuse is not the sum', 'This is the square of the hypotenuse', 'Solve the system for both', 'Dividing the total by one price')
def need(code):
    r = CUR[code]; return [L for L in 'ABCD' if L != r['correctChoice'] and r['hint' + L].strip().startswith(GEN)]
def tx(e): return sp.latex(sp.nsimplify(e))
def fill(code, cands):
    r = CUR[code]; ns = need(code)
    ex = {r['choice' + L].strip('$') for L in 'ABCD' if L not in ns} | {r['choice' + r['correctChoice']].strip('$')}
    out = {}
    for c in cands:
        if len(out) == len(ns): break
        if c[0] in ex or c[0] in [o[0] for o in out.values()]: continue
        out[ns[len(out)]] = c
    assert len(out) == len(ns), (code, cands, ns)
    F(code, out)

# Hypotenuse from legs
for code, r in list(CUR.items()):
    m = re.search(r'A right triangle has legs of lengths \$(\d+)\$ and \$(\d+)\$\. What is the length of (?:the|its) hypotenuse\?', r['promptText'])
    if not m or not need(code) or r['questionType'] != 'multiple_choice': continue
    a, b = map(int, m.groups()); c2 = a * a + b * b
    fill(code, [(str(a + b), rf'${a + b}$ is ${a} + {b}$. The hypotenuse is not the sum of the legs: $c = \sqrt{{{a}^2 + {b}^2}} = \sqrt{{{c2}}}$.'),
                (str(c2), rf'${c2}$ is $c^2 = {a}^2 + {b}^2$. Take the square root: $c = {tx(sp.sqrt(c2))}$.'),
                (tx(sp.sqrt(abs(a*a - b*b))), rf'This subtracts the squares. For the hypotenuse, add them: $c^2 = {a*a} + {b*b} = {c2}$.'),
                (str(abs(a - b)), rf'${abs(a-b)}$ is the difference of the legs. Use $c = \sqrt{{{a}^2 + {b}^2}} = {tx(sp.sqrt(c2))}$.')])
# Leg from hypotenuse and leg
for code, r in list(CUR.items()):
    m = re.search(r'The hypotenuse of a right triangle has length \$(\d+)\$, and one leg has length \$(\d+)\$\. What is the length of the other leg\?', r['promptText'])
    if not m or not need(code): continue
    c, a = map(int, m.groups()); b2 = c * c - a * a
    fill(code, [(str(c - a), rf'${c - a}$ is ${c} - {a}$. Use the Pythagorean theorem: $b^2 = {c}^2 - {a}^2 = {b2}$.'),
                (str(b2), rf'${b2}$ is $b^2 = {c*c} - {a*a}$. Take the square root: $b = {tx(sp.sqrt(b2))}$.'),
                (tx(sp.sqrt(c * c + a * a)), rf'This adds the squares. The hypotenuse is the longest side, so subtract: $b^2 = {c*c} - {a*a} = {b2}$.')])
F('M-RTT-026', {'A': (r'\frac{40}{41}', r'$\frac{40}{41} = \frac{BC}{AB}$ is $\sin A$. Cosine is adjacent over hypotenuse: $\cos A = \frac{AC}{AB} = \frac{18}{82}$.'),
                'B': (r'\frac{40}{9}', r'$\frac{40}{9} = \frac{BC}{AC}$ is $\tan A$. Cosine is adjacent over hypotenuse: $\frac{18}{82} = \frac{9}{41}$.'),
                'C': (r'\frac{41}{9}', r'This is $\frac{AB}{AC}$, the reciprocal of $\cos A$. Cosine is adjacent over hypotenuse, $\frac{18}{82}$.')})
F('M-RTT-030', {'A': (r'\frac{21}{20}', r'$\frac{21}{20} = \frac{BC}{AC}$ is $\tan A$. Sine is opposite over hypotenuse: $\frac{BC}{AB} = \frac{21}{29}$.'),
                'B': (r'\frac{29}{21}', r'This is $\frac{AB}{BC}$, the reciprocal of $\sin A$. Sine is opposite over hypotenuse.')})
F('M-RTT-032', {'A': (r'\frac{3}{4}', r'$\frac{3}{4} = \frac{BC}{AC}$ is $\tan A$. Sine is opposite over hypotenuse: $\frac{6}{10}$.'),
                'B': (r'\frac{5}{3}', r'This is $\frac{AB}{BC}$, the reciprocal of $\sin A$. Sine is opposite over hypotenuse: $\frac{6}{10} = \frac{3}{5}$.')})
F('M-RTT-040', {'A': (r'\frac{40}{41}', r'$\frac{40}{41}$ is $\cos X$ (and $\sin Y$). For complementary angles, $\cos Y = \sin X$.'),
                'B': (r'\frac{9}{40}', r'$\frac{9}{40}$ is $\tan X$. Since $X$ and $Y$ are complementary, $\cos Y = \sin X = \frac{9}{41}$.'),
                'C': (r'\frac{41}{9}', r'This is the reciprocal of $\sin X$. For complementary angles, $\cos Y = \sin X$ exactly.')})
for code, d0 in [('M-RTT-042', 25), ('M-RTT-045', 35)]:
    k = 90 - d0
    F(code, {need(code)[0]: (str(d0 + 3), rf'Setting $x - 3 = {d0}$ treats sine and cosine as equal at the same angle. Instead, $\sin a = \cos b$ means $a + b = 90$: $x - 3 = {k}$.'),
             need(code)[1]: (str(k - 3), rf'$x - 3 = {k}$, so add $3$: $x = {k + 3}$, not ${k - 3}$.')})
F('M-RTT-064', {'B': (r'\frac{6\pi}{5}', r'This multiplies by $\frac{180}{150}$. To convert degrees to radians, multiply by $\frac{\pi}{180}$: $150 \cdot \frac{\pi}{180} = \frac{5\pi}{6}$.'),
                'C': (r'\frac{5\pi}{3}', r'This uses $\frac{\pi}{90}$. Use $\frac{\pi}{180}$: $150 \cdot \frac{\pi}{180} = \frac{5\pi}{6}$.')})
F('M-RTT-018', {'A': (r'\sqrt{34}', r'This adds the squares. The hypotenuse is $5$, so subtract: $b^2 = 25 - 9 = 16$.'),
                'C': ('16', r'$16$ is $b^2 = 25 - 9$. Take the square root: $b = 4$.')})

# Systems: requested expression
def sys_hint(code, eqs, expr):
    X, Y = sp.symbols('x y'); sol = sp.solve(eqs, [X, Y], dict=True)[0]; xv, yv = sol[X], sol[Y]; val = expr.subs(sol)
    d = {}
    for L in need(code):
        v = sp.nsimplify(CUR[code]['choice' + L].strip('$').replace('\\frac{', '(').replace('}{', ')/(').replace('}', ')'))
        if v == xv: d[L] = (None, rf'${tx(v)}$ is the value of $x$ alone. The question asks for ${sp.latex(expr)}$, using $x = {tx(xv)}$ and $y = {tx(yv)}$.')
        elif v == yv: d[L] = (None, rf'${tx(v)}$ is the value of $y$ alone. The question asks for ${sp.latex(expr)}$, using $x = {tx(xv)}$ and $y = {tx(yv)}$.')
        else: d[L] = (None, rf'Solving the system gives $x = {tx(xv)}$ and $y = {tx(yv)}$; check them in both equations. Then ${sp.latex(expr)} = {tx(val)}$, not ${tx(v)}$.')
    F(code, d)
X, Y = sp.symbols('x y')
sys_hint('M-SOTLE-055', [-X + 4*Y - 35, 4*X - 4*Y + 44], X + Y)
sys_hint('M-SOTLE-059', [-2*X - 5*Y - 9, -3*X - 4*Y - 3], 2*X + Y)
sys_hint('M-SOTLE-076', [4*X + Y + 5, 5*X + 6*Y - 8], -X - 5*Y)
sys_hint('M-SOTLE-095', [-3*X + Y, -5*X - 4*Y + 17], X*Y)
sys_hint('M-SOTLE-221', [4*X + 6*Y + 82, 4*X - 6*Y - 26], X)
sys_hint('M-SOTLE-223', [2*X + 3*Y + 4, 2*X - 3*Y + 28], Y)
sys_hint('M-SOTLE-228', [3*X + 4*Y - 32, 3*X - 4*Y + 8], X)
sys_hint('M-SOTLE-270', [6*X + 4*Y - 22, 5*X + 3*Y - 18], X + Y)
sys_hint('M-SOTLE-273', [4*X + Y + 14, 3*X + 2*Y + 18], X - Y)
F('M-SOTLE-239', {'C': (None, r'Check: $10$ goats and $3$ chickens have $4(10) + 2(3) = 46$ legs, not $42$.'),
                  'D': (None, r'$\frac{42}{4}$ assumes every animal is a goat. Use two equations: $c + g = 13$ and $2c + 4g = 42$.')})
F('M-SOTLE-240', {'B': (None, r'Check: $11$ quarters and $26$ dimes are worth $275 + 260 = 535$ cents, not $565$.'),
                  'C': (None, r'Check: $12$ quarters and $25$ dimes are worth $300 + 250 = 550$ cents, not $565$.')})
F('M-SOTLE-244', {'C': (None, r'Check: $22$ goats and $14$ chickens have $88 + 28 = 116$ legs, not $112$.'),
                  'D': (None, r'$28 = \frac{112}{4}$ assumes every animal is a goat. Use $c + g = 36$ and $2c + 4g = 112$.')})
for code, k, base, choices in [('M-SOTLE-262', 4, 5, None), ('M-SOTLE-267', 2, 11, None)]:
    rr = k * base
    F(code, {L: (None, rf'The second equation\'s coefficients are ${k}$ times the first\'s. For infinitely many solutions, the constant must also be ${k}$ times: $r = {k}({base}) = {rr}$. With $r = {CUR[code]["choice" + L].strip("$")}$ the lines are parallel and there is no solution.'.replace("\\'", "'")) for L in need(code)})
F('M-SOTLE-268', {L: (None, rf'No solution needs proportional $x$- and $y$-coefficients: $\frac{{16}}{{4}} = 4$, so $q = 4(6) = 24$. With $q = {CUR["M-SOTLE-268"]["choice" + L].strip("$")}$ the lines intersect once.') for L in need('M-SOTLE-268')})
F('M-SOTLE-279', {L: (None, rf'Substitute $(-6, 3)$: $4(-6) + 3p = -36$ gives $p = -4$, and $-6q - 5(3) = 15$ gives $q = -5$. So $p + q = -9$, not ${CUR["M-SOTLE-279"]["choice" + L].strip("$")}$.') for L in need('M-SOTLE-279')})
F('M-SOTLE-282', {L: (None, rf'Substitute $(2, 2)$: $5(2) + 2p = -2$ gives $p = -6$, and $2q - 3(2) = -10$ gives $q = -2$. So $p + q = -8$, not ${CUR["M-SOTLE-282"]["choice" + L].strip("$")}$.') for L in need('M-SOTLE-282')})

# Residuals
for code, m_, b_, xv, yv in [('M-TVD-037', 5, 44, 7, 72), ('M-TVD-039', 2, 45, 8, 69), ('M-TVD-040', 2, 27, 4, 28)]:
    pred = m_ * xv + b_; res = yv - pred
    fill(code, [(str(-res), rf'This is predicted minus actual. A residual is actual minus predicted: ${yv} - {pred} = {res}$.'),
                (str(pred), rf'${pred}$ is the predicted value, ${m_}({xv}) + {b_}$. The residual is actual minus predicted: ${yv} - {pred} = {res}$.'),
                (str(yv), rf'${yv}$ is the actual value. Subtract the predicted value, ${pred}$, to get the residual.')])

# Probability tables
F('M-PRB-001', {'A': (r'\frac{17}{26}', r'$\frac{34}{52}$ is the probability of "Seniors" among "Bus" riders only. For a randomly chosen person from everyone, divide by the grand total: $\frac{34}{92}$.'),
                'B': (r'\frac{13}{23}', r'$\frac{52}{92}$ counts everyone who answered "Bus". The question requires both "Seniors" and "Bus": $\frac{34}{92}$.')})
F('M-PRB-006', {'A': (r'\frac{21}{25}', r'$\frac{42}{50}$ divides by the morning-shift total. The person is chosen from everyone, so divide by $123$: $\frac{42}{123}$.'),
                'B': (r'\frac{6}{13}', r'$\frac{42}{91}$ divides by the "Yes" total. The person is chosen from everyone, so divide by $123$.'),
                'C': (r'\frac{91}{123}', r'$\frac{91}{123}$ counts everyone who said "Yes". The question also requires "Morning shift": $\frac{42}{123}$.')})
F('M-PRB-010', {'A': (r'\frac{33}{47}', r'$\frac{33}{47}$ divides by the Grade 11 total. The person is chosen from everyone, so divide by $151$.'),
                'B': (r'\frac{3}{7}', r'$\frac{33}{77}$ divides by the "Dogs" total. The person is chosen from everyone, so divide by $151$.'),
                'C': (r'\frac{77}{151}', r'$\frac{77}{151}$ counts everyone who answered "Dogs". The question also requires "Grade 11": $\frac{33}{151}$.')})
F('M-PRB-014', {'C': (r'\frac{31}{51}', r'$\frac{31}{51}$ is the probability of "30 and over" given "Yes". Here the condition is "30 and over," so divide by that row total: $\frac{31}{43}$.'),
                'D': (r'\frac{12}{43}', r'$\frac{12}{43}$ is the probability of "No" in the "30 and over" group. The question asks for "Yes": $\frac{31}{43}$.')})
F('M-PRB-015', {'B': (r'\frac{31}{64}', r'$\frac{31}{64}$ is the probability of "Yes" given "Juniors." The condition here is "Yes," so divide by the "Yes" total, $48$.'),
                'C': (r'\frac{31}{107}', r'$\frac{31}{107}$ divides by everyone surveyed. Given "Yes," divide by the "Yes" total: $\frac{31}{48}$.'),
                'D': (r'\frac{17}{48}', r'$\frac{17}{48}$ is the probability of "Seniors" among "Yes." The question asks for "Juniors": $\frac{31}{48}$.')})
F('M-PRB-017', {'B': (r'\frac{1}{2}', r'$\frac{38}{76}$ is the probability of "Seniors" given "Car." The condition here is "Seniors," so divide by $46$: $\frac{38}{46}$.'),
                'C': (r'\frac{4}{23}', r'$\frac{8}{46}$ is the probability of "Bus" among Seniors. The question asks for "Car": $\frac{38}{46}$.'),
                'D': (r'\frac{19}{48}', r'$\frac{38}{96}$ divides by everyone surveyed. Given "Seniors," divide by the Seniors total, $46$.')})
F('M-PRB-021', {'B': (r'\frac{22}{61}', r'$\frac{22}{61}$ is the probability of "Car" given "Under 30." The condition here is "Car," so divide by the "Car" total, $80$.'),
                'C': (r'\frac{29}{40}', r'$\frac{58}{80}$ is the probability of "30 and over" among "Car." The question asks for "Under 30": $\frac{22}{80}$.')})
F('M-PRB-026', {'C': (r'\frac{28}{55}', r'$\frac{56}{110}$ is the probability of "Fail" given "30 and over." The condition here is "Fail," so divide by the "Fail" total, $84$.'),
                'D': (r'\frac{1}{3}', r'$\frac{28}{84}$ is the probability of "Under 30" among those who failed. The question asks for "30 and over": $\frac{56}{84}$.')})
F('M-PRB-029', {'B': (None, r'$7$ is the number of green marbles. There are $9$ red marbles out of $7 + 13 + 9 = 29$.'),
                'C': (r'\frac{9}{20}', r'$\frac{9}{20}$ divides by the number of marbles that are not red. Divide by all $29$ marbles.')})
F('M-PRB-046', {'B': (r'\frac{1}{5}', r'$\frac{1}{5}$ is the probability of landing on red. "Not red" is $1 - \frac{1}{5}$.'),
                'C': (r'\frac{1}{4}', r'$\frac{1}{4}$ is the ratio of red to not-red outcomes. The probability of not red is $1 - \frac{1}{5} = \frac{4}{5}$.')})
F('M-PRB-048', {'B': (r'\frac{2}{7}', r'$\frac{2}{7}$ is the probability of landing on red. "Not red" is $1 - \frac{2}{7}$.'),
                'C': (r'\frac{2}{5}', r'$\frac{2}{5}$ is the ratio of red to not-red outcomes. The probability of not red is $1 - \frac{2}{7} = \frac{5}{7}$.')})

# Percents
F('M-PCT-004', {'B': ('72', r'$72$ is $360 \div 5$, which treats $5\%$ as $\frac{1}{5}$. $5\% = 0.05$, so $0.05 \times 360 = 18$.'),
                'C': ('1800', r'$1800$ is $5 \times 360$. Convert the percent first: $5\% = 0.05$.')})
F('M-PCT-011', {'B': (r'\$10', r'$\$10$ is the amount of the decrease, $0.20 \times 50$. Subtract it from the original price: $50 - 10 = 40$.'),
                'C': (r'\$30', r'This subtracts $20$ dollars. A $20\%$ decrease is $0.20 \times 50 = 10$ dollars.')})
F('M-PCT-012', {'B': (r'\$20', r'$\$20$ is the amount of the increase, $0.40 \times 50$. Add it to the original price: $50 + 20 = 70$.'),
                'C': (r'\$30', r'$\$30$ is the price after a $40\%$ decrease. For an increase, multiply by $1.40$: $50 \times 1.40 = 70$.')})
F('M-PCT-015', {'B': (r'\$7.50', r'$\$7.50$ is the amount of the increase, $0.15 \times 50$. Add it to the original price: $50 + 7.50 = 57.50$.'),
                'D': (r'\$42.50', r'$\$42.50$ is the price after a $15\%$ decrease. For an increase, multiply by $1.15$.')})
F('M-PCT-028', {'B': (r'60\%', r'$30$ is $60\%$ of $50$. The decrease is $100\% - 60\% = 40\%$.'),
                'C': (r'67\%', r'$\frac{20}{30} \approx 67\%$ divides by the new price. Percent change divides by the original value: $\frac{20}{50} = 40\%$.')})
F('M-PCT-058', {'B': (r'500\%', r'$500\%$ is $\frac{150}{30}$, the ratio upside down. Use $\frac{\text{part}}{\text{whole}} = \frac{30}{150} = 0.2 = 20\%$.'),
                'C': (r'80\%', r'$80\%$ is the part of $150$ that is not $30$: $\frac{120}{150}$. The question asks what percent $30$ is: $\frac{30}{150} = 20\%$.')})

# Rates and units
F('M-RRP-001', {'B': (None, r'$2$ cups make only $24$ cookies. $48$ cookies is twice as many, so double the flour: $4$ cups.'),
                'C': ('26', r'$26$ adds $24$ to the flour amount. Use the rate: $\frac{2}{24} = \frac{x}{48}$, so $x = 4$.')})
F('M-RRP-015', {'B': ('46', r'$46$ is the number of words per minute, $\frac{368}{8}$. Multiply by $30$ minutes: $46 \times 30 = 1380$.'),
                'C': (None, r'$1656 = 46 \times 36$. Use the given time, $30$ minutes: $46 \times 30 = 1380$.')})
F('M-RRP-028', {'B': ('126000', r'$126{,}000$ converts kilometers to meters but not hours to seconds. Divide by $3{,}600$ seconds per hour: $\frac{126{,}000}{3{,}600} = 35$.'),
                'C': ('2100', r'$2100$ is meters per minute ($126{,}000 \div 60$). Divide by $60$ again to get meters per second: $35$.')})
for code, A in [('M-RRP-045', 180), ('M-RRP-047', 108), ('M-RRP-050', 135), ('M-RRP-051', 405)]:
    cands = [(str(A * 9), rf'${A*9}$ multiplies by $9$. A square yard is larger than a square foot, so divide: $1 \text{{ yd}}^2 = 9 \text{{ ft}}^2$, and ${A} \div 9 = {A // 9}$.'),
             (str(Fr(A, 6)) if A % 6 == 0 else f'{A/6:g}', rf'This divides by $6$. One square yard is $3 \times 3 = 9$ square feet, so divide by $9$: ${A} \div 9 = {A // 9}$.'),
             (str(A // 3), rf'${A // 3}$ divides by $3$, the conversion for length. For area, divide by $3^2 = 9$: ${A // 9}$.')]
    fill(code, cands)
F('M-RRP-055', {'A': ('9', r'$9$ is the average of $6$ and $12$. Working together is faster than either machine alone. Add rates: $\frac{1}{6} + \frac{1}{12} = \frac{1}{4}$ job per hour.'),
                'B': ('18', r'$18$ adds the two times. Add the rates instead: $\frac{1}{6} + \frac{1}{12} = \frac{1}{4}$ job per hour, so $4$ hours.')})

# Data sets
F('M-LEIOV-245', {'B': ('-256', r'This adds the denominators, as if $\frac{x}{3} + \frac{x}{5} = \frac{x}{8}$. Use the common denominator: $\frac{5x + 3x}{15} = \frac{8x}{15} = -32$.'),
                  'C': ('-480', r'$-480$ is $15 \times (-32)$, which is $8x$. Divide by $8$: $x = -60$.')})
F('M-LEIOV-246', {'B': ('196', r'This adds the denominators, as if $\frac{x}{3} + \frac{x}{4} = \frac{x}{7}$. Use the common denominator: $\frac{7x}{12} = 28$.'),
                  'C': ('336', r'$336$ is $12 \times 28$, which is $7x$. Divide by $7$: $x = 48$.')})
F('M-OVD-045', {'A': ('19', r'$19$ is $76 \div 4$, dividing by the number of rows. Divide the total, $76$, by the number of students, $2 + 3 + 7 + 7 = 19$: the mean is $4$.'),
                'B': (r'\frac{19}{4}', r'$\frac{19}{4}$ is the average of the frequencies. The mean value is $\frac{2(2) + 3(3) + 4(7) + 5(7)}{19} = \frac{76}{19} = 4$.')})
F('M-OVD-063', {L: (None, rf'The original sum is $6(12) = 72$; the remaining sum is $5(3.8) = 19$. The removed number is $72 - 19 = 53$, not ${CUR["M-OVD-063"]["choice" + L].strip("$")}$.') for L in need('M-OVD-063')})
F('M-OVD-066', {'A': ('77.5', r'$77.5$ averages the two means, which ignores that the teams have different sizes. Weight each mean: $\frac{26(70) + 24(85)}{50} = 77.2$.'),
                'B': ('77.8', r'This swaps the weights. The red team ($26$ members) has mean $70$: $\frac{26(70) + 24(85)}{50} = 77.2$.'),
                'C': (None, r'$69.4$ is below both team means. A combined mean must lie between $70$ and $85$.')})
F('M-OVD-068', {'C': ('3', r'$3$ is the middle of the listed values $1, 2, 3, 4, 6$, which ignores the frequencies. With $24$ values, the median is the average of the 12th and 13th: $\frac{3 + 4}{2}$.'),
                'D': (r'\frac{10}{3}', r'$\frac{10}{3}$ is the mean, $\frac{80}{24}$. The median is the average of the 12th and 13th values: $\frac{3 + 4}{2} = 3.5$.')})
