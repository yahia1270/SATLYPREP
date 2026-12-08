# Cross-Text Connections rebalance (2026-12-08)

The input was `rw-bank-rework-2026-12-07/rw_bank_final_2026-12-07.csv` (1,496 RW questions). No questions were added or removed. 44 Cross-Text questions were rewritten in place, keeping the same codes, into skills that were under-represented.

## Files
- `rw_bank_ctc_rebalanced_2026-12-08.csv`: the full bank of 1,496 rows, in the same schema, ready for Admin > Bulk import.
- `rw_ctc_change_log_2026-12-08.csv`: one row per changed field, with old and new values and the template before and after.
- `moved_items.csv`: the 44 codes with their old template, new template, new difficulty and key.
- `rw_topic_summary_2026-12-08.csv`: each skill's share and difficulty mix, before and after, against the official test.
- `templates/`: the updated bank template map and the per-template comparison. All 47 templates are on target, except BND-02, which was already slightly over.

## Result

| Skill | Before | After | Official |
|---|---|---|---|
| Cross-Text Connections | 92 (6.1%) | **48 (3.2%)** | 3.2% |
| Command of Evidence | 197 (13.2%) | 217 (14.5%) | 15.0% |
| Words in Context | 195 (13.0%) | 211 (14.1%) | 14.4% |
| Central Ideas & Details | 107 (7.2%) | 111 (7.4%) | 7.5% |
| Inferences | 108 (7.2%) | 112 (7.5%) | 7.5% |

- **Where the 44 went:**
  - 20 to Command of Evidence: 5 table, 7 "finding that supports", 1 "finding that weakens", 7 "quotation illustrates".
  - 16 to Words in Context: 14 blank items and 2 "most nearly mean".
  - 4 to Central Ideas & Details.
  - 4 to Inferences.
  - No graph items were added, because graphs would need new SVGs and a PR.
- **Domains:**
  - Craft & Structure went from 27.5% to **25.7%** (official 25.7%).
  - Information & Ideas went from 27.5% to **29.4%** (official 30.0%).
  - The other two domains are unchanged.
  - Since Cross-Text and the other Craft & Structure skills (Words in Context, Text Structure) are already near or over target, the only way to lower Cross-Text without overfilling Words in Context was to move some questions to Information & Ideas. That brings both domains closer to the official mix.
- **Difficulty:**
  - Overall the mix moved from 34/34/32 to **34/33/32** (official 35/33/32).
  - Each affected skill still matches its official mix.
  - The 48 Cross-Text items that remain are 17/42/42.
- **Answer keys:** each item kept its original letter, so the keys stay balanced: A 374, B 373, C 374, D 375.
- **Which Cross-Text items were reworked:** mostly the repetitive "popular myth vs. science" pairs, such as breakfast, goldfish memory, camel humps, the Great Wall seen from space, the 10% brain myth and carrots. The 48 that remain are the stronger scholarly debates.

## Verification
- Every new item has 4 distinct choices and exactly 1 key, with hints only on wrong choices. Each explanation is one paragraph that defines its terms and ends with "So the answer is X." There are no duplicate passage+prompt pairs, and the schema and row order are unchanged.
- Two independent reviewers solved all 44 items blind. Both matched every key, and neither found a second defensible answer or any factual or table error.
- Fixed after review:
  - Mechanical wording in the explanations.
  - 3 hints that leaned too hard toward the answer: 042, 054 and 061.
  - The Northern Hemisphere qualifier in 016.
  - Overreach in the 076 explanation.
  - 5 "hard" items that played like medium were made harder with stronger distractors: 009, 015, 016, 017 and 081.

## Check by eye before import
- Named authors, works and researchers in the new items are fictional, as in the rest of the bank: The Salt Road, "Night Shift", Maria Elling, The Copper Mill, "On Small Towns", "The Mapmaker", The Long Table, "The Last Lesson", Duarte, Rybak, Rao, Achterberg, Brennan, Ozan, Haddad, Akana, Siddiqui, Calder, Vidal and Ferretti.
- **Import note:** these are existing codes with new content. Their skill, domain and subtopic changed; for example, RW-CTC-019 is now a Command of Evidence question. Saved exams that use these codes will show the new version. In Bulk import, choose **Edit** for existing codes, and import on staging first.
