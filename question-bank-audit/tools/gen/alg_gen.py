"""New Algebra generators (5 topics)."""
from fractions import Fraction as F
from fmt import fr, poly, lin, plus, paren
from core import numq, textq

nz = lambda R, lo, hi: R.choice([v for v in range(lo, hi + 1) if v != 0])


def m(s):
    return f"${s}$"


def money(v):
    return f"\\${fr(v)}"


def lead(a):
    a = F(a)
    return '' if a == 1 else ('-' if a == -1 else fr(a))


def lineq(mm, b, v='x', y='y'):
    """y = mx + b as latex"""
    mm, b = F(mm), F(b)
    if mm == 0: return f"{y} = {fr(b)}"
    s = f"{y} = {lead(mm)}{v}"
    return s + plus(b)


# ============================================================ linear equations in one variable
def e1_two_step(R):
    a = nz(R, -9, 12); x = nz(R, -12, 12); b = nz(R, -20, 20); c = a * x + b
    eq = f"{poly([a, b])} = {c}"
    stem = R.choice([f"What value of $x$ satisfies the equation ${eq}$?", f"If ${eq}$, what is the value of $x$?", f"${eq}$\n\nWhat is the solution to the given equation?"])
    cands = [(F(c - b), f"This is the value of ${lead(a)}x$. Divide by ${a}$ to find $x$." if a not in (1,) else "Recheck the subtraction."),
             (F(c + b, a), f"To undo {'adding' if b > 0 else 'subtracting'} ${abs(b)}$, {'subtract' if b > 0 else 'add'} it on both sides; this moved it the wrong way."),
             (F(-x), "Check the sign: substitute your value into the original equation."),
             (F(c, a) - b, f"Undo the {'addition' if b > 0 else 'subtraction'} before dividing; the order of steps matters."),
             (F(c - b, -a), "Divide by the coefficient with its sign.")]
    if a == 1: cands = cands[1:]
    expl = (f"{'Subtract' if b > 0 else 'Add'} ${abs(b)}$ {'from' if b > 0 else 'to'} both sides: ${lead(a)}x = {c - b}$. "
            f"Divide both sides by ${a}$: $x = {fr(F(c - b, a))}$. "
            f"Check: ${a}({x}){plus(b)} = {c}$.").replace('$1(', '$(').replace('Divide both sides by $1$: ', 'So ')
    return numq('e1_two_step', 'easy', stem, F(x), cands, expl, R)


def e1_both_sides(R):
    a, c = R.sample([v for v in range(-9, 10) if v], 2); x = nz(R, -10, 10); b = nz(R, -15, 15); d = (a - c) * x + b
    eq = f"{poly([a, b])} = {poly([c, d])}"
    cands = [(F(d - b, a + c) if a + c else F(x + 3), f"Subtract ${poly([c, 0])}$ from both sides to collect the $x$-terms; adding it moves it the wrong way."),
             (F(d + b, a - c), "When you move the constant to the other side, change its sign."),
             (F(d - b), f"This is the value of ${poly([a - c, 0])}$. Divide by ${a - c}$."),
             (F(-x), "Check the sign by substituting into both sides.")]
    expl = (f"Subtract ${poly([c, 0])}$ from both sides: ${poly([a - c, b])} = {d}$. ".replace('$- ', '$-').replace('from both sides: $', 'from both sides: $')
            + f"Subtract ${fr(b)}$ from both sides: ${poly([a - c, 0])} = {d - b}$. "
            f"Divide by ${a - c}$: $x = {x}$. Check: both sides equal ${a * x + b}$.")
    return numq('e1_both_sides', 'medium', f"What is the solution to the equation ${eq}$?", F(x), cands, expl, R)


def e1_distribute(R):
    a = R.randint(2, 7); b = nz(R, -9, 9); c = R.randint(1, 6); d = nz(R, -9, 9); x = nz(R, -10, 10)
    if a == c: raise ValueError
    e = a * (x + b) - c * (x + d)
    eq = f"{a}({lin(-b)}) = {c}({lin(-d)}){plus(e)}".replace('= 1(', '= (')
    cands = [(F(e + c * d - a * b + 0, a - c) if False else F(e + d - b, a - c), "The number outside each set of parentheses multiplies both terms inside, including the constant."),
             (F(e + c * d + a * b, a - c), "Distribute carefully; check the sign of each constant term after distributing."),
             (F(e + c * d - a * b, a + c), "Collect the $x$-terms by subtracting the right side's $x$-term, not adding it."),
             (F(-x), "Check the sign by substituting into the original equation.")]
    expl = (f"Distribute: ${poly([a, a * b])} = {poly([c, c * d + e])}$. "
            f"Collect $x$-terms and constants: ${a - c}x = {c * d + e - a * b}$. "
            f"Divide: $x = {x}$.").replace('$1x', '$x')
    return numq('e1_distribute', 'medium', f"What value of $x$ satisfies ${eq}$?", F(x), cands, expl, R)


def e1_fractions(R):
    p, q = R.sample([2, 3, 4, 5, 6], 2); x = p * q * R.randint(1, 6) * R.choice([1, -1])
    c = F(x, p) + F(x, q)
    eq = f"\\frac{{x}}{{{p}}} + \\frac{{x}}{{{q}}} = {fr(c)}"
    cands = [(c * p * q / 2 if c * p * q / 2 != x else c * p, "Combine the fractions with a common denominator before solving."),
             (c * (p + q), f"Add the fractions correctly: $\\frac{{x}}{{{p}}} + \\frac{{x}}{{{q}}} = \\frac{{{p + q}x}}{{{p * q}}}$."),
             (c, "This is the value of the sum. Solve for $x$."),
             (c * p * q, f"Combining gives $\\frac{{{p + q}x}}{{{p * q}}}$, so divide by ${p + q}$ as well.")]
    expl = (f"Use the common denominator ${p * q}$: $\\frac{{{q}x}}{{{p * q}}} + \\frac{{{p}x}}{{{p * q}}} = \\frac{{{p + q}x}}{{{p * q}}}$. "
            f"So $\\frac{{{p + q}x}}{{{p * q}}} = {fr(c)}$, and ${p + q}x = {fr(c * p * q)}$. "
            f"Divide by ${p + q}$: $x = {x}$.")
    return numq('e1_fractions', 'medium', f"What is the solution to the equation ${eq}$?", F(x), cands, expl, R)


E1_WORD = [("A plumber charges a \\${f} service fee plus \\${r} per hour of work. A customer's bill was \\${t}. For how many hours did the plumber work?", 'hours'),
           ("A streaming service charges a one-time setup fee of \\${f} plus \\${r} per month. A customer has paid \\${t} in total. For how many months has the customer had the service?", 'months'),
           ("A tank contains {f} liters of water. Water is added at a rate of {r} liters per minute. After how many minutes will the tank contain {t} liters?", 'minutes'),
           ("Maya has \\${f} in savings and adds \\${r} each week. After how many weeks will she have \\${t} in savings?", 'weeks'),
           ("A school club has {f} members and gains {r} new members each month. After how many months will the club have {t} members?", 'months')]


def e1_word(R):
    tpl, unit = R.choice(E1_WORD); f = R.randint(5, 80); r = R.randint(3, 45); n = R.randint(3, 20); t = f + r * n
    prompt = tpl.format(f=f, r=r, t=t)
    cands = [(F(t, r), f"The total includes the starting amount of ${f}$. Subtract it before dividing by the rate."),
             (F(t + f, r), f"The starting amount is part of the total, so subtract it rather than adding it."),
             (F(t - f), f"This is the amount added over time. Divide by the rate per {unit[:-1]}."),
             (F(n + 1), f"Check: after ${n + 1}$ {unit}, the total would be ${f} + {r}({n + 1}) = {f + r * (n + 1)}$.")]
    cands = [c for c in cands if c[0] > 0]
    expl = (f"Let $n$ be the number of {unit}. The total is ${f} + {r}n = {t}$. "
            f"Subtract ${f}$: ${r}n = {t - f}$. "
            f"Divide by ${r}$: $n = {n}$.")
    return numq('e1_word', R.choice(['easy', 'easy', 'medium']), prompt, F(n), cands, expl, R)


def e1_scale(R):
    a = R.randint(2, 7); b = nz(R, -9, 9); x = nz(R, -8, 10); c = a * x + b; k = R.randint(2, 5)
    prompt = f"If ${poly([a, b])} = {c}$, what is the value of ${poly([k * a, k * b])}$?"
    ans = k * c
    cands = [(F(x), f"This is the value of $x$. The question asks for ${poly([k * a, k * b])}$."),
             (F(k * c - k * b + b) if k * c - k * b + b != ans else F(ans + 1), f"Multiplying the whole equation by ${k}$ multiplies the constant term too."),
             (F(k * a * x + b), f"Notice that ${poly([k * a, k * b])} = {k}({poly([a, b])})$. Multiply the constant by ${k}$ as well."),
             (F(c + k), f"${poly([k * a, k * b])}$ is ${k}$ times ${poly([a, b])}$, so multiply rather than add.")]
    expl = (f"Notice that ${poly([k * a, k * b])} = {k}({poly([a, b])})$. "
            f"Since ${poly([a, b])} = {c}$, the expression equals ${k}({c})$. "
            f"So ${poly([k * a, k * b])} = {ans}$.")
    return numq('e1_scale', 'medium', prompt, F(ans), cands, expl, R)


