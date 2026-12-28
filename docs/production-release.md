# Fortified Doorworks production releases

Fortified releases through the Git integration for the existing Vercel
project `fortifieddoors`. The `main` branch is the production source, and
[fortifieddoors.vercel.app](https://fortifieddoors.vercel.app) is the production
URL. The GitHub workflow runs at 11:30 p.m. in `America/Chicago` and accepts an
immediate release request using the same checks and production lock.

## Daytime development

1. Start an isolated task branch and worktree from the latest `origin/main`.
2. Use Node 24. Run `npm ci`, then `bash scripts/release-checks.sh` for the audit,
   test suite, type check, production build, and PDF runtime check. Use
   `npm run dev` with a local development configuration for interactive
   previews. Release-tool changes also need
   `python3 -B -m unittest discover -s tests -p 'test_production_release.py'`.
3. Push the checked commit and open a non-draft, same-repository PR to `main`.
   Pass review as usual. To queue the checked HEAD, run
   `python3 scripts/production-release.py attest PR_NUMBER CHECKED_SHA`
   with authenticated `gh`. Run this command only after checking the named
   clean commit. It records the exact commit's local check and adds the
   `release-ready` label. A new head keeps the PR in the queue and needs a
   fresh local check before a new snapshot can include it.
4. Leave queued PRs open. A PR head is released when a verified batch lists its
   number and SHA. GitHub may still show the PR as open because the batch
   combines the changes in one commit. Close an unchanged shipped PR after
   checking that receipt. Leave an updated PR open for the next batch. Draft,
   close, or remove `release-ready` to withdraw a PR.

## Push everything to prod now

From the current release tools, run
`python3 scripts/production-release.py dispatch` at the time of the request.
It captures eligible PR numbers and full commit IDs, prints the manifest, and
passes that fixed manifest to the production workflow on `main`. The
GitHub Actions UI can also run the workflow with the JSON printed by
`python3 scripts/production-release.py snapshot`. An empty snapshot is `[]`.

The workflow combines the captured commits in PR-number order. Later PRs and
later commits wait in the queue. The publisher checks that each PR still
qualifies and contains the captured commit immediately before publishing.
A withdrawn PR, replaced history, lost local-check attestation, or integration
conflict fails the batch. A normal fast-forward protects against another writer
advancing `main` between checks and publication. Release infrastructure PRs
use a maintainer-reviewed cutover with the dedicated infrastructure check and
a verified Git deployment to `main`. Pause the production workflow during
a future infrastructure cutover and resume it after checking the live SHA.

## Database migrations

Review changes in both migration directories. Apply new additive migrations
once, in version order, to the existing Supabase project
`psgdgzzmvdftxjaxyqtu`. Verify the applied migration and its expected schema
or policy on that project before publication. Record the files and exact
Git blob IDs in the GitHub Actions repository variable
`PRODUCTION_MIGRATIONS_VERIFIED`, for example

```json
{"project":"psgdgzzmvdftxjaxyqtu","files":{"supabase/migrations/20261229000000_example.sql":"<git hash-object output>"}}
```

The release checks this attestation against the combined candidate. The value
contains no database credentials. Use `git hash-object path/to/migration.sql`
on the reviewed file. Keep applied migrations immutable. Schema baseline changes,
edits to applied migrations, and destructive migrations need separate review
using the established production database process. Use `database/schema.sql`
only to provision a new database.

## Verification and recovery

The production workflow reports the existing `verify` deployment check on
the exact commit pushed to `main` after its combined tree passes the full
suite. Vercel holds automatic promotion until that check passes. The workflow
then waits for Vercel's GitHub deploy status, checks
`/release-sha.txt` at the live domain for the exact combined commit, and
smoke-tests the root URL. It then records `fortified/production-verified` on
the batch and lists the PR/SHA pairs in the run summary and batch commit.

- If preparation or checks fail, correct the reported issue in the queued
  PRs, repeat local checks for any amended work, and retry. Keep the original
  dispatch manifest for an unchanged manual retry.
- If `main` advanced during checks, rerun the manifest through the full
  workflow against the new base.
- If `main` advanced but Vercel verification failed, retain the queued PRs.
  Inspect the exact Git deployment in Vercel. Retry the deployment for that
  same `main` SHA when appropriate. Rerun Production release with snapshot
  `[]` to reconcile the live SHA and record verification. If the run stopped
  before reporting the `verify` check, run Check release infrastructure on
  `main` with the exact `expected_sha` to recheck the same commit and report
  the gate. New batches are blocked while the previous batch is unverified.
- If the deployed app requires rollback, use Vercel's previous verified
  production deployment and verify the public URL. Coordinate a reviewed
  maintenance PR that exactly reverts the unverified batch as its direct
  successor on `main`. Use the squash commit title
  `Revert unverified Fortified production release` and the body line
  `Fortified-Abandons: <failed batch SHA>`. Restore Vercel automatic
  production assignment if rollback disabled it. Run Check release
  infrastructure with the revert's exact `expected_sha` to check and promote
  it through the same Vercel gate. Verification records the live recovery
  commit and returns the abandoned changes to the queue. Hold or correct
  the affected PRs before releasing again. Keep database changes
  backward-compatible. Never force-push or reset `main`.

The publisher uses standard GitHub runners and the existing Vercel Git
integration. Daytime pushes and PR activity skip app CI. Vercel previews
are disabled for branches with this config. The only automatic PR check
targets changes to release infrastructure.
