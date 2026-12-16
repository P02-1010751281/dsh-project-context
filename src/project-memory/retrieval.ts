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

import path from "node:path";
import { type DocumentLanguage, pick } from "../shared/language.js";
import { MAX_MEMORY_CHARS, invalidateTextCache, memoryDir, memoryFile, readTextCachedSync, writeAtomic } from "../shared/project-state.js";
import { memoryJournalFile } from "./journal.js";
import { mtimeMs } from "./load.js";
import { MEMORY_SECTIONS } from "./memory-schema.js";
import type { MemoryTier, SectionKey } from "./oplog.js";
import { SECTION_KEYS, sectionsFromMarkdown } from "./sections.js";
import { type MemoryViews, readMemoryViews, viewsFromDocument } from "./views.js";

/** The catalog file's schema version; a different version is "no catalog" rather than a guess. */
export const RETRIEVAL_INDEX_VERSION = 2;

/** The catalog lives beside the document it describes. */
export const RETRIEVAL_INDEX_FILE = "index.json";

/** The project-relative path the injected line names (the reader's `read` resolves it from any cwd). */
export const RETRIEVAL_INDEX_PATH = ".agents/memory/index.json";

/** One entry's title prefix, in code points. */
export const RETRIEVAL_TITLE_CHARS = 80;

/** How many hits `/memory find` prints; the total is always reported too. */
export const RETRIEVAL_FIND_LIMIT = 5;

/** The hard ceiling on the injected line; the long form is 90-something characters. */
export const RETRIEVAL_LINE_MAX_CHARS = 200;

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
export type FindOutcome =
	| { readonly state: "missing" }
	| { readonly state: "stale" }
	| { readonly state: "unparseable" }
	| { readonly state: "unavailable"; readonly problem: Exclude<MemoryViewsProblem, "unparseable"> }
	| { readonly state: "ok"; readonly total: number; readonly hits: readonly CatalogEntry[] };

/** The named failures a two-view read can report (the `unparseable` one is its own state above). */
type MemoryViewsProblem = "unreadable" | "unsupported-record" | "inconsistent" | "unreadable-store" | "unparseable";

/** Section display headings by key, derived from the schema's single ordered table. */
const SECTION_HEADINGS = new Map<SectionKey, string>(
	SECTION_KEYS.map((key, index) => [key, MEMORY_SECTIONS[index].heading]),
);

/** The `##` heading for a section key; receipts print the document's own section names. */
export function memorySectionHeading(section: SectionKey): string {
	return SECTION_HEADINGS.get(section) ?? section;
}

/** Clause ends that close a sentence in the document's own language; the first one wins. */
const CLAUSE_END = /[。．；！？\n]/;

/**
 * ASCII sentence ends, which are only a clause end when whitespace follows: this document's entries are
 * full of `cordis.patch.yml`, `~/.dsh/profiles` and `0.2.2-rc.5`, and cutting at the dot inside those
 * left 27% of the titles as half a file name.
 */
const ASCII_CLAUSE_END = /[.;!?]/;

/** ASCII words worth indexing; one-character words are too common to rank anything. */
const ASCII_WORD = /[a-z0-9_]{2,}/g;

/** CJK runs, tokenized as bigrams (one-character runs stay whole). */
const CJK_RUN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;

/** The catalog's path inside one project. */
export function retrievalIndexFile(projectRoot: string): string {
	return path.join(memoryDir(projectRoot), RETRIEVAL_INDEX_FILE);
}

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
export function retrievalTitle(body: string): string {
	const flat = body.replace(/\s+/g, " ").trim();
	const points = [...flat].slice(0, RETRIEVAL_TITLE_CHARS);
	let inCode = false;
	for (let index = 0; index < points.length; index += 1) {
		const character = points[index];
		if (character === "`") {
			inCode = !inCode;
			continue;
		}
		if (inCode) continue;
		const closesSentence = CLAUSE_END.test(character);
		const closesAsciiSentence = ASCII_CLAUSE_END.test(character) && (points[index + 1] === undefined || points[index + 1] === " ");
		if (index > 0 && (closesSentence || closesAsciiSentence)) return points.slice(0, index).join("");
	}
	return points.join("");
}

