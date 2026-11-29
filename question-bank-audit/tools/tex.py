import re, sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, implicit_multiplication_application, convert_xor
T=standard_transformations+(implicit_multiplication_application,convert_xor)
def brace(s,i):
    # s[i]=='{' return content,end
    n=0
    for j in range(i,len(s)):
        if s[j]=='{': n+=1
        elif s[j]=='}':
            n-=1
            if n==0: return s[i+1:j], j+1
    raise ValueError
def tex2py(s):
    s=s.strip().strip('$')
    s=s.replace('\\left','').replace('\\right','').replace('\\dfrac','\\frac').replace('\\tfrac','\\frac')
    s=s.replace('\\cdot','*').replace('\\times','*').replace('\\div','/').replace('\\,','').replace('\\ ','')
    out='';i=0
    while i<len(s):
        if s.startswith('\\frac',i):
            a,j=brace(s,i+5); b,k=brace(s,j)
            out+='(('+tex2py(a)+')/('+tex2py(b)+'))'; i=k; continue
        if s.startswith('\\sqrt[',i):
            j=s.index(']',i); n=s[i+6:j]; a,k=brace(s,j+1)
            out+='(('+tex2py(a)+')**(1/('+n+')))'; i=k; continue
        if s.startswith('\\sqrt',i):
            a,k=brace(s,i+5); out+='sqrt('+tex2py(a)+')'; i=k; continue
        if s[i]=='^':
            if s[i+1]=='{': a,k=brace(s,i+1); out+='**('+tex2py(a)+')'; i=k; continue
            out+='**'+s[i+1]; i+=2; continue
        if s[i] in '{}': out+='(' if s[i]=='{' else ')'; i+=1; continue
        out+=s[i]; i+=1
    return out
def P(s,loc=None):
    return parse_expr(tex2py(s),transformations=T,local_dict=loc or {})
def val(choice):
    try:
        c=choice.strip().replace('\\$','')
        return sp.nsimplify(P(c))
    except Exception: return None
