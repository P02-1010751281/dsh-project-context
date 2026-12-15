---
name: dsh-memory-doc-loss-repair
description: "Repair MEMORY.md/CONTEXT.md after a lossy /memory update pass, behind a round-trip control."
---

## When to use

Repair MEMORY.md/CONTEXT.md after a lossy /memory update pass, behind a round-trip control.
- Repair the tracked .agents/memory docs (MEMORY.md, CONTEXT.md) of dsh-project-context after a lossy /memory update pass: diagnose what was lost via the plugin API and store mtimes, enumerate the vanished literals against the last committed version, restore them, then re-fit through the plugins' own renderer behind a byte-identical round-trip control that refuses any lossy write.

# dsh-memory-doc-loss-repair

**When to use.** After a `/memory update` pass whose receipt or `.agents/memory/errors.log` shows loss, or whenever the tracked `.agents/memory/MEMORY.md` / `.agents/memory/CONTEXT.md` must be restored or rewritten. A stored document that re-renders clean proves nothing: the loss happens at or before the write. This is the loss-repair loop; `dsh-project-memory-cap-guard` covers plain cap pressure, `dsh-doc-claim-closure-review` covers false or volatile claims, and the schema/migration steps live below (§4b).

Also use it when `MEMORY.md` is still free-form (headings other than the four) or must be rebuilt into the fixed four-section schema: the migration and the repair share the same loss sites and the same verified write path. Plain cap pressure on an already four-section document is `dsh-project-memory-cap-guard`.

## 1. Diagnose read-only

Run the archived read-only probe (per-section entries/cost/budget/headroom plus `sectionDropped`/`droppedItems`/`itemTruncated` and `isMemoryTruncated`):

```
node .agents/evidence/2026-10-04-memory-four-section-migration/probe.mjs
ls -l --time-style=full-iso .agents/memory/memory.jsonl .agents/memory/errors.log
pgrep -af 'dsh-desktop-host/lib/index\.js'   # then ps -o lstart= -p <pid>; more than one desktop can run (owner: dsh-host-build-restart-verify step 3)
git log -1 --format=%cI -- src/
```

Compare the store mtimes with the socket holder's start: a pass older than the loaded host did not run under the current build. Every loss leaves its own `errors.log` line, so a receipt with zero counts and no new line means no pass (or no loss) — never infer a count from the truncation marker (its `dropped` is normalized length minus kept prefix, not original minus kept), and never verify by grepping for the marker.

## 2. Enumerate what vanished

Diff the working documents against the last committed versions, then compare the *backtick code spans* of the two revisions as sets:

```
git show HEAD:.agents/memory/MEMORY.md > /tmp/memory-head.md
diff -u /tmp/memory-head.md .agents/memory/MEMORY.md
```

Classify every span that disappeared:

- regenerable enumeration (evidence dirs, skill names, source-file lists) → may become a read-now pointer such as `ls -d .agents/evidence/*/` or `ls -d .agents/skills/*/`;
- repo-unique literal → must be restored verbatim: a host `Config` key name, a diagnostic literal, an example path owned by another repo or session, an API or field name;
- plugin-internal vocabulary that is still load-bearing (measurement bases, gate names) → restore.

Also look for entries cut mid-sentence by the per-item cap: a truncated entry must be rewritten whole, not left clipped.

### Loss sites and recovery sources

Two sites lose before or at the write, each with its own per-pass line in `.agents/memory/errors.log`:

- `fitMemoryInput` (`src/shared/conversation.ts`) clips the stored memory head-and-tail to fit the model output cap, so the model never sees the middle of the old document. A fit that would hide content no longer writes anything back: the pass is refused before the model call with status `fit-capped-refused` (log line `the consolidation pass was not run: the <maxOutputTokens>-token output budget cannot hold both stored documents, so … would have been hidden from the model…`; counts in `report.fitCappedRefused.memoryHiddenChars` / `.contextHiddenChars`), and the same gate precedes the model read (`read-capped-refused`, `report.readCappedRefused`).
- `renderMemoryDocument` drops whole entries only when the **whole-document** cap is reached (per-section shares are targets, not hard limits) — log line `MEMORY.md was rendered lossily: <n> whole entry(ies) were dropped from <k> section(s) because the memory document reached its character cap`; the per-item cap line is `<n> entry(ies) exceeded their section's per-item cap and were truncated`. Both are built in `src/project-memory/update.ts`; counts reach `/memory update` as `sectionDropped` / `droppedItems` (and `itemTruncated`).

