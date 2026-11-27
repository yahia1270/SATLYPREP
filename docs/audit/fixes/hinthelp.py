# Shared helper for hand-written hint/distractor patches (imported via exec in patch files).
import re
from fractions import Fraction

def _val(s):
    t = s.strip().strip('$').replace('{,}', '').replace(',', '').replace('^\\circ', '').replace('\\%', '')
    t = t.replace('\\pi', '')
    m = re.fullmatch(r'(-?)\\d?frac\{(\d+)\}\{(\d+)\}', t)
    if m: return float(Fraction(int(m.group(2)), int(m.group(3)))) * (-1 if m.group(1) else 1)
    try: return float(t) if t not in ('', '-') else (1.0 if t == '' else -1.0)
    except ValueError: return None

def fix(CUR, P, code, repl, why, sort=True, keyhint=''):
    """repl: {letter: (new_choice_or_None, hint)} for distractor letters. None keeps the choice text.
    Choices are re-sorted numerically when every choice is numeric; key and hints follow their choices."""
    r = CUR[code]; k = r['correctChoice']
    items = []
    for L in 'ABCD':
        ch, h = r['choice' + L], r['hint' + L]
        if L in repl:
            nc, nh = repl[L]
            if nc is not None:
                prose = re.search(r'[A-Za-z]{4,}', re.sub(r'\\[A-Za-z]+', '', nc)) is not None
                ch = nc if nc.startswith('$') or prose else f'${nc}$'
            h = nh
        if L == k: h = keyhint
        items.append((ch, h, L == k))
    texts = [i[0] for i in items]
    assert len(set(texts)) == 4, (code, texts)
    vals = [_val(t) for t in texts]
    if sort and all(v is not None for v in vals):
        items = [i for _, i in sorted(zip(vals, items), key=lambda z: z[0])]
    d = {'_why': why}
    for L, (ch, h, isk) in zip('ABCD', items):
        d['choice' + L] = ch; d['hint' + L] = h
        if isk: d['correctChoice'] = L
    P[code] = d
