# SATlyPrep Question Bank: Independent Production-Readiness Audit

**Source:** `satlyprep_all_questions_with_gridins.csv` (5,169 rows, 23 columns). The original file was not modified.
**Per-question ledger (deliverable 3):** `ledger.csv` has one row for each of the 5,169 IDs, giving status, answer-verification level, every issue, its fix, and what it affects.
**Final verdict: NOT READY FOR PRODUCTION**

---

## How this audit was done (verified vs. judged)

| Layer | Coverage | Method |
|---|---|---|
| Structural/data integrity | **100% (5,169)** | Python CSV parse; checks on IDs, fields, keys, choices, metadata, encoding, hints |
| Rendering | **100%** | Every math token run through the app's own tokenizer (`src/components/MathText.tsx`) and KaTeX 0.19.1 |
| Duplicates/templates | **100%** | Exact match, 5-gram Jaccard similarity, and "numbers-stripped" template signatures |
| Answer key, math | **100% (3,592)** | 889 re-solved by sympy (equations, systems, equivalence). The other 2,703 re-solved by hand by the auditor (every SPR, every MC item), including items whose key already matched the explanation |
| Answer key, R&W | **100% (1,577) hand-solved** | Every item in all 10 skills re-solved by the auditor without looking at the key, then compared with it. Answers were recorded per line number and reconciled: 1,577 IDs, no gaps |
| Difficulty, alignment, distractors, explanations | 100% heuristic, plus judgment on every hand-solved item | Explanation length and step analysis, answer-length bias, hint reuse, implausible-distractor detection |
| External plagiarism check | **Not performed** | No web comparison was run. **This audit makes no claim that the bank is free of copied or plagiarized content.** |

Answer-verification level is recorded per item in `ledger.csv` (column `answer_verification`: A = hand-solved, B = machine-solved). **Every one of the 5,169 answer keys was independently re-solved.**

---

## 1. Executive Summary

| Metric | Count |
|---|---|
| Total questions audited | **5,169** (3,592 Math, 1,577 R&W; 898 grid-in/SPR) |
| PASS | **2,916** (56.4%) |
| MINOR ISSUE | **2,112** (40.9%) |
| MAJOR ISSUE | **136** (2.6%) |
| REJECT | **5** (0.1%) |
| Unpublished (`isPublished=false`, mock sets) | 147 (counted in the statuses above) |
| **Overall quality (PASS share)** | **56.4%**; 97.3% are usable after minor fixes |
| **Production verdict** | **NOT READY FOR PRODUCTION** |

**Headline findings**

1. **Wrong answer keys (verified):** four grid-ins in the `√(x^n) = x^k` template (M-SPR-404/409/413/414) have wrong keys *and* wrong explanations. M-SPR-451 has two correct answers but accepts only one.
2. **Six R&W items have a defensible second answer or a disputed key** (RW-TRN-126, RW-BND-045, RW-BND-118, RW-FSS-077, RW-FSS-110, RW-FSS-125).
3. **Rendering defects in the live app:** five items render garbled or with literal markup. Bare `$` currency signs are parsed as LaTeX by `MathText` (RW-COE-106/121/174), and `**bold**` is not rendered although two prompts depend on "the sentence in bold".
4. **A systemic test-wiseness cue:** in R&W, choosing the longest option scores **51.9%** (chance is 25%). In Rhetorical Synthesis the key is the uniquely longest choice 89% of the time, in Command of Evidence 86%, and in Central Ideas 79%.
5. **SAT authenticity gaps:** the bank has **no figures or graphs at all** (`diagramUrl` is empty in all 5,169 rows). About 70% of math items (2,531) are number-swapped clones of 697 templates. 113 R&W items are elementary-level.
6. **Explanation and hint quality:** 945 hint slots use boilerplate ("This value is too small… Recheck each step"), 311 R&W explanations have a core of 60 characters or less, and about 60 math explanations contain generator artifacts ("Subtract −8", "Divide by 1", "1k = 3").

