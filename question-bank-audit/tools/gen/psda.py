"""Problem-Solving & Data Analysis generators."""
from fractions import Fraction as F
import re
import statistics
from fmt import fr
from core import numq, textq


def dec(v, nd=2):
    v = float(v)
    if abs(v - round(v)) < 1e-9:
        return f"{int(round(v)):,}".replace(',', '{,}')
    s = f"{v:.{nd}f}".rstrip('0').rstrip('.')
    return s


def money(v):
    v = float(v)
    if abs(v - round(v)) < 1e-9:
        return f"\\${dec(v)}"
    return f"\\${v:,.2f}".replace(',', '{,}')


def pct(v):
    return f"{dec(v, 1)}\\%"


def table(header, rows):
    cols = '|l|' + 'c|' * (len(header) - 1)
    def cell(c):
        return c if isinstance(c, (int, float)) or re.fullmatch(r'-?[\d.]+(\{,\}\d+)*', str(c)) else f"\\text{{{c}}}"
    lines = [' & '.join(cell(h) for h in header)] + [' & '.join(cell(c) for c in r) for r in rows]
    return f"$$\\begin{{array}}{{{cols}}}\\hline " + ' \\\\ \\hline '.join(lines) + " \\\\ \\hline\\end{array}$$"


# ============================================================ ratios, rates, proportions, units
def rrp_recipe(R):
    item, unit, base = R.choice([('cookies', 'cups of flour', 24), ('pancakes', 'cups of milk', 12), ('muffins', 'eggs', 18), ('loaves of bread', 'cups of water', 4)])
    a = R.randint(2, 6); k = R.choice([F(1, 2), F(2, 3), F(3, 2), F(5, 4), 2, 3])
    n = base * k
    if F(n).denominator != 1 or n == base: raise ValueError
    n = int(n); ans = a * F(n, base)
    if ans.denominator > 4: raise ValueError
    prompt = f"A recipe uses ${a}$ {unit} to make ${base}$ {item}. At this rate, how many {unit} are needed to make ${n}$ {item}?"
    cands = [(F(base * a, n), "This inverts the ratio. More items need more ingredients, so set up $\\frac{\\text{ingredient}}{\\text{items}}$ the same way on both sides."),
             (a + (n - base), "Proportions are multiplicative. The ingredient amount scales by the same factor as the number of items; it does not increase by the same difference."),
             (F(n, a), "This divides the number of items by the ingredient amount. Find the amount of ingredient per item first."),
             (a * n, "Multiply by the scale factor $\\frac{" + str(n) + "}{" + str(base) + "}$, not by the whole number of items.")]
    cands = [c for c in cands if c[0] > 0]
    expl = (f"Set up a proportion of {unit} to {item}: $\\frac{{{a}}}{{{base}}} = \\frac{{x}}{{{n}}}$. "
            f"Multiply both sides by ${n}$: $x = \\frac{{{a} \\cdot {n}}}{{{base}}}$. "
            f"So $x = {fr(ans)}$ {unit}.")
    return numq('rrp_recipe', 'easy', prompt, ans, cands, expl, R)


def rrp_rate(R):
    who, unit, per = R.choice([('A printer', 'pages', 'minutes'), ('A machine', 'bottles', 'minutes'), ('A typist', 'words', 'minutes'), ('A pump', 'gallons of water', 'minutes'), ('A cyclist', 'miles', 'hours')])
    t1 = R.randint(2, 8); rate = R.randint(3, 60); q1 = rate * t1; t2 = R.randint(t1 + 2, 30)
    ans = rate * t2
    verb = 'rides' if 'cyclist' in who else 'produces'
    prompt = f"{who} {verb} ${q1}$ {unit} in ${t1}$ {per}. At this rate, how many {unit} will the {who.split(' ', 1)[1]} {verb[:-1] if verb == 'rides' else 'produce'} in ${t2}$ {per}?".replace('ride in', 'ride in')
    cands = [(q1 * t2, f"Find the rate per {per[:-1]} first; ${q1}$ is the amount for ${t1}$ {per}, not for one."),
             (rate, f"This is the amount for one {per[:-1]}. Multiply it by ${t2}$."),
             (q1 + (t2 - t1), "The amount grows in proportion to time, not by the same difference."),
             (rate * (t2 - t1), f"This is only the amount produced after the first ${t1}$ {per}. Use the full time.")]
    expl = (f"Find the unit rate: $\\frac{{{q1}}}{{{t1}}} = {rate}$ {unit} per {per[:-1]}. "
            f"Multiply by the new time: ${rate} \\times {t2} = {ans}$. "
            f"So the answer is ${ans}$ {unit} in ${t2}$ {per}.")
    return numq('rrp_rate', 'easy', prompt, ans, cands, expl, R)


def rrp_map(R):
    a = R.choice([F(1, 2), 1, F(3, 2), 2, F(5, 2)]); b = R.choice([5, 8, 10, 12, 15, 20, 25])
    d = R.choice([3, 4, F(9, 2), 6, F(15, 2), 7])
    ans = F(b) / F(a) * F(d)
    if ans.denominator != 1 or F(a) == F(d): raise ValueError
    prompt = f"On a map, ${fr(a)}$ inch{'es' if a != 1 else ''} represent{'s' if a == 1 else ''} ${b}$ miles. Two towns are ${fr(d)}$ inches apart on the map. What is the actual distance, in miles, between the towns?".replace('\\frac{1}{2}$ inches represent', '\\frac{1}{2}$ inch represents')
    cands = [(F(b) * F(d), f"This multiplies by ${b}$ for every inch, but ${b}$ miles corresponds to ${fr(a)}$ inch{'es' if a != 1 else ''}, not $1$ inch."),
             (F(b) / F(a), "This is the number of miles per inch. Multiply it by the map distance."),
             (F(a) * F(d) / F(b) if F(a) * F(d) / F(b) != ans else ans + 1, "This inverts the scale. Write the proportion as miles over inches on both sides."),
             (ans + b, "Use the scale as a multiplier; recheck the computation.")]
    expl = (f"The scale gives $\\frac{{{b} \\text{{ miles}}}}{{{fr(a)} \\text{{ inch}}}} = {fr(F(b) / F(a))}$ miles per inch. "
            f"Multiply by the map distance: ${fr(F(b) / F(a))} \\times {fr(d)} = {fr(ans)}$. "
            f"The towns are ${fr(ans)}$ miles apart.")
    return numq('rrp_map', 'medium', prompt, ans, cands, expl, R)


def rrp_speed(R):
    kmh = R.choice([18, 36, 54, 72, 90, 108, 126, 144])
    ans = F(kmh * 1000, 3600)
    prompt = f"A train travels at a constant speed of ${kmh}$ kilometers per hour. What is this speed in meters per second? ($1$ kilometer $= 1{{,}}000$ meters)"
    cands = [(F(kmh * 1000, 60), "This converts hours to minutes only. There are $3{,}600$ seconds in an hour."),
             (F(kmh * 36, 10), "Converting from kilometers per hour to meters per second makes the number smaller here. Check whether you multiplied when you should divide."),
             (F(kmh, 60), "Convert kilometers to meters too: multiply by $1{,}000$, then divide by $3{,}600$."),
             (F(kmh * 1000, 360), "There are $3{,}600$ seconds in an hour, not $360$.")]
    expl = (f"Convert kilometers to meters: ${kmh}$ kilometers $= {kmh * 1000:,}$ meters.".replace(',', '{,}') + " "
            f"Convert hours to seconds: $1$ hour $= 60 \\times 60 = 3{{,}}600$ seconds. "
            f"Divide: $\\frac{{{kmh * 1000}}}{{3600}} = {fr(ans)}$ meters per second.")
    return numq('rrp_speed', 'medium', prompt, ans, cands, expl, R)


