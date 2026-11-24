import sys,re,sympy as sp
sys.path.insert(0,'.'); sys.path.insert(0,'gen')
from tex import P
import spec2 as spec
x,y,k,c=sp.symbols('x y k c')
L={'x':x,'y':y,'k':k,'c':c}
def mexpr(s): return re.findall(r'\$([^$]+)\$',s)
def num(t):
    t=t.strip().strip('$')
    return sp.nsimplify(P(t))
def chk_equiv(q,l):
    mt=re.search(r'equivalent to \$([^$]+)\$',q.prompt); target=mt.group(1) if mt else mexpr(q.prompt)[0]
    if 'x > 0' in q.prompt: L['x']=sp.Symbol('x',positive=True)
    else: L['x']=x
    T=P(target,L)
    res=[]
    for X in 'ABCD':
        ch=l['choice'+X].strip('$')
        C=P(ch,L)
        eq=sp.simplify(sp.expand(T-C))==0
        res.append(eq==(l['correctChoice']==X))
    L['x']=x
    return all(res)
def sols_of(q):
    e=[m for m in mexpr(q.prompt) if '=' in m][0]
    lhs,rhs=e.split('=')
    if '|' in lhs:
        inner=lhs.strip().strip('|')
        I=P(inner,L); R=P(rhs,L)
        return set(sp.solve(I-R,x))|set(sp.solve(I+R,x))
    if 'sqrt' in lhs:
        Lh=P(lhs,L);R=P(rhs,L)
        return {s for s in sp.solve(sp.Eq(Lh**2,R**2),x) if sp.simplify(Lh.subs(x,s)-R.subs(x,s))==0}
    return set(sp.solve(sp.Eq(P(lhs,L),P(rhs,L)),x))
def parse_choice_set(t):
    t=t.replace('$','')
    if 'only' in t: return {sp.nsimplify(P(t.replace('only','')))}
    if 'no solutions' in t: return set()
    if '\\pm' in t:
        a,b=t.replace('x =','').split('\\pm'); A=P(a);B=P(b); return {sp.simplify(A+B),sp.simplify(A-B)}
    parts=t.split(' and ')
    return {sp.nsimplify(P(p)) for p in parts}