What is solid: the CSV is clean (no encoding, delimiter or field-count errors, no duplicate IDs, no missing keys or choices). Every math expression renders in KaTeX. Domain distribution matches the official Digital SAT blueprint almost exactly. Apart from the √ template, the math keys are reliable: 0 errors in 3,587 other independently solved math items. In R&W, my answers matched every key except the six items listed in Section 2.

---

## 2. Critical Error Report (wrong, ambiguous, or no valid answer)

| ID | Skill | Provided key | Correct | Problem |
|---|---|---|---|---|
| **M-SPR-404** | Equivalent expressions | 4 | **6** | √(x¹²) = x⁶. The explanation writes "x^{12/2} = x^4". |
| **M-SPR-409** | Equivalent expressions | 3 | **3/2 (1.5)** | √(x³) = x^{3/2}. The explanation writes "x^{3/2} = x^3". |
| **M-SPR-413** | Equivalent expressions | 2 | **3** | √(x⁶) = x³. |
| **M-SPR-414** | Equivalent expressions | 2 | **4** | √(x⁸) = x⁴. |
| **M-SPR-451** | Nonlinear equations | 7 only | **4 and 7** | "The positive solution to x² = 11x − 28": both roots are positive. |
| RW-TRN-126 | Transitions | A "specifically" | B "though" is defensible and arguably better | The contrast is with "comparable to dogs"; the explanation's rejection of B is unsound. |
| RW-BND-045 | Boundaries | D (colon) | A (comma) also acceptable | "one goal for the year, to finish the marathon" is a standard appositive. |
| RW-BND-118 | Boundaries | B (colon) | D (comma) also acceptable | "one unlikely place, the cooling ponds…" |
| RW-FSS-077 | Form/Structure | D swallows' | C swallow's also acceptable | Generic singular. |
| RW-FSS-110 | Form/Structure | C wildebeests' | A wildebeest's also acceptable | "Wildebeest" is a standard plural. |
| RW-FSS-125 | Form/Structure | B orangutans' | D orangutan's also acceptable | Species-level generic singular. |

Fundamentally incorrect or misleading explanations (key correct): **M-SOTLE-271, M-SOTLE-276** (claim a unique solution for a dependent system), **M-SPR-303** (circular "4/4 = 5/5, so k = 4"). Unusable stems: **M-NES-408, M-NES-418** ("y^2y"). Nonsensical contexts: **M-ESC-002/010/012** ("tomato plants who volunteered … let each one choose"). Impossible context: **M-LI-244**.

**Root cause:** the four wrong keys share one generator template, so the error is systematic rather than random. Every generator template should be unit-tested against a CAS before regeneration.

---

## 3. Question-by-Question Audit

See **`ledger.csv`** (5,169 rows, one per ID, none missing or duplicated; reconciled against the source). Columns: `code, subject, domain, skill, labelled_difficulty, questionType, isPublished, key, status, answer_verification, issue_count, severities, categories, problems, recommended_fixes, affects`.

Issue-category totals across the bank:

| Category | Severity | Items |
|---|---|---|
| Wrong answer key | CRITICAL | 4 |
| Multiple correct answers | CRITICAL / MAJOR | 1 / 5 |
| Disputed key | MAJOR | 1 |
| Rendering broken in app | MAJOR / MINOR | 5 / 1 |
| Garbled math stem | MAJOR | 2 |
| Nonsensical or impossible context | MAJOR | 4 |
| Duplicate / equivalent choices | MAJOR | 2 (M-EM-211 has `x+1` and `1+x`; M-EM-149 has two distractors that are equal) |
| Exact duplicate item | MAJOR | 1 (M-SPR-094 = M2026PM-M2E-010) |
| Misleading explanation | MAJOR | 3 |
| Elementary-level / not SAT-representative | MAJOR | 113 |
| Boilerplate distractor hints | MINOR | 945 |
| Answer-length cue (key ≥30% longer than every other choice) | MINOR | 436 |
| Difficulty mislabel (heuristic or hand-review) | MINOR | 348 |
| Thin R&W explanation (core ≤60 chars) | MINOR | 311 |
| Passage shorter than SAT range (<20 words) | MINOR | 257 |
| Implausible distractors (non-integer counts, probability ≥ 1, near-identical choices) | MINOR | 95 |
| Explanation generator artifacts | MINOR | 55 |
| "Table/scatterplot shows…" with no visual | MINOR | 45 |
| Near-duplicates / effective duplicates | MINOR | 50 |
| Formatting artifacts ("0x", "+0", "(x)^2", "1\pi"), typos | MINOR | 18 |

