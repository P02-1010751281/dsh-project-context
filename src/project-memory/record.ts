/**
 * One write: adopt an external edit of `MEMORY.md` into the journal history, append this pass's
 * render, rotate if needed, then rebuild the render. The append always lands before the render.
 * The one-time legacy `.omp` import lives here too — it is a write, and putting it in the read
 * path would make the two modules import each other.
 */

import { stat } from "node:fs/promises";
import path from "node:path";
import { MAX_MEMORY_CHARS, ensureMemoryGitignore, legacyOmpDir, logError, memoryDir, memoryFile, pathExists, readOptional, writeAtomic } from "../shared/project-state.js";
import { normalizeMemoryDocument } from "./document.js";
import { appendMemoryBatch, appendMemoryOp, foldMemoryJournal, journalHasV1, memoryJournalFile, readMemoryJournal, rotateMemoryJournalIfNeeded } from "./journal.js";
import { loadMemory, readMemorySource, readRenderWithMtime, renderIsNewerThanJournal } from "./load.js";
import { decodePoisonedMemory, memoryComparisonKey } from "./poison.js";
import { withMemoryLock } from "../shared/lock.js";
import { applyMemoryBatch, foldOpLog, opsFromDocument, sectionsFromState, type MemoryOp, type OpLogState } from "./oplog.js";
import { renderMemoryDocument, type MemorySections } from "./sections.js";
import { renderArchiveDocument, writeArchiveDocument } from "./archive-doc.js";

/**
 * True when what is on disk now is a different, non-empty document than the one this pass read, so
 * publishing the reply would overwrite a newer edit. Exported because the pre-publish check is
 * otherwise only reachable through a race.
 */
export function nextRenderSupersedes(renderKey: string, nowKey: string, publishKey: string): boolean {
	return nowKey !== "" && nowKey !== renderKey && nowKey !== publishKey;
}

/** The comparison key of a render; an empty or missing document collapses to no key at all. */
function renderKeyOf(raw: string, limit: number): string {
	return raw.trim() ? memoryComparisonKey(raw, limit) : "";
}

/**
 * What one write of the memory document did: published the reply, or kept newer stored bytes.
 * `promoted`/`demoted` (Batch AD4) count the tier moves the operation-log batch actually carried; they
 * are absent on the legacy whole-document path, which has no tiers to move.
 */
