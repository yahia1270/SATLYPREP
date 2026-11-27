# Batch 02: generator artifacts, typos and formatting. Regex rules run over the WHOLE bank
# (not only flagged items) so every instance of a pattern is fixed; hand fixes follow.
import re
P = {}
MATH_FIELDS = ['promptText', 'choiceA', 'choiceB', 'choiceC', 'choiceD', 'explanation', 'hintA', 'hintB', 'hintC', 'hintD']

def in_math(s, fn):
    # apply fn only inside $...$ segments (respecting \$)
    out, i, parts = [], 0, re.split(r'((?<!\\)\$[^$]*?(?<!\\)\$)', s)
    return ''.join(fn(p) if (p.startswith('$') and p.endswith('$') and len(p) > 1) else p for p in parts)

def coef1(seg):
    seg = re.sub(r'(?<![\d.}\\a-zA-Z])1([a-z])(?![a-z])', r'\1', seg)   # 1k -> k, 1mx -> mx
    seg = re.sub(r'(?<![\d.}])1\\pi', r'\\pi', seg)
    seg = re.sub(r'\((x|y)\)\^2', r'\1^2', seg)                       # (x)^2 -> x^2
    seg = re.sub(r'([a-z]\^2) = \1(?![\w^{])', r'\1', seg)              # x^2 = x^2 -> x^2
    return seg

rules = [
    (r'Subtract \$-(\d+(?:\.\d+)?)\$ from both sides', r'Add $\1$ to both sides'),
    (r'Subtract \$-(\d+(?:\.\d+)?)\$ from all (three )?parts', r'Add $\1$ to all \2parts'),
    (r'Subtract \$-(\d+(?:\.\d+)?)\$( to both sides)?:', r'Add $\1$ to both sides:'),
    (r'Subtract \$-(\d+(?:\.\d+)?)\$', r'Add $\1$'),
    (r'Add \$(\d+(?:\.\d+)?)\$ from both sides', r'Add $\1$ to both sides'),
    (r'Add \$(\d+(?:\.\d+)?)\$ from all', r'Add $\1$ to all'),
    (r' ?Divide by \$1\$: \$[a-z] = [^$]+\$\.', ''),
    (r'Working through this problem: ', ''),
    (r'(Combine like terms: \$([a-z]) = ([^$]+)\$\.) Divide: \$\2 = \3\$\.', r'\1'),
    (r'\ba area\b', 'an area'),
    (r'a\.m\.\.', 'a.m.'),
    (r'p\.m\.\.', 'p.m.'),
]
for code, r in CUR.items():
    if r['subjectSlug'] != 'math' and 'a.m..' not in r['promptText'] + r['explanation']:
        continue
    d = {}
    for f in MATH_FIELDS:
        v = r[f]
        for a, b in rules:
            v = re.sub(a, b, v)
        if r['subjectSlug'] == 'math':
            v = in_math(v, coef1)
        if v != r[f]:
            d[f] = v
    if d:
        d['_why'] = 'Generator artifact cleanup ("Subtract -n" -> "Add n", "Divide by 1", coefficient 1, "(x)^2", boilerplate opener, typos).'
        P[code] = d

# ---- hand fixes where the artifact also broke the math ----
P['M-SPR-148'] = dict(promptText=r"If $0.8x-0.6=0.7x$, what is the value of $x$?",
    explanation=r"Subtract $0.7x$ from both sides: $0.1x-0.6=0$. Add $0.6$ to both sides: $0.1x=0.6$. Divide by $0.1$: $x=6$.",
    _why='Stem had "+0" and explanation had "0.x" (generator artifacts).')
P['M-SPR-439'] = dict(promptText=r"What is the positive solution to $x^2=9$?",
    explanation=r"Take the square root of both sides: $x=3$ or $x=-3$. (Equivalently, $x^2-9=0$ factors as $(x+3)(x-3)=0$.) The positive solution is $3$.",
    difficulty='easy',
    _why='Stem had "0x" and the explanation rearranged to the wrong equation (x^2+9=0).')
P['M-SPR-449'] = dict(promptText=r"The graph of $y=x^2+4x$ crosses the $x$-axis at two points. What is the greater $x$-coordinate of those points?",
    explanation=r"Set $y=0$ and factor out $x$: $x(x+4)=0$, so $x=0$ or $x=-4$. The greater value is $0$.",
    _why='Stem had "+0" and the explanation had "(x-(-4))(x-0)" (generator artifacts).')
P['M-SPR-879'] = dict(promptText=r"An arc of a circle with radius $15$ has length $\pi$. What is the measure of the central angle, in degrees?",
    explanation=r"Arc length $=\frac{\theta}{360}\cdot 2\pi r$. Substitute: $\pi=\frac{\theta}{360}\cdot 2\pi(15)=\frac{\theta}{360}\cdot 30\pi$. Divide both sides by $30\pi$: $\frac{\theta}{360}=\frac{1}{30}$, so $\theta=12^\circ$.",
    _why='Stem had "1\\pi" and the explanation jumped from 360 to 180 without justification.')
for code in ['M2026PM-M1-006', 'M2026PM-M1-016', 'M2026PM-M2-021']:
    pr = CUR[code]['promptText']
    m = re.match(r'(\$[^$]+\$)\s*\n?\s*(\$[^$]+\$)\s*\n*\s*(.*)', pr, re.S)
    if m:
        P[code] = dict(promptText=f"{m.group(1)}\n\n{m.group(2)}\n\n{m.group(3).strip()}",
            _why='The two equations ran together on one line; each now has its own paragraph so the system displays as two lines.')
