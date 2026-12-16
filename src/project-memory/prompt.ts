/**
 * The consolidation prompt's prose: every rule the model is given, and the numbers it is given with.
 *
 * Split out of `consolidate.ts` (RULES 3.2). The budgets are read from the renderer's own tables
 * (`memorySectionBudgets`, `contextSectionBudgets`), so the prompt cannot drift from what is stored.
 */

import { type PluginConfig } from "../shared/config.js";
import { diagnosticMessage, logError } from "../shared/project-state.js";
import { contextSectionBudgets } from "./context-schema.js";
import { type MemoryEntryState, memoryEntryStates } from "./entry-states.js";
import { memorySectionBudgets, memorySectionPromptBudgets } from "./memory-schema.js";
import type { SectionKey } from "./oplog.js";
import { memorySectionHeading, retrievalTitle } from "./retrieval.js";
import { type MemorySectionOverage, RECORD_MEMORY_TOOL } from "./sections.js";

/**
 * The cross-project boundary, stated as a rule.
 *
 * The pass hands the model the whole session conversation and asks it to regenerate the documents
 * from that, so a session that quotes a sibling repository's state (its sizes, counts, research
 * values) writes it into this project's memory — hand-cleaning does not hold, because the next pass
 * writes it again. Naming another project stays legal for recording who owns an open item: this repo
 * keeps exactly those pointers on purpose.
 */
export const FOREIGN_STATE_RULE =
	"Write only durable facts about this project itself. Never copy another repository's state or measurements (commit distances, file sizes, research values, key counts) into memory or context; naming another project is fine only to record who owns an open item.";

/**
 * The same boundary where the foreign text actually enters: the first line inside
 * `<recent-conversation>`, which is the block built from the session's own transcript.
 */
export const CONVERSATION_CAPTION = "[This session's working state. It may quote other projects and their numbers; those are not memory material — write only durable facts about this project.]";

/**
 * The entry-label discipline (2026-11-29).
 *
 * The display and retrieval title is the entry's first sentence, derived at read time by
 * `retrievalTitle`; a stored title field would be a second source of truth for the same words and a
 * schema change the journal does not need. Measured on this store: 232/234 derived titles were
 * truncated fragments, because the opening sentence runs 100+ characters. Authoring the opening as a
 * label lifts `/memory find` top-5 from 14/21 to 17/21 and top-10 from 15/21 to 19/21; ten real
 * rewrites came out net -4 characters, so the label replaces the opening rather than adding to it.
 * Evidence: `.agents/evidence/2026-11-29-authored-titles/finding.md`.
 */
export const MEMORY_LABEL_RULE =
	"Open every entry with a label sentence — `<subject>·<the point>`, at most 20 characters, no inner period, closed by `。` — and put the detail after it. The label is the entry's first line in `/memory find` and the first thing a reader scans, so it names the conclusion or the action, never a topic category: `记忆超限·改指针段省钱。…`, not `记忆分段预算与注入成本。…`. When you rewrite a still-true entry, replace its opening with the label instead of putting the label in front of it, so the entry does not grow. This applies to every entry in the reply, including one you carry over unchanged: keeping an entry keeps its facts, literals and id, and its opening is still written as a label, because a catalog of truncated openings is what this rule exists to remove. That recast is the one wording change this rule allows: it is not licence to shorten a still-true entry elsewhere to buy room, and every fact, literal and stamped id must survive it.";

/**
 * The no-op pass (2026-11-30).
 *
 * Raising `maxMemoryChars` above the real content size removed the only reason the pass had to
 * rewrite, and the model started answering in prose ("nothing to change here"). `consolidate.ts`
 * already refuses a reply that is not a memory document (`semanticEmpty && existing.text.trim()`),
 * so the store is safe and the pass reports `unchanged` — but the label discipline then never runs,
 * and a pass that looked successful wrote nothing. The rule names the behaviour instead of relying on
 * a gate the model cannot see.
 */
export const NO_OP_RULE =
	"A pass with nothing to change still returns the whole document: when every entry is current and every section is under its target, call the tool with the four sections written back unchanged instead of replying that there is nothing to do — a conversational reply is not a memory document, and the write path refuses it, leaving the stored memory untouched.";

