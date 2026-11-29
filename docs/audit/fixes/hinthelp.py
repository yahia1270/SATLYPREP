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

def rwset(CUR, P, code, passage, choices, key, body, hints, evidence=None, prompt=None, difficulty=None, why='R&W rewrite'):
    """Full R&W item rewrite. choices: list of 4 strings (A-D); hints: {letter: text} for the three distractors."""
    assert len(choices) == 4 and len(set(choices)) == 4, code
    assert set(hints) == set('ABCD') - {key}, code
    if evidence is None:
        sents = re.split(r'(?<=[.!?”"])\s+', passage.strip())
        evidence = next((s for s in sents if '______' in s), sents[0])
    assert evidence in passage, (code, evidence)
    kc = choices['ABCD'.index(key)]
    d = {'passageText': passage, 'correctChoice': key,
         'explanation': f'Passage evidence: “{evidence}”\n\n{body}\n\nThe correct answer is {key}: {kc}',
         '_why': why}
    for L, c in zip('ABCD', choices):
        d['choice' + L] = c
        d['hint' + L] = '' if L == key else hints[L]
    if prompt: d['promptText'] = prompt
    if difficulty: d['difficulty'] = difficulty
    P[code] = d

def rwext(CUR, P, code, pre, post, body, hints, choices=None, why=None, difficulty=None, passage=None):
    """Keep the tested sentence and its choices; add context before/after it (to reach SAT length),
    and replace the thin explanation and terse hints."""
    r = CUR[code]; orig = r['passageText'].strip()
    if passage is None:
        passage = ' '.join(x for x in [pre, orig, post] if x)
    ch = choices or [r['choice' + L] for L in 'ABCD']
    ev = orig if '\n' not in orig and orig in passage else None
    rwset(CUR, P, code, passage, ch, r['correctChoice'], body, hints, evidence=ev, difficulty=difficulty,
          why=why or 'Passage under 20 words and/or thin explanation: context added to reach SAT passage length; explanation now states the rule and why each choice fails; hints rewritten.')
