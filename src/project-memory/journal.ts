/**
 * The append-only journal — the source of truth: one JSON record per write, folded into a render
 * on read, rotated (archived, never deleted) once it grows past the size limit.
 */

import { randomUUID } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { mkdir, copyFile, open, readFile, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { MAX_MEMORY_CHARS, memoryDir, writeAtomic } from "../shared/project-state.js";
import { MEMORY_BACKUP_MIN_AGE_MS } from "./backup.js";
import { type NormalizedMemory, normalizeMemoryWithDrop } from "./document.js";
import {
	type BatchJournalRecord,
	type LegacyJournalRecord,
	type MemoryJournalRecord,
	type SnapshotJournalRecord,
	foldOpLog,
	sectionsFromState,
	snapshotStateOf,
} from "./oplog.js";
import { renderMemoryDocument } from "./sections.js";

/** The append-only memory journal for one project. */
export function memoryJournalFile(projectRoot: string): string {
	return path.join(memoryDir(projectRoot), "memory.jsonl");
}

// ---------------------------------------------------------------------------
// Cross-process write lock
// ---------------------------------------------------------------------------

/** Collapse the journal once it grows past this; the previous file is archived, never deleted. */
const MEMORY_JOURNAL_ROTATE_BYTES = 512 * 1024;

/** Archived journals kept as evidence; the same age floor as backups protects the newest. */
const MEMORY_JOURNAL_ARCHIVES_KEPT = 5;

/** One journal record: a legacy whole-document edit, or a v1 batch/snapshot (Batch AD1). */
type MemoryJournalEntry = MemoryJournalRecord;

/** Append one JSON record line with torn-tail repair and an fsync; the file is append-only by construction. */
async function appendJournalLine(file: string, record: unknown): Promise<void> {
	await mkdir(path.dirname(file), { recursive: true });
	const entry = `${JSON.stringify(record)}\n`;
	// A crash or a full disk can leave a torn last line; terminate it first, or the new record
	// would be glued onto it and parsed as damage instead of being recorded.
	let torn = false;
	try {
		const info = await stat(file);
		if (info.size > 0) {
			const reader = await open(file, "r");
			try {
				const tail = Buffer.alloc(1);
				await reader.read(tail, 0, 1, info.size - 1);
				torn = tail[0] !== 0x0a;
			} finally {
				await reader.close();
			}
		}
	} catch {
		// No file yet (or it vanished): there is no torn tail to repair.
	}
	const handle = await open(file, "a", 0o600);
	try {
		await handle.write(torn ? `\n${entry}` : entry);
		// Flush before reporting the append as durable. A torn tail is repaired by the next append, but
		// a record lost in the page cache simply disappears — and the read path cannot tell "never
		// written" from "not yet flushed", so it reports `damaged: 0` over a document that lost a write.
		// Appends happen once per consolidation, not once per turn, so this is not a hot path.
		await handle.sync();
	} finally {
		await handle.close();
	}
}

/** Append one legacy record (`replace` or `append`) with a single durable write. */
export async function appendMemoryOp(file: string, op: LegacyJournalRecord["op"], text: string): Promise<void> {
	await appendJournalLine(file, { ts: new Date().toISOString(), op, text });
}

/** Append one v1 batch record (one line, one atomic transaction). Callers validate before calling. */
export async function appendMemoryBatch(file: string, ops: readonly unknown[]): Promise<void> {
	await appendJournalLine(file, { ts: new Date().toISOString(), op: "batch", v: 1, ops });
}

/** Append one v1 rotation snapshot record. */
export async function appendMemorySnapshot(file: string, state: unknown): Promise<void> {
	await appendJournalLine(file, { ts: new Date().toISOString(), op: "snapshot", v: 1, state });
}

/** Whether one parsed record is a v1 record (batch or snapshot). */
function isV1Record(record: MemoryJournalRecord): record is BatchJournalRecord | SnapshotJournalRecord {
	return record.op === "batch" || record.op === "snapshot";
}

/** Whether a parsed journal contains any v1 record. */
export function journalHasV1(entries: readonly MemoryJournalRecord[]): boolean {
	return entries.some(isV1Record);
}

/**
 * Parse journal text in file order, tolerating a torn or hand-edited line without losing the rest.
 *
 * A torn or malformed line is still `damaged` (the crash-tolerance contract). A record this build
 * does not understand — an unknown `op` or a v1 record with another `v` — is counted as `unsupported`
 * instead of being silently skipped: skipping a batch would drop facts (AD0 §9.1.5).
 */
export function parseJournalEntries(raw: string): { entries: MemoryJournalRecord[]; damaged: number; unsupported: number } {
	const entries: MemoryJournalRecord[] = [];
	let damaged = 0;
	let unsupported = 0;
	for (const line of raw.split("\n")) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		let parsed: unknown;
		try {
			parsed = JSON.parse(trimmed);
		} catch {
			damaged += 1; // A partially written last line from a crash is skipped, not fatal.
			continue;
		}
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			damaged += 1;
			continue;
		}
		const record = parsed as Record<string, unknown>;
		const ts = typeof record.ts === "string" ? record.ts : undefined;
		if (record.op === "replace" || record.op === "append") {
			if (typeof record.text !== "string") {
				damaged += 1;
			} else {
				entries.push({ ts, op: record.op, text: record.text } as LegacyJournalRecord);
			}
		} else if (record.op === "batch") {
			if (record.v !== 1) unsupported += 1;
			else if (!Array.isArray(record.ops)) damaged += 1;
			else entries.push({ ts, op: "batch", v: 1, ops: record.ops } as BatchJournalRecord);
		} else if (record.op === "snapshot") {
			if (record.v !== 1) unsupported += 1;
			else if (typeof record.state !== "object" || record.state === null || Array.isArray(record.state)) damaged += 1;
			else entries.push({ ts, op: "snapshot", v: 1, state: record.state } as SnapshotJournalRecord);
		} else if (typeof record.op === "string") {
			unsupported += 1;
		} else {
			damaged += 1;
		}
	}
	return { entries, damaged, unsupported };
}

