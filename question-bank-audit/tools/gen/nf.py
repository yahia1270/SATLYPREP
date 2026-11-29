"""Nonlinear functions (M-NF) generators."""
from fractions import Fraction as F
from fmt import fr, poly, lin, plus, paren, m, sq, lead
from core import Q, N
from nes import pair


def pt(x, y):
    return (f"$({fr(x)}, {fr(y)})$", (float(x), float(y)))


def uniq(correct, cands, mk, fallback):
    seen = {correct}
    out = []
    for v, h in cands:
        if v in seen:
            v = fallback(seen)
        seen.add(v)
        t = mk(v)
        out.append((t[0], h, t[1]))
    return out


def vf(a, h, k, name='f'):
    A = '' if a == 1 else ('-' if a == -1 else fr(a))
    return f"{name}(x) = {A}({lin(h)})^2{plus(k)}"


def nf_vertex_vf(a, h, k, diff='easy'):
    prompt = f"The function $f$ is defined by ${vf(a, h, k)}$. In the $xy$-plane, what are the coordinates of the vertex of the graph of $y = f(x)$?"
    cands = [((-h, k), "In vertex form $a(x - h)^2 + k$, the expression inside the parentheses is $x$ minus the $x$-coordinate. Check the sign of the $x$-coordinate."),
             ((h, -k), "The constant added outside the parentheses is the $y$-coordinate of the vertex, with its sign unchanged."),
             ((k, h), "Check the order: the first coordinate comes from inside the parentheses and the second from the constant outside.")]
    ds = uniq((h, k), cands, lambda v: pt(*v), lambda s: (h + 1, k))
    expl = (f"A quadratic function in vertex form $f(x) = a(x - h)^2 + k$ has vertex $(h, k)$. "
            f"Write the function to match that form: $f(x) = {lead(a)}(x - {paren(h)})^2 + {paren(k)}$. "
            f"So $h = {fr(h)}$ and $k = {fr(k)}$. "
            f"The vertex is $({fr(h)}, {fr(k)})$.")
    return Q('nf_vertex_vf', diff, prompt, pt(h, k), ds, expl)


def nf_eval(a, b, c, x0, diff='easy'):
    val = a * x0 * x0 + b * x0 + c
    prompt = f"The function $f$ is defined by $f(x) = {poly([a, b, c])}$. What is the value of $f({fr(x0)})$?"
    cands = [(a * (-(x0 * x0)) + b * x0 + c if x0 < 0 else a * x0 * 2 + b * x0 + c,
              "Squaring a negative number gives a positive result: $(" + fr(x0) + ")^2 = " + fr(x0 * x0) + "$. Use parentheses when you substitute." if x0 < 0 else
              "The exponent $2$ means multiply the input by itself, not by $2$."),
             (a * x0 * x0 - b * x0 + c, f"Check the sign of the ${poly([b, 0])}$ term after substituting."),
             ((a * x0) ** 2 + b * x0 + c, "Follow the order of operations: square the input first, then multiply by the coefficient.")]
    ds = uniq(val, cands, N, lambda s: max(s) + 3)
    expl = (f"Substitute ${fr(x0)}$ for every $x$: $f({fr(x0)}) = {sq(a, x0)} {'+' if b >= 0 else '-'} {abs(b)}({fr(x0)}){plus(c)}$. ".replace(' 1(', ' (')
            + f"Evaluate the power first: $({fr(x0)})^2 = {x0 * x0}$, so the first term is ${a * x0 * x0}$. "
            f"The second term is ${fr(b * x0)}$. "
            f"Add: ${a * x0 * x0} {'+' if b * x0 >= 0 else '-'} {abs(b * x0)}{plus(c)} = {val}$.")
    return Q('nf_eval', diff, prompt, N(val), ds, expl)


