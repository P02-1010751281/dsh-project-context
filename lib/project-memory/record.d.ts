/**
 * One write: adopt an external edit of `MEMORY.md` into the journal history, append this pass's
 * render, rotate if needed, then rebuild the render. The append always lands before the render.
 * The one-time legacy `.omp` import lives here too — it is a write, and putting it in the read
 * path would make the two modules import each other.
 */
import { readMemoryJournal } from "./journal.js";
import { type MemoryOp } from "./oplog.js";
import { type MemorySections } from "./sections.js";
/**
 * True when what is on disk now is a different, non-empty document than the one this pass read, so
 * publishing the reply would overwrite a newer edit. Exported because the pre-publish check is
 * otherwise only reachable through a race.
 */
export declare function nextRenderSupersedes(renderKey: string, nowKey: string, publishKey: string): boolean;
/**
 * What one write of the memory document did: published the reply, or kept newer stored bytes.
 * `promoted`/`demoted` (Batch AD4) count the tier moves the operation-log batch actually carried; they
 * are absent on the legacy whole-document path, which has no tiers to move.
 */
export type MemoryWriteResult = {
    written: true;
    promoted?: number;
    demoted?: number;
} | {
    written: false;
    kept: string;
    refused?: string;
};
/**
 * Fold an edit made outside the plugin (a hand edit, or an older build's render) into the journal so
 * its bytes enter the journal's history instead of being overwritten by the next pass. A render that
 * merely equals the fold is our own output, and one that is older and differs is a torn write window
 * (the journal is already ahead), so neither is adopted. Returns whether anything was adopted.
 *
 * Callers hold the memory lock. `preRead` lets the write path hand over what it already read.
 * Exported because the borrowed-key path is otherwise only reachable through a race or a whole pass.
 * @param projectRoot - the project root.
 * @param limit - the legacy character cap; the project's `maxMemoryChars`.
 * @param preRead - the journal this caller already read, and the key it already took from the render.
 * @param coreLimit - the v1 core view's character budget (`coreChars`); a v1 journal compares its
 * core render under this cap instead of `limit`.
 * @returns whether an external edit was recorded in the journal.
 */
export declare function adoptExternalEdit(projectRoot: string, limit?: number, preRead?: {
    journal?: Awaited<ReturnType<typeof readMemoryJournal>>;
    renderKey?: string;
}, coreLimit?: number): Promise<boolean>;
/**
 * Record one consolidated document: keep a pre-journal project's current memory as the journal's
 * base, append the new replacement, collapse the journal when it grew too large and render
 * `MEMORY.md`. Callers hold the memory lock and have already backed up the current render.
 *
 * `options.basisKey` is the memory this pass's reply was built from. When the stored document no
 * longer matches it, the reply is not published: whatever landed meanwhile is the newer
 * information, and the next pass consolidates from it. Omitting the option keeps the previous
 * behaviour byte for byte — which is what the legacy import and the existing suites rely on.
 * @param projectRoot - the project root.
 * @param text - the new memory document.
 * @param limit - the legacy character cap; the project's `maxMemoryChars`.
 * @param options - `basisKey` opts into the stale-reply refusal; `coreChars` is the v1 core render
 * budget (Batch AD3) used by every operation-log write; `archive` is the desired archive view (Batch
 * AD4) the operation batch materialized, so the diff emits promote/demote/archive-add instead of
 * treating a demoted entry as retired; `archiveBasis` is that view as the pass read it, so a concurrent
 * archive write refuses the reply instead of being reverted to the text the pass was shown.
 * @returns whether the reply was published, and the bytes that stayed effective when it was not.
 */
export declare function recordMemoryDocument(projectRoot: string, text: string, limit?: number, options?: {
    basisKey?: string;
    opLog?: boolean;
    coreChars?: number;
    archive?: MemorySections;
    archiveBase?: ReadonlySet<string>;
    archiveBasis?: string;
}): Promise<MemoryWriteResult>;
/**
 * Record one operation batch (the tool-shape write path). The add ids were minted by the caller
 * against the state it read; a collision is refused by name (`invalid-entry`), never re-minted, so
 * replay keeps the id the batch recorded (AD0 ruling 2).
 */
export declare function recordMemoryOps(projectRoot: string, ops: readonly MemoryOp[], limit?: number, options?: {
    basisKey?: string;
    coreChars?: number;
}): Promise<MemoryWriteResult>;
/**
 * Import a legacy `.omp` memory document into the journal, once, on first use.
 *
 * pi does this inside its migration; here it lives with the memory store because it must hold the
 * same lock and re-check the same facts: without them a stale legacy file would land next to an
 * existing journal, be read as an "external edit" (the render is missing or older) and then be
 * adopted over the consolidated memory. Poison is decoded before it is stored, like the read path.
 * @param projectRoot - the project root.
 * @param limit - the character cap; the project's `maxMemoryChars`.
 * @returns true when a legacy document was imported.
 */
export declare function importLegacyMemory(projectRoot: string, limit?: number): Promise<boolean>;
