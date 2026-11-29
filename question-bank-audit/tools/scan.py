import sys
import pandas as pd, re, collections
d=pd.read_csv(sys.argv[1] if len(sys.argv)>1 else 'orig.csv',dtype=str,keep_default_na=False,encoding='utf-8-sig')
L='ABCD'
issues=collections.defaultdict(list)
def dollars_ok(s):
    s2=s.replace('\\$','')
    return s2.count('$')%2==0
def braces_ok(s):
    n=0
    for i,c in enumerate(s):
        if c=='{' and (i==0 or s[i-1]!='\\'): n+=1
        elif c=='}' and (i==0 or s[i-1]!='\\'): n-=1
        if n<0: return False
    return n==0
for _,r in d.iterrows():
    c=r.code
    for f in ['promptText','passageText','explanation']+['choice'+x for x in L]+['hint'+x for x in L]:
        s=r[f]
        if not dollars_ok(s): issues['unbalanced $ in '+f].append(c)
        if not braces_ok(s): issues['unbalanced braces in '+f].append(c)
        if re.search(r'\s{2,}',s): issues['double space '+f].append(c)
    ch=[r['choice'+x].strip() for x in L]
    if len(set(ch))<4: issues['duplicate choices'].append(c)
    if any(x=='' for x in ch): issues['empty choice'].append(c)
    cc=r.correctChoice
    if r['hint'+cc].strip(): issues['hint on correct choice'].append(c)
    for x in L:
        if x!=cc and not r['hint'+x].strip(): issues['missing hint for wrong choice'].append(c)
    # choice formatting consistency: all in $..$ or none
    wrapped=[x.startswith('$') and x.endswith('$') for x in ch]
    if 0<sum(wrapped)<4: issues['mixed choice formatting'].append(c)
    if len(r.explanation)<60: issues['short explanation'].append(c)
