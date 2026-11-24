"""Hard-tier generators for topics that had no hard items."""
from fractions import Fraction as F
import statistics, math
from fmt import fr, plus
from core import numq, textq
from psda import dec, pct, table


# ============================================================ lines, angles, triangles (hard)
def lath_parallel_triangle(R):
    a = R.randint(30, 80); c = R.randint(25, 85)
    if a + c >= 170: raise ValueError
    ans = 180 - a - c
    prompt = (f"Lines $\\ell$ and $m$ are parallel. Point $A$ lies on line $\\ell$, and points $B$ and $C$ lie on line $m$, so that triangle $ABC$ is formed. "
              f"Point $P$ lies on line $\\ell$ so that angle $PAB$ and angle $ABC$ are alternate interior angles, and angle $PAB$ measures ${a}^\\circ$. "
              f"If the measure of angle $ACB$ is ${c}^\\circ$, what is the measure, in degrees, of angle $BAC$?")
    cands = [(F(a + c), "This is the sum of the two other angles of the triangle. Subtract it from $180^\\circ$."),
             (F(180 - a), "Angle $ABC$ equals the given angle by alternate interior angles; you also need to subtract angle $ACB$."),
             (F(180 - c), "Use the alternate interior angle to find angle $ABC$, then subtract both angles from $180^\\circ$."),
             (F(abs(a - c)) if a != c else F(ans + 10), "The angles of triangle $ABC$ add to $180^\\circ$.")]
    expl = (f"Because $\\ell \\parallel m$, the ${a}^\\circ$ angle and angle $ABC$ are alternate interior angles, so $m\\angle ABC = {a}^\\circ$. "
            f"The angles of triangle $ABC$ add to $180^\\circ$: $m\\angle BAC + {a} + {c} = 180$. "
            f"So $m\\angle BAC = {ans}^\\circ$.")
    return numq('lath_parallel_triangle', 'hard', prompt, F(ans), cands, expl, R)


def lath_side_splitter(R):
    p, q = R.randint(2, 12), R.randint(2, 12); k = R.randint(1, 6)
    r = p * k
    bc = F(r * (p + q), p)
    prompt = (f"In triangle $ABC$, point $D$ lies on $\\overline{{AB}}$ and point $E$ lies on $\\overline{{AC}}$ so that $\\overline{{DE}}$ is parallel to $\\overline{{BC}}$. "
              f"If $AD = {p}$, $DB = {q}$, and $DE = {r}$, what is the length of $\\overline{{BC}}$?")
    cands = [(F(r * q, p), f"Triangle $ADE$ corresponds to triangle $ABC$, so compare $DE$ with $BC$ using $AD$ and the whole side $AB = {p + q}$, not $DB$."),
             (F(r + q), "Similar triangles have proportional sides; lengths scale by a factor, not by adding the same amount."),
             (F(r * (p + q), q), "Set up $\\frac{DE}{BC} = \\frac{AD}{AB}$; the ratio uses $AD$ in the numerator."),
             (F(r * p, p + q), "Since $BC$ is a side of the larger triangle, it must be longer than $DE$.")]
    expl = (f"Because $DE \\parallel BC$, triangle $ADE$ is similar to triangle $ABC$. "
            f"So $\\frac{{DE}}{{BC}} = \\frac{{AD}}{{AB}}$, where $AB = {p} + {q} = {p + q}$. "
            f"Then $BC = {r} \\cdot \\frac{{{p + q}}}{{{p}}} = {fr(bc)}$.")
    return numq('lath_side_splitter', 'hard', prompt, bc, cands, expl, R)


