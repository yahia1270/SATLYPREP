# Batch 01: wrong keys, multiple-correct, disputed key, garbled stems, broken contexts,
# rendering defects, defective choice sets, misleading explanations, exact duplicate.
import re
P = {}

# ---- Wrong keys in the sqrt(x^n) template ----
for code, n, k, kdisp in [('M-SPR-404', 12, '6', '6'), ('M-SPR-409', 3, '3/2', r'\frac{3}{2}'),
                          ('M-SPR-413', 6, '3', '3'), ('M-SPR-414', 8, '4', '4')]:
    acc = '3/2|1.5' if k == '3/2' else k
    P[code] = dict(correctChoice=k, acceptedAnswers=acc, difficulty='easy' if n % 2 == 0 else 'medium',
        explanation=(rf"A square root is the $\frac{{1}}{{2}}$ power, so $\sqrt{{x^{{{n}}}}}=\left(x^{{{n}}}\right)^{{1/2}}=x^{{{n}/2}}=x^{{{kdisp}}}$. "
                     rf"Therefore $k={kdisp}$" + (r" (or $1.5$)." if k == '3/2' else ".") +
                     (rf" Check: $\left(x^{{{kdisp}}}\right)^2=x^{{{n}}}$." )),
        _why='Wrong key: sqrt(x^n) = x^(n/2). Key and explanation corrected; difficulty relabelled (one-step).')

P['M-SPR-451'] = dict(promptText=r"What is the greater of the two solutions to $x^2=11x-28$?",
    explanation=r"Rearrange so one side is $0$: $x^2-11x+28=0$. Factor: $(x-4)(x-7)=0$, so $x=4$ or $x=7$. The greater solution is $7$.",
    _why='Both roots (4 and 7) are positive, so "the positive solution" had two answers; the rearranged equation in the explanation also had the wrong sign (-28).')

P['M-OVD-048'] = dict(choiceB='The mean decreases, and the median stays the same.',
    explanation=r"With $125$, the sum is $239$, so the mean is $\frac{239}{7}\approx 34.1$; the median (4th of 7 values) is $17$. Without it, the mean is $\frac{114}{6}=19$ and the median is the average of the 3rd and 4th of 6 values, $\frac{17+17}{2}=17$. So the mean decreases by about $15$, and the median does not change. An outlier pulls the mean much more than the median.",
    hintA=r"$125$ is far above the other values, so removing it lowers the mean rather than raising it.",
    hintC=r"Removing $125$ lowers the total by much more than it lowers the count, so the mean must change.",
    hintD=r"Find the median both ways: it is $17$ before and after, so it does not decrease at all.",
    _why='Keyed statement presupposed a median decrease; reworded so the key is exactly true. Hints made specific.')

# ---- Garbled stems ----
for code, rhs, r2, r in [('M-NES-408', '96', '100', '10'), ('M-NES-418', '5', '9', '3')]:
    P[code] = dict(promptText=rf"In the $xy$-plane, the graph of $x^2 + 4x + y^2 = {rhs}$ is a circle. What is the radius of the circle?",
        explanation=rf"Complete the square for $x$: half of $4$ is $2$, and $2^2=4$, so add $4$ to both sides: $x^2+4x+4+y^2={rhs}+4$. This gives $(x+2)^2+y^2={r2}$. There is no $y$-term, so $y^2$ is already a perfect square. Since $r^2={r2}$, the radius is $r=\sqrt{{{r2}}}={r}$.",
        _why='Stem contained "y^2y" (= y^3), a generator artifact; corrected to y^2 and explanation rewritten.')
P['M-NES-408'].update(hintA=r"$2$ is half the $x$-coefficient, which locates the center at $x=-2$; it is not the radius.",
    hintC=r"$96$ is the constant before completing the square. Add $4$ to both sides first; the result is $r^2$, not $r$.",
    hintD=r"$100$ is $r^2$. The radius is $\sqrt{100}$.")
P['M-NES-418'].update(hintA=r"$2$ is half the $x$-coefficient, which locates the center at $x=-2$; it is not the radius.",
    hintC=r"$5$ is the constant before completing the square. Add $4$ to both sides first; the result is $r^2$, not $r$.",
    hintD=r"$9$ is $r^2$. The radius is $\sqrt{9}$.")

