# Batch AD3 acceptance evidence (2026-12-16)

Scope: Batch AD3 of `docs/batch-ad-memory-mechanism-spec.md` — core/archive views with `coreChars`, the
archive document, and the core-only injection with one archive pointer line.

## Delivered

- Shared setting `coreChars` (default 16000, range 4000–200000) wired in `src/shared/config.ts`,
  `src/shared/settings.ts`, `client/card-fields.ts` and `client/locales.ts`.
- v1 core view budget: batch validation and render (`src/project-memory/record.ts`), fold
  (`src/project-memory/journal.ts`), reads (`load.ts`, `views.ts`, `retrieval.ts`), consolidation
  (`consolidate.ts`, `update.ts`), autolearn and `/context export`.
- Archive view render: `src/project-memory/archive-doc.ts` writes `.agents/memory/MEMORY.archive.md`
  (no render cap, gitignored, rebuilt on v1 writes and by `ensureArchiveDocument` at `agent/created`).
- Injection: core view only (`MEMORY.md` semantics), plus one `Archive:` pointer when the archive
  document exists, parses, is not older than `memory.jsonl`, and carries entries.
- Named tests: `test/memory-core-archive.test.mjs` (8 cases).

## Mutation round

Source snapshot: `/tmp/src-ad3` with `sha256sum` manifest `/tmp/src-ad3.sha256` (134 files). Each mutant
was applied to `src/` only, built with `pnpm build`, confirmed in `lib/` by its marker, and run against
`node --test test/memory-core-archive.test.mjs` (M7 against `test/settings-form.test.mjs`). Source was
restored from the hash-verified copy after each mutant; the final `sha256sum --quiet -c` passed and the
rebuild ran from the restored tree.

| # | Mutant (src) | Marker in lib/ | Red test |
|---|---|---|---|
| M1 | `record.ts`: `applyMemoryBatch(..., coreLimit)` → `limit` | `applyMemoryBatch(folded.state, planned.ops, day, limit)` | `a v1 batch refuses a core render over coreChars while an over-budget archive view is accepted` |
| M2 | `record.ts`: archive write guard `journalV1 \|\| ops` → `journalV1 && ops` | `journalV1 && planned.ops.length > 0` | `a stale or missing archive document drops the pointer line`, `a v1 write renders the archive view to its own document and keeps it out of MEMORY.md` |
| M3 | `start.ts`: `loadMemorySync(projectRoot, legacyLimit, coreLimit)` → `(projectRoot, legacyLimit)` | `loadMemorySync(projectRoot, legacyLimit).trim()` | `the injected memory is the core view capped at coreChars and adds one archive pointer` |
| M4 | `archive-doc.ts`: drop `archiveMtime < journalMtime` from freshness | `archiveMtime === 0 \|\| journalMtime === 0)` | `a stale or missing archive document drops the pointer line` |
| M5 | `report.ts`: `memoryCapKey === "coreChars" ? "coreChars" : "maxMemoryChars"` → `"maxMemoryChars"` | `const capKey = "maxMemoryChars";` | `a coreChars refusal names coreChars as the lever, not maxMemoryChars` |
| M6 | `journal.ts`: v1 fold `renderMemoryDocument(core, coreLimit)` → `limit` | `renderMemoryDocument(core, limit)` | `the v1 fold renders the core view at the core budget while a legacy fold keeps its limit` |
| M7 | `settings.ts`: `SharedSettingsSchema.coreChars` → `coreCharsX` | `coreCharsX` in `lib/shared/settings.js` | `each card's table covers its own host schema exactly once, with copy for every row` |
| M8 | `start.ts`: archive pointer line blanked via `.slice(0, 0)` | `.slice(0, 0)` | `the injected memory is the core view capped at coreChars and adds one archive pointer` |

## Gates (run after restoration and final build)

- `pnpm typecheck` rc=0
- `pnpm build` rc=0, `lib/client.js` 84766 bytes
- `pnpm test` rc=0: tests 952, pass 952, fail 0
- `pnpm boundary:check` rc=0: 134 source file(s), 0 failure(s)
- `pnpm docs:check` rc=0: 137 item(s), 0 failure(s)
- `pnpm check:memory-labels` rc=0: 249/249 compliant
- `pnpm check:skill-style` rc=0: 51 skills, 0 violations

## Commit / pin

- Source commit: the commit that adds this evidence file (Batch AD3).
- Profile pins (desktop/web): updated to the commit and installed with the profile store's pnpm;
  per-file `lib` sha256 parity checked as part of the pin bump.
