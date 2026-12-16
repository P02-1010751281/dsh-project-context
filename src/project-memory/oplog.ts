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

import { MAX_LIST_ITEM_CHARS } from "../shared/limits.js";
import {
	type MemoryRender,
	type MemorySections,
	SECTION_KEYS,
	isMemoryEntryEmpty,
	normalizeMemoryEntry,
	renderMemoryDocument,
	sectionsFromMarkdown,
} from "./sections.js";
import { entryTid, mintEntryId, stampEntryIds, stripEntryTid } from "./retirement.js";

/** One of the four memory sections. */
export type SectionKey = keyof MemorySections;

/** Which view an entry belongs to. `core` is rendered to MEMORY.md in AD1; `archive` is stored only. */
export type MemoryTier = "core" | "archive";

/** One journal operation; `add` carries the id the writer minted (AD0 ruling 2). */
export type MemoryOp =
	| { op: "add"; id: string; section: SectionKey; text: string; tier?: MemoryTier }
	| { op: "replace"; id: string; text: string }
	| { op: "merge"; ids: string[]; text: string }
	| { op: "retire"; id: string; reason: string }
	| { op: "promote"; id: string }
	| { op: "demote"; id: string };

/**
 * What a reply may ask for: `add` has no id yet; the code mints it when the batch is materialized.
 * Batch AD4 adds the tier moves to the reply shape, because the prompt now shows the archive view's
 * ids (digest) and the per-turn core budget needs a way to shed entries without retiring them.
 */
export type MemoryOpDraft =
	| { op: "add"; section: SectionKey; text: string; tier?: MemoryTier }
	| { op: "replace"; id: string; text: string }
	| { op: "merge"; ids: string[]; text: string }
	| { op: "retire"; id: string; reason: string }
	| { op: "promote"; id: string }
	| { op: "demote"; id: string };

/** Tombstones derived from `retire` operations: the id, the day and the title the fact left with. */
export type OpLogTombstone = { id: string; date: string; title: string; reason: string };

/** One live entry in the fold: section, tier and body (without the trailing id or bullet prefix). */
export type OpLogEntry = { id: string; section: SectionKey; tier: MemoryTier; text: string };

/** The folded state of one journal. Views are derived from `entries`; aliases and tombstones are facts. */
export type OpLogState = {
	entries: OpLogEntry[];
	aliases: Map<string, string>;
	tombstones: OpLogTombstone[];
};

/** A legacy whole-document record (the pre-AD1 journal format). */
export type LegacyJournalRecord = { ts?: string; op: "replace" | "append"; text: string };

/** A v1 batch: one line, one atomic transaction. */
export type BatchJournalRecord = { ts?: string; op: "batch"; v: 1; ops: unknown[] };

/** The serialized state a rotation snapshot carries. */
export type SnapshotState = {
	entries: Array<{ id: string; section: SectionKey; tier: MemoryTier; text: string }>;
	aliases: Record<string, string>;
	tombstones: OpLogTombstone[];
};

/** A v1 rotation snapshot. */
export type SnapshotJournalRecord = { ts?: string; op: "snapshot"; v: 1; state: unknown };

/** Any parsed journal record, old or v1. */
export type MemoryJournalRecord = LegacyJournalRecord | BatchJournalRecord | SnapshotJournalRecord;

/** How many operations one batch may carry (AD0 §9.2). */
export const MAX_OPS_PER_BATCH = 256;

/** The longest retirement reason a batch may carry (AD0 §9.2). */
export const MAX_RETIRE_REASON_CHARS = 80;

/** The rejection vocabulary shared by receipts and `errors.log` (AD0 §9.4.4, §9.1.5). */
export type OpRejectionCode =
	| "unknown-section"
	| "unknown-id"
	| "ambiguous-id"
	| "invalid-entry"
	| "invalid-tier-transition"
	| "empty-batch"
	| "batch-too-large"
	| "lossy-refused"
	| "stale-batch"
	| "unsupported-record";

/** One refused operation (or batch-level refusal when `index` is -1). */
export type OpError = { code: OpRejectionCode; index: number; message: string };

export type OpApplyResult = { ok: true; state: OpLogState } | { ok: false; error: OpError };

export type BatchCheck = { ok: true; state: OpLogState; render: MemoryRender } | { ok: false; error: OpError };

