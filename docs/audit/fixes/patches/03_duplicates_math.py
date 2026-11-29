# Batch 03: exact / effective / near-duplicate MATH items regenerated with new numbers.
# Every value is computed (not typed) so keys, choices, explanations and hints agree.
import re, math
from fractions import Fraction as Fr
P = {}
WHY = 'Duplicate/near-duplicate of {other}: regenerated with new numbers; hints made item-specific.'

def sgn(n):  # "+ n" / "- n" for display
    return f'+ {n}' if n >= 0 else f'- {-n}'

def place(correct, distractors, letter):
    """Put correct at `letter`, distractors in the other slots (in given order)."""
    out, it = {}, iter(distractors)
    for L in 'ABCD':
        out[L] = correct if L == letter else next(it)
    return out

def used(pattern):
    return {m.groups() for r in CUR.values() for m in [re.search(pattern, r['promptText'])] if m}

# 1. Circle meets horizontal line
circ_used = used(r'x\^2 \+ y\^2 = (\d+)\$ intersects the line \$y = (-?\d+)\$')
def circle_line(code, R2, k, other):
    x = int(math.isqrt(R2 - k * k)); r = int(math.isqrt(R2)); assert x * x + k * k == R2 and r * r == R2
    assert (str(R2), str(k)) not in circ_used and (str(R2), str(-k)) not in circ_used
    rk = abs(r - abs(k))
    opts = sorted({x * x, x, rk, abs(k)} - {x})
    allv = sorted(opts + [x]); key = 'ABCD'[allv.index(x)]
    ch = {L: f'${-v}$ and ${v}$' for L, v in zip('ABCD', allv)}
    H = {}
    for L, v in zip([L for L in 'ABCD' if L != key], opts):
        if v == x * x: H[L] = f'${x*x}$ is $x^2$. Take the square root of both sides: $x = \\pm\\sqrt{{{x*x}}}$.'
        elif v == abs(k): H[L] = f'${abs(k)}$ comes from the line $y = {k}$; it is the $y$-coordinate of both points. Substitute it into the circle\'s equation to find $x$.'
        else: H[L] = f'${rk}$ is $\\sqrt{{{R2}}} - {abs(k)}$. Subtracting before squaring is not valid: $x^2 = {R2} - ({k})^2 = {x*x}$.'
    d = dict(promptText=f'In the $xy$-plane, the graph of $x^2 + y^2 = {R2}$ intersects the line $y = {k}$ at two points. What are the $x$-coordinates of these points?',
        explanation=f'Substitute $y = {k}$ into the circle\'s equation: $x^2 + ({k})^2 = {R2}$. Since $({k})^2 = {k*k}$, this gives $x^2 = {R2} - {k*k} = {x*x}$. Take the square root of both sides: $x = {x}$ or $x = {-x}$. So the $x$-coordinates are ${-x}$ and ${x}$.',
        correctChoice=key, hintA='', hintB='', hintC='', hintD='', _why=WHY.format(other=other))
    for L in 'ABCD': d['choice' + L] = ch[L]
    for L, h in H.items(): d['hint' + L] = h
    P[code] = d
circle_line('M-NES-156', 400, 12, 'M-NES-155')   # x = 16
circle_line('M-NES-153', 841, 20, 'M-NES-152')   # x = 21
circle_line('M-NES-159', 225, -9, 'M-NES-097')   # x = 12
circle_line('M-NES-154', 1369, 12, 'M-NES-096')  # x = 35
circle_line('M-NES-158', 900, -18, 'M-NES-077')  # x = 24