export type MemoryWriteResult =
	| { written: true; promoted?: number; demoted?: number }
	| { written: false; kept: string; refused?: string };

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
export async function adoptExternalEdit(
	projectRoot: string,
	limit: number = MAX_MEMORY_CHARS,
	preRead: { journal?: Awaited<ReturnType<typeof readMemoryJournal>>; renderKey?: string } = {},
	coreLimit: number = limit,
): Promise<boolean> {
	const file = memoryJournalFile(projectRoot);
	const base = preRead.journal ?? (await readMemoryJournal(file));
	if (base.unreadable) throw new Error(`memory journal exists but cannot be read: ${file}`);
	if (base.unsupported > 0) return false;
	if (base.entries.length === 0) return false;
	const cap = journalHasV1(base.entries) ? coreLimit : limit;
	// Every key this function journals is checked against the file's bytes twice, and the second check
	// is the one that guards the append:
	//  - a caller's key was taken from the render at the start of this write, so it may already be stale
	//    by now: the time comparison uses this call's own consistent read rather than a fresh stat;
	//  - a key read here may be stale by the time the append runs, so nothing is appended that the file
	//    no longer holds. A stale key would push the journal's mtime past the newer edit and shadow it.
	const read = await readRenderWithMtime(memoryFile(projectRoot));
	const renderKey = preRead.renderKey ?? renderKeyOf(read.text, cap);
	if (!renderKey) return false;
	if (renderKey === foldMemoryJournal(base.entries, cap)) return false;
	const journalInfo = await stat(file).catch(() => undefined);
	if (!renderIsNewerThanJournal(read.mtimeMs, journalInfo?.mtimeMs)) return false;
	const verify = await readRenderWithMtime(memoryFile(projectRoot));
	if (verify.changed || renderKeyOf(verify.text, cap) !== renderKey) {
		// Two reachable shapes, one line, and the wording is true of both: the bytes moved on (so the key
		// is stale), or the file was rewritten with the same bytes (so only `changed` fired). The second
		// case refuses conservatively and leaves everything to the next pass, which re-reads.
		await logError(projectRoot, "memory", "the memory render changed before the memory journal could record the edit; both were left for the next pass");
		return false;
	}
	await appendMemoryOp(file, "replace", renderKey);
	// Keep a trace of which pass folded in an edit that was made outside the plugin.
	await logError(projectRoot, "memory", "adopted an externally edited MEMORY.md into the memory journal");
	return true;
}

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
export async function recordMemoryDocument(
	projectRoot: string,
	text: string,
	limit: number = MAX_MEMORY_CHARS,
	options: {
		basisKey?: string;
		opLog?: boolean;
		coreChars?: number;
		archive?: MemorySections;
		archiveBase?: ReadonlySet<string>;
		archiveBasis?: string;
	} = {},
): Promise<MemoryWriteResult> {
	const file = memoryJournalFile(projectRoot);
	const opLimit = options.coreChars ?? limit;
	const base = await readMemoryJournal(file);
	if (base.unreadable) throw new Error(`memory journal exists but cannot be read: ${file}`);
	if (base.unsupported > 0) {
		await logError(projectRoot, "memory", `the memory journal holds ${base.unsupported} record(s) in an unsupported memory format (unsupported-record); the write was refused`);
		return { written: false, kept: (await loadMemory(projectRoot, limit, opLimit)).text, refused: "unsupported-record" };
	}
	// Read the render once, up front: the adoption below and the pre-publish check must compare the
	// same bytes, and an empty document is not a key at all.
	const renderRaw = await readOptional(memoryFile(projectRoot));
	const hasV1 = journalHasV1(base.entries);
	// The core view of a v1 journal is rendered under coreChars; a legacy journal still compares under
	// maxMemoryChars, so an external edit is judged against the bytes the legacy path would produce.
	const renderKey = renderKeyOf(renderRaw, hasV1 ? opLimit : limit);
	// AD0 ruling 5: once the journal holds any v1 record, an AD1 writer refuses to append an old-style
	// whole-document replacement (named refusal). With the operation log on, the same document is
	// written as a validated batch instead; with it off the write is refused, not silently downgraded.
	if (hasV1) {
		if (options.opLog !== true) {
			await logError(projectRoot, "memory", "the memory journal already holds operation records (v1); the legacy whole-document write was refused (legacy-write-refused)");
			return { written: false, kept: (await loadMemory(projectRoot, limit, opLimit)).text, refused: "legacy-write-refused" };
		}
		return recordWithOps(projectRoot, limit, opLimit, options, renderKey, (state) => {
			const plan = opsFromDocument(state, text, "removed-by-pass", { archive: options.archive, archiveBase: options.archiveBase });
			return plan.ok ? plan : { ok: false, message: plan.message, refused: "invalid-entry" };
		});
	}
	if (options.opLog === true) {
		return recordWithOps(projectRoot, limit, opLimit, options, renderKey, (state) => {
			const plan = opsFromDocument(state, text, "removed-by-pass", { archive: options.archive, archiveBase: options.archiveBase });
			return plan.ok ? plan : { ok: false, message: plan.message, refused: "invalid-entry" };
		});
	}
	// Adopt an external edit (hand edit or an older build) before appending this pass, so its bytes
	// enter the journal's history instead of being silently overwritten. The key handed over is the one
	// just read here, and the adopt re-checks the file's bytes before journalling it, so a replacement
	// landing in between cannot push the journal past the newer edit. The longer window — the model call
	// itself — is `options.basisKey`'s, and it refuses the whole reply rather than journal an edit.
	if (base.entries.length > 0) await adoptExternalEdit(projectRoot, limit, { journal: base, renderKey }, opLimit);
	// The reply was built from this baseline: if the stored memory moved on while the model was
	// writing, publishing would overwrite that newer content, so keep it instead. Both sides are
	// compared as keys — a journal-backed read folds, a bare render does not, so the same bytes can
	// wear two shapes.
	const current = await loadMemory(projectRoot, limit, opLimit);
	if (options.basisKey !== undefined && current.text.trim() && memoryComparisonKey(current.text, limit) !== memoryComparisonKey(options.basisKey, limit)) {
		await logError(projectRoot, "memory", "the memory changed while this pass's reply was being built; the reply was not published and the newer content stays effective");
		return { written: false, kept: current.text };
	}
	if (base.entries.length === 0) {
		// First journal write for this project: start history from the memory it has today. The
		// legacy read path also decodes a stored reply, so the journal never stores raw JSON.
		const existing = await loadMemory(projectRoot, limit, opLimit);
		if (existing.unreadable) throw new Error(`memory exists but cannot be read: ${existing.source}`);
		if (existing.text.trim()) await appendMemoryOp(file, "replace", normalizeMemoryDocument(existing.text, limit));
	}
	const rendered = normalizeMemoryDocument(text, limit);
	// The window between that check and this append: an edit landing here is newer than the reply
	// too, so keep it in the history and let the next pass consolidate from it.
	const nowKey = renderKeyOf(await readOptional(memoryFile(projectRoot)), limit);
	if (options.basisKey !== undefined && nextRenderSupersedes(renderKey, nowKey, memoryComparisonKey(rendered, limit))) {
		await appendMemoryOp(file, "replace", nowKey);
		await logError(projectRoot, "memory", "an external edit landed while this pass's memory write was being prepared; the reply was not published");
		return { written: false, kept: (await loadMemory(projectRoot, limit, opLimit)).text };
	}
	await appendMemoryOp(file, "replace", rendered);
	await rotateMemoryJournalIfNeeded(projectRoot, limit);
	await ensureMemoryGitignore(memoryDir(projectRoot));
	await writeAtomic(memoryFile(projectRoot), rendered);
	return { written: true };
}