def lath_isosceles_exterior(R):
    e = R.choice([v for v in range(100, 172, 2)])
    base = 180 - e; ans = 180 - 2 * base
    prompt = (f"In triangle $ABC$, $AB = AC$. Side $\\overline{{BC}}$ is extended beyond $C$ to point $D$, and the measure of angle $ACD$ is ${e}^\\circ$. "
              f"What is the measure, in degrees, of angle $BAC$?")
    cands = [(F(base), "This is the measure of each base angle. Angle $BAC$ is the vertex angle."),
             (F(e - base) if e - base != ans else F(ans + 10), "The exterior angle at $C$ equals the sum of the two remote interior angles, $A$ and $B$."),
             (F(180 - base), "Both base angles, $B$ and $C$, equal the supplement of the exterior angle; subtract both from $180^\\circ$."),
             (F(e - 90), "Find angle $ACB$ first: it is supplementary to the exterior angle.")]
    cands = [x for x in cands if 0 < x[0] < 180]
    expl = (f"Angle $ACB$ is supplementary to angle $ACD$: $m\\angle ACB = 180 - {e} = {base}^\\circ$. "
            f"Since $AB = AC$, the base angles are equal, so $m\\angle ABC = {base}^\\circ$. "
            f"Then $m\\angle BAC = 180 - {base} - {base} = {ans}^\\circ$.")
    return numq('lath_isosceles_exterior', 'hard', prompt, F(ans), cands, expl, R)


def lath_polygon_reverse(R):
    if R.random() < 0.5:
        n = R.choice([5, 6, 8, 9, 10, 12, 15, 18, 20, 24, 30, 36]); x = F((n - 2) * 180, n)
        prompt = f"Each interior angle of a regular polygon measures ${fr(x)}^\\circ$. How many sides does the polygon have?"
        cands = [(F(360) / x if (F(360) / x) != n else F(n + 2), "Divide $360^\\circ$ by the exterior angle, not by the interior angle."),
                 (F(180) / (180 - x) if 180 - x else F(n + 1), "The exterior angles of a polygon add to $360^\\circ$, not $180^\\circ$."),
                 (F(n - 2), "This is $n - 2$. The number of sides is $n$."),
                 (F(n + 2), "Each exterior angle is $180^\\circ$ minus the interior angle; then divide $360^\\circ$ by it.")]
        expl = (f"Each exterior angle is $180 - {fr(x)} = {fr(180 - x)}^\\circ$. "
                f"The exterior angles of a polygon add to $360^\\circ$. "
                f"So $n = \\frac{{360}}{{{fr(180 - x)}}} = {n}$.")
        return numq('lath_polygon_reverse', 'hard', prompt, F(n), cands, expl, R)
    k = R.choice([2, 3, 4, 5, 7, 8, 9, 11]); n = 2 * (k + 1)
    prompt = f"In a regular polygon, the measure of each interior angle is ${k}$ times the measure of each exterior angle. How many sides does the polygon have?"
    cands = [(F(k + 1), "Each interior-exterior pair adds to $180^\\circ$, so the exterior angle is $\\frac{180}{" + str(k + 1) + "}$. Then divide $360^\\circ$ by it."),
             (F(2 * k), "Solve $" + str(k) + "e + e = 180$ for the exterior angle $e$, then $n = \\frac{360}{e}$."),
             (F(k + 2), "Divide $360^\\circ$ by the exterior angle to find the number of sides."),
             (F(4 * k), "Recheck: the exterior angle is $\\frac{180}{" + str(k + 1) + "}$ degrees.")]
    expl = (f"Let the exterior angle be $e$. Then the interior angle is ${k}e$, and ${k}e + e = 180$, so $e = \\frac{{180}}{{{k + 1}}}$. "
            f"The exterior angles add to $360^\\circ$, so $n = \\frac{{360}}{{e}} = \\frac{{360({k + 1})}}{{180}}$. "
            f"So $n = {n}$.")
    return numq('lath_polygon_reverse', 'hard', prompt, F(n), cands, expl, R)