---

## 4. Difficulty and SAT Alignment Report

**Blueprint alignment (domain share): matches the official blueprint.** Math: Algebra 35.0% / Advanced Math 35.0% / Problem-Solving and Data Analysis 15.0% / Geometry and Trigonometry 15.0% (official ≈35/35/15/15). R&W: Craft & Structure 27.5% / Information & Ideas 27.5% / Standard English Conventions 25.2% / Expression of Ideas 19.9% (official ≈28/26/26/20). SPR share of math is 25% (official ≈25%).

**Authenticity, by tier (auditor judgment):**

| Tier | Where it applies | Notes |
|---|---|---|
| Fully SAT-authentic | Most hand-written R&W in Words in Context, Boundaries/FSS (higher numbers), Transitions (TRN-042+), Cross-Text, Text Structure; the M2026 mock sets; harder math (M-LEIOV-077+, M-LF-077+, M-NES-170+) | Academic passages, SAT stems, plausible traps |
| SAT-aligned but generic | Most templated math (M-SPR, M-RRP, M-PCT, M-ARV, M-CIR, M-OVD, M-PRB, M-INF, M-ESC), many CID/INF/RSY | Correct skill, but formulaic stems, recycled contexts (cupcakes/muffins, gyms, bacteria doubling), and distractors that are trivially eliminable |
| Not representative | 113 elementary items (BND-008–019, FSS-007–016/023–039, TRN-009–019/027–041, CID-004–013, COE-004–013, INF-004–013, RSY-008–013, TSP-004–015) and 20 myth-busting CTC pairs with absurd distractors; one-step recall SPR (radius→diameter, supplementary angles, "15% of 80") | Below SAT level |

**Structural authenticity gaps:**
- **No graphs or figures anywhere.** All 5,169 `diagramUrl` values are empty. The real Digital SAT relies heavily on figures: geometry diagrams, function graphs, scatterplots, histograms, bar and line graphs in R&W Command of Evidence. Students get no practice reading visuals. 40 TVD items say "A scatterplot shows…" without one, and 5 LF items say "The table shows…" without a table.
- **Template cloning:** 697 numbers-only template families cover 2,531 math items (70%). The largest family has 23 items (M-NF-166 group). Students will learn templates, not reasoning.

**Difficulty calibration:**
- Labels: Math 28% easy / 46% medium / 26% hard; R&W 37% / 42% / 21%.
- **Over-labeled "hard":** 305 math items flagged. Examples: M-SPR-553 (80→88 percent increase), M-SPR-873 (read the center off standard form), M-SPR-006, M-SPR-414, M-LF-085. In R&W, many "hard" CID/CTC/RSY items are easy because three distractors are absurd (RW-CID-101 "sprains cannot be treated effectively"; RW-RSY-147 "Honeybees can learn."; RW-CTC-088).
- **Medium that should be easy:** 23 one-step recall math items (radius→diameter, supplementary angles, mean of five numbers).
- **Under-labeled:** RW-WIC-110 ("ambivalent", labeled easy). No math "easy" item has an explanation over 500 characters, so easy items are not over-hard.
- The **answer-length cue** (Section 5) makes the information-type R&W skills much easier than labeled.

## 5. Distractor Quality

