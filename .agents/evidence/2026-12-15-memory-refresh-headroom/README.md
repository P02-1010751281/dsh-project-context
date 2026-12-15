# Memory refresh headroom — 2026-12-15

The automatic consolidation pass was refusing before the model call
(`errors.log` 2026-12-15T10:32Z and 11:14Z): the 49152-token output budget
could not hold both stored documents (244 memory chars + 14 context chars would
have been hidden). Root cause: `MEMORY.md` at 62,540 chars (cap 64,000) left no
room for the reasoning reserve in `fitMemoryInput`.

Fix: refresh the stale rc1/rc2 dev-line entries and two dead skill pointers in
`MEMORY.md` through the plugin write path (`recordMemoryDocument` under
`withMemoryLock`, after `backupMemoryBeforeWrite`), with a byte-identical
renderer round-trip control. `b98` (rc1 fixture migration history) was dropped
because it is superseded history; the details remain in `CHANGELOG.md`,
`.agents/evidence/2026-12-13-dsh-030rc1-api-compat/README.md` and git.

Result: `MEMORY.md` 62,540 -> 61,825 chars (-715); `fitMemoryInput` with
`{reasoning:true}` at ceiling 49152 now returns `clipped:false`,
`memoryHiddenChars:0`, `contextHiddenChars:0`, `maxTokens:48933`.
`loadMemory` readback: byte-identical, `truncated:false`, `damaged:0`;
`check-memory-labels`: 245/245 compliant.

The automatic pass (desktop `consolidateTurns: 1`) still needs the host idle
event; `/memory update` remains the user-side immediate lever.
