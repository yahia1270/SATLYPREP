import csv,collections,sys,re
B={r['code']:r for r in csv.DictReader(open('../../../data/satlyprep_all_questions_with_gridins.csv'))}
hc=collections.Counter(r['hint'+L].strip() for r in B.values() for L in 'ABCD' if r['hint'+L].strip())
gen={h for h,n in hc.items() if n>=10}
left=[c for c,r in B.items() if r['subjectSlug']=='math' and r['questionType']=='multiple_choice' and sum(1 for L in 'ABCD' if L!=r['correctChoice'] and r['hint'+L].strip() in gen)>=2]
left.sort()
a,b=int(sys.argv[1]),int(sys.argv[2])
print(len(left))
for c in left[a:b]:
  r=B[c]; k=r['correctChoice']
  need=[L for L in 'ABCD' if L!=k and r['hint'+L].strip() in gen]
  print(f"## {c} | {(r['passageText']+' '+r['promptText']).strip()[:400]}".replace('\n',' '))
  print('   '+'  '.join(('*' if L==k else ('?' if L in need else ''))+L+') '+r['choice'+L][:60] for L in 'ABCD'))
