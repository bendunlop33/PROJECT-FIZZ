# Build 741's data

A phone's data as build 741 (commit 9ad2a0a8, schema 45) left it, made by that commit's own code. Synthetic only.
`apps/mobile/test/render/update-from-741.test.tsx` opens it with today's code.

- `training.db.gz`, `fizz-meta.db.gz`: its SQLite files. `backup-state.json`: its backup record. `backup.json.gz`: a backup it made.
- `meta.json`: the clock and the IDs the test names.
- `make-fixture.ts.txt`: how it was made. To remake it: check out 9ad2a0a8 in a separate git worktree, copy the script there as
  `apps/mobile/test/make-fixture-741.test.ts`, name the harness's databases `training-741-N.db` (so a restore here can't reuse the
  name), run it with `FIXTURE_OUT=<folder>`, then gzip the files.

Never remake it with newer code: it stands for the build that is on the phone.
