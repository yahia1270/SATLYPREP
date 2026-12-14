# Dependency scanning

Three things watch the npm packages SatlyPrep uses for known security holes. All are free on a
private repo.

| Check | When it runs | What fails or opens |
| --- | --- | --- |
| Dependency gate (`scripts/check-dependencies.mjs`) in CI | Every pull request and every push to `main` | The CI job fails |
| Weekly dependency scan (`.github/workflows/dependency-scan.yml`) | Mondays 06:00 UTC (08:00 Cairo), or by hand from the Actions tab | The scheduled run fails, and GitHub emails you about it |
| Dependabot (`.github/dependabot.yml`) | Whenever GitHub learns of a new advisory | An alert in the Security tab, and a pull request with the fixed version when one exists |

## What counts as a failure (the gate's threshold)

- Any **high** or **critical** advisory anywhere in the tree, including dev-only and transitive packages.
- **Any** advisory, whatever its severity, in the production tree (`npm audit --omit=dev`), because
  that code ships to Cloud Run.
- Low or moderate advisories in **dev-only** packages (build tools, type packages, tests) are reported
  in the log but do not fail, so they don't block every pull request.
- If `npm audit` could not run at all (npm registry down, network error), the gate now **fails**
  instead of reporting zero. Re-run the job.
- The lockfile checks: `package-lock.json` out of sync with `package.json`, or `bun.lock` resolving a
  direct dependency to a different version than `package-lock.json`.

## Turn on Dependabot (owner, once)

`dependabot.yml` does nothing until these are on. On GitHub, open the repository, then
**Settings > Advanced Security** (older accounts show it as **Code security and analysis**):

1. **Dependency graph**: Enable (it may already be on, or turn on by itself with the next step).
2. **Dependabot alerts**: Enable.
3. **Dependabot security updates**: Enable.

Leave **Grouped security updates** on if it shows. You do not need to turn on "Dependabot version
updates" there; the config file already controls that.

## Handling a Dependabot pull request

- npm security fixes come as one grouped pull request. Routine version bumps are switched off for
  npm, so every npm pull request from Dependabot is a security fix.
- If CI fails with `lockfiles disagree on <package> ... (run bun install ...)`, the fix bumped a
  direct dependency in `package-lock.json` only. Check out the branch, run `bun install`, commit
  `bun.lock`, and push.
- GitHub Actions versions (checkout, setup-node, ...) get at most one grouped pull request a month.
- Merge when CI is green, then deploy `main` as usual.

## Run it yourself

```
node scripts/check-dependencies.mjs
```
