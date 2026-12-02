# Batch 17: probability-conditional.
# (a) M-PRB-001..012 ("in group X and answered Y") were all keyed A: choices are listed in
#     ascending order and every distractor (row/column total slips) is larger than the joint
#     probability. Some distractors are swapped for wrong-cell joint probabilities, which are
#     smaller, so the key position varies (as far as each table allows).
# (b) Moving those twelve off A leaves A rare across the topic, so a few other items get one or two
#     distractors swapped for other common slips, or their choices listed in descending order.
# (c) Difficulty: the "given X" table lookups (M-PRB-013..028) are all one-step and become
#     medium; one-line formula and basic-probability grid-ins become easy.
import re
from fractions import Fraction as _F

P = {}
_W_KEY = ('Answer key always A (correct value was the smallest choice). Some distractors replaced '
          'with wrong-cell probabilities so the key position varies.')
_W_ORDER = 'Answer key position balanced across the topic: choices listed in descending order.'
_W_DIFF = 'Difficulty relabelled: one-step routine solution.'
_RERATE = {**{f'M-PRB-{i:03d}': 'medium' for i in range(13, 29)},
           **{c: 'easy' for c in ('M-SPR-592', 'M-SPR-600', 'M-SPR-594', 'M-SPR-596',
                                  'M-SPR-601', 'M-SPR-603', 'M-SPR-602', 'M-SPR-605')}}

def _frac(t):
    m = re.fullmatch(r'\$\\frac\{(\d+)\}\{(\d+)\}\$', t.strip())
    return _F(int(m[1]), int(m[2]))

def _tex(v):
    return f'$\\frac{{{v.numerator}}}{{{v.denominator}}}$'

def _table(prompt):
    arr = re.search(r'\\begin\{array\}\{[^}]*\}\\hline (.*?)\\end\{array\}', prompt, re.S)[1]
    lines = [l.strip() for l in arr.split('\\\\ \\hline') if l.strip() and l.strip() != '\\hline']
    cells = [[c.strip() for c in l.split('&')] for l in lines]
    txt = lambda c: re.fullmatch(r'\\text\{(.*)\}', c)[1]
    return [txt(c) for c in cells[0]], [[txt(r[0])] + [int(v) for v in r[1:]] for r in cells[1:]]

# (b) Other templates: key position spread by swapping one or two distractors for other common
#     slips (decimal-place slips, dividing by the probability, another colour's probability) or by
#     listing choices in descending order. Only distractors change; prompts and keys' values do not.
_W_SWAP = ('Answer key position balanced across the topic: distractor(s) replaced with other common '
           'slips so the correct value is not always in the same position.')
_W_ORDER = 'Answer key position balanced across the topic: choices listed in descending order.'
_SWAP = {
  'M-PRB-037': [('$30$', '$3{,}600$', 'This uses $3$ in place of $0.3$. The expected number is $1{,}200 \\times 0.3 = 360$.'),
                ('$40$', '$4{,}000$', 'This divides $1{,}200$ by $0.3$. Multiply instead: $1{,}200 \\times 0.3 = 360$.')],
  'M-PRB-038': [('$20$', '$1{,}000$', 'This uses $2$ in place of $0.2$. The expected number is $500 \\times 0.2 = 100$.'),
                ('$25$', '$2{,}500$', 'This divides $500$ by $0.2$. Multiply instead: $500 \\times 0.2 = 100$.')],
  'M-PRB-039': [('$240$', '$6$', 'This uses $0.02$ in place of $0.2$. The expected number is $300 \\times 0.2 = 60$.')],
  'M-PRB-040': [('$420$', '$18$', 'This uses $0.03$ in place of $0.3$. The expected number is $600 \\times 0.3 = 180$.')],
  'M-PRB-041': [('$2$', '$100$', 'This uses $0.2$ in place of $0.02$. The expected number is $500 \\times 0.02 = 10$.')],
  'M-PRB-032': [('$\\frac{1}{21}$', '$\\frac{11}{21}$', '$\\frac{11}{21}$ is the probability of green. There are $6$ red marbles out of $4 + 6 + 11 = 21$.')],
  'M-PRB-033': [('$\\frac{1}{13}$', '$\\frac{8}{13}$', '$\\frac{8}{13}$ is the probability of red. There are $2$ green marbles out of $2 + 8 + 3 = 13$.')],
  'M-PRB-034': [('$\\frac{1}{13}$', '$\\frac{8}{13}$', '$\\frac{8}{13}$ is the probability of green. There are $2$ white marbles out of $8 + 2 + 3 = 13$.')],
  'M-PRB-035': [('$\\frac{1}{27}$', '$\\frac{4}{9}$', '$\\frac{4}{9} = \\frac{12}{27}$ is the probability of green. There are $7$ red marbles out of $12 + 7 + 8 = 27$.')],
}
_REVERSE = ('M-PRB-014', 'M-PRB-015', 'M-PRB-017')

