# Agent-skill corpus consolidation — 2026-12-15

Revision read: `c041b8d` (= `origin/main`, tree clean). Scope: the tracked `.agents/skills/` corpus of
dsh-project-context plus the pending `.agents/memory/skill-candidates/` queue. The global `~/.agents/skills`
repository was not touched.

Inventory at start: 56 project skills on disk and tracked (no disk/tracked difference); 3 pending
candidates. Inventory after the round: **51 skills**, all tracked; candidate queue empty.

## 1. Purpose table

| skill | description |
|---|---|
| `cross-harness-interface-shim-registry` | Keep the per-host interface registry (docs/harness/) current when adopting a dsh/pi/codex surface. |
| `dsh-artifact-claim-verification` | Check a delegated report, handoff doc, or memory entry against the repo before acting on it. |
| `dsh-auxiliary-call-request-shape-fix` | Fix a plugin auxiliary model call the gateway rejects (400 thinking.type, 400 MissingSessionID). |
| `dsh-batch-landing-acceptance-audit` | Prove a landed dsh-project-context batch is live after the host restart, with independent criteria. |
| `dsh-batch-residual-closure` | Close a batch's named residuals end to end: pure core, receipt denominator, mutants, commit. |
| `dsh-command-receipt-localization` | Localize a slash-command receipt into the session's language through one receiptLanguage entry. |
| `dsh-command-receipt-render-verify` | Make a command receipt survive the client's one-line card: payload first, newline over 80 columns. |
| `dsh-core-host-boundary-port` | Move host interfaces behind src/host/, or port one more plugin onto the HostContext façade. |
| `dsh-core-mechanism-liveness-verify` | Use when a claim is about what the running dsh host does: read the loaded source, prove it live. |
| `dsh-created-plugin-page-into-client-panel` | Decide ownership, port, or fix a right-sidebar panel in a plugin's client half. |
| `dsh-doc-claim-closure-review` | After correcting doc claims or moving prose, sweep the same error class and prove closure. |
| `dsh-docs-source-semantic-audit` | Sweep every doc for claims that contradict the source instead of fixing the page the user named. |
| `dsh-experimental-plugin-optional-carry` | Carry state from an experimental dsh plugin only some profiles load, by optional runtime lookup instead of an import. |
| `dsh-handoff-auto-trigger-forensics` | Diagnose why a handoff did or did not fire for one session, at session scope, not profile scope. |
| `dsh-handoff-seed-completeness-forensics` | Check whether a handoff seed dropped the last turn, a decision, or an answered question. |
| `dsh-host-build-restart-verify` | Build and verify a plugin change against the host process actually serving the session. |
| `dsh-memory-budget-fit-offline-verify` | Pre-flight the memory write path offline to tell a section-budget refusal from an output clip. |
| `dsh-memory-doc-loss-repair` | Repair MEMORY.md/CONTEXT.md after a lossy /memory update pass, behind a round-trip control. |
| `dsh-memory-entry-id-stamping` | Change or verify Z2 entry-id stamping and prove a partial batch landed on the running host. |
| `dsh-memory-gate-reachability-proof` | Use when adding a conditional on the memory write path: measure the band, then gate on it. |
| `dsh-memory-pass-error-triage` | Triage a `[memory]` line in errors.log: new defect, known residual, or old-instance noise. |
| `dsh-memory-prompt-cost-evidence` | Answer a memory prompt-cost question with read-now measurements, not remembered numbers. |
| `dsh-memory-prompt-rewrite-pass-acceptance` | Land a consolidation-prompt rule change, then accept the live pass it rewrites. |
| `dsh-memory-verb-add` | Add a new slash-command verb to a plugin end to end: state change, receipt, tests, docs, mutation, pin carry. |
| `dsh-nix-desktop-launcher-artifact-verify` | Verify a launcher change against the built store artifact in env -i, not the repo source. |
| `dsh-plugin-change-pin-carry` | Land a src/ change in this repo and carry it to both installed profiles: gates, mutants, commits, push, pin bump. |
| `dsh-plugin-mutation-round` | Run a mutation round: edit src/, prove the mutant reaches lib/, capture the red test. |
| `dsh-plugin-review-fix-batch` | Run a review-driven fix batch: adversarial review, reproduced finding, mutation-checked fix. |
| `dsh-plugin-settings-card-key-wiring` | Add, move, or split a config key across the four plugin settings cards on all four surfaces. |
| `dsh-post-restart-acceptance-probe` | Build a tri-state host-side probe whose PASS/FAIL/UNOBSERVABLE are all reachable. |
| `dsh-profile-github-pin-safety-verify` | Check whether a profile's `github:` dependency pin really installs the commit it names. |
| `dsh-profile-sha-pin-lib-parity-verify` | Repoint a profile pin at a pushed commit and prove installed lib/ parity byte for byte. |
| `dsh-project-context-concurrent-writer-guard` | Stage and commit safely while another session may be editing the same dsh-project-context files. |
| `dsh-project-context-maintenance` | Route a maintenance task on the four plugins to the command, file, or skill that owns it. |
| `dsh-project-context-pre-restart-turn` | Run the last turn before a user-only host restart: pin the criterion, bank offline evidence. |
| `dsh-project-context-release` | Cut and publish a versioned release: version, CHANGELOG, full gate, annotated tag. |
| `dsh-project-memory-cap-guard` | Keep the tracked memory docs under cap; archive an over-cap store verbatim without losing facts. |
| `dsh-readonly-state-core-extension` | Add a state, verdict, or receipt field to a read-only derivation core, or close its residual. |
| `dsh-retrieval-title-recall-measure` | Measure a change to the retrieval catalog titles offline: recall, cost, literal loss. |
| `dsh-runtime-line-delta-audit` | Audit a runtime-line change per API surface the four plugins touch, against the loaded store. |
| `dsh-session-index-adoption-audit` | Audit and repair session-logs/INDEX.md, verifying against the filesystem instead of grep. |
| `dsh-session-log-user-correction-recovery` | Recover a user's earlier corrections from the session logs when memory contradicts them. |
| `dsh-session-store-maintenance` | Inspect, probe, repair, or tidy the local dsh session store (~/.dsh) safely. |
| `dsh-skill-corpus-consolidation` | Consolidate duplicated rules in .agents/skills into single ownership, proving every rule survives. |
| `dsh-structural-batch-spec-round` | Run the diagnosis-to-spec round when several structural defects are reported, before code. |
| `dsh-subagent-codex-model-pin` | Choose and pin the model id for subagent-codex, validated against the live gateway catalog. |
| `dsh-teammate-run-guard` | Delegate to in-process dsh teammates without losing in-flight work or an unrestored mutation. |
| `dsh-version-upgrade-compat-probe` | Pre-flight a runtime-line upgrade with the per-profile peer gate and the API-compat probe. |
| `pi-to-dsh-feature-port` | Port a pi-project-context feature into the dsh plugin under a strict per-task write scope. |
| `pi-upstream-triage-pass` | Triage upstream pi commits before porting: already-in-dsh, pi-only, or port-worthy. |
| `upstream-source-ground-truth-verify` | Verify an external API, field, or formula claim against the upstream source at a stated revision. |

