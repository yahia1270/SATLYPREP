"""Random-parameter samplers for every family -> many distinct, verified questions."""
import random, re
from fractions import Fraction as F
from em import *
from nes import *
from nf import *
import spec

R = random.Random(20261124)
nz = lambda lo, hi: R.choice([v for v in range(lo, hi + 1) if v != 0])


def s_em_factor():
    p, q = nz(-9, 9), nz(-9, 9)
    if p == -q and R.random() < 0.7:
        raise ValueError
    return em_factor(p + q, p * q)
def s_em_distribute():
    return em_distribute(R.randint(2, 9), nz(-9, 9), R.randint(2, 9), nz(-9, 9), R.choice('+-'))
def s_em_exp_product():
    a, b = R.randint(2, 9), R.randint(2, 9)
    if a + b == a * b: raise ValueError
    return em_exp_product(R.randint(2, 9), a, R.randint(2, 9), b)
def s_em_expand():
    return em_expand(nz(-3, 6), nz(-9, 9), nz(-3, 6), nz(-9, 9))
def s_em_complete_square():
    return em_complete_square(R.choice([1, 1, 2, 3, 4, 5, -1, -2, -3]), nz(-7, 7), nz(-15, 15))
def s_em_rational():
    r, s = nz(-9, 9), nz(-9, 9)
    if r == s: raise ValueError
    return em_rational(r, s)
def s_em_exp_power():
    a, b = R.randint(2, 7), R.randint(2, 5)
    return em_exp_power(a, b, R.randint(1, a * b - 1))
def s_em_add_fractions(diff):
    return em_add_fractions(R.randint(1, 9), nz(-8, 8), R.randint(1, 9), nz(-8, 8), diff)
def s_em_coef_match():
    return em_coef_match(R.randint(2, 7), nz(-9, 9), R.randint(2, 7), R.randint(1, 9))
def s_em_long_division():
    return em_long_division(R.randint(2, 6), nz(-9, 9), nz(-15, 15), nz(-6, 6))
def s_em_rational_exponent():
    q = R.choice([2, 3, 4, 5]); p = R.choice([v for v in range(1, 9) if v % q])
    n = R.choice([2, 3, 4]); mm = R.choice([v for v in range(1, 8) if v % n])
    s = R.randint(1, 4)
    if F(p, q) + F(mm, n) - s == 0: raise ValueError
    return em_rational_exponent(p, q, mm, n, s)

def s_nes_factor_solve():
    r1, r2 = nz(-12, 12), nz(-12, 12)
    if r1 == r2 or r1 == -r2: raise ValueError
    return nes_factor_solve(r1, r2, stem=R.randint(0, 2))
def s_nes_sqrt():
    b = R.randint(2, 11); a = R.randint(-20, 25)
    if a == 0 or b * b - a == 0: raise ValueError
    return nes_sqrt(a, b)
def s_nes_rational():
    n, d = R.randint(2, 9), R.randint(2, 9)
    k = n * R.randint(1, 6)
    if F(k * d, n).denominator != 1 or n == d: raise ValueError
    return nes_rational(k, nz(-9, 9), n, d)
def s_nes_nonmonic():
    den = R.choice([2, 3, 4, 5]); num = R.choice([v for v in range(-9, 10) if v and v % den])
    a = den * R.choice([1, 1, 2]) if den < 4 else den
    return nes_nonmonic(a, F(num, den), nz(-8, 8))
def s_nes_intersect():
    r1, r2 = nz(-9, 9), nz(-9, 9)
    if r1 == r2 or r1 == -r2: raise ValueError
    return nes_intersect(r1, r2)
TRIPLES = [(5, 3, 4), (13, 5, 12), (10, 6, 8), (17, 8, 15), (25, 7, 24), (15, 9, 12), (20, 12, 16), (26, 10, 24), (13, 12, 5), (5, 4, 3), (10, 8, 6), (17, 15, 8)]
def s_nes_circle_line():
    r, k, x = R.choice(TRIPLES)
    return nes_circle_line(r, R.choice([k, -k]), x)
def s_nes_abs():
    a = R.randint(2, 7); b = nz(-12, 12); c = R.randint(1, 20)
    if c == abs(b): raise ValueError
    return nes_abs(a, b, c)
def s_nes_sum_solutions():
    a, b, c = R.randint(2, 7), nz(-15, 15), nz(-12, 12)
    if b * b - 4 * a * c <= 0 or F(-b, a).denominator == 1 and R.random() < 0.5: raise ValueError
    return nes_sum_solutions(a, b, c)
def s_nes_exp_eq():
    base = R.choice([2, 3, 5]); e = R.randint(2, {2: 6, 3: 4, 5: 3}[base])
    return nes_exp_eq(R.randint(2, 7), base, nz(-6, 6), e)
