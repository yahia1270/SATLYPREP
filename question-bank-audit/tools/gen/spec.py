"""Which generated questions make up the rebuilt Advanced Math families."""
from fractions import Fraction as F
from em import *
from nes import *
from nf import *


def EM():
    return [
        # easy
        em_factor(7, 10), em_factor(-9, 20), em_factor(2, -15), em_factor(-3, -28),
        em_factor(0, -49), em_factor(-10, 25), em_factor(1, -30),
        em_distribute(3, 2, 4, -1, '-'), em_distribute(2, 4, 3, 1, '+'), em_distribute(5, -3, 2, 6, '+'),
        em_distribute(4, 5, 6, -2, '-'),
        em_exp_product(3, 4, 5, 2), em_exp_product(2, 3, 7, 5), em_exp_product(4, 6, 3, 5),
        # medium
        em_expand(2, -3, 4, 5), em_expand(3, 1, 2, -7), em_expand(5, 2, 1, -4), em_expand(-2, 3, 3, 4),
        em_complete_square(2, 3, -5), em_complete_square(1, -4, 2), em_complete_square(3, -1, 4),
        em_complete_square(1, 5, -12), em_complete_square(4, 2, 1), em_complete_square(-2, 1, 7),
        em_rational(3, -5), em_rational(-2, 7), em_rational(6, 1), em_rational(-4, -9),
        em_exp_power(3, 4, 5), em_exp_power(5, 2, 3), em_exp_power(2, 6, 7), em_exp_power(4, 3, 9),
        em_add_fractions(2, 2, 3, 3, 'medium'), em_add_fractions(4, 1, 1, 5, 'medium'),
        # hard
        em_coef_match(3, 5, 2, 4), em_coef_match(4, -3, 3, 5), em_coef_match(5, 2, 2, 7),
        em_coef_match(2, -6, 5, 3), em_coef_match(6, 1, 3, 2),
        em_long_division(2, -1, -11, 3), em_long_division(3, 5, 4, -2), em_long_division(3, -4, 9, 5),
        em_long_division(4, 7, -3, -1), em_long_division(2, 3, 10, 4),
        em_rational_exponent(3, 2, 1, 4, 1), em_rational_exponent(1, 3, 3, 2, 2), em_rational_exponent(5, 4, 2, 3, 1),
        em_rational_exponent(2, 3, 1, 2, 1), em_rational_exponent(7, 2, 3, 4, 3),
        em_add_fractions(3, -1, 5, 2, 'hard'), em_add_fractions(6, 4, 2, -3, 'hard'), em_add_fractions(1, 7, 4, 1, 'hard'),
    ]


def NES():
    return [
        # easy
        nes_factor_solve(-3, 5, stem=0), nes_factor_solve(2, 9, stem=1), nes_factor_solve(-7, -4, stem=2),
        nes_factor_solve(-6, 1, stem=0), nes_factor_solve(0, 8, stem=1), nes_factor_solve(-11, 3, stem=2),
        nes_sqrt(5, 4), nes_sqrt(-3, 6), nes_sqrt(12, 2),
        nes_rational(6, 2, 3, 4), nes_rational(5, -3, 2, 6), nes_rational(9, 4, 3, 2),
        # medium
        nes_nonmonic(2, F(3, 2), -4), nes_nonmonic(3, F(-1, 3), 2), nes_nonmonic(4, F(5, 4), -1), nes_nonmonic(5, F(2, 5), 3),
        nes_intersect(-5, -1), nes_intersect(-2, 4), nes_intersect(1, 6), nes_intersect(-8, 3), nes_intersect(-4, 7),
        nes_circle_line(5, -3, 4), nes_circle_line(13, 5, 12), nes_circle_line(10, -8, 6),
        nes_abs(2, -1, 5), nes_abs(3, 4, 11), nes_abs(4, -6, 10), nes_abs(5, 2, 13),
        nes_sum_solutions(2, -7, 3), nes_sum_solutions(3, 10, -8), nes_sum_solutions(4, -11, 6), nes_sum_solutions(5, 13, -6),
        nes_exp_eq(3, 2, 4, 3), nes_exp_eq(5, 3, -2, 2), nes_exp_eq(2, 5, 1, 3), nes_exp_eq(4, 2, -3, 5),
        # hard
        nes_sqrt_extraneous(5, 1), nes_sqrt_extraneous(10, 2), nes_sqrt_extraneous(29, 1), nes_sqrt_extraneous(2, 4),
        nes_quad_formula(-1, 2), nes_quad_formula(3, 5), nes_quad_formula(-2, 3), nes_quad_formula(4, 7), nes_quad_formula(1, 12),
        nes_tangent(2, 5, -4), nes_tangent(-3, 1, 1), nes_tangent(6, -2, 2), nes_tangent(0, 7, -6), nes_tangent(5, 4, -1),
        nes_no_real(2, 6), nes_no_real(3, 8), nes_no_real(1, 10), nes_no_real(5, -9), nes_no_real(4, 12),
        nes_circle_radius(3, -4, 6), nes_circle_radius(-2, 5, 7), nes_circle_radius(1, 1, 5), nes_circle_radius(-6, -3, 9), nes_circle_radius(4, -1, 8),
    ]