## 2. Merges, deletions and rule survival

Each deleted skill's unique rules were moved into its owner before removal; the survival greps below
were run after the edits.

| # | Removed | Merged into | Rules carried |
|---|---|---|---|
| M1 | `dsh-subagent-codex-model-pin-verify` | `dsh-subagent-codex-model-pin` | `model?: string` optional (omitted inherits `~/.codex/config.toml` default); confirm a routed call via `~/.config/magpie/*.jsonl` (provider/model/status/effort) and the session's latest `request/header`; read-only probes, never `/memory update`; report effort in the smoke table. Dropped stale "model is required" and fixed version/id examples. |
| M2 | `dsh-memory-four-section-migration` | `dsh-memory-doc-loss-repair` (§3–§4b) | loss sites (`fitMemoryInput` `fit-capped-refused`/`read-capped-refused`; `renderMemoryDocument` drop wording), recovery sources (`memory.jsonl`, `memory-backup-*`, `git show <pre-write-commit>:.agents/memory/MEMORY.md`), four-section rebuild (`MEMORY_SECTIONS`, four headings, short entries), API verification and the measured cap-grid `fitMemoryInput.clipped` check. |
| M3 | `dsh-readme-doc-split-loss-proof` | `dsh-doc-claim-closure-review` (new "Loss proof when moving or splitting docs") | removed-line verbatim check, schema-key coverage (README + `docs/settings.md`), fences-even/links checks, `AGENTS.md` `path:line` anchor resolver, `RULES.md` criteria, memory round-trip pointer. |
| M4 | `dsh-declared-type-shim-removal` | `cross-harness-interface-shim-registry` §7 | upstream declared shape pin, `verbatimModuleSyntax` `import {}` hazard and host-free core split, devDependencies-not-peerDependencies, two-sided `positive.ts`/`negative.ts` discriminator, mutation/gate verification, pitfalls (`String.raw` markers, `/tmp` `pnpm peers check` lies, wildcard false positives). |
| M5 | `dsh-memory-overcap-archive-slim` | `dsh-project-memory-cap-guard` "Over-cap store" section | never delete a fact (archive verbatim), measure with the target host's lib, four-file backup not the full store, `sha256sum` 成功 / fish notes, structure fix first, `kept ∪ archived` conservation proof, re-verify on host, user-only `/memory update`, 406-12 `CONTEXT-LEDGER.md`/`MEMORY-ARCHIVE.md` destinations and probe path. |
| C1 | candidate `dsh-skill-reference-split-progressive-disclosure` | `dsh-skill-corpus-consolidation` ("Splitting a long skill body into references/") | `splitSkillReferences` contract, `MAX_SKILL_REFERENCES` (8), `reference-misplaced`, `references/` replaced wholesale, candidate stays single-file, split mutation test. |
| C2 | candidate `dsh-client-panel-blank-body-diagnose` | `dsh-created-plugin-page-into-client-panel` ("Diagnose a blank panel body") | two causes (uninjected namespace read; uncontained render error → abdicated empty cell), registration-time `ctx.inject`, `StateBlock` + error boundary, no-restart client-hmr verification, two mutants. |
| C3 | candidate `dsh-ui-surface-ownership-triage` | `dsh-created-plugin-page-into-client-panel` (Phase 0) | owning-bundle lookup, `RESERVED_PREFIX`/`slotSchema` generator, invalid liveness evidence (404, start time), browser-only placement, merge-cost measurement, three options. |

