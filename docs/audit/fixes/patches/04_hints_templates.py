# Batch 04: template hints made item-specific. The existing hint already names the slip;
# each handler recomputes that slip with the item's own numbers (via sympy) and states it.
import re
import sympy as sp
from sympy.parsing.latex import parse_latex
P = {}
x = sp.Symbol('x')

def L2S(s):
    s = s.strip().strip('$').replace('\\dfrac', '\\frac').replace('\\tfrac', '\\frac').replace('\\left', '').replace('\\right', '')
    return sp.sympify(str(parse_latex(s)), locals={'x': x})

def tex(e):
    t = sp.latex(sp.nsimplify(e) if not isinstance(e, sp.Basic) else e)
    t = t.replace('\\left(', '(').replace('\\right)', ')')
    return re.sub(r'(\d) ([a-z])', r'\1\2', t)

def poly(s):
    t = s.strip().strip('$').replace('{', '(').replace('}', ')').replace('^', '**')
    t = re.sub(r'(\d)\s*x', r'\1*x', t); t = re.sub(r'(\d|x|\))\s*\(', r'\1*(', t)
    return sp.Poly(sp.expand(sp.sympify(t, locals={'x': x})), x)

def mth(m):
    return '$' + m + '$'

def coef(p, n):
    return p.coeff_monomial(x ** n)

def term(c, n):
    c = sp.nsimplify(c)
    if n == 0: return tex(c)
    v = 'x' if n == 1 else f'x^{n}'
    if c == 1: return v
    if c == -1: return '-' + v
    return tex(c) + v

H = {}   # hint prefix -> handler(row, choice_text) -> new hint or None

# --- (ax+b)(cx+d) ---
def binom(r):
    m = re.search(r'equivalent to \$\(([^()]*)\)\(([^()]*)\)\$', r['promptText'])
    if not m: return None
    p1, p2 = poly(m.group(1)), poly(m.group(2))
    a, b = coef(p1, 1), coef(p1, 0); c, d = coef(p2, 1), coef(p2, 0)
    return a, b, c, d
def h_xterm(r, ch):
    t = binom(r)
    if not t: return None
    a, b, c, d = t
    return (f"Check the $x$-term: the outer product is $({term(a,1)})({tex(d)}) = {term(a*d,1)}$ and the inner product is "
            f"$({tex(b)})({term(c,1)}) = {term(b*c,1)}$, so together they give ${term(a*d+b*c,1)}$.")
def h_const(r, ch):
    t = binom(r)
    if not t: return None
    a, b, c, d = t
    return f"The constant term is the product of the constants, $({tex(b)})({tex(d)}) = {tex(b*d)}$, not their sum, ${tex(b+d)}$."
def h_firstlast(r, ch):
    t = binom(r)
    if not t: return None
    a, b, c, d = t
    return (f"This keeps only the first-terms product and the last-terms product. The outer and inner products, ${term(a*d,1)}$ and ${term(b*c,1)}$, "
            f"are missing; they add a middle term of ${term(a*d+b*c,1)}$.")
H['Check the $x$-term. It is the sum'] = h_xterm
H['Check the constant term: it comes from multiplying'] = h_const
H['Multiplying only the first terms and the last terms'] = h_firstlast

# --- p/(x+a) + q/(x+b) ---
def fracs(r):
    m = re.search(r'equivalent to \$\\dfrac\{(-?\d+)\}\{x ([+-]) (\d+)\} ([+-]) \\dfrac\{(\d+)\}\{x ([+-]) (\d+)\}\$', r['promptText'])
    if not m: return None
    p = int(m.group(1)); a = int(m.group(3)) * (1 if m.group(2) == '+' else -1)
    q = int(m.group(5)) * (1 if m.group(4) == '+' else -1); b = int(m.group(7)) * (1 if m.group(6) == '+' else -1)
    return p, a, q, b
def fx(a): return f'(x + {a})' if a >= 0 else f'(x - {-a})'
def h_fsigns(r, ch):
    t = fracs(r)
    if not t: return None
    p, a, q, b = t
    n1, n2 = sp.expand(p * (x + b)), sp.expand(q * (x + a))
    return (f"Multiply each numerator by the factor its denominator is missing: ${p}{fx(b)} = {tex(n1)}$ and ${tex(q)}{fx(a)} = {tex(n2)}$. "
            f"Their sum is ${tex(sp.expand(n1+n2))}$; check the signs in your numerator.")