/** What a planned batch can refuse with, before anything is appended. */
type OpBatchPlan = { ok: true; ops: MemoryOp[] } | { ok: false; message: string; refused: string };

/**
 * The shared operation-log write path: adopt an external edit, check the basis, seed and fold the
 * journal, let the caller plan the batch from the fold state, validate and publish it atomically,
 * rotate, then render the core view. Callers hold the memory lock and have backed up the render.
 */
async function recordWithOps(
	projectRoot: string,
	limit: number,
	coreLimit: number,
	options: { basisKey?: string; archive?: MemorySections; archiveBase?: ReadonlySet<string>; archiveBasis?: string },
	renderKey: string,
	plan: (state: OpLogState) => OpBatchPlan,
): Promise<MemoryWriteResult> {
	const file = memoryJournalFile(projectRoot);
	const before = await readMemoryJournal(file);
	if (before.unreadable) throw new Error(`memory journal exists but cannot be read: ${file}`);
	const beforeV1 = journalHasV1(before.entries);
	if (before.entries.length > 0) await adoptExternalEdit(projectRoot, limit, { journal: before, renderKey }, coreLimit);
	const current = await loadMemory(projectRoot, limit, coreLimit);
	const currentCap = beforeV1 ? coreLimit : limit;
	if (options.basisKey !== undefined && current.text.trim() && memoryComparisonKey(current.text, currentCap) !== memoryComparisonKey(options.basisKey, currentCap)) {
		await logError(projectRoot, "memory", "the memory changed while this pass's reply was being built; the reply was not published and the newer content stays effective");
		return { written: false, kept: current.text };
	}
	let journal = await readMemoryJournal(file);
	if (journal.unreadable) throw new Error(`memory journal exists but cannot be read: ${file}`);
	if (journal.unsupported > 0) {
		await logError(projectRoot, "memory", `the memory journal holds ${journal.unsupported} record(s) in an unsupported memory format (unsupported-record); the write was refused`);
		return { written: false, kept: current.text, refused: "unsupported-record" };
	}
	if (journal.entries.length === 0) {
		const existing = await loadMemory(projectRoot, limit, coreLimit);
		if (existing.unreadable) throw new Error(`memory exists but cannot be read: ${existing.source}`);
		if (existing.text.trim()) await appendMemoryOp(file, "replace", normalizeMemoryDocument(existing.text, limit));
		journal = await readMemoryJournal(file);
	}
	const journalV1 = journalHasV1(journal.entries);
	const folded = foldOpLog(journal.entries);
	if (!folded.ok) {
		await logError(projectRoot, "memory", `the memory journal could not be folded into the operation log (${folded.code}): ${folded.message}; the write was refused`);
		return { written: false, kept: current.text, refused: folded.code };
	}
	// Batch AD4 residual: the archive view the pass was shown is the second basis. The core basis above
	// cannot see a concurrent write that changed only the archive, and the diff below would then revert
	// that entry to the stale text this pass happened to be shown. A changed archive is the newer
	// information, so the reply is refused exactly like a changed core. Only a reply that carries an
	// archive target can write the archive, so a reply without one needs no second check.
	if (options.archive !== undefined && options.archiveBasis !== undefined) {
		const archiveNow = renderArchiveDocument(folded.state);
		if (archiveNow !== options.archiveBasis) {
			// Batch AD5: report both sides' shape. Equal entry counts and lengths with different bytes
			// is the signature of a render that is not deterministic, not of a concurrent writer, and
			// that distinction was unobservable from the old line alone.
			const archiveShape = (text: string): string => `${(text.match(/^- /gm) ?? []).length} entries / ${text.length} characters`;
			await logError(projectRoot, "memory", `the memory's archive view changed while this pass's reply was being built (shown to the pass: ${archiveShape(options.archiveBasis)}; the journal now folds to ${archiveShape(archiveNow)}); the reply was not published and the newer archive entries stay effective`);
			return { written: false, kept: current.text };
		}
	}
	const planned = plan(folded.state);
	if (!planned.ok) {
		await logError(projectRoot, "memory", `the memory operation batch was not produced (${planned.refused}): ${planned.message}; the stored memory was kept unchanged`);
		return { written: false, kept: current.text, refused: planned.refused };
	}
	const day = new Date().toISOString().slice(0, 10);
	let publishText: string;
	let finalState: OpLogState;
	let promoted = 0;
	let demoted = 0;
	if (planned.ops.length === 0) {
		// The document equals the fold: there is no operation to record (an empty batch is invalid by
		// the frozen model), so only the canonical render is refreshed, byte for byte what the fold holds.
		// A legacy-only journal keeps the legacy `maxMemoryChars` render; a v1 journal renders its core
		// view under `coreChars`.
		finalState = folded.state;
		publishText = renderMemoryDocument(sectionsFromState(folded.state, "core"), journalV1 ? coreLimit : limit).text;
	} else {
		const checked = applyMemoryBatch(folded.state, planned.ops, day, coreLimit);
		if (!checked.ok) {
			await logError(projectRoot, "memory", `the memory operation batch was refused (${checked.error.code}): ${checked.error.message}; the stored memory was kept unchanged`);
			return { written: false, kept: current.text, refused: checked.error.code };
		}
		finalState = checked.state;
		publishText = checked.render.text;
		for (const op of planned.ops) {
			if (op.op === "promote") promoted += 1;
			else if (op.op === "demote") demoted += 1;
		}
	}
	// The pre-publish race check compares the bytes on disk with these same bytes: the cap must be the
	// one the on-disk render was written under (legacy: maxMemoryChars; v1: coreChars), not the cap the
	// new write is about to adopt.
	const renderCap = journalV1 ? coreLimit : limit;
	const nowKey = renderKeyOf(await readOptional(memoryFile(projectRoot)), renderCap);
	if (options.basisKey !== undefined && nextRenderSupersedes(renderKey, nowKey, memoryComparisonKey(publishText, renderCap))) {
		await appendMemoryOp(file, "replace", nowKey);
		await logError(projectRoot, "memory", "an external edit landed while this pass's memory write was being prepared; the reply was not published");
		return { written: false, kept: (await loadMemory(projectRoot, limit, coreLimit)).text };
	}
	if (planned.ops.length > 0) await appendMemoryBatch(file, planned.ops);
	await rotateMemoryJournalIfNeeded(projectRoot, limit);
	await ensureMemoryGitignore(memoryDir(projectRoot));
	await writeAtomic(memoryFile(projectRoot), publishText);
	if (journalV1 || planned.ops.length > 0) await writeArchiveDocument(projectRoot, finalState);
	return { written: true, promoted, demoted };
}