# ---- Statistical-claims template (M-ESC-001..016): nonsensical contexts, redundant wording, generic hints ----
def esc_fix(code):
    r = CUR[code]; pr = r['promptText']; ex = r['explanation']
    plant = 'tomato plants' in pr
    pr = pr.replace('Researchers selected adult volunteers who volunteered.', 'Researchers recruited adult volunteers through a newspaper advertisement.')
    pr = pr.replace('Researchers selected volunteers who volunteered.', 'Researchers recruited volunteers through a newspaper advertisement.')
    if plant:
        pr = pr.replace('Researchers selected tomato plants who volunteered.', 'Researchers selected tomato plants from a single greenhouse.')
        pr = pr.replace('a random sample of tomato plants from a large population', 'a random sample of tomato plants from a large commercial farm')
        pr = pr.replace('They let each one choose whether to use a new fertilizer.', 'The worker caring for each plant decided whether to give it a new fertilizer.')
        pr = pr.replace('They randomly assigned half of them to use a new fertilizer and the other half not to.', 'They randomly assigned half of them to receive a new fertilizer and the other half not to.')
        pr = pr.replace('Those who used a new fertilizer grew taller than those who did not.', 'Those that received the new fertilizer grew taller than those that did not.')
        ex = ex.replace('The participants were', 'The plants were')
    ra = 'randomly assigned' in pr; rs = 'random sample' in pr
    unit = 'plants' if plant else ('students' if 'students' in pr else ('adult volunteers' if 'adult volunteers' in pr else 'volunteers'))
    m = re.search(r'to (?:use|receive) (a new [a-z ]+?|a [a-z ]+?) and the other half', pr) or re.search(r'whether to (?:use|give it) (a [a-z ]+?)\.', pr)
    treat = m.group(1) if m else 'the treatment'
    who = ('the worker caring for each plant decided whether to apply it' if plant else f'the {unit} chose for themselves whether to use it')
    sample = ('a random sample from a large population' if rs else ('plants from a single greenhouse' if plant else f'{unit} who signed up on their own'))
    H = {}
    for L in 'ABCD':
        if L == r['correctChoice']: continue
        c = r['choice' + L]
        claims_cause = c.startswith('Using')
        claims_gen = ('in the population' in c) or (c.startswith('There is an association between'))
        parts = []
        if claims_cause and not ra:
            parts.append(f'This choice claims cause and effect, but {treat} was not randomly assigned: {who}, so some other difference between the groups could explain the result.')
        if (not claims_cause) and ra:
            parts.append(f'This choice says no cause-and-effect conclusion can be drawn, but {treat} was randomly assigned, which is exactly what supports a causal conclusion.')
        if claims_gen and not rs:
            parts.append(f'It also extends the finding to a whole population, but the study used {sample}, not a random sample.' if parts else f'This choice extends the finding to a whole population, but the study used {sample}, not a random sample.')
        if (not claims_gen) and rs:
            parts.append('It also says the results may not generalize, but the subjects were a random sample from the population, so they do.' if parts else 'This choice says the results may not generalize, but the subjects were a random sample from the population, so they do.')
        H['hint' + L] = ' '.join(parts) if parts else 'Compare what this choice claims about cause and about the population with how the study was designed.'
    return dict(promptText=pr, explanation=ex, **H)

for i in range(1, 17):
    c = f'M-ESC-{i:03d}'
    P[c] = esc_fix(c)
    P[c]['_why'] = 'Template fix: removed "plants who volunteered" / "volunteers who volunteered" wording; hints now name the specific design flaw for each choice.'