def h_fnaive(r, ch):
    t = fracs(r)
    if not t: return None
    p, a, q, b = t
    return (f"Adding the numerators and the denominators separately is not how fractions add. Use the common denominator ${fx(a)}{fx(b)}$ and rewrite "
            f"the numerators as ${p}{fx(b)}$ and ${tex(q)}{fx(a)}$.")
def h_fmissing(r, ch):
    t = fracs(r)
    if not t: return None
    p, a, q, b = t
    return (f"Over the common denominator ${fx(a)}{fx(b)}$, the numerators are ${p}{fx(b)}$ and ${tex(q)}{fx(a)}$, not just ${p}$ and ${tex(q)}$. "
            f"Together they give ${tex(sp.expand(p*(x+b)+q*(x+a)))}$.")
H['Recheck the signs when you multiply each numerator'] = h_fsigns
H['Fractions are not added by adding numerators'] = h_fnaive
H['After writing both fractions over the common denominator'] = h_fmissing

# --- vertex form a(x-h)^2+k: coordinates and max/min ---
def vform(r):
    m = re.search(r'= (-?\d*)\(x ([+-]) (\d+)\)\^2 ([+-]) (\d+)\$', r['promptText'])
    if not m: return None
    a = m.group(1); a = 1 if a in ('',) else (-1 if a == '-' else int(a))
    h = int(m.group(3)) * (-1 if m.group(2) == '+' else 1); k = int(m.group(5)) * (1 if m.group(4) == '+' else -1)
    return a, h, k, m.group(2) + ' ' + m.group(3)
def h_vorder(r, ch):
    t = vform(r)
    if not t: return None
    a, h, k, inside = t
    return f"This swaps the coordinates. The vertex is $(h, k)$: the $x$-coordinate ${h}$ comes from $(x {inside})$ and the $y$-coordinate ${k}$ is the constant outside."
def h_vsignx(r, ch):
    t = vform(r)
    if not t: return None
    a, h, k, inside = t
    return f"$(x {inside})$ is $(x - ({h}))$, so the $x$-coordinate of the vertex is ${h}$, not ${-h}$."
def h_vsigny(r, ch):
    t = vform(r)
    if not t: return None
    a, h, k, inside = t
    return f"The constant outside the parentheses is ${k}$, and it is the $y$-coordinate of the vertex with its sign unchanged, so the $y$-coordinate is ${k}$, not ${-k}$."
def h_vconst(r, ch):
    t = vform(r)
    if not t: return None
    a, h, k, inside = t
    word = 'maximum' if a < 0 else 'minimum'
    return f"In $a(x - h)^2 + k$ the {word} value is $k$, and here $k = {k}$ with its sign kept, not ${-k}$."
def h_vlead(r, ch):
    t = vform(r)
    if not t: return None
    a, h, k, inside = t
    word = 'maximum' if a < 0 else 'minimum'
    return f"${a}$ is the leading coefficient; it shows the parabola opens {'down' if a < 0 else 'up'}. The {word} value is the constant $k = {k}$, reached at $x = {h}$."
def h_vxval(r, ch):
    t = vform(r)
    if t:
        a, h, k, inside = t
        word = 'maximum' if a < 0 else 'minimum'
        return f"${h}$ is the $x$-value where the {word} occurs. The {word} value is the output there: $f({h}) = {k}$."
    return None
H['Check the order: the first coordinate comes from inside'] = h_vorder
H['In vertex form $a(x - h)^2 + k$, the expression inside'] = h_vsignx
H['The constant added outside the parentheses is the $y$-coordinate'] = h_vsigny
H['The constant outside the parentheses keeps its sign'] = h_vconst
H['The leading coefficient tells you whether the parabola opens'] = h_vlead
def h_xvalue_any(r, ch):
    t = vform(r)
    if t: return h_vxval(r, ch)
    t = ffact(r)
    if t: return h_ffx(r, ch)
    return None
H['This is the $x$-value where the m'] = h_xvalue_any

# --- factored form a(x-p)(x-q): intercepts, min/max ---
def ffact(r):
    m = re.search(r'f\(x\) = (-?\d*)\(x ([+-]) (\d+)\)\(x ([+-]) (\d+)\)\$', r['promptText'])
    if not m: return None
    a = m.group(1); a = 1 if a == '' else (-1 if a == '-' else int(a))
    p = int(m.group(3)) * (-1 if m.group(2) == '+' else 1); q = int(m.group(5)) * (-1 if m.group(4) == '+' else 1)
    return a, p, q
