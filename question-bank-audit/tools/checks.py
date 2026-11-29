import pandas as pd,re,sys
from fractions import Fraction
f=sys.argv[1] if len(sys.argv)>1 else 'orig.csv'
d=pd.read_csv(f,dtype=str,keep_default_na=False,encoding='utf-8-sig')
def norm(s):
    s=s.strip().strip('$').strip()
    s=re.sub(r'\\dfrac','\\frac',s); s=re.sub(r'\\left|\\right','',s)
    s=s.replace(' ','').replace('−','-')
    return s
def num(s):
    s=norm(s)
    m=re.fullmatch(r'(-?)\\frac\{(-?\d+)\}\{(\d+)\}',s)
    if m: return Fraction(int(m.group(2)),int(m.group(3)))*(-1 if m.group(1) else 1)
    m=re.fullmatch(r'-?\d+(\.\d+)?',s.replace(',',''))
    if m: return Fraction(s.replace(',',''))
    return None
rep=[]
for _,r in d.iterrows():
    c=r.code; cc=r.correctChoice; ans=r['choice'+cc]
    e=norm(r.explanation)
    a=norm(ans)
    # consistency: correct answer string appears in explanation
    if a and a not in e:
        v=num(ans)
        found=False
        if v is not None:
            for t in re.findall(r'-?\d+(?:\.\d+)?',e.replace(',','')):
                if Fraction(t)==v: found=True;break
        if not found: rep.append((c,'answer not in explanation',ans))
    # any wrong choice value appears as final value in last sentence?
    last=re.split(r'(?<=[.])\s+',r.explanation.strip())[-1]
    for x in 'ABCD':
        if x==cc: continue
        h=r['hint'+x]
        # leakage: hint contains correct answer value
        if a and len(a)>=2 and a in norm(h): rep.append((c,'hint'+x+' contains answer',ans))
    # arithmetic: a op b = c
    for m in re.finditer(r'(?<![\w^{.])(-?\d+(?:\.\d+)?)\s*(\\times|\\cdot|\+|-|\\div|/)\s*(\d+(?:\.\d+)?)\s*=\s*(-?\d+(?:\.\d+)?)(?![\d.^/])',r.explanation):
        x,op,y,z=m.groups()
        pre=r.explanation[max(0,m.start()-2):m.start()]
        if re.search(r'[\w)}^]\s?$',pre) and not pre.endswith('$'): continue
        X,Y,Z=Fraction(x),Fraction(y),Fraction(z)
        v={'\\times':X*Y,'\\cdot':X*Y,'+':X+Y,'-':X-Y,'\\div':X/Y if Y else None,'/':X/Y if Y else None}[op]
        if v is not None and v!=Z: rep.append((c,'arith?',m.group(0)))
for t in rep: print(*t)
print(len(rep))