def s_nes_sqrt_extraneous():
    b = R.randint(-3, 6); g = b + R.randint(2, 6); e = 2 * b + 1 - g
    a = b * b - g * e
    if a == 0: raise ValueError
    return nes_sqrt_extraneous(a, b)
def s_nes_quad_formula():
    d = R.choice([2, 3, 5, 6, 7, 8, 10, 11, 12, 13, 18, 20, 27])
    return nes_quad_formula(nz(-6, 6), d)
def s_nes_tangent():
    b = R.randint(-8, 8); mm = R.randint(-8, 8)
    if (b - mm) % 2 or b == mm: raise ValueError
    return nes_tangent(b, R.randint(-9, 12), mm)
def s_nes_no_real():
    return nes_no_real(R.randint(1, 7), nz(-14, 14))
def s_nes_circle_radius():
    r = R.randint(3, 12); h, k = nz(-7, 7), R.randint(-7, 7)
    if r * r - h * h - k * k <= 0: raise ValueError
    return nes_circle_radius(h, k, r)

EXP_CTX = ["The number of fish in a pond", "The number of followers of a new account, in hundreds,", "The area covered by an algae bloom, in square meters,",
           "The number of downloads of a game, in thousands,", "The number of cells in a culture", "The population of a colony of ants"]
PCT_CTX = [
    (True, "A town has a population of ${P}$, and the population is expected to increase by ${r}\\%$ each year.", "expected population"),
    (False, "A car is bought for $\\${P}$, and its value decreases by ${r}\\%$ each year.", "value of the car, in dollars,"),
    (True, "A savings account has a balance of $\\${P}$ and earns ${r}\\%$ interest compounded annually.", "balance, in dollars,"),
    (False, "A forest has ${P}$ trees, and the number of trees is expected to decrease by ${r}\\%$ each year.", "expected number of trees"),
    (True, "A company had ${P}$ customers this year, and the number of customers is expected to grow by ${r}\\%$ each year.", "expected number of customers"),
    (False, "A medication's concentration in the blood is ${P}$ milligrams per liter and decreases by ${r}\\%$ each hour.", "concentration, in milligrams per liter,"),
]
def s_nf_vertex_vf():
    return nf_vertex_vf(R.choice([1, 1, 2, 3, -1, -2, -4]), nz(-8, 8), nz(-9, 9))
def s_nf_eval():
    return nf_eval(R.choice([1, 2, 3, 4, -1, -2]), nz(-7, 7), nz(-9, 9), nz(-4, 4))
def s_nf_zeros():
    r1, r2 = nz(-9, 9), nz(-9, 9)
    if r1 == r2 or r1 == -r2: raise ValueError
    return nf_zeros(R.choice([1, 1, 2, 3, -1, -2]), r1, r2)
def s_nf_extreme_vf():
    return nf_extreme_vf(R.choice([1, 2, 3, 5, -1, -2, -3]), nz(-8, 8), nz(-12, 12))
def s_nf_exp_eval():
    b = R.choice([2, 3, 4, 5]); t = R.randint(2, 4 if b < 4 else 3)
    return nf_exp_eval(R.choice([2, 3, 4, 5, 10, 20, 50, 100]), b, t, R.choice(EXP_CTX))
def s_nf_percent():
    growth, ctx, unit = R.choice(PCT_CTX)
    r = R.choice([5, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40])
    if not growth and r > 40: raise ValueError
    P = R.choice([120, 250, 400, 800, 1200, 1500, 2400, 3000, 5000, 12000])
    ctx = ctx.replace('{P}', f"{P:,}".replace(',', '{,}')).replace('{r}', str(r))
    if 'medication' in ctx: unit_word = 'hours'
    q = nf_percent(P, r, R.randint(3, 10), growth, ctx, unit)
    if 'medication' in ctx:
        q.prompt = q.prompt.replace('years?', 'hours?')
        q.expl = q.expl.replace('each year', 'each hour').replace('per year', 'per hour').replace('years', 'hours').replace("year's", "hour's")
        q.distractors = [(t, h.replace("year's", "hour's").replace('years', 'hours').replace('Each year', 'Each hour').replace('each year', 'each hour'), s) for t, h, s in q.distractors]
    return q
def s_nf_min_standard():
    return nf_min_standard(R.choice([2, 3, 4, -2, -3]), nz(-6, 6), nz(-12, 12))
def s_nf_composition():
    return nf_composition(R.choice([1, 2, 3, -1]), R.randint(-5, 5), nz(-9, 9), R.choice([1, 2, 3, -1, -2]), nz(-6, 6), nz(-4, 5))
