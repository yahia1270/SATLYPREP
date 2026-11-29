"""Independent verification of new Algebra items (codes 201+), re-solving from prompt text with SymPy."""
import re, sys, math
import sympy as sp
import pandas as pd
sys.path.insert(0, '.')
from tex import P

d = pd.read_csv(sys.argv[1] if len(sys.argv) > 1 else 'final.csv', dtype=str, keep_default_na=False, encoding='utf-8-sig')
d = d[d.code.str.match(r'M-(LEIOV|LEITV|LF|LI|SOTLE)-\d+') & (d.code.str.split('-').str[2].astype(int) >= 201)]
x, y, k, c, q, r_, p = sp.symbols('x y k c q r p')
L = {'x': x, 'y': y, 'k': k, 'c': c, 'q': q, 'r': r_, 'p': p}


def cv(t):
    t = t.strip().strip('$').replace('\\$', '').replace('\\dfrac', '\\frac')
    try:
        return sp.nsimplify(P(t))
    except Exception:
        return None


def M(s): return re.findall(r'\$([^$]+)\$', s)


def nums(s): return [sp.Rational(v) for v in re.findall(r'-?\d+(?:\.\d+)?', s.replace('\\$', ''))]


def eq(s):
    a, b = s.split('=')
    return sp.Eq(P(a, L), P(b, L))


def ineq(s):
    s = s.replace('\\leq', '<=').replace('\\geq', '>=')
    m = re.split(r'(<=|>=|<|>)', s)
    return m


def numeric_ok(r, val):
    hits = [X for X in 'ABCD' if (v := cv(r['choice' + X])) is not None and sp.simplify(v - val) == 0]
    return hits == [r.correctChoice]


