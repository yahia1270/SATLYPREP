"""Independent re-derivation of answers for PSDA and Geometry items, from the prompt text alone."""
import re, sys, math, statistics
from fractions import Fraction as F
import pandas as pd

d = pd.read_csv(sys.argv[1] if len(sys.argv) > 1 else 'final.csv', dtype=str, keep_default_na=False, encoding='utf-8-sig')
PI = F(-999999)  # marker


def val(s):
    s = s.strip().strip('$').replace('\\$', '').replace('{,}', '').replace(',', '').replace('\\%', '').replace('^\\circ', '').replace('\\dfrac', '\\frac').strip()
    has_pi = '\\pi' in s
    s = s.replace('\\pi', '')
    m = re.fullmatch(r'(-?)\\frac\{(-?\d*)\}\{(\d+)\}', s)
    if m:
        num = m.group(2) or '1'
        v = F(int(num), int(m.group(3))) * (-1 if m.group(1) else 1)
    elif s in ('', '-'):
        v = F(1 if s == '' else -1)
    else:
        try:
            v = F(s)
        except Exception:
            return None
    return (v, has_pi)


def nums(t):
    t = t.replace('{,}', '')
    return [F(x) for x in re.findall(r'-?\d+(?:\.\d+)?', t)]


def check(r, expect, pi=False):
    hits = [X for X in 'ABCD' if val(r['choice' + X]) == (F(expect), pi)]
    return hits == [r.correctChoice]


def table_cells(p):
    m = re.search(r'\\begin\{array\}\{[^}]*\}(.*?)\\end\{array\}', p, re.S)
    rows = [x.strip() for x in m.group(1).replace('\\hline', '').split('\\\\') if x.strip()]
    return [[c.strip() for c in row.split('&')] for row in rows]