def fac(p): return f'(x + {-p})' if p < 0 else f'(x - {p})'
def h_isign(r, ch):
    t = ffact(r)
    if not t: return None
    a, p, q = t
    return f"Set each factor equal to zero: ${fac(p)} = 0$ gives $x = {p}$, and ${fac(q)} = 0$ gives $x = {q}$. Check the signs of your values."
def h_ilead(r, ch):
    t = ffact(r)
    if not t: return None
    a, p, q = t
    if a == 1: return h_isign(r, ch)
    return f"The leading coefficient ${a}$ is never zero, so it does not give an $x$-intercept. Only ${fac(p)}$ and ${fac(q)}$ can equal zero, at $x = {p}$ and $x = {q}$."
def ffvals(r):
    a, p, q = ffact(r); v = sp.Rational(p + q, 2); prod = (v - p) * (v - q)
    return a, p, q, v, prod, a * prod, a * p * q
def h_fflead(r, ch):
    if not ffact(r): return None
    a, p, q, v, prod, val, f0 = ffvals(r)
    return f"At the vertex $x = {tex(v)}$, $({tex(v)} {'+' if -p>=0 else '-'} {abs(p)})({tex(v)} {'+' if -q>=0 else '-'} {abs(q)}) = {tex(prod)}$; multiply by the leading coefficient ${a}$ to get ${tex(val)}$."
def h_ff0(r, ch):
    if not ffact(r): return None
    a, p, q, v, prod, val, f0 = ffvals(r)
    word = 'minimum' if a > 0 else 'maximum'
    return f"${tex(f0)}$ is $f(0)$. The {word} occurs at the vertex, halfway between the zeros ${p}$ and ${q}$, at $x = {tex(v)}$."
def h_ffx(r, ch):
    if not ffact(r): return None
    a, p, q, v, prod, val, f0 = ffvals(r)
    word = 'minimum' if a > 0 else 'maximum'
    return f"${tex(v)}$ is the $x$-coordinate of the vertex. The {word} value is the output there: $f({tex(v)}) = {tex(val)}$."
H['A factor $(x + p)$ equals zero when'] = h_isign
H['Set each factor equal to zero separately and solve'] = h_isign
H['The leading coefficient does not produce an $x$-intercept'] = h_ilead
H['Include the leading coefficient when you evaluate'] = h_fflead
H['This is $f(0)$. The minimum occurs at the vertex, which'] = h_ff0
H['This is $f(0)$. The maximum occurs at the vertex, which'] = h_ff0
H['This is the $x$-coordinate of the vertex. The minimum value is the output $f(x)$ there.'] = h_ffx
H['This is the $x$-coordinate of the vertex. The maximum value is the output $f(x)$ there.'] = h_ffx

# --- sqrt(x + a) = x - b ---
def sqrteq(r):
    m = re.search(r'equation \$\\sqrt\{([^}]*)\} = ([^$]*)\$', r['promptText'])
    if not m: return None
    L, R = L2S(m.group(1)), L2S(m.group(2))
    cands = sp.solve(sp.Eq(L, R ** 2), x)
    good = [c for c in cands if sp.simplify(R.subs(x, c)) >= 0]
    bad = [c for c in cands if c not in good]
    return L, R, cands, good, bad
def h_sq_ext(r, ch):
    t = sqrteq(r)
    if not t: return None
    L, R, cands, good, bad = t
    if not bad: return None
    c = bad[0]
    return (f"Squaring gives the candidates {' and '.join('$'+tex(v)+'$' for v in sorted(cands))}. Check $x = {tex(c)}$ in the original equation: "
            f"the left side is $\\sqrt{{{tex(L.subs(x,c))}}} = {tex(sp.sqrt(L.subs(x,c)))}$ but the right side is ${tex(R.subs(x,c))}$, so it is extraneous.")
def h_sq_none(r, ch):
    t = sqrteq(r)
    if not t: return None
    L, R, cands, good, bad = t
    if not good: return None
    c = good[0]
    return f"Check $x = {tex(c)}$ in the original equation: both sides equal ${tex(R.subs(x,c))}$, so the equation does have a solution."
H['Squaring both sides can create extraneous'] = h_sq_ext
H['Squaring both sides gives a quadratic with two candidates'] = h_sq_none

# --- polynomial division ---
def pdiv(r):
    m = re.search(r'equivalent to \$\\dfrac\{([^{}]*)\}\{([^{}]*)\}\$ for', r['promptText'])
    if not m: return None
    n, d = poly(m.group(1)), poly(m.group(2))
    q, rem = sp.div(n, d)
    return n, d, q, rem, m.group(2)