def lath_similar_area(R):
    a, b = R.sample([2, 3, 4, 5, 6, 7], 2); s = R.randint(2, 6) * a
    A1, A2 = R.choice([1, 2, 3]) * a * a, None
    A2 = A1 * F(b * b, a * a)
    ans = F(s * b, a)
    prompt = (f"Triangles $PQR$ and $STU$ are similar. The area of triangle $PQR$ is ${fr(A1)}$ square units, and the area of triangle $STU$ is ${fr(A2)}$ square units. "
              f"If $PQ = {s}$ and side $\\overline{{ST}}$ corresponds to $\\overline{{PQ}}$, what is the length of $\\overline{{ST}}$?")
    cands = [(F(s) * A2 / A1, "Areas scale by the square of the scale factor. Take the square root of the area ratio first."),
             (F(s) * F(b, a) ** 2 / F(b, a) * F(a, b) if False else F(s) * F(a, b), "Check which triangle is larger; the side should scale in the same direction as the area."),
             (F(s) + (A2 - A1), "Lengths scale by a factor; they do not change by the difference of the areas."),
             (F(s) * F(b * b, a * a) / 2, "The scale factor for lengths is the square root of the ratio of the areas.")]
    expl = (f"The ratio of the areas is $\\frac{{{fr(A2)}}}{{{fr(A1)}}} = {fr(A2 / A1)}$. "
            f"For similar figures, the ratio of areas is the square of the ratio of corresponding lengths, so the length ratio is $\\sqrt{{{fr(A2 / A1)}}} = {fr(F(b, a))}$. "
            f"So $ST = {s} \\cdot {fr(F(b, a))} = {fr(ans)}$.")
    return numq('lath_similar_area', 'hard', prompt, ans, cands, expl, R)


def lath_angle_algebra(R):
    x = R.randint(10, 30); a, b, c = R.sample([1, 2, 3, 4], 3)
    p = R.randint(-10, 20); q = R.randint(-10, 20); r = 180 - (a + b + c) * x - p - q
    angs = [a * x + p, b * x + q, c * x + r]
    if min(angs) <= 5 or max(angs) >= 175 or len(set(angs)) < 3: raise ValueError
    ans = max(angs)
    def e(k, s): return f"({'' if k == 1 else k}x{plus(s)})^\\circ"
    prompt = f"The measures of the three angles of a triangle are ${e(a, p)}$, ${e(b, q)}$, and ${e(c, r)}$. What is the measure, in degrees, of the largest angle of the triangle?"
    cands = [(F(x), "This is the value of $x$. Substitute it into each expression to find the angle measures."),
             (F(min(angs)), "This is the smallest angle. The question asks for the largest."),
             (F(sorted(angs)[1]), "This is the middle angle. Compare all three measures."),
             (F(ans + (a + b + c)), "Recheck the value of $x$: the three angles must add to $180^\\circ$.")]
    expl = (f"The angles add to $180^\\circ$: ${a + b + c}x {'+' if p + q + r >= 0 else '-'} {abs(p + q + r)} = 180$, so ${a + b + c}x = {180 - p - q - r}$ and $x = {x}$. "
            f"The angles are ${angs[0]}^\\circ$, ${angs[1]}^\\circ$, and ${angs[2]}^\\circ$. "
            f"The largest is ${ans}^\\circ$.")
    return numq('lath_angle_algebra', 'hard', prompt, F(ans), cands, expl, R)


# ============================================================ inference (hard)
POPS = [('students at a university', 'support a new library schedule'), ('residents of a city', 'favor a new transit line'),
        ('customers of an online store', 'would join a loyalty program'), ('employees of a large company', 'prefer a four-day work week'),
        ('voters in a county', 'support a school funding measure')]


def infh_compare(R):
    pop, act = R.choice(POPS)
    p1 = R.randint(40, 65); e1 = R.choice([2, 3, 4, 5]); e2 = R.choice([2, 3, 4, 5])
    overlap = R.random() < 0.6
    gap = R.randint(1, e1 + e2 - 1) if overlap else R.randint(e1 + e2 + 1, e1 + e2 + 8)
    p2 = p1 - gap
    prompt = (f"Two independent random samples of {pop} were surveyed in different years. In the first survey, ${p1}\\%$ said they {act}, with a margin of error of ${e1}\\%$. "
              f"In the second survey, ${p2}\\%$ said they {act}, with a margin of error of ${e2}\\%$. Which conclusion is best supported?")
    if overlap:
        correct = "The surveys do not provide convincing evidence that the percentage changed, because the plausible ranges overlap."
    else:
        correct = "The surveys provide evidence that the percentage decreased, because the plausible ranges do not overlap."
    wrong = [("The surveys do not provide convincing evidence that the percentage changed, because the plausible ranges overlap.",
              f"Compare the intervals: ${p1 - e1}\\%$ to ${p1 + e1}\\%$ and ${p2 - e2}\\%$ to ${p2 + e2}\\%$. Do they overlap?"),
             ("The surveys provide evidence that the percentage decreased, because the plausible ranges do not overlap.",
              f"Compare the intervals: ${p1 - e1}\\%$ to ${p1 + e1}\\%$ and ${p2 - e2}\\%$ to ${p2 + e2}\\%$. Do they overlap?"),
             (f"The percentage decreased by exactly ${gap}$ percentage points.", "Each estimate has a margin of error, so the exact change in the population is not known."),
             ("The percentage must have stayed exactly the same.", "Overlapping ranges mean a change is not demonstrated, not that there was no change.")]
    wrong = [w for w in wrong if w[0] != correct][:3]
    expl = (f"The first survey gives a plausible range of ${p1 - e1}\\%$ to ${p1 + e1}\\%$. "
            f"The second gives ${p2 - e2}\\%$ to ${p2 + e2}\\%$. "
            + ("These ranges overlap, so a value in both is plausible for both years; the data do not convincingly show a change." if overlap else
               "These ranges do not overlap: every plausible value for the second year is lower than every plausible value for the first year, which is evidence of a decrease."))
    return textq('infh_compare', 'hard', prompt, correct, wrong, expl)