# ---- Delivery "van" template: impossible/unrealistic contexts ----
for code, empty, per, sym, word, lim in [('M-LI-233', 80, 12, r'\leq', 'at most', 284), ('M-LI-241', 110, 3, r'\leq', 'no more than', 188),
                                       ('M-LI-243', 70, 15, '<', 'less than', 400), ('M-LI-244', 180, 11, r'\leq', 'no more than', 620)]:
    r = CUR[code]; d = {}
    for f in ['choiceA', 'choiceB', 'choiceC', 'choiceD', 'explanation', 'promptText']:
        v = r[f]
        v = re.sub(r'(\\leq|\\geq|<|>) (\d+)\$', lambda m: f'{m.group(1)} {lim}$', v)
        v = v.replace('A delivery van weighs', 'An empty delivery cart weighs').replace('pounds empty, and each package', 'pounds, and each package loaded onto it')
        v = re.sub(r'(at most|no more than|less than) \$\d+\$', lambda m: f'{m.group(1)} ${lim}$ pounds', v)
        d[f] = v
    phrase = {'at most': 'At most', 'no more than': 'No more than', 'less than': 'Less than'}[word]
    meaning = 'the total must stay below' if sym == '<' else 'the total can equal or be smaller than'
    d['explanation'] = (rf"The total weight is the cart's empty weight plus ${per}$ pounds for each package: ${empty} + {per}p$. "
                        rf'"{phrase} ${lim}$ pounds" means {meaning} ${lim}$, so use ${sym}$: ${empty} + {per}p {sym} {lim}$.')
    d['_why'] = 'Context fixed: an 80-180 lb "van" with a total-weight cap below its empty weight was unrealistic or impossible; now a cart with a reachable limit.'
    P[code] = d

# ---- Density template: unrealistic materials ----
P['M-RRP-039'] = dict(promptText=CUR['M-RRP-039']['promptText'].replace('A block of glass', 'A block of a copper alloy'),
    hintB=r"$523$ is not $9.5\times 50$. Multiply the density by the volume.", hintC=r"$571$ is not $9.5\times 50$. Multiply the density by the volume.",
    hintD=r"$4{,}750$ is ten times too large; $9.5\times 50=475$.",
    _why='Glass at 9.5 g/cm^3 is unrealistic (about 2.5); material changed to a copper alloy. Generic hints replaced.')
P['M-RRP-041'] = dict(promptText=CUR['M-RRP-041']['promptText'].replace('A block of wood', 'A block of granite'),
    _why='Wood at 3 g/cm^3 is unrealistic (under 1); material changed to granite (about 2.7-3).')

# ---- Defective choice sets ----
P['M-EM-211'] = dict(choiceB=r"$\dfrac{1}{x + 1}$",
    hintB=r"The denominator is $1 + \dfrac{1}{x}$, not $x + 1$. Write it as the single fraction $\dfrac{x+1}{x}$ before taking the reciprocal.",
    _why='Choices A (x+1) and B (1+x) were the same expression; B replaced with a distinct, plausible slip.')
P['M-EM-149'] = dict(choiceA=r"$(2x + 2)(x + 6)$",
    hintA=r"Expand this choice: the outer and inner products give $12x + 2x = 14x$, not $11x$.",
    _why='Distractors A and C both expanded to 2x^2+10x+12; A replaced.')

# ---- Misleading explanations ----
P['M-SOTLE-271'] = dict(difficulty='medium',
    explanation=r"Divide the first equation by $5$: $x + y = 5$. (Dividing the second equation by $4$ gives the same result, $x+y=5$. The two equations describe the same line, so $x$ and $y$ individually can take infinitely many values, but every solution has $x + y = 5$.)",
    hintA=r"Check the sign: $25 \div 5 = 5$, not $-5$.",
    hintB=r"The system does not determine $x$ or $y$ individually; only the sum $x+y$ is fixed. Divide the first equation by $5$.",
    hintC=r"$4$ is a coefficient in the second equation. Divide that equation by $4$: $x + y = \frac{20}{4}$.",
    _why='Explanation implied a unique solution (x=7, y=-2) for a dependent system; rewritten. Hints made specific; one-step item relabelled medium.')
P['M-SOTLE-276'] = dict(difficulty='medium',
    explanation=r"Divide the first equation by $5$: $x + y = 3$. (Dividing the second equation by $4$ gives the same result. The two equations describe the same line, so the system has infinitely many solutions, but every solution has $x + y = 3$.)",
    hintB=r"$4$ is a coefficient in the second equation. Divide that equation by $4$: $x+y=\frac{12}{4}$.",
    hintC=r"$5$ is a coefficient in the first equation. Divide that equation by $5$: $x+y=\frac{15}{5}$.",
    hintD=r"$27$ comes from adding the equations, which gives $9x+9y=27$. You still need to divide by $9$.",
    _why='Explanation implied a unique solution for a dependent system; rewritten. Generic hints replaced.')