/**
 * Read the journal in file order, tolerating a torn or hand-edited line without losing the rest.
 * @param file - the journal path.
 * @returns the usable records, how many lines were unusable, and whether the file was unreadable.
 */
export async function readMemoryJournal(file: string): Promise<{ entries: MemoryJournalEntry[]; damaged: number; unsupported: number; unreadable: boolean }> {
	let raw: string;
	try {
		raw = await readFile(file, "utf8");
	} catch (error) {
		if ((error as { code?: string }).code === "ENOENT") return { entries: [], damaged: 0, unsupported: 0, unreadable: false };
		return { entries: [], damaged: 0, unsupported: 0, unreadable: true };
	}
	return { ...parseJournalEntries(raw), unreadable: false };
}

/** Apply journal records in order: a replacement supersedes the document, an append extends it. */
export function foldMemoryJournal(entries: readonly MemoryJournalEntry[], limit: number = MAX_MEMORY_CHARS): string {
	const folded = foldJournalRecords(entries, limit);
	return folded.ok ? folded.text : "";
}

/**
 * `foldMemoryJournal`, plus what this fold's own cap cut.
 *
 * The fold is where the read cap is applied to a journal-backed document, and a stored document can
 * exceed it (a hand edit, or a `maxMemoryChars` lowered below what an earlier pass wrote). The read
 * path has to report the characters the model was not shown, and only this normalizer knows how much
 * of the *normalized* document the cap removed — a length difference taken against the raw records
 * would fold normalization's own edits into the cap's count.
 * @param entries - the journal records, in file order.
 * @param limit - the character cap; the project's `maxMemoryChars`.
 * @returns the rendered document plus the characters this call's cap dropped (0 when it fit).
 */
export function foldMemoryJournalWithDrop(entries: readonly MemoryJournalEntry[], limit: number = MAX_MEMORY_CHARS): NormalizedMemory {
	const folded = foldJournalRecords(entries, limit);
	return folded.ok ? { text: folded.text, dropped: folded.dropped } : { text: "", dropped: 0 };
}