def infh_count_range(R):
    pop, act = R.choice(POPS)
    N = R.choice([2000, 4000, 5000, 8000, 10000, 12000, 20000]); p = R.randint(25, 70); e = R.choice([2, 3, 4, 5])
    lo, hi = N * (p - e) // 100, N * (p + e) // 100
    prompt = (f"A random sample of {pop} was selected from all ${dec(N)}$ {pop.replace(' a ', ' the ')}. In the sample, ${p}\\%$ said they {act}. The margin of error for this percentage is ${e}\\%$. "
              f"Which of the following is a plausible range for the number of all {pop.replace(' a ', ' the ')} who {act}?")
    correct = f"Between ${dec(lo)}$ and ${dec(hi)}$"
    wrong = [(f"Between ${dec(N * p // 100)}$ and ${dec(N * (p + e) // 100)}$", "The margin of error applies in both directions from the estimate."),
             (f"Between ${dec(N * (p - 2 * e) // 100)}$ and ${dec(N * (p + 2 * e) // 100)}$", f"Use the margin of error, ${e}\\%$, once on each side."),
             (f"Between ${p - e}$ and ${p + e}$", "These are percentages. Convert them to numbers of people using the population size.")]
    expl = (f"The plausible range for the percentage is ${p} - {e} = {p - e}\\%$ to ${p} + {e} = {p + e}\\%$. "
            f"Apply these to the population: ${dec(F(p - e, 100))} \\times {N} = {dec(lo)}$ and ${dec(F(p + e, 100))} \\times {N} = {dec(hi)}$. "
            f"So a plausible number is between ${dec(lo)}$ and ${dec(hi)}$.")
    return textq('infh_count_range', 'hard', prompt, correct, wrong, expl)


def infh_mean_plausible(R):
    thing = R.choice([('hours of sleep per night', 'adults in a town', 1), ('minutes spent commuting each day', 'workers in a city', 1),
                      ('dollars spent on lunch per week', 'students at a school', 1), ('pages read per week', 'members of a book club network', 1)])
    m = F(R.randint(60, 400), 10); e = F(R.choice([4, 5, 6, 8, 10, 12, 15]), 10)
    lo, hi = m - e, m + e
    prompt = (f"A random sample of {thing[1]} was used to estimate the mean number of {thing[0]} for all {thing[1].replace(' a ', ' the ')}. The sample mean was ${dec(m, 1)}$, "
              f"and the associated margin of error was ${dec(e, 1)}$. Which of the following is NOT a plausible value for the mean of the population?")
    out_v = hi + F(R.choice([2, 3, 5]), 10)
    ins = [m, lo + F(1, 10), hi - F(1, 10)]
    correct = f"${dec(out_v, 1)}$"
    wrong = [(f"${dec(v, 1)}$", f"This value lies within ${dec(m, 1)} \\pm {dec(e, 1)}$, from ${dec(lo, 1)}$ to ${dec(hi, 1)}$, so it is plausible.") for v in ins]
    expl = (f"Plausible values for the population mean lie within the margin of error of the sample mean. "
            f"That range is ${dec(m, 1)} - {dec(e, 1)} = {dec(lo, 1)}$ to ${dec(m, 1)} + {dec(e, 1)} = {dec(hi, 1)}$. "
            f"Only ${dec(out_v, 1)}$ is outside this range, so it is not plausible.")
    return textq('infh_mean_plausible', 'hard', prompt, correct, wrong, expl)