def e1_params(R):
    kind = R.choice(['none', 'inf'])
    if kind == 'none':
        a = R.randint(2, 9); s = R.randint(1, 6); b = nz(R, -9, 9); d = nz(R, -9, 9)
        if b == d: raise ValueError
        prompt = f"In the equation $(k + {s})x{plus(b)} = {a}x{plus(d)}$, $k$ is a constant. If the equation has no solution, what is the value of $k$?"
        ans = F(a - s)
        cands = [(F(a), f"This is the value needed for $k + {s}$, not for $k$."),
                 (F(a + s), f"Solve $k + {s} = {a}$ by subtracting ${s}$."),
                 (F(-a + s) if -a + s != a - s else F(a - s + 1), "No solution requires equal $x$-coefficients; check the sign when you solve for $k$."),
                 (F(d - b), "No solution depends on the $x$-coefficients being equal while the constants differ.")]
        expl = (f"An equation $px + q = rx + t$ has no solution when $p = r$ and $q \\ne t$. "
                f"Here the constants ${b}$ and ${d}$ are different, so we need $k + {s} = {a}$. "
                f"So $k = {a - s}$.")
        return numq('e1_params', 'hard', prompt, ans, cands, expl, R)
    a = R.randint(2, 8); b = nz(R, -9, 9); e = nz(R, -9, 9)
    c = a * b + e
    prompt = f"The equation ${a}({lin(-b)}){plus(e)} = {a}x + c$ has infinitely many solutions, where $c$ is a constant. What is the value of $c$?"
    cands = [(F(b + e), f"Distribute the ${a}$ to both terms inside the parentheses."),
             (F(a * b - e) if a * b - e != c else F(c + 2), "Combine the constants with their signs."),
             (F(a * b), f"Include the ${fr(e)}$ outside the parentheses."),
             (F(-c), "Check the sign of each constant after distributing.")]
    expl = (f"Distribute: ${a}({lin(-b)}){plus(e)} = {a}x{plus(a * b)}{plus(e)} = {a}x{plus(c)}$. "
            f"Infinitely many solutions means both sides are identical. "
            f"So $c = {c}$.")
    return numq('e1_params', 'hard', prompt, F(c), cands, expl, R)


def e1_literal(R):
    t = R.choice(['area', 'speed', 'temp', 'perim', 'interest'])
    if t == 'area':
        return textq('e1_literal', 'medium', r"The area $A$ of a trapezoid is given by $A = \frac{1}{2}h(b_1 + b_2)$. Which equation correctly expresses $h$ in terms of $A$, $b_1$, and $b_2$?",
                     r"$h = \dfrac{2A}{b_1 + b_2}$", [(r"$h = \dfrac{A}{2(b_1 + b_2)}$", r"To undo multiplying by $\frac{1}{2}$, multiply both sides by $2$; the $2$ goes in the numerator."),
                                                     (r"$h = 2A - (b_1 + b_2)$", r"$h$ is multiplied by $(b_1 + b_2)$, so divide by it rather than subtracting."),
                                                     (r"$h = \dfrac{2A}{b_1} + b_2$", r"Divide by the entire sum $b_1 + b_2$, not by $b_1$ alone.")],
                     r"Multiply both sides by $2$: $2A = h(b_1 + b_2)$. Divide both sides by $b_1 + b_2$: $h = \dfrac{2A}{b_1 + b_2}$.")
    if t == 'speed':
        return textq('e1_literal', 'easy', r"The distance $d$ traveled at a constant speed $r$ for time $t$ is given by $d = rt$. Which equation correctly expresses $t$ in terms of $d$ and $r$?",
                     r"$t = \dfrac{d}{r}$", [(r"$t = \dfrac{r}{d}$", r"Divide both sides by $r$ to isolate $t$; the distance stays in the numerator."),
                                             (r"$t = dr$", r"$t$ is multiplied by $r$, so undo that by dividing."),
                                             (r"$t = d - r$", r"$t$ is multiplied by $r$, not added to it.")],
                     r"Start with $d = rt$. Divide both sides by $r$: $\dfrac{d}{r} = t$. So $t = \dfrac{d}{r}$.")
    if t == 'temp':
        return textq('e1_literal', 'medium', r"The formula $K = C + 273$ converts a temperature $C$ in degrees Celsius to kelvins, $K$, and $F = \frac{9}{5}C + 32$ converts it to degrees Fahrenheit, $F$. Which equation expresses $C$ in terms of $F$?",
                     r"$C = \frac{5}{9}(F - 32)$", [(r"$C = \frac{9}{5}(F - 32)$", r"To undo multiplying by $\frac{9}{5}$, multiply by its reciprocal."),
                                                    (r"$C = \frac{5}{9}F - 32$", r"Subtract $32$ before multiplying by $\frac{5}{9}$, so that $\frac{5}{9}$ multiplies the whole difference."),
                                                    (r"$C = F - 273$", r"This is the kelvin conversion. Use the Fahrenheit formula.")],
                     r"Start with $F = \frac{9}{5}C + 32$. Subtract $32$: $F - 32 = \frac{9}{5}C$. Multiply by $\frac{5}{9}$: $C = \frac{5}{9}(F - 32)$.")
    if t == 'perim':
        return textq('e1_literal', 'easy', r"The perimeter $P$ of a rectangle with length $\ell$ and width $w$ is $P = 2\ell + 2w$. Which equation correctly expresses $\ell$ in terms of $P$ and $w$?",
                     r"$\ell = \dfrac{P - 2w}{2}$", [(r"$\ell = P - 2w$", r"This expression equals $2\ell$. Divide by $2$."),
                                                    (r"$\ell = \dfrac{P}{2} - 2w$", r"When you divide both sides by $2$, the $2w$ term is divided by $2$ too."),
                                                    (r"$\ell = \dfrac{P + 2w}{2}$", r"Subtract $2w$ from both sides to isolate the $\ell$-term.")],
                     r"Subtract $2w$ from both sides: $P - 2w = 2\ell$. Divide both sides by $2$: $\ell = \dfrac{P - 2w}{2}$.")
    return textq('e1_literal', 'hard', r"The amount $A$ in an account after simple interest is $A = P(1 + rt)$, where $P$ is the principal, $r$ is the annual rate, and $t$ is the time in years. Which equation correctly expresses $r$ in terms of $A$, $P$, and $t$?",
                 r"$r = \dfrac{A - P}{Pt}$", [(r"$r = \dfrac{A}{Pt} - P$", r"Divide by $P$ first: $\frac{A}{P} = 1 + rt$; then subtract $1$, not $P$."),
                                             (r"$r = \dfrac{A - 1}{Pt}$", r"Distribute: $A = P + Prt$. Subtract $P$, not $1$, from $A$."),
                                             (r"$r = \dfrac{A - P}{t}$", r"After subtracting $P$, the term is $Prt$, so divide by both $P$ and $t$.")],
                 r"Distribute: $A = P + Prt$. Subtract $P$: $A - P = Prt$. Divide by $Pt$: $r = \dfrac{A - P}{Pt}$.")


def e1_percent(R):
    p = R.choice([10, 20, 25, 30, 40, 50]); q = R.choice([5, 10, 15, 20])
    up = R.random() < 0.5
    # x increased by p% then decreased by k equals ... keep integer
    x = R.choice([40, 60, 80, 100, 120, 150, 200, 240])
    k = R.randint(5, 30)
    val = F(x * (100 + p), 100) - k
    if val.denominator != 1: raise ValueError
    prompt = f"A number is increased by ${p}\\%$, and then ${k}$ is subtracted from the result. The final value is ${fr(val)}$. What was the original number?"
    cands = [(F(fr(val + k)) if False else val + k, f"This is the value after the ${p}\\%$ increase. Divide by ${fr(F(100 + p, 100))}$ to undo it."),
             ((val - k) / F(100 + p, 100), f"Undo the subtraction by adding ${k}$, not subtracting it."),
             ((val + k) * F(100 - p, 100), f"Undo a ${p}\\%$ increase by dividing by ${fr(F(100 + p, 100))}$, not by taking ${p}\\%$ off."),
             (val / F(100 + p, 100) + k, "Undo the steps in reverse order: add back the subtracted amount first, then undo the increase.")]
    cands = [(F(v), h) for v, h in cands if F(v) > 0]
    expl = (f"Let $n$ be the original number. Then ${fr(F(100 + p, 100))}n - {k} = {fr(val)}$. "
            f"Add ${k}$: ${fr(F(100 + p, 100))}n = {fr(val + k)}$. "
            f"Divide by ${fr(F(100 + p, 100))}$: $n = {x}$.")
    return numq('e1_percent', 'hard', prompt, F(x), cands, expl, R)


