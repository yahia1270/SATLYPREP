"""LaTeX formatting helpers shared by the generators."""
from fractions import Fraction as F
import math


def fr(v, dollar=False):
    """Format a rational number as LaTeX (no surrounding $)."""
    v = F(v)
    if v.denominator == 1:
        s = str(v.numerator)
    else:
        sign = '-' if v < 0 else ''
        s = f"{sign}\\frac{{{abs(v.numerator)}}}{{{v.denominator}}}"
    return f"${s}$" if dollar else s


def m(s):
    return f"${s}$"


def coef(c, var, first=False):
    """Term c*var with sign handling. var may be '' for constants."""
    c = F(c)
    if c == 0:
        return ''
    neg = c < 0
    a = abs(c)
    if var and a == 1:
        body = var
    else:
        body = fr(a) + var
    if first:
        return ('-' if neg else '') + body
    return (' - ' if neg else ' + ') + body


def poly(cs, var='x'):
    """cs = [a_n, ..., a_0] highest degree first."""
    n = len(cs) - 1
    out = ''
    for i, c in enumerate(cs):
        d = n - i
        v = '' if d == 0 else (var if d == 1 else f"{var}^{{{d}}}" if d > 9 else f"{var}^{d}")
        t = coef(c, v, first=(out == ''))
        out += t
    return out or '0'


def lin(r, var='x'):
    """(var - r) written nicely: x - 3, x + 3, x."""
    r = F(r)
    if r == 0:
        return var
    return f"{var} - {fr(r)}" if r > 0 else f"{var} + {fr(-r)}"


def plus(v):
    """' + 3' or ' - 3' for appending a constant."""
    v = F(v)
    if v == 0:
        return ''
    return f" + {fr(v)}" if v > 0 else f" - {fr(-v)}"


def paren(v):
    v = F(v)
    return f"({fr(v)})" if v < 0 else fr(v)


def sqrt_simplify(n):
    """Return (outside, inside) with sqrt(n) = outside*sqrt(inside)."""
    out, ins = 1, n
    k = 2
    while k * k <= ins:
        while ins % (k * k) == 0:
            ins //= k * k
            out *= k
        k += 1
    return out, ins


def sq(a, x):
    """a(x)^2 for substitution displays: coefficient 1 -> (x)^2, -1 -> -(x)^2."""
    a = F(a)
    A = '' if a == 1 else ('-' if a == -1 else fr(a))
    return f"{A}({fr(x)})^2"


def lead(a):
    a = F(a)
    return '' if a == 1 else ('-' if a == -1 else fr(a))