- **Length cue (systemic, R&W):** the key is the uniquely longest choice in RSY 146/164, COE 180/209, CID 88/112, CTC 69/95, INF 81/112, TSP 82/131. Bank-wide, "always pick the longest" scores 51.9% on R&W. Fix: write distractors as long and specific as the key, each embodying a real misreading (too broad, true but irrelevant, reversed relationship).
- **Absurd or strawman distractors:** common in CID/INF/CTC (e.g. RW-CID-024 "People cannot float in the Dead Sea"; RW-CTC-006 "ostriches do not lay eggs").
- **Implausible numeric distractors:** non-integer counts (M-LF-091 "6/17 classes", M-SOTLE-032 "60/17 laptops"), probabilities ≥ 1 (M-PRB-017 "25/23", M-PRB-026 "4/3", M-PRB-046 "6/5, 5"), and 1,000% options.
- **Defective choice sets:** M-EM-211 (A ≡ B), M-EM-149 (A ≡ C).
- **Good practice:** most math distractors encode real slips (sign errors, forgetting to distribute, using the wrong denominator), and the per-choice hints usually name the slip. The 945 boilerplate hints are the exception.

## 6. Explanation Quality Report

| Problem | Scope | Examples |
|---|---|---|
| Wrong reasoning that matches a wrong key | 4 | M-SPR-404/409/413/414 |
| Misleading claim | 3 | M-SOTLE-271/276 (unique solution claimed for a dependent system); M-SPR-303 (circular) |
| Unsound rejection of a valid alternative | 6 | RW-TRN-126; "A comma is too weak" (BND-045/118, not a real rule); "Singular possessive" (FSS-077/110/125) |
| Thin "announce the answer" explanations | 311 R&W | "A colon introduces the goal."; TRN core median is 53 characters; hints like "Plural.", "No contrast.", "Not similar." (≈200 slots) |
| "Passage evidence" line just repeats a one-sentence passage | most BND/FSS/TRN | Adds nothing |
| Generator artifacts | ≈60 math | "Subtract $-8$ from both sides" (31), "Divide by $1$" (5), "1k = 3", "Add 4 from both sides", duplicated steps (M-LEIOV-037) |
| Boilerplate openers / double punctuation | 12+ | "Working through this problem:", `"Unlike.".` |
| Boilerplate hints | 945 slots / 816 items | "This value is too small to satisfy the conditions… Recheck each step" (426×) |

Strengths: the long-passage R&W explanations quote evidence that does appear verbatim in the passage (checked for all 1,496 that have it), and their restated answers always match the key. Math explanations for non-template items are generally step-by-step and correct.

## 7. Originality and Duplication Report

- **Exact duplicate:** M-SPR-094 ≡ M2026PM-M2E-010 (legs 6 and 8, hypotenuse).
- **Effective duplicates (sign flip, same answer):** M-NES-155/156, 152/153, 097/159, 077/158, 096/154, 179/387, 389/398; M-SPR-334/337.
- **Near-duplicates:** 21 math pairs with identical wording apart from one sign or number (listed in the ledger). R&W recycled scenarios: COE-063/193, RSY-075/133 (Pando), RSY-076/092 (Sequoyah), CID-003/044 (tardigrades), COE-153/INF-050, CTC-011/079, CTC-073/081, CTC-059/090, WIC-002/106/159 (austere library), WIC-041/146, WIC-009/150, WIC-037/162, FSS-023/169 (flock of geese), BND-001/092 (Atacama), WIC-173 / M2026PRW-M1-004 ("qualify").
- **No R&W passage is reused verbatim.**
- **Template repetition:** 697 math families / 2,531 items, as described in Section 4.
- **Public-domain literary excerpts** (Wharton, Dickens, Austen, Douglass, Melville, Twain, Thoreau, Wheatley, Brontë, London, Washington) are used legitimately. The modern informational passages were not compared against external sources, so **this audit cannot certify originality**. Spot-checked contexts are common knowledge (Atacama, Kintsugi, Hyperion).

## 8. Coverage Report

