/**
 * Batch AD1: the memory operation log. Covers the frozen AD0 model — atomic batches, id identity,
 * aliases, tombstones, snapshot fidelity, legacy mixing and the parser's unsupported-record refusal.
 */

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
	appendMemoryBatch,
	foldJournalRecords,
	memoryJournalFile,
	parseJournalEntries,
	readMemoryJournal,
	rotateMemoryJournalIfNeeded,
} from "../lib/project-memory/journal.js";
import { loadMemory, recordMemoryDocument, recordMemoryOps } from "../lib/project-memory/memory-store.js";
import { adoptExternalEdit } from "../lib/project-memory/record.js";
import { renderMemoryDocument, sectionsFromMarkdown } from "../lib/project-memory/sections.js";
import {
	applyMemoryBatch,
	applyMemoryOps,
	emptyOpLogState,
	foldOpLog,
	orderedEntries,
	sectionsFromState,
	snapshotStateOf,
	stateFromSnapshot,
} from "../lib/project-memory/oplog.js";
import { MAX_MEMORY_CHARS, memoryDir, memoryFile } from "../lib/shared/project-state.js";
import { RECORD_MEMORY_OPS_TOOL } from "../lib/project-memory/ops-tool.js";
import { consolidateProject } from "../lib/project-memory/index.js";
import { resolvePluginConfig } from "../lib/shared/config.js";
import { portsOf } from "./host-ports.mjs";

/** A project root with the memory directory present. */
async function project() {
	const root = await mkdtemp(path.join(tmpdir(), "dsh-oplog-"));
	await mkdir(path.join(root, ".agents", "memory"), { recursive: true });
	return root;
}

/** A canonical four-section document for a set of entries. */
function documentOf(sections) {
	const headings = [["Project", "project"], ["Invariants", "invariants"], ["Pitfalls", "pitfalls"], ["Index", "index"]];
	const parts = headings.map(([heading, key]) => `## ${heading}\n${sections[key].map((entry) => `- ${entry}\n`).join("")}`);
	return `# Project Memory\n\n${parts.join("\n")}`.trimEnd() + "\n";
}

const BASE_DOC = documentOf({
	project: ["project fact（aaa）"],
	invariants: ["rule one（bbb）", "rule two（ccc）"],
	pitfalls: [],
	index: [],
});

test("an add operation keeps the id recorded in the batch and replay never re-mints it", () => {
	const state = emptyOpLogState();
	const applied = applyMemoryOps(state, [{ op: "add", id: "fff", section: "invariants", text: "durable fact" }], "2026-12-16");
	assert.equal(applied.ok, true);
	assert.deepEqual(applied.state.entries, [{ id: "fff", section: "invariants", tier: "core", text: "durable fact" }]);
	const folded = foldOpLog([{ ts: "2026-12-16T01:00:00.000Z", op: "batch", v: 1, ops: [{ op: "add", id: "fff", section: "invariants", text: "durable fact" }] }]);
	assert.equal(folded.ok, true);
	assert.equal(folded.state.entries[0].id, "fff", "the recorded id survives replay even though it is not content-derived");
});

test("a replace keeps the entry id and only changes its body", () => {
	const state = emptyOpLogState();
	const applied = applyMemoryOps(state, [
		{ op: "add", id: "aaa", section: "invariants", text: "old body" },
		{ op: "add", id: "bbb", section: "invariants", text: "neighbour" },
		{ op: "replace", id: "aaa", text: "new body" },
	], "2026-12-16");
	assert.equal(applied.ok, true);
	const entries = applied.state.entries.filter((entry) => entry.section === "invariants");
	assert.deepEqual(entries.map((entry) => [entry.id, entry.text]), [["aaa", "new body"], ["bbb", "neighbour"]]);
});