def rrp_ratio_part(R):
    a, b = R.choice([(2, 3), (3, 5), (4, 5), (3, 4), (2, 7), (5, 3), (7, 4), (1, 4)])
    k = R.randint(3, 12); total = (a + b) * k
    g1, g2 = R.choice([('boys', 'girls', 'students in a club'), ('red marbles', 'blue marbles', 'marbles in a bag'), ('cats', 'dogs', 'animals at a shelter'), ('fiction books', 'nonfiction books', 'books on a shelf')])[:2], None
    first, second = g1
    ctx = {'boys': 'students in a club', 'red marbles': 'marbles in a bag', 'cats': 'animals at a shelter', 'fiction books': 'books on a shelf'}[first]
    ans = b * k
    prompt = f"The ratio of {first} to {second} among the {ctx} is ${a}$ to ${b}$. If there are ${total}$ {ctx.split(' ')[0]} in total and each is one of the two types, how many are {second}?"
    cands = [(a * k, f"This is the number of {first}. The question asks for {second}."),
             (F(total * b, a) if F(total * b, a).denominator == 1 else total - a, f"The ratio ${a}:{b}$ compares the two groups to each other, so the total is split into ${a + b}$ equal parts."),
             (total // b if total % b == 0 else total - b, f"Divide the total into ${a} + {b} = {a + b}$ equal parts first."),
             (k, "This is the size of one part. Multiply by the number of parts for this group.")]
    expl = (f"The ratio ${a}:{b}$ splits the total into ${a} + {b} = {a + b}$ equal parts. "
            f"Each part is $\\frac{{{total}}}{{{a + b}}} = {k}$. "
            f"The {second} make up ${b}$ parts: ${b} \\times {k} = {ans}$.")
    return numq('rrp_ratio_part', 'easy', prompt, ans, cands, expl, R)


def rrp_density(R):
    d = R.choice([F(3, 2), 2, F(5, 2), 3, F(27, 10), F(19, 2), 8, F(4, 5)])
    V = R.choice([10, 12, 20, 25, 40, 50, 60])
    ans = F(d) * V
    if ans.denominator != 1: raise ValueError
    mat = R.choice(['metal', 'stone', 'plastic', 'wood', 'glass'])
    prompt = f"A block of {mat} has a density of ${dec(d)}$ grams per cubic centimeter and a volume of ${V}$ cubic centimeters. What is the mass of the block, in grams? (Density is mass divided by volume.)"
    cands = [(F(V) / F(d), "Density is mass divided by volume, so mass equals density times volume, not volume divided by density."),
             (F(d) / V, "This divides density by volume. Rearrange $d = \\frac{m}{V}$ to solve for $m$."),
             (F(d) + V, "Mass is found by multiplying density and volume, not adding them."),
             (ans * 10, "Recheck the multiplication of density and volume.")]
    expl = (f"Density is $d = \\frac{{m}}{{V}}$, so $m = d \\times V$. "
            f"Substitute: $m = {dec(d)} \\times {V}$. "
            f"The mass is ${fr(ans)}$ grams.")
    return numq('rrp_density', 'medium', prompt, ans, cands, expl, R, fmt=lambda v: dec(v))


def rrp_area_units(R):
    yd2 = R.choice([12, 15, 20, 24, 30, 36, 40, 45, 50])
    ft2 = yd2 * 9
    prompt = f"The floor of a room has an area of ${ft2}$ square feet. What is the area of the floor in square yards? ($1$ yard $= 3$ feet)"
    cands = [(F(ft2, 3), "A square yard is $3$ feet by $3$ feet, so it contains $9$ square feet, not $3$."),
             (ft2 * 9, "Square yards are larger than square feet, so the number of square yards is smaller. Divide instead of multiplying."),
             (ft2 * 3, "Square yards are larger than square feet, so the number should be smaller; and $1$ square yard is $9$ square feet."),
             (F(ft2, 6), "One square yard is $3 \\times 3 = 9$ square feet.")]
    expl = (f"One square yard is a $3$-foot by $3$-foot square, so $1$ square yard $= 9$ square feet. "
            f"Divide the area in square feet by $9$: $\\frac{{{ft2}}}{{9}} = {yd2}$. "
            f"The area is ${yd2}$ square yards.")
    return numq('rrp_area_units', 'hard', prompt, F(yd2), cands, expl, R)


def rrp_work(R):
    a, b = R.choice([(6, 3), (4, 12), (10, 15), (6, 12), (3, 6), (12, 4), (20, 30), (8, 24), (5, 20)])
    ans = F(a * b, a + b)
    thing = R.choice(['fill a tank', 'paint a fence', 'mow a field', 'process a batch of orders'])
    prompt = f"Working alone, Machine A can {thing} in ${a}$ hours, and Machine B can do the same job in ${b}$ hours. Working together at these rates, how many hours will it take the two machines to {thing}?"
    cands = [(F(a + b, 2), "Averaging the times does not account for both machines working at once. Add their rates instead."),
             (F(a + b), "Working together takes less time than either machine alone, not more."),
             (F(abs(a - b)), "Add the hourly rates $\\frac{1}{" + str(a) + "}$ and $\\frac{1}{" + str(b) + "}$, then take the reciprocal."),
             (F(min(a, b), 2) if F(min(a, b), 2) != ans else F(min(a, b), 3), "Halving the faster time assumes the machines are equally fast. Add their rates instead.")]
    expl = (f"Machine A does $\\frac{{1}}{{{a}}}$ of the job per hour and Machine B does $\\frac{{1}}{{{b}}}$. "
            f"Together they do $\\frac{{1}}{{{a}}} + \\frac{{1}}{{{b}}} = \\frac{{{a + b}}}{{{a * b}}}$ of the job per hour. "
            f"The time is the reciprocal: $\\frac{{{a * b}}}{{{a + b}}} = {fr(ans)}$ hours.")
    return numq('rrp_work', 'hard', prompt, ans, cands, expl, R)


# ============================================================ percentages
def pct_of(R):
    p = R.choice([5, 12, 15, 20, 25, 35, 40, 45, 60, 75, 80]); n = R.choice([40, 60, 80, 120, 140, 160, 220, 240, 300, 360, 480])
    ans = F(p * n, 100)
    if ans.denominator != 1: raise ValueError
    prompt = f"What is ${p}\\%$ of ${n}$?"
    cands = [(F(p * n, 1000), f"${p}\\%$ as a decimal is ${dec(F(p, 100))}$; check the decimal point."),
             (n - ans, f"This is the amount left after removing ${p}\\%$. The question asks for ${p}\\%$ of the number."),
             (n + ans, f"This adds ${p}\\%$ to the number. The question asks for ${p}\\%$ of it."),
             (F(100 * n, p) if F(100 * n, p).denominator == 1 else ans * 10, "This divides by the percent instead of multiplying by it.")]
    expl = (f"Write ${p}\\%$ as a decimal: ${dec(F(p, 100))}$. "
            f"Multiply: ${dec(F(p, 100))} \\times {n} = {fr(ans)}$. "
            f"So ${p}\\%$ of ${n}$ is ${fr(ans)}$.")
    return numq('pct_of', 'easy', prompt, ans, cands, expl, R)


def pct_increase(R):
    P = R.choice([40, 50, 60, 80, 120, 150, 200, 240, 360, 450]); p = R.choice([5, 10, 15, 20, 25, 30, 35, 40])
    up = R.random() < 0.5
    ans = F(P * (100 + p), 100) if up else F(P * (100 - p), 100)
    item = R.choice(['jacket', 'bicycle', 'concert ticket', 'pair of headphones', 'backpack'])
    prompt = f"The price of a {item} was {money(P)}. The price was then {'increased' if up else 'decreased'} by ${p}\\%$. What is the new price, in dollars?"
    other = F(P * (100 - p), 100) if up else F(P * (100 + p), 100)
    cands = [(P + p if up else P - p, f"A ${p}\\%$ change means ${p}$ hundredths of the price, not ${p}$ dollars."),
             (F(P * p, 100), f"This is the amount of the {'increase' if up else 'decrease'}. {'Add it to' if up else 'Subtract it from'} the original price."),
             (other, f"The price was {'increased' if up else 'decreased'}; check whether you {'added' if up else 'subtracted'} the change."),
             (F(P * (100 + 2 * p), 100) if up else F(P * (100 - 2 * p), 100), "Apply the percent change once.")]
    expl = (f"The {'increase' if up else 'decrease'} is ${p}\\%$ of {money(P)}: ${dec(F(p, 100))} \\times {P} = {dec(F(P * p, 100))}$. "
            f"{'Add' if up else 'Subtract'}: ${P} {'+' if up else '-'} {dec(F(P * p, 100))} = {dec(ans)}$. "
            f"Equivalently, multiply by ${dec(F(100 + p, 100) if up else F(100 - p, 100))}$. The new price is {money(ans)}.")
    return numq('pct_increase', 'easy', prompt, ans, cands, expl, R, fmt=lambda v: money(v))


def pct_change(R):
    a = R.choice([20, 25, 40, 50, 60, 80, 120, 150, 200, 250]); p = R.choice([10, 15, 20, 25, 30, 40, 50, 60, 75])
    up = R.random() < 0.6
    b = F(a * (100 + p), 100) if up else F(a * (100 - p), 100)
    if b.denominator != 1: raise ValueError
    b = int(b)
    thing = R.choice(['number of members of a club', 'number of visitors to a museum', 'price of a share of stock, in dollars,', 'number of trees in a park'])
    prompt = f"The {thing} changed from ${a}$ to ${b}$. By what percent did it {'increase' if up else 'decrease'}?"
    diff = abs(b - a)
    cands = [(F(diff), "This is the amount of change, not the percent change. Divide the change by the original value."),
             (F(diff * 100, b), "Percent change is based on the original value, not the new value."),
             (F(b * 100, a), "This is the new value as a percent of the original. Subtract to find the change first."),
             (F(p * 2), "Divide the change by the original value and multiply by $100$.")]
    expl = (f"The amount of change is $|{b} - {a}| = {diff}$. "
            f"Divide by the original value: $\\frac{{{diff}}}{{{a}}} = {dec(F(diff, a))}$. "
            f"Convert to a percent: ${dec(F(diff, a))} \\times 100 = {p}\\%$, so it {'increased' if up else 'decreased'} by ${p}\\%$.")
    return numq('pct_change', 'medium', prompt, F(p), cands, expl, R, fmt=lambda v: pct(v))


def pct_original(R):
    p = R.choice([10, 15, 20, 25, 30, 40, 50]); orig = R.choice([40, 60, 80, 100, 120, 160, 200, 240, 300])
    sale = F(orig * (100 - p), 100)
    if sale.denominator != 1: raise ValueError
    item = R.choice(['coat', 'tablet', 'lamp', 'pair of shoes', 'video game'])
    prompt = f"A store sells a {item} at ${p}\\%$ off its original price. The sale price is {money(sale)}. What was the original price?"
    cands = [(sale * F(100 + p, 100), f"Adding ${p}\\%$ of the sale price does not undo a discount that was ${p}\\%$ of the original price."),
             (sale * F(100 - p, 100), "The original price must be greater than the sale price."),
             (sale + p, f"The discount is ${p}\\%$ of the original price, not ${p}$ dollars."),
             (sale / F(p, 100) if (sale / F(p, 100)) != orig else orig * 2, f"The sale price is ${100 - p}\\%$ of the original, not ${p}\\%$.")]
    expl = (f"After a ${p}\\%$ discount, the sale price is ${100 - p}\\%$ of the original price $x$: ${dec(F(100 - p, 100))}x = {fr(sale)}$. "
            f"Divide both sides by ${dec(F(100 - p, 100))}$: $x = \\frac{{{fr(sale)}}}{{{dec(F(100 - p, 100))}}} = {orig}$. "
            f"The original price was {money(orig)}.")
    return numq('pct_original', 'medium', prompt, F(orig), cands, expl, R, fmt=lambda v: money(v))


def pct_successive(R):
    p = R.choice([10, 20, 25, 30, 40, 50]); q = R.choice([10, 20, 25, 30, 40, 50])
    order = R.random() < 0.5
    f1, f2 = (F(100 + p, 100), F(100 - q, 100)) if order else (F(100 - p, 100), F(100 + q, 100))
    net = (f1 * f2 - 1) * 100
    if net == 0 or net.denominator != 1: raise ValueError
    w = 'increased' if net > 0 else 'decreased'
    thing = R.choice(['price of a bike', 'value of a painting', 'number of subscribers to a newsletter', 'rent for an apartment'])
    prompt = (f"The {thing} was {'increased' if order else 'decreased'} by ${p}\\%$, and then the new amount was {'decreased' if order else 'increased'} by ${q}\\%$. "
              f"Which of the following describes the overall change from the original amount?")
    simple = (p - q) if order else (q - p)
    def desc(v):
        return "No overall change" if v == 0 else f"A ${abs(v)}\\%$ {'increase' if v > 0 else 'decrease'}"
    correct = desc(int(net))
    wrong = []
    for v, h in [(simple, "Percent changes are applied one after another, so they cannot simply be added or subtracted; the second change applies to a different amount."),
                 (-int(net), "Multiply the two factors and compare the result with $1$ to decide whether the overall change is an increase or a decrease."),
                 (int(net) * 2 if int(net) * 2 != simple else int(net) + (5 if net > 0 else -5), "Multiply the two growth factors, then subtract $1$ and convert to a percent."),
                 (0, "Percent changes of different sizes, or applied to different amounts, do not cancel.")]:
        d = desc(v)
        if d != correct and d not in [x[0] for x in wrong]:
            wrong.append((d, h))
    expl = (f"Write each change as a multiplier: ${dec(f1)}$ and ${dec(f2)}$. "
            f"The overall multiplier is ${dec(f1)} \\times {dec(f2)} = {dec(f1 * f2, 4)}$. "
            f"Since ${dec(f1 * f2, 4)}$ is {'more' if net > 0 else 'less'} than $1$ by ${dec(abs(f1 * f2 - 1), 4)}$, the amount {w} by ${abs(int(net))}\\%$ overall.")
    return textq('pct_successive', 'hard', prompt, correct, wrong[:3], expl)


def pct_equation(R):
    p, q = R.sample([10, 20, 25, 30, 40, 50, 60, 75, 80], 2)
    y = R.choice([40, 60, 80, 120, 150, 200, 240, 300])
    x = F(q * y, p)
    if x.denominator != 1: raise ValueError
    prompt = f"If ${p}\\%$ of $x$ is equal to ${q}\\%$ of ${y}$, what is the value of $x$?"
    cands = [(F(p * y, q), "Set up $" + dec(F(p, 100)) + "x = " + dec(F(q, 100)) + "(" + str(y) + ")$ and divide by the coefficient of $x$; this inverts the ratio."),
             (F(q * y, 100), f"This is ${q}\\%$ of ${y}$, which equals ${p}\\%$ of $x$, not $x$ itself."),
             (F(p * q * y, 10000), "Divide by $" + dec(F(p, 100)) + "$ to isolate $x$ instead of multiplying."),
             (y + q - p, "Percents are multipliers; translate the sentence into an equation.")]
    expl = (f"Translate: ${dec(F(p, 100))}x = {dec(F(q, 100))} \\times {y}$. "
            f"The right side is ${dec(F(q * y, 100))}$. "
            f"Divide by ${dec(F(p, 100))}$: $x = {fr(x)}$.")
    return numq('pct_equation', 'hard', prompt, x, cands, expl, R)


def pct_what_percent(R):
    b = R.choice([40, 50, 60, 72, 80, 120, 150, 160, 200, 250]); p = R.choice([5, 10, 12, 15, 20, 25, 30, 40, 60, 75])
    a = F(b * p, 100)
    if a.denominator != 1: raise ValueError
    a = int(a)
    prompt = f"${a}$ is what percent of ${b}$?"
    cands = [(F(b * 100, a), f"This finds ${b}$ as a percent of ${a}$. Divide the part, ${a}$, by the whole, ${b}$."),
             (F(a, b), "Multiply the decimal by $100$ to write it as a percent."),
             (F(b - a), "Percent compares the part to the whole by division, not subtraction."),
             (F(a), "This is the part itself. Divide it by the whole and convert to a percent.")]
    expl = (f"Divide the part by the whole: $\\frac{{{a}}}{{{b}}} = {dec(F(a, b))}$. "
            f"Multiply by $100$: ${dec(F(a, b))} \\times 100 = {p}$. "
            f"So ${a}$ is ${p}\\%$ of ${b}$.")
    return numq('pct_what_percent', 'easy', prompt, F(p), cands, expl, R, fmt=lambda v: pct(v))


# ============================================================ one-variable data
def _list(R, n, lo, hi):
    return [R.randint(lo, hi) for _ in range(n)]


def ovd_mean(R):
    n = R.choice([5, 6, 7, 8]); xs = _list(R, n, 2, 30)
    if sum(xs) % n: raise ValueError
    m = F(sum(xs), n); med = F(statistics.median(xs))
    ctx = R.choice(['the numbers of points scored by a basketball player in', 'the numbers of books read by students in a reading group over', 'the daily high temperatures, in degrees Celsius, recorded over', 'the numbers of customers a cafe served each hour over'])
    unit = {'the numbers of points': 'games', 'the numbers of books': 'months', 'the daily high temperatures, in degrees Celsius, recorded over': 'days', 'the numbers of customers': 'hours'}
    tail = 'games' if 'points' in ctx else 'months' if 'books' in ctx else 'days' if 'temperatures' in ctx else 'hours'
    prompt = f"The list shows {ctx} ${n}$ {tail}: ${', '.join(map(str, xs))}$. What is the mean of the list?"
    cands = [(med, "This is the median. The mean is the sum of the values divided by the number of values."),
             (F(sum(xs), n - 1), f"There are ${n}$ values, so divide the sum by ${n}$."),
             (F(sum(xs)), "This is the sum of the values. Divide by the number of values."),
             (F(max(xs) + min(xs), 2), "This is the midpoint of the largest and smallest values, not the mean.")]
    expl = (f"Add the values: ${' + '.join(map(str, xs))} = {sum(xs)}$. "
            f"There are ${n}$ values, so divide by ${n}$: $\\frac{{{sum(xs)}}}{{{n}}} = {fr(m)}$. "
            f"The mean is ${fr(m)}$.")
    return numq('ovd_mean', 'easy', prompt, m, cands, expl, R)


def ovd_median(R):
    n = R.choice([6, 8, 7, 9]); xs = _list(R, n, 1, 40)
    med = F(statistics.median(xs))
    if len(set(xs)) < n: raise ValueError
    mean = F(sum(xs), n)
    unsorted_mid = F(xs[n // 2 - 1] + xs[n // 2], 2) if n % 2 == 0 else F(xs[n // 2])
    prompt = f"A data set consists of the values ${', '.join(map(str, xs))}$. What is the median of the data set?"
    cands = [(unsorted_mid, "Put the values in order from least to greatest before finding the middle value."),
             (mean, "This is the mean. The median is the middle value of the ordered list."),
             (F(sorted(xs)[n // 2]) if n % 2 == 0 else F(sorted(xs)[n // 2 + 1]), "With an even number of values, the median is the mean of the two middle values." if n % 2 == 0 else "Count carefully to find the exact middle position of the ordered list."),
             (F(max(xs) - min(xs)), "This is the range, not the median.")]
    s = sorted(xs)
    mid = (f"the two middle values are ${s[n // 2 - 1]}$ and ${s[n // 2]}$, and their mean is ${fr(med)}$" if n % 2 == 0 else f"the middle (position ${n // 2 + 1}$) value is ${fr(med)}$")
    expl = (f"Order the values: ${', '.join(map(str, s))}$. "
            f"There are ${n}$ values, so {mid}. "
            f"The median is ${fr(med)}$.")
    return numq('ovd_median', 'easy' if n % 2 else 'medium', prompt, med, cands, expl, R)


def ovd_missing(R):
    n = R.choice([4, 5, 6]); xs = _list(R, n - 1, 5, 25); target = R.randint(10, 22)
    last = target * n - sum(xs)
    if last <= 0 or last > 60: raise ValueError
    prompt = f"The mean of ${n}$ numbers is ${target}$. ${n - 1}$ of the numbers are ${', '.join(map(str, xs))}$. What is the remaining number?"
    cands = [(F(target), "This is the mean of all the numbers, not the missing value."),
             (F(sum(xs), n - 1), "This is the mean of the known numbers. Use the total: mean times count."),
             (F(target * (n - 1) - sum(xs)) if target * (n - 1) - sum(xs) > 0 else F(last + target), f"The total of all ${n}$ numbers is ${target} \\times {n}$, not ${target} \\times {n - 1}$."),
             (F(target * n), "This is the total of all the numbers. Subtract the known numbers.")]
    expl = (f"The total of the ${n}$ numbers is the mean times the count: ${target} \\times {n} = {target * n}$. "
            f"The known numbers add to ${sum(xs)}$. "
            f"The remaining number is ${target * n} - {sum(xs)} = {last}$.")
    return numq('ovd_missing', 'medium', prompt, F(last), cands, expl, R)


def ovd_new_mean(R):
    n = R.choice([4, 5, 8, 9, 10, 12]); m = R.randint(10, 40); v = R.randint(m + 3, m + 40)
    nm = F(n * m + v, n + 1)
    if nm.denominator != 1: raise ValueError
    prompt = f"The mean of a data set of ${n}$ values is ${m}$. A new value of ${v}$ is added to the data set. What is the mean of the new data set of ${n + 1}$ values?"
    cands = [(F(m + v, 2), "Averaging the old mean with the new value gives the new value too much weight. Use totals instead."),
             (F(m), "Adding a value greater than the mean increases the mean."),
             (F(n * m + v, n), f"The new data set has ${n + 1}$ values; divide by ${n + 1}$."),
             (F(v), "This is the new value, not the new mean.")]
    expl = (f"The original total is ${n} \\times {m} = {n * m}$. "
            f"Adding ${v}$ gives a new total of ${n * m + v}$ for ${n + 1}$ values. "
            f"The new mean is $\\frac{{{n * m + v}}}{{{n + 1}}} = {fr(nm)}$.")
    return numq('ovd_new_mean', 'medium', prompt, nm, cands, expl, R)


def ovd_freq(R):
    vals = sorted(R.sample(range(0, 7), 4)); fr_ = [R.randint(1, 8) for _ in vals]
    tot = sum(v * f for v, f in zip(vals, fr_)); N = sum(fr_)
    m = F(tot, N)
    if m.denominator not in (1, 2, 4, 5): raise ValueError
    what = R.choice(['number of pets owned by each student', 'number of siblings of each student', 'number of goals scored by a team in each game'])
    rows = [[str(v), str(f)] for v, f in zip(vals, fr_)]
    tab = table(['Value', 'Frequency'], rows)
    prompt = f"The frequency table summarizes the {what} in a data set.\n\n{tab}\n\nWhat is the mean of the data?"
    cands = [(F(sum(vals), len(vals)), "This averages the listed values without weighting each by its frequency."),
             (F(tot, len(vals)), f"Divide the weighted total by the total frequency, ${N}$, not by the number of rows."),
             (F(N, len(vals)), "This is the average frequency. Multiply each value by its frequency first."),
             (F(tot), "This is the total. Divide by the number of data values.")]
    expl = (f"Multiply each value by its frequency and add: ${' + '.join(f'{v}({f})' for v, f in zip(vals, fr_))} = {tot}$. "
            f"The number of data values is ${' + '.join(map(str, fr_))} = {N}$. "
            f"The mean is $\\frac{{{tot}}}{{{N}}} = {dec(m)}$.")
    return numq('ovd_freq', 'medium', prompt, m, cands, expl, R, fmt=lambda v: dec(v))


def ovd_outlier(R):
    n = R.choice([6, 7, 8]); xs = sorted(_list(R, n, 10, 30)); big = R.randint(80, 150)
    data = xs + [big]
    prompt = (f"A data set consists of the values ${', '.join(map(str, data))}$. If the value ${big}$ is removed from the data set, which statement best describes the effect on the mean and the median?")
    correct = "The mean decreases more than the median decreases."
    wrong = [("The median decreases more than the mean decreases.", "An extreme value pulls the mean strongly toward it, while the median depends only on the middle position."),
             ("The mean and the median both stay the same.", f"Removing a value changes the total and the count, so the mean must change; check the middle position too."),
             ("The mean increases and the median stays the same.", f"${big}$ is far above the other values, so removing it lowers the mean.")]
    mean1, mean2 = F(sum(data), n + 1), F(sum(xs), n)
    med1, med2 = F(statistics.median(data)), F(statistics.median(xs))
    if not (mean1 - mean2 > med1 - med2 >= 0): raise ValueError
    expl = (f"With ${big}$, the mean is $\\frac{{{sum(data)}}}{{{n + 1}}} \\approx {dec(mean1, 1)}$ and the median is ${dec(med1)}$. "
            f"Without it, the mean is $\\frac{{{sum(xs)}}}{{{n}}} \\approx {dec(mean2, 1)}$ and the median is ${dec(med2)}$. "
            f"The mean drops by about ${dec(mean1 - mean2, 1)}$, but the median drops by only ${dec(med1 - med2)}$. "
            f"An outlier affects the mean much more than the median.")
    return textq('ovd_outlier', 'medium', prompt, correct, wrong, expl)


def ovd_spread(R):
    c = R.randint(20, 60); d1 = R.randint(1, 3); d2 = R.randint(6, 12)
    A = [c - 2 * d1, c - d1, c, c + d1, c + 2 * d1]
    B = [c - 2 * d2, c - d2, c, c + d2, c + 2 * d2]
    if R.random() < 0.5: A, B, big = B, A, 'A'
    else: big = 'B'
    prompt = (f"Data set A consists of the values ${', '.join(map(str, A))}$, and data set B consists of the values ${', '.join(map(str, B))}$. "
              f"Which statement correctly compares the standard deviations of the two data sets?")
    small = 'B' if big == 'A' else 'A'
    correct = f"The standard deviation of data set {big} is greater."
    wrong = [(f"The standard deviation of data set {small} is greater.", f"Standard deviation measures spread. Compare how far the values in each set are from the center, ${c}$."),
             ("The standard deviations are equal.", f"Both sets have the same mean, ${c}$, but the same mean does not mean the same spread."),
             ("There is not enough information to compare them.", "You can compare spread directly: both sets are centered at the same value, so look at how far the values are from it.")]
    expl = (f"Both data sets have mean ${c}$. "
            f"The values in data set {big} are farther from ${c}$ than the values in data set {small}. "
            f"Standard deviation measures how spread out values are from the mean, so data set {big} has the greater standard deviation.")
    return textq('ovd_spread', 'easy', prompt, correct, wrong, expl)


# ============================================================ two-variable data
TVD_CTX = [
    ("the number of hours $x$ a student studied", "the student's test score $y$, in points", "points", "hour of study", 1),
    ("the age $x$, in years, of a used car", "its value $y$, in thousands of dollars", "thousand dollars", "year of age", -1),
    ("the temperature $x$, in degrees Fahrenheit, on a given day", "the number of iced drinks $y$ a cafe sold that day", "iced drinks", "degree Fahrenheit", 1),
    ("the number of months $x$ since a plant was planted", "the plant's height $y$, in centimeters", "centimeters", "month", 1),
    ("the distance $x$, in miles, of a delivery", "the delivery time $y$, in minutes", "minutes", "mile", 1),
    ("the number of hours $x$ since a phone was fully charged", "its battery level $y$, as a percent", "percentage points", "hour", -1),
    ("the elevation $x$, in hundreds of meters, of a town", "the town's average July temperature $y$, in degrees Celsius", "degrees Celsius", "hundred meters of elevation", -1),
]
def _bneg(R, yd):
    if 'battery' in yd: return R.randint(90, 100)
    if 'temperature' in yd: return R.randint(24, 34)
    return R.randint(60, 120)


def _mneg(R, yd, choices):
    if 'temperature' in yd: return -R.choice([0.5, 0.6, 0.8, 1, 1.2])
    if 'battery' in yd: return -R.choice([4, 5, 6, 8])
    return -R.choice(choices)


def _ctx(R):
    xd, yd, unit, per, sg = R.choice(TVD_CTX)
    return xd, yd, unit, per, sg


def tvd_predict(R):
    xd, yd, unit, per, sg = _ctx(R)
    m = sg * F(R.choice([5, 8, 12, 15, 25, 35, 4]), R.choice([1, 2, 10])) if sg > 0 else F(str(_mneg(R, yd, [2, 3, 4, 1.5]))); b = R.randint(5, 80) if sg > 0 else _bneg(R, yd); x0 = R.randint(2, 10 if sg < 0 else 20)
    ans = m * x0 + b
    if F(ans).denominator not in (1, 2, 10) or ans <= 0: raise ValueError
    if ('test score' in yd or 'battery' in yd) and ans > 100: raise ValueError
    prompt = f"A scatterplot shows {xd} and {yd}. The line of best fit for the data is $y = {dec(m)}x + {b}$. According to the line of best fit, what is the predicted value of $y$ when $x = {x0}$?".replace('+ -', '- ')
    cands = [(m * x0, f"Include the $y$-intercept, ${b}$, when you evaluate the equation."),
             (m + b, f"Substitute $x = {x0}$; this uses $x = 1$."),
             (m * (x0 + 1) + b, f"Substitute exactly $x = {x0}$; this value corresponds to $x = {x0 + 1}$."),
             (ans + abs(m) * 2, "Recheck the multiplication of the slope by the $x$-value.")]
    expl = (f"Substitute $x = {x0}$ into $y = {dec(m)}x + {b}$. ".replace('+ -', '- ')
            + f"Multiply: ${dec(m)} \\times {x0} = {dec(m * x0)}$. "
            f"Add ${b}$: $y = {dec(ans)}$.")
    return numq('tvd_predict', 'easy', prompt, ans, cands, expl, R, fmt=lambda v: dec(v))


def tvd_slope_meaning(R):
    xd, yd, unit, per, sg = _ctx(R)
    m = R.choice([3, 4, 6, 12, 15, 0.8, 1.5, 2.5]) if sg > 0 else _mneg(R, yd, [3, 4, 1.5, 2.5]); b = R.randint(10, 90) if sg > 0 else _bneg(R, yd)
    prompt = f"A scatterplot shows {xd} and {yd}. The line of best fit is $y = {dec(m)}x + {b}$. Which statement is the best interpretation of the number ${dec(abs(m))}$ in this context?".replace('+ -', '- ')
    dirw = 'increase' if m > 0 else 'decrease'
    correct = f"For each additional {per}, $y$ is predicted to {dirw} by about ${dec(abs(m))}$ {unit}."
    wrong = [(f"When $x = 0$, $y$ is predicted to be ${dec(abs(m))}$ {unit}.", f"The predicted value of $y$ when $x = 0$ is the $y$-intercept, ${b}$, not the slope."),
             (f"For each additional {per}, $y$ is predicted to {'decrease' if m > 0 else 'increase'} by about ${dec(abs(m))}$ {unit}.", "Check the sign of the slope: it tells you whether $y$ goes up or down as $x$ increases."),
             (f"The predicted value of $y$ is always ${dec(abs(m))}$ times $x$.", f"The model also includes the constant ${b}$, and the slope describes the change in $y$ per unit of $x$.")]
    expl = (f"In $y = mx + b$, the slope $m$ is the predicted change in $y$ for each increase of $1$ in $x$. "
            f"Here $m = {dec(m)}$, which is {'positive' if m > 0 else 'negative'}. "
            f"So for each additional {per}, $y$ is predicted to {dirw} by about ${dec(abs(m))}$ {unit}.")
    return textq('tvd_slope_meaning', 'medium', prompt, correct, wrong, expl)


def tvd_intercept_meaning(R):
    xd, yd, unit, per, sg = _ctx(R)
    m = R.choice([3, 4, 6, 12, 2.5]) if sg > 0 else _mneg(R, yd, [3, 4, 2.5]); b = R.randint(10, 90) if sg > 0 else _bneg(R, yd)
    prompt = f"A scatterplot shows {xd} and {yd}. The line of best fit is $y = {dec(m)}x + {b}$. Which statement is the best interpretation of ${b}$ in this context?".replace('+ -', '- ')
    correct = f"When $x = 0$, the predicted value of $y$ is ${b}$ {unit}."
    wrong = [(f"For each additional {per}, $y$ is predicted to change by ${b}$ {unit}.", f"The change in $y$ per unit of $x$ is the slope, ${dec(m)}$."),
             (f"The largest possible value of $y$ is ${b}$ {unit}.", "The constant term is the predicted value at one specific $x$-value, not a maximum."),
             (f"When $y = 0$, the value of $x$ is ${b}$.", "The constant term gives a value of $y$, not a value of $x$.")]
    expl = (f"In $y = mx + b$, the constant $b$ is the value of $y$ when $x = 0$. "
            f"Substitute $x = 0$: $y = {dec(m)}(0) + {b} = {b}$. ".replace('+ -', '- ')
            + f"So ${b}$ is the predicted value of $y$, in {unit}, when $x = 0$.")
    return textq('tvd_intercept_meaning', 'easy', prompt, correct, wrong, expl)


def tvd_residual(R):
    xd, yd, unit, per, sg = _ctx(R)
    m = R.choice([2, 3, 4, 5, 6]) if sg > 0 else -R.choice([1, 2, 3]); b = R.randint(10, 50) if sg > 0 else _bneg(R, yd); x0 = R.randint(2, 8)
    pred = m * x0 + b; actual = pred + R.choice([-7, -5, -4, -3, 3, 4, 6, 8])
    if ('test score' in yd or 'battery' in yd) and max(pred, actual) > 100: raise ValueError
    ans = actual - pred
    prompt = f"A scatterplot shows {xd} and {yd}. The line of best fit is $y = {m}x + {b}$. One data point is $({x0}, {actual})$. What is the residual for this data point (actual value minus predicted value)?"
    cands = [(F(-ans), "A residual is the actual value minus the predicted value; this subtracts in the opposite order."),
             (F(pred), "This is the predicted value. Subtract it from the actual value."),
             (F(actual), "This is the actual value. Subtract the predicted value from it."),
             (F(ans * 2), "Recompute the predicted value at $x = " + str(x0) + "$, then subtract.")]
    expl = (f"The predicted value at $x = {x0}$ is ${m}({x0}) + {b} = {pred}$. "
            f"The actual value is ${actual}$. "
            f"The residual is ${actual} - {pred} = {ans}$.")
    return numq('tvd_residual', 'medium', prompt, F(ans), cands, expl, R)


def tvd_model_type(R):
    x = [0, 1, 2, 3, 4]
    kind = R.choice(['lin+', 'lin-', 'exp+', 'exp-'])
    a = R.randint(2, 9) * (10 if kind.startswith('exp-') else 1)
    if kind == 'lin+': d = R.randint(2, 9); y = [a + d * i for i in x]
    elif kind == 'lin-': a = R.randint(40, 90); d = R.randint(2, 9); y = [a - d * i for i in x]
    elif kind == 'exp+': r = R.choice([2, 3]); y = [a * r ** i for i in x]
    else: a = R.choice([160, 320, 640, 810]); r = 2 if a != 810 else 3; y = [a // r ** i for i in x]
    tab = table(['x'] + [str(v) for v in x], [['y'] + [str(v) for v in y]])
    prompt = f"The table shows values of $y$ for several values of $x$.\n\n{tab}\n\nWhich type of model best fits the data?"
    names = {'lin+': 'Increasing linear', 'lin-': 'Decreasing linear', 'exp+': 'Increasing exponential', 'exp-': 'Decreasing exponential'}
    hints = {'lin+': "Check the differences between consecutive $y$-values; a linear model has a constant difference.",
             'lin-': "Check whether $y$ increases or decreases, and whether the differences are constant.",
             'exp+': "Check the ratios of consecutive $y$-values; an exponential model has a constant ratio.",
             'exp-': "Check whether $y$ increases or decreases, and whether the ratios of consecutive values are constant."}
    wrong = [(names[k], hints[k]) for k in names if k != kind]
    if kind.startswith('lin'):
        expl = f"Find the differences between consecutive $y$-values: each is ${y[1] - y[0]}$. A constant difference means a linear model. Since $y$ {'increases' if kind == 'lin+' else 'decreases'}, the model is {names[kind].lower()}."
    else:
        expl = f"Find the ratios of consecutive $y$-values: each is ${fr(F(y[1], y[0]))}$. A constant ratio means an exponential model. Since $y$ {'increases' if kind == 'exp+' else 'decreases'}, the model is {names[kind].lower()}."
    return textq('tvd_model_type', 'medium', prompt, names[kind], wrong, expl)


# ============================================================ probability
def _twoway(R):
    rows = R.choice([('Grade 10', 'Grade 11'), ('Juniors', 'Seniors'), ('Morning shift', 'Evening shift'), ('Under 30', '30 and over')])
    cols = R.choice([('Yes', 'No'), ('Bus', 'Car'), ('Cats', 'Dogs'), ('Pass', 'Fail')])
    n = [[R.randint(8, 60) for _ in range(2)] for _ in range(2)]
    return rows, cols, n


def _twoway_table(rows, cols, n):
    body = [[rows[i], str(n[i][0]), str(n[i][1]), str(sum(n[i]))] for i in range(2)]
    body.append(['Total', str(n[0][0] + n[1][0]), str(n[0][1] + n[1][1]), str(sum(map(sum, n)))])
    return table(['', cols[0], cols[1], 'Total'], body)


def prb_simple(R):
    rows, cols, n = _twoway(R)
    i, j = R.randint(0, 1), R.randint(0, 1); T = sum(map(sum, n))
    ans = F(n[i][j], T)
    prompt = f"The table shows the results of a survey.\n\n{_twoway_table(rows, cols, n)}\n\nIf one person is selected at random from all the people surveyed, what is the probability that the person is in the group \"{rows[i]}\" and answered \"{cols[j]}\"?"
    cands = [(F(n[i][j], sum(n[i])), f"This divides by the {rows[i]} total only. The person is chosen from everyone surveyed."),
             (F(n[i][j], n[0][j] + n[1][j]), f"This divides by the {cols[j]} total only. The person is chosen from everyone surveyed."),
             (F(sum(n[i]), T), f"This is the probability of being in {rows[i]} with any answer."),
             (F(n[0][j] + n[1][j], T), f"This is the probability of answering {cols[j]} in either group.")]
    expl = (f"The number of people who are in {rows[i]} and answered {cols[j]} is ${n[i][j]}$. "
            f"The total number of people surveyed is ${T}$. "
            f"The probability is $\\frac{{{n[i][j]}}}{{{T}}}" + (f" = {fr(ans)}$." if ans.denominator != T else "$."))
    return numq('prb_simple', 'easy', prompt, ans, cands, expl, R)


def prb_conditional(R):
    rows, cols, n = _twoway(R)
    i, j = R.randint(0, 1), R.randint(0, 1); T = sum(map(sum, n))
    given_row = R.random() < 0.5
    if given_row:
        ans = F(n[i][j], sum(n[i])); q = f"Given that the person is in the group \"{rows[i]}\", what is the probability that the person answered \"{cols[j]}\"?"
        den = sum(n[i]); wrongden = n[0][j] + n[1][j]; gname, oname = rows[i], cols[j]
    else:
        ans = F(n[i][j], n[0][j] + n[1][j]); q = f"Given that the person answered \"{cols[j]}\", what is the probability that the person is in the group \"{rows[i]}\"?"
        den = n[0][j] + n[1][j]; wrongden = sum(n[i]); gname, oname = cols[j], rows[i]
    prompt = f"The table shows the results of a survey.\n\n{_twoway_table(rows, cols, n)}\n\nA person is selected at random from those surveyed. {q}"
    cands = [(F(n[i][j], T), f"\"Given that\" limits the selection to the {gname} group. Divide by that group's total, not the grand total."),
             (F(n[i][j], wrongden), f"This divides by the {oname} total. The condition after \"given that\" determines the denominator."),
             (F(den, T), f"This is the probability of being in the {gname} group, not the conditional probability."),
             (F(n[i][1 - j] if given_row else n[1 - i][j], den), "This uses the other category in the numerator; reread which outcome the question asks about.")]
    expl = (f"\"Given that\" means we consider only the {gname} group, which has ${den}$ people. "
            f"Of these, ${n[i][j]}$ are also {oname}. "
            f"The probability is $\\frac{{{n[i][j]}}}{{{den}}}" + (f" = {fr(ans)}$." if ans.denominator != den else "$."))
    return numq('prb_conditional', R.choice(['medium', 'hard']), prompt, ans, cands, expl, R)


def prb_marbles(R):
    cs = R.sample(['red', 'blue', 'green', 'yellow', 'white'], 3); ns = [R.randint(2, 15) for _ in cs]
    T = sum(ns); k = R.randint(0, 2); ans = F(ns[k], T)
    prompt = f"A bag contains ${ns[0]}$ {cs[0]} marbles, ${ns[1]}$ {cs[1]} marbles, and ${ns[2]}$ {cs[2]} marbles. If one marble is selected at random, what is the probability that it is {cs[k]}?"
    cands = [(F(ns[k], T - ns[k]), f"This compares {cs[k]} marbles to the other marbles. Probability divides by the total number of marbles."),
             (F(1, 3), "The colors are not equally likely, because there are different numbers of each color."),
             (F(T - ns[k], T), f"This is the probability that the marble is not {cs[k]}."),
             (F(1, T), f"There are ${ns[k]}$ {cs[k]} marbles, not one.")]
    expl = (f"The total number of marbles is ${ns[0]} + {ns[1]} + {ns[2]} = {T}$. "
            f"There are ${ns[k]}$ {cs[k]} marbles. "
            f"The probability is $\\frac{{{ns[k]}}}{{{T}}}" + (f" = {fr(ans)}$." if ans.denominator != T else "$."))
    return numq('prb_marbles', 'easy', prompt, ans, cands, expl, R)


def prb_expected(R):
    p = R.choice([2, 4, 5, 8, 12, 15, 20, 25, 30]); N = R.choice([200, 300, 400, 500, 600, 800, 1200, 1500])
    ans = F(p * N, 100)
    if ans.denominator != 1: raise ValueError
    one, many, event, notev = R.choice([
        ('a light bulb made by a factory', 'light bulbs', 'is defective', 'not defective'),
        ('a seed of a certain type', 'seeds', 'does not sprout', 'expected to sprout'),
        ('a randomly chosen customer at a store', 'customers', 'uses a coupon', 'not expected to use a coupon'),
        ('a randomly selected email', 'emails', 'is spam', 'not spam')])
    prompt = f"The probability that {one} {event} is ${dec(F(p, 100))}$. Out of ${dec(N)}$ {many}, how many are expected to have this outcome?"
    cands = [(F(N) - ans, f"This is the expected number that are {notev}."),
             (F(p), "The probability is a decimal. Multiply it by the total number."),
             (F(N, p) if F(N, p).denominator == 1 else ans * 10, "Multiply the total by the probability instead of dividing."),
             (ans * 10, "Recheck the decimal: multiply the total by the probability as written.")]
    expl = (f"The expected number equals the probability times the total. "
            f"Multiply: ${dec(F(p, 100))} \\times {N} = {fr(ans)}$. "
            f"So about ${fr(ans)}$ {many} are expected to have this outcome.")
    return numq('prb_expected', 'easy', prompt, ans, cands, expl, R)


def prb_complement(R):
    p = R.choice([F(1, 5), F(3, 8), F(2, 7), F(5, 12), F(4, 9), F(7, 20), F(3, 10)])
    ev = R.choice(['it will rain tomorrow', 'a randomly chosen student walks to school', 'a spinner lands on red', 'a randomly selected light bulb is defective'])
    prompt = f"The probability that {ev} is ${fr(p)}$. What is the probability that {ev.replace('it will rain', 'it will not rain').replace('walks', 'does not walk').replace('lands', 'does not land').replace('is defective', 'is not defective')}?"
    cands = [(p, "This is the probability of the event itself. The question asks for the opposite event."),
             (1 / p if 1 / p != 1 - p else p * 2, "The probabilities of an event and its complement add to $1$; they are not reciprocals."),
             (F(p.denominator - p.numerator, p.numerator + p.denominator), "The complement's probability is $1$ minus the event's probability."),
             (p / 2, "Subtract the probability from $1$.")]
    expl = (f"An event and its complement together have probability $1$. "
            f"So the probability of the complement is $1 - {fr(p)}$. "
            f"This equals ${fr(1 - p)}$.")
    return numq('prb_complement', 'easy', prompt, 1 - p, cands, expl, R)


# ============================================================ inference
INF_CTX = [('students at a high school', 'prefer a later start time'), ('residents of a town', 'support building a new park'),
           ('employees at a company', 'work from home at least one day a week'), ('voters in a district', 'plan to vote for a proposal'),
           ('customers of a grocery store', 'use reusable bags')]


def inf_estimate(R):
    pop, act = R.choice(INF_CTX)
    N = R.choice([1200, 1500, 2000, 2400, 3000, 4000, 5000, 6000, 8000]); n = R.choice([50, 80, 100, 120, 150, 200, 250])
    k = R.randint(int(n * 0.15), int(n * 0.8)); ans = F(k * N, n)
    if ans.denominator != 1: raise ValueError
    prompt = f"A random sample of ${n}$ {pop} was selected from all ${dec(N)}$ {pop}. In the sample, ${k}$ said they {act}. Based on the sample, which is the best estimate of the number of all {pop} who {act}?"
    cands = [(F(k), "This is the number in the sample. Scale it up to the whole population."),
             (F(N - k), "Subtracting the sample count from the population does not use the sample proportion."),
             (F(N - k * N // n), f"This estimates the number who do not {act}."),
             (F(k * n), "Multiply the sample proportion by the population size.")]
    expl = (f"The sample proportion is $\\frac{{{k}}}{{{n}}}$. "
            f"Because the sample is random, apply that proportion to the whole population: $\\frac{{{k}}}{{{n}}} \\times {N} = {fr(ans)}$. "
            f"The best estimate is ${fr(ans)}$.")
    return numq('inf_estimate', 'medium', prompt, ans, cands, expl, R, fmt=lambda v: dec(v))


def inf_margin(R):
    pop, act = R.choice(INF_CTX)
    p = R.randint(30, 70); e = R.choice([2, 3, 4, 5])
    prompt = (f"A random sample of {pop} was surveyed, and ${p}\\%$ said they {act}. The margin of error for this estimate is ${e}\\%$. "
              f"Which statement is the most appropriate conclusion about all {pop}?")
    correct = f"It is plausible that between ${p - e}\\%$ and ${p + e}\\%$ of all {pop} {act}."
    wrong = [(f"Exactly ${p}\\%$ of all {pop} {act}.", "A sample estimate has uncertainty; the margin of error gives a range of plausible values."),
             (f"It is plausible that between ${p}\\%$ and ${p + e}\\%$ of all {pop} {act}.", "The margin of error extends in both directions from the estimate."),
             (f"It is plausible that between ${p - 2 * e}\\%$ and ${p + 2 * e}\\%$ of all {pop} {act}.", f"The interval is the estimate plus or minus the margin of error, ${e}\\%$, once.")]
    expl = (f"The margin of error gives a range of plausible values for the population percentage. "
            f"Subtract and add ${e}\\%$ to the estimate: ${p} - {e} = {p - e}$ and ${p} + {e} = {p + e}$. "
            f"So it is plausible that between ${p - e}\\%$ and ${p + e}\\%$ of all {pop} {act}.")
    return textq('inf_margin', 'medium', prompt, correct, wrong, expl)


def inf_sample_size(R):
    pop, act = R.choice(INF_CTX)
    n1 = R.choice([100, 200, 300]); n2 = n1 * R.choice([3, 4, 5])
    prompt = (f"Researcher A surveyed a random sample of ${n1}$ {pop}, and Researcher B surveyed a random sample of ${n2}$ {pop}, asking whether they {act}. "
              f"Both samples were selected from the same population using the same method. Which statement about the margins of error is most likely true?")
    correct = "Researcher B's estimate has a smaller margin of error."
    wrong = [("Researcher A's estimate has a smaller margin of error.", "Larger random samples give more precise estimates."),
             ("The two estimates have the same margin of error.", "The margin of error depends on sample size."),
             ("Researcher B's estimate is certain to equal the true population percentage.", "A larger sample reduces uncertainty but does not remove it.")]
    expl = (f"Both samples are random samples from the same population. "
            f"The larger sample, ${n2}$ people, gives more information about the population. "
            f"So Researcher B's estimate is likely more precise and has a smaller margin of error.")
    return textq('inf_sample_size', 'medium', prompt, correct, wrong, expl)


def inf_population(R):
    group, broad, act = R.choice([('members of a city\'s public library', 'all residents of the city', 'read at least one book per month'),
                                  ('students in one ninth-grade class', 'all students at the school', 'have a part-time job'),
                                  ('customers at one gym', 'all adults in the town', 'exercise at least three times a week'),
                                  ('visitors to a science museum', 'all residents of the state', 'are interested in astronomy')])
    p = R.randint(20, 80)
    prompt = (f"A survey was given to a random sample of {group}. Of those surveyed, ${p}\\%$ said they {act}. "
              f"To which group can the results of the survey be generalized most appropriately?")
    correct = f"All {group}"
    wrong = [(broad[0].upper() + broad[1:], "The sample was selected only from a smaller group, so it may not represent this larger population."),
             ("Only the people who were surveyed", "Because the sample was random, the results can be generalized beyond the people surveyed, to the population it was selected from."),
             ("The results cannot be generalized to any group", "A random sample can be generalized to the population it was selected from.")]
    expl = (f"Results from a random sample can be generalized to the population from which the sample was selected. "
            f"Here, the sample was selected from {group}. "
            f"The sample may not represent {broad}, so the results generalize only to all {group}.")
    return textq('inf_population', 'easy', prompt, correct, wrong, expl)


# ============================================================ evaluating statistical claims
ESC_CTX = [('a new fertilizer', 'tomato plants', 'grew taller'), ('a new study app', 'students', 'earned higher test scores'),
           ('a stretching routine', 'volunteers', 'reported less back pain'), ('a new teaching method', 'students', 'scored higher on a reading test'),
           ('a sleep supplement', 'adult volunteers', 'slept longer')]


def esc_design(R):
    trt, subj, out = R.choice(ESC_CTX)
    sampled = R.random() < 0.5; assigned = R.random() < 0.6
    src = f"a random sample of {subj} from a large population" if sampled else f"{subj} who volunteered"
    how = f"randomly assigned half of them to use {trt} and the other half not to" if assigned else f"let each one choose whether to use {trt}"
    prompt = f"Researchers selected {src}. They {how}. Those who used {trt} {out} than those who did not. Which conclusion is most appropriate?"
    if assigned and sampled:
        correct = f"Using {trt} is likely to cause {subj} in the population to have this result."
    elif assigned:
        correct = f"Using {trt} is likely to cause this result for {subj} like those in the study, but the result may not generalize to a larger population."
    elif sampled:
        correct = f"There is an association between using {trt} and this result, but it cannot be concluded that {trt} causes it."
    else:
        correct = f"There is an association for the {subj} in the study, but no cause-and-effect conclusion can be drawn and the results may not generalize."
    all_opts = [
        (f"Using {trt} is likely to cause {subj} in the population to have this result.", "A cause-and-effect conclusion needs random assignment, and generalizing to a population needs random sampling. Check which of these the study used."),
        (f"Using {trt} is likely to cause this result for {subj} like those in the study, but the result may not generalize to a larger population.", "Check whether the treatment was randomly assigned and whether the participants were a random sample."),
        (f"There is an association between using {trt} and this result, but it cannot be concluded that {trt} causes it.", "Random assignment of the treatment is what allows a cause-and-effect conclusion. Check how the groups were formed."),
        (f"There is an association for the {subj} in the study, but no cause-and-effect conclusion can be drawn and the results may not generalize.", "Check whether the study used random assignment, random sampling, or both."),
    ]
    wrong = [(t, h) for t, h in all_opts if t != correct]
    expl = (f"Random assignment to the treatment {'was' if assigned else 'was not'} used, so a cause-and-effect conclusion {'is' if assigned else 'is not'} supported. "
            f"The participants {'were' if sampled else 'were not'} a random sample, so the results {'can' if sampled else 'cannot'} be generalized to the larger population. "
            f"Therefore the most appropriate conclusion is: {correct}")
    return textq('esc_design', R.choice(['medium', 'hard']), prompt, correct, wrong, expl)


def esc_bias(R):
    topic, biased, why = R.choice([
        ('how many hours per week town residents exercise', 'people leaving a fitness center', 'people at a fitness center probably exercise more than typical residents'),
        ('how often students at a school read for fun', 'students in the school library during lunch', 'students in the library may read more than typical students'),
        ('whether town residents support a new bike lane', 'members of a local cycling club', 'cyclists are likely to favor bike lanes more than typical residents'),
        ('how much time adults in a city spend commuting', 'people waiting at a single train station at 8 a.m.', 'morning train riders at one station are not typical of all adults in the city'),
    ])
    prompt = f"A researcher wants to estimate {topic}. The researcher surveys {biased}. Which statement best explains why the results might not be reliable?"
    correct = f"The sample is not representative of the population, because {why}."
    wrong = [("The sample is too small to give any information.", "The problem does not give the sample size. Consider how the people were chosen."),
             ("The survey questions are too difficult to answer.", "Nothing suggests the questions are unclear. Consider who was surveyed."),
             ("The results would be reliable because everyone surveyed answered honestly.", "Honest answers do not fix a sample that does not represent the population.")]
    expl = (f"For results to generalize, the sample should be selected randomly from the whole population. "
            f"This sample comes only from {biased}. "
            f"Because {why}, the sample is likely biased and the estimate may not be reliable.")
    return textq('esc_bias', 'easy', prompt, correct, wrong, expl)


PLAN = {
 ('problem-solving-and-data-analysis', 'ratios-rates-proportions-units', 'RRP'): [(rrp_recipe, 8), (rrp_rate, 8), (rrp_map, 7), (rrp_speed, 7), (rrp_ratio_part, 8), (rrp_density, 6), (rrp_area_units, 7), (rrp_work, 7)],
 ('problem-solving-and-data-analysis', 'percentages', 'PCT'): [(pct_of, 9), (pct_increase, 10), (pct_change, 10), (pct_original, 9), (pct_successive, 8), (pct_equation, 8), (pct_what_percent, 8)],
 ('problem-solving-and-data-analysis', 'one-variable-data', 'OVD'): [(ovd_mean, 10), (ovd_median, 10), (ovd_missing, 9), (ovd_new_mean, 9), (ovd_freq, 9), (ovd_outlier, 6), (ovd_spread, 6)],
 ('problem-solving-and-data-analysis', 'two-variable-data', 'TVD'): [(tvd_predict, 12), (tvd_slope_meaning, 10), (tvd_intercept_meaning, 8), (tvd_residual, 10), (tvd_model_type, 10)],
 ('problem-solving-and-data-analysis', 'probability-conditional', 'PRB'): [(prb_simple, 12), (prb_conditional, 16), (prb_marbles, 8), (prb_expected, 8), (prb_complement, 6)],
 ('problem-solving-and-data-analysis', 'inference-sample-statistics', 'INF'): [(inf_estimate, 14), (inf_margin, 10), (inf_sample_size, 6), (inf_population, 6)],
 ('problem-solving-and-data-analysis', 'evaluating-statistical-claims', 'ESC'): [(esc_design, 16), (esc_bias, 4)],
}