| Subject | Domain | Items | % of subject | Easy | Med | Hard | PASS | MINOR | MAJOR | REJECT |
|---|---|---|---|---|---|---|---|---|---|---|
| math | advanced-math | 1257 | 35.0% | 329 | 549 | 379 | 656 | 592 | 4 | 5 |
| math | algebra | 1257 | 35.0% | 344 | 624 | 289 | 877 | 376 | 4 | 0 |
| math | geometry-and-trigonometry | 539 | 15.0% | 142 | 271 | 126 | 372 | 166 | 1 | 0 |
| math | problem-solving-and-data-analysis | 539 | 15.0% | 182 | 226 | 131 | 341 | 195 | 3 | 0 |
| reading-writing | craft-and-structure | 433 | 27.5% | 201 | 162 | 70 | 286 | 133 | 14 | 0 |
| reading-writing | expression-of-ideas | 314 | 19.9% | 126 | 117 | 71 | 101 | 180 | 33 | 0 |
| reading-writing | information-and-ideas | 433 | 27.5% | 164 | 172 | 97 | 141 | 259 | 33 | 0 |
| reading-writing | standard-english-conventions | 397 | 25.2% | 89 | 208 | 100 | 142 | 211 | 44 | 0 |

| Subject | Skill (topicSlug) | Items |
|---|---|---|
| math | nonlinear-functions | 442 |
| math | nonlinear-equations-systems | 419 |
| math | equivalent-expressions | 396 |
| math | linear-equations-one-variable | 262 |
| math | linear-functions | 258 |
| math | systems-linear-equations | 247 |
| math | linear-inequalities | 247 |
| math | linear-equations-two-variables | 243 |
| math | lines-angles-triangles | 152 |
| math | right-triangles-trigonometry | 138 |
| math | area-and-volume | 125 |
| math | circles | 124 |
| math | one-variable-data | 97 |
| math | two-variable-data | 83 |
| math | inference-sample-statistics | 80 |
| math | percentages | 79 |
| math | probability-conditional | 74 |
| math | ratios-rates-proportions-units | 73 |
| math | evaluating-statistical-claims | 53 |
| reading-writing | command-of-evidence | 209 |
| reading-writing | words-in-context | 207 |
| reading-writing | boundaries | 202 |
| reading-writing | form-structure-and-sense | 195 |
| reading-writing | rhetorical-synthesis | 164 |
| reading-writing | transitions | 150 |
| reading-writing | text-structure-and-purpose | 131 |
| reading-writing | central-ideas-and-details | 112 |
| reading-writing | inferences | 112 |
| reading-writing | cross-text-connections | 95 |
**Gaps versus the Digital SAT framework**

| Gap | Impact |
|---|---|
| No graph or figure items in any domain | Missing a core SAT task type: interpreting graphs of functions, scatterplots, histograms, box plots, geometry figures, and R&W charts |
| R&W quantitative evidence uses tables only (98 items) | No bar or line graph items |
| Geometry has no diagram-based angle, similarity or circle problems | All geometry is verbal; SAT geometry is mostly figure-based |
| Evaluating statistical claims: 53 items, 20 of them one template (M-ESC-001–016) | Thin, repetitive practice |
| Easy band is elementary in SEC, Transitions and the information skills (113 items) | The easy band does not prepare students for SAT Module 1 |
| Hard R&W is underweighted (21%) and many "hard" items are easy (Section 4) | Weak preparation for the harder Module 2 |

## 9. Production Blockers (must fix before student access)

**Bank-level blockers**
1. Fix the √(x^n) template and its four wrong keys and explanations; re-verify every generator template against a CAS.
2. Resolve every multiple-correct or disputed item (M-SPR-451 plus 6 R&W).
3. Escape currency `$` as `\$` in RW-COE-106/121/174 (and audit future imports). Either render `**bold**` / underline in `MathText` or rewrite RW M2026PRW-M1-006/M2-006.
4. Remove the R&W answer-length cue: rebalance distractor length and specificity in RSY, COE, CID, CTC, INF and TSP. **Target:** "pick the longest" ≤ 30%.
5. Replace or retire the 113 elementary R&W items, and relabel the 305 over-labeled "hard" math items before adaptive or score features use the labels.
6. Remove the exact duplicate; dedupe or retire the effective duplicates.