def nf_zeros(a, r1, r2, diff='easy'):
    A = '' if a == 1 else fr(a)
    prompt = f"The function $f$ is defined by $f(x) = {A}({lin(r1)})({lin(r2)})$. What are the $x$-intercepts of the graph of $y = f(x)$ in the $xy$-plane? (Give the $x$-coordinates.)"
    cands = [((-r1, -r2), "A factor $(x + p)$ equals zero when $x = -p$. Check the signs."),
             ((r1, -r2), "Set each factor equal to zero separately and solve; check the sign of each solution."),
             ((a, r2) if a not in (1, r2) else (-r1, r2), "The leading coefficient does not produce an $x$-intercept; only the factors containing $x$ can equal zero.")]
    seen = {tuple(sorted((r1, r2)))}
    ds = []
    for (u, v), h in cands:
        key = tuple(sorted((u, v)))
        if key in seen or u == v:
            u, v = r1 + 1, r2 + 1
            key = tuple(sorted((u, v)))
        seen.add(key)
        p = pair(u, v)
        ds.append((p[0], h, p[1]))
    expl = (f"The $x$-intercepts occur where $f(x) = 0$. "
            f"By the zero-product property, ${A}({lin(r1)})({lin(r2)}) = 0$ when ${lin(r1)} = 0$ or ${lin(r2)} = 0$. "
            f"Solving gives $x = {fr(r1)}$ or $x = {fr(r2)}$. "
            f"So the $x$-intercepts have $x$-coordinates ${fr(min(r1, r2))}$ and ${fr(max(r1, r2))}$.")
    return Q('nf_zeros', diff, prompt, pair(r1, r2), ds, expl)


def nf_extreme_vf(a, h, k, diff='easy'):
    kind = 'maximum' if a < 0 else 'minimum'
    prompt = f"The function $f$ is defined by ${vf(a, h, k)}$. What is the {kind} value of $f(x)$?"
    cands = [(h, f"This is the $x$-value where the {kind} occurs. The question asks for the {kind} value of the function, which is an output."),
             (-k, "The constant outside the parentheses keeps its sign in vertex form $a(x - h)^2 + k$."),
             (a, "The leading coefficient tells you whether the parabola opens up or down, but it is not the output at the vertex.")]
    ds = uniq(k, cands, N, lambda s: max(s) + 1)
    expl = (f"The function is in vertex form $a(x - h)^2 + k$ with $a = {fr(a)}$, $h = {fr(h)}$, and $k = {fr(k)}$. "
            f"Since $a {'<' if a < 0 else '>'} 0$, the parabola opens {'downward' if a < 0 else 'upward'}, so the vertex is the {kind} point. "
            f"The squared term $({lin(h)})^2$ is never negative and equals $0$ when $x = {fr(h)}$. "
            f"So the {kind} value is $f({fr(h)}) = {fr(k)}$.")
    return Q('nf_extreme_vf', diff, prompt, N(k), ds, expl)


def nf_exp_eval(a, b, t, ctx, diff='medium'):
    val = a * b ** t
    prompt = f"{ctx} is modeled by $P(t) = {a}({b})^t$, where $t$ is the number of years since the start of the study. According to the model, what is the value of $P({t})$?"
    cands = [((a * b) ** t, f"The exponent applies only to ${b}$, not to ${a}$. Evaluate ${b}^{t}$ first, then multiply by ${a}$."),
             (a * b * t, "An exponent means repeated multiplication, not multiplication by the exponent."),
             (a * b ** (t - 1), f"Check the exponent: $P({t})$ uses ${b}^{t}$, which multiplies by ${b}$ exactly ${t}$ times.")]
    ds = uniq(val, cands, N, lambda s: val + a)
    expl = (f"Substitute $t = {t}$: $P({t}) = {a}({b})^{t}$. "
            f"Evaluate the power first: ${b}^{t} = {b ** t}$. "
            f"Multiply: ${a} \\cdot {b ** t} = {val}$.")
    return Q('nf_exp_eval', diff, prompt, N(val), ds, expl)