P['M-SPR-303'] = dict(difficulty='medium',
    explanation=r"A linear system has no solution when its two lines are parallel: equal slopes but different intercepts. Both equations have $5y$, so the lines are parallel exactly when the $x$-coefficients match: $k = 4$. Check: $4x+5y=10$ and $4x+5y=5$ would require the same expression to equal both $10$ and $5$, which is impossible, so there is no solution.",
    _why='Explanation was circular ("4/4 = 5/5, so k = 4"); rewritten.')

# ---- Exact duplicate of a mock-exam item ----
P['M-SPR-094'] = dict(promptText=r"A right triangle has legs of lengths $12$ and $16$. What is the length of its hypotenuse?",
    correctChoice='20', acceptedAnswers='20',
    explanation=r"By the Pythagorean theorem, $c^2=12^2+16^2=144+256=400$. Since $c>0$, $c=\sqrt{400}=20$.",
    _why='Exact duplicate of M2026PM-M2E-010 (legs 6 and 8); numbers changed.')

# ---- Disputed / multiple-correct R&W ----
P['RW-TRN-126'] = dict(
    passageText="Octopuses have about 500 million neurons, a number comparable to that of dogs. Where those neurons are found, however, is highly unusual. ______ roughly two-thirds of them are located not in the brain but in the arms, which can respond to touch and taste with some independence.",
    choiceA='Specifically,', choiceB='Nevertheless,', choiceC='In contrast,', choiceD='Similarly,',
    explanation="Passage evidence: “Where those neurons are found, however, is highly unusual.”\n\nThe second sentence makes a general claim: the location of the neurons is unusual. The third sentence gives the precise detail that explains that claim (two-thirds of the neurons are in the arms). A transition that introduces a specific example or detail of a general statement is needed, so \"Specifically\" fits. \"Nevertheless\" would signal that the detail happens despite the previous point, \"in contrast\" would signal an opposing idea, and \"similarly\" would signal a parallel case; none of these relationships is present.\n\nThe correct answer is A: Specifically,",
    hintB='"Nevertheless" means "despite that," but the detail about the arms does not go against the claim that the neurons\' location is unusual; it illustrates it.',
    hintC='"In contrast" introduces an opposing idea, but the third sentence supports the second rather than opposing it.',
    hintD='"Similarly" introduces a parallel example, but the third sentence is the specific detail behind the claim, not a separate comparable case.',
    _why='Disputed key: after "Unlike in most animals," the keyed "specifically" was awkward and "though" was defensible. Passage restructured so only "Specifically" fits.')

P['RW-BND-045'] = dict(
    passageText="Before the first practice of the season, the cross-country coach gave each runner three ______ hydrate before every workout, stretch for ten minutes afterward, and record the day's mileage in a training log.",
    choiceA='instructions, and', choiceB='instructions;', choiceC='instructions', choiceD='instructions:',
    explanation="Passage evidence: “the cross-country coach gave each runner three ______ hydrate before every workout, stretch for ten minutes afterward, and record the day's mileage”\n\nThe first part of the sentence is a complete independent clause that announces \"three instructions,\" and what follows is the list of those instructions. A colon is the standard way to introduce a list after an independent clause, so D is correct. A semicolon (B) must join two independent clauses, but the list is not a clause. Leaving out punctuation (C) runs the list directly into the noun it explains. Adding \"and\" (A) makes the list look like a second action the coach performed, which is ungrammatical (\"gave … and hydrate\").\n\nThe correct answer is D: instructions:",
    hintA='"Gave each runner three instructions, and hydrate…" joins a past-tense clause to a command; the list explains the instructions instead.',
    hintB='A semicolon needs a complete independent clause on both sides, and "hydrate before every workout, stretch…, and record…" is a list of instructions.',
    hintC='Without punctuation, "three instructions hydrate before every workout" reads as if the instructions were hydrating.',
    _why='Comma choice was also defensible (appositive); item rewritten so only the colon works, with a 30-word passage and a full explanation.')

