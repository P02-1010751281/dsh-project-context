---
name: dsh-memory-overcap-archive-slim
description: "Slim an over-cap memory store on a remote host by archiving verbatim instead of deleting."
derived_from: autolearn
evidence: ["session-0c0e4741-6c27-4de0-8aca-f372c85e3b09", "session-5a39dd07-19f4-4af3-8239-cd2d01df4393"]
---

## When to use

Slim an over-cap memory store on a remote host by archiving verbatim instead of deleting.
- Slim an over-cap .agents/memory store on a remote dsh host (e.g.
- 406-12) by archiving history verbatim instead of deleting it: measure the fold with the lib that host actually runs, fix the document structure first, prove kept-union-archived conservation with a byte-identical round trip, then re-verify on the host and hand /memory update to the user.

<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->

# When to use

A project's tracked `.agents/memory` on a remote dsh host has grown past the plugin caps, so the consolidation pass refuses to run (`errors.log`: `the consolidation pass was not run: … would have been hidden from the model`) and every later section (`## Pitfalls`, `## Index`) is invisible to the model. Use this to make the documents fit again by **archiving history verbatim**, prove nothing was lost, and verify with the plugin build installed on that host.

Related but different: repairing literals lost by a lossy `/memory update` pass, and migrating a document into the four-section schema. This procedure is the over-cap deadlock plus verbatim archiving plus remote-host verification.

## Non-negotiables

- Never delete a fact to make room: move it verbatim into an archive file or ledger that lives in the same working tree as the document it came from.
- Measure with the lib the target host actually loads, never with this checkout and never with a rewritten prompt.
- Keep a rollback backup until the user has run `/memory update` on that host and accepted the result.
- `/memory update` is user-only. Do not edit the user's project outside `.agents/memory/` (and the new archive file) without their consent.
- Every number below came from one run; re-measure, never reuse.

## Steps

### 1. Measure (read-only)

Run `.agents/evidence/2026-11-29-metacrypto-memory-slim/probe.mjs` from this repo — `node probe.mjs <project-root> [maxMemoryChars]`. It imports the plugin from `~/.dsh/profiles/desktop/node_modules/dsh-project-context/lib` (`project-memory/load.js`, `project-memory/injection.js`) so the numbers describe the code the host is running. Record: file chars, `loadMemory`'s `cappedDroppedChars` and surviving `headings`, injected memory/context chars, `fitMemoryInput.clipped`.

Also read `errors.log` for the refusal line, `memory.jsonl`'s last entry time, and whether `entries.json` exists. The two caps are independent: `maxMemoryChars` (fold) and `MAX_CONTEXT_CHARS` (32000, hard-coded head-slice) — both must reach 0 hidden chars.

### 2. Plan destinations before touching bytes

Decide which entries stay (current rules only) and which move: a new `MEMORY-ARCHIVE.md` with themed sections for historical invariants, and an append under a dated marker section in an existing `CONTEXT-LEDGER.md` for the context history. Write `plan.md` + `measurements.txt` under `.agents/evidence/<date>-<slug>/` in this repo, with step 0.5 = fix the document structure.

### 3. Back up on the target host (targeted, small)

```
ssh 406-12 'bash -lc "B=/tmp/<slug>-before-<date>; mkdir -p $B; cp -a <root>/.agents/memory/. $B/; cd $B && sha256sum MEMORY.md CONTEXT.md CONTEXT-LEDGER.md memory.jsonl > MANIFEST.sha256"'
```

A full-directory copy of such a tree can be ~1.6G and gets aborted — copy the four files, not the store.

### 4. Fix the document structure first

`sectionsFromMarkdown` (`src/project-memory/sections.ts`) only parses a pure four-`##`-section document whose body is `- ` bullets. A preamble blockquote or a prose paragraph makes the whole document opaque (`undefined`), and no budget or round trip can help until it parses. Move the blockquote into `## Index`, convert prose paragraphs into `- ` entries. Write per section anchor; never splice by line number, and verify the heading count is 4 afterwards.

### 5. Move, don't delete

Append each historical item verbatim as one `- ` bullet to the archive file / ledger under a heading that names the source and date. Group by theme when the archive is large.

### 6. Prove conservation locally, before upload

- `kept ∪ archived` equals the original item set: item-for-item, no duplicates, each archived item present verbatim in the archive, each kept item verbatim in the new document.
- Round-trip through the plugin's own renderer (`sectionsFromMarkdown` → `renderMemoryDocument` from the built `lib/`): byte-identical output, `sectionDropped`, `droppedItems` and `itemTruncated` all 0.
- Same round trip for `CONTEXT.md`.

### 7. Re-verify on the target host with its own lib

Re-run the probe there. Pass criteria: `parses true`, `roundtripIdentical true`, `cappedDroppedChars 0`, `overReadCap 0`, `fit.clipped false`, `source` points at the rendered document, injected headings include **both** `Invariants` and `Pitfalls`, and injected memory/context sizes sit well under the caps. Record the numbers in `measurements.txt`; commit the evidence here as `docs(evidence): …`.

### 8. Clean up

Remove `/tmp` scratch on both machines (copies, verification output, mutation scripts). Keep the rollback directory until acceptance is done.

### 9. Hand off (user-only)

Tell the user to run `/memory update` on that host. Expected `errors.log` lines, which are how the plugin notices an external rewrite and are not a failure: `adopted an externally edited MEMORY.md into the memory journal` and `memory regression: N … entry(ies) are no longer present`. The new archive file is not in the plugin's ignore list — ask whether it should be committed in that project's git.

## Judgement notes

- A green local suite proves nothing about the remote: the host pins its own build, so read `~/.dsh/profiles/desktop/package.json`'s pin and probe with the lib it resolves.
- That host's shell is fish — wrap remote commands in `bash -lc`, and with its Chinese locale `sha256sum -c` prints 成功 on success, so judge by `sha256sum --quiet -c <manifest>; echo $?`.
- The archive is a second document that must itself parse and round-trip; a 300K-char archive of `- ` bullets under `##` headings does.
- Do not predict the fit: the same document measured 215,717 and 216,506 chars hours apart because a memory pass ran underneath — re-read before and after your write.
