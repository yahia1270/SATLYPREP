import csv,sys
B=list(csv.DictReader(open('../../../data/satlyprep_all_questions_with_gridins.csv')))
bad=[]
for r in B:
  if r['subjectSlug']!='reading-writing' or r['topicSlug'] in ('boundaries','form-structure-and-sense','transitions','words-in-context'): continue
  k=r['correctChoice']; kl=len(r['choice'+k]); ol=max(len(r['choice'+L]) for L in 'ABCD' if L!=k)
  if kl>=1.3*ol: bad.append(r['code'])
print(len(bad),' '.join(bad[:400]) if '-v' in sys.argv else '')