def infh_sample_size(R):
    f = R.choice([2, 3])
    prompt = (f"A researcher's random sample produced an estimate with a margin of error of about ${R.choice([4, 6, 8, 9])}\\%$. "
              f"Assuming the sample proportion stays about the same, approximately how many times as large must the sample be to make the margin of error about $\\frac{{1}}{{{f}}}$ as large?")
    correct = f"${f * f}$ times as large"
    wrong = [(f"${f}$ times as large", "The margin of error is proportional to $\\frac{1}{\\sqrt{n}}$, so dividing it by " + str(f) + " requires multiplying $n$ by " + str(f) + " squared."),
             (f"$\\frac{{1}}{{{f}}}$ as large", "A larger sample gives a smaller margin of error, so the sample must grow."),
             (f"${2 * f}$ times as large", "The margin of error depends on $\\frac{1}{\\sqrt{n}}$, so square the factor rather than doubling it.")]
    expl = (f"For a sample proportion, the margin of error is roughly proportional to $\\frac{{1}}{{\\sqrt{{n}}}}$. "
            f"To make it $\\frac{{1}}{{{f}}}$ as large, $\\sqrt{{n}}$ must be ${f}$ times as large. "
            f"So $n$ must be ${f}^2 = {f * f}$ times as large.")
    return textq('infh_sample_size', 'hard', prompt, correct, wrong, expl)


# ============================================================ one-variable data (hard)
def ovdh_removed(R):
    n = R.randint(5, 12); m1 = R.randint(12, 60); v = R.randint(m1 + 5, m1 + 60)
    m2 = F(n * m1 - v, n - 1)
    if m2.denominator not in (1, 2, 4, 5): raise ValueError
    prompt = f"The mean of ${n}$ numbers is ${m1}$. When one of the numbers is removed, the mean of the remaining ${n - 1}$ numbers is ${dec(m2)}$. What number was removed?"
    cands = [(F(m1) - m2, "This is how much the mean changed, not the removed value. Use the totals before and after."),
             (n * F(m1) - (n - 1) * m2 + (m1 - m2) * 0 + (m1 - m2), "Recheck the totals: $n$ times the mean before, minus $(n - 1)$ times the mean after."),
             (F(m1) + m2, "Compare the totals of the data sets, not the means."),
             (n * (F(m1) - m2), "The removed value equals the old total minus the new total.")]
    expl = (f"The original total is ${n} \\times {m1} = {n * m1}$. "
            f"The new total is ${n - 1} \\times {dec(m2)} = {dec((n - 1) * m2)}$. "
            f"The removed number is ${n * m1} - {dec((n - 1) * m2)} = {v}$.")
    return numq('ovdh_removed', 'hard', prompt, F(v), cands, expl, R)


def ovdh_combined(R):
    n1, n2 = R.randint(8, 30), R.randint(8, 30); m1, m2 = R.randint(60, 95), R.randint(60, 95)
    if n1 == n2 or m1 == m2: raise ValueError
    cm = F(n1 * m1 + n2 * m2, n1 + n2)
    if cm.denominator not in (1, 2, 4, 5): raise ValueError
    g = R.choice([('Class A', 'Class B', 'test scores', 'points'), ('Class A', 'Class B', 'quiz scores', 'points'),
                  ('The red team', 'The blue team', 'race times', 'seconds')])
    prompt = (f"{g[0]} has ${n1}$ members, and the mean of their {g[2]} is ${m1}$ {g[3]}. {g[1]} has ${n2}$ members, and the mean of their {g[2]} is ${m2}$ {g[3]}. "
              f"What is the mean of the {g[2]}, in {g[3]}, for all ${n1 + n2}$ members combined?")
    cands = [(F(m1 + m2, 2), "The groups have different sizes, so a simple average of the two means is not correct. Weight each mean by its group size."),
             (F(n1 * m1 + n2 * m2), "This is the combined total. Divide by the total number of members."),
             (F(n1 * m2 + n2 * m1, n1 + n2), "Each mean must be multiplied by the size of its own group."),
             (cm + 1, "Recompute the weighted total and divide by the total number of members.")]
    expl = (f"The total for the first group is ${n1} \\times {m1} = {n1 * m1}$, and for the second group it is ${n2} \\times {m2} = {n2 * m2}$. "
            f"The combined total is ${n1 * m1 + n2 * m2}$ for ${n1 + n2}$ members. "
            f"The combined mean is $\\frac{{{n1 * m1 + n2 * m2}}}{{{n1 + n2}}} = {dec(cm)}$.")
    return numq('ovdh_combined', 'hard', prompt, cm, cands, expl, R, fmt=lambda v: dec(v))