def h_rem(r, ch):
    t = pdiv(r)
    if not t: return None
    n, d, q, rem, ds = t
    return f"${tex(q.as_expr())}$ is only the quotient. Dividing leaves a remainder of ${tex(rem.as_expr())}$, which must be written as $\\dfrac{{{tex(rem.as_expr())}}}{{{ds}}}$."
def h_lastsub(r, ch):
    t = pdiv(r)
    if not t: return None
    n, d, q, rem, ds = t
    return f"Recheck the last subtraction: subtracting the whole product of the divisor and the last quotient term leaves a remainder of ${tex(rem.as_expr())}$."
H['Division leaves a remainder here'] = h_rem
H['Recheck the last subtraction step'] = h_lastsub

# --- exponent rules: x^{p} * root * / x ---
def radexp(r):
    m = re.search(r'\$\\dfrac\{x\^\{?([\d/]+)\}? \\cdot \\sqrt\[(\d+)\]\{x(?:\^\{?(\d+)\}?)?\}\}\{x(?:\^\{?([\d/]+)\}?)?\}\$', r['promptText'])
    if not m: return None
    p = sp.Rational(m.group(1)); n = int(m.group(2)); mm = int(m.group(3) or 1); d = sp.Rational(m.group(4) or 1)
    return p, sp.Rational(mm, n), d
def h_rdiv(r, ch):
    t = radexp(r)
    if not t: return None
    p, s, d = t
    return f"Dividing by $x^{{{tex(d)}}}$ subtracts ${tex(d)}$ from the exponent: ${tex(p)} + {tex(s)} - {tex(d)} = {tex(p+s-d)}$."
def h_rmul(r, ch):
    t = radexp(r)
    if not t: return None
    p, s, d = t
    return f"When multiplying powers with the same base, add the exponents: ${tex(p)} + {tex(s)}$, not ${tex(p)} \\cdot {tex(s)}$."
def h_rrad(r, ch):
    t = radexp(r)
    if not t: return None
    p, s, d = t
    return f"The radical is $x^{{{tex(s)}}}$: the power inside is the numerator and the index is the denominator. Then the exponent is ${tex(p)} + {tex(s)} - {tex(d)} = {tex(p+s-d)}$."
H['Dividing by a power of $x$ subtracts its exponent'] = h_rdiv
H['When you multiply powers with the same base, add the exponents instead'] = h_rmul
H['Rewrite the radical with the rule'] = h_rrad

# --- (x^a)^b / x^c ---
def powpow(r):
    m = re.search(r'\$\\dfrac\{\(x\^(\d+)\)\^(\d+)\}\{x\^(\d+)\}\$', r['promptText'])
    if not m: return None
    return tuple(int(g) for g in m.groups())
def h_pp1(r, ch):
    t = powpow(r)
    if not t: return None
    a, b, c = t
    return f"$(x^{a})^{b} = x^{{{a*b}}}$: a power raised to a power multiplies the exponents ($ {a} \\cdot {b}$), not adds them."
def h_pp2(r, ch):
    t = powpow(r)
    if not t: return None
    a, b, c = t
    return f"Dividing $x^{{{a*b}}}$ by $x^{c}$ subtracts the exponents: ${a*b} - {c} = {a*b-c}$, not ${a*b} + {c}$."
def h_pp3(r, ch):
    t = powpow(r)
    if not t: return None
    a, b, c = t
    return f"Use both rules: $(x^{a})^{b} = x^{{{a*b}}}$, then $\\dfrac{{x^{{{a*b}}}}}{{x^{c}}} = x^{{{a*b-c}}}$."
H['For a power raised to a power, multiply the exponents'] = h_pp1
H['When dividing powers with the same base, subtract the exponent'] = h_pp2
H['Two rules are needed: multiply exponents'] = h_pp3

# --- parabola y = x^2 + bx + c tangent to y = mx + k ---
def tang(r):
    m = re.search(r'graph of \$y = ([^$]+)\$ intersects the line \$y = ([^$]+?) \+ k\$ at exactly one point', r['promptText'])
    if not m: return None
    Pq = poly(m.group(1)); ml = coef(poly(m.group(2)), 1)
    b2 = coef(Pq, 1) - ml; a = coef(Pq, 2); c = coef(Pq, 0)
    k = c - b2 ** 2 / (4 * a)
    return a, b2, c, ml, k
