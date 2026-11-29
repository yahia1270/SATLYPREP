# Batch 14: generator artifacts the earlier regex pass missed (variable terms, "Add $-n$", "Divide by $1$").
import re
P = {}
def put(code, field, new, why):
    if CUR[code][field] != new: P.setdefault(code, {'_why': why})[field] = new

W1 = 'Generator artifact: "Subtract $-ax$" rephrased as "Add $ax$".'
for code in ['M-LEIOV-223', 'M-LEIOV-225', 'M-LEIOV-226', 'M-LEIOV-227', 'M-LEIOV-228']:
    for f in ('explanation', 'hintA', 'hintB', 'hintC', 'hintD'):
        s = CUR[code][f]
        s = re.sub(r'Subtract \$-(\d*x)\$ from both sides to collect the \$x\$-terms; adding it moves it the wrong way\.',
                   r'Add $\1$ to both sides to collect the $x$-terms; subtracting $\1$ moves it the wrong way.', s)
        s = re.sub(r'Subtract \$-(\d*x)\$ from both sides', r'Add $\1$ to both sides', s)
        put(code, f, s, W1)

W2 = 'Generator artifact: "Add $-n$" rephrased as "Subtract $n$"; "(2)" parentheses removed.'
for code in ['M-LEITV-088', 'M-LEITV-089']:
    s = re.sub(r'Add \$-(\d+)\$', r'Subtract $\1$', CUR[code]['explanation']).replace('4 - (2)', '4 - 2')
    put(code, 'explanation', s, W2)

W3 = 'Generator artifact: hint said "Subtract $-a(b)$"; rewritten to name the sign error that produces this choice.'
put('M-LEITV-206', 'hintD', 'Since $-6(-5) = 30$, subtract $30$ from both sides: $4k = 10 - 30 = -20$. Adding $30$ instead gives $4k = 40$, so $k = 10$.', W3)
put('M-LEITV-209', 'hintD', 'Since $-(-6) = 6$, subtract $6$ from both sides: $k = 9 - 6 = 3$. Adding $6$ instead gives $15$.', W3)

W4 = 'Generator artifact: redundant "Divide by $1$" step and "$1x$" removed; hints name the error behind each choice.'
put('M-LI-001', 'explanation', 'Add $6$ to both sides: $x \\geq 26$. Adding the same number to both sides does not change the direction of the inequality.', W4)
put('M-LI-214', 'explanation', 'Subtract $6$ from both sides: $x < -1 - 6$, so $x < -7$. Subtracting the same number from both sides does not change the direction of the inequality. Therefore, the answer is C.', W4)
put('M-LI-214', 'hintA', 'Subtracting $6$ from both sides gives $x < -7$. Subtracting a number does not reverse the inequality symbol; only multiplying or dividing by a negative number does.', W4)
put('M-LI-214', 'hintB', 'This adds $6$ to $-1$. To undo $+6$, subtract $6$ from both sides: $x < -1 - 6 = -7$.', W4)
put('M-LI-214', 'hintD', 'This has the right size but the wrong sign. Subtract $6$ from both sides: $-1 - 6 = -7$, not $7$.', W4)
put('M-LI-215', 'explanation', 'Subtract $1$ from both sides: $x < 7 - 1$, so $x < 6$. Subtracting the same number from both sides does not change the direction of the inequality. Therefore, the answer is D.', W4)
put('M-LI-215', 'hintA', 'This subtracts in the wrong order. Subtract $1$ from both sides: $7 - 1 = 6$, not $-6$.', W4)
put('M-LI-215', 'hintB', 'This adds $1$ to $7$. To undo $+1$, subtract $1$ from both sides: $x < 7 - 1 = 6$.', W4)
put('M-LI-215', 'hintC', 'Subtracting $1$ from both sides gives $x < 6$. Subtracting a number does not reverse the inequality symbol; only multiplying or dividing by a negative number does.', W4)
