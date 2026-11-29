# Batch 16: unescaped currency "$" in R&W text (the MathText tokenizer pairs them as inline math). Escaped as \$.
import re
P = {}
W = 'Rendering: unescaped currency "$" signs paired up as inline math; escaped as \\$.'
for code, r in CUR.items():
    if not code.startswith(('RW-', 'M2026PRW')): continue
    for f in ('passageText', 'promptText', 'choiceA', 'choiceB', 'choiceC', 'choiceD', 'explanation', 'hintA', 'hintB', 'hintC', 'hintD'):
        s = r[f]
        if '$$' in s: continue
        new = re.sub(r'(?<!\\)\$(?=\d)', r'\\$', s)
        if new != s: P.setdefault(code, {'_why': W})[f] = new