def h_t4(r, ch):
    t = tang(r)
    if not t: return None
    a, b2, c, ml, k = t
    return f"The discriminant is $b^2 - 4ac = ({tex(b2)})^2 - 4({tex(a)})({tex(c)} - k)$. Keep the factor of $4$: setting it to $0$ gives ${tex(b2**2)} = {tex(4*a)}({tex(c)} - k)$, so $k = {tex(k)}$."
def h_tmove(r, ch):
    t = tang(r)
    if not t: return None
    a, b2, c, ml, k = t
    return f"Moving ${term(ml,1)}$ to the parabola's side subtracts it, so the $x$-coefficient becomes ${tex(b2)}$, not ${tex(b2+2*ml)}$."
H['The discriminant is $b^2 - 4ac$. Include the factor of $4$ when you solve for $k$.'] = h_t4
H["When you move the line's terms to the parabola's side"] = h_tmove

# --- parabola with vertex (h,k) through point: value of a ---
def para(r):
    m = re.search(r'vertex \$\((-?\d+), (-?\d+)\)\$ and passes through the point \$\((-?\d+), (-?\d+)\)\$', r['promptText'])
    if not m: return None
    h, k, px, py = map(int, m.groups())
    return h, k, px, py, sp.Rational(py - k, (px - h) ** 2)
def h_psign(r, ch):
    t = para(r)
    if not t: return None
    h, k, px, py, a = t
    hs = f'{px} - {h}' if h >= 0 else f'{px} + {-h}'; ks = f'+ {k}' if k >= 0 else f'- {-k}'
    return f"Substitute $({px}, {py})$: ${py} = a({hs})^2 {ks}$, so ${py - k} = {(px-h)**2}a$ and $a = {tex(a)}$. The point is {'above' if py > k else 'below'} the vertex, so the parabola opens {'up' if a > 0 else 'down'}."
def h_psq(r, ch):
    t = para(r)
    if not t: return None
    h, k, px, py, a = t
    hs = f'{px} - {h}' if h >= 0 else f'{px} + {-h}'
    return f"The horizontal distance from the vertex, ${hs} = {px-h}$, is squared: $({px-h})^2 = {(px-h)**2}$. Then $a = \\dfrac{{{py-k}}}{{{(px-h)**2}}} = {tex(a)}$."
H['Check the sign. Substitute the point, then isolate $a$'] = h_psign
H['The horizontal distance from the vertex is squared'] = h_psq

# --- quadratic formula ---
def qf(r):
    m = re.search(r'solutions to the equation \$([^$]+) = 0\$', r['promptText'])
    if not m: return None
    p = poly(m.group(1))
    if p.degree() != 2: return None
    a, b, c = coef(p, 2), coef(p, 1), coef(p, 0)
    return a, b, c, b * b - 4 * a * c
def h_qsign(r, ch):
    t = qf(r)
    if not t: return None
    a, b, c, D = t
    return f"The first term is $-\\dfrac{{b}}{{2a}} = -\\dfrac{{{tex(b)}}}{{{tex(2*a)}}} = {tex(-b/(2*a))}$. Check the sign of $b = {tex(b)}$."
def h_qdivb(r, ch):
    t = qf(r)
    if not t: return None
    a, b, c, D = t
    return f"Divide every term of $\\dfrac{{{tex(-b)} \\pm \\sqrt{{{tex(D)}}}}}{{{tex(2*a)}}}$ by ${tex(2*a)}$, including ${tex(-b)}$, which becomes ${tex(-b/(2*a))}$."
def h_qdivr(r, ch):
    t = qf(r)
    if not t: return None
    a, b, c, D = t
    return f"$\\sqrt{{{tex(D)}}} = {tex(sp.sqrt(D))}$, and the whole numerator is divided by ${tex(2*a)}$, so the radical part becomes ${tex(sp.sqrt(D)/(2*a))}$."
H['In the quadratic formula the first term is'] = h_qsign
H['Every term of the numerator $-b \\pm'] = h_qdivb
H['After applying the quadratic formula, divide the entire numerator'] = h_qdivr

# --- no real solutions: least integer c ---
def nrs(r):
    m = re.search(r'equation \$(-?\d*)x\^2 ([+-]) (\d+)x \+ c = 0\$', r['promptText'])
    if not m: return None
    a = int(m.group(1) or 1); b = int(m.group(3)) * (1 if m.group(2) == '+' else -1)
    return a, b, sp.Rational(b * b, 4 * a)
def h_ndir(r, ch):
    t = nrs(r)
    if not t: return None
    a, b, th = t
    return f"$b^2 - 4ac < 0$ means ${b*b} - {4*a}c < 0$, so $c > {tex(th)}$: the least integer is positive. Check the direction of the inequality and the sign."
