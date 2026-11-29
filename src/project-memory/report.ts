/**
 * project-memory — what one consolidation pass did, and how it reads back.
 *
 * Split out of `index.ts` so the report layer (the shapes a pass returns, and the receipt sentences a
 * user reads) can be reviewed and tested apart from the pass itself and from the plugin wiring. The
 * module owns no host interface and no registration: it takes plain values and returns plain text.
 */

import path from "node:path";
import { type MissingLiterals } from "./missing-literals.js";
import { type PartialRefusalReason } from "./consolidate.js";
import { type AcceptOutcome, acceptStaleness, measureStaleness } from "./staleness-source.js";
import { ENTRY_STATE_LABEL, type EntryState } from "./entry-state.js";
import { type MemoryStates } from "./entry-states.js";
import { type StalenessFacts, stalenessClause } from "./staleness.js";
import { pick, type DocumentLanguage } from "../shared/language.js";
import { MAX_CONTEXT_CHARS, memoryDir, memoryFile, purgeLogFile } from "../shared/project-state.js";
import { PRUNE_REASON_LABEL, type PruneOutcome, formatBytes } from "./prune.js";
import { formatMemoryStatus } from "./status-report.js";
import { loadMemory } from "./memory-store.js";
import { readMemoryFileFacts } from "./status-source.js";
import { entryTid } from "./retirement.js";
import { retiresEntry } from "./entry-state.js";
import { confirmExpiry } from "./expiry-source.js";
import { sectionsFromMarkdown } from "./sections.js";
import { type FindOutcome } from "./retrieval.js";

export interface ConsolidateOptions {
	force: boolean;
	silent: boolean;
	signal?: AbortSignal | undefined;
	/**
	 * Hand this pass's write phase to the caller's durability tracker.
	 *
	 * The pass registers **only** the half that follows its model call, because a registered span that
	 * contained the model call would be awaited by that call's own checkpoint flush
	 * (`SessionWorkTracker`). Callers that do not track pass nothing.
	 */
	track?: ((work: Promise<unknown>) => void) | undefined;
}

/** What one consolidation attempt did, so the `/memory update` reply can be truthful. */
export type ConsolidateStatus = "updated" | "unchanged" | "deduped" | "failed" | "stale" | "lossy-refused" | "partial-refused" | "read-capped-refused" | "fit-capped-refused";

/**
 * What a refused reply would have lost, kept apart from the landed counts on purpose.
 *
 * A refusal stores nothing, so every count that describes landed content is 0 — folding the refused
 * reply's numbers into those fields would report a loss the stored file never suffered. They are still
 * what the user needs to act on, so they ride in their own field instead.
 */
export type RefusedLoss = {
	/** Sections that would have lost at least one entry because the document reached its cap. */
	sectionDropped: number;
	/** Entries that would have been dropped whole. */
	droppedItems: number;
	/** Characters the memory cap would have dropped from the reply itself. */
	writeCapDroppedChars: number;
};

/**
 * What one consolidation attempt did, plus the loss it caused.
 *
 * A consolidation pass loses content before the write, in places the stored document cannot show
 * afterwards: the section render drops whole entries once the document reaches its cap
 * (`sectionDropped` / `droppedItems`), with `itemTruncated` counting entries cut to the per-item cap,
 * and a write cap clips the reply or the context document on the way out. Carrying them here is what
 * lets the receipt name the mechanism and the count: without it a pass that dropped twelve entries
 * read exactly like a clean one.
 *
 * A count is 0 unless the artifact it describes actually landed. A memory render whose write was
 * refused dropped nothing from the stored file, so its counts must not be reported as a loss.
 *
 * The input side is deliberately absent: a pass whose view of a stored artifact was shortened is
 * refused before the model call (`readCappedRefused` / `fitCappedRefused`), so no landed count can
 * describe a character the model was not shown.
 */
