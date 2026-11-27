# Batch 09: items that refer to a scatterplot or table that was never provided.
#  * M-TVD-001..040: a real scatterplot (SVG in public/diagrams/) with the stated line of best fit is generated
#    and linked through diagramUrl (relative URLs are what the admin import accepts).
#  * M-LF-024/025/054/055/056: the values are now shown in an actual table, matching the bank's other table items.
import re, os, random, html
from urllib.parse import quote
from fractions import Fraction as Fr
P = {}
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'diagrams')
os.makedirs(OUT, exist_ok=True)

CTX = {
    'hours $x$ since a phone was fully charged': ('Hours since full charge', 'Battery level (%)', (0, 100)),
    'elevation $x$, in hundreds of meters': ('Elevation (hundreds of meters)', 'Average July temperature (°C)', (None, None)),
    'age $x$, in years, of a used car': ('Age of car (years)', 'Value (thousands of dollars)', (0, None)),
    'distance $x$, in miles, of a delivery': ('Delivery distance (miles)', 'Delivery time (minutes)', (0, None)),
    'temperature $x$, in degrees Fahrenheit': ('Temperature (°F)', 'Iced drinks sold', (0, None)),
    'months $x$ since a plant was planted': ('Months since planting', 'Plant height (cm)', (0, None)),
    'hours $x$ a student studied': ('Hours studied', 'Test score (points)', (0, 100)),
}

def nice_step(span):
    for s in [0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500]:
        if span / s <= 8: return s
    return 1000