export type FoldOpLogOutcome =
	| { ok: true; state: OpLogState }
	| { ok: false; code: "inconsistent" | "unreadable-store" | "unsupported-record"; message: string };

const ENTRY_ID = /^[0-9a-f]{3}$/;
const LOOKUP_ID = /^[0-9a-f]{3,4}$/;
const TIERS: readonly MemoryTier[] = ["core", "archive"];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTier(value: unknown): value is MemoryTier {
	return value === "core" || value === "archive";
}

function isSectionKey(value: unknown): value is SectionKey {
	return typeof value === "string" && (SECTION_KEYS as readonly string[]).includes(value);
}

/** The date part of a record timestamp; a record with no timestamp contributes no date. */
function recordDate(ts: string | undefined): string {
	return typeof ts === "string" ? ts.slice(0, 10) : "";
}

/** A fresh, empty fold state. */
export function emptyOpLogState(): OpLogState {
	return { entries: [], aliases: new Map(), tombstones: [] };
}

/** Every id that already belongs to the store: live views, alias keys/values and tombstones. */
export function usedIds(state: OpLogState): Set<string> {
	const used = new Set<string>();
	for (const entry of state.entries) used.add(entry.id);
	for (const [oldId, current] of state.aliases) {
		used.add(oldId);
		used.add(current);
	}
	for (const tombstone of state.tombstones) used.add(tombstone.id);
	return used;
}

function cloneState(state: OpLogState): OpLogState {
	return {
		entries: state.entries.map((entry) => ({ ...entry })),
		aliases: new Map(state.aliases),
		tombstones: [...state.tombstones],
	};
}

/**
 * Resolve an id through an alias table; an alias cycle resolves to nothing.
 *
 * One owner for every id reference (AD0 ruling: `/memory find` and `/memory show` resolve through
 * `aliases` before looking a live entry up), shared by the write path and the read path so they
 * cannot disagree about what an alias means.
 */
export function resolveAliasId(aliases: ReadonlyMap<string, string>, id: string): string | undefined {
	let current = id;
	const seen = new Set<string>([current]);
	for (let hops = 0; hops < 64; hops += 1) {
		const next = aliases.get(current);
		if (next === undefined) return current;
		if (seen.has(next)) return undefined;
		seen.add(next);
		current = next;
	}
	return undefined;
}

/** Resolve an id through the state's alias table; an alias cycle resolves to nothing. */
function resolveAlias(state: OpLogState, id: string): string | undefined {
	return resolveAliasId(state.aliases, id);
}

type LiveEntry = { index: number; entry: OpLogEntry };

/** Resolve an op's id to one live entry; every failure is named after the frozen vocabulary. */
function findLive(state: OpLogState, rawId: unknown, index: number): { ok: true; live: LiveEntry } | { ok: false; error: OpError } {
	if (typeof rawId !== "string" || !LOOKUP_ID.test(rawId)) {
		return { ok: false, error: { code: "unknown-id", index, message: `id ${JSON.stringify(rawId)} is not an entry id` } };
	}
	const resolved = resolveAlias(state, rawId);
	if (resolved === undefined) {
		return { ok: false, error: { code: "ambiguous-id", index, message: `id ${rawId} resolves through a cyclic alias chain` } };
	}
	const matches: LiveEntry[] = [];
	for (let at = 0; at < state.entries.length; at += 1) {
		if (state.entries[at].id === resolved) matches.push({ index: at, entry: state.entries[at] });
	}
	if (matches.length === 0) {
		return { ok: false, error: { code: "unknown-id", index, message: `no live entry has id ${rawId}${resolved === rawId ? "" : ` (alias ${rawId} -> ${resolved})`}` } };
	}
	if (matches.length > 1) {
		return { ok: false, error: { code: "ambiguous-id", index, message: `id ${resolved} appears ${matches.length} times in the live views` } };
	}
	return { ok: true, live: matches[0] };
}

/** Normalize an operation's body: no bullet prefix, no trailing id marker, one line; reject empties. */
function normalizeBody(value: unknown): { ok: true; text: string } | { ok: false; message: string } {
	if (typeof value !== "string") return { ok: false, message: "text must be a string" };
	const normalized = normalizeMemoryEntry(stripEntryTid(normalizeMemoryEntry(value)));
	if (normalized === "" || isMemoryEntryEmpty(normalized)) return { ok: false, message: "entry has no content" };
	if (normalized.length > MAX_LIST_ITEM_CHARS) {
		return { ok: false, message: `entry is ${normalized.length} characters, over the ${MAX_LIST_ITEM_CHARS}-character item cap` };
	}
	return { ok: true, text: normalized };
}