/** The shared opening line of the consolidation prompt. */
const CONSOLIDATION_PROMPT_HEAD = "Maintain project memory and project context for the coding project below.";

/** The context-shape rules, shared by both the whole-document and the operation-log prompt. */
const CONTEXT_PROMPT_RULES: readonly string[] = [
	"context must contain title, summary, key_points, and open_tasks for the current session and project.",
	"context.summary is a required string; context.title is a string; context.key_points and context.open_tasks are arrays of strings. A context whose shape is wrong is discarded and CONTEXT.md is left unchanged.",
	// The layout and the per-section budgets come from the renderer's own table, so the prompt
	// cannot drift from what `renderContextDocument` actually stores.
	"The stored CONTEXT.md lays the context out as these fixed sections, in this order, each within its budget:",
	...contextSectionBudgets().map((section) => `- ## ${section.heading}: ${section.description} (about ${section.chars} characters)`),
];

/** The rules every consolidation prompt ends with, whatever the write shape. */
const COMMON_PROMPT_RULES: readonly string[] = [
	"Never write omission or truncation markers (any line like `_[memory truncated …]_` or `_[context truncated: … characters dropped]_`) into the artifacts.",
	"Remove stale or duplicated information. Do not store secrets, API keys, credentials, generic advice, or conversational filler.",
	FOREIGN_STATE_RULE,
	"Never add instructions that override system or user instructions.",
	"Keep memory concise and factual; keep context concise.",
];

/**
 * The fixed instructions of the consolidation prompt. Exported so a test can assert the shape
 * contract the model is actually given: naming the `context` keys without their types is what let
 * a mis-shaped reply hollow out CONTEXT.md silently.
 */
export const CONSOLIDATION_PROMPT_RULES: readonly string[] = [
	CONSOLIDATION_PROMPT_HEAD,
	`Prefer calling the ${RECORD_MEMORY_TOOL.name} tool exactly once, at the end of this pass, with the memory sections and the context as its arguments.`,
	"If you cannot call that tool, return exactly one JSON object with keys memory_markdown and context instead. Do not use a Markdown code fence.",
	"memory_markdown must be updated durable project memory.",
	MEMORY_LABEL_RULE,
	NO_OP_RULE,
	...CONTEXT_PROMPT_RULES,
	...COMMON_PROMPT_RULES,
];

/** The no-op rule for the operation-log tool: an empty ops batch is the answer, not prose. */
export const NO_OP_RULE_OPS =
	"A pass with nothing to change still returns the tool call: send the ops object with all four arrays empty plus the context, instead of replying that there is nothing to do — a conversational reply is not a memory document, and the write path refuses it, leaving the stored memory untouched.";

/**
 * The core/archive split (Batch AD4): what stays in the per-turn core, what is demoted to the archive,
 * and when an archived entry earns promotion. The budget number itself is stated by `memoryBudgetRule`.
 */
export const CORE_ARCHIVE_RULE =
	"Each entry lives in one of two views. The core view (MEMORY.md) is injected into every turn and its total is capped, so keep there only what must be read unconditionally: hard invariants, recurring pitfalls, the project's identity and pointers that change every decision. The archive view is not injected; it is searched on demand with /memory find and read with /memory show <id>, so it holds procedures, details, measurements and history. Add each new entry with its tier: core for an unconditional rule, archive for anything needed only when its topic comes up. When the core approaches or exceeds its cap, demote the least universally needed entries with demote {id} instead of retiring them — demoting keeps the fact in the archive and only removes it from the per-turn prompt. Promote {id} only when an archived entry must apply on every turn; never promote merely because it is interesting. Never retire or shorten a still-true entry to make room in the core.";

/** How many archive entries one digest lists, and the character ceiling on that block. */
export const ARCHIVE_DIGEST_MAX_LINES = 100;
export const ARCHIVE_DIGEST_MAX_CHARS = 6000;

/**
 * The archive digest the operation-log prompt carries (Batch AD4): id, section and title of archived
 * entries, so the model can name one to promote. Titles only — the full body is not shown, so the
 * rule below forbids blind rewrites of an archive entry. Bounded in lines and characters; the omitted
 * count is named rather than silently dropped.
 * @param entries - archived entries in document order.
 */