test("a merge keeps the first id and resolves the absorbed ids through the alias table", () => {
	const state = emptyOpLogState();
	const applied = applyMemoryOps(state, [
		{ op: "add", id: "aaa", section: "invariants", text: "one" },
		{ op: "add", id: "bbb", section: "invariants", text: "two" },
		{ op: "merge", ids: ["aaa", "bbb"], text: "one and two" },
	], "2026-12-16");
	assert.equal(applied.ok, true);
	assert.deepEqual(applied.state.entries.map((entry) => [entry.id, entry.text]), [["aaa", "one and two"]]);
	assert.equal(applied.state.aliases.get("bbb"), "aaa");
	const afterAlias = applyMemoryOps(applied.state, [{ op: "replace", id: "bbb", text: "still addressable" }], "2026-12-16");
	assert.equal(afterAlias.ok, true);
	assert.equal(afterAlias.state.entries[0].id, "aaa", "an alias addresses the surviving entry");
	assert.equal(afterAlias.state.entries[0].text, "still addressable");
});

test("a retire removes the entry and derives its tombstone from the batch record day", () => {
	const folded = foldOpLog([
		{ ts: "2026-12-15T10:00:00.000Z", op: "batch", v: 1, ops: [{ op: "add", id: "aaa", section: "pitfalls", text: "a trap" }] },
		{ ts: "2026-12-16T10:00:00.000Z", op: "batch", v: 1, ops: [{ op: "retire", id: "aaa", reason: "superseded" }] },
	]);
	assert.equal(folded.ok, true);
	assert.equal(folded.state.entries.length, 0);
	assert.deepEqual(folded.state.tombstones, [{ id: "aaa", date: "2026-12-16", title: "a trap", reason: "superseded" }]);
});

test("a supersedes marker inside batch text is inert and retires nothing", () => {
	const applied = applyMemoryOps(emptyOpLogState(), [
		{ op: "add", id: "aaa", section: "invariants", text: "replacement supersedes:bbb" },
	], "2026-12-16");
	assert.equal(applied.ok, true);
	assert.equal(applied.state.entries.length, 1);
	assert.equal(applied.state.tombstones.length, 0, "only an explicit retire op creates a tombstone");
	assert.match(applied.state.entries[0].text, /supersedes:bbb/, "the marker stays as plain text");
});

test("tier transitions are refused unless the entry is in the source tier", () => {
	const state = emptyOpLogState();
	const seeded = applyMemoryOps(state, [{ op: "add", id: "aaa", section: "invariants", text: "rule", tier: "archive" }], "2026-12-16");
	assert.equal(seeded.ok, true);
	const badDemote = applyMemoryOps(seeded.state, [{ op: "demote", id: "aaa" }], "2026-12-16");
	assert.equal(badDemote.ok, false);
	assert.equal(badDemote.error.code, "invalid-tier-transition");
	assert.equal(badDemote.error.index, 0);
	const promoted = applyMemoryOps(seeded.state, [{ op: "promote", id: "aaa" }], "2026-12-16");
	assert.equal(promoted.ok, true);
	assert.equal(promoted.state.entries[0].tier, "core");
	const badPromote = applyMemoryOps(promoted.state, [{ op: "promote", id: "aaa" }], "2026-12-16");
	assert.equal(badPromote.ok, false);
	assert.equal(badPromote.error.code, "invalid-tier-transition");
});

test("an unknown section is refused by name", () => {
	const applied = applyMemoryOps(emptyOpLogState(), [{ op: "add", id: "aaa", section: "notes", text: "x" }], "2026-12-16");
	assert.equal(applied.ok, false);
	assert.equal(applied.error.code, "unknown-section");
});

test("an unknown id and a cyclic alias chain are refused by name", () => {
	const unknown = applyMemoryOps(emptyOpLogState(), [{ op: "replace", id: "999", text: "x" }], "2026-12-16");
	assert.equal(unknown.ok, false);
	assert.equal(unknown.error.code, "unknown-id");
	const cyclic = applyMemoryOps(
		{ entries: [{ id: "aaa", section: "invariants", tier: "core", text: "x" }], aliases: new Map([["bbb", "ccc"], ["ccc", "bbb"]]), tombstones: [] },
		[{ op: "replace", id: "bbb", text: "y" }],
		"2026-12-16",
	);
	assert.equal(cyclic.ok, false);
	assert.equal(cyclic.error.code, "ambiguous-id");
});

