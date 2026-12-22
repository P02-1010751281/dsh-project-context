---
name: dsh-memory-oplog-enable-and-ramp
description: "Turn on the v1 memory operation log and lower coreChars on both installed dsh profiles, verifying each pass."
derived_from: autolearn
evidence: ["session-e68cbb9a-050b-4132-9053-bdb430bd4862", "session-210d5c38-5362-4384-9b49-91ba8a8b964b", "session-a19fd1f3-456b-45b9-9f6f-a8f88b155896"]
---

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

## When to use
Turning on `memoryOpLog` (Batch AD1–AD4 v1 operation log) in the installed dsh profiles, lowering `coreChars` one rung at a time, or diagnosing why the first `batch` record never lands. Not for a `src/` change that still needs the pin carry (`dsh-plugin-change-pin-carry`).

## Steps

1. Read the current store before editing: `wc -m .agents/memory/MEMORY.md`; the last records of `.agents/memory/memory.jsonl` (fields `op`, `v`, `ops`, `textLen`); `ls .agents/memory/MEMORY.archive.md` (absence is expected while `memoryOpLog` is off); `grep -n 'coreChars\|memoryOpLog' ~/.dsh/profiles/{desktop,web}/cordis.patch.yml`.
2. Back up both patch files: `cp ~/.dsh/profiles/<profile>/cordis.patch.yml /tmp/cordis-patch-backup-<date>/`.
3. Set the keys in both profiles to the same value; both profiles share one `.agents/memory` store.
   - `project-context`: `coreChars` at or above the current `MEMORY.md` character count (64,000 for 63,746), so the first batch lands as all core.
   - `project-memory`: `memoryOpLog: true`; add the `- id: project-memory` block when the web patch lacks it, matching the package's insert shape.
4. Validate before leaving the turn: parse both files with `js-yaml`, run `dsh --profile web --dump-config`, and confirm both keys land under the `dsh-project-context` and `dsh-project-context/memory` entries.
5. Expect no restart for config only: the desktop host's HMR watches the profile patch path and calls `reconcileProfile()` on change (`packages/boot/hmr/src/index.ts:413`). A `lib/` change still needs a restart plus the pin carry.
6. Verify on the next pass, not on `turn/end`: the consolidation pass fires on `agent/status` → `idle` (`src/project-memory/start.ts`). Read the last journal record:
   - `op: batch` with `v: 1` → the flag is live.
   - `op: replace` with no `v` → the host still runs the legacy path; the config was not read.
   - no new record with a fresh `MEMORY.md` mtime → the pass had zero ops; an empty batch is refused by design, so only the render was refreshed.
7. Read `tail -n 20 .agents/memory/errors.log` and classify a refusal:
   - `the memory operation batch was not produced (invalid-entry): entry id <id> appears in both the core and the archive view` → duplicate entry ids in the document block every batch. The wording misnames same-view duplicates; check both views.
   - `legacy-write-refused` on the first batch → `coreChars` is below the current core size; the stored memory was kept unchanged.
   - `lossy-refused` → read the tier C refusal line before choosing a fix.
8. Re-mint a duplicate id through the plugin's own write path, never by hand: a script under `.agents/evidence/<date>-*/` that holds `withMemoryLock` and calls `recordMemoryDocument(..., { opLog: false })`.
9. Make the repair script default to dry run and print `sectionDropped`, `droppedItems`, `itemTruncated` as 0, byte-equal bodies, and unchanged entry count and character count. Three-hex ids hold 4096 values, so collisions grow with the entry count.
10. Fix the code half: `stampEntryIds` keeps the first id in document order and re-mints a later duplicate from its body (the `taken` baseline stays out), and the duplicate refusal names the view. Add a named test and a mutant per rule, build `lib/`, and write the evidence directory before committing.
11. Lower `coreChars` one rung at a time only after a `batch` record lands: write both profiles with the next value, wait one pass, and re-verify per step 6. Accept a rung only when the next journal record is a `batch` with no new `invalid-entry` or `legacy-write-refused` line.
12. Stage only this task's paths and commit with explicit paths (`git commit -F <msg> -- <paths>`). A rollback restores `memory.jsonl` and the derived views together, never the journal alone.
