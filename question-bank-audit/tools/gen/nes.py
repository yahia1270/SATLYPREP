"""Nonlinear equations & systems (M-NES) generators."""
from fractions import Fraction as F
import math
from fmt import fr, poly, lin, plus, paren, m, sqrt_simplify
from core import Q, N


def pair(u, v):
    u, v = sorted((F(u), F(v)))
    return (f"${fr(u)}$ and ${fr(v)}$", (float(u), float(v)))


def ev(cs, x):
    x = F(x)
    return sum(F(c) * x ** (len(cs) - 1 - i) for i, c in enumerate(cs))


def check_hint(cs, vals, lead="Substitute each value into the equation"):
    """Find a value that fails and report it concretely."""
    for v in vals:
        r = ev(cs, v)
        if r != 0:
            return f"{lead}: $x = {fr(v)}$ gives ${fr(r)}$, not $0$, so this pair cannot be the solution set."
    raise ValueError


def distinct_pairs(correct, cands):
    seen = {tuple(sorted(map(F, correct)))}
    out = []
    for pr, tip in cands:
        key = tuple(sorted(map(F, pr)))
        if key in seen or key[0] == key[1]:
            continue
        seen.add(key)
        out.append((pr, tip))
    return out


def nes_factor_solve(r1, r2, diff='easy', stem=0):
    cs = [1, -(r1 + r2), r1 * r2]
    eq = f"{poly(cs)} = 0"
    stems = [f"What are the solutions to the equation ${eq}$?",
             f"Which values of $x$ satisfy ${eq}$?",
             f"What are the roots of ${eq}$?"]
    cands = [((-r1, -r2), "These are the constants inside the factors. A factor $(x + p)$ equals zero when $x = -p$, so check the signs."),
             ((r1, -r2), ""), ((-r1, r2), ""), ((r1 + r2, r1 * r2), ""), ((r1 - 1, r2 + 1), ""), ((-r2, r2), ""), ((r1 + 1, r2 + 2), "")]
    ds = []
    for pr, tip in distinct_pairs((r1, r2), cands)[:3]:
        h = check_hint(cs, pr)
        ds.append(pair(*pr)[:1] + ((tip + ' ' + h).strip(),) + pair(*pr)[1:])
    p, q = -r1, -r2
    expl = (f"Factor the left side by finding two numbers whose product is ${fr(r1 * r2)}$ and whose sum is ${fr(-(r1 + r2))}$: they are ${fr(p)}$ and ${fr(q)}$. "
            f"So the equation becomes $({lin(r1)})({lin(r2)}) = 0$. "
            f"By the zero-product property, ${lin(r1)} = 0$ or ${lin(r2)} = 0$. "
            f"Solving each gives $x = {fr(r1)}$ or $x = {fr(r2)}$.")
    return Q('nes_factor_solve', diff, stems[stem % 3], pair(r1, r2), ds, expl)


def nes_nonmonic(a, r1, r2, diff='medium'):
    # a(x - r1)(x - r2) with integer coefficients; r1 may be a fraction
    r1, r2 = F(r1), F(r2)
    cs = [a, -a * (r1 + r2), a * r1 * r2]
    assert all(F(c).denominator == 1 for c in cs)
    eq = f"{poly(cs)} = 0"
    cands = [((-r1, -r2), "Check the signs of your solutions."),
             ((r1 * a, r2), "After setting a factor such as $(px + q)$ equal to zero, divide by the coefficient of $x$."),
             ((-r1 * a, -r2), "Check the signs, and remember to divide by the coefficient of $x$ in each factor."),
             ((r1, -r2), "Check the signs of your solutions.")]
    ds = []
    for pr, tip in distinct_pairs((r1, r2), cands)[:3]:
        ds.append(pair(*pr)[:1] + (tip + ' ' + check_hint(cs, pr),) + pair(*pr)[1:])
    # factor text
    f1 = poly([r1.denominator, -r1.numerator]); f2 = poly([1, -r2])
    k = F(a, r1.denominator)
    lead = '' if k == 1 else fr(k)
    expl = (f"Factor the quadratic: ${poly(cs)} = {lead}({f1})({f2})$. "
            f"Check by expanding the factors to get back ${poly(cs)}$. "
            f"Set each factor equal to zero: ${f1} = 0$ gives $x = {fr(r1)}$, and ${f2} = 0$ gives $x = {fr(r2)}$. "
            f"So the solutions are ${fr(r1)}$ and ${fr(r2)}$.")
    return Q('nes_nonmonic', diff, f"What are the solutions to the equation ${eq}$?", pair(r1, r2), ds, expl)