/**
 * Derive the catalog from both memory views. Rows arrive in the views' own order (core sections,
 * then archive sections); an entry with no body has no title and is skipped, exactly as the renderer
 * drops it.
 */
export function catalogFromViews(views: MemoryViews): RetrievalCatalog {
	const entries: CatalogEntry[] = [];
	for (const entry of views.entries) {
		const body = entry.text.trim();
		if (body === "") continue;
		entries.push({
			id: entry.id,
			section: memorySectionHeading(entry.section),
			tier: entry.tier,
			title: retrievalTitle(body),
			chars: [...body].length,
		});
	}
	return { version: RETRIEVAL_INDEX_VERSION, entries };
}

/**
 * Derive the catalog from one document (all core), or `undefined` when the document is not this
 * extension's four-section bullet shape.
 *
 * The parser is the single owner of the document grammar, so a document the write path would refuse
 * cannot acquire a catalog that describes it.
 */
export function catalogFromDocument(text: string): RetrievalCatalog | undefined {
	const views = viewsFromDocument(text);
	return views === undefined ? undefined : catalogFromViews(views);
}

/** Serialize a catalog deterministically: fixed key order, document order, one trailing newline. */
export function serializeCatalog(catalog: RetrievalCatalog): string {
	return `${JSON.stringify({ version: catalog.version, entries: catalog.entries })}\n`;
}

/** Parse a stored catalog, or `undefined` for anything that is not exactly this schema. */
export function parseCatalog(text: string): RetrievalCatalog | undefined {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		return undefined;
	}
	if (typeof value !== "object" || value === null) return undefined;
	const { version, entries } = value as { version?: unknown; entries?: unknown };
	if (version !== RETRIEVAL_INDEX_VERSION || !Array.isArray(entries)) return undefined;
	const rows: CatalogEntry[] = [];
	for (const raw of entries) {
		if (typeof raw !== "object" || raw === null) return undefined;
		const { id, section, tier, title, chars } = raw as Record<string, unknown>;
		if (typeof id !== "string" || typeof section !== "string" || typeof title !== "string" || typeof chars !== "number") return undefined;
		if (tier !== "core" && tier !== "archive") return undefined;
		rows.push({ id, section, tier, title, chars });
	}
	return { version: RETRIEVAL_INDEX_VERSION, entries: rows };
}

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
export function catalogStateSync(projectRoot: string): "ok" | "missing" | "stale" | "unparseable" {
	const documentMtime = mtimeMs(memoryFile(projectRoot));
	const journalMtime = mtimeMs(memoryJournalFile(projectRoot));
	const sourceMtime = Math.max(documentMtime, journalMtime);
	if (sourceMtime === 0) return "missing";
	const indexMtime = mtimeMs(retrievalIndexFile(projectRoot));
	if (indexMtime === 0) return "missing";
	if (indexMtime < sourceMtime) return "stale";
	if (parseCatalog(readTextCachedSync(retrievalIndexFile(projectRoot))) === undefined) return "stale";
	if (journalMtime === 0 && sectionsFromMarkdown(readTextCachedSync(memoryFile(projectRoot))) === undefined) return "unparseable";
	return "ok";
}

/** The fresh catalog, or `undefined` when there is none, it is stale, or the document is opaque. */
export function freshCatalogSync(projectRoot: string): RetrievalCatalog | undefined {
	if (catalogStateSync(projectRoot) !== "ok") return undefined;
	return parseCatalog(readTextCachedSync(retrievalIndexFile(projectRoot)));
}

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
export async function rebuildCatalog(projectRoot: string, limit: number = MAX_MEMORY_CHARS, coreLimit: number = limit): Promise<boolean> {
	const outcome = await readMemoryViews(projectRoot, limit, coreLimit);
	if (!outcome.ok || !outcome.present) return false;
	const file = retrievalIndexFile(projectRoot);
	await writeAtomic(file, serializeCatalog(catalogFromViews(outcome.views)));
	invalidateTextCache(file);
	return true;
}

