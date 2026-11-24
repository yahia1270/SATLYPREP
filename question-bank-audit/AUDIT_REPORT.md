# SATLY Math Question Bank — v3 (2026-11-24)

**2,149 multiple-choice math questions, all published, ready to import.** They cover all four Digital SAT math domains and every math topic in the app's curriculum.

## Import
1. Go to **Admin → Bulk import** and choose `satlyprep_math_question_bank_v3.csv`. It has the same 22 columns as the admin export.
2. When the importer asks about existing codes, choose **Edit**.

Every original question code is kept, so you don't need to delete anything.

`changelog.csv` lists what happened to each code:
- `EDITED` — your original question, fixed
- `REBUILT` — your original code with a new question on the same skill
- `ADDED` — a new code

## Coverage

| Domain | Questions | Easy / Medium / Hard | Topics |
|---|---|---|---|
| Algebra | 515 | 125 / 257 / 133 | linear equations in 1 and 2 variables, linear functions, systems, inequalities (100–115 each) |
| Advanced Math | 1,020 | 273 / 435 / 312 | equivalent expressions (319), nonlinear equations & systems (342), nonlinear functions (359) |
| Problem-Solving & Data Analysis | 335 | 135 / 159 / 41 | ratios, rates, proportions & units (58); percentages (62); one-variable data (59); two-variable data (50); probability (50); inference (36); evaluating statistical claims (20) |
| Geometry & Trigonometry | 279 | 79 / 157 / 43 | area & volume (66), lines/angles/triangles (70), right triangles & trig (74), circles (69) |
| **Total** | **2,149** | 612 / 1,008 / 529 | |

New code prefixes:
- Problem-Solving & Data Analysis: `M-RRP`, `M-PCT`, `M-OVD`, `M-TVD`, `M-PRB`, `M-INF`, `M-ESC`
- Geometry & Trigonometry: `M-ARV`, `M-LAT`, `M-RTT`, `M-CIR`

## Question design
- **SAT style:**
  - Prompts are short and use real-world contexts.
  - Number choices are listed from least to greatest.
  - Data tables are written as LaTeX tables, and figures are described in words, because the bank has no diagram images.
  - Formulas are given in the prompt where the SAT reference sheet would give them, such as the cylinder and sphere volumes.
- **Practice sets:** each skill family has roughly 6–30 questions that use the same idea with different numbers and contexts. No two questions are exact duplicates.
- **Wrong choices:** each wrong choice is a real student mistake. Its hint names that mistake or gives a quick check, and never reveals the answer.
- **Explanations:** each one is 3–5 short steps that follow the app's step-by-step display.
- **Passage text:** `passageText` is empty for every question. Any context comes first in `promptText`, followed by a blank line and the question.

## Verification of the final file
| Check | Result |
|---|---|
| Generated Algebra and Advanced Math answers re-derived independently with SymPy | 874 / 874 correct |
| New-domain answers recomputed from the prompt text alone | 442 / 442 correct; the other 172 are interpretation items, checked by hand from samples |
| Original Algebra keys | all 515 solved and verified |
| Every math span rendered with KaTeX, which the app uses | 38,385 rendered, 0 errors |
| CSV parsed with papaparse, which the app uses | 2,149 rows, 0 errors |
| Exact duplicate prompts, duplicate codes, or duplicate prompt-and-choice sets | 0 / 0 / 0 |
| Hint on a correct choice, or a wrong choice missing its hint | 0 / 0 |
| Non-empty `passageText` | 0 |

## Known limits
- **The correct-answer letter leans toward B and C:** A 460, B 674, C 638, D 377. Ascending order often puts the correct value in the middle. A student who always guesses B or C would gain a little.
- **Advanced Math has about twice as many questions as Algebra.** On the SAT the two domains are equal, at about 35% each.
- **There are no grid-in (student-produced response) questions,** because the schema is multiple-choice only.
- **There are no Reading & Writing questions.**
- **To rebuild:** run `cd tools && python3 build.py`, which needs `pandas` and `sympy`. Raise the counts in each generator's `PLAN` to make more questions.
