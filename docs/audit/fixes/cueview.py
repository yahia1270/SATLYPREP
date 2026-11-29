import csv,sys
B=list(csv.DictReader(open('../../../data/satlyprep_all_questions_with_gridins.csv')))
bad=[]
for r in B:
  if r['subjectSlug']!='reading-writing' or r['topicSlug'] in ('boundaries','form-structure-and-sense','transitions','words-in-context'): continue
  k=r['correctChoice']; kl=len(r['choice'+k]); ol=max(len(r['choice'+L]) for L in 'ABCD' if L!=k)
  if kl>=1.3*ol: bad.append(r)
import glob,re
done=set()
for p in glob.glob('patches/13_*.py'): done|=set(re.findall(r"C\('([A-Z0-9-]+)'",open(p).read()))
skip='--all' not in sys.argv
if skip: bad=[r for r in bad if r['code'] not in done]
a,b=int(sys.argv[1]),int(sys.argv[2]); print(len(bad))
for r in bad[a:b]:
  k=r['correctChoice']
  p=r['passageText'].replace('\n',' ')
  print(f"=== {r['code']} | {p[:420]}")
  print('Q:',r['promptText'][:120])
  for L in 'ABCD': print(('*' if L==k else ' ')+L+':',r['choice'+L])
