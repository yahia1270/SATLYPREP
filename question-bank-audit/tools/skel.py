import re
def skel(s):
    s=re.sub(r'\\left|\\right','',s)
    s=re.sub(r'\d+(\.\d+)?','#',s)
    s=re.sub(r'[+\-]',' ',s)
    s=re.sub(r'\b[a-z]\b','v',s)   # single-letter vars
    s=re.sub(r'\s+',' ',s).strip().lower()
    return s
