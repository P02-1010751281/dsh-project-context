/**
 * The append-only journal — the source of truth: one JSON record per write, folded into a render
 * on read, rotated (archived, never deleted) once it grows past the size limit.
 */
import { type NormalizedMemory } from "./document.js";
import { type LegacyJournalRecord, type MemoryJournalRecord } from "./oplog.js";
/** The append-only memory journal for one project. */
export declare function memoryJournalFile(projectRoot: string): string;
/** One journal record: a legacy whole-document edit, or a v1 batch/snapshot (Batch AD1). */
type MemoryJournalEntry = MemoryJournalRecord;
/** Append one legacy record (`replace` or `append`) with a single durable write. */
export declare function appendMemoryOp(file: string, op: LegacyJournalRecord["op"], text: string): Promise<void>;
/** Append one v1 batch record (one line, one atomic transaction). Callers validate before calling. */
export declare function appendMemoryBatch(file: string, ops: readonly unknown[]): Promise<void>;
/** Append one v1 rotation snapshot record. */
export declare function appendMemorySnapshot(file: string, state: unknown): Promise<void>;
/** Whether a parsed journal contains any v1 record. */
export declare function journalHasV1(entries: readonly MemoryJournalRecord[]): boolean;
/**
 * Parse journal text in file order, tolerating a torn or hand-edited line without losing the rest.
 *
 * A torn or malformed line is still `damaged` (the crash-tolerance contract). A record this build
 * does not understand — an unknown `op` or a v1 record with another `v` — is counted as `unsupported`
 * instead of being silently skipped: skipping a batch would drop facts (AD0 §9.1.5).
 */
export declare function parseJournalEntries(raw: string): {
    entries: MemoryJournalRecord[];
    damaged: number;
    unsupported: number;
};
/**
 * Read the journal in file order, tolerating a torn or hand-edited line without losing the rest.
 * @param file - the journal path.
 * @returns the usable records, how many lines were unusable, and whether the file was unreadable.
 */
export declare function readMemoryJournal(file: string): Promise<{
    entries: MemoryJournalEntry[];
    damaged: number;
    unsupported: number;
    unreadable: boolean;
}>;
/** Apply journal records in order: a replacement supersedes the document, an append extends it. */
export declare function foldMemoryJournal(entries: readonly MemoryJournalEntry[], limit?: number): string;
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
export declare function foldMemoryJournalWithDrop(entries: readonly MemoryJournalEntry[], limit?: number): NormalizedMemory;
/** The result of folding any journal record sequence, legacy or v1. */
export type JournalFoldResult = {
    ok: true;
    text: string;
    dropped: number;
} | {
    ok: false;
    code: "inconsistent" | "unreadable-store" | "unsupported-record";
    message: string;
};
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
export declare function foldJournalRecords(entries: readonly MemoryJournalEntry[], limit?: number, coreLimit?: number): JournalFoldResult;
/** Collapse an oversized journal into one replacement, archiving the previous bytes first. */
export declare function rotateMemoryJournalIfNeeded(projectRoot: string, limit?: number): Promise<void>;
/**
 * Whether a directory entry is one of this module's archived journals.
 *
 * Exported because batch Z4's cleaning channel deletes old archives by exactly this name rule: the
 * rule is the safety property (an archive is a regenerable copy of the journal, a user file next to
 * it is not), so a second copy of the pattern would eventually delete something else.
 */
export declare function isJournalArchiveName(name: string): boolean;
/**
 * The newest archived journal, or `undefined` when the project never rotated.
 *
 * Rotation archives the previous bytes, so when `memory.jsonl` is gone this is the only surviving
 * copy of the document the pass wrote — better evidence than the render the journal had already
 * superseded. Used by the read path as a recovery source.
 */
export declare function newestMemoryArchive(projectRoot: string): Promise<string | undefined>;
/**
 * Synchronous counterpart of {@link newestMemoryArchive}, for prompt assembly (`loadMemorySync`),
 * which dsh calls synchronously and therefore cannot await. Same name rule, same "newest first".
 */
export declare function newestMemoryArchiveSync(projectRoot: string): string | undefined;
export {};
