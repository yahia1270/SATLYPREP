import sys, re, importlib, collections, json
sys.path.insert(0, '.'); sys.path.insert(0, 'gen'); sys.path.insert(0, 'alg')
import pandas as pd, sympy as sp
from autohint import check_hint, ltx
from tex import P, val
from alg_delete import DELETED as ALG_DELETED

orig = pd.read_csv('original_export_2026-11-24.csv', dtype=str, keep_default_na=False, encoding='utf-8-sig')
COLS = list(orig.columns)
O = {r.code: dict(r) for _, r in orig.iterrows()}
out = {}           # code -> row dict
log = []           # (code, action, details)

# ------------------------------------------------------------------ Algebra
def sys_hint(r, X):
    q = r['passageText'] + ' ' + r['promptText']
    eqs = [m for m in re.findall(r'\$([^$]*=[^$]*)\$', q) if m.count('=') == 1]
    eqs = [e for e in eqs if 'x' in e and 'y' in e or re.search(r'^\s*y\s*=', e) or re.search(r'^\s*x\s*=', e)]
    m = re.fullmatch(r'\$\(([^,]+),\s*([^)]+)\)\$', r['choice' + X].strip())
    if not m or len(eqs) < 2:
        return None
    xv, yv = val(m.group(1)), val(m.group(2))
    X_, Y_ = sp.symbols('x y')
    for e in eqs[:2]:
        L, R = e.split('=')
        a = P(L).subs({X_: xv, Y_: yv}); b = P(R).subs({X_: xv, Y_: yv})
        if sp.simplify(a - b) != 0:
            return f"Check this pair in ${e.strip()}$: substituting gives ${ltx(a)}$ on the left but ${ltx(b)}$ on the right, so it does not satisfy both equations."
    return None

TOPIC = {'LEIOV': 'leiov', 'LEITV': 'leitv', 'LF': 'lf', 'LI': 'li', 'SOTLE': 'sotle'}
CURRENCY = {  # unescaped $ used as currency -> \$
 'M-LF-070': [('a $15 pickup fee plus $5', r'a \$15 pickup fee plus \$5'), ('a $24 pickup fee plus $2', r'a \$24 pickup fee plus \$2')],
 'M-LF-099': [('$170 after', r'\$170 after'), ('$145 after', r'\$145 after'), ('be $130?', r'be \$130?'), ('the $15 decrease from $145 to $130', r'the \$15 decrease from \$145 to \$130')],
 'M-LEITV-062': [('pays $6 for each standard delivery and $18 for each', r'pays \$6 for each standard delivery and \$18 for each')],
 'M-LEITV-059': [('boxes for $5 each and meal boxes for $15 each', r'boxes for \$5 each and meal boxes for \$15 each')],
 'M-SOTLE-090': [('costs $20 per', r'costs \$20 per'), ('costs $32 per', r'costs \$32 per'), ('costs $28 per', r'costs \$28 per')],
 'M-LI-038': [('a $10 room', r'a \$10 room'), ('plus $5 per', r'plus \$5 per'), ('has $33 to', r'has \$33 to')],
 'M-LI-087': [('tickets for $50 and student tickets for $20', r'tickets for \$50 and student tickets for \$20'), ('than $800.', r'than \$800.')],
}
EXPL_FIX = {
 'M-LI-026': r"Distribute $2$: $2x - 6 \leq x - 1$. Subtract $x$ from both sides: $x - 6 \leq -1$. Add $6$ to both sides: $x \leq 5$. Check with a test value: $x = 0$ gives $-6 \leq -1$, which is true, and $0$ is in the solution set.",
 'M-LI-090': r"Subtract $\frac{1}{3}x$ from both sides: $\frac{1}{3}x - 6 \leq 8$. Add $6$ to both sides: $\frac{1}{3}x \leq 14$. Multiply both sides by $3$ (a positive number, so the symbol stays the same): $x \leq 42$.",
 'M-LEIOV-079': r"The excluded value is $x = 4$, since it makes the denominators zero. Multiply every term by $x - 4$: $k + 4(x - 4) = 8x - 9$. Expand and collect terms: $k + 4x - 16 = 8x - 9$, so $4x = k - 7$ and $x = \frac{k - 7}{4}$. The equation has no solution only if this value is the excluded value: $\frac{k - 7}{4} = 4$. So $k - 7 = 16$ and $k = 23$.",
 'M-LEITV-062': None,
}
for code, r0 in O.items():
    pre = code.split('-')[1]
    if pre not in TOPIC:
        continue
    n = code.split('-')[2]
    if code in ALG_DELETED:
        mod = importlib.import_module('restore'); n = code[2:]
    else:
        mod = importlib.import_module(TOPIC[pre])
    r = dict(r0); changes = []
    for a, b in CURRENCY.get(code, []):
        for f in ['promptText'] + ['hint' + x for x in 'ABCD']:
            if a in r[f]:
                r[f] = r[f].replace(a, b)
        changes.append('fixed currency $ that broke math rendering')
    changes = sorted(set(changes))
    if code in EXPL_FIX and EXPL_FIX[code]:
        r['explanation'] = EXPL_FIX[code]; changes.append('rewrote explanation (broken LaTeX / unclear step)')
    if code == 'M-LEIOV-104':
        r['passageText'] = 'The amount of water in a tank changes during a test. The relationship between the initial amount, $t$, in liters, and the recorded changes is modeled by the equation below.'
        r['promptText'] = r'$\frac{3}{8}(t+16)-\frac{1}{4}(t+16)=9$. What was the initial amount of water, in liters?'
        changes.append('moved context sentence into passage field (matches sibling items)')
    if n in getattr(mod, 'PROMPT', {}):
        a, b = mod.PROMPT[n]; r['promptText'] = r['promptText'].replace(a, b); changes.append('fixed awkward prompt text')
    for X, t in getattr(mod, 'CHOICE', {}).get(n, {}).items():
        r['choice' + X] = t; changes.append(f'replaced nonsensical choice {X}')
    nd = getattr(mod, 'DIFF', {}).get(n)
    if nd and nd != r['difficulty']:
        changes.append(f"difficulty {r['difficulty']} -> {nd}"); r['difficulty'] = nd
    hints = mod.H.get(n)
    assert hints, code
    for X in 'ABCD':
        if X == r['correctChoice']:
            assert X not in hints, (code, X); r['hint' + X] = ''; continue
        h = hints[X]
        if h == 'AUTO':
            h = check_hint(r, X)
        elif h == 'AUTOSYS':
            h = sys_hint(r, X)
        assert h, (code, X, hints[X])
        r['hint' + X] = h
    changes.append('rewrote hints so each targets its specific wrong answer')
    r['isPublished'] = 'true'
    out[code] = r
    log.append((code, 'EDITED', '; '.join(changes)))