def nf_percent(P, r, n, growth, ctx, unit, diff='medium'):
    rd = F(r, 100)
    fac_ = 1 + rd if growth else 1 - rd
    opp = 1 - rd if growth else 1 + rd
    def dec(v):
        s = f"{float(v):.2f}".rstrip('0').rstrip('.')
        return s
    corr = f"{P}({dec(fac_)})^{{{n}}}"
    prompt = f"{ctx} Which expression gives the {unit} after ${n}$ years?"
    ds = [(m(f"{P}({dec(opp)})^{{{n}}}"), f"A{'n increase' if growth else ' decrease'} of ${r}\\%$ means each year's value is {'more' if growth else 'less'} than the previous year's. Check whether your multiplier should be greater or less than $1$.", None),
          (m(f"{P}({dec(rd)})^{{{n}}}"), f"Multiplying by ${dec(rd)}$ keeps only ${r}\\%$ of the value. The yearly multiplier must include the original amount: $1 {'+' if growth else '-'} {dec(rd)}$.", None),
          (m(f"{P}(1 {'+' if growth else '-'} {dec(rd * n)})"), f"This applies the {r}% change ${n}$ times to the original amount only. With percent change, each year's change is based on the previous year's value, so the multiplier is used as a repeated factor.", None)]
    expl = (f"A{'n' if str(r)[0] == '8' or r in (11, 18) else ''} ${r}\\%$ {'increase' if growth else 'decrease'} each year means each year's value is ${'100 + ' + str(r) if growth else '100 - ' + str(r)}\\% = {int(fac_ * 100)}\\%$ of the previous year's value. "
            f"So the yearly multiplier is ${dec(fac_)}$. "
            f"Starting at ${P}$ and multiplying by ${dec(fac_)}$ once per year for ${n}$ years gives ${P}({dec(fac_)})^{{{n}}}$. "
            f"This is exponential {'growth' if growth else 'decay'} because the multiplier is {'greater' if growth else 'less'} than $1$.")
    return Q('nf_percent', diff, prompt, (m(corr), None), ds, expl, order='shuffle')


def nf_min_standard(a, h, k, diff='medium'):
    b, c = -2 * a * h, a * h * h + k
    kind = 'minimum' if a > 0 else 'maximum'
    prompt = f"The function $f$ is defined by $f(x) = {poly([a, b, c])}$. What is the {kind} value of $f(x)$?"
    cands = [(h, f"This is the $x$-coordinate of the vertex. The {kind} value is the output $f(x)$ at that $x$-value."),
             (c, f"This is $f(0)$, the $y$-intercept. The {kind} occurs at the vertex, not necessarily at $x = 0$."),
             (c - h * h, "When completing the square, the amount added inside the parentheses is multiplied by the leading coefficient. Account for that factor.")]
    ds = uniq(k, cands, N, lambda s: k - 1 if k - 1 not in s else k + 2)
    expl = (f"The $x$-coordinate of the vertex is $-\\dfrac{{b}}{{2a}} = -\\dfrac{{{b}}}{{2({a})}} = {fr(h)}$. "
            f"Since $a = {a} {'>' if a > 0 else '<'} 0$, the parabola opens {'upward' if a > 0 else 'downward'}, so the vertex gives the {kind}. "
            f"Evaluate: $f({fr(h)}) = {sq(a, h)} {'+' if b * h >= 0 else '-'} {abs(b * h)}{plus(c)} = {fr(k)}$. "
            + f"So the {kind} value is ${fr(k)}$.")
    return Q('nf_min_standard', diff, prompt, N(k), ds, expl)


def nf_composition(a, b, c, p, q, x0, diff='medium'):
    f = lambda x: a * x * x + b * x + c
    g = lambda x: p * x + q
    val = f(g(x0))
    prompt = f"The functions $f$ and $g$ are defined by $f(x) = {poly([a, b, c])}$ and $g(x) = {poly([p, q])}$. What is the value of $f(g({x0}))$?"
    cands = [(g(f(x0)), f"The notation $f(g({x0}))$ means evaluate $g$ first, then use that output as the input of $f$. This choice applies the functions in the reverse order."),
             (f(x0), f"Evaluate the inner function first: $g({x0})$ is the input for $f$, not ${x0}$."),
             (f(x0) * g(x0) if f(x0) * g(x0) != val else f(x0) + g(x0), "Composition is not multiplication of the two outputs; the output of $g$ becomes the input of $f$.")]
    ds = uniq(val, cands, N, lambda s: val + 2)
    gi = g(x0)
    expl = (f"Evaluate the inner function first: $g({x0}) = {lead(p)}({x0}){plus(q)} = {gi}$. "
            + f"Use that output as the input to $f$: $f({gi}) = {sq(a, gi)}{plus(b * gi)}{plus(c)}$. "
            + f"Compute: ${a * gi * gi}{plus(b * gi)}{plus(c)} = {val}$. "
            f"So $f(g({x0})) = {val}$.")
    return Q('nf_composition', diff, prompt, N(val), ds, expl)