**Item-level blockers (all CRITICAL/MAJOR items, 141)**

| ID | Subject / Skill | Status | Problem |
|---|---|---|---|
| M-SPR-404 | math / equivalent-expressions | REJECT | WRONG KEY: √(x^n) = x^(n/2), so k = 6, but acceptedAnswers = 4. The explanation makes the same arithmetic error (it writes x^(n/2) and then evaluates it incorrectly). |
| M-SPR-409 | math / equivalent-expressions | REJECT | WRONG KEY: √(x^n) = x^(n/2), so k = 3/2 (1.5), but acceptedAnswers = 3. The explanation makes the same arithmetic error (it writes x^(n/2) and then evaluates it incorrectly). |
| M-SPR-413 | math / equivalent-expressions | REJECT | WRONG KEY: √(x^n) = x^(n/2), so k = 3, but acceptedAnswers = 2. The explanation makes the same arithmetic error (it writes x^(n/2) and then evaluates it incorrectly). |
| M-SPR-414 | math / equivalent-expressions | REJECT | WRONG KEY: √(x^n) = x^(n/2), so k = 4, but acceptedAnswers = 2. The explanation makes the same arithmetic error (it writes x^(n/2) and then evaluates it incorrectly). |
| M-SPR-451 | math / nonlinear-equations-systems | REJECT | "What is the positive solution to x² = 11x − 28?" Both roots, 4 and 7, are positive; only 7 is accepted. |
| M-EM-149 | math / equivalent-expressions | MAJOR ISSUE | Distractors A $(2x+6)(x+2)$ and C $(2x+4)(x+3)$ both expand to $2x^2+10x+12$. |
| M-EM-211 | math / equivalent-expressions | MAJOR ISSUE | Choices A ($x + 1$) and B ($1 + x$) are the same expression. |
| M-ESC-002 | math / evaluating-statistical-claims | MAJOR ISSUE | Generated text says tomato plants "volunteered" and/or that researchers "let each one [plant] choose whether to use a new fertilizer". |
| M-ESC-010 | math / evaluating-statistical-claims | MAJOR ISSUE | Generated text says tomato plants "volunteered" and/or that researchers "let each one [plant] choose whether to use a new fertilizer". |
| M-ESC-012 | math / evaluating-statistical-claims | MAJOR ISSUE | Generated text says tomato plants "volunteered" and/or that researchers "let each one [plant] choose whether to use a new fertilizer". |
| M-LI-244 | math / linear-inequalities | MAJOR ISSUE | A van that "weighs 180 pounds empty" must weigh "no more than 62" pounds in total. The scenario has no valid solution, and an 80–180 lb van is unrealistic (see also M-LI-233, M-LI-241, M-LI-243). |
| M-NES-408 | math / nonlinear-equations-systems | MAJOR ISSUE | The stem reads "x^2 + 4x + y^2y = …"; "y^2y" (= y³) is a generator artifact from dropping a 0y term. |
| M-NES-418 | math / nonlinear-equations-systems | MAJOR ISSUE | The stem reads "x^2 + 4x + y^2y = …"; "y^2y" (= y³) is a generator artifact from dropping a 0y term. |
| M-SOTLE-271 | math / systems-linear-equations | MAJOR ISSUE | The two equations are multiples of each other (the system is dependent, with infinitely many solutions), yet the explanation says "you could also solve for x = … and y = …" as though there were one unique solution. |
| M-SOTLE-276 | math / systems-linear-equations | MAJOR ISSUE | The two equations are multiples of each other (the system is dependent, with infinitely many solutions), yet the explanation says "you could also solve for x = … and y = …" as though there were one unique solution. |
| M-SPR-094 | math / right-triangles-trigonometry | MAJOR ISSUE | Identical to M2026PM-M2E-010 (right triangle legs 6 and 8, hypotenuse). |
| M-SPR-303 | math / systems-linear-equations | MAJOR ISSUE | The explanation is garbled and circular ("$\frac{4}{4}=\frac{5}{5}$, so $k=4$"). |
| M2026PRW-M1-006 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Prompt asks about "the sentence in bold," but the bold is Markdown **...**, which MathText does not render; students see literal asterisks. |
| M2026PRW-M2-006 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Prompt asks about "the sentence in bold," but the bold is Markdown **...**, which MathText does not render; students see literal asterisks. |
| RW-BND-008 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-009 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-010 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-011 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-012 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-013 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-014 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-015 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-016 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-017 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-018 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-019 | reading-writing / boundaries | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-BND-045 | reading-writing / boundaries | MAJOR ISSUE | "She had one goal for the year, to finish the marathon." A comma before a one-item appositive is standard; the comma choice (A) is defensible. The explanation dismisses it with "a comma is too weak" or "singular," which is not a real rule. |
| RW-BND-118 | reading-writing / boundaries | MAJOR ISSUE | "…thrived in one unlikely place, the cooling ponds of nuclear reactors." A comma before an appositive is standard; choice D is defensible. The explanation dismisses it with "a comma is too weak" or "singular," which is not a real rule. |
| RW-CID-004 | reading-writing / central-ideas-and-details | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-CID-005 | reading-writing / central-ideas-and-details | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-CID-006 | reading-writing / central-ideas-and-details | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-CID-007 | reading-writing / central-ideas-and-details | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-CID-008 | reading-writing / central-ideas-and-details | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-CID-009 | reading-writing / central-ideas-and-details | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-CID-010 | reading-writing / central-ideas-and-details | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-CID-011 | reading-writing / central-ideas-and-details | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-CID-012 | reading-writing / central-ideas-and-details | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-CID-013 | reading-writing / central-ideas-and-details | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-004 | reading-writing / command-of-evidence | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-005 | reading-writing / command-of-evidence | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-006 | reading-writing / command-of-evidence | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-007 | reading-writing / command-of-evidence | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-008 | reading-writing / command-of-evidence | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-009 | reading-writing / command-of-evidence | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-010 | reading-writing / command-of-evidence | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-011 | reading-writing / command-of-evidence | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-012 | reading-writing / command-of-evidence | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-013 | reading-writing / command-of-evidence | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-COE-106 | reading-writing / command-of-evidence | MAJOR ISSUE | Unescaped "$" currency signs in choice C; the app's MathText tokenizer pairs them as inline LaTeX, so the text between them renders as italic math with spaces removed. |
| RW-COE-121 | reading-writing / command-of-evidence | MAJOR ISSUE | Unescaped "$" currency signs in choices A, B and the explanation; the app's MathText tokenizer pairs them as inline LaTeX, so the text between them renders as italic math with spaces removed. |
| RW-COE-174 | reading-writing / command-of-evidence | MAJOR ISSUE | Unescaped "$" currency signs in the passage; the app's MathText tokenizer pairs them as inline LaTeX, so the text between them renders as italic math with spaces removed. |
| RW-FSS-007 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-008 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-009 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-010 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-011 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-012 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-013 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-014 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-015 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-016 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-023 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-024 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-025 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-026 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-027 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-028 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-029 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-030 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-031 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-032 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-033 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-034 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-035 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-036 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-037 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-038 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-039 | reading-writing / form-structure-and-sense | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-FSS-077 | reading-writing / form-structure-and-sense | MAJOR ISSUE | The generic singular "The swallow's nests … are found … throughout the region" is grammatical; choice C is defensible. The explanation dismisses it with "a comma is too weak" or "singular," which is not a real rule. |
| RW-FSS-110 | reading-writing / form-structure-and-sense | MAJOR ISSUE | The plural of "wildebeest" is commonly "wildebeest," so "wildebeest's" (A) is a valid plural possessive alongside the keyed "wildebeests'". The explanation dismisses it with "a comma is too weak" or "singular," which is not a real rule. |
| RW-FSS-125 | reading-writing / form-structure-and-sense | MAJOR ISSUE | The generic singular "The orangutan's habitat has shrunk…" (species-level) is fully grammatical; choice D is defensible. The explanation dismisses it with "a comma is too weak" or "singular," which is not a real rule. |
| RW-INF-004 | reading-writing / inferences | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-INF-005 | reading-writing / inferences | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-INF-006 | reading-writing / inferences | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-INF-007 | reading-writing / inferences | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-INF-008 | reading-writing / inferences | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-INF-009 | reading-writing / inferences | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-INF-010 | reading-writing / inferences | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-INF-011 | reading-writing / inferences | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-INF-012 | reading-writing / inferences | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-INF-013 | reading-writing / inferences | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-RSY-008 | reading-writing / rhetorical-synthesis | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-RSY-009 | reading-writing / rhetorical-synthesis | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-RSY-010 | reading-writing / rhetorical-synthesis | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-RSY-011 | reading-writing / rhetorical-synthesis | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-RSY-012 | reading-writing / rhetorical-synthesis | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-RSY-013 | reading-writing / rhetorical-synthesis | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TRN-009 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-010 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-011 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-012 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-013 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-014 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-015 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-016 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-017 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-018 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-019 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-027 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-028 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-029 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-030 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-031 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-032 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-033 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-034 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-035 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-036 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-037 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-038 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-039 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-040 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-041 | reading-writing / transitions | MAJOR ISSUE | Elementary-level item ("Tom, my older brother, is learning to drive"; "It was very cold outside. ___ we wore heavy coats."). The passage is 5–26 words and well below Digital SAT complexity. |
| RW-TRN-126 | reading-writing / transitions | MAJOR ISSUE | The keyed "specifically" reads awkwardly after "Unlike in most animals,". "Though" (B) fits the logic better: the neuron count is comparable to dogs, *though* their distribution is unusual. The explanation's argument against B ("the second sentence does not contradict the first") is not how contrastive "though" works. |
| RW-TSP-004 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-005 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-006 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-007 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-008 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-009 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-010 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-011 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-012 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-013 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-014 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |
| RW-TSP-015 | reading-writing / text-structure-and-purpose | MAJOR ISSUE | Elementary-level item: a passage of under 40 words with three absurd distractors (e.g. "Redwoods grow in deserts", "the wettest month was June, with 20 mm", "the plant is likely growing toward the floor"). Solvable without the skill. |