def ovdh_median_freq(R):
    vals = sorted(R.sample(range(1, 12), 5)); fr_ = [R.randint(1, 9) for _ in vals]
    N = sum(fr_)
    data = [v for v, f in zip(vals, fr_) for _ in range(f)]
    med = F(statistics.median(data))
    mean = F(sum(data), N)
    if med == mean or med == F(vals[2]): raise ValueError
    tab = table(['Value', 'Frequency'], [[str(v), str(f)] for v, f in zip(vals, fr_)])
    prompt = f"The frequency table summarizes a data set.\n\n{tab}\n\nWhat is the median of the data set?"
    cands = [(F(vals[2]), "This is the middle of the listed values. The median depends on the frequencies: find the middle position among all data values."),
             (mean, "This is the mean. The median is the middle value when all data values are listed in order."),
             (F(statistics.median(fr_)), "This is the median of the frequencies, not of the data values."),
             (F(vals[[i for i, f in enumerate(fr_) if f == max(fr_)][0]]), "This is the mode, the most frequent value.")]
    expl = (f"There are ${' + '.join(map(str, fr_))} = {N}$ data values. "
            + (f"The median is the mean of the values in positions ${N // 2}$ and ${N // 2 + 1}$ when the data are in order. " if N % 2 == 0 else f"The median is the value in position ${(N + 1) // 2}$ when the data are in order. ")
            + f"Counting through the cumulative frequencies, the median is ${dec(med)}$.")
    return numq('ovdh_median_freq', 'hard', prompt, med, cands, expl, R, fmt=lambda v: dec(v))


def ovdh_transform(R):
    m, s = R.randint(20, 80), R.randint(3, 15); k = R.choice([2, 3, 4]); c = R.randint(5, 40)
    op = R.choice(['both', 'add'])
    if op == 'add':
        prompt = f"A data set has a mean of ${m}$ and a standard deviation of ${s}$. If ${c}$ is added to every value in the data set, what are the mean and standard deviation of the new data set?"
        correct = f"Mean ${m + c}$, standard deviation ${s}$"
        wrong = [(f"Mean ${m + c}$, standard deviation ${s + c}$", "Adding the same number to every value shifts the data but does not change how spread out it is."),
                 (f"Mean ${m}$, standard deviation ${s + c}$", "Adding a constant to every value shifts the center by that constant."),
                 (f"Mean ${m}$, standard deviation ${s}$", "Every value increases, so the mean increases too.")]
        expl = f"Adding ${c}$ to every value moves the center up by ${c}$, so the new mean is ${m} + {c} = {m + c}$. The distances between values do not change, so the spread is the same. The standard deviation stays ${s}$."
    else:
        prompt = f"A data set has a mean of ${m}$ and a standard deviation of ${s}$. Every value in the data set is multiplied by ${k}$, and then ${c}$ is added to the result. What are the mean and standard deviation of the new data set?"
        correct = f"Mean ${k * m + c}$, standard deviation ${k * s}$"
        wrong = [(f"Mean ${k * m + c}$, standard deviation ${k * s + c}$", "Adding a constant does not change the spread; only the multiplication affects the standard deviation."),
                 (f"Mean ${k * (m + c)}$, standard deviation ${k * s}$", f"The values are multiplied first and then ${c}$ is added, so ${c}$ is not multiplied by ${k}$."),
                 (f"Mean ${k * m + c}$, standard deviation ${s}$", f"Multiplying every value by ${k}$ multiplies the distances between values by ${k}$.")]
        expl = (f"Multiplying every value by ${k}$ multiplies the mean and the standard deviation by ${k}$: mean ${k * m}$, standard deviation ${k * s}$. "
                f"Adding ${c}$ then shifts the mean to ${k * m + c}$ but does not change the spread. "
                f"So the new mean is ${k * m + c}$ and the new standard deviation is ${k * s}$.")
    return textq('ovdh_transform', 'hard', prompt, correct, wrong, expl)