res = {'ok': 0, 'bad': [], 'skip': 0}
for _, r in d.iterrows():
    c = r.code; p = r.promptText; n = nums(re.sub(r'\$\$.*?\$\$', '', p, flags=re.S))
    pre = c.split('-')[1]
    if r.difficulty == 'hard' and pre in ('OVD', 'TVD', 'LAT', 'INF'):
        res['skip'] += 1; continue  # hard-tier items: checked by verify_hard.py
    exp = None; pi = False
    try:
        if pre == 'PRB' and 'table' in p:
            cells = table_cells(p); hdr = cells[0]; body = cells[1:3]
            g = re.findall(r'"([^"]+)"', p)
            rowname = {rr[0].replace('\\text{', '').rstrip('}'): rr for rr in body}
            col = {h.replace('\\text{', '').rstrip('}'): i for i, h in enumerate(hdr)}
            T = sum(int(rr[1]) + int(rr[2]) for rr in body)
            if 'Given that the person is in the group' in p:
                rr = rowname[g[0]]; exp = F(int(rr[col[g[1]]]), int(rr[1]) + int(rr[2]))
            elif 'Given that the person answered' in p:
                ci = col[g[0]]; rr = rowname[g[1]]; exp = F(int(rr[ci]), sum(int(x[ci]) for x in body))
            else:
                rr = rowname[g[0]]; exp = F(int(rr[col[g[1]]]), T)
        elif pre == 'PRB' and 'bag contains' in p:
            cols = re.findall(r'\$(\d+)\$ (\w+) marbles', p); want = re.search(r'it is (\w+)\?', p).group(1)
            exp = F(dict((b, int(a)) for a, b in cols)[want], sum(int(a) for a, _ in cols))
        elif pre == 'PRB' and 'Out of' in p:
            exp = n[0] * n[1]
        elif pre == 'PRB' and 'probability that' in p and 'What is the probability' in p:
            exp = 1 - val(re.search(r'is \$(\\frac\{\d+\}\{\d+\})\$', p).group(1))[0]
        elif pre == 'PCT':
            if re.match(r'What is \$\d+\\%\$ of', p): exp = n[0] * n[1] / 100
            elif 'is what percent of' in p: exp = n[0] / n[1] * 100
            elif 'changed from' in p: exp = abs(n[1] - n[0]) / n[0] * 100
            elif 'off its original price' in p: exp = n[1] / (1 - n[0] / 100)
            elif 'The price was then' in p: exp = n[0] * (1 + (n[1] if 'increased' in p else -n[1]) / 100)
            elif re.match(r'If \$\d+\\%\$ of \$x\$', p): exp = n[1] * n[2] / n[0]
        elif pre == 'OVD':
            if 'What is the mean of the list' in p:
                xs = n[1:]; exp = F(sum(xs), len(xs))
            elif 'What is the median' in p:
                xs = n; exp = F(statistics.median(xs))
            elif 'remaining number' in p:
                exp = n[0] * n[1] - sum(n[3:])
            elif 'A new value of' in p:
                exp = (n[0] * n[1] + n[2]) / (n[0] + 1)
            elif 'frequency table' in p:
                cells = table_cells(p)[1:]; exp = F(sum(int(a) * int(b) for a, b in cells), sum(int(b) for a, b in cells))
        elif pre == 'TVD':
            m = re.search(r'y = (-?[\d.]+)x \+ (\d+)', p.replace('- ', '-'))
            if m and 'predicted value of $y$ when' in p:
                x0 = F(re.search(r'when \$x = (\d+)\$', p).group(1)); exp = F(m.group(1)) * x0 + F(m.group(2))
            elif m and 'residual' in p:
                pt = re.search(r'\$\((\d+), (-?\d+)\)\$', p); exp = F(pt.group(2)) - (F(m.group(1)) * F(pt.group(1)) + F(m.group(2)))
        elif pre == 'INF' and 'best estimate' in p:
            exp = n[2] * n[1] / n[0] if False else F(n[2]) * F(n[1]) / F(n[0])
        elif pre == 'RRP':
            if 'recipe uses' in p: exp = n[0] * n[2] / n[1]
            elif 'At this rate, how many' in p: exp = n[0] / n[1] * n[2]
            elif 'On a map' in p:
                vals = [val(x)[0] for x in re.findall(r'\$([^$]+)\$', p)]; exp = vals[1] / vals[0] * vals[2]
            elif 'kilometers per hour' in p: exp = n[0] * 1000 / 3600
            elif 'square yards' in p: exp = n[0] / 9
            elif 'Working alone' in p: exp = n[0] * n[1] / (n[0] + n[1])
            elif 'density' in p: exp = n[0] * n[1]
            elif 'The ratio of' in p: exp = n[2] * n[1] / (n[0] + n[1])
        elif pre == 'ARV':
            if 'perimeter of' in p: exp = n[1] * (n[0] / 2 - n[1])
            elif 'A triangle has a base' in p: exp = n[0] * n[1] / 2
            elif 'rectangular prism' in p: exp = n[0] / (n[1] * n[2])
            elif 'surface area of a cube' in p: s = F(math.isqrt(int(n[0] / 6))); exp = s ** 3
            elif 'cylinder' in p: rr = n[0] / 2 if 'diameter' in p else n[0]; exp = rr * rr * n[1]; pi = True
            elif 'sphere' in p: exp = F(4, 3) * n[0] ** 3; pi = True
            elif 'circumference of a circle is' in p: exp = (n[0] / 2) ** 2; pi = True
            elif 'Each side length' in p:
                k = val(re.search(r'multiplied by \$([^$]+)\$', p).group(1))[0]; exp = n[0] * k ** (3 if 'cube' in p else 2)
        elif pre == 'LAT':
            if 'the measure of angle $A$ is' in p and 'angle $B$ is' in p: exp = 180 - n[0] - n[1]
            elif 'ratio' in p: rs = n[:3]; exp = 180 * max(rs) / sum(rs)
            elif 'isosceles' in p: exp = (180 - n[0]) / 2
            elif 'extended beyond' in p: exp = n[0] + n[1]
            elif 'regular' in p:
                k = {'pentagon': 5, 'hexagon': 6, 'octagon': 8, 'nonagon': 9, 'decagon': 10}
                nn = next((v for kk, v in k.items() if kk in p), None) or int(re.search(r'(\d+)-sided', p).group(1)); exp = F((nn - 2) * 180, nn)
            elif 'similar' in p:
                AB, BC, DE = [val(x)[0] for x in re.findall(r'= \$?([^$,]+?)\$', p)][:3] if False else (n[0], n[1], n[2])
                exp = BC * DE / AB
            elif 'could be the length of the third side' in p:
                lo, hi = abs(n[0] - n[1]), n[0] + n[1]
                ok = [X for X in 'ABCD' if lo < val(r['choice' + X])[0] < hi]
                res['ok' if ok == [r.correctChoice] else 'bad'] += 1 if ok == [r.correctChoice] else 0
                if ok != [r.correctChoice]: res['bad'].append((c, 'triangle inequality: valid choices ' + str(ok)))
                continue
            elif 'value of $x$' in p:
                e = re.findall(r'\$\(([^)]*)\)\^\\circ\$', p)
                def lin_(t):
                    t = t.replace(' ', ''); mm = re.fullmatch(r'(\d*)x([+-]\d+)?', t)
                    return F(mm.group(1) or 1), F(mm.group(2) or 0)
                (a, b), (cc, dd) = lin_(e[0]), lin_(e[1])
                if 'vertical' in p or 'alternate interior' in p: exp = (dd - b) / (a - cc)
                else: exp = (180 - b - dd) / (a + cc)
        elif pre == 'RTT':
            if 'legs of lengths' in p and len(n) >= 2:
                h2 = n[0] ** 2 + n[1] ** 2; rt = math.isqrt(int(h2))
                if rt * rt == h2: exp = F(rt)
            elif 'hypotenuse of a right triangle has length' in p: exp = F(math.isqrt(int(n[0] ** 2 - n[1] ** 2)))
            elif 'In right triangle $ABC$' in p:
                bc, ac, ab = n[0], n[1], n[2]; fn = re.search(r'\\(sin|cos|tan) A', p).group(1)
                exp = {'sin': bc / ab, 'cos': ac / ab, 'tan': bc / ac}[fn]
            elif 'in radians?' in p: exp = n[0] / 180; pi = True
            elif 'in degrees?' in p:
                v = val(re.search(r'measures \$([^$]+)\$ radians', p).group(1)); exp = v[0] * 180
        elif pre == 'CIR':
            if 'arc of the circle intercepted by a central angle' in p: exp = 2 * n[0] * n[1] / 360; pi = True
            elif 'sector' in p: exp = n[0] ** 2 * n[1] / 360; pi = True
            elif 'radians. What is the length of the arc' in p:
                th = val(re.search(r'measures \$([^$]+)\$ radians', p).group(1))[0]; exp = n[0] * th; pi = True
            elif 'What is the radius of the circle' in p: exp = F(math.isqrt(int(n[-1])))
            elif 'diameter of' in p and 'garden' in p: exp = (n[0] / 2) ** 2; pi = True
            elif 'The area of a circle is' in p: exp = 2 * F(math.isqrt(int(val(re.search(r'is \$([^$]+)\$ square', p).group(1))[0]))); pi = True
            elif 'central angle $AOB$ measures' in p: exp = n[0] / 2
            elif 'inscribed angle $ACB$' in p.lower() or 'Inscribed angle' in p: exp = n[0] * 2
    except Exception as e:
        res['bad'].append((c, 'ERR ' + repr(e)[:80])); continue
    if exp is None:
        res['skip'] += 1; continue
    if check(r, exp, pi): res['ok'] += 1
    else: res['bad'].append((c, f'expected {exp}{" pi" if pi else ""}; key {r.correctChoice}: ' + ' | '.join(r["choice" + X] for X in "ABCD")))
new = d[d.code.str.match(r'M-(RRP|PCT|OVD|TVD|PRB|INF|ESC|ARV|LAT|RTT|CIR)-')]
print('new-domain rows', len(new), 'verified', res['ok'], 'skipped (text/interpretation)', res['skip'] - (len(d) - len(new)), 'bad', len(res['bad']))
for b in res['bad'][:30]: print(' ', b)