/**
 * Record one operation batch (the tool-shape write path). The add ids were minted by the caller
 * against the state it read; a collision is refused by name (`invalid-entry`), never re-minted, so
 * replay keeps the id the batch recorded (AD0 ruling 2).
 */
export async function recordMemoryOps(
	projectRoot: string,
	ops: readonly MemoryOp[],
	limit: number = MAX_MEMORY_CHARS,
	options: { basisKey?: string; coreChars?: number } = {},
): Promise<MemoryWriteResult> {
	const file = memoryJournalFile(projectRoot);
	const opLimit = options.coreChars ?? limit;
	const base = await readMemoryJournal(file);
	if (base.unreadable) throw new Error(`memory journal exists but cannot be read: ${file}`);
	if (base.unsupported > 0) {
		await logError(projectRoot, "memory", `the memory journal holds ${base.unsupported} record(s) in an unsupported memory format (unsupported-record); the write was refused`);
		return { written: false, kept: (await loadMemory(projectRoot, limit, opLimit)).text, refused: "unsupported-record" };
	}
	const renderRaw = await readOptional(memoryFile(projectRoot));
	const hasV1 = journalHasV1(base.entries);
	const renderKey = renderKeyOf(renderRaw, hasV1 ? opLimit : limit);
	return recordWithOps(projectRoot, limit, opLimit, options, renderKey, () => ({ ok: true, ops: [...ops] }));
}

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
export async function importLegacyMemory(projectRoot: string, limit: number = MAX_MEMORY_CHARS): Promise<boolean> {
	if (await pathExists(memoryFile(projectRoot))) return false;
	for (const name of ["MEMORY.md", "memory_summary.md", "learned.md"]) {
		const source = path.join(legacyOmpDir(projectRoot), name);
		const loaded = await readMemorySource(source);
		if (loaded.unreadable) {
			// Skipping silently would hide a legacy memory that exists but cannot be imported.
			await logError(projectRoot, "migration", `legacy OMP memory at ${source} exists but cannot be read`);
			continue;
		}
		const raw = loaded.text.trim();
		if (!raw) continue;
		return await withMemoryLock(memoryFile(projectRoot), async () => {
			// Re-check under the lock: another writer may have created memory or a journal meanwhile,
			// and the legacy file must never win over either.
			if (await pathExists(memoryFile(projectRoot))) return false;
			const journal = await readMemoryJournal(memoryJournalFile(projectRoot));
			// A journal that exists in any form owns the memory: records, a torn tail, or bytes that
			// no longer parse. Importing beside it would either throw or be adopted as an edit.
			if (journal.entries.length > 0 || journal.damaged > 0 || journal.unsupported > 0 || journal.unreadable) return false;
			const decoded = decodePoisonedMemory(raw, limit);
			await recordMemoryDocument(projectRoot, decoded ? decoded.trim() : raw, limit);
			return true;
		});
	}
	return false;
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------
