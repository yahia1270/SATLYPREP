import re,sys,sympy as sp
sys.path.insert(0,'.');sys.path.insert(0,'gen')
from tex import P,val
from fmt import fr
from fractions import Fraction as F
def tofr(v):
    v=sp.nsimplify(v); return F(int(sp.numer(v)),int(sp.denom(v)))
def ltx(v):
    return fr(tofr(v))
def single_eq(r):
    q=r['passageText']+' '+r['promptText']
    eqs=[m for m in re.findall(r'\$([^$]*=[^$]*)\$',q) if m.count('=')==1 and '\\ne' not in m and not re.match(r'\s*[a-z]\s*=\s*-?\d+\s*$',m)]
    if len(eqs)!=1: return None
    L,R=eqs[0].split('=')
    try:
        Le,Re=P(L),P(R)
    except Exception: return None
    syms=(Le-Re).free_symbols
    if len(syms)!=1: return None
    v=list(syms)[0]
    if not re.search(r'(value of|solution|satisf|solve)\b',r['promptText'],re.I): return None
    m=re.search(r'value of \$([^$]+)\$',r['promptText'])
    if m and m.group(1).strip()!=str(v): return None   # asks for an expression; skip
    return v,Le,Re,eqs[0]
def check_hint(r,X):
    s=single_eq(r)
    if not s: return None
    v,Le,Re,e=s
    c=val(r['choice'+X].replace('\\$',''))
    if c is None: return None
    try:
        a=Le.subs(v,c); b=Re.subs(v,c)
        if sp.simplify(a-b)==0: return None
        return f"Check this value in the original equation: with ${v} = {ltx(c)}$, the left side is ${ltx(a)}$ but the right side is ${ltx(b)}$, so they are not equal."
    except Exception: return None