# 2. Quadratic formula, x^2 + bx + c with b even
def quad(code, b, c, other):
    p = Fr(-b, 2); disc4 = b * b // 4 - c          # roots p +- sqrt(disc4)
    q, s = 1, disc4
    for f in range(int(math.isqrt(disc4)), 1, -1):
        if disc4 % (f * f) == 0: q, s = f, disc4 // (f * f); break
    assert s > 1
    rt = (lambda qq: (f'{qq}\\sqrt{{{s}}}' if qq != 1 else f'\\sqrt{{{s}}}'))
    P0 = int(p)
    corr = f'$x = {P0} \\pm {rt(q)}$'
    dA = f'$x = {-P0} \\pm {rt(q)}$'; dB = f'$x = {-b} \\pm {rt(q)}$'; dC = f'$x = {P0} \\pm {rt(2*q)}$'
    k = CUR[code]['correctChoice']
    ch = place(corr, [dA, dB, dC], k)
    Hs = {dA: f'The first term is $-\\dfrac{{b}}{{2a}} = -\\dfrac{{{b}}}{{2}} = {P0}$. Check the sign of $b$.',
          dB: f'Divide every term of $-b \\pm \\sqrt{{b^2 - 4ac}}$ by $2a = 2$, including $-b = {-b}$.',
          dC: f'$\\sqrt{{{b*b-4*c}}} = {rt(2*q)}$, and it must also be divided by $2$, giving ${rt(q)}$.'}
    d = dict(promptText=f'What are the solutions to the equation $x^2 {sgn(b)}x {sgn(c)} = 0$?',
        explanation=(f'The equation $x^2 {sgn(b)}x {sgn(c)} = 0$ does not factor over the integers, so use the quadratic formula with $a = 1$, $b = {b}$, and $c = {c}$. '
                     f'The discriminant is $b^2 - 4ac = ({b})^2 - 4(1)({c}) = {b*b-4*c}$. So $x = \\dfrac{{{-b} \\pm \\sqrt{{{b*b-4*c}}}}}{{2}}$. '
                     f'Since $\\sqrt{{{b*b-4*c}}} = {rt(2*q)}$, divide each term by $2$: $x = {P0} \\pm {rt(q)}$.'),
        _why=WHY.format(other=other))
    for L in 'ABCD':
        d['choice' + L] = ch[L]
        if L != k: d['hint' + L] = Hs[ch[L]]
    P[code] = d
quad('M-NES-363', -8, 2, 'M-NES-358 / M-NES-167')   # 4 +- sqrt14
quad('M-NES-362', 10, -2, 'M-NES-355')              # -5 +- 3sqrt3
quad('M-NES-358', -2, -6, 'M-NES-167')              # 1 +- sqrt7
quad('M-NES-354', 8, -4, 'M-NES-166')               # -4 +- 2sqrt5

# 3. No real solutions: least integer c for ax^2 + bx + c
def disc(code, a, b, other):
    t = Fr(b * b, 4 * a); least = math.floor(t) + 1
    noFour = math.floor(Fr(b * b, a)) + 1
    boundary = math.floor(t) if t.denominator == 1 else math.ceil(t) - 1
    opts = sorted({-least, boundary, noFour} - {least})
    if len(opts) < 3: opts = sorted(set(opts) | {least + 1})
    k = CUR[code]['correctChoice']
    ch = place(f'${least}$', [f'${v}$' for v in opts], k)
    tdisp = str(t) if t.denominator == 1 else f'\\frac{{{t.numerator}}}{{{t.denominator}}}'
    H = {}
    for v in opts:
        if v == -least: H[v] = 'Solving $b^2 - 4ac < 0$ for $c$ gives $c >$ a positive number; check the direction of the inequality and the sign of your answer.'
        elif v == noFour: H[v] = f'The discriminant is $b^2 - 4ac$. Dividing ${b*b}$ by ${a}$ instead of by $4({a}) = {4*a}$ leaves out the factor of $4$.'
        elif t.denominator == 1 and v == int(t): H[v] = f'With $c = {v}$, the discriminant is exactly $0$, which gives one real solution. It must be negative.'
        else: H[v] = f'Test $c = {v}$: the discriminant ${b*b} - {4*a}({v}) = {b*b-4*a*v}$ is not negative, so the equation has real solutions.'
    d = dict(promptText=f'The equation ${a}x^2 {sgn(b)}x + c = 0$, where $c$ is a constant, has no real solutions. What is the least possible integer value of $c$?',
        explanation=(f'A quadratic equation has no real solutions when its discriminant is negative: $b^2 - 4ac < 0$. Here the coefficients are ${a}$, ${b}$, and $c$, '
                     f'so $({b})^2 - 4({a})c < 0$. This gives ${b*b} < {4*a}c$, so $c > {tdisp}$. The least integer greater than ${tdisp}$ is ${least}$.'),
        _why=WHY.format(other=other))
    for L in 'ABCD':
        d['choice' + L] = ch[L]
    for L in 'ABCD':
        if L != k: d['hint' + L] = H[int(ch[L].strip('$'))]
    P[code] = d