/** Apply one operation to a mutable state copy; returns an error instead of leaving a partial change. */
function applyOne(state: OpLogState, op: unknown, index: number, date: string): OpError | undefined {
	if (!isRecord(op) || typeof op.op !== "string") {
		return { code: "invalid-entry", index, message: "operation must be an object with a string op" };
	}
	switch (op.op) {
		case "add": {
			if (!isSectionKey(op.section)) {
				return { code: "unknown-section", index, message: `unknown section ${JSON.stringify(op.section)}` };
			}
			if (typeof op.id !== "string" || !ENTRY_ID.test(op.id)) {
				return { code: "invalid-entry", index, message: `add id ${JSON.stringify(op.id)} is not three lowercase hex digits` };
			}
			if (usedIds(state).has(op.id)) {
				return { code: "invalid-entry", index, message: `entry id ${op.id} is already used` };
			}
			const tier = op.tier === undefined ? "core" : op.tier;
			if (!isTier(tier)) return { code: "invalid-entry", index, message: `unknown tier ${JSON.stringify(op.tier)}` };
			const body = normalizeBody(op.text);
			if (!body.ok) return { code: "invalid-entry", index, message: body.message };
			state.entries.push({ id: op.id, section: op.section, tier, text: body.text });
			return undefined;
		}
		case "replace": {
			const found = findLive(state, op.id, index);
			if (!found.ok) return found.error;
			const body = normalizeBody(op.text);
			if (!body.ok) return { code: "invalid-entry", index, message: body.message };
			state.entries[found.live.index] = { ...found.live.entry, text: body.text };
			return undefined;
		}
		case "merge": {
			if (!Array.isArray(op.ids) || op.ids.length < 2 || !op.ids.every((id) => typeof id === "string")) {
				return { code: "invalid-entry", index, message: "merge ids must be an array of at least two ids" };
			}
			const resolved: string[] = [];
			for (const rawId of op.ids as string[]) {
				const found = findLive(state, rawId, index);
				if (!found.ok) return found.error;
				if (!resolved.includes(found.live.entry.id)) resolved.push(found.live.entry.id);
			}
			if (resolved.length < 2) {
				return { code: "invalid-entry", index, message: "merge needs at least two distinct live ids" };
			}
			const first = findLive(state, resolved[0], index);
			if (!first.ok) return first.error;
			const { section, tier } = first.live.entry;
			for (const id of resolved.slice(1)) {
				const other = findLive(state, id, index);
				if (!other.ok) return other.error;
				if (other.live.entry.section !== section || other.live.entry.tier !== tier) {
					return { code: "invalid-entry", index, message: `merge ids must share a section and tier (${resolved[0]} is ${section}/${tier}, ${id} is ${other.live.entry.section}/${other.live.entry.tier})` };
				}
			}
			const body = normalizeBody(op.text);
			if (!body.ok) return { code: "invalid-entry", index, message: body.message };
			const absorbed = new Set(resolved.slice(1));
			state.entries = state.entries.filter((entry) => !(absorbed.has(entry.id) && entry.id !== first.live.entry.id));
			const survivor = state.entries.findIndex((entry) => entry.id === resolved[0]);
			state.entries[survivor] = { ...state.entries[survivor], text: body.text };
			for (const id of resolved.slice(1)) state.aliases.set(id, resolved[0]);
			return undefined;
		}
		case "retire": {
			const found = findLive(state, op.id, index);
			if (!found.ok) return found.error;
			if (typeof op.reason !== "string") return { code: "invalid-entry", index, message: "retire reason must be a string" };
			const reason = op.reason.trim();
			if (reason === "" || reason.length > MAX_RETIRE_REASON_CHARS) {
				return { code: "invalid-entry", index, message: `retire reason must be 1-${MAX_RETIRE_REASON_CHARS} characters` };
			}
			state.entries.splice(found.live.index, 1);
			state.tombstones.push({ id: found.live.entry.id, date, title: found.live.entry.text, reason });
			return undefined;
		}
		case "promote":
		case "demote": {
			const found = findLive(state, op.id, index);
			if (!found.ok) return found.error;
			const from: MemoryTier = op.op === "promote" ? "archive" : "core";
			const to: MemoryTier = op.op === "promote" ? "core" : "archive";
			if (found.live.entry.tier !== from) {
				return { code: "invalid-tier-transition", index, message: `${op.op} needs an ${from} entry; ${found.live.entry.id} is ${found.live.entry.tier}` };
			}
			state.entries[found.live.index] = { ...found.live.entry, tier: to };
			return undefined;
		}
		default:
			return { code: "unsupported-record", index, message: `unsupported operation ${JSON.stringify(op.op)}` };
	}
}