def NF():
    return [
        # easy
        nf_vertex_vf(1, -1, -2), nf_vertex_vf(3, 4, 1), nf_vertex_vf(-2, -5, 6), nf_vertex_vf(1, 7, -3),
        nf_eval(3, 3, -6, 3), nf_eval(2, -2, 3, -2), nf_eval(1, 4, -5, -3), nf_eval(4, -1, 2, 2),
        nf_zeros(1, -6, 7), nf_zeros(2, 3, -4), nf_zeros(-3, 1, 5), nf_zeros(1, -2, -9),
        nf_extreme_vf(-3, 2, -3), nf_extreme_vf(2, -4, 7), nf_extreme_vf(-1, 6, 10), nf_extreme_vf(5, 1, -8),
        # medium
        nf_exp_eval(5, 3, 3, "The number of birds in a nature reserve"), nf_exp_eval(200, 2, 4, "The number of users of a new app, in thousands,"),
        nf_exp_eval(3, 4, 3, "The area covered by a mold colony, in square centimeters,"),
        nf_percent(2400, 15, 5, True, "A town has a population of $2{,}400$, and its population is expected to increase by $15\\%$ each year.", "expected population"),
        nf_percent(18000, 12, 4, False, "A car is bought for $\\$18{,}000$, and its value decreases by $12\\%$ each year.", "value of the car, in dollars,"),
        nf_percent(650, 8, 10, True, "An investment account has a balance of $\\$650$ and earns $8\\%$ interest compounded annually.", "balance, in dollars,"),
        nf_percent(1500, 30, 3, False, "A lake contains about $1{,}500$ fish, and the fish population is expected to decrease by $30\\%$ each year.", "expected number of fish"),
        nf_percent(40, 25, 6, True, "A website had $40$ thousand visitors in its first year, and the number of yearly visitors is expected to increase by $25\\%$ each year.", "expected number of visitors, in thousands,"),
        nf_min_standard(2, 3, -5), nf_min_standard(3, -2, 4), nf_min_standard(-2, 1, 9),
        nf_composition(3, -2, 5, 1, -1, 3), nf_composition(1, 4, -2, 2, 1, -2), nf_composition(2, 0, -7, -1, 4, 6),
        nf_transform(2, 0, -5, 3, 4), nf_transform(1, -3, 2, -2, -1), nf_transform(3, 1, 0, 1, 6), nf_transform(-1, 2, 8, 4, 3),
        nf_cycle_model(120, 2, 'doubles', 5), nf_cycle_model(4800, F(1, 2), 'is halved', 3), nf_cycle_model(50, 3, 'triples', 8),
        nf_vertex_std(2, 2, 3), nf_vertex_std(1, -3, -7), nf_vertex_std(-3, 1, 5), nf_vertex_std(4, -1, 2),
        # hard
        nf_find_a(2, -3, 4, 3), nf_find_a(-1, 5, 2, -2), nf_find_a(3, 4, 1, 3), nf_find_a(-4, -2, -1, F(1, 3)), nf_find_a(5, 1, 9, F(-1, 2)),
        nf_exp_two_points(4, 3, 2, 4), nf_exp_two_points(5, 2, 3, 6), nf_exp_two_points(2, 5, 2, 3), nf_exp_two_points(7, 2, 2, 5), nf_exp_two_points(3, 4, 2, 3),
        nf_compound(1200, 0.94, 2), nf_compound(5000, 1.03, 4), nf_compound(800, 1.25, 3, per_year=False), nf_compound(2500, 0.97, 12 // 4 * 2), nf_compound(900, 1.4, 5, per_year=False),
        nf_factored_extreme(2, -3, 5), nf_factored_extreme(-1, 2, 8), nf_factored_extreme(3, -4, 2), nf_factored_extreme(-2, -7, 1), nf_factored_extreme(1, 3, 11),
    ]