Candidate files live under gitignored `.agents/memory/skill-candidates/`, so their deletion is invisible
to git; this report is the record.

## 3. Overlap matrix — converted to single ownership

| Rule | Owner | Sites converted this round |
|---|---|---|
| Mutation validity / restore / zero markers | `dsh-plugin-mutation-round` | `dsh-plugin-change-pin-carry` §2, `dsh-batch-residual-closure` §5, `dsh-teammate-run-guard` §11, `cross-harness-interface-shim-registry` §7 |
| Pin bump / lock commit / lib parity | `dsh-profile-sha-pin-lib-parity-verify` | `dsh-plugin-change-pin-carry` §5, `dsh-profile-github-pin-safety-verify` §5; the owner gained `pnpm update dsh-project-context` and cross-profile `lib/client.js` equality |
| Loaded-code criterion | `dsh-host-build-restart-verify` §4 | hot-swap caveat added to the owner and pointed from `batch-landing-acceptance-audit`, `runtime-line-delta-audit`, `post-restart-acceptance-probe`, `project-context-pre-restart-turn`, `memory-budget-fit-offline-verify`, `memory-entry-id-stamping`, `handoff-seed-completeness-forensics`, `auxiliary-call-request-shape-fix`, `profile-sha-pin-lib-parity-verify` |
| Scoped commit | `dsh-project-context-concurrent-writer-guard` §5 | `cross-harness-interface-shim-registry` §6; safety token kept inline at pointing sites per the 2026-10-03 round |
| Dropped-entry repair | `dsh-memory-doc-loss-repair` §3 | `dsh-memory-prompt-rewrite-pass-acceptance` §4 |
| Auxiliary-route false green | `dsh-auxiliary-call-request-shape-fix` §8 | `dsh-post-restart-acceptance-probe` Pitfalls (three bullets replaced by one pointer) |
| Settings-key wiring | `dsh-plugin-settings-card-key-wiring` | `pi-to-dsh-feature-port` §5 (six-edit list replaced by pointer) |

## 4. Stale claims corrected (verified against source at this revision)

