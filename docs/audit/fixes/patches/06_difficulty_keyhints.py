# Batch 06: difficulty relabels and hints on the correct choice.
import re, json, os
P = {}
I = json.load(open(os.path.join(HERE, 'issues.json')))

def put(code, **kw):
    P.setdefault(code, {}).update(kw)

# 1. A hint on the correct choice is inconsistent with the rest of the bank (hints explain wrong choices).
for code, r in CUR.items():
    k = r['correctChoice']
    if k in ('A', 'B', 'C', 'D') and r['hint' + k].strip():
        put(code, **{'hint' + k: '', '_why': 'Removed the hint attached to the correct choice (hints explain wrong choices everywhere else in the bank).'})

# 2. "Hard" items whose solution is one or two routine steps.
EASY = [r'is equivalent to \$x\^k\$', r'width of the interval', r'How many voters in the sample', r'translated .* new vertex',
        r'inscribed angle intercepts', r'isosceles triangle has a vertex angle', r'What is the value of \$f\(-?\d+\)\$\?$',
        r'By how much does the predicted value', r'What is the value of \$C\$\?', r'What percent of', r'percent of \$\d+\$\?',
        r'What is the circumference', r'What is the area of the circle', r'one-step']
KEEP_HARD = {'M2026PM-M2-021', 'M2026PM-M1-021', 'M2026PM-M1-018', 'M2026PM-M1-019', 'M2026PM-M2-016', 'M2026PM-M2-013', 'M2026PM-M2-015',
             'M2026PM-M2-009', 'M2026PM-M2-022', 'M2026PM-M1-017', 'M2026PM-M2-011', 'M2026PM-M2-004'}
for code, v in I.items():
    for i in v:
        if i['cat'] != 'difficulty': continue
        r = CUR[code]
        if i['problem'].startswith('labeled hard') and r['difficulty'] == 'hard':
            if code in KEEP_HARD:
                continue   # reviewed by hand: genuinely SAT-hard; the short explanation triggered the flag
            new = 'easy' if any(re.search(p, r['promptText']) for p in EASY) else 'medium'
            put(code, difficulty=new, _why=P.get(code, {}).get('_why', '') + ' Difficulty relabelled: hard -> ' + new + ' (one- or two-step routine solution).')
        elif i['problem'].startswith('labeled medium but one-step') and r['difficulty'] == 'medium':
            put(code, difficulty='easy', _why=P.get(code, {}).get('_why', '') + ' Difficulty relabelled: medium -> easy (one-step recall).')

for code, new in [('RW-CID-101', 'easy'), ('RW-CTC-088', 'medium'), ('RW-RSY-147', 'easy'), ('RW-WIC-110', 'hard'),
                  ('M-SPR-553', 'easy'), ('M-SPR-873', 'easy'), ('M-SPR-006', 'easy')]:
    if CUR[code]['difficulty'] != new:
        put(code, difficulty=new, _why=P.get(code, {}).get('_why', '') + f' Difficulty relabelled to {new} after hand review.')
for c in P:
    P[c]['_why'] = P[c]['_why'].strip()
