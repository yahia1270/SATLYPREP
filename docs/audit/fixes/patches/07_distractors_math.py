# Batch 07: implausible math distractors. Fractions offered as answers to whole-number count questions
# are replaced by nearby whole numbers with a concrete check; probabilities >= 1 are replaced by real slips.
import re
from fractions import Fraction as Fr
P = {}
W = 'Implausible distractor (non-integer count or probability >= 1) replaced with a plausible value and a specific check.'
def T(q):
    q = Fr(q); return str(q.numerator) if q.denominator == 1 else ('-' if q < 0 else '') + rf'\frac{{{abs(q.numerator)}}}{{{q.denominator}}}'
def isfrac(s): return '\\frac' in s or '\\dfrac' in s
def ival(s):
    try: return Fr(s.strip().strip('$'))
    except Exception: return None

def replace_fracs(code, check):
    """Swap each fractional distractor for the nearest unused whole number near the key, hinted by check(v)."""
    r = CUR[code]; k = r['correctChoice']; kv = ival(r['choice' + k])
    used = {ival(r['choice' + L]) for L in 'ABCD'}
    repl = {}
    for L in 'ABCD':
        if L == k or not isfrac(r['choice' + L]): continue
        for dlt in (1, -1, 2, -2, 3, -3, 4):
            v = kv + dlt
            if v > 0 and v not in used:
                used.add(v); repl[L] = (T(v), check(v)); break
    if repl:
        fix(CUR, P, code, repl, W)

def fee(code):
    p = CUR[code]['promptText']
    pats = [(r'\\\$(\d+) pickup fee plus \\\$(\d+) per mile\. A ride cost \\\$(\d+)', 1),
            (r'has (\d+) members and gains (\d+) new members each month\. After how many months will the club have (\d+)', 1),
            (r'setup fee of \\\$(\d+) plus \\\$(\d+) per month\. A customer has paid \\\$(\d+)', 1),
            (r'\\\$(\d+) service fee plus \\\$(\d+) per hour of work\. A customer\'s bill was \\\$(\d+)', 1),
            (r'contains (\d+) liters of water\. Water is added at a rate of (\d+) liters per minute\. After how many minutes will the tank contain (\d+)', 1),
            (r'has \\\$(\d+) in savings and adds \\\$(\d+) each week\. After how many weeks will she have \\\$(\d+)', 1),
            (r'\$y = (\d+)x \+ (\d+)\$\. A customer pays \\\$(\d+)', 2),
            (r'is (\d+) centimeters tall and burns down (\d+) centimeters each hour\. After how many hours will it be (\d+)', -1)]
    for pat, kind in pats:
        m = re.search(pat, p)
        if m:
            a, b, c = map(int, m.groups())
            if kind == 2: a, b = b, a            # y = rate*x + fixed
            if kind == -1:
                return lambda v: rf'Check: after ${T(v)}$ hours the candle is ${a} - {b}({T(v)}) = {T(a - b*v)}$ centimeters tall, not ${c}$.'
            return lambda v: rf'Check: ${a} + {b}({T(v)}) = {T(a + b*v)}$, not ${c}$. Subtract the starting amount first, then divide by ${b}$.'
    m = re.search(r'\\\$(\d+) entry fee plus \\\$(\d+) per hour\. A driver has \\\$(\d+)', p)
    if m:
        a, b, c = map(int, m.groups())
        return lambda v: (rf'Check: ${a} + {b}({T(v)}) = {T(a + b*v)}$, which is more than ${c}$.' if a + b * v > c else rf'Check one more hour: ${a} + {b}({T(v+1)}) = {T(a + b*(v+1))}$, still within ${c}$.')
    return None

