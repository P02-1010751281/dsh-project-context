---
name: dsh-doc-claim-closure-review
description: "After correcting doc claims or moving prose, sweep the same error class and prove closure."
---

## When to use

After correcting false or volatile doc claims, sweep for the same error class and prove closure.
- Run a closure review and mechanical residual check after correcting false or volatile claims in dsh-project-context tracked docs/memory, replacing hard-coded counts, byte sizes, hashes, and anchors with read-now commands.

Use after a review-driven fix batch that edited tracked documentation or memory: `.agents/memory/MEMORY.md`, `.agents/memory/CONTEXT.md`, `CHANGELOG.md`, or `.agents/skills/**/SKILL.md`. The goal is to catch new false assertions introduced by the fixes and to stop volatile facts from being written back into the tracked tree.

1. Start an independent closure review.
   - Use a separate read-only reviewer/agent.
   - Scope it to the delta since the previous review, not the whole repo.
   - Ask only: do the fixes introduce new false assertions, stale claims, or self-contradicting statements?
   - The reviewer must not edit files.

2. Reproduce every finding before accepting or rejecting it.
   - Do not edit code or docs from review prose.
   - Use commands that show the current disk/repo state, e.g.:
     - `git grep -nF '<string>' -- .` or `git grep -oF '<string>' -- .`
     - `git log -1 --format=%cI -- src/` and `git log -1 --oneline -- src/`
     - `git rev-parse HEAD origin/main`
     - `ls -d .agents/skills/*/` compared with `git ls-files '.agents/skills/**/SKILL.md'`
     - plugin API: `loadMemory(root, <the configured cap>)` plus `isMemoryTruncated(loaded.text)`; do not grep for the truncation marker. Read the cap with `grep -n 'MAX_MEMORY_CHARS' src/shared/limits.ts` — never carry a cap number in this file or in a report.
   - If the finding is false, record why and move on.

3. Fix by replacing volatile facts with live-check commands.
   - Never write a hard-coded hit count, byte size, HEAD hash, tag name, anchor number, or zero-hit claim into tracked docs/memory.
   - Instead write the command to read it: e.g. `git grep -oF DSH_PROFILES_ROOT -- .` or use `loadMemory(root, <the cap>)` and check `truncated`.
   - For claims about a revision, write the command (`git log -1 -- src/`), not the hash.
   - For counts of tracked skills, write the comparison command, not the number.

4. Edit long memory/doc lines safely.
   - The whole-line replacement + anchor assertion + read-back discipline is owned by `dsh-project-memory-cap-guard`; follow it instead of improvising a replace script. In one line: never a prefix-based replace (it can leave a duplicated half-sentence), always replace the entire line, assert the anchor survived, then read the line back and check the same sentence does not appear twice.
   - If parentheses were inserted or removed, verify they balance.

5. Run a mechanical residual check.
   - Grep for the exact strings from the previous false claims (old counts, stale anchors, removed claims) and assert they are 0.
   - Confirm the new live-check commands are present where intended.
   - Check for duplicated sentences and unbalanced parentheses on changed long lines.
   - Use the same command style as the closure reviewer so the check is reproducible.

6. Verify project invariants without relying on remembered numbers.
   - Baseline: `git log -1 -- src/` and `git log -1 --format=%cI -- src/`.
   - Memory: run the `dsh-project-memory-cap-guard` check (plugin API, not a grep for the marker) — do not copy its cap numbers or measured sizes into this procedure.
   - Tracked skills: compare `ls -d .agents/skills/*/` with `git ls-files '.agents/skills/**/SKILL.md'`.
   - Gate: `pnpm typecheck`, `pnpm build`, `pnpm test` (or per project script).
   - Do not cite old test counts or byte sizes as fixed values.

7. Commit and verify.
   - Use the scoped commit: stage only this task's paths and never `git add -A` — the full rule (the exact add, `git commit -F <msg> -- <paths>`, and the `git diff --cached` check) lives in `dsh-project-context-concurrent-writer-guard` step 5.
   - Push, then verify `git rev-parse HEAD origin/main` and `git status --short`.
   - If the fix touched only docs/memory, do not restart the desktop host.

Traps:
- A sentence that lists the strings it claims are absent is self-contradicting; do not write zero hits and then list them.
- A second writer may be editing MEMORY.md/CONTEXT.md/CHANGELOG.md concurrently; scoped add/commit only.
- A closure review can find new false assertions introduced by the fixes; that is the point, not a failure of the review.
- Do not fix a false claim by writing another hard-coded count; that restarts the cycle.

## Loss proof when moving or splitting docs (README → docs/, AGENTS.md, RULES.md)

Use this when a big prose file is split or restructured, so the change is provably lossless:

1. **Move whole sections, do not rewrite.** Cut and paste unchanged; adjust only a heading that no longer names its new home.
2. **Prove no prose was lost.** Collect every line `git diff -U0 -- README.md` reports removed (skip blank lines and table separators), and require each verbatim (`grep -Fqx -- "$line" README.md docs/*.md docs/archive/*.md`) somewhere in the new union. Print `removed lines: N  not found verbatim: M` and justify every miss; an unexplained miss is unfinished work.
3. **Config-key coverage, key by key.** Derive the key list mechanically from the settings schema (`src/shared/config.ts` / the schema source; never type it from the README). Check each key appears in both the README config table and `docs/settings.md`; a miss is a real doc gap. Validate every table row still starts and ends with `|`.
4. **Structural checks.** Code fences even per file (`grep -c '^```' <file>` parity, not a stored count); every relative link target exists; enforce the README line-length ceiling without splitting an inline code span across lines.
5. **`AGENTS.md` anchors.** Extract every `path:line` / `path:start-end` mention, check the file exists at that path and the line range is inside it, print `anchors=N problems=0`; fix the anchor text, never the checker.
6. **`RULES.md` criteria.** Keep the fixed chapter order; every mechanical rule carries a runnable criterion that you run before committing; mark non-mechanical rules as soft explicitly.
7. **Memory docs still round-trip.** If the round recorded the split in `.agents/memory/CONTEXT.md`, re-run the round-trip probe (owner `dsh-memory-doc-loss-repair` §3) and require byte-identical output.
8. **Gate, commit paths only, push.** Re-read the pass counts the run prints; state plainly when only docs were touched (no restart applies).

## Steps