P['RW-BND-118'] = dict(
    passageText="During a 2019 survey of extreme environments, microbiologists found that the bacteria thrived in an unlikely ______ the water in the cooling ponds of nuclear reactors is warm, nearly free of nutrients, and exposed to radiation that would kill most organisms.",
    choiceA='setting', choiceB='setting,', choiceC='setting, which', choiceD='setting:',
    explanation="Passage evidence: “the bacteria thrived in an unlikely ______ the water in the cooling ponds of nuclear reactors is warm, nearly free of nutrients, and exposed to radiation”\n\nBoth parts of this sentence are independent clauses, and the second explains why the setting is \"unlikely.\" A colon can join an independent clause to a second clause that explains it, so D is correct. With no punctuation (A), the two clauses are fused into a run-on. A comma alone (B) creates a comma splice. \"Which\" (C) turns the second part into a relative clause, but \"which the water … is warm\" is ungrammatical because \"which\" has no role in that clause.\n\nThe correct answer is D: setting:",
    hintA='Two independent clauses cannot be joined with no punctuation; that creates a run-on sentence.',
    hintB='A comma alone cannot join two independent clauses; that is a comma splice.',
    hintC='"Which the water in the cooling ponds is warm" has no place for "which" to fit grammatically.',
    _why='Comma choice was defensible (appositive); item rewritten so only the colon works, with a longer passage and a full explanation.')

P['RW-FSS-077'] = dict(
    passageText="A single barn ______ nest is built from as many as 1,200 beakfuls of mud, each carried separately from a nearby puddle or stream, so constructing it can take the bird a week or more.",
    choiceA='swallows', choiceB="swallows's", choiceC="swallow's", choiceD="swallows'",
    correctChoice='C',
    explanation="Passage evidence: “A single barn ______ nest is built from as many as 1,200 beakfuls of mud”\n\nThe nest belongs to one bird (\"a single,\" \"the bird\"), so the blank needs a singular possessive noun: \"swallow's.\" \"Swallows\" (A) is a plain plural and shows no possession. \"Swallows'\" (D) is plural possessive, which conflicts with \"a single\" and \"the bird.\" \"Swallows's\" (B) is not a standard form.\n\nThe correct answer is C: swallow's",
    hintA='"Swallows" is a plural noun with no apostrophe, so it cannot show that the nest belongs to the bird.',
    hintB='"Swallows\'s" is not a standard possessive form in English.',
    hintC='', hintD='The plural possessive conflicts with "A single" and "the bird," which show that one swallow owns the nest.',
    _why='Generic singular "swallow\'s" was also defensible; passage rewritten so the number is explicit, key changed to C.')

P['RW-FSS-110'] = dict(
    passageText="To learn how far plains zebras travel between Namibia and Botswana, researchers fitted GPS collars around eight ______ necks and recorded each animal's position every hour for a full year.",
    choiceA="zebra's", choiceB='zebras', choiceC="zebras'", choiceD="zebras's",
    explanation="Passage evidence: “researchers fitted GPS collars around eight ______ necks”\n\nThe necks belong to eight animals, so the blank needs a plural possessive noun: \"zebras'.\" \"Zebra's\" (A) is singular possessive, which conflicts with \"eight.\" \"Zebras\" (B) is a plain plural and shows no possession. \"Zebras's\" (D) is not a standard form.\n\nThe correct answer is C: zebras'",
    hintA='"Zebra\'s" is singular possessive, but the necks belong to eight zebras.',
    hintB='"Zebras" has no apostrophe, so it cannot show that the necks belong to the animals.',
    hintD='"Zebras\'s" is not a standard possessive form; a plural ending in -s takes only an apostrophe.',
    _why='"Wildebeest" has an unmarked plural, so "wildebeest\'s" was also defensible; animal changed and number made explicit.')

P['RW-FSS-125'] = dict(
    passageText="Over six months, researchers followed the twelve ______ daily routines in Borneo's Sabangau Forest and found that the apes spent more than half of each day feeding, mostly on fruit and young leaves.",
    choiceA='orangutans', choiceB="orangutans'", choiceC="orangutans's", choiceD="orangutan's",
    explanation="Passage evidence: “researchers followed the twelve ______ daily routines”\n\nThe routines belong to twelve apes, so the blank needs a plural possessive noun: \"orangutans'.\" \"Orangutan's\" (D) is singular possessive, which conflicts with \"twelve.\" \"Orangutans\" (A) is a plain plural and shows no possession. \"Orangutans's\" (C) is not a standard form.\n\nThe correct answer is B: orangutans'",
    hintA='"Orangutans" has no apostrophe, so it cannot show that the routines belong to the apes.',
    hintC='"Orangutans\'s" is not standard; a plural ending in -s takes only an apostrophe.',
    hintD='"Orangutan\'s" is singular possessive, but the routines belong to twelve orangutans.',
    _why='Generic singular "orangutan\'s habitat" was defensible; passage rewritten so the number is explicit.')

