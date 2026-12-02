# SATlyPrep Question Bank: Fix Summary

**Input:** `satlyprep_all_questions_with_gridins.csv` as audited (copied unchanged to `docs/audit/fixes/source_audited.csv`; the original upload was not modified).
**Output:** `data/satlyprep_all_questions_with_gridins.csv` (5,169 rows, the same IDs and columns as the input).
**Change log:** `docs/audit/fixes/CHANGELOG.csv`, one row per changed field (patch, code, field, old value, new value, reason).
**Reproduce:** `cd docs/audit/fixes && python3 apply.py` rebuilds the output from `source_audited.csv` plus the patch files in `patches/`, applied in order.

## Totals

| | Count |
|---|---|
| Items changed | 2,495 of 5,169 |
| Field changes | 8,758 |
| Hint fields rewritten | 4,304 |
| Choice fields rewritten | 2,606 |
| Explanations rewritten | 638 |
| Difficulty labels corrected | 379 |
| Passages rewritten or extended | 331 |
| Prompts rewritten | 149 |
| New diagrams (`public/diagrams/m-tvd-*.svg`) | 40 |
| Grid-in accepted answers corrected | 11 |

`correctChoice` changes in the log (300) are almost all letter moves: numeric choices were re-sorted after distractors were replaced. The key's *value* changed only where the audit found the key wrong or where an item was rewritten. The list is under "Validation".

## What was fixed, by audit category

| Audit category (issue count) | Patch files | Result |
|---|---|---|
| CRITICAL wrong-answer (4), multiple-correct (1) | `01` | M-SPR-404/409/413/414: keys and explanations corrected. M-SPR-451 reworded to ask for "the greater of the two solutions". |
| MAJOR rendering (5), garbled math (2), nonsensical/impossible context (4), multiple-correct (5), disputed key (1), explanation (3), distractor (2), duplicate (1) | `01`, `16` | All fixed. Currency `$` signs escaped as `\$`; garbled templates regenerated; impossible contexts (cart weights, densities) rewritten; R&W items with two defensible answers rewritten. |
| MAJOR sat-alignment (113): elementary R&W items, myth-based Cross-Text pairs | `10_rw_elem_01..09` | All 113 rewritten to SAT-level passages with plausible distractors. |
| MINOR hints (945): boilerplate ("This value is too small… recheck each step") | `04`, `05_*`, `08_*`, `15` | Every distractor hint now names the specific error that produces that choice. Math hints were generated from the slip that yields each value (checked with sympy) or written by hand. Terse R&W hints ("No contrast.", "Singular.", "It rose.") were rewritten. Hints on correct choices were cleared. |
| MINOR answer-cue (436): key much longer than every distractor | `13_rw_cue_01..14` | Distractors were lengthened so no key is 1.3 times or more longer than every other choice. Each distractor keeps its original misreading, and data distractors restate only values that are in the item's own table. **One item is left as is:** RW-COE-060, whose choices are quotations from a copyrighted novel. |
| MINOR explanation-thin (311), explanation artifacts (55) | `02`, `12_rw_short_*`, `14` | R&W explanations now quote the passage evidence and explain why each wrong choice fails. Generator artifacts removed: "Subtract $-n$", "Divide by $1$", "$1x$", coefficient 1, "(x)^2", "Add $-n$". |
| MINOR difficulty (348) | `06` | Labels changed to match the solution's depth (most "hard" one-step items became easy or medium). Twelve mock-exam items were deliberately kept "hard" to keep each mock module's difficulty mix. |
| MINOR sat-alignment (257): short or thin passages | `12_rw_short_01..14` | Context was added around the tested sentence, or the item was rewritten. |
| MINOR distractor (95): fractional counts, probabilities ≥ 1 | `07` | Replaced with whole-number values or values below 1 that come from real misconceptions. |
| MINOR missing-visual (45) | `09` | 40 scatterplot SVGs were generated and linked via `diagramUrl` (alt text in `?alt=`). Five line-fit items got data tables. |
| MINOR near-duplicate (41), duplicate (9) | `03`, `11` | Math duplicates were regenerated with new numbers. 19 R&W near-duplicates were rewritten on new topics. |
| MINOR typo (7), formatting (11), wording (2), unrealistic context (5), imprecise key (1) | `01`, `02` | All fixed. |