def nf_transform(a, b, c, h, k, diff='medium'):
    f = lambda x: a * x * x + b * x + c
    val = f(-h) + k
    gdef = f"g(x) = f({lin(h)}){plus(k)}"
    prompt = f"The function $f$ is defined by $f(x) = {poly([a, b, c])}$. The function $g$ is defined by ${gdef}$. What is the $y$-coordinate of the $y$-intercept of the graph of $y = g(x)$?"
    cands = [(f(h) + k, f"At the $y$-intercept, $x = 0$, so $g(0) = f(0 {'-' if h > 0 else '+'} {abs(h)})$. Evaluate $f$ at that input; check the sign."),
             (f(0) + k, "The shift inside the parentheses changes the input to $f$. Evaluate $f$ at $0$ minus the shift, not at $0$."),
             (f(-h) - k, f"The term ${plus(k).strip()}$ outside $f$ is added to the output; keep its sign.")]
    ds = uniq(val, cands, N, lambda s: val + 3)
    expl = (f"The $y$-intercept of the graph of $g$ is where $x = 0$, so find $g(0)$. "
            f"Substitute: $g(0) = f(0 {'-' if h > 0 else '+'} {abs(h)}){plus(k)} = f({fr(-h)}){plus(k)}$. "
            f"Evaluate $f({fr(-h)}) = {sq(a, -h)}{plus(-b * h)}{plus(c)} = {f(-h)}$. "
            + f"Then $g(0) = {f(-h)}{plus(k)} = {val}$.")
    return Q('nf_transform', diff, prompt, N(val), ds, expl)


def nf_cycle_model(N0, b, word, p, unit='hours', diff='medium'):
    corr = f"N(t) = {N0}({b})^{{t/{p}}}"
    prompt = f"A sample initially contains ${N0}$ bacteria, and the number of bacteria {word} every ${p}$ {unit}. Which function $N$ gives the number of bacteria $t$ {unit} after the start?"
    ds = [(m(f"N(t) = {N0}({b})^{{{p}t}}"), f"Count how many {word.replace('s', '', 1) if False else 'cycles'} happen in $t$ {unit}. If one cycle takes ${p}$ {unit}, the number of cycles is $t$ divided by ${p}$, not multiplied by it.", None),
          (m(f"N(t) = {N0}({b})^{{t}}"), f"This model {word} every single {unit[:-1]}. The exponent must count how many ${p}$-{unit[:-1]} periods have passed.", None),
          (m(f"N(t) = {N0 * b}\\left(\\dfrac{{t}}{{{p}}}\\right)" if b > 1 else f"N(t) = {N0} - \\dfrac{{{N0}t}}{{{2 * p}}}"), "Repeated multiplication by the same factor gives an exponential model, not a linear one.", None)]
    expl = (f"The initial amount is ${N0}$, so the model starts with ${N0}$. "
            f"Each cycle multiplies the amount by ${fr(b)}$. "
            f"One cycle lasts ${p}$ {unit}, so after $t$ {unit} the number of cycles is $\\dfrac{{t}}{{{p}}}$. "
            f"Therefore $N(t) = {N0}({fr(b)})^{{t/{p}}}$. Check: at $t = {p}$, $N = {N0} \\cdot {fr(b)} = {fr(N0 * F(b))}$.")
    expl = expl.replace(f"({fr(b)})", f"({b})")
    corr = corr
    return Q('nf_cycle_model', diff, prompt, (m(corr), None), ds, expl, order='shuffle')


