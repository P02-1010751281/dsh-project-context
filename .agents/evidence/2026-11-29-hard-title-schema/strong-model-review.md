Review target: **HEAD `42537a9`**, against the two proposed decisions. **Delete verified redundant renders; keep derived memory titles for now (a).** The cleanup recommendation stands, but the claim that automatic rendering has stopped needs one correction.

**Q1 — Delete the redundant renders, without a “newest 30” retention window.**

These files provide display convenience without preserving additional event content. `markdownSection` serializes each complete event as indented JSON; `renderSessionMarkdown` concatenates those sections without model calls or summarization ([session-log.ts:79](/mnt/Data/Projects/dsh-project-context/src/project-context/session-log.ts:79)). This is a formatting transform, so retaining a window has no clear benefit unless people frequently open those particular files.

I checked the actual copies. During this review, the archive contained **32 renders totaling 232,568,036 bytes**, alongside 231 canonical logs. All 32 renders were **byte-identical to regeneration from their corresponding JSONL**. Independently parsing the regenerated event blocks recovered all 43,610 events unchanged. Parsing took about 0.65 seconds and rendering 1.71 seconds cumulatively, excluding disk writes. The largest checked input was 12.3 MB and rendered in about 134 ms. Regeneration is practical on this machine.

The user path also exists: `/session-log write` renders the current session; for an older session, `/session-log import <path/to/session.jsonl>` repairs a missing render because `importSessionJsonl` treats a present JSONL with missing Markdown as incomplete ([start.ts:347](/mnt/Data/Projects/dsh-project-context/src/project-context/start.ts:347), [import.ts:48](/mnt/Data/Projects/dsh-project-context/src/project-context/import.ts:48)). Import also writes the index and canonical file, so it is more than a render-only operation.

Two qualifications affect cleanup:

- **Important finding:** `session/disposed` still calls `queueSessionArtifacts(session, { markdown: true })` ([start.ts:204](/mnt/Data/Projects/dsh-project-context/src/project-context/start.ts:204)); the built `lib/` agrees. The new automatic-render test exercises only `agent/disposed` ([top-level-gate.test.mjs:473](/mnt/Data/Projects/dsh-project-context/test/top-level-gate.test.mjs:473)). The on-demand policy is therefore incompletely implemented.
- “Nothing reads Markdown” needs narrowing. Search consumes JSONL through `readSearchCorpus` ([search-source.ts:152](/mnt/Data/Projects/dsh-project-context/src/project-context/search-source.ts:152)), but `activityMs` still includes Markdown’s mtime ([session-state-source.ts:24](/mnt/Data/Projects/dsh-project-context/src/project-context/session-state-source.ts:24)). Four checked renders were the newest activity artifact; deleting them can change reported recency.

**Falsifier:** a render containing edits or events absent from its canonical log, or measured human usage showing regeneration is disruptive. The checked copies contained no such differences.

**Smallest next step:** correct the `session/disposed` flag and extend the existing no-render test to that lifecycle event. Then delete copies that still pass the equality check at cleanup time. No retention mechanism is needed.

**Q2 — Choose (a); separate retrieval quality from possible future prompt compression.**

The current experiment does not justify another persisted field. I reproduced the supplied probe: unchanged top-five coverage, with two misses improving only to positions seven and six. I independently checked the replay against shipped `searchMemory` on all 11 queries; the top-five results agreed. The absent-word control and catalog-count check also passed.

The experiment’s limitation matters: **all 234 candidate titles are body prefixes**. It tests shortening and changed ranking weights, not model-authored semantic titles that introduce useful vocabulary. Its result supports postponement, rather than proving explicit titles can never help.

I also confirmed that `bb6` shares **zero tokenizer terms** with `超限归档瘦身`. For this lexical search, a prefix title cannot bridge that mismatch. A targeted synonym or clearer entry wording addresses that case more directly than making every entry acquire a title.

Three implementation facts carry the recommendation:

- `searchMemory` checks catalog validity, then reparses `MEMORY.md` and derives titles again. **Changing only `index.json` would not change search ranking or displayed titles** ([retrieval.ts:297](/mnt/Data/Projects/dsh-project-context/src/project-memory/retrieval.ts:297)).
- `projectMemoryInjection` injects a catalog **pointer**, while `MEMORY_INJECTION` keeps Invariants and Pitfalls inline ([start.ts:63](/mnt/Data/Projects/dsh-project-context/src/project-memory/start.ts:63), [injection.ts:154](/mnt/Data/Projects/dsh-project-context/src/project-memory/injection.ts:154)). Smaller catalog rows therefore produce no present per-turn saving.
- `catalogFromDocument` derives rows solely from the document ([retrieval.ts:158](/mnt/Data/Projects/dsh-project-context/src/project-memory/retrieval.ts:158)). Route (b) changes that dependency contract.

I reproduced the 40-character catalog line at 10,402 characters and measured Pitfalls entries at 17,125 characters. Replacing inline Pitfalls with a directory may eventually save prompt space, but it also makes facts dependent on a subsequent read. Neither character counts nor `/memory find` recall demonstrate that the model will reliably perform that read. Test that behavior before paying for title persistence.

Reject (c): adding 5,185 characters spends scarce document capacity without a demonstrated task benefit.

If later evidence warrants (b), the cheapest **durable** design is title metadata in the existing journal, with `index.json` remaining a disposable projection. Keep the current body strings; attach a title map to the same accepted replacement record, associate titles with surviving normalized bodies, and fall back to derived titles when absent. Update replay, rotation, catalog freshness and search together. Today `parseJournalEntries` discards everything except `op` and `text`, and rotation emits only folded text ([journal.ts:68](/mnt/Data/Projects/dsh-project-context/src/project-memory/journal.ts:68), [journal.ts:132](/mnt/Data/Projects/dsh-project-context/src/project-memory/journal.ts:132)).

That changes the catalog from **document-only derivation** to **document plus journal metadata**, while preserving journal authority and document capacity. Keep titles outside identity computation. Also, identity is subtler than “hash of body”: `tidFor` hashes normalized bodies when minting IDs, but `stampEntryIds` preserves existing IDs ([retirement.ts:87](/mnt/Data/Projects/dsh-project-context/src/project-memory/retirement.ts:87), [retirement.ts:106](/mnt/Data/Projects/dsh-project-context/src/project-memory/retirement.ts:106)). Title-only changes must preserve IDs and retirement clocks.

**Falsifier:** a fixed, broader query set showing meaningful top-five or human selection gains from authored titles, or a model task trial showing reliable body retrieval and lower total cost.

**Smallest next step:** evaluate authored titles on the three current misses in an in-memory comparison, without persistence changes.

All probes exited 0; final Git status was clean. No files were changed. Host activation, regeneration write latency and model retrieval behavior were not tested.
