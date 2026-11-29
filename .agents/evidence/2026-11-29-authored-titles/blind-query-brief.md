Write a held-out query set for a retrieval experiment.

Read exactly one file: `/tmp/authored-input.tsv` (234 lines of `<id>\t<body>`, the entries of a project memory document). Do not read any other file in the repository — the experiment is void if the queries are written with knowledge of existing tests, evidence or queries.

Produce 10 lines, each `<query>\t<id>`:

- `<query>`: a short Chinese phrase (at most 12 characters) that a person would type to find one specific fact; phrase it the way a user asks, not by copying a run of words out of the entry;
- `<id>`: the entry id whose body answers that query;
- the 10 entries must be ten different ones, spread over the four sections (`## Project`, `## Invariants`, `## Pitfalls`, `## Index`), not all from one;
- no query may be about the memory system itself being searched (no "find"/"search"/"索引" questions).

Print only the 10 lines. No commentary, no fence.