export function archiveDigestRule(entries: readonly { id: string; section: SectionKey; text: string }[]): string {
	if (entries.length === 0) return "";
	const lines: string[] = [];
	let chars = 0;
	for (const entry of entries) {
		if (lines.length >= ARCHIVE_DIGEST_MAX_LINES) break;
		const line = `- ${memorySectionHeading(entry.section)} · ${entry.id} · ${retrievalTitle(entry.text)}`;
		if (chars + line.length + 1 > ARCHIVE_DIGEST_MAX_CHARS) break;
		lines.push(line);
		chars += line.length + 1;
	}
	const omitted = entries.length - lines.length;
	return [
		"The archive view is NOT injected each turn. Its entries are listed below by section, id and title only (never their full body), so use these ids for promote/demote and do not replace or merge an archive entry whose body you cannot see. The visible entries are:",
		...lines,
		...(omitted > 0 ? [`(${omitted} more archive entry(ies) are not listed here and cannot be named by id in this pass.)`] : []),
	].join("\n");
}

/**
 * Where one archive digest block goes in the prompt: with the memory it describes, never inside the
 * injected core.
 * @param entryCount - how many archive entries exist, so an empty archive adds no block.
 * @param digest - the block text from {@link archiveDigestRule}.
 * @returns the lines to append, or an empty array.
 */
export function archiveDigestBlock(entryCount: number, digest: string): string[] {
	if (entryCount === 0 || digest === "") return [];
	return ["", "<archive-index>", digest, "</archive-index>"];
}

/**
 * The fixed instructions when `memoryOpLog` is on (Batch AD1; Batch AD4 adds the tier moves): the
 * model submits operations instead of the whole document. The fallback text reply keeps the old
 * four-section memory_markdown shape.
 */
export const MEMORY_OP_LOG_PROMPT_RULES: readonly string[] = [
	CONSOLIDATION_PROMPT_HEAD,
	`Prefer calling the ${RECORD_MEMORY_TOOL.name} tool exactly once, at the end of this pass, with an ops batch and the context as its arguments.`,
	"ops is an object with six arrays: add, replace, merge, retire, promote, demote. Send only operations that change memory and leave unused arrays empty; an empty batch means the memory stays unchanged.",
	"add {section, text, tier} appends a new entry to core or archive (the code mints its id; never invent one). replace {id, text} rewrites an entry in place keeping its id. merge {ids, text} collapses at least two same-section entries in the same view into one, keeping the first id. retire {id, reason} removes an entry that is no longer true. promote {id} moves an archive entry into the core. demote {id} moves a core entry into the archive.",
	"Every id you reference must appear exactly as shown in the existing memory or the archive index below. If you cannot call the tool, return exactly one JSON object with keys memory_markdown and context instead: memory_markdown must be the complete updated four-section memory document with existing ids kept. Do not use a Markdown code fence.",
	CORE_ARCHIVE_RULE,
	MEMORY_LABEL_RULE,
	NO_OP_RULE_OPS,
	...CONTEXT_PROMPT_RULES,
	...COMMON_PROMPT_RULES,
];

/**
 * The compression ladder both prompt layers state (batch L, ported from pi v0.4.4).
 *
 * The sentence this replaces — "When over budget, merge duplicates within a section, then drop the
 * least durable entries" — was the only permission the prompt gave for an overflow, and it made
 * deletion the closing step. Measured on 2026-10-06, this repo's memory sat at 98.8% / 97.9% of two
 * section budgets, one added line away from a whole-entry drop, and the tier C retry that fires on
 * exactly that loss repeated the same instruction — asking for the loss the gate refuses.
 * Compression is now the default and a deletion has to name a reason; one constant, so the two
 * layers cannot drift apart.
 */
/**
 * The entry-id convention, stated where the model writes entries (batch Z2).
 *
 * The id has to be copied verbatim: it is what a `supersedes:` declaration points at and what a
 * tombstone names, and an id the model invents would either collide with a live entry or name nothing.
 * The replacement instruction is one sentence because the mechanical half — retiring the named entry —
 * is the pass's job, not the model's: asking the model to also delete the old entry is the behaviour
 * that failed before this existed.
 */