def plans(code):
    p = CUR[code]['promptText']
    for pat in [r'charges a \\\$(\d+) joining fee plus \\\$(\d+) per visit\. Gym B charges a \\\$(\d+) joining fee plus \\\$(\d+) per visit',
                r'charges a \\\$(\d+) pickup fee plus \\\$(\d+) for each package\. Courier B charges a \\\$(\d+) pickup fee plus \\\$(\d+) for each package',
                r'Plan A costs \\\$(\d+) plus \\\$(\d+) per visit\. Plan B costs \\\$(\d+) plus \\\$(\d+) per visit',
                r'Store A .* modeled by \$y = (\d+)x \+ (\d+)\$\. For Store B, the model is \$y = (\d+)x \+ (\d+)\$']:
        m = re.search(pat, p)
        if m:
            g = list(map(int, m.groups()))
            if 'Store A' in pat: fa, ra, fb, rb = g[1], g[0], g[3], g[2]
            else: fa, ra, fb, rb = g
            return lambda v: rf'Check: at ${T(v)}$, the first total is ${fa} + {ra}({T(v)}) = {T(fa + ra*v)}$ and the second is ${fb} + {rb}({T(v)}) = {T(fb + rb*v)}$; they are not equal.'
    m = re.search(r'Studio A charges \\\$(\d+) to join plus \\\$(\d+) per class\. Studio B charges \\\$(\d+) to join plus \\\$(\d+) per class, but gives a (\d+)% discount', p)
    if m:
        fa, ra, fb, rb, d = map(int, m.groups()); rb2 = Fr(rb * (100 - d), 100)
        return lambda v: rf'Check: with ${T(v)}$ classes, Studio A costs ${fa} + {ra}({T(v)}) = {T(fa + ra*v)}$ and Studio B costs ${fb} + {T(rb2)}({T(v)}) = {T(fb + rb2*v)}$ (after the discount); they are not equal.'
    return None

def lin2(code):
    m = re.search(r'\$(\d+)x \+ (\d+)y = (\d+)\$.*(?:If (\d+) (?:small drinks|folders) are bought|If \$x = (\d+)\$)', CUR[code]['promptText'])
    if not m: return None
    a, b, c = int(m.group(1)), int(m.group(2)), int(m.group(3)); xv = int(m.group(4) or m.group(5))
    return lambda v: rf'Check: ${a}({xv}) + {b}({T(v)}) = {T(a*xv + b*v)}$, not ${c}$.'

def mix(code):
    p = CUR[code]['promptText']
    pats = [(r'bought (\d+) items .*?: .*? for \\\$(\d+) each and .*? for \\\$(\d+) each, spending \\\$(\d+)', 'first'),
            (r'sold (\d+) tickets\. Adult tickets cost \\\$(\d+) each and child tickets cost \\\$(\d+) each, and the total revenue was \\\$(\d+)', 'first'),
            (r'sold (\d+) tickets\. Adult tickets cost \\\$(\d+) each and student tickets cost \\\$(\d+) each\. Total sales were \\\$(\d+)', 'first'),
            (r'buys (\d+) laptops and tablets\. Each laptop costs \\\$(\d+) and each tablet costs \\\$(\d+)\. The total cost is \\\$(\d+)', 'first'),
            (r'A jar contains (\d+) coins, all dimes and quarters, worth a total of (\d+) cents', 'q'),
            (r'A farmer has (\d+) animals, all chickens and goats, with a total of (\d+) legs', 'g'),
            (r'A shop sold (\d+) items, all mugs at \\\$(\d+) each and plates at \\\$(\d+) each, for a total of \\\$(\d+)', 'first'),
            (r'A farm has (\d+) chickens and cows\. .* The animals have (\d+) legs', 'cow'),
            (r'A parking lot has (\d+) cars and motorcycles\. .* There are (\d+) wheels', 'moto'),
            (r'contains only nickels and dimes\. It holds (\d+) coins worth (\d+) cents', 'dime'),
            (r'sells notebooks for \\\$(\d+) each and pens for \\\$(\d+) each\. A customer buys (\d+) items and spends \\\$(\d+)', 'nb'),
            (r'mixes almonds that cost \\\$(\d+) per pound with cashews that cost \\\$(\d+) per pound to make (\d+) pounds of a mix that costs \\\$(\d+)', 'nut'),
            (r'sold (\d+) tickets\. Regular tickets cost \\\$(\d+) each\. Student tickets normally cost \\\$(\d+) each, but were sold at a (\d+)% discount\. Total revenue was \\\$(\d+)', 'disc')]
    for pat, kind in pats:
        m = re.search(pat, p)
        if not m: continue
        g = list(map(int, m.groups()))
        if kind == 'first':
            n, p1, p2, tot = g
            return lambda v: rf'Check: ${T(v)}$ at \${p1} and ${T(n - v)}$ at \${p2} total ${T(p1*v + p2*(n-v))}$ dollars, not ${tot}$.'
        if kind == 'q':
            n, tot = g; return lambda v: rf'Check: ${T(v)}$ quarters and ${T(n - v)}$ dimes are worth ${T(25*v + 10*(n-v))}$ cents, not ${tot}$.'
        if kind == 'g':
            n, tot = g; return lambda v: rf'Check: ${T(v)}$ goats and ${T(n - v)}$ chickens have ${T(4*v + 2*(n-v))}$ legs, not ${tot}$.'
        if kind == 'cow':
            n, tot = g; return lambda v: rf'Check: ${T(v)}$ cows and ${T(n - v)}$ chickens have ${T(4*v + 2*(n-v))}$ legs, not ${tot}$.'
        if kind == 'moto':
            n, tot = g; return lambda v: rf'Check: ${T(v)}$ motorcycles and ${T(n - v)}$ cars have ${T(2*v + 4*(n-v))}$ wheels, not ${tot}$.'
        if kind == 'dime':
            n, tot = g; return lambda v: rf'Check: ${T(v)}$ dimes and ${T(n - v)}$ nickels are worth ${T(10*v + 5*(n-v))}$ cents, not ${tot}$.'
        if kind == 'nb':
            p1, p2, n, tot = g; return lambda v: rf'Check: ${T(v)}$ notebooks and ${T(n - v)}$ pens cost ${T(p1*v + p2*(n-v))}$ dollars, not ${tot}$.'
        if kind == 'nut':
            pa, pc, n, pm = g; return lambda v: rf'Check: ${T(v)}$ pounds of cashews and ${T(n - v)}$ pounds of almonds cost ${T(pc*v + pa*(n-v))}$ dollars, but the mix should cost ${pm}({n}) = {pm*n}$ dollars.'
        if kind == 'disc':
            n, pr, ps, d, tot = g; ps2 = Fr(ps * (100 - d), 100)
            return lambda v: rf'Check: ${T(v)}$ student tickets at \${T(ps2)} and ${T(n - v)}$ regular tickets at \${pr} total ${T(ps2*v + pr*(n-v))}$ dollars, not ${tot}$.'
    return None

