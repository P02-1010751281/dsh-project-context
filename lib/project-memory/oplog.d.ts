/**
 * The memory operation log (Batch AD1): the frozen AD0 model behind `memory.jsonl`.
 *
 * A v1 journal record is a `batch` — one atomic transaction of add/replace/merge/retire/promote/demote
 * operations — or a `snapshot` written by rotation. Legacy whole-document `replace`/`append` records
 * stay readable and, once v1 exists, only ever replace the core view.
 *
 * The fold here is pure and deterministic: the store, not the render, is the authority. Every write
 * validates on a copy and applies whole-or-nothing; a refused batch changes neither the journal nor a
 * view. This module owns the vocabulary (types, rejection codes, fold, apply), while `journal.ts`
 * owns the file and `record.ts` the lock/backup/publish ordering.
 */
import { type MemoryRender, type MemorySections } from "./sections.js";
/** One of the four memory sections. */
export type SectionKey = keyof MemorySections;
/** Which view an entry belongs to. `core` is rendered to MEMORY.md in AD1; `archive` is stored only. */
export type MemoryTier = "core" | "archive";
/** One journal operation; `add` carries the id the writer minted (AD0 ruling 2). */
export type MemoryOp = {
    op: "add";
    id: string;
    section: SectionKey;
    text: string;
    tier?: MemoryTier;
} | {
    op: "replace";
    id: string;
    text: string;
} | {
    op: "merge";
    ids: string[];
    text: string;
} | {
    op: "retire";
    id: string;
    reason: string;
} | {
    op: "promote";
    id: string;
} | {
    op: "demote";
    id: string;
};
/**
 * What a reply may ask for: `add` has no id yet; the code mints it when the batch is materialized.
 * Batch AD4 adds the tier moves to the reply shape, because the prompt now shows the archive view's
 * ids (digest) and the per-turn core budget needs a way to shed entries without retiring them.
 */
export type MemoryOpDraft = {
    op: "add";
    section: SectionKey;
    text: string;
    tier?: MemoryTier;
} | {
    op: "replace";
    id: string;
    text: string;
} | {
    op: "merge";
    ids: string[];
    text: string;
} | {
    op: "retire";
    id: string;
    reason: string;
} | {
    op: "promote";
    id: string;
} | {
    op: "demote";
    id: string;
};
/** Tombstones derived from `retire` operations: the id, the day and the title the fact left with. */
export type OpLogTombstone = {
    id: string;
    date: string;
    title: string;
    reason: string;
};
/** One live entry in the fold: section, tier and body (without the trailing id or bullet prefix). */
export type OpLogEntry = {
    id: string;
    section: SectionKey;
    tier: MemoryTier;
    text: string;
};
/** The folded state of one journal. Views are derived from `entries`; aliases and tombstones are facts. */
export type OpLogState = {
    entries: OpLogEntry[];
    aliases: Map<string, string>;
    tombstones: OpLogTombstone[];
};
/** A legacy whole-document record (the pre-AD1 journal format). */
export type LegacyJournalRecord = {
    ts?: string;
    op: "replace" | "append";
    text: string;
};
/** A v1 batch: one line, one atomic transaction. */
export type BatchJournalRecord = {
    ts?: string;
    op: "batch";
    v: 1;
    ops: unknown[];
};
/** The serialized state a rotation snapshot carries. */
export type SnapshotState = {
    entries: Array<{
        id: string;
        section: SectionKey;
        tier: MemoryTier;
        text: string;
    }>;
    aliases: Record<string, string>;
    tombstones: OpLogTombstone[];
};
/** A v1 rotation snapshot. */
export type SnapshotJournalRecord = {
    ts?: string;
    op: "snapshot";
    v: 1;
    state: unknown;
};
/** Any parsed journal record, old or v1. */
export type MemoryJournalRecord = LegacyJournalRecord | BatchJournalRecord | SnapshotJournalRecord;
/** How many operations one batch may carry (AD0 §9.2). */
export declare const MAX_OPS_PER_BATCH = 256;
/** The longest retirement reason a batch may carry (AD0 §9.2). */
export declare const MAX_RETIRE_REASON_CHARS = 80;
/** The rejection vocabulary shared by receipts and `errors.log` (AD0 §9.4.4, §9.1.5). */
export type OpRejectionCode = "unknown-section" | "unknown-id" | "ambiguous-id" | "invalid-entry" | "invalid-tier-transition" | "empty-batch" | "batch-too-large" | "lossy-refused" | "stale-batch" | "unsupported-record";
/** One refused operation (or batch-level refusal when `index` is -1). */
export type OpError = {
    code: OpRejectionCode;
    index: number;
    message: string;
};
export type OpApplyResult = {
    ok: true;
    state: OpLogState;
} | {
    ok: false;
    error: OpError;
};
export type BatchCheck = {
    ok: true;
    state: OpLogState;
    render: MemoryRender;
} | {
    ok: false;
    error: OpError;
};
export type FoldOpLogOutcome = {
    ok: true;
    state: OpLogState;
} | {
    ok: false;
    code: "inconsistent" | "unreadable-store" | "unsupported-record";
    message: string;
};
/** A fresh, empty fold state. */
export declare function emptyOpLogState(): OpLogState;
/** Every id that already belongs to the store: live views, alias keys/values and tombstones. */
export declare function usedIds(state: OpLogState): Set<string>;
/**
 * Resolve an id through an alias table; an alias cycle resolves to nothing.
 *
 * One owner for every id reference (AD0 ruling: `/memory find` and `/memory show` resolve through
 * `aliases` before looking a live entry up), shared by the write path and the read path so they
 * cannot disagree about what an alias means.
 */