def nf_vertex_std(a, h, k, diff='medium'):
    b, c = -2 * a * h, a * h * h + k
    prompt = f"In the $xy$-plane, what are the coordinates of the vertex of the parabola $y = {poly([a, b, c])}$?"
    cands = [((-h, a * h * h + b * -h + c), "The $x$-coordinate of the vertex is $-\\dfrac{b}{2a}$. Check the sign."),
             ((h, c), "The second coordinate is the $y$-value at the vertex. Substitute the vertex's $x$-coordinate into the equation; the constant term is the $y$-intercept."),
             ((F(-b, a), a * F(b, a) ** 2 + b * F(-b, a) + c), "The formula for the $x$-coordinate is $-\\dfrac{b}{2a}$; include the $2$ in the denominator.")]
    ds = uniq((h, k), cands, lambda v: pt(*v), lambda s: (h, k + 1))
    expl = (f"For $y = ax^2 + bx + c$, the vertex has $x$-coordinate $-\\dfrac{{b}}{{2a}}$. "
            f"Here $-\\dfrac{{{b}}}{{2({a})}} = {fr(h)}$. "
            f"Substitute $x = {fr(h)}$: $y = {sq(a, h)}{plus(b * h)}{plus(c)} = {fr(k)}$. "
            f"So the vertex is $({fr(h)}, {fr(k)})$.")
    return Q('nf_vertex_std', diff, prompt, pt(h, k), ds, expl)


def nf_find_a(h, k, x1, a, diff='hard'):
    y1 = a * (x1 - h) ** 2 + k
    prompt = f"In the $xy$-plane, a parabola has vertex $({h}, {k})$ and passes through the point $({x1}, {y1})$. The equation of the parabola can be written as $y = a(x - h)^2 + k$, where $a$, $h$, and $k$ are constants. What is the value of $a$?"
    cands = [(-a, "Check the sign. Substitute the point, then isolate $a$ carefully; decide whether the parabola opens up or down by comparing the point's $y$-value with the vertex's."),
             (F(y1 - k, x1 - h), "The horizontal distance from the vertex is squared in the equation. Square $(x - h)$ before dividing."),
             (F(y1 + k, (x1 - h) ** 2), f"After substituting, subtract $k$ from both sides; since $k = {k}$, check whether you added or subtracted it.")]
    ds = uniq(F(a), cands, N, lambda s: a + 1)
    d = x1 - h
    expl = (f"Substitute the vertex $(h, k) = ({h}, {k})$: $y = a(x - {paren(h)})^2 + {paren(k)}$. "
            f"Substitute the point $({x1}, {y1})$: ${y1} = a({x1} - {paren(h)})^2 + {paren(k)} = {d * d}a + {paren(k)}$. "
            f"Subtract ${paren(k)}$: ${d * d}a = {y1 - k}$. "
            f"Divide by ${d * d}$: $a = {fr(a)}$.")
    return Q('nf_find_a', diff, prompt, N(a), ds, expl)