/** The result of folding any journal record sequence, legacy or v1. */
export type JournalFoldResult =
	| { ok: true; text: string; dropped: number }
	| { ok: false; code: "inconsistent" | "unreadable-store" | "unsupported-record"; message: string };

/**
 * Fold a journal into its rendered core document (AD0 §9.3).
 *
 * A legacy-only journal keeps the old byte-for-byte fold. Once a v1 record exists, the whole sequence
 * goes through `foldOpLog` (a legacy `replace` there sets only the core view) and the core view is
 * rendered through the section renderer; what the read cap hides is reported as `dropped`, computed
 * against the uncapped render of the same state.
 *
 * `coreLimit` is the Batch AD3 core-view budget (`coreChars`): a v1 fold renders its core view under
 * it, while a legacy-only journal keeps `limit` (`maxMemoryChars`) as its read compatibility cap.
 */
export function foldJournalRecords(entries: readonly MemoryJournalEntry[], limit: number = MAX_MEMORY_CHARS, coreLimit: number = limit): JournalFoldResult {
	if (!journalHasV1(entries)) {
		let document = "";
		for (const entry of entries) {
			if (entry.op !== "replace" && entry.op !== "append") continue;
			const text = entry.text.trim();
			if (!text) continue;
			document = entry.op === "replace" ? text : document ? `${document}\n\n${text}` : text;
		}
		const folded = document ? normalizeMemoryWithDrop(document, limit) : { text: "", dropped: 0 };
		return { ok: true, text: folded.text, dropped: folded.dropped };
	}
	const folded = foldOpLog(entries);
	if (!folded.ok) return { ok: false, code: folded.code, message: folded.message };
	const core = sectionsFromState(folded.state, "core");
	const capped = renderMemoryDocument(core, coreLimit);
	const lossy = capped.sectionDropped > 0 || capped.droppedItems > 0 || capped.itemTruncated > 0;
	const full = lossy ? renderMemoryDocument(core, Number.MAX_SAFE_INTEGER) : undefined;
	const dropped = full === undefined ? 0 : Math.max(0, full.text.length - capped.text.length);
	return { ok: true, text: capped.text, dropped };
}

/** Collapse an oversized journal into one replacement, archiving the previous bytes first. */
export async function rotateMemoryJournalIfNeeded(projectRoot: string, limit: number = MAX_MEMORY_CHARS): Promise<void> {
	const file = memoryJournalFile(projectRoot);
	let size: number;
	try {
		size = (await stat(file)).size;
	} catch {
		return;
	}
	if (size <= MEMORY_JOURNAL_ROTATE_BYTES) return;
	const state = await readMemoryJournal(file);
	if (state.unreadable || state.unsupported > 0 || state.entries.length === 0) return;
	let record: string;
	if (journalHasV1(state.entries)) {
		// AD0 §9.5: rotation carries the whole state (entries, aliases, tombstones) so the archive view
		// and identities survive the collapse; a plain `replace` would drop them.
		const folded = foldOpLog(state.entries);
		if (!folded.ok) return;
		record = `${JSON.stringify({ ts: new Date().toISOString(), op: "snapshot", v: 1, state: snapshotStateOf(folded.state) })}\n`;
	} else {
		const folded = foldMemoryJournal(state.entries, limit);
		if (!folded) return;
		record = `${JSON.stringify({ ts: new Date().toISOString(), op: "replace", text: folded })}\n`;
	}
	const stamp = new Date().toISOString().replace(/[:.]/g, "-");
	const archive = path.join(memoryDir(projectRoot), `memory-log-${stamp}-${randomUUID().slice(0, 8)}.jsonl`);
	// The `.tmp` suffix keeps an orphaned rotation file inside the reclamation rules.
	const collapsed = path.join(memoryDir(projectRoot), `memory.jsonl.${Date.now()}.${randomUUID()}.tmp`);
	try {
		// Prepare the replacement first: a failure here leaves the journal exactly as it was.
		await writeAtomic(collapsed, record);
	} catch {
		return;
	}
	try {
		// **Copy, do not rename.** The journal has to be valid at every instant: renaming it away first
		// opened a window in which `memory.jsonl` did not exist, and a crash inside it left the pass's
		// document only in the archive while the read path fell back to the *pre-pass* `MEMORY.md`
		// render and reported a healthy document. The rename below is atomic, so a crash before it
		// leaves the full journal in place. A duplicate archive (crash after the copy) is pruned; a
		// missing journal is not recoverable on its own.
		await copyFile(file, archive);
	} catch {
		await rm(collapsed, { force: true }).catch(() => undefined);
		return;
	}
	try {
		await rename(collapsed, file);
	} catch {
		// `rename` is atomic: on failure the original journal is untouched.
		await rm(collapsed, { force: true }).catch(() => undefined);
		return;
	}
	await pruneMemoryJournalArchives(projectRoot);
}