/**
 * Apply one batch atomically to a copy of `state`.
 *
 * Batch-level rules come first (non-empty, bounded by {@link MAX_OPS_PER_BATCH}), then every op on a
 * copy. Any failure leaves the input untouched and names the failing op index.
 * @param state - the fold state the batch is based on.
 * @param ops - the batch's operations, in application order.
 * @param date - the date a `retire` tombstone is stamped with (the batch record's day).
 */
export function applyMemoryOps(state: OpLogState, ops: readonly unknown[], date: string): OpApplyResult {
	if (ops.length === 0) return { ok: false, error: { code: "empty-batch", index: -1, message: "a batch must carry at least one operation" } };
	if (ops.length > MAX_OPS_PER_BATCH) {
		return { ok: false, error: { code: "batch-too-large", index: -1, message: `a batch carries at most ${MAX_OPS_PER_BATCH} operations (got ${ops.length})` } };
	}
	const next = cloneState(state);
	for (let index = 0; index < ops.length; index += 1) {
		const error = applyOne(next, ops[index], index, date);
		if (error !== undefined) return { ok: false, error };
	}
	return { ok: true, state: next };
}

/** The core (or archive) view of a fold state, as the section arrays the renderer reads. */
export function sectionsFromState(state: OpLogState, tier: MemoryTier): MemorySections {
	const sections: MemorySections = { project: [], invariants: [], pitfalls: [], index: [] };
	for (const entry of state.entries) {
		if (entry.tier !== tier) continue;
		sections[entry.section].push(`${entry.text}（${entry.id}）`);
	}
	return sections;
}

/**
 * Validate one batch against the core document cap (AD0 §9.4.2): apply on a copy, render the core
 * view, and refuse the whole batch when the render would drop or truncate anything. The archive view
 * has no render cap; its entries are still bounded by the per-item cap at apply time.
 */
export function applyMemoryBatch(state: OpLogState, ops: readonly unknown[], date: string, cap: number): BatchCheck {
	const applied = applyMemoryOps(state, ops, date);
	if (!applied.ok) return applied;
	const render = renderMemoryDocument(sectionsFromState(applied.state, "core"), cap);
	if (render.sectionDropped > 0 || render.droppedItems > 0 || render.itemTruncated > 0) {
		return {
			ok: false,
			error: {
				code: "lossy-refused",
				index: -1,
				message: `the batch would render the core view lossily (${render.droppedItems} whole entry(ies) dropped from ${render.sectionDropped} section(s), ${render.itemTruncated} truncated) at a ${cap}-character cap`,
			},
		};
	}
	return { ok: true, state: applied.state, render };
}

/** Parse a legacy four-section document into core entries with ids (AD0 §9.6.1). */
export function entriesFromLegacyDocument(text: string, taken: ReadonlySet<string>): { ok: true; entries: OpLogEntry[] } | { ok: false; message: string } {
	const sections = sectionsFromMarkdown(text);
	if (sections === undefined) {
		return { ok: false, message: "the memory document is not a plain four-section bullet document" };
	}
	const stamped = stampEntryIds(sections, taken);
	const entries: OpLogEntry[] = [];
	for (const key of SECTION_KEYS) {
		for (const entry of stamped.sections[key]) {
			const id = entryTid(entry);
			if (id === undefined) continue;
			entries.push({ id, section: key, tier: "core", text: stripEntryTid(entry).trimEnd() });
		}
	}
	return { ok: true, entries };
}

