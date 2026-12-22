/**
 * Batch AD4: the core/archive split in the consolidation prompt, the tier-move operations, and the
 * receipt.
 *
 * What this pins:
 *  - the operation-log tool declares promote/demote and add names its tier;
 *  - a model promote/demote lands as a journal `promote`/`demote` op (not as a retire), the views
 *    follow, and the archive document is rebuilt;
 *  - adding straight to the archive keeps the entry out of MEMORY.md and in the archive view;
 *  - a demote is how a core at its cap sheds an entry instead of being refused lossy;
 *  - an archived entry can be retired by id and is not resurrected as a new add;
 *  - the prompt carries a bounded archive digest (id, section, title) and the core/archive rule;
 *  - the `/memory update` receipt reports promoted/demoted counts in both languages and omits zeros.
 */

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { consolidateProject } from "../lib/project-memory/index.js";
import { readMemoryJournal, memoryJournalFile } from "../lib/project-memory/journal.js";
import { loadMemory, recordMemoryOps } from "../lib/project-memory/memory-store.js";
import { foldOpLog, materializeDraftOps, opsFromDocument } from "../lib/project-memory/oplog.js";
import { ARCHIVE_DIGEST_MAX_LINES, archiveDigestRule } from "../lib/project-memory/prompt.js";
import { cleanReport, memoryUpdateReply } from "../lib/project-memory/report.js";
import { RECORD_MEMORY_OPS_TOOL } from "../lib/project-memory/ops-tool.js";
import { draftsFromOpsToolArgs } from "../lib/project-memory/ops-tool.js";
import { readMemoryViews } from "../lib/project-memory/views.js";
import { resolvePluginConfig } from "../lib/shared/config.js";
import { portsOf } from "./host-ports.mjs";

/** A project root with the memory directory present. */
async function project() {
	const root = await mkdtemp(path.join(tmpdir(), "dsh-promotion-"));
	await mkdir(path.join(root, ".agents", "memory"), { recursive: true });
	return root;
}

/** Seed a v1 store with explicit ids so the model reply can name them deterministically. */
async function seededProject(entries, coreChars = 4000) {
	const root = await project();
	const written = await recordMemoryOps(root, entries, 4000, { coreChars });
	assert.equal(written.written, true, "the seeded batch lands");
	return root;
}

