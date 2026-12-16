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

import { stat } from "node:fs/promises";
import { MAX_MEMORY_CHARS, memoryFile, readOptional } from "../shared/project-state.js";
import { foldJournalRecords, journalHasV1, memoryJournalFile, readMemoryJournal } from "./journal.js";
import { externalRenderWins, readRenderWithMtime } from "./load.js";
import { type MemoryTier, type OpLogState, type SectionKey, foldOpLog, orderedEntries, resolveAliasId, sectionsFromState } from "./oplog.js";
import { memoryComparisonKeyWithDrop } from "./poison.js";
import { entryTid, stripEntryTid } from "./retirement.js";
import { SECTION_KEYS, type MemorySections, sectionsFromMarkdown } from "./sections.js";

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
export type MemoryViewsOutcome =
	| { ok: true; present: boolean; views: MemoryViews }
	| { ok: false; problem: MemoryViewProblem; message?: string };

/** The lookup result shared by `/memory show` and every other id-addressed read. */
export type ViewEntryLookup =
	| { ok: true; entry: MemoryViewEntry; resolvedId: string; viaAlias: boolean }
	| { ok: false; code: "unknown-id" | "ambiguous-id" };

/** What `/memory show <id>` found. */
export type ShowOutcome =
	| { state: "ok"; entry: MemoryViewEntry; rawId: string; viaAlias: boolean }
	| { state: "unknown" }
	| { state: "ambiguous" }
	| { state: "unavailable"; problem: MemoryViewProblem };

/** Empty four-section shape. */
export function emptySections(): MemorySections {
	return { project: [], invariants: [], pitfalls: [], index: [] };
}

/** No memory content: both views empty, no aliases. */
function emptyViews(): MemoryViews {
	return { core: emptySections(), archive: emptySections(), entries: [], aliases: new Map() };
}

/** Turn parsed sections into ordered entries for one tier (ids from the trailing markers, if any). */
function entriesOfSections(sections: MemorySections, tier: MemoryTier): MemoryViewEntry[] {
	const entries: MemoryViewEntry[] = [];
	for (const section of SECTION_KEYS) {
		for (const raw of sections[section]) {
			const trimmed = raw.trim();
			if (trimmed === "") continue;
			entries.push({
				id: entryTid(trimmed) ?? "",
				section,
				tier,
				text: stripEntryTid(trimmed).trim(),
			});
		}
	}
	return entries;
}

/** A views shape whose whole content is the core document (legacy journal or bare render). */
function viewsFromCore(sections: MemorySections): MemoryViews {
	return {
		core: sections,
		archive: emptySections(),
		entries: entriesOfSections(sections, "core"),
		aliases: new Map(),
	};
}

/** A raw render parsed into core-only views, or `undefined` when it is outside the four-section grammar. */
export function viewsFromDocument(text: string): MemoryViews | undefined {
	const sections = sectionsFromMarkdown(text);
	return sections === undefined ? undefined : viewsFromCore(sections);
}

