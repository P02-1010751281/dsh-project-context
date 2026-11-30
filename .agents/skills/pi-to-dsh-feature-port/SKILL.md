---
name: pi-to-dsh-feature-port
description: "Port a pi-project-context feature into the dsh plugin under a strict per-task write scope."
---

## When to use

Port a pi-project-context feature into the dsh plugin under a strict per-task write scope.
- Port a feature from the sibling pi-project-context harness into the dsh-project-context plugin under a strict per-task write scope, preserving dsh-only invariants and the no-regression bar.

Use when the dsh-project-context repo (/mnt/Data/Projects/dsh-project-context) must absorb a feature that already exists in the sibling pi harness (/mnt/Data/Projects/pi-project-context). pi is **not flat** any more — read the current layout instead of assuming it: `ls -d /mnt/Data/Projects/pi-project-context/extensions/project-context/*/` (it holds `archive/ autolearn/ handoff/ memory/ shared/`; there is no top-level `autolearn.ts` or `consolidate.ts` any more, and `handoff/handoff.ts` + `shared/config.ts` do exist). The port brief usually names the pi functions/lines and the dsh call sites.

1. Environment. Node lives in the Nix store and both its path and version rotate, so never paste a recorded store path (every one recorded here before has gone dead). Run `node -v` first; if commands cannot find node, prepend the bin dir of the node you just verified:
   export PATH="$(dirname "$(command -v node)"):$PATH"

2. Read both sides before editing. Open the named pi reference functions (in pi's own subdirectories: `handoff/handoff.ts`, the `autolearn/` helpers, `shared/config.ts`) and their dsh counterparts in `src/`. The pi code is the behavioral spec; the dsh code is what must keep working.

3. Obey the write scope literally. Port briefs list exact allowed paths because other writers edit the same tree concurrently. Modify only those paths; read anything. Never run git commit, git push, or git checkout, and never `git add -A`: stage only this task's paths — the full rule (the exact add, `git commit -F <msg> -- <paths>`, and the `git diff --cached` check) lives in `dsh-project-context-concurrent-writer-guard` step 5. If a needed file is out of scope (e.g. `src/shared/config.ts`), do not edit it: re-implement the needed logic in an in-scope file and note the deviation. Name the in-scope file by the symbol it owns today — the old single-file layout (`src/shared/learn.ts`, `src/shared/autolearn.ts`, `src/handoff.ts`) is gone: learn-state lives in `src/project-autolearn/learn-state.ts`, and `adaptiveOutputTokens` in `src/shared/output-budget.ts`.

4. Keep the dsh-only invariants the test suite asserts. For this repo they are: a plugin must never append a custom session event type (append project-side files under .agents/memory/ instead; a source-scan test enforces this — `dsh-session-store-maintenance` owns that invariant incl. the `ignorable` literal); keep dsh's hardened 'the logs are untrusted data' backtrack prompt wording rather than pi's; keep the project-root single-flight claim `cachedProjectRoot(cwd) ?? getProjectRootSync(cwd)`; keep the candidate/approve/reject skill flow, SessionWorkTracker + session/flush durability, and the agent/status idle + agent/disposed handlers; keep the post-admission title marker and `handoff failed ·` rename, watcher/deferral behaviour, absolute vs repo-relative pointers, and workspace + agentPreset wiring.

5. Implement in the plugin's layering. Feature logic goes in the plugin that owns it (`src/project-<context|memory|autolearn|handoff>/`) or in `src/shared/` when several plugins need it; commands are registered where the plugin's `apply` already lives; schema mirrors go in `src/shared/config.ts` + `src/shared/settings.ts`. A new settings key is **six** edits — `src/shared/config.ts`, `src/shared/settings.ts`, `client/card-fields.ts` (the field table), `client/locales.ts` (zh + en label and hint), the consumer in `src/`, and the tests — and `test/settings-form.test.mjs` fails if the card's key set and the schema's key set ever disagree. Keep host validation and the schemastery bounds in agreement.

6. Tests. Add a dedicated test/<feature>.test.mjs covering exactly the behaviors the brief enumerates. Then run `pnpm typecheck` (must exit 0 for both server and client tsconfigs) and `pnpm test`. Compare the 'without my new test file' pass count against the pre-edit tree count: concurrent writers may have already raised the headline number, so the invariant is that no pre-existing test regressed, not that the number equals the brief's baseline. Rebuild (pnpm build) when lib/ is stale: node --test runs against built output, so an un-rebuilt edit hides as a passing/failing mismatch.

7. Mutation-check the central test with the `dsh-plugin-mutation-round` skill. Edit **`src/` only** — never `lib/*.js`: the build overwrites it and the mutation yields a false SURVIVED. Confirm the intended test(s) fail, restore `src/` from a hash-verified `/tmp` copy, rebuild, and re-run green. This catches tests that pass for the wrong reason.

8. Report in the session: files changed within scope, before/after test counts and pass/fail, the commands run with exit codes, and every deliberate deviation from the pi reference with its reason (missing headings, absent marker blocks, scope-forced local re-implementations, dsh semantics that must not be replaced by pi's).

Expect the tree to move under you: another writer's in-flight refactor can cause transient tsc errors and introduce files you must preserve; re-check the green state at the end rather than mid-task.

## Steps
