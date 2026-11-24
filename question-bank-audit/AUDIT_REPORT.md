# SATLY Math Question Bank — v4 (2026-11-24)

**2,582 multiple-choice math questions, all published and ready to import.**
- They cover all four Digital SAT math domains and every math topic in the app's curriculum.
- Algebra and Advanced Math are now weighted about equally, as on the SAT.
- The correct-answer letter is spread evenly across A–D, overall and within each topic.

## Import
1. Go to **Admin → Bulk import** and choose `satlyprep_math_question_bank_v4.csv`. It uses the same 22 columns as the admin export.
2. Choose **Edit** for existing codes.

Every original question code is kept, so nothing needs to be deleted. `changelog.csv` lists each code as `EDITED`, `REBUILT` or `ADDED`.

## Coverage
| Domain | Questions | Easy / Medium / Hard |
|---|---|---|
| Algebra | 948 | 264 / 475 / 209 |
| Advanced Math | 1,020 | 273 / 435 / 312 |
| Problem-Solving & Data Analysis | 335 | 137 / 153 / 45 |
| Geometry & Trigonometry | 279 | 79 / 155 / 45 |
| **Total** | **2,582** | 753 / 1,218 / 611 |

Algebra topics now have 184–202 questions each. The 433 new Algebra questions use codes 201 and up in `M-LEIOV`, `M-LEITV`, `M-LF`, `M-LI` and `M-SOTLE`. They cover:
- two-step equations, variables on both sides, distribution, fractions, word problems, parameter questions (no solution or infinitely many solutions), literal equations and percent problems
- slope, intercepts, lines through points, parallel and perpendicular lines, modeling and interpreting coefficients
- function evaluation, tables, interpreting slope and intercept, break-even points, composition
- solving and modeling inequalities, compound inequalities, counting integers, budget and mixture maximums, systems of inequalities
- solving systems, elimination, mixture and coin word problems, number of solutions, parameter questions, and expressions found without fully solving

## Answer-letter balance
Overall: **A 646, B 636, C 657, D 643.** Each topic is also balanced; the table below has the details.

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
| Every math span rendered with KaTeX, which the app uses | 44,116 rendered, 0 errors |
| CSV parsed with papaparse, which the app uses | 2,582 rows, 0 errors |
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
- Problem-Solving & Data Analysis and Geometry & Trigonometry have fewer hard questions (45 each) than the other domains.
- To rebuild the bank, run `cd tools && python3 build.py`; it needs `pandas` and `sympy`. To make more questions, raise the counts in a generator's `PLAN`.