# ============================================================ linear equations in two variables
def e2_point_k(R):
    mm = nz(R, -6, 6); b = nz(R, -12, 12); x0 = nz(R, -6, 8); k = mm * x0 + b
    if R.random() < 0.5:
        prompt = f"In the $xy$-plane, the point $({x0}, k)$ lies on the line ${lineq(mm, b)}$. What is the value of $k$?"
        cands = [(F(mm * x0 - b) if b else F(k + 1), "Include the constant term with its sign when you substitute."),
                 (F(mm + x0 + b), f"Multiply the slope by $x = {x0}$; do not add it."),
                 (F(-k), "Check the sign of each product after substituting."),
                 (F(mm * x0), "Add the $y$-intercept after multiplying.")]
        expl = f"Substitute $x = {x0}$: $k = {fr(mm)}({x0}){plus(b)}$. Compute: ${mm * x0}{plus(b)} = {k}$. So $k = {k}$."
        return numq('e2_point_k', 'easy', prompt, F(k), cands, expl, R)
    a, b2 = nz(R, -6, 8), nz(R, -6, 8); x0, y0 = nz(R, -6, 6), nz(R, -6, 6); C = a * x0 + b2 * y0
    prompt = f"In the $xy$-plane, the point $({x0}, k)$ lies on the line ${poly([a, 0])} {'+' if b2 > 0 else '-'} {lead(abs(b2))}y = {C}$. What is the value of $k$?"
    cands = [(F(C - a * x0), f"This is the value of ${fr(b2)}y$. Divide by ${b2}$."),
             (F(C + a * x0, b2), f"Subtract ${a}({x0})$ from both sides; check the sign."),
             (F(-y0), "Check the sign of your answer by substituting the point."),
             (F(C - a, b2) if F(C - a, b2) != y0 else F(y0 + 2), f"Substitute $x = {x0}$ into the $x$-term before solving.")]
    expl = f"Substitute $x = {x0}$: ${a}({x0}) {'+' if b2 > 0 else '-'} {abs(b2)}k = {C}$. So ${fr(b2)}k = {C - a * x0}$. Divide by ${b2}$: $k = {y0}$.".replace(' 1k', ' k')
    return numq('e2_point_k', 'medium', prompt, F(y0), cands, expl, R)


def e2_slope(R):
    x1, y1, x2, y2 = nz(R, -8, 8), nz(R, -9, 9), nz(R, -8, 8), nz(R, -9, 9)
    if x1 == x2 or y1 == y2: raise ValueError
    s = F(y2 - y1, x2 - x1)
    prompt = f"A line in the $xy$-plane passes through the points $({x1}, {y1})$ and $({x2}, {y2})$. What is the slope of the line?"
    cands = [(1 / s, "Slope is the change in $y$ divided by the change in $x$, not the reverse."),
             (-s, "Subtract the coordinates in the same order in the numerator and the denominator."),
             (F(y2 - y1), "This is the change in $y$. Divide it by the change in $x$."),
             (F(y2 + y1, x2 + x1) if x1 + x2 else s + 1, "Use differences of coordinates, not sums.")]
    expl = (f"Slope is $\\frac{{y_2 - y_1}}{{x_2 - x_1}}$. "
            f"Substitute: $\\frac{{{y2} - {paren(y1)}}}{{{x2} - {paren(x1)}}} = \\frac{{{y2 - y1}}}{{{x2 - x1}}}$. "
            f"So the slope is ${fr(s)}$.")
    return numq('e2_slope', 'easy', prompt, s, cands, expl, R)


def e2_line_through(R):
    mm = nz(R, -5, 5); b = nz(R, -10, 10); x1 = nz(R, -4, 4); x2 = x1 + R.randint(1, 4)
    p1, p2 = (x1, mm * x1 + b), (x2, mm * x2 + b)
    prompt = f"A line in the $xy$-plane passes through the points $({p1[0]}, {p1[1]})$ and $({p2[0]}, {p2[1]})$. Which equation represents the line?"
    correct = m(lineq(mm, b))
    wrong = [(m(lineq(-mm, b)), "The slope's sign must match how $y$ changes as $x$ increases between the two points."),
             (m(lineq(mm, p1[1])), f"${p1[1]}$ is the $y$-value at $x = {p1[0]}$, not at $x = 0$. Find the $y$-intercept."),
             (m(lineq(F(1, mm) if abs(mm) > 1 else mm + 2, b)), "Slope is the change in $y$ divided by the change in $x$.")]
    if p1[1] == b: wrong[1] = (m(lineq(mm, -b)), "Check the sign of the $y$-intercept by substituting a point.")
    expl = (f"Slope: $\\frac{{{p2[1]} - {paren(p1[1])}}}{{{p2[0]} - {paren(p1[0])}}} = {mm}$. "
            f"Use $y = {mm}x + b$ with $({p1[0]}, {p1[1]})$: ${p1[1]} = {mm}({p1[0]}) + b$, so $b = {b}$. "
            f"The equation is ${lineq(mm, b)}$.")
    return textq('e2_line_through', 'medium', prompt, correct, wrong, expl)


def e2_standard_slope(R):
    a, b = nz(R, -9, 9), nz(R, -9, 9); C = nz(R, -20, 20)
    if abs(a) == abs(b): raise ValueError
    s = F(-a, b)
    ask = R.choice(['slope', 'yint', 'xint'])
    eq = f"{poly([a, 0])} {'+' if b > 0 else '-'} {lead(abs(b))}y = {C}"
    if ask == 'slope':
        cands = [(F(a, b), "Solve for $y$: the $x$-term changes sign when you move it."), (F(-b, a), "The slope is $-\\frac{A}{B}$, not $-\\frac{B}{A}$."),
                 (F(a), "The $x$-coefficient is the slope only when the equation is solved for $y$."), (F(C, b), "This is the $y$-intercept.")]
        expl = f"Solve for $y$: ${lead(b)}y = {poly([-a, C])}$, so $y = {fr(s)}x{plus(F(C, b))}$. The slope is the coefficient of $x$. So the slope is ${fr(s)}$."
        return numq('e2_standard', 'medium', f"What is the slope of the line ${eq}$ in the $xy$-plane?", s, cands, expl, R)
    if ask == 'yint':
        v = F(C, b)
        cands = [(F(C, a), "This is the $x$-intercept. The $y$-intercept has $x = 0$."), (F(C), f"Set $x = 0$ and divide by the coefficient of $y$, ${b}$."),
                 (-v, "Check the sign when you divide by the coefficient of $y$."), (s, "This is the slope.")]
        expl = f"At the $y$-intercept, $x = 0$. Then ${lead(b)}y = {C}$. So $y = {fr(v)}$."
        return numq('e2_standard', 'easy', f"What is the $y$-coordinate of the $y$-intercept of the graph of ${eq}$ in the $xy$-plane?", v, cands, expl, R)
    v = F(C, a)
    cands = [(F(C, b), "This is the $y$-intercept. The $x$-intercept has $y = 0$."), (F(C), f"Set $y = 0$ and divide by the coefficient of $x$, ${a}$."),
             (-v, "Check the sign when you divide by the coefficient of $x$."), (s, "This is the slope.")]
    expl = f"At the $x$-intercept, $y = 0$. Then ${lead(a)}x = {C}$. So $x = {fr(v)}$."
    return numq('e2_standard', 'easy', f"What is the $x$-coordinate of the $x$-intercept of the graph of ${eq}$ in the $xy$-plane?", v, cands, expl, R)


E2_CTX = [('notebooks', 'pens', 'a store sells notebooks for \\${a} each and pens for \\${b} each', 'total sales'),
          ('adult tickets', 'child tickets', 'a theater sells adult tickets for \\${a} each and child tickets for \\${b} each', 'ticket revenue'),
          ('large boxes', 'small boxes', 'a mover packs large boxes that weigh {a} pounds each and small boxes that weigh {b} pounds each', 'total weight'),
          ('hours of tutoring', 'hours of babysitting', 'a student earns \\${a} per hour tutoring and \\${b} per hour babysitting', 'total earnings')]


def e2_model(R):
    xn, yn, ctx, tot = R.choice(E2_CTX); a, b = R.sample(range(2, 25), 2); T = R.randint(60, 400)
    unit = 'pounds' if 'pounds' in ctx else 'dollars'
    prompt = f"Suppose {ctx.format(a=a, b=b)}. The {tot} is ${T}$ {unit}. If $x$ is the number of {xn} and $y$ is the number of {yn}, which equation represents this situation?"
    correct = m(f"{a}x + {b}y = {T}")
    wrong = [(m(f"{b}x + {a}y = {T}"), f"$x$ is the number of {xn}, so it is multiplied by ${a}$."),
             (m(f"x + y = {T}"), f"${T}$ is a total in {unit}, so each count must be multiplied by its amount per item."),
             (m(f"{a}x + {b}y = {a + b}"), f"The right side is the {tot}, not the sum of the per-item amounts.")]
    expl = f"Each of the {xn} contributes ${a}$ {unit}, so $x$ of them contribute ${a}x$. Similarly, the {yn} contribute ${b}y$. The total is ${T}$, so ${a}x + {b}y = {T}$."
    return textq('e2_model', 'easy', prompt, correct, wrong, expl)


