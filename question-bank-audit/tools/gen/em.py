"""Equivalent expressions (M-EM) generators."""
from fractions import Fraction as F
from fmt import fr, poly, lin, plus, paren, m, lead
from core import Q, N


def expand2(p, q):
    """(x+p)(x+q) -> [1, p+q, pq]"""
    return [1, p + q, p * q]


def fac(p, q):
    """LaTeX for (x+p)(x+q), using square form when equal."""
    a, b = lin(-p), lin(-q)
    if p == q:
        return f"({a})^2"
    return f"({a})({b})"


def em_factor(b, c, diff='easy'):
    # find integer roots of x^2+bx+c = (x+p)(x+q)
    pairs = [(p, c // p) for p in range(-abs(c) - 1, abs(c) + 2) if p != 0 and c % p == 0]
    p, q = next((p, q) for p, q in pairs if p + q == b and p <= q)
    expr = poly([1, b, c])
    cands = []
    # sign-swapped
    cands.append(((-p, -q), "The constant term matches, but the signs of the $x$-terms come out opposite. Which signs make the $x$-terms add to the coefficient in the original expression?"))
    # one sign flipped
    cands.append(((p, -q), "Check the constant term: the product of the two numbers in the factors must equal the original constant term, including its sign."))
    # other factor pair (product right, sum wrong)
    for r, s in pairs:
        if r <= s and r * s == c and r + s not in (b, -b):
            cands.append(((r, s), "These two numbers multiply to the correct constant term, but they do not add to the coefficient of the $x$-term."))
            break
    cands.append(((-p, q), "Check the constant term: the product of the two numbers in the factors must equal the original constant term, including its sign."))
    seen = {tuple(sorted((p, q)))}
    ds = []
    for (r, s), tip in cands:
        key = tuple(sorted((r, s)))
        if key in seen:
            continue
        seen.add(key)
        e = poly(expand2(r, s))
        ds.append((m(fac(r, s)), f"Expand this choice: it equals ${e}$, not ${expr}$. {tip}", None))
        if len(ds) == 3:
            break
    steps = [
        f"To factor ${expr}$, look for two numbers whose product is ${fr(c)}$ (the constant term) and whose sum is ${fr(b)}$ (the coefficient of $x$).",
        f"The numbers ${fr(p)}$ and ${fr(q)}$ work, because ${paren(p)} \\cdot {paren(q)} = {fr(c)}$ and ${paren(p)} + {paren(q)} = {fr(b)}$.",
        f"So ${expr} = {fac(p, q)}$.",
        f"Check by expanding: ${fac(p, q)} = {poly(expand2(p, q))}$, which matches the original expression.",
    ]
    if b == 0:
        steps = [
            f"The expression ${expr}$ is a difference of two squares: ${expr} = x^2 - {fr(q)}^2$.",
            f"Use the identity $u^2 - v^2 = (u - v)(u + v)$ with $u = x$ and $v = {fr(q)}$.",
            f"So ${expr} = (x - {fr(q)})(x + {fr(q)})$.",
            f"Check by expanding: the $x$-terms ${fr(-q)}x$ and ${fr(q)}x$ cancel, leaving ${expr}$.",
        ]
    if b == 0:
        corr = f"(x - {fr(q)})(x + {fr(q)})"
    else:
        corr = fac(p, q)
    return Q('em_factor', diff, f"Which expression is equivalent to ${expr}$?", (m(corr), None), ds, ' '.join(steps), order='shuffle')


def em_distribute(a, b, c, d, op, diff='easy'):
    s = 1 if op == '+' else -1
    X, K = a + s * c, a * b + s * c * d
    expr = f"{a}({lin(-b)}) {op} {c}({lin(-d)})"
    corr = poly([X, K])
    ds = []
    d1 = poly([X, b + s * d])
    ds.append((m(d1), f"The number in front of each set of parentheses must multiply every term inside, including the constant. Did ${a}$ and ${c}$ both multiply the constants?", None))
    if op == '-':
        d2 = poly([X, a * b + c * d])
        ds.append((m(d2), f"When you subtract ${c}({lin(-d)})$, you subtract both of its terms. Check the sign of the constant you got from the second product.", None))
    else:
        d2 = poly([X, a * b + d])
        ds.append((m(d2), f"Check the second product: ${c}$ must multiply the constant inside its parentheses too.", None))
    d3 = poly([a * c * s if op == '-' else a * c, K])
    if d3 in (corr, d1, d2):
        d3 = poly([X + 1, K])
    ds.append((m(d3), "Like terms are combined by adding or subtracting their coefficients. Recheck how you combined the two $x$-terms.", None))
    expl = (f"Distribute ${a}$: ${a}({lin(-b)}) = {poly([a, a * b])}$. "
            f"Distribute ${c}$: ${c}({lin(-d)}) = {poly([c, c * d])}$. "
            + (f"Subtract the second product from the first, changing the sign of both of its terms: ${poly([a, a * b])} - {poly([c, c * d]).replace(' + ', ' @ ').replace(' - ', ' + ').replace(' @ ', ' - ')}$. " if op == '-' else
               f"Add the two products: ${poly([a, a * b])} + {poly([c, c * d])}$. ")
            + f"Combine like terms: ${fr(a)}x {'+' if s > 0 else '-'} {fr(c)}x = {poly([X, 0])}$ and the constants give ${fr(K)}$. "
            f"The equivalent expression is ${corr}$.")
    return Q('em_distribute', diff, f"Which expression is equivalent to ${expr}$?", (m(corr), None), ds, expl, order='shuffle')


def em_expand(a, b, c, d, diff='medium'):
    A, B, C = a * c, a * d + b * c, b * d
    expr = f"({poly([a, b])})({poly([c, d])})"
    corr = poly([A, B, C])
    ds = [
        (m(poly([A, C])), "Multiplying only the first terms and the last terms leaves out two products. Each term in the first binomial must multiply each term in the second.", None),
        (m(poly([A, B, b + d])), "Check the constant term: it comes from multiplying the two constants, not adding them.", None),
        (m(poly([A, a * d - b * c if a * d - b * c != B else B + 2, C])), "Check the $x$-term. It is the sum of the outer product and the inner product; recompute both with their signs.", None),
    ]
    expl = (f"Multiply each term of $({poly([a, b])})$ by each term of $({poly([c, d])})$. "
            f"First: ${lead(a)}x \\cdot {lead(c)}x = {poly([A, 0, 0])}$. "
            f"Outer and inner: ${lead(a)}x \\cdot {paren(d)} = {poly([a * d, 0])}$ and ${paren(b)} \\cdot {lead(c)}x = {poly([b * c, 0])}$, which combine to ${poly([B, 0])}$. "
            f"Last: ${paren(b)} \\cdot {paren(d)} = {fr(C)}$. "
            f"So the product is ${corr}$.")
    return Q('em_expand', diff, f"Which expression is equivalent to ${expr}$?", (m(corr), None), ds, expl, order='shuffle')


def em_complete_square(a, h, k, diff='medium'):
    b, c = -2 * a * h, a * h * h + k
    expr = poly([a, b, c])
    A = '' if a == 1 else fr(a)
    form = lambda hh, kk: f"{A}({lin(hh)})^2{plus(kk)}"
    corr = form(h, k)
    cand = [
        (form(-h, k), f"Expand this choice: $({lin(-h)})^2$ produces a ${fr(-b)}x$ term after multiplying by the leading coefficient, but the original has ${poly([b, 0])}$. Check the sign inside the parentheses."),
        (form(h, c - h * h) if a != 1 else form(h, -k), (
            f"After factoring out ${fr(a)}$, the number you add to complete the square is also multiplied by ${fr(a)}$. Account for that when you adjust the constant."
            if a != 1 else "Check the constant: after writing the perfect square, what must you subtract or add so the constant term matches the original?")),
        (form(h, c + a * h * h), "To keep the expression equivalent, the amount you add to complete the square must be subtracted back out, not added again."),
    ]
    ds = [(m(t), hint, None) for t, hint in cand]
    expl = ((f"Factor ${fr(a)}$ out of the $x^2$- and $x$-terms: ${expr} = {fr(a)}(x^2{plus(F(b, a))}x){plus(c)}$. " if a != 1 else "")
            + f"Half of the $x$-coefficient {'inside the parentheses ' if a != 1 else ''}is ${fr(-h)}$, and its square is ${fr(h * h)}$. "
            + f"Add and subtract ${fr(h * h)}$ inside: ${A}(x^2{plus(-2 * h)}x + {fr(h * h)}) {('- ' + fr(a * h * h)) if a * h * h > 0 else ''}{plus(c)}$. "
            + f"Rewrite the perfect square: ${A}({lin(h)})^2{plus(c - a * h * h)}$. "
            + f"So ${expr} = {corr}$.")
    expl = expl.replace('  ', ' ')
    return Q('em_complete_square', diff, f"Which expression is equivalent to ${expr}$?", (m(corr), None), ds, expl, order='shuffle')


def em_rational(r, s, diff='medium'):
    # (x-r)(x-s)/(x-r) = x - s
    num = poly([1, -(r + s), r * s])
    expr = f"\\dfrac{{{num}}}{{{lin(r)}}}"
    corr = lin(s)
    ds = [
        (m(lin(r)), f"Factor the numerator first. The factor that matches the denominator, ${lin(r)}$, is the one that cancels, so it is not the remaining factor.", None),
        (m(lin(-s)), "Check the sign in the remaining factor: multiply it by the denominator and see whether you get the original numerator.", None),
        (m(poly([1, -(r + s) - 1, r * s]) if False else lin(r + s)), "You cannot cancel individual terms of a sum. Factor the numerator completely, then cancel a whole common factor.", None),
    ]
    expl = (f"Factor the numerator: ${num} = ({lin(r)})({lin(s)})$. "
            f"Since $x \\ne {fr(r)}$, the factor ${lin(r)}$ is not zero, so it can be canceled from the numerator and denominator. "
            f"What remains is ${corr}$. "
            f"Check: $({lin(r)})({lin(s)}) = {num}$.")
    return Q('em_rational', diff, f"For $x \\ne {fr(r)}$, which expression is equivalent to ${expr}$?", (m(corr), None), ds, expl, order='shuffle')


def em_exp_product(c, a, d, b, diff='easy'):
    expr = f"({c}x^{a})({d}x^{b})"
    corr = f"{c * d}x^{{{a + b}}}"
    ds = [
        (m(f"{c * d}x^{{{a * b}}}"), "When you multiply powers with the same base, you keep the base and add the exponents. Multiplying exponents is the rule for a power raised to a power.", None),
        (m(f"{c + d}x^{{{a + b}}}"), "The coefficients are factors of the product, so they are multiplied, not added.", None),
        (m(f"{c + d}x^{{{a * b}}}"), "Treat the coefficients and the powers of $x$ separately: multiply the coefficients, then use the exponent rule for multiplying powers with the same base.", None),
    ]
    expl = (f"Group the coefficients and the powers of $x$: $({c} \\cdot {d})(x^{a} \\cdot x^{b})$. "
            f"Multiply the coefficients: ${c} \\cdot {d} = {c * d}$. "
            f"For powers with the same base, add the exponents: $x^{a} \\cdot x^{b} = x^{{{a}+{b}}} = x^{{{a + b}}}$. "
            f"So the product is ${corr}$.")
    return Q('em_exp_product', diff, f"Which expression is equivalent to ${expr}$?", (m(corr), None), ds, expl, order='shuffle')


def em_exp_power(a, b, c, diff='medium'):
    e = a * b - c
    expr = f"\\dfrac{{(x^{a})^{b}}}{{x^{c}}}"
    def xp(n):
        return 'x' if n == 1 else f"x^{{{n}}}"
    corr = xp(e)
    cands = [(a + b - c, "For a power raised to a power, multiply the exponents. Recheck how you simplified the numerator."),
             (a * b + c, "When dividing powers with the same base, subtract the exponent in the denominator; do not add it."),
             (a + b + c, "Two rules are needed: multiply exponents for a power raised to a power, then subtract exponents when dividing powers with the same base.")]
    ds, seen = [], {e}
    for v, h in cands:
        if v in seen or v <= 0:
            v = e + 2 if e + 2 not in seen else e + 3
        seen.add(v)
        ds.append((m(xp(v)), h, None))
    expl = (f"Use the power-of-a-power rule in the numerator: $(x^{a})^{b} = x^{{{a} \\cdot {b}}} = x^{{{a * b}}}$. "
            f"Divide powers with the same base by subtracting exponents: $\\dfrac{{x^{{{a * b}}}}}{{x^{c}}} = x^{{{a * b} - {c}}}$. "
            f"So the expression is equivalent to ${corr}$.")
    return Q('em_exp_power', diff, f"For $x \\ne 0$, which expression is equivalent to ${expr}$?", (m(corr), None), ds, expl, order='shuffle')


def em_coef_match(p, k, q, r, diff='hard'):
    # (px + k)(qx - r) = pq x^2 + (qk - pr) x - kr ; find k
    A, B, C = p * q, q * k - p * r, -k * r
    prompt = f"If $({p}x + k)({q}x - {r}) = {poly([A, B, C])}$ for all values of $x$, where $k$ is a constant, what is the value of $k$?"
    cands = [(-k, "Check the sign. The constant term of the product is $k$ times $-" + str(r) + "$, so compare signs carefully with the constant in the expanded form."),
             (C, "This is the constant term of the expanded expression itself. Set the constant term of the product equal to it, then solve for $k$."),
             (F(B + p * r, 1), f"The $x$-coefficient is $" + f"{q}k - {p * r}" + "$, not just $" + f"{q}k$" + ". Include both the outer and inner products when matching coefficients.")]
    ds, seen = [], {k}
    for v, h in cands:
        v = F(v)
        if v in seen:
            v = k + 2 if k + 2 not in seen else k - 3
        seen.add(v)
        ds.append(N(v)[:1] + (h,) + N(v)[1:])
    expl = (f"Expand the left side: $({p}x + k)({q}x - {r}) = {A}x^2 + ({q}k - {p * r})x - {r}k$. "
            f"Since the two sides are equal for all $x$, their constant terms are equal: $-{r}k = {fr(C)}$, so $k = {fr(k)}$. "
            f"Check with the $x$-coefficients: ${q}({fr(k)}) - {p * r} = {fr(B)}$, which matches.")
    return Q('em_coef_match', diff, prompt, N(k), ds, expl)


def em_long_division(a, b, c, r, diff='hard'):
    q1 = b + a * r
    R = c + r * q1
    assert R != 0
    num = poly([a, b, c])
    prompt = f"Which expression is equivalent to $\\dfrac{{{num}}}{{{lin(r)}}}$ for $x \\ne {fr(r)}$?"
    def form(qa, qb, rem, den=lin(r)):
        return f"{poly([qa, qb])}{' + ' if rem > 0 else ' - '}\\dfrac{{{abs(rem)}}}{{{den}}}"
    corr = form(a, q1, R)
    qb2 = b - a * r
    R2 = c - r * qb2
    ds = [
        (m(form(a, qb2, R2) if R2 != 0 and (qb2, R2) != (q1, R) else form(a, q1, R, lin(-r))), f"When you divide by ${lin(r)}$ with synthetic division, use ${fr(r)}$ (the value that makes the divisor zero), not its opposite.", None),
        (m(poly([a, q1])), "Division leaves a remainder here. The remainder must appear as a fraction over the divisor.", None),
        (m(form(a, q1, c - r * q1 if c - r * q1 not in (0, R) else R + 1)), "Recheck the last subtraction step: subtract the entire product of the divisor and the last term of the quotient.", None),
    ]
    expl = (f"Divide ${num}$ by ${lin(r)}$. "
            f"Divide the leading term: $\\dfrac{{{fr(a)}x^2}}{{x}} = {poly([a, 0])}$, and subtract ${poly([a, 0])}({lin(r)}) = {poly([a, -a * r, 0])}$ to leave ${poly([q1, c])}$. "
            f"Divide again: $\\dfrac{{{poly([q1, 0])}}}{{x}} = {fr(q1)}$, and subtract ${paren(q1)}({lin(r)}) = {poly([q1, -q1 * r])}$ to leave a remainder of ${fr(R)}$. "
            f"So the quotient is ${poly([a, q1])}$ with remainder ${fr(R)}$, and the expression equals ${corr}$.")
    return Q('em_long_division', diff, prompt, (m(corr), None), ds, expl, order='shuffle')


def em_rational_exponent(p, q, mm, n, s, diff='hard'):
    e = F(p, q) + F(mm, n) - s
    def xp(v):
        v = F(v)
        if v == 1:
            return 'x'
        if v.denominator == 1:
            return f"x^{{{v.numerator}}}"
        return f"x^{{{v.numerator}/{v.denominator}}}"
    xm = 'x' if mm == 1 else f"x^{{{mm}}}"
    root = f"\\sqrt[{n}]{{{xm}}}" if n != 2 else f"\\sqrt{{{xm}}}"
    sx = 'x' if s == 1 else f"x^{{{s}}}"
    prompt = f"For $x > 0$, which expression is equivalent to $\\dfrac{{x^{{{p}/{q}}} \\cdot {root}}}{{{sx}}}$?"
    cands = [(F(p, q) + F(n, mm) - s, f"Rewrite the radical with the rule $\\sqrt[n]{{x^m}} = x^{{m/n}}$: the power inside goes in the numerator of the exponent and the index goes in the denominator."),
             (F(p, q) * F(mm, n) - s, "When you multiply powers with the same base, add the exponents instead of multiplying them."),
             (F(p, q) + F(mm, n) + s, "Dividing by a power of $x$ subtracts its exponent. Recheck the last step.")]
    ds, seen = [], {e}
    for v, h in cands:
        if v in seen or v == 0:
            v = e + F(1, 2)
        seen.add(v)
        ds.append((m(xp(v)), h, None))
    expl = (f"Rewrite the radical as a power: ${root} = x^{{{mm}/{n}}}$. "
            f"Multiply powers with the same base by adding exponents, and divide by subtracting: the exponent is $\\dfrac{{{p}}}{{{q}}} + \\dfrac{{{mm}}}{{{n}}} - {s}$. "
            f"Use a common denominator: ${fr(F(p, q))} + {fr(F(mm, n))} - {s} = {fr(e)}$. "
            f"So the expression is equivalent to ${xp(e)}$.")
    return Q('em_rational_exponent', diff, prompt, (m(xp(e)), None), ds, expl, order='shuffle')


def em_add_fractions(a, p, b, q, diff='medium'):
    # a/(x+p) + b/(x-q)
    num = [a + b, -a * q + b * p]
    den = f"({lin(-p)})({lin(q)})"
    corr = f"\\dfrac{{{poly(num)}}}{{{den}}}"
    prompt = f"For $x \\ne {fr(-p)}$ and $x \\ne {fr(q)}$, which expression is equivalent to $\\dfrac{{{a}}}{{{lin(-p)}}} + \\dfrac{{{b}}}{{{lin(q)}}}$?"
    alt = [a + b, a * q - b * p]
    if alt == num:
        alt = [a + b, -a * q - b * p]
    ds = [
        (m(f"\\dfrac{{{a + b}}}{{{poly([2, p - q])}}}"), "Fractions are not added by adding numerators and adding denominators. Rewrite both fractions over a common denominator first.", None),
        (m(f"\\dfrac{{{a + b}}}{{{den}}}"), "After writing both fractions over the common denominator, each numerator must be multiplied by the factor its denominator was missing.", None),
        (m(f"\\dfrac{{{poly(alt)}}}{{{den}}}"), "Recheck the signs when you multiply each numerator by the missing factor from the other denominator.", None),
    ]
    expl = (f"Use the common denominator ${den}$. "
            f"Rewrite the numerators: ${lead(a)}({lin(q)}) + {lead(b)}({lin(-p)}) = {poly([a, -a * q])} {'+' if True else ''} {poly([b, b * p])}$. ".replace('+ -', '- ')
            + f"Combine like terms to get ${poly(num)}$. "
            f"So the sum is ${corr}$.")
    return Q('em_add_fractions', diff, prompt, (m(corr), None), ds, expl, order='shuffle')