disc('M-NES-398', 3, 7, 'M-NES-389')    # 49/12 -> 5
disc('M-NES-387', 2, -10, 'M-NES-179')  # 100/8 = 12.5 -> 13

# 4. Downward parabola in factored form: maximum value
def nfmax(code, a, p, q, other):
    v = Fr(p + q, 2); assert v.denominator == 1; v = int(v)
    prod = (v - p) * (v - q); mx = -a * prod; f0 = -a * p * q
    lead = '-' if a == 1 else f'-{a}'
    fx = lambda z: f'(x {sgn(-z)})'
    opts = [f0, prod, v]; assert len({f0, prod, v, mx}) == 4
    opts = sorted(opts); k = CUR[code]['correctChoice']
    ch = place(f'${mx}$', [f'${o}$' for o in opts], k)
    H = {f0: f'${f0}$ is $f(0)$. The maximum occurs at the vertex, halfway between the zeros, at $x = {v}$.',
         prod: f'${prod}$ is $({v} {sgn(-p)})({v} {sgn(-q)})$ without the leading coefficient ${lead}$. Multiply by it.' if a != 1 else f'${prod}$ is $({v} {sgn(-p)})({v} {sgn(-q)})$; the leading negative sign makes the value ${mx}$.',
         v: f'${v}$ is the $x$-coordinate of the vertex. The maximum value is the output $f({v})$.'}
    d = dict(promptText=f'The function $f$ is defined by $f(x) = {lead}{fx(p)}{fx(q)}$. What is the maximum value of $f(x)$?',
        explanation=(f'The zeros of $f$ are $x = {p}$ and $x = {q}$. By symmetry, the vertex\'s $x$-coordinate is halfway between them: $\\dfrac{{{p} {sgn(q)}}}{{2}} = {v}$. '
                     f'Since the leading coefficient is negative, the vertex is the maximum. Evaluate: $f({v}) = {lead}({v-p})({v-q}) = {mx}$.'),
        _why=WHY.format(other=other))
    for L in 'ABCD':
        d['choice' + L] = ch[L]
        if L != k: d['hint' + L] = H[int(ch[L].strip('$'))]
    P[code] = d
nfmax('M-NF-431', 3, 9, 1, 'M-NF-179')    # vertex 5, max 48
nfmax('M-NF-433', 1, -3, -11, 'M-NF-177') # vertex -7, max 16

# 5. x-intercepts of factored quadratic
def nfint(code, a, p, q, other):
    lo, hi = sorted([p, q])
    lead = '' if a == 1 else str(a)
    corr = f'${lo}$ and ${hi}$'
    d1 = f'${-hi}$ and ${-lo}$'
    d2 = f'${min(-hi, a)}$ and ${max(-hi, a)}$' if a != 1 else f'${min(-lo, hi)}$ and ${max(-lo, hi)}$'
    d3 = f'${min(-lo, hi)}$ and ${max(-lo, hi)}$' if a != 1 else f'${min(lo, -hi)}$ and ${max(lo, -hi)}$'
    opts = [d1, d2, d3]; assert len({corr, *opts}) == 4
    k = CUR[code]['correctChoice']; ch = place(corr, opts, k)
    H = {d1: 'Each factor $(x - p)$ equals zero when $x = p$, so the signs of the solutions are the opposite of what you chose.',
         d2: (f'The leading coefficient ${a}$ never equals zero, so it does not give an $x$-intercept.' if a != 1 else 'Set each factor equal to zero separately; only one of these values has the correct sign.'),
         d3: 'Set each factor equal to zero separately; only one of these values has the correct sign.'}
    d = dict(promptText=f'The function $f$ is defined by $f(x) = {lead}(x {sgn(-p)})(x {sgn(-q)})$. What are the $x$-intercepts of the graph of $y = f(x)$ in the $xy$-plane? (Give the $x$-coordinates.)',
        explanation=(f'The $x$-intercepts occur where $f(x) = 0$. By the zero-product property, ${lead}(x {sgn(-p)})(x {sgn(-q)}) = 0$ when $x {sgn(-p)} = 0$ or $x {sgn(-q)} = 0$. '
                     f'Solving gives $x = {p}$ or $x = {q}$. So the $x$-intercepts have $x$-coordinates ${lo}$ and ${hi}$.'),
        _why=WHY.format(other=other))
    for L in 'ABCD':
        d['choice' + L] = ch[L]
        if L != k: d['hint' + L] = H[ch[L]]
    P[code] = d