export type ConsolidateReport = {
	status: ConsolidateStatus;
	/** True when this pass's memory landed. A receipt must never claim an artifact that did not. */
	memoryWritten: boolean;
	/** True when this pass's context landed. */
	contextWritten: boolean;
	/** Characters the landed CONTEXT.md render dropped to fit its section budgets. */
	contextDroppedChars: number;
	/**
	 * Characters the landed MEMORY.md write dropped because the reply itself exceeded the memory cap.
	 * A reply that is not a four-section bullet document never reaches the section renderer, so this
	 * cap is the only place its loss is recorded: without it such a write is completely silent.
	 */
	memoryWriteDroppedChars: number;
	/** Sections of the landed memory that lost at least one entry because the document reached its cap. */
	sectionDropped: number;
	/** Entries dropped whole from the landed memory because its character cap was full. */
	droppedItems: number;
	/** Entries of the landed memory cut to their section's per-item cap and kept. */
	itemTruncated: number;
	/**
	 * Batch V's verdict on the source bindings, present only when this pass landed a memory and the
	 * bindings could be measured. A pass that wrote nothing measured nothing, so the field stays
	 * absent rather than reporting a `0` it never earned.
	 */
	staleness?: StalenessFacts;
	/**
	 * Project-relative path of the context half that landed when it was a task document rather than
	 * `CONTEXT.md`. The receipt names this file, because "updated CONTEXT.md" would be false for a
	 * bound session — the project-level document was not touched at all.
	 */
	contextTarget?: string;
	/**
	 * What a refused reply would have lost. Set only by `lossy-refused`, and never folded into the
	 * landed counts above: tier C refuses the write, so the stored document lost none of it.
	 */
	refusedLoss?: RefusedLoss;
	/**
	 * True when batch Q2's guard refused the reply: it carried this extension's document shape but could
	 * not be merged into the stored document, so the write was skipped and `MEMORY.md` is byte-identical.
	 * Kept apart from `refusedLoss` (tier C's cap refusal) because the causes are different: naming the
	 * cap here would point the operator at a knob that has nothing to do with the refusal.
	 */
	partialRefused: boolean;
	/** Which half of the merge could not be read, when `partialRefused` is set (batch Q2). */
	partialRefusal?: PartialRefusalReason;
	/** Headings the stored document contributed to a merged partial reply (batch Q2); empty otherwise. */
	mergedFromStore?: string[];
	/** Invariants/Pitfalls entries a written reply no longer carries (batch Q2's report layer). */
	removedEntries?: { count: number; samples: string[] };
	/**
	 * Entries this pass put back verbatim because the reply dropped them and their literals vanished
	 * with them (batch AC, `lost-entry-repair.ts`). They are in the landed document — the receipt names
	 * them so a repaired pass does not read like a clean one.
	 */
	restoredEntries?: { count: number; samples: string[] };
	/** Entries the repair found lost but could not restore without exceeding the cap. */
	unrestoredEntries?: { count: number; samples: string[] };
	/**
	 * The literals the memory this pass replaced carried and the document that landed no longer
	 * mentions — the rewrite loss gate's observation half (`docs/memory-rewrite-loss-gate-spec.md`
	 * §3 A). Measured from the landed bytes, never from the reply: the write path caps the document
	 * once more, so only a read-back describes what replaced the old file. Reported and never used as
	 * a gate (§9.2: a legal rename reads as a loss, and a symbol another entry still mentions hides its
	 * own loss). Absent when this pass landed no memory, because a document that did not land replaced
	 * nothing.
	 */
	missingLiterals?: MissingLiterals;
	/**
	 * The same rewrite-loss measure, taken on the other artifact: the context document is rewritten
	 * whole on every pass and had no survival measure at all before batch AA2b. Reported only, for the
	 * same reason as the memory half — a legal rename reads as a loss — and absent when nothing landed
	 * or when there was no previous document to lose anything from.
	 */
	contextMissingLiterals?: MissingLiterals;
	/**
	 * Set by the read-cap gate: the pass was refused before any model call because a stored artifact was
	 * longer than the cap that decides what the model is shown (`maxMemoryChars` for the memory,
	 * `MAX_CONTEXT_CHARS` for the context). The reply would have been built from the shortened view and
	 * would have replaced the stored file with it, deleting the hidden characters — a loss tier C cannot
	 * see, because it measures the reply against the write cap the reply fits.
	 */
	readCappedRefused?: { cap: number; memoryHiddenChars: number; contextHiddenChars: number };
	/**
	 * Set by the output-budget gate: the pass was refused before any model call because `fitMemoryInput`
	 * could not hold both stored documents inside the output budget, so the model would have been shown a
	 * shortened view and its whole-document reply would have replaced the stored file with it. The same
	 * loss as `readCappedRefused`, cut on a different budget, so the levers differ: this one is
	 * `maxOutputTokens` (or a shorter document), never `maxMemoryChars`.
	 */
	fitCappedRefused?: { maxOutputTokens: number; memoryHiddenChars: number; contextHiddenChars: number };
};

/** The no-loss half of a report: nothing landed and nothing was dropped. */
export type ConsolidateLoss = Omit<ConsolidateReport, "status">;

export const NO_LOSS: ConsolidateLoss = {
	memoryWritten: false,
	contextWritten: false,
	contextDroppedChars: 0,
	memoryWriteDroppedChars: 0,
	sectionDropped: 0,
	droppedItems: 0,
	itemTruncated: 0,
	partialRefused: false,
};

/** A report for a status that landed no write, so it can never claim a loss. */
export function cleanReport(status: ConsolidateStatus): ConsolidateReport {
	return { status, ...NO_LOSS };
}

/**
 * The `/memory` status reply for one loaded memory. Exported for tests.
 *
 * This is only composition: the loader has already measured the document and its flags, `sections.ts`
 * knows the document's shape, and `status-source.ts` measures the store around it. The receipt's
 * wording lives in `status-report.ts`, so "what the user reads" and "what was measured" are two files
 * that can be reviewed apart — and a test can render a receipt from plain objects without touching a
 * disk.
 * @param memory - the loaded memory document and its status flags.
 * @param context - the paths and the cap this project is configured with.
 * @returns the command result.
 */
export async function memoryStatusReply(
	memory: Awaited<ReturnType<typeof loadMemory>>,
	context: { projectRoot: string; journal: string; maxMemoryChars: number },
	language: DocumentLanguage = "en",
): Promise<{ kind: "success" | "error"; text: string }> {
	return formatMemoryStatus({
		document: memory.text,
		source: memory.source,
		expectedPath: memoryFile(context.projectRoot),
		journalPath: context.journal,
		maxChars: context.maxMemoryChars,
		damaged: memory.damaged ?? 0,
		unreadable: memory.unreadable === true,
		poisoned: memory.poisoned === true,
		cappedDroppedChars: memory.cappedDroppedChars ?? 0,
		staleness: memory.text.trim() === "" ? undefined : await measureStaleness(context.projectRoot, memory.text).catch(() => undefined),
		files: await readMemoryFileFacts(context.projectRoot),
	}, language);
}

/**
 * Name what a pass gave up, mechanism by mechanism, so a lossy receipt cannot read as a clean one.
 *
 * The mechanisms are worded separately because they fail differently: the write-cap count is the
 * memory the cap dropped from the reply itself, and the drop counts are a renderer refusing to write
 * an entry whole. An empty string means the report carries no loss at all. The input side is not
 * here: a pass shown a shortened view is refused before the model call, so it lands nothing.
 * @param report - the pass result, whose counts are already filtered to what landed.
 * @returns the loss clause, or `""` when the pass was clean.
 */
function memoryLossDetail(report: ConsolidateReport, language: DocumentLanguage): string {
	const parts: string[] = [];
	if (report.memoryWriteDroppedChars > 0) {
		parts.push(pick(language,
			`回复有 ${report.memoryWriteDroppedChars} 个字符超出记忆上限，写入时被丢弃`,
			`${report.memoryWriteDroppedChars} character(s) of the reply exceeded the memory cap and were dropped on write`));
	}
	if (report.sectionDropped > 0) {
		parts.push(pick(language,
			`记忆文档达到字符上限，${report.sectionDropped} 个段落共丢弃 ${report.droppedItems} 个完整条目`,
			`${report.droppedItems} whole entry(ies) were dropped from ${report.sectionDropped} section(s) because the memory document reached its character cap`));
	}
	if (report.itemTruncated > 0) {
		parts.push(pick(language,
			`${report.itemTruncated} 个条目超出所属段落的单条上限，被截断`,
			`${report.itemTruncated} entry(ies) exceeded their section's per-item cap and were truncated`));
	}
	if (report.contextDroppedChars > 0) {
		parts.push(pick(language,
			`上下文有 ${report.contextDroppedChars} 个字符为满足段落预算被丢弃`,
			`${report.contextDroppedChars} character(s) of the context were dropped to fit its section budgets`));
	}
	return parts.join(pick(language, "；", "; "));
}

