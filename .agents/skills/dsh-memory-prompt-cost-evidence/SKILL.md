---
name: dsh-memory-prompt-cost-evidence
description: "Answer a memory prompt-cost question with read-now measurements, not remembered numbers."
derived_from: autolearn
evidence: ["session-ff484c75-3dbb-44e4-ad68-b66248cec027", "session-770eecd7-2581-4122-bd69-a27500a3ee66"]
---

## When to use

Answer a memory prompt-cost question with read-now measurements, not remembered numbers.
- Answer a dsh-project-context memory prompt-cost question (raise maxMemoryChars, inject the retrieval catalog/index into the prompt, pointerize a section, or a cited token saving) with read-now measurements instead of remembered numbers: render the real injection from built lib/, run a control-gated probe over title caps plus a fixed known-answer list, and report both costs while separating content gaps from ranking gaps.

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

# Memory prompt cost evidence (dsh-project-context)

Use when the decision hinges on what memory costs **per turn** — raising `maxMemoryChars`, moving
`Pitfalls`/`Project`/`Index` between inline and pointer, injecting the retrieval catalog, or when a
prior "saves N characters" claim is being repeated. Never answer such a question from a remembered
figure; every number below is re-measured on the store and machine in front of you.

## 1. Read the two cost surfaces before proposing anything

```
wc -m .agents/memory/MEMORY.md .agents/memory/CONTEXT.md     # characters, not bytes
sed -n '1,80p'  src/project-memory/memory-schema.ts          # MEMORY_SECTIONS shares, memorySectionBudgets, overhead
sed -n '145,190p' src/project-memory/injection.ts            # MEMORY_INJECTION / CONTEXT_INJECTION keep+pointers
sed -n '40,60p'  src/project-memory/retrieval.ts             # RETRIEVAL_LINE_MAX_CHARS, RETRIEVAL_FIND_LIMIT
```

Two distinct costs, never add them together and call it "memory size":

- **inline segments** (`keep:` list) cost their full characters on every turn;
- **pointer segments** cost one line each, independent of document size — the keep/pointer split is
  a hard-coded table, not a reaction to size, and an over-cap stored document is hard-clipped at
  read time rather than being degraded into pointers. Say which of the three mechanisms you mean
  (static pointer / write-time item drop / read-time line clip) before quoting a consequence.

Compute per-section budgets by calling `memorySectionBudgets(cap)` and
`memorySchemaOverheadChars()` from the built `lib/`, not by hand-applying the shares.

## 2. Probe, in `.agents/evidence/<YYYY-MM-DD>-<topic>/`

Files `probe.mjs` + `measurements.txt` + `finding.md`; import only from `lib/` after `pnpm build`,
and drive the real `.agents/memory` documents.

**Injection side** — render the memory block the provider would inject for the real document and
report `[...text].length` plus the per-section used/budget/percent table. That total is the per-turn
cost; a cap raise multiplies it through the shares, so say that explicitly when a raise is proposed.

**Catalog side** — from `sectionsFromMarkdown` + `retrievalTitle`, build `id·title` rows joined by
`；` for each title cap (e.g. 40 / 60 / 80) with the soft-boundary rule off and on, and print: line
characters, title sum, count of titles changed vs the whole-title baseline, and how many titles are
shorter than ~12 code points. Compare each line against the inline-segment characters it would
replace — that ratio, not the catalog size alone, decides the recommendation.

**Recall side** — a fixed question list with the expected entry id, ranked through the shipped
`searchMemory`; report answer-in-top-5 / top-N per case. A question whose expected entry does not
exist in the document is a **content gap** (fix the document), not a ranking gap; say so per case.

## 3. Controls, or the numbers are worthless

Every probe prints and enforces at least: the replay reproduces the shipped top-5 on **every** case;
an absent word matches no entry; catalog count equals the parsed entry count; a verbatim sentence
ranks its own entry first; and each variant (cap / soft boundary / keep list) actually changed output
where it is supposed to. Await async checks before the summary, and exercise each failing path so a
broken probe returns non-zero — a probe that cannot fail is not evidence.

## 4. Stale on-disk artifacts are not findings

`index.json` can carry titles from an older build because the running host rebuilt it with the `lib/`
it loaded at startup. Compare its samples and short-title count with the current `retrievalTitle`
output and report a mismatch as **restart-gated**, not as a code defect.

## 5. Report and land

One table of both costs, one explicit recommendation, and one line stating which earlier figures you
re-measured (savings claims have flipped once the title rule changed). When proposing pointerization,
name a reader the model actually has — `read .agents/memory/MEMORY.md` / `index.json`. The injected
`retrievalLineSync` line names both readers (`/memory find` for the user, direct reads for the
model); never name only a user-only command.

Then: a named test per changed title/split rule in `test/retrieval-index.test.mjs`, `pnpm test`,
`pnpm build`, `git add` only the files you touched, `docs(evidence): …` commit, push, and check
`HEAD` against `origin/main` with a clean tree.