def nes_sqrt(a, b, diff='easy'):
    x = b * b - a
    prompt = f"What is the solution to the equation $\\sqrt{{{lin(-a)}}} = {b}$?"
    cands = [(b - a, f"To undo a square root, square both sides. Squaring ${b}$ gives ${b * b}$, not ${b}$."),
             (b * b + a, f"After squaring, isolate $x$ by undoing the ${'+' if a > 0 else '-'} {abs(a)}$: use the inverse operation."),
             (-x, "Check the sign of your answer by substituting it back into the original equation.")]
    ds, seen = [], {x}
    for v, h in cands:
        if v in seen:
            v = x + 2
        seen.add(v)
        ds.append(N(v)[:1] + (h,) + N(v)[1:])
    expl = (f"Square both sides to remove the square root: ${lin(-a)} = {b}^2 = {b * b}$. "
            f"{'Subtract' if a > 0 else 'Add'} ${abs(a)}$ {'from' if a > 0 else 'to'} both sides: $x = {b * b} {'-' if a > 0 else '+'} {abs(a)} = {x}$. "
            f"Check: $\\sqrt{{{x}{plus(a)}}} = \\sqrt{{{b * b}}} = {b}$, so the solution works.")
    return Q('nes_sqrt', diff, prompt, N(x), ds, expl)


def nes_rational(k, p, n, d, diff='easy'):
    t = F(k * d, n)
    x = p + t
    prompt = f"What value of $x$ satisfies the equation $\\dfrac{{{k}}}{{{lin(p)}}} = \\dfrac{{{n}}}{{{d}}}$?"
    cands = [(t, f"This is the value of $x {'-' if p > 0 else '+'} {abs(p)}$. Finish by solving for $x$ itself."),
             (p + F(k * n, d), "Cross-multiply carefully: multiply each numerator by the denominator on the other side."),
             (p - t, "After finding the value of the denominator, use the inverse operation to isolate $x$; check the sign.")]
    ds, seen = [], {x}
    for v, h in cands:
        if v in seen:
            v = x + 1
        seen.add(v)
        ds.append(N(v)[:1] + (h,) + N(v)[1:])
    expl = (f"Cross-multiply: ${n}({lin(p)}) = {k} \\cdot {d} = {k * d}$. "
            f"Divide both sides by ${n}$: ${lin(p)} = {fr(t)}$. "
            f"{'Add' if p > 0 else 'Subtract'} ${abs(p)}$: $x = {fr(x)}$. "
            f"The solution is valid because it does not make the denominator zero.")
    return Q('nes_rational', diff, prompt, N(x), ds, expl)


def nes_intersect(r1, r2, diff='medium'):
    mm, k = r1 + r2, -r1 * r2
    line = poly([mm, k])
    cs = [1, -mm, -k]
    prompt = f"In the $xy$-plane, the graphs of $y = x^2$ and $y = {line}$ intersect at two points. What are the $x$-coordinates of the intersection points?"
    cands = [((-r1, -r2), "Check the signs. Set the two expressions for $y$ equal and move every term to one side before factoring."),
             ((r1, -r2), ""), ((mm, k), "These are the slope and $y$-intercept of the line, not intersection points."), ((-r1, r2), "")]
    ds = []
    for pr, tip in distinct_pairs((r1, r2), cands)[:3]:
        bad = next(v for v in pr if ev(cs, v) != 0)
        h = f"At $x = {fr(bad)}$, the parabola has $y = {fr(F(bad) ** 2)}$ but the line has $y = {fr(mm * F(bad) + k)}$, so the graphs do not meet there."
        ds.append(pair(*pr)[:1] + ((tip + ' ' + h).strip(),) + pair(*pr)[1:])
    expl = (f"At an intersection point, the $y$-values are equal, so set $x^2 = {line}$. "
            f"Move all terms to one side: ${poly(cs)} = 0$. "
            f"Factor: $({lin(r1)})({lin(r2)}) = 0$. "
            f"So $x = {fr(r1)}$ or $x = {fr(r2)}$.")
    return Q('nes_intersect', diff, prompt, pair(r1, r2), ds, expl)