test("a duplicate live id is refused as ambiguous", () => {
	const duplicate = {
		entries: [
			{ id: "aaa", section: "invariants", tier: "core", text: "one" },
			{ id: "aaa", section: "pitfalls", tier: "core", text: "two" },
		],
		aliases: new Map(),
		tombstones: [],
	};
	const applied = applyMemoryOps(duplicate, [{ op: "replace", id: "aaa", text: "x" }], "2026-12-16");
	assert.equal(applied.ok, false);
	assert.equal(applied.error.code, "ambiguous-id");
});

test("an add with a non-hex or already used id is an invalid entry", () => {
	const badId = applyMemoryOps(emptyOpLogState(), [{ op: "add", id: "xyz", section: "invariants", text: "x" }], "2026-12-16");
	assert.equal(badId.ok, false);
	assert.equal(badId.error.code, "invalid-entry");
	const seeded = applyMemoryOps(emptyOpLogState(), [{ op: "add", id: "abc", section: "invariants", text: "x" }], "2026-12-16");
	const reused = applyMemoryOps(seeded.state, [{ op: "add", id: "abc", section: "pitfalls", text: "y" }], "2026-12-16");
	assert.equal(reused.ok, false);
	assert.equal(reused.error.code, "invalid-entry");
});

test("an empty batch and an oversized batch are refused before any operation runs", () => {
	const empty = applyMemoryOps(emptyOpLogState(), [], "2026-12-16");
	assert.equal(empty.ok, false);
	assert.equal(empty.error.code, "empty-batch");
	const tooMany = applyMemoryOps(emptyOpLogState(), Array.from({ length: 257 }, (_, index) => ({ op: "retire", id: (index % 4096).toString(16).padStart(3, "0"), reason: "r" })), "2026-12-16");
	assert.equal(tooMany.ok, false);
	assert.equal(tooMany.error.code, "batch-too-large");
});

test("a batch is atomic: a failing later operation leaves the earlier ones unapplied", () => {
	const state = emptyOpLogState();
	const applied = applyMemoryOps(state, [
		{ op: "add", id: "aaa", section: "invariants", text: "would land first" },
		{ op: "retire", id: "999", reason: "missing" },
	], "2026-12-16");
	assert.equal(applied.ok, false);
	assert.equal(applied.error.code, "unknown-id");
	assert.equal(applied.error.index, 1);
	assert.equal(state.entries.length, 0, "the input state is untouched");
});

test("a batch whose core view would render lossily is refused whole", () => {
	const applied = applyMemoryBatch(emptyOpLogState(), [
		{ op: "add", id: "aaa", section: "invariants", text: "x".repeat(700) },
	], "2026-12-16", 500);
	assert.equal(applied.ok, false);
	assert.equal(applied.error.code, "lossy-refused");
});

test("a snapshot preserves both views, ids, aliases and tombstones through a fold", () => {
	const built = foldOpLog([
		{ ts: "2026-12-16T01:00:00.000Z", op: "batch", v: 1, ops: [
			{ op: "add", id: "aaa", section: "invariants", text: "one" },
			{ op: "add", id: "bbb", section: "invariants", text: "two" },
			{ op: "add", id: "ccc", section: "pitfalls", text: "three" },
			{ op: "add", id: "ddd", section: "project", text: "project fact" },
			{ op: "demote", id: "ddd" },
			{ op: "merge", ids: ["aaa", "bbb"], text: "one and two" },
			{ op: "retire", id: "ccc", reason: "no longer true" },
		] },
	]);
	assert.equal(built.ok, true);
	const snapshot = snapshotStateOf(built.state);
	assert.deepEqual(snapshot.entries.map((entry) => entry.id), ["aaa", "ddd"], "core first, then archive");
	assert.deepEqual(snapshot.aliases, { bbb: "aaa" });
	assert.deepEqual(snapshot.tombstones.map((tombstone) => tombstone.id), ["ccc"]);
	const restored = stateFromSnapshot(snapshot);
	assert.equal(restored.ok, true);
	assert.deepEqual(snapshotStateOf(restored.state), snapshot);
	const foldedFromSnapshot = foldOpLog([{ ts: "2026-12-16T01:00:00.000Z", op: "snapshot", v: 1, state: snapshot }]);
	assert.equal(foldedFromSnapshot.ok, true);
	assert.deepEqual(sectionsFromState(foldedFromSnapshot.state, "core"), sectionsFromState(built.state, "core"));
	assert.deepEqual(sectionsFromState(foldedFromSnapshot.state, "archive"), sectionsFromState(built.state, "archive"));
	assert.deepEqual(orderedEntries(foldedFromSnapshot.state), orderedEntries(built.state));
});

