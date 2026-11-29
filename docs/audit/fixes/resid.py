import csv,sys
rows=list(csv.DictReader(open('../../../data/satlyprep_all_questions_with_gridins.csv')))
codes=sys.argv[1:]
for r in rows:
  if r['code'] not in codes: continue
  k=r['correctChoice']; kl=len(r['choice'+k]); need=int(kl/1.3)+1
  print(f"=== {r['code']} key={kl} need>={need}")
  for L in 'ABCD': print(f"{'*' if L==k else ' '}{L}({len(r['choice'+L])}): {r['choice'+L]}")
