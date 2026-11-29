"""Worklist for R&W rewrites. Usage: python3 rwwork.py <group> <n> [--codes]
groups: elem (113 elementary + CTC myths), short (short passage / thin explanation), cue (answer-length cue), dup (near-duplicates)"""
import csv, json, glob, re, sys, os
H = os.path.dirname(os.path.abspath(__file__))
B = {r['code']: r for r in csv.DictReader(open(os.path.join(H, '../../../data/satlyprep_all_questions_with_gridins.csv')))}
I = json.load(open(os.path.join(H, 'issues.json')))
done = set()
for p in glob.glob(os.path.join(H, 'patches', '1*_rw_*.py')):
    done |= set(re.findall(r"(?:[A-Z]\(|P\[|^\s+|CUR, P, )'((?:RW|M2026PRW)-[A-Z0-9]+-\d{3})'", open(p).read(), re.M))
DONE0 = {'RW-TRN-126','RW-BND-045','RW-BND-118','RW-FSS-077','RW-FSS-110','RW-FSS-125','RW-COE-106','RW-COE-121','RW-COE-174','M2026PRW-M1-006','M2026PRW-M2-006','M2026PRW-M1-004'}
def cats(c): return {i['cat'] for i in I.get(c, []) if i['cat'] not in ('status',) and not (i['cat'] == 'hints' and 'correct choice' in i['problem'])}
def group(c):
    v = I.get(c, []); cs = cats(c)
    if any(i['cat'] == 'sat-alignment' and i['sev'] == 'MAJOR' for i in v) or (c.startswith('RW-CTC') and 'difficulty' in cs and any('myth' in i['problem'] for i in v)): return 'elem'
    if 'near-duplicate' in cs: return 'dup'
    if cs & {'sat-alignment', 'explanation-thin'}: return 'short'
    if 'answer-cue' in cs or 'difficulty' in cs: return 'cue'
    return None
g, n = sys.argv[1], int(sys.argv[2])
todo = sorted(c for c in B if (c.startswith('RW') or c.startswith('M2026PRW')) and group(c) == g and c not in done and c not in DONE0)
print(f'# {g}: {len(todo)} remaining')
if '--codes' in sys.argv: print(' '.join(todo)); sys.exit()
for c in todo[:n]:
    r = B[c]; k = r['correctChoice']
    print(f'=== {c} [{r["difficulty"]}] {r["topicSlug"]} :: ' + '; '.join(sorted(cats(c))))
    if r['passageText']: print('P:', r['passageText'])
    print('Q:', r['promptText'])
    for L in 'ABCD': print(f' {"*" if L == k else " "}{L}: {r["choice" + L]}' + (f'   [h: {r["hint" + L]}]' if r['hint' + L] and '--h' in sys.argv else ''))
    if '--e' in sys.argv: print('E:', r['explanation'][:600].replace('\n', ' '))