- `dsh-project-memory-cap-guard`: per-section budgets are targets, not caps; effective cap is plugin config `maxMemoryChars` (not `MAX_MEMORY_CHARS`); memory edits go through `recordMemoryDocument` inside `withMemoryLock` per RULES 10.2.
- `dsh-memory-budget-fit-offline-verify`: current drop log wording; section budgets are targets.
- `dsh-memory-pass-error-triage`: `extraCodes` carries both `MALFORMED_RESPONSE` and `INVALID_TOOL_ARGUMENTS`.
- `dsh-memory-prompt-rewrite-pass-acceptance`: removed nonexistent `bytesMatchRender true`; readback goes through `loadMemory` + render counts; `recordMemoryDocument` return shape `{written:true} | {written:false; kept}`.
- `dsh-memory-prompt-cost-evidence`: injected `retrievalLineSync` names both readers; reworded the dead-lever sentence.
- `dsh-memory-verb-add` step 12: RULES 3.2 has no baseline count; `docs:check` verifies the 900-line declaration and anchors.
- `dsh-memory-gate-reachability-proof`: effective cap via `livePluginConfig` + `readLiveSettings`, `limits.ts` is defaults/bounds.
- `dsh-memory-entry-id-stamping`: ids are three hex; legacy four-hex read only.
- `dsh-handoff-auto-trigger-forensics`: `MIN_SUMMARIZE` → `MIN_DROP_TOKENS`; dropped `threshold context`; successor kind is `"dsh-project-context"`.
- `dsh-experimental-plugin-optional-carry` §4–§6: Timeline is read through `sessionProjections` (`snapshot(session, ["timeline"])`), not `ctx.get("timeline")`; missing/malformed is silent `[]`, only throws warn; task fields have no `progress`.
- `dsh-core-host-boundary-port`: `src/host/dsh/types.ts` names six host modules (no `agent`).
- `dsh-project-context-concurrent-writer-guard` §4: rebuild `lib/` for any `src/` or `client/` change.
- `dsh-plugin-settings-card-key-wiring`: removed the stale 0.1.7-vs-0.2.x `ui-primitives` prop claim; read the pinned declaration.
- `dsh-command-receipt-render-verify`: command surface is `src/project-context/start.ts`; `index.ts` only publishes and calls start.
- `dsh-command-receipt-localization` §1b: added `/session-log`, `/context`, `/autolearn`, `/memory` verbs and `reconcile.ts`/`retrieval.ts` owners.
- `pnpm test` composition corrected in `dsh-plugin-mutation-round`, `dsh-batch-residual-closure`, `dsh-command-receipt-localization`.
- `dsh-post-restart-acceptance-probe` step 5 reads only the highest-version log per session dir.
- `dsh-plugin-settings-card-key-wiring`, `dsh-retrieval-title-recall-measure` (dropped drifting line anchor), `upstream-source-ground-truth-verify` (`qualityLimit(contextWindow, autoCompactTokenLimit?)`), `dsh-session-log-user-correction-recovery` (removed pending-candidate status text), `dsh-created-plugin-page-into-client-panel` (`register.tsx`).
- `dsh-host-build-restart-verify` §4: host start time is a cheap exclusion; hot-swap evidence (`.agents/evidence/2026-11-11-z8d-live-module-version/README.md`) makes the resident-module comparison (`Debugger.getScriptSource` vs `git show <commit>:lib/…`) decisive.

## 5. Rule survival evidence (post-edit greps)

| searched string | present in |
|---|---|
| `model?: string` | `dsh-subagent-codex-model-pin` |
| `~/.config/magpie/*.jsonl` | `dsh-subagent-codex-model-pin` |
| `fit-capped-refused` | `dsh-memory-doc-loss-repair` |
| `memory-backup` | `dsh-memory-doc-loss-repair` |
| `not found verbatim` | `dsh-doc-claim-closure-review` |
| `verbatimModuleSyntax` | `cross-harness-interface-shim-registry` |
| `positive.ts` / `negative.ts` | `cross-harness-interface-shim-registry` |
| `kept ∪ archived` | `dsh-project-memory-cap-guard` |
| `CONTEXT-LEDGER` / `MEMORY-ARCHIVE` | `dsh-project-memory-cap-guard` |
| `MAX_SKILL_REFERENCES` / `reference-misplaced` | `dsh-skill-corpus-consolidation` |
| `RESERVED_PREFIX` / `slotSchema` | `dsh-created-plugin-page-into-client-panel` |
| `cannot get property` / `StateBlock` / `error boundary` | `dsh-created-plugin-page-into-client-panel` |

## 6. Gates and limits

- Gates: `pnpm check:skill-style` rc 0 (51 skills, 0 violations); `pnpm docs:check` rc 0; `pnpm check:memory-labels` rc 0. Only `.agents/skills/**` and gitignored candidates changed — no `src/`, `client/`, `lib/`, so no rebuild or host restart applies.
- Not covered: the separate `~/.agents/skills` repository (third-party + global skills, has pre-existing uncommitted changes); frozen `docs/changelog/`, `docs/archive/`, `docs/research/`, `docs/batch-*` and `.agents/memory/session-logs/` may still name removed skills by design; the scoped-commit safety token remains inline in several skills on purpose; the four-section skill deletion is irreversible from git history alone but its content is in `dsh-memory-doc-loss-repair`.