def nf_exp_two_points(a, b, x1, x2, diff='hard'):
    y1, y2 = a * b ** x1, a * b ** x2
    prompt = f"The function $f$ is defined by $f(x) = ab^x$, where $a$ and $b$ are positive constants. If $f(0) = {a}$ and $f({x1}) = {y1}$, what is the value of $f({x2})$?"
    lin_ = a + F(y1 - a, x1) * x2
    cands = [(lin_, "This uses a constant difference, which describes a linear function. An exponential function changes by a constant factor."),
             (a * b * x2 if a * b * x2 != y2 else y2 + a, f"Find $b$ from $f({x1}) = ab^{{{x1}}}$, then raise $b$ to the power ${x2}$; the exponent is not a multiplier."),
             (y1 * x2 // x1 if (y1 * x2) % x1 == 0 else y1 * 2, f"Doubling the input does not double the output of an exponential function. Use $f({x2}) = ab^{{{x2}}}$.")]
    ds = uniq(y2, cands, N, lambda s: y2 * 2)
    expl = (f"Since $f(0) = ab^0 = a$, we have $a = {a}$. "
            f"Then $f({x1}) = {a}b^{{{x1}}} = {y1}$, so $b^{{{x1}}} = {fr(F(y1, a))}$ and, because $b > 0$, $b = {b}$. "
            f"Evaluate: $f({x2}) = {a} \\cdot {b}^{{{x2}}} = {a} \\cdot {b ** x2} = {y2}$.")
    return Q('nf_exp_two_points', diff, prompt, N(y2), ds, expl)


def nf_compound(P, r, n, per_year=True, diff='hard'):
    # V(t) = P(r)^{nt} (n per year) or P(r)^{t/n} (once every n years)
    if per_year:
        exp = f"{n}t"
        months = 12 // n
        corr = f"Once every {months} months"
        wrong = [(f"Once every {n} months", f"Each year, $t$ increases by $1$, so the exponent increases by ${n}$. Divide the $12$ months of a year among those ${n}$ applications."),
                 (f"Once every {n} years", f"An exponent of ${n}t$ means the factor is applied more often than once a year, not less often."),
                 ("Once every year", f"If the factor were applied once a year, the exponent would be $t$. Here the exponent is ${n}t$.")]
        expl = (f"In $V(t) = {P}({r})^{{{exp}}}$, the factor ${r}$ is applied once each time the exponent increases by $1$. "
                f"When $t$ increases by $1$ year, the exponent ${n}t$ increases by ${n}$. "
                f"So the factor is applied ${n}$ times per year. "
                f"Spreading ${n}$ applications evenly over $12$ months gives one application every $\\dfrac{{12}}{{{n}}} = {months}$ months.")
    else:
        exp = f"t/{n}"
        corr = f"Once every {n} years"
        wrong = [(f"{n} times every year", f"An exponent of $\\dfrac{{t}}{{{n}}}$ grows more slowly than $t$, so the factor is applied less often than once a year."),
                 ("Once every year", f"If the factor were applied once a year, the exponent would be $t$, not $\\dfrac{{t}}{{{n}}}$."),
                 (f"Once every {12 // n if 12 % n == 0 else n + 1} months", f"Find the value of $t$ that makes the exponent $\\dfrac{{t}}{{{n}}}$ equal to $1$.")]
        expl = (f"In $V(t) = {P}({r})^{{{exp}}}$, the factor ${r}$ is applied once each time the exponent increases by $1$. "
                f"The exponent $\\dfrac{{t}}{{{n}}}$ increases by $1$ when $t$ increases by ${n}$. "
                f"So the factor is applied once every ${n}$ years.")
    prompt = f"The function $V(t) = {P}({r})^{{{exp}}}$ models the value, in dollars, of an investment $t$ years after it was purchased. According to the model, how often is the value multiplied by ${r}$?"
    ds = [(w, h, None) for w, h in wrong]
    return Q('nf_compound', diff, prompt, (corr, None), ds, expl, order='shuffle')


def nf_factored_extreme(a, r1, r2, diff='hard'):
    h = F(r1 + r2, 2)
    val = a * (h - r1) * (h - r2)
    kind = 'minimum' if a > 0 else 'maximum'
    A = lead(a)
    prompt = f"The function $f$ is defined by $f(x) = {A}({lin(r1)})({lin(r2)})$. What is the {kind} value of $f(x)$?"
    cands = [(h, f"This is the $x$-coordinate of the vertex. The {kind} value is the output $f(x)$ there."),
             ((h - r1) * (h - r2), "Include the leading coefficient when you evaluate the function at the vertex."),
             (a * r1 * r2, f"This is $f(0)$. The {kind} occurs at the vertex, which is halfway between the zeros.")]
    ds = uniq(val, cands, N, lambda s: val - 1)
    expl = (f"The zeros of $f$ are $x = {fr(r1)}$ and $x = {fr(r2)}$. "
            f"By symmetry, the vertex's $x$-coordinate is halfway between them: $\\dfrac{{{fr(r1)} + {paren(r2)}}}{{2}} = {fr(h)}$. "
            f"Since the leading coefficient is {'positive' if a > 0 else 'negative'}, the vertex is the {kind}. "
            f"Evaluate: $f({fr(h)}) = {fr(a)}({fr(h - r1)})({fr(h - r2)}) = {fr(val)}$.")
    return Q('nf_factored_extreme', diff, prompt, N(val), ds, expl)