/** Archived journals are generated names only; anything else in the directory is none of our business. */
const JOURNAL_ARCHIVE_NAME = /^memory-log-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[0-9a-f]{8}\.jsonl$/;

/**
 * Whether a directory entry is one of this module's archived journals.
 *
 * Exported because batch Z4's cleaning channel deletes old archives by exactly this name rule: the
 * rule is the safety property (an archive is a regenerable copy of the journal, a user file next to
 * it is not), so a second copy of the pattern would eventually delete something else.
 */
export function isJournalArchiveName(name: string): boolean {
	return JOURNAL_ARCHIVE_NAME.test(name);
}

/** Archived journals, newest first. Unreadable entries are skipped, never guessed about. */
async function listMemoryArchives(projectRoot: string): Promise<Array<{ file: string; mtime: number }>> {
	const found: Array<{ file: string; mtime: number }> = [];
	try {
		const directory = memoryDir(projectRoot);
		for (const entry of await readdir(directory, { withFileTypes: true })) {
			if (!entry.isFile() || !isJournalArchiveName(entry.name)) continue;
			const file = path.join(directory, entry.name);
			try {
				found.push({ file, mtime: (await stat(file)).mtimeMs });
			} catch {
				// An unreadable archive must never be deleted on a guess.
			}
		}
	} catch {
		return [];
	}
	found.sort((left, right) => (right.mtime - left.mtime) || right.file.localeCompare(left.file));
	return found;
}

/**
 * The newest archived journal, or `undefined` when the project never rotated.
 *
 * Rotation archives the previous bytes, so when `memory.jsonl` is gone this is the only surviving
 * copy of the document the pass wrote — better evidence than the render the journal had already
 * superseded. Used by the read path as a recovery source.
 */
export async function newestMemoryArchive(projectRoot: string): Promise<string | undefined> {
	return (await listMemoryArchives(projectRoot))[0]?.file;
}

/**
 * Synchronous counterpart of {@link newestMemoryArchive}, for prompt assembly (`loadMemorySync`),
 * which dsh calls synchronously and therefore cannot await. Same name rule, same "newest first".
 */
export function newestMemoryArchiveSync(projectRoot: string): string | undefined {
	let best: { file: string; mtime: number } | undefined;
	try {
		const directory = memoryDir(projectRoot);
		for (const entry of readdirSync(directory, { withFileTypes: true })) {
			if (!entry.isFile() || !isJournalArchiveName(entry.name)) continue;
			const file = path.join(directory, entry.name);
			let mtime: number;
			try {
				mtime = statSync(file).mtimeMs;
			} catch {
				continue;
			}
			if (!best || mtime > best.mtime || (mtime === best.mtime && file > best.file)) best = { file, mtime };
		}
	} catch {
		return undefined;
	}
	return best?.file;
}

/** Keep the newest archived journals; anything younger than an hour is never pruned. */
async function pruneMemoryJournalArchives(projectRoot: string): Promise<void> {
	const pruneBefore = Date.now() - MEMORY_BACKUP_MIN_AGE_MS;
	for (const stale of (await listMemoryArchives(projectRoot)).slice(MEMORY_JOURNAL_ARCHIVES_KEPT)) {
		if (stale.mtime > pruneBefore) continue;
		try {
			await rm(stale.file, { force: true });
		} catch {
			// One unremovable archive must not stop the others.
		}
	}
}