The model's raw reply is not journalled, so the reply itself cannot be re-read, but the pre-write documents can: `.agents/memory/memory.jsonl` is the append-only journal of whole documents (`journal.ts`), `backup.ts` keeps the last few byte copies (`MEMORY.md.memory-backup-*`), and `git show <pre-write-commit>:.agents/memory/MEMORY.md` is the last known-good committed copy.

## 3. Restore, then re-fit through the renderer

Never hand-edit the layout, and do not use the edit tool: that bypasses the plugin write path and the next plugin write silently drops the excess. Write a throwaway script under `/tmp` that imports the built modules by absolute path — a relative import from `/tmp` resolves against itself:

```js
const ROOT = "/mnt/Data/Projects/dsh-project-context";
const { loadMemory } = await import(ROOT + "/lib/project-memory/load.js");
const { isMemoryTruncated } = await import(ROOT + "/lib/project-memory/document.js");
const { sectionsFromMarkdown, renderMemoryDocument } = await import(ROOT + "/lib/project-memory/sections.js");
```

Sequence inside the script:

1. **Control line first**: `renderMemoryDocument(sectionsFromMarkdown(loaded.text), cap).text` must equal `loaded.text` byte-for-byte. If it does not, your model of the format is wrong — stop and print the difference instead of writing.
2. Build the corrected sections, render, and **refuse to write** when `sectionDropped > 0`, `droppedItems > 0`, `itemTruncated > 0`, or the render would be cut at the cap; report the numbers and the offending section instead.
3. Write, then read back with `loadMemory(ROOT, cap)` and require: `truncated === false`, `damaged === 0`, `poisoned === false`, zero drops, the read-back text equal to the render, and a re-render stable across a second call.
4. `CONTEXT.md` goes through the same shape with `renderContextDocument`; read its section budgets fresh from the module rather than copying them anywhere.
5. Duplicate check: no bullet line may appear twice in either document.

Take `cap` in force from the running host's own settings schema, not from a profile file or a written-down constant.

## 4. Confirm what landed

The next turn's injected Project Memory is the new document — if it shows the corrected text, the host is serving it. Re-read through the API (`loadMemory` plus `isMemoryTruncated`) rather than quoting characters.

## 4b. Rebuild into the fixed four-section schema

When the document must be rebuilt rather than patched:

1. Read the source's shape fresh — `wc -m` (characters; `wc -c` overstates CJK) plus its section headings — never carry counts from a note into the new document.
2. Emit exactly four sections, `## Project` / `## Invariants` / `## Pitfalls` / `## Index`, each a `- ` bullet list. Names and shares come from `src/project-memory/memory-schema.ts` (`MEMORY_SECTIONS`, `memorySectionBudgets(cap)`); do not copy the numbers elsewhere.
3. Keep every entry short (well under the per-item cap) and each section comfortably inside its target share: an over-cap entry is clipped (`itemTruncated`); only the whole-document cap drops entries (`sectionDropped`/`droppedItems`).
4. Write through the plugin write path from §3 — never hand-edit the layout. Then verify through the API: `sectionsFromMarkdown(text)` gives exactly the four sections; `renderMemoryDocument(sections, <the cap>)` has `sectionDropped === 0`, `droppedItems === 0`, `itemTruncated === 0`; `loadMemory(root, <the cap>)` → `isMemoryTruncated(loaded.text) === false`, `damaged === 0`, `poisoned === false`; and `fitMemoryInput` reports `clipped === false` across the cap grid you actually measure (it moves with the document size).
5. Archive the probe, its `out.json` and a `README.md` under `.agents/evidence/<date>-<slug>/`.

## 5. Land it

Stage exactly the two document paths (`git add .agents/memory/MEMORY.md .agents/memory/CONTEXT.md`), commit with an English Conventional Commit (`docs(memory): …`) written to a message file and passed with `-F`, push, then confirm `git rev-parse HEAD origin/main`, a clean `git status --short`, and an unchanged `.agents/skills/` name list. A concurrently running session may be in the same files — see `dsh-project-context-concurrent-writer-guard`.

## Traps

- Do not quote a character count, cap, byte size, hash, pid or mutation number as a premise; read it fresh in the same command that uses it.
- A loss report is not proof a write happened, and a clean re-render is not proof nothing was lost.
- Restoring content and re-fitting it can eat the section headroom the next pass needs: after restoring, re-read the per-section headroom and pay for the addition with a merge or a drop in the same section.