def other(code):
    p = CUR[code]['promptText']
    m = re.search(r'The charge is (\d+)% after (\d+) hours?? and (\d+)% after (\d+) hours\. After how many hours of streaming will the charge be (\d+)%', p)
    if m:
        c1, t1, c2, t2, tgt = map(int, m.groups()); rt = Fr(c1 - c2, t2 - t1)
        return lambda v: rf'Check: the charge drops ${T(rt)}$ points per hour, so after ${T(v)}$ hours it is ${T(c1 - rt*(v - t1))}\%$, not ${tgt}\%$.'
    m = re.search(r'has (\d+) liters of a (\d+)% acid solution\. How many liters of a (\d+)% acid solution must be added to make a mixture that is (\d+)% acid', p)
    if m:
        V, a, b, t = map(int, m.groups())
        def ck(v):
            acid = a * V / 100 + b * float(v) / 100; tot = V + float(v); pc = 100 * acid / tot
            eq = '=' if abs(pc - round(pc, 1)) < 1e-9 else r'\approx'
            return rf'Check: adding ${T(v)}$ liters gives $\frac{{{acid:g}}}{{{tot:g}}} {eq} {pc:.1f}\%$ acid, not ${t}\%$.'
        return ck
    m = re.search(r'A blend of (\d+) liters is made by mixing a (\d+)% juice drink with a (\d+)% juice drink\. The blend is (\d+)% juice', p)
    if m:
        V, a, b, t = map(int, m.groups())
        return lambda v: rf'Check: ${T(v)}$ liters of ${b}\%$ and ${T(V - v)}$ liters of ${a}\%$ give $\frac{{{float(Fr(b*v + a*(V-v), 100)):g}}}{{{V}}} = {float(Fr(b*v + a*(V-v), V)):.3g}\%$ juice, not ${t}\%$.'
    m = re.search(r'mixes a (\d+)% saline solution with a (\d+)% saline solution to make (\d+) liters of a (\d+)% solution', p)
    if m:
        a, b, V, t = map(int, m.groups())
        return lambda v: rf'Check: ${T(v)}$ liters of ${b}\%$ and ${T(V - v)}$ liters of ${a}\%$ give a ${float(Fr(b*v + a*(V-v), V)):.3g}\%$ solution, not ${t}\%$.'
    m = re.search(r'Machine A produces (\d+) widgets per hour, and Machine B produces (\d+) widgets per hour\. Machine A starts and runs for (\d+) hours .* total of (\d+) widgets', p)
    if m:
        a, b, h, tot = map(int, m.groups())
        return lambda v: rf'Check: if Machine B runs ${T(v)}$ hours, the total is ${a}({T(v + h)}) + {b}({T(v)}) = {T(a*(v+h) + b*v)}$, not ${tot}$.'
    m = re.search(r'combined total of (\d+) baseball cards\. One friend has (\d+) more', p)
    if m:
        n, d = map(int, m.groups())
        return lambda v: rf'Check: if one friend has ${T(v)}$, the other has ${T(v - d)}$, and ${T(v)} + {T(v - d)} = {T(2*v - d)}$, not ${n}$.'
    m = re.search(r'one at (\d+) miles per hour and the other at (\d+) miles per hour\. After how many hours will they be (\d+) miles apart', p)
    if m:
        a, b, D = map(int, m.groups())
        return lambda v: rf'Check: moving apart at ${a} + {b} = {a+b}$ miles per hour, after ${T(v)}$ hours they are ${T((a+b)*v)}$ miles apart, not ${D}$.'
    return None

