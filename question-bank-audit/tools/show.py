import pandas as pd, sys
d=pd.read_csv(sys.argv[1] if sys.argv[1].endswith('.csv') else 'orig.csv',dtype=str,keep_default_na=False,encoding='utf-8-sig').set_index('code')
codes=[a for a in sys.argv[1:] if not a.endswith('.csv')]
for c in codes:
    r=d.loc[c]
    print(f"=== {c} [{r.difficulty}] {r.topicSlug}")
    if r.passageText: print("PASSAGE:",r.passageText)
    print("Q:",r.promptText)
    for x in 'ABCD': print(f" {x}{'*' if r.correctChoice==x else ' '} {r['choice'+x]}  || {r['hint'+x]}")
    print("EXP:",r.explanation)