/**
 * The refused reply's own loss, as a clause that starts mid-sentence, or `""` when this pass refused
 * nothing.
 *
 * It is a separate field from `memoryLossDetail` on purpose: every count in that one describes what
 * landed, and a refused reply landed nothing. Sharing a field would have to break one contract or the
 * other, which is exactly how a refusal would end up reading like a lossy write.
 */
function refusedLossCause(report: ConsolidateReport, language: DocumentLanguage): string {
	const refused = report.refusedLoss;
	if (refused === undefined) return "";
	const parts: string[] = [];
	if (refused.sectionDropped > 0) {
		parts.push(pick(language,
			`记忆文档达到字符上限，${refused.sectionDropped} 个段落会丢弃 ${refused.droppedItems} 个完整条目`,
			`${refused.droppedItems} whole entry(ies) would have been dropped from ${refused.sectionDropped} section(s) because the memory document reached its character cap`));
	}
	if (refused.writeCapDroppedChars > 0) {
		parts.push(pick(language,
			`回复有 ${refused.writeCapDroppedChars} 个字符超出记忆上限`,
			`${refused.writeCapDroppedChars} character(s) of the reply exceeded the memory cap`));
	}
	if (parts.length === 0) return pick(language, "这份回复落盘会丢内容", "the reply would have been stored lossily");
	return pick(language,
		`这份回复落盘会丢内容（${parts.join("；")}）`,
		`the reply would have been stored lossily (${parts.join("; ")})`);
}

/**
 * Name the artifact(s) a pass wrote, so no receipt claims one that did not land.
 *
 * The files are named rather than the layer word repeated after the `Memory: ` prefix, so "both
 * landed" stays distinguishable from "only one did" without reading as `Memory: memory …`.
 */
function writtenTarget(report: ConsolidateReport, language: DocumentLanguage): string {
	// A bound session writes its task's document instead of the project-level one, and the receipt has
	// to name the file that actually changed: "CONTEXT.md" would be a landed write reported against a
	// document this pass never opened.
	const context = report.contextTarget ?? "CONTEXT.md";
	if (report.memoryWritten && report.contextWritten) return pick(language, `MEMORY.md 与 ${context}`, `MEMORY.md and ${context}`);
	return report.memoryWritten ? "MEMORY.md" : context;
}

/**
 * The `/memory update` reply for one pass result. The pass swallows its own
 * error (it is also logged to `errors.log`), so the reply must not claim success
 * for a failure or for a deduped no-op. Exported for tests.
 *
 * A loss count only ever extends the sentence, so `detail === ""` keeps meaning "what the sentence
 * names landed, and nothing was lost" — a reworded base is caught rather than silently accepted.
 * @param report - what the consolidation attempt did, including the loss it caused.
 * @returns the command result.
 */