# ------------------------------------------------------------------ Advanced generated
import spec2 as spec
from hand_em import ITEMS as HEM
from hand_nes import ITEMS as HNES
from hand_nf import ITEMS as HNF
KEEP_ORIG_EM = {c for c, *_ in HEM if int(c.split('-')[2]) <= 200}
TOP = {'EM': ('advanced-math', 'equivalent-expressions'), 'NES': ('advanced-math', 'nonlinear-equations-systems'), 'NF': ('advanced-math', 'nonlinear-functions')}
for t in ['EM', 'NES', 'NF']:
    pool = [c for c in O if c.startswith(f'M-{t}-') and c not in KEEP_ORIG_EM]
    qs = spec.build(t)
    # assign each generated question to an original code of the same difficulty when possible
    bydiff = collections.defaultdict(list)
    for c in pool:
        bydiff[O[c]['difficulty']].append(c)
    used = set()
    for q in qs:
        cands = [c for c in bydiff[q.diff] if c not in used] or [c for c in pool if c not in used]
        if cands:
            code = cands[0]
        else:
            nxt = max([300] + [int(c.split('-')[2]) for c in used if int(c.split('-')[2]) > 300]) + 1
            code = f'M-{t}-{nxt}'
        used.add(code)
        r = {k: '' for k in COLS}
        r.update(code=code, subjectSlug='math', domainSlug=TOP[t][0], topicSlug=TOP[t][1], difficulty=q.diff,
                 passageText=q.passage, promptText=q.prompt, explanation=q.expl, isPublished='true',
                 isPremium=O[code]['isPremium'] if code in O else 'false', sourceInfo='SATLY Original')
        r.update(q.layout(code))
        out[code] = r
        if code in O:
            old = O[code]
            log.append((code, 'REBUILT', f"family {q.fam}; old: {old['difficulty']} \"{old['promptText'][:70]}\" -> new {q.diff}; LaTeX choices, error-specific hints, step-by-step explanation"))
        else:
            log.append((code, 'ADDED', f'new generated {q.diff} question (family {q.fam})'))
    for c in pool:
        if c not in used:
            log.append((c, 'DELETED', 'templated near-duplicate (same skill and wording as many others with only numbers changed)'))

for items, t in [(HEM, 'EM'), (HNES, 'NES'), (HNF, 'NF')]:
    for code, diff, prompt, ch, ans, hints, expl in items:
        r = {k: '' for k in COLS}
        r.update(code=code, subjectSlug='math', domainSlug=TOP[t][0], topicSlug=TOP[t][1], difficulty=diff,
                 promptText=prompt, explanation=expl, correctChoice=ans, isPublished='true', isPremium='false', sourceInfo='SATLY Original')
        for X, c in zip('ABCD', ch):
            r['choice' + X] = c
            r['hint' + X] = '' if X == ans else hints[X]
        assert set(hints) == set('ABCD') - {ans}, code
        out[code] = r
        if code in O:
            log.append((code, 'EDITED', 'kept question; rewrote copy-paste hints so each targets its wrong answer' + ('; replaced choice A, which equaled choice D' if code == 'M-EM-155' else '') + ('' if O[code]['difficulty'] == diff else f"; difficulty {O[code]['difficulty']} -> {diff}")))
        else:
            log.append((code, 'ADDED', f'new original {diff} question'))