def h_n4(r, ch):
    t = nrs(r)
    if not t: return None
    a, b, th = t
    return f"Keep the factor of $4$: ${b*b} - 4({a})c < 0$ gives $c > \\dfrac{{{b*b}}}{{{4*a}}} = {tex(th)}$, not $c > \\dfrac{{{b*b}}}{{{a}}}$."
def h_ntest(r, ch):
    t = nrs(r)
    if not t: return None
    a, b, th = t
    try: v = int(ch.strip().strip('$'))
    except Exception: return None
    D = b * b - 4 * a * v
    return f"Test $c = {v}$: the discriminant is ${b*b} - {4*a}({v}) = {D}$, which is {'zero' if D == 0 else 'positive'}, so the equation has a real solution."
H['No real solutions means $b^2 - 4ac < 0$'] = h_ndir
H['The discriminant is $b^2 - 4ac$. Include the factor of $4$ when solving the inequality for $c$.'] = h_n4
H['Test this value in the discriminant'] = h_ntest

# --- circle radius by completing the square ---
def circ(r):
    m = re.search(r'graph of \$x\^2 ([+-] \d+)x \+ y\^2 ([+-] \d+)y = (-?\d+)\$ is a circle', r['promptText'])
    if not m: return None
    bx = int(m.group(1).replace(' ', '')); by = int(m.group(2).replace(' ', '')); c = int(m.group(3))
    ax, ay = (bx // 2) ** 2, (by // 2) ** 2
    return bx, by, c, ax, ay, c + ax + ay
def h_c1(r, ch):
    t = circ(r)
    if not t: return None
    bx, by, c, ax, ay, r2 = t
    return f"Completing the square adds $({bx//2})^2 = {ax}$ for $x$ and $({by//2})^2 = {ay}$ for $y$; both must be added to the right side: ${c} + {ax} + {ay} = {r2} = r^2$."
def h_c3(r, ch):
    t = circ(r)
    if not t: return None
    bx, by, c, ax, ay, r2 = t
    return f"${r2}$ is $r^2$. The radius is $\\sqrt{{{r2}}} = {tex(sp.sqrt(r2))}$."
H['Complete the square for both variables, and add both'] = h_c1
H['The right side becomes $r^2$ only after'] = h_c1
H['This is $r^2$. The radius is the square root'] = h_c3

# --- rational expression cancel ---
def canc(r):
    m = re.search(r'equivalent to \$\\dfrac\{([^{}]*)\}\{([^{}]*)\}\$\?', r['promptText'])
    if not m: return None
    n, d = L2S(m.group(1)), L2S(m.group(2))
    q = sp.cancel(n / d)
    return n, d, q, m.group(2)
def h_cterm(r, ch):
    t = canc(r)
    if not t: return None
    n, d, q, ds = t
    return f"Terms of a sum cannot be canceled one at a time. Factor first: ${tex(sp.factor(n))}$; canceling the whole factor ${ds}$ leaves ${tex(q)}$."
def h_csign(r, ch):
    t = canc(r)
    if not t: return None
    n, d, q, ds = t
    try: e = L2S(ch)
    except Exception: return None
    return f"Multiply this choice by the denominator: $({ch.strip().strip('$')})({ds}) = {tex(sp.expand(e*d))}$, not ${tex(sp.expand(n))}$. Check the sign."
H['You cannot cancel individual terms of a sum'] = h_cterm
H['Check the sign in the remaining factor'] = h_csign

# --- standard form vertex ---
def sform(r):
    m = re.search(r'(?:parabola \$y = |f\(x\) = )([^$]+)\$', r['promptText'])
    if not m: return None
    try: p = poly(m.group(1))
    except Exception: return None
    if p.degree() != 2: return None
    a, b, c = coef(p, 2), coef(p, 1), coef(p, 0)
    h = -b / (2 * a); k = p.as_expr().subs(x, h)
    return a, b, c, h, k
def h_s1(r, ch):
    t = sform(r)
    if not t: return None
    a, b, c, h, k = t
    return f"The $x$-coordinate is $-\\dfrac{{b}}{{2a}} = -\\dfrac{{{tex(b)}}}{{2({tex(a)})}} = {tex(h)}$. Check the sign."
def h_s2(r, ch):
    t = sform(r)
    if not t: return None
    a, b, c, h, k = t
    return f"${tex(c)}$ is the $y$-intercept. The second coordinate is the value at the vertex: substitute $x = {tex(h)}$ to get ${tex(k)}$."
def h_s3(r, ch):
    t = sform(r)
    if not t: return None
    a, b, c, h, k = t
    return f"Include the $2$ in the denominator: $-\\dfrac{{b}}{{2a}} = -\\dfrac{{{tex(b)}}}{{{tex(2*a)}}} = {tex(h)}$, not $-\\dfrac{{{tex(b)}}}{{{tex(a)}}}$."
def h_s4(r, ch):
    t = sform(r)
    if not t: return None
    a, b, c, h, k = t
    return f"${tex(h)}$ is the $x$-coordinate of the vertex. The minimum value is the output there: $f({tex(h)}) = {tex(k)}$."
def h_s5(r, ch):
    t = sform(r)
    if not t: return None
    a, b, c, h, k = t
    return f"${tex(c)}$ is $f(0)$, the $y$-intercept. The minimum occurs at the vertex, $x = {tex(h)}$, where $f({tex(h)}) = {tex(k)}$."
def h_s6(r, ch):
    t = sform(r)
    if not t: return None
    a, b, c, h, k = t
    return f"After factoring out ${tex(a)}$, the amount added inside the parentheses is multiplied by ${tex(a)}$ when you balance the expression. The minimum value is $f({tex(h)}) = {tex(k)}$."
H['The $x$-coordinate of the vertex is $-\\dfrac{b}{2a}$. Check the sign.'] = h_s1
H["The second coordinate is the $y$-value at the vertex"] = h_s2
H['The formula for the $x$-coordinate is $-\\dfrac{b}{2a}$; include the $2$'] = h_s3
H['This is the $x$-coordinate of the vertex. The minimum value is the output $f(x)$ at that $x$-value.'] = h_s4
H['This is $f(0)$, the $y$-intercept. The minimum occurs at the vertex, not necessarily'] = h_s5
H['When completing the square, the amount added inside the parentheses is multiplied'] = h_s6

# --- sum of solutions ---
def ssum(r):
    m = re.search(r'sum of the solutions to the equation \$([^$]+) = 0\$', r['promptText'])
    if not m: return None
    p = poly(m.group(1)); return coef(p, 2), coef(p, 1), coef(p, 0)
def h_ss1(r, ch):
    t = ssum(r)
    if not t: return None
    a, b, c = t
    return f"The sum of the solutions is $-\\dfrac{{b}}{{a}} = -\\dfrac{{{tex(b)}}}{{{tex(a)}}} = {tex(-b/a)}$. Check the sign."
def h_ss2(r, ch):
    t = ssum(r)
    if not t: return None
    a, b, c = t
    return f"$\\dfrac{{c}}{{a}} = {tex(c/a)}$ is the product of the solutions. Their sum is $-\\dfrac{{b}}{{a}} = {tex(-b/a)}$."
def h_ss3(r, ch):
    t = ssum(r)
    if not t: return None
    a, b, c = t
    return f"Divide by the leading coefficient ${tex(a)}$: the sum is $-\\dfrac{{b}}{{a}} = {tex(-b/a)}$, not $-b = {tex(-b)}$."
H['Check the sign. For $ax^2 + bx + c = 0$, the sum'] = h_ss1
H['The ratio $\\dfrac{c}{a}$ gives the product'] = h_ss2
H['Divide by the leading coefficient. The sum of the solutions'] = h_ss3

# --- monomial product (ax^m)(bx^n) ---
def mono(r):
    m = re.search(r'equivalent to \$\((\d+)x\^(\d+)\)\((\d+)x\^(\d+)\)\$', r['promptText'])
    return tuple(map(int, m.groups())) if m else None
def h_m1(r, ch):
    t = mono(r)
    if not t: return None
    a, m_, b, n = t
    return f"Multiplying powers of $x$ adds the exponents: $x^{m_} \\cdot x^{n} = x^{{{m_+n}}}$, not $x^{{{m_*n}}}$."
def h_m2(r, ch):
    t = mono(r)
    if not t: return None
    a, m_, b, n = t
    return f"The coefficients are multiplied: ${a} \\cdot {b} = {a*b}$, not ${a} + {b} = {a+b}$."
def h_m3(r, ch):
    t = mono(r)
    if not t: return None
    a, m_, b, n = t
    return f"Handle the parts separately: ${a} \\cdot {b} = {a*b}$ for the coefficient and $x^{m_} \\cdot x^{n} = x^{{{m_+n}}}$ for the variable, giving ${a*b}x^{{{m_+n}}}$."
H['When you multiply powers with the same base, you keep the base and add'] = h_m1
H['The coefficients are factors of the product'] = h_m2
H['Treat the coefficients and the powers of $x$ separately'] = h_m3

# --- evaluate quadratic f(n) ---
def fev(r):
    m = re.search(r'f\(x\) = ([^$]+)\$\. What is the value of \$f\((-?\d+)\)\$', r['promptText'])
    if not m: return None
    try: e = L2S(m.group(1))
    except Exception: return None
    return e, int(m.group(2))
def h_e1(r, ch):
    t = fev(r)
    if not t: return None
    e, n = t
    p = sp.Poly(e, x); a = coef(p, 2)
    if a == 1:
        return f"Evaluate in order: square the input first, $({n})^2 = {n*n}$, then multiply and add the remaining terms. In all, $f({n}) = {tex(e.subs(x,n))}$."
    return f"Square the input first: $({n})^2 = {n*n}$, then multiply by ${tex(a)}$ to get ${tex(a*n*n)}$, not $({tex(a)} \\cdot {n})^2 = {tex((a*n)**2)}$. In all, $f({n}) = {tex(e.subs(x,n))}$."
def h_e2(r, ch):
    t = fev(r)
    if not t: return None
    e, n = t
    return f"$({n})^2$ means ${n} \\cdot {n} = {n*n}$, not ${n} \\cdot 2 = {2*n}$. With that, $f({n}) = {tex(e.subs(x,n))}$."
H['Follow the order of operations: square the input first'] = h_e1
H['The exponent $2$ means multiply the input by itself'] = h_e2

# --- exponential f(x)=ab^x from f(0), f(2) ---
def expo(r):
    m = re.search(r'If \$f\(0\) = (\d+)\$ and \$f\(2\) = (\d+)\$, what is the value of \$f\((\d+)\)\$', r['promptText'])
    if not m: return None
    a, f2, n = map(int, m.groups()); b = sp.sqrt(sp.Rational(f2, a))
    return a, f2, n, b
def h_x1(r, ch):
    t = expo(r)
    if not t: return None
    a, f2, n, b = t
    return f"This assumes the output grows by a constant amount (a linear pattern). For $f(x) = ab^x$, $a = {a}$ and $b^2 = \\dfrac{{{f2}}}{{{a}}}$, so $b = {tex(b)}$ and $f({n}) = {a}({tex(b)})^{n} = {tex(a*b**n)}$."
def h_x2(r, ch):
    t = expo(r)
    if not t: return None
    a, f2, n, b = t
    return f"$f({n})$ is not $f(2)$ times $\\dfrac{{{n}}}{{2}}$. Each increase of $1$ in $x$ multiplies the output by $b = {tex(b)}$, so $f({n}) = {a}({tex(b)})^{n} = {tex(a*b**n)}$."
H['This uses a constant difference, which describes a linear function'] = h_x1
H['Doubling the input does not double the output'] = h_x2

# --- circle meets horizontal line ---
def cl(r):
    m = re.search(r'x\^2 \+ y\^2 = (\d+)\$ intersects the line \$y = (-?\d+)\$', r['promptText'])
    if not m: return None
    R2, k = int(m.group(1)), int(m.group(2)); return R2, k, sp.sqrt(R2 - k * k)
def h_cl1(r, ch):
    t = cl(r)
    if not t: return None
    R2, k, xv = t
    return f"${abs(k)}$ comes from the line $y = {k}$; it is the $y$-coordinate of both points. Substitute it: $x^2 = {R2} - ({k})^2 = {R2-k*k}$."
def h_cl2(r, ch):
    t = cl(r)
    if not t: return None
    R2, k, xv = t
    return f"${R2-k*k}$ is $x^2$. Take the square root: $x = \\pm\\sqrt{{{R2-k*k}}} = \\pm {tex(xv)}$."
H["The number in the line's equation is the $y$-coordinate"] = h_cl1
H['Your value is $x^2$. Take the square root'] = h_cl2

for code, r in CUR.items():
    if r['subjectSlug'] != 'math': continue
    d = {}
    for Lt in 'ABCD':
        if Lt == r['correctChoice']: continue
        h = r['hint' + Lt].strip()
        for pre, fn in H.items():
            if h.startswith(pre):
                try:
                    new = fn(r, r['choice' + Lt])
                except Exception:
                    new = None
                if new:
                    d['hint' + Lt] = new
                break
    if d:
        d['_why'] = 'Template hint made item-specific: the slip it names is now worked out with this item\'s numbers.'
        P[code] = d
