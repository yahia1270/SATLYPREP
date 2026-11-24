# SATLY Math Question Bank — Deep Audit (2026-11-24)

Input: `satlyprep_all_questions_2026-11-24.csv` (1,115 math questions; no Reading & Writing).
Output: `satlyprep_questions_audited_2026-11-24.csv` (613 questions, all published).

## Files

| File | What it is |
|---|---|
| `satlyprep_questions_audited_2026-11-24.csv` | Final bank, same 22 columns as the admin export. Import it with **Admin → Bulk import**, and pick **Edit** for existing codes. |
| `deleted_codes.txt` | 564 codes to remove with **Admin → bulk delete**. Import can't delete, so these stay live until you remove them. |
| `changelog.csv` | One row per original or new code: `DELETED` / `EDITED` / `REBUILT` / `ADDED`, with the reason. |
| `tools/` | Scripts that produced and checked the bank. Run `cd tools && python3 build.py` to rebuild it from the original export (needs `pandas` and `sympy`). |

## Summary

| Topic | Before | After | Easy / Med / Hard (after) |
|---|---|---|---|
| Linear equations, one variable | 115 | 83 | 18 / 39 / 26 |
| Linear equations, two variables | 100 | 71 | 18 / 36 / 17 |
| Linear functions | 100 | 72 | 18 / 35 / 19 |
| Linear inequalities | 100 | 68 | 16 / 35 / 17 |
| Systems of linear equations | 100 | 69 | 16 / 36 / 17 |
| Equivalent expressions | 200 | 85 | 20 / 40 / 25 |
| Nonlinear equations & systems | 200 | 80 | 16 / 33 / 31 |
| Nonlinear functions | 200 | 85 | 21 / 38 / 26 |
| **Total** | **1,115** | **613** | 143 / 292 / 178 |

Answer letters after: A 155, B 171, C 152, D 135.

## What I found

### 1. Answer keys
- **Algebra (515 Qs):** I solved every question by hand and checked them with a SymPy solver. **No wrong answer keys.**
- **Advanced Math (600 Qs):** no keys were outright wrong, but some items were broken:
  - Some "equivalent expression" items were trivial. For example, `3x^2 - 8` had `3x^2 - 8` as its own answer.
  - NES-089's explanation used `x^2 - 3^2 = 25`. It should be `x^2 + (-3)^2`.
  - Quadratic-formula answers were plain text, such as `x = (-2 + sqrt(8))/2`, and were never simplified.
  - EM-155 had two choices that were both equal to 1.

### 2. Near-duplicates and variety (the biggest problem)
- 1,115 questions came from only **458 distinct templates**.
- Advanced Math was the worst: **600 questions from about 120 templates**, often a single sentence with the numbers changed. Examples:
  - About 78 questions were "solve x² + bx + c = 0", in 4 wordings.
  - 24 were "which expression is equivalent to x² + bx + c".
- Algebra had clone word problems, such as 15 copies of the `(v+12)` lab-equation template and 4 "cupcakes & muffins" items.
- Advanced Math had no real-world contexts at all: no projectiles, revenue, area or percent interpretation.

### 3. Hints
- **Advanced Math:** only **85 distinct hint texts across 1,800 hints**.
  - 431 hints read "substitute x = 2 into your chosen option", even when the answer was a plain number.
  - 169 questions showed the *same* hint on every wrong choice.
- **Algebra:** 216 hints were clearly about a different kind of problem. For example, a trains problem had the hint "keep the x- and y-values in the correct order". Many others were generic sign or parentheses reminders that didn't match the error.

### 4. Formatting and rendering
- **Unescaped `$` used for money** broke KaTeX in LF-070, LF-099, LEITV-059, LEITV-062, SOTLE-090, LI-038 and LI-087. For example, "$170 after 2 months and $145" rendered as math.
- **LI-026 and LI-090** had broken LaTeX in their explanations: "Add $6: $1x ≤ 5".
- **527 Advanced Math questions (over 2,000 choices) had plain-text math**, such as `x^2 + 2x`, `(x - 1)(x + 6)` and `215(1.50)^3`, so carets showed literally.
- **Inconsistent layout:** LEIOV-104 put its context inside the prompt while its sibling items used the passage field.

