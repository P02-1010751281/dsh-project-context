---
name: dsh-project-memory-cap-guard
description: "Keep the tracked memory docs under cap; archive an over-cap store verbatim without losing facts."
---

## When to use

Keep the tracked memory docs under cap: whole-line rewrite with read-back and survival checks.
- Keep the tracked memory docs (.agents/memory/MEMORY.md, CONTEXT.md) under the memory cap: compress or rewrite them by whole-line replacement with read-back and survival checks, and verify cap state with the plugin API (loadMemory + isMemoryTruncated) instead of grepping for the truncation marker.

# Memory cap guard and consolidation (dsh-project-context)

`.agents/memory/MEMORY.md` is normally written through the plugin's `normalizeMemoryDocument`, which cuts a capped document on a **line boundary** (`clipToLineBoundary`, never a bare `.slice()`) and appends a marker `_[memory truncated at <limit> characters: <dropped> dropped]_`. Editing the file with the `edit` tool bypasses that write path (RULES 10.2: 禁止绕过插件写路径编辑 `MEMORY.md`/`CONTEXT.md`), so the file can sit **above** the cap. The next plugin write (journal append or render write) then truncates it, and the lines appended since the cut point are lost permanently. Write through the plugin path (`recordMemoryDocument` inside `withMemoryLock`; sequence in `dsh-memory-doc-loss-repair` §3); treat cap headroom as a standing check.

Use this skill whenever `.agents/memory/MEMORY.md` or `.agents/memory/CONTEXT.md` must be measured, shortened, or rewritten. That covers headroom gone, a user asking to trim memory, a narrative to reduce to a pointer, a stale claim to replace, and the standing "watch cap headroom" task. It owns both halves: **read-only cap verification** and the **edit mechanics** with their residual checks.

<!-- Absorbed 2026-10-03: the candidates `dsh-memory-context-consolidation` and `dsh-tracked-memory-consolidation-edit` were two names for this one workflow (candidate dedupe is exact-name only, so both survived). Their unique material — the allowed/never-touch cut list, whole-line replacement with anchor assertions, survival greps, the MEMORY.md↔CONTEXT.md duplication rule, and their trap list — now lives below, and both candidate files were deleted. Evidence: session `4cdeb0b9` (2026-10-02), which compressed MEMORY.md, hit the prefix-replace remnant incident, and added the read-back/duplicate-sentence check; plus the 2026-09-26 consolidation recorded in the same session family. -->

## Procedure