def _num(t):
    t = t.strip().strip('$').replace('{,}', '')
    m = re.fullmatch(r'\\frac\{(\d+)\}\{(\d+)\}', t)
    return _F(int(m[1]), int(m[2])) if m else _F(int(t))

for code, swaps in _SWAP.items():
    r = CUR[code]
    items = [(r['choice' + L], r['hint' + L], L == r['correctChoice']) for L in 'ABCD']
    for old, new, hint in swaps:
        i = [c for c, _, _ in items].index(old)
        assert not items[i][2]
        items[i] = (new, hint, False)
    vals = [_num(c) for c, _, _ in items]
    assert len(set(vals)) == 4, code
    items = [it for _, it in sorted(zip(vals, items), key=lambda t: t[0])]
    ch = {'_why': _W_SWAP}
    for L, (c, h, ok) in zip('ABCD', items):
        ch['choice' + L] = c; ch['hint' + L] = h
        if ok: ch['correctChoice'] = L
    P[code] = ch

for code in _REVERSE:
    r = CUR[code]
    ch = {'_why': _W_ORDER, 'correctChoice': 'ABCD'['DCBA'.index(r['correctChoice'])]}
    for L, M in zip('ABCD', 'DCBA'):
        ch['choice' + L] = r['choice' + M]; ch['hint' + L] = r['hint' + M]
    P[code] = ch

# (a) needs the topic-wide key counts, so it runs after (b)
_mc = [c for c, r in CUR.items() if r['topicSlug'] == 'probability-conditional' and r['questionType'] == 'multiple_choice']
_cnt = {L: 0 for L in 'ABCD'}
for c in _mc:
    if not re.fullmatch(r'M-PRB-0(0\d|1[0-2])', c):
        _cnt[P.get(c, CUR[c])['correctChoice']] += 1

for _i in range(1, 13):
    code = f'M-PRB-{_i:03d}'
    r = CUR[code]
    header, rows = _table(r['promptText'])
    grand = rows[-1][-1]
    qrow, qcol = re.search(r'in the group "([^"]+)" and answered "([^"]+)"', r['promptText']).groups()
    ri = [x[0] for x in rows].index(qrow); ci = header.index(qcol)
    correct = _F(rows[ri][ci], grand)
    if r['correctChoice'] != 'A' or _frac(r['choiceA']) != correct:
        continue  # already changed upstream; leave it alone
    existing = [(r['choice' + L], _frac(r['choice' + L]), r['hint' + L]) for L in 'BCD']
    used = {correct} | {v for _, v, _ in existing}
    smaller = []
    for row in rows[:-1]:
        for j in range(1, len(header) - 1):
            if (row[0], header[j]) == (qrow, qcol):
                continue
            v = _F(row[j], grand)
            if v < correct and v not in used:
                used.add(v)
                smaller.append((_tex(v), v,
                    f'This is the probability that the person is in the group "{row[0]}" and answered '
                    f'"{header[j]}". The question asks for "{qrow}" and "{qcol}": '
                    f'$\\frac{{{rows[ri][ci]}}}{{{grand}}}$.'))
    smaller.sort(key=lambda t: -t[1])
    # least-used key position (topic-wide) that this table can support; ties -> later letter
    k = min(range(len(smaller) + 1) if len(smaller) < 3 else range(4), key=lambda j: (_cnt['ABCD'[j]], -j))
    _cnt['ABCD'[k]] += 1
    items = sorted(smaller[:k] + existing[:3 - k] + [(r['choiceA'], correct, '')], key=lambda t: t[1])
    ch = {'_why': _W_KEY, 'correctChoice': 'ABCD'[[t[1] for t in items].index(correct)]}
    for L, (c, _, h) in zip('ABCD', items):
        ch['choice' + L] = c
        ch['hint' + L] = h
    P[code] = ch

for code, d in _RERATE.items():
    if CUR[code]['difficulty'] != d:
        P.setdefault(code, {'_why': ''})['difficulty'] = d
        P[code]['_why'] = (P[code]['_why'] + ' ' + _W_DIFF).strip()