export function memoryUpdateReply(report: ConsolidateReport, language: DocumentLanguage = "en"): { kind: "success" | "error"; text: string } {
	const detail = memoryLossDetail(report, language);
	const refused = refusedLossCause(report, language);
	if (report.status === "failed") {
		const base = pick(language, "记忆：更新失败；见 .agents/memory/errors.log。", "Memory: update failed; see .agents/memory/errors.log.");
		// A write that landed before the failure is not part of the failure; say which one survived.
		if (!report.memoryWritten && !report.contextWritten) {
			// A refusal decided before the failure is not the failure either: the memory was kept on
			// purpose, and dropping that from the receipt would report the pass as a plain error.
			return {
				kind: "error",
				text: refused === ""
					? base
					: pick(language,
						`${base} 记忆没有写入：${refused}，且一次定向重试没有修好。`,
						`${base} The memory was not written: ${refused}, and the one targeted retry did not fix it.`),
			};
		}
		const what = report.memoryWritten && report.contextWritten
			? pick(language, "记忆与上下文", "The memory and the context")
			: report.memoryWritten ? pick(language, "记忆", "The memory") : pick(language, "上下文", "The context");
		return {
			kind: "error",
			text: detail === ""
				? pick(language, `${base} ${what}已经落盘。`, `${base} ${what} had already landed.`)
				: pick(language, `${base} ${what}已经落盘，损失如下：${detail}。`, `${base} ${what} had already landed, with this loss: ${detail}.`),
		};
	}
	if (report.status === "deduped") {
		return { kind: "success", text: pick(language, "记忆：已是最新（最近刚去重）；没有重写任何内容。", "Memory: already up to date (deduped recently); nothing was rewritten.") };
	}
	if (report.status === "unchanged") {
		return { kind: "success", text: pick(language, "整理已运行，但没有产生新的记忆或上下文。", "Consolidation ran but produced no new memory or context.") };
	}
	const target = writtenTarget(report, language);
	// A refused reply is not a write: the memory changed while the reply was being built, so the newer
	// bytes stay effective, and neither artifact was published. The wording may not claim either one.
	if (report.status === "stale") {
		return {
			kind: "success",
			text: [
				pick(language, "记忆：未重写——构建本轮回复期间它被改动过。", "Memory: was not rewritten — it changed while this pass's reply was being built."),
				pick(language, "较新的记忆继续生效；再跑一次 /memory update 以从它整理。", "The newer memory stays effective; run /memory update again to consolidate from it."),
			].join("\n"),
		};
	}
	if (report.status === "partial-refused") {
		// Batch Q2's refusal: the reply was in this extension's shape but could not be merged, so writing
		// it would have replaced content this pass cannot account for. Saying "lossy" or naming the cap
		// would point at the wrong cause; the lever is the reply's shape, and a complete document (or a
		// subset of the four sections) is what unblocks it.
		// Two causes, two levers: a store that is not a four-section document can only be replaced by a
		// complete one, while a reply whose sections are not plain `- ` entries is fixed in the reply.
		// Offering the wrong one is a dead lever, so the reason decides the sentence.
		const lever = report.partialRefusal === "store-not-sections"
			? pick(language,
				"发送完整的四段文档（## Project / ## Invariants / ## Pitfalls / ## Index）以替换已存的版本。",
				"Send the complete four-section document (## Project / ## Invariants / ## Pitfalls / ## Index) to replace the stored one.")
			: pick(language,
				"改写回复，使每个段落下的每一行都是第 0 列的 `- ` 条目；或只发送四段中的一部分，其余从已存记忆合并。",
				"Rewrite the reply so every line under a section is a `- ` entry at column 0, or send a subset of the four sections to merge the rest from the stored memory.");
		return {
			kind: "success",
			text: [
				pick(language, "记忆：保持原样——回复无法并入已存的记忆。", "Memory: was kept unchanged — the reply could not be merged into the stored memory."),
				lever,
				pick(language, "合并失败的原因见 .agents/memory/errors.log。", "See .agents/memory/errors.log for the merge failure."),
			].join("\n"),
		};
	}
	if (report.status === "read-capped-refused") {
		// A refusal decided before the model call: the pass was shown only part of a stored artifact, and
		// writing a reply built from that view would have deleted the rest. The advice must follow the
		// side that was cut — `maxMemoryChars` cannot raise the context read cap (it is a constant), and
		// shortening the memory cannot un-cut the context, so a single generic lever would be a dead one.
		const refused = report.readCappedRefused;
		const hidden: string[] = [];
		const levers: string[] = [];
		if (refused !== undefined && refused.memoryHiddenChars > 0) {
			hidden.push(pick(language,
				`已存记忆中 ${refused.memoryHiddenChars} 个字符（其 ${refused.cap} 字符上限）`,
				`${refused.memoryHiddenChars} character(s) of the stored memory (its ${refused.cap}-character cap)`));
			levers.push(pick(language,
				"把 maxMemoryChars 抬到已存记忆长度之上，或缩短那份文档",
				"raise maxMemoryChars above the stored memory's length, or shorten that document"));
		}
		if (refused !== undefined && refused.contextHiddenChars > 0) {
			hidden.push(pick(language,
				`已存上下文中 ${refused.contextHiddenChars} 个字符（其 ${MAX_CONTEXT_CHARS} 字符读取上限）`,
				`${refused.contextHiddenChars} character(s) of the stored context (its ${MAX_CONTEXT_CHARS}-character read cap)`));
			levers.push(pick(language, "缩短 CONTEXT.md", "shorten CONTEXT.md"));
		}
		const what = hidden.length > 0 ? hidden.join(pick(language, " 和 ", " and ")) : pick(language, "已存文档的一部分", "part of the stored memory");
		const lever = levers.length > 0 ? levers.join(pick(language, "；", "; ")) : pick(language, "调高 maxMemoryChars", "raise maxMemoryChars");
		return {
			kind: "success",
			text: [
				pick(language, "记忆：保持原样——本轮没有运行。", "Memory: was kept unchanged — the pass did not run."),
				pick(language,
					`${what}会对模型隐藏，而用这份缩短视图构建的回复会用它替换已存文件。`,
					`${what} would have been hidden from the model, and a reply built from that shortened view would have replaced the stored file with it.`),
				pick(language, `解除办法：${lever}，然后再跑一次 /memory update。`, `To unblock: ${lever}, then run /memory update again.`),
			].join("\n"),
		};
	}
	if (report.status === "fit-capped-refused") {
		// The read caps were satisfied, so `maxMemoryChars` cannot be the lever here: the documents are
		// within both read caps and the output budget still cannot hold them whole. Naming the memory cap
		// would send the operator to a knob that cannot buy the pass a token, which is the dead-lever
		// failure the read-cap receipt was written to avoid — on the other side of the same budget.
		const refused = report.fitCappedRefused;
		const hidden: string[] = [];
		const levers: string[] = [];
		if (refused !== undefined && refused.memoryHiddenChars > 0) {
			hidden.push(pick(language, `已存记忆中 ${refused.memoryHiddenChars} 个字符`, `${refused.memoryHiddenChars} character(s) of the stored memory`));
			levers.push(pick(language, "缩短 MEMORY.md", "shorten MEMORY.md"));
		}
		if (refused !== undefined && refused.contextHiddenChars > 0) {
			hidden.push(pick(language, `已存上下文中 ${refused.contextHiddenChars} 个字符`, `${refused.contextHiddenChars} character(s) of the stored context`));
			levers.push(pick(language, "缩短 CONTEXT.md", "shorten CONTEXT.md"));
		}
		const what = hidden.length > 0 ? hidden.join(pick(language, " 和 ", " and ")) : pick(language, "已存文档的一部分", "part of the stored documents");
		const budget = refused !== undefined
			? pick(language, `${refused.maxOutputTokens} token 的输出预算`, `the ${refused.maxOutputTokens}-token output budget`)
			: pick(language, "输出预算", "the output budget");
		const lever = levers.length > 0
			? pick(language, `调高 maxOutputTokens，或${levers.join(pick(language, "并", " and "))}`, `raise maxOutputTokens, or ${levers.join(" and ")}`)
			: pick(language, "调高 maxOutputTokens", "raise maxOutputTokens");
		return {
			kind: "success",
			text: [
				pick(language, "记忆：保持原样——本轮没有运行。", "Memory: was kept unchanged — the pass did not run."),
				pick(language,
					`${budget}装不下两份已存文档，${what}会对模型隐藏；用这份缩短视图构建的回复会用它替换已存文件。`,
					`${budget} cannot hold both stored documents, and ${what} would have been hidden from the model; a reply built from that shortened view would have replaced the stored file with it.`),
				pick(language, `解除办法：${lever}，然后再跑一次 /memory update。`, `To unblock: ${lever}, then run /memory update again.`),
			].join("\n"),
		};
	}
	if (report.status === "lossy-refused") {
		// A refusal is neither a failure nor a write: the stored memory is byte-identical, and the reply
		// is named through its own counts so the operator can act (usually by raising `maxMemoryChars`).
		// Both artifacts are withheld with the refusal, so no landed count can describe this pass.
		// The pass itself is cached for `forceDedupeMs`, so an immediate re-run can only re-report this
		// refusal; the lever that actually gives the reply room is the cap.
		return {
			kind: "success",
			text: [
				pick(language, "记忆：保持原样——这份回复会丢内容。", "Memory: was kept unchanged — the reply would have lost content."),
				pick(language, `${refused}；一次定向重试没有修好。`, `${refused}; the one targeted retry did not fix it.`),
				pick(language, "调高 maxMemoryChars，或稍后重试本轮，给回复更多空间。", "Raise maxMemoryChars, or retry the pass later, to give the reply more room."),
			].join("\n"),
		};
	}
	// One fact per line, and the numbers stay on the first one. The client folds a receipt into a single
	// ellipsized row and offers the expandable body only when the text contains a newline; the loss
	// counters used to trail four long sentences, so the clip ate them and there was no body to open.
	// The verdict plus the counts is what a reader needs at a glance; each sentence and sample follows.
	const counts: string[] = [];
	if (report.missingLiterals !== undefined && report.missingLiterals.count > 0) counts.push(pick(language, `缺失字面量 ${report.missingLiterals.count}`, `missing literals ${report.missingLiterals.count}`));
	if (report.restoredEntries !== undefined && report.restoredEntries.count > 0) counts.push(pick(language, `补回 ${report.restoredEntries.count}`, `restored ${report.restoredEntries.count}`));
	if (report.unrestoredEntries !== undefined && report.unrestoredEntries.count > 0) counts.push(pick(language, `未补回 ${report.unrestoredEntries.count}`, `not restored ${report.unrestoredEntries.count}`));
	if (report.contextMissingLiterals !== undefined && report.contextMissingLiterals.count > 0) counts.push(pick(language, `上下文缺失 ${report.contextMissingLiterals.count}`, `context missing ${report.contextMissingLiterals.count}`));
	const headText = detail === ""
		? pick(language, `记忆：已更新 ${target}`, `Memory: updated ${target}`)
		: pick(language, `记忆：已更新 ${target}，但重写有损`, `Memory: updated ${target}, but the rewrite was lossy`);
	const head = `${headText}${counts.length > 0 ? ` · ${counts.join(" · ")}` : ""}.`;
	const lines: string[] = [head];
	if (detail !== "") lines.push(pick(language, `重写损失：${detail}。`, `Rewrite loss: ${detail}.`));
	// The verdict is its own line: it describes the sources, not the write, and a pass that measured
	// nothing must not borrow the write's certainty. Only a verdict that judged something earns a line:
	// "stale 0 (no entry cites a bound file)" on every update would teach the reader to skip it.
	if (report.staleness !== undefined && report.staleness.checked && report.staleness.bound > 0) {
		lines.push(pick(language,
			`来源绑定：${stalenessClause(report.staleness, language)}。`,
			`Source bindings: ${stalenessClause(report.staleness, language)}.`));
	}
	// The rewrite loss gate's sentence: `detail` reports structure, so a document regenerated in
	// condensed wording lands with a clean detail while facts leave. This is the only receipt line that
	// names that loss. Two samples here and `MISSING_LITERAL_SAMPLES` in `errors.log`: the count is the
	// evidence, the log is where to look. `count > 0` implies at least one sample, so the parenthetical
	// cannot be empty.
	if (report.missingLiterals !== undefined && report.missingLiterals.count > 0) {
		lines.push(pick(language,
			`缺失字面量：上一版记忆里的 ${report.missingLiterals.count} 个反引号字面量已不再出现（例如 ${report.missingLiterals.samples.slice(0, 2).join(" | ")}）。`,
			`Missing literals: ${report.missingLiterals.count} backticked literal(s) the previous memory carried no longer appear (e.g. ${report.missingLiterals.samples.slice(0, 2).join(" | ")}).`));
	}
	// The repair's own line: a pass that silently dropped an entry and had it put back is not a clean
	// pass, and the reader needs to know the document grew without the model saying so. It never appears
	// together with `unrestored` for the same entries.
	if (report.restoredEntries !== undefined && report.restoredEntries.count > 0) {
		lines.push(pick(language,
			`补回：回复曾丢掉的 ${report.restoredEntries.count} 个条目（例如 ${report.restoredEntries.samples.slice(0, 2).join(" | ")}）。`,
			`Restored: ${report.restoredEntries.count} entry(ies) the reply had dropped (e.g. ${report.restoredEntries.samples.slice(0, 2).join(" | ")}).`));
	}
	if (report.unrestoredEntries !== undefined && report.unrestoredEntries.count > 0) {
		lines.push(pick(language,
			`未补回：回复丢掉的 ${report.unrestoredEntries.count} 个条目在 cap 下放不回（例如 ${report.unrestoredEntries.samples.slice(0, 2).join(" | ")}）。`,
			`Not restored: ${report.unrestoredEntries.count} entry(ies) the reply dropped did not fit back under the cap (e.g. ${report.unrestoredEntries.samples.slice(0, 2).join(" | ")}).`));
	}
	// The context half of the same measure. It names the document it came from because `/memory update`
	// answers for both artifacts, and a bound session writes a task document instead of `CONTEXT.md`.
	if (report.contextMissingLiterals !== undefined && report.contextMissingLiterals.count > 0) {
		lines.push(pick(language,
			`上下文缺失字面量：上一版 ${report.contextTarget ?? "CONTEXT.md"} 里的 ${report.contextMissingLiterals.count} 个反引号字面量已不再出现（例如 ${report.contextMissingLiterals.samples.slice(0, 2).join(" | ")}）。`,
			`Context missing literals: ${report.contextMissingLiterals.count} backticked literal(s) the previous ${report.contextTarget ?? "CONTEXT.md"} carried no longer appear (e.g. ${report.contextMissingLiterals.samples.slice(0, 2).join(" | ")}).`));
	}
	return { kind: "success", text: lines.join("\n") };
}