nfint('M-NF-082', 1, 3, 11, 'M-NF-080')
nfint('M-NF-069', 3, -5, -12, 'M-NF-064')

# 6. Hand-regenerated singletons
P['M-SPR-457'] = dict(promptText=r'The system $y=x^2$ and $y=-7x$ has two solutions. What is the nonzero value of $x$?',
    correctChoice='-7', acceptedAnswers='-7',
    explanation=r'Set the expressions for $y$ equal: $x^2=-7x$. Move all terms to one side and factor: $x^2+7x=0$, so $x(x+7)=0$. The solutions are $x=0$ and $x=-7$, so the nonzero value is $-7$.',
    _why=WHY.format(other='M-SPR-448'))
P['M-SPR-441'] = dict(promptText=r'The equation $x^2-9x+c=0$ has two real roots whose sum is $k$. What is the value of $k$?',
    correctChoice='9', acceptedAnswers='9',
    explanation=r'For $x^2+bx+c=0$ with roots $r$ and $s$, the equation can be written $(x-r)(x-s)=x^2-(r+s)x+rs$, so the sum of the roots is $-b$. Here $b=-9$, so $k=9$.',
    _why=WHY.format(other='M-SPR-434'))
P['M-SPR-337'] = dict(promptText=r'What is the greatest integer value of $x$ that satisfies $-3x+4>13$?',
    correctChoice='-4', acceptedAnswers='-4',
    explanation=r'Subtract $4$ from both sides: $-3x>9$. Divide by $-3$ and reverse the inequality: $x<-3$. The greatest integer less than $-3$ is $-4$.',
    _why=WHY.format(other='M-SPR-334'))
P['M-SPR-229'] = dict(promptText=r'A line passes through the point $(2,-5)$ and has slope $3$. Its equation is $y=3x+b$. What is the value of $b$?',
    correctChoice='-11', acceptedAnswers='-11',
    explanation=r'Substitute $(2,-5)$ into $y=3x+b$: $-5=3(2)+b=6+b$. Subtract $6$ from both sides: $b=-11$.',
    _why=WHY.format(other='M-SPR-221'))
P['M-SPR-524'] = dict(promptText=r'The graph of $y=x^2+4x-21$ intersects the $x$-axis at $x=a$ and $x=b$. What is the value of $a+b$?',
    correctChoice='-4', acceptedAnswers='-4',
    explanation=r'Factor: $x^2+4x-21=(x+7)(x-3)$, so the $x$-intercepts are $-7$ and $3$, and $a+b=-7+3=-4$. (Shortcut: for $x^2+bx+c$, the sum of the roots is $-b=-4$.)',
    _why=WHY.format(other='M-SPR-070'))
P['M-SPR-581'] = dict(promptText=r'A line of best fit for a data set is $y=2.5x+6$. According to the line, what value of $x$ gives a predicted $y$ of $31$?',
    correctChoice='10', acceptedAnswers='10',
    explanation=r'Set $2.5x+6=31$. Subtract $6$ from both sides: $2.5x=25$. Divide by $2.5$: $x=10$.',
    _why=WHY.format(other='M-SPR-580'))
