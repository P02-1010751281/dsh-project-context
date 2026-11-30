---
name: dsh-plugin-change-pin-carry
description: "Land a src/ change in this repo and carry it to both installed profiles: gates, mutants, commits, push, pin bump."
derived_from: autolearn
evidence: ["session-8920d298-f81f-4943-be26-1fd2b461048d", "session-9ed2f243-f524-4d61-a2ac-6a86e5b4ebcd", "session-0e121143-4871-43c7-b29b-17a380873a86"]
---

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

## When to use
Use when a tracked change under `src/` or `client/` must reach the running host: the plugin edit is done and you now need gates, mutation proof, commits, a push, and the pin bump in both profiles. Not for a docs-only change, because `package.json` `files` ships only `lib`, `scripts`, `LICENSE`, `cordis.patch.yml`, `README.md` and `CHANGELOG.md`, so such a commit installs identical bytes. Not for cutting a version tag: `dsh-project-context-release` owns that.

## 1. Run every gate on the tree
1. Run `pnpm typecheck`; expect rc=0.
2. Run `pnpm build`; expect rc=0 and a printed `built ./lib/client.js (<n> bytes)`.
3. Run `pnpm test`; expect rc=0 and 0 failing.
4. Run `pnpm boundary:check`, `pnpm docs:check`, `pnpm check:skill-style` and `pnpm check:memory-labels`; each must exit 0.
5. Run `git diff --exit-code -- lib`; rc=0 proves the rebuilt `lib/` matches `src/`.
6. Count the lines of every touched file under `src/` and `client/`. A source file over 900 lines fails `pnpm docs:check` (RULES.md 3.2). Move the new code into its own module and fix the `docs/architecture.md` anchors that quote the old line numbers.

## 2. Prove the change by mutation
1. Copy the file you will mutate to `/tmp` and record `sha256sum` of both copies.
2. Apply one mutant and run `pnpm build`; expect rc=0, because an uncompiled mutant proves nothing.
3. Prove the mutant reached `lib/` with `grep -n '<NAME> = '` in `lib/<path>`. `tsc` prints tagged templates as `String.raw`, so `grep -cF` on a marker can return 0 on a landed mutant.
4. Run the named test file and record which test goes red. It must be the test that names that branch, not a shared long test.
5. Repeat with a second mutant that hits a different branch.
6. Restore the file from the sha256-verified `/tmp` copy, never with `git checkout --` or `git stash`.
7. Rebuild, rerun the full `pnpm test`, and confirm `git diff --exit-code -- lib` rc=0.

## 3. Commit code and the docs registration separately
1. `git add <paths>` for this task only; never `git add -A`, because a second agent session may be editing the same tree.
2. Commit the code with a subject of the form `feat(<scope>): <English sentence>`, using `git commit -F <msg> -- <paths>`.
3. Add the change to the `## 未发布` block of `CHANGELOG.md` and name the real test, so `grep -n '<name>' test/*.test.mjs` hits.
4. Commit that registration on its own with the subject `docs(rules): <English sentence>`.
5. Check `git show --stat <docs commit>`; its path list must hold no `src/`, `client/`, `test/` or `lib/` path.

## 4. Push
1. Run `git push origin main`; expect rc=0.
2. Compare `git rev-parse HEAD origin/main`; both lines must print the same sha.
3. Treat a `Connection closed` or unreadable-remote error as unproven rather than failed: run `git ls-remote origin` first, because the push may have landed.

## 5. Bump the pin in both profiles
1. Record `target=$(git rev-parse HEAD)` and copy both `package.json` and `pnpm-lock.yaml` files to `/tmp/pin-backup-<hhmm>/`.
2. Say that this step edits files under `~/.dsh/profiles/` before you change them.
3. In `~/.dsh/profiles/desktop/package.json` and `~/.dsh/profiles/web/package.json`, replace only the `#<sha>` suffix of the `dsh-project-context` specifier with `#<target>`; keep the rest of the URL byte-identical.
4. Install with the pnpm recorded in the store, not the pnpm on `PATH`, which is a different major and rewrites `pnpm-lock.yaml`.
5. Run `pnpm update dsh-project-context` inside each profile. A plain `pnpm install` prints that git dependencies are not re-resolved and can leave the old commit in the lock.
6. Read the `resolution.commit` line of the `dsh-project-context@git+ssh://…#<target>` entry in each `pnpm-lock.yaml`; it must equal `<target>`. A `pnpm install` that exits 0 does not show this.
7. Compare `sha256sum` of every file under each `node_modules/dsh-project-context/lib/` against `git show <target>:lib/<relative path>`; expect 0 mismatched and 0 missing. The file count follows the tree, so read it instead of quoting one.
8. `grep -n '<new symbol>'` in each installed copy, so the symbol is proven present in the files and not only in the lock.
9. When only host code changed, compare the `lib/client.js` sha across both profiles; the two must be equal.

The per-file parity recipe is owned by `.agents/skills/dsh-profile-sha-pin-lib-parity-verify/SKILL.md`; the mutant round by `.agents/skills/dsh-plugin-mutation-round/SKILL.md`.

## 6. Hand the restart to the user
1. Run `pgrep -af 'dsh-desktop-host/lib/index.js'` and `ps -o lstart= -p <pid>` to name the live host and its start time.
2. Report the sha that host loaded, so the gap between the pin now on disk and the running build is explicit.
3. Do not restart. `/etc/nixos/scripts/dsh-desktop-restart.sh` and `/memory update` belong to the user.
