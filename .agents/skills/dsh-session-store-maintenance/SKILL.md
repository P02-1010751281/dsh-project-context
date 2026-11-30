---
name: dsh-session-store-maintenance
description: "Inspect, probe, repair, or tidy the local dsh session store (~/.dsh) safely."
---

## When to use

Inspect, probe, repair, or tidy the local dsh session store (~/.dsh) safely.
- Inspect, probe, repair, and tidy the local dsh session store (~/.dsh) safely while working on the dsh-project-context plugins.

Use when a task requires looking at, probing, repairing, or cleaning up dsh sessions on this machine while working on the project-context plugins.

## Ground rules
- Read-only inspection of `~/.dsh` is acceptable. Never send messages into the user's real sessions unless they explicitly approve a rescue.
- Do not restart the user's serving host; propose it instead. Plugin code changes load only at the next start. Ask which host is serving rather than assuming: the desktop GUI port is **ephemeral** (the host binds `--port 0`, so `19387` is never bound), so find the process instead — `pgrep -af 'dsh-desktop-host/lib/index\.js'`, then `ss -ltnp | grep "pid=$pid"`; the web profile defaults to `3080`.
- Create throwaway probe sessions only under `/tmp`, and archive them afterwards.
- A second agent session may be working in this repo concurrently, so use the scoped commit: stage only this task's paths and never `git add -A` — the full rule (the exact add, `git commit -F <msg> -- <paths>`, and the `git diff --cached` check) lives in `dsh-project-context-concurrent-writer-guard` step 5.

## Probe the running server (read-only)
- There is **no** `/tmp/rpc.sh` in this repo and `/tmp` does not survive a reboot: check with `ls -l /tmp/rpc.sh` before using it, and recreate it (or use the Cordis Inspect read-only queries plus the harness's own tools) instead of assuming a helper exists. Port: for desktop, resolve the host pid first (`pgrep -af 'dsh-desktop-host/lib/index\.js'`) and take a port from `ss -ltnp | grep "pid=$pid"` — `19387` is dead, the GUI port is ephemeral; for web it is `3080` unless overridden.
- Argument shapes differ per method and **cannot be read off the store statically** (2026-11-26: no `_request`-shaped method input exists in the checkout; the `_request` occurrences in the gateway tests are event-callback parameters). The live method table is the authority — read it from the running host (Cordis Inspect) or accept the shape the server's own error names, because a wrong envelope is rejected before the method runs. Record the shape you confirmed and the port you confirmed it on; do not carry either across a restart.
- Confirm a session is loadable with `session/page`; expect HTTP 200.
- Caution: probing `session/create` makes the server load the sessions it touches and grows RSS; a restart releases it.

## Read a session log
- Path: `~/.dsh/sessions/<encoded-cwd>/<session-id>/session.v4.jsonl.zstd` (current) with legacy `session.v3.jsonl.zstd` and `session.jsonl.zstd` (v0) still on disk in older directories. Do **not** glob only `session.v3` — v4 outnumbers v3 in this store and a v3-only glob silently misses the majority. Pick the newest with `ls "$d"/session.v*.jsonl.zstd 2>/dev/null | sort -V | tail -1`.
- Decompress with `zstdcat <file>` and parse the JSONL events.
- v0 logs are migrated in memory and usually open fine; only v0 logs carrying an old subagent descriptor are refused (history unreadable, raw file left on disk). Disk format alone is not the discriminator.
- Layout: a zstd-framed JSONL with the checksum flag on (XXH64), decoded frame by frame — but **do not assume one frame per append**. Measured 2026-11-26: a 9.3 MB v4 log holding 33,037 events had exactly **2** frames (`zstd -l <file>`), so frames are large and few; `zstd -l` is the way to count them, not a magic-byte grep on the compressed bytes.

## Workspace grouping
- Sidebar grouping comes from workspace membership in `~/.dsh/storages/workspace.json` (`tables.workspaces` is a dict keyed by workspace id, each value `{path,title,sessionIds:[...]}`), not from session cwd; archived ids live in the registry-global archive set `global.archivedSessionIds`.
- A session joins a workspace at creation: `session/create` with `workspaceId` (mutually exclusive with `cwd`) takes the cwd from the workspace record and attaches the session. `workspace/insertSessionBefore` cannot move an unaccounted session in.
- Attach an existing session by idempotent adopt: `session/create {"sessionId":"<id>","workspaceId":"<ws>"}`.
- Adopt is refused for subagent children (error `session/agent-busy`; read those via `session/page`/`session/follow` with the `{kind:"subagent",parentSessionId,childSessionId,mode}` address) and for legacy sessions whose v0 log carries an old subagent descriptor.
- Hide a session (no delete-session RPC exists): `workspace/archiveSession {"args":{"request":{"sessionId":"..."}}}` adds it to the archive set the sidebar filters out.

## Repair a log the harness refuses to load
Symptom: a session becomes unloadable (`gateway/internal`) because its log contains an event type outside the harness's known set and not marked `ignorable: true`. Plugins must not append custom session event types at all; write project-side files instead. **This skill owns that invariant** and the `Session.append` / `ignorable` mechanism below; the other skills point here instead of restating it.
1. Confirm the server currently holds no writer on that file (the failing load is what makes patching safe).
2. Back the file up (e.g. `/tmp/session-repair-backup/`).
3. Locate the offending frame: split the file on zstd frame boundaries and find the small standalone frame that holds the bad event, typically the last append batch.
4. Recompress only that frame with `"ignorable": true` added to the event envelope, keeping all preceding bytes byte-identical and the frame's checksum flag unchanged.
5. Verify with `session/page` → HTTP 200.

## Session-log constraint (regression guard)
- A downstream plugin cannot set `ignorable` when appending: `Session.append(type, data, opts)` only accepts `sourceEventSeqs`/`surfaceOp`, and the schema allows only the literal `true`.
- After any change touching session events, scan `src/**/*.ts` to confirm nothing appends a session event or declares a custom event type, then run `pnpm typecheck` and `pnpm test`.
