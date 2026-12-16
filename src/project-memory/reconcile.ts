/**
 * The manual exits from the seven entry states: `--accept`, `doubt`, and the receipts that report them.
 *
 * Split out of `report.ts` when that file crossed `RULES.md` 3.2's 900-line line; the seam is ownership,
 * not length: `report.ts` reports what a consolidation pass did, while everything here answers "what may
 * a human decide about one entry, and how does the document read afterwards". Both accept and doubt go
 * through the sidecar under `withMemoryLock`; neither touches the memory document itself.
 */

import { counted, pick, type DocumentLanguage } from "../shared/language.js";
import { type MemoryStates } from "./entry-states.js";
import { memoryFile } from "../shared/project-state.js";
import { withMemoryLock } from "../shared/lock.js";
import { backupMemoryBeforeWrite, recordMemoryDocument, recordMemoryOps } from "./memory-store.js";
import { pruneSidecar, updateEntrySidecar } from "./entry-sidecar.js";
import { appendTombstones } from "./retired.js";
import { type MemorySections, renderMemoryDocument, sectionsFromMarkdown } from "./sections.js";
import { ENTRY_STATE_LABEL, type EntryState, retiresEntry } from "./entry-state.js";
import { type AcceptOutcome, acceptStaleness } from "./staleness-source.js";
import { confirmExpiry, withdrawConfirmations } from "./expiry-source.js";
import { documentIds, entryTid, stripEntryTid } from "./retirement.js";
import { findViewEntry, readMemoryViews, type MemoryViewEntry, type MemoryViewProblem } from "./views.js";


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

/** What one doubt did. A flat union: each branch is one sentence and one next move. */
type DoubtResult =
	| { readonly kind: "withdrawn"; readonly reasons: readonly string[] }
	| { readonly kind: "nothing-confirmed"; readonly state: EntryState }
	| { readonly kind: "unknown-entry" }
	| { readonly kind: "unreadable-store" };

/**
 * Withdraw this entry's confirmations: the inverse of `acceptEntryState`, and its only undo.
 *
 * It refuses exactly two things, both because the answer would be a lie: an unreadable document or
 * sidecar (nothing can be said about what was confirmed), and an id the document does not carry (a
 * different fact from "confirmed nothing"). A healthy entry is *not* refused — it simply has nothing
 * to withdraw, and the receipt says so.
 * @param projectRoot - the project whose sidecar is written.
 * @param text - the loaded memory document.
 * @param states - the arbiter's verdict, already computed for this document.
 * @param tid - the entry id the user named.
 * @returns what happened, for the receipt.
 */