test("a legacy replace in a v1 journal replaces only the core view", () => {
	const folded = foldOpLog([
		{ ts: "2026-12-16T01:00:00.000Z", op: "batch", v: 1, ops: [
			{ op: "add", id: "aaa", section: "invariants", text: "core one" },
			{ op: "add", id: "bbb", section: "invariants", text: "archived one" },
			{ op: "add", id: "ccc", section: "pitfalls", text: "retired one" },
			{ op: "demote", id: "bbb" },
			{ op: "retire", id: "ccc", reason: "old" },
		] },
		{ ts: "2026-12-16T02:00:00.000Z", op: "replace", text: documentOf({ project: [], invariants: ["rewritten（ddd）"], pitfalls: [], index: [] }) },
	]);
	assert.equal(folded.ok, true);
	assert.deepEqual(sectionsFromState(folded.state, "core").invariants, ["rewritten（ddd）"]);
	assert.deepEqual(sectionsFromState(folded.state, "archive").invariants, ["archived one（bbb）"]);
	assert.deepEqual(folded.state.tombstones.map((tombstone) => tombstone.id), ["ccc"]);
});

test("the parser counts an unknown operation or version as unsupported, not damaged", () => {
	const raw = [
		JSON.stringify({ ts: "2026-12-16T00:00:00.000Z", op: "replace", text: BASE_DOC }),
		JSON.stringify({ op: "frobnicate" }),
		JSON.stringify({ op: "batch", v: 2, ops: [] }),
		"{torn",
		"",
	].join("\n");
	const parsed = parseJournalEntries(raw);
	assert.equal(parsed.entries.length, 1);
	assert.equal(parsed.unsupported, 2);
	assert.equal(parsed.damaged, 1);
});

test("a v1 journal with an unsupported record refuses the read instead of serving a render", async () => {
	const root = await project();
	const journal = memoryJournalFile(root);
	await writeFile(journal, `${JSON.stringify({ ts: "2026-12-16T00:00:00.000Z", op: "batch", v: 1, ops: [{ op: "add", id: "aaa", section: "invariants", text: "x" }] })}\n${JSON.stringify({ op: "batch", v: 2, ops: [] })}\n`);
	const loaded = await loadMemory(root, 4000);
	assert.equal(loaded.unreadable, true);
	assert.equal(loaded.problem, "unsupported-record");
});

test("a v1 journal with a batch reads back as its core view", async () => {
	const root = await project();
	await appendMemoryBatch(memoryJournalFile(root), [
		{ op: "add", id: "aaa", section: "invariants", text: "durable rule" },
		{ op: "add", id: "bbb", section: "pitfalls", text: "archived trap" },
		{ op: "demote", id: "bbb" },
	]);
	const loaded = await loadMemory(root, MAX_MEMORY_CHARS);
	assert.equal(loaded.unreadable, undefined);
	assert.match(loaded.text, /durable rule（aaa）/);
	assert.doesNotMatch(loaded.text, /archived trap/);
	const records = (await readMemoryJournal(memoryJournalFile(root))).entries;
	assert.equal(records[0].op, "batch");
	const folded = foldJournalRecords(records, MAX_MEMORY_CHARS);
	assert.equal(folded.ok, true);
	if (folded.ok) assert.match(folded.text, /durable rule（aaa）/);
});

