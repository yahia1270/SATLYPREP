# Reading & Writing Question Bank

100 original Digital SAT–style Reading & Writing questions: 10 per topic across all 4 domains,
30 easy / 40 medium / 30 hard. Every question has a passage, four choices, a step-by-step
explanation, and a "why it's wrong" hint for each incorrect choice.

| Domain | Topics (code prefix) |
| --- | --- |
| Craft and Structure | Cross-Text Connections (`RW-CTC`), Text Structure and Purpose (`RW-TSP`), Words in Context (`RW-WIC`) |
| Expression of Ideas | Rhetorical Synthesis (`RW-RSY`), Transitions (`RW-TRN`) |
| Information and Ideas | Central Ideas and Details (`RW-CID`), Command of Evidence (`RW-COE`, textual + quantitative), Inferences (`RW-INF`) |
| Standard English Conventions | Boundaries (`RW-BND`), Form, Structure, and Sense (`RW-FSS`) |

## Loading it into the app

- **Admin UI:** Admin Dashboard → Questions → Import, then upload `reading-writing-qb.csv` (or `.json`).
- **CLI:** `npm run qb:rw:seed` inserts directly using the `SQL_*` env vars; codes that already exist are skipped.

## Editing

The source of truth is `src/db/questionBank/readingWriting/`. After editing, run `npm run qb:rw:build`
to re-validate (unique codes, valid curriculum slugs, one blank per fill-in item, hints on every wrong
choice, no `$` characters) and regenerate the CSV/JSON.