/**
 * The `/memory prune` reply for one cleaning run. Exported for tests.
 *
 * A preview and an applied run answer different questions and must never read alike: the preview
 * exists so a user can see what would leave the directory before anything does, and the applied
 * receipt has to name the archive, because that tarball is the only way back.
 * @param outcome - what the cleaning channel planned and what it did.
 * @param projectRoot - the project root, for paths relative to it.
 * @returns the command result.
 */
export function memoryPruneReply(outcome: PruneOutcome, projectRoot: string, language: DocumentLanguage = "en"): { kind: "success" | "error"; text: string } {
	const memory = path.relative(projectRoot, memoryDir(projectRoot)) || memoryDir(projectRoot);
	const size = formatBytes(outcome.plan.bytes);
	// One fact per line: the client folds a receipt into a single ellipsized row and only offers the
	// expandable body when the text contains a newline, so a one-line prune report was both clipped and
	// impossible to open. The verdict leads; the file list and the remedy follow.
	const candidateLines = outcome.plan.candidates
		.slice(0, 8)
		// The reason is a closed vocabulary, so the receipt translates it and `purge.log` keeps the
		// machine spelling. Chinese punctuation is full-width here; the ` · ` inside a line is shared.
		.map((candidate) => {
			// A reason with no label prints as stored rather than as `undefined`: the map is a
			// vocabulary, and a value it does not know is a value this receipt must not invent.
			const reason = PRUNE_REASON_LABEL[language][candidate.reason] ?? candidate.reason;
			return pick(
				language,
				`  ${candidate.name}（${reason}，${formatBytes(candidate.bytes)}）`,
				`  ${candidate.name} (${reason}, ${formatBytes(candidate.bytes)})`,
			);
		});
	const hidden = outcome.plan.candidates.length - candidateLines.length;
	const more = hidden > 0 ? [`  ${pick(language, `… 另有 ${hidden} 个`, `… and ${hidden} more`)}`] : [];
	const trash = outcome.trash === undefined ? undefined : path.relative(projectRoot, outcome.trash) || outcome.trash;
	const log = path.relative(projectRoot, purgeLogFile(projectRoot)) || purgeLogFile(projectRoot);
	if (outcome.status === "failed") {
		// Fail closed: the archive is written before the first removal, so a failure here means the
		// directory is untouched. Say that, and do not imply a partial cleanup.
		return {
			kind: "error",
			text: [
				pick(language,
					`记忆清理：没有删除任何东西——${outcome.error ?? "字节无法归档"}。`,
					`Memory prune: nothing was deleted — ${outcome.error ?? "the bytes could not be archived"}.`),
				pick(language,
					`计划的 ${outcome.plan.candidates.length} 个文件（${size}）仍在 ${memory}；没有记录任何文件被移除。`,
					`The ${outcome.plan.candidates.length} planned file(s) (${size}) are still in ${memory}; nothing was logged as removed.`),
			].join("\n"),
		};
	}
	if (outcome.status === "nothing") {
		return {
			kind: "success",
			text: [
				pick(language, "记忆清理：没有需要清理的东西。", "Memory prune: nothing to clean."),
				pick(language,
					"保留规则：备份保留最新 3 份，归档日志与遗留的日志临时文件保留 90 天，errors.log 超过 1 MB 截断，技能候选保留 60 天。",
					"The retention rules: backups keep the newest 3, archived journals and stray journal temporaries are kept 90 days, errors.log is truncated above 1 MB, skill candidates for 60 days."),
			].join("\n"),
		};
	}
	if (outcome.status === "preview") {
		return {
			kind: "success",
			text: [
				pick(language,
					`记忆清理：${outcome.plan.candidates.length} 个文件、${size}，可从 ${memory} 清理。`,
					`Memory prune: ${outcome.plan.candidates.length} file(s), ${size}, could be cleaned from ${memory}.`),
				...candidateLines,
				...more,
				pick(language,
					`没有删除任何东西；/memory prune --apply 会先把字节归档到 ${memory}/trash/<date>.tar，再删除，并向 ${log} 追加一行。`,
					`Nothing was deleted; /memory prune --apply removes them after archiving the bytes to ${memory}/trash/<date>.tar and appending one line to ${log}.`),
			].join("\n"),
		};
	}
	const actions: string[] = [];
	if (outcome.removed > 0) actions.push(pick(language, `移除 ${outcome.removed} 个文件`, `removed ${outcome.removed} file(s)`));
	if (outcome.truncated > 0) actions.push(pick(language, `就地截断 ${outcome.truncated} 个文件`, `truncated ${outcome.truncated} file(s) in place`));
	const did = actions.join(pick(language, "、", " and "));
	if (outcome.status === "partial") {
		return {
			kind: "success",
			text: [
				pick(language,
					`记忆清理：计划 ${outcome.plan.candidates.length} 个（${size}），实际${did}；${outcome.failed} 个文件无法清理${outcome.error === undefined ? "" : `（${outcome.error}）`}。`,
					`Memory prune: ${did} of ${outcome.plan.candidates.length} planned (${size}); ${outcome.failed} file(s) could not be cleaned${outcome.error === undefined ? "" : ` (${outcome.error})`}.`),
				pick(language,
					`离开的字节已归档在 ${trash}；向 ${log} 追加了一行。`,
					`The bytes that left are archived in ${trash}; one line was appended to ${log}.`),
			].join("\n"),
		};
	}
	return {
		kind: "success",
		text: [
			pick(language, `记忆清理：${did}（${size}）。`, `Memory prune: ${did} (${size}).`),
			pick(language, `字节已归档在 ${trash}；向 ${log} 追加了一行。`, `Bytes archived in ${trash}; one line appended to ${log}.`),
		].join("\n"),
	};
}

