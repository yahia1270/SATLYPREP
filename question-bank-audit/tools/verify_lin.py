import pandas as pd,re,sys,sympy as sp
sys.path.insert(0,'.')
from tex import P,val
d=pd.read_csv(sys.argv[1],dtype=str,keep_default_na=False,encoding='utf-8-sig')
ok=bad=skip=0
for _,r in d.iterrows():
    q=r.passageText+' '+r.promptText
    eqs=[m for m in re.findall(r'\$([^$]*=[^$]*)\$',q) if m.count('=')==1 and '\\ne' not in m]
    if len(eqs)!=1: skip+=1;continue
    e=eqs[0]
    try:
        L,R=e.split('=')
        syms=(P(L)-P(R)).free_symbols
    except Exception as ex: skip+=1;continue
    if len(syms)!=1: skip+=1;continue
    v=list(syms)[0]
    sol=sp.solve(sp.Eq(P(L),P(R)),v)
    m=re.search(r'value of \$([^$]+)\$',r.promptText)
    target=v
    if m:
        try: target=P(m.group(1),{str(v):v})
        except: pass
    vals=[sp.nsimplify(target.subs(v,s)) for s in sol] if sol else []
    cv=val(r['choice'+r.correctChoice])
    if cv is None or not vals: skip+=1;continue
    good=any(sp.simplify(cv-x)==0 for x in vals)
    others=[x for x in 'ABCD' if x!=r.correctChoice and val(r['choice'+x]) is not None and any(sp.simplify(val(r['choice'+x])-y)==0 for y in vals)]
    if good and not others: ok+=1
    else: bad+=1; print('MISMATCH',r.code,e,'target',target,'->',vals,'key',r['choice'+r.correctChoice],'others',others)
print('ok',ok,'bad',bad,'skip',skip)
