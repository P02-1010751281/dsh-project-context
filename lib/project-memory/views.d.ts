/**
 * The two memory views, read from the authority (Batch AD2).
 *
 * `memory.jsonl` is the only source of truth; the core view is what `MEMORY.md` renders (Batch AD3
 * budgets it with `coreChars`), and the archive view renders to its own document
 * (`MEMORY.archive.md`) that is never injected. This module is the one read contract over both: every
 * entry carries its tier, every id reference resolves through the alias table first, and every way the
 * store cannot be read has a name instead of collapsing into "no match".
 *
 * External edits keep the rule `load.ts` owns: a render newer than the journal and different from its
 * fold is the effective core view (the next write adopts it as a `replace` that leaves the archive,
 * aliases and tombstones alone), so a read here describes what the store would serve, not an older
 * fold. The legacy-only journal and the no-journal render stay readable and carry no archive entries.
 */
import { type MemoryTier, type SectionKey } from "./oplog.js";
import { type MemorySections } from "./sections.js";
/** One live entry, as the read path addresses it: identity, section, tier and full body. */
export type MemoryViewEntry = {
    id: string;
    section: SectionKey;
    tier: MemoryTier;
    text: string;
};
/** The two derived views plus the identity facts a read needs. */
export type MemoryViews = {
    core: MemorySections;
    archive: MemorySections;
    entries: MemoryViewEntry[];
    aliases: ReadonlyMap<string, string>;
};
/**
 * Every way the store can refuse a read, in the same vocabulary the write path already uses.
 * `unparseable` is a human-edited render outside the four-section grammar; the rest come from the
 * journal's own named refusals and folding failures.
 */
export type MemoryViewProblem = "unreadable" | "unsupported-record" | "inconsistent" | "unreadable-store" | "unparseable";
/** A successful read (`present: false` when there is no memory content at all) or a named refusal. */
export type MemoryViewsOutcome = {
    ok: true;
    present: boolean;
    views: MemoryViews;
} | {
    ok: false;
    problem: MemoryViewProblem;
    message?: string;
};
/** The lookup result shared by `/memory show` and every other id-addressed read. */
export type ViewEntryLookup = {
    ok: true;
    entry: MemoryViewEntry;
    resolvedId: string;
    viaAlias: boolean;
} | {
    ok: false;
    code: "unknown-id" | "ambiguous-id";
};
/** What `/memory show <id>` found. */
export type ShowOutcome = {
    state: "ok";
    entry: MemoryViewEntry;
    rawId: string;
    viaAlias: boolean;
} | {
    state: "unknown";
} | {
    state: "ambiguous";
} | {
    state: "unavailable";
    problem: MemoryViewProblem;
};
/** Empty four-section shape. */
export declare function emptySections(): MemorySections;
/** A raw render parsed into core-only views, or `undefined` when it is outside the four-section grammar. */
export declare function viewsFromDocument(text: string): MemoryViews | undefined;
/**
 * Read both views and the alias table for one project.
 *
 * The journal is parsed first: an unreadable file, an unsupported record or a fold that fails is
 * named and stops the read instead of serving the render alone (which would silently hide archived
 * facts). When the journal holds records, the render still wins under the external-edit rule
 * (`load.ts`); the archive, aliases and tombstones always come from the journal fold, because a
 * whole-document render only ever describes the core view.
 * @param projectRoot - the project root.
 * @param limit - the legacy character cap used for a legacy journal or bare render; the project's
 * `maxMemoryChars`.
 * @param coreLimit - the v1 core view's character budget (`coreChars`, Batch AD3), used for the v1
 * fold, its render and the external-edit comparison.
 * @returns both views, or why they cannot be read.
 */
export declare function readMemoryViews(projectRoot: string, limit?: number, coreLimit?: number): Promise<MemoryViewsOutcome>;
/**
 * Resolve an id through the alias table, then look the live entry up across both views.
 * @param views - the views read by {@link readMemoryViews}.
 * @param rawId - the id the caller addressed (live id or alias, 3 or 4 hex).
 * @returns the unique entry, or the named reason no entry could be addressed.
 */
export declare function findViewEntry(views: MemoryViews, rawId: string): ViewEntryLookup;
/**
 * Read one entry by id, resolving aliases first and searching core and archive alike.
 * @param projectRoot - the project root.
 * @param rawId - the id from the command (the caller validates the 3–4 hex shape).
 * @param limit - the legacy character cap used by the view read.
 * @param coreLimit - the v1 core view's character budget used by the view read.
 */
export declare function showMemoryEntry(projectRoot: string, rawId: string, limit?: number, coreLimit?: number): Promise<ShowOutcome>;