### Audit flags not acted on (checked, judged not to be errors)

- **M-RRP-054, M-RRP-057, M2026PM-M1-009:** flagged as "non-integer distractor in a count context". The quantities are hours and a median, which can be fractional, so the distractors are valid misconceptions.
- **M-PRB-037, M-PRB-041, M-PRB-043:** flagged as "probability distractors ≥ 1". The choices are expected counts, not probabilities.
- **RW-COE-164:** flagged as having two near-identical choices. The current choices are all distinct, so the flag does not match the item.
- **M-EM-067 and M-EM-* / M-NF-* hint flags (25 items):** the hints in these items are already specific to each error, so they were left as is.
- **Status INFO (147):** these are unpublished mock-exam items. Their publish status was not changed.

## Validation of the output file

| Check | Result |
|---|---|
| Rows and IDs | 5,169 in, 5,169 out. None missing, none added. |
| Rendering | All 57,411 math segments in every text field rendered with KaTeX (0.16.11, `throwOnError`), and an unclosed-`$` scan was run. **0 errors.** A separate scan for currency signs paired as math found 0. Note: the app uses KaTeX 0.19.1, so this check used an older version. |
| Choices | No item has two identical choices. No numeric distractor equals the key's value in another form (checked with sympy). |
| Keys | Every MC item's key is A–D with a non-empty choice. Every grid-in has accepted answers. |
| Hints | Every distractor has a hint, and no correct choice has one. |
| Changed math keys | The 27 math items whose key value changed (rewritten near-duplicates, corrected contexts, M-OVD-048) were each re-solved independently. All 27 keys are correct. |
| Duplicates | No exact duplicate items. No duplicate math prompts. No R&W passage pair has 5-gram overlap above 0.5. |
| Answer-length cue | 1 item remains (RW-COE-060, see above). |

## Not done

- **No external plagiarism or copyright check was run.** The rewrites are original, but this work makes no claim about content that was left unchanged.
- **R&W keys were not re-verified a second time after rewriting.** Each rewritten item was written together with its key and explanation, and every lengthened distractor kept its original misreading. A second independent pass over the 2,495 changed items would be a reasonable QA step before publishing.

## How to load the fixed bank

1. Deploy the 40 SVGs in `public/diagrams/` along with the app, because the `diagramUrl` values point to `/diagrams/m-tvd-XXX.svg`.
2. In the admin panel, use **bulk import** with the **overwrite** option and the file `data/satlyprep_all_questions_with_gridins.csv`. Rows are upserted by `code`, so the import updates existing questions in place.

## Batch 17: probability answer keys and difficulty (`17_probability_keys_difficulty.py`)

- **Key position.** M-PRB-001 to 012 were all keyed A, because the joint probability was always the smallest choice. Some distractors were replaced with the probability of a different cell in the same table. Nine other items (M-PRB-032–035, 037–041) had one or two distractors swapped for other common slips: a decimal-place slip, dividing by the probability, or another colour's probability. Three items (M-PRB-014, 015, 017) now list their choices in descending order. Topic keys are now A 15, B 13, C 12, D 12. No key value changed.
- **Difficulty.** M-PRB-013 to 028 (one-step "given X" table lookups) are all medium; seven were labelled hard. M-SPR-592, 594, 596, 600, 601, 602, 603 and 605 (one-line complement, addition rule, expected value and basic probability) went from medium to easy.
- `data/probability-conditional-fixes.csv` holds only the 35 changed rows, for an overwrite import without reloading the whole bank.