/** Entries from an operation-log fold, in the fold's canonical order (core then archive). */
function entriesFromState(state: OpLogState): MemoryViewEntry[] {
	return orderedEntries(state).map((entry) => ({
		id: entry.id,
		section: entry.section,
		tier: entry.tier,
		text: entry.text,
	}));
}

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
export async function readMemoryViews(projectRoot: string, limit: number = MAX_MEMORY_CHARS, coreLimit: number = limit): Promise<MemoryViewsOutcome> {
	const journalFile = memoryJournalFile(projectRoot);
	const journal = await readMemoryJournal(journalFile);
	if (journal.unreadable) return { ok: false, problem: "unreadable" };
	if (journal.unsupported > 0) return { ok: false, problem: "unsupported-record" };
	if (journal.entries.length === 0) {
		// A journal that exists but yields no record is the same fail-closed case `loadMemory` reports.
		if (journal.damaged > 0) return { ok: false, problem: "unreadable" };
		const text = await readOptional(memoryFile(projectRoot));
		if (text.trim() === "") return { ok: true, present: false, views: emptyViews() };
		const sections = sectionsFromMarkdown(text);
		if (sections === undefined) return { ok: false, problem: "unparseable" };
		return { ok: true, present: true, views: viewsFromCore(sections) };
	}

	const foldedState = journalHasV1(journal.entries) ? foldOpLog(journal.entries) : undefined;
	if (foldedState !== undefined && !foldedState.ok) {
		return { ok: false, problem: foldedState.code, message: foldedState.message };
	}
	const state = foldedState?.ok ? foldedState.state : undefined;
	const foldLimit = state !== undefined ? coreLimit : limit;

	const folded = foldJournalRecords(journal.entries, limit, coreLimit);
	if (!folded.ok) return { ok: false, problem: folded.code, message: folded.message };
	if (!folded.text) return { ok: false, problem: "unreadable" };

	const render = await readRenderWithMtime(memoryFile(projectRoot));
	const external = memoryComparisonKeyWithDrop(render.text, foldLimit);
	const journalInfo = await stat(journalFile).catch(() => undefined);
	const externalWins = externalRenderWins(render, external, folded.text, journalInfo?.mtimeMs);

	const archive = state === undefined ? emptySections() : sectionsFromState(state, "archive");
	const aliases: ReadonlyMap<string, string> = state === undefined ? new Map() : state.aliases;

	let core: MemorySections;
	if (externalWins) {
		const parsed = sectionsFromMarkdown(render.text);
		if (parsed === undefined) return { ok: false, problem: "unparseable" };
		core = parsed;
	} else if (state !== undefined) {
		core = sectionsFromState(state, "core");
	} else {
		// Legacy journal: the fold at the cap is the read path's comparison key; the full render is the
		// document the catalog and the search describe, so entries past the cap stay findable.
		const full = foldJournalRecords(journal.entries, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
		if (!full.ok) return { ok: false, problem: full.code, message: full.message };
		const parsed = sectionsFromMarkdown(full.text);
		if (parsed === undefined) return { ok: false, problem: "unparseable" };
		core = parsed;
	}

	const entries = state !== undefined && !externalWins
		? entriesFromState(state)
		: [...entriesOfSections(core, "core"), ...entriesOfSections(archive, "archive")];
	return {
		ok: true,
		present: true,
		views: { core, archive, entries, aliases },
	};
}

/**
 * Resolve an id through the alias table, then look the live entry up across both views.
 * @param views - the views read by {@link readMemoryViews}.
 * @param rawId - the id the caller addressed (live id or alias, 3 or 4 hex).
 * @returns the unique entry, or the named reason no entry could be addressed.
 */
export function findViewEntry(views: MemoryViews, rawId: string): ViewEntryLookup {
	const resolved = resolveAliasId(views.aliases, rawId);
	if (resolved === undefined) return { ok: false, code: "ambiguous-id" };
	const matches = views.entries.filter((entry) => entry.id === resolved);
	if (matches.length === 0) return { ok: false, code: "unknown-id" };
	if (matches.length > 1) return { ok: false, code: "ambiguous-id" };
	return { ok: true, entry: matches[0], resolvedId: resolved, viaAlias: resolved !== rawId };
}

/**
 * Read one entry by id, resolving aliases first and searching core and archive alike.
 * @param projectRoot - the project root.
 * @param rawId - the id from the command (the caller validates the 3–4 hex shape).
 * @param limit - the legacy character cap used by the view read.
 * @param coreLimit - the v1 core view's character budget used by the view read.
 */
export async function showMemoryEntry(projectRoot: string, rawId: string, limit: number = MAX_MEMORY_CHARS, coreLimit: number = limit): Promise<ShowOutcome> {
	const outcome = await readMemoryViews(projectRoot, limit, coreLimit);
	if (!outcome.ok) return { state: "unavailable", problem: outcome.problem };
	const found = findViewEntry(outcome.views, rawId);
	if (!found.ok) return { state: found.code === "unknown-id" ? "unknown" : "ambiguous" };
	return { state: "ok", entry: found.entry, rawId, viaAlias: found.viaAlias };
}