1. **Measure before and after any memory edit**
   - `wc -m .agents/memory/MEMORY.md` — **characters, which is the unit of the cap**. `wc -c` counts **bytes**, so the two diverge on non-ASCII text: a pure-CJK string is 3 bytes per character (+200%), and this repo's MEMORY.md — Chinese-dominant since the four-section migration — measured 53,999 characters against 89,682 bytes on 2026-11-26, i.e. **+66%**. Measure the ratio now instead of quoting either figure. The authority is step 2's `loaded.text.length`, not either `wc`. Take the cap from config (`maxMemoryChars`) and from the call sites themselves (`git grep -n 'normalizeMemoryDocument(' -- src/ | grep -v 'export function' | wc -l`) — never from a number written in a doc or in a skill.
   - Read the **effective** cap instead of remembering it: it is the plugin config `maxMemoryChars` (default `DEFAULT_CONFIG.maxMemoryChars`, overridable in the profile's `cordis.patch.yml` / live settings via `livePluginConfig` + `readLiveSettings`, `src/shared/settings.ts`); `MAX_MEMORY_CHARS`, `MIN_MEMORY_CHARS` and `MAX_MEMORY_CHARS_LIMIT` in `src/shared/limits.ts` are only the default and bounds. The first line of the bare `/memory` receipt prints the cap in force.
   - Budget a margin below the cap: a session appends memory between checks, so a document sitting at the cap is already over it by the time you notice.
   - Per-section numbers are **targets, not caps**: only the whole-document cap drops entries (`src/project-memory/sections.ts`). Read the shares from `src/project-memory/memory-schema.ts` (`MEMORY_SECTIONS`) when budgeting, but judge refusal from the document cap and the actual render counters — a section at 96% of its share is not by itself a refusal.

2. **Verify truncation state with the API, never with text checks**
   - Run a throwaway probe under `/tmp` that imports host modules by **absolute path** (`/mnt/Data/Projects/dsh-project-context/lib/...`, because relative imports inside `/tmp` resolve against the probe).
   - Call `loadMemory(root, <the cap read in step 1>)` and require `isMemoryTruncated(doc) === false` (exported from `src/project-memory/document.ts`; `loadMemory` from `src/project-memory/load.ts`). Check `damaged` / `poisoned` and the section count in the same pass.
   - Do **not** verify by grepping for the marker string: legitimate prose can describe the marker, so a grep hit proves nothing, and a miss proves nothing either. Do **not** treat a passing `pnpm test` as evidence the file is untruncated. A `read`-then-`edit` round trip does not protect the file either — truncation happens on the plugin's next write.

3. **Do not trust the `/memory status` line alone**
   - A loaded document can carry the truncation marker while the status object reports `damaged: 0`, `unreadable: undefined`, `poisoned: false` and renders a plain healthy `Project memory: …/MEMORY.md`. The status text is not a cap check; step 2 is.

4. **Decide what may be cut — and what must never be**
   - **Allowed:** narrative that duplicates an authoritative copy this repo already points at (the delivery-line facts live in `/etc/nixos` `scripts/dsh-plugin-patches/PINNING-RISK.md` and the matching entry in `log.md`, found by entry-head content, not by number), superseded history such as detail about already-shipped fixes and closed batches, historical commit-hash chains, enumerations and counts a read-now command regenerates, and stale assertions a command can answer.
   - **Never touch:** conventions and invariants, the tracking boundary, accepted-residual lists (known accepted misclassifications), open-item pointers, decisions still in force, and anything a pinning test depends on.
   - Keep the document under ~6000 words; memory is for durable project truth, not narrative.

5. **Write through the plugin path; use whole-line replacement for docs**
   - For `MEMORY.md` / `CONTEXT.md` use `recordMemoryDocument` inside `withMemoryLock` (`dsh-memory-doc-loss-repair` §3) — RULES 10.2 forbids bypassing it. For other docs (skills, README, `docs/`), choose a stable anchor inside the target line, replace the **entire** line, and assert that the anchor is present in the new line. Never drive a prefix- or anchor-relative partial replacement over a long prose line: the remainder after the anchor survives and the rewritten line ends in a duplicated remnant (this happened on `CONTEXT.md` and produced a repeated tail).

6. **Read back and prove survivals**
   - Read every rewritten line back and check that the same sentence does not appear twice. Do not treat "the replacement ran" as evidence.
   - For each symbol, rule, path, or config key named in the compressed passage, run `git grep -oF '<string>' -- .agents/` (and the matching `src/` grep for code symbols) and confirm it is still present. Verify the file **tail** — the last section and its pointer lines — not only the edited region.
   - Keep `MEMORY.md` and `CONTEXT.md` from restating the same fact: each duplicated copy diverges at the next edit. Keep the full statement in one file and a pointer in the other; when a passage is reduced to a pointer, verify the target still exists.

7. **Re-measure and re-probe, then report magnitudes**
   - After compressing: repeat the `loadMemory(root, <the cap>)` + `isMemoryTruncated()` probe plus the per-section headroom check (and `wc -m` if you want the raw count), and state the final **character** count plus the boolean.
   - Report magnitudes and round counts to the user; never write the measured totals or section numbers back into the documents — they change with every write.

8. **Confirm the tail survived**
   - If the write was meant to be permanent, check that the newest content is still present after the plugin's next write (e.g. locate the newest convention heading in the tail). Newly appended lines are exactly what a silent truncation drops.

9. **Stage only what this task changed**
   - Use the scoped commit: stage only this task's paths and never `git add -A` — the full rule (the exact add, `git commit -F <msg> -- <paths>`, and the `git diff --cached` check) lives in `dsh-project-context-concurrent-writer-guard` step 5. A second agent session is frequently editing this repo, and its untracked work must not be swept in.

## Traps this guard exists for
- Silent permanent loss of newly appended content: new lines land past the cut point and are dropped on write.
- The loaded-memory trap: marker present, status healthy, `/memory status` shows nothing wrong.
- Verifying the cap with `wc -c`: it is bytes, not characters, so a CJK-heavy document always reads **over** the cap while `isMemoryTruncated()` is false — 3 bytes per pure-CJK character, +66% on this repo's mixed document. A false alarm that invites pointless compression; compare `wc -m` or `loaded.text.length`.
- Verifying by grep for the marker or by a green test run instead of `isMemoryTruncated()`.
- A duplicate remnant after a partial replacement is silent: only reading the line back and looking for a repeated sentence catches it.
- An empty grep is evidence only of the revision you read; state the revision when reporting a survival check.
- Fixed counts, byte sizes, hashes, and section numbers written into these docs go stale immediately; replace them with the read-now command.

## Over-cap store: archive verbatim instead of deleting

Use when a host's store (e.g. remote 406-12) has grown past the caps so the consolidation pass refuses (`errors.log`: `would have been hidden from the model`) and later sections (`## Pitfalls`, `## Index`) are invisible. Non-negotiables: never delete a fact — move it verbatim into an archive/ledger in the same working tree; measure with the lib the target host actually loads; keep a rollback backup until the user has run `/memory update` there; `/memory update` is user-only; re-measure numbers, never reuse them.

1. **Measure read-only with the target host's own lib** (e.g. `.agents/evidence/2026-11-29-metacrypto-memory-slim/probe.mjs <project-root> [maxMemoryChars]`, which imports `~/.dsh/profiles/desktop/node_modules/dsh-project-context/lib`; read that host's pin to know what it runs). Record file chars, `cappedDroppedChars`, surviving headings, injected memory/context chars, `fit.clipped`, plus `errors.log`, last `memory.jsonl` entry and `entries.json`. Both `maxMemoryChars` and `MAX_CONTEXT_CHARS` must reach 0 hidden chars.
2. **Plan destinations before touching bytes**: a new archive file / dated ledger section (on 406-12 the destinations were `MEMORY-ARCHIVE.md` and a dated section in an existing `CONTEXT-LEDGER.md`); write `plan.md` + `measurements.txt` under `.agents/evidence/<date>-<slug>/`.
3. **Back up on the target host, targeted**: copy the four files (`MEMORY.md`, `CONTEXT.md`, the archive/ledger, `memory.jsonl`) with a sha256 manifest — a full store copy can be ~1.6G and gets aborted. On 406-12 the shell is fish: wrap commands in `bash -lc`, and `sha256sum -c` prints 成功 on success — judge with `sha256sum --quiet -c <manifest>; echo $?`.
4. **Fix the document structure first**: `sectionsFromMarkdown` only parses a pure four-`##`-section document of `- ` bullets; a preamble blockquote or prose paragraph makes the whole document opaque. Convert such text into section bullets and verify 4 headings.
5. **Move, don't delete**: one `- ` bullet per historical item verbatim under themed headings. Prove locally that `kept ∪ archived` equals the original item set (each verbatim, no duplicates), and that the plugin renderer round-trips both `MEMORY.md` and `CONTEXT.md` byte-identically with `sectionDropped`/`droppedItems`/`itemTruncated` all 0.
6. **Re-verify on the target host with its lib**: parses true, roundtrip identical, capped drops 0, `fit.clipped false`, source points at the rendered document, injected headings include both `Invariants` and `Pitfalls`, sizes well under the caps. Clean `/tmp` scratch on both machines; keep the rollback dir until acceptance.
7. **Hand `/memory update` to the user on that host.** Expected `errors.log` lines (`adopted an externally edited MEMORY.md into the memory journal`, `memory regression: N …`) are how the plugin notices an external rewrite, not failures. The new archive file is not in the plugin's ignore list — ask whether it should be committed in that project's git.

**Judgement notes.** The archive is a second document that must itself parse and round-trip; a large archive of `- ` bullets under `##` headings does. Do not predict the fit: memory passes can run underneath — re-read before and after your write. A green local suite proves nothing about the remote, whose pin fixes its own build.