### 5. Difficulty labels
- Examples of "hard" items that are really medium:
  - LEIOV-088/089: if 4x − 8 = 16, find 8x − 16.
  - LI-075/077: for which c is 6x+5 < 6x+c always true?
  - LF-074/075: simple inverse functions.
  - SOTLE-091/092: substitute one point.
- **Advanced Math "easy" was overused** (255 items), mostly one-step drills.

### 6. Distractors
- LI-067 to LI-070 had the choice "It depends on the values of $a$ and $b$ only". The question has no a or b.
- LI-076 printed `3x + 0`.

### 7. Explanations
- Advanced Math explanations were often 1–2 sentences, for example "Substitute 3 for x: f(3)=…=30".

## What I changed

1. **Removed 564 near-duplicates** (see `deleted_codes.txt`).
   - Algebra: removed 152, keeping at most about 2 items per template per difficulty.
   - Advanced Math: removed 412 template clones.
2. **Rebuilt 173 Advanced Math questions** on their original codes, across 40 skill families.
   - Numbers are chosen so that no two kept items are clones.
   - Choices are proper LaTeX, and numeric choices are sorted in ascending order, as on the SAT.
   - Each distractor comes from a named mistake, and its hint targets that mistake. For example, "Expand this choice: it equals x² − 7x + 10, not x² + 7x + 10…".
   - Explanations are 3–5 step sentences, which suits the app's step-by-step splitter.
3. **Kept and repaired 15 good original items** (EM-145–160): new hints, and a fixed duplicate choice in EM-155.
4. **Added 62 new original Advanced Math questions** (EM-201–218, NES-201–220, NF-201–224). They cover skills the bank was missing:
   - projectile and revenue models, maximum area
   - percent decay and growth-factor interpretation, half-life
   - transformations of graphs, axis of symmetry
   - discriminant and number of solutions, extraneous solutions
   - equations in quadratic form, radicals, rational exponents, GCF factoring, polynomial identities
5. **Rewrote all 1,089 Algebra hints**, so each one targets its specific wrong answer, in one of two ways:
   - It names the error, such as "This is the value of 9x. One more step is needed."
   - Or it gives a concrete computed check, such as "with x = −38/9, the left side is −40 but the right side is −56". For systems, it names the equation the pair fails.
6. **Fixed the rendering bugs**: currency, broken LaTeX, the LEIOV-104 layout, and the nonsense distractors.
7. **Relabelled 23 difficulty levels** in kept questions (listed in `changelog.csv`).
8. **Set every kept question to `isPublished = true`.**

## Checks run on the final file

| Check | Result |
|---|---|
| Independent SymPy check of every generated item (key is the only correct choice) | 160/160 pass; the other 13 are interpretation items, checked by hand |
| Single-equation solver over the whole bank | All mismatches are "sum of solutions" or "how many solutions" items, verified separately |
| Unbalanced `$` or braces, English text inside math | 0 (only the formula `I = Prt`) |
| Duplicate choices, hint on the correct choice, missing hints on wrong choices | 0 / 0 / 0 |
| Exact duplicate prompts or codes | 0 / 0 |
| Largest group with the same template and difficulty | 5 (it was 24) |
| Distinct hint texts | 1,518 of 1,839 (it was 307 of 3,345) |
| Parse with papaparse, which the app uses | 613 rows, 0 errors |

## Recommendations

- **Delete before you import.** Importing alone leaves the 564 removed codes live.
- **The bank has no Reading & Writing questions yet**, and no Math questions for Problem-Solving & Data Analysis or Geometry & Trigonometry. The SAT's math section is roughly 35% Algebra, 35% Advanced Math, 15% PSDA and 15% Geometry/Trig.
- **The bank has no student-produced-response (grid-in) items.** The schema is multiple-choice only, but about 25% of SAT math questions are grid-ins.
- **`tools/gen/spec.py` can make more questions.** Add parameter sets to the generator families and you get more verified, non-clone items.
