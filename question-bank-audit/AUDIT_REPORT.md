# SATLY Math Question Bank — Audit v2 (2026-11-24)

The bank went from 1,115 questions to **1,535**, all published. **Every original question code is kept, so you don't need to delete anything.**

## Files
| File | What it is |
|---|---|
| `satlyprep_questions_v2_2026-11-24.csv` | The final bank, in the same 22 columns as the admin export. Import it in **Admin → Bulk import** and choose **Edit** for existing codes. |
| `changelog.csv` | One row per code: `EDITED` (original kept and fixed), `REBUILT` (original code, new question on the same skill) or `ADDED` (new code). |
| `tools/` | Scripts that build and verify the bank. Run `cd tools && python3 build.py`; it needs `pandas` and `sympy`. |

## Counts
| Topic | Before | After | Easy / Medium / Hard |
|---|---|---|---|
| Linear equations (one variable) | 115 | 115 | 25 / 53 / 37 |
| Linear equations (two variables) | 100 | 100 | 25 / 50 / 25 |
| Linear functions | 100 | 100 | 25 / 51 / 24 |
| Linear inequalities | 100 | 100 | 25 / 52 / 23 |
| Systems of linear equations | 100 | 100 | 25 / 51 / 24 |
| Equivalent expressions | 200 | 319 | 87 / 141 / 91 |
| Nonlinear equations & systems | 200 | 342 | 79 / 138 / 125 |
| Nonlinear functions | 200 | 359 | 107 / 156 / 96 |
| **Total** | **1,115** | **1,535** | 398 / 692 / 445 |

## Formatting rule: no passage text in math
The `passageText` column is empty for every question; that field is for Reading & Writing. Any context sentence is now the first paragraph of `promptText`, with a blank line before the question.

Some "equivalent expression" items use the SAT layout: the expression on its own line, then "Which expression is equivalent to the given expression?"

## What was wrong in the original
- **Answer keys:** none of the 1,115 keys was wrong. Every Algebra item was solved by hand and checked with SymPy.
- **Repetition:** the 600 Advanced Math items came from about 120 templates. Many were the same sentence with only the numbers changed.
- **Hints:** many didn't match the question. Advanced Math used only 85 distinct hint texts across 1,800 hints. In Algebra, 216 hints were about a different problem type.
- **Display:**
  - In some questions, money written as `$170` broke the math rendering.
  - Some explanations had broken LaTeX.
  - In 527 Advanced Math questions, choices showed raw math text such as `x^2`.
  - Some distractors made no sense, for example "the values of a and b" when the question has no a or b.
- **Difficulty:** several "hard" questions were really medium.
- **Explanations:** many Advanced Math explanations were only one or two lines.

## What changed
1. **Algebra (515, all kept).**
   - Every hint was rewritten for its specific wrong answer. A hint either names the mistake or gives a quick check, for example "with x = −38/9, the left side is −40, not −56".
   - Money signs, broken LaTeX and bad distractors were fixed.
   - About 30 difficulty labels were corrected.
2. **Advanced Math, original codes (585 rebuilt, 15 repaired).** Each code keeps its skill.
   - Math in the choices now renders as proper LaTeX.
   - Each wrong choice comes from a real mistake, and its hint targets that mistake.
   - Explanations are 3–5 steps.
3. **New Advanced Math (420 new codes).**
   - 62 are hand-written original items on skills the bank didn't have: projectiles, revenue, half-life, transformations, extraneous solutions, radicals and more. Their codes are EM-201…, NES-201… and NF-201….
   - 358 are generated items with new numbers, codes 301 and up.

## Verification of the final file
- **Answer checks:** 874 generated items were checked independently with SymPy, with 0 errors. The remaining interpretation-style items and all hand-written items were checked by hand.
- **Structure checks**, each with 0 problems:
  - duplicate prompts or codes
  - hint on the correct choice
  - wrong choice missing a hint
  - unbalanced `$`
  - English text inside math
- **Import check:** the file parses with papaparse, the parser the app uses: 1,535 rows, 0 errors.

## Still missing from the bank
- Reading & Writing questions.
- Problem-Solving & Data Analysis and Geometry/Trigonometry math questions.
- Grid-in (student-produced response) questions.