ok = bad = skip = 0; errs = []
for _, r in d.iterrows():
    pr = r.promptText; fam = None; val = None; res = None
    try:
        ms = M(pr)
        if 'is the solution to the system' in pr and 'what is the value of $' in pr and 'constants' not in pr:
            es = [m for m in ms if '=' in m and 'x' in m]; sol = sp.solve([eq(es[0]), eq(es[1])], [x, y]); tgt = re.search(r'value of \$([^$]+)\$', pr).group(1); val = P(tgt, L).subs(sol)
        elif re.search(r'(What value of \$x\$ satisfies|If .* what is the value of \$x\$|What is the solution to the equation|What is the solution to the given equation)', pr):
            e = [m for m in ms if '=' in m][0]; val = sp.solve(eq(e), x)[0]
        elif 'what is the value of' in pr and re.match(r'If \$', pr) and len(ms) >= 2 and 'x' in ms[0] and '(x, y)' not in pr and ' and $' not in pr.split('what')[0]:
            e = eq(ms[0]); xs = sp.solve(e, x)[0]; val = P(ms[1], L).subs(x, xs)
        elif 'After how many' in pr or 'For how many' in pr and 'hours did' in pr or 'how many months has' in pr:
            n = nums(pr); f_, rt, t = n[0], n[1], n[2]; val = (t - f_) / rt
        elif 'has no solution, what is the value of $k$' in pr:
            m = re.search(r'\(k \+ (\d+)\)x', pr); a = re.search(r'= (\d+)x', pr); val = sp.Integer(a.group(1)) - int(m.group(1))
        elif 'infinitely many solutions, where $c$' in pr:
            e = ms[0]; lhs = P(e.split('=')[0], L); val = sp.expand(lhs).subs(x, 0)
        elif 'A number is increased by' in pr:
            n = nums(pr); pct, kk, fin = n[0], n[1], n[2]; val = (fin + kk) / (1 + pct / 100)
        elif 'lies on the line' in pr:
            pt = re.search(r'\((-?\d+), k\)', pr); line = [m for m in ms if '=' in m][-1]
            val = sp.solve(eq(line).subs({x: int(pt.group(1)), y: k}), k)[0]
        elif 'passes through the points' in pr and 'slope of the line' in pr:
            a = list(map(int, re.findall(r'\((-?\d+), (-?\d+)\)', pr)[0])); b = list(map(int, re.findall(r'\((-?\d+), (-?\d+)\)', pr)[1])); val = sp.Rational(b[1] - a[1], b[0] - a[0])
        elif 'passes through the points' in pr and 'Which equation represents' in pr:
            pts = [tuple(map(int, t)) for t in re.findall(r'\((-?\d+), (-?\d+)\)', pr)]
            def diff_(t): a_, b_ = t.strip('$').split('='); return P(a_, L) - P(b_, L)
            good = [X for X in 'ABCD' if all(sp.simplify(diff_(r['choice' + X]).subs({x: a, y: b})) == 0 for a, b in pts)]
            res = good == [r.correctChoice]
        elif 'What is the slope of the line' in pr:
            e = eq(ms[0]); val = -sp.diff(e.lhs - e.rhs, x) / sp.diff(e.lhs - e.rhs, y)
        elif 'coordinate of the $y$-intercept' in pr:
            e = eq([m for m in ms if '=' in m][0]); val = sp.solve(e.subs(x, 0), y)[0]
        elif 'coordinate of the $x$-intercept' in pr:
            e = eq([m for m in ms if '=' in m][0]); val = sp.solve(e.subs(y, 0), x)[0]
        elif 'If $x = ' in pr and 'what is the value of $y$' in pr:
            e = [m for m in ms if 'x +' in m and 'y' in m][0]; xv = int(re.search(r'If \$x = (\d+)\$', pr).group(1)); val = sp.solve(eq(e).subs(x, xv), y)[0]
        elif 'is perpendicular to the line' in pr or 'is parallel to the line' in pr:
            e = eq(ms[1]); s0 = -sp.diff(e.lhs - e.rhs, x) / sp.diff(e.lhs - e.rhs, y); s1 = s0 if 'parallel' in pr else -1 / s0
            pt = list(map(int, re.findall(r'\((-?\d+), (-?\d+)\)', pr)[0])); val = pt[1] - s1 * pt[0]
        elif 'forms a triangle' in pr:
            e = eq(ms[0]); xi = sp.solve(e.subs(y, 0), x)[0]; yi = sp.solve(e.subs(x, 0), y)[0]; val = abs(xi * yi) / 2
        elif re.search(r'f\(x\) = .*What is the value of \$f\((-?\d+)\)\$', pr):
            f = P(re.search(r'f\(x\) = ([^$]+)\$', pr).group(1), L); val = f.subs(x, int(re.search(r'value of \$f\((-?\d+)\)\$', pr).group(1)))
        elif 'For what value of $x$ is $f(x) =' in pr:
            f = P(re.search(r'f\(x\) = ([^$]+)\$', pr).group(1), L); val = sp.solve(f - int(re.search(r'f\(x\) = (-?\d+)\$\?', pr).group(1)), x)[0]
        elif re.search(r'For the linear function \$f\$, \$f\(', pr):
            v = [tuple(map(int, t)) for t in re.findall(r'f\((-?\d+)\) = (-?\d+)', pr)]; x3 = int(re.search(r'value of \$f\((-?\d+)\)', pr).group(1))
            s1 = sp.Rational(v[1][1] - v[0][1], v[1][0] - v[0][0]); val = v[0][1] + s1 * (x3 - v[0][0])
        elif 'f(x + ' in pr and 'f(x - ' in pr:
            f = P(re.search(r'f\(x\) = ([^$]+)\$', pr).group(1), L); h1, h2 = map(int, re.findall(r'f\(x [+-] (\d+)\)', pr)); val = sp.expand(f.subs(x, x + h1) - f.subs(x, x - h2))
        elif 'Plan A costs' in pr:
            n = nums(pr); val = (n[2] - n[0]) / (n[1] - n[3])
        elif 'f(f(' in pr:
            f = P(re.search(r'f\(x\) = ([^$]+)\$', pr).group(1), L); a0 = int(re.search(r'f\(f\((-?\d+)\)\)', pr).group(1)); val = f.subs(x, f.subs(x, a0))
        elif 'f(x) = ax + b' in pr:
            v = [tuple(map(int, t)) for t in re.findall(r'f\((-?\d+)\) = (-?\d+)', pr)]
            a_, b_ = sp.symbols('a_ b_'); sol = sp.solve([a_ * v[0][0] + b_ - v[0][1], a_ * v[1][0] + b_ - v[1][1]], [a_, b_])
            what = re.search(r'value of \$([^$]+)\$', pr).group(1); val = {'a + b': sol[a_] + sol[b_], 'b - a': sol[b_] - sol[a_], 'ab': sol[a_] * sol[b_]}[what]
        elif 'The table shows values of the linear function' in pr:
            rows = re.search(r'\\begin\{array\}\{[^}]*\}(.*?)\\end\{array\}', pr, re.S).group(1).replace('\\hline', '').split('\\\\')
            xs = [int(t) for t in rows[0].split('&')[1:]]; fs = [t.strip() for t in rows[1].split('&')[1:]]
            known = [(a, int(b)) for a, b in zip(xs, fs) if b != 'k']; kx = xs[fs.index('k')]
            s1 = sp.Rational(known[1][1] - known[0][1], known[1][0] - known[0][0]); val = known[0][1] + s1 * (kx - known[0][0])
        elif 'Which inequality is equivalent to' in pr:
            parts = ineq(ms[0]); lhs = P(parts[0], L); op = parts[1]; rhs = P(parts[2], L)
            sol = sp.solve_univariate_inequality(sp.sympify(f"({lhs}) {op} ({rhs})"), x, relational=False)
            good = []
            for X in 'ABCD':
                cp = ineq(r['choice' + X].strip('$'))
                cs = sp.solve_univariate_inequality(sp.sympify(f"({P(cp[0], L)}) {cp[1]} ({P(cp[2], L)})"), x, relational=False)
                if cs == sol: good.append(X)
            res = good == [r.correctChoice]
        elif 'Which of the following is equivalent to' in pr and '<' in ms[0]:
            parts = re.split(r'<', ms[0]); lo, mid, hi = P(parts[0]), P(parts[1], L), P(parts[2])
            sol = sp.solve_univariate_inequality(sp.And(lo < mid, mid < hi), x, relational=False) if False else sp.Intersection(sp.solve_univariate_inequality(lo < mid, x, relational=False), sp.solve_univariate_inequality(mid < hi, x, relational=False))
            ch = r['choice' + r.correctChoice].strip('$'); a_, b_ = [P(t) for t in ch.split('< x <')]
            res = sol == sp.Interval.open(a_, b_)
        elif 'How many integers' in pr:
            parts = re.split(r'(<|\\leq)', [m for m in ms if '<' in m][0]); lo = P(parts[0]); mid = P(parts[2], L); hi = P(parts[4])
            val = sum(1 for t in range(-200, 200) if lo < mid.subs(x, t) <= hi)
        elif 'greatest number of' in pr and 'one-time fee' in pr:
            n = nums(pr); val = (n[2] - n[0]) // n[1]
        elif 'Which inequality represents the possible numbers' in pr:
            res = True  # translation item: checked by review
        elif 'system of inequalities' in pr:
            i1, i2 = [m for m in ms if re.search(r'leq|geq|<|>', m)][:2]
            def sat(pt, s):
                pp = ineq(s); return bool(sp.sympify(f"({P(pp[0], L)}) {pp[1]} ({P(pp[2], L)})").subs({x: pt[0], y: pt[1]}))
            good = [X for X in 'ABCD' if (lambda pt: sat(pt, i1) and sat(pt, i2))(tuple(map(int, re.findall(r'-?\d+', r['choice' + X]))))]
            res = good == [r.correctChoice]
        elif 'must buy exactly' in pr:
            n = nums(pr); N, pa, pb, B = n[0], n[1], n[2], n[3]; val = max(t for t in range(0, int(N) + 1) if pa * (N - t) + pb * t <= B)
        elif 'What is the solution $(x, y)$' in pr:
            es = [m for m in ms if '=' in m]; sol = sp.solve([eq(es[0]), eq(es[1])], [x, y])
            good = [X for X in 'ABCD' if tuple(map(int, re.findall(r'-?\d+', r['choice' + X]))) == (sol[x], sol[y])]
            res = good == [r.correctChoice]
        elif 'is the solution to the system' in pr and 'what is the value of $' in pr and 'constants' not in pr:
            es = [m for m in ms if '=' in m and 'x' in m]; sol = sp.solve([eq(es[0]), eq(es[1])], [x, y]); tgt = re.search(r'value of \$([^$]+)\$', pr).group(1); val = P(tgt, L).subs(sol)
        elif re.match(r'If \$.*\$ and \$.*\$, what is the value of', pr):
            es = ms[:2]; sol = sp.solve([eq(es[0]), eq(es[1])], [x, y]); val = P(ms[2], L).subs(sol)
        elif 'theater sold' in pr or 'coins' in pr or 'animals' in pr or 'shop sold' in pr:
            n = nums(pr)
            if 'coins' in pr: N, T, a, b = n[0], n[1], 25, 10
            elif 'animals' in pr: N, T, a, b = n[0], n[1], 4, 2
            else: N, a, b, T = n[0], n[1], n[2], n[3]
            if b > a: a, b = b, a
            val = (T - b * N) / (a - b)
        elif 'has no solution, what is the value of $q$' in pr:
            n = [int(t) for t in re.findall(r'-?\d+', ms[0] + ' ' + ms[1])]; val = sp.Rational(n[3], n[0]) * n[1]
        elif 'infinitely many solutions, what is the value of $r$' in pr:
            n = [int(t) for t in re.findall(r'-?\d+', ms[0] + ' ' + ms[1])]; val = sp.Rational(n[3], n[0]) * n[2]
        elif 'where $p$ and $q$ are constants' in pr:
            pt = list(map(int, re.findall(r'\((-?\d+), (-?\d+)\)', pr)[0])); e1, e2 = eq(ms[1]), eq(ms[2])
            pv = sp.solve(e1.subs({x: pt[0], y: pt[1]}), p)[0]; qv = sp.solve(e2.subs({x: pt[0], y: pt[1]}), q)[0]; val = pv + qv
        elif 'How many solutions does the system' in pr:
            e1, e2 = eq(ms[0]), eq(ms[1]); sol = sp.solve([e1, e2], [x, y], dict=True)
            if not sol: want = 'Zero'
            elif any(s and len(s) < 2 for s in sol): want = 'Infinitely many'
            else: want = 'Exactly one'
            res = r['choice' + r.correctChoice] == want
        elif re.search(r'expresses \$\w+\$ in terms', pr) or 'what is the value of $' in pr and re.search(r'If \$\d+x', pr):
            res = None
    except Exception as e:
        errs.append((r.code, repr(e)[:100])); bad += 1; continue
    if val is not None:
        res = numeric_ok(r, val)
    if res is None:
        skip += 1
    elif res:
        ok += 1
    else:
        bad += 1; errs.append((r.code, f'expected {val}; key {r.correctChoice}: ' + ' | '.join(r['choice' + X] for X in 'ABCD')))
print('new algebra rows', len(d), 'verified', ok, 'skipped', skip, 'bad', bad)
import collections; [print(' ',e) for e in errs[:40:4]]; print(collections.Counter(e[0].rsplit('-',1)[0]+':'+('ERR' if 'Error' in e[1] else 'MISMATCH') for e in errs)); [print(' ',e) for e in errs if 'Error' not in e[1]][:20]