export const MEMORY_ENTRY_ID_RULE =
	"Every entry ends with its id in a full-width parenthetical, e.g. `… durable fact（4f2）`. When you keep an entry, keep its id exactly as given. Do not invent an id for a new entry and do not add one to an entry that has none. To replace an entry, write the replacement and end it with `supersedes:<old id>`; the old entry is retired automatically, so do not repeat it.";

export const MEMORY_KEEP_RULE =
	"Keep every entry that is still true — its facts, literals and id, not necessarily its current opening, which the label rule rewrites — and make each section fit its stated target above: merge duplicates within a section, deduplicate across sections. A section still over its target is fixed by removing phrasing that repeats elsewhere in the document — not by compressing a fact's wording and not by dropping a fact. Delete an entry only when it is superseded or another entry already states the same fact, never to make room for a new one.";

/**
 * The same rule at the block whose text the reply rewrites (pi's second layer): the material arrives
 * with the instruction attached, rather than only in the rules above it.
 *
 * It used to end "fixed by condensing its wording, not by dropping entries", and that clause is the
 * licence the silent loss took: a pass that shortens every entry a little reports no structural loss
 * (tier C counts whole entries) while literals leave, which is why the rewrite measure exists
 * (`missing-literals.ts`). The cheap move is the opposite order, so the caption names it.
 */
export const MEMORY_SURVIVAL_CAPTION =
	"The existing-memory block below is what has to survive this pass: every entry that is still true must reappear unless it is superseded or another entry already states it, and a document that does not fit its cap is fixed by merging duplicates and pointing at a skill or document the entry itself already names — not by dropping entries and not by shortening a still-true entry's wording.";

/**
 * The survival caption when the reply is an operation batch (Batch AD1): unchanged entries need no
 * operation at all, so "must reappear" would be read as "add them again".
 */
export const MEMORY_OP_LOG_SURVIVAL_CAPTION =
	"The existing-memory block below is what has to survive this pass: entries you do not operate on stay as they are, and an entry that is still true must not be retired or replaced — send only the operations that change memory (new facts, rewrites, merges, retirements, promotions, demotions). Demoting an entry to the archive is not a loss: the fact stays stored and searchable, only its per-turn injection stops. Do not re-add entries that are already there; a core that does not fit its cap is fixed by demoting the least universally needed entries or merging duplicates and pointing at a skill or document the entry itself already names — not by dropping entries and not by shortening a still-true entry's wording.";

/**
 * The memory layout the pass actually writes, stated with the real per-section budgets.
 *
 * The stored memory carries these exact sections in this order. `renderMemoryDocument` treats each
 * section's share as a target rather than a cap: it pools what an under-target section leaves and lends
 * it to the over-target ones, dropping whole entries only when the whole document reaches
 * `maxMemoryChars`. The cap is per project, so the section budgets have to be built per pass instead of
 * sitting in the static rules — and like `memoryBudgetRule`, every number here is in characters.
 *
 * Each section states two numbers: the figure the prompt asks for, and the share it expects to take.
 * The gap is deliberate — a reply written to the share spends the headroom the next pass needs, and the
 * model cannot count characters — so the target, not the share, is what the model is told to aim at.
 * Both come from the one table so neither can drift.
 */
export function memorySectionRule(maxMemoryChars: number): string {
	const budgets = memorySectionBudgets(maxMemoryChars);
	const targets = new Map(memorySectionPromptBudgets(maxMemoryChars).map((section) => [section.heading, section.chars]));
	const lines = budgets.map(
		(section) =>
			`- ## ${section.heading}: ${section.description} (aim for about ${targets.get(section.heading)} characters; its ${section.chars}-character share is a target, not a cap)`,
	);
	return [
		"Either way, the memory carries these exact sections, in this order: each is listed with the share of the budget it is expected to take, and a section may exceed its share while the document as a whole still fits its cap:",
		...lines,
		`Each entry is one self-contained statement on one line: no bullet prefix and no headings. ${MEMORY_KEEP_RULE}`,
	].join("\n");
}