/** How many entries a reconciliation receipt lists before it stops being a receipt. */
const MAX_RECONCILE_LINES = 10;

/** What one acceptance did. A flat union: every branch is a different sentence and a different next move. */
type AcceptResult =
	| { readonly kind: "content-stale"; readonly outcome: AcceptOutcome }
	| { readonly kind: "confirmed"; readonly reason: EntryState }
	| { readonly kind: "healthy" }
	| { readonly kind: "retirable"; readonly state: EntryState }
	| { readonly kind: "unknown-entry" }
	| { readonly kind: "unreadable-store" };

/**
 * Accept one entry's current state: the single exit, dispatched by what the arbiter says.
 *
 * `content-stale` is cleared by re-baselining fingerprints; `task-closed` and `version-shipped` have no
 * fingerprint to refresh, so they are cleared by recording that a human confirmed the entry. A
 * retirable state is refused on purpose — the remedy there is the retirement pass, and accepting it
 * would keep an entry the document already superseded.
 * @param projectRoot - the project the sidecar lives in.
 * @param text - the loaded memory document.
 * @param states - the arbiter's verdict, already computed for this document.
 * @param tid - the entry id the user named.
 * @returns what happened, for the receipt.
 */
export async function acceptEntryState(
	projectRoot: string,
	text: string,
	states: MemoryStates,
	tid: string,
): Promise<AcceptResult> {
	if (!states.checked) return { kind: "unreadable-store" };
	if (!states.entries.some((entry) => entry.tid === tid) && !(await documentHasEntry(text, tid))) return { kind: "unknown-entry" };
	const found = states.entries.find((entry) => entry.tid === tid);
	if (found === undefined) return { kind: "healthy" };
	if (retiresEntry(found.state)) return { kind: "retirable", state: found.state };
	if (found.state === "content-stale") return { kind: "content-stale", outcome: await acceptStaleness(projectRoot, text, tid) };
	await confirmExpiry(projectRoot, tid, found.state);
	return { kind: "confirmed", reason: found.state };
}