def e2_solve_context(R):
    xn, yn, ctx, tot = R.choice(E2_CTX); a, b = R.sample(range(2, 20), 2); x0, y0 = R.randint(2, 15), R.randint(2, 15); T = a * x0 + b * y0
    unit = 'pounds' if 'pounds' in ctx else 'dollars'
    prompt = f"Suppose {ctx.format(a=a, b=b)}. The equation ${a}x + {b}y = {T}$ represents a {tot} of ${T}$ {unit}, where $x$ is the number of {xn} and $y$ is the number of {yn}. If $x = {x0}$, what is the value of $y$?"
    cands = [(F(T, b), f"Subtract the amount from the {xn} first, then divide by ${b}$."),
             (F(T - a * x0), f"This is ${b}y$. Divide by ${b}$."),
             (F(T - x0, b) if F(T - x0, b) != y0 else F(y0 + 1), f"Substitute $x = {x0}$ into ${a}x$, which is ${a * x0}$."),
             (F(T + a * x0, b), f"Subtract ${a * x0}$ from both sides; do not add it.")]
    expl = f"Substitute $x = {x0}$: ${a}({x0}) + {b}y = {T}$. So ${b}y = {T} - {a * x0} = {T - a * x0}$. Divide by ${b}$: $y = {y0}$."
    return numq('e2_solve_context', 'medium', prompt, F(y0), cands, expl, R)


def e2_interpret(R):
    xn, yn, ctx, tot = R.choice(E2_CTX); a, b = R.sample(range(2, 25), 2); T = R.randint(80, 400)
    unit = 'pounds' if 'pounds' in ctx else 'dollars'
    which = R.choice(['a', 'by'])
    prompt = f"Suppose {ctx.format(a=a, b=b)}. The equation ${a}x + {b}y = {T}$ represents a {tot} of ${T}$ {unit}, where $x$ is the number of {xn} and $y$ is the number of {yn}. What does {'the number $' + str(a) + '$' if which == 'a' else 'the term $' + str(b) + 'y$'} represent?"
    SING = {'notebooks': 'notebook', 'pens': 'pen', 'adult tickets': 'adult ticket', 'child tickets': 'child ticket', 'large boxes': 'large box',
            'small boxes': 'small box', 'hours of tutoring': 'hour of tutoring', 'hours of babysitting': 'hour of babysitting'}
    per = ('weight, in pounds, of one' if unit == 'pounds' else 'amount, in dollars, for one')
    opts = {'a': f"The {per} {SING[xn]}",
            'by': f"The part of the {tot}, in {unit}, from the {yn}",
            'x': f"The number of {xn}", 'T': f"The {tot}, in {unit}, from both types combined"}
    correct = opts[which]
    hints = {'a': f"${a}$ multiplies $x$, so it is the amount per one of the {xn}.", 'by': f"${b}y$ is the amount per item times the number of {yn}.",
             'x': f"The number of {xn} is $x$ itself, not the number that multiplies it.", 'T': f"The combined {tot} is ${T}$, the whole right side."}
    wrong = [(opts[k], hints[k]) for k in opts if k != which]
    expl = (f"In ${a}x + {b}y = {T}$, ${a}$ is the {per} {SING[xn]}, and $x$ is how many there are. "
            f"So ${a}x$ is the part of the total from the {xn} and ${b}y$ is the part from the {yn}. "
            f"Therefore the answer is: {correct[0].lower() + correct[1:]}.")
    return textq('e2_interpret', 'medium', prompt, correct, wrong, expl)


def e2_perp(R):
    a, b = nz(R, -6, 6), nz(R, -6, 6); x0, y0 = nz(R, -6, 6), nz(R, -6, 6)
    s = F(-a, b); ps = -1 / s if s != 0 else None
    if ps is None or abs(a) == abs(b): raise ValueError
    bint = y0 - ps * x0
    eq = f"{poly([a, 0])} {'+' if b > 0 else '-'} {lead(abs(b))}y = {R.randint(1, 20)}"
    para = R.random() < 0.4
    sl = s if para else ps; bb = y0 - sl * x0
    prompt = f"Line $k$ is {'parallel' if para else 'perpendicular'} to the line ${eq}$ and passes through the point $({x0}, {y0})$. What is the $y$-intercept of line $k$?"
    other = y0 - (ps if para else s) * x0
    cands = [(other, "Parallel lines have equal slopes; perpendicular lines have negative reciprocal slopes. Check which applies." ),
             (F(y0), f"${y0}$ is the $y$-value at $x = {x0}$, not at $x = 0$."),
             (y0 + sl * x0, "Solve $" + str(y0) + " = m(" + str(x0) + ") + b$ for $b$ by subtracting $m(" + str(x0) + ")$."),
             (y0 - (-sl) * x0, "Check the sign of the slope you used.")]
    expl = (f"The given line has slope ${fr(s)}$, so line $k$ has slope ${fr(sl)}$. "
            f"Substitute the point into $y = {fr(sl)}x + b$: ${y0} = {fr(sl)}({x0}) + b$. "
            f"So $b = {fr(bb)}$.")
    return numq('e2_perp', 'hard', prompt, bb, cands, expl, R)


def e2_triangle_area(R):
    p, q = R.randint(2, 12), R.randint(2, 12); L = p * q * R.choice([1, 2])
    a, b = L // p, L // q  # intercepts p and q: ax + by = L
    if a * p != L or b * q != L: raise ValueError
    area = F(p * q, 2)
    prompt = f"The graph of ${a}x + {b}y = {L}$ in the $xy$-plane, together with the $x$-axis and the $y$-axis, forms a triangle. What is the area of the triangle?".replace('1x', 'x').replace(' 1y', ' y')
    cands = [(F(p * q), "This is the product of the intercepts. The area of a triangle is half of base times height."),
             (F(p + q), "Multiply the intercepts and take half; do not add them."),
             (F(a * b, 2), "Use the intercepts, not the coefficients."),
             (F(L), "Find the intercepts by setting $x = 0$ and then $y = 0$.")]
    expl = f"The $x$-intercept is $\\frac{{{L}}}{{{a}}} = {p}$ and the $y$-intercept is $\\frac{{{L}}}{{{b}}} = {q}$. The triangle has legs ${p}$ and ${q}$. Its area is $\\frac{{1}}{{2}}({p})({q}) = {fr(area)}$."
    return numq('e2_triangle_area', 'hard', prompt, area, cands, expl, R)


# ============================================================ linear functions
def lf_eval(R):
    a = nz(R, -9, 9); b = nz(R, -15, 15); x0 = nz(R, -8, 8); v = a * x0 + b
    prompt = f"The function $f$ is defined by $f(x) = {poly([a, b])}$. What is the value of $f({x0})$?"
    cands = [(F(a * x0 - b), "Keep the sign of the constant term when you substitute."), (F(a + x0 + b), "Multiply the coefficient by the input; do not add it."),
             (F(-v), "Check the signs after substituting a negative number." if x0 < 0 or a < 0 else "Recheck the arithmetic."), (F(a * x0), "Include the constant term.")]
    expl = f"Substitute ${x0}$ for $x$: $f({x0}) = {a}({x0}){plus(b)}$. Compute: ${a * x0}{plus(b)} = {v}$. So $f({x0}) = {v}$."
    return numq('lf_eval', 'easy', prompt, F(v), cands, expl, R)


def lf_solve(R):
    a = nz(R, -9, 9); b = nz(R, -15, 15); x0 = nz(R, -10, 10); v = a * x0 + b
    prompt = f"The function $f$ is defined by $f(x) = {poly([a, b])}$. For what value of $x$ is $f(x) = {v}$?"
    cands = [(F(a * v + b), f"This is $f({v})$. The question asks for the input that gives an output of ${v}$."), (F(v - b), f"This is the value of ${lead(a)}x$. Divide by ${a}$."),
             (F(v + b, a), "Undo the constant with the opposite operation."), (F(-x0), "Check the sign by substituting.")]
    expl = f"Set ${poly([a, b])} = {v}$. Then ${lead(a)}x = {v - b}$. Divide by ${a}$: $x = {x0}$."
    return numq('lf_solve', 'easy', prompt, F(x0), cands, expl, R)


def lf_two_points(R):
    a = nz(R, -7, 7); b = nz(R, -15, 15); x1 = R.randint(-4, 4); x2 = x1 + R.randint(1, 5); x3 = x2 + R.randint(1, 6)
    f = lambda x: a * x + b
    prompt = f"For the linear function $f$, $f({x1}) = {f(x1)}$ and $f({x2}) = {f(x2)}$. What is the value of $f({x3})$?"
    cands = [(F(f(x2) + a * (x3 - x1)), f"Measure the change in $x$ from the point you start at; from $x = {x2}$ to $x = {x3}$ is ${x3 - x2}$."),
             (F(f(x2) + (f(x2) - f(x1))), f"The output changes by the slope for each unit increase in $x$, not by the same total amount each step."),
             (F(f(x3) + a), "Recheck the number of units between the inputs."),
             (F(f(x3) - 2 * a), "Recompute the slope: change in output divided by change in input.")]
    expl = (f"The slope is $\\frac{{{f(x2)} - {paren(f(x1))}}}{{{x2} - {paren(x1)}}} = {a}$. "
            f"From $x = {x2}$ to $x = {x3}$, the input increases by ${x3 - x2}$, so the output changes by ${a}({x3 - x2}) = {a * (x3 - x2)}$. "
            f"So $f({x3}) = {f(x2)}{plus(a * (x3 - x2))} = {f(x3)}$.")
    return numq('lf_two_points', 'medium', prompt, F(f(x3)), cands, expl, R)


