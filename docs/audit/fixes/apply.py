"""Apply every patch in patches/ (sorted by filename) to source_audited.csv.
Patch file: .py defining P = {code (or .json): {field: new_value, ..., "_why": "reason"}}.
Writes the fixed bank to data/satlyprep_all_questions_with_gridins.csv and CHANGELOG.csv."""
import csv, json, glob, os, sys
H = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(H, '..', '..', '..'))
rows = list(csv.DictReader(open(os.path.join(H, 'source_audited.csv'), newline='', encoding='utf-8')))
cols = list(rows[0].keys())
by = {r['code']: r for r in rows}
orig = {r['code']: dict(r) for r in rows}
log = []
def load(p):
    if p.endswith('.json'): return json.load(open(p, encoding='utf-8'))
    g = {'CUR': by, 'HERE': H}; exec(open(os.path.join(H, 'hinthelp.py'), encoding='utf-8').read(), g); exec(open(p, encoding='utf-8').read(), g); return g['P']
for p in sorted(glob.glob(os.path.join(H, 'patches', '*.json')) + glob.glob(os.path.join(H, 'patches', '*.py'))):
    for code, ch in load(p).items():
        if code not in by: sys.exit(f'{p}: unknown code {code}')
        why = ch.get('_why', '')
        for f, v in ch.items():
            if f.startswith('_'): continue
            if f not in cols: sys.exit(f'{p}: {code}: unknown field {f}')
            if by[code][f] != v:
                log.append([os.path.basename(p), code, f, by[code][f], v, why])
                by[code][f] = v
out = os.path.join(ROOT, 'data', 'satlyprep_all_questions_with_gridins.csv')
with open(out, 'w', newline='', encoding='utf-8') as fh:
    w = csv.DictWriter(fh, fieldnames=cols, lineterminator='\n'); w.writeheader(); w.writerows(rows)
with open(os.path.join(H, 'CHANGELOG.csv'), 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh, lineterminator='\n'); w.writerow(['patch', 'code', 'field', 'old', 'new', 'reason']); w.writerows(log)
changed = {l[1] for l in log}
print(f'{len(log)} field changes across {len(changed)} items -> {out}')