import json, os
ISS = json.load(open(os.path.join(HERE, 'issues.json')))
for code, v in ISS.items():
    if not code.startswith('M'): continue
    if not any(i['cat'] == 'distractor' and 'non-integer' in i['problem'] for i in v): continue
    if not any(isfrac(CUR[code]['choice' + L]) for L in 'ABCD' if L != CUR[code]['correctChoice']): continue
    for f in (fee, plans, lin2, mix, other):
        ck = f(code)
        if ck:
            replace_fracs(code, ck); break

fix(CUR, P, 'M-NF-205', {'A': ('6', r'After $6$ years the exponent is $\frac{6}{3} = 2$, so the mass has been halved twice (cut to one quarter). Halving once needs $\frac{t}{3} = 1$.')}, W)
fix(CUR, P, 'M-RRP-003', {'A': ('3', r'$3$ cups is half of $6$, but $8$ pancakes is $\frac{2}{3}$ of $12$, not half. Use $\frac{6}{12} = \frac{x}{8}$.')}, W)
fix(CUR, P, 'M-LAT-083', {'A': ('4', r'A $4$-sided regular polygon (a square) has $90^\circ$ angles. Use the exterior angle, $180 - 108 = 72$: $\frac{360}{72} = 5$ sides.'),
                          'C': (None, r'A regular hexagon has interior angles of $120^\circ$, not $108^\circ$. The exterior angle is $72^\circ$, so $\frac{360}{72} = 5$ sides.')}, W)
fix(CUR, P, 'M-PRB-031', {'C': (None, r'$\frac{13}{23}$ is not the green count over the total. There are $12$ green marbles out of $4 + 7 + 12 = 23$.'),
                          'D': (r'\frac{4}{23}', r'$\frac{4}{23}$ is the probability of blue. Green has $12$ marbles: $\frac{12}{23}$.')}, W)
fix(CUR, P, 'M-PRB-045', {'D': (r'\frac{2}{5}', r'$\frac{2}{5}$ compares walkers to non-walkers (a ratio of $2$ to $5$). The probability of not walking is $1 - \frac{2}{7} = \frac{5}{7}$.')}, W)
fix(CUR, P, 'M-PRB-050', {'D': (r'\frac{3}{7}', r'$\frac{3}{7}$ compares the event to its complement. The probability of the complement is $1 - \frac{3}{10} = \frac{7}{10}$.')}, W)
fix(CUR, P, 'M-RRP-057', {'B': (None, r'$3$ hours would mean a combined rate of $\frac{1}{3}$ job per hour, but $\frac{1}{5} + \frac{1}{20} = \frac{1}{4}$, so it takes $4$ hours.')}, W)
