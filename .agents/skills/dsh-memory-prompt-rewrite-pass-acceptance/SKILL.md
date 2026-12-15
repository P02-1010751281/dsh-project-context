---
name: dsh-memory-prompt-rewrite-pass-acceptance
description: "Land a consolidation-prompt rule change, then accept the live pass it rewrites."
derived_from: autolearn
evidence: ["session-9ed2f243-f524-4d61-a2ac-6a86e5b4ebcd", "session-07c29837-2fc6-4a3e-8bd1-80067eea4da5"]
---

## When to use

Land a consolidation-prompt rule change, then accept the live pass it rewrites.

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

# dsh-memory-prompt-rewrite-pass-acceptance

**When to use.** A change to the consolidation prompt in `src/project-memory/prompt.ts` (`MEMORY_LABEL_RULE`, `MEMORY_KEEP_RULE`, `NO_OP_RULE` in `CONSOLIDATION_PROMPT_RULES`) makes the next `/memory` pass rewrite the opening of every entry. That pass is the classic silent-loss shape, and the ordinary loss counters do not catch it. This skill covers the whole loop: land the rule, prove it is live, then judge and repair the pass it produced. Bumping the profile pins is `dsh-profile-sha-pin-lib-parity-verify`; restoring a cap-driven loss and the schema/migration steps are in `dsh-memory-doc-loss-repair`.

## 1. Land the rule so the rules cannot cancel each other

- `MEMORY_LABEL_RULE`: the label sentence (`<subject>·<the point>`, ≤20 chars, no inner period, closed by `。`) is the shape of **every** entry in the reply, including entries kept verbatim — what is kept is the facts, literals and id, not the current opening.
- `MEMORY_KEEP_RULE`: define “keep” as `its facts, literals and id, not necessarily its current opening`. Left in the old wording the two rules fight and the keep rule wins.
- `NO_OP_RULE`: a pass with nothing to do still answers through `record_memory` with the four sections unchanged; a conversational reply is rejected by the write path.
- One named test per rule in `test/prompt-bounds.test.mjs`, e.g. `the entry label rule is in the prompt and states the shape the deriver relies on`, `the consolidation prompt does not let a no-op pass answer in prose`.

Mutation round before commit: for each rule, delete it from `CONSOLIDATION_PROMPT_RULES` (or delete the carrying sentence), `pnpm build`, run that suite, and confirm the build succeeded and the mutant reached `lib/` before reading red. A mutant that stays green means no test pins that sentence — say so in the `CHANGELOG.md` 未发布 entry instead of counting it as covered (reverting `MEMORY_KEEP_RULE` to the old wording is exactly this case: it restates the label rule). Restore from a sha256-verified `/tmp` copy, never `git checkout --`, then rebuild.

Gates (read the counts now, do not quote them from memory): `pnpm typecheck`, `pnpm build`, `pnpm test`, `pnpm boundary:check`, `pnpm docs:check`, and `git diff --exit-code -- lib` for mutation residue.

## 2. Judge liveness by behaviour, not by process age or file sha

After the pins are bumped and reinstalled, the pass itself is the proof: a hard label rule turns a compliant count of a handful into almost all entries in one pass (observed 7/243 → 230/243). Process start time, `pgrep`, and installed file sha256 only say which code is *on disk*.

## 3. Read three numbers after the pass — never one

```
pnpm check:memory-labels        # compliant / violations
node <probe>                     # entry-id set diff HEAD vs worktree
<per-line backtick token diff>   # what vanished, line by line
```

- **Entry-id set diff is the hard evidence.** Collect the 3-hex `（id）` stamps from `HEAD:.agents/memory/MEMORY.md` and from the worktree; `idsGone` is a dropped entry, `idsNew` is a new one. One real drop hid inside `memory regression: 179` and `missing literals: 2` — 178 regressions were opening rewrites and both literals came from that single entry.
- Missing-literal counts, `lost-entry-repair` and whole-document rewrite gates only *report*; `removedSectionEntries` is noise once openings legitimately change. Never accept a pass on those alone.
- Extract backtick tokens per line, not with a cross-line regex.

## 4. Repair a dropped entry through the plugin's own write path

1. Take the entry's `HEAD` text, add a label sentence, keep every fact/literal/id.
2. Follow `dsh-memory-doc-loss-repair` §3 for the control-first write sequence: the control render must equal the stored bytes exactly, then write with `recordMemoryDocument` inside `withMemoryLock`; never hand-edit the file. `recordMemoryDocument` returns `{ written: true } | { written: false; kept: string }` (`src/project-memory/record.ts`).
3. Readback through the API: `loadMemory(root, cap)` → `truncated false`, `damaged 0`, `poisoned false`; render gives `sectionDropped 0`, `droppedItems 0`, `itemTruncated 0`; a second render is byte-identical (idempotent); no duplicate bullets; entry count = previous − lost + added.
4. Re-run `pnpm check:memory-labels` and the id diff; `violations 0`, `idsGone []`, literal set only grows by the new entry's literals.

If the readback says `ERR_MODULE_NOT_FOUND: Cannot find package '@deepseek-ai/dsh-session'` you imported an installed `lib/**` module that pulls a host package: a profile's `node_modules` holds peer deps only. Read the installed file's bytes, or import only modules without host imports.

## 5. `CONTEXT.md`: rewrite stale facts, do not restore old literals

A large missing-literal count on `CONTEXT.md` is usually a whole-document rewrite, not a loss — old Summary wording is description, not fact. But the content is often stale (a handoff section still naming a dead host pid). Rewrite it through the same renderer: first prove `parse → renderContextDocument` reproduces the stored bytes, patch the Summary / Key points / Open tasks, write, then require the 3 section headings, no truncation marker, and written bytes equal to rendered bytes.

## 6. Commit and stop at the restart line

`.agents/memory/`-only commits need no pin bump: `package.json` `files` does not include `.agents/`, so prove it with `git diff --name-only <pinned-sha> <new-commit> | grep -E '^(lib|src|client|scripts)/'` being empty. Stage only this task's paths (`git add <paths>`, `git commit -F <msg> -- <paths>`). Restarting the host is the user's step; say which rules are still not live.

Leave a discovered pitfall about the memory docs (e.g. that a regression counter can hide a real drop) for the next pass to record; do not hand-edit `MEMORY.md` to correct it.