P['M-NES-147'] = dict(promptText=r'In the $xy$-plane, the graphs of $y = x^2$ and $y = 13x - 42$ intersect at two points. What are the $x$-coordinates of the intersection points?',
    choiceA=r'$-42$ and $13$', choiceB=r'$-7$ and $-6$', choiceC=r'$-6$ and $7$', choiceD=r'$6$ and $7$',
    explanation=r'At an intersection point, the $y$-values are equal, so set $x^2 = 13x - 42$. Move all terms to one side: $x^2 - 13x + 42 = 0$. Factor: $(x - 6)(x - 7) = 0$. So $x = 6$ or $x = 7$.',
    hintA=r'$13$ and $-42$ are the slope and $y$-intercept of the line, not intersection points. At $x = 13$, the parabola has $y = 169$ but the line has $y = 127$.',
    hintB=r'Check the signs after moving every term to one side: $x^2 - 13x + 42 = 0$. At $x = -6$, the parabola has $y = 36$ but the line has $y = -120$.',
    hintC=r'At $x = -6$, the parabola has $y = 36$ but the line has $y = -120$, so the graphs do not meet there. Recheck the sign of each factor.',
    _why=WHY.format(other='M-NES-140'))
P['M-NES-057'] = dict(promptText=r'What is the solution to the equation $\sqrt{x - 6} = 9$?',
    choiceA=r'$-87$', choiceB=r'$15$', choiceC=r'$75$', choiceD=r'$87$',
    explanation=r'Square both sides to remove the square root: $x - 6 = 9^2 = 81$. Add $6$ to both sides: $x = 87$. Check: $\sqrt{87 - 6} = \sqrt{81} = 9$, so the solution works.',
    hintA=r'Substitute $-87$: $\sqrt{-87-6}$ is not a real number. Squaring $9$ gives positive $81$.',
    hintB=r'$15$ is $9 + 6$. To undo a square root, square both sides first: $9^2 = 81$.',
    hintC=r'$75$ is $81 - 6$. After squaring, undo the $-6$ by adding $6$, not subtracting it.',
    _why=WHY.format(other='M-NES-055'))
P['M-LI-066'] = dict(promptText=r'A graph of the inequality $y \geq 2x + 3$ is drawn in the $xy$-plane. Which description is correct?',
    choiceA='Solid boundary line; shade the region above the line', choiceB='Dashed boundary line; shade the region above the line',
    choiceC='Solid boundary line; shade the region below the line', choiceD='Dashed boundary line; shade the region below the line',
    correctChoice='A',
    explanation=r'The symbol $\geq$ includes points on the line itself, so the boundary is drawn solid. Since $y$ must be greater than or equal to $2x+3$, shade the region above the line. Check with the test point $(0, 10)$: $10 \geq 3$ is true, and $(0,10)$ is above the line.',
    hintA='', hintB=r'A dashed line means points on the line are excluded, but $\geq$ includes them.',
    hintC=r'The boundary is solid, but $y \geq$ means $y$-values at or above the line, so shade above.',
    hintD=r'Both parts are reversed: $\geq$ includes the line (solid), and $y \geq$ means shade above.',
    _why=WHY.format(other='M-LI-064'))
P['M-LF-275'] = dict(promptText=r'The function $f$ is defined by $f(x) = 3x - 2$. What is the value of $f(f(2))$?',
    choiceA=r'$4$', choiceB=r'$10$', choiceC=r'$16$', choiceD=r'$34$', correctChoice='B',
    explanation=r'First, $f(2) = 3(2) - 2 = 4$. Then use $4$ as the new input: $f(4) = 3(4) - 2 = 10$. So $f(f(2)) = 10$.',
    hintA=r'$4$ is $f(2)$. Use it as the input of $f$ again: $f(4)$.', hintB='',
    hintC=r'$16$ is $f(2)^2$. $f(f(2))$ means applying $f$ to $f(2)$, not squaring it.',
    hintD=r'$34$ is $f(12)$. The second input should be $f(2) = 4$; apply $f$ to $4$.',
    _why=WHY.format(other='M-LF-269'))
P['M-EM-303'] = dict(promptText=r'For $x \ne -4$, which expression is equivalent to $\dfrac{x^2 + 11x + 28}{x + 4}$?',
    choiceA=r'$x + 4$', choiceB=r'$x + 11$', choiceC=r'$x + 7$', choiceD=r'$x - 7$',
    explanation=r'Factor the numerator: $x^2 + 11x + 28 = (x + 4)(x + 7)$. Since $x \ne -4$, the factor $x + 4$ is not zero, so it cancels from the numerator and denominator, leaving $x + 7$. Check: $(x + 4)(x + 7) = x^2 + 11x + 28$.',
    hintA=r'$x + 4$ is the factor that cancels with the denominator, so it is not what remains.',
    hintB=r'You cannot cancel individual terms of a sum. Factor $x^2 + 11x + 28$ completely, then cancel the whole factor $x + 4$.',
    hintD=r'Multiply $(x - 7)(x + 4)$: you get $x^2 - 3x - 28$, not $x^2 + 11x + 28$.',
    _why=WHY.format(other='M-EM-188'))
