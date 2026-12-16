/**
 * Batch AD2: the archive read path.
 *
 * What this pins:
 *  - the catalog is rebuilt from both views, so an archive-only entry is findable even though it is
 *    not rendered into MEMORY.md;
 *  - `/memory show <id>` prints an archive entry body and resolves a merge alias to the live entry;
 *  - a journal newer than the catalog makes it stale (the render mtime alone is no longer the source
 *    clock), the injected line disappears, and `show` keeps reading from the views;
 *  - an unsupported or inconsistent journal is a named failure for find and show, never "no match";
 *  - an external edit wins for the core view while the archive and aliases stay from the journal fold;
 *  - the registered `/memory` command routes `show`, and `find` prints the tier of each hit.
 */

import assert from "node:assert/strict";
import { appendFile, mkdir, mkdtemp, readFile, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { apply as applyMemoryEntry } from "../lib/project-memory/index.js";
import { appendMemoryBatch, memoryJournalFile, readMemoryJournal } from "../lib/project-memory/journal.js";
import { recordMemoryDocument, recordMemoryOps } from "../lib/project-memory/memory-store.js";
import { foldOpLog } from "../lib/project-memory/oplog.js";
import {
	catalogStateSync,
	freshCatalogSync,
	rebuildCatalog,
	retrievalIndexFile,
	retrievalLineSync,
	searchMemory,
} from "../lib/project-memory/retrieval.js";
import {
	memoryFindReply,
	memoryFindUsage,
	memoryShowReply,
	memoryShowUsage,
} from "../lib/project-memory/report.js";
import { findViewEntry, showMemoryEntry } from "../lib/project-memory/views.js";
import { memoryFile } from "../lib/shared/project-state.js";
import { cardApplied } from "./card-config.mjs";

const CAP = 8_000;

/** A canonical four-section document for a set of entries. */
function documentOf(sections) {
	const headings = [["Project", "project"], ["Invariants", "invariants"], ["Pitfalls", "pitfalls"], ["Index", "index"]];
	const parts = headings.map(([heading, key]) => `## ${heading}\n${sections[key].map((entry) => `- ${entry}\n`).join("")}`);
	return `# Project Memory\n\n${parts.join("\n")}`.trimEnd() + "\n";
}

/** Core entries aaaa/bbb/ccc, with ids already stamped so the merge alias is predictable. */
const BASE_DOC = documentOf({
	project: ["uses dsh（aaa）"],
	invariants: ["the journal is the authority（bbb）", "tier C refuses loss（ccc）"],
	pitfalls: [],
	index: [],
});

/** A project root with the memory directory present. */
async function project() {
	const root = await mkdtemp(path.join(tmpdir(), "dsh-views-"));
	await mkdir(path.join(root, ".agents", "memory"), { recursive: true });
	return root;
}

/** A project whose journal holds BASE_DOC (legacy replace) and whose render is those core entries. */
async function seededProject() {
	const root = await project();
	const written = await recordMemoryDocument(root, BASE_DOC, CAP);
	assert.equal(written.written, true);
	return root;
}

/** Add one archive-only entry and return the project. */
async function withArchive(root, id = "ddd", text = "archived fact") {
	const written = await recordMemoryOps(root, [{ op: "add", id, section: "pitfalls", text, tier: "archive" }], CAP);
	assert.equal(written.written, true);
}

test("the catalog is rebuilt from both views and includes archive-only entries", async () => {
	const root = await seededProject();
	await withArchive(root);

	const memory = await readFile(memoryFile(root), "utf8");
	assert.ok(!memory.includes("archived fact"), "fixture: the archive entry is not rendered into MEMORY.md");
	assert.equal(await rebuildCatalog(root, CAP), true);

	const catalog = freshCatalogSync(root);
	assert.ok(catalog, "the rebuilt catalog is fresh");
	assert.equal(catalog.entries.length, 4, "3 core + 1 archive");
	const archived = catalog.entries.find((entry) => entry.id === "ddd");
	assert.ok(archived, "the archive-only row is present");
	assert.deepEqual(
		{ section: archived.section, tier: archived.tier, title: archived.title },
		{ section: "Pitfalls", tier: "archive", title: "archived fact" },
	);
	assert.equal(catalog.entries.filter((entry) => entry.tier === "archive").length, 1);
	assert.equal(catalog.entries.filter((entry) => entry.tier === "core").length, 3);

	const found = await searchMemory(root, "archived");
	assert.equal(found.state, "ok");
	assert.equal(found.total, 1);
	assert.equal(found.hits[0].id, "ddd");
	assert.equal(found.hits[0].tier, "archive");
	assert.match(retrievalLineSync(root, "en"), /\(4 entries/, "the injected count covers both views");
});

test("show reads an archived entry and resolves a merge alias", async () => {
	const root = await seededProject();
	const written = await recordMemoryOps(root, [
		{ op: "merge", ids: ["bbb", "ccc"], text: "merged invariant" },
		{ op: "add", id: "ddd", section: "pitfalls", text: "archived fact", tier: "archive" },
	], CAP);
	assert.equal(written.written, true);

	const archived = await showMemoryEntry(root, "ddd", CAP);
	assert.equal(archived.state, "ok");
	assert.equal(archived.entry.tier, "archive");
	assert.equal(archived.entry.section, "pitfalls");
	assert.equal(archived.entry.text, "archived fact");

	const alias = await showMemoryEntry(root, "ccc", CAP);
	assert.equal(alias.state, "ok");
	assert.equal(alias.entry.id, "bbb", "the alias resolves to the surviving id");
	assert.equal(alias.viaAlias, true);
	assert.match(alias.entry.text, /merged invariant/);

	assert.equal((await showMemoryEntry(root, "fff", CAP)).state, "unknown");
});

test("show resolves transitive aliases and refuses an alias cycle as ambiguous", () => {
	const base = {
		core: { project: [], invariants: [], pitfalls: [], index: [] },
		archive: { project: [], invariants: [], pitfalls: [], index: [] },
		entries: [{ id: "aaa", section: "invariants", tier: "core", text: "one rule" }],
		aliases: new Map([["bbb", "ccc"], ["ccc", "aaa"]]),
	};
	const resolved = findViewEntry(base, "bbb");
	assert.equal(resolved.ok, true);
	if (resolved.ok) {
		assert.equal(resolved.entry.id, "aaa");
		assert.equal(resolved.resolvedId, "aaa");
		assert.equal(resolved.viaAlias, true);
	}
	const cyclic = { ...base, aliases: new Map([["bbb", "ccc"], ["ccc", "bbb"]]) };
	const ambiguous = findViewEntry(cyclic, "bbb");
	assert.equal(ambiguous.ok, false);
	if (!ambiguous.ok) assert.equal(ambiguous.code, "ambiguous-id");
});

test("a journal newer than the catalog makes it stale and drops the injected line", async () => {
	const root = await seededProject();
	await withArchive(root);
	assert.equal(await rebuildCatalog(root, CAP), true);
	assert.equal(catalogStateSync(root), "ok");
	assert.match(retrievalLineSync(root, "en"), /\(4 entries/);

	// Age the render and the catalog, then bump only the journal: MEMORY.md stays OLDER than the
	// catalog, so only a rule that also watches memory.jsonl can call the catalog stale.
	const old = new Date(Date.now() - 10_000);
	const middle = new Date(Date.now() - 5_000);
	await utimes(memoryFile(root), old, old);
	await utimes(retrievalIndexFile(root), middle, middle);
	await appendMemoryBatch(memoryJournalFile(root), [
		{ op: "add", id: "eee", section: "pitfalls", text: "later archive fact", tier: "archive" },
	]);
	const journalTime = (await stat(memoryJournalFile(root))).mtimeMs;
	assert.ok(journalTime > middle.getTime(), "fixture: the journal is now newer than the catalog");

	assert.equal(catalogStateSync(root), "stale", "the journal is a source too");
	assert.equal(retrievalLineSync(root, "en"), "", "a stale catalog degrades the prompt line to nothing");
	assert.equal((await searchMemory(root, "archived")).state, "stale");
	// show does not depend on the catalog: the new archive entry is readable immediately.
	const shown = await showMemoryEntry(root, "eee", CAP);
	assert.equal(shown.state, "ok");
	if (shown.state === "ok") assert.equal(shown.entry.text, "later archive fact");
});

test("an unsupported journal record is a named failure for find and show", async () => {
	const root = await seededProject();
	assert.equal(await rebuildCatalog(root, CAP), true);
	// Age the catalog so the appended record is unambiguously newer than it (mtime resolution is 1 ms).
	const old = new Date(Date.now() - 5_000);
	await utimes(retrievalIndexFile(root), old, old);
	await appendFile(memoryJournalFile(root), `${JSON.stringify({ ts: new Date().toISOString(), op: "future-op", v: 1 })}\n`);

	const found = await searchMemory(root, "journal");
	assert.deepEqual(found, { state: "unavailable", problem: "unsupported-record" });
	const reply = memoryFindReply(found, "journal", "en");
	assert.equal(reply.kind, "error");
	assert.match(reply.text, /unsupported-record/);

	const shown = await showMemoryEntry(root, "bbb", CAP);
	assert.equal(shown.state, "unavailable");
	if (shown.state === "unavailable") assert.equal(shown.problem, "unsupported-record");
	assert.match(memoryShowReply(shown, "bbb", "en").text, /unsupported-record/);
	assert.match(memoryShowReply(shown, "bbb", "zh").text, /unsupported-record/);
	assert.equal(retrievalLineSync(root, "en"), "", "the newer journal also makes the catalog stale");
});

test("an inconsistent journal is named instead of serving the render alone", async () => {
	const root = await seededProject();
	assert.equal(await rebuildCatalog(root, CAP), true);
	await appendMemoryBatch(memoryJournalFile(root), [{ op: "replace", id: "fff", text: "no such entry" }]);

	const found = await searchMemory(root, "journal");
	assert.deepEqual(found, { state: "unavailable", problem: "inconsistent" });
	assert.match(memoryFindReply(found, "journal", "zh").text, /inconsistent/);
	assert.match(memoryFindReply(found, "journal", "en").text, /inconsistent/);

	const shown = await showMemoryEntry(root, "bbb", CAP);
	assert.equal(shown.state, "unavailable");
	if (shown.state === "unavailable") assert.equal(shown.problem, "inconsistent");
});

test("an external edit wins for the core view while the archive stays in the journal fold", async () => {
	const root = await seededProject();
	await withArchive(root);
	const edited = documentOf({
		project: ["hand edited（aaa）"],
		invariants: ["the journal is the authority（bbb）", "tier C refuses loss（ccc）"],
		pitfalls: [],
		index: [],
	});
	await writeFile(memoryFile(root), edited, "utf8");
	// Make the journal older and the render younger than it, so the external-edit rule fires while the
	// catalog written afterwards is still newer than both.
	const past = new Date(Date.now() - 10_000);
	const middle = new Date(Date.now() - 5_000);
	await utimes(memoryJournalFile(root), past, past);
	await utimes(memoryFile(root), middle, middle);
	assert.equal(await rebuildCatalog(root, CAP), true);

	const catalog = freshCatalogSync(root);
	assert.ok(catalog, "the catalog written from the two views is fresh");
	assert.ok(catalog.entries.some((entry) => entry.title === "hand edited" && entry.tier === "core"), "core comes from the newer render");
	assert.ok(catalog.entries.some((entry) => entry.id === "ddd" && entry.tier === "archive"), "archive still comes from the journal fold");
});

test("the report layer names the new states and the show usage in both languages", () => {
	const unknown = memoryShowReply({ state: "unknown" }, "fff", "zh");
	assert.equal(unknown.kind, "error");
	assert.match(unknown.text, /没有条目 fff/);
	assert.match(memoryShowReply({ state: "unknown" }, "fff", "en").text, /no entry fff/);
	assert.match(memoryShowReply({ state: "ambiguous" }, "fff", "en").text, /ambiguous/);
	assert.match(memoryShowReply({ state: "unavailable", problem: "unreadable-store" }, "fff", "zh").text, /unreadable-store/);
	assert.match(memoryShowUsage("zh"), /^用法：\/memory show <id>/);
	assert.match(memoryShowUsage("en"), /^Usage: \/memory show <id>/);
	assert.match(memoryFindUsage("en"), /tier · section · id · title/);

	const hit = memoryFindReply(
		{ state: "ok", total: 1, hits: [{ id: "ddd", section: "Pitfalls", tier: "archive", title: "archived fact", chars: 13 }] },
		"archived",
		"zh",
	);
	assert.match(hit.text.split("\n")[1], /^\- 档案 · Pitfalls · ddd · archived fact$/);
});

/** One fake host around the real entry composition, so the command handler runs as registered. */
function fakeHost(root, id = "session-views") {
	const commands = new Map();
	const ctx = {
		logger: { info() {}, warn() {}, error() {} },
		get: () => undefined,
		llm: {},
		on: () => () => undefined,
		commands: { register: (command) => commands.set(command.name, command) },
		systemPrompt: { context: () => undefined },
		effect: (fn) => fn(),
		fiber: { config: undefined },
	};
	const agent = {
		session: {
			id,
			header: { cwd: root, createdAt: Date.now() },
			snapshotEvents: () => [],
			deriveMessages: () => [],
			deriveEventMessage: () => null,
			requestHeader: () => undefined,
		},
	};
	return { ctx, commands, agent };
}

const applyMemory = cardApplied(applyMemoryEntry, "memory");

test("the registered /memory command routes show, and find prints the tier of an archive hit", async () => {
	const root = await seededProject();
	await recordMemoryOps(root, [
		{ op: "merge", ids: ["bbb", "ccc"], text: "merged invariant" },
		{ op: "add", id: "ddd", section: "pitfalls", text: "archived fact", tier: "archive" },
	], CAP);
	assert.equal(await rebuildCatalog(root, CAP), true);
	const { ctx, commands, agent } = fakeHost(root);
	applyMemory(ctx, { memoryEnabled: true });
	const command = commands.get("memory");
	assert.ok(command, "the entry registered /memory");
	const signal = new AbortController().signal;

	const shown = await command.handler({ agent, rawInput: "show ddd", signal });
	assert.equal(shown.kind, "success");
	assert.equal(shown.text.split("\n")[0], "Memory entry ddd · Pitfalls · archive");
	assert.match(shown.text, /archived fact/);

	const alias = await command.handler({ agent, rawInput: "show ccc", signal });
	assert.equal(alias.kind, "success");
	assert.match(alias.text.split("\n")[0], /^Memory entry bbb · Invariants · core \(alias ccc\)$/);
	assert.match(alias.text, /merged invariant/);

	const missing = await command.handler({ agent, rawInput: "show", signal });
	assert.equal(missing.kind, "error");
	assert.match(missing.text, /^Usage: \/memory show <id>/);

	const badId = await command.handler({ agent, rawInput: "show not-an-id", signal });
	assert.equal(badId.kind, "error");
	assert.match(badId.text, /^Usage: \/memory show <id>/);

	const unknownOption = await command.handler({ agent, rawInput: "bogus", signal });
	assert.equal(unknownOption.kind, "error");
	assert.match(unknownOption.text, /\/memory show <id>/, "the usage line names the new verb");

	const found = await command.handler({ agent, rawInput: "find archived", signal });
	assert.equal(found.kind, "success");
	assert.match(found.text, /^- archive · Pitfalls · ddd · archived fact$/m);

	const chineseSession = {
		...agent.session,
		deriveMessages: () => [{ role: "user", source: { kind: "user" }, content: [{ type: "text", text: "记忆条目" }] }],
	};
	const zh = await command.handler({ agent: { ...agent, session: chineseSession }, rawInput: "show ddd", signal });
	assert.match(zh.text.split("\n")[0], /^记忆条目 ddd · Pitfalls · 档案$/);
});

test("show and find leave the journal, render and catalog byte-identical", async () => {
	const root = await seededProject();
	await withArchive(root);
	assert.equal(await rebuildCatalog(root, CAP), true);
	const files = [memoryJournalFile(root), memoryFile(root), retrievalIndexFile(root)];
	const before = await Promise.all(files.map((file) => readFile(file)));

	const { ctx, commands, agent } = fakeHost(root);
	applyMemory(ctx, { memoryEnabled: true });
	const command = commands.get("memory");
	const signal = new AbortController().signal;
	await command.handler({ agent, rawInput: "show ddd", signal });
	await command.handler({ agent, rawInput: "find archived", signal });

	const after = await Promise.all(files.map((file) => readFile(file)));
	assert.deepEqual(after, before, "both read commands are byte-level no-ops");
});

test("retiring an archive entry writes a retire op and leaves the core render byte-identical", async () => {
	const root = await seededProject();
	await withArchive(root);
	const memoryBefore = await readFile(memoryFile(root), "utf8");
	const { ctx, commands, agent } = fakeHost(root);
	applyMemory(ctx, { memoryEnabled: true });
	const command = commands.get("memory");
	const receipt = await command.handler({ agent, rawInput: "retire ddd", signal: new AbortController().signal });
	assert.equal(receipt.kind, "success", receipt.text);
	assert.match(receipt.text, /^Memory retire ddd: removed from the archive view, tombstone written\./);
	assert.equal(await readFile(memoryFile(root), "utf8"), memoryBefore, "the core render is untouched");

	const journal = (await readMemoryJournal(memoryJournalFile(root))).entries;
	const last = journal.at(-1);
	assert.equal(last.op, "batch", "the retirement is an explicit retire op");
	assert.equal(last.ops.length, 1);
	assert.equal(last.ops[0].op, "retire");
	assert.equal(last.ops[0].id, "ddd");
	const folded = foldOpLog(journal);
	assert.equal(folded.ok, true);
	if (folded.ok) {
		assert.equal(folded.state.entries.some((entry) => entry.id === "ddd"), false);
		assert.ok(folded.state.tombstones.some((tombstone) => tombstone.id === "ddd"));
	}
	assert.match(await readFile(path.join(root, ".agents", "memory", "retired.md"), "utf8"), /archived fact/);
	assert.equal((await showMemoryEntry(root, "ddd", CAP)).state, "unknown");
});

test("a retire by a merge alias resolves to the surviving archive entry", async () => {
	const root = await seededProject();
	const written = await recordMemoryOps(root, [
		{ op: "add", id: "ddd", section: "pitfalls", text: "archived one", tier: "archive" },
		{ op: "add", id: "eee", section: "pitfalls", text: "archived two", tier: "archive" },
		{ op: "merge", ids: ["ddd", "eee"], text: "archived one and two" },
	], CAP);
	assert.equal(written.written, true);
	const { ctx, commands, agent } = fakeHost(root);
	applyMemory(ctx, { memoryEnabled: true });
	const receipt = await commands.get("memory").handler({ agent, rawInput: "retire eee", signal: new AbortController().signal });
	assert.equal(receipt.kind, "success", receipt.text);
	assert.match(receipt.text, /^Memory retire eee: removed from the archive view/);
	assert.equal((await showMemoryEntry(root, "ddd", CAP)).state, "unknown", "the live entry was retired through its alias");
	assert.equal((await showMemoryEntry(root, "eee", CAP)).state, "unknown");
});

test("a retire by an alias resolves to the live core entry when the operation log is on", async () => {
	const root = await seededProject();
	const written = await recordMemoryOps(root, [{ op: "merge", ids: ["bbb", "ccc"], text: "merged invariant" }], CAP);
	assert.equal(written.written, true);
	const { ctx, commands, agent } = fakeHost(root);
	applyMemory(ctx, { memoryEnabled: true, memoryOpLog: true });
	const receipt = await commands.get("memory").handler({ agent, rawInput: "retire ccc", signal: new AbortController().signal });
	assert.equal(receipt.kind, "success", receipt.text);
	assert.match(receipt.text, /^Memory retire ccc: removed from the document/);
	assert.doesNotMatch(await readFile(memoryFile(root), "utf8"), /merged invariant/);
});