# ---- Rendering: bare $ currency read as LaTeX ----
P['RW-COE-106'] = dict(
    choiceA=r"Port Ellis had the highest median rent of the three cities in 2018, at \$1,420 per month, and Lakemont had the lowest.",
    choiceC=r"Brookhaven's median rent rose by \$460 per month between 2018 and 2023, while Port Ellis's rose by only \$140.",
    choiceD=r"In 2023, Brookhaven's median rent was \$1,610 per month, the highest of the three cities shown in the table.",
    hintA='This describes 2018 rent levels only; it says nothing about how much rent grew in percentage terms.',
    hintC='Dollar increases are not percentage increases, and this choice leaves out Lakemont entirely.',
    hintD='A single 2023 value shows neither a change over time nor a percentage comparison.',
    _why='Escaped currency $ (rendered as LaTeX in the app); distractors lengthened to remove the answer-length cue.')
r = CUR['RW-COE-121']
P['RW-COE-121'] = {f: re.sub(r'(?<!\\)\$(?=\d)', r'\\$', r[f]) for f in ['choiceA', 'choiceB', 'choiceC', 'choiceD', 'explanation']}
P['RW-COE-121']['_why'] = 'Escaped currency $ so the app does not render the text as LaTeX.'
P['RW-COE-174'] = dict(
    passageText=CUR['RW-COE-174']['passageText'].replace('cost $90', r'cost \$90').replace('cost $10', r'cost \$10'),
    choiceA=r"Participants who were told the wine cost \$90 used more positive and more varied words when describing its flavor to the researchers afterward.",
    choiceB="Participants who reported drinking wine regularly gave higher ratings to every wine they tasted than did participants who rarely drank wine.",
    choiceD=r"When told the wine cost \$10, participants were more likely to say they would buy a bottle of it for themselves or as a gift for a friend.",
    _why='Escaped currency $; distractors lengthened to remove the answer-length cue.')

# ---- Rendering: Markdown **bold** not supported by MathText ----
P['M2026PRW-M1-006'] = dict(passageText=CUR['M2026PRW-M1-006']['passageText'].replace('**', ''),
    promptText='Which choice best describes the function of the second sentence in the overall structure of the text?', hintB='',
    _why='Prompt referred to "the sentence in bold," but **bold** is not rendered; prompt now names the sentence. Removed hint on the correct choice.')
P['M2026PRW-M2-006'] = dict(passageText=CUR['M2026PRW-M2-006']['passageText'].replace('**', ''),
    promptText='Which choice best describes the function of the second sentence in the overall structure of the text?', hintD='',
    _why='Prompt referred to "the sentence in bold," but **bold** is not rendered; prompt now names the sentence. Removed hint on the correct choice.')
P['M2026PRW-M1-004'] = dict(
    passageText="Several critics tempered their praise of the documentary's sweeping Arctic footage, noting that the film's narration often overstated what the scientists it interviewed had actually found.",
    promptText='As used in the text, what does the word “tempered” most nearly mean?',
    choiceA='hardened', choiceB='moderated', choiceC='repeated', choiceD='concealed', correctChoice='B',
    explanation='The critics still praised the footage, but they added a reservation about the narration, so their praise became less complete or less enthusiastic. "Tempered" here means moderated.',
    hintA='"Temper" can mean to harden metal, but the critics are limiting their praise, not making it stronger.',
    hintB='', hintC='The critics did not simply say the same praise again; they added a reservation.',
    hintD='The critics did not hide their praise; they qualified it with a criticism of the narration.',
    _why='Literal ** markup removed; scenario recycled RW-WIC-173 ("qualify"), so a new word and context were written. Removed hint on the correct choice.')