**Strongly recommended before launch (not strict blockers):** add graph and figure items; replace the 945 boilerplate hints; expand the 311 thin R&W explanations; clean up the ≈60 math explanation artifacts; diversify the templated math contexts.

---

## Final Verdict

# NOT READY FOR PRODUCTION

Students would currently meet verified wrong answer keys, items with two correct answers, items that render garbled in the SATlyPrep UI, and a systematic answer-length cue in R&W. The bank also has no visual or graph items, which the Digital SAT relies on heavily. The data structure is clean and the math answer keys are otherwise highly reliable, so the remaining work is concentrated and tractable: fix 141 items and the six bank-level blockers above. Every answer key has now been independently re-solved, so once those fixes are made the bank should qualify for "Ready after minor fixes".

---

## Appendix: Final Reconciliation

These checks were run on the final `ledger.csv` against the source CSV before the report was finalized:

| Check | Result |
|---|---|
| Ledger rows vs source rows | 5,169 = 5,169; no IDs missing, extra or duplicated |
| Ledger key column vs source `correctChoice` / `acceptedAnswers` | 0 mismatches |
| Answer verification | 5,169 of 5,169 (4,280 hand-solved, 889 sympy) |
| Status totals vs Executive Summary | PASS 2,916 / MINOR 2,112 / MAJOR 136 / REJECT 5, matching |
| Coverage table (Section 8) recomputed from ledger | All 8 domain rows match |
| Blockers (MAJOR + REJECT) named in Section 9 | 141 of 141 |
| Long-passage R&W blind re-solve (793 items, 11 batches) | 793 of 793 matched the key |