P['M-EM-030'] = dict(promptText=r'Which expression is equivalent to $x^2 + 14x + 45$?',
    choiceA=r'$(x - 45)(x - 1)$', choiceB=r'$(x + 5)(x - 9)$', choiceC=r'$(x + 5)(x + 9)$', choiceD=r'$(x - 5)(x - 9)$',
    explanation=r'Look for two numbers whose product is $45$ (the constant term) and whose sum is $14$ (the coefficient of $x$). The numbers $5$ and $9$ work: $5 \cdot 9 = 45$ and $5 + 9 = 14$. So $x^2 + 14x + 45 = (x + 5)(x + 9)$. Check: $(x + 5)(x + 9) = x^2 + 9x + 5x + 45 = x^2 + 14x + 45$.',
    hintA=r'Expand: $(x - 45)(x - 1) = x^2 - 46x + 45$. The numbers multiply to $45$ but do not add to $14$.',
    hintB=r'Expand: $(x + 5)(x - 9) = x^2 - 4x - 45$. The constant term must be $+45$.',
    hintD=r'Expand: $(x - 5)(x - 9) = x^2 - 14x + 45$. The $x$-term has the wrong sign.',
    _why=WHY.format(other='M-EM-027'))
P['M-EM-036'] = dict(promptText=r'Which expression is equivalent to $x^2 - 5x - 66$?',
    choiceA=r'$(x - 11)(x - 6)$', choiceB=r'$(x - 11)(x + 6)$', choiceC=r'$(x - 66)(x + 1)$', choiceD=r'$(x + 11)(x - 6)$',
    explanation=r'Look for two numbers whose product is $-66$ and whose sum is $-5$. The numbers $-11$ and $6$ work: $(-11)(6) = -66$ and $-11 + 6 = -5$. So $x^2 - 5x - 66 = (x - 11)(x + 6)$. Check: $x^2 + 6x - 11x - 66 = x^2 - 5x - 66$.',
    hintA=r'Expand: $(x - 11)(x - 6) = x^2 - 17x + 66$. The constant term must be $-66$.',
    hintC=r'Expand: $(x - 66)(x + 1) = x^2 - 65x - 66$. The numbers multiply to $-66$ but do not add to $-5$.',
    hintD=r'Expand: $(x + 11)(x - 6) = x^2 + 5x - 66$. The $x$-term has the wrong sign.',
    _why=WHY.format(other='M-EM-007'))
P['M-NF-397'] = dict(promptText=r'The function $f$ is defined by $f(x) = ab^x$, where $a$ and $b$ are positive constants. If $f(0) = 5$ and $f(2) = 45$, what is the value of $f(3)$?',
    choiceA=r'$45$', choiceB=r'$65$', choiceC=r'$67.5$', choiceD=r'$135$', correctChoice='D',
    explanation=r'Since $f(0) = ab^0 = a$, we have $a = 5$. Then $f(2) = 5b^{2} = 45$, so $b^{2} = 9$ and, because $b > 0$, $b = 3$. Evaluate: $f(3) = 5 \cdot 3^{3} = 5 \cdot 27 = 135$.',
    hintA=r'$45$ is $5 \cdot 3 \cdot 3$, which is $f(2)$. For $f(3)$, use $b^3 = 27$.',
    hintB=r'$65$ assumes the outputs increase by a constant $20$ each step, which describes a linear function. An exponential function multiplies by $b = 3$ each step.',
    hintC=r'$67.5$ is $f(2) \cdot \frac{3}{2}$. Going from $x = 2$ to $x = 3$ multiplies the output by $b = 3$.',
    _why=WHY.format(other='M-NF-390'))