export declare function resolveAliasId(aliases: ReadonlyMap<string, string>, id: string): string | undefined;
/**
 * Apply one batch atomically to a copy of `state`.
 *
 * Batch-level rules come first (non-empty, bounded by {@link MAX_OPS_PER_BATCH}), then every op on a
 * copy. Any failure leaves the input untouched and names the failing op index.
 * @param state - the fold state the batch is based on.
 * @param ops - the batch's operations, in application order.
 * @param date - the date a `retire` tombstone is stamped with (the batch record's day).
 */
export declare function applyMemoryOps(state: OpLogState, ops: readonly unknown[], date: string): OpApplyResult;
/** The core (or archive) view of a fold state, as the section arrays the renderer reads. */
export declare function sectionsFromState(state: OpLogState, tier: MemoryTier): MemorySections;
/**
 * Validate one batch against the core document cap (AD0 §9.4.2): apply on a copy, render the core
 * view, and refuse the whole batch when the render would drop or truncate anything. The archive view
 * has no render cap; its entries are still bounded by the per-item cap at apply time.
 */
export declare function applyMemoryBatch(state: OpLogState, ops: readonly unknown[], date: string, cap: number): BatchCheck;
/** Parse a legacy four-section document into core entries with ids (AD0 §9.6.1). */
export declare function entriesFromLegacyDocument(text: string, taken: ReadonlySet<string>): {
    ok: true;
    entries: OpLogEntry[];
} | {
    ok: false;
    message: string;
};
/** Fold one journal's records into the operation-log state (AD0 §9.3). */
export declare function foldOpLog(records: readonly MemoryJournalRecord[]): FoldOpLogOutcome;
/** Entries in document order: core four sections first, then archive, section order preserved. */
export declare function orderedEntries(state: OpLogState): OpLogEntry[];
/** The snapshot state of a fold state (AD0 §9.5). */
export declare function snapshotStateOf(state: OpLogState): SnapshotState;
/** Parse and validate a rotation snapshot into a fold state. */
export declare function stateFromSnapshot(value: unknown): {
    ok: true;
    state: OpLogState;
} | {
    ok: false;
    message: string;
};
/** The operations that turn a state's core view into a document, leaving archive/tiers/aliases alone. */
export type DocumentOpsPlan = {
    ok: true;
    ops: MemoryOp[];
} | {
    ok: false;
    message: string;
};
/**
 * Derive the batch that rewrites the core view to `documentText` (used by every whole-document writer
 * once the operation log is on, and by the text fallback of the consolidation pass).
 *
 * Entries are matched by the ids the document carries: same section and text means no op, a changed
 * body is `replace`, an archived entry brought into the document is `promote`, and any other new
 * entry gets a fresh id (the recorded id when it is a valid unused one, else minted against the used
 * set). Core entries the document no longer carries are retired; archived entries are left alone
 * unless `archive` is supplied.
 *
 * Batch AD4: when `archive` is given, it is the desired archive view the pass materialized (core +
 * archive entries), so the same diff covers the whole store: an archived entry in the document is
 * promoted, a core entry missing from the document but present in the archive is demoted (not
 * retired), an archived entry whose body changed is replaced, a new archive entry is added with
 * `tier: "archive"`, and any entry absent from both views is retired. Without `archive` the old
 * core-only rule stands, so every existing caller keeps its bytes.
 *
 * `archiveBase` is the set of archive ids the pass was shown. An archived entry missing from the
 * desired archive view is retired only when it was in that set, so an archive entry another host
 * added after the prompt is never deleted by this pass's diff; core entries are always authoritative
 * because the core document is the complete per-turn view.
 */
export declare function opsFromDocument(state: OpLogState, documentText: string, retireReason?: string, options?: {
    archive?: MemorySections;
    archiveBase?: ReadonlySet<string>;
}): DocumentOpsPlan;
/** The baseline a draft batch is materialized over (Batch AD4): both views plus the used-id set. */
export type MaterializeBaseline = {
    /** The core view the model was shown, after the pre-prompt retirement plan. */
    core: MemorySections;
    /** The archive entries as the fold holds them; the prompt's digest names their ids. */
    archive: readonly OpLogEntry[];
    /** Every id already used by the store (live entries, aliases, tombstones, the shown core). */
    taken: ReadonlySet<string>;
};
/** What materializing a reply's draft operations produced. */
export type MaterializedOps = {
    ok: true;
    /** The resulting core view (the document the pipeline gates see). */
    sections: MemorySections;
    /** The resulting archive view (Batch AD4), carried to the write path so tier moves land. */
    archiveSections: MemorySections;
    /** Tombstones the explicit retire ops created. */
    retired: Array<{
        id: string;
        title: string;
        reason: string;
    }>;
    /** Ids that left the live views through an explicit op (retired or absorbed by a merge). */
    removed: string[];
    /** Ids minted for the add ops. */
    added: string[];
    /** The archive ids the model was shown; the write path retires archived entries only from this set. */
    archiveBaseIds: string[];
} | {
    ok: false;
    error: OpError;
};
/**
 * Turn a reply's draft operations into both views they produce, over the shown memory (Batch AD4).
 *
 * The baseline is the core document the model was shown plus the archive entries it was told about;
 * entries without a shown id get the same content-derived id the journal will stamp. `add` ids are
 * minted here against the used-id set the caller passes (so the journal write, which re-derives the
 * target views, keeps the same id), and the whole batch is validated atomically — an invalid op
 * leaves the baseline untouched. Promote and demote move an entry between the two views instead of
 * removing it, which is what lets the pass shed core budget without losing facts.
 */
export declare function materializeDraftOps(baseline: MaterializeBaseline, drafts: readonly MemoryOpDraft[]): MaterializedOps;