# ============================================================ two-variable data (hard)
def tvdh_exp_model(R):
    a = R.choice([50, 80, 100, 120, 200, 250, 400, 500]); g = R.choice([F(3, 2), 2, F(6, 5), F(5, 4), F(1, 2), F(4, 5)])
    ys = [a * g ** i for i in range(4)]
    if any(y.denominator != 1 for y in ys): raise ValueError
    tab = table(['x'] + [str(i) for i in range(4)], [['y'] + [dec(y) for y in ys]])
    prompt = f"The table shows values of $y$ for several values of $x$. The data are modeled exactly by an exponential function.\n\n{tab}\n\nWhich equation represents this relationship?"
    gs = dec(g)
    correct = f"$y = {a}({gs})^x$"
    d = ys[1] - ys[0]
    wrong = [(f"$y = {a} {'+' if d >= 0 else '-'} {dec(abs(d))}x$", "Check the differences: they are not constant, so the relationship is not linear. Look at the ratios of consecutive values."),
             (f"$y = {dec(ys[1])}({gs})^x$", f"The initial value is $y$ when $x = 0$, which is ${a}$."),
             (f"$y = {a}({dec(1 / g)})^x$", f"Divide each $y$-value by the previous one to find the growth factor; this is the reciprocal.")]
    expl = (f"The ratio of consecutive $y$-values is constant: $\\frac{{{dec(ys[1])}}}{{{a}}} = {gs}$. "
            f"The value of $y$ when $x = 0$ is ${a}$, the initial value. "
            f"So the model is $y = {a}({gs})^x$.")
    return textq('tvdh_exp_model', 'hard', prompt, correct, wrong, expl)


def tvdh_largest_residual(R):
    m = R.choice([2, 3, 4, F(3, 2), F(5, 2)]); b = R.randint(5, 30)
    xs = sorted(R.sample(range(1, 15), 4)); res = R.sample([-7, -5, -3, -2, 2, 3, 4, 6, 8], 4)
    if len({abs(r) for r in res}) < 4: raise ValueError
    pts = [(x, m * x + b + r) for x, r in zip(xs, res)]
    if any(F(p[1]).denominator != 1 for p in pts): raise ValueError
    big = max(range(4), key=lambda i: abs(res[i]))
    prompt = (f"The line of best fit for a data set is $y = {dec(m)}x + {b}$. Four of the data points are listed in the choices. "
              f"Which data point has the residual with the greatest absolute value?")
    def show(p): return f"$({p[0]}, {dec(p[1])})$"
    wrong = [(show(pts[i]), f"The predicted value at $x = {pts[i][0]}$ is ${dec(m * pts[i][0] + b)}$, so this point's residual is ${res[i]}$. Compare absolute values with the other points.") for i in range(4) if i != big]
    expl = (f"A residual is the actual $y$-value minus the predicted $y$-value. "
            + ' '.join(f"At $x = {p[0]}$, the predicted value is ${dec(m * p[0] + b)}$, so the residual is ${r}$." for p, r in zip(pts, res))
            + f" The greatest absolute value is $|{res[big]}| = {abs(res[big])}$, for the point {show(pts[big])}.")
    return textq('tvdh_largest_residual', 'hard', prompt, show(pts[big]), wrong, expl)


