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