test("rotation collapses a v1 journal into a snapshot whose fold matches the original state", async () => {
	const root = await project();
	const journal = memoryJournalFile(root);
	for (let batch = 0; batch < 3; batch += 1) {
		const ops = Array.from({ length: 255 }, (_, offset) => {
			const index = batch * 255 + offset;
			return {
				op: "add",
				id: index.toString(16).padStart(3, "0"),
				section: "invariants",
				text: "x".repeat(700),
			};
		});
		await appendMemoryBatch(journal, ops);
	}
	assert.ok((await readFile(journal, "utf8")).length > 512 * 1024, "the journal is over the rotation threshold");
	const before = foldOpLog((await readMemoryJournal(journal)).entries);
	assert.equal(before.ok, true);
	await rotateMemoryJournalIfNeeded(root, MAX_MEMORY_CHARS);
	const records = (await readMemoryJournal(journal)).entries;
	assert.equal(records.length, 1);
	assert.equal(records[0].op, "snapshot");
	const after = foldOpLog(records);
	assert.equal(after.ok, true);
	if (before.ok && after.ok) {
		assert.deepEqual(snapshotStateOf(after.state), snapshotStateOf(before.state));
		assert.deepEqual(sectionsFromState(after.state, "core"), sectionsFromState(before.state, "core"));
		assert.deepEqual(sectionsFromState(after.state, "archive"), sectionsFromState(before.state, "archive"));
	}
	const archives = (await readdir(memoryDir(root))).filter((name) => /^memory-log-.*\.jsonl$/.test(name));
	assert.equal(archives.length, 1, "the previous journal bytes are archived");
});

test("recordMemoryDocument with the operation log on records a batch instead of a replace", async () => {
	const root = await project();
	await recordMemoryDocument(root, BASE_DOC);
	const next = documentOf({
		project: ["project fact（aaa）"],
		invariants: ["rule one（bbb）"],
		pitfalls: ["a trap（ddd）"],
		index: [],
	});
	const result = await recordMemoryDocument(root, next, 4000, { opLog: true });
	assert.equal(result.written, true);
	const records = (await readMemoryJournal(memoryJournalFile(root))).entries;
	assert.equal(records[0].op, "replace", "the legacy seed stays readable");
	assert.equal(records.at(-1).op, "batch", "the op-log write appends one batch record");
	const batch = records.at(-1);
	const codes = batch.ops.map((op) => op.op).sort();
	assert.deepEqual(codes, ["add", "retire"], "unchanged entries produce no operation");
	const expected = renderMemoryDocument(sectionsFromMarkdown(next), 4000).text;
	assert.equal((await loadMemory(root, 4000)).text, expected);
});

test("a journal that already holds v1 records refuses a legacy whole-document write by name", async () => {
	const root = await project();
	await recordMemoryDocument(root, BASE_DOC);
	const next = documentOf({ project: ["project fact（aaa）"], invariants: ["rule one（bbb）"], pitfalls: ["a trap（ddd）"], index: [] });
	await recordMemoryDocument(root, next, 4000, { opLog: true });
	const journal = memoryJournalFile(root);
	const before = await readFile(journal, "utf8");
	const refused = await recordMemoryDocument(root, BASE_DOC, 4000);
	assert.equal(refused.written, false);
	assert.equal(refused.refused, "legacy-write-refused");
	assert.equal(await readFile(journal, "utf8"), before, "the journal is byte-identical");
});

test("recordMemoryOps records the model's batch and refuses an invalid one without touching the journal", async () => {
	const root = await project();
	await recordMemoryDocument(root, BASE_DOC);
	const journal = memoryJournalFile(root);
	const ok = await recordMemoryOps(root, [
		{ op: "add", id: "ddd", section: "pitfalls", text: "a trap" },
		{ op: "retire", id: "ccc", reason: "gone" },
	], 4000);
	assert.equal(ok.written, true);
	const loaded = await loadMemory(root, 4000);
	assert.match(loaded.text, /a trap（ddd）/);
	assert.doesNotMatch(loaded.text, /rule two/);
	const before = await readFile(journal, "utf8");
	const bad = await recordMemoryOps(root, [{ op: "retire", id: "999", reason: "missing" }], 4000);
	assert.equal(bad.written, false);
	assert.equal(bad.refused, "unknown-id");
	assert.equal(await readFile(journal, "utf8"), before, "a refused batch appends nothing");
});