export async function doubtEntryState(
	projectRoot: string,
	text: string,
	states: MemoryStates,
	tid: string,
): Promise<DoubtResult> {
	if (!states.checked) return { kind: "unreadable-store" };
	const found = states.entries.find((entry) => entry.tid === tid);
	if (found === undefined && !(await documentHasEntry(text, tid))) return { kind: "unknown-entry" };
	const reasons = await withdrawConfirmations(projectRoot, tid);
	if (reasons.length === 0) return { kind: "nothing-confirmed", state: found?.state ?? "healthy" };
	return { kind: "withdrawn", reasons };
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

/**
 * The `/memory doubt <id>` reply.
 *
 * The first line carries the payload — how many confirmations went and for which entry — because the
 * client folds a command card to one line. The withdrawn reasons are printed as the states they were
 * recorded under, so the reader sees exactly which reports come back on the next reconcile.
 * @param result - what the doubt did.
 * @param tid - the entry id the user named.
 * @param language - the receipt's resolved language.
 * @returns the command result.
 */
export function memoryDoubtReply(result: DoubtResult, tid: string, language: DocumentLanguage = "en"): { kind: "success" | "error"; text: string } {
	/** A stored reason is a state token; an unknown one is printed as it was found, never guessed. */
	const label = (reason: string): string => ENTRY_STATE_LABEL[language][reason as EntryState] ?? reason;
	if (result.kind === "withdrawn") {
		return {
			kind: "success",
			text: pick(language,
				`记忆质疑 ${tid}：撤销了 ${result.reasons.length} 条确认。\n${result.reasons.map(label).join("、")}；正文、条目 id 与基线都没动，所以下一次 /memory reconcile 会重新上报这些状态。`,
				`Memory doubt ${tid}: withdrew ${result.reasons.length} ${counted(language, result.reasons.length, "confirmation", "confirmations", "confirmation")}.\n${result.reasons.map(label).join(", ")}; the body, its id and the baseline are untouched, so the next /memory reconcile reports them again.`),
		};
	}
	if (result.kind === "nothing-confirmed") {
		return {
			kind: "success",
			text: pick(language,
				`记忆质疑 ${tid}：没有确认可撤销（它现在是「${ENTRY_STATE_LABEL[language][result.state]}」）。`,
				`Memory doubt ${tid}: nothing confirmed to withdraw (it is "${ENTRY_STATE_LABEL[language][result.state]}" now).`),
		};
	}
	if (result.kind === "unknown-entry") {
		return {
			kind: "error",
			text: pick(language,
				`记忆质疑：这份记忆里没有条目 ${tid}。\n运行 /memory reconcile 列出带复查理由的条目。`,
				`Memory doubt: no entry ${tid} in this memory.\nRun /memory reconcile to list the entries that carry a reason.`),
		};
	}
	return { kind: "error", text: pick(language, "记忆质疑：记忆文档或其条目侧车读不出来；没有改动任何东西。", "Memory doubt: the memory document or its entry sidecar could not be read; nothing was changed.") };
}

/** What one manual retirement did. */
type RetireResult =
	| { readonly kind: "retired"; readonly title: string; readonly tombstoned: boolean; readonly tier?: "archive" }
	| { readonly kind: "unknown-entry" }
	| { readonly kind: "ambiguous-entry" }
	| { readonly kind: "unreadable-store" }
	| { readonly kind: "unavailable"; readonly problem: MemoryViewProblem }
	| { readonly kind: "no-room" }
	| { readonly kind: "refused-write" };

/**
 * Move one entry out of the document and leave a tombstone: the manual form of what a pass does by rule.
 *
 * The rules are the pass's, reused rather than re-implemented: the write goes through
 * `recordMemoryDocument` under `withMemoryLock` after a backup (so the journal stays the authority and
 * the render is a projection of it), the sidecar is pruned to the ids that landed, and the tombstone is
 * the prompt block that stops the fact from being written back. Two refusals are load-bearing: a render
 * that would drop a *different* entry is `no-room` (a retire removes exactly one entry), and a journal
 * that changed under the read is `refused-write` (the newer document wins).
 * @param projectRoot - the project whose memory is written.
 * @param text - the loaded memory document.
 * @param tid - the entry id to retire.
 * @param limit - the legacy character cap, the project's `maxMemoryChars`.
 * @param coreLimit - the v1 core view's budget (`coreChars`).
 * @returns what happened, for the receipt.
 */
export async function retireEntry(projectRoot: string, text: string, tid: string, limit: number, opLog: boolean = false, coreLimit: number = limit): Promise<RetireResult> {
	const sections = sectionsFromMarkdown(text);
	if (sections === undefined) return { kind: "unreadable-store" };
	let removed: string | undefined;
	const next = { ...sections };
	for (const key of Object.keys(sections) as (keyof MemorySections)[]) {
		const hit = sections[key].find((entry) => entryTid(entry) === tid);
		if (hit === undefined) continue;
		removed = hit;
		next[key] = sections[key].filter((entry) => entry !== hit);
		break;
	}
	if (removed === undefined) return { kind: "unknown-entry" };
	const render = renderMemoryDocument(next, coreLimit);
	// A retire removes one entry. If the smaller document cannot carry the rest, the budget would take
	// a second one — that is a pass's decision, not a command's.
	const expected = documentIds(next);
	const landed = sectionsFromMarkdown(render.text);
	const kept = landed === undefined ? new Set<string>() : documentIds(landed);
	if (render.sectionDropped > 0 || render.droppedItems > 0 || render.itemTruncated > 0 || [...expected].some((id) => !kept.has(id))) {
		return { kind: "no-room" };
	}
	let written = false;
	await withMemoryLock(memoryFile(projectRoot), async () => {
		await backupMemoryBeforeWrite(memoryFile(projectRoot));
		const result = await recordMemoryDocument(projectRoot, render.text, limit, { opLog, coreChars: coreLimit });
		written = result.written;
	});
	if (!written) return { kind: "refused-write" };
	await updateEntrySidecar(projectRoot, (current) => pruneSidecar(current, kept));
	const title = stripEntryTid(removed).trim();
	const added = await appendTombstones(projectRoot, [{ date: new Date().toISOString().slice(0, 10), title, reason: "unconfirmed" }]);
	return { kind: "retired", title, tombstoned: added.length > 0 };
}

/**
 * Retire the entry an id or alias addresses, across both views (Batch AD2).
 *
 * An archive entry is invisible to the core document, so the document-based path cannot even see it;
 * its retirement is a single `retire` operation through the operation-log write path. The core view
 * keeps the existing document path (with the alias resolved to the live id first). Every read
 * refusal is named instead of collapsing into "no entry".
 */
export async function retireEntryFromViews(projectRoot: string, rawId: string, limit: number, opLog: boolean = false, coreLimit: number = limit): Promise<RetireResult> {
	const outcome = await readMemoryViews(projectRoot, limit, coreLimit);
	if (!outcome.ok) return { kind: "unavailable", problem: outcome.problem };
	const found = findViewEntry(outcome.views, rawId);
	if (!found.ok) return { kind: found.code === "unknown-id" ? "unknown-entry" : "ambiguous-entry" };
	if (found.entry.tier === "archive") return await retireArchivedEntry(projectRoot, found.entry, limit, coreLimit);
	// The whole core document, not a capped render: `retireEntry` must see every entry to tell "the
	// removal left room" from "the render dropped another entry" (`no-room`).
	const text = renderMemoryDocument(outcome.views.core, Number.MAX_SAFE_INTEGER).text;
	return await retireEntry(projectRoot, text, found.entry.id, limit, opLog, coreLimit);
}

/**
 * Retire one archive entry through a one-op batch. The core render is unchanged; the tombstone and
 * the sidecar prune follow a landed write, never an attempted one.
 */
async function retireArchivedEntry(projectRoot: string, entry: MemoryViewEntry, limit: number, coreLimit: number): Promise<RetireResult> {
	let written = false;
	await withMemoryLock(memoryFile(projectRoot), async () => {
		await backupMemoryBeforeWrite(memoryFile(projectRoot));
		const result = await recordMemoryOps(projectRoot, [{ op: "retire", id: entry.id, reason: "unconfirmed" }], limit, { coreChars: coreLimit });
		written = result.written;
	});
	if (!written) return { kind: "refused-write" };
	const title = entry.text.trim();
	const added = await appendTombstones(projectRoot, [{ date: new Date().toISOString().slice(0, 10), title, reason: "unconfirmed" }]);
	// Keep the sidecar clocks of the entries that still live in either view; drop the retired one.
	const after = await readMemoryViews(projectRoot, limit, coreLimit);
	if (after.ok) {
		const keep = new Set(after.views.entries.map((live) => live.id).filter((id) => id !== ""));
		await updateEntrySidecar(projectRoot, (current) => pruneSidecar(current, keep));
	}
	return { kind: "retired", title, tombstoned: added.length > 0, tier: "archive" };
}

/**
 * The `/memory retire <id>` reply.
 *
 * The first line carries the payload — the id and whether the tombstone is new — because the client
 * folds a command card to one line. The last sentence always names where the text still lives: a retire
 * that a reader cannot undo reads as a delete.
 * @param result - what the retirement did.
 * @param tid - the entry id the user named.
 * @param language - the receipt's resolved language.
 * @returns the command result.
 */
export function memoryRetireReply(result: RetireResult, tid: string, language: DocumentLanguage = "en"): { kind: "success" | "error"; text: string } {
	if (result.kind === "retired") {
		const where = result.tier === "archive"
			? pick(language, "已移出档案视图", "removed from the archive view")
			: pick(language, "已移出文档", "removed from the document");
		return {
			kind: "success",
			text: pick(language,
				`记忆退休 ${tid}：${where}，墓碑${result.tombstoned ? "已记" : "已存在"}。\n「${result.title}」不再参与整理；正文仍在 memory.jsonl 的历史里，可据此恢复。`,
				`Memory retire ${tid}: ${where}, tombstone ${result.tombstoned ? "written" : "already present"}.\n"${result.title}" stops being consolidated; the text stays in the memory journal's history, which is how to restore it.`),
		};
	}
	if (result.kind === "unknown-entry") {
		return {
			kind: "error",
			text: pick(language,
				`记忆退休：这份记忆里没有条目 ${tid}。\n运行 /memory reconcile 或 /memory find 先找到它。`,
				`Memory retire: no entry ${tid} in this memory.\nRun /memory reconcile or /memory find to locate it first.`),
		};
	}
	if (result.kind === "ambiguous-entry") {
		return { kind: "error", text: pick(language, `记忆退休：id ${tid} 的别名链成环或命中多个条目，无法确定是哪一个；没有改动任何东西。`, `Memory retire: the alias chain or live views make "${tid}" ambiguous; nothing was changed.`) };
	}
	if (result.kind === "unavailable") {
		return { kind: "error", text: pick(language, `记忆退休：记忆库当前读不出来（${result.problem}）；没有改动任何东西。`, `Memory retire: the memory store could not be read (${result.problem}); nothing was changed.`) };
	}
	if (result.kind === "unreadable-store") {
		return { kind: "error", text: pick(language, "记忆退休：记忆文档读不出来或不在四段语法内；没有改动任何东西。", "Memory retire: the memory document could not be read or is not in the four-section grammar; nothing was changed.") };
	}
	if (result.kind === "no-room") {
		return {
			kind: "error",
			text: pick(language,
				`记忆退休：移出 ${tid} 后渲染放不下其余条目（段落预算或条目上限），所以什么都没写。\n改用 /memory update 让整理 pass 决定丢哪条。`,
				`Memory retire: without ${tid} the render cannot carry the remaining entries (section budget or item cap), so nothing was written.\nUse /memory update and let the pass decide what goes.`),
		};
	}
	return { kind: "error", text: pick(language, "记忆退休：记忆文档在读取之后被别处改过，因此什么都没写。再运行一次该命令。", "Memory retire: the memory document changed after it was read, so nothing was written. Run the command again.") };
}
