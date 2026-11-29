import csv,sys
rows=list(csv.DictReader(open('../../../data/satlyprep_all_questions_with_gridins.csv')))
bad=[]
for r in rows:
  if r['subjectSlug']!='reading-writing' or r['topicSlug'] in ('boundaries','form-structure-and-sense','transitions','words-in-context'): continue
  k=r['correctChoice']; kl=len(r['choice'+k]); ds=[(len(r['choice'+L]),L) for L in 'ABCD' if L!=k]; ol,LL=max(ds)
  if r['domainSlug']=='standard-english-conventions' or r['code'].startswith(('RW-BND','RW-FSS','RW-TRN-X')): pass
  if kl>=1.3*ol: bad.append((r,LL,int(kl/1.3)+1))
a,b=int(sys.argv[1]),int(sys.argv[2])
for r,LL,need in bad[a:b]:
  print(f"{r['code']} need>={need} | {r['passageText'][:110].replace(chr(10),' ')}")
  for L in 'ABCD':
    if L!=r['correctChoice']: print(f"  {L}{'#' if L==LL else ''}: {r['choice'+L]}")
  print(f"  *{r['correctChoice']}: {r['choice'+r['correctChoice']]}")