def s_nf_transform():
    return nf_transform(R.choice([1, 2, 3, -1, -2]), nz(-5, 5), nz(-9, 9), nz(-5, 5), nz(-8, 8))
def s_nf_cycle_model():
    b, word = R.choice([(2, 'doubles'), (3, 'triples'), (F(1, 2), 'is halved')])
    N0 = R.choice([40, 60, 75, 120, 200, 300, 500, 800, 1000, 2400, 4800])
    return nf_cycle_model(N0, b, word, R.randint(2, 12), R.choice(['hours', 'hours', 'days', 'minutes']))
def s_nf_vertex_std():
    return nf_vertex_std(R.choice([1, 2, 3, -1, -2, -3]), nz(-6, 6), nz(-10, 10))
def s_nf_find_a():
    a = R.choice([2, 3, 4, -1, -2, -3, F(1, 2), F(-1, 2), F(1, 3)])
    h, k = nz(-6, 6), nz(-8, 8); d = R.choice([-3, -2, 2, 3, 4])
    if F(a) * d * d != int(F(a) * d * d): raise ValueError
    return nf_find_a(h, k, h + d, a)
def s_nf_exp_two_points():
    a, b = R.randint(2, 9), R.randint(2, 5); x1 = R.randint(2, 3); x2 = x1 + R.randint(1, 3)
    if a * b ** x2 > 50000: raise ValueError
    return nf_exp_two_points(a, b, x1, x2)
def s_nf_compound():
    r = R.choice([0.85, 0.9, 0.92, 0.95, 0.97, 1.02, 1.04, 1.05, 1.06, 1.08, 1.1, 1.2, 1.25])
    P = R.choice([500, 800, 1000, 1500, 2000, 2500, 4000, 6000, 10000])
    if R.random() < 0.6:
        return nf_compound(P, r, R.choice([2, 3, 4, 6]))
    return nf_compound(P, r, R.choice([2, 3, 4, 5, 10]), per_year=False)
def s_nf_factored_extreme():
    r1, r2 = nz(-9, 9), nz(-9, 9)
    if (r1 + r2) % 2 or r1 == r2: raise ValueError
    return nf_factored_extreme(R.choice([1, 2, 3, -1, -2, -3]), r1, r2)

PLAN = {
 'EM': [(s_em_factor, 30), (s_em_distribute, 22), (s_em_exp_product, 15), (s_em_expand, 25), (s_em_complete_square, 28),
        (s_em_rational, 18), (s_em_exp_power, 18), (lambda: s_em_add_fractions('medium'), 12), (lambda: s_em_add_fractions('hard'), 12),
        (s_em_coef_match, 18), (s_em_long_division, 18), (s_em_rational_exponent, 18)],
 'NES': [(s_nes_factor_solve, 30), (s_nes_sqrt, 18), (s_nes_rational, 15), (s_nes_nonmonic, 22), (s_nes_intersect, 20), (s_nes_circle_line, 12),
         (s_nes_abs, 18), (s_nes_sum_solutions, 15), (s_nes_exp_eq, 18), (s_nes_sqrt_extraneous, 20), (s_nes_quad_formula, 20),
         (s_nes_tangent, 18), (s_nes_no_real, 18), (s_nes_circle_radius, 18)],
 'NF': [(s_nf_vertex_vf, 22), (s_nf_eval, 22), (s_nf_zeros, 22), (s_nf_extreme_vf, 20), (s_nf_exp_eval, 14), (s_nf_percent, 24),
        (s_nf_min_standard, 16), (s_nf_composition, 16), (s_nf_transform, 16), (s_nf_cycle_model, 16), (s_nf_vertex_std, 16),
        (s_nf_find_a, 18), (s_nf_exp_two_points, 18), (s_nf_compound, 16), (s_nf_factored_extreme, 18)],
}

EQ_STEMS = ["Which expression is equivalent to ${E}$?", "Which of the following is equivalent to ${E}$?", "${E}$\n\nWhich expression is equivalent to the given expression?"]


def restyle(q):
    m = re.fullmatch(r"Which expression is equivalent to \$(.+)\$\?", q.prompt)
    if m and q.fam.startswith('em_'):
        q.prompt = R.choice(EQ_STEMS).replace('{E}', m.group(1))
    return q


def build(topic):
    base = getattr(spec, topic)()
    seen = {q.prompt for q in base}
    out = list(base)
    for fn, n in PLAN[topic]:
        got, tries = 0, 0
        while got < n and tries < 4000:
            tries += 1
            try:
                q = fn()
            except (ValueError, AssertionError, StopIteration, ZeroDivisionError):
                continue
            key = re.sub(r'\s+', ' ', q.prompt)
            if key in seen:
                continue
            seen.add(key); out.append(restyle(q)); got += 1
        assert got == n, (fn, got)
    return out
