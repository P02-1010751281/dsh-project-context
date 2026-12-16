/**
 * The archive view's rendered document (Batch AD3): the second memory view, never injected.
 *
 * `MEMORY.archive.md` is a derived cache of the archive view in the journal, with the same
 * four-section grammar as `MEMORY.md` and no render cap. A v1 write renders it next to the core
 * document; prompt assembly only adds one pointer line when the file exists, parses, and is not
 * older than the journal, so a missing or stale artifact degrades to the previous prompt instead of
 * advertising content that is no longer there.
 */

import type { DocumentLanguage } from "../shared/language.js";
import { pick } from "../shared/language.js";
import { MAX_MEMORY_CHARS, memoryArchiveFile } from "../shared/project-state.js";
import { readOptional, readTextCachedSync, writeAtomic } from "../shared/files.js";
import { rm } from "node:fs/promises";
import { memoryJournalFile } from "./journal.js";
import { mtimeMs } from "./load.js";
import { type OpLogState, sectionsFromState } from "./oplog.js";
import { renderMemoryDocument, sectionsFromMarkdown } from "./sections.js";
import { readMemoryViews } from "./views.js";

/** The archive document's path shown to a reader, relative to the project root. */
export const ARCHIVE_DOC_PATH = ".agents/memory/MEMORY.archive.md";

/** Render the archive view of one fold state; no cap, because the archive is never injected. */
export function renderArchiveDocument(state: OpLogState): string {
	return renderMemoryDocument(sectionsFromState(state, "archive"), Number.MAX_SAFE_INTEGER).text;
}

/** Write the archive view's derived document (callers hold the memory lock). */
export async function writeArchiveDocument(projectRoot: string, state: OpLogState): Promise<void> {
	await writeAtomic(memoryArchiveFile(projectRoot), renderArchiveDocument(state));
}

/**
 * Rebuild the derived archive document when it is missing or older than the journal, or remove it
 * when the archive view is empty. Best effort by contract, like the catalog rebuild: the caller
 * decides whether a failure is worth a log line. Returns whether the document changed.
 */
export async function ensureArchiveDocument(projectRoot: string, limit: number = MAX_MEMORY_CHARS, coreLimit: number = limit): Promise<boolean> {
	const outcome = await readMemoryViews(projectRoot, limit, coreLimit);
	if (!outcome.ok || !outcome.present) return false;
	const archive = outcome.views.entries.filter((entry) => entry.tier === "archive");
	const file = memoryArchiveFile(projectRoot);
	const current = await readOptional(file);
	if (archive.length === 0) {
		if (current === "") return false;
		await rm(file, { force: true });
		return true;
	}
	const state: OpLogState = {
		entries: outcome.views.entries.map((entry) => ({ id: entry.id, section: entry.section, tier: entry.tier, text: entry.text })),
		aliases: new Map(outcome.views.aliases),
		tombstones: [],
	};
	const next = renderArchiveDocument(state);
	if (next === current) return false;
	await writeAtomic(file, next);
	return true;
}

/**
 * How many archive entries the fresh archive document carries, or `undefined` when there is nothing
 * trustworthy to point at: the file is missing, unparseable, older than the journal, or empty.
 */
export function archiveDocumentCountSync(projectRoot: string): number | undefined {
	const archiveMtime = mtimeMs(memoryArchiveFile(projectRoot));
	const journalMtime = mtimeMs(memoryJournalFile(projectRoot));
	if (archiveMtime === 0 || journalMtime === 0 || archiveMtime < journalMtime) return undefined;
	const sections = sectionsFromMarkdown(readTextCachedSync(memoryArchiveFile(projectRoot)));
	if (sections === undefined) return undefined;
	let count = 0;
	for (const entries of Object.values(sections)) count += entries.length;
	return count > 0 ? count : undefined;
}

/**
 * The one injected archive pointer line, or `""` when no fresh archive document exists.
 * Names both readers: the model reads the document; the user can print one entry with `/memory show`.
 */
export function archiveInjectionLineSync(projectRoot: string, language: DocumentLanguage): string {
	const count = archiveDocumentCountSync(projectRoot);
	if (count === undefined) return "";
	return pick(
		language,
		`档案：\`${ARCHIVE_DOC_PATH}\`（${count} 条，不进提示；需要时读取该文件，或由用户 \`/memory show <id>\`）。`,
		`Archive: \`${ARCHIVE_DOC_PATH}\` (${count} entries, not injected; read this file when needed, or the user runs \`/memory show <id>\`).`,
	);
}
