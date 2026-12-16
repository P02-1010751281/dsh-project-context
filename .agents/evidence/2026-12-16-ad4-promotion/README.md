# Batch AD4 acceptance evidence (2026-12-16)

Scope: Batch AD4 of `docs/batch-ad-memory-mechanism-spec.md` — the core/archive rules in the
consolidation prompt, the `promote`/`demote` operations (tool shape, materialization, write path),
and the receipt's promoted/demoted counts.

## Delivered

- Prompt: `CORE_ARCHIVE_RULE` (what stays in the per-turn core, what belongs in the archive, demote
  as the cap-relief move instead of retiring a still-true entry, promote only for an unconditional
  rule); `archiveDigestRule` / `archiveDigestBlock` lists archived entries by section, id and title
  (cap 100 lines / 6000 characters, omitted count named) and is injected as `<archive-index>` in the
  v1 operation-log pass. `consolidate.ts` passes the full archive baseline into materialization.
- Tool: `RECORD_MEMORY_OPS_TOOL` declares six op arrays (`promote`/`demote` added) and requires
  `tier` on every `add`; `draftsFromOpsToolArgs` parses both; `MemoryOpDraft` gained promote/demote.
- Materialization: `materializeDraftOps({core, archive, taken}, drafts)` returns `sections`,
  `archiveSections`, `archiveBaseIds`, retired/removed/added; a demoted entry counts as leaving the
  core view so the regression report and lost-entry repair do not call it a dropped fact.
- Write path: `opsFromDocument` takes the desired archive view plus the archive baseline:
  archived-in-core → promote, core-in-archive → demote, changed archive body → replace, new archive
  entry → add with `tier:"archive"`, pass-seen archive entry absent → retire (archive entries the
  pass never saw are left alone). `recordMemoryDocument` forwards both and returns
  `promoted`/`demoted`; `consolidate.ts` → `update.ts` carry `archiveSections`/`archiveBaseIds`.
  `replyIsSemanticallyEmpty` treats an op batch whose archive is non-empty as non-empty even when the
  core is empty, so an archive-only add or a full demotion lands.
- Receipt: `ConsolidateReport.promoted` / `.demoted` (landed writes only); `memoryUpdateReply` reports
  both in the head counts and adds one line each in zh and en; zero values are omitted.
- Named tests: `test/memory-promotion.test.mjs` 10 cases; `test/memory-oplog.test.mjs` schema test
  updated to the six arrays.

## Mutation round

Source snapshot `/tmp/src-ad4` with `sha256sum` manifest `/tmp/src-ad4.sha256` (134 files). Each
mutant was applied to `src/` only, built with `pnpm build`, confirmed in `lib/` by its marker, run
against `node --test test/memory-promotion.test.mjs`, then restored from the hash-verified copy.
Every mutant compiled (build rc=0) and the final `sha256sum --quiet -c` passed; the final rebuild
rc=0.

| # | Mutant (src) | Red test |
|---|---|---|
| M1 | `ops-tool.ts`: required list drops promote/demote | `the operation-log tool declares promote and demote, and add names its tier` |
| M2 | `ops-tool.ts`: promote id uppercased | `the operation-log tool declares promote and demote, and add names its tier`, `a promote and a demote land as tier moves in the journal, not as retires` |
| M3 | `oplog.ts`: archive baseline entries materialized as core | `materialization moves entries between the two views and reports what left the core`, `a promote and a demote land as tier moves in the journal, not as retires` |
| M4 | `record.ts`: write path drops `{archive, archiveBase}` | `a promote and a demote land as tier moves in the journal, not as retires`, `an entry added straight to the archive stays out of MEMORY.md and in the archive view`, `an archive-only add lands on a store whose core view is empty` |
| M5 | `prompt.ts`: archive digest lists one line over its cap | `the archive digest is bounded and names how many entries it left out` |
| M6 | `report.ts`: demoted head count condition inverted | `the update receipt reports promoted and demoted counts in both languages and omits zeros` |
| M7 | `update.ts`: promoted count + 1 | `a promote and a demote land as tier moves in the journal, not as retires` |
| M8 | `oplog.ts`: demoted entry stays live so not counted in `removed` | `materialization moves entries between the two views and reports what left the core`, `a promote and a demote land as tier moves in the journal, not as retires` |
| M9 | `oplog.ts`: archiveBase guard inverted | `an archived entry can be retired by id and is not re-added`, `the write diff never retires an archive entry the pass was not shown` |
| M10 | `reply.ts`: semantic-empty bypass for an archive-holding op reply disabled (`&& false`) | `an archive-only add lands on a store whose core view is empty` |

## Gates (after restoration and final build)

- `pnpm typecheck` rc=0
- `pnpm build` rc=0, `lib/client.js` 84766 bytes
- `pnpm test` rc=0: tests 962, pass 962, fail 0
- `pnpm boundary:check` rc=0: 134 source file(s), 0 failure(s)
- `pnpm docs:check` rc=0: 137 item(s), 0 failure(s)
- `pnpm check:memory-labels` rc=0: 251/251 compliant
- `pnpm check:skill-style` rc=0: 51 skills, 0 violations

## Known residual

- The tier moves land through the core+archive diff; a tier C / truncation retry replaces the tool
  reply with a whole-document text reply and falls back to the core-only write path (no archive
  diff), so a demote made only in the discarded first attempt is not recorded.
- The basis-key guard covers the core document; a concurrent archive-side edit after the prompt is
  not part of it, so the write path keeps the `archiveBase` guard (retire only entries the pass saw).
