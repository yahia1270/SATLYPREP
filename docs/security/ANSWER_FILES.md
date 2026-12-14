# Answer files stay out of git

Question banks, prediction tests, audit ledgers and their change logs list the correct answer to
every question. Anyone who can read the repository (or a leaked clone, CI log or deploy upload)
could read them, so they are no longer tracked.

## What was removed from tracking (December 2026)

- every `.csv` under `data/` (question banks, all prediction tests in `data/practice-tests-2026-12-09/`,
  rebalance outputs and change logs)
- `docs/audit/ledger.csv`, `docs/audit/fixes/source_audited.csv`, `docs/audit/fixes/CHANGELOG.csv`,
  `docs/audit/fixes/issues.json`
- every `.csv` under `question-bank-audit/`

Nothing in the site, the build or CI reads these files. Questions reach the site only through the
Admin import, which takes a file chosen on your own computer. The audit and build scripts in
`docs/audit/fixes/` and `question-bank-audit/tools/` still work when the CSVs sit next to them
locally.

## Where the files live now

Keep them on your own computer (inside this folder is fine, since `.gitignore` now skips them) and
keep a second copy in private storage, such as a private Google Drive folder. Do not put them in a
public bucket or in `public/`.

## Getting them back after you pull this change

Pulling a commit that stops tracking a file also deletes that file from your local folder. The
files are still in git history, so you can restore them, untracked, with one command run from the
repository root:

```
git restore --source=cbc16db0460efd9bbab39676c6ce22d7e783916c -- data docs/audit question-bank-audit
```

They will not show up in `git status` because `.gitignore` covers them.

## Old commits still hold them

The repository is private, and this change does not rewrite history, so the files remain readable
in old commits to anyone with access to the repository. Removing them from history too would need a
history rewrite (`git filter-repo`) and a force-push to `main`, which changes every commit id, breaks
existing clones and open branches, and cannot be undone. Only do that if the repository will ever be
made public or shared with someone who should not see answers.

## Guard

`src/server/answerFilesNotTracked.test.ts` fails CI if a `.csv`, `.tsv` or `.xlsx` file is ever
committed again. If a non-answer spreadsheet must be committed, add it to the test's allowlist and
force-add it with `git add -f`.
