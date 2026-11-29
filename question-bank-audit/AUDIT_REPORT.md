# SATLY Math Question Bank — v5 (2026-11-24)

**2,646 multiple-choice math questions, all published and ready to import.**
- They cover all four Digital SAT math domains and every math topic in the app's curriculum.
- **Every topic now has hard questions.** In v4, four topics had 0 hard items, so hard-difficulty filters and upper-tier adaptive modules came up empty for them.
- Algebra and Advanced Math are now weighted about equally, as on the SAT.
- The correct-answer letter is spread evenly across A–D, overall and within each topic.

## Import
1. Go to **Admin → Bulk import** and choose `satlyprep_math_question_bank_v5.csv`. It uses the same 22 columns as the admin export.
2. Choose **Edit** for existing codes.

Every original question code is kept, so nothing needs to be deleted. `changelog.csv` lists each code as `EDITED`, `REBUILT` or `ADDED`.

## v5: hard-tier gap fill
64 new hard questions were added. All 2,582 v4 questions are unchanged.

| Topic | Hard before | Hard now | What the hard items test |
|---|---|---|---|
| Lines, angles & triangles | 0 | 19 | angle-chasing with parallel lines, the triangle side-splitter (similar triangles), isosceles exterior angles, area ratios of similar figures, polygon reverse problems, algebraic angle expressions |
| Inference from sample statistics | 0 | 13 | comparing two estimates with margins of error (overlap reasoning), converting a margin into a plausible range of counts, which mean is not plausible, sample size versus margin of error |
| One-variable data | 0 | 16 | finding a removed value from a change in mean, weighted combined means, medians from frequency tables, how shifting or scaling changes mean and standard deviation |
| Two-variable data | 0 | 16 | identifying an exponential model from a table, the point with the largest residual, when two models predict equal values, interpreting a growth or decay factor |

New codes continue each topic's numbering: `M-LAT-071…089`, `M-INF-037…049`, `M-OVD-060…075` and `M-TVD-051…066`. All 64 answers were recomputed from the prompt text by `tools/verify_hard.py` (64/64 correct), and every prompt was read for wording.

## Coverage
| Domain | Questions | Easy / Medium / Hard |
|---|---|---|
| Algebra | 948 | 264 / 475 / 209 |
| Advanced Math | 1,020 | 273 / 435 / 312 |
| Problem-Solving & Data Analysis | 380 | 137 / 153 / 90 |
| Geometry & Trigonometry | 298 | 79 / 155 / 64 |
| **Total** | **2,646** | 753 / 1,218 / 675 |

Algebra topics now have 184–202 questions each. The 433 new Algebra questions use codes 201 and up in `M-LEIOV`, `M-LEITV`, `M-LF`, `M-LI` and `M-SOTLE`. They cover:
- two-step equations, variables on both sides, distribution, fractions, word problems, parameter questions (no solution or infinitely many solutions), literal equations and percent problems
- slope, intercepts, lines through points, parallel and perpendicular lines, modeling and interpreting coefficients
- function evaluation, tables, interpreting slope and intercept, break-even points, composition
- solving and modeling inequalities, compound inequalities, counting integers, budget and mixture maximums, systems of inequalities
- solving systems, elimination, mixture and coin word problems, number of solutions, parameter questions, and expressions found without fully solving

## Answer-letter balance
Overall: **A 660, B 650, C 675, D 661.** Each topic is also balanced; the table below has the details.

It is balanced in two ways:
1. **Questions whose choices have no natural order** (expressions, equations, ordered pairs, statements):
   - The correct choice is moved to a letter that is under-represented in that topic, and its hint moves with it.
   - 424 questions were moved.
   - A check rebuilt the bank without this step. It confirmed that every question's correct-answer text and every choice–hint pair is unchanged: 0 errors.
2. **Questions with number choices:**
   - The choices stay in ascending order, as on the SAT.
   - The generators place the correct answer at a random position.
   - When the real-mistake wrong answers all fall on one side of the correct value, a near-miss value (about ±10%) is added on the other side.
   - The near-miss hint says honestly whether the value is too small or too large and asks the student to recheck.
   - This applies to 645 of 7,746 hints (8%) in 440 questions. All other hints name a specific mistake or give a computed check.
   - Near-misses are turned off for "which value could be…" questions, where nearby values might also be correct.

| Topic | A | B | C | D |
|---|---|---|---|---|
| Linear equations (1 var) | 50 | 50 | 50 | 52 |
| Linear equations (2 var) | 47 | 47 | 46 | 46 |
| Linear functions | 48 | 48 | 48 | 48 |
| Linear inequalities | 46 | 46 | 46 | 46 |
| Systems | 46 | 46 | 46 | 46 |
| Equivalent expressions | 79 | 80 | 80 | 80 |
| Nonlinear equations & systems | 85 | 85 | 87 | 85 |
| Nonlinear functions | 90 | 90 | 89 | 90 |
| Ratios, rates, proportions & units | 12 | 13 | 17 | 16 |
| Percentages | 15 | 16 | 15 | 16 |
| One-variable data | 15 | 15 | 15 | 14 |
| Two-variable data | 12 | 13 | 12 | 13 |
| Probability | 11 | 13 | 14 | 12 |
| Inference | 9 | 9 | 9 | 9 |
| Statistical claims | 5 | 5 | 5 | 5 |
| Area & volume | 22 | 16 | 14 | 13 |
| Lines, angles & triangles | 19 | 11 | 24 | 16 |
| Right triangles & trig | 18 | 16 | 22 | 19 |
| Circles | 17 | 17 | 18 | 17 |

The small geometry topics vary randomly by a few questions per letter.

## Verification of the final file
| Check | Result |
|---|---|
| New Algebra items: answers re-solved from the prompt text with SymPy | 398 / 398 correct; 35 wording items checked by eye |
| Generated Advanced Math items: answers re-derived with SymPy | 874 / 874 correct |
| Problem-Solving & Data Analysis and Geometry items: answers recomputed from the prompt text, including "exactly one valid choice" checks | 458 / 458 correct |
| Original Algebra keys | all 515 solved and verified |
| Answer-letter balancing preserves every key and every choice–hint pair | 0 errors |
| New hard items (v5): answers recomputed from the prompt text | 64 / 64 correct |
| Every math span rendered with KaTeX, which the app uses | 45,285 rendered, 0 errors |
| CSV parsed with papaparse, which the app uses | 2,646 rows, 0 errors |
| Duplicate prompts, duplicate codes, or duplicate prompt-and-choice sets | 0 / 0 / 0 |
| Duplicate choices within a question | 0 |
| Hint on the correct choice, or a wrong choice missing its hint | 0 / 0 |
| Non-empty `passageText` | 0 |

## Design notes
- Every question is SAT-style: short prompts, real-world contexts and number choices in ascending order. Data tables are written as LaTeX tables, figures are described in words, and reference-sheet formulas are given where the SAT would give them.
- Practice sets have about 6–30 questions per skill, each with different numbers. No two questions are exact duplicates.
- Explanations are 3–5 steps, which fit the app's step-by-step display.
- `passageText` is empty for every question. Any context comes first in `promptText`, followed by a blank line and then the question.

## Known limits
- The bank has no grid-in (student-produced response) questions, because the schema is multiple-choice only. It also has no Reading & Writing questions.
- The thinnest hard tiers are now probability (9), circles (8) and statistical claims (6); every topic has at least 6.
- To rebuild the bank, run `cd tools && python3 build.py`; it needs `pandas` and `sympy`. To make more questions, raise the counts in a generator's `PLAN`.
