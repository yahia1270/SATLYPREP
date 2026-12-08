# Answer-position balance and duplicate cleanup (2026-12-08)

Inputs: `explanations-rewrite-2026-12-04/bank_explanations_rewritten.csv` (math, 4,191 rows) and `rw-bank-rework-2026-12-07/rw_bank_final_2026-12-07.csv` (RW, 1,496 rows). No questions were added or removed. Codes, topics and difficulty labels are unchanged.

## Files
- `math_bank_balanced_dedup_2026-12-08.csv` is the new latest math bank, with 304 rows changed.
- `rw_bank_balanced_dedup_2026-12-08.csv` is the new latest RW bank, with 64 rows changed.
- `change_log.csv` has one row per changed field (2,242 rows), with columns bank, code, change_type, field, old and new.

## 1. Correct-answer (A/B/C/D) balance, multiple choice only
| | A | B | C | D | worst topic, max deviation from 25% |
|---|---|---|---|---|---|
| Math before | 706 | 926 | 888 | 692 | 22.5 pp (right triangles/trig) |
| Math after | 792 | 835 | 813 | 772 | 4.4 pp (lines, angles, triangles) |
| RW before | 374 | 373 | 374 | 375 | 9.8 pp (cross-text connections) |
| RW after | 379 | 374 | 374 | 369 | 1.1 pp |

How the keys were moved:
- **Text or expression choices** were swapped: the key traded places with another choice, and its hints moved with it (math 182, RW 53 including overlaps). In RW, letter references in the explanation and hints ("choice B", "So the answer is C") were remapped. In every swap the correct answer's content stayed the same.
- **Numeric choices** stay in ascending order (SAT style), so they cannot just be swapped. In 83 math items, one distractor was replaced with a different real student-error value on the other side of the key, with a new hint naming that error. The answer itself is unchanged.
- **Choices that were never moved:** "no solution", "cannot be determined" and "I only / II only" options keep their places, as do ordered pairs and similar templates.

## 2. Duplicates
- Exact duplicate stems are now 0 in both banks.
- **Math:** 39 near-duplicates (same structure and numbers as another item) were rewritten in place. Each got new numbers or a new context, recomputed choices, a new explanation in the zero-knowledge one-paragraph style, and hints. Grid-in items also got a `hint`.
- **RW:** 14 near-duplicates were rewritten with new passages on new subjects: mayflies, Morse code, Sydney Harbour Bridge, Zheng He, Mona Lisa, lighting/lettuce study, falling penny, emus, peanuts, Tereshkova, Tambora, Trans-Siberian Railway, Pluto and rent control.
- **Left as is on purpose:** these pairs are different questions on related ideas:
  - the ESC 2×2 study-design family
  - M-ARV-016 / M-CIR-041
  - RW-TRN-087 / RW-INF-094
  - same-subject RSY items with different facts
  - M-LF-073 / M-SPR-060, M-SPR-121 / M-SPR-257, M-NES-393 / M-SPR-472, M-SPR-841 / M-SPR-848, M-SPR-833 / M-SPR-855
- **Not touched:** the reviewer listed more same-template, different-number pairs, for example M-RTT-033/036, the M-RTT-002…009 Pythagorean set and M-CIR-062…067. These follow the official template families and were not part of this pass.

## 3. Verification
- Every key in a changed item was re-solved. Numeric items were checked with sympy. Each changed item has exactly 1 correct choice, the key's hint is empty and every wrong choice has a hint.
- Two independent reviewers (math: 122 items; RW: 64 items) found **0 wrong keys**. Their 80 field-level notes were fixed (`change_type` includes `review_fix`):
  - 1 RW letter mismatch
  - factual wording in 3 passages
  - 7 revealing hints
  - weak distractors in 5 items
  - an explanation cleanup
  - RW-WIC-186 rewritten as a true "most nearly mean" question

## Importing
- Use Admin > Bulk import with **Edit/update for existing codes**, because every code already exists.
- Students' past attempts on items whose key letter moved may no longer match the new letter, because the stored letter now points to a different position.