def svg_scatter(code, xl, yl, m, b, xmax, point, yclip):
    rnd = random.Random(code)
    xs = sorted({round(rnd.uniform(0.3, xmax), 1) for _ in range(14)})
    ys = []
    span_guess = abs(m) * xmax + abs(b) * 0.15 + 4
    for xv in xs:
        yv = m * xv + b + rnd.gauss(0, 0.06 * span_guess)
        if yclip[0] is not None: yv = max(yclip[0] + 0.5, yv)
        if yclip[1] is not None: yv = min(yclip[1] - 0.5, yv)
        ys.append(yv)
    pts = list(zip(xs, ys))
    if point: pts.append(point)
    xstep = nice_step(xmax); x1 = xstep * (-(-xmax // xstep))
    allv = [y for _, y in pts] + [m * 0 + b, m * x1 + b]
    ylo, yhi = min(allv), max(allv)
    ystep = nice_step(yhi - ylo + 1e-9)
    y0 = ystep * (ylo // ystep); y1 = ystep * (-(-yhi // ystep))
    if y1 == y0: y1 = y0 + ystep
    W_, H_, L_, Rm, T_, B_ = 560, 380, 78, 24, 20, 62
    px = lambda v: L_ + (v / x1) * (W_ - L_ - Rm)
    py = lambda v: H_ - B_ - ((v - y0) / (y1 - y0)) * (H_ - T_ - B_)
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W_} {H_}" width="{W_}" height="{H_}" font-family="Arial, Helvetica, sans-serif" font-size="13">',
           f'<rect width="{W_}" height="{H_}" fill="#ffffff"/>']
    v = 0
    while v <= x1 + 1e-9:
        out.append(f'<line x1="{px(v):.1f}" y1="{T_}" x2="{px(v):.1f}" y2="{H_-B_}" stroke="#e5e7eb"/>')
        out.append(f'<text x="{px(v):.1f}" y="{H_-B_+18}" text-anchor="middle" fill="#111827">{v:g}</text>')
        v += xstep
    v = y0
    while v <= y1 + 1e-9:
        out.append(f'<line x1="{L_}" y1="{py(v):.1f}" x2="{W_-Rm}" y2="{py(v):.1f}" stroke="#e5e7eb"/>')
        out.append(f'<text x="{L_-8}" y="{py(v)+4:.1f}" text-anchor="end" fill="#111827">{v:g}</text>')
        v += ystep
    out.append(f'<line x1="{L_}" y1="{H_-B_}" x2="{W_-Rm}" y2="{H_-B_}" stroke="#111827" stroke-width="1.5"/>')
    out.append(f'<line x1="{L_}" y1="{T_}" x2="{L_}" y2="{H_-B_}" stroke="#111827" stroke-width="1.5"/>')
    out.append(f'<line x1="{px(0):.1f}" y1="{py(b):.1f}" x2="{px(x1):.1f}" y2="{py(m*x1+b):.1f}" stroke="#2563eb" stroke-width="2"/>')
    for xv, yv in pts[:len(xs)]:
        if point and abs(xv - point[0]) < 0.4: continue
        out.append(f'<circle cx="{px(xv):.1f}" cy="{py(yv):.1f}" r="4.5" fill="#111827"/>')
    if point:
        out.append(f'<circle cx="{px(point[0]):.1f}" cy="{py(point[1]):.1f}" r="5.5" fill="#dc2626"/>')
        out.append(f'<text x="{px(point[0])+10:.1f}" y="{py(point[1])+18:.1f}" fill="#dc2626" font-weight="bold" stroke="#ffffff" stroke-width="4" paint-order="stroke">({point[0]:g}, {point[1]:g})</text>')
    out.append(f'<text x="{(L_ + W_ - Rm)/2:.1f}" y="{H_-16}" text-anchor="middle" fill="#111827">{html.escape(xl)}</text>')
    out.append(f'<text x="18" y="{(T_ + H_ - B_)/2:.1f}" text-anchor="middle" fill="#111827" transform="rotate(-90 18 {(T_ + H_ - B_)/2:.1f})">{html.escape(yl)}</text>')
    out.append('</svg>')
    fn = code.lower() + '.svg'
    with open(os.path.join(OUT, fn), 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(out) + '\n')
    return fn

for i in range(1, 41):
    code = f'M-TVD-{i:03d}'; r = CUR[code]; pr = r['promptText']
    ctx = next(k for k in CTX if k in pr); xl, yl, yclip = CTX[ctx]
    mm = re.search(r'\$y = (-?[\d.]*)x ([+-]) ([\d.]+)\$', pr)
    ms = mm.group(1); m = 1.0 if ms == '' else (-1.0 if ms == '-' else float(ms)); b = float(mm.group(3)) * (1 if mm.group(2) == '+' else -1)
    asked = [float(v) for v in re.findall(r'when \$x = ([\d.]+)\$', pr)]
    pt = re.search(r'One data point is \$\((-?[\d.]+), (-?[\d.]+)\)\$', pr)
    point = (float(pt.group(1)), float(pt.group(2))) if pt else None
    xmax = max([8.0] + [a + 2 for a in asked] + ([point[0] + 2] if point else []))
    if 'elevation' in ctx: yclip = (min(0.0, min(m * xmax + b, point[1] if point else 99)), None)
    if 'Fahrenheit' in ctx:
        xmax = max(xmax, 10.0)
    fn = svg_scatter(code, xl, yl, m, b, xmax, point, yclip)
    alt = f'Scatterplot of {yl.lower()} against {xl.lower()}, with the line of best fit y = {mm.group(0).strip("$")[4:]} drawn through the data' + (f'; the point ({point[0]:g}, {point[1]:g}) is highlighted' if point else '')
    P[code] = dict(diagramUrl=f'/diagrams/{fn}?alt={quote(alt)}',
                   promptText=pr.replace('A scatterplot shows', 'The scatterplot shows', 1),
                   _why='Stem described a scatterplot that was never provided; a scatterplot with the stated line of best fit is now generated and attached.')

def tbl(xs, ys, fname):
    head = ' & '.join(['x'] + [str(v) for v in xs]); body = ' & '.join([f'{fname}(x)'] + [str(v) for v in ys])
    cols = '|c|' + 'c|' * len(xs)
    return rf'$$\begin{{array}}{{{cols}}}\hline {head} \\ \hline {body} \\ \hline\end{{array}}$$'
for code in ['M-LF-024', 'M-LF-025']:
    pr = CUR[code]['promptText']
    pairs = re.findall(r'f\((-?\d+)\) = (-?\d+|k)', pr)
    pairs = sorted(pairs, key=lambda t: int(t[0]))
    P[code] = dict(promptText='The table shows values of the linear function $f$.\n\n' + tbl([a for a, _ in pairs], [b for _, b in pairs], 'f') + '\n\nWhat is the value of $k$?',
                   _why='Stem said "The table shows" but listed values inline; the values are now presented in a table.')
for code in ['M-LF-054', 'M-LF-055', 'M-LF-056']:
    pr = CUR[code]['promptText']
    pairs = re.findall(r'when \$x = (\d+)\$, \$h\(x\) = (-?\d+)\$', pr); q = re.search(r'What is \$h\((\d+)\)\$\?', pr).group(1)
    P[code] = dict(promptText='The table shows three values of the linear function $h$.\n\n' + tbl([a for a, _ in pairs], [b for _, b in pairs], 'h') + f'\n\nWhat is $h({q})$?',
                   _why='Stem said "The table shows" but listed values inline; the values are now presented in a table.')