/** Rebuild only when the stored catalog does not describe the sources; `true` when it was rebuilt. */
export async function ensureCatalog(projectRoot: string, limit: number = MAX_MEMORY_CHARS, coreLimit: number = limit): Promise<boolean> {
	if (catalogStateSync(projectRoot) === "ok") return false;
	return rebuildCatalog(projectRoot, limit, coreLimit);
}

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
export function retrievalLineSync(projectRoot: string, language: DocumentLanguage): string {
	const catalog = freshCatalogSync(projectRoot);
	if (catalog === undefined) return "";
	const count = catalog.entries.length;
	const long = pick(
		language,
		`目录：\`${RETRIEVAL_INDEX_PATH}\`（${count} 条；用户可 \`/memory find <关键词>\` 或 \`/memory show <id>\`，模型可直接读取本文件与 \`MEMORY.md\` 原文）。`,
		`Catalog: \`${RETRIEVAL_INDEX_PATH}\` (${count} entries; the user searches with \`/memory find <keyword>\` or reads one with \`/memory show <id>\`; the model reads this file and \`MEMORY.md\` directly).`,
	);
	if ([...long].length <= RETRIEVAL_LINE_MAX_CHARS) return long;
	const short = pick(language, `目录：\`${RETRIEVAL_INDEX_PATH}\`（${count} 条）。`, `Catalog: \`${RETRIEVAL_INDEX_PATH}\` (${count} entries).`);
	return short;
}

/**
 * Tokenize text for the ranking: ASCII words of two or more characters, plus CJK bigrams (a
 * one-character run stays whole). Lowercased and deduplicated so a repeated word cannot outrank a
 * distinct one.
 * @param text - any text; the title and the body are tokenized by the same rule.
 * @returns the distinct tokens, in first-seen order.
 */
export function retrievalTokens(text: string): string[] {
	const lower = text.toLowerCase();
	const tokens = new Set<string>();
	for (const word of lower.match(ASCII_WORD) ?? []) tokens.add(word);
	for (const run of lower.match(CJK_RUN) ?? []) {
		const characters = [...run];
		if (characters.length === 1) tokens.add(characters[0]);
		else for (let index = 0; index < characters.length - 1; index += 1) tokens.add(characters[index] + characters[index + 1]);
	}
	return [...tokens];
}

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
export async function searchMemory(projectRoot: string, query: string, limit: number = MAX_MEMORY_CHARS, coreLimit: number = limit): Promise<FindOutcome> {
	const outcome = await readMemoryViews(projectRoot, limit, coreLimit);
	if (!outcome.ok) {
		return outcome.problem === "unparseable" ? { state: "unparseable" } : { state: "unavailable", problem: outcome.problem };
	}
	if (!outcome.present) return { state: "missing" };
	const state = catalogStateSync(projectRoot);
	if (state !== "ok") return { state };
	const wanted = retrievalTokens(query);
	const ranked: (CatalogEntry & { readonly score: number; readonly order: number })[] = [];
	for (const entry of outcome.views.entries) {
		const body = entry.text.trim();
		if (body === "") continue;
		const title = retrievalTitle(body);
		const row: CatalogEntry = {
			id: entry.id,
			section: memorySectionHeading(entry.section),
			tier: entry.tier,
			title,
			chars: [...body].length,
		};
		const titleTokens = new Set(retrievalTokens(title));
		const bodyTokens = new Set(retrievalTokens(body));
		let score = 0;
		for (const token of wanted) {
			if (titleTokens.has(token)) score += 2;
			else if (bodyTokens.has(token)) score += 1;
		}
		if (score > 0) ranked.push({ ...row, score, order: ranked.length });
	}
	ranked.sort((left, right) => right.score - left.score || left.order - right.order);
	return {
		state: "ok",
		total: ranked.length,
		hits: ranked.slice(0, RETRIEVAL_FIND_LIMIT).map(({ id, section, tier, title, chars }) => ({ id, section, tier, title, chars })),
	};
}