# ------------------------------------------------------------------ PSDA + Geometry (new domains)
import random as _random, re as _re
import psda, geo, alg_gen, hard
_R = _random.Random(4242)
for plan in (alg_gen.PLAN, psda.PLAN, geo.PLAN, hard.PLAN):
    for (dom, top, pre), fams in plan.items():
        num = 201 if plan is alg_gen.PLAN else max([int(c.split('-')[2]) for c in out if c.startswith(f'M-{pre}-')] + [0]) + 1
        seen = {re.sub(r'\s+', ' ', r['promptText']) for r in out.values() if r['topicSlug'] == top}
        for fn, n in fams:
            got = tries = 0
            while got < n and tries < 5000:
                tries += 1
                try:
                    q = fn(_R)
                except (ValueError, AssertionError, ZeroDivisionError):
                    continue
                k = _re.sub(r'\s+', ' ', q.prompt)
                if k in seen:
                    continue
                seen.add(k); got += 1
                code = f'M-{pre}-{num:03d}'; num += 1
                r = {c: '' for c in COLS}
                r.update(code=code, subjectSlug='math', domainSlug=dom, topicSlug=top, difficulty=q.diff, promptText=q.prompt,
                         explanation=q.expl, isPublished='true', isPremium='false', sourceInfo='SATLY Original')
                r.update(q.layout(code))
                out[code] = r
                log.append((code, 'ADDED', f'new {q.diff} question ({q.fam})'))
            assert got == n, (fn.__name__, got, n)

for r in out.values():
    for f in COLS:
        if isinstance(r[f], str):
            r[f] = r[f].replace('\\"', '"')
    if r['passageText'].strip():
        r['promptText'] = r['passageText'].strip() + '\n\n' + r['promptText'].strip()
        r['passageText'] = ''
# ------------------------------------------------------------------ answer-letter balancing
import hashlib as _h
def _isnum(t):
    s = t.strip()
    if not (s.startswith('$') and s.endswith('$')) or s.count('$') != 2:
        return False
    s = s.strip('$').replace('\\$', '').replace('{,}', '').replace('\\%', '').replace('^\\circ', '').replace('\\pi', '').replace('\\dfrac', '\\frac').strip()
    return bool(re.fullmatch(r'-?(\d+(\.\d+)?|\\frac\{-?\d*\}\{\d+\}|\d*\\sqrt\{\d+\})?', s)) and s not in ('', '-')
free = [] if __import__('os').environ.get('NOBAL') else [r for r in out.values() if not all(_isnum(r['choice' + X]) for X in 'ABCD')]
moved = 0
for topic in sorted({r['topicSlug'] for r in out.values()}):
    rows = [r for r in out.values() if r['topicSlug'] == topic]
    cnt = collections.Counter(r['correctChoice'] for r in rows)
    target = len(rows) / 4
    for r in sorted([r for r in free if r['topicSlug'] == topic], key=lambda r: _h.md5(r['code'].encode()).hexdigest()):
        cur = r['correctChoice']
        if cnt[cur] <= target:
            continue
        need = min('ABCD', key=lambda L: cnt[L])
        if cnt[need] >= target - 0.5:
            break
        for f in ('choice', 'hint'):
            r[f + cur], r[f + need] = r[f + need], r[f + cur]
        r['correctChoice'] = need
        cnt[cur] -= 1; cnt[need] += 1; moved += 1
cnt = collections.Counter(r['correctChoice'] for r in out.values())
print('balanced: moved', moved, 'of', len(free), 'free-order questions ->', dict(sorted(cnt.items())))

final = pd.DataFrame([out[c] for c in sorted(out, key=lambda c: (c.split('-')[1], int(c.split('-')[2])))], columns=COLS)
order = ['LEIOV', 'LEITV', 'LF', 'LI', 'SOTLE', 'EM', 'NES', 'NF', 'RRP', 'PCT', 'OVD', 'TVD', 'PRB', 'INF', 'ESC', 'ARV', 'LAT', 'RTT', 'CIR']
final['_o'] = final.code.map(lambda c: (order.index(c.split('-')[1]), int(c.split('-')[2])))
final = final.sort_values('_o').drop(columns='_o')
final.to_csv('final.csv', index=False, encoding='utf-8-sig', lineterminator='\r\n')
deleted = sorted([c for c, a, _ in log if a == 'DELETED'], key=lambda c: (order.index(c.split('-')[1]), int(c.split('-')[2])))
open('deleted_codes.txt', 'w').write('\n'.join(deleted) + '\n')
pd.DataFrame(log, columns=['code', 'action', 'details']).to_csv('changelog.csv', index=False, encoding='utf-8-sig')
print('final', len(final), 'deleted', len(deleted), collections.Counter(a for _, a, _ in log))