test("an external edit adopted into a v1 journal still replaces only the core view", async () => {
	const root = await project();
	await recordMemoryDocument(root, BASE_DOC);
	const next = documentOf({ project: ["project fact（aaa）"], invariants: ["rule one（bbb）"], pitfalls: ["a trap（ddd）"], index: [] });
	await recordMemoryDocument(root, next, 4000, { opLog: true });
	await recordMemoryOps(root, [{ op: "add", id: "fff", section: "pitfalls", text: "archive fact", tier: "archive" }], 4000);
	const edited = documentOf({ project: ["project fact（aaa）"], invariants: ["rule one（bbb）"], pitfalls: ["edited trap（eee）"], index: [] });
	await writeFile(memoryFile(root), edited);
	// Make the render strictly newer than the journal, which is the adoption condition.
	const { utimes } = await import("node:fs/promises");
	const future = new Date(Date.now() + 5000);
	await utimes(memoryFile(root), future, future);
	const adopted = await adoptExternalEdit(root, 4000);
	assert.equal(adopted, true);
	const records = (await readMemoryJournal(memoryJournalFile(root))).entries;
	assert.equal(records.at(-1).op, "replace");
	const folded = foldOpLog(records);
	assert.equal(folded.ok, true);
	if (folded.ok) {
		const archive = sectionsFromState(folded.state, "archive");
		assert.deepEqual(archive.pitfalls, ["archive fact（fff）"]);
		assert.deepEqual(sectionsFromState(folded.state, "core").pitfalls, ["edited trap（eee）"]);
	}
});

/** A consolidation fixture whose model answers one scripted tool call. */
function toolCallFixture(root, argumentsText) {
	const calls = [];
	const ctx = {
		get: () => undefined,
		logger: { info() {}, warn() {} },
		llm: {
			stream(options) {
				calls.push(options);
				return (async function* generate() {
					yield { type: "tool-call-delta", index: 0, id: "call-1", name: "record_memory", argumentsDelta: "" };
					yield { type: "tool-call-delta", index: 0, id: "call-1", argumentsDelta: argumentsText };
					yield { type: "block-end", index: 0, block: { type: "tool-call", id: "call-1", name: "record_memory", arguments: argumentsText } };
					yield { type: "finish", reason: { kind: "tool-calls" } };
				})();
			},
		},
	};
	const agent = {
		options: { provider: "test-provider", model: "test-model" },
		session: {
			id: "session-oplog",
			header: { cwd: root, createdAt: Date.now() },
			snapshotEvents: () => [],
			deriveEventMessage: () => null,
			deriveMessages: () => [],
			requestHeader: () => undefined,
		},
	};
	return { calls, ctx, agent };
}

test("the operation-log tool is strict-by-construction and declares the six operation arrays", () => {
	assert.equal(RECORD_MEMORY_OPS_TOOL.name, "record_memory");
	const parameters = RECORD_MEMORY_OPS_TOOL.parameters;
	assert.equal(parameters.additionalProperties, false);
	assert.deepEqual(parameters.required, ["ops", "context"]);
	const ops = parameters.properties.ops;
	assert.equal(ops.additionalProperties, false);
	assert.deepEqual(ops.required, ["add", "replace", "merge", "retire", "promote", "demote"]);
	for (const key of ["add", "replace", "merge", "retire", "promote", "demote"]) {
		assert.equal(ops.properties[key].type, "array", `${key} is an array`);
	}
	assert.deepEqual(ops.properties.add.items.required, ["section", "text", "tier"], "add names its tier");
	const flat = JSON.stringify(parameters);
	for (const banned of ["maxItems", "maxLength", "$ref", "anyOf", "oneOf"]) assert.ok(!flat.includes(banned), banned);
});

