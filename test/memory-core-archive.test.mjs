/**
 * Batch AD3: the core/archive budget split and the core-only injection.
 *
 * What this pins:
 *  - a v1 batch renders and validates the core view against `coreChars`, while the archive view has
 *    no render cap (an archive batch over coreChars is still accepted);
 *  - a v1 write renders the archive view to `MEMORY.archive.md` and leaves it out of `MEMORY.md`;
 *  - the injected memory is the core view (a v1 journal uses `coreChars`), never the archive body,
 *    and gets one archive pointer line only while the archive document is fresh;
 *  - a legacy journal keeps `maxMemoryChars` as its cap and has no archive pointer.
 */

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { apply as applyMemoryEntry } from "../lib/project-memory/index.js";
import { archiveInjectionLineSync, ensureArchiveDocument } from "../lib/project-memory/archive-doc.js";
import { foldJournalRecords, journalHasV1, memoryJournalFile, readMemoryJournal } from "../lib/project-memory/journal.js";
import { loadMemorySync, recordMemoryDocument, recordMemoryOps } from "../lib/project-memory/memory-store.js";
import { cleanReport, memoryUpdateReply } from "../lib/project-memory/report.js";
import { getProjectRoot, memoryArchiveFile, memoryFile } from "../lib/shared/project-state.js";
import { DEFAULT_CONFIG, SHARED_KEYS, resolvePluginConfig } from "../lib/shared/config.js";
import { cardApplied } from "./card-config.mjs";

const CAP = 8_000;
const applyMemory = cardApplied(applyMemoryEntry, "memory");

function documentOf(sections) {
	const headings = [["Project", "project"], ["Invariants", "invariants"], ["Pitfalls", "pitfalls"], ["Index", "index"]];
	const parts = headings.map(([heading, key]) => `## ${heading}\n${sections[key].map((entry) => `- ${entry}\n`).join("")}`);
	return `# Project Memory\n\n${parts.join("\n")}`.trimEnd() + "\n";
}

async function project() {
	const root = await mkdtemp(path.join(tmpdir(), "dsh-core-archive-"));
	await mkdir(path.join(root, ".agents", "memory"), { recursive: true });
	return root;
}

async function seededV1(coreChars = CAP) {
	const root = await project();
	const base = documentOf({ project: ["uses dsh（aaa）"], invariants: [], pitfalls: [], index: [] });
	const written = await recordMemoryDocument(root, base, CAP);
	assert.equal(written.written, true);
	const archived = await recordMemoryOps(root, [{ op: "add", id: "ddd", section: "pitfalls", text: "archived fact", tier: "archive" }], CAP, { coreChars });
	assert.equal(archived.written, true);
	return root;
}

test("a v1 batch refuses a core render over coreChars while an over-budget archive view is accepted", async () => {
	const root = await seededV1(300);
	const before = await readFile(memoryFile(root), "utf8");
	assert.ok(before.includes("uses dsh"), "fixture: the core entry is in MEMORY.md");

	const archiveOps = Array.from({ length: 6 }, (_, index) => ({
		op: "add",
		id: `e${index}0`,
		section: "pitfalls",
		text: `archive entry ${index} ` + "x".repeat(120),
		tier: "archive",
	}));
	const archiveAccepted = await recordMemoryOps(root, archiveOps, CAP, { coreChars: 300 });
	assert.equal(archiveAccepted.written, true, "the archive view has no render cap, so an oversized archive batch is accepted");
	const archive = await readFile(memoryArchiveFile(root), "utf8");
	assert.ok(archive.length > 300, "fixture: the archive render is over coreChars");

	const coreRefused = await recordMemoryOps(root, [{ op: "add", id: "ff1", section: "invariants", text: "core ".repeat(120) }], CAP, { coreChars: 300 });
	assert.equal(coreRefused.written, false, "a core render over coreChars must be refused");
	assert.equal(coreRefused.refused, "lossy-refused");
	assert.ok((await readFile(memoryFile(root), "utf8")).includes("uses dsh"), "the refused batch left MEMORY.md unchanged");
});

