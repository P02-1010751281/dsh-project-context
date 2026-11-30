---
name: dsh-retrieval-title-recall-measure
description: "Measure a change to the retrieval catalog titles offline: recall, cost, literal loss."
derived_from: autolearn
evidence: ["session-fea6ab75-af60-4b9e-bd8a-0bebba60aa67", "session-ff484c75-3dbb-44e4-ad68-b66248cec027"]
---

## When to use

Measure a change to the retrieval catalog titles offline: recall, cost, literal loss.
- Measure a proposed change to dsh-project-context's memory retrieval catalog titles (the `id·标题` line) offline against a frozen MEMORY.md snapshot: recall at k=5/10, real character cost against the profile maxMemoryChars, and literal-loss proof, before letting a consolidation prompt or sidecar change land.

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

# Measuring a retrieval-title change (catalog `id·标题` line)

Use when someone proposes changing how the memory retrieval catalog derives titles — a new label style (`主题·结论`, What–Do, authored nouns), a ranking-weight tweak, or a title sidecar — or when you must report recall and cost numbers for such a proposal. The output is a measurement, not a code change: recall at k=5/10 on a fixed query set, net characters against the real cap, and a literal-loss check.

## 1. Freeze the snapshot first
- Copy the current `.agents/memory/MEMORY.md` into `.agents/evidence/<date>-<slug>/entries.tsv` (section, entry id, body per row) and read every variant from that file.
- Reason: the consolidation pass rewrites `MEMORY.md` on its own (observed 214 live entries vs a 234-entry snapshot mid-experiment). Variants measured on drifting input are not comparable.
- Run the control group (current derivation) only when the snapshot matches the on-disk document; otherwise print `skipped` in the output and say so, do not silently compare different corpora.

## 2. Run probes against built `lib/`
- `pnpm build`, then import from `lib/**` (`retrievalTitle`, `searchMemory`, `renderMemoryDocument`, the section-budget helpers), never from `src/`.
- Reuse the existing probe in `.agents/evidence/2026-11-29-authored-titles/probe.mjs` and the title/cap sweep in `2026-11-29-catalog-prompt-refresh/`; both read the snapshot and print per-query hit tables. Write probe code that fails loudly (each negative control reachable, `await`ed) — see the `26b` pitfall pattern.

## 3. Baseline the derived titles
Record: median/mean length of derived titles, share of titles that hit the cap, share that do not end at sentence punctuation (truncation fragments), and the character length of the source first sentences. In this repo the derived titles were median 80 (equal to the cap), mean 74.5, 232/234 ending mid-sentence, with bodies 116–177 characters — a useful starting picture, but re-measure, do not copy.

## 4. Variants worth measuring (cheap falsification order)
1. Model-authored labels for all entries, written blind to the query set; use two different models and note whether different label sets score equally (⇒ the gain is vocabulary, not ranking).
2. Ranking-weight sweep on the title field (1/2/3/4) to show saturation (saturated at 2 here).
3. Rarest-token-derived titles from the body — expect failure on CJK (bigrams invent non-words); measure to prove it rather than assert it.
4. Label-first (insert a label sentence before the body) — measure the character cost, it is the disqualifier.
5. What–Do shape plus a title-length cap sweep (12–24) to find where recall goes flat.
6. Absorb the label into the existing first sentence (no new sentence): this is the only shape that can stay net-neutral.

## 5. Cost is characters in the real document, not in the label
- Read `maxMemoryChars` from the target profile's `cordis.patch.yml`; the library default is not the installed cap.
- Measure the catalog line cost at each cap (cap 80 ≈ 18.6K chars, cap 40 ≈ 10.4K here) and the whole-document character count after the change, then subtract it from the profile cap.
- Inserting labels without absorbing them cost +2.8K–3.0K and pushed the document past the 54,000 cap ⇒ only absorption is admissible. Report the numbers per variant, and label hand-written variants as an upper bound ("this is doable"), not as an observed pass.

## 6. Loss and round-trip gates for any variant that rewrites entry bodies
- Zero lost backtick literals and numbers: use the `missing-literals-between` comparator, and re-read the prose-compression diff by hand — the machine check cannot see wording loss (prose compression can drop meaning while keeping every token).
- Byte-identical round trip through the plugin's own `renderMemoryDocument` (second argument is `(sections, cap: number)`, not an options object).

## 7. Only change what the read path reads
- `searchMemory` (`src/project-memory/retrieval.ts:297`) calls `catalogStateSync`, then re-parses `MEMORY.md` and re-derives every title from the entry body (`retrievalTitle(body)`, `retrieval.ts:139`) on each query. Editing `index.json` alone changes nothing; a sidecar must add a title-metadata read path to `searchMemory` before any prompt change can matter.
- `RETRIEVAL_LINE_MAX_CHARS` (200) and `RETRIEVAL_FIND_LIMIT` (5) shape the injected line and `/memory find`; re-read them before quoting a budget.

## 8. Report honestly
- Queries whose keywords appear nowhere in the entry body cannot be fixed by any title scheme — list them as entry-wording gaps, separate from the title verdict.
- Store `probe.mjs`, `finding.md` and `measurements.txt` under `.agents/evidence/<date>-<slug>/`, commit them, and state which numbers are snapshot-bound (they decay the moment the consolidation pass rewrites `MEMORY.md`).
