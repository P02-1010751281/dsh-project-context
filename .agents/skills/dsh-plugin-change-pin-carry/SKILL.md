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

Run the mutation round per `dsh-plugin-mutation-round` (hash-verified `/tmp` copy, `src/` only, each mutant compiled into `lib/` and killed by the named test, restore, rebuild to zero markers); then rerun the full `pnpm test` and confirm `git diff --exit-code -- lib` rc=0.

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

Follow `dsh-profile-sha-pin-lib-parity-verify`: it owns the store-pinned pnpm, `pnpm update dsh-project-context` (a plain `pnpm install` does not re-resolve a git dependency), the lock `resolution.commit` check, per-file sha256 parity, the new-symbol check, and cross-profile `lib/client.js` equality. Then do §6.

## 6. Hand the restart to the user
1. Run `pgrep -af 'dsh-desktop-host/lib/index.js'` and `ps -o lstart= -p <pid>` to name the live host and its start time.
2. Report the sha that host loaded, so the gap between the pin now on disk and the running build is explicit.
3. Do not restart. `/etc/nixos/scripts/dsh-desktop-restart.sh` and `/memory update` belong to the user.