def tvdh_two_models(R):
    m1, m2 = R.sample([2, 3, 4, 5, 6, 8], 2); x = R.randint(3, 20); b1 = R.randint(5, 60); b2 = b1 + (m1 - m2) * x
    if b2 <= 0: raise ValueError
    ctx = R.choice([('Store A', 'Store B', 'weekly sales, in hundreds of dollars,', 'weeks'), ('Town A', 'Town B', 'population, in thousands,', 'years'), ('Plant A', 'Plant B', 'height, in centimeters,', 'weeks')])
    prompt = (f"The {ctx[2]} of {ctx[0]} $x$ {ctx[3]} after a study began is modeled by $y = {m1}x + {b1}$. For {ctx[1]}, the model is $y = {m2}x + {b2}$. "
              f"According to the models, after how many {ctx[3]} will the two predicted values be equal?")
    cands = [(F(b2 - b1), "This is the difference in starting values. Divide it by the difference in rates."),
             (F(b1 + b2, m1 + m2), "Set the expressions equal and collect like terms; subtract, do not add."),
             (F(m1 * x + b1), "This is the predicted value at that time. The question asks for the number of " + ctx[3] + "."),
             (F(x + 1), f"Check: at $x = {x + 1}$, the models give ${m1 * (x + 1) + b1}$ and ${m2 * (x + 1) + b2}$.")]
    expl = (f"Set the predictions equal: ${m1}x + {b1} = {m2}x + {b2}$. "
            f"Collect like terms: ${m1 - m2}x = {b2 - b1}$. "
            f"So $x = {x}$; both models predict ${m1 * x + b1}$ then.")
    return numq('tvdh_two_models', 'hard', prompt, F(x), cands, expl, R)


def tvdh_percent_model(R):
    a = R.choice([120, 250, 400, 1500, 3200, 8000]); r = R.choice([3, 4, 5, 6, 8, 12, 15]); up = R.random() < 0.6
    g = F(100 + r, 100) if up else F(100 - r, 100)
    thing = R.choice([('number of subscribers to a channel', 'months'), ('number of bacteria in a sample', 'hours'), ('value of a machine, in dollars,', 'years')])
    if 'machine' in thing[0]: up = False; g = F(100 - r, 100)
    prompt = (f"An exponential model for the {thing[0]} $t$ {thing[1]} after observation began is $y = {a}({dec(g)})^t$, based on data that fit the model closely. "
              f"Which statement is the best interpretation of ${dec(g)}$ in this context?")
    w = thing[1][:-1]
    correct = f"Each {w}, the predicted value is ${100 + r if up else 100 - r}\\%$ of the previous {w}'s value."
    wrong = [(f"Each {w}, the predicted value {'increases' if up else 'decreases'} by ${dec(g)}$.", "The model multiplies by this number each period; it does not add or subtract it."),
             (f"Each {w}, the predicted value {'decreases' if up else 'increases'} by ${r}\\%$.", f"A factor {'greater' if up else 'less'} than $1$ means the value {'grows' if up else 'shrinks'}."),
             (f"The predicted value at the start is ${dec(g)}$.", f"The starting value is the coefficient, ${a}$, when $t = 0$.")]
    expl = (f"In $y = a(b)^t$, the base $b$ is the factor that multiplies the value each period. "
            f"Here $b = {dec(g)}$, so each {w} the value becomes ${100 + r if up else 100 - r}\\%$ of the previous value. "
            f"That is a ${r}\\%$ {'increase' if up else 'decrease'} per {w}.")
    return textq('tvdh_percent_model', 'hard', prompt, correct, wrong, expl)


PLAN = {
 ('geometry-and-trigonometry', 'lines-angles-triangles', 'LAT'): [(lath_parallel_triangle, 3), (lath_side_splitter, 4), (lath_isosceles_exterior, 3), (lath_polygon_reverse, 3), (lath_similar_area, 3), (lath_angle_algebra, 3)],
 ('problem-solving-and-data-analysis', 'inference-sample-statistics', 'INF'): [(infh_compare, 4), (infh_count_range, 4), (infh_mean_plausible, 3), (infh_sample_size, 2)],
 ('problem-solving-and-data-analysis', 'one-variable-data', 'OVD'): [(ovdh_removed, 4), (ovdh_combined, 4), (ovdh_median_freq, 4), (ovdh_transform, 4)],
 ('problem-solving-and-data-analysis', 'two-variable-data', 'TVD'): [(tvdh_exp_model, 4), (tvdh_largest_residual, 4), (tvdh_two_models, 4), (tvdh_percent_model, 4)],
}