test("a v1 write renders the archive view to its own document and keeps it out of MEMORY.md", async () => {
	const root = await seededV1();
	const memory = await readFile(memoryFile(root), "utf8");
	const archive = await readFile(memoryArchiveFile(root), "utf8");
	assert.ok(!memory.includes("archived fact"), "the archive entry is not in the core document");
	assert.ok(archive.includes("archived fact"), "the archive entry is in the archive document");
	assert.match(archive, /^## Project$/m);
	assert.match(archive, /^## Invariants$/m);
	assert.match(archive, /^## Pitfalls$/m);
	assert.match(archive, /^## Index$/m);
});

test("the injected memory is the core view capped at coreChars and adds one archive pointer", async () => {
	const root = await seededV1();
	// Add enough core text that folding under the minimum coreChars (4000) cuts the tail entry.
	const coreTexts = Array.from({ length: 8 }, (_, index) => `core entry ${index} ` + "y".repeat(700));
	const added = await recordMemoryOps(
		root,
		coreTexts.map((text, index) => ({ op: "add", id: `b${index}0`, section: "invariants", text })),
		CAP,
		{ coreChars: 8_000 },
	);
	assert.equal(added.written, true);
	await getProjectRoot(root);

	const injected = (coreChars) => {
		const seen = [];
		const ctx = {
			logger: { info() {}, warn() {}, error() {} },
			systemPrompt: { context: (registration) => seen.push(registration) },
			on: () => () => undefined,
			commands: { register: () => undefined },
		};
		applyMemory(ctx, { memoryEnabled: true, coreChars, maxMemoryChars: 8_000 });
		const registration = seen.find((entry) => entry.name === "project-memory");
		assert.ok(registration, "the memory prompt context is registered");
		return registration.text({ agent: { session: { header: { cwd: root } } } });
	};

	const wide = injected(8_000);
	assert.ok(wide.includes(coreTexts[7]), "with room under coreChars the whole core view is injected");
	assert.ok(!wide.includes("archived fact"), "the archive body is never injected");
	assert.match(wide, /Archive: `\.agents\/memory\/MEMORY\.archive\.md`/, "the archive pointer line names the archive document");

	const narrow = injected(4_000);
	assert.ok(!narrow.includes(coreTexts[7]), "under a smaller coreChars the injected core view is cut");
});

test("a stale or missing archive document drops the pointer line", async () => {
	const root = await seededV1();
	assert.match(archiveInjectionLineSync(root, "en"), /Archive: `\.agents\/memory\/MEMORY\.archive\.md`/);
	const future = new Date(Date.now() + 60_000);
	await utimes(memoryJournalFile(root), future, future);
	assert.equal(archiveInjectionLineSync(root, "en"), "", "a journal newer than the archive document drops the pointer");
	await utimes(memoryJournalFile(root), new Date(1_000), new Date(1_000));
	await rm(memoryArchiveFile(root));
	assert.equal(archiveInjectionLineSync(root, "en"), "", "a missing archive document drops the pointer");
	assert.equal(await ensureArchiveDocument(root, 8_000, 8_000), true, "the derived archive document is rebuilt on ensure");
	assert.match(archiveInjectionLineSync(root, "en"), /Archive: `\.agents\/memory\/MEMORY\.archive\.md`/);
});

test("the legacy store keeps maxMemoryChars as its cap and gets no archive pointer", async () => {
	const root = await project();
	const base = documentOf({ project: ["legacy memory " + "z".repeat(300) + "（aaa）"], invariants: [], pitfalls: [], index: [] });
	const written = await recordMemoryDocument(root, base, 8_000);
	assert.equal(written.written, true);
	assert.ok(loadMemorySync(root, 8_000, 100).includes("legacy memory"), "a legacy journal is read under maxMemoryChars, not coreChars");
	assert.equal(archiveInjectionLineSync(root, "en"), "", "a legacy store has no archive document to point at");
});

test("coreChars is a shared setting with the documented default and accepted bounds", () => {
	assert.equal(DEFAULT_CONFIG.coreChars, 16_000);
	assert.ok(SHARED_KEYS.includes("coreChars"));
	assert.equal(resolvePluginConfig({ coreChars: 4_000 }).coreChars, 4_000);
	assert.equal(resolvePluginConfig({ coreChars: 200_000 }).coreChars, 200_000);
	assert.throws(() => resolvePluginConfig({ coreChars: 3_999 }), /coreChars must be a number between 4000 and 200000/);
	assert.throws(() => resolvePluginConfig({ coreChars: 200_001 }), /coreChars must be a number between 4000 and 200000/);
});

test("the v1 fold renders the core view at the core budget while a legacy fold keeps its limit", async () => {
	const root = await seededV1(8_000);
	const coreTexts = Array.from({ length: 8 }, (_, index) => `fold entry ${index} ` + "w".repeat(700));
	const added = await recordMemoryOps(
		root,
		coreTexts.map((text, index) => ({ op: "add", id: `c${index}0`, section: "invariants", text })),
		CAP,
		{ coreChars: 8_000 },
	);
	assert.equal(added.written, true);
	const journal = await readMemoryJournal(memoryJournalFile(root));
	assert.equal(journalHasV1(journal.entries), true);
	const wide = foldJournalRecords(journal.entries, 8_000, 8_000);
	assert.ok(wide.ok && wide.text.includes(coreTexts[7]), "a roomy core budget keeps the tail entry");
	const capped = foldJournalRecords(journal.entries, 8_000, 4_000);
	assert.ok(capped.ok);
	assert.ok(!capped.text.includes(coreTexts[7]), "the v1 fold renders the core view under coreLimit, not the legacy limit");
});

test("a coreChars refusal names coreChars as the lever, not maxMemoryChars", () => {
	const lossy = memoryUpdateReply({ ...cleanReport("lossy-refused"), memoryCapKey: "coreChars" }, "en");
	assert.match(lossy.text, /Raise coreChars/);
	assert.doesNotMatch(lossy.text, /Raise maxMemoryChars/);

	const capped = memoryUpdateReply({
		...cleanReport("read-capped-refused"),
		memoryCapKey: "coreChars",
		readCappedRefused: { cap: 16_000, memoryHiddenChars: 10, contextHiddenChars: 0 },
	}, "en");
	assert.match(capped.text, /raise coreChars above the stored memory's length/);
	assert.doesNotMatch(capped.text, /maxMemoryChars/);

	const legacy = memoryUpdateReply({ ...cleanReport("lossy-refused") }, "en");
	assert.match(legacy.text, /Raise maxMemoryChars/);
});