LF_CTX = [('a car rental costs', 'dollars', 'day', 'a fixed fee', 'per day', 'rent'),
          ('a phone plan costs', 'dollars', 'gigabyte of data used', 'a monthly base fee', 'per gigabyte', 'use'),
          ('a candle has a height, in centimeters, of', 'centimeters', 'hour it burns', 'its starting height', 'each hour', 'burn')]


def lf_build(R):
    a = R.randint(2, 30); b = R.randint(10, 90)
    who = R.choice([('A gym charges a joining fee of \\$' + str(b) + ' plus \\$' + str(a) + ' per month.', 'C(m)', 'm', 'the total cost, in dollars, after $m$ months', 1),
                    ('A tree is ' + str(b) + ' inches tall and grows ' + str(a) + ' inches per year.', 'H(t)', 't', 'the height, in inches, after $t$ years', 1),
                    ('A water tank holds ' + str(b * 10) + ' gallons and drains at ' + str(a) + ' gallons per hour.', 'W(h)', 'h', 'the gallons remaining after $h$ hours', -1)])
    text, fn, v, desc, sg = who
    B = b * 10 if sg < 0 else b
    correct = m(f"{fn} = {poly([sg * a, B], v)}")
    wrong = [(m(f"{fn} = {poly([B, sg * a], v)}"), "The rate multiplies the variable, and the starting amount is the constant."),
             (m(f"{fn} = {poly([-sg * a, B], v)}"), "Check whether the quantity increases or decreases over time."),
             (m(f"{fn} = {poly([sg * a, -B], v)}"), "The starting amount is added, not subtracted.")]
    expl = f"The starting amount, ${B}$, is the value when ${v} = 0$, so it is the constant term. The amount changes by ${a}$ each unit of ${v}$, {'increasing' if sg > 0 else 'decreasing'}, so the coefficient of ${v}$ is ${sg * a}$. So ${fn} = {poly([sg * a, B], v)}$."
    return textq('lf_build', 'easy', f"{text} Which function gives {desc}?", correct, wrong, expl)


def lf_interpret(R):
    a = R.randint(2, 30); b = R.randint(20, 300); sg = R.choice([1, -1])
    ctx = R.choice([('V(t)', 'the value, in dollars, of a savings account $t$ weeks after it was opened', 'week', 'dollars'),
                    ('N(d)', 'the number of pages of a book a student has left to read $d$ days after starting', 'day', 'pages'),
                    ('T(m)', 'the temperature, in degrees Fahrenheit, of an oven $m$ minutes after it was turned on', 'minute', 'degrees')])
    fn, desc, per, unit = ctx
    if 'pages' in desc: sg = -1
    if 'oven' in desc: sg = 1
    v = fn[2]
    which = R.choice(['slope', 'const'])
    prompt = f"The function ${fn} = {poly([sg * a, b], v)}$ gives {desc}. What is the best interpretation of {'$' + str(a) + '$' if which == 'slope' else '$' + str(b) + '$'} in this context?"
    opts = {'slope': f"The amount changes by ${a}$ {unit} each {per}, {'increasing' if sg > 0 else 'decreasing'}.",
            'const': f"The amount at the start, when ${v} = 0$, is ${b}$ {unit}.",
            'wrongdir': f"The amount changes by ${a}$ {unit} each {per}, {'decreasing' if sg > 0 else 'increasing'}.",
            'total': f"After ${a}$ {per}s, the amount is ${b}$ {unit}."}
    hints = {'slope': f"${a}$ multiplies ${v}$, so it is a rate per {per}; ${b}$ is the starting amount.",
             'const': f"${b}$ is the value when ${v} = 0$; the rate is the coefficient of ${v}$.",
             'wrongdir': "The sign of the coefficient of the variable tells you whether the amount goes up or down.",
             'total': "The function's numbers are a rate and a starting value, not a pair of input and output."}
    correct = opts[which]
    wrong = [(opts[k], hints[k]) for k in opts if k != which][:3]
    expl = f"In ${fn} = {poly([sg * a, b], v)}$, the constant ${b}$ is the value when ${v} = 0$. The coefficient ${sg * a}$ is the change per {per}. So: {correct[0].lower() + correct[1:]}"
    return textq('lf_interpret', 'medium', prompt, correct, wrong, expl)


def lf_diff(R):
    a = nz(R, -9, 9); b = nz(R, -12, 12); h1, h2 = R.randint(1, 6), R.randint(1, 6)
    prompt = f"For the function $f(x) = {poly([a, b])}$, what is the value of $f(x + {h1}) - f(x - {h2})$?"
    ans = a * (h1 + h2)
    cands = [(F(a * (h1 - h2)) if h1 != h2 else F(0), f"The inputs $x + {h1}$ and $x - {h2}$ differ by ${h1 + h2}$, not ${abs(h1 - h2)}$."),
             (F(h1 + h2), "This is the difference of the inputs. Multiply it by the slope."),
             (F(a), "This is the slope. Multiply it by the difference of the inputs."),
             (F(a * (h1 + h2) + 2 * b), "The constant term cancels when you subtract.")]
    expl = f"$f(x + {h1}) = {a}(x + {h1}){plus(b)}$ and $f(x - {h2}) = {a}(x - {h2}){plus(b)}$. Subtracting, the $x$-terms and the constants cancel, leaving ${a}({h1}) - {a}(-{h2}) = {a}({h1 + h2})$. So the value is ${ans}$."
    return numq('lf_diff', 'medium', prompt, F(ans), cands, expl, R)


def lf_breakeven(R):
    f1, r1 = R.randint(5, 60), R.randint(2, 12); r2 = r1 + R.randint(1, 8); n = R.randint(2, 20); f2 = f1 + (r1 - r2) * n
    if f2 < 0: raise ValueError
    prompt = f"Plan A costs \\${f1} plus \\${r1} per visit. Plan B costs \\${f2} plus \\${r2} per visit. For how many visits do the two plans cost the same total amount?"
    cands = [(F(f1 - f2), "This is the difference in fixed fees. Divide it by the difference in per-visit costs."),
             (F(f1 + f2, r1 + r2), "Set the two costs equal and collect like terms; subtract, do not add."),
             (F(n + 1), f"Check: with ${n + 1}$ visits, Plan A costs \\${f1 + r1 * (n + 1)} and Plan B costs \\${f2 + r2 * (n + 1)}."),
             (F(f1 - f2, r1) if F(f1 - f2, r1) != n else F(n + 2), "Divide by the difference in per-visit costs, not by one plan's rate.")]
    expl = f"Set the costs equal: ${f1} + {r1}v = {f2} + {r2}v$. Collect terms: ${f1 - f2} = {r2 - r1}v$. So $v = {n}$."
    return numq('lf_breakeven', 'medium', prompt, F(n), cands, expl, R)


def lf_compose(R):
    a = nz(R, -5, 5); b = nz(R, -9, 9); x0 = nz(R, -4, 4)
    f = lambda x: a * x + b; ans = f(f(x0))
    prompt = f"The function $f$ is defined by $f(x) = {poly([a, b])}$. What is the value of $f(f({x0}))$?"
    cands = [(F(f(x0)), "This is $f(" + str(x0) + ")$. Use it as the input of $f$ again."), (F(f(x0) * f(x0)), "$f(f(x))$ means applying $f$ twice, not squaring the output."),
             (F(a * a * x0), "Include the constant term each time you apply $f$."), (F(f(x0) + b), "Multiply the new input by the coefficient too.")]
    expl = f"First, $f({x0}) = {a}({x0}){plus(b)} = {f(x0)}$. Then $f({f(x0)}) = {a}({f(x0)}){plus(b)} = {ans}$. So $f(f({x0})) = {ans}$."
    return numq('lf_compose', 'medium', prompt, F(ans), cands, expl, R)


def lf_ab(R):
    a = nz(R, -6, 6); b = nz(R, -12, 12); x1, x2 = R.sample(range(-4, 7), 2)
    f = lambda x: a * x + b
    what = R.choice(['a + b', 'b - a', 'ab'])
    ans = {'a + b': a + b, 'b - a': b - a, 'ab': a * b}[what]
    prompt = f"The linear function $f(x) = ax + b$ satisfies $f({x1}) = {f(x1)}$ and $f({x2}) = {f(x2)}$, where $a$ and $b$ are constants. What is the value of ${what}$?"
    alts = {'a + b': a + b, 'b - a': b - a, 'a - b': a - b, 'ab': a * b}
    cands = [(F(v), f"This is ${k}$. The question asks for ${what}$.") for k, v in alts.items() if k != what] + [(F(f(x1)), "Find $a$ from the change in output over the change in input, then find $b$.")]
    expl = f"The slope is $a = \\frac{{{f(x2)} - {paren(f(x1))}}}{{{x2} - {paren(x1)}}} = {a}$. Then $f({x1}) = {a}({x1}) + b = {f(x1)}$, so $b = {b}$. So ${what} = {ans}$."
    return numq('lf_ab', 'hard', prompt, F(ans), cands, expl, R)