def nes_circle_line(r, k, x, diff='medium'):
    prompt = f"How many solutions does the system of equations below have, and what are the $x$-coordinates?" if False else \
        f"In the $xy$-plane, the graph of $x^2 + y^2 = {r * r}$ intersects the line $y = {k}$ at two points. What are the $x$-coordinates of these points?"
    corr = (f"${-x}$ and ${x}$", (-x, x))
    ds = [(f"${-(r - abs(k))}$ and ${r - abs(k)}$", "Substituting the line gives $x^2 = " + f"{r * r} - {k * k}" + "$. You cannot subtract before squaring: $x^2 = r^2 - k^2$ is not the same as $(r - k)^2$.", (-(r - abs(k)), 0)),
          (f"${-(x * x)}$ and ${x * x}$", f"Your value is $x^2$. Take the square root of both sides to find $x$.", (-(x * x), 0)),
          (f"${-k if k > 0 else k}$ and ${abs(k)}$", "The number in the line's equation is the $y$-coordinate of both points. Substitute it into the circle's equation to find $x$.", (-abs(k), 1))]
    expl = (f"Substitute $y = {k}$ into the circle's equation: $x^2 + {paren(k)}^2 = {r * r}$. "
            f"Since ${paren(k)}^2 = {k * k}$, this gives $x^2 = {r * r} - {k * k} = {x * x}$. "
            f"Take the square root of both sides: $x = {x}$ or $x = -{x}$. "
            f"So the $x$-coordinates are $-{x}$ and ${x}$.")
    return Q('nes_circle_line', diff, prompt, corr, ds, expl)


def nes_abs(a, b, c, diff='medium'):
    x1, x2 = F(c - b, a), F(-c - b, a)
    prompt = f"What are all solutions to the equation $|{poly([a, b])}| = {c}$?"
    cands = [((x1, F(c + b, a)), "In the second case, set the whole expression inside the bars equal to $-" + str(c) + "$, then solve carefully with the signs."),
             ((x1, -x1), "The second case is not the opposite of the first solution. Set the expression inside the bars equal to the negative value and solve again."),
             ((-x1, -x2), "Check the signs: substitute your values into the original equation.")]
    ds = []
    for pr, tip in distinct_pairs((x1, x2), cands)[:3]:
        bad = next(v for v in pr if abs(a * F(v) + b) != c)
        tip = tip + f" For example, $x = {fr(bad)}$ gives $|{fr(a * F(bad) + b)}| = {fr(abs(a * F(bad) + b))}$."
        ds.append(pair(*pr)[:1] + (tip,) + pair(*pr)[1:])
    while len(ds) < 3:
        pr = (x1 + 1, x2 - 1)
        ds.append(pair(*pr)[:1] + ("Solve each case separately: the expression inside the bars can equal the positive value or its opposite.",) + pair(*pr)[1:])
    expl = (f"An absolute value equals ${c}$ when the expression inside equals ${c}$ or $-{c}$. "
            f"Case 1: ${poly([a, b])} = {c}$, so ${fr(a)}x = {c - b}$ and $x = {fr(x1)}$. ".replace('$1x', '$x')
            + f"Case 2: ${poly([a, b])} = -{c}$, so ${fr(a)}x = {-c - b}$ and $x = {fr(x2)}$. ".replace('$1x', '$x')
            + f"Both values check in the original equation, so the solutions are ${fr(min(x1, x2))}$ and ${fr(max(x1, x2))}$.")
    return Q('nes_abs', diff, prompt, pair(x1, x2), ds, expl)


