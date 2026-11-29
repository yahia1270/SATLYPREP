"""Independent check of the hard-tier items added in v5 (recomputed from prompt text)."""
import re, sys, math, statistics
from fractions import Fraction as F
import pandas as pd
import sympy as sp
sys.path.insert(0, '.')
from tex import P

old = set(pd.read_csv(sys.argv[2], dtype=str, keep_default_na=False, encoding='utf-8-sig').code)
d = pd.read_csv(sys.argv[1], dtype=str, keep_default_na=False, encoding='utf-8-sig')
d = d[~d.code.isin(old)]


def nums(t): return [F(v) for v in re.findall(r'-?\d+(?:\.\d+)?', re.sub(r'\$\$.*?\$\$', '', t, flags=re.S).replace('{,}', ''))]


def val(s):
    s = s.strip().strip('$').replace('{,}', '')
    m = re.fullmatch(r'(-?)\\frac\{(\d+)\}\{(\d+)\}', s)
    if m: return F(int(m.group(2)), int(m.group(3))) * (-1 if m.group(1) else 1)
    try: return F(s)
    except Exception: return None


def one(r, pred):
    hits = [X for X in 'ABCD' if pred(r['choice' + X])]
    return hits == [r.correctChoice]


ok = 0; bad = []
for _, r in d.iterrows():
    p = r.promptText; n = nums(p); res = None
    if 'alternate interior angles' in p: e = 180 - n[-2] - n[-1] if False else 180 - F(re.search(r'PAB\$ measures \$(\d+)', p).group(1)) - F(re.search(r'ACB\$ is \$(\d+)', p).group(1)); res = one(r, lambda c: val(c) == e)
    elif 'parallel to $\\overline{BC}$' in p:
        AD, DB, DE = [F(x) for x in re.findall(r'= (\d+)', p)][:3]; e = DE * (AD + DB) / AD; res = one(r, lambda c: val(c) == e)
    elif 'angle $ACD$' in p: e = 2 * F(re.search(r'ACD\$ is \$(\d+)', p).group(1)) - 180; res = one(r, lambda c: val(c) == e)
    elif 'Each interior angle of a regular polygon measures' in p:
        x = val(re.search(r'measures \$([^$]+)\^\\circ\$', p).group(1)); e = 360 / (180 - x); res = one(r, lambda c: val(c) == e)
    elif 'times the measure of each exterior angle' in p: k = n[0]; e = 2 * (k + 1); res = one(r, lambda c: val(c) == e)
    elif 'Triangles $PQR$ and $STU$ are similar' in p:
        A1, A2, PQ = n[0], n[1], n[2]; e = PQ * F(math.isqrt((A2 / A1).numerator), math.isqrt((A2 / A1).denominator)); res = one(r, lambda c: val(c) == e)
    elif 'three angles of a triangle are' in p:
        x = sp.symbols('x'); ex = [P(t) for t in re.findall(r'\$\(([^)]*)\)\^\\circ\$', p)]; xs = sp.solve(sum(ex) - 180, x)[0]
        e = max(sp.nsimplify(t.subs(x, xs)) for t in ex); res = one(r, lambda c: val(c) is not None and val(c) == F(str(e)))
    elif 'Two independent random samples' in p:
        p1, e1, p2, e2 = n[0], n[1], n[2], n[3]
        overlap = not (p2 + e2 < p1 - e1 or p1 + e1 < p2 - e2)
        res = ('do not provide convincing evidence' in r['choice' + r.correctChoice]) == overlap and ('do not provide' in r['choice' + r.correctChoice] or 'provide evidence' in r['choice' + r.correctChoice])
    elif 'plausible range for the number' in p:
        N, pc, e_ = n[0], n[1], n[2]; lo, hi = N * (pc - e_) / 100, N * (pc + e_) / 100
        res = one(r, lambda c: [F(v.replace('{,}', '')) for v in re.findall(r'\$([\d{},]+)\$', c)] == [lo, hi])
    elif 'NOT a plausible value' in p:
        m_, e_ = n[0], n[1]; res = one(r, lambda c: not (m_ - e_ <= val(c) <= m_ + e_))
    elif 'margin of error about $\\frac{1}' in p:
        f = int(re.search(r'\\frac\{1\}\{(\d+)\}', p).group(1)); res = r['choice' + r.correctChoice] == f"${f * f}$ times as large"
    elif 'When one of the numbers is removed' in p:
        nn, m1, m2 = n[0], n[1], n[3]; e = nn * m1 - (nn - 1) * m2; res = one(r, lambda c: val(c) == e)
    elif 'members combined' in p:
        n1, m1, n2, m2 = n[0], n[1], n[2], n[3]; e = (n1 * m1 + n2 * m2) / (n1 + n2); res = one(r, lambda c: val(c) == e)
    elif 'frequency table summarizes a data set' in p:
        rows = re.search(r'\\begin\{array\}\{[^}]*\}(.*?)\\end\{array\}', p, re.S).group(1).replace('\\hline', '').split('\\\\')[1:]
        data = [int(a) for row in rows if row.strip() for a, f in [row.split('&')] for _ in range(int(f))]
        e = F(statistics.median(data)); res = one(r, lambda c: val(c) == e)
    elif 'standard deviation of the new data set' in p:
        m_, s_ = n[0], n[1]
        if 'multiplied by' in p: k, c_ = n[2], n[3]; want = f"Mean ${k * m_ + c_}$, standard deviation ${k * s_}$"
        else: c_ = n[2]; want = f"Mean ${m_ + c_}$, standard deviation ${s_}$"
        res = r['choice' + r.correctChoice] == want.replace('/1', '')
    elif 'modeled exactly by an exponential function' in p:
        row = re.search(r'\\text\{y\} & (.*?) \\\\', p).group(1).split('&'); ys = [F(t.strip().replace('{,}', '')) for t in row]
        def fits(c):
            m = re.fullmatch(r'\$y = (\d+)\(([\d.]+)\)\^x\$', c)
            return bool(m) and all(F(m.group(1)) * F(m.group(2)) ** i == ys[i] for i in range(len(ys)))
        res = one(r, fits)
    elif 'greatest absolute value' in p:
        mm, bb = re.search(r'y = ([\d.]+)x \+ (\d+)', p).groups(); mm, bb = F(mm), F(bb)
        pts = {X: tuple(F(v) for v in re.findall(r'-?[\d.]+', r['choice' + X])) for X in 'ABCD'}
        best = max(pts, key=lambda X: abs(pts[X][1] - (mm * pts[X][0] + bb))); res = best == r.correctChoice
    elif 'two predicted values be equal' in p:
        m1, b1, m2, b2 = [F(v) for v in re.findall(r'y = (\d+)x \+ (\d+)', p)[0] + re.findall(r'y = (\d+)x \+ (\d+)', p)[1]]; e = (b2 - b1) / (m1 - m2); res = one(r, lambda c: val(c) == e)
    elif 'best interpretation of' in p and 'exponential model' in p:
        g = F(re.search(r'\(([\d.]+)\)\^t', p).group(1)); res = f"${int(g * 100)}\\%$ of the previous" in r['choice' + r.correctChoice]
    if res is None: bad.append((r.code, 'UNCHECKED'))
    elif res: ok += 1
    else: bad.append((r.code, 'WRONG'))
print('new hard items', len(d), 'verified', ok, 'problems', len(bad), bad[:10])