/** A consolidation fixture whose model answers one scripted tool call. */
function toolCallFixture(root, argumentsText, before) {
	const calls = [];
	const ctx = {
		get: () => undefined,
		logger: { info() {}, warn() {} },
		llm: {
			stream(options) {
				calls.push(options);
				return (async function* generate() {
					if (before !== undefined) await before();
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
			id: "session-promotion",
			header: { cwd: root, createdAt: Date.now() },
			snapshotEvents: () => [],
			deriveEventMessage: () => null,
			deriveMessages: () => [],
			requestHeader: () => undefined,
		},
	};
	return { calls, ctx, agent };
}

/**
 * A fixture whose first answer is the scripted tool call and whose second answer is plain text, which
 * is the shape every retry takes (the retry prompt carries no tools).
 */
function textRetryFixture(root, argumentsText, retryText, before) {
	const calls = [];
	const ctx = {
		get: () => undefined,
		logger: { info() {}, warn() {} },
		llm: {
			stream(options) {
				calls.push(options);
				const first = calls.length === 1;
				return (async function* generate() {
					if (first && before !== undefined) await before();
					if (!first) {
						yield { type: "text-delta", text: retryText };
						yield { type: "finish", reason: { kind: "stop" } };
						return;
					}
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
			id: "session-promotion",
			header: { cwd: root, createdAt: Date.now() },
			snapshotEvents: () => [],
			deriveEventMessage: () => null,
			deriveMessages: () => [],
			requestHeader: () => undefined,
		},
	};
	return { calls, ctx, agent };
}

function opsArgs({ add = [], replace = [], merge = [], retire = [], promote = [], demote = [] } = {}) {
	return JSON.stringify({
		ops: { add, replace, merge, retire, promote, demote },
		context: { title: "t", summary: "s", key_points: [], open_tasks: [] },
	});
}

test("the operation-log tool declares promote and demote, and add names its tier", () => {
	const ops = RECORD_MEMORY_OPS_TOOL.parameters.properties.ops;
	assert.deepEqual(ops.required, ["add", "replace", "merge", "retire", "promote", "demote"]);
	for (const key of ["promote", "demote"]) {
		assert.equal(ops.properties[key].type, "array", `${key} is an array`);
		assert.deepEqual(ops.properties[key].items.required, ["id"], `${key} names one id`);
	}
	assert.deepEqual(ops.properties.add.items.required, ["section", "text", "tier"]);
	const parsed = draftsFromOpsToolArgs(
		JSON.parse(opsArgs({
			add: [{ section: "pitfalls", text: "new trap", tier: "archive" }],
			promote: [{ id: "ddd" }],
			demote: [{ id: "aaa" }],
		})),
	);
	assert.equal(parsed.ok, true);
	assert.deepEqual(parsed.drafts, [
		{ op: "add", section: "pitfalls", text: "new trap", tier: "archive" },
		{ op: "promote", id: "ddd" },
		{ op: "demote", id: "aaa" },
	]);
});

test("a section named by its heading case resolves to the section key at the tool boundary", () => {
	const parsed = draftsFromOpsToolArgs(
		JSON.parse(opsArgs({
			add: [{ section: "Pitfalls", text: "new trap", tier: "archive" }],
		})),
	);
	assert.equal(parsed.ok, true);
	assert.deepEqual(parsed.drafts, [{ op: "add", section: "pitfalls", text: "new trap", tier: "archive" }], "heading case maps to the canonical key");
	const unknown = draftsFromOpsToolArgs(
		JSON.parse(opsArgs({ add: [{ section: "Notes", text: "x", tier: "core" }] })),
	);
	assert.equal(unknown.ok, true);
	assert.equal(unknown.drafts[0].section, "Notes", "an unknown name keeps its spelling for the unknown-section refusal");
});

test("materialization moves entries between the two views and reports what left the core", () => {
	const baseline = {
		core: { project: [], invariants: ["core rule（aaa）"], pitfalls: [], index: [] },
		archive: [{ id: "ddd", section: "pitfalls", tier: "archive", text: "archived trap" }],
		taken: new Set(["aaa", "ddd"]),
	};
	const materialized = materializeDraftOps(baseline, [{ op: "promote", id: "ddd" }, { op: "demote", id: "aaa" }]);
	assert.equal(materialized.ok, true);
	assert.deepEqual(materialized.sections.invariants, []);
	assert.deepEqual(materialized.sections.pitfalls, ["archived trap（ddd）"]);
	assert.deepEqual(materialized.archiveSections.invariants, ["core rule（aaa）"]);
	assert.deepEqual(materialized.archiveBaseIds, ["ddd"]);
	assert.deepEqual(materialized.removed, ["aaa"], "a demoted entry left the core view, so it is not a dropped fact");
});

test("a promote and a demote land as tier moves in the journal, not as retires", async () => {
	const root = await seededProject([
		{ op: "add", id: "aaa", section: "invariants", text: "core rule", tier: "core" },
		{ op: "add", id: "ddd", section: "pitfalls", text: "archived trap", tier: "archive" },
	]);
	const { calls, ctx, agent } = toolCallFixture(root, opsArgs({ promote: [{ id: "ddd" }], demote: [{ id: "aaa" }] }));
	const config = resolvePluginConfig({ consolidateTurns: 1, maxMemoryChars: 4000, coreChars: 4000, memoryOpLog: true });
	const report = await consolidateProject(portsOf(ctx), config, agent, { force: true, silent: true });
	assert.equal(report.status, "updated", JSON.stringify(report));
	assert.equal(report.promoted, 1);
	assert.equal(report.demoted, 1);
	const records = (await readMemoryJournal(memoryJournalFile(root))).entries;
	const last = records.at(-1);
	assert.equal(last.op, "batch");
	assert.ok(last.ops.some((op) => op.op === "promote" && op.id === "ddd"), "the promote op is recorded");
	assert.ok(last.ops.some((op) => op.op === "demote" && op.id === "aaa"), "the demote op is recorded");
	assert.ok(!last.ops.some((op) => op.op === "retire"), "neither tier move is a retire");
	const folded = foldOpLog(records);
	assert.equal(folded.ok, true);
	const views = await readMemoryViews(root, 4000, 4000);
	assert.equal(views.ok, true);
	if (views.ok) {
		assert.deepEqual(views.views.archive.invariants, ["core rule（aaa）"], "the demoted entry stays readable in the archive");
		assert.deepEqual(views.views.core.pitfalls, ["archived trap（ddd）"], "the promoted entry is injected through the core view");
	}
	const core = await loadMemory(root, 4000, 4000);
	assert.match(core.text, /archived trap/);
	assert.doesNotMatch(core.text, /core rule/, "a demoted entry leaves MEMORY.md");
	const archiveDoc = await readFile(path.join(root, ".agents", "memory", "MEMORY.archive.md"), "utf8");
	assert.match(archiveDoc, /core rule/, "the archive document carries the demoted entry");
	assert.equal(report.removedEntries?.count ?? 0, 0, "a demote is not reported as a lost entry");
	const prompt = calls[0].messages[0].content.map((block) => block.text ?? "").join("\n");
	assert.match(prompt, /<archive-index>/);
	assert.match(prompt, /- Pitfalls · ddd · archived trap/, "the digest names the archived id by section and title");
	assert.match(prompt, /demote \{id\}/, "the prompt states the tier moves");
	assert.match(prompt, /Demoting an entry to the archive is not a loss/);
});

test("an entry added straight to the archive stays out of MEMORY.md and in the archive view", async () => {
	const root = await seededProject([{ op: "add", id: "aaa", section: "invariants", text: "core rule", tier: "core" }]);
	const { ctx, agent } = toolCallFixture(
		root,
		opsArgs({ add: [{ section: "pitfalls", text: "rare procedure", tier: "archive" }] }),
	);
	const config = resolvePluginConfig({ consolidateTurns: 1, maxMemoryChars: 4000, coreChars: 4000, memoryOpLog: true });
	const report = await consolidateProject(portsOf(ctx), config, agent, { force: true, silent: true });
	assert.equal(report.status, "updated", JSON.stringify(report));
	const records = (await readMemoryJournal(memoryJournalFile(root))).entries;
	const added = records.at(-1).ops.find((op) => op.op === "add");
	assert.ok(added, "the archive add is recorded");
	assert.equal(added.tier, "archive");
	assert.equal(added.text, "rare procedure");
	const views = await readMemoryViews(root, 4000, 4000);
	assert.equal(views.ok, true);
	if (views.ok) {
		assert.deepEqual(views.views.archive.pitfalls, [`rare procedure（${added.id}）`]);
		assert.deepEqual(views.views.core.pitfalls, []);
	}
	assert.doesNotMatch((await loadMemory(root, 4000, 4000)).text, /rare procedure/);
	const archiveDoc = await readFile(path.join(root, ".agents", "memory", "MEMORY.archive.md"), "utf8");
	assert.match(archiveDoc, /rare procedure/);
});

test("an archive-only add lands on a store whose core view is empty", async () => {
	const root = await project();
	const seeded = await recordMemoryOps(root, [{ op: "add", id: "eee", section: "pitfalls", text: "seed archive", tier: "archive" }], 4000, { coreChars: 4000 });
	assert.equal(seeded.written, true);
	const { ctx, agent } = toolCallFixture(
		root,
		opsArgs({ add: [{ section: "index", text: "archived pointer", tier: "archive" }] }),
	);
	const config = resolvePluginConfig({ consolidateTurns: 1, maxMemoryChars: 4000, coreChars: 4000, memoryOpLog: true });
	const report = await consolidateProject(portsOf(ctx), config, agent, { force: true, silent: true });
	assert.equal(report.status, "updated", JSON.stringify(report));
	const records = (await readMemoryJournal(memoryJournalFile(root))).entries;
	const added = records.at(-1).ops.find((op) => op.op === "add");
	assert.ok(added, "the archive add is recorded");
	assert.equal(added.tier, "archive");
	assert.equal(added.section, "index");
	const views = await readMemoryViews(root, 4000, 4000);
	assert.equal(views.ok, true);
	if (views.ok) {
		assert.deepEqual(views.views.core.index, [], "the core stays empty");
		assert.match(views.views.archive.index[0], /^archived pointer（[0-9a-f]{3}）$/);
	}
});

test("a demote lets a full core land instead of being refused lossy", async () => {
	// Five 760-character entries fill a 4000-character core to 3907 characters; the added entry pushes
	// it over, so the demote of one entry is what makes the batch fit.
	const bigText = (id) => id[2].repeat(760);
	const seedEntries = ["a01", "a02", "a03", "a04", "a00"].map((id) => ({
		op: "add", id, section: "invariants", text: bigText(id), tier: "core",
	}));
	const addedText = `new rule ${"y".repeat(280)}`;
	const withDemote = await seededProject(seedEntries);
	const config = resolvePluginConfig({ consolidateTurns: 1, maxMemoryChars: 4000, coreChars: 4000, memoryOpLog: true });
	const fixture = toolCallFixture(
		withDemote,
		opsArgs({ add: [{ section: "invariants", text: addedText, tier: "core" }], demote: [{ id: "a00" }] }),
	);
	const report = await consolidateProject(portsOf(fixture.ctx), config, fixture.agent, { force: true, silent: true });
	assert.equal(report.status, "updated", JSON.stringify(report));
	assert.equal(report.demoted, 1);
	const records = (await readMemoryJournal(memoryJournalFile(withDemote))).entries;
	assert.ok(records.at(-1).ops.some((op) => op.op === "demote" && op.id === "a00"));
	const views = await readMemoryViews(withDemote, 4000, 4000);
	assert.equal(views.ok, true);
	if (views.ok) {
		assert.deepEqual(views.views.archive.invariants, [`${bigText("a00")}（a00）`], "the old core entry is demoted, not retired");
		assert.equal(views.views.core.invariants.length, 5, "four kept entries plus the new one");
		assert.match(views.views.core.invariants.at(-1), /^new rule y+/);
	}
	// Control: the same add without the demote exceeds the core cap and is refused.
	const withoutDemote = await seededProject(seedEntries);
	const control = toolCallFixture(
		withoutDemote,
		opsArgs({ add: [{ section: "invariants", text: addedText, tier: "core" }] }),
	);
	const refused = await consolidateProject(portsOf(control.ctx), config, control.agent, { force: true, silent: true });
	assert.equal(refused.status, "lossy-refused");
	assert.equal(refused.demoted, 0);
	const before = await readMemoryViews(withoutDemote, 4000, 4000);
	assert.equal(before.ok, true);
	if (before.ok) assert.deepEqual(before.views.archive.invariants, [], "the control retired nothing into the archive");
});

test("an archived entry can be retired by id and is not re-added", async () => {
	const root = await seededProject([
		{ op: "add", id: "aaa", section: "invariants", text: "core rule", tier: "core" },
		{ op: "add", id: "ddd", section: "pitfalls", text: "archived trap", tier: "archive" },
	]);
	const { ctx, agent } = toolCallFixture(root, opsArgs({ retire: [{ id: "ddd", reason: "no longer true" }] }));
	const config = resolvePluginConfig({ consolidateTurns: 1, maxMemoryChars: 4000, coreChars: 4000, memoryOpLog: true });
	const report = await consolidateProject(portsOf(ctx), config, agent, { force: true, silent: true });
	assert.equal(report.status, "updated", JSON.stringify(report));
	const records = (await readMemoryJournal(memoryJournalFile(root))).entries;
	assert.ok(records.at(-1).ops.some((op) => op.op === "retire" && op.id === "ddd"));
	const views = await readMemoryViews(root, 4000, 4000);
	assert.equal(views.ok, true);
	if (views.ok) assert.deepEqual(views.views.archive.pitfalls, [], "the retired archive entry is gone");
	assert.doesNotMatch(await readFile(path.join(root, ".agents", "memory", "MEMORY.archive.md"), "utf8").catch(() => ""), /archived trap/);
});

test("the write diff never retires an archive entry the pass was not shown", () => {
	const state = {
		entries: [
			{ id: "aaa", section: "invariants", tier: "core", text: "core rule" },
			{ id: "bbb", section: "pitfalls", tier: "archive", text: "added by another host" },
			{ id: "ccc", section: "index", tier: "archive", text: "the pass saw this one" },
		],
		aliases: new Map(),
		tombstones: [],
	};
	const coreText = "# Project Memory\n\n## Project\n\n## Invariants\n- core rule（aaa）\n\n## Pitfalls\n\n## Index\n";
	const diff = opsFromDocument(state, coreText, "removed-by-pass", {
		archive: { project: [], invariants: [], pitfalls: [], index: [] },
		archiveBase: new Set(["ccc"]),
	});
	assert.equal(diff.ok, true);
	assert.ok(diff.ops.some((op) => op.op === "retire" && op.id === "ccc"), "an entry the pass saw and dropped is retired");
	assert.ok(!diff.ops.some((op) => op.op === "retire" && op.id === "bbb"), "an entry added after the prompt is left alone");
	assert.ok(!diff.ops.some((op) => op.op === "retire" && op.id === "aaa"), "the core entry stays");
});

test("a duplicate id is refused by the view it repeats in, not as a cross-view clash", () => {
	const state = {
		entries: [{ id: "aaa", section: "invariants", tier: "core", text: "core rule" }],
		aliases: new Map(),
		tombstones: [],
	};
	// Both copies in the core view: the refusal used to say "in both the core and the archive view" for
	// this case, which sent the investigation after an archive interaction that never happened.
	const sameView = opsFromDocument(state, "# Project Memory\n\n## Project\n\n## Invariants\n- one（bbb）\n- two（bbb）\n\n## Pitfalls\n\n## Index\n");
	assert.equal(sameView.ok, false);
	assert.equal(sameView.message, "entry id bbb is carried by more than one entry in the core view");
	// One copy in each view is the real cross-view clash, and keeps its own wording.
	const crossView = opsFromDocument(state, "# Project Memory\n\n## Project\n\n## Invariants\n- one（bbb）\n\n## Pitfalls\n\n## Index\n", "removed-by-pass", {
		archive: { project: [], invariants: [], pitfalls: ["two（bbb）"], index: [] },
	});
	assert.equal(crossView.ok, false);
	assert.equal(crossView.message, "entry id bbb appears in both the core and the archive view");
});

test("the archive digest is bounded and names how many entries it left out", () => {
	const one = archiveDigestRule([{ id: "ddd", section: "pitfalls", text: "archived trap" }]);
	assert.equal(one, [
		"The archive view is NOT injected each turn. Its entries are listed below by section, id and title only (never their full body), so use these ids for promote/demote and do not replace or merge an archive entry whose body you cannot see. The visible entries are:",
		"- Pitfalls · ddd · archived trap",
	].join("\n"));
	assert.equal(archiveDigestRule([]), "");
	const many = Array.from({ length: ARCHIVE_DIGEST_MAX_LINES + 5 }, (_, index) => ({
		id: index.toString(16).padStart(3, "0"),
		section: "index",
		text: `entry ${index}`,
	}));
	const digest = archiveDigestRule(many);
	const listed = digest.split("\n").filter((line) => line.startsWith("- "));
	assert.equal(listed.length, ARCHIVE_DIGEST_MAX_LINES);
	assert.match(digest, /\(5 more archive entry\(ies\) are not listed here and cannot be named by id in this pass\.\)/);
});

test("the update receipt reports promoted and demoted counts in both languages and omits zeros", () => {
	const moved = { ...cleanReport("updated"), memoryWritten: true, promoted: 2, demoted: 3 };
	const zh = memoryUpdateReply(moved, "zh");
	const en = memoryUpdateReply(moved, "en");
	assert.match(zh.text.split("\n")[0], /提升核心 2/);
	assert.match(zh.text.split("\n")[0], /降级档案 3/);
	assert.match(zh.text, /提升核心：2 个条目移入每轮注入的核心视图/);
	assert.match(zh.text, /降级档案：3 个条目移出每轮注入/);
	assert.match(en.text.split("\n")[0], /promoted 2/);
	assert.match(en.text.split("\n")[0], /demoted 3/);
	assert.match(en.text, /Promoted: 2 entry\(ies\) moved into the core/);
	assert.match(en.text, /Demoted: 3 entry\(ies\) left the per-turn injection/);
	const clean = memoryUpdateReply({ ...cleanReport("updated"), memoryWritten: true }, "en");
	assert.doesNotMatch(clean.text, /promoted|demoted|Promoted|Demoted/);
});

test("a pass refuses a reply built on an archive view that changed under it", async () => {
	const root = await seededProject([
		{ op: "add", id: "aaa", section: "invariants", text: "core rule", tier: "core" },
		{ op: "add", id: "ddd", section: "pitfalls", text: "archived trap", tier: "archive" },
	]);
	let landed;
	const { ctx, agent } = toolCallFixture(root, opsArgs({ replace: [{ id: "aaa", text: "core rule v2" }] }), async () => {
		// Another host replaces the archived text while this pass is waiting for the model. The core view
		// is untouched, so only the archive basis can see it.
		landed = (await recordMemoryOps(root, [{ op: "replace", id: "ddd", text: "archived trap v2" }], 4000, { coreChars: 4000 })).written;
	});
	const config = resolvePluginConfig({ consolidateTurns: 1, maxMemoryChars: 4000, coreChars: 4000, memoryOpLog: true });
	const report = await consolidateProject(portsOf(ctx), config, agent, { force: true, silent: true });
	assert.equal(landed, true, "fixture: the concurrent archive write landed");
	assert.equal(report.status, "stale", JSON.stringify(report));
	const views = await readMemoryViews(root, 4000, 4000);
	assert.equal(views.ok, true);
	if (views.ok) {
		assert.deepEqual(views.views.archive.pitfalls, ["archived trap v2（ddd）"], "the newer archive text stays effective");
		assert.deepEqual(views.views.core.invariants, ["core rule（aaa）"], "the stale reply's core edit was not published");
	}
	const log = await readFile(path.join(root, ".agents", "memory", "errors.log"), "utf8").catch(() => "");
	assert.match(log, /the memory's archive view changed while this pass's reply was being built/);
	// Batch AD5: the refusal reports both sides' shape, so a reader can tell a concurrent writer
	// (different entries or lengths) from a render that is not deterministic (same shape, different
	// bytes). Here the writer changed only the text, so the entry counts match and the lengths differ.
	const shape = log.match(/shown to the pass: (\d+) entries \/ (\d+) characters; the journal now folds to (\d+) entries \/ (\d+) characters/);
	assert.ok(shape, `the refusal names both archive shapes, got ${JSON.stringify(log)}`);
	assert.equal(shape[1], "1", "one archived entry on each side");
	assert.equal(shape[3], "1");
	assert.notEqual(shape[2], shape[4], "the newer text is what moved the bytes");
});

test("a demote survives the tier-C text retry instead of turning into a retire", async () => {
	const root = await seededProject([
		{ op: "add", id: "aaa", section: "invariants", text: "core rule", tier: "core" },
		{ op: "add", id: "bbb", section: "pitfalls", text: "kept trap", tier: "core" },
	]);
	// The first reply demotes the core rule and grows the core past its budget, so tier C refuses it and
	// re-asks; that retry answers the core document as text and has no tier information of its own.
	const inflated = Array.from({ length: 6 }, (_, index) => ({ section: "invariants", text: `grown ${index} ` + "x".repeat(680), tier: "core" }));
	const { ctx, agent } = textRetryFixture(
		root,
		opsArgs({ demote: [{ id: "aaa" }], add: inflated }),
		"# Project Memory\n\n## Project\n\n## Invariants\n\n## Pitfalls\n\n- kept trap（bbb）\n\n## Index\n",
	);
	const config = resolvePluginConfig({ consolidateTurns: 1, maxMemoryChars: 4000, coreChars: 4000, memoryOpLog: true });
	const report = await consolidateProject(portsOf(ctx), config, agent, { force: true, silent: true });
	assert.equal(report.status, "updated", JSON.stringify(report));
	assert.equal(report.demoted, 1, "the receipt counts the carried demote");
	const last = (await readMemoryJournal(memoryJournalFile(root))).entries.at(-1);
	assert.equal(last.op, "batch");
	assert.ok(last.ops.some((op) => op.op === "demote" && op.id === "aaa"), "the demote is recorded");
	assert.ok(!last.ops.some((op) => op.op === "retire" && op.id === "aaa"), "the demote is not a retire");
	const views = await readMemoryViews(root, 4000, 4000);
	assert.equal(views.ok, true);
	if (views.ok) assert.deepEqual(views.views.archive.invariants, ["core rule（aaa）"], "the demoted entry stays readable in the archive");
	assert.doesNotMatch((await loadMemory(root, 4000, 4000)).text, /core rule/);
});