def lf_table(R):
    a = nz(R, -6, 6); b = nz(R, -10, 10); xs = sorted(R.sample(range(-3, 8), 4)); f = lambda x: a * x + b
    hide = R.randint(1, 3)
    cells = [str(f(x)) if i != hide else 'k' for i, x in enumerate(xs)]
    tab = f"$$\\begin{{array}}{{|c|c|c|c|c|}}\\hline x & {' & '.join(map(str, xs))} \\\\ \\hline f(x) & {' & '.join(cells)} \\\\ \\hline\\end{{array}}$$"
    prompt = f"The table shows values of the linear function $f$.\n\n{tab}\n\nWhat is the value of $k$?"
    ans = f(xs[hide])
    cands = [(F(ans + a), "Use the rate of change from two known values and apply it for the exact change in $x$."),
             (F(ans - a), "Recheck how many units $x$ changes between the columns; they may not be evenly spaced."),
             (F(f(xs[hide - 1]) + (f(xs[-1]) - f(xs[0])) // 3) if (f(xs[hide - 1]) + (f(xs[-1]) - f(xs[0])) // 3) != ans else F(ans + 2 * a), "The $x$-values are not equally spaced, so the outputs do not change by equal steps."),
             (F(-ans) if ans else F(a), "Check the sign of the rate of change.")]
    expl = f"From two known columns, the rate of change is $\\frac{{{f(xs[-1])} - {paren(f(xs[0]))}}}{{{xs[-1]} - {paren(xs[0])}}} = {a}$. So $f(x) = {poly([a, b])}$. Then $k = f({xs[hide]}) = {ans}$."
    return numq('lf_table', 'medium', prompt, F(ans), cands, expl, R)


# ============================================================ linear inequalities
def li_solve(R):
    a = nz(R, -8, 8); b = nz(R, -15, 15); x0 = F(R.randint(-10, 10)); c = a * x0 + b
    sym = R.choice(['<', '>', '\\leq', '\\geq'])
    flip = {'<': '>', '>': '<', '\\leq': '\\geq', '\\geq': '\\leq'}
    res = sym if a > 0 else flip[sym]
    prompt = f"Which inequality is equivalent to ${poly([a, b])} {sym} {fr(c)}$?"
    correct = m(f"x {res} {fr(x0)}")
    wrong = [(m(f"x {flip[res]} {fr(x0)}"), "Dividing by a negative number reverses the inequality symbol; dividing by a positive number does not." ),
             (m(f"x {res} {fr(F(c + b, a))}"), "Undo the constant term with the opposite operation."),
             (m(f"x {res} {fr(c - b)}"), f"After moving the constant, divide by the coefficient ${a}$.")]
    if a == 1: wrong[2] = (m(f"x {res} {fr(-x0)}"), "Check the sign when you move the constant.")
    expl = f"{'Subtract' if b > 0 else 'Add'} ${abs(b)}$: ${lead(a)}x {sym} {fr(c - b)}$. Divide by ${a}${', reversing the symbol because it is negative' if a < 0 else ''}: $x {res} {fr(x0)}$."
    return textq('li_solve', 'medium' if a < 0 else 'easy', prompt, correct, wrong, expl)


def li_budget(R):
    fee = R.randint(5, 60); rate = R.randint(3, 25); budget = fee + rate * R.randint(4, 20) + R.randint(1, rate - 1)
    ans = (budget - fee) // rate
    thing = R.choice(['tickets to a fair', 'hours of court rental', 'art classes', 'rides at an amusement park'])
    prompt = f"A customer pays a one-time fee of \\${fee} plus \\${rate} for each of the {thing}. The customer can spend at most \\${budget}. What is the greatest number of {thing} the customer can buy?"
    cands = [(F(ans + 1), f"Check: ${ans + 1}$ of them cost \\${fee + rate * (ans + 1)} in total, which is more than \\${budget}."),
             (F(budget // rate), "Subtract the one-time fee before dividing by the price of each."),
             (F((budget + fee) // rate), "The fee is part of the spending, so subtract it."),
             (F(ans - 1), "Check whether one more still fits within the budget.")]
    expl = f"Write the inequality ${fee} + {rate}n \\leq {budget}$. Subtract ${fee}$: ${rate}n \\leq {budget - fee}$. Divide: $n \\leq {fr(F(budget - fee, rate))}$, so the greatest whole number is ${ans}$."
    return numq('li_budget', 'medium', prompt, F(ans), cands, expl, R)


def li_model(R):
    fee, rate, lim = R.randint(5, 50), R.randint(2, 20), R.randint(60, 300)
    kind = R.choice([('at most', '\\leq'), ('no more than', '\\leq'), ('at least', '\\geq'), ('more than', '>'), ('less than', '<')])
    words, sym = kind
    ctx = R.choice([(f"A bowling alley charges \\${fee} for shoe rental plus \\${rate} per game.", 'g', 'games', 'cost'),
                    (f"A fundraiser has already raised \\${fee} and earns \\${rate} for each shirt sold.", 's', 'shirts sold', 'amount raised'),
                    (f"A delivery van weighs {fee * 10} pounds empty, and each package adds {rate} pounds.", 'p', 'packages', 'total weight')])
    text, v, nm, tot = ctx
    base = fee * 10 if 'van' in text else fee
    flip = {'\\leq': '\\geq', '\\geq': '\\leq', '>': '<', '<': '>'}
    prompt = f"{text} The {tot} must be {words} ${lim}$. Which inequality represents the possible numbers of {nm}, ${v}$?"
    correct = m(f"{base} + {rate}{v} {sym} {lim}")
    wrong = [(m(f"{base} + {rate}{v} {flip[sym]} {lim}"), f"\"{words.capitalize()}\" sets a {'maximum' if sym in ('\\leq', '<') else 'minimum'}; check the direction of the symbol."),
             (m(f"{rate} + {base}{v} {sym} {lim}"), f"The amount per item multiplies ${v}$; the one-time amount is the constant."),
             (m(f"{rate}({v} + {base}) {sym} {lim}"), "The one-time amount is not multiplied by the rate.")]
    expl = f"The {tot} is the one-time amount plus the rate times ${v}$: ${base} + {rate}{v}$. \"{words.capitalize()}\" ${lim}$ translates to ${sym}$ ${lim}$. So ${base} + {rate}{v} {sym} {lim}$."
    return textq('li_model', 'easy', prompt, correct, wrong, expl)


def li_compound(R):
    a = nz(R, -5, 6); b = nz(R, -9, 9); lo_x, hi_x = sorted(R.sample(range(-8, 10), 2))
    lo, hi = a * lo_x + b, a * hi_x + b
    if a < 0: lo, hi = hi, lo
    prompt = f"Which of the following is equivalent to ${lo} < {poly([a, b])} < {hi}$?"
    correct = m(f"{lo_x} < x < {hi_x}")
    wrong = [(m(f"{fr(F(lo + b, a))} < x < {fr(F(hi + b, a))}" if a > 0 else f"{fr(F(hi + b, a))} < x < {fr(F(lo + b, a))}"), "Undo the constant term with the opposite operation in all three parts."),
             (m(f"{lo - b} < x < {hi - b}"), f"After moving the constant, divide all three parts by ${a}$." if a != 1 else "Recheck the arithmetic."),
             (m(f"x < {lo_x} \\text{{ or }} x > {hi_x}"), "A compound inequality of the form $p < \\ldots < q$ describes values between two bounds.")]
    if a < 0:
        wrong[1] = (m(f"{-hi_x} < x < {-lo_x}"), "When dividing by a negative number, reverse the symbols, and keep track of the signs of the bounds.")
    expl = (f"{'Subtract' if b > 0 else 'Add'} ${abs(b)}$ in all three parts: ${lo - b} < {lead(a)}x < {hi - b}$. "
            f"Divide all parts by ${a}${', which reverses the symbols' if a < 0 else ''}. "
            f"The result is ${lo_x} < x < {hi_x}$.")
    return textq('li_compound', 'medium', prompt, correct, wrong, expl)


def li_count(R):
    a = R.randint(2, 5); b = nz(R, -9, 9); L, U = R.randint(-15, 5), R.randint(8, 30)
    import math
    lo = F(L - b, a); hi = F(U - b, a)
    ints = [x for x in range(math.floor(lo) - 1, math.ceil(hi) + 2) if lo < x <= hi]
    ans = len(ints)
    if ans < 2: raise ValueError
    prompt = f"How many integers $x$ satisfy ${L} < {poly([a, b])} \\leq {U}$?"
    cands = [(F(ans + 1), "One endpoint is not included, because its symbol is strict. Recount."),
             (F(ans - 1), "The right endpoint symbol is $\\leq$; include an integer there if it is allowed."),
             (F(U - L), "This counts possible values of the expression, not of $x$. Solve for $x$ first."),
             (F(ans + 2), "Solve the inequality for $x$ first, then count only the integers between the bounds.")]
    expl = f"Subtract ${fr(b)}$ from all parts and divide by ${a}$: ${fr(lo)} < x \\leq {fr(hi)}$. The integers are ${ints[0]}$ through ${ints[-1]}$. There are ${ans}$ of them."
    return numq('li_count', 'hard', prompt, F(ans), cands, expl, R)


def li_point(R):
    a1, b1, a2, b2 = nz(R, -4, 4), nz(R, -4, 4), nz(R, -4, 4), nz(R, -4, 4)
    pts = [(x, y) for x in range(-5, 6) for y in range(-5, 6)]
    c1 = R.randint(-6, 10); c2 = R.randint(-6, 10)
    ok = lambda p: a1 * p[0] + b1 * p[1] <= c1 and a2 * p[0] + b2 * p[1] > c2
    good = [p for p in pts if ok(p)]; bad1 = [p for p in pts if not (a1 * p[0] + b1 * p[1] <= c1) and a2 * p[0] + b2 * p[1] > c2]
    bad2 = [p for p in pts if a1 * p[0] + b1 * p[1] <= c1 and not (a2 * p[0] + b2 * p[1] > c2)]
    if not good or len(bad1) < 2 or len(bad2) < 2: raise ValueError
    g = R.choice(good); w = R.sample(bad1, 2) + R.sample(bad2, 1) if R.random() < 0.5 else R.sample(bad1, 1) + R.sample(bad2, 2)
    i1 = f"{poly([a1, 0])} {'+' if b1 > 0 else '-'} {lead(abs(b1))}y \\leq {c1}"
    i2 = f"{poly([a2, 0])} {'+' if b2 > 0 else '-'} {lead(abs(b2))}y > {c2}"
    prompt = f"Which point $(x, y)$ is a solution to the system of inequalities ${i1}$ and ${i2}$?"
    def hint(p):
        if not (a1 * p[0] + b1 * p[1] <= c1):
            return f"Check the first inequality: ${a1}({p[0]}) + {paren(b1)}({p[1]}) = {a1 * p[0] + b1 * p[1]}$, which is not less than or equal to ${c1}$."
        return f"Check the second inequality: ${a2}({p[0]}) + {paren(b2)}({p[1]}) = {a2 * p[0] + b2 * p[1]}$, which is not greater than ${c2}$."
    wrong = [(m(f"({p[0]}, {p[1]})"), hint(p)) for p in w]
    expl = (f"A solution must satisfy both inequalities. For $({g[0]}, {g[1]})$: ${a1}({g[0]}) + {paren(b1)}({g[1]}) = {a1 * g[0] + b1 * g[1]} \\leq {c1}$ is true, "
            f"and ${a2}({g[0]}) + {paren(b2)}({g[1]}) = {a2 * g[0] + b2 * g[1]} > {c2}$ is true. So $({g[0]}, {g[1]})$ is a solution.")
    return textq('li_point', 'medium', prompt, m(f"({g[0]}, {g[1]})"), wrong, expl)


def li_mix_max(R):
    pa, pb = R.randint(3, 15), R.randint(16, 40); N = R.randint(15, 40); Bud = R.randint(N * pa + pb, N * pb - pb)
    # maximize expensive items y: pa(N - y) + pb*y <= Bud with total exactly N
    import math
    y = math.floor(F(Bud - pa * N, pb - pa))
    if y < 1 or y >= N: raise ValueError
    item = R.choice([('basic shirts', 'premium shirts'), ('paperback books', 'hardcover books'), ('standard tickets', 'VIP tickets')])
    prompt = f"A club must buy exactly ${N}$ items, choosing between {item[0]} that cost \\${pa} each and {item[1]} that cost \\${pb} each. The club can spend at most \\${Bud}. What is the greatest number of {item[1]} the club can buy?"
    cands = [(F(y + 1), f"Check: ${y + 1}$ {item[1]} and ${N - y - 1}$ {item[0]} cost \\${pb * (y + 1) + pa * (N - y - 1)}, more than \\${Bud}."),
             (F(Bud // pb), f"The club must also buy {item[0]} to reach ${N}$ items; include their cost."),
             (F(y - 1), "Check whether one more still fits within the budget."),
             (F(N), "Buying only the expensive item would exceed the budget.")]
    expl = (f"Let $y$ be the number of {item[1]}. Then there are ${N} - y$ {item[0]}, so ${pa}({N} - y) + {pb}y \\leq {Bud}$. "
            f"Simplify: ${pa * N} + {pb - pa}y \\leq {Bud}$, so $y \\leq {fr(F(Bud - pa * N, pb - pa))}$. "
            f"The greatest whole number is ${y}$.")
    return numq('li_mix_max', 'hard', prompt, F(y), cands, expl, R)


# ============================================================ systems of linear equations
def sy_solve(R):
    x, y = nz(R, -8, 8), nz(R, -8, 8)
    a1, b1, a2, b2 = nz(R, -6, 6), nz(R, -6, 6), nz(R, -6, 6), nz(R, -6, 6)
    if a1 * b2 - a2 * b1 == 0: raise ValueError
    c1, c2 = a1 * x + b1 * y, a2 * x + b2 * y
    e = lambda a, b, c: f"{poly([a, 0])} {'+' if b > 0 else '-'} {lead(abs(b))}y = {c}"
    prompt = f"What is the solution $(x, y)$ to the system of equations ${e(a1, b1, c1)}$ and ${e(a2, b2, c2)}$?"
    def hint(p):
        for a, b, c in ((a1, b1, c1), (a2, b2, c2)):
            v = a * p[0] + b * p[1]
            if v != c:
                return f"Check this pair in ${e(a, b, c)}$: the left side is ${v}$, not ${c}$."
    cand = [(y, x), (-x, y), (x, -y), (-x, -y), (x + 1, y), (x, y + 1)]
    wrong, seen = [], {(x, y)}
    for p in cand:
        if p not in seen and hint(p):
            seen.add(p); wrong.append((m(f"({p[0]}, {p[1]})"), hint(p)))
        if len(wrong) == 3: break
    expl = (f"Use elimination or substitution. For example, multiply to match a coefficient and combine the equations to find $x = {x}$. "
            f"Substitute into the first equation to find $y = {y}$. "
            f"Check in the second equation: ${a2}({x}) + {paren(b2)}({y}) = {c2}$. The solution is $({x}, {y})$.")
    return textq('sy_solve', R.choice(['easy', 'medium']), prompt, m(f"({x}, {y})"), wrong, expl)


def sy_elim(R):
    a, b = R.randint(2, 6), R.randint(2, 6); x, y = nz(R, -9, 9), nz(R, -9, 9)
    c1, c2 = a * x + b * y, a * x - b * y
    ask = R.choice(['x', 'y'])
    prompt = f"If $(x, y)$ is the solution to the system ${a}x + {b}y = {c1}$ and ${a}x - {b}y = {c2}$, what is the value of ${ask}$?"
    if ask == 'x':
        cands = [(F(c1 + c2), f"Adding the equations gives ${2 * a}x$; divide by ${2 * a}$."), (F(c1 + c2, a), f"Adding the equations gives $2 \\cdot {a}x$; include the factor $2$."),
                 (F(y), "This is $y$. The question asks for $x$."), (F(c1 - c2, 2 * a), "Add the equations to eliminate $y$, rather than subtracting.")]
        expl = f"Add the equations to eliminate $y$: ${2 * a}x = {c1 + c2}$. Divide by ${2 * a}$: $x = {x}$."
        return numq('sy_elim', 'easy', prompt, F(x), cands, expl, R)
    cands = [(F(c1 - c2), f"Subtracting the equations gives ${2 * b}y$; divide by ${2 * b}$."), (F(c2 - c1, 2 * b), "Subtract the second equation from the first, keeping the order."),
             (F(x), "This is $x$. The question asks for $y$."), (F(c1 + c2, 2 * b), "Subtract the equations to eliminate $x$, rather than adding.")]
    expl = f"Subtract the second equation from the first to eliminate $x$: ${2 * b}y = {c1 - c2}$. Divide by ${2 * b}$: $y = {y}$."
    return numq('sy_elim', 'easy', prompt, F(y), cands, expl, R)


SY_WORD = [("A theater sold {N} tickets. Adult tickets cost \\${a} each and student tickets cost \\${b} each. Total sales were \\${T}. How many adult tickets were sold?", 'adult', 'student'),
           ("A jar contains {N} coins, all dimes and quarters, worth a total of {T} cents. How many quarters are in the jar?", 'quarter', 'dime'),
           ("A farmer has {N} animals, all chickens and goats, with a total of {T} legs. How many goats does the farmer have?", 'goat', 'chicken'),
           ("A shop sold {N} items, all mugs at \\${a} each and plates at \\${b} each, for a total of \\${T}. How many mugs were sold?", 'mug', 'plate')]


def sy_word(R):
    tpl, big, small = R.choice(SY_WORD)
    if 'coins' in tpl: a, b = 25, 10
    elif 'legs' in tpl: a, b = 4, 2
    else: a, b = R.sample(range(3, 25), 2)
    if a <= b: a, b = b, a
    p, q = R.randint(3, 30), R.randint(3, 30); N = p + q; T = a * p + b * q
    prompt = tpl.format(N=N, a=a, b=b, T=T)
    cands = [(F(q), f"This is the number of the other type. The question asks for the number of {big}s."),
             (F(T, a) if F(T, a) != p else F(p + 2), "Dividing the total by one price assumes every item is that type. Write one equation for the count and one for the total."),
             (F(p + 1), f"Check: ${p + 1}$ and ${q - 1}$ would give a total of ${a * (p + 1) + b * (q - 1)}$, not ${T}$."),
             (F(T - b * N, a + b) if F(T - b * N, a + b) != p else F(p - 1), f"After substituting, divide by the difference ${a} - {b}$, not the sum.")]
    expl = (f"Let $u$ be the number of {big}s and $v$ the number of {small}s. Then $u + v = {N}$ and ${a}u + {b}v = {T}$. "
            f"Substitute $v = {N} - u$: ${a}u + {b}({N} - u) = {T}$, so ${a - b}u = {T - b * N}$. "
            f"So $u = {p}$.")
    return numq('sy_word', 'medium', prompt, F(p), cands, expl, R)


def sy_count(R):
    a, b = nz(R, -6, 6), nz(R, -6, 6); k = R.choice([2, 3, -2, 4]); c = nz(R, -12, 12)
    kind = R.choice(['none', 'inf', 'one'])
    e = lambda a, b, c: f"{poly([a, 0])} {'+' if b > 0 else '-'} {lead(abs(b))}y = {c}"
    if kind == 'none': second = e(k * a, k * b, k * c + R.choice([1, 2, -3, 5]))
    elif kind == 'inf': second = e(k * a, k * b, k * c)
    else:
        b2 = k * b + R.choice([1, -1, 2])
        if b2 == 0: raise ValueError
        second = e(k * a, b2, k * c)
    prompt = f"How many solutions does the system of equations ${e(a, b, c)}$ and ${second}$ have?"
    names = {'none': 'Zero', 'one': 'Exactly one', 'inf': 'Infinitely many'}
    hints = {'none': "No solution needs parallel lines: proportional $x$- and $y$-coefficients with a constant that does not follow the same ratio.",
             'one': "Exactly one solution needs the coefficients not to be proportional, so the lines have different slopes.",
             'inf': "Infinitely many solutions needs one equation to be a multiple of the other, including the constant.",
             'two': "Two distinct lines intersect at most once."}
    correct = names[kind]
    wrong = [(names[x], hints[x]) for x in names if x != kind] + [("Exactly two", hints['two'])]
    expl = {'none': f"Multiplying the first equation by ${k}$ gives the same $x$- and $y$-coefficients as the second, but a different constant. The lines are parallel and distinct, so the system has zero solutions.",
            'inf': f"Multiplying the first equation by ${k}$ gives exactly the second equation. The equations describe the same line, so there are infinitely many solutions.",
            'one': "The $x$- and $y$-coefficients are not proportional, so the lines have different slopes. Lines with different slopes intersect at exactly one point."}[kind]
    return textq('sy_count', 'medium', prompt, correct, wrong[:3], expl)


def sy_param(R):
    a, b = R.randint(2, 7), R.randint(2, 7); k = R.randint(2, 5); c = R.randint(1, 15)
    kind = R.choice(['none', 'inf'])
    if kind == 'none':
        d = k * c + R.choice([1, 2, 3, -1])
        prompt = f"In the system ${a}x + {b}y = {c}$ and ${k * a}x + qy = {d}$, $q$ is a constant. If the system has no solution, what is the value of $q$?"
        ans = F(k * b)
        cands = [(F(b), f"The second equation's $x$-coefficient is ${k}$ times the first's, so $q$ must be ${k}$ times ${b}$."),
                 (F(k * b + 1), "Equal slopes need proportional coefficients; check the multiplication."),
                 (F(d - k * c), "The constant terms do not determine $q$; compare the $x$- and $y$-coefficients."),
                 (F(k + b), "Multiply, do not add, to keep the coefficients proportional.")]
        expl = f"No solution means the lines are parallel: the coefficients are proportional but the constants are not. Since ${k * a} = {k} \\cdot {a}$, we need $q = {k} \\cdot {b} = {k * b}$. Then ${k} \\cdot {c} = {k * c} \\ne {d}$, so the lines are distinct."
        return numq('sy_param', 'medium', prompt, ans, cands, expl, R)
    prompt = f"In the system ${a}x + {b}y = {c}$ and ${k * a}x + {k * b}y = r$, $r$ is a constant. If the system has infinitely many solutions, what is the value of $r$?"
    ans = F(k * c)
    cands = [(F(c), f"The second equation is ${k}$ times the first, so multiply the constant by ${k}$ too."),
             (F(k * c + k), "Multiply the constant by the same factor as the coefficients."),
             (F(c + k), "Multiply, do not add."),
             (F(k), "This is the scale factor. Multiply the constant by it.")]
    expl = f"Infinitely many solutions means the equations are equivalent. The second equation's coefficients are ${k}$ times the first's. So $r = {k}({c}) = {k * c}$."
    return numq('sy_param', 'hard', prompt, ans, cands, expl, R)


def sy_expr(R):
    x, y = nz(R, -7, 7), nz(R, -7, 7); a, b = R.randint(2, 6), R.randint(1, 5)
    # equations whose sum or difference directly gives target
    e1 = (a + 1, b); e2 = (a, b - 1) if b > 1 else (a, b + 1)
    c1 = e1[0] * x + e1[1] * y; c2 = e2[0] * x + e2[1] * y
    tx, ty = e1[0] - e2[0], e1[1] - e2[1]
    target = tx * x + ty * y
    texpr = poly([tx, 0]) + ('' if ty == 0 else (f" + {lead(ty)}y" if ty > 0 else f" - {lead(-ty)}y"))
    E = lambda p, q, c: f"{poly([p, 0])} + {lead(q)}y = {c}"
    prompt = f"If ${E(*e1, c1)}$ and ${E(*e2, c2)}$, what is the value of ${texpr}$?"
    cands = [(F(c1 + c2), "Subtracting the second equation from the first gives the requested expression directly; adding does not."),
             (F(c2 - c1), "Subtract in the order first minus second."),
             (F(x), "This is the value of $x$ alone."), (F(y), "This is the value of $y$ alone.")]
    expl = f"Subtract the second equation from the first: $({e1[0]} - {e2[0]})x + ({e1[1]} - {e2[1]})y = {c1} - {paren(c2)}$. This gives ${texpr} = {target}$. (You could also solve for $x = {x}$ and $y = {y}$ and substitute.)"
    return numq('sy_expr', 'hard', prompt, F(target), cands, expl, R)


def sy_constants(R):
    x0, y0 = nz(R, -6, 6), nz(R, -6, 6); a, b = R.randint(2, 6), R.randint(2, 6); A, B = nz(R, -6, 6), nz(R, -6, 6)
    c1 = a * x0 + A * y0; c2 = B * x0 - b * y0
    prompt = f"The point $({x0}, {y0})$ is the solution to the system ${a}x + py = {c1}$ and $qx - {b}y = {c2}$, where $p$ and $q$ are constants. What is the value of $p + q$?"
    ans = A + B
    cands = [(F(A * B), "This is $pq$. The question asks for $p + q$."), (F(A - B), "This is $p - q$."),
             (F(-A + B) if -A + B != ans else F(ans + 2), "Recheck the sign of $p$ after substituting the point."),
             (F(A + B + 2), "Substitute both coordinates into each equation and solve carefully.")]
    expl = f"Substitute $({x0}, {y0})$ into the first equation: ${a}({x0}) + p({y0}) = {c1}$, so $p = {A}$. Substitute into the second: $q({x0}) - {b}({y0}) = {c2}$, so $q = {B}$. So $p + q = {ans}$."
    return numq('sy_constants', 'hard', prompt, F(ans), cands, expl, R)


PLAN = {
 ('algebra', 'linear-equations-one-variable', 'LEIOV'): [(e1_two_step, 18), (e1_both_sides, 14), (e1_distribute, 10), (e1_fractions, 8), (e1_word, 12), (e1_scale, 6), (e1_params, 8), (e1_literal, 5), (e1_percent, 6)],
 ('algebra', 'linear-equations-two-variables', 'LEITV'): [(e2_point_k, 12), (e2_slope, 12), (e2_line_through, 12), (e2_standard_slope, 12), (e2_model, 8), (e2_solve_context, 10), (e2_interpret, 6), (e2_perp, 8), (e2_triangle_area, 6)],
 ('algebra', 'linear-functions', 'LF'): [(lf_eval, 12), (lf_solve, 10), (lf_two_points, 12), (lf_build, 8), (lf_interpret, 8), (lf_diff, 8), (lf_breakeven, 10), (lf_compose, 8), (lf_ab, 8), (lf_table, 8)],
 ('algebra', 'linear-inequalities', 'LI'): [(li_solve, 18), (li_budget, 14), (li_model, 12), (li_compound, 12), (li_count, 10), (li_point, 10), (li_mix_max, 8)],
 ('algebra', 'systems-linear-equations', 'SOTLE'): [(sy_solve, 18), (sy_elim, 12), (sy_word, 16), (sy_count, 10), (sy_param, 12), (sy_expr, 8), (sy_constants, 8)],
}
