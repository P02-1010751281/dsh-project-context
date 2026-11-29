You are reviewing a design decision in a code repository. Work read-only: do not modify, create or delete any file under the repository. You may read files and run read-only commands (git show, node on the probe script, wc, grep).

## Repo

`/mnt/Data/Projects/dsh-project-context` — a dsh plugin package with four plugins:
- `src/project-context` — session archive: writes `.agents/memory/session-logs/<id>/session.jsonl` (canonical event log), an optional rendered `session.md`, `INDEX.md`, and per-session `meta.json`.
- `src/project-memory` — the project's durable memory: `.agents/memory/memory.jsonl` (journal, authoritative) → `MEMORY.md` (derived render), plus `index.json` (a derived catalog of entries) and a retrieval command `/memory find`.
- `src/project-autolearn`, `src/project-handoff`.
HEAD is `42537a9`, working tree clean. Docs: `docs/architecture.md`, `docs/behavior.md`, `RULES.md`, `AGENTS.md`.

## What was just landed (commit `b14b86c`), and why it matters

Until now every archived session got a `session.md`: a pretty-printed rendering of every event (~7.0 MB average, 2x the size of the canonical `session.jsonl`). It was written on every `agent idle` / `agent disposed`. It has now been switched to on-demand:

- automatic archive writes only `session.jsonl` + `INDEX.md` (`writeSessionArtifacts(session, { markdown: false })`, `src/project-context/session-log.ts`);
- the index line was decoupled from the render branch (it used to be written inside it);
- `/context find` session corpus now projects `session.jsonl` (one line per string value of an event, line numbers = JSONL lines) instead of reading the newest ~20 `session.md` (`src/project-context/search-source.ts`);
- the handoff seed's archive pointer now names `session.jsonl` (`src/project-handoff/perform.ts`);
- `readSessionIndex().file` now resolves to `session.jsonl` (`src/project-context/session-index.ts`);
- renders remain available on demand: `/session-log write`, `/session-log import`.

Disk now: 31 stale `session.md` files / 222 MB (mean 7.0 MB) and 230 `session.jsonl` / 779 MB. New sessions add no render.

## The experiment (measured, reproducible)

`.agents/evidence/2026-11-29-hard-title-schema/` contains `finding.md`, `measurements.txt` and `probe.mjs`; `node .agents/evidence/2026-11-29-hard-title-schema/probe.mjs` reproduces the numbers below.

The question: memory entries currently have no title slot. The document is a fixed four-section Markdown (`## Project`, `## Invariants`, `## Pitfalls`, `## Index`), one `- ` bullet per entry, ending with `（<3-hex id>）`. A "title" today is derived at read time by `retrievalTitle` (`src/project-memory/retrieval.ts`): first sentence of the body, truncated. `/memory find` prints up to 5 lines using it. The derived catalog `index.json` stores `{id, section, title, chars}` and is rebuilt from `MEMORY.md`; only `/memory find` reads it today (it is not injected into the prompt).

Measured (234 entries, document 53,910 chars, cap `maxMemoryChars` = 54,000, headroom 90):

| route | document chars | catalog line chars |
|---|---|---|
| today: derived title, cap 80 | 53,910 | 18,609 |
| derived title, cap 40 | 53,910 | 10,402 |
| hard title in the document | 59,095 (+5,185) | 6,120 |
| hard title in a sidecar | 53,910 | 6,120 |

Migration quality with a mechanical rule (reuse an existing `label：` prefix else take a short clause): 229/234 entries rewritten, mean title 21.2 chars, no duplicates, but 24 titles shorter than 8 chars. Recall over 11 queries: derived 8/11 top-5, hard 8/11 top-5 (10/11 top-10); no query moved into the top 5; one query (`超限归档瘦身` → entry `bb6`) misses because the answer entry's vocabulary does not contain the query word at all (a content gap, not a ranking gap).

## Open decisions (what I need from you)

**Q1. The 31 stale renders (222 MB).** Delete them? Keep? Keep a window (e.g. newest 30)? Consider: nothing reads `session.md` any more; it is human-facing only; renders can be regenerated from `session.jsonl` on demand. Consider also whether "regenerable on demand" is actually true in practice (is the renderer cheap and faithful? see `renderSessionMarkdown` in `src/project-context/session-log.ts`).

**Q2. Hard titles.** Three routes:
(a) do nothing (keep derived titles);
(b) sidecar titles: the consolidation pass emits a title per entry alongside `record_memory`, persist it, rebuild the catalog from journal + titles;
(c) put the title in the document: requires raising `maxMemoryChars` to >=60K or cutting ~5.1K of content.

Relevant invariants if (b): entry identity is `sha256` of the body (a title must not enter the hash, or renaming resets retirement clocks); the catalog is currently a pure derivation of the document; the journal `memory.jsonl` is authoritative and the document is derived.

Also relevant context: the catalog was built to be *optionally* injected into the prompt later (its injection line already names two readers). If the catalog were injected with cap 40 + a soft sentence boundary it would cost ~9.9K chars per turn versus the `## Pitfalls` section inline at ~17.0K. Today it is not injected.

## What to deliver

A decision memo, <= 1200 words:
1. Q1 verdict + the reasoning that carries it.
2. Q2 verdict (a/b/c, or a different framing if the question is wrong), the cheapest design if (b), and which invariants it changes.
3. For each verdict: the specific facts you verified yourself in the repo (file:line), not from this brief.
4. What evidence would falsify your recommendation, and the single smallest next step.

Be willing to say the framing is wrong. Do not restate this brief back to me.