test("the operation-log pass offers the ops tool and records the model's batch", async () => {
	const root = await project();
	await recordMemoryDocument(root, BASE_DOC);
	const opsArgs = JSON.stringify({
		ops: {
			add: [{ section: "pitfalls", text: "a new trap" }],
			replace: [],
			merge: [],
			retire: [{ id: "ccc", reason: "no longer true" }],
			promote: [],
			demote: [],
		},
		context: { title: "t", summary: "s", key_points: [], open_tasks: [] },
	});
	const { calls, ctx, agent } = toolCallFixture(root, opsArgs);
	const config = resolvePluginConfig({ consolidateTurns: 1, maxMemoryChars: 4000, memoryOpLog: true });
	const report = await consolidateProject(portsOf(ctx), config, agent, { force: true, silent: true });
	assert.equal(report.status, "updated", JSON.stringify(report));
	assert.equal(calls.length, 1, "one model call");
	assert.ok(calls[0].tools?.[0]?.parameters?.properties?.ops, "the offered tool carries the ops shape");
	const prompt = calls[0].messages[0].content.map((block) => block.text ?? "").join("\n");
	assert.match(prompt, /with an ops batch and the context as its arguments/, "the prompt asks for the operation shape");
	const records = (await readMemoryJournal(memoryJournalFile(root))).entries;
	assert.equal(records.at(-1).op, "batch", "the write records one operation batch");
	const journalOps = records.at(-1).ops;
	assert.ok(journalOps.some((op) => op.op === "retire" && op.id === "ccc"), "the retire op is recorded");
	const added = journalOps.find((op) => op.op === "add");
	assert.ok(added, "the add op is recorded");
	assert.equal(added.section, "pitfalls");
	assert.equal(added.text, "a new trap");
	assert.match(added.id, /^[0-9a-f]{3}$/, "the code minted the add id");
	const loaded = await loadMemory(root, 4000);
	assert.match(loaded.text, /a new trap（[0-9a-f]{3}）/);
	assert.doesNotMatch(loaded.text, /rule two/, "the retired entry is gone");
});

test("an invalid operation reply fails the pass with the named rejection code", async () => {
	const root = await project();
	await recordMemoryDocument(root, BASE_DOC);
	const opsArgs = JSON.stringify({
		ops: {
			add: [],
			replace: [],
			merge: [],
			retire: [{ id: "999", reason: "missing" }],
			promote: [],
			demote: [],
		},
		context: { title: "t", summary: "s", key_points: [], open_tasks: [] },
	});
	const { ctx, agent } = toolCallFixture(root, opsArgs);
	const config = resolvePluginConfig({ consolidateTurns: 1, maxMemoryChars: 4000, memoryOpLog: true });
	const report = await consolidateProject(portsOf(ctx), config, agent, { force: true, silent: true });
	assert.equal(report.status, "failed");
	const journal = await readMemoryJournal(memoryJournalFile(root));
	assert.ok(journal.entries.every((record) => record.op === "replace"), "nothing was appended to the journal");
	const logged = await readFile(path.join(memoryDir(root), "errors.log"), "utf8");
	assert.match(logged, /unknown-id/, "the failure names the rejection code");
});

test("the fallback whole-document reply under the operation log still lands as one batch", async () => {
	const root = await project();
	await recordMemoryDocument(root, BASE_DOC);
	const reply = JSON.stringify({
		memory_markdown: documentOf({ project: ["project fact（aaa）"], invariants: ["rule one（bbb）"], pitfalls: ["fallback trap（ddd）"], index: [] }),
		context: { title: "t", summary: "s", key_points: [], open_tasks: [] },
	});
	const calls = [];
	const ctx = {
		get: () => undefined,
		logger: { info() {}, warn() {} },
		llm: {
			stream(options) {
				calls.push(options);
				return (async function* generate() {
					yield { type: "text-delta", index: 0, text: reply };
					yield { type: "finish", reason: { kind: "stop" } };
				})();
			},
		},
	};
	const agent = {
		options: { provider: "test-provider", model: "test-model" },
		session: {
			id: "session-oplog-fallback",
			header: { cwd: root, createdAt: Date.now() },
			snapshotEvents: () => [],
			deriveEventMessage: () => null,
			deriveMessages: () => [],
			requestHeader: () => undefined,
		},
	};
	const config = resolvePluginConfig({ consolidateTurns: 1, maxMemoryChars: 4000, memoryOpLog: true });
	const report = await consolidateProject(portsOf(ctx), config, agent, { force: true, silent: true });
	assert.equal(report.status, "updated", JSON.stringify(report));
	const records = (await readMemoryJournal(memoryJournalFile(root))).entries;
	assert.equal(records.at(-1).op, "batch", "the text fallback is recorded as a batch, not a replace");
	assert.ok(records.at(-1).ops.some((op) => op.op === "add" && op.section === "pitfalls"));
	assert.match((await loadMemory(root, 4000)).text, /fallback trap/);
});

