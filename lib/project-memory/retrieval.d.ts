/**
 * The retrieval layer: a derived entry catalog (option A) and the keyword ranking on top of it
 * (option B).
 *
 * The catalog is a **derived** artifact — `.agents/memory/index.json` — rebuilt from both memory
 * views (`views.ts`) and never authoritative. Batch AD2: it carries core and archive rows with their
 * tier, because archived entries are findable and readable even though they are not injected.
 * Deleting it only degrades the prompt from "one line naming the catalog" back to today's behaviour,
 * and `/memory find` then says the catalog is absent instead of failing the command. It carries no
 * timestamps, so one set of views always serializes to the same bytes, and it is gitignored like the
 * journal: two hosts learning the same entries must not conflict.
 *
 * The prompt side spends at most {@link RETRIEVAL_LINE_MAX_CHARS} characters, on one line that
 * names the catalog. Entry bodies never enter the prompt through this module — the line is a
 * pointer, and `read` remains how a body is fetched.
 *
 * Option B is the ranking `/memory find` applies. The query and each entry are tokenized the same
 * way — ASCII words of two or more characters plus CJK bigrams, because dsh ships no tokenizer —
 * and a term in the entry's title prefix scores higher than one in its body. The inverted map is
 * built per query from the document rather than persisted: at this size (54 K characters, 239
 * entries) a scan is cheaper than keeping a second artifact byte-consistent with the first.
 *
 * No model call, no lock, no host registration: every function here is deterministic over the
 * views it is handed, so a test fake and the running host agree.
 */
import { type DocumentLanguage } from "../shared/language.js";
import type { MemoryTier, SectionKey } from "./oplog.js";
import { type MemoryViews } from "./views.js";
/** The catalog file's schema version; a different version is "no catalog" rather than a guess. */
export declare const RETRIEVAL_INDEX_VERSION = 2;
/** The catalog lives beside the document it describes. */
export declare const RETRIEVAL_INDEX_FILE = "index.json";
/** The project-relative path the injected line names (the reader's `read` resolves it from any cwd). */
export declare const RETRIEVAL_INDEX_PATH = ".agents/memory/index.json";
/** One entry's title prefix, in code points. */
export declare const RETRIEVAL_TITLE_CHARS = 80;
/** How many hits `/memory find` prints; the total is always reported too. */
export declare const RETRIEVAL_FIND_LIMIT = 5;
/** The hard ceiling on the injected line; the long form is 90-something characters. */
export declare const RETRIEVAL_LINE_MAX_CHARS = 200;
/** One catalog row: the entry's identity, where it lives, and what it costs. */
export type CatalogEntry = {
    /** The trailing three-hex id the document carries; empty when the entry was never stamped. */
    readonly id: string;
    /** The `##` section heading, as the document spells it. */
    readonly section: string;
    /** Which view the entry belongs to; archive rows are addressable but never injected. */
    readonly tier: MemoryTier;
    /** The entry body's leading clause, at most {@link RETRIEVAL_TITLE_CHARS} code points. */
    readonly title: string;
    /** The body's length in code points, without the id marker. */
    readonly chars: number;
};
/** The serialized catalog: version plus rows, in document order. */
export type RetrievalCatalog = {
    readonly version: number;
    readonly entries: readonly CatalogEntry[];
};
/** Why a search could not run, or what it found. */
export type FindOutcome = {
    readonly state: "missing";
} | {
    readonly state: "stale";
} | {
    readonly state: "unparseable";
} | {
    readonly state: "unavailable";
    readonly problem: Exclude<MemoryViewsProblem, "unparseable">;
} | {
    readonly state: "ok";
    readonly total: number;
    readonly hits: readonly CatalogEntry[];
};
/** The named failures a two-view read can report (the `unparseable` one is its own state above). */
type MemoryViewsProblem = "unreadable" | "unsupported-record" | "inconsistent" | "unreadable-store" | "unparseable";
/** The `##` heading for a section key; receipts print the document's own section names. */
export declare function memorySectionHeading(section: SectionKey): string;
/** The catalog's path inside one project. */
export declare function retrievalIndexFile(projectRoot: string): string;
/**
 * The title prefix for one entry body: whitespace collapsed, cut at the first clause end inside the cap,
 * else at the cap.
 *
 * A raw prefix would end mid-sentence for 88% of this repository's entries (measured 2026-11-29), and a
 * receipt line made of half a sentence reads as a fact the entry does not state. Two boundaries are
 * deliberately not clause ends: a boundary inside inline code (`` `cordis.patch.yml` `` is one token, and
 * a title ending in "`cordis" answers nothing) and a colon, which introduces a clause rather than closing
 * one ("安装面：…" cut to "安装面" hid every fact the entry carries).
 * @param body - one entry's body, id marker already stripped.
 * @returns the leading clause, at most {@link RETRIEVAL_TITLE_CHARS} code points.
 */