/** True when the document carries this id at all, which "healthy" and "no such entry" must not conflate. */
async function documentHasEntry(text: string, tid: string): Promise<boolean> {
	const sections = sectionsFromMarkdown(text);
	if (sections === undefined) return false;
	for (const key of Object.keys(sections) as (keyof typeof sections)[]) {
		for (const entry of sections[key]) if (entryTid(entry) === tid) return true;
	}
	return false;
}

/**
 * The `/memory reconcile` reply: every entry the arbiter will not call healthy, with its reason.
 *
 * The first line carries the count on purpose — the client folds a command card to one ellipsized line,
 * so a payload below it would be unreadable without expanding the card. Each line names the entry, the
 * state, and the evidence; an id alone gives the reader nothing to confirm.
 * @param states - the arbiter's verdict for the document.
 * @param context - the read-cap count, so a truncated view is named instead of implied complete.
 * @returns the command result.
 */
export function memoryReconcileReply(
	states: MemoryStates,
	context: { cappedDroppedChars: number },
	language: DocumentLanguage = "en",
): { kind: "success" | "error"; text: string } {
	const hidden = context.cappedDroppedChars > 0
		? pick(language,
			`\n读取上限隐藏了 ${context.cappedDroppedChars} 个字符，因此该位置之后的条目没有被判定。`,
			`\nThe read cap hid ${context.cappedDroppedChars} character(s), so entries past that point were not judged.`)
		: "";
	if (!states.checked) {
		return {
			kind: "error",
			text: pick(language,
				`记忆核对：未知——条目侧车或记忆文档读不出来，因此没有判定任何条目。${hidden}`,
				`Memory reconcile: unknown — the entry sidecar or the memory document could not be read, so nothing was judged.${hidden}`),
		};
	}
	if (states.entries.length === 0) {
		return {
			kind: "success",
			text: pick(language,
				`记忆核对：没有条目需要复查——${states.total} 个条目全部健康。${hidden}`,
				`Memory reconcile: no entry has a reason to re-verify — all ${states.total} entr${states.total === 1 ? "y is" : "ies are"} healthy.${hidden}`),
		};
	}
	const lines = states.entries
		.slice(0, MAX_RECONCILE_LINES)
		.map((entry) => `  ${entry.tid} — ${ENTRY_STATE_LABEL[language][entry.state]} — ${entry.detail}`);
	const more = states.entries.length > MAX_RECONCILE_LINES
		? pick(language,
			`\n  … 另有 ${states.entries.length - MAX_RECONCILE_LINES} 个`,
			`\n  … and ${states.entries.length - MAX_RECONCILE_LINES} more`)
		: "";
	const count = states.entries.length;
	return {
		kind: "success",
		text: pick(language,
			`记忆核对：${count} / ${states.total} 个条目需要复查——这是「未被验证」，不一定是错的。\n${lines.join("\n")}${more}\n/memory reconcile --accept <id> 记录你确认过某一条；其余由整理 pass 改写。${hidden}`,
			`Memory reconcile: ${count} of ${states.total} entr${count === 1 ? "y has" : "ies have"} a reason to re-verify — the claim is unverified, not necessarily wrong.\n${lines.join("\n")}${more}\n/memory reconcile --accept <id> records that you confirmed one; a pass rewrites the rest.${hidden}`),
	};
}

/**
 * The `/memory reconcile --accept <id>` reply.
 *
 * Every refusal is a different cause and says which, because the reader's next move differs: a missing
 * anchor or a superseded entry is the retirement pass's business, an unreadable file must not be frozen
 * as truth, and a raced acceptance only needs to be run again.
 * @param result - what the acceptance did.
 * @param tid - the entry id the user named.
 * @returns the command result.
 */
