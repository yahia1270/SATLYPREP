"""Geometry & Trigonometry generators (figures described in words)."""
from fractions import Fraction as F
import math
from fmt import fr, sqrt_simplify, lin, plus
from core import numq, textq, Q


def pi(v):
    v = F(v)
    if v == 1: return "\\pi"
    if v.denominator == 1: return f"{v.numerator}\\pi"
    num = '' if v.numerator == 1 else ('-' if v.numerator == -1 else str(v.numerator))
    return f"\\frac{{{num}\\pi}}{{{v.denominator}}}"


def rad(n):
    o, i = sqrt_simplify(n)
    if i == 1: return str(o)
    return (f"{o}\\sqrt{{{i}}}" if o > 1 else f"\\sqrt{{{i}}}")


def numrad(cands_vals):
    pass


def deg(v):
    return f"{fr(v)}^\\circ"


TRIPLES = [(3, 4, 5), (5, 12, 13), (8, 15, 17), (7, 24, 25), (20, 21, 29), (9, 40, 41)]


def triple(R, maxk=4):
    a, b, c = R.choice(TRIPLES); k = R.randint(1, maxk if c < 20 else 2)
    if R.random() < 0.5: a, b = b, a
    return a * k, b * k, c * k


# ============================================================ area and volume
def arv_rect(R):
    L = R.randint(5, 30); W = R.randint(2, L - 1); P = 2 * (L + W)
    ans = L * W
    prompt = f"A rectangle has a perimeter of ${P}$ centimeters and a length of ${L}$ centimeters. What is the area of the rectangle, in square centimeters?"
    cands = [(L * (P - L), "The perimeter includes two lengths and two widths. Find the width from $2L + 2W = " + str(P) + "$ first."),
             (P * L, "Area is length times width, not perimeter times length."),
             (L * (P // 2), "Half the perimeter is the length plus the width, not the width alone."),
             (2 * L + 2 * W + L, "Find the width, then multiply length by width."),
             (L * W * 2, "Area of a rectangle is length times width; there is no factor of $2$.")]
    expl = (f"The perimeter is $2L + 2W$, so $2({L}) + 2W = {P}$. "
            f"Then $2W = {P - 2 * L}$, so $W = {W}$ centimeters. "
            f"The area is $L \\times W = {L} \\times {W} = {ans}$ square centimeters.")
    return numq('arv_rect', 'easy', prompt, F(ans), cands, expl, R)


def arv_triangle(R):
    b = R.randint(4, 30); h = R.randint(3, 25)
    if (b * h) % 2: raise ValueError
    ans = F(b * h, 2)
    prompt = f"A triangle has a base of length ${b}$ inches and a height of ${h}$ inches. What is the area of the triangle, in square inches?"
    cands = [(F(b * h), "The area of a triangle is half the base times the height."),
             (F(b + h, 2), "Multiply the base and height before taking half; do not add them."),
             (F(b * h, 4), "Take half of the product of the base and height, not a quarter."),
             (F(b + h), "Area is found by multiplying, not adding, the base and height.")]
    expl = (f"The area of a triangle is $A = \\frac{{1}}{{2}}bh$. "
            f"Substitute: $A = \\frac{{1}}{{2}}({b})({h})$. "
            f"So $A = {fr(ans)}$ square inches.")
    return numq('arv_triangle', 'easy', prompt, ans, cands, expl, R)


def arv_circle_from_circ(R):
    r = R.randint(2, 15); C = 2 * r
    ans = F(r * r)
    prompt = f"The circumference of a circle is ${pi(C)}$ meters. What is the area of the circle, in square meters?"
    cands = [(F(C * C), "This uses the diameter as the radius. Find the radius from $C = 2\\pi r$."),
             (F(C), "This is the circumference coefficient. Find the radius, then use $A = \\pi r^2$."),
             (F(r), "This is the radius times $\\pi$. Square the radius in the area formula."),
             (F(2 * r * r), "The area formula is $\\pi r^2$, not $2\\pi r^2$.")]
    expl = (f"Use $C = 2\\pi r$: $2\\pi r = {pi(C)}$, so $r = {r}$. "
            f"Use $A = \\pi r^2$: $A = \\pi({r})^2$. "
            f"So $A = {pi(ans)}$ square meters.")
    return numq('arv_circle_from_circ', 'medium', prompt, ans, cands, expl, R, fmt=pi)


def arv_prism_missing(R):
    l, w, h = R.randint(2, 15), R.randint(2, 12), R.randint(2, 12)
    V = l * w * h
    obj = R.choice(['box', 'fish tank', 'storage container', 'shipping crate'])
    prompt = f"A {obj} in the shape of a rectangular prism has a volume of ${V}$ cubic feet. Its length is ${l}$ feet and its width is ${w}$ feet. What is its height, in feet?"
    cands = [(F(V - l - w), "Volume is length times width times height, so divide by the product of the length and width."),
             (F(V, l), "Divide by both the length and the width."),
             (F(V, l + w), "Divide by the product $" + str(l) + " \\times " + str(w) + "$, not the sum."),
             (F(V, w), "Divide by both the length and the width.")]
    expl = (f"The volume of a rectangular prism is $V = lwh$. "
            f"Substitute: ${V} = {l} \\times {w} \\times h = {l * w}h$. "
            f"Divide by ${l * w}$: $h = {h}$ feet.")
    return numq('arv_prism_missing', 'easy', prompt, F(h), cands, expl, R)


def arv_cylinder(R):
    r = R.randint(2, 10); h = R.randint(3, 20); d = R.random() < 0.5
    ans = F(r * r * h)
    given = f"a diameter of ${2 * r}$ centimeters" if d else f"a radius of ${r}$ centimeters"
    prompt = f"A right circular cylinder has {given} and a height of ${h}$ centimeters. What is the volume of the cylinder, in cubic centimeters? (The volume of a cylinder is $V = \\pi r^2 h$.)"
    cands = [(F(4 * r * r * h), "The radius is half the diameter. Use the radius in the formula.") if d else (F(2 * r * h), "This is the lateral surface area formula, $2\\pi rh$. Volume uses $r^2$."),
             (F(r * h), "Square the radius in $V = \\pi r^2 h$."),
             (F(2 * r * h), "This is the lateral area $2\\pi rh$, not the volume.") if d else (F(4 * r * r * h), "Use the radius, not the diameter, in the formula."),
             (F(r * r * h * 2), "The formula is $\\pi r^2 h$, with no factor of $2$."),
             (F(r * r), "Multiply by the height too.")]
    expl = ((f"The radius is half the diameter: $r = {r}$. " if d else "")
            + f"Use $V = \\pi r^2 h$: $V = \\pi({r})^2({h})$. "
            f"Compute $({r})^2({h}) = {r * r * h}$. "
            f"So $V = {pi(ans)}$ cubic centimeters.")
    return numq('arv_cylinder', 'medium', prompt, ans, cands, expl, R, fmt=pi)


def arv_scale(R):
    k = R.choice([2, 3, 4, F(1, 2), F(3, 2), 5]); kind = R.choice(['volume', 'area'])
    base = R.choice([8, 12, 16, 24, 30, 40, 48, 54, 60, 81])
    p = 3 if kind == 'volume' else 2
    ans = F(base) * F(k) ** p
    if ans.denominator != 1: raise ValueError
    solid = 'cube' if kind == 'volume' else 'square'
    q = 'volume' if kind == 'volume' else 'area'
    u = 'cubic inches' if kind == 'volume' else 'square inches'
    prompt = f"A {solid} has a {q} of ${base}$ {u}. Each side length of the {solid} is multiplied by ${fr(k)}$ to form a new {solid}. What is the {q} of the new {solid}, in {u}?"
    cands = [(F(base) * F(k), f"Each of the {p} dimensions is multiplied by ${fr(k)}$, so the {q} is multiplied by $({fr(k)})^{p}$."),
             (F(base) * F(k) ** (5 - p), f"{'Area' if p == 2 else 'Volume'} scales by the scale factor raised to the power {p}."),
             (F(base) + F(k), "Scaling multiplies the measurement; it does not add to it."),
             (F(base) * F(k) * 2, f"Multiply by $({fr(k)})^{p}$.")]
    expl = (f"When every length of a figure is multiplied by $k$, {'volume' if p == 3 else 'area'} is multiplied by $k^{p}$. "
            f"Here $k = {fr(k)}$, so the factor is $({fr(k)})^{p} = {fr(F(k) ** p)}$. "
            f"The new {q} is ${base} \\times {fr(F(k) ** p)} = {fr(ans)}$ {u}.")
    return numq('arv_scale', 'hard', prompt, ans, cands, expl, R)


def arv_cube_sa(R):
    s = R.randint(2, 12); S = 6 * s * s
    prompt = f"The surface area of a cube is ${S}$ square centimeters. What is the volume of the cube, in cubic centimeters?"
    cands = [(F(s * s), "This is the area of one face. Volume is the side length cubed."),
             (F(S, 6) * s if F(S, 6) * s != s ** 3 else F(s ** 3 + s), "Find the side length from $6s^2 = " + str(S) + "$, then cube it."),
             (F(s), "This is the side length. Cube it to find the volume."),
             (F(S), "Surface area and volume are different measurements; find the side length first."),
             (F(s ** 3 * 6), "The volume is $s^3$, with no factor of $6$.")]
    expl = (f"A cube has $6$ congruent square faces, so $6s^2 = {S}$. "
            f"Then $s^2 = {s * s}$ and $s = {s}$ centimeters. "
            f"The volume is $s^3 = {s}^3 = {s ** 3}$ cubic centimeters.")
    return numq('arv_cube_sa', 'hard', prompt, F(s ** 3), cands, expl, R)


def arv_sphere(R):
    r = R.randint(2, 10)
    ans = F(4 * r ** 3, 3)
    prompt = f"A sphere has a radius of ${r}$ inches. What is the volume of the sphere, in cubic inches? (The volume of a sphere is $V = \\frac{{4}}{{3}}\\pi r^3$.)"
    cands = [(F(4 * r * r), "This is the surface area, $4\\pi r^2$. Volume uses $r^3$."),
             (F(r ** 3), "Include the factor $\\frac{4}{3}$."),
             (F(4 * r ** 2, 3), "Cube the radius, not square it."),
             (F(4 * (2 * r) ** 3, 3), "Use the radius, not the diameter.")]
    expl = (f"Use $V = \\frac{{4}}{{3}}\\pi r^3$ with $r = {r}$. "
            f"Compute $r^3 = {r ** 3}$. "
            f"Then $V = \\frac{{4}}{{3}}\\pi({r ** 3}) = {pi(ans)}$ cubic inches.")
    return numq('arv_sphere', 'medium', prompt, ans, cands, expl, R, fmt=pi)


def arv_shaded(R):
    s = R.choice([2, 4, 6, 8, 10, 12, 14, 16, 18, 20])
    r = F(s, 2)
    prompt = f"A circle is inscribed in a square with side length ${s}$ centimeters, so the circle touches all four sides of the square. What is the area of the region inside the square but outside the circle, in square centimeters?"
    def f(v):
        a, b = v
        return f"{a} - {pi(b)}" if a else pi(b)
    corr = (s * s, r * r)
    options = [((s * s, F(s * s)), "This uses the side length as the radius. The radius of the inscribed circle is half the side length."),
               ((4 * s, r * r), "The area of the square is $s^2$, not the perimeter $4s$."),
               ((s * s, 2 * r), "The area of the circle is $\\pi r^2$, not the circumference $2\\pi r$."),
               ((s * s, r * r * 2), "The circle's area is $\\pi r^2$ with $r = " + str(r) + "$; recheck the square of the radius.")]
    wrong = [(f"${f(v)}$", h) for v, h in options if v != corr][:3]
    expl = (f"The area of the square is ${s}^2 = {s * s}$. "
            f"The circle's diameter equals the side length, so its radius is ${fr(r)}$ and its area is $\\pi({fr(r)})^2 = {pi(r * r)}$. "
            f"The region inside the square but outside the circle has area ${f(corr)}$ square centimeters.")
    return textq('arv_shaded', 'hard', prompt, f"${f(corr)}$", wrong, expl)


# ============================================================ lines, angles, triangles
def lat_vertical(R):
    x = R.randint(5, 40); a = R.randint(2, 6); c = R.randint(1, 5)
    if a == c: raise ValueError
    vertical = R.random() < 0.5
    A = a * x + 0
    b = R.randint(-20, 30)
    angle1 = a * x + b
    if vertical:
        d = angle1 - c * x
        prompt = f"Two lines intersect at a point. Two vertical angles formed by the lines have measures $({a}x{plus(b)})^\\circ$ and $({c}x{plus(d)})^\\circ$. What is the value of $x$?".replace('$(1x', '$(x').replace('({1}x', '(x')
        if not (0 < angle1 < 180): raise ValueError
        cands = [(F(180 - b - d, a + c), "Vertical angles are equal, not supplementary."),
                 (F(angle1), "This is the angle measure. The question asks for $x$."),
                 (F(d - b, a + c) if F(d - b, a + c) > 0 else F(x + 5), "Set the two expressions equal and collect the $x$-terms on one side by subtracting."),
                 (F(x * 2), "Recheck the algebra after setting the expressions equal.")]
        expl = (f"Vertical angles are congruent, so ${a}x{plus(b)} = {c}x{plus(d)}$. "
                f"Collect like terms: ${a - c}x = {d - b}$. "
                f"So $x = {x}$.")
    else:
        angle2 = 180 - angle1
        if not (0 < angle1 < 180): raise ValueError
        d = angle2 - c * x
        prompt = f"Two lines intersect at a point. Two adjacent angles formed by the lines have measures $({a}x{plus(b)})^\\circ$ and $({c}x{plus(d)})^\\circ$. What is the value of $x$?"
        cands = [(F(d - b, a - c) if a != c and F(d - b, a - c) > 0 else F(x + 3), "Adjacent angles formed by two intersecting lines form a straight line, so they are supplementary, not equal."),
                 (F(angle1), "This is an angle measure. The question asks for $x$."),
                 (F(90 - b - d, a + c) if F(90 - b - d, a + c) > 0 else F(x + 7), "The angles form a straight angle, so they add to $180^\\circ$, not $90^\\circ$."),
                 (F(x + 10), "Recheck the algebra after setting the sum equal to $180$.")]
        expl = (f"Adjacent angles formed by intersecting lines are supplementary: $({a}x{plus(b)}) + ({c}x{plus(d)}) = 180$. "
                f"Combine like terms: ${a + c}x{plus(b + d)} = 180$. "
                f"So ${a + c}x = {180 - b - d}$ and $x = {x}$.")
    prompt = prompt.replace('(1x', '(x')
    expl = expl.replace('(1x', '(x').replace(' 1x', ' x').replace('$1x', '$x')
    return numq('lat_vertical', 'medium', prompt, F(x), cands, expl, R)


def lat_triangle_sum(R):
    if R.random() < 0.5:
        a, b = R.randint(20, 90), R.randint(20, 90)
        if a + b >= 170: raise ValueError
        ans = 180 - a - b
        prompt = f"In triangle $ABC$, the measure of angle $A$ is ${a}^\\circ$ and the measure of angle $B$ is ${b}^\\circ$. What is the measure, in degrees, of angle $C$?"
        cands = [(F(360 - a - b), "The angles of a triangle add to $180^\\circ$, not $360^\\circ$."),
                 (F(a + b), "This is the sum of angles $A$ and $B$. Subtract it from $180$."),
                 (F(90 - a if a < 90 else ans + 10), "The angles add to $180^\\circ$; the triangle is not stated to be a right triangle."),
                 (F(abs(a - b)), "Subtract both given angles from $180$.")]
        expl = f"The interior angles of a triangle add to $180^\\circ$. So $m\\angle C = 180 - {a} - {b}$. Therefore $m\\angle C = {ans}^\\circ$."
        return numq('lat_triangle_sum', 'easy', prompt, F(ans), cands, expl, R)
    r = R.choice([(1, 2, 3), (2, 3, 4), (1, 1, 2), (3, 4, 5), (2, 3, 7), (1, 3, 5), (4, 5, 9), (2, 5, 8)])
    if 180 % sum(r): raise ValueError
    u = 180 // sum(r); ans = r[2] * u
    prompt = f"The measures of the three angles of a triangle are in the ratio ${r[0]}:{r[1]}:{r[2]}$. What is the measure, in degrees, of the largest angle?"
    cands = [(F(u), f"This is the size of one part. The largest angle is ${r[2]}$ parts."),
             (F(r[0] * u), "This is the smallest angle."),
             (F(360 * r[2], sum(r)), "The angles of a triangle add to $180^\\circ$, not $360^\\circ$."),
             (F(r[1] * u), "This is the middle angle.")]
    expl = (f"Let the angles be ${r[0]}k$, ${r[1]}k$, and ${r[2]}k$. They add to $180^\\circ$: ${sum(r)}k = 180$, so $k = {u}$. "
            f"The largest angle is ${r[2]}k = {ans}^\\circ$.")
    return numq('lat_triangle_sum', 'medium', prompt, F(ans), cands, expl, R)


def lat_parallel(R):
    x = R.randint(10, 35); a, c = R.sample([2, 3, 4, 5, 6], 2)
    alt = R.random() < 0.5
    b = R.randint(-15, 25); ang = a * x + b
    if not (20 < ang < 160) or ang == 90: raise ValueError
    if alt:
        d = ang - c * x
        rel = "alternate interior angles"; eq = f"{a}x{plus(b)} = {c}x{plus(d)}"
        cands = [(F(180 - b - d, a + c), "Alternate interior angles formed by parallel lines are congruent, not supplementary."),
                 (F(ang), "This is the angle measure. The question asks for $x$."),
                 (F(x + 5), "Collect the $x$-terms carefully after setting the expressions equal."),
                 (F(x * 2), "Recheck the algebra.")]
        steps = f"Alternate interior angles formed by a transversal of parallel lines are congruent, so ${eq}$. Collect like terms: ${a - c}x = {d - b}$, so $x = {x}$."
    else:
        d = 180 - ang - c * x
        rel = "same-side interior angles"; eq = f"({a}x{plus(b)}) + ({c}x{plus(d)}) = 180"
        cands = [(F(d - b, a - c) if F(d - b, a - c) > 0 else F(x + 4), "Same-side interior angles formed by parallel lines are supplementary, not congruent."),
                 (F(ang), "This is an angle measure. The question asks for $x$."),
                 (F(90 - b - d, a + c) if F(90 - b - d, a + c) > 0 else F(x + 6), "Supplementary angles add to $180^\\circ$, not $90^\\circ$."),
                 (F(x + 10), "Recheck the algebra after writing the sum equal to $180$.")]
        steps = f"Same-side interior angles formed by a transversal of parallel lines are supplementary, so ${eq}$. Combine like terms: ${a + c}x{plus(b + d)} = 180$, so $x = {x}$."
    prompt = f"Lines $\\ell$ and $m$ are parallel and are cut by a transversal. Two {rel} formed by the transversal have measures $({a}x{plus(b)})^\\circ$ and $({c}x{plus(d)})^\\circ$. What is the value of $x$?"
    return numq('lat_parallel', 'medium', prompt, F(x), cands, steps, R)


def lat_exterior(R):
    a, b = R.randint(25, 80), R.randint(25, 80)
    if a + b >= 175: raise ValueError
    ans = a + b
    prompt = f"In triangle $PQR$, the measure of angle $P$ is ${a}^\\circ$ and the measure of angle $Q$ is ${b}^\\circ$. Side $QR$ is extended beyond $R$ to point $S$. What is the measure, in degrees, of angle $PRS$?"
    cands = [(F(180 - a - b), "This is the interior angle at $R$. Angle $PRS$ is the exterior angle, which is supplementary to it."),
             (F(abs(a - b)), "The exterior angle equals the sum of the two remote interior angles."),
             (F(360 - a - b), "Angles on a straight line add to $180^\\circ$; recheck the supplementary angle."),
             (F(90 + a) if 90 + a != ans else F(ans + 10), "Use the exterior angle theorem: add the two remote interior angles.")]
    expl = (f"Angle $PRS$ is an exterior angle of triangle $PQR$ at $R$. "
            f"An exterior angle equals the sum of the two remote interior angles, $P$ and $Q$. "
            f"So $m\\angle PRS = {a} + {b} = {ans}^\\circ$.")
    return numq('lat_exterior', 'medium', prompt, F(ans), cands, expl, R)


def lat_isosceles(R):
    v = R.choice([v for v in range(20, 160, 2)])
    ans = F(180 - v, 2)
    prompt = f"In isosceles triangle $ABC$, $AB = AC$ and the measure of angle $A$ is ${v}^\\circ$. What is the measure, in degrees, of angle $B$?"
    cands = [(F(180 - v), "Angles $B$ and $C$ are equal and share the remaining degrees, so divide by $2$."),
             (F(v), "Angle $A$ is the vertex angle between the equal sides; angles $B$ and $C$ are the base angles."),
             (F(90 - v, 1) if v < 90 else F(v - 90 + 1), "The angles of a triangle add to $180^\\circ$. Subtract angle $A$ and split the rest equally."),
             (F(360 - v, 2), "The angles of a triangle add to $180^\\circ$, not $360^\\circ$.")]
    cands = [c for c in cands if c[0] > 0]
    expl = (f"Since $AB = AC$, the angles opposite these sides, $B$ and $C$, are congruent. "
            f"The angles add to $180^\\circ$: ${v} + 2m\\angle B = 180$. "
            f"So $2m\\angle B = {180 - v}$ and $m\\angle B = {fr(ans)}^\\circ$.")
    return numq('lat_isosceles', 'easy', prompt, ans, cands, expl, R)


def lat_similar(R):
    k = R.choice([F(3, 2), 2, F(5, 2), 3, F(4, 3), F(5, 3)])
    a, b = R.randint(3, 12), R.randint(3, 12)
    if (F(a) * k).denominator != 1 or (F(b) * k).denominator != 1 or a == b: raise ValueError
    A2, B2 = F(a) * k, F(b) * k
    prompt = f"Triangle $ABC$ is similar to triangle $DEF$, with $A$ corresponding to $D$, $B$ to $E$, and $C$ to $F$. If $AB = {a}$, $BC = {b}$, and $DE = {fr(A2)}$, what is the length of $EF$?"
    cands = [(F(b) + (A2 - a), "Similar triangles have proportional sides; the sides are multiplied by the same factor, not increased by the same amount."),
             (F(a) * F(b) / A2, "This inverts the scale factor. $DE$ is longer than $AB$, so $EF$ is longer than $BC$." if k > 1 else "Check the direction of the scale factor."),
             (F(a) * k * k, "Multiply $BC$, not $AB$, by the scale factor."),
             (F(b) * k * k, "Apply the scale factor once.")]
    expl = (f"Corresponding sides of similar triangles are proportional: $\\frac{{DE}}{{AB}} = \\frac{{EF}}{{BC}}$. "
            f"The scale factor is $\\frac{{{fr(A2)}}}{{{a}}} = {fr(k)}$. "
            f"So $EF = {b} \\times {fr(k)} = {fr(B2)}$.")
    return numq('lat_similar', 'medium', prompt, B2, cands, expl, R)


def lat_polygon(R):
    n = R.choice([5, 6, 8, 9, 10, 12, 15, 18, 20])
    total = (n - 2) * 180; ans = F(total, n)
    names = {5: 'pentagon', 6: 'hexagon', 8: 'octagon', 9: 'nonagon', 10: 'decagon', 12: '12-sided polygon', 15: '15-sided polygon', 18: '18-sided polygon', 20: '20-sided polygon'}
    prompt = f"What is the measure, in degrees, of each interior angle of a regular {names[n]}?"
    cands = [(F(360, n), "This is each exterior angle. Each interior angle is supplementary to it."),
             (F(total), "This is the sum of all the interior angles. Divide by the number of angles."),
             (F(n * 180, n) - 0 if False else F((n - 1) * 180, n), "The sum of the interior angles of an $n$-sided polygon is $(n - 2) \\cdot 180^\\circ$."),
             (F(180 - 180 // n if 180 % n == 0 else 180 - 360 // n * 0 - 10), "Use $(n - 2) \\cdot 180^\\circ$ for the total, then divide by $n$.")]
    expl = (f"The sum of the interior angles of an $n$-sided polygon is $(n - 2) \\cdot 180^\\circ$. "
            f"For $n = {n}$: $({n} - 2) \\cdot 180 = {total}^\\circ$. "
            f"A regular polygon has equal angles, so each is $\\frac{{{total}}}{{{n}}} = {fr(ans)}^\\circ$.")
    return numq('lat_polygon', 'medium', prompt, ans, cands, expl, R)


def lat_triangle_ineq(R):
    a, b = sorted(R.sample(range(3, 25), 2))
    lo, hi = b - a, a + b
    good = R.randint(lo + 1, hi - 1)
    bads = [(lo, f"The third side must be greater than ${b} - {a} = {lo}$; a side of exactly ${lo}$ would make a flat, degenerate triangle."),
            (hi, f"The third side must be less than ${a} + {b} = {hi}$."),
            (hi + R.randint(2, 9), f"The third side must be less than the sum of the other two sides, ${hi}$."),
            (max(1, lo - R.randint(1, 3)) if lo > 1 else hi + 12, f"The third side must be greater than the difference of the other two sides, ${lo}$.")]
    prompt = f"A triangle has two sides with lengths ${a}$ and ${b}$. Which of the following could be the length of the third side?"
    expl = (f"By the triangle inequality, the third side must be greater than the difference of the other two sides and less than their sum. "
            f"So it must be greater than ${b} - {a} = {lo}$ and less than ${a} + {b} = {hi}$. "
            f"Of the choices, only ${good}$ is between ${lo}$ and ${hi}$.")
    return numq('lat_triangle_ineq', 'medium', prompt, F(good), [(F(v), h) for v, h in bads], expl, R, near=False)


# ============================================================ right triangles and trigonometry
def rtt_hyp(R):
    a, b, c = triple(R)
    prompt = f"A right triangle has legs of lengths ${a}$ and ${b}$. What is the length of the hypotenuse?"
    cands = [(F(a + b), "The hypotenuse is not the sum of the legs. Use the Pythagorean theorem."),
             (F(c * c), "This is $c^2$. Take the square root."),
             (F(abs(b - a)) if a != b else F(c + 2), "Add the squares of the legs, not subtract."),
             (F(c + R.randint(1, 3)), "Recompute $a^2 + b^2$ and take its square root.")]
    expl = (f"By the Pythagorean theorem, $c^2 = a^2 + b^2 = {a}^2 + {b}^2$. "
            f"Compute: ${a * a} + {b * b} = {c * c}$. "
            f"So $c = \\sqrt{{{c * c}}} = {c}$.")
    return numq('rtt_hyp', 'easy', prompt, F(c), cands, expl, R)


def rtt_leg(R):
    a, b, c = triple(R)
    prompt = f"The hypotenuse of a right triangle has length ${c}$, and one leg has length ${a}$. What is the length of the other leg?"
    cands = [(F(c - a), "Use the Pythagorean theorem; the legs do not simply subtract from the hypotenuse."),
             (F(b * b), "This is the square of the missing leg. Take the square root."),
             (F(c + a), "The hypotenuse is the longest side, so a leg must be shorter than it."),
             (F(b + R.randint(1, 3)), "Recompute $c^2 - a^2$ and take its square root.")]
    expl = (f"By the Pythagorean theorem, $a^2 + b^2 = c^2$, so $b^2 = {c}^2 - {a}^2$. "
            f"Compute: ${c * c} - {a * a} = {b * b}$. "
            f"So $b = \\sqrt{{{b * b}}} = {b}$.")
    return numq('rtt_leg', 'easy', prompt, F(b), cands, expl, R)


def rtt_leg_irrational(R):
    a, b = R.sample(range(2, 12), 2)
    n = a * a + b * b
    o, i = sqrt_simplify(n)
    if i == 1: raise ValueError
    prompt = f"A right triangle has legs of lengths ${a}$ and ${b}$. What is the length of the hypotenuse?"
    corr = rad(n)
    wrong = [(f"${a + b}$", "The hypotenuse is not the sum of the legs. Use the Pythagorean theorem."),
             (f"${n}$", "This is the square of the hypotenuse. Take the square root."),
             (f"${rad(abs(a * a - b * b))}$" if a * a != b * b else f"${rad(n + 1)}$", "Add the squares of the legs, not subtract them.")]
    expl = (f"By the Pythagorean theorem, $c^2 = {a}^2 + {b}^2 = {a * a} + {b * b} = {n}$. "
            f"So $c = \\sqrt{{{n}}}$" + (f", which simplifies to ${corr}$." if o > 1 else "."))
    return textq('rtt_leg_irrational', 'medium', prompt, f"${corr}$", wrong, expl)


def rtt_ratio(R):
    a, b, c = triple(R, 3)
    fn = R.choice(['sin', 'cos', 'tan'])
    val = {'sin': F(a, c), 'cos': F(b, c), 'tan': F(a, b)}[fn]
    prompt = f"In right triangle $ABC$, angle $C$ is a right angle, $BC = {a}$, $AC = {b}$, and $AB = {c}$. What is the value of $\\{fn} A$?"
    names = {F(a, c): 'This is $\\sin A$ (opposite over hypotenuse).', F(b, c): 'This is $\\cos A$ (adjacent over hypotenuse).', F(a, b): 'This is $\\tan A$ (opposite over adjacent).', F(b, a): 'This is $\\tan B$, or adjacent over opposite for angle $A$.', F(c, a): 'This is hypotenuse over opposite; the ratio is inverted.', F(c, b): 'This is hypotenuse over adjacent; the ratio is inverted.'}
    cands = [(v, names[v] + " Recall SOH-CAH-TOA for angle $A$: the side opposite $A$ is $BC$.") for v in names if v != val]
    expl = (f"For angle $A$, the opposite side is $BC = {a}$, the adjacent side is $AC = {b}$, and the hypotenuse is $AB = {c}$. "
            f"$\\{fn} A = " + {'sin': '\\frac{\\text{opposite}}{\\text{hypotenuse}}', 'cos': '\\frac{\\text{adjacent}}{\\text{hypotenuse}}', 'tan': '\\frac{\\text{opposite}}{\\text{adjacent}}'}[fn] + "$. "
            f"So $\\{fn} A = {fr(val)}$.")
    return numq('rtt_ratio', 'medium', prompt, val, cands, expl, R)


def rtt_cofunction(R):
    a, b, c = triple(R, 1)
    if R.random() < 0.5:
        v = F(a, c)
        prompt = f"In right triangle $XYZ$, angle $Z$ is a right angle and $\\sin X = {fr(v)}$. What is the value of $\\cos Y$?"
        cands = [(F(b, c), "This is $\\cos X$. For the two acute angles of a right triangle, $\\cos Y = \\sin X$."),
                 (F(c, a), "This is the reciprocal of $\\sin X$, not a cosine value."),
                 (1 - v, "Sine and cosine of complementary angles are equal; they do not add to $1$."),
                 (F(a, b), "This is $\\tan X$.")]
        expl = (f"Angles $X$ and $Y$ are complementary because angle $Z$ is $90^\\circ$. "
                f"The side opposite $X$ is the side adjacent to $Y$, so $\\cos Y = \\sin X$. "
                f"Therefore $\\cos Y = {fr(v)}$.")
        return numq('rtt_cofunction', 'medium', prompt, v, cands, expl, R)
    t = R.randint(10, 80); k = R.randint(2, 6); x = F(90 - t + k, 1)
    prompt = f"For an acute angle measured in degrees, $\\sin({t}^\\circ) = \\cos((x - {k})^\\circ)$. What is the value of $x$?"
    cands = [(F(t + k), "Sine and cosine are equal for complementary angles, not equal angles."),
             (F(90 - t - k), "After finding $x - " + str(k) + "$, add $" + str(k) + "$ to find $x$."),
             (F(180 - t + k), "Complementary angles add to $90^\\circ$, not $180^\\circ$."),
             (F(90 - t), "This is the value of $x - " + str(k) + "$. Solve for $x$.")]
    expl = (f"$\\sin \\theta = \\cos(90^\\circ - \\theta)$, so the two angles must be complementary: ${t} + (x - {k}) = 90$. "
            f"Then $x - {k} = {90 - t}$. "
            f"So $x = {fr(x)}$.")
    return numq('rtt_cofunction', 'hard', prompt, x, cands, expl, R)


def rtt_special(R):
    kind = R.choice(['30', '45'])
    if kind == '45':
        s = R.randint(2, 12)
        prompt = f"An isosceles right triangle has legs of length ${s}$. What is the length of its hypotenuse?"
        corr = f"${s}\\sqrt{{2}}$"
        wrong = [(f"${2 * s}$", "The hypotenuse is not twice the leg in a $45^\\circ$-$45^\\circ$-$90^\\circ$ triangle; use the Pythagorean theorem."),
                 (f"${s}\\sqrt{{3}}$", "The ratio $1 : \\sqrt{3}$ belongs to $30^\\circ$-$60^\\circ$-$90^\\circ$ triangles."),
                 (f"${2 * s * s}$", "This is the square of the hypotenuse. Take the square root.")]
        expl = (f"In a $45^\\circ$-$45^\\circ$-$90^\\circ$ triangle, the hypotenuse is $\\sqrt{{2}}$ times a leg. "
                f"Check: $c^2 = {s}^2 + {s}^2 = {2 * s * s}$, so $c = \\sqrt{{{2 * s * s}}}$. "
                f"So $c = {s}\\sqrt{{2}}$.")
        return textq('rtt_special', 'medium', prompt, corr, wrong, expl)
    h = 2 * R.randint(2, 12)
    ask = R.choice(['short', 'long'])
    prompt = f"In a right triangle, one angle measures $30^\\circ$ and the hypotenuse has length ${h}$. What is the length of the side {'opposite' if ask == 'short' else 'adjacent to'} the $30^\\circ$ angle?"
    short, long_ = f"${h // 2}$", f"${h // 2}\\sqrt{{3}}$"
    corr = short if ask == 'short' else long_
    wrong = [(long_ if ask == 'short' else short, "In a $30^\\circ$-$60^\\circ$-$90^\\circ$ triangle, the side opposite $30^\\circ$ is the shortest side (half the hypotenuse), and the side opposite $60^\\circ$ is $\\sqrt{3}$ times as long."),
             (f"${h // 2}\\sqrt{{2}}$", "The factor $\\sqrt{2}$ belongs to $45^\\circ$-$45^\\circ$-$90^\\circ$ triangles."),
             (f"${h}\\sqrt{{3}}$", "No leg can be longer than the hypotenuse.")]
    expl = (f"In a $30^\\circ$-$60^\\circ$-$90^\\circ$ triangle, the sides are in the ratio $1 : \\sqrt{{3}} : 2$. "
            f"The hypotenuse is ${h}$, so the side opposite $30^\\circ$ is ${h // 2}$ and the side opposite $60^\\circ$ (adjacent to $30^\\circ$) is ${h // 2}\\sqrt{{3}}$. "
            f"The requested side is {corr}.")
    return textq('rtt_special', 'medium', prompt, corr, wrong, expl)


def rtt_radians(R):
    d = R.choice([30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330, 360, 20, 40, 72])
    v = F(d, 180)
    if R.random() < 0.6:
        prompt = f"What is the measure of a ${d}^\\circ$ angle in radians?"
        cands = [(F(180, d), "This inverts the conversion. Multiply degrees by $\\frac{\\pi}{180}$."),
                 (v * 2, "To convert, multiply by $\\frac{\\pi}{180}$, not $\\frac{\\pi}{90}$."),
                 (v / 2, "To convert, multiply by $\\frac{\\pi}{180}$, not $\\frac{\\pi}{360}$."),
                 (F(d, 360) * 4 if F(d, 360) * 4 != v else v + 1, "Use $180^\\circ = \\pi$ radians.")]
        expl = f"Multiply by $\\frac{{\\pi}}{{180^\\circ}}$: ${d} \\cdot \\frac{{\\pi}}{{180}} = \\frac{{{d}\\pi}}{{180}}$. Simplify the fraction. The angle measures ${pi(v)}$ radians."
        return numq('rtt_radians', 'easy', prompt, v, cands, expl, R, fmt=pi)
    prompt = f"An angle measures ${pi(v)}$ radians. What is its measure in degrees?"
    cands = [(F(d) / 2 if d % 2 == 0 else F(d) + 90, "Replace $\\pi$ with $180^\\circ$ to convert radians to degrees."),
             (F(d) * 2, "Replace $\\pi$ with $180^\\circ$, not $360^\\circ$."),
             (v * 180 / 3 if v * 60 != d else F(d + 30), "Multiply the radian measure by $\\frac{180^\\circ}{\\pi}$."),
             (F(d + 180), "Replace $\\pi$ by $180^\\circ$ and simplify.")]
    expl = f"Multiply by $\\frac{{180^\\circ}}{{\\pi}}$: ${pi(v)} \\cdot \\frac{{180}}{{\\pi}}$. The $\\pi$ cancels, leaving ${fr(v)} \\cdot 180 = {d}$. The angle measures ${d}^\\circ$."
    return numq('rtt_radians', 'easy', prompt, F(d), cands, expl, R, fmt=lambda x: f"{fr(x)}^\\circ")


def rtt_side_from_trig(R):
    a, b, c = triple(R, 1); k = R.randint(2, 6)
    fn = R.choice(['sin', 'cos'])
    ratio = F(a, c) if fn == 'sin' else F(b, c)
    H = c * k; ans = F(a * k) if fn == 'sin' else F(b * k)
    side = 'opposite' if fn == 'sin' else 'adjacent to'
    prompt = f"In right triangle $RST$, angle $T$ is a right angle and $\\{fn} R = {fr(ratio)}$. If $RS = {H}$, what is the length of the side {side} angle $R$?"
    other = F(b * k) if fn == 'sin' else F(a * k)
    cands = [(other, f"This is the length of the other leg. $\\{fn} R$ uses the side {side} angle $R$."),
             (F(H) / ratio, f"$\\{fn} R$ is the leg divided by the hypotenuse, so multiply the hypotenuse by ${fr(ratio)}$."),
             (ratio, f"This is the ratio itself. Multiply it by the hypotenuse, ${H}$."),
             (F(H - c), "Scale the triangle's ratio by the same factor; multiply, do not subtract.")]
    expl = (f"Side $RS$ is the hypotenuse, because it is opposite the right angle $T$. "
            f"$\\{fn} R = \\frac{{\\text{{{side.split()[0]} side}}}}{{\\text{{hypotenuse}}}}$, so the side {side} $R$ is ${fr(ratio)} \\times {H}$. "
            f"That length is ${fr(ans)}$.")
    return numq('rtt_side_from_trig', 'hard', prompt, ans, cands, expl, R)


# ============================================================ circles
def cir_eq_center(R):
    h, k, r = R.randint(-9, 9), R.randint(-9, 9), R.randint(2, 12)
    if h == 0 or k == 0 or abs(h) == abs(k): raise ValueError
    eq = f"({lin(h)})^2 + ({lin(k, 'y')})^2 = {r * r}"
    ask = R.choice(['center', 'radius'])
    if ask == 'radius':
        prompt = f"In the $xy$-plane, the equation of a circle is ${eq}$. What is the radius of the circle?"
        cands = [(F(r * r), "This is $r^2$. Take the square root."), (F(r * r, 2), "The right side is $r^2$; take its square root, do not halve it."),
                 (F(abs(h)), "This is a coordinate of the center, not the radius."), (F(2 * r), "This is the diameter.")]
        expl = f"The standard form of a circle is $(x - h)^2 + (y - k)^2 = r^2$. Here $r^2 = {r * r}$. So $r = {r}$."
        return numq('cir_eq_center', 'easy', prompt, F(r), cands, expl, R)
    prompt = f"In the $xy$-plane, the equation of a circle is ${eq}$. What are the coordinates of the center of the circle?"
    pt = lambda x, y: f"$({x}, {y})$"
    corr = pt(h, k)
    wrong = [(pt(-h, -k), "In $(x - h)^2 + (y - k)^2 = r^2$, the center is $(h, k)$. Check the signs."),
             (pt(-h, k), "Check the sign of the $x$-coordinate: $(x " + ('+' if h < 0 else '-') + f" {abs(h)})$ means $h = {h}$."),
             (pt(h, -k), "Check the sign of the $y$-coordinate: $(y " + ('+' if k < 0 else '-') + f" {abs(k)})$ means $k = {k}$.")]
    expl = f"The standard form of a circle is $(x - h)^2 + (y - k)^2 = r^2$, with center $(h, k)$. Rewrite the equation to match: $(x - ({h}))^2 + (y - ({k}))^2 = {r}^2$. The center is $({h}, {k})$."
    return textq('cir_eq_center', 'easy', prompt, corr, wrong, expl)


def cir_expanded_center(R):
    h, k, r = R.randint(-8, 8), R.randint(-8, 8), R.randint(2, 10)
    if h == 0 or k == 0 or abs(h) == abs(k): raise ValueError
    C = r * r - h * h - k * k
    eq = f"x^2{plus(-2 * h)}x + y^2{plus(-2 * k)}y = {C}"
    prompt = f"In the $xy$-plane, the graph of ${eq}$ is a circle. What are the coordinates of the center of the circle?"
    pt = lambda x, y: f"$({x}, {y})$"
    wrong = [(pt(-h, -k), "Complete the square: $x^2 + bx$ becomes $(x + \\frac{b}{2})^2$, so the center's coordinate is $-\\frac{b}{2}$. Check the signs."),
             (pt(-2 * h, -2 * k), "The center coordinates are half of the opposite of the linear coefficients."),
             (pt(2 * h, 2 * k), "Halve the coefficients when completing the square.")]
    expl = (f"Complete the square for $x$: $x^2{plus(-2 * h)}x = (x{plus(-h)})^2 - {h * h}$. "
            f"Complete the square for $y$: $y^2{plus(-2 * k)}y = (y{plus(-k)})^2 - {k * k}$. "
            f"The equation becomes $(x{plus(-h)})^2 + (y{plus(-k)})^2 = {r * r}$, so the center is $({h}, {k})$ (and the radius is ${r}$).")
    return textq('cir_expanded_center', 'hard', prompt, pt(h, k), wrong, expl)


def cir_arc(R):
    r = R.randint(2, 18); t = R.choice([30, 36, 40, 45, 60, 72, 90, 120, 135, 150, 180, 240, 270])
    ans = F(2 * r * t, 360)
    prompt = f"A circle has a radius of ${r}$ centimeters. What is the length, in centimeters, of an arc of the circle intercepted by a central angle of ${t}^\\circ$?"
    cands = [(F(r * r * t, 360), "This is the area of the sector. Arc length uses the circumference, $2\\pi r$."),
             (F(r * t, 360), "The full circumference is $2\\pi r$, not $\\pi r$."),
             (F(2 * r), "This is the whole circumference. Multiply by the fraction of the circle, $\\frac{" + str(t) + "}{360}$."),
             (F(2 * r * t, 180), "The fraction of the circle is the angle divided by $360^\\circ$, not $180^\\circ$.")]
    expl = (f"The arc is $\\frac{{{t}}}{{360}}$ of the circle. "
            f"The circumference is $2\\pi({r}) = {pi(2 * r)}$. "
            f"So the arc length is $\\frac{{{t}}}{{360}} \\times {pi(2 * r)} = {pi(ans)}$ centimeters.")
    return numq('cir_arc', 'medium', prompt, ans, cands, expl, R, fmt=pi)


def cir_sector(R):
    r = R.randint(2, 15); t = R.choice([30, 40, 45, 60, 72, 90, 120, 135, 144, 150, 180, 240, 270])
    ans = F(r * r * t, 360)
    prompt = f"A circle has a radius of ${r}$ inches. What is the area, in square inches, of a sector of the circle with a central angle of ${t}^\\circ$?"
    cands = [(F(2 * r * t, 360), "This is the arc length. Sector area uses the area of the circle, $\\pi r^2$."),
             (F(r * r), "This is the area of the whole circle. Multiply by the fraction $\\frac{" + str(t) + "}{360}$."),
             (F(r * r * t, 180), "The fraction of the circle is the angle divided by $360^\\circ$."),
             (F(r * t, 360), "Square the radius in the area formula.")]
    expl = (f"The sector is $\\frac{{{t}}}{{360}}$ of the circle. "
            f"The area of the circle is $\\pi({r})^2 = {pi(r * r)}$. "
            f"So the sector's area is $\\frac{{{t}}}{{360}} \\times {pi(r * r)} = {pi(ans)}$ square inches.")
    return numq('cir_sector', 'medium', prompt, ans, cands, expl, R, fmt=pi)


def cir_area_from_d(R):
    d = 2 * R.randint(2, 15)
    if R.random() < 0.5:
        ans = F(d * d, 4)
        prompt = f"A circular garden has a diameter of ${d}$ feet. What is the area of the garden, in square feet?"
        cands = [(F(d * d), "Use the radius, which is half the diameter, in $A = \\pi r^2$."), (F(d), "This is the circumference. Area is $\\pi r^2$."),
                 (F(d, 2), "Square the radius in the area formula."), (F(d * d, 2), "Square the radius, $\\frac{" + str(d) + "}{2}$, not half of $d^2$.")]
        expl = f"The radius is half the diameter: $r = {d // 2}$. The area is $\\pi r^2 = \\pi({d // 2})^2$. So $A = {pi(ans)}$ square feet."
        return numq('cir_area_from_d', 'easy', prompt, ans, cands, expl, R, fmt=pi)
    r = d // 2; A = r * r
    prompt = f"The area of a circle is ${pi(A)}$ square meters. What is the circumference of the circle, in meters?"
    cands = [(F(r), "This uses $\\pi r$. The circumference is $2\\pi r$."), (F(A), "This is the area. Find the radius first."),
             (F(2 * A), "Find $r$ from $\\pi r^2 = " + pi(A) + "$, then use $C = 2\\pi r$."), (F(4 * r), "The circumference is $2\\pi r$, where $r$ is the radius.")]
    expl = f"From $\\pi r^2 = {pi(A)}$, $r^2 = {A}$ and $r = {r}$. The circumference is $2\\pi r = 2\\pi({r})$. So $C = {pi(2 * r)}$ meters."
    return numq('cir_area_from_d', 'medium', prompt, F(2 * r), cands, expl, R, fmt=pi)


def cir_radian_arc(R):
    r = R.randint(2, 16); th = R.choice([F(1, 6), F(1, 4), F(1, 3), F(1, 2), F(2, 3), F(3, 4), F(5, 6), F(5, 4), F(3, 2)])
    ans = r * th
    prompt = f"A central angle in a circle with radius ${r}$ measures ${pi(th)}$ radians. What is the length of the arc intercepted by the angle?"
    cands = [(F(r * r) * th / 2, "This is the sector area, $\\frac{1}{2}r^2\\theta$. Arc length is $r\\theta$."),
             (th, "Multiply the angle in radians by the radius."),
             (2 * r * th, "With radians, arc length is $s = r\\theta$, without an extra factor of $2$."),
             (F(r) / th, "Multiply the radius by the angle, not divide.")]
    expl = (f"For an angle measured in radians, arc length is $s = r\\theta$. "
            f"Substitute: $s = {r} \\cdot {pi(th)}$. "
            f"So $s = {pi(ans)}$.")
    return numq('cir_radian_arc', 'medium', prompt, ans, cands, expl, R, fmt=pi)


def cir_inscribed(R):
    c = 2 * R.randint(15, 85)
    rev = R.random() < 0.5
    if rev:
        prompt = f"Points $A$, $B$, and $C$ lie on a circle with center $O$. Angle $ACB$ is an inscribed angle that intercepts arc $AB$, and the central angle $AOB$ measures ${c}^\\circ$. What is the measure of angle $ACB$?"
        ans = F(c, 2)
        cands = [(F(c), "An inscribed angle is half of the central angle that intercepts the same arc."), (F(2 * c) if 2 * c < 360 else F(360 - c), "An inscribed angle is half, not double, the central angle."),
                 (F(180 - c) if c < 180 else F(c - 90), "The inscribed angle is not supplementary to the central angle; it is half of it."), (F(90 - c // 2) if c < 180 else F(c // 2 + 20), "Take half of the central angle.")]
        expl = f"An inscribed angle has half the measure of the central angle that intercepts the same arc. The central angle measures ${c}^\\circ$. So $m\\angle ACB = \\frac{{{c}}}{{2}} = {fr(ans)}^\\circ$."
    else:
        i = c // 2
        prompt = f"Points $A$, $B$, and $C$ lie on a circle with center $O$. Inscribed angle $ACB$ intercepts arc $AB$ and measures ${i}^\\circ$. What is the measure of central angle $AOB$?"
        ans = F(c)
        cands = [(F(i), "The central angle is twice the inscribed angle that intercepts the same arc."), (F(i, 2), "The central angle is double the inscribed angle, not half."),
                 (F(180 - i), "The angles are not supplementary; the central angle is twice the inscribed angle."), (F(360 - c), "This is the measure of the major arc's central angle.")]
        expl = f"A central angle has twice the measure of an inscribed angle that intercepts the same arc. The inscribed angle measures ${i}^\\circ$. So $m\\angle AOB = 2 \\times {i} = {c}^\\circ$."
    cands = [x for x in cands if 0 < x[0] < 360]
    return numq('cir_inscribed', 'medium', prompt, ans, cands, expl, R, fmt=lambda v: f"{fr(v)}^\\circ")


def cir_point(R):
    h, k = R.randint(-6, 6), R.randint(-6, 6)
    a, b, r = R.choice([(3, 4, 5), (6, 8, 10), (5, 12, 13), (0, 5, 5), (4, 3, 5)])
    eq = f"({lin(h)})^2 + ({lin(k, 'y')})^2 = {r * r}"
    on = (h + a, k + b)
    offs = [(h + a + 1, k + b), (h + r, k + r), (h + a, k - b + 1), (h - a - 1, k + b - 1)]
    prompt = f"In the $xy$-plane, a circle has equation ${eq}$. Which of the following points lies on the circle?"
    pt = lambda p: f"$({p[0]}, {p[1]})$"
    wrong = []
    for p in offs:
        if (p[0] - h) ** 2 + (p[1] - k) ** 2 != r * r and pt(p) not in [w[0] for w in wrong] and p != on:
            dd = (p[0] - h) ** 2 + (p[1] - k) ** 2
            wrong.append((pt(p), f"Substitute this point: $(x{plus(-h)})^2 + (y{plus(-k)})^2 = {dd}$, not ${r * r}$."))
    if len(wrong) < 3: raise ValueError
    expl = (f"A point lies on the circle if it satisfies the equation. "
            f"For $({on[0]}, {on[1]})$: $({on[0]}{plus(-h)})^2 + ({on[1]}{plus(-k)})^2 = {a * a} + {b * b} = {r * r}$. "
            f"This matches the right side, so $({on[0]}, {on[1]})$ lies on the circle.")
    return textq('cir_point', 'medium', prompt, pt(on), wrong[:3], expl)


PLAN = {
 ('geometry-and-trigonometry', 'area-and-volume', 'ARV'): [(arv_rect, 8), (arv_triangle, 7), (arv_circle_from_circ, 8), (arv_prism_missing, 7), (arv_cylinder, 8), (arv_scale, 8), (arv_cube_sa, 7), (arv_sphere, 6), (arv_shaded, 6)],
 ('geometry-and-trigonometry', 'lines-angles-triangles', 'LAT'): [(lat_vertical, 10), (lat_triangle_sum, 10), (lat_parallel, 10), (lat_exterior, 8), (lat_isosceles, 8), (lat_similar, 8), (lat_polygon, 8), (lat_triangle_ineq, 8)],
 ('geometry-and-trigonometry', 'right-triangles-trigonometry', 'RTT'): [(rtt_hyp, 9), (rtt_leg, 9), (rtt_leg_irrational, 7), (rtt_ratio, 12), (rtt_cofunction, 9), (rtt_special, 10), (rtt_radians, 9), (rtt_side_from_trig, 10)],
 ('geometry-and-trigonometry', 'circles', 'CIR'): [(cir_eq_center, 10), (cir_expanded_center, 8), (cir_arc, 9), (cir_sector, 9), (cir_area_from_d, 9), (cir_radian_arc, 8), (cir_inscribed, 8), (cir_point, 8)],
}