def nes_sum_solutions(a, b, c, diff='medium'):
    assert b * b - 4 * a * c > 0
    s = F(-b, a)
    prompt = f"What is the sum of the solutions to the equation ${poly([a, b, c])} = 0$?"
    cands = [(F(b, a), "Check the sign. For $ax^2 + bx + c = 0$, the sum of the solutions is $-\\dfrac{b}{a}$."),
             (F(c, a), "The ratio $\\dfrac{c}{a}$ gives the product of the solutions, not their sum."),
             (F(-b), "Divide by the leading coefficient. The sum of the solutions is $-\\dfrac{b}{a}$, not $-b$.")]
    ds, seen = [], {s}
    for v, h in cands:
        if v in seen:
            v = s + 1
        seen.add(v)
        ds.append(N(v)[:1] + (h,) + N(v)[1:])
    expl = (f"For a quadratic equation $ax^2 + bx + c = 0$ with two real solutions, the sum of the solutions is $-\\dfrac{{b}}{{a}}$. "
            f"Here $a = {a}$ and $b = {b}$. "
            f"So the sum is $-\\dfrac{{{b}}}{{{a}}} = {fr(s)}$. "
            f"(You can confirm with the quadratic formula: the $\\pm$ parts cancel when the two solutions are added.)")
    return Q('nes_sum_solutions', diff, prompt, N(s), ds, expl)


def nes_exp_eq(a, base, s, e, diff='medium'):
    d = a * base ** e
    x = e + s
    prompt = f"What value of $x$ satisfies the equation ${a}({base})^{{{lin(s)}}} = {d}$?"
    cands = [(e, f"You found the value of the exponent, $x {'-' if s > 0 else '+'} {abs(s)}$. Solve for $x$ itself."),
             (e - s, "After setting the exponents equal, use the inverse operation to isolate $x$; check the sign."),
             (F(d, a) + s if F(d, a) + s != x else x + 3, f"Divide both sides by ${a}$ first, then rewrite the result as a power of ${base}$ before comparing exponents.")]
    ds, seen = [], {x}
    for v, h in cands:
        if v in seen:
            v = x + 2
        seen.add(v)
        ds.append(N(v)[:1] + (h,) + N(v)[1:])
    expl = (f"Divide both sides by ${a}$: $({base})^{{{lin(s)}}} = {base ** e}$. "
            f"Rewrite ${base ** e}$ as a power of ${base}$: ${base ** e} = {base}^{e}$. "
            f"Since the bases are equal, the exponents are equal: ${lin(s)} = {e}$. "
            f"So $x = {x}$.")
    return Q('nes_exp_eq', diff, prompt, N(x), ds, expl)


def nes_sqrt_extraneous(a, b, diff='hard'):
    # sqrt(x + a) = x - b
    cs = [1, -(2 * b + 1), b * b - a]
    D = cs[1] ** 2 - 4 * cs[2]
    rt = math.isqrt(D)
    assert rt * rt == D
    r1, r2 = F(-cs[1] + rt, 2), F(-cs[1] - rt, 2)
    good = [r for r in (r1, r2) if r - b >= 0]
    bad = [r for r in (r1, r2) if r - b < 0]
    assert len(good) == 1 and len(bad) == 1
    g, e = good[0], bad[0]
    prompt = f"What are all solutions to the equation $\\sqrt{{{lin(-a)}}} = {lin(b)}$?"
    corr = (f"${fr(g)}$ only", None)
    ds = [(f"${fr(e)}$ only", f"Substitute this value into the original equation: the right side becomes ${fr(e - b)}$, which is negative, but a square root cannot be negative.", None),
          (f"${fr(min(g, e))}$ and ${fr(max(g, e))}$", "Squaring both sides can create extraneous solutions. Check each value in the original equation, not the squared one.", None),
          ("There are no solutions.", "Squaring both sides gives a quadratic with two candidates. At least one of them satisfies the original equation; check each.", None)]
    expl = (f"Square both sides: ${lin(-a)} = ({lin(b)})^2 = {poly([1, -2 * b, b * b])}$. "
            f"Move all terms to one side: ${poly(cs)} = 0$, which factors as $({lin(g)})({lin(e)}) = 0$. "
            f"The candidates are $x = {fr(g)}$ and $x = {fr(e)}$. "
            f"Check $x = {fr(e)}$: the right side is ${fr(e)} - {b} = {fr(e - b)}$, which is negative, so it cannot equal a square root; it is extraneous. "
            f"Check $x = {fr(g)}$: $\\sqrt{{{fr(g + a)}}} = {fr(g - b)}$, which is true. So the only solution is ${fr(g)}$.")
    return Q('nes_sqrt_extraneous', diff, prompt, corr, ds, expl, order='shuffle')