export function memoryAcceptReply(result: AcceptResult, tid: string, language: DocumentLanguage = "en"): { kind: "success" | "error"; text: string } {
	if (result.kind === "confirmed") {
		return {
			kind: "success",
			// Verdict first, cause second: the folded summary shows the first line only, and the cause is
			// the part a reader can act on.
			text: pick(language,
				`记忆核对：已接受 ${tid}——记录了你确认过它。\n「${ENTRY_STATE_LABEL[language][result.reason]}」不再上报；同一条目的其他原因仍会上报。`,
				`Memory reconcile: accepted ${tid} — recorded that you confirmed it.\n"${ENTRY_STATE_LABEL[language][result.reason]}" stops being reported; any other reason for the same entry still is.`),
		};
	}
	if (result.kind === "healthy") {
		return { kind: "success", text: pick(language, `记忆核对：条目 ${tid} 没有需要复查的理由。`, `Memory reconcile: entry ${tid} has no reason to re-verify.`) };
	}
	if (result.kind === "unknown-entry") {
		return {
			kind: "error",
			text: pick(language,
				`记忆核对：这份记忆里没有条目 ${tid}。\n运行 /memory reconcile 列出带复查理由的条目。`,
				`Memory reconcile: no entry ${tid} in this memory.\nRun /memory reconcile to list the entries that carry a reason.`),
		};
	}
	if (result.kind === "retirable") {
		return {
			kind: "error",
			text: pick(language,
				`记忆核对：条目 ${tid} 的状态是 ${ENTRY_STATE_LABEL[language][result.state]}——该状态由退役引擎负责。\n运行 /memory update，而不是接受它。`,
				`Memory reconcile: entry ${tid} is ${ENTRY_STATE_LABEL[language][result.state]} — the retirement engine owns that state.\nRun /memory update instead of accepting it.`),
		};
	}
	if (result.kind === "unreadable-store") {
		return { kind: "error", text: pick(language, "记忆核对：记忆文档或其条目侧车读不出来；没有改动任何东西。", "Memory reconcile: the memory document or its entry sidecar could not be read; nothing was changed.") };
	}
	const outcome = result.outcome;
	switch (outcome.status) {
		case "accepted":
			return {
				kind: "success",
				text: pick(language,
					`记忆核对：已接受 ${tid}——${outcome.paths.length} 个改动的文件已重建基线。\n${outcome.paths.join(", ")}；该条不再被上报为过期。`,
					`Memory reconcile: accepted ${tid} — ${outcome.paths.length} changed file(s) re-baselined.\n${outcome.paths.join(", ")}; this entry stops being reported as stale.`),
			};
		case "unknown-entry":
			return { kind: "error", text: pick(language, `记忆核对：这份记忆里没有条目 ${tid}。`, `Memory reconcile: no entry ${tid} in this memory.`) };
		case "no-binding":
			return { kind: "error", text: pick(language, `记忆核对：条目 ${tid} 没有引用任何可检查的文件，因此没有可接受的基线。`, `Memory reconcile: entry ${tid} cites no checkable file, so it has no baseline to accept.`) };
		case "not-stale":
			return { kind: "success", text: pick(language, `记忆核对：条目 ${tid} 没有过期；它的基线与引用的每个文件都一致。`, `Memory reconcile: entry ${tid} is not stale; its baseline already matches every file it cites.`) };
		case "anchor-missing":
			return {
				kind: "error",
				text: pick(language,
					`记忆核对：条目 ${tid} 引用的文件已不存在（${outcome.paths.join(", ")}）。\n这是锚点漂移，会退役该条目——运行 /memory update，而不是接受它。`,
					`Memory reconcile: entry ${tid} cites a file that no longer exists (${outcome.paths.join(", ")}).\nThat is anchor drift, which retires the entry — run /memory update instead of accepting it.`),
			};
		case "unreadable":
			return {
				kind: "error",
				text: pick(language,
					`记忆核对：条目 ${tid} 引用的文件读不出来（${outcome.paths.join(", ")}）。\n基线不会从未读取的状态写入。`,
					`Memory reconcile: entry ${tid} cites a file that could not be read (${outcome.paths.join(", ")}).\nA baseline is not written from an unread state.`),
			};
		case "unreadable-store":
			return { kind: "error", text: pick(language, "记忆核对：记忆文档或其条目侧车读不出来；没有改动任何东西。", "Memory reconcile: the memory document or its entry sidecar could not be read; nothing was changed.") };
		case "raced":
			return { kind: "error", text: pick(language, `记忆核对：条目 ${tid} 在接受过程中被改动，因此什么都没写。再运行一次该命令。`, `Memory reconcile: entry ${tid} changed while it was being accepted, so nothing was written. Run the command again.`) };
	}
}

/** The `/memory find` usage sentence, for a query that is only whitespace. */
export function memoryFindUsage(language: DocumentLanguage = "en"): string {
	return pick(
		language,
		"用法：/memory find <关键词>\n返回命中条目（段 · id · 标题），按标题与正文的匹配排序。",
		"Usage: /memory find <keyword>\nPrints matching entries (section · id · title), ranked by title and body matches.",
	);
}

/**
 * The `/memory find <keyword>` reply.
 *
 * The first line carries the total, because the printed rows are capped at
 * five rows: a reader who sees five lines must still learn that thirty more
 * exist. The three zero states are different facts and get different sentences — no catalog, a
 * catalog that predates the document, and a query with no hit — since the next move differs for
 * each (run `/memory update`, run it again, or rephrase).
 * @param outcome - the ranking, or why there is none.
 * @param query - the user's raw query, echoed so a typo is visible.
 * @param language - the receipt's resolved language.
 * @returns the command result.
 */
export function memoryFindReply(outcome: FindOutcome, query: string, language: DocumentLanguage = "en"): { kind: "success" | "error"; text: string } {
	if (outcome.state === "missing") {
		return {
			kind: "error",
			text: pick(
				language,
				"记忆检索：目录尚未建立——先跑 /memory update（或重启宿主）再查。",
				"Memory find: no catalog yet — run /memory update (or restart the host) first.",
			),
		};
	}
	if (outcome.state === "stale") {
		return {
			kind: "error",
			text: pick(
				language,
				"记忆检索：目录已过期（MEMORY.md 比目录新，或目录损坏）——先跑 /memory update 重建。",
				"Memory find: the catalog is stale (MEMORY.md is newer, or the catalog is corrupt) — run /memory update to rebuild it.",
			),
		};
	}
	if (outcome.state === "unparseable") {
		return {
			kind: "error",
			text: pick(
				language,
				"记忆检索：MEMORY.md 不在四段语法内（存在非 `- ` 行），建不出目录；先把文档修成四段。",
				"Memory find: MEMORY.md is not in the four-section grammar (it carries a non-`- ` line), so no catalog can describe it; repair the document first.",
			),
		};
	}
	if (outcome.total === 0) {
		return { kind: "success", text: pick(language, `记忆检索：无命中「${query}」。`, `Memory find: no matches for "${query}".`) };
	}
	const head = pick(
		language,
		`记忆检索：${outcome.total} 条命中，显示前 ${outcome.hits.length} 条：`,
		`Memory find: ${outcome.total} match(es); showing the first ${outcome.hits.length}:`,
	);
	const rows = outcome.hits.map((hit) => `- ${hit.section} · ${hit.id === "" ? "(no id)" : hit.id} · ${hit.title}`);
	return { kind: "success", text: `${head}\n${rows.join("\n")}` };
}