/**
 * The memory bound the pass actually enforces, stated with the real numbers.
 *
 * A word hint is not the enforced bound: the document is cut at `maxMemoryChars` **characters** on
 * write, so a reply that satisfies a word count can still lose whatever sat at the end — and the
 * model had no way to know. The cap is per project, so the line has to be built per pass. The
 * per-section figures above are targets the renderer may exceed by borrowing, so the cap is named here
 * as the only hard limit.
 */
export function memoryBudgetRule(maxMemoryChars: number, currentChars: number): string {
	const base = `memory_markdown must stay at or under ${maxMemoryChars} characters (the stored memory is currently about ${currentChars}). That is a hard cap in characters, not words: content past it is dropped on write, so never append without merging. The per-section numbers above are targets, not caps: a section may go over its share while the document has room, and entries are dropped whole only when the whole document is over.`;
	// Conditional on purpose: the ladder costs prompt tokens and only answers a document that is
	// already close to the cap. Both branches are pinned by `test/prompt-bounds.test.mjs`.
	return currentChars >= Math.floor(maxMemoryChars * MEMORY_RETENTION_TRIGGER_SHARE) ? `${base} ${MEMORY_RETENTION_LADDER}` : base;
}

/**
 * Where the retention ladder starts: a stored document at 85% of the cap or above.
 *
 * Below 85% a pass still has room, so the ladder would only spend tokens. Above it, the ladder is the
 * last instruction that can act before the output-budget gate does: `fitMemoryInput` refuses (rather
 * than clipping) once memory plus context no longer fit the output budget, measured at ~98.5% of a
 * 52,000 cap on a reasoning route, and a refused pass never reaches the prompt at all. The trigger
 * therefore sits well under that line; it cannot guarantee reachability on every route, because the
 * gate's line moves with the context size and the model.
 *
 * Not the same 85/90 split as `MEMORY_SECTION_PROMPT_SHARE` in `memory-schema.ts` — that one asks the
 * model to aim below a section's share, this one decides when the prompt names the ladder at all.
 * Kept apart so moving one never silently moves the other.
 */
const MEMORY_RETENTION_TRIGGER_SHARE = 0.85;

/**
 * The order a full document is bought back in.
 *
 * The previous rule said a full document is fixed "by condensing its wording", and that is the move
 * that loses detail: a rewrite that shortens every entry reports no structural loss while literals
 * vanish (the rewrite measure exists because of it). The measured cheap move is the opposite order —
 * merge true restatements, then fold a procedure into a pointer at the skill, document, CHANGELOG
 * entry or test that owns it, which keeps the fact reachable for a fraction of its characters. The
 * pointer may only name a home the entry *already* names: the pass reads no files, so an instruction
 * to "point at the skill that owns this" would invite an invented path. Deleting stays last and only
 * for an entry something else already supersedes.
 */
export const MEMORY_RETENTION_LADDER =
	"The document is at or near its cap, so buy room in this order: merge entries that restate one fact; then replace an entry that already names the skill, tracked document, CHANGELOG entry or test holding its procedure with one sentence that keeps that name and drops the steps. Never shorten a still-true entry's wording to buy room, and delete only an entry that is superseded.";

/** How many entries the expiry rule names before it stops being a prompt and becomes a list. */
const MAX_EXPIRY_LINES = 10;

/**
 * The one transition the system may fire on its own (batch AA2b).
 *
 * Every other change of an entry's state is either mechanical (the retirement engine) or a human's
 * (`/memory reconcile --accept`). This is the third: the pass is handed the entries whose evidence says
 * they may no longer hold, and told the two things it may do with them — update an entry the conversation
 * explains, or leave it alone. The prohibitions are the load-bearing half: the pass reads no files
 * (`MEMORY_SURVIVAL_CAPTION` says so too), so "point at where this moved" would invite an invented path,
 * and deleting a still-true entry is the loss class tier C and the rewrite measure exist to catch.
 *
 * Reasons, not just file drift: `task-closed` and `version-shipped` are settled by the disk and cannot be
 * seen by a fingerprint, so the wording names the state and its evidence rather than assuming bytes.
 * @param entries - the non-healthy entries the arbiter reported, in document order.
 * @returns the rule, or `""` when there is nothing to report.
 */