test("the write-refused receipt names the rejection code and the memoryOpLog lever", async () => {
	const { memoryUpdateReply } = await import("../lib/project-memory/index.js");
	const { cleanReport } = await import("../lib/project-memory/report.js");
	const report = { ...cleanReport("write-refused"), writeRefused: "legacy-write-refused" };
	const zh = memoryUpdateReply(report, "zh");
	const en = memoryUpdateReply(report, "en");
	assert.equal(zh.kind, "error");
	assert.equal(en.kind, "error");
	assert.match(zh.text, /legacy-write-refused/);
	assert.match(zh.text, /memoryOpLog/);
	assert.match(en.text, /legacy-write-refused/);
	assert.match(en.text, /memoryOpLog/);
});

test("an unparseable legacy replace in a v1 journal is refused as unreadable-store", () => {
	const folded = foldOpLog([
		{ ts: "2026-12-16T00:00:00.000Z", op: "replace", text: "free-form memory without the four sections" },
		{ ts: "2026-12-16T00:01:00.000Z", op: "batch", v: 1, ops: [{ op: "add", id: "aaa", section: "invariants", text: "x" }] },
	]);
	assert.equal(folded.ok, false);
	assert.equal(folded.code, "unreadable-store");
});

test("the first operation batch on a legacy journal is refused while its core exceeds coreChars", async () => {
	const root = await project();
	const entries = Array.from({ length: 8 }, (_, index) => `rule ${index}`);
	const seeded = documentOf({ project: ["project fact（aaa）"], invariants: entries, pitfalls: [], index: [] });
	await recordMemoryDocument(root, seeded, MAX_MEMORY_CHARS);
	const journal = memoryJournalFile(root);
	const before = await readFile(journal, "utf8");
	const changed = documentOf({ project: ["project fact（aaa）"], invariants: [...entries, "rule eight"], pitfalls: [], index: [] });

	// Enabling the operation log makes the write validate the core view against coreChars: a budget the
	// legacy document does not fit refuses the batch instead of landing a lossy core.
	const refused = await recordMemoryDocument(root, changed, MAX_MEMORY_CHARS, { opLog: true, coreChars: 100 });
	assert.equal(refused.written, false);
	assert.equal(refused.refused, "lossy-refused");
	assert.equal(await readFile(journal, "utf8"), before, "the refused first batch left the journal byte-identical");

	// With the core inside its budget the same change is the journal's first batch, over the legacy seed.
	const accepted = await recordMemoryDocument(root, changed, MAX_MEMORY_CHARS, { opLog: true, coreChars: MAX_MEMORY_CHARS });
	assert.equal(accepted.written, true);
	const records = (await readMemoryJournal(journal)).entries;
	assert.equal(records[0].op, "replace", "the legacy seed stays readable");
	assert.equal(records.at(-1).op, "batch", "the first v1 batch lands over the legacy journal");
	// The landed document carries the ids the write stamped; every entry of the reply is present.
	const landed = (await loadMemory(root, MAX_MEMORY_CHARS, MAX_MEMORY_CHARS)).text;
	for (const entry of [...entries, "rule eight"]) assert.ok(landed.includes(`- ${entry}（`), `${entry} landed`);
	assert.equal(sectionsFromMarkdown(landed)?.invariants.length, 9);
});