/** The current core document text, from the fold state (no cap). Used when a legacy append lands on v1. */
function coreDocumentText(state: OpLogState): string {
	if (!state.entries.some((entry) => entry.tier === "core")) return "";
	return renderMemoryDocument(sectionsFromState(state, "core"), Number.MAX_SAFE_INTEGER).text.trimEnd();
}

/** Fold one journal's records into the operation-log state (AD0 §9.3). */
export function foldOpLog(records: readonly MemoryJournalRecord[]): FoldOpLogOutcome {
	let state = emptyOpLogState();
	for (let index = 0; index < records.length; index += 1) {
		const record = records[index];
		if (record.op === "batch") {
			if (record.v !== 1) return { ok: false, code: "unsupported-record", message: `record ${index}: unsupported batch version ${String(record.v)}` };
			const applied = applyMemoryOps(state, record.ops, recordDate(record.ts));
			if (!applied.ok) {
				const code = applied.error.code === "unsupported-record" ? "unsupported-record" : "inconsistent";
				return { ok: false, code, message: `record ${index} op ${applied.error.index}: ${applied.error.code}: ${applied.error.message}` };
			}
			state = applied.state;
		} else if (record.op === "snapshot") {
			if (record.v !== 1) return { ok: false, code: "unsupported-record", message: `record ${index}: unsupported snapshot version ${String((record as { v?: unknown }).v)}` };
			const parsed = stateFromSnapshot(record.state);
			if (!parsed.ok) return { ok: false, code: "inconsistent", message: `record ${index}: ${parsed.message}` };
			state = parsed.state;
		} else if (record.op === "replace" || record.op === "append") {
			if (typeof record.text !== "string") {
				return { ok: false, code: "inconsistent", message: `record ${index}: legacy record has no text` };
			}
			const base = record.op === "append" ? coreDocumentText(state) : "";
			const combined = record.op === "append" && base !== ""
				? `${base}\n\n${record.text.trim()}`
				: record.text;
			const parsed = entriesFromLegacyDocument(combined, usedIds(state));
			if (!parsed.ok) return { ok: false, code: "unreadable-store", message: `record ${index}: ${parsed.message}` };
			const archive = state.entries.filter((entry) => entry.tier === "archive");
			state = { entries: [...parsed.entries, ...archive], aliases: state.aliases, tombstones: state.tombstones };
		} else {
			return { ok: false, code: "unsupported-record", message: `record ${index}: unsupported record operation` };
		}
	}
	return { ok: true, state };
}

/** Entries in document order: core four sections first, then archive, section order preserved. */
export function orderedEntries(state: OpLogState): OpLogEntry[] {
	const ordered: OpLogEntry[] = [];
	for (const tier of TIERS) {
		for (const section of SECTION_KEYS) {
			for (const entry of state.entries) {
				if (entry.tier === tier && entry.section === section) ordered.push(entry);
			}
		}
	}
	return ordered;
}

/** The snapshot state of a fold state (AD0 §9.5). */
export function snapshotStateOf(state: OpLogState): SnapshotState {
	return {
		entries: orderedEntries(state).map((entry) => ({ id: entry.id, section: entry.section, tier: entry.tier, text: entry.text })),
		aliases: Object.fromEntries([...state.aliases].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))),
		tombstones: state.tombstones.map((tombstone) => ({ ...tombstone })),
	};
}

