# Pre-flight: does the memory write path still fit under the new label rule?

**Claim.** With `MEMORY_LABEL_RULE` in the consolidation prompt (`3cb2c75`), the write path itself is
intact — the stored `MEMORY.md` renders back byte-identically, no entry is dropped or truncated at
rest, no reachable model route clips the document pair, and the rule costs 673 prompt characters —
**but the stored memory now sits at exactly `maxMemoryChars` (headroom 0)**, so the first real pass
under the rule will be refused as `lossy-refused` unless its reply is net-negative.

This is the offline half. It proves the code path over the real documents; it does not prove what a
live `/memory update` will do.

## Command

```bash
node .agents/evidence/2026-11-29-label-rule-prepass-fit/probe.mjs   # rc=0
```

The probe imports the **built** `lib/` the host loads, reads `maxMemoryChars` and `maxOutputTokens`
out of both installed profiles (the shared document is bounded by the smaller cap), and never writes
the stored documents.

## Observed output (`2026-11-29T23:37+08:00`, `HEAD = 17e3646`)

```
PASS  both profiles were read and agree on a cap — [{"profile":"desktop","cap":54000,"maxOutputTokens":49152},{"profile":"web","cap":54000,"maxOutputTokens":49152}]
inputs: MEMORY.md 54000 chars, CONTEXT.md 4278 chars, cap 54000

== 1 room ==
  stored 54000 chars, re-rendered 54000 chars, cap 54000, headroom 0
PASS  the stored document is inside the cap — headroom 0
PASS  round trip is byte-identical — yes
PASS  no whole entry dropped by the renderer — sectionDropped 0, droppedItems 0
PASS  no entry truncated by the per-item cap — itemTruncated 0
PASS  negative control: a reply past the cap loses an entry — droppedItems 2
PASS  negative control: the stored document was not touched

== 4 sections ==
  overhead 76 chars; prompt share 0.9
  Project       8838 /   9167 hard (96.4%)  prompt target 8250
  Invariants   22587 /  24265 hard (93.1%)  prompt target 21838
  Pitfalls     17397 /  15637 hard (111.3%)  prompt target 14073
  Index         5111 /   4853 hard (105.3%)  prompt target 4367

== 5 output fit (configured 49152) ==
  non-reasoning          maxTokens  49152  clipped false  hidden memory 0, context 0
  reasoning, cap unknown maxTokens  49152  clipped false  hidden memory 0, context 0
  reasoning, cap 8192    maxTokens   8192  clipped true  hidden memory 47607, context 3229
  reasoning, cap 65536   maxTokens  49152  clipped false  hidden memory 0, context 0
PASS  the 8192-cap route clips (positive control: the probe can see clipping) — reasoning, cap 8192
PASS  no reachable route clips the real document pair

== 6 prompt ==
  label rule is in CONSOLIDATION_PROMPT_RULES: true
  prompt 4886 chars with the rule, 4213 without, delta 673
PASS  the label rule reaches the consolidation prompt
PASS  the label rule costs less than 1000 prompt chars — 673 chars

headroom 0 chars; sections over their hard budget: Pitfalls, Index
RESULT PASS
```

## The document moved while this probe was being written

The first run, minutes earlier, read `MEMORY.md` at 53,997 characters (headroom 3). The
consolidation pass that ends the previous turn wrote at `15:31:19Z`: 231 → 232 entries, +3 characters,
landing the document on the cap exactly. Both readings are the same code path, so the README quotes
only the second one and the probe prints the input lengths on every run so a re-run can tell which
input moved.

## What each number means

- **headroom 0.** The renderer's whole-entry drop only becomes reachable once the document's cap is
  full, and `memoryLoss` sets `refuses: wholeEntriesLost` (`src/project-memory/reply.ts:77`), so tier C
  retries once and then returns `lossy-refused` (`update.ts:405`) with the library bytes unchanged.
  The risk in the next pass is **refusal, not loss**. The negative control (+400 characters on one
  section) shows the drop is real at this headroom: `droppedItems 2`.
- **Pitfalls 111.3% / Index 105.3% of their hard budget.** Section shares are targets, not caps: the
  allocator pools what under-target sections leave, which is why the document can be full while two
  sections are individually over their share. A label rewrite that *shrinks* one of the over-target
  sections is the cheapest way to move the headroom, because the reply has to be net-negative anyway.
- **fit rows.** A route reporting `maxTokens: 8192` clips 47,607 memory characters — the documented
  reason `maxOutputTokens` was raised to 49152, and this probe's positive control. No route without a
  low ceiling (no metadata, or a ceiling ≥ 49152) clips.
- **prompt delta 673.** The label rule costs 673 prompt characters, i.e. input injection per pass, not
  document characters. It is not part of `fitMemoryInput`, which fits only the two documents.

## Residual unknowns (needs the user's pass)

1. Whether a real pass absorbs the label into the opening instead of prepending it. Ten hand-written
   rewrites came out net −4 characters (`f952e61`), which is what makes any headroom survivable; a
   pass that prepends labels would need +2,978 and be refused at this cap.
2. `pnpm check:memory-labels`'s `compliant/total` after the pass — the stored document is 0/232 today
   by construction: every entry predates the rule, and the pass that just ran executed older code
   than `3cb2c75`, so it had no label rule in its prompt at all.
3. Whether `removedSectionEntries` reports the expected noise. It compares normalized text, so a legal
   open-sentence rewrite is counted as a removed entry; judge loss from `pnpm check:memory-labels`, the
   byte round trip and a human diff instead.

## Revision read

`HEAD = 17e3646`; `git diff --exit-code -- lib` empty; the probe reads
`lib/project-memory/{sections,memory-schema,prompt}.js` and `lib/shared/conversation.js`.
