import pandas as pd,re,sys
RULES=[
 (r"x- and y-values|ordered pair|correct order", lambda q,ch: '(' in ch and ',' in ch),
 (r"both equations|each one|each inequality in the system|test it in both|neither condition alone|alternatives", lambda q,ch: re.search(r'system|both|and \$|two equations|items|tickets|coins|cars|chickens|sold|bought|total',q,re.I)),
 (r"inequality|symbol|reverse|endpoint|boundary|at least|at most|more than", lambda q,ch: re.search(r'\\le|\\ge|<|>|at least|at most|no more|more than|less than|exceed|budget|greatest|least|integer',q+ch,re.I)),
 (r"percent|%", lambda q,ch: '%' in q),
 (r"distance formula", lambda q,ch: 'distance' in q),
 (r"parenthes|distribut|multiplier reach", lambda q,ch: re.search(r'\d\(|\)\(|[a-z]\(|-\(|\$\(',q)),
 (r"fraction|denominator", lambda q,ch: 'frac' in q+ch),
 (r"solving for y|coefficient of y|divide every term by the coefficient of y", lambda q,ch: 'y' in q),
 (r"slope|y-intercept|initial amount from the rate|linear model", lambda q,ch: re.search(r'slope|line|intercept|graph|linear|rate|each|per|f\(x\)|model',q,re.I)),
 (r"one-time|starting amount|fee", lambda q,ch: re.search(r'fee|start|initial|one-time|already|holds|contains|deposit',q,re.I)),
 (r"equals sign", lambda q,ch: '=' in q and not re.search(r'\\le|\\ge|<|>',q)),
 (r"round|whole[- ]number", lambda q,ch: re.search(r'whole|integer|greatest|least|how many',q,re.I)),
 (r"composition|inner function", lambda q,ch: re.search(r'f\(f|g\(f|f\(g',q)),
 (r"perpendicular|parallel", lambda q,ch: re.search(r'perpendicular|parallel',q)),
 (r"consecutive", lambda q,ch: 'consecutive' in q),
]
def flagged(r):
    q=r.passageText+' '+r.promptText
    ch=' '.join(r['choice'+x] for x in 'ABCD')
    out=[]
    for X in 'ABCD':
        h=r['hint'+X]
        if not h: continue
        for pat,ok in RULES:
            if re.search(pat,h,re.I) and not ok(q,ch):
                out.append(X); break
    return out
if __name__=='__main__':
    d=pd.read_csv('orig.csv',dtype=str,keep_default_na=False,encoding='utf-8-sig')
    d=d[d.code.str.match('M-(LEIOV|LEITV|LF|LI|SOTLE)-')]
    tot=0;qs=0
    for _,r in d.iterrows():
        f=flagged(r)
        if f: qs+=1;tot+=len(f)
    print('flagged hints',tot,'in questions',qs)