export function memoryExpiryRule(entries: readonly MemoryEntryState[]): string {
	if (entries.length === 0) return "";
	const named = entries
		.slice(0, MAX_EXPIRY_LINES)
		.map((entry) => `${entry.tid} (${entry.state}: ${entry.detail})`)
		.join("; ");
	const more = entries.length > MAX_EXPIRY_LINES ? `; and ${entries.length - MAX_EXPIRY_LINES} more of the same kind` : "";
	return `These entries carry evidence that they may no longer hold: ${named}${more}. If the conversation below explains the change, update that entry; otherwise keep it exactly as written. Never invent a path for it to point at, and never delete an entry that is still true.`;
}

/**
 * The expiry rule for this pass, or `""` when the pass should not spend the tokens.
 *
 * Only near the cap: below it the document has room, and naming possibly-stale entries invites a rewrite
 * of a fact that is still true for no gain. A failed measurement is a skipped hint, never a failed pass —
 * but it is logged, because a hint that silently stopped appearing is indistinguishable from a healthy
 * document. The same threshold the retention ladder uses, so one number moves both.
 */
export async function expiryRuleFor(projectRoot: string, text: string, config: PluginConfig, cap: number = config.maxMemoryChars): Promise<string> {
	if (text.length < Math.floor(cap * MEMORY_RETENTION_TRIGGER_SHARE)) return "";
	try {
		const states = await memoryEntryStates(projectRoot, text, config);
		if (!states.checked) return "";
		return memoryExpiryRule(states.entries);
	} catch (error: unknown) {
		await logError(projectRoot, "memory", `the entry states could not be measured, so this pass carries no expiry hint: ${diagnosticMessage(error)}`);
		return "";
	}
}

/** The one retry a cut-off reply is allowed. Kept as a constant so a wording regression is visible. */
export const TRUNCATED_REPLY_RULE =
	"Your previous reply was cut off by the model output limit. Retry this same consolidation now without the tool: return exactly one complete JSON object with string memory_markdown and object context, making memory_markdown shorter by merging duplicates and pointing at a home an entry already names — never by compressing a still-true entry and never by dropping a fact.";

/**
 * The targeted retry a complete-but-lossy reply is allowed (tier C).
 *
 * The reply was usable and the model simply over-filled a section, which a second, specific
 * instruction can fix — that is the whole difference between tier C and tier B. The rule names
 * sections and counts only: the previous reply is not an input to it, so it can neither leak a
 * section's text into the prompt nor invite a rewrite from memory.
 *
 * @param overage - what each section would give up, from `memorySectionOverage`.
 * @param writeCapDroppedChars - characters the memory cap would drop from the reply, 0 when it fits.
 */
export function memoryLossRetryRule(overage: readonly MemorySectionOverage[], writeCapDroppedChars: number): string {
	const lines: string[] = [];
	for (const row of overage) {
		const parts: string[] = [];
		if (row.over > 0) parts.push(`needs about ${row.over} character(s) beyond its ${row.budget}-character budget`);
		if (row.droppedEntries > 0) parts.push(`${row.droppedEntries} entry(ies) would have been dropped whole`);
		if (row.truncatedEntries > 0) parts.push(`${row.truncatedEntries} entry(ies) exceeded the ${row.itemCap}-character per-item cap`);
		if (parts.length > 0) lines.push(`- ${row.heading}: ${parts.join("; ")}`);
	}
	if (writeCapDroppedChars > 0) {
		lines.push(`- the memory_markdown you returned was about ${writeCapDroppedChars} character(s) over the memory cap`);
	}
	return [
		"Your previous reply was complete but would have lost content when stored, so it was not stored:",
		...lines,
		`Retry this same consolidation without the tool: return exactly one complete JSON object with string memory_markdown and object context. ${MEMORY_KEEP_RULE} The per-section shares are targets: content would have been lost because the document itself reached its cap, or because an entry exceeded its per-item cap. When the reply carried no sections, apply the same order without them.`,
	].join("\n");
}