/** Parse and validate a rotation snapshot into a fold state. */
export function stateFromSnapshot(value: unknown): { ok: true; state: OpLogState } | { ok: false; message: string } {
	if (!isRecord(value)) return { ok: false, message: "snapshot state must be an object" };
	if (!Array.isArray(value.entries)) return { ok: false, message: "snapshot state.entries must be an array" };
	const entries: OpLogEntry[] = [];
	const seen = new Set<string>();
	for (let index = 0; index < value.entries.length; index += 1) {
		const raw = value.entries[index];
		if (!isRecord(raw)) return { ok: false, message: `snapshot entry ${index} must be an object` };
		if (typeof raw.id !== "string" || !ENTRY_ID.test(raw.id)) return { ok: false, message: `snapshot entry ${index} has an invalid id` };
		if (seen.has(raw.id)) return { ok: false, message: `snapshot entry id ${raw.id} appears more than once` };
		seen.add(raw.id);
		if (!isSectionKey(raw.section)) return { ok: false, message: `snapshot entry ${index} has an unknown section` };
		if (!isTier(raw.tier)) return { ok: false, message: `snapshot entry ${index} has an unknown tier` };
		const body = normalizeBody(raw.text);
		if (!body.ok) return { ok: false, message: `snapshot entry ${index}: ${body.message}` };
		entries.push({ id: raw.id, section: raw.section, tier: raw.tier, text: body.text });
	}
	const aliases = new Map<string, string>();
	if (value.aliases !== undefined) {
		if (!isRecord(value.aliases)) return { ok: false, message: "snapshot state.aliases must be an object" };
		for (const [oldId, current] of Object.entries(value.aliases)) {
			if (!LOOKUP_ID.test(oldId) || typeof current !== "string" || !LOOKUP_ID.test(current)) {
				return { ok: false, message: `snapshot alias ${JSON.stringify(oldId)} is not an id mapping` };
			}
			if (seen.has(oldId)) return { ok: false, message: `snapshot alias key ${oldId} is also a live entry` };
			aliases.set(oldId, current);
		}
	}
	const tombstones: OpLogTombstone[] = [];
	if (value.tombstones !== undefined) {
		if (!Array.isArray(value.tombstones)) return { ok: false, message: "snapshot state.tombstones must be an array" };
		for (let index = 0; index < value.tombstones.length; index += 1) {
			const raw = value.tombstones[index];
			if (!isRecord(raw) || typeof raw.id !== "string" || !ENTRY_ID.test(raw.id)) {
				return { ok: false, message: `snapshot tombstone ${index} has an invalid id` };
			}
			if (typeof raw.date !== "string" || typeof raw.title !== "string" || typeof raw.reason !== "string") {
				return { ok: false, message: `snapshot tombstone ${index} is not a {id,date,title,reason} record` };
			}
			if (seen.has(raw.id)) return { ok: false, message: `snapshot tombstone id ${raw.id} is also a live entry` };
			tombstones.push({ id: raw.id, date: raw.date, title: raw.title, reason: raw.reason });
		}
	}
	return { ok: true, state: { entries, aliases, tombstones } };
}