def nes_quad_formula(h, d, diff='hard'):
    # x^2 - 2h x + (h^2 - d) = 0 -> x = h ± sqrt(d), d not a perfect square
    cs = [1, -2 * h, h * h - d]
    o, i = sqrt_simplify(d)
    rad = (f"{o}\\sqrt{{{i}}}" if o > 1 else f"\\sqrt{{{i}}}")
    o4, i4 = sqrt_simplify(4 * d)
    rad4 = (f"{o4}\\sqrt{{{i4}}}" if o4 > 1 else f"\\sqrt{{{i4}}}")
    hs = fr(h)
    corr = (f"$x = {hs} \\pm {rad}$", None)
    ds = [(f"$x = {fr(-h)} \\pm {rad}$", "In the quadratic formula the first term is $-\\dfrac{b}{2a}$. Check the sign of $b$ in this equation.", None),
          (f"$x = {hs} \\pm {rad4}$", "After applying the quadratic formula, divide the entire numerator, including the square root part, by $2a$.", None),
          (f"$x = {fr(2 * h)} \\pm {rad}$", "Every term of the numerator $-b \\pm \\sqrt{b^2 - 4ac}$ must be divided by $2a$, including $-b$.", None)]
    expl = (f"The equation ${poly(cs)} = 0$ does not factor over the integers, so use the quadratic formula with $a = 1$, $b = {fr(-2 * h)}$, and $c = {fr(h * h - d)}$. "
            f"The discriminant is $b^2 - 4ac = {paren(-2 * h)}^2 - 4(1)({fr(h * h - d)}) = {4 * d}$. "
            f"So $x = \\dfrac{{{fr(2 * h)} \\pm \\sqrt{{{4 * d}}}}}{{2}}$. "
            f"Since $\\sqrt{{{4 * d}}} = {rad4}$, divide each term by $2$: $x = {hs} \\pm {rad}$.")
    return Q('nes_quad_formula', diff, f"What are the solutions to the equation ${poly(cs)} = 0$?", corr, ds, expl, order='shuffle')


def nes_tangent(b, c, mm, diff='hard'):
    B = b - mm
    assert B % 2 == 0 and B != 0
    k = c - F(B * B, 4)
    prompt = f"In the $xy$-plane, the graph of $y = {poly([1, b, c])}$ intersects the line $y = {poly([mm, 0])} + k$ at exactly one point, where $k$ is a constant. What is the value of $k$?".replace('$y = 0 + k$', '$y = k$')
    cands = [(c + F(B * B, 4), "Set the discriminant equal to zero, then solve for $k$ carefully: the constant term of the combined quadratic is $" + f"{c} - k" + "$."),
             (c - B * B, "The discriminant is $b^2 - 4ac$. Include the factor of $4$ when you solve for $k$."),
             (c - F((b + mm) ** 2, 4), "When you move the line's terms to the parabola's side, subtract the $x$-term; that changes the coefficient of $x$.")]
    ds, seen = [], {k}
    for v, h in cands:
        if v in seen:
            v = k - 1
        seen.add(v)
        ds.append(N(v)[:1] + (h,) + N(v)[1:])
    expl = (f"Set the expressions for $y$ equal: ${poly([1, b, c])} = {poly([mm, 0])} + k$. ".replace(' = 0 + k$', ' = k$')
            + f"Move all terms to one side: $x^2{plus(B)}x + ({c} - k) = 0$. ".replace('x^2 + 1x', 'x^2 + x').replace('x^2 - 1x', 'x^2 - x')
            + f"Exactly one intersection point means exactly one solution, so the discriminant is $0$: ${paren(B)}^2 - 4(1)({c} - k) = 0$. "
            f"Then ${B * B} = 4({c} - k)$, so ${c} - k = {fr(F(B * B, 4))}$ and $k = {fr(k)}$.")
    return Q('nes_tangent', diff, prompt, N(k), ds, expl)


