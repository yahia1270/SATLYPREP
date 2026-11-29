import re
def spans(s):
    out=[];i=0;inm=False;st=0
    while i<len(s):
        if s.startswith('\\$',i): i+=2;continue
        if s.startswith('$$',i): 
            if inm: out.append(s[st:i]); inm=False
            else: inm=True; st=i+2
            i+=2;continue
        if s[i]=='$':
            if inm: out.append(s[st:i]); inm=False
            else: inm=True; st=i+1
        i+=1
    if inm: out.append('<<UNCLOSED>>'+s[st:])
    return out
WORD=re.compile(r'(?<![\\a-zA-Z])[a-zA-Z]{3,}')
OK={'text','frac','sqrt','cdot','times','left','right','leq','geq','div','neq','pm','pi','circ','dfrac','approx','mathrm','quad','infty','ldots','cdots','Rightarrow','end','begin','cases','array','sin','cos','tan','log','dots','qquad','overline','angle','triangle','degree','boxed','hline'}
def bad(s):
    res=[]
    for sp in spans(s):
        if sp.startswith('<<UNCLOSED>>'): res.append(sp[:60]);continue
        t=re.sub(r'\\(text|mathrm|textbf)\{[^}]*\}','',sp)
        ws=[w for w in WORD.findall(t) if w not in OK]
        if ws: res.append(sp[:70])
    return res