bad=0;n=0
for _t in ['EM','NES','NF']: setattr(spec,_t+'_ALL',spec.build(_t))
for name in ['EM','NES','NF']:
    for q in getattr(spec,name+'_ALL'):
        l=q.layout('X'); ok=None
        try:
            if name=='EM' and q.fam!='em_coef_match': ok=chk_equiv(q,l)
            elif q.fam=='em_coef_match':
                e=mexpr(q.prompt)[0]; a,b=e.split('=')
                kk=sp.solve(sp.Poly(sp.expand(P(a,L)-P(b,L)),x).coeffs(),k)
                kv=kk[k] if isinstance(kk,dict) else kk[0]
                ok=all((num(l['choice'+X])==kv)==(l['correctChoice']==X) for X in 'ABCD')
            elif q.fam in ('nes_factor_solve','nes_nonmonic','nes_sqrt','nes_rational','nes_abs','nes_exp_eq','nes_sqrt_extraneous','nes_quad_formula'):
                S={sp.nsimplify(s) for s in sols_of(q)}
                ok=all((parse_choice_set(l['choice'+X])=={sp.simplify(s) for s in S})==(l['correctChoice']==X) for X in 'ABCD')
            elif q.fam=='nes_intersect':
                line=mexpr(q.prompt)[2].split('=')[1]; S=set(sp.solve(x**2-P(line,L),x))
                ok=all((parse_choice_set(l['choice'+X])==S)==(l['correctChoice']==X) for X in 'ABCD')
            elif q.fam=='nes_circle_line':
                r2=int(mexpr(q.prompt)[1].split('=')[1]); kk=int(mexpr(q.prompt)[2].split('=')[1]); S=set(sp.solve(x**2+kk**2-r2,x))
                ok=all((parse_choice_set(l['choice'+X])==S)==(l['correctChoice']==X) for X in 'ABCD')
            elif q.fam=='nes_sum_solutions':
                e=mexpr(q.prompt)[0].split('=')[0]; v=sum(sp.solve(P(e,L),x))
                ok=all((num(l['choice'+X])==sp.nsimplify(v))==(l['correctChoice']==X) for X in 'ABCD')
            elif q.fam=='nes_tangent':
                par=P(mexpr(q.prompt)[1].split('=')[1],L); ln=P(mexpr(q.prompt)[2].split('=')[1],L)
                d=sp.discriminant(sp.expand(par-ln),x); kv=sp.solve(d,k)[0]
                ok=all((num(l['choice'+X])==kv)==(l['correctChoice']==X) for X in 'ABCD')
            elif q.fam=='nes_no_real':
                e=P(mexpr(q.prompt)[0].split('=')[0],L); d=sp.discriminant(e,x)
                least=min(i for i in range(-60,200) if d.subs(c,i)<0)
                ok=all((num(l['choice'+X])==least)==(l['correctChoice']==X) for X in 'ABCD')
            elif q.fam=='nes_circle_radius':
                e=mexpr(q.prompt)[1]; a,b=e.split('='); ex=sp.expand(P(a,L)-P(b,L))
                cx=-ex.coeff(x,1)/2; cy=-ex.coeff(y,1)/2; r=sp.sqrt(cx**2+cy**2-ex.subs({x:0,y:0}))
                ok=all((num(l['choice'+X])==r)==(l['correctChoice']==X) for X in 'ABCD')
            elif name=='NF':
                defs={}
                for mm in mexpr(q.prompt):
                    m2=re.match(r'\s*([fgN])\(x\)\s*=\s*(.+)',mm)
                    if m2 and 'f(x - ' not in mm and 'f(x + ' not in mm: defs[m2.group(1)]=sp.Lambda(x,P(m2.group(2),L))
                fam=q.fam
                if fam in('nf_eval',):
                    a=int(re.search(r'f\((-?\d+)\)\$\?',q.prompt).group(1)); v=defs['f'](a)
                elif fam=='nf_composition':
                    a=int(re.search(r'g\((-?\d+)\)\)',q.prompt).group(1)); v=defs['f'](defs['g'](a))
                elif fam=='nf_transform':
                    m3=re.search(r'g\(x\) = f\(x ([+-]) (\d+)\) ([+-]) (\d+)',q.prompt)
                    h=int(m3.group(2))*(1 if m3.group(1)=='+' else -1); kk=int(m3.group(4))*(1 if m3.group(3)=='+' else -1)
                    v=defs['f'](h)+kk
                elif fam in('nf_min_standard','nf_extreme_vf','nf_factored_extreme'):
                    f=defs['f'](x); cp=sp.solve(sp.diff(f,x),x)[0]; v=f.subs(x,cp)
                elif fam in('nf_vertex_vf','nf_vertex_std'):
                    f=defs['f'](x) if 'f' in defs else P(mexpr(q.prompt)[1].split('=')[1],L); cp=sp.solve(sp.diff(f,x),x)[0]; v=(cp,f.subs(x,cp))
                    ok=all((tuple(sp.nsimplify(P(t)) for t in l['choice'+X].strip('$()').split(','))==v)==(l['correctChoice']==X) for X in 'ABCD')
                elif fam=='nf_zeros':
                    S=set(sp.solve(defs['f'](x),x)); ok=all((parse_choice_set(l['choice'+X])==S)==(l['correctChoice']==X) for X in 'ABCD')
                elif fam=='nf_find_a':
                    ms=re.findall(r'\((-?\d+), (-?\d+)\)',q.prompt); (h,kk),(x1,y1)=[(int(a),int(b)) for a,b in ms[:2]]
                    v=sp.Rational(y1-kk,(x1-h)**2)
                elif fam=='nf_exp_two_points':
                    nums=[int(t) for t in re.findall(r'f\((\d+)\) = (\d+)',q.prompt) for t in t]; a=nums[1]; x1,y1=nums[2],nums[3]
                    x2=int(re.search(r'value of \$f\((\d+)\)',q.prompt).group(1)); b=sp.Rational(y1,a)**sp.Rational(1,x1); v=a*b**x2
                elif fam=='nf_exp_eval':
                    m3=re.search(r'P\(t\) = (\d+)\((\d+)\)\^t',q.prompt); t=int(re.search(r'value of \$P\((\d+)\)',q.prompt).group(1)); v=int(m3.group(1))*int(m3.group(2))**t
                else: v=None
                if v is not None and ok is None and not isinstance(v,tuple):
                    ok=all((num(l['choice'+X])==sp.nsimplify(v))==(l['correctChoice']==X) for X in 'ABCD')
        except Exception as ex:
            print('ERR',q.fam,q.prompt[:80],ex); bad+=1; continue
        if ok is None: continue
        n+=1
        if not ok: bad+=1; print('FAIL',q.fam,q.prompt[:100],[l['choice'+X] for X in 'ABCD'],l['correctChoice'])
print('verified',n,'bad',bad)