export declare function retrievalTitle(body: string): string;
/**
 * Derive the catalog from both memory views. Rows arrive in the views' own order (core sections,
 * then archive sections); an entry with no body has no title and is skipped, exactly as the renderer
 * drops it.
 */
export declare function catalogFromViews(views: MemoryViews): RetrievalCatalog;
/**
 * Derive the catalog from one document (all core), or `undefined` when the document is not this
 * extension's four-section bullet shape.
 *
 * The parser is the single owner of the document grammar, so a document the write path would refuse
 * cannot acquire a catalog that describes it.
 */
export declare function catalogFromDocument(text: string): RetrievalCatalog | undefined;
/** Serialize a catalog deterministically: fixed key order, document order, one trailing newline. */
export declare function serializeCatalog(catalog: RetrievalCatalog): string;
/** Parse a stored catalog, or `undefined` for anything that is not exactly this schema. */
export declare function parseCatalog(text: string): RetrievalCatalog | undefined;
/**
 * Whether the catalog on disk describes the sources on disk.
 *
 * "Stale" folds in "corrupt": both mean the artifact must be rebuilt before it may be trusted, and
 * neither may fail prompt assembly or the command. A document older than its catalog is fresh —
 * only a source *newer* than the catalog proves the artifact predates the bytes. The journal is
 * such a source since AD2: archive entries live only there, so a journal newer than the catalog
 * makes it stale even when `MEMORY.md` has not moved.
 *
 * A bare render outside the four-section grammar is `unparseable`. With a journal present this sync
 * gate leaves the verdict to the async view read, which folds the journal instead of guessing from
 * the render; the prompt injection is separately guarded by `loadMemorySync` returning nothing.
 */
export declare function catalogStateSync(projectRoot: string): "ok" | "missing" | "stale" | "unparseable";
/** The fresh catalog, or `undefined` when there is none, it is stale, or the document is opaque. */
export declare function freshCatalogSync(projectRoot: string): RetrievalCatalog | undefined;
/**
 * Rebuild the catalog from both views.
 *
 * Best-effort by contract: the caller decides whether a failure is worth a log line (the pass does;
 * prompt assembly must never throw). Returns `false` when there is nothing readable to describe or
 * the store refuses the read — writing a catalog from a render the journal superseded, or for a
 * journal that cannot be folded, would be a second truth.
 * @param projectRoot - the project root.
 * @param limit - the legacy character cap used for the external-edit comparison; the project's
 * `maxMemoryChars`.
 * @param coreLimit - the v1 core view's budget (`coreChars`).
 * @returns whether a catalog was written.
 */
export declare function rebuildCatalog(projectRoot: string, limit?: number, coreLimit?: number): Promise<boolean>;
/** Rebuild only when the stored catalog does not describe the sources; `true` when it was rebuilt. */
export declare function ensureCatalog(projectRoot: string, limit?: number, coreLimit?: number): Promise<boolean>;
/**
 * The one injected line, or `""` when there is no fresh catalog.
 *
 * It names the artifact and one entry per reader, and nothing else: the user's `/memory find` and
 * `/memory show <id>` commands and the model's own file read, so the line does not advertise a lever
 * only one side can pull. The count covers both views. Entry bodies stay out of the prompt, and the
 * line is dropped entirely when the catalog cannot be trusted, so a broken artifact degrades to
 * today's prompt instead of describing views that are no longer there.
 * @param projectRoot - the project root.
 * @param language - the document's own language, so the line reads like its neighbours.
 * @returns the line, at most {@link RETRIEVAL_LINE_MAX_CHARS} characters.
 */
export declare function retrievalLineSync(projectRoot: string, language: DocumentLanguage): string;
/**
 * Tokenize text for the ranking: ASCII words of two or more characters, plus CJK bigrams (a
 * one-character run stays whole). Lowercased and deduplicated so a repeated word cannot outrank a
 * distinct one.
 * @param text - any text; the title and the body are tokenized by the same rule.
 * @returns the distinct tokens, in first-seen order.
 */
export declare function retrievalTokens(text: string): string[];
/**
 * Search both views for a query.
 *
 * A term in the entry's title prefix scores 2, one only in the body scores 1, and the sum ranks the
 * entries; ties keep the views' order (core then archive, section order), so the same views and
 * query always print the same lines. The store's own named refusals come first: a journal that cannot
 * be folded is reported by name instead of degrading into "no matches".
 * @param projectRoot - the project root.
 * @param query - the user's raw query; tokenized, never interpreted as a pattern.
 * @param limit - the legacy character cap used for the external-edit comparison; the project's
 * `maxMemoryChars`.
 * @param coreLimit - the v1 core view's budget (`coreChars`).
 * @returns the ranking, or why there is none.
 */
export declare function searchMemory(projectRoot: string, query: string, limit?: number, coreLimit?: number): Promise<FindOutcome>;
export {};
