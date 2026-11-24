"""Question container + choice ordering."""
import hashlib
from fractions import Fraction as F


class Q:
    def __init__(self, fam, diff, prompt, correct, distractors, expl, passage='', order='num'):
        # correct: (latex, sortkey) ; distractors: [(latex, hint, sortkey)]
        self.fam, self.diff, self.prompt, self.passage = fam, diff, prompt, passage
        self.correct = correct
        self.distractors = distractors
        self.expl = expl
        self.order = order
        texts = [correct[0]] + [d[0] for d in distractors]
        assert len(distractors) == 3, (fam, prompt)
        assert len(set(t.replace(' ', '') for t in texts)) == 4, ('duplicate choices', fam, texts)
        for d in distractors:
            assert d[1] and len(d[1]) > 25, ('weak hint', fam, d)

    def layout(self, code):
        items = [(self.correct[0], None, self.correct[1])] + list(self.distractors)
        if self.order == 'num' and all(i[2] is not None for i in items):
            items.sort(key=lambda i: i[2])
        else:
            h = lambda t: hashlib.md5((code + t).encode()).hexdigest()
            items.sort(key=lambda i: h(i[0]))
        letters = 'ABCD'
        out = {}
        for L, (t, hint, _) in zip(letters, items):
            out['choice' + L] = t
            out['hint' + L] = hint or ''
            if hint is None:
                out['correctChoice'] = L
        return out


def N(v):
    """numeric choice helper: (latex, sortkey)"""
    from fmt import fr
    return (f"${fr(v)}$", float(F(v)))


def numq(fam, diff, prompt, correct, cands, expl, rng, fmt=None, near=True):
    """Numeric question with answer-position balancing.
    correct: value; cands: [(value, hint)]; fmt(value)->latex string (without $).
    Picks 3 distractors so the correct answer lands on a random position in ascending order."""
    from fmt import fr as _fr
    fmt = fmt or (lambda v: _fr(v))
    key = lambda v: float(v)
    seen, pool = {round(key(correct), 9)}, []
    for v, h in cands:
        k = round(key(v), 9)
        if k in seen:
            continue
        seen.add(k); pool.append((v, h))
    assert len(pool) >= 3, (fam, prompt, pool)
    t = rng.randint(0, 3)
    c = F(correct)
    step = F(max(1, round(abs(float(c)) * 0.1))) if c.denominator == 1 else F(1, c.denominator) * max(1, round(abs(float(c)) * 0.1 * c.denominator))
    def synth(side, k):
        out_, j = [], 1
        while len(out_) < k and j < 12:
            v = c + side * step * j
            j += 1
            if round(key(v), 9) in seen or (v <= 0 < c):
                continue
            seen.add(round(key(v), 9))
            out_.append((v, "This value is too " + ("small" if side < 0 else "large") + " to satisfy the conditions in the problem. Recheck each step of your calculation."))
        return out_
    below = [p for p in pool if key(p[0]) < key(correct)]
    above = [p for p in pool if key(p[0]) > key(correct)]
    if not near:
        t = min(t, len(below)) if len(above) >= 3 - min(t, len(below)) else t
    if near and len(below) < t:
        below = below + synth(-1, t - len(below))
    if near and len(above) < 3 - t:
        above = above + synth(1, 3 - t - len(above))
    nb = min(max(t, 3 - len(above)), len(below))
    chosen = below[:nb] + above[:3 - nb]
    if len(chosen) < 3:
        chosen = pool[:3]
    ds = [(f"${fmt(v)}$", h, key(v)) for v, h in chosen]
    return Q(fam, diff, prompt, (f"${fmt(correct)}$", key(correct)), ds, expl)


def textq(fam, diff, prompt, correct, wrong, expl):
    """Text choices: correct str, wrong [(str, hint)]."""
    return Q(fam, diff, prompt, (correct, None), [(w, h, None) for w, h in wrong], expl, order='shuffle')