/** The operations that turn a state's core view into a document, leaving archive/tiers/aliases alone. */
export type DocumentOpsPlan =
	| { ok: true; ops: MemoryOp[] }
	| { ok: false; message: string };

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
export function opsFromDocument(
	state: OpLogState,
	documentText: string,
	retireReason = "removed",
	options?: { archive?: MemorySections; archiveBase?: ReadonlySet<string> },
): DocumentOpsPlan {
	const { archive, archiveBase } = options ?? {};
	const sections = sectionsFromMarkdown(documentText);
	if (sections === undefined) {
		return { ok: false, message: "the document is not a plain four-section bullet document" };
	}
	const used = usedIds(state);
	const live = new Map(state.entries.map((entry) => [entry.id, entry]));
	const kept = new Set<string>();
	// The view each id was seen in, so a repeat names the view it repeats in instead of claiming a
	// cross-view clash it never saw.
	const viewed = new Map<string, MemoryTier>();
	const updates: MemoryOp[] = [];
	const adds: MemoryOp[] = [];
	const collect = (view: MemorySections, tier: MemoryTier): string | undefined => {
		for (const section of SECTION_KEYS) {
			for (const rawEntry of view[section]) {
				const normalized = normalizeMemoryEntry(rawEntry);
				if (normalized === "") continue;
				const rawId = entryTid(normalized);
				const body = normalizeMemoryEntry(stripEntryTid(normalized));
				if (rawId !== undefined) {
					const seenIn = viewed.get(rawId);
					if (seenIn !== undefined) {
						return seenIn === tier
							? `entry id ${rawId} is carried by more than one entry in the ${tier} view`
							: `entry id ${rawId} appears in both the core and the archive view`;
					}
					viewed.set(rawId, tier);
				}
				const existing = rawId === undefined ? undefined : live.get(rawId);
				if (existing !== undefined && existing.section === section && existing.tier === tier) {
					kept.add(existing.id);
					if (existing.text !== body) updates.push({ op: "replace", id: existing.id, text: body });
					continue;
				}
				if (existing !== undefined && existing.section === section) {
					kept.add(existing.id);
					updates.push(tier === "core" ? { op: "promote", id: existing.id } : { op: "demote", id: existing.id });
					if (existing.text !== body) updates.push({ op: "replace", id: existing.id, text: body });
					continue;
				}
				let id: string;
				if (rawId !== undefined && ENTRY_ID.test(rawId) && !used.has(rawId)) id = rawId;
				else id = mintEntryId(body, used);
				used.add(id);
				adds.push({ op: "add", id, section, text: body, tier });
			}
		}
		return undefined;
	};
	const coreProblem = collect(sections, "core");
	if (coreProblem !== undefined) return { ok: false, message: coreProblem };
	if (archive !== undefined) {
		const archiveProblem = collect(archive, "archive");
		if (archiveProblem !== undefined) return { ok: false, message: archiveProblem };
	}
	for (const entry of state.entries) {
		if (kept.has(entry.id)) continue;
		if (entry.tier === "archive") {
			if (archive === undefined) continue;
			if (archiveBase !== undefined && !archiveBase.has(entry.id)) continue;
		}
		updates.push({ op: "retire", id: entry.id, reason: retireReason });
	}
	const ops = [...updates, ...adds];
	if (ops.length > MAX_OPS_PER_BATCH) {
		return { ok: false, message: `the document change needs ${ops.length} operations, over the ${MAX_OPS_PER_BATCH}-operation batch limit` };
	}
	return { ok: true, ops };
}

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
export type MaterializedOps =
	| {
		ok: true;
		/** The resulting core view (the document the pipeline gates see). */
		sections: MemorySections;
		/** The resulting archive view (Batch AD4), carried to the write path so tier moves land. */
		archiveSections: MemorySections;
		/** Tombstones the explicit retire ops created. */
		retired: Array<{ id: string; title: string; reason: string }>;
		/** Ids that left the live views through an explicit op (retired or absorbed by a merge). */
		removed: string[];
		/** Ids minted for the add ops. */
		added: string[];
		/** The archive ids the model was shown; the write path retires archived entries only from this set. */
		archiveBaseIds: string[];
	}
	| { ok: false; error: OpError };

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
export function materializeDraftOps(
	baseline: MaterializeBaseline,
	drafts: readonly MemoryOpDraft[],
): MaterializedOps {
	const used = new Set(baseline.taken);
	const entries: OpLogEntry[] = [];
	for (const section of SECTION_KEYS) {
		for (const rawEntry of baseline.core[section]) {
			const normalized = normalizeMemoryEntry(rawEntry);
			if (normalized === "") continue;
			const text = normalizeMemoryEntry(stripEntryTid(normalized));
			let id = entryTid(normalized);
			if (id === undefined) id = mintEntryId(text, used);
			used.add(id);
			entries.push({ id, section, tier: "core", text });
		}
	}
	for (const entry of baseline.archive) {
		used.add(entry.id);
		entries.push({ ...entry });
	}
	const added: string[] = [];
	const ops: MemoryOp[] = [];
	for (const draft of drafts) {
		if (draft.op === "add") {
			const id = mintEntryId(draft.text, used);
			used.add(id);
			added.push(id);
			ops.push({
				op: "add",
				id,
				section: draft.section,
				text: draft.text,
				...(draft.tier === undefined ? {} : { tier: draft.tier }),
			});
			continue;
		}
		ops.push(draft);
	}
	const applied = applyMemoryOps({ entries, aliases: new Map(), tombstones: [] }, ops, "");
	if (!applied.ok) return { ok: false, error: applied.error };
	// Ids that left the CORE view through an explicit operation: retired, merged away, or demoted. A
	// demoted entry is still live in the archive, but it is a deliberate core removal, so the
	// regression report and the lost-entry repair must not treat it as a dropped fact (Batch AD4).
	const appliedCore = new Set(applied.state.entries.filter((entry) => entry.tier === "core").map((entry) => entry.id));
	const removed = entries.filter((entry) => entry.tier === "core").map((entry) => entry.id).filter((id) => !appliedCore.has(id));
	const retired = applied.state.tombstones.map((tombstone) => ({ id: tombstone.id, title: tombstone.title, reason: tombstone.reason }));
	return {
		ok: true,
		sections: sectionsFromState(applied.state, "core"),
		archiveSections: sectionsFromState(applied.state, "archive"),
		retired,
		removed,
		added,
		archiveBaseIds: baseline.archive.map((entry) => entry.id),
	};
}