def nes_no_real(a, b, diff='hard'):
    t = F(b * b, 4 * a)
    least = math.floor(t) + 1
    prompt = f"The equation ${poly([a, b, 0])} + c = 0$, where $c$ is a constant, has no real solutions. What is the least possible integer value of $c$?"
    cands = [(math.floor(t) if t.denominator == 1 else math.floor(t), "Test this value in the discriminant $b^2 - 4ac$. No real solutions requires the discriminant to be strictly negative; this value does not make it negative." if t.denominator > 1 else
              "With this value the discriminant equals $0$, which gives exactly one real solution. No real solutions requires the discriminant to be negative."),
             (math.floor(F(b * b, a)) + 1, "The discriminant is $b^2 - 4ac$. Include the factor of $4$ when solving the inequality for $c$."),
             (-least, "No real solutions means $b^2 - 4ac < 0$. Solve this inequality for $c$ and check the direction of the inequality sign.")]
    ds, seen = [], {least}
    for v, h in cands:
        if v in seen:
            v = least + 2
        seen.add(v)
        ds.append(N(v)[:1] + (h,) + N(v)[1:])
    expl = (f"A quadratic equation has no real solutions when its discriminant is negative: $b^2 - 4ac < 0$. "
            f"Here the coefficients are ${a}$, ${b}$, and $c$, so ${paren(b)}^2 - 4({a})c < 0$. "
            f"This gives ${b * b} < {4 * a}c$, so $c > {fr(t)}$. "
            f"The least integer greater than ${fr(t)}$ is ${least}$.")
    return Q('nes_no_real', diff, prompt, N(least), ds, expl)


def nes_circle_radius(h, k, r, diff='hard'):
    C = r * r - h * h - k * k
    eq = f"x^2{plus(-2 * h)}x + y^2{plus(-2 * k)}y = {C}"
    prompt = f"In the $xy$-plane, the graph of ${eq}$ is a circle. What is the radius of the circle?"
    alt = math.isqrt(C + h * h) if C + h * h > 0 and math.isqrt(C + h * h) ** 2 == C + h * h and math.isqrt(C + h * h) != r else abs(h) + abs(k)
    cands = [(r * r, "This is $r^2$. The radius is the square root of the constant on the right side of the standard form."),
             (C, "The right side becomes $r^2$ only after you complete the square for both $x$ and $y$ and add those amounts to both sides."),
             (alt, "Complete the square for both variables, and add both of the constants you used to the right side.")]
    ds, seen = [], {r}
    for v, hint in cands:
        if v in seen or v <= 0:
            v = r + 1 if r + 1 not in seen else r + 2
        seen.add(v)
        ds.append(N(v)[:1] + (hint,) + N(v)[1:])
    expl = (f"Complete the square for $x$: half of ${fr(-2 * h)}$ is ${fr(-h)}$, so add ${h * h}$. "
            f"Complete the square for $y$: half of ${fr(-2 * k)}$ is ${fr(-k)}$, so add ${k * k}$. "
            f"Add the same amounts to the right side: $({lin(h)})^2 + ({lin(k, 'y')})^2 = {C} + {h * h} + {k * k} = {r * r}$. "
            f"Since $r^2 = {r * r}$, the radius is $r = {r}$.")
    return Q('nes_circle_radius', diff, prompt, N(r), ds, expl)
